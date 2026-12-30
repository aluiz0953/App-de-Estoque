import { Hono } from "hono";
import { inteiro, naoEncontrado, oneOf } from "../lib/erros";
import { id, idemDe, lerCorpo, responder } from "../lib/http";
import { autenticar, leituraComAuditor } from "../middleware";
import { estrategiaDe } from "../servicos/estoque";
import { comIdem } from "../servicos/idem";
import { avancarPedido, cancelarPedido, carregarPedido, confirmarPedido, criarPedido, listarPedidos } from "../servicos/pedidos";
import type { Ctx } from "../tipos";

export const pedidos = new Hono<Ctx>();
pedidos.use("*", autenticar, leituraComAuditor);

pedidos.get("/", async (c) => {
  const q = c.req.query();
  const size = q.size ? Math.min(100, Math.max(1, inteiro(q.size, "size"))) : 20;
  const page = q.page ? Math.max(0, inteiro(q.page, "page")) : 0;
  const status = q.status ? oneOf(q.status, ["PENDENTE", "CONFIRMADO", "ENVIADO", "ENTREGUE", "CANCELADO"] as const, "status") : undefined;
  return c.json(await listarPedidos(c.env.DB, { clienteId: q.clienteId ? inteiro(q.clienteId, "clienteId", 1) : undefined, status }, page, size));
});

pedidos.get("/:id", async (c) => {
  const p = await carregarPedido(c.env.DB, id(c));
  if (!p) throw naoEncontrado("Pedido não encontrado");
  return c.json(p);
});

pedidos.post("/", async (c) => {
  const { raw, dados } = await lerCorpo(c);
  const idem = await idemDe(c, raw);
  const uid = c.get("sessao").usuarioId;
  return responder(c, await comIdem(c.env.DB, idem, () => criarPedido(c.env.DB, uid, dados, idem)));
});

pedidos.put("/:id/confirmar", async (c) => {
  const { raw, dados } = await lerCorpo(c);
  const estrategia = estrategiaDe(dados.estrategia);
  const idem = await idemDe(c, raw);
  const uid = c.get("sessao").usuarioId;
  const pid = id(c);
  return responder(c, await comIdem(c.env.DB, idem, () => confirmarPedido(c.env.DB, uid, pid, idem, estrategia)));
});

pedidos.put("/:id/cancelar", async (c) => c.json(await cancelarPedido(c.env.DB, id(c))));

pedidos.put("/:id/status", async (c) => {
  const { dados } = await lerCorpo(c);
  return c.json(await avancarPedido(c.env.DB, id(c), dados.status));
});
