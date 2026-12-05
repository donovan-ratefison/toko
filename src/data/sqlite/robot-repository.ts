import { ValidationError } from "@/domain/errors";
import type { RobotRepository } from "@/data/repositories";
import type { Robot } from "@/domain/types";
import type { SqlDatabase } from "./db";
import { requireCard } from "./card-repository";
import { toRobot, type RobotRow } from "./rows";

export function createRobotRepository(db: SqlDatabase): RobotRepository {
  async function all(): Promise<Robot[]> {
    const rows = await db.select<RobotRow[]>("SELECT * FROM robot ORDER BY created_at, rowid");
    return rows.map(toRobot);
  }

  async function get(cardId: string): Promise<Robot | null> {
    const rows = await db.select<RobotRow[]>("SELECT * FROM robot WHERE card_id = $1", [cardId]);
    return rows.length === 0 ? null : toRobot(rows[0]);
  }

  async function upsert(robot: Robot): Promise<void> {
    await requireCard(db, robot.cardId);
    await db.execute(
      "INSERT INTO robot (card_id, face, description, input_policy, model, bot_group, mock_transform, output, auto_apply, created_at, library_since_days, library_include_archived) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) " +
        "ON CONFLICT (card_id) DO UPDATE SET face = $2, description = $3, input_policy = $4, model = $5, bot_group = $6, mock_transform = $7, output = $8, auto_apply = $9, library_since_days = $11, library_include_archived = $12",
      [robot.cardId, robot.face, robot.description, robot.inputPolicy, robot.model, robot.group, robot.mockTransform, robot.output, robot.autoApply ? 1 : 0, robot.createdAt, robot.library.sinceDays, robot.library.includeArchived ? 1 : 0],
    );
  }

  async function remove(cardId: string): Promise<void> {
    const result = await db.execute("DELETE FROM robot WHERE card_id = $1", [cardId]);
    if (result.rowsAffected === 0) throw new ValidationError(`robot not found: ${cardId}`);
  }

  return { all, get, upsert, delete: remove };
}
