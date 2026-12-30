import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { ehFalhaDeGuarda } from "../src/servicos/estoque";
import { contar, criarLote, criarProduto, limparBanco, qtds, req, tokenDe } from "./util";

const FUTURO = "2030-01-01";
beforeEach(limparBanco);

describe("saída FIFO/FEFO", () => {
  it("FIFO consome o lote mais antigo (por recebimento) e zera -> BLOQUEADO", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const a = await criarLote(p, { quantidade: 5, validade: "2030-06-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    const b = await criarLote(p, { quantidade: 5, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const r = await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 7, motivo: "VENDA" });
    expect(r.status).toBe(200);
    expect(r.json.sucesso).toBe(true);
    expect(r.json.lotesConsumidos).toEqual([{ loteId: a, quantidade: 5 }, { loteId: b, quantidade: 2 }]);
    expect(await qtds(p)).toEqual([{ id: a, quantidade: 0, status: "BLOQUEADO" }, { id: b, quantidade: 3, status: "ATIVO" }]);
    expect(await contar("movimentacoes_estoque")).toBe(1);
  });

  it("FEFO consome o que vence primeiro, mesmo sendo o lote mais novo", async () => {
    const { token, id: uid } = await tokenDe("MANAGER");
    const p = await criarProduto();
    const antigo = await criarLote(p, { quantidade: 4, validade: "2030-06-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    const novo = await criarLote(p, { quantidade: 4, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const r = await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 6, motivo: "PERDA" });
    expect(r.json.lotesConsumidos).toEqual([{ loteId: novo, quantidade: 4 }, { loteId: antigo, quantidade: 2 }]);
    const mov = await req(token, "GET", "/estoque/movimentacoes/historico");
    expect(mov.json.content[0]).toMatchObject({ tipo: "SAIDA", estrategia: "FEFO", quantidade: 6, motivo: "PERDA" });
  });

  it("estoque insuficiente: 409 e NADA é gravado (FIFO e FEFO)", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 3, validade: FUTURO }, uid);
    await criarLote(p, { quantidade: 4, validade: FUTURO }, uid);
    const antes = await qtds(p);
    for (const e of ["fifo", "fefo"]) {
      const r = await req(token, "POST", `/estoque/saida/${e}`, { produtoId: p, quantidade: 10, motivo: "VENDA" });
      expect(r.status).toBe(409);
      expect(r.json).toMatchObject({ sucesso: false, codigo: "ESTOQUE_INSUFICIENTE", disponivel: 7 });
    }
    expect(await qtds(p)).toEqual(antes);
    expect(await contar("movimentacoes_estoque")).toBe(0);
  });

  it("ignora lote VENCIDO e BLOQUEADO; exige quantidade >= 1 e motivo de saída", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 9, validade: FUTURO, status: "VENCIDO" }, uid);
    await criarLote(p, { quantidade: 2, validade: FUTURO }, uid);
    expect((await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 3, motivo: "VENDA" })).status).toBe(409);
    expect((await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 0, motivo: "VENDA" })).status).toBe(400);
    expect((await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 1, motivo: "COMPRA_RECEBIDA" })).status).toBe(400);
  });

  it("duas saídas simultâneas que não cabem juntas: só uma passa, o saldo nunca fica negativo", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade: FUTURO }, uid);
    const [x, y] = await Promise.all([
      req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 7, motivo: "VENDA" }),
      req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 7, motivo: "VENDA" }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await qtds(p))[0].quantidade).toBe(3);
    expect(await contar("movimentacoes_estoque")).toBe(1);
  });
});

describe("entrada", () => {
  it("cria sempre um lote novo, grava movimentação e valida os campos", async () => {
    const { token } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const corpo = { produtoId: p, numeroLote: "A1", quantidade: 10, dataValidade: FUTURO, precoCustoCentavos: 1990, motivo: "COMPRA_RECEBIDA" };
    const r1 = await req(token, "POST", "/estoque/entrada", corpo);
    const r2 = await req(token, "POST", "/estoque/entrada", corpo);
    expect(r1.status).toBe(201);
    expect(r1.json).toMatchObject({ quantidade: 10, status: "ATIVO", precoCustoLoteCentavos: 1990 });
    expect(r2.json.id).not.toBe(r1.json.id);
    expect(await contar("lotes")).toBe(2);
    expect(await contar("movimentacoes_estoque")).toBe(2);
    for (const ruim of [{ quantidade: 0 }, { precoCustoCentavos: 0 }, { dataValidade: "31/12/2030" }, { motivo: "VENDA" }]) {
      expect((await req(token, "POST", "/estoque/entrada", { ...corpo, ...ruim })).status).toBe(400);
    }
    expect((await req(token, "POST", "/estoque/entrada", { ...corpo, produtoId: 9999 })).status).toBe(404);
  });
});

describe("disponibilidade e resumo", () => {
  it("separa total, disponível e vencido por data", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto({ venda: 1000 });
    await criarLote(p, { quantidade: 5, validade: "2030-01-01", custo: 400 }, uid);
    await criarLote(p, { quantidade: 2, validade: "2020-01-01", custo: 400 }, uid);
    const r = await req(token, "GET", `/estoque/disponibilidade/${p}`);
    expect(r.json).toMatchObject({ quantidadeTotal: 7, quantidadeDisponivel: 5, quantidadeVencida: 2, valorTotalCustoCentavos: 2000, valorTotalVendaCentavos: 5000 });
  });

  // A corrida entre duas saídas só aparece em algumas máquinas: aqui a guarda falha de propósito.
  it("reconhece a falha da guarda pelo erro que o D1 devolve", async () => {
    const erro = await env.DB.prepare("INSERT INTO guarda_batch (ok) VALUES (0)").run().catch((e) => e);
    expect(erro).toBeInstanceOf(Error);
    expect(ehFalhaDeGuarda(erro)).toBe(true);
    expect(ehFalhaDeGuarda(new Error("D1_ERROR: UNIQUE constraint failed: mutacoes_processadas.id"))).toBe(false);
  });
});

describe("histórico por detalhe", () => {
  it("separa Uso interno, Brinde e Pedido confirmado; vazio = sem detalhe", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);
    for (const [motivo, detalhe] of [["OUTRO", "Uso interno"], ["OUTRO", "Brinde"], ["VENDA", "Pedido confirmado"], ["VENDA", undefined]])
      expect((await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 1, motivo, detalhe })).status).toBe(200);
    const busca = async (q: string) => (await req(token, "GET", `/estoque/movimentacoes/historico?${q}`)).json;
    expect((await busca("detalhe=Brinde")).content.map((m: any) => m.detalhe)).toEqual(["Brinde"]);
    expect(await busca("detalhe=Uso%20interno")).toMatchObject({ totalElements: 1 });
    expect((await busca("motivo=VENDA&detalhe=")).content.map((m: any) => m.detalhe)).toEqual([null]);
    expect(await busca("motivo=VENDA")).toMatchObject({ totalElements: 2 });
  });
});
