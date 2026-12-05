import { nowIso } from "@/domain/ids";
import type { RunRepository } from "@/data/repositories";
import type { AIRun } from "@/domain/types";
import type { SqlDatabase } from "./db";
import { toAIRun, type AIRunRow } from "./rows";

export function createRunRepository(db: SqlDatabase): RunRepository {
  async function log(run: AIRun): Promise<void> {
    await db.execute(
      "INSERT INTO ai_run (id, card_id, input_card_ids, provider, model, input_tokens, output_tokens, cost_usd, status, created_at) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [
        run.id,
        run.cardId,
        JSON.stringify(run.inputCardIds),
        run.provider,
        run.model,
        run.inputTokens,
        run.outputTokens,
        run.costUsd,
        run.status,
        run.createdAt ?? nowIso(),
      ],
    );
  }

  async function count(): Promise<number> {
    const rows = await db.select<{ n: number }[]>("SELECT COUNT(*) AS n FROM ai_run");
    return rows[0]?.n ?? 0;
  }

  async function list(): Promise<AIRun[]> {
    const rows = await db.select<AIRunRow[]>("SELECT * FROM ai_run ORDER BY created_at DESC, rowid DESC");
    return rows.map(toAIRun);
  }

  return { log, count, list };
}
