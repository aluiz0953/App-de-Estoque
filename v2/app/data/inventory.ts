import {
  day,
  type Product,
  type Order,
  type Movement,
  type Role,
  type Lot,
  type Receipt,
  type Line,
} from "./fixtures.ts";
export const ordered = (p: Product) =>
  p.lots
    .filter((l) => l.qty > 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
export const expired = (l: Lot) => l.expiry <= day();
export const soon = (l: Lot) => !expired(l) && l.expiry <= day(30);
export const active = (p: Product) => ordered(p).filter((l) => !expired(l));
export const available = (p: Product) =>
  active(p).reduce((q, l) => q + l.qty, 0);
export const filters = [
  "Todos",
  "Vencidos",
  "Vencem em até 30 dias",
  "Estoque baixo",
  "Sem estoque",
  "Disponíveis",
];
export function matches(p: Product, i: number) {
  switch (i) {
    case 0:
      return true;
    case 1:
      return ordered(p).some(expired);
    case 2:
      return ordered(p).some(soon);
    case 3:
      return p.min > 0 && available(p) <= p.min; // sem mínimo definido, não é "baixo"
    case 4:
      return available(p) === 0;
    case 5:
      return available(p) > 0;
    default:
      return false;
  }
}
export const money = (n: number) => "R$ " + n.toFixed(2).replace(".", ",");
export const NO_EXPIRY = "9999-12-31"; // o servidor aceita lote sem validade: não vence e sai por último
export const date = (d: string) =>
  d === NO_EXPIRY ? "data não informada" : d.split("-").reverse().join("/");
export const normalize = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
const keys = new WeakMap<Product, string>();
export function searchKey(p: Product) {
  let key = keys.get(p);
  if (key === undefined) {
    key = normalize([p.name, p.line, p.sku, p.brand, p.kind].join(" "));
    keys.set(p, key);
  }
  return key;
}
export const search = (p: Product, q: string) =>
  searchKey(p).includes(normalize(q));

export const reasons = [
  "Venda",
  "Avaria",
  "Vencido",
  "Uso interno",
  "Brinde",
  "Ajuste",
];
export const total = (items: Line[]) =>
  items.reduce((sum, i) => sum + Math.round(i.price * 100) * i.qty, 0) / 100;
export const candidates = (p: Product, reason: string) =>
  reason === "Vencido" ? ordered(p).filter(expired) : active(p);
export function plan(p: Product, qty: number, reason: string) {
  const lots = candidates(p, reason);
  const balance = lots.reduce((sum, l) => sum + l.qty, 0);
  if (!Number.isSafeInteger(qty) || qty < 1)
    throw Error("Informe uma quantidade inteira maior que zero.");
  if (qty > balance)
    throw Error(
      "Estoque insuficiente para " +
        p.name +
        ". Saldo " +
        (reason === "Vencido" ? "vencido" : "disponível") +
        " de " +
        balance +
        " un. Nenhuma baixa foi feita.",
    );
  let left = qty;
  return lots.flatMap((l) => {
    const take = Math.min(left, l.qty);
    left -= take;
    return take ? [{ code: l.code, qty: take }] : [];
  });
}
export type Action =
  | { type: "romaneio"; items: Receipt[] }
  | { type: "novo"; customer: string; items: Pick<Line, "sku" | "qty">[] }
  | { type: "entrada"; lot: Lot }
  | { type: "retirar"; qty: number; reason: string }
  | { type: "pedido"; qty: number; customer: string }
  | { type: "confirmar" | "cancelar"; id: number }
  // sem `min`: a pessoa não mexeu no estoque mínimo, e o envio não o sobrescreve no servidor
  | { type: "editar"; price: number; min?: number }
  | { type: "arquivar" };
// `attention`: o servidor recusou (ex.: estoque insuficiente). Fica na fila, sem perder dado, até alguém descartar.
export type Event = { action: Action; sku: string; at: number; by: string; attention?: string };
export type Store = {
  products: Product[];
  movements: Movement[];
  orders: Order[];
  queue: Event[];
};
export function change(store: Store, event: Event, role: Role) {
  const { action: a, sku, by, at } = event;
  if (
    role === "AUDITOR" ||
    (["editar", "arquivar"].includes(a.type) && role === "OPERATOR")
  )
    throw Error("Seu perfil não permite esta ação.");

  // All changes stay in private copies until the whole event succeeds.
  const products = store.products.slice();
  const touched = new Map<string, Product>();
  function product(code: string) {
    const existing = touched.get(code);
    if (existing) return existing;
    const index = products.findIndex((p) => p.sku === code && !p.archived);
    if (index < 0) throw Error("Produto indisponível.");
    const source = products[index];
    if (a.type === "novo" || a.type === "pedido") return source;
    const copy = { ...source, lots: source.lots.map((l) => ({ ...l })) };
    touched.set(code, copy);
    return (products[index] = copy);
  }
  let { orders } = store;
  const added: Movement[] = [];
  function withdraw(p: Product, qty: number, reason: string, orderId?: number) {
    const allocations = plan(p, qty, reason);
    for (const part of allocations)
      p.lots.find((l) => l.code === part.code)!.qty -= part.qty;
    added.push({
      sku: p.sku,
      qty: -qty,
      reason,
      by,
      at,
      lots: allocations.map((a) => a.code),
      allocations,
      orderId,
    });
  }
  switch (a.type) {
    case "retirar":
      if (!reasons.includes(a.reason))
        throw Error("Escolha o motivo da retirada.");
      withdraw(product(sku), a.qty, a.reason);
      break;
    case "romaneio":
    case "entrada": {
      const rows = a.type === "entrada" ? [{ sku, lot: a.lot }] : a.items;
      if (!rows.length) throw Error("Adicione um lote ao romaneio.");
      for (const { sku, lot: l } of rows) {
        const p = product(sku);
        if (
          !l.code.trim() ||
          !Number.isSafeInteger(l.qty) ||
          l.qty < 1 ||
          !(l.cost > 0 && Number.isFinite(l.cost))
        )
          throw Error("Confira o lote, a quantidade e o custo.");
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(l.expiry) ||
          day(0, new Date(l.expiry + "T12:00:00")) !== l.expiry ||
          expired(l)
        )
          throw Error("Informe uma data de validade futura.");
        if (p.lots.some((x) => x.code === l.code))
          throw Error("Este lote já está cadastrado.");
        p.lots.push({ ...l });
        added.push({
          sku,
          qty: l.qty,
          reason: "Romaneio",
          by,
          at,
          lots: [l.code],
        });
      }
      break;
    }

    case "novo":
    case "pedido": {
      const rows = a.type === "pedido" ? [{ sku, qty: a.qty }] : a.items;
      if (!a.customer.trim() || !rows.length)
        throw Error("Informe o cliente e adicione um produto.");
      const items = rows.map(({ sku, qty }) => {
        if (!Number.isSafeInteger(qty) || qty < 1)
          throw Error("Confira a quantidade.");
        return { sku, qty, price: product(sku).price };
      });
      orders = [
        { id: at, customer: a.customer.trim(), items, status: "Pendente" },
        ...orders,
      ];
      break;
    }
    case "confirmar":
    case "cancelar": {
      const o = orders.find((x) => x.id === a.id && x.status === "Pendente");
      if (!o) throw Error("Este pedido já foi encerrado.");
      if (a.type === "confirmar")
        for (const i of o.items)
          withdraw(product(i.sku), i.qty, "Pedido confirmado", o.id);
      orders = orders.map((x) =>
        x === o
          ? {
              ...x,
              status: a.type === "confirmar" ? "Confirmado" : "Cancelado",
            }
          : x,
      );
      break;
    }
    case "editar":
      if (
        !Number.isFinite(a.price) ||
        a.price <= 0 ||
        (a.min !== undefined && (!Number.isSafeInteger(a.min) || a.min < 0))
      )
        throw Error("Confira o preço e o estoque mínimo.");
      const p = product(sku);
      p.price = a.price;
      if (a.min !== undefined) p.min = a.min;
      break;
    case "arquivar": {
      const p = product(sku);
      if (
        ordered(p).length ||
        orders.some(
          (o) => o.items.some((i) => i.sku === sku) && o.status === "Pendente",
        )
      )
        throw Error("Há lotes ou pedidos pendentes para este produto.");
      p.archived = true;
    }
  }
  return {
    products: touched.size ? products : store.products,
    movements: added.length
      ? added.reverse().concat(store.movements)
      : store.movements,
    orders,
    queue: [...store.queue, event],
  };
}

export const movementId = (m: Movement) =>
  m.id ?? [m.at, m.sku, ...m.lots].join("-");
