-- Star rating of a card, 1 to 5. NULL: not rated (UI feedback 9).
ALTER TABLE card ADD COLUMN rating INTEGER;
