// Top bar: sidebar toggle, app name, board switcher, board / mod switch, search, save state, theme, window controls.
// It is also the title bar: the window has no native decoration, a press on its inert parts moves it.
// The bar never grows wider than the window: the search shrinks first, then the secondary parts hide
// (save label below lg, logo below md, Back and Forward below sm), so the window controls stay visible.
import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Bell, BellOff, Bot, FileCheck, Flame, NotebookPen, PanelLeft, Search, Square, SunMoon, X } from "lucide-react";
import { TokoLogo } from "./TokoLogo";
import { featureOn } from "@/app/selectors";
import { useAppStore } from "@/app/store";
import type { RobotRunState } from "@/app/state";
import type { CardSend } from "@/domain/herdr";
import { titleOf as cardTitle, useCards } from "@/features/herdr/AgentQueue";
import { paneTitle } from "@/features/herdr/HerdrSendDialogs";
import { Kbd } from "@/features/common/Kbd";
import { SaveStatus } from "@/features/common/SaveStatus";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { TimeblockIndicator } from "./TimeblockIndicator";
import { TimerIndicator } from "./TimerIndicator";
import { BoardSwitcher } from "./BoardSwitcher";
import { ModSwitch } from "./ModSwitch";
import { useResolvedTheme } from "./theme";
import { WindowControls } from "./WindowControls";
import { dragWindow } from "@/platform/window";
import { enterWidget, isWidgetSupported } from "@/platform/widget";

interface IconButtonProps {
  label: string;
  testId: string;
  onClick: () => void;
  disabled?: boolean;
  /** The keyboard shortcut in the tooltip. */
  shortcut?: string;
  children: ReactNode;
}

function IconButton({ label, testId, onClick, disabled, shortcut, children }: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          data-testid={testId}
          onClick={onClick}
          disabled={disabled}
          className="size-8"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut !== undefined && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

/** Back and Forward between pages (board, library, focus mode). Alt+Left, Alt+Right, mouse buttons. */
function NavButtons() {
  const canGoBack = useAppStore((s) => s.navIndex > 0);
  const canGoForward = useAppStore((s) => s.navIndex < s.navEntries.length - 1);
  const goBack = useAppStore((s) => s.goBack);
  const goForward = useAppStore((s) => s.goForward);
  return (
    <div className="flex shrink-0 items-center max-sm:hidden">
      <IconButton label="Back" testId="nav-back" onClick={() => void goBack()} disabled={!canGoBack}>
        <ArrowLeft />
      </IconButton>
      <IconButton label="Forward" testId="nav-forward" onClick={() => void goForward()} disabled={!canGoForward}>
        <ArrowRight />
      </IconButton>
    </div>
  );
}

/** One Herdr send in the runs menu (H39): running (waiting), done (replied) or failed. */
function HerdrRunRow({ send, title, onStop }: { send: CardSend; title: string; onStop(send: CardSend): void }) {
  const openCard = useAppStore((s) => s.openCard);
  const openSendResult = useAppStore((s) => s.openSendResult);
  const awaitingFile = useAppStore((s) => s.herdrAwaitingFile.includes(send.id));
  const replyReady = useAppStore((s) => s.herdrReplyReady.includes(send.id));
  const takeReplyFile = useAppStore((s) => s.useReplyFile);
  const openThreadOf = useAppStore((s) => s.openThreadOf);
  // H58: the phone push of this send: its choice, else the global channels of the finish.
  const ntfy = useAppStore((s) => s.settings.notifications);
  const setSendNotifyNtfy = useAppStore((s) => s.setSendNotifyNtfy);
  const phone = send.notifyNtfy === "on" ? true : send.notifyNtfy === "off" ? false : ntfy.events.agentFinished.ntfy && ntfy.ntfy.enabled;
  const running = send.status === "waiting";
  const failed = send.status === "failed";
  const label = `${paneTitle(send.agent ?? "agent", send.paneLabel)} · ${title}`;
  /** In the Threads view, the thread of the sent card when the list has it, else the card on its board. */
  async function openSent(): Promise<void> {
    if (useAppStore.getState().view === "threads" && (await openThreadOf(send.cardId))) return;
    await openCard(send.cardId);
  }
  return (
    <div className="flex w-full items-center rounded px-2 py-1.5 text-xs hover:bg-muted">
      <button
        type="button"
        data-testid="herdr-runs-row"
        data-send-id={send.id}
        data-status={send.status}
        onClick={() => void (running ? openSent() : openSendResult(send.id))}
        className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
      >
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            running ? "animate-pulse bg-amber-500" : failed ? "bg-red-500" : "bg-emerald-500",
          )}
        />
        <Bot aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate" title={label}>
          {label}
        </span>
        <span className={cn("shrink-0", failed ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
          {running ? (awaitingFile ? "waiting for reply.md" : "running") : failed ? "failed" : "done"}
        </span>
      </button>
      {running && (
        <>
          {replyReady && (
            <button
              type="button"
              data-testid="herdr-run-use-reply-file"
              aria-label={`Use reply.md for ${label}`}
              title="Use reply.md: the agent wrote it but still works"
              onClick={() => void takeReplyFile(send.id)}
              className="shrink-0 rounded p-0.5 text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileCheck aria-hidden className="size-3" />
            </button>
          )}
          <button
            type="button"
            data-testid="herdr-run-notify"
            data-muted={phone ? undefined : "true"}
            aria-label={phone ? `Phone on for ${label}` : `Phone muted for ${label}`}
            title={phone ? "Phone: on. Click to mute this send." : "Phone: muted for this send. Click to allow."}
            onClick={() => void setSendNotifyNtfy(send.id, phone ? "off" : "on")}
            className={cn(
              "shrink-0 rounded p-0.5 outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring",
              phone ? "text-muted-foreground hover:text-foreground" : "text-amber-600 dark:text-amber-400",
            )}
          >
            {phone ? <Bell aria-hidden className="size-3" /> : <BellOff aria-hidden className="size-3" />}
          </button>
          <button
            type="button"
            data-testid="herdr-run-stop"
            aria-label={`Stop waiting for ${label}`}
            title="Stop waiting"
            onClick={() => onStop(send)}
            className="shrink-0 rounded p-0.5 text-red-600 outline-none hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-ring dark:text-red-400"
          >
            <Square aria-hidden className="size-2.5 fill-current" />
          </button>
        </>
      )}
    </div>
  );
}

/** Length of the ring of the runs indicator (radius 7.5 in an 18 x 18 view box). */
const RING = 2 * Math.PI * 7.5;

/** The background tasks: robot runs and Herdr sends that wait for their reply (H39). A ring shows the progress:
 * an amber quarter turns while all tasks run, a green arc (red after a failure) fills with the finished results,
 * a full ring counts the results to open when no task runs. The digit counts the running tasks, else the
 * results to open. Hover lists the tasks, a click opens the answer card (robot), the sent card (running send)
 * or the send result (ended send). In the Threads view, a send opens its thread there when the list has it. A red stop button asks before it aborts a run or stops a wait. */
export function RunsIndicator() {
  const robotRuns = useAppStore((s) => s.robotRuns);
  const robots = useAppStore((s) => s.robots);
  const waiting = useAppStore((s) => s.herdrWaiting);
  const herdrFinished = useAppStore((s) => s.herdrFinished);
  const openCard = useAppStore((s) => s.openCard);
  const abortRobotRun = useAppStore((s) => s.abortRobotRun);
  const stopWaiting = useAppStore((s) => s.stopWaiting);
  // The run the confirmation dialog is open for (UI feedback): null closes it.
  const [abortRequest, setAbortRequest] = useState<RobotRunState | null>(null);
  const [stopRequest, setStopRequest] = useState<CardSend | null>(null);
  const running = robotRuns.filter((run) => run.status === "running");
  const finished = robotRuns.filter((run) => run.status === "done" && !run.seen);
  // The cards of other boards too (the store has the cards of the current board only).
  const cards = useCards([...waiting, ...herdrFinished].map((send) => send.cardId));
  const runningCount = running.length + waiting.length;
  const doneCount = finished.length + herdrFinished.length;
  if (runningCount + doneCount === 0) return null;
  // The finished list has no robot run in error: only a Herdr send can fail here.
  const failedCount = herdrFinished.filter((send) => send.status === "failed").length;
  const ringState = runningCount === 0 ? "done" : doneCount === 0 ? "running" : "progress";
  const shown = runningCount > 0 ? runningCount : doneCount;
  const tone = failedCount > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400";
  const tasks = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;
  const label =
    (runningCount === 0
      ? `${tasks(doneCount)} done`
      : `${tasks(runningCount)} running${doneCount > 0 ? `, ${doneCount} done` : ""}`) +
    (failedCount > 0 ? `, ${failedCount} failed` : "");

  function titleOf(run: RobotRunState): string {
    if (run.robotCardId === null) return "AI merge";
    return robots.find((item) => item.robot.cardId === run.robotCardId)?.title ?? "Robot";
  }

  function robotRow(run: RobotRunState) {
    return (
      <div key={run.id} className="flex w-full items-center rounded px-2 py-1.5 text-xs hover:bg-muted">
        <button
          type="button"
          data-testid="robot-runs-row"
          onClick={() => void openCard(run.resultCardId)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              run.status === "running" && "animate-pulse bg-amber-500",
              run.status === "done" && "bg-emerald-500",
            )}
          />
          <span className="min-w-0 flex-1 truncate">{titleOf(run)}</span>
          <span className="shrink-0 text-muted-foreground">{run.status === "running" ? "running" : "done"}</span>
        </button>
        {run.status === "running" && (
          <button
            type="button"
            data-testid="robot-run-abort"
            aria-label={`Abort ${titleOf(run)}`}
            title="Abort"
            onClick={() => setAbortRequest(run)}
            className="shrink-0 rounded p-0.5 text-red-600 outline-none hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-ring dark:text-red-400"
          >
            <Square aria-hidden className="size-2.5 fill-current" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="group relative" data-testid="robot-runs-indicator">
      <button
        type="button"
        aria-label={label}
        data-state={ringState}
        className="flex items-center rounded px-1 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={cn("relative grid size-[18px] place-items-center", ringState === "done" ? tone : "text-amber-500")}>
          <svg
            aria-hidden
            viewBox="0 0 18 18"
            className={cn("absolute inset-0 size-full -rotate-90", ringState === "running" && "motion-safe:animate-spin")}
          >
            <circle
              cx="9"
              cy="9"
              r="7.5"
              strokeWidth="2"
              className={
                ringState === "done"
                  ? cn("stroke-current", failedCount > 0 ? "fill-red-500/15" : "fill-emerald-500/15")
                  : "fill-none stroke-border"
              }
            />
            {ringState !== "done" && (
              <circle
                cx="9"
                cy="9"
                r="7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={`${ringState === "running" ? RING / 4 : (RING * doneCount) / (runningCount + doneCount)} ${RING}`}
                className={ringState === "progress" ? tone : undefined}
              />
            )}
          </svg>
          <span className="relative text-[9.5px] font-medium leading-none tabular-nums">{shown > 9 ? "9+" : shown}</span>
        </span>
      </button>
      <div className="invisible absolute right-0 top-full z-50 pt-1 opacity-0 transition group-hover:visible group-hover:opacity-100">
        <div className="max-h-80 w-64 overflow-auto rounded-md border border-border bg-background p-1 shadow-md" data-testid="robot-runs-menu">
          {running.map(robotRow)}
          {waiting.map((send) => (
            <HerdrRunRow key={send.id} send={send} title={cardTitle(cards[send.cardId])} onStop={setStopRequest} />
          ))}
          {finished.map(robotRow)}
          {herdrFinished.map((send) => (
            <HerdrRunRow key={send.id} send={send} title={cardTitle(cards[send.cardId])} onStop={setStopRequest} />
          ))}
        </div>
      </div>
      <Dialog
        open={abortRequest !== null}
        onOpenChange={(open) => {
          if (!open) setAbortRequest(null);
        }}
      >
        <DialogContent className="sm:max-w-[380px]" data-testid="abort-run-dialog">
          <DialogHeader>
            <DialogTitle>Abort this task?</DialogTitle>
            <DialogDescription>
              {abortRequest === null ? "" : `The answer card of "${titleOf(abortRequest)}" is deleted. This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" data-testid="abort-run-cancel" onClick={() => setAbortRequest(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="abort-run-confirm"
              disabled={abortRequest === null}
              onClick={() => {
                if (abortRequest === null) return;
                void abortRobotRun(abortRequest.id);
                setAbortRequest(null);
              }}
            >
              Abort
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={stopRequest !== null}
        onOpenChange={(open) => {
          if (!open) setStopRequest(null);
        }}
      >
        <DialogContent className="sm:max-w-[380px]" data-testid="herdr-stop-waiting-dialog">
          <DialogHeader>
            <DialogTitle>Stop waiting for this reply?</DialogTitle>
            <DialogDescription>Toko stops waiting. The agent keeps working in Herdr.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" data-testid="herdr-stop-waiting-cancel" onClick={() => setStopRequest(null)}>
              Cancel
            </Button>
            <Button
              data-testid="herdr-stop-waiting-confirm"
              disabled={stopRequest === null}
              onClick={() => {
                if (stopRequest === null) return;
                void stopWaiting(stopRequest.id);
                setStopRequest(null);
              }}
            >
              Stop waiting
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TopBar() {
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const openPalette = useAppStore((s) => s.openPalette);
  const setSettings = useAppStore((s) => s.setSettings);
  const view = useAppStore((s) => s.view);
  const libraryText = useAppStore((s) => s.libraryFilter.text);
  const setLibraryFilter = useAppStore((s) => s.setLibraryFilter);
  const quickNote = useAppStore((s) => s.quickNote);
  const dayOn = useAppStore((s) => featureOn(s, "day"));
  const widgetOn = useAppStore((s) => featureOn(s, "widget"));
  const resolvedTheme = useResolvedTheme();

  return (
    <header
      data-testid="top-bar"
      onMouseDown={(event) => void dragWindow(event)}
      className="flex h-11 shrink-0 items-center gap-2 border-b border-border pl-3"
    >
      <IconButton label="Toggle sidebar" testId="sidebar-toggle" onClick={toggleSidebar}>
        <PanelLeft />
      </IconButton>
      <NavButtons />
      <div className="shrink-0 max-md:hidden">
        <TokoLogo />
      </div>
      <BoardSwitcher />
      <ModSwitch />
      {/* The search and Quick note stay together in the middle. */}
      <div className="mx-auto flex min-w-0 items-center gap-1">
        {/* In the library, the top search filters the list; Ctrl+K still opens the palette. */}
        {view === "library" ? (
          <div className="relative w-[360px] min-w-12 shrink">
            <Search aria-hidden className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={libraryText}
              onChange={(event) => setLibraryFilter({ text: event.target.value })}
              placeholder="Search library..."
              aria-label="Search library"
              data-testid="library-search"
              className="h-8 px-8"
            />
            {libraryText !== "" && (
              <button
                type="button"
                aria-label="Clear search"
                data-testid="library-search-clear"
                onClick={() => setLibraryFilter({ text: "" })}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            data-testid="search-trigger"
            onClick={() => openPalette()}
            className="h-8 w-[360px] min-w-9 shrink justify-start gap-2 overflow-hidden border-border bg-background font-normal text-muted-foreground"
          >
            <Search aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">Search prompts...</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 max-lg:hidden">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </span>
          </Button>
        )}
        {/* Quick note: an empty card in the Inbox, open in a floating editor on this page. */}
        <IconButton label="Quick note" testId="quick-note" shortcut="Ctrl Shift N" onClick={() => void quickNote()}>
          <NotebookPen />
        </IconButton>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {/* The running manual timer of a card (change card-time). */}
        <TimerIndicator />
        {/* Where am I in time: the current day block as a color gradient (change day-blocks). */}
        {dayOn && (
          <span className="mr-1 flex items-center">
            <TimeblockIndicator />
          </span>
        )}
        {/* Background tasks (robot runs, Herdr sends): a progress ring with the number of running tasks (round 10, H39). */}
        <RunsIndicator />
        {/* Fixed width: the search field must not move when the save state text changes.
            Below lg only the icon shows, the label stays for screen readers. */}
        <span className="mr-1 flex w-5 items-center justify-end lg:w-[132px]">
          <SaveStatus labelClassName="max-lg:sr-only" />
        </span>
        {/* Desktop widget: a small window on top with the fire of the agents (change desktop-widget). */}
        {widgetOn && isWidgetSupported() && (
          <IconButton label="Widget mode" testId="widget-enter" onClick={() => void enterWidget()}>
            <Flame />
          </IconButton>
        )}
        <IconButton
          label="Toggle theme"
          testId="theme-toggle"
          onClick={() => setSettings({ theme: resolvedTheme === "dark" ? "light" : "dark" })}
        >
          <SunMoon />
        </IconButton>
        <NotificationBell />
      </div>
      <WindowControls />
    </header>
  );
}
