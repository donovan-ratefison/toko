-- Tag styles and favorite tags (change tag-styles).
-- style: JSON of TagStyle, NULL when the tag does not change the look of its cards.
-- position: order of the Tags settings list; the lower position wins a style slot.
ALTER TABLE tag ADD COLUMN style TEXT;
ALTER TABLE tag ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tag ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

-- Existing tags: position by name, as the lists showed them before.
UPDATE tag SET position = (
  SELECT COUNT(*) FROM tag AS other
  WHERE other.name COLLATE NOCASE < tag.name COLLATE NOCASE
     OR (other.name COLLATE NOCASE = tag.name COLLATE NOCASE AND other.id < tag.id)
);

-- Agent and robot replies show as a bubble on the left (a received message).
UPDATE tag SET style = '{"silhouette":"bubble-left","outline":null,"halo":false,"mark":null,"icon":"check","surface":null,"presence":null}'
WHERE name IN ('agent-reply', 'bot-answer');
