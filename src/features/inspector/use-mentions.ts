import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { CardMention } from "@/domain/types";

/**
 * Loads the cards that mention the card (body or comments), only while enabled (Mentions tab open).
 * Reloads on dataEpoch (any data change). Keeps the previous result of the same card while a reload
 * is in flight. The result of an outdated call is ignored.
 * Returns null while disabled or before the first result of the card (count not known).
 */
export function useMentions(cardId: string, includeArchived: boolean, enabled: boolean): CardMention[] | null {
  const listMentions = useAppStore((s) => s.listMentions);
  const dataEpoch = useAppStore((s) => s.dataEpoch);
  const [loaded, setLoaded] = useState<{ cardId: string; mentions: CardMention[] } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void listMentions(cardId, includeArchived).then((mentions) => {
      if (!cancelled) setLoaded({ cardId, mentions });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, cardId, includeArchived, dataEpoch, listMentions]);

  // The list of another card is never shown for this card.
  return enabled && loaded?.cardId === cardId ? loaded.mentions : null;
}
