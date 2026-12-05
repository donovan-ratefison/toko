// The mock AI provider answers at once (the app waits 15 ms per word).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastAction, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { cleanerPlanOf } from "./robots";
import { CARD_WIDTH, GAP } from "@/domain/layout";
import { EMPTY_DOC } from "@/domain/card";
import { LOCAL_HOST_ID } from "@/domain/herdr";
import type { RobotInputPolicy } from "@/domain/types";
import { createCommandStack } from "@/app/commands";
import type { StoreContext } from "@/app/context";
import { LIBRARY_ROBOTS } from "@/features/dock/builtins";
import { markdownToDoc } from "@/features/editor/markdown";
import { LEGACY_LIBRARY_BODIES, seedLibraryRobots, tagOldLibraryAnswers, upgradeLibraryRecipes } from "./library-robots-seed";
import { resolvePlan } from "./plan-apply";
import type { BoardPlan } from "@/domain/plan";

vi.mock("sonner", () => ({ toast: vi.fn() }));

vi.mock("@/ai/mock", async (importOriginal) => {
  const mock = await importOriginal<typeof import("@/ai/mock")>();
  return { ...mock, createMockProvider: () => mock.createMockProvider({ chunkDelayMs: 0 }) };
});

describe("robot actions", () => {
  beforeEach(() => {
    vi.mocked(toast).mockClear();
  });

  async function seedRobot(
    app: TestApp,
    options: { policy?: RobotInputPolicy; dock?: boolean; transform?: string | null; plan?: boolean } = {},
  ): Promise<string> {
    const card = await app.repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd: "Do {{input}} well.", title: "Test robot" });
    await app.repos.robots.upsert({
      cardId: card.id,
      face: "R",
      description: "",
      group: null,
      inputPolicy: options.policy ?? "selection",
      model: "default",
      mockTransform: options.transform ?? null,
      output: options.plan === true ? "plan" : "text",
      autoApply: options.plan === true,
      library: { sinceDays: null, includeArchived: false },
      createdAt: card.createdAt,
    });
    if (options.dock === true) await app.repos.dockItems.add({ boardId: app.boardId, cardId: card.id });
    await app.refresh();
    return card.id;
  }

  it("requestRobotRun with the board policy takes the prompt cards of the board only", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app, { policy: "board", dock: true });
    const one = await seedCard(app.repos, "One");
    const two = await seedCard(app.repos, "Two");
    const archived = await seedCard(app.repos, "Old");
    await app.repos.cards.setStatus(archived.id, "archived");
    for (const card of [one, two, archived]) await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    await app.store.getState().requestRobotRun(robotId);
    expect(app.store.getState().robotRunRequest?.inputCardIds).toEqual([one.id, two.id]);
  });

  it("a library run writes card links in place of the [#id] citations", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app, { policy: "library", dock: true });
    // The mock answer quotes the first line of the user prompt.
    await app.store.getState().launchRobotRun({
      robotCardId: robotId,
      inputCardIds: [],
      system: "Test system.",
      user: "[#c6f45e] and [#ffffff]",
      model: "openrouter/auto",
      mockTransform: null,
      libraryLabels: { c6f45e: { label: "Lamia reply", cardId: "01926a1b-c6f45e" } },
    });
    await vi.waitFor(() => {
      expect(app.store.getState().robotRuns[0]?.status).toBe("done");
    });
    const run = app.store.getState().robotRuns[0];
    const body = (await app.repos.cards.get(run.resultCardId))?.bodyMd ?? "";
    expect(body).toContain("[Lamia reply](#card-01926a1b-c6f45e) and [#ffffff]");
    expect(body).not.toContain("[#c6f45e]");
  });

  it("launchRobotRun creates a placeholder, fills it when done, and the undo removes it", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app, { dock: true });
    const card = await seedCard(app.repos, "Input body", "Input card");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();

    await app.store.getState().launchRobotRun({
      robotCardId: robotId,
      inputCardIds: [card.id],
      system: "Test system.",
      user: "Say something.",
      model: "openrouter/auto",
      mockTransform: null,
    });
    await vi.waitFor(() => {
      expect(app.store.getState().robotRuns[0]?.status).toBe("done");
    });
    expect(await app.repos.runs.count()).toBe(1);

    const robotTitle = app.store.getState().robots.find((item) => item.robot.cardId === robotId)?.title;
    const run = app.store.getState().robotRuns[0];
    const result = await app.repos.cards.get(run.resultCardId);
    expect(result?.bodyMd).toContain("mock");
    expect(result?.title).toBe(`${robotTitle}: Input card`);
    const links = await app.repos.cards.listLinks(run.resultCardId);
    expect(links.filter((link) => link.relation === "derived_by_recipe").map((link) => link.toCardId).sort())
      .toEqual([card.id, robotId].sort());
    const boardLinks = app.store.getState().boardLinks;
    expect(boardLinks).toHaveLength(1);
    expect(boardLinks[0]?.label).toBe(robotTitle);
    // The arrow points to the new card, and the AI links are dashed green.
    expect(boardLinks[0]?.fromCardId).toBe(card.id);
    expect(boardLinks[0]?.aiStatus).toBe("ok");
    const placement = app.store.getState().placements.find((item) => item.cardId === run.resultCardId);
    // Round 11: right of the source, one clear step away (visible arrow, no overlap).
    expect(placement?.x).toBe(CARD_WIDTH + GAP * 2);

    // Undo removes the whole answer card.
    await app.store.getState().undo();
    expect(await app.repos.cards.get(run.resultCardId)).toBeNull();
  });

  describe("on a Herdr agent (H40, H41)", () => {
    async function herdrRun(app: TestApp, plan: boolean, hostId: string = LOCAL_HOST_ID): Promise<string | null> {
      const robotId = await seedRobot(app, { plan });
      const card = await seedCard(app.repos, "Input body", "Input card");
      await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
      await app.refresh();
      await app.store.getState().refreshHerdr();
      return app.store.getState().launchRobotRun({
        robotCardId: robotId,
        inputCardIds: [card.id],
        system: "Test system.",
        user: "Say something.",
        model: "openrouter/auto",
        mockTransform: null,
        herdr: { hostId, kind: "claude", args: ["--dangerously-skip-permissions"], folder: null },
      });
    }

    const robotsWorkspace = (app: TestApp) => {
      const host = app.store.getState().herdrHosts[LOCAL_HOST_ID];
      return host?.kind === "live" && host.snapshot.workspaces.some((w) => w.label === "Toko robots");
    };

    it("a text robot fills its card from result.md and logs provider herdr, model claude, no cost", async () => {
      const app = await makeApp();
      await herdrRun(app, false);
      await vi.waitFor(() => expect(app.store.getState().robotRuns[0]?.status).toBe("done"));
      const run = app.store.getState().robotRuns[0];
      expect((await app.repos.cards.get(run.resultCardId))?.bodyMd).toMatch(/^Answer from toko-test-robot-\w+ in a file\.$/);
      const [log] = await app.repos.runs.list();
      expect(log).toMatchObject({ provider: "herdr", model: "claude", inputTokens: 0, outputTokens: 0, costUsd: null, status: "ok" });
      // The tab of the run closes on success.
      await app.store.getState().refreshHerdr();
      expect(robotsWorkspace(app)).toBe(false);
    });

    it("a plan robot without result.json fails with a Close agent toast that closes the tab", async () => {
      const app = await makeApp();
      app.platform.herdr.control.setAnswerFiles("skip");
      await herdrRun(app, true);
      await vi.waitFor(() => expect(app.store.getState().robotRuns[0]?.status).toBe("error"));
      expect(lastToastMessage()).toBe("Robot run failed: The agent wrote no answer to result.json.");
      expect((await app.repos.runs.list())[0]).toMatchObject({ provider: "herdr", model: "claude", status: "error" });
      await app.store.getState().refreshHerdr();
      expect(robotsWorkspace(app)).toBe(true);
      const action = lastToastAction();
      expect(action?.label).toBe("Close agent");
      // The toast stays 20 s: it is the only way to close the agent from Toko.
      expect(vi.mocked(toast).mock.lastCall?.[1]).toMatchObject({ duration: 20_000 });
      action?.onClick();
      await flush();
      await app.store.getState().refreshHerdr();
      expect(robotsWorkspace(app)).toBe(false);
    });
  });

  it("discardRobotAnswer deletes the filled answer card and the undo restores it", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app, { dock: true });
    const card = await seedCard(app.repos, "Body");
    await app.store.getState().launchRobotRun({
      robotCardId: robotId,
      inputCardIds: [card.id],
      system: "s",
      user: "u",
      model: "openrouter/auto",
      mockTransform: null,
    });
    await vi.waitFor(() => {
      expect(app.store.getState().robotRuns[0]?.status).toBe("done");
    });
    const runId = app.store.getState().robotRuns[0].id;
    const resultId = app.store.getState().robotRuns[0].resultCardId;

    await app.store.getState().discardRobotAnswer(runId);
    expect(await app.repos.cards.get(resultId)).toBeNull();
    expect(app.store.getState().robotRuns.some((item) => item.id === runId)).toBe(false);
    await app.store.getState().undo();
    expect(await app.repos.cards.get(resultId)).not.toBeNull();
  });

  it("applyRobotRevision writes the answer into the input and drops the answer card", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app);
    const card = await seedCard(app.repos, "Old body");
    await app.store.getState().launchRobotRun({
      robotCardId: robotId,
      inputCardIds: [card.id],
      system: "s",
      user: "u",
      model: "openrouter/auto",
      mockTransform: null,
    });
    await vi.waitFor(() => {
      expect(app.store.getState().robotRuns[0]?.status).toBe("done");
    });
    const runId = app.store.getState().robotRuns[0].id;
    const resultId = app.store.getState().robotRuns[0].resultCardId;

    await app.store.getState().applyRobotRevision(runId);
    const rewritten = await app.repos.cards.get(card.id);
    expect(rewritten?.bodyMd).toContain("mock");
    expect(await app.repos.cards.get(resultId)).toBeNull();
    const revisions = await app.repos.cards.listRevisions(card.id);
    expect(revisions).toHaveLength(1);
    expect(revisions[0]?.source).toBe("ai");
  });

  it("morphIntoBot turns the card into a bot body, with an optional copy, and the undo restores everything", async () => {
    const app = await makeApp();
    const card = await seedCard(app.repos, "Prompt body", "Prompt card");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();

    // Keep a copy: a second card appears, the original becomes the bot.
    await app.store.getState().morphIntoBot(card.id, true);
    const morphed = await app.repos.cards.get(card.id);
    expect(morphed?.kind).toBe("recipe");
    const robot = await app.repos.robots.get(card.id);
    expect(robot?.inputPolicy).toBe("selection");
    expect(app.store.getState().dockItems.map((item) => item.cardId)).toContainEqual(card.id);
    const copies = Object.values(app.store.getState().cards).filter((item) => item.bodyMd === "Prompt body");
    expect(copies).toHaveLength(2);
    const copy = copies.find((item) => item.id !== card.id);
    expect(copy?.title).toBe("Prompt card");
    expect(copy?.kind).toBe("prompt");
    const copyPlacement = app.store.getState().placements.find((item) => item.cardId === copy?.id);
    expect(copyPlacement?.x).toBe(CARD_WIDTH + GAP);

    // Undo: kind back, bot gone, copy deleted.
    await app.store.getState().undo();
    expect((await app.repos.cards.get(card.id))?.kind).toBe("prompt");
    expect(await app.repos.robots.get(card.id)).toBeNull();
    expect(app.store.getState().dockItems.map((item) => item.cardId)).not.toContainEqual(card.id);
    expect(Object.values(app.store.getState().cards).filter((item) => item.bodyMd === "Prompt body")).toHaveLength(1);
  });

  it("removeBot keeps the card and the undo restores the bot", async () => {
    const app = await makeApp();
    const cardId = await seedRobot(app);
    await app.store.getState().removeBot(cardId);
    expect(await app.repos.robots.get(cardId)).toBeNull();
    expect(await app.repos.cards.get(cardId)).not.toBeNull();
    await app.store.getState().undo();
    expect(await app.repos.robots.get(cardId)).not.toBeNull();
  });

  it("runCleaner archives the planned cards, writes a report, and the undo restores everything", async () => {
    const app = await makeApp();
    const robotId = await seedRobot(app, { policy: "board", transform: "cleaner", dock: true });
    const keep = await seedCard(app.repos, "Unique body", "Keep");
    const first = await seedCard(app.repos, "Same body", "First");
    const second = await seedCard(app.repos, "Same body", "Second");
    const empty = await seedCard(app.repos, "   ", "Empty");
    for (const card of [keep, first, second, empty]) await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();

    const plan = cleanerPlanOf(app.store.getState());
    expect(plan.duplicateIds).toEqual([second.id]);
    expect(plan.emptyIds).toEqual([empty.id]);

    await app.store.getState().runCleaner(robotId, plan, "Cleaned 2 cards.");
    // The first copy stays; the second and the empty card are archived.
    expect(app.store.getState().cards[first.id]?.status).toBe("draft");
    expect(app.store.getState().cards[second.id]?.status).toBe("archived");
    expect(app.store.getState().cards[empty.id]?.status).toBe("archived");
    expect(app.store.getState().cards[keep.id]?.status).toBe("draft");
    const reports = Object.values(app.store.getState().cards).filter((card) => card.bodyMd === "Cleaned 2 cards.");
    expect(reports).toHaveLength(1);
    expect(await app.repos.runs.count()).toBe(1);

    await app.store.getState().undo();
    expect(app.store.getState().cards[first.id]?.status).toBe("draft");
    expect(app.store.getState().cards[empty.id]?.status).toBe("draft");
    expect(Object.values(app.store.getState().cards).filter((card) => card.bodyMd === "Cleaned 2 cards.")).toHaveLength(0);
  });

  it("the board input of The Cleaner ignores empty handling: the plan keeps the first copy", async () => {
    const app = await makeApp();
    const one = await seedCard(app.repos, "Alpha body");
    const two = await seedCard(app.repos, "alpha  BODY");
    await app.repos.boards.place({ boardId: app.boardId, cardId: one.id, x: 0, y: 0 });
    await app.repos.boards.place({ boardId: app.boardId, cardId: two.id, x: 0, y: 0 });
    await app.refresh();
    const plan = cleanerPlanOf(app.store.getState());
    expect(plan.duplicateIds).toEqual([two.id]);
    expect(plan.emptyIds).toEqual([]);
    expect(one.id).not.toBe(two.id);
  });
});

describe("library robots seed", () => {
  function contextOf(app: TestApp): StoreContext {
    return {
      set: app.store.setState,
      get: app.store.getState,
      platform: app.platform,
      stack: createCommandStack(),
      createRepositories: async () => app.repos,
    };
  }

  describe("seedLibraryRobots", () => {
    it("seeds the library robots once, to the shelf only", async () => {
      const app = await makeApp();
      app.platform.libraryRobotsSeeded = false;
      const ctx = contextOf(app);

      await seedLibraryRobots(ctx);
      const robots = await app.repos.robots.all();
      expect(robots).toHaveLength(5);
      expect(robots.every((robot) => robot.inputPolicy === "library" && robot.output === "text")).toBe(true);
      const weekly = robots.find((robot) => robot.face === "lucide:calendar-check");
      expect(weekly?.library).toEqual({ sinceDays: 7, includeArchived: false });
      expect(robots.find((robot) => robot.face === "lucide:shapes")?.library).toEqual({ sinceDays: null, includeArchived: true });
      expect(await app.repos.dockItems.itemsOfBoard(app.boardId)).toHaveLength(0);
      expect(app.platform.libraryRobotsSeeded).toBe(true);

      await seedLibraryRobots(ctx);
      expect(await app.repos.robots.all()).toHaveLength(5);

      // A deleted library robot does not come back.
      await app.repos.robots.delete(robots[0].cardId);
      await app.repos.cards.deleteCard(robots[0].cardId);
      await seedLibraryRobots(ctx);
      expect(await app.repos.robots.all()).toHaveLength(4);
    });
  });

  describe("upgradeLibraryRecipes", () => {
    it("upgrades an unedited old recipe, keeps an edited one, and ignores other robots", async () => {
      const app = await makeApp();
      app.platform.libraryRobotsSeeded = false;
      const ctx = contextOf(app);
      await seedLibraryRobots(ctx);
      const robots = await app.repos.robots.all();
      const cardOf = async (title: string) => {
        for (const robot of robots) {
          const card = await app.repos.cards.get(robot.cardId);
          if (card?.title === title) return card;
        }
        throw new Error(title);
      };
      const setBody = (id: string, body: string) => app.repos.cards.updateBody(id, markdownToDoc(body), body);
      const weekly = await cardOf("Weekly review");
      const scan = await cardOf("Pattern scan");
      await setBody(weekly.id, LEGACY_LIBRARY_BODIES["Weekly review"][0]);
      const edited = `${LEGACY_LIBRARY_BODIES["Pattern scan"][1]}\n\nMy own rule.`;
      await setBody(scan.id, edited);
      // A robot that is not a library robot, with a built-in title and an old body.
      const legacy = LEGACY_LIBRARY_BODIES["Organization review"][1];
      const other = await app.repos.cards.create({ bodyDoc: markdownToDoc(legacy), bodyMd: legacy, title: "Organization review" });
      await app.repos.robots.upsert({ ...robots[0], cardId: other.id, inputPolicy: "selection" });

      await upgradeLibraryRecipes(ctx);
      const newWeekly = LIBRARY_ROBOTS.find((robot) => robot.title === "Weekly review")!.bodyMd;
      expect((await app.repos.cards.get(weekly.id))?.bodyMd).toBe(newWeekly);
      expect((await app.repos.cards.get(scan.id))?.bodyMd).toBe(edited);
      expect((await app.repos.cards.get(other.id))?.bodyMd).toBe(legacy);

      // A second call changes nothing.
      const before = await app.repos.cards.get(weekly.id);
      await upgradeLibraryRecipes(ctx);
      expect(await app.repos.cards.get(weekly.id)).toEqual(before);
    });
  });

  describe("tagOldLibraryAnswers", () => {
    it("tags the old answers of library robots once, not the answers of other robots", async () => {
      const app = await makeApp();
      app.platform.libraryRobotsSeeded = false;
      app.platform.oldAnswersTagged = false;
      const ctx = contextOf(app);
      await seedLibraryRobots(ctx);
      const [robot] = await app.repos.robots.all();
      const other = await app.repos.cards.create({ bodyDoc: markdownToDoc("x"), bodyMd: "x", title: "Other robot" });
      await app.repos.robots.upsert({ ...robot, cardId: other.id, inputPolicy: "selection" });
      const answer = async (robotCardId: string) => {
        const card = await app.repos.cards.create({ bodyDoc: markdownToDoc("answer"), bodyMd: "answer" });
        await app.repos.cards.createLink(card.id, robotCardId, "derived_by_recipe");
        return card.id;
      };
      const oldAnswer = await answer(robot.cardId);
      const otherAnswer = await answer(other.id);
      const tagsOf = async (cardId: string) => ((await app.repos.tags.listForCards([cardId]))[cardId] ?? []).map((tag) => tag.name);

      await tagOldLibraryAnswers(ctx);
      expect(await tagsOf(oldAnswer)).toEqual(["bot-answer"]);
      expect(await tagsOf(otherAnswer)).toEqual([]);
      expect(app.platform.oldAnswersTagged).toBe(true);

      // A second call does nothing: a new old style answer stays untagged.
      const later = await answer(robot.cardId);
      await tagOldLibraryAnswers(ctx);
      expect(await tagsOf(later)).toEqual([]);
    });
  });
});

describe("plan actions", () => {
  describe("plan actions", () => {
    beforeEach(() => {
      vi.mocked(toast).mockClear();
    });

    async function seedPlaced(app: TestApp, title: string): Promise<string> {
      const card = await seedCard(app.repos, `Body of ${title}.`, title);
      await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 100, y: 100 });
      await app.refresh();
      return card.id;
    }

    function placementOf(app: TestApp, cardId: string) {
      return app.store.getState().placements.find((placement) => placement.cardId === cardId);
    }

    it("resolvePlan resolves the known targets and reports the others", async () => {
      const app = await makeApp();
      const cardId = await seedPlaced(app, "One");
      const resolution = resolvePlan(app.store.getState(), {
        operations: [
          { op: "createFrame", title: "September" },
          { op: "move", cardIds: [cardId, "ghost"], frame: "September" },
          { op: "move", cardIds: [cardId], frame: "Nowhere" },
        ],
      });
      expect(resolution.creates).toEqual([{ key: "title:September", title: "September" }]);
      expect(resolution.moves).toEqual([{ frameKey: "title:September", placementIds: [placementOf(app, cardId)?.id] }]);
      expect(resolution.skipped.map((skip) => skip.reason)).toEqual([
        "card ghost is not on this board",
        'unknown frame "Nowhere"',
      ]);
    });

    it("applyPlan creates the frame, moves the cards, and undo reverts everything", async () => {
      const app = await makeApp();
      const one = await seedPlaced(app, "One");
      const two = await seedPlaced(app, "Two");
      const before = placementOf(app, one);
      const plan: BoardPlan = {
        operations: [
          { op: "createFrame", title: "September" },
          { op: "move", cardIds: [one, two], frame: "September" },
        ],
      };
      await app.store.getState().applyPlan(plan);
      let state = app.store.getState();
      expect(state.frames).toHaveLength(1);
      const frame = state.frames[0];
      expect(frame.title).toBe("September");
      expect(placementOf(app, one)?.frameId).toBe(frame.id);
      expect(placementOf(app, one)?.sortIndex).toBe(0);
      expect(placementOf(app, two)?.frameId).toBe(frame.id);
      expect(placementOf(app, two)?.sortIndex).toBe(1);
      expect(lastToastMessage()).toContain("Plan applied");

      await state.undo();
      state = app.store.getState();
      expect(state.frames).toHaveLength(0);
      expect(placementOf(app, one)?.frameId).toBeNull();
      expect(placementOf(app, one)?.x).toBe(before?.x);
      expect(placementOf(app, one)?.y).toBe(before?.y);
    });

    it("applyPlan retitles, rewrites and archives, and undo restores the three", async () => {
      const app = await makeApp();
      const cardId = await seedPlaced(app, "One");
      const plan: BoardPlan = {
        operations: [
          { op: "retitle", cardId, title: "Renamed" },
          { op: "rebody", cardId, body: "New body." },
          { op: "archive", cardIds: [cardId] },
        ],
      };
      await app.store.getState().applyPlan(plan);
      let state = app.store.getState();
      expect(state.cards[cardId]?.title).toBe("Renamed");
      expect(state.cards[cardId]?.bodyMd).toBe("New body.");
      expect(state.cards[cardId]?.status).toBe("archived");

      await state.undo();
      state = app.store.getState();
      expect(state.cards[cardId]?.title).toBe("One");
      expect(state.cards[cardId]?.bodyMd).toBe("Body of One.");
      expect(state.cards[cardId]?.status).toBe("draft");
    });

    it("applyPlan creates synthesis cards into a planned frame and undo removes them whole", async () => {
      const app = await makeApp();
      const existing = await seedPlaced(app, "Existing");
      const plan: BoardPlan = {
        operations: [
          { op: "createFrame", title: "Synthesis" },
          { op: "createCard", title: "Topic one", body: "Summary one.", frame: "Synthesis" },
          { op: "createCard", title: "Topic two", body: "Summary two.", frame: "Synthesis" },
          { op: "createCard", title: "Loose note", body: "Not framed." },
        ],
      };
      await app.store.getState().applyPlan(plan);
      let state = app.store.getState();
      expect(state.frames).toHaveLength(1);
      const frame = state.frames[0];
      expect(frame.title).toBe("Synthesis");
      const topicOne = Object.values(state.cards).find((card) => card.title === "Topic one");
      const topicTwo = Object.values(state.cards).find((card) => card.title === "Topic two");
      const loose = Object.values(state.cards).find((card) => card.title === "Loose note");
      expect(topicOne?.bodyMd).toBe("Summary one.");
      const framedOne = state.placements.find((placement) => placement.cardId === topicOne?.id);
      const framedTwo = state.placements.find((placement) => placement.cardId === topicTwo?.id);
      expect(framedOne?.frameId).toBe(frame.id);
      expect(framedOne?.sortIndex).toBe(0);
      expect(framedTwo?.frameId).toBe(frame.id);
      expect(framedTwo?.sortIndex).toBe(1);
      expect(state.placements.find((placement) => placement.cardId === loose?.id)?.frameId).toBeNull();
      // The existing cards stay untouched.
      expect(placementOf(app, existing)?.frameId).toBeNull();
      expect(lastToastMessage()).toContain("3 new cards");

      await state.undo();
      state = app.store.getState();
      expect(Object.values(state.cards).filter((card) => card.title === "Topic one")).toHaveLength(0);
      expect(Object.values(state.cards).filter((card) => card.title === "Loose note")).toHaveLength(0);
      expect(state.frames).toHaveLength(0);
      expect(state.cards[existing]).toBeDefined();
    });

    it("resolvePlan skips a createCard whose frame does not exist", async () => {
      const app = await makeApp();
      const resolution = resolvePlan(app.store.getState(), {
        operations: [{ op: "createCard", title: "T", body: "B", frame: "Nowhere" }],
      });
      expect(resolution.newCards).toEqual([]);
      expect(resolution.skipped.map((skip) => skip.reason)).toEqual(['unknown frame "Nowhere"']);
    });
  });
});
