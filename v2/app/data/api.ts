// Cliente HTTP único do servidor (Cloudflare Worker). Puro: sem React/Expo, testável com fetch simulado.
export type ErrorKind =
  | "network" // sem rede / DNS / recusado
  | "timeout"
  | "unauthorized" // 401
  | "forbidden" // 403
  | "notfound" // 404
  | "conflict" // 409 (estoque insuficiente, transição inválida...)
  | "invalid" // 400 / 422
  | "ratelimit" // 429
  | "server"; // 5xx

export class ApiError extends Error {
  kind: ErrorKind;
  status: number;
  code?: string;
  detail?: unknown;
  constructor(
    kind: ErrorKind,
    status: number,
    message: string,
    code?: string,
    detail?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
  /** Falha de infraestrutura: vale tentar de novo depois; nunca descartar o dado. */
  get transient() {
    return ["network", "timeout", "server", "ratelimit"].includes(this.kind);
  }
}

const fallback: Record<ErrorKind, string> = {
  network: "Sem conexão com o servidor.",
  timeout: "O servidor demorou para responder.",
  unauthorized: "Sessão expirada. Entre de novo.",
  forbidden: "Seu perfil não permite esta ação.",
  notfound: "Não encontrado.",
  conflict: "A operação conflita com o estado atual.",
  invalid: "Dados inválidos.",
  ratelimit: "Muitas requisições. Tente de novo em instantes.",
  server: "Erro no servidor. Tente de novo.",
};

export function kindOf(status: number): ErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "notfound";
  if (status === 409) return "conflict";
  if (status === 429) return "ratelimit";
  if (status >= 500) return "server";
  return "invalid";
}

export function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 3) | 8).toString(16);
  });
}

export type Fetch = (url: string, init?: any) => Promise<any>;
export type Options = {
  baseUrl: string;
  getToken: () => string | null;
  fetch?: Fetch;
  timeoutMs?: number;
  /** Tentativas extras em GET e em gravações com Idempotency-Key (rede/5xx/timeout). */
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  onUnauthorized?: () => void;
};
export type Req = {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** true = gera um uuid; string = chave estável (reenvio idempotente da fila). */
  idem?: boolean | string;
  /** Rotas públicas (login): sem Bearer e sem disparar onUnauthorized. */
  anonymous?: boolean;
  /** Token desta chamada, no lugar do da sessão atual. */
  token?: string;
  /** Prazo desta chamada (envio de imagem demora mais que o padrão). */
  timeoutMs?: number;
};

export type Api = ReturnType<typeof createClient>;

export function createClient(o: Options) {
  const doFetch: Fetch = o.fetch ?? ((u, i) => (globalThis as any).fetch(u, i));
  const timeout = o.timeoutMs ?? 10_000;
  const retries = o.retries ?? 2;
  const sleep =
    o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function once(method: string, path: string, r: Req, key?: string) {
    const url =
      o.baseUrl +
      path +
      (r.query
        ? "?" +
          Object.entries(r.query)
            .filter(([, v]) => v !== undefined)
            .map(
              ([k, v]) =>
                encodeURIComponent(k) + "=" + encodeURIComponent(String(v)),
            )
            .join("&")
        : "");
    const headers: Record<string, string> = {
      "X-Client": "app",
      Accept: "application/json",
    };
    const token = r.anonymous ? null : (r.token ?? o.getToken());
    if (token) headers.Authorization = "Bearer " + token;
    if (key) headers["Idempotency-Key"] = key;
    // Blob vai como está (páginas de revista); o resto, como JSON.
    const file = typeof Blob !== "undefined" && r.body instanceof Blob;
    if (r.body !== undefined)
      headers["Content-Type"] = file
        ? (r.body as Blob).type
        : "application/json";
    const ctl =
      typeof AbortController !== "undefined"
        ? new AbortController()
        : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fired = false;
    const timedOut = new Promise<never>((_, rej) => {
      timer = setTimeout(() => {
        fired = true;
        ctl?.abort();
        rej(new ApiError("timeout", 0, fallback.timeout));
      }, r.timeoutMs ?? timeout);
    });
    try {
      const res = await Promise.race([
        doFetch(url, {
          method,
          headers,
          body: r.body === undefined || file ? r.body : JSON.stringify(r.body),
          signal: ctl?.signal,
        }),
        timedOut,
      ]);
      const text: string = await Promise.race([res.text(), timedOut]);
      let data: any;
      try {
        data = text ? JSON.parse(text) : undefined;
      } catch {
        data = undefined;
      }
      if (res.status >= 200 && res.status < 300)
        return {
          data,
          replayed: res.headers?.get?.("Idempotency-Replayed") === "true",
        };
      const kind = kindOf(res.status);
      const err = new ApiError(
        kind,
        res.status,
        data?.message ?? data?.mensagem ?? fallback[kind],
        data?.codigo,
        data,
      );
      if (kind === "unauthorized" && !r.anonymous) o.onUnauthorized?.();
      throw err;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (fired) throw new ApiError("timeout", 0, fallback.timeout); // o abort chegou antes do timer
      throw new ApiError("network", 0, fallback.network);
    } finally {
      clearTimeout(timer);
    }
  }

  async function request<T = any>(
    method: string,
    path: string,
    r: Req = {},
  ): Promise<{ data: T; replayed: boolean }> {
    const key = r.idem === true ? uuid() : r.idem || undefined;
    const safe = method === "GET" || !!key;
    for (let attempt = 0; ; attempt++) {
      try {
        return await once(method, path, r, key);
      } catch (e) {
        const retry =
          safe &&
          e instanceof ApiError &&
          ["network", "timeout", "server"].includes(e.kind) &&
          attempt < retries;
        if (!retry) throw e;
        await sleep(300 * (attempt + 1));
      }
    }
  }

  return {
    request,
    get: async <T = any>(path: string, query?: Req["query"]) =>
      (await request<T>("GET", path, { query })).data,
    post: async <T = any>(path: string, body?: unknown, idem?: Req["idem"]) =>
      (await request<T>("POST", path, { body, idem })).data,
    put: async <T = any>(path: string, body?: unknown, idem?: Req["idem"]) =>
      (await request<T>("PUT", path, { body, idem })).data,
    login: async (username: string, password: string, rememberMe: boolean) =>
      (
        await request<Login>("POST", "/api/auth/login", {
          body: { username, password, rememberMe },
          anonymous: true,
        })
      ).data,
    logout: async (token?: string) => {
      try {
        await request("POST", "/api/auth/logout", { body: {}, token });
      } catch {
        /* sem rede: o token é descartado do aparelho de qualquer forma */
      }
    },
  };
}

export type Login = {
  token: string;
  user: string;
  role: "ADMIN" | "MANAGER" | "OPERATOR" | "AUDITOR";
  id: number;
  fullName: string;
  expiresAt: string;
};
