import { agoraIso, diasEntre, somaDias } from "../lib/tempo";

interface LoteVencido {
  id: number;
  produto_id: number;
  numero_lote: string;
  quantidade: number;
  unidade_medida: string;
  data_validade: string;
  nome: string;
  sku: string;
}

/**
 * Marca VENCIDO todo lote com data_validade <= hoje (inclui RESERVADO/BLOQUEADO). Não cria movimentação.
 * Devolve a contagem e os lotes COM saldo que acabaram de vencer (alimentam a notificação VENCIDO,
 * já que depois do UPDATE eles deixam de casar com `status <> 'VENCIDO'`).
 */
export async function processarVencimentos(db: D1Database, hoje: string) {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.produto_id, l.numero_lote, l.quantidade, l.unidade_medida, l.data_validade, p.nome, p.sku
       FROM lotes l JOIN produtos p ON p.id = l.produto_id
       WHERE l.data_validade <= ? AND l.status <> 'VENCIDO' AND l.quantidade > 0`,
    )
    .bind(hoje)
    .all<LoteVencido>();
  const r = await db
    .prepare("UPDATE lotes SET status = 'VENCIDO', atualizado_em = ? WHERE data_validade <= ? AND status <> 'VENCIDO'")
    .bind(agoraIso(), hoje)
    .run();
  return { marcados: r.meta.changes as number, comSaldo: results };
}

/** Já existe aviso igual pendente, ou processado/enviado nos últimos 7 dias? */
async function jaNotificado(db: D1Database, tipo: string, col: "produto_id" | "lote_id", id: number, agora: Date) {
  const desde = new Date(agora.getTime() - 7 * 86400_000).toISOString();
  return !!(await db
    .prepare(
      `SELECT 1 FROM notificacoes WHERE tipo = ?1 AND ${col} = ?2
       AND (status = 'PENDENTE' OR (status IN ('PROCESSADO','ENVIADO') AND data_criacao >= ?3)) LIMIT 1`,
    )
    .bind(tipo, id, desde)
    .first());
}

const inserir = (db: D1Database, tipo: string, titulo: string, msg: string, produtoId: number, loteId: number | null, dados: unknown) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO notificacoes (tipo, titulo, mensagem, produto_id, lote_id, dados_adicionais, status, data_criacao)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE', ?)`,
    )
    .bind(tipo, titulo, msg, produtoId, loteId, JSON.stringify(dados), agoraIso());

export async function gerarNotificacoes(db: D1Database, hoje: string, vencidosAgora: LoteVencido[], agora = new Date()) {
  let criadas = 0;
  const novas: D1PreparedStatement[] = [];

  // estoque baixo (tipo ESTOQUE_CRITICO no banco): produto ativo com soma dos lotes ATIVO < mínimo (mínimo 0 nunca alerta)
  const { results: criticos } = await db
    .prepare(
      `SELECT p.id, p.nome, p.sku, p.estoque_minimo AS minimo, COALESCE(SUM(l.quantidade),0) AS qtd
       FROM produtos p LEFT JOIN lotes l ON l.produto_id = p.id AND l.status = 'ATIVO'
       WHERE p.is_active = 1 AND p.estoque_minimo > 0
       GROUP BY p.id HAVING COALESCE(SUM(l.quantidade),0) < p.estoque_minimo`,
    )
    .all<{ id: number; nome: string; sku: string; minimo: number; qtd: number }>();
  for (const p of criticos) {
    if (await jaNotificado(db, "ESTOQUE_CRITICO", "produto_id", p.id, agora)) continue;
    novas.push(
      inserir(
        db,
        "ESTOQUE_CRITICO",
        `Estoque baixo: ${p.nome}`,
        `O produto ${p.nome} (SKU: ${p.sku}) está com estoque baixo. Quantidade disponível: ${p.qtd}, Estoque mínimo: ${p.minimo}.`,
        p.id,
        null,
        { quantidade_atual: p.qtd, estoque_minimo: p.minimo },
      ),
    );
  }

  // vencimento próximo: hoje <= validade <= hoje+30, com saldo, ainda não vencido
  const { results: proximos } = await db
    .prepare(
      `SELECT l.id, l.produto_id, l.numero_lote, l.quantidade, l.unidade_medida, l.data_validade, p.nome, p.sku
       FROM lotes l JOIN produtos p ON p.id = l.produto_id
       WHERE l.data_validade BETWEEN ? AND ? AND l.status IN ('ATIVO','RESERVADO') AND l.quantidade > 0`,
    )
    .bind(hoje, somaDias(hoje, 30))
    .all<LoteVencido>();
  for (const l of proximos) {
    if (await jaNotificado(db, "VENCIMENTO_PROXIMO", "lote_id", l.id, agora)) continue;
    const dias = diasEntre(hoje, l.data_validade);
    novas.push(
      inserir(
        db,
        "VENCIMENTO_PROXIMO",
        `Vencimento Próximo: ${l.nome}`,
        `O lote ${l.numero_lote} do produto ${l.nome} (SKU: ${l.sku}) vence em ${dias} dia(s), em ${l.data_validade}. Quantidade: ${l.quantidade} ${l.unidade_medida}.`,
        l.produto_id,
        l.id,
        { dias_para_vencer: dias, data_validade: l.data_validade, quantidade: l.quantidade },
      ),
    );
  }

  for (const l of vencidosAgora) {
    if (await jaNotificado(db, "VENCIDO", "lote_id", l.id, agora)) continue;
    const dias = diasEntre(l.data_validade, hoje);
    novas.push(
      inserir(
        db,
        "VENCIDO",
        `Produto Vencido: ${l.nome}`,
        `O lote ${l.numero_lote} do produto ${l.nome} (SKU: ${l.sku}) venceu em ${l.data_validade}. Quantidade: ${l.quantidade} ${l.unidade_medida}.`,
        l.produto_id,
        l.id,
        { dias_vencido: dias, data_validade: l.data_validade, quantidade: l.quantidade },
      ),
    );
  }

  if (novas.length) {
    for (let i = 0; i < novas.length; i += 50) {
      const r = await db.batch(novas.slice(i, i + 50));
      criadas += r.reduce((s, x) => s + (x.meta.changes as number), 0);
    }
  }
  // geração já deixa tudo PROCESSADO (entra no e-mail das 07:30)
  await db
    .prepare("UPDATE notificacoes SET status = 'PROCESSADO', data_processamento = ? WHERE status = 'PENDENTE'")
    .bind(agoraIso())
    .run();
  return criadas;
}

/** Cron 07:00 BRT. `hoje` vem do chamador (testável). */
export async function rotinaDiaria(db: D1Database, hoje: string) {
  const v = await processarVencimentos(db, hoje);
  const criadas = await gerarNotificacoes(db, hoje, v.comSaldo);
  return { lotesVencidos: v.marcados, notificacoes: criadas };
}
