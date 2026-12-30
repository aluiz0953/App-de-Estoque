// Gera o SQL do primeiro ADMIN. Lê usuário/e-mail/senha do AMBIENTE (nunca de argumento) e imprime o INSERT.
//   ADMIN_USER=dono ADMIN_EMAIL=dono@exemplo.com ADMIN_PASSWORD='...' node scripts/criar-admin.mjs > .admin.sql
//   npx wrangler d1 execute estoque --local --file=.admin.sql
import { pbkdf2Sync, randomBytes } from "node:crypto";

const { ADMIN_USER: u, ADMIN_EMAIL: e, ADMIN_PASSWORD: p, ADMIN_NOME: n } = process.env;
if (!u || !e || !p) throw new Error("Defina ADMIN_USER, ADMIN_EMAIL e ADMIN_PASSWORD no ambiente.");
if (p.length < 12 || !/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p) || !/[^A-Za-z0-9]/.test(p))
  throw new Error("Senha: 12+ caracteres com minúscula, maiúscula, dígito e símbolo.");

const ITER = 100_000; // mesmo valor de src/lib/cripto.ts
const salt = randomBytes(16);
const hash = pbkdf2Sync(p, salt, ITER, 32, "sha256");
const hashFmt = `pbkdf2$sha256$${ITER}$${salt.toString("base64")}$${hash.toString("base64")}`;
const q = (s) => `'${String(s).split("'").join("''")}'`;
const agora = new Date().toISOString();
console.log(
  `INSERT INTO usuarios (username, email, full_name, password_hash, role, is_active, created_at, updated_at) VALUES (${q(u)}, ${q(e)}, ${q(n ?? u)}, ${q(hashFmt)}, 'ADMIN', 1, ${q(agora)}, ${q(agora)});`,
);
