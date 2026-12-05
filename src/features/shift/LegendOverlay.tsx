// Legend overlay of the Shift timeline (change shift-planner, SH4 and task 1.5): a slim band pinned to
// the bottom of the frame. The items follow the coloring mode; a project click isolates it (the filter
// toggles), a second click restores.
import { useAppStore } from "@/app/store";
import type { CardSendStatus } from "@/domain/herdr";
import { cn } from "@/lib/utils";
import { blockColor, colorClass, statusColor, agentColor } from "./color";

/** The labels of the send states, shared by the legend, the hover card and the inspector. */
export const STATUS_LABELS: Record<CardSendStatus, string> = {
  waiting: "Running",
  replied: "Success",
  failed: "Failed",
  stopped: "Stopped",
  ran: "Ran",
  scheduled: "Scheduled",
};

const COLOR_BY = [
  { value: "project", label: "Project" },
  { value: "status", label: "Status" },
  { value: "agent", label: "Agent" },
] as const;

export function LegendOverlay() {
  const colorBy = useAppStore((s) => s.shiftColorBy);
  const setColorBy = useAppStore((s) => s.setShiftColorBy);
  const blocks = useAppStore((s) => s.shiftBlocks);
  const real = useAppStore((s) => s.shiftRealBlocks);
  const boards = useAppStore((s) => s.boards);
  const projectFilter = useAppStore((s) => s.shiftProjectFilter);
  const setProjectFilter = useAppStore((s) => s.setShiftProjectFilter);
  const showReal = useAppStore((s) => s.shiftShowReal);

  // The legend covers what the timeline shows: the plan (placed sends, via the board of their card)
  // and, with "Past runs" checked, the real sends.
  const items: { key: string; label: string; swatch: string; isolated: boolean; clickable: boolean }[] = [];
  if (colorBy === "project") {
    const names = new Map<string, string>();
    for (const block of blocks) {
      if (block.plannedStart === null || block.boardId === null) continue;
      names.set(block.boardId, boards.find((board) => board.id === block.boardId)?.name ?? block.boardId);
    }
    for (const send of showReal ? real : []) {
      if (send.boardId === null || names.has(send.boardId)) continue;
      names.set(send.boardId, boards.find((board) => board.id === send.boardId)?.name ?? send.boardId);
    }
    for (const [boardId, name] of names) {
      items.push({
        key: boardId,
        label: name,
        swatch: colorClass(blockColor("project", { boardId, status: "scheduled", agent: "" })),
        isolated: projectFilter.length === 1 && projectFilter[0] === boardId,
        clickable: true,
      });
    }
  } else if (colorBy === "status") {
    const statuses = new Set<CardSendStatus>();
    for (const block of blocks) if (block.plannedStart !== null) statuses.add(block.status);
    for (const send of showReal ? real : []) statuses.add(send.status);
    for (const status of statuses) {
      items.push({ key: status, label: STATUS_LABELS[status], swatch: colorClass(statusColor(status)), isolated: false, clickable: false });
    }
  } else {
    const agents = new Set<string>();
    for (const block of blocks) if (block.plannedStart !== null && block.agent !== "") agents.add(block.agent);
    for (const send of showReal ? real : []) if (send.agent !== "") agents.add(send.agent);
    for (const agent of agents) {
      items.push({ key: agent, label: agent, swatch: colorClass(agentColor(agent)), isolated: false, clickable: false });
    }
  }
  items.sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div
      data-testid="shift-legend"
      className="pointer-events-auto absolute inset-x-3 bottom-2 z-40 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-background/85 px-2.5 py-1.5 shadow-sm backdrop-blur-sm"
    >
      <span className="text-[10.5px] text-muted-foreground">Color by:</span>
      <div className="flex gap-0.5 rounded-md border border-border bg-muted p-0.5" data-testid="shift-color-by">
        {COLOR_BY.map((item) => (
          <button
            key={item.value}
            type="button"
            data-testid={`shift-color-by-${item.value}`}
            aria-pressed={colorBy === item.value}
            className={cn(
              "h-[18px] rounded px-1.5 text-[10.5px] font-medium text-muted-foreground",
              colorBy === item.value && "bg-background text-foreground shadow-sm",
            )}
            onClick={() => setColorBy(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          disabled={!item.clickable}
          data-testid={`shift-legend-row-${item.key}`}
          title={item.clickable ? (item.isolated ? "Show all projects" : "Show only this project") : item.label}
          className={cn(
            "flex items-center gap-1.5 rounded px-1 py-0.5 text-[11px]",
            item.clickable && "hover:bg-accent",
            item.isolated && "font-semibold",
            !item.clickable && "cursor-default",
          )}
          onClick={() => item.clickable && setProjectFilter(item.isolated ? [] : [item.key])}
        >
          <span aria-hidden className={cn("size-2.5 rounded-sm border border-border/60", item.swatch)} />
          {item.label}
        </button>
      ))}
    </div>
  );
}
