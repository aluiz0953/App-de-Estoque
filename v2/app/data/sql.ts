import { tables, type Database, type Data, type RecordRow } from "./storage.ts";
type Driver = {
  execAsync(sql: string): Promise<unknown>;
  runAsync(
    sql: string,
    ...params: (string | number | null)[]
  ): Promise<unknown>;
  getAllAsync<T>(sql: string): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
};
export async function sqlite(db: Driver): Promise<Database> {
  await db.execAsync(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS meta (ready INTEGER PRIMARY KEY);
${tables
  .map(
    (
      t,
    ) => `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY,pos INTEGER,sku TEXT,at INTEGER,body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ${t}_position ON ${t}(pos);`,
  )
  .join("\n")}
CREATE INDEX IF NOT EXISTS movement_sku_date ON movements(sku,at);
CREATE INDEX IF NOT EXISTS movement_date ON movements(at);
CREATE INDEX IF NOT EXISTS queue_date ON queue(at);`);
  let pending = Promise.resolve();
  return {
    async read() {
      if (!(await db.getAllAsync("SELECT ready FROM meta")).length) return;
      const result = {} as Data;
      for (const t of tables) {
        // Bound transient native/JS copies, even after years of transactions.
        const items = [];
        let cursor = Number.MIN_SAFE_INTEGER;
        for (;;) {
          const rows = await db.getAllAsync<Pick<RecordRow, "pos" | "body">>(
            "SELECT pos,body FROM " +
              t +
              " WHERE pos > " +
              cursor +
              " ORDER BY pos LIMIT 512",
          );
          for (const row of rows) items.push(JSON.parse(row.body));
          if (rows.length < 512) break;
          cursor = rows[rows.length - 1].pos;
        }
        result[t] = items;
      }
      return result;
    },
    write(batch, clearQueue, deleted, initialize, reset) {
      const task = pending.then(() =>
        db.withTransactionAsync(async () => {
          if (initialize) await db.runAsync("INSERT INTO meta VALUES (1)");
          for (const t of reset ?? []) await db.runAsync("DELETE FROM " + t);
          if (clearQueue) await db.runAsync("DELETE FROM queue");
          for (const id of deleted ?? [])
            await db.runAsync("DELETE FROM catalogs WHERE id=?", String(id));
          for (const t of tables) {
            const rows = batch[t] ?? [];
            for (let i = 0; i < rows.length; i += 120) {
              const part = rows.slice(i, i + 120);
              await db.runAsync(
                "INSERT OR REPLACE INTO " +
                  t +
                  " VALUES " +
                  part.map(() => "(?,?,?,?,?)").join(","),
                ...part.flatMap((r) => [r.id, r.pos, r.sku, r.at, r.body]),
              );
            }
          }
        }),
      );
      pending = task.catch(() => {});
      return task;
    },
  };
}
