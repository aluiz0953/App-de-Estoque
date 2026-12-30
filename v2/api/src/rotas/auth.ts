import { Hono } from "hono";
import { Erro, ehObjeto, invalido, texto } from "../lib/erros";
import { criarHash, hashFicticio, precisaRehash, sha256Hex, tokenAleatorio, verificarHash } from "../lib/cripto";
import { agoraIso } from "../lib/tempo";
import { autenticar, lerCookie, nomeCookie } from "../middleware";
import type { Ctx } from "../tipos";

export const auth = new Hono<Ctx>();

const MAX_FALHAS = 5;
const BLOQUEIO_MS = 15 * 60_000;
const DIA = 86400_000;
export const SENHA_MIN = 10;

async function json(c: { req: { json: () => Promise<unknown> } }) {
  const b = await c.req.json().catch(() => null);
  if (!ehObjeto(b)) throw invalido("Corpo inválido");
  return b;
}

function cookieSessao(ambiente: string | undefined, token: string, persistente: boolean) {
  const base = `${nomeCookie(ambiente)}=${token}; Path=/; HttpOnly; SameSite=Lax`;
  return base + (ambiente === "local" ? "" : "; Secure") + (persistente ? `; Max-Age=${30 * 86400}` : "");
}
const cookieLimpo = (ambiente?: string) =>
  `${nomeCookie(ambiente)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` + (ambiente === "local" ? "" : "; Secure");

/** 10/min por chave. Opcional como o limite geral: sem o binding não limita. */
async function limitar(rl: RateLimit | undefined, key: string) {
  if (rl && !(await rl.limit({ key })).success)
    throw new Erro(429, "MUITAS_REQUISICOES", "Muitas requisições. Tente novamente em instantes.", undefined, { "Retry-After": "60" });
}

auth.post("/login", async (c) => {
  const ip = c.get("ip");
  await limitar(c.env.RL_LOGIN, ip);
  const b = await json(c);
  const username = texto(b.username, "username", 50)!;
  const senha = typeof b.password === "string" ? b.password : "";
  const lembrar = b.rememberMe !== false;
  const db = c.env.DB;
  const chave = `${username.toLowerCase()}|${ip}`;
  const agoraMs = Date.now();

  const u = await db
    .prepare("SELECT id, username, email, full_name, password_hash, role, is_active FROM usuarios WHERE username = ?")
    .bind(username)
    .first<Record<string, any>>();
  c.set("auditoriaUsuario", u?.id); // também nas tentativas que falham

  const t = await db.prepare("SELECT falhas, ultima_falha_em FROM tentativas_login WHERE chave = ?").bind(chave).first<{ falhas: number; ultima_falha_em: number }>();
  if (t && t.falhas >= MAX_FALHAS && agoraMs - t.ultima_falha_em < BLOQUEIO_MS)
    throw new Erro(429, "LOGIN_BLOQUEADO", "Muitas tentativas. Tente novamente em alguns minutos.", undefined, {
      "Retry-After": String(Math.ceil((BLOQUEIO_MS - (agoraMs - t.ultima_falha_em)) / 1000)),
    });

  // sempre calcula um hash (fictício se o usuário não existe): tempo igual, sem vazar existência
  const confere = await verificarHash(senha, u?.password_hash ?? (await hashFicticio()));
  if (!u || !confere) {
    await db
      .prepare(
        `INSERT INTO tentativas_login (chave, falhas, ultima_falha_em) VALUES (?1, 1, ?2)
         ON CONFLICT(chave) DO UPDATE SET falhas = CASE WHEN ?2 - ultima_falha_em >= ?3 THEN 1 ELSE falhas + 1 END, ultima_falha_em = ?2`,
      )
      .bind(chave, agoraMs, BLOQUEIO_MS)
      .run();
    throw new Erro(401, "CREDENCIAIS_INVALIDAS", "Usuário ou senha inválidos");
  }
  if (!u.is_active) throw new Erro(403, "CONTA_PENDENTE", "Conta aguardando liberação de um administrador.");

  const agora = agoraIso();
  const token = tokenAleatorio();
  const app = c.req.header("X-Client") === "app";
  const duracao = lembrar ? 30 * DIA : DIA;
  const expira = new Date(agoraMs + duracao).toISOString();
  const stmts = [
    db.prepare("DELETE FROM tentativas_login WHERE chave = ?").bind(chave),
    db.prepare("UPDATE usuarios SET last_login = ?1, updated_at = ?1 WHERE id = ?2").bind(agora, u.id),
    db
      .prepare(
        `INSERT INTO sessoes (id, usuario_id, canal, persistente, created_at, last_seen_at, expires_at, ip, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(await sha256Hex(token), u.id, app ? "app" : "web", lembrar ? 1 : 0, agora, agora, expira, ip, c.req.header("User-Agent")?.slice(0, 500) ?? null),
  ];
  if (precisaRehash(u.password_hash)) stmts.push(db.prepare("UPDATE usuarios SET password_hash = ? WHERE id = ?").bind(await criarHash(senha), u.id));
  await db.batch(stmts);

  if (!app) c.header("Set-Cookie", cookieSessao(c.env.AMBIENTE, token, lembrar));
  return c.json({
    authenticated: true,
    user: u.username,
    role: u.role,
    message: "Login realizado com sucesso",
    id: u.id,
    fullName: u.full_name,
    expiresAt: expira,
    ...(app ? { token } : {}),
  });
});

auth.post("/register", async (c) => {
  await limitar(c.env.RL_LOGIN, "cadastro|" + c.get("ip")); // contagem própria: não gasta a de entrar
  const b = await json(c);
  const username = texto(b.username, "username", 50)!;
  const email = texto(b.email, "email", 100)!;
  const nome = texto(b.fullName, "fullName", 100)!;
  const senha = typeof b.password === "string" ? b.password : typeof b.passwordHash === "string" ? b.passwordHash : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalido("E-mail inválido");
  if (senha.length < SENHA_MIN) throw invalido(`A senha deve ter pelo menos ${SENHA_MIN} caracteres.`);
  const db = c.env.DB;
  if (await db.prepare("SELECT 1 FROM usuarios WHERE username = ?").bind(username).first()) throw invalido("Usuário já existe");
  if (await db.prepare("SELECT 1 FROM usuarios WHERE email = ?").bind(email).first()) throw invalido("E-mail já cadastrado");
  const agora = agoraIso();
  const r = await db
    .prepare(
      `INSERT INTO usuarios (username, email, full_name, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'OPERATOR', 0, ?, ?)`,
    )
    .bind(username, email, nome, await criarHash(senha), agora, agora)
    .run();
  c.set("auditoriaUsuario", r.meta.last_row_id as number);
  return c.json({ message: "Conta criada. Aguarde um administrador liberar seu acesso." }, 201);
});

auth.post("/logout", async (c) => {
  const auth = c.req.header("Authorization");
  const token = auth ? auth.replace(/^Bearer /i, "").trim() : lerCookie(c.req.raw, nomeCookie(c.env.AMBIENTE));
  if (token) {
    const s = await c.env.DB.prepare("DELETE FROM sessoes WHERE id = ? RETURNING usuario_id").bind(await sha256Hex(token)).first<{ usuario_id: number }>();
    c.set("auditoriaUsuario", s?.usuario_id);
  }
  c.header("Set-Cookie", cookieLimpo(c.env.AMBIENTE));
  return c.json({ message: "Logout realizado com sucesso" });
});

auth.get("/profile", autenticar, async (c) => {
  const u = await c.env.DB
    .prepare("SELECT id, username, email, full_name, role, is_active, created_at, last_login FROM usuarios WHERE id = ?")
    .bind(c.get("sessao").usuarioId)
    .first<Record<string, any>>();
  return c.json({
    id: u!.id,
    username: u!.username,
    email: u!.email,
    fullName: u!.full_name,
    role: u!.role,
    active: !!u!.is_active,
    createdAt: u!.created_at,
    lastLogin: u!.last_login,
  });
});

auth.put("/senha", autenticar, async (c) => {
  const b = await json(c);
  const s = c.get("sessao");
  const nova = typeof b.novaSenha === "string" ? b.novaSenha : "";
  if (nova.length < SENHA_MIN) throw invalido(`A senha deve ter pelo menos ${SENHA_MIN} caracteres.`);
  const u = await c.env.DB.prepare("SELECT password_hash FROM usuarios WHERE id = ?").bind(s.usuarioId).first<{ password_hash: string }>();
  if (!(await verificarHash(typeof b.senhaAtual === "string" ? b.senhaAtual : "", u!.password_hash)))
    throw new Erro(400, "SENHA_ATUAL_INVALIDA", "Senha atual incorreta");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await criarHash(nova), agoraIso(), s.usuarioId),
    c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ? AND id <> ?").bind(s.usuarioId, s.id),
  ]);
  return c.body(null, 204);
});
