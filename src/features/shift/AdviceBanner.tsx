// Advice banner of the Shift timeline (change shift-planner, SH9): one problem at a time, a dependency
// conflict. The double bookings keep their small amber markers on the blocks (data-shift-double) but
// never reach the banner. The banner disappears once nothing is wrong.
import { useMemo } from "react";
import { TriangleAlert } from "lucide-react";
import { useAppStore } from "@/app/store";
import { detectConflicts } from "@/herdr/plan";

export function AdviceBanner() {
  const blocks = useAppStore((s) => s.shiftBlocks);
  const edges = useAppStore((s) => s.shiftEdges);
  const reals = useAppStore((s) => s.shiftRealBlocks);

  const placed = useMemo(() => blocks.filter((block) => block.plannedStart !== null), [blocks]);
  const realById = useMemo(() => new Map(reals.map((real) => [real.id, real])), [reals]);
  const conflicts = useMemo(
    () =>
      detectConflicts(
        [
          // A real run of the send (replied, failed, stopped) gives the real start and duration: the
          // conflict of the downstream uses the real end of the upstream when it is known.
          ...placed.map((block) => {
            const real = realById.get(block.id);
            return {
              id: block.id,
              laneId: block.laneId,
              plannedStart: block.plannedStart,
              plannedMinutes: block.plannedMinutes,
              sentAt: real?.start ?? null,
              realMinutes: real?.minutes ?? 0,
            };
          }),
          // The upstreams that already left the plan still gate their downstreams by their real end.
          ...reals.map((real) => ({ id: real.id, laneId: real.laneId, plannedStart: null, plannedMinutes: 0, sentAt: real.start, realMinutes: real.minutes })),
        ],
        edges.map((edge) => ({ sendId: edge.sendId, dependsOnSendId: edge.dependsOnSendId, kind: edge.kind })),
      ),
    [placed, edges, realById, reals],
  );

  let conflict: { downstream: (typeof placed)[number]; upstream: (typeof placed)[number] } | null = null;
  for (const id of conflicts) {
    const downstream = placed.find((block) => block.id === id);
    if (downstream === undefined) continue;
    const edge = edges.find((item) => item.sendId === id);
    const upstream = edge !== undefined ? placed.find((block) => block.id === edge.dependsOnSendId) : undefined;
    if (upstream !== undefined) {
      conflict = { downstream, upstream };
      break;
    }
  }

  // Nothing wrong: no banner.
  if (conflict === null) return null;

  return (
    <div
      data-testid="shift-advice"
      className="flex h-8 shrink-0 items-center gap-2 border-b border-border bg-amber-500/10 px-3 text-[12px]"
    >
      <TriangleAlert className="size-3.5 shrink-0 text-amber-600" />
      <span data-testid="shift-advice-text" className="min-w-0 flex-1 truncate">
        {`${conflict.downstream.name} starts before the end of ${conflict.upstream.name}.`}
      </span>
    </div>
  );
}
