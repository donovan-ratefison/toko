-- Rebound from a failed send (H56): Herdr accepted the prompt, so the agent got the text. Older sends count as delivered.
ALTER TABLE card_send ADD COLUMN delivered INTEGER NOT NULL DEFAULT 1;
