import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFY_SETTINGS,
  newNtfyTopic,
  notifyRoute,
  ntfyReplyExcerpt,
  renderNtfyTemplate,
  validNtfyServer,
  validNtfyTopic,
  type NotifySettings,
} from "./notify-settings";

describe("validNtfyServer", () => {
  it("accepts https on any host and http on this computer only", () => {
    expect(validNtfyServer("https://ntfy.sh")).toBe(true);
    expect(validNtfyServer("https://ntfy.example.com:8443")).toBe(true);
    expect(validNtfyServer("http://localhost:8080")).toBe(true);
    expect(validNtfyServer("http://127.0.0.1")).toBe(true);
    expect(validNtfyServer("http://ntfy.sh")).toBe(false);
    expect(validNtfyServer("https://ntfy.sh/")).toBe(false);
    expect(validNtfyServer("ftp://ntfy.sh")).toBe(false);
    expect(validNtfyServer("ntfy.sh")).toBe(false);
    expect(validNtfyServer("")).toBe(false);
  });
});

describe("validNtfyTopic", () => {
  it("accepts 1 to 64 letters, digits, - and _", () => {
    expect(validNtfyTopic("toko-abc_123")).toBe(true);
    expect(validNtfyTopic("a".repeat(64))).toBe(true);
    expect(validNtfyTopic("a".repeat(65))).toBe(false);
    expect(validNtfyTopic("")).toBe(false);
    expect(validNtfyTopic("my topic")).toBe(false);
    expect(validNtfyTopic("a/b")).toBe(false);
  });
});

describe("newNtfyTopic", () => {
  it("gives toko- and 16 lowercase letters or digits, a new one each time", () => {
    const topic = newNtfyTopic();
    expect(topic).toMatch(/^toko-[a-z0-9]{16}$/);
    expect(validNtfyTopic(topic)).toBe(true);
    expect(newNtfyTopic()).not.toBe(topic);
  });
});

describe("notifyRoute", () => {
  const withNtfy = (patch: Partial<NotifySettings["ntfy"]> = {}): NotifySettings => ({
    ...DEFAULT_NOTIFY_SETTINGS,
    ntfy: { ...DEFAULT_NOTIFY_SETTINGS.ntfy, enabled: true, topic: "toko-abc", ...patch },
  });

  it("app follows the setting; desktop only without focus", () => {
    expect(notifyRoute(DEFAULT_NOTIFY_SETTINGS, "reminder", { focused: true })).toEqual({ app: true, desktop: false, ntfy: false });
    expect(notifyRoute(DEFAULT_NOTIFY_SETTINGS, "reminder", { focused: false })).toEqual({ app: true, desktop: true, ntfy: false });
    expect(notifyRoute(DEFAULT_NOTIFY_SETTINGS, "agentDone", { focused: false })).toEqual({ app: false, desktop: false, ntfy: false });
  });

  it("ntfy needs the event setting, ntfy on, a valid topic, and no focus with backgroundOnly", () => {
    expect(notifyRoute(withNtfy(), "agentFinished", { focused: false }).ntfy).toBe(true);
    expect(notifyRoute(withNtfy({ enabled: false }), "agentFinished", { focused: false }).ntfy).toBe(false);
    expect(notifyRoute(withNtfy({ topic: "" }), "agentFinished", { focused: false }).ntfy).toBe(false);
    const agentsOff = withNtfy();
    agentsOff.events = { ...agentsOff.events, agentFinished: { app: true, desktop: true, ntfy: false } };
    expect(notifyRoute(agentsOff, "agentFinished", { focused: false }).ntfy).toBe(false);
    expect(notifyRoute(agentsOff, "reminder", { focused: false }).ntfy).toBe(true);
    // backgroundOnly: no push while the window has the focus.
    expect(notifyRoute(withNtfy(), "reminder", { focused: true }).ntfy).toBe(false);
    expect(notifyRoute(withNtfy({ backgroundOnly: false }), "reminder", { focused: true }).ntfy).toBe(true);
  });
});

describe("renderNtfyTemplate (H58)", () => {
  const vars = { agent: "pi · impl-ui", status: "finished", card: "Fix the invoice total", duration: "4 min 12 s", error: "", reply: "The total is fixed. / Tests pass." };

  it("fills the known placeholders, keeps the unknown ones and drops the empty lines", () => {
    expect(renderNtfyTemplate("{{agent}} · {{card}} ({{duration}})", vars)).toBe("pi · impl-ui · Fix the invoice total (4 min 12 s)");
    expect(renderNtfyTemplate("{{reply}}", vars)).toBe("The total is fixed. / Tests pass.");
    expect(renderNtfyTemplate("{{nope}} {{card}}", vars)).toBe("{{nope}} Fix the invoice total");
    // The empty lines of an empty value go, and the result is trimmed.
    expect(renderNtfyTemplate("{{card}}\n{{error}}\n{{reply}}", vars)).toBe("Fix the invoice total\nThe total is fixed. / Tests pass.");
    expect(renderNtfyTemplate("  {{error}}  ", { ...vars, reply: "" })).toBe("");
  });
});

describe("ntfyReplyExcerpt (H58)", () => {
  it("joins the lines and stays short", () => {
    expect(ntfyReplyExcerpt(null)).toBe("");
    expect(ntfyReplyExcerpt("First line\n\nSecond line")).toBe("First line / Second line");
    expect(ntfyReplyExcerpt("word ".repeat(80)).length).toBeLessThanOrEqual(201);
    expect(ntfyReplyExcerpt("word ".repeat(80))).toMatch(/…$/);
  });
});
