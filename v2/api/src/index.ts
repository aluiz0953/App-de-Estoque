import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { Erro } from "./lib/erros";
import { auditoria, cors, limiteGeral } from "./middleware";
import { auth } from "./rotas/auth";
import { clientes, linhas, marcas, produtos } from "./rotas/catalogo";
import { estoque } from "./rotas/estoque";
import { notificacoes } from "./rotas/notificacoes";
import { pedidos } from "./rotas/pedidos";
import { revistas } from "./rotas/revistas";
import { sync } from "./rotas/sync";
import { usuarios } from "./rotas/usuarios";
import { executarCron } from "./cron";
import type { Bindings, Ctx } from "./tipos";

export const app = new Hono<Ctx>();

app.use("/api/*", cors);
app.get("/api/health", (c) => c.json({ ok: true }));

const api = new Hono<Ctx>();
api.use("*", limiteGeral, auditoria);
api.route("/auth", auth);
api.route("/produtos", produtos);
api.route("/marcas", marcas);
api.route("/linhas", linhas);
api.route("/clientes", clientes);
api.route("/estoque", estoque);
api.route("/pedidos", pedidos);
api.route("/revistas", revistas);
api.route("/notificacoes", notificacoes);
api.route("/usuarios", usuarios);
api.route("/sync", sync);
app.route("/api", api);

app.notFound((c) => c.json({ message: "Rota não encontrada", codigo: "NAO_ENCONTRADO" }, 404));

app.onError((e, c) => {
  if (e instanceof Erro) {
    for (const [k, v] of Object.entries(e.cabecalhos ?? {})) c.header(k, v);
    return c.json({ message: e.message, codigo: e.codigo, ...(e.detalhes !== undefined ? { detalhes: e.detalhes } : {}) }, e.status as ContentfulStatusCode);
  }
  console.error("erro não tratado", e);
  return c.json({ message: "Erro interno", codigo: "ERRO_INTERNO" }, 500);
});

export default {
  fetch: app.fetch,
  scheduled: (ev: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    ctx.waitUntil(executarCron(ev.cron, env));
  },
} satisfies ExportedHandler<Bindings>;
