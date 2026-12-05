// Dialogs of the Herdr tree (change herdr-round-2, P3): the close confirmation, and New workspace or New tab.
import { useRef, useState, type FormEvent } from "react";
import { FolderOpen } from "lucide-react";
import { useAppStore } from "@/app/store";
import { HC_LOCAL_HOST_ID, LOCAL_HOST_ID, type HerdrWorkspace } from "@/domain/herdr";
import { plural } from "@/domain/text";
import { hostLabel, hostShortLabel, isDirectHost, isHcHost, paneName } from "@/herdr/view";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { targetId, targetName, type NamedTarget } from "./HerdrTreeMenu";

/** "2 agents stop: impl-invoice, impl-ui." or "No agent runs here." */
export function agentsStopText(names: string[]): string {
  if (names.length === 0) return "No agent runs here.";
  return `${plural(names.length, "agent")} ${names.length === 1 ? "stops" : "stop"}: ${names.join(", ")}.`;
}

function CloseBody({ target, onDone }: { target: NamedTarget; onDone(): void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  const id = targetId(target);
  // Read once at open: after Close, the panes leave the snapshot while the dialog fades out.
  const [{ agents, waits }] = useState(() => {
    const { herdrHosts, cardSendsByPane } = useAppStore.getState();
    const host = herdrHosts[target.hostId];
    const key = target.level === "workspace" ? "workspaceId" : target.level === "tab" ? "tabId" : "id";
    const panes = host?.kind === "live" ? host.snapshot.panes.filter((pane) => pane[key] === id) : [];
    return {
      agents: panes.filter((pane) => pane.agent !== null).map(paneName),
      waits: Object.values(cardSendsByPane)
        .flat()
        .some((send) => send.status === "waiting" && send.hostId === target.hostId && panes.some((pane) => pane.id === send.paneId)),
    };
  });
  const name = targetName(target);
  const what = target.level === "pane" ? name : `${target.level} ${name}`;
  // Change direct-agents: Remove deletes the saved agent. A run in progress stops first.
  const direct = isDirectHost(target.hostId);
  return (
    <DialogContent
      data-testid="herdr-close-dialog"
      className="sm:max-w-[400px]"
      // Cancel has the focus: Enter does not close by mistake.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        cancel.current?.focus();
      }}
    >
      <DialogHeader>
        <DialogTitle className="truncate">{direct ? "Remove" : "Close"} {what}?</DialogTitle>
        <DialogDescription data-testid="herdr-close-text">
          {direct ? "Toko deletes this direct agent. A run in progress stops." : agentsStopText(agents)}
          {waits && " Toko stops the wait for the reply too."}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button ref={cancel} variant="outline" data-testid="herdr-close-cancel" onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          data-testid="herdr-close-confirm"
          onClick={() => {
            onDone();
            void useAppStore.getState().changeHerdr(target.hostId, { kind: "close", level: target.level, id });
          }}
        >
          {direct ? "Remove" : "Close"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** Close workspace, tab or pane: always asks first, with the agents that stop. */
export function CloseHerdrDialog({ target, onDone }: { target: NamedTarget | null; onDone(): void }) {
  // The last target keeps the text while the dialog closes.
  const [last, setLast] = useState(target);
  if (target !== null && target !== last) setLast(target);
  const shown = target ?? last;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onDone()}>
      {shown !== null && <CloseBody key={`${shown.hostId}|${shown.level}|${targetId(shown)}`} target={shown} onDone={onDone} />}
    </Dialog>
  );
}

export interface PlaceRequest {
  hostId: string;
  /** New tab in this workspace. Absent: New workspace. */
  workspace?: HerdrWorkspace;
}

// Mounted only while the dialog is open: the fields reset on every open.
function PlaceForm({ request, onDone }: { request: PlaceRequest; onDone(): void }) {
  const settings = useAppStore((s) => s.settings.herdr);
  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const [running, setRunning] = useState(false);
  const local = request.hostId === LOCAL_HOST_ID || request.hostId === HC_LOCAL_HOST_ID;
  const canBrowse = local && platform.canPickFolder;

  const browse = async () => {
    try {
      // The dialog does not expand "~": only a full path is a start folder.
      const path = await platform.pickFolder(folder.startsWith("/") ? folder : undefined);
      if (path !== null) setFolder(path);
    } catch {
      // No folder picker: the field stays as it is.
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (running || name.trim() === "") return;
    setRunning(true);
    const { changeHerdr } = useAppStore.getState();
    const done = await changeHerdr(
      request.hostId,
      request.workspace === undefined
        ? { kind: "new-workspace", label: name, folder }
        : { kind: "new-tab", workspaceId: request.workspace.id, label: name, folder },
    );
    setRunning(false);
    // On an error the store shows a toast and the dialog stays open.
    if (done) onDone();
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-4 text-[13px]">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="herdr-place-name" className="text-xs">
          Name
        </Label>
        <Input
          id="herdr-place-name"
          data-testid="herdr-place-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          autoComplete="off"
          className="h-8 text-xs"
          autoFocus
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="herdr-place-folder" className="text-xs">
          {local ? "Folder" : `Folder on ${hostShortLabel(request.hostId, settings)}`}
        </Label>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id="herdr-place-folder"
            data-testid="herdr-place-folder"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            placeholder="~/project"
            aria-describedby="herdr-place-folder-help"
            spellCheck={false}
            autoComplete="off"
            className="h-8 min-w-0 flex-1 font-mono text-xs"
          />
          {canBrowse && (
            <Button type="button" variant="outline" size="xs" data-testid="herdr-place-browse" onClick={() => void browse()} className="h-8 shrink-0 has-[>svg]:px-2.5">
              <FolderOpen aria-hidden />
              Browse
            </Button>
          )}
        </div>
        <p id="herdr-place-folder-help" className="truncate text-[11px] text-muted-foreground">
          Optional. The terminal starts in this folder.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" data-testid="herdr-place-cancel" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" data-testid="herdr-place-create" disabled={running || name.trim() === ""}>
          {running ? "Creating..." : "Create"}
        </Button>
      </div>
    </form>
  );
}

/** New workspace on a host, or New tab in a workspace: a name and an optional folder. */
export function NewPlaceDialog({ request, onDone }: { request: PlaceRequest | null; onDone(): void }) {
  const [last, setLast] = useState(request);
  if (request !== null && request !== last) setLast(request);
  const shown = request ?? last;
  const settings = useAppStore((s) => s.settings.herdr);
  const hc = shown !== null && isHcHost(shown.hostId);
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onDone()}>
      <DialogContent data-testid="herdr-place-dialog" className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="truncate">
            {shown?.workspace !== undefined ? `New tab in ${shown.workspace.label}` : hc ? "New space" : "New workspace"}
          </DialogTitle>
          <DialogDescription>
            {shown?.workspace !== undefined
              ? "Toko creates the tab in Herdr, with a terminal."
              : hc
                ? `Toko creates the space in the Herdr app, with a terminal on ${shown === null ? "" : hostShortLabel(shown.hostId, settings)}. With the Herdr app closed, the app names the space after its folder when it opens.`
                : `Toko creates the workspace in Herdr on ${shown === null ? "" : hostLabel(shown.hostId, settings)}.`}
          </DialogDescription>
        </DialogHeader>
        {request !== null && <PlaceForm request={request} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}
