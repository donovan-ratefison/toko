// Settings, Mobile access tab (change mobile-access, design 2.5): the server state and its address, the pairing of a
// phone with a QR code, and the paired phones. The device tokens are in the app_setting table, never in localStorage.
// Change mobile-tunnel: the Direct or Tunnel choice, the public address and the Tailscale help.
import { useEffect, useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { useAppStore } from "@/app/store";
import { agoLabel, dayLabel } from "@/domain/dates";
import type { MobilePairing } from "@/app/state";
import { publicUrlOf, type MobileDevice, type MobileMode, type MobileSettings } from "@/domain/mobile";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { cn } from "@/lib/utils";

const PORT_RANGE = { min: 1024, max: 65535 };

/** "1:52" for 112 s. */
function countdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The time now, once a second. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** The content of the open dialog: it mounts with the pairing, so the countdown starts at the right time. */
function PairBody({ pairing, serverUrl, tunnel }: { pairing: MobilePairing; serverUrl: string | null; tunnel: boolean }) {
  const startMobilePairing = useAppStore((s) => s.startMobilePairing);
  const cancelMobilePairing = useAppStore((s) => s.cancelMobilePairing);
  const left = pairing.expiresAt - useNow();
  return (
    <>
      <div className="flex flex-col items-center gap-3">
        <img
          data-testid="mobile-pair-qr"
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(pairing.qrSvg)}`}
          alt="QR code of the pairing address"
          className={cn("size-56 rounded-md border border-border bg-white p-2", left <= 0 && "opacity-30")}
        />
        <code data-testid="mobile-pair-url" className="w-full break-all rounded-md border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs select-all">
          {pairing.url}
        </code>
        <p data-testid="mobile-pair-countdown" role="status" className={cn("text-xs", left <= 0 ? "text-destructive" : "text-muted-foreground")}>
          {left <= 0 ? "The code expired." : `Expires in ${countdown(left)}`}
        </p>
      </div>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px]">
        {tunnel ? (
          <li>Make sure that the tunnel runs on this computer.</li>
        ) : (
          <>
            <li>Turn on the VPN on the phone if you use it.</li>
            <li>
              Open <span className="font-mono text-xs break-all">{serverUrl === null ? "the server address" : `${serverUrl}/ca.crt`}</span> once and
              install the certificate. On Android: Settings &gt; Security &gt; Install a certificate &gt; CA certificate.
            </li>
          </>
        )}
        <li>Scan the QR code, then choose Add to home screen.</li>
      </ol>
      <DialogFooter>
        {left <= 0 && (
          <Button variant="outline" data-testid="mobile-pair-new-code" onClick={() => void startMobilePairing()}>
            New code
          </Button>
        )}
        <Button variant="outline" data-testid="mobile-pair-close" onClick={() => void cancelMobilePairing()}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

function PairDialog({ serverUrl, tunnel }: { serverUrl: string | null; tunnel: boolean }) {
  const pairing = useAppStore((s) => s.mobilePairing);
  const cancelMobilePairing = useAppStore((s) => s.cancelMobilePairing);
  return (
    <Dialog
      open={pairing !== null}
      onOpenChange={(open) => {
        if (!open) void cancelMobilePairing();
      }}
    >
      <DialogContent data-testid="mobile-pair-dialog" className="max-h-[90vh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Pair a phone</DialogTitle>
          <DialogDescription>Scan the QR code with the camera of the phone. The code works once.</DialogDescription>
        </DialogHeader>
        {pairing !== null && <PairBody pairing={pairing} serverUrl={serverUrl} tunnel={tunnel} />}
      </DialogContent>
    </Dialog>
  );
}

function DeviceRow({ device, now, onRevoke }: { device: MobileDevice; now: Date; onRevoke(): void }) {
  const renameMobileDevice = useAppStore((s) => s.renameMobileDevice);
  const [name, setName] = useState(device.name);
  return (
    <div data-testid="mobile-device-row" className="flex flex-wrap items-center gap-3 p-3">
      <Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Input
          data-testid="mobile-device-name"
          aria-label={`Name of ${device.name}`}
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (name.trim() === "") setName(device.name);
            else if (name.trim() !== device.name) void renameMobileDevice(device.id, name);
          }}
          className="h-7 max-w-64 text-[13px]"
        />
        <p className="text-[11px] text-muted-foreground">
          Paired {dayLabel(device.pairedAt, now)} · {device.lastSeenAt === null ? "Not seen yet" : `Last seen ${agoLabel(device.lastSeenAt, now)}`}
        </p>
      </div>
      <Button variant="outline" size="sm" data-testid="mobile-device-revoke" aria-label={`Revoke ${device.name}`} onClick={onRevoke}>
        Revoke
      </Button>
    </div>
  );
}

export function MobileTab() {
  const mobile = useAppStore((s) => s.settings.mobile);
  const status = useAppStore((s) => s.mobileStatus);
  const devices = useAppStore((s) => s.mobileDevices);
  const setSettings = useAppStore((s) => s.setSettings);
  const startMobileAccess = useAppStore((s) => s.startMobileAccess);
  const startMobilePairing = useAppStore((s) => s.startMobilePairing);
  const revokeMobileDevice = useAppStore((s) => s.revokeMobileDevice);
  const [detected, setDetected] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [addressDraft, setAddressDraft] = useState(mobile.address);
  const [portDraft, setPortDraft] = useState(String(mobile.port));
  const [revoking, setRevoking] = useState<MobileDevice | null>(null);
  const [pairing, setPairing] = useState(false);
  // The choice shows the fields of the mode. The tunnel mode is saved only with a valid public address.
  const [choice, setChoice] = useState<MobileMode>(mobile.mode);
  const [publicDraft, setPublicDraft] = useState(mobile.publicUrl);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [tailscaleError, setTailscaleError] = useState<string | null>(null);
  const [detectingTailscale, setDetectingTailscale] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    void platform.mobile.defaultAddress().then((address) => {
      if (alive) setDetected(address);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** Saves the change; a server that is on starts again with it. */
  const setMobile = (patch: Partial<MobileSettings>) => {
    const next = { ...mobile, ...patch };
    setSettings({ mobile: next });
    if (next.enabled) void startMobileAccess();
  };

  async function detect(): Promise<void> {
    setDetecting(true);
    const address = await platform.mobile.defaultAddress();
    setDetecting(false);
    setDetected(address);
    if (address === null) return;
    setAddressDraft(address);
    if (address !== mobile.address) setMobile({ address });
  }

  /** Saves the public address and turns on the tunnel mode. Empty or invalid: an error, nothing saved. */
  function savePublicUrl(text: string): void {
    const url = publicUrlOf(text);
    if (url === null) {
      setPublicError(text.trim() === "" ? "Type the public address to use the tunnel." : "Use an https:// address with no path, for example https://toko.tail1234.ts.net.");
      return;
    }
    setPublicError(null);
    setPublicDraft(url);
    if (url !== mobile.publicUrl || mobile.mode !== "tunnel") setMobile({ mode: "tunnel", publicUrl: url });
  }

  function choose(mode: MobileMode): void {
    setChoice(mode);
    if (mode === "direct") {
      setPublicError(null);
      if (mobile.mode !== "direct") setMobile({ mode: "direct" });
    } else if (publicUrlOf(publicDraft) !== null) {
      savePublicUrl(publicDraft);
    }
  }

  async function detectTailscale(): Promise<void> {
    setDetectingTailscale(true);
    setTailscaleError(null);
    try {
      savePublicUrl(await platform.mobile.tailscaleAddress());
    } catch (error) {
      setTailscaleError(error instanceof Error ? error.message : String(error));
    }
    setDetectingTailscale(false);
  }

  const funnelCommand = `tailscale funnel --bg ${mobile.port}`;
  async function copyCommand(): Promise<void> {
    // A refused clipboard: the command stays selectable in the field.
    setCopied(await platform.writeClipboardText(funnelCommand).then(() => true, () => false));
  }

  async function pair(): Promise<void> {
    setPairing(true);
    await startMobilePairing();
    setPairing(false);
  }

  const port = Number(portDraft);
  const portError = Number.isInteger(port) && port >= PORT_RANGE.min && port <= PORT_RANGE.max ? null : "Use a port from 1024 to 65535.";
  const statusText =
    status.kind === "running"
      ? `Running at ${status.url}`
      : status.kind === "error"
        ? status.message
        : mobile.enabled
          ? "Starting..."
          : "Off";
  const now = new Date();

  return (
    <div className="flex flex-col gap-8" data-testid="settings-mobile">
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-medium">Mobile access</h2>
          <p className="text-xs text-muted-foreground">
            Use Toko on your phone: write cards offline, send them to your agents, read the replies.
          </p>
        </div>
        <p
          role="status"
          data-testid="mobile-status"
          className={cn(
            "flex items-center gap-1.5 text-xs text-muted-foreground",
            status.kind === "error" && "text-destructive",
          )}
        >
          {status.kind === "running" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-emerald-500" />}
          <span className="min-w-0 break-all">{statusText}</span>
        </p>

        <div className="flex flex-col gap-1.5">
          <span id="mobile-mode-label" className="text-sm font-medium">
            Connection
          </span>
          <div role="radiogroup" aria-labelledby="mobile-mode-label" className="flex flex-wrap gap-2">
            {(
              [
                ["direct", "Direct (VPN or local network)"],
                ["tunnel", "Tunnel (public HTTPS address)"],
              ] as const
            ).map(([mode, label]) => (
              <Button
                key={mode}
                role="radio"
                aria-checked={choice === mode}
                variant={choice === mode ? "secondary" : "outline"}
                size="sm"
                data-testid={`mobile-mode-${mode}`}
                className={cn(choice === mode && "ring-1 ring-primary")}
                onClick={() => choose(mode)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        {choice === "tunnel" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mobile-public-url" className="text-sm">
              Public address
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="mobile-public-url"
                data-testid="mobile-public-url"
                value={publicDraft}
                placeholder="https://toko.tail1234.ts.net"
                aria-invalid={publicError !== null}
                aria-describedby="mobile-public-url-help"
                onChange={(event) => setPublicDraft(event.target.value)}
                onBlur={() => savePublicUrl(publicDraft)}
                className="min-w-0 flex-1 font-mono text-xs"
              />
              <Button variant="outline" size="sm" data-testid="mobile-detect-tailscale" disabled={detectingTailscale} onClick={() => void detectTailscale()}>
                {detectingTailscale && <Loader2 aria-hidden className="animate-spin" />}
                Detect Tailscale address
              </Button>
            </div>
            {publicError !== null && (
              <p data-testid="mobile-public-url-error" className="text-xs text-destructive">
                {publicError}
              </p>
            )}
            {tailscaleError !== null && (
              <p data-testid="mobile-tailscale-error" className="text-xs break-all text-destructive">
                {tailscaleError}
              </p>
            )}
            <div id="mobile-public-url-help" data-testid="mobile-tunnel-help" className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              <p>Toko listens on 127.0.0.1 only. With Tailscale, run this command once on this computer:</p>
              <div className="flex items-center gap-2">
                <code data-testid="mobile-funnel-command" className="rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-xs text-foreground select-all">
                  {funnelCommand}
                </code>
                <Button variant="outline" size="sm" data-testid="mobile-copy-funnel" onClick={() => void copyCommand()}>
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p>
                Another tunnel also works (a Cloudflare tunnel, a reverse proxy): send its public HTTPS address to
                http://127.0.0.1:{mobile.port}. Toko does not start or stop the tunnel.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mobile-address" className="text-sm">
              Address
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="mobile-address"
                data-testid="mobile-address"
                value={addressDraft}
                placeholder={detected ?? "For example 10.8.0.2"}
                aria-describedby="mobile-address-help"
                onChange={(event) => setAddressDraft(event.target.value)}
                onBlur={() => {
                  const address = addressDraft.trim();
                  setAddressDraft(address);
                  if (address !== mobile.address) setMobile({ address });
                }}
                className="min-w-0 flex-1 font-mono text-xs"
              />
              <Button variant="outline" size="sm" data-testid="mobile-detect" disabled={detecting} onClick={() => void detect()}>
                {detecting && <Loader2 aria-hidden className="animate-spin" />}
                Detect
              </Button>
            </div>
            <p id="mobile-address-help" className="text-xs text-muted-foreground">
              The IP address of this computer that the phone can reach: the VPN address (WireGuard) or the address on your
              network. Empty: the detected address.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mobile-port" className="text-sm">
            Port
          </Label>
          <Input
            id="mobile-port"
            data-testid="mobile-port"
            type="number"
            inputMode="numeric"
            min={PORT_RANGE.min}
            max={PORT_RANGE.max}
            value={portDraft}
            aria-invalid={portError !== null}
            aria-describedby={portError === null ? undefined : "mobile-port-error"}
            onChange={(event) => setPortDraft(event.target.value)}
            onBlur={() => {
              if (portError === null && port !== mobile.port) setMobile({ port });
            }}
            className="w-32 font-mono text-xs"
          />
          {portError !== null && (
            <p id="mobile-port-error" data-testid="mobile-port-error" className="text-xs text-destructive">
              {portError}
            </p>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-medium">Paired phones</h2>
            <p className="text-xs text-muted-foreground">
              {status.kind === "running" ? "Show a QR code and scan it with the phone." : "Turn on mobile access to pair a phone."}
            </p>
          </div>
          <Button variant="outline" size="sm" data-testid="mobile-pair" disabled={status.kind !== "running" || pairing} onClick={() => void pair()}>
            {pairing && <Loader2 aria-hidden className="animate-spin" />}
            Pair a phone
          </Button>
        </div>
        {devices.length === 0 ? (
          <p data-testid="mobile-no-devices" className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
            No paired phone yet.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {devices.map((device) => (
              <DeviceRow key={device.id} device={device} now={now} onRevoke={() => setRevoking(device)} />
            ))}
          </div>
        )}
        <p data-testid="mobile-note" className="text-xs text-muted-foreground">
          Anyone with a paired phone can send prompts to your agents. Revoke a lost phone. A changed address is a new app on
          the phone. A phone not seen for 30 days is removed.
        </p>
      </section>

      <PairDialog serverUrl={status.kind === "running" ? status.url : null} tunnel={mobile.mode === "tunnel"} />

      <Dialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <DialogContent data-testid="mobile-revoke-dialog" className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Revoke {revoking?.name ?? "phone"}?</DialogTitle>
            <DialogDescription>This phone can no longer use Toko. To use it again, pair it again.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" data-testid="mobile-revoke-cancel" onClick={() => setRevoking(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="mobile-revoke-confirm"
              onClick={() => {
                if (revoking !== null) void revokeMobileDevice(revoking.id);
                setRevoking(null);
              }}
            >
              Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
