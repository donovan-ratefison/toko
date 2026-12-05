// Read-only queries (design 5.4, Queries section).
import type { StoreContext } from "@/app/context";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState, CardDetails } from "@/app/state";
import type { AIRun, CardMention, CardQuery, SearchHit } from "@/domain/types";
import { EMPTY_DOC } from "@/domain/card";
import type { Card } from "@/domain/types";

function emptyDetails(cardId: string): CardDetails {
  const card: Card = {
    id: cardId,
    kind: "prompt",
    title: "",
    titleIsAuto: true,
    bodyDoc: EMPTY_DOC,
    bodyMd: "",
    status: "draft",
    color: null,
    rating: null,
    remindAt: null,
    createdAt: "",
    updatedAt: "",
    archivedAt: null,
  };
  return { summary: { card, tags: [], boardIds: [], commentCount: 0 }, comments: [], revisions: [], links: [], images: [] };
}

export function createQueryActions(ctx: StoreContext): Pick<AppState, "queryCards" | "getCardDetails" | "listMentions" | "listRuns"> {
  async function queryCards(query: CardQuery): Promise<SearchHit[]> {
    const repos = ctx.get().repos;
    if (repos === null) return [];
    try {
      return await repos.search.query(query);
    } catch (error) {
      notify(errorText(error));
      return [];
    }
  }

  async function getCardDetails(cardId: string): Promise<CardDetails> {
    const repos = ctx.get().repos;
    if (repos === null) return emptyDetails(cardId);
    try {
      return await loadDetails(repos, cardId);
    } catch (error) {
      notify(errorText(error));
      return emptyDetails(cardId);
    }
  }

  async function listMentions(cardId: string, includeArchived: boolean): Promise<CardMention[]> {
    const repos = ctx.get().repos;
    if (repos === null) return [];
    try {
      return await repos.cards.listMentions(cardId, includeArchived);
    } catch (error) {
      notify(errorText(error));
      return [];
    }
  }

  async function listRuns(): Promise<AIRun[]> {
    const repos = ctx.get().repos;
    if (repos === null) return [];
    try {
      return await repos.runs.list();
    } catch (error) {
      notify(errorText(error));
      return [];
    }
  }

  return { queryCards, getCardDetails, listMentions, listRuns };
}

async function loadDetails(repos: NonNullable<AppState["repos"]>, cardId: string): Promise<CardDetails> {
  const card = await repos.cards.get(cardId);
  if (card === null) return emptyDetails(cardId);
  const [tagMap, placements, comments, revisions, links, imagesByCard, counts, archived] = await Promise.all([
    repos.tags.listForCards([cardId]),
    repos.boards.listPlacementsForCards([cardId]),
    repos.cards.listComments(cardId),
    repos.cards.listRevisions(cardId),
    repos.cards.listLinks(cardId),
    repos.cards.listImages([cardId]),
    repos.cards.commentCounts([cardId]),
    repos.boards.listArchived(),
  ]);
  const archivedIds = new Set(archived.map((board) => board.id));
  const boardIds: string[] = [];
  for (const placement of placements) {
    if (!archivedIds.has(placement.boardId) && !boardIds.includes(placement.boardId)) boardIds.push(placement.boardId);
  }
  return {
    summary: { card, tags: tagMap[cardId] ?? [], boardIds, commentCount: counts[cardId] ?? 0 },
    comments,
    revisions,
    links,
    images: imagesByCard[cardId] ?? [],
  };
}
