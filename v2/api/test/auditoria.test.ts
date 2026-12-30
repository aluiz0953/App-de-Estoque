import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";
import { contar, criarLote, criarProduto, criarUsuario, limparBanco, novoIp, req, SENHA, tokenDe } from "./util";

beforeEach(limparBanco);
afterEach(() => vi.restoreAllMocks());

interface Linha { access_time: string; endpoint: string; method: string; ip_address: string; user_agent: string | null; usuario_id: number | null; status_code: number }

/** Espera as `n` linhas do IP (a gravação é por waitUntil). Um IP por teste: linhas atrasadas de outro teste não contam. */
const linhas = (ip: string, n: number) =>
  vi.waitFor(async () => {
    const { results } = await env.DB.prepare("SELECT * FROM audit_logs WHERE ip_address = ? ORDER BY id").bind(ip).all<Linha>();
    expect(results).toHaveLength(n);
    return results;
  }, 3000);
const curto = (l: Linha[]) => l.map((x) => [x.method, x.endpoint, x.status_code, x.usuario_id]);

describe("auditoria (RNF10)", () => {
  it("rota inexistente sem sessão não grava linha (não dá para encher o log com lixo)", async () => {
    await req(null, "POST", "/nada-aqui", {});
    await req(null, "POST", "/nada-aqui", {});
    await new Promise((r) => setTimeout(r, 100));
    expect(await contar("audit_logs")).toBe(0);
  });

  it("entrada e retirada pelo sync: uma linha por mutação, com data, IP, operação, status e usuário", async () => {
    const { token, id } = await tokenDe("OPERATOR");
    const p = await criarProduto();
    const ip = novoIp();
    const antes = new Date().toISOString();
    const lote = { produtoId: p, numeroLote: "A", quantidade: 5, dataValidade: "2030-01-01", precoCustoCentavos: 100, motivo: "COMPRA_RECEBIDA" };
    const saida = (id: string, quantidade: number, extra: object = {}) => ({ id, tipo: "SAIDA", payload: { produtoId: p, quantidade, motivo: "VENDA", ...extra } });
    const r = await req(
      token,
      "POST",
      "/sync/mutacoes",
      { mutacoes: [{ id: "e1", tipo: "ENTRADA", payload: lote }, saida("s1", 2), saida("s2", 1, { estrategia: "FIFO" }), saida("s3", 99), saida("s4", 0), { id: "x", tipo: "OUTRA" }, {}] },
      { "CF-Connecting-IP": ip, "User-Agent": "teste/1" },
    );
    expect(r.status).toBe(200);
    const l = await linhas(ip, 7);
    expect(curto(l)).toEqual([
      ["POST", "/api/estoque/entrada", 201, id],
      ["POST", "/api/estoque/saida/fefo", 200, id],
      ["POST", "/api/estoque/saida/fifo", 200, id],
      ["POST", "/api/estoque/saida/fefo", 409, id],
      ["POST", "/api/estoque/saida/fefo", 400, id],
      ["POST", "/api/sync/mutacoes", 400, id],
      ["POST", "/api/sync/mutacoes", 400, id],
    ]);
    expect(l[0].user_agent).toBe("teste/1");
    expect(l[0].access_time >= antes && l[0].access_time <= new Date().toISOString()).toBe(true);
  });

  it("sync recusado por inteiro (corpo vazio, sem sessão) grava uma linha da própria chamada", async () => {
    const { token, id } = await tokenDe("OPERATOR");
    const ip = novoIp();
    await req(token, "POST", "/sync/mutacoes", {}, { "CF-Connecting-IP": ip });
    await linhas(ip, 1);
    await req(null, "POST", "/sync/mutacoes", {}, { "CF-Connecting-IP": ip });
    expect(curto(await linhas(ip, 2))).toEqual([["POST", "/api/sync/mutacoes", 400, id], ["POST", "/api/sync/mutacoes", 401, null]]);
  });

  it("toda área que altera dados é registrada; leitura não", async () => {
    const { token, id } = await tokenDe("ADMIN");
    const p = await criarProduto();
    await criarLote(p, { quantidade: 5, validade: "2030-01-01" }, id);
    const ip = novoIp();
    const h = { "CF-Connecting-IP": ip };
    for (const c of ["/produtos", "/estoque/lotes", "/estoque/resumo", "/pedidos", "/clientes", "/revistas", "/notificacoes", "/usuarios", "/auth/profile"])
      expect((await req(token, "GET", c, undefined, h)).status).toBe(200);
    const cli = await req(token, "POST", "/clientes", { nome: "Ana" }, h);
    await linhas(ip, 1);
    const ped = await req(token, "POST", "/pedidos", { clienteId: cli.json.id, itens: [{ produtoId: p, quantidade: 1 }] }, h);
    await linhas(ip, 2);
    const resto: [string, string, unknown, number][] = [
      ["PUT", `/pedidos/${ped.json.id}/confirmar`, undefined, 200],
      ["PUT", `/produtos/${p}/archive`, undefined, 200],
      ["POST", "/marcas", {}, 400],
      ["POST", "/linhas", {}, 400],
      ["DELETE", "/revistas/999", undefined, 404],
      ["DELETE", "/notificacoes/999", undefined, 404],
      ["PUT", "/usuarios/999/activate", undefined, 404],
      ["PUT", "/auth/senha", {}, 400],
      ["POST", "/auth/logout", undefined, 200],
    ];
    for (const [i, [m, c, b, s]] of resto.entries()) {
      expect((await req(token, m, c, b, h)).status, c).toBe(s);
      await linhas(ip, 3 + i); // uma de cada vez: a ordem fica garantida
    }
    expect(curto(await linhas(ip, 11))).toEqual([
      ["POST", "/api/clientes", 201, id],
      ["POST", "/api/pedidos", 201, id],
      ...resto.map(([m, c, , s]) => [m, `/api${c}`, s, id]),
    ]);
  });

  it("login que falha: guarda o usuário existente (senha errada, bloqueado, pendente), nunca o que foi digitado", async () => {
    const u = await criarUsuario("OPERATOR");
    const pendente = await criarUsuario("OPERATOR", { ativo: false });
    const ip = novoIp();
    const h = { "CF-Connecting-IP": ip };
    const login = (username: string, password: string) => req(null, "POST", "/auth/login", { username, password }, h);
    for (let i = 0; i < 5; i++) await login(u.username, "senha-digitada");
    expect((await login(u.username, SENHA)).status).toBe(429);
    await login(pendente.username, SENHA);
    await login("nome-digitado", "senha-digitada");
    const l = await linhas(ip, 8);
    expect(l.map((x) => `${x.status_code}:${x.usuario_id}`).sort()).toEqual(
      [...Array(5).fill(`401:${u.id}`), `429:${u.id}`, `403:${pendente.id}`, "401:null"].sort(),
    );
    expect(JSON.stringify(l)).not.toMatch(/digitad/);
    expect(JSON.stringify(l)).not.toContain(SENHA);
    expect(JSON.stringify(l)).not.toContain(u.username);
  });

  it("cadastro que nunca entrou continua podendo ser excluído, e o registro dele fica no log", async () => {
    const admin = await tokenDe("ADMIN");
    const ip = novoIp();
    const h = { "CF-Connecting-IP": ip };
    const conta = { username: "nova", email: "nova@exemplo.test", fullName: "Nova Pessoa", password: "uma-senha-longa" };
    await req(null, "POST", "/auth/register", conta, h);
    await req(null, "POST", "/auth/login", conta, h);
    const nova = (await env.DB.prepare("SELECT id FROM usuarios WHERE username = 'nova'").first<{ id: number }>())!.id;
    expect((await linhas(ip, 2)).map((x) => x.usuario_id)).toEqual([nova, nova]);
    expect((await req(admin.token, "DELETE", `/usuarios/${nova}`)).status).toBe(204);
    expect((await linhas(ip, 2)).map((x) => x.usuario_id)).toEqual([null, null]);
    // quem já entrou tem histórico: continua sendo só desativado
    const op = await tokenDe("OPERATOR");
    await vi.waitFor(async () => expect(await env.DB.prepare("SELECT 1 FROM audit_logs WHERE usuario_id = ?").bind(op.id).first()).not.toBeNull());
    expect((await req(admin.token, "DELETE", `/usuarios/${op.id}`)).json.codigo).toBe("USUARIO_COM_HISTORICO");
  });

  it("falha ao gravar o log vai para console.error e não derruba a resposta", async () => {
    const { token } = await tokenDe("OPERATOR");
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const DB = new Proxy(env.DB, {
      get(alvo, k) {
        if (k === "prepare")
          return (sql: string) => {
            if (sql.includes("audit_logs")) throw new Error("banco fora do ar");
            return alvo.prepare(sql);
          };
        const v = Reflect.get(alvo, k);
        return typeof v === "function" ? v.bind(alvo) : v;
      },
    });
    const ctx = createExecutionContext();
    const r = await app.fetch(
      new Request("http://exemplo.test/api/clientes", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ nome: "Ana" }),
      }),
      { ...env, DB },
      ctx,
    );
    await waitOnExecutionContext(ctx);
    expect(r.status).toBe(201);
    expect(await contar("clientes")).toBe(1);
    expect(erro).toHaveBeenCalledWith("falha ao gravar a auditoria", expect.any(Error));
  });
});
