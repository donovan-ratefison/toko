import type { AppSettingRepository } from "@/data/repositories";
import type { SqlDatabase } from "./db";

export function createAppSettingRepository(db: SqlDatabase): AppSettingRepository {
  async function get(key: string): Promise<string | null> {
    const rows = await db.select<{ value: string }[]>("SELECT value FROM app_setting WHERE key = $1", [key]);
    return rows.length === 0 ? null : rows[0].value;
  }

  async function set(key: string, value: string): Promise<void> {
    await db.execute(
      "INSERT INTO app_setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2",
      [key, value],
    );
  }

  async function remove(key: string): Promise<void> {
    await db.execute("DELETE FROM app_setting WHERE key = $1", [key]);
  }

  async function keys(): Promise<string[]> {
    const rows = await db.select<{ key: string }[]>("SELECT key FROM app_setting ORDER BY key");
    return rows.map((row) => row.key);
  }

  return { get, set, delete: remove, keys };
}
