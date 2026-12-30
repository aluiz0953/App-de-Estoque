import { day, examples } from "./fixtures.ts";
import type { Product } from "./fixtures.ts";
import { revistas } from "./revistas.ts";
export function stress(products: Product[]) {
  const { exampleMovements: movements, exampleOrders: orders } =
    examples(products);
  const active = products.filter((p) => !p.archived);
  const expiry = day(365);
  const all = Array.from({ length: 2000 }, (_, i) => {
    const p = active[i % active.length];
    return {
      ...p,
      ...(i >= active.length && { sku: "CARGA" + i, name: p.name + " " + i }),
      lots: [{ code: "C" + i, expiry, qty: 20, cost: p.cost || 50 }],
    };
  });
  return {
    products: all,
    queue: [],
    movements: Array.from({ length: 20000 }, (_, i) => {
      const m = movements[i % movements.length];
      return i < movements.length
        ? m
        : {
            ...m,
            id: "M" + i,
            sku: all[i % all.length].sku,
            at: m.at - i * 60000,
            orderId: undefined,
          };
    }),
    orders: Array.from({ length: 300 }, (_, i) => {
      const o = orders[i % orders.length];
      return i < orders.length
        ? o
        : {
            ...o,
            id: 10000 + i,
            items: o.items.map((l, j) => ({ ...l, sku: all[i + j].sku })),
          };
    }),
    catalogs: Array.from({ length: 10 }, (_, i) => ({
      ...revistas[i % revistas.length],
      oficial: false,
      id: i + 1,
      totalPaginas: 60,
    })),
  };
}
