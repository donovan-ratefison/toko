-- Reminder of a card: date-time when it needs a second look. NULL: no reminder (change card-reminder).
ALTER TABLE card ADD COLUMN remind_at TEXT;
