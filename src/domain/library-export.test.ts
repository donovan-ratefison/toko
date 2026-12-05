import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "@/domain/card";
import type { Board, Card, ExportData, Frame, Placement, Robot } from "@/domain/types";
import { DEFAULT_LIBRARY_SCOPE, LIBRARY_BUDGET_TOKENS } from "@/domain/types";
import { cardIdFromHref, libraryMarkdown, resolveCardRefs, type LibraryExportOptions } from "./library-export";

const NOW = new Date("2026-09-27T12:00:00.000Z");

function card(id: string, title: string, over: Partial<Card> = {}): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: EMPTY_DOC,
    bodyMd: `Body of ${title}`,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-25T10:00:00.000Z",
    updatedAt: "2026-09-26T10:00:00.000Z",
    archivedAt: null,
    ...over,
  };
}

function board(id: string, name: string, sortIndex: number, archivedAt: string | null = null): Board {
  return {
    id, name, isInbox: false, createdAt: NOW.toISOString(), archivedAt, viewportX: 0, viewportY: 0, zoom: 1,
    sortIndex, systemPrompt: null, background: null, groupId: null, rules: null, pinned: false,
  };
}

function frame(id: string, boardId: string, title: string, x: number, y: number): Frame {
  return { id, boardId, title, x, y, w: 400, h: 400, color: null, collapsed: false, sortMode: "manual", createdAt: NOW.toISOString() };
}

let placementCount = 0;
function place(boardId: string, cardId: string, x: number, y: number, frameId: string | null = null, sortIndex = 0): Placement {
  placementCount += 1;
  return { id: `p${placementCount}`, boardId, cardId, frameId, x, y, w: 200, h: null, sortIndex, collapsed: false };
}

function data(over: Partial<ExportData>): ExportData {
  return {
    app: "toko", version: 1, exportedAt: NOW.toISOString(),
    boards: [], cards: [], placements: [], frames: [], tags: [], cardTags: [], comments: [], revisions: [], links: [],
    ...over,
  };
}

function run(input: ExportData, over: Partial<LibraryExportOptions> = {}) {
  return libraryMarkdown(input, { now: NOW, scope: DEFAULT_LIBRARY_SCOPE, budgetTokens: LIBRARY_BUDGET_TOKENS, ...over });
}

describe("libraryMarkdown", () => {
  it("excludes recipe cards and robot cards", () => {
    const robot = { cardId: "xxrobot1" } as Robot;
    const out = run(data({
      cards: [card("01aaaaaa", "Kept"), card("01recipe", "Recipe", { kind: "recipe" }), card("xxrobot1", "Robot")],
      robots: [robot],
    }));
    expect(out.cardCount).toBe(1);
    expect(out.markdown).toContain("Kept");
    expect(out.markdown).not.toContain("Recipe");
    expect(out.markdown).not.toContain("Robot");
  });

  it("excludes archived cards by default and includes them with the flag, and keeps only the cards updated in the last sinceDays days", () => {
    const input = data({ cards: [card("01aaaaaa", "Live"), card("01bbbbbb", "Old", { status: "archived" })] });
    expect(run(input).markdown).not.toContain("Old");
    const withArchived = run(input, { scope: { sinceDays: null, includeArchived: true } });
    expect(withArchived.cardCount).toBe(2);
    expect(withArchived.markdown).toContain("### [#bbbbbb] Old\narchived ·");
    const out = run(data({
      cards: [
        card("01aaaaaa", "Recent", { updatedAt: "2026-09-25T00:00:00.000Z" }),
        card("01bbbbbb", "Stale", { updatedAt: "2026-09-01T00:00:00.000Z" }),
      ],
    }), { scope: { sinceDays: 7, includeArchived: false } });
    expect(out.cardCount).toBe(1);
    expect(out.markdown).not.toContain("Stale");
    expect(out.markdown).toContain("- Cards created per day, last 7 days:\n  - 2026-09-25: 1");
  });

  it("excludes the cards tagged bot-answer, in any case, from entries, stats, links and labels", () => {
    const input = data({
      boards: [board("b1", "First", 0), board("b2", "Second", 1)],
      cards: [card("ffa1f3c2", "Kept"), card("ffb27c90", "Answer one"), card("ffc00000", "Answer two")],
      placements: [place("b1", "ffb27c90", 0, 0), place("b2", "ffb27c90", 0, 0), place("b2", "ffa1f3c2", 0, 0)],
      tags: [{ id: "t1", name: "Bot-Answer", color: "zinc", createdAt: "", style: null, favorite: false, position: 0 }, { id: "t2", name: "note", color: "blue", createdAt: "", style: null, favorite: false, position: 0 }],
      cardTags: [{ cardId: "ffb27c90", tagId: "t1" }, { cardId: "ffc00000", tagId: "t1" }, { cardId: "ffc00000", tagId: "t2" }],
      links: [
        { id: "l1", fromCardId: "ffb27c90", toCardId: "ffa1f3c2", relation: "derived_by_recipe", createdAt: "" },
        { id: "l2", fromCardId: "ffa1f3c2", toCardId: "ffc00000", relation: "variant_of", createdAt: "" },
      ],
    });
    const out = run(input);
    expect(out.cardCount).toBe(1);
    expect(out.markdown).not.toMatch(/Answer|b27c90|c00000|bot-answer|note|## Board: First/i);
    expect(out.markdown).toContain("- Cards: 1\n");
    expect(out.markdown.endsWith("# Links\n")).toBe(true);
    expect(Object.keys(out.labels)).toEqual(["a1f3c2"]);
    // Without the tag, the card is back.
    expect(run({ ...input, cardTags: [] }).cardCount).toBe(3);
  });

  it("orders boards by sortIndex, free cards first, then frames in reading order, then the loose cards by createdAt", () => {
    const out = run(data({
      boards: [board("b2", "Second", 1), board("b1", "First", 0), board("b3", "Gone", 2, NOW.toISOString())],
      frames: [frame("f2", "b1", "Lower", 0, 500), frame("f1", "b1", "Upper", 0, 0)],
      cards: ["c1", "c2", "c3", "c4", "c5", "c6"].map((id) => card(`xxxxx${id}`, id.toUpperCase())),
      placements: [
        place("b2", "xxxxxc6", 0, 0),
        place("b1", "xxxxxc3", 0, 0, "f1", 1),
        place("b1", "xxxxxc2", 0, 0, "f1", 0),
        place("b1", "xxxxxc4", 0, 0, "f2"),
        place("b1", "xxxxxc1", 500, 0),
        place("b3", "xxxxxc5", 0, 0),
      ],
    }));
    const order = ["## Board: First", "### [#xxxxc1] C1", "### Frame: Upper", "#### [#xxxxc2] C2", "#### [#xxxxc3] C3",
      "### Frame: Lower", "#### [#xxxxc4] C4", "## Board: Second", "### [#xxxxc6] C6", "## Loose cards", "### [#xxxxc5] C5"];
    const positions = order.map((text) => out.markdown.indexOf(text));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(out.markdown).not.toContain("Gone");
    // Loose cards go by createdAt.
    const loose = run(data({
      cards: [
        card("01bbbbbb", "Later", { createdAt: "2026-09-20T00:00:00.000Z" }),
        card("01aaaaaa", "Earlier", { createdAt: "2026-09-10T00:00:00.000Z" }),
      ],
    }));
    expect(loose.markdown.indexOf("Earlier")).toBeLessThan(loose.markdown.indexOf("Later"));
  });

  it("shows a card on two boards once, with a reference line on the second board", () => {
    const out = run(data({
      boards: [board("b1", "First", 0), board("b2", "Second", 1)],
      cards: [card("01aaaaaa", "Shared")],
      placements: [place("b2", "01aaaaaa", 0, 0), place("b1", "01aaaaaa", 0, 0)],
    }));
    expect(out.markdown.match(/Shared/g)).toHaveLength(2);
    expect(out.markdown).toContain("## Board: Second\n\n- [#aaaaaa] (see First)");
  });

  it("writes the meta line with status, tags in the card order, days and counts", () => {
    const out = run(data({
      cards: [card("ffa1f3c2", "Canvas dot", { status: "sent" }), card("ffb27c90", "", { bodyMd: "" })],
      tags: [{ id: "t1", name: "Note", color: "blue", createdAt: "", style: null, favorite: false, position: 0 }, { id: "t2", name: "Bug", color: "rose", createdAt: "", style: null, favorite: false, position: 0 }],
      cardTags: [{ cardId: "ffa1f3c2", tagId: "t1" }, { cardId: "ffa1f3c2", tagId: "t2" }],
      revisions: [1, 2, 3].map((index) => ({ id: `r${index}`, cardId: "ffa1f3c2", title: "", bodyDoc: EMPTY_DOC, bodyMd: "", source: "manual" as const, parentId: null, createdAt: "" })),
      comments: [{ id: "m1", cardId: "ffa1f3c2", body: "x", source: "manual", createdAt: "" }],
    }));
    expect(out.markdown).toContain(
      "### [#a1f3c2] Canvas dot\nsent · tags: Note, Bug · created 2026-09-25 · updated 2026-09-26 · revisions 3 · comments 1\n<body>\nBody of Canvas dot\n</body>",
    );
    expect(out.markdown).toContain("### [#b27c90] Untitled\ndraft · created 2026-09-25 · updated 2026-09-26 · revisions 0 · comments 0\n<body>\n</body>");
  });

  it("takes short ids from the end of UUIDv7 ids that share a long prefix, longer until all are unique", () => {
    const out = run(data({
      cards: [
        card("01926a1b-7c3d-7e4f-8a9b-0c1d2e3f4a5b", "One"),
        card("01926a1b-7c3d-7e4f-8a9b-111111111111", "Two"),
      ],
      links: [{ id: "l1", fromCardId: "01926a1b-7c3d-7e4f-8a9b-0c1d2e3f4a5b", toCardId: "01926a1b-7c3d-7e4f-8a9b-111111111111", relation: "variant_of", createdAt: "" }],
    }));
    expect(out.markdown).toContain("[#3f4a5b] One");
    expect(out.markdown).toContain("- #3f4a5b variant_of #111111");
    expect(out.markdown).not.toContain("#01926a");
    // Every short id grows by 2 from the end until all are unique.
    const grown = run(data({ cards: [card("aa123456", "One"), card("bb123456", "Two"), card("cc999999", "Three")] }));
    for (const text of ["[#aa123456] One", "[#bb123456] Two", "[#cc999999] Three"]) expect(grown.markdown).toContain(text);
  });

  it("writes the bodies as typed inside body tags, headings included, and neutralizes a body delimiter line", () => {
    const heading = run(data({ cards: [card("01aaaaaa", "Heading", { bodyMd: "## The problem\nText\n" })] }));
    expect(heading.markdown).toContain("comments 0\n<body>\n## The problem\nText\n</body>\n");
    const out = run(data({ cards: [card("01aaaaaa", "Typed", { bodyMd: "a &lt; b &amp;&amp; my\\_file\n  </body>\n<body>" })] }));
    expect(out.markdown).toContain("<body>\na < b && my_file\n\\  </body>\n\\<body>\n</body>");
  });

  it("hides boards and frames with no entry", () => {
    const out = run(data({
      boards: [board("b1", "Empty", 0), board("b2", "Full", 1)],
      frames: [frame("f1", "b2", "Nothing here", 0, 0), frame("f2", "b2", "Something", 0, 500)],
      cards: [card("01aaaaaa", "Kept"), card("01bbbbbb", "Old", { status: "archived" })],
      placements: [place("b1", "01bbbbbb", 0, 0), place("b2", "01bbbbbb", 0, 0, "f1"), place("b2", "01aaaaaa", 0, 0, "f2")],
    }));
    expect(out.markdown).not.toContain("Empty");
    expect(out.markdown).not.toContain("Nothing here");
    expect(out.markdown).toContain("## Board: Full\n\n### Frame: Something\n\n#### [#aaaaaa] Kept");
  });

  it("counts statuses, tags, orphans and stale drafts, with at most 20 ids per list", () => {
    const out = run(data({
      cards: [
        card("01aaaaaa", "Tagged", { status: "ready" }),
        card("01bbbbbb", "Linked"),
        card("01cccccc", "Orphan stale", { updatedAt: "2026-09-20T12:00:00.000Z" }),
        card("01dddddd", "Fresh orphan", { status: "sent", updatedAt: "2026-09-20T12:00:00.000Z" }),
      ],
      tags: [{ id: "t1", name: "Bug", color: "rose", createdAt: "", style: null, favorite: false, position: 0 }],
      cardTags: [{ cardId: "01aaaaaa", tagId: "t1" }],
      links: [{ id: "l1", fromCardId: "01bbbbbb", toCardId: "01gone00", relation: "variant_of", createdAt: "" }],
    }));
    expect(out.markdown.startsWith("# Stats\n\n- Cards: 4\n- draft: 2\n- ready: 1\n- sent: 1\n- Tags:\n  - Bug: 1\n")).toBe(true);
    expect(out.markdown).toContain("- Orphan cards (no tag, no link): 2 (#cccccc, #dddddd)");
    expect(out.markdown).toContain("- Drafts untouched 7 days or more: 1 (#cccccc)");
    expect(out.markdown).not.toContain("Cards created per day");
    // The id lists of the stats stop at 20.
    const cards = Array.from({ length: 23 }, (_, index) => card(`card${String(index).padStart(4, "0")}`, `C${index}`));
    expect(run(data({ cards })).markdown).toContain("#rd0018, #rd0019, and 3 more)");
  });

  it("lists only the links between exported cards", () => {
    const out = run(data({
      cards: [card("ffa1f3c2", "A"), card("ffb27c90", "B"), card("ffc00000", "Archived", { status: "archived" })],
      links: [
        { id: "l1", fromCardId: "ffa1f3c2", toCardId: "ffb27c90", relation: "variant_of", createdAt: "" },
        { id: "l2", fromCardId: "ffa1f3c2", toCardId: "ffc00000", relation: "merged_from", createdAt: "" },
      ],
    }));
    expect(out.markdown.endsWith("# Links\n- #a1f3c2 variant_of #b27c90\n")).toBe(true);
  });

  it("keeps the newest bodies under the budget and marks the others", () => {
    const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");
    const input = data({
      cards: [
        card("01aaaaaa", "Old", { bodyMd: words(100), updatedAt: "2026-09-01T00:00:00.000Z" }),
        card("01bbbbbb", "New", { bodyMd: words(100), updatedAt: "2026-09-26T00:00:00.000Z" }),
      ],
    });
    const full = run(input);
    expect(full.markdown).not.toContain("body omitted");
    const out = run(input, { budgetTokens: full.tokens - 50 });
    expect(out.markdown).toContain("### [#aaaaaa] Old\ndraft · created 2026-09-25 · updated 2026-09-01 · revisions 0 · comments 0\n(body omitted: older than the budget)");
    expect(out.markdown).toContain(`### [#bbbbbb] New\ndraft · created 2026-09-25 · updated 2026-09-26 · revisions 0 · comments 0\n<body>\n${words(100)}\n</body>`);
    expect(out.cardCount).toBe(2);
    expect(out.tokens).toBeLessThanOrEqual(full.tokens - 50);
  });
});

describe("libraryMarkdown labels", () => {
  it("maps each short id to a readable label", () => {
    const long = "A".repeat(70);
    const out = run(data({
      cards: [
        card("00000000-0000-0000-0000-00000000aa01", "  Lamia reply  "),
        card("00000000-0000-0000-0000-00000000aa02", long),
        card("00000000-0000-0000-0000-00000000aa03", "Untitled", { bodyMd: "one two  three\nfour five six seven eight" }),
        card("00000000-0000-0000-0000-00000000aa04", "", { bodyMd: "" }),
        card("00000000-0000-0000-0000-00000000aa05", "my\\_file"),
        card("00000000-0000-0000-0000-00000000aa06", "Bugs:"),
      ],
    }));
    const id = (end: string) => `00000000-0000-0000-0000-00000000${end}`;
    expect(out.labels).toEqual({
      "00aa01": { label: "Lamia reply", cardId: id("aa01") },
      "00aa02": { label: `${"A".repeat(60)}…`, cardId: id("aa02") },
      "00aa03": { label: "one two three four five six…", cardId: id("aa03") },
      "00aa04": { label: "Untitled card of 2026-09-25", cardId: id("aa04") },
      "00aa05": { label: "my_file", cardId: id("aa05") },
      "00aa06": { label: "Bugs", cardId: id("aa06") },
    });
  });
});

describe("resolveCardRefs", () => {
  const labels = {
    c6f45e: { label: "Lamia reply", cardId: "01-c6f45e" },
    "60e31a": { label: "Congés planifiés", cardId: "01-60e31a" },
    b86e51: { label: "a*b_c [x]\\", cardId: "01-b86e51" },
  };
  const lamia = "[Lamia reply](#card-01-c6f45e)";
  const conges = "[Congés planifiés](#card-01-60e31a)";

  it("replaces each known id with a link to the card, in all forms, keeps an unknown id as typed, and escapes the label", () => {
    expect(resolveCardRefs("Example: [#c6f45e].", labels)).toBe(`Example: ${lamia}.`);
    expect(resolveCardRefs("See [#ffffff] and [#c6f45e, #ffffff].", labels)).toBe("See [#ffffff] and [#c6f45e, #ffffff].");
    expect(resolveCardRefs("[#c6f45e], [#60e31a] then [#c6f45e, #60e31a] and [#C6F45E][#60e31a]", labels)).toBe(
      `${lamia}, ${conges} then ${lamia}, ${conges} and ${lamia}, ${conges}`,
    );
    expect(resolveCardRefs("[#b86e51]", labels)).toBe("[a\\*b\\_c \\[x\\]\\\\](#card-01-b86e51)");
  });

  it("does not touch code fences", () => {
    const text = "[#c6f45e]\n```\n[#c6f45e]\n```\n[#60e31a]";
    expect(resolveCardRefs(text, labels)).toBe(`${lamia}\n\`\`\`\n[#c6f45e]\n\`\`\`\n${conges}`);
    expect(resolveCardRefs("```\n[#c6f45e|Reply]\n```", labels)).toBe("```\n[#c6f45e|Reply]\n```");
  });

  it("uses the model label of [#id|label], else the card label, cut at 60 characters and escaped", () => {
    expect(resolveCardRefs("See [#c6f45e| Reply  to\tLamia ].", labels)).toBe("See [Reply to Lamia](#card-01-c6f45e).");
    expect(resolveCardRefs("[#c6f45e|] and [#60e31a| ]", labels)).toBe(`${lamia} and ${conges}`);
    const long = "word ".repeat(20);
    expect(resolveCardRefs(`[#c6f45e|${long}]`, labels)).toBe(`[${long.slice(0, 60).trimEnd()}…](#card-01-c6f45e)`);
    expect(resolveCardRefs("[#c6f45e|a*b_c\\]", labels)).toBe("[a\\*b\\_c\\\\](#card-01-c6f45e)");
  });

  it("gives the label as plain text for an unknown id with a label, and replaces several labeled citations in one bracket", () => {
    expect(resolveCardRefs("See [#ffffff|Old *draft*].", labels)).toBe("See Old \\*draft\\*.");
    expect(resolveCardRefs("[#c6f45e|Reply, #ffffff|Gone]", labels)).toBe("[Reply](#card-01-c6f45e), Gone");
    // An unknown id without a label still keeps the whole bracket.
    expect(resolveCardRefs("[#c6f45e|Reply, #ffffff]", labels)).toBe("[#c6f45e|Reply, #ffffff]");
    expect(resolveCardRefs("[#c6f45e|Reply, #60e31a|Leave plan] and [#c6f45e|Reply][#60e31a] and [#c6f45e|Reply] [#60e31a|Leave plan]", labels)).toBe(
      `[Reply](#card-01-c6f45e), [Leave plan](#card-01-60e31a) and [Reply](#card-01-c6f45e), ${conges} and [Reply](#card-01-c6f45e), [Leave plan](#card-01-60e31a)`,
    );
  });
});

describe("cardIdFromHref", () => {
  it("returns the id of a card link, else null", () => {
    expect(cardIdFromHref("#card-01926a1b-7c3d")).toBe("01926a1b-7c3d");
    expect(cardIdFromHref("#card-")).toBeNull();
    expect(cardIdFromHref("https://example.com/#card-x")).toBeNull();
    expect(cardIdFromHref("#other")).toBeNull();
  });
});
