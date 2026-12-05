// Library export for the library robots (change library-robots, design 3): the whole library
// as one Markdown text, with the metadata the retrospective recipes need. Pure, no store access.
//
// Layout of the text:
//   # Stats
//   # Boards
//   ## Board: <name>          live boards by sortIndex
//   ### [#id] <title>         free cards, reading order
//   ### Frame: <title>        frames, reading order
//   #### [#id] <title>        cards of the frame, sortIndex then reading order
//   ## Loose cards            cards on no live board, by createdAt
//   ### [#id] <title>
//   # Links
// Each body sits between "<body>" and "</body>" lines, so its own headings do not mix with the
// headings above. An omitted body is the plain line "(body omitted: older than the budget)".
// Boards and frames with no entry and no reference line are not shown.
// Robot recipes and cards tagged bot-answer are not in the export: no entry, stat, link or label.
// Days are the first 10 characters of the ISO strings (UTC), so the text is the same in all time zones.
import { estimateTokens } from "@/ai/compose";
import { readingOrder } from "./layout";
import { markdownAsTyped } from "./text";
import { BOT_ANSWER_TAG, type Card, type CardStatus, type ExportData, type LibraryScope } from "./types";

export interface LibraryExportOptions {
  now: Date;
  scope: LibraryScope;
  /** Over this estimate, the oldest cards keep their title and meta lines only. */
  budgetTokens: number;
}

export interface LibraryExport {
  markdown: string;
  /** Cards in the export, bodies omitted or not. */
  cardCount: number;
  /** estimateTokens() of the markdown. */
  tokens: number;
  /** Short id (without "#") to a human label and the full id of the card, for resolveCardRefs(). */
  labels: Record<string, CardRef>;
}

export interface CardRef {
  label: string;
  cardId: string;
}

export const CARD_HREF = "#card-";

const DAY_MS = 86_400_000;
const STALE_DRAFT_DAYS = 7;
const STATUSES: CardStatus[] = ["draft", "ready", "sent", "archived"];
const ID_LIST_MAX = 20;
const BODY_OMITTED = "(body omitted: older than the budget)";
const LABEL_MAX = 60;

/**
 * The title as typed, without trailing ":", "," or ";", cut at 60 characters. No title: the first
 * 6 words of the body, else emptyLabel ("Untitled card of <day>" by default, so that empty cards stay apart).
 */
export function cardLabel(card: Card, emptyLabel = `Untitled card of ${card.createdAt.slice(0, 10)}`): string {
  const title = markdownAsTyped(card.title).trim().replace(/[\s:,;]+$/, "");
  if (title !== "" && title !== "Untitled") return title.length > LABEL_MAX ? `${title.slice(0, LABEL_MAX).trimEnd()}…` : title;
  const words = markdownAsTyped(card.bodyMd).split(/\s+/).filter(Boolean);
  return words.length === 0 ? emptyLabel : `${words.slice(0, 6).join(" ")}…`;
}

/** The card id of a "#card-<id>" link, else null. */
export function cardIdFromHref(href: string): string | null {
  return href.startsWith(CARD_HREF) && href.length > CARD_HREF.length ? href.slice(CARD_HREF.length) : null;
}

const escapeLabel = (label: string) => label.replace(/[[\]*_\\]/g, "\\$&");

/** The label as written by the model: whitespace collapsed, cut at 60 characters. */
function modelLabel(label: string): string {
  const text = label.replace(/\s+/g, " ").trim();
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX).trimEnd()}…` : text;
}

const REF_ITEM = String.raw`#[0-9a-f]+(?:\|[^\]\n]*?)?`;
const REF = new RegExp(String.raw`\[${REF_ITEM}(?:(?:\s*,\s*|\]\s*\[)${REF_ITEM})*\]`, "gi");

/**
 * Replaces each card citation of a model answer with a link to the card:
 * - [#id|label] gives [label](#card-<id>). An empty label gives the card label.
 *   An unknown id gives the label as plain text.
 * - [#id] gives [card label](#card-<id>). An unknown id keeps the whole bracket as typed.
 * The forms [#a, #b], [#a|x, #b|y] and [#a][#b] give links separated by ", ".
 * Text inside ``` fences does not change.
 */
export function resolveCardRefs(text: string, labels: Record<string, CardRef>): string {
  const resolve = (item: string): string | undefined => {
    const found = /^#([0-9a-f]+)(?:\|([\s\S]*))?$/i.exec(item);
    if (found === null) return undefined;
    const ref = labels[found[1].toLowerCase()];
    const label = modelLabel(found[2] ?? "");
    if (ref === undefined) return label === "" ? undefined : escapeLabel(label);
    return `[${escapeLabel(label === "" ? ref.label : label)}](${CARD_HREF}${ref.cardId})`;
  };
  // Odd parts of the split are the fences.
  return text
    .split(/(```[\s\S]*?(?:```|$))/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(REF, (match) => {
            const resolved = match.slice(1, -1).split(/\s*,\s*(?=#)|\]\s*\[/).map(resolve);
            // One unknown id without label keeps the whole bracket as typed.
            return resolved.every((item) => item !== undefined) ? resolved.join(", ") : match;
          }))
    .join("");
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function countBy(ids: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

function exportedCards(data: ExportData, now: Date, scope: LibraryScope): Card[] {
  const robotIds = new Set((data.robots ?? []).map((robot) => robot.cardId));
  // Robot answers (tag bot-answer, set by a robot or by hand) stay out: robots must not read robots.
  const answerTagIds = new Set(data.tags.filter((tag) => tag.name.toLowerCase() === BOT_ANSWER_TAG.name).map((tag) => tag.id));
  const answerIds = new Set(data.cardTags.filter((row) => answerTagIds.has(row.tagId)).map((row) => row.cardId));
  const since = scope.sinceDays === null ? null : now.getTime() - scope.sinceDays * DAY_MS;
  return data.cards.filter((card) =>
    card.kind === "prompt"
    && !robotIds.has(card.id)
    && !answerIds.has(card.id)
    && (scope.includeArchived || card.status !== "archived")
    && (since === null || Date.parse(card.updatedAt) >= since));
}

export function libraryMarkdown(data: ExportData, options: LibraryExportOptions): LibraryExport {
  const { now, scope, budgetTokens } = options;
  const cards = exportedCards(data, now, scope);
  const byId = new Map(cards.map((card) => [card.id, card]));

  // Short ids come from the end of the id: UUIDv7 ids start with a timestamp, the end is random.
  // 6 hex characters, then 8, 10, ... for all cards until every short id is unique.
  const hex = (id: string) => id.replace(/-/g, "");
  const longest = Math.max(0, ...cards.map((card) => hex(card.id).length));
  let idLength = 6;
  while (idLength < longest && new Set(cards.map((card) => hex(card.id).slice(-idLength))).size < cards.length) idLength += 2;
  const shortId = (id: string) => `#${hex(id).slice(-idLength)}`;

  const tagNames = new Map(data.tags.map((tag) => [tag.id, tag.name]));
  // data.cardTags comes in the order of each card (the transfer export reads card_tag by position).
  const cardTagNames = new Map<string, string[]>();
  for (const row of data.cardTags) {
    const name = tagNames.get(row.tagId);
    if (!byId.has(row.cardId) || name === undefined) continue;
    cardTagNames.set(row.cardId, [...(cardTagNames.get(row.cardId) ?? []), name]);
  }
  const revisions = countBy(data.revisions.map((revision) => revision.cardId));
  const comments = countBy(data.comments.map((comment) => comment.cardId));

  // Placement walk: which card goes where. A card gets its full entry under its first board only.
  type Line = { kind: "heading"; text: string } | { kind: "card"; card: Card; level: string } | { kind: "see"; card: Card; board: string };
  const lines: Line[] = [];
  const placed = new Map<string, string>();
  const boards = data.boards.filter((board) => board.archivedAt === null).sort((a, b) => a.sortIndex - b.sortIndex);
  for (const board of boards) {
    const own = data.placements.filter((placement) => placement.boardId === board.id && byId.has(placement.cardId));
    const frames = data.frames.filter((frame) => frame.boardId === board.id);
    const frameIds = new Set(frames.map((frame) => frame.id));
    const boardLines: Line[] = [];
    const pushCard = (cardId: string, level: string) => {
      const card = byId.get(cardId)!;
      const first = placed.get(cardId);
      if (first === undefined) {
        placed.set(cardId, board.name);
        boardLines.push({ kind: "card", card, level });
      } else {
        boardLines.push({ kind: "see", card, board: first });
      }
    };
    // A frameId with no frame on this board counts as free, so the card is not lost.
    const free = own.filter((placement) => placement.frameId === null || !frameIds.has(placement.frameId));
    for (const placement of readingOrder(free)) pushCard(placement.cardId, "###");
    for (const frame of readingOrder(frames)) {
      const children = own.filter((placement) => placement.frameId === frame.id).sort((a, b) => a.sortIndex - b.sortIndex);
      if (children.length === 0) continue;
      boardLines.push({ kind: "heading", text: `### Frame: ${frame.title}` });
      for (const placement of readingOrder(children)) pushCard(placement.cardId, "####");
    }
    if (boardLines.length > 0) lines.push({ kind: "heading", text: `## Board: ${board.name}` }, ...boardLines);
  }
  const loose = cards
    .filter((card) => !placed.has(card.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (loose.length > 0) {
    lines.push({ kind: "heading", text: "## Loose cards" });
    for (const card of loose) lines.push({ kind: "card", card, level: "###" });
  }

  // Stats.
  const stats: string[] = ["# Stats", "", `- Cards: ${cards.length}`];
  for (const status of STATUSES) {
    const count = cards.filter((card) => card.status === status).length;
    if (count > 0) stats.push(`- ${status}: ${count}`);
  }
  const tagCounts = [...countBy([...cardTagNames.values()].flat())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (tagCounts.length > 0) {
    stats.push("- Tags:");
    for (const [name, count] of tagCounts) stats.push(`  - ${name}: ${count}`);
  }
  // Orphan: no tag and no card link at all (links to cards out of the export count too).
  const linked = new Set(data.links.flatMap((link) => [link.fromCardId, link.toCardId]));
  const orphans = cards.filter((card) => !cardTagNames.has(card.id) && !linked.has(card.id));
  stats.push(`- Orphan cards (no tag, no link): ${orphans.length}${idList(orphans)}`);
  const staleBefore = now.getTime() - STALE_DRAFT_DAYS * DAY_MS;
  const stale = cards.filter((card) => card.status === "draft" && Date.parse(card.updatedAt) <= staleBefore);
  stats.push(`- Drafts untouched ${STALE_DRAFT_DAYS} days or more: ${stale.length}${idList(stale)}`);
  if (scope.sinceDays !== null) {
    const since = now.getTime() - scope.sinceDays * DAY_MS;
    const created = [...countBy(cards.filter((card) => Date.parse(card.createdAt) >= since).map((card) => day(card.createdAt)))]
      .sort((a, b) => a[0].localeCompare(b[0]));
    stats.push(`- Cards created per day, last ${scope.sinceDays} days:`);
    for (const [key, count] of created) stats.push(`  - ${key}: ${count}`);
  }

  function idList(list: Card[]): string {
    if (list.length === 0) return "";
    const more = list.length > ID_LIST_MAX ? `, and ${list.length - ID_LIST_MAX} more` : "";
    return ` (${list.slice(0, ID_LIST_MAX).map((card) => shortId(card.id)).join(", ")}${more})`;
  }

  const links = data.links
    .filter((link) => byId.has(link.fromCardId) && byId.has(link.toCardId))
    .map((link) => `- ${shortId(link.fromCardId)} ${link.relation} ${shortId(link.toCardId)}`);

  function render(withBody: Set<string>): string {
    const blocks: string[] = [stats.join("\n"), "# Boards"];
    for (const line of lines) {
      if (line.kind === "heading") blocks.push(line.text);
      else if (line.kind === "see") blocks.push(`- [${shortId(line.card.id)}] (see ${line.board})`);
      else blocks.push(entry(line.card, line.level, withBody.has(line.card.id)));
    }
    blocks.push(["# Links", ...links].join("\n"));
    return `${blocks.join("\n\n")}\n`;
  }

  /** The body as typed. A line that is only a body delimiter gets a backslash, so it cannot close the body. */
  function bodyText(card: Card): string {
    return markdownAsTyped(card.bodyMd)
      .trimEnd()
      .split("\n")
      .map((line) => (line.trim() === "<body>" || line.trim() === "</body>" ? `\\${line}` : line))
      .join("\n");
  }

  function entry(card: Card, level: string, withBody: boolean): string {
    const tags = cardTagNames.get(card.id);
    const meta = [
      card.status,
      ...(tags ? [`tags: ${tags.join(", ")}`] : []),
      `created ${day(card.createdAt)}`,
      `updated ${day(card.updatedAt)}`,
      `revisions ${revisions.get(card.id) ?? 0}`,
      `comments ${comments.get(card.id) ?? 0}`,
    ].join(" · ");
    const title = `${level} [${shortId(card.id)}] ${card.title || "Untitled"}`;
    if (!withBody) return [title, meta, BODY_OMITTED].join("\n");
    const body = bodyText(card);
    return [title, meta, "<body>", ...(body ? [body] : []), "</body>"].join("\n");
  }

  // Budget fallback: start with every body omitted, then add bodies newest first while under the budget.
  const withBody = new Set<string>();
  let total = estimateTokens(render(withBody));
  const newest = [...cards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  for (const card of newest) {
    total += estimateTokens(bodyText(card));
    if (total > budgetTokens) break;
    withBody.add(card.id);
  }
  const markdown = render(withBody);
  const labels = Object.fromEntries(cards.map((card) => [shortId(card.id).slice(1), { label: cardLabel(card), cardId: card.id }]));
  return { markdown, cardCount: cards.length, tokens: estimateTokens(markdown), labels };
}
