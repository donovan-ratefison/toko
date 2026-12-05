// Shared shell of the pointer-anchored menus: card, pane, link, library and sidebar menus.
// The invisible trigger sits at the anchor; the menu opens controlled around it.
import { useState, type ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/dropdown-menu";

/**
 * Anchor that keeps its last position while the menu closes (design 6.2):
 * the trigger does not jump when the anchor becomes null.
 * Adjusting state during render, the pattern of the React documentation
 * (https://react.dev/reference/react/useState#storing-information-from-previous-renders).
 */
export function useSteadyAnchor<T extends { x: number; y: number }>(anchor: T | null): T | null {
  const [last, setLast] = useState<T | null>(null);
  if (anchor !== null && anchor !== last) setLast(anchor);
  return anchor ?? last;
}

/** Shared shell of the pointer menus: fixed trigger on the steady anchor (design 6.2). */
export function MenuShell({
  open,
  onOpenChange,
  steady,
  testId,
  widthClass,
  children,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  steady: { x: number; y: number } | null;
  testId: string;
  widthClass: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed z-50 block size-px"
          style={steady === null ? undefined : { left: steady.x, top: steady.y }}
        />
      </DropdownMenuTrigger>
      {/* Radix picks the item under the pointer on pointerup. The release of the right-click
          that opens the menu must not pick an item (for example a menu that reopens under the pointer). */}
      <DropdownMenuContent
        className={widthClass}
        data-testid={testId}
        onPointerUpCapture={(event) => {
          if (event.button === 2) event.stopPropagation();
        }}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
