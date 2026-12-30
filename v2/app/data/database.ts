import { openDatabaseAsync } from "expo-sqlite";
import { sqlite } from "./sql";
export async function open(name: string) {
  return sqlite(await openDatabaseAsync(name + ".db"));
}
