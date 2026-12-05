-- Plan bots (change bot-plan): the answer is a board plan, applied in one undoable step.
ALTER TABLE robot ADD COLUMN output TEXT NOT NULL DEFAULT 'text';
ALTER TABLE robot ADD COLUMN auto_apply INTEGER NOT NULL DEFAULT 0;
