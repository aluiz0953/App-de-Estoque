import { agoraIso, hojeSP } from "./lib/tempo";
import { apagarRevista } from "./rotas/revistas";
import { enviarRelatorioDiario } from "./servicos/email";
import { rotinaDiaria } from "./servicos/notificacoes";
import type { Bindings } from "./tipos";

// Crons em UTC (wrangler.jsonc). Brasília = UTC-3 sem horário de verão.
export const CRON_ROTINA = "0 10 * * *"; // 07:00 BRT
export const CRON_EMAIL = "30 10 * * *"; // 07:30 BRT
export const CRON_LIMPEZA = "0 6 * * *"; // 03:00 BRT

export async function limpeza(env: Bindings, agora = new Date()) {
  const db = env.DB;
  const iso = agora.toISOString();
  await db.batch([
    db.prepare("DELETE FROM sessoes WHERE expires_at < ?").bind(iso),
    db.prepare("DELETE FROM tentativas_login WHERE ultima_falha_em < ?").bind(agora.getTime() - 15 * 60_000),
    db.prepare("DELETE FROM mutacoes_processadas WHERE created_at < ?").bind(new Date(agora.getTime() - 30 * 86400_000).toISOString()),
  ]);
  // revistas abandonadas em PROCESSANDO há mais de 24 h (equivale ao rollback do sistema antigo)
  const { results } = await db
    .prepare("SELECT id FROM revistas WHERE status = 'PROCESSANDO' AND created_at < ?")
    .bind(new Date(agora.getTime() - 86400_000).toISOString())
    .all<{ id: number }>();
  for (const r of results) await apagarRevista(env, r.id);
  return { revistasApagadas: results.length };
}

export async function executarCron(cron: string, env: Bindings, agora = new Date()) {
  switch (cron) {
    case CRON_ROTINA:
      return rotinaDiaria(env.DB, hojeSP(agora));
    case CRON_EMAIL:
      return enviarRelatorioDiario(env, agora);
    case CRON_LIMPEZA:
      return limpeza(env, agora);
    default:
      console.warn(`cron desconhecido ${cron} em ${agoraIso()}`);
  }
}
