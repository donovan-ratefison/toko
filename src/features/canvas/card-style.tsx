// Tag styles on a card (change tag-styles, mockup docs/mockups/tag-styles.html): root classes, color
// variables and decoration layers. The CSS is in src/styles.css, section "Tag styles".
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type RefObject } from "react";
import { resolveCardStyle, type ResolvedCardStyle } from "@/domain/tag-style";
import type { SurfaceColor, Tag, TagColor, TagSilhouette } from "@/domain/types";
import { TagIconGlyph } from "@/features/common/tag-icons";
import { cn } from "@/lib/utils";

/** near: medium and expanded cards (40 % and up). far: the title bar below 40 %. */
export type CardStyleZoom = "near" | "far";

/** The tag palette values (TAG_DOT_CLASS in tag-colors.ts): literal strings, so Tailwind keeps the variables. */
const TAG_COLOR_VALUE: Record<TagColor, string> = {
  orange: "var(--color-orange-500)",
  violet: "var(--color-violet-500)",
  amber: "var(--color-amber-500)",
  teal: "var(--color-teal-500)",
  blue: "var(--color-blue-500)",
  rose: "var(--color-rose-500)",
  emerald: "var(--color-emerald-500)",
  zinc: "var(--color-zinc-400)",
};

/** These silhouettes cut the card (folded corner, notches): an inner layer draws the frame, the cut is transparent. */
const CUT_SILHOUETTES: ReadonlySet<TagSilhouette> = new Set(["note", "ticket"]);

export function useCardStyle(tags: readonly Tag[]): ResolvedCardStyle {
  return useMemo(() => resolveCardStyle(tags), [tags]);
}

export function hasCardStyle(resolved: ResolvedCardStyle): boolean {
  return Object.values(resolved).some((slot) => slot !== null);
}

/** Classes of the card root. Empty for a card without a styled tag: the card renders as before. */
export function cardStyleClass(resolved: ResolvedCardStyle, zoom: CardStyleZoom): string {
  if (!hasCardStyle(resolved)) return "";
  const { silhouette, outline, halo, mark, surface, presence } = resolved;
  return cn(
    "fxc",
    zoom === "far" ? "fxc-far" : "fxc-near",
    silhouette && `sil-${silhouette.value}`,
    silhouette && CUT_SILHOUETTES.has(silhouette.value) && "fx-cut",
    outline && `ctr-${outline.value}`,
    halo && "ctr-halo",
    mark && `mark-${mark.value}`,
    surface && `surf-${surface.value}`,
    presence && `pres-${presence.value}`,
  );
}

/**
 * Color variables of the card root: one per slot, from the tag that fills the slot. surface: the card
 * color (or the agent color), so the parts drawn outside the root (tail, tab, cut frame) match it.
 */
export function cardStyleVars(resolved: ResolvedCardStyle, surface: SurfaceColor | null = null): CSSProperties | undefined {
  if (!hasCardStyle(resolved)) return undefined;
  const vars: Record<string, string> = {};
  const slots = { sil: resolved.silhouette, ctr: resolved.outline, halo: resolved.halo, mark: resolved.mark, surf: resolved.surface };
  for (const [name, slot] of Object.entries(slots)) {
    if (slot !== null) vars[`--c-${name}`] = TAG_COLOR_VALUE[slot.color];
  }
  if (surface !== null) vars["--fx-base"] = `var(--surface-${surface})`;
  return vars as CSSProperties;
}

/** Ticket at near zoom: the notches sit on the line above the footer. The footer moves with the content. */
function useNotchLine(layer: RefObject<HTMLSpanElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const element = layer.current;
    const root = element?.parentElement;
    if (!on || !element || !root) return;
    const place = () => {
      const foot = root.querySelector<HTMLElement>(":scope > .card-foot");
      element.style.setProperty("--notch-y", foot === null ? "50%" : `${root.clientTop + foot.offsetTop}px`);
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => observer.disconnect();
  }, [layer, on]);
}

/** Stamp gesture (R8): the stamp falls when a stamp tag comes to a mounted card. Never at the first render. */
function useStampGesture(stampTagId: string | null): RefObject<HTMLSpanElement | null> {
  const ref = useRef<HTMLSpanElement | null>(null);
  const previous = useRef(stampTagId);
  useEffect(() => {
    const before = previous.current;
    previous.current = stampTagId;
    if (before !== null || stampTagId === null) return;
    const element = ref.current;
    if (element === null || typeof element.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Only the stamp element moves (an animation in a card node blurs the canvas layer). The last
    // frame has no opacity: the animation ends on the ink opacity of the CSS.
    element.animate([{ scale: "1.4", opacity: 0 }, { scale: "0.96", offset: 0.7 }, { scale: "1" }], {
      duration: 220,
      easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)",
    });
  }, [stampTagId]);
  return ref;
}

/**
 * Decorations of a styled card, first children of the card root (cardStyleClass): frame and texture,
 * halo, silhouette part (fold, tail, flap, tab), mark. Far zoom: no texture, no watermark, the stamp is
 * a round seal with the icon only. tags: the tags of the card, for the tab label.
 */
export function CardStyleLayers({
  resolved,
  zoom,
  tags,
}: {
  resolved: ResolvedCardStyle;
  zoom: CardStyleZoom;
  tags: readonly Tag[];
}) {
  const { silhouette, halo, mark, surface } = resolved;
  const near = zoom === "near";
  const cut = silhouette !== null && CUT_SILHOUETTES.has(silhouette.value);
  const texture = near && surface !== null && surface.value !== "tint";
  const frame = useRef<HTMLSpanElement | null>(null);
  useNotchLine(frame, near && silhouette?.value === "ticket");
  const stamp = useStampGesture(mark?.value === "stamp" ? mark.tagId : null);
  const silPart = silhouette !== null && silhouette.value !== "ticket";
  const tabLabel = silhouette?.value === "tab" ? (tags.find((tag) => tag.id === silhouette.tagId)?.name ?? "") : null;
  const shown = mark !== null && mark.value !== "badge" && (near || mark.value !== "watermark") ? mark : null;
  return (
    <>
      {(cut || texture) && <span ref={frame} aria-hidden data-fx="bg" className="fx fx-bg" />}
      {halo !== null && <span aria-hidden data-fx="halo" className="fx fx-halo" />}
      {silPart && (
        <span aria-hidden data-fx="sil" className="fx fx-sil">
          {tabLabel}
        </span>
      )}
      {shown !== null && (
        <span ref={shown.value === "stamp" ? stamp : undefined} aria-hidden data-fx="mark" className="fx fx-mark">
          <TagIconGlyph icon={shown.icon} />
          {shown.value === "stamp" && near && <span className="stamp-word">{shown.label}</span>}
        </span>
      )}
    </>
  );
}

/** Mark "badge": a small icon in the card footer (near) or at the end of the title bar (far). */
export function CardStyleBadge({ resolved }: { resolved: ResolvedCardStyle }) {
  const mark = resolved.mark;
  if (mark === null || mark.value !== "badge") return null;
  return (
    <span data-fx="badge" title={mark.label} className="fx-badge">
      <TagIconGlyph icon={mark.icon} />
    </span>
  );
}
