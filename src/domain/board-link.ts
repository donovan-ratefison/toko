import { newId, nowIso } from "@/domain/ids";
import type { BoardLink, LinkStyle } from "@/domain/types";

/** A new link: empty label, no color, created now. */
export function newBoardLink(input: {
  boardId: string;
  fromCardId: string;
  toCardId: string;
  style: LinkStyle;
  /** Default null. Set on the robot answer links (round 10). */
  aiStatus?: BoardLink["aiStatus"];
}): BoardLink {
  return {
    id: newId(),
    boardId: input.boardId,
    fromCardId: input.fromCardId,
    toCardId: input.toCardId,
    style: input.style,
    label: "",
    color: null,
    aiStatus: input.aiStatus ?? null,
    createdAt: nowIso(),
  };
}
