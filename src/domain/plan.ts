// The board plan of a plan bot (change bot-plan): the JSON contract the model answers with.
// Pure functions, no I/O. The same shape will serve the board files of external agents.
import type { Robot } from "./types";

/** A plan bot answers with a board plan. A library robot always answers with text, whatever its output. */
export function isPlanBot(robot: Pick<Robot, "output" | "inputPolicy">): boolean {
  return robot.output === "plan" && robot.inputPolicy !== "library";
}

export type PlanOperation =
  | { op: "createFrame"; title: string }
  | { op: "createCard"; title: string; body: string; frame?: string }
  | { op: "move"; cardIds: string[]; frame: string }
  | { op: "retitle"; cardId: string; title: string }
  | { op: "rebody"; cardId: string; body: string }
  | { op: "archive"; cardIds: string[] };

/** A board plan: an ordered list of operations on one board. */
export interface BoardPlan {
  /** Name of the target board. Informational: the plan applies to the board of the run. */
  board?: string;
  operations: PlanOperation[];
}

/** Per operation counts, for the preview dialog. */
export interface PlanSummary {
  createFrames: number;
  createdCards: number;
  movedCards: number;
  retitledCards: number;
  rewrittenCards: number;
  archivedCards: number;
}

const PLAN_OPS = ["createFrame", "move", "retitle", "rebody", "archive"] as const;

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function nonEmptyStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => nonEmptyString(item));
}

function anOperation(value: unknown): PlanOperation | null {
  if (!isRow(value)) return null;
  switch (value.op) {
    case "createFrame":
      return nonEmptyString(value.title) ? { op: "createFrame", title: value.title } : null;
    case "createCard": {
      if (!nonEmptyString(value.title) || !nonEmptyString(value.body)) return null;
      if (value.frame !== undefined && !nonEmptyString(value.frame)) return null;
      return value.frame === undefined
        ? { op: "createCard", title: value.title, body: value.body }
        : { op: "createCard", title: value.title, body: value.body, frame: value.frame };
    }
    case "move":
      return nonEmptyStringArray(value.cardIds) && nonEmptyString(value.frame)
        ? { op: "move", cardIds: value.cardIds, frame: value.frame }
        : null;
    case "retitle":
      return nonEmptyString(value.cardId) && nonEmptyString(value.title)
        ? { op: "retitle", cardId: value.cardId, title: value.title }
        : null;
    case "rebody":
      return nonEmptyString(value.cardId) && typeof value.body === "string"
        ? { op: "rebody", cardId: value.cardId, body: value.body }
        : null;
    case "archive":
      return nonEmptyStringArray(value.cardIds) ? { op: "archive", cardIds: value.cardIds } : null;
    default:
      return null;
  }
}

/** True when the value is a board plan. Extra keys stay allowed: the contract grows without breaking. */
export function isPlan(value: unknown): value is BoardPlan {
  if (!isRow(value) || !Array.isArray(value.operations)) return false;
  if (value.board !== undefined && !nonEmptyString(value.board)) return false;
  return value.operations.every((item) => anOperation(item) !== null);
}

/** First valid plan of a model answer: direct JSON, a fenced block, or JSON in prose. Null when none. */
export function parsePlanText(text: string): BoardPlan | null {
  const candidates = [text.trim()];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  if (fenced !== null) candidates.push(fenced[1].trim());
  const braced = /\{[\s\S]*\}/.exec(text);
  if (braced !== null) candidates.push(braced[0]);
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isPlan(parsed)) return parsed;
    } catch {
      // The next candidate tries.
    }
  }
  return null;
}

export function summarizePlan(plan: BoardPlan): PlanSummary {
  const summary: PlanSummary = { createFrames: 0, createdCards: 0, movedCards: 0, retitledCards: 0, rewrittenCards: 0, archivedCards: 0 };
  for (const operation of plan.operations) {
    if (operation.op === "createFrame") summary.createFrames++;
    if (operation.op === "createCard") summary.createdCards++;
    if (operation.op === "move") summary.movedCards += operation.cardIds.length;
    if (operation.op === "retitle") summary.retitledCards++;
    if (operation.op === "rebody") summary.rewrittenCards++;
    if (operation.op === "archive") summary.archivedCards += operation.cardIds.length;
  }
  return summary;
}

/** True when the summary has no card and no frame to touch. */
export function planDoesNothing(summary: PlanSummary): boolean {
  return (
    summary.createFrames
    + summary.createdCards
    + summary.movedCards
    + summary.retitledCards
    + summary.rewrittenCards
    + summary.archivedCards
    === 0
  );
}

export { PLAN_OPS };
