-- Agent and robot replies also show a robot badge (change tag-styles).
-- Only a tag that keeps the default style of 0035 changes: a style set by the user stays.
UPDATE tag SET style = '{"silhouette":"bubble-left","outline":null,"halo":false,"mark":"badge","icon":"bot","surface":null,"presence":null}'
WHERE name IN ('agent-reply', 'bot-answer')
  AND style = '{"silhouette":"bubble-left","outline":null,"halo":false,"mark":null,"icon":"check","surface":null,"presence":null}';
