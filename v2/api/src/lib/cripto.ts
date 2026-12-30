const enc = new TextEncoder();

export const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
export const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const tokenAleatorio = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

function iguais(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// 100.000 é o máximo que o runtime do Workers aceita no PBKDF2.
export const ITERACOES = 100_000;

async function derivar(senha: string, salt: Uint8Array, iteracoes: number): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iteracoes }, chave, 256);
  return new Uint8Array(bits);
}

export async function criarHash(senha: string, iteracoes = ITERACOES): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = await derivar(senha, salt, iteracoes);
  return `pbkdf2$sha256$${iteracoes}$${b64(salt)}$${b64(h)}`;
}

export async function verificarHash(senha: string, armazenado: string): Promise<boolean> {
  const p = armazenado.split("$");
  if (p.length !== 5 || p[0] !== "pbkdf2") return false; // 'sem-senha' ou legado: nunca confere
  const it = Number(p[2]);
  if (!Number.isInteger(it) || it < 1 || it > ITERACOES) return false;
  const h = await derivar(senha, deB64(p[3]), it);
  return iguais(h, deB64(p[4]));
}

export const precisaRehash = (armazenado: string) => !armazenado.startsWith(`pbkdf2$sha256$${ITERACOES}$`);

// hash fictício (calculado uma vez) para igualar o tempo quando o usuário não existe
let fake: Promise<string> | undefined;
export const hashFicticio = () => (fake ??= criarHash("senha-ficticia-nao-usada"));
