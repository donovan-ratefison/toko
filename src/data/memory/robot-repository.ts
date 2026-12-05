import { ValidationError } from "@/domain/errors";
import type { RobotRepository } from "@/data/repositories";
import type { Robot } from "@/domain/types";
import { clone, requireCard, type MemoryStore } from "./memory-store";

export function createRobotRepository(store: MemoryStore): RobotRepository {
  async function all(): Promise<Robot[]> {
    return [...store.robots.values()]
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function get(cardId: string): Promise<Robot | null> {
    const robot = store.robots.get(cardId);
    return robot === undefined ? null : clone(robot);
  }

  async function upsert(robot: Robot): Promise<void> {
    requireCard(store, robot.cardId);
    store.robots.set(robot.cardId, clone(robot));
  }

  async function remove(cardId: string): Promise<void> {
    if (!store.robots.delete(cardId)) throw new ValidationError(`robot not found: ${cardId}`);
  }

  return { all, get, upsert, delete: remove };
}
