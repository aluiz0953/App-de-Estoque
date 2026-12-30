import { Hono } from "hono";
import { dataIso, inteiro, oneOf } from "../lib/erros";
import { idemDe, id, lerCorpo, responder } from "../lib/http";
import { hojeSP, inicioDiaUtc, somaDias } from "../lib/tempo";
import { autenticar, leituraComAuditor } from "../middleware";
import { comIdem } from "../servicos/idem";
import { disponibilidade, entrada, historico, lotesAtivos, lotesComSaldo, movimentacoesRecentes, resumo, saida } from "../servicos/estoque";
import { processarVencimentos } from "../servicos/notificacoes";
import type { Ctx } from "../tipos";

export const estoque = new Hono<Ctx>();
estoque.use("*", autenticar, leituraComAuditor);

estoque.post("/entrada", async (c) => {
  const { raw, dados } = await lerCorpo(c);
  const idem = await idemDe(c, raw);
  const uid = c.get("sessao").usuarioId;
  return responder(c, await comIdem(c.env.DB, idem, () => entrada(c.env.DB, uid, dados, idem)));
});

for (const [rota, estrategia] of [["fifo", "FIFO"], ["fefo", "FEFO"]] as const) {
  estoque.post(`/saida/${rota}`, async (c) => {
    const { raw, dados } = await lerCorpo(c);
    const idem = await idemDe(c, raw);
    const uid = c.get("sessao").usuarioId;
    return responder(c, await comIdem(c.env.DB, idem, () => saida(c.env.DB, uid, dados, estrategia, idem)));
  });
}

estoque.get("/disponibilidade/:produtoId", async (c) => {
  const hoje = hojeSP();
  return c.json(await disponibilidade(c.env.DB, id(c, "produtoId"), hoje, somaDias(hoje, 30)));
});

estoque.get("/lotes", async (c) => c.json(await lotesComSaldo(c.env.DB)));
estoque.get("/lotes/:produtoId", async (c) => c.json(await lotesAtivos(c.env.DB, id(c, "produtoId"))));

estoque.post("/processar-vencimentos", async (c) => c.json((await processarVencimentos(c.env.DB, hojeSP())).marcados));

estoque.get("/resumo", async (c) => c.json(await resumo(c.env.DB)));

estoque.get("/movimentacoes", async (c) => {
  const dias = c.req.query("dias") ? inteiro(c.req.query("dias"), "dias", 1, 3650) : 30;
  const tipo = oneOf(c.req.query("tipo") ?? "SAIDA", ["ENTRADA", "SAIDA"] as const, "tipo");
  return c.json(await movimentacoesRecentes(c.env.DB, dias, tipo));
});

estoque.get("/movimentacoes/historico", async (c) => {
  const q = c.req.query();
  const page = q.page ? inteiro(q.page, "page", 0) : 0;
  const size = q.size ? inteiro(q.size, "size", 1, 100) : 20;
  const opt = (k: string, f: (v: string) => unknown) => (q[k] ? f(q[k]) : undefined);
  return c.json(
    await historico(
      c.env.DB,
      {
        produtoId: opt("produtoId", (v) => inteiro(v, "produtoId", 1)) as number | undefined,
        usuarioId: opt("usuarioId", (v) => inteiro(v, "usuarioId", 1)) as number | undefined,
        tipo: opt("tipo", (v) => oneOf(v, ["ENTRADA", "SAIDA"] as const, "tipo")) as string | undefined,
        motivo: q.motivo || undefined,
        detalhe: q.detalhe,
        ini: opt("dataInicio", (v) => inicioDiaUtc(dataIso(v, "dataInicio"))) as string | undefined,
        fimExclusivo: opt("dataFim", (v) => inicioDiaUtc(somaDias(dataIso(v, "dataFim"), 1))) as string | undefined,
      },
      page,
      size,
    ),
  );
});
