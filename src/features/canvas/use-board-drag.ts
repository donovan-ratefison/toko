// Card and frame drag: z order while dragging and the drop target (design 6.1, 6.11, robot-dock 4.2).
import { useCallback, useRef, useState } from "react";
import { useReactFlow, type OnNodeDrag } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import { drawnStacks, renderedPosition, stackLayout } from "@/app/selectors";
import type { AppState, PlacementMove } from "@/app/state";
import { STACK_PREFIX } from "@/domain/stacks";
import { dockHitTest } from "@/features/dock/dock-rects";
import { computeFrameDropTarget, sameDropTarget, type DropTarget } from "./drop";
import type { LiveRect } from "./live-rects";
import { frameIdOf, imageIdOf, labelIdOf, type BoardFlowNode } from "./use-flow-nodes";

function moveFrameNode(state: AppState, node: BoardFlowNode): Promise<void> {
  const frame = state.frames.find((item) => item.id === frameIdOf(node.id));
  if (frame === undefined) return Promise.resolve();
  if (frame.x === node.position.x && frame.y === node.position.y) return Promise.resolve();
  return state.moveFrame(frame.id, node.position);
}

function moveLabelNode(state: AppState, node: BoardFlowNode): Promise<void> {
  const labelId = labelIdOf(node.id);
  const label = state.labels.find((item) => item.id === labelId);
  if (label === undefined) return Promise.resolve();
  if (label.x === node.position.x && label.y === node.position.y) return Promise.resolve();
  return state.moveLabel(labelId, node.position);
}

function moveImageNode(state: AppState, node: BoardFlowNode): Promise<void> {
  const imageId = imageIdOf(node.id);
  const image = state.boardImages.find((item) => item.id === imageId);
  if (image === undefined) return Promise.resolve();
  if (image.x === node.position.x && image.y === node.position.y) return Promise.resolve();
  return state.moveBoardImage(imageId, node.position);
}

/** Absolute position of a dragged card node: relative to its parent frame when it has one. */
function absoluteNodePosition(state: AppState, node: BoardFlowNode): { x: number; y: number } | null {
  const placement = state.placements.find((item) => item.id === node.id);
  if (placement === undefined) return null;
  const parentId = node.parentId;
  const frame =
    parentId === undefined ? undefined : state.frames.find((item) => item.id === frameIdOf(parentId));
  return {
    x: (frame?.x ?? 0) + node.position.x,
    y: (frame?.y ?? 0) + node.position.y,
  };
}

/**
 * A dragged stack, or the dragged shown card of a stack, carries the whole stack (change card-stacks, mockup S2):
 * every free member moves by the same delta. withShown false: a shown card dropped into a frame goes alone.
 * Returns the moves and the card node ids it carried.
 */
function stackDragMoves(state: AppState, nodes: BoardFlowNode[], withShown: boolean): { moves: PlacementMove[]; carried: Set<string> } {
  const moves: PlacementMove[] = [];
  const carried = new Set<string>();
  for (const view of drawnStacks(state)) {
    const layout = stackLayout(state, view);
    const stackNode = nodes.find((node) => node.id === `${STACK_PREFIX}${view.stack.id}`);
    const shownPlacement = state.placements.find((placement) => placement.cardId === view.shownId);
    const shownNode = withShown ? nodes.find((node) => node.type === "card" && node.id === shownPlacement?.id) : undefined;
    if (shownNode !== undefined) carried.add(shownNode.id);
    const dragged = stackNode ?? shownNode;
    if (dragged === undefined) continue;
    const from = stackNode !== undefined || shownPlacement === undefined ? layout.stack : (layout.shown ?? renderedPosition(state, shownPlacement));
    const dx = dragged.position.x - from.x;
    const dy = dragged.position.y - from.y;
    if (dx === 0 && dy === 0) continue;
    // ponytail: members in a frame keep their grid slot; move them out of the frame first if the stack must carry them.
    for (const placement of state.placements) {
      if (placement.frameId !== null || !view.stack.memberIds.includes(placement.cardId)) continue;
      moves.push({ placementId: placement.id, x: placement.x + dx, y: placement.y + dy, frameId: null });
    }
  }
  return { moves, carried };
}

/** The node that follows a dragged stack (its shown card) or a dragged shown card (its stack), or null. */
export function stackCompanionOf(state: AppState, nodeId: string): string | null {
  for (const view of drawnStacks(state)) {
    const shown = state.placements.find((placement) => placement.cardId === view.shownId);
    if (shown === undefined) continue;
    const stackNodeId = `${STACK_PREFIX}${view.stack.id}`;
    if (nodeId === stackNodeId) return shown.id;
    if (nodeId === shown.id) return stackNodeId;
  }
  return null;
}

/** No target: every dragged card becomes a free card (design 6.11). extra: the moves of the dragged stacks. */
function moveFreeCards(state: AppState, nodes: BoardFlowNode[], extra: PlacementMove[] = []): Promise<void> {
  const moves = [...extra];
  for (const node of nodes) {
    const absolute = absoluteNodePosition(state, node);
    if (absolute === null) continue;
    moves.push({ placementId: node.id, x: absolute.x, y: absolute.y, frameId: null });
  }
  if (moves.length === 0) return Promise.resolve();
  return state.movePlacements(moves);
}

/** Dragged placement ids in selection order: the insertion follows the selection. */
function draggedIdsInSelectionOrder(state: AppState, nodes: BoardFlowNode[]): string[] {
  const dragged = nodes.map((node) => node.id);
  const inSelection = state.selectedPlacementIds.filter((id) => dragged.includes(id));
  return inSelection.length > 0 ? inSelection : dragged;
}

/** End of a drag: on a dock robot, into the target frame, or free cards on the board. */
async function finishDrag(state: AppState, nodes: BoardFlowNode[], target: DropTarget | null): Promise<void> {
  const frameNodes = nodes.filter((item) => item.type === "frame");
  const movedFrameIds = new Set(frameNodes.map((node) => frameIdOf(node.id)));
  const stacks = stackDragMoves(state, nodes, target === null);
  const cardNodes = nodes.filter(
    (node) => node.type === "card" && !stacks.carried.has(node.id) && (node.parentId === undefined || !movedFrameIds.has(frameIdOf(node.parentId))),
  );
  if (target !== null && target.kind === "robot") {
    // A drop on the dock runs the robot; the cards stay where they are.
    const cardIds = draggedIdsInSelectionOrder(state, cardNodes)
      .map((placementId) => state.placements.find((placement) => placement.id === placementId)?.cardId)
      .filter((cardId): cardId is string => cardId !== undefined);
    await state.requestRobotRun(target.cardId, cardIds);
    return;
  }
  for (const frameNode of frameNodes) await moveFrameNode(state, frameNode);
  for (const labelNode of nodes.filter((item) => item.type === "label")) await moveLabelNode(state, labelNode);
  for (const imageNode of nodes.filter((item) => item.type === "image")) await moveImageNode(state, imageNode);
  if (target !== null) {
    if (stacks.moves.length > 0) await state.movePlacements(stacks.moves);
    const ids = draggedIdsInSelectionOrder(state, cardNodes);
    // The drop point picks the growth direction: right of the grid widens, below grows down.
    await state.moveIntoFrame(ids, target.frameId, target.index, target.point);
    return;
  }
  await moveFreeCards(state, cardNodes, stacks.moves);
}

interface BoardDrag {
  draggedIds: ReadonlySet<string>;
  /** True while any node (card, frame, label, image) is dragged. Changes twice per drag, never on a pointer move. */
  dragging: boolean;
  onNodeDragStart: OnNodeDrag<BoardFlowNode>;
  onNodeDrag: OnNodeDrag<BoardFlowNode>;
  onNodeDragStop: OnNodeDrag<BoardFlowNode>;
}

/** setTarget comes from the component that renders the drop target provider: the hook runs above it. */
export function useBoardDrag(
  liveRects: ReadonlyMap<string, LiveRect>,
  setTarget: (target: DropTarget | null) => void,
): BoardDrag {
  const [draggedIds, setDraggedIds] = useState<ReadonlySet<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const targetRef = useRef<DropTarget | null>(null);
  // A stack and its shown card move together while one of them is dragged (change card-stacks, mockup S2).
  const companionRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const { getNode, updateNode } = useReactFlow();

  const updateTarget = useCallback(
    (next: DropTarget | null) => {
      if (sameDropTarget(targetRef.current, next)) return;
      targetRef.current = next;
      setTarget(next);
    },
    [setTarget],
  );

  // A drag of one selected card carries the whole selection (design 6.1).
  const onNodeDragStart = useCallback<OnNodeDrag<BoardFlowNode>>(
    (_event, node, nodes) => {
      setDragging(true);
      updateTarget(null);
      const companionId = stackCompanionOf(useAppStore.getState(), node.id);
      const companion = companionId === null || nodes.some((item) => item.id === companionId) ? undefined : getNode(companionId);
      companionRef.current =
        companion === undefined ? null : { id: companion.id, dx: companion.position.x - node.position.x, dy: companion.position.y - node.position.y };
      if (node.type !== "card") return;
      const selected = useAppStore.getState().selectedPlacementIds;
      setDraggedIds(new Set(selected.includes(node.id) ? selected : [node.id]));
    },
    [updateTarget, getNode],
  );

  const onNodeDrag = useCallback<OnNodeDrag<BoardFlowNode>>(
    (event, node, nodes) => {
      const companion = companionRef.current;
      if (companion !== null) updateNode(companion.id, { position: { x: node.position.x + companion.dx, y: node.position.y + companion.dy } });
      if (node.type !== "card") return;
      // The dock wins over the frames: the dock sits above the canvas.
      const point = "clientX" in event ? event : event.changedTouches[0];
      if (point === undefined) return;
      const hit = dockHitTest(point.clientX, point.clientY);
      updateTarget(
        hit !== null
          ? { kind: "robot", cardId: hit }
          : computeFrameDropTarget(useAppStore.getState(), node, draggedIdsOf(node, nodes), liveRects),
      );
    },
    [liveRects, updateTarget, updateNode],
  );

  const onNodeDragStop = useCallback<OnNodeDrag<BoardFlowNode>>(
    (_event, _node, nodes) => {
      companionRef.current = null;
      setDragging(false);
      const done = finishDrag(useAppStore.getState(), nodes, targetRef.current);
      updateTarget(null);
      // A node rebuild before the store has the new positions would flash the old ones:
      // clear the drag set (a rebuild) only after the move is stored, and only when it is not empty.
      void done.then(() => setDraggedIds((current) => (current.size === 0 ? current : new Set())));
    },
    [updateTarget],
  );

  return { draggedIds, dragging, onNodeDragStart, onNodeDrag, onNodeDragStop };
}

/** The drag set: the node ids passed by React Flow, the store selection of the first drag already did it. */
function draggedIdsOf(node: BoardFlowNode, nodes: BoardFlowNode[]): ReadonlySet<string> {
  const ids = nodes.filter((item) => item.type === "card").map((item) => item.id);
  if (ids.includes(node.id)) return new Set(ids);
  return new Set([node.id]);
}
