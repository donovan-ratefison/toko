-- Sends of cards to Herdr panes (change herdr-integration). No foreign key on card_id, like ai_run:
-- the log survives a card delete and an undo brings the card back with its sends.
CREATE TABLE card_send (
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
  status TEXT NOT NULL CHECK (status IN ('waiting', 'replied', 'stopped', 'failed', 'ran')),
  create_reply_card INTEGER NOT NULL DEFAULT 1,
  before_text TEXT NOT NULL DEFAULT '',
  reply_text TEXT,
  reply_card_id TEXT,
  replied_at TEXT,
  error TEXT
);

CREATE INDEX card_send_card ON card_send (card_id, sent_at);
CREATE INDEX card_send_status ON card_send (status);
