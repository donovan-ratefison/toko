import type { RunRepository } from "@/data/repositories";
import type { AIRun } from "@/domain/types";
import { clone, type MemoryStore } from "./memory-store";

export function createRunRepository(store: MemoryStore): RunRepository {
  async function log(run: AIRun): Promise<void> {
    store.runs.set(run.id, clone(run));
  }

  async function count(): Promise<number> {
    return store.runs.size;
  }

  async function list(): Promise<AIRun[]> {
    return [...store.runs.values()]
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
      .map(clone);
  }

  return { log, count, list };
}
