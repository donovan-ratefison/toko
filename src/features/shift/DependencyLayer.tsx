// Dependency arrows of the Shift timeline (change shift-planner, design 3). One SVG over the lanes:
// curved paths from the right edge of the upstream block to the left edge of the downstream block,
// staggered when several arrows leave the same block, offset per index so the corridors do not overlap.
// Hovering a block lights its arrows and dims the others; a double-click toggles hard and soft
// (setDependencyKind); a conflict draws its red ring on the blocks (PlannerCanvas), the edge itself dims.
import { useState } from "react";

/** Axis-aligned box of one block, in the pixel space of the SVG (the lanes container). */
export interface ShiftBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShiftEdge {
  id: string;
  sendId: string;
  dependsOnSendId: string;
  kind: "hard" | "soft";
}

interface DependencyLayerProps {
  boxes: ShiftBox[];
  edges: ShiftEdge[];
  /** The ids of the blocks in dependency conflict: their edges draw dimmed red. */
  conflicts: ReadonlySet<string>;
  /** The block the pointer hovers: its edges stay full, the others fade. Null: no focus. */
  hoveredBlockId: string | null;
  /** A draft edge being drawn from the right-edge dot of fromId to the pointer (lanes pixel space). */
  draft: { fromId: string; x: number; y: number } | null;
  onToggleKind: (edgeId: string) => void;
}

/** The outgoing arrows of a block leave from vertically staggered anchors: one slot per edge index. */
function anchorY(box: ShiftBox, index: number, count: number): number {
  if (count <= 1) return box.y + box.h / 2;
  const slot = box.h / (count + 1);
  return box.y + slot * (index + 1);
}

function edgePath(startX: number, startY: number, endX: number, endY: number, bend: number): string {
  const midX = (startX + endX) / 2 + bend;
  return `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
}

export function DependencyLayer({ boxes, edges, conflicts, hoveredBlockId, draft, onToggleKind }: DependencyLayerProps) {
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const outCount = new Map<string, number>();
  for (const edge of edges) outCount.set(edge.dependsOnSendId, (outCount.get(edge.dependsOnSendId) ?? 0) + 1);
  const outIndex = new Map<string, number>();
  const lanes = edges.map((edge) => {
    const up = byId.get(edge.dependsOnSendId);
    const down = byId.get(edge.sendId);
    if (up === undefined || down === undefined) return null;
    const index = outIndex.get(edge.dependsOnSendId) ?? 0;
    outIndex.set(edge.dependsOnSendId, index + 1);
    const count = outCount.get(edge.dependsOnSendId) ?? 1;
    const startX = up.x + up.w;
    const startY = anchorY(up, index, count);
    const endX = down.x;
    const endY = down.y + down.h / 2;
    // One corridor per index: the curve of the second arrow leaving a block bends a bit further.
    const bend = index * 12;
    const conflict = conflicts.has(edge.sendId) && conflicts.has(edge.dependsOnSendId);
    const hot = hoveredBlockId === null || hoveredBlockId === edge.sendId || hoveredBlockId === edge.dependsOnSendId || hoveredEdgeId === edge.id;
    const d = edgePath(startX, startY, endX, endY, bend);
    return { edge, d, conflict, hot, down };
  });

  const draftPath = (() => {
    if (draft === null) return null;
    const from = byId.get(draft.fromId);
    if (from === undefined) return null;
    return edgePath(from.x + from.w, from.y + from.h / 2, draft.x, draft.y, 0);
  })();

  return (
    <svg
      data-testid="shift-dependencies"
      className="pointer-events-none absolute inset-0 z-20 overflow-visible"
      width="100%"
      height="100%"
    >
      {lanes.map((lane) =>
        lane === null ? null : (
          <g
            key={lane.edge.id}
            className={hoveredBlockId !== null || hoveredEdgeId !== null ? (lane.hot ? "opacity-100" : "opacity-10") : undefined}
            style={{ transition: "opacity .15s ease" }}
          >
            <path
              d={lane.d}
              fill="none"
              strokeWidth={11}
              stroke="#000"
              strokeOpacity={0}
              className="pointer-events-auto cursor-pointer"
              data-testid={`shift-edge-hit-${lane.edge.id}`}
              onPointerEnter={() => setHoveredEdgeId(lane.edge.id)}
              onPointerLeave={() => setHoveredEdgeId(null)}
              onDoubleClick={() => onToggleKind(lane.edge.id)}
            />
            <path
              d={lane.d}
              fill="none"
              strokeWidth={1.25}
              className={lane.conflict ? "stroke-red-500/80" : "stroke-muted-foreground/75"}
              strokeDasharray={lane.edge.kind === "soft" ? "5 4" : undefined}
            />
            {/* Arrowhead at the downstream end. */}
            <circle cx={lane.down.x} cy={lane.down.y + lane.down.h / 2} r={2.5} className={lane.conflict ? "fill-red-500" : "fill-muted-foreground"} />
          </g>
        ),
      )}
      {draftPath !== null && <path d={draftPath} fill="none" strokeWidth={1.5} className="stroke-muted-foreground" strokeDasharray="4 4" />}
    </svg>
  );
}
