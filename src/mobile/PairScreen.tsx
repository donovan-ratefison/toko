// Pair: the page has no token. The QR code of Settings > Mobile access opens the page with #pair=<code>.
import { useState } from "react";
import { MOBILE_LIMITS, type PairResponse } from "@/domain/mobile";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { api } from "./api";
import { loadDevice } from "./storage";
import { useMobileStore } from "./store";

/** A short device name from the user agent. The owner can change it. */
function defaultName(): string {
  const agent = navigator.userAgent;
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return "Android phone";
  return "Phone";
}

export function PairScreen({ code, onPaired }: { code: string | null; onPaired(): void }) {
  const [name, setName] = useState(() => loadDevice()?.name ?? defaultName());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pair(): Promise<void> {
    if (code === null) return;
    setBusy(true);
    setError(null);
    const deviceName = name.trim() || defaultName();
    const result = await api<PairResponse>("pair", { code, deviceName });
    setBusy(false);
    if (!result.ok) {
      setError(result.offline ? "Toko is not reachable. Check the network and that Toko runs, then try again." : result.error);
      return;
    }
    useMobileStore.getState().paired(result.data, deviceName);
    onPaired();
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto px-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Toko</h1>
        <p className="text-base text-muted-foreground">
          {code === null
            ? "This phone is not paired. Scan the QR code in Toko > Settings > Mobile access."
            : "Pair this phone with Toko. The name shows in Settings > Mobile access."}
        </p>
      </div>
      {code !== null && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void pair();
          }}
        >
          <Label htmlFor="pair-name">Phone name</Label>
          <Input
            id="pair-name"
            value={name}
            maxLength={MOBILE_LIMITS.maxDeviceNameChars}
            autoComplete="off"
            className="h-11 text-base md:text-base"
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" className="h-11 text-base" disabled={busy}>
            {busy ? "Pairing..." : "Pair this phone"}
          </Button>
          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      )}
    </main>
  );
}
