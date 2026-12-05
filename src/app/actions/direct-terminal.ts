// Open in terminal (change toko-el-parity, lot 3): the conversation of a reply of a direct agent goes on in a system
// terminal, in the interactive mode of the agent. While the terminal is open the agent is working (holdForTerminal):
// a new send to it waits in its queue. When the terminal ends, the new exchanges of the session file come to the
// thread of the reply, each as a prompt card and a reply card of a send of the agent.
import { errorText, guard, reload, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { ensureTag } from "@/app/actions/tags";
import { conversationBoard, createFollowUp } from "@/app/actions/threads";
import type { AppState } from "@/app/state";
import type { Repositories } from "@/data/repositories";
import { DIRECT_HOST_ID, type CardSend, type DirectAgent, type HerdrPane, type HerdrSnapshot } from "@/domain/herdr";
import { newId, nowIso } from "@/domain/ids";
import { holdForTerminal, terminalArgs } from "@/herdr/direct-client";
import { sessionExchanges, type SessionExchange } from "@/herdr/session-file";
import { findPane, isDirectHost } from "@/herdr/view";

export type DirectTerminalKeys = "openInTerminal";

/** The largest part of a session file that Toko reads after a terminal. ponytail: a longer terminal session loses its
 * first exchanges; read in parts if that happens. */
const MAX_SESSION_BYTES = 64 * 1024 * 1024;
/** The tags of the prompt card of an exchange of the terminal. */
const TERMINAL_TAGS = ["reply", "terminal"];

/** Open in terminal applies to a replied send of a direct agent with a session and a reply card. */
export function canOpenInTerminal(send: CardSend): boolean {
  return isDirectHost(send.hostId) && send.status === "replied" && send.agentSession !== null && send.replyCardId !== null;
}

/** The helpers of the Herdr actions that a send of an exchange uses. */
export interface DirectTerminalHelpers {
  newSend(cardId: string, hostId: string, snapshot: HerdrSnapshot, pane: HerdrPane, fields: Pick<CardSend, "status" | "createReplyCard" | "beforeText" | "boardId">): CardSend;
  addReplyCard(send: CardSend, undoable: boolean): Promise<void>;
}

export function createDirectTerminalActions(ctx: StoreContext, helpers: DirectTerminalHelpers): Pick<AppState, DirectTerminalKeys> {
  const repositories = () => ctx.get().repos as Repositories;

  /** Adds each exchange after the reply card of the send: a prompt card with the terminal tags and a "follow-up" arrow,
   * then a replied send of the agent on it and its reply card. The next exchange follows the previous reply card. */
  async function addExchanges(send: CardSend, agent: DirectAgent, session: string, exchanges: SessionExchange[]): Promise<void> {
    const repos = repositories();
    const host = ctx.get().herdrHosts[DIRECT_HOST_ID];
    const pane = findPane(host, agent.id);
    if (host?.kind !== "live" || pane === null) throw new Error("This direct agent was removed. The exchanges of the terminal stay in the terminal.");
    const tags = await Promise.all(TERMINAL_TAGS.map((name) => ensureTag(repos, name, "zinc")));
    let previous = send;
    let from = send.replyCardId as string;
    const { boardId } = await conversationBoard(ctx, from);
    for (const { prompt, answer } of exchanges) {
      const promptId = newId();
      const placedOn = await createFollowUp(ctx, promptId, from, boardId, prompt, []);
      for (const tag of tags) await repos.tags.addToCard(promptId, tag.id);
      // addReplyCard puts the reply card right of the prompt card when the board on screen has it.
      await reload(ctx);
      const now = nowIso();
      const next: CardSend = {
        ...helpers.newSend(promptId, DIRECT_HOST_ID, host.snapshot, pane, { status: "replied", createReplyCard: true, beforeText: "", boardId: placedOn }),
        agentSession: session,
        replyText: answer,
        replyFromFile: true,
        repliedAt: now,
        endedAt: now,
        delivered: true,
        threadSendId: previous.id,
      };
      await repos.cardSends.create(next);
      await helpers.addReplyCard(next, false);
      previous = (await repos.cardSends.get(next.id)) ?? next;
      from = previous.replyCardId ?? promptId;
    }
  }

  /** Opens the session of the reply of the send in a terminal, then adds its new exchanges to the thread. Ends when
   * the terminal ends. Errors are toasts. */
  function openInTerminal(sendId: string): Promise<void> {
    return guard(ctx, async () => {
      const send = await repositories().cardSends.get(sendId);
      if (send === null || !canOpenInTerminal(send)) return;
      const session = send.agentSession as string;
      const { settings, herdrDirectPrograms } = ctx.get();
      if (!settings.herdr.direct.enabled) throw new Error("Direct agents are off. Turn them on in Settings > Features.");
      const agent = settings.herdr.direct.agents.find((item) => item.id === send.paneId);
      if (agent === undefined) throw new Error("This direct agent was removed.");
      const program = herdrDirectPrograms[agent.kind];
      if (program === null) throw new Error(`${agent.kind} is not installed on this computer.`);
      const transport = ctx.platform.herdr;
      const read = (fromByte: number, maxBytes: number) =>
        transport.readSession({ kind: agent.kind, session, cwd: null, sinceMs: null, fromByte, maxBytes }).catch(() => null);
      const message = await holdForTerminal(agent, session, async () => {
        // The agent shows working: a new send to it waits in its queue.
        await ctx.get().refreshHerdr(DIRECT_HOST_ID);
        // The size of the session file now: the exchanges of the terminal come after it.
        const start = await read(0, 0);
        let failure: string | null = null;
        try {
          await transport.openTerminal(program, terminalArgs(agent.kind, session, agent.args), agent.cwd, settings.herdr.direct.terminal || null);
        } catch (error) {
          failure = errorText(error).replace(/^no-terminal: /, "").replace(/\.$/, "");
        }
        const end = start === null ? null : await read(start.size, MAX_SESSION_BYTES);
        const exchanges = end === null ? [] : sessionExchanges(agent.kind, end.text);
        if (exchanges.length > 0) {
          await addExchanges(send, agent, session, exchanges);
          return exchanges.length === 1 ? "1 exchange of the terminal added." : `${exchanges.length} exchanges of the terminal added.`;
        }
        if (failure !== null) return `Can't open a terminal: ${failure}.`;
        if (end === null) return "Toko can't read the session file. The exchanges of the terminal stay in the terminal.";
        return "The conversation continues from the board.";
      });
      // The agent is idle again: its queue goes on.
      await ctx.get().refreshHerdr(DIRECT_HOST_ID);
      notify(message);
    });
  }

  return { openInTerminal };
}
