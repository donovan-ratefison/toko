// Commands of the palette (design 10.1): actions that do not need a card.
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  Compass,
  Download,
  FileUp,
  Flame,
  Highlighter,
  Library,
  MessagesSquare,
  Plus,
  Puzzle,
  RotateCcw,
  Settings,
  Share2,
  SunMoon,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { emitModCommand } from "@/app/mod-events";
import { useAppStore } from "@/app/store";
import { stepZoom, type Feature, type View, type ZoomLevel } from "@/app/state";
import type { ModInfo } from "@/domain/mods";
import { useResolvedTheme } from "@/features/shell/theme";
import { platform } from "@/platform";
import { enterWidget, isWidgetSupported } from "@/platform/widget";

export interface PaletteCommand {
  /** Item value in the command list: unique, prefixed to never collide with card ids. */
  value: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  /** The command shows only when this feature is on (change feature-switches). */
  feature?: Feature;
  run(): void;
}

export function usePaletteCommands(): PaletteCommand[] {
  const boards = useAppStore((s) => s.boards);
  const setView = useAppStore((s) => s.setView);
  const switchBoard = useAppStore((s) => s.switchBoard);
  const createCardAtCenter = useAppStore((s) => s.createCardAtCenter);
  const openSettings = useAppStore((s) => s.openSettings);
  const setSettings = useAppStore((s) => s.setSettings);
  const zoom = useAppStore((s) => s.settings.zoom);
  const exportAll = useAppStore((s) => s.exportAll);
  const importData = useAppStore((s) => s.importData);
  const exportBoardJson = useAppStore((s) => s.exportBoardJson);
  const importBoardCopy = useAppStore((s) => s.importBoardCopy);
  const resolvedTheme = useResolvedTheme();
  const robots = useAppStore((s) => s.robots);
  const dockItems = useAppStore((s) => s.dockItems);
  const requestRobotRun = useAppStore((s) => s.requestRobotRun);
  const createRobot = useAppStore((s) => s.createRobot);
  const savedHighlights = useAppStore((s) => s.savedHighlights);
  const hasHighlight = useAppStore((s) => s.boardHighlight !== null);
  const applySavedHighlight = useAppStore((s) => s.applySavedHighlight);
  const clearBoardHighlight = useAppStore((s) => s.clearBoardHighlight);
  const toggleModsHidden = useAppStore((s) => s.toggleModsHidden);
  const toggleModBoard = useAppStore((s) => s.toggleModBoard);
  const openBuildMod = useAppStore((s) => s.openBuildMod);
  const openStartGuide = useAppStore((s) => s.openStartGuide);
  const activeMods = useAppStore((s) => s.settings.activeMods);
  const features = useAppStore((s) => s.settings.features);
  // The palette mounts when it opens: the commands of the mods are read fresh from the mods folder.
  const [mods, setMods] = useState<ModInfo[]>([]);
  useEffect(() => {
    let alive = true;
    platform.mods.list().then(
      (listing) => {
        if (alive) setMods(listing.mods);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(
    () => buildCommands({
      boards,
      setView,
      switchBoard,
      createCardAtCenter,
      openSettings,
      setSettings,
      zoom,
      exportAll,
      importData,
      exportBoardJson,
      importBoardCopy,
      resolvedTheme,
      dockRobots: dockItems
        .map((item) => robots.find((robot) => robot.robot.cardId === item.cardId))
        .filter((robot) => robot !== undefined)
        .map((robot) => ({ cardId: robot.robot.cardId, title: robot.title })),
      requestRobotRun,
      createRobot,
      savedHighlights,
      hasHighlight,
      applySavedHighlight,
      clearBoardHighlight,
      toggleModsHidden,
      toggleModBoard,
      openBuildMod,
      openStartGuide,
      mods: mods.filter((mod) => activeMods.includes(mod.id) && mod.error === null),
      features,
    }),
    [features, mods, activeMods, boards, setView, switchBoard, createCardAtCenter, openSettings, setSettings, zoom, exportAll, importData, exportBoardJson, importBoardCopy, resolvedTheme, robots, dockItems, requestRobotRun, createRobot, savedHighlights, hasHighlight, applySavedHighlight, clearBoardHighlight, toggleModsHidden, toggleModBoard, openBuildMod, openStartGuide],
  );
}

interface CommandDependencies {
  boards: { id: string; name: string }[];
  setView(view: View): void;
  switchBoard(boardId: string): Promise<void>;
  createCardAtCenter(): Promise<void>;
  openSettings(): void;
  setSettings(patch: { theme?: "light" | "dark"; zoom?: ZoomLevel }): void;
  zoom: ZoomLevel;
  exportAll(): Promise<void>;
  importData(): Promise<void>;
  exportBoardJson(): Promise<void>;
  importBoardCopy(): Promise<void>;
  resolvedTheme: "light" | "dark";
  /** Robots docked on the current board (change robot-dock). */
  dockRobots: { cardId: string; title: string }[];
  requestRobotRun(robotCardId: string, inputCardIds?: string[]): Promise<void>;
  createRobot(): Promise<void>;
  /** Saved board highlights and the clear action (change board-highlight). */
  savedHighlights: { id: string; name: string }[];
  hasHighlight: boolean;
  applySavedHighlight(id: string): void;
  clearBoardHighlight(): void;
  /** Hides or shows the mods (change view-mods). */
  toggleModsHidden(): void;
  /** Switches between the board and the view mod (Ctrl+M). */
  toggleModBoard(): void;
  /** Settings > Mods with the Build a mod with an agent dialog. */
  openBuildMod(): void;
  /** The start guide (change start-guide). */
  openStartGuide(): void;
  /** The mods that are on, with their palette commands. */
  mods: ModInfo[];
  /** Settings > Features: a command of a feature that is off does not show. */
  features: Record<Feature, boolean>;
}

function buildCommands(deps: CommandDependencies): PaletteCommand[] {
  const commands: PaletteCommand[] = [
    {
      value: "new-card",
      label: "New card",
      icon: Plus,
      shortcut: "N",
      run: () => {
        deps.setView("board");
        void deps.createCardAtCenter();
      },
    },
    ...deps.boards.map((board) => ({
      value: `goto-board:${board.id}`,
      label: `Go to board: ${board.name}`,
      icon: ArrowRight,
      run: () => void deps.switchBoard(board.id),
    })),
    { value: "open-day", label: "Open day", icon: CalendarDays, shortcut: "Ctrl J", feature: "day", run: () => deps.setView("day") },
    { value: "open-threads", label: "Open threads", icon: MessagesSquare, shortcut: "Ctrl T", run: () => deps.setView("threads") },
    { value: "open-library", label: "Open library", icon: Library, shortcut: "Ctrl L", run: () => deps.setView("library") },
    { value: "open-stats", label: "Open stats", icon: BarChart3, feature: "stats", run: () => deps.setView("kpi") },
    { value: "open-notifications", label: "Open notifications", icon: Bell, run: () => deps.setView("notifications") },
    { value: "open-settings", label: "Open settings", icon: Settings, shortcut: "Ctrl ,", run: () => deps.openSettings() },
    { value: "open-start-guide", label: "Open start guide", icon: Compass, run: () => deps.openStartGuide() },
    {
      value: "toggle-theme",
      label: "Toggle theme",
      icon: SunMoon,
      run: () => deps.setSettings({ theme: deps.resolvedTheme === "dark" ? "light" : "dark" }),
    },
    { value: "zoom-in", label: "Zoom in", icon: ZoomIn, shortcut: "Ctrl =", run: () => deps.setSettings({ zoom: stepZoom(deps.zoom, 1) }) },
    { value: "zoom-out", label: "Zoom out", icon: ZoomOut, shortcut: "Ctrl -", run: () => deps.setSettings({ zoom: stepZoom(deps.zoom, -1) }) },
    { value: "reset-zoom", label: "Reset zoom", icon: RotateCcw, shortcut: "Ctrl 0", run: () => deps.setSettings({ zoom: 100 }) },
    ...(isWidgetSupported()
      ? [{ value: "widget-mode", label: "Widget mode", icon: Flame, shortcut: "Ctrl Shift W", feature: "widget" as const, run: () => void enterWidget() }]
      : []),
    { value: "toggle-mods", label: "Show or hide mods", icon: Puzzle, shortcut: "Ctrl Shift M", feature: "mods", run: () => deps.toggleModsHidden() },
    { value: "switch-mod-board", label: "Switch board / mod", icon: Puzzle, shortcut: "Ctrl M", feature: "mods", run: () => deps.toggleModBoard() },
    { value: "build-mod", label: "Build a mod with an agent", icon: Puzzle, feature: "mods", run: () => deps.openBuildMod() },
    ...deps.mods.flatMap((mod) =>
      mod.commands.map((command) => ({
        value: `mod-command:${mod.id}:${command.id}`,
        label: `${mod.name}: ${command.title}`,
        icon: Puzzle,
        feature: "mods" as const,
        run: () => emitModCommand(mod.id, command.id),
      })),
    ),
    { value: "export-all-data", label: "Export all data", icon: Download, run: () => void deps.exportAll() },
    { value: "import-data", label: "Import data", icon: Upload, run: () => void deps.importData() },
    { value: "share-board", label: "Share board", icon: Share2, run: () => void deps.exportBoardJson() },
    { value: "import-board", label: "Import board", icon: FileUp, run: () => void deps.importBoardCopy() },
    ...deps.dockRobots.map((robot) => ({
      value: `run-robot:${robot.cardId}`,
      label: `Run robot: ${robot.title}`,
      icon: Bot,
      feature: "robots" as const,
      run: () => void deps.requestRobotRun(robot.cardId),
    })),
    { value: "new-robot", label: "New robot", icon: Bot, feature: "robots", run: () => void deps.createRobot() },
    ...deps.savedHighlights.map((highlight) => ({
      value: `highlight:${highlight.id}`,
      label: `Highlight: ${highlight.name}`,
      icon: Highlighter,
      run: () => deps.applySavedHighlight(highlight.id),
    })),
    ...(deps.hasHighlight
      ? [{ value: "clear-highlight", label: "Clear highlight", icon: X, run: () => deps.clearBoardHighlight() }]
      : []),
  ];
  return commands.filter((command) => command.feature === undefined || deps.features[command.feature]);
}
