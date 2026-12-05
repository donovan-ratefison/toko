-- Robots: recipe cards with a face, docked on boards (change robot-dock).
CREATE TABLE robot (
  card_id TEXT PRIMARY KEY REFERENCES card (id) ON DELETE CASCADE,
  face TEXT NOT NULL,
  input_policy TEXT NOT NULL,
  model TEXT NOT NULL,
  mock_transform TEXT,
  created_at TEXT NOT NULL
);

-- One robot at most once per board dock.
CREATE TABLE dock_item (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES board (id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  sort_index INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (board_id, card_id)
);

-- Run log of the robot runs. No foreign key on card_id: the history survives a robot deletion.
CREATE TABLE ai_run (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  input_card_ids TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_usd REAL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
