-- Bot parameters, board system prompt, provider settings (change bots-openrouter).
ALTER TABLE robot ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE robot ADD COLUMN bot_group TEXT;
ALTER TABLE board ADD COLUMN system_prompt TEXT;

-- Provider configuration, keys prefixed by the provider ("openrouter.api_key").
-- Local to this machine: the rows do not travel in exports.
CREATE TABLE app_setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
