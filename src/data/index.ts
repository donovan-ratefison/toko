import { isTauri } from "@tauri-apps/api/core";
import type { Repositories } from "./repositories";

export async function createRepositories(): Promise<Repositories> {
  if (isTauri()) {
    const { createSqliteRepositories } = await import("./sqlite/repositories");
    return createSqliteRepositories();
  }
  const { createMemoryRepositories } = await import("./memory/repositories");
  return createMemoryRepositories();
}
export type { Repositories } from "./repositories";
