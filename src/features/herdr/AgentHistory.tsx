// History tab of the terminal preview of an agent (change herdr-round-5, H38, design 2): the sends to this agent,
// newest first, by day, one page at a time.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  CircleHelp,
  CircleX,
  CornerDownRight,
  ExternalLink,
  Eye,
  History,
  LayoutTemplate,
  Link,
  LoaderCircle,
  MessageSquareText,
  PanelBottom,
  PanelTop,
  RotateCw,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { dayKey, timeLabel } from "@/domain/dates";
import type { CardSend, CardSendStatus } from "@/domain/herdr";
import { Button } from "@/ui/button";
import { replyMeta } from "@/herdr/reply";
import { isHerdr1Host } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { CHIP, titleOf, useCards } from "./AgentQueue";
import { REPLY_FLAG_LOOK } from "@/features/threads/thread-parts";
import { RowAction } from "./HerdrTreeMenu";

/** The page size of loadAgentHistory. A full page means that older sends can exist. */
const PAGE = 20;
const TIME = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const SUB = "flex min-w-0 items-center gap-1.5 pl-[18px] text-[11px] text-muted-foreground";

type Filter = "all" | "replied" | "failed";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "replied", label: "Replied" },
  { value: "failed", label: "Failed" },
];

const STATUS: Record<CardSendStatus, { label: string; icon: LucideIcon; className: string }> = {
  replied: { label: "Replied", icon: Check, className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  failed: { label: "Failed", icon: CircleX, className: "bg-red-500/15 text-red-700 dark:text-red-300" },
  stopped: { label: "Stopped", icon: CircleX, className: "bg-muted text-muted-foreground" },
  waiting: { label: "Running", icon: LoaderCircle, className: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  ran: { label: "Ran", icon: Terminal, className: "bg-muted text-muted-foreground" },
  scheduled: { label: "Scheduled", icon: LoaderCircle, className: "bg-muted text-muted-foreground" },
};

/** The chip of a send: a replied send whose reply has the status needs-input or failed gets its own look. */
function statusOf(send: CardSend): { label: string; icon: LucideIcon; className: string } {
  const { status } = replyMeta(send);
  if (status === "done") return STATUS[send.status];
  const { label, chip } = REPLY_FLAG_LOOK[status];
  return { label, icon: status === "failed" ? CircleAlert : CircleHelp, className: chip };
}

/** Segmented control: one pressed button. Shared with the Output tab (Lines, Source). */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  testId,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  testId: string;
  /** Accessible name of the group. */
  label?: string;
}) {
  return (
    <span role={label === undefined ? undefined : "group"} aria-label={label} className="flex rounded-md border border-border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={`${testId}-${option.value}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "whitespace-nowrap rounded px-2 py-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            option.value === value && "bg-accent font-medium text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** A queued send that ended before it started (failed or stopped in the queue): its sentAt is the queue time.
 * ponytail: a started send has the pane text in beforeText (one character once ended, see saveSend); an empty
 * pane would read as not started. */
function neverStarted(send: CardSend): boolean {
  return send.scheduleMode !== null && send.beforeText === "" && send.endedAt !== null;
}

/** The time of the row: the end time of a send that never started, else the send time. */
function rowTime(send: CardSend): string {
  return neverStarted(send) ? (send.endedAt as string) : send.sentAt;
}

/** "6 min", "1 h 5 min", "< 1 min" from sentAt to endedAt. Null when the send has no end time or never started. */
function durationLabel(send: CardSend): string | null {
  if (send.endedAt === null || neverStarted(send)) return null;
  const minutes = Math.round((Date.parse(send.endedAt) - Date.parse(send.sentAt)) / 60_000);
  if (minutes < 1) return "< 1 min";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** "Today", "Yesterday", else the short date ("Oct 18", with the year for another year). */
function dayHeading(iso: string, now: Date): string {
  const key = dayKey(iso);
  if (key === dayKey(now)) return "Today";
  if (key === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return "Yesterday";
  return timeLabel(iso, now);
}

/** Header first, then footer (the order of templateNames). A single name can be either: a neutral icon. */
function templateIcon(names: string[], index: number): { icon: LucideIcon; title: string } {
  if (names.length === 1 || index > 1) return { icon: LayoutTemplate, title: "Template" };
  return index === 0 ? { icon: PanelTop, title: "Header template" } : { icon: PanelBottom, title: "Footer template" };
}

function summaryText(sends: CardSend[], more: boolean): { total: string; rest: string } {
  const count = (status: CardSendStatus) => sends.filter((send) => send.status === status).length;
  const rest = (["replied", "failed", "stopped"] as const)
    .map((status) => ({ status, n: count(status) }))
    .filter(({ n }) => n > 0)
    .map(({ status, n }) => ` · ${n} ${status}`)
    .join("");
  return { total: `${sends.length}${more ? "+" : ""} ${sends.length === 1 && !more ? "send" : "sends"}`, rest };
}

export function AgentHistory({ hostId, paneId, now }: { hostId: string; paneId: string; now: number }) {
  const loadAgentHistory = useAppStore((s) => s.loadAgentHistory);
  const openCard = useAppStore((s) => s.openCard);
  const openReply = useAppStore((s) => s.openReply);
  const requestSendToPane = useAppStore((s) => s.requestSendToPane);
  const showInHerdr = useAppStore((s) => s.showInHerdr);
  // Changes when a send of this pane is new, changes status or gets its reply card: the pages are read again.
  const statusKey = useAppStore((s) =>
    Object.values(s.cardSendsByPane)
      .flat()
      .filter((send) => send.hostId === hostId && send.paneId === paneId)
      .map((send) => `${send.id}:${send.status}:${send.replyCardId}:${send.endedAt}`)
      .sort()
      .join(","),
  );

  const [page, setPage] = useState<{ sends: CardSend[]; more: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  // A newer read makes the older reads stale (first page or Load more).
  const generation = useRef(0);
  // The number of rows shown: a read again keeps the pages loaded with Load more.
  const shown = useRef(0);

  useEffect(() => {
    const current = ++generation.current;
    const limit = Math.max(PAGE, shown.current);
    loadAgentHistory(hostId, paneId, null, limit).then(
      (sends) => {
        if (generation.current !== current) return;
        shown.current = sends.length;
        setPage({ sends, more: sends.length >= limit });
        setError(null);
      },
      (reason: unknown) => {
        if (generation.current === current) setError(errorText(reason));
      },
    );
  }, [loadAgentHistory, hostId, paneId, statusKey]);

  const loadMore = () => {
    const last = page?.sends.at(-1);
    if (last === undefined) return;
    const current = generation.current;
    setLoadingMore(true);
    loadAgentHistory(hostId, paneId, { sentAt: last.sentAt, id: last.id })
      .then(
        (next) => {
          if (generation.current !== current) return;
          setPage((loaded) => {
            if (loaded === null) return loaded;
            shown.current = loaded.sends.length + next.length;
            return { sends: [...loaded.sends, ...next], more: next.length >= PAGE };
          });
        },
        (reason: unknown) => notify(errorText(reason)),
      )
      .finally(() => setLoadingMore(false));
  };

  const sends = useMemo(() => page?.sends ?? [], [page]);
  const cards = useCards(sends.flatMap((send) => (send.replyCardId === null ? [send.cardId] : [send.cardId, send.replyCardId])));
  const days = useMemo(() => {
    const groups: { key: string; label: string; sends: CardSend[] }[] = [];
    for (const send of sends) {
      if (filter !== "all" && send.status !== filter) continue;
      const key = dayKey(rowTime(send));
      const group = groups.at(-1);
      if (group?.key === key) group.sends.push(send);
      else groups.push({ key, label: dayHeading(rowTime(send), new Date(now)), sends: [send] });
    }
    return groups;
  }, [sends, filter, now]);
  const summary = summaryText(sends, page?.more ?? false);

  return (
    <div data-testid="agent-history" className="flex min-h-0 flex-1 flex-col">
      {sends.length > 0 && (
        <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-2 text-[11px]">
          <p data-testid="agent-history-summary" className="min-w-0 truncate text-muted-foreground">
            <span className="font-medium text-foreground">{summary.total}</span>
            {summary.rest}
          </p>
          <span className="ml-auto shrink-0">
            <Segmented<Filter> options={FILTERS} value={filter} onChange={setFilter} testId="agent-history-filter" label="Show" />
          </span>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto p-3">
        {error !== null ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">Can&apos;t read the history. {error}</p>
        ) : page === null ? null : sends.length === 0 ? (
          <div data-testid="agent-history-empty" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
              <History aria-hidden className="size-4 text-muted-foreground" />
            </span>
            <p className="text-xs text-muted-foreground">No sends to this agent yet.</p>
          </div>
        ) : days.length === 0 ? (
          <p className="px-1 py-6 text-center text-xs text-muted-foreground">No sends with this result.</p>
        ) : (
          days.map((day) => (
            <section key={day.key} aria-label={day.label} className="flex flex-col gap-1.5">
              <h3 data-testid="agent-history-day" className="px-1 pb-0.5 pt-2 text-[11px] font-medium text-muted-foreground first:pt-0">
                {day.label}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {day.sends.map((send) => {
                  const status = statusOf(send);
                  // A deleted card: no Open card and no Send again.
                  const card = cards[send.cardId];
                  const title = titleOf(card);
                  const replyCard = send.replyCardId === null ? undefined : cards[send.replyCardId];
                  const duration = durationLabel(send);
                  const time = `${TIME.format(new Date(rowTime(send)))}${duration === null ? "" : ` · ${duration}`}`;
                  return (
                    <li
                      key={send.id}
                      data-testid="agent-history-row"
                      data-send-id={send.id}
                      data-status={send.status}
                      tabIndex={0}
                      aria-label={`${title}, ${status.label}, ${time}`}
                      onClick={(event) => {
                        if (card === undefined || (event.target instanceof Element && event.target.closest("button") !== null)) return;
                        void openCard(send.cardId);
                      }}
                      onKeyDown={(event) => {
                        if (card !== undefined && event.target === event.currentTarget && event.key === "Enter") void openCard(send.cardId);
                      }}
                      className={cn(
                        "group/history relative flex flex-col gap-1 rounded-md border border-border bg-background px-2.5 py-2 outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring",
                        card !== undefined && "cursor-pointer",
                      )}
                    >
                      <div className="flex h-5 min-w-0 items-center gap-2">
                        <span className={cn(CHIP, status.className)}>
                          <status.icon aria-hidden className="size-3" />
                          {status.label}
                        </span>
                        <p className="min-w-0 truncate text-[13px] font-medium">{title}</p>
                        <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{time}</span>
                      </div>
                      {send.status === "failed" && send.error !== null && (
                        <p className={cn(SUB, "text-red-600 dark:text-red-400")}>
                          <CircleAlert aria-hidden className="size-3 shrink-0" />
                          <span className="min-w-0 truncate">{send.error}</span>
                        </p>
                      )}
                      {send.templateNames.length > 0 && (
                        <p className={SUB}>
                          {send.templateNames.map((name, index) => {
                            const { icon: Icon, title: kind } = templateIcon(send.templateNames, index);
                            return (
                              <span key={index} title={kind} className={cn("flex min-w-0 items-center gap-1.5", index > 0 && "ml-1.5")}>
                                <Icon aria-hidden className="size-3 shrink-0" />
                                <span className="min-w-0 truncate">{name}</span>
                              </span>
                            );
                          })}
                        </p>
                      )}
                      {replyCard !== undefined ? (
                        <p className={SUB}>
                          <CornerDownRight aria-hidden className="size-3 shrink-0" />
                          <button
                            type="button"
                            data-testid="agent-history-reply-link"
                            title="Open the reply card"
                            onClick={() => void openCard(replyCard.id)}
                            className="flex min-w-0 items-center gap-1 rounded-sm text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Link aria-hidden className="size-3 shrink-0" />
                            <span className="min-w-0 truncate">{titleOf(replyCard)}</span>
                          </button>
                        </p>
                      ) : (
                        send.status === "replied" && (
                          <p className={SUB}>
                            <MessageSquareText aria-hidden className="size-3 shrink-0" />
                            Reply saved, no reply card
                          </p>
                        )
                      )}
                      <div className="absolute right-1.5 top-1.5 hidden gap-0.5 rounded-md bg-background p-0.5 shadow-sm ring-1 ring-border group-hover/history:flex group-focus-within/history:flex">
                        {card !== undefined && (
                          <RowAction label="Open card" testId="agent-history-open" icon={Eye} onClick={() => void openCard(send.cardId)} />
                        )}
                        {replyCard !== undefined && (
                          <RowAction
                            label="Open reply card"
                            testId="agent-history-open-reply"
                            icon={Link}
                            onClick={() => void openCard(replyCard.id)}
                          />
                        )}
                        {send.replyText !== null && (
                          <RowAction
                            label="Show reply"
                            testId="agent-history-show-reply"
                            icon={MessageSquareText}
                            onClick={() => openReply(send.id)}
                          />
                        )}
                        {card !== undefined && (
                          <RowAction
                            label="Send again"
                            testId="agent-history-send-again"
                            icon={RotateCw}
                            onClick={() => requestSendToPane(send.cardId, hostId, paneId, { confirm: true, directArgs: send.directArgs })}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5">
        <span className="min-w-0 flex-1 truncate whitespace-nowrap text-[11px] text-muted-foreground">
          {sends.length > 0 && (page?.more ? "Older sends" : sends.length === 1 ? "1 send shown." : `All ${sends.length} sends shown.`)}
        </span>
        {page?.more && (
          <Button variant="outline" size="xs" data-testid="agent-history-more" disabled={loadingMore} onClick={loadMore}>
            Load more
          </Button>
        )}
        {/* Herdr 2: the Herdr app owns the layout (change herdr2). A direct agent has no terminal. */}
        {isHerdr1Host(hostId) && (
          <Button variant="outline" size="xs" data-testid="terminal-preview-show" onClick={() => void showInHerdr(hostId, paneId)}>
            <ExternalLink aria-hidden />
            Show in Herdr
          </Button>
        )}
      </div>
    </div>
  );
}
