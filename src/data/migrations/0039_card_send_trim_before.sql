-- The pane text before a send (before_text, about 40 KB) serves only the reply extraction.
-- An ended send keeps one character: the started mark that the agent history reads (neverStarted).
-- The app trims the next ended sends the same way (saveSend). SQLite reuses the free pages; the file does not shrink.
UPDATE card_send SET before_text = char(10)
WHERE status IN ('replied', 'failed', 'stopped') AND before_text <> '';
