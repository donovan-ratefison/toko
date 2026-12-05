-- Boards keep a fixed order that the user changes by drag and drop.
ALTER TABLE board ADD COLUMN sort_index INTEGER NOT NULL DEFAULT 0;

-- Existing boards keep the order they had: the Inbox first, then by creation.
UPDATE board SET sort_index = (
  SELECT COUNT(*) FROM board other
  WHERE other.is_inbox > board.is_inbox
     OR (other.is_inbox = board.is_inbox
         AND (other.created_at < board.created_at
              OR (other.created_at = board.created_at AND other.rowid < board.rowid)))
);
