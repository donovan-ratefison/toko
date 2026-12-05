// Send to host (change view-mods, phase 4): the SSH hosts of Settings > Herdr. The store writes the mod into the mod
// inbox of the host and shows a toast.
import { Server } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { ModInfo } from "@/domain/mods";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";

/** mod null: closed. */
export function SendModDialog({ mod, onClose }: { mod: ModInfo | null; onClose(): void }) {
  const hosts = useAppStore((state) => state.settings.herdr.remoteHosts);
  const herdrOn = useAppStore((state) => state.settings.herdr.enabled);
  return (
    <Dialog
      open={mod !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid="send-mod-dialog" className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Send {mod?.name} to another computer</DialogTitle>
          <DialogDescription>The other Toko receives the mod turned off.</DialogDescription>
        </DialogHeader>
        {hosts.length === 0 ? (
          <p data-testid="send-mod-empty" className="text-sm text-muted-foreground">
            {herdrOn ? "Add an SSH host in Settings > Herdr." : "Turn on Herdr in Settings > Features to add an SSH host."}
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {hosts.map((host) => (
              <Button
                key={host.id}
                variant="ghost"
                data-testid="send-mod-host"
                className="justify-start"
                onClick={() => {
                  if (mod !== null) void useAppStore.getState().sendModToHost(mod, host.id);
                  onClose();
                }}
              >
                <Server aria-hidden />
                <span className="min-w-0 truncate">{host.label}</span>
              </Button>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
