// Header of the library view (design 10.2, UI feedback 9): back, title, count, sort, new card and export.
// The search lives in the sections sidebar.
import { ArrowDownUp, ArrowLeft, Download, Plus } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { LibrarySort } from "@/app/state";
import { plural } from "@/domain/text";
import { Button } from "@/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";

const SORT_LABELS: Record<LibrarySort, string> = {
  updated: "Recently updated",
  created: "Recently created",
  title: "Title A to Z",
  rating: "Top rated",
};

interface LibraryHeaderProps {
  count: number;
}

export function LibraryHeader({ count }: LibraryHeaderProps) {
  const setView = useAppStore((s) => s.setView);
  const createCardAtCenter = useAppStore((s) => s.createCardAtCenter);
  const exportAll = useAppStore((s) => s.exportAll);
  const librarySort = useAppStore((s) => s.settings.librarySort);
  const setSettings = useAppStore((s) => s.setSettings);

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
      <Button
        variant="ghost"
        size="icon-xs"
        data-testid="library-back"
        aria-label="Back to the board"
        onClick={() => setView("board")}
      >
        <ArrowLeft aria-hidden />
      </Button>
      <h1 className="text-base font-medium">Library</h1>
      <span className="text-xs text-muted-foreground" data-testid="library-count">
        {plural(count, "card")}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <ArrowDownUp aria-hidden className="size-4 text-muted-foreground" />
        <Select
          value={librarySort}
          onValueChange={(value) => setSettings({ librarySort: value as LibrarySort })}
        >
          <SelectTrigger
            size="sm"
            aria-label="Sort the library"
            data-testid="library-sort"
            className="w-44"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABELS) as LibrarySort[]).map((sort) => (
              <SelectItem key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => void exportAll()}>
          <Download aria-hidden />
          Export
        </Button>
      </div>
      <Button
        size="sm"
        onClick={() => {
          setView("board");
          void createCardAtCenter();
        }}
      >
        <Plus aria-hidden />
        New card
      </Button>
    </header>
  );
}
