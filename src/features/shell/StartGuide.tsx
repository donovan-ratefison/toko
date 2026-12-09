// Start guide (change start-guide): a dialog of 3 steps that opens once on a new install, and again with the palette
// command Open start guide. Step 1 adds a direct agent, step 2 offers Herdr 2, step 3 makes a first card and sends it.
// It uses only the actions that exist: New agent of the direct host, the install of Settings > Herdr 2, Create board,
// New card and the send of the Send dialog with its default choices.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, FolderOpen } from "lucide-react";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { useAppStore } from "@/app/store";
import { DIRECT_AGENT_KINDS, DIRECT_HOST_ID, type DirectAgent, type DirectAgentKind, type DirectPrograms } from "@/domain/herdr";
import { useCopyFlash } from "@/features/common/copy-flash";
import { HostStatus } from "@/features/settings/HerdrTab";
import { installHerdr2 } from "@/features/settings/install-hc";
import { defaultFolder, shortPath, splitCommand } from "@/herdr/view";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Switch } from "@/ui/switch";

export const START_BOARD = "Start here";
export const START_CARD = "Explain in 3 short lines what this folder contains.";

/** The install command of each agent program (claude and pi: the official installers). */
const INSTALL_COMMANDS: Record<DirectAgentKind, string> = {
  claude: "curl -fsSL https://claude.ai/install.sh | bash",
  pi: "curl -fsSL https://pi.dev/install.sh | sh",
};

const STEPS = [
  { title: "Agent on this computer", text: "Toko sends a card to a coding agent and puts the reply in a new card. Toko runs claude or pi on this computer." },
  { title: "Herdr 2 (optional)", text: "Herdr 2 runs agents in terminals that you can watch and type into. Toko works without it." },
  { title: "First card", text: "A card is a prompt. Send it to an agent, and the reply comes in a new card next to it." },
] as const;

function CopyCommand({ kind }: { kind: DirectAgentKind }) {
  const [copied, flash] = useCopyFlash();
  const command = INSTALL_COMMANDS[kind];
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code data-testid="start-guide-install-command" className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono text-[11px]" title={command}>
        {command}
      </code>
      <Button
        type="button"
        variant="outline"
        size="xs"
        data-testid={`start-guide-copy-${kind}`}
        aria-label={`Copy the install command of ${kind}`}
        className="shrink-0"
        onClick={() => void platform.writeClipboardText(command).then(flash, (error: unknown) => notify(errorText(error)))}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        Copy
      </Button>
    </div>
  );
}

/** Step 1: the programs of this computer, then a direct agent of the selected kind in a folder. onDone gets the id of
 * the agent (Next), or null (Skip). */
function AgentStep({ onDone }: { onDone: (agentId: string | null) => void }) {
  const [programs, setPrograms] = useState<DirectPrograms | null>(null);
  const [kind, setKind] = useState<DirectAgentKind | null>(null);
  const [folder, setFolder] = useState(() => {
    const { herdrHosts, settings } = useAppStore.getState();
    return defaultFolder(DIRECT_HOST_ID, herdrHosts[DIRECT_HOST_ID], settings.herdr);
  });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const directOn = useAppStore((s) => s.settings.herdr.direct.enabled);
  // A direct agent of this kind that exists: the step uses it.
  const agent = useAppStore((s) => s.settings.herdr.direct.agents.find((item) => item.kind === kind));
  const found = programs === null ? [] : DIRECT_AGENT_KINDS.filter((item) => programs[item] !== null);
  const ready = agent !== undefined && directOn;

  const check = useCallback(
    () =>
      platform.herdr.locateDirect().then(
        (next) => {
          setError(null);
          // The send runs the program of the store: it must have the paths found now.
          useAppStore.setState({ herdrDirectPrograms: next });
          setPrograms(next);
          setKind((current) => (current !== null && next[current] !== null ? current : (DIRECT_AGENT_KINDS.find((item) => next[item] !== null) ?? null)));
        },
        (caught: unknown) => setError(errorText(caught)),
      ),
    [],
  );

  useEffect(() => {
    void check();
  }, [check]);

  const browse = async () => {
    try {
      const path = await platform.pickFolder(folder.startsWith("/") ? folder : undefined);
      if (path !== null) setFolder(path);
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  /** Turns the direct agents on, then adds the agent with New agent of the direct host. An agent of this kind that
   * exists stays: the step uses it. */
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (ready) return onDone(agent.id);
    if (kind === null || running) return;
    if (agent === undefined && folder.trim() === "") return setError("Enter a folder.");
    setError(null);
    setRunning(true);
    try {
      const { settings, setSettings, refreshHerdr, startNewAgent } = useAppStore.getState();
      const { herdr } = settings;
      if (!herdr.direct.enabled) setSettings({ herdr: { ...herdr, direct: { ...herdr.direct, enabled: true } } });
      await refreshHerdr(DIRECT_HOST_ID);
      if (agent === undefined) {
        const command = herdr.agentCommands[kind] ?? kind;
        await startNewAgent({
          cardId: null,
          hostId: DIRECT_HOST_ID,
          kind,
          args: splitCommand(command).slice(1),
          command,
          folder: folder.trim(),
          name: kind,
          place: { kind: "direct" },
          replyCard: herdr.replyCardDefault,
        });
      }
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setRunning(false);
    }
  };

  return (
    <form onSubmit={(event) => void create(event)} className="flex min-w-0 flex-col gap-4 text-[13px]">
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {DIRECT_AGENT_KINDS.map((item) => {
          const path = programs?.[item] ?? null;
          return (
            <div key={item} data-testid="start-guide-program" data-kind={item} className="flex min-w-0 items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">{programs === null ? "Searching..." : path === null ? "Not found" : shortPath(path)}</p>
              </div>
              {programs !== null && <HostStatus text={path === null ? "Not found" : "Found"} tone={path === null ? "warn" : "ok"} />}
            </div>
          );
        })}
      </div>

      {programs !== null && found.length === 0 && (
        <div data-testid="start-guide-no-program" className="flex min-w-0 flex-col gap-2">
          <p className="text-xs text-muted-foreground">Toko did not find claude or pi. Install one of them in a terminal, then click Check again.</p>
          {DIRECT_AGENT_KINDS.map((item) => (
            <div key={item} className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium">{item}</span>
              <CopyCommand kind={item} />
            </div>
          ))}
        </div>
      )}

      {found.length > 0 && kind !== null && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="start-guide-kind" className="text-xs">
              Agent
            </Label>
            <Select value={kind} onValueChange={(value) => setKind(value as DirectAgentKind)} disabled={running}>
              <SelectTrigger id="start-guide-kind" data-testid="start-guide-kind" size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {found.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {agent === undefined ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="start-guide-folder" className="text-xs">
                Folder
              </Label>
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  id="start-guide-folder"
                  data-testid="start-guide-folder"
                  value={folder}
                  onChange={(event) => setFolder(event.target.value)}
                  placeholder="~/project"
                  spellCheck={false}
                  autoComplete="off"
                  className="h-8 min-w-0 flex-1 font-mono text-xs"
                />
                {platform.canPickFolder && (
                  <Button type="button" variant="outline" size="xs" onClick={() => void browse()} className="h-8 shrink-0 has-[>svg]:px-2.5">
                    <FolderOpen aria-hidden />
                    Browse
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-xs font-medium">Folder</span>
              <p className="flex h-8 min-w-0 items-center truncate font-mono text-xs text-muted-foreground">{agent.cwd}</p>
            </div>
          )}
        </div>
      )}

      {ready && (
        <p data-testid="start-guide-agent-ready" className="flex items-center gap-1.5 text-xs">
          <Check aria-hidden className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          Agent ready: {agent.name}
        </p>
      )}
      {error !== null && (
        <p role="alert" data-testid="start-guide-error" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <SkipGuideButton />
        <Button type="button" variant="outline" data-testid="start-guide-skip" onClick={() => onDone(null)}>
          Skip
        </Button>
        {ready ? (
          <Button type="submit" data-testid="start-guide-next" autoFocus>
            Next
          </Button>
        ) : found.length > 0 ? (
          <Button type="submit" data-testid="start-guide-create-agent" disabled={running || kind === null} autoFocus>
            {running ? "Creating..." : "Create agent"}
          </Button>
        ) : (
          <Button type="button" data-testid="start-guide-check" disabled={programs === null} onClick={() => void check()} autoFocus>
            Check again
          </Button>
        )}
      </div>
    </form>
  );
}

/** Step 2: Herdr 2 is installed (a switch turns it on or off), else the install of Settings > Herdr 2. */
function HerdrStep({ onNext }: { onNext: () => void }) {
  const [program, setProgram] = useState<string | null | undefined>(undefined);
  const [installing, setInstalling] = useState(false);
  const hc = useAppStore((s) => s.settings.herdr.hc);

  useEffect(() => {
    let alive = true;
    platform.herdr.locateHc().then(
      (found) => alive && setProgram(found),
      () => alive && setProgram(null),
    );
    return () => {
      alive = false;
    };
  }, []);

  const setHcEnabled = (enabled: boolean) => {
    const { settings, setSettings, refreshHerdr } = useAppStore.getState();
    setSettings({ herdr: { ...settings.herdr, hc: { ...settings.herdr.hc, enabled } } });
    void refreshHerdr();
  };

  const install = async () => {
    setInstalling(true);
    try {
      const result = await installHerdr2();
      notify(result.message, undefined, { success: true });
      if (result.program !== null) {
        setProgram(result.program);
        setHcEnabled(true);
      }
    } catch (error) {
      notify(errorText(error));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 text-[13px]">
      {program === undefined ? (
        <p className="text-xs text-muted-foreground">Searching for hc...</p>
      ) : program !== null ? (
        <div data-testid="start-guide-hc-found" className="flex min-w-0 items-center gap-3 rounded-lg border border-border px-3 py-2">
          <div className="min-w-0 flex-1">
            <Label htmlFor="start-guide-hc-enabled" className="font-medium">
              Herdr 2 is installed
            </Label>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{shortPath(program)}</p>
          </div>
          <Switch id="start-guide-hc-enabled" data-testid="start-guide-hc-enabled" checked={hc.enabled} onCheckedChange={setHcEnabled} />
        </div>
      ) : (
        <div className="flex min-w-0 flex-col items-start gap-2">
          <Button type="button" variant="outline" data-testid="start-guide-install-hc" disabled={installing} onClick={() => void install()}>
            {installing ? "Installing..." : "Install Herdr 2"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Toko runs the official installer of herdr.dev. It puts hc (and the Herdr app) in ~/.local/bin, without sudo.
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SkipGuideButton />
        <Button type="button" data-testid="start-guide-next" onClick={onNext} autoFocus>
          Next
        </Button>
      </div>
    </div>
  );
}

/** Step 3: a card on the board Start here, then the send to the agent of step 1. */
function CardStep({ agent }: { agent: DirectAgent | undefined }) {
  const [cardId, setCardId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const close = () => useAppStore.getState().closeStartGuide();

  /** A second run uses the board Start here that exists and adds a new card on it. */
  const createCard = async () => {
    setRunning(true);
    try {
      const { boards, createBoard, switchBoard } = useAppStore.getState();
      const board = boards.find((item) => item.name === START_BOARD);
      if (board === undefined) await createBoard(START_BOARD);
      else await switchBoard(board.id);
      // The actions show their errors in a toast: without the board, no card.
      if (useAppStore.getState().board?.name !== START_BOARD) return;
      await useAppStore.getState().createCardAtCenter(START_CARD);
      setCardId(useAppStore.getState().inspectorCardId);
    } finally {
      setRunning(false);
    }
  };

  const send = async () => {
    if (cardId === null || agent === undefined) return;
    setRunning(true);
    try {
      await useAppStore.getState().quickSendToPane(cardId, DIRECT_HOST_ID, agent.id);
      close();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 text-[13px]">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-medium">Card text</span>
        <p className="rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">{START_CARD}</p>
        <p className="text-xs text-muted-foreground">
          {cardId === null ? `Toko puts the card on the board ${START_BOARD}.` : `The card is on the board ${START_BOARD}.`}
        </p>
      </div>
      {agent === undefined && (
        <p data-testid="start-guide-no-agent" className="text-xs text-muted-foreground">
          Open the Agents tab to add an agent, then use Send on the card.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {cardId === null ? (
          <Button type="button" variant={agent === undefined ? "outline" : "default"} data-testid="start-guide-create-card" disabled={running} onClick={() => void createCard()} autoFocus={agent !== undefined}>
            Create my first card
          </Button>
        ) : (
          agent !== undefined && (
            <Button type="button" data-testid="start-guide-send" disabled={running} onClick={() => void send()} autoFocus>
              {running ? "Sending..." : `Send to ${agent.name}`}
            </Button>
          )
        )}
        {agent === undefined && (
          <Button type="button" data-testid="start-guide-finish" onClick={close} autoFocus>
            Finish
          </Button>
        )}
      </div>
    </div>
  );
}

function SkipGuideButton() {
  return (
    <Button type="button" variant="ghost" data-testid="start-guide-skip-guide" className="mr-auto" onClick={() => useAppStore.getState().closeStartGuide()}>
      Skip guide
    </Button>
  );
}

// Mounted only while the dialog is open: each open starts at step 1.
function StartGuideSteps() {
  const [step, setStep] = useState(0);
  const [agentId, setAgentId] = useState<string | null>(null);
  const agent = useAppStore((s) => s.settings.herdr.direct.agents.find((item) => item.id === agentId));
  const { title, text } = STEPS[step];
  return (
    <>
      <DialogHeader>
        <p data-testid="start-guide-step" className="text-xs text-muted-foreground">
          Step {step + 1} of {STEPS.length}
        </p>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
      </DialogHeader>
      {step === 0 && (
        <AgentStep
          onDone={(id) => {
            setAgentId(id);
            setStep(1);
          }}
        />
      )}
      {step === 1 && <HerdrStep onNext={() => setStep(2)} />}
      {step === 2 && <CardStep agent={agent} />}
    </>
  );
}

export function StartGuide() {
  const open = useAppStore((s) => s.startGuideOpen);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) useAppStore.getState().closeStartGuide();
      }}
    >
      <DialogContent data-testid="start-guide" className="sm:max-w-[480px]">
        {open && <StartGuideSteps />}
      </DialogContent>
    </Dialog>
  );
}
