// @vitest-environment jsdom
import { DEFAULT_DIRECT_SETTINGS, DEFAULT_HC_SETTINGS, DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { DEFAULT_NOTIFY_SETTINGS } from "@/domain/notify-settings";
import { DEFAULT_MOBILE_SETTINGS, DEFAULT_THREAD_VIEW_SETTINGS, MOBILE_DEFAULT_PORT } from "@/domain/mobile";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Settings } from "@/app/state";
import {
  DEFAULT_SETTINGS,
  loadFloatingSize,
  loadLastBoardId,
  loadPromptTemplatesSeeded,
  loadRobotsSeeded,
  loadSettings,
  saveFloatingSize,
  savePromptTemplatesSeeded,
  saveLastBoardId,
  saveSettings,
} from "./storage";

describe("platform storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    delete (globalThis as { isTauri?: boolean }).isTauri;
  });

  it("trusts the robots seeded flag only on the desktop, where the data persists", () => {
    localStorage.setItem("toko-robots-seeded", "true");
    expect(loadRobotsSeeded()).toBe(false);
    (globalThis as { isTauri?: boolean }).isTauri = true;
    expect(loadRobotsSeeded()).toBe(true);
  });

  it("trusts the prompt templates seeded flag only on the desktop", () => {
    savePromptTemplatesSeeded();
    expect(localStorage.getItem("toko-prompt-templates-seeded")).toBe("true");
    expect(loadPromptTemplatesSeeded()).toBe(false);
    (globalThis as { isTauri?: boolean }).isTauri = true;
    expect(loadPromptTemplatesSeeded()).toBe(true);
  });

  it("returns the defaults when nothing is stored, with all features off (a new install)", () => {
    const features = { robots: false, planner: false, mods: false, widget: false, day: false, stats: false };
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, features, startGuide: "pending" });
    expect(loadLastBoardId()).toBeNull();
  });

  it("opens the start guide only on a new install", () => {
    expect(loadSettings().startGuide).toBe("pending");
    localStorage.setItem("toko-settings", JSON.stringify({ theme: "dark" }));
    expect(loadSettings().startGuide).toBe("done");
    localStorage.setItem("toko-settings", JSON.stringify({ startGuide: "maybe" }));
    expect(loadSettings().startGuide).toBe("done");
  });

  it("turns all features on for an existing install without the features group", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ theme: "dark" }));
    expect(loadSettings().features).toEqual({ robots: true, planner: true, mods: true, widget: true, day: true, stats: true });
  });

  it("keeps each valid stored feature, and a missing or bad one is on", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ features: { robots: false, planner: "no", mods: false, day: null, stats: true } }));
    expect(loadSettings().features).toEqual({ robots: false, planner: true, mods: false, widget: true, day: true, stats: true });
  });

  it("returns the defaults on invalid JSON", () => {
    localStorage.setItem("toko-settings", "{not json");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("falls back per field when a value is invalid", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({
        copyFormat: "html",
        markSentOnCopy: "yes",
        theme: "blue",
        canvasBackground: "stripes",
        showArchivedOnBoard: "true",
        sidebarWidth: "wide",
        inspectorWidth: null,
      }),
    );
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the valid fields and defaults the others", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ copyFormat: "plain", theme: "dark", canvasBackground: "notebook", unknown: 1 }),
    );
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, copyFormat: "plain", theme: "dark", canvasBackground: "notebook" });
  });

  it("keeps a valid colorTheme and defaults an invalid one", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ colorTheme: "gruvbox" }));
    expect(loadSettings().colorTheme).toBe("gruvbox");
    localStorage.setItem("toko-settings", JSON.stringify({ colorTheme: "solarized" }));
    expect(loadSettings().colorTheme).toBe(DEFAULT_SETTINGS.colorTheme);
  });

  it("clamps the sidebar and inspector widths to the allowed ranges", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ sidebarWidth: 100, inspectorWidth: 9999 }),
    );
    expect(loadSettings().sidebarWidth).toBe(180);
    expect(loadSettings().inspectorWidth).toBe(720);
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ sidebarWidth: 300, inspectorWidth: 500 }),
    );
    expect(loadSettings().sidebarWidth).toBe(300);
    expect(loadSettings().inspectorWidth).toBe(500);
  });

  it("reads folded sections as booleans and expands anything else", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ collapsedSections: { boards: true, tags: "yes" } }));
    expect(loadSettings().collapsedSections).toEqual({
      boards: true,
      tags: false,
      libraryBoard: false,
      libraryTag: false,
      libraryStatus: true,
      libraryUpdated: true,
      libraryGroup: true,
      libraryReminder: true,
      libraryOrigin: true,
      boardGroups: {},
    });
    localStorage.setItem("toko-settings", JSON.stringify({ collapsedSections: 3 }));
    expect(loadSettings().collapsedSections).toEqual({
      boards: false,
      tags: false,
      libraryBoard: false,
      libraryTag: false,
      libraryStatus: true,
      libraryUpdated: true,
      libraryGroup: true,
      libraryReminder: true,
      libraryOrigin: true,
      boardGroups: {},
    });
  });

  it("keeps only the boolean entries of showArchivedByBoard", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ showArchivedByBoard: { "board-1": true, "board-2": false, "board-3": "yes" } }),
    );
    expect(loadSettings().showArchivedByBoard).toEqual({ "board-1": true, "board-2": false });
    localStorage.setItem("toko-settings", JSON.stringify({ showArchivedByBoard: 3 }));
    expect(loadSettings().showArchivedByBoard).toEqual({});
  });

  it("keeps only the boolean entries of expandedCards", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ expandedCards: { "card-1": true, "card-2": false, "card-3": 1 } }),
    );
    expect(loadSettings().expandedCards).toEqual({ "card-1": true, "card-2": false });
    localStorage.setItem("toko-settings", JSON.stringify({}));
    expect(loadSettings().expandedCards).toEqual({});
  });

  it("reads the keys from before the rename when the new keys are missing", () => {
    localStorage.setItem("pf-settings", JSON.stringify({ theme: "dark" }));
    localStorage.setItem("pf-last-board", "board-old");
    expect(loadSettings().theme).toBe("dark");
    expect(loadLastBoardId()).toBe("board-old");
    // The new keys win when both exist.
    localStorage.setItem("toko-settings", JSON.stringify({ theme: "light" }));
    localStorage.setItem("toko-last-board", "board-new");
    expect(loadSettings().theme).toBe("light");
    expect(loadLastBoardId()).toBe("board-new");
  });

  it("keeps the sweep setting and the last sweep day only when valid", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ sweepEphemeral: false, lastSweepDay: "2026-09-21" }),
    );
    expect(loadSettings().sweepEphemeral).toBe(false);
    expect(loadSettings().lastSweepDay).toBe("2026-09-21");
    localStorage.setItem("toko-settings", JSON.stringify({ sweepEphemeral: "off", lastSweepDay: 42 }));
    expect(loadSettings().sweepEphemeral).toBe(DEFAULT_SETTINGS.sweepEphemeral);
    expect(loadSettings().lastSweepDay).toBeNull();
  });

  it("defaults each bad Herdr field and drops the bad SSH hosts", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({
        herdr: {
          enabled: "yes",
          localProgram: "",
          remoteHosts: [
            { id: "ok", label: "atlas", sshTarget: "[::1]", program: "", recentFolders: ["a", 1, "b", "c", "d", "e", "f"] },
            { id: "dash", label: "bad", sshTarget: "-oProxyCommand=x", program: "herdr", recentFolders: [] },
            { id: "space", label: "bad", sshTarget: "me@atlas; rm", program: "herdr", recentFolders: [] },
            { id: "nolabel", label: "", sshTarget: "atlas", program: "herdr", recentFolders: [] },
            { id: 7, label: "bad", sshTarget: "atlas", program: "herdr", recentFolders: [] },
            "atlas",
          ],
          replyCardDefault: 0,
          markSentOnSend: "no",
          alertBlocked: null,
          alertDone: "true",
          previewLines: 100,
          previewSource: "all",
          localRecentFolders: ["1", "2", "3", "4", "5", "6", 7],
          collapsedGroups: { "local|ws|w1": true, "local|tab|t1": "yes" },
          paneScope: "panes",
          agentColors: { "local|w1:p1": "green", "local|w1:p2": "pink", "local|w1:p3": 3, "local|w1:p4": null },
          agentCommands: { claude: "claude --dangerously-skip-permissions", vim: "vim", pi: 3, codex: null },
          templateChoices: { "local|a": { header: "c1", footer: null }, "local|b": { header: 3, footer: null }, "local|c": "c1", "local|d": { header: "c1" } },
        },
      }),
    );
    expect(loadSettings().herdr).toEqual({
      ...DEFAULT_HERDR_SETTINGS,
      remoteHosts: [{ id: "ok", label: "atlas", sshTarget: "[::1]", program: "herdr", recentFolders: ["a", "b", "c", "d", "e"] }],
      localRecentFolders: ["1", "2", "3", "4", "5"],
      collapsedGroups: { "local|ws|w1": true },
      agentColors: { "local|w1:p1": "green" },
      agentCommands: { claude: "claude --dangerously-skip-permissions" },
      templateChoices: { "local|a": { header: "c1", footer: null } },
    });
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { localProgram: 3, remoteHosts: {}, localRecentFolders: "x", agentColors: ["blue"], agentCommands: ["pi"], templateChoices: ["x"] } }));
    expect(loadSettings().herdr).toEqual(DEFAULT_HERDR_SETTINGS);
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: "on" }));
    expect(loadSettings().herdr).toEqual(DEFAULT_HERDR_SETTINGS);
  });

  it("validates the mobile settings: bad values fall back to the default, port 1024 to 65535", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: { enabled: true, address: " 10.8.0.2 ", port: 8443 } }));
    expect(loadSettings().mobile).toEqual({ enabled: true, mode: "direct", address: "10.8.0.2", port: 8443, publicUrl: "" });
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: { enabled: "yes", address: 3, port: 80 } }));
    expect(loadSettings().mobile).toEqual(DEFAULT_MOBILE_SETTINGS);
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: { port: 70000 } }));
    expect(loadSettings().mobile.port).toBe(MOBILE_DEFAULT_PORT);
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: { port: 8765.5 } }));
    expect(loadSettings().mobile.port).toBe(MOBILE_DEFAULT_PORT);
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: "on" }));
    expect(loadSettings().mobile).toEqual(DEFAULT_MOBILE_SETTINGS);
    localStorage.setItem("toko-settings", JSON.stringify({}));
    expect(loadSettings().mobile).toEqual(DEFAULT_MOBILE_SETTINGS);
  });

  it("validates the tunnel mode: an https public URL with no path, else the direct mode", () => {
    const load = (mobile: unknown) => {
      localStorage.setItem("toko-settings", JSON.stringify({ mobile }));
      return loadSettings().mobile;
    };
    expect(load({ mode: "tunnel", publicUrl: " https://toko.tail1234.ts.net/ " })).toMatchObject({ mode: "tunnel", publicUrl: "https://toko.tail1234.ts.net" });
    expect(load({ mode: "tunnel", publicUrl: "https://toko.example.com:8443" }).publicUrl).toBe("https://toko.example.com:8443");
    for (const bad of ["", "http://toko.example.com", "https://toko.example.com/app", "https://toko.example.com/?a=1", "https://toko.example.com/#x", "https://me@toko.example.com", "toko.example.com", 3]) {
      expect(load({ mode: "tunnel", publicUrl: bad }), String(bad)).toMatchObject({ mode: "direct", publicUrl: "" });
    }
    expect(load({ mode: "other", publicUrl: "https://toko.example.com" })).toMatchObject({ mode: "direct", publicUrl: "https://toko.example.com" });
  });

  it("reads the Threads view settings: absent or bad values give the default", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ mobile: DEFAULT_MOBILE_SETTINGS }));
    expect(loadSettings().threads).toEqual(DEFAULT_THREAD_VIEW_SETTINGS);
    localStorage.setItem("toko-settings", JSON.stringify({ threads: { collapsedBoards: { b1: true, b2: "yes" }, showArchived: 1 } }));
    expect(loadSettings().threads).toEqual({ collapsedBoards: { b1: true }, showArchived: false });
    localStorage.setItem("toko-settings", JSON.stringify({ threads: "on" }));
    expect(loadSettings().threads).toEqual(DEFAULT_THREAD_VIEW_SETTINGS);
  });

  it("activeMods: the valid mod ids; the old activeModId gives one id", () => {
    expect(loadSettings().activeMods).toEqual([]);
    localStorage.setItem("toko-settings", JSON.stringify({ activeModId: "../etc" }));
    expect(loadSettings().activeMods).toEqual([]);
    localStorage.setItem("toko-settings", JSON.stringify({ activeModId: "3d-board" }));
    expect(loadSettings().activeMods).toEqual(["3d-board"]);
    localStorage.setItem("toko-settings", JSON.stringify({ activeMods: ["fire", "../etc", 3, "fire", "neon"], activeModId: "old" }));
    expect(loadSettings().activeMods).toEqual(["fire", "neon"]);
    localStorage.setItem("toko-settings", JSON.stringify({ activeMods: "fire" }));
    expect(loadSettings().activeMods).toEqual([]);
  });

  it("modData: the entries with a valid mod id; a value that is not an object gives {}", () => {
    expect(loadSettings().modData).toEqual({});
    localStorage.setItem("toko-settings", JSON.stringify({ modData: { fire: { level: 3 }, "../etc": 1, Hello: 2, ring: null } }));
    expect(loadSettings().modData).toEqual({ fire: { level: 3 }, ring: null });
    localStorage.setItem("toko-settings", JSON.stringify({ modData: [1] }));
    expect(loadSettings().modData).toEqual({});
  });

  it("round trips settings and last board id", () => {
    const settings: Settings = {
      copyFormat: "plain",
      markSentOnCopy: true,
      theme: "light",
      colorTheme: "gruvbox",
      canvasBackground: "blueprint",
      showArchivedByBoard: { "board-1": true, "board-2": false },
      expandedCards: { "card-1": true },
      sidebarWidth: 280,
      inspectorWidth: 520,
      collapsedSections: {
        boards: true,
        tags: false,
        libraryBoard: false,
        libraryTag: false,
        libraryStatus: true,
        libraryUpdated: true,
        libraryGroup: true,
        libraryReminder: true,
        libraryOrigin: false,
        boardGroups: {},
      },
      model: "open/gpt",
      cheapModel: "open/mini",
      systemPrompt: "Be terse.",
      allowedModels: ["m/one"],
      librarySort: "rating",
      sweepEphemeral: true,
      boardClickClosesWindows: false,
      lastSweepDay: "2026-09-22",
      lastRulesDay: "2026-09-22",
      herdr: {
        enabled: false,
        localProgram: "/opt/herdr/bin/herdr",
        remoteHosts: [
          {
            id: "host-1",
            label: "atlas",
            sshTarget: "me@atlas.example:2222",
            program: "~/.local/bin/herdr",
            recentFolders: ["~/dev/toko", "~/dev/site"],
          },
        ],
        replyCardDefault: false,
        markSentOnSend: false,
        previewLines: 1000,
        previewSource: "visible",
        localRecentFolders: ["/home/me/dev/toko"],
        collapsedGroups: { "local|ws|w1": true, "host-1|tab|t2": false },
        paneScope: "all",
        agentColors: { "local|w1:p1": "blue", "host-1|w9:p1": "purple" },
        agentCommands: { claude: "claude --dangerously-skip-permissions", pi: "pi" },
        templateChoices: { "local|impl-ui": { header: "c-plan", footer: null } },
        robotCommands: { claude: "claude --dangerously-skip-permissions" },
        robotKind: "claude",
        robotHostId: "host-1",
        clearNewTopics: false,
        recentModels: { claude: ["sonnet", "opus"], pi: [] },
        sendContext: "whole",
        hc: { enabled: false, program: "/opt/hc/bin/hc", machines: ["tower"], recentFolders: { "hc:tower": ["/home/me/dev"] }, recent: ["hc:tower:w1-2"] },
        direct: { enabled: false, agents: [{ id: "a1", name: "Docs", kind: "pi", args: ["--thinking", "high"], cwd: "~/dev/toko", sessionId: "s-1" }], terminal: "kitty" },
      },
      notifications: {
        events: {
          reminder: { app: false, desktop: true, ntfy: true },
          agentFinished: { app: true, desktop: false, ntfy: false },
          agentFailed: { app: true, desktop: true, ntfy: false },
          agentBlocked: { app: false, desktop: false, ntfy: true },
          agentDone: { app: true, desktop: false, ntfy: false },
          cardsReceived: { app: false, desktop: true, ntfy: false },
        },
        ntfy: { enabled: true, server: "http://localhost:8080", topic: "toko-abc123", includeTitle: true, backgroundOnly: false, template: "{{agent}} · {{card}}" },
      },
      searchOrigins: { user: true, robot: false, herdr: true },
      zoom: 125,
      robotRunner: "herdr",
      mobile: { enabled: true, mode: "tunnel", address: "10.8.0.2", port: 9443, publicUrl: "https://toko.tail1234.ts.net" },
      threads: { collapsedBoards: { "board-1": true, none: true }, showArchived: true },
      activeMods: ["hello", "fire"],
      modData: { fire: { level: 3 }, hello: [1, 2] },
      features: { robots: false, planner: true, mods: false, widget: true, day: false, stats: true },
      startGuide: "done",
    };
    saveSettings(settings);
    saveLastBoardId("board-1");
    expect(loadSettings()).toEqual(settings);
    expect(loadLastBoardId()).toBe("board-1");
    saveLastBoardId("board-2");
    expect(loadLastBoardId()).toBe("board-2");
  });

  it("takes the agent channels from the old Herdr alert fields when notifications is absent", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ herdr: { alertBlocked: false, alertDone: true, notifyFinished: true, notifyDesktop: false } }),
    );
    const { events } = loadSettings().notifications;
    expect(events.agentBlocked).toEqual({ app: false, desktop: true, ntfy: true });
    expect(events.agentDone).toEqual({ app: true, desktop: false, ntfy: false });
    expect(events.agentFinished).toEqual({ app: true, desktop: false, ntfy: true });
    expect(events.agentFailed).toEqual({ app: true, desktop: false, ntfy: true });
    expect(events.reminder).toEqual(DEFAULT_NOTIFY_SETTINGS.events.reminder);
    expect(loadSettings().herdr).not.toHaveProperty("alertBlocked");
    // notifyFinished off also turns the desktop channel off.
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { notifyFinished: false, notifyDesktop: true } }));
    expect(loadSettings().notifications.events.agentFinished).toEqual({ app: false, desktop: false, ntfy: true });
    // Stored notifications win over the old fields.
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { alertBlocked: false }, notifications: { events: {} } }));
    expect(loadSettings().notifications.events.agentBlocked).toEqual(DEFAULT_NOTIFY_SETTINGS.events.agentBlocked);
  });

  it("gives the default channels of Cards received to settings saved before card-transfer", () => {
    const events = {
      reminder: { app: false, desktop: false, ntfy: false },
      agentFinished: { app: false, desktop: false, ntfy: false },
      agentFailed: { app: false, desktop: false, ntfy: false },
      agentBlocked: { app: false, desktop: false, ntfy: false },
      agentDone: { app: false, desktop: false, ntfy: false },
    };
    localStorage.setItem("toko-settings", JSON.stringify({ notifications: { events } }));
    const loaded = loadSettings().notifications.events;
    expect(loaded.cardsReceived).toEqual({ app: true, desktop: true, ntfy: true });
    expect(loaded.reminder).toEqual(events.reminder);
  });

  it("defaults each bad notifications field", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({
        notifications: {
          events: { reminder: { app: "no", desktop: false, ntfy: null }, agentDone: "on", vim: { app: true } },
          ntfy: { enabled: "yes", server: "http://ntfy.sh", topic: "my topic", includeTitle: 1, backgroundOnly: false },
        },
      }),
    );
    const notifications = loadSettings().notifications;
    expect(notifications.events.reminder).toEqual({ app: true, desktop: false, ntfy: true });
    expect(notifications.events.agentDone).toEqual(DEFAULT_NOTIFY_SETTINGS.events.agentDone);
    expect(notifications.events).not.toHaveProperty("vim");
    expect(notifications.ntfy).toEqual({ ...DEFAULT_NOTIFY_SETTINGS.ntfy, backgroundOnly: false });
    localStorage.setItem("toko-settings", JSON.stringify({ notifications: "on" }));
    expect(loadSettings().notifications).toEqual(DEFAULT_NOTIFY_SETTINGS);
  });

  it("keeps the Clear context setting and the recent models of known kinds, without bad names (H49, H51)", () => {
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ herdr: { clearNewTopics: false, recentModels: { claude: ["opus", "", 3, " ", "a", "b", "c", "d", "e"], pi: "opus", vim: ["x"] } } }),
    );
    expect(loadSettings().herdr).toMatchObject({ clearNewTopics: false, recentModels: { claude: ["opus", "a", "b", "c", "d"] } });
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { clearNewTopics: "no", recentModels: ["opus"] } }));
    expect(loadSettings().herdr).toMatchObject({ clearNewTopics: true, recentModels: {} });
    // S7: the Context choice, Last exchange when absent or unknown.
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { sendContext: "none" } }));
    expect(loadSettings().herdr.sendContext).toBe("none");
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { sendContext: "all" } }));
    expect(loadSettings().herdr.sendContext).toBe("last");
  });

  it("ignores an old Reply in a file value (H42): Toko does not keep this choice", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { replyInFile: false, clearNewTopics: false } }));
    const herdr = loadSettings().herdr;
    expect(herdr).not.toHaveProperty("replyInFile");
    expect(herdr.clearNewTopics).toBe(false);
  });

  it("reads the Herdr 2 settings, each bad field as its default (herdr2)", () => {
    const hc = {
      enabled: false,
      program: "~/bin/hc",
      machines: ["tower", "tower", "-bad", "192.168.1.78", 3, "a b", "x".repeat(65)],
      recentFolders: { "hc:@local": ["1", "2", "3", "4", "5", "6"], "hc:tower": ["/srv", 7], "hc:bad": "x" },
      recent: ["hc:tower:w1-2", 4, "local:w1-1", "hc:@local:w2-1", "hc:@local:w3-1", "hc:tower:w1-3"],
    };
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { hc } }));
    expect(loadSettings().herdr.hc).toEqual({
      enabled: false,
      program: "~/bin/hc",
      machines: ["tower", "192.168.1.78"],
      recentFolders: { "hc:@local": ["1", "2", "3", "4", "5"], "hc:tower": ["/srv"] },
      recent: ["hc:tower:w1-2", "hc:@local:w2-1", "hc:@local:w3-1"],
    });
    localStorage.setItem(
      "toko-settings",
      JSON.stringify({ herdr: { hc: { enabled: "yes", program: "", machines: "tower", recentFolders: [], recent: "hc:tower:w1-2" } } }),
    );
    expect(loadSettings().herdr.hc).toEqual(DEFAULT_HC_SETTINGS);
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: {} }));
    expect(loadSettings().herdr.hc).toEqual(DEFAULT_HC_SETTINGS);
  });

  it("reads the direct agents, each bad agent dropped (direct-agents)", () => {
    const good = { id: "a1", name: "Docs", kind: "claude", args: ["--model", "opus"], cwd: "~/dev", sessionId: "c3039ab9-3e40-4bfd-8ddb-4ef5ea3da250" };
    const agents = [
      good,
      { ...good },
      { ...good, id: "-x" },
      { ...good, id: "a|b" },
      { ...good, id: "a2", kind: "codex" },
      { ...good, id: "a3", name: " " },
      { ...good, id: "a4", cwd: "" },
      { ...good, id: "a5", args: ["ok", 3], sessionId: "--resume" },
      "agent",
    ];
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { direct: { enabled: false, agents } } }));
    expect(loadSettings().herdr.direct).toEqual({ enabled: false, agents: [good, { ...good, id: "a5", args: [], sessionId: null }], terminal: "" });
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { direct: { enabled: "no", agents: "x", terminal: "rxvt" } } }));
    expect(loadSettings().herdr.direct).toEqual(DEFAULT_DIRECT_SETTINGS);
  });

  it("keeps the valid last run options of a direct agent (toko-el-parity lot I)", () => {
    const base = { id: "a1", name: "Docs", kind: "claude", args: [], cwd: "~/dev", sessionId: null };
    const agents = [
      { ...base, options: { model: "opus", presets: ["Plan", "High effort"], extra: ["--add-dir", "~/x"] } },
      { ...base, id: "a2", options: { model: "--x", presets: ["Plan", "Skip all", "Nope"], extra: ["--resume=x"] } },
      { ...base, id: "a3", kind: "pi", options: "bad" },
    ];
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { direct: { agents } } }));
    expect(loadSettings().herdr.direct.agents.map((agent) => agent.options)).toEqual([
      { model: "opus", presets: ["Plan", "High effort"], extra: ["--add-dir", "~/x"] },
      { model: null, presets: ["Plan"], extra: [] },
      { model: null, presets: [], extra: [] },
    ]);
  });

  it("keeps a known robot agent kind and a host id, else null (H40)", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { robotKind: "codex", robotHostId: "host-1" } }));
    expect(loadSettings().herdr).toMatchObject({ robotKind: "codex", robotHostId: "host-1" });
    localStorage.setItem("toko-settings", JSON.stringify({ herdr: { robotKind: "nope", robotHostId: 3 } }));
    expect(loadSettings().herdr).toMatchObject({ robotKind: null, robotHostId: null });
  });

  it("validates the Generated filter: only false hides an origin, a missing or wrong value shows it", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ searchOrigins: { user: false, robot: "no", herdr: null } }));
    expect(loadSettings().searchOrigins).toEqual({ user: false, robot: true, herdr: true });
    localStorage.setItem("toko-settings", JSON.stringify({ searchOrigins: "all" }));
    expect(loadSettings().searchOrigins).toEqual({ user: true, robot: true, herdr: true });
    localStorage.setItem("toko-settings", JSON.stringify({}));
    expect(loadSettings().searchOrigins).toEqual({ user: true, robot: true, herdr: true });
    expect(loadSettings().collapsedSections.libraryOrigin).toBe(true);
  });

  it("keeps a zoom step and defaults any other value to 100", () => {
    localStorage.setItem("toko-settings", JSON.stringify({ zoom: 80 }));
    expect(loadSettings().zoom).toBe(80);
    for (const zoom of [100.5, 200, "125", null]) {
      localStorage.setItem("toko-settings", JSON.stringify({ zoom }));
      expect(loadSettings().zoom).toBe(100);
    }
  });

  it("round trips a floating window size per kind", () => {
    saveFloatingSize("editor", { width: 480, height: 500 });
    expect(loadFloatingSize("editor")).toEqual({ width: 480, height: 500 });
    expect(loadFloatingSize("preview")).toBeNull();
  });

  it("rejects an invalid floating window size", () => {
    for (const raw of ["{bad", "null", "5", '"text"', '{"width":"480","height":500}', '{"width":480}', '{"width":0,"height":500}', '{"width":-10,"height":500}', '{"width":1e999,"height":500}']) {
      localStorage.setItem("toko-floating-size-editor", raw);
      expect(loadFloatingSize("editor")).toBeNull();
    }
  });
});
