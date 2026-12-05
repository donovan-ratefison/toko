// The dock of robots at the bottom of the canvas (change robot-dock design 4, bots-openrouter design 5.3).
// Screen-space overlay: constant size at every zoom level. Bots of one group cluster under a
// small label. Library robots sit in their own zone at the end, after a divider (change
// library-robots). The dock registers its button rects for the drag hit test, and a rich tooltip
// describes each bot on hover.
import { useCallback, useEffect, useRef, useState } from "react";
import { Library, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { useDropTarget } from "@/features/canvas/drop-target";
import type { Robot } from "@/domain/types";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { clearDockRects, registerDockRect } from "./dock-rects";
import { RobotFace } from "./RobotFace";
import { policyLabel, RobotShelf } from "./RobotShelf";

type DockEntry = { robot: Robot; title: string };
type Cluster = { group: string | null; items: DockEntry[] };

function modelLabel(model: string): string {
  if (model === "default") return "Default model";
  if (model === "cheap") return "Cheap model";
  return model;
}

/** Consecutive bots of one group share a labelled cluster. */
function clustersOf(entries: DockEntry[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const entry of entries) {
    const last = clusters[clusters.length - 1];
    const group = entry.robot.group;
    if (last !== undefined && last.group !== null && group !== null && last.group === group) last.items.push(entry);
    else clusters.push({ group, items: [entry] });
  }
  return clusters;
}

export function RobotDock({ draggedIds }: { draggedIds: ReadonlySet<string> }) {
  const dockItems = useAppStore((s) => s.dockItems);
  const robots = useAppStore((s) => s.robots);
  const target = useDropTarget();
  const [shelfOpen, setShelfOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLButtonElement | null>());

  const dragging = draggedIds.size > 0;
  const robotTargetId = target?.kind === "robot" ? target.cardId : null;
  const byCard = new Map(robots.map((item) => [item.robot.cardId, item]));

  const registerRects = useCallback(() => {
    for (const [cardId, element] of refs.current) {
      registerDockRect(cardId, element !== null ? element.getBoundingClientRect() : null);
    }
  }, []);

  useEffect(() => {
    registerRects();
    window.addEventListener("resize", registerRects);
    // A late font or icon load moves the buttons: measure again shortly after.
    const timer = setTimeout(registerRects, 300);
    return () => {
      window.removeEventListener("resize", registerRects);
      clearTimeout(timer);
      clearDockRects();
    };
  }, [dockItems, registerRects]);

  function setRef(cardId: string, element: HTMLButtonElement | null): void {
    refs.current.set(cardId, element);
  }

  const entries = dockItems.flatMap((item) => byCard.get(item.cardId) ?? []);
  const boardClusters = clustersOf(entries.filter((entry) => entry.robot.inputPolicy !== "library"));
  const libraryClusters = clustersOf(entries.filter((entry) => entry.robot.inputPolicy === "library"));

  function renderCluster(cluster: Cluster, key: string) {
    const inner = cluster.items.map((entry) => (
      <DockBotButton
        key={entry.robot.cardId}
        entry={entry}
        dragging={dragging}
        isTarget={robotTargetId === entry.robot.cardId}
        menuOpen={menuFor === entry.robot.cardId}
        setMenuFor={setMenuFor}
        setRef={setRef}
      />
    ));
    if (cluster.group === null) return <div key={key} className="flex items-end gap-1">{inner}</div>;
    return (
      <div key={key} className="relative flex items-end gap-1 rounded-xl border border-border bg-muted/50 px-1.5 pb-1 pt-3.5">
        <span className="absolute -top-2 left-2 max-w-32 truncate rounded border border-border bg-card px-1 text-[10px] leading-4 text-muted-foreground">
          {cluster.group}
        </span>
        {inner}
      </div>
    );
  }

  return (
    <div data-testid="robot-dock" className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
      <div
        className={cn(
          "pointer-events-auto flex items-end gap-2 rounded-2xl border border-border bg-card/90 p-1.5 shadow-md backdrop-blur",
          dragging && "ring-2 ring-primary/40",
        )}
      >
        {boardClusters.map((cluster, index) => renderCluster(cluster, `board-${index}`))}
        {boardClusters.length > 0 && libraryClusters.length > 0 && (
          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="dock-library-divider"
            className="mx-0.5 w-px self-stretch bg-border"
          />
        )}
        {libraryClusters.map((cluster, index) => renderCluster(cluster, `library-${index}`))}
        <Popover open={shelfOpen} onOpenChange={setShelfOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="size-10 rounded-full"
              data-testid="dock-add"
              aria-label="Add a robot to the dock"
            >
              <Plus aria-hidden className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-72 p-2">
            <RobotShelf onDone={() => setShelfOpen(false)} />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

function DockBotButton({
  entry,
  dragging,
  isTarget,
  menuOpen,
  setMenuFor,
  setRef,
}: {
  entry: DockEntry;
  dragging: boolean;
  isTarget: boolean;
  menuOpen: boolean;
  setMenuFor(cardId: string | null): void;
  setRef(cardId: string, element: HTMLButtonElement | null): void;
}) {
  const { robot, title } = entry;
  const isLibrary = robot.inputPolicy === "library";
  const [hovered, setHovered] = useState(false);
  return (
    <div className="relative">
      <DropdownMenu open={menuOpen} onOpenChange={(open) => setMenuFor(open ? robot.cardId : null)}>
        <DropdownMenuTrigger asChild>
          <button
            ref={(element) => setRef(robot.cardId, element)}
            type="button"
            data-testid={`dock-robot-${robot.cardId}`}
            aria-label={isLibrary ? `Run ${title}, library robot` : `Run ${title}`}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            // The menu opens on the context menu only: a plain click runs the robot.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void useAppStore.getState().requestRobotRun(robot.cardId)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenuFor(robot.cardId);
            }}
            className={cn(
              "relative flex size-10 items-center justify-center rounded-full border text-lg leading-none transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isTarget
                ? "scale-110 border-primary ring-2 ring-primary"
                : dragging
                  ? "scale-105 border-primary/50"
                  : "border-border hover:border-muted-foreground/40",
            )}
          >
            <RobotFace face={robot.face} />
            {isLibrary && (
              <span
                aria-hidden
                data-testid={`dock-library-badge-${robot.cardId}`}
                className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border border-border bg-background text-muted-foreground"
              >
                <Library className="size-2.5" />
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center">
          <DropdownMenuItem onClick={() => void useAppStore.getState().requestRobotRun(robot.cardId)}>
            <Play aria-hidden className="size-4" />
            {robot.inputPolicy === "board" ? "Run on all cards" : isLibrary ? "Run on the library" : "Run on selection"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => useAppStore.getState().openInspector(robot.cardId)}>
            <Pencil aria-hidden className="size-4" />
            Edit recipe
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void useAppStore.getState().moveDockItem(robot.cardId, -1)}>
            Move left
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void useAppStore.getState().moveDockItem(robot.cardId, 1)}>
            Move right
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void useAppStore.getState().removeFromDock(robot.cardId)}>
            <X aria-hidden className="size-4" />
            Remove from dock
          </DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onClick={() => useAppStore.getState().requestDelete([robot.cardId], [])}>
            <Trash2 aria-hidden className="size-4" />
            Delete robot
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {hovered && !menuOpen && (
        <div
          data-testid={`dock-tooltip-${robot.cardId}`}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-64 -translate-x-1/2 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-md"
        >
          <div className="flex items-center gap-2">
            <RobotFace face={robot.face} />
            <span className="text-sm font-medium">{title}</span>
          </div>
          {robot.description !== "" && <p className="mt-1 text-xs text-muted-foreground">{robot.description}</p>}
          <p className="mt-1 text-xs text-muted-foreground">
            {modelLabel(robot.model)} · {policyLabel(robot)}
            {robot.group !== null ? ` · ${robot.group}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
