// Unit tests of the board rules matching and planning (change board-rules).
import { describe, expect, it } from "vitest";
import {
  cleanupRuleFor,
  isUntouched,
  moveMatchCount,
  planCleanup,
  planMoves,
  resolveLabelText,
  ruleMatchCount,
  ruleMatches,
} from "./board-rules";
import type { Card, CardStatus, CleanupRule, MoveRule, Placement } from "./types";

const NOW = new Date("2026-09-27T12:00:00");

let nextId = 0;

function makeCard(overrides: Partial<Card> = {}): Card {
  nextId += 1;
  return {
    id: `card-${nextId}`,
    kind: "prompt",
    title: "",
    titleIsAuto: true,
    bodyDoc: { type: "doc" },
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-01T00:00:00",
    updatedAt: "2026-09-01T00:00:00",
    archivedAt: null,
    ...overrides,
  };
}

function makeCleanup(overrides: Partial<CleanupRule> = {}): CleanupRule {
  nextId += 1;
  return {
    id: `cleanup-${nextId}`,
    name: "Rule",
    trigger: "date",
    statuses: [],
    tagIds: [],
    untouchedDays: 0,
    action: "detach",
    enabled: true,
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveRule> = {}): MoveRule {
  nextId += 1;
  return {
    id: `move-${nextId}`,
    name: "Move",
    trigger: "daily",
    statuses: [],
    tagIds: [],
    targetKind: "label", frameId: null,
    frameTitle: null,
    labelText: "To send",
    enabled: true,
    ...overrides,
  };
}

function makePlacement(overrides: Partial<Placement> = {}): Placement {
  nextId += 1;
  return {
    id: `placement-${nextId}`,
    boardId: "board-1",
    cardId: "card-1",
    frameId: null,
    x: 0,
    y: 0,
    w: 240,
    h: null,
    sortIndex: 0,
    collapsed: false,
    ...overrides,
  };
}

const noTags = (): string[] => [];

describe("resolveLabelText", () => {
  it("replaces {date} with the current local day", () => {
    expect(resolveLabelText("{date}", NOW)).toBe("2026-09-27");
    expect(resolveLabelText("Sent {date}", NOW)).toBe("Sent 2026-09-27");
    expect(resolveLabelText("To send", NOW)).toBe("To send");
  });
});

it("ruleMatches: empty filters match everything, one listed status or tag is enough, status and tags combine with AND", () => {
  const card = makeCard({ status: "sent" });
  const tagsOf = (cardId: string): string[] => (cardId === card.id ? ["t1", "t2"] : []);
  const matches = (statuses: CardStatus[], tagIds: string[]) => ruleMatches({ statuses, tagIds }, card, tagsOf);
  expect(matches([], [])).toBe(true);
  expect(matches(["sent", "ready"], [])).toBe(true);
  expect(matches(["draft"], [])).toBe(false);
  expect(matches([], ["t2"])).toBe(true);
  expect(matches([], ["t3"])).toBe(false);
  expect(matches(["sent"], ["t1"])).toBe(true);
  expect(matches(["draft"], ["t1"])).toBe(false);
  expect(matches(["sent"], ["t3"])).toBe(false);
});

describe("isUntouched", () => {
  it("counts whole days since updatedAt", () => {
    expect(isUntouched(makeCard({ updatedAt: "2026-08-27T00:00:00" }), 30, NOW)).toBe(true);
    expect(isUntouched(makeCard({ updatedAt: "2026-09-26T12:00:00" }), 30, NOW)).toBe(false);
    expect(isUntouched(makeCard({ updatedAt: "2026-09-27T12:00:00" }), 0, NOW)).toBe(true);
  });
});

describe("cleanupRuleFor", () => {
  it("returns the first enabled matching rule in list order", () => {
    const first = makeCleanup({ action: "archive" });
    const second = makeCleanup({ action: "delete", statuses: ["sent"] });
    const card = makeCard({ status: "sent" });
    expect(cleanupRuleFor([first, second], card, noTags, NOW)?.id).toBe(first.id);
    expect(cleanupRuleFor([makeCleanup({ enabled: false })], makeCard(), noTags, NOW)).toBeNull();
  });

  it("a date rule asks for the age, an archived card only matches a rule that lists archived", () => {
    const rule = makeCleanup({ trigger: "date", untouchedDays: 30 });
    expect(cleanupRuleFor([rule], makeCard({ updatedAt: "2026-09-26T00:00:00" }), noTags, NOW)).toBeNull();
    expect(cleanupRuleFor([rule], makeCard({ updatedAt: "2026-08-01T00:00:00" }), noTags, NOW)?.id).toBe(rule.id);
    const broad = makeCleanup({ statuses: [] });
    const narrow = makeCleanup({ statuses: ["archived"], action: "delete" });
    const archived = makeCard({ status: "archived" });
    expect(cleanupRuleFor([broad], archived, noTags, NOW)).toBeNull();
    expect(cleanupRuleFor([narrow], archived, noTags, NOW)?.id).toBe(narrow.id);
  });
});

describe("planCleanup", () => {
  it("plans one entry per matched card, first rule wins, no entry without a match", () => {
    const archive = makeCleanup({ action: "archive", statuses: ["sent"] });
    const detach = makeCleanup({ action: "detach" });
    const cards = [makeCard({ status: "sent" }), makeCard({ status: "draft" })];
    expect(planCleanup([archive, detach], cards, noTags, NOW)).toEqual([
      { cardId: cards[0].id, ruleId: archive.id, action: "archive" },
      { cardId: cards[1].id, ruleId: detach.id, action: "detach" },
    ]);
    // A card without a match stays out.
    expect(planCleanup([archive], [cards[1]], noTags, NOW)).toEqual([]);
  });
});

describe("planMoves", () => {
  it("parks the free matching placements in reading order", () => {
    const rule = makeMove({ labelText: "{date}" });
    const left = makePlacement({ cardId: "a", x: 0, y: 0 });
    const right = makePlacement({ cardId: "b", x: 500, y: 0 });
    const framed = makePlacement({ cardId: "c", frameId: "frame-1" });
    const cards: Record<string, Card> = {
      a: makeCard({ id: "a", status: "ready" }),
      b: makeCard({ id: "b", status: "ready" }),
      c: makeCard({ id: "c", status: "ready" }),
    };
    const plans = planMoves([rule], [right, framed, left], (id) => cards[id], noTags, NOW);
    expect(plans).toHaveLength(1);
    expect(plans[0].labelText).toBe("2026-09-27");
    expect(plans[0].placements.map((placement) => placement.cardId)).toEqual(["a", "b"]);
  });

  it("a placement matched by an earlier rule never joins a later plan", () => {
    const first = makeMove({ statuses: ["ready"] });
    const second = makeMove({ labelText: "Everything" });
    const placement = makePlacement({ cardId: "a" });
    const cards: Record<string, Card> = { a: makeCard({ id: "a", status: "ready" }) };
    const plans = planMoves([first, second], [placement], (id) => cards[id], noTags, NOW);
    expect(plans).toHaveLength(1);
    expect(plans[0].ruleId).toBe(first.id);
  });

  it("skips disabled rules, rules without matches and rules without a label text", () => {
    const disabled = makeMove({ enabled: false });
    const noMatch = makeMove({ statuses: ["sent"] });
    const blank = makeMove({ labelText: "  " });
    const placement = makePlacement({ cardId: "a" });
    const cards: Record<string, Card> = { a: makeCard({ id: "a", status: "draft" }) };
    expect(planMoves([disabled, noMatch, blank], [placement], (id) => cards[id], noTags, NOW)).toEqual([]);
  });

  it("the trigger filter keeps only the rules of the given kinds, a rule without a trigger is daily", () => {
    const daily = makeMove({ trigger: "daily", labelText: "Daily" });
    const live = makeMove({ trigger: "change", labelText: "Live" });
    const placement = makePlacement({ cardId: "a" });
    const cards: Record<string, Card> = { a: makeCard({ id: "a" }) };
    const plans = planMoves([daily, live], [placement], (id) => cards[id], noTags, NOW, ["change"]);
    expect(plans).toHaveLength(1);
    expect(plans[0].ruleId).toBe(live.id);
    // Without the filter, both kinds take part (the daily pass applies them all);
    // one card matched by two rules goes to the first rule only.
    const both = planMoves([daily, live], [placement], (id) => cards[id], noTags, NOW);
    expect(both).toHaveLength(1);
    expect(both[0].ruleId).toBe(daily.id);
    // A rule stored without a trigger behaves as a daily rule.
    const old = { ...makeMove({ labelText: "Old" }), trigger: undefined as unknown as MoveRule["trigger"] };
    expect(planMoves([old], [placement], (id) => cards[id], noTags, NOW, ["daily"])).toHaveLength(1);
    expect(planMoves([old], [placement], (id) => cards[id], noTags, NOW, ["change"])).toEqual([]);
  });

  it("a frame rule carries the frame id, and parks nothing without one", () => {
    const frame = makeMove({ targetKind: "frame", frameId: "frame-9", frameTitle: null, labelText: "" });
    const dangling = makeMove({ targetKind: "frame", frameId: null, frameTitle: null, labelText: "" });
    const placement = makePlacement({ cardId: "a" });
    const cards: Record<string, Card> = { a: makeCard({ id: "a" }) };
    const plans = planMoves([frame, dangling], [placement], (id) => cards[id], noTags, NOW);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ targetKind: "frame", frameId: "frame-9", frameTitle: "", labelText: "" });
  });
});

describe("match counts", () => {
  it("counts the cards a cleanup rule would take now", () => {
    const rule = makeCleanup({ trigger: "date", untouchedDays: 30, statuses: ["draft"] });
    const cards = [
      makeCard({ status: "draft", updatedAt: "2026-08-01T00:00:00" }),
      makeCard({ status: "draft", updatedAt: "2026-09-26T00:00:00" }),
      makeCard({ status: "sent", updatedAt: "2026-08-01T00:00:00" }),
    ];
    expect(ruleMatchCount(rule, cards, noTags, NOW)).toBe(1);
  });

  it("counts the free placements a move rule would park", () => {
    const rule = makeMove({ statuses: ["ready"] });
    const cards: Record<string, Card> = {
      a: makeCard({ id: "a", status: "ready" }),
      b: makeCard({ id: "b", status: "draft" }),
    };
    const placements = [makePlacement({ cardId: "a" }), makePlacement({ cardId: "b" }), makePlacement({ cardId: "a", frameId: "f" })];
    expect(moveMatchCount(rule, placements, (id) => cards[id], noTags)).toBe(1);
    expect(moveMatchCount(makeMove({ enabled: false }), placements, (id) => cards[id], noTags)).toBe(0);
  });
});
