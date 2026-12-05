-- Library robots (change library-robots): the scope of the library export. Null since: every card.
ALTER TABLE robot ADD COLUMN library_since_days INTEGER;
ALTER TABLE robot ADD COLUMN library_include_archived INTEGER NOT NULL DEFAULT 0;
