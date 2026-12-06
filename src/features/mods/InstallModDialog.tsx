// The install dialog of a mod (Settings > Mods): a toko://mod/install link of the website or a .tokomod file of
// Import.... It shows the mod and its permissions. Nothing is installed before a click on Install or Replace.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { newerVersion, type ModInfo, type ModSummary } from "@/domain/mods";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";

export const PERMISSION_TEXT: Record<string, string> = {
  read: "Reads your boards, cards and threads",
  write: "Creates cards and sends to agents",
  network: "Uses the internet",
};

const KIND_TEXT: Record<string, string> = { view: "View", overlay: "Overlay", skin: "Skin", window: "Window", card: "Card" };

export function KindBadge({ kind }: { kind: string }) {
  return (
    <Badge variant="secondary" data-testid="mod-kind-badge" className="font-normal">
      {KIND_TEXT[kind] ?? kind}
    </Badge>
  );
}

const withVersion = (name: string, version: string) => (version === "" ? name : `${name} ${version}`);

/** mod null: closed. installed: the installed mod with the id of mod, else undefined. onConfirm: installs or replaces
 * the mod and never rejects; the dialog then closes. */
export function InstallModDialog({
  mod,
  installed,
  onConfirm,
  onClose,
}: {
  mod: ModSummary | null;
  installed: ModInfo | undefined;
  onConfirm(): Promise<void>;
  onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const name = mod?.name ?? "";
  const version = mod?.version ?? "";
  // The same version or an older one: nothing to install.
  const current = installed !== undefined && !newerVersion(version, installed.version);
  const title = current
    ? `${withVersion(name, version)} is installed`
    : installed !== undefined
      ? `Replace ${withVersion(name, installed.version)} with ${version}?`
      : `Install ${withVersion(name, version)}?`;
  const permissions = mod?.permissions ?? [];
  return (
    <Dialog
      open={mod !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent data-testid="mod-install-dialog" className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription>
            {current
              ? "Toko has this version or a newer one."
              : installed !== undefined
                ? "Toko replaces the files of this mod. Your changes to these files go to the folder .old of the mods folder."
                : "The mod stays off until you turn it on."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-2">
          <div>
            <KindBadge kind={mod?.kind ?? ""} />
          </div>
          {mod?.description && <p className="text-sm break-words">{mod.description}</p>}
          <div data-testid="mod-install-permissions" className="text-sm">
            {permissions.length === 0 ? (
              <p className="text-muted-foreground">Needs no permission</p>
            ) : (
              <>
                <p className="text-muted-foreground">This mod asks for these permissions:</p>
                <ul className="list-disc pl-5">
                  {permissions.map((permission) => (
                    <li key={permission}>{PERMISSION_TEXT[permission] ?? permission}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" data-testid="mod-install-cancel" disabled={busy} onClick={onClose}>
            {current ? "Close" : "Cancel"}
          </Button>
          {!current && (
            <Button
              data-testid="mod-install-ok"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onConfirm().finally(() => {
                  setBusy(false);
                  onClose();
                });
              }}
            >
              {busy && <Loader2 aria-hidden className="animate-spin" />}
              {installed !== undefined ? "Replace" : "Install"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
