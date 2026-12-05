CREATE TABLE frame (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  w REAL NOT NULL,
  h REAL NOT NULL,
  color TEXT,
  collapsed INTEGER NOT NULL DEFAULT 0,
  sort_mode TEXT NOT NULL DEFAULT 'manual' CHECK (sort_mode IN ('manual', 'title', 'updated', 'status')),
  created_at TEXT NOT NULL
);

CREATE INDEX frame_board_idx ON frame (board_id);

ALTER TABLE placement ADD COLUMN frame_id TEXT REFERENCES frame (id) ON DELETE SET NULL;

CREATE TABLE tag (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT NOT NULL CHECK (color IN ('orange', 'violet', 'amber', 'teal', 'blue', 'rose', 'emerald', 'zinc')),
  created_at TEXT NOT NULL
);

CREATE TABLE card_tag (
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tag (id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, tag_id)
);

CREATE INDEX card_tag_tag_idx ON card_tag (tag_id);

CREATE TABLE comment (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai')),
  created_at TEXT NOT NULL
);

CREATE INDEX comment_card_idx ON comment (card_id, created_at);

CREATE TABLE card_revision (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_doc TEXT NOT NULL,
  body_md TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'ai', 'restore')),
  run_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX card_revision_card_idx ON card_revision (card_id, created_at);

CREATE TABLE card_link (
  id TEXT PRIMARY KEY,
  from_card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  to_card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  relation TEXT NOT NULL CHECK (relation IN ('merged_from', 'derived_by_recipe', 'variant_of', 'copied_from')),
  run_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX card_link_from_idx ON card_link (from_card_id);
CREATE INDEX card_link_to_idx ON card_link (to_card_id);

-- Full-text index: title, body, tag names and comment bodies. rowid = card.rowid.
DROP TRIGGER card_fts_insert;
DROP TRIGGER card_fts_delete;
DROP TRIGGER card_fts_update;
DROP TABLE card_fts;

CREATE VIRTUAL TABLE card_fts USING fts5 (title, body_md, tags, comments);

INSERT INTO card_fts (rowid, title, body_md, tags, comments)
SELECT rowid, title, body_md, '', '' FROM card;

CREATE TRIGGER card_fts_card_insert AFTER INSERT ON card BEGIN
  INSERT INTO card_fts (rowid, title, body_md, tags, comments) VALUES (new.rowid, new.title, new.body_md, '', '');
END;

CREATE TRIGGER card_fts_card_delete AFTER DELETE ON card BEGIN
  DELETE FROM card_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER card_fts_card_update AFTER UPDATE OF title, body_md ON card BEGIN
  UPDATE card_fts SET title = new.title, body_md = new.body_md WHERE rowid = new.rowid;
END;

CREATE TRIGGER card_fts_tag_insert AFTER INSERT ON card_tag BEGIN
  UPDATE card_fts
  SET tags = (
    SELECT coalesce(group_concat(t.name, ' '), '')
    FROM card_tag ct JOIN tag t ON t.id = ct.tag_id
    WHERE ct.card_id = new.card_id
  )
  WHERE rowid = (SELECT rowid FROM card WHERE id = new.card_id);
END;

CREATE TRIGGER card_fts_tag_delete AFTER DELETE ON card_tag BEGIN
  UPDATE card_fts
  SET tags = (
    SELECT coalesce(group_concat(t.name, ' '), '')
    FROM card_tag ct JOIN tag t ON t.id = ct.tag_id
    WHERE ct.card_id = old.card_id
  )
  WHERE rowid = (SELECT rowid FROM card WHERE id = old.card_id);
END;

CREATE TRIGGER card_fts_tag_rename AFTER UPDATE OF name ON tag BEGIN
  UPDATE card_fts
  SET tags = (
    SELECT coalesce(group_concat(t.name, ' '), '')
    FROM card_tag ct JOIN tag t ON t.id = ct.tag_id
    WHERE ct.card_id = (SELECT c.id FROM card c WHERE c.rowid = card_fts.rowid)
  )
  WHERE rowid IN (SELECT c.rowid FROM card c JOIN card_tag ct ON ct.card_id = c.id WHERE ct.tag_id = new.id);
END;

CREATE TRIGGER card_fts_comment_insert AFTER INSERT ON comment BEGIN
  UPDATE card_fts
  SET comments = (SELECT coalesce(group_concat(body, ' '), '') FROM comment WHERE card_id = new.card_id)
  WHERE rowid = (SELECT rowid FROM card WHERE id = new.card_id);
END;

CREATE TRIGGER card_fts_comment_delete AFTER DELETE ON comment BEGIN
  UPDATE card_fts
  SET comments = (SELECT coalesce(group_concat(body, ' '), '') FROM comment WHERE card_id = old.card_id)
  WHERE rowid = (SELECT rowid FROM card WHERE id = old.card_id);
END;
