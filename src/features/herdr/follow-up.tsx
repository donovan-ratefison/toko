// Send of a follow-up card (change herdr-round-2, P9) or a hand-off card: the button of its strip row and of its
// floating editor. A hand-off card is any card with an arrow "handoff" to it: from an agent reply, or from the
// newest card of a stack (Hand off conversation, change card-stacks).
import type { ComponentProps } from "react";
import { Forward, Loader2, Send } from "lucide-react";
import { notify } from "@/app/notify";
import { useAppStore } from "@/app/store";
import type { CardSend } from "@/domain/herdr";
import { defaultAgent, defaultOtherAgent } from "@/herdr/default-agent";
import { followUpSendOf, HANDOFF_LABEL } from "@/herdr/thread";
import type { BoardLink } from "@/domain/types";
import { findPane } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { paneTitle } from "./HerdrSendDialogs";
import { useHerdrAvailable } from "./use-herdr-available";

export interface FollowUp {
  /** The send whose reply the card answers. Null: a hand-off card whose source is not an agent reply. */
  send: CardSend | null;
  /** Its pane is not in the live snapshot of its host, or the host is not live. */
  gone: boolean;
  /** A hand-off card (arrow "handoff"): the send goes to another agent. */
  handoff: boolean;
  /** The send of the card started and is not stored yet (herdrStarts). */
  sending: boolean;
}

/** True when an arrow labelled "handoff" goes to the card. */
export function isHandoffCard(boardLinks: BoardLink[], cardId: string): boolean {
  return boardLinks.some((link) => link.toCardId === cardId && link.label.trim().toLowerCase() === HANDOFF_LABEL);
}

/** The follow-up of a card that has no send yet, while Herdr is available. Else null. */
export function useFollowUp(cardId: string): FollowUp | null {
  const available = useHerdrAvailable();
  const sent = useAppStore((state) => state.cardSends[cardId] !== undefined);
  const send = useAppStore((state) => followUpSendOf(state.boardLinks, state.cardSendsByPane, cardId));
  const gone = useAppStore((state) => send !== null && findPane(state.herdrHosts[send.hostId], send.paneId) === null);
  const handoff = useAppStore((state) => isHandoffCard(state.boardLinks, cardId));
  const sending = useSendStarting(cardId);
  return !available || sent || (send === null && !handoff) ? null : { send, gone, handoff, sending };
}

/** True from the click on Send until the send is stored: the read of the screen and the copy of the files to Herdr
 * take some seconds. False after an error (the toast tells it). */
export function useSendStarting(cardId: string): boolean {
  return useAppStore((state) => state.herdrStarts[cardId]?.error === null);
}

/** Resolves when no card body write is in progress. */
function bodySaved(): Promise<void> {
  return new Promise((resolve) => {
    if (useAppStore.getState().saveState !== "saving") return resolve();
    const stop = useAppStore.subscribe((state) => {
      if (state.saveState === "saving") return;
      stop();
      resolve();
    });
  });
}

/** Opens the send confirmation for the agent of the reply. A hand-off card of a reply opens it on another agent
 * (none: no target, the user picks one). A hand-off card of another card opens it on the default agent of the card.
 * The editor writes its last changes on blur: the request reads the saved text. */
export async function sendFollowUp(cardId: string, send: CardSend | null): Promise<void> {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await bodySaved();
  const state = useAppStore.getState();
  const handoff = isHandoffCard(state.boardLinks, cardId);
  const target =
    send === null ? defaultAgent(state, cardId) : handoff ? (defaultOtherAgent(state, send) ?? { hostId: send.hostId, paneId: "" }) : send;
  if (target === null) {
    notify("No agent available");
    return;
  }
  state.requestSendToPane(cardId, target.hostId, target.paneId, { confirm: true });
}

/** "Send to <kind> · <name>", or "Send to agent" when the agent is gone, or "Hand off..." for a hand-off card.
 * One line, the name truncates: shrink replaces the shrink-0 of Button, else a long name pushes the button out of
 * the card. */
export function FollowUpButton({ followUp, className, ...props }: { followUp: FollowUp } & ComponentProps<typeof Button>) {
  const { send, gone, handoff, sending } = followUp;
  const who = send === null ? "agent" : paneTitle(send.agent ?? "agent", send.paneLabel);
  if (sending) {
    return (
      <Button size="xs" data-testid="follow-up-send" data-sending {...props} disabled className={cn("min-w-0 max-w-full shrink", className)}>
        <Loader2 aria-hidden className="motion-safe:animate-spin" />
        <span className="min-w-0 truncate">Sending...</span>
      </Button>
    );
  }
  if (handoff) {
    const title = send === null ? "Send this card to an agent." : `Send this card to an agent other than ${who}.`;
    return (
      <Button size="xs" data-testid="follow-up-send" data-handoff title={title} {...props} className={cn("min-w-0 max-w-full shrink", className)}>
        <Forward aria-hidden />
        <span className="min-w-0 truncate">Hand off...</span>
      </Button>
    );
  }
  return (
    <Button
      size="xs"
      data-testid="follow-up-send"
      data-gone={gone || undefined}
      title={gone ? `${who} is no longer available. Pick another agent.` : `Send this card to ${who}.`}
      {...props}
      className={cn("min-w-0 max-w-full shrink", className)}
    >
      <Send aria-hidden />
      <span className="min-w-0 truncate">{gone ? "Send to agent" : `Send to ${who}`}</span>
    </Button>
  );
}
