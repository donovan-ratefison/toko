// Settings, Herdr tab (change herdr-integration, design 5.4): hosts, local program and send
// defaults. The alerts are in the Notifications tab.
import { useState } from "react";
import { Ellipsis, Laptop, Plus, Server } from "lucide-react";
import { useAppStore } from "@/app/store";
import { LOCAL_HOST_ID, type HerdrHostState, type HerdrRemoteHost, type HerdrSettings } from "@/domain/herdr";
import { shortPath } from "@/herdr/view";
import { InstallGuideButton, StartHerdrButton } from "@/features/herdr/HerdrHostState";
import { Button } from "@/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { cn } from "@/lib/utils";
import { HerdrHostDialog } from "./HerdrHostDialog";

export type Tone = "ok" | "warn" | "muted";

/** Also used by Settings > Herdr 2. */
export function HostStatus({ text, tone }: { text: string; tone: Tone }) {
  return (
    <span
      data-testid="herdr-host-status"
      className={cn(
        "flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground",
        tone === "warn" && "text-amber-700 dark:text-amber-300",
      )}
    >
      {tone !== "muted" && (
        <span aria-hidden className={cn("size-2 rounded-full", tone === "ok" ? "bg-emerald-500" : "bg-amber-500")} />
      )}
      {text}
    </span>
  );
}

/** Second line and status of this computer. */
function localView(state: HerdrHostState | undefined, program: string | null): { line: string; status: [string, Tone] | null } {
  const path = program === null ? "herdr" : shortPath(program);
  switch (state?.kind) {
    case "live":
      return { line: `${path} · ${state.snapshot.version}`, status: ["Live", "ok"] };
    case "not-found":
      return { line: "Herdr not found", status: ["Not found", "warn"] };
    case "not-running":
      return { line: "Herdr is not running", status: ["Not running", "warn"] };
    case "unreachable":
      return { line: state.message, status: ["Unreachable", "warn"] };
    case "connecting":
      return { line: path, status: ["Connecting", "muted"] };
    default:
      return { line: path, status: null };
  }
}

/** Status of an SSH host. Null: Herdr is disabled, no state. */
function remoteStatus(state: HerdrHostState | undefined, enabled: boolean): [string, Tone] | null {
  if (state?.kind === "live") return ["Connected", "ok"];
  if (state?.kind === "unreachable") return ["Unreachable", "warn"];
  return enabled ? ["Connecting", "muted"] : null;
}

export function HerdrTab() {
  const herdr = useAppStore((s) => s.settings.herdr);
  const setSettings = useAppStore((s) => s.setSettings);
  const setSettingsSection = useAppStore((s) => s.setSettingsSection);
  const hosts = useAppStore((s) => s.herdrHosts);
  const localProgram = useAppStore((s) => s.herdrLocalProgram);
  const refreshHerdr = useAppStore((s) => s.refreshHerdr);
  // The host stays set while the dialog closes: the title does not change during the close animation.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editedHost, setEditedHost] = useState<HerdrRemoteHost | null>(null);
  const openDialog = (host: HerdrRemoteHost | null) => {
    setEditedHost(host);
    setDialogOpen(true);
  };
  const [programDraft, setProgramDraft] = useState(herdr.localProgram ?? "");

  const setHerdr = (patch: Partial<HerdrSettings>) => setSettings({ herdr: { ...herdr, ...patch } });
  const local = localView(hosts[LOCAL_HOST_ID], localProgram);

  const saveProgram = () => {
    const next = programDraft.trim() === "" ? null : programDraft.trim();
    if (next === herdr.localProgram) return;
    setHerdr({ localProgram: next });
    void refreshHerdr(LOCAL_HOST_ID);
  };

  return (
    <div className="flex flex-col gap-6" data-testid="settings-herdr">
      <div>
        <h2 className="text-sm font-medium">Herdr</h2>
        <p className="text-xs text-muted-foreground">Send cards to agents and terminals in Herdr.</p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">Hosts</h3>
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border text-[13px]">
          <div data-testid="herdr-local-row" className="flex items-center gap-3 p-3">
            <Laptop aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">This computer</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{local.line}</p>
            </div>
            {hosts[LOCAL_HOST_ID]?.kind === "not-running" && <StartHerdrButton />}
            {hosts[LOCAL_HOST_ID]?.kind === "not-found" && <InstallGuideButton />}
            {local.status !== null && <HostStatus text={local.status[0]} tone={local.status[1]} />}
          </div>
          {herdr.remoteHosts.map((host) => {
            const state = hosts[host.id];
            const status = remoteStatus(state, herdr.enabled);
            return (
              <div key={host.id} data-testid="herdr-host-row" data-host-id={host.id} className="flex items-center gap-3 p-3">
                <Server aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{host.label}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {state?.kind === "live" ? `ssh ${host.sshTarget} · ${state.snapshot.version}` : `ssh ${host.sshTarget}`}
                  </p>
                </div>
                {status !== null && <HostStatus text={status[0]} tone={status[1]} />}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground"
                      aria-label={`Actions for ${host.label}`}
                      data-testid="herdr-host-menu"
                    >
                      <Ellipsis aria-hidden className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem data-testid="herdr-host-edit" onSelect={() => openDialog(host)}>
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="herdr-host-retry" onSelect={() => void refreshHerdr(host.id)}>
                      Retry
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      data-testid="herdr-host-remove"
                      variant="destructive"
                      onSelect={() => setHerdr({ remoteHosts: herdr.remoteHosts.filter((item) => item.id !== host.id) })}
                    >
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button variant="outline" size="xs" data-testid="herdr-add-host" onClick={() => openDialog(null)}>
            <Plus aria-hidden />
            Add host
          </Button>
          <span className="text-[11px] text-muted-foreground">
            Uses your SSH config and keys. Herdr must be installed on the host. An SSH host is also a computer to
            send cards to: card menu &gt; Send to computer.
          </span>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <Label htmlFor="herdr-local-program" className="text-sm">
          Herdr program on this computer
        </Label>
        <Input
          id="herdr-local-program"
          data-testid="herdr-local-program"
          value={programDraft}
          placeholder="Found automatically"
          onChange={(event) => setProgramDraft(event.target.value)}
          onBlur={saveProgram}
          className="w-64 font-mono text-xs"
        />
      </div>

      <p data-testid="herdr-notifications-moved" className="text-xs text-muted-foreground">
        Notifications moved to{" "}
        <Button
          variant="link"
          data-testid="herdr-open-notifications"
          onClick={() => setSettingsSection("notifications")}
          className="h-auto p-0 text-xs"
        >
          Settings &gt; Notifications
        </Button>
        .
      </p>

      <HerdrHostDialog open={dialogOpen} host={editedHost} onOpenChange={setDialogOpen} />
    </div>
  );
}
