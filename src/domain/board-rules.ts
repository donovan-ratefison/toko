// Board rules (change board-rules): pure matching and planning for the per-board cleanup and move rules.
// The actions layer turns the plans into undoable commands.
import { dayKey } from "./dates";
import { readingOrder } from "./layout";
import type { Card, CardStatus, CleanupAction, CleanupRule, MoveRule, MoveTrigger, Placement } from "./types";

/** The statuses and tags a rule asks for. Empty statuses match every status, same for the tags. */
export interface RuleCondition {
  statuses: CardStatus[];
  tagIds: string[];
}

export type TagIdsOf = (cardId: string) => string[];

export interface CleanupPlan {
  cardId: string;
  ruleId: string;
  action: CleanupAction;
}

export interface MovePlan {
  ruleId: string;
  targetKind: "label" | "frame";
  /** Label target: the text with {date} resolved. Empty for a frame target. */
  labelText: string;
  /** Frame target: the id of an existing frame, or null when the rule names a frame to create. */
  frameId: string | null;
  /** Frame target: the name of the frame to create when no frame of this name exists. */
  frameTitle: string;
  /** Free placements to park, in reading order. */
  placements: Placement[];
}

/** The placeholder in a move rule label text that becomes the current day at each run. */
export const DATE_TOKEN = "{date}";

/** {date} becomes the current local day, other text passes through. */
export function resolveLabelText(text: string, now: Date): string {
  return text.replaceAll(DATE_TOKEN, dayKey(now));
}

/** Statuses match, and the card owns at least one of the tags. Empty lists match everything. */
export function ruleMatches(condition: RuleCondition, card: Card, tagIdsOf: TagIdsOf): boolean {
  if (condition.statuses.length > 0 && !condition.statuses.includes(card.status)) return false;
  if (condition.tagIds.length > 0) {
    const owned = tagIdsOf(card.id);
    if (!condition.tagIds.some((tagId) => owned.includes(tagId))) return false;
  }
  return true;
}

/** True when the card was last updated the given days or more before now. */
export function isUntouched(card: Card, untouchedDays: number, now: Date): boolean {
  const ageDays = Math.floor((now.getTime() - Date.parse(card.updatedAt)) / 86_400_000);
  return ageDays >= untouchedDays;
}

/** The first enabled rule that matches the card, or null. Rules run in list order.
 * An archived card only matches rules that list "archived", so a broad rule never reaps the archive. */
export function cleanupRuleFor(rules: CleanupRule[], card: Card, tagIdsOf: TagIdsOf, now: Date): CleanupRule | null {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (card.status === "archived" && !rule.statuses.includes("archived")) continue;
    if (!ruleMatches(rule, card, tagIdsOf)) continue;
    if (rule.trigger === "date" && !isUntouched(card, rule.untouchedDays ?? 0, now)) continue;
    return rule;
  }
  return null;
}

/** The cleanup effects for these cards, one entry per matched card, in card order. */
export function planCleanup(rules: CleanupRule[], cards: Card[], tagIdsOf: TagIdsOf, now: Date): CleanupPlan[] {
  const plans: CleanupPlan[] = [];
  for (const card of cards) {
    const rule = cleanupRuleFor(rules, card, tagIdsOf, now);
    if (rule !== null) plans.push({ cardId: card.id, ruleId: rule.id, action: rule.action });
  }
  return plans;
}

/** The move effects of these rules: one plan per rule with cards to park, in reading order.
 * Only free placements take part (frameId null); framed cards stay in their frame.
 * An archived card never moves: it only matches rules that list "archived", like the cleanup.
 * A placement matched by an earlier rule never joins a later plan.
 * triggers: keep only the rules of these kinds (undefined: every rule). Rules stored without
 * a trigger behave as "daily". */
export function planMoves(
  rules: MoveRule[],
  placements: Placement[],
  cardOf: (cardId: string) => Card | undefined,
  tagIdsOf: TagIdsOf,
  now: Date,
  triggers?: MoveTrigger[],
): MovePlan[] {
  const plans: MovePlan[] = [];
  const taken = new Set<string>();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    // Rules stored before the trigger existed behave as daily rules.
    const kind: MoveTrigger = rule.trigger ?? "daily";
    if (triggers !== undefined && !triggers.includes(kind)) continue;
    const targetKind = rule.targetKind ?? "label";
    let labelText = "";
    let frameId: string | null = null;
    let frameTitle = "";
    if (targetKind === "frame") {
      frameId = rule.frameId;
      frameTitle = (rule.frameTitle ?? "").trim();
      // A frame rule without an existing frame and without a name to create parks nothing.
      if ((frameId === null || frameId === "") && frameTitle === "") continue;
    } else {
      labelText = resolveLabelText(rule.labelText, now).trim();
      // A rule without a label text parks nothing.
      if (labelText === "") continue;
    }
    const matched = placements.filter((placement) => {
      if (placement.frameId !== null || taken.has(placement.id)) return false;
      const card = cardOf(placement.cardId);
      if (card === undefined) return false;
      if (card.status === "archived" && !rule.statuses.includes("archived")) return false;
      return ruleMatches(rule, card, tagIdsOf);
    });
    if (matched.length === 0) continue;
    for (const placement of matched) taken.add(placement.id);
    plans.push({ ruleId: rule.id, targetKind, labelText, frameId, frameTitle, placements: readingOrder(matched) });
  }
  return plans;
}

/** How many cards the rule matches now (the Cleanup tab preview). A date rule counts only
 * the cards that satisfy the age, so the count is what a pass would do now. */
export function ruleMatchCount(rule: CleanupRule, cards: Card[], tagIdsOf: TagIdsOf, now: Date): number {
  let count = 0;
  for (const card of cards) {
    if (card.status === "archived" && !rule.statuses.includes("archived")) continue;
    if (!ruleMatches(rule, card, tagIdsOf)) continue;
    if (rule.trigger === "date" && !isUntouched(card, rule.untouchedDays ?? 0, now)) continue;
    count += 1;
  }
  return count;
}

/** How many free placements a move rule would park now (the Cleanup tab preview). */
export function moveMatchCount(
  rule: MoveRule,
  placements: Placement[],
  cardOf: (cardId: string) => Card | undefined,
  tagIdsOf: TagIdsOf,
): number {
  if (!rule.enabled) return 0;
  if ((rule.targetKind ?? "label") === "frame" && (rule.frameId === null || rule.frameId === "") && (rule.frameTitle ?? "").trim() === "") return 0;
  return placements.filter((placement) => {
    if (placement.frameId !== null) return false;
    const card = cardOf(placement.cardId);
    if (card === undefined) return false;
    if (card.status === "archived" && !rule.statuses.includes("archived")) return false;
    return ruleMatches(rule, card, tagIdsOf);
  }).length;
}
