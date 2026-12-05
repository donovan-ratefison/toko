// Shared "save this highlight" dialog (change board-highlight): used by the board pill
// and by the library sidebar. Saves facets under a name with a ring color.
import { useState, type FormEvent } from "react";
import { useAppStore } from "@/app/store";
import type { HighlightFacets, SurfaceColor } from "@/domain/types";
import { HIGHLIGHT_DEFAULT_COLOR, SURFACE_COLORS, SURFACE_LABELS, SWATCH_CLASS } from "./surface-colors";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";

interface HighlightSaveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  facets: HighlightFacets;
  defaultName: string;
  /** Null starts on the default highlight color, yellow. */
  defaultColor: SurfaceColor | null;
}

export function HighlightSaveDialog({ open, onOpenChange, facets, defaultName, defaultColor }: HighlightSaveDialogProps) {
  const [name, setName] = useState(defaultName);
  const [color, setColor] = useState<SurfaceColor>(defaultColor ?? HIGHLIGHT_DEFAULT_COLOR);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    void useAppStore.getState().saveHighlight(trimmed, color, facets);
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setName(defaultName);
          setColor(defaultColor ?? HIGHLIGHT_DEFAULT_COLOR);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-[340px]">
        <DialogHeader>
          <DialogTitle>Save highlight</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Highlight name"
            data-testid="highlight-save-name"
          />
          <div className="flex flex-wrap gap-1.5" data-testid="highlight-save-colors">
            {SURFACE_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                aria-label={SURFACE_LABELS[value]}
                data-testid={`highlight-save-color-${value}`}
                onClick={() => setColor(value)}
                className={cn(
                  "size-6 rounded-full border",
                  SWATCH_CLASS[value],
                  color === value ? "border-foreground ring-2 ring-ring" : "border-border",
                )}
              />
            ))}
          </div>
          <DialogFooter>
            <Button type="submit" data-testid="highlight-save-submit" disabled={name.trim() === ""}>
              Save highlight
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
