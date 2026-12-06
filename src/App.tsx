import { useEffect, useSyncExternalStore } from "react";
import { TooltipProvider } from "@/ui/tooltip";
import { Toaster } from "@/ui/sonner";
import { useAppStore } from "@/app/store";
import { useShortcuts } from "@/app/shortcuts";
import { BoardCanvas } from "@/features/canvas/BoardCanvas";
import { Inspector } from "@/features/inspector/Inspector";
import { LibraryView } from "@/features/library/LibraryView";
import { KpiView } from "@/features/kpi/KpiView";
import { DayView } from "@/features/day/DayView";
import { ThreadsView } from "@/features/threads/ThreadsView";
import { NotificationsView } from "@/features/notifications/NotificationsView";
import { CommandPalette } from "@/features/palette/CommandPalette";
import { MergeDialog } from "@/features/merge/MergeDialog";
import { RobotRunDialog } from "@/features/robot/RobotRunDialog";
import { MorphDialog } from "@/features/robot/MorphDialog";
import { PlanDialog } from "@/features/robot/PlanDialog";
import { BoardSettingsDialog } from "@/features/shell/BoardSettingsDialog";
import { DeleteCardDialog } from "@/features/canvas/DeleteCardDialog";
import { TidyUpDialog } from "@/features/canvas/TidyUpDialog";
import { SendToBoardDialog } from "@/features/canvas/SendToBoardDialog";
import { FloatingEditor } from "@/features/floating/FloatingEditor";
import { FocusMode } from "@/features/focus/FocusMode";
import { CardLinkPreview } from "@/features/common/CardLinkPreview";
import { TopBar } from "@/features/shell/TopBar";
import { Sidebar } from "@/features/shell/Sidebar";
import { SettingsSidebar } from "@/features/shell/SettingsSidebar";
import { LibrarySidebar } from "@/features/shell/LibrarySidebar";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { NewBoardDialog } from "@/features/shell/NewBoardDialog";
import { DeleteBoardDialog } from "@/features/shell/DeleteBoardDialog";
import { useResolvedTheme } from "@/features/shell/theme";
import { showMainWindow } from "@/platform/splash";
import { saveBeforeClose, watchWindowActive } from "@/platform/window";
import { platform } from "@/platform";
import { isWidget, subscribeWidget } from "@/platform/widget";
import { WidgetView } from "@/features/widget/WidgetView";
import { HerdrRuntime } from "@/features/herdr/HerdrRuntime";
import { ShiftPage } from "@/features/shift/ShiftPage";
import { HerdrSendDialogs } from "@/features/herdr/HerdrSendDialogs";
import { INBOX_POLL_MS, OUTBOX_RETRY_MS } from "@/domain/card-transfer";
import { parseModLink } from "@/domain/mods";
import { NewAgentDialog } from "@/features/herdr/NewAgentDialog";
import { StartGuide } from "@/features/shell/StartGuide";
import { TerminalPreviews } from "@/features/herdr/TerminalPreviews";
import { ModView } from "@/features/mods/ModView";
import { ModOverlay, ModSkin } from "@/features/mods/ModLayers";
import { serveModWindows } from "@/features/mods/mod-window-bridge";
import { useImmersive } from "@/features/mods/use-immersive";

export default function App() {
  const board = useAppStore((s) => s.board);
  const view = useAppStore((s) => s.view);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const resolvedTheme = useResolvedTheme();
  const widget = useSyncExternalStore(subscribeWidget, isWidget);
  const ready = useAppStore((s) => s.repos !== null);
  const modsHidden = useAppStore((s) => s.modsHidden);
  const modsOn = useAppStore((s) => s.modsOn);
  const modBoardShown = useAppStore((s) => s.modBoardShown);
  const refreshMods = useAppStore((s) => s.refreshMods);
  const viewMod = modsHidden ? undefined : modsOn.find((mod) => mod.kind === "view");
  const overlayMod = modsHidden ? undefined : modsOn.find((mod) => mod.kind === "overlay");
  const hasWindowMod = modsOn.some((mod) => mod.kind === "window");
  // An immersive view mod that shows: window fullscreen, no top bar, no sidebar.
  const immersive = useImmersive(viewMod, view, modBoardShown);

  useEffect(() => {
    // init keeps a module promise: safe under StrictMode double effects.
    // init never rejects, but the main window must show in all cases.
    void useAppStore.getState().init().catch(() => undefined).finally(showMainWindow);
  }, []);
  // Mobile access: the relay requests of the phone (desktop only; the browser has no event).
  useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    void platform.mobile
      .onRequest((event) => void useAppStore.getState().handleMobileRequest(event))
      .then((unlisten) => {
        if (gone) unlisten();
        else stop = unlisten;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  // Mods: the mods that are on, and their windows, once the settings are loaded.
  useEffect(() => {
    if (ready) void useAppStore.getState().refreshMods();
  }, [ready]);
  // Open in Toko on the website (desktop only): a toko://mod/install link shows Settings > Mods with the install dialog
  // of the mod. The other URLs do nothing.
  useEffect(() => {
    if (!ready) return;
    let stop: (() => void) | null = null;
    let gone = false;
    void platform.mods
      .onOpenUrl((url) => {
        const id = parseModLink(url);
        if (id !== null) useAppStore.getState().openModLink(id);
      })
      .then((unlisten) => {
        if (gone) unlisten();
        else stop = unlisten;
      })
      .catch((caught: unknown) => console.error("mod links failed", caught));
    return () => {
      gone = true;
      stop?.();
    };
  }, [ready]);
  // Window mods: the requests, the events and the close button of their windows.
  useEffect(() => (hasWindowMod ? serveModWindows(platform.modWindows, useAppStore.getState) : undefined), [hasWindowMod]);
  // The endless animations stop while the main window is not active (styles.css, toko-inactive): under WebKitGTK a
  // running animation draws the page again at each frame. Not in the widget: its fire must stay alive.
  useEffect(() => {
    if (widget) return;
    const root = document.documentElement;
    const stop = watchWindowActive((active) => root.classList.toggle("toko-inactive", !active));
    return () => {
      stop();
      root.classList.remove("toko-inactive");
    };
  }, [widget]);
  // Card transfer: the cards files of the local inbox, at start, every INBOX_POLL_MS and on window focus. Main
  // window only: the widget has no toast and no bell.
  useEffect(() => {
    if (!ready || widget) return;
    // The mod inbox (change view-mods) goes with the card inbox.
    const check = () => void Promise.all([useAppStore.getState().checkCardInbox(), useAppStore.getState().checkModInbox()]);
    check();
    const timer = window.setInterval(check, INBOX_POLL_MS);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [ready, widget]);
  // Card transfer: the sends that wait for an unreachable host, at start and every OUTBOX_RETRY_MS. Main window only.
  useEffect(() => {
    if (!ready || widget) return;
    const retry = () => void useAppStore.getState().retryCardOutbox();
    retry();
    const timer = window.setInterval(retry, OUTBOX_RETRY_MS);
    return () => window.clearInterval(timer);
  }, [ready, widget]);
  // Mobile access: the phones not seen for 30 days go once a day (init removes them at start). Main window only.
  useEffect(() => {
    if (!ready || widget) return;
    const timer = window.setInterval(() => void useAppStore.getState().pruneMobileDevices(), 24 * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [ready, widget]);
  useShortcuts();
  // Desktop close: the editors write their last changes (pagehide), then the window waits for the writes.
  useEffect(
    () =>
      saveBeforeClose(async () => {
        window.dispatchEvent(new Event("pagehide"));
        await useAppStore.getState().whenBodiesSaved();
        await platform.modWindows.closeAll().catch(() => undefined);
      }),
    [],
  );

  if (board === null) {
    return (
      <TooltipProvider delayDuration={300}>
        <div className="flex h-screen items-center justify-center bg-background text-foreground">
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
        <Toaster theme={resolvedTheme} position="bottom-center" offset={72} />
      </TooltipProvider>
    );
  }

  // Desktop widget: only the fire. The Herdr poll goes on (change desktop-widget).
  if (widget) {
    return (
      <TooltipProvider delayDuration={300}>
        <WidgetView />
        <HerdrRuntime />
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      {/* The page never scrolls: only inner regions do. clip, not hidden: a clipped box cannot scroll
          even on focus or scrollIntoView. */}
      <div className="flex h-screen flex-col overflow-clip bg-background text-foreground">
        {/* Immersive: the top bar stays mounted but hidden, its bell keeps the reminder poll. */}
        <div className={immersive ? "hidden" : "contents"}>
          <TopBar />
        </div>
        <div className="flex min-h-0 flex-1">
          {sidebarOpen &&
            !immersive &&
            (view === "settings" ? (
              <SettingsSidebar />
            ) : view === "library" ? (
              <LibrarySidebar />
            ) : view === "kpi" || view === "notifications" || view === "day" || view === "threads" || view === "shift" ? null : (
              <Sidebar />
            ))}
          <main className="relative flex min-w-0 flex-1">
            {/* The view mod stays mounted (hidden) on the other pages and under the board (Ctrl+M): the mod keeps its state. */}
            {viewMod !== undefined && <ModView key={viewMod.id} mod={viewMod} visible={view === "board" && !modBoardShown} immersive={immersive} onReload={refreshMods} />}
            {view === "board" && (viewMod === undefined || modBoardShown) && (
              <>
                <BoardCanvas />
                {/* The Inspector reads the inspected card itself: App does not render again at each card click. */}
                <Inspector />
              </>
            )}
            {view === "board" && overlayMod !== undefined && <ModOverlay key={overlayMod.id} mod={overlayMod} />}
            {view === "shift" && <ShiftPage />}
            {view === "library" && <LibraryView />}
            {view === "day" && <DayView />}
            {view === "threads" && <ThreadsView />}
            {view === "kpi" && <KpiView />}
            {view === "notifications" && <NotificationsView />}
            {view === "settings" && <SettingsPage />}
          </main>
        </div>
        <CommandPalette />
        <NewBoardDialog />
        <MergeDialog />
        <RobotRunDialog />
        <MorphDialog />
        <PlanDialog />
        <BoardSettingsDialog />
        <DeleteCardDialog />
        <SendToBoardDialog />
        <DeleteBoardDialog />
        <TidyUpDialog />
        <FloatingEditor />
        <TerminalPreviews />
        <HerdrSendDialogs />
        <NewAgentDialog />
        <StartGuide />
        <HerdrRuntime />
        <FocusMode />
        <CardLinkPreview />
        {!modsHidden && modsOn.filter((mod) => mod.kind === "skin").map((mod) => <ModSkin key={mod.id} mod={mod} />)}
        <Toaster theme={resolvedTheme} position="bottom-center" offset={72} />
      </div>
    </TooltipProvider>
  );
}
