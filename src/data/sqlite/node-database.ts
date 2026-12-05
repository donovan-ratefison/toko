/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { SqlDatabase } from "./db";

// Test shim over node:sqlite. Only test files import it, never application code.
export function createNodeDatabase(): SqlDatabase {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of ["0001_init.sql", "0002_mvp.sql", "0003_feedback.sql", "0004_board_order.sql", "0005_board_links.sql", "0006_card_images.sql", "0007_link_label_color.sql", "0008_robots.sql", "0009_bot_params.sql", "0010_board_background.sql", "0012_link_ai_status.sql", "0013_board_groups.sql", "0014_card_rating.sql", "0015_bot_plan.sql", "0016_card_reminder.sql", "0017_notification.sql", "0018_timeblock.sql", "0019_timeblock_type_colors.sql", "0020_label.sql", "0021_label_text.sql", "0022_label_pin.sql", "0023_saved_highlight.sql", "0024_ephemeral_rename.sql", "0025_board_image.sql", "0026_board_rules.sql", "0027_library_robots.sql", "0028_board_pin.sql", "0029_card_send.sql", "0030_card_send_schedule.sql", "0031_card_origin.sql", "0032_card_send_queue.sql", "0033_agent_history.sql", "0034_card_send_reply_file.sql", "0035_tag_style.sql", "0036_tag_style_bot.sql", "0037_card_tag_position.sql", "0038_card_send_clear_first.sql", "0039_card_send_trim_before.sql", "0040_card_time.sql", "0041_card_stack.sql", "0042_card_send_delivered.sql", "0043_card_send_notify_ntfy.sql", "0044_shift_plan.sql", "0045_card_send_attach_images.sql", "0046_card_send_launch_choices.sql", "0047_card_send_direct_run.sql", "0048_default_board_name.sql"]) {
    db.exec(readFileSync(join(process.cwd(), "src/data/migrations", file), "utf8"));
  }
  return {
    select: async <T>(query: string, bindValues: unknown[] = []): Promise<T> => {
      const rows = db.prepare(toNodeQuery(query)).all(...bindValues.map(toNodeValue));
      return rows.map(dropBigInts) as T;
    },
    execute: async (query: string, bindValues: unknown[] = []) => {
      const result = db.prepare(toNodeQuery(query)).run(...bindValues.map(toNodeValue));
      return { rowsAffected: Number(result.changes) };
    },
  };
}

// $1, $2 become ?1, ?2 (numbered SQLite parameters, positional binding).
function toNodeQuery(query: string): string {
  return query.replaceAll(/\$(\d+)/g, "?$1");
}

function toNodeValue(value: unknown): SQLInputValue {
  if (typeof value === "bigint") return Number(value);
  if (value === null || typeof value === "number" || typeof value === "string") return value;
  throw new Error(`unsupported bind value: ${String(value)}`);
}

function dropBigInts(row: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "bigint") row[key] = Number(value);
  }
  return row;
}
