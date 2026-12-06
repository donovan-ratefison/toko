// Aquarium: a calm planted tank with one fish per agent of Toko (toko.agents.watch).
// working: the fish cruises the whole tank; idle, done, unknown: the fish hovers near the depth of its shoal, with
// pauses; blocked or failed: the fish hovers slowly with a soft red halo. Hover or click a fish to see its name and state.
// Fish of the same project (field project) form a loose shoal. A focus on a project and/or a kind sends the other
// fish to the back of the tank, slowly, with a small turn away (double-click a fish, or the filter button at the top
// right; A or Esc shows all).
// Each unread conversation of Toko is a pearl on the sand (toko.threads.watch, field unread). A click on a pearl opens
// the chat panel on it and marks it read (action thread.read): the pearl flies into the jar at the bottom left. Drop a
// pearl on the jar to mark it read. The jar keeps the conversations read today; click it to open one again.
// card.created drops a food flake; a near fish eats it. theme: day water in light mode, night water in dark mode.
// F or the button at the top right: full screen.
// The chat panel of the mod (a glass panel over the water) shows the newest conversation of the agent of a fish
// (toko.threads.of), answers the question of a blocked agent (actions question and answer) and feeds a card to the
// agent (action send). A message goes as a reply in the conversation of the panel (action reply), else to the agent
// (toko.message), with the send options "Clear context" and When idle / At a time. The section "Queued" lists the
// sends that wait for the agent (action queue): Clear, the time, Send now and Cancel change them (actions queue.edit,
// queue.now, queue.cancel). Right-click a fish: "Open chat", or "Terminate agent" closes its pane (action
// agent.close) while a fishing line pulls the fish out of the tank. The kept tank, the panel width, the focus and the
// jar stay in the saved data of the mod (toko.store).
// The SDK of Toko: /_sdk/toko.js (bridge, store, agents, threads, message) and /_sdk/ui.js with /_sdk/ui.css (canvas
// loop, popover, menu, tooltip, toast, icons, keys).

const canvas = document.getElementById("tank");
const ctx = canvas.getContext("2d");
const empty = document.getElementById("empty");
const fullButton = document.getElementById("full");
const newTankButton = document.getElementById("new-tank");
const keepButton = document.getElementById("keep-tank");
const filterButton = document.getElementById("filter-open");
const jarButton = document.getElementById("jar");
const controls = document.getElementById("controls");
const chatEl = document.getElementById("chat");
const chatName = document.getElementById("chat-name");
const chatMeta = document.getElementById("chat-meta");
const chatLog = document.getElementById("chat-log");
const chatInput = document.getElementById("chat-input");
const chatSend = document.getElementById("chat-send");
const chatStatus = document.getElementById("chat-status");
const chatOpen = document.getElementById("threads-open");
const questionEl = document.getElementById("chat-question");
const feedEl = document.getElementById("feed");
const feedButton = document.getElementById("feed-open");
const feedSearch = document.getElementById("feed-search");
const feedList = document.getElementById("feed-list");
const resizer = document.getElementById("chat-resize");
const optionsEl = document.getElementById("chat-options");
const chatClear = document.getElementById("chat-clear");
const queueEl = document.getElementById("chat-queue");
const queueList = document.getElementById("queue-list");

// The fish color of a visitor, or of an agent of an older Toko without colorHex: the same rule as Toko.
const FALLBACK = ["#f4a259", "#f2cf5b", "#4fc9b8", "#6fa8e8", "#a993e6", "#ee8fb8"];
const MAX_PEARLS = 40;
const MAX_FLAKES = 30;
const PEARL_GAP = 14; // The least distance between two pearls on the sand.
const FAR_S = 4; // The time to go to the back of the tank, or to come back.
const DEPTH_YAW = 0.9; // The most yaw (rad) of a fish on its way to the back of the tank, or back to the front.
const FLEE_S = 1.6; // How long a fish let go after a drag darts away.
const FLEE_V = 220; // Its speed at the start of the dart, in px/s. A calm fish swims at 20.
const JAR = { x: 64, w: 40, h: 52 }; // The jar of the read pearls on the sand: its middle x, its size.
const JAR_MAX = 60; // The most conversations that the jar keeps.
const JAR_HEAP = 24; // The most pearls drawn in the jar.
const JAR_FLY_S = 1.2; // The time of the flight of a read pearl into the jar.
const VISITOR_MS = 5000; // How long the fish of an unknown agent (agent.state) stays.
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.4 : 1;
const SLOW = 0.5 + 0.5 * CALM; // reduce motion: a shorter fishing.
const ENDED_MS = 15000; // How long the agents list cannot bring back the fish of a terminated agent.

const PALETTES = {
  dark: {
    top: "#0d3549", bottom: "#020d14", haze: "#0a2c3d", sand: "#3a3427", sandLight: "#544a36",
    rock: "#3d4040", ray: "160, 205, 255", rayAlpha: 0.035, surface: 0.06,
  },
  light: {
    top: "#3f7f98", bottom: "#123c50", haze: "#2c6478", sand: "#857553", sandLight: "#a5936a",
    rock: "#6d6a60", ray: "255, 244, 214", rayAlpha: 0.07, surface: 0.12,
  },
};
// The looks of a tank. "New tank" picks a look and a new layout.
const LOOKS = [
  { plants: ["#2f6b4a", "#3a7d4f", "#4f8b3f", "#2c6656", "#5a8f3c"], red: 0.15, swords: 2, wood: 0.7 }, // Mixed green.
  { plants: ["#2f6b4a", "#3a7d4f", "#2c6656", "#4a7a3a"], red: 0.4, swords: 1, wood: 0.3 }, // Dutch, with many red plants.
  { plants: ["#4f8b3f", "#5a8f3c", "#6c9a3a", "#3f7f45"], red: 0.05, swords: 3, wood: 0 }, // Bright lime, no wood.
  { plants: ["#2c6656", "#2f6b5f", "#3b7a6a", "#2a5f58"], red: 0, swords: 2, wood: 0.65 }, // Cool blue-green.
  { plants: ["#3a7d4f", "#4f8b3f", "#2f6b4a"], red: 0.25, swords: 4, wood: 0.25 }, // Jungle of broad leaves.
];
const RED_PLANTS = ["#b0553c", "#c0634a", "#9e4a3e"];
let tankSeed = Math.floor(Math.random() * 1e9);
let loaded = false; // The tank shows after the saved data is read, so a kept tank does not show after a random one.

let width = 0;
let height = 0;
let ratio = 1;
let sandH = 50;
let pal = PALETTES.dark;
let time = 0;
let scene = null; // Water, far hills, sand and rocks, drawn once per size or theme.
let shade = null; // The vignette.
let plants = [];
let fronts = []; // The sand under each front clump, [left, right]: no pearl rests there, so no plant hides it.
let bubbler = 0;
const fish = new Map(); // key: the agent id of the events, hostId|paneId
const pearls = []; // One pearl per unread conversation.
const focus = { project: null, kind: null }; // null: all. Both set: the fish must match both.
const flakes = [];
const lines = []; // The fishing lines of the agents that you terminate.
const ripples = []; // Rings on the surface where a caught fish goes out.
const ended = new Map(); // key: the agent id of a terminated fish, value: the time of the end.
const bubbles = [];
const sparks = [];
const snow = Array.from({ length: 50 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), phase: Math.random() * 6 }));
const school = Array.from({ length: 9 }, (_, i) => ({ ox: (Math.random() - 0.5) * 90, oy: (Math.random() - 0.5) * 40, x: 0, y: 0, dir: 1, phase: i, lag: 0.5 + Math.random() * 0.6 }));
const snail = { x: 80, dir: 1, rest: 0 };

// Helpers.

function hash(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// The local date, as "YYYY-MM-DD".
function today() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

// A seeded random (mulberry32): the plants and rocks keep their places at each resize.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a, b, k) {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const part = (shift) => Math.round(((x >> shift) & 255) + (((y >> shift) & 255) - ((x >> shift) & 255)) * k);
  return `#${((part(16) << 16) | (part(8) << 8) | part(0)).toString(16).padStart(6, "0")}`;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const swimTop = () => height * 0.1;
const swimBottom = () => height - sandH - 30;

function sandY(x) {
  return height - sandH + Math.sin(x * 0.0045) * 7 + Math.sin(x * 0.013 + 1.3) * 3;
}

// The jar stands on the sand: { left, top, base }.
function jarRect() {
  const base = sandY(JAR.x) + 3;
  return { left: JAR.x - JAR.w / 2, top: base - JAR.h, base };
}

// A dropped pearl goes in the jar when it is on the jar, or 10 px around it.
function overJar(x, y) {
  const r = jarRect();
  return x > r.left - 10 && x < r.left + JAR.w + 10 && y > r.top - 10 && y < r.base + 10;
}

// The place of pearl i of the heap in the jar, from the bottom: rows of 4, each row a little to the side.
function jarSlot(i) {
  const row = Math.floor(i / 4);
  return { x: JAR.x + ((i % 4) - 1.5) * 7.6 + (row % 2 ? 1.9 : -1.9), y: jarRect().base - 4.5 - row * 6.4 };
}

function isAlarm(state) {
  return state === "blocked" || state === "failed";
}

// "#rrggbb" as "r, g, b" for rgba().
function rgb(hex) {
  return [16, 8, 0].map((shift) => (parseInt(hex.slice(1), 16) >> shift) & 255).join(", ");
}

// The drawn length of a fish: larger when it is selected, smaller at the back of the tank.
function bodyLen(f) {
  return f.len * (0.7 + 0.3 * f.z) * (1 + 0.12 * f.sel) * (1 - 0.22 * f.far);
}

// A fish at the back of the tank shows a little nearer to the far hills, as in perspective.
const horizon = () => height - sandH - height * 0.13;
const viewY = (f) => f.y + (horizon() - f.y) * 0.15 * f.far;

// The project of an agent for an older Toko without the field project: the last folder of its working folder, else
// the workspace part of its place.
function projectOf({ cwd, place }) {
  const folder = cwd?.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
  return folder || place?.split(" / ")[0] || null;
}

// The selected fish and a fish on a fishing line are always in focus.
function inFocus(f) {
  return Boolean(f.held || f.catch) || ((!focus.project || f.project === focus.project) && (!focus.kind || f.kind === focus.kind));
}

// The x nearest to want, in [low, high] and out of each blocked [left, right]. null when no place is free.
function freeX(want, blocked, low, high) {
  const free = (x) => !blocked.some(([a, b]) => x > a + 0.5 && x < b - 0.5);
  let best = null;
  for (const x of [want, ...blocked.flat()]) {
    const c = clamp(x, low, high);
    if (free(c) && (best === null || Math.abs(c - want) < Math.abs(best - want))) best = c;
  }
  return best;
}

// Theme and the scene (see resize for the size).

function layer() {
  const c = document.createElement("canvas");
  c.width = Math.round(width * ratio);
  c.height = Math.round(height * ratio);
  const g = c.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { c, g };
}

function layout() {
  if (!width || !height || !loaded) return;
  sandH = Math.max(46, height * 0.13);
  const random = seeded(tankSeed);
  const look = LOOKS[Math.floor(random() * LOOKS.length)];
  const greens = look.plants;

  // Plants: tall clumps at the back, short clumps at the front near the sides, so that the middle stays open.
  plants = [];
  const clumps = Math.max(6, Math.round(width / (70 + random() * 40)));
  for (let i = 0; i < clumps; i++) {
    const back = random() < 0.6;
    const side = random() < 0.5 ? random() * 0.2 : 0.8 + random() * 0.2;
    let x = (back ? random() : side) * width;
    // A front clump does not hide the jar of the read pearls: a clump on the jar moves to its right.
    if (!back && Math.abs(x - JAR.x) < 40) x = JAR.x + 40 + (x - JAR.x + 40) * 0.5;
    const red = random() < look.red;
    const color = red ? RED_PLANTS[Math.floor(random() * RED_PLANTS.length)] : greens[Math.floor(random() * greens.length)];
    const tall = back ? 0.3 + random() * 0.32 : 0.12 + random() * 0.16;
    const blades = Array.from({ length: 4 + Math.floor(random() * 5) }, () => ({
      dx: (random() - 0.5) * 22, len: height * tall * (0.6 + random() * 0.4), w: 5 + random() * 8,
      lean: (random() - 0.5) * 0.6, phase: random() * 6, tone: random() * 0.25,
    }));
    plants.push({ x, back, blades, color: back ? mix(color, pal.haze, red ? 0.3 : 0.5) : color });
  }

  const rocks = Array.from({ length: Math.max(3, Math.round(width / 240)) }, () => ({
    x: random() * width, w: 50 + random() * 90, h: 22 + random() * 40, seed: Math.floor(random() * 1e9),
  }));
  bubbler = rocks.reduce((big, rock) => (rock.w * rock.h > big.w * big.h ? rock : big)).x;

  // Broad-leaf rosettes (like a sword plant) at the back, behind the grass.
  for (let i = 0; i < Math.max(1, Math.round((look.swords * width) / 1000)); i++) {
    const color = greens[Math.floor(random() * greens.length)];
    const count = 6 + Math.floor(random() * 3);
    const leaves = Array.from({ length: count }, (_, j) => ({
      spread: (j / (count - 1) - 0.5) * 2.2 + (random() - 0.5) * 0.2,
      len: height * (0.15 + random() * 0.12), w: 18 + random() * 10, phase: random() * 6, tone: random() * 0.2,
    }));
    plants.unshift({ kind: "sword", x: (0.15 + random() * 0.7) * width, back: true, leaves, color: mix(color, pal.haze, 0.25) });
  }
  // The front plants are drawn after the pearls. A pearl hides only behind the base of a clump: the blades lean
  // only higher up. The margin keeps the whole pearl (radius 5) out.
  fronts = plants.filter((plant) => !plant.back).map((plant) => [
    plant.x + Math.min(...plant.blades.map((b) => b.dx - b.w / 2)) - 8,
    plant.x + Math.max(...plant.blades.map((b) => b.dx + b.w / 2)) + 8,
  ]);

  // The scene layer.
  const { c, g } = layer();
  const water = g.createLinearGradient(0, 0, 0, height);
  water.addColorStop(0, pal.top);
  water.addColorStop(1, pal.bottom);
  g.fillStyle = water;
  g.fillRect(0, 0, width, height);

  // Far plants, soft in the haze.
  const far = seeded(tankSeed + 11);
  g.save();
  g.filter = "blur(2px)";
  g.fillStyle = mix(pal.haze, pal.bottom, 0.2);
  g.globalAlpha = 0.6;
  for (let i = 0; i < width / 26; i++) {
    const x = far() * width;
    const base = height - sandH - height * 0.03;
    const len = height * (0.12 + far() * 0.3);
    const lean = (far() - 0.5) * 0.5;
    g.beginPath();
    g.moveTo(x - 3, base);
    g.quadraticCurveTo(x + lean * len * 0.5, base - len * 0.6, x + lean * len, base - len);
    g.quadraticCurveTo(x + lean * len * 0.5 + 2, base - len * 0.6, x + 3, base);
    g.fill();
  }
  g.restore();

  // Far hills in the haze.
  for (const [k, alpha] of [[0.6, 0.35], [0.85, 0.5]]) {
    g.fillStyle = mix(pal.bottom, pal.haze, k);
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(0, height);
    for (let x = 0; x <= width + 10; x += 10) {
      const y = height - sandH - height * 0.08 * k - Math.sin(x * 0.003 * k + k * 4) * height * 0.05 - Math.sin(x * 0.011 + k) * 8;
      g.lineTo(x, y);
    }
    g.lineTo(width, height);
    g.fill();
  }
  g.globalAlpha = 1;

  // Sand.
  const sand = g.createLinearGradient(0, height - sandH - 10, 0, height);
  sand.addColorStop(0, pal.sandLight);
  sand.addColorStop(0.5, pal.sand);
  sand.addColorStop(1, mix(pal.sand, "#000000", 0.4));
  g.fillStyle = sand;
  g.beginPath();
  g.moveTo(0, height);
  for (let x = 0; x <= width + 8; x += 8) g.lineTo(x, sandY(x));
  g.lineTo(width, height);
  g.fill();

  // A low carpet of fine grass in patches along the back of the sand.
  const carpet = seeded(tankSeed + 13);
  const patch = random() * 10;
  g.lineWidth = 1.2;
  g.lineCap = "round";
  for (let x = 0; x < width; x += 1.6) {
    if (Math.sin(x * 0.012 + patch) + Math.sin(x * 0.031 + patch * 2) * 0.5 < 0.2) continue;
    const y = sandY(x) + 3 + carpet() * 4;
    const tall = 4 + carpet() * 9;
    g.strokeStyle = mix(greens[Math.floor(carpet() * greens.length)], pal.haze, 0.2 + carpet() * 0.2);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (carpet() - 0.5) * 4, y - tall);
    g.stroke();
  }

  // Driftwood: a branch that rises from the sand, with twigs and some moss. Some looks have none; on the left side
  // the branch is mirrored.
  const woodX = width * look.wood;
  const flip = look.wood < 0.5 ? -1 : 1;
  const wx = (dx) => woodX + dx * flip;
  const woodBase = sandY(woodX) + 6;
  const wood = (points, from, to) => {
    const left = [];
    const right = [];
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      const [nx, ny] = points[Math.min(points.length - 1, i + 1)];
      const [px, py] = points[Math.max(0, i - 1)];
      const a = Math.atan2(ny - py, nx - px);
      const half = (from + (to - from) * (i / (points.length - 1))) / 2;
      left.push([x - Math.sin(a) * half, y + Math.cos(a) * half]);
      right.push([x + Math.sin(a) * half, y - Math.cos(a) * half]);
    }
    const bark = g.createLinearGradient(points[0][0], points[0][1] - 20, points[0][0] + 20, points[0][1] + 20);
    bark.addColorStop(0, mix("#6b5038", pal.haze, 0.25));
    bark.addColorStop(1, mix("#2e2219", pal.haze, 0.25));
    g.fillStyle = bark;
    g.beginPath();
    for (const [x, y] of left) g.lineTo(x, y);
    for (const [x, y] of right.reverse()) g.lineTo(x, y);
    g.closePath();
    g.fill();
    return left;
  };
  const curve = (x0, y0, cx, cy, x1, y1) => Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    return [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1];
  });
  if (look.wood) {
    const trunk = curve(wx(70), woodBase, wx(-10), woodBase - height * 0.06, wx(-130), woodBase - height * 0.3);
    wood(trunk, 30, 7);
    wood(curve(...trunk[10], wx(-5), woodBase - height * 0.2, wx(40), woodBase - height * 0.36), 13, 3);
    wood(curve(...trunk[16], wx(-90), woodBase - height * 0.2, wx(-150), woodBase - height * 0.17), 9, 2);
    g.strokeStyle = "rgba(0, 0, 0, 0.25)";
    g.lineWidth = 1;
    g.beginPath();
    for (const [x, y] of trunk.slice(2, 18)) g.lineTo(x + 1, y + 2);
    g.stroke();
    const moss = seeded(tankSeed + 17);
    for (const [i, [x, y]] of trunk.slice(3, 17).entries()) {
      g.fillStyle = mix(greens[Math.floor(moss() * greens.length)], pal.haze, 0.15);
      g.beginPath();
      g.ellipse(x + (moss() - 0.5) * 6, y - (12 - i * 0.5) - moss() * 3, 2 + moss() * 3, 1.5 + moss() * 2, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Pebbles.
  for (let i = 0; i < width / 6; i++) {
    const x = random() * width;
    const y = sandY(x) + 4 + random() * (sandH - 6);
    g.fillStyle = mix(pal.sand, random() < 0.5 ? "#ffffff" : "#000000", 0.1 + random() * 0.25);
    g.beginPath();
    g.ellipse(x, y, 1 + random() * 2.5, 0.8 + random() * 1.5, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Rocks: half domes with a soft light from the top left.
  for (const rock of rocks) {
    const base = sandY(rock.x) + 6;
    const shape = g.createLinearGradient(rock.x - rock.w * 0.4, base - rock.h, rock.x + rock.w * 0.3, base);
    shape.addColorStop(0, mix(pal.rock, "#ffffff", 0.18));
    shape.addColorStop(1, mix(pal.rock, "#000000", 0.45));
    g.fillStyle = shape;
    g.beginPath();
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI + (i / 18) * Math.PI;
      const k = 0.88 + Math.sin(i * 0.8 + rock.seed) * 0.07 + Math.sin(i * 2.1 + rock.seed * 3) * 0.03;
      g.lineTo(rock.x + Math.cos(a) * rock.w * 0.5 * k, base + Math.sin(a) * rock.h * k);
    }
    g.closePath();
    g.fill();
    const r = seeded(rock.seed);
    g.save();
    g.clip();
    for (let i = 0; i < 24; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? "255, 255, 255" : "0, 0, 0"}, ${0.06 + r() * 0.08})`;
      g.beginPath();
      g.arc(rock.x + (r() - 0.5) * rock.w, base - r() * rock.h, 0.8 + r() * 2, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // A soft rim of light on the top left.
    g.strokeStyle = `rgba(255, 255, 255, ${pal === PALETTES.light ? 0.22 : 0.12})`;
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 2; i <= 9; i++) {
      const a = Math.PI + (i / 18) * Math.PI;
      const k = 0.88 + Math.sin(i * 0.8 + rock.seed) * 0.07 + Math.sin(i * 2.1 + rock.seed * 3) * 0.03;
      g.lineTo(rock.x + Math.cos(a) * rock.w * 0.5 * k, base + Math.sin(a) * rock.h * k + 1);
    }
    g.stroke();
    if (r() < 0.6) {
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * (1.25 + r() * 0.5);
        g.fillStyle = mix(greens[Math.floor(r() * greens.length)], pal.haze, 0.1 + r() * 0.2);
        g.beginPath();
        g.ellipse(rock.x + Math.cos(a) * rock.w * 0.42, base + Math.sin(a) * rock.h * 0.92, 2.5 + r() * 3, 1.5 + r() * 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  scene = c;

  // The vignette.
  const v = layer();
  const dim = v.g.createRadialGradient(width / 2, height * 0.45, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.6);
  dim.addColorStop(0, "rgba(0, 0, 0, 0)");
  dim.addColorStop(1, "rgba(0, 0, 0, 0.38)");
  v.g.fillStyle = dim;
  v.g.fillRect(0, 0, width, height);
  shade = v.c;
  // The button of the jar is on the jar of the canvas.
  const jarBox = jarRect();
  Object.assign(jarButton.style, { left: `${jarBox.left}px`, top: `${jarBox.top}px`, width: `${JAR.w}px`, height: `${JAR.h}px` });
  jarButton.hidden = false;
  placePearls();
}

function setTheme({ mode }) {
  pal = mode === "light" ? PALETTES.light : PALETTES.dark;
  document.documentElement.dataset.mode = mode;
  layout();
}

// Agents and fish.

function newFish(name, state, color) {
  const h = hash(name);
  const f = {
    name, state, color,
    x: width * (0.15 + Math.random() * 0.7), y: height * (0.25 + Math.random() * 0.35),
    yaw: Math.random() < 0.5 ? 0 : Math.PI, pitch: 0, yawRate: 0, turnT: null, turnFrom: 0, turnTo: 0,
    v: 0, phase: Math.random() * 6, sparkIn: 0,
    tx: 0, ty: 0, wait: 0, rest: 0, food: null,
    shape: h % 3, len: 46 + ((h >> 3) % 24), z: 0.35 + (((h >> 6) % 100) / 100) * 0.65,
    depth: Math.random(), bubbleIn: 5 + Math.random() * 15,
    far: 0, farT: 0, depthYaw: 0, sel: 0, drift: Math.random() * 6, anchor: null, hover: false,
  };
  pickTarget(f);
  return f;
}

function setState(f, state) {
  if (f.state === state) return;
  f.state = state;
  f.rest = 0;
  pickTarget(f);
}

function showEmpty() {
  empty.hidden = fish.size > 0;
}

// The agents of toko.agents.watch. An older Toko has no colorHex and no project.
function update(agents) {
  const seen = new Set();
  for (const agent of agents) {
    const key = toko.agentKey(agent);
    if (justEnded(key)) continue;
    seen.add(key);
    const old = fish.get(key);
    const color = agent.colorHex ?? FALLBACK[hash(agent.name) % FALLBACK.length];
    const project = agent.project ?? projectOf(agent);
    const details = { key, name: agent.name, color, kind: agent.kind, place: agent.place, host: agent.hostLabel, project, until: undefined };
    // The fish of a project share a home depth: their shoal.
    if (project) details.depth = (hash(project) % 1000) / 1000;
    if (old) {
      Object.assign(old, details);
      setState(old, agent.status);
    } else {
      const f = Object.assign(newFish(agent.name, agent.status, color), details);
      // A new fish out of the focus comes in at the back of the tank.
      if (!inFocus(f)) f.farT = f.far = 1;
      fish.set(key, f);
    }
  }
  // A fish on a fishing line stays until the end of the animation.
  for (const [key, f] of fish) if (!seen.has(key) && !(f.until > performance.now()) && !f.catch) fish.delete(key);
  showEmpty();
  showFilter();
}

// An agents list or a state sent just before the end of a terminate does not bring the fish back.
function justEnded(key) {
  return performance.now() - (ended.get(key) ?? -Infinity) < ENDED_MS;
}

// An agent that is not in the list (for example the test agent of the Dev panel) shows as a fish for VISITOR_MS.
function visit(id, name, state) {
  const f = fish.get(id);
  if (f) return setState(f, state);
  if (justEnded(id)) return;
  const visitor = Object.assign(newFish(name, state, FALLBACK[hash(name) % FALLBACK.length]), { key: id, until: performance.now() + VISITOR_MS });
  fish.set(id, visitor);
  showEmpty();
  showFilter();
}

// A new place to swim to. Working fish cruise the whole tank; the others stay near the depth of their shoal and swim
// a little toward the middle of their shoal mates.
function pickTarget(f) {
  const top = swimTop();
  const bottom = swimBottom();
  const margin = 60;
  // Most targets (85 %) are ahead of the fish: it turns back only from time to time, or at a wall.
  const facing = Math.cos(f.yaw) >= 0 ? 1 : -1;
  let side = Math.random() < 0.85 ? facing : -facing;
  const ahead = (near, far) => {
    const reach = near + Math.random() * (far - near);
    if ((side > 0 ? width - margin - f.x : f.x - margin) < near) side = -side;
    return clamp(f.x + side * reach, margin, width - margin);
  };
  if (f.state === "working") {
    f.tx = ahead(150, 500);
    f.ty = top + Math.random() * (bottom - top) * 0.8;
    f.wait = 0;
  } else if (isAlarm(f.state)) {
    f.tx = ahead(80, 160);
    f.ty = top + (bottom - top) * 0.3 + (Math.random() - 0.5) * 40;
    f.wait = 1 + Math.random() * 2;
  } else {
    const rest = top + (bottom - top) * (0.45 + f.depth * 0.55);
    f.tx = ahead(80, 260);
    const mates = f.project ? [...fish.values()].filter((o) => o !== f && o.project === f.project) : [];
    if (mates.length) {
      const middle = mates.reduce((sum, o) => sum + o.x, 0) / mates.length;
      f.tx = clamp(f.tx + (middle - f.tx) * 0.45, margin, width - margin);
    }
    f.ty = clamp(rest + (Math.random() - 0.5) * 40, top, bottom);
    f.wait = Math.random() < 0.6 ? 1.5 + Math.random() * 4 : 0;
  }
}

const smoothstep = (t) => t * t * (3 - 2 * t);

function move(f, dt) {
  // A fish out of the focus goes to the back of the tank in FAR_S, and comes back the same way.
  const away = !inFocus(f);
  f.farT = clamp(f.farT + (away ? dt : -dt) / FAR_S, 0, 1);
  f.far = smoothstep(f.farT);
  // A fish let go after a drag darts away for FLEE_S: fast, and a little toward the back of the tank, away from you.
  const grab = f.grab;
  const line = f.catch; // A fishing line (see fishLines): the fish waits for the worm, darts to it, fights, goes up.
  const bite = line?.phase === "bite";
  if (f.flee > 0) {
    f.flee = Math.max(0, f.flee - dt);
    f.far = Math.max(f.far, 0.35 * Math.sin(Math.PI * (1 - f.flee / FLEE_S)));
  }
  f.sel += ((f.held ? 1 : 0) - f.sel) * Math.min(1, dt * 1.5);
  // A held fish swims out from under its panel a little faster than a calm fish. A far fish is slower.
  const cruise = (f.state === "working" ? 48 : f.held ? 36 : isAlarm(f.state) ? 14 : 20) * (1 - 0.3 * f.far);
  // A held fish eats only the flake of a card fed to it. A fish out of the focus eats nothing.
  if (f.food && (grab || line || (f.held && f.food.owner !== f) || !flakes.includes(f.food) || away)) f.food = null;
  // The fish whose chat is open stays fully visible. When the panel covers it, it swims out to just left of the
  // panel; else it stays near its place. There it hovers with small moves and faces the panel. When the panel gets
  // wider, its place moves out with the panel edge.
  if (f.held) {
    f.rest = 0;
    const edge = Math.max(60, width - chat.width - bodyLen(f) * 0.65 - 16);
    f.anchor ??= { x: f.x, y: clamp(f.y, swimTop(), swimBottom()) };
    f.anchor.x = Math.min(f.anchor.x, edge);
    const gap = Math.hypot(f.anchor.x - f.x, f.anchor.y - f.y);
    f.hover = !grab && !f.food && gap < (f.hover ? 60 : 24);
  }
  if (f.hover) {
    const ease = Math.min(1, dt * 0.6);
    f.x += (f.anchor.x - 6 + Math.sin(time * 0.3 + f.drift) * 6 * CALM - f.x) * ease;
    f.y += (f.anchor.y + Math.sin(time * 0.23 + f.drift * 2) * 5 * CALM - f.y) * ease;
  }
  // On a line, the fish stays at its place, then its nose goes to the worm.
  const tx = line ? (bite ? line.x - Math.sign(line.x - f.x) * bodyLen(f) * 0.4 : f.x) : f.food ? f.food.x : f.held ? f.anchor.x : f.tx;
  const ty = line ? (bite ? line.y : f.y) : f.food ? f.food.y : f.held ? f.anchor.y : f.ty;
  const dx = tx - f.x;
  const dy = ty - f.y;
  const dist = Math.hypot(dx, dy);
  if (f.food && dist < f.len * 0.35 + 10) {
    flakes.splice(flakes.indexOf(f.food), 1);
    f.food = null;
    f.rest = 0.8;
    puff(f, 2);
  } else if (!f.held && !f.food && (dist < 18 || (Math.abs(dx) < 20 && Math.abs(dy) < 60)) && f.rest <= 0) {
    f.rest = f.wait;
    pickTarget(f);
  }
  f.rest -= dt;

  // A turn is a yaw of half a turn around the vertical axis, with a smooth start and end. On the way, the fish
  // shows its head or its tail to the viewer, as a real fish does.
  const facing = Math.cos(f.yaw) >= 0 ? 1 : -1;
  const want = grab ? grab.dir : f.hover ? 1 : Math.abs(dx) > 12 ? Math.sign(dx) : facing; // The panel is at the right.
  if (f.turnT === null && want !== facing) {
    f.turnFrom = f.yaw;
    f.turnTo = f.yaw + (Math.random() < 0.5 ? Math.PI : -Math.PI);
    f.turnT = 0;
  }
  let yawRate = 0;
  if (f.turnT !== null) {
    f.turnT = Math.min(1, f.turnT + dt / (grab ? 0.45 : line ? 0.5 : f.flee > 0 ? 0.8 : f.state === "working" ? 1.7 : 2.4));
    const yaw = f.turnFrom + (f.turnTo - f.turnFrom) * smoothstep(f.turnT);
    yawRate = (yaw - f.yaw) / dt;
    f.yaw = yaw;
    if (f.turnT >= 1) {
      f.turnT = null;
      f.yaw = wrap(f.yaw);
    }
  }
  // On its way to the back, the fish turns a little away from you: you see more of its tail. On its way back, it
  // turns a little toward you: you see more of its face. 0 at rest, the most in the middle of the way (farT only, so
  // the dart after a drag does not turn it). sin(yaw) > 0 shows the tail (see drawFish), and cos(f.yaw) gives the
  // sign for each direction of swim. f.yaw stays the direction of swim; depthYaw changes only the drawing and the
  // speed in x. Its change bends the body a little, as a turn does.
  const wantDepth = (away ? DEPTH_YAW : -DEPTH_YAW) * Math.sin(Math.PI * f.farT) * Math.cos(f.yaw);
  const depthStep = (wantDepth - f.depthYaw) * Math.min(1, dt * 3);
  f.depthYaw += depthStep;
  f.yawRate += (yawRate + depthStep / dt - f.yawRate) * Math.min(1, dt * 6);

  // A caught fish fights back: it pulls against the hand in the way it faces, turns from side to side, jerks, and
  // beats its tail fast. Its body bends with the jerks.
  if (grab) {
    if ((grab.flip -= dt) < 0) {
      grab.flip = 0.4 + Math.random() * 0.8;
      grab.dir = -grab.dir;
    }
    const k = Math.min(1, dt * 10);
    f.x = clamp(f.x + (grab.x + Math.cos(f.yaw) * 14 + Math.sin(time * 23) * 3 * CALM - f.x) * k, 20, width - 20);
    f.y += (grab.y + Math.sin(time * 17) * 4 * CALM - f.y) * k;
    f.pitch = Math.sin(time * 9) * 0.3 * CALM;
    f.yawRate = yawRate + Math.sin(time * 13) * 1.5 * CALM;
    f.v = 0;
    f.phase += dt * 18;
    return;
  }
  // The line pulls the fish up by its nose, out of the tank.
  if (line?.phase === "reel") {
    f.pitch += (-1.2 - f.pitch) * Math.min(1, dt * 8);
    const cy = Math.cos(f.yaw + f.depthYaw);
    const r = bodyLen(f) * 0.4 * cy;
    f.x = line.x - r * Math.cos(f.pitch * cy);
    f.y = line.y - r * Math.sin(f.pitch * cy);
    f.phase += dt * 18;
    return;
  }

  let speed = f.hover || f.rest > 0 ? 0 : cruise * Math.min(1, dist / 90 + 0.3);
  if (f.food) speed = Math.max(speed, 30);
  if (f.flee > 0) speed = Math.max(speed, FLEE_V * f.flee / FLEE_S);
  if (line) speed = bite ? FLEE_V * clamp(Math.cos(f.yaw) * Math.sign(dx), 0, 1) : 0; // Fast to the worm, once it faces it.
  f.v += (speed - f.v) * Math.min(1, dt * (bite ? 6 : line ? 1.5 : 0.8));
  // The fish swims near level: at most 0.4 rad up or down, and level during a turn.
  const wantPitch = f.turnT === null && !f.hover ? clamp(Math.atan2(dy, Math.abs(dx) + 1), -0.4, 0.4) : 0;
  f.pitch += (wantPitch - f.pitch) * Math.min(1, dt * 1.2);

  // A fish with food may go down to the sand to eat a flake that lies there.
  const floor = f.food ? sandY(f.x) - 10 : swimBottom() + 12;
  f.x = clamp(f.x + Math.cos(f.yaw + f.depthYaw) * Math.cos(f.pitch) * f.v * dt, 20, width - 20);
  f.y = clamp(f.y + Math.sin(f.pitch) * f.v * dt, swimTop() - 20, floor);
  f.phase += dt * (1.6 + f.v * 0.08 + Math.abs(f.yawRate) * 1.5);

  // A far fish makes no bubbles and no sparks.
  f.bubbleIn -= dt;
  if (f.bubbleIn < 0) {
    if (f.far < 0.5) puff(f, 1 + Math.floor(Math.random() * 2));
    f.bubbleIn = 10 + Math.random() * 20;
  }
  // A working fish leaves a few small sparks behind it.
  if (f.state === "working" && (f.sparkIn -= dt) < 0 && f.far < 0.5) {
    const L = bodyLen(f);
    sparks.push({ x: f.x - Math.cos(f.yaw) * L * 0.45, y: f.y + (Math.random() - 0.5) * L * 0.15, life: 2.2, color: mix(f.color, "#ffe3a3", 0.7) });
    if (sparks.length > 80) sparks.shift();
    f.sparkIn = 0.3 + Math.random() * 0.4;
  }
}

// A small soft amber bubble with "?" above a blocked fish: a click on it or on the fish opens the chat panel, which
// shows the question. It stays faint on a far fish: the alarm passes through the haze.
// The bubble is above the dorsal fin: the second body shape has a tall fin.
const askY = (f) => viewY(f) - bodyLen(f) * [0.42, 0.72, 0.48][f.shape] - 12;
function drawAsk(f) {
  const x = f.x;
  const y = askY(f) + Math.sin(time * 1.3) * 1.5 * CALM;
  ctx.save();
  ctx.globalAlpha = 1 - 0.65 * f.far;
  ctx.fillStyle = "rgba(246, 200, 120, 0.16)";
  ctx.strokeStyle = "rgba(246, 200, 120, 0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(250, 218, 160, 0.95)";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", x, y + 0.5);
  ctx.restore();
}

function drawSparks(dt) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    if ((p.life -= dt) < 0) {
      sparks.splice(i, 1);
      continue;
    }
    p.y -= dt * 5;
    ctx.globalAlpha = (p.life / 2.2) * 0.7;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// The height of the body along the spine: 0 at the nose, the most near a third, thin at the base of the tail.
function profile(s) {
  return Math.min(1, 2.6 * Math.sqrt(s + 0.01) * Math.pow(1 - s, 1.2)) + 0.1 * s;
}

// The fish is a small 3D model: a spine with oval cross sections (x forward, y down, z to the viewer when the fish
// faces right), turned by its yaw and drawn back to front. In a turn, you see the fish from the front or the back.
// A point at x gets the depth -x * sin(yaw): with sin(yaw) > 0 the tail is nearer than the nose. depthYaw adds the
// small turn of the way to the back of the tank (tail to you) or back to the front (face to you).
// A fish at the back of the tank (far) loses most of its color, mixes into the haze and fades: at far = 1 about 20 %
// of the saturation stays. The selected fish (sel) has a soft halo in its own color that breathes slowly, and a thin
// light rim.
function drawFish(f) {
  const L = bodyLen(f);
  const working = f.state === "working";
  const own = mix(mix(f.color, pal.haze, (1 - f.z) * 0.35), "#ffffff", working ? 0.12 : 0);
  const [r0, g0, b0] = rgb(own).split(", ").map(Number);
  const gray = Math.round(0.299 * r0 + 0.587 * g0 + 0.114 * b0) * 0x010101;
  const base = mix(mix(own, `#${gray.toString(16).padStart(6, "0")}`, 0.8 * f.far), pal.haze, 0.3 * f.far);
  const dark = mix(base, "#0b1a24", 0.45);
  const light = mix(base, "#ffffff", 0.4);
  const fin = mix(base, "#ffffff", 0.2);
  const cy = Math.cos(f.yaw + f.depthYaw);
  const sy = Math.sin(f.yaw + f.depthYaw);
  const h = L * [0.24, 0.42, 0.32][f.shape];
  const wide = [0.55, 0.32, 0.6][f.shape];
  const B = L * 0.88;
  const y0 = viewY(f) + Math.sin(f.phase * 0.4) * 1.5;
  const alpha = (0.82 + 0.18 * f.z) * (1 - 0.35 * f.far);
  const breath = Math.sin(time * 0.9 + f.drift);

  // The selected fish: a soft halo in its own color.
  if (f.sel > 0.01) {
    const halo = ctx.createRadialGradient(f.x, y0, L * 0.2, f.x, y0, L * 1.3);
    halo.addColorStop(0, `rgba(${rgb(mix(f.color, "#ffffff", 0.35))}, ${(0.2 + 0.07 * breath) * f.sel})`);
    halo.addColorStop(1, `rgba(${rgb(f.color)}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(f.x, y0, L * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // A soft light around the fish: red for blocked, its own color for working. A far fish keeps a faint red halo.
  if (isAlarm(f.state) || (working && f.far < 0.99)) {
    const pulse = (isAlarm(f.state) ? 0.22 + 0.1 * Math.sin(time * 2) : (0.17 + 0.06 * Math.sin(time * 1.2 + f.phase * 0.1)) * (1 - f.far)) * (1 - 0.5 * f.far);
    const color = isAlarm(f.state) ? "239, 68, 68" : rgb(mix(light, "#f6d27a", 0.55));
    const halo = ctx.createRadialGradient(f.x, y0, L * 0.15, f.x, y0, L * 1.1);
    halo.addColorStop(0, `rgba(${color}, ${pulse})`);
    halo.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(f.x, y0, L * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  const proj = (x, z) => x * cy + z * sy;
  const depth = (x, z) => z * cy - x * sy;
  const wave = (s) => Math.sin(f.phase - s * 3);
  const N = 22;
  const spine = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const x = B * (0.45 - s);
    // The swim wave is mostly from side to side (z); the turn bends the body to the side.
    const z = B * s * s * (0.1 * wave(s) + clamp(f.yawRate, -2, 2) * 0.1);
    const y = B * 0.03 * s * s * wave(s);
    const half = h * profile(s);
    spine.push({ s, x, y, z, half, w: half * wide, X: proj(x, z), d: depth(x, z) });
  }
  const at = (s) => spine[Math.round(s * N)];

  ctx.save();
  ctx.translate(f.x, y0);
  ctx.rotate(f.pitch * cy);
  ctx.globalAlpha = alpha;

  const before = [];
  const after = [];

  // Dorsal and anal fins: thin, in the middle plane, so they go behind the body.
  before.push(() => {
    ctx.fillStyle = fin;
    ctx.globalAlpha = alpha * 0.8;
    const finH = L * [0.16, 0.45, 0.22][f.shape];
    const a = at(0.2), p = at(0.33), b = at(0.6), m = at(0.45);
    ctx.beginPath();
    ctx.moveTo(a.X, a.y - a.half * 0.85);
    ctx.quadraticCurveTo(p.X, p.y - p.half - finH * 1.5, b.X, b.y - b.half * 0.6);
    ctx.lineTo(m.X, m.y - m.half * 0.7);
    ctx.closePath();
    ctx.fill();
    const c = at(0.5), q = at(0.66), e = at(0.83);
    ctx.beginPath();
    ctx.moveTo(c.X, c.y + c.half * 0.85);
    ctx.quadraticCurveTo(q.X, q.y + q.half + finH, e.X, e.y + e.half * 0.6);
    ctx.lineTo(q.X, q.y + q.half * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = alpha;
  });

  // Tail fin: it beats from side to side, so from the side it gets narrow and wide again.
  const end = spine[N];
  const beat = 0.55 * wave(1.2) + clamp(f.yawRate, -2, 2) * 0.2;
  const tl = L * [0.28, 0.3, 0.42][f.shape];
  const th = L * [0.2, 0.3, 0.32][f.shape];
  const tailX = (u) => proj(end.x - u * Math.cos(beat), end.z - u * Math.sin(beat));
  (sy > 0.15 ? after : before).push(() => {
    ctx.fillStyle = fin;
    ctx.globalAlpha = alpha * 0.85;
    ctx.beginPath();
    ctx.moveTo(tailX(-0.03 * L), end.y);
    ctx.quadraticCurveTo(tailX(tl * 0.5), end.y - th * 0.3, tailX(tl), end.y - th);
    ctx.quadraticCurveTo(tailX(tl * 0.7), end.y, tailX(tl), end.y + th);
    ctx.quadraticCurveTo(tailX(tl * 0.5), end.y + th * 0.3, tailX(-0.03 * L), end.y);
    ctx.fill();
    // Fin rays.
    ctx.strokeStyle = mix(fin, "#ffffff", 0.35);
    ctx.globalAlpha = alpha * 0.3;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) {
      ctx.moveTo(tailX(0), end.y);
      ctx.lineTo(tailX(tl * (0.85 - Math.abs(k) * 0.05)), end.y + th * k * 0.9);
    }
    ctx.stroke();
    ctx.globalAlpha = alpha;
  });

  // Pectoral fins on the two sides.
  const chest = at(0.27);
  for (const side of [1, -1]) {
    const facingViewer = side * cy - 0.3 * sy > 0;
    (facingViewer ? after : before).push(() => {
      ctx.save();
      ctx.translate(proj(chest.x, chest.z + side * chest.w * 0.9), chest.y + chest.half * 0.35);
      ctx.rotate(0.6 + Math.sin(f.phase * 1.3 + side) * 0.3);
      ctx.fillStyle = fin;
      ctx.globalAlpha = alpha * 0.6;
      ctx.beginPath();
      ctx.ellipse(-0.05 * L, 0, 0.1 * L * Math.max(0.3, Math.abs(cy)), 0.04 * L, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // Body pattern and gill on the side that faces the viewer.
  const near = cy >= 0 ? 1 : -1;
  const show = Math.abs(cy);
  after.push(() => {
    if (f.shape === 0) {
      ctx.strokeStyle = mix(base, "#ffffff", 0.65);
      ctx.globalAlpha = alpha * 0.5 * show;
      ctx.lineWidth = h * 0.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let s = 0.12; s <= 0.9; s += 1 / N) {
        const p = at(s);
        ctx.lineTo(proj(p.x, p.z + near * p.w * 0.8), p.y - p.half * 0.2);
      }
      ctx.stroke();
    } else if (f.shape === 2) {
      const p = at(0.35);
      const shine = ctx.createRadialGradient(p.X, p.y - p.half * 0.45, 1, p.X, p.y - p.half * 0.45, L * 0.3);
      shine.addColorStop(0, "rgba(255, 255, 255, 0.25)");
      shine.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = shine;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(p.X, p.y - p.half * 0.3, L * 0.3, p.half * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const g = at(0.2);
    ctx.strokeStyle = dark;
    ctx.globalAlpha = alpha * 0.4 * show;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(proj(g.x, g.z + near * g.w * 0.6), g.y - g.half * 0.7);
    ctx.quadraticCurveTo(proj(g.x + L * 0.03, g.z + near * g.w), g.y, proj(g.x, g.z + near * g.w * 0.6), g.y + g.half * 0.7);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  });

  // Eyes: each one shows when it faces the viewer, as an oval when it is seen at an angle.
  const eye = at(0.1);
  const r = Math.max(1.8, 0.05 * L);
  for (const side of [1, -1]) {
    const facingViewer = side * 0.94 * cy - 0.35 * sy;
    if (facingViewer <= 0.05) continue;
    after.push(() => {
      const ex = proj(eye.x, eye.z + side * eye.w * 0.8);
      const ey = eye.y - eye.half * 0.2;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#f2efe6";
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * facingViewer, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#101418";
      ctx.beginPath();
      ctx.ellipse(ex + r * 0.15 * cy, ey, r * 0.65 * facingViewer, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + r * 0.3 * cy, ey - r * 0.3, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  for (const draw of before) draw();

  // Body: one oval per cross section, back to front. Seen from the side they make the profile; seen from the front,
  // an oval face.
  const shade = ctx.createLinearGradient(0, -h, 0, h);
  shade.addColorStop(0, dark);
  shade.addColorStop(0.45, base);
  shade.addColorStop(1, light);
  const band = ctx.createLinearGradient(0, -h, 0, h);
  band.addColorStop(0, mix(dark, "#000000", 0.3));
  band.addColorStop(0.5, mix(base, dark, 0.6));
  band.addColorStop(1, mix(light, dark, 0.4));
  // The side profile as one smooth shape, so that the edges have no bumps; then the ovals give the volume.
  const profileOf = (grow) => {
    const edge = [...spine.map((p) => [p.X, p.y - p.half - grow]), ...spine.map((p) => [p.X, p.y + p.half + grow]).reverse()];
    ctx.beginPath();
    ctx.moveTo((edge.at(-1)[0] + edge[0][0]) / 2, (edge.at(-1)[1] + edge[0][1]) / 2);
    for (let i = 0; i < edge.length; i++) {
      const [x, y] = edge[i];
      const [nx, ny] = edge[(i + 1) % edge.length];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
  };
  const step = (Math.abs(cy) * B) / N;
  const ovalOf = (p, grow) => {
    ctx.beginPath();
    ctx.ellipse(p.X, p.y, Math.max(p.w * Math.abs(sy), step * 0.6) + grow, Math.max(0.5, p.half) + grow, 0, 0, Math.PI * 2);
  };

  // A rim around the body: the side profile, then the ovals for the turns.
  const rim = (color, glow, blur, grow, opacity) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity;
    ctx.shadowColor = glow;
    ctx.shadowBlur = blur;
    profileOf(grow);
    ctx.fill();
    ctx.shadowBlur = 0;
    for (const p of spine) {
      ovalOf(p, grow);
      ctx.fill();
    }
    ctx.restore();
  };
  // The selected fish: a thin light rim, out of the gold rim of a working fish.
  if (f.sel > 0.01) rim(mix(f.color, "#ffffff", 0.8), `rgba(${rgb(f.color)}, 0.8)`, 8, working ? 3.2 : 1.6, alpha * f.sel * (0.6 + 0.15 * breath));
  // A working fish has a fine gold rim with a soft gold glow that breathes slowly. They go away at the back of the tank.
  if (working && f.far < 0.99) {
    const gold = Math.sin(time * 1.4 + f.phase * 0.05);
    rim("#f6d27a", "rgba(255, 205, 110, 0.9)", (10 + gold * 3) * (1 - f.far), 1.8, alpha * (0.8 + 0.15 * gold) * (1 - f.far));
  }

  ctx.fillStyle = shade;
  profileOf(0);
  ctx.fill();
  for (const p of [...spine].sort((a, b) => a.d - b.d)) {
    const banded = f.shape === 1 && [0.28, 0.48, 0.68].some((s) => Math.abs(p.s - s) < 0.03);
    ctx.fillStyle = banded ? band : shade;
    ovalOf(p, 0);
    ctx.fill();
  }

  for (const draw of after) draw();
  ctx.restore();
}

// Bubbles, flakes, pearls.

function puff(f, count) {
  const L = bodyLen(f);
  for (let i = 0; i < count; i++) {
    bubbles.push({ x: f.x + Math.cos(f.yaw) * L * 0.5, y: f.y - i * 4, r: 1 + Math.random() * 1.5, v: 18 + Math.random() * 10, phase: Math.random() * 6 });
  }
}

function dropFlake() {
  flakes.push({ x: 30 + Math.random() * (width - 60), y: -5, phase: Math.random() * 6, life: 12 });
  if (flakes.length > MAX_FLAKES) flakes.shift();
}

// The flake of a card fed to a fish falls just in front of it, and this fish eats it.
function feedFish(f) {
  const facing = Math.cos(f.yaw) >= 0 ? 1 : -1;
  const flake = { x: clamp(f.x + facing * 36, 30, width - 30), y: Math.max(swimTop(), f.y - 60), phase: Math.random() * 6, life: 12, owner: f };
  flakes.push(flake);
  if (flakes.length > MAX_FLAKES) flakes.shift();
  f.food = flake;
}

// The pearls are the unread conversations of Toko (toko.threads.watch, field unread), at most MAX_PEARLS, the newest.
// At the start they already rest on the sand. A conversation that becomes unread later drops its pearl from the fish
// of its agent (field agent of threads), or from the surface. A conversation read elsewhere sends its pearl to the
// jar. A pearl that goes for another reason (archived, too old, more than MAX_PEARLS) dissolves. A conversation of
// the jar that is unread again leaves the jar, and its pearl drops again.
let firstSync = true;
let threadList = []; // The latest list of threads.
const keyOf = (t) => (t.agent ? toko.agentKey(t.agent) : null);

function syncThreads(list) {
  threadList = list;
  const start = firstSync;
  firstSync = false;
  newDay();
  const unread = list.filter((t) => t.unread).slice(0, MAX_PEARLS);
  const keys = new Set(unread.map((t) => t.rootCardId));
  for (const p of pearls) {
    if (keys.has(p.key) || p.gone) continue;
    const t = list.find((t) => t.rootCardId === p.key);
    if (t && !t.unread) toJar(t);
    else dissolve(p);
  }
  for (const t of unread) {
    const old = pearls.find((p) => p.key === t.rootCardId && !p.gone);
    if (old) {
      old.thread = t;
      continue;
    }
    const kept = jar.items.find((item) => item.id === t.rootCardId);
    // An answer of threads from before the read of this conversation: it is read.
    if (kept && kept.leaf === t.leafCardId && Date.parse(t.updatedAt) <= Date.parse(kept.at)) continue;
    // A new message: the conversation leaves the jar.
    if (kept) {
      jar.items = jar.items.filter((item) => item !== kept);
      saveJar();
    }
    // The panel shows this conversation: it is read now, as in the Threads view.
    if (chat.key && chat.data && shows(chat.data, t)) {
      markRead(t);
      continue;
    }
    const owner = fish.get(keyOf(t));
    const h = hash(t.rootCardId);
    pearls.push({
      key: t.rootCardId, thread: t, hue: h % 360, u: ((h >>> 9) % 1000) / 1000, phase: h % 6,
      x: owner ? owner.x : null, tx: null, y: owner ? viewY(owner) : 0, v: 0, resting: start, gone: false, life: 1,
    });
  }
  placePearls();
}

// Each pearl rests on free sand: out of the front clumps and of the jar, and PEARL_GAP from the older pearls when
// there is room.
// A new pearl gets its place from its fish, or from hash(rootCardId) at the start. After a new layout, a pearl
// that is now behind a front clump rolls to the nearest free place.
function placePearls() {
  if (!width) return;
  const low = 24;
  const high = width - 24;
  const blocked = [...fronts, [JAR.x - JAR.w / 2 - 8, JAR.x + JAR.w / 2 + 8]];
  const taken = [...blocked];
  for (const p of pearls) {
    if (p.gone) continue;
    if (p.x !== null) p.x = clamp(p.x, low, high);
    const want = clamp(p.tx ?? p.x ?? low + p.u * (high - low), low, high);
    p.tx = freeX(want, taken, low, high) ?? freeX(want, blocked, low, high) ?? want;
    p.x ??= p.tx;
    taken.push([p.tx - PEARL_GAP, p.tx + PEARL_GAP]);
  }
}

// A small puff of bubbles where a pearl goes.
function fizz(p) {
  for (let i = 0; i < 4; i++) {
    bubbles.push({ x: p.x + (Math.random() - 0.5) * 8, y: p.y - 3 - i * 3, r: 0.8 + Math.random(), v: 12 + Math.random() * 8, phase: Math.random() * 6 });
  }
}

// A pearl that goes and is not read: it fades with a small puff of bubbles.
function dissolve(p) {
  if (p.gone) return;
  p.gone = true;
  if (hovered === p) hideLabel();
  if (p.x !== null) fizz(p);
}

// The jar: the conversations read today, newest first, one entry per conversation (a new read puts it at the top),
// at most JAR_MAX. It is in the saved data: { day: "YYYY-MM-DD", items: [{ id, leaf, title, agent, kind, hue, at }] }.
// A new day empties it.
const jar = { day: today(), items: [] };

function saveJar() {
  showJar();
  toko.store.set({ jar }).catch((error) => showError(error.message, jarButton));
}

function newDay() {
  if (jar.day === today()) return;
  const had = jar.items.length > 0;
  Object.assign(jar, { day: today(), items: [] });
  if (had) saveJar();
}

// A read conversation goes to the jar. Its pearl rises a little, flies in an arc to the neck of the jar in JAR_FLY_S,
// then falls on the heap.
function toJar(t) {
  newDay();
  const f = fish.get(keyOf(t));
  const item = {
    id: t.rootCardId, leaf: t.leafCardId, title: t.title, agent: f?.name ?? t.agentLabel ?? null, kind: f?.kind ?? null,
    hue: hash(t.rootCardId) % 360, at: new Date().toISOString(),
  };
  jar.items = [item, ...jar.items.filter((old) => old.id !== item.id)].slice(0, JAR_MAX);
  saveJar();
  const p = pearls.find((p) => p.key === t.rootCardId && !p.gone);
  if (!p) return;
  if (p.x === null) return dissolve(p);
  if (hovered === p) hideLabel();
  fizz(p);
  Object.assign(p, { gone: true, hold: false, resting: false, fly: { t: 0, x0: p.x, y0: p.y } });
}

// The place of a flying pearl: an arc from its start up and over to the neck of the jar, then a fall on the heap.
function flyTo(p) {
  const { t, x0, y0 } = p.fly;
  const top = jarRect().top;
  if (t < 0.8) {
    const k = smoothstep(t / 0.8);
    const cx = (x0 + JAR.x) / 2;
    const cy = Math.min(y0, top) - 50;
    return [(1 - k) ** 2 * x0 + 2 * (1 - k) * k * cx + k * k * JAR.x, (1 - k) ** 2 * y0 + 2 * (1 - k) * k * cy + k * k * (top - 2)];
  }
  const k = (t - 0.8) / 0.2;
  const slot = jarSlot(Math.min(jarLanded, JAR_HEAP - 1));
  return [JAR.x + (slot.x - JAR.x) * k, top - 2 + (slot.y - top + 2) * k * k];
}

// The panel data shows this conversation.
function shows(data, t) {
  return data.messages.some((m) => m.cardId === t.rootCardId || m.cardId === t.leafCardId);
}

// Mark a conversation read in Toko (action thread.read), once per conversation and newest card (again: a click on
// a pearl tries again after an error). The conversation then goes to the jar. On an error the pearl stays and fail
// shows the error (by default in the status line of the panel). Gives true when the conversation is read.
const readDone = new Set();
async function markRead(t, again = false, fail = (text) => setChatStatus(text, true)) {
  const sig = `${t.rootCardId}|${t.leafCardId}`;
  if (readDone.has(sig) && !again) return false;
  readDone.add(sig);
  try {
    await toko.do("thread.read", { cardId: t.leafCardId });
    t.unread = false;
    toJar(t);
    return true;
  } catch (error) {
    fail(error.message);
    return false;
  }
}

// A pearl dropped on the jar: the conversation is read, and the pearl falls in the jar. On an error the pearl falls
// back on the sand and the error shows at the jar.
async function dropInJar(p) {
  p.hold = true;
  const read = await markRead(p.thread, true, (text) => showError(text, jarButton));
  if (read) return;
  p.hold = false;
  p.tx = p.x;
  placePearls();
}

function pearlText(p) {
  const t = p.thread;
  const f = fish.get(keyOf(t));
  const at = new Date(t.updatedAt);
  const when = at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : at.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const name = f?.name ?? t.agentLabel ?? "Agent";
  return [name, [f?.kind, f?.place].filter(Boolean).join(" · "), `Last message at ${when}`, t.title, t.lastText, "Click to read."]
    .filter(Boolean).join("\n");
}

function fishText(f) {
  if (f.catch) return `${f.name}\nTerminating...`;
  const ask = asks(f) ? "Click to answer." : "";
  const tips = [
    f.project && (focus.project === f.project ? "Double-click: all projects." : "Double-click: only this project."),
    f.kind && (focus.kind === f.kind ? "Shift: all kinds." : `Shift: only ${f.kind}.`),
  ].filter(Boolean).join(" ");
  return [f.name, [f.kind, f.place, f.host].filter(Boolean).join(" · "), f.project && `Project: ${f.project}`, `State: ${f.state}`, ask, tips]
    .filter(Boolean).join("\n");
}

// A blocked agent waits for an answer: the chat panel shows its question.
function asks(f) {
  return toko.can("question") && f?.state === "blocked";
}

function pearlAt(x, y) {
  return pearls.findLast((p) => !p.gone && p.x !== null && Math.hypot(p.x - x, p.y - y) < 12);
}

// Only the fish in focus take the pointer: their body, and the "?" bubble of a blocked fish.
function fishAt(x, y) {
  return [...fish.values()].findLast((f) => inFocus(f) && (Math.hypot(f.x - x, viewY(f) - y) < bodyLen(f) * 0.5
    || (asks(f) && !f.held && Math.hypot(f.x - x, askY(f) - y) < 10)));
}

// Drawing of the tank, back to front.

function drawRays() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const slant = height * 0.18;
  for (let i = 0; i < 5; i++) {
    const x = width * (0.08 + i * 0.21) + Math.sin(time * 0.05 + i * 1.7) * width * 0.04 * CALM;
    const w = width * (0.05 + 0.03 * Math.sin(time * 0.08 + i));
    const alpha = pal.rayAlpha * (0.6 + 0.4 * Math.sin(time * 0.11 + i * 2.1));
    const ray = ctx.createLinearGradient(0, 0, 0, height * 0.9);
    ray.addColorStop(0, `rgba(${pal.ray}, ${alpha})`);
    ray.addColorStop(1, `rgba(${pal.ray}, 0)`);
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.3, 0);
    ctx.lineTo(x + w * 0.3, 0);
    ctx.lineTo(x + w * 1.2 + slant, height * 0.9);
    ctx.lineTo(x - w * 0.4 + slant, height * 0.9);
    ctx.fill();
  }
  ctx.restore();
}

function drawCaustics() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const count = Math.max(8, Math.round(width / 70));
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count) * width + Math.sin(time * 0.13 + i * 2.3) * 30 * CALM;
    const y = sandY(x) + 8 + Math.sin(time * 0.17 + i) * 5;
    const r = 18 + Math.sin(time * 0.21 + i * 1.1) * 6;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(${pal.ray}, ${pal.rayAlpha * 1.6})`);
    glow.addColorStop(1, `rgba(${pal.ray}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.8, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLeaves(plant) {
  const ground = sandY(plant.x) + 4;
  for (const leaf of plant.leaves) {
    const n = 12;
    const left = [];
    const right = [];
    const rib = [];
    let px = plant.x;
    let py = ground;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const sway = Math.sin(time * 0.35 + leaf.phase + k * 1.5) * 0.08 * k * CALM;
      // The leaf rises, then bends out under its own weight.
      const a = -Math.PI / 2 + leaf.spread * (0.45 + k * 0.6) + sway;
      if (i > 0) {
        px += Math.cos(a) * (leaf.len / n);
        py += Math.sin(a) * (leaf.len / n);
      }
      const half = leaf.w * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + k * 0.95)), 0.8) * (k < 0.15 ? 0.35 : 1);
      rib.push([px, py]);
      left.push([px - Math.sin(a) * half, py + Math.cos(a) * half]);
      right.push([px + Math.sin(a) * half, py - Math.cos(a) * half]);
    }
    const fill = ctx.createLinearGradient(plant.x, ground, px, py);
    fill.addColorStop(0, mix(plant.color, "#000000", 0.35 + leaf.tone));
    fill.addColorStop(1, mix(plant.color, "#ffffff", 0.12));
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [x, y] of left) ctx.lineTo(x, y);
    for (const [x, y] of right.reverse()) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = mix(plant.color, "#ffffff", 0.3);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [x, y] of rib.slice(1, -1)) ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawPlants(back) {
  for (const plant of plants) {
    if (plant.back !== back) continue;
    if (plant.kind === "sword") {
      drawLeaves(plant);
      continue;
    }
    const ground = sandY(plant.x) + 4;
    for (const blade of plant.blades) {
      const n = 12;
      const left = [];
      const right = [];
      let px = plant.x + blade.dx;
      let py = ground;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const sway = Math.sin(time * 0.45 + blade.phase + k * 2.2) * 0.22 * k * CALM;
        const a = -Math.PI / 2 + blade.lean * k * 0.7 + sway;
        if (i > 0) {
          px += Math.cos(a) * (blade.len / n);
          py += Math.sin(a) * (blade.len / n);
        }
        const half = blade.w * (1 - k * 0.85) * 0.5;
        left.push([px - Math.sin(a) * half, py + Math.cos(a) * half]);
        right.push([px + Math.sin(a) * half, py - Math.cos(a) * half]);
      }
      // Darker at the base, lighter at the tip, as in the light from above.
      const fill = ctx.createLinearGradient(plant.x, ground, px, py);
      fill.addColorStop(0, mix(plant.color, "#000000", 0.3 + blade.tone));
      fill.addColorStop(1, mix(plant.color, back ? pal.haze : "#ffffff", back ? blade.tone : 0.15));
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (const [x, y] of left) ctx.lineTo(x, y);
      for (const [x, y] of right.reverse()) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// Soft shadows of the fish on the sand: dark and small near the sand, light and wide high in the water. A far fish
// has no shadow.
function drawShadows() {
  for (const f of fish.values()) {
    if (f.far > 0.99) continue;
    const ground = sandY(f.x) + 6;
    const lift = clamp((ground - f.y) / height, 0, 1);
    const rx = bodyLen(f) * 0.45 * (1 + lift * 0.8);
    const spot = ctx.createRadialGradient(f.x, ground, 0, f.x, ground, rx);
    spot.addColorStop(0, `rgba(0, 0, 0, ${0.22 * (1 - lift) ** 2 * (1 - f.far)})`);
    spot.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.save();
    ctx.translate(0, ground * 0.8);
    ctx.scale(1, 0.2);
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.arc(f.x, ground, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSchool(dt) {
  // A small far school of tiny fish: decor only, not agents.
  const lx = width * (0.5 + 0.38 * Math.sin(time * 0.021));
  const ly = height * (0.32 + 0.12 * Math.sin(time * 0.033 + 1));
  ctx.fillStyle = mix(pal.haze, "#c8dce6", 0.3);
  ctx.globalAlpha = 0.45;
  for (const m of school) {
    if (!m.x) Object.assign(m, { x: lx + m.ox, y: ly + m.oy });
    const nx = m.x + (lx + m.ox + Math.sin(time * 0.3 + m.phase) * 8 - m.x) * Math.min(1, dt * m.lag);
    const ny = m.y + (ly + m.oy + Math.cos(time * 0.25 + m.phase) * 5 - m.y) * Math.min(1, dt * m.lag);
    if (Math.abs(nx - m.x) > 0.02) m.dir = nx > m.x ? 1 : -1;
    m.x = nx;
    m.y = ny;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.scale(m.dir, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, 5, 1.8, 0, 0, Math.PI * 2);
    ctx.moveTo(-4, 0);
    ctx.lineTo(-8, -2.2 + Math.sin(time * 6 + m.phase));
    ctx.lineTo(-8, 2.2 + Math.sin(time * 6 + m.phase));
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawSnow(dt) {
  for (const s of snow) {
    s.y += dt * (0.004 + s.z * 0.006);
    s.phase += dt * 0.3;
    if (s.y > 1) Object.assign(s, { y: 0, x: Math.random() });
    ctx.fillStyle = `rgba(220, 235, 240, ${(0.08 + s.z * 0.18) * (0.75 + 0.25 * Math.sin(time * 1.3 + s.phase * 3))})`;
    ctx.beginPath();
    ctx.arc(s.x * width + Math.sin(s.phase) * 6, s.y * height, 0.6 + s.z * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSnail(dt) {
  if (snail.rest > 0) snail.rest -= dt;
  else {
    snail.x += snail.dir * 3 * dt;
    if (snail.x < 30 || snail.x > width - 30) {
      snail.dir = snail.x < 30 ? 1 : -1;
      snail.rest = 8;
    } else if (Math.random() < dt / 40) snail.rest = 4 + Math.random() * 8;
  }
  const y = sandY(snail.x) + 3;
  ctx.save();
  ctx.translate(snail.x, y);
  ctx.scale(snail.dir, 1);
  ctx.fillStyle = mix("#c9b79a", pal.haze, 0.3);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.quadraticCurveTo(-4, -6, 10, -4);
  ctx.quadraticCurveTo(15, -3, 14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(11, -4);
  ctx.lineTo(15, -10 + Math.sin(time * 0.7));
  ctx.moveTo(9, -4);
  ctx.lineTo(10.5, -10 + Math.cos(time * 0.6));
  ctx.stroke();
  const shell = ctx.createRadialGradient(-4, -11, 1, -2, -8, 9);
  shell.addColorStop(0, mix("#d9a066", pal.haze, 0.2));
  shell.addColorStop(1, mix("#6b4026", pal.haze, 0.2));
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.arc(-2, -8, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(40, 20, 10, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let a = 0; a < 12; a += 0.3) {
    const r = 7 - a * 0.55;
    if (r < 0.5) break;
    ctx.lineTo(-2 + Math.cos(a) * r, -8 + Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.restore();
}

// A falling pearl drifts to its free place on the sand; a resting pearl follows the sand and rolls slowly to its
// place. A read pearl flies into the jar. The pearl of an agent out of the focus is dim.
function drawPearls(dt) {
  for (let i = pearls.length - 1; i >= 0; i--) {
    const p = pearls[i];
    if (p.fly) {
      if ((p.fly.t += dt / JAR_FLY_S) >= 1) {
        pearls.splice(i, 1);
        continue;
      }
      [p.x, p.y] = flyTo(p);
    } else if (p.gone && (p.life -= dt / 1.6) <= 0) {
      pearls.splice(i, 1);
      continue;
    }
    if (p.x === null) continue;
    if (p === drag?.p || p.hold || p.fly) {
      // A dragged pearl follows the pointer. A pearl dropped on the jar waits for the read.
    } else if (!p.resting) {
      p.v = Math.min(55, p.v + dt * 40);
      p.y += p.v * dt;
      p.x += (p.tx - p.x) * Math.min(1, dt * 0.7) + Math.sin(p.phase * 2) * dt * 4 * CALM;
      if (p.y >= sandY(p.x) - 4) p.resting = true;
    } else p.x += clamp(p.tx - p.x, -14 * dt, 14 * dt);
    if (p.resting) p.y = sandY(p.x) - 4;
    p.phase += dt * 0.8;
    // A pearl gets smaller as it falls in the jar.
    const r = (p === hovered ? 6.5 : 5) * (1 + (1 - p.life) * 0.3) * (p.fly ? 1 - 0.3 * clamp((p.fly.t - 0.6) / 0.4, 0, 1) : 1);
    ctx.globalAlpha = p.life * (1 - 0.65 * (fish.get(keyOf(p.thread))?.far ?? 0));
    if (p.resting) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + r * 0.8, r * 1.1, r * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const glow = ctx.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, r * 3.2);
    glow.addColorStop(0, `hsl(${p.hue} 75% 72% / ${0.32 + 0.12 * Math.sin(p.phase)})`);
    glow.addColorStop(1, `hsl(${p.hue} 75% 72% / 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    const shine = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, 0.5, p.x, p.y, r);
    shine.addColorStop(0, "#ffffff");
    shine.addColorStop(1, `hsl(${p.hue} 70% 74%)`);
    ctx.fillStyle = shine;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The jar of the read pearls: clear glass on the sand, with a rim, a neck and a reflection. Inside, the pearls of
// the conversations read today, at most JAR_HEAP. A pearl that flies to the jar is not in the heap yet. The rim gets
// brighter while you drag a pearl over the jar.
let jarLanded = 0; // The pearls on the heap, for the place where the next pearl falls.
function drawJar() {
  const { top, base } = jarRect();
  const x = JAR.x;
  const day = pal === PALETTES.light;
  const hot = Boolean(drag?.on && drag.p && overJar(drag.p.x, drag.p.y));
  const flying = new Set(pearls.filter((p) => p.fly).map((p) => p.key));
  const heap = jar.items.filter((item) => !flying.has(item.id));
  jarLanded = heap.length;
  ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
  ctx.beginPath();
  ctx.ellipse(x, base, JAR.w * 0.55, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(x - 13, top + 4);
    ctx.lineTo(x - 13, top + 9);
    ctx.quadraticCurveTo(x - 20, top + 11, x - 20, top + 18);
    ctx.lineTo(x - 20, base - 7);
    ctx.quadraticCurveTo(x - 20, base, x - 13, base);
    ctx.lineTo(x + 13, base);
    ctx.quadraticCurveTo(x + 20, base, x + 20, base - 7);
    ctx.lineTo(x + 20, top + 18);
    ctx.quadraticCurveTo(x + 20, top + 11, x + 13, top + 9);
    ctx.lineTo(x + 13, top + 4);
  };
  body();
  ctx.fillStyle = `rgba(220, 240, 255, ${day ? 0.1 : 0.06})`;
  ctx.fill();
  // The heap, from the bottom: the oldest of the newest JAR_HEAP first.
  heap.slice(0, JAR_HEAP).reverse().forEach((item, i) => {
    const { x: px, y: py } = jarSlot(i);
    ctx.fillStyle = `hsl(${item.hue} 70% 74%)`;
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.beginPath();
    ctx.arc(px - 1.1, py - 1.1, 1, 0, Math.PI * 2);
    ctx.fill();
  });
  body();
  ctx.strokeStyle = `rgba(230, 245, 255, ${hot ? 0.75 : day ? 0.45 : 0.32})`;
  ctx.lineWidth = hot ? 1.6 : 1.2;
  ctx.stroke();
  // The rim of the neck.
  ctx.fillStyle = `rgba(230, 245, 255, ${day ? 0.16 : 0.1})`;
  ctx.beginPath();
  ctx.rect(x - 15.5, top, 31, 4.5);
  ctx.fill();
  ctx.stroke();
  // A vertical reflection on the left of the glass.
  ctx.strokeStyle = `rgba(255, 255, 255, ${day ? 0.3 : 0.2})`;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - 14, top + 18);
  ctx.lineTo(x - 14, base - 9);
  ctx.stroke();
  ctx.lineCap = "butt";
}

function drawFlakes(dt) {
  // A flake without a fish goes to the nearest calm fish that has no food.
  for (const k of flakes) {
    if (fish.size && ![...fish.values()].some((f) => f.food === k)) {
      let best = null;
      for (const f of fish.values()) {
        if (f.food || f.held || f.catch || isAlarm(f.state) || !inFocus(f)) continue;
        const d = Math.hypot(f.x - k.x, f.y - k.y);
        if (d < 320 && (!best || d < best.d)) best = { f, d };
      }
      if (best) best.f.food = k;
    }
  }
  ctx.fillStyle = "#c98a4b";
  for (let i = flakes.length - 1; i >= 0; i--) {
    const k = flakes[i];
    const floor = sandY(k.x) - 2;
    if (k.y < floor) {
      k.y = Math.min(floor, k.y + dt * 16);
      k.phase += dt * 1.5;
      k.x += Math.sin(k.phase) * dt * 10;
    } else if ((k.life -= dt) < 0) {
      flakes.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = Math.min(1, k.life / 3);
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.phase);
    ctx.fillRect(-2.5, -1.5, 5, 3);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

let bubbleIn = 0;
function drawBubbles(dt) {
  bubbleIn -= dt;
  if (bubbleIn < 0 && width) {
    bubbles.push({ x: bubbler + (Math.random() - 0.5) * 6, y: sandY(bubbler) - 6, r: 1.2 + Math.random() * 2.3, v: 30 + Math.random() * 18, phase: Math.random() * 6 });
    bubbleIn = 0.25 + Math.random() * 0.5;
  }
  ctx.lineWidth = 1;
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.y -= b.v * dt;
    b.phase += dt * 3;
    b.r += dt * 0.12;
    if (b.y < 6) {
      bubbles.splice(i, 1);
      continue;
    }
    const x = b.x + Math.sin(b.phase) * 2.5 * CALM;
    ctx.strokeStyle = "rgba(220, 240, 255, 0.35)";
    ctx.fillStyle = "rgba(220, 240, 255, 0.08)";
    ctx.beginPath();
    ctx.arc(x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.beginPath();
    ctx.arc(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSurface() {
  const band = ctx.createLinearGradient(0, 0, 0, 28);
  band.addColorStop(0, `rgba(255, 255, 255, ${pal.surface})`);
  band.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, width, 28);
  ctx.strokeStyle = `rgba(255, 255, 255, ${pal.surface * 0.8})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width + 12; x += 12) ctx.lineTo(x, 6 + Math.sin(x * 0.02 + time * 0.6) * 2 * CALM + Math.sin(x * 0.007 - time * 0.4) * 2);
  ctx.stroke();
  // Moving lines of light just under the surface, fainter with depth.
  for (let j = 1; j <= 3; j++) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${pal.surface * 0.45 * (1 - j / 4)})`;
    ctx.beginPath();
    for (let x = 0; x <= width + 14; x += 14) {
      ctx.lineTo(x, 6 + j * 7 + Math.sin(x * (0.012 + j * 0.004) + time * (0.35 + j * 0.1) + j) * 3 * CALM);
    }
    ctx.stroke();
  }
}

// Terminate an agent: a fishing line catches its fish (right-click a fish, "Terminate agent"). The line goes down in
// front of the fish with a worm, the fish bites, then fights while Toko closes the pane of the agent (action
// agent.close). Done: the line pulls the fish out of the tank, and the fish goes. Error, or no answer in 10 s: the
// line breaks, the fish darts away, and the error shows near it.

// The nose of a fish (see drawFish): the hook holds it there.
function mouthOf(f) {
  const cy = Math.cos(f.yaw + f.depthYaw);
  const r = bodyLen(f) * 0.4 * cy;
  return [f.x + r * Math.cos(f.pitch * cy), viewY(f) + r * Math.sin(f.pitch * cy)];
}

async function terminate(key) {
  const f = fish.get(key);
  if (!f || f.catch) return;
  if (chat.key === key) closeChat();
  if (drag?.f === f) drag = null;
  hideLabel();
  const facing = Math.cos(f.yaw) >= 0 ? 1 : -1;
  const line = {
    key, f, phase: "drop", t: 0, done: null, worm: true,
    x: clamp(f.x + facing * 90, 40, width - 40), y: -12, depth: clamp(f.y, swimTop(), swimBottom()),
  };
  Object.assign(f, { catch: line, grab: null, flee: 0, food: null, hover: false });
  lines.push(line);
  try {
    await toko.do("agent.close", target(key));
    line.done ??= true;
  } catch (error) {
    line.done ??= error;
  }
}

function fishLines(dt) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const f = line.f;
    line.t += dt;
    if (line.phase === "drop") {
      const k = Math.min(1, line.t / (1.2 * SLOW));
      line.y = -12 + (line.depth + 12) * smoothstep(k);
      if (k === 1) Object.assign(line, { phase: "bite", t: 0 });
    } else if (line.phase === "bite") {
      // The fish darts to the worm (see move) and bites.
      const [mx, my] = mouthOf(f);
      if (Math.hypot(mx - line.x, my - line.y) < 10 || line.t > 1.2) {
        line.worm = false;
        puff(f, 4);
        f.grab = { x: f.x, y: f.y, dir: Math.cos(f.yaw) >= 0 ? -1 : 1, flip: 0.3 };
        Object.assign(line, { phase: "fight", t: 0 });
      }
    } else if (line.phase === "fight") {
      // The fish fights as in the hand (see move). The point of the hook moves with the pull.
      Object.assign(f.grab, {
        x: clamp(line.x + Math.sin(line.t * 1.4) * 34 * CALM, 40, width - 40),
        y: clamp(line.depth + Math.sin(line.t * 2.2) * 14 * CALM, swimTop(), swimBottom()),
      });
      if (line.t > 10) line.done ??= new Error("The agent did not stop in 10 s.");
      if (line.done && line.t >= 1.5 * SLOW) {
        f.grab = null;
        const [mx, my] = mouthOf(f);
        Object.assign(line, { x: mx, y: my, y0: my, t: 0 });
        if (line.done === true) line.phase = "reel";
        else {
          // The line breaks: the fish is free again.
          line.phase = "break";
          line.f = f.catch = null;
          letGo(f);
          showError(line.done.message, { left: f.x, width: 0, bottom: viewY(f) - bodyLen(f) * 0.5 });
        }
      }
    } else {
      // The line goes up fast, with the fish or empty. A fish out of the water makes a ring and a few bubbles.
      const T = 0.5 * SLOW;
      line.y = line.y0 - (line.y0 + 120) * Math.min(1, line.t / T) ** 2;
      if (f && !line.splash && line.y < 8) {
        line.splash = true;
        ripples.push({ x: line.x, t: 0 });
        for (let j = 0; j < 7; j++) bubbles.push({ x: line.x + (Math.random() - 0.5) * 24, y: 12 + Math.random() * 26, r: 1 + Math.random() * 1.6, v: 30 + Math.random() * 30, phase: Math.random() * 6 });
      }
      if (line.t < T) continue;
      lines.splice(i, 1);
      if (!f) continue;
      if (fish.get(line.key) === f) fish.delete(line.key);
      ended.set(line.key, performance.now());
      if (hovered === f) hideLabel();
      showEmpty();
      showFilter();
    }
  }
}

// A thin line from above the surface, a little curved, that moves slowly; tight and shaking in a fight; loose when it
// breaks. A J hook of metal and a pink-brown worm that wriggles, before the bite.
function drawLines(dt) {
  ctx.lineCap = "round";
  for (const line of lines) {
    const fight = line.phase === "fight";
    const [ex, ey] = fight ? mouthOf(line.f) : [line.x, line.y];
    const slack = line.phase === "break" ? 26 : fight || line.phase === "reel" ? 0 : 8;
    const shake = fight ? (Math.random() - 0.5) * 2.4 * CALM : 0;
    ctx.strokeStyle = "rgba(226, 232, 236, 0.55)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(line.x, -12);
    ctx.quadraticCurveTo((line.x + ex) / 2 + Math.sin(time * 1.3 + line.x) * slack * CALM + shake, (ey - 12) / 2, ex, ey);
    ctx.stroke();
    if (fight || line.phase === "reel") continue;
    if (line.worm) {
      for (let i = 0; i < 7; i++) {
        const k = i / 6;
        ctx.fillStyle = i % 2 ? "#b06f66" : "#c98a7e";
        ctx.beginPath();
        ctx.arc(ex - 3.5 + Math.sin(time * 6 + i * 0.9) * (1 + 4 * k) * CALM, ey + 12 + i * 2.6, 2.4 - k * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = "#c3ccd2";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex, ey + 10);
    ctx.arc(ex - 3.5, ey + 10, 3.5, 0, Math.PI);
    ctx.lineTo(ex - 7, ey + 7);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(ex + 0.4, ey + 1);
    ctx.lineTo(ex + 0.4, ey + 9);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  // Rings on the surface where a fish goes out.
  for (let i = ripples.length - 1; i >= 0; i--) {
    const ring = ripples[i];
    if ((ring.t += dt / 1.2) >= 1) {
      ripples.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 * (1 - ring.t)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(ring.x, 7, 6 + 40 * ring.t, 2 + 4 * ring.t, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// One frame of the tank, back to front. toko.canvas calls it at most 30 times per second (enough for slow motion, and
// lighter on the CPU for hours), sets the scale of the pixel ratio, and does not call it while the page is hidden.
function draw(_, { dt }) {
  // An older SDK gives dt 0 on the first frame: move divides by dt, and a NaN fish stops the loop (black tank).
  if (!scene || !dt) return;
  time += dt;
  const now = performance.now();

  fishLines(dt);
  const order = [];
  for (const [key, f] of fish) {
    if (f.until && f.until < now && !f.catch) {
      fish.delete(key);
      showEmpty();
      showFilter();
      continue;
    }
    move(f, dt);
    order.push(f);
  }
  order.sort((a, b) => a.z - b.z);
  // Far fish swim behind the back plants; the selected fish swims in front of the front plants.
  const drawOne = (f) => {
    drawFish(f);
    if (asks(f) && !f.held && !f.catch) drawAsk(f);
  };

  ctx.drawImage(scene, 0, 0, width, height);
  drawRays();
  drawCaustics();
  drawShadows();
  drawSchool(dt);
  // A dragged fish also swims in front.
  const front = (f) => f.held || f.grab;
  for (const f of order) if (f.far > 0.5 && !front(f)) drawOne(f);
  drawPlants(true);
  drawSnow(dt);
  drawSnail(dt);
  drawPearls(dt);
  drawJar();
  for (const f of order) if (f.far <= 0.5 && !front(f)) drawOne(f);
  drawSparks(dt);
  drawFlakes(dt);
  drawBubbles(dt);
  drawPlants(false);
  for (const f of order) if (front(f)) drawOne(f);
  drawLines(dt);
  drawSurface();
  ctx.drawImage(shade, 0, 0, width, height);
  if (fade) {
    fade.t -= dt / 1.4;
    if (fade.t <= 0) fade = null;
    else {
      ctx.globalAlpha = fade.t;
      ctx.drawImage(fade.c, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }
}

// A new size: a new layout, and new places to swim to. A hidden frame (another page of Toko) gives a 0 size: then
// toko.canvas keeps the old size, so the fish and the pearls keep their places.
function resize(size) {
  ({ width, height, ratio } = size);
  layout();
  for (const f of fish.values()) pickTarget(f);
}

// The chat with the agent of a fish: the newest conversation of the agent, and a box to send a message to it.

const chat = {
  key: null, card: null, data: null, sig: "", timer: 0, sending: false, width: 0,
  ghost: null, // The agent of a pearl whose fish is gone: name, kind, place, color.
  focus: null, // The card to show and highlight at the next render.
  question: null, qsig: "null", qtimer: 0, answering: false,
};

// The agent id "hostId|paneId" as the body of the actions send, question, answer, queue and agent.close.
function target(key) {
  const split = key.indexOf("|");
  return { hostId: key.slice(0, split), paneId: key.slice(split + 1) };
}

function agentOf(key) {
  return fish.get(key) ?? (key && chat.key === key ? chat.ghost : null);
}

function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// A short error for 4 s under a control, or above a box { left, width, bottom } of the tank. It is a toast of the
// SDK, moved to the place of the tooltip: above the point, or below it near the top edge.
function showError(text, node) {
  const box = node.getBoundingClientRect?.() ?? node;
  const list = toko.ui.toast(text, { error: true }).parentNode;
  list.style.transform = "none";
  const { width: w, height: h } = list.getBoundingClientRect();
  const x = box.left + box.width / 2;
  let top = box.bottom - h - 14;
  if (top < 8) top = Math.min(box.bottom + 18, innerHeight - h - 8);
  Object.assign(list.style, { left: `${clamp(x - w / 2, 8, Math.max(8, innerWidth - w - 8))}px`, top: `${Math.max(8, top)}px`, bottom: "auto" });
}

// card: open this conversation, not the newest one of the agent. focus: show and highlight this card.
// ghost: the agent when its fish is gone.
function openChat(key, { card = null, focus = null, ghost = null } = {}) {
  // A fish on a fishing line takes no panel: a pearl of its agent opens the panel without the fish.
  const live = fish.get(key);
  const f = live && !live.catch ? live : ghost;
  if (!f) return;
  if (chat.key !== key) {
    release();
    Object.assign(chat, { key, card: null, data: null, sig: "" });
    chatLog.replaceChildren(hint("Looking for the conversation..."));
    setChatStatus("");
    chatInput.value = "";
    fitInput();
    showQuestion(null);
    showQueue([]);
    resetOptions();
    closeFeed();
  }
  if (card && card !== chat.card) Object.assign(chat, { card, data: null, sig: "" });
  if (focus) chat.sig = ""; // Render again, so that the reply gets the highlight.
  Object.assign(chat, { ghost, focus });
  f.held = true;
  chatEl.style.setProperty("--fish", f.color);
  showChatHeader();
  chatEl.classList.add("open");
  chatEl.inert = false;
  document.body.classList.add("chatting");
  measurePanel();
  chatInput.focus({ preventScroll: true });
  loadChat();
  clearInterval(chat.timer);
  chat.timer = setInterval(loadChat, 4000); // loadChat also reads the queue.
  clearInterval(chat.qtimer);
  chat.qtimer = setInterval(loadQuestion, 2000);
  loadQuestion();
}

function closeChat() {
  if (!chat.key) return;
  release();
  chat.key = null;
  chat.ghost = null;
  clearInterval(chat.timer);
  clearInterval(chat.qtimer);
  showQuestion(null);
  showQueue([]);
  closeFeed();
  chatInput.blur();
  chatEl.classList.remove("open");
  chatEl.inert = true;
  document.body.classList.remove("chatting");
  chat.width = 0;
}

function release() {
  const f = fish.get(chat.key);
  if (!f) return;
  Object.assign(f, { held: false, anchor: null, hover: false });
  pickTarget(f);
}

function showChatHeader() {
  const f = agentOf(chat.key);
  if (!f) return;
  chatName.textContent = f.name;
  const state = document.createElement("span");
  state.className = `state ${f.state}`;
  state.textContent = f.state;
  chatMeta.replaceChildren(state, [f.kind, f.place].filter(Boolean).map((part) => ` · ${part}`).join(""));
  // While the agent is blocked, the message box gives a custom answer to its question: no send options then.
  chatInput.placeholder = asks(f) ? "Answer the agent" : `Message ${f.name}`;
  optionsEl.hidden = asks(f) || !toko.can("queue");
}

function hint(text) {
  return el("p", "hint", text);
}

function setChatStatus(text, error = false) {
  chatStatus.textContent = text;
  chatStatus.classList.toggle("error", error);
}

async function loadChat() {
  const key = chat.key;
  if (!key) return;
  loadQueue();
  try {
    // The newest conversation of the agent that is not archived (field agent of threads), so a message of the panel
    // is a reply in this conversation, not a new card.
    chat.card ??= toko.threads.of(key)?.leafCardId ?? null;
    const data = chat.card ? await toko.query("thread", { cardId: chat.card }) : null;
    if (chat.key !== key) return;
    renderChat(data);
    // The panel shows this conversation: an unread one is now read, as in the Threads view.
    const unread = data && threadList.find((t) => t.unread && shows(data, t));
    if (unread) markRead(unread);
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  }
}

function renderChat(data) {
  const f = agentOf(chat.key);
  showChatHeader();
  chat.data = data;
  const messages = (data?.messages ?? []).filter((m) => !m.draft).slice(-40);
  const last = messages.at(-1);
  const sig = JSON.stringify([messages.length, last?.cardId, last?.text.length, data?.pending]);
  if (sig === chat.sig) return;
  const first = chat.sig === "";
  chat.sig = sig;
  const atBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 60;
  const items = messages.map((m) => {
    const item = el("div", `msg ${m.side === "you" ? "you" : "agent"}`);
    item.dataset.card = m.cardId;
    const meta = el("div", "meta", `${m.side === "you" ? "You" : m.role} · ${new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    const body = document.createElement("div");
    body.innerHTML = markdown(m.text); // markdown() escapes the text first.
    item.append(meta, body);
    return item;
  });
  if (data?.pending) {
    const typing = el("div", "msg agent typing");
    typing.innerHTML = "<i></i><i></i><i></i>";
    typing.append(`${f?.name ?? "The agent"} is on it`);
    items.push(typing);
  }
  if (!items.length) items.push(hint(`No conversation with ${f?.name ?? "this agent"} yet. Write the first message.`));
  chatLog.replaceChildren(...items);
  // The reply of a pearl: scroll to it and highlight it for 2 s.
  const focus = items.find((item) => chat.focus && item.dataset.card === chat.focus);
  chat.focus = null;
  if (focus) {
    focus.classList.add("focus");
    focus.scrollIntoView({ block: "center", behavior: CALM < 1 ? "auto" : "smooth" });
    setTimeout(() => focus.classList.remove("focus"), 2000);
  } else if (first || atBottom) chatLog.scrollTop = chatLog.scrollHeight;
}

async function sendChat() {
  const text = chatInput.value.trim();
  const key = chat.key;
  if (!text || !key || chat.sending) return;
  const asking = asks(fish.get(key));
  const queueApi = toko.can("queue");
  // The send options: clear the context first, and When idle or At a time. An older Toko has none.
  const at = asking || !queueApi ? null : sendWhen.read();
  if (at === undefined) return setChatStatus("Choose a time.", true);
  const options = queueApi ? { clearFirst: chatClear.checked, ...(at && { at }) } : {};
  chat.sending = true;
  chatSend.disabled = true;
  setChatStatus("Sending...");
  try {
    let done;
    if (asking) {
      // A custom answer to the question of the blocked agent.
      await toko.do("answer", { ...target(key), text });
      setTimeout(loadQuestion, 600);
      done = "Answer sent.";
    } else {
      const replyTo = chat.data?.replyTo;
      let answer;
      if (replyTo) {
        // A reply in the conversation of the panel.
        answer = await toko.do("reply", { id: toko.uuid(), afterCardId: replyTo.cardId, body: text, ...options });
      } else if (toko.can("message")) {
        // No conversation in the panel: Toko continues the conversation of the agent, or makes a new card.
        answer = await toko.message(key, text, options);
      } else {
        // An older Toko: a new card, queued on this agent.
        const id = toko.uuid();
        const card = { id, body: text, createdAt: new Date().toISOString(), target: target(key), ...options };
        const { results } = await toko.do("capture", { cards: [card] });
        if (results[0].status === "error") throw new Error(results[0].error);
        answer = { cardId: id, queued: results[0].queued };
      }
      chat.card = answer.cardId;
      done = !answer.queued ? "Saved." : queueApi ? "Queued. Change it in Queued." : `Sent. ${agentOf(key)?.name ?? "The agent"} gets it when it is idle.`;
    }
    if (chat.key === key) {
      chatInput.value = "";
      fitInput();
      resetOptions();
      setChatStatus(done);
    }
    await loadChat();
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  } finally {
    chat.sending = false;
    chatSend.disabled = !chatInput.value.trim();
  }
}

function fitInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = `${chatInput.scrollHeight}px`;
  chatSend.disabled = chat.sending || !chatInput.value.trim();
}

// When idle, or At a time: two radios and a time field. at: the ISO date to show, or null for When idle. read() gives
// null for When idle, else the ISO date of the time: today, or tomorrow when this time is past. It gives undefined
// when At has no time. The time of At starts at the next full hour.
let pickers = 0;
function whenPicker(at = null) {
  const name = `when-${++pickers}`;
  const box = el("span", "when");
  const radio = (text, checked) => {
    const input = el("input");
    Object.assign(input, { type: "radio", name, checked });
    const label = el("label");
    label.append(input, text);
    box.append(label);
    return input;
  };
  const idle = radio("When idle", !at);
  const timed = radio("At", Boolean(at));
  const time = el("input");
  time.type = "time";
  time.setAttribute("aria-label", "Send time");
  box.append(time);
  const hhmm = (date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const reset = (value) => {
    idle.checked = !value;
    timed.checked = Boolean(value);
    time.value = value ? hhmm(new Date(value)) : "";
  };
  reset(at);
  time.addEventListener("input", () => (timed.checked = true));
  timed.addEventListener("change", () => {
    if (time.value) return;
    const next = new Date();
    next.setHours(next.getHours() + 1, 0);
    time.value = hhmm(next);
  });
  const read = () => {
    if (idle.checked) return null;
    if (!time.value) return undefined;
    const [hours, minutes] = time.value.split(":").map(Number);
    const when = new Date();
    when.setHours(hours, minutes, 0, 0);
    if (when <= new Date()) when.setDate(when.getDate() + 1);
    return when.toISOString();
  };
  return { box, read, reset };
}

// The send options under the message box: "Clear context" and When idle / At. A send or another agent resets them.
const sendWhen = whenPicker();
optionsEl.append(sendWhen.box);

function resetOptions() {
  chatClear.checked = false;
  sendWhen.reset(null);
}

// The queue of the agent of the panel (action queue): the sends that wait, in order, without the send that runs. It is
// read with the chat, every 4 s and just after a send. Each row changes its send (actions queue.edit, queue.now and
// queue.cancel), then reads the queue again. An older Toko has no queue.
async function loadQueue() {
  const key = chat.key;
  let sends = [];
  if (toko.can("queue") && fish.has(key)) {
    try {
      ({ sends } = await toko.query("queue", target(key)));
    } catch (error) {
      return chat.key === key && setChatStatus(error.message, true);
    }
  }
  if (chat.key === key) showQueue(sends);
}

const ICON_X = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

// Build the rows again only on a change, so that an open time editor stays.
function showQueue(sends) {
  const sig = JSON.stringify(sends);
  if (sig === queueEl.dataset.sig) return;
  queueEl.dataset.sig = sig;
  queueEl.hidden = !sends.length;
  queueEl.querySelector("summary").textContent = `Queued (${sends.length})`;
  queueList.replaceChildren(...sends.map(queueRow));
}

// One queued send: its title, then Clear, its time (a click opens the time editor), Send now and Cancel.
function queueRow(send) {
  const row = el("li", "q-send");
  const at = send.scheduleMode === "time" && send.scheduledAt ? send.scheduledAt : null;
  const button = (text, title, action) => {
    const node = el("button", "chip", text);
    node.type = "button";
    node.title = title;
    node.addEventListener("click", action);
    return node;
  };
  const acts = el("div", "q-acts");
  if (send.canClear) {
    const clear = button("Clear", "Clear the context before this send", () => queueDo(row, { sendId: send.id, clearFirst: !send.clearFirst }));
    clear.setAttribute("aria-pressed", String(send.clearFirst));
    acts.append(clear);
  }
  let editor = null;
  const when = button(at ? `At ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "When idle",
    at ? `${new Date(at).toLocaleString()}. Click to change.` : "Click to change when it is sent.", () => {
      when.setAttribute("aria-expanded", String(!editor));
      if (editor) {
        editor.remove();
        editor = null;
        return;
      }
      const pick = whenPicker(at);
      const saveTime = button("Save", "Save the new time", async () => {
        const value = pick.read();
        if (value === undefined) return setChatStatus("Choose a time.", true);
        if (await queueDo(row, { sendId: send.id, at: value }) && editor) when.click();
      });
      editor = el("div", "q-edit");
      editor.append(pick.box, saveTime);
      row.append(editor);
      pick.box.querySelector("input:checked").focus();
    });
  when.setAttribute("aria-expanded", "false");
  const cancel = button("", "Cancel this send", () => queueDo(row, { sendId: send.id }, "queue.cancel"));
  cancel.className = "ghost";
  cancel.innerHTML = ICON_X;
  cancel.setAttribute("aria-label", "Cancel this send");
  acts.append(when, el("span", "grow"), button("Send now", "Send it now", () => queueDo(row, { sendId: send.id }, "queue.now")), cancel);
  row.append(el("span", "title", send.title || "Untitled"), acts);
  return row;
}

async function queueDo(row, body, action = "queue.edit") {
  const key = chat.key;
  row.inert = true;
  let done = true;
  try {
    await toko.do(action, body);
  } catch (error) {
    done = false;
    if (chat.key === key) setChatStatus(error.message, true);
  }
  row.inert = false;
  await loadQueue();
  return done;
}

// Quick answers: the question of a blocked agent (action question), every 2 s while its panel is open.

async function loadQuestion() {
  const key = chat.key;
  let question = null;
  if (key && asks(fish.get(key))) {
    try {
      ({ question } = await toko.query("question", target(key)));
    } catch (error) {
      question = chat.question;
      if (chat.key === key) setChatStatus(error.message, true);
    }
  }
  if (chat.key !== key) return;
  showQuestion(question);
  showChatHeader();
}

const ICON_CHECK = '<svg class="icon" viewBox="0 0 24 24" role="img" aria-label="Answered"><path d="M20 6 9 17l-5-5"/></svg>';

function showQuestion(q) {
  const sig = JSON.stringify(q);
  if (sig === chat.qsig) return;
  chat.qsig = sig;
  chat.question = q;
  questionEl.hidden = !q;
  if (!q) return questionEl.replaceChildren();
  const nodes = [el("p", "q-head", "Waiting for your answer")];
  if (q.tabs.length) {
    const tabs = el("div", "q-tabs");
    for (const tab of q.tabs) {
      const chip = el("span", tab.active ? "chip active" : "chip");
      if (tab.done) chip.innerHTML = ICON_CHECK;
      chip.append(tab.label);
      tabs.append(chip);
    }
    nodes.push(tabs);
  }
  if (q.text) nodes.push(el("p", "q-text", q.text));
  for (const option of q.options) {
    const button = el("button", option.selected ? "q-opt selected" : "q-opt");
    button.type = "button";
    button.disabled = chat.answering;
    button.append(el("span", "key", option.key), el("span", "label", option.label));
    if (option.description) button.append(el("span", "desc", option.description));
    button.addEventListener("click", () => answerOption(option));
    nodes.push(button);
  }
  if (!q.options.length) nodes.push(el("pre", "q-screen", q.screen));
  questionEl.replaceChildren(...nodes);
}

async function answerOption(option) {
  const key = chat.key;
  if (!key || chat.answering) return;
  if (option.key === chat.question?.typeKey) {
    // This option opens a text field: the custom answer of the message box goes in it.
    chatInput.focus();
    return setChatStatus("Type your answer, then press Enter.");
  }
  chat.answering = true;
  lockQuestion();
  setChatStatus("Sending the answer...");
  try {
    await toko.do("answer", { ...target(key), key: option.key });
    if (chat.key === key) setChatStatus(`Answered: ${option.label}`);
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  } finally {
    chat.answering = false;
    lockQuestion();
    setTimeout(loadQuestion, 600);
  }
}

function lockQuestion() {
  for (const button of questionEl.querySelectorAll("button")) button.disabled = chat.answering;
}

// Feed a card: a list of the newest cards (actions boards and cards). A click queues the card on the agent of the
// panel (action send) and drops a flake that its fish eats.

let feedCards = [];

async function openFeed() {
  feedEl.hidden = false;
  feedButton.setAttribute("aria-expanded", "true");
  feedSearch.value = "";
  feedList.replaceChildren(el("li", "hint", "Loading the cards..."));
  feedSearch.focus();
  try {
    const [{ boards }, { cards }] = await Promise.all([toko.query("boards"), toko.query("cards", { limit: 100 })]);
    const names = new Map(boards.map((board) => [board.id, board.name]));
    feedCards = cards.map((card) => ({ ...card, board: card.boardIds.map((id) => names.get(id)).filter(Boolean).join(", ") }));
    showFeed();
  } catch (error) {
    feedList.replaceChildren(el("li", "hint", error.message));
  }
}

function closeFeed() {
  feedEl.hidden = true;
  feedButton.setAttribute("aria-expanded", "false");
}

// The cards come newest first. The search keeps the cards whose title has the text; the list shows at most 50.
function showFeed() {
  const text = feedSearch.value.trim().toLowerCase();
  const shown = feedCards.filter((card) => card.title.toLowerCase().includes(text)).slice(0, 50);
  if (!shown.length) return feedList.replaceChildren(el("li", "hint", feedCards.length ? "No card matches." : "No card yet."));
  feedList.replaceChildren(...shown.map((card) => {
    const button = el("button");
    button.type = "button";
    const day = new Date(card.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" });
    button.append(el("span", "title", card.title || "Untitled"), el("span", "sub", [card.board, day].filter(Boolean).join(" · ")));
    button.addEventListener("click", () => feedCard(card));
    const item = el("li");
    item.append(button);
    return item;
  }));
}

async function feedCard(card) {
  const key = chat.key;
  if (!key) return;
  const lock = (on) => feedList.querySelectorAll("button").forEach((button) => (button.disabled = on));
  lock(true);
  setChatStatus("Sending the card...");
  try {
    await toko.do("send", { cardId: card.id, ...target(key) });
    closeFeed();
    if (chat.key !== key) return;
    loadQueue();
    setChatStatus(`Card queued. ${agentOf(key)?.name ?? "The agent"} gets it when it is idle.`);
    const f = fish.get(key);
    if (f) feedFish(f);
  } catch (error) {
    lock(false);
    if (chat.key === key) setChatStatus(error.message, true);
  }
}

// The panel width: drag the handle on the left edge, or use the arrow keys on it. Double click: the default width.
// The width is in the saved data (panelWidth).
const PANEL_MIN = 320;
const panelMax = () => Math.max(PANEL_MIN, Math.min(720, innerWidth * 0.7));
let panelWidth = null; // null: the default width of the style sheet.

function setPanelWidth(value) {
  panelWidth = value === null ? null : Math.round(clamp(value, PANEL_MIN, panelMax()));
  if (panelWidth === null) document.documentElement.style.removeProperty("--panel");
  else document.documentElement.style.setProperty("--panel", `min(${panelWidth}px, calc(100vw - 24px))`);
  measurePanel();
}

// The fish of the panel waits beside the panel: it follows chat.width.
function measurePanel() {
  const now = Math.round(chatEl.getBoundingClientRect().width);
  resizer.setAttribute("aria-valuenow", now);
  resizer.setAttribute("aria-valuemax", Math.round(panelMax()));
  if (chat.key) chat.width = now + 12;
}

// toko.store saves 300 ms after the last change.
function keepWidth() {
  if (toko.store.get().panelWidth !== panelWidth) toko.store.set({ panelWidth }).catch((error) => setChatStatus(error.message, true));
}

resizer.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  resizer.setPointerCapture(event.pointerId);
  document.body.classList.add("resizing");
});
resizer.addEventListener("pointermove", (event) => {
  if (resizer.hasPointerCapture(event.pointerId)) setPanelWidth(innerWidth - 12 - event.clientX);
});
resizer.addEventListener("lostpointercapture", () => {
  document.body.classList.remove("resizing");
  keepWidth();
});
resizer.addEventListener("dblclick", () => {
  setPanelWidth(null);
  keepWidth();
});
resizer.addEventListener("keydown", (event) => {
  const step = { ArrowLeft: 16, ArrowRight: -16 }[event.key];
  if (!step) return;
  event.preventDefault();
  setPanelWidth(chatEl.getBoundingClientRect().width + step);
  keepWidth();
});
window.addEventListener("resize", measurePanel);

chatInput.addEventListener("input", fitInput);
chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendChat();
  }
});
chatSend.addEventListener("click", sendChat);
document.getElementById("panel-close").addEventListener("click", closeChat);
chatOpen.addEventListener("click", async () => {
  if (!chat.card) return setChatStatus("There is no conversation to open yet.");
  try {
    await toko.do("open", { cardId: chat.card });
  } catch (error) {
    setChatStatus(error.message, true);
  }
});
feedButton.addEventListener("click", () => (feedEl.hidden ? openFeed() : closeFeed()));
feedSearch.addEventListener("input", showFeed);
document.addEventListener("pointerdown", (event) => {
  if (!feedEl.hidden && !event.target.closest?.("#feed, #feed-open")) closeFeed();
});
// Esc in the panel closes the list of cards first, then the time editor of a queued send, then the panel. It also
// works in the text fields, where toko.ui.key does not look. preventDefault: the Esc of toko.ui.key does nothing more.
chatEl.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  if (!feedEl.hidden) {
    closeFeed();
    return feedButton.focus();
  }
  const edit = event.target.closest?.(".q-edit");
  if (edit) {
    const toggle = edit.parentNode.querySelector("[aria-expanded]");
    toggle.click();
    return toggle.focus();
  }
  closeChat();
});
// A digit answers the question of the blocked agent with this option, when the focus is not in a text field.
document.addEventListener("keydown", (event) => {
  if (event.target.closest?.("textarea, input") || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const option = chat.question?.options.find((o) => o.key === event.key);
  if (option) answerOption(option);
});

// A small Markdown renderer: code blocks, inline code, bold, italic, headings and lists. It escapes the text first,
// so the HTML that it gives has only these tags. Not toko.markdown: it gives h1 to h6 and links, and the style of the
// panel has rules for h4 only and no style for links.
function markdown(text) {
  const escape = (value) => value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const inline = (value) => escape(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const out = [];
  let para = [];
  let list = null;
  let code = null;
  const closePara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of text.split("\n")) {
    if (code) {
      if (/^\s*```/.test(line)) {
        out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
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
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(item[2])}</li>`);
      continue;
    }
    closeList();
    const head = line.match(/^#{1,6}\s+(.*)$/);
    if (head) {
      closePara();
      out.push(`<h4>${inline(head[1])}</h4>`);
    } else if (!line.trim()) closePara();
    else para.push(line);
  }
  if (code) out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
  closePara();
  closeList();
  return out.join("");
}

// Open the chat panel on a conversation and show its newest card. When the fish of the agent is gone, the panel
// still opens on this conversation. label, kind: the agent of a conversation of the jar.
function openThread(t, label = null, kind = null) {
  hideLabel();
  const key = keyOf(t);
  const name = fish.get(key)?.name ?? t.agentLabel ?? label ?? "Agent";
  const ghost = { name, kind, color: FALLBACK[hash(name) % FALLBACK.length], state: "gone" };
  openChat(key ?? `?|${t.rootCardId}`, { card: t.leafCardId, focus: t.leafCardId, ghost });
}

// A pearl opens the chat panel on its conversation and marks the conversation read: the pearl goes to the jar.
function openPearl(p) {
  openThread(p.thread);
  markRead(p.thread, true);
}

// Pointer, keys and full screen.

const tip = toko.ui.tooltip();
let hovered = null;
function hideLabel() {
  tip.hide();
  hovered = null;
}

let fishMenu = null; // The menu of a right-click on a fish.
canvas.addEventListener("mousemove", (event) => {
  if (drag || fishMenu?.el.isConnected) return;
  const p = pearlAt(event.offsetX, event.offsetY);
  const f = p ? null : fishAt(event.offsetX, event.offsetY);
  canvas.classList.toggle("point", Boolean(p || f));
  hovered = p ?? f;
  if (p) return tip.show(pearlText(p), p.x, p.y - 10);
  if (f) return tip.show(fishText(f), f.x, viewY(f) - bodyLen(f) * 0.4);
  tip.hide();
});

canvas.addEventListener("mouseleave", hideLabel);

canvas.addEventListener("click", (event) => {
  // The second click of a double-click only sets the focus (dblclick): the panel of the first click stays open.
  // The click at the end of a drag does nothing.
  if (event.detail > 1 || dragged) return;
  const p = pearlAt(event.offsetX, event.offsetY);
  if (p) return openPearl(p);
  const f = fishAt(event.offsetX, event.offsetY);
  if (f?.catch) return;
  hideLabel();
  if (f) openChat(f.key);
  else closeChat();
});

// Drag a pearl or a fish. A move of more than 5 px starts the drag, so a click still opens the panel. A dropped pearl
// falls to the nearest free place on the sand. A caught fish fights back (see move); let go, it darts away.
let drag = null; // { p, f, x0, y0, dx, dy, on }: the pearl or the fish, the start point, the offset from the pointer.
let dragged = false;
canvas.addEventListener("pointerdown", (event) => {
  dragged = false;
  if (event.button !== 0) return;
  const x = event.offsetX;
  const y = event.offsetY;
  const p = pearlAt(x, y);
  const f = p ? null : fishAt(x, y);
  if ((!p && !f) || f?.catch) return;
  drag = { p, f, x0: x, y0: y, dx: (p ?? f).x - x, dy: (p ?? f).y - y, on: false };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const { p, f } = drag;
  const x = clamp(event.offsetX + drag.dx, 20, width - 20);
  const y = event.offsetY + drag.dy;
  if (!drag.on) {
    if (Math.hypot(event.offsetX - drag.x0, event.offsetY - drag.y0) < 5) return;
    drag.on = true;
    hideLabel();
    canvas.classList.add("grabbing");
    if (f) {
      f.grab = { x, y, dir: Math.cos(f.yaw) >= 0 ? -1 : 1, flip: 0.3 };
      f.hover = false;
      f.flee = 0;
      puff(f, 3);
    }
  }
  if (p) {
    p.x = x;
    p.y = clamp(y, swimTop() - 20, sandY(x) - 4);
    p.resting = false;
  } else Object.assign(f.grab, { x, y: clamp(y, swimTop() - 20, swimBottom() + 12) });
});
// The end of a drag. It runs on pointerup, before the click event, so this click does nothing.
function endDrag() {
  if (!drag) return;
  const { p, f, on } = drag;
  drag = null;
  dragged = on;
  canvas.classList.remove("grabbing");
  if (!on) return;
  if (p) {
    p.v = 0;
    if (overJar(p.x, p.y)) return dropInJar(p);
    p.tx = p.x;
    placePearls();
    return;
  }
  letGo(f);
}

// Let go: the fish darts ahead, or back the other way when a wall is near.
function letGo(f) {
  f.grab = null;
  const facing = Math.cos(f.yaw) >= 0 ? 1 : -1;
  const side = (facing > 0 ? width - f.x : f.x) < 220 ? -facing : facing;
  const tx = clamp(f.x + side * (200 + Math.random() * 150), 60, width - 60);
  if (f.held) f.anchor = { x: tx, y: clamp(f.y, swimTop(), swimBottom()) };
  Object.assign(f, { tx, ty: clamp(f.y + (Math.random() - 0.5) * 80, swimTop(), swimBottom()), rest: 0, wait: 2, flee: FLEE_S });
  f.v = side === facing ? FLEE_V : FLEE_V * 0.4;
  puff(f, 4);
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

// Double-click a fish: only its project. Shift + double-click: only its kind. The same again shows all.
canvas.addEventListener("dblclick", (event) => {
  const f = fishAt(event.offsetX, event.offsetY);
  const field = event.shiftKey ? "kind" : "project";
  if (f?.[field] && !f.catch) setFocus({ [field]: focus[field] === f[field] ? null : f[field] });
});

// Right-click a fish in focus: a small menu with "Open chat" and "Terminate agent". A right-click elsewhere keeps the
// menu of the page.
canvas.addEventListener("contextmenu", (event) => {
  const f = pearlAt(event.offsetX, event.offsetY) ? null : fishAt(event.offsetX, event.offsetY);
  if (!f) return;
  event.preventDefault();
  if (f.catch) return;
  hideLabel();
  const stop = toko.can("agent.close");
  fishMenu = toko.ui.menu(event.clientX, event.clientY, [
    { label: "Open chat", icon: "message-square", onSelect: () => openChat(f.key) },
    {
      label: "Terminate agent", icon: "power", danger: true, disabled: !stop,
      title: stop ? `Stop ${f.name}: Toko closes its pane.` : "This Toko cannot stop an agent.",
      onSelect: () => terminate(f.key),
    },
  ]);
});

function toggleFullScreen() {
  const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  request.catch((error) => showError(`Full screen does not work here: ${error.message}`, { left: innerWidth - 120, width: 0, bottom: 60 }));
}

function showFullButton() {
  const on = Boolean(document.fullscreenElement);
  fullButton.replaceChildren(toko.ui.icon(on ? "minimize" : "maximize"));
  fullButton.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");
  fullButton.title = on ? "Exit full screen (F or Esc)" : "Full screen (F)";
}

fullButton.addEventListener("click", toggleFullScreen);
document.addEventListener("fullscreenchange", showFullButton);

// The SDK closes an open popover or menu on Esc before the shortcut runs: then Esc does nothing more.
let escClosesPop = false;
window.addEventListener("keydown", () => (escClosesPop = Boolean(filterPop || jarPop || fishMenu?.el.isConnected)), true);
// Esc out of the panel: the list of cards closes, then the chat panel. With no panel and no full screen, all the fish
// show. Esc in the panel: see the keydown of chatEl.
toko.ui.key("Escape", () => {
  if (escClosesPop) return;
  if (!feedEl.hidden) closeFeed();
  else if (chat.key) closeChat();
  else if (!document.fullscreenElement) clearFocus();
});
const once = (fn) => (event) => !event.repeat && fn();
toko.ui.key("f", once(toggleFullScreen));
toko.ui.key("n", once(newTank));
toko.ui.key("a", once(clearFocus));
newTankButton.addEventListener("click", newTank);

// Keep this tank: the seed of the tank goes in the saved data, and each start shows this tank. The seed gives the
// look and the layout. A click on a kept tank forgets it.
function showKept() {
  const kept = toko.store.get().keptTank?.seed === tankSeed;
  keepButton.hidden = !toko.can("data.save");
  keepButton.setAttribute("aria-pressed", String(kept));
  keepButton.setAttribute("aria-label", kept ? "Forget this tank" : "Keep this tank");
  keepButton.title = kept ? "Forget this tank (a new tank at each start)" : "Keep this tank (it shows at each start)";
}

keepButton.addEventListener("click", () => {
  const data = toko.store.get();
  const before = data.keptTank;
  toko.store.set({ keptTank: before?.seed === tankSeed ? null : { seed: tankSeed } }).catch((error) => {
    data.keptTank = before;
    showKept();
    showError(error.message, keepButton);
  });
  showKept();
});

// The focus: only the fish of a project and/or a kind stay in view, the other fish go to the back of the tank.
// The filter button opens a popover with one row per project and one row per kind of the tank, with the fish count.
// The button shows when the tank has 2 projects or 2 kinds, or a focus. The focus is in the saved data.
const filterList = el("div", "list filter-list");
let filterPop = null;

function setFocus(patch) {
  Object.assign(focus, patch);
  showFilter();
  toko.store.set({ focus: { ...focus } }).catch((error) => showError(error.message, filterButton));
}

function clearFocus() {
  if (focus.project || focus.kind) setFocus({ project: null, kind: null });
}

function showFilter() {
  const groups = ["project", "kind"].map((field) => {
    const counts = new Map();
    for (const f of fish.values()) if (f[field]) counts.set(f[field], (counts.get(f[field]) ?? 0) + 1);
    // A saved focus whose fish are gone keeps its row, with 0: the fish may come back.
    if (focus[field] && !counts.has(focus[field])) counts.set(focus[field], 0);
    return { field, counts: [...counts].sort(([a], [b]) => a.localeCompare(b)), show: counts.size >= 2 || Boolean(focus[field]) };
  });
  const active = Boolean(focus.project || focus.kind);
  document.body.classList.toggle("focused", active);
  filterButton.classList.toggle("on", active);
  filterButton.title = active ? `Filter fish: ${[focus.project, focus.kind].filter(Boolean).join(", ")}` : "Filter fish";
  filterButton.hidden = !groups.some((group) => group.show);
  if (filterButton.hidden) filterPop?.close();
  // Build the rows again only on a change, so that a row keeps the keyboard focus.
  const sig = JSON.stringify([groups, focus]);
  if (sig === filterList.dataset.sig) return;
  filterList.dataset.sig = sig;
  const was = filterList.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const nodes = [];
  for (const { field, counts, show } of groups) {
    if (!show) continue;
    nodes.push(el("h3", "", field === "project" ? "Projects" : "Kinds"));
    for (const [value, count] of counts) {
      const on = focus[field] === value;
      const row = el("button", "tk-row");
      row.type = "button";
      row.dataset.id = `${field}:${value}`;
      row.title = field === "project"
        ? (on ? "Show all projects" : `Show only the fish of ${value}`)
        : (on ? "Show all kinds" : `Show only the ${value} agents`);
      row.setAttribute("aria-pressed", String(on));
      row.setAttribute("aria-label", `${value}, ${count} fish`);
      const tick = toko.ui.icon("check", { size: 14 });
      tick.classList.add("tick");
      row.append(toko.ui.icon(field === "project" ? "folder" : "terminal", { size: 14 }), el("span", "tk-name", value), el("span", "tk-count", String(count)), tick);
      row.addEventListener("click", () => setFocus({ [field]: on ? null : value }));
      nodes.push(row);
    }
  }
  const all = el("button", "all", "Show all");
  all.type = "button";
  all.dataset.id = "all";
  all.title = "Show all the fish (A)";
  all.disabled = !active;
  all.addEventListener("click", clearFocus);
  nodes.push(all);
  filterList.replaceChildren(...nodes);
  if (was) (nodes.find((node) => node.dataset.id === was && !node.disabled) ?? filterList.querySelector("button:not(:disabled)"))?.focus();
}

// The filter popover stays open for the next choice. Esc, the button or a click outside closes it.
function openFilter() {
  hideLabel();
  document.body.classList.add("filtering");
  filterPop = toko.ui.popover(filterButton, filterList, {
    onClose: () => {
      filterPop = null;
      document.body.classList.remove("filtering");
    },
  });
  // 42 px under the top of the buttons, at their right edge: left of the chat panel when it is open.
  const box = controls.getBoundingClientRect();
  Object.assign(filterPop.el.style, { left: `${Math.max(8, box.right - filterPop.el.offsetWidth)}px`, top: `${box.top + 42}px` });
}

filterButton.addEventListener("click", () => (filterPop ? filterPop.close() : openFilter()));

// The jar of the read pearls: a transparent button on the jar of the canvas. Its list opens in a popover above it:
// one row per conversation read today, the newest at the top. A row opens the conversation in the chat panel; the
// conversation stays in the jar.
const jarList = el("div", "list jar-list");
let jarPop = null;

function jarText() {
  const n = jar.items.length;
  return n ? `Read today: ${n} conversation${n === 1 ? "" : "s"}. Click to see them.` : "Read pearls go here.";
}

function showJar() {
  const n = jar.items.length;
  jarButton.setAttribute("aria-label", `Read today: ${n} conversation${n === 1 ? "" : "s"}`);
  if (jarPop) renderJar();
}

function renderJar() {
  const rows = jar.items.map((item) => {
    const row = el("button", "tk-row");
    row.type = "button";
    row.title = item.title || "Untitled";
    const dot = el("span", "dot");
    dot.style.background = `hsl(${item.hue} 70% 74%)`;
    const text = el("span", "tk-name");
    text.append(el("span", "", item.agent ?? "Agent"), el("span", "sub", item.title || "Untitled"));
    const at = new Date(item.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    row.append(dot, text, el("span", "tk-count", at));
    row.addEventListener("click", () => {
      jarPop?.close();
      const t = threadList.find((t) => t.rootCardId === item.id) ?? { rootCardId: item.id, leafCardId: item.leaf, agentLabel: null };
      openThread(t, item.agent, item.kind);
    });
    return row;
  });
  jarList.replaceChildren(el("h3", "", "Read today"), ...(rows.length ? rows : [el("p", "hint", "No conversation read today.")]));
}

jarButton.addEventListener("click", () => {
  if (jarPop) return jarPop.close();
  hideLabel();
  renderJar();
  jarPop = toko.ui.popover(jarButton, jarList, { placement: "top", onClose: () => (jarPop = null) });
  // 12 px from the left edge, 8 px above the jar.
  const box = jarButton.getBoundingClientRect();
  Object.assign(jarPop.el.style, { left: "12px", top: "auto", bottom: `${innerHeight - box.top + 8}px`, maxHeight: `${Math.max(120, box.top - 20)}px` });
});
jarButton.addEventListener("mouseenter", () => {
  if (jarPop) return;
  const box = jarButton.getBoundingClientRect();
  tip.show(jarText(), box.left + box.width / 2, box.top);
});
jarButton.addEventListener("mouseleave", hideLabel);

// New tank: a new layout and look, with a slow cross-fade from the old tank.
let fade = null;
function newTank() {
  const old = document.createElement("canvas");
  old.width = canvas.width;
  old.height = canvas.height;
  old.getContext("2d").drawImage(canvas, 0, 0);
  fade = { c: old, t: 1 };
  tankSeed = Math.floor(Math.random() * 1e9);
  layout();
  showKept();
}

// The buttons and the cursor show while the pointer moves, then fade after 2.5 s.
let sleepTimer = 0;
function wake() {
  document.body.classList.add("awake");
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => document.body.classList.remove("awake"), 2500);
}
document.addEventListener("mousemove", wake);
document.addEventListener("keydown", wake);

filterButton.prepend(toko.ui.icon("filter"));
keepButton.append(toko.ui.icon("bookmark"));
newTankButton.append(toko.ui.icon("shuffle"));
showFullButton();
toko.canvas(canvas, { fps: 30, draw, resize });

toko.agents.watch((agents, change) => {
  if (change.type === "list") return update([...agents.values()]);
  const f = fish.get(change.id);
  if (f) setState(f, change.state);
});
// toko.agents.watch gives no agent.state for an agent that is not in the list: its fish is a visitor.
toko.on("agent.state", ({ id, name, state }) => toko.agents.get(id) || visit(id, name, state));
toko.on("card.created", dropFlake);
toko.on("theme", setTheme);

// The saved data: a kept tank shows in place of a random one; the panel gets its saved width; the focus comes back,
// and the fish out of it start at the back. Then the pearls of the unread conversations show. An older Toko saves
// nothing: the defaults.
toko.store.load({ keptTank: null, panelWidth: null, focus: { project: null, kind: null }, jar: null }).then((data) => {
  if (Number.isInteger(data.keptTank?.seed)) tankSeed = data.keptTank.seed;
  if (typeof data.panelWidth === "number") setPanelWidth(data.panelWidth);
  for (const field of ["project", "kind"]) focus[field] = typeof data.focus?.[field] === "string" ? data.focus[field] : null;
  for (const f of fish.values()) if (!inFocus(f)) f.farT = f.far = 1;
  // The jar of another day is empty.
  const items = data.jar?.day === today() && Array.isArray(data.jar.items) ? data.jar.items : [];
  jar.items = items.filter((item) => typeof item?.id === "string").slice(0, JAR_MAX);
  data.jar = jar; // The next save keeps today's jar, not an older one.
  loaded = true;
  layout();
  showKept();
  showFilter();
  showJar();
  toko.threads.watch(syncThreads);
});
