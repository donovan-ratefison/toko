// Mock mode of the Toko mod SDK. toko.js loads this file when the page is not in Toko (see toko.mock).
// It answers the actions with data in memory: mock.json of the mod folder when it exists, else sample data.
// Classic script, no dependency.
/* global window, document, fetch, localStorage, location, setTimeout */
(function () {
  "use strict";

  const toko = window.toko;
  const bridge = toko && toko.mockBridge;
  if (!bridge) return;

  const ACTIONS = ["agents", "threads", "thread", "boards", "cards", "card", "open", "thread.read", "question", "queue",
    "capture", "send", "reply", "message", "answer", "queue.edit", "queue.now", "queue.cancel", "agent.close", "hosts",
    "agent.start", "agent.rename", "data", "data.save", "chat.open", "chat.close"];
  const COLORS = {
    light: { background: "hsl(0 0% 100%)", foreground: "hsl(240 10% 3.9%)", card: "hsl(0 0% 100%)", primary: "hsl(240 5.9% 10%)",
      "primary-foreground": "hsl(0 0% 98%)", muted: "hsl(240 4.8% 95.9%)", "muted-foreground": "hsl(240 3.8% 46.1%)",
      border: "hsl(240 5.9% 90%)", accent: "hsl(240 4.8% 95.9%)", destructive: "hsl(0 72% 51%)" },
    dark: { background: "hsl(240 10% 3.9%)", foreground: "hsl(0 0% 98%)", card: "hsl(240 8% 8%)", primary: "hsl(0 0% 98%)",
      "primary-foreground": "hsl(240 5.9% 10%)", muted: "hsl(240 3.7% 15.9%)", "muted-foreground": "hsl(240 5% 64.9%)",
      border: "hsl(240 3.7% 15.9%)", accent: "hsl(240 3.7% 15.9%)", destructive: "hsl(0 62% 50%)" },
  };
  const ago = function (minutes) { return new Date(Date.now() - minutes * 60000).toISOString(); };
  const agent = function (paneId, name, kind, status, color, colorHex, project) {
    return { hostId: "local", paneId: paneId, name: name, hostLabel: "This computer", place: project + " / main", kind: kind,
      status: status, color: color, colorHex: colorHex, queued: 0, cwd: "/home/me/dev/" + project, project: project };
  };
  const thread = function (id, title, lastText, lastRole, a, unread, minutes) {
    return { rootCardId: id + "-1", leafCardId: id + "-2", title: title, lastText: lastText, lastRole: lastRole,
      agentLabel: a.name, status: "replied", updatedAt: ago(minutes), messageCount: 2, boardId: "board-1", boardName: "Inbox",
      agentStatus: a.status, archived: false, agent: { hostId: a.hostId, paneId: a.paneId }, unread: unread };
  };

  function sample() {
    const api = agent("w1:p1", "api-server", "claude", "working", "blue", "#3b82f6", "shop");
    const docs = agent("w1:p2", "docs-writer", "codex", "blocked", "orange", "#f97316", "website");
    const tests = agent("w2:p1", "test-runner", "pi", "idle", "green", "#22c55e", "toko");
    return {
      agents: [api, docs, tests],
      threads: [
        thread("t1", "Add the payment endpoint", "The endpoint is ready. I added 4 tests.", api.name, api, true, 3),
        thread("t2", "Rewrite the install guide", "Can I delete the old Windows section?", docs.name, docs, true, 12),
        thread("t3", "Run the unit tests", "All 212 tests pass.", tests.name, tests, false, 60),
      ],
      boards: [{ id: "board-1", name: "Inbox", isInbox: true, cardCount: 3 }, { id: "board-2", name: "Shop", isInbox: false, cardCount: 1 }],
      cards: [],
      messages: {},
    };
  }

  const db = sample();
  let nextPane = 1;
  const modId = location.pathname.split("/").filter(Boolean).slice(-2, -1)[0] || "mock";
  const storeKey = "toko-mock-data:" + modId;
  const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let panel = null;

  function emit(name, data) {
    bridge.receive({ type: "toko:event", name: name, data: data });
  }

  function theme() {
    const mode = dark && dark.matches ? "dark" : "light";
    return { mode: mode, colorTheme: "default", colors: COLORS[mode] };
  }

  function threadOf(cardId) {
    return db.threads.find(function (t) { return t.rootCardId === cardId || t.leafCardId === cardId || (db.messages[t.rootCardId] || []).some(function (m) { return m.cardId === cardId; }); });
  }

  function messagesOf(t) {
    if (!db.messages[t.rootCardId]) {
      db.messages[t.rootCardId] = [
        { cardId: t.rootCardId, role: "You", side: "you", text: t.title, at: t.updatedAt },
        { cardId: t.leafCardId, role: t.agentLabel || "Agent", side: "agent", text: t.lastText, at: t.updatedAt, agent: Object.assign({ kind: null }, t.agent) },
      ];
    }
    return db.messages[t.rootCardId];
  }

  // Adds a message of you to the conversation of the agent, or to a new conversation. Returns its card id.
  function addMessage(t, a, body) {
    const cardId = toko.uuid();
    const at = new Date().toISOString();
    if (!t) {
      t = { rootCardId: cardId, leafCardId: cardId, title: body.slice(0, 60), lastText: "", lastRole: "You", agentLabel: a ? a.name : null,
        status: "queued", updatedAt: at, messageCount: 0, boardId: "board-1", boardName: "Inbox", agentStatus: a ? a.status : null,
        archived: false, agent: a ? { hostId: a.hostId, paneId: a.paneId } : undefined, unread: false };
      db.threads.unshift(t);
      db.messages[cardId] = [];
    }
    messagesOf(t).push({ cardId: cardId, role: "You", side: "you", text: body, at: at });
    Object.assign(t, { leafCardId: cardId, lastText: body.slice(0, 200), lastRole: "You", updatedAt: at, messageCount: t.messageCount + 1, unread: false });
    db.threads.sort(function (x, y) { return x.updatedAt < y.updatedAt ? 1 : -1; });
    emit("threads", { threads: db.threads });
    return { cardId: cardId, threadCardId: t.rootCardId };
  }

  function findAgent(body) {
    return db.agents.find(function (a) { return body && a.hostId === body.hostId && a.paneId === body.paneId; });
  }

  // A simple chat panel in the page, in place of the chat panel of Toko.
  function openChat(a) {
    closeChat(false);
    panel = document.createElement("aside");
    panel.setAttribute("aria-label", "Chat (mock)");
    panel.style.cssText = "position:fixed;top:12px;right:12px;bottom:12px;width:320px;box-sizing:border-box;padding:12px 14px;z-index:2147483000;" +
      "display:flex;flex-direction:column;gap:8px;font:13px/1.5 system-ui,sans-serif;color:var(--toko-foreground);background:var(--toko-card);" +
      "border:1px solid var(--toko-border);border-radius:12px;box-shadow:0 12px 40px rgb(0 0 0 / 25%)";
    const head = document.createElement("div");
    head.style.cssText = "display:flex;align-items:center;gap:8px";
    const title = document.createElement("strong");
    title.style.flex = "1";
    title.textContent = a ? a.name : "Conversation";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", function () { closeChat(true); });
    const note = document.createElement("p");
    note.style.cssText = "margin:0;color:var(--toko-muted-foreground)";
    note.textContent = "Mock chat panel. In Toko, the chat of the agent shows here.";
    head.append(title, close);
    panel.append(head, note);
    document.body.append(panel);
    close.focus();
    emit("chat.opened", { hostId: a ? a.hostId : null, paneId: a ? a.paneId : null, width: 332 });
  }

  function closeChat(notify) {
    if (!panel) return;
    panel.remove();
    panel = null;
    if (notify) emit("chat.closed", {});
  }

  const ok = { ok: true };
  // The answer of an action: [status, body].
  function answer(action, body) {
    body = body || {};
    switch (action) {
    case "agents": return [200, { agents: db.agents }];
    case "threads": return [200, { threads: db.threads }];
    case "thread": {
      const t = threadOf(body.cardId);
      if (!t) return [404, { error: "This card has no thread." }];
      const a = findAgent(t.agent);
      return [200, { messages: messagesOf(t), replyTo: a ? { hostId: a.hostId, paneId: a.paneId, agentLabel: a.name, cardId: t.leafCardId } : null,
        pending: false, agent: a ? { hostId: a.hostId, paneId: a.paneId, label: a.name, status: a.status } : null }];
    }
    case "boards": return [200, { boards: db.boards }];
    case "cards": {
      const query = String(body.text || "").toLowerCase();
      return [200, { cards: db.cards.filter(function (c) { return (c.title + " " + c.excerpt).toLowerCase().indexOf(query) >= 0; }).slice(0, body.limit || 50) }];
    }
    case "card": {
      const c = db.cards.find(function (item) { return item.id === body.id; });
      return c ? [200, { id: c.id, title: c.title, body: c.body || c.excerpt, status: c.status, tags: c.tags, updatedAt: c.updatedAt }] : [404, { error: "This card does not exist." }];
    }
    case "capture": {
      const results = (body.cards || []).map(function (card) {
        db.cards.unshift({ id: card.id, title: String(card.body).split("\n")[0].slice(0, 60), excerpt: String(card.body).slice(0, 200), body: card.body,
          status: "draft", origin: "user", tags: [], boardIds: [card.boardId || "board-1"], updatedAt: card.createdAt });
        return { id: card.id, status: "created", queued: Boolean(card.target) };
      });
      return [200, { results: results }];
    }
    case "message": {
      const a = findAgent(body);
      if (!a) return [404, { error: "This agent is gone." }];
      const t = db.threads.find(function (item) { return item.agent && item.agent.hostId === a.hostId && item.agent.paneId === a.paneId; });
      const added = addMessage(t, a, String(body.body || ""));
      return [200, { cardId: added.cardId, queued: true, threadCardId: added.threadCardId }];
    }
    case "reply": {
      const t = threadOf(body.afterCardId);
      if (!t) return [409, { error: "No agent to reply to." }];
      return [200, { cardId: addMessage(t, findAgent(t.agent), String(body.body || "")).cardId, queued: true }];
    }
    case "thread.read": {
      const t = threadOf(body.cardId);
      if (!t) return [404, { error: "This card has no thread." }];
      t.unread = false;
      emit("threads", { threads: db.threads });
      return [200, ok];
    }
    case "agent.close": {
      const a = findAgent(body);
      if (!a) return [404, { error: "This agent is gone." }];
      db.agents.splice(db.agents.indexOf(a), 1);
      emit("agents", { agents: db.agents });
      return [200, ok];
    }
    case "hosts": {
      const hosts = [{ hostId: "local", label: "This computer" }];
      db.agents.forEach(function (a) {
        if (!hosts.some(function (h) { return h.hostId === a.hostId; })) hosts.push({ hostId: a.hostId, label: a.hostLabel });
      });
      return [200, { hosts: hosts.map(function (h) {
        return { hostId: h.hostId, label: h.label, live: true, canRename: true, kinds: ["claude", "pi", "codex"], recentFolders: [] };
      }) }];
    }
    case "agent.start": {
      if (typeof body.hostId !== "string" || typeof body.kind !== "string" || typeof body.name !== "string" || typeof body.folder !== "string") {
        return [400, { error: "The body needs a hostId, a kind, a name and a folder." }];
      }
      const project = body.folder.split("/").filter(Boolean).pop() || body.folder;
      const host = answer("hosts")[1].hosts.find(function (h) { return h.hostId === body.hostId; });
      db.agents.push({ hostId: body.hostId, paneId: "new:p" + nextPane++, name: body.name, hostLabel: host ? host.label : body.hostId,
        place: project + " / main", kind: body.kind, status: "idle", color: null, colorHex: "#4fc9b8", queued: 0, cwd: body.folder, project: project });
      emit("agents", { agents: db.agents });
      return [200, ok];
    }
    case "agent.rename": {
      const a = findAgent(body);
      if (!a) return [404, { error: "This agent is gone." }];
      a.name = String(body.name);
      emit("agents", { agents: db.agents });
      return [200, ok];
    }
    case "chat.open": {
      const a = body.cardId ? findAgent((threadOf(body.cardId) || {}).agent) : findAgent(body);
      openChat(a);
      return [200, ok];
    }
    case "chat.close": closeChat(true); return [200, ok];
    case "question": return [200, { question: null }];
    case "queue": return [200, { sends: [] }];
    case "data": {
      try {
        const saved = localStorage.getItem(storeKey);
        return [200, { data: saved === null ? null : JSON.parse(saved) }];
      } catch {
        return [200, { data: null }];
      }
    }
    case "data.save":
      try {
        localStorage.setItem(storeKey, JSON.stringify(body.data));
      } catch {
        // No localStorage (file:// or a private window): keep nothing.
      }
      return [200, ok];
    case "open": case "send": case "answer": case "queue.edit": case "queue.now": case "queue.cancel": return [200, ok];
    default: return [404, { error: "Unknown action." }];
    }
  }

  function handle(message) {
    if (message.type === "toko:request") {
      const result = answer(message.action, message.body);
      setTimeout(function () { bridge.receive({ type: "toko:reply", id: message.id, status: result[0], body: result[1] }); }, 0);
    }
  }

  function start(data) {
    if (data && typeof data === "object") Object.assign(db, data);
    bridge.send = handle;
    emit("ready", { modId: modId, kind: "view", platform: "desktop", permissions: ["read", "write"], cardId: null, theme: theme(), actions: ACTIONS, version: "mock" });
    emit("theme", theme());
    emit("agents", { agents: db.agents });
    emit("threads", { threads: db.threads });
    bridge.queue.splice(0).forEach(handle);
    if (dark && dark.addEventListener) dark.addEventListener("change", function () { emit("theme", theme()); });
  }

  // mock.json of the mod folder replaces the keys of the sample data: agents, threads, boards, cards, messages.
  const json = typeof fetch === "function" ? fetch("mock.json").then(function (r) { return r.ok ? r.json() : null; }) : Promise.resolve(null);
  json.catch(function () { return null; }).then(start);
})();
