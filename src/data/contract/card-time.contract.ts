// Contract of the card time repository (change card-time).
import type { CardTimeRow } from "@/domain/card-time";
import { describe, expect, it } from "vitest";
import { makeCard, type ContractContext } from "./helpers";

const T1 = "2026-10-19T09:00:00.000Z";
const T2 = "2026-10-19T10:00:00.000Z";
const T3 = "2026-10-19T11:00:00.000Z";

function row(id: string, cardId: string, kind: CardTimeRow["kind"], startedAt: string, endedAt: string | null, seconds = 0): CardTimeRow {
  return { id, cardId, kind, startedAt, endedAt, seconds };
}

export function describeCardTimeContract(ctx: ContractContext): void {
  describe("card time (change card-time)", () => {
    it("insert then listForCard and listSince: startedAt ascending, then the insertion order", async () => {
      const repos = ctx.getRepos();
      const a = await makeCard(repos, "a");
      const b = await makeCard(repos, "b");
      const late = row("late", a.id, "edit", T3, T3, 60);
      await repos.cardTime.insert(late);
      await repos.cardTime.insert(row("early", a.id, "adjust", T1, T1, -300));
      await repos.cardTime.insert(row("other", b.id, "timer", T2, T3, 3600));
      await repos.cardTime.insert(row("tie", a.id, "timer", T1, null));
      const ids = (rows: CardTimeRow[]) => rows.map((item) => item.id);
      expect(ids(await repos.cardTime.listForCard(a.id))).toEqual(["early", "tie", "late"]);
      expect(ids(await repos.cardTime.listSince(T2))).toEqual(["other", "late"]);
      expect((await repos.cardTime.listForCard(a.id))[0]).toEqual(row("early", a.id, "adjust", T1, T1, -300));
      // The repository keeps its own copy.
      late.seconds = 1;
      expect((await repos.cardTime.listForCard(a.id))[2]!.seconds).toBe(60);
    });

    it("running returns the open timer, update ends it; a missing id or card fails", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "a");
      expect(await repos.cardTime.running()).toBeNull();
      await repos.cardTime.insert(row("edit", card.id, "edit", T1, T1));
      await repos.cardTime.insert(row("t1", card.id, "timer", T2, null));
      expect(await repos.cardTime.running()).toEqual(row("t1", card.id, "timer", T2, null));
      await repos.cardTime.update("t1", { endedAt: T3, seconds: 3600 });
      expect(await repos.cardTime.running()).toBeNull();
      expect((await repos.cardTime.listForCard(card.id))[1]).toEqual(row("t1", card.id, "timer", T2, T3, 3600));
      // Update of a missing id is a NotFoundError, insert for a missing card fails.
      await expect(repos.cardTime.update("missing", { endedAt: T1, seconds: 0 })).rejects.toThrow("card time not found: missing");
      await expect(repos.cardTime.insert(row("x", "no-card", "edit", T1, T1))).rejects.toThrow();
    });

    it("a card delete removes its time rows", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "a");
      const kept = await makeCard(repos, "b");
      await repos.cardTime.insert(row("gone", card.id, "edit", T1, T1, 30));
      await repos.cardTime.insert(row("kept", kept.id, "edit", T1, T1, 30));
      await repos.cards.deleteCard(card.id);
      expect((await repos.cardTime.listSince(T1)).map((item) => item.id)).toEqual(["kept"]);
    });

    it("restoreSnapshot after deleteCard brings the time rows back (undo of a delete)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "a");
      const rows = [row("e1", card.id, "edit", T1, T2, 3600), row("t1", card.id, "timer", T2, null), row("a1", card.id, "adjust", T3, T3, -60)];
      for (const item of rows) await repos.cardTime.insert(item);
      const snapshot = await repos.cards.snapshot(card.id);
      expect(snapshot.cardTime).toEqual(rows);
      await repos.cards.deleteCard(card.id);
      expect(await repos.cardTime.listForCard(card.id)).toEqual([]);
      await repos.cards.restoreSnapshot(snapshot);
      expect(await repos.cardTime.listForCard(card.id)).toEqual(rows);
      expect(await repos.cardTime.running()).toEqual(rows[1]);
    });
  });
}
