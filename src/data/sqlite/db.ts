import Database from "@tauri-apps/plugin-sql";

export const DB_URL = "sqlite:toko.db";

/** Minimal database port implemented by the Tauri plugin and by the test shim. */
export interface SqlDatabase {
  select<T>(query: string, bindValues?: unknown[]): Promise<T>;
  execute(query: string, bindValues?: unknown[]): Promise<{ rowsAffected: number }>;
}

export function openDatabase(): Promise<SqlDatabase> {
  return Database.load(DB_URL);
}
