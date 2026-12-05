-- Notify per send (H58): the phone push of the finish. 'inherit': the global channels decide.
ALTER TABLE card_send ADD COLUMN notify_ntfy TEXT NOT NULL DEFAULT 'inherit';
