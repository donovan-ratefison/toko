-- Shift planner (change shift-planner): schedule mode gains 'planned', with a planned window and a hold flag,
-- plus the dependency edges of a board.
ALTER TABLE card_send ADD COLUMN planned_start TEXT;
ALTER TABLE card_send ADD COLUMN planned_end TEXT;
ALTER TABLE card_send ADD COLUMN held INTEGER NOT NULL DEFAULT 0;

-- SQLite can't change the CHECK constraint of schedule_mode: card_send is built again with the new values.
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
  schedule_mode TEXT CHECK (schedule_mode IN ('time', 'idle', 'planned')),
  scheduled_text TEXT,
  queue_order REAL,
  forced_start INTEGER NOT NULL DEFAULT 0,
  launch TEXT,
  agent_session TEXT,
  template_names TEXT NOT NULL DEFAULT '[]',
  ended_at TEXT,
  reply_from_file INTEGER NOT NULL DEFAULT 0,
  clear_first INTEGER NOT NULL DEFAULT 0,
  delivered INTEGER NOT NULL DEFAULT 1,
  notify_ntfy TEXT NOT NULL DEFAULT 'inherit',
  planned_start TEXT,
  planned_end TEXT,
  held INTEGER NOT NULL DEFAULT 0
);

INSERT INTO card_send_new (
  rowid, id, card_id, board_id, host_id, host_label, pane_id, agent, pane_label, place_label, sent_at, status,
  create_reply_card, before_text, reply_text, reply_card_id, replied_at, error, scheduled_at, schedule_mode,
  scheduled_text, queue_order, forced_start, launch, agent_session, template_names, ended_at, reply_from_file,
  clear_first, delivered, notify_ntfy,
  planned_start, planned_end, held
)
SELECT
  rowid, id, card_id, board_id, host_id, host_label, pane_id, agent, pane_label, place_label, sent_at, status,
  create_reply_card, before_text, reply_text, reply_card_id, replied_at, error, scheduled_at, schedule_mode,
  scheduled_text, queue_order, forced_start, launch, agent_session, template_names, ended_at, reply_from_file,
  clear_first, delivered, notify_ntfy,
  planned_start, planned_end, held
FROM card_send;

DROP TABLE card_send;
ALTER TABLE card_send_new RENAME TO card_send;

CREATE INDEX card_send_card ON card_send (card_id, sent_at);
CREATE INDEX card_send_status ON card_send (status);
CREATE INDEX card_send_pane ON card_send (host_id, pane_id, sent_at);

CREATE TABLE card_send_dependency (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  send_id TEXT NOT NULL,
  depends_on_send_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hard','soft'))
);
