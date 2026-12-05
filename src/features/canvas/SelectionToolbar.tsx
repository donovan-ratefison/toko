// Floating bar above 2 or more selected cards (design 8.8, UI feedback 4).
import { NodeToolbar, Position } from "@xyflow/react";
import { useShallow } from "zustand/react/shallow";
import { Archive, Bot, LayoutGrid, Merge, SquareDashed, Tag as TagIcon, Type } from "lucide-react";
import { featureOn, selectedCardIds } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import { TagPicker } from "@/features/common/TagPicker";
import { Kbd } from "@/features/common/Kbd";
import { RobotFace } from "@/features/dock/RobotFace";
import { Button } from "@/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu";
import { Separator } from "@/ui/separator";

const ARRANGE_ITEMS = [
  { mode: "title" as const, label: "Sort by title" },
  { mode: "updated" as const, label: "Sort by updated" },
  { mode: "status" as const, label: "Sort by status" },
];

export function SelectionToolbar() {
  const placementIds = useAppStore((state) => state.selectedPlacementIds);
  // useShallow: the selector builds a new array on each read.
  const cardIds = useAppStore(useShallow(selectedCardIds));
  const cardTags = useAppStore((state) => state.cardTags);
  const openMerge = useAppStore((state) => state.openMerge);
  const createFrameFromSelection = useAppStore((state) => state.createFrameFromSelection);
  const createLabelFromSelection = useAppStore((state) => state.createLabelFromSelection);
  const arrangeSelection = useAppStore((state) => state.arrangeSelection);
  const archiveCards = useAppStore((state) => state.archiveCards);
  const requestRobotRun = useAppStore((state) => state.requestRobotRun);
  const robots = useAppStore((state) => state.robots);
  const dockItems = useAppStore((state) => state.dockItems);
  const robotsOn = useAppStore((state) => featureOn(state, "robots"));
  // Bots docked on the current board: the feed targets (UI feedback 4).
  const docked = dockItems
    .map((item) => robots.find((robot) => robot.robot.cardId === item.cardId))
    .filter((robot) => robot !== undefined);
  // Tags that every selected card has.
  const activeTagIds =
    cardIds.length === 0
      ? []
      : (cardTags[cardIds[0]] ?? []).filter((tagId) =>
          cardIds.every((cardId) => (cardTags[cardId] ?? []).includes(tagId)),
        );
  return (
    <NodeToolbar
      nodeId={placementIds}
      isVisible={placementIds.length >= 2}
      position={Position.Top}
      offset={12}
    >
      <div
        data-testid="selection-toolbar"
        className="flex items-center gap-1 rounded-lg border border-border bg-card p-1.5 shadow-lg"
      >
        <span className="px-2 text-xs font-medium">{placementIds.length} selected</span>
        <Separator orientation="vertical" className="mx-0.5 h-4" />
        <Button
          variant="ghost"
          size="sm"
          data-testid="toolbar-merge"
          onClick={() => void openMerge(cardIds)}
        >
          <Merge />
          Merge
          <Kbd>M</Kbd>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          data-testid="toolbar-frame"
          onClick={() => void createFrameFromSelection()}
        >
          <SquareDashed />
          Frame
          <Kbd>G</Kbd>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          data-testid="toolbar-label"
          onClick={() => void createLabelFromSelection()}
        >
          <Type />
          Label
        </Button>
        {robotsOn && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                data-testid="toolbar-feed-to-bot"
                disabled={docked.length === 0}
              >
                <Bot />
                Feed to bot
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {docked.map((robot) => (
                <DropdownMenuItem
                  key={robot.robot.cardId}
                  data-testid="toolbar-feed-to-bot-item"
                  onSelect={() => void requestRobotRun(robot.robot.cardId, cardIds)}
                >
                  <RobotFace face={robot.robot.face} size="sm" className="mr-1" />
                  {robot.title}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <TagPicker cardIds={cardIds} activeTagIds={activeTagIds}>
          <Button variant="ghost" size="sm" data-testid="toolbar-tag">
            <TagIcon />
            Tag
          </Button>
        </TagPicker>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" data-testid="toolbar-arrange">
              <LayoutGrid />
              Arrange
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {ARRANGE_ITEMS.map((item) => (
              <DropdownMenuItem
                key={item.mode}
                data-testid={`toolbar-arrange-${item.mode}`}
                onSelect={() => void arrangeSelection(item.mode)}
              >
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="sm"
          data-testid="toolbar-archive"
          onClick={() => void archiveCards(cardIds)}
        >
          <Archive />
          Archive
        </Button>
      </div>
    </NodeToolbar>
  );
}
