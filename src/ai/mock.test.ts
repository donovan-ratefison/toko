import { describe, expect, it } from "vitest";
import { createMockProvider, mockGeneric, mockPlanDemo, mockSimplify } from "./mock";

const SYSTEM = "You apply the recipe named Polish to the given input. Answer with the result only.";

function request(overrides: Partial<Parameters<ReturnType<typeof createMockProvider>["run"]>[0]> = {}) {
  return {
    provider: "mock",
    model: "openrouter/auto",
    system: SYSTEM,
    user: "Please just write a very good poem.",
    signal: new AbortController().signal,
    mockTransform: null,
    ...overrides,
  };
}

it("mockSimplify removes filler words and repeated sentences, and collapses blank runs", () => {
  expect(mockSimplify("Please write a poem. Write a poem. Make it very good.", SYSTEM)).toBe("write a poem. Make it good.");
  expect(mockSimplify("One.\n\n\n\nTwo.", SYSTEM)).not.toMatch(/\n{3,}/);
});

describe("createMockProvider", () => {
  it("streams the text in order, returns the usage, and falls back to the generic answer for a null transform", async () => {
    const provider = createMockProvider({ chunkDelayMs: 0 });
    const chunks: string[] = [];
    const result = await provider.run(request({ mockTransform: "roast" }), (delta) => chunks.push(delta));
    expect(chunks.join("")).toBe(result.text);
    expect(result.text).toContain("Roast served.");
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
    expect(result.usage.costUsd).toBeGreaterThan(0);
    const generic = await provider.run(request({ mockTransform: null }), () => undefined);
    expect(generic.text).toContain("[mock] Polish answers.");
  });
  it("rejects with an AbortError when cancelled", async () => {
    const controller = new AbortController();
    const provider = createMockProvider({ chunkDelayMs: 0 });
    controller.abort();
    await expect(provider.run(request({ signal: controller.signal }), () => undefined)).rejects.toThrow(
      /aborted/i,
    );
  });
});

describe("mockPlanDemo", () => {
  it("answers a valid plan that synthesizes one card and moves the first digest cards", () => {
    const text = mockPlanDemo(
      "Do the job.\n\nCards:\n- c1 | One\n- c2 | Two\n- c3 | Three\n- c4 | Four\nFrames:\n- f1 | Old",
      SYSTEM,
    );
    const plan = JSON.parse(text) as { operations: { op: string; title?: string; body?: string; cardIds?: string[]; frame?: string }[] };
    expect(plan.operations[0]).toEqual({ op: "createFrame", title: "Mock plan" });
    expect(plan.operations[1]).toEqual({
      op: "createCard",
      title: "Mock synthesis",
      body: "[mock] One card about the main topic.",
      frame: "Mock plan",
    });
    expect(plan.operations[2]).toEqual({ op: "move", cardIds: ["c1", "c2", "c3"], frame: "Mock plan" });
    // Without a card in the digest: only the frame and the synthesis card.
    expect((JSON.parse(mockPlanDemo("Do the job.\n\nCards:\nFrames:", SYSTEM)) as { operations: unknown[] }).operations).toHaveLength(2);
  });
});

describe("mockGeneric", () => {
  it("reports the card count and the token estimate of a library export, and cites the first card", () => {
    const user = "Summarize.\n\n# Stats\n\n## Board\n\n### [#a1f3c2] One\ndraft\nBody.\n\n### [#b27c90] Two\nsent\nBody.";
    const answer = mockGeneric(user, SYSTEM);
    expect(answer).toContain("Library export: 2 cards, about ");
    expect(answer).toContain("First card: [#a1f3c2|One].");
    expect(mockGeneric("Just a prompt.", SYSTEM)).not.toContain("Library export");
  });
});
