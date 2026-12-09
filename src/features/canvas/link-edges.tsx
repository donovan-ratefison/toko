// Links drawn between two cards: a clean arrow between the facing sides, or a red detective string with pins.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  MarkerType,
  Position as Side,
  useInternalNode,
  useReactFlow,
  type Edge,
  type EdgeChange,
  type EdgeProps,
  type EdgeTypes,
  type InternalNode,
} from "@xyflow/react";
import { drawnStacks, isCardShownOnBoard } from "@/app/selectors";
import { edgeEnds, STACK_PREFIX } from "@/domain/stacks";
import { useAppStore } from "@/app/store";
import { replyFlag } from "@/herdr/reply";
import type { Position, Rect } from "@/domain/layout";
import type { BoardLink, LinkColor, LinkStyle } from "@/domain/types";

/** reply: the arrow from a sent card to its reply card, when the reply needs an answer or the agent failed. */
type LinkFlowEdge = Edge<{ link: BoardLink; pending?: boolean; reply?: "needs-input" | "failed" | null }, LinkStyle>;

const DETECTIVE_RED = "#dc2626";
const ARROW_GREY = "var(--muted-foreground)";

/** Link colors: saturated enough to read on light and dark canvases. */
export const LINK_COLORS: Record<LinkColor, string> = {
  red: "#dc2626",
  orange: "#ea580c",
  amber: "#d97706",
  emerald: "#059669",
  teal: "#0d9488",
  blue: "#2563eb",
  violet: "#7c3aed",
  zinc: "#71717a",
};

function colorOf(link: BoardLink): string {
  if (link.color !== null) return LINK_COLORS[link.color];
  return link.style === "detective" ? DETECTIVE_RED : ARROW_GREY;
}

const AI_OK_GREEN = "#4ade80";
const AI_ERROR_RED = "#f87171";

/** Robot answer links: dashed, light green on success, light red on failure (round 10). */
function aiStyleOf(link: BoardLink): { stroke: string; dasharray: string } | null {
  if (link.aiStatus === "ok") return { stroke: AI_OK_GREEN, dasharray: "6 6" };
  if (link.aiStatus === "error") return { stroke: AI_ERROR_RED, dasharray: "6 6" };
  return null;
}

/** The arrow to the reply card of an agent send (as toko-agent--status-looks of toko.el): amber while the agent waits
 * for an answer, dashed red when it could not do the task. A color of the user wins. */
function replyStyleOf(link: BoardLink, reply: "needs-input" | "failed" | null | undefined): { stroke: string; dasharray?: string } | null {
  if (link.color !== null || reply == null) return null;
  return reply === "failed" ? { stroke: LINK_COLORS.red, dasharray: "6 6" } : { stroke: LINK_COLORS.amber };
}

/** Label in the middle of the link, above the cards like its string. Double-click edits it, right-click opens the link menu. */
function LinkLabel({ link, at, zIndex, aiStroke }: { link: BoardLink; at: Position; zIndex: number; aiStroke?: string }) {
  if (link.label === "") return null;
  return (
    <EdgeLabelRenderer>
      <div
        data-testid="link-label"
        className="nodrag nopan pointer-events-auto absolute max-w-48 truncate rounded-md border-2 bg-background px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-sm"
        style={{ transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`, zIndex, borderColor: aiStroke ?? colorOf(link) }}
        onDoubleClick={(event) => {
          event.stopPropagation();
          useAppStore.getState().setEditingLinkLabel(link.id);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          window.dispatchEvent(new CustomEvent("toko:open-link-menu", { detail: { linkId: link.id, x: event.clientX, y: event.clientY } }));
        }}
      >
        {link.label}
      </div>
    </EdgeLabelRenderer>
  );
}
/**
 * The visible detective string draws above every card (React Flow raises a selected card to about 2000).
 * Only the drawing: the clickable path of the edge stays under the cards, so a click on a card under a string selects the card.
 */
const DETECTIVE_Z = 3000;
/** Pins sit a little below the top edge of the card. */
const PIN_INSET = 10;

function nodeRect(node: InternalNode | undefined): Rect | null {
  if (node === undefined) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, w: node.measured.width ?? 0, h: node.measured.height ?? 0 };
}

/** Middle of the facing sides: left and right when the cards are further apart in x than in y. */
function facingSides(a: Rect, b: Rect) {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    const right = dx >= 0;
    return {
      sourceX: right ? a.x + a.w : a.x,
      sourceY: a.y + a.h / 2,
      sourcePosition: right ? Side.Right : Side.Left,
      targetX: right ? b.x : b.x + b.w,
      targetY: b.y + b.h / 2,
      targetPosition: right ? Side.Left : Side.Right,
    };
  }
  const down = dy >= 0;
  return {
    sourceX: a.x + a.w / 2,
    sourceY: down ? a.y + a.h : a.y,
    sourcePosition: down ? Side.Bottom : Side.Top,
    targetX: b.x + b.w / 2,
    targetY: down ? b.y : b.y + b.h,
    targetPosition: down ? Side.Top : Side.Bottom,
  };
}

type LinkEnd = "from" | "to";

/** The placement id under the pointer, as the link handle drop (onConnectEnd), then its card. */
function cardIdAt(clientX: number, clientY: number): string | undefined {
  const placementId = document
    .elementsFromPoint(clientX, clientY)
    .map((element) => element.closest(".react-flow__node-card")?.getAttribute("data-id"))
    .find((id) => id !== undefined && id !== null);
  return useAppStore.getState().placements.find((placement) => placement.id === placementId)?.cardId;
}

/**
 * A selected link shows a dot at each drawn end. A drag from a dot to another card moves this end of the link.
 * A drop outside a card or Escape during the drag changes nothing. The dots sit above the cards, as the detective string.
 */
function LinkEnds({ linkId, from, to, selected }: { linkId: string; from: Position; to: Position; selected: boolean }) {
  const { screenToFlowPosition } = useReactFlow();
  const [drag, setDrag] = useState<{ end: LinkEnd; at: Position } | null>(null);
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Before the board shortcuts: Escape only stops the drag.
      event.preventDefault();
      event.stopImmediatePropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dragging]);
  if (!selected && drag === null) return null;
  const handle = (end: LinkEnd, at: Position) => (
    <div
      key={end}
      data-testid={`link-end-${end}`}
      title="Drag to another card to move this end"
      className="nodrag nopan pointer-events-auto absolute size-3 cursor-crosshair rounded-full border-2 border-background bg-muted-foreground"
      style={{ transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`, zIndex: DETECTIVE_Z + 1 }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ end, at });
      }}
      onPointerMove={(event) => {
        if (drag !== null) setDrag({ end: drag.end, at: screenToFlowPosition({ x: event.clientX, y: event.clientY }) });
      }}
      onPointerUp={(event) => {
        if (drag === null) return;
        setDrag(null);
        const cardId = cardIdAt(event.clientX, event.clientY);
        if (cardId !== undefined) void useAppStore.getState().moveLinkEnd(linkId, drag.end, cardId);
      }}
      onPointerCancel={() => setDrag(null)}
    />
  );
  const fixed = drag?.end === "from" ? to : from;
  return (
    <EdgeLabelRenderer>
      {handle("from", from)}
      {handle("to", to)}
      {drag !== null && (
        <svg
          data-testid="link-end-drag"
          aria-hidden
          width={1}
          height={1}
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          style={{ zIndex: DETECTIVE_Z + 1 }}
        >
          <line x1={fixed.x} y1={fixed.y} x2={drag.at.x} y2={drag.at.y} stroke="var(--muted-foreground)" strokeWidth={1.5} />
        </svg>
      )}
    </EdgeLabelRenderer>
  );
}

function ArrowEdge({ id, source, target, markerEnd, selected, data }: EdgeProps<LinkFlowEdge>) {
  const a = nodeRect(useInternalNode(source));
  const b = nodeRect(useInternalNode(target));
  if (a === null || b === null || data === undefined) return null;
  const sides = facingSides(a, b);
  const [path, labelX, labelY] = getBezierPath(sides);
  // While the answer streams, the pending yellow wins over the green of a created link.
  const ai = data.pending ? { stroke: "#eab308", dasharray: "6 6" } : (aiStyleOf(data.link) ?? replyStyleOf(data.link, data.reply));
  return (
    <g data-testid="link-edge" data-style="arrow" data-color={data.link.color ?? "default"}>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: ai?.stroke ?? colorOf(data.link),
          strokeDasharray: ai?.dasharray,
          strokeWidth: selected ? 2.5 : 1.5,
        }}
      />
      <LinkLabel link={data.link} at={{ x: labelX, y: labelY }} zIndex={0} aiStroke={ai?.stroke} />
      <LinkEnds
        linkId={data.link.id}
        from={{ x: sides.sourceX, y: sides.sourceY }}
        to={{ x: sides.targetX, y: sides.targetY }}
        selected={selected ?? false}
      />
    </g>
  );
}

function Pin({ at, color }: { at: Position; color: string }) {
  return (
    <g className="pointer-events-none">
      <circle cx={at.x} cy={at.y} r={6} fill={color} stroke="rgba(0, 0, 0, 0.35)" strokeWidth={1.5} />
      <circle cx={at.x - 2} cy={at.y - 2} r={1.8} fill="rgba(255, 255, 255, 0.6)" />
    </g>
  );
}

function DetectiveEdge({ id, source, target, selected, data }: EdgeProps<LinkFlowEdge>) {
  const a = nodeRect(useInternalNode(source));
  const b = nodeRect(useInternalNode(target));
  if (a === null || b === null || data === undefined) return null;
  const ai = aiStyleOf(data.link);
  const color = ai?.stroke ?? colorOf(data.link);
  const from = { x: a.x + a.w / 2, y: a.y + PIN_INSET };
  const to = { x: b.x + b.w / 2, y: b.y + PIN_INSET };
  // The string sags under its own weight: more for long strings, never more than 120 px.
  const sag = Math.min(120, Math.hypot(to.x - from.x, to.y - from.y) * 0.2);
  const control = { x: (from.x + to.x) / 2, y: Math.max(from.y, to.y) + sag };
  const path = `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}`;
  const dash = ai?.dasharray;
  // Middle of the quadratic curve (t = 0.5): where the label sits.
  const middle = { x: 0.25 * from.x + 0.5 * control.x + 0.25 * to.x, y: 0.25 * from.y + 0.5 * control.y + 0.25 * to.y };
  return (
    <g data-testid="link-edge" data-style="detective" data-color={data.link.color ?? "default"}>
      {/* Under the cards: the clickable path only, the string is drawn in the overlay. */}
      <BaseEdge id={id} path={path} style={{ stroke: "transparent" }} />
      <EdgeLabelRenderer>
        <svg
          data-testid="link-string"
          aria-hidden
          width={1}
          height={1}
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          style={{ zIndex: DETECTIVE_Z }}
        >
          <path d={path} fill="none" stroke={color} strokeWidth={selected ? 3 : 2} strokeLinecap="round" strokeDasharray={dash} />
          <Pin at={from} color={color} />
          <Pin at={to} color={color} />
        </svg>
      </EdgeLabelRenderer>
      <LinkLabel link={data.link} at={middle} zIndex={DETECTIVE_Z} />
      <LinkEnds linkId={data.link.id} from={from} to={to} selected={selected ?? false} />
    </g>
  );
}

export const edgeTypes: EdgeTypes = { arrow: ArrowEdge, detective: DetectiveEdge };

/** One edge per link whose two cards are shown on the board. The edges stay under the cards; detective strings draw their string above.
 * A card hidden in a collapsed stack gives its end to the stack node; the links inside a stack and the doubles go.
 * React Flow selects one link on click (it shows the end dots) and clears the selection on a click on the pane or a card. */
export function useLinkEdges(): { edges: LinkFlowEdge[]; onEdgesChange: (changes: EdgeChange[]) => void } {
  const edges = useBoardLinkEdges();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    for (const change of changes) {
      if (change.type !== "select") continue;
      setSelectedId((current) => (change.selected ? change.id : current === change.id ? null : current));
    }
  }, []);
  const shown = useMemo(() => edges.map((edge) => (edge.id === selectedId ? { ...edge, selected: true } : edge)), [edges, selectedId]);
  return { edges: shown, onEdgesChange };
}

function useBoardLinkEdges(): LinkFlowEdge[] {
  const links = useAppStore((state) => state.boardLinks);
  const placements = useAppStore((state) => state.placements);
  const cards = useAppStore((state) => state.cards);
  const settings = useAppStore((state) => state.settings);
  const board = useAppStore((state) => state.board);
  // The answer card of the run in progress: its incoming edges stream, dashed and animated.
  const robotRuns = useAppStore((state) => state.robotRuns);
  const cardStacks = useAppStore((state) => state.cardStacks);
  const cardSends = useAppStore((state) => state.cardSends);
  const sendsByCard = useAppStore((state) => state.cardSendsByPane);
  return useMemo(() => {
    const shown = placements.filter((placement) => isCardShownOnBoard({ cards, settings, board }, placement.cardId));
    const placementOf = new Map(shown.map((placement) => [placement.cardId, placement.id]));
    const hiddenToStack = new Map<string, string>();
    for (const view of drawnStacks({ cardStacks, boardLinks: links, placements, cards, settings, board })) {
      for (const id of view.hiddenIds) hiddenToStack.set(id, `${STACK_PREFIX}${view.stack.id}`);
    }
    const pairs = new Set<string>();
    const nodeOf = (end: string) => (end.startsWith(STACK_PREFIX) ? end : placementOf.get(end));
    return links.flatMap((link): LinkFlowEdge[] => {
      if (!placementOf.has(link.fromCardId) || !placementOf.has(link.toCardId)) return [];
      const ends = edgeEnds(link, hiddenToStack);
      if (ends === null) return [];
      const source = nodeOf(ends.from);
      const target = nodeOf(ends.to);
      if (source === undefined || target === undefined) return [];
      const pair = `${link.style}|${source}|${target}`;
      if (pairs.has(pair)) return [];
      pairs.add(pair);
      const arrow = link.style === "arrow";
      const isAnswerPending =
        link.aiStatus === "ok" &&
        robotRuns.some((run) => run.status === "running" && run.resultCardId === link.toCardId);
      // AI answer links stay dashed after the run: light green on success, light red on error.
      const aiStroke =
        link.aiStatus === "ok" ? "#4ade80" : link.aiStatus === "error" ? "#f87171" : undefined;
      const aiStyle = aiStroke === undefined ? undefined : { stroke: aiStroke, strokeDasharray: "6 6" };
      const send = arrow ? sendsByCard[link.fromCardId]?.find((item) => item.replyCardId === link.toCardId) : undefined;
      const reply = send === undefined ? null : replyFlag(send, links, cardSends);
      return [
        {
          id: link.id,
          source,
          target,
          type: link.style,
          data: { link, pending: isAnswerPending, reply },
          animated: isAnswerPending,
          style: isAnswerPending
            ? { stroke: "#eab308", strokeDasharray: "6 6" }
            : aiStyle,
          markerEnd: arrow
            ? {
                type: MarkerType.ArrowClosed,
                width: 16,
                height: 16,
                color: isAnswerPending ? "#eab308" : (aiStroke ?? replyStyleOf(link, reply)?.stroke ?? colorOf(link)),
              }
            : undefined,
        },
      ];
    });
  }, [links, placements, cards, settings, board, robotRuns, cardStacks, cardSends, sendsByCard]);
}
