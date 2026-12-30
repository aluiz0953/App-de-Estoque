import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { criarLote, criarProduto, limparBanco, req, tokenDe } from "./util";

beforeEach(limparBanco);

const minimo = async (id: number) =>
  (await env.DB.prepare("SELECT estoque_minimo AS m FROM produtos WHERE id = ?").bind(id).first<{ m: number }>())!.m;

describe("estoque mínimo em lote", () => {
  it("só muda produto ativo, com lote e com mínimo 0", async () => {
    const { token, id: uid } = await tokenDe("MANAGER");
    const [comLote, semLote, jaTem, arquivado] = [await criarProduto(), await criarProduto(), await criarProduto({ minimo: 9 }), await criarProduto()];
    for (const p of [comLote, comLote, jaTem, arquivado]) await criarLote(p, { quantidade: 1, validade: "2030-01-01" }, uid);
    await env.DB.prepare("UPDATE produtos SET is_active = 0 WHERE id = ?").bind(arquivado).run();
    const r = await req(token, "PUT", "/produtos/estoque-minimo", { estoqueMinimo: 3 });
    expect([r.status, r.json]).toEqual([200, { alterados: 1 }]);
    expect(await Promise.all([comLote, semLote, jaTem, arquivado].map(minimo))).toEqual([3, 0, 9, 0]);
  });
  it("recusa número inválido e quem não é da gestão", async () => {
    const { token } = await tokenDe("ADMIN");
    for (const estoqueMinimo of [0, -1, 1.5, undefined])
      expect((await req(token, "PUT", "/produtos/estoque-minimo", { estoqueMinimo })).status).toBe(400);
    for (const papel of ["OPERATOR", "AUDITOR"])
      expect((await req((await tokenDe(papel)).token, "PUT", "/produtos/estoque-minimo", { estoqueMinimo: 3 })).status).toBe(403);
  });
});

describe("avisos", () => {
  it("marcar como lido vale também para o aviso que a rotina diária já processou", async () => {
    const { token } = await tokenDe("AUDITOR");
    const agora = new Date().toISOString();
    const n = await env.DB.prepare("INSERT INTO notificacoes (tipo, titulo, status, data_criacao) VALUES ('VENCIDO','Teste','PROCESSADO',?)").bind(agora).run();
    expect((await req(token, "GET", "/notificacoes")).json[0].lida).toBe(false);
    const r = await req(token, "PUT", `/notificacoes/${n.meta.last_row_id}/read`);
    expect(r.json).toMatchObject({ lida: true, status: "PROCESSADO" });
    expect((await req(token, "GET", "/notificacoes")).json[0].lida).toBe(true);
  });
});
