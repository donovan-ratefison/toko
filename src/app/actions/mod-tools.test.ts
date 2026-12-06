// Store tests of the mod tools (change view-mods, phase 4): the mod id rule, Build a mod with an agent, Ask an agent,
// Send to host and the mod inbox.
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { toast } from "sonner";
import type { AppState } from "@/app/state";
import { DEFAULT_HERDR_SETTINGS, LOCAL_HOST_ID } from "@/domain/herdr";
import type { ModInfo } from "@/domain/mods";
import { FOLLOW_UP_LABEL } from "@/herdr/thread";
import { flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { modIdOf, modPrompt } from "./mod-tools";

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/herdr/default-agent", () => ({ defaultAgent: vi.fn(() => ({ hostId: "local", paneId: "w1:p1" })) }));

const DIR = "/home/me/.local/share/mg.toko/mods";
const mod = (id: string, patch: Partial<ModInfo> = {}): ModInfo => ({
  id,
  name: id,
  version: "0.1.0",
  kind: "view",
  entry: "index.html",
  description: "",
  permissions: ["read"],
  commands: [],
  phone: false,
  immersive: false,
  cardTag: null,
  window: null,
  error: null,
  ...patch,
});

const TAIL =
  "Read AGENTS.md in this folder first. Edit only the files of this folder. Toko reloads the mod each time you save a file. Use only the actions and events of AGENTS.md. Put each library you need as a file in the folder (no build step).";

let app: TestApp;
let turnModOn: Mock<AppState["turnModOn"]>;
let requestSendToPane: Mock<AppState["requestSendToPane"]>;

beforeEach(async () => {
  vi.mocked(toast).mockClear();
  app = await makeApp();
  turnModOn = vi.fn<AppState["turnModOn"]>(async () => undefined);
  requestSendToPane = vi.fn<AppState["requestSendToPane"]>();
  app.store.setState({ turnModOn, requestSendToPane });
  vi.spyOn(app.platform.mods, "list").mockResolvedValue({ dir: DIR, mods: [mod("my-clock")] });
});

async function inboxCards(): Promise<{ id: string; bodyMd: string }[]> {
  const inbox = await app.repos.boards.ensureInbox();
  const placements = await app.repos.boards.listPlacements(inbox.id);
  const cards = await Promise.all(placements.map((placement) => app.repos.cards.get(placement.cardId)));
  return cards.filter((card) => card !== null).map((card) => ({ id: card.id, bodyMd: card.bodyMd }));
}

describe("modIdOf", () => {
  it("makes a lower case id of a-z, 0-9 and -", () => {
    expect(modIdOf("My Clock", [])).toBe("my-clock");
    expect(modIdOf("  Été: 2026 !! ", [])).toBe("ete-2026");
    expect(modIdOf("***", [])).toBe("mod");
    expect(modIdOf("x".repeat(80), [])).toHaveLength(56);
  });

  it("adds -2, -3... to a taken id", () => {
    expect(modIdOf("Hello", ["hello"])).toBe("hello-2");
    expect(modIdOf("Hello", ["hello", "hello-2"])).toBe("hello-3");
  });
});

describe("buildModWithAgent", () => {
  it("installs the template, turns the mod on, puts the card in the Inbox and opens the send dialog", async () => {
    const install = vi.spyOn(app.platform.mods, "install").mockResolvedValue(mod("my-clock-2"));
    // From Settings > Mods, on another board: the Inbox shows.
    const other = await app.repos.boards.create("Other");
    await app.refresh();
    await app.store.getState().switchBoard(other.id);
    app.store.setState({ view: "settings" });
    expect(app.store.getState().board?.isInbox).toBe(false);
    await app.store.getState().buildModWithAgent({ name: " My Clock ", kind: "overlay", goal: " Show the time. " });

    expect(install).toHaveBeenCalledWith("template", "my-clock-2", "My Clock", "overlay");
    expect(turnModOn).toHaveBeenCalledWith("my-clock-2");
    const [card] = await inboxCards();
    expect(card.bodyMd).toBe(`Build a Toko mod.

Folder: ${DIR}/my-clock-2
Kind: overlay
Goal: Show the time.

${TAIL}`);
    const state = app.store.getState();
    expect(state.board?.isInbox).toBe(true);
    expect(state.view).toBe("board");
    expect(requestSendToPane).toHaveBeenCalledWith(card.id, "local", "w1:p1", { confirm: true });
    expect(state.modsRevision).toBe(1);
  });

  it("an install error rejects: no card, the mod stays off", async () => {
    vi.spyOn(app.platform.mods, "install").mockRejectedValue("A mod with the id my-clock-2 exists already.");
    await expect(app.store.getState().buildModWithAgent({ name: "My Clock", kind: "view", goal: "x" })).rejects.toBe(
      "A mod with the id my-clock-2 exists already.",
    );
    expect(turnModOn).not.toHaveBeenCalled();
    expect(await inboxCards()).toEqual([]);
  });
});

describe("askAgentAboutMod: the default agent has a conversation", () => {
  it("puts the card right of the newest card of the conversation with a follow-up arrow, and shows its board", async () => {
    await app.store.getState().refreshHerdr();
    const work = await app.repos.boards.create("Work");
    const sent = await seedCard(app.repos, "Fix the invoice total", "Invoice");
    await app.repos.boards.place({ boardId: work.id, cardId: sent.id, x: 0, y: 0 });
    await app.refresh();
    await app.store.getState().switchBoard(work.id);
    await app.store.getState().sendCardToAgent(sent.id, LOCAL_HOST_ID, "w1:p1");
    const replyId = () => app.store.getState().cardSends[sent.id]?.replyCardId;
    for (let i = 0; i < 100 && replyId() == null; i++) await flush();
    const reply = replyId() as string;
    await app.store.getState().switchBoard((await app.repos.boards.ensureInbox()).id);
    const before = await inboxCards();

    await app.store.getState().askAgentAboutMod(mod("my-clock"), "Make it blue.");
    expect(await inboxCards()).toEqual(before);
    const [link] = (await app.repos.boards.listBoardLinks(work.id)).filter((item) => item.fromCardId === reply);
    expect(link).toMatchObject({ style: "arrow", label: FOLLOW_UP_LABEL });
    expect((await app.repos.cards.get(link.toCardId))?.bodyMd).toBe(modPrompt(`${DIR}/my-clock`, "view", { change: "Make it blue." }));
    const placements = await app.repos.boards.listPlacements(work.id);
    const x = (cardId: string) => placements.find((placement) => placement.cardId === cardId)?.x ?? Number.NaN;
    expect(x(link.toCardId)).toBeGreaterThan(x(reply));
    expect(app.store.getState().board?.id).toBe(work.id);
    expect(requestSendToPane).toHaveBeenCalledWith(link.toCardId, "local", "w1:p1", { confirm: true });
  });
});

describe("sendModToHost", () => {
  const decoded = (data: string) => new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)));

  beforeEach(() => {
    const settings = app.store.getState().settings;
    const tower = { id: "tower", label: "Tower", sshTarget: "tower", program: "herdr", recentFolders: [] };
    app.store.setState({ settings: { ...settings, herdr: { ...DEFAULT_HERDR_SETTINGS, remoteHosts: [tower] } } });
  });

  it("packs the mod and writes it to mod-inbox/<id>.json on the host, with a toast", async () => {
    const bundle = JSON.stringify({ id: "clock", files: [{ path: "mod.json", data: "e30=" }] });
    const pack = vi.spyOn(app.platform.mods, "pack").mockResolvedValue(bundle);
    await app.store.getState().sendModToHost(mod("clock", { name: "Clock é" }), "tower");
    expect(pack).toHaveBeenCalledWith("clock");
    const [file] = app.platform.herdr.control.writtenFiles();
    expect(file.sshTarget).toBe("tower");
    expect(file.path).toBe("/home/me/.cache/toko/herdr/mod-inbox/clock.json");
    expect(decoded(file.data)).toBe(bundle);
    expect(lastToastMessage()).toBe("Mod Clock é sent to Tower");
  });
});

describe("checkModInbox", () => {
  it("unpacks each bundle with a toast, and the Mods tab reads the folder again", async () => {
    vi.spyOn(app.platform.mods, "inboxTake").mockResolvedValue(["one", "two"]);
    const unpack = vi
      .spyOn(app.platform.mods, "unpack")
      .mockResolvedValueOnce(mod("radar", { name: "Radar" }))
      .mockRejectedValueOnce("The path ../x is not valid.");
    await app.store.getState().checkModInbox();
    expect(unpack.mock.calls).toEqual([["one", false], ["two", false]]);
    expect(vi.mocked(toast).mock.calls.map((call) => call[0])).toEqual([
      "Mod Radar received. Turn it on in Settings > Mods.",
      "Can't receive a mod: The path ../x is not valid.",
    ]);
    expect(app.store.getState().modsRevision).toBe(1);
  });
});
