// Menus of the canvas: card menu, pane menu, context menus and Shift+F10 (design 8.7, feedback-1 6.2, 6.5).
import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useReactFlow, type EdgeMouseHandler, type NodeMouseHandler } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import type { CardMenuAnchor } from "./menu-parts";
import type { LinkMenuAnchor } from "./LinkMenu";
import type { PaneMenuAnchor } from "./PaneMenu";
import type { StackMenuAnchor } from "./StackMenu";
import { OPEN_STACK_MENU_EVENT } from "./StackNode";

function useOpenCardMenu(setCardMenu: (anchor: CardMenuAnchor | null) => void) {
  return useCallback(
    (placementId: string, x: number, y: number) => {
      const state = useAppStore.getState();
      let placementIds = state.selectedPlacementIds;
      if (!placementIds.includes(placementId)) {
        state.select([placementId]);
        placementIds = [placementId];
      }
      const placementById = new Map(state.placements.map((item) => [item.id, item]));
      const cardIds = placementIds
        .map((id) => placementById.get(id)?.cardId)
        .filter((id): id is string => id !== undefined);
      setCardMenu({ x, y, placementIds, cardIds });
    },
    [setCardMenu],
  );
}

// Shift+F10 and the ContextMenu key: the menu of the first selected card,
// at the left bottom corner of its node (design 6.5).
function useOpenSelectedCardMenu(openCardMenu: (placementId: string, x: number, y: number) => void): void {
  useEffect(() => {
    const openSelected = () => {
      const state = useAppStore.getState();
      const placementId = state.selectedPlacementIds[0];
      if (placementId === undefined) return;
      const element = document.querySelector(`.react-flow__node[data-id="${placementId}"]`);
      if (!(element instanceof HTMLElement)) return;
      const rect = element.getBoundingClientRect();
      openCardMenu(placementId, rect.left, rect.bottom + 2);
    };
    window.addEventListener("toko:open-selected-card-menu", openSelected);
    return () => window.removeEventListener("toko:open-selected-card-menu", openSelected);
  }, [openCardMenu]);
}

// Shift+F10 and the ContextMenu key on a focused link: the link menu below the link.
function useOpenFocusedLinkMenu(setLinkMenu: (anchor: LinkMenuAnchor | null) => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!((event.shiftKey && event.key === "F10") || event.key === "ContextMenu")) return;
      const edge = document.activeElement?.closest(".react-flow__edge");
      const linkId = edge?.getAttribute("data-id");
      if (edge === undefined || edge === null || linkId === null || linkId === undefined) return;
      // Before the board shortcuts: the card menu must not open too.
      event.preventDefault();
      event.stopPropagation();
      const rect = edge.getBoundingClientRect();
      setLinkMenu({ x: rect.left + rect.width / 2, y: rect.bottom + 2, linkId });
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [setLinkMenu]);
}

export interface LabelMenuAnchor {
  x: number;
  y: number;
  labelId: string;
}

export interface ImageMenuAnchor {
  x: number;
  y: number;
  imageId: string;
}

export interface CanvasMenus {
  cardMenu: CardMenuAnchor | null;
  paneMenu: PaneMenuAnchor | null;
  linkMenu: LinkMenuAnchor | null;
  labelMenu: LabelMenuAnchor | null;
  imageMenu: ImageMenuAnchor | null;
  stackMenu: StackMenuAnchor | null;
  closeCardMenu(): void;
  closePaneMenu(): void;
  closeLinkMenu(): void;
  closeLabelMenu(): void;
  closeImageMenu(): void;
  closeStackMenu(): void;
  onNodeContextMenu: NodeMouseHandler;
  onEdgeContextMenu: EdgeMouseHandler;
  onPaneContextMenu(event: MouseEvent | ReactMouseEvent): void;
}

export function useCanvasMenus(): CanvasMenus {
  const { screenToFlowPosition } = useReactFlow();
  const [cardMenu, setCardMenu] = useState<CardMenuAnchor | null>(null);
  const [paneMenu, setPaneMenu] = useState<PaneMenuAnchor | null>(null);
  const [linkMenu, setLinkMenu] = useState<LinkMenuAnchor | null>(null);
  const [labelMenu, setLabelMenu] = useState<LabelMenuAnchor | null>(null);
  const [imageMenu, setImageMenu] = useState<ImageMenuAnchor | null>(null);
  const [stackMenu, setStackMenu] = useState<StackMenuAnchor | null>(null);
  const openCardMenu = useOpenCardMenu(setCardMenu);

  const closeCardMenu = useCallback(() => setCardMenu(null), []);
  const closePaneMenu = useCallback(() => setPaneMenu(null), []);
  const closeLinkMenu = useCallback(() => setLinkMenu(null), []);
  const closeLabelMenu = useCallback(() => setLabelMenu(null), []);
  const closeImageMenu = useCallback(() => setImageMenu(null), []);
  const closeStackMenu = useCallback(() => setStackMenu(null), []);
  useOpenSelectedCardMenu(openCardMenu);
  useOpenFocusedLinkMenu(setLinkMenu);
  // A right-click on a link label (outside the edge element) opens the same menu.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<LinkMenuAnchor>).detail;
      setLinkMenu({ x: detail.x, y: detail.y, linkId: detail.linkId });
    };
    window.addEventListener("toko:open-link-menu", onOpen);
    return () => window.removeEventListener("toko:open-link-menu", onOpen);
  }, []);
  // Shift+F10 or the menu key on a focused stack.
  useEffect(() => {
    const onOpen = (event: Event) => setStackMenu((event as CustomEvent<StackMenuAnchor>).detail);
    window.addEventListener(OPEN_STACK_MENU_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_STACK_MENU_EVENT, onOpen);
  }, []);

  const onEdgeContextMenu = useCallback<EdgeMouseHandler>((event, edge) => {
    event.preventDefault();
    setLinkMenu({ x: event.clientX, y: event.clientY, linkId: edge.id });
  }, []);

  const onPaneContextMenu = useCallback(
    (event: MouseEvent | ReactMouseEvent) => {
      event.preventDefault();
      const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      setPaneMenu({ x: event.clientX, y: event.clientY, flow });
    },
    [screenToFlowPosition],
  );

  const onNodeContextMenu = useCallback<NodeMouseHandler>(
    (event, node) => {
      if (node.type === "label") {
        event.preventDefault();
        // The generic NodeProps types the data of another node type as unknown.
        const labelId = (node.data as { label: { id: string } }).label.id;
        setLabelMenu({ x: event.clientX, y: event.clientY, labelId });
        return;
      }
      if (node.type === "image") {
        event.preventDefault();
        const imageId = (node.data as { image: { id: string } }).image.id;
        setImageMenu({ x: event.clientX, y: event.clientY, imageId });
        return;
      }
      if (node.type === "stack") {
        event.preventDefault();
        const stackId = (node.data as { stackId: string }).stackId;
        setStackMenu({ x: event.clientX, y: event.clientY, stackId });
        return;
      }
      if (node.type !== "card") return;
      event.preventDefault();
      openCardMenu(node.id, event.clientX, event.clientY);
    },
    [openCardMenu],
  );

  return {
    cardMenu,
    paneMenu,
    linkMenu,
    labelMenu,
    imageMenu,
    stackMenu,
    closeCardMenu,
    closePaneMenu,
    closeLinkMenu,
    closeLabelMenu,
    closeImageMenu,
    closeStackMenu,
    onNodeContextMenu,
    onEdgeContextMenu,
    onPaneContextMenu,
  };
}
