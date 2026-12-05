-- Images attached to a card (paste in the editor or on the canvas), stored as data URLs.
CREATE TABLE card_image (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES card (id) ON DELETE CASCADE,
  data_url TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX card_image_card_idx ON card_image (card_id);
