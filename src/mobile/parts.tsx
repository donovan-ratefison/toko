// Shared parts of the phone screens: the screen header with the offline banner, the refresh button, the bottom
// sheet, the agent row and select, and the request hook.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CloudOff, RefreshCw, X } from "lucide-react";
import type { AgentTarget, MobileAction, MobileAgent } from "@/domain/mobile";
import { SWATCH_CLASS } from "@/features/common/surface-colors";
import { StatusChip } from "@/features/herdr/status";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { request, useMobileStore } from "./store";

export function ScreenHeader({ title, before, actions }: { title: string; before?: ReactNode; actions?: ReactNode }) {
  const offline = useMobileStore((s) => s.offline);
  return (
    <header className="shrink-0 border-b border-border">
      <div className="flex h-14 items-center gap-1 px-2">
        {before}
        <h1 className={cn("min-w-0 flex-1 truncate text-lg font-semibold", before === undefined && "pl-2")}>{title}</h1>
        {actions}
      </div>
      {offline && (
        <p role="status" className="flex items-center gap-2 bg-muted px-4 py-2 text-sm text-muted-foreground">
          <CloudOff aria-hidden className="size-4 shrink-0" />
          Offline: cards wait on the phone.
        </p>
      )}
    </header>
  );
}

export function RefreshButton({ busy, onClick, label }: { busy: boolean; onClick(): void; label: string }) {
  return (
    <Button variant="ghost" size="icon" className="size-11" aria-label={label} disabled={busy} onClick={onClick}>
      <RefreshCw aria-hidden className={cn("size-5", busy && "motion-safe:animate-spin")} />
    </Button>
  );
}

/** Text of an empty list or of an error. */
export function Note({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <p role={error ? "alert" : undefined} className={cn("px-4 py-8 text-center text-sm", error ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </p>
  );
}

export { isSubmitKey } from "@/features/threads/thread-parts";

/** The list of an answer, null when the answer has none (a desktop of an other version). */
export const listOf = <T,>(value: T[] | undefined): T[] | null => (Array.isArray(value) ? value : null);

/** Sends action with body (JSON text) on mount, when body changes, on refresh() and on load(). body null: no
 * request. data: the last answer (kept while a new body loads, and when the phone is offline). error: the error
 * text; offline shows the banner instead. */
export function useLoad<T>(action: MobileAction, body: string | null) {
  const [state, setState] = useState<{ body: string; data: T | null; error: string | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (body === null) return;
    const call = ++latest.current;
    const result = await request<T>(action, JSON.parse(body));
    // An older request that answers late does not replace a newer answer.
    if (call !== latest.current) return;
    setState((previous) => ({
      body,
      data: result.ok ? result.data : previous?.body === body ? previous.data : null,
      error: result.ok || result.offline ? null : result.error,
    }));
  }, [action, body]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = () => {
    setRefreshing(true);
    void load().finally(() => setRefreshing(false));
  };

  const busy = body !== null && (refreshing || state?.body !== body);
  return { data: state?.data ?? null, error: state?.body === body ? state.error : null, busy, load, refresh };
}

/** The value, 300 ms after its last change. */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** A dialog shown as a sheet at the bottom of the screen. Use it inside a Dialog. */
export function Sheet({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <DialogContent
      showCloseButton={false}
      className="top-auto right-0 bottom-0 left-0 mx-auto max-h-[85dvh] max-w-2xl translate-x-0 translate-y-0 gap-4 overflow-y-auto rounded-b-none rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-2xl"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-2">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-1 truncate">{description}</DialogDescription>
        </div>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" className="size-11" aria-label="Close">
            <X aria-hidden className="size-5" />
          </Button>
        </DialogClose>
      </div>
      {children}
    </DialogContent>
  );
}

export const targetKey = (target: AgentTarget): string => `${target.hostId}\n${target.paneId}`;

/** One agent: color dot, name, status, kind, host and place, queued count. */
export function AgentRow({ agent, onClick }: { agent: MobileAgent; onClick(): void }) {
  return (
    <button type="button" className="flex min-h-14 w-full items-start gap-3 px-4 py-3 text-left active:bg-accent" onClick={onClick}>
      <span
        aria-hidden
        className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", agent.color === null ? "bg-muted-foreground/40" : SWATCH_CLASS[agent.color])}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate font-medium">{agent.name}</span>
          <StatusChip state={agent.status === "unknown" ? "idle" : agent.status} />
        </span>
        <span className="truncate text-sm text-muted-foreground">
          {agent.kind} · {agent.hostLabel} · {agent.place}
        </span>
      </span>
      {agent.queued > 0 && <span className="shrink-0 pt-0.5 text-sm text-muted-foreground">{agent.queued} queued</span>}
    </button>
  );
}

const NO_AGENT = "none";

interface AgentSelectProps {
  agents: MobileAgent[];
  /** The target, undefined for none. */
  value: AgentTarget | undefined;
  onChange(value: AgentTarget | undefined): void;
  /** Text of the choice without an agent. */
  noneLabel: string;
}

/** The optional agent of a new card. Hidden when no agent is cached. */
export function AgentSelect({ agents, value, onChange, noneLabel }: AgentSelectProps) {
  if (agents.length === 0) return null;
  return (
    <Select
      value={value === undefined ? NO_AGENT : targetKey(value)}
      onValueChange={(key) => {
        const agent = agents.find((item) => targetKey(item) === key);
        onChange(agent === undefined ? undefined : { hostId: agent.hostId, paneId: agent.paneId });
      }}
    >
      <SelectTrigger aria-label="Send to an agent" className="h-11 w-full data-[size=default]:h-11">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_AGENT} className="min-h-11">
          {noneLabel}
        </SelectItem>
        {agents.map((agent) => (
          <SelectItem key={targetKey(agent)} value={targetKey(agent)} className="min-h-11">
            Queue on {agent.name} ({agent.hostLabel})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
