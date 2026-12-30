// Histórico: filtros no aparelho e no servidor (que guarda mais que os 500 locais). Puro.
import type { Api } from "./api.ts";
import type { Movement } from "./fixtures.ts";
import type { Event } from "./inventory.ts";
import { selectMovements } from "./selectors.ts";
import { mapMovement, ownMovement, reasonIn } from "./sync.ts";

export const PAGE = 50;
export type Person = { id?: number; name: string; username?: string };
export type Filters = {
  type: string;
  reason: string;
  start: string;
  sku?: string;
  person?: Person;
};
export function filterMovements(rows: Movement[], f: Filters) {
  const out = selectMovements(rows, f.type, f.reason, f.start);
  const { sku, person } = f;
  if (!sku && !person) return out;
  return out.filter(
    (m) =>
      (!sku || m.sku === sku) &&
      (!person || m.by === person.name || m.by === person.username),
  );
}
export function historyQuery(f: Filters, produtoId?: number) {
  const code = Object.keys(reasonIn).find((k) => reasonIn[k] === f.reason);
  return {
    ...(f.type !== "Todos" && {
      tipo: f.type === "Entradas" ? "ENTRADA" : "SAIDA",
    }),
    // "Uso interno", "Brinde" e "Pedido confirmado" só existem como detalhe
    ...(f.reason !== "Todos" &&
      (code ? { motivo: code, detalhe: "" } : { detalhe: f.reason })),
    ...(f.start && { dataInicio: f.start }),
    ...(produtoId && { produtoId }),
    ...(f.person?.id && { usuarioId: f.person.id }),
  };
}
/** Linhas vindas do servidor nesta sessão, para a tela da movimentação abrir as que não estão no aparelho. */
export const seen = new Map<string, Movement>();
export async function historyPage(
  api: Api,
  f: Filters,
  produtoId: number | undefined,
  page: number,
) {
  // produto que ainda não subiu: o servidor não tem nada dele, e sem o número a consulta traria tudo
  if (f.sku && !produtoId) return { rows: [] as Movement[], last: true };
  const r = await api.get<{ content: any[]; last: boolean }>(
    "/api/estoque/movimentacoes/historico",
    { ...historyQuery(f, produtoId), page, size: PAGE },
  );
  const rows = filterMovements(r.content.map(mapMovement), f);
  for (const m of rows) seen.set(m.id!, m);
  return { rows, last: r.last };
}
export const unsent = (movements: Movement[], queue: Event[]) =>
  movements.filter((m) => queue.some((e) => ownMovement(m, e)));
export const people = async (api: Api): Promise<Person[]> =>
  (
    await api.get<{ id: number; username: string; fullName: string }[]>(
      "/api/usuarios/nomes",
    )
  ).map((u) => ({
    id: u.id,
    username: u.username,
    name: u.fullName || u.username,
  }));
