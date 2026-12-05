// Ask an agent (change view-mods, phase 4): the change to make in a mod. The store puts the card in the Inbox.
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { errorText } from "@/app/context";
import type { ModInfo } from "@/domain/mods";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Label } from "@/ui/label";
import { Textarea } from "@/ui/textarea";

// Mounted only while the dialog is open: the text resets on every open.
function AskForm({ onAsk, onDone }: { onAsk(change: string): Promise<void>; onDone(): void }) {
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (change.trim() === "" || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAsk(change.trim());
      onDone();
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="mod-change" className="text-xs">
          What should change?
        </Label>
        <Textarea
          id="mod-change"
          data-testid="mod-change"
          value={change}
          onChange={(event) => setChange(event.target.value)}
          className="max-h-60"
          autoFocus
        />
      </div>
      {error !== null && (
        <p role="alert" data-testid="mod-ask-error" className="text-xs break-words text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" data-testid="mod-ask" disabled={busy || change.trim() === ""}>
          {busy && <Loader2 aria-hidden className="animate-spin" />}
          Continue
        </Button>
      </DialogFooter>
    </form>
  );
}

/** mod null: closed. */
export function AskModDialog({ mod, onClose, onAsk }: { mod: ModInfo | null; onClose(): void; onAsk(change: string): Promise<void> }) {
  return (
    <Dialog
      open={mod !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid="ask-mod-dialog" className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Ask an agent to change {mod?.name}</DialogTitle>
          <DialogDescription>Toko puts a card for the agent in the Inbox, then opens the send dialog.</DialogDescription>
        </DialogHeader>
        {mod !== null && <AskForm onAsk={onAsk} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
