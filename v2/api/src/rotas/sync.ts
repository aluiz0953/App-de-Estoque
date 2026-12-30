import { Hono } from "hono";
import { sha256Hex } from "../lib/cripto";
import { Erro, ehObjeto, invalido, oneOf } from "../lib/erros";
import { lerCorpo } from "../lib/http";
import { LEITURA, autenticar, exigir } from "../middleware";
import { entrada, estrategiaDe, saida } from "../servicos/estoque";
import { comIdem, type Idem } from "../servicos/idem";
import type { Ctx } from "../tipos";

export const sync = new Hono<Ctx>();
sync.use("*", autenticar, exigir(...LEITURA));

export const MAX_MUTACOES = 20;

/** Lote de mutações offline, em ordem. Cada uma é idempotente por `id` e tem a sua própria transação. */
sync.post("/mutacoes", async (c) => {
  const { dados } = await lerCorpo(c);
  if (!Array.isArray(dados.mutacoes) || dados.mutacoes.length === 0) throw invalido("Nenhuma movimentação para sincronizar");
  if (dados.mutacoes.length > MAX_MUTACOES) throw invalido(`Máximo de ${MAX_MUTACOES} mutações por chamada`);
  const uid = c.get("sessao").usuarioId;
  const resultados: unknown[] = [];
  const operacoes: { endpoint: string; status: number }[] = [];
  c.set("auditoriaOperacoes", operacoes);

  for (const m of dados.mutacoes) {
    let caminho = "/api/sync/mutacoes"; // na auditoria, a mutação que nem chega a uma operação de estoque
    const registrar = (r: { http: number; [k: string]: unknown }) => {
      resultados.push(r);
      operacoes.push({ endpoint: caminho, status: r.http });
    };
    const mid = ehObjeto(m) && typeof m.id === "string" && m.id.length > 0 && m.id.length <= 100 ? m.id : null;
    if (!ehObjeto(m) || !mid) {
      registrar({ id: ehObjeto(m) ? m.id ?? null : null, estado: "CONFLITO", http: 400, codigo: "VALIDACAO", mensagem: "Mutação sem id válido" });
      continue;
    }
    try {
      const tipo = oneOf(m.tipo, ["ENTRADA", "SAIDA"] as const, "tipo");
      const payload: Record<string, unknown> = ehObjeto(m.payload) ? { ...m.payload, ocorridoEm: m.ocorridoEm ?? m.payload.ocorridoEm } : {};
      const estrategia = tipo === "SAIDA" ? estrategiaDe(payload.estrategia) : null;
      caminho = tipo === "ENTRADA" ? "/api/estoque/entrada" : `/api/estoque/saida/${estrategia === "FIFO" ? "fifo" : "fefo"}`;
      // detalhe fica fora do hash: um evento que o app 2.1.0 já enviou sem ele pode ser reenviado depois da atualização
      const { detalhe: _, ...semDetalhe } = payload;
      const idem: Idem = {
        id: mid,
        usuarioId: uid,
        metodo: "POST",
        caminho,
        hash: await sha256Hex(`POST ${caminho}\n${JSON.stringify(semDetalhe)}`),
      };
      const r = await comIdem(c.env.DB, idem, () =>
        tipo === "ENTRADA" ? entrada(c.env.DB, uid, payload, idem) : saida(c.env.DB, uid, payload, estrategia!, idem),
      );
      const corpo = r.body as Record<string, any>;
      const ok = r.status < 300;
      registrar({
        id: mid,
        estado: !ok ? "CONFLITO" : r.replayed ? "DUPLICADA" : "APLICADA",
        http: r.status,
        ...(ok ? {} : { codigo: corpo?.codigo, mensagem: corpo?.mensagem ?? corpo?.message, disponivel: corpo?.disponivel }),
        ...(ok && tipo === "ENTRADA" ? { recurso: { loteId: corpo?.id } } : {}),
      });
    } catch (e) {
      if (e instanceof Erro && e.status < 500 && e.status !== 429)
        registrar({ id: mid, estado: "CONFLITO", http: e.status, codigo: e.codigo, mensagem: e.message });
      else registrar({ id: mid, estado: "ERRO_TRANSITORIO", http: 503, mensagem: "Erro temporário; reenvie." });
    }
  }
  return c.json({ resultados });
});
