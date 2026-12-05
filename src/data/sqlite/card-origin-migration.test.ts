// @vitest-environment node
// Backfill of migration 0031 (change herdr-round-2, P8): the origin of the existing cards.
/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "src/data/migrations");
const T = "2026-01-01T00:00:00.000Z";

describe("migration 0031_card_origin", () => {
  it("fills herdr, robot and the copies from reliable signals, the rest stays user", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    const files = readdirSync(DIR).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => name < "0031")) db.exec(readFileSync(join(DIR, file), "utf8"));

    const cards = ["plain", "reply", "robot", "answer", "tagged", "merge", "manual-merge", "copy", "copy-of-copy", "one"];
    for (const id of cards) {
      db.prepare("INSERT INTO card (id, body_doc, created_at, updated_at) VALUES (?, '{}', ?, ?)").run(id, T, T);
    }
    const link = db.prepare("INSERT INTO card_link (id, from_card_id, to_card_id, relation, created_at) VALUES (?, ?, ?, ?, ?)");
    db.prepare(
      "INSERT INTO card_send (id, card_id, host_id, host_label, pane_id, pane_label, place_label, sent_at, status, reply_card_id) " +
        "VALUES ('s1', 'plain', 'local', 'This computer', 'w1:p1', 'pi', 'toko', ?, 'replied', 'reply')",
    ).run(T);
    db.prepare("INSERT INTO robot (card_id, face, input_policy, model, created_at) VALUES ('robot', 'R', 'selection', 'default', ?)").run(T);
    link.run("l1", "answer", "robot", "derived_by_recipe", T);
    db.prepare("INSERT INTO tag (id, name, color, created_at) VALUES ('t1', 'bot-answer', 'zinc', ?)").run(T);
    db.prepare("INSERT INTO card_tag (card_id, tag_id) VALUES ('tagged', 't1')").run();
    const run = db.prepare(
      "INSERT INTO ai_run (id, card_id, input_card_ids, provider, model, input_tokens, output_tokens, status, created_at) VALUES (?, ?, '[]', 'mock', 'm', 0, 0, 'ok', ?)",
    );
    // An AI merge logs its result card; a robot run logs the robot card, which stays user.
    run.run("r1", "merge", T);
    run.run("r2", "robot", T);
    link.run("l2", "merge", "one", "merged_from", T);
    link.run("l3", "manual-merge", "one", "merged_from", T);
    link.run("l4", "copy", "answer", "copied_from", T);
    link.run("l5", "copy-of-copy", "copy", "copied_from", T);

    db.exec(readFileSync(join(DIR, "0031_card_origin.sql"), "utf8"));

    const rows = db.prepare("SELECT id, origin FROM card").all() as { id: string; origin: string }[];
    expect(Object.fromEntries(rows.map((row) => [row.id, row.origin]))).toEqual({
      plain: "user",
      reply: "herdr",
      robot: "user",
      answer: "robot",
      tagged: "robot",
      merge: "robot",
      "manual-merge": "user",
      copy: "robot",
      "copy-of-copy": "robot",
      one: "user",
    });
    expect(() => db.prepare("UPDATE card SET origin = 'alien' WHERE id = 'plain'").run()).toThrow();
  });
});
