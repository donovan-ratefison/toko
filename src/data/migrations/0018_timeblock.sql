-- Time blocks of the day view (change day-blocks). The types are the palette entries; the
-- day rows are one contiguous partition per day. A day without rows inherits the rows of
-- the latest earlier day, so the last arrangement carries over.
CREATE TABLE IF NOT EXISTS timeblock_type (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  color TEXT NOT NULL,
  sort_index INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS day_block (
  day TEXT NOT NULL,
  position INTEGER NOT NULL,
  type_id TEXT NOT NULL REFERENCES timeblock_type (id) ON DELETE CASCADE,
  start_minute INTEGER NOT NULL,
  end_minute INTEGER NOT NULL,
  PRIMARY KEY (day, position)
);
