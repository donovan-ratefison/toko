import { useEffect } from "react";
import { imagesMatch } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { CardImage } from "@/domain/types";

const NO_IMAGES: CardImage[] = [];

/** Images of a loaded card, read from the repository only when a component shows them.
 * undefined while they load, [] when the card has no image. */
export function useCardImages(cardId: string): CardImage[] | undefined {
  const images = useAppStore((s) => s.cardImages[cardId]);
  const ids = useAppStore((s) => s.cardImageIds[cardId]);
  const loadCardImages = useAppStore((s) => s.loadCardImages);
  const empty = ids === undefined || ids.length === 0;
  const ready = imagesMatch(images, ids);

  useEffect(() => {
    if (!empty && !ready) void loadCardImages(cardId);
  }, [cardId, ids, empty, ready, loadCardImages]);

  if (empty) return NO_IMAGES;
  return ready ? images : undefined;
}
