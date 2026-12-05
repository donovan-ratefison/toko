-- Stacks (change card-stacks): a group of cards linked by arrows, shown collapsed as one stacked card.
CREATE TABLE card_stack (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) ON DELETE CASCADE,
  show TEXT NOT NULL DEFAULT 'last' CHECK (show IN ('last', 'first', 'none')),
  collapsed INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX card_stack_board_idx ON card_stack (board_id);
CREATE TABLE card_stack_member (
  stack_id TEXT NOT NULL REFERENCES card_stack (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  PRIMARY KEY (stack_id, card_id)
);
CREATE INDEX card_stack_member_card_idx ON card_stack_member (card_id);
