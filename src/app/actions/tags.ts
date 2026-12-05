// Tag actions (design 5.4, rows addTag to setTagColor).
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { TagExistsError } from "@/domain/errors";
import { nextTagColor, normalizeTagName } from "@/domain/tags";
import { defaultStyleForTag, EMPTY_TAG_STYLE, isEmptyTagStyle } from "@/domain/tag-style";
import type { Tag, TagColor, TagStyle } from "@/domain/types";
import {
  applyCleanupEffects,
  applyMoveEffects,
  computeCleanupEffects,
  computeMoveEffects,
  liveTriggerPlans,
  undoCleanupEffects,
  undoMoveEffects,
  type CleanupEffects,
  type LiveTriggerPlans,
  type MoveEffects,
} from "@/app/actions/board-rules";

/** Cards of cardIds that do not have this tag. */
async function cardsWithoutTag(repos: Repositories, cardIds: string[], tagId: string): Promise<string[]> {
  const tagMap = await repos.tags.listForCards(cardIds);
  return cardIds.filter((cardId) => !(tagMap[cardId] ?? []).some((tag) => tag.id === tagId));
}

/** Tag applied to the cards created from the day view (change day-view). */
export const REMINDER_TAG = { name: "reminder", color: "amber" } as const;

/** The tag with this name, or a new one with the given color when missing. A new system tag gets its default style. */
export async function ensureTag(repos: Repositories, name: string, color: TagColor): Promise<Tag> {
  const find = async () => (await repos.tags.list()).find((tag) => tag.name.toLowerCase() === name.toLowerCase());
  const existing = await find();
  if (existing !== undefined) return existing;
  try {
    const created = await repos.tags.create(name, color);
    const style = defaultStyleForTag(created.name);
    return style === null ? created : await repos.tags.setStyle(created.id, style);
  } catch (error) {
    // Two runs that end together can both create the tag: the second one takes the first tag.
    const created = error instanceof TagExistsError ? await find() : undefined;
    if (created === undefined) throw error;
    return created;
  }
}

export function createTagActions(ctx: StoreContext): Pick<AppState, "addTag" | "removeTag" | "renameTag" | "setTagColor" | "deleteTag" | "setTagStyle" | "updateTagStyle" | "setTagFavorite" | "reorderTags" | "reorderCardTags"> {
  async function addTag(cardIds: string[], tagName: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const name = normalizeTagName(tagName);
      if (name === "") {
        notify("Enter a tag name");
        return;
      }
      let tagId: string | null = null;
      let targets: string[] = [];
      // The live move rules ride on this command: a freshly tagged card parks at once
      // under its target label, and one undo reverts the tag and the move (change board-rules).
      let live: LiveTriggerPlans | null = null;
      let cleanupEffects: CleanupEffects | null = null;
      let moveEffects: MoveEffects | null = null;
      const movedList: { placementId: string; title: string }[] = [];
      const command: Command = {
        label: "Add tag",
        run: async () => {
          if (tagId === null) {
            const tags = await repos.tags.list();
            const existing = tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
            tagId = existing !== undefined ? existing.id : (await repos.tags.create(name, nextTagColor(tags.length))).id;
            targets = await cardsWithoutTag(repos, cardIds, tagId);
          }
          for (const cardId of targets) await repos.tags.addToCard(cardId, tagId);
          if (targets.length > 0) {
            live = await liveTriggerPlans(ctx, targets);
            if (live !== null) {
              const cleanup = cleanupEffects ?? (await computeCleanupEffects(repos, live.boardId, live.cleanup));
              cleanupEffects = cleanup;
              await applyCleanupEffects(repos, cleanup);
              const moves = moveEffects ?? (await computeMoveEffects(repos, live.boardId, live.moves, live.heightsOf));
              moveEffects = moves;
              await applyMoveEffects(repos, moves);
              const first = moves.moved[0];
              if (first !== undefined) {
                movedList.push({ placementId: first.placement.id, title: ctx.get().cards[first.placement.cardId]?.title ?? "" });
              }
            }
          }
        },
        undo: async () => {
          if (tagId === null) return;
          if (moveEffects !== null) await undoMoveEffects(repos, moveEffects);
          if (cleanupEffects !== null) await undoCleanupEffects(repos, cleanupEffects);
          for (const cardId of targets) await repos.tags.removeFromCard(cardId, tagId);
        },
      };
      await runCommand(ctx, command);
      const moved = movedList[0];
      if (moved !== undefined) ctx.set({ movedCardRequest: { placementId: moved.placementId, title: moved.title, nonce: Date.now() } });
    });
  }

  async function removeTag(cardIds: string[], tagId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      let targets: string[] = [];
      // Tag ids of each target card before the first run: the undo puts the tag back at its place.
      let orders: Record<string, string[]> = {};
      let live: LiveTriggerPlans | null = null;
      let moveEffects: MoveEffects | null = null;
      const movedList: { placementId: string; title: string }[] = [];
      const command: Command = {
        label: "Remove tag",
        run: async () => {
          if (targets.length === 0) {
            targets = await cardsWithTag(repos, cardIds, tagId);
            orders = tagIdsOfCards(await repos.tags.listForCards(targets));
          }
          for (const cardId of targets) await repos.tags.removeFromCard(cardId, tagId);
          if (targets.length > 0) {
            live = await liveTriggerPlans(ctx, targets);
            if (live !== null) {
              const moves = moveEffects ?? (await computeMoveEffects(repos, live.boardId, live.moves, live.heightsOf));
              moveEffects = moves;
              await applyMoveEffects(repos, moves);
              const first = moves.moved[0];
              if (first !== undefined) {
                movedList.push({ placementId: first.placement.id, title: ctx.get().cards[first.placement.cardId]?.title ?? "" });
              }
            }
          }
        },
        undo: async () => {
          if (moveEffects !== null) await undoMoveEffects(repos, moveEffects);
          for (const cardId of targets) {
            await repos.tags.addToCard(cardId, tagId);
            await repos.tags.reorderOnCard(cardId, orders[cardId] ?? []);
          }
        },
      };
      await runCommand(ctx, command);
      const moved = movedList[0];
      if (moved !== undefined) ctx.set({ movedCardRequest: { placementId: moved.placementId, title: moved.title, nonce: Date.now() } });
    });
  }

  async function renameTag(tagId: string, name: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const tag = (await repos.tags.list()).find((candidate) => candidate.id === tagId);
      if (tag === undefined) return;
      try {
        const command: Command = {
          label: "Rename tag",
          run: async () => {
            await repos.tags.rename(tagId, name);
          },
          undo: async () => {
            await repos.tags.rename(tagId, tag.name);
          },
        };
        await runCommand(ctx, command);
      } catch (error) {
        if (error instanceof TagExistsError) {
          notify(`A tag named "${name}" already exists`);
          return;
        }
        throw error;
      }
    });
  }

  async function setTagColor(tagId: string, color: TagColor): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const tag = (await repos.tags.list()).find((candidate) => candidate.id === tagId);
      if (tag === undefined) return;
      const command: Command = {
        label: "Set tag color",
        run: async () => {
          await repos.tags.setColor(tagId, color);
        },
        undo: async () => {
          await repos.tags.setColor(tagId, tag.color);
        },
      };
      await runCommand(ctx, command);
    });
  }

  /** A library filter on the deleted tag goes back to all tags. */
  async function deleteTag(tagId: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      let removed: { tag: Tag; cardIds: string[] } | null = null;
      const command: Command = {
        label: "Delete tag",
        run: async () => {
          const result = await repos.tags.delete(tagId);
          // Redo deletes again; undo always restores what the first run removed.
          removed ??= result;
        },
        undo: async () => {
          if (removed !== null) await repos.tags.restore(removed.tag, removed.cardIds);
        },
      };
      await runCommand(ctx, command);
      const selected = ctx.get().libraryFilter.tagIds;
      if (selected.includes(tagId)) ctx.get().setLibraryFilter({ tagIds: selected.filter((id) => id !== tagId) });
      notify("Tag deleted", undoAction(ctx));
    });
  }

  // One queue for the style, order and favorite actions: each action reads the values that the action before it wrote.
  let tagQueue: Promise<void> = Promise.resolve();
  function queued(fn: () => Promise<void>): Promise<void> {
    // guard never rejects, so one failed action does not stop the queue.
    tagQueue = tagQueue.then(() => guard(ctx, fn));
    return tagQueue;
  }

  /** Writes next(current style) as one "Change tag style" command. No command when the style does not change. */
  async function changeStyle(tagId: string, next: (current: TagStyle) => TagStyle | null): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    const read = async () => (await repos.tags.list()).find((candidate) => candidate.id === tagId);
    const tag = await read();
    if (tag === undefined || sameStyle(next(tag.style ?? EMPTY_TAG_STYLE), tag.style)) return;
    // Read on the first run, so the undo restores the value just before this command.
    let before: Tag | undefined;
    let style: TagStyle | null = null;
    const command: Command = {
      label: "Change tag style",
      run: async () => {
        if (before === undefined) {
          before = (await read()) ?? tag;
          style = next(before.style ?? EMPTY_TAG_STYLE);
        }
        await repos.tags.setStyle(tagId, style);
      },
      undo: async () => {
        await repos.tags.setStyle(tagId, before?.style ?? null);
      },
    };
    await runCommand(ctx, command);
  }

  function setTagStyle(tagId: string, style: TagStyle | null): Promise<void> {
    return queued(() => changeStyle(tagId, () => style));
  }

  function updateTagStyle(tagId: string, patch: Partial<TagStyle>): Promise<void> {
    return queued(() => changeStyle(tagId, (current) => ({ ...current, ...patch })));
  }

  function setTagFavorite(tagId: string, favorite: boolean): Promise<void> {
    return queued(async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      await repos.tags.setFavorite(tagId, favorite);
      ctx.set({ tags: await repos.tags.list() });
    });
  }

  function reorderTags(ids: string[]): Promise<void> {
    return queued(async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const order = async () =>
        (await repos.tags.list())
          .sort((a, b) => a.position - b.position || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
          .map((tag) => tag.id);
      if ((await order()).join() === ids.join()) return;
      let previous: string[] | undefined;
      const command: Command = {
        label: "Reorder tags",
        run: async () => {
          previous ??= await order();
          await repos.tags.reorder(ids);
        },
        undo: async () => {
          if (previous !== undefined) await repos.tags.reorder(previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  function reorderCardTags(cardId: string, tagIds: string[]): Promise<void> {
    return queued(async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const order = async () => tagIdsOfCards(await repos.tags.listForCards([cardId]))[cardId];
      if ((await order()).join() === tagIds.join()) return;
      let previous: string[] | undefined;
      const command: Command = {
        label: "Reorder card tags",
        run: async () => {
          previous ??= await order();
          await repos.tags.reorderOnCard(cardId, tagIds);
        },
        undo: async () => {
          if (previous !== undefined) await repos.tags.reorderOnCard(cardId, previous);
        },
      };
      await runCommand(ctx, command);
    });
  }

  return { addTag, removeTag, renameTag, setTagColor, deleteTag, setTagStyle, updateTagStyle, setTagFavorite, reorderTags, reorderCardTags };
}

function tagIdsOfCards(tagMap: Record<string, Tag[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(tagMap).map(([cardId, tags]) => [cardId, tags.map((tag) => tag.id)]));
}

/** Same stored value: an empty style is null, and the key order does not count. */
function sameStyle(a: TagStyle | null, b: TagStyle | null): boolean {
  const stored = (style: TagStyle | null) => JSON.stringify(style === null || isEmptyTagStyle(style) ? null : { ...EMPTY_TAG_STYLE, ...style });
  return stored(a) === stored(b);
}

/** Cards of cardIds that have this tag. */
async function cardsWithTag(repos: Repositories, cardIds: string[], tagId: string): Promise<string[]> {
  const tagMap = await repos.tags.listForCards(cardIds);
  return cardIds.filter((cardId) => (tagMap[cardId] ?? []).some((tag) => tag.id === tagId));
}
