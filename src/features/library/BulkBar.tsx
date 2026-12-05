// Floating bulk actions bar of the library (design 10.2, feedback-1 5.8).
import { Archive, ArchiveRestore, Circle, Merge, Tag as TagIcon, Trash2, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import type { SearchHit } from "@/domain/types";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { StatusDot } from "@/features/common/StatusDot";
import { TagPicker } from "@/features/common/TagPicker";

interface BulkBarProps {
  checkedIds: string[];
  hits: SearchHit[];
  onDone(): void;
}

export function BulkBar({ checkedIds, hits, onDone }: BulkBarProps) {
  const openMerge = useAppStore((s) => s.openMerge);

  const statusById = new Map(hits.map((hit) => [hit.summary.card.id, hit.summary.card.status]));
  const allArchived = checkedIds.every((id) => statusById.get(id) === "archived");

  return (
    <div
      className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card p-1.5 shadow-lg"
      data-testid="bulk-bar"
    >
      <span className="px-2 text-xs font-medium">{checkedIds.length} selected</span>
      <span aria-hidden className="h-5 w-px bg-border" />
      <TagPicker cardIds={checkedIds} activeTagIds={[]}>
        <Button variant="ghost" size="sm" data-testid="bulk-tag">
          <TagIcon aria-hidden className="size-3.5" />
          Add tag
        </Button>
      </TagPicker>
      <StatusMenu checkedIds={checkedIds} onDone={onDone} />
      <Button
        variant="ghost"
        size="sm"
        data-testid="bulk-merge"
        disabled={checkedIds.length < 2}
        onClick={() => {
          void openMerge(checkedIds);
          onDone();
        }}
      >
        <Merge aria-hidden className="size-3.5" />
        Merge
      </Button>
      <ArchiveButton allArchived={allArchived} checkedIds={checkedIds} onDone={onDone} />
      <DeleteButton checkedIds={checkedIds} onDone={onDone} />
      <span aria-hidden className="h-5 w-px bg-border" />
      <Button variant="ghost" size="icon-xs" aria-label="Clear selection" data-testid="bulk-clear" onClick={onDone}>
        <X />
      </Button>
    </div>
  );
}

function DeleteButton({ checkedIds, onDone }: { checkedIds: string[]; onDone(): void }) {
  const deleteCards = useAppStore((s) => s.deleteCards);
  return (
    <Button
      variant="ghost"
      size="sm"
      data-testid="bulk-delete"
      onClick={() => {
        void deleteCards(checkedIds);
        onDone();
      }}
    >
      <Trash2 aria-hidden className="size-3.5" />
      Delete
    </Button>
  );
}

function StatusMenu({ checkedIds, onDone }: { checkedIds: string[]; onDone(): void }) {
  const setStatus = useAppStore((s) => s.setStatus);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" data-testid="bulk-status">
          <Circle aria-hidden className="size-3.5" />
          Set status
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {CARD_STATUSES.map((status) => (
          <DropdownMenuItem
            key={status}
            onSelect={() => {
              void setStatus(checkedIds, status);
              onDone();
            }}
          >
            <StatusDot status={status} />
            {STATUS_LABELS[status]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ArchiveButton({
  allArchived,
  checkedIds,
  onDone,
}: {
  allArchived: boolean;
  checkedIds: string[];
  onDone(): void;
}) {
  const archiveCards = useAppStore((s) => s.archiveCards);
  const restoreCards = useAppStore((s) => s.restoreCards);
  const icon = allArchived ? <ArchiveRestore aria-hidden className="size-3.5" /> : <Archive aria-hidden className="size-3.5" />;
  return (
    <Button
      variant="ghost"
      size="sm"
      data-testid="bulk-archive"
      onClick={() => {
        if (allArchived) void restoreCards(checkedIds);
        else void archiveCards(checkedIds);
        onDone();
      }}
    >
      {icon}
      {allArchived ? "Restore" : "Archive"}
    </Button>
  );
}
