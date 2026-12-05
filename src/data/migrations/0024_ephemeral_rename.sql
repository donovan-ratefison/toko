-- The inbox board becomes the ephemeral daily board (change ephemeral-board).
UPDATE board SET name = 'TokoTany' WHERE is_inbox = 1;
