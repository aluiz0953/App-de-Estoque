import { day, type Product, type Movement } from "./fixtures.ts";
import { normalize, searchKey } from "./inventory.ts";
const summaries = new WeakMap<Product, ReturnType<typeof summarize>>();
function summarize(p: Product, today: string, limit: string) {
  let expiry = "z";
  let balance = 0,
    expired = 0,
    soon = 0;
  for (const lot of p.lots) {
    if (lot.qty <= 0) continue;
    if (lot.expiry < expiry) expiry = lot.expiry;
    if (lot.expiry <= today) expired++;
    else {
      balance += lot.qty;
      if (lot.expiry <= limit) soon++;
    }
  }
  const low = p.min > 0 && balance <= p.min; // sem mínimo definido, não é "baixo"
  return {
    today,
    expiry,
    expired,
    soon,
    balance,
    rank: expired ? 0 : soon ? 1 : low ? 2 : 3,
    flags: [true, !!expired, !!soon, low, !balance, balance > 0],
  };
}
export function stockSummary(p: Product, today: string, limit?: string) {
  let v = summaries.get(p);
  if (v?.today !== today) {
    v = summarize(p, today, limit ?? day(30, new Date(today + "T12:00:00")));
    summaries.set(p, v);
  }
  return v;
}
export function selectAlerts(products: Product[], today: string) {
  const limit = day(30, new Date(today + "T12:00:00"));
  let expired = 0,
    soon = 0,
    low = 0,
    active = 0;
  for (const p of products) {
    if (p.archived) continue;
    active++;
    const summary = stockSummary(p, today, limit);
    expired += summary.expired;
    soon += summary.soon;
    if (p.min > 0 && summary.balance <= p.min) low++;
  }
  return { expired, soon, low, active };
}
const byName = new Intl.Collator("pt-BR");
export function selectProducts(
  products: Product[],
  query: string,
  brand: string | undefined,
  filter: number,
  sort: number,
  today: string,
) {
  const limit = day(30, new Date(today + "T12:00:00")),
    q = normalize(query);
  const summary = (p: Product) => stockSummary(p, today, limit);
  return products
    .filter(
      (p) =>
        !p.archived &&
        (!brand || p.brand === brand) &&
        summary(p).flags[filter] &&
        (!q || searchKey(p).includes(q)),
    )
    .sort((a, b) => {
      const x = summary(a),
        y = summary(b);
      switch (sort) {
        case 1:
          return byName.compare(a.name, b.name);
        case 2:
          return x.balance - y.balance;
        case 3:
          return y.balance - x.balance;
        case 4:
          return x.expiry.localeCompare(y.expiry);
        default:
          return x.rank - y.rank;
      }
    });
}
export function selectMovements(
  rows: Movement[],
  type: string,
  reason: string,
  start: string,
) {
  if (type === "Todos" && reason === "Todos" && !start) return rows;
  const min = start ? new Date(start + "T00:00:00").getTime() : -Infinity;
  return rows.filter(
    (m) =>
      (type === "Todos" || (m.qty > 0 ? "Entradas" : "Saídas") === type) &&
      (reason === "Todos" || m.reason === reason) &&
      m.at >= min,
  );
}
