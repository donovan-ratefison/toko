CREATE TABLE board (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_inbox INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  archived_at TEXT,
  viewport_x REAL NOT NULL DEFAULT 0,
  viewport_y REAL NOT NULL DEFAULT 0,
  zoom REAL NOT NULL DEFAULT 1
);

CREATE TABLE card (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'prompt' CHECK (kind IN ('prompt', 'recipe')),
  title TEXT NOT NULL DEFAULT '',
  title_is_auto INTEGER NOT NULL DEFAULT 1,
  body_doc TEXT NOT NULL,
  body_md TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'sent', 'archived')),
  color TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE placement (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  w REAL NOT NULL DEFAULT 240,
  h REAL,
  sort_index INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0,
  UNIQUE (board_id, card_id)
);

CREATE INDEX placement_card_idx ON placement (card_id);

CREATE VIRTUAL TABLE card_fts USING fts5 (title, body_md, content = 'card', content_rowid = 'rowid');

CREATE TRIGGER card_fts_insert AFTER INSERT ON card BEGIN
  INSERT INTO card_fts (rowid, title, body_md) VALUES (new.rowid, new.title, new.body_md);
END;

CREATE TRIGGER card_fts_delete AFTER DELETE ON card BEGIN
  INSERT INTO card_fts (card_fts, rowid, title, body_md) VALUES ('delete', old.rowid, old.title, old.body_md);
END;

CREATE TRIGGER card_fts_update AFTER UPDATE OF title, body_md ON card BEGIN
  INSERT INTO card_fts (card_fts, rowid, title, body_md) VALUES ('delete', old.rowid, old.title, old.body_md);
  INSERT INTO card_fts (rowid, title, body_md) VALUES (new.rowid, new.title, new.body_md);
END;
