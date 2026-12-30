import { Hono } from "hono";
import { Erro, ROTULOS, conflito, ehObjeto, inteiro, invalido, naoEncontrado, texto } from "../lib/erros";
import { id, lerCorpo, mapaUnico } from "../lib/http";
import { agoraIso } from "../lib/tempo";
import { GESTAO, LEITURA, autenticar, exigir, leituraComAuditor } from "../middleware";
import { categoriaMargem, consultarProdutos, margemPercentual, produtoPorId } from "../servicos/catalogo";
import type { Ctx } from "../tipos";

const unico = {
  "produtos.sku": ["SKU_DUPLICADO", "Já existe um produto com este SKU"],
  "produtos.barcode_ean13": ["EAN_DUPLICADO", "Já existe um produto com este EAN-13"],
  "produtos.barcode_upc": ["UPC_DUPLICADO", "Já existe um produto com este UPC"],
} satisfies Record<string, [string, string]>;

// ------------------------------------------------------------------ produtos
export const produtos = new Hono<Ctx>();
produtos.use("*", autenticar, leituraComAuditor);

produtos.get("/", async (c) => {
  const q = c.req.query();
  return c.json(
    await consultarProdutos(c.env.DB, {
      search: q.search?.trim() || undefined,
      marcaId: q.marcaId ? inteiro(q.marcaId, "marcaId", 1) : undefined,
      linhaId: q.linhaId ? inteiro(q.linhaId, "linhaId", 1) : undefined,
      tipoProduto: q.tipoProduto || undefined,
      fragrancia: q.fragrancia || undefined,
      incluirInativos: q.incluirInativos === "true",
    }),
  );
});

produtos.get("/sku/:sku", async (c) => {
  const p = (await consultarProdutos(c.env.DB, { sku: c.req.param("sku") }))[0];
  if (!p) throw naoEncontrado("Produto não encontrado");
  return c.json(p);
});

async function doProduto(c: Parameters<typeof id>[0]) {
  const p = await produtoPorId(c.env.DB, id(c));
  if (!p) throw naoEncontrado("Produto não encontrado");
  return p;
}
produtos.get("/:id", async (c) => c.json(await doProduto(c)));
produtos.get("/:id/margem-lucro", async (c) => {
  const p = await doProduto(c);
  return c.json(margemPercentual(p.precoCustoCentavos, p.precoVendaCentavos));
});
produtos.get("/:id/margem-saudavel", async (c) => {
  const p = await doProduto(c);
  return c.json(margemPercentual(p.precoCustoCentavos, p.precoVendaCentavos) >= 30);
});
produtos.get("/:id/categoria-margem", async (c) => {
  const p = await doProduto(c);
  return c.json(categoriaMargem(margemPercentual(p.precoCustoCentavos, p.precoVendaCentavos)));
});

/** Campos editáveis → coluna, validador. Só os presentes no corpo entram no UPDATE (PUT parcial). */
const CAMPOS: Record<string, [string, (v: unknown) => unknown]> = {
  sku: ["sku", (v) => texto(v, "sku", 50)],
  nome: ["nome", (v) => texto(v, "nome", 200)],
  descricao: ["descricao", (v) => texto(v, "descricao", 1000, false)],
  tipoProduto: ["tipo_produto", (v) => texto(v, "tipoProduto", 50, false)],
  fragrancia: ["fragrancia", (v) => texto(v, "fragrancia", 100, false)],
  precoCustoCentavos: ["preco_custo_centavos", (v) => inteiro(v, "precoCustoCentavos", 0)],
  precoVendaCentavos: ["preco_venda_centavos", (v) => inteiro(v, "precoVendaCentavos", 0)],
  estoqueMinimo: ["estoque_minimo", (v) => inteiro(v, "estoqueMinimo", 0)],
  estoqueMaximo: ["estoque_maximo", (v) => inteiro(v, "estoqueMaximo", 0)],
  barcodeEan13: ["barcode_ean13", (v) => { const t = texto(v, "barcodeEan13", 13, false); if (t && t.length !== 13) throw invalido("EAN-13 precisa de 13 dígitos"); return t; }],
  barcodeUpc: ["barcode_upc", (v) => { const t = texto(v, "barcodeUpc", 12, false); if (t && t.length !== 12) throw invalido("UPC precisa de 12 dígitos"); return t; }],
  alturaCm: ["altura_cm", (v) => (v == null ? null : Number(v))],
  larguraCm: ["largura_cm", (v) => (v == null ? null : Number(v))],
  profundidadeCm: ["profundidade_cm", (v) => (v == null ? null : Number(v))],
  pesoGramas: ["peso_gramas", (v) => (v == null ? null : Number(v))],
};

function linhaDe(b: Record<string, unknown>): number | undefined {
  const l = ehObjeto(b.linha) ? b.linha.id : b.linhaId;
  return l === undefined ? undefined : inteiro(l, "linha", 1);
}

produtos.post("/", exigir(...GESTAO), async (c) => {
  const { dados: b } = await lerCorpo(c);
  const linha = linhaDe(b);
  if (!linha) throw invalido("Informe a linha");
  if (!(await c.env.DB.prepare("SELECT 1 FROM linhas WHERE id = ?").bind(linha).first())) throw invalido("Linha não encontrada");
  const v: Record<string, unknown> = { estoque_minimo: 0, estoque_maximo: 999999 };
  for (const [k, [col, f]] of Object.entries(CAMPOS)) if (b[k] !== undefined) v[col] = f(b[k]);
  for (const obrigatorio of ["sku", "nome", "precoCustoCentavos", "precoVendaCentavos"] as const)
    if (b[obrigatorio] === undefined) throw invalido(`Campo obrigatório: ${ROTULOS[obrigatorio]}`);
  const agora = agoraIso();
  const cols = ["linha_id", ...Object.keys(v), "is_active", "created_at", "updated_at"];
  try {
    const r = await c.env.DB
      .prepare(`INSERT INTO produtos (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
      .bind(linha, ...Object.values(v), 1, agora, agora)
      .run();
    return c.json(await produtoPorId(c.env.DB, r.meta.last_row_id as number), 201);
  } catch (e) {
    mapaUnico(e, unico);
  }
});

/** Liga o aviso de estoque baixo de uma vez: só quem tem lote e ainda está sem mínimo. */
produtos.put("/estoque-minimo", exigir(...GESTAO), async (c) => {
  const { dados: b } = await lerCorpo(c);
  const minimo = inteiro(b.estoqueMinimo, "estoqueMinimo", 1, 999999);
  const r = await c.env.DB
    .prepare(
      `UPDATE produtos SET estoque_minimo = ?, updated_at = ?
       WHERE is_active = 1 AND estoque_minimo = 0 AND id IN (SELECT produto_id FROM lotes)`,
    )
    .bind(minimo, agoraIso())
    .run();
  return c.json({ alterados: r.meta.changes });
});

produtos.put("/:id/archive", exigir(...GESTAO), (c) => ativar(c, 0));
produtos.put("/:id/restore", exigir(...GESTAO), (c) => ativar(c, 1));
async function ativar(c: Parameters<typeof id>[0], v: 0 | 1) {
  const r = await c.env.DB.prepare("UPDATE produtos SET is_active = ?, updated_at = ? WHERE id = ?").bind(v, agoraIso(), id(c)).run();
  if (!r.meta.changes) throw naoEncontrado("Produto não encontrado");
  return c.json(await produtoPorId(c.env.DB, id(c)));
}

produtos.put("/:id", exigir(...GESTAO), async (c) => {
  const pid = id(c);
  const { dados: b } = await lerCorpo(c);
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [k, [col, f]] of Object.entries(CAMPOS)) if (b[k] !== undefined) (sets.push(`${col} = ?`), vals.push(f(b[k])));
  const linha = linhaDe(b);
  if (linha) {
    if (!(await c.env.DB.prepare("SELECT 1 FROM linhas WHERE id = ?").bind(linha).first())) throw invalido("Linha não encontrada");
    sets.push("linha_id = ?"), vals.push(linha);
  }
  if (b.active !== undefined) sets.push("is_active = ?"), vals.push(b.active ? 1 : 0);
  if (!sets.length) throw invalido("Nada para alterar");
  try {
    const r = await c.env.DB.prepare(`UPDATE produtos SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).bind(...vals, agoraIso(), pid).run();
    if (!r.meta.changes) throw naoEncontrado("Produto não encontrado");
  } catch (e) {
    if (e instanceof Erro) throw e;
    mapaUnico(e, unico);
  }
  return c.json(await produtoPorId(c.env.DB, pid));
});

produtos.delete("/:id", exigir(...GESTAO), async (c) => {
  const pid = id(c);
  if (!(await produtoPorId(c.env.DB, pid))) throw naoEncontrado("Produto não encontrado");
  const hist = await c.env.DB
    .prepare("SELECT (SELECT COUNT(*) FROM movimentacoes_estoque WHERE produto_id = ?1) + (SELECT COUNT(*) FROM pedido_itens WHERE produto_id = ?1) AS n")
    .bind(pid)
    .first<{ n: number }>();
  if (hist!.n > 0) throw conflito("PRODUTO_COM_HISTORICO", "Produto tem histórico; arquive em vez de excluir.");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM lotes WHERE produto_id = ?").bind(pid),
    c.env.DB.prepare("DELETE FROM notificacoes WHERE produto_id = ?").bind(pid),
    c.env.DB.prepare("DELETE FROM produtos WHERE id = ?").bind(pid),
  ]);
  return c.body(null, 204);
});

// ------------------------------------------------------------------ marcas
export const marcas = new Hono<Ctx>();
marcas.use("*", autenticar, leituraComAuditor);

const paraMarca = (r: Record<string, any>) => ({
  id: r.id,
  nome: r.nome,
  descricao: r.descricao,
  logoUrl: r.logo_url,
  active: !!r.is_active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

marcas.get("/", async (c) =>
  c.json((await c.env.DB.prepare("SELECT * FROM marcas WHERE is_active = 1 ORDER BY nome COLLATE NOCASE").all()).results.map(paraMarca)),
);
marcas.get("/:id", async (c) => {
  const m = await c.env.DB.prepare("SELECT * FROM marcas WHERE id = ?").bind(id(c)).first();
  if (!m) throw naoEncontrado("Marca não encontrada");
  return c.json(paraMarca(m));
});
marcas.post("/", exigir(...GESTAO), async (c) => {
  const { dados: b } = await lerCorpo(c);
  const nome = texto(b.nome, "nome", 100)!;
  const agora = agoraIso();
  try {
    const r = await c.env.DB
      .prepare("INSERT INTO marcas (nome, descricao, logo_url, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)")
      .bind(nome, texto(b.descricao, "descricao", 500, false), texto(b.logoUrl, "logoUrl", 255, false), agora, agora)
      .run();
    return c.json(paraMarca((await c.env.DB.prepare("SELECT * FROM marcas WHERE id = ?").bind(r.meta.last_row_id).first())!), 201);
  } catch (e) {
    mapaUnico(e, { "marcas.nome": ["MARCA_DUPLICADA", "Já existe uma marca com este nome"] });
  }
});

const ARQUIVA_ARVORE = (db: D1Database, mid: number, agora: string) => [
  db.prepare("UPDATE produtos SET is_active = 0, updated_at = ?1 WHERE is_active = 1 AND linha_id IN (SELECT id FROM linhas WHERE marca_id = ?2)").bind(agora, mid),
  db.prepare("UPDATE linhas SET is_active = 0, updated_at = ?1 WHERE is_active = 1 AND marca_id = ?2").bind(agora, mid),
  db.prepare("UPDATE marcas SET is_active = 0, updated_at = ?1 WHERE id = ?2").bind(agora, mid),
];

marcas.delete("/:id", exigir(...GESTAO), async (c) => {
  const mid = id(c);
  const db = c.env.DB;
  if (!(await db.prepare("SELECT 1 FROM marcas WHERE id = ?").bind(mid).first())) throw naoEncontrado("Marca não encontrada");
  const uso = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM revistas WHERE marca_id = ?1)
        + (SELECT COUNT(*) FROM movimentacoes_estoque WHERE produto_id IN (SELECT p.id FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE l.marca_id = ?1))
        + (SELECT COUNT(*) FROM pedido_itens WHERE produto_id IN (SELECT p.id FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE l.marca_id = ?1)) AS n`,
    )
    .bind(mid)
    .first<{ n: number }>();
  if (uso!.n > 0) {
    await db.batch(ARQUIVA_ARVORE(db, mid, agoraIso()));
    return c.json({ status: "archived" });
  }
  const dosProdutos = "SELECT p.id FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE l.marca_id = ?";
  await db.batch([
    db.prepare(`DELETE FROM lotes WHERE produto_id IN (${dosProdutos})`).bind(mid),
    db.prepare(`DELETE FROM notificacoes WHERE produto_id IN (${dosProdutos})`).bind(mid),
    db.prepare("DELETE FROM produtos WHERE linha_id IN (SELECT id FROM linhas WHERE marca_id = ?)").bind(mid),
    db.prepare("DELETE FROM linhas WHERE marca_id = ?").bind(mid),
    db.prepare("DELETE FROM marcas WHERE id = ?").bind(mid),
  ]);
  return c.json({ status: "deleted" });
});

marcas.put("/:id/resync-archive", exigir(...GESTAO), async (c) => {
  const mid = id(c);
  const m = await c.env.DB.prepare("SELECT is_active FROM marcas WHERE id = ?").bind(mid).first<{ is_active: number }>();
  if (!m) throw naoEncontrado("Marca não encontrada");
  if (m.is_active) return c.json({ fixedLinhas: 0, fixedProdutos: 0 });
  const r = await c.env.DB.batch(ARQUIVA_ARVORE(c.env.DB, mid, agoraIso()));
  return c.json({ fixedLinhas: r[1].meta.changes, fixedProdutos: r[0].meta.changes });
});

// ------------------------------------------------------------------ linhas
export const linhas = new Hono<Ctx>();
linhas.use("*", autenticar, leituraComAuditor);

const SQL_LINHA = "SELECT l.id, l.nome, l.is_active, m.id AS marca_id, m.nome AS marca_nome FROM linhas l JOIN marcas m ON m.id = l.marca_id";
const paraLinha = (r: Record<string, any>) => ({ id: r.id, nome: r.nome, active: !!r.is_active, marca: { id: r.marca_id, nome: r.marca_nome } });

linhas.get("/", async (c) => {
  const mid = c.req.query("marcaId");
  const { results } = mid
    ? await c.env.DB.prepare(`${SQL_LINHA} WHERE l.is_active = 1 AND l.marca_id = ? ORDER BY l.nome COLLATE NOCASE`).bind(inteiro(mid, "marcaId", 1)).all()
    : await c.env.DB.prepare(`${SQL_LINHA} WHERE l.is_active = 1 ORDER BY m.nome COLLATE NOCASE, l.nome COLLATE NOCASE`).all();
  return c.json(results.map(paraLinha));
});
linhas.get("/:id", async (c) => {
  const l = await c.env.DB.prepare(`${SQL_LINHA} WHERE l.id = ?`).bind(id(c)).first();
  if (!l) throw naoEncontrado("Linha não encontrada");
  return c.json(paraLinha(l));
});
linhas.post("/", exigir(...GESTAO), async (c) => {
  const { dados: b } = await lerCorpo(c);
  const nome = texto(b.nome, "nome", 100)!;
  const mid = ehObjeto(b.marca) ? inteiro(b.marca.id, "marca", 1) : inteiro(b.marcaId, "marcaId", 1);
  if (!(await c.env.DB.prepare("SELECT 1 FROM marcas WHERE id = ?").bind(mid).first())) throw invalido("Marca não encontrada");
  const agora = agoraIso();
  try {
    const r = await c.env.DB
      .prepare("INSERT INTO linhas (marca_id, nome, descricao, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)")
      .bind(mid, nome, texto(b.descricao, "descricao", 500, false), agora, agora)
      .run();
    return c.json(paraLinha((await c.env.DB.prepare(`${SQL_LINHA} WHERE l.id = ?`).bind(r.meta.last_row_id).first())!), 201);
  } catch (e) {
    mapaUnico(e, { "linhas.marca_id": ["LINHA_DUPLICADA", "Esta marca já tem uma linha com este nome"] });
  }
});

// ------------------------------------------------------------------ clientes
export const clientes = new Hono<Ctx>();
clientes.use("*", autenticar, exigir(...LEITURA));

const paraCliente = (r: Record<string, any>) => ({
  id: r.id,
  nome: r.nome,
  email: r.email,
  telefone: r.telefone,
  endereco: r.endereco,
  active: !!r.is_active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

clientes.get("/", async (c) => {
  const s = c.req.query("search")?.trim();
  const { results } = s
    ? await c.env.DB
        .prepare("SELECT * FROM clientes WHERE lower(nome) LIKE ? ESCAPE '\\' ORDER BY nome COLLATE NOCASE")
        .bind(`%${s.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`)
        .all()
    : await c.env.DB.prepare("SELECT * FROM clientes ORDER BY nome COLLATE NOCASE").all();
  return c.json(results.map(paraCliente));
});
clientes.get("/:id", async (c) => {
  const r = await c.env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(id(c)).first();
  if (!r) throw naoEncontrado("Cliente não encontrado");
  return c.json(paraCliente(r));
});
clientes.post("/", async (c) => {
  const { dados: b } = await lerCorpo(c);
  const agora = agoraIso();
  const r = await c.env.DB
    .prepare("INSERT INTO clientes (nome, email, telefone, endereco, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)")
    .bind(texto(b.nome, "nome", 200), texto(b.email, "email", 100, false), texto(b.telefone, "telefone", 20, false), texto(b.endereco, "endereco", 255, false), agora, agora)
    .run();
  return c.json(paraCliente((await c.env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(r.meta.last_row_id).first())!), 201);
});
clientes.put("/:id", async (c) => {
  const cid = id(c);
  const { dados: b } = await lerCorpo(c);
  const atual = await c.env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(cid).first<Record<string, any>>();
  if (!atual) throw naoEncontrado("Cliente não encontrado");
  const tem = (k: string) => b[k] !== undefined;
  await c.env.DB
    .prepare("UPDATE clientes SET nome = ?, email = ?, telefone = ?, endereco = ?, is_active = ?, updated_at = ? WHERE id = ?")
    .bind(
      tem("nome") ? texto(b.nome, "nome", 200) : atual.nome,
      tem("email") ? texto(b.email, "email", 100, false) : atual.email,
      tem("telefone") ? texto(b.telefone, "telefone", 20, false) : atual.telefone,
      tem("endereco") ? texto(b.endereco, "endereco", 255, false) : atual.endereco,
      tem("active") ? (b.active ? 1 : 0) : atual.is_active,
      agoraIso(),
      cid,
    )
    .run();
  return c.json(paraCliente((await c.env.DB.prepare("SELECT * FROM clientes WHERE id = ?").bind(cid).first())!));
});
