// The Toko mod SDK. Load it before the script of your mod: <script src="/_sdk/toko.js"></script>
// It sets window.toko. It talks to Toko with postMessage (the bridge of AGENTS.md). Classic script, no dependency.
// Outside Toko (no parent frame), it loads mock.js from its folder and answers with mock data.
/* global window, document, console, crypto, location, setInterval, clearInterval, setTimeout, clearTimeout */
(function () {
  "use strict";

  let nextId = 1;
  const waiting = new Map(); // request id -> { resolve, reject }
  const listeners = new Map(); // event name -> Set of functions
  let resolveReady;

  // Mock mode: the page is not in a frame, or the URL has ?mock and Toko does not serve the page.
  // Toko serves mod pages from toko-mod: (desktop) and from /mods/ (phone), always in a frame.
  const served = location.protocol === "toko-mod:" || location.hostname === "toko-mod.localhost" || location.pathname.indexOf("/mods/") === 0;
  const mock = window.parent === window || (/[?&]mock(=|&|$)/.test(location.search) && !served);
  const mockQueue = []; // Messages sent before mock.js is loaded.

  // The actions of a Toko without ready.actions. toko.can uses this list before ready too.
  const OLD_ACTIONS = ["agents", "threads", "thread", "boards", "cards", "card", "open", "thread.read", "question", "queue",
    "capture", "send", "reply", "answer", "queue.edit", "queue.now", "queue.cancel", "agent.close", "data", "data.save"];
  const POLL_MS = 10000;

  function send(message) {
    if (mock) {
      if (toko.mockBridge.send) toko.mockBridge.send(message);
      else mockQueue.push(message);
      return;
    }
    // The mod frame has an opaque origin: "*" is the only target origin that reaches Toko.
    window.parent.postMessage(message, "*");
  }

  function request(action, body) {
    const id = nextId++;
    return new Promise(function (resolve, reject) {
      waiting.set(id, { resolve: resolve, reject: reject });
      send(body === undefined ? { type: "toko:request", id: id, action: action } : { type: "toko:request", id: id, action: action, body: body });
    });
  }

  function text(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.stack || value.message;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  function reportError(message, stack) {
    send(stack ? { type: "toko:error", message: String(message), stack: String(stack) } : { type: "toko:error", message: String(message) });
  }

  // Calls fn with the arguments. An error goes to the Dev log and does not stop the caller.
  function safe(fn) {
    try {
      fn.apply(null, Array.prototype.slice.call(arguments, 1));
    } catch (error) {
      reportError(error && error.message ? error.message : String(error), error && error.stack);
    }
  }

  // Sets --toko-<key> on the page for each theme color, so the CSS of the mod can use var(--toko-background).
  function applyTheme(theme) {
    toko.theme = theme;
    const colors = (theme && theme.colors) || {};
    for (const key of Object.keys(colors)) document.documentElement.style.setProperty("--toko-" + key, colors[key]);
  }

  function dispatch(name, data) {
    for (const fn of listeners.get(name) || []) safe(fn, data);
    for (const fn of listeners.get("*") || []) safe(fn, name, data);
  }

  // The latest agents and threads, kept from the events and the reads.
  const agentMap = new Map(); // agentKey -> agent
  let agentsSeen = false;
  let threadList = null;

  function agentKey(agent) {
    return agent.hostId + "|" + agent.paneId;
  }

  function keyOf(agentOrKey) {
    return typeof agentOrKey === "string" ? agentOrKey : agentKey(agentOrKey);
  }

  // { hostId, paneId } of an agent or of a key "hostId|paneId".
  function target(agentOrKey) {
    if (typeof agentOrKey !== "string") return { hostId: agentOrKey.hostId, paneId: agentOrKey.paneId };
    const known = agentMap.get(agentOrKey);
    if (known) return { hostId: known.hostId, paneId: known.paneId };
    const bar = agentOrKey.indexOf("|");
    return { hostId: agentOrKey.slice(0, bar), paneId: agentOrKey.slice(bar + 1) };
  }

  // Updates the SDK state, then calls the listeners.
  function handleEvent(name, data) {
    if (name === "ready") {
      toko.context = data;
      applyTheme(data.theme);
      resolveReady(data);
    } else if (name === "theme") {
      applyTheme(data);
    } else if (name === "agents") {
      agentMap.clear();
      for (const agent of (data && data.agents) || []) agentMap.set(agentKey(agent), agent);
      agentsSeen = true;
    } else if (name === "agent.state") {
      const agent = agentMap.get(data.id);
      if (agent) agentMap.set(data.id, Object.assign({}, agent, { status: data.state }));
    } else if (name === "threads") {
      threadList = (data && data.threads) || [];
    } else if (name === "visibility") {
      toko.hidden = Boolean(data && data.hidden);
    }
    dispatch(name, data);
  }

  function receive(message) {
    if (message.type === "toko:reply") {
      const entry = waiting.get(message.id);
      if (!entry) return;
      waiting.delete(message.id);
      if (message.status >= 400) entry.reject(new Error((message.body && message.body.error) || "Error " + message.status));
      else entry.resolve(message.body);
    } else if (message.type === "toko:event") {
      handleEvent(message.name, message.data);
    }
  }

  function can(action) {
    const list = toko.context && toko.context.actions;
    return (Array.isArray(list) ? list : OLD_ACTIONS).indexOf(action) >= 0;
  }

  // Reads `agents` or `threads` and gives the answer as an event. One read at a time per action.
  const reading = {};
  const polls = {};
  function refresh(action) {
    if (!reading[action]) {
      reading[action] = request(action).then(function (data) {
        reading[action] = null;
        handleEvent(action, data);
      }, function (error) {
        reading[action] = null;
        clearInterval(polls[action]); // No permission or unknown action: stop.
        toko.log("Can't read " + action + ": " + error.message);
      });
    }
    return reading[action];
  }

  // Toko sends no event for this action (the phone, or an old Toko for threads): read it again every 10 s.
  function needsPoll(action) {
    const context = toko.context || {};
    return context.platform === "phone" || (action === "threads" && !Array.isArray(context.actions));
  }

  // Calls fn at each event `action`. Reads once if no event came yet; else calls fn with the current data.
  function watch(action, seen, fn, current) {
    const stop = toko.on(action, function () { fn(); });
    toko.ready.then(function () {
      if (needsPoll(action) && !polls[action]) polls[action] = setInterval(function () { refresh(action); }, POLL_MS);
      if (seen()) safe(current);
      else refresh(action);
    });
    return stop;
  }

  // Data of the mod: one data.save 300 ms after the last set.
  let storeData = {};
  let storeLoaded = false;
  let saveTimer = 0;
  let saving = null; // { promise, resolve, reject } of the next save

  function flush() {
    const done = saving;
    saving = null;
    if (!can("data.save")) return done.resolve();
    request("data.save", { data: storeData }).then(function () { done.resolve(); }, function (error) {
      if (error.message === "Unknown action.") return done.resolve(); // An old Toko or the phone: nothing is saved.
      toko.log("Can't save the data of the mod: " + error.message);
      done.reject(error);
    });
  }

  const toko = {
    ready: new Promise(function (resolve) { resolveReady = resolve; }),
    context: null,
    theme: null,
    hidden: false,
    mock: mock,
    request: request,
    query: request,
    do: request,
    on: function (name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return function () { listeners.get(name).delete(fn); };
    },
    log: function () {
      const line = Array.prototype.map.call(arguments, text).join(" ");
      console.log(line);
      send({ type: "toko:log", text: line });
    },
    // A version 4 UUID. crypto.randomUUID needs a secure context; getRandomValues works everywhere.
    uuid: function () {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.prototype.map.call(b, function (x) { return x.toString(16).padStart(2, "0"); }).join("");
      return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
    },
    can: can,
    agentKey: agentKey,
    store: {
      load: function (defaults) {
        return toko.ready.then(function () {
          return can("data") ? request("data").catch(function () { return null; }) : null;
        }).then(function (answer) {
          const saved = answer && answer.data;
          storeData = Object.assign({}, defaults, saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {});
          storeLoaded = true;
          return storeData;
        });
      },
      get: function () { return storeData; },
      set: function (patch) {
        // A save before load would replace the saved data with the patch only.
        if (!storeLoaded) return Promise.reject(new Error("Call toko.store.load before toko.store.set."));
        Object.assign(storeData, patch);
        if (!saving) {
          saving = {};
          saving.promise = new Promise(function (resolve, reject) { saving.resolve = resolve; saving.reject = reject; });
        }
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, 300);
        return saving.promise;
      },
    },
    agents: {
      watch: function (fn) {
        const call = function () { fn(agentMap, { type: "list" }); };
        const stopList = watch("agents", function () { return agentsSeen; }, call, call);
        const stopState = toko.on("agent.state", function (data) {
          if (agentMap.has(data.id)) fn(agentMap, { type: "state", id: data.id, state: data.state, previous: data.previous });
        });
        return function () { stopList(); stopState(); };
      },
      get: function (key) { return agentMap.get(key); },
    },
    threads: {
      watch: function (fn) {
        const call = function () { fn(threadList); };
        return watch("threads", function () { return threadList !== null; }, call, call);
      },
      of: function (agentOrKey) {
        const key = keyOf(agentOrKey);
        let best = null;
        for (const thread of threadList || []) {
          if (thread.archived || !thread.agent || agentKey(thread.agent) !== key) continue;
          if (!best || thread.updatedAt > best.updatedAt) best = thread;
        }
        return best;
      },
      unread: function () {
        return (threadList || []).filter(function (thread) { return thread.unread && !thread.archived; });
      },
    },
    message: function (agentOrKey, body, options) {
      return request("message", Object.assign(target(agentOrKey), options, { body: body }));
    },
    chat: {
      open: function (agentOrCard) {
        return request("chat.open", agentOrCard && typeof agentOrCard === "object" && "cardId" in agentOrCard ? { cardId: agentOrCard.cardId } : target(agentOrCard));
      },
      close: function () { return request("chat.close"); },
    },
  };
  window.toko = toko;

  if (mock) {
    // mock.js sets toko.mockBridge.send, then sends the queued messages.
    toko.mockBridge = { send: null, queue: mockQueue, receive: receive };
    const script = document.createElement("script");
    const own = document.currentScript && document.currentScript.src;
    script.src = own ? own.replace(/toko\.js(\?.*)?$/, "mock.js") : "/_sdk/mock.js";
    (document.head || document.documentElement).appendChild(script);
  } else {
    window.addEventListener("message", function (event) {
      const message = event.data;
      if (event.source !== window.parent || message === null || typeof message !== "object") return;
      receive(message);
    });
    // Ctrl+M goes to Toko (switch between the board and the view mod). The other keys stay in the mod.
    window.addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        send({ type: "toko:key", key: "ctrl+m" });
      }
    }, true);
  }

  window.addEventListener("error", function (event) {
    reportError(event.message, event.error && event.error.stack);
  });
  window.addEventListener("unhandledrejection", function (event) {
    const reason = event.reason;
    reportError(reason && reason.message ? reason.message : text(reason), reason && reason.stack);
  });

  send({ type: "toko:hello" });
  if (!mock) setInterval(function () { send({ type: "toko:ping" }); }, 1000);
})();
