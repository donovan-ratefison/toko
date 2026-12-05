// The shelf: the global list of robots, to add or remove on the current board dock
// (change robot-dock, design 4.4).
import { Check, Plus } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { Robot } from "@/domain/types";
import { libraryScopeLabel } from "@/features/robot/library-summary";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { RobotFace } from "./RobotFace";

/** What the robot reads, for the shelf, the dock tooltip and the palette (change library-robots). */
export function policyLabel(robot: Pick<Robot, "inputPolicy" | "library">): string {
  if (robot.inputPolicy === "library") return `Whole library · ${libraryScopeLabel(robot.library)}`;
  return robot.inputPolicy === "board" ? "Whole board" : "Selection";
}

export function RobotShelf({ onDone }: { onDone(): void }) {
  const robots = useAppStore((s) => s.robots);
  const dockItems = useAppStore((s) => s.dockItems);

  const dockedCardIds = new Set(dockItems.map((item) => item.cardId));

  if (robots.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 p-2">
        <p className="text-sm text-muted-foreground">No robot yet.</p>
        <NewRobotButton onDone={onDone} />
      </div>
    );
  }

  const boardRobots = robots.filter((item) => item.robot.inputPolicy !== "library");
  const libraryRobots = robots.filter((item) => item.robot.inputPolicy === "library");

  function row({ robot, title }: (typeof robots)[number]) {
    const docked = dockedCardIds.has(robot.cardId);
    return (
      <button
        key={robot.cardId}
        type="button"
        data-testid={`shelf-item-${robot.cardId}`}
        onClick={() => {
          void (docked
            ? useAppStore.getState().removeFromDock(robot.cardId)
            : useAppStore.getState().addToDock(robot.cardId));
        }}
        className={cn(
          "flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <RobotFace face={robot.face} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{policyLabel(robot)}</span>
        </span>
        {docked && <Check aria-hidden className="size-4 text-muted-foreground" />}
      </button>
    );
  }

  return (
    <div className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
      {boardRobots.length > 0 && (
        <>
          <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">Board robots</p>
          {boardRobots.map(row)}
        </>
      )}
      {libraryRobots.length > 0 && (
        <>
          <p className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">Library robots</p>
          {libraryRobots.map(row)}
        </>
      )}
      <div className="border-t border-border pt-2">
        <NewRobotButton onDone={onDone} />
      </div>
    </div>
  );
}

function NewRobotButton({ onDone }: { onDone(): void }) {
  return (
    <Button
      variant="outline"
      className="w-full justify-start"
      data-testid="shelf-new-robot"
      onClick={() => {
        onDone();
        void useAppStore.getState().createRobot();
      }}
    >
      <Plus aria-hidden className="size-4" />
      New robot
    </Button>
  );
}
