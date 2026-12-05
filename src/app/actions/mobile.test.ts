// Store tests of mobile access (change mobile-access, design 2.3): the server, the pairing, the paired phones and the
// relay actions, on the fake platform and the fake Herdr.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend } from "@/domain/herdr";
import { MOBILE_DEVICES_SETTING, MOBILE_LIMITS, PAIRING_TTL_MS, type MobileAction } from "@/domain/mobile";
import type { ModInfo } from "@/domain/mods";
import { loadMobileDevices } from "@/app/actions/mobile";
import type { StoreContext } from "@/app/context";
import { FOLLOW_UP_LABEL } from "@/herdr/thread";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const CARD_ID = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7b";
const OTHER_ID = "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7c";

let app: TestApp;
let nextId = 1;

/** Runs a relay request and returns its answer (status, parsed body). */
async function call(action: MobileAction, body: unknown, deviceId: string | null = null) {
  const id = nextId++;
  await app.store.getState().handleMobileRequest({ id, action, body: typeof body === "string" ? body : JSON.stringify(body), deviceId });
  const reply = app.platform.mobile.replies.find((item) => item.id === id);
  if (reply === undefined) throw new Error("no reply");
  return { status: reply.status, body: JSON.parse(reply.body) };
}

async function inboxId(): Promise<string> {
  return (await app.repos.boards.ensureInbox()).id;
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

/** A card on the board, sent to impl-invoice (w1:p1), with its reply card. */
async function repliedCard(): Promise<{ sourceId: string; replyId: string }> {
  const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
  const sent = (): CardSend | undefined => app.store.getState().cardSends[card.id];
  await until(() => sent()?.replyCardId != null);
  return { sourceId: card.id, replyId: sent()?.replyCardId as string };
}

beforeEach(async () => {
  vi.mocked(toast).mockClear();
  app = await makeApp();
  await app.store.getState().refreshHerdr();
});

describe("mobile access: server and pairing", () => {
  it("starts on the detected address, pairs a code, cancels it", async () => {
    await app.store.getState().startMobileAccess();
    expect(app.store.getState().mobileStatus).toEqual({ kind: "running", url: "https://10.8.0.2:8765" });
    expect(app.platform.mobile.running).toEqual({ address: "10.8.0.2", port: 8765, mode: "direct" });

    const before = Date.now();
    await app.store.getState().startMobilePairing();
    const pairing = app.store.getState().mobilePairing;
    expect(pairing?.url).toMatch(/^https:\/\/10\.8\.0\.2:8765\/#pair=[0-9a-f]{32}$/);
    expect(pairing?.qrSvg).toContain("<svg");
    expect(pairing?.expiresAt).toBeGreaterThanOrEqual(before + PAIRING_TTL_MS);
    expect(app.platform.mobile.auth?.pairing?.code).toBe(pairing?.url.split("#pair=")[1]);

    await app.store.getState().cancelMobilePairing();
    expect(app.store.getState().mobilePairing).toBeNull();
    expect(app.platform.mobile.auth?.pairing).toBeNull();
  });

  it("tunnel mode listens on 127.0.0.1 and pairs with the public address", async () => {
    const mobile = { ...app.store.getState().settings.mobile, mode: "tunnel" as const, address: "10.8.0.2", publicUrl: "https://toko.tail1234.ts.net" };
    app.store.setState({ settings: { ...app.store.getState().settings, mobile } });
    await app.store.getState().startMobileAccess();
    expect(app.platform.mobile.running).toEqual({ address: "127.0.0.1", port: 8765, mode: "tunnel" });
    expect(app.store.getState().mobileStatus).toEqual({ kind: "running", url: "https://toko.tail1234.ts.net" });
    await app.store.getState().startMobilePairing();
    expect(app.store.getState().mobilePairing?.url).toMatch(/^https:\/\/toko\.tail1234\.ts\.net\/#pair=[0-9a-f]{32}$/);
    expect(app.store.getState().mobilePairing?.qrSvg).toContain("https://toko.tail1234.ts.net/#pair=");
    // An invalid public address does not start the server.
    await app.store.getState().stopMobileAccess();
    app.store.setState({ settings: { ...app.store.getState().settings, mobile: { ...mobile, publicUrl: "http://toko.example.com" } } });
    await app.store.getState().startMobileAccess();
    expect(app.platform.mobile.running).toBeNull();
    expect(app.store.getState().mobileStatus).toEqual({ kind: "error", message: "Type the public HTTPS address of the tunnel." });
  });

  it("a phone not seen for 30 days is removed at load and by the daily prune", async () => {
    const day = 24 * 60 * 60 * 1000;
    const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
    const device = (id: string, pairedAt: string, lastSeenAt: string | null) => ({ id, name: id, token: `t-${id}`, pairedAt, lastSeenAt });
    const devices = [device("seen", ago(90), ago(29)), device("gone", ago(90), ago(31)), device("new", ago(29), null), device("never", ago(31), null)];
    await app.repos.appSettings.set(MOBILE_DEVICES_SETTING, JSON.stringify(devices));
    await loadMobileDevices({ get: app.store.getState, set: app.store.setState, platform: app.platform } as unknown as StoreContext);
    expect(app.store.getState().mobileDevices.map((item) => item.id)).toEqual(["seen", "new"]);
    expect(JSON.parse((await app.repos.appSettings.get(MOBILE_DEVICES_SETTING)) ?? "[]").map((item: { id: string }) => item.id)).toEqual(["seen", "new"]);

    app.store.setState({ mobileDevices: [device("seen", ago(90), ago(29)), device("old", ago(90), ago(30))] });
    await app.store.getState().pruneMobileDevices();
    expect(app.store.getState().mobileDevices.map((item) => item.id)).toEqual(["seen"]);
    expect(app.platform.mobile.auth?.devices).toEqual([{ id: "seen", token: "t-seen" }]);
  });

  it("pair saves the device with a 64 hex token, clears the pairing and shows a toast", async () => {
    await app.store.getState().startMobileAccess();
    await app.store.getState().startMobilePairing();
    const answer = await call("pair", { code: "c0de", deviceName: "  Pixel 8  " });
    expect(answer.status).toBe(200);
    expect(answer.body.token).toMatch(/^[0-9a-f]{64}$/);
    const [device] = app.store.getState().mobileDevices;
    expect(device).toMatchObject({ id: answer.body.deviceId, name: "Pixel 8", token: answer.body.token, lastSeenAt: null });
    expect(JSON.parse((await app.repos.appSettings.get(MOBILE_DEVICES_SETTING)) ?? "[]")).toEqual([device]);
    expect(app.platform.mobile.auth).toEqual({ devices: [{ id: device.id, token: device.token }], pairing: null });
    expect(app.store.getState().mobilePairing).toBeNull();
    expect(lastToastMessage()).toBe("Phone paired: Pixel 8");
    // A missing or too long name is "Phone".
    expect((await call("pair", { code: "c0de", deviceName: "x".repeat(61) })).status).toBe(200);
    expect(app.store.getState().mobileDevices[1].name).toBe("Phone");
  });

  it("revoke removes the device and its token; rename keeps the token", async () => {
    const first = (await call("pair", { deviceName: "Phone A" })).body.deviceId as string;
    const second = (await call("pair", { deviceName: "Phone B" })).body.deviceId as string;
    await app.store.getState().renameMobileDevice(second, " Tablet ");
    expect(app.store.getState().mobileDevices.map((device) => device.name)).toEqual(["Phone A", "Tablet"]);
    await app.store.getState().revokeMobileDevice(first);
    expect(app.store.getState().mobileDevices.map((device) => device.id)).toEqual([second]);
    expect(app.platform.mobile.auth?.devices.map((device) => device.id)).toEqual([second]);
    expect(JSON.parse((await app.repos.appSettings.get(MOBILE_DEVICES_SETTING)) ?? "[]")).toHaveLength(1);
  });
});

describe("mobile access: relay actions", () => {
  it("rejects a bad body with 400 and a readable text", async () => {
    expect(await call("capture", "{not json")).toEqual({ status: 400, body: { error: "The request is not valid JSON." } });
    expect((await call("capture", "[]")).status).toBe(400);
    expect(await call("capture", {})).toEqual({ status: 400, body: { error: "The request has no card list." } });
    const many = Array.from({ length: MOBILE_LIMITS.maxCardsPerCapture + 1 }, () => ({ id: CARD_ID, body: "x", createdAt: "2026-10-27T10:00:00Z" }));
    expect(await call("capture", { cards: many })).toEqual({ status: 400, body: { error: "Send at most 50 cards at a time." } });
    expect((await call("reply", { id: "1", afterCardId: CARD_ID, body: "Hi" })).body).toEqual({ error: "The card id is not a UUID." });
    expect((await call("send", { cardId: CARD_ID })).body).toEqual({ error: "The request has no agent." });
    expect((await call("thread", "")).body).toEqual({ error: "The request has no card id." });
  });

  it("capture: a bad card is an error of this card only", async () => {
    const answer = await call("capture", {
      cards: [
        { id: "not-a-uuid", body: "Hello", createdAt: "2026-10-27T10:00:00Z" },
        { id: CARD_ID, body: "   ", createdAt: "2026-10-27T10:00:00Z" },
        { id: OTHER_ID, body: "Kept", createdAt: "2026-10-27T10:00:00Z" },
      ],
    });
    expect(answer).toEqual({
      status: 200,
      body: {
        results: [
          { id: "not-a-uuid", status: "error", queued: false, error: "The card id is not a UUID." },
          { id: CARD_ID, status: "error", queued: false, error: "The card is empty." },
          { id: OTHER_ID, status: "created", queued: false },
        ],
      },
    });
    expect(await app.repos.cards.get(CARD_ID)).toBeNull();
  });

  it("capture creates the card with its id and date in the Inbox; a second push says exists", async () => {
    const card = { id: CARD_ID, body: "Call the bank", createdAt: "2026-10-27T10:00:00+03:00" };
    expect((await call("capture", { cards: [card] })).body).toEqual({ results: [{ id: CARD_ID, status: "created", queued: false }] });
    expect(await app.repos.cards.get(CARD_ID)).toMatchObject({ bodyMd: "Call the bank", origin: "user", createdAt: "2026-10-27T07:00:00.000Z" });
    const placements = await app.repos.boards.listPlacements(await inboxId());
    expect(placements.filter((placement) => placement.cardId === CARD_ID)).toHaveLength(1);
    expect((await call("capture", { cards: [card] })).body).toEqual({ results: [{ id: CARD_ID, status: "exists", queued: false }] });
    expect((await app.repos.boards.listPlacements(await inboxId())).filter((placement) => placement.cardId === CARD_ID)).toHaveLength(1);
  });

  it("send queues an existing card; an unknown card is 404, a gone agent 409", async () => {
    expect(await call("send", { cardId: CARD_ID, hostId: LOCAL_HOST_ID, paneId: "w1:p1" })).toEqual({
      status: 404,
      body: { error: "This card is not on the desktop yet." },
    });
    const card = await seedCard(app.repos, "Review the PR");
    expect(await call("send", { cardId: card.id, hostId: LOCAL_HOST_ID, paneId: "w7:p9" })).toEqual({
      status: 409,
      body: { error: "This agent is not available." },
    });
    expect(await call("send", { cardId: card.id, hostId: LOCAL_HOST_ID, paneId: "w1:p1" })).toEqual({ status: 200, body: { ok: true } });
    expect(app.store.getState().herdrQueue).toMatchObject([{ cardId: card.id, scheduleMode: "idle", paneId: "w1:p1" }]);
  });

  it("reply makes a follow-up card with its arrow and queues it; the same id twice makes one card", async () => {
    const { replyId } = await repliedCard();
    const request = { id: CARD_ID, afterCardId: replyId, body: "Also check the taxes" };
    expect(await call("reply", request)).toEqual({ status: 200, body: { cardId: CARD_ID, queued: true } });
    expect(await app.repos.cards.get(CARD_ID)).toMatchObject({ bodyMd: "Also check the taxes", origin: "user" });
    const links = await app.repos.boards.listBoardLinks(app.boardId);
    expect(links.filter((link) => link.toCardId === CARD_ID)).toMatchObject([{ fromCardId: replyId, style: "arrow", label: FOLLOW_UP_LABEL }]);
    expect(app.store.getState().herdrQueue).toMatchObject([{ cardId: CARD_ID, paneId: "w1:p1", scheduleMode: "idle", boardId: app.boardId }]);
    const thread = (await call("thread", { cardId: replyId })).body;
    expect(thread.messages).toHaveLength(3);
    expect(thread.messages[2]).toMatchObject({ cardId: CARD_ID, role: "You", side: "you" });
    expect(thread.pending).toBe(true);

    expect(await call("reply", request)).toEqual({ status: 200, body: { cardId: CARD_ID, queued: false } });
    expect(app.store.getState().herdrQueue).toHaveLength(1);
    expect((await app.repos.boards.listPlacements(app.boardId)).filter((placement) => placement.cardId === CARD_ID)).toHaveLength(1);
  });

  it("reply: no Clear context first by default (a follow-up), clearFirst and at on request, bad fields 400", async () => {
    expect(app.store.getState().settings.herdr.clearNewTopics).toBe(true);
    const { replyId } = await repliedCard();
    expect((await call("reply", { id: CARD_ID, afterCardId: replyId, body: "Also the taxes" })).status).toBe(200);
    expect(app.store.getState().herdrQueue).toMatchObject([{ cardId: CARD_ID, clearFirst: false, scheduleMode: "idle" }]);

    const at = new Date(Date.now() + 3_600_000).toISOString();
    expect((await call("reply", { id: OTHER_ID, afterCardId: CARD_ID, body: "And the dates", clearFirst: true, at })).status).toBe(200);
    expect(app.store.getState().herdrQueue.find((send) => send.cardId === OTHER_ID)).toMatchObject({ clearFirst: true, scheduleMode: "time", scheduledAt: at });

    const bad = { id: "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7d", afterCardId: replyId, body: "x" };
    expect(await call("reply", { ...bad, clearFirst: "yes" })).toEqual({ status: 400, body: { error: "The clearFirst field must be true or false." } });
    expect(await call("reply", { ...bad, at: "tomorrow" })).toEqual({ status: 400, body: { error: "The at field must be an ISO date." } });
    expect(await call("reply", { ...bad, at: "2020-01-01T00:00:00Z" })).toEqual({ status: 400, body: { error: "This time has passed. Pick a later time." } });
    expect(await app.repos.cards.get(bad.id)).toBeNull();
  });

  it("message: a follow-up of the newest conversation of the agent, without Clear context first", async () => {
    const { sourceId, replyId } = await repliedCard();
    const answer = await call("message", { hostId: LOCAL_HOST_ID, paneId: "w1:p1", body: "Also check the taxes" });
    expect(answer).toEqual({ status: 200, body: { cardId: expect.any(String), queued: true, threadCardId: sourceId } });
    const { cardId } = answer.body;
    const links = await app.repos.boards.listBoardLinks(app.boardId);
    expect(links.filter((link) => link.toCardId === cardId)).toMatchObject([{ fromCardId: replyId, style: "arrow", label: FOLLOW_UP_LABEL }]);
    expect(app.store.getState().herdrQueue).toMatchObject([{ cardId, clearFirst: false, paneId: "w1:p1" }]);
  });

  it("message: an empty text, a bad field or no agent is 400; a gone agent is 404", async () => {
    const agent = { hostId: LOCAL_HOST_ID, paneId: "w1:p3" };
    expect(await call("message", { ...agent, body: "  " })).toEqual({ status: 400, body: { error: "Write a message." } });
    expect(await call("message", { hostId: LOCAL_HOST_ID, body: "Hi" })).toEqual({ status: 400, body: { error: "The body needs a hostId and a paneId." } });
    expect(await call("message", { ...agent, body: "Hi", clearFirst: "yes" })).toEqual({ status: 400, body: { error: "The clearFirst field must be true or false." } });
    expect(await call("message", { hostId: LOCAL_HOST_ID, paneId: "w7:p9", body: "Hi" })).toEqual({ status: 404, body: { error: "This agent is gone." } });
    expect(app.store.getState().herdrQueue).toEqual([]);
  });
});

describe("mobile access: round 2 (boards, cards, board of a capture, agent status)", () => {
  /** A board with these cards placed on it. */
  async function boardWith(name: string, bodies: string[]): Promise<{ boardId: string; cardIds: string[] }> {
    const board = await app.repos.boards.create(name);
    const cardIds: string[] = [];
    for (const [index, body] of bodies.entries()) {
      const card = await seedCard(app.repos, body);
      await app.repos.boards.place({ boardId: board.id, cardId: card.id, x: index * 300, y: 0 });
      cardIds.push(card.id);
    }
    return { boardId: board.id, cardIds };
  }

  it("cards: text search, board filter and limit; a bad request is 400", async () => {
    const work = await boardWith("Work", ["Fix the invoice total", "Call the bank"]);
    await boardWith("Home", ["Buy bread"]);
    const found = (await call("cards", { text: "invoice" })).body.cards;
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ id: work.cardIds[0], status: expect.any(String), origin: "user", tags: [], boardIds: [work.boardId] });
    expect(found[0].excerpt).toContain("invoice");
    const onBoard = (await call("cards", { text: "", boardId: work.boardId })).body.cards;
    expect(onBoard.map((card: { id: string }) => card.id).sort()).toEqual([...work.cardIds].sort());
    expect((await call("cards", { text: "", boardId: work.boardId, limit: 1 })).body.cards).toHaveLength(1);

    expect(await call("cards", { text: "", limit: 0 })).toEqual({ status: 400, body: { error: "The limit must be a number from 1 to 100." } });
    expect((await call("cards", { text: "", limit: 101 })).status).toBe(400);
    expect((await call("cards", { text: "", limit: 2.5 })).status).toBe(400);
    expect(await call("cards", { text: "x".repeat(201) })).toEqual({ status: 400, body: { error: "The search text is longer than 200 characters." } });
    expect((await call("cards", { text: "", boardId: "" })).status).toBe(400);
  });
});

describe("mobile access: view mods (card, mods, undo of a mod capture)", () => {
  const modInfo = (id: string, patch: Partial<ModInfo> = {}): ModInfo => ({
    id,
    name: id,
    version: "",
    kind: "view",
    entry: "index.html",
    description: "",
    permissions: ["read"],
    commands: [],
    phone: true,
    immersive: false,
    cardTag: null,
    window: null,
    error: null,
    ...patch,
  });

  it("card: the Markdown, the status and the tags; an unknown id is 404, no id 400", async () => {
    const card = await seedCard(app.repos, "Fix the **total**", "Invoice");
    const tag = await app.repos.tags.create("bug", "rose");
    await app.repos.tags.addToCard(card.id, tag.id);
    expect(await call("card", { id: card.id })).toEqual({
      status: 200,
      body: { id: card.id, title: "Invoice", body: "Fix the **total**", status: card.status, tags: [{ name: "bug", color: "rose" }], updatedAt: card.updatedAt },
    });
    expect(await call("card", { id: CARD_ID })).toEqual({ status: 404, body: { error: "This card does not exist." } });
    expect(await call("card", {})).toEqual({ status: 400, body: { error: "The request has no card id." } });
    const read = await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read"] }, { type: "toko:request", id: 1, action: "card", body: { id: card.id } });
    expect(read).toMatchObject({ status: 200, body: { id: card.id } });
  });

  it("mods: the active view mod for the phone, with its permissions; never for a mod", async () => {
    app.platform.mods.list = async () => ({
      dir: "/mods",
      mods: [modInfo("board", { permissions: ["read", "write"] }), modInfo("desk", { phone: false }), modInfo("ring", { kind: "overlay" })],
    });
    expect(await call("mods", "")).toEqual({ status: 200, body: { mods: [] } });
    for (const [id, expected] of [
      ["board", [{ id: "board", name: "board", entry: "index.html", permissions: ["read", "write"] }]],
      ["desk", []],
      ["ring", []],
      ["gone", []],
    ] as const) {
      app.store.getState().setSettings({ activeMods: [id] });
      expect((await call("mods", "")).body).toEqual({ mods: expected });
    }
    app.store.getState().setSettings({ activeMods: ["ring", "board", "desk"] });
    expect((await call("mods", "")).body).toEqual({ mods: [{ id: "board", name: "board", entry: "index.html", permissions: ["read", "write"] }] });
    const asMod = await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read", "write"] }, { type: "toko:request", id: 2, action: "mods" });
    expect(asMod).toMatchObject({ status: 404, body: { error: "Unknown action." } });
  });

  it("Ctrl+Z deletes the cards of a mod capture, redo puts them back; a phone capture has no undo step", async () => {
    const before = app.store.getState().canUndo;
    await call("capture", { cards: [{ id: OTHER_ID, body: "From the phone", createdAt: "2026-11-14T08:00:00Z" }] });
    expect(app.store.getState().canUndo).toBe(before);

    const card = { id: CARD_ID, body: "From a mod", createdAt: "2026-11-14T08:00:00Z" };
    await app.store.getState().runModRequest({ id: "test-mod", permissions: ["write"] }, { type: "toko:request", id: 3, action: "capture", body: { cards: [card, card] } });
    expect(app.store.getState().canUndo).toBe(true);
    await app.store.getState().undo();
    expect(await app.repos.cards.get(CARD_ID)).toBeNull();
    expect(await app.repos.cards.get(OTHER_ID)).not.toBeNull();
    await app.store.getState().redo();
    expect((await app.repos.cards.get(CARD_ID))?.bodyMd).toBe("From a mod");
    expect((await app.repos.boards.listPlacements(await inboxId())).map((placement) => placement.cardId)).toContain(CARD_ID);
  });
});
