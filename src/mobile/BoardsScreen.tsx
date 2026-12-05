// Boards: search all the cards, open a board, search in it, add a card to it, and open a card as a conversation.
// The board list and the last cards of the last 10 boards stay on the phone for the offline display.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Inbox, Plus, Search } from "lucide-react";
import { STATUS_LABELS } from "@/domain/card";
import { agoLabel } from "@/domain/dates";
import { MOBILE_LIMITS, type AgentTarget, type BoardsResponse, type CardsResponse, type MobileBoard, type MobileCard } from "@/domain/mobile";
import { StatusDot } from "@/features/common/StatusDot";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Textarea } from "@/ui/textarea";
import { LocalCardItem } from "./CaptureScreen";
import { AgentSelect, isSubmitKey, listOf, Note, RefreshButton, ScreenHeader, Sheet, useDebounced, useLoad } from "./parts";
import { loadBoardCards, loadBoards, saveBoardCards, saveBoards } from "./storage";
import { useMobileStore } from "./store";
import { ThreadView } from "./ThreadsScreen";

const titleOf = (card: MobileCard): string => (card.title.trim() === "" ? "Untitled" : card.title);

function SearchField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label={label} placeholder={label} value={value} className="h-11 pl-9 text-base md:text-base" onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function CardRow({ card, now, onOpen }: { card: MobileCard; now: Date; onOpen(): void }) {
  return (
    <li>
      <button type="button" data-testid="mobile-board-card" className="flex min-h-14 w-full flex-col gap-1 px-4 py-3 text-left active:bg-accent" onClick={onOpen}>
        <span className="flex w-full items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate", card.title.trim() === "" ? "text-muted-foreground italic" : "font-medium")}>{titleOf(card)}</span>
          <time dateTime={card.updatedAt} className="shrink-0 text-xs text-muted-foreground">
            {agoLabel(card.updatedAt, now)}
          </time>
        </span>
        {card.excerpt.trim() !== "" && <span className="line-clamp-2 text-sm break-words text-muted-foreground">{card.excerpt}</span>}
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 pr-1">
            <StatusDot status={card.status} />
            {STATUS_LABELS[card.status]}
          </span>
          {card.tags.map((tag) => (
            <span key={tag.name} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px]">
              <span aria-hidden className={cn("size-1.5 rounded-full", TAG_DOT_CLASS[tag.color])} />
              {tag.name}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}

/** The cards of a search or of a board. empty: the text when the list is empty online. */
function CardList({ cards, busy, offline, empty, onOpen }: { cards: MobileCard[] | null; busy: boolean; offline: string; empty: string; onOpen(card: MobileCard): void }) {
  const now = new Date();
  if (cards === null || cards.length === 0) return <Note>{busy ? "Loading the cards..." : cards === null ? offline : empty}</Note>;
  return (
    <ul className="divide-y divide-border border-b border-border">
      {cards.map((card) => (
        <CardRow key={card.id} card={card} now={now} onOpen={() => onOpen(card)} />
      ))}
    </ul>
  );
}

function AddCardSheet({ board, onClose }: { board: MobileBoard; onClose(): void }) {
  const agents = useMobileStore((s) => s.agents);
  const [body, setBody] = useState("");
  const [target, setTarget] = useState<AgentTarget | undefined>(undefined);

  function save(): void {
    const text = body.trim();
    if (text === "") return;
    useMobileStore.getState().save(text, target, board.id);
    onClose();
  }

  return (
    <Sheet title="Add card" description={`On ${board.name}. The card waits on the phone until Toko is reachable.`}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Textarea
          aria-label="New card"
          autoFocus
          value={body}
          maxLength={MOBILE_LIMITS.maxCardChars}
          placeholder="Write a card"
          className="max-h-[40dvh] min-h-28 text-base md:text-base"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (isSubmitKey(event)) {
              event.preventDefault();
              save();
            }
          }}
        />
        <AgentSelect agents={agents} value={target} onChange={setTarget} noneLabel="No agent: keep on the board" />
        <Button type="submit" className="h-11 text-base" disabled={body.trim() === ""}>
          Save
        </Button>
      </form>
    </Sheet>
  );
}

interface BoardViewProps {
  board: MobileBoard;
  query: string;
  onQuery(value: string): void;
  onBack(): void;
  onOpen(card: MobileCard): void;
}

function BoardView({ board, query, onQuery, onBack, onOpen }: BoardViewProps) {
  const [cached] = useState(() => loadBoardCards(board.id));
  const list = useLoad<CardsResponse>("cards", JSON.stringify({ text: "", boardId: board.id }));
  const search = useDebounced(query.trim());
  const found = useLoad<CardsResponse>("cards", search === "" ? null : JSON.stringify({ text: search, boardId: board.id }));
  const localCards = useMobileStore((s) => s.cards);
  const agents = useMobileStore((s) => s.agents);
  const [adding, setAdding] = useState(false);
  const now = new Date();

  // The cards of this board that are not on the desktop yet.
  const waiting = localCards.filter((card) => card.boardId === board.id && (card.state === "local" || card.state === "error"));

  const cards = listOf(list.data?.cards);
  useEffect(() => {
    if (cards !== null) saveBoardCards(board.id, cards);
  }, [cards, board.id]);

  // A card of this board reached the desktop: load the board again so it shows in the list.
  const { load } = list;
  const lastWaiting = useRef(waiting.length);
  useEffect(() => {
    if (waiting.length < lastWaiting.current) void load();
    lastWaiting.current = waiting.length;
  }, [waiting.length, load]);

  const searching = query.trim() !== "";
  const refresh = searching ? found.refresh : list.refresh;
  const error = searching ? found.error : list.error;

  return (
    <>
      <ScreenHeader
        title={board.name}
        before={
          <Button variant="ghost" size="icon" className="size-11" aria-label="Back to the boards" onClick={onBack}>
            <ArrowLeft aria-hidden className="size-5" />
          </Button>
        }
        actions={<RefreshButton busy={searching ? found.busy : list.busy} label="Refresh the board" onClick={refresh} />}
      />
      <div className="flex shrink-0 items-center gap-2 p-2">
        <SearchField label={`Search in ${board.name}`} value={query} onChange={onQuery} />
        <Button className="h-11 shrink-0" onClick={() => setAdding(true)}>
          <Plus aria-hidden className="size-4" />
          Add card
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {waiting.length > 0 && (
          <section aria-labelledby="board-waiting" className="pb-2">
            <h2 id="board-waiting" className="px-4 py-2 text-sm font-medium text-muted-foreground">
              Cards on this phone
            </h2>
            <ul className="divide-y divide-border border-y border-border">
              {waiting.map((card) => (
                <LocalCardItem key={card.id} card={card} agents={agents} now={now} />
              ))}
            </ul>
          </section>
        )}
        {error !== null && <Note error>{error}</Note>}
        {searching ? (
          <CardList
            cards={listOf(found.data?.cards)}
            busy={found.busy || search !== query.trim()}
            offline="The search is not available offline."
            empty="No cards match."
            onOpen={onOpen}
          />
        ) : (
          <CardList cards={cards ?? cached} busy={list.busy} offline="The cards of this board are not available offline." empty="No cards on this board." onOpen={onOpen} />
        )}
      </div>
      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && <AddCardSheet board={board} onClose={() => setAdding(false)} />}
      </Dialog>
    </>
  );
}

interface BoardListProps {
  query: string;
  onQuery(value: string): void;
  onOpenBoard(board: MobileBoard): void;
  onOpenCard(card: MobileCard): void;
}

function BoardList({ query, onQuery, onOpenBoard, onOpenCard }: BoardListProps) {
  const [cached] = useState(loadBoards);
  const list = useLoad<BoardsResponse>("boards", "{}");
  const search = useDebounced(query.trim());
  const found = useLoad<CardsResponse>("cards", search === "" ? null : JSON.stringify({ text: search }));

  const boards = listOf(list.data?.boards);
  useEffect(() => {
    if (boards !== null) saveBoards(boards);
  }, [boards]);

  const searching = query.trim() !== "";
  const shown = boards ?? cached;
  const error = searching ? found.error : list.error;

  return (
    <>
      <ScreenHeader
        title="Boards"
        actions={<RefreshButton busy={searching ? found.busy : list.busy} label="Refresh the boards" onClick={searching ? found.refresh : list.refresh} />}
      />
      <div className="flex shrink-0 p-2">
        <SearchField label="Search all boards" value={query} onChange={onQuery} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error !== null && <Note error>{error}</Note>}
        {searching ? (
          <CardList
            cards={listOf(found.data?.cards)}
            busy={found.busy || search !== query.trim()}
            offline="The search is not available offline."
            empty="No cards match."
            onOpen={onOpenCard}
          />
        ) : shown.length === 0 ? (
          error === null && <Note>{list.busy ? "Loading the boards..." : boards === null ? "The boards are not available offline." : "No boards."}</Note>
        ) : (
          <ul className="divide-y divide-border border-b border-border">
            {shown.map((board) => (
              <li key={board.id}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-accent" onClick={() => onOpenBoard(board)}>
                  {board.isInbox && <Inbox aria-label="Inbox" className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 truncate font-medium">{board.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {board.cardCount} {board.cardCount === 1 ? "card" : "cards"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export function BoardsScreen() {
  const [board, setBoard] = useState<MobileBoard | null>(null);
  const [card, setCard] = useState<MobileCard | null>(null);
  // The search texts live here: they stay when a card or a board closes.
  const [query, setQuery] = useState("");
  const [boardQuery, setBoardQuery] = useState("");

  if (card !== null) {
    return (
      <ThreadView
        cardId={card.id}
        title={titleOf(card)}
        backLabel={board === null ? "Back to the boards" : "Back to the board"}
        onBack={() => setCard(null)}
        canSend
      />
    );
  }
  if (board !== null) {
    return (
      <BoardView
        board={board}
        query={boardQuery}
        onQuery={setBoardQuery}
        onBack={() => {
          setBoard(null);
          setBoardQuery("");
        }}
        onOpen={setCard}
      />
    );
  }
  return <BoardList query={query} onQuery={setQuery} onOpenBoard={setBoard} onOpenCard={setCard} />;
}
