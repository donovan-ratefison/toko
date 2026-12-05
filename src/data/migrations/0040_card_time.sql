-- Time spent on a card (change card-time). edit: a writing session. timer: the manual timer (ended_at NULL while it runs).
-- adjust: a signed correction in seconds (can be negative), started_at = ended_at = the time of the correction.
CREATE TABLE card_time (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('edit', 'timer', 'adjust')),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  seconds INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX card_time_card_idx ON card_time (card_id, started_at);
CREATE INDEX card_time_started_idx ON card_time (started_at);
