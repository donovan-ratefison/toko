// Focus mode: the selected card in a large centered editor (design 9.3).
import { useEffect } from "react";
import { useAppStore } from "@/app/store";
import { CardEditor } from "@/features/editor/CardEditor";
import { FocusFooter } from "./FocusFooter";
import { FocusHeader } from "./FocusHeader";
import { TitleInput } from "@/features/inspector/TitleInput";

/** Size of the centered dialog. The classes below and the reference window placement must match. */
export const FOCUS_DIALOG_WIDTH = 760;
export const FOCUS_DIALOG_MAX_HEIGHT = 820;
export const FOCUS_DIALOG_VIEWPORT_MARGIN = 48;

export function FocusMode() {
  const focusCardId = useAppStore((s) => s.focusCardId);
  const card = useAppStore((s) => (s.focusCardId === null ? undefined : s.cards[s.focusCardId]));
  const board = useAppStore((s) => s.board);
  const closeFocus = useAppStore((s) => s.closeFocus);
  const editorEpoch = useAppStore((s) => s.editorEpoch);
  const updateCardBody = useAppStore((s) => s.updateCardBody);

  // A card that is no longer on the board must not leave a dead overlay.
  useEffect(() => {
    if (focusCardId !== null && card === undefined) closeFocus();
  }, [focusCardId, card, closeFocus]);

  // Focus the editor on open: the CardEditor listens for this event.
  useEffect(() => {
    if (focusCardId === null) return;
    window.dispatchEvent(new CustomEvent("toko:focus-editor"));
  }, [focusCardId]);

  if (focusCardId === null || card === undefined) return null;

  return (
    <div
      data-testid="focus-mode"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-label="Focus mode"
        className="flex h-[min(820px,calc(100vh-48px))] w-[760px] flex-col overflow-hidden rounded-lg border border-border bg-background shadow-lg"
      >
        <FocusHeader card={card} boardName={board?.name ?? ""} />
        <div className="flex-1 overflow-y-auto px-10 py-6">
          <TitleInput card={card} variant="focus" />
          <CardEditor
            key={`${card.id}:${editorEpoch}`}
            card={card}
            variant="focus"
            onChange={(bodyDoc, bodyMd) => updateCardBody(card.id, bodyDoc, bodyMd)}
          />
        </div>
        <FocusFooter card={card} />
      </div>
    </div>
  );
}
