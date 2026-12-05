-- Agent queue, forced start and agent session (change herdr-round-4, H29, H30, H36).
-- The scheduled sends keep their insertion order as their queue order.
ALTER TABLE card_send ADD COLUMN queue_order REAL;
ALTER TABLE card_send ADD COLUMN forced_start INTEGER NOT NULL DEFAULT 0;
ALTER TABLE card_send ADD COLUMN launch TEXT;
ALTER TABLE card_send ADD COLUMN agent_session TEXT;

UPDATE card_send SET queue_order = rowid WHERE status = 'scheduled';
