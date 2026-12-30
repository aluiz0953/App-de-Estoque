const TZ = "America/Sao_Paulo";
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export const agoraIso = () => new Date().toISOString();

/** Dia civil (AAAA-MM-DD) em America/Sao_Paulo. */
export function hojeSP(agora: Date = new Date()): string {
  return fmt.format(agora);
}
export function somaDias(data: string, dias: number): string {
  const d = new Date(data + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
/** Início do dia civil de São Paulo, em ISO UTC (UTC-3 fixo desde 2019). */
export const inicioDiaUtc = (data: string) => `${data}T03:00:00.000Z`;
export const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(ate + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / 86400000);
