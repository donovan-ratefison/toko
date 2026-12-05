// Rich agent select (change herdr-round-4, H33): the agent picker of the send dialog. Two lines per agent, a search
// field, groups by host, blocked agents disabled, and the queue size of each agent. Change toko-el-parity: in the send
// dialog, a group Recent first (the last Herdr 2 terminals of a send) and the ready agents first in each group.
import { useState } from "react";
import { ChevronDown, History, Laptop, Server } from "lucide-react";
import { useAppStore } from "@/app/store";
import { LOCAL_HOST_ID, type HerdrPane } from "@/domain/herdr";
import { paneQueue } from "@/herdr/queue";
import { groupPanes, hostLabel, listedHostIds, paneMatches, paneName, shortPath } from "@/herdr/view";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { paneState, StatusChip, StatusDot } from "./status";

interface AgentOption {
  hostId: string;
  pane: HerdrPane;
  /** Line 2: "<host> · <workspace> / <tab> · <folder>". */
  detail: string;
}

/** The two lines of an agent: state dot, kind, name, queue size and state chip; then host, place and folder. */
function AgentLines({ option }: { option: AgentOption }) {
  const { hostId, pane, detail } = option;
  const state = paneState(pane);
  const name = paneName(pane);
  const queued = useAppStore((store) => paneQueue(store.herdrQueue, hostId, pane.id).length);
  return (
    <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5 text-left">
      <span className="flex min-w-0 items-center gap-2 text-[13px]">
        <StatusDot state={state} />
        <span className="min-w-0 truncate font-medium">{pane.agent}</span>
        {name !== pane.agent && <span className="min-w-0 shrink-[4] truncate text-muted-foreground">{name}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {queued > 0 && (
            <span data-testid="agent-select-queued" className="whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
              {queued} queued
            </span>
          )}
          <StatusChip state={state} />
        </span>
      </span>
      <span className="truncate pl-4 text-[11px] text-muted-foreground">{detail}</span>
    </span>
  );
}

/** Key of the group Recent in the sections. A host id never has this form. */
const RECENT_GROUP = "@recent";

/** Ready agents (idle, done) first, the order kept inside each part. */
function readyFirst(options: AgentOption[]): AgentOption[] {
  const ready = (option: AgentOption) => option.pane.status === "idle" || option.pane.status === "done";
  return [...options.filter(ready), ...options.filter((option) => !ready(option))];
}

/** The agent select. value: the chosen agent; a gone agent shows "Pick an agent". testId goes on the trigger;
 * the search field is `${testId}-search` and each row `${testId}-item` (with data-host-id and data-pane-id).
 * recent: ids "<host id>:<pane id>", newest first. Given (send dialog): a group Recent first with these agents,
 * which then do not show in their host group, and the ready agents first in each group. */
export function AgentSelect({
  id,
  testId,
  hostId,
  paneId,
  onChange,
  autoFocus = false,
  recent,
}: {
  id: string;
  testId: string;
  hostId: string;
  paneId: string;
  onChange(hostId: string, paneId: string): void;
  autoFocus?: boolean;
  recent?: string[];
}) {
  const settings = useAppStore((state) => state.settings.herdr);
  const hosts = useAppStore((state) => state.herdrHosts);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // Per host: null when it is not live, else its agents that match the search.
  const sections: { hostId: string; label: string; options: AgentOption[] | null }[] = [];
  let selected: AgentOption | null = null;
  let count = 0;
  for (const itemHostId of listedHostIds(settings, hosts)) {
    const label = hostLabel(itemHostId, settings);
    const host = hosts[itemHostId];
    if (host?.kind !== "live") {
      sections.push({ hostId: itemHostId, label, options: null });
      continue;
    }
    const options: AgentOption[] = [];
    for (const { workspace, tab, panes } of groupPanes(host.snapshot)) {
      for (const pane of panes) {
        if (pane.agent === null) continue;
        count += 1;
        const folder = pane.cwd === "" ? "" : ` · ${shortPath(pane.cwd)}`;
        const option = { hostId: itemHostId, pane, detail: `${label} · ${workspace.label} / ${tab.label}${folder}` };
        if (itemHostId === hostId && pane.id === paneId) selected = option;
        if (paneMatches(pane, option.detail, search)) options.push(option);
      }
    }
    sections.push({ hostId: itemHostId, label, options });
  }
  const recentOptions: AgentOption[] = [];
  if (recent !== undefined) {
    for (const key of recent) {
      for (const section of sections) {
        const index = section.options?.findIndex((option) => `${option.hostId}:${option.pane.id}` === key) ?? -1;
        if (index >= 0) recentOptions.push(...(section.options?.splice(index, 1) ?? []));
      }
    }
    sections.unshift({ hostId: RECENT_GROUP, label: "Recent", options: readyFirst(recentOptions) });
    for (const section of sections) if (section.options !== null) section.options = readyFirst(section.options);
  }
  const shown = sections.reduce((sum, section) => sum + (section.options?.length ?? 0), 0);
  const setOpenAndReset = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };
  return (
    // Modal: the list scrolls with the wheel inside the dialog.
    <Popover modal open={open} onOpenChange={setOpenAndReset}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          data-testid={testId}
          autoFocus={autoFocus}
          className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-transparent px-2.5 py-1.5 text-left shadow-xs outline-none transition-[color,box-shadow] hover:bg-accent/40 focus-visible:border-muted-foreground/50 focus-visible:ring-[3px] focus-visible:ring-muted-foreground/15 dark:bg-input/30"
        >
          {selected === null ? (
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">Pick an agent</span>
          ) : (
            <AgentLines option={selected} />
          )}
          <ChevronDown aria-hidden className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false} defaultValue={selected === null ? undefined : `${hostId}:${paneId}`}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder="Search agents..."
            aria-label="Search agents"
            data-testid={`${testId}-search`}
          />
          <CommandList className="max-h-72">
            {sections.map((section) => {
              if (section.options === null) {
                return (
                  <CommandItem key={section.hostId} value={`unreachable:${section.hostId}`} disabled data-testid={`${testId}-unreachable`}>
                    <span className="min-w-0 truncate">{section.label} · not reachable</span>
                  </CommandItem>
                );
              }
              if (section.options.length === 0) return null;
              const HostIcon = section.hostId === RECENT_GROUP ? History : section.hostId === LOCAL_HOST_ID ? Laptop : Server;
              return (
                <CommandGroup
                  key={section.hostId}
                  heading={
                    <span className="flex min-w-0 items-center gap-1.5">
                      <HostIcon aria-hidden className="size-3 shrink-0" />
                      <span className="min-w-0 truncate">{section.label}</span>
                    </span>
                  }
                >
                  {section.options.map((option) => (
                    <CommandItem
                      key={option.pane.id}
                      value={`${option.hostId}:${option.pane.id}`}
                      data-testid={`${testId}-item`}
                      data-host-id={option.hostId}
                      data-pane-id={option.pane.id}
                      disabled={option.pane.status === "blocked"}
                      onSelect={() => {
                        onChange(option.hostId, option.pane.id);
                        setOpenAndReset(false);
                      }}
                      className="py-1.5"
                    >
                      <AgentLines option={option} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
            {count === 0 ? (
              <p data-testid={`${testId}-empty`} className="px-2 py-1.5 text-sm text-muted-foreground">
                No agents running
              </p>
            ) : (
              shown === 0 && (
                <p data-testid={`${testId}-no-match`} className="px-2 py-1.5 text-sm text-muted-foreground">
                  No match
                </p>
              )
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
