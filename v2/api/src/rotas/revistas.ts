import { Hono } from "hono";
import { conflito, inteiro, invalido, naoEncontrado, texto } from "../lib/erros";
import { id, lerCorpo } from "../lib/http";
import { agoraIso } from "../lib/tempo";
import { GESTAO, autenticar, exigir } from "../middleware";
import type { Ctx } from "../tipos";

export const revistas = new Hono<Ctx>();
revistas.use("*", autenticar);

const MAX_PAGINA = 1_572_864; // 1,5 MB
export const chaveR2 = (rid: number, n: number) => (n === 0 ? `revistas/${rid}/capa.jpg` : `revistas/${rid}/p/${n}.jpg`);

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
  const obj = await c.env.REVISTAS.get(chaveR2(rid, n));
  if (!obj) throw naoEncontrado("Página não encontrada");
  const etag = obj.httpEtag;
  const cab = { ETag: etag, "Cache-Control": "private, max-age=2592000, immutable", "Content-Type": "image/jpeg" };
  if (c.req.header("If-None-Match") === etag) return new Response(null, { status: 304, headers: cab });
  return new Response(obj.body, { headers: cab });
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
  if (!(c.req.header("Content-Type") ?? "").startsWith("image/jpeg")) throw invalido("Envie image/jpeg");
  const corpo = await c.req.arrayBuffer();
  if (corpo.byteLength === 0 || corpo.byteLength > MAX_PAGINA) throw invalido("Imagem vazia ou maior que 1,5 MB");
  const u8 = new Uint8Array(corpo);
  if (u8[0] !== 0xff || u8[1] !== 0xd8) throw invalido("O arquivo não é um JPEG");
  await c.env.REVISTAS.put(chaveR2(rid, n), corpo, { httpMetadata: { contentType: "image/jpeg" } });
  await c.env.DB
    .prepare("INSERT OR REPLACE INTO revista_paginas (revista_id, numero, r2_key, bytes) VALUES (?, ?, ?, ?)")
    .bind(rid, n, chaveR2(rid, n), corpo.byteLength)
    .run();
  return c.body(null, 204);
});

revistas.post("/:id/finalizar", exigir(...GESTAO), async (c) => {
  const rid = id(c);
  const rev = await c.env.DB.prepare("SELECT total_paginas, status FROM revistas WHERE id = ?").bind(rid).first<{ total_paginas: number; status: string }>();
  if (!rev) throw naoEncontrado("Revista não encontrada");
  if (rev.status === "PROCESSANDO") {
    const { n } = (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM revista_paginas WHERE revista_id = ?").bind(rid).first<{ n: number }>())!;
    if (n !== rev.total_paginas + 1)
      throw conflito("PAGINAS_FALTANDO", `Faltam páginas: enviadas ${n} de ${rev.total_paginas + 1} (capa + páginas).`);
    await c.env.DB.prepare("UPDATE revistas SET status = 'PRONTA' WHERE id = ? AND status = 'PROCESSANDO'").bind(rid).run();
  }
  return c.json(resumo((await c.env.DB.prepare(`${SQL} WHERE r.id = ?`).bind(rid).first())!));
});

/** Apaga objetos do R2 e as linhas da revista. */
export async function apagarRevista(env: Ctx["Bindings"], rid: number) {
  const { results } = await env.DB.prepare("SELECT r2_key FROM revista_paginas WHERE revista_id = ?").bind(rid).all<{ r2_key: string }>();
  for (let i = 0; i < results.length; i += 100) await env.REVISTAS.delete(results.slice(i, i + 100).map((r) => r.r2_key));
  await env.DB.prepare("DELETE FROM revistas WHERE id = ?").bind(rid).run(); // páginas saem por ON DELETE CASCADE
}

revistas.delete("/:id", exigir(...GESTAO), async (c) => {
  const rid = id(c);
  if (!(await c.env.DB.prepare("SELECT 1 FROM revistas WHERE id = ?").bind(rid).first())) throw naoEncontrado("Revista não encontrada");
  await apagarRevista(c.env, rid);
  return c.body(null, 204);
});
