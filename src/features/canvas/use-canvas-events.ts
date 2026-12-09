// Double-click handlers of the canvas: focus a card, create one on the pane (design 8.2).
import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { useReactFlow, type NodeMouseHandler } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import { selectedCardIds } from "@/app/selectors";
import { isTextField, pastedImageFiles, readDataUrls } from "@/features/common/image-paste";
import type { BoardFlowNode } from "./use-flow-nodes";

/** Double-click on a card opens the inspector and the editor focus; on a label, the text editor; on a stack, Expand. */
export function useNodeDoubleClick(): NodeMouseHandler<BoardFlowNode> {
  return useCallback<NodeMouseHandler<BoardFlowNode>>(
    (_event, node) => {
      if (node.type === "label") {
        if (!node.data.label.pinned) useAppStore.getState().setEditingLabelId(node.data.label.id);
        return;
      }
      if (node.type === "stack") {
        void useAppStore.getState().expandStack(node.data.stackId);
        return;
      }
      if (node.type !== "card") return;
      useAppStore.getState().openInspector(node.data.card.id);
      window.dispatchEvent(new CustomEvent("toko:focus-editor"));
    },
    [],
  );
}

/** The wait for the second click of a double-click on the pane. ponytail: fixed value, the system double-click time
 * can be longer; a slower double-click closes the windows and creates the card. */
const DOUBLE_CLICK_MS = 400;

/** A single click on the pane closes the windows around the board (closeAroundBoard) after the double-click wait.
 * The second click of a double-click (a new card) cancels it: the new card keeps the open windows. */
export function usePaneClick(): (event: ReactMouseEvent) => void {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback((event: ReactMouseEvent) => {
    clearTimeout(timer.current);
    if (event.detail > 1) return;
    timer.current = setTimeout(() => useAppStore.getState().closeAroundBoard(), DOUBLE_CLICK_MS);
  }, []);
}

/** Double-click on the pane only: a node double-click must not create a card. */
export function usePaneDoubleClick(): (event: ReactMouseEvent<HTMLDivElement>) => void {
  const { screenToFlowPosition } = useReactFlow();
  return useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.classList.contains("react-flow__pane")) return;
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      void useAppStore.getState().createCardAt(position);
    },
    [screenToFlowPosition],
  );
}

/** One selected card collects the pasted images; no (or several) selected: new cards. */
function pasteTarget(): string | null {
  const selection = selectedCardIds(useAppStore.getState());
  return selection.length === 1 ? selection[0]! : null;
}

/**
 * A paste of images on the board, outside text fields, attaches them to the selected card,
 * or creates one card per image when no single card is selected. The browser gives the files
 * in the paste event. The desktop webview gives no paste event outside text fields and no
 * image files: Ctrl+V then reads the clipboard image through the platform.
 */
export function useImagePaste(): void {
  useEffect(() => {
    let filePasteAt = 0;
    const onPaste = (event: ClipboardEvent) => {
      if (isTextField(event.target) || useAppStore.getState().view !== "board") return;
      const files = pastedImageFiles(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      filePasteAt = Date.now();
      const target = pasteTarget();
      void readDataUrls(files).then((dataUrls) => {
        const store = useAppStore.getState();
        if (target !== null) void store.addImages(target, dataUrls);
        else void store.createImageCards(dataUrls);
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const paste = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "v";
      if (!paste || isTextField(event.target) || useAppStore.getState().view !== "board") return;
      const pressedAt = Date.now();
      const target = pasteTarget();
      // ponytail: a 150 ms wait lets a paste event with files win, so one paste never makes two cards.
      window.setTimeout(() => {
        if (filePasteAt < pressedAt) void useAppStore.getState().pasteClipboardImage(target);
      }, 150);
    };
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
