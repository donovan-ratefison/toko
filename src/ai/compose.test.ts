import { describe, expect, it } from "vitest";
import { ALL_FEATURES_ON, type Settings } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { DEFAULT_NOTIFY_SETTINGS } from "@/domain/notify-settings";
import { DEFAULT_MOBILE_SETTINGS, DEFAULT_THREAD_VIEW_SETTINGS } from "@/domain/mobile";
import type { Card, Robot } from "@/domain/types";
import { composeMerge, composeRun, estimateCostUsd, estimateTokens, LIBRARY_CITE_RULE, MOCK_PRICE_USD_PER_1K } from "./compose";

const SETTINGS: Settings = {
  copyFormat: "markdown",
  markSentOnCopy: false,
  theme: "system",
  colorTheme: "default",
  canvasBackground: "dots",
  showArchivedByBoard: {},
  expandedCards: {},
  sidebarWidth: 232,
  inspectorWidth: 400,
  collapsedSections: {
    boards: false,
    tags: false,
    libraryBoard: false,
    libraryTag: false,
    libraryStatus: true,
    libraryUpdated: true,
    libraryGroup: true,
    libraryReminder: true,
    libraryOrigin: true,
  },
  model: null,
  cheapModel: null,
  systemPrompt: "",
  allowedModels: [],
  librarySort: "updated",
  sweepEphemeral: true,
  boardClickClosesWindows: true,
  lastSweepDay: null,
  lastRulesDay: null,
  herdr: DEFAULT_HERDR_SETTINGS,
  notifications: DEFAULT_NOTIFY_SETTINGS,
  searchOrigins: { user: true, robot: true, herdr: true },
  zoom: 100,
  robotRunner: "model",
  mobile: DEFAULT_MOBILE_SETTINGS,
  threads: DEFAULT_THREAD_VIEW_SETTINGS,
  activeMods: [],
  modData: {},
  features: ALL_FEATURES_ON,
  startGuide: "done",
};

function robot(overrides: Partial<Robot> = {}): Robot {
  return {
    cardId: "robot-1",
    face: ":)",
    description: "",
    group: null,
    inputPolicy: "selection",
    model: "default",
    mockTransform: null,
    output: "text",
    autoApply: false,
    library: { sinceDays: null, includeArchived: false },
    createdAt: "2026-09-14T00:00:00Z",
    ...overrides,
  };
}

function card(id: string, title: string, bodyMd: string): Card {
  return {
    id,
    kind: "prompt",
    title,
    titleIsAuto: false,
    bodyDoc: { type: "doc" },
    bodyMd,
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "2026-09-14T00:00:00Z",
    updatedAt: "2026-09-14T00:00:00Z",
    archivedAt: null,
  };
}

const RECIPE = card("recipe-1", "Polish", "Improve this prompt:\n\n{{input}}");
const POLISH_SYSTEM = "You apply the recipe named Polish to the given input. Answer with the result only.";

type RunInput = Parameters<typeof composeRun>[0];

/** composeRun with a recipe body, the inputs and the other fields of the run. */
function compose(recipeBody: string | null, inputs: Card[], extra: Partial<RunInput> = {}) {
  return composeRun({
    robot: robot(),
    recipeCard: recipeBody === null ? RECIPE : card("recipe-1", "Polish", recipeBody),
    inputs,
    separator: "blank",
    settings: SETTINGS,
    ...extra,
  });
}

const TWO = [card("a", "A", "One."), card("b", "B", "Two.")];

it("estimateTokens rounds up about 1.3 tokens per word, estimateCostUsd applies the mock price, and a run estimates its usage", () => {
  expect([estimateTokens(""), estimateTokens("   "), estimateTokens("one two")]).toEqual([0, 0, 3]);
  expect([estimateCostUsd(1000), estimateCostUsd(500)]).toEqual([MOCK_PRICE_USD_PER_1K, MOCK_PRICE_USD_PER_1K / 2]);
  for (const run of [compose(null, [card("a", "A", "One two three.")]), composeMerge({ inputs: TWO, settings: SETTINGS })]) {
    expect(run.estimate.inputTokens).toBe(estimateTokens(run.system + run.user));
    expect(run.estimate.outputTokens).toBe(Math.ceil(estimateTokens(run.user) * 2));
    expect(run.estimate.costUsd).toBe(estimateCostUsd(run.estimate.inputTokens + run.estimate.outputTokens));
  }
});

describe("composeRun", () => {
  it("replaces {{input}} with the body as typed, names the recipe, keeps unknown placeholders, and joins several inputs", () => {
    const run = compose(null, [card("a", "A", "First prompt.")]);
    expect(run.system).toBe(POLISH_SYSTEM);
    expect(run.user).toBe("Improve this prompt:\n\nFirst prompt.");
    expect(run.inputCardIds).toEqual(["a"]);
    // With several inputs, {{input}} falls back to the joined text.
    expect(compose(null, TWO).user).toBe("Improve this prompt:\n\nOne.\n\nTwo.");
    expect(compose("Hello {{name}} and {{input}}", [card("a", "A", "X")]).user).toBe("Hello {{name}} and X");
    // The serializer escapes are gone.
    expect(compose("Improve my\\_prompt:\n\n{{input}}", [card("a", "A", "my\\_file\\_v2 and 2 \\* 3")]).user).toBe("Improve my_prompt:\n\nmy_file_v2 and 2 * 3");
  });

  it("joins the bodies for {{inputs}} with a blank line, a horizontal rule or headings", () => {
    expect(compose("{{inputs}}", TWO).user).toBe("One.\n\nTwo.");
    expect(compose("{{inputs}}", TWO, { separator: "rule" }).user).toBe("One.\n\n---\n\nTwo.");
    expect(compose("{{inputs}}", TWO, { separator: "heading" }).user).toBe("## A\n\nOne.\n\n## B\n\nTwo.");
  });

  it("resolves the model from the robot choice and the settings, and a custom model id as-is", () => {
    const withModels: Settings = { ...SETTINGS, model: "anthropic/claude", cheapModel: "open/gpt-oss" };
    const model = (choice: string, settings: Settings) => compose(null, [], { robot: robot({ model: choice }), settings }).model;
    expect([model("default", SETTINGS), model("cheap", SETTINGS)]).toEqual(["openrouter/auto", "openrouter/auto"]);
    expect([model("default", withModels), model("cheap", withModels)]).toEqual(["anthropic/claude", "open/gpt-oss"]);
    expect(model("anthropic/claude", SETTINGS)).toBe("anthropic/claude");
  });

  it("stacks the system prompts: global, board, then the instruction", () => {
    const system = (systemPrompts: RunInput["systemPrompts"]) => compose(null, [], { systemPrompts }).system;
    expect(system({ global: "No slop.", board: "Answer like a caveman." })).toBe(`No slop.\n\nAnswer like a caveman.\n\n${POLISH_SYSTEM}`);
    expect(system({ global: "No slop." })).toBe(`No slop.\n\n${POLISH_SYSTEM}`);
    expect(system({})).toBe(POLISH_SYSTEM);
  });

  it("a plan bot gets the plan instruction and the digest appended to the recipe, a text robot ignores the digest", () => {
    const plan = compose("Group the cards by date.", [card("a", "A", "First prompt.")], { robot: robot({ output: "plan" }), planDigest: "Cards:\n- c1 | One\nFrames:" });
    expect(plan.system).toContain("JSON");
    expect(plan.user).toBe("Group the cards by date.\n\nCards:\n- c1 | One\nFrames:");
    const text = compose(null, [card("a", "A", "First prompt.")], { planDigest: "Cards:" });
    expect([text.system, text.user]).toEqual([POLISH_SYSTEM, "Improve this prompt:\n\nFirst prompt."]);
  });

  it("replaces {{period}}, {{stats}} and keeps an unknown var as typed", () => {
    const run = compose("Période : {{period}}\n\n{{stats}} {{nope}}", [], { robot: robot({ inputPolicy: "library" }), library: null, vars: { period: "hier", stats: "- A : 1 succès" } });
    expect(run.user).toBe("Période : hier\n\n- A : 1 succès {{nope}}");
    // A null library is skipped.
    expect(run.system).not.toContain(LIBRARY_CITE_RULE);
  });
});

describe("composeRun library robots", () => {
  const EXPORT = "# Stats\n\n### [#a1f3c2] One\nBody with {{input}}.";
  const library = { robot: robot({ inputPolicy: "library" }), separator: "rule" as const, library: EXPORT };

  it("replaces {{library}} with the export, or appends it, and adds the cite rule", () => {
    const run = compose("Summarize: {{library}}", [], library);
    expect(run.user).toBe(`Summarize: ${EXPORT}`);
    expect(run.system).toBe(`You apply the recipe named Polish to the given input. Answer with the result only. ${LIBRARY_CITE_RULE}`);
    expect(LIBRARY_CITE_RULE).toContain("Cite a card as [#id|label].");
    expect(compose("Summarize the week.", [], library).user).toBe(`Summarize the week.\n\n${EXPORT}`);
  });

  it("empties {{input}} and {{inputs}} without inputs and never expands the placeholders of the inserted text", () => {
    const empty = compose("Q: {{input}}|{{inputs}}| {{library}}", [], { ...library, library: "L" });
    expect([empty.user, empty.inputCardIds]).toEqual(["Q: || L", []]);
    expect(compose("{{input}} / {{library}}", [card("a", "A", "Why {{library}} costs $&?")], library).user).toBe(`Why {{library}} costs $&? / ${EXPORT}`);
  });

  it("keeps {{library}} as typed for the other policies, and runs an old library plan bot as text", () => {
    const selection = compose("{{input}} {{library}}", [card("a", "A", "First.")], { ...library, robot: robot({ inputPolicy: "selection" }) });
    expect(selection.user).toBe("First. {{library}}");
    expect(selection.system).not.toContain(LIBRARY_CITE_RULE);
    const oldPlan = compose("Summarize.", [], { ...library, robot: robot({ inputPolicy: "library", output: "plan" }), planDigest: "Cards:", library: "L" });
    expect(oldPlan.system).not.toContain("JSON");
    expect(oldPlan.user).toBe("Summarize.\n\nL");
  });
});

describe("composeMerge", () => {
  it("lists each source as typed under its own heading, Untitled when empty, in order", () => {
    const run = composeMerge({ inputs: TWO, settings: SETTINGS });
    expect(run.user).toBe("## A\n\nOne.\n\n## B\n\nTwo.");
    expect(run.inputCardIds).toEqual(["a", "b"]);
    expect(composeMerge({ inputs: [card("a", "", "my\\_file\\_v2")], settings: SETTINGS }).user).toBe("## Untitled\n\nmy_file_v2");
  });

  it("names the merge in the system instruction, stacks the system prompts, and uses the default model of the settings", () => {
    const run = composeMerge({ inputs: [card("a", "A", "One.")], settings: SETTINGS, systemPrompts: { global: "No slop.", board: "Keep it short." } });
    expect(run.system).toContain("No slop.\n\nKeep it short.\n\nYou apply the recipe named AI merge to the given input.");
    expect(run.system).toContain("Answer with the merged document only.");
    expect(run.model).toBe("openrouter/auto");
    expect(composeMerge({ inputs: [card("a", "A", "One.")], settings: { ...SETTINGS, model: "anthropic/claude" } }).model).toBe("anthropic/claude");
  });
});
