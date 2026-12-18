import type { Bindings } from "../tipos";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const GRUPOS: [string, string][] = [
  ["ESTOQUE_CRITICO", "Estoque Crítico"],
  ["VENCIMENTO_PROXIMO", "Próximos do Vencimento (próximos 30 dias)"],
  ["VENCIDO", "Produtos Vencidos"],
];

interface Notif {
  id: number;
  tipo: string;
  titulo: string;
  mensagem: string | null;
}

export function montarHtml(nome: string, itens: Notif[]): string {
  const blocos = GRUPOS.map(([tipo, rotulo]) => {
    const l = itens.filter((n) => n.tipo === tipo);
    if (!l.length) return "";
    return `<h3 style="color:#239e4b">${esc(rotulo)}</h3>${l
      .map((n) => `<p><strong>${esc(n.titulo)}</strong><br>${esc(n.mensagem ?? "")}</p>`)
      .join("")}`;
  }).join("");
  return `<div style="font-family:sans-serif"><h2 style="color:#dd6383">Relatório Diário de Estoque</h2><p>Olá, ${esc(nome)}.</p>${blocos}</div>`;
}

/**
 * Cron 07:30 BRT. Sem EMAIL_API_KEY o envio fica desligado (decisão D-6): nada é alterado.
 * Marca ENVIADO se ao menos um destinatário recebeu; FALHOU o que passou de 3 dias sem envio.
 */
export async function enviarRelatorioDiario(env: Bindings, agora = new Date()) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_REMETENTE) return { enviado: false, motivo: "email desligado" };
  const db = env.DB;
  const limite = new Date(agora.getTime() - 3 * 86400_000).toISOString();
  await db
    .prepare("UPDATE notificacoes SET status = 'FALHOU' WHERE status = 'PROCESSADO' AND data_processamento < ?")
    .bind(limite)
    .run();
  const { results: itens } = await db
    .prepare("SELECT id, tipo, titulo, mensagem FROM notificacoes WHERE status = 'PROCESSADO' AND data_processamento >= ? ORDER BY id")
    .bind(limite)
    .all<Notif>();
  if (!itens.length) return { enviado: false, motivo: "sem notificações" };
  const { results: dest } = await db
    .prepare("SELECT email, full_name FROM usuarios WHERE is_active = 1 AND role IN ('ADMIN','MANAGER','AUDITOR')")
    .all<{ email: string; full_name: string }>();

  let recebidos = 0;
  for (const d of dest) {
    try {
      const r = await fetch(env.EMAIL_API_URL ?? "https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.EMAIL_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env.EMAIL_REMETENTE,
          to: [d.email],
          subject: "Relatório Diário de Estoque - Perfumaria",
          html: montarHtml(d.full_name, itens),
        }),
      });
      if (r.ok) recebidos++;
    } catch {
      /* segue para o próximo destinatário */
    }
  }
  if (recebidos > 0) {
    await db
      .prepare("UPDATE notificacoes SET status = 'ENVIADO', data_envio = ? WHERE status = 'PROCESSADO' AND data_processamento >= ? AND id <= ?")
      .bind(agora.toISOString(), limite, itens[itens.length - 1].id)
      .run();
  }
  return { enviado: recebidos > 0, destinatarios: recebidos };
}
