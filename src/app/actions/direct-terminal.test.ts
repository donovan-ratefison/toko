// Store test of Open in terminal (change toko-el-parity): a reply of a direct agent opens in a terminal, the agent is
// busy while it runs, and the new exchanges of the session file come to the thread of the reply.
import { describe, expect, it, vi } from "vitest";
import { flush, lastToastMessage, makeApp, seedCard } from "./test-support";
import { DIRECT_HOST_ID, type CardSend } from "@/domain/herdr";
import { findPane } from "@/herdr/view";

vi.mock("sonner", () => ({ toast: vi.fn() }));

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !check(); i++) await flush();
  expect(check()).toBe(true);
}

const SESSION_TEXT = [
  { type: "user", message: { role: "user", content: "Rename the total field." } },
  { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "The field is now total_due." }] } },
  { type: "user", message: { role: "user", content: "Run the tests." } },
  { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "---\ntitle: Tests pass\n---\nAll 12 tests pass." }] } },
]
  .map((entry) => JSON.stringify(entry))
  .join("\n");

describe("Open in terminal", () => {
  it("opens the session in a terminal, keeps the agent busy, then adds each exchange to the thread of the reply", async () => {
    const app = await makeApp();
    app.platform.herdr.control.setInstalled(false);
    app.platform.herdr.control.hc.setInstalled(false);
    app.platform.herdr.control.setReplyDelay(0);
    const state = () => app.store.getState();
    await state().refreshHerdr();
    await state().startNewAgent({
      cardId: null,
      hostId: DIRECT_HOST_ID,
      kind: "claude",
      args: ["--model", "opus"],
      command: "claude --model opus",
      folder: "~/dev/toko",
      name: "Docs",
      place: { kind: "direct" },
      replyCard: true,
    });
    const agentId = state().settings.herdr.direct.agents[0]?.id as string;
    const card = await seedCard(app.repos, "Fix the invoice total", "Invoice");
    await app.repos.boards.place({ boardId: app.boardId, cardId: card.id, x: 0, y: 0 });
    await app.refresh();
    await state().sendCardToAgent(card.id, DIRECT_HOST_ID, agentId);
    await until(() => state().cardSends[card.id]?.replyCardId != null);
    const send = state().cardSends[card.id] as CardSend;
    // The send keeps the session of its run.
    expect(send.agentSession).toBe("fake-session-1");

    const reads = vi
      .spyOn(app.platform.herdr, "readSession")
      .mockResolvedValueOnce({ path: "/s.jsonl", size: 100, text: "" })
      .mockResolvedValueOnce({ path: "/s.jsonl", size: 400, text: SESSION_TEXT });
    let closeTerminal = () => {};
    const terminal = vi.spyOn(app.platform.herdr, "openTerminal").mockImplementation(() => new Promise<void>((resolve) => (closeTerminal = resolve)));
    const opened = state().openInTerminal(send.id);
    await until(() => terminal.mock.calls.length === 1);
    expect(terminal).toHaveBeenCalledWith("/usr/local/bin/claude", ["--resume", "fake-session-1", "--model", "opus"], "~/dev/toko", null);
    // Busy while the terminal is open: the agent is working (a send waits in its queue), a second open is refused.
    expect(findPane(state().herdrHosts[DIRECT_HOST_ID], agentId)?.status).toBe("working");
    await state().openInTerminal(send.id);
    expect(lastToastMessage()).toBe("The terminal of Docs is already open.");

    closeTerminal();
    await opened;
    expect(reads.mock.calls.map(([query]) => [query.fromByte, query.maxBytes > 0])).toEqual([
      [0, false],
      [100, true],
    ]);
    expect(lastToastMessage()).toBe("2 exchanges of the terminal added.");
    expect(findPane(state().herdrHosts[DIRECT_HOST_ID], agentId)?.status).toBe("idle");

    // The thread: reply card -> prompt 1 -> reply 1 -> prompt 2 -> reply 2.
    const links = await app.repos.boards.listBoardLinks(app.boardId);
    const next = (from: string) => links.find((link) => link.fromCardId === from);
    const prompt1 = next(send.replyCardId as string);
    expect(prompt1?.label).toBe("follow-up");
    const first = state().cardSends[prompt1?.toCardId as string] as CardSend;
    expect(first).toMatchObject({ status: "replied", hostId: DIRECT_HOST_ID, paneId: agentId, agentSession: "fake-session-1", replyText: "The field is now total_due.", replyFromFile: true, threadSendId: send.id });
    const prompt2 = next(first.replyCardId as string);
    const second = state().cardSends[prompt2?.toCardId as string] as CardSend;
    expect(second).toMatchObject({ status: "replied", threadSendId: first.id, replyText: "---\ntitle: Tests pass\n---\nAll 12 tests pass." });
    expect((await app.repos.cards.get(prompt2?.toCardId as string))?.bodyMd).toBe("Run the tests.");
    expect((await app.repos.cards.get(second.replyCardId as string))?.title).toBe("Tests pass");
    const tags = await app.repos.tags.listForCards([first.cardId, second.cardId]);
    expect(Object.values(tags).map((list) => list.map((tag) => tag.name).sort())).toEqual([
      ["reply", "terminal"],
      ["reply", "terminal"],
    ]);
    // The agent keeps the session for its next send.
    expect(state().settings.herdr.direct.agents[0]?.sessionId).toBe("fake-session-1");
  });
});
