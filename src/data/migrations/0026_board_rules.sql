-- Per-board cleanup and move rules (change board-rules). One JSON document per board.
ALTER TABLE board ADD COLUMN rules TEXT;
