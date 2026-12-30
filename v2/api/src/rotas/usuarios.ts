import { Hono } from "hono";
import { Erro, conflito, invalido, naoEncontrado, oneOf } from "../lib/erros";
import { criarHash } from "../lib/cripto";
import { id, lerCorpo } from "../lib/http";
import { agoraIso } from "../lib/tempo";
import { LEITURA, autenticar, exigir } from "../middleware";
import type { Ctx } from "../tipos";
import { SENHA_MIN } from "./auth";

export const usuarios = new Hono<Ctx>();
usuarios.use("*", autenticar);

const paraUsuario = (r: Record<string, any>) => ({
  id: r.id,
  username: r.username,
  email: r.email,
  fullName: r.full_name,
  role: r.role,
  active: !!r.is_active,
  createdAt: r.created_at,
  lastLogin: r.last_login,
});
const COLS = "id, username, email, full_name, role, is_active, created_at, last_login";

// Filtro do histórico: o auditor também usa, e quem foi desativado continua lá (cadastro que nunca entrou, não).
usuarios.get("/nomes", exigir(...LEITURA, "AUDITOR"), async (c) =>
  c.json(
    (await c.env.DB.prepare("SELECT id, username, full_name FROM usuarios WHERE is_active = 1 OR last_login IS NOT NULL ORDER BY is_active DESC, full_name COLLATE NOCASE").all<Record<string, any>>()).results.map(
      (u) => ({ id: u.id, username: u.username, fullName: u.full_name }),
    ),
  ),
);

usuarios.use("*", exigir("ADMIN"));

usuarios.get("/", async (c) =>
  c.json((await c.env.DB.prepare(`SELECT ${COLS} FROM usuarios ORDER BY full_name COLLATE NOCASE`).all()).results.map(paraUsuario)),
);

async function alvo(c: Parameters<typeof id>[0]) {
  const u = await c.env.DB.prepare(`SELECT ${COLS} FROM usuarios WHERE id = ?`).bind(id(c)).first<Record<string, any>>();
  if (!u) throw naoEncontrado("Usuário não encontrado");
  return u;
}
const proprio = (c: Parameters<typeof id>[0], uid: number) => uid === c.get("sessao").usuarioId;

usuarios.put("/:id/activate", async (c) => {
  const u = await alvo(c);
  await c.env.DB.prepare("UPDATE usuarios SET is_active = 1, updated_at = ? WHERE id = ?").bind(agoraIso(), u.id).run();
  return c.json(paraUsuario({ ...u, is_active: 1 }));
});

// Último ADMIN: quem executa é sempre um ADMIN ativo e não pode atingir a si mesmo,
// então depois de desativar/excluir outro ADMIN sempre sobra pelo menos quem executou.
usuarios.put("/:id/deactivate", async (c) => {
  const u = await alvo(c);
  if (proprio(c, u.id)) throw invalido("Não é possível desativar a si mesmo.");
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET is_active = 0, updated_at = ? WHERE id = ?").bind(agoraIso(), u.id),
    c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(u.id),
  ]);
  return c.json(paraUsuario({ ...u, is_active: 0 }));
});

usuarios.put("/:id/role", async (c) => {
  const u = await alvo(c);
  if (proprio(c, u.id)) throw invalido("Não é possível alterar seu próprio papel.");
  const { dados } = await lerCorpo(c);
  const role = oneOf(dados.role, ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR"] as const, "role");
  await c.env.DB.prepare("UPDATE usuarios SET role = ?, updated_at = ? WHERE id = ?").bind(role, agoraIso(), u.id).run();
  return c.json(paraUsuario({ ...u, role }));
});

usuarios.put("/:id/senha", async (c) => {
  const u = await alvo(c);
  const { dados } = await lerCorpo(c);
  const nova = typeof dados.novaSenha === "string" ? dados.novaSenha : "";
  if (nova.length < SENHA_MIN) throw invalido(`A senha deve ter pelo menos ${SENHA_MIN} caracteres.`);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE usuarios SET password_hash = ?, updated_at = ? WHERE id = ?").bind(await criarHash(nova), agoraIso(), u.id),
    c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(u.id),
  ]);
  return c.body(null, 204);
});

usuarios.delete("/:id", async (c) => {
  const u = await alvo(c);
  if (proprio(c, u.id)) throw invalido("Não é possível excluir a si mesmo.");
  try {
    await c.env.DB.batch([
      // cadastro que nunca entrou só tem tentativas de login no log: as linhas ficam, sem o vínculo, e a conta pode sair
      c.env.DB
        .prepare("UPDATE audit_logs SET usuario_id = NULL WHERE usuario_id = ?1 AND EXISTS (SELECT 1 FROM usuarios WHERE id = ?1 AND last_login IS NULL)")
        .bind(u.id),
      c.env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(u.id),
      c.env.DB.prepare("DELETE FROM usuarios WHERE id = ?").bind(u.id),
    ]);
  } catch (e) {
    if (e instanceof Erro) throw e;
    throw conflito("USUARIO_COM_HISTORICO", "Usuário tem histórico; desative em vez de excluir.");
  }
  return c.body(null, 204);
});
