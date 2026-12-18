import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { executarCron, limpeza } from "../src/cron";
import { enviarRelatorioDiario } from "../src/servicos/email";
import { criarLote, criarProduto, criarUsuario, limparBanco, req, tokenDe } from "./util";

beforeEach(limparBanco);

describe("catálogo", () => {
  it("fluxo marca -> linha -> produto, margem calculada e PUT parcial não reativa nem zera campos", async () => {
    const { token } = await tokenDe("MANAGER");
    const m = (await req(token, "POST", "/marcas", { nome: "Marca Exemplo" })).json;
    expect((await req(token, "POST", "/marcas", { nome: "marca exemplo" })).status).toBe(409);
    const l = (await req(token, "POST", "/linhas", { nome: "Linha A", marca: { id: m.id } })).json;
    const p = await req(token, "POST", "/produtos", { sku: "AMOSTRA-1", nome: "Produto de Teste", precoCustoCentavos: 2500, precoVendaCentavos: 6000, estoqueMinimo: 4, linha: { id: l.id } });
    expect(p.status).toBe(201);
    expect(p.json).toMatchObject({ margemLucroPercentual: 58.33, categoriaMargem: "Alta", quantidadeTotal: 0, estoqueMaximo: 999999 });
    expect((await req(token, "POST", "/produtos", { sku: "AMOSTRA-1", nome: "Outro", precoCustoCentavos: 1, precoVendaCentavos: 2, linha: { id: l.id } })).status).toBe(409);
    await req(token, "PUT", `/produtos/${p.json.id}/archive`);
    const e = await req(token, "PUT", `/produtos/${p.json.id}`, { nome: "Novo nome" });
    expect(e.json).toMatchObject({ nome: "Novo nome", active: false, estoqueMinimo: 4 });
    expect((await req(token, "GET", "/produtos")).json).toHaveLength(0);
    expect((await req(token, "GET", "/produtos?incluirInativos=true")).json).toHaveLength(1);
    expect((await req(token, "GET", `/produtos/sku/AMOSTRA-1`)).status).toBe(200);
  });

  it("excluir: produto com histórico -> 409; marca com histórico é arquivada, sem histórico é apagada", async () => {
    const { token, id: uid } = await tokenDe("ADMIN");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 5, validade: "2030-01-01" }, uid);
    await req(token, "POST", "/estoque/saida/fifo", { produtoId: p, quantidade: 1, motivo: "VENDA" });
    expect((await req(token, "DELETE", `/produtos/${p}`)).json.codigo).toBe("PRODUTO_COM_HISTORICO");
    const marcaId = (await env.DB.prepare("SELECT l.marca_id AS m FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE p.id = ?").bind(p).first<{ m: number }>())!.m;
    expect((await req(token, "DELETE", `/marcas/${marcaId}`)).json).toEqual({ status: "archived" });
    const limpa = await criarProduto();
    const marcaLimpa = (await env.DB.prepare("SELECT l.marca_id AS m FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE p.id = ?").bind(limpa).first<{ m: number }>())!.m;
    expect((await req(token, "DELETE", `/marcas/${marcaLimpa}`)).json).toEqual({ status: "deleted" });
  });

  it("resumo conta só produtos ativos e trata custo nulo como 0", async () => {
    const { token, id: uid } = await tokenDe("OPERATOR");
    const p = await criarProduto({ venda: 1000 });
    await criarProduto();
    await env.DB.prepare("UPDATE produtos SET is_active = 0 WHERE id = (SELECT MAX(id) FROM produtos)").run();
    const lote = await criarLote(p, { quantidade: 2, validade: "2030-01-01" }, uid);
    await env.DB.prepare("UPDATE lotes SET preco_custo_lote_centavos = NULL WHERE id = ?").bind(lote).run();
    expect((await req(token, "GET", "/estoque/resumo")).json).toEqual({ totalProdutos: 1, totalLotesAtivos: 1, totalLotesVencidos: 0, valorTotalEstoqueCentavos: 0, lucroPotencialCentavos: 2000 });
  });
});

describe("revistas (R2)", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  it("upload página a página, finalizar, servir com cache, apagar", async () => {
    const { token } = await tokenDe("MANAGER");
    const p = await criarProduto();
    const marcaId = (await env.DB.prepare("SELECT l.marca_id AS m FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE p.id = ?").bind(p).first<{ m: number }>())!.m;
    const rev = (await req(token, "POST", "/revistas", { marcaId, titulo: "Ciclo 1", totalPaginas: 2 })).json;
    const put = (n: number, corpo: BodyInit = jpeg) =>
      import("cloudflare:test").then(({ SELF }) =>
        SELF.fetch(`http://exemplo.test/api/revistas/${rev.id}/paginas/${n}`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg", "CF-Connecting-IP": "192.0.2.1" }, body: corpo }),
      );
    expect((await put(0)).status).toBe(204);
    expect((await req(token, "POST", `/revistas/${rev.id}/finalizar`)).status).toBe(409); // faltam páginas
    expect((await put(1)).status).toBe(204);
    expect((await put(2)).status).toBe(204);
    expect((await put(3)).status).toBe(400);
    expect((await put(1, new Uint8Array([1, 2, 3]))).status).toBe(400); // não é JPEG
    expect((await req(token, "GET", "/revistas")).json).toHaveLength(0); // ainda PROCESSANDO
    expect((await req(token, "POST", `/revistas/${rev.id}/finalizar`)).json).toMatchObject({ totalPaginas: 2, titulo: "Ciclo 1" });
    const lista = (await req(token, "GET", "/revistas")).json;
    expect(lista).toHaveLength(1);
    const { SELF } = await import("cloudflare:test");
    const img = await SELF.fetch(`http://exemplo.test/api/revistas/${rev.id}/paginas/1`, { headers: { Authorization: `Bearer ${token}`, "CF-Connecting-IP": "192.0.2.1" } });
    expect(img.status).toBe(200);
    expect(img.headers.get("Cache-Control")).toContain("immutable");
    expect((await img.arrayBuffer()).byteLength).toBe(jpeg.length);
    expect((await req(token, "DELETE", `/revistas/${rev.id}`)).status).toBe(204);
    expect((await env.REVISTAS.list()).objects).toHaveLength(0);
  });

  it("cron de limpeza apaga revista PROCESSANDO com mais de 24 h", async () => {
    const p = await criarProduto();
    const marcaId = (await env.DB.prepare("SELECT l.marca_id AS m FROM produtos p JOIN linhas l ON l.id = p.linha_id WHERE p.id = ?").bind(p).first<{ m: number }>())!.m;
    await env.DB.prepare("INSERT INTO revistas (marca_id, titulo, total_paginas, status, created_at) VALUES (?, 'Velha', 1, 'PROCESSANDO', '2026-01-01T00:00:00.000Z')").bind(marcaId).run();
    expect(await limpeza(env, new Date("2026-12-17T06:00:00Z"))).toEqual({ revistasApagadas: 1 });
    expect(await executarCron("0 6 * * *", env)).toBeTruthy();
  });
});

describe("e-mail diário", () => {
  it("sem chave do provedor fica desligado e não altera nada", async () => {
    const r = await enviarRelatorioDiario({ ...env, EMAIL_API_KEY: undefined });
    expect(r.enviado).toBe(false);
  });
  it("com provedor: marca ENVIADO se ao menos um destinatário recebeu e FALHOU o que passou de 3 dias", async () => {
    await criarUsuario("ADMIN");
    const agora = new Date("2026-12-17T10:30:00Z");
    const ins = (t: string, quando: string) =>
      env.DB.prepare("INSERT INTO notificacoes (tipo, titulo, mensagem, status, data_criacao, data_processamento) VALUES ('VENCIDO', ?, 'msg', 'PROCESSADO', ?, ?)").bind(t, quando, quando).run();
    await ins("recente", "2026-12-17T10:00:00.000Z");
    await ins("antiga", "2026-12-10T10:00:00.000Z");
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
    try {
      const r = await enviarRelatorioDiario({ ...env, EMAIL_API_KEY: "chave-de-teste", EMAIL_REMETENTE: "estoque@exemplo.test" }, agora);
      expect(r.enviado).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
    const st = Object.fromEntries((await env.DB.prepare("SELECT titulo, status FROM notificacoes").all<any>()).results.map((x) => [x.titulo, x.status]));
    expect(st).toEqual({ recente: "ENVIADO", antiga: "FALHOU" });
  });
});
