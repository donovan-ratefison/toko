// Shift page (change shift-planner): a full page like Day or Library. The header holds the back button
// to the boards, the "Lanes" selector (per project or per agent), the palette toggle, the
// "Past runs" checkbox and the retrospective filters (task 1.5, multi-selects with
// search since SH, an empty selection shows everything), the "Center on now" button
// (recenters the timeline and re-arms the auto-centering), the advice banner, the "Collapse all"
// button (the fold of every visible group, state in the store) and the night report button (task 3.1).
// A click on a block opens the inspector on the right (BlockInspector).
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronsDownUp, ChevronsUpDown, Crosshair, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { featureOn } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { ShiftPeriod, ShiftScale } from "@/app/state";
import { visibleShiftGroupKeys } from "./groups";
import { REPORT_ROBOT_TITLE } from "@/features/dock/builtins";
import { useNow } from "@/features/common/use-now";
import { cn } from "@/lib/utils";
import { SearchSelect } from "@/features/herdr/SearchSelect";
import { AdviceBanner } from "./AdviceBanner";
import { BlockInspector } from "./BlockInspector";
import { LegendOverlay } from "./LegendOverlay";
import { PalettePanel } from "./PalettePanel";
import { SHIFT_PX_PER_HOUR, PlannerCanvas } from "./PlannerCanvas";

const SCALES: { value: ShiftScale; label: string }[] = [
  { value: "hour", label: "Hours" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
];

const LANES: { value: "project" | "agent"; label: string }[] = [
  { value: "project", label: "Project" },
  { value: "agent", label: "Agent" },
];

const PERIODS: { value: ShiftPeriod; label: string }[] = [
  { value: "all", label: "All" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7days", label: "7 days" },
];

const fHM = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const fDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

function Segment<T extends string>({ testId, value, choices, onChange }: { testId: string; value: T; choices: { value: T; label: string }[]; onChange(value: T): void }) {
  return (
    <div className="flex gap-0.5 rounded-lg border border-border bg-muted p-0.5" data-testid={testId}>
      {choices.map((item) => (
        <button
          key={item.value}
          type="button"
          data-testid={`${testId}-${item.value}`}
          aria-pressed={value === item.value}
          className={cn(
            "h-[22px] rounded-md px-2 text-[11px] font-medium text-muted-foreground",
            value === item.value && "bg-background text-foreground shadow-sm",
          )}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function ShiftPage() {
  const pxH = useAppStore((s) => s.shiftPxH);
  const setShiftPxH = useAppStore((s) => s.setShiftPxH);
  const loadShiftPlan = useAppStore((s) => s.loadShiftPlan);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const blocks = useAppStore((s) => s.shiftBlocks);
  const real = useAppStore((s) => s.shiftRealBlocks);
  const showReal = useAppStore((s) => s.shiftShowReal);
  const setShiftShowReal = useAppStore((s) => s.setShiftShowReal);
  const lanes = useAppStore((s) => s.shiftLanes);
  const setShiftLanes = useAppStore((s) => s.setShiftLanes);
  const shiftCollapsed = useAppStore((s) => s.shiftCollapsed);
  const setAllShiftGroupsCollapsed = useAppStore((s) => s.setAllShiftGroupsCollapsed);
  const period = useAppStore((s) => s.shiftPeriod);
  const setShiftPeriod = useAppStore((s) => s.setShiftPeriod);
  const projectFilter = useAppStore((s) => s.shiftProjectFilter);
  const setShiftProjectFilter = useAppStore((s) => s.setShiftProjectFilter);
  const agentFilter = useAppStore((s) => s.shiftAgentFilter);
  const setShiftAgentFilter = useAppStore((s) => s.setShiftAgentFilter);
  const setView = useAppStore((s) => s.setView);
  const boards = useAppStore((s) => s.boards);
  const robots = useAppStore((s) => s.robots);
  const requestRobotRun = useAppStore((s) => s.requestRobotRun);
  const robotsOn = useAppStore((s) => featureOn(s, "robots"));
  const [paletteOpen, setPaletteOpen] = useState(true);

  // N: the palette relays the composer open; folded, it unfolds first, then relays.
  useEffect(() => {
    const open = (): void => {
      if (paletteOpen) {
        window.dispatchEvent(new CustomEvent("toko:shift-composer-open"));
        return;
      }
      setPaletteOpen(true);
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("toko:shift-composer-open")), 60);
    };
    window.addEventListener("toko:shift-new-task", open);
    return () => window.removeEventListener("toko:shift-new-task", open);
  }, [paletteOpen]);

  useEffect(() => {
    void loadShiftPlan();
    // An undo or a redo of a plan command touches the rows: the plan follows the data epoch.
  }, [loadShiftPlan, dataEpoch]);

  // The period of the plan, from the earliest planned start to the latest planned end.
  const periodLabel = useMemo(() => {
    const placed = blocks.filter((block) => block.plannedStart !== null);
    if (placed.length === 0) return null;
    const start = Math.min(...placed.map((block) => new Date(block.plannedStart!).getTime()));
    const end = Math.max(...placed.map((block) => new Date(block.plannedStart!).getTime() + block.plannedMinutes * 60_000));
    return `${fDate(start)} ${fHM(start)} → ${fDate(end)} ${fHM(end)}`;
  }, [blocks]);

  // The agents of the visible sends, for the agent filter.
  const agents = useMemo(() => {
    const names = new Set<string>();
    for (const block of blocks) if (block.agent !== "") names.add(block.agent);
    for (const block of real) if (block.agent !== "") names.add(block.agent);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [blocks, real]);

  const reportRobot = robots.find((item) => item.title === REPORT_ROBOT_TITLE);
  const reportShown = robotsOn && reportRobot !== undefined && showReal;

  // The groups the canvas shows (the same pure derivation as the store action): every one folded
  // flips the "Collapse all" button to "Expand all".
  const now = useNow(30_000);
  const groupKeys = useMemo(
    () =>
      visibleShiftGroupKeys({
        blocks,
        real,
        showReal,
        period,
        now: now.getTime(),
        projectFilter,
        agentFilter,
        lanes,
      }),
    [blocks, real, showReal, period, now, projectFilter, agentFilter, lanes],
  );
  const allCollapsed = groupKeys.length > 0 && groupKeys.every((key) => shiftCollapsed[key] === true);

  return (
    <div className="flex h-full min-w-0 flex-1 p-4">
      <div className="relative flex min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-background shadow-sm">
        {paletteOpen && (
          <aside data-testid="shift-palette" className="flex w-[280px] shrink-0 flex-col border-r border-border">
            <PalettePanel />
          </aside>
        )}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-border px-3">
            <button
              type="button"
              title="Back to the boards"
              aria-label="Back to the boards"
              data-testid="shift-back"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent"
              onClick={() => setView("board")}
            >
              <ArrowLeft className="size-4" />
            </button>
            <span className="text-[13px] font-semibold">Planner</span>
            {periodLabel !== null && <span className="hidden font-mono text-[11px] tabular-nums text-muted-foreground 2xl:inline">{periodLabel}</span>}
            <div className="ml-auto flex items-center gap-2.5">
              {/* The grouping of the lanes: per project or per agent kind. */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] text-muted-foreground">Lanes</span>
                <Segment testId="shift-lanes-mode" value={lanes} choices={LANES} onChange={setShiftLanes} />
              </div>
              {/* Retrospective (task 1.5): the real layer and its filters. Unchecked by default: only
               * the planned blocks show; checking adds the real runs, with the plan ghost under each. */}
              <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  data-testid="shift-show-real"
                  aria-label="Past runs"
                  checked={showReal}
                  onChange={(event) => setShiftShowReal(event.target.checked)}
                  className="size-3 accent-[var(--primary)]"
                />
                Past runs
              </label>
              <Segment testId="shift-filter-period" value={period} choices={PERIODS} onChange={setShiftPeriod} />
              {/* The filters of the retrospective, multi-select with search (empty = everything): the
               * plan and the real layer combine the selected ids. */}
              <SearchSelect
                id="shift-filter-project"
                testId="shift-filter-project"
                multiple
                values={projectFilter}
                onValuesChange={setShiftProjectFilter}
                options={boards.map((board) => ({ value: board.id, label: board.name }))}
                placeholder="Filter by project..."
                label="All projects"
                className="h-[26px] w-[128px] rounded-md border-border bg-background px-1.5 text-[11px]"
              />
              <SearchSelect
                id="shift-filter-agent"
                testId="shift-filter-agent"
                multiple
                values={agentFilter}
                onValuesChange={setShiftAgentFilter}
                options={agents.map((agent) => ({ value: agent, label: agent }))}
                placeholder="Filter by agent..."
                label="All agents"
                className="h-[26px] w-[118px] rounded-md border-border bg-background px-1.5 text-[11px]"
              />
              {reportShown && (
                <button
                  type="button"
                  data-testid="shift-report-generate"
                  className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium shadow-sm hover:bg-accent"
                  onClick={() => void requestRobotRun(reportRobot!.robot.cardId)}
                >
                  Write the report of this period
                </button>
              )}
              <button
                type="button"
                title={allCollapsed ? "Expand all" : "Collapse all projects"}
                aria-pressed={allCollapsed}
                data-testid="shift-collapse-all"
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent",
                  allCollapsed && "bg-accent text-foreground",
                )}
                onClick={() => setAllShiftGroupsCollapsed(!allCollapsed)}
              >
                {allCollapsed ? <ChevronsUpDown className="size-4" /> : <ChevronsDownUp className="size-4" />}
              </button>
              {/* Centers the timeline on the now line and re-arms the auto-centering (the canvas
               * listens for the event and clears its user-scrolled/centered refs). */}
              <button
                type="button"
                title="Center on now"
                aria-label="Center on now"
                data-testid="shift-center-now"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent"
                onClick={() => window.dispatchEvent(new CustomEvent("toko:shift-center-now"))}
              >
                <Crosshair className="size-4" />
              </button>
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] text-muted-foreground">Scale</span>
                {/* The presets of the free zoom (the Ctrl/Meta + wheel of the lanes moves the px/h
                 * continuously): each one sets its px/h, the active one reads from shiftPxH. */}
                <div className="flex gap-0.5 rounded-lg border border-border bg-muted p-0.5" data-testid="shift-scale">
                  {SCALES.map((item) => {
                    const preset = SHIFT_PX_PER_HOUR[item.value];
                    const active = pxH === preset;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        data-testid={`shift-scale-${item.value}`}
                        aria-pressed={active}
                        title={`${preset} px/h`}
                        className={cn(
                          "h-[22px] rounded-md px-2 text-[11px] font-medium text-muted-foreground",
                          active && "bg-background text-foreground shadow-sm",
                        )}
                        onClick={() => {
                          // The canvas re-arms its auto-centering (like the old scale switch).
                          window.dispatchEvent(new CustomEvent("toko:shift-preset"));
                          setShiftPxH(preset);
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                title={paletteOpen ? "Collapse the palette" : "Expand the palette"}
                aria-pressed={!paletteOpen}
                data-testid="shift-toggle-palette"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent"
                onClick={() => setPaletteOpen((open) => !open)}
              >
                {paletteOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
              </button>
            </div>
          </div>
          {/* One problem at a time: a dependency conflict (the double bookings stay block markers). */}
          <AdviceBanner />
          <div className="flex min-h-0 flex-1">
            <PlannerCanvas />
            <BlockInspector />
          </div>
          {/* Legend overlay pinned to the frame bottom (task 1.5). */}
          <LegendOverlay />
        </div>
      </div>
    </div>
  );
}
