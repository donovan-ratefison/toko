-- Links drawn between two cards on one board: an arrow or a detective string.
CREATE TABLE board_link (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) ON DELETE CASCADE,
  from_card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  to_card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  style TEXT NOT NULL CHECK (style IN ('arrow', 'detective')),
  created_at TEXT NOT NULL
);

CREATE INDEX board_link_board_idx ON board_link (board_id);
