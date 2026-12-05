-- Notifications (change card-reminder): one row per due reminder, acknowledged by read_at.
CREATE TABLE notification (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  due_at TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (kind, card_id, due_at)
);
