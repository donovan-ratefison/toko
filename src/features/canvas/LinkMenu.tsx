// Context menu of a link between two cards: style, label, color, delete. For the animated
// link of a running bot, an Abort item (with confirm) stops the run and cleans up (round 10).
import { useState } from "react";
import { Check } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { LinkColor, LinkStyle } from "@/domain/types";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { LINK_COLORS } from "./link-edges";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";

export interface LinkMenuAnchor {
  x: number;
  y: number;
  linkId: string;
}

const STYLES: { style: LinkStyle; label: string }[] = [
  { style: "detective", label: "Detective string" },
  { style: "arrow", label: "Arrow" },
];

const COLOR_NAMES: Record<LinkColor, string> = {
  red: "Red",
  orange: "Orange",
  amber: "Amber",
  emerald: "Emerald",
  teal: "Teal",
  blue: "Blue",
  violet: "Violet",
  zinc: "Grey",
};

export function LinkMenu({ anchor, onClose }: { anchor: LinkMenuAnchor | null; onClose(): void }) {
  const steady = useSteadyAnchor(anchor);
  const link = useAppStore((state) => state.boardLinks.find((item) => item.id === steady?.linkId));
  const runId = useAppStore((state) =>
    steady === null
      ? undefined
      : state.robotRuns.find(
          (item) => item.status === "running" && item.boardLinkIds.includes(steady.linkId),
        )?.id,
  );
  const [abortConfirm, setAbortConfirm] = useState(false);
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
      testId="link-menu"
      widthClass="w-56"
    >
      {link !== undefined && runId !== undefined && (
        <DropdownMenuItem
          data-testid="link-abort"
          className="text-destructive"
          onSelect={() => setAbortConfirm(true)}
        >
          Abort AI run
        </DropdownMenuItem>
      )}
      {link !== undefined && runId === undefined && (
        <>
          {STYLES.map(({ style, label }) => (
            <DropdownMenuItem key={style} data-testid={`link-style-${style}`} onSelect={run(() => void store().setLinkStyle(link.id, style))}>
              {label}
              {link.style === style && <Check aria-hidden className="ml-auto size-3.5" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="link-edit-label" onSelect={run(() => store().setEditingLinkLabel(link.id))}>
            {link.label === "" ? "Add label..." : "Edit label..."}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-testid="link-color">Color</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem data-testid="link-color-default" onSelect={run(() => void store().setLinkColor(link.id, null))}>
                Default
                {link.color === null && <Check aria-hidden className="ml-auto size-3.5" />}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {(Object.keys(LINK_COLORS) as LinkColor[]).map((color) => (
                <DropdownMenuItem key={color} data-testid={`link-color-${color}`} onSelect={run(() => void store().setLinkColor(link.id, color))}>
                  <span aria-hidden className="size-3 rounded-full" style={{ background: LINK_COLORS[color] }} />
                  {COLOR_NAMES[color]}
                  {link.color === color && <Check aria-hidden className="ml-auto size-3.5" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="link-delete"
            className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
            onSelect={run(() => void store().deleteLink(link.id))}
          >
            Delete link
          </DropdownMenuItem>
        </>
      )}
    </MenuShell>
    <Dialog open={abortConfirm} onOpenChange={setAbortConfirm}>
      <DialogContent data-testid="link-abort-dialog" className="sm:max-w-[420px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Abort the AI run?</DialogTitle>
          <DialogDescription className="sr-only">Stop the run and delete the answer card.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          The run stops now. The answer card and its links are deleted from the board, and the run is logged as
          cancelled.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setAbortConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            data-testid="link-abort-confirm"
            onClick={() => {
              setAbortConfirm(false);
              onClose();
              if (runId !== undefined) void store().abortRobotRun(runId);
            }}
          >
            Abort
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
