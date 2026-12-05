// New mod and Build a mod with an agent (change view-mods, phase 4): a name and a kind, and for the agent the goal and
// the template of a view (Start from).
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { errorText } from "@/app/context";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Textarea } from "@/ui/textarea";

export const MOD_KINDS: { value: string; label: string }[] = [
  { value: "view", label: "View: a page in place of the board" },
  { value: "overlay", label: "Overlay: a layer over the board" },
  { value: "skin", label: "Skin: a style sheet for Toko" },
  { value: "window", label: "Window: a small window on the desktop" },
  { value: "card", label: "Card: draws the cards with a tag" },
];

export interface ModFields {
  name: string;
  kind: string;
  goal: string;
  /** Absent: the blank template. Only for the kind view. */
  start?: "agent-view";
}

// Mounted only while the dialog is open: the fields reset on every open.
function ModForm({ agent, onCreate, onDone }: { agent: boolean; onCreate(fields: ModFields): Promise<void>; onDone(): void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("view");
  const [goal, setGoal] = useState("");
  const [start, setStart] = useState("blank");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameError = name.trim() === "" ? "Enter a name." : null;
  const goalError = agent && goal.trim() === "" ? "Tell what the mod should do." : null;

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setChecked(true);
    if (nameError !== null || goalError !== null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const agentView = agent && kind === "view" && start === "agent-view";
      await onCreate({ name: name.trim(), kind, goal: goal.trim(), ...(agentView ? { start: "agent-view" as const } : {}) });
      onDone();
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="mod-name" className="text-xs">
          Name
        </Label>
        <Input
          id="mod-name"
          data-testid="mod-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={checked && nameError !== null}
          autoFocus
        />
        {checked && nameError !== null && <p className="text-xs text-destructive">{nameError}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="mod-kind" className="text-xs">
          Kind
        </Label>
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger id="mod-kind" data-testid="mod-kind" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MOD_KINDS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {agent && kind === "view" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mod-start" className="text-xs">
            Start from
          </Label>
          <Select value={start} onValueChange={setStart}>
            <SelectTrigger id="mod-start" data-testid="mod-start" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="blank">Blank</SelectItem>
              <SelectItem value="agent-view">Agent view</SelectItem>
            </SelectContent>
          </Select>
          {start === "agent-view" && (
            <p className="text-xs text-muted-foreground">A card for each agent, with the chat and a menu. Asks for the read and write permissions.</p>
          )}
        </div>
      )}
      {agent && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mod-goal" className="text-xs">
            What should the mod do?
          </Label>
          <Textarea
            id="mod-goal"
            data-testid="mod-goal"
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            aria-invalid={checked && goalError !== null}
            className="max-h-60"
          />
          {checked && goalError !== null && <p className="text-xs text-destructive">{goalError}</p>}
        </div>
      )}
      {error !== null && (
        <p role="alert" data-testid="mod-create-error" className="text-xs break-words text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" data-testid="mod-create" disabled={busy}>
          {busy && <Loader2 aria-hidden className="animate-spin" />}
          Create
        </Button>
      </DialogFooter>
    </form>
  );
}

/** agent false: New mod (name and kind). agent true: Build a mod with an agent (with the goal). */
export function BuildModDialog({
  open,
  agent,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  agent: boolean;
  onOpenChange(open: boolean): void;
  onCreate(fields: ModFields): Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid={agent ? "build-mod-dialog" : "new-mod-dialog"} className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{agent ? "Build a mod with an agent" : "New mod"}</DialogTitle>
          <DialogDescription>
            {agent
              ? "Toko makes the mod from the template, turns it on, and puts a card for the agent in the Inbox."
              : "Toko makes the mod from the template. Edit its files in the mods folder."}
          </DialogDescription>
        </DialogHeader>
        {open && <ModForm agent={agent} onCreate={onCreate} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
