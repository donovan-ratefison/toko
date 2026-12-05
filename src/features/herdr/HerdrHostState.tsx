// Panel of a host that does not answer: not found, not running, unreachable (change herdr-integration, design 5.9).
// Shown in the Herdr sidebar instead of the pane list of the host. A host of Herdr 2 has its own texts (change herdr2).
import { useState, type ReactNode } from "react";
import { ExternalLink, PackageX, Power, RefreshCw, ServerOff, type LucideIcon } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import { notify } from "@/app/notify";
import { HC_LOCAL_HOST_ID, type HerdrHostState as HostState } from "@/domain/herdr";
import { timeLabel } from "@/domain/dates";
import { isHcHost } from "@/herdr/view";
import { platform } from "@/platform";
import { Button } from "@/ui/button";

export const HERDR_INSTALL_URL = "https://herdr.dev";

function Panel({
  kind,
  icon: Icon,
  title,
  text,
  children,
}: {
  kind: string;
  icon: LucideIcon;
  title: string;
  text: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      data-testid="herdr-host-state"
      data-kind={kind}
      className="flex flex-col items-start gap-2 rounded-md border border-border p-3"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
      </span>
      <p className="text-[13px] font-semibold">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

/** "<message>. Last seen at HH:MM." or "<message>." */
export function unreachableText(message: string, lastSeenAt: string | null): string {
  const sentence = `${message.trim().replace(/\.+$/, "")}.`;
  return lastSeenAt === null ? sentence : `${sentence} Last seen at ${timeLabel(lastSeenAt, new Date())}.`;
}

/** Install guide. The webview cannot open a browser: a click copies the address. */
export function InstallGuideButton({ className }: { className?: string }) {
  return (
    <Button
      variant="outline"
      size="xs"
      className={className}
      data-testid="herdr-install-guide"
      title="Copy the address of the install guide"
      onClick={() =>
        void platform
          .writeClipboardText(HERDR_INSTALL_URL)
          .then(() => notify(`Link copied: ${HERDR_INSTALL_URL}`, undefined, { success: true }))
          .catch((reason: unknown) => notify(errorText(reason)))
      }
    >
      <ExternalLink aria-hidden />
      Install guide
    </Button>
  );
}

/** Start Herdr: disabled while the server starts. */
export function StartHerdrButton() {
  const startHerdrServer = useAppStore((s) => s.startHerdrServer);
  const [starting, setStarting] = useState(false);
  return (
    <Button
      size="xs"
      data-testid="herdr-start-server"
      disabled={starting}
      onClick={() => {
        setStarting(true);
        void startHerdrServer().finally(() => setStarting(false));
      }}
    >
      Start Herdr
    </Button>
  );
}

/** Start Herdr 2: runs "hc server start" (the transport does it for an hc program), then reads the hosts again.
 * Disabled while the server starts. */
export function StartHcButton() {
  const refreshHerdr = useAppStore((s) => s.refreshHerdr);
  const program = useAppStore((s) => s.herdrHcProgram);
  const [starting, setStarting] = useState(false);
  const start = async () => {
    setStarting(true);
    try {
      await platform.herdr.startServer(program ?? "hc");
      // Same pause as Start Herdr: the server needs a moment before it answers.
      await new Promise((resolve) => setTimeout(resolve, 500));
      await refreshHerdr(HC_LOCAL_HOST_ID);
    } catch (error) {
      notify(errorText(error));
    } finally {
      setStarting(false);
    }
  };
  return (
    <Button size="xs" data-testid="hc-start-server" disabled={starting} onClick={() => void start()}>
      Start Herdr 2
    </Button>
  );
}

export function HerdrHostState({
  hostId,
  hostName,
  state,
}: {
  hostId: string;
  hostName: string;
  state: Extract<HostState, { kind: "not-found" | "not-running" | "unreachable" }>;
}) {
  const refreshHerdr = useAppStore((s) => s.refreshHerdr);
  if (isHcHost(hostId) && state.kind === "not-found") {
    return (
      <Panel
        kind="not-found"
        icon={PackageX}
        title="Herdr 2 not found"
        text="hc was not found. Install Herdr 2 or set its path in Settings > Herdr 2."
      >
        {null}
      </Panel>
    );
  }
  if (isHcHost(hostId) && state.kind === "not-running") {
    return (
      <Panel
        kind="not-running"
        icon={Power}
        title="Herdr 2 is not running"
        text="Toko starts the hc server in the background."
      >
        <div className="mt-1">
          <StartHcButton />
        </div>
      </Panel>
    );
  }
  if (state.kind === "not-found") {
    return (
      <Panel
        kind="not-found"
        icon={PackageX}
        title="Herdr not found"
        text="Install Herdr to send cards to agents and terminals."
      >
        <InstallGuideButton className="mt-1" />
      </Panel>
    );
  }
  if (state.kind === "not-running") {
    return (
      <Panel
        kind="not-running"
        icon={Power}
        title="Herdr is not running"
        text={
          <>
            Toko starts the Herdr server in the background. Run <span className="font-mono">herdr</span> in a
            terminal to see it.
          </>
        }
      >
        <div className="mt-1">
          <StartHerdrButton />
        </div>
      </Panel>
    );
  }
  return (
    <Panel
      kind="unreachable"
      icon={ServerOff}
      title={`Can't reach ${hostName}`}
      text={unreachableText(state.message, state.lastSeenAt)}
    >
      <Button
        variant="outline"
        size="xs"
        className="mt-1"
        data-testid="herdr-retry"
        onClick={() => void refreshHerdr(hostId)}
      >
        <RefreshCw aria-hidden />
        Retry
      </Button>
    </Panel>
  );
}
