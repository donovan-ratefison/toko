// Robot run dialog (change robot-dock design 3.2, bots-openrouter rounds 6 to 13):
// a confirm-only dialog. Run closes it at once; the run lives in the store, streams in
// the background, and fills the answer card on the canvas (yellow arrows while loading).
import { useEffect, useMemo, useState } from "react";
import { FolderOpen, Laptop, Server } from "lucide-react";
import { composeRun, estimateTokens, type ComposedRun } from "@/ai/compose";
import { modelPrice, type AIModelInfo } from "@/ai/models";
import { cleanerPlanOf } from "@/app/actions/robots";
import { errorText } from "@/app/context";
import { boardDigestOf } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { CleanerPlan, RobotRunRequest } from "@/app/state";
import { HERDR_AGENT_KINDS, LOCAL_HOST_ID, SKIP_PERMISSIONS, isHerdrAgentKind, type HerdrAgentKind } from "@/domain/herdr";
import { libraryMarkdown, type LibraryExport } from "@/domain/library-export";
import type { MergeSeparator } from "@/domain/merge";
import { isPlanBot } from "@/domain/plan";
import { LIBRARY_BUDGET_TOKENS } from "@/domain/types";
import { SearchSelect, type Option } from "@/features/herdr/SearchSelect";
import { herdr1Available, herdr1HostIds, hostLabel, splitCommand } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { platform } from "@/platform";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Textarea } from "@/ui/textarea";
import { librarySummary } from "./library-summary";
import { RobotFace } from "@/features/dock/RobotFace";
import { REPORT_ROBOT_TITLE } from "@/features/dock/builtins";
import { nightReportVars } from "@/features/shift/report";

const SEPARATOR_LABELS: Record<MergeSeparator, string> = {
  blank: "Blank line",
  rule: "Horizontal rule",
  heading: "Heading per card",
};

const KIND_OPTIONS: Option[] = HERDR_AGENT_KINDS.map((kind) => ({ value: kind, label: kind }));

const RUNNERS: { value: "model" | "herdr"; label: string; testId: string }[] = [
  { value: "model", label: "Model (OpenRouter)", testId: "robot-run-with-model" },
  { value: "herdr", label: "Herdr agent", testId: "robot-run-with-herdr" },
];

export function RobotRunDialog() {
  const request = useAppStore((s) => s.robotRunRequest);
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(value) => {
        if (!value) useAppStore.getState().closeRobotRun();
      }}
    >
      <DialogContent
        data-testid="robot-run-dialog"
        className="max-h-[85vh] overflow-y-auto sm:max-w-[640px]"
        aria-describedby={undefined}
      >
        {request !== null && <RobotRunDialogBody key={request.robotCardId} request={request} />}
      </DialogContent>
    </Dialog>
  );
}

function RobotRunDialogBody({ request }: { request: RobotRunRequest }) {
  const robotItem = useAppStore((s) => s.robots.find((item) => item.robot.cardId === request.robotCardId));
  const cardsById = useAppStore((s) => s.cards);
  const settings = useAppStore((s) => s.settings);
  const board = useAppStore((s) => s.board);
  const closeRobotRun = useAppStore((s) => s.closeRobotRun);

  const isCleaner = robotItem?.robot.mockTransform === "cleaner";
  const isLibrary = robotItem?.robot.inputPolicy === "library";
  // The night report (change shift-planner, task 3.1): the Shift page opens it with its own data.
  const isNightReport = robotItem?.title === REPORT_ROBOT_TITLE;
  const inputs = useMemo(
    () => request.inputCardIds.map((id) => cardsById[id]).filter((card) => card !== undefined),
    [request.inputCardIds, cardsById],
  );
  const [recipe, setRecipe] = useState<string | null>(isCleaner ? "" : null);
  // Bots merge card bodies with horizontal rules by default: the parts stay visible.
  const [separator, setSeparator] = useState<MergeSeparator>("rule");
  const [useGlobal, setUseGlobal] = useState(settings.systemPrompt.trim() !== "");
  const [useBoard, setUseBoard] = useState((board?.systemPrompt ?? "").trim() !== "");
  const [editedPrompt, setEditedPrompt] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [temperature, setTemperature] = useState("");
  const [maxTokens, setMaxTokens] = useState("");
  const [models, setModels] = useState<AIModelInfo[]>([]);
  const allowedModels = useAppStore((s) => s.settings.allowedModels);
  // H40: Run with a Herdr agent. Hidden without Herdr and for a cleaner (no model call).
  // The robots run on Herdr 1 only (change herdr2).
  const herdrShown = useAppStore(herdr1Available) && !isCleaner;
  const hosts = useAppStore((s) => s.herdrHosts);
  const liveIds = herdr1HostIds(settings.herdr).filter((id) => hosts[id]?.kind === "live");
  const [runner, setRunner] = useState(settings.robotRunner);
  const onAgent = herdrShown && runner === "herdr";
  // The last host when it is live, else the first live host.
  const [hostId, setHostId] = useState(() => {
    const last = settings.herdr.robotHostId;
    return last !== null && liveIds.includes(last) ? last : (liveIds[0] ?? LOCAL_HOST_ID);
  });
  // The last command of a kind, else the kind with its skip-permissions arguments.
  const commandOf = (value: HerdrAgentKind) =>
    settings.herdr.robotCommands[value] ?? [value, ...(SKIP_PERMISSIONS[value] ?? [])].join(" ");
  // The last kind, else claude: pi has no skip-permissions arguments.
  const [kind, setKind] = useState<HerdrAgentKind>(settings.herdr.robotKind ?? "claude");
  const [command, setCommand] = useState(() => commandOf(kind));
  const [folder, setFolder] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  // The plan is read once at open: the run works on what the user confirmed.
  const [plan] = useState<CleanerPlan | null>(() => (isCleaner ? cleanerPlanOf(useAppStore.getState()) : null));
  // The library export is built once at open, for the same reason (change library-robots).
  const [libraryExport, setLibraryExport] = useState<LibraryExport | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLibrary) return;
    const state = useAppStore.getState();
    const scope = state.robots.find((item) => item.robot.cardId === request.robotCardId)?.robot.library;
    // The early exits reject too, so the error shows in the same asynchronous path as an export failure.
    const exported =
      state.repos === null
        ? Promise.reject(new Error("The library is not loaded."))
        : scope === undefined
          ? Promise.reject(new Error("The robot no longer exists."))
          : state.repos.transfer
              .exportAll()
              .then((data) => libraryMarkdown(data, { now: new Date(), scope, budgetTokens: LIBRARY_BUDGET_TOKENS }));
    let alive = true;
    exported
      .then((result) => {
        if (alive) setLibraryExport(result);
      })
      .catch((error: unknown) => {
        if (alive) setLibraryError(errorText(error));
      });
    return () => {
      // The next run of the effect starts from an empty export, never from the previous one.
      alive = false;
      setLibraryExport(null);
      setLibraryError(null);
    };
  }, [isLibrary, request.robotCardId]);

  useEffect(() => {
    if (isCleaner || robotItem === undefined) return;
    let alive = true;
    void useAppStore
      .getState()
      .repos?.cards.get(robotItem.robot.cardId)
      .then((card) => {
        if (alive) setRecipe(card?.bodyMd ?? "");
      });
    return () => {
      alive = false;
    };
  }, [isCleaner, robotItem]);

  useEffect(() => {
    let alive = true;
    void import("@/ai/models").then(({ listModels }) => {
      void listModels().then((list) => {
        if (alive) setModels(list);
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  // Memoized: the library export can be large, so do not compose it again on each render.
  const composed: ComposedRun | null = useMemo(
    () =>
      robotItem === undefined || isCleaner || recipe === null || recipe === "" || (isLibrary && !isNightReport && libraryExport === null)
        ? null
        : composeRun({
            robot: robotItem.robot,
            recipeCard: { title: robotItem.title, bodyMd: recipe },
            inputs,
            separator,
            settings,
            systemPrompts: {
              global: useGlobal ? settings.systemPrompt : null,
              board: useBoard ? (board?.systemPrompt ?? null) : null,
            },
            // The digest is read at launch: the plan works on what the user confirmed.
            planDigest: isPlanBot(robotItem.robot) ? boardDigestOf(useAppStore.getState()) : undefined,
            // The night report brings its own data: no library export, {{period}} and {{stats}} instead.
            library: isNightReport ? null : libraryExport?.markdown,
            vars: isNightReport ? nightReportVars(useAppStore.getState()) : undefined,
          }),
    [robotItem, isCleaner, isNightReport, recipe, isLibrary, libraryExport, inputs, separator, settings, useGlobal, useBoard, board],
  );

  if (robotItem === undefined) return null;
  const { robot, title } = robotItem;
  const isPlan = isPlanBot(robot);
  const words = splitCommand(command);
  const unknownWord = words[0] !== undefined && !isHerdrAgentKind(words[0]) ? words[0] : null;
  const commandInvalid = onAgent && (words.length === 0 || unknownWord !== null);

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
      const path = await platform.pickFolder(folder.startsWith("/") ? folder : undefined);
      if (path !== null) setFolder(path);
    } catch (caught) {
      setFolderError(errorText(caught));
    }
  };

  const effectiveModel =
    modelDraft?.trim() !== "" && modelDraft !== null ? modelDraft.trim() : (composed?.model ?? "openrouter/auto");
  // The edit applies only to a composed prompt: typing before the library arrives would drop it.
  const effectiveUser = composed === null ? "" : (editedPrompt ?? composed.user);
  const price = modelPrice(models, effectiveModel);
  const estimateIn = estimateTokens((composed?.system ?? "") + effectiveUser);
  const estimateOut = Math.ceil(estimateTokens(effectiveUser) * 2);

  function estimateText(): string {
    if (isCleaner) return "Free: no model call.";
    if (onAgent) return "Agent run: no token cost.";
    const tokens = `About ${estimateIn + estimateOut} tokens`;
    if (price !== null)
      return `${tokens}, about $${(((estimateIn * price.promptPriceUsdPer1k) + (estimateOut * price.completionPriceUsdPer1k)) / 1000).toFixed(4)}.`;
    return `${tokens}.`;
  }

  function cleanReport(): string {
    const lines = [`Cleaned ${plan !== null ? plan.duplicateIds.length + plan.emptyIds.length : 0} cards.`];
    if (plan !== null && plan.duplicateIds.length > 0) {
      lines.push("", "Duplicates archived:");
      for (const cardId of plan.duplicateIds) lines.push(`- ${cardsById[cardId]?.title ?? "Untitled"}`);
    }
    if (plan !== null && plan.emptyIds.length > 0) {
      lines.push("", "Empty cards archived:");
      for (const cardId of plan.emptyIds) lines.push(`- ${cardsById[cardId]?.title ?? "Untitled"}`);
    }
    if (plan === null || (plan.duplicateIds.length === 0 && plan.emptyIds.length === 0)) {
      lines.push("", "Nothing to clean: no duplicate or empty card.");
    }
    return lines.join("\n");
  }

  function launch(): void {
    // The dialog closes at once: the run continues in the background and the answer
    // card is filled when the answer arrives (yellow arrows while loading).
    if (isCleaner) {
      closeRobotRun();
      void useAppStore
        .getState()
        .runCleaner(robot.cardId, plan ?? { duplicateIds: [], emptyIds: [] }, cleanReport());
      return;
    }
    if (composed === null || commandInvalid) return;
    closeRobotRun();
    if (herdrShown) {
      const herdr = useAppStore.getState().settings.herdr;
      useAppStore.getState().setSettings({
        robotRunner: runner,
        ...(onAgent
          ? { herdr: { ...herdr, robotKind: kind, robotHostId: hostId, robotCommands: { ...herdr.robotCommands, [kind]: command.trim() } } }
          : {}),
      });
    }
    void useAppStore.getState().launchRobotRun({
      robotCardId: robot.cardId,
      inputCardIds: request.inputCardIds,
      system: composed.system,
      user: effectiveUser,
      model: effectiveModel,
      // A plan bot without its own transform gets the demo plan, so the loop works without a key.
      mockTransform: isPlan && robot.mockTransform === null ? "planDemo" : robot.mockTransform,
      params: {
        temperature: temperature.trim() === "" ? undefined : Number(temperature),
        maxTokens: maxTokens.trim() === "" ? undefined : Number(maxTokens),
      },
      libraryLabels: libraryExport?.labels,
      herdr: onAgent ? { hostId, kind, args: words.slice(1), folder: folder.trim() || null } : undefined,
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <RobotFace face={robot.face} size="md" />
          {title}
          <Badge variant="outline">{isCleaner ? "No model call" : isPlan ? "Board plan" : "Model call"}</Badge>
        </DialogTitle>
        <DialogDescription className="sr-only">Run the robot on the selected cards.</DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3">
        {isLibrary && (
          <p
            className={libraryError === null ? "text-sm" : "text-sm text-destructive"}
            data-testid="run-library-summary"
          >
            {libraryError !== null
              ? `The library export failed: ${libraryError}`
              : libraryExport === null
                ? "Reading the library..."
                : librarySummary(libraryExport, robot.library)}
          </p>
        )}
        {isLibrary && libraryExport !== null && libraryExport.tokens > LIBRARY_BUDGET_TOKENS && (
          <p className="text-sm text-destructive/80" data-testid="run-library-over-budget">
            The library is larger than the budget even without card bodies. Narrow the scope.
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {inputs.length === 0
            ? "No input card."
            : `${inputs.length} input ${inputs.length === 1 ? "card" : "cards"}: ${inputs.map((card) => card.title).join(", ")}`}
        </p>
        {inputs.length > 50 && (
          <p className="text-xs text-amber-600 dark:text-amber-400">More than 50 cards: check the estimate before you run.</p>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              data-testid="robot-run-global-prompt"
              checked={useGlobal}
              disabled={settings.systemPrompt.trim() === ""}
              onCheckedChange={(value) => setUseGlobal(value === true)}
            />
            Global prompt
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              data-testid="robot-run-board-prompt"
              checked={useBoard}
              disabled={(board?.systemPrompt ?? "").trim() === ""}
              onCheckedChange={(value) => setUseBoard(value === true)}
            />
            Board prompt
          </label>
        </div>

        {!isCleaner && (
          <Select value={separator} onValueChange={(next) => setSeparator(next as MergeSeparator)}>
            <SelectTrigger data-testid="robot-run-separator" aria-label="Separator">
              <span className="text-muted-foreground">Separator:</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SEPARATOR_LABELS) as MergeSeparator[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {SEPARATOR_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {!isCleaner && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="robot-run-prompt" className="text-xs text-muted-foreground">
              Prompt sent to the {onAgent ? "agent" : "model"} (editable for this run)
            </Label>
            <Textarea
              id="robot-run-prompt"
              data-testid="robot-run-prompt"
              value={effectiveUser}
              onChange={(event) => setEditedPrompt(event.target.value)}
              disabled={composed === null}
              rows={6}
              // The composed prompt can be long (board digest): it scrolls, the buttons stay visible.
              className="max-h-40 overflow-y-auto font-mono text-xs"
            />
            {composed !== null && editedPrompt !== null && editedPrompt !== composed.user && (
              <button
                type="button"
                className="self-start text-xs text-muted-foreground underline outline-none hover:text-foreground"
                onClick={() => setEditedPrompt(null)}
              >
                Reset to the composed prompt
              </button>
            )}
          </div>
        )}

        {herdrShown && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">Run with</span>
            <div
              role="radiogroup"
              aria-label="Run with"
              data-testid="robot-run-with"
              className="inline-flex rounded-md border border-border p-0.5"
            >
              {RUNNERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={runner === item.value}
                  data-testid={item.testId}
                  onClick={() => setRunner(item.value)}
                  className={cn(
                    "rounded-[5px] px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    runner === item.value ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {onAgent && (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="robot-run-host" className="text-xs">
                  Host
                </Label>
                <Select value={hostId} onValueChange={setHostId}>
                  <SelectTrigger id="robot-run-host" data-testid="robot-run-host" size="sm" className="w-full">
                    <SelectValue placeholder="No live host" />
                  </SelectTrigger>
                  <SelectContent>
                    {liveIds.map((id) => {
                      const Icon = id === LOCAL_HOST_ID ? Laptop : Server;
                      return (
                        <SelectItem key={id} value={id}>
                          <Icon aria-hidden className="size-3.5" />
                          {hostLabel(id, settings.herdr)}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="robot-run-agent" className="text-xs">
                  Agent
                </Label>
                <SearchSelect
                  id="robot-run-agent"
                  testId="robot-run-agent"
                  value={kind}
                  options={KIND_OPTIONS}
                  placeholder="Search agents..."
                  onChange={changeKind}
                />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="robot-run-command" className="text-xs">
                Command
              </Label>
              <Input
                id="robot-run-command"
                data-testid="robot-run-command"
                value={command}
                onChange={(event) => changeCommand(event.target.value)}
                aria-invalid={unknownWord !== null}
                spellCheck={false}
                autoComplete="off"
                className="h-8 font-mono text-xs"
              />
              {unknownWord !== null && (
                <p className="truncate text-[11px] text-red-600 dark:text-red-400">Unknown agent: {unknownWord}</p>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="robot-run-folder" className="text-xs">
                Folder
              </Label>
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  id="robot-run-folder"
                  data-testid="robot-run-folder"
                  value={folder}
                  onChange={(event) => setFolder(event.target.value)}
                  placeholder="Run folder (isolated)"
                  spellCheck={false}
                  className="h-8 min-w-0 flex-1 font-mono text-xs"
                />
                {hostId === LOCAL_HOST_ID && platform.canPickFolder && (
                  <Button type="button" variant="outline" size="xs" onClick={() => void browse()} className="h-8 shrink-0 has-[>svg]:px-2.5">
                    <FolderOpen aria-hidden />
                    Browse
                  </Button>
                )}
              </div>
              {folder.trim() !== "" && (
                <p data-testid="robot-run-folder-warning" className="text-[11px] text-amber-600 dark:text-amber-400">
                  The agent runs without permission checks in this folder.
                </p>
              )}
              {folderError !== null && (
                <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
                  {folderError}
                </p>
              )}
            </div>
            {isPlan && robot.autoApply && (
              <p data-testid="robot-run-agent-note" className="text-xs text-muted-foreground">
                The plan preview opens: auto apply is off for agent runs.
              </p>
            )}
          </div>
        )}

        {!isCleaner && !onAgent && (
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="robot-run-model" className="shrink-0 text-sm">
              Model
            </Label>
            <Input
              id="robot-run-model"
              list="robot-run-model-ids"
              data-testid="robot-run-model"
              value={modelDraft ?? effectiveModel}
              onChange={(event) => setModelDraft(event.target.value)}
              className="w-64"
            />
            <datalist id="robot-run-model-ids">
              {(allowedModels.length > 0 ? allowedModels.map((id) => ({ id, name: "" })) : models).map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </datalist>
          </div>
        )}

        {!isCleaner && !onAgent && (
          <details className="rounded-md border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm text-muted-foreground">Parameters</summary>
            <div className="mt-2 flex items-center justify-between gap-4">
              <Label htmlFor="robot-run-temperature" className="text-sm">
                Temperature
              </Label>
              <Input
                id="robot-run-temperature"
                data-testid="robot-run-temperature"
                type="number"
                step="0.1"
                min="0"
                placeholder="1"
                value={temperature}
                onChange={(event) => setTemperature(event.target.value)}
                className="w-32"
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-4">
              <Label htmlFor="robot-run-max-tokens" className="text-sm">
                Max tokens
              </Label>
              <Input
                id="robot-run-max-tokens"
                data-testid="robot-run-max-tokens"
                type="number"
                min="1"
                placeholder="No limit"
                value={maxTokens}
                onChange={(event) => setMaxTokens(event.target.value)}
                className="w-32"
              />
            </div>
          </details>
        )}

        {isCleaner && (
          <div className="h-40 overflow-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{cleanReport()}</div>
        )}

        <p className="text-xs text-muted-foreground" data-testid="robot-run-estimate">
          {estimateText()}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={closeRobotRun}>
            Cancel
          </Button>
          <Button data-testid="robot-run-run" onClick={launch} disabled={!isCleaner && (composed === null || commandInvalid)}>
            Run
          </Button>
        </div>
      </div>
    </>
  );
}
