import { Hono } from "hono";
import { Erro, conflito, inteiro, invalido, naoEncontrado, texto } from "../lib/erros";
import { id, lerCorpo } from "../lib/http";
import { agoraIso } from "../lib/tempo";
import { GESTAO, autenticar, exigir } from "../middleware";
import type { Ctx } from "../tipos";

export const revistas = new Hono<Ctx>();
revistas.use("*", autenticar);
const tamanhoExcedido = () => new Erro(413, "PAGINA_GRANDE", "A página passa de 1,8 MB. Reduza a qualidade ou a resolução da imagem.");

// Limite de ~2 MB por linha do D1 => 1,8 MiB por página (igual ao CHECK da migração 0002).
const MAX_PAGINA = 1_887_436;
const TIPOS = ["image/jpeg", "image/png", "image/webp"] as const;
const ehTipo = (ct: string, u8: Uint8Array) =>
  ct === "image/jpeg" ? u8[0] === 0xff && u8[1] === 0xd8
  : ct === "image/png" ? u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47
  : u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

const SQL = `SELECT r.id, r.titulo, r.marca_id, m.nome AS marca_nome, r.total_paginas, r.created_at, r.status
  FROM revistas r JOIN marcas m ON m.id = r.marca_id`;
const resumo = (r: Record<string, any>) => ({
  id: r.id,
  titulo: r.titulo,
  marcaId: r.marca_id,
  marcaNome: r.marca_nome,
  totalPaginas: r.total_paginas,
  createdAt: r.created_at,
});

revistas.get("/", async (c) =>
  c.json(
    (await c.env.DB.prepare(`${SQL} WHERE r.status = 'PRONTA' AND m.is_active = 1 ORDER BY m.nome COLLATE NOCASE, r.titulo COLLATE NOCASE`).all()).results.map(resumo),
  ),
);

async function imagem(c: Parameters<typeof id>[0], n: number) {
  const rid = id(c);
  const ok = await c.env.DB.prepare("SELECT 1 FROM revistas WHERE id = ? AND status = 'PRONTA'").bind(rid).first();
  if (!ok) throw naoEncontrado("Revista não encontrada");
  // metadados primeiro: no 304 não lemos o BLOB
  const meta = await c.env.DB
    .prepare("SELECT content_type, etag FROM revista_paginas_dados WHERE revista_id = ? AND numero = ?")
    .bind(rid, n)
    .first<{ content_type: string; etag: string }>();
  if (!meta) throw naoEncontrado("Página não encontrada");
  const etag = `"${meta.etag}"`;
  const cab = { ETag: etag, "Cache-Control": "private, max-age=2592000, immutable", "Content-Type": meta.content_type };
  if (c.req.header("If-None-Match") === etag) return new Response(null, { status: 304, headers: cab });
  const d = (await c.env.DB.prepare("SELECT dados FROM revista_paginas_dados WHERE revista_id = ? AND numero = ?").bind(rid, n).first<{ dados: ArrayBuffer | number[] }>())?.dados;
  if (!d) throw naoEncontrado("Página não encontrada");
  // D1 devolve o BLOB como array de números (ou ArrayBuffer, conforme o caminho)
  return new Response(Array.isArray(d) ? new Uint8Array(d) : d, { headers: cab });
}
revistas.get("/:id/capa", (c) => imagem(c, 0));
revistas.get("/:id/paginas/:n", (c) => {
  const n = Number(c.req.param("n"));
  if (!Number.isInteger(n) || n < 1) throw naoEncontrado("Página não encontrada");
  return imagem(c, n);
});

revistas.post("/", exigir(...GESTAO), async (c) => {
  const { dados: b } = await lerCorpo(c);
  const titulo = texto(b.titulo, "titulo", 150)!;
  const marcaId = inteiro(b.marcaId, "marcaId", 1);
  const total = inteiro(b.totalPaginas, "totalPaginas", 1);
  if (total > 200) throw invalido("O PDF tem mais de 200 páginas");
  if (!(await c.env.DB.prepare("SELECT 1 FROM marcas WHERE id = ? AND is_active = 1").bind(marcaId).first())) throw invalido("Marca não encontrada");
  const r = await c.env.DB
    .prepare("INSERT INTO revistas (marca_id, titulo, total_paginas, status, created_at) VALUES (?, ?, ?, 'PROCESSANDO', ?)")
    .bind(marcaId, titulo, total, agoraIso())
    .run();
  return c.json({ id: r.meta.last_row_id, status: "PROCESSANDO" }, 201);
});

revistas.put("/:id/paginas/:n", exigir(...GESTAO), async (c) => {
  const rid = id(c);
  const n = Number(c.req.param("n"));
  const rev = await c.env.DB.prepare("SELECT total_paginas, status FROM revistas WHERE id = ?").bind(rid).first<{ total_paginas: number; status: string }>();
  if (!rev) throw naoEncontrado("Revista não encontrada");
  if (rev.status !== "PROCESSANDO") throw conflito("REVISTA_FINALIZADA", "A revista já foi finalizada.");
  if (!Number.isInteger(n) || n < 0 || n > rev.total_paginas) throw invalido("Número de página inválido");
  const ct = (c.req.header("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (!(TIPOS as readonly string[]).includes(ct)) throw invalido("Envie image/jpeg, image/png ou image/webp");
  if (Number(c.req.header("Content-Length") ?? 0) > MAX_PAGINA) throw tamanhoExcedido();
  const corpo = await c.req.arrayBuffer();
  if (corpo.byteLength > MAX_PAGINA) throw tamanhoExcedido();
  if (corpo.byteLength === 0) throw invalido("Imagem vazia");
  if (!ehTipo(ct, new Uint8Array(corpo))) throw invalido(`O arquivo não é ${ct.slice(6).toUpperCase()}`);
  const etag = hex(await crypto.subtle.digest("SHA-256", corpo));
  await c.env.DB
    .prepare("INSERT OR REPLACE INTO revista_paginas_dados (revista_id, numero, content_type, dados, tamanho, etag, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(rid, n, ct, corpo, corpo.byteLength, etag, agoraIso())
    .run();
  return c.body(null, 204);
});

revistas.post("/:id/finalizar", exigir(...GESTAO), async (c) => {
  const rid = id(c);
  const rev = await c.env.DB.prepare("SELECT total_paginas, status FROM revistas WHERE id = ?").bind(rid).first<{ total_paginas: number; status: string }>();
  if (!rev) throw naoEncontrado("Revista não encontrada");
  if (rev.status === "PROCESSANDO") {
    const { n } = (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM revista_paginas_dados WHERE revista_id = ?").bind(rid).first<{ n: number }>())!;
    if (n !== rev.total_paginas + 1)
      throw conflito("PAGINAS_FALTANDO", `Faltam páginas: enviadas ${n} de ${rev.total_paginas + 1} (capa + páginas).`);
    await c.env.DB.prepare("UPDATE revistas SET status = 'PRONTA' WHERE id = ? AND status = 'PROCESSANDO'").bind(rid).run();
  }
  return c.json(resumo((await c.env.DB.prepare(`${SQL} WHERE r.id = ?`).bind(rid).first())!));
});

/** Apaga a revista; as páginas saem por ON DELETE CASCADE (mesma instrução, atômico). */
export async function apagarRevista(env: Ctx["Bindings"], rid: number) {
  await env.DB.prepare("DELETE FROM revistas WHERE id = ?").bind(rid).run();
}

revistas.delete("/:id", exigir(...GESTAO), async (c) => {
  const rid = id(c);
  if (!(await c.env.DB.prepare("SELECT 1 FROM revistas WHERE id = ?").bind(rid).first())) throw naoEncontrado("Revista não encontrada");
  await apagarRevista(c.env, rid);
  return c.body(null, 204);
});
