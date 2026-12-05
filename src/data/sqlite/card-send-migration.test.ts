// @vitest-environment node
// Migration 0030 builds the card_send table again (change herdr-round-2, P10): the stored sends stay, in order.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const sql = (file: string) => readFileSync(join(process.cwd(), "src/data/migrations", file), "utf8");

it("0030 keeps the sends and their insertion order, and accepts the status scheduled", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(sql("0029_card_send.sql"));
  const insert = db.prepare(
    "INSERT INTO card_send (id, card_id, host_id, host_label, pane_id, pane_label, place_label, sent_at, status, reply_text) " +
      "VALUES (?, 'c1', 'local', 'This computer', 'w1:p1', 'pi', 'toko / agents', '2026-10-19T10:00:00.000Z', ?, ?)",
  );
  insert.run("b", "replied", "Done.");
  insert.run("a", "waiting", null);
  db.exec(sql("0030_card_send_schedule.sql"));
  const rows = db.prepare("SELECT id, status, reply_text, scheduled_at, schedule_mode, scheduled_text FROM card_send ORDER BY rowid").all();
  expect(rows).toEqual([
    { id: "b", status: "replied", reply_text: "Done.", scheduled_at: null, schedule_mode: null, scheduled_text: null },
    { id: "a", status: "waiting", reply_text: null, scheduled_at: null, schedule_mode: null, scheduled_text: null },
  ]);
  db.prepare("UPDATE card_send SET status = 'scheduled', schedule_mode = 'idle' WHERE id = 'a'").run();
  expect(() => db.prepare("UPDATE card_send SET schedule_mode = 'later' WHERE id = 'a'").run()).toThrow();
});
