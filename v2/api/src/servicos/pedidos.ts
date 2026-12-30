import { conflito, ehObjeto, inteiro, invalido, naoEncontrado, oneOf, texto } from "../lib/erros";
import { agoraIso } from "../lib/tempo";
import { type Estrategia, ehFalhaDeGuarda, esperar, limparGuarda, montarSaida } from "./estoque";
import { stmtIdem, type Idem, type Resultado } from "./idem";

const SQL_PEDIDO = `SELECT pe.*, c.nome AS c_nome, c.email AS c_email, c.telefone AS c_tel, c.endereco AS c_end, c.is_active AS c_active,
    c.created_at AS c_created, c.updated_at AS c_updated, u.username AS u_username, u.full_name AS u_nome
  FROM pedidos pe JOIN clientes c ON c.id = pe.cliente_id LEFT JOIN usuarios u ON u.id = pe.criado_por`;

export async function carregarPedido(db: D1Database, id: number) {
  const r = await db.prepare(`${SQL_PEDIDO} WHERE pe.id = ?`).bind(id).first<Record<string, any>>();
  if (!r) return null;
  const { results } = await db
    .prepare(
      `SELECT i.id, i.quantidade, i.preco_unitario_centavos, p.id AS pid, p.sku, p.nome
       FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id WHERE i.pedido_id = ? ORDER BY i.id`,
    )
    .bind(id)
    .all<Record<string, any>>();
  return montar(r, results);
}

function montar(r: Record<string, any>, itens: Record<string, any>[]) {
  return {
    id: r.id,
    cliente: {
      id: r.cliente_id,
      nome: r.c_nome,
      email: r.c_email,
      telefone: r.c_tel,
      endereco: r.c_end,
      active: !!r.c_active,
      createdAt: r.c_created,
      updatedAt: r.c_updated,
    },
    status: r.status,
    itens: itens.map((i) => ({
      id: i.id,
      produto: { id: i.pid, sku: i.sku, nome: i.nome },
      quantidade: i.quantidade,
      precoUnitarioCentavos: i.preco_unitario_centavos,
    })),
    valorTotalCentavos: r.valor_total_centavos,
    observacoes: r.observacoes,
    criadoPor: r.criado_por ? { id: r.criado_por, username: r.u_username, fullName: r.u_nome } : null,
    dataCriacao: r.data_criacao,
    dataAtualizacao: r.data_atualizacao,
  };
}

export async function listarPedidos(db: D1Database, f: { clienteId?: number; status?: string }, page: number, size: number) {
  const w: string[] = [];
  const a: unknown[] = [];
  if (f.clienteId) (w.push("pe.cliente_id = ?"), a.push(f.clienteId));
  if (f.status) (w.push("pe.status = ?"), a.push(f.status));
  const where = w.length ? ` WHERE ${w.join(" AND ")}` : "";
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM pedidos pe${where}`).bind(...a).first<{ n: number }>())!.n;
  const { results } = await db
    .prepare(`${SQL_PEDIDO}${where} ORDER BY pe.data_criacao DESC, pe.id DESC LIMIT ? OFFSET ?`)
    .bind(...a, size, page * size)
    .all<Record<string, any>>();
  const ids = results.map((r) => r.id);
  const itens = ids.length
    ? (
        await db
          .prepare(
            `SELECT i.pedido_id, i.id, i.quantidade, i.preco_unitario_centavos, p.id AS pid, p.sku, p.nome
             FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id WHERE i.pedido_id IN (${ids.map(() => "?").join(",")}) ORDER BY i.id`,
          )
          .bind(...ids)
          .all<Record<string, any>>()
      ).results
    : [];
  const content = results.map((r) => montar(r, itens.filter((i) => i.pedido_id === r.id)));
  const totalPages = Math.ceil(total / size);
  return { content, number: page, size, totalElements: total, totalPages, first: page === 0, last: page >= totalPages - 1 };
}

export async function criarPedido(db: D1Database, usuarioId: number, b: unknown, idem?: Idem): Promise<Resultado> {
  if (!ehObjeto(b)) throw invalido("Corpo inválido");
  const clienteId = inteiro(b.clienteId, "clienteId", 1);
  const obs = texto(b.observacoes, "observacoes", 500, false);
  if (!Array.isArray(b.itens) || b.itens.length === 0) throw invalido("O pedido precisa de ao menos um item");
  if (b.itens.length > 200) throw invalido("Itens demais (máx. 200)");
  if (!(await db.prepare("SELECT 1 FROM clientes WHERE id = ?").bind(clienteId).first())) throw invalido("Cliente não encontrado");

  const itens: { produtoId: number; quantidade: number; preco: number }[] = [];
  for (const it of b.itens) {
    if (!ehObjeto(it)) throw invalido("Item inválido");
    const produtoId = inteiro(it.produtoId, "produtoId", 1);
    const quantidade = inteiro(it.quantidade, "quantidade", 1);
    const p = await db.prepare("SELECT preco_venda_centavos AS v FROM produtos WHERE id = ?").bind(produtoId).first<{ v: number }>();
    if (!p) throw invalido(`Produto ${produtoId} não encontrado`);
    itens.push({ produtoId, quantidade, preco: p.v });
  }
  const total = itens.reduce((s, i) => s + i.preco * i.quantidade, 0);
  const agora = agoraIso();
  const stmts = [
    db
      .prepare(
        `INSERT INTO pedidos (cliente_id, status, valor_total_centavos, observacoes, criado_por, data_criacao)
         VALUES (?, 'PENDENTE', ?, ?, ?, ?)`,
      )
      .bind(clienteId, total, obs, usuarioId, agora),
    // o batch do D1 é serial: MAX(id) logo após o INSERT é o pedido recém-criado
    ...itens.map((i) =>
      db
        .prepare("INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario_centavos) VALUES ((SELECT MAX(id) FROM pedidos), ?, ?, ?)")
        .bind(i.produtoId, i.quantidade, i.preco),
    ),
  ];
  if (idem) stmts.push(stmtIdem(db, idem, 201, { recurso: "pedido" }));
  const r = await db.batch(stmts);
  return { status: 201, body: await carregarPedido(db, r[0].meta.last_row_id as number), idemGravada: !!idem };
}

export async function confirmarPedido(db: D1Database, usuarioId: number, id: number, idem?: Idem, estrategia: Estrategia = "FEFO"): Promise<Resultado> {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const ped = await db.prepare("SELECT status FROM pedidos WHERE id = ?").bind(id).first<{ status: string }>();
    if (!ped) throw naoEncontrado("Pedido não encontrado");
    if (ped.status !== "PENDENTE") throw conflito("TRANSICAO_INVALIDA", `Apenas pedidos pendentes podem ser confirmados (status atual: ${ped.status}).`);

    const { results } = await db
      .prepare(
        `SELECT i.produto_id, p.nome, SUM(i.quantidade) AS qtd FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id
         WHERE i.pedido_id = ? GROUP BY i.produto_id ORDER BY MIN(i.id)`,
      )
      .bind(id)
      .all<{ produto_id: number; nome: string; qtd: number }>();

    const agora = agoraIso();
    const stmts: D1PreparedStatement[] = [
      db.prepare("UPDATE pedidos SET status = 'CONFIRMADO', data_atualizacao = ? WHERE id = ? AND status = 'PENDENTE'").bind(agora, id),
      db.prepare("INSERT INTO guarda_batch (ok) SELECT CASE WHEN changes() = 1 THEN 1 ELSE 0 END"),
    ];
    for (const it of results) {
      const plano = await montarSaida(db, usuarioId, {
        produtoId: it.produto_id,
        quantidade: it.qtd,
        motivo: "VENDA",
        detalhe: "Pedido confirmado",
        estrategia,
        ocorrido: null,
      });
      if (!plano.ok) throw conflito("ESTOQUE_INSUFICIENTE", `Estoque insuficiente para: ${it.nome}`, { disponivel: plano.disponivel });
      stmts.push(...plano.stmts);
    }
    if (idem) stmts.push(stmtIdem(db, idem, 200, { recurso: "pedido", id }));
    stmts.push(limparGuarda(db));
    try {
      await db.batch(stmts);
      return { status: 200, body: await carregarPedido(db, id), idemGravada: !!idem };
    } catch (e) {
      if (!ehFalhaDeGuarda(e)) throw e;
      await esperar(25 * tentativa);
    }
  }
  throw conflito("CONFLITO_CONCORRENCIA", "Pedido ou estoque alterado por outra operação; tente novamente.");
}

async function mudarStatus(db: D1Database, id: number, de: string, para: string, msg: string) {
  const r = await db
    .prepare("UPDATE pedidos SET status = ?, data_atualizacao = ? WHERE id = ? AND status = ?")
    .bind(para, agoraIso(), id, de)
    .run();
  if (r.meta.changes === 1) return carregarPedido(db, id);
  const ped = await db.prepare("SELECT status FROM pedidos WHERE id = ?").bind(id).first<{ status: string }>();
  if (!ped) throw naoEncontrado("Pedido não encontrado");
  throw conflito("TRANSICAO_INVALIDA", msg.replace("{s}", ped.status));
}

export const cancelarPedido = (db: D1Database, id: number) =>
  mudarStatus(
    db,
    id,
    "PENDENTE",
    "CANCELADO",
    "Apenas pedidos pendentes podem ser cancelados. Este pedido já movimentou estoque - ajuste manualmente pela tela de Estoque se necessário.",
  );

export async function avancarPedido(db: D1Database, id: number, alvo: unknown) {
  if (alvo === "CANCELADO") throw invalido("Use o endpoint de cancelamento.");
  if (alvo === "CONFIRMADO") throw invalido("Use o endpoint de confirmação (movimenta estoque).");
  const status = oneOf(alvo, ["ENVIADO", "ENTREGUE"] as const, "status");
  const de = status === "ENVIADO" ? "CONFIRMADO" : "ENVIADO";
  return mudarStatus(db, id, de, status, `Transição de status inválida: {s} -> ${status}`);
}
