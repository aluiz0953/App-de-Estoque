// Preferência de tema guardada no aparelho (nativo: SQLite local; web: preference.web.ts).
import { openDatabaseSync } from "expo-sqlite";
const db = openDatabaseSync("preferencias.db");
db.execSync("CREATE TABLE IF NOT EXISTS pref (k TEXT PRIMARY KEY, v TEXT)");
export const readPref = (k: string) =>
  db.getFirstSync<{ v: string }>("SELECT v FROM pref WHERE k=?", k)?.v ?? null;
export const writePref = (k: string, v: string) =>
  db.runSync("INSERT OR REPLACE INTO pref (k,v) VALUES (?,?)", k, v);
