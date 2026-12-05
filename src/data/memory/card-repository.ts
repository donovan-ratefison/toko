import { autoTitle, isImageDataUrl } from "@/domain/card";
import { ValidationError } from "@/domain/errors";
import { newId, nowIso } from "@/domain/ids";
import { CARD_HREF } from "@/domain/library-export";
import type { CardRepository, NewCardInput } from "@/data/repositories";
import type { Card, CardKind, CardImage, CardLink, CardMention, CardRevision, CardStatus, Comment, CommentSource, JsonDoc, LinkRelation, RevisionSource, SurfaceColor } from "@/domain/types";
import { createCardSnapshotQueries } from "./card-snapshots";
import { clone, requireCard, requireComment, requireLink, type MemoryStore } from "./memory-store";

export function createCardRepository(store: MemoryStore): CardRepository {
  async function create(input: NewCardInput): Promise<Card> {
    const now = input.createdAt ?? nowIso();
    const card: Card = {
      id: input.id ?? newId(),
      kind: "prompt",
      title: input.title ?? autoTitle(input.bodyMd),
      titleIsAuto: input.title === undefined,
      bodyDoc: structuredClone(input.bodyDoc),
      bodyMd: input.bodyMd,
      status: input.status ?? "draft",
      color: null,
      rating: null,
      remindAt: null,
      origin: input.origin ?? "user",
      createdAt: now,
      updatedAt: now,
      archivedAt: input.status === "archived" ? now : null,
    };
    store.cards.set(card.id, card);
    return clone(card);
  }

  async function get(id: string): Promise<Card | null> {
    const card = store.cards.get(id);
    return card === undefined ? null : clone(card);
  }

  async function setRating(id: string, rating: number | null): Promise<Card> {
    const card = requireCard(store, id);
    card.rating = rating === null || (rating >= 1 && rating <= 5) ? rating : null;
    return clone(card);
  }

  async function setReminder(id: string, remindAt: string | null): Promise<Card> {
    const card = requireCard(store, id);
    card.remindAt = remindAt;
    return clone(card);
  }

  async function listByIds(ids: string[]): Promise<Card[]> {
    return ids.map((id) => clone(requireCard(store, id)));
  }

  async function listExisting(ids: string[]): Promise<Card[]> {
    return ids.flatMap((id) => {
      const card = store.cards.get(id);
      return card === undefined ? [] : [clone(card)];
    });
  }

  async function updateBody(id: string, bodyDoc: JsonDoc, bodyMd: string): Promise<Card> {
    const card = requireCard(store, id);
    const now = nowIso();
    card.bodyDoc = structuredClone(bodyDoc);
    card.bodyMd = bodyMd;
    card.updatedAt = now;
    if (card.titleIsAuto) card.title = autoTitle(bodyMd);
    return clone(card);
  }

  async function setTitle(id: string, title: string | null): Promise<Card> {
    const card = requireCard(store, id);
    const trimmed = title === null ? null : title.trim();
    if (trimmed === null || trimmed === "") {
      card.titleIsAuto = true;
      card.title = autoTitle(card.bodyMd);
    } else {
      card.titleIsAuto = false;
      card.title = trimmed;
    }
    card.updatedAt = nowIso();
    return clone(card);
  }

  async function setStatus(id: string, status: CardStatus): Promise<Card> {
    const card = requireCard(store, id);
    const now = nowIso();
    card.status = status;
    card.archivedAt = status === "archived" ? now : null;
    card.updatedAt = now;
    return clone(card);
  }

  async function setColor(id: string, color: SurfaceColor | null): Promise<Card> {
    const card = requireCard(store, id);
    card.color = color;
    return clone(card);
  }

  /** Newest revision of the card by createdAt, insertion order breaking ties. */
  function newestRevision(cardId: string): CardRevision | undefined {
    let newest: CardRevision | undefined;
    for (const revision of store.revisions.values()) {
      if (revision.cardId !== cardId) continue;
      if (newest === undefined || revision.createdAt >= newest.createdAt) newest = revision;
    }
    return newest;
  }

  async function createRevision(cardId: string, source: RevisionSource, parentId?: string | null): Promise<CardRevision> {
    const card = requireCard(store, cardId);
    const parent = parentId === undefined ? (newestRevision(cardId)?.id ?? null) : parentId;
    const revision = {
      id: newId(),
      cardId,
      title: card.title,
      bodyDoc: structuredClone(card.bodyDoc),
      bodyMd: card.bodyMd,
      source,
      parentId: parent,
      createdAt: nowIso(),
    };
    store.revisions.set(revision.id, revision);
    return clone(revision);
  }

  async function listRevisions(cardId: string): Promise<CardRevision[]> {
    requireCard(store, cardId);
    return [...store.revisions.values()]
      .filter((revision) => revision.cardId === cardId)
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function updateRevision(id: string, data: { title: string; bodyDoc: JsonDoc; bodyMd: string }): Promise<CardRevision> {
    const revision = store.revisions.get(id);
    if (revision === undefined) throw new ValidationError(`card_revision not found: ${id}`);
    revision.title = data.title;
    revision.bodyDoc = structuredClone(data.bodyDoc);
    revision.bodyMd = data.bodyMd;
    revision.createdAt = nowIso();
    return clone(revision);
  }

  async function deleteRevision(id: string, reattachChildrenTo?: string | null): Promise<void> {
    if (store.revisions.get(id) === undefined) throw new ValidationError(`card_revision not found: ${id}`);
    if (reattachChildrenTo !== undefined) {
      for (const revision of store.revisions.values()) {
        if (revision.parentId === id) revision.parentId = reattachChildrenTo;
      }
    }
    store.revisions.delete(id);
  }

  async function setKind(id: string, kind: CardKind): Promise<Card> {
    const card = requireCard(store, id);
    card.kind = kind;
    return clone(card);
  }

  async function listIdsWithBodyText(text: string): Promise<string[]> {
    return [...store.cards.values()].filter((card) => card.bodyMd.includes(text)).map((card) => card.id);
  }

  async function setBodyDoc(id: string, bodyDoc: JsonDoc): Promise<void> {
    requireCard(store, id).bodyDoc = structuredClone(bodyDoc);
  }

  async function listCardsWithRevisions(): Promise<string[]> {
    return [...new Set([...store.revisions.values()].map((revision) => revision.cardId))];
  }

  async function createLink(fromCardId: string, toCardId: string, relation: LinkRelation): Promise<CardLink> {
    requireCard(store, fromCardId);
    requireCard(store, toCardId);
    const link = { id: newId(), fromCardId, toCardId, relation, createdAt: nowIso() };
    store.links.set(link.id, link);
    return clone(link);
  }

  async function deleteLink(id: string): Promise<void> {
    requireLink(store, id);
    store.links.delete(id);
  }

  async function listLinks(cardId: string): Promise<CardLink[]> {
    return [...store.links.values()]
      .filter((link) => link.fromCardId === cardId || link.toCardId === cardId)
      .sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function listLinksForCards(cardIds: string[]): Promise<Record<string, CardLink[]>> {
    const result: Record<string, CardLink[]> = {};
    for (const id of cardIds) result[id] = [];
    const ids = new Set(cardIds);
    for (const link of [...store.links.values()].sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0))) {
      if (ids.has(link.fromCardId)) result[link.fromCardId]?.push(clone(link));
      if (ids.has(link.toCardId) && link.toCardId !== link.fromCardId) result[link.toCardId]?.push(clone(link));
    }
    return result;
  }

  async function listComments(cardId: string): Promise<Comment[]> {
    requireCard(store, cardId);
    return [...store.comments.values()]
      .filter((comment) => comment.cardId === cardId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function addComment(cardId: string, body: string, source?: CommentSource): Promise<Comment> {
    requireCard(store, cardId);
    const comment = { id: newId(), cardId, body, source: source ?? "manual", createdAt: nowIso() };
    store.comments.set(comment.id, comment);
    return clone(comment);
  }

  async function updateComment(id: string, body: string): Promise<Comment> {
    requireComment(store, id);
    const comment = store.comments.get(id)!;
    comment.body = body;
    return clone(comment);
  }

  async function deleteComment(id: string): Promise<void> {
    requireComment(store, id);
    store.comments.delete(id);
  }

  async function restoreComment(comment: Comment): Promise<void> {
    store.comments.set(comment.id, clone(comment));
  }

  async function commentCounts(cardIds: string[]): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const id of cardIds) counts[id] = 0;
    for (const comment of store.comments.values()) {
      if (Object.hasOwn(counts, comment.cardId)) counts[comment.cardId] += 1;
    }
    return counts;
  }

  async function listMentions(cardId: string, includeArchived: boolean): Promise<CardMention[]> {
    const needle = `](${CARD_HREF}${cardId})`;
    const commented = new Set<string>();
    for (const comment of store.comments.values()) {
      if (comment.body.includes(needle)) commented.add(comment.cardId);
    }
    return [...store.cards.values()]
      .filter((card) => card.id !== cardId && (includeArchived || card.archivedAt === null))
      .map((card) => ({ card, inBody: card.bodyMd.includes(needle), inComments: commented.has(card.id) }))
      .filter((mention) => mention.inBody || mention.inComments)
      .sort((a, b) => (a.card.updatedAt > b.card.updatedAt ? -1 : a.card.updatedAt < b.card.updatedAt ? 1 : 0))
      .map(clone);
  }

  async function listImages(cardIds: string[]): Promise<Record<string, CardImage[]>> {
    const result: Record<string, CardImage[]> = {};
    for (const id of cardIds) result[id] = [];
    for (const image of store.images.values()) {
      if (Object.hasOwn(result, image.cardId)) result[image.cardId].push(clone(image));
    }
    for (const images of Object.values(result)) images.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    return result;
  }

  async function listImageIds(cardIds: string[]): Promise<Record<string, string[]>> {
    const result: Record<string, string[]> = {};
    for (const [cardId, images] of Object.entries(await listImages(cardIds))) result[cardId] = images.map((image) => image.id);
    return result;
  }

  async function addImage(cardId: string, dataUrl: string): Promise<CardImage> {
    requireCard(store, cardId);
    if (!isImageDataUrl(dataUrl)) throw new ValidationError("Only images can be added");
    const image: CardImage = { id: newId(), cardId, dataUrl, createdAt: nowIso() };
    store.images.set(image.id, image);
    return clone(image);
  }

  async function deleteImage(id: string): Promise<void> {
    if (!store.images.delete(id)) throw new ValidationError(`image not found: ${id}`);
  }

  async function restoreImage(image: CardImage): Promise<void> {
    store.images.set(image.id, clone(image));
  }

  return { listImages, listImageIds, addImage, deleteImage, restoreImage,
    create,
    get,
    listByIds,
    listExisting,
    updateBody,
    setTitle,
    setStatus,
    setColor,
    setRating,
    setReminder,
    createRevision,
    listRevisions,
    updateRevision,
    deleteRevision,
    listCardsWithRevisions,
    listIdsWithBodyText,
    setBodyDoc,
    setKind,
    createLink,
    deleteLink,
    listLinks,
    listLinksForCards,
    listComments,
    addComment,
    updateComment,
    deleteComment,
    restoreComment,
    commentCounts,
    listMentions,
    ...createCardSnapshotQueries(store),
  };
}
