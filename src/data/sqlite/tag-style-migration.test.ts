// @vitest-environment node
// Migrations 0035 to 0037 (change tag-styles): positions by name for the existing tags, the bubble and then the
// robot badge for the reply tags, positions by name for the tags of each card.
/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { defaultStyleForTag, EMPTY_TAG_STYLE } from "@/domain/tag-style";
import { parseTagStyle, tagStyleJson } from "@/data/tag-fields";

const DIR = join(process.cwd(), "src/data/migrations");
const T = "2026-01-01T00:00:00.000Z";
/** The default style of the reply tags that 0035 writes. */
const OLD_REPLY_STYLE = { ...EMPTY_TAG_STYLE, silhouette: "bubble-left" as const };

function migrateBefore(version: string): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = readdirSync(DIR).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files.filter((name) => name < version)) db.exec(readFileSync(join(DIR, file), "utf8"));
  return db;
}

it("0035 sets positions in case-insensitive name order and the bubble on agent-reply and bot-answer", () => {
  const db = migrateBefore("0035");
  const insert = db.prepare("INSERT INTO tag (id, name, color, created_at) VALUES (?, ?, 'blue', ?)");
  for (const [id, name] of [["t1", "beta"], ["t2", "Alpha"], ["t3", "agent-reply"], ["t4", "Zed"], ["t5", "bot-answer"], ["t6", "alpha2"]]) {
    insert.run(id, name, T);
  }
  // The name is unique without case: two names that differ only by case cannot exist.
  expect(() => insert.run("t7", "BETA", T)).toThrow();
  db.exec(readFileSync(join(DIR, "0035_tag_style.sql"), "utf8"));
  const rows = db.prepare("SELECT name, style, favorite, position FROM tag ORDER BY position").all() as {
    name: string;
    style: string | null;
    favorite: number;
    position: number;
  }[];
  expect(rows.map((row) => [row.name, row.position])).toEqual([
    ["agent-reply", 0],
    ["Alpha", 1],
    ["alpha2", 2],
    ["beta", 3],
    ["bot-answer", 4],
    ["Zed", 5],
  ]);
  expect(rows.every((row) => row.favorite === 0)).toBe(true);
  const styles = Object.fromEntries(rows.map((row) => [row.name, parseTagStyle(row.style)]));
  expect(styles["agent-reply"]).toEqual(OLD_REPLY_STYLE);
  expect(styles["bot-answer"]).toEqual(OLD_REPLY_STYLE);
  expect(styles.beta).toBeNull();
});

it("0036 gives the robot badge to the reply tags that keep the 0035 default, and keeps a style set by the user", () => {
  const db = migrateBefore("0036");
  const insert = db.prepare("INSERT INTO tag (id, name, color, created_at, style) VALUES (?, ?, 'zinc', ?, ?)");
  const userStyle = tagStyleJson({ ...OLD_REPLY_STYLE, outline: "dashed" });
  insert.run("t1", "agent-reply", T, tagStyleJson(OLD_REPLY_STYLE));
  insert.run("t2", "bot-answer", T, userStyle);
  insert.run("t3", "other", T, tagStyleJson(OLD_REPLY_STYLE));
  db.exec(readFileSync(join(DIR, "0036_tag_style_bot.sql"), "utf8"));
  const styles = Object.fromEntries(
    (db.prepare("SELECT name, style FROM tag").all() as { name: string; style: string | null }[]).map((row) => [row.name, row.style]),
  );
  expect(parseTagStyle(styles["agent-reply"])).toEqual(defaultStyleForTag("agent-reply"));
  expect(defaultStyleForTag("agent-reply")).toMatchObject({ silhouette: "bubble-left", mark: "badge", icon: "bot" });
  expect(styles["bot-answer"]).toBe(userStyle);
  expect(parseTagStyle(styles.other)).toEqual(OLD_REPLY_STYLE);
});

it("0037 sets the position of the tags of each card in case-insensitive name order and keeps the search text", () => {
  const db = migrateBefore("0037");
  const insertTag = db.prepare("INSERT INTO tag (id, name, color, created_at) VALUES (?, ?, 'blue', ?)");
  for (const [id, name] of [["t1", "beta"], ["t2", "Alpha"], ["t3", "zed"]]) insertTag.run(id, name, T);
  const insertCard = db.prepare(
    "INSERT INTO card (id, kind, title, body_doc, body_md, created_at, updated_at) VALUES (?, 'prompt', 'x', '{}', '', ?, ?)",
  );
  insertCard.run("c1", T, T);
  insertCard.run("c2", T, T);
  const link = db.prepare("INSERT INTO card_tag (card_id, tag_id) VALUES (?, ?)");
  for (const [card, tag] of [["c1", "t3"], ["c1", "t1"], ["c1", "t2"], ["c2", "t3"], ["c2", "t1"]]) link.run(card, tag);
  const searchText = () => db.prepare("SELECT tags FROM card_fts ORDER BY rowid").all();
  const before = searchText();
  db.exec(readFileSync(join(DIR, "0037_card_tag_position.sql"), "utf8"));
  const rows = db.prepare("SELECT card_id, tag_id, position FROM card_tag ORDER BY card_id, position").all();
  expect(rows.map((row) => [row.card_id, row.tag_id, row.position])).toEqual([
    ["c1", "t2", 0],
    ["c1", "t1", 1],
    ["c1", "t3", 2],
    ["c2", "t1", 0],
    ["c2", "t3", 1],
  ]);
  expect(searchText()).toEqual(before);
});

it("parseTagStyle reads bad rows as null and fills missing or unknown slots", () => {
  expect(parseTagStyle(null)).toBeNull();
  expect(parseTagStyle("{bad")).toBeNull();
  expect(parseTagStyle("[1]")).toBeNull();
  expect(parseTagStyle('"note"')).toBeNull();
  expect(parseTagStyle('{"silhouette":"blob","outline":"dashed","icon":"rocket"}')).toEqual({
    silhouette: null,
    outline: "dashed",
    halo: false,
    mark: null,
    icon: "check",
    surface: null,
    presence: null,
  });
  expect(parseTagStyle('{"silhouette":"blob"}')).toBeNull();
  expect(parseTagStyle('{"mark":"badge","icon":"bot"}')).toMatchObject({ mark: "badge", icon: "bot" });
  expect(parseTagStyle('{"mark":"sticker","icon":"question"}')).toMatchObject({ mark: "sticker", icon: "question" });
});
