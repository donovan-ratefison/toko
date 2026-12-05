// Contract of the card sends repository (change herdr-integration, design 4).
import type { CardSend } from "@/domain/herdr";
import { describe, expect, it } from "vitest";
import type { ContractContext } from "./helpers";

function makeSend(id: string, cardId: string, sentAt: string, status: CardSend["status"] = "waiting"): CardSend {
  return {
    id,
    cardId,
    boardId: "board-1",
    hostId: "local",
    hostLabel: "This computer",
    paneId: "w1-1",
    agent: "pi",
    paneLabel: "pi",
    placeLabel: "toko / agents",
    sentAt,
    status,
    createReplyCard: true,
    beforeText: "before",
    replyText: null,
    replyCardId: null,
    repliedAt: null,
    error: null,
    scheduledAt: null,
    scheduleMode: null,
    scheduledText: null,
    queueOrder: null,
    forcedStart: false,
    launch: null,
    agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true,
    notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
  };
}

/** A Send later send: not sent yet, with the confirmed text. */
function makeScheduled(id: string, cardId: string, sentAt: string, at: string | null): CardSend {
  return {
    ...makeSend(id, cardId, sentAt, "scheduled"),
    beforeText: "",
    scheduledAt: at,
    scheduleMode: at === null ? "idle" : "time",
    scheduledText: "Fix the invoice total",
  };
}

const T1 = "2026-10-19T09:00:00.000Z";
const T2 = "2026-10-19T10:00:00.000Z";
const T3 = "2026-10-19T11:00:00.000Z";

export function describeCardSendsContract(ctx: ContractContext): void {
  describe("card sends (change herdr-integration)", () => {
    it("create then get returns the same send, get of a missing id returns null", async () => {
      const repos = ctx.getRepos();
      const send = { ...makeSend("s1", "card-1", T1), boardId: null, agent: null, createReplyCard: false };
      await repos.cardSends.create(send);
      expect(await repos.cardSends.get("s1")).toEqual(send);
      expect(await repos.cardSends.get("missing")).toBeNull();
      // The repository keeps its own copy.
      const stored = { ...send };
      send.paneLabel = "changed";
      expect(await repos.cardSends.get("s1")).toEqual(stored);
    });

    it("update merges the fields, returns the new send and stores it; a missing id throws a NotFoundError", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeSend("s1", "card-1", T1));
      const updated = await repos.cardSends.update("s1", {
        status: "replied",
        replyText: "Done.",
        replyCardId: "card-2",
        repliedAt: T2,
        createReplyCard: false,
      });
      const expected: CardSend = {
        ...makeSend("s1", "card-1", T1),
        status: "replied",
        replyText: "Done.",
        replyCardId: "card-2",
        repliedAt: T2,
        createReplyCard: false,
      };
      expect(updated).toEqual(expected);
      expect(await repos.cardSends.get("s1")).toEqual(expected);
      // update of a missing id throws a NotFoundError.
      await expect(repos.cardSends.update("missing", { status: "stopped" })).rejects.toMatchObject({
        name: "NotFoundError",
      });
    });

    it("two updates of different fields at the same time keep both changes", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeSend("s1", "card-1", T1));
      await Promise.all([
        repos.cardSends.update("s1", { status: "replied", replyText: "Done.", repliedAt: T2 }),
        repos.cardSends.update("s1", { createReplyCard: false, replyCardId: "card-2" }),
      ]);
      expect(await repos.cardSends.get("s1")).toMatchObject({
        status: "replied",
        replyText: "Done.",
        repliedAt: T2,
        createReplyCard: false,
        replyCardId: "card-2",
      });
    });

    it("latestByCardAndPane keeps the newest send of each pane of a card, newest first", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeSend("a-old", "card-a", T1));
      await repos.cardSends.create(makeSend("a-new", "card-a", T3));
      await repos.cardSends.create({ ...makeSend("a-other", "card-a", T2), paneId: "w1-2" });
      await repos.cardSends.create({ ...makeSend("a-remote", "card-a", T1), hostId: "remote-1" });
      // A tie: the later insertion wins (b-second before b-first, and before a-other).
      await repos.cardSends.create(makeSend("b-first", "card-b", T2));
      await repos.cardSends.create(makeSend("b-second", "card-b", T2));
      const latest = await repos.cardSends.latestByCardAndPane();
      expect(latest.map((send) => send.id)).toEqual(["a-new", "b-second", "a-other", "a-remote"]);
    });

    it("waiting returns the waiting sends only, sentAt ascending", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeSend("late", "card-a", T3));
      await repos.cardSends.create(makeSend("done", "card-b", T1, "replied"));
      await repos.cardSends.create(makeSend("early", "card-c", T1));
      await repos.cardSends.create(makeSend("ran", "card-d", T2, "ran"));
      const waiting = await repos.cardSends.waiting();
      expect(waiting.map((send) => send.id)).toEqual(["early", "late"]);
    });

    it("keeps the Send later fields, the planned window and held fields, and update turns a scheduled send into a real send (P10, shift-planner)", async () => {
      const repos = ctx.getRepos();
      const timed = makeScheduled("timed", "card-a", T1, T3);
      const idle = makeScheduled("idle", "card-b", T1, null);
      await repos.cardSends.create(timed);
      await repos.cardSends.create(idle);
      expect(await repos.cardSends.get("timed")).toEqual(timed);
      expect(await repos.cardSends.get("idle")).toEqual(idle);
      const started = await repos.cardSends.update("timed", { status: "waiting", sentAt: T3, beforeText: "before" });
      expect(started).toEqual({ ...timed, status: "waiting", sentAt: T3, beforeText: "before" });
      const cleared = await repos.cardSends.update("idle", { scheduleMode: "time", scheduledAt: T2, scheduledText: null });
      expect(cleared).toMatchObject({ scheduleMode: "time", scheduledAt: T2, scheduledText: null });
      // Keeps the planned window and held fields of the planner (change shift-planner).
      const send = {
        ...makeSend("p1", "card-a", T1, "scheduled"),
        scheduleMode: "planned" as const,
        plannedStart: "2026-10-26T13:00:00.000Z",
        plannedEnd: "2026-10-26T15:30:00.000Z",
      };
      await repos.cardSends.create(send);
      expect(await repos.cardSends.get("p1")).toEqual(send);
      // Place: a held send stays held across an update of another field.
      expect((await repos.cardSends.update("p1", { held: true })).held).toBe(true);
      expect((await repos.cardSends.update("p1", { status: "waiting" })).held).toBe(true);
      // Move the planned window.
      const moved = await repos.cardSends.update("p1", { plannedStart: "2026-10-26T16:10:00.000Z", plannedEnd: "2026-10-26T17:00:00.000Z" });
      expect(moved.plannedStart).toBe("2026-10-26T16:10:00.000Z");
      // Unplace: back to the pile, no window, not held.
      const unplaced = await repos.cardSends.update("p1", { scheduleMode: null, plannedStart: null, plannedEnd: null, held: false });
      expect(unplaced).toMatchObject({ scheduleMode: null, plannedStart: null, plannedEnd: null, held: false });
    });

    it("keeps the run options and the statistics of a direct send (toko-el-parity lot I)", async () => {
      const repos = ctx.getRepos();
      const send = { ...makeSend("d1", "card-a", T1), directArgs: ["--model", "opus", "--permission-mode", "plan"] };
      await repos.cardSends.create(send);
      expect(await repos.cardSends.get("d1")).toEqual(send);
      const stats = { model: "opus", durationMs: 38000, inputTokens: 1200, outputTokens: 300, cacheTokens: null, costUsd: 0.04 };
      expect(await repos.cardSends.update("d1", { stats })).toEqual({ ...send, stats });
      expect((await repos.cardSends.update("d1", { directArgs: [] })).directArgs).toEqual([]);
    });

    it("scheduled returns the scheduled sends only, sentAt ascending (P10)", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeScheduled("late", "card-a", T3, null));
      await repos.cardSends.create(makeSend("waiting", "card-b", T1));
      await repos.cardSends.create(makeScheduled("early", "card-c", T1, T2));
      await repos.cardSends.create({ ...makeScheduled("cancelled", "card-d", T2, T3), status: "stopped" });
      const scheduled = await repos.cardSends.scheduled();
      expect(scheduled.map((send) => send.id)).toEqual(["early", "late"]);
      expect(await repos.cardSends.waiting()).toHaveLength(1);
    });

    it("history: the sends of a pane or of its agent session, newest first, without the scheduled ones, by pages (H38)", async () => {
      const repos = ctx.getRepos();
      const at = (minute: number) => `2026-10-20T10:${String(minute).padStart(2, "0")}:00.000Z`;
      await repos.cardSends.create({ ...makeSend("a", "card-a", at(1), "replied"), templateNames: ["Plan only"], endedAt: at(2), replyFromFile: false });
      await repos.cardSends.create({ ...makeSend("b", "card-b", at(3), "failed"), paneId: "w9-9", agentSession: "s-1" });
      await repos.cardSends.create(makeScheduled("c", "card-c", at(4), null));
      await repos.cardSends.create(makeSend("d", "card-d", at(5), "stopped"));
      await repos.cardSends.create({ ...makeSend("e", "card-e", at(6), "replied"), paneId: "other" });
      await repos.cardSends.create({ ...makeSend("f", "card-f", at(7), "replied"), hostId: "h1" });
      const ids = async (session: string | null, before: { sentAt: string; id: string } | null, limit: number) =>
        (await repos.cardSends.history("local", "w1-1", session, before, limit)).map((send) => send.id);
      expect(await ids(null, null, 10)).toEqual(["d", "a"]);
      expect(await ids("s-1", null, 10)).toEqual(["d", "b", "a"]);
      expect(await ids("s-1", null, 2)).toEqual(["d", "b"]);
      expect(await ids("s-1", { sentAt: at(3), id: "b" }, 2)).toEqual(["a"]);
      const [first] = await repos.cardSends.history("local", "w1-1", null, { sentAt: at(5), id: "d" }, 1);
      expect(first).toMatchObject({ id: "a", templateNames: ["Plan only"], endedAt: at(2), replyFromFile: false });
    });

    it("history: a page boundary between two sends of the same time loses none of them (H38)", async () => {
      const repos = ctx.getRepos();
      const same = "2026-10-20T10:00:00.000Z";
      for (const id of ["x1", "x2", "x3"]) await repos.cardSends.create(makeSend(id, `card-${id}`, same, "replied"));
      const page = async (before: { sentAt: string; id: string } | null) =>
        (await repos.cardSends.history("local", "w1-1", null, before, 2)).map((send) => send.id);
      // The later insertion first.
      expect(await page(null)).toEqual(["x3", "x2"]);
      expect(await page({ sentAt: same, id: "x2" })).toEqual(["x1"]);
    });

    it("keeps the queue, forced start, launch, agent session, Clear context first, delivered and notify fields (H29, H30, H36, H49, H56, H58)", async () => {
      const repos = ctx.getRepos();
      const launch = {
        kind: "claude" as const,
        name: "prompt-forger",
        args: ["--dangerously-skip-permissions"],
        cwd: "/home/me/dev/toko",
        workspaceId: "w1",
        workspaceLabel: "FORGE",
        tabLabel: "sh",
      };
      const send = { ...makeScheduled("queued", "card-a", T1, null), queueOrder: 2, forcedStart: true, launch, agentSession: "s-1", templateNames: [], endedAt: null, replyFromFile: false, attachImages: false, sendContext: "whole" as const, templatesChosen: true, threadSendId: "first" };
      await repos.cardSends.create(send);
      expect(await repos.cardSends.get("queued")).toEqual(send);
      const moved = await repos.cardSends.update("queued", { queueOrder: 0.5, paneId: "w2-1", launch: null, forcedStart: false });
      expect(moved).toEqual({ ...send, queueOrder: 0.5, paneId: "w2-1", launch: null, forcedStart: false });
      expect((await repos.cardSends.update("queued", { launch })).launch).toEqual(launch);
      expect((await repos.cardSends.update("queued", { replyFromFile: true })).replyFromFile).toBe(true);
      expect((await repos.cardSends.update("queued", { attachImages: true })).attachImages).toBe(true);
      expect(await repos.cardSends.update("queued", { sendContext: "last", templatesChosen: false, threadSendId: null })).toMatchObject({ sendContext: "last", templatesChosen: false, threadSendId: null });
      // Keeps the Clear context first field (H49).
      {
        const send = { ...makeScheduled("cleared", "card-a", T1, null), clearFirst: true };
        await repos.cardSends.create(send);
        expect(await repos.cardSends.get("cleared")).toEqual(send);
        expect((await repos.cardSends.update("cleared", { clearFirst: false })).clearFirst).toBe(false);
      }
      // Keeps the delivered field (H56).
      {
        const send = { ...makeSend("rejected", "card-a", T1, "waiting"), delivered: false };
        await repos.cardSends.create(send);
        expect(await repos.cardSends.get("rejected")).toEqual(send);
        expect((await repos.cardSends.update("rejected", { delivered: true })).delivered).toBe(true);
        // An update of another field keeps it.
        expect((await repos.cardSends.update("rejected", { status: "failed", error: "Gone." })).delivered).toBe(true);
      }
      // The notify override of a send persists (H58).
      await repos.cardSends.create(makeSend("s1", "card-1", T1));
      const updated = await repos.cardSends.update("s1", { notifyNtfy: "off" });
      expect(updated.notifyNtfy).toBe("off");
      expect((await repos.cardSends.get("s1"))?.notifyNtfy).toBe("off");
      await repos.cardSends.update("s1", { notifyNtfy: "on" });
      expect((await repos.cardSends.get("s1"))?.notifyNtfy).toBe("on");
    });

    it("listForCard and listSince: sentAt ascending, then the insertion order (change card-time)", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.create(makeSend("late", "card-a", T3, "replied"));
      await repos.cardSends.create(makeSend("early", "card-a", T1, "replied"));
      await repos.cardSends.create(makeSend("other", "card-b", T2, "replied"));
      await repos.cardSends.create(makeSend("tie", "card-a", T1, "waiting"));
      const ids = (sends: CardSend[]) => sends.map((send) => send.id);
      expect(ids(await repos.cardSends.listForCard("card-a"))).toEqual(["early", "tie", "late"]);
      expect(ids(await repos.cardSends.listForCard("none"))).toEqual([]);
      expect(ids(await repos.cardSends.listSince(T2))).toEqual(["other", "late"]);
    });

    it("dependency edges: add, list by board, set kind, remove; a missing id throws a NotFoundError (change shift-planner)", async () => {
      const repos = ctx.getRepos();
      await repos.cardSends.addDependency({ id: "d1", boardId: "board-1", sendId: "s-down", dependsOnSendId: "s-up", kind: "hard" });
      await repos.cardSends.addDependency({ id: "d2", boardId: "board-1", sendId: "s-down2", dependsOnSendId: "s-up", kind: "soft" });
      await repos.cardSends.addDependency({ id: "d3", boardId: "board-2", sendId: "s-other", dependsOnSendId: "s-up", kind: "hard" });
      expect((await repos.cardSends.dependenciesForBoard("board-1")).map((edge) => edge.id)).toEqual(["d1", "d2"]);
      // The repository keeps its own copy.
      const edges = await repos.cardSends.dependenciesForBoard("board-1");
      if (edges[0] === undefined) throw new Error("missing edge");
      edges[0].kind = "soft";
      expect((await repos.cardSends.dependenciesForBoard("board-1"))[0]?.kind).toBe("hard");
      // Double-click toggle: hard becomes soft and back.
      await repos.cardSends.setDependencyKind("d1", "soft");
      expect((await repos.cardSends.dependenciesForBoard("board-1"))[0]?.kind).toBe("soft");
      await repos.cardSends.setDependencyKind("d1", "hard");
      expect((await repos.cardSends.dependenciesForBoard("board-1"))[0]?.kind).toBe("hard");
      await repos.cardSends.removeDependency("d1");
      expect((await repos.cardSends.dependenciesForBoard("board-1")).map((edge) => edge.id)).toEqual(["d2"]);
      // Dependency edges: set kind and remove of a missing id throw a NotFoundError.
      await expect(repos.cardSends.setDependencyKind("missing", "hard")).rejects.toMatchObject({ name: "NotFoundError" });
      await expect(repos.cardSends.removeDependency("missing")).rejects.toMatchObject({ name: "NotFoundError" });
    });

    it("remove deletes a planned send that has not run, and nothing else (change shift-planner)", async () => {
      const repos = ctx.getRepos();
      const planned = {
        ...makeSend("chip", "card-a", T1, "scheduled"),
        scheduleMode: "planned" as const,
        plannedStart: "2026-10-26T13:00:00.000Z",
        plannedEnd: "2026-10-26T13:30:00.000Z",
      };
      const sent = makeSend("sent", "card-a", T1, "replied");
      await repos.cardSends.create(planned);
      await repos.cardSends.create(sent);
      await repos.cardSends.remove("chip");
      expect(await repos.cardSends.get("chip")).toBeNull();
      expect((await repos.cardSends.get("sent"))?.status).toBe("replied");
      await expect(repos.cardSends.remove("chip")).rejects.toMatchObject({ name: "NotFoundError" });
    });
  });
}
