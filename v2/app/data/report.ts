// Valores do estoque que ainda pode ser vendido (lotes vencidos ficam de fora). Puro.
import type { Product } from "./fixtures.ts";
import { expired } from "./inventory.ts";

export function stockReport(products: Product[]) {
  let cost = 0,
    sale = 0,
    profit = 0,
    activeLots = 0,
    expiredLots = 0;
  const withoutCost = new Set<string>(),
    withoutPrice = new Set<string>(),
    provisional = new Set<string>();
  for (const p of products) {
    if (p.archived) continue;
    for (const l of p.lots) {
      if (l.qty <= 0) continue;
      if (expired(l)) {
        expiredLots++;
        continue;
      }
      activeLots++;
      // em centavos, para a soma não acumular erro
      const c = Math.round((l.cost || p.cost) * 100),
        v = Math.round(p.price * 100);
      cost += c * l.qty;
      sale += v * l.qty;
      if (c && v) profit += (v - c) * l.qty;
      if (!c) withoutCost.add(p.sku);
      if (!v) withoutPrice.add(p.sku);
      else if (p.placeholderPrice) provisional.add(p.sku);
    }
  }
  return {
    cost: cost / 100,
    sale: sale / 100,
    profit: profit / 100,
    activeLots,
    expiredLots,
    withoutCost: withoutCost.size,
    withoutPrice: withoutPrice.size,
    provisionalPrice: provisional.size,
  };
}
