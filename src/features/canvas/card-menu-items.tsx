// Items of the card context menu, in groups (design 8.7, feedback-1 6.6, menu option A).
// Entries that do not apply are hidden, not disabled. A submenu with no entry is hidden.
import { Fragment, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Bot,
  ClipboardCopy,
  CopyPlus,
  FileDown,
  Focus,
  Forward,
  Laptop,
  Layers,
  MessagesSquare,
  MonitorUp,
  Pencil,
  Reply,
  Send,
  Server,
  SquarePlus,
  SquareTerminal,
  Terminal,
} from "lucide-react";
import { canOpenInTerminal } from "@/app/actions/direct-terminal";
import { canCollapseChain, chainSizeOf, featureOn } from "@/app/selectors";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/app/store";
import { RobotFace } from "@/features/dock/RobotFace";
import { LOCAL_HOST_ID } from "@/domain/herdr";
import { paneTitle } from "@/features/herdr/HerdrSidebarBody";
import { StatusDot as PaneDot, paneState } from "@/features/herdr/status";
import { useHerdrAvailable } from "@/features/herdr/use-herdr-available";
import { defaultAgent } from "@/herdr/default-agent";
import { replySendOf } from "@/herdr/thread";
import { groupPanes, hostLabel, listedHostIds, paneMatches } from "@/herdr/view";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import {
  HighlightSubmenu,
  LIST_CLASS,
  MenuSearch,
  NoMatch,
  ReminderSubmenu,
  SectionLabel,
  Shortcut,
  StatusSubmenu,
  TagSubmenu,
  matches,
  type MenuTarget,
} from "./menu-parts";
import { MoveSubmenu, type MoveDestination } from "./move-copy";

interface ItemsProps {
  cardIds: string[];
  onDone(): void;
}

/** A row of menu items. The up and down arrows go through each item; the left and right arrows move in the row. */
function MenuRow({ testId, children }: { testId: string; children: ReactNode }) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const index = items.findIndex((item) => item === document.activeElement);
    const next = items[index + (event.key === "ArrowRight" ? 1 : -1)];
    if (index === -1 || next === undefined) return;
    event.preventDefault();
    next.focus();
  };
  return (
    <div role="group" data-testid={testId} className="flex items-center gap-1" onKeyDown={move}>
      {children}
    </div>
  );
}

/** A button of a menu row. With a shortcut, a tooltip shows the label and the shortcut. */
function RowItem({
  label,
  keys,
  icon,
  testId,
  variant,
  onSelect,
  onDone,
}: {
  label: string;
  keys?: string[];
  icon?: ReactNode;
  testId: string;
  variant?: "destructive";
  onSelect(): void;
  onDone(): void;
}) {
  const item = (
    <DropdownMenuItem
      data-testid={testId}
      aria-label={label}
      variant={variant}
      className="h-8 flex-1 justify-center"
      onSelect={() => {
        onSelect();
        onDone();
      }}
    >
      {icon ?? label}
    </DropdownMenuItem>
  );
  if (keys === undefined) return item;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      {/* The tooltip is the top layer: its Escape also closes the menu. */}
      <TooltipContent className="flex items-center gap-2" onEscapeKeyDown={onDone}>
        {label}
        <Shortcut keys={keys} />
      </TooltipContent>
    </Tooltip>
  );
}

/** Edit, Focus mode (one card only), Duplicate, Copy. */
function QuickBar({ cardIds, onDone }: ItemsProps) {
  const copyFormat = useAppStore((state) => state.settings.copyFormat);
  const single = cardIds.length === 1 ? cardIds[0] : undefined;
  return (
    <MenuRow testId="menu-quick-bar">
      {single !== undefined && (
        <>
          <RowItem
            label="Edit"
            keys={["Enter"]}
            icon={<Pencil aria-hidden />}
            testId="menu-edit"
            onDone={onDone}
            onSelect={() => {
              useAppStore.getState().openInspector(single);
              window.dispatchEvent(new CustomEvent("toko:focus-editor"));
            }}
          />
          <RowItem
            label="Focus mode"
            keys={["F"]}
            icon={<Focus aria-hidden />}
            testId="menu-focus"
            onDone={onDone}
            onSelect={() => void useAppStore.getState().openFocus(single)}
          />
        </>
      )}
      <RowItem
        label="Duplicate"
        keys={["Ctrl", "D"]}
        icon={<CopyPlus aria-hidden />}
        testId="menu-duplicate"
        onDone={onDone}
        onSelect={() => void useAppStore.getState().duplicateCards(cardIds)}
      />
      <RowItem
        label={copyFormat === "markdown" ? "Copy as Markdown" : "Copy as plain text"}
        keys={["Ctrl", "Shift", "C"]}
        icon={<ClipboardCopy aria-hidden />}
        testId="menu-copy"
        onDone={onDone}
        onSelect={() => void useAppStore.getState().copyCards(cardIds)}
      />
    </MenuRow>
  );
}

/** The visible sections, with a separator between two sections. */
function withSeparators(sections: (ReactNode | false)[]): ReactNode {
  return sections
    .filter((section) => section !== false)
    .map((section, index) => (
      <Fragment key={index}>
        {index > 0 && <DropdownMenuSeparator />}
        {section}
      </Fragment>
    ));
}

/** Send to agent...: opens the send dialog on the default agent (change herdr-round-4, H33). Disabled without one. */
function SendToAgentItem({ cardId, onDone }: { cardId: string; onDone(): void }) {
  // useShallow: defaultAgent builds a new object on each read.
  const target = useAppStore(useShallow((state) => defaultAgent(state, cardId)));
  return (
    <DropdownMenuItem
      data-testid="menu-send-to-agent"
      disabled={target === null}
      onSelect={() => {
        if (target === null) return;
        useAppStore.getState().requestSendToPane(cardId, target.hostId, target.paneId, { confirm: true });
        onDone();
      }}
    >
      <Send aria-hidden />
      {target === null ? "No agent available" : "Send to agent..."}
    </DropdownMenuItem>
  );
}

/** Start conversation: opens the Threads view on the thread of the card, else on a new thread with the card. Disabled
 * without an agent, as Send to agent... */
function StartConversationItem({ cardId, onDone }: { cardId: string; onDone(): void }) {
  const available = useAppStore((state) => defaultAgent(state, cardId) !== null);
  return (
    <DropdownMenuItem
      data-testid="menu-start-conversation"
      disabled={!available}
      onSelect={() => {
        void useAppStore.getState().startConversation(cardId);
        onDone();
      }}
    >
      <MessagesSquare aria-hidden />
      Start conversation
    </DropdownMenuItem>
  );
}

/** Run in terminal section: a search, then the plain terminals of each host, by host and workspace (design 5.5, change
 * herdr-round-2 P5). A host that is not live shows as not reachable. Plain items: the list stays on the second level. */
function TerminalItems({ cardId, onDone }: { cardId: string; onDone(): void }) {
  const settings = useAppStore((state) => state.settings.herdr);
  const hosts = useAppStore((state) => state.herdrHosts);
  const [query, setQuery] = useState("");
  let count = 0;
  for (const host of Object.values(hosts)) {
    if (host.kind === "live") count += host.snapshot.panes.filter((pane) => pane.agent === null).length;
  }
  const groups = listedHostIds(settings, hosts).map((hostId) => {
    const label = hostLabel(hostId, settings);
    const host = hosts[hostId];
    if (host?.kind !== "live") {
      return (
        <DropdownMenuItem key={hostId} disabled data-testid="menu-run-in-terminal-unreachable">
          {label} · not reachable
        </DropdownMenuItem>
      );
    }
    const HostIcon = hostId === LOCAL_HOST_ID ? Laptop : Server;
    const workspaces: { id: string; label: string; rows: ReactNode[] }[] = [];
    for (const { workspace, tab, panes } of groupPanes(host.snapshot)) {
      const place = `${workspace.label} / ${tab.label}`;
      for (const pane of panes.filter((item) => item.agent === null && paneMatches(item, place, query))) {
        const { kind, name } = paneTitle(pane);
        const row = (
          <DropdownMenuItem
            key={pane.id}
            data-testid="menu-run-in-terminal-item"
            data-pane-id={pane.id}
            data-host-id={hostId}
            onSelect={() => {
              useAppStore.getState().requestSendToPane(cardId, hostId, pane.id);
              onDone();
            }}
          >
            <PaneDot state={paneState(pane)} />
            <span className="min-w-0 truncate font-medium">{kind}</span>
            {name !== "" && <span className="min-w-0 shrink-[4] truncate text-muted-foreground">{name}</span>}
            <span className="ml-auto min-w-0 max-w-[45%] shrink-0 truncate pl-2 text-xs text-muted-foreground">{tab.label}</span>
          </DropdownMenuItem>
        );
        const last = workspaces.at(-1);
        if (last?.id === workspace.id) last.rows.push(row);
        else workspaces.push({ id: workspace.id, label: workspace.label, rows: [row] });
      }
    }
    return workspaces.map((workspace) => (
      <Fragment key={`${hostId}:${workspace.id}`}>
        <DropdownMenuLabel className="flex min-w-0 items-center gap-1.5 py-1 text-xs font-normal text-muted-foreground">
          <HostIcon aria-hidden className="size-3 shrink-0" />
          <span className="min-w-0 truncate">
            {label} · {workspace.label}
          </span>
        </DropdownMenuLabel>
        {workspace.rows}
      </Fragment>
    ));
  });
  return (
    <>
      <SectionLabel testId="menu-run-in-terminal">
        <span className="flex items-center gap-2">
          <Terminal aria-hidden className="size-3.5" />
          Run in terminal
        </span>
      </SectionLabel>
      {count > 0 && <MenuSearch value={query} onChange={setQuery} placeholder="Search terminals..." testId="menu-run-in-terminal-search" />}
      <div className={LIST_CLASS}>
        {groups}
        {count === 0 ? (
          <p data-testid="menu-run-in-terminal-empty" className="px-2 py-1.5 text-sm text-muted-foreground">
            No terminals open
          </p>
        ) : (
          !groups.some((group) => Array.isArray(group) && group.length > 0) && <NoMatch />
        )}
      </div>
    </>
  );
}

/** Herdr: New agent from card (with a live host) first, Reply and Hand off (a reply card only, P9), Open in terminal (a
 * reply of a direct agent), then the Run in terminal section. */
function HerdrSubmenu({ cardId, onDone }: { cardId: string; onDone(): void }) {
  const anyLive = useAppStore((state) => Object.values(state.herdrHosts).some((host) => host.kind === "live"));
  const isReply = useAppStore((state) => replySendOf(state.cardSendsByPane, cardId) !== null);
  // Change toko-el-parity: the send of a reply of a direct agent with a session.
  const terminalSendId = useAppStore((state) => {
    const send = replySendOf(state.cardSendsByPane, cardId);
    return send !== null && canOpenInTerminal(send) ? send.id : null;
  });
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-herdr">
        <SquareTerminal aria-hidden />
        Herdr
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-72">
        {withSeparators([
          (isReply || anyLive) && (
            <>
              {anyLive && (
                <DropdownMenuItem
                  data-testid="menu-new-agent"
                  onSelect={() => {
                    useAppStore.getState().requestNewAgent(cardId);
                    onDone();
                  }}
                >
                  <SquarePlus aria-hidden />
                  New agent from card...
                </DropdownMenuItem>
              )}
              {isReply && (
                <DropdownMenuItem
                  data-testid="menu-reply"
                  onSelect={() => {
                    void useAppStore.getState().replyToCard(cardId);
                    onDone();
                  }}
                >
                  <Reply aria-hidden />
                  Reply
                </DropdownMenuItem>
              )}
              {isReply && (
                <DropdownMenuItem
                  data-testid="menu-hand-off"
                  onSelect={() => {
                    void useAppStore.getState().handOffCard(cardId);
                    onDone();
                  }}
                >
                  <Forward aria-hidden />
                  Hand off to another agent...
                </DropdownMenuItem>
              )}
              {terminalSendId !== null && (
                <DropdownMenuItem
                  data-testid="menu-open-terminal"
                  onSelect={() => {
                    void useAppStore.getState().openInTerminal(terminalSendId);
                    onDone();
                  }}
                >
                  <Terminal aria-hidden />
                  Open in terminal
                </DropdownMenuItem>
              )}
            </>
          ),
          <TerminalItems key="terminals" cardId={cardId} onDone={onDone} />,
        ])}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Entries of the Robots submenu that apply (change bots-openrouter). Feed to bot: a docked bot of the board.
 * Morph into bot: one prompt card that is not a bot. Merge: several cards. */
function useRobotChoices(cardIds: string[]) {
  // Robots feature off (change feature-switches): no Feed to bot, no Morph into bot. Merge stays.
  const robotsOn = useAppStore((state) => featureOn(state, "robots"));
  const robots = useAppStore((state) => state.robots);
  const dockItems = useAppStore((state) => state.dockItems);
  const morphId = cardIds.length === 1 ? cardIds[0] : undefined;
  const kind = useAppStore((state) => (morphId === undefined ? undefined : state.cards[morphId]?.kind));
  const docked = dockItems
    .map((item) => robots.find((robot) => robot.robot.cardId === item.cardId))
    .filter((robot) => robot !== undefined);
  const morph = robotsOn && morphId !== undefined && kind === "prompt" && !robots.some((item) => item.robot.cardId === morphId);
  return { docked: robotsOn && cardIds.length > 0 ? docked : [], morphId: morph ? morphId : undefined, merge: cardIds.length > 1 };
}

/** Robots: Morph into bot first, Merge, then the Feed to bot section with a search. */
function RobotsSubmenu({ cardIds, choices, onDone }: ItemsProps & { choices: ReturnType<typeof useRobotChoices> }) {
  const { docked, morphId, merge } = choices;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="menu-robots">
        <Bot aria-hidden />
        Robots
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {withSeparators([
          (morphId !== undefined || merge) && (
            <>
              {morphId !== undefined && (
                <DropdownMenuItem
                  data-testid="menu-morph"
                  onSelect={() => {
                    useAppStore.getState().openMorph(morphId);
                    onDone();
                  }}
                >
                  Morph into bot
                </DropdownMenuItem>
              )}
              {merge && (
                <DropdownMenuItem
                  data-testid="menu-merge"
                  onSelect={() => {
                    void useAppStore.getState().openMerge(cardIds);
                    onDone();
                  }}
                >
                  Merge
                  <Shortcut keys={["M"]} />
                </DropdownMenuItem>
              )}
            </>
          ),
          docked.length > 0 && <FeedItems key="feed" cardIds={cardIds} docked={docked} onDone={onDone} />,
        ])}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** Feed to bot section: a search, then the docked bots of the board (change bots-openrouter). */
function FeedItems({ cardIds, docked, onDone }: ItemsProps & { docked: ReturnType<typeof useRobotChoices>["docked"] }) {
  const [query, setQuery] = useState("");
  const shown = docked.filter((robot) => matches(robot.title, query));
  return (
    <>
      <SectionLabel testId="menu-feed-to-bot">Feed to bot</SectionLabel>
      <MenuSearch value={query} onChange={setQuery} placeholder="Search bots..." testId="menu-feed-to-bot-search" />
      <div className={LIST_CLASS}>
        {shown.map((robot) => (
          <DropdownMenuItem
            key={robot.robot.cardId}
            data-testid="menu-feed-to-bot-item"
            onSelect={() => {
              void useAppStore.getState().requestRobotRun(robot.robot.cardId, cardIds);
              onDone();
            }}
          >
            <RobotFace face={robot.robot.face} size="sm" className="mr-1" />
            {robot.title}
          </DropdownMenuItem>
        ))}
        {shown.length === 0 && <NoMatch />}
      </div>
    </>
  );
}

/** Collapse chain (change card-stacks, mockup S1): one card with an arrow; the count of the cards the stack takes. */
function CollapseChainItem({ cardId, onDone }: { cardId: string; onDone(): void }) {
  return (
    <DropdownMenuItem
      data-testid="menu-collapse-chain"
      onSelect={() => {
        void useAppStore.getState().collapseChain(cardId);
        onDone();
      }}
    >
      <Layers aria-hidden />
      Collapse chain
      <span className="ml-auto text-xs tabular-nums text-muted-foreground">{chainSizeOf(useAppStore.getState(), cardId)} cards</span>
    </DropdownMenuItem>
  );
}

/** Send to agent, Start conversation and Herdr (one card, Herdr available, design 5.5), Robots, Link cards (two cards), Collapse chain. */
function ActionItems({ cardIds, onDone }: ItemsProps) {
  const available = useHerdrAvailable();
  const herdrCard = available && cardIds.length === 1 ? cardIds[0] : undefined;
  const [from, to] = cardIds;
  const link = cardIds.length === 2 && from !== undefined && to !== undefined;
  const choices = useRobotChoices(cardIds);
  const robots = choices.docked.length > 0 || choices.morphId !== undefined || choices.merge;
  const chainCard = cardIds.length === 1 ? cardIds[0] : undefined;
  const collapse = useAppStore((state) => chainCard !== undefined && canCollapseChain(state, chainCard));
  if (herdrCard === undefined && !robots && !link && !collapse) return null;
  return (
    <>
      <DropdownMenuSeparator />
      {herdrCard !== undefined && (
        <>
          <SendToAgentItem cardId={herdrCard} onDone={onDone} />
          <StartConversationItem cardId={herdrCard} onDone={onDone} />
          <HerdrSubmenu cardId={herdrCard} onDone={onDone} />
        </>
      )}
      {robots && <RobotsSubmenu cardIds={cardIds} choices={choices} onDone={onDone} />}
      {link && (
        // Keyboard path to a link: select two cards, then Link cards.
        <DropdownMenuItem
          data-testid="menu-link"
          onSelect={() => {
            void useAppStore.getState().linkCards(from, to);
            onDone();
          }}
        >
          Link cards
        </DropdownMenuItem>
      )}
      {collapse && chainCard !== undefined && <CollapseChainItem cardId={chainCard} onDone={onDone} />}
    </>
  );
}

/** Send to computer (one row per SSH host of Settings > Herdr), then Export cards... (change card-transfer). No live
 * Herdr server is needed: the send writes a file over SSH, an unreachable host keeps the send in the outbox. */
function TransferItems({ cardIds, onDone }: ItemsProps) {
  const hosts = useAppStore((state) => state.settings.herdr.remoteHosts);
  const herdrOn = useAppStore((state) => state.settings.herdr.enabled);
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger data-testid="menu-send-to-computer">
          <MonitorUp aria-hidden />
          Send to computer
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-w-72">
          {hosts.map((host) => (
            <DropdownMenuItem
              key={host.id}
              data-testid="menu-send-to-computer-item"
              data-host-id={host.id}
              onSelect={() => {
                void useAppStore.getState().sendCards(cardIds, host.id);
                onDone();
              }}
            >
              <Server aria-hidden />
              <span className="min-w-0 truncate">{host.label}</span>
            </DropdownMenuItem>
          ))}
          {hosts.length === 0 && (
            <DropdownMenuItem disabled data-testid="menu-send-to-computer-empty">
              {herdrOn ? "Add an SSH host in Settings > Herdr" : "Turn on Herdr in Settings > Features to add an SSH host"}
            </DropdownMenuItem>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem
        data-testid="menu-export-cards"
        onSelect={() => {
          void useAppStore.getState().exportCards(cardIds);
          onDone();
        }}
      >
        <FileDown aria-hidden />
        Export cards...
      </DropdownMenuItem>
    </>
  );
}

/** Archive or Restore, then the undoable Delete (design 6.6), on one row. */
function EndRow({ cardIds, placementIds, targets, onDone }: ItemsProps & { placementIds: string[]; targets: MenuTarget[] }) {
  const allArchived = targets.length > 0 && targets.every((card) => card.status === "archived");
  return (
    <MenuRow testId="menu-end-row">
      {allArchived ? (
        <RowItem label="Restore" testId="menu-restore" onDone={onDone} onSelect={() => void useAppStore.getState().restoreCards(cardIds)} />
      ) : (
        <RowItem
          label="Archive"
          keys={["Delete"]}
          testId="menu-archive"
          onDone={onDone}
          onSelect={() => void useAppStore.getState().archiveCards(cardIds)}
        />
      )}
      <RowItem
        label="Delete"
        keys={["Shift", "Delete"]}
        testId="menu-delete"
        variant="destructive"
        onDone={onDone}
        // Asks first: remove from this board, or delete everywhere.
        onSelect={() => useAppStore.getState().requestDelete(cardIds, placementIds)}
      />
    </MenuRow>
  );
}

/** Menu content, in groups: quick bar; status, tags, reminder, highlight; move or copy; agent, Herdr, robots, link;
 * send to computer and export; archive or restore and delete. */
export function CardMenuItems({
  cardIds,
  placementIds,
  targets,
  onOpenCreate,
  onOpenReminder,
  onOpenMove,
  onDone,
}: {
  cardIds: string[];
  placementIds: string[];
  targets: MenuTarget[];
  onOpenCreate(): void;
  onOpenReminder(): void;
  /** A destination of Move or copy: the parent opens the Move or copy? dialog. */
  onOpenMove(destination: MoveDestination): void;
  onDone(): void;
}) {
  return (
    <>
      <QuickBar cardIds={cardIds} onDone={onDone} />
      <DropdownMenuSeparator />
      <StatusSubmenu cardIds={cardIds} targets={targets} />
      <TagSubmenu cardIds={cardIds} targets={targets} onOpenCreate={onOpenCreate} />
      <ReminderSubmenu cardIds={cardIds} targets={targets} onOpenCustom={onOpenReminder} />
      <HighlightSubmenu targets={targets} />
      <MoveSubmenu placementIds={placementIds} onPick={onOpenMove} />
      <ActionItems cardIds={cardIds} onDone={onDone} />
      <DropdownMenuSeparator />
      <TransferItems cardIds={cardIds} onDone={onDone} />
      <DropdownMenuSeparator />
      <EndRow cardIds={cardIds} placementIds={placementIds} targets={targets} onDone={onDone} />
    </>
  );
}
