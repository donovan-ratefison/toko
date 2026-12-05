// Optional UI helpers of the Toko mod SDK: toko.ui, toko.canvas and toko.markdown.
// Load it after toko.js: <script src="/_sdk/toko.js"></script><script src="/_sdk/ui.js"></script>
// Use it with /_sdk/ui.css for the look. Classic script, no dependency.
/* global window, document, setTimeout, requestAnimationFrame, cancelAnimationFrame */
(function () {
  "use strict";

  const toko = window.toko;
  if (!toko) throw new Error("Load /_sdk/toko.js before /_sdk/ui.js.");

  const GAP = 6; // Space between an anchor and its panel, in px.
  const EDGE = 8; // The least space between a panel and the edge of the page, in px.
  const clamp = function (value, low, high) { return Math.min(Math.max(low, high), Math.max(low, value)); };

  // Keeps a fixed element inside the page. left and top are the wanted position.
  function place(el, left, top) {
    el.style.position = "fixed"; // Also without ui.css.
    const box = el.getBoundingClientRect();
    el.style.left = clamp(left, EDGE, window.innerWidth - box.width - EDGE) + "px";
    el.style.top = clamp(top, EDGE, window.innerHeight - box.height - EDGE) + "px";
  }

  // Calls close on Escape and on a pointer down outside the elements. Returns the function that stops it.
  function dismiss(inside, close) {
    const onKey = function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    const onDown = function (event) {
      if (!inside.some(function (el) { return el && el.contains(event.target); })) close(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return function () {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }

  // Lucide icons (ISC license): the inner SVG of each icon, on a 24 x 24 grid.
  const ICONS = {
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    terminal: '<path d="M12 19h8"/><path d="m4 17 6-6-6-6"/>',
    filter: '<path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
    shuffle: '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/>',
    bookmark: '<path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/>',
    trash: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    "more-horizontal": '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    "message-square": '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  };

  function icon(name, options) {
    if (!ICONS[name]) throw new Error("Unknown icon: " + name + ". Known icons: " + Object.keys(ICONS).join(", ") + ".");
    const size = String((options && options.size) || 16);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "tk-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = ICONS[name];
    return svg;
  }

  const FOCUSABLE = "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

  // A .tk-pop panel under (or above) the anchor. Escape and a click outside close it.
  function popover(anchor, content, options) {
    const placement = (options && options.placement) || "bottom";
    const onClose = options && options.onClose;
    const el = document.createElement("div");
    el.className = "tk-pop";
    el.setAttribute("role", "dialog");
    if (typeof content === "string") el.textContent = content;
    else el.append(content);
    document.body.append(el);
    const rect = anchor.getBoundingClientRect();
    const height = el.getBoundingClientRect().height;
    const below = rect.bottom + GAP;
    const above = rect.top - GAP - height;
    // Flip to the other side when the panel does not fit.
    const top = placement === "top" ? (above >= EDGE ? above : below) : (below + height <= window.innerHeight - EDGE ? below : above);
    place(el, rect.left, top);
    anchor.setAttribute("aria-expanded", "true");
    const first = el.querySelector(FOCUSABLE);
    if (first) first.focus();
    let open = true;
    const stop = dismiss([el, anchor], function (byKey) { close(byKey); });
    function close(focusAnchor) {
      if (!open) return;
      open = false;
      stop();
      const hadFocus = el.contains(document.activeElement);
      el.remove();
      anchor.setAttribute("aria-expanded", "false");
      if (focusAnchor !== false && (hadFocus || focusAnchor === true)) anchor.focus();
      if (onClose) onClose();
    }
    return { el: el, close: function () { close(); } };
  }

  // A menu at x, y. items: [{ label, icon?, danger?, disabled?, title?, onSelect }].
  function menu(x, y, items) {
    const back = document.activeElement;
    const el = document.createElement("div");
    el.className = "tk-pop tk-menu";
    el.setAttribute("role", "menu");
    const buttons = items.map(function (item) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tk-menu-item" + (item.danger ? " danger" : "");
      button.setAttribute("role", "menuitem");
      button.tabIndex = -1;
      button.disabled = Boolean(item.disabled);
      if (item.title) button.title = item.title;
      if (item.icon) button.append(icon(item.icon, { size: 14 }));
      button.append(document.createTextNode(item.label));
      button.addEventListener("click", function () { select(item); });
      el.append(button);
      return button;
    });
    document.body.append(el);
    place(el, x, y);
    const active = function () { return buttons.filter(function (b) { return !b.disabled; }); };
    if (active()[0]) active()[0].focus();

    el.addEventListener("keydown", function (event) {
      const list = active();
      const at = list.indexOf(document.activeElement);
      let next = null;
      if (event.key === "ArrowDown") next = list[(at + 1) % list.length];
      else if (event.key === "ArrowUp") next = list[(at - 1 + list.length) % list.length];
      else if (event.key === "Home") next = list[0];
      else if (event.key === "End") next = list[list.length - 1];
      else if ((event.key === "Enter" || event.key === " ") && at >= 0) {
        event.preventDefault();
        select(items[buttons.indexOf(list[at])]);
        return;
      } else if (event.key === "Tab") close(true);
      if (next) {
        event.preventDefault();
        next.focus();
      }
    });

    let open = true;
    const stop = dismiss([el], close);
    function close(restore) {
      if (!open) return;
      open = false;
      stop();
      el.remove();
      if (restore !== false && back && back.focus) back.focus();
    }
    function select(item) {
      if (item.disabled) return;
      close(true);
      if (item.onSelect) item.onSelect();
    }
    return { el: el, close: function () { close(true); } };
  }

  // One tooltip bubble for the page.
  let bubble = null;
  const tip = {
    show: function (text, x, y) {
      if (!bubble) {
        bubble = document.createElement("p");
        bubble.className = "tk-tooltip";
        bubble.setAttribute("role", "tooltip");
        document.body.append(bubble);
      }
      bubble.textContent = Array.isArray(text) ? text.join("\n") : String(text);
      bubble.hidden = false;
      // Above the point, or below it near the top edge.
      const box = bubble.getBoundingClientRect();
      const top = y - box.height - 14 < EDGE ? y + 18 : y - box.height - 14;
      place(bubble, x - box.width / 2, top);
    },
    hide: function () {
      if (bubble) bubble.hidden = true;
    },
  };

  let toasts = null;
  function toast(text, options) {
    if (!toasts || !toasts.isConnected) {
      toasts = document.createElement("div");
      toasts.className = "tk-toasts";
      document.body.append(toasts);
    }
    const error = Boolean(options && options.error);
    const el = document.createElement("div");
    el.className = "tk-toast" + (error ? " error" : "");
    el.setAttribute("role", error ? "alert" : "status");
    el.textContent = text;
    toasts.append(el);
    setTimeout(function () { el.remove(); }, 4000);
    return el;
  }

  // True when the element takes text: a key there is not a shortcut.
  function editable(el) {
    return Boolean(el && el.closest && el.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
  }

  // A shortcut: "f", "Escape", "shift+a", "ctrl+k". Ctrl, Alt and Meta must match. Shift must match for a letter
  // or a named key; it is free for a sign such as "?". Returns the function that stops it.
  function key(keys, fn) {
    const parts = keys.toLowerCase().split("+");
    const name = parts.pop();
    const want = { ctrl: parts.indexOf("ctrl") >= 0, alt: parts.indexOf("alt") >= 0, meta: parts.indexOf("meta") >= 0, shift: parts.indexOf("shift") >= 0 };
    const checkShift = name.length > 1 || /^[a-z]$/.test(name);
    const onKey = function (event) {
      // defaultPrevented: a popover or a menu already used this key (for example Escape).
      if (event.defaultPrevented || editable(event.target) || event.key.toLowerCase() !== name) return;
      if (event.ctrlKey !== want.ctrl || event.altKey !== want.alt || event.metaKey !== want.meta) return;
      if (checkShift && event.shiftKey !== want.shift) return;
      event.preventDefault();
      fn(event);
    };
    document.addEventListener("keydown", onKey);
    return function () { document.removeEventListener("keydown", onKey); };
  }

  // A canvas loop: pixel density (2 at most), size tracking, pause when the page or the mod is hidden, fps limit.
  function canvas(el, options) {
    const fps = options.fps || 30;
    const ctx = el.getContext("2d");
    const size = { width: 0, height: 0, ratio: 1 };
    const motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    let raf = 0;
    let last = 0;
    let time = 0;

    function measure() {
      // A hidden frame (another page of Toko) gives a 0 size: keep the old size.
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (width === size.width && height === size.height && ratio === size.ratio) return;
      Object.assign(size, { width: width, height: height, ratio: ratio });
      el.width = Math.round(width * ratio);
      el.height = Math.round(height * ratio);
      if (options.resize) options.resize(size);
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (document.hidden || toko.hidden || !size.width) {
        last = now;
        return;
      }
      if (now - last < 1000 / fps - 2) return; // 2 ms of slack: a 60 Hz screen gives frames of 16.7 ms.
      // Never 0: a mod divides by dt (a speed), and a NaN position stops the loop. The first frame gets 1 / fps.
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / fps;
      last = now;
      time += dt;
      ctx.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
      try {
        options.draw(ctx, { dt: dt, time: time, width: size.width, height: size.height, ratio: size.ratio, calm: Boolean(motion && motion.matches) });
      } catch (error) {
        stop(); // One error, not one error per frame.
        throw error;
      }
    }

    function start() {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    if (window.ResizeObserver) new window.ResizeObserver(measure).observe(el);
    window.addEventListener("resize", measure); // Also for a change of pixel density.
    measure();
    start();
    return { start: start, stop: stop, size: size };
  }

  // Safe HTML from Markdown: the text is escaped first. Code blocks, inline code, bold, italic, headings,
  // lists, http(s) links and paragraphs.
  function markdown(source) {
    const escape = function (value) {
      return value.replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
    };
    const format = function (value) {
      return escape(value)
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
    };
    // Inline code first: no other format inside it.
    const inline = function (value) {
      return value.split(/(`[^`]+`)/).map(function (part, i) {
        return i % 2 ? "<code>" + escape(part.slice(1, -1)) + "</code>" : format(part);
      }).join("");
    };
    const out = [];
    let para = [];
    let list = null;
    let code = null;
    const closePara = function () {
      if (para.length) out.push("<p>" + para.map(inline).join("<br>") + "</p>");
      para = [];
    };
    const closeList = function () {
      if (list) out.push("</" + list + ">");
      list = null;
    };
    for (const line of String(source || "").split("\n")) {
      if (code) {
        if (/^\s*```/.test(line)) {
          out.push("<pre><code>" + escape(code.join("\n")) + "</code></pre>");
          code = null;
        } else code.push(line);
        continue;
      }
      if (/^\s*```/.test(line)) {
        closePara();
        closeList();
        code = [];
        continue;
      }
      const item = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)$/);
      if (item) {
        closePara();
        const kind = item[1] ? "ul" : "ol";
        if (list !== kind) {
          closeList();
          out.push("<" + kind + ">");
          list = kind;
        }
        out.push("<li>" + inline(item[2]) + "</li>");
        continue;
      }
      closeList();
      const head = line.match(/^(#{1,6})\s+(.*)$/);
      if (head) {
        closePara();
        out.push("<h" + head[1].length + ">" + inline(head[2]) + "</h" + head[1].length + ">");
      } else if (!line.trim()) closePara();
      else para.push(line);
    }
    if (code) out.push("<pre><code>" + escape(code.join("\n")) + "</code></pre>");
    closePara();
    closeList();
    return out.join("");
  }

  toko.ui = {
    popover: popover,
    menu: menu,
    tooltip: function () { return tip; },
    toast: toast,
    icon: icon,
    key: key,
  };
  toko.canvas = canvas;
  toko.markdown = markdown;
})();
