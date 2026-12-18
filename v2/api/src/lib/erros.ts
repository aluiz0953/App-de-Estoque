export class Erro extends Error {
  constructor(
    public status: number,
    public codigo: string,
    mensagem: string,
    public detalhes?: unknown,
    public cabecalhos?: Record<string, string>,
  ) {
    super(mensagem);
  }
}

export const naoEncontrado = (m = "Não encontrado") => new Erro(404, "NAO_ENCONTRADO", m);
export const invalido = (m: string, detalhes?: unknown) => new Erro(400, "VALIDACAO", m, detalhes);
export const conflito = (codigo: string, m: string, detalhes?: unknown) => new Erro(409, codigo, m, detalhes);

// ---- validação manual (sem dependência) ----
export function inteiro(v: unknown, campo: string, min = -Infinity, max = Infinity): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max)
    throw invalido(`Campo inválido: ${campo}`);
  return n;
}
export function texto(v: unknown, campo: string, max: number, obrigatorio = true): string | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (obrigatorio) throw invalido(`Campo obrigatório: ${campo}`);
    return null;
  }
  if (typeof v !== "string") throw invalido(`Campo inválido: ${campo}`);
  const t = v.trim();
  if (t.length > max) throw invalido(`Campo muito longo: ${campo} (máx. ${max})`);
  return t;
}
export function dataIso(v: unknown, campo: string): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalido(`Data inválida: ${campo} (use AAAA-MM-DD)`);
  const d = new Date(v + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw invalido(`Data inválida: ${campo}`);
  return v;
}
export function oneOf<T extends string>(v: unknown, lista: readonly T[], campo: string): T {
  if (typeof v !== "string" || !lista.includes(v as T)) throw invalido(`Valor inválido: ${campo}`);
  return v as T;
}
export const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
