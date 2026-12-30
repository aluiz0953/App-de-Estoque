import { beforeEach, describe, expect, it } from "vitest";
import { contar, criarLote, criarProduto, limparBanco, qtds, req, tokenDe } from "./util";

beforeEach(limparBanco);
const validade = "2030-01-01";

describe("Idempotency-Key", () => {
  it("entrada repetida com a mesma chave devolve a mesma resposta e não duplica o lote", async () => {
    const { token } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const corpo = { produtoId: p, numeroLote: "X", quantidade: 5, dataValidade: validade, precoCustoCentavos: 100, motivo: "COMPRA_RECEBIDA" };
    const h = { "Idempotency-Key": "11111111-1111-4111-8111-111111111111" };
    const a = await req(token, "POST", "/estoque/entrada", corpo, h);
    const b = await req(token, "POST", "/estoque/entrada", corpo, h);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers.get("Idempotency-Replayed")).toBe("true");
    expect(b.json.id).toBe(a.json.id);
    expect(await contar("lotes")).toBe(1);
    expect(await contar("movimentacoes_estoque")).toBe(1);
  });

  it("saída repetida não baixa duas vezes; a 409 também é reaproveitada", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade }, uid);
    const corpo = { produtoId: p, quantidade: 4, motivo: "VENDA" };
    const h = { "Idempotency-Key": "saida-1" };
    const a = await req(token, "POST", "/estoque/saida/fifo", corpo, h);
    const b = await req(token, "POST", "/estoque/saida/fifo", corpo, h);
    expect(b.json).toEqual(a.json);
    expect(b.headers.get("Idempotency-Replayed")).toBe("true");
    expect((await qtds(p))[0].quantidade).toBe(6);
    expect(await contar("movimentacoes_estoque")).toBe(1);

    const grande = { produtoId: p, quantidade: 99, motivo: "VENDA" };
    const c = await req(token, "POST", "/estoque/saida/fifo", grande, { "Idempotency-Key": "saida-2" });
    expect(c.status).toBe(409);
    await criarLote(p, { quantidade: 500, validade }, uid); // mesmo com estoque agora, o reenvio devolve a resposta gravada
    const d = await req(token, "POST", "/estoque/saida/fifo", grande, { "Idempotency-Key": "saida-2" });
    expect(d.status).toBe(409);
    expect(d.headers.get("Idempotency-Replayed")).toBe("true");
  });

  it("mesma chave com corpo diferente: 422", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade }, uid);
    const h = { "Idempotency-Key": "k-diferente" };
    await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 1, motivo: "VENDA" }, h);
    const r = await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 2, motivo: "VENDA" }, h);
    expect(r.status).toBe(422);
    expect(r.json.codigo).toBe("IDEMPOTENCY_KEY_REUTILIZADA");
  });

  it("duas requisições iguais ao mesmo tempo: aplica uma vez só", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade }, uid);
    const corpo = { produtoId: p, quantidade: 3, motivo: "VENDA" };
    const h = { "Idempotency-Key": "corrida" };
    const [a, b] = await Promise.all([
      req(token, "POST", "/estoque/saida/fifo", corpo, h),
      req(token, "POST", "/estoque/saida/fifo", corpo, h),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect((await qtds(p))[0].quantidade).toBe(7);
    expect(await contar("movimentacoes_estoque")).toBe(1);
  });

  it("POST /sync/mutacoes: reenviar o lote marca DUPLICADA e não reaplica; conflito é reportado", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 5, validade }, uid);
    const corpo = {
      mutacoes: [
        { id: "m-1", tipo: "ENTRADA", ocorridoEm: new Date().toISOString(), payload: { produtoId: p, numeroLote: "S1", quantidade: 5, dataValidade: validade, precoCustoCentavos: 100, motivo: "COMPRA_RECEBIDA" } },
        { id: "m-2", tipo: "SAIDA", payload: { produtoId: p, quantidade: 8, motivo: "VENDA" } },
        { id: "m-3", tipo: "SAIDA", payload: { produtoId: p, quantidade: 100, motivo: "VENDA" } },
      ],
    };
    const a = await req(token, "POST", "/sync/mutacoes", corpo);
    expect(a.json.resultados.map((r: any) => r.estado)).toEqual(["APLICADA", "APLICADA", "CONFLITO"]);
    expect(a.json.resultados[2]).toMatchObject({ http: 409, codigo: "ESTOQUE_INSUFICIENTE" });
    const b = await req(token, "POST", "/sync/mutacoes", corpo);
    expect(b.json.resultados.map((r: any) => r.estado)).toEqual(["DUPLICADA", "DUPLICADA", "CONFLITO"]);
    expect((await qtds(p)).reduce((s, l) => s + l.quantidade, 0)).toBe(2);
    expect(await contar("lotes")).toBe(2);
  });

  it("detalhe da saída: gravado e devolvido no histórico; evento já enviado sem ele volta DUPLICADA", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 10, validade }, uid);
    const ocorridoEm = new Date().toISOString();
    const enviar = (id: string, extra: object) =>
      req(token, "POST", "/sync/mutacoes", { mutacoes: [{ id, tipo: "SAIDA", ocorridoEm, payload: { produtoId: p, quantidade: 1, motivo: "OUTRO", ...extra } }] });
    expect((await enviar("d-1", {})).json.resultados[0].estado).toBe("APLICADA"); // app 2.1.0
    expect((await enviar("d-1", { detalhe: "Brinde" })).json.resultados[0]).toMatchObject({ estado: "DUPLICADA", http: 200 });
    expect((await enviar("d-1", { detalhe: "Brinde", quantidade: 2 })).json.resultados[0]).toMatchObject({ estado: "CONFLITO", http: 422 });
    expect((await enviar("d-2", { detalhe: "  Uso interno " })).json.resultados[0].estado).toBe("APLICADA");
    expect((await enviar("d-3", { detalhe: "x".repeat(51) })).json.resultados[0]).toMatchObject({ estado: "CONFLITO", http: 400 });
    expect((await enviar("d-4", { detalhe: 5 })).json.resultados[0]).toMatchObject({ estado: "CONFLITO", http: 400 });
    expect((await req(token, "POST", "/estoque/saida/fefo", { produtoId: p, quantidade: 1, motivo: "OUTRO", detalhe: "Brinde" })).status).toBe(200);
    const h = await req(token, "GET", "/estoque/movimentacoes/historico");
    expect(h.json.content.map((m: any) => m.detalhe)).toEqual(["Brinde", "Uso interno", null]);
    expect((await qtds(p))[0].quantidade).toBe(7);
  });

  it("sync recusa mais de 20 mutações por chamada", async () => {
    const { token } = await tokenDe("OPERATOR");
    const mutacoes = Array.from({ length: 21 }, (_, i) => ({ id: `x${i}`, tipo: "SAIDA", payload: {} }));
    expect((await req(token, "POST", "/sync/mutacoes", { mutacoes })).status).toBe(400);
  });
});
