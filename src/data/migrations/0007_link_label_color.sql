-- A link can carry a label, shown in its middle, and a color. Empty label: none. NULL color: the color of the style.
ALTER TABLE board_link ADD COLUMN label TEXT NOT NULL DEFAULT '';
ALTER TABLE board_link ADD COLUMN color TEXT;
