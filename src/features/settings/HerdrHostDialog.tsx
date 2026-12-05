// Add or edit an SSH host of Herdr (change herdr-integration, design 5.4).
import { useState } from "react";
import { useAppStore } from "@/app/store";
import type { HerdrRemoteHost } from "@/domain/herdr";
import { newId } from "@/domain/ids";
import { validSshTarget } from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
      {error !== null && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

// Mounted only while the dialog is open: the fields reset on every open.
function HostForm({ host, onDone }: { host: HerdrRemoteHost | null; onDone(): void }) {
  const herdr = useAppStore((s) => s.settings.herdr);
  const setSettings = useAppStore((s) => s.setSettings);
  const refreshHerdr = useAppStore((s) => s.refreshHerdr);
  const [label, setLabel] = useState(host?.label ?? "");
  const [target, setTarget] = useState(host?.sshTarget ?? "");
  const [program, setProgram] = useState(host?.program ?? "herdr");
  const [checked, setChecked] = useState(false);

  const nameError = label.trim() === "" ? "Enter a name." : null;
  const targetError = validSshTarget(target.trim())
    ? null
    : "Enter a valid SSH target, for example atlas or me@atlas.example.";

  const submit = () => {
    setChecked(true);
    if (nameError !== null || targetError !== null) return;
    const saved: HerdrRemoteHost = {
      id: host?.id ?? newId(),
      label: label.trim(),
      sshTarget: target.trim(),
      program: program.trim() || "herdr",
      recentFolders: host?.recentFolders ?? [],
    };
    const remoteHosts =
      host === null ? [...herdr.remoteHosts, saved] : herdr.remoteHosts.map((item) => (item.id === saved.id ? saved : item));
    setSettings({ herdr: { ...herdr, remoteHosts } });
    void refreshHerdr(saved.id);
    onDone();
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
    >
      <Field id="herdr-host-name" label="Name" error={checked ? nameError : null}>
        <Input
          id="herdr-host-name"
          data-testid="herdr-host-name"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          aria-invalid={checked && nameError !== null}
          aria-describedby={checked && nameError !== null ? "herdr-host-name-error" : undefined}
          autoFocus
        />
      </Field>
      <Field id="herdr-host-target" label="SSH target" error={checked ? targetError : null}>
        <Input
          id="herdr-host-target"
          data-testid="herdr-host-target"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          placeholder="atlas or me@atlas.example"
          className="font-mono"
          aria-invalid={checked && targetError !== null}
          aria-describedby={checked && targetError !== null ? "herdr-host-target-error" : undefined}
        />
      </Field>
      <Field id="herdr-host-program" label="Herdr program" error={null}>
        <Input
          id="herdr-host-program"
          data-testid="herdr-host-program"
          value={program}
          onChange={(event) => setProgram(event.target.value)}
          className="font-mono"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" data-testid="herdr-host-save">
          Save
        </Button>
      </div>
    </form>
  );
}

/** host null: a new host. */
export function HerdrHostDialog({
  open,
  host,
  onOpenChange,
}: {
  open: boolean;
  host: HerdrRemoteHost | null;
  onOpenChange(open: boolean): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="herdr-host-dialog" className="sm:max-w-[400px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{host === null ? "Add host" : "Edit host"}</DialogTitle>
        </DialogHeader>
        {open && <HostForm host={host} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
