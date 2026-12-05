-- Origin of each card (change herdr-round-2, P8): user, robot or herdr. The existing cards are filled
-- from reliable signals only. Every other card stays user.
--   herdr: the reply card of a send (card_send.reply_card_id).
--   robot: a card with an outgoing derived_by_recipe link (robot answers and The Cleaner report:
--          only the robot code writes this relation); a card with the tag bot-answer (library answers);
--          an AI merge result (an ai_run row logs the card itself and the card has outgoing merged_from links).
--   copies: a copy (copied_from link) takes the origin of its source, like a new copy does.
-- Not filled (no reliable signal): the cards created by a robot plan, the "Output of" cards of the terminal preview.
ALTER TABLE card ADD COLUMN origin TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'robot', 'herdr'));

UPDATE card SET origin = 'herdr'
WHERE id IN (SELECT reply_card_id FROM card_send WHERE reply_card_id IS NOT NULL);

UPDATE card SET origin = 'robot'
WHERE origin = 'user' AND (
  id IN (SELECT from_card_id FROM card_link WHERE relation = 'derived_by_recipe')
  OR id IN (SELECT ct.card_id FROM card_tag ct JOIN tag t ON t.id = ct.tag_id WHERE t.name = 'bot-answer' COLLATE NOCASE)
  OR (
    id IN (SELECT card_id FROM ai_run)
    AND id IN (SELECT from_card_id FROM card_link WHERE relation = 'merged_from')
    AND id NOT IN (SELECT card_id FROM robot)
  )
);

WITH RECURSIVE copy (id, origin) AS (
  SELECT id, origin FROM card WHERE origin <> 'user'
  UNION
  SELECT l.from_card_id, copy.origin FROM card_link l JOIN copy ON l.to_card_id = copy.id WHERE l.relation = 'copied_from'
)
UPDATE card SET origin = (SELECT copy.origin FROM copy WHERE copy.id = card.id LIMIT 1)
WHERE origin = 'user' AND id IN (SELECT id FROM copy);
