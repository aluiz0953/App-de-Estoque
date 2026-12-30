const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { sqlite } = require("../data/sql.ts");
const { migrate, hydrate, delta, catalogDelta } = require("../data/storage.ts");
const { products, movements, day } = require("./dados.cjs");
const {
  change,
  search,
  matches,
  available,
  ordered,
} = require("../data/inventory.ts");
const { selectProducts, selectMovements } = require("../data/selectors.ts");
const { stress } = require("../data/stress.ts");
function driver(db) {
  return {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
    getAllAsync: async (sql) => db.prepare(sql).all(),
    async withTransactionAsync(fn) {
      db.exec("BEGIN");
      try {
        await fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
const initial = async () => ({
  ...migrate(null, null, products),
  products,
  movements,
});
test("Troca as amostras uma vez e preserva cadastros e exclusões", async () => {
  const file = new DatabaseSync(":memory:");
  const db = await sqlite(driver(file));
  const local = { id: 20001, totalPaginas: 12 };
  await hydrate(db, async () => ({ ...(await initial()), catalogs: [local] }));
  await db.write(
    catalogDelta([
      { id: 2, totalPaginas: 32 },
      { id: 4, totalPaginas: 56 },
    ]),
  );
  const data = await hydrate(db, initial);
  assert.deepEqual(
    data.catalogs.map((r) => r.id),
    [20001, 1001, 1002],
  );
  await db.write({}, false, [1001]);
  assert.deepEqual(
    (await hydrate(db, initial)).catalogs.map((r) => r.id),
    [20001, 1002],
  );
  file.close();
});
test("Migração preserva saldo, pedidos antigos e IDs dos movimentos", () => {
  const sku = products[0].sku;
  const data = migrate(
    JSON.stringify({
      products,
      movements: movements.map(({ id, ...m }) => m),
      orders: [{ id: 789, sku, qty: 3 }],
      queue: [],
    }),
    "[]",
    products,
  );
  assert.deepEqual(data.products, products);
  assert.deepEqual(data.orders[0].items, [
    { sku, qty: 3, price: products[0].price },
  ]);
  assert.equal(data.movements.length, movements.length);
  assert.equal(data.movements[0].sku, movements[0].sku);
  assert.deepEqual(data.catalogs, []);
});
test("SQLite grava produto, movimento e fila em uma transação e reabre em ordem", async () => {
  const file = new DatabaseSync(":memory:"),
    db = await sqlite(driver(file));
  const data = await hydrate(db, initial);
  const next = change(
    data,
    {
      sku: products[0].sku,
      at: 501,
      by: "Ana",
      action: { type: "retirar", qty: 1, reason: "Venda" },
    },
    "ADMIN",
  );
  assert.equal(data.products[1], next.products[1]);
  const batch = delta(next, data);
  assert.deepEqual(
    Object.fromEntries(Object.entries(batch).map(([k, v]) => [k, v.length])),
    { products: 1, movements: 1, queue: 1 },
  );
  file.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON queue BEGIN SELECT RAISE(ABORT,'full'); END;",
  );
  await assert.rejects(db.write(batch));
  assert.deepEqual((await db.read()).products, data.products);
  file.exec("DROP TRIGGER fail");
  await db.write(batch);
  const restored = await hydrate(await sqlite(driver(file)), () => {
    throw Error("duplicate migration");
  });
  assert.deepEqual(
    restored,
    JSON.parse(JSON.stringify({ ...next, catalogs: data.catalogs })),
  );
  await db.write({}, true);
  assert.deepEqual((await db.read()).queue, []);
  const catalogs = data.catalogs.slice(1);
  await db.write(catalogDelta(catalogs, data.catalogs), false, [
    data.catalogs[0].id,
  ]);
  assert.deepEqual((await db.read()).catalogs, catalogs);
  file.close();
});
test("Seleção preserva filtros, ordenação, acentos e mudança de dia", () => {
  for (let i = 0; i < 6; i++) {
    const actual = selectProducts(products, "", undefined, i, 2, day());
    assert.deepEqual(
      actual,
      products
        .filter((p) => !p.archived && matches(p, i))
        .sort((a, b) => available(a) - available(b)),
    );
  }
  assert.deepEqual(
    selectProducts(products, "boticario", undefined, 0, 1, day()),
    products
      .filter((p) => search(p, "boticario"))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  );
  const p = products[0];
  assert.equal(
    selectProducts([p], "", undefined, 4, 0, ordered(p).at(-1).expiry).length,
    1,
  );
  assert.equal(selectProducts([p], "", undefined, 4, 0, day()).length, 0);
  assert.equal(selectMovements(movements, "Todos", "Todos", ""), movements);
  assert.deepEqual(
    selectMovements(movements, "Saídas", "Venda", day(-6)),
    movements.filter(
      (m) =>
        m.qty < 0 && m.reason === "Venda" && day(0, new Date(m.at)) >= day(-6),
    ),
  );
});
test("Carga isolada e chaves únicas", () => {
  const data = stress(require("../data/seed.ts").products);
  assert.deepEqual(
    [
      data.products.length,
      data.movements.length,
      data.orders.length,
      data.catalogs.length,
    ],
    [2000, 20000, 300, 10],
  );
  assert.equal(
    selectProducts(data.products, "", undefined, 0, 0, day()).length,
    2000,
  );
  assert.ok(data.products.every((p) => available(p) > 0));
  assert.ok(data.catalogs.every((r) => r.totalPaginas === 60));
  for (const rows of Object.values(delta(data)))
    assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test("SQLite preserves order across read batches", async () => {
  const file = new DatabaseSync(":memory:");
  try {
    const db = await sqlite(driver(file));
    const set = stress(require("../data/seed.ts").products);
    await hydrate(db, async () => set);
    const restored = await db.read();
    assert.deepEqual(
      restored.movements.map((m) => m.id),
      set.movements.map((m) => m.id),
    );
    assert.deepEqual(restored.products, set.products);
    assert.deepEqual(restored.orders, set.orders);
  } finally {
    file.close();
  }
});
test("Alerts count lots and products separately, excluding archives and depleted lots", () => {
  const { selectAlerts } = require("../data/selectors.ts");
  const p = {
    ...products[0],
    min: 1,
    lots: [-1, 0, 1, 30, 31].map((n, i) => ({
      expiry: day(n),
      qty: i === 4 ? 0 : 1,
    })),
  };
  assert.deepEqual(selectAlerts([p, { ...p, archived: true }], day()), {
    active: 1,
    expired: 2,
    soon: 2,
    low: 0,
  });
});
