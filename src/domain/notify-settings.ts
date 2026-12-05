// Notification settings: the channels of each event, and the ntfy phone push. Pure module, no I/O.

export type NotifyEvent = "reminder" | "agentFinished" | "agentFailed" | "agentBlocked" | "agentDone" | "cardsReceived";

export const NOTIFY_EVENTS: NotifyEvent[] = ["reminder", "agentFinished", "agentFailed", "agentBlocked", "agentDone", "cardsReceived"];

/** app: a toast in Toko. desktop: a system notification. ntfy: a push on the phone. */
export interface NotifyChannels {
  app: boolean;
  desktop: boolean;
  ntfy: boolean;
}

/** The phone push of one send: the global channels decide, or the send forces or mutes it. */
export type NtfyOverride = "inherit" | "on" | "off";

export const NTFY_OVERRIDES: NtfyOverride[] = ["inherit", "on", "off"];

/** The values of the placeholders of a finish push template. */
export interface NtfyFinishVars {
  agent: string;
  /** "finished" or "failed". */
  status: string;
  card: string;
  /** Human duration of the send, for example "4 min 12 s". Empty when unknown. */
  duration: string;
  error: string;
  /** The first words of the reply. Empty without a reply. */
  reply: string;
}

/** The placeholders of a finish push, as {{name}}. Unknown {{...}} stay as they are. */
export const NTFY_TEMPLATE_VARS: readonly (keyof NtfyFinishVars)[] = ["agent", "status", "card", "duration", "error", "reply"];

/** Renders the push text of a finish from the template of the settings. An empty result falls back to the
 * default texts. */
export function renderNtfyTemplate(template: string, vars: NtfyFinishVars): string {
  const out = template.replace(/\{\{(\w+)\}\}/g, (whole, raw: string) => {
    const key = raw as keyof NtfyFinishVars;
    return NTFY_TEMPLATE_VARS.includes(key) ? vars[key] : whole;
  });
  // An empty line per empty value: push texts stay short.
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n")
    .trim();
}

/** The first words of a reply for a push: the lines joined with " / ", cut at {{max}} characters. */
export function ntfyReplyExcerpt(text: string | null, max = 200): string {
  if (text === null) return "";
  const joined = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" / ");
  if (joined.length <= max) return joined;
  const cut = joined.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > max / 2 ? at : max)}…`;
}

export interface NtfySettings {
  enabled: boolean;
  /** Server root, without a final slash, for example "https://ntfy.sh". */
  server: string;
  /** Empty until the first activation. */
  topic: string;
  /** The push text has the card titles. Off: a generic text. */
  includeTitle: boolean;
  /** Push only when the Toko window has no focus. */
  backgroundOnly: boolean;
  /** Text of the push when an agent finishes a card (H58), with {{agent}} {{status}} {{card}} {{duration}}
   * {{error}} {{reply}}. Empty: the generic texts. */
  template: string;
}

/** Settings.notifications. Kept in localStorage. The ntfy access token is in app_setting (NTFY_TOKEN_SETTING). */
export interface NotifySettings {
  events: Record<NotifyEvent, NotifyChannels>;
  ntfy: NtfySettings;
}

export const NTFY_TOKEN_SETTING = "ntfy.token";
export const NTFY_DEFAULT_SERVER = "https://ntfy.sh";

const all = (on: boolean): NotifyChannels => ({ app: on, desktop: on, ntfy: on });

export const DEFAULT_NOTIFY_SETTINGS: NotifySettings = {
  events: {
    reminder: all(true),
    agentFinished: all(true),
    agentFailed: all(true),
    agentBlocked: all(true),
    agentDone: all(false),
    cardsReceived: all(true),
  },
  ntfy: { enabled: false, server: NTFY_DEFAULT_SERVER, topic: "", includeTitle: false, backgroundOnly: true, template: "" },
};

/** ntfy priority of each event (1 min, 3 default, 5 max). */
export const NTFY_PRIORITY: Record<NotifyEvent, number> = {
  reminder: 3,
  agentFinished: 3,
  agentFailed: 4,
  agentBlocked: 4,
  agentDone: 2,
  cardsReceived: 3,
};

/** Push text when the card titles stay out of the push. */
export const NTFY_GENERIC_MESSAGE: Record<NotifyEvent, string> = {
  reminder: "A card reminder is due.",
  agentFinished: "An agent finished a card.",
  agentFailed: "An agent send failed.",
  agentBlocked: "An agent waits for your approval.",
  agentDone: "An agent ended its turn.",
  cardsReceived: "Cards arrived from another computer.",
};

/** https on any host, http only on this computer (localhost, 127.0.0.1). No final slash. */
export function validNtfyServer(url: string): boolean {
  if (url.endsWith("/")) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") return parsed.hostname !== "";
  return parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
}

export function validNtfyTopic(topic: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(topic);
}

const TOPIC_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

/** "toko-" and 16 random characters: hard to guess, because anyone who knows the topic can read it. */
export function newNtfyTopic(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // ponytail: modulo 36 of a byte is a little biased; fine for a topic name.
  return "toko-" + Array.from(bytes, (byte) => TOPIC_CHARS[byte % TOPIC_CHARS.length]).join("");
}

/** The channels to serve for this event. Desktop only when the window has no focus. */
export function notifyRoute(settings: NotifySettings, event: NotifyEvent, { focused }: { focused: boolean }): NotifyChannels {
  const channels = settings.events[event];
  const { ntfy } = settings;
  return {
    app: channels.app,
    desktop: channels.desktop && !focused,
    ntfy: channels.ntfy && ntfy.enabled && validNtfyTopic(ntfy.topic) && (!ntfy.backgroundOnly || !focused),
  };
}
