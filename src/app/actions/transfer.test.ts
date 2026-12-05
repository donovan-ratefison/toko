import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { createCommandStack } from "@/app/commands";
import { BUILT_IN_ROBOTS, LIBRARY_ROBOTS } from "@/features/dock/builtins";
import { markdownToDoc } from "@/features/editor/markdown";
import { seedLibraryRobots } from "./library-robots-seed";
import { seedBuiltInRobots } from "./robots";
import { lastToastMessage, makeApp, seedCard, type TestApp, flush, lastToastAction } from "./test-support";
import type { CardsFile } from "@/domain/card-transfer";
import { CARD_INBOX_DIR, OUTBOX_SETTING, cardsFileOf, type PendingSend } from "@/domain/card-transfer";
import { DEFAULT_HERDR_SETTINGS, type HerdrRemoteHost } from "@/domain/herdr";

vi.mock("sonner", () => ({ toast: vi.fn() }));

/** Seeds the built-in robots and the library robots, as at the first start of a fresh install. */
async function seedRobots(app: TestApp): Promise<void> {
  app.platform.robotsSeeded = false;
  app.platform.libraryRobotsSeeded = false;
  const ctx = { set: app.store.setState, get: app.store.getState, platform: app.platform, stack: createCommandStack(), createRepositories: async () => app.repos };
  await seedBuiltInRobots(ctx);
  await seedLibraryRobots(ctx);
}

async function robotTitles(app: TestApp): Promise<string[]> {
  const titles: string[] = [];
  for (const robot of await app.repos.robots.all()) titles.push((await app.repos.cards.get(robot.cardId))?.title ?? "missing card");
  return titles.sort();
}

vi.mock("sonner", () => ({ toast: vi.fn() }));

describe("transfer actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  it("exportAll saves a JSON file and notifies", async () => {
    const { store, repos, platform } = await makeApp();
    await seedCard(repos, "Exported body");
    await store.getState().exportAll();
    expect(platform.savedFiles).toHaveLength(1);
    const file = platform.savedFiles[0];
    expect(file.filterName).toBe("JSON");
    expect(file.extension).toBe("json");
    expect(file.defaultName).toMatch(/^toko-export-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = JSON.parse(file.content) as { app: string; cards: unknown[] };
    expect(parsed.app).toBe("toko");
    expect(parsed.cards).toHaveLength(1);
    expect(lastToastMessage()).toBe("Data exported");
  });

  it("importData rejects a file that is not valid JSON", async () => {
    const { store, platform } = await makeApp();
    platform.openTextFileResult = "{ not json";
    await store.getState().importData();
    expect(lastToastMessage()).toBe("The file is not a Toko export");
  });

  it("importData rejects a file with the wrong structure", async () => {
    const { store, platform } = await makeApp();
    platform.openTextFileResult = JSON.stringify({ app: "other", version: 1 });
    await store.getState().importData();
    expect(lastToastMessage()).toBe("The file is not a Toko export");
  });

  it("importData loads a valid export into an empty store", async () => {
    const source = await makeApp();
    await seedCard(source.repos, "Imported card");
    await source.repos.boards.create("Imported board");
    const data = await source.repos.transfer.exportAll();
    const target = await makeApp();
    target.platform.openTextFileResult = JSON.stringify(data);
    await target.store.getState().importData();
    expect(lastToastMessage()).toBe("Imported 1 cards and 2 boards");
    const hits = await target.store.getState().queryCards({ text: "Imported card" });
    expect(hits).toHaveLength(1);
    expect(target.store.getState().boards.map((board) => board.name)).toContain("Imported board");
  });

  it("importData of the same export twice skips existing items", async () => {
    const source = await makeApp();
    await seedCard(source.repos, "Same card");
    const data = await source.repos.transfer.exportAll();
    const target = await makeApp();
    target.platform.openTextFileResult = JSON.stringify(data);
    await target.store.getState().importData();
    await target.store.getState().importData();
    expect(lastToastMessage()).toBe("Imported 0 cards and 0 boards. 2 items already existed.");
  });

  it("importData into a fresh install keeps one copy of each built-in robot, the imported one", async () => {
    const source = await makeApp();
    await seedRobots(source);
    const weekly = (await source.repos.robots.all()).find((robot) => robot.face === "lucide:calendar-check");
    if (weekly === undefined) throw new Error("no weekly review robot");
    await source.repos.cards.updateBody(weekly.cardId, markdownToDoc("My weekly review"), "My weekly review");
    const data = await source.repos.transfer.exportAll();

    const target = await makeApp();
    await seedRobots(target);
    // A local recipe that the owner edited is never dropped.
    const roast = (await target.repos.robots.all()).find((robot) => robot.mockTransform === "roast");
    if (roast === undefined) throw new Error("no roast robot");
    await target.repos.cards.updateBody(roast.cardId, markdownToDoc("My roast"), "My roast");
    target.platform.openTextFileResult = JSON.stringify(data);
    await target.store.getState().importData();

    const titles = [...BUILT_IN_ROBOTS, ...LIBRARY_ROBOTS].map((builtin) => builtin.title);
    expect(await robotTitles(target)).toEqual([...titles, "Roast me"].sort());
    expect((await target.repos.cards.get(weekly.cardId))?.bodyMd).toBe("My weekly review");
    expect((await target.repos.cards.get(roast.cardId))?.bodyMd).toBe("My roast");
    // The local dock keeps its four robots, now the imported copies (and the edited local roast).
    const robotIds = new Set((await target.repos.robots.all()).map((robot) => robot.cardId));
    const dock = await target.repos.dockItems.itemsOfBoard(target.boardId);
    expect(dock).toHaveLength(4);
    expect(dock.every((item) => robotIds.has(item.cardId))).toBe(true);
  });

  it("exportBoardJson saves the current board as a Toko board file", async () => {
    const { store, repos, platform, boardId } = await makeApp();
    const card = await seedCard(repos, "Shared body", "Shared card");
    await repos.boards.place({ boardId, cardId: card.id, x: 0, y: 0 });
    await store.getState().switchBoard(boardId);
    await store.getState().exportBoardJson();
    expect(platform.savedFiles).toHaveLength(1);
    const file = platform.savedFiles[0];
    expect(file.filterName).toBe("JSON");
    expect(file.extension).toBe("json");
    expect(file.defaultName).toMatch(/^toko-board-default-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = JSON.parse(file.content) as { boards: unknown[] };
    expect(parsed.boards).toHaveLength(1);
    expect(lastToastMessage()).toBe("Board exported");
  });

  it("importBoardCopy opens the board file as an independent copy", async () => {
    const source = await makeApp();
    const card = await seedCard(source.repos, "Shared body", "Shared card");
    await source.repos.boards.place({ boardId: source.boardId, cardId: card.id, x: 0, y: 0 });
    const exported = await source.repos.transfer.exportBoard(source.boardId);
    const target = await makeApp();
    target.platform.openTextFileResult = JSON.stringify(exported);
    await target.store.getState().importBoardCopy();
    expect(lastToastMessage()).toBe("Imported 1 cards and 1 boards");
    const copy = target.store.getState().boards.find((board) => board.id !== target.boardId);
    expect(copy?.name).toBe("Default");
    expect(target.store.getState().board?.id).toBe(copy?.id);
    const hits = await target.store.getState().queryCards({ text: "Shared body" });
    expect(hits).toHaveLength(1);
  });

  it("importBoardCopy rejects a file that is not a Toko export", async () => {
    const { store, platform } = await makeApp();
    platform.openTextFileResult = JSON.stringify({ app: "other", version: 1 });
    await store.getState().importBoardCopy();
    expect(lastToastMessage()).toBe("The file is not a Toko export");
  });
});

// Store tests of the card receive (change card-transfer, design 2.3): receiveCards on the memory repositories,
// checkCardInbox on the fake inbox, and Import data of a cards file.
describe("card transfer", () => {
  let app: TestApp;

  /** A cards file from "Tower" with these local cards. Rows of other cards come with it: the receive drops them. */
  async function cardsFile(cardIds: string[], patch: (file: CardsFile) => void = () => undefined): Promise<CardsFile> {
    const all = await app.repos.transfer.exportAll();
    const file: CardsFile = { ...all, scope: "cards", from: "Tower", cards: all.cards.filter((card) => cardIds.includes(card.id)) };
    patch(file);
    return file;
  }

  async function inboxCardIds(): Promise<string[]> {
    const inbox = await app.repos.boards.ensureInbox();
    return (await app.repos.boards.listPlacements(inbox.id)).map((placement) => placement.cardId);
  }

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
  });

  describe("receiveCards", () => {
    it("adds a new card, skips a same card, copies a changed card, on the Inbox board with notifications", async () => {
      const fresh = await seedCard(app.repos, "Fresh body", "Fresh");
      const same = await seedCard(app.repos, "Same body", "Same");
      const changed = await seedCard(app.repos, "Local body", "Changed");
      const file = await cardsFile([fresh.id, same.id, changed.id], (data) => {
        data.cards = data.cards.map((card) => (card.id === changed.id ? { ...card, bodyMd: "Remote body" } : card));
      });
      await app.repos.cards.deleteCard(fresh.id);

      expect(await app.store.getState().receiveCards(file)).toEqual({ added: 1, copied: 1, same: 1 });

      const placed = await inboxCardIds();
      expect(placed).toHaveLength(2);
      expect(placed).toContain(fresh.id);
      expect(placed).not.toContain(same.id);
      const copyId = placed.find((id) => id !== fresh.id) as string;
      expect(copyId).not.toBe(changed.id);
      expect((await app.repos.cards.get(copyId))?.bodyMd).toBe("Remote body");
      expect((await app.repos.cards.get(changed.id))?.bodyMd).toBe("Local body");

      const received = app.store.getState().notifications.filter((item) => item.kind === "received");
      expect(received.map((item) => item.cardId).sort()).toEqual([fresh.id, copyId].sort());
      expect(received.every((item) => item.sender === "Tower" && item.readAt === null)).toBe(true);
      expect(lastToastMessage()).toBe("2 cards received from Tower");
      lastToastAction()?.onClick();
      expect(app.store.getState().view).toBe("notifications");
    });
  });

  describe("checkCardInbox", () => {
    it("imports a good file and finishes it ok, finishes a bad file not ok with one toast per session", async () => {
      const card = await seedCard(app.repos, "Body", "Invoice");
      const text = JSON.stringify(await cardsFile([card.id]));
      await app.repos.cards.deleteCard(card.id);
      app.platform.cardInbox.files = [
        { name: "good.json", text },
        { name: "bad.json", text: "{\"app\":\"toko\"}" },
      ];

      await app.store.getState().checkCardInbox();
      expect(app.platform.cardInbox.finished).toEqual([
        { name: "good.json", ok: true },
        { name: "bad.json", ok: false },
      ]);
      expect(await inboxCardIds()).toEqual([card.id]);
      expect(lastToastMessage()).toBe("A received file is not a Toko cards file");

      vi.mocked(toast).mockClear();
      app.platform.cardInbox.files = [{ name: "bad-2.json", text: "not json" }];
      await app.store.getState().checkCardInbox();
      expect(app.platform.cardInbox.finished.at(-1)).toEqual({ name: "bad-2.json", ok: false });
      expect(toast).not.toHaveBeenCalled();
    });

    it("a failed import finishes the file not ok with a toast, and never rejects", async () => {
      const card = await seedCard(app.repos, "Body", "Invoice");
      app.platform.cardInbox.files = [{ name: "a.json", text: JSON.stringify(await cardsFile([card.id])) }];
      vi.spyOn(app.repos.transfer, "importAll").mockRejectedValueOnce(new Error("disk full"));
      await app.store.getState().checkCardInbox();
      expect(app.platform.cardInbox.finished).toEqual([{ name: "a.json", ok: false }]);
      expect(lastToastMessage()).toBe("Can't import the received cards: disk full");

      vi.spyOn(app.platform.cardInbox, "take").mockRejectedValueOnce(new Error("no access"));
      vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
      await expect(app.store.getState().checkCardInbox()).resolves.toBeUndefined();
    });

    it("runs one check at a time", async () => {
      const first = app.store.getState().checkCardInbox();
      const second = app.store.getState().checkCardInbox();
      await Promise.all([first, second]);
      expect(app.platform.cardInbox.takes).toBe(1);
      await app.store.getState().checkCardInbox();
      expect(app.platform.cardInbox.takes).toBe(2);
    });
  });

  describe("importData of a cards file", () => {
    it("uses the receive rules", async () => {
      const card = await seedCard(app.repos, "Body", "Invoice");
      const file = await cardsFile([card.id]);
      await app.repos.cards.deleteCard(card.id);
      app.platform.openTextFileResult = JSON.stringify(file);
      await app.store.getState().importData();
      expect(await inboxCardIds()).toEqual([card.id]);

      app.platform.openTextFileResult = JSON.stringify(file);
      await app.store.getState().importData();
      await flush();
      expect(lastToastMessage()).toBe("These cards are already in Toko");
    });
  });

  // Store tests of the card send (change card-transfer, design 3): sendCards and retryCardOutbox on the memory
  // repositories and the fake Herdr transport, and exportCards.
  const TOWER: HerdrRemoteHost = { id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] };
  // The fake transport fails a write to an SSH target with "down" in it (write-failed).
  const DOWN: HerdrRemoteHost = { id: "down", label: "Old box", sshTarget: "box-down", program: "herdr", recentFolders: [] };

  function setHosts(hosts: HerdrRemoteHost[]): void {
    const settings = app.store.getState().settings;
    app.store.setState({ settings: { ...settings, herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: hosts } } });
  }

  async function outbox(): Promise<PendingSend[]> {
    return JSON.parse((await app.repos.appSettings.get(OUTBOX_SETTING)) ?? "[]") as PendingSend[];
  }

  const written = () => app.platform.herdr.control.writtenFiles();
  const decoded = (data: string) => new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)));

  // The receive tests above run with this setup too.
  beforeEach(() => {
    app.platform.cardInbox.host = "Laptop";
    setHosts([TOWER, DOWN]);
  });

  describe("sendCards", () => {
    it("writes a cards file to the inbox of the host, with a toast", async () => {
      const first = await seedCard(app.repos, "Body é", "First");
      const second = await seedCard(app.repos, "Other", "Second");
      await app.store.getState().sendCards([first.id, second.id, "gone"], "tower");

      const [file] = written();
      expect(file.sshTarget).toBe("tower");
      expect(file.path).toMatch(new RegExp(`^/home/me/${CARD_INBOX_DIR}/[0-9a-f-]+\\.json$`));
      const sent = cardsFileOf(decoded(file.data));
      expect(sent).toMatchObject({ scope: "cards", from: "Laptop" });
      expect(sent?.cards.map((card) => card.bodyMd)).toEqual(["Body é", "Other"]);
      expect(lastToastMessage()).toBe("2 cards sent to Tower");
      expect(await outbox()).toEqual([]);
    });

    it("an unreachable host: the send waits in the outbox", async () => {
      const card = await seedCard(app.repos, "Body", "Only");
      await app.store.getState().sendCards([card.id], "down");
      expect(written()).toHaveLength(0);
      expect(await outbox()).toMatchObject([{ hostId: "down", cardIds: [card.id] }]);
      expect(lastToastMessage()).toBe("Old box is not reachable. Toko sends the card when it is back.");
    });
  });

  describe("retryCardOutbox", () => {
    async function queue(hostId: string, cardIds: string[]): Promise<void> {
      const items = [...(await outbox()), { id: `q-${hostId}`, hostId, cardIds, queuedAt: "2026-11-10T10:00:00.000Z" }];
      await app.repos.appSettings.set(OUTBOX_SETTING, JSON.stringify(items));
    }

    it("a host that is back: the send is written and leaves the outbox", async () => {
      const card = await seedCard(app.repos, "Body", "Only");
      await queue("tower", [card.id]);
      await app.store.getState().retryCardOutbox();
      expect(written()).toHaveLength(1);
      expect(await outbox()).toEqual([]);
      expect(lastToastMessage()).toBe("Card sent to Tower");
    });

    it("a removed host or no card left: the send is dropped", async () => {
      const card = await seedCard(app.repos, "Body", "Only");
      await queue("gone-host", [card.id]);
      await queue("tower", ["gone-card"]);
      await app.store.getState().retryCardOutbox();
      expect(written()).toHaveLength(0);
      expect(await outbox()).toEqual([]);
    });
  });
});
