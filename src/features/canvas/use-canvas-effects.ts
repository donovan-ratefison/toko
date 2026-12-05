// Canvas effects: focus the last edited card on board open, center requests, viewport center (design 8.2).
import { useEffect, useRef, type RefObject } from "react";
import { useNodesInitialized, useReactFlow } from "@xyflow/react";
import { drawnStacks, heightOf, isCardShownOnBoard, lastEditedPlacement, renderedPosition, stackHidingCard, stackLayout, stackOfCard } from "@/app/selectors";
import type { AppState } from "@/app/state";
import { useAppStore } from "@/app/store";
import { CARD_WIDTH } from "@/domain/layout";
import { STACK_PREFIX, type StackView } from "@/domain/stacks";
import { LABEL_PREFIX } from "./use-flow-nodes";
import type { Placement } from "@/domain/types";

type Box = { x: number; y: number; w: number; h: number };

/** About the height of a stack face: two lines in a card padding. */
const STACK_FACE_HEIGHT = 72;

const centerOf = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/** Canvas rect of a stack face. */
function stackBox(state: AppState, view: StackView): Box {
  const layout = stackLayout(state, view);
  const frame = state.frames.find((item) => item.id === layout.frameId);
  return { x: (frame?.x ?? 0) + layout.stack.x, y: (frame?.y ?? 0) + layout.stack.y, w: CARD_WIDTH, h: STACK_FACE_HEIGHT };
}

/** Canvas rect of a placement where the canvas draws it (same rules as use-flow-nodes): a card hidden in a
 * collapsed stack gives the stack face, the shown card of a stack its place next to the stack, a frame member
 * its grid slot, a free card its stored position. */
export function placementBox(state: AppState, placement: Placement): Box {
  const hiding = stackHidingCard(state, placement.cardId);
  if (hiding !== undefined) return stackBox(state, hiding);
  const view = stackOfCard(state, placement.cardId);
  const layout = view !== undefined && view.shownId === placement.cardId ? stackLayout(state, view) : undefined;
  const shown = layout !== undefined && layout.shown !== null ? { at: layout.shown, frameId: layout.frameId } : null;
  const frameId = shown === null ? placement.frameId : shown.frameId;
  const frame = frameId === null ? undefined : state.frames.find((item) => item.id === frameId);
  const at = shown === null ? renderedPosition(state, placement) : shown.at;
  return { x: (frame?.x ?? 0) + at.x, y: (frame?.y ?? 0) + at.y, w: CARD_WIDTH, h: heightOf(state, placement.id) };
}

/** True when the canvas rect (flow coordinates) is fully in the visible area of a canvas of this size. */
export function inView(
  rect: { x: number; y: number; w: number; h: number },
  viewport: { x: number; y: number; zoom: number },
  size: { width: number; height: number },
): boolean {
  const left = rect.x * viewport.zoom + viewport.x;
  const top = rect.y * viewport.zoom + viewport.y;
  return left >= 0 && top >= 0 && left + rect.w * viewport.zoom <= size.width && top + rect.h * viewport.zoom <= size.height;
}

/** When a board opens with placements, after its nodes are measured: center the card edited last
 * at 100 % zoom. Never on a card created later: a new card on an empty board keeps the view.
 * A center request made while the board opens (open a card from a search) wins. */
export function useFocusLastCardOnBoardOpen(): void {
  const { setCenter } = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const boardEpoch = useAppStore((state) => state.boardEpoch);
  const pending = useRef<{ centerRequest: AppState["centerRequest"] } | null>(null);
  useEffect(() => {
    const state = useAppStore.getState();
    pending.current = state.placements.length > 0 ? { centerRequest: state.centerRequest } : null;
  }, [boardEpoch]);
  useEffect(() => {
    if (pending.current === null || !nodesInitialized) return;
    const state = useAppStore.getState();
    const requested = state.centerRequest !== pending.current.centerRequest;
    pending.current = null;
    if (requested) return;
    const last = lastEditedPlacement(state);
    if (last === undefined) return;
    const center = centerOf(placementBox(state, last));
    void setCenter(center.x, center.y, { zoom: 1 });
  }, [boardEpoch, nodesInitialized, setCenter]);
}

/** The store asks the canvas to center a placement or a label when its nonce changes.
 * The center comes from the wrapper rect, not from React Flow's stored size: that size follows a
 * resize observer one frame late, so a request made while the inspector opens (open a card from
 * the library) would center on the full width, under the inspector. */
export function useCenterRequest(wrapperRef: RefObject<HTMLDivElement | null>): void {
  const { setViewport, getViewport, getZoom } = useReactFlow();
  const centerRequest = useAppStore((state) => state.centerRequest);
  useEffect(() => {
    if (centerRequest === null) return;
    const state = useAppStore.getState();
    let center: { x: number; y: number } | undefined;
    let box: Box | undefined;
    if (centerRequest.nodeId.startsWith(LABEL_PREFIX)) {
      const label = state.labels.find((item) => item.id === centerRequest.nodeId.slice(LABEL_PREFIX.length));
      if (label !== undefined) center = { x: label.x + label.w / 2, y: label.y + label.h / 2 };
    } else if (centerRequest.nodeId.startsWith(STACK_PREFIX)) {
      const view = drawnStacks(state).find((item) => `${STACK_PREFIX}${item.stack.id}` === centerRequest.nodeId);
      if (view !== undefined) center = centerOf(stackBox(state, view));
    } else {
      const placement = state.placements.find((item) => item.id === centerRequest.nodeId);
      if (placement !== undefined) {
        box = placementBox(state, placement);
        center = centerOf(box);
      }
    }
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (center === undefined || rect === undefined) return;
    if (centerRequest.onlyIfHidden === true && box !== undefined && inView(box, getViewport(), rect)) return;
    const zoom = Math.max(getZoom(), 0.8);
    void setViewport({ x: rect.width / 2 - center.x * zoom, y: rect.height / 2 - center.y * zoom, zoom }, { duration: 300 });
  }, [centerRequest, wrapperRef, setViewport, getViewport, getZoom]);
}

/** The canvas boxes of a fit request: the shown cards it names, and the stack with its shown card. */
export function fitBoxes(state: AppState, request: { cardIds: string[]; stackId: string | null }): Box[] {
  const boxes = state.placements
    .filter((placement) => request.cardIds.includes(placement.cardId) && isCardShownOnBoard(state, placement.cardId))
    .map((placement) => placementBox(state, placement));
  const view = request.stackId === null ? undefined : drawnStacks(state).find((item) => item.stack.id === request.stackId);
  if (view === undefined) return boxes;
  boxes.push(stackBox(state, view));
  const shown = view.shownId === null ? undefined : state.placements.find((placement) => placement.cardId === view.shownId);
  if (shown !== undefined) boxes.push(placementBox(state, shown));
  return boxes;
}

/** The store asks the canvas to show cards after an expand, or a stack after a collapse, when the nonce changes.
 * The view fits the boxes with a margin, at 100 % zoom at most. */
export function useFitRequest(wrapperRef: RefObject<HTMLDivElement | null>): void {
  const { setViewport } = useReactFlow();
  const fitRequest = useAppStore((state) => state.fitRequest);
  useEffect(() => {
    if (fitRequest === null) return;
    const boxes = fitBoxes(useAppStore.getState(), fitRequest);
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (boxes.length === 0 || rect === undefined) return;
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    const width = Math.max(...boxes.map((box) => box.x + box.w)) - left;
    const height = Math.max(...boxes.map((box) => box.y + box.h)) - top;
    const zoom = Math.max(0.2, Math.min(1, rect.width / (width * 1.2), rect.height / (height * 1.2)));
    const x = rect.width / 2 - (left + width / 2) * zoom;
    const y = rect.height / 2 - (top + height / 2) * zoom;
    void setViewport({ x, y, zoom }, { duration: 300 });
  }, [fitRequest, wrapperRef, setViewport]);
}

/** The store creates new cards at the center of the visible canvas. */
export function useViewportCenterRegistration(wrapperRef: RefObject<HTMLDivElement | null>): void {
  const { screenToFlowPosition } = useReactFlow();
  const registerViewportCenter = useAppStore((state) => state.registerViewportCenter);
  useEffect(() => {
    registerViewportCenter(() => {
      const element = wrapperRef.current;
      if (element === null) return { x: 0, y: 0 };
      const rect = element.getBoundingClientRect();
      return screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    });
    return () => registerViewportCenter(null);
  }, [registerViewportCenter, screenToFlowPosition, wrapperRef]);
}
