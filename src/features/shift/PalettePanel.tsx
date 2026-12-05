// Palette of the Shift planner (change shift-planner, task 1.4, SH2 and SH8): three zones. NEW TASK: the
// composer (text, agent, optional hour, the card goes to the default board "Planner", the send to the
// pile, placed at once when an hour is given). CARDS: the search, the Board and Library tabs, the
// "Sent" and "Archived" filter chips (off: those cards stay out of the list), the discreet
// "N×" badge of the cards already planned, and the inline preparation row (agent select with
// "New agent...", optional hour). Each row wears the color of its project, and a hover
// tooltip previews the content of the card (title + start of the body, the pattern of the mention links).
// The reply cards of the agents (tag agent-reply) never join the palette: they are answers, not
// tasks to plan.
// READY TO PLACE: the pile of chips "card · agent", with the same content tooltip. A chip drags
// onto any project band of the timeline; a "New agent..." chip opens the kind/host/folder dialog at
// the drop.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { GripVertical, Plus, Search, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { LOCAL_HOST_ID } from "@/domain/herdr";
import { bodyWithoutAutoTitle, previewText } from "@/domain/card";
import { cn } from "@/lib/utils";
import { Input } from "@/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { colorClass, boardColor } from "./color";
import { NewAgentChipDialog } from "./NewAgentChipDialog";
import { SearchSelect, type Option } from "@/features/herdr/SearchSelect";
import { AGENT_REPLY_TAG } from "@/herdr/queue";
import { hostLabel, isDirectHost, isHcHost } from "@/herdr/view";

/** Agent options of the preparation row and of the composer: every pane with an agent, per host, then
 * "New agent...". */
function agentOptions(): Option[] {
  const state = useAppStore.getState();
  const options: Option[] = [];
  for (const [hostId, host] of Object.entries(state.herdrHosts)) {
    if (host.kind !== "live") continue;
    for (const pane of host.snapshot.panes) {
      if (pane.agent === null) continue;
      // An agent of Herdr 2 says so: "tower (Herdr 2) · /srv/x" (change herdr2).
      const detail = isHcHost(hostId) || isDirectHost(hostId) ? `${hostLabel(hostId, state.settings.herdr)} · ${pane.cwd}` : pane.cwd;
      options.push({ value: `${hostId}|${pane.id}`, label: pane.label ?? pane.agent, detail });
    }
  }
  options.push({ value: "new", label: "New agent..." });
  return options;
}

/** The optional hour "HH:MM" of a preparation or of the composer: today, or tomorrow when the time
 * has passed. Null when the field is empty or malformed. */
function timeToIso(time: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date();
  date.setHours(hours ?? 0, minutes ?? 0, 0, 0);
  if (date.getTime() < Date.now()) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

/** Hover tooltip of a palette row or a pile chip: the title and the start of the body, the same
 * preview as the card links of the mentions (@) (CardLinkPreview, SH8). */
function CardTooltip({ title, excerpt, children }: { title: string; excerpt: string; children: ReactNode }) {
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" className="w-72 p-2.5 text-left">
        <p className="line-clamp-2 text-xs font-medium">{title}</p>
        {excerpt !== "" && <p className="mt-1 line-clamp-4 whitespace-pre-line text-[11px] leading-relaxed text-background/80">{excerpt}</p>}
      </TooltipContent>
    </Tooltip>
  );
}

export function PalettePanel() {
  const cards = useAppStore((s) => s.cards);
  const placements = useAppStore((s) => s.placements);
  const board = useAppStore((s) => s.board);
  const blocks = useAppStore((s) => s.shiftBlocks);
  const prepareShiftSend = useAppStore((s) => s.prepareShiftSend);
  const createShiftTask = useAppStore((s) => s.createShiftTask);
  const setShiftNewAgentDrop = useAppStore((s) => s.setShiftNewAgentDrop);
  const newAgentDrop = useAppStore((s) => s.shiftNewAgentDrop);
  const composerProject = useAppStore((s) => s.shiftComposerProject);
  const setShiftComposerProject = useAppStore((s) => s.setShiftComposerProject);
  // The agent replies (tag agent-reply) are answers, never tasks to plan: they stay out of the palette.
  const replyTagId = useAppStore((s) => s.tags.find((tag) => tag.name === AGENT_REPLY_TAG.name)?.id);
  const cardTags = useAppStore((s) => s.cardTags);

  const [tab, setTab] = useState<"board" | "library">("board");
  const [search, setSearch] = useState("");
  // The small filter chips under the tabs: sent and archived cards stay out until asked (the archived
  // ones were already out; the sent ones join the list only with "Sent").
  const [showSent, setShowSent] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [prepareCardId, setPrepareCardId] = useState<string | null>(null);
  const [agentValue, setAgentValue] = useState("");
  const [time, setTime] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [composerAgent, setComposerAgent] = useState("");
  const [composerTime, setComposerTime] = useState("");
  // The composer shows when opened locally (the button, N) or for a project (the "+" of a header).
  const composerShown = composerOpen || composerProject !== null;

  // N (Shift open, relayed by the page when the palette is unfolded) opens the composer.
  useEffect(() => {
    const open = (): void => setComposerOpen(true);
    window.addEventListener("toko:shift-composer-open", open);
    return () => window.removeEventListener("toko:shift-composer-open", open);
  }, []);

  function closeComposer(): void {
    setComposerOpen(false);
    setComposerText("");
    setComposerAgent("");
    setComposerTime("");
    setShiftComposerProject(null);
  }

  async function submitComposer(): Promise<void> {
    if (composerText.trim() === "") return;
    await createShiftTask({
      text: composerText,
      agent: composerAgent,
      at: timeToIso(composerTime),
      project: composerProject !== null ? { boardId: composerProject.boardId } : null,
    });
    closeComposer();
  }

  // The planned sends of each card: chips of the pile and placed blocks.
  const plannedByCard = useMemo(() => {
    const counts = new Map<string, number>();
    for (const block of blocks) counts.set(block.cardId, (counts.get(block.cardId) ?? 0) + 1);
    return counts;
  }, [blocks]);

  const cardIds = useMemo(() => {
    const query = search.trim().toLowerCase();
    const onBoard = new Set(placements.map((placement) => placement.cardId));
    const byUpdate = (a: { updatedAt: string }, b: { updatedAt: string }): number => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
    const local = Object.values(cards)
      .filter((card) => showArchived || card.archivedAt === null)
      .filter((card) => showSent || card.status !== "sent")
      // The agent replies are answers, never tasks to plan: they stay out of the palette.
      .filter((card) => !(cardTags[card.id] ?? []).includes(replyTagId ?? ""))
      .filter((card) => (tab === "board" ? onBoard.has(card.id) : !onBoard.has(card.id)))
      .filter((card) => query === "" || card.title.toLowerCase().includes(query))
      .sort(byUpdate)
      .map((card) => card.id);
    return local;
  }, [cards, placements, tab, search, showSent, showArchived, replyTagId, cardTags]);

  const pile = useMemo(() => blocks.filter((block) => block.plannedStart === null), [blocks]);

  // The content shown in the tooltip of a row or a chip: title and start of the body. The reply cards
  // carry their excerpt in the search hit; the others read their bodyMd (empty when the card has none).
  function cardViewOf(cardId: string): { title: string; excerpt: string } {
    const local = cards[cardId];
    return {
      title: local?.title ?? "",
      excerpt: local !== undefined && typeof local.bodyMd === "string" ? previewText(bodyWithoutAutoTitle(local), 280) : "",
    };
  }

  function togglePrepare(cardId: string): void {
    setPrepareCardId((current) => (current === cardId ? null : cardId));
    setAgentValue("");
    setTime("");
  }

  async function prepare(cardId: string): Promise<void> {
    if (agentValue === "") return;
    const at = timeToIso(time);
    if (agentValue === "new") {
      // A "New agent..." chip: no lane yet, the drop asks kind, host and folder. The hour of the prepare
      // row does not apply: the block lands only after the dialog.
      await prepareShiftSend(cardId, LOCAL_HOST_ID, `new:${crypto.randomUUID()}`, null);
    } else {
      const [hostId, paneId] = agentValue.split("|");
      if (hostId === undefined || paneId === undefined) return;
      await prepareShiftSend(cardId, hostId, paneId, at);
    }
    setPrepareCardId(null);
    setAgentValue("");
    setTime("");
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col" data-testid="shift-palette-panel">
        {/* NEW TASK: the quick-task composer (D). The card goes to the default board "Planner", the
         * send to the pile, placed at once when an hour is given. */}
        <div className="border-b border-border px-2.5 pt-2.5 pb-2">
          <button
            type="button"
            data-testid="shift-new-task"
            className="flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background text-[11.5px] font-medium shadow-sm hover:bg-accent"
            onClick={() => (composerShown ? closeComposer() : setComposerOpen(true))}
          >
            <Plus className="size-3.5" />
            New task
          </button>
          {composerShown && (
            <div className="mt-1.5 flex flex-col gap-1.5 rounded-lg border border-border bg-muted/50 p-1.5" data-testid="shift-new-task-composer">
              {composerProject !== null && (
                <span className="truncate px-0.5 text-[10.5px] text-muted-foreground">
                  Project: {composerProject.name}
                </span>
              )}
              <textarea
                autoFocus
                value={composerText}
                onChange={(event) => setComposerText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    void submitComposer();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeComposer();
                  }
                }}
                rows={2}
                placeholder="The task... (the first line is the title)"
                aria-label="Text of the new task"
                data-testid="shift-new-task-text"
                className="min-h-[46px] resize-y rounded-md border border-border bg-background px-2 py-1 text-[12px] outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
              />
              <SearchSelect
                id="shift-new-task-agent"
                testId="shift-new-task-agent"
                value={composerAgent}
                options={agentOptions()}
                placeholder="Agent..."
                emptyValue=""
                onChange={setComposerAgent}
              />
              <div className="flex items-center gap-1.5">
                <Input
                  type="time"
                  value={composerTime}
                  onChange={(event) => setComposerTime(event.target.value)}
                  data-testid="shift-new-task-time"
                  className="h-7 flex-1 text-[12px]"
                />
                <button
                  type="button"
                  data-testid="shift-new-task-submit"
                  disabled={composerText.trim() === ""}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium shadow-sm hover:bg-accent disabled:opacity-50"
                  onClick={() => void submitComposer()}
                >
                  <Plus className="size-3" />
                  Create
                </button>
              </div>
            </div>
          )}
        </div>
        {/* CARDS */}
        <div className="flex min-h-0 flex-1 flex-col border-b border-border px-2.5 pt-2.5 pb-2">
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">Cards</span>
            {board !== null && <span className="ml-auto truncate text-[10.5px] text-muted-foreground">{board.name}</span>}
          </div>
          <div className="relative mb-1.5">
            <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search a card..."
              data-testid="shift-palette-search"
              className="h-7 pl-7 text-[12px]"
            />
          </div>
          <div className="flex gap-0.5 rounded-lg border border-border bg-muted p-0.5" data-testid="shift-palette-tabs">
            {(
              [
                { value: "board", label: "Board" },
                { value: "library", label: "Library" },
              ] as const
            ).map((item) => (
              <button
                key={item.value}
                type="button"
                data-testid={`shift-palette-tab-${item.value}`}
                aria-pressed={tab === item.value}
                className={cn(
                  "h-[22px] flex-1 rounded-md text-[11px] font-medium text-muted-foreground",
                  tab === item.value && "bg-background text-foreground shadow-sm",
                )}
                onClick={() => setTab(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {/* The filter chips: sent and archived cards rejoin the list only when active. */}
          <div className="mt-1 flex items-center gap-1" data-testid="shift-palette-filters">
            {(
              [
                { key: "sent", label: "Sent", active: showSent, onToggle: () => setShowSent((value) => !value) },
                { key: "archived", label: "Archived", active: showArchived, onToggle: () => setShowArchived((value) => !value) },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                data-testid={`shift-palette-filter-${chip.key}`}
                aria-pressed={chip.active}
                className={cn(
                  "rounded-full border px-2 py-px text-[10.5px] text-muted-foreground hover:bg-accent",
                  chip.active && "border-foreground/40 bg-accent text-foreground",
                )}
                onClick={chip.onToggle}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto" data-testid="shift-palette-cards">
            {cardIds.length === 0 && <p className="px-1 py-2 text-[11px] text-muted-foreground">No card.</p>}
            {cardIds.map((cardId) => {
              const card = cards[cardId];
              if (card === undefined) return null;
              const count = plannedByCard.get(cardId) ?? 0;
              // The pastille takes the project of the card (its board), not the one of the palette.
              const cardBoardId = placements.find((placement) => placement.cardId === cardId)?.boardId ?? null;
              const view = cardViewOf(cardId);
              return (
                <div key={cardId}>
                  <CardTooltip title={view.title === "" ? "Untitled" : view.title} excerpt={view.excerpt}>
                    <button
                      type="button"
                      data-testid={`shift-palette-card-${cardId}`}
                      className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-accent"
                      onClick={() => togglePrepare(cardId)}
                    >
                      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", colorClass(boardColor(cardBoardId)))} />
                      <span className="min-w-0 flex-1 truncate text-[12px]">{view.title}</span>
                      {count > 0 && (
                        <span
                          data-testid={`shift-card-planned-${cardId}`}
                          className="shrink-0 rounded-full border border-border px-1.5 font-mono text-[10px] tabular-nums text-muted-foreground"
                        >
                          {count}×
                        </span>
                      )}
                    </button>
                  </CardTooltip>
                  {prepareCardId === cardId && (
                    <div className="mb-1 flex flex-col gap-1 rounded-lg border border-border bg-muted/50 p-1.5" data-testid="shift-prepare">
                      <SearchSelect
                        id="shift-prepare-agent"
                        testId="shift-prepare-agent"
                        value={agentValue}
                        options={agentOptions()}
                        placeholder="Agent..."
                        emptyValue=""
                        onChange={setAgentValue}
                      />
                      <div className="flex items-center gap-1.5">
                        {agentValue !== "new" && (
                          <Input
                            type="time"
                            value={time}
                            onChange={(event) => setTime(event.target.value)}
                            data-testid="shift-prepare-time"
                            className="h-7 flex-1 text-[12px]"
                          />
                        )}
                        <button
                          type="button"
                          data-testid="shift-prepare-submit"
                          disabled={agentValue === ""}
                          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium shadow-sm hover:bg-accent disabled:opacity-50"
                          onClick={() => void prepare(cardId)}
                        >
                          <Plus className="size-3" />
                          Prepare
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* READY TO PLACE: pinned at the bottom of the palette, the cards scroll above it. */}
        <div className="flex max-h-[45%] shrink-0 flex-col px-2.5 pt-2 pb-2.5">
          <span className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
            Ready to place{pile.length > 0 ? ` · ${pile.length}` : ""}
          </span>
          <div className="flex flex-col gap-1 overflow-y-auto" data-testid="shift-pile">
            {pile.length === 0 && (
              <p className="px-1 text-[11px] text-muted-foreground">No prepared send. Click a card to prepare a send.</p>
            )}
            {pile.map((chip) => {
              const view = cardViewOf(chip.cardId);
              return (
                <CardTooltip key={chip.id} title={view.title === "" ? chip.name : view.title} excerpt={view.excerpt}>
                  <div
                    draggable
                    data-testid={`shift-chip-${chip.id}`}
                    className="group flex cursor-grab touch-none items-center gap-1.5 rounded-md border border-border bg-background px-1.5 py-1 text-[11.5px] shadow-sm hover:bg-accent active:cursor-grabbing"
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/shift-chip", chip.id);
                      event.dataTransfer.effectAllowed = "move";
                      useAppStore.getState().setShiftChipDrag({ sendId: chip.id, laneId: chip.laneId });
                    }}
                    onDragEnd={() => useAppStore.getState().setShiftChipDrag(null)}
                  >
                    <GripVertical className="size-3 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">
                      {chip.name} <span className="text-muted-foreground">· {chip.agent || chip.hostLabel || "new agent"}</span>
                    </span>
                    <button
                      type="button"
                      title="Cancel the preparation"
                      aria-label="Cancel the preparation"
                      data-testid={`shift-chip-cancel-${chip.id}`}
                      className="hidden shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent group-hover:block"
                      onClick={() => void useAppStore.getState().cancelShiftSend(chip.id)}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                </CardTooltip>
              );
            })}
          </div>
        </div>
      </div>
      {newAgentDrop !== null && (
        <NewAgentChipDialog
          sendId={newAgentDrop.sendId}
          start={newAgentDrop.start}
          onClose={() => setShiftNewAgentDrop(null)}
        />
      )}
    </>
  );
}
