// Números do relatório de estoque.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { stockReport } = require("../data/report.ts");
const { day } = require("../data/fixtures.ts");

const lot = (qty, days, cost) => ({
  code: "L" + qty + days,
  qty,
  expiry: day(days),
  cost,
});
const product = (sku, price, cost, lots, extra) => ({
  sku,
  price,
  cost,
  lots,
  ...extra,
});

test("vencido não conta como vendável e produto sem custo fica fora do custo e do lucro", () => {
  const r = stockReport([
    // lote sem custo próprio usa o do produto
    product("A", 10.1, 4, [
      lot(3, 100, 3.33),
      lot(1, 90, 0),
      lot(5, -1, 3),
      lot(0, 50, 3),
    ]),
    product("B", 20, 0, [lot(2, 30, 0)], { costUnknown: true }),
    product("C", 0, 5, [lot(4, 30, 5)]),
    product("D", 9, 1, [lot(7, 30, 1)], { archived: true }),
  ]);
  assert.deepEqual(r, {
    cost: 33.99, // 3 × 3,33 + 1 × 4 + 4 × 5
    sale: 80.4, // 4 × 10,10 + 2 × 20
    profit: 26.41, // só o produto A tem custo e preço
    activeLots: 4,
    expiredLots: 1,
    withoutCost: 1,
    withoutPrice: 1,
    provisionalPrice: 0,
  });
});
test("estoque vazio zera tudo", () => {
  assert.equal(stockReport([]).sale, 0);
  assert.equal(
    stockReport([product("A", 5, 1, [], { placeholderPrice: true })])
      .provisionalPrice,
    0,
  );
});
