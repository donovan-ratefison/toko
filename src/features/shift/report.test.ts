// Unit tests of the night report variables (change shift-planner, task 3.1).
import { describe, expect, it } from "vitest";
import type { AppState, ShiftRealBlock } from "@/app/state";
import { nightReportVars } from "./report";

const hour = 3_600_000;

function real(id: string, partial: Partial<ShiftRealBlock> = {}): ShiftRealBlock {
  return {
    id,
    laneId: "w1:p1",
    start: new Date(Date.now() - hour).toISOString(),
    minutes: 10,
    status: "replied",
    plannedStart: null,
    plannedEnd: null,
    name: `Bloc ${id}`,
    boardId: "b1",
    hostId: "local",
    hostLabel: "Local",
    agent: "claude",
    ...partial,
  };
}

function state(realBlocks: ShiftRealBlock[], period: AppState["shiftPeriod"] = "all"): AppState {
  return {
    shiftRealBlocks: realBlocks,
    shiftPeriod: period,
    shiftProjectFilter: [] as string[],
    shiftAgentFilter: [] as string[],
    boards: [{ id: "b1", name: "Facturation", isInbox: false, createdAt: "" }],
  } as AppState;
}

describe("nightReportVars", () => {
  it("counts per project with durations", () => {
    const vars = nightReportVars(
      state([
        real("a", { minutes: 20 }),
        real("b", { status: "failed", boardId: "b2" }),
        real("c", { status: "waiting" }),
      ]),
    );
    expect(vars.period).toBe("toute la période chargée (8 derniers jours)");
    expect(vars.stats).toContain("Facturation : 1 succès, 0 échec(s), 1 en cours");
    expect(vars.stats).toContain("Projet inconnu : 0 succès, 1 échec(s)");
  });

  it("follows the period filter", () => {
    const old = real("old", { start: new Date(Date.now() - 5 * 24 * hour).toISOString() });
    expect(nightReportVars(state([old], "yesterday")).stats).toContain("Aucun envoi");
    expect(nightReportVars(state([old], "7days")).stats).toContain("Facturation : 1 succès");
  });
});
