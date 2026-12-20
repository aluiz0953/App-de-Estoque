import { tables, type Data, type Database, type RecordRow } from "./storage";
// IndexedDB works on the single-file Expo host without cross-origin isolation or SQLite WASM.
export async function open(name: string): Promise<Database> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("meta");
      for (const t of tables) {
        const store = db.createObjectStore(t, { keyPath: "id" });
        store.createIndex("pos", "pos");
        if (t === "movements") {
          store.createIndex("sku", "sku");
          store.createIndex("at", "at");
        }
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  return {
    read() {
      return new Promise((resolve, reject) => {
        const tx = db.transaction([...tables, "meta"]);
        const ready = tx.objectStore("meta").get(1);
        const data = {} as Data;
        for (const t of tables) {
          const index = tx.objectStore(t).index("pos");
          data[t] = [];
          const items = data[t];
          // Schedule each next batch in the same transaction to keep a single snapshot.
          function readBatch(range?: IDBKeyRange) {
            const request = index.getAll(range, 512);
            request.onsuccess = () => {
              try {
                const rows: RecordRow[] = request.result;
                for (const row of rows) items.push(JSON.parse(row.body));
                if (rows.length === 512)
                  readBatch(IDBKeyRange.lowerBound(rows[511].pos, true));
              } catch {
                tx.abort();
              }
            };
          }
          readBatch();
        }
        tx.oncomplete = () => resolve(ready.result ? data : undefined);
        tx.onabort = () => reject(tx.error);
      });
    },
    write(batch, clearQueue, deleted, initialize, reset) {
      return new Promise<void>((resolve, reject) => {
        const names = Object.keys(batch);
        for (const t of reset ?? []) if (!names.includes(t)) names.push(t);
        if (initialize) names.push("meta");
        if (clearQueue) names.push("queue");
        if (deleted?.length) names.push("catalogs");
        if (!names.length) return resolve();
        const tx = db.transaction(names, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        try {
          if (initialize) tx.objectStore("meta").add(true, 1);
          if (clearQueue) tx.objectStore("queue").clear();
          for (const t of reset ?? []) tx.objectStore(t).clear();
          for (const id of deleted ?? [])
            tx.objectStore("catalogs").delete(String(id));
          for (const t of tables) {
            const rows = batch[t] ?? [];
            if (!rows.length) continue;
            const store = tx.objectStore(t);
            function putBatch(start: number) {
              const end = Math.min(start + 256, rows.length);
              for (let i = start; i < end; i++) {
                const req = store.put(rows[i]);
                if (i === end - 1 && end < rows.length)
                  req.onsuccess = () => putBatch(end);
              }
            }
            putBatch(0);
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    },
  };
}
