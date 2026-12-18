import catalogo from "./catalogo-real.json" with { type: "json" };
import type { Product } from "./fixtures.ts";
type Real = {
  sku: string;
  name: string;
  brand: string;
  line: string;
  type: string | null;
  fragrance: string | null;
  cost: number;
  price: number;
  min: number;
  placeholderPrice: boolean;
  volume?: string | null;
  costUnknown?: boolean;
  archived?: boolean;
};
// Catálogo dos sites oficiais (2026-12-17); os 292 do app antigo ficam arquivados. Sem lotes: o estoque começa zerado.
export const products: Product[] = (catalogo.products as Real[]).map((r) => ({
  sku: r.sku,
  name: r.name,
  brand: r.brand as Product["brand"],
  line: r.line,
  kind: [r.type, r.volume ?? r.fragrance].filter(Boolean).join(" · ") || r.line,
  cost: r.cost,
  price: r.price,
  min: r.min,
  shape: [...r.sku].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 7, 0),
  lots: [],
  ...(r.placeholderPrice && { placeholderPrice: true }),
  ...(r.costUnknown && { costUnknown: true }),
  ...(r.archived && { archived: true }),
}));
