// Builds the React Flow nodes from the store data (design 8.2, feedback-1 6.1, 6.8, 6.9).
import { useEffect, useState } from "react";
import { useNodesState, type Node, type OnNodesChange } from "@xyflow/react";
import { isCardShownOnBoard, drawnStacks, frameMembers, heightsOf, renderedPosition, stackLayout, tagsOfCard, widthsOf, cardWidthOf } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import {
  FRAME_HEADER,
  FRAME_MIN_WIDTH,
  frameMinHeight,
  frameSlots,
  type Position,
} from "@/domain/layout";
import { STACK_PREFIX } from "@/domain/stacks";
import type { BoardImage, Card, Frame, Label, Placement, SurfaceColor, Tag } from "@/domain/types";
import { stackNodeData, type StackNodeData } from "./stack-data";
import type { LiveRect } from "./live-rects";
import type { HighlightMatch } from "./use-board-highlight";

export const FRAME_PREFIX = "frame:";
export const LABEL_PREFIX = "label:";
export const IMAGE_PREFIX = "image:";
export { STACK_PREFIX };

export type CardNodeData = {
  card: Card;
  tags: Tag[];
  commentCount: number;
  /** Live boards that show this same note. */
  boardCount: number;
  /** Number of attached images: the node reads the images only when it shows them. */
  imageCount: number;
  order: number | null;
  /** Face and title of the robot that produced the card, or null (change robot-dock). */
  robotBadge: { face: string; title: string } | null;
  /** True while a board scoped bot run writes this card: striped animated border (change bot-plan). */
  runPending: boolean;
  /** Full content and comments on the canvas (UI feedback). */
  expanded: boolean;
  /** Width of the node: CARD_WIDTH, or the expanded tier. */
  width: number;
  /** Board highlight state of this card (change board-highlight). */
  highlight: "match" | "dim" | null;
  /** Ring color of the active highlight. Null: the theme primary. */
  highlightColor: SurfaceColor | null;
};

type FrameNodeData = {
  frame: Frame;
  /** Visible member cards in grid order. */
  cards: Card[];
  /** Live width while resizing, else the clamped frame width. */
  width: number;
  /** Measured heights of the visible members, in grid order. */
  heights: number[];
  /** Layout widths of the visible members, in grid order (UI feedback: expanded cards). */
  widths: number[];
};

type LabelNodeData = {
  label: Label;
  /** Live width while resizing, else the stored width. */
  width: number;
  height: number;
};

type ImageNodeData = {
  image: BoardImage;
  /** Live width while resizing, else the stored width. */
  width: number;
  height: number;
};

export type CardFlowNode = Node<CardNodeData, "card">;
export type FrameFlowNode = Node<FrameNodeData, "frame">;
export type LabelFlowNode = Node<LabelNodeData, "label">;
export type ImageFlowNode = Node<ImageNodeData, "image">;
export type StackFlowNode = Node<StackNodeData, "stack">;
export type BoardFlowNode = FrameFlowNode | CardFlowNode | LabelFlowNode | ImageFlowNode | StackFlowNode;

/** Extra canvas state that shapes the nodes (design 6.1, 6.9). */
interface FlowExtras {
  /** Placement ids of the cards being dragged: they jump above the others. */
  draggedIds: ReadonlySet<string>;
  /** Frame rects of the resizer while a frame is resized. */
  liveRects: ReadonlyMap<string, LiveRect>;
}

const NO_EXTRAS: FlowExtras = { draggedIds: new Set(), liveRects: new Map() };

/** Face and title of the robot behind a card: an outgoing derived_by_recipe link to a robot card. */
function robotBadgeOf(state: AppState, cardId: string): { face: string; title: string } | null {
  const links = state.cardLinks[cardId];
  if (links === undefined) return null;
  for (const link of links) {
    if (link.relation !== "derived_by_recipe" || link.fromCardId !== cardId) continue;
    const item = state.robots.find((robot) => robot.robot.cardId === link.toCardId);
    if (item !== undefined) return { face: item.robot.face, title: item.title };
  }
  return null;
}

/** True while a board scoped bot run writes this answer card (change bot-plan): the canvas
 * shows a striped border instead of one board link per input card. */
export function runPendingOf(state: AppState, cardId: string): boolean {
  return state.robotRuns.some((run) => {
    if (run.status !== "running" || run.resultCardId !== cardId) return false;
    const item = state.robots.find((robot) => robot.robot.cardId === run.robotCardId);
    // A library run without input cards has no source to link: it takes the striped border too.
    return item?.robot.inputPolicy === "board" || (item?.robot.inputPolicy === "library" && run.inputCardIds.length === 0);
  });
}

/** Frames are top level nodes: their id carries the frame prefix. */
export function frameIdOf(nodeId: string): string {
  return nodeId.startsWith(FRAME_PREFIX) ? nodeId.slice(FRAME_PREFIX.length) : nodeId;
}

/** Labels are top level nodes: their id carries the label prefix. */
export function labelIdOf(nodeId: string): string {
  return nodeId.startsWith(LABEL_PREFIX) ? nodeId.slice(LABEL_PREFIX.length) : nodeId;
}

/** Board images are top level nodes: their id carries the image prefix. */
export function imageIdOf(nodeId: string): string {
  return nodeId.startsWith(IMAGE_PREFIX) ? nodeId.slice(IMAGE_PREFIX.length) : nodeId;
}

/** Dragged cards on top, then selected cards, then the rest (design 6.1). */
function cardZIndex(placementId: string, selectedIds: Set<string>, extras: FlowExtras): number {
  if (extras.draggedIds.has(placementId)) return 1002;
  if (selectedIds.has(placementId)) return 1001;
  return 1;
}

function frameNodeFor(frame: Frame, cards: Card[], extras: FlowExtras, heights: number[], widths: number[]): FrameFlowNode {
  // While resizing, the resizer rect wins: a rebuild must not move or shrink the frame back.
  const live = extras.liveRects.get(frame.id);
  const width = live?.w ?? Math.max(frame.w, FRAME_MIN_WIDTH);
  const height = frame.collapsed
    ? FRAME_HEADER
    : Math.max(live?.h ?? frame.h, frameMinHeight(cards.length, width, heights, widths));
  return {
    id: `${FRAME_PREFIX}${frame.id}`,
    type: "frame",
    position: live === undefined ? { x: frame.x, y: frame.y } : { x: live.x, y: live.y },
    style: { width, height },
    data: { frame, cards, width, heights, widths },
    zIndex: 0,
    dragHandle: ".toko-frame-handle",
  };
}

function labelNodeFor(label: Label, selectedIds: Set<string>, extras: FlowExtras): LabelFlowNode {
  // While resizing, the resizer rect wins: a rebuild must not shrink the label back.
  const live = extras.liveRects.get(label.id);
  return {
    id: `${LABEL_PREFIX}${label.id}`,
    type: "label",
    position: live === undefined ? { x: label.x, y: label.y } : { x: live.x, y: live.y },
    style: { width: live?.w ?? label.w, height: live?.h ?? label.h },
    data: { label, width: live?.w ?? label.w, height: live?.h ?? label.h },
    selected: selectedIds.has(label.id),
    // A pinned label stays where it is: React Flow ignores its own drag handling.
    draggable: !label.pinned,
    zIndex: 0,
  };
}

function imageNodeFor(image: BoardImage, extras: FlowExtras): ImageFlowNode {
  // While resizing, the resizer rect wins: a rebuild must not shrink the image back.
  const live = extras.liveRects.get(image.id);
  return {
    id: `${IMAGE_PREFIX}${image.id}`,
    type: "image",
    position: live === undefined ? { x: image.x, y: image.y } : { x: live.x, y: live.y },
    style: { width: live?.w ?? image.w, height: live?.h ?? image.h },
    data: { image, width: live?.w ?? image.w, height: live?.h ?? image.h },
    // A pinned image stays where it is: React Flow ignores its own drag handling.
    draggable: !image.pinned,
    // The image is the background of the board: under the frames, labels and cards.
    zIndex: -1,
  };
}

function cardNodeFor(
  placement: Placement,
  state: AppState,
  selectedIds: Set<string>,
  extras: FlowExtras,
  visibleByFrame: Map<string, Placement[]>,
  gridPositionsById: Map<string, Position>,
  highlight: HighlightMatch,
): CardFlowNode | null {
  // Archived cards stay out of the canvas until "Show archived cards" is on (design 6.8).
  if (!isCardShownOnBoard(state, placement.cardId)) return null;
  const card = state.cards[placement.cardId];
  const robotBadge = robotBadgeOf(state, placement.cardId);
  const frame = placement.frameId === null ? undefined : state.frames.find((item) => item.id === placement.frameId);
  const siblings = frame === undefined ? [] : (visibleByFrame.get(frame.id) ?? []);
  // One rule for member positions: the grid slot. The live width of a resize overrides it.
  const position = gridPositionsById.get(placement.id) ?? renderedPosition(state, placement);
  return {
    id: placement.id,
    type: "card",
    parentId: frame === undefined ? undefined : `${FRAME_PREFIX}${frame.id}`,
    position,
    hidden: frame?.collapsed === true,
    selected: selectedIds.has(placement.id),
    zIndex: cardZIndex(placement.id, selectedIds, extras),
    data: {
      card,
      tags: tagsOfCard(state, card.id),
      commentCount: state.commentCounts[card.id] ?? 0,
      boardCount: state.cardBoardIds[card.id]?.length ?? 1,
      imageCount: state.cardImageIds[card.id]?.length ?? 0,
      order: frame === undefined ? null : siblings.findIndex((item) => item.id === placement.id) + 1,
      robotBadge,
      runPending: runPendingOf(state, placement.cardId),
      expanded: state.settings.expandedCards[card.id] ?? false,
      width: cardWidthOf(state, card.id),
      highlight: highlightOf(highlight, placement.cardId),
      highlightColor: highlight.active ? highlight.color : null,
    },
  };
}

/** The lens state of one card: matched, dimmed, or untouched (no highlight, or zero matches). */
function highlightOf(highlight: HighlightMatch, cardId: string): "match" | "dim" | null {
  if (!highlight.active) return null;
  if (highlight.matchedCardIds.has(cardId)) return "match";
  return highlight.dim ? "dim" : null;
}

/** Image nodes first (the background of the board), then frames (React Flow needs parents
 * before children), then labels, then card nodes. */
export function buildFlowNodes(state: AppState, extras: FlowExtras = NO_EXTRAS, highlight: HighlightMatch = INACTIVE_HIGHLIGHT): BoardFlowNode[] {
  const selected = new Set(state.selectedPlacementIds);
  const selectedLabels = new Set(state.selectedLabelIds);
  const flowNodes: BoardFlowNode[] = [];
  for (const image of state.boardImages) {
    flowNodes.push(imageNodeFor(image, extras));
  }
  const visibleByFrame = new Map<string, Placement[]>();
  const gridPositionsById = new Map<string, Position>();
  for (const frame of state.frames) {
    const members = frameMembers(state, frame.id, true);
    visibleByFrame.set(frame.id, members);
    const cards = members
      .map((placement) => state.cards[placement.cardId])
      .filter((card) => card !== undefined);
    const heights = heightsOf(state, members);
    const widths = widthsOf(state, members);
    flowNodes.push(frameNodeFor(frame, cards, extras, heights, widths));
    // Only a live width overrides renderedPosition: the store rule stays the single source.
    const liveWidth = extras.liveRects.get(frame.id)?.w;
    if (liveWidth === undefined) continue;
    const slots = frameSlots(members.length, liveWidth, heights, widths);
    members.forEach((placement, index) => {
      const slot = slots[index];
      if (slot !== undefined) gridPositionsById.set(placement.id, slot);
    });
  }
  // Labels sit above the frame backgrounds and below the cards: they annotate the board.
  for (const label of state.labels) {
    flowNodes.push(labelNodeFor(label, selectedLabels, extras));
  }
  // Collapsed stacks (change card-stacks): the members hide like the cards of a collapsed frame, except the
  // shown card. In show last the shown card draws at the right of the stack; nothing is stored.
  const stacks = drawnStacks(state).map((view) => ({ view, layout: stackLayout(state, view) }));
  const hiddenCardIds = new Set(stacks.flatMap(({ view }) => view.hiddenIds));
  const parentOf = (frameId: string | null) => (frameId === null ? undefined : `${FRAME_PREFIX}${frameId}`);
  const collapsedFrame = (frameId: string | null) => state.frames.some((frame) => frame.id === frameId && frame.collapsed);
  const shownAt = new Map<string, { position: Position; frameId: string | null }>();
  for (const { view, layout } of stacks) {
    if (view.shownId !== null && layout.shown !== null) shownAt.set(view.shownId, { position: layout.shown, frameId: layout.frameId });
  }
  for (const placement of state.placements) {
    const node = cardNodeFor(placement, state, selected, extras, visibleByFrame, gridPositionsById, highlight);
    if (node === null) continue;
    const shown = shownAt.get(placement.cardId);
    if (shown !== undefined) flowNodes.push({ ...node, position: shown.position, parentId: parentOf(shown.frameId), hidden: collapsedFrame(shown.frameId) });
    else flowNodes.push(hiddenCardIds.has(placement.cardId) ? { ...node, hidden: true } : node);
  }
  for (const { view, layout } of stacks) {
    const data = stackNodeData(state, view);
    flowNodes.push({
      id: `${STACK_PREFIX}${view.stack.id}`,
      type: "stack",
      position: layout.stack,
      parentId: parentOf(layout.frameId),
      hidden: collapsedFrame(layout.frameId),
      zIndex: 1,
      ariaLabel: `Stack: ${data.title}, ${data.count} cards. Enter: the list of cards.`,
      data,
    });
  }
  return flowNodes;
}

const INACTIVE_HIGHLIGHT: HighlightMatch = { active: false, dim: false, count: 0, matchedCardIds: new Set(), color: null, epoch: 0 };

function sameIds(a: { id: string }[], b: { id: string }[]): boolean {
  return a.length === b.length && a.every((item, index) => item.id === b[index].id);
}

/** Same tags with the same look: a rename, a color, an order or a style change renders the card again. */
function sameTags(a: Tag[], b: Tag[]): boolean {
  return (
    a.length === b.length &&
    a.every((tag, index) => {
      const other = b[index];
      return (
        tag.id === other.id &&
        tag.name === other.name &&
        tag.color === other.color &&
        tag.position === other.position &&
        JSON.stringify(tag.style) === JSON.stringify(other.style)
      );
    })
  );
}

function sameNumbers(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameNode(a: BoardFlowNode, b: BoardFlowNode): boolean {
  if (a.type !== b.type || a.parentId !== b.parentId || a.hidden !== b.hidden || a.selected !== b.selected) return false;
  if (a.zIndex !== b.zIndex) return false;
  if (a.position.x !== b.position.x || a.position.y !== b.position.y) return false;
  if (a.type === "frame" && b.type === "frame") {
    return (
      a.data.frame === b.data.frame &&
      sameIds(a.data.cards, b.data.cards) &&
      a.data.width === b.data.width &&
      sameNumbers(a.data.heights, b.data.heights) &&
      sameNumbers(a.data.widths, b.data.widths) &&
      a.style?.width === b.style?.width &&
      a.style?.height === b.style?.height
    );
  }
  if (a.type === "card" && b.type === "card") {
    const x = a.data;
    const y = b.data;
    return x.card === y.card && x.commentCount === y.commentCount && x.boardCount === y.boardCount && x.order === y.order && x.runPending === y.runPending && x.expanded === y.expanded && x.width === y.width && x.highlight === y.highlight && x.highlightColor === y.highlightColor && sameTags(x.tags, y.tags) && x.imageCount === y.imageCount;
  }
  if (a.type === "label" && b.type === "label") {
    return a.data.label === b.data.label && a.data.width === b.data.width && a.data.height === b.data.height && a.style?.width === b.style?.width && a.style?.height === b.style?.height;
  }
  if (a.type === "stack" && b.type === "stack") {
    const x = a.data;
    const y = b.data;
    return x.title === y.title && x.count === y.count && x.lastAt === y.lastAt && x.show === y.show && JSON.stringify(x.agents) === JSON.stringify(y.agents);
  }
  if (a.type === "image" && b.type === "image") {
    return a.data.image === b.data.image && a.data.width === b.data.width && a.data.height === b.data.height && a.style?.width === b.style?.width && a.style?.height === b.style?.height;
  }
  return false;
}

/** Keeps the previous node object when nothing changed: the memoized card node does not render again. */
export function reuseUnchanged(previous: BoardFlowNode[], next: BoardFlowNode[]): BoardFlowNode[] {
  const byId = new Map(previous.map((node) => [node.id, node]));
  return next.map((node) => {
    const old = byId.get(node.id);
    if (old === undefined) return node;
    // Frame selection lives only in React Flow (it shows the resizer): a store change must not clear it.
    // The same holds for board images: their selection lives only in React Flow too.
    // Stacks too: their selection lives only in React Flow (change card-stacks).
    const keepsSelection = (node.type === "frame" || node.type === "image" || node.type === "stack") && old.selected === true;
    const next = keepsSelection ? ({ ...node, selected: true } as BoardFlowNode) : node;
    if (sameNode(old, next)) return old;
    // A new node object without measured is "not initialized" for React Flow: hidden and not draggable.
    return old.measured === undefined ? next : ({ ...next, measured: old.measured } as BoardFlowNode);
  });
}

/** One local React Flow node per frame and placement, resynced from the store.
 * highlight shapes the card data when a board highlight is active (change board-highlight). */
export function useFlowNodes(
  extras: FlowExtras = NO_EXTRAS,
  highlight: HighlightMatch = INACTIVE_HIGHLIGHT,
): { nodes: BoardFlowNode[]; onNodesChange: OnNodesChange<BoardFlowNode> } {
  const placements = useAppStore((state) => state.placements);
  const frames = useAppStore((state) => state.frames);
  const labels = useAppStore((state) => state.labels);
  const boardImages = useAppStore((state) => state.boardImages);
  const cards = useAppStore((state) => state.cards);
  const commentCounts = useAppStore((state) => state.commentCounts);
  const selectedIds = useAppStore((state) => state.selectedPlacementIds);
  const selectedLabelIds = useAppStore((state) => state.selectedLabelIds);
  const cardTags = useAppStore((state) => state.cardTags);
  const tags = useAppStore((state) => state.tags);
  const settings = useAppStore((state) => state.settings);
  const cardBoardIds = useAppStore((state) => state.cardBoardIds);
  const cardImageIds = useAppStore((state) => state.cardImageIds);
  const cardHeights = useAppStore((state) => state.cardHeights);
  const robots = useAppStore((state) => state.robots);
  const cardLinks = useAppStore((state) => state.cardLinks);
  const robotRuns = useAppStore((state) => state.robotRuns);
  const boardLinks = useAppStore((state) => state.boardLinks);
  const cardStacks = useAppStore((state) => state.cardStacks);
  const cardSendsByPane = useAppStore((state) => state.cardSendsByPane);
  // Start with the current nodes, never with an empty list: an empty first render makes
  // React Flow report an empty selection, which clears and restores the store selection in a loop.
  const [initialNodes] = useState(() => buildFlowNodes(useAppStore.getState(), extras));
  const [nodes, setNodes, onNodesChange] = useNodesState<BoardFlowNode>(initialNodes);

  useEffect(() => {
    setNodes((previous) => reuseUnchanged(previous, buildFlowNodes(useAppStore.getState(), extras, highlight)));
  }, [placements, frames, labels, boardImages, cards, commentCounts, cardBoardIds, cardImageIds, cardHeights, selectedIds, selectedLabelIds, cardTags, tags, settings, robots, cardLinks, robotRuns, boardLinks, cardStacks, cardSendsByPane, extras, highlight, setNodes]);

  return { nodes, onNodesChange };
}
