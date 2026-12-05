// Dialog of a "New agent..." chip dropped on the timeline (change shift-planner, SH3): kind, host and
// folder, once at the drop. Toko creates the real agent at the first send of the plan; until then the
// lane of the planning shows as a dashed ghost.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { HERDR_AGENT_KINDS, isHerdrAgentKind, type HerdrAgentKind } from "@/domain/herdr";
import { hostIds, hostLabel, isDirectHost, listedHostIds, recentFolders, shortPath } from "@/herdr/view";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { SearchSelect, type Option } from "@/features/herdr/SearchSelect";

const KIND_OPTIONS: Option[] = HERDR_AGENT_KINDS.map((kind) => ({ value: kind, label: kind }));

export function NewAgentChipDialog({ sendId, start, onClose }: { sendId: string; start: string; onClose(): void }) {
  const settings = useAppStore((state) => state.settings.herdr);
  const hosts = useAppStore((state) => state.herdrHosts);
  const placeShiftNewAgent = useAppStore((state) => state.placeShiftNewAgent);
  const liveIds = hostIds(settings).filter((id) => hosts[id]?.kind === "live");
  // A host of Herdr first (change direct-agents: the direct host is first in the list).
  const [hostId, setHostId] = useState(liveIds.find((id) => !isDirectHost(id)) ?? liveIds[0] ?? "local");
  const [kind, setKind] = useState<HerdrAgentKind>("pi");
  const [folder, setFolder] = useState("");

  // A missing hc program shows no host of Herdr 2 (change herdr2).
  const hostOptions: Option[] = listedHostIds(settings, hosts).map((id) => ({ value: id, label: hostLabel(id, settings) }));
  const recent = recentFolders(hostId, settings);

  async function confirm(): Promise<void> {
    const trimmed = folder.trim();
    if (trimmed === "") return;
    await placeShiftNewAgent(sendId, hostId, kind, trimmed, start);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="shift-new-agent-dialog" className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>New agent of the plan</DialogTitle>
          <DialogDescription>
            Toko creates the agent at the first send of the plan. Select its kind, its host and its folder.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="shift-new-agent-kind">Agent kind</Label>
            <SearchSelect id="shift-new-agent-kind" testId="shift-new-agent-kind" value={kind} options={KIND_OPTIONS} placeholder="Kind..." onChange={(value) => isHerdrAgentKind(value) && setKind(value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="shift-new-agent-host">Host</Label>
            <SearchSelect id="shift-new-agent-host" testId="shift-new-agent-host" value={hostId} options={hostOptions} placeholder="Host..." onChange={setHostId} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="shift-new-agent-folder">Folder</Label>
            <Input
              id="shift-new-agent-folder"
              data-testid="shift-new-agent-folder"
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              placeholder={recent[0] !== undefined ? shortPath(recent[0]) : "/home/..."}
              list="shift-new-agent-recent"
            />
            <datalist id="shift-new-agent-recent">
              {recent.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" data-testid="shift-new-agent-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" data-testid="shift-new-agent-confirm" disabled={folder.trim() === ""} onClick={() => void confirm()}>
            Create the lane
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
