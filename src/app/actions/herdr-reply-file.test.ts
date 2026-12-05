// Store tests of Reply in a file (change herdr-robots, H42) and of the cache cleaning (H43), on the fake Herdr.
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { toast } from "sonner";
import { flush, makeApp, seedCard, type TestApp } from "./test-support";
import { LOCAL_HOST_ID, type CardSend, type HerdrTransport } from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";
import { replyFooter } from "@/herdr/reply-file";

vi.mock("sonner", () => ({ toast: vi.fn() }));

type ExecSpy = MockInstance<HerdrTransport["exec"]>;

const BODY = "Fix the invoice total";
const PLACEHOLDER = replyFooter("~/.cache/toko/herdr/<send>");

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

function sendOf(app: TestApp, cardId: string): CardSend | undefined {
  return app.store.getState().cardSends[cardId];
}

/** The footer with the real folder of the send on this computer. */
function realFooter(sendId: string): string {
  return replyFooter(`/home/me/.cache/toko/herdr/${sendId}`);
}

async function placedCard(app: TestApp): Promise<string> {
  const card = await seedCard(app.repos, BODY, "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

async function request(app: TestApp, cardId: string, paneId: string, options: { confirm?: boolean; later?: true } = { confirm: true }): Promise<void> {
  app.store.setState({ herdrSendRequest: null });
  app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, options);
  await until(() => app.store.getState().herdrSendRequest !== null);
}

function promptTexts(exec: ExecSpy): string[] {
  return exec.mock.calls.flatMap((call) => (call[1][0] === "agent" && call[1][1] === "prompt" ? [call[1][3]] : []));
}

/** The text of a file that Toko or the fake agent wrote, or undefined. */
function fileText(app: TestApp, path: string): string | undefined {
  const file = app.platform.herdr.control.writtenFiles().find((item) => item.path === path);
  return file === undefined ? undefined : new TextDecoder().decode(Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)));
}

describe("Reply in a file (H42)", () => {
  let app: TestApp;
  let exec: ExecSpy;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    await app.store.getState().refreshHerdr();
    exec = vi.spyOn(app.platform.herdr, "exec");
  });

  it("the confirmation sends the footer with the real folder, writes prompt.md without it, and the reply card gets reply.md", async () => {
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    // The request text has no footer: the dialog and the confirmation add it.
    expect(app.store.getState().herdrSendRequest?.text).toBe(BODY);
    // No replyInFile option: the footer is the default.
    await app.store.getState().confirmHerdrSend();
    await until(() => sendOf(app, cardId)?.replyCardId != null);
    const send = sendOf(app, cardId) as CardSend;
    expect(promptTexts(exec)).toEqual([`${BODY}\n\n${realFooter(send.id)}`]);
    expect(fileText(app, `/home/me/.cache/toko/herdr/${send.id}/prompt.md`)).toBe(BODY);
    expect(send.replyText).toBe("Reply from impl-invoice in a file.");
    const replyCard = await app.repos.cards.get(send.replyCardId as string);
    expect(replyCard?.bodyMd).toContain("Reply from impl-invoice in a file.");
    expect(replyCard?.bodyMd).not.toContain("Done.");
    // The Markdown of reply.md goes as it is, not in a code block.
    expect(send.replyFromFile).toBe(true);
    expect(replyCard?.bodyMd).toBe("Reply from impl-invoice in a file.");
  });

  it("no reply.md, or a read error: the send waits for reply.md (H44); Use screen reply takes the screen", async () => {
    app.platform.herdr.control.setAnswerFiles("skip");
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    await app.store.getState().confirmHerdrSend({ replyInFile: true });
    await until(() => app.store.getState().herdrAwaitingFile.length === 1);
    expect(sendOf(app, cardId)?.status).toBe("waiting");
    await app.store.getState().takeScreenReply((sendOf(app, cardId) as CardSend).id);
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)?.replyText).toContain("Reply from impl-invoice:");
    expect(sendOf(app, cardId)?.replyFromFile).toBe(false);

    app.platform.herdr.control.setAnswerFiles("write");
    vi.spyOn(app.platform.herdr, "readFile").mockRejectedValue(new Error("ssh failed"));
    await request(app, cardId, "w1:p1");
    await app.store.getState().confirmHerdrSend({ replyInFile: true });
    await until(() => promptTexts(exec).length === 2 && app.store.getState().herdrAwaitingFile.length === 1);
    expect(sendOf(app, cardId)?.status).toBe("waiting");
  });

  it("unchecked: no footer, no prompt.md; Toko does not keep the choice, so the next direct send has the footer", async () => {
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    await app.store.getState().confirmHerdrSend({ replyInFile: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(promptTexts(exec)).toEqual([BODY]);
    expect(app.platform.herdr.control.writtenFiles()).toEqual([]);
    expect(app.store.getState().settings.herdr).not.toHaveProperty("replyInFile");

    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => promptTexts(exec).length === 2 && sendOf(app, cardId)?.status === "replied");
    expect(promptTexts(exec)[1]).toBe(`${BODY}\n\n${realFooter((sendOf(app, cardId) as CardSend).id)}`);
  });

  it("a scheduled send keeps the placeholder; its start writes prompt.md and sends the real folder", async () => {
    const cardId = await placedCard(app);
    // w1:p3 is a working agent: When idle waits.
    await request(app, cardId, "w1:p3", { later: true });
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: true });
    const scheduled = sendOf(app, cardId) as CardSend;
    expect(scheduled.scheduledText).toBe(`${BODY}\n\n${PLACEHOLDER}`);
    expect(app.platform.herdr.control.writtenFiles()).toEqual([]);

    app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(promptTexts(exec)).toEqual([`${BODY}\n\n${realFooter(scheduled.id)}`]);
    expect(fileText(app, `/home/me/.cache/toko/herdr/${scheduled.id}/prompt.md`)).toBe(BODY);
    expect(sendOf(app, cardId)?.replyText).toBe("Reply from claude in a file.");
  });
});

describe("Reply in a file: the agent must write outside its folder (M3), blank file (m5), read only when asked (m13)", () => {
  let app: TestApp;
  let exec: ExecSpy;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    await app.store.getState().refreshHerdr();
    exec = vi.spyOn(app.platform.herdr, "exec");
  });

  const processInfoCalls = () => exec.mock.calls.filter((call) => call[1][0] === "pane" && call[1][1] === "process-info").length;

  /** Starts a claude agent with these arguments in a new tab and sends the card to it. Returns its pane id. */
  async function startClaude(cardId: string, args: string[]): Promise<string> {
    await app.store.getState().startNewAgent({ cardId, hostId: LOCAL_HOST_ID, kind: "claude", args, command: ["claude", ...args].join(" "), folder: "/home/me/dev", name: "fixer", place: { kind: "new-tab", workspaceId: "w1" }, replyCard: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    return (sendOf(app, cardId) as CardSend).paneId;
  }

  it("a claude with --dangerously-skip-permissions gets the footer; process-info is read once per agent session", async () => {
    const cardId = await placedCard(app);
    const paneId = await startClaude(cardId, ["--dangerously-skip-permissions"]);
    const send = sendOf(app, cardId) as CardSend;
    expect(promptTexts(exec)).toEqual([`${BODY}\n\n${realFooter(send.id)}`]);
    expect(send.replyText).toBe("Reply from fixer in a file.");
    expect(send.replyFromFile).toBe(true);
    const calls = processInfoCalls();
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, paneId);
    await until(() => promptTexts(exec).length === 2 && sendOf(app, cardId)?.status === "replied");
    expect(promptTexts(exec)[1]).toContain(`/reply.md. Write only the answer`);
    expect(processInfoCalls()).toBe(calls);
  });

  it("a blank reply.md is no reply: the send waits for the file (H44)", async () => {
    vi.spyOn(app.platform.herdr, "readFile").mockResolvedValue("  \n");
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    await app.store.getState().confirmHerdrSend({ replyInFile: true });
    await until(() => app.store.getState().herdrAwaitingFile.length === 1);
    expect(sendOf(app, cardId)?.status).toBe("waiting");
  });

  it("a send without the footer does not read reply.md; a send resumed after a restart always reads it", async () => {
    const readFile = vi.spyOn(app.platform.herdr, "readFile");
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    await app.store.getState().confirmHerdrSend({ replyInFile: false });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(readFile).not.toHaveBeenCalled();

    const other = await placedCard(app);
    const stored: CardSend = { ...(sendOf(app, cardId) as CardSend), id: "s1", cardId: other, status: "waiting", replyText: null, repliedAt: null, endedAt: null, sentAt: "2026-10-19T10:00:00.000Z" };
    await app.repos.cardSends.create(stored);
    await app.platform.herdr.writeFile({ sshTarget: null, program: "herdr" }, ".cache/toko/herdr/s1/reply.md", btoa("Done in the file."));
    await app.store.getState().loadCardSends();
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, other)?.status === "replied");
    expect(sendOf(app, other)?.replyText).toBe("Done in the file.");
    expect(sendOf(app, other)?.replyFromFile).toBe(true);
  });
});

describe("cache cleaning (H43)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("the first live snapshot of each host cleans its cache once, with 7 days", async () => {
    const app = await makeApp();
    const herdr = app.store.getState().settings.herdr;
    const atlas = { id: "atlas", label: "atlas", sshTarget: "me@atlas", program: "herdr", recentFolders: [] };
    const down = { ...atlas, id: "down", label: "down", sshTarget: "down-host" };
    app.store.getState().setSettings({ herdr: { ...herdr, remoteHosts: [atlas, down] } });
    await app.store.getState().refreshHerdr();
    await app.store.getState().refreshHerdr();
    await app.store.getState().refreshHerdr("atlas");
    const calls = app.platform.herdr.control.cleanCalls();
    expect(calls).toHaveLength(2);
    expect(calls).toEqual(expect.arrayContaining([{ sshTarget: null, days: 7 }, { sshTarget: "me@atlas", days: 7 }]));
  });
});

// Store tests of the wait for reply.md (change herdr-reply-wait, H44), of the late replies (H45) and of reply.md
// while the agent works (pollReplyFiles, Use reply.md), on the fake Herdr.
describe("wait for reply.md", () => {
  const LOCAL = { sshTarget: null, program: "herdr" };

  async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 100 && !check(); i++) await flush();
    expect(check()).toBe(true);
  }

  async function placedCard(app: TestApp, body = "Fix the invoice total"): Promise<string> {
    const card = await seedCard(app.repos, body, "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    return card.id;
  }

  function sendOf(app: TestApp, cardId: string): CardSend {
    return app.store.getState().cardSends[cardId] as CardSend;
  }

  function awaiting(app: TestApp): string[] {
    return app.store.getState().herdrAwaitingFile;
  }

  function writeReply(app: TestApp, sendId: string, text: string): Promise<string> {
    return app.platform.herdr.writeFile(LOCAL, `.cache/toko/herdr/${sendId}/reply.md`, btoa(text));
  }

  /** A turn of the agent of w1:p1 that the snapshots see: working, then (after write) done. */
  async function turn(app: TestApp, write?: () => Promise<unknown>): Promise<void> {
    app.platform.herdr.control.setStatus(null, "w1:p1", "working");
    await app.store.getState().refreshHerdr();
    await write?.();
    app.platform.herdr.control.setStatus(null, "w1:p1", "done");
    await app.store.getState().refreshHerdr();
  }

  function toastTexts(): string[] {
    return vi.mocked(toast).mock.calls.map((call) => String(call[0]));
  }

  /** Sends the card to impl-invoice (pi, w1:p1). The text has the reply footer (the default). */
  async function send(app: TestApp, cardId: string): Promise<void> {
    await app.store.getState().sendCardToAgent(cardId, LOCAL_HOST_ID, "w1:p1");
  }

  describe("wait for reply.md (H44)", () => {
    let app: TestApp;

    beforeEach(async () => {
      vi.mocked(toast).mockClear();
      app = await makeApp();
      await app.store.getState().refreshHerdr();
    });

    it("done without reply.md: the send waits, without a reply card; the next turn with the file replies with it", async () => {
      app.platform.herdr.control.setAnswerFiles("skip");
      const cardId = await placedCard(app);
      await send(app, cardId);
      const id = sendOf(app, cardId).id;
      await until(() => awaiting(app).includes(id));
      expect(sendOf(app, cardId).status).toBe("waiting");
      expect(sendOf(app, cardId).replyCardId).toBeNull();

      // A turn without the file: still waiting.
      await turn(app);
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId).status).toBe("waiting");
      expect(awaiting(app)).toEqual([id]);

      await turn(app, () => writeReply(app, id, "The **real** reply."));
      await until(() => sendOf(app, cardId).status === "replied" && sendOf(app, cardId).replyCardId !== null);
      expect(sendOf(app, cardId)).toMatchObject({ replyText: "The **real** reply.", replyFromFile: true });
      expect((await app.repos.cards.get(sendOf(app, cardId).replyCardId as string))?.bodyMd).toBe("The **real** reply.");
      expect(awaiting(app)).toEqual([]);
    });

    it("a reply.md that changes between the two reads is not taken: the send waits, the next turn reads it again", async () => {
      const readFile = app.platform.herdr.readFile.bind(app.platform.herdr);
      let replyReads = 0;
      vi.spyOn(app.platform.herdr, "readFile").mockImplementation(async (target, name, maxBytes) =>
        name.endsWith("/reply.md") && ++replyReads === 1 ? "Reply from" : readFile(target, name, maxBytes),
      );
      const cardId = await placedCard(app);
      await send(app, cardId);
      const id = sendOf(app, cardId).id;
      await until(() => awaiting(app).includes(id));
      expect(sendOf(app, cardId).status).toBe("waiting");

      await turn(app);
      await until(() => sendOf(app, cardId).status === "replied");
      expect(sendOf(app, cardId)).toMatchObject({ replyText: "Reply from impl-invoice in a file.", replyFromFile: true });
    });

    it("idle 2 minutes without reply.md: the reply is the last answer of the session file of the pane folder", async () => {
      let offset = 0;
      const realNow = Date.now.bind(Date);
      const clock = vi.spyOn(Date, "now").mockImplementation(() => realNow() + offset);
      try {
        app.platform.herdr.control.setAnswerFiles("skip");
        const session = [
          { type: "message", id: "a", parentId: null, message: { role: "user", content: [{ type: "text", text: "Fix the invoice total" }] } },
          { type: "message", id: "b", parentId: "a", message: { role: "assistant", content: [{ type: "text", text: "---\ntitle: Invoice fixed\nstatus: done\n---\n\nThe total is right." }] } },
        ];
        const readSession = vi.spyOn(app.platform.herdr, "readSession").mockResolvedValue({ path: "/home/me/.pi/agent/sessions/s.jsonl", size: 100, text: session.map((line) => JSON.stringify(line)).join("\n") });
        const cardId = await placedCard(app);
        await send(app, cardId);
        const sent = sendOf(app, cardId);
        await until(() => awaiting(app).includes(sent.id));
        await app.store.getState().refreshHerdr();
        offset += 119_000;
        await app.store.getState().refreshHerdr();
        for (let i = 0; i < 5; i++) await flush();
        expect(readSession).not.toHaveBeenCalled();

        offset += 1_000;
        await app.store.getState().refreshHerdr();
        await until(() => sendOf(app, cardId).status === "replied" && sendOf(app, cardId).replyCardId !== null);
        const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
        const cwd = host?.kind === "live" ? host.snapshot.panes.find((pane) => pane.id === "w1:p1")?.cwd : undefined;
        expect(readSession).toHaveBeenCalledWith({ kind: "pi", session: null, cwd, sinceMs: Date.parse(sent.sentAt), fromByte: 0, maxBytes: 8 * 1024 * 1024 });
        expect(sendOf(app, cardId).replyFromFile).toBe(true);
        expect((await app.repos.cards.get(sendOf(app, cardId).replyCardId as string))?.title).toBe("Invoice fixed");
        expect(awaiting(app)).toEqual([]);
        expect(toastTexts()).toContain("No reply file: used the session text.");
        expect(toastTexts().some((text) => text.includes("failed"))).toBe(false);
      } finally {
        clock.mockRestore();
      }
    });

    it("the queue of the pane does not start while the send waits for reply.md, and starts after", async () => {
      app.platform.herdr.control.setAnswerFiles("skip");
      const first = await placedCard(app);
      await send(app, first);
      const id = sendOf(app, first).id;
      await until(() => awaiting(app).includes(id));

      const next = await placedCard(app, "Write the tests");
      app.store.getState().requestSendToPane(next, LOCAL_HOST_ID, "w1:p1", { later: true });
      await until(() => app.store.getState().herdrSendRequest !== null);
      await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" } });
      expect(sendOf(app, next).status).toBe("scheduled");
      // w1:p1 is done: only the waiting send holds the queue.
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, next).status).toBe("scheduled");

      await turn(app, () => writeReply(app, id, "Done."));
      await until(() => sendOf(app, first).status === "replied");
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, next).status !== "scheduled");
    });

    it("after a restart: prompt.md without reply.md waits for the file; without prompt.md, the screen", async () => {
      const withPrompt = await placedCard(app);
      const withoutPrompt = await placedCard(app, "Old send");
      const stored = (id: string, cardId: string): CardSend => ({
        id, cardId, boardId: app.boardId, hostId: LOCAL_HOST_ID, hostLabel: "This computer", paneId: "w1:p1", agent: "pi", paneLabel: "impl-invoice",
        placeLabel: "toko / agents", status: "waiting", createReplyCard: false, beforeText: "", replyText: null, replyCardId: null, repliedAt: null,
        error: null, scheduledAt: null, scheduleMode: null, scheduledText: null, queueOrder: null, forcedStart: false, launch: null, agentSession: null,
        templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit",
        plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null, sentAt: "2026-10-19T10:00:00.000Z",
      });
      await app.repos.cardSends.create(stored("s1", withPrompt));
      await app.repos.cardSends.create(stored("s2", withoutPrompt));
      await app.platform.herdr.writeFile(LOCAL, ".cache/toko/herdr/s1/prompt.md", btoa("Fix the invoice total"));
      await app.store.getState().loadCardSends();
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, withoutPrompt).status === "replied" && awaiting(app).includes("s1"));
      expect(sendOf(app, withoutPrompt).replyFromFile).toBe(false);
      expect(sendOf(app, withPrompt).status).toBe("waiting");
      // A second refresh starts no second task.
      await app.store.getState().refreshHerdr();
      expect(awaiting(app)).toEqual(["s1"]);

      await turn(app, () => writeReply(app, "s1", "Done in the file."));
      await until(() => sendOf(app, withPrompt).status === "replied");
      expect(sendOf(app, withPrompt)).toMatchObject({ replyText: "Done in the file.", replyFromFile: true });
    });
  });

  describe("late reply (H45)", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    it("fake mode rewrite: a new reply.md after the end updates the send and the unchanged reply card, then notifies", async () => {
      const app = await makeApp();
      app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 20 });
      app.platform.herdr.control.setAnswerFiles("rewrite");
      await app.store.getState().refreshHerdr();
      const cardId = await placedCard(app);
      await send(app, cardId);
      await until(() => sendOf(app, cardId)?.status === "replied" && sendOf(app, cardId).replyCardId !== null);
      const first = sendOf(app, cardId);
      expect(first.replyText).toBe("Reply from impl-invoice in a file.");
      // The snapshots see the second turn: working, then done.
      for (let i = 0; i < 200 && sendOf(app, cardId).replyText === first.replyText; i++) {
        await app.store.getState().refreshHerdr();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      await until(() => toastTexts().filter((text) => text.endsWith("finished: Invoice")).length === 2);
      const updated = sendOf(app, cardId);
      expect(updated).toMatchObject({ replyText: "Updated reply from impl-invoice in a file.", replyFromFile: true, replyCardId: first.replyCardId });
      expect(updated.repliedAt! >= first.repliedAt!).toBe(true);
      expect((await app.repos.cards.get(first.replyCardId as string))?.bodyMd).toBe("Updated reply from impl-invoice in a file.");
      // H46: the title follows the new reply; no second reply card.
      const replyCards = Object.values(app.store.getState().cards).filter((card) => card.title.endsWith("from impl-invoice in a file."));
      expect(replyCards.map((card) => card.title)).toEqual(["Updated reply from impl-invoice in a file."]);
      // The provenance, then a note of the update.
      const comments = await app.repos.cards.listComments(first.replyCardId as string);
      expect(comments.map((comment) => comment.source)).toEqual(["ai", "ai"]);
      expect(comments[0]?.body).toMatch(/^Reply from pi · impl-invoice · /);
      expect(comments[1]?.body).toMatch(/^Reply updated by pi · impl-invoice · replied in \d/);
    });

    it("a reply card that the user changed stays; a second reply card gets the new reply", async () => {
      const app = await makeApp();
      await app.store.getState().refreshHerdr();
      const cardId = await placedCard(app);
      await send(app, cardId);
      await until(() => sendOf(app, cardId)?.status === "replied" && sendOf(app, cardId).replyCardId !== null);
      const first = sendOf(app, cardId);
      const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "My notes" }] }] };
      await app.repos.cards.updateBody(first.replyCardId as string, doc, "My notes");

      await turn(app, () => writeReply(app, first.id, "Second answer."));
      await until(() => sendOf(app, cardId).replyText === "Second answer." && sendOf(app, cardId).replyCardId !== first.replyCardId);
      expect((await app.repos.cards.get(first.replyCardId as string))?.bodyMd).toBe("My notes");
      // The changed reply card gets no update note.
      expect((await app.repos.cards.listComments(first.replyCardId as string)).map((comment) => comment.body)).not.toContainEqual(expect.stringMatching(/^Reply updated/));
      expect((await app.repos.cards.get(sendOf(app, cardId).replyCardId as string))?.bodyMd).toBe("Second answer.");
    });

    it("the same text, or a new Toko send on the pane: no change", async () => {
      const app = await makeApp();
      await app.store.getState().refreshHerdr();
      const cardId = await placedCard(app);
      await send(app, cardId);
      await until(() => sendOf(app, cardId)?.status === "replied" && sendOf(app, cardId).replyCardId !== null);
      const first = sendOf(app, cardId);
      await turn(app);
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId).repliedAt).toBe(first.repliedAt);

      const other = await placedCard(app, "Write the tests");
      await send(app, other);
      await until(() => sendOf(app, other)?.status === "replied");
      await turn(app, () => writeReply(app, first.id, "Too late."));
      for (let i = 0; i < 10; i++) await flush();
      expect((await app.repos.cardSends.get(first.id))?.replyText).toBe("Reply from impl-invoice in a file.");
    });
  });

  describe("reply.md while the agent works", () => {
    let app: TestApp;
    let offset: number;
    let clock: MockInstance<typeof Date.now>;

    function ready(): string[] {
      return app.store.getState().herdrReplyReady;
    }

    /** The next snapshot, 16 s later: one more read of reply.md on this computer. */
    async function poll(): Promise<void> {
      offset += 16_000;
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
    }

    /** Sends the card; the agent works on it (its turn ends after 10 min). */
    async function sendWorking(cardId: string): Promise<string> {
      await send(app, cardId);
      await until(() => app.platform.herdr.control.writtenFiles().length > 0);
      for (let i = 0; i < 5; i++) await flush();
      await app.store.getState().refreshHerdr();
      const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
      expect(host?.kind === "live" && host.snapshot.panes.find((pane) => pane.id === "w1:p1")?.status).toBe("working");
      return sendOf(app, cardId).id;
    }

    beforeEach(async () => {
      vi.mocked(toast).mockClear();
      offset = 0;
      const realNow = Date.now.bind(Date);
      clock = vi.spyOn(Date, "now").mockImplementation(() => realNow() + offset);
      app = await makeApp();
      app.platform.herdr = createFakeHerdrTransport({ replyDelayMs: 600_000 });
      app.platform.herdr.control.setAnswerFiles("skip");
      await app.store.getState().refreshHerdr();
    });

    afterEach(() => clock.mockRestore());

    it("two equal reads end the send with reply.md; the herdr wait stops without a failure", async () => {
      const cancel = vi.spyOn(app.platform.herdr, "cancel");
      const cardId = await placedCard(app);
      const id = await sendWorking(cardId);
      await poll();
      expect(ready()).toEqual([]);
      await writeReply(app, id, "# Invoice fixed\n\nThe total is right.");
      await poll();
      expect(ready()).toEqual([id]);
      expect(sendOf(app, cardId).status).toBe("waiting");

      await poll();
      await until(() => sendOf(app, cardId).status === "replied" && sendOf(app, cardId).replyCardId !== null);
      for (let i = 0; i < 10; i++) await flush();
      expect(sendOf(app, cardId)).toMatchObject({ status: "replied", replyText: "# Invoice fixed\n\nThe total is right.", replyFromFile: true });
      expect((await app.repos.cardSends.get(id))?.status).toBe("replied");
      expect((await app.repos.cards.get(sendOf(app, cardId).replyCardId as string))?.title).toBe("Invoice fixed");
      expect(cancel).toHaveBeenCalledWith(id);
      expect(ready()).toEqual([]);
      expect(app.store.getState().herdrWaiting).toEqual([]);
      expect(toastTexts()).toContain("pi · impl-invoice finished: Invoice");
      expect(toastTexts().some((text) => text.includes("failed") || text.includes("was not created"))).toBe(false);
    });

    it("a text that changes between two reads does not end the send", async () => {
      const cardId = await placedCard(app);
      const id = await sendWorking(cardId);
      await writeReply(app, id, "Step 1 done.");
      await poll();
      await writeReply(app, id, "Step 2 done.");
      await poll();
      expect(sendOf(app, cardId).status).toBe("waiting");
      expect(ready()).toEqual([id]);
      // Fewer than 15 s after the last read: no read.
      offset += 5_000;
      await app.store.getState().refreshHerdr();
      for (let i = 0; i < 5; i++) await flush();
      expect(sendOf(app, cardId).status).toBe("waiting");

      await poll();
      await until(() => sendOf(app, cardId).status === "replied");
      expect(sendOf(app, cardId).replyText).toBe("Step 2 done.");
    });

    it("Use reply.md: a toast without the file; with the file, the send replies at once", async () => {
      const cardId = await placedCard(app);
      const id = await sendWorking(cardId);
      await app.store.getState().useReplyFile(id);
      expect(toastTexts()).toContain("reply.md is not written yet.");
      expect(sendOf(app, cardId).status).toBe("waiting");

      await writeReply(app, id, "Done early.");
      await app.store.getState().useReplyFile(id);
      await until(() => sendOf(app, cardId).status === "replied" && sendOf(app, cardId).replyCardId !== null);
      expect(sendOf(app, cardId)).toMatchObject({ replyText: "Done early.", replyFromFile: true });
      for (let i = 0; i < 10; i++) await flush();
      expect(toastTexts().some((text) => text.includes("failed"))).toBe(false);
    });
  });
});
