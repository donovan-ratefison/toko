// Surface class of a card body: the card color, or the default card background (design 6.7).
import type { SurfaceColor } from "@/domain/types";
import { CARD_SURFACE_CLASS } from "@/features/common/surface-colors";

export function cardSurfaceClass(color: SurfaceColor | null): string {
  return color === null ? "bg-card" : CARD_SURFACE_CLASS[color];
}
