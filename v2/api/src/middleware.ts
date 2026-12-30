import type { MiddlewareHandler } from "hono";
import { Erro } from "./lib/erros";
import { sha256Hex } from "./lib/cripto";
import { agoraIso } from "./lib/tempo";
import type { Ctx, Papel } from "./tipos";

export const nomeCookie = (ambiente?: string) => (ambiente === "local" ? "estoque_sid" : "__Host-estoque_sid");

export function lerCookie(req: Request, nome: string): string | null {
  const h = req.headers.get("Cookie");
  if (!h) return null;
  for (const parte of h.split(";")) {
    const i = parte.indexOf("=");
    if (i > 0 && parte.slice(0, i).trim() === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

export const ipDe = (req: Request) => req.headers.get("CF-Connecting-IP") ?? "0.0.0.0";

/** Limite geral por IP (binding de Rate Limiting). Opcional: sem o binding (testes locais) não limita. */
export const limiteGeral: MiddlewareHandler<Ctx> = async (c, next) => {
  const ip = ipDe(c.req.raw);
  c.set("ip", ip);
  if (c.env.RL_GERAL) {
    const { success } = await c.env.RL_GERAL.limit({ key: ip });
    if (!success)
      throw new Erro(429, "MUITAS_REQUISICOES", "Muitas requisições. Tente novamente em instantes.", undefined, { "Retry-After": "60" });
  }
  await next();
};

const DIA = 86400_000;

/** Sessão por Bearer (app) ou cookie (web). Se há Authorization, o cookie é ignorado. Papel sempre relido do banco. */
export const autenticar: MiddlewareHandler<Ctx> = async (c, next) => {
  const auth = c.req.header("Authorization");
  let token: string | null = null;
  let porCookie = false;
  if (auth) {
    if (!/^Bearer /i.test(auth)) throw new Erro(401, "NAO_AUTENTICADO", "Não autenticado");
    token = auth.slice(7).trim();
  } else {
    token = lerCookie(c.req.raw, nomeCookie(c.env.AMBIENTE));
    porCookie = true;
  }
  if (!token) throw new Erro(401, "NAO_AUTENTICADO", "Não autenticado");

  const id = await sha256Hex(token);
  const agora = agoraIso();
  const s = await c.env.DB
    .prepare(
      `SELECT s.canal, s.persistente, s.created_at, s.last_seen_at, u.id AS uid, u.username, u.full_name, u.role
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1`,
    )
    .bind(id, agora)
    .first<Record<string, any>>();
  if (!s) throw new Erro(401, "NAO_AUTENTICADO", "Sessão inválida ou expirada");

  // CSRF: cookie + método que altera exige Origin do próprio host (ou X-Requested-With). Bearer é isento.
  if (porCookie && !["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origem = c.req.header("Origin");
    const ok = origem ? origem === new URL(c.req.url).origin : c.req.header("X-Requested-With") === "estoque";
    if (!ok) throw new Erro(403, "CSRF", "Origem não permitida");
  }

  // renova a sessão (deslizante) no máx. a cada 10 min, para não escrever no D1 a cada requisição
  if (Date.parse(agora) - Date.parse(s.last_seen_at) > 10 * 60_000) {
    const nova = s.persistente
      ? Math.min(Date.now() + 30 * DIA, Date.parse(s.created_at) + 90 * DIA)
      : Date.now() + DIA;
    c.executionCtx.waitUntil(
      c.env.DB.prepare("UPDATE sessoes SET last_seen_at = ?, expires_at = ? WHERE id = ?")
        .bind(agora, new Date(nova).toISOString(), id)
        .run(),
    );
  }
  c.set("sessao", { id, canal: s.canal, usuarioId: s.uid, username: s.username, fullName: s.full_name, role: s.role, porCookie });
  await next();
};

export const exigir =
  (...papeis: Papel[]): MiddlewareHandler<Ctx> =>
  async (c, next) => {
    if (!papeis.includes(c.get("sessao").role)) throw new Erro(403, "SEM_PERMISSAO", "Sem permissão para esta ação");
    await next();
  };

export const LEITURA: Papel[] = ["ADMIN", "MANAGER", "OPERATOR"]; // catálogo, estoque, pedidos, clientes
export const GESTAO: Papel[] = ["ADMIN", "MANAGER"];

/** Como LEITURA, mas o AUDITOR também entra — só em GET/HEAD (nenhuma escrita). */
export const leituraComAuditor: MiddlewareHandler<Ctx> = async (c, next) => {
  const m = c.req.method;
  const lista: Papel[] = m === "GET" || m === "HEAD" ? [...LEITURA, "AUDITOR"] : LEITURA;
  if (!lista.includes(c.get("sessao").role)) throw new Erro(403, "SEM_PERMISSAO", "Sem permissão para esta ação");
  await next();
};

const CORS_PADRAO = "http://localhost:8081,http://127.0.0.1:8081";

/** CORS por lista (var CORS_ORIGENS). Preflight responde 204 antes de autenticação e rate limit. Sem credenciais (Bearer). */
export const cors: MiddlewareHandler<Ctx> = async (c, next) => {
  const origem = c.req.header("Origin");
  const lista = (c.env.CORS_ORIGENS ?? CORS_PADRAO).split(",").map((o) => o.trim()).filter(Boolean);
  const permitida = !!origem && lista.includes(origem);
  if (c.req.method === "OPTIONS") {
    const h = new Headers();
    if (permitida) {
      h.set("Access-Control-Allow-Origin", origem!);
      h.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      h.set("Access-Control-Allow-Headers", "Authorization,Content-Type,Idempotency-Key,X-Client,X-Requested-With");
      h.set("Access-Control-Max-Age", "86400");
    }
    h.append("Vary", "Origin");
    return new Response(null, { status: 204, headers: h });
  }
  await next();
  c.res.headers.append("Vary", "Origin");
  if (permitida) {
    c.res.headers.set("Access-Control-Allow-Origin", origem!);
    c.res.headers.set("Access-Control-Expose-Headers", "Idempotency-Replayed,Retry-After");
  }
};

/** Auditoria: toda chamada que altera (GET/HEAD não). Gravada depois da resposta (waitUntil); no sync, uma linha por mutação. */
/** Caminhos que entram no log mesmo sem sessão (tentativas de entrar ou de mexer no estoque e cadastros). */
const AUDITADO_ANONIMO = /^\/api\/(auth\/|estoque|produtos|usuarios|sync|pedidos|clientes)/;

export const auditoria: MiddlewareHandler<Ctx> = async (c, next) => {
  await next();
  if (["GET", "HEAD", "OPTIONS"].includes(c.req.method)) return;
  const sessao = c.get("sessao") as { usuarioId: number } | undefined;
  // sem sessão, só entram no log as tentativas de entrar e de mexer no estoque/cadastros; rota inexistente não entra
  const caminho = new URL(c.req.url).pathname;
  if (!sessao && !c.get("auditoriaUsuario") && !AUDITADO_ANONIMO.test(caminho)) return;
  const operacoes = c.get("auditoriaOperacoes");
  const linhas = operacoes?.length ? operacoes : [{ endpoint: new URL(c.req.url).pathname, status: c.res.status }];
  const gravar = async () => {
    const agora = agoraIso();
    await c.env.DB.batch(
      linhas.map((l) =>
        c.env.DB.prepare(
          `INSERT INTO audit_logs (access_time, endpoint, method, ip_address, user_agent, usuario_id, status_code) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          agora,
          l.endpoint.slice(0, 500),
          c.req.method,
          (c.get("ip") ?? ipDe(c.req.raw)).slice(0, 45),
          (c.req.header("User-Agent") ?? "").slice(0, 500) || null,
          sessao?.usuarioId ?? c.get("auditoriaUsuario") ?? null,
          l.status,
        ),
      ),
    );
  };
  c.executionCtx.waitUntil(gravar().catch((e) => console.error("falha ao gravar a auditoria", e)));
};
