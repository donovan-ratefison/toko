-- Board groups of the sidebar, one level above the boards (UI feedback 6).
-- Idempotent on purpose: the frontend creates the same tables at first use when this
-- migration has not run yet (an app binary that predates the migration).
CREATE TABLE IF NOT EXISTS board_group (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_index INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- Membership: one group at most per board. A cascade removes the memberships of a
-- deleted board or group (when foreign keys are on; queries ignore stale rows anyway).
CREATE TABLE IF NOT EXISTS board_group_member (
  board_id TEXT PRIMARY KEY REFERENCES board (id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES board_group (id) ON DELETE CASCADE
);
