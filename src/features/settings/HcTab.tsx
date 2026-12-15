// Settings, Herdr 2 tab (change herdr2, design 4.5): the state and the release of this computer
// with Install and Check for updates, the hc program, and the hc machines with Add a machine (hc machine add) and
// Update of a machine with an older release. Toko finds the machines in hc (hc machine ls): it adds them, it never
// removes them itself. Toko installs and updates only when the user accepts it in a dialog (change
// herdr2-maintenance).
import { useCallback, useEffect, useState } from "react";
import { Laptop, Loader2, Plus, Server } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import {
  HC_HOST_PREFIX,
  HC_LOCAL_HOST_ID,
  type HcSettings,
  type HerdrHostState,
  type HerdrTarget,
} from "@/domain/herdr";
import { compareHcVersions, hcVersion, machineList, updateHc, updateMachine, type HcMachineInfo } from "@/herdr/hc-client";
import { shortPath } from "@/herdr/view";
import { StartHcButton } from "@/features/herdr/HerdrHostState";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { AddHcMachineDialog } from "./AddHcMachineDialog";
import { installHerdr2 } from "./install-hc";
import { HostStatus, type Tone } from "./HerdrTab";

/** Second line and status of this computer. */
function localView(state: HerdrHostState | undefined, program: string | null): { line: string; status: [string, Tone] | null } {
  const path = program === null ? "hc" : shortPath(program);
  switch (state?.kind) {
    case "live":
      return { line: path, status: ["Live", "ok"] };
    case "not-found":
      return { line: "hc was not found", status: ["Not found", "warn"] };
    case "not-running":
      return { line: "Herdr 2 is not running", status: ["Not running", "warn"] };
    case "unreachable":
      return { line: state.message, status: ["Unreachable", "warn"] };
    case "connecting":
      return { line: path, status: ["Connecting", "muted"] };
    default:
      return { line: path, status: null };
  }
}

/** Status of an hc machine. Null: Herdr 2 is off, no state. */
function machineStatus(state: HerdrHostState | undefined, enabled: boolean): [string, Tone] | null {
  if (state?.kind === "live") return ["Live", "ok"];
  if (state?.kind === "unreachable") return ["Unreachable", "warn"];
  return enabled ? ["Connecting", "muted"] : null;
}

/** A proposal that Toko runs only after the user accepts: the title, the lines, the button, and the run that
 * returns the toast of its outcome (change herdr2-maintenance). */
interface HcProposal {
  title: string;
  body: string;
  action: string;
  run(): Promise<string>;
}

/** The target of the hc commands of this tab: hc on this computer, no machine (the machines go in the command). */
function hcTarget(program: string | null): HerdrTarget | null {
  return program === null ? null : { kind: "hc", sshTarget: null, program, machine: null };
}

export function HcTab() {
  const hc = useAppStore((s) => s.settings.herdr.hc);
  const setSettings = useAppStore((s) => s.setSettings);
  const hosts = useAppStore((s) => s.herdrHosts);
  const hcProgram = useAppStore((s) => s.herdrHcProgram);
  const refreshHerdr = useAppStore((s) => s.refreshHerdr);
  const [programDraft, setProgramDraft] = useState(hc.program ?? "");
  const [detecting, setDetecting] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [machines, setMachines] = useState<HcMachineInfo[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [proposal, setProposal] = useState<HcProposal | null>(null);
  const [proposing, setProposing] = useState(false);

  // The current settings, not the ones of the render: Detect writes after an await.
  const setHc = (patch: Partial<HcSettings>) => {
    const current = useAppStore.getState().settings.herdr;
    setSettings({ herdr: { ...current, hc: { ...current.hc, ...patch } } });
  };
  const localState = hosts[HC_LOCAL_HOST_ID];
  const local = localView(localState, hcProgram);

  const saveProgram = (text: string) => {
    const next = text.trim() === "" ? null : text.trim();
    if (next === useAppStore.getState().settings.herdr.hc.program) return;
    setHc({ program: next });
    void refreshHerdr(HC_LOCAL_HOST_ID);
  };

  const detect = async () => {
    setDetecting(true);
    try {
      const found = await platform.herdr.locateHc();
      if (found === null) {
        notify("hc was not found. Install Herdr 2, or choose hc with Browse.");
        return;
      }
      setProgramDraft(found);
      saveProgram(found);
    } catch (error) {
      notify(errorText(error));
    } finally {
      setDetecting(false);
    }
  };

  /** The system file dialog: the chosen file becomes the hc program. */
  const browse = async () => {
    const path = await platform.pickFile();
    if (path === null) return;
    setProgramDraft(path);
    saveProgram(path);
  };

  /** The release of the hc program and of each machine (hc --version, hc machine ls). Read again after each
   * change of the program and after an install or an update. */
  const reloadVersions = useCallback(() => {
    const target = hcTarget(useAppStore.getState().herdrHcProgram);
    const release = target === null ? Promise.resolve<string | null>(null) : hcVersion(platform.herdr, target);
    const list = target === null ? Promise.resolve<HcMachineInfo[]>([]) : machineList(platform.herdr, target);
    return Promise.all([release.catch(() => null), list.catch(() => [])]).then(([nextRelease, nextMachines]) => {
      setVersion(nextRelease);
      setMachines(nextMachines);
    });
  }, []);

  useEffect(() => {
    void reloadVersions();
  }, [reloadVersions, hcProgram]);

  /** Toko never installs or updates on its own: each proposal runs only after the user accepts it. */
  const propose = (run: () => Promise<string>, setup: { title: string; body: string; action: string }) => setProposal({ ...setup, run });

  const proposeInstall = () =>
    propose(
      async () => {
        const { program, message } = await installHerdr2();
        if (program !== null) setProgramDraft(program);
        void reloadVersions();
        return program === null ? `${message} Use Detect.` : message;
      },
      {
        title: "Install Herdr 2?",
        body: "Toko runs the official installer of herdr.dev: it downloads the latest release and puts hc in your user folder, without administrator rights.",
        action: "Install",
      },
    );

  const proposeUpdate = () =>
    propose(
      async () => {
        const target = hcTarget(useAppStore.getState().herdrHcProgram);
        if (target === null) throw new Error("hc was not found on this computer.");
        const result = await updateHc(platform.herdr, target);
        void refreshHerdr(HC_LOCAL_HOST_ID);
        void reloadVersions();
        if (result.updated) return result.version === null ? "Herdr 2 is updated." : `Herdr 2 updated to ${result.version}.`;
        return result.version === null ? "Herdr 2 is up to date." : `Herdr 2 is up to date (${result.version}).`;
      },
      {
        title: "Check for updates?",
        body: "Toko runs hc update: it downloads the latest Herdr 2 release, installs it when this copy is older, and restarts the core. Your terminals keep running.",
        action: "Run hc update",
      },
    );

  const proposeMachineUpdate = (machine: string, release: string) =>
    propose(
      async () => {
        const target = hcTarget(useAppStore.getState().herdrHcProgram);
        if (target === null) throw new Error("hc was not found on this computer.");
        await updateMachine(platform.herdr, target, machine);
        void refreshHerdr(`${HC_HOST_PREFIX}${machine}`);
        void reloadVersions();
        return `Herdr 2 updated on ${machine}.`;
      },
      {
        title: `Update Herdr 2 on ${machine}?`,
        body: `Toko runs hc machine update ${machine}: it copies this Herdr 2 (${version ?? "this release"}) to the machine, which has ${release}, and restarts hc there. Its terminals keep running.`,
        action: "Update",
      },
    );

  /** The accepted proposal: its toast tells the outcome, an error goes to a toast too. */
  const runProposal = async () => {
    const accepted = proposal;
    if (accepted === null) return;
    setProposing(true);
    try {
      notify(await accepted.run(), undefined, { success: true });
    } catch (error) {
      notify(errorText(error));
    } finally {
      setProposing(false);
      setProposal(null);
    }
  };

  const machineAdded = () => {
    notify("The machine is added. Toko shows it when hc answers.", undefined, { success: true });
    // The next read of this computer lists the machines of hc: the new name goes to the settings.
    void refreshHerdr(HC_LOCAL_HOST_ID);
    void reloadVersions();
  };

  const missing = hcProgram === null || localState?.kind === "not-found";

  return (
    <div className="flex flex-col gap-6" data-testid="settings-hc">
      <div>
        <h2 className="text-sm font-medium">Herdr 2</h2>
        <p className="text-xs text-muted-foreground">Send cards to the agents of Herdr 2 (hc).</p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">Machines</h3>
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border text-[13px]">
          <div data-testid="hc-local-row" className="flex items-center gap-3 p-3">
            <Laptop aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">This computer</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{local.line}</p>
              {version !== null && <p className="text-[11px] text-muted-foreground">Release {version}</p>}
            </div>
            {localState?.kind === "not-running" && <StartHcButton />}
            {missing && (
              <Button variant="outline" size="xs" data-testid="hc-install" onClick={proposeInstall}>
                Install Herdr 2
              </Button>
            )}
            {!missing && (
              <Button variant="outline" size="xs" data-testid="hc-update" onClick={proposeUpdate}>
                Check for updates
              </Button>
            )}
            {local.status !== null && <HostStatus text={local.status[0]} tone={local.status[1]} />}
          </div>
          {hc.machines.map((machine) => {
            const state = hosts[`${HC_HOST_PREFIX}${machine}`];
            const status = machineStatus(state, hc.enabled);
            const unreachable = state?.kind === "unreachable" ? state.message : null;
            // hc no longer lists the machine: Remove. Else the discovery adds it again at the next read.
            const gone = unreachable === `${machine} is not a machine of hc`;
            const info = machines.find((item) => item.name === machine);
            const release = info?.version ?? null;
            const older = release !== null && version !== null && compareHcVersions(release, version) < 0;
            return (
              <div key={machine} data-testid="hc-machine-row" data-machine={machine} className="flex items-center gap-3 p-3">
                <Server aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{machine}</p>
                  {info !== undefined && (
                    <p className="text-[11px] text-muted-foreground">Herdr 2 {info.version ?? "of an unknown release"}</p>
                  )}
                  {unreachable !== null && (
                    <p data-testid="hc-machine-message" className="truncate text-[11px] text-muted-foreground" title={unreachable}>
                      {unreachable}
                    </p>
                  )}
                  {!gone && (
                    <p className="text-[11px] text-muted-foreground">
                      To remove it, run <span className="font-mono">hc machine rm {machine}</span> in a terminal.
                    </p>
                  )}
                </div>
                {status !== null && <HostStatus text={status[0]} tone={status[1]} />}
                {older && release !== null && (
                  <Button variant="outline" size="xs" data-testid="hc-machine-update" onClick={() => proposeMachineUpdate(machine, release)}>
                    Update
                  </Button>
                )}
                {gone && (
                  <Button
                    variant="outline"
                    size="xs"
                    data-testid="hc-machine-remove"
                    onClick={() => setHc({ machines: hc.machines.filter((item) => item !== machine) })}
                  >
                    Remove
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Toko asks <span className="font-mono">hc machine add</span> to dial the machine over ssh. The advanced options
            (<span className="font-mono">--via</span>, <span className="font-mono">--temp</span>) stay in a terminal.
          </p>
          <Button variant="outline" size="xs" data-testid="hc-machine-add" disabled={hcProgram === null} onClick={() => setAddOpen(true)}>
            <Plus aria-hidden className="size-3.5" />
            Add a machine
          </Button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <Label htmlFor="hc-program" className="text-sm">
          hc program on this computer
        </Label>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id="hc-program"
            data-testid="hc-program"
            value={programDraft}
            placeholder="Found automatically"
            onChange={(event) => setProgramDraft(event.target.value)}
            onBlur={() => saveProgram(programDraft)}
            className="w-64 min-w-0 font-mono text-xs"
          />
          {platform.canPickFolder && (
            <Button variant="outline" size="sm" data-testid="hc-browse" onClick={() => void browse().catch((error) => notify(errorText(error)))}>
              Browse
            </Button>
          )}
          <Button variant="outline" size="sm" data-testid="hc-detect" disabled={detecting} onClick={() => void detect()}>
            Detect
          </Button>
        </div>
      </div>

      <AddHcMachineDialog open={addOpen} onOpenChange={setAddOpen} onAdded={machineAdded} />

      <Dialog
        open={proposal !== null}
        onOpenChange={(open) => {
          if (!open && !proposing) setProposal(null);
        }}
      >
        <DialogContent data-testid="hc-proposal" className="sm:max-w-[460px]" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{proposal?.title}</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-muted-foreground">{proposal?.body}</p>
          <DialogFooter className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={proposing} onClick={() => setProposal(null)}>
              Cancel
            </Button>
            <Button data-testid="hc-proposal-run" disabled={proposing} onClick={() => void runProposal()}>
              {proposing && <Loader2 aria-hidden className="animate-spin" />}
              {proposal?.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
