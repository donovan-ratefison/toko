// Stack node (change card-stacks, mockup S2 and S4): a collapsed chain drawn as one stacked card.
// A click opens the list of its cards, a double-click expands it, a right-click opens its menu.
import { memo, useEffect, useRef, useState } from "react";
import { CornerDownRight, Layers, UnfoldHorizontal } from "lucide-react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { drawnStacks } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { timeLabel } from "@/domain/dates";
import { chainRows, type StackShow } from "@/domain/stacks";
import { SWATCH_CLASS } from "@/features/common/surface-colors";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { agentOfCard, titleOf, type StackAgent, type StackNodeData } from "./stack-data";
import type { StackFlowNode } from "./use-flow-nodes";

export const SHOW_LABELS: Record<StackShow, string> = { last: "Last", first: "First", none: "None" };

/** Opens the stack menu at a screen point (keyboard path: Shift+F10 or the menu key on a focused stack). */
export const OPEN_STACK_MENU_EVENT = "toko:open-stack-menu";

export function cardCount(count: number): string {
  return count === 1 ? "1 card" : `${count} cards`;
}

function AgentDot({ agent }: { agent: StackAgent | null }) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", agent?.color == null ? "bg-muted-foreground/50" : SWATCH_CLASS[agent.color])} />;
}

/** Face of the stack: two sheets behind, the root title, the card count, the agents and the time of the last card. */
export function StackFace({ data, selected }: { data: StackNodeData; selected: boolean }) {
  return (
    <div className="relative w-60" title="Double-click to expand">
      <div aria-hidden className="absolute inset-0 translate-x-2 translate-y-2 rounded-lg border border-border bg-card shadow-sm" />
      <div aria-hidden className="absolute inset-0 translate-x-1 translate-y-1 rounded-lg border border-border bg-card shadow-sm" />
      <div className={cn("relative rounded-lg border border-border bg-card p-3 shadow-sm", selected && "ring-2 ring-ring ring-offset-2 ring-offset-canvas")}>
        <div className="flex items-center gap-2">
          <Layers aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <p data-testid="stack-title" className="min-w-0 truncate text-[13px] font-medium">
            {data.title}
          </p>
          <span
            data-testid="stack-count"
            className="ml-auto inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded border border-border bg-background px-1 text-[11px] font-medium tabular-nums text-muted-foreground"
          >
            {cardCount(data.count)}
          </span>
        </div>
        <div className="mt-2 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
          {data.agents.map((agent, index) => (
            <span key={agent.name} className={cn("flex min-w-0 items-center gap-1.5", index > 0 && "ml-1")}>
              <AgentDot agent={agent} />
              <span className="truncate">{agent.name}</span>
            </span>
          ))}
          {data.lastAt !== "" && <span className="ml-auto shrink-0 tabular-nums">{timeLabel(data.lastAt, new Date())}</span>}
        </div>
      </div>
    </div>
  );
}

/** The cards of the stack in chain order (mockup S4). A row opens its card in a floating editor; the stack stays collapsed. */
export function StackList({ stackId }: { stackId: string }) {
  // Mounted only while the popover is open: the whole state keeps the rows current.
  const state = useAppStore();
  const view = drawnStacks(state).find((item) => item.stack.id === stackId);
  if (view === undefined) return null;
  const rows = chainRows(view.memberIds, state.boardLinks, state.cards);
  const now = new Date();
  return (
    <div data-testid="stack-list">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Layers aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-xs font-medium">{titleOf(state, view.rootId)}</p>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{cardCount(view.memberIds.length)}</span>
      </div>
      <ol className="flex max-h-80 flex-col overflow-y-auto p-1" aria-label="Cards of the stack">
        {rows.map((row) => {
          const agent = agentOfCard(state, row.cardId);
          const shown = row.cardId === view.shownId;
          return (
            <li key={row.cardId}>
              <button
                type="button"
                data-testid="stack-row"
                data-card-id={row.cardId}
                className={cn(
                  "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-xs outline-none hover:bg-accent focus-visible:bg-accent",
                  row.depth === 1 && "pl-7",
                )}
                onClick={() => state.openFloating(row.cardId)}
              >
                <span className="flex w-4 shrink-0 justify-end tabular-nums text-muted-foreground">
                  {row.number === null ? <CornerDownRight aria-label="Branch" className="size-3" /> : row.number}
                </span>
                <span className="flex w-[52px] shrink-0 items-center gap-1.5 text-muted-foreground">
                  <AgentDot agent={agent} />
                  <span className="truncate">{agent?.name ?? "You"}</span>
                </span>
                <span className={cn("min-w-0 flex-1 truncate", shown && "font-medium")}>{titleOf(state, row.cardId)}</span>
                {shown && (
                  <span className="inline-flex h-[18px] shrink-0 items-center rounded bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">Shown</span>
                )}
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{timeLabel(state.cards[row.cardId]?.createdAt ?? "", now)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-2 border-t border-border px-2 py-2">
        <Button variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs" data-testid="stack-expand" onClick={() => void state.expandStack(stackId)}>
          <UnfoldHorizontal aria-hidden className="size-3" />
          Expand
        </Button>
        <Select value={view.stack.show} onValueChange={(value) => void state.setStackShow(stackId, value as StackShow)}>
          <SelectTrigger size="sm" className="ml-auto h-7 px-2.5 text-xs" aria-label="Shown card" data-testid="stack-show">
            Show:
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SHOW_LABELS) as StackShow[]).map((show) => (
              <SelectItem key={show} value={show}>
                {SHOW_LABELS[show]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/** The ring of mockup S8 for a few seconds after a hidden card of the stack opens. Fixed with reduced motion. */
function usePulse(stackId: string): boolean {
  const nonce = useAppStore((state) => (state.stackPulse?.stackId === stackId ? state.stackPulse.nonce : null));
  const [ended, setEnded] = useState<number | null>(null);
  useEffect(() => {
    if (nonce === null) return;
    const timer = setTimeout(() => setEnded(nonce), 4000);
    return () => clearTimeout(timer);
  }, [nonce]);
  return nonce !== null && ended !== nonce;
}

function StackNodeComponent({ data, selected }: NodeProps<StackFlowNode>) {
  const [open, setOpen] = useState(false);
  const pulse = usePulse(data.stackId);
  const ref = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  // A press outside the stack and its list closes the list. Capture phase: React Flow stops some presses (pane,
  // other nodes) before they reach the listener of the popover.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target !== null && (ref.current?.contains(target) || contentRef.current?.contains(target))) return;
      // The Show select of the list opens in a portal outside the list.
      if (target instanceof Element && target.closest('[data-slot="select-content"]') !== null) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);
  // React Flow focuses its node wrapper: the keys of the stack listen there, before the board shortcuts.
  useEffect(() => {
    const wrapper = ref.current?.closest(".react-flow__node");
    if (!(wrapper instanceof HTMLElement)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target !== wrapper) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      } else if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
        event.preventDefault();
        event.stopPropagation();
        const rect = wrapper.getBoundingClientRect();
        window.dispatchEvent(new CustomEvent(OPEN_STACK_MENU_EVENT, { detail: { stackId: data.stackId, x: rect.left, y: rect.bottom + 2 } }));
      }
    };
    wrapper.addEventListener("keydown", onKeyDown);
    return () => wrapper.removeEventListener("keydown", onKeyDown);
  }, [data.stackId]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={ref} data-testid="stack-node" data-stack-id={data.stackId} className="relative" onClick={() => setOpen((value) => !value)}>
          {pulse && <span aria-hidden data-testid="stack-pulse" className="pointer-events-none absolute -inset-2 rounded-xl ring-2 ring-sky-500 motion-safe:animate-pulse" />}
          <StackFace data={data} selected={selected} />
          {/* Edges need a handle; the stack takes no new link. */}
          <Handle type="source" position={Position.Right} isConnectable={false} className="pointer-events-none opacity-0" />
        </div>
      </PopoverAnchor>
      <PopoverContent
        ref={contentRef}
        align="start"
        className="w-[350px] max-w-[calc(100vw-2rem)] p-0"
        aria-label="Cards of the stack"
        // A click on the stack itself toggles the list: the popover must not close it first.
        onInteractOutside={(event) => {
          if (event.target instanceof Node && ref.current?.contains(event.target)) event.preventDefault();
        }}
      >
        <StackList stackId={data.stackId} />
      </PopoverContent>
    </Popover>
  );
}

export const StackNode = memo(StackNodeComponent);
