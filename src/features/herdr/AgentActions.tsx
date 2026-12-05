// Agent group of the agent menus (change herdr-agent-actions, H50 and H51, mockup S3 and S5): Clear context,
// Compact, Model and Interrupt. Used by the tree menu of the sidebar and by the "..." button of the terminal preview.
import { Check, Cpu, Eraser, FoldVertical, Info, OctagonX } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { HerdrPane } from "@/domain/herdr";
import { DEFAULT_MODELS, agentCommands } from "@/herdr/agent-commands";
import { findPane, isDirectHost } from "@/herdr/view";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { paneState } from "./status";

const NO_MODELS: string[] = [];

const LABEL_CLASS = "px-2 pb-1 pt-2 text-[11px] font-medium text-muted-foreground";

/** True when the pane has the Agent group: an agent kind with commands. */
export function hasAgentActions(pane: HerdrPane | null): boolean {
  return pane !== null && agentCommands(pane.agent) !== null;
}

/** The items of the Agent group. Nothing for a plain terminal or a kind without commands. withLabel: the "Agent"
 * title first (the tree menu has other groups; the preview menu has only this group). */
export function AgentActions({ hostId, pane, withLabel = true }: { hostId: string; pane: HerdrPane; withLabel?: boolean }) {
  // The live pane: the state can change while the menu is open.
  const live = useAppStore((s) => findPane(s.herdrHosts[hostId], pane.id)) ?? pane;
  const recent = useAppStore((s) => (live.agent === null ? undefined : s.settings.herdr.recentModels[live.agent])) ?? NO_MODELS;
  const commands = agentCommands(live.agent);
  if (commands === null || live.agent === null) return null;
  const state = paneState(live);
  const busy = state === "working" || state === "blocked";
  const others = (DEFAULT_MODELS[live.agent] ?? NO_MODELS).filter((name) => !recent.includes(name));
  const store = () => useAppStore.getState();
  // Change direct-agents: a direct agent has no slash commands. Clear context first of a send starts a new session.
  const direct = isDirectHost(hostId);
  const model = (name: string, current: boolean) => (
    <DropdownMenuItem
      key={name}
      data-testid="herdr-menu-model-option"
      aria-current={current || undefined}
      onSelect={() => void store().switchAgentModel(hostId, live.id, name)}
    >
      <span className="min-w-0 truncate font-mono text-xs">{name}</span>
      {current && <Check aria-hidden className="ml-auto size-3.5 text-foreground" />}
    </DropdownMenuItem>
  );
  return (
    <>
      {withLabel && <DropdownMenuLabel className={LABEL_CLASS}>Agent</DropdownMenuLabel>}
      {!direct && (
        <>
          <DropdownMenuItem data-testid="herdr-menu-clear" disabled={busy} onSelect={() => void store().clearAgentContext(hostId, live.id)}>
            <Eraser />
            Clear context
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="herdr-menu-compact" disabled={busy} onSelect={() => void store().compactAgent(hostId, live.id)}>
            <FoldVertical />
            Compact
          </DropdownMenuItem>
        </>
      )}
      {commands.model && !direct && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger
            data-testid="herdr-menu-model"
            disabled={busy}
            className="data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
          >
            <Cpu />
            Model
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent data-testid="herdr-menu-model-list" className="min-w-40">
            {recent.length > 0 && (
              <>
                <DropdownMenuLabel className={LABEL_CLASS}>Recent</DropdownMenuLabel>
                {recent.map((name, index) => model(name, index === 0))}
                <DropdownMenuSeparator />
              </>
            )}
            {others.length > 0 && (
              <>
                {others.map((name) => model(name, false))}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              data-testid="herdr-menu-model-custom"
              onSelect={() => store().requestModelSwitch({ hostId, paneId: live.id })}
            >
              Custom...
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuItem data-testid="herdr-menu-interrupt" disabled={!busy} onSelect={() => void store().interruptAgent(hostId, live.id)}>
        <OctagonX />
        Interrupt
        <DropdownMenuShortcut className="tracking-normal">Esc</DropdownMenuShortcut>
      </DropdownMenuItem>
      {busy && (
        <p data-testid="herdr-menu-agent-busy" className="flex items-center gap-1.5 whitespace-normal px-2 pb-1.5 pt-0.5 text-xs text-muted-foreground">
          <Info aria-hidden className="size-3 shrink-0" />
          {state === "working" ? "The agent is working." : "The agent waits for an answer."}
        </p>
      )}
    </>
  );
}
