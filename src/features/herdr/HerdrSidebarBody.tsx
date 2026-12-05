// Agents tab of the left sidebar: the agents and terminals of each host, with their state
// (change herdr-integration, design 5.1). A row drags onto a card to send it (design 5.2).
// Tree: host > workspace > tab > panes. A workspace with one visible tab shows its panes directly.
// The Agents tab (change agents-tab) shows the hosts of Herdr, then the hosts of Herdr 2 (without the layout
// actions), with one filter for both. Change direct-agents: the direct host first, a flat list of its agents.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  GripVertical,
  Laptop,
  ListOrdered,
  MessageCircleQuestion,
  ScrollText,
  Search,
  Server,
} from "lucide-react";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import {
  HC_LOCAL_HOST_ID,
  LOCAL_HOST_ID,
  type HerdrHostState as HostState,
  type HerdrPane,
  type HerdrPaneScope,
  type HerdrSnapshot,
  type HerdrTab,
  type HerdrWorkspace,
} from "@/domain/herdr";
import {
  directAvailable,
  directHostIds,
  folderName,
  groupPanes,
  hcAvailable,
  hcHostIds,
  herdr1Available,
  herdr1HostIds,
  hostShortLabel,
  isDirectHost,
  isHcHost,
  isHerdr1Host,
  paneMatches,
  paneName,
  shortPath,
} from "@/herdr/view";
import { paneQueue } from "@/herdr/queue";
import { CARD_SURFACE_CLASS } from "@/features/common/surface-colors";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { ScrollArea } from "@/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { cn } from "@/lib/utils";
import { StatusChip, StatusDot, paneState } from "./status";
import { AgentQuestionPanel } from "./AgentQuestionPanel";
import { HerdrHostState } from "./HerdrHostState";
import { useAgentDrag, type AgentDrag, type AgentDragItem } from "./use-agent-drag";
import { useAgentColor } from "./agent-color";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import {
  HeaderActions,
  MoreAction,
  RenameInput,
  RowAction,
  TreeControlContext,
  TreeMenuItems,
  newAgentIn,
  renameKey,
  saveRename,
  targetName,
  useContextMenu,
  useTreeControl,
  type NamedTarget,
  type TreeControl,
  type TreeTarget,
} from "./HerdrTreeMenu";
import { CloseHerdrDialog, NewPlaceDialog, type PlaceRequest } from "./HerdrTreeDialogs";

/** Bold part and muted part of a pane: the agent kind and the pane name (only the kind when they are equal),
 * or the name alone for a plain terminal. Used by the rows, the drag ghost and the terminal preview. */
export function paneTitle(pane: HerdrPane): { kind: string; name: string } {
  return titleOf(pane.agent, paneName(pane));
}

export function titleOf(agent: string | null, name: string): { kind: string; name: string } {
  if (agent === null) return { kind: name, name: "" };
  return { kind: agent, name: name === agent ? "" : name };
}

function dragLabel(pane: HerdrPane): string {
  const { kind, name } = paneTitle(pane);
  return name === "" ? kind : `${kind} · ${name}`;
}

function HostStatus({ hostId, state }: { hostId: string; state: HostState | undefined }) {
  if (state?.kind === "live") {
    return (
      <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-muted-foreground">
        <span aria-hidden className="size-2 rounded-full bg-emerald-500" />
        {hostId === LOCAL_HOST_ID || !isHerdr1Host(hostId) ? "Live" : "SSH · every 5 s"}
      </span>
    );
  }
  if (state === undefined || state.kind === "connecting") {
    return <span className="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground">Connecting</span>;
  }
  return null;
}

/** The number of queued sends of an agent, with a click that opens its Queue tab (H34). A button: the row
 * starts no drag and opens no preview on it. */
function QueueBadge({ hostId, paneId }: { hostId: string; paneId: string }) {
  const count = useAppStore((s) => paneQueue(s.herdrQueue, hostId, paneId).length);
  const openAgentQueue = useAppStore((s) => s.openAgentQueue);
  if (count === 0) return null;
  const label = `${count} ${count === 1 ? "send" : "sends"} queued. Click to open the queue.`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid="herdr-queue-badge"
          onClick={() => openAgentQueue(hostId, paneId)}
          className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded border border-border bg-background px-1 text-[11px] font-medium tabular-nums text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ListOrdered aria-hidden className="size-3" />
          {count}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function PaneRow({
  hostId,
  pane,
  dragging,
  lit,
  onPointerDown,
}: {
  hostId: string;
  pane: HerdrPane;
  dragging: boolean;
  /** Shown by a reveal (H32): a ring for 2 s. */
  lit: boolean;
  onPointerDown(event: React.PointerEvent<HTMLElement>, item: AgentDragItem): void;
}) {
  const openTerminalPreview = useAppStore((s) => s.openTerminalPreview);
  const showInHerdr = useAppStore((s) => s.showInHerdr);
  const control = useTreeControl();
  const state = paneState(pane);
  const blocked = state === "blocked";
  const { kind, name: fullName } = paneTitle(pane);
  // An agent name equal to the folder of line 2 does not show twice: line 1 shows the kind only.
  const name = pane.agent !== null && fullName === folderName(pane.cwd) ? "" : fullName;
  const color = useAgentColor(hostId, pane.id);
  const target: NamedTarget = { level: "pane", hostId, pane };
  const onContextMenu = useContextMenu(target);
  const [answering, setAnswering] = useState(false);
  // The agent no longer waits (an answer here or in the terminal): the dialog closes and does not open again at
  // the next block.
  if (answering && !blocked) setAnswering(false);
  return (
    <>
      <div
        data-testid="herdr-pane-row"
        data-pane-id={pane.id}
        data-status={state}
        data-color={color ?? undefined}
        data-lit={lit || undefined}
        // Not in the Tab order: a reveal gives it the focus.
        tabIndex={-1}
        onPointerDown={(event) => onPointerDown(event, { hostId, paneId: pane.id, label: dragLabel(pane) })}
        // Double click: same as Show output. A press without a move starts no drag. The row buttons and the
        // rename input keep their action.
        onDoubleClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button, input") !== null) return;
          openTerminalPreview(hostId, pane.id);
        }}
        // Right click: the menu of the pane (rename, color, show, close).
        onContextMenu={onContextMenu}
        className={cn(
          "group/row flex cursor-grab touch-none select-none flex-col gap-1 rounded-md border border-border px-2.5 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          // The agent color is the background. A blocked agent keeps its amber border on it.
          color !== null ? CARD_SURFACE_CLASS[color] : blocked ? "bg-amber-500/5" : "bg-background",
          blocked && "border-amber-500/40",
          dragging && "border-dashed opacity-50",
          lit && "ring-2 ring-ring",
        )}
      >
        <div className="flex h-5 min-w-0 items-center gap-2 text-[13px]" title={dragLabel(pane)}>
          <StatusDot state={state} />
          {control.renaming === renameKey(target) ? (
            <RenameInput
              value={paneName(pane)}
              label={`Rename ${paneName(pane)}`}
              onDone={(text) => {
                control.rename(null);
                saveRename(target, text);
              }}
            />
          ) : (
            <>
              {/* Long names truncate, the muted name first; the chip always stays whole on the right. */}
              <span className="min-w-0 max-w-[70%] shrink-0 truncate font-medium">{kind}</span>
              {name !== "" && <span className="min-w-0 truncate text-muted-foreground">{name}</span>}
            </>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <StatusChip state={state} />
          </div>
        </div>
        {/* Line 2: the folder, then the actions in the flow. They take their room at all times, so the row
            height does not change on hover. */}
        <div className="flex min-w-0 items-center gap-1 pl-4">
          <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">{shortPath(pane.cwd)}</p>
          {/* On line 2, so that the kind and the name of line 1 keep their room in a narrow sidebar. */}
          {pane.agent !== null && <QueueBadge hostId={hostId} paneId={pane.id} />}
          <div
            className={cn(
              "flex shrink-0 gap-0.5",
              !blocked && "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100",
            )}
          >
            {blocked && (
              <RowAction
                label="Answer the agent"
                testId="herdr-answer"
                icon={MessageCircleQuestion}
                onClick={() => setAnswering(true)}
              />
            )}
            <RowAction
              label="Show output"
              testId="herdr-show-output"
              icon={ScrollText}
              onClick={() => openTerminalPreview(hostId, pane.id)}
            />
            {/* Herdr 2: the Herdr app owns the layout, Toko can't show a terminal in it. A direct agent has no terminal. */}
            {isHerdr1Host(hostId) && (
              <RowAction
                label="Show in Herdr"
                testId="herdr-show-in-herdr"
                icon={ExternalLink}
                onClick={() => void showInHerdr(hostId, pane.id)}
              />
            )}
            <MoreAction target={target} />
          </div>
        </div>
      </div>
      {/* Out of the row: the events of the dialog do not start a drag of the row. */}
      <Dialog open={answering} onOpenChange={setAnswering}>
        <DialogContent data-testid="herdr-answer-dialog" className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="pr-6">Answer {paneName(pane)}</DialogTitle>
            <DialogDescription className="sr-only">Pick an option or type a custom answer.</DialogDescription>
          </DialogHeader>
          <AgentQuestionPanel
            hostId={hostId}
            paneId={pane.id}
            agentLabel={dragLabel(pane)}
            onAnswered={() => setAnswering(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

type DragProps = {
  hostId: string;
  drag: AgentDrag | null;
  /** "<hostId>|<paneId>" of the row shown by a reveal, else null. */
  lit: string | null;
  onPointerDown(event: React.PointerEvent<HTMLElement>, item: AgentDragItem): void;
};

interface WorkspaceGroup {
  workspace: HerdrWorkspace;
  tabs: { tab: HerdrTab; panes: HerdrPane[] }[];
}

/** The pane is in the scope: agents, plain terminals, or all. */
function inScope(pane: HerdrPane, scope: HerdrPaneScope): boolean {
  return scope === "all" || (scope === "agents") === (pane.agent !== null);
}

/** The groupPanes groups in a workspace tree, with only the panes in the scope that match the filter.
 * Tabs and workspaces without a pane are dropped. */
function visibleTree(snapshot: HerdrSnapshot, scope: HerdrPaneScope, filter: string): WorkspaceGroup[] {
  const tree: WorkspaceGroup[] = [];
  for (const group of groupPanes(snapshot)) {
    const place = `${group.workspace.label} / ${group.tab.label}`;
    const panes = group.panes.filter(
      (pane) => inScope(pane, scope) && paneMatches(pane, place, filter),
    );
    if (panes.length === 0) continue;
    const last = tree.at(-1);
    if (last?.workspace.id === group.workspace.id) last.tabs.push({ tab: group.tab, panes });
    else tree.push({ workspace: group.workspace, tabs: [{ tab: group.tab, panes }] });
  }
  return tree;
}

/** Same colors as StatusChip (status.tsx), with a count. */
const SUMMARY: Record<"blocked" | "working" | "done", string> = {
  blocked: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  working: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  done: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

/** "1 blocked", "2 working", "1 done": the useful states of a folded host, workspace or tab. */
function Summary({ panes, className }: { panes: HerdrPane[]; className?: string }) {
  return (
    <span className={cn("flex shrink-0 gap-1", className)}>
      {(Object.keys(SUMMARY) as (keyof typeof SUMMARY)[]).map((state) => {
        const count = panes.filter((pane) => paneState(pane) === state).length;
        if (count === 0) return null;
        return (
          <span
            key={state}
            data-testid="herdr-summary-chip"
            data-state={state}
            className={cn(
              "inline-flex h-4 items-center whitespace-nowrap rounded px-1 text-[10px] font-medium tabular-nums",
              SUMMARY[state],
            )}
          >
            {count} {state}
          </span>
        );
      })}
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return <ChevronRight aria-hidden className={cn("size-3 shrink-0 text-muted-foreground", open && "rotate-90")} />;
}

const TOGGLE =
  "flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap rounded px-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent";

/** A header of the tree: the toggle (or the rename input), then the hover buttons. A right click opens the menu. */
function HeaderRow({
  target,
  add,
  children,
}: {
  target: TreeTarget | null;
  /** The "+" button. */
  add: { label: string; run(): void };
  children: React.ReactNode;
}) {
  const onContextMenu = useContextMenu(target);
  return (
    <div className="group/head flex min-w-0 items-center gap-0.5" onContextMenu={onContextMenu}>
      {children}
      {target !== null && <HeaderActions target={target} addLabel={add.label} onAdd={add.run} />}
    </div>
  );
}

type FamilyId = "direct" | "herdr1" | "herdr2";
type Family = { id: FamilyId; label: string; hostIds: string[] };

/** The tint of each integration when several show. Full class names, so that Tailwind finds them. */
const FAMILY_TINT: Record<FamilyId, { text: string; band: string; rail: string; dot: string }> = {
  direct: { text: "text-muted-foreground", band: "bg-muted", rail: "bg-muted-foreground/40", dot: "bg-muted-foreground/40" },
  herdr1: { text: "text-violet-700 dark:text-violet-300", band: "bg-violet-500/10", rail: "bg-violet-500/50", dot: "bg-violet-500" },
  herdr2: { text: "text-teal-700 dark:text-teal-300", band: "bg-teal-500/10", rail: "bg-teal-500/50", dot: "bg-teal-500" },
};

/** The header of a section: a tinted band that sticks at the top of the list. The opaque sidebar background under
 * the band hides the rows that scroll under it. */
function FamilyBand({ family, children }: { family: Family; children: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-10 bg-background">
      {/* The child (the host header or the section toggle) takes the whole band. */}
      <div className={cn("flex min-w-0 items-center rounded-md [&>*]:flex-1", FAMILY_TINT[family.id].band)}>{children}</div>
    </div>
  );
}

/** The content of a section toggle: the label of the integration, the number of visible panes, and their states
 * when folded. The children show on the right (the state of the host). */
function FamilyTitle({
  family,
  open,
  panes,
  children,
}: {
  family: Family;
  open: boolean;
  panes: HerdrPane[];
  children?: React.ReactNode;
}) {
  const tint = FAMILY_TINT[family.id];
  return (
    <>
      <Chevron open={open} />
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", tint.dot)} />
      <span
        data-testid="herdr-family-label"
        className={cn("min-w-0 truncate text-[11px] font-semibold uppercase tracking-wide", tint.text)}
      >
        {family.label}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">
        {panes.length > 0 && (
          <span data-testid="herdr-family-count" className="text-[11px] tabular-nums text-muted-foreground">
            {panes.length}
          </span>
        )}
        {!open && <Summary panes={panes} />}
        {children}
      </span>
    </>
  );
}

/** The header of a workspace or a tab in rename: the place of the toggle, with the input. */
function RenameHeader({ target, open, className }: { target: NamedTarget; open: boolean; className: string }) {
  const control = useTreeControl();
  return (
    <div className={cn("flex min-w-0 flex-1 items-center gap-1 px-1", className)}>
      <Chevron open={open} />
      <RenameInput
        value={targetName(target)}
        label={`Rename ${targetName(target)}`}
        onDone={(text) => {
          control.rename(null);
          saveRename(target, text);
        }}
      />
    </div>
  );
}

function PaneRows({ hostId, drag, lit, onPointerDown, panes }: DragProps & { panes: HerdrPane[] }) {
  return panes.map((pane) => (
    <PaneRow
      key={pane.id}
      hostId={hostId}
      pane={pane}
      dragging={drag?.item.hostId === hostId && drag.item.paneId === pane.id}
      lit={lit === `${hostId}|${pane.id}`}
      onPointerDown={onPointerDown}
    />
  ));
}

type Folds = { isOpen(key: string): boolean; toggle(key: string): void };

function LivePanes({
  snapshot,
  filter,
  isOpen,
  toggle,
  ...dragProps
}: DragProps & Folds & { snapshot: HerdrSnapshot; filter: string }) {
  const { hostId } = dragProps;
  const paneScope = useAppStore((s) => s.settings.herdr.paneScope);
  const control = useTreeControl();
  if (snapshot.panes.length === 0) {
    return (
      <p className="pl-1 text-xs text-muted-foreground">
        {isDirectHost(hostId) ? "No direct agent yet. Add one with New agent." : "No terminals on this host."}
      </p>
    );
  }
  const filtering = filter.trim() !== "";
  const tree = visibleTree(snapshot, paneScope, filter);
  // Change direct-agents: no workspace and no tab, the agents as a flat list.
  if (isDirectHost(hostId) && tree.length > 0) return <PaneRows {...dragProps} panes={tree.flatMap((ws) => ws.tabs.flatMap((group) => group.panes))} />;
  if (tree.length === 0) {
    return (
      <p className="pl-1 text-xs text-muted-foreground">
        {filtering ? "No match." : paneScope === "terminals" ? "No plain terminals on this host." : "No agents on this host."}
      </p>
    );
  }
  return tree.map(({ workspace, tabs }) => {
    const wsKey = `${hostId}|ws|${workspace.id}`;
    const wsOpen = isOpen(wsKey);
    const panes = tabs.flatMap((group) => group.panes);
    // One visible tab: its panes show under the workspace, and its New agent is in the workspace menu. Herdr 2 has
    // no tabs to make: the workspace (a space) always has New agent, and each of its tabs gives the same space.
    const hc = isHcHost(hostId);
    const wsTab = tabs.length === 1 || hc ? tabs[0]!.tab : null;
    const wsTarget: NamedTarget = { level: "workspace", hostId, workspace, tab: wsTab };
    const add =
      hc && wsTab !== null
        ? { label: "New agent", run: () => newAgentIn(hostId, wsTab) }
        : { label: "New tab", run: () => control.create(hostId, workspace) };
    return (
      <div key={workspace.id} className="flex flex-col gap-1.5">
        <HeaderRow target={wsTarget} add={add}>
          {control.renaming === renameKey(wsTarget) ? (
            <RenameHeader target={wsTarget} open={wsOpen} className="h-6 text-xs" />
          ) : (
            <button
              type="button"
              data-testid="herdr-workspace"
              data-workspace-id={workspace.id}
              aria-expanded={wsOpen}
              disabled={filtering}
              onClick={() => toggle(wsKey)}
              className={cn(TOGGLE, "h-6 text-xs")}
            >
              <Chevron open={wsOpen} />
              <span className="min-w-0 truncate font-medium">{workspace.label}</span>
              <span className="ml-auto shrink-0 pl-1 text-[11px] tabular-nums text-muted-foreground">{panes.length}</span>
              {!wsOpen && <Summary panes={panes} />}
            </button>
          )}
        </HeaderRow>
        {wsOpen && (
          <div className="flex flex-col gap-1.5 pl-2">
            {tabs.length === 1 ? (
              <PaneRows {...dragProps} panes={panes} />
            ) : (
              tabs.map(({ tab, panes: tabPanes }) => {
                const tabKey = `${hostId}|tab|${tab.id}`;
                const tabOpen = isOpen(tabKey);
                const tabTarget: NamedTarget = { level: "tab", hostId, tab };
                return (
                  <div key={tab.id} className="flex flex-col gap-1.5">
                    <HeaderRow target={tabTarget} add={{ label: "New agent", run: () => newAgentIn(hostId, tab) }}>
                      {control.renaming === renameKey(tabTarget) ? (
                        <RenameHeader target={tabTarget} open={tabOpen} className="h-5 text-[11px]" />
                      ) : (
                        <button
                          type="button"
                          data-testid="herdr-tab"
                          data-tab-id={tab.id}
                          aria-expanded={tabOpen}
                          disabled={filtering}
                          onClick={() => toggle(tabKey)}
                          className={cn(TOGGLE, "h-5 text-[11px] text-muted-foreground")}
                        >
                          <Chevron open={tabOpen} />
                          <span className="min-w-0 truncate">{tab.label}</span>
                          {!tabOpen && <Summary panes={tabPanes} className="ml-auto pl-1" />}
                        </button>
                      )}
                    </HeaderRow>
                    {tabOpen && (
                      <div className="flex flex-col gap-1.5 pl-2">
                        <PaneRows {...dragProps} panes={tabPanes} />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  });
}

const SCOPES: { scope: HerdrPaneScope; label: string; filter: string }[] = [
  { scope: "agents", label: "Agents", filter: "Filter agents" },
  { scope: "terminals", label: "Terminals", filter: "Filter terminals" },
  { scope: "all", label: "All", filter: "Filter all" },
];

/** "Agents | Terminals | All" (H34), each with its number of panes on all live hosts of the tab. */
function ScopeSwitch({ hostIds }: { hostIds: string[] }) {
  const herdr = useAppStore((s) => s.settings.herdr);
  const setSettings = useAppStore((s) => s.setSettings);
  const hosts = useAppStore((s) => s.herdrHosts);
  const panes = hostIds.flatMap((hostId) => {
    const state = hosts[hostId];
    return state?.kind === "live" ? state.snapshot.panes : [];
  });
  return (
    <div role="group" aria-label="Panes to show" className="@container flex h-8 min-w-0 flex-1 rounded-md border border-border p-0.5">
      {SCOPES.map(({ scope, label }) => {
        const active = herdr.paneScope === scope;
        const count = panes.filter((pane) => inScope(pane, scope)).length;
        return (
          <button
            key={scope}
            type="button"
            data-testid={`herdr-scope-${scope}`}
            aria-pressed={active}
            title={`${label}: ${count}`}
            onClick={() => setSettings({ herdr: { ...herdr, paneScope: scope } })}
            className={cn(
              // flex-auto: the widths follow the labels, so "Terminals" and its count fit a 232 px sidebar.
              "flex min-w-0 flex-auto items-center justify-center gap-1 rounded px-1 text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              active && "bg-accent font-medium text-foreground",
            )}
          >
            <span className="min-w-0 truncate">{label}</span>
            {/* The counts show when the control is wide enough for the three labels and their counts. */}
            <span
              data-testid="herdr-scope-count"
              className={cn(
                "hidden shrink-0 rounded px-1 text-[10px] font-normal tabular-nums @[15.5rem]:inline",
                active ? "bg-background text-muted-foreground" : "bg-muted",
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Gap between the pointer tip and the top left corner of the drag ghost, in px. */
export const GHOST_OFFSET = 8;

/** The chip under the pointer during a drag. In a portal on the body, as the menus: inside the sidebar tree,
 * an ancestor with a transform, a filter or a contain makes the containing block of a fixed element, and the
 * chip moves away from the pointer. */
function DragGhost({ drag }: { drag: AgentDrag }) {
  const pane = useAppStore((s) => {
    const host = s.herdrHosts[drag.item.hostId];
    return host?.kind === "live" ? host.snapshot.panes.find((p) => p.id === drag.item.paneId) : undefined;
  });
  if (pane === undefined) return null;
  const { kind, name } = paneTitle(pane);
  return createPortal(
    <div
      data-testid="herdr-drag-ghost"
      className="pointer-events-none fixed z-[70] flex h-8 max-w-72 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background pl-2.5 pr-3 text-[13px] shadow-lg"
      style={{ left: drag.x + GHOST_OFFSET, top: drag.y + GHOST_OFFSET }}
    >
      <StatusDot state={paneState(pane)} />
      <span className="min-w-0 truncate font-medium">{kind}</span>
      {name !== "" && <span className="min-w-0 shrink-[4] truncate text-muted-foreground">{name}</span>}
    </div>,
    document.body,
  );
}

/** Nonce of the last reveal shown. Outside the component: a remount of the sidebar does not show it again. */
let shownReveal: number | null = null;

/** H32: on a new herdrReveal, clears the filter, then scrolls the row into view, gives it the focus and lights it
 * for 2 s. A reveal can come with the mount of the sidebar (revealAgent shows it). Returns "<hostId>|<paneId>". */
function useReveal(root: React.RefObject<HTMLElement | null>, setFilter: (filter: string) => void): string | null {
  type Reveal = NonNullable<AppState["herdrReveal"]>;
  const [lit, setLit] = useState<Reveal | null>(() => {
    const reveal = useAppStore.getState().herdrReveal;
    return reveal !== null && reveal.nonce !== shownReveal ? reveal : null;
  });
  useEffect(
    () =>
      useAppStore.subscribe((state, previous) => {
        if (state.herdrReveal === null || state.herdrReveal === previous.herdrReveal) return;
        setFilter("");
        setLit(state.herdrReveal);
      }),
    [setFilter],
  );
  useEffect(() => {
    if (lit === null) return;
    shownReveal = lit.nonce;
    const row = [...(root.current?.querySelectorAll<HTMLElement>('[data-testid="herdr-pane-row"]') ?? [])].find(
      (item) =>
        item.dataset.paneId === lit.paneId && item.closest<HTMLElement>("[data-host-id]")?.dataset.hostId === lit.hostId,
    );
    row?.scrollIntoView({ block: "nearest" });
    row?.focus({ preventScroll: true });
    const timer = setTimeout(() => setLit(null), 2000);
    return () => clearTimeout(timer);
  }, [lit, root]);
  return lit === null ? null : `${lit.hostId}|${lit.paneId}`;
}

/** The Agents tab: the direct host when it is on, the hosts of Herdr when it is available, then the hosts of Herdr 2
 * when it is available. */
export function HerdrSidebarBody() {
  const herdr = useAppStore((s) => s.settings.herdr);
  const direct = useAppStore(directAvailable);
  const herdr1 = useAppStore(herdr1Available);
  const hc = useAppStore(hcAvailable);
  const setSettings = useAppStore((s) => s.setSettings);
  const hosts = useAppStore((s) => s.herdrHosts);
  const [filter, setFilter] = useState("");
  const { drag, onRowPointerDown } = useAgentDrag();
  const rootRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  // The sidebar shows on Ctrl+Shift+H or the Agents tab: the filter gets the focus. Before useReveal: the effects
  // run in order, so a reveal then moves the focus to its row.
  useEffect(() => filterRef.current?.focus(), []);
  const lit = useReveal(rootRef, setFilter);
  const filterLabel = SCOPES.find((item) => item.scope === herdr.paneScope)?.filter ?? "Filter agents";
  // The key hint needs more room after the long placeholder of All.
  // The tree menu, the item in rename, and the dialogs (P3).
  const [menu, setMenu] = useState<{ x: number; y: number; target: TreeTarget } | null>(null);
  const steadyMenu = useSteadyAnchor(menu);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [closing, setClosing] = useState<NamedTarget | null>(null);
  const [creating, setCreating] = useState<PlaceRequest | null>(null);
  const control: TreeControl = {
    openMenu: (target, at) => setMenu({ ...at, target }),
    renaming,
    rename: (target) => setRenaming(target === null ? null : renameKey(target)),
    create: (hostId, workspace) => setCreating({ hostId, workspace }),
    close: setClosing,
  };

  // A filter opens every group with a match, and keeps the folded groups in the settings.
  const filtering = filter.trim() !== "";
  const setFolds = (collapsedGroups: Record<string, boolean>) => setSettings({ herdr: { ...herdr, collapsedGroups } });
  const isOpen = (key: string) => filtering || herdr.collapsedGroups[key] !== true;
  const toggle = (key: string) => {
    const { [key]: folded, ...rest } = herdr.collapsedGroups;
    setFolds(folded === true ? rest : { ...rest, [key]: true });
  };
  // The workspaces and tabs show only in an open host, so all is folded when all hosts are folded.
  const families: Family[] = [
    ...(direct ? [{ id: "direct" as const, label: "Direct", hostIds: directHostIds(herdr) }] : []),
    ...(herdr1 ? [{ id: "herdr1" as const, label: "Herdr", hostIds: herdr1HostIds(herdr) }] : []),
    ...(hc ? [{ id: "herdr2" as const, label: "Herdr 2", hostIds: hcHostIds(herdr) }] : []),
  ];
  const shownHostIds = families.flatMap((family) => family.hostIds);
  const anyOpen = shownHostIds.some((hostId) => isOpen(`${hostId}|host`));
  const foldAll = () => {
    if (!anyOpen) {
      setFolds({});
      return;
    }
    const keys = { ...herdr.collapsedGroups };
    for (const hostId of shownHostIds) {
      keys[`${hostId}|host`] = true;
      const state = hosts[hostId];
      if (state?.kind !== "live") continue;
      for (const workspace of state.snapshot.workspaces) keys[`${hostId}|ws|${workspace.id}`] = true;
      for (const tab of state.snapshot.tabs) keys[`${hostId}|tab|${tab.id}`] = true;
    }
    setFolds(keys);
  };
  // The panes in the scope that match the filter, on the live hosts: the count and the chips of a folded header.
  const shownPanes = (ids: string[]) =>
    ids.flatMap((hostId) => {
      const state = hosts[hostId];
      return state?.kind === "live"
        ? visibleTree(state.snapshot, herdr.paneScope, filter).flatMap((ws) => ws.tabs.flatMap((group) => group.panes))
        : [];
    });
  // A band: the family of a section with one host. The section band is then the host header, without the host name.
  const renderHost = (hostId: string, band: Family | null) => {
    const state = hosts[hostId];
    // The section label or the tab says Herdr 2: the host does not repeat " (Herdr 2)".
    const name = hostShortLabel(hostId, herdr);
    const HostIcon = hostId === LOCAL_HOST_ID || hostId === HC_LOCAL_HOST_ID || isDirectHost(hostId) ? Laptop : Server;
    const hostKey = `${hostId}|host`;
    const hostOpen = isOpen(hostKey);
    const header = (
      <HeaderRow
        target={state?.kind === "live" ? { level: "host", hostId } : null}
        add={
          isDirectHost(hostId)
            ? { label: "New agent", run: () => useAppStore.getState().requestNewAgent(null, { hostId }) }
            : { label: isHcHost(hostId) ? "New space" : "New workspace", run: () => control.create(hostId) }
        }
      >
        <button
          type="button"
          data-testid={`herdr-host-toggle-${hostId}`}
          aria-expanded={hostOpen}
          disabled={filtering}
          title={band === null ? undefined : name}
          onClick={() => toggle(hostKey)}
          className={cn(TOGGLE, "h-6 gap-1.5 text-xs", band === null && "font-semibold")}
        >
          {band === null ? (
            <>
              <Chevron open={hostOpen} />
              <HostIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{name}</span>
              <HostStatus hostId={hostId} state={state} />
              {!hostOpen && <Summary panes={shownPanes([hostId])} />}
            </>
          ) : (
            <FamilyTitle family={band} open={hostOpen} panes={shownPanes([hostId])}>
              <HostStatus hostId={hostId} state={state} />
            </FamilyTitle>
          )}
        </button>
      </HeaderRow>
    );
    return (
      <div key={hostId} data-testid="herdr-host" data-host-id={hostId} className="flex flex-col gap-1.5">
        {band === null ? header : <FamilyBand family={band}>{header}</FamilyBand>}
        {hostOpen && (
          <div className="flex flex-col gap-1.5 pl-2">
            {state?.kind === "live" && (
              <LivePanes
                hostId={hostId}
                snapshot={state.snapshot}
                filter={filter}
                isOpen={isOpen}
                toggle={toggle}
                drag={drag}
                lit={lit}
                onPointerDown={onRowPointerDown}
              />
            )}
            {(state?.kind === "not-found" || state?.kind === "not-running" || state?.kind === "unreachable") && (
              <HerdrHostState hostId={hostId} hostName={name} state={state} />
            )}
          </div>
        )}
      </div>
    );
  };
  const foldLabel = anyOpen ? "Collapse all" : "Expand all";
  const FoldIcon = anyOpen ? ChevronsDownUp : ChevronsUpDown;

  return (
    <TreeControlContext.Provider value={control}>
      <div ref={rootRef} data-testid="herdr-sidebar" className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-1.5 px-3 pb-1 pt-2.5">
          <ScopeSwitch hostIds={shownHostIds} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={foldLabel}
                data-testid="herdr-fold-all"
                disabled={filtering}
                onClick={foldAll}
                className="text-muted-foreground"
              >
                <FoldIcon aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{foldLabel}</TooltipContent>
          </Tooltip>
        </div>
        {/* The filter at the top, as in the Boards mode (H34). */}
        <div className="px-3 pt-1.5">
          <div className="relative min-w-0">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={filterRef}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setFilter("");
              }}
              placeholder={filterLabel}
              aria-label={filterLabel}
              data-testid="herdr-filter"
              className="h-8 pl-7 text-xs"
            />
          </div>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-4 px-3 pb-3 pt-2">
            {families.map((family) => {
              // One integration: no section header, no tint.
              if (families.length === 1) {
                return (
                  <div key={family.id} data-testid="herdr-family" data-family={family.id} className="flex flex-col gap-4">
                    {family.hostIds.map((hostId) => renderHost(hostId, null))}
                  </div>
                );
              }
              const familyKey = `family|${family.id}`;
              const familyOpen = isOpen(familyKey);
              return (
                <div key={family.id} data-testid="herdr-family" data-family={family.id} className="relative flex flex-col gap-1.5">
                  {/* The rail in the left gutter of the list: it adds no indent. */}
                  <span aria-hidden className={cn("absolute inset-y-0 -left-2 w-0.5 rounded-full", FAMILY_TINT[family.id].rail)} />
                  {family.hostIds.length === 1 ? (
                    renderHost(family.hostIds[0]!, family)
                  ) : (
                    <>
                      <FamilyBand family={family}>
                        <button
                          type="button"
                          data-testid={`herdr-family-toggle-${family.id}`}
                          aria-expanded={familyOpen}
                          disabled={filtering}
                          onClick={() => toggle(familyKey)}
                          className={cn(TOGGLE, "h-6 gap-1.5 text-xs")}
                        >
                          <FamilyTitle family={family} open={familyOpen} panes={shownPanes(family.hostIds)} />
                        </button>
                      </FamilyBand>
                      {familyOpen && (
                        <div className="flex flex-col gap-4">{family.hostIds.map((hostId) => renderHost(hostId, null))}</div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
        {/* Bottom of the sidebar, out of the scroll area: the hint. */}
        <div className="shrink-0 border-t border-border px-3 py-2">
          <p className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground">
            <GripVertical aria-hidden className="size-3 shrink-0" />
            <span className="truncate">Drag an agent onto a card to send it.</span>
          </p>
        </div>
        {drag !== null && <DragGhost drag={drag} />}
        <MenuShell
          open={menu !== null}
          onOpenChange={(open) => {
            if (!open) setMenu(null);
          }}
          steady={steadyMenu}
          testId="herdr-tree-menu"
          widthClass="w-52 whitespace-nowrap"
        >
          {steadyMenu !== null && <TreeMenuItems target={steadyMenu.target} onDone={() => setMenu(null)} />}
        </MenuShell>
        <CloseHerdrDialog target={closing} onDone={() => setClosing(null)} />
        <NewPlaceDialog request={creating} onDone={() => setCreating(null)} />
      </div>
    </TreeControlContext.Provider>
  );
}
