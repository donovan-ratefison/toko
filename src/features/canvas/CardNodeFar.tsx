// Card at far zoom: title only, colored by status (design 8.5, feedback-1 6.7).
import { memo, type CSSProperties } from "react";
import { Reply } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CardStatus, SurfaceColor } from "@/domain/types";
import { isAgentReply } from "@/herdr/queue";
import { StatusDot } from "@/features/common/StatusDot";
import { cardSurfaceClass } from "./card-surface";
import { CardStyleBadge, CardStyleLayers, cardStyleClass, cardStyleVars, hasCardStyle, useCardStyle } from "./card-style";
import type { CardNodeData } from "./use-flow-nodes";

const FAR_BORDER: Record<CardStatus, string> = {
  draft: "border-l-zinc-400",
  ready: "border-l-emerald-500",
  sent: "border-l-sky-500",
  archived: "border-l-zinc-300",
};

/** The FAR_BORDER colors, for the tag style parts that draw the left edge (cut frame, tab). */
const FAR_STATUS_COLOR: Record<CardStatus, string> = {
  draft: "var(--color-zinc-400)",
  ready: "var(--color-emerald-500)",
  sent: "var(--color-sky-500)",
  archived: "var(--color-zinc-300)",
};

/** surface: the card color, else the color of its Herdr agent. */
function CardNodeFarComponent({
  data,
  selected,
  due,
  surface,
}: {
  data: CardNodeData;
  selected: boolean;
  due: boolean;
  surface: SurfaceColor | null;
}) {
  const card = data.card;
  const style = useCardStyle(data.tags);
  const styled = hasCardStyle(style);
  return (
    <div
      style={styled ? ({ ...cardStyleVars(style, surface), "--fx-status": FAR_STATUS_COLOR[card.status] } as CSSProperties) : undefined}
      className={cn(
        "flex h-7 w-60 items-center rounded-md border border-border px-2 text-xs font-medium",
        cardSurfaceClass(surface),
        FAR_BORDER[card.status],
        data.runPending && "card-run-stripes",
        due && "card-due-ring",
        selected && "ring-2 ring-ring ring-offset-2 ring-offset-canvas",
        cardStyleClass(style, "far"),
      )}
    >
      {styled && <CardStyleLayers resolved={style} zoom="far" tags={data.tags} />}
      {/* R4: a rail takes the left border, the status shows as a dot. */}
      {style.outline?.value === "rail" && <StatusDot status={card.status} className="mr-1.5" />}
      {isAgentReply(data.tags) && <Reply aria-hidden data-testid="card-reply-icon" className="mr-1 size-3 shrink-0 text-muted-foreground" />}
      <p className={cn("card-title truncate", card.title === "" && "text-muted-foreground")}>
        {card.title === "" ? "Untitled" : card.title}
      </p>
      <CardStyleBadge resolved={style} />
    </div>
  );
}

export const CardNodeFar = memo(CardNodeFarComponent);
