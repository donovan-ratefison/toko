// Right-side inspector of the selected Shift block (validated on the mockup shift-run-arbre): a click
// on a block opens it, the ✕, a click on the lanes or Escape close it. It names the project, the
// agent, the state, the planned and real hours and the upstream and downstream dependencies with
// their kind (hard/soft); Hold / Resume runs the real hold action (a block held in
// cascade behind another only shows Resume when nothing holds it directly).
import { useEffect } from "react";
import { Pause, Play, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { heldRootOf } from "@/herdr/plan";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { blockColor, colorClass } from "./color";
import { STATUS_LABELS } from "./LegendOverlay";

const MIN = 60_000;
const fHM = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function fDur(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <span className="w-[4.5rem] shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

export function BlockInspector() {
  const selectedId = useAppStore((s) => s.shiftSelectedId);
  const setSelected = useAppStore((s) => s.setShiftSelectedId);
  const blocks = useAppStore((s) => s.shiftBlocks);
  const edges = useAppStore((s) => s.shiftEdges);
  const reals = useAppStore((s) => s.shiftRealBlocks);
  const boards = useAppStore((s) => s.boards);
  const colorBy = useAppStore((s) => s.shiftColorBy);
  const holdShiftSend = useAppStore((s) => s.holdShiftSend);
  const resumeShiftSend = useAppStore((s) => s.resumeShiftSend);

  const block = selectedId === null ? undefined : blocks.find((item) => item.id === selectedId);

  useEffect(() => {
    if (selectedId === null) return;
    const close = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedId, setSelected]);

  if (selectedId === null || block === undefined) return null;

  const real = reals.find((item) => item.id === block.id);
  const holder = heldRootOf(block, blocks, edges);
  // The names of every send on the timeline: a dependency can point at a send that already left the
  // plan (it ran), the edge stays meaningful.
  const nameOf = new Map<string, string>([
    ...blocks.map((item) => [item.id, item.name] as const),
    ...reals.map((item) => [item.id, item.name] as const),
  ]);
  const depLabel = (otherId: string, kind: "hard" | "soft"): string => `${nameOf.get(otherId) ?? "Unknown send"} (${kind})`;
  const upstreams = edges.filter((edge) => edge.sendId === block.id).map((edge) => depLabel(edge.dependsOnSendId, edge.kind));
  const downstreams = edges.filter((edge) => edge.dependsOnSendId === block.id).map((edge) => depLabel(edge.sendId, edge.kind));
  const resumable = block.held && holder === null;

  return (
    <aside data-testid="shift-inspector" className="flex w-[280px] shrink-0 flex-col overflow-y-auto border-l border-border">
      <div className="flex items-start gap-1.5 border-b border-border p-3 pb-2.5">
        <span aria-hidden className={cn("mt-[5px] size-2 shrink-0 rounded-full", colorClass(blockColor(colorBy, block)))} />
        <h2 className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug">{block.name}</h2>
        <button
          type="button"
          title="Close the inspector"
          aria-label="Close the inspector"
          data-testid="shift-inspector-close"
          className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
          onClick={() => setSelected(null)}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5 p-3 text-[11.5px] leading-relaxed">
        <Row label="Project">{block.boardId !== null ? (boards.find((board) => board.id === block.boardId)?.name ?? "Unknown project") : "No project"}</Row>
        <Row label="Agent">{block.agent === "" ? "None" : block.agent}</Row>
        <Row label="Status">
          {STATUS_LABELS[block.status]}
          {block.held && holder === null ? " · on hold" : ""}
        </Row>
        <Row label="Planned">
          {block.plannedStart !== null ? (
            <span className="font-mono tabular-nums">
              {fHM(new Date(block.plannedStart).getTime())} → {fHM(new Date(block.plannedStart).getTime() + block.plannedMinutes * MIN)} · {fDur(block.plannedMinutes)}
            </span>
          ) : (
            "Not planned"
          )}
        </Row>
        <Row label="Actual">
          {real !== undefined ? (
            <span className="font-mono tabular-nums">
              {fHM(new Date(real.start).getTime())} → {fHM(new Date(real.start).getTime() + real.minutes * MIN)}
              {real.status === "waiting" ? " · running" : ""} · {fDur(real.minutes)}
            </span>
          ) : (
            "Not yet"
          )}
        </Row>
        {holder !== null && <Row label="Held">by {holder.name}</Row>}
        {upstreams.length > 0 && <Row label="Upstream">{upstreams.join(" · ")}</Row>}
        {downstreams.length > 0 && <Row label="Downstream">{downstreams.join(" · ")}</Row>}
      </div>
      <div className="mt-auto border-t border-border p-3">
        <button
          type="button"
          data-testid="shift-inspector-hold"
          className="flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background text-[11.5px] font-medium shadow-sm hover:bg-accent"
          onClick={() => void (resumable ? resumeShiftSend(block.id) : holdShiftSend(block.id))}
        >
          {resumable ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          {resumable ? "Resume" : "Hold"}
        </button>
      </div>
    </aside>
  );
}
