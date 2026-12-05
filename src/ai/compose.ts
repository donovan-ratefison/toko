// The mechanic behind the robot runs (change robot-dock, design 2.1): pure functions, no I/O.
// The result is the exact payload the real provider will receive. Fully unit tested.
import type { Settings } from "@/app/state";
import { mergeMarkdown, type MergeSeparator } from "@/domain/merge";
import { isPlanBot } from "@/domain/plan";
import { markdownAsTyped } from "@/domain/text";
import type { AIUsage } from "./types";
import type { Card, Robot } from "@/domain/types";

export const DEFAULT_MODEL_ID = "openrouter/auto";
/** Mock price until the OpenRouter lot brings the real ones (design 2.1). */
export const MOCK_PRICE_USD_PER_1K = 0.002;

export interface ComposedRun {
  provider: string;
  model: string;
  system: string;
  user: string;
  inputCardIds: string[];
  estimate: AIUsage;
}

/** Rough token count: about 1.3 tokens per word. */
export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : Math.ceil(words * 1.3);
}

export function estimateCostUsd(totalTokens: number): number {
  return (totalTokens / 1000) * MOCK_PRICE_USD_PER_1K;
}

export function resolveModel(robot: Robot, settings: Settings): string {
  if (robot.model === "cheap") return settings.cheapModel ?? DEFAULT_MODEL_ID;
  if (robot.model === "default") return resolveDefaultModel(settings);
  return robot.model;
}

/** The model of runs without a robot: the default model of the settings. */
export function resolveDefaultModel(settings: Settings): string {
  return settings.model ?? DEFAULT_MODEL_ID;
}

/** Shape the plan bots must answer with (change bot-plan). One JSON object, no prose. */
export const PLAN_INSTRUCTION = [
  "You organize the board: answer with one JSON object only, no prose before or after.",
  'Shape: {"operations":[{"op":"createFrame","title":"..."},{"op":"createCard","title":"...","body":"markdown","frame":"frame id or title of a frame you create in this plan"},{"op":"move","cardIds":["id"],"frame":"frame id or title of a frame you create in this plan"},{"op":"retitle","cardId":"id","title":"..."},{"op":"rebody","cardId":"id","body":"markdown"},{"op":"archive","cardIds":["id"]}]}',
  "Use only the card ids and frame ids of the digest. Group the cards of one frame in one move operation. The frame key of a createCard is optional: without it the new card stays unframed.",
].join(" ");

/** Library robots: the app replaces each [#id] of the answer with the card title (resolveCardRefs). */
export const LIBRARY_CITE_RULE = "Cite a card as [#id|label]. The label is 2 to 5 plain words that say what the card is about, not its title. The app turns it into a link to the card.";

/**
 * Builds the prompt of one run: the recipe body with the placeholders replaced.
 * {{inputs}} becomes the bodies joined with the separator, {{input}} the first body
 * (the joined text when the run has several inputs). Unknown placeholders stay as-is.
 * The system message stacks the global and board prompts, then the robot instruction.
 * A plan bot (robot.output "plan") gets the plan instruction and the board digest
 * appended to the user prompt (change bot-plan).
 * A library robot gets the library export in place of {{library}}, or appended when the
 * recipe has no {{library}} (change library-robots). Other policies keep {{library}} as typed.
 */
export function composeRun(input: {
  robot: Robot;
  /** Only the title and the body are needed: the recipe card can be unplaced. */
  recipeCard: Pick<Card, "title" | "bodyMd">;
  inputs: Card[];
  separator: MergeSeparator;
  settings: Settings;
  systemPrompts?: { global?: string | null; board?: string | null };
  /** Board digest for a plan bot: card ids and frame ids, one line each. */
  planDigest?: string;
  /** Library export for a library robot (change library-robots). Null: no export, even for a library
   * robot (the Shift report brings its own data). */
  library?: string | null;
  /** Extra placeholders of the recipe, replaced in the same single pass as the built-in ones
   * (change shift-planner: {{period}} and {{stats}}). */
  vars?: Record<string, string>;
}): ComposedRun {
  const { robot, recipeCard, inputs, separator, settings } = input;
  const library = robot.inputPolicy === "library" && input.library !== null ? input.library : undefined;
  const isPlan = isPlanBot(robot) && input.planDigest !== undefined;
  const instruction = isPlan
    ? `You apply the recipe named ${recipeCard.title} to the given input. ${PLAN_INSTRUCTION}`
    : `You apply the recipe named ${recipeCard.title} to the given input. Answer with the result only.${library === undefined ? "" : ` ${LIBRARY_CITE_RULE}`}`;
  const system = [input.systemPrompts?.global, input.systemPrompts?.board, instruction]
    .filter((part): part is string => part !== undefined && part !== null && part.trim() !== "")
    .join("\n\n");
  // The bodies keep the serializer escapes ("my\_file"): the agent reads the text as typed.
  const joined = mergeMarkdown(
    inputs.map((card) => ({ title: card.title, bodyMd: markdownAsTyped(card.bodyMd) })),
    separator,
  );
  // With several inputs, {{input}} falls back to the joined text.
  const single = inputs.length <= 1 ? markdownAsTyped(inputs[0]?.bodyMd ?? "") : joined;
  const values: Record<string, string | undefined> = { inputs: joined, input: single, library, ...input.vars };
  const typed = markdownAsTyped(recipeCard.bodyMd);
  // One pass: the inserted card text is never expanded again, and "$" in it stays literal.
  const keys = Object.keys(values);
  const pattern = keys.length === 3 ? /\{\{(inputs|input|library)\}\}/g : new RegExp(`\\{\\{(${keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\}\\}`, "g");
  const recipe = typed.replace(pattern, (match, key: string) => values[key] ?? match);
  const appended = isPlan ? input.planDigest : library !== undefined && !typed.includes("{{library}}") ? library : undefined;
  const user = appended === undefined ? recipe : `${recipe}\n\n${appended}`;
  const inputTokens = estimateTokens(system + user);
  const outputTokens = Math.ceil(estimateTokens(user) * 2);
  return {
    provider: "mock",
    model: resolveModel(robot, settings),
    system,
    user,
    inputCardIds: inputs.map((card) => card.id),
    estimate: { inputTokens, outputTokens, costUsd: estimateCostUsd(inputTokens + outputTokens) },
  };
}

/**
 * Builds the prompt of an AI merge: the sources stay separate, the model writes one document.
 * The system message stacks the global and board prompts, then the merge instruction.
 * The instruction keeps the "named ... to the given input" shape, so the mock provider
 * answers as "AI merge".
 */
export function composeMerge(input: {
  inputs: Pick<Card, "id" | "title" | "bodyMd">[];
  settings: Settings;
  systemPrompts?: { global?: string | null; board?: string | null };
}): ComposedRun {
  const { inputs, settings } = input;
  const instruction = [
    "You apply the recipe named AI merge to the given input.",
    "Merge the cards into one document: combine the ideas, remove duplicates, keep a clear structure with headings.",
    "Answer with the merged document only.",
  ].join(" ");
  const system = [input.systemPrompts?.global, input.systemPrompts?.board, instruction]
    .filter((part): part is string => part !== undefined && part !== null && part.trim() !== "")
    .join("\n\n");
  const user = inputs
    .map((card) => `## ${card.title.trim() === "" ? "Untitled" : card.title}\n\n${markdownAsTyped(card.bodyMd)}`)
    .join("\n\n");
  const inputTokens = estimateTokens(system + user);
  const outputTokens = Math.ceil(estimateTokens(user) * 2);
  return {
    provider: "mock",
    model: resolveDefaultModel(settings),
    system,
    user,
    inputCardIds: inputs.map((card) => card.id),
    estimate: { inputTokens, outputTokens, costUsd: estimateCostUsd(inputTokens + outputTokens) },
  };
}
