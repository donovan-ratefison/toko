// Threads by board (pure): one section per board, "No board" last.
import type { ThreadSummary } from "@/domain/mobile";

export interface ThreadSection {
  boardId: string | null;
  boardName: string;
  /** Newest first. */
  threads: ThreadSummary[];
}

const timeOf = (thread: ThreadSummary): number => Date.parse(thread.updatedAt) || 0;

/** Sections in the order of their newest thread, threads newest first. The threads without a board go last. */
export function threadSections(threads: ThreadSummary[]): ThreadSection[] {
  const sections = new Map<string | null, ThreadSection>();
  for (const thread of [...threads].sort((a, b) => timeOf(b) - timeOf(a))) {
    const section = sections.get(thread.boardId) ?? {
      boardId: thread.boardId,
      boardName: thread.boardId === null ? "No board" : (thread.boardName ?? "Board"),
      threads: [],
    };
    section.threads.push(thread);
    sections.set(thread.boardId, section);
  }
  // The Map keeps the order of the first (newest) thread of each section. The sort is stable.
  return [...sections.values()].sort((a, b) => Number(a.boardId === null) - Number(b.boardId === null));
}
