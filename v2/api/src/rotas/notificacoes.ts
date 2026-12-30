import { Hono } from "hono";
import { inteiro, naoEncontrado, oneOf } from "../lib/erros";
import { id } from "../lib/http";
import { agoraIso } from "../lib/tempo";
import { autenticar, exigir } from "../middleware";
import type { Ctx } from "../tipos";

export const notificacoes = new Hono<Ctx>();
notificacoes.use("*", autenticar, exigir("ADMIN", "MANAGER", "AUDITOR"));

const paraNotif = (r: Record<string, any>) => ({
  id: r.id,
  tipo: r.tipo,
  titulo: r.titulo,
  mensagem: r.mensagem,
  produtoId: r.produto_id,
  loteId: r.lote_id,
  dadosAdicionais: r.dados_adicionais,
  status: r.status,
  lida: !!r.lida_em,
  dataCriacao: r.data_criacao,
  dataProcessamento: r.data_processamento,
  dataEnvio: r.data_envio,
});

notificacoes.get("/", async (c) => {
  const st = c.req.query("status");
  const limite = c.req.query("limit") ? inteiro(c.req.query("limit"), "limit", 1, 500) : 200;
  const { results } = st
    ? await c.env.DB
        .prepare("SELECT * FROM notificacoes WHERE status = ? ORDER BY id DESC LIMIT ?")
        .bind(oneOf(st, ["PENDENTE", "PROCESSADO", "ENVIADO", "FALHOU"] as const, "status"), limite)
        .all()
    : await c.env.DB.prepare("SELECT * FROM notificacoes ORDER BY id DESC LIMIT ?").bind(limite).all();
  return c.json(results.map(paraNotif));
});

notificacoes.put("/:id/read", async (c) => {
  const nid = id(c);
  await c.env.DB
    .prepare(
      `UPDATE notificacoes SET lida_em = COALESCE(lida_em, ?1),
         data_processamento = CASE status WHEN 'PENDENTE' THEN ?1 ELSE data_processamento END,
         status = CASE status WHEN 'PENDENTE' THEN 'PROCESSADO' ELSE status END
       WHERE id = ?2`,
    )
    .bind(agoraIso(), nid)
    .run();
  const n = await c.env.DB.prepare("SELECT * FROM notificacoes WHERE id = ?").bind(nid).first();
  if (!n) throw naoEncontrado("Notificação não encontrada");
  return c.json(paraNotif(n));
});

notificacoes.delete("/:id", async (c) => {
  const r = await c.env.DB.prepare("DELETE FROM notificacoes WHERE id = ?").bind(id(c)).run();
  if (!r.meta.changes) throw naoEncontrado("Notificação não encontrada");
  return c.body(null, 204);
});
