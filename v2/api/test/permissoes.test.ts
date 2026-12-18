import { beforeEach, describe, expect, it } from "vitest";
import { criarProduto, limparBanco, req, tokenDe } from "./util";

beforeEach(limparBanco);

type Papel = "ADMIN" | "MANAGER" | "OPERATOR" | "AUDITOR";
const TODOS: Papel[] = ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR"];

// [método, caminho, corpo, quem PODE]. "Pode" = não recebe 403 (o resultado pode ser 400/404 por dados).
const MATRIZ: [string, string, unknown, Papel[]][] = [
  ["GET", "/produtos", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/produtos", {}, ["ADMIN", "MANAGER"]],
  ["PUT", "/produtos/1", {}, ["ADMIN", "MANAGER"]],
  ["DELETE", "/produtos/999", undefined, ["ADMIN", "MANAGER"]],
  ["POST", "/marcas", {}, ["ADMIN", "MANAGER"]],
  ["GET", "/marcas", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/linhas", {}, ["ADMIN", "MANAGER"]],
  ["POST", "/estoque/entrada", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/estoque/saida/fifo", {}, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/estoque/resumo", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/estoque/movimentacoes/historico", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["POST", "/estoque/processar-vencimentos", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
  ["GET", "/pedidos", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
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
  ["GET", "/usuarios/nomes", undefined, ["ADMIN", "MANAGER", "OPERATOR"]],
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
