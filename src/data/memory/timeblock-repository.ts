// Palette entries and day partitions of the time blocks (change day-blocks). The day rows
// of one day are replaced wholesale, so the memory adapter keeps one array per day.
import { newId } from "@/domain/ids";
import { NotFoundError } from "@/domain/errors";
import type { TimeblockRepository } from "@/data/repositories";
import type { DayBlock, TimeblockType } from "@/domain/types";
import type { MemoryStore } from "./memory-store";

export function createTimeblockRepository(store: MemoryStore): TimeblockRepository {
  async function listTypes(): Promise<TimeblockType[]> {
    return [...store.timeblockTypes.values()].sort((a, b) => a.sortIndex - b.sortIndex);
  }

  async function ensureTypes(types: TimeblockType[]): Promise<void> {
    for (const type of types) {
      if (!store.timeblockTypes.has(type.id)) store.timeblockTypes.set(type.id, { ...type });
    }
  }

  async function addType(label: string, color: string): Promise<TimeblockType> {
    const sortIndex = store.timeblockTypes.size === 0 ? 0 : Math.max(...[...store.timeblockTypes.values()].map((t) => t.sortIndex)) + 1;
    const type: TimeblockType = { id: newId(), label, color, sortIndex };
    store.timeblockTypes.set(type.id, type);
    return { ...type };
  }

  async function updateType(id: string, patch: { label?: string; color?: string }): Promise<TimeblockType> {
    const type = store.timeblockTypes.get(id);
    if (type === undefined) throw new NotFoundError("timeblock type", id);
    if (patch.label !== undefined) type.label = patch.label;
    if (patch.color !== undefined) type.color = patch.color;
    return { ...type };
  }

  async function removeType(id: string): Promise<void> {
    store.timeblockTypes.delete(id);
  }

  async function countBlocksOfType(id: string): Promise<number> {
    let count = 0;
    for (const blocks of store.dayBlocks.values()) {
      count += blocks.filter((block) => block.typeId === id).length;
    }
    return count;
  }

  async function listBlocks(day: string): Promise<DayBlock[]> {
    return (store.dayBlocks.get(day) ?? []).map((block) => ({ ...block }));
  }

  async function setBlocks(day: string, blocks: DayBlock[]): Promise<void> {
    if (blocks.length === 0) {
      store.dayBlocks.delete(day);
      return;
    }
    store.dayBlocks.set(day, blocks.map((block) => ({ ...block })));
  }

  async function latestDayWithBlocks(beforeDay: string): Promise<string | null> {
    let latest: string | null = null;
    for (const day of store.dayBlocks.keys()) {
      if (day < beforeDay && day > (latest ?? "")) latest = day;
    }
    return latest;
  }

  return { listTypes, ensureTypes, addType, updateType, removeType, countBlocksOfType, listBlocks, setBlocks, latestDayWithBlocks };
}
