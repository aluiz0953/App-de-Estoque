// Produtos reais do catálogo + lotes de teste (o catálogo real começa sem estoque).
const real = require("../data/seed.ts");
const { day } = require("../data/fixtures.ts");
const lots = [
  [
    ["EX2418", 164, 8],
    ["EX2312", -6, 2],
    ["EX2405", 12, 3],
  ],
  [["MB401", 145, 2]],
  [
    ["KA170", 7, 4],
    ["KA228", 241, 5],
  ],
  [["LY220", 302, 6]],
];
// Custo e preço fixos de teste: no catálogo oficial o custo da revendedora ainda é "a informar" (0).
const money = [
  [148, 239.9],
  [105, 189.9],
  [91, 159.9],
  [188, 299.9],
];
const products = real.products.slice(0, 4).map((p, i) => ({
  ...p,
  cost: money[i][0],
  price: money[i][1],
  costUnknown: false,
  placeholderPrice: false,
  lots: lots[i].map(([code, days, qty]) => ({
    code,
    expiry: day(days),
    qty,
    cost: p.cost,
  })),
}));
const movements = [
  [0, 6, "Romaneio", 12, "Ana", "EX2418"],
  [1, -1, "Venda", 42, "Luiz", "MB401"],
  [2, -2, "Pedido confirmado", 85, "Ana", "KA170"],
  [3, 4, "Romaneio", 160, "Ana", "LY220"],
].map(([i, qty, reason, minutes, by, code]) => ({
  id: code,
  sku: products[i].sku,
  qty,
  reason,
  at: Date.now() - minutes * 60000,
  by,
  lots: [code],
}));
module.exports = {
  products,
  movements,
  day,
  sampleReceipt: products.slice(0, 2).map((p, i) => ({
    sku: p.sku,
    lot: { code: ["EX2608", "MB529"][i], expiry: day(360 + i * 30), qty: 3 + i, cost: p.cost },
  })),
};
