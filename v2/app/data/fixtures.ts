export type Role = "ADMIN" | "MANAGER" | "OPERATOR" | "AUDITOR";
export const brands = ["Natura", "O Boticário", "Jequiti"] as const;
export type Lot = { code: string; expiry: string; qty: number; cost: number };
export type Product = {
  sku: string;
  name: string;
  brand: string;
  line: string;
  kind: string;
  cost: number;
  price: number;
  min: number;
  lots: Lot[];
  shape: number;
  archived?: boolean;
  sid?: number; // id no servidor (preenchido ao sincronizar)
  placeholderPrice?: boolean;
  costUnknown?: boolean;
};
export type Movement = {
  sku: string;
  qty: number;
  reason: string;
  at: number;
  by: string;
  lots: string[];
  allocations?: { code: string; qty: number }[];
  orderId?: number;
  id?: string;
};
export type Line = { sku: string; qty: number; price: number };
export type Receipt = { sku: string; lot: Lot };
export type Order = {
  id: number;
  customer: string;
  items: Line[];
  status: "Pendente" | "Confirmado" | "Enviado" | "Entregue" | "Cancelado";
  sid?: number; // id no servidor (o id local é o instante da criação)
  ref?: number; // id local antigo, depois que o do servidor o substitui
};
export function day(offset = 0, base = new Date()) {
  const d = new Date(base);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const movements: Movement[] = [];
export const accounts: Record<string, Role> = {
  ana: "ADMIN",
  gerente: "MANAGER",
  operador: "OPERATOR",
  auditor: "AUDITOR",
};

export const orders: Order[] = [];
// Exemplos só para as rotas de pré-visualização (/telas): nunca entram na sessão real.
export function examples(products: Product[]) {
  const [e1, e2 = e1, e3 = e2] = products;
  const exampleMovements: Movement[] = [
    [e1, 6, "Romaneio", 12, "EXEMPLO1"],
    [e2, -1, "Venda", 42, "EXEMPLO2"],
    [e3, -2, "Pedido confirmado", 85, "EXEMPLO3"],
  ].map(([p, qty, reason, minutes, code]) => ({
    id: String(code),
    sku: (p as Product).sku,
    qty: Number(qty),
    reason: String(reason),
    at: Date.now() - Number(minutes) * 60000,
    by: "Exemplo",
    lots: [String(code)],
  }));
  exampleMovements[2].orderId = 100;
  const exampleOrders: Order[] = [
    {
      id: 101,
      customer: "Exemplo · Marina Costa",
      status: "Pendente",
      items: [
        { sku: e1.sku, qty: 2, price: e1.price },
        { sku: e2.sku, qty: 1, price: e2.price },
      ],
    },
    {
      id: 100,
      customer: "Exemplo · Rita Lopes",
      status: "Confirmado",
      items: [{ sku: e3.sku, qty: 2, price: e3.price }],
    },
    {
      id: 99,
      customer: "Exemplo · Célia Dias",
      status: "Cancelado",
      items: [{ sku: e2.sku, qty: 1, price: e2.price }],
    },
  ];
  const sampleReceipt: Receipt[] = [e1, e2].map((p, i) => ({
    sku: p.sku,
    lot: {
      code: "EXEMPLO" + (i + 1),
      expiry: day(360 + i * 30),
      qty: 3 + i,
      cost: p.cost || 50, // lote de exemplo: o custo real da revendedora ainda é "a informar"
    },
  }));
  return { exampleMovements, exampleOrders, sampleReceipt };
}
