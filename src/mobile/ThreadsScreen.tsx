// Threads: the conversations of the last 14 days by board, and one conversation as bubbles with a reply box.
// ThreadView also opens a card of the Boards tab, with "Send to agent".
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { v7 as uuidv7 } from "uuid";
import type { MobileAgent, ReplyResponse, SendResponse, ThreadResponse, ThreadsResponse, ThreadSummary } from "@/domain/mobile";
import { threadSections } from "@/features/threads/sections";
import { ThreadComposer, ThreadMessages, ThreadRows } from "@/features/threads/thread-parts";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { AgentRow, listOf, Note, RefreshButton, ScreenHeader, Sheet, targetKey, useLoad } from "./parts";
import { request, useMobileStore } from "./store";

/** An open conversation refreshes this often while a send waits or the agent works. */
const LIVE_REFRESH_MS = 10_000;

/** The agents of the cache. A tap queues the card on the agent. */
function AgentPicker({ onPick }: { onPick(agent: MobileAgent): void }) {
  const agents = useMobileStore((s) => s.agents);
  return (
    <Sheet title="Send to agent" description="Toko sends the card when the agent is idle.">
      {agents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No agents. Start an agent in Herdr on the desktop.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {agents.map((agent) => (
            <li key={targetKey(agent)}>
              <AgentRow agent={agent} onClick={() => onPick(agent)} />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

interface ThreadViewProps {
  /** A card of the conversation: the newest card, or any card from the Boards tab. */
  cardId: string;
  title: string;
  backLabel: string;
  onBack(): void;
  /** Shows "Send to agent" for cardId. */
  canSend?: boolean;
}

export function ThreadView({ cardId: openedCardId, title, backLabel, onBack, canSend = false }: ThreadViewProps) {
  const [cardId, setCardId] = useState(openedCardId);
  const { data, busy, error, load, refresh } = useLoad<ThreadResponse>("thread", JSON.stringify({ cardId }));
  const [text, setText] = useState("");
  // One id per draft: a retry after a lost answer creates nothing new on the desktop.
  const [replyId, setReplyId] = useState(() => uuidv7());
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // The phone does not show the draft that the owner writes on the desktop.
  const messages = (listOf(data?.messages) ?? []).filter((message) => message.draft !== true);
  const thread = data === null ? null : { ...data, messages };
  const count = messages.length;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count]);

  // Live refresh while a send waits or the agent works, only while the page is visible.
  const live = data !== null && (data.pending || data.agent?.status === "working");
  useEffect(() => {
    if (!live) return;
    let timer: number | undefined;
    const update = () => {
      window.clearInterval(timer);
      timer = document.visibilityState === "visible" ? window.setInterval(() => void load(), LIVE_REFRESH_MS) : undefined;
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.clearInterval(timer);
    };
  }, [live, load]);

  async function reply(): Promise<void> {
    const body = text.trim();
    const replyTo = data?.replyTo;
    if (body === "" || replyTo == null || sending) return;
    setSending(true);
    setSendError(null);
    const result = await request<ReplyResponse>("reply", { id: replyId, afterCardId: replyTo.cardId, body });
    setSending(false);
    if (!result.ok) {
      setSendError(result.offline ? "Toko is not reachable. The reply waits in the box." : result.error);
      return;
    }
    setText("");
    setReplyId(uuidv7());
    setCardId(result.data.cardId);
  }

  async function sendTo(agent: MobileAgent): Promise<void> {
    setPicking(false);
    setSending(true);
    setSendError(null);
    setSentTo(null);
    const target = { hostId: agent.hostId, paneId: agent.paneId };
    const result = await request<SendResponse>("send", { cardId: openedCardId, ...target });
    setSending(false);
    if (!result.ok) {
      setSendError(result.offline ? "Toko is not reachable. Try again later." : result.error);
      return;
    }
    useMobileStore.getState().markQueued(openedCardId, target);
    setSentTo(agent.name);
    void load();
  }

  const replyTo = data?.replyTo ?? null;
  const now = new Date();

  return (
    <>
      <ScreenHeader
        title={title}
        before={
          <Button variant="ghost" size="icon" className="size-11" aria-label={backLabel} onClick={onBack}>
            <ArrowLeft aria-hidden className="size-5" />
          </Button>
        }
        actions={<RefreshButton busy={busy} label="Refresh the thread" onClick={refresh} />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error !== null && <Note error>{error}</Note>}
        {data === null && error === null && <Note>{busy ? "Loading the thread..." : "The thread is not available offline."}</Note>}
        <ThreadMessages thread={thread} now={now} />
        <div ref={endRef} />
      </div>
      {data !== null && (
        <div className="flex shrink-0 flex-col gap-2 border-t border-border p-2">
          {canSend && (
            <Button variant="outline" className="h-11 text-base" disabled={sending}
              onClick={() => {
                setPicking(true);
                void useMobileStore.getState().refreshAgents();
              }}
            >
              <Send aria-hidden className="size-4" />
              Send to agent
            </Button>
          )}
          {sentTo !== null && (
            <p role="status" className="px-2 text-sm text-muted-foreground">
              Queued on {sentTo}. Toko sends the card when the agent is idle.
            </p>
          )}
          {replyTo === null ? (
            !canSend && <p className="px-2 py-3 text-sm text-muted-foreground">No agent to reply to. Start the agent on the desktop.</p>
          ) : (
            <ThreadComposer label={`Reply to ${replyTo.agentLabel}`} value={text} onChange={setText} onSubmit={() => void reply()} sending={sending} />
          )}
          {sendError !== null && (
            <p role="alert" className="px-2 text-sm text-destructive">
              {sendError}
            </p>
          )}
        </div>
      )}
      <Dialog open={picking} onOpenChange={setPicking}>
        {picking && <AgentPicker onPick={(picked) => void sendTo(picked)} />}
      </Dialog>
    </>
  );
}

export function ThreadsScreen() {
  const { data, busy, error, refresh } = useLoad<ThreadsResponse>("threads", "{}");
  const [open, setOpen] = useState<ThreadSummary | null>(null);
  const now = new Date();

  if (open !== null) {
    return <ThreadView cardId={open.leafCardId} title={open.title} backLabel="Back to the threads" onBack={() => setOpen(null)} />;
  }

  const sections = threadSections(listOf(data?.threads) ?? []);
  return (
    <>
      <ScreenHeader title="Threads" actions={<RefreshButton busy={busy} label="Refresh the threads" onClick={refresh} />} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error !== null && <Note error>{error}</Note>}
        {sections.length === 0 && error === null && (
          <Note>{busy ? "Loading the threads..." : data === null ? "The threads are not available offline." : "No threads in the last 14 days."}</Note>
        )}
        <ThreadRows sections={sections} now={now} onOpen={setOpen} />
      </div>
    </>
  );
}
