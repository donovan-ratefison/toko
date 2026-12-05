-- Recolors the built-in timeblock types (change day-blocks): the first palette had hues
-- too close together (indigo/violet, sky/teal). Runs once; a later user edit of these
-- types is never overwritten, because this migration does not run again.
UPDATE timeblock_type SET color = '#6366f1' WHERE id = 'tb-sleep';
UPDATE timeblock_type SET color = '#0ea5e9' WHERE id = 'tb-morning';
UPDATE timeblock_type SET color = '#ec4899' WHERE id = 'tb-commute';
UPDATE timeblock_type SET color = '#10b981' WHERE id = 'tb-work';
UPDATE timeblock_type SET color = '#f59e0b' WHERE id = 'tb-lunch';
UPDATE timeblock_type SET color = '#ef4444' WHERE id = 'tb-break';
UPDATE timeblock_type SET color = '#a855f7' WHERE id = 'tb-evening';
