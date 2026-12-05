// Inspector: right side panel with title, editor, comments and history (design 9.2).
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { INSPECTOR_WIDTH } from "@/app/state";
import { timeLabel } from "@/domain/dates";
import type { Card, CardImage } from "@/domain/types";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { CardReminder } from "@/features/common/ReminderPicker";
import { StarRating } from "@/features/common/StarRating";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";
import { BotTab, type BotTabRobot } from "./BotTab";
import { CardTime } from "./CardTime";
import { CommentsTab } from "./CommentsTab";
import { EditorTab } from "./EditorTab";
import { HistoryTab } from "./HistoryTab";
import { InspectorHeader } from "./InspectorHeader";
import { MentionsTab } from "./MentionsTab";
import { SimilarTab } from "./SimilarTab";
import { TitleInput } from "./TitleInput";
import { useMentions } from "./use-mentions";
import { useSimilarCards } from "./use-similar-cards";
import { PlanAnswerBar } from "@/features/robot/PlanAnswerBar";

function TabHeader({
  commentCount,
  similarCount,
  mentionCount,
  withBot,
}: {
  commentCount: number;
  /** null: not loaded (the tab is not open), so no badge. */
  similarCount: number | null;
  mentionCount: number | null;
  withBot: boolean;
}) {
  return (
    <TabsList
      variant="line"
      // A narrow inspector scrolls the tab row itself (no visible bar): the last tabs stay reachable.
      className="w-full justify-start gap-3 overflow-x-auto overflow-y-hidden rounded-none border-b border-border px-4 [scrollbar-width:none]"
    >
      {/* For bots the Bot options come first, and the recipe body is labelled Prompt. */}
      {withBot && (
        <TabsTrigger value="bot" className="flex-none" data-testid="tab-bot">
          Bot
        </TabsTrigger>
      )}
      <TabsTrigger value="editor" className="flex-none" data-testid="tab-editor">
        {withBot ? "Prompt" : "Editor"}
      </TabsTrigger>
      <TabsTrigger value="comments" className="flex-none" data-testid="tab-comments">
        Comments
        <span className="rounded bg-muted px-1 py-0.5 text-[11px] tabular-nums">
          {commentCount}
        </span>
      </TabsTrigger>
      <TabsTrigger value="similar" className="flex-none" data-testid="tab-similar">
        Similar
        {similarCount !== null && (
          <span className="rounded bg-muted px-1 py-0.5 text-[11px] tabular-nums">
            {similarCount}
          </span>
        )}
      </TabsTrigger>
      <TabsTrigger value="mentions" className="flex-none" data-testid="tab-mentions">
        Mentions
        {mentionCount !== null && (
          <span className="rounded bg-muted px-1 py-0.5 text-[11px] tabular-nums">
            {mentionCount}
          </span>
        )}
      </TabsTrigger>
      <TabsTrigger value="history" className="flex-none" data-testid="tab-history">
        History
      </TabsTrigger>
    </TabsList>
  );
}

export function InspectorTabs({ card, commentCount, tagIds, images, bot }: { card: Card; commentCount: number; tagIds?: string[]; images?: CardImage[]; bot?: BotTabRobot }) {
  // Like the old uncontrolled Tabs, the tab stays the same when another card opens.
  const [tab, setTab] = useState(bot !== undefined ? "bot" : "editor");
  // Similar and Mentions load only while their tab is open: the library scan is slow.
  const similar = useSimilarCards(card, tab === "similar");
  const [includeArchived, setIncludeArchived] = useState(false);
  const mentions = useMentions(card.id, includeArchived, tab === "mentions");
  return (
    <Tabs value={tab} onValueChange={setTab} className="mt-3 flex min-h-0 flex-1 flex-col">
      <TabHeader commentCount={commentCount} similarCount={similar?.length ?? null} mentionCount={mentions?.length ?? null} withBot={bot !== undefined} />
      <TabsContent value="editor" className="flex min-h-0 flex-1 flex-col">
        <EditorTab card={card} tagIds={tagIds} images={images} />
      </TabsContent>
      <TabsContent value="comments" className="flex min-h-0 flex-1 flex-col">
        <CommentsTab card={card} />
      </TabsContent>
      <TabsContent value="similar" className="flex min-h-0 flex-1 flex-col">
        <SimilarTab hits={similar ?? []} />
      </TabsContent>
      <TabsContent value="mentions" className="flex min-h-0 flex-1 flex-col">
        <MentionsTab mentions={mentions ?? []} includeArchived={includeArchived} onIncludeArchivedChange={setIncludeArchived} />
      </TabsContent>
      <TabsContent value="history" className="flex min-h-0 flex-1 flex-col">
        <HistoryTab card={card} />
      </TabsContent>
      {bot !== undefined && (
        <TabsContent value="bot" className="flex min-h-0 flex-1 flex-col">
          <BotTab key={bot.cardId} robot={bot} recipeMd={card.bodyMd} />
        </TabsContent>
      )}
    </Tabs>
  );
}

/** Live width while dragging, else the stored width; commit stores it (design 5.3). */
export function useInspectorWidth() {
  const inspectorWidth = useAppStore((s) => s.settings.inspectorWidth);
  const setSettings = useAppStore((s) => s.setSettings);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const width = liveWidth ?? inspectorWidth;
  const resize = {
    edge: "left" as const,
    width,
    min: INSPECTOR_WIDTH.min,
    max: INSPECTOR_WIDTH.max,
    label: "Resize inspector",
    testId: "inspector-resize",
    onResize: setLiveWidth,
    onCommit: (next: number) => {
      setLiveWidth(null);
      setSettings({ inspectorWidth: next });
    },
  };
  return { width, resize };
}

/** "Default", or "On 2 boards: Default, Research" for a note shared by several boards. */
function boardsLabel(current: string | undefined, boardIds: string[] | undefined, boards: { id: string; name: string }[]): string {
  const names = (boardIds ?? []).map((id) => boards.find((item) => item.id === id)?.name).filter((name) => name !== undefined);
  if (names.length < 2) return current ?? "";
  return `On ${names.length} boards: ${names.join(", ")}`;
}

export function Inspector() {
  const inspectorCardId = useAppStore((s) => s.inspectorCardId);
  const card = useAppStore((s) => (s.inspectorCardId === null ? null : s.cards[s.inspectorCardId]));
  const board = useAppStore((s) => s.board);
  const boards = useAppStore((s) => s.boards);
  const cardBoardIds = useAppStore((s) => (s.inspectorCardId === null ? undefined : s.cardBoardIds[s.inspectorCardId]));
  const commentCount = useAppStore((s) =>
    s.inspectorCardId === null ? 0 : (s.commentCounts[s.inspectorCardId] ?? 0),
  );
  const robot = useAppStore((s) =>
    s.inspectorCardId === null ? undefined : s.robots.find((item) => item.robot.cardId === s.inspectorCardId),
  );
  const setRating = useAppStore((s) => s.setRating);
  const { width, resize } = useInspectorWidth();

  // card is undefined when the inspected card was deleted.
  if (inspectorCardId === null || card === null || card === undefined) return null;

  return (
    <aside
      data-testid="inspector"
      style={{ width }}
      className="relative flex max-w-full shrink-0 flex-col border-l border-border bg-background"
    >
      <InspectorHeader card={card} />
      <div className="flex items-center gap-1 pr-4">
        <TitleInput card={card} />
        <StarRating
          value={card.rating}
          onChange={(rating) => void setRating(card.id, rating)}
        />
        <CardReminder card={card} />
      </div>
      <p data-testid="inspector-boards" className="px-4 pt-1 text-xs text-muted-foreground">
        {boardsLabel(board?.name, cardBoardIds, boards)}, updated {timeLabel(card.updatedAt, new Date())}
      </p>
      <CardTime cardId={card.id} />
      <PlanAnswerBar cardId={card.id} />
      <InspectorTabs
        card={card}
        commentCount={commentCount}
        bot={
          robot === undefined
            ? undefined
            : {
                cardId: robot.robot.cardId,
                face: robot.robot.face,
                description: robot.robot.description,
                inputPolicy: robot.robot.inputPolicy,
                model: robot.robot.model,
                group: robot.robot.group,
                output: robot.robot.output,
                autoApply: robot.robot.autoApply,
                library: robot.robot.library,
              }
        }
      />
      <ResizeHandle {...resize} />
    </aside>
  );
}
