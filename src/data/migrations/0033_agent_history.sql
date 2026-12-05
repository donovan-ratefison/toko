-- Agent history and finish notifications (change herdr-round-5, H37, H38).
ALTER TABLE card_send ADD COLUMN template_names TEXT NOT NULL DEFAULT '[]';
ALTER TABLE card_send ADD COLUMN ended_at TEXT;
CREATE INDEX card_send_pane ON card_send (host_id, pane_id, sent_at);

-- A notification of kind "agent": the send, the agent label, the status and the error.
ALTER TABLE notification ADD COLUMN send_id TEXT;
ALTER TABLE notification ADD COLUMN agent_label TEXT;
ALTER TABLE notification ADD COLUMN send_status TEXT;
ALTER TABLE notification ADD COLUMN error TEXT;
