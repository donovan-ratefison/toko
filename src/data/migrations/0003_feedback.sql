-- Revision tree: each revision knows the revision it was based on.
ALTER TABLE card_revision ADD COLUMN parent_id TEXT REFERENCES card_revision (id) ON DELETE SET NULL;

CREATE INDEX card_revision_parent_idx ON card_revision (parent_id);

-- Existing revisions form one chain per card, oldest first.
UPDATE card_revision
SET parent_id = (
  SELECT prev.id
  FROM card_revision prev
  WHERE prev.card_id = card_revision.card_id
    AND (prev.created_at < card_revision.created_at
      OR (prev.created_at = card_revision.created_at AND prev.rowid < card_revision.rowid))
  ORDER BY prev.created_at DESC, prev.rowid DESC
  LIMIT 1
);
