import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { criarProduto, criarUsuario, limparBanco, req, tokenDe } from "./util";

beforeEach(limparBanco);

type Papel = "ADMIN" | "MANAGER" | "OPERATOR" | "AUDITOR";
const TODOS: Papel[] = ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR"];
const COM_AUDITOR: Papel[] = ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR"]; // leitura (GET) liberada ao AUDITOR

// [método, caminho, corpo, quem PODE]. "Pode" = não recebe 403 (o resultado pode ser 400/404 por dados).
const MATRIZ: [string, string, unknown, Papel[]][] = [
  ["GET", "/produtos", undefined, COM_AUDITOR],
  ["POST", "/produtos", {}, ["ADMIN", "MANAGER"]],
  ["PUT", "/produtos/1", {}, ["ADMIN", "MANAGER"]],
  ["DELETE", "/produtos/999", undefined, ["ADMIN", "MANAGER"]],
  ["POST", "/marcas", {}, ["ADMIN", "MANAGER"]],
  ["GET", "/marcas", undefined, COM_AUDITOR],
  ["GET", "/linhas", undefined, COM_AUDITOR],
  ["GET", "/produtos/1", undefined, COM_AUDITOR],
  ["POST", "/linhas", {}, ["ADMIN", "MANAGER"]],
  ["POST", "/estoque/entrada", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/estoque/saida/fifo", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/estoque/resumo", undefined, COM_AUDITOR],
  ["GET", "/estoque/movimentacoes/historico", undefined, COM_AUDITOR],
  ["GET", "/estoque/lotes/1", undefined, COM_AUDITOR],
  ["GET", "/estoque/lotes", undefined, COM_AUDITOR],
  ["GET", "/estoque/disponibilidade/1", undefined, COM_AUDITOR],
  ["GET", "/estoque/movimentacoes", undefined, COM_AUDITOR],
  ["POST", "/estoque/saida/fefo", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/estoque/processar-vencimentos", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/pedidos", undefined, COM_AUDITOR],
  ["GET", "/pedidos/999", undefined, COM_AUDITOR],
  ["PUT", "/pedidos/999/confirmar", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["PUT", "/pedidos/999/cancelar", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/pedidos", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/clientes", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/revistas", undefined, TODOS],
  ["POST", "/revistas", {}, ["ADMIN", "MANAGER"]],
  ["DELETE", "/revistas/999", undefined, ["ADMIN", "MANAGER"]],
  ["GET", "/notificacoes", undefined, ["ADMIN", "MANAGER", "AUDITOR"]],
  ["PUT", "/notificacoes/999/read", undefined, ["ADMIN", "MANAGER", "AUDITOR"]],
  ["GET", "/usuarios", undefined, ["ADMIN"]],
  ["PUT", "/usuarios/999/activate", undefined, ["ADMIN"]],
  ["PUT", "/usuarios/999/role", { role: "ADMIN" }, ["ADMIN"]],
  ["PUT", "/usuarios/999/senha", {}, ["ADMIN"]],
  ["GET", "/usuarios/nomes", undefined, TODOS],
  ["POST", "/sync/mutacoes", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/auth/profile", undefined, TODOS],
];

describe("matriz de permissões", () => {
  it("cada papel recebe 403 exatamente onde não deve ter acesso", async () => {
    await criarProduto();
    const tokens = Object.fromEntries(await Promise.all(TODOS.map(async (p) => [p, (await tokenDe(p)).token]))) as Record<Papel, string>;
    const erros: string[] = [];
    for (const [metodo, caminho, corpo, podem] of MATRIZ) {
      for (const papel of TODOS) {
        const r = await req(tokens[papel], metodo, caminho, corpo);
        const bloqueado = r.status === 403;
        if (bloqueado === podem.includes(papel)) erros.push(`${papel} ${metodo} ${caminho} -> ${r.status}`);
      }
    }
    expect(erros).toEqual([]);
  });

  it("sem sessão: 401 em tudo que não é público", async () => {
    for (const [metodo, caminho, corpo] of MATRIZ) expect((await req(null, metodo, caminho, corpo)).status).toBe(401);
    expect((await req(null, "GET", "/health")).status).toBe(200);
  });

  it("CORS: só origens da lista; preflight 204 sem sessão; sem credenciais; CSRF por cookie intacto", async () => {
    const { SELF } = await import("cloudflare:test");
    const ok = "http://localhost:8081";
    const pre = (o: string) =>
      SELF.fetch("http://exemplo.test/api/estoque/saida/fefo", {
        method: "OPTIONS",
        headers: { Origin: o, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,idempotency-key" },
      });
    const a = await pre(ok);
    expect(a.status).toBe(204);
    expect(a.headers.get("Access-Control-Allow-Origin")).toBe(ok);
    expect(a.headers.get("Access-Control-Allow-Methods")).toBe("GET,POST,PUT,PATCH,DELETE,OPTIONS");
    expect(a.headers.get("Access-Control-Allow-Headers")).toBe("Authorization,Content-Type,Idempotency-Key,X-Client,X-Requested-With");
    expect(a.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    for (const o of ["https://evil.test", "https://site.pages.dev"]) {
      const b = await pre(o);
      expect(b.status).toBe(204);
      expect([...b.headers.keys()].filter((k) => k.startsWith("access-control"))).toEqual([]);
    }
    const { token } = await tokenDe("OPERATOR");
    const r = await req(token, "GET", "/produtos", undefined, { Origin: ok });
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe(ok);
    expect((await req(token, "GET", "/produtos", undefined, { Origin: "https://evil.test" })).headers.get("Access-Control-Allow-Origin")).toBeNull();
    // erro (401) também leva CORS, para o app web conseguir ler a resposta
    expect((await req(null, "GET", "/produtos", undefined, { Origin: ok })).headers.get("Access-Control-Allow-Origin")).toBe(ok);
    // CSRF por cookie continua valendo mesmo com origem da lista: Origin != host do Worker => 403
    const { criarUsuario, SENHA } = await import("./util");
    const u = await criarUsuario("OPERATOR");
    const login = await SELF.fetch("http://exemplo.test/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.9" },
      body: JSON.stringify({ username: u.username, password: SENHA }),
    });
    const cookie = login.headers.get("Set-Cookie")!.split(";")[0];
    const post = await SELF.fetch("http://exemplo.test/api/clientes", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json", Origin: ok },
      body: JSON.stringify({ nome: "X" }),
    });
    expect(post.status).toBe(403);
  });

  it("AUDITOR lê catálogo/estoque/pedidos mas não escreve nem vê usuários (além dos nomes) e clientes", async () => {
    const aud = await tokenDe("AUDITOR");
    await criarProduto();
    for (const c of ["/produtos", "/marcas", "/linhas", "/pedidos", "/estoque/resumo", "/estoque/movimentacoes", "/revistas"])
      expect((await req(aud.token, "GET", c)).status).toBe(200);
    for (const c of ["/usuarios", "/clientes"]) expect((await req(aud.token, "GET", c)).status).toBe(403);
    for (const [m, c] of [["POST", "/produtos"], ["PUT", "/produtos/1"], ["POST", "/estoque/entrada"], ["POST", "/pedidos"], ["POST", "/sync/mutacoes"]])
      expect((await req(aud.token, m, c, {})).status).toBe(403);
  });

  it("nomes do histórico incluem quem foi desativado, mas não cadastro que nunca entrou", async () => {
    const aud = await tokenDe("AUDITOR");
    const saiu = await tokenDe("OPERATOR");
    const pendente = await criarUsuario("OPERATOR", { ativo: false });
    await env.DB.prepare("UPDATE usuarios SET is_active = 0 WHERE id = ?").bind(saiu.id).run();
    const ids = (await req(aud.token, "GET", "/usuarios/nomes")).json.map((u: any) => u.id);
    expect(ids).toContain(saiu.id);
    expect(ids).not.toContain(pendente.id);
  });

  it("conta desativada perde o acesso na hora; ADMIN não se desativa nem muda o próprio papel", async () => {
    const admin = await tokenDe("ADMIN");
    const op = await tokenDe("OPERATOR");
    expect((await req(op.token, "GET", "/produtos")).status).toBe(200);
    expect((await req(admin.token, "PUT", `/usuarios/${op.id}/deactivate`)).status).toBe(200);
    expect((await req(op.token, "GET", "/produtos")).status).toBe(401);
    expect((await req(admin.token, "PUT", `/usuarios/${admin.id}/deactivate`)).status).toBe(400);
    expect((await req(admin.token, "PUT", `/usuarios/${admin.id}/role`, { role: "OPERATOR" })).status).toBe(400);
  });

  it("cookie exige Origin do próprio host em métodos que alteram (CSRF)", async () => {
    const { SELF } = await import("cloudflare:test");
    const { criarUsuario, SENHA } = await import("./util");
    const u = await criarUsuario("OPERATOR");
    const login = await SELF.fetch("http://exemplo.test/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.7" },
      body: JSON.stringify({ username: u.username, password: SENHA }),
    });
    expect(login.status).toBe(200);
    const cookie = login.headers.get("Set-Cookie")!.split(";")[0];
    expect(login.headers.get("Set-Cookie")).toContain("HttpOnly");
    const corpo = JSON.stringify({ nome: "X" });
    const h = { Cookie: cookie, "Content-Type": "application/json" };
    expect((await SELF.fetch("http://exemplo.test/api/clientes", { method: "POST", headers: h, body: corpo })).status).toBe(403);
    expect((await SELF.fetch("http://exemplo.test/api/clientes", { method: "POST", headers: { ...h, Origin: "http://evil.test" }, body: corpo })).status).toBe(403);
    expect((await SELF.fetch("http://exemplo.test/api/clientes", { method: "POST", headers: { ...h, Origin: "http://exemplo.test" }, body: corpo })).status).toBe(201);
    expect((await SELF.fetch("http://exemplo.test/api/clientes", { headers: { Cookie: cookie } })).status).toBe(200);
  });
});
