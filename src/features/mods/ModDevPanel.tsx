// The playground of a view mod (change view-mods): the bridge log, newest first, and test events (fake: true).
import { useState } from "react";
import { Send, Trash2 } from "lucide-react";
import { emitModEvent, themeData } from "@/app/mod-events";
import { useAppStore } from "@/app/store";
import { modEventAllowed, type ModInfo, type ModLogEntry } from "@/domain/mods";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";

interface TestEvent {
  key: string;
  label: string;
  name: string;
  data(): unknown;
}

const TEST_AGENT = { id: "local|test", name: "test-agent" };

/** The test events that this mod can get (its permissions, its commands). */
export function testEvents(mod: ModInfo, boardId: string | null): TestEvent[] {
  const events: TestEvent[] = [
    { key: "agent-blocked", label: "agent.state: blocked", name: "agent.state", data: () => ({ ...TEST_AGENT, state: "blocked", previous: "working" }) },
    { key: "agent-done", label: "agent.done", name: "agent.done", data: () => TEST_AGENT },
    { key: "card-created", label: "card.created", name: "card.created", data: () => ({ id: "test-card", title: "Test card", boardId }) },
    { key: "theme", label: "theme", name: "theme", data: themeData },
  ];
  const [command] = mod.commands;
  if (command !== undefined) events.push({ key: "command", label: `command: ${command.id}`, name: "command", data: () => ({ id: command.id }) });
  return events.filter((event) => modEventAllowed(event.name, mod.permissions));
}

const KIND_CLASS: Record<ModLogEntry["kind"], string> = {
  request: "text-foreground",
  event: "text-muted-foreground",
  error: "text-destructive",
  log: "text-foreground",
};

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function ModDevPanel({ mod, log, onClear }: { mod: ModInfo; log: ModLogEntry[]; onClear(): void }) {
  const boardId = useAppStore((s) => s.board?.id ?? null);
  const events = testEvents(mod, boardId);
  const [picked, setPicked] = useState<string | null>(null);
  const event = events.find((item) => item.key === picked) ?? events[0];

  return (
    <aside data-testid="mod-dev" aria-label="Mod playground" className="flex w-80 max-w-[70%] shrink-0 flex-col border-l border-border">
      <div className="flex flex-col gap-2 border-b border-border p-3">
        <p className="text-xs font-medium">Send test event</p>
        <div className="flex gap-2">
          <Select value={event?.key ?? ""} onValueChange={setPicked} disabled={event === undefined}>
            <SelectTrigger size="sm" data-testid="mod-dev-event" aria-label="Test event" className="min-w-0 flex-1">
              <SelectValue placeholder="No test event" />
            </SelectTrigger>
            <SelectContent>
              {events.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            data-testid="mod-dev-send"
            disabled={event === undefined}
            onClick={() => event !== undefined && emitModEvent({ name: event.name, data: event.data(), modId: mod.id, fake: true })}
          >
            <Send aria-hidden />
            Send
          </Button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-2">
        <p className="text-xs font-medium">Log</p>
        <Button variant="ghost" size="sm" data-testid="mod-dev-clear" disabled={log.length === 0} onClick={onClear}>
          <Trash2 aria-hidden />
          Clear
        </Button>
      </div>
      {log.length === 0 ? (
        <p data-testid="mod-dev-empty" className="px-3 py-2 text-xs text-muted-foreground">
          No message yet. Requests, events, errors and toko.log lines show here.
        </p>
      ) : (
        <ol data-testid="mod-dev-log" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 font-mono text-[11px]">
          {log.map((entry, index) => (
            <li key={log.length - index} className={cn("flex gap-2 border-b border-border/60 py-1", KIND_CLASS[entry.kind])}>
              <span className="shrink-0 text-muted-foreground">{time(entry.at)}</span>
              <span className="shrink-0">{entry.kind}</span>
              <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{entry.text}</span>
              {entry.status !== undefined && <span className={cn("shrink-0", entry.status >= 400 && "text-destructive")}>{entry.status}</span>}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
