-- Send later (change herdr-round-2, P10): a send can wait for a time or for its agent to be idle.
-- SQLite can't change a CHECK constraint: the table is built again with the new status and columns.
-- The rowid is copied: it keeps the insertion order of the sends.
CREATE TABLE card_send_new (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  board_id TEXT,
  host_id TEXT NOT NULL,
  host_label TEXT NOT NULL,
  pane_id TEXT NOT NULL,
  agent TEXT,
  pane_label TEXT NOT NULL,
  place_label TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'waiting', 'replied', 'stopped', 'failed', 'ran')),
  create_reply_card INTEGER NOT NULL DEFAULT 1,
  before_text TEXT NOT NULL DEFAULT '',
  reply_text TEXT,
  reply_card_id TEXT,
  replied_at TEXT,
  error TEXT,
  scheduled_at TEXT,
  schedule_mode TEXT CHECK (schedule_mode IN ('time', 'idle')),
  scheduled_text TEXT
);

INSERT INTO card_send_new (
  rowid, id, card_id, board_id, host_id, host_label, pane_id, agent, pane_label, place_label, sent_at, status,
  create_reply_card, before_text, reply_text, reply_card_id, replied_at, error
)
SELECT
  rowid, id, card_id, board_id, host_id, host_label, pane_id, agent, pane_label, place_label, sent_at, status,
  create_reply_card, before_text, reply_text, reply_card_id, replied_at, error
FROM card_send;

DROP TABLE card_send;
ALTER TABLE card_send_new RENAME TO card_send;

CREATE INDEX card_send_card ON card_send (card_id, sent_at);
CREATE INDEX card_send_status ON card_send (status);
