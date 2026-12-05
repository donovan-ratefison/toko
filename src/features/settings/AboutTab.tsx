// About tab of the settings page: logo, version, name origin, data location and main libraries.
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { TokoLogo } from "@/features/shell/TokoLogo";
import { useCopyFlash } from "@/features/common/copy-flash";
import { platform } from "@/platform";
import { MIN_SPLASH_MS } from "@/platform/splash";
import { version } from "../../../package.json";

const WEBSITE = "donovan-ratefison.mg";

/** The splash page of the start (public/splash.html) over the app, for one run of its animation. */
function SplashReplay({ onEnd }: { onEnd: () => void }) {
  // The run starts when the splash page loads, not at mount: the end of the animation stays visible.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(onEnd, MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [loaded, onEnd]);
  return createPortal(
    <div
      data-testid="splash-replay"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm"
    >
      <iframe
        src="/splash.html"
        title="Toko"
        className="h-[220px] w-[560px] border-0"
        onLoad={() => setLoaded(true)}
      />
    </div>,
    document.body,
  );
}

export function AboutTab() {
  const [copied, flash] = useCopyFlash();
  // Each click starts a new run: the key remounts the splash page.
  const [replay, setReplay] = useState(0);
  const endReplay = useCallback(() => setReplay(0), []);
  return (
    <section data-testid="settings-about" className="flex flex-col gap-4">
      <button
        type="button"
        data-testid="about-replay-splash"
        title="Play the start animation"
        className="self-start rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={() => setReplay((n) => n + 1)}
      >
        <TokoLogo scale={2} testId="about-logo" />
      </button>
      {replay > 0 && <SplashReplay key={replay} onEnd={endReplay} />}
      <div>
        <p data-testid="about-version" className="text-sm font-medium">Version {version}</p>
        <p className="text-xs text-muted-foreground">
          A local workspace to write, organize and reuse prompts on boards.
        </p>
      </div>

      <div>
        <h2 className="text-sm font-medium">The name</h2>
        <p className="text-xs text-muted-foreground">
          In Malagasy, toko [took] are the three stones that hold the pot over the fire. The word also means a set or
          a batch: a group of things that go together, like the cards on a board.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Toko is the place to <em className="font-semibold">cook your prompts</em>.
        </p>
      </div>

      <div>
        <h2 className="text-sm font-medium">Your data</h2>
        <p className="text-xs text-muted-foreground">
          Toko keeps all data on this computer. Nothing leaves it, except the requests you send to the AI provider.
        </p>
        <p className="mt-1 break-all font-mono text-xs">~/.config/mg.toko/toko.db</p>
      </div>

      <div>
        <h2 className="text-sm font-medium">Built with</h2>
        <p className="text-xs text-muted-foreground">Tauri, React, React Flow, Tiptap, SQLite</p>
      </div>

      {/* The webview cannot open a browser: a click copies the address. */}
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        © 2026
        <button
          type="button"
          data-testid="about-website"
          title="Copy the address"
          className="underline underline-offset-2 hover:text-foreground"
          onClick={() => void platform.writeClipboardText(WEBSITE).then(flash)}
        >
          {WEBSITE}
        </button>
        {copied && (
          <span className="flex items-center gap-0.5">
            <Check aria-hidden className="size-3 text-green-600 dark:text-green-400" />
            Copied
          </span>
        )}
      </p>
    </section>
  );
}
