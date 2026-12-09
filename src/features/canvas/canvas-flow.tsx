// The React Flow canvas: providers, drag state, nodes and fixed options (design 8.2, feedback-1 6).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConnectionMode, ReactFlow, MiniMap, useReactFlow, useStore, type FinalConnectionState, type Node, type NodeChange, type NodeSelectionChange, type NodeTypes } from "@xyflow/react";
import { featureOn } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { RobotDock } from "@/features/dock/RobotDock";
import { BoardLegend } from "./BoardLegend";
import { CardNode } from "./CardNode";
import { CanvasControls } from "./CanvasControls";
import { FrameNode } from "./FrameNode";
import { ImageNode } from "./ImageNode";
import { minimapColorOf } from "./highlight-colors";
import { HighlightPill } from "./HighlightPill";
import { LabelNode } from "./LabelNode";
import { StackNode } from "./StackNode";
import { SelectionToolbar } from "./SelectionToolbar";
import { BoardBackground } from "./board-backgrounds";
import { sameDropTarget, type DropTarget } from "./drop";
import { DropTargetProvider } from "./drop-target";
import { edgeTypes, useLinkEdges } from "./link-edges";
import { LiveRectsProvider, type LiveRect } from "./live-rects";
import { useBoardDrag } from "./use-board-drag";
import type { CanvasMenus } from "./use-canvas-menus";
import { useNodeDoubleClick, usePaneClick } from "./use-canvas-events";
import { useBoardHighlight } from "./use-board-highlight";
import { FRAME_PREFIX, IMAGE_PREFIX, LABEL_PREFIX, STACK_PREFIX, useFlowNodes, type BoardFlowNode, type CardNodeData } from "./use-flow-nodes";
import { zoomLevel } from "./zoom-level";

const nodeTypes: NodeTypes = { card: CardNode, frame: FrameNode, label: LabelNode, image: ImageNode, stack: StackNode };

const FLOW_OPTIONS = {
  onlyRenderVisibleElements: true,
  zoomOnDoubleClick: false,
  minZoom: 0.1,
  maxZoom: 2,
  selectionKeyCode: "Shift" as const,
  multiSelectionKeyCode: "Shift" as const,
  deleteKeyCode: null,
  panOnDrag: true,
  selectNodesOnDrag: false,
  // Every node carries an explicit zIndex (board images -1, frames and labels 0, cards 1+).
  // No selection boost: a selected board image must stay behind the cards (change board-images).
  elevateNodesOnSelect: false,
  // Cards have one link handle: a link may end on it, so edges need no target handle.
  connectionMode: ConnectionMode.Loose,
  proOptions: { hideAttribution: true },
};

/**
 * The store owns the card selection. Card "select" changes come from user actions (click,
 * Shift+click, box, pane click): they update the store, never the local nodes, so React Flow
 * and the store cannot pass the selection back and forth.
 */
function applyCardSelection(changes: NodeSelectionChange[]): void {
  if (changes.length === 0) return;
  const state = useAppStore.getState();
  const next = new Set(state.selectedPlacementIds);
  for (const change of changes) {
    if (change.selected) next.add(change.id);
    else next.delete(change.id);
  }
  const existing = new Set(state.placements.map((placement) => placement.id));
  const ids = [...next].filter((id) => existing.has(id));
  const current = state.selectedPlacementIds;
  const same = ids.length === current.length && ids.every((id) => current.includes(id));
  if (!same) state.select(ids);
}

/** Changes the NodeResizer applies itself: the live rect draws the frame instead (no second source, no flicker). */
function isResizerChange(change: NodeChange<BoardFlowNode>): boolean {
  // A drag always sets "dragging"; the resizer moves the frame (and its children) without it.
  if (change.type === "position") return change.dragging === undefined;
  return change.type === "dimensions" && change.setAttributes !== undefined;
}

/** Card select changes go to the store; label select changes too; frame and image selection
 * (resizer) and other changes stay local. Measured card heights go to the store too. */
function useSelectChanges(onNodesChange: (changes: NodeChange<BoardFlowNode>[]) => void) {
  const { getZoom } = useReactFlow();
  return useCallback(
    (changes: NodeChange<BoardFlowNode>[]) => {
      const cardSelect: NodeSelectionChange[] = [];
      const labelSelect: NodeSelectionChange[] = [];
      const local: NodeChange<BoardFlowNode>[] = [];
      const heights: Record<string, number> = {};
      for (const change of changes) {
        if (isResizerChange(change)) continue;
        if (change.type === "select") {
          if (change.id.startsWith(LABEL_PREFIX)) labelSelect.push(change);
          // Frame and image selection lives only in React Flow: it shows their resizers. Stacks too (change card-stacks).
          else if (change.id.startsWith(FRAME_PREFIX) || change.id.startsWith(IMAGE_PREFIX) || change.id.startsWith(STACK_PREFIX)) local.push(change);
          else cardSelect.push(change);
        } else {
          local.push(change);
        }
        // The grid rows follow the card heights. Zoomed out, a card is a title bar: that height is not kept.
        if (change.type === "dimensions" && change.dimensions !== undefined && !change.id.startsWith(FRAME_PREFIX) && !change.id.startsWith(LABEL_PREFIX) && !change.id.startsWith(IMAGE_PREFIX) && !change.id.startsWith(STACK_PREFIX) && zoomLevel(getZoom()) !== "far") {
          heights[change.id] = Math.round(change.dimensions.height);
        }
      }
      if (local.length > 0) onNodesChange(local);
      applyCardSelection(cardSelect);
      applyLabelSelection(labelSelect);
      if (Object.keys(heights).length > 0) useAppStore.getState().recordCardHeights(heights);
    },
    [onNodesChange, getZoom],
  );
}

/** Label "select" changes update the store selection the same way as the cards. */
function applyLabelSelection(changes: NodeSelectionChange[]): void {
  if (changes.length === 0) return;
  const state = useAppStore.getState();
  const next = new Set(state.selectedLabelIds);
  for (const change of changes) {
    const labelId = change.id.slice(LABEL_PREFIX.length);
    if (change.selected) next.add(labelId);
    else next.delete(labelId);
  }
  state.selectLabels([...next]);
}

/** A drag from the link handle that ends on another card links the two cards. */
function onConnectEnd(event: MouseEvent | TouchEvent, connection: FinalConnectionState): void {
  const point = "changedTouches" in event ? event.changedTouches[0] : event;
  const fromId = connection.fromNode?.id;
  if (point === undefined || fromId === undefined) return;
  const toId = document
    .elementsFromPoint(point.clientX, point.clientY)
    .map((element) => element.closest(".react-flow__node-card")?.getAttribute("data-id"))
    .find((id) => id !== undefined && id !== null);
  const state = useAppStore.getState();
  const cardOf = (placementId: string | undefined) => state.placements.find((placement) => placement.id === placementId)?.cardId;
  const from = cardOf(fromId);
  const to = cardOf(toId ?? undefined);
  if (from !== undefined && to !== undefined && from !== to) void state.linkCards(from, to);
}

/** Writes the current zoom into a CSS variable on the canvas wrapper: the highlight ring
 * keeps a constant on-screen width at every zoom (change board-highlight). Rounded like
 * the zoom percent display, so it re-renders once per zoom percent, not per pixel. */
function HighlightZoomVar() {
  const zoom = useStore((state) => Math.round(state.transform[2] * 100) / 100);
  useEffect(() => {
    document.querySelector<HTMLElement>('[data-testid="canvas"]')?.style.setProperty("--hl-zoom", String(zoom));
  }, [zoom]);
  return null;
}

/** Fits the view on the matched cards, once per highlight set or apply (change board-highlight).
 * The epoch only moves on a deliberate change: live data edits recompute the matches without
 * moving the camera, and zero matches never move it either. */
function useFitHighlightMatches(highlight: ReturnType<typeof useBoardHighlight>): void {
  const { fitView } = useReactFlow();
  const fittedEpoch = useRef(-1);
  useEffect(() => {
    if (!highlight.active || highlight.count === 0 || highlight.epoch === fittedEpoch.current) return;
    fittedEpoch.current = highlight.epoch;
    const state = useAppStore.getState();
    const nodeIds = state.placements
      .filter((placement) => highlight.matchedCardIds.has(placement.cardId))
      .map((placement) => ({ id: placement.id }));
    void fitView({ nodes: nodeIds, duration: 300, maxZoom: 1, padding: 0.2 });
  }, [highlight, fitView]);
}

/** menus comes from the parent: it also renders the menus, so both must share one state. */
export function CanvasFlow({ menus }: { menus: CanvasMenus }) {
  const [liveRects, setLiveRects] = useState<ReadonlyMap<string, LiveRect>>(new Map());
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  // No state update (no re-render) while the frame or the index stays the same.
  const setTarget = useCallback((next: DropTarget | null) => {
    setDropTarget((current) => (sameDropTarget(current, next) ? current : next));
  }, []);
  const setLiveRect = useCallback((frameId: string, rect: LiveRect | null) => {
    setLiveRects((current) => {
      const next = new Map(current);
      if (rect === null) next.delete(frameId);
      else next.set(frameId, rect);
      return next;
    });
  }, []);
  const { draggedIds, dragging, onNodeDragStart, onNodeDrag, onNodeDragStop } = useBoardDrag(liveRects, setTarget);
  const onNodeDoubleClick = useNodeDoubleClick();
  const extras = useMemo(() => ({ draggedIds, liveRects }), [draggedIds, liveRects]);
  const highlight = useBoardHighlight();
  const robotsOn = useAppStore((s) => featureOn(s, "robots"));
  const onPaneClick = usePaneClick();
  const { nodes, onNodesChange } = useFlowNodes(extras, highlight);
  const handleNodesChange = useSelectChanges(onNodesChange);
  const { edges, onEdgesChange } = useLinkEdges();
  useFitHighlightMatches(highlight);
  // Matched cards wear the lens color on the minimap (change board-highlight). Empty string
  // keeps the default fill for every other node.
  const minimapNodeColor = useCallback(
    (node: Node) => (node.type === "card" ? minimapColorOf(node.data as Pick<CardNodeData, "highlight" | "highlightColor">) : ""),
    [],
  );

  // The same elements at each render: React skips them while CanvasFlow renders again at each drag move.
  const overlays = useMemo(
    () => (
      <>
        <CanvasControls />
        <BoardLegend />
        <SelectionToolbar />
        <HighlightZoomVar />
      </>
    ),
    [],
  );

  return (
    <DropTargetProvider target={dropTarget} setTarget={setTarget}>
      <LiveRectsProvider setLiveRect={setLiveRect}>
        <ReactFlow<BoardFlowNode>
          nodes={nodes}
          onNodesChange={handleNodesChange}
          nodeTypes={nodeTypes}
          edges={edges}
          onEdgesChange={onEdgesChange}
          edgeTypes={edgeTypes}
          onConnectEnd={onConnectEnd}
          onEdgeContextMenu={menus.onEdgeContextMenu}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          onNodeDoubleClick={onNodeDoubleClick}
          onNodeContextMenu={menus.onNodeContextMenu}
          onPaneContextMenu={menus.onPaneContextMenu}
          // React Flow sends no pane click after a pan (d3-zoom clickDistance) or a selection box, and only for a click
          // on the pane itself: a card, a frame, an edge or a menu sends none.
          onPaneClick={onPaneClick}
          {...FLOW_OPTIONS}
        >
          <BoardBackground />
          {/* Narrow canvas (sidebar and inspector open at 1024 px): below 45rem the minimap
              (202 px wide, 15 px from the right) has no room beside the dock and the controls. */}
          {/* Hidden while a node is dragged: else it draws every node again on each pointer move. */}
          {!dragging && <MiniMap pannable zoomable nodeColor={minimapNodeColor} className="@max-[45rem]:hidden" />}
          {overlays}
          <HighlightPill match={highlight} />
        </ReactFlow>
        {robotsOn && <RobotDock draggedIds={draggedIds} />}
      </LiveRectsProvider>
    </DropTargetProvider>
  );
}
