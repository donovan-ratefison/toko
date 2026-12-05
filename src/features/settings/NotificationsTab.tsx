// Settings, Notifications tab: the channels of each event (In app, Desktop, Phone) and the ntfy phone push.
// The ntfy access token is in the app_setting table, never in localStorage.
import { useEffect, useState } from "react";
import { Check, Copy, Loader2, RefreshCw } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import {
  NOTIFY_EVENTS,
  NTFY_DEFAULT_SERVER,
  NTFY_TOKEN_SETTING,
  newNtfyTopic,
  validNtfyServer,
  validNtfyTopic,
  type NotifyChannels,
  type NotifyEvent,
  type NotifySettings,
  type NtfySettings,
} from "@/domain/notify-settings";
import { useCopyFlash } from "@/features/common/copy-flash";
import { platform } from "@/platform";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Switch } from "@/ui/switch";
import { cn } from "@/lib/utils";

const EVENTS: Record<NotifyEvent, { label: string; help: string }> = {
  reminder: { label: "Reminder due", help: "A card reminder is due. The bell always lists it." },
  agentFinished: { label: "Agent finished", help: "An agent replied to a card that Toko sent." },
  agentFailed: { label: "Agent failed", help: "A send failed or stopped with an error." },
  agentBlocked: { label: "Agent needs you", help: "An agent is blocked and waits for an approval." },
  agentDone: { label: "Agent done", help: "An agent ended its turn, also outside Toko sends." },
  cardsReceived: { label: "Cards received", help: "Cards came from another computer. The bell always lists them." },
};

const CHANNELS: { key: keyof NotifyChannels; label: string; aria: string }[] = [
  { key: "app", label: "In app", aria: "in app" },
  { key: "desktop", label: "Desktop", aria: "desktop" },
  { key: "ntfy", label: "Phone", aria: "phone" },
];

function CopyButton({ text, testId, label }: { text: string; testId: string; label: string }) {
  const [copied, flash] = useCopyFlash();
  return (
    <Button
      variant="outline"
      size="sm"
      data-testid={testId}
      aria-label={label}
      disabled={text === ""}
      onClick={() => void platform.writeClipboardText(text).then(flash)}
    >
      {copied ? <Check aria-hidden className="text-emerald-600 dark:text-emerald-400" /> : <Copy aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** A checkbox with its label and help on the right. */
function CheckRow({
  id,
  label,
  help,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        data-testid={id}
        aria-describedby={`${id}-help`}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <div className="min-w-0">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      </div>
    </div>
  );
}

/** The text of the push when an agent finishes a card (H58), with the placeholders of NTFY_TEMPLATE_VARS. */
const NTFY_TEMPLATE_HELP =
  "Text of the phone push when an agent finishes a card. Placeholders: {{agent}} {{status}} {{card}} {{duration}} {{error}} {{reply}}. The reply shows the first words of the answer.";

export function NotificationsTab() {
  const notifications = useAppStore((s) => s.settings.notifications);
  const setSettings = useAppStore((s) => s.setSettings);
  const { events, ntfy } = notifications;
  const [serverDraft, setServerDraft] = useState(ntfy.server);
  const [topicDraft, setTopicDraft] = useState(ntfy.topic);
  const [hasToken, setHasToken] = useState<boolean | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [test, setTest] = useState<{ phase: "running" | "ok" | "error"; detail: string } | null>(null);

  useEffect(() => {
    let alive = true;
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    void repos.appSettings.get(NTFY_TOKEN_SETTING).then((token) => {
      if (alive) setHasToken(token !== null && token !== "");
    });
    return () => {
      alive = false;
    };
  }, []);

  const setNotify = (patch: Partial<NotifySettings>) => setSettings({ notifications: { ...notifications, ...patch } });
  const setNtfy = (patch: Partial<NtfySettings>) => setNotify({ ntfy: { ...ntfy, ...patch } });

  const setChannel = (event: NotifyEvent, channel: keyof NotifyChannels, on: boolean) => {
    setNotify({ events: { ...events, [event]: { ...events[event], [channel]: on } } });
    // A click is a user gesture: the system can ask for the permission now.
    if (channel === "desktop" && on) void platform.askDesktopPermission();
  };

  const setTopic = (topic: string) => {
    setTopicDraft(topic);
    setNtfy({ topic });
  };

  const enable = (enabled: boolean) => {
    // The first activation makes a topic that is hard to guess.
    const topic = enabled && !validNtfyTopic(ntfy.topic) ? newNtfyTopic() : ntfy.topic;
    setTopicDraft(topic);
    setNtfy({ enabled, topic });
  };

  // A final slash is removed; empty is the default server.
  const serverValue = serverDraft.trim().replace(/\/+$/, "") || NTFY_DEFAULT_SERVER;
  const serverError = validNtfyServer(serverValue) ? null : "Use an https address, or http for localhost and 127.0.0.1.";
  const topicValue = topicDraft.trim();
  const topicError = validNtfyTopic(topicValue) ? null : "Use 1 to 64 letters, digits, - or _.";
  const subscribeUrl = validNtfyTopic(ntfy.topic) ? `${ntfy.server}/${ntfy.topic}` : "";

  async function saveToken(): Promise<void> {
    const repos = useAppStore.getState().repos;
    const trimmed = tokenDraft.trim();
    if (repos === null || trimmed === "") return;
    await repos.appSettings.set(NTFY_TOKEN_SETTING, trimmed);
    setTokenDraft("");
    setHasToken(true);
  }

  async function clearToken(): Promise<void> {
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    await repos.appSettings.delete(NTFY_TOKEN_SETTING);
    setTokenDraft("");
    setHasToken(false);
  }

  async function sendTest(): Promise<void> {
    setTest({ phase: "running", detail: "Sending..." });
    try {
      const token = (await useAppStore.getState().repos?.appSettings.get(NTFY_TOKEN_SETTING)) ?? null;
      await platform.publishNtfy({ server: ntfy.server, topic: ntfy.topic, title: "Toko", message: "Toko test notification", priority: 3, token });
      setTest({ phase: "ok", detail: "Sent. Check the ntfy app on your phone." });
    } catch (error) {
      setTest({ phase: "error", detail: errorText(error) });
    }
  }

  return (
    <div className="flex flex-col gap-8" data-testid="settings-notifications">
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-medium">What you get</h2>
          <p className="text-xs text-muted-foreground">Choose the channels of each event.</p>
        </div>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="p-3 text-left font-medium">
                  Event
                </th>
                {CHANNELS.map((channel) => (
                  <th key={channel.key} scope="col" className="w-16 px-1 py-3 text-center font-medium sm:w-20">
                    {channel.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {NOTIFY_EVENTS.map((event) => (
                <tr key={event} data-testid={`notify-row-${event}`}>
                  <th scope="row" className="p-3 text-left font-normal">
                    <p className="font-medium">{EVENTS[event].label}</p>
                    <p className="text-xs text-muted-foreground">{EVENTS[event].help}</p>
                  </th>
                  {CHANNELS.map((channel) => (
                    <td key={channel.key} className="px-1 py-3 text-center align-middle">
                      <Checkbox
                        data-testid={`notify-${event}-${channel.key}`}
                        aria-label={`${EVENTS[event].label}: ${channel.aria}`}
                        checked={events[event][channel.key]}
                        disabled={channel.key === "ntfy" && !ntfy.enabled}
                        onCheckedChange={(checked) => setChannel(event, channel.key, checked === true)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {!ntfy.enabled && <p data-testid="notify-phone-off">To use the Phone column, enable phone notifications below.</p>}
          <p>
            {ntfy.backgroundOnly
              ? "Desktop and Phone notifications come only when Toko is in the background."
              : "Desktop notifications come only when Toko is in the background. Phone notifications always come."}
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-medium">Phone notifications (ntfy)</h2>
            <p className="text-xs text-muted-foreground">
              Push notifications to your phone with ntfy.sh or your own ntfy server.
            </p>
          </div>
          <Label htmlFor="notify-ntfy-enabled" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-medium">
            Enable
            <Switch id="notify-ntfy-enabled" data-testid="notify-ntfy-enabled" checked={ntfy.enabled} onCheckedChange={enable} />
          </Label>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notify-ntfy-server" className="text-sm">
            Server
          </Label>
          <Input
            id="notify-ntfy-server"
            data-testid="notify-ntfy-server"
            value={serverDraft}
            placeholder={NTFY_DEFAULT_SERVER}
            aria-invalid={serverError !== null}
            aria-describedby={serverError === null ? undefined : "notify-ntfy-server-error"}
            onChange={(event) => setServerDraft(event.target.value)}
            onBlur={() => {
              if (serverError !== null) return;
              setServerDraft(serverValue);
              if (serverValue !== ntfy.server) setNtfy({ server: serverValue });
            }}
            className="font-mono text-xs"
          />
          {serverError !== null && (
            <p id="notify-ntfy-server-error" data-testid="notify-ntfy-server-error" className="text-xs text-destructive">
              {serverError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notify-ntfy-topic" className="text-sm">
            Topic
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="notify-ntfy-topic"
              data-testid="notify-ntfy-topic"
              value={topicDraft}
              placeholder="Made when you enable phone notifications"
              aria-invalid={topicDraft !== "" && topicError !== null}
              aria-describedby={topicDraft !== "" && topicError !== null ? "notify-ntfy-topic-error" : undefined}
              onChange={(event) => setTopicDraft(event.target.value)}
              onBlur={() => {
                if (topicValue === "") setTopicDraft(ntfy.topic);
                else if (topicError === null && topicValue !== ntfy.topic) setTopic(topicValue);
              }}
              className="min-w-0 flex-1 font-mono text-xs"
            />
            <Button variant="outline" size="sm" data-testid="notify-ntfy-regenerate" onClick={() => setTopic(newNtfyTopic())}>
              <RefreshCw aria-hidden />
              Regenerate
            </Button>
            <CopyButton text={ntfy.topic} testId="notify-ntfy-topic-copy" label="Copy the topic" />
          </div>
          {topicDraft !== "" && topicError !== null && (
            <p id="notify-ntfy-topic-error" data-testid="notify-ntfy-topic-error" className="text-xs text-destructive">
              {topicError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Subscribe address</p>
          <div className="flex items-center gap-2">
            <code
              data-testid="notify-ntfy-address"
              className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs"
            >
              {subscribeUrl === "" ? "No topic yet" : subscribeUrl}
            </code>
            <CopyButton text={subscribeUrl} testId="notify-ntfy-address-copy" label="Copy the subscribe address" />
          </div>
          <p className="text-xs text-muted-foreground">
            Subscribe to this topic in the ntfy app. Anyone who knows the topic can read it: keep it secret.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notify-ntfy-token" className="text-sm">
            Access token
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="notify-ntfy-token"
              type="password"
              data-testid="notify-ntfy-token"
              value={tokenDraft}
              placeholder={hasToken === true ? "Replace the saved token" : "Optional, for example tk_..."}
              aria-describedby="notify-ntfy-token-help"
              onChange={(event) => setTokenDraft(event.target.value)}
              className="min-w-0 flex-1"
            />
            <Button variant="outline" size="sm" data-testid="notify-ntfy-token-save" disabled={tokenDraft.trim() === ""} onClick={() => void saveToken()}>
              Save
            </Button>
            <Button variant="outline" size="sm" data-testid="notify-ntfy-token-clear" disabled={hasToken !== true} onClick={() => void clearToken()}>
              Clear
            </Button>
          </div>
          <p id="notify-ntfy-token-help" className="text-xs text-muted-foreground">
            {hasToken === true
              ? "Stored in the local database, never in exports."
              : "Only for a protected topic. Stored in the local database, never in exports."}
          </p>
        </div>

        <CheckRow
          id="notify-ntfy-include-title"
          label="Include the card title"
          help='Off: the push says only what happened, for example "A card reminder is due."'
          checked={ntfy.includeTitle}
          onChange={(includeTitle) => setNtfy({ includeTitle })}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notify-ntfy-template" className="text-sm">
            Push template
          </Label>
          <Input
            id="notify-ntfy-template"
            data-testid="notify-ntfy-template"
            value={ntfy.template}
            placeholder={'Empty: the default texts. For example "{{agent}} · {{card}} ({{duration}})"'}
            onChange={(event) => setNtfy({ template: event.target.value })}
            className="font-mono text-xs"
          />
          <p className="text-xs text-muted-foreground">
            {NTFY_TEMPLATE_HELP} A push that stays empty keeps the default text.
          </p>
        </div>
        <CheckRow
          id="notify-ntfy-background-only"
          label="Only when Toko is in the background"
          help="Off: the phone also gets the notifications while you use Toko."
          checked={ntfy.backgroundOnly}
          onChange={(backgroundOnly) => setNtfy({ backgroundOnly })}
        />

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            data-testid="notify-ntfy-test"
            disabled={!validNtfyTopic(ntfy.topic) || test?.phase === "running"}
            onClick={() => void sendTest()}
          >
            {test?.phase === "running" && <Loader2 aria-hidden className="size-4 animate-spin" />}
            Send test
          </Button>
          {test !== null && (
            <p
              role="status"
              data-testid="notify-ntfy-test-status"
              className={cn(
                "text-xs",
                test.phase === "ok" && "text-emerald-600 dark:text-emerald-400",
                test.phase === "error" && "text-destructive",
                test.phase === "running" && "text-muted-foreground",
              )}
            >
              {test.detail}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
