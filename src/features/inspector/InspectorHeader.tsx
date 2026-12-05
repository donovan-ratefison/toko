// Inspector header: status select and card actions (design 9.2).
import { Check, Copy, Maximize2, MoreHorizontal, PictureInPicture2, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { StatusSelect } from "@/features/common/StatusSelect";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

interface InspectorHeaderProps {
  card: Card;
  /** "library": no focus mode and no duplicate, both need the card on the current board. */
  variant?: "board" | "library";
  onClose?: () => void;
}

function HeaderIconButton(props: {
  label: string;
  tooltip: string;
  testid: string;
  onClick: () => void;
  icon: LucideIcon;
  iconClassName?: string;
  children?: ReactNode;
}) {
  const Icon = props.icon;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={props.label}
          data-testid={props.testid}
          onClick={props.onClick}
        >
          <Icon className={props.iconClassName} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{props.tooltip}</TooltipContent>
    </Tooltip>
  );
}

function MoreMenu({ card, library }: { card: Card; library: boolean }) {
  const duplicateCards = useAppStore((s) => s.duplicateCards);
  const archiveCards = useAppStore((s) => s.archiveCards);
  const restoreCards = useAppStore((s) => s.restoreCards);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="More card actions"
          data-testid="inspector-more"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!library && (
          <DropdownMenuItem data-testid="inspector-center-on-board" onSelect={() => useAppStore.getState().centerOnBoard(card.id)}>
            Center on board
          </DropdownMenuItem>
        )}
        {!library && (
          <DropdownMenuItem onSelect={() => void duplicateCards([card.id])}>
            Duplicate
          </DropdownMenuItem>
        )}
        {card.status === "archived" ? (
          <DropdownMenuItem onSelect={() => void restoreCards([card.id])}>
            Restore
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => void archiveCards([card.id])}>
            Archive
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          data-testid="inspector-delete"
          className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
          onSelect={() => {
            const state = useAppStore.getState();
            // The library has no board context: delete directly. On a board, ask first.
            if (library) void state.deleteCards([card.id]);
            else state.requestDelete([card.id], state.placements.filter((placement) => placement.cardId === card.id).map((placement) => placement.id));
          }}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function InspectorHeader({ card, variant = "board", onClose }: InspectorHeaderProps) {
  const setStatus = useAppStore((s) => s.setStatus);
  const copyCards = useAppStore((s) => s.copyCards);
  const openFocus = useAppStore((s) => s.openFocus);
  const closeInspector = useAppStore((s) => s.closeInspector);
  const [copied, flash] = useCopyFlash();

  return (
    <div className="flex items-center gap-1 px-4 pt-3">
      <StatusSelect value={card.status} onChange={(status) => void setStatus([card.id], status)} />
      <div className="ml-auto flex items-center gap-1">
        <HeaderIconButton
          label="Copy card"
          tooltip={copied ? "Copied" : "Copy card"}
          testid="inspector-copy"
          onClick={() => {
            void copyCards([card.id]);
            flash();
          }}
          icon={copied ? Check : Copy}
          iconClassName={copied ? "text-green-600 dark:text-green-400" : undefined}
        />
        {variant === "board" && (
          <HeaderIconButton
            label="Focus mode"
            tooltip="Focus mode (F)"
            testid="inspector-focus"
            onClick={() => openFocus(card.id)}
            icon={Maximize2}
          />
        )}
        <HeaderIconButton
          label="Pop out"
          tooltip="Pop out: keep editing on other pages"
          testid="inspector-popout"
          onClick={() => {
            useAppStore.getState().openFloating(card.id);
            (onClose ?? closeInspector)();
          }}
          icon={PictureInPicture2}
        />
        <MoreMenu card={card} library={variant === "library"} />
        <HeaderIconButton
          label="Close inspector"
          tooltip="Close inspector"
          testid="inspector-close"
          onClick={onClose ?? closeInspector}
          icon={X}
        />
      </div>
    </div>
  );
}
