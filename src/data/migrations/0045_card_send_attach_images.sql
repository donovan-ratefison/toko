-- A scheduled send keeps the Attach images choice of the send dialog for its launch. Older sends attach the images.
ALTER TABLE card_send ADD COLUMN attach_images INTEGER NOT NULL DEFAULT 1;
