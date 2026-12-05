-- The inbox board is named Default (it was TokoTany). A user board already named Default gets a suffix, because the name is reserved.
UPDATE board SET name = name || ' 2' WHERE is_inbox = 0 AND lower(trim(name)) = 'default';
UPDATE board SET name = 'Default' WHERE is_inbox = 1 AND name = 'TokoTany';
