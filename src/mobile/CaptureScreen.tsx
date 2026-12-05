// Capture (default tab): write a card, optionally for an agent, and see the state of the cards of the phone.
// The card is saved on the phone first; the sync sends it to the desktop.
import { useState } from "react";
import { CircleAlert, Check, ListOrdered, Smartphone } from "lucide-react";
import { agoLabel } from "@/domain/dates";
import { MOBILE_LIMITS, type AgentTarget, type MobileAgent } from "@/domain/mobile";
import { Button } from "@/ui/button";
import { Label } from "@/ui/label";
import { Textarea } from "@/ui/textarea";
import type { LocalCard } from "./outbox";
import { AgentSelect, isSubmitKey, ScreenHeader } from "./parts";
import { agentName, useMobileStore } from "./store";

function CardState({ card, agents }: { card: LocalCard; agents: MobileAgent[] }) {
  const retry = useMobileStore((s) => s.retry);
  if (card.state === "error") {
    return (
      <div className="flex items-center gap-2">
        <p className="flex min-w-0 flex-1 items-start gap-1.5 text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">Error: {card.error}</span>
        </p>
        <Button variant="outline" className="h-11 shrink-0" onClick={() => retry(card.id)}>
          Retry
        </Button>
      </div>
    );
  }
  if (card.state === "local") {
    return (
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <Smartphone aria-hidden className="size-4 shrink-0" />
        Saved on phone
      </p>
    );
  }
  const target = card.state === "queued" ? card.target : undefined;
  return (
    <p className="flex items-start gap-1.5 text-muted-foreground">
      {target !== undefined ? <ListOrdered aria-hidden className="mt-0.5 size-4 shrink-0" /> : <Check aria-hidden className="mt-0.5 size-4 shrink-0" />}
      <span className="min-w-0 break-words">
        {target !== undefined ? `Queued on ${agentName(agents, target)}` : "On desktop"}
        {card.error !== undefined && `. Not queued: ${card.error}`}
      </span>
    </p>
  );
}

/** A card written on the phone, with its state. */
export function LocalCardItem({ card, agents, now }: { card: LocalCard; agents: MobileAgent[]; now: Date }) {
  return (
    <li data-testid="mobile-card" className="flex flex-col gap-1.5 px-4 py-3 text-sm">
      <p className="line-clamp-4 break-words whitespace-pre-wrap text-foreground">{card.body}</p>
      <div className="flex flex-col gap-1">
        <CardState card={card} agents={agents} />
        <time dateTime={card.createdAt} className="text-xs text-muted-foreground">
          {agoLabel(card.createdAt, now)}
        </time>
      </div>
    </li>
  );
}

export function CaptureScreen() {
  const cards = useMobileStore((s) => s.cards);
  const agents = useMobileStore((s) => s.agents);
  const [body, setBody] = useState("");
  const [target, setTarget] = useState<AgentTarget | undefined>(undefined);
  const now = new Date();

  function save(): void {
    const text = body.trim();
    if (text === "") return;
    useMobileStore.getState().save(text, target);
    setBody("");
  }

  return (
    <>
      <ScreenHeader title="Capture" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <form
          className="flex flex-col gap-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Label htmlFor="capture-body" className="sr-only">
            New card
          </Label>
          <Textarea
            id="capture-body"
            autoFocus
            value={body}
            maxLength={MOBILE_LIMITS.maxCardChars}
            placeholder="Write a card"
            className="max-h-[50dvh] min-h-32 text-base md:text-base"
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (isSubmitKey(event)) {
                event.preventDefault();
                save();
              }
            }}
          />
          <AgentSelect agents={agents} value={target} onChange={setTarget} noneLabel="No agent: keep in the Inbox" />
          <Button type="submit" className="h-11 text-base" disabled={body.trim() === ""}>
            Save
          </Button>
        </form>

        <section aria-labelledby="capture-cards" className="pb-4">
          <h2 id="capture-cards" className="px-4 pb-2 text-sm font-medium text-muted-foreground">
            Cards on this phone
          </h2>
          {cards.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">No cards yet. A saved card goes to the desktop Inbox at the next sync.</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {cards.map((card) => (
                <LocalCardItem key={card.id} card={card} agents={agents} now={now} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
