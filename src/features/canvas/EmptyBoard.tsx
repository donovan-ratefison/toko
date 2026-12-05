// Empty board state (design 8.10).
import { Plus, SquareDashed } from "lucide-react";
import { useAppStore } from "@/app/store";
import { Kbd } from "@/features/common/Kbd";
import { Button } from "@/ui/button";

export function EmptyBoard() {
  const createCardAtCenter = useAppStore((state) => state.createCardAtCenter);
  const openPalette = useAppStore((state) => state.openPalette);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div data-testid="empty-board" className="pointer-events-auto flex flex-col items-center gap-3 text-center">
        <SquareDashed className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium">This board is empty</p>
        <p className="text-xs text-muted-foreground">
          Double-click anywhere to create a card, or press N.
        </p>
        <div className="flex items-center gap-2">
          <Button data-testid="empty-new-card" onClick={() => void createCardAtCenter()}>
            <Plus />
            New card
          </Button>
          <Button variant="outline" data-testid="empty-bring" onClick={() => openPalette("bring")}>
            Bring from library
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </Button>
        </div>
      </div>
    </div>
  );
}
