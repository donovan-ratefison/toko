CREATE TABLE saved_highlight (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT,
  facets TEXT NOT NULL,
  sort_index INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
