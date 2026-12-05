// Vertical revision tree (feedback-1, design 5.5).
// One SVG per 32 px row; lanes are 14 px apart. Colors come from tokens.
import { wordCount } from "@/domain/card";
import { timeLabel } from "@/domain/dates";
import type { Card, CardRevision, RevisionSource } from "@/domain/types";
import type { RevisionTreeRow } from "@/domain/revision-tree";
import { cn } from "@/lib/utils";

const LANE_STEP = 14;
const ROW_HEIGHT = 32;
const MIDDLE = ROW_HEIGHT / 2;
const DOT_RADIUS = 4;
const DOT_RADIUS_SELECTED = 5;
// Lines use the muted foreground at half opacity: the border token is too faint on both themes.

const SOURCE_LABELS: Record<RevisionSource, string> = {
  manual: "Manual edit",
  restore: "Restored",
  ai: "AI",
};

/** x of the center of a lane column inside the SVG. */
function laneX(lane: number): number {
  return 7 + lane * LANE_STEP;
}

function svgWidth(columns: number): number {
  return LANE_STEP * Math.max(columns, 1) + 8;
}

function CurrentVersionRow({ words, hasRevisions, columns }: { words: number; hasRevisions: boolean; columns: number }) {
  return (
    <div className="flex h-8 items-center gap-2 px-1">
      <svg
        width={svgWidth(columns)}
        height={ROW_HEIGHT}
        aria-hidden
        className="shrink-0"
      >
        {hasRevisions && (
          <line
            x1={laneX(0)}
            y1={MIDDLE}
            x2={laneX(0)}
            y2={ROW_HEIGHT}
            stroke="var(--muted-foreground)" strokeOpacity={0.5}
            strokeWidth="1.5"
          />
        )}
        <circle cx={laneX(0)} cy={MIDDLE} r={DOT_RADIUS_SELECTED} fill="var(--ring)" />
      </svg>
      <p className="text-[13px]">Current version</p>
      <span className="ml-auto text-xs text-muted-foreground">{words} words</span>
    </div>
  );
}

function RowGraph({ row, columns, selected }: { row: RevisionTreeRow; columns: number; selected: boolean }) {
  const nodeX = laneX(row.column);
  return (
    <svg width={svgWidth(columns)} height={ROW_HEIGHT} aria-hidden className="shrink-0">
      {row.lanesIn.map((lane) => (
        <line key={`in-${lane}`} x1={laneX(lane)} y1={0} x2={laneX(lane)} y2={MIDDLE} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth="1.5" />
      ))}
      {row.lanesOut.map((lane) => (
        <line key={`out-${lane}`} x1={laneX(lane)} y1={MIDDLE} x2={laneX(lane)} y2={ROW_HEIGHT} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth="1.5" />
      ))}
      {row.joins.map((lane) => (
        <line key={`join-${lane}`} x1={laneX(lane)} y1={0} x2={nodeX} y2={MIDDLE} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeWidth="1.5" />
      ))}
      <circle
        cx={nodeX}
        cy={MIDDLE}
        r={selected ? DOT_RADIUS_SELECTED : DOT_RADIUS}
        fill={selected ? "var(--ring)" : "var(--muted-foreground)"}
      />
    </svg>
  );
}

function RevisionRow(props: {
  row: RevisionTreeRow;
  columns: number;
  now: Date;
  selected: boolean;
  onSelect(revisionId: string): void;
}) {
  const revision: CardRevision = props.row.revision;

  return (
    <button
      type="button"
      data-testid="revision-node"
      data-revision-id={revision.id}
      aria-pressed={props.selected}
      onClick={() => props.onSelect(revision.id)}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-1 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
        props.selected && "bg-accent/60",
      )}
    >
      <RowGraph row={props.row} columns={props.columns} selected={props.selected} />
      <span className="min-w-0">
        <span className="block text-[13px] leading-tight">{SOURCE_LABELS[revision.source]}</span>
        <span className="block text-[11px] leading-tight text-muted-foreground">
          {timeLabel(revision.createdAt, props.now)}
        </span>
      </span>
      {props.selected && (
        <span
          data-testid="revision-confirm"
          className="ml-2 rounded bg-accent px-1.5 py-0.5 text-[11px] text-accent-foreground"
        >
          Click again to restore
        </span>
      )}
      <span className="ml-auto text-xs text-muted-foreground">
        {wordCount(revision.bodyMd)} words
      </span>
    </button>
  );
}

interface RevisionTreeProps {
  card: Card;
  rows: RevisionTreeRow[];
  columns: number;
  now: Date;
  selectedId: string | null;
  onSelect(revisionId: string): void;
}

export function RevisionTree({ card, rows, columns, now, selectedId, onSelect }: RevisionTreeProps) {
  return (
    <div className="pb-1">
      <CurrentVersionRow words={wordCount(card.bodyMd)} hasRevisions={rows.length > 0} columns={columns} />
      {rows.map((row) => (
        <RevisionRow
          key={row.revision.id}
          row={row}
          columns={columns}
          now={now}
          selected={row.revision.id === selectedId}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
