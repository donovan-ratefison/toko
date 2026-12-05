// Threads by board: sections in the order of their newest thread, "No board" last, threads newest first.
import { describe, expect, it } from "vitest";
import type { ThreadSummary } from "@/domain/mobile";
import { threadSections } from "./sections";

const thread = (id: string, updatedAt: string, boardId: string | null): ThreadSummary => ({
  rootCardId: id,
  leafCardId: id,
  title: id,
  lastText: "",
  lastRole: "You",
  agentLabel: null,
  status: null,
  updatedAt,
  messageCount: 1,
  boardId,
  boardName: boardId === null ? null : `Board ${boardId}`,
  agentStatus: null,
  archived: false,
});

describe("threadSections", () => {
  it("groups by board, sections by their newest thread, threads newest first, No board last", () => {
    const sections = threadSections([
      thread("a1", "2026-10-27T08:00:00Z", "a"),
      thread("n1", "2026-10-27T12:00:00Z", null),
      thread("b1", "2026-10-27T09:00:00Z", "b"),
      thread("a2", "2026-10-27T10:00:00Z", "a"),
      thread("b2", "2026-10-26T09:00:00Z", "b"),
    ]);
    expect(sections.map((section) => section.boardName)).toEqual(["Board a", "Board b", "No board"]);
    expect(sections.map((section) => section.threads.map((item) => item.rootCardId))).toEqual([["a2", "a1"], ["b1", "b2"], ["n1"]]);
  });
});
