// Sample card with one tag style (change tag-styles): the Settings > Tags editor, its list and the board legend.
// Same classes and layers as a canvas card (card-style.tsx), so the preview shows the real look.
import { useMemo, type CSSProperties } from "react";
import type { Tag, TagColor, TagStyle } from "@/domain/types";
import { cn } from "@/lib/utils";
import { CardFooter } from "@/features/canvas/card-meta";
import {
  CardStyleBadge,
  CardStyleLayers,
  cardStyleClass,
  cardStyleVars,
  hasCardStyle,
  useCardStyle,
  type CardStyleZoom,
} from "@/features/canvas/card-style";
import { StatusDot } from "./StatusDot";

/** The mini card is drawn at 120 x 84 px, then scaled to about 44 x 30 px. */
const MINI_SCALE = 0.36;

const bar = "block rounded-[3px] bg-foreground/15";

export function TagStylePreview({
  name,
  color,
  style,
  zoom,
  size,
}: {
  name: string;
  color: TagColor;
  style: TagStyle | null;
  zoom: CardStyleZoom;
  /** card: a real size card with text. mini: a small card without text, for lists. */
  size: "card" | "mini";
}) {
  const tags = useMemo<Tag[]>(
    () => [{ id: "tag-style-preview", name, color, style, createdAt: "", favorite: false, position: 0 }],
    [name, color, style],
  );
  const resolved = useCardStyle(tags);
  const styled = hasCardStyle(resolved);
  const mini = size === "mini";
  const layers = styled && <CardStyleLayers resolved={resolved} zoom={zoom} tags={tags} />;
  const badge = <CardStyleBadge resolved={resolved} />;
  // Mini: only spans, so a list row can hold it in a button or a paragraph.
  const Box = mini ? "span" : "div";

  const sample =
    zoom === "far" ? (
      <Box
        data-testid="tag-style-preview"
        style={styled ? ({ ...cardStyleVars(resolved), "--fx-status": "var(--color-emerald-500)" } as CSSProperties) : undefined}
        className={cn(
          "flex h-7 items-center rounded-md border border-border border-l-emerald-500 bg-card px-2 text-xs font-medium",
          mini ? "w-[120px]" : "w-60",
          cardStyleClass(resolved, "far"),
        )}
      >
        {layers}
        {resolved.outline?.value === "rail" && <StatusDot status="ready" className="mr-1.5" />}
        {mini ? <span className={cn(bar, "h-2.5 w-16")} /> : <p className="card-title truncate">Card title</p>}
        {badge}
      </Box>
    ) : (
      <Box
        data-testid="tag-style-preview"
        style={cardStyleVars(resolved)}
        className={cn(
          "block rounded-lg border border-border bg-card p-3 text-left shadow-sm",
          mini ? "h-[84px] w-[120px]" : "w-60",
          cardStyleClass(resolved, "near"),
        )}
      >
        {layers}
        {mini ? (
          <>
            <span className={cn(bar, "h-2.5 w-16")} />
            <span className={cn(bar, "mt-1.5 h-[5px] bg-foreground/10")} />
            <span className={cn(bar, "mt-1.5 h-[5px] w-[70%] bg-foreground/10")} />
            <span className="card-foot mt-2 flex items-end gap-2">
              <span className="block h-2.5 w-[34px] rounded-[3px] bg-muted" />
              {badge}
            </span>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <StatusDot status="ready" />
              <p className="card-title truncate text-[13px] font-medium">Card title</p>
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              This sample card shows how the cards with this tag look on the canvas.
            </p>
            <CardFooter tags={tags} boardCount={1} commentCount={0} badge={badge} />
          </>
        )}
      </Box>
    );

  if (!mini) return sample;
  return (
    <span aria-hidden className="relative block shrink-0" style={{ width: 120 * MINI_SCALE, height: 84 * MINI_SCALE }}>
      <span className="absolute left-0 top-0 block origin-top-left" style={{ transform: `scale(${MINI_SCALE})` }}>
        {sample}
      </span>
    </span>
  );
}
