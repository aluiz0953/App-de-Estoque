import { beforeEach, describe, expect, it } from "vitest";
import { contar, criarUsuario, limparBanco, novoIp, req, SENHA } from "./util";

beforeEach(limparBanco);
const login = (username: string, password: string, ip: string, extra: Record<string, string> = {}) =>
  req(null, "POST", "/auth/login", { username, password }, { "CF-Connecting-IP": ip, ...extra });

describe("login", () => {
  it("5 falhas bloqueiam por 15 min (429 até com a senha certa); outro IP não é afetado", async () => {
    const u = await criarUsuario("OPERATOR");
    const ip = novoIp();
    for (let i = 0; i < 5; i++) expect((await login(u.username, "errada", ip)).status).toBe(401);
    const bloqueado = await login(u.username, SENHA, ip);
    expect(bloqueado.status).toBe(429);
    expect(Number(bloqueado.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await login(u.username, SENHA, novoIp())).status).toBe(200);
  });

  it("depois de 15 min sem falhar a contagem recomeça; sucesso zera as falhas", async () => {
    const { env } = await import("cloudflare:test");
    const u = await criarUsuario("OPERATOR");
    const ip = novoIp();
    for (let i = 0; i < 5; i++) await login(u.username, "errada", ip);
    await env.DB.prepare("UPDATE tentativas_login SET ultima_falha_em = ultima_falha_em - ?").bind(16 * 60_000).run();
    expect((await login(u.username, SENHA, ip)).status).toBe(200);
    expect(await contar("tentativas_login")).toBe(0);
  });

  it("usuário inexistente e senha errada têm a mesma resposta; conta inativa só revela após a senha certa", async () => {
    const ativo = await criarUsuario("OPERATOR");
    const pendente = await criarUsuario("OPERATOR", { ativo: false });
    const ip = novoIp();
    const a = await login("ninguem", "qualquer", ip);
    const b = await login(ativo.username, "errada", ip);
    expect(a.status).toBe(401);
    expect(a.json).toEqual(b.json);
    expect((await login(pendente.username, "errada", ip)).status).toBe(401);
    const c = await login(pendente.username, SENHA, ip);
    expect(c.status).toBe(403);
    expect(c.json.codigo).toBe("CONTA_PENDENTE");
  });

  it("cadastro público cria OPERATOR inativo; senha curta é recusada; hash nunca vaza", async () => {
    const corpo = { username: "nova", email: "nova@exemplo.test", fullName: "Nova Pessoa", password: "uma-senha-longa" };
    expect((await req(null, "POST", "/auth/register", { ...corpo, password: "curta" })).status).toBe(400);
    expect((await req(null, "POST", "/auth/register", corpo)).status).toBe(201);
    expect((await req(null, "POST", "/auth/register", { ...corpo, email: "outro@exemplo.test" })).status).toBe(400); // usuário repetido (sem caixa)
    const r = await login("NOVA", "uma-senha-longa", novoIp());
    expect(r.status).toBe(403);
  });

  it("criar conta em sequência do mesmo endereço é barrado, sem gastar o limite de entrar", async () => {
    const ip = novoIp();
    const criar = (i: number) =>
      req(null, "POST", "/auth/register", { username: `r${i}`, email: `r${i}@exemplo.test`, fullName: "R", password: "uma-senha-longa" }, { "CF-Connecting-IP": ip });
    const status: number[] = [];
    for (let i = 0; i < 11; i++) status.push((await criar(i)).status);
    expect(status).toEqual([...Array(10).fill(201), 429]);
    expect(await contar("usuarios")).toBe(10);
    expect((await login("ninguem", "qualquer", ip)).status).toBe(401);
  });

  it("login do app devolve token Bearer e logout o invalida", async () => {
    const u = await criarUsuario("MANAGER");
    const r = await login(u.username, SENHA, novoIp(), { "X-Client": "app" });
    expect(r.json).toMatchObject({ authenticated: true, role: "MANAGER" });
    const token = r.json.token as string;
    expect((await req(token, "GET", "/auth/profile")).status).toBe(200);
    expect(JSON.stringify((await req(token, "GET", "/auth/profile")).json)).not.toContain("hash");
    await req(token, "POST", "/auth/logout");
    expect((await req(token, "GET", "/auth/profile")).status).toBe(401);
  });

  it("troca de senha exige a atual e derruba as outras sessões", async () => {
    const u = await criarUsuario("OPERATOR");
    const t1 = (await login(u.username, SENHA, novoIp(), { "X-Client": "app" })).json.token;
    const t2 = (await login(u.username, SENHA, novoIp(), { "X-Client": "app" })).json.token;
    expect((await req(t1, "PUT", "/auth/senha", { senhaAtual: "errada", novaSenha: "outra-senha-123" })).status).toBe(400);
    expect((await req(t1, "PUT", "/auth/senha", { senhaAtual: SENHA, novaSenha: "outra-senha-123" })).status).toBe(204);
    expect((await req(t2, "GET", "/auth/profile")).status).toBe(401);
    expect((await req(t1, "GET", "/auth/profile")).status).toBe(200);
  });
});
