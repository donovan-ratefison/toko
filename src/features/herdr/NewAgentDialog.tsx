// New agent from card dialog (change herdr-integration, design 5.7): opens a terminal in Herdr,
// starts the agent and sends the card. Without a card (Herdr sidebar, herdr-round-2 P3): no send, no reply card.
// A host of Herdr 2 (change herdr2) has no layout: a Space choice replaces the Place choice. The direct host (change
// direct-agents) has no place: Toko saves the agent, with the kinds whose program is on this computer.
import { useState, type FormEvent } from "react";
import { FolderOpen, Laptop, Server } from "lucide-react";
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import {
  DIRECT_AGENT_KINDS,
  HERDR_AGENT_KINDS,
  LOCAL_HOST_ID,
  isHerdrAgentKind,
  type DirectPrograms,
  type HerdrAgentKind,
  type HerdrHostState,
} from "@/domain/herdr";
import { cn } from "@/lib/utils";
import { platform } from "@/platform";
import {
  HC_NO_SPACE,
  defaultFolder,
  hostIds,
  hostLabel,
  isDirectHost,
  isHcHost,
  placeOf,
  placeOptions,
  recentFolders,
  slugName,
  splitCommand,
  startPlace,
  validAgentName,
} from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Switch } from "@/ui/switch";
import { SearchSelect, type Option } from "./SearchSelect";

/** Space choices of a host of Herdr 2: None, then the spaces of the Herdr app. Value: the workspace id. */
function spaceOptions(host: HerdrHostState | undefined): Option[] {
  const spaces = host?.kind === "live" ? [...host.snapshot.workspaces].sort((a, b) => a.number - b.number) : [];
  return [
    { value: HC_NO_SPACE, label: "None (only in Toko)" },
    ...spaces.filter((space) => space.id !== HC_NO_SPACE).map((space) => ({ value: space.id, label: space.label })),
  ];
}

const KIND_OPTIONS: Option[] = HERDR_AGENT_KINDS.map((kind) => ({ value: kind, label: kind }));

/** The kinds of a host: every kind of Herdr, or the direct kinds whose program Toko found. */
function kindsOf(hostId: string, programs: DirectPrograms): HerdrAgentKind[] {
  return isDirectHost(hostId) ? DIRECT_AGENT_KINDS.filter((kind) => programs[kind] !== null) : [...HERDR_AGENT_KINDS];
}

// Mounted only while the dialog is open: the fields reset on every open.
function NewAgentForm({ request }: { request: NonNullable<AppState["newAgentRequest"]> }) {
  const { cardId } = request;
  const settings = useAppStore((state) => state.settings.herdr);
  const hosts = useAppStore((state) => state.herdrHosts);
  const card = useAppStore((state) => (cardId === null ? undefined : state.cards[cardId]));
  const programs = useAppStore((state) => state.herdrDirectPrograms);
  const liveIds = hostIds(settings).filter((id) => hosts[id]?.kind === "live");
  // A host of Herdr first: the direct host is the choice when Herdr is not there.
  const [hostId, setHostId] = useState(request.hostId ?? liveIds.find((id) => !isDirectHost(id)) ?? liveIds[0] ?? LOCAL_HOST_ID);
  const host = hosts[hostId];
  const kinds = kindsOf(hostId, programs);
  // The remembered command of a kind, else the kind name.
  const commandOf = (value: HerdrAgentKind) => settings.agentCommands[value] ?? value;
  const duplicate = request.duplicate;
  const firstKind = (id: string): HerdrAgentKind => {
    const list = kindsOf(id, programs);
    return list.includes("pi") ? "pi" : (list[0] ?? "pi");
  };
  const [kind, setKind] = useState<HerdrAgentKind>(duplicate?.kind ?? firstKind(hostId));
  const [command, setCommand] = useState(() => duplicate?.command ?? commandOf(duplicate?.kind ?? firstKind(hostId)));
  const [folder, setFolder] = useState(() => duplicate?.folder || defaultFolder(hostId, host, settings));
  const [name, setName] = useState(() => duplicate?.name ?? slugName(card?.title ?? ""));
  const [place, setPlace] = useState(() => startPlace(hostId, host, request.tabId));
  const [replyCard, setReplyCard] = useState(settings.replyCardDefault);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const recent = recentFolders(hostId, settings);
  const hc = isHcHost(hostId);
  const direct = isDirectHost(hostId);
  const places = hc ? spaceOptions(host) : placeOptions(host);
  const words = splitCommand(command);
  const unknownWord = words[0] !== undefined && !(kinds as string[]).includes(words[0]) ? words[0] : null;
  const canBrowse = (hostId === LOCAL_HOST_ID || direct) && platform.canPickFolder;
  const prompt = card === undefined ? "" : card.bodyMd.trim() || card.title;
  // ponytail: line count heuristic for the fade; measure the box if long lines look wrong.
  const longPrompt = prompt.split("\n").length > 4 || prompt.length > 240;

  const changeHost = (id: string) => {
    setHostId(id);
    setFolder(defaultFolder(id, hosts[id], settings));
    setPlace(startPlace(id, hosts[id], undefined));
    // The direct host has fewer kinds.
    if (!kindsOf(id, programs).includes(kind)) {
      setKind(firstKind(id));
      setCommand(commandOf(firstKind(id)));
    }
  };

  const changeKind = (value: string) => {
    if (!isHerdrAgentKind(value)) return;
    setKind(value);
    setCommand(commandOf(value));
  };

  // A known kind as first word moves the agent select.
  const changeCommand = (value: string) => {
    setCommand(value);
    const first = splitCommand(value)[0];
    if (isHerdrAgentKind(first)) setKind(first);
  };

  const browse = async () => {
    try {
      // The dialog does not expand "~": only a full path is a start folder.
      const path = await platform.pickFolder(folder.startsWith("/") ? folder : undefined);
      if (path !== null) setFolder(path);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (running || unknownWord !== null) return;
    const trimmedFolder = folder.trim();
    const trimmedName = name.trim();
    if (words.length === 0) return setError("Enter a command.");
    if (trimmedFolder === "") return setError("Enter a folder.");
    // Herdr 2: Toko makes a valid hc name from any text. A direct agent takes any name.
    if (direct && trimmedName === "") return setError("Enter a name.");
    if (!hc && !direct && !validAgentName(trimmedName)) return setError("Use letters, digits, dot, dash or underscore.");
    setError(null);
    setRunning(true);
    try {
      // The store closes the dialog when the agent has the card.
      await useAppStore.getState().startNewAgent({
        cardId,
        hostId,
        kind,
        args: words.slice(1),
        command: command.trim(),
        folder: trimmedFolder,
        name: trimmedName,
        place: placeOf(hostId, place, trimmedName),
        replyCard,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setRunning(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-4 text-[13px]">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="new-agent-host" className="text-xs">
            Host
          </Label>
          <Select value={hostId} onValueChange={changeHost}>
            <SelectTrigger id="new-agent-host" data-testid="new-agent-host" size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {liveIds.map((id) => {
                const Icon = id === LOCAL_HOST_ID || isDirectHost(id) ? Laptop : Server;
                return (
                  <SelectItem key={id} value={id} data-testid="new-agent-host-item">
                    <Icon aria-hidden className="size-3.5" />
                    {hostLabel(id, settings)}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="new-agent-kind" className="text-xs">
            Agent
          </Label>
          <SearchSelect
            id="new-agent-kind"
            testId="new-agent-kind"
            value={kind}
            options={direct ? KIND_OPTIONS.filter((option) => (kinds as string[]).includes(option.value)) : KIND_OPTIONS}
            placeholder="Search agents..."
            onChange={changeKind}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="new-agent-command" className="text-xs">
          Command
        </Label>
        <Input
          id="new-agent-command"
          data-testid="new-agent-command"
          value={command}
          onChange={(event) => changeCommand(event.target.value)}
          aria-invalid={unknownWord !== null}
          aria-describedby="new-agent-command-help"
          spellCheck={false}
          autoComplete="off"
          className="h-8 font-mono text-xs"
        />
        {direct && kinds.length === 0 ? (
          <p id="new-agent-command-help" data-testid="new-agent-command-error" className="text-[11px] text-red-600 dark:text-red-400">
            Toko did not find claude or pi on this computer. Install one of them, then open this dialog again.
          </p>
        ) : unknownWord === null ? (
          <p id="new-agent-command-help" className="truncate text-[11px] text-muted-foreground">
            {direct
              ? "Arguments go to the agent at each run, for example --model opus."
              : "Arguments go to the agent, for example --dangerously-skip-permissions."}
          </p>
        ) : (
          <p id="new-agent-command-help" data-testid="new-agent-command-error" className="truncate text-[11px] text-red-600 dark:text-red-400">
            {direct ? `A direct agent is ${kinds.join(" or ")}, not ${unknownWord}` : `Unknown agent: ${unknownWord}`}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="new-agent-folder" className="text-xs">
          {hostId === LOCAL_HOST_ID || direct ? "Folder" : `Folder on ${hostLabel(hostId, settings)}`}
        </Label>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id="new-agent-folder"
            data-testid="new-agent-folder"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            placeholder="~/project"
            className="h-8 min-w-0 flex-1 font-mono text-xs"
            autoFocus
          />
          {canBrowse && (
            <Button type="button" variant="outline" size="xs" data-testid="new-agent-browse" onClick={() => void browse()} className="h-8 shrink-0 has-[>svg]:px-2.5">
              <FolderOpen aria-hidden />
              Browse
            </Button>
          )}
        </div>
        {recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            Recent:
            {recent.map((path) => (
              <button
                key={path}
                type="button"
                data-testid="new-agent-recent-folder"
                onClick={() => setFolder(path)}
                className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 font-mono hover:text-foreground"
              >
                {path}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="new-agent-name" className="text-xs">
            Name
          </Label>
          <Input
            id="new-agent-name"
            data-testid="new-agent-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-describedby={hc ? "new-agent-name-help" : undefined}
            className="h-8 text-xs"
          />
          {hc && (
            <p id="new-agent-name-help" className="text-[11px] text-muted-foreground">
              Lower case letters, digits, - _ . (Toko changes the other characters).
            </p>
          )}
        </div>
        {!direct && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="new-agent-place" className="text-xs">
              {hc ? "Space" : "Place"}
            </Label>
            <SearchSelect
              id="new-agent-place"
              testId="new-agent-place"
              value={place}
              options={places}
              placeholder={hc ? "Search spaces..." : "Search places..."}
              onChange={setPlace}
            />
            {hc && <p className="text-[11px] text-muted-foreground">A space of the Herdr app shows the agent there.</p>}
          </div>
        )}
      </div>
      {cardId !== null && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium">Prompt</span>
          <p
            data-testid="new-agent-prompt"
            className={cn(
              "line-clamp-4 whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground",
              longPrompt && "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]",
            )}
          >
            {prompt}
          </p>
        </div>
      )}
      {cardId !== null && (
        <div className="flex items-center gap-2 text-xs">
          <Label htmlFor="new-agent-reply-card" className="shrink-0 text-xs">
            Reply card
          </Label>
          <span className="min-w-0 truncate text-muted-foreground">Can change while the agent works.</span>
          <Switch
            id="new-agent-reply-card"
            data-testid="new-agent-reply-card"
            checked={replyCard}
            onCheckedChange={setReplyCard}
            className="ml-auto"
          />
        </div>
      )}
      {error !== null && (
        <p role="alert" data-testid="new-agent-error" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" data-testid="new-agent-cancel" onClick={() => useAppStore.getState().closeNewAgent()}>
          Cancel
        </Button>
        <Button type="submit" data-testid="new-agent-start" disabled={running || unknownWord !== null || (direct && kinds.length === 0)}>
          {running ? "Starting..." : direct ? "Add agent" : "Start agent"}
        </Button>
      </div>
    </form>
  );
}

export function NewAgentDialog() {
  const request = useAppStore((state) => state.newAgentRequest);
  // The last request keeps the title while the dialog closes.
  const [last, setLast] = useState(request);
  if (request !== null && request !== last) setLast(request);
  const withCard = (request ?? last)?.cardId !== null;
  const direct = isDirectHost((request ?? last)?.hostId ?? "");
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) useAppStore.getState().closeNewAgent();
      }}
    >
      <DialogContent data-testid="new-agent-dialog" className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{withCard ? "New agent from card" : "New agent"}</DialogTitle>
          <DialogDescription>
            {direct
              ? withCard
                ? "Toko saves the agent and sends the card. Each send runs the agent in its folder."
                : "Toko saves the agent. Each send runs the agent in its folder."
              : withCard
                ? "Toko opens a terminal in Herdr, starts the agent and sends the card."
                : "Toko opens a terminal in Herdr and starts the agent."}
          </DialogDescription>
        </DialogHeader>
        {request !== null && <NewAgentForm key={request.cardId ?? request.tabId ?? ""} request={request} />}
      </DialogContent>
    </Dialog>
  );
}
