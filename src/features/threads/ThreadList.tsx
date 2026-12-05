// The left column of the desktop Threads view: the bar (filter, archived threads, Mark all as read, fold all), the
// threads by board in folding sections, and the menu of a row.
import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, CheckCheck, ChevronsDownUp, ChevronsUpDown, FileDown, Mail, MailOpen, Monitor, RefreshCw, type LucideIcon } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { ThreadSummary } from "@/domain/mobile";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import { isThreadUnread } from "@/herdr/mobile-thread";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { threadSections, type ThreadSection } from "./sections";
import { sectionKey, ThreadRows } from "./thread-parts";

function matches(thread: ThreadSummary, needle: string): boolean {
  return [thread.title, thread.boardName, thread.agentLabel, thread.lastText].some((text) => text?.toLowerCase().includes(needle) === true);
}

/** The threads that the list shows: the archived ones only with showArchived. */
export function visibleThreads(threads: ThreadSummary[], showArchived: boolean): ThreadSummary[] {
  return showArchived ? threads : threads.filter((thread) => !thread.archived);
}

function BarButton({
  label,
  testId,
  icon: Icon,
  onClick,
  disabled,
  pressed,
  iconClassName,
}: {
  label: string;
  testId: string;
  icon: LucideIcon;
  onClick(): void;
  disabled?: boolean;
  pressed?: boolean;
  iconClassName?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={pressed}
          data-testid={testId}
          disabled={disabled}
          className="size-8 shrink-0 text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
          onClick={onClick}
        >
          <Icon aria-hidden className={cn("size-4", iconClassName)} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

interface ThreadListProps {
  /** null: not loaded yet. */
  threads: ThreadSummary[] | null;
  error: string | null;
  now: Date;
  selectedId: string | null;
  onOpen(thread: ThreadSummary): void;
  /** After Archive thread or Restore thread: the list loads again. */
  onChanged(): void;
  /** The "+" of a section title. */
  onNewThread(section: ThreadSection): void;
  /** The list loads (the refresh button spins). */
  busy: boolean;
  onRefresh(): void;
}

export function ThreadList({ threads, error, now, selectedId, onOpen, onChanged, onNewThread, busy, onRefresh }: ThreadListProps) {
  const view = useAppStore((s) => s.settings.threads);
  const reads = useAppStore((s) => s.threadReads);
  const [filter, setFilter] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; thread: ThreadSummary } | null>(null);
  const steady = useSteadyAnchor(menu);

  const needle = filter.trim().toLowerCase();
  const filtering = needle !== "";
  const visible = useMemo(() => visibleThreads(threads ?? [], view.showArchived), [threads, view.showArchived]);
  const shown = useMemo(() => (filtering ? visible.filter((thread) => matches(thread, needle)) : visible), [visible, filtering, needle]);
  const sections = useMemo(() => threadSections(shown), [shown]);
  const unread = (thread: ThreadSummary) => isThreadUnread(thread, reads);
  const unreadIds = shown.filter(unread).map((thread) => thread.rootCardId);

  // A filter shows all the sections open and keeps the folded sections in the settings.
  const setFolds = (collapsedBoards: Record<string, boolean>) => useAppStore.getState().setSettings({ threads: { ...view, collapsedBoards } });
  const collapsed = (key: string) => !filtering && view.collapsedBoards[key] === true;
  const toggle = (key: string) => {
    const { [key]: folded, ...rest } = view.collapsedBoards;
    setFolds(folded === true ? rest : { ...rest, [key]: true });
  };
  const anyOpen = sections.some((section) => !collapsed(sectionKey(section)));
  const foldAll = () => setFolds(anyOpen ? { ...view.collapsedBoards, ...Object.fromEntries(sections.map((section) => [sectionKey(section), true])) } : {});
  const archivedLabel = view.showArchived ? "Hide archived threads" : "Show archived threads";

  const store = () => useAppStore.getState();
  const target = steady?.thread ?? null;
  const targetUnread = target !== null && unread(target);
  const change = async (archive: boolean, thread: ThreadSummary) => {
    await (archive ? store().archiveThread(thread.leafCardId) : store().restoreThread(thread.leafCardId));
    onChanged();
  };

  return (
    <div className="flex w-80 shrink-0 flex-col border-r border-border">
      <div className="flex items-center gap-1 border-b border-border p-2">
        <Input
          data-testid="threads-filter"
          aria-label="Filter threads"
          placeholder="Filter threads"
          className="h-8 min-w-0 flex-1 text-sm md:text-sm"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <BarButton
          label={archivedLabel}
          testId="threads-show-archived"
          icon={Archive}
          pressed={view.showArchived}
          onClick={() => store().setSettings({ threads: { ...view, showArchived: !view.showArchived } })}
        />
        <BarButton
          label="Mark all as read"
          testId="threads-mark-all-read"
          icon={CheckCheck}
          disabled={unreadIds.length === 0}
          onClick={() => void store().markThreadsRead(unreadIds)}
        />
        <BarButton
          label={anyOpen ? "Collapse all" : "Expand all"}
          testId="threads-fold-all"
          icon={anyOpen ? ChevronsDownUp : ChevronsUpDown}
          disabled={filtering || sections.length === 0}
          onClick={foldAll}
        />
        <BarButton
          label="Refresh the threads"
          testId="threads-refresh"
          icon={RefreshCw}
          disabled={busy}
          iconClassName={busy ? "motion-safe:animate-spin" : undefined}
          onClick={onRefresh}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error !== null && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}
        {threads === null
          ? error === null && <p className="px-4 py-3 text-sm text-muted-foreground">Loading the threads...</p>
          : shown.length === 0 && (
              <p data-testid="threads-empty" className="px-4 py-3 text-sm text-muted-foreground">
                {threads.length === 0 ? "No threads in the last 14 days." : filtering ? "No thread matches the filter." : "All the threads are archived."}
              </p>
            )}
        <ThreadRows
          sections={sections}
          now={now}
          selectedId={selectedId}
          onOpen={onOpen}
          collapsed={collapsed}
          onToggle={toggle}
          unread={unread}
          onMenu={(thread, at) => setMenu({ ...at, thread })}
          onNewThread={onNewThread}
        />
      </div>
      <MenuShell
        open={menu !== null}
        onOpenChange={(open) => {
          if (!open) setMenu(null);
        }}
        steady={steady}
        testId="thread-menu"
        widthClass="w-52 whitespace-nowrap"
      >
        {target !== null && (
          <>
            {targetUnread ? (
              <DropdownMenuItem data-testid="thread-menu-read" onSelect={() => void store().markThreadRead(target.rootCardId)}>
                <MailOpen />
                Mark as read
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem data-testid="thread-menu-unread" onSelect={() => void store().markThreadUnread(target.rootCardId)}>
                <Mail />
                Mark as unread
              </DropdownMenuItem>
            )}
            <DropdownMenuItem data-testid="thread-menu-show" onSelect={() => void store().openCard(target.leafCardId)}>
              <Monitor />
              Show on board
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="thread-menu-export-md" onSelect={() => void store().exportThread(target.leafCardId, "md")}>
              <FileDown />
              Export as Markdown
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="thread-menu-export-org" onSelect={() => void store().exportThread(target.leafCardId, "org")}>
              <FileDown />
              Export as Org
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {target.archived ? (
              <DropdownMenuItem data-testid="thread-menu-restore" onSelect={() => void change(false, target)}>
                <ArchiveRestore />
                Restore thread
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem data-testid="thread-menu-archive" onSelect={() => void change(true, target)}>
                <Archive />
                Archive thread
              </DropdownMenuItem>
            )}
          </>
        )}
      </MenuShell>
    </div>
  );
}
