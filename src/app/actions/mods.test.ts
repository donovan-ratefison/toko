// Store tests of the view mods (change view-mods): a bridge request runs a relay action after the permission check.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, makeApp, seedCard, type TestApp, lastToastMessage } from "./test-support";
import { HC_LOCAL_HOST_ID, LOCAL_HOST_ID } from "@/domain/herdr";
import { modReadyData } from "@/domain/mods";
import type { ModInfo } from "@/domain/mods";

vi.mock("sonner", () => ({ toast: vi.fn() }));

let app: TestApp;

beforeEach(async () => {
  vi.mocked(toast).mockClear();
  app = await makeApp();
  await app.store.getState().refreshHerdr();
});

const request = (action: string, body?: Record<string, unknown>) => ({ type: "toko:request" as const, id: 7, action, ...(body === undefined ? {} : { body }) });

describe("runModRequest", () => {
  it("runs an allowed action with the answer of the phone relay", async () => {
    const reply = await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read"] }, request("boards"));
    expect(reply).toMatchObject({ type: "toko:reply", id: 7, status: 200 });
    expect((reply.body as { boards: { isInbox: boolean }[] }).boards.some((board) => board.isInbox)).toBe(true);
  });

  it("an action without its permission is 403 and creates nothing", async () => {
    const card = { id: "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a7b", body: "From a mod", createdAt: "2026-11-14T08:00:00.000Z" };
    const reply = await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read", "network"] }, request("capture", { cards: [card] }));
    expect(reply).toEqual({ type: "toko:reply", id: 7, status: 403, body: { error: "This mod has no write permission." } });
    expect(await app.repos.cards.get(card.id)).toBeNull();
    const allowed = await app.store.getState().runModRequest({ id: "test-mod", permissions: ["write"] }, request("capture", { cards: [card] }));
    expect(allowed).toMatchObject({ status: 200, body: { results: [{ id: card.id, status: "created" }] } });
    expect(await app.store.getState().runModRequest({ id: "test-mod", permissions: [] }, request("cards"))).toMatchObject({ status: 403, body: { error: "This mod has no read permission." } });
  });

  it("pair and unknown actions are 404", async () => {
    expect(await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read", "write"] }, request("pair", { code: "x" }))).toEqual({
      type: "toko:reply",
      id: 7,
      status: 404,
      body: { error: "Unknown action." },
    });
    expect(await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read"] }, request("delete"))).toMatchObject({ status: 404 });
  });

  it("a bad body is 400 with the text of the relay", async () => {
    expect(await app.store.getState().runModRequest({ id: "test-mod", permissions: ["read"] }, request("cards", { text: "", limit: 0 }))).toEqual({
      type: "toko:reply",
      id: 7,
      status: 400,
      body: { error: "The limit must be a number from 1 to 100." },
    });
  });
});

describe("runModRequest: open", () => {
  it("needs read, a cardId and a listed thread; then the Threads view opens on the card", async () => {
    const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
    const run = (permissions: string[], body?: Record<string, unknown>) => app.store.getState().runModRequest({ id: "test-mod", permissions }, request("open", body));
    expect(await run(["write"], { cardId: card.id })).toEqual({ type: "toko:reply", id: 7, status: 403, body: { error: "This mod has no read permission." } });
    expect(await run(["read"], { cardId: 3 })).toMatchObject({ status: 400, body: { error: "The body needs a cardId." } });
    expect(await run(["read"])).toMatchObject({ status: 400 });
    expect(await run(["read"], { cardId: card.id })).toMatchObject({ status: 404, body: { error: "This card has no thread." } });
    expect(app.store.getState().view).toBe("board");

    // A sent card gets a reply card in a listed thread.
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
    const replyId = () => app.store.getState().cardSends[card.id]?.replyCardId;
    for (let i = 0; i < 100 && replyId() == null; i++) await flush();
    const reply = replyId() as string;
    expect(await run(["read"], { cardId: reply })).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    expect(app.store.getState().view).toBe("threads");
    expect(app.store.getState().threadsIntent).toMatchObject({ cardId: reply, rootCardId: card.id });
  });
});

describe("runModRequest: thread.read", () => {
  it("needs read, a cardId and a listed thread; then threads gives unread false", async () => {
    const run = (permissions: string[], action: string, body?: Record<string, unknown>) =>
      app.store.getState().runModRequest({ id: "test-mod", permissions }, request(action, body));
    // The read state starts before the reply: the reply is unread.
    app.store.setState({ threadReads: { since: "2000-01-01T00:00:00.000Z", read: {} } });
    const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    app.store.getState().requestSendToPane(card.id, LOCAL_HOST_ID, "w1:p1");
    const replyId = () => app.store.getState().cardSends[card.id]?.replyCardId;
    for (let i = 0; i < 100 && replyId() == null; i++) await flush();
    const reply = replyId() as string;
    const unread = async () => ((await run(["read"], "threads")).body as { threads: { unread: boolean }[] }).threads[0].unread;
    expect(await unread()).toBe(true);

    expect(await run(["write"], "thread.read", { cardId: reply })).toEqual({ type: "toko:reply", id: 7, status: 403, body: { error: "This mod has no read permission." } });
    expect(await run(["read"], "thread.read", { cardId: 3 })).toMatchObject({ status: 400, body: { error: "The body needs a cardId." } });
    expect(await run(["read"], "thread.read")).toMatchObject({ status: 400 });
    expect(await run(["read"], "thread.read", { cardId: "missing" })).toMatchObject({ status: 404, body: { error: "This card has no thread." } });
    expect(await unread()).toBe(true);

    expect(await run(["read"], "thread.read", { cardId: reply })).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    expect(app.store.getState().threadReads?.read[card.id]).toBeDefined();
    expect(await unread()).toBe(false);
  });
});

describe("runModRequest: agent questions and mod data", () => {
  const run = (permissions: string[], action: string, body?: Record<string, unknown>, id = "aquarium") =>
    app.store.getState().runModRequest({ id, permissions }, request(action, body));

  it("question: the question of a blocked agent, null when it is not blocked; bad body 400, gone pane 404", async () => {
    app.platform.herdr.control.setScreen(null, "w1:p2", "Continue?\n❯ 1. Yes\n  2. No");
    const reply = await run(["read"], "question", { hostId: LOCAL_HOST_ID, paneId: "w1:p2" });
    expect(reply).toMatchObject({ status: 200, body: { question: { text: "Continue?", typeKey: null } } });
    expect(await run(["read"], "question", { hostId: LOCAL_HOST_ID, paneId: "w1:p1" })).toMatchObject({ status: 200, body: { question: null } });
    expect(await run(["read"], "question", { hostId: LOCAL_HOST_ID })).toMatchObject({ status: 400, body: { error: "The body needs a hostId and a paneId." } });
    expect(await run(["read"], "question", { hostId: LOCAL_HOST_ID, paneId: "gone" })).toMatchObject({ status: 404, body: { error: "This agent is gone." } });
    expect(await run([], "question", { hostId: LOCAL_HOST_ID, paneId: "w1:p2" })).toMatchObject({ status: 403 });
  });

  it("answer: needs write; ok with a key of the question; an error of the answer is 409", async () => {
    app.platform.herdr.control.setScreen(null, "w1:p2", "Continue?\n❯ 1. Yes\n  2. No");
    const body = { hostId: LOCAL_HOST_ID, paneId: "w1:p2" };
    expect(await run(["read"], "answer", { ...body, key: "1" })).toMatchObject({ status: 403, body: { error: "This mod has no write permission." } });
    expect(await run(["write"], "answer", { ...body, key: "1" })).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    expect(await run(["write"], "answer", { ...body, key: "3" })).toMatchObject({ status: 409, body: { error: "The question changed. Read it again." } });
    expect(await run(["write"], "answer", { ...body, key: 1 })).toMatchObject({ status: 400 });
    expect(await run(["write"], "answer", { hostId: LOCAL_HOST_ID, paneId: "w1:p1", text: "yes" })).toMatchObject({
      status: 409,
      body: { error: "The agent is not blocked." },
    });
  });

  it("data and data.save: no permission, one value per mod, null before a save, 413 above 64 KB", async () => {
    expect(await run([], "data")).toEqual({ type: "toko:reply", id: 7, status: 200, body: { data: null } });
    expect(await run([], "data.save", { data: { fish: ["nemo"] } })).toMatchObject({ status: 200, body: { ok: true } });
    expect(await run([], "data")).toMatchObject({ body: { data: { fish: ["nemo"] } } });
    expect(await run([], "data", undefined, "other")).toMatchObject({ body: { data: null } });
    expect(await run([], "data.save", { data: "x".repeat(65536) })).toMatchObject({ status: 413, body: { error: "The data is larger than 64 KB." } });
    expect(await run([], "data.save", {})).toMatchObject({ status: 400 });
    expect(app.store.getState().settings.modData).toEqual({ aquarium: { fish: ["nemo"] } });
  });
});

describe("runModRequest: queue and agent.close", () => {
  const run = (permissions: string[], action: string, body?: Record<string, unknown>) =>
    app.store.getState().runModRequest({ id: "test-mod", permissions }, request(action, body));
  const ids = ["019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a71", "019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6a72"];
  const claude = { hostId: LOCAL_HOST_ID, paneId: "w1:p3" };
  const later = () => new Date(Date.now() + 3_600_000).toISOString();

  /** Two cards queued on claude (w1:p3, working: they wait). */
  async function queueTwo() {
    const cards = ids.map((id, index) => ({ id, body: index === 0 ? "Fix the login" : "x".repeat(80), createdAt: "2026-11-14T08:00:00.000Z", target: claude }));
    expect(await run(["write"], "capture", { cards })).toMatchObject({ status: 200 });
    return app.store.getState().herdrQueue.map((send) => send.id);
  }

  it("queue: the waiting sends of the agent in order; needs read and the ids", async () => {
    const [first, second] = await queueTwo();
    expect(await run(["read"], "queue", claude)).toEqual({
      type: "toko:reply",
      id: 7,
      status: 200,
      body: {
        sends: [
          { id: first, cardId: ids[0], title: "Fix the login", scheduleMode: "idle", scheduledAt: null, clearFirst: true, canClear: true, forcedStart: true },
          { id: second, cardId: ids[1], title: "x".repeat(60), scheduleMode: "idle", scheduledAt: null, clearFirst: true, canClear: true, forcedStart: true },
        ],
      },
    });
    expect(await run(["read"], "queue", { hostId: LOCAL_HOST_ID, paneId: "w1:p1" })).toMatchObject({ status: 200, body: { sends: [] } });
    expect(await run(["read"], "queue", { hostId: LOCAL_HOST_ID })).toMatchObject({ status: 400, body: { error: "The body needs a hostId and a paneId." } });
    expect(await run(["write"], "queue", claude)).toMatchObject({ status: 403 });
  });

  it("queue.edit: At a time and back to When idle, Clear context first; needs write; 404 and 400", async () => {
    const [first] = await queueTwo();
    const at = later();
    expect(await run(["read"], "queue.edit", { sendId: first, at })).toMatchObject({ status: 403, body: { error: "This mod has no write permission." } });
    expect(await run(["write"], "queue.edit", { sendId: first, at, clearFirst: false })).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    expect(app.store.getState().herdrQueue.find((send) => send.id === first)).toMatchObject({ scheduleMode: "time", scheduledAt: at, clearFirst: false });
    expect((await app.repos.cardSends.get(first))?.scheduledAt).toBe(at);
    expect(await run(["write"], "queue.edit", { sendId: first, at: null })).toMatchObject({ status: 200 });
    expect(app.store.getState().herdrQueue.find((send) => send.id === first)).toMatchObject({ scheduleMode: "idle", scheduledAt: null, clearFirst: false });
    expect(await run(["write"], "queue.edit", { at })).toMatchObject({ status: 400, body: { error: "The body needs a sendId." } });
    expect(await run(["write"], "queue.edit", { sendId: "gone", at })).toMatchObject({ status: 404, body: { error: "This send is not in the queue." } });
    expect(await run(["write"], "queue.edit", { sendId: first, at: "2020-01-01T00:00:00Z" })).toMatchObject({
      status: 400,
      body: { error: "This time has passed. Pick a later time." },
    });
  });

  it("queue.now and queue.cancel: needs write; 404 for a send that is not in the queue", async () => {
    const [first, second] = await queueTwo();
    expect(await run(["read"], "queue.cancel", { sendId: second })).toMatchObject({ status: 403 });
    expect(await run(["write"], "queue.cancel", { sendId: second })).toMatchObject({ status: 200, body: { ok: true } });
    expect(app.store.getState().herdrQueue.map((send) => send.id)).toEqual([first]);
    expect((await app.repos.cardSends.get(second))?.status).toBe("stopped");
    expect(await run(["write"], "queue.cancel", { sendId: second })).toMatchObject({ status: 404, body: { error: "This send is not in the queue." } });
    // claude works: Send now puts the send first, When idle.
    expect(await run(["write"], "queue.now", { sendId: first })).toMatchObject({ status: 200 });
    expect(await run(["write"], "queue.now", { sendId: "gone" })).toMatchObject({ status: 404 });
  });

  it("agent.close: needs write; closes the pane without a toast; a gone agent is 404, a failure 409", async () => {
    const shell = { hostId: LOCAL_HOST_ID, paneId: "w2:p1" };
    expect(await run(["read"], "agent.close", shell)).toMatchObject({ status: 403, body: { error: "This mod has no write permission." } });
    expect(await run(["write"], "agent.close", { paneId: "w2:p1" })).toMatchObject({ status: 400 });
    const exec = app.platform.herdr.exec.bind(app.platform.herdr);
    const spy = vi.spyOn(app.platform.herdr, "exec").mockImplementation((target, args, options) =>
      args.join(" ") === "pane close w2:p1" ? Promise.reject(new Error("socket closed")) : exec(target, args, options),
    );
    expect(await run(["write"], "agent.close", shell)).toMatchObject({ status: 409, body: { error: "Can't close: socket closed" } });
    spy.mockRestore();
    expect(await run(["write"], "agent.close", shell)).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
    expect(host?.kind === "live" && host.snapshot.panes.some((pane) => pane.id === "w2:p1")).toBe(false);
    expect(toast).not.toHaveBeenCalled();
    expect(await run(["write"], "agent.close", shell)).toMatchObject({ status: 404, body: { error: "This agent is gone." } });
  });
});

describe("runModRequest: message, chat.open and chat.close", () => {
  const run = (permissions: string[], action: string, body?: Record<string, unknown>, id = "aquarium") =>
    app.store.getState().runModRequest({ id, permissions }, request(action, body));
  const agent = { hostId: LOCAL_HOST_ID, paneId: "w1:p3" };

  it("message needs write and queues the text on the agent", async () => {
    expect(await run(["read"], "message", { ...agent, body: "Fix the login" })).toMatchObject({ status: 403, body: { error: "This mod has no write permission." } });
    expect(await run(["write"], "message", { ...agent, body: "Fix the login" })).toMatchObject({ status: 200, body: { queued: true, threadCardId: null } });
    expect(app.store.getState().herdrQueue).toMatchObject([{ paneId: "w1:p3" }]);
  });
});

describe("runModRequest: hosts, agent.start and agent.rename", () => {
  const run = (permissions: string[], action: string, body?: Record<string, unknown>) =>
    app.store.getState().runModRequest({ id: "office", permissions }, request(action, body));
  const panes = () => {
    const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
    return host?.kind === "live" ? host.snapshot.panes : [];
  };
  /** Turns Herdr 2 on with the machine tower of the fake hc, and reads the hosts again. */
  async function withHc() {
    const herdr = app.store.getState().settings.herdr;
    app.store.getState().setSettings({ herdr: { ...herdr, hc: { ...herdr.hc, enabled: true, machines: ["tower"] } } });
    await app.store.getState().refreshHerdr();
  }
  const start = { hostId: LOCAL_HOST_ID, kind: "pi", name: "fixer", folder: "~/dev/new" };

  it("agent.start: needs write; checks the body, the kind, the folder, the name and the host", async () => {
    expect(await run(["read"], "agent.start", start)).toMatchObject({ status: 403 });
    const bad = { status: 400, body: { error: "The body needs a hostId, a kind, a name and a folder." } };
    expect(await run(["write"], "agent.start", { ...start, folder: undefined })).toMatchObject(bad);
    expect(await run(["write"], "agent.start", { ...start, near: 3 })).toMatchObject(bad);
    expect(await run(["write"], "agent.start", { ...start, kind: "vim" })).toMatchObject({ status: 400, body: { error: "Unknown agent kind." } });
    expect(await run(["write"], "agent.start", { ...start, folder: " " })).toMatchObject({ status: 400, body: { error: "Enter a folder." } });
    expect(await run(["write"], "agent.start", { ...start, name: "my agent" })).toMatchObject({
      status: 400,
      body: { error: "Use letters, digits, dot, dash or underscore." },
    });
    expect(await run(["write"], "agent.start", { ...start, hostId: "atlas" })).toMatchObject({ status: 409, body: { error: "Herdr is not reachable on atlas." } });
    const exec = app.platform.herdr.exec.bind(app.platform.herdr);
    vi.spyOn(app.platform.herdr, "exec").mockImplementation((target, args, options) =>
      args[0] === "tab" && args[1] === "create" ? Promise.reject(new Error("socket closed")) : exec(target, args, options),
    );
    expect(await run(["write"], "agent.start", start)).toMatchObject({ status: 500, body: { error: "Can't start the agent: socket closed" } });
    vi.mocked(app.platform.herdr.exec).mockRestore();
    expect(panes().some((pane) => pane.label === "fixer")).toBe(false);
  });

  it("agent.rename: needs write; renames with agent rename; 400, 404, 409 on Herdr 2 and on a failure", async () => {
    const agent = { hostId: LOCAL_HOST_ID, paneId: "w1:p1" };
    expect(await run(["read"], "agent.rename", { ...agent, name: "billing" })).toMatchObject({ status: 403 });
    expect(await run(["write"], "agent.rename", agent)).toMatchObject({ status: 400, body: { error: "The body needs a hostId, a paneId and a name." } });
    expect(await run(["write"], "agent.rename", { ...agent, name: "-x" })).toMatchObject({ status: 400, body: { error: "Use letters, digits, dot, dash or underscore." } });
    expect(await run(["write"], "agent.rename", { ...agent, paneId: "gone", name: "billing" })).toMatchObject({ status: 404, body: { error: "This agent is gone." } });
    const exec = app.platform.herdr.exec.bind(app.platform.herdr);
    const spy = vi.spyOn(app.platform.herdr, "exec").mockImplementation((target, args, options) =>
      args[0] === "agent" && args[1] === "rename" ? Promise.reject(new Error("socket closed")) : exec(target, args, options),
    );
    expect(await run(["write"], "agent.rename", { ...agent, name: "billing" })).toMatchObject({ status: 409, body: { error: "Can't rename: socket closed" } });
    spy.mockRestore();
    expect(await run(["write"], "agent.rename", { ...agent, name: " billing " })).toEqual({ type: "toko:reply", id: 7, status: 200, body: { ok: true } });
    expect(panes().find((pane) => pane.id === "w1:p1")?.label).toBe("billing");
    expect(toast).not.toHaveBeenCalled();

    await withHc();
    expect(await run(["write"], "agent.rename", { hostId: HC_LOCAL_HOST_ID, paneId: "t1", name: "x" })).toMatchObject({
      status: 409,
      body: { error: "This host cannot rename an agent." },
    });
  });

  it("ready.actions lists the three actions by permission on the desktop only", () => {
    expect(modReadyData({ id: "office", kind: "view", permissions: ["read"] }, "desktop", null, null).actions).toContain("hosts");
    const writer = modReadyData({ id: "office", kind: "view", permissions: ["write"] }, "desktop", null, null).actions;
    expect(writer).toEqual(expect.arrayContaining(["agent.start", "agent.rename"]));
    expect(writer).not.toContain("hosts");
    const phone = modReadyData({ id: "office", kind: "view", permissions: ["read", "write"] }, "phone", null, null).actions;
    for (const action of ["hosts", "agent.start", "agent.rename"]) expect(phone).not.toContain(action);
  });
});

// Store tests of the mods on and off (change view-mods, phase 4): the kind rules, Ctrl+Shift+M and the mod windows.
describe("mod activation", () => {
  const modInfo = (id: string, kind: string, patch: Partial<ModInfo> = {}): ModInfo => ({
    id,
    name: id,
    version: "0.1.0",
    kind,
    entry: "index.html",
    description: "",
    permissions: ["read"],
    commands: [],
    phone: false,
    immersive: false,
    cardTag: kind === "card" ? id : null,
    window: kind === "window" ? { width: 360, height: 240, alwaysOnTop: true } : null,
    error: null,
    ...patch,
  });

  const MODS = [
    modInfo("view-a", "view"),
    modInfo("view-b", "view"),
    modInfo("over-a", "overlay"),
    modInfo("over-b", "overlay"),
    modInfo("skin-a", "skin"),
    modInfo("skin-b", "skin"),
    modInfo("chart", "card"),
    modInfo("clock", "window"),
    modInfo("broken", "view", { error: "Kind \"x\" is not supported." }),
  ];

  let app: TestApp;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    app.platform.mods.list = async () => ({ dir: "/mods", mods: MODS });
  });

  const state = () => app.store.getState();
  const ids = () => state().settings.activeMods;

  describe("turnModOn and turnModOff", () => {
    it("one view and one overlay; any number of skins, cards and windows", async () => {
      for (const id of ["view-a", "over-a", "skin-a", "skin-b", "chart", "clock", "view-b", "over-b"]) await state().turnModOn(id);
      expect(ids()).toEqual(["skin-a", "skin-b", "chart", "clock", "view-b", "over-b"]);
      expect(app.platform.savedSettings?.activeMods).toEqual(ids());
      expect(state().modsOn.map((mod) => mod.id)).toEqual(ids());
      state().turnModOff("skin-a");
      expect(ids()).toEqual(["skin-b", "chart", "clock", "view-b", "over-b"]);
      expect(state().modsOn.map((mod) => mod.id)).toEqual(ids());
    });

    it("a missing mod or a mod with an error stays off, with a toast", async () => {
      await state().turnModOn("gone");
      expect(lastToastMessage()).toBe("The mod gone is not in the mods folder.");
      await state().turnModOn("broken");
      expect(lastToastMessage()).toBe("The mod broken has an error: Kind \"x\" is not supported.");
      expect(ids()).toEqual([]);
    });

    it("refreshMods: modsOn in the setting order, a toast for a missing mod, a view mod with an error stays (its page shows the error), and the windows of the window mods", async () => {
      state().setSettings({ activeMods: ["clock", "gone", "skin-a", "broken"] });
      await state().refreshMods();
      expect(state().modsOn.map((mod) => mod.id)).toEqual(["clock", "skin-a", "broken"]);
      expect(app.platform.modWindows.ids).toEqual(["clock"]);
      expect(vi.mocked(toast).mock.calls.map(([text]) => text)).toEqual([
        "The mod gone is not in the mods folder.",
        "The mod broken has an error: Kind \"x\" is not supported.",
      ]);
      expect(ids()).toEqual(["clock", "gone", "skin-a", "broken"]);
    });
  });
});
