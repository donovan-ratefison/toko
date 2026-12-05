-- Change toko-el-parity lot I: the run options of a send to a direct agent (a JSON array of arguments), and the
-- statistics of its run (JSON, null until the run ends). Older sends: no run options, no statistics.
ALTER TABLE card_send ADD COLUMN direct_args TEXT NOT NULL DEFAULT '[]';
ALTER TABLE card_send ADD COLUMN stats TEXT;
