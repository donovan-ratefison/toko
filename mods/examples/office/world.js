// Office: the layout of the building, in world units (wu). Pure functions, no drawing.
// y grows down. The ground line is y = 0. One building per machine (hostId), side by side on the same ground: the
// building of this computer first, then the others by name. In each building, the lobby is the ground floor. The
// project rooms are on the floors above it, sorted by name, in at most 3 columns. A column has the width of its widest
// room, and each room fills its column. The top row can have fewer rooms: the building then steps down at the right.

export const ROOM_H = 300; // The inner height of a room.
export const WALL = 14; // The walls between the rooms and at the sides.
export const SLAB = 18; // The floor slabs between the floors.
export const FLOOR = 22; // The floor band at the bottom of a room: you see the floor a little from above.
export const PARAPET = 20; // The low wall around the roof.
export const SCALE = 1.5; // The size of the people and of their furniture (desks, chairs, seats), from the base drawing.
const PLINTH = 8; // The stone base under the lobby.
const DOOR_W = 190; // The door and the task shelf.
const DESK_W = 220;
const LOUNGE_W = 320;
const SHELF_W = 84;
const DECOR_W = 150;
const ENTRANCE_GAP = 140; // From the middle of the lobby to the reception and to the lounge.
const RECEPTION_W = 180;
const GAP = 360; // Between two buildings.
const LOCAL = "local"; // The hostId of this computer.
const SIGN_ROOM = 60; // Above the roofs, for the roof sign.
export const YARD_DEPTH = 510; // The yard in front of the buildings (yard.js), when the game is on.

// The wall colors: sage, peach, sky, lavender, butter, mint, rose, sand.
export const WALLS = ["#cfe3d0", "#f6d5c3", "#cfe1f2", "#e1d8f0", "#f5e6b8", "#c9ebe2", "#f2d0d8", "#eadfcf"];
// The same colors, a little stronger: carpets, chairs, beanbags, cabinets.
export const ACCENTS = ["#93c49a", "#eda983", "#8fb8e2", "#b5a0de", "#e8c45e", "#7ccdb7", "#e39aae", "#cfb48c"];

// The local date "YYYY-MM-DD".
export function today() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

export function hash(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// A seeded random (mulberry32): a room keeps the same look between starts.
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// A room of a building: the machine and the project. The lobby of this computer is roomId(null).
export const roomId = (project, host = LOCAL) => `${host}|${project === null ? "lobby" : `room:${project}`}`;

// The desks of the agents of one room. An agent keeps its desk while it is in the list (prev: key -> desk index).
// A new agent takes the first free desk.
export function assignDesks(prev, keys) {
  const out = new Map();
  const used = new Set();
  for (const key of keys) {
    const desk = prev.get(key);
    if (desk === undefined || used.has(desk)) continue;
    out.set(key, desk);
    used.add(desk);
  }
  let free = 0;
  for (const key of keys) {
    if (out.has(key)) continue;
    while (used.has(free)) free++;
    out.set(key, free);
    used.add(free);
  }
  return out;
}

// The place of a person: at its desk, on a seat of the lounge (done), or on the rug (idle). rank: the order of the
// person among the people of the room with the same pose.
export function spotOf(room, pose, desk, rank) {
  if (pose === "rug") return room.lounge.places[rank % room.lounge.places.length];
  if (pose === "seat") return room.lounge.seats[rank % room.lounge.seats.length];
  return room.desks[desk] ?? room.desks[0];
}

// The middle of the unread sheets on a desk, on the desk top, at the right of the laptop (the mug then goes left).
export const sheetSpot = (d) => ({ x: d.x + 40 * SCALE, y: d.y - 38 * SCALE });

export function roomAt(layout, x, y) {
  return layout.rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) ?? null;
}

const PLANTS = [["snake", 40], ["monstera", 64]];
const FLOOR_ITEMS = [["bookshelf", 72], ["coffee", 60], ["cooler", 38], ["floorlamp", 34]];

// Floor decor from x0 to x1: a plant first, then the items not in `used` (so each item shows one time), in a
// seeded order, while they fit. Plants fill the rest of the space.
function fillFloor(rand, x0, x1, base, out, used = new Set(), extra = []) {
  let x = x0 + 8 + rand() * 10;
  const put = ([type, w]) => {
    out.push({ type, x: x + w / 2, y: base, w, phase: rand() * 6, v: Math.floor(rand() * 4) });
    x += w + 10 + rand() * 16;
  };
  const k = Math.floor(rand() * 2);
  const items = shuffle([...FLOOR_ITEMS, ...extra].filter(([type]) => !used.has(type)), rand);
  for (const item of [PLANTS[k], ...items]) {
    if (x + item[1] > x1 - 8) continue;
    put(item);
    used.add(item[0]);
  }
  for (let i = k + 1; x + PLANTS[i % 2][1] <= x1 - 8; i++) {
    put(PLANTS[i % 2]);
    x += 60 + rand() * 60; // Filler plants stand apart.
  }
}

// One wall item centered on cx: a window, a frame or a poster, or nothing.
function wallItem(rand, cx, top, out) {
  const k = rand();
  if (k < 0.5) out.push({ type: "window", x: cx, y: top + 46, w: 92, h: 92, seed: Math.floor(rand() * 1e6) });
  else if (k < 0.88) {
    const w = 44 + Math.floor(rand() * 3) * 10;
    out.push({ type: "frame", x: cx + (rand() - 0.5) * 24, y: top + 56 + rand() * 14, w, h: Math.round(w * (0.75 + rand() * 0.5)), v: Math.floor(rand() * 6) });
  }
}

function fillWall(rand, x0, x1, top, out) {
  for (let x = x0; x + 110 <= x1; x += 120) wallItem(rand, x + 55, top, out);
}

// Wide windows, for the lobby.
function wideWindows(rand, x0, x1, top, out) {
  for (let x = x0; x + 160 <= x1; x += 176) out.push({ type: "window", x: x + 80, y: top + 46, w: 150, h: 92, seed: Math.floor(rand() * 1e6) });
}

// The lounge: a wall TV with a game console at the right, seats facing it, a rug in front.
function lounge(lx, base, sofa) {
  return {
    x: lx, w: LOUNGE_W, sofa,
    tv: { x: lx + 268, y: base - 146, w: 100, h: 60 },
    cabinet: { x: lx + 222, w: 92, h: 32 },
    console: { x: lx + 244, y: base - 32 },
    seats: Array.from({ length: 6 }, (_, i) => ({ x: lx + 186 - i * 64, y: base - 3 })),
    rug: { x: lx + 8, w: 304 },
    places: Array.from({ length: 6 }, (_, i) => ({ x: lx + 76 + (i % 2) * 138 + Math.floor(i / 2) * 46, y: base + 5 })),
  };
}

// The filing cabinet of the read papers: on the floor under the task shelf, between the brackets of its boards.
const cabinetUnder = (shelf) => ({ x: shelf.x + 20, w: 44, h: 54 });

// The seed of a room is its project name: the same project has the same look in each building. The lobby of another
// machine has its own seed, so two lobbies side by side do not look the same.
function baseRoom(project, host, x, y, w) {
  const seed = hash(project ?? (host === LOCAL ? "Lobby" : `Lobby ${host}`));
  const tone = seed % WALLS.length;
  return {
    id: roomId(project, host), project, host, label: project ?? "Lobby", lobby: project === null, seed,
    x, y, w, h: ROOM_H, base: y + ROOM_H - 9, floorY: y + ROOM_H - FLOOR,
    wall: WALLS[tone], accent: ACCENTS[tone], carpet: project !== null && (seed >> 5) % 3 === 0,
    desks: [], decor: [], lamps: [],
  };
}

function room(project, host, desks, x, y, w) {
  const r = baseRoom(project, host, x, y, w);
  const rand = seeded(r.seed);
  const doorX = x + 24;
  r.door = { x: doorX, w: 60, h: 168 };
  r.sign = { x: doorX + 30, y: r.floorY - 190 };
  r.shelf = { x: x + 98, w: SHELF_W };
  r.cabinet = cabinetUnder(r.shelf);
  for (let i = 0; i < desks; i++) r.desks.push({ x: x + DOOR_W + i * DESK_W + DESK_W / 2, y: r.base });
  const lx = x + DOOR_W + desks * DESK_W;
  r.lounge = lounge(lx, r.base, ((r.seed >> 7) & 1) === 1);
  for (const desk of r.desks) wallItem(rand, desk.x, y, r.decor);
  r.decor.push({ type: "clock", x: lx + 74, y: y + 96, r: 15 });
  if (rand() < 0.6) r.decor.push({ type: "pothos", x: lx + 20, y, phase: rand() * 6 });
  fillWall(rand, lx + LOUNGE_W + 10, x + w - 10, y, r.decor);
  fillFloor(rand, lx + LOUNGE_W, x + w, r.base, r.decor);
  r.lamps = [...r.desks.map((d) => d.x), lx + 150];
  r.spots = { door: { x: doorX + 30, y: r.base }, shelf: { x: r.shelf.x + r.shelf.w + 14, y: r.base } };
  return r;
}

// The lobby: the double glass entrance in the middle, the reception with the mail tray and the desks at the left,
// the lounge with a sofa at the right, big plants on both sides of the entrance.
function lobbyHalf(desks) {
  const left = ENTRANCE_GAP + RECEPTION_W + 30 + desks * DESK_W + SHELF_W + 20 + 70;
  const right = ENTRANCE_GAP + LOUNGE_W + 160;
  return Math.max(left, right);
}

function lobby(host, desks, x, y, w) {
  const r = baseRoom(null, host, x, y, w);
  const rand = seeded(r.seed);
  const cx = x + w / 2;
  r.door = { x: cx - 70, w: 140, h: 190, double: true };
  r.sign = { x: cx, y: r.floorY - 240 };
  r.reception = { x: cx - ENTRANCE_GAP - RECEPTION_W, w: RECEPTION_W, h: 56 };
  r.tray = { x: r.reception.x + 36, y: r.base - r.reception.h - 6 }; // On the counter top.
  for (let i = 0; i < desks; i++) r.desks.push({ x: r.reception.x - 30 - DESK_W / 2 - i * DESK_W, y: r.base });
  const shelfX = r.reception.x - 30 - desks * DESK_W - SHELF_W - 16;
  r.shelf = { x: shelfX, w: SHELF_W };
  r.cabinet = cabinetUnder(r.shelf);
  const lx = cx + ENTRANCE_GAP;
  r.lounge = lounge(lx, r.base, true);
  r.decor.push({ type: "bigplant", x: cx - 104, y: r.base, w: 50, phase: rand() * 6 });
  r.decor.push({ type: "bigplant", x: cx + 104, y: r.base, w: 50, phase: rand() * 6 });
  r.decor.push({ type: "frame", x: r.reception.x + RECEPTION_W / 2, y: y + 70, w: 96, h: 64, v: 5 });
  for (const desk of r.desks) wallItem(rand, desk.x, y, r.decor);
  r.decor.push({ type: "clock", x: lx + 74, y: y + 96, r: 15 });
  wideWindows(rand, x + 10, shelfX - 10, y, r.decor);
  wideWindows(rand, lx + LOUNGE_W + 10, x + w - 10, y, r.decor);
  // Each decor item one time in the lobby, plus a bench; plants fill the rest.
  const used = new Set();
  fillFloor(rand, lx + LOUNGE_W, x + w, r.base, r.decor, used, [["bench", 110]]);
  fillFloor(rand, x, shelfX - 6, r.base, r.decor, used, [["bench", 110]]);
  r.lamps = [...r.desks.map((d) => d.x), r.reception.x + RECEPTION_W / 2, lx + 150];
  r.spots = { door: { x: cx, y: r.base }, shelf: { x: shelfX + r.shelf.w + 14, y: r.base } };
  return r;
}

// One building from its left edge ox: { host, label, x0, x1, rooms, skyline, roofs, roofItems, plinth, top }.
// list: [{ project, desks }] of this machine, with project null for the lobby.
function building(list, host, label, ox) {
  const lobbyDesks = list.find((item) => item.project === null)?.desks ?? 0;
  const items = list.filter((item) => item.project !== null).sort((a, b) => a.project.localeCompare(b.project));
  const n = items.length;
  const cols = Math.min(3, Math.ceil(Math.sqrt(n)));
  const rows = cols ? Math.ceil(n / cols) : 0;
  const first = n - (rows - 1) * cols; // The rooms of the top row.
  // Row 0 is just above the lobby.
  const cell = (i) => (i < first ? { row: rows - 1, col: i } : { row: rows - 2 - Math.floor((i - first) / cols), col: (i - first) % cols });

  let widths = Array(cols).fill(0);
  items.forEach((item, i) => {
    const { col } = cell(i);
    widths[col] = Math.max(widths[col], DOOR_W + item.desks * DESK_W + LOUNGE_W + DECOR_W);
  });
  let inner = widths.reduce((sum, w) => sum + w, 0) + WALL * Math.max(0, cols - 1);
  const lobbyMin = 2 * lobbyHalf(lobbyDesks);
  if (inner < lobbyMin) {
    if (cols) widths = widths.map((w) => w + Math.ceil((lobbyMin - inner) / cols));
    inner = cols ? widths.reduce((sum, w) => sum + w, 0) + WALL * (cols - 1) : lobbyMin;
  }
  const x1 = ox + inner + 2 * WALL;
  const lobbyY = -PLINTH - ROOM_H;
  const rooms = [lobby(host, lobbyDesks, ox + WALL, lobbyY, inner)];
  const colX = [];
  let x = ox + WALL;
  for (const w of widths) {
    colX.push(x);
    x += w + WALL;
  }
  const tops = Array(cols).fill(lobbyY);
  items.forEach((item, i) => {
    const { row, col } = cell(i);
    const y = lobbyY - SLAB - row * (ROOM_H + SLAB) - ROOM_H;
    rooms.push(room(item.project, host, item.desks, colX[col], y, widths[col]));
    tops[col] = Math.min(tops[col], y);
  });

  // The roofs: one per column (or the lobby alone), at the top of its slab. A taller column keeps its full wall.
  const roofs = cols
    ? widths.map((w, c) => ({ x0: colX[c] - WALL, x1: colX[c] + w + WALL, y: tops[c] - SLAB }))
    : [{ x0: ox, x1, y: lobbyY - SLAB }];
  for (let c = 0; c + 1 < roofs.length; c++) {
    if (roofs[c].y < roofs[c + 1].y) roofs[c + 1].x0 = roofs[c].x1;
    else roofs[c].x1 = roofs[c + 1].x0;
  }
  // The outline of the building, parapets included.
  const skyline = [[ox, 0]];
  for (const roof of roofs) skyline.push([roof.x0, roof.y - PARAPET], [roof.x1, roof.y - PARAPET]);
  skyline.push([x1, 0]);

  const rand = seeded(n * 7919 + lobbyDesks);
  const wide = roofs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const roofItems = [
    { type: "planter", x: wide.x0 + 40 + rand() * Math.max(0, wide.x1 - wide.x0 - 260), y: wide.y },
    { type: "vent", x: wide.x1 - 70, y: wide.y },
  ];
  const top = Math.min(...roofs.map((roof) => roof.y)) - PARAPET;
  return { host, label, x0: ox, x1, rooms, skyline, roofs, roofItems, plinth: lobbyY + ROOM_H, top };
}

// list: [{ host, label, project, desks }], with project null for a lobby, host the hostId (default this computer)
// and label its hostLabel. One building per host: this computer first (always, also with no agent), then the others
// by label, GAP apart. Returns { buildings, rooms, byId, width, trees, bushes, bounds }. yard: the game is on, the
// bounds grow down by the depth of the yard.
export function buildLayout(list, yard = false) {
  const hosts = new Map([[LOCAL, { label: null, items: [] }]]);
  for (const item of list) {
    const host = item.host ?? LOCAL;
    if (!hosts.has(host)) hosts.set(host, { label: null, items: [] });
    const h = hosts.get(host);
    h.label ||= item.label;
    h.items.push(item);
  }
  const named = [...hosts].map(([host, h]) => [host, h.label || (host === LOCAL ? "This computer" : host), h.items]);
  const others = named.slice(1).sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: "base" }));
  const buildings = [];
  let ox = 0;
  for (const [host, label, items] of [named[0], ...others]) {
    const b = building(items, host, label, ox);
    buildings.push(b);
    ox = b.x1 + GAP;
  }
  const width = buildings[buildings.length - 1].x1;
  const rooms = buildings.flatMap((b) => b.rooms);
  // Trees and bushes at the sides of each building; the outer ones only at the two ends of the street.
  const trees = [];
  const bushes = [];
  buildings.forEach((b, i) => {
    const last = i === buildings.length - 1;
    trees.push({ x: b.x0 - 96, s: 1 });
    if (i === 0) trees.push({ x: b.x0 - 236, s: 0.8 });
    trees.push({ x: b.x1 + 118, s: 1.1 });
    bushes.push([b.x0 - 34, 0.9], [b.x1 + 40, 1]);
    if (i === 0) bushes.push([b.x0 - 172, 0.8]);
    if (last) bushes.push([b.x1 + 200, 0.8]);
  });
  const top = Math.min(...buildings.map((b) => b.top));
  return {
    buildings, rooms, byId: new Map(rooms.map((r) => [r.id, r])), width, trees, bushes,
    bounds: { x0: 0, y0: top - 10 - SIGN_ROOM, x1: width, y1: yard ? YARD_DEPTH : 24 },
  };
}
