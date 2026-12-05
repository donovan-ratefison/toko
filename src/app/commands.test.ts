import { describe, expect, it } from "vitest";
import { createCommandStack, type Command } from "./commands";

function makeCommand(log: string[], name: string): Command {
  return {
    label: name,
    run: async () => {
      log.push("run:" + name);
    },
    undo: async () => {
      log.push("undo:" + name);
    },
  };
}

describe("createCommandStack", () => {
  it("undo runs undo and enables redo", async () => {
    const log: string[] = [];
    const stack = createCommandStack();
    await stack.execute(makeCommand(log, "a"));
    await stack.undo();
    expect(log).toEqual(["run:a", "undo:a"]);
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(true);
  });

  it("redo runs the command a second time", async () => {
    const log: string[] = [];
    const stack = createCommandStack();
    await stack.execute(makeCommand(log, "a"));
    await stack.undo();
    await stack.redo();
    expect(log).toEqual(["run:a", "undo:a", "run:a"]);
    expect(stack.canUndo()).toBe(true);
    expect(stack.canRedo()).toBe(false);
  });

  it("a new execute clears the redo list", async () => {
    const log: string[] = [];
    const stack = createCommandStack();
    await stack.execute(makeCommand(log, "a"));
    await stack.undo();
    await stack.execute(makeCommand(log, "b"));
    expect(stack.canRedo()).toBe(false);
    await stack.redo();
    expect(log).toEqual(["run:a", "undo:a", "run:b"]);
  });

  it("drops the oldest command above the limit", async () => {
    const log: string[] = [];
    const stack = createCommandStack(2);
    await stack.execute(makeCommand(log, "a"));
    await stack.execute(makeCommand(log, "b"));
    await stack.execute(makeCommand(log, "c"));
    await stack.undo();
    await stack.undo();
    expect(log).toEqual(["run:a", "run:b", "run:c", "undo:c", "undo:b"]);
    expect(stack.canUndo()).toBe(false);
  });
});
