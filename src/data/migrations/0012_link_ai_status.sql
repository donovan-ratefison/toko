-- AI answer links stay dashed, green on success and red on error (change bots-openrouter, round 10).
ALTER TABLE board_link ADD COLUMN ai_status TEXT;
