// Context menu of a stack (change card-stacks, mockup S5): Expand, Show, Hand off conversation, Archive all.
import { Archive, Check, Eye, Forward, UnfoldHorizontal } from "lucide-react";
import { drawnStacks } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { StackShow } from "@/domain/stacks";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { useHerdrAvailable } from "@/features/herdr/use-herdr-available";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { SHOW_LABELS, cardCount } from "./StackNode";

export interface StackMenuAnchor {
  x: number;
  y: number;
  stackId: string;
}

export function StackMenu({ anchor, onClose }: { anchor: StackMenuAnchor | null; onClose: () => void }) {
  const steadyAnchor = useSteadyAnchor(anchor);
  const herdr = useHerdrAvailable();
  const view = useAppStore((state) => (anchor === null ? undefined : drawnStacks(state).find((item) => item.stack.id === anchor.stackId)));
  const run = (action: () => Promise<void>) => {
    void action();
    onClose();
  };
  return (
    <MenuShell
      open={anchor !== null && view !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      steady={steadyAnchor}
      testId="stack-menu"
      widthClass="w-60"
    >
      {view !== undefined && (
        <>
          <DropdownMenuItem data-testid="stack-menu-expand" onSelect={() => run(() => useAppStore.getState().expandStack(view.stack.id))}>
            <UnfoldHorizontal />
            Expand
            <span className="ml-auto text-xs text-muted-foreground">Double-click</span>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-testid="stack-menu-show">
              <Eye aria-hidden />
              <span className="flex-1">Show</span>
              <span className="text-xs text-muted-foreground">{SHOW_LABELS[view.stack.show]}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent aria-label="Shown card">
              {(Object.keys(SHOW_LABELS) as StackShow[]).map((show) => (
                <DropdownMenuItem
                  key={show}
                  role="menuitemradio"
                  aria-checked={view.stack.show === show}
                  data-testid={`stack-menu-show-${show}`}
                  onSelect={() => run(() => useAppStore.getState().setStackShow(view.stack.id, show))}
                >
                  {view.stack.show === show ? <Check /> : <span aria-hidden className="size-4" />}
                  {SHOW_LABELS[show]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          {herdr && (
            <>
              <DropdownMenuItem data-testid="stack-menu-handoff" onSelect={() => run(() => useAppStore.getState().handOffStack(view.stack.id))}>
                <Forward />
                Hand off conversation...
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem data-testid="stack-menu-archive" onSelect={() => run(() => useAppStore.getState().archiveStack(view.stack.id))}>
            <Archive />
            Archive all
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">{cardCount(view.memberIds.length)}</span>
          </DropdownMenuItem>
        </>
      )}
    </MenuShell>
  );
}
