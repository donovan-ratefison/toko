// Switch model dialog (change herdr-agent-actions, H51, mockup S4): opened by Model > Custom... of the Agent group.
// Toko sends `/model <name>` to the agent.
import { useState, type FormEvent } from "react";
import { useAppStore } from "@/app/store";
import { findPane, paneName } from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";

const close = () => useAppStore.getState().requestModelSwitch(null);

/** The form. It mounts at each open, so the field starts empty. */
function ModelForm({ hostId, paneId }: { hostId: string; paneId: string }) {
  const pane = useAppStore((s) => findPane(s.herdrHosts[hostId], paneId));
  const [name, setName] = useState("");
  const model = name.trim();
  const kind = pane?.agent ?? "agent";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (model === "") return;
    void useAppStore.getState().switchAgentModel(hostId, paneId, model);
    close();
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <DialogHeader className="gap-1">
        <DialogTitle className="pr-6">Switch model</DialogTitle>
        <DialogDescription data-testid="herdr-model-agent" className="truncate text-xs">
          {pane === null ? paneId : paneName(pane)} ({kind})
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <Label htmlFor="herdr-model-input" className="text-xs">
          Model name
        </Label>
        <Input
          id="herdr-model-input"
          data-testid="herdr-model-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={kind === "pi" ? "glm-5.3 or provider/model" : "claude-opus-5-5 or sonnet"}
          spellCheck={false}
          autoComplete="off"
          autoFocus
          className="h-8 font-mono text-xs placeholder:font-sans"
        />
        <p className="text-xs text-muted-foreground">Toko sends /model &lt;name&gt; to the agent.</p>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" data-testid="herdr-model-cancel" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" data-testid="herdr-model-confirm" disabled={model === ""}>
          Switch
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ModelSwitchDialog() {
  const request = useAppStore((s) => s.herdrModelRequest);
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent data-testid="herdr-model-dialog" className="sm:max-w-[400px]">
        {request !== null && <ModelForm hostId={request.hostId} paneId={request.paneId} />}
      </DialogContent>
    </Dialog>
  );
}
