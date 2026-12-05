// Card node: title only when zoomed out, the full card from 40 % up (design 8.4).
import { memo, useMemo } from "react";
import { PanelBottom, PanelTop, Reply } from "lucide-react";
import { Handle, Position, useStore, type NodeProps } from "@xyflow/react";
import { previewText } from "@/domain/card";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/features/common/StatusDot";
import { RobotFace } from "@/features/dock/RobotFace";
import { CardSendStrip } from "@/features/herdr/CardSendStrip";
import { useCardAgentColor } from "@/features/herdr/agent-color";
import { statsLabel } from "@/herdr/direct-stream";
import { isAgentReply } from "@/herdr/queue";
import { cardSurfaceClass } from "./card-surface";
import { HoverActions } from "./card-hover-actions";
import { CardExpandedBody, CardImageGrid } from "./card-expanded";
import { CardFooter } from "./card-meta";
import { CardStyleBadge, CardStyleLayers, cardStyleClass, cardStyleVars, hasCardStyle, useCardStyle } from "./card-style";
import { CardThumb } from "./card-thumb";
import { CardNodeFar } from "./CardNodeFar";
import { useLegendMark } from "./BoardLegend";
import { useCardReminderState } from "./card-reminder";
import { zoomLevel } from "./zoom-level";
import { replySendOf } from "./stack-data";
import { cardModsOf } from "@/features/mods/card-mods";
import { CardModFrame } from "@/features/mods/ModLayers";
import type { ModInfo } from "@/domain/mods";
import type { CardFlowNode, CardNodeData } from "./use-flow-nodes";
import { PROMPT_FOOTER_TAG, PROMPT_HEADER_TAG, type SurfaceColor } from "@/domain/types";

/** Fine diagonal stripes on theme tokens: low contrast on the light and the dark theme. */
const TEMPLATE_STRIPES = {
  backgroundImage: "repeating-linear-gradient(135deg, color-mix(in srgb, var(--foreground) 7%, transparent) 0 1px, transparent 1px 6px)",
};

/** Band of a prompt template card (H35, mockup S6 variant A): at the top for a header, at the bottom for a
 * footer, where the text goes in the prompt. Inside the card padding, so the card keeps its size rules. */
function TemplateBand({ kind }: { kind: "header" | "footer" }) {
  const header = kind === "header";
  const Icon = header ? PanelTop : PanelBottom;
  return (
    <p
      data-testid="card-template-band"
      data-kind={kind}
      style={TEMPLATE_STRIPES}
      className={cn(
        "-mx-3 flex items-center gap-1.5 whitespace-nowrap bg-muted/60 px-3 py-1 text-[10.5px] font-medium leading-4 text-muted-foreground",
        header ? "-mt-3 mb-2.5 rounded-t-[7px] border-b border-border" : "-mb-3 mt-2.5 rounded-b-[7px] border-t border-border",
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      {header ? "Header template" : "Footer template"}
    </p>
  );
}

const DIM_STYLE = { opacity: 0.2, filter: "grayscale(0.9)" };

function OrderBadge({ order }: { order: number }) {
  return (
    <span
      data-testid="card-order"
      className="absolute -left-2 -top-2 z-10 flex size-5 items-center justify-center rounded-full border border-border bg-background text-[10px] font-medium"
    >
      {order}
    </span>
  );
}

/** Preview and tags of the medium card body. Memoized: a legend hover changes only the root of the node. */
const CardNodeMedium = memo(function CardNodeMedium({
  data,
  selected,
  due,
  surface,
  cardMod,
}: {
  data: CardNodeData;
  selected: boolean;
  due: boolean;
  surface: SurfaceColor | null;
  /** A card mod draws the body in place of the text preview (change view-mods). */
  cardMod: ModInfo | null;
}) {
  const { card, tags, commentCount, boardCount, order, imageCount, robotBadge, runPending, expanded, width } = data;
  const bodyMd = card.titleIsAuto ? card.bodyMd.replace(/^\s*.*(\n|$)/, "") : card.bodyMd;
  const preview = previewText(bodyMd);
  // Expanded, the body prose shows the first line in full: the auto title (80 characters,
  // truncated) would repeat it and cut the text. Kept when collapsed and for a manual title;
  // an empty body keeps "Untitled".
  const showTitle = !expanded || !card.titleIsAuto || card.bodyMd.trim() === "";
  const isHeader = tags.some((tag) => tag.name === PROMPT_HEADER_TAG.name);
  const isFooter = tags.some((tag) => tag.name === PROMPT_FOOTER_TAG.name);
  const isReply = isAgentReply(tags);
  const style = useCardStyle(tags);
  const styled = hasCardStyle(style);
  return (
    <div
      style={expanded || styled ? { ...cardStyleVars(style, surface), ...(expanded ? { width } : null) } : undefined}
      className={cn(
        !expanded && "w-60",
        "rounded-lg border border-border p-3 shadow-sm",
        cardSurfaceClass(surface),
        runPending && "card-run-stripes",
        due && "card-due-ring",
        expanded && "shadow-md",
        selected && "ring-2 ring-ring ring-offset-2 ring-offset-canvas",
        cardStyleClass(style, "near"),
      )}
    >
      {styled && <CardStyleLayers resolved={style} zoom="near" tags={tags} />}
      {isHeader && <TemplateBand kind="header" />}
      <div className="flex items-center gap-2 pr-14">
        <StatusDot status={card.status} />
        {showTitle && isReply && <Reply aria-hidden data-testid="card-reply-icon" className="size-3.5 shrink-0 text-muted-foreground" />}
        {showTitle && (
          <p
            className={cn(
              "card-title truncate text-[13px] font-medium",
              card.title === "" && "text-muted-foreground",
            )}
          >
            {card.title === "" ? "Untitled" : card.title}
          </p>
        )}
        {robotBadge !== null && (
          <span
            data-testid="card-robot-badge"
            title={`By ${robotBadge.title}`}
            aria-label={`By ${robotBadge.title}`}
            className="ml-auto flex shrink-0 items-center text-sm leading-none"
          >
            <RobotFace face={robotBadge.face} size="sm" />
          </span>
        )}
      </div>
      <HoverActions card={card} expanded={expanded} />
      {expanded ? (
        imageCount > 0 && <CardImageGrid cardId={card.id} imageCount={imageCount} />
      ) : (
        imageCount > 0 && <CardThumb cardId={card.id} />
      )}
      {expanded ? (
        <CardExpandedBody card={card} commentCount={commentCount} />
      ) : cardMod !== null ? (
        <CardModFrame mod={cardMod} cardId={card.id} selected={selected} />
      ) : (
        preview !== "" && (
          <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
            {preview}
          </p>
        )
      )}
      <CardFooter
        tags={tags}
        boardCount={boardCount}
        commentCount={commentCount}
        badge={<CardStyleBadge resolved={style} />}
      />
      <CardSendStrip cardId={card.id} />
      <ReplyStats cardId={card.id} />
      {isFooter && <TemplateBand kind="footer" />}
      {order !== null && <OrderBadge order={order} />}
    </div>
  );
});

/** Lot H: the statistics of the run of a direct agent that made this reply card, for example
 * "opus · 38 s · 12k tokens · $0.04". */
function ReplyStats({ cardId }: { cardId: string }) {
  const label = useAppStore((state) => statsLabel(replySendOf(state, cardId)?.stats ?? null));
  if (label === "") return null;
  return (
    <p data-testid="card-reply-stats" className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
      {label}
    </p>
  );
}

/** Drag from this dot to another card to link the two cards. Shows on hover. */
function LinkHandle() {
  return (
    <Handle
      type="source"
      position={Position.Right}
      data-testid="card-link-handle"
      title="Drag to another card to link them"
      className="size-3! border-2! border-background! bg-muted-foreground! opacity-0 group-hover:opacity-100"
    />
  );
}

function CardNodeComponent({ data, selected }: NodeProps<CardFlowNode>) {
  const level = useStore((state) => zoomLevel(state.transform[2]));
  // The store card wins over the node data: React Flow can lag one render behind an
  // external update (mark sent on copy), and the status dot must follow at once.
  const storeCard = useAppStore((state) => state.cards[data.card.id]);
  const card = storeCard ?? data.card;
  const reminder = useCardReminderState(card.id, card.remindAt);
  // The card color wins. Without one, a card linked to a Herdr agent takes the color of the agent.
  const agentColor = useCardAgentColor(card.id);
  const surface = card.color ?? agentColor;
  const due = reminder === "due";
  const root = cn("group relative", card.status === "archived" && "opacity-60");
  // The board legend shows the cards of a tag with the same look, but without a transition:
  // it follows the pointer (change tag-styles R7). The board highlight wins.
  const legend = useLegendMark(data.tags);
  const highlight = data.highlight ?? legend;
  // The dim is a style, not a class: the transition also runs when the lens lifts
  // (change board-highlight). Heavy dim and grayscale: the contrast makes the matches pop.
  const dimStyle =
    data.highlight !== null
      ? { transition: "opacity 300ms ease, filter 300ms ease", ...(data.highlight === "dim" ? DIM_STYLE : {}) }
      : legend === "dim"
        ? DIM_STYLE
        : undefined;
  // Both variants render from the store card: React Flow can lag one render behind an
  // external update (mark sent on copy), and the dot and body must follow at once.
  // Same object while data and card do not change: the memoized variants do not render again.
  const nodeData = useMemo(() => ({ ...data, card }), [data, card]);
  const cardMod = useAppStore((state) => cardModsOf(state).get(card.id) ?? null);
  return (
    <div
      data-testid="card-node"
      data-card-id={card.id}
      data-zoom-level={level}
      data-reminder={reminder ?? undefined}
      data-highlight={highlight ?? undefined}
      data-surface={surface ?? undefined}
      title={due ? "Reminder due" : undefined}
      className={root}
      style={dimStyle}
    >
      {highlight === "match" && (
        <span aria-hidden className="card-highlight-ring" data-color={data.highlightColor ?? undefined} />
      )}
      {level === "far" && <CardNodeFar data={nodeData} selected={selected} due={due} surface={surface} />}
      {level === "medium" && <CardNodeMedium data={nodeData} selected={selected} due={due} surface={surface} cardMod={cardMod} />}
      <LinkHandle />
    </div>
  );
}

export const CardNode = memo(CardNodeComponent);
