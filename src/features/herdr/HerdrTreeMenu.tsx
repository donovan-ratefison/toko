// Manage Herdr from the sidebar (change herdr-round-2, P3): the menu of each level of the tree (host, workspace,
// tab, pane), the hover buttons and the inline rename. One menu for the sidebar: a right click opens it at the
// pointer, the "..." button opens it under the button.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, MoreHorizontal, Pencil, Plus, ScrollText, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { HerdrPane, HerdrTab, HerdrWorkspace } from "@/domain/herdr";
import { ColorPicker } from "@/features/common/ColorPicker";
import { isDirectHost, isHcHost, paneName } from "@/herdr/view";
import { cn } from "@/lib/utils";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { AgentActions, hasAgentActions } from "./AgentActions";
import { useAgentColor } from "./agent-color";

/** An item of the tree. A workspace that shows its panes directly has its one visible tab: its menu also has
 * New agent. */
export type TreeTarget =
  | { level: "host"; hostId: string }
  | { level: "workspace"; hostId: string; workspace: HerdrWorkspace; tab: HerdrTab | null }
  | { level: "tab"; hostId: string; tab: HerdrTab }
  | { level: "pane"; hostId: string; pane: HerdrPane };

/** A workspace, a tab or a pane: the items that have a name and a close. */
export type NamedTarget = Exclude<TreeTarget, { level: "host" }>;

export function targetId(target: NamedTarget): string {
  return target.level === "workspace" ? target.workspace.id : target.level === "tab" ? target.tab.id : target.pane.id;
}

/** The shown name: the label of a workspace or a tab, the paneName of a pane. */
export function targetName(target: NamedTarget): string {
  return target.level === "workspace" ? target.workspace.label : target.level === "tab" ? target.tab.label : paneName(target.pane);
}

/** Key of the item in rename: "<hostId>|<level>|<id>". */
export function renameKey(target: NamedTarget): string {
  return `${target.hostId}|${target.level}|${targetId(target)}`;
}

export interface TreeControl {
  openMenu(target: TreeTarget, at: { x: number; y: number }): void;
  /** renameKey of the item in rename, or null. */
  renaming: string | null;
  rename(target: NamedTarget | null): void;
  /** Opens the New workspace dialog (no workspace) or the New tab dialog. */
  create(hostId: string, workspace?: HerdrWorkspace): void;
  /** Opens the close confirmation. */
  close(target: NamedTarget): void;
}

export const TreeControlContext = createContext<TreeControl | null>(null);

export function useTreeControl(): TreeControl {
  const control = useContext(TreeControlContext);
  if (control === null) throw new Error("useTreeControl needs TreeControlContext.");
  return control;
}

/** Opens the New agent dialog without a card, with the place preset to a split of the tab. */
export function newAgentIn(hostId: string, tab: HerdrTab): void {
  useAppStore.getState().requestNewAgent(null, { hostId, tabId: tab.id });
}

/** The right click handler of a row or a header: the tree menu at the pointer. */
export function useContextMenu(target: TreeTarget | null): (event: React.MouseEvent) => void {
  const { openMenu } = useTreeControl();
  return (event) => {
    event.preventDefault();
    if (target !== null) openMenu(target, { x: event.clientX, y: event.clientY });
  };
}

/** The small icon button of a row or a header: 20 px, muted, in the flow. */
export function RowAction({
  label,
  testId,
  icon: Icon,
  onClick,
}: {
  label: string;
  testId: string;
  icon: React.ComponentType<{ "aria-hidden"?: boolean; className?: string }>;
  onClick(event: React.MouseEvent<HTMLButtonElement>): void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid={testId}
          onClick={onClick}
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon aria-hidden className="size-3" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The "..." button: the tree menu under the button. */
export function MoreAction({ target }: { target: TreeTarget }) {
  const { openMenu } = useTreeControl();
  return (
    <RowAction
      label="More actions"
      testId="herdr-more"
      icon={MoreHorizontal}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        openMenu(target, { x: rect.left, y: rect.bottom });
      }}
    />
  );
}

/** The "+" and "..." buttons of a header. They keep their room and show on hover or focus. */
export function HeaderActions({ target, addLabel, onAdd }: { target: TreeTarget; addLabel: string; onAdd(): void }) {
  return (
    <div className="flex shrink-0 gap-0.5 opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100">
      <RowAction label={addLabel} testId="herdr-add" icon={Plus} onClick={onAdd} />
      <MoreAction target={target} />
    </div>
  );
}

/** The name in an input: Enter or a blur saves, Escape cancels. onDone gets the text, or null on a cancel. */
export function RenameInput({ value, label, onDone, className }: { value: string; label: string; onDone(text: string | null): void; className?: string }) {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  // Enter, then the blur of the removed input: one end only.
  const ended = useRef(false);
  const end = (result: string | null) => {
    if (ended.current) return;
    ended.current = true;
    onDone(result);
  };
  // The Rename item of the menu mounts the input while the menu is still open and keeps the focus in it: the
  // focus waits for the menu to close.
  useEffect(() => {
    const timer = setTimeout(() => {
      ref.current?.focus();
      ref.current?.select();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <input
      ref={ref}
      value={text}
      aria-label={label}
      data-testid="herdr-rename-input"
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => end(text)}
      onKeyDown={(event) => {
        // The keys stay in the input: Escape must not clear the filter or close a panel.
        event.stopPropagation();
        if (event.key === "Enter") end(text);
        if (event.key === "Escape") end(null);
      }}
      className={cn(
        "h-5 min-w-0 flex-1 rounded border border-input bg-background px-1 font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    />
  );
}

/** Saves a rename when the name changed. The store checks the name and shows a toast on an error. */
export function saveRename(target: NamedTarget, text: string | null): void {
  if (text === null || text.trim() === targetName(target)) return;
  void useAppStore.getState().changeHerdr(target.hostId, { kind: "rename", level: target.level, id: targetId(target), label: text });
}

function PaneColorSub({ hostId, paneId, onDone }: { hostId: string; paneId: string; onDone(): void }) {
  const color = useAgentColor(hostId, paneId);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="herdr-menu-color">Color</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="p-1" data-testid="herdr-menu-color-picker">
        <ColorPicker
          value={color}
          allowNone={false}
          onChange={(next) => {
            if (next !== null) useAppStore.getState().setAgentColor(hostId, paneId, next);
            onDone();
          }}
        />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

const CLOSE_LABEL: Record<NamedTarget["level"], string> = {
  workspace: "Close workspace...",
  tab: "Close tab...",
  pane: "Close...",
};

/** The items of the tree menu for one target. onDone closes the menu (the Color choice). A host of Herdr 2 (change
 * herdr2) has no layout: New space (in the Herdr app) and New agent, no New tab, Rename, Show in Herdr, and only a pane
 * has Close. The direct host (change direct-agents): New agent only; an agent has Rename and Remove, no Show in Herdr. */
export function TreeMenuItems({ target, onDone }: { target: TreeTarget; onDone(): void }) {
  const control = useTreeControl();
  const { hostId } = target;
  const hc = isHcHost(hostId);
  const direct = isDirectHost(hostId);
  if (target.level === "host" && direct) {
    return (
      <DropdownMenuItem data-testid="herdr-menu-new-agent" onSelect={() => useAppStore.getState().requestNewAgent(null, { hostId })}>
        <Plus />
        New agent...
      </DropdownMenuItem>
    );
  }
  if (target.level === "host") {
    return (
      <>
        <DropdownMenuItem data-testid="herdr-menu-new-workspace" onSelect={() => control.create(hostId)}>
          <Plus />
          {hc ? "New space..." : "New workspace..."}
        </DropdownMenuItem>
        {hc && (
          <DropdownMenuItem data-testid="herdr-menu-new-agent" onSelect={() => useAppStore.getState().requestNewAgent(null, { hostId })}>
            <Plus />
            New agent...
          </DropdownMenuItem>
        )}
      </>
    );
  }
  const tab = target.level === "workspace" ? target.tab : target.level === "tab" ? target.tab : null;
  const pane = target.level === "pane" ? target.pane : null;
  return (
    <>
      {target.level === "workspace" && !hc && (
        <DropdownMenuItem data-testid="herdr-menu-new-tab" onSelect={() => control.create(hostId, target.workspace)}>
          <Plus />
          New tab...
        </DropdownMenuItem>
      )}
      {tab !== null && (
        <DropdownMenuItem data-testid="herdr-menu-new-agent" onSelect={() => newAgentIn(hostId, tab)}>
          <Plus />
          New agent...
        </DropdownMenuItem>
      )}
      {pane !== null && pane.agent !== null && (
        <DropdownMenuItem
          data-testid="herdr-menu-duplicate"
          onSelect={() => void useAppStore.getState().requestDuplicateAgent(hostId, pane.id)}
        >
          <Copy />
          Duplicate agent...
        </DropdownMenuItem>
      )}
      {pane === null && !hc && <DropdownMenuSeparator />}
      {!hc && (
        <DropdownMenuItem data-testid="herdr-menu-rename" onSelect={() => control.rename(target)}>
          <Pencil />
          Rename
        </DropdownMenuItem>
      )}
      {pane !== null && pane.agent !== null && <PaneColorSub hostId={hostId} paneId={pane.id} onDone={onDone} />}
      {pane !== null && (
        <>
          {/* A plain terminal of Herdr 2 has no item above Show output. */}
          {(!hc || pane.agent !== null) && <DropdownMenuSeparator />}
          <DropdownMenuItem data-testid="herdr-menu-show-output" onSelect={() => useAppStore.getState().openTerminalPreview(hostId, pane.id)}>
            <ScrollText />
            Show output
          </DropdownMenuItem>
          {!hc && !direct && (
            <DropdownMenuItem data-testid="herdr-menu-show-in-herdr" onSelect={() => void useAppStore.getState().showInHerdr(hostId, pane.id)}>
              <ExternalLink />
              Show in Herdr
            </DropdownMenuItem>
          )}
        </>
      )}
      {pane !== null && hasAgentActions(pane) && (
        <>
          <DropdownMenuSeparator />
          <AgentActions hostId={hostId} pane={pane} />
        </>
      )}
      {(!hc || pane !== null) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="herdr-menu-close" variant="destructive" onSelect={() => control.close(target)}>
            <X />
            {direct ? "Remove..." : CLOSE_LABEL[target.level]}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
