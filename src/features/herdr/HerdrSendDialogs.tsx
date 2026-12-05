// Confirmation dialogs of a send: send to an agent (drop or card menu), working agent, plain terminal
// (change herdr-integration, design 5.6; change herdr-round-2, P1, P10 Send later and P9 follow-up cards;
// change herdr-round-4, H33 compact send dialog; change toko-el-parity lot I, Options of a direct agent). Also mounts the Switch model dialog (change herdr-agent-actions, H51)
// and the edit of a queued send.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Clock, Info, PanelBottom, PanelTop, TriangleAlert } from "lucide-react";
import { useAppStore } from "@/app/store";
import { estimateTokens } from "@/ai/compose";
import { errorText } from "@/app/context";
import {
  HC_LOCAL_HOST_ID,
  MAX_HC_RECENT,
  type CardSend,
  type DirectAgentKind,
  type DirectOptions,
  type HerdrPane,
  type HerdrSendRequest,
  type HerdrSendSchedule,
  type PromptTemplate,
  type SendContext,
} from "@/domain/herdr";
import type { NtfyOverride } from "@/domain/notify-settings";
import { DateTimePicker } from "@/features/common/DateTimePicker";
import { Kbd } from "@/features/common/Kbd";
import { useNow } from "@/features/common/use-now";
import { AddHcMachineDialog } from "@/features/settings/AddHcMachineDialog";
import { agentCommands } from "@/herdr/agent-commands";
import { checkExtra, dangerOf, DIRECT_MODELS, DIRECT_PRESETS, joinOptions, NO_DIRECT_OPTIONS, parseExtra, splitOptions, validModel, type DirectPreset } from "@/herdr/direct-options";
import { withImagePaths } from "@/herdr/images";
import { withReplyFooter } from "@/herdr/reply-file";
import { liveChoice } from "@/herdr/templates";
import { contextMessages, contextText } from "@/herdr/thread";
import { findPane, hcAvailable, hostLabel, isDirectHost, isHcHost, paneName, shortPath } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { AgentSelect } from "./AgentSelect";
import { titleOf, useCards } from "./AgentQueue";
import { ModelSwitchDialog } from "./ModelSwitchDialog";
import { SearchSelect } from "./SearchSelect";
import { paneState } from "./status";

/** "kind · name", or only the kind when the pane has no other name. */
export function paneTitle(kind: string, name: string): string {
  return name === kind ? kind : `${kind} · ${name}`;
}

/** A mouse press keeps the focus where it is (the action button): Enter still submits after a click. */
function keepFocus(event: MouseEvent): void {
  event.preventDefault();
}

/** Shared frame: a form, so Enter submits; the action button has the focus. Escape and Cancel clear the request.
 * onConfirm: default confirmHerdrSend without options. onClose: default cancelHerdrSend. secondary: a button on the left of Cancel.
 * actionDisabled: the action stays focusable (aria-disabled), Enter does nothing.
 * actionAutoFocus false: another field takes the focus at open. outside: a nested dialog, outside the form: its
 * submit does not confirm this dialog. */
function ConfirmDialog({
  open,
  testId,
  action,
  actionTestId,
  actionDisabled = false,
  actionAutoFocus = true,
  onConfirm,
  onClose = () => useAppStore.getState().cancelHerdrSend(),
  secondary,
  outside,
  children,
}: {
  open: boolean;
  testId: string;
  action: string;
  actionTestId: string;
  actionDisabled?: boolean;
  actionAutoFocus?: boolean;
  onConfirm?: () => void;
  onClose?: () => void;
  secondary?: ReactNode;
  outside?: ReactNode;
  children: ReactNode;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (actionDisabled) return;
    if (onConfirm !== undefined) onConfirm();
    else void useAppStore.getState().confirmHerdrSend();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent data-testid={`herdr-${testId}-dialog`} className="sm:max-w-[440px]">
        <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {children}
          <DialogFooter>
            {secondary}
            <Button
              type="button"
              variant="outline"
              data-testid={`herdr-${testId}-cancel`}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid={actionTestId}
              aria-disabled={actionDisabled || undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              autoFocus={actionAutoFocus}
            >
              {action}
              <Kbd className="border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground">Enter</Kbd>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {outside}
    </Dialog>
  );
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The Send later time: local time, to the minute ("2026-10-20T14:30"). */
export function localInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Presets of the Send later time picker. */
const QUICK_TIMES: { label: string; at(now: Date): Date }[] = [
  { label: "In 5 min", at: (now) => new Date(now.getTime() + 5 * 60_000) },
  { label: "In 1 h", at: (now) => new Date(now.getTime() + 60 * 60_000) },
  { label: "Tomorrow 9:00", at: (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0) },
];

/** When the card goes: now, or a Send later mode. */
type Moment = "now" | HerdrSendSchedule["mode"];

const MOMENTS: { mode: Moment; label: string }[] = [
  { mode: "now", label: "Now" },
  { mode: "time", label: "At a time" },
  { mode: "idle", label: "When idle" },
];

const CONTEXTS: { mode: SendContext; label: string }[] = [
  { mode: "none", label: "None" },
  { mode: "last", label: "Last exchange" },
  { mode: "whole", label: "Whole conversation" },
];

/** H58: the phone push when this send ends. A muted send that fails still pushes. */
const NOTIFY_CHOICES: { mode: NtfyOverride; label: string }[] = [
  { mode: "inherit", label: "Default" },
  { mode: "on", label: "Always" },
  { mode: "off", label: "Mute" },
];

/** A segmented control (Send time, Context). One tab stop; the arrow keys move the choice. testId: prefix of the
 * option test ids. */
function Segmented<T extends string>({
  label,
  testId,
  options,
  value,
  onChange,
  className,
  itemClassName,
}: {
  label: string;
  testId: string;
  options: { mode: T; label: string }[];
  value: T;
  onChange(value: T): void;
  className?: string;
  itemClassName?: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = (options.findIndex((item) => item.mode === value) + step + options.length) % options.length;
    onChange(options[index].mode);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cn("rounded-md border border-border p-0.5", className)}>
      {options.map((item) => (
        <button
          key={item.mode}
          type="button"
          role="radio"
          aria-checked={value === item.mode}
          tabIndex={value === item.mode ? 0 : -1}
          data-testid={`${testId}-${item.mode}`}
          onMouseDown={keepFocus}
          onClick={() => onChange(item.mode)}
          className={cn(
            "rounded-[5px] py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
            itemClassName,
            value === item.mode ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** "~850 tokens", "~3.2k tokens". */
function tokensLabel(tokens: number): string {
  return tokens < 1000 ? `~${tokens} tokens` : `~${(tokens / 1000).toFixed(1).replace(/\.0$/, "")}k tokens`;
}

/** S7: the Context choice of a card with arrows to it, and the count of the cards that go first. */
function ContextField({ request }: { request: HerdrSendRequest }) {
  const { conversation = [], context = "none" } = request;
  const messages = contextMessages(conversation, context);
  const count = messages.length;
  const tokens = estimateTokens(contextText(messages, "whole", ""));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1.5">
      <span className="text-xs font-medium">
        Context
      </span>
      <Segmented
        label="Context"
        testId="herdr-send-context"
        options={CONTEXTS}
        value={context}
        onChange={(value) => useAppStore.getState().setSendContext(value)}
        className="grid grid-cols-3"
        itemClassName="px-2 leading-tight"
      />
      <p data-testid="herdr-send-context-help" className="text-[11px] text-muted-foreground">
        {count === 0 ? (
          "Only the text of this card."
        ) : (
          <>
            <span className="font-medium text-foreground">
              {count} {count === 1 ? "card" : "cards"} · {tokensLabel(tokens)}
            </span>
            . The path to this card, in order. Side branches are left out.
          </>
        )}
      </p>
    </div>
  );
}

/** A checkbox with its label on the right. */
function CheckField({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange(value: boolean): void;
  children: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <Checkbox id={id} data-testid={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="text-xs font-normal">
        {children}
      </Label>
    </span>
  );
}

/** The message of a wrong Send later time, else null. An empty time has a message too: it disables the action. */
function momentError(moment: Moment, at: string, now: Date): string | null {
  if (moment !== "time") return null;
  if (at === "") return "Pick a time.";
  return new Date(at).getTime() <= now.getTime() ? "This time has passed. Pick a later time." : null;
}

/** The send time row (Now, At a time with its picker, When idle) and the time error under it. prefix: of the test
 * ids. */
function MomentField({
  prefix,
  moment,
  onMoment,
  at,
  onAt,
  now,
}: {
  prefix: string;
  moment: Moment;
  onMoment(value: Moment): void;
  at: string;
  onAt(value: string): void;
  now: Date;
}) {
  const error = momentError(moment, at, now);
  return (
    <>
      <div data-testid={`${prefix}-later`} className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented<Moment>
          label="Send time"
          testId={`${prefix}-later`}
          options={MOMENTS}
          value={moment}
          onChange={onMoment}
          className="inline-flex shrink-0"
          itemClassName="whitespace-nowrap px-2.5"
        />
        {moment === "time" && (
          <div className="ml-auto">
            <DateTimePicker
              value={at === "" ? null : new Date(at)}
              onChange={(date) => onAt(localInputValue(date))}
              min={now}
              invalid={error !== null && at !== ""}
              label="Send date"
              testId={`${prefix}-later-at`}
              compact
              presets={QUICK_TIMES}
            />
          </div>
        )}
        {moment === "idle" && (
          <span data-testid={`${prefix}-later-help`} className="ml-auto min-w-0 truncate text-[11px] text-muted-foreground">
            After the current task
          </span>
        )}
      </div>
      {/* An empty time only disables the action: the trigger already reads "Pick a time". */}
      {error !== null && at !== "" && (
        <p data-testid={`${prefix}-later-error`} className="-mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** The Forced start checkbox of a Send later mode (H30), with its info tooltip. */
function ForcedStartField({
  id,
  checked,
  onChange,
  kind,
  pane,
}: {
  id: string;
  checked: boolean;
  onChange(value: boolean): void;
  kind: string;
  pane: HerdrPane | null;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <CheckField id={id} checked={checked} onChange={onChange}>
        Forced start
      </CheckField>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="About Forced start"
            data-testid={`${id}-info`}
            onMouseDown={keepFocus}
            className="inline-flex rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info aria-hidden className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-[260px]">
          If the agent is gone at send time (closed, or Herdr restarted), Toko starts a new {kind} agent in{" "}
          {pane === null || pane.cwd === "" ? "its folder" : shortPath(pane.cwd)} with its launch command, then sends.
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

const NO_TEMPLATE = "none";

/** The Templates row (change herdr-round-3, R10; herdr-round-4, H33): Header and Footer side by side, each a
 * two-line select with search, None first. No row when there is no template at all. */
function TemplateRow({ request }: { request: HerdrSendRequest }) {
  const { templates = [] } = request;
  if (request.choice === undefined || templates.length === 0) return null;
  const choice = liveChoice(request.choice, templates);
  const picker = (kind: PromptTemplate["kind"], label: string, icon: ReactNode) => {
    const id = `herdr-send-${kind}`;
    const options = [
      { value: NO_TEMPLATE, label: "None" },
      ...templates
        .filter((item) => item.kind === kind)
        .map((item) => ({ value: item.id, label: item.name, detail: item.text.replace(/\s+/g, " ").trim() })),
    ];
    return (
      <SearchSelect
        id={id}
        testId={id}
        label={label}
        emptyValue={NO_TEMPLATE}
        icon={icon}
        value={choice[kind] ?? NO_TEMPLATE}
        options={options}
        placeholder={`Search ${kind}s...`}
        onChange={(value) => useAppStore.getState().setSendTemplate(kind, value === NO_TEMPLATE ? null : value)}
        className="px-2.5"
      />
    );
  };
  const iconClass = "size-3.5 shrink-0 self-start mt-0.5 text-muted-foreground";
  return (
    <div role="group" aria-labelledby="herdr-send-templates-label" data-testid="herdr-send-templates" className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1.5">
      <span id="herdr-send-templates-label" className="text-xs font-medium">
        Templates
      </span>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        {picker("header", "Header", <PanelTop aria-hidden className={iconClass} />)}
        {picker("footer", "Footer", <PanelBottom aria-hidden className={iconClass} />)}
      </div>
    </div>
  );
}

/** The composed text, folded to 3 lines. The toggle shows when the text has more than 3 lines or overflows.
 * command: the clear command that Toko sends first (H49), shown as a chip before the text. */
function Preview({ text, command }: { text: string; command?: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const lines = text.split("\n").length;
  useLayoutEffect(() => {
    const element = ref.current;
    if (element !== null && !expanded) setOverflows(element.scrollHeight > element.clientHeight);
  }, [text, expanded]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1">
      {/* The padding is on the frame: on the clamped text it would show a part of the 4th line. */}
      <div className={cn("rounded-md border border-border bg-muted/40 px-2.5 py-2", expanded && "max-h-60 overflow-auto")}>
        {command !== undefined && (
          <p className="mb-1.5">
            <span
              data-testid="herdr-send-clear-chip"
              title="Sent first"
              className="inline-flex h-[18px] items-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground"
            >
              {command}
            </span>
          </p>
        )}
        <p
          ref={ref}
          data-testid="herdr-send-text"
          className={cn("whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground", !expanded && "line-clamp-3")}
        >
          {text}
        </p>
      </div>
      {(expanded || overflows || lines > 3) && (
        <button
          type="button"
          data-testid="herdr-send-text-toggle"
          aria-expanded={expanded}
          onMouseDown={keepFocus}
          onClick={() => setExpanded(!expanded)}
          className="w-fit rounded-sm text-[11px] font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "Show less" : `Show full text (${lines} ${lines === 1 ? "line" : "lines"})`}
        </button>
      )}
    </div>
  );
}

/** Lot I: the Model choices that are not a model name (a model name starts with a letter or a digit). */
const DEFAULT_MODEL = "_default";
const CUSTOM_MODEL = "_custom";

/** Lot I: the Options of a direct agent as the dialog edits them. model: DEFAULT_MODEL, CUSTOM_MODEL or a model of
 * the list. custom: the model name of Custom. extra: the text of Extra arguments. */
interface OptionsDraft {
  model: string;
  custom: string;
  presets: string[];
  extra: string;
}

function draftOf(options: DirectOptions, models: string[]): OptionsDraft {
  const { model } = options;
  const listed = model === null || models.includes(model);
  return {
    model: model === null ? DEFAULT_MODEL : listed ? model : CUSTOM_MODEL,
    custom: listed ? "" : model,
    presets: options.presets,
    extra: options.extra.join(" "),
  };
}

/** The options of the draft, and the errors of Model and Extra arguments. */
function readDraft(kind: DirectAgentKind, draft: OptionsDraft): { options: DirectOptions; modelError: string | null; extraError: string | null } {
  const custom = draft.custom.trim();
  const model = draft.model === DEFAULT_MODEL ? null : draft.model === CUSTOM_MODEL ? custom : draft.model;
  const extra = parseExtra(draft.extra);
  return {
    options: { model, presets: draft.presets, extra },
    modelError: model === null || validModel(model) ? null : custom === "" ? "Type a model name." : "Not a valid model name.",
    extraError: checkExtra(kind, extra),
  };
}

/** "Accept edits" -> "accept-edits", for the test ids. */
const slug = (label: string): string => label.toLowerCase().replace(/ /g, "-");

/** An info icon with a tooltip. */
function InfoTip({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid={testId}
          onMouseDown={keepFocus}
          className="inline-flex rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info aria-hidden className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[260px]">{children}</TooltipContent>
    </Tooltip>
  );
}

/** Lot I: the Options of a send to a direct agent: Model (Default, the models of the kind and of the Model history,
 * Custom...), Extra arguments, each group of presets as one row of choices with the detail of the choice (a danger
 * preset in red), and the switches with their detail in a tooltip. */
function DirectOptionsField({
  kind,
  models,
  draft,
  onChange,
}: {
  kind: DirectAgentKind;
  models: string[];
  draft: OptionsDraft;
  onChange(draft: OptionsDraft): void;
}) {
  const { modelError, extraError } = readDraft(kind, draft);
  const presets = DIRECT_PRESETS[kind];
  const groups = [...new Set(presets.flatMap((preset) => preset.group ?? []))];
  const switches = presets.filter((preset) => preset.group === undefined);
  const toggle = (preset: DirectPreset, on: boolean) =>
    onChange({ ...draft, presets: on ? [...draft.presets, preset.label] : draft.presets.filter((label) => label !== preset.label) });
  const smallLabel = "text-[11px] font-normal text-muted-foreground";
  return (
    <div role="group" aria-labelledby="herdr-send-options-label" data-testid="herdr-send-options" className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-2">
      <span id="herdr-send-options-label" className="text-xs font-medium">
        Options
      </span>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="herdr-send-model" className={smallLabel}>
            Model
          </Label>
          <Select value={draft.model} onValueChange={(model) => onChange({ ...draft, model })}>
            <SelectTrigger id="herdr-send-model" size="sm" data-testid="herdr-send-model" className="w-full min-w-0 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT_MODEL}>Default</SelectItem>
              {models.map((model) => (
                <SelectItem key={model} value={model}>
                  {model}
                </SelectItem>
              ))}
              <SelectItem value={CUSTOM_MODEL}>Custom...</SelectItem>
            </SelectContent>
          </Select>
          {draft.model === CUSTOM_MODEL && (
            <Input
              aria-label="Model name"
              data-testid="herdr-send-model-custom"
              value={draft.custom}
              onChange={(event) => onChange({ ...draft, custom: event.target.value })}
              aria-invalid={modelError !== null || undefined}
              aria-describedby={modelError === null ? undefined : "herdr-send-model-error"}
              className="h-8 font-mono text-xs"
            />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="herdr-send-extra" className={smallLabel}>
            Extra arguments
          </Label>
          <Input
            id="herdr-send-extra"
            data-testid="herdr-send-extra"
            value={draft.extra}
            placeholder="--flag value"
            onChange={(event) => onChange({ ...draft, extra: event.target.value })}
            aria-invalid={extraError !== null || undefined}
            aria-describedby={extraError === null ? undefined : "herdr-send-extra-error"}
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>
      {modelError !== null && (
        <p id="herdr-send-model-error" data-testid="herdr-send-model-error" className="-mt-1 text-xs text-destructive">
          {modelError}
        </p>
      )}
      {extraError !== null && (
        <p id="herdr-send-extra-error" data-testid="herdr-send-extra-error" className="-mt-1 text-xs text-destructive">
          {extraError}
        </p>
      )}
      {groups.map((group) => {
        const members = presets.filter((preset) => preset.group === group);
        // The first preset of the group without args is the default.
        const chosen = members.find((preset) => draft.presets.includes(preset.label)) ?? members.find((preset) => preset.args.length === 0) ?? members[0];
        if (chosen === undefined) return null;
        const others = draft.presets.filter((label) => !members.some((preset) => preset.label === label));
        return (
          <div key={group} className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1">
            <Segmented
              label={group}
              testId={`herdr-send-${slug(group)}`}
              options={members.map((preset) => ({ mode: slug(preset.label), label: preset.label }))}
              value={slug(chosen.label)}
              onChange={(mode) => {
                const preset = members.find((item) => slug(item.label) === mode);
                if (preset !== undefined) onChange({ ...draft, presets: preset.args.length === 0 ? others : [...others, preset.label] });
              }}
              className="grid auto-cols-fr grid-flow-col"
              itemClassName="px-1 leading-tight"
            />
            <p
              data-testid={`herdr-send-${slug(group)}-detail`}
              className={cn("text-[11px]", chosen.danger === true ? "text-destructive" : "text-muted-foreground")}
            >
              {chosen.danger === true ? `Caution: ${chosen.detail}` : chosen.detail}
            </p>
          </div>
        );
      })}
      {switches.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {switches.map((preset) => (
            <span key={preset.label} className="flex items-center gap-1.5">
              <CheckField id={`herdr-send-preset-${slug(preset.label)}`} checked={draft.presets.includes(preset.label)} onChange={(on) => toggle(preset, on)}>
                {preset.label}
              </CheckField>
              <InfoTip label={`About ${preset.label}`} testId={`herdr-send-preset-${slug(preset.label)}-info`}>
                {preset.detail}
              </InfoTip>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The text that the send gets, with the placeholder paths of the images and of the reply file. */
function previewText(request: HerdrSendRequest | null, attach: boolean, replyInFile: boolean): string {
  if (request === null) return "";
  const text = attach ? request.text : withImagePaths(request.text, []);
  return replyInFile ? withReplyFooter(text) : text;
}

/** The confirmation of a send to an agent (request kind "confirm", mockup S4): the agent, the templates, the
 * folded text, the moment (Now, At a time, When idle) and one line of options. A working agent with Now adds a
 * warning line. A follow-up card (request.thread, P9): when the agent of the reply is gone, a notice shows and
 * the agent select has the focus. A card with arrows to it (S7): the Context choice puts the cards before it
 * first. */
function AgentSendDialog() {
  const request = useAppStore((state) => state.herdrSendRequest);
  const replyCardDefault = useAppStore((state) => state.settings.herdr.replyCardDefault);
  const clearNewTopics = useAppStore((state) => state.settings.herdr.clearNewTopics);
  const hcRecent = useAppStore((state) => state.settings.herdr.hc.recent);
  const canAddMachine = useAppStore(hcAvailable);
  const [addMachine, setAddMachine] = useState(false);
  // The last confirm request: the content stays during the close animation. A new request resets the choices.
  const [shown, setShown] = useState<HerdrSendRequest | null>(null);
  const [replyCard, setReplyCard] = useState(replyCardDefault);
  const [attach, setAttach] = useState(true);
  const [replyInFile, setReplyInFile] = useState(true);
  const [clearFirst, setClearFirst] = useState(clearNewTopics);
  // H58: the phone push when this send ends. Shown only when phone notifications are on.
  const phoneEnabled = useAppStore((state) => state.settings.notifications.ntfy.enabled);
  const [notifyNtfy, setNotifyNtfy] = useState<NtfyOverride>("inherit");
  const [moment, setMoment] = useState<Moment>("now");
  const [forcedStart, setForcedStart] = useState(true);
  const [at, setAt] = useState("");
  // Lot I: the Options of a direct agent, and the danger preset that waits for its confirmation.
  const directAgents = useAppStore((state) => state.settings.herdr.direct.agents);
  const recentModels = useAppStore((state) => state.settings.herdr.recentModels);
  const [draft, setDraft] = useState<OptionsDraft>(() => draftOf(NO_DIRECT_OPTIONS, []));
  const [danger, setDanger] = useState<DirectPreset | null>(null);
  const directAgentOf = (target: HerdrSendRequest | null) =>
    target !== null && isDirectHost(target.hostId) ? directAgents.find((agent) => agent.id === target.paneId) : undefined;
  const modelsOf = (kind: DirectAgentKind) => [...new Set([...DIRECT_MODELS[kind], ...(recentModels[kind] ?? []).filter(validModel)])];
  const now = useNow(15_000);
  if (request?.kind === "confirm" && request !== shown) {
    // The same request with a change (a retarget, the Context choice, a template): the same thread or the same
    // template list. The choices stay.
    const same =
      (request.thread !== undefined && request.thread === shown?.thread) ||
      (request.templates !== undefined && request.templates === shown?.templates);
    const retarget = request.hostId !== shown?.hostId || request.paneId !== shown?.paneId;
    setShown(request);
    // H49: checked for a new topic; not for a follow-up to the agent of the reply. A retarget reads the new agent.
    if (!same || retarget) {
      const followUp = request.thread !== undefined && request.hostId === request.thread.send.hostId && request.paneId === request.thread.send.paneId;
      setClearFirst(clearNewTopics && !followUp);
      // A new request: the run options of the send that it repeats, else the last options of the agent.
      const agent = directAgentOf(request);
      if (agent !== undefined) {
        const repeated = !same ? request.directArgs : undefined;
        setDraft(draftOf(repeated === undefined ? (agent.options ?? NO_DIRECT_OPTIONS) : splitOptions(agent.kind, repeated), modelsOf(agent.kind)));
      }
    }
    if (!same) {
      // Reply in a file starts checked for each send, whatever the last choice or the agent.
      setReplyInFile(true);
      setReplyCard(replyCardDefault);
      setAttach(true);
      setNotifyNtfy("inherit");
      setMoment(request.later === "idle" ? "idle" : request.later === true ? "time" : "now");
      setForcedStart(true);
      setAt("");
    }
  }
  const host = useAppStore((state) => (shown === null ? undefined : state.herdrHosts[shown.hostId]));
  const cardTitle = useAppStore((state) => (shown === null ? "" : (state.cards[shown.cardId]?.title.trim() ?? "")));
  const pane = shown === null ? null : findPane(host, shown.paneId);
  const kind = pane?.agent ?? "agent";
  const name = pane === null ? (shown?.paneId ?? "") : paneName(pane);
  const working = pane !== null && paneState(pane) === "working";
  const thread = shown?.thread;
  const replier = thread === undefined ? "" : paneTitle(thread.send.agent ?? "agent", thread.send.paneLabel);
  const replierGone = useAppStore(
    (state) => thread !== undefined && findPane(state.herdrHosts[thread.send.hostId], thread.send.paneId) === null,
  );
  const targetGone = pane === null;
  const timeError = momentError(moment, at, now);
  const imageCount = shown?.images?.length ?? 0;
  // H49: no checkbox for a plain terminal or a kind without a clear command.
  const clearCommand = agentCommands(pane?.agent ?? null)?.clear;
  // Change direct-agents: no reply file and no forced start; Clear context first starts a new session, no command.
  const direct = shown !== null && isDirectHost(shown.hostId);
  const directAgent = directAgentOf(shown);
  const directRead = directAgent === undefined ? null : readDraft(directAgent.kind, draft);
  const optionsError = directRead !== null && (directRead.modelError !== null || directRead.extraError !== null);
  /** checked: the user confirmed the danger preset of the options. Else a danger preset asks first. */
  const confirm = (checked = false) => {
    if (directAgent !== undefined && directRead !== null && !checked) {
      const preset = dangerOf(directAgent.kind, joinOptions(directAgent.kind, directRead.options));
      if (preset !== null) {
        setDanger(preset);
        return;
      }
    }
    const schedule: HerdrSendSchedule | undefined =
      moment === "now" ? undefined : moment === "idle" ? { mode: "idle" } : { mode: "time", at: new Date(at).toISOString() };
    const store = useAppStore.getState();
    if (shown !== null && isHcHost(shown.hostId)) {
      // The group Recent of the agent select: this terminal first.
      const key = `${shown.hostId}:${shown.paneId}`;
      const herdr = store.settings.herdr;
      const recent = [key, ...herdr.hc.recent.filter((item) => item !== key)].slice(0, MAX_HC_RECENT);
      store.setSettings({ herdr: { ...herdr, hc: { ...herdr.hc, recent } } });
    }
    void store.confirmHerdrSend({
      replyCard,
      schedule,
      attachImages: imageCount > 0 ? attach : undefined,
      forcedStart: schedule === undefined ? undefined : forcedStart,
      replyInFile,
      clearFirst: clearCommand !== undefined && clearFirst,
      notifyNtfy: notifyNtfy === "inherit" ? undefined : notifyNtfy,
      ...(directRead === null ? {} : { directOptions: directRead.options }),
    });
  };
  return (
    <ConfirmDialog
      open={request?.kind === "confirm"}
      testId="send"
      action={moment === "now" ? "Send" : "Schedule"}
      actionTestId="herdr-send-confirm"
      actionDisabled={timeError !== null || targetGone || optionsError}
      actionAutoFocus={!targetGone}
      onConfirm={() => confirm()}
      outside={
        <>
          {/* After an add, hc lists the new machine and its terminals at the next read of this computer. */}
          <AddHcMachineDialog
            open={addMachine}
            onOpenChange={setAddMachine}
            onAdded={() => void useAppStore.getState().refreshHerdr(HC_LOCAL_HOST_ID)}
          />
          {/* Lot I: a danger preset asks each time, for a send now and for a send later. */}
          <ConfirmDialog
            open={danger !== null}
            testId="danger"
            action="Run without asking"
            actionTestId="herdr-danger-confirm"
            actionAutoFocus={false}
            onClose={() => setDanger(null)}
            onConfirm={() => {
              setDanger(null);
              confirm(true);
            }}
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <TriangleAlert aria-hidden className="size-4 text-destructive" />
                Run without permissions?
              </DialogTitle>
              <DialogDescription data-testid="herdr-danger-detail">{danger?.detail}</DialogDescription>
            </DialogHeader>
          </ConfirmDialog>
        </>
      }
    >
      <DialogHeader className="gap-1">
        <DialogTitle className="pr-6">Send to agent</DialogTitle>
        <DialogDescription data-testid="herdr-send-title" className="truncate text-xs">
          {cardTitle === "" ? "Untitled" : cardTitle}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-3">
        {replierGone && (
          <p data-testid="herdr-send-gone" className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
            <Info aria-hidden className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0 break-words">
              <span className="font-medium text-foreground">{replier}</span> is no longer available.
              {targetGone && " Pick another agent."}
            </span>
          </p>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1.5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <Label htmlFor="herdr-send-agent" className="text-xs">
              Agent
            </Label>
            {canAddMachine && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                data-testid="herdr-send-add-machine"
                className="-my-1 text-muted-foreground"
                onClick={() => setAddMachine(true)}
              >
                Add a machine...
              </Button>
            )}
          </div>
          {shown !== null && (
            <AgentSelect
              id="herdr-send-agent"
              testId="herdr-send-target"
              hostId={shown.hostId}
              paneId={shown.paneId}
              recent={hcRecent}
              autoFocus={targetGone}
              onChange={(hostId, paneId) => useAppStore.getState().retargetHerdrSend(hostId, paneId)}
            />
          )}
        </div>
        {shown?.conversation !== undefined && !targetGone && <ContextField request={shown} />}
        {shown !== null && <TemplateRow request={shown} />}
        {directAgent !== undefined && !targetGone && (
          <DirectOptionsField kind={directAgent.kind} models={modelsOf(directAgent.kind)} draft={draft} onChange={setDraft} />
        )}
        <Preview
          text={previewText(shown, attach, replyInFile && !direct)}
          command={clearCommand !== undefined && clearFirst && !direct ? clearCommand : undefined}
        />
        <MomentField prefix="herdr-send" moment={moment} onMoment={setMoment} at={at} onAt={setAt} now={now} />
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {clearCommand !== undefined && (
            <CheckField id="herdr-send-clear" checked={clearFirst} onChange={setClearFirst}>
              Clear context first
            </CheckField>
          )}
          {imageCount > 0 && (
            <CheckField id="herdr-send-images" checked={attach} onChange={setAttach}>
              Attach {imageCount} {imageCount === 1 ? "image" : "images"}
            </CheckField>
          )}
          {!direct && (
            <CheckField id="herdr-send-reply-file" checked={replyInFile} onChange={setReplyInFile}>
              Reply in a file
            </CheckField>
          )}
          <CheckField id="herdr-send-reply-card" checked={replyCard} onChange={setReplyCard}>
            Reply card
          </CheckField>
          {phoneEnabled && (
            <Segmented<NtfyOverride>
              label="Phone"
              testId="herdr-send-notify"
              options={NOTIFY_CHOICES}
              value={notifyNtfy}
              onChange={setNotifyNtfy}
              className="inline-flex shrink-0"
              itemClassName="whitespace-nowrap px-2.5"
            />
          )}
          {moment !== "now" && !direct && (
            <ForcedStartField id="herdr-send-forced-start" checked={forcedStart} onChange={setForcedStart} kind={kind} pane={pane} />
          )}
        </div>
        {shown !== null && !targetGone && replyInFile && !direct && shown.canWriteReply === false && (
          <p data-testid="herdr-send-reply-file-help" className="-mt-1.5 text-[11px] text-muted-foreground">
            This agent can ask before it writes the reply file outside its folder.
          </p>
        )}
        {working && moment === "now" && (
          <p data-testid="herdr-send-warning" className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="min-w-0">
              <span className="font-medium text-foreground">{paneTitle(kind, name)}</span>{" "}
              {direct
                ? "is on a run. Your card waits in its queue for the end of the run."
                : clearCommand !== undefined && clearFirst
                  ? "is on a task. Your card waits in its queue for the end of the task."
                  : "is on a task. Your card steers or interrupts this task."}
            </span>
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

/** The edit of a queued send (herdrQueueEdit): its moment, Clear context first, Forced start and Phone, with the
 * fields of the send dialog. The agent and the text do not change. Now sends it at once. The dialog closes when
 * the send leaves the queue. */
function QueueEditDialog() {
  const editId = useAppStore((state) => state.herdrQueueEdit);
  const send = useAppStore((state) => state.herdrQueue.find((item) => item.id === state.herdrQueueEdit) ?? null);
  const phoneEnabled = useAppStore((state) => state.settings.notifications.ntfy.enabled);
  // The send at open: the content stays during the close animation. A change of the send in the store (a new
  // order) keeps the choices.
  const [shown, setShown] = useState<CardSend | null>(null);
  const [moment, setMoment] = useState<Moment>("idle");
  const [at, setAt] = useState("");
  const [clearFirst, setClearFirst] = useState(false);
  const [forcedStart, setForcedStart] = useState(true);
  const [notifyNtfy, setNotifyNtfy] = useState<NtfyOverride>("inherit");
  const [error, setError] = useState<string | null>(null);
  const now = useNow(15_000);
  if (send !== null && send.id !== shown?.id) {
    setShown(send);
    const scheduledAt = send.scheduleMode === "time" ? send.scheduledAt : null;
    setMoment(scheduledAt === null ? "idle" : "time");
    setAt(scheduledAt === null ? "" : localInputValue(new Date(scheduledAt)));
    setClearFirst(send.clearFirst);
    setForcedStart(send.forcedStart);
    setNotifyNtfy(send.notifyNtfy);
    setError(null);
  }
  // The send left the queue (sent, cancelled): forget the edit.
  useEffect(() => {
    if (editId !== null && send === null) useAppStore.getState().setHerdrQueueEdit(null);
  }, [editId, send]);
  const host = useAppStore((state) => (shown === null ? undefined : state.herdrHosts[shown.hostId]));
  const pane = shown === null ? null : findPane(host, shown.paneId);
  // A gone pane (forced start) still has the kind of the send.
  const kind = pane?.agent ?? shown?.agent ?? null;
  const clearCommand = agentCommands(kind)?.clear;
  const cards = useCards(shown === null ? [] : [shown.cardId]);
  const timeError = momentError(moment, at, now);
  const close = () => useAppStore.getState().setHerdrQueueEdit(null);
  const save = async () => {
    if (shown === null) return;
    const store = useAppStore.getState();
    const clear = clearCommand !== undefined && clearFirst;
    setError(null);
    try {
      if (moment === "now") {
        // The choices of the dialog go with the send.
        await store.editQueuedSend(shown.id, { clearFirst: clear, notifyNtfy });
        await store.sendQueuedNow(shown.id);
      } else {
        const schedule = moment === "idle" ? ({ mode: "idle" } as const) : ({ mode: "time", at: new Date(at).toISOString() } as const);
        await store.editQueuedSend(shown.id, { schedule, clearFirst: clear, forcedStart, notifyNtfy });
      }
      close();
    } catch (failure) {
      setError(errorText(failure));
    }
  };
  return (
    <ConfirmDialog
      open={send !== null}
      testId="queue-edit"
      action={moment === "now" ? "Send now" : "Save"}
      actionTestId="herdr-queue-edit-save"
      actionDisabled={timeError !== null}
      onConfirm={() => void save()}
      onClose={close}
    >
      <DialogHeader className="gap-1">
        <DialogTitle className="pr-6">Edit queued send</DialogTitle>
        <DialogDescription data-testid="herdr-queue-edit-title" className="truncate text-xs">
          {shown === null ? "" : titleOf(cards[shown.cardId])}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-3">
        <MomentField prefix="herdr-queue-edit" moment={moment} onMoment={setMoment} at={at} onAt={setAt} now={now} />
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {clearCommand !== undefined && (
            <CheckField id="herdr-queue-edit-clear" checked={clearFirst} onChange={setClearFirst}>
              Clear context first
            </CheckField>
          )}
          {phoneEnabled && (
            <Segmented<NtfyOverride>
              label="Phone"
              testId="herdr-queue-edit-notify"
              options={NOTIFY_CHOICES}
              value={notifyNtfy}
              onChange={setNotifyNtfy}
              className="inline-flex shrink-0"
              itemClassName="whitespace-nowrap px-2.5"
            />
          )}
          {moment !== "now" && (
            <ForcedStartField id="herdr-queue-edit-forced-start" checked={forcedStart} onChange={setForcedStart} kind={kind ?? "agent"} pane={pane} />
          )}
        </div>
        {error !== null && (
          <p role="alert" data-testid="herdr-queue-edit-error" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}

export function HerdrSendDialogs() {
  const request = useAppStore((state) => state.herdrSendRequest);
  const settings = useAppStore((state) => state.settings.herdr);
  const host = useAppStore((state) => (request === null ? undefined : state.herdrHosts[request.hostId]));
  const pane = request === null ? null : findPane(host, request.paneId);
  const kind = pane?.agent ?? "agent";
  const name = pane === null ? (request?.paneId ?? "") : paneName(pane);
  return (
    <>
      <AgentSendDialog />
      <QueueEditDialog />
      <ModelSwitchDialog />
      <ConfirmDialog
        open={request?.kind === "working"}
        testId="working"
        action="Continue"
        actionTestId="herdr-working-continue"
        secondary={
          <Button
            type="button"
            variant="ghost"
            data-testid="herdr-working-later"
            className="sm:mr-auto"
            onClick={() => {
              if (request !== null) useAppStore.getState().requestSendToPane(request.cardId, request.hostId, request.paneId, { later: true });
            }}
          >
            <Clock aria-hidden />
            Send later
          </Button>
        }
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TriangleAlert aria-hidden className="size-4 text-amber-600 dark:text-amber-400" />
            {kind} is working
          </DialogTitle>
          <DialogDescription>
            <span className="font-medium text-foreground">{paneTitle(kind, name)}</span> is on a task. Your card steers or
            interrupts this task.
          </DialogDescription>
        </DialogHeader>
      </ConfirmDialog>
      <ConfirmDialog open={request?.kind === "run"} testId="run" action="Run" actionTestId="herdr-run-confirm">
        <DialogHeader>
          <DialogTitle>Run in terminal?</DialogTitle>
          <DialogDescription>
            The shell runs this text as a command in <span className="font-medium text-foreground">{name}</span> on{" "}
            {request === null ? "" : hostLabel(request.hostId, settings)}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <pre
            data-testid="herdr-run-text"
            className="max-h-[200px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/50 px-3 py-2.5 font-mono text-xs text-foreground"
          >
            {request?.text}
          </pre>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Info aria-hidden className="size-3 shrink-0" />
            Each line of the card runs as its own command.
          </p>
        </div>
      </ConfirmDialog>
    </>
  );
}
