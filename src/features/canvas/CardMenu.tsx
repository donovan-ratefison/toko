// Context menu of one or more selected cards (design 8.7, feedback-1 6.2, 6.6, menu option A).
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { CreateTagDialog, MenuReminderDialog, type CardMenuAnchor, type ReminderDialogState } from "./menu-parts";
import { CardMenuItems } from "./card-menu-items";
import { MoveCopyDialog, type MoveCopyState } from "./move-copy";

interface CardMenuProps {
  anchor: CardMenuAnchor | null;
  onClose: () => void;
}

export function CardMenu({ anchor, onClose }: CardMenuProps) {
  const cards = useAppStore((state) => state.cards);
  const cardTags = useAppStore((state) => state.cardTags);
  const [createTag, setCreateTag] = useState<{ open: boolean; cardIds: string[] }>({
    open: false,
    cardIds: [],
  });
  const [reminder, setReminderDialog] = useState<ReminderDialogState>({ open: false, cardIds: [], remindAt: null });
  const [moveCopy, setMoveCopy] = useState<MoveCopyState | null>(null);
  const cardIds = anchor?.cardIds ?? [];
  const steadyAnchor = useSteadyAnchor(anchor);
  const targets = cardIds
    .map((id) => cards[id])
    .filter((card) => card !== undefined)
    .map((card) => ({ id: card.id, status: card.status, tags: cardTags[card.id] ?? [], remindAt: card.remindAt }));
  return (
    <>
      <MenuShell
        open={anchor !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        steady={steadyAnchor}
        testId="card-menu"
        widthClass="w-60 whitespace-nowrap"
      >
        <CardMenuItems
          cardIds={cardIds}
          placementIds={anchor?.placementIds ?? []}
          targets={targets}
          onOpenCreate={() => setCreateTag({ open: true, cardIds })}
          onOpenReminder={() =>
            setReminderDialog({ open: true, cardIds, remindAt: targets.length === 1 ? (targets[0]?.remindAt ?? null) : null })
          }
          onOpenMove={(destination) => setMoveCopy({ cardIds, placementIds: anchor?.placementIds ?? [], destination })}
          onDone={onClose}
        />
      </MenuShell>
      <CreateTagDialog
        state={createTag}
        onOpenChange={(open) => setCreateTag((current) => ({ ...current, open }))}
      />
      <MoveCopyDialog state={moveCopy} onClose={() => setMoveCopy(null)} />
      <MenuReminderDialog state={reminder} onOpenChange={(open) => setReminderDialog((current) => ({ ...current, open }))} />
    </>
  );
}
