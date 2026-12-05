// Export and import actions (design 5.4, Transfer section).
import type { StoreContext } from "@/app/context";
import { guard, reload } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { LEGACY_LIBRARY_BODIES } from "@/app/actions/library-robots-seed";
import type { Repositories } from "@/data/repositories";
import { isCardsFile } from "@/domain/card-transfer";
import { markdownAsTyped } from "@/domain/text";
import type { Card, ExportData, Robot } from "@/domain/types";
import { BUILT_IN_ROBOTS, LIBRARY_ROBOTS, type BuiltinRobot } from "@/features/dock/builtins";
import {
  asBoardCopy,
  boardExportFileName,
  boardFileName,
  boardToMarkdown,
  exportFileName,
  isExportData,
} from "@/domain/transfer";

export function createTransferActions(
  ctx: StoreContext,
): Pick<AppState, "exportAll" | "exportBoardMarkdown" | "exportBoardJson" | "importData" | "importBoardCopy"> {
  async function exportAll(): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const data = await repos.transfer.exportAll();
      const content = JSON.stringify(data, null, 2);
      const saved = await ctx.platform.saveTextFile({
        defaultName: exportFileName(new Date()),
        content,
        filterName: "JSON",
        extension: "json",
      });
      if (saved) notify("Data exported");
    });
  }

  async function exportBoardMarkdown(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null || state.board === null) return;
      const content = boardToMarkdown(state.board, state.frames, state.placements, state.cards);
      const saved = await ctx.platform.saveTextFile({
        defaultName: boardFileName(state.board.name),
        content,
        filterName: "Markdown",
        extension: "md",
      });
      if (saved) notify("Board exported");
    });
  }

  async function exportBoardJson(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null || state.board === null) return;
      const data = await state.repos.transfer.exportBoard(state.board.id);
      const content = JSON.stringify(data, null, 2);
      const saved = await ctx.platform.saveTextFile({
        defaultName: boardExportFileName(state.board.name, new Date()),
        content,
        filterName: "JSON",
        extension: "json",
      });
      if (saved) notify("Board exported");
    });
  }

  async function importData(): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const text = await ctx.platform.openTextFile({ filterName: "JSON", extension: "json" });
      if (text === null) return;
      const parsed = parseExport(text);
      if (parsed === null) {
        notify("The file is not a Toko export");
        return;
      }
      // A cards file (change card-transfer): the receive rules, never an overwrite.
      if (isCardsFile(parsed)) {
        const result = await ctx.get().receiveCards(parsed);
        if (result.added + result.copied === 0) notify("These cards are already in Toko");
        return;
      }
      const before = new Set((await repos.robots.all()).map((robot) => robot.cardId));
      const result = await repos.transfer.importAll(parsed);
      await dropSeededDuplicates(repos, before);
      await reload(ctx);
      ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
      announceImport(result.cards, result.boards, result.skipped);
    });
  }

  /** Imports a board file as an independent copy: fresh ids, then the copy opens. */
  async function importBoardCopy(): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      if (repos === null) return;
      const text = await ctx.platform.openTextFile({ filterName: "JSON", extension: "json" });
      if (text === null) return;
      const parsed = parseExport(text);
      if (parsed === null) {
        notify("The file is not a Toko export");
        return;
      }
      const copy = asBoardCopy(parsed);
      const result = await repos.transfer.importAll(copy);
      await reload(ctx);
      ctx.set({ dataEpoch: ctx.get().dataEpoch + 1 });
      const board = copy.boards[0];
      if (board !== undefined) await ctx.get().switchBoard(board.id);
      announceImport(result.cards, result.boards, 0);
    });
  }

  return { exportAll, exportBoardMarkdown, exportBoardJson, importData, importBoardCopy };
}

/**
 * The built-in robot that the seed made this robot from. A built-in robot with a mock transform is
 * the only robot with that transform (no UI sets it). A library robot has none: the key is the
 * library input and the title, the same key as upgradeLibraryRecipes().
 */
function builtinOf(robot: Robot, card: Card): BuiltinRobot | undefined {
  return [...BUILT_IN_ROBOTS, ...LIBRARY_ROBOTS].find((builtin) =>
    builtin.mockTransform !== null
      ? robot.mockTransform === builtin.mockTransform
      : robot.mockTransform === null && robot.inputPolicy === "library" && card.title === builtin.title,
  );
}

/** True when the card is still as the seed made it: built-in body, nothing attached. */
async function isUntouchedSeed(repos: Repositories, card: Card, builtin: BuiltinRobot): Promise<boolean> {
  const body = markdownAsTyped(card.bodyMd).trim();
  const seeded = [builtin.bodyMd, ...(LEGACY_LIBRARY_BODIES[builtin.title] ?? [])];
  if (!seeded.some((text) => markdownAsTyped(text).trim() === body)) return false;
  const snapshot = await repos.cards.snapshot(card.id);
  return [snapshot.placements, snapshot.tagIds, snapshot.comments, snapshot.revisions, snapshot.links, snapshot.boardLinks, snapshot.images]
    .every((rows) => rows.length === 0);
}

/**
 * The seed gives the built-in robots new card ids, so an import from another install adds its
 * copies next to the local ones. The imported copy wins: it holds the edits and the answers of the
 * export. A local copy goes only when it is an untouched seed; its dock items move to the imported copy.
 */
async function dropSeededDuplicates(repos: Repositories, before: Set<string>): Promise<void> {
  const builtins: { robot: Robot; card: Card; builtin: BuiltinRobot }[] = [];
  for (const robot of await repos.robots.all()) {
    const card = await repos.cards.get(robot.cardId);
    const builtin = card === null ? undefined : builtinOf(robot, card);
    if (card !== null && builtin !== undefined) builtins.push({ robot, card, builtin });
  }
  const boards = [...(await repos.boards.list()), ...(await repos.boards.listArchived())];
  for (const local of builtins.filter((entry) => before.has(entry.robot.cardId))) {
    const imported = builtins.find((entry) => !before.has(entry.robot.cardId) && entry.builtin === local.builtin);
    if (imported === undefined || !(await isUntouchedSeed(repos, local.card, local.builtin))) continue;
    for (const board of boards) {
      const items = await repos.dockItems.itemsOfBoard(board.id);
      if (items.some((item) => item.cardId === local.card.id) && !items.some((item) => item.cardId === imported.card.id)) {
        await repos.dockItems.add({ boardId: board.id, cardId: imported.card.id });
      }
    }
    await repos.cards.deleteCard(local.card.id);
  }
}

/** Parses and validates a transfer file. Null: not a Toko export. */
function parseExport(text: string): ExportData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return isExportData(parsed) ? parsed : null;
}

function announceImport(cards: number, boards: number, skipped: number): void {
  let message = `Imported ${cards} cards and ${boards} boards`;
  if (skipped > 0) message += `. ${skipped} items already existed.`;
  notify(message);
}
