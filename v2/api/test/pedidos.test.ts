import { beforeEach, describe, expect, it } from "vitest";
import { contar, criarLote, criarProduto, limparBanco, qtds, req, tokenDe } from "./util";

beforeEach(limparBanco);

async function novoPedido(token: string, itens: { produtoId: number; quantidade: number }[]) {
  const c = await req(token, "POST", "/clientes", { nome: "Maria Cliente" });
  const r = await req(token, "POST", "/pedidos", { clienteId: c.json.id, itens });
  expect(r.status).toBe(201);
  return r.json;
}

describe("pedidos", () => {
  it("criar tira foto do preço, soma o total e NÃO mexe no estoque", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto({ venda: 6000 });
    await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);
    const ped = await novoPedido(token, [{ produtoId: p, quantidade: 2 }, { produtoId: p, quantidade: 1 }]);
    expect(ped).toMatchObject({ status: "PENDENTE", valorTotalCentavos: 18000 });
    expect(ped.itens).toHaveLength(2);
    expect((await qtds(p))[0].quantidade).toBe(10);
  });

  it("confirmar baixa estoque por FEFO (padrão; validade igual desempata pela entrada) (itens repetidos somados) e vira CONFIRMADO", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 3, validade: "2030-01-01", criadoEm: "2026-01-01T00:00:00.000Z" }, uid);
    await criarLote(p, { quantidade: 5, validade: "2030-01-01", criadoEm: "2026-02-01T00:00:00.000Z" }, uid);
    const ped = await novoPedido(token, [{ produtoId: p, quantidade: 2 }, { produtoId: p, quantidade: 3 }]);
    const r = await req(token, "PUT", `/pedidos/${ped.id}/confirmar`);
    expect(r.status).toBe(200);
    expect(r.json.status).toBe("CONFIRMADO");
    expect((await qtds(p)).map((l) => l.quantidade)).toEqual([0, 3]);
    const hist = await req(token, "GET", "/estoque/movimentacoes/historico");
    expect(hist.json.content[0]).toMatchObject({ motivo: "VENDA", detalhe: "Pedido confirmado", estrategia: "FEFO", quantidade: 5 });
    // confirmar de novo: 409, sem nova baixa
    expect((await req(token, "PUT", `/pedidos/${ped.id}/confirmar`)).status).toBe(409);
    expect((await qtds(p)).map((l) => l.quantidade)).toEqual([0, 3]);
  });

  it("sem saldo em QUALQUER item: 409, nada baixa e o pedido continua PENDENTE", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const a = await criarProduto();
    const b = await criarProduto();
    await criarLote(a, { quantidade: 10, validade: "2030-01-01" }, uid);
    await criarLote(b, { quantidade: 1, validade: "2030-01-01" }, uid);
    const ped = await novoPedido(token, [{ produtoId: a, quantidade: 4 }, { produtoId: b, quantidade: 2 }]);
    const r = await req(token, "PUT", `/pedidos/${ped.id}/confirmar`);
    expect(r.status).toBe(409);
    expect(r.json.codigo).toBe("ESTOQUE_INSUFICIENTE");
    expect((await qtds(a))[0].quantidade).toBe(10);
    expect((await qtds(b))[0].quantidade).toBe(1);
    expect(await contar("movimentacoes_estoque")).toBe(0);
    expect((await req(token, "GET", `/pedidos/${ped.id}`)).json.status).toBe("PENDENTE");
  });

  it("cancelar só a partir de PENDENTE; avançar só ENVIADO e ENTREGUE em ordem", async () => {
    const { token, id: uid } = await tokenDe("MANAGER");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);

    const pend = await novoPedido(token, [{ produtoId: p, quantidade: 1 }]);
    expect((await req(token, "PUT", `/pedidos/${pend.id}/status`, { status: "ENVIADO" })).status).toBe(409);
    expect((await req(token, "PUT", `/pedidos/${pend.id}/status`, { status: "CANCELADO" })).status).toBe(400);
    expect((await req(token, "PUT", `/pedidos/${pend.id}/status`, { status: "CONFIRMADO" })).status).toBe(400);
    expect((await req(token, "PUT", `/pedidos/${pend.id}/cancelar`)).json.status).toBe("CANCELADO");
    expect((await req(token, "PUT", `/pedidos/${pend.id}/cancelar`)).status).toBe(409);
    expect((await req(token, "PUT", `/pedidos/${pend.id}/confirmar`)).status).toBe(409);

    const ok = await novoPedido(token, [{ produtoId: p, quantidade: 1 }]);
    await req(token, "PUT", `/pedidos/${ok.id}/confirmar`);
    expect((await req(token, "PUT", `/pedidos/${ok.id}/cancelar`)).status).toBe(409); // já movimentou estoque
    expect((await req(token, "PUT", `/pedidos/${ok.id}/status`, { status: "ENTREGUE" })).status).toBe(409);
    expect((await req(token, "PUT", `/pedidos/${ok.id}/status`, { status: "ENVIADO" })).json.status).toBe("ENVIADO");
    expect((await req(token, "PUT", `/pedidos/${ok.id}/status`, { status: "ENTREGUE" })).json.status).toBe("ENTREGUE");
  });

  it("duas confirmações simultâneas do mesmo pedido: uma só baixa o estoque", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade: "2030-01-01" }, uid);
    const ped = await novoPedido(token, [{ produtoId: p, quantidade: 4 }]);
    const rs = await Promise.all([req(token, "PUT", `/pedidos/${ped.id}/confirmar`), req(token, "PUT", `/pedidos/${ped.id}/confirmar`)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await qtds(p))[0].quantidade).toBe(6);
  });
});
