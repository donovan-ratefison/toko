// Settings, Mods tab (change view-mods): the mods folder, New mod, Build a mod with an agent and Import..., the mods
// with their kind, permissions, switch, Ask an agent and Send to host, and Get mods: the examples that come with Toko
// and the mods of the online catalog (Install, Update). A toko://mod/install link opens the install dialog of its mod.
import { useCallback, useEffect, useState } from "react";
import { Bot, Check, Copy, FileDown, Loader2, Plus, Puzzle, RefreshCw, Send } from "lucide-react";
import { modIdOf } from "@/app/actions/mod-tools";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import {
  bundleManifest,
  gainsRisk,
  mergeOffers,
  newerVersion,
  type CatalogMod,
  type ModInfo,
  type ModOffer,
  type ModsListing,
  type ModSummary,
} from "@/domain/mods";
import { useCopyFlash } from "@/features/common/copy-flash";
import { AskModDialog } from "@/features/mods/AskModDialog";
import { BuildModDialog, type ModFields } from "@/features/mods/BuildModDialog";
import { InstallModDialog, KindBadge, PERMISSION_TEXT } from "@/features/mods/InstallModDialog";
import { SendModDialog } from "@/features/mods/SendModDialog";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Switch } from "@/ui/switch";

const WEBSITE_MODS_URL = "https://donovan-ratefison.github.io/toko/#mods";

const EXAMPLE = `{
  "name": "Hello",
  "version": "0.1.0",
  "kind": "view",
  "entry": "index.html",
  "permissions": ["read"]
}`;

function ModRow({
  mod,
  on,
  onChange,
  onAsk,
  onSend,
}: {
  mod: ModInfo;
  on: boolean;
  onChange(on: boolean): void;
  onAsk(): void;
  onSend(): void;
}) {
  const switchId = `mod-switch-${mod.id}`;
  return (
    <div data-testid="mod-row" className="flex items-start gap-3 p-3">
      <Puzzle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={switchId} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm font-medium">
            <span className="min-w-0 break-words">{mod.name}</span>
            {mod.version !== "" && <span className="text-xs font-normal text-muted-foreground">{mod.version}</span>}
            <span className="min-w-0 break-all font-mono text-[11px] font-normal text-muted-foreground">{mod.id}</span>
          </label>
          <KindBadge kind={mod.kind} />
        </div>
        {mod.description !== "" && (
          <p data-testid="mod-description" className="text-xs break-words">
            {mod.description}
          </p>
        )}
        {mod.error !== null ? (
          <p data-testid="mod-error" className="text-xs text-destructive">
            {mod.error}
          </p>
        ) : (
          <p data-testid="mod-permissions" className="text-xs text-muted-foreground">
            {mod.permissions.length === 0 ? "Needs no permission" : mod.permissions.map((permission) => PERMISSION_TEXT[permission] ?? permission).join(". ")}
          </p>
        )}
        <div className="flex flex-wrap gap-1 pt-1">
          <Button variant="outline" size="xs" data-testid="mod-ask-agent" onClick={onAsk}>
            <Bot aria-hidden />
            Ask an agent
          </Button>
          <Button variant="outline" size="xs" data-testid="mod-send-host" onClick={onSend}>
            <Send aria-hidden />
            Send to host
          </Button>
        </div>
      </div>
      <Switch
        id={switchId}
        data-testid="mod-switch"
        aria-label={`Turn on ${mod.name}`}
        checked={on}
        // A mod with an error cannot be turned on; it can still be turned off.
        disabled={mod.error !== null && !on}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function ExampleRow({
  example,
  installed,
  onInstall,
  onUpdate,
}: {
  example: ModOffer;
  /** The installed mod with the id of the offer, else undefined. */
  installed: ModInfo | undefined;
  onInstall(): Promise<void>;
  onUpdate(): void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div data-testid="mod-example" className="flex items-start gap-3 p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm font-medium">
            <span className="min-w-0 break-words">{example.name}</span>
            {example.version !== "" && <span className="text-xs font-normal text-muted-foreground">{example.version}</span>}
          </span>
          <KindBadge kind={example.kind} />
        </div>
        {example.description !== "" && <p className="text-xs break-words text-muted-foreground">{example.description}</p>}
      </div>
      {installed !== undefined && newerVersion(example.version, installed.version) ? (
        <Button variant="outline" size="sm" data-testid="mod-example-update" className="shrink-0" onClick={onUpdate}>
          <RefreshCw aria-hidden />
          Update to {example.version}
        </Button>
      ) : installed !== undefined ? (
        <span data-testid="mod-example-installed" className="flex h-8 shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Check aria-hidden className="size-3.5" />
          Installed
        </span>
      ) : (
        <Button
          variant="outline"
          size="sm"
          data-testid="mod-example-install"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onInstall().finally(() => setBusy(false));
          }}
        >
          {busy && <Loader2 aria-hidden className="animate-spin" />}
          Install
        </Button>
      )}
    </div>
  );
}

export function ModsTab() {
  const activeMods = useAppStore((s) => s.settings.activeMods);
  const turnModOn = useAppStore((s) => s.turnModOn);
  const turnModOff = useAppStore((s) => s.turnModOff);
  const buildOpen = useAppStore((s) => s.buildModOpen);
  const setBuildOpen = useAppStore((s) => s.setBuildModOpen);
  const revision = useAppStore((s) => s.modsRevision);
  const modLink = useAppStore((s) => s.modLink);
  const closeModLink = useAppStore((s) => s.closeModLink);
  const [listing, setListing] = useState<ModsListing | null>(null);
  const [examples, setExamples] = useState<ModInfo[]>([]);
  const [catalog, setCatalog] = useState<CatalogMod[]>([]);
  const [offline, setOffline] = useState(false);
  // The examples and the catalog are read (or the catalog is not reachable).
  const [offersRead, setOffersRead] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, flash] = useCopyFlash();
  // A mod with write or network waits for the confirm dialog before it turns on.
  const [confirming, setConfirming] = useState<ModInfo | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [asking, setAsking] = useState<ModInfo | null>(null);
  const [sending, setSending] = useState<ModInfo | null>(null);
  // The offer to update and the installed mod, while the update dialog is open.
  const [updating, setUpdating] = useState<{ example: ModOffer; installed: ModInfo } | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  // The mod of a .tokomod file and its bundle text, while its install dialog is open.
  const [imported, setImported] = useState<{ mod: ModSummary; bundle: string } | null>(null);

  function change(mod: ModInfo, on: boolean): void {
    if (!on) turnModOff(mod.id);
    else if (gainsRisk([], mod.permissions)) setConfirming(mod);
    else void turnModOn(mod.id);
  }

  const load = useCallback(
    () =>
      platform.mods.list().then(
        (next) => {
          setListing(next);
          setError(null);
        },
        (caught: unknown) => setError(`Can't read the mods folder: ${errorText(caught)}`),
      ),
    [],
  );

  // revision: a mod came in from the mod inbox or from the Build dialog.
  useEffect(() => {
    void load();
  }, [load, revision]);

  useEffect(() => {
    const examples = platform.mods.examples().then(setExamples, (caught: unknown) => console.error("mods examples failed", caught));
    // No toast: offline, the list keeps the examples that come with Toko.
    const catalog = platform.mods.catalog().then(setCatalog, (caught: unknown) => {
      console.error("mod catalog failed", caught);
      setOffline(true);
    });
    void Promise.all([examples, catalog]).then(() => setOffersRead(true));
  }, []);

  async function refresh(): Promise<void> {
    setLoading(true);
    await load();
    setLoading(false);
  }

  const dir = listing?.dir ?? "";
  const mods = listing?.mods ?? [];
  const ids = mods.map((mod) => mod.id);
  const offers = mergeOffers(examples, catalog);
  // A toko://mod/install link: its offer, once the mods, the examples and the catalog are read.
  const linkRead = modLink !== null && offersRead && listing !== null;
  const linked = linkRead ? offers.find((offer) => offer.id === modLink) : undefined;
  const missing = linkRead && linked === undefined;

  useEffect(() => {
    if (!missing) return;
    notify(offline ? "Can't reach the mod catalog. Try again later." : `The mod ${modLink} is not in the catalog.`);
    closeModLink();
  }, [missing, offline, modLink, closeModLink]);

  async function createMod({ name, kind }: ModFields): Promise<void> {
    await platform.mods.install("template", modIdOf(name, ids), name, kind);
    await load();
  }

  /** Installs the offer, or replaces the installed mod with it. */
  async function getOffer(offer: ModOffer, installed: ModInfo | undefined): Promise<ModInfo> {
    if (offer.entry !== undefined) return platform.mods.unpack(await platform.mods.download(offer.entry), installed !== undefined);
    if (installed !== undefined) return platform.mods.update(offer.id);
    return platform.mods.install(`example:${offer.id}`, modIdOf(offer.id, ids), null, null);
  }

  // Runs the install (installed undefined) or the replace, then reads the folder again. Never rejects. A new version
  // can ask for more permissions: an active mod then turns off until the user turns it on again.
  async function apply(mod: ModSummary, installed: ModInfo | undefined, run: () => Promise<ModInfo>): Promise<void> {
    try {
      const next = await run();
      if (installed !== undefined && activeMods.includes(installed.id) && gainsRisk(installed.permissions, next.permissions)) {
        turnModOff(installed.id);
        notify(`${mod.name} is off: the new version asks for more permissions. Turn it on to accept them.`);
      }
      await load();
    } catch (caught) {
      notify(`Can't ${installed === undefined ? "install" : "update"} ${mod.name}: ${errorText(caught)}`);
    }
  }

  async function importFile(): Promise<void> {
    try {
      const path = await platform.mods.pickBundle();
      if (path === null) return;
      const bundle = await platform.mods.readBundle(path);
      const mod = bundleManifest(bundle);
      if (mod === null) notify("This file is not a Toko mod.");
      else setImported({ mod, bundle });
    } catch (caught) {
      notify(errorText(caught));
    }
  }

  // The install dialog: the imported file first, else the mod of the link.
  const installing = imported?.mod ?? linked ?? null;
  const installingInstalled = installing === null ? undefined : mods.find((mod) => mod.id === installing.id);

  return (
    <div className="flex flex-col gap-6" data-testid="settings-mods">
      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium">Mods</h2>
          <p className="text-xs text-muted-foreground">
            A mod adds a page, a layer, a style, a window or a card drawing to Toko. Turn on one view and one overlay at a
            time. Skins, windows and card mods have no limit. Ctrl+Shift+M hides or shows the mods. Ctrl+M switches
            between the board and the view mod.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" data-testid="mods-new" disabled={dir === ""} onClick={() => setNewOpen(true)}>
            <Plus aria-hidden />
            New mod
          </Button>
          <Button variant="outline" size="sm" data-testid="mods-build" disabled={dir === ""} onClick={() => setBuildOpen(true)}>
            <Bot aria-hidden />
            Build a mod with an agent
          </Button>
          <Button variant="outline" size="sm" data-testid="mods-import" disabled={dir === ""} onClick={() => void importFile()}>
            <FileDown aria-hidden />
            Import...
          </Button>
          <Button variant="outline" size="sm" data-testid="mods-refresh" disabled={loading} onClick={() => void refresh()}>
            {loading ? <Loader2 aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
            Refresh
          </Button>
        </div>
        {dir !== "" && (
          <div className="flex flex-wrap items-center gap-2">
            <code data-testid="mods-dir" className="min-w-0 flex-1 break-all rounded-md border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs select-all">
              {dir}
            </code>
            <Button variant="outline" size="sm" data-testid="mods-copy-dir" onClick={() => void platform.writeClipboardText(dir).then(flash)}>
              {copied ? <Check aria-hidden className="text-emerald-600 dark:text-emerald-400" /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy path"}
            </Button>
          </div>
        )}
        {error !== null && (
          <p role="alert" data-testid="mods-list-error" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Your mods</h3>
        {listing !== null && mods.length === 0 && (
          <div data-testid="mods-empty" className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
            <p className="text-xs text-muted-foreground">
              {dir === ""
                ? "Mods need the desktop app."
                : "No mod yet. Click New mod, install an example, or add a folder with a mod.json file and an index.html page, then click Refresh."}
            </p>
            {dir !== "" && (
              <pre className="overflow-x-auto rounded-md bg-muted/40 px-3 py-2 font-mono text-xs">
                <code>{EXAMPLE}</code>
              </pre>
            )}
          </div>
        )}
        {mods.length > 0 && (
          <>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {mods.map((mod) => (
                <ModRow
                  key={mod.id}
                  mod={mod}
                  on={activeMods.includes(mod.id)}
                  onChange={(on) => change(mod, on)}
                  onAsk={() => setAsking(mod)}
                  onSend={() => setSending(mod)}
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              A mod runs in a closed frame. It can use only the permissions of its mod.json file.
            </p>
          </>
        )}
      </section>

      {(offers.length > 0 || offline) && (
        <section data-testid="mods-examples" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">Get mods</h3>
            {offline && (
              <p data-testid="mods-catalog-offline" className="text-xs text-muted-foreground">
                Can't reach the mod catalog. You see the mods that come with Toko.
              </p>
            )}
          </div>
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {offers.map((example) => {
              const installed = mods.find((mod) => mod.id === example.id);
              return (
                <ExampleRow
                  key={example.id}
                  example={example}
                  installed={installed}
                  onInstall={() => apply(example, undefined, () => getOffer(example, undefined))}
                  onUpdate={() => installed !== undefined && setUpdating({ example, installed })}
                />
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            More mods and previews:{" "}
            {/* The webview cannot open a browser: a click copies the address, as the Herdr install guide. */}
            <Button
              variant="link"
              data-testid="mods-website"
              title="Copy the address of the Mods page of the toko website"
              className="h-auto p-0 text-xs"
              onClick={() =>
                void platform
                  .writeClipboardText(WEBSITE_MODS_URL)
                  .then(() => notify(`Link copied: ${WEBSITE_MODS_URL}`, undefined, { success: true }))
                  .catch((reason: unknown) => notify(errorText(reason)))
              }
            >
              toko website
            </Button>
          </p>
        </section>
      )}

      <BuildModDialog open={newOpen} agent={false} onOpenChange={setNewOpen} onCreate={createMod} />
      <BuildModDialog
        open={buildOpen}
        agent
        onOpenChange={setBuildOpen}
        onCreate={(fields) => useAppStore.getState().buildModWithAgent(fields)}
      />
      <AskModDialog
        mod={asking}
        onClose={() => setAsking(null)}
        onAsk={(text) => (asking === null ? Promise.resolve() : useAppStore.getState().askAgentAboutMod(asking, text))}
      />
      <SendModDialog mod={sending} onClose={() => setSending(null)} />
      <InstallModDialog
        mod={installing}
        installed={installingInstalled}
        onConfirm={() => {
          if (imported !== null) return apply(imported.mod, installingInstalled, () => platform.mods.unpack(imported.bundle, installingInstalled !== undefined));
          if (linked !== undefined) return apply(linked, installingInstalled, () => getOffer(linked, installingInstalled));
          return Promise.resolve();
        }}
        onClose={() => (imported !== null ? setImported(null) : closeModLink())}
      />

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <DialogContent data-testid="mod-confirm" className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Turn on {confirming?.name}?</DialogTitle>
            <DialogDescription>This mod asks for these permissions:</DialogDescription>
          </DialogHeader>
          <ul data-testid="mod-confirm-permissions" className="list-disc pl-5 text-sm">
            {confirming?.permissions.map((permission) => (
              <li key={permission}>{PERMISSION_TEXT[permission] ?? permission}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" data-testid="mod-confirm-cancel" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              data-testid="mod-confirm-on"
              onClick={() => {
                if (confirming !== null) void turnModOn(confirming.id);
                setConfirming(null);
              }}
            >
              Turn on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={updating !== null}
        onOpenChange={(open) => {
          if (!open && !updateBusy) setUpdating(null);
        }}
      >
        <DialogContent data-testid="mod-update-confirm" className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>
              Update {updating?.example.name} to {updating?.example.version}?
            </DialogTitle>
            <DialogDescription>
              Toko replaces the files of this mod. Your changes to these files go to the folder .old of the mods folder.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" data-testid="mod-update-cancel" disabled={updateBusy} onClick={() => setUpdating(null)}>
              Cancel
            </Button>
            <Button
              data-testid="mod-update-confirm-ok"
              disabled={updateBusy}
              onClick={() => {
                if (updating === null) return;
                setUpdateBusy(true);
                const { example, installed } = updating;
                void apply(example, installed, () => getOffer(example, installed)).finally(() => {
                  setUpdateBusy(false);
                  setUpdating(null);
                });
              }}
            >
              {updateBusy && <Loader2 aria-hidden className="animate-spin" />}
              Update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
