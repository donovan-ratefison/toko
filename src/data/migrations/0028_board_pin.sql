-- Pinned boards stand at the top of the sidebar (change board-pin).
ALTER TABLE board ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
