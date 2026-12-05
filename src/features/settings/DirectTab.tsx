// Settings, Direct agents tab (change direct-agents): the agent programs that Toko found on this
// computer, the terminal of Open in terminal (change toko-el-parity), and the saved direct agents with Remove (after a
// confirmation). New agent is in the Agents tab.
import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { useAppStore } from "@/app/store";
import { DIRECT_AGENT_KINDS, DIRECT_HOST_ID, DIRECT_TERMINALS, type DirectAgent, type DirectSettings } from "@/domain/herdr";
import { joinCommand, shortPath } from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { HostStatus } from "./HerdrTab";

export function DirectTab() {
  const herdr = useAppStore((s) => s.settings.herdr);
  const programs = useAppStore((s) => s.herdrDirectPrograms);
  const live = useAppStore((s) => s.herdrHosts[DIRECT_HOST_ID]?.kind === "live");
  const setSettings = useAppStore((s) => s.setSettings);
  const [removing, setRemoving] = useState<DirectAgent | null>(null);
  const { direct } = herdr;
  const setDirect = (patch: Partial<DirectSettings>) => setSettings({ herdr: { ...herdr, direct: { ...direct, ...patch } } });

  // The read of the direct host searches the programs again when one is missing.
  useEffect(() => {
    void useAppStore.getState().refreshHerdr(DIRECT_HOST_ID);
  }, []);

  const remove = (agent: DirectAgent) => {
    setRemoving(null);
    // On: the store stops a run in progress first. Off: no run, the record goes.
    if (live) void useAppStore.getState().changeHerdr(DIRECT_HOST_ID, { kind: "close", level: "pane", id: agent.id });
    else setDirect({ agents: direct.agents.filter((item) => item.id !== agent.id) });
  };

  return (
    <div className="flex flex-col gap-6" data-testid="settings-direct">
      <div>
        <h2 className="text-sm font-medium">Direct agents</h2>
        <p className="text-xs text-muted-foreground">
          Toko runs claude or pi on this computer, one run per send, and puts the reply in a card. No Herdr is necessary.
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">Programs on this computer</h3>
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border text-[13px]">
          {DIRECT_AGENT_KINDS.map((kind) => {
            const path = programs[kind];
            return (
              <div key={kind} data-testid="direct-program-row" data-kind={kind} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{kind}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{path === null ? `${kind} was not found` : shortPath(path)}</p>
                </div>
                <HostStatus text={path === null ? "Not found" : "Found"} tone={path === null ? "warn" : "ok"} />
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Toko looks in PATH, ~/.local/bin, ~/.cargo/bin, /usr/local/bin and /opt/homebrew/bin.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="setting-direct-terminal">Terminal</Label>
          {/* A select item can't have the value "": "auto" is the automatic choice. */}
          <Select value={direct.terminal || "auto"} onValueChange={(value) => setDirect({ terminal: value === "auto" ? "" : value })}>
            <SelectTrigger id="setting-direct-terminal" size="sm" data-testid="setting-direct-terminal" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Automatic</SelectItem>
              {DIRECT_TERMINALS.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Open in terminal continues the conversation of a reply in this terminal. Automatic: $TERMINAL, the system terminal, then the first terminal that Toko finds.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">Agents</h3>
        {direct.agents.length === 0 ? (
          <p data-testid="direct-no-agent" className="text-xs text-muted-foreground">
            No direct agent yet. Add one with New agent on This computer (direct) in the Agents tab.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border text-[13px]">
            {direct.agents.map((agent) => (
              <div key={agent.id} data-testid="direct-agent-row" className="flex items-center gap-3 p-3">
                <Bot aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {agent.name} <span className="font-normal text-muted-foreground">· {agent.kind}</span>
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{agent.cwd}</p>
                  {agent.args.length > 0 && (
                    <p className="truncate font-mono text-[11px] text-muted-foreground" title={joinCommand(agent.args)}>
                      {joinCommand(agent.args)}
                    </p>
                  )}
                </div>
                <Button variant="ghost" size="xs" data-testid="direct-agent-remove" onClick={() => setRemoving(agent)}>
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent data-testid="direct-remove-dialog" className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="truncate">Remove {removing?.name}?</DialogTitle>
            <DialogDescription>Toko deletes this direct agent. A run in progress stops. The cards and the replies stay.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="destructive" data-testid="direct-remove-confirm" onClick={() => removing !== null && remove(removing)}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
