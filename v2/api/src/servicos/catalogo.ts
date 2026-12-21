import { hojeSP, somaDias } from "../lib/tempo";

/** margem em pontos-base (1/100 de %), arredondada half-up (afastando do zero), tudo em inteiros. */
export function margemBps(custo: number, venda: number): number {
  if (venda <= 0) return 0;
  const num = (venda - custo) * 10000;
  const q = Math.floor((2 * Math.abs(num) + venda) / (2 * venda));
  return num < 0 ? -q : q;
}
export const margemPercentual = (custo: number, venda: number) => margemBps(custo, venda) / 100;
export const categoriaMargem = (m: number) => (m < 20 ? "Baixa" : m <= 40 ? "Média" : "Alta");

const SQL_PRODUTO = `SELECT p.*, li.nome AS linha_nome, li.is_active AS linha_active, ma.id AS marca_id, ma.nome AS marca_nome,
    COALESCE(a.qtd,0) AS qtd, COALESCE(a.venc,0) AS venc, COALESCE(a.prox,0) AS prox
  FROM produtos p JOIN linhas li ON li.id = p.linha_id JOIN marcas ma ON ma.id = li.marca_id
  LEFT JOIN (SELECT produto_id, SUM(quantidade) AS qtd,
      SUM(CASE WHEN data_validade < ?1 THEN quantidade ELSE 0 END) AS venc,
      SUM(CASE WHEN data_validade >= ?1 AND data_validade < ?2 THEN quantidade ELSE 0 END) AS prox
    FROM lotes WHERE status = 'ATIVO' GROUP BY produto_id) a ON a.produto_id = p.id`;

export function paraProduto(r: Record<string, any>) {
  const m = margemPercentual(r.preco_custo_centavos, r.preco_venda_centavos);
  return {
    id: r.id,
    sku: r.sku,
    nome: r.nome,
    descricao: r.descricao,
    barcodeEan13: r.barcode_ean13,
    barcodeUpc: r.barcode_upc,
    alturaCm: r.altura_cm,
    larguraCm: r.largura_cm,
    profundidadeCm: r.profundidade_cm,
    pesoGramas: r.peso_gramas,
    precoCustoCentavos: r.preco_custo_centavos,
    precoVendaCentavos: r.preco_venda_centavos,
    tipoProduto: r.tipo_produto,
    fragrancia: r.fragrancia,
    estoqueMinimo: r.estoque_minimo,
    estoqueMaximo: r.estoque_maximo,
    active: !!r.is_active,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    linha: {
      id: r.linha_id,
      nome: r.linha_nome,
      active: !!r.linha_active,
      marca: { id: r.marca_id, nome: r.marca_nome },
    },
    quantidadeTotal: r.qtd,
    valorTotalEstoqueCentavos: r.qtd * r.preco_venda_centavos,
    quantidadeVencida: r.venc,
    quantidadeVencendoProximos30Dias: r.prox,
    margemLucroPercentual: m,
    categoriaMargem: categoriaMargem(m),
  };
}

const esc = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export interface FiltroProduto {
  id?: number;
  sku?: string;
  search?: string;
  marcaId?: number;
  linhaId?: number;
  tipoProduto?: string;
  fragrancia?: string;
  incluirInativos?: boolean;
}

export async function consultarProdutos(db: D1Database, f: FiltroProduto) {
  const hoje = hojeSP();
  const w: string[] = [];
  const a: unknown[] = [hoje, somaDias(hoje, 30)];
  const add = (c: string, v: unknown) => (a.push(v), w.push(c.replace("?", `?${a.length}`)));
  if (f.id) add("p.id = ?", f.id);
  if (f.sku) add("p.sku = ?", f.sku);
  if (!f.incluirInativos && !f.id && !f.sku) w.push("p.is_active = 1");
  if (f.marcaId) add("ma.id = ?", f.marcaId);
  if (f.linhaId) add("li.id = ?", f.linhaId);
  if (f.tipoProduto) add("lower(p.tipo_produto) = lower(?)", f.tipoProduto);
  if (f.fragrancia) add("lower(p.fragrancia) = lower(?)", f.fragrancia);
  if (f.search) {
    a.push(`%${esc(f.search.toLowerCase())}%`);
    const n = a.length;
    w.push(
      `(lower(p.nome) LIKE ?${n} ESCAPE '\\' OR lower(p.sku) LIKE ?${n} ESCAPE '\\' OR lower(li.nome) LIKE ?${n} ESCAPE '\\' OR lower(ma.nome) LIKE ?${n} ESCAPE '\\')`,
    );
  }
  const sql = `${SQL_PRODUTO}${w.length ? ` WHERE ${w.join(" AND ")}` : ""} ORDER BY p.nome COLLATE NOCASE, p.id`;
  const { results } = await db.prepare(sql).bind(...a).all();
  return results.map(paraProduto);
}

export async function produtoPorId(db: D1Database, id: number) {
  return (await consultarProdutos(db, { id }))[0] ?? null;
}
