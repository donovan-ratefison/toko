-- Reply in a file (change herdr-robots, H42): the reply came from reply.md (Markdown), not from the screen.
ALTER TABLE card_send ADD COLUMN reply_from_file INTEGER NOT NULL DEFAULT 0;
