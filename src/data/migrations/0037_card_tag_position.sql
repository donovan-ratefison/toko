-- Order of the tags on a card (change tag-styles). The user sets it by drag and drop in the card editor.
-- The FTS triggers of card_tag fire on INSERT and DELETE only: a new position does not touch card_fts.
ALTER TABLE card_tag ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

-- Existing links: position by tag name, as the cards showed them before.
UPDATE card_tag SET position = (
  SELECT COUNT(*) FROM card_tag AS other
  JOIN tag AS other_tag ON other_tag.id = other.tag_id
  JOIN tag AS this_tag ON this_tag.id = card_tag.tag_id
  WHERE other.card_id = card_tag.card_id
    AND (other_tag.name COLLATE NOCASE < this_tag.name COLLATE NOCASE
      OR (other_tag.name COLLATE NOCASE = this_tag.name COLLATE NOCASE AND other.tag_id < card_tag.tag_id))
);
