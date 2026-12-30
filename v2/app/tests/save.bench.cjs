const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { DatabaseSync } = require("node:sqlite");
const { change } = require("../data/inventory.ts"),
  { stress } = require("../data/stress.ts"),
  { products } = require("../data/seed.ts"),
  { sqlite } = require("../data/sql.ts"),
  { hydrate, delta } = require("../data/storage.ts");
async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tico-save-"));
  const file = new DatabaseSync(path.join(dir, "stock.db"));
  try {
    const db = await sqlite({
      execAsync: async (s) => file.exec(s),
      runAsync: async (s, ...args) => file.prepare(s).run(...args),
      getAllAsync: async (s) => file.prepare(s).all(),
      async withTransactionAsync(fn) {
        file.exec("BEGIN");
        try {
          await fn();
          file.exec("COMMIT");
        } catch (e) {
          file.exec("ROLLBACK");
          throw e;
        }
      },
    });
    const { catalogs, ...initial } = await hydrate(db, async () =>
      stress(products),
    );
    let state = initial;
    const sample = { json: [], sqlite: [] };
    for (let i = 0; i < 66; i++) {
      const event = {
        sku: products[0].sku,
        at: Date.now() + i,
        by: "Teste",
        action:
          i % 2
            ? { type: "retirar", qty: 1, reason: "Venda" }
            : {
                type: "entrada",
                lot: {
                  code: "TEST" + i,
                  cost: 10,
                  qty: 1,
                  expiry: "2099-01-01",
                },
              },
      };
      const start = performance.now();
      const json = JSON.stringify(change(state, event, "ADMIN"));
      fs.writeFileSync(path.join(dir, "legacy.json"), json, { flush: true });
      const middle = performance.now();
      const next = change(state, event, "ADMIN");
      await db.write(delta(next, state));
      const end = performance.now();
      if (i >= 6) {
        sample.json.push(middle - start);
        sample.sqlite.push(end - middle);
      }
      state = next;
    }
    for (const [name, times] of Object.entries(sample)) {
      times.sort((a, b) => a - b);
      console.log(name, {
        median: (times[29] + times[30]) / 2,
        p95: times[56],
        max: times.at(-1),
      });
    }
    console.log("movements", (await db.read()).movements.length);
  } finally {
    file.close();
    for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
    fs.rmdirSync(dir);
  }
}
run();
