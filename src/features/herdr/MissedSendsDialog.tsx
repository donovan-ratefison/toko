// Missed scheduled sends (change herdr-round-2, P10): Send later sends whose time passed while Toko was closed.
// The user chooses for each one: Send now or Cancel. The dialog stays open until no send is left.
import { useAppStore } from "@/app/store";
import type { CardSend } from "@/domain/herdr";
import { sendTimeLabel } from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { paneTitle } from "./HerdrSendDialogs";

function cancel(sends: CardSend[]): void {
  const { stopWaiting } = useAppStore.getState();
  for (const send of sends) void stopWaiting(send.id);
}

function MissedRow({ send }: { send: CardSend }) {
  const title = useAppStore((state) => state.cards[send.cardId]?.title.trim() ?? "");
  const shownTitle = title || send.scheduledText?.split("\n")[0]?.trim() || "Untitled card";
  const when = send.scheduledAt === null ? "" : sendTimeLabel(send.scheduledAt);
  return (
    <li data-testid="herdr-missed-row" data-send-id={send.id} className="flex min-w-0 items-center gap-2 px-2.5 py-2">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="truncate text-[13px] font-medium">{shownTitle}</p>
        <p title={`${send.hostLabel}, ${send.placeLabel}`} className="truncate text-[11px] text-muted-foreground">
          {paneTitle(send.agent ?? "agent", send.paneLabel)} · {when}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="xs"
        data-testid="herdr-missed-send"
        onClick={() => useAppStore.getState().sendMissedSends([send.id])}
      >
        Send now
      </Button>
      <Button type="button" variant="ghost" size="xs" data-testid="herdr-missed-cancel" onClick={() => cancel([send])}>
        Cancel
      </Button>
    </li>
  );
}

export function MissedSendsDialog() {
  const missed = useAppStore((state) => state.herdrMissedSends);
  return (
    // No close button and no Escape: each send needs a choice.
    <Dialog open={missed.length > 0}>
      <DialogContent
        data-testid="herdr-missed-dialog"
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="sm:max-w-[480px]"
      >
        <DialogHeader>
          <DialogTitle>Missed scheduled sends</DialogTitle>
          <DialogDescription>Toko was closed at the planned time. Send these cards now, or cancel them.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-64 min-w-0 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {missed.map((send) => (
            <MissedRow key={send.id} send={send} />
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" variant="outline" data-testid="herdr-missed-cancel-all" onClick={() => cancel(missed)}>
            Cancel all
          </Button>
          <Button
            type="button"
            data-testid="herdr-missed-send-all"
            onClick={() => useAppStore.getState().sendMissedSends(missed.map((send) => send.id))}
          >
            Send all
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
