-- Clear context first (change herdr-agent-actions, H49): Toko clears the context of the agent just before the send.
ALTER TABLE card_send ADD COLUMN clear_first INTEGER NOT NULL DEFAULT 0;
