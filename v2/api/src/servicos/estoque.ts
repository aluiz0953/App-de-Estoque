import { conflito, dataIso, ehObjeto, inteiro, invalido, naoEncontrado, oneOf, texto } from "../lib/erros";
import { agoraIso, hojeSP } from "../lib/tempo";
import { stmtIdem, type Idem, type Resultado } from "./idem";

export const MOTIVOS_ENTRADA = ["COMPRA_RECEBIDA", "ESTOQUE_INICIAL", "DEVOLUCAO", "OUTRO"] as const;
export const MOTIVOS_SAIDA = ["VENDA", "DEVOLUCAO", "DANIFICADO", "VENCIDO", "PERDA", "CORRECAO_CONTAGEM", "OUTRO"] as const;
export type Estrategia = "FIFO" | "FEFO";
export const ESTRATEGIAS = ["FIFO", "FEFO"] as const;
/** Padrão dos fluxos do app (sync e confirmar pedido): validade mais próxima primeiro. */
export const estrategiaDe = (v: unknown): Estrategia => (v == null ? "FEFO" : oneOf(v, ESTRATEGIAS, "estrategia"));

/** Hora do aparelho (informativa): aceita de 30 dias atrás até agora, senão ignora. */
export function normalizarOcorrido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  const agora = Date.now();
  if (Number.isNaN(t) || t > agora + 60_000 || t < agora - 30 * 86400_000) return null;
  return new Date(t).toISOString();
}

/** Guarda do batch: falha (CHECK) se o statement anterior não alterou exatamente 1 linha. */
const guarda = (db: D1Database) =>
  db.prepare("INSERT INTO guarda_batch (ok) SELECT CASE WHEN changes() = 1 THEN 1 ELSE 0 END");
export const limparGuarda = (db: D1Database) => db.prepare("DELETE FROM guarda_batch");
export const ehFalhaDeGuarda = (e: unknown) => {
  const t = `${(e as Error)?.message ?? ""} ${((e as Error)?.cause as Error)?.message ?? ""}`;
  return /CHECK constraint failed: (ok = 1|guarda_batch)/.test(t); // o SQLite cita a expressão do CHECK, não a tabela
};
export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- consultas
const SQL_LOTE = `SELECT l.*, p.sku AS p_sku, p.nome AS p_nome, u.username AS u_username, u.full_name AS u_nome
  FROM lotes l JOIN produtos p ON p.id = l.produto_id LEFT JOIN usuarios u ON u.id = l.criado_por`;

export function paraLote(r: Record<string, any>) {
  return {
    id: r.id,
    produtoId: r.produto_id,
    produto: r.p_sku !== undefined ? { id: r.produto_id, sku: r.p_sku, nome: r.p_nome } : undefined,
    numeroLote: r.numero_lote,
    quantidade: r.quantidade,
    unidadeMedida: r.unidade_medida,
    dataFabricacao: r.data_fabricacao,
    dataValidade: r.data_validade,
    precoCustoLoteCentavos: r.preco_custo_lote_centavos,
    fornecedorId: r.fornecedor_id,
    localizacaoArquivo: r.localizacao_arquivo,
    status: r.status,
    criadoPor: { id: r.criado_por, username: r.u_username, fullName: r.u_nome },
    criadoEm: r.criado_em,
    atualizadoEm: r.atualizado_em,
  };
}

export async function carregarLote(db: D1Database, id: number) {
  const r = await db.prepare(`${SQL_LOTE} WHERE l.id = ?`).bind(id).first();
  return r ? paraLote(r) : null;
}

/** Lotes ATIVO e VENCIDO com saldo (o app mostra "Vencidos"); só ATIVO sai por FIFO/FEFO. */
export async function lotesAtivos(db: D1Database, produtoId: number) {
  const { results } = await db
    .prepare(`${SQL_LOTE} WHERE l.produto_id = ? AND (l.status = 'ATIVO' OR (l.status = 'VENCIDO' AND l.quantidade > 0)) ORDER BY l.data_validade ASC, l.id ASC`)
    .bind(produtoId)
    .all();
  return results.map(paraLote);
}

/** Lotes com saldo de todos os produtos numa consulta só (lista de estoque do app). */
export async function lotesComSaldo(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT produto_id, numero_lote, quantidade, data_validade, preco_custo_lote_centavos FROM lotes
       WHERE quantidade > 0 AND status IN ('ATIVO','VENCIDO') ORDER BY produto_id, data_validade, id`,
    )
    .all<Record<string, any>>();
  return results.map((r) => ({
    produtoId: r.produto_id,
    numeroLote: r.numero_lote,
    quantidade: r.quantidade,
    dataValidade: r.data_validade || null,
    precoCustoLoteCentavos: r.preco_custo_lote_centavos,
  }));
}

// ---------------------------------------------------------------- entrada
export async function entrada(db: D1Database, usuarioId: number, b: unknown, idem?: Idem): Promise<Resultado> {
  if (!ehObjeto(b)) throw invalido("Corpo inválido");
  const produtoId = inteiro(b.produtoId, "produtoId", 1);
  const numeroLote = texto(b.numeroLote, "numeroLote", 50)!;
  const quantidade = inteiro(b.quantidade, "quantidade", 1);
  const custo = inteiro(b.precoCustoCentavos, "precoCustoCentavos", 1);
  const validade = dataIso(b.dataValidade, "dataValidade");
  const motivo = oneOf(b.motivo, MOTIVOS_ENTRADA, "motivo");
  const fornecedorId = b.fornecedorId == null ? null : inteiro(b.fornecedorId, "fornecedorId", 1);
  const local = texto(b.localizacaoArquivo, "localizacaoArquivo", 100, false);
  const ocorrido = normalizarOcorrido(b.ocorridoEm);

  if (!(await db.prepare("SELECT 1 FROM produtos WHERE id = ?").bind(produtoId).first())) throw naoEncontrado("Produto não encontrado");
  if (fornecedorId && !(await db.prepare("SELECT 1 FROM fornecedores WHERE id = ?").bind(fornecedorId).first()))
    throw invalido("Fornecedor não encontrado");

  const agora = agoraIso();
  const stmts = [
    db
      .prepare(
        `INSERT INTO lotes (produto_id, numero_lote, quantidade, unidade_medida, data_validade, preco_custo_lote_centavos,
           fornecedor_id, localizacao_arquivo, status, criado_por, criado_em, atualizado_em)
         VALUES (?, ?, ?, 'UNIDADE', ?, ?, ?, ?, 'ATIVO', ?, ?, ?)`,
      )
      .bind(produtoId, numeroLote, quantidade, validade, custo, fornecedorId, local, usuarioId, agora, agora),
  ];
  if (idem) stmts.push(stmtIdem(db, idem, 201, { recurso: "lote" }));
  stmts.push(
    db
      .prepare(
        `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estrategia, motivo, data_movimentacao, ocorrido_em, usuario_id)
         VALUES (?, 'ENTRADA', ?, NULL, ?, ?, ?, ?)`,
      )
      .bind(produtoId, quantidade, motivo, agora, ocorrido, usuarioId),
  );
  const r = await db.batch(stmts);
  const id = r[0].meta.last_row_id as number;
  return { status: 201, body: await carregarLote(db, id), idemGravada: !!idem };
}

// ---------------------------------------------------------------- saída
type Plano =
  | { ok: true; stmts: D1PreparedStatement[]; consumidos: { loteId: number; quantidade: number }[] }
  | { ok: false; disponivel: number };

/**
 * Lê os lotes na ordem da estratégia e monta os statements da saída (tudo-ou-nada).
 * Motivo VENCIDO baixa só lotes vencidos (validade mais antiga primeiro); os demais, só lotes ATIVO dentro da validade.
 * Cada UPDATE confere quantidade e status lidos; a guarda aborta o batch se algum não aplicou.
 */
export async function montarSaida(
  db: D1Database,
  usuarioId: number,
  p: { produtoId: number; quantidade: number; motivo: string; detalhe: string | null; estrategia: Estrategia; ocorrido: string | null },
): Promise<Plano> {
  const vencido = p.motivo === "VENCIDO";
  const estrategia = vencido ? "FEFO" : p.estrategia;
  // FEFO: validade mais próxima; sem validade por último; desempate pela entrada
  const ordem =
    estrategia === "FIFO"
      ? "criado_em ASC, id ASC"
      : "(data_validade IS NULL OR data_validade = '') ASC, data_validade ASC, criado_em ASC, id ASC";
  const { results } = await db
    // Mesmo critério do Cron (validade <= hoje = vencido): lote vencido não sai entre a virada do dia e o job das 07:00.
    .prepare(
      `SELECT id, quantidade, status FROM lotes WHERE produto_id = ? AND quantidade > 0
         AND ${
           vencido
             ? "status IN ('ATIVO','VENCIDO') AND data_validade <> '' AND data_validade <= ?"
             : "status = 'ATIVO' AND (data_validade IS NULL OR data_validade = '' OR data_validade > ?)"
         } ORDER BY ${ordem}`,
    )
    .bind(p.produtoId, hojeSP())
    .all<{ id: number; quantidade: number; status: string }>();
  const disponivel = results.reduce((s, l) => s + l.quantidade, 0);
  if (disponivel < p.quantidade) return { ok: false, disponivel };

  const agora = agoraIso();
  const stmts: D1PreparedStatement[] = [];
  const consumidos: { loteId: number; quantidade: number }[] = [];
  let restante = p.quantidade;
  for (const l of results) {
    if (restante === 0) break;
    const usar = Math.min(l.quantidade, restante);
    restante -= usar;
    consumidos.push({ loteId: l.id, quantidade: usar });
    stmts.push(
      db
        .prepare(
          `UPDATE lotes SET quantidade = quantidade - ?1,
             status = CASE WHEN quantidade - ?1 = 0 THEN 'BLOQUEADO' ELSE status END,
             atualizado_por = ?2, atualizado_em = ?3
           WHERE id = ?4 AND quantidade = ?5 AND status = ?6`,
        )
        .bind(usar, usuarioId, agora, l.id, l.quantidade, l.status),
      guarda(db),
    );
  }
  stmts.push(
    db
      .prepare(
        `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estrategia, motivo, detalhe, data_movimentacao, ocorrido_em, usuario_id)
         VALUES (?, 'SAIDA', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(p.produtoId, p.quantidade, estrategia, p.motivo, p.detalhe, agora, p.ocorrido, usuarioId),
  );
  return { ok: true, stmts, consumidos };
}

export async function saida(db: D1Database, usuarioId: number, b: unknown, estrategia: Estrategia, idem?: Idem): Promise<Resultado> {
  if (!ehObjeto(b)) throw invalido("Corpo inválido");
  const produtoId = inteiro(b.produtoId, "produtoId", 1);
  const quantidade = inteiro(b.quantidade, "quantidade", 1);
  const motivo = oneOf(b.motivo, MOTIVOS_SAIDA, "motivo");
  const detalhe = texto(b.detalhe, "detalhe", 50, false);
  const ocorrido = normalizarOcorrido(b.ocorridoEm);
  if (!(await db.prepare("SELECT 1 FROM produtos WHERE id = ?").bind(produtoId).first())) throw naoEncontrado("Produto não encontrado");

  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const plano = await montarSaida(db, usuarioId, { produtoId, quantidade, motivo, detalhe, estrategia, ocorrido });
    if (!plano.ok)
      return {
        status: 409,
        body: { sucesso: false, codigo: "ESTOQUE_INSUFICIENTE", mensagem: "Estoque insuficiente", disponivel: plano.disponivel },
      };
    const corpo = {
      sucesso: true,
      mensagem: `Estoque retirado com sucesso usando ${estrategia}`,
      lotesConsumidos: plano.consumidos,
    };
    const stmts = [...plano.stmts];
    if (idem) stmts.push(stmtIdem(db, idem, 200, { json: corpo }));
    stmts.push(limparGuarda(db));
    try {
      await db.batch(stmts);
      return { status: 200, body: corpo, idemGravada: !!idem };
    } catch (e) {
      if (!ehFalhaDeGuarda(e)) throw e;
      await esperar(25 * tentativa); // outro escritor mexeu nos lotes: relê e tenta de novo
    }
  }
  throw conflito("CONFLITO_CONCORRENCIA", "Estoque alterado por outra operação; tente novamente.");
}

// ---------------------------------------------------------------- consultas de estoque
export async function disponibilidade(db: D1Database, produtoId: number, hoje: string, hoje30: string) {
  const p = await db.prepare("SELECT preco_venda_centavos AS venda FROM produtos WHERE id = ?").bind(produtoId).first<{ venda: number }>();
  if (!p) throw naoEncontrado("Produto não encontrado");
  const r = await db
    .prepare(
      `SELECT
        COALESCE(SUM(quantidade),0) AS total,
        COALESCE(SUM(CASE WHEN status='RESERVADO' THEN quantidade END),0) AS reservada,
        COALESCE(SUM(CASE WHEN data_validade < ?1 THEN quantidade END),0) AS vencida,
        COALESCE(SUM(CASE WHEN data_validade >= ?1 AND data_validade < ?2 THEN quantidade END),0) AS proximos,
        COALESCE(SUM(CASE WHEN status='ATIVO' AND data_validade >= ?1 THEN quantidade END),0) AS disponivel,
        COALESCE(SUM(CASE WHEN status='ATIVO' AND data_validade >= ?1 THEN quantidade * COALESCE(preco_custo_lote_centavos,0) END),0) AS custo
       FROM lotes WHERE produto_id = ?3`,
    )
    .bind(hoje, hoje30, produtoId)
    .first<Record<string, number>>();
  return {
    quantidadeTotal: r!.total,
    quantidadeDisponivel: r!.disponivel,
    quantidadeReservada: r!.reservada,
    quantidadeVencida: r!.vencida,
    quantidadeVencendoProximos30Dias: r!.proximos,
    valorTotalCustoCentavos: r!.custo,
    valorTotalVendaCentavos: r!.disponivel * p.venda,
  };
}

export async function resumo(db: D1Database) {
  const r = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM produtos WHERE is_active = 1) AS produtos,
        (SELECT COUNT(*) FROM lotes WHERE status = 'ATIVO') AS ativos,
        (SELECT COUNT(*) FROM lotes WHERE status = 'VENCIDO') AS vencidos,
        COALESCE((SELECT SUM(l.quantidade * COALESCE(l.preco_custo_lote_centavos,0)) FROM lotes l WHERE l.status='ATIVO'),0) AS custo,
        COALESCE((SELECT SUM(l.quantidade * p.preco_venda_centavos) FROM lotes l JOIN produtos p ON p.id=l.produto_id WHERE l.status='ATIVO'),0) AS venda`,
    )
    .first<Record<string, number>>();
  return {
    totalProdutos: r!.produtos,
    totalLotesAtivos: r!.ativos,
    totalLotesVencidos: r!.vencidos,
    valorTotalEstoqueCentavos: r!.custo,
    lucroPotencialCentavos: r!.venda - r!.custo,
  };
}

const SQL_MOV = `SELECT m.*, p.sku, p.nome AS p_nome, p.is_active AS p_active, li.id AS linha_id, li.nome AS linha_nome,
    ma.id AS marca_id, ma.nome AS marca_nome, u.username, u.full_name
  FROM movimentacoes_estoque m JOIN produtos p ON p.id = m.produto_id JOIN linhas li ON li.id = p.linha_id
  JOIN marcas ma ON ma.id = li.marca_id LEFT JOIN usuarios u ON u.id = m.usuario_id`;

export function paraMov(r: Record<string, any>) {
  return {
    id: r.id,
    tipo: r.tipo,
    quantidade: r.quantidade,
    estrategia: r.estrategia,
    motivo: r.motivo,
    detalhe: r.detalhe,
    dataMovimentacao: r.data_movimentacao,
    ocorridoEm: r.ocorrido_em,
    usuario: r.usuario_id ? { id: r.usuario_id, username: r.username, fullName: r.full_name } : null,
    produto: {
      id: r.produto_id,
      sku: r.sku,
      nome: r.p_nome,
      active: !!r.p_active,
      linha: { id: r.linha_id, nome: r.linha_nome, marca: { id: r.marca_id, nome: r.marca_nome } },
    },
  };
}

export async function movimentacoesRecentes(db: D1Database, dias: number, tipo: string) {
  const desde = new Date(Date.now() - dias * 86400_000).toISOString();
  const { results } = await db
    .prepare(`${SQL_MOV} WHERE m.tipo = ? AND m.data_movimentacao >= ? AND p.is_active = 1 ORDER BY m.data_movimentacao DESC, m.id DESC`)
    .bind(tipo, desde)
    .all();
  return results.map(paraMov);
}

export async function historico(
  db: D1Database,
  f: { produtoId?: number; usuarioId?: number; tipo?: string; motivo?: string; detalhe?: string; ini?: string; fimExclusivo?: string },
  page: number,
  size: number,
) {
  const w: string[] = [];
  const a: unknown[] = [];
  const add = (cond: string, v: unknown) => (w.push(cond), a.push(v));
  if (f.produtoId) add("m.produto_id = ?", f.produtoId);
  if (f.usuarioId) add("m.usuario_id = ?", f.usuarioId);
  if (f.tipo) add("m.tipo = ?", f.tipo);
  if (f.motivo) add("m.motivo = ?", f.motivo);
  if (f.detalhe !== undefined) add("COALESCE(m.detalhe, '') = ?", f.detalhe); // vazio = sem detalhe
  if (f.ini) add("m.data_movimentacao >= ?", f.ini);
  if (f.fimExclusivo) add("m.data_movimentacao < ?", f.fimExclusivo);
  const where = w.length ? ` WHERE ${w.join(" AND ")}` : "";
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM movimentacoes_estoque m${where}`).bind(...a).first<{ n: number }>())!.n;
  const { results } = await db
    .prepare(`${SQL_MOV}${where} ORDER BY m.data_movimentacao DESC, m.id DESC LIMIT ? OFFSET ?`)
    .bind(...a, size, page * size)
    .all();
  return pagina(results.map(paraMov), page, size, total);
}

export function pagina<T>(content: T[], number: number, size: number, totalElements: number) {
  const totalPages = Math.ceil(totalElements / size);
  return { content, number, size, totalElements, totalPages, first: number === 0, last: number >= totalPages - 1 };
}
