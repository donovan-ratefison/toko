// Card mods on the board (change view-mods, phase 4): which cards show a mod frame in place of their text preview.
import type { AppState } from "@/app/state";
import { isCardShownOnBoard } from "@/app/selectors";
import type { ModInfo } from "@/domain/mods";

// ponytail: each frame is a full page; more than 12 on a board slows the canvas. The other cards show their text.
export const CARD_FRAME_LIMIT = 12;

type CardModsState = Pick<AppState, "placements" | "cards" | "settings" | "board" | "cardTags" | "tags" | "modsOn" | "modsHidden">;

const NONE = new Map<string, ModInfo>();
let last: { inputs: unknown[]; result: Map<string, ModInfo> } | null = null;

/** The card mod of each card that shows a frame: a card mod that is on, whose cardTag is a tag of the card. The
 * first CARD_FRAME_LIMIT shown cards in placement order. Same Map while the inputs do not change (one pass for all
 * the card nodes). */
export function cardModsOf(state: CardModsState): Map<string, ModInfo> {
  const inputs = [state.placements, state.cards, state.settings, state.board, state.cardTags, state.tags, state.modsOn, state.modsHidden];
  if (last !== null && inputs.every((value, index) => value === last?.inputs[index])) return last.result;
  const result = state.modsHidden ? NONE : build(state);
  last = { inputs, result };
  return result;
}

function build(state: CardModsState): Map<string, ModInfo> {
  const byTag = new Map(state.modsOn.filter((mod) => mod.kind === "card" && mod.cardTag !== null).map((mod) => [mod.cardTag as string, mod]));
  if (byTag.size === 0) return NONE;
  const tagNames = new Map(state.tags.map((tag) => [tag.id, tag.name.toLowerCase()]));
  const result = new Map<string, ModInfo>();
  for (const placement of state.placements) {
    if (result.size === CARD_FRAME_LIMIT) break;
    if (result.has(placement.cardId) || !isCardShownOnBoard(state, placement.cardId)) continue;
    for (const tagId of state.cardTags[placement.cardId] ?? []) {
      const mod = byTag.get(tagNames.get(tagId) ?? "");
      if (mod === undefined) continue;
      result.set(placement.cardId, mod);
      break;
    }
  }
  return result;
}
