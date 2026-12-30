import { beforeEach, describe, expect, it } from "vitest";
import { hojeSP, somaDias } from "../src/lib/tempo";
import { contar, criarLote, criarProduto, limparBanco, qtds, req, tokenDe } from "./util";

beforeEach(limparBanco);

const mut = (id: string, produtoId: number, quantidade: number, extra: object = {}) => ({
  id, tipo: "SAIDA", payload: { produtoId, quantidade, motivo: "VENDA", ...extra },
});

describe("FEFO por padrão no sync e na confirmação de pedido", () => {
  it("/sync/mutacoes baixa por FEFO (validade mais próxima) e registra a estratégia", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const velho = await criarLote(p, { quantidade: 5, validade: "2030-06-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    const perto = await criarLote(p, { quantidade: 5, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const r = await req(token, "POST", "/sync/mutacoes", { mutacoes: [mut("m1", p, 6)] });
    expect(r.json.resultados[0]).toMatchObject({ id: "m1", estado: "APLICADA" });
    expect(await qtds(p)).toEqual([{ id: velho, quantidade: 4, status: "ATIVO" }, { id: perto, quantidade: 0, status: "BLOQUEADO" }]);
    const h = await req(token, "GET", "/estoque/movimentacoes/historico");
    expect(h.json.content[0]).toMatchObject({ estrategia: "FEFO", quantidade: 6 });
  });

  it("sync aceita estrategia FIFO explícita e recusa valor inválido; reenvio continua DUPLICADA", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const velho = await criarLote(p, { quantidade: 5, validade: "2030-06-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    await criarLote(p, { quantidade: 5, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const corpo = { mutacoes: [mut("f1", p, 2, { estrategia: "FIFO" }), mut("f2", p, 1, { estrategia: "LIFO" })] };
    const a = await req(token, "POST", "/sync/mutacoes", corpo);
    expect(a.json.resultados[0].estado).toBe("APLICADA");
    expect(a.json.resultados[1]).toMatchObject({ estado: "CONFLITO", http: 400 });
    expect((await qtds(p))[0]).toMatchObject({ id: velho, quantidade: 3 });
    const b = await req(token, "POST", "/sync/mutacoes", corpo);
    expect(b.json.resultados[0].estado).toBe("DUPLICADA");
    expect((await qtds(p))[0].quantidade).toBe(3);
  });

  it("FEFO: sem validade por último e desempate pela entrada", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const b = await criarLote(p, { quantidade: 1, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const a = await criarLote(p, { quantidade: 1, validade: "2030-01-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    const semVal = await criarLote(p, { quantidade: 1, validade: "", criadoEm: "2025-01-01T00:00:00.000Z" }, uid);
    const r = await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 3, motivo: "VENDA" });
    expect(r.json.lotesConsumidos.map((l: any) => l.loteId)).toEqual([a, b, semVal]);
  });

  it("confirmar pedido: padrão FEFO; estrategia FIFO opcional no corpo; valor inválido = 400 sem baixar", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const velho = await criarLote(p, { quantidade: 5, validade: "2030-06-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    const perto = await criarLote(p, { quantidade: 5, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const cli = await req(token, "POST", "/clientes", { nome: "Ana" });
    const novo = async () => (await req(token, "POST", "/pedidos", { clienteId: cli.json.id, itens: [{ produtoId: p, quantidade: 2 }] })).json.id;
    const p1 = await novo();
    expect((await req(token, "PUT", `/pedidos/${p1}/confirmar`, { estrategia: "XYZ" })).status).toBe(400);
    expect(await contar("movimentacoes_estoque")).toBe(0);
    expect((await req(token, "PUT", `/pedidos/${p1}/confirmar`)).status).toBe(200);
    expect(await qtds(p)).toEqual([{ id: velho, quantidade: 5, status: "ATIVO" }, { id: perto, quantidade: 3, status: "ATIVO" }]);
    const p2 = await novo();
    expect((await req(token, "PUT", `/pedidos/${p2}/confirmar`, { estrategia: "FIFO" })).status).toBe(200);
    expect(await qtds(p)).toEqual([{ id: velho, quantidade: 3, status: "ATIVO" }, { id: perto, quantidade: 3, status: "ATIVO" }]);
  });

  it("confirmar sem estoque suficiente continua tudo-ou-nada (FEFO)", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const a = await criarProduto();
    const b = await criarProduto();
    await criarLote(a, { quantidade: 10, validade: "2030-01-01" }, uid);
    await criarLote(b, { quantidade: 1, validade: "2030-01-01" }, uid);
    const cli = await req(token, "POST", "/clientes", { nome: "Ana" });
    const ped = await req(token, "POST", "/pedidos", { clienteId: cli.json.id, itens: [{ produtoId: a, quantidade: 3 }, { produtoId: b, quantidade: 2 }] });
    expect((await req(token, "PUT", `/pedidos/${ped.json.id}/confirmar`)).status).toBe(409);
    expect((await qtds(a))[0].quantidade).toBe(10);
    expect((await req(token, "GET", `/pedidos/${ped.json.id}`)).json.status).toBe("PENDENTE");
  });
});

describe("GET /estoque/lotes/:produtoId", () => {
  it("devolve ATIVO e VENCIDO com saldo (com status); esconde VENCIDO zerado e BLOQUEADO; vencido nunca sai", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const ativo = await criarLote(p, { quantidade: 4, validade: "2030-01-01" }, uid);
    const venc = await criarLote(p, { quantidade: 6, validade: "2020-01-01", status: "VENCIDO" }, uid);
    await criarLote(p, { quantidade: 0, validade: "2020-01-01", status: "VENCIDO" }, uid);
    await criarLote(p, { quantidade: 3, validade: "2030-01-01", status: "BLOQUEADO" }, uid);
    const r = await req(token, "GET", `/estoque/lotes/${p}`);
    expect(r.json.map((l: any) => [l.id, l.status])).toEqual([[venc, "VENCIDO"], [ativo, "ATIVO"]]);
    const s = await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 5, motivo: "VENDA" });
    expect(s.status).toBe(409);
    expect(s.json.disponivel).toBe(4);
  });
});

describe("GET /estoque/lotes", () => {
  it("devolve de uma vez os lotes ATIVO e VENCIDO com saldo de todos os produtos, em ordem", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const a = await criarProduto();
    const b = await criarProduto();
    await criarLote(b, { quantidade: 7, validade: "2030-01-01", custo: 990 }, uid);
    await criarLote(a, { quantidade: 4, validade: "2030-01-01" }, uid);
    await criarLote(a, { quantidade: 6, validade: "2020-01-01", status: "VENCIDO" }, uid);
    await criarLote(a, { quantidade: 2, validade: "" }, uid);
    await criarLote(a, { quantidade: 0, validade: "2030-01-01" }, uid);
    await criarLote(a, { quantidade: 3, validade: "2030-01-01", status: "BLOQUEADO" }, uid);
    await criarLote(a, { quantidade: 3, validade: "2030-01-01", status: "RESERVADO" }, uid);
    const r = await req(token, "GET", "/estoque/lotes");
    expect(r.status).toBe(200);
    expect(r.json.map((l: any) => [l.produtoId, l.quantidade, l.dataValidade])).toEqual([
      [a, 2, null], [a, 6, "2020-01-01"], [a, 4, "2030-01-01"], [b, 7, "2030-01-01"],
    ]);
    expect(r.json[3]).toEqual({ produtoId: b, numeroLote: expect.any(String), quantidade: 7, dataValidade: "2030-01-01", precoCustoLoteCentavos: 990 });
  });
});

describe("saída com motivo VENCIDO", () => {
  const vencido = { motivo: "VENCIDO" };

  it("tira só dos lotes vencidos (ATIVO ou já marcados pelo job), do mais antigo ao mais novo; o lote bom fica intacto", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const hoje = hojeSP();
    const bom = await criarLote(p, { quantidade: 10, validade: somaDias(hoje, 1), criadoEm: "2025-01-01T00:00:00.000Z" }, uid);
    const venceHoje = await criarLote(p, { quantidade: 3, validade: hoje, criadoEm: "2025-02-01T00:00:00.000Z" }, uid);
    const marcado = await criarLote(p, { quantidade: 4, validade: "2020-01-01", status: "VENCIDO", criadoEm: "2025-03-01T00:00:00.000Z" }, uid);
    for (const rota of ["fifo", "fefo"]) {
      const r = await req(token, "POST", `/estoque/saida/${rota}`, { produtoId: p, quantidade: 1, ...vencido });
      expect(r.json.lotesConsumidos).toEqual([{ loteId: marcado, quantidade: 1 }]);
    }
    const r = await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 4, ...vencido });
    expect(r.json.lotesConsumidos).toEqual([{ loteId: marcado, quantidade: 2 }, { loteId: venceHoje, quantidade: 2 }]);
    expect((await qtds(p)).map((l) => [l.id, l.quantidade])).toEqual([[bom, 10], [venceHoje, 1], [marcado, 0]]);
  });

  it("saldo vencido insuficiente: 409 com o saldo vencido, nada é gravado; as outras saídas continuam sem ver o vencido", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);
    await criarLote(p, { quantidade: 2, validade: "2020-01-01", status: "VENCIDO" }, uid);
    await criarLote(p, { quantidade: 5, validade: "2020-01-01", status: "BLOQUEADO" }, uid);
    const antes = await qtds(p);
    const r = await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 3, ...vencido });
    expect(r.status).toBe(409);
    expect(r.json).toMatchObject({ codigo: "ESTOQUE_INSUFICIENTE", disponivel: 2 });
    expect((await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 11, motivo: "PERDA" })).json.disponivel).toBe(10);
    expect(await qtds(p)).toEqual(antes);
    expect(await contar("movimentacoes_estoque")).toBe(0);
  });

  it("duas baixas simultâneas do mesmo lote já marcado VENCIDO: só uma passa", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 5, validade: "2020-01-01", status: "VENCIDO" }, uid);
    const tirar = () => req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 4, ...vencido });
    expect((await Promise.all([tirar(), tirar()])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await qtds(p))[0].quantidade).toBe(1);
  });

  it("por /sync/mutacoes: baixa o vencido, preserva o bom e informa o saldo considerado na recusa", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const bom = await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);
    const venc = await criarLote(p, { quantidade: 5, validade: "2020-01-01", status: "VENCIDO" }, uid);
    const r = await req(token, "POST", "/sync/mutacoes", { mutacoes: [mut("v1", p, 3, vencido), mut("v2", p, 3, vencido)] });
    expect(r.json.resultados[0]).toMatchObject({ estado: "APLICADA", http: 200 });
    expect(r.json.resultados[1]).toMatchObject({ estado: "CONFLITO", codigo: "ESTOQUE_INSUFICIENTE", disponivel: 2 });
    expect((await qtds(p)).map((l) => [l.id, l.quantidade])).toEqual([[bom, 10], [venc, 2]]);
  });
});
