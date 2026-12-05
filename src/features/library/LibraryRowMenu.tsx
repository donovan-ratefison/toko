// Right-click menu of a library row: the card actions of the board menu that work for any card.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import type { SearchHit } from "@/domain/types";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { CreateTagDialog, MenuReminderDialog, ReminderSubmenu, StatusSubmenu, TagSubmenu, type ReminderDialogState } from "@/features/canvas/menu-parts";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/ui/dropdown-menu";

export interface LibraryMenuAnchor {
  x: number;
  y: number;
  cardId: string;
}

const DANGER_CLASS = "text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400";

export function LibraryRowMenu({
  anchor,
  hits,
  onClose,
  onDeleted,
}: {
  anchor: LibraryMenuAnchor | null;
  hits: SearchHit[];
  onClose(): void;
  onDeleted(cardId: string): void;
}) {
  const steady = useSteadyAnchor(anchor);
  const [createTag, setCreateTag] = useState<{ open: boolean; cardIds: string[] }>({ open: false, cardIds: [] });
  const [reminder, setReminderDialog] = useState<ReminderDialogState>({ open: false, cardIds: [], remindAt: null });
  const hit = steady === null ? undefined : hits.find((item) => item.summary.card.id === steady.cardId);
  const card = hit?.summary.card;
  const cardIds = card === undefined ? [] : [card.id];
  const targets = hit === undefined ? [] : [{ id: hit.summary.card.id, status: hit.summary.card.status, tags: hit.summary.tags.map((tag) => tag.id), remindAt: hit.summary.card.remindAt }];
  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  const store = () => useAppStore.getState();

  return (
    <>
      <MenuShell
        open={anchor !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        steady={steady}
        testId="library-row-menu"
        widthClass="w-64 whitespace-nowrap"
      >
        {card !== undefined && (
          <>
            <DropdownMenuItem data-testid="library-menu-open" onSelect={run(() => void store().openCard(card.id))}>
              Open on board
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="library-menu-bring" onSelect={run(() => void store().bringCard(card.id, "here"))}>
              Bring to current board
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="library-menu-bring-copy" onSelect={run(() => void store().bringCard(card.id, "copy"))}>
              Bring a copy
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="library-menu-copy" onSelect={run(() => void store().copyCards(cardIds))}>
              Copy
            </DropdownMenuItem>
            <StatusSubmenu cardIds={cardIds} targets={targets} />
            <ReminderSubmenu cardIds={cardIds} targets={targets} onOpenCustom={() => setReminderDialog({ open: true, cardIds, remindAt: card.remindAt })} />
            <TagSubmenu cardIds={cardIds} targets={targets} onOpenCreate={() => setCreateTag({ open: true, cardIds })} />
            <DropdownMenuSeparator />
            {card.status === "archived" ? (
              <DropdownMenuItem data-testid="library-menu-restore" onSelect={run(() => void store().restoreCards(cardIds))}>
                Restore
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem data-testid="library-menu-archive" onSelect={run(() => void store().archiveCards(cardIds))}>
                Archive
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              data-testid="library-menu-delete"
              className={DANGER_CLASS}
              onSelect={run(() => {
                onDeleted(card.id);
                void store().deleteCards(cardIds);
              })}
            >
              Delete
            </DropdownMenuItem>
          </>
        )}
      </MenuShell>
      <CreateTagDialog state={createTag} onOpenChange={(open) => setCreateTag((current) => ({ ...current, open }))} />
      <MenuReminderDialog state={reminder} onOpenChange={(open) => setReminderDialog((current) => ({ ...current, open }))} />
    </>
  );
}
