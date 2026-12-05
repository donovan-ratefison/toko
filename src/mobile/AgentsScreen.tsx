// Agents: the Herdr agents of the desktop (cached for the offline display). A tap opens the sheet
// "Send a card": a card already on the desktop, or a new card queued on the agent.
import { useCallback, useEffect, useState } from "react";
import { MOBILE_LIMITS, type MobileAgent, type SendResponse } from "@/domain/mobile";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Label } from "@/ui/label";
import { Textarea } from "@/ui/textarea";
import { AgentRow, isSubmitKey, Note, RefreshButton, ScreenHeader, Sheet, targetKey } from "./parts";
import { request, useMobileStore } from "./store";

/** Cards of the sheet: the newest cards that are on the desktop. */
const SHEET_CARDS = 10;

function SendSheet({ agent, onClose }: { agent: MobileAgent; onClose(): void }) {
  const cards = useMobileStore((s) => s.cards);
  const [body, setBody] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = { hostId: agent.hostId, paneId: agent.paneId };
  const onDesktop = cards.filter((card) => card.state === "sent" || card.state === "queued").slice(0, SHEET_CARDS);

  function queueNew(): void {
    const text = body.trim();
    if (text === "") return;
    useMobileStore.getState().save(text, target);
    onClose();
  }

  async function send(cardId: string): Promise<void> {
    setBusyId(cardId);
    setError(null);
    const result = await request<SendResponse>("send", { cardId, ...target });
    setBusyId(null);
    if (result.ok) {
      useMobileStore.getState().markQueued(cardId, target);
      onClose();
    } else {
      setError(result.offline ? "Toko is not reachable. Try again later." : result.error);
    }
  }

  return (
    <Sheet title="Send a card" description={`To ${agent.name}, when the agent is idle.`}>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          queueNew();
        }}
      >
        <Label htmlFor="sheet-body">New card</Label>
        <Textarea
          id="sheet-body"
          value={body}
          maxLength={MOBILE_LIMITS.maxCardChars}
          placeholder="Write a card for this agent"
          className="max-h-[30dvh] min-h-24 text-base md:text-base"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (isSubmitKey(event)) {
              event.preventDefault();
              queueNew();
            }
          }}
        />
        <Button type="submit" className="h-11 text-base" disabled={body.trim() === ""}>
          Save and queue
        </Button>
      </form>

      <section aria-labelledby="sheet-cards" className="flex flex-col gap-2">
        <h3 id="sheet-cards" className="text-sm font-medium">
          Cards on the desktop
        </h3>
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {onDesktop.length === 0 ? (
          <p className="text-sm text-muted-foreground">No card of this phone is on the desktop yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {onDesktop.map((card) => (
              <li key={card.id} className="flex items-center gap-2 py-1 pr-1 pl-3">
                <p className="line-clamp-2 min-w-0 flex-1 text-sm break-words">{card.body}</p>
                <Button variant="outline" className="h-11 shrink-0" disabled={busyId !== null} onClick={() => void send(card.id)}>
                  {busyId === card.id ? "Sending..." : "Send"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}

export function AgentsScreen() {
  const agents = useMobileStore((s) => s.agents);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MobileAgent | null>(null);

  const load = useCallback(
    () =>
      useMobileStore
        .getState()
        .refreshAgents()
        .then((text) => {
          setError(text);
          setBusy(false);
        }),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = () => {
    setBusy(true);
    void load();
  };

  return (
    <>
      <ScreenHeader title="Agents" actions={<RefreshButton busy={busy} label="Refresh the agents" onClick={refresh} />} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error !== null && <Note error>{error}</Note>}
        {agents.length === 0 ? (
          error === null && <Note>{busy ? "Loading the agents..." : "No agents. Start an agent in Herdr on the desktop."}</Note>
        ) : (
          <ul className="divide-y divide-border border-b border-border">
            {agents.map((agent) => (
              <li key={targetKey(agent)}>
                <AgentRow agent={agent} onClick={() => setSelected(agent)} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        {selected !== null && <SendSheet agent={selected} onClose={() => setSelected(null)} />}
      </Dialog>
    </>
  );
}
