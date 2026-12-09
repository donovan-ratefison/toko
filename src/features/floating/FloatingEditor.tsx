// Floating editor: the card being edited stays in a small window while the user visits other pages.
// In focus mode the same windows become reference prompts beside the focused editor.
import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { CornerUpLeft, Reply, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { changedSinceOpening } from "@/domain/card";
import { cn } from "@/lib/utils";
import { cardSurfaceClass } from "@/features/canvas/card-surface";
import { InStackChip } from "@/features/canvas/InStackChip";
import { CardEditor } from "@/features/editor/CardEditor";
import { FOCUS_DIALOG_MAX_HEIGHT, FOCUS_DIALOG_VIEWPORT_MARGIN, FOCUS_DIALOG_WIDTH } from "@/features/focus/FocusMode";
import { Kbd } from "@/features/common/Kbd";
import { useCardAgentColor } from "@/features/herdr/agent-color";
import { FollowUpButton, sendFollowUp, useFollowUp } from "@/features/herdr/follow-up";
import { useCardDetails } from "@/features/inspector/use-card-details";
import { isAgentReply } from "@/herdr/queue";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import type { CardImage } from "@/domain/types";
import type { FloatingSize } from "@/platform/storage";
import { FLOATING_MARGIN as MARGIN, FloatingFrame, clampPosition } from "./FloatingFrame";
import { FloatingImages } from "./FloatingImages";

const NO_IMAGES: CardImage[] = [];
const DEFAULT_SIZE: FloatingSize = { width: 380, height: 440 };
const MIN_SIZE: FloatingSize = { width: 300, height: 240 };

/** Windows kept in front of the canvas; dialogs (z-50) stay above them. */
const Z_BASE = 40;
const Z_MAX = 49;
/** In focus mode the windows sit above the focus overlay (z-50). */
const Z_FOCUS_BASE = 60;

export function FloatingEditor() {
  const cardIds = useAppStore((s) => s.floatingCardIds);
  const sideBySide = useAppStore((s) => s.floatingSideBySide);
  const focusOpen = useAppStore((s) => s.focusCardId !== null);
  // Stacking order, separate from the open order: raising a window must not move its editor in the DOM (focus).
  const [raised, setRaised] = useState<string[]>([]);
  const raise = useCallback((cardId: string) => {
    setRaised((current) => [...current.filter((id) => id !== cardId), cardId]);
  }, []);
  const order = [...raised.filter((id) => cardIds.includes(id)), ...cardIds.filter((id) => !raised.includes(id))];
  return (
    <>
        {cardIds.map((cardId, slot) => (
          <FloatingWindow
            key={cardId}
            cardId={cardId}
            slot={slot}
            side={sideBySide?.left === cardId ? "left" : sideBySide?.right === cardId ? "right" : null}
            inFocus={focusOpen}
            zIndex={
              focusOpen
                ? Z_FOCUS_BASE + order.indexOf(cardId)
                : Math.min(Z_BASE + order.indexOf(cardId), Z_MAX)
            }
            onRaise={raise}
          />
        ))}
    </>
  );
}

/**
 * Initial position of a reference window beside the focus dialog: even slots on the left, odd slots on the right;
 * the first two at the top of the dialog, the next two at its bottom.
 */
function focusInitialPosition(slot: number, { width, height }: FloatingSize): { x: number; y: number } {
  const dialogHeight = Math.min(FOCUS_DIALOG_MAX_HEIGHT, window.innerHeight - FOCUS_DIALOG_VIEWPORT_MARGIN);
  const dialogLeft = (window.innerWidth - FOCUS_DIALOG_WIDTH) / 2;
  const dialogTop = (window.innerHeight - dialogHeight) / 2;
  const column = slot % 2;
  const row = Math.floor(slot / 2) % 2;
  const x = column === 0 ? dialogLeft - width - MARGIN : dialogLeft + FOCUS_DIALOG_WIDTH + MARGIN;
  const y = row === 0 ? dialogTop : dialogTop + dialogHeight - height;
  return clampPosition(x, y, width, height);
}

type Side = "left" | "right";

/** Offset of the right window when the viewport is too narrow for two windows side by side. */
const OVERLAP_OFFSET = 40;

/** Reply to a reply card (P9): the two windows side by side in the middle of the viewport. In a narrow viewport
 * they overlap: the right window is lower by an offset. */
function sideBySidePosition(side: Side, { width, height }: FloatingSize): { x: number; y: number } {
  const total = width * 2 + MARGIN;
  const fits = total <= window.innerWidth - MARGIN * 2;
  const left = fits ? (window.innerWidth - total) / 2 : MARGIN;
  const top = (window.innerHeight - height) / 2;
  if (side === "left") return clampPosition(left, top, width, height);
  return fits
    ? clampPosition(left + width + MARGIN, top, width, height)
    : clampPosition(window.innerWidth - width - MARGIN, top + OVERLAP_OFFSET, width, height);
}

/**
 * Outside focus mode, the first window starts at the bottom, left of the right panel
 * (inspector or library panel) and each next window opens to the left of the previous one.
 * In focus mode, the windows start beside the focused editor. side: the side by side pair of a reply.
 */
function initialPosition(
  slot: number,
  side: Side | null,
  inFocus: boolean,
  inspectorWidth: number,
  size: FloatingSize,
): { x: number; y: number } {
  const { width, height } = size;
  if (side !== null && !inFocus) return sideBySidePosition(side, size);
  return inFocus
    ? focusInitialPosition(slot, size)
    : clampPosition(
        window.innerWidth - inspectorWidth - width - MARGIN * 2 - slot * (width + MARGIN),
        window.innerHeight - height - MARGIN,
        width,
        height,
      );
}

/** A deleted card must not leave a dead window. */
function useCloseWhenGone(cardId: string): void {
  const repos = useAppStore((s) => s.repos);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const closeFloating = useAppStore((s) => s.closeFloating);
  useEffect(() => {
    let cancelled = false;
    void repos?.cards.get(cardId).then((found) => {
      if (!cancelled && found === null) closeFloating(cardId);
    });
    return () => {
      cancelled = true;
    };
  }, [repos, cardId, dataEpoch, closeFloating]);
}

/** Ctrl+Enter (Cmd+Enter on macOS). */
function isSendKey(event: KeyboardEvent): boolean {
  return event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey;
}

function FloatingWindow({
  cardId,
  slot,
  side,
  inFocus,
  zIndex,
  onRaise,
}: {
  cardId: string;
  slot: number;
  side: Side | null;
  inFocus: boolean;
  zIndex: number;
  onRaise(cardId: string): void;
}) {
  const details = useCardDetails(cardId);
  const card = details?.summary.card;
  const editorEpoch = useAppStore((s) => s.editorEpoch);
  const updateCardBody = useAppStore((s) => s.updateCardBody);
  const closeFloating = useAppStore((s) => s.closeFloating);
  const openCard = useAppStore((s) => s.openCard);
  const inspectorWidth = useAppStore((s) => s.settings.inspectorWidth);
  const agentColor = useCardAgentColor(cardId);
  const followUp = useFollowUp(cardId);
  const opening = useAppStore((s) => s.editOpenings[cardId]);
  const cancelEdit = useAppStore((s) => s.cancelEdit);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const changed = opening !== undefined && card !== undefined && changedSinceOpening(opening, card);
  useCloseWhenGone(cardId);

  return (
    <>
      <FloatingFrame
        role="dialog"
        aria-label="Floating editor"
        data-testid="floating-editor"
        defaultSize={DEFAULT_SIZE}
        minSize={MIN_SIZE}
        sizeKey="editor"
        initialPosition={(size) => initialPosition(slot, side, inFocus, inspectorWidth, size)}
        zIndex={zIndex}
        // A follow-up card: Ctrl+Enter sends. Capture: the editor would add a line break first.
        onKeyDownCapture={
          followUp === null || followUp.sending
            ? undefined
            : (event) => {
                if (!isSendKey(event)) return;
                event.preventDefault();
                event.stopPropagation();
                void sendFollowUp(cardId, followUp.send);
              }
        }
        onRaise={() => onRaise(cardId)}
        // Same background as the card on the canvas: its color, else the color of its agent, else the plain card background.
        className={cn("rounded-lg border border-border shadow-lg", cardSurfaceClass(card?.color ?? agentColor))}
        handleTestId="floating-handle"
        handleClassName="h-10 gap-1 border-b border-border px-3"
        header={
          <>
            {details !== null && isAgentReply(details.summary.tags) && (
              <Reply aria-hidden data-testid="floating-reply-icon" className="size-3 shrink-0 text-muted-foreground" />
            )}
            <p className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
              {card === undefined ? "Loading..." : card.title === "" ? "Untitled" : card.title}
            </p>
            <InStackChip cardId={cardId} />
            {!inFocus && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                data-testid="floating-back"
                // openCard selects the card: its inspector opens and this window closes (one editor per card). No
                // closeFloating: the close of a quick note would delete it when it is empty.
                onClick={() => void openCard(cardId)}
              >
                <CornerUpLeft aria-hidden className="size-3.5" />
                Back to card
              </Button>
            )}
          </>
        }
        maximizeClassName="size-7"
        headerEnd={
          <Button variant="ghost" size="icon" className="size-7" aria-label="Close floating editor" data-testid="floating-close" onClick={() => closeFloating(cardId)}>
            <X />
          </Button>
        }
      >
        {card !== undefined && (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <CardEditor
              key={`${card.id}:${editorEpoch}`}
              card={card}
              toolbar={false}
              onChange={(bodyDoc, bodyMd) => updateCardBody(card.id, bodyDoc, bodyMd)}
            />
          </div>
        )}
        {/* useCardDetails reads the images again at each data change. */}
        <FloatingImages images={details?.images ?? NO_IMAGES} />
        {(followUp !== null || changed) && (
          <div data-testid="floating-follow-up" className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-3 py-2">
            {followUp !== null && <Kbd className="shrink-0">Ctrl Enter</Kbd>}
            {changed && (
              <Button
                variant="ghost"
                size="xs"
                data-testid="floating-cancel"
                title="Undo the changes of this edit and close the editor"
                onClick={() => setConfirmCancel(true)}
              >
                Cancel
              </Button>
            )}
            {followUp !== null && <FollowUpButton followUp={followUp} onClick={() => void sendFollowUp(cardId, followUp.send)} />}
          </div>
        )}
      </FloatingFrame>
      {/* Outside the frame: its key and pointer handlers (Ctrl+Enter sends) must not see the events of the dialog.
          z-[70]: above the windows in focus mode (Z_FOCUS_BASE). */}
      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent className="z-[70] sm:max-w-[440px]" data-testid="floating-cancel-dialog">
          <DialogHeader>
            <DialogTitle>Undo the changes of this edit?</DialogTitle>
            <DialogDescription>The card gets back the title and the text it had when this editor opened. You can undo this.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" data-testid="floating-cancel-keep" onClick={() => setConfirmCancel(false)}>
              Keep editing
            </Button>
            <Button
              data-testid="floating-cancel-confirm"
              onClick={() => {
                setConfirmCancel(false);
                void cancelEdit(cardId);
              }}
            >
              Undo changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
