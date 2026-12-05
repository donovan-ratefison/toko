// Stats view (change card-reminder): read-only aggregates over the cards, the tags, the
// boards and the bot runs. One screen, no page scroll: a hairline lattice of panels with
// the headline numbers on top, the composition panels under them, the 30-day chart as a
// full-width band, and top-N lists at the bottom (the rest of a long list folds into one
// "+n more" row). Red stays reserved for due reminders (change stats-visual). The time panels
// (change card-time) add two bands: the totals and the time per day, then the top cards, boards and tags.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAppStore } from "@/app/store";
import { boardStats, buildKpis, colorStats, kindCounts, KPI_DAYS, kpiSince, modelStats, tagStats, timePerGroup, timeStats, type DayCount, type ModelStat } from "@/domain/kpi";
import type { CardTimeRow } from "@/domain/card-time";
import { durationLabel } from "@/domain/dates";
import type { CardSend } from "@/domain/herdr";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import type { AIRun, CardStatus, SearchHit, SurfaceColor } from "@/domain/types";
import { GoBackButton } from "@/features/shell/GoBackButton";
import { titleOf } from "@/features/herdr/AgentQueue";
import { useNow } from "@/features/common/use-now";
import { STATUS_DOT_CLASS } from "@/features/common/status";
import { CARD_SURFACE_CLASS, SURFACE_LABELS } from "@/features/common/surface-colors";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { cn } from "@/lib/utils";

function Stat({ label, value, testId, due }: { label: string; value: string; testId: string; due?: boolean }) {
  return (
    <div className="bg-background px-4 py-3" data-testid={testId}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-3xl font-medium tabular-nums tracking-tight",
          due && value !== "0" && "text-red-600 dark:text-red-400",
        )}
      >
        {value}
      </p>
    </div>
  );
}

/** One lattice cell: a quiet caption, then the data. Stretched by the grid, never scrolled. */
function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-h-0 flex-col bg-background p-3", className)}>
      <h2 className="shrink-0 text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h2>
      <div className="mt-2 flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

interface SegmentRow {
  label: string;
  value: number;
  barClass: string;
}

/** One stacked bar of the whole, with the legend under it. */
function SegmentsBar({ rows, testId }: { rows: SegmentRow[]; testId: string }) {
  const total = Math.max(
    rows.reduce((sum, row) => sum + row.value, 0),
    1,
  );
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" data-testid={testId}>
        {rows.map((row) => (
          <div
            key={row.label}
            className={cn("h-full", row.barClass)}
            style={{ width: `${(row.value / total) * 100}%` }}
            title={`${row.label}: ${row.value}`}
          />
        ))}
      </div>
      {/* Grid, not flex-wrap: a fixed column count keeps the panel's min-content height stable. */}
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map((row) => (
          <span key={row.label} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 rounded-full", row.barClass)} />
            {row.label}
            <span className="font-medium tabular-nums text-foreground">{row.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

interface BarRow {
  label: string;
  value: number;
  dotClass?: string;
  testId?: string;
}

/** Rows beyond the cap fold into one summed "+n more" row, so a panel never grows with the data. */
function withOthers(rows: BarRow[], cap: number): BarRow[] {
  if (rows.length <= cap) return rows;
  const rest = rows.slice(cap);
  return [
    ...rows.slice(0, cap),
    { label: `+${rest.length} more`, value: rest.reduce((sum, row) => sum + row.value, 0) },
  ];
}

/** One quiet horizontal bar per row, scaled to the biggest value. */
function Bars({ rows, empty, cap, format }: { rows: BarRow[]; empty: string; cap: number; format?: (value: number) => string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  const capped = withOthers(rows, cap);
  const max = Math.max(...capped.map((row) => row.value), 1);
  return (
    <div className="flex flex-col gap-1.5">
      {capped.map((row) => (
        <div key={row.label} className="flex items-center gap-3">
          {row.dotClass !== undefined && <span aria-hidden className={cn("size-2 shrink-0 rounded-full", row.dotClass)} />}
          <span className="w-24 shrink-0 truncate text-xs text-muted-foreground" title={row.label}>
            {row.label}
          </span>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.max((row.value / max) * 100, 2)}%` }} data-testid={row.testId} />
          </div>
          <span className={cn("shrink-0 text-right text-xs tabular-nums text-muted-foreground", format === undefined ? "w-8" : "w-20")}>
            {format === undefined ? row.value : format(row.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** One chip per surface color, the real color as the data. Fixed columns keep the panel height stable. */
function Colors({ rows }: { rows: { color: SurfaceColor | null; count: number }[] }) {
  if (rows.length === 0) return <Empty>No card yet.</Empty>;
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {rows.map(({ color, count }) => (
        <div
          key={color ?? "none"}
          className="flex items-center gap-2 rounded-md border border-border px-2 py-0.5"
          data-testid={`kpi-color-${color ?? "none"}`}
        >
          <span aria-hidden className={cn("size-3 rounded-[4px]", color === null ? "bg-muted-foreground/30" : CARD_SURFACE_CLASS[color])} />
          <span className="text-xs">{color === null ? "No color" : SURFACE_LABELS[color]}</span>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span>
        </div>
      ))}
    </div>
  );
}

function formatUsd(cost: number): string {
  return `$${cost.toFixed(2)}`;
}

function formatTokens(tokens: number): string {
  return tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
}

/** Models beyond the cap fold into one summed "+n more" row. */
function modelsWithOthers(rows: ModelStat[], cap: number): ModelStat[] {
  if (rows.length <= cap) return rows;
  const rest = rows.slice(cap);
  return [
    ...rows.slice(0, cap),
    {
      model: `+${rest.length} more`,
      runs: rest.reduce((sum, row) => sum + row.runs, 0),
      tokensIn: rest.reduce((sum, row) => sum + row.tokensIn, 0),
      tokensOut: rest.reduce((sum, row) => sum + row.tokensOut, 0),
      cost: rest.reduce((sum, row) => sum + row.cost, 0),
    },
  ];
}

/** One row per model: the amber bar is the share of the cost. */
function Models({ rows }: { rows: ModelStat[] }) {
  if (rows.length === 0) return <Empty>No bot run yet.</Empty>;
  const capped = modelsWithOthers(rows, 4);
  const more = capped[capped.length - 1].model.startsWith("+");
  const maxCost = Math.max(...(more ? capped.slice(0, -1) : capped).map((row) => row.cost), 0.01);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <span className="w-24 shrink-0">Model</span>
        <span className="min-w-0 flex-1" />
        <span className="w-10 shrink-0 text-right">Runs</span>
        <span className="w-12 shrink-0 text-right">Cost</span>
        <span className="w-14 shrink-0 text-right">Tokens</span>
      </div>
      {capped.map((row) => (
        <div key={row.model} className="flex items-center gap-2 text-xs" data-testid={`kpi-model-${row.model}`}>
          <span className="w-24 shrink-0 truncate" title={row.model}>
            {row.model}
          </span>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
            {!row.model.startsWith("+") && (
              <div className="h-full rounded-full bg-amber-400/80" style={{ width: `${Math.max((row.cost / maxCost) * 100, 2)}%` }} />
            )}
          </div>
          <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">{row.runs}</span>
          <span className="w-12 shrink-0 text-right font-medium tabular-nums">{formatUsd(row.cost)}</span>
          <span className="w-14 shrink-0 text-right tabular-nums text-muted-foreground">{formatTokens(row.tokensIn + row.tokensOut)} tok</span>
        </div>
      ))}
    </div>
  );
}

/** One bar per day; the height follows the count, the tooltip reads the day and the count. */
function DayStrip({ days, testId = "kpi-created-strip", format = String }: { days: DayCount[]; testId?: string; format?: (count: number) => string }) {
  const max = Math.max(...days.map((entry) => entry.count), 1);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-16 flex-1 items-end gap-1" data-testid={testId}>
        {days.map((entry) => (
          <div
            key={entry.day}
            title={`${shortDayLabel(entry.day)}: ${format(entry.count)}`}
            className="min-w-1 flex-1 rounded-t-sm bg-primary/25 hover:bg-primary/50"
            style={{ height: `${Math.max((entry.count / max) * 100, 2)}%` }}
          />
        ))}
      </div>
      <p className="mt-2 flex shrink-0 justify-between text-xs text-muted-foreground">
        <span>{shortDayLabel(days[0].day)}</span>
        <span>{shortDayLabel(days[days.length - 1].day)}</span>
      </p>
    </div>
  );
}

/** Local date of a YYYY-MM-DD key: parsed by parts, `new Date(key)` would shift across timezones. */
function shortDayLabel(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(year, month - 1, date));
}

const LIST_CAP = 5;

/** Writing, timer and agent time; the adjustments under them when there are some. The agent time is apart. */
function TimeTotals({ writing, timer, adjust, agents }: { writing: number; timer: number; adjust: number; agents: number }) {
  const parts = [
    { label: "Writing", value: writing, testId: "kpi-time-writing" },
    { label: "Timer", value: timer, testId: "kpi-time-timer" },
    { label: "Agents", value: agents, testId: "kpi-time-agents" },
  ];
  return (
    <div>
      <div className="grid grid-cols-3 gap-3">
        {parts.map((part) => (
          <div key={part.label} data-testid={part.testId}>
            <p className="text-xs text-muted-foreground">{part.label}</p>
            <p className="mt-0.5 text-lg font-medium tabular-nums tracking-tight">{durationLabel(part.value)}</p>
          </div>
        ))}
      </div>
      {adjust !== 0 && (
        <p className="mt-2 text-xs text-muted-foreground" data-testid="kpi-time-adjust">
          Adjusted {adjust < 0 ? "-" : "+"}
          {durationLabel(Math.abs(adjust))}
        </p>
      )}
    </div>
  );
}

export function KpiView() {
  const queryCards = useAppStore((s) => s.queryCards);
  const listRuns = useAppStore((s) => s.listRuns);
  const boards = useAppStore((s) => s.boards);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const loadTimeSince = useAppStore((s) => s.loadTimeSince);
  const cardTimeEpoch = useAppStore((s) => s.cardTimeEpoch);
  const now = useNow(60_000);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [runs, setRuns] = useState<AIRun[]>([]);
  const [time, setTime] = useState<{ rows: CardTimeRow[]; sends: CardSend[] }>({ rows: [], sends: [] });
  const since = kpiSince(now);

  useEffect(() => {
    let cancelled = false;
    void queryCards({ text: "", includeArchived: true, limit: 10_000 }).then((results) => {
      if (!cancelled) setHits(results);
    });
    void listRuns().then((rows) => {
      if (!cancelled) setRuns(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [queryCards, listRuns, dataEpoch]);

  useEffect(() => {
    let cancelled = false;
    void loadTimeSince(since).then((next) => {
      if (!cancelled) setTime(next);
    });
    return () => {
      cancelled = true;
    };
  }, [loadTimeSince, since, dataEpoch, cardTimeEpoch]);

  const cards = useMemo(() => hits.map((hit) => hit.summary.card), [hits]);
  const kpis = useMemo(() => buildKpis(cards, runs, now), [cards, runs, now]);
  const ratedShare = kpis.total === 0 ? 0 : Math.round((kpis.ratedCount / kpis.total) * 100);
  const tagRows = useMemo(() => tagStats(hits.map((hit) => hit.summary.tags)), [hits]);
  const colorRows = useMemo(() => colorStats(cards), [cards]);
  const boardRows = useMemo(
    () => boardStats(hits.map((hit) => hit.summary.boardIds), boards),
    [hits, boards],
  );
  const modelRows = useMemo(() => modelStats(runs), [runs]);
  const kinds = useMemo(() => kindCounts(cards), [cards]);
  const times = useMemo(() => timeStats(time.rows, time.sends, now), [time, now]);
  const timeGroups = useMemo(() => {
    const boardsOfCard: Record<string, { id: string; name: string }[]> = {};
    const tagsOfCard: Record<string, { id: string; name: string }[]> = {};
    for (const hit of hits) {
      const id = hit.summary.card.id;
      boardsOfCard[id] = boards.filter((board) => hit.summary.boardIds.includes(board.id));
      tagsOfCard[id] = hit.summary.tags;
    }
    return { boards: timePerGroup(times.perCard, boardsOfCard), tags: timePerGroup(times.perCard, tagsOfCard) };
  }, [hits, boards, times]);
  const cardById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);

  const statusRows: SegmentRow[] = CARD_STATUSES.map((status: CardStatus) => ({
    label: STATUS_LABELS[status],
    value: kpis.statusCounts[status],
    barClass: STATUS_DOT_CLASS[status],
  }));
  const kindRows: SegmentRow[] = [
    { label: "Prompts", value: kinds.prompt, barClass: "bg-sky-500" },
    { label: "Recipes", value: kinds.recipe, barClass: "bg-violet-500" },
  ];

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="kpi-view">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        {/* Same Go back button as the settings and library sidebars (UI feedback). */}
        <GoBackButton testId="kpi-back" />
        <h1 className="text-base font-medium">Stats</h1>
      </header>
      {/* Scroll only if the window is smaller than the lattice needs (small-window fallback). */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-5">
          <div className="grid min-h-0 flex-1 grid-cols-6 gap-px overflow-hidden rounded-lg border border-border bg-border [grid-template-rows:auto_minmax(min-content,1fr)_minmax(min-content,1.25fr)_minmax(min-content,1.4fr)_minmax(min-content,1fr)_minmax(min-content,1.4fr)]">
            <div className="col-span-6 grid grid-cols-5 gap-px bg-border">
              <Stat label="Cards" value={String(kpis.total)} testId="kpi-total" />
              <Stat label="Due reminders" value={String(kpis.dueCount)} testId="kpi-due" due />
              <Stat label="Rated" value={`${ratedShare}%`} testId="kpi-rated" />
              <Stat label="Runs (30 days)" value={String(kpis.runs30)} testId="kpi-runs" />
              <Stat label="Cost (30 days)" value={formatUsd(kpis.cost30)} testId="kpi-cost" />
            </div>

            <Panel title="Statuses" className="col-span-2">
              <SegmentsBar rows={statusRows} testId="kpi-status-bar" />
            </Panel>
            <Panel title="Kinds" className="col-span-2">
              <SegmentsBar rows={kindRows} testId="kpi-kind-bar" />
            </Panel>
            <Panel title="Card colors" className="col-span-2">
              <Colors rows={colorRows} />
            </Panel>

            <Panel title={`Cards created, last ${KPI_DAYS} days`} className="col-span-6">
              <DayStrip days={kpis.createdPerDay} />
            </Panel>

            <Panel title="Tags" className="col-span-2">
              <Bars
                rows={tagRows.map((row) => ({ label: row.name, value: row.count, dotClass: TAG_DOT_CLASS[row.color], testId: `kpi-tag-${row.id}` }))}
                empty="No tag yet."
                cap={LIST_CAP}
              />
            </Panel>
            <Panel title="Boards" className="col-span-2">
              <Bars
                rows={boardRows.map((row) => ({ label: row.name, value: row.count, testId: `kpi-board-${row.id}` }))}
                empty="No board with cards yet."
                cap={LIST_CAP}
              />
            </Panel>
            <Panel title="AI usage per model" className="col-span-2">
              <Models rows={modelRows} />
            </Panel>

            <Panel title={`Time, last ${KPI_DAYS} days`} className="col-span-2">
              <TimeTotals writing={times.writing} timer={times.timer} adjust={times.adjust} agents={times.agents} />
            </Panel>
            <Panel title="Time per day" className="col-span-4">
              <DayStrip days={times.perDay} testId="kpi-time-strip" format={durationLabel} />
            </Panel>

            <Panel title="Cards by time" className="col-span-2">
              <Bars
                rows={times.perCard.map((row) => ({ label: titleOf(cardById.get(row.cardId)), value: row.seconds, testId: `kpi-time-card-${row.cardId}` }))}
                empty="No time yet."
                cap={LIST_CAP}
                format={durationLabel}
              />
            </Panel>
            <Panel title="Boards by time" className="col-span-2">
              <Bars
                rows={timeGroups.boards.map((row) => ({ label: row.name, value: row.seconds, testId: `kpi-time-board-${row.id}` }))}
                empty="No time on a board yet."
                cap={LIST_CAP}
                format={durationLabel}
              />
            </Panel>
            <Panel title="Tags by time" className="col-span-2">
              <Bars
                rows={timeGroups.tags.map((row) => ({ label: row.name, value: row.seconds, testId: `kpi-time-tag-${row.id}` }))}
                empty="No time on a tag yet."
                cap={LIST_CAP}
                format={durationLabel}
              />
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
