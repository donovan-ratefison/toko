import { newId, nowIso } from "@/domain/ids";
import { TagExistsError, ValidationError } from "@/domain/errors";
import { normalizeTagName } from "@/domain/tags";
import type { TagRepository } from "@/data/repositories";
import type { Tag, TagColor, TagStyle } from "@/domain/types";
import { isEmptyTagStyle } from "@/domain/tag-style";
import { tagOrder } from "@/data/tag-fields";
import { clone, findTagByName, nextTagPosition, requireCard, requireTag, tagsOfCard, type MemoryStore } from "./memory-store";

function byLowerName(a: Tag, b: Tag): number {
  const aName = a.name.toLowerCase();
  const bName = b.name.toLowerCase();
  if (aName === bName) return 0;
  return aName < bName ? -1 : 1;
}

export function createTagRepository(store: MemoryStore): TagRepository {
  async function list(): Promise<Tag[]> {
    return [...store.tags.values()].sort(byLowerName).map(clone);
  }

  async function create(name: string, color: TagColor): Promise<Tag> {
    const normalized = normalizeTagName(name);
    if (normalized === "") throw new ValidationError("Enter a tag name");
    if (findTagByName(store, normalized) !== undefined) throw new TagExistsError(normalized);
    const tag: Tag = { id: newId(), name: normalized, color, createdAt: nowIso(), style: null, favorite: false, position: nextTagPosition(store) };
    store.tags.set(tag.id, tag);
    return clone(tag);
  }

  async function setStyle(id: string, style: TagStyle | null): Promise<Tag> {
    const tag = requireTag(store, id);
    tag.style = style === null || isEmptyTagStyle(style) ? null : clone(style);
    return clone(tag);
  }

  async function setFavorite(id: string, favorite: boolean): Promise<Tag> {
    const tag = requireTag(store, id);
    tag.favorite = favorite;
    return clone(tag);
  }

  async function reorder(ids: string[]): Promise<void> {
    const current = [...store.tags.values()].sort((a, b) => a.position - b.position || byLowerName(a, b) || (a.id < b.id ? -1 : 1));
    for (const [position, id] of tagOrder(current.map((tag) => tag.id), ids).entries()) requireTag(store, id).position = position;
  }

  async function rename(id: string, name: string): Promise<Tag> {
    const tag = requireTag(store, id);
    const normalized = normalizeTagName(name);
    if (normalized === "") throw new ValidationError("Enter a tag name");
    const existing = findTagByName(store, normalized);
    if (existing !== undefined && existing.id !== id) throw new TagExistsError(normalized);
    tag.name = normalized;
    return clone(tag);
  }

  async function setColor(id: string, color: TagColor): Promise<Tag> {
    const tag = requireTag(store, id);
    tag.color = color;
    return clone(tag);
  }

  async function listForCards(cardIds: string[]): Promise<Record<string, Tag[]>> {
    const map: Record<string, Tag[]> = {};
    for (const cardId of cardIds) {
      map[cardId] = tagsOfCard(store, cardId).map(clone);
    }
    return map;
  }

  async function addToCard(cardId: string, tagId: string): Promise<void> {
    requireCard(store, cardId);
    requireTag(store, tagId);
    store.cardTags.add(`${cardId}|${tagId}`);
  }

  async function reorderOnCard(cardId: string, tagIds: string[]): Promise<void> {
    requireCard(store, cardId);
    const current = tagsOfCard(store, cardId).map((tag) => tag.id);
    // The set keeps the insertion order: add the links of the card again in the new order.
    for (const tagId of current) store.cardTags.delete(`${cardId}|${tagId}`);
    for (const tagId of tagOrder(current, tagIds)) store.cardTags.add(`${cardId}|${tagId}`);
  }

  async function removeFromCard(cardId: string, tagId: string): Promise<void> {
    requireCard(store, cardId);
    requireTag(store, tagId);
    store.cardTags.delete(`${cardId}|${tagId}`);
  }

  /** Cards with archivedAt = null per tag; every tag id is a key. */
  async function counts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const tag of store.tags.values()) counts[tag.id] = 0;
    for (const key of store.cardTags) {
      const index = key.indexOf("|");
      const card = store.cards.get(key.slice(0, index));
      if (card === undefined || card.archivedAt !== null) continue;
      const tagId = key.slice(index + 1);
      if (Object.hasOwn(counts, tagId)) counts[tagId] += 1;
    }
    return counts;
  }

  async function remove(id: string): Promise<{ tag: Tag; cardIds: string[] }> {
    const tag = requireTag(store, id);
    const cardIds: string[] = [];
    for (const key of [...store.cardTags]) {
      const index = key.indexOf("|");
      if (key.slice(index + 1) !== id) continue;
      cardIds.push(key.slice(0, index));
      store.cardTags.delete(key);
    }
    store.tags.delete(id);
    return { tag: clone(tag), cardIds };
  }

  async function restore(tag: Tag, cardIds: string[]): Promise<void> {
    // A reorder can give the old position to another tag: move the tags at or after it down by one.
    for (const other of store.tags.values()) if (other.position >= tag.position) other.position += 1;
    store.tags.set(tag.id, clone(tag));
    for (const cardId of cardIds) {
      if (store.cards.has(cardId)) store.cardTags.add(`${cardId}|${tag.id}`);
    }
  }

  return { list, create, setStyle, setFavorite, reorder, rename, setColor, listForCards, addToCard, reorderOnCard, removeFromCard, counts, delete: remove, restore };
}
