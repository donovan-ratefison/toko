-- A scheduled send keeps the Context choice, the None choice of the templates and the send that it follows of the
-- send dialog for its launch. Older sends: no context, the remembered templates of the agent when they have no
-- template names, and no rebound note.
ALTER TABLE card_send ADD COLUMN send_context TEXT NOT NULL DEFAULT 'none';
ALTER TABLE card_send ADD COLUMN templates_chosen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE card_send ADD COLUMN thread_send_id TEXT;
