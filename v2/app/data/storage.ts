import { movements, orders, type Product } from "./fixtures.ts";
import { movementId, type Store } from "./inventory.ts";
import { revistas, type Revista } from "./revistas.ts";
export type Data = Store & { catalogs: Revista[] };
export const tables = [
  "products",
  "orders",
  "movements",
  "queue",
  "catalogs",
] as const;
export type Table = (typeof tables)[number];
export type RecordRow = {
  id: string;
  pos: number;
  sku: string | null;
  at: number | null;
  body: string;
};
export type Batch = Partial<Record<Table, RecordRow[]>>;
export interface Database {
  read(): Promise<Data | undefined>;
  write(
    batch: Batch,
    clearQueue?: boolean,
    deleted?: number[],
    initialize?: boolean,
    // Tabelas esvaziadas antes de gravar o lote (sincronização: lista completa vinda do servidor).
    reset?: Table[],
  ): Promise<void>;
}
export function migrate(
  saved: string | null,
  catalogs: string | null,
  products: Product[],
): Data {
  const data: Store = saved
    ? JSON.parse(saved)
    : { products, movements, orders, queue: [] };
  if (saved) {
    data.orders = data.orders.map(
      (o: Store["orders"][number] & { sku?: string; qty?: number }) =>
        o.items
          ? o
          : {
              ...o,
              items: [
                {
                  sku: o.sku!,
                  qty: o.qty!,
                  price: data.products.find((p) => p.sku === o.sku)!.price,
                },
              ],
            },
    );
    // Existing phase 1 installations retain their balances and pending orders.
    const originals = movements.length
      ? data.movements.slice(-movements.length)
      : [];
    originals.forEach((m, i) => {
      const sample = movements[i];
      if (
        m.sku === sample.sku &&
        m.reason === sample.reason &&
        m.lots[0] === sample.lots[0]
      ) {
        m.id = sample.id;
        m.orderId = sample.orderId;
      }
    });
    data.orders.push(
      ...orders.filter(
        (o) => !data.orders.some((existing) => existing.id === o.id),
      ),
    );
  }
  return { ...data, catalogs: catalogs ? JSON.parse(catalogs) : revistas };
}
function row(
  id: string | number,
  pos: number,
  value: object,
  sku: string | null = null,
  at: number | null = null,
) {
  return { id: String(id), pos, sku, at, body: JSON.stringify(value) };
}
// A fila só cresce ao lançar; ao sincronizar ela encolhe ou ganha marcas de atenção: aí é regravada inteira.
export const queueRewritten = (next: Store, old?: Store) =>
  !!old &&
  (next.queue.length < old.queue.length ||
    next.queue.some((e, i) => i < old.queue.length && e !== old.queue[i]));
// Movements and new orders are prepended. Negative positions preserve the order of a multi-line receipt.
// `reset`: tabelas gravadas por inteiro (use junto com write(..., reset)).
export function delta(next: Store, old?: Store, reset: Table[] = []): Batch {
  const batch: Batch = {};
  if (old?.products !== next.products) {
    const changed: RecordRow[] = [];
    next.products.forEach((p, i) => {
      if (old?.products[i] !== p) changed.push(row(p.sku, i, p, p.sku));
    });
    if (changed.length) batch.products = changed;
  }
  if (reset.includes("orders"))
    batch.orders = next.orders.map((o, i) => row(o.id, i - next.orders.length, o));
  else if (old?.orders !== next.orders) {
    const offset = next.orders.length - (old?.orders.length ?? 0);
    batch.orders = next.orders.flatMap((o, i) =>
      old?.orders[i - offset] === o
        ? []
        : [row(o.id, i - next.orders.length, o)],
    );
  }
  const count = next.movements.length - (old?.movements.length ?? 0);
  if (reset.includes("movements"))
    batch.movements = next.movements.map((m, i) =>
      row(movementId(m), i - next.movements.length, m, m.sku, m.at),
    );
  else if (count)
    batch.movements = next.movements
      .slice(0, count)
      .map((m, i) =>
        row(movementId(m), i - next.movements.length, m, m.sku, m.at),
      );
  const start = queueRewritten(next, old) ? 0 : (old?.queue.length ?? 0);
  if (next.queue.length > start)
    batch.queue = next.queue
      .slice(start)
      .map((e, i) => row(start + i, start + i, e, e.sku, e.at));
  return batch;
}
export function catalogDelta(next: Revista[], old: Revista[] = []) {
  const byId = new Map(old.map((r) => [r.id, r]));
  return {
    catalogs: next.flatMap((r, i) =>
      byId.get(r.id) === r ? [] : [row(r.id, r.id > 10000 ? -r.id : r.id, r)],
    ),
  };
}
export async function hydrate(db: Database, seed: () => Promise<Data>) {
  const saved = await db.read();
  const data = saved ?? (await seed());
  // Only replace the old demo set. Keep local uploads and subsequent deletions.
  const legacy = data.catalogs.filter(
    (r) =>
      !r.remota &&
      r.id >= 1 && r.id <= 4 && r.totalPaginas === [0, 48, 32, 24, 56][r.id],
  );
  if (legacy.length) {
    const kept = data.catalogs.filter((r) => !legacy.includes(r));
    data.catalogs = [
      ...kept,
      ...revistas.filter((r) => !kept.some((k) => k.id === r.id)),
    ];
    if (saved)
      await db.write(
        catalogDelta(data.catalogs, kept),
        false,
        legacy.map((r) => r.id),
      );
  }
  if (saved) return data;
  await db.write(
    { ...delta(data), ...catalogDelta(data.catalogs) },
    false,
    [],
    true,
  );
  return data;
}
// Troca de conta: apaga tudo e volta ao catálogo de semente (o estoque real vem do servidor depois).
export async function reseed(db: Database, data: Data) {
  await db.write(
    { ...delta(data), ...catalogDelta(data.catalogs) },
    true,
    [],
    false,
    [...tables],
  );
}
