// Hover buttons of a card: collapse chain, expand, color and copy. Neither selects the card nor takes the focus (feedback-1 6.3, 6.4, UI feedback 2).
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Check, Copy, FoldVertical, Layers, Palette, UnfoldVertical } from "lucide-react";
import { canCollapseChain } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import { cn } from "@/lib/utils";
import { ColorPicker } from "@/features/common/ColorPicker";
import { useCopyFlash } from "@/features/common/copy-flash";
import { Button } from "@/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";

/** The event never reaches the React Flow node: no drag, no pan, no selection, no focus loss. */
function stopNodeEvent(event: ReactMouseEvent | ReactPointerEvent): void {
  event.stopPropagation();
}

function CopyButton({ cardId }: { cardId: string }) {
  const [copied, flash] = useCopyFlash();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="nodrag nopan size-6"
      aria-label="Copy"
      title="Copy"
      data-testid="card-copy"
      onPointerDown={stopNodeEvent}
      onMouseDown={(event) => {
        event.preventDefault();
        stopNodeEvent(event);
      }}
      onClick={(event) => {
        stopNodeEvent(event);
        void useAppStore.getState().copyCards([cardId]);
        flash();
      }}
    >
      {copied ? <Check className="text-green-600 dark:text-green-400" /> : <Copy />}
    </Button>
  );
}

/**
 * Closes the picker on a press outside it. React Flow stops mousedown and click on the pane and the nodes,
 * and Radix then treats the outside press as handled and keeps the popover open. The capture phase runs first.
 */
export function useCloseOnOutsidePress(
  open: boolean,
  setOpen: (open: boolean) => void,
  trigger: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (trigger.current?.contains(target) || content.current?.contains(target))) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, setOpen, trigger, content]);
}

function ColorButton({ card, open, setOpen }: { card: Card; open: boolean; setOpen(open: boolean): void }) {
  const setCardColor = useAppStore((state) => state.setCardColor);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  useCloseOnOutsidePress(open, setOpen, triggerRef, contentRef);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          size="icon"
          className="nodrag nopan size-6"
          aria-label="Card color"
          title="Card color"
          data-testid="card-color"
          onPointerDown={stopNodeEvent}
          onMouseDown={(event) => {
            event.preventDefault();
            stopNodeEvent(event);
          }}
          onClick={stopNodeEvent}
        >
          <Palette />
        </Button>
      </PopoverTrigger>
      {/* The content is a portal, but React events still bubble to the card node: stop them like the copy button.
          No exit animation (important: it must beat animate-out): the hover buttons hide at once, and the closing popover would slide to the top left corner. */}
      <PopoverContent
        ref={contentRef}
        align="end"
        className="w-auto p-0 data-[state=closed]:animate-none!"
        onPointerDown={stopNodeEvent}
        onMouseDown={stopNodeEvent}
        onClick={stopNodeEvent}
        onDoubleClick={stopNodeEvent}
      >
        <ColorPicker
          value={card.color}
          onChange={(color) => {
            void setCardColor([card.id], color);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Full content and comments on the board, or back to the preview (UI feedback). The choice
 * persists with the app settings. Always visible while the card is expanded, like the color
 * picker trigger while its popover is open. A framed card makes its frame adapt. */
function ExpandButton({ cardId, expanded }: { cardId: string; expanded: boolean }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="nodrag nopan size-6"
      aria-label={expanded ? "Collapse card" : "Expand card"}
      aria-pressed={expanded}
      title={expanded ? "Collapse card" : "Expand card"}
      data-testid="card-expand"
      onPointerDown={stopNodeEvent}
      onMouseDown={(event) => {
        event.preventDefault();
        stopNodeEvent(event);
      }}
      onDoubleClick={stopNodeEvent}
      // The double click opens the card editor: the toggle must not trigger it.
      onClick={(event) => {
        stopNodeEvent(event);
        void useAppStore.getState().toggleCardExpanded(cardId);
      }}
    >
      {expanded ? <FoldVertical /> : <UnfoldVertical />}
    </Button>
  );
}

/** Collapses the arrow chain of the card into a stack (change card-stacks). Only on a card with an arrow. */
function CollapseChainButton({ cardId }: { cardId: string }) {
  const can = useAppStore((state) => canCollapseChain(state, cardId));
  if (!can) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="nodrag nopan size-6"
      aria-label="Collapse chain"
      title="Collapse chain"
      data-testid="card-collapse-chain"
      onPointerDown={stopNodeEvent}
      onMouseDown={(event) => {
        event.preventDefault();
        stopNodeEvent(event);
      }}
      onDoubleClick={stopNodeEvent}
      onClick={(event) => {
        stopNodeEvent(event);
        void useAppStore.getState().collapseChain(cardId);
      }}
    >
      <Layers />
    </Button>
  );
}

export function HoverActions({ card, expanded = false }: { card: Card; expanded?: boolean }) {
  // Visible while the picker is open: a hidden trigger sends the popover to the top left corner.
  const [pickerOpen, setPickerOpen] = useState(false);
  return (
    <div className={cn("absolute right-2 top-2 hidden gap-0.5 group-hover:flex group-focus-within:flex", (pickerOpen || expanded) && "flex")}>
      <CollapseChainButton cardId={card.id} />
      <ExpandButton cardId={card.id} expanded={expanded} />
      <ColorButton card={card} open={pickerOpen} setOpen={setPickerOpen} />
      <CopyButton cardId={card.id} />
    </div>
  );
}
