// Focus mode header: breadcrumb, status, save state, references and close (design 9.3).
import { BookOpen, Check, Copy, Minimize2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { Card } from "@/domain/types";
import { useCopyFlash } from "@/features/common/copy-flash";
import { Kbd } from "@/features/common/Kbd";
import { SaveStatus } from "@/features/common/SaveStatus";
import { StatusSelect } from "@/features/common/StatusSelect";
import { Button } from "@/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

interface FocusHeaderProps {
  card: Card;
  boardName: string;
}

export function FocusHeader({ card, boardName }: FocusHeaderProps) {
  const setStatus = useAppStore((s) => s.setStatus);
  const copyCards = useAppStore((s) => s.copyCards);
  const closeFocus = useAppStore((s) => s.closeFocus);
  const openPalette = useAppStore((s) => s.openPalette);
  const [copied, flash] = useCopyFlash();

  return (
    <div className="flex h-12 items-center gap-2 border-b border-border px-4">
      <p className="min-w-0 truncate text-sm">
        <span className="text-muted-foreground">{boardName}</span>
        <span className="mx-1.5 text-muted-foreground">/</span>
        <span className="font-medium">{card.title === "" ? "Untitled" : card.title}</span>
      </p>
      <StatusSelect value={card.status} onChange={(status) => void setStatus([card.id], status)} />
      <div className="ml-auto flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Add reference prompt"
              data-testid="focus-add-reference"
              onClick={() => openPalette("reference")}
            >
              <BookOpen />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Add reference
            <Kbd>Ctrl K</Kbd>
          </TooltipContent>
        </Tooltip>
        <SaveStatus />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Copy card"
              onClick={() => {
                void copyCards([card.id]);
                flash();
              }}
            >
              {copied ? <Check className="text-green-600 dark:text-green-400" /> : <Copy />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{copied ? "Copied" : "Copy card"}</TooltipContent>
        </Tooltip>
        <Button
          variant="outline"
          size="sm"
          aria-label="Close focus mode"
          data-testid="focus-close"
          onClick={closeFocus}
        >
          <Minimize2 />
          <Kbd>Esc</Kbd>
        </Button>
      </div>
    </div>
  );
}
