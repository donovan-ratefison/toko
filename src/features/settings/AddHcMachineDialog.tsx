// Add a machine of Herdr 2 (change herdr2-maintenance): Toko runs `hc machine add` with the SSH target and an
// optional name. When the machine has no hc, the dialog asks first, then runs it again with --install: hc copies
// this hc there.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { HerdrCommandError } from "@/domain/herdr";
import { addMachine } from "@/herdr/hc-client";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";

// Mounted only while the dialog is open: the fields reset on every open.
function MachineForm({ onDone, onAdded }: { onDone(): void; onAdded(): void }) {
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [asksInstall, setAsksInstall] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetError = target.trim() === "" ? "Enter how ssh reaches it." : null;

  const run = async (install: boolean) => {
    const program = useAppStore.getState().herdrHcProgram;
    if (program === null) return;
    setBusy(true);
    setError(null);
    try {
      await addMachine(
        platform.herdr,
        { kind: "hc", sshTarget: null, program, machine: null },
        { sshTarget: target.trim(), name: name.trim() === "" ? undefined : name.trim() },
        install,
      );
      onAdded();
      onDone();
    } catch (cause) {
      // hc has no hc there: ask, then --install copies this hc when the user accepts.
      if (cause instanceof HerdrCommandError && cause.code === "hc_missing" && !install) setAsksInstall(true);
      else setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (targetError === null && !asksInstall) void run(false);
      }}
      className="flex flex-col gap-4"
    >
      {asksInstall ? (
        <p className="text-[13px]">
          Herdr 2 is missing on <span className="font-mono">{target.trim()}</span>. Install it there? Toko runs{" "}
          <span className="font-mono">hc machine add --install</span>: it copies this hc to the machine.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hc-machine-target" className="text-xs">
              SSH target
            </Label>
            <Input
              id="hc-machine-target"
              data-testid="hc-machine-target"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder="vps, can@10.0.0.7, a Host of ~/.ssh/config"
              className="font-mono"
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hc-machine-name" className="text-xs">
              Name (optional)
            </Label>
            <Input
              id="hc-machine-name"
              data-testid="hc-machine-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="The host of the target"
              className="font-mono"
            />
          </div>
        </>
      )}
      {error !== null && (
        <p data-testid="hc-machine-error" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        {asksInstall ? (
          <Button type="button" data-testid="hc-machine-install" disabled={busy} onClick={() => void run(true)}>
            {busy && <Loader2 aria-hidden className="animate-spin" />}
            Install
          </Button>
        ) : (
          <Button type="submit" data-testid="hc-machine-submit" disabled={busy || target.trim() === ""}>
            {busy && <Loader2 aria-hidden className="animate-spin" />}
            Add
          </Button>
        )}
      </div>
    </form>
  );
}

export function AddHcMachineDialog({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  onAdded(): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="hc-machine-dialog" className="sm:max-w-[420px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Add a machine</DialogTitle>
        </DialogHeader>
        {open && <MachineForm onDone={() => onOpenChange(false)} onAdded={onAdded} />}
      </DialogContent>
    </Dialog>
  );
}
