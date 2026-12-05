// The {{period}} and {{stats}} of the night report (change shift-planner, task 3.1): built from the
// Shift Rétrospection state, respecting its filters, so the report matches what the timeline shows.
import type { AppState, ShiftRealBlock } from "@/app/state";

const PERIOD_LABEL: Record<AppState["shiftPeriod"], string> = {
  all: "toute la période chargée (8 derniers jours)",
  yesterday: "hier",
  "7days": "les 7 derniers jours",
};

function projectOf(state: AppState, boardId: string | null): string {
  if (boardId === null) return "Hors projet";
  return state.boards.find((board) => board.id === boardId)?.name ?? "Projet inconnu";
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

/** The variables of the night report: the period label and the per-project stats of the visible real
 * sends (successes, failures, running, durations). The Rétrospection filters apply, so the report
 * matches what the timeline shows. */
export function nightReportVars(state: AppState): Record<string, string> {
  const periodLabel = PERIOD_LABEL[state.shiftPeriod];
  const sends = state.shiftRealBlocks.filter((send) => {
    if (state.shiftProjectFilter.length > 0 && (send.boardId === null || !state.shiftProjectFilter.includes(send.boardId))) return false;
    if (state.shiftAgentFilter.length > 0 && !state.shiftAgentFilter.includes(send.agent)) return false;
    const start = new Date(send.start).getTime();
    if (state.shiftPeriod === "yesterday") {
      const day = new Date();
      day.setHours(0, 0, 0, 0);
      return start >= day.getTime() - 24 * 3_600_000 && start < day.getTime();
    }
    if (state.shiftPeriod === "7days") return start >= Date.now() - 7 * 24 * 3_600_000;
    return true;
  });
  const projects = new Map<string, ShiftRealBlock[]>();
  for (const send of sends) {
    const key = send.boardId ?? "";
    const list = projects.get(key) ?? [];
    list.push(send);
    projects.set(key, list);
  }
  const lines: string[] = [`Période : ${PERIOD_LABEL[state.shiftPeriod]}`, ""];
  if (sends.length === 0) {
    lines.push("Aucun envoi sur la période.");
  } else {
    for (const [boardId, list] of [...projects.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
      const success = list.filter((send) => send.status === "replied").length;
      const failed = list.filter((send) => send.status === "failed").length;
      const running = list.filter((send) => send.status === "waiting").length;
      const stopped = list.filter((send) => send.status === "stopped").length;
      const ran = list.filter((send) => send.status === "ran").length;
      const minutes = list.reduce((total, send) => total + send.minutes, 0);
      lines.push(
        `- ${projectOf(state, boardId === "" ? null : boardId)} : ${success} succès, ${failed} échec(s), ${running} en cours, ${stopped} arrêté(s), ${ran} exécuté(s), durée totale ${duration(minutes)}`,
      );
    }
  }
  return { period: periodLabel, stats: lines.join("\n") };
}
