import type { AppSettingRepository } from "@/data/repositories";
import type { MemoryStore } from "./memory-store";

export function createAppSettingRepository(store: MemoryStore): AppSettingRepository {
  async function get(key: string): Promise<string | null> {
    return store.appSettings.get(key) ?? null;
  }

  async function set(key: string, value: string): Promise<void> {
    store.appSettings.set(key, value);
  }

  async function remove(key: string): Promise<void> {
    store.appSettings.delete(key);
  }

  async function keys(): Promise<string[]> {
    return [...store.appSettings.keys()].sort();
  }

  return { get, set, delete: remove, keys };
}
