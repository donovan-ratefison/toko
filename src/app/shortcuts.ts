// Global keyboard shortcuts (design 5.6). Two keydown listeners on window: the shortcuts, and in the capture
// phase the guard of the Insert key (blockOverwriteKey).
import { useEffect } from "react";
import { featureOn, selectedCardIds } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { stepZoom, type AppState } from "@/app/state";
import { enterWidget, exitWidget, isWidget, isWidgetSupported } from "@/platform/widget";

/** Zoom direction of Ctrl+= or Ctrl++ (1), Ctrl+- (-1) and Ctrl+0 (0), else null. Digit0 is for the
 * layouts where 0 needs Shift (AZERTY); the numpad keys give "+", "-" and "0". */
function zoomDirection(event: KeyboardEvent): -1 | 0 | 1 | null {
  if (event.key === "=" || event.key === "+") return 1;
  if (event.key === "-") return -1;
  if (event.key === "0" || event.code === "Digit0") return 0;
  return null;
}

function isTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

function isInside(target: EventTarget | null, testId: string): boolean {
  return target instanceof Element && target.closest(`[data-testid="${testId}"]`) !== null;
}

function dialogOrFocusOpen(state: AppState): boolean {
  return (
    state.paletteOpen ||
    state.mergeCardIds !== null ||
    state.deleteRequest !== null ||
    state.sendRequest !== null ||
    state.editingLinkLabelId !== null ||
    state.herdrSendRequest !== null ||
    state.herdrMissedSends.length > 0 ||
    state.newAgentRequest !== null ||
    state.shiftNewAgentDrop !== null ||
    state.focusCardId !== null
  );
}

function blurActiveInCanvas(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.closest('[data-testid="canvas"]') !== null) active.blur();
}

/** Escape priority rules: focus mode, open dialogs, the board highlight, inspector, then selection. */
function handleEscape(state: AppState): void {
  if (state.focusCardId !== null) {
    state.closeFocus();
    blurActiveInCanvas();
    return;
  }
  // The inspector and the selection belong to the board: Escape on another page must not change them.
  if (state.view !== "board") return;
  // The focus mode is closed at this point: only the dialogs remain.
  if (dialogOrFocusOpen(state)) return;
  // The highlight is a lens over the board: it lifts before the selection below it (change board-highlight).
  if (state.boardHighlight !== null) {
    state.clearBoardHighlight();
    return;
  }
  state.selectLabels([]);
  const target = document.activeElement;
  if (state.inspectorCardId !== null && isInside(target, "inspector")) {
    if (target instanceof HTMLElement) target.blur();
    return;
  }
  if (state.inspectorCardId !== null) {
    state.closeInspector();
  } else {
    state.select([]);
  }
  blurActiveInCanvas();
}

// WebKitGTK gives the Insert key, alone, the OverWrite editor command (a GtkTextView key binding): in a rich text
// editor (a contenteditable), each key then replaces the character under the caret, until the next Insert or a
// restart. The engine runs the command only when the DOM keydown is not prevented. Capture phase: an editor
// handler that stops the propagation of its keys cannot skip this one. Shift+Insert (paste) and Ctrl+Insert
// (copy) are other bindings of the engine: they stay.
function blockOverwriteKey(event: KeyboardEvent): void {
  if (event.key === "Insert" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) event.preventDefault();
}

export function useShortcuts(): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const state = useAppStore.getState();
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      // Ctrl+Shift+W: enter or leave the desktop widget (change desktop-widget). The widget has no other shortcut.
      // Widget feature off: no entry, but the widget can still close.
      if (mod && event.shiftKey && key === "w" && isWidgetSupported() && (isWidget() || featureOn(state, "widget"))) {
        event.preventDefault();
        if (isWidget()) void exitWidget();
        else if (state.board !== null && !dialogOrFocusOpen(state)) void enterWidget();
        return;
      }
      if (isWidget()) return;
      if (mod && key === "k") {
        event.preventDefault();
        state.openPalette();
        return;
      }
      // Window zoom, everywhere: also in text fields and dialogs, like the zoom of a browser.
      const zoom = mod && !event.altKey ? zoomDirection(event) : null;
      if (zoom !== null) {
        event.preventDefault();
        state.setSettings({ zoom: stepZoom(state.settings.zoom, zoom) });
        return;
      }
      if (key === "escape") {
        handleEscape(state);
        return;
      }
      // Ctrl+L, Ctrl+J, Ctrl+T, Ctrl+M, Ctrl+, Ctrl+Shift+H, Ctrl+Shift+N and Ctrl+Shift+M work in text fields too: page
      // switches must not be trapped (N7).
      if (mod && event.shiftKey && key === "h" && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.toggleHerdrMode();
        return;
      }
      // Ctrl+Shift+S: the Shift planner page (change shift-planner).
      if (mod && event.shiftKey && key === "s" && featureOn(state, "planner") && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.toggleShiftMode();
        return;
      }
      // Ctrl+Shift+N: Quick note, on every page.
      if (mod && event.shiftKey && key === "n" && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        void state.quickNote();
        return;
      }
      // Ctrl+M: switches between the board and the view mod. A mod page with the SDK sends it with toko:key (ModFrame).
      if (mod && !event.shiftKey && key === "m" && featureOn(state, "mods") && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.toggleModBoard();
        return;
      }
      // Ctrl+Shift+M: hides or shows the mods for this session (change view-mods). A key press inside a mod iframe
      // does not come here.
      if (mod && event.shiftKey && key === "m" && featureOn(state, "mods") && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.toggleModsHidden();
        return;
      }
      if (mod && key === "l" && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.setView(state.view === "library" ? "board" : "library");
        return;
      }
      if (mod && key === "j" && featureOn(state, "day") && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.setView(state.view === "day" ? "board" : "day");
        return;
      }
      if (mod && key === "t" && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.setView(state.view === "threads" ? "board" : "threads");
        return;
      }
      if (mod && event.key === "," && !dialogOrFocusOpen(state)) {
        event.preventDefault();
        state.setView(state.view === "settings" ? "board" : "settings");
        return;
      }
      // Back and Forward; not in text fields, where Alt+arrows move the caret.
      if (event.altKey && !mod && (key === "arrowleft" || key === "arrowright") && !isTextTarget(event.target)) {
        event.preventDefault();
        void (key === "arrowleft" ? state.goBack() : state.goForward());
        return;
      }
      if (isTextTarget(event.target)) return;
      if (dialogOrFocusOpen(state)) return;
      // Shift page: N opens the quick-task composer (the page listens for the event).
      if (state.view === "shift" && key === "n") {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent("toko:shift-new-task"));
        return;
      }
      if (runHistoryShortcuts(event, state, mod, key)) return;
      if (mod) return;
      if (state.view !== "board" || state.modShowing) return;
      runBoardShortcuts(state, event, key);
    }
    // Mouse back (button 3) and forward (button 4).
    function onMouseUp(event: MouseEvent): void {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      const state = useAppStore.getState();
      void (event.button === 3 ? state.goBack() : state.goForward());
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keydown", blockOverwriteKey, true);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", blockOverwriteKey, true);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);
}

/** Rule 4: history and view shortcuts, all with preventDefault. */
function runHistoryShortcuts(event: KeyboardEvent, state: AppState, mod: boolean, key: string): boolean {
  if (!mod) return false;
  if (key === "z" && event.shiftKey) {
    event.preventDefault();
    void state.redo();
    return true;
  }
  if (key === "y") {
    event.preventDefault();
    void state.redo();
    return true;
  }
  if (key === "z") {
    event.preventDefault();
    void state.undo();
    return true;
  }
  if (event.shiftKey && key === "c") {
    event.preventDefault();
    void state.copyCards(selectedCardIds(state));
    return true;
  }
  if (key === "d") {
    event.preventDefault();
    void state.duplicateCards(selectedCardIds(state));
    return true;
  }
  return false;
}

/** Rule 5: single key shortcuts on the board view. */
function runBoardShortcuts(state: AppState, event: KeyboardEvent, key: string): void {
  const selection = selectedCardIds(state);
  if (key === "n") {
    void state.createCardAtCenter();
    return;
  }
  // A selected label takes the Delete key before the card rules (change board-labels).
  // Pinned labels stay: they are only removable after unpinning (or through their menu).
  if ((key === "delete" || key === "backspace") && state.selectedLabelIds.length > 0) {
    const deletable = state.selectedLabelIds.filter((id) => !state.labels.find((label) => label.id === id)?.pinned);
    if (deletable.length > 0) {
      event.preventDefault();
      void state.deleteLabels(deletable);
    }
    return;
  }
  if (key === "enter" && selection.length === 1) {
    state.openInspector(selection[0]);
    window.dispatchEvent(new CustomEvent("toko:focus-editor"));
    return;
  }
  if (key === "f" && selection.length === 1) {
    state.openFocus(selection[0]);
    return;
  }
  if (key === "g") {
    void state.createFrameFromSelection();
    return;
  }
  if (key === "m") {
    state.openMerge(selection);
    return;
  }
  if (key === "delete" || key === "backspace") {
    event.preventDefault();
    if (event.shiftKey) state.requestDelete(selection, state.selectedPlacementIds);
    else void state.archiveCards(selection);
    return;
  }
  if ((event.shiftKey && key === "f10") || key === "contextmenu") {
    if (selection.length >= 1) {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent("toko:open-selected-card-menu"));
    }
  }
}
