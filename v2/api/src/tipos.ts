export type Papel = "ADMIN" | "MANAGER" | "OPERATOR" | "AUDITOR";

export interface Bindings {
  DB: D1Database;
  RL_GERAL?: RateLimit;
  RL_LOGIN?: RateLimit;
  TZ_NEGOCIO?: string;
  CORS_ORIGENS?: string; // origens permitidas (CORS), separadas por vírgula
  AMBIENTE?: string; // "local" desliga cookie Secure/__Host-
  EMAIL_API_KEY?: string; // segredo
  EMAIL_API_URL?: string;
  EMAIL_REMETENTE?: string;
}

export interface Sessao {
  id: string; // hash do token
  canal: "web" | "app";
  usuarioId: number;
  username: string;
  fullName: string;
  role: Papel;
  porCookie: boolean;
}

export type Vars = {
  sessao: Sessao;
  ip: string;
  auditoriaUsuario?: number; // conta envolvida quando não há sessão (login, cadastro, logout)
  auditoriaOperacoes?: { endpoint: string; status: number }[]; // operações dentro de uma chamada só (sync)
};
export type Ctx = { Bindings: Bindings; Variables: Vars };
