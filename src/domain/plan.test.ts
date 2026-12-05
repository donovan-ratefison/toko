import { describe, expect, it } from "vitest";
import type { BoardPlan } from "./plan";
import { isPlan, isPlanBot, parsePlanText, planDoesNothing, summarizePlan } from "./plan";

const VALID_PLAN: BoardPlan = {
  board: "Sprint 42",
  operations: [
    { op: "createFrame", title: "September" },
    { op: "createCard", title: "Topic one", body: "Summary.", frame: "September" },
    { op: "move", cardIds: ["c1", "c2"], frame: "September" },
    { op: "retitle", cardId: "c3", title: "New title" },
    { op: "rebody", cardId: "c3", body: "New body" },
    { op: "archive", cardIds: ["c4"] },
  ],
};

describe("isPlan", () => {
  it("accepts every operation kind, no board name, extra keys and a createCard without a frame", () => {
    expect(isPlan(VALID_PLAN)).toBe(true);
    expect(isPlan({ operations: [{ op: "createFrame", title: "F", note: "extra" }] })).toBe(true);
    expect(isPlan({ operations: [{ op: "createCard", title: "T", body: "B" }] })).toBe(true);
  });

  it("rejects wrong shapes", () => {
    expect(isPlan(null)).toBe(false);
    expect(isPlan({})).toBe(false);
    expect(isPlan({ operations: "no" })).toBe(false);
    expect(isPlan({ board: "", operations: [] })).toBe(false);
    expect(isPlan({ operations: [{ op: "destroy" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "createFrame" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "createFrame", title: "  " }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "createCard", title: "T" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "createCard", title: "T", body: "B", frame: "" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "move", cardIds: [], frame: "F" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "move", cardIds: ["c1"] }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "retitle", cardId: "c1" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "rebody", cardId: "c1" }] })).toBe(false);
    expect(isPlan({ operations: [{ op: "archive", cardIds: ["ok", 42] }] })).toBe(false);
  });
});

describe("parsePlanText", () => {
  it("reads a direct, a fenced and an embedded JSON answer", () => {
    expect(parsePlanText(JSON.stringify(VALID_PLAN))).toEqual(VALID_PLAN);
    expect(parsePlanText("Here is the plan:\n```json\n" + JSON.stringify(VALID_PLAN) + "\n```\nDone.")).toEqual(VALID_PLAN);
    const text = 'The plan is {"operations":[{"op":"archive","cardIds":["c1"]}]}, ready to apply.';
    expect(parsePlanText(text)).toEqual({ operations: [{ op: "archive", cardIds: ["c1"] }] });
  });

  it("rejects prose, broken JSON and plans with unknown operations", () => {
    expect(parsePlanText("No plan here.")).toBeNull();
    expect(parsePlanText('{"operations":[{"op":"archive","cardIds":["c1"]}')).toBeNull();
    expect(parsePlanText('{"operations":[{"op":"explode","cardIds":["c1"]}]}')).toBeNull();
  });
});

describe("summarizePlan", () => {
  it("counts each operation kind and knows when a plan does nothing", () => {
    expect(summarizePlan(VALID_PLAN)).toEqual({
      createFrames: 1,
      createdCards: 1,
      movedCards: 2,
      retitledCards: 1,
      rewrittenCards: 1,
      archivedCards: 1,
    });
    expect(planDoesNothing(summarizePlan({ operations: [] }))).toBe(true);
    expect(planDoesNothing(summarizePlan(VALID_PLAN))).toBe(false);
  });
});

describe("isPlanBot", () => {
  it("is true for a plan output, except with the library policy", () => {
    expect(isPlanBot({ output: "plan", inputPolicy: "selection" })).toBe(true);
    expect(isPlanBot({ output: "plan", inputPolicy: "board" })).toBe(true);
    expect(isPlanBot({ output: "plan", inputPolicy: "library" })).toBe(false);
    expect(isPlanBot({ output: "text", inputPolicy: "selection" })).toBe(false);
  });
});
