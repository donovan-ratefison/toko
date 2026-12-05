import type { CardQuery, CardStatus } from "@/domain/types";

export type FilterKey = "tag" | "board" | "status" | "after";

export interface ParsedQuery {
  text: string;
  tag?: string;
  board?: string;
  status?: CardStatus;
  after?: string;
}

const STATUSES: readonly string[] = ["draft", "ready", "sent", "archived"];

// A `key:"two words"` token counts as one token; quotes are removed later.
function tokenize(input: string): string[] {
  return input.match(/\w+:"[^"]*"|\S+/g) ?? [];
}

function splitToken(token: string): { key: string; value: string } {
  const match = /^(\w+):(.*)$/.exec(token);
  if (match === null) return { key: "", value: "" };
  const value = match[2];
  const unquoted = value.startsWith('"') && value.endsWith('"') && value.length >= 2
    ? value.slice(1, -1)
    : value;
  return { key: match[1], value: unquoted };
}

function isStatus(value: string): value is CardStatus {
  return STATUSES.includes(value);
}

function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function applyFilter(parsed: ParsedQuery, token: string): boolean {
  const { key, value } = splitToken(token);
  if (key === "" || value === "") return false;
  if (key === "tag") parsed.tag = value;
  else if (key === "board") parsed.board = value;
  else if (key === "status" && isStatus(value)) parsed.status = value;
  else if (key === "after" && isRealDate(value)) parsed.after = value;
  else return false;
  return true;
}

export function parseSearchQuery(input: string): ParsedQuery {
  const parsed: ParsedQuery = { text: "" };
  const words: string[] = [];
  for (const token of tokenize(input)) {
    if (!applyFilter(parsed, token)) words.push(token);
  }
  parsed.text = words.join(" ");
  return parsed;
}

export function removeFilter(input: string, key: FilterKey): string {
  const kept = tokenize(input).filter((token) => splitToken(token).key !== key);
  return kept.join(" ");
}

export function toCardQuery(parsed: ParsedQuery, limit: number): CardQuery {
  const query: CardQuery = { text: parsed.text, limit };
  if (parsed.tag !== undefined) query.tagName = parsed.tag;
  if (parsed.board !== undefined) query.boardName = parsed.board;
  if (parsed.status !== undefined) query.status = parsed.status;
  if (parsed.after !== undefined) query.updatedAfter = `${parsed.after}T00:00:00.000Z`;
  query.includeArchived = parsed.status === "archived";
  return query;
}
