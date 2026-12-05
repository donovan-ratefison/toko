// Left sidebar: new card, boards, archived boards, tags, day view, threads, library, stats and settings entries.
// With Herdr or Herdr 2 available, a switch at the top shows the agents instead (change herdr-integration, design
// 5.1): Boards | Agents, with the hosts of the two integrations in one tab (change agents-tab).
import { useState } from "react";
import { BarChart3, CalendarDays, CalendarRange, ChevronDown, Folder, Library, MessagesSquare, Plus, Settings, SquareTerminal, StickyNote, type LucideIcon } from "lucide-react";
import { featureOn } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { AppState } from "@/app/state";
import { HerdrSidebarBody } from "@/features/herdr/HerdrSidebarBody";
import { herdrAvailable } from "@/herdr/view";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { useSidebarWidth } from "./sidebar-width";
import { Kbd } from "@/features/common/Kbd";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { setNewBoardOpen } from "./new-board";
import { Input } from "@/ui/input";
import { ScrollArea } from "@/ui/scroll-area";
import { ArchivedBoards } from "./ArchivedBoards";
import { BoardList } from "./BoardList";
import { TagList } from "./TagList";
import { SIDEBAR_FILTER_THRESHOLD } from "./sidebar-lists";
import { cn } from "@/lib/utils";

function LibraryButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "library";
  return (
    <button
      type="button"
      data-testid="library-button"
      onClick={() => setView(active ? "board" : "library")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <Library aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Library
      <span className="ml-auto flex items-center gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>L</Kbd>
      </span>
    </button>
  );
}

function DayButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "day";
  return (
    <button
      type="button"
      data-testid="day-button"
      onClick={() => setView(active ? "board" : "day")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <CalendarDays aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Day
      <span className="ml-auto flex items-center gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>J</Kbd>
      </span>
    </button>
  );
}

function ThreadsButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "threads";
  return (
    <button
      type="button"
      data-testid="threads-button"
      onClick={() => setView(active ? "board" : "threads")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <MessagesSquare aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Threads
      <span className="ml-auto flex items-center gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>T</Kbd>
      </span>
    </button>
  );
}

function ShiftButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "shift";
  return (
    <button
      type="button"
      data-testid="nav-shift"
      onClick={() => setView(active ? "board" : "shift")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <CalendarRange aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Planner
      <span className="ml-auto flex items-center gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>⇧</Kbd>
        <Kbd>S</Kbd>
      </span>
    </button>
  );
}

function StatsButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "kpi";
  return (
    <button
      type="button"
      data-testid="stats-button"
      onClick={() => setView(active ? "board" : "kpi")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <BarChart3 aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Stats
    </button>
  );
}

function SettingsButton() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const active = view === "settings";
  return (
    <button
      type="button"
      data-testid="settings-button"
      onClick={() => setView(active ? "board" : "settings")}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-accent",
        active && "bg-accent font-medium",
      )}
    >
      <Settings aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      Settings
      <span className="ml-auto flex items-center gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>,</Kbd>
      </span>
    </button>
  );
}

function ModeButton({
  mode,
  active,
  icon: Icon,
  label,
}: {
  mode: AppState["sidebarMode"];
  active: boolean;
  icon: LucideIcon;
  label: string;
}) {
  const setSidebarMode = useAppStore((s) => s.setSidebarMode);
  return (
    <button
      type="button"
      data-testid={`sidebar-mode-${mode}`}
      aria-pressed={active}
      onClick={() => setSidebarMode(mode)}
      className={cn(
        "flex h-6 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        active && "bg-accent font-medium text-foreground",
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}

export function Sidebar() {
  const setView = useAppStore((s) => s.setView);
  const dayOn = useAppStore((s) => featureOn(s, "day"));
  const plannerOn = useAppStore((s) => featureOn(s, "planner"));
  const statsOn = useAppStore((s) => featureOn(s, "stats"));
  const createCardAtCenter = useAppStore((s) => s.createCardAtCenter);
  const { width, resize } = useSidebarWidth();
  const [filter, setFilter] = useState("");
  const boardCount = useAppStore((s) => s.boards.length);
  const tagCount = useAppStore((s) => s.tags.length);
  const showFilter = boardCount >= SIDEBAR_FILTER_THRESHOLD || tagCount >= SIDEBAR_FILTER_THRESHOLD;
  // A hidden field must not keep filtering the lists.
  const activeFilter = showFilter ? filter : "";

  const agentsOn = useAppStore(herdrAvailable);
  const storedMode = useAppStore((s) => s.sidebarMode);
  // Herdr and Herdr 2 are off or not found: the boards show.
  const mode = agentsOn ? storedMode : "boards";

  const newCard = () => {
    setView("board");
    void createCardAtCenter();
  };

  return (
    <aside
      data-testid="sidebar"
      style={{ width }}
      className="relative flex shrink-0 flex-col border-r border-border bg-background"
    >
      {agentsOn && (
        <div className="px-3 pt-3">
          <div className="flex rounded-md border border-border p-0.5">
            <ModeButton mode="boards" active={mode === "boards"} icon={Folder} label="Boards" />
            <ModeButton mode="agents" active={mode === "agents"} icon={SquareTerminal} label="Agents" />
          </div>
        </div>
      )}
      {mode === "agents" ? (
        <HerdrSidebarBody />
      ) : (
        <>
          <div className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button data-testid="sidebar-new" className="w-full justify-start gap-2">
                  <Plus />
                  New
                  <ChevronDown aria-hidden className="ml-auto" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
                <DropdownMenuItem data-testid="sidebar-new-card" onSelect={newCard}>
                  <StickyNote />
                  Card
                  <DropdownMenuShortcut>N</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="sidebar-new-board" onSelect={() => setNewBoardOpen(true)}>
                  <Folder />
                  Board
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {showFilter && (
            <div className="px-3 pb-2">
              <Input
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setFilter("");
                }}
                placeholder="Filter boards and tags"
                aria-label="Filter boards and tags"
                data-testid="sidebar-filter"
                className="h-8 text-sm"
              />
            </div>
          )}
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col pb-3">
              <BoardList filter={activeFilter} />
              <div className="px-3">
                <ArchivedBoards />
              </div>
              <TagList filter={activeFilter} />
            </div>
          </ScrollArea>
        </>
      )}
      <div className="border-t border-border p-3">
        <div className="flex flex-col gap-0.5">
          {dayOn && <DayButton />}
          <ThreadsButton />
          {plannerOn && <ShiftButton />}
          <LibraryButton />
          {statsOn && <StatsButton />}
          <SettingsButton />
        </div>
      </div>
      <ResizeHandle {...resize} />
    </aside>
  );
}
