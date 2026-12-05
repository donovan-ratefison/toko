// The agent of a thread on the desktop: its avatar on the agent bubbles, and the quick controls of the conversation
// header (Show output, Queue, Show in Herdr, Agent actions).
import { ExternalLink, ListOrdered, MoreHorizontal, ScrollText, type LucideIcon } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { ThreadMessage } from "@/domain/mobile";
import { CARD_SURFACE_CLASS } from "@/features/common/surface-colors";
import { AgentActions, hasAgentActions } from "@/features/herdr/AgentActions";
import { useAgentColor } from "@/features/herdr/agent-color";
import { paneQueue } from "@/herdr/queue";
import { findPane, isHerdr1Host } from "@/herdr/view";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";

const KIND_INITIALS: Record<string, string> = { claude: "Cl", codex: "Cx", pi: "Pi", gemini: "Ge" };

/** "Cl" for claude, else the first two letters with a capital. */
export function agentInitials(kind: string): string {
  return KIND_INITIALS[kind] ?? kind.slice(0, 1).toUpperCase() + kind.slice(1, 2);
}

/** A round 24 px avatar with the initials of the agent kind, on the agent color. Nothing without a known send. */
export function AgentAvatar({ message }: { message: ThreadMessage }) {
  const agent = message.agent;
  const color = useAgentColor(agent?.hostId ?? "", agent?.paneId ?? "");
  if (agent === undefined) return null;
  return (
    <span
      role="img"
      data-testid="thread-agent-avatar"
      title={message.role}
      aria-label={message.role}
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ring-1 ring-inset ring-foreground/10 select-none",
        color === null ? "bg-muted text-foreground" : cn(CARD_SURFACE_CLASS[color], "text-foreground"),
      )}
    >
      {agentInitials(agent.kind ?? message.role)}
    </span>
  );
}

const ACTION_CLASS = "relative size-8 text-muted-foreground";

function HeaderAction({ label, testId, icon: Icon, onClick, badge }: { label: string; testId: string; icon: LucideIcon; onClick(): void; badge?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} data-testid={testId} className={ACTION_CLASS} onClick={onClick}>
          <Icon aria-hidden className="size-4" />
          {badge !== undefined && badge > 0 && (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-medium text-primary-foreground tabular-nums"
            >
              {badge}
            </span>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The quick controls of the agent of the open thread. Nothing when its pane is gone. */
export function AgentControls({ hostId, paneId }: { hostId: string; paneId: string }) {
  const pane = useAppStore((s) => findPane(s.herdrHosts[hostId], paneId));
  const queued = useAppStore((s) => paneQueue(s.herdrQueue, hostId, paneId).length);
  if (pane === null) return null;
  const store = () => useAppStore.getState();
  const queueLabel = queued === 0 ? "Queue" : `Queue (${queued} queued)`;
  return (
    <>
      <HeaderAction label="Show output" testId="thread-agent-output" icon={ScrollText} onClick={() => store().openTerminalPreview(hostId, paneId)} />
      <HeaderAction label={queueLabel} testId="thread-agent-queue" icon={ListOrdered} badge={queued} onClick={() => store().openAgentQueue(hostId, paneId)} />
      {isHerdr1Host(hostId) && (
        <HeaderAction label="Show in Herdr" testId="thread-agent-herdr" icon={ExternalLink} onClick={() => void store().showInHerdr(hostId, paneId)} />
      )}
      {hasAgentActions(pane) && (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Agent actions"
                  data-testid="thread-agent-more"
                  className={cn(ACTION_CLASS, "data-[state=open]:bg-accent data-[state=open]:text-foreground")}
                >
                  <MoreHorizontal aria-hidden className="size-4" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Agent actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="w-52 whitespace-nowrap">
            <AgentActions hostId={hostId} pane={pane} withLabel={false} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
