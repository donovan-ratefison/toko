// Store tests of the prompt templates of the Herdr sends (change herdr-round-3, R10), on the fake Herdr.
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { toast } from "sonner";
import { doc, flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import { ensureTag } from "./tags";
import { LOCAL_HOST_ID, type CardSend, type HerdrTransport } from "@/domain/herdr";
import { PROMPT_FOOTER_TAG, PROMPT_HEADER_TAG } from "@/domain/types";
import { replyFooter } from "@/herdr/reply-file";
import { agentLabel } from "@/herdr/provenance";
import { conversationCardText, conversationText } from "@/herdr/thread";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

function sendOf(app: TestApp, cardId: string): CardSend | undefined {
  return app.store.getState().cardSends[cardId];
}

/** A template card: title is the name, body is the text. */
async function template(app: TestApp, kind: "header" | "footer", name: string, text: string): Promise<string> {
  const tag = kind === "header" ? PROMPT_HEADER_TAG : PROMPT_FOOTER_TAG;
  const card = await seedCard(app.repos, text, name);
  await app.repos.tags.addToCard(card.id, (await ensureTag(app.repos, tag.name, tag.color)).id);
  return card.id;
}

async function placedCard(app: TestApp, body = "Fix the invoice total"): Promise<string> {
  const card = await seedCard(app.repos, body, "Invoice");
  await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
  await app.refresh();
  return card.id;
}

function remember(app: TestApp, key: string, header: string | null, footer: string | null): void {
  const state = app.store.getState();
  state.setSettings({ herdr: { ...state.settings.herdr, templateChoices: { ...state.settings.herdr.templateChoices, [key]: { header, footer } } } });
}

async function request(app: TestApp, cardId: string, paneId: string, options: { confirm?: boolean; later?: true } = { confirm: true }): Promise<void> {
  app.store.setState({ herdrSendRequest: null });
  app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, options);
  await until(() => app.store.getState().herdrSendRequest !== null);
}

const PLAN = "Make a plan for {{agent}}.";
const REPORT = "End with a report.";
const COMPOSED = "Make a plan for impl-invoice.\n\nFix the invoice total\n\nEnd with a report.";

/** The text of the last `herdr agent prompt` command. */
function lastPrompt(app: TestApp): string | undefined {
  const calls = vi.mocked(app.platform.herdr.exec).mock.calls.filter((call) => call[1][0] === "agent" && call[1][1] === "prompt");
  return calls.at(-1)?.[1][3];
}

/** A direct send always ends with the reply footer, with the real folder of the send. */
function withRealFooter(text: string, sendId: string): string {
  return `${text}\n\n${replyFooter(`/home/me/.cache/toko/herdr/${sendId}`)}`;
}

describe("prompt templates of the sends (R10)", () => {
  let app: TestApp;
  let plan: string;
  let report: string;
  let bugHunt: string;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
    await app.store.getState().refreshHerdr();
    plan = await template(app, "header", "Plan only", PLAN);
    report = await template(app, "footer", "Report", REPORT);
    bugHunt = await template(app, "header", "Bug hunt", "Find the root cause in {{folder}}.");
  });

  it("a direct send uses the remembered templates of the agent, the toast names them, and the send stores them (H38)", async () => {
    remember(app, "local|impl-invoice", plan, report);
    vi.spyOn(app.platform.herdr, "exec");
    const cardId = await placedCard(app);
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, cardId)?.status === "waiting");
    expect(lastToastMessage()).toBe("Sent to impl-invoice with Plan only and Report.");
    await until(() => sendOf(app, cardId)?.status === "replied");
    const send = sendOf(app, cardId) as CardSend;
    expect(lastPrompt(app)).toBe(withRealFooter(COMPOSED, send.id));
    expect(send.templateNames).toEqual(["Plan only", "Report"]);
  });

  it("the confirmation offers the templates, composes the text, and remembers the choice for the agent", async () => {
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1");
    const first = app.store.getState().herdrSendRequest;
    expect(first?.templates?.map((item) => [item.kind, item.name])).toEqual([
      ["header", "Bug hunt"],
      ["header", "Plan only"],
      ["footer", "Report"],
    ]);
    expect(first).toMatchObject({ choice: { header: null, footer: null }, body: "Fix the invoice total", text: "Fix the invoice total" });

    app.store.getState().setSendTemplate("header", plan);
    app.store.getState().setSendTemplate("footer", report);
    expect(app.store.getState().herdrSendRequest?.text).toBe(COMPOSED);
    app.store.getState().setSendTemplate("footer", null);
    expect(app.store.getState().herdrSendRequest?.text).toBe("Make a plan for impl-invoice.\n\nFix the invoice total");
    app.store.getState().setSendTemplate("footer", report);

    await app.store.getState().confirmHerdrSend({ replyCard: false });
    expect(app.store.getState().settings.herdr.templateChoices).toEqual({ "local|impl-invoice": { header: plan, footer: report } });
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(vi.mocked(toast)).toHaveBeenCalledWith("Sent to impl-invoice with Plan only and Report.", expect.anything());
    // The send stores the template names, header first (H38).
    expect(sendOf(app, cardId)?.templateNames).toEqual(["Plan only", "Report"]);

    // The next confirmation to this agent opens with the choice; another agent has none.
    await request(app, cardId, "w1:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({ choice: { header: plan, footer: report }, text: COMPOSED });
    await request(app, cardId, "w2:p1");
    expect(app.store.getState().herdrSendRequest?.choice).toEqual({ header: null, footer: null });

    // An archived template is None.
    await app.repos.cards.setStatus(plan, "archived");
    await request(app, cardId, "w1:p1");
    expect(app.store.getState().herdrSendRequest).toMatchObject({
      choice: { header: null, footer: report },
      text: "Fix the invoice total\n\nEnd with a report.",
    });
  });

  it("a scheduled send stores the composed text and the template names", async () => {
    remember(app, "local|impl-invoice", plan, report);
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1", { later: true });
    // Without the reply footer: the scheduled text is the composed text alone.
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: false });
    expect(sendOf(app, cardId)).toMatchObject({ status: "scheduled", scheduledText: COMPOSED, templateNames: ["Plan only", "Report"] });
    // The send keeps them when it starts, also when the remembered templates of the agent changed since.
    remember(app, "local|impl-invoice", bugHunt, null);
    vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(sendOf(app, cardId)?.templateNames).toEqual(["Plan only", "Report"]);
    expect(lastPrompt(app)).toBe(COMPOSED);
  });

  it("a scheduled send with the templates None keeps None at launch, not the remembered templates", async () => {
    remember(app, "local|impl-invoice", plan, report);
    const cardId = await placedCard(app);
    await request(app, cardId, "w1:p1", { later: true });
    app.store.getState().setSendTemplate("header", null);
    app.store.getState().setSendTemplate("footer", null);
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: false });
    // The confirmation remembers None for the agent: set the templates again, as another send can do.
    remember(app, "local|impl-invoice", plan, report);
    vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    expect(lastPrompt(app)).toBe("Fix the invoice total");
  });

  it("a scheduled follow-up keeps its Context choice: the launch puts the live conversation before the live card text", async () => {
    const sourceId = await placedCard(app);
    app.store.getState().requestSendToPane(sourceId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, sourceId)?.replyCardId != null);
    const replied = sendOf(app, sourceId) as CardSend;
    const before = new Set(Object.keys(app.store.getState().cards));
    await app.store.getState().replyToCard(replied.replyCardId as string);
    const cardId = Object.keys(app.store.getState().cards).find((id) => !before.has(id)) as string;
    await app.store.getState().updateCardBody(cardId, doc("Now the PDF export"), "Now the PDF export");

    await request(app, cardId, "w2:p1", { later: true });
    app.store.getState().setSendContext("whole");
    await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: false });
    // Edits after scheduling apply: the source card and the card itself.
    await app.store.getState().updateCardBody(sourceId, doc("Fix the invoice total and the tax"), "Fix the invoice total and the tax");
    await app.store.getState().updateCardBody(cardId, doc("Now the CSV export"), "Now the CSV export");
    vi.spyOn(app.platform.herdr, "exec");
    await app.store.getState().refreshHerdr();
    await until(() => sendOf(app, cardId)?.status === "replied");
    const { cards } = app.store.getState();
    const messages: [string, string][] = [
      ["You", "Fix the invoice total and the tax"],
      [agentLabel(replied), conversationCardText(cards[replied.replyCardId as string])],
    ];
    expect(lastPrompt(app)).toBe(conversationText(messages, ([role]) => role, ([, body]) => body, "Now the CSV export"));
  });

  it("a follow-up: header, then the Last exchange context, then the card text, then the footer", async () => {
    const sourceId = await placedCard(app);
    app.store.getState().requestSendToPane(sourceId, LOCAL_HOST_ID, "w1:p1");
    await until(() => sendOf(app, sourceId)?.replyCardId != null);
    const replied = sendOf(app, sourceId) as CardSend;
    const before = new Set(Object.keys(app.store.getState().cards));
    await app.store.getState().replyToCard(replied.replyCardId as string);
    const cardId = Object.keys(app.store.getState().cards).find((id) => !before.has(id)) as string;
    await app.store.getState().updateCardBody(cardId, doc("Now the PDF export"), "Now the PDF export");

    remember(app, "local|docs-check", plan, report);
    await request(app, cardId, "w2:p1");
    const { cards } = app.store.getState();
    const messages: [string, string][] = [
      ["You", conversationCardText(cards[sourceId])],
      [agentLabel(replied), conversationCardText(cards[replied.replyCardId as string])],
    ];
    const exchange = conversationText(messages, ([role]) => role, ([, body]) => body, "Now the PDF export");
    expect(app.store.getState().herdrSendRequest?.text).toBe(`Make a plan for docs-check.\n\n${exchange}\n\n${REPORT}`);
    // A retarget keeps the choice and sets the variables of the new agent.
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w1:p1");
    expect(app.store.getState().herdrSendRequest?.text).toBe(`Make a plan for impl-invoice.\n\nNow the PDF export\n\n${REPORT}`);
    app.store.getState().retargetHerdrSend(LOCAL_HOST_ID, "w2:p1");
    app.store.getState().setSendContext("none");
    expect(app.store.getState().herdrSendRequest?.text).toBe(`Make a plan for docs-check.\n\nNow the PDF export\n\n${REPORT}`);
  });
});

// Store tests of the card images sent to the Herdr agents (change herdr-round-3, R9), on the fake Herdr.
describe("card images of the sends", () => {
  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const JPEG = "data:image/jpeg;base64,/9j/4AAQ";
  const SVG = "data:image/svg+xml;base64,PHN2Zy8+";
  type ExecSpy = MockInstance<HerdrTransport["exec"]>;

  const PLACEHOLDERS = ["~/.cache/toko/herdr/<send>/image-1.png", "~/.cache/toko/herdr/<send>/image-2.jpg"];

  async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 100 && !check(); i++) await flush();
    expect(check()).toBe(true);
  }

  function sendOf(app: TestApp, cardId: string): CardSend | undefined {
    return app.store.getState().cardSends[cardId];
  }

  async function template(app: TestApp, kind: "header" | "footer", name: string, text: string): Promise<string> {
    const tag = kind === "header" ? PROMPT_HEADER_TAG : PROMPT_FOOTER_TAG;
    const card = await seedCard(app.repos, text, name);
    await app.repos.tags.addToCard(card.id, (await ensureTag(app.repos, tag.name, tag.color)).id);
    return card.id;
  }

  /** A card on the board with a PNG, an SVG (skipped: an agent can't read it) and a JPEG. */
  async function cardWithImages(app: TestApp, body = "Fix the invoice total"): Promise<string> {
    const card = await seedCard(app.repos, body, "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    for (const dataUrl of [PNG, SVG, JPEG]) await app.repos.cards.addImage(card.id, dataUrl);
    await app.refresh();
    return card.id;
  }

  async function request(app: TestApp, cardId: string, paneId: string, options: { confirm?: boolean; later?: true } = { confirm: true }): Promise<void> {
    app.store.setState({ herdrSendRequest: null });
    app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, paneId, options);
    await until(() => app.store.getState().herdrSendRequest !== null);
  }

  /** The texts of the `herdr agent prompt` commands, in order. */
  function promptTexts(exec: ExecSpy): string[] {
    return exec.mock.calls.flatMap((call) => {
      const args = call[1];
      return args[0] === "agent" && args[1] === "prompt" ? [args[3]] : [];
    });
  }

  /** The images that Toko wrote (a direct send also writes prompt.md for the reply footer). */
  function writtenImages(app: TestApp): { sshTarget: string | null; path: string; data: string }[] {
    return app.platform.herdr.control.writtenFiles().filter((file) => /\/image-\d+\./.test(file.path));
  }

  /** The image lines with the real paths of the send. */
  function realLines(sendId: string): string {
    return `Images:\n/home/me/.cache/toko/herdr/${sendId}/image-1.png\n/home/me/.cache/toko/herdr/${sendId}/image-2.jpg`;
  }

  describe("card images sent to the agents (R9)", () => {
    let app: TestApp;
    let exec: ExecSpy;
    let plan: string;
    let report: string;

    beforeEach(async () => {
      vi.mocked(toast).mockClear();
      app = await makeApp();
      await app.store.getState().refreshHerdr();
      exec = vi.spyOn(app.platform.herdr, "exec");
      plan = await template(app, "header", "Plan only", "Make a plan.");
      report = await template(app, "footer", "Report", "End with a report.");
    });

    it("a direct send writes the images, then sends their paths after the card text and before the footer", async () => {
      const herdr = app.store.getState().settings.herdr;
      app.store.getState().setSettings({ herdr: { ...herdr, templateChoices: { "local|impl-invoice": { header: plan, footer: report } } } });
      const cardId = await cardWithImages(app);
      app.store.getState().requestSendToPane(cardId, LOCAL_HOST_ID, "w1:p1");
      await until(() => sendOf(app, cardId)?.status === "replied");
      const send = sendOf(app, cardId) as CardSend;
      expect(writtenImages(app)).toEqual([
        { sshTarget: null, path: `/home/me/.cache/toko/herdr/${send.id}/image-1.png`, data: "iVBORw0KGgo=" },
        { sshTarget: null, path: `/home/me/.cache/toko/herdr/${send.id}/image-2.jpg`, data: "/9j/4AAQ" },
      ]);
      // A direct send always ends with the reply footer.
      const footer = replyFooter(`/home/me/.cache/toko/herdr/${send.id}`);
      expect(promptTexts(exec)).toEqual([`Make a plan.\n\nFix the invoice total\n\n${realLines(send.id)}\n\nEnd with a report.\n\n${footer}`]);
    });

    it("the confirmation shows placeholder paths; the send replaces them; the follow-up context comes first", async () => {
      const sourceId = await cardWithImages(app);
      app.store.getState().requestSendToPane(sourceId, LOCAL_HOST_ID, "w1:p1");
      await until(() => sendOf(app, sourceId)?.replyCardId != null);
      const replied = sendOf(app, sourceId) as CardSend;
      const before = new Set(Object.keys(app.store.getState().cards));
      await app.store.getState().replyToCard(replied.replyCardId as string);
      const cardId = Object.keys(app.store.getState().cards).find((id) => !before.has(id)) as string;
      await app.store.getState().updateCardBody(cardId, doc("Now the PDF export"), "Now the PDF export");
      await app.repos.cards.addImage(cardId, PNG);
      await app.repos.cards.addImage(cardId, JPEG);

      await request(app, cardId, "w2:p1");
      app.store.getState().setSendTemplate("header", plan);
      app.store.getState().setSendTemplate("footer", report);
      const { cards } = app.store.getState();
      const messages: [string, string][] = [
        ["You", conversationCardText(cards[sourceId])],
        [agentLabel(replied), conversationCardText(cards[replied.replyCardId as string])],
      ];
      const exchange = conversationText(messages, ([role]) => role, ([, body]) => body, "Now the PDF export");
      const placeholders = `Images:\n${PLACEHOLDERS.join("\n")}`;
      expect(app.store.getState().herdrSendRequest).toMatchObject({
        images: PLACEHOLDERS,
        text: `Make a plan.\n\n${exchange}\n\n${placeholders}\n\nEnd with a report.`,
      });
      app.store.getState().setSendContext("none");
      expect(app.store.getState().herdrSendRequest?.text).toBe(`Make a plan.\n\nNow the PDF export\n\n${placeholders}\n\nEnd with a report.`);
      app.store.getState().setSendContext("last");

      // Without the reply footer: the reply is the screen.
      await app.store.getState().confirmHerdrSend({ replyCard: false, replyInFile: false });
      await until(() => sendOf(app, cardId)?.status === "replied");
      const send = sendOf(app, cardId) as CardSend;
      expect(promptTexts(exec).at(-1)).toBe(`Make a plan.\n\n${exchange}\n\n${realLines(send.id)}\n\nEnd with a report.`);
      // The echo of the sent text, image lines included, is not in the reply.
      expect(send.replyText).not.toContain("> Make a plan.");
    });

    it("Attach images off: no file, no image lines", async () => {
      const cardId = await cardWithImages(app);
      await request(app, cardId, "w1:p1");
      await app.store.getState().confirmHerdrSend({ attachImages: false, replyInFile: false });
      await until(() => sendOf(app, cardId)?.status === "replied");
      expect(app.platform.herdr.control.writtenFiles()).toEqual([]);
      expect(promptTexts(exec)).toEqual(["Fix the invoice total"]);
    });

    it("a failed copy fails the send: nothing is sent and nothing is stored", async () => {
      vi.spyOn(app.platform.herdr, "writeFile").mockRejectedValue(new Error("disk full"));
      const cardId = await cardWithImages(app);
      await request(app, cardId, "w1:p1");
      await app.store.getState().confirmHerdrSend();
      await until(() => lastToastMessage() !== undefined);
      expect(lastToastMessage()).toBe("Can't copy the images to This computer: disk full");
      expect(promptTexts(exec)).toEqual([]);
      expect(sendOf(app, cardId)).toBeUndefined();
    });

    it("a scheduled send keeps the choice in its text and writes the images when it fires", async () => {
      const cardId = await cardWithImages(app);
      // w1:p3 is a working agent: When idle waits.
      await request(app, cardId, "w1:p3", { later: true });
      await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, replyInFile: false });
      const scheduled = sendOf(app, cardId) as CardSend;
      expect(scheduled.scheduledText).toBe(`Fix the invoice total\n\nImages:\n${PLACEHOLDERS.join("\n")}`);
      expect(app.platform.herdr.control.writtenFiles()).toEqual([]);

      app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardId)?.status === "replied");
      expect(app.platform.herdr.control.writtenFiles().map((file) => file.path)).toEqual([
        `/home/me/.cache/toko/herdr/${scheduled.id}/image-1.png`,
        `/home/me/.cache/toko/herdr/${scheduled.id}/image-2.jpg`,
      ]);
      expect(promptTexts(exec)).toEqual([`Fix the invoice total\n\n${realLines(scheduled.id)}`]);
    });

    it("a scheduled send with Attach images off writes no image file at launch", async () => {
      const cardId = await cardWithImages(app);
      await request(app, cardId, "w1:p3", { later: true });
      await app.store.getState().confirmHerdrSend({ schedule: { mode: "idle" }, attachImages: false, replyInFile: false });
      expect(sendOf(app, cardId)?.scheduledText).toBe("Fix the invoice total");
      app.platform.herdr.control.setStatus(null, "w1:p3", "idle");
      await app.store.getState().refreshHerdr();
      await until(() => sendOf(app, cardId)?.status === "replied");
      expect(writtenImages(app)).toEqual([]);
    });

    it("Run in terminal never attaches the images", async () => {
      const cardId = await cardWithImages(app);
      await request(app, cardId, "w2:p2", {});
      expect(app.store.getState().herdrSendRequest).toMatchObject({ kind: "run", text: "Fix the invoice total" });
      expect(app.store.getState().herdrSendRequest?.images).toBeUndefined();
    });
  });
});
