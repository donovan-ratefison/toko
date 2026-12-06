// Office: a view mod. The agents of Toko are people in office buildings (toko.agents.watch), one building per
// machine. Each project is a room; the agents without a project work in the lobby. You pan and zoom the buildings
// like the map of a game.
// working, blocked and unknown: at the desk; idle: on the rug of the lounge; done: on a seat, plays on the TV.
// People walk between their spots (people.js). Unread conversations are sheets on the desks, read ones go to the
// filing cabinets, a new card flies in as a paper plane. A click on a door or a free desk hires an agent, the menu of
// a person renames it (hire.js). In front of the buildings, The Yard is a small game (yard.js, yard-draw.js): the human
// has an avatar (avatar.js); out of the building it does the garden work (garden.js), and in a raid (raid.js) the keys
// move it, the mouse fires and gives orders.
// The SDK of Toko: /_sdk/toko.js (bridge, agents, threads, store) and /_sdk/ui.js with /_sdk/ui.css (canvas loop,
// tooltip, toast, menu, popover, keys). The chat panel is in chat.js.

import { assignDesks, buildLayout, hash, roomAt, roomId, SCALE, sheetSpot, spotOf, today } from "./world.js";
import { drawMinimap, drawScene, middleOf, miniFit } from "./draw.js";
import { aim, goHome, leave, stay, stepPeople, stretch } from "./people.js";
import {
  chatKey, closeChat, el, initChat, markRead, openChat, openThread, panelShows, panelSpace, setPanelWidth, showChatHeader, showError,
  target,
} from "./chat.js";
import { canHire, freeName, hireForm, hostOf, hosts, renameForm } from "./hire.js";
import { agentDone, initYard, loadYard, setYardOn, stepYard, yardClick, yardOn, yardTip, yardView } from "./yard.js";
import { drawYard, drawYardScreen } from "./yard-draw.js";
import { aiming, followMe, inRaid, order } from "./raid.js";
import { aimAvatar, avatar, PAD, pullTrigger, throwBomb } from "./avatar.js";
import { strolling, walkHere } from "./garden.js";

const canvas = document.getElementById("scene");
const miniEl = document.getElementById("minimap");
const miniCanvas = miniEl.querySelector("canvas");
const namesEl = document.getElementById("names");
const yardEl = document.getElementById("yard");
const hudEl = document.getElementById("yard-hud");
const underEl = document.getElementById("yard-under");
const miniCtx = miniCanvas.getContext("2d");
const markersEl = document.getElementById("markers");
const empty = document.getElementById("empty");
const controls = document.getElementById("controls");
const fullButton = document.getElementById("full");

// The color of a visitor, or of an agent of an older Toko without colorHex: the same rule as Toko.
const FALLBACK = ["#f4a259", "#f2cf5b", "#4fc9b8", "#6fa8e8", "#a993e6", "#ee8fb8"];
const VISITOR_MS = 5000; // How long the person of an unknown agent (agent.state) stays.
const MAX_ZOOM = 2.5;
const PAN_SPEED = 700; // Screen px per second, with the keys.
const FLY_MS = 600;
const GLIDE_MS = 500; // The glide that shows the person of the panel beside the panel.
const ENDED_MS = 15000; // How long the agents list cannot bring back a person that went home.
const MAX_SHEETS = 40;
const CABINET_MAX = 60;
const SHEET_FLY_S = 1; // The flight of a read sheet to the filing cabinet.
const PLANE_S = 2; // The flight of the paper plane of a new card.
const CARD_S = 20; // How long the new card shows in the mail tray.
const HIRE_MS = 20000; // How long a door waits for the agent that you hired.
const PLANES_WAIT = 3; // The most cards that wait for their plane.
const STATES = { working: "Working", blocked: "Waiting for you", idle: "Idle", done: "Done, playing", unknown: "Unknown" };
const POSES = { idle: "rug", done: "seat" }; // The other states are at the desk.

let width = 0;
let height = 0;
let ratio = 1;
let time = 0;
let calm = false;
let dark = false;
const people = new Map(); // key: hostId|paneId
let desks = new Map(); // key -> desk index in its room
let layout = null;
let layoutSig = "";
let listed = false; // The first agents list came.
const cam = { x: 0, y: 0, zoom: 1 }; // The world point at the middle of the screen, and the scale.
let fitted = true; // The camera shows all the buildings: a new layout fits them again.
let flight = null; // { from, to, t, ms }
let zoomTo = null; // { zoom, sx, sy, wx, wy }: a smooth zoom that keeps the world point wx, wy under sx, sy.
const glide = { x: 0, y: 0 }; // The speed after a drag, in screen px per second.
const held = new Set(); // The movement keys that are down (event.code): they pan, or move the avatar when it is out.
let hits = []; // The people and the signs drawn in the last frame, in world units.
let following = false; // The camera follows the avatar (in a raid, or out for the garden work).
let loose = false; // The user moved the camera while it follows the avatar: it waits until the avatar walks.
let aimHere = false; // In a raid, the pointer is not on a hit of the office: a press fires.
let roomFocus = null; // The room of the last double-click.
let nextBlocked = 0;
let pointer = null; // The last place of the pointer on the scene.
let savedCam = null; // The camera of the saved data, used at the first agents list.
let camSig = ""; // The camera of the last frame.
let camMoved = false; // The camera moved since the last save.
const hiring = new Map(); // Room id -> { name, hostId, until }: the agent that you hired is on its way.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// The project of an agent for an older Toko without the field project: the last folder of its working folder,
// else the workspace part of its place.
function projectOf({ cwd, place }) {
  const folder = cwd?.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
  return folder || place?.split(" / ")[0] || null;
}

// failed is shown as blocked. An unknown status is "unknown".
function stateOf(status) {
  if (status === "failed") return "blocked";
  return STATES[status] ? status : "unknown";
}

// Agents and people.

// A person that went home: an agents list sent just before the end of agent.close does not bring it back.
const ended = new Map(); // key -> time of the end
const justEnded = (key) => performance.now() - (ended.get(key) ?? -Infinity) < ENDED_MS;

// A new agent after the first list comes in by the door (fresh). A gone agent walks out by the door. A lower queued
// sends the person to the task shelf (fetch). The look (p.h) comes from the name at the first list and stays after a
// rename; an agent without a color in Toko (color null) keeps its first colorHex too.
function update(agents) {
  const seen = new Set();
  const now = performance.now();
  for (const agent of agents) {
    const key = toko.agentKey(agent);
    if (justEnded(key)) continue;
    seen.add(key);
    const state = stateOf(agent.status);
    const old = people.get(key);
    const p = old ?? { key, h: hash(agent.name), since: now, fresh: listed };
    if (p.state !== state) p.since = now;
    if (state === "working" && p.state !== "working") p.workFrom = listed ? now : null; // The start of the work, when known.
    if ((agent.queued ?? 0) < p.queued) p.fetch = true;
    if (p.leaving && !p.home) stay(p);
    Object.assign(p, {
      name: agent.name, kind: agent.kind, place: agent.place, hostId: agent.hostId ?? "local", host: agent.hostLabel, state, status: agent.status,
      color: agent.color === null && p.color ? p.color : agent.colorHex ?? FALLBACK[p.h % FALLBACK.length],
      project: "project" in agent ? agent.project : projectOf(agent), cwd: agent.cwd ?? null, queued: agent.queued ?? 0, until: undefined,
    });
    people.set(key, p);
    // The agent that you hired came: its door closes.
    if (!old) for (const [id, w] of hiring) if (w.hostId === p.hostId && w.name === p.name) hiring.delete(id);
  }
  // A visitor stays until its time is over.
  for (const [key, p] of people) {
    if (seen.has(key) || p.until > now) continue;
    if (p.until !== undefined) people.delete(key);
    else leave(p);
  }
  const first = !listed;
  listed = true;
  relayout(first);
  useSavedCam();
  showChatHeader(); // A new name or state of the agent of the panel.
}

function setState(p, status) {
  const state = stateOf(status);
  p.status = status;
  if (p.state === state) return;
  p.state = state;
  p.since = performance.now();
  if (state === "working") p.workFrom = p.since;
  place();
}

// An agent that is not in the list (for example the test agent of the Dev panel) shows in the lobby of this
// computer for 5 s.
function visit(id, name, status) {
  const old = people.get(id);
  if (old) return setState(old, status);
  const now = performance.now();
  people.set(id, {
    key: id, h: hash(name), since: now, name, kind: "", place: "", hostId: "local", host: "", state: stateOf(status), status,
    color: FALLBACK[hash(name) % FALLBACK.length], project: null, queued: 0, until: now + VISITOR_MS,
  });
  relayout();
  setTimeout(() => {
    const p = people.get(id);
    if (p?.until && p.until <= performance.now()) {
      people.delete(id);
      relayout();
    }
  }, VISITOR_MS + 50);
}

// A new layout when the set of rooms or buildings, the desk count of a room or the name of a machine changes. One
// room per machine and project (roomId). The camera stays on the same world point, or fits the new layout when it
// showed everything.
function relayout(instant = false) {
  const groups = new Map([[roomId(null), { host: "local", project: null, keys: [] }]]);
  for (const p of people.values()) {
    const id = roomId(p.project, p.hostId);
    if (!groups.has(id)) groups.set(id, { host: p.hostId, project: p.project, keys: [] });
    groups.get(id).keys.push(p.key);
  }
  const next = new Map();
  const rooms = [];
  for (const { host, project, keys } of groups.values()) {
    const assigned = assignDesks(desks, keys);
    for (const [key, desk] of assigned) next.set(key, desk);
    const used = keys.length ? Math.max(...assigned.values()) + 1 : 0;
    const label = keys.map((key) => people.get(key).host).find(Boolean);
    rooms.push({ host, label, project, desks: used ? Math.max(2, used) : project === null ? 0 : 2 });
  }
  desks = next;
  rooms.sort((a, b) => a.host.localeCompare(b.host) || (a.project ?? "").localeCompare(b.project ?? ""));
  const sig = JSON.stringify(rooms) + yardOn();
  if (sig !== layoutSig) {
    layoutSig = sig;
    layout = buildLayout(rooms, yardOn());
    roomFocus = null;
    if (width) {
      if (fitted) fitAll(!instant);
      else clampCam();
    }
  }
  place();
  empty.hidden = people.size > 0;
}

// The room, the desk and the goal (pose and spot) of each person: people.js moves the person there. The done people
// of a room take the seats in the order of their desks, the idle people the places on the rug. A person that goes
// out keeps no seat and no place.
function place() {
  const ranks = new Map();
  const list = [...people.values()].sort((a, b) => desks.get(a.key) - desks.get(b.key));
  for (const p of list) {
    p.room = layout.byId.get(roomId(p.project, p.hostId));
    p.desk = desks.get(p.key);
    if (p.leaving) continue;
    const pose = POSES[p.state] ?? "desk";
    const id = `${p.room.id}|${pose}`;
    const rank = ranks.get(id) ?? 0;
    ranks.set(id, rank + 1);
    p.goal = { pose, spot: spotOf(p.room, pose, p.desk, rank) };
    aim(p);
  }
}

// The end of a trip of people.js: the person went out by the door, or Send home did not work (the error shows as a
// toast above the person).
const LIFE = {
  out(p) {
    people.delete(p.key);
    if (p.home) ended.set(p.key, performance.now());
    relayout();
  },
  fail(p, error) {
    place();
    const s = toScreen(p.spot.x, p.spot.y - 100 * SCALE);
    showError(error.message, { left: s.x, width: 0, bottom: s.y });
  },
};

// The camera.

// All the buildings: 6 % of the screen height above the roof signs, at least 4 % under the ground, 3 % at the sides.
// When the width limits the zoom, the buildings are in the middle of the height.
function fitView() {
  const { x0, y0, x1, y1 } = layout.bounds;
  const zoom = Math.min((width * 0.94) / (x1 - x0), (height * 0.9) / (y1 - y0));
  const top = Math.max(height * 0.06, (height - (y1 - y0) * zoom) / 2);
  return { x: (x0 + x1) / 2, y: y0 + (height / 2 - top) / zoom, zoom };
}
const fitZoom = () => fitView().zoom;

// The camera cannot go so far that less than 25 % of the screen shows the buildings.
function clampCam(c = cam) {
  if (!width) return;
  c.zoom = clamp(c.zoom, Math.min(fitZoom() * 0.8, MAX_ZOOM), MAX_ZOOM);
  const { x0, y0, x1, y1 } = layout.bounds;
  const vw = width / c.zoom;
  const vh = height / c.zoom;
  const mx = Math.min(0.25 * vw, x1 - x0);
  const my = Math.min(0.25 * vh, y1 - y0);
  c.x = clamp(c.x, x0 + mx - vw / 2, x1 - mx + vw / 2);
  c.y = clamp(c.y, y0 + my - vh / 2, y1 - my + vh / 2);
}

const toWorld = (sx, sy) => ({ x: cam.x + (sx - width / 2) / cam.zoom, y: cam.y + (sy - height / 2) / cam.zoom });
const toScreen = (wx, wy) => ({ x: (wx - cam.x) * cam.zoom + width / 2, y: (wy - cam.y) * cam.zoom + height / 2 });
function viewRect() {
  const hw = width / 2 / cam.zoom;
  const hh = height / 2 / cam.zoom;
  return { x0: cam.x - hw, y0: cam.y - hh, x1: cam.x + hw, y1: cam.y + hh };
}

// The user moves the camera: stop the animations.
function takeCamera() {
  flight = null;
  fitted = false;
  roomFocus = null;
  loose = true;
}

// mine: the camera goes to the avatar (not a move of the user).
function fly(to, ms = FLY_MS, mine = false) {
  const target = { ...to };
  clampCam(target);
  flight = { from: { ...cam }, to: target, t: 0, ms };
  zoomTo = null;
  glide.x = glide.y = 0;
  loose = !mine;
}

function fitAll(animate) {
  const target = fitView();
  roomFocus = null;
  if (animate) fly(target);
  else {
    flight = null;
    Object.assign(cam, target);
    clampCam();
  }
  fitted = true;
}

function fitRoom(r) {
  fly({ x: r.x + r.w / 2, y: r.y + r.h / 2, zoom: Math.min(width / (r.w + 80), height / (r.h + 140), MAX_ZOOM) });
  fitted = false;
  roomFocus = r.id;
}

function flyTo(p) {
  if (!p) return;
  fly({ x: p.spot.x, y: p.spot.y - 50 * SCALE, zoom: Math.max(cam.zoom, 1.2) });
  fitted = false;
  roomFocus = null;
}

// A smooth zoom by a factor, around a screen point (the middle of the screen by default).
function zoomBy(factor, sx = width / 2, sy = height / 2) {
  const zoom = clamp((zoomTo?.zoom ?? cam.zoom) * factor, Math.min(fitZoom() * 0.8, MAX_ZOOM), MAX_ZOOM);
  const w = toWorld(sx, sy);
  takeCamera();
  zoomTo = { zoom, sx, sy, wx: w.x, wy: w.y };
}

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

function step(dt) {
  if (flight) {
    flight.t += dt * 1000;
    const k = ease(Math.min(1, flight.t / flight.ms));
    const { from, to } = flight;
    cam.zoom = from.zoom * (to.zoom / from.zoom) ** k;
    cam.x = from.x + (to.x - from.x) * k;
    cam.y = from.y + (to.y - from.y) * k;
    if (flight.t >= flight.ms) flight = null;
  }
  if (zoomTo) {
    // About 150 ms to reach the zoom.
    cam.zoom += (zoomTo.zoom - cam.zoom) * (1 - Math.exp(-dt * 20));
    if (Math.abs(zoomTo.zoom - cam.zoom) < zoomTo.zoom * 0.002) cam.zoom = zoomTo.zoom;
    cam.x = zoomTo.wx - (zoomTo.sx - width / 2) / cam.zoom;
    cam.y = zoomTo.wy - (zoomTo.sy - height / 2) / cam.zoom;
    if (cam.zoom === zoomTo.zoom) zoomTo = null;
  }
  // The avatar out (a raid, or the garden work): the camera glides to it (zoom 0.9 at least), then follows it with a
  // soft lag. The keys move the avatar, not the camera. A move of the camera by the user (drag, wheel, a person, B)
  // stays until the avatar walks again.
  const you = steering() ? avatar() : null;
  if (you && !following) {
    fitted = false;
    roomFocus = null;
    fly({ x: you.x, y: you.y + (you.phase === "door" ? 70 : -40), zoom: Math.max(cam.zoom, 0.9) }, 700, true); // Where it stands after its first steps.
  } else if (you && loose) loose = !you.walk;
  else if (you && !flight && !press?.drag) {
    const k = 1 - Math.exp(-dt * 3);
    cam.x += (you.x - cam.x) * k;
    cam.y += (you.y - 40 - cam.y) * k;
  }
  following = Boolean(you);
  let dx = 0;
  let dy = 0;
  for (const code of held) {
    dx += PAD[code][0];
    dy += PAD[code][1];
  }
  if ((dx || dy) && !you) {
    cam.x += (dx * PAN_SPEED * dt) / cam.zoom;
    cam.y += (dy * PAN_SPEED * dt) / cam.zoom;
  }
  if (!press && (glide.x || glide.y)) {
    cam.x -= (glide.x * dt) / cam.zoom;
    cam.y -= (glide.y * dt) / cam.zoom;
    const k = Math.exp(-dt * 4);
    glide.x *= k;
    glide.y *= k;
    if (Math.hypot(glide.x, glide.y) < 8) glide.x = glide.y = 0;
  }
  clampCam();
}

// Drawing.

function draw(ctx, frame) {
  if (!layout) return;
  ({ time, calm } = frame);
  const before = `${cam.x},${cam.y},${cam.zoom}`;
  step(frame.dt);
  const now = performance.now();
  for (const [id, w] of hiring) if (w.until <= now) hiring.delete(id);
  stepPeople([...people.values()], frame.dt, calm, LIFE, new Set(hiring.keys()));
  stepPapers(frame.dt);
  hits = [];
  const list = [...people.values()];
  const papers = paperView();
  // The game: its hits go before the hits of the office, so that the office keeps the click. The avatar aims at the
  // pointer (the crosshair shows when the pointer is not on a hit of the office).
  if (pointer) aimAvatar(toWorld(pointer.x, pointer.y), aimHere ? pointer : null);
  const game = yardOn() ? (stepYard(frame.dt), yardView()) : null;
  const gameHits = [];
  const yard = game && (() => drawYard(game, gameHits));
  drawScene(ctx, { layout, people: list, cam, width, height, time, calm, dark, hits, selected: chatKey(), papers, names: namesEl.checked, hiring, yard, outside: game?.outside });
  if (game) {
    hits.unshift(...gameHits);
    drawYardScreen(game);
  }
  if (!miniEl.hidden) {
    miniCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const unread = new Set(papers.stacks.map((st) => st.room.id));
    drawMinimap(miniCtx, { layout, people: list, rect: viewRect(), w: miniCanvas.clientWidth, h: miniCanvas.clientHeight, time, dark, unread });
  }
  // No room beside the panel (a narrow page): the buttons and the minimap hide.
  const free = width - panelSpace();
  miniEl.classList.toggle("covered", free < 236);
  controls.classList.toggle("covered", free < 104);
  hudEl.classList.toggle("covered", free < 104);
  underEl.classList.toggle("covered", free < 104);
  markers(list, free);
  const sig = `${cam.x},${cam.y},${cam.zoom}`;
  // The camera moved under a still pointer, or a raid is on: the tooltip and the crosshair follow.
  if (pointer && !press && (before !== sig || inRaid() || aimHere)) hover();
  // Save the camera when it stops.
  if (sig !== camSig) camMoved = true;
  else if (camMoved && !press) {
    camMoved = false;
    if (!savedCam) keep({ camera: { x: cam.x, y: cam.y, zoom: cam.zoom } });
  }
  camSig = sig;
}

// toko.store saves 300 ms after the last change. Before the load, nothing is saved.
let loaded = false;
function keep(patch) {
  if (loaded) toko.store.set(patch).catch((error) => toko.log(error.message));
}

// The saved camera replaces the first fit, when the first agents list and the size are known.
function useSavedCam() {
  if (!savedCam || !listed || !width) return;
  flight = zoomTo = null;
  Object.assign(cam, savedCam);
  savedCam = null;
  fitted = false;
  clampCam();
}

// The minimap has no size while it is hidden.
function sizeMini() {
  miniCanvas.width = Math.round(miniCanvas.clientWidth * ratio);
  miniCanvas.height = Math.round(miniCanvas.clientHeight * ratio);
}

function resize(size) {
  ({ width, height, ratio } = size);
  sizeMini();
  if (fitted) fitAll(false);
  else clampCam();
  useSavedCam();
}

// Off-screen blocked agents: a round marker at the edge of the screen, in the direction of the agent. free: the
// width of the screen that the panel does not cover. An agent under the panel is off-screen. A marker does not cover
// the HUD of the game: on the top edge it goes to the right of the HUD, on the left edge under it.
const markerEls = new Map();
function markers(list, free) {
  const seen = new Set();
  const inset = 24;
  const r = hudEl.hidden || hudEl.classList.contains("covered") ? null : hudBox();
  for (const p of list) {
    if (p.state !== "blocked" || p.leaving) continue;
    const s = toScreen(p.spot.x, p.spot.y - 60 * SCALE);
    if (s.x >= 0 && s.x <= free && s.y >= 0 && s.y <= height) continue;
    seen.add(p.key);
    let el = markerEls.get(p.key);
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.className = "marker";
      el.textContent = "?";
      el.setAttribute("aria-label", `${p.name} waits for you. Go to this agent.`);
      el.title = `${p.name} waits for you`;
      const key = p.key;
      el.addEventListener("click", () => flyTo(people.get(key)));
      markersEl.append(el);
      markerEls.set(p.key, el);
    }
    const dx = s.x - free / 2;
    const dy = s.y - height / 2;
    const k = Math.min((free / 2 - inset) / Math.max(Math.abs(dx), 1e-6), (height / 2 - inset) / Math.max(Math.abs(dy), 1e-6));
    let x = free / 2 + dx * k;
    let y = height / 2 + dy * k;
    if (r && x - 14 < r.left + r.width + 6 && y - 14 < r.top + r.height + 6 && x + 14 > r.left - 6 && y + 14 > r.top - 6) {
      if (y <= inset + 0.5) x = r.left + r.width + 20;
      else y = r.top + r.height + 20;
    }
    el.style.transform = `translate(${x - 14}px, ${y - 14}px)`;
  }
  for (const [key, el] of markerEls) {
    if (seen.has(key)) continue;
    el.remove();
    markerEls.delete(key);
  }
}

// The HUD with the parts under it (the mode chip, the tip line, the First steps card), when they are just under it (not
// at the bottom of a narrow page).
function hudBox() {
  const a = hudEl.getBoundingClientRect();
  const under = underEl.hidden ? null : underEl.getBoundingClientRect();
  const b = under && under.top - (a.top + a.height) < 30 ? under : a;
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return { left, top, width: Math.max(a.left + a.width, b.left + b.width) - left, height: Math.max(a.top + a.height, b.top + b.height) - top };
}

// The next blocked agent, in the order of the rooms and the desks.
function goNextBlocked() {
  const list = [...people.values()].filter((p) => p.state === "blocked" && !p.leaving)
    .sort((a, b) => a.room.y - b.room.y || a.room.x - b.room.x || a.desk - b.desk);
  if (!list.length) return toko.ui.toast("No agent waits for you.");
  flyTo(list[nextBlocked++ % list.length]);
}

// Unread conversations: sheets of paper. One sheet per conversation with unread: true (toko.threads.watch), at most
// MAX_SHEETS, the newest. A sheet lies on the desk of the agent of its conversation (field agent of threads), or in
// the mail tray of the lobby when the agent is gone. A conversation read here or in another place (the Threads view)
// sends its sheet in an arc to the filing cabinet of its room. A sheet that goes for another reason (archived, too
// old) fades. A conversation of the cabinet with a new message from the agent leaves the cabinet and gets a sheet
// again.
let threadList = [];
const sheets = []; // { key: rootCardId, thread, gone, fade, fly, x, y, room }: x, y, room of its stack.
const keyOf = (t) => (t.agent ? toko.agentKey(t.agent) : null);

function syncThreads(list) {
  threadList = list;
  newDay();
  const unread = list.filter((t) => t.unread).slice(0, MAX_SHEETS);
  const keys = new Set(unread.map((t) => t.rootCardId));
  for (const s of sheets) {
    if (keys.has(s.key) || s.gone) continue;
    const t = list.find((t) => t.rootCardId === s.key);
    if (t && !t.unread) toCabinet(t);
    else dropSheet(s);
  }
  for (const t of unread) {
    const old = sheets.find((s) => s.key === t.rootCardId && !s.gone);
    if (old) {
      old.thread = t;
      continue;
    }
    const kept = cabinet.items.find((item) => item.id === t.rootCardId);
    // An answer of threads from before the read of this conversation: it is read.
    if (kept && kept.leaf === t.leafCardId && Date.parse(t.updatedAt) <= Date.parse(kept.at)) continue;
    // A new message: the conversation leaves the cabinet.
    if (kept) {
      cabinet.items = cabinet.items.filter((item) => item !== kept);
      saveCabinet();
    }
    // The panel shows this conversation: it is read now, as in the Threads view.
    if (panelShows(t)) {
      markRead(t);
      continue;
    }
    sheets.push({ key: t.rootCardId, thread: t, gone: false });
  }
}

// A sheet that goes and is not read fades where it lies.
function dropSheet(s) {
  s.gone = true;
  s.fade = s.x === undefined ? 0 : 1;
}

// The filing cabinets: one list "Read today" for all of them. The conversations read today, newest first, one entry
// per conversation (a new read puts it at the top), at most CABINET_MAX. Saved data: cabinet: { day: "YYYY-MM-DD",
// items: [{ id, leaf, title, agent, kind, color, at }] }. A new day (local time) empties it.
const cabinet = { day: today(), items: [] };

function saveCabinet() {
  if (cabinetPop) renderCabinet();
  keep({ cabinet });
}

function newDay() {
  if (cabinet.day === today()) return;
  const had = cabinet.items.length > 0;
  Object.assign(cabinet, { day: today(), items: [] });
  if (had) saveCabinet();
}

// A read conversation goes to the cabinet (chat.js markRead calls it). Its sheet flies in an arc to the cabinet of
// its room in SHEET_FLY_S; with calm it fades.
function toCabinet(t) {
  newDay();
  const p = people.get(keyOf(t));
  const name = p?.name ?? t.agentLabel ?? null;
  const item = {
    id: t.rootCardId, leaf: t.leafCardId, title: t.title, agent: name, kind: p?.kind ?? null,
    color: p?.color ?? FALLBACK[hash(name ?? "Agent") % FALLBACK.length], at: new Date().toISOString(),
  };
  cabinet.items = [item, ...cabinet.items.filter((old) => old.id !== item.id)].slice(0, CABINET_MAX);
  saveCabinet();
  const s = sheets.find((s) => s.key === t.rootCardId && !s.gone);
  if (!s) return;
  if (s.x === undefined || calm) return dropSheet(s);
  s.gone = true;
  s.fly = { t: 0, x0: s.x, y0: s.y, room: s.room };
}

const smooth = (k) => k * k * (3 - 2 * k);
const curve = (a, b, c, k) => (1 - k) ** 2 * a + 2 * (1 - k) * k * b + k * k * c;

function stepPapers(dt) {
  for (let i = sheets.length - 1; i >= 0; i--) {
    const s = sheets[i];
    if (s.fly) s.fly.t += dt / SHEET_FLY_S;
    else if (s.gone) s.fade -= dt / 0.5;
    if (s.fly ? s.fly.t >= 1 : s.gone && !(s.fade > 0)) sheets.splice(i, 1);
  }
  if (planes.fly && (planes.fly.t += dt / PLANE_S) >= 1) landPlane();
  if (planes.card && (planes.card.t += dt) > CARD_S) planes.card = null;
}

// The place of a flying sheet: up and over to the top of the cabinet, smaller at the end (into the top drawer).
function sheetFlight(s) {
  const room = layout.byId.get(s.fly.room);
  if (!room) return null;
  const { t, x0, y0 } = s.fly;
  const k = smooth(Math.min(1, t));
  const tx = room.cabinet.x + room.cabinet.w / 2;
  const ty = room.base - room.cabinet.h + 4;
  const cy = Math.min(y0, ty) - 70;
  return {
    room: room.id, x: curve(x0, (x0 + tx) / 2, tx, k), y: curve(y0, cy, ty, k), angle: Math.sin(k * Math.PI) * 0.35,
    flat: Math.min(1, 0.3 + t * 3.5), scale: t > 0.75 ? 1 - ((t - 0.75) / 0.25) * 0.6 : 1, alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
  };
}

// The papers for draw.js: the stacks of sheets (one per desk with unread conversations, and the mail tray), the
// sheets in the air, the count of the cabinet, the paper plane and the new card in the tray.
function paperView() {
  const lobby = layout.byId.get(roomId(null));
  const stacks = new Map(); // key of the agent ("" for the mail tray) -> stack
  for (const s of sheets) {
    if (s.gone) continue;
    const owner = people.get(keyOf(s.thread));
    const id = owner?.key ?? "";
    let st = stacks.get(id);
    if (!st) {
      const room = owner?.room ?? lobby;
      const at = owner ? sheetSpot(room.desks[owner.desk]) : { x: lobby.tray.x - 2, y: lobby.tray.y - 2 };
      st = { room, x: at.x, y: at.y, list: [] };
      stacks.set(id, st);
    }
    st.list.push(s.thread);
    Object.assign(s, { x: st.x, y: st.y - 4, room: st.room.id });
  }
  for (const st of stacks.values()) st.list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const loose = sheets.map((s) => {
    if (s.fly) return sheetFlight(s);
    return s.gone ? { room: s.room, x: s.x, y: s.y, alpha: s.fade, angle: 0, scale: 0.8, flat: 0.3 } : null;
  }).filter(Boolean);
  const ct = planes.card?.t ?? CARD_S;
  return {
    stacks: [...stacks.values()], owners: new Set(stacks.keys()), loose, filed: cabinet.items.length,
    trayCount: stacks.get("")?.list.length ?? 0, plane: planeView(lobby), card: Math.min(1, ct / 0.4, CARD_S - ct),
  };
}

// The tooltip of a stack: the newest conversation, as the pearl of the Aquarium, and the count when there are more.
function sheetText(st) {
  const t = st.list[0];
  const p = people.get(keyOf(t));
  const at = new Date(t.updatedAt);
  const when = at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : at.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const more = st.list.length > 1 ? `${st.list.length} unread` : null;
  return [p?.name ?? t.agentLabel ?? "Agent", [p?.kind, p?.place].filter(Boolean).join(" · "), `Last message at ${when}`, t.title, t.lastText, more, "Click to read."]
    .filter(Boolean);
}

// A stack opens the chat panel on its newest conversation and marks it read: its sheet goes to the cabinet. On an
// error the sheet stays and the status line of the panel shows the error.
function openSheet(st) {
  tip.hide();
  const t = st.list[0];
  openThread(t);
  markRead(t, true);
  glideBeside(st.x, st.y);
}

// The popovers of the scene: the list "Read today", the forms Hire and Rename. One at a time, above (or under) a
// box of the world. An anchor button on the box keeps a click there in the popover: it closes the popover. At the
// close, the focus goes back to the scene.
const popAnchor = document.getElementById("pop-anchor");
let scenePop = null;
function popOn(box, content, label, onClose) {
  scenePop?.close();
  const a = toScreen(box.x0, box.y0);
  const b = toScreen(box.x1, box.y1);
  Object.assign(popAnchor.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
  popAnchor.setAttribute("aria-label", `Close ${label}`);
  popAnchor.hidden = false;
  const pop = toko.ui.popover(popAnchor, content, {
    placement: "top",
    onClose: () => {
      if (scenePop === pop) scenePop = null;
      popAnchor.hidden = true;
      onClose?.();
      const at = document.activeElement;
      if (!at || at === document.body || at === popAnchor) canvas.focus({ preventScroll: true });
    },
  });
  pop.el.setAttribute("aria-label", label);
  scenePop = pop;
  return pop;
}
popAnchor.addEventListener("click", () => scenePop?.close());

// The list "Read today": a popover above the cabinet that you click. A row opens the conversation in the chat
// panel; it stays in the cabinet.
const cabinetList = el("div", "list cabinet-list");
let cabinetPop = null;

function cabinetText() {
  newDay();
  const n = cabinet.items.length;
  return n ? `Read today: ${n} conversation${n === 1 ? "" : "s"}. Click to see them.` : "Read papers go here.";
}

function renderCabinet() {
  const rows = cabinet.items.map((item) => {
    const row = el("button", "tk-row");
    row.type = "button";
    row.title = item.title || "Untitled";
    const dot = el("span", "dot");
    dot.style.background = item.color;
    const name = el("span", "tk-name");
    name.append(el("span", "", item.agent ?? "Agent"), el("span", "sub", item.title || "Untitled"));
    const at = new Date(item.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    row.append(dot, name, el("span", "tk-count", at));
    row.addEventListener("click", () => {
      cabinetPop?.close();
      const t = threadList.find((t) => t.rootCardId === item.id) ?? { rootCardId: item.id, leafCardId: item.leaf, agentLabel: null };
      openThread(t, item.agent, item.kind);
    });
    return row;
  });
  cabinetList.replaceChildren(el("h3", "", "Read today"), ...(rows.length ? rows : [el("p", "hint", "No conversation read today.")]));
}

function openCabinet(h) {
  tip.hide();
  newDay();
  renderCabinet();
  cabinetPop = popOn(h, cabinetList, "Read today", () => (cabinetPop = null));
}

// Hire. A door or a free desk of a project room: an agent for this project, in the folder of the agents of the
// room, next to one of them (near). The glass door or a free desk of the lobby: an agent on this machine, in any
// folder. After the start, the door stays ajar with "Hiring <name>..." until the agent comes, at most HIRE_MS.
const hireHit = (h) => h.type === "door" || h.type === "free-desk";
const labelOf = (host) => layout.buildings.find((b) => b.host === host)?.label ?? host;
const hireTitle = (r) => (r.lobby ? `Hire on ${r.host === "local" ? "this computer" : labelOf(r.host)}` : `Hire for ${r.project}`);

async function openHire(h) {
  tip.hide();
  const r = h.room;
  let host;
  try {
    host = (await hosts()).find((item) => item.hostId === r.host);
  } catch (error) {
    const a = toScreen(h.x0, h.y0);
    return showError(`Can't read the hosts: ${error.message}`, { left: a.x, width: (h.x1 - h.x0) * cam.zoom, bottom: a.y });
  }
  const mates = [...people.values()].filter((p) => p.hostId === r.host && !p.until);
  const folks = mates.filter((p) => p.room === r && !p.leaving);
  const kinds = host?.kinds ?? [];
  // The kind: the most frequent kind of the room, else claude, else the first kind of the host.
  const count = new Map();
  for (const p of folks) if (kinds.includes(p.kind)) count.set(p.kind, (count.get(p.kind) ?? 0) + 1);
  const kind = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (kinds.includes("claude") ? "claude" : kinds[0]);
  const folder = r.lobby ? "" : folks.find((p) => p.cwd)?.cwd ?? "";
  const recent = [...(host?.recentFolders ?? []), ...mates.map((p) => p.cwd).filter(Boolean)];
  const near = r.lobby || !folks[0] ? null : target(folks[0].key).paneId;
  const title = hireTitle(r);
  let pop = null;
  const { node, first } = hireForm({
    title, color: r.accent, kinds, kind, folder, folders: folder ? [] : [...new Set(recent)].slice(0, 5),
    name: freeName(r.lobby ? "agent" : r.project, new Set(mates.map((p) => p.name))),
    off: host?.live ? "" : `${labelOf(r.host)} is not reachable.`,
    cancel: () => pop.close(),
    submit: async (form) => {
      const wait = { name: form.name, hostId: r.host, until: performance.now() + HIRE_MS };
      hiring.set(r.id, wait);
      try {
        await toko.do("agent.start", { hostId: r.host, ...form, ...(near && { near }) });
      } catch (error) {
        if (hiring.get(r.id) === wait) hiring.delete(r.id);
        throw error;
      }
      pop.close();
    },
  });
  pop = popOn(h, node, title);
  first.select();
}

// Rename: a popover above the person. The new name comes with the next agents list; the person keeps its look.
const canRename = (p) => toko.can("agent.rename") && hostOf(p.hostId)?.canRename === true && !p.until;

function openRename(p) {
  tip.hide();
  const m = middleOf(p);
  const box = hits.find((h) => h.type === "person" && h.p === p) ?? { x0: m.x - 20, y0: m.y - 40, x1: m.x + 20, y1: m.y + 40 };
  let pop = null;
  const { node, first } = renameForm({
    name: p.name, color: p.color,
    cancel: () => pop.close(),
    submit: async (name) => {
      if (name !== p.name) await toko.do("agent.rename", { ...target(p.key), name });
      pop.close();
    },
  });
  pop = popOn(box, node, `Rename ${p.name}`);
  first.select();
}

// New cards on the open board (card.created): a paper plane flies in through a lobby window and lands in the mail
// tray in PLANE_S, on a soft curve. The card then shows in the tray for CARD_S and fades. One plane at a time; at
// most PLANES_WAIT cards wait for their plane. With calm, the card shows in the tray at once.
const planes = { wait: 0, fly: null, card: null };

function newCard() {
  if (planes.fly) planes.wait = Math.min(PLANES_WAIT, planes.wait + 1);
  else launchPlane();
}
function launchPlane() {
  if (calm) landPlane();
  else planes.fly = { t: 0 };
}
function landPlane() {
  planes.fly = null;
  planes.card = { t: 0 };
  if (planes.wait) {
    planes.wait--;
    launchPlane();
  }
}

// The plane starts small in the lobby window nearest to the tray (it comes from outside), rises a little, then
// glides down to the tray with a small wave.
function planeView(lobby) {
  if (!planes.fly) return null;
  const tray = lobby.tray;
  const win = lobby.decor.filter((d) => d.type === "window").sort((a, b) => Math.abs(a.x - tray.x) - Math.abs(b.x - tray.x))[0];
  const x0 = win ? win.x : tray.x - 200;
  const y0 = win ? win.y + win.h * 0.45 : tray.y - 160;
  const x1 = tray.x;
  const y1 = tray.y - 8;
  const cx = x0 + (x1 - x0) * 0.35;
  const cy = Math.min(y0, y1) - 50;
  const t = planes.fly.t;
  const k = smooth(t);
  const dx = 2 * (1 - k) * (cx - x0) + 2 * k * (x1 - cx);
  const dy = 2 * (1 - k) * (cy - y0) + 2 * k * (y1 - cy);
  return {
    x: curve(x0, cx, x1, k), y: curve(y0, cy, y1, k) + Math.sin(k * Math.PI * 3) * 5 * (1 - k),
    angle: Math.atan2(dy, dx), flip: dx < 0, scale: 0.4 + 0.6 * Math.min(1, t / 0.35), alpha: Math.min(1, t / 0.1),
  };
}

// Pointer and keys.

const tip = toko.ui.tooltip();

// The last hit drawn under the point wins. Without agent.start, the doors and the free desks are no hits.
function hitAt(sx, sy) {
  const w = toWorld(sx, sy);
  const hire = canHire();
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (!hire && hireHit(h)) continue;
    if (w.x >= h.x0 && w.x <= h.x1 && w.y >= h.y0 && w.y <= h.y1) return h;
  }
  return null;
}

// A thing that takes a click: a person (not on its way out), a stack of sheets, a filing cabinet, a door, a free desk,
// a thing of the game that has an action (not a plant that grows).
const clickable = (h) => Boolean(h) && (h.type === "person" ? !h.p.leaving : h.type === "yard" ? h.act : h.type !== "sign");

function tipText(h) {
  if (h.type === "yard") return yardTip(h);
  if (h.type === "sheets") return sheetText(h.stack);
  if (h.type === "cabinet") return cabinetText();
  if (hireHit(h)) return hireTitle(h.room);
  if (h.type === "sign") {
    const parts = [`${h.count} ${h.count === 1 ? "agent" : "agents"}`];
    if (h.working) parts.push(`${h.working} working`);
    if (h.blocked) parts.push(`${h.blocked} waiting for you`);
    return [h.room.label, parts.join(", ")];
  }
  const p = h.p;
  if (p.leaving) return [p.name, "Going home..."];
  // h.role: a person out on the lawn of the game (a soldier or a gardener).
  return [p.name, `${p.kind || "agent"} · ${p.project ?? "Lobby"}`, [p.place, p.host].filter(Boolean).join(" · "), [STATES[p.state], h.role].filter(Boolean).join(", ")]
    .filter(Boolean);
}

// In a raid, the pointer on the yard (not on a hit of the office) aims: no tooltip, a crosshair.
const aimsAt = (h) => aiming() && (!h || h.type === "yard");
function hover() {
  const h = hitAt(pointer.x, pointer.y);
  aimHere = aimsAt(h);
  canvas.classList.toggle("aim", aimHere);
  canvas.classList.toggle("point", !aimHere && clickable(h));
  if (!h || aimHere) return tip.hide();
  const s = toScreen((h.x0 + h.x1) / 2, h.y0);
  tip.show(tipText(h), s.x, s.y);
}

let press = null; // A pressed left button on the scene: { x, y, drag, vx, vy, t }.
let dragged = false; // The last press was a drag: its click does nothing.
// In a raid, a press on the yard fires (fire: true) until the release, also while it moves: no drag of the camera. The
// middle button throws a bubble bomb. A press on a hit of the office keeps its action.
canvas.addEventListener("pointerdown", (event) => {
  const fire = aimsAt(hitAt(event.clientX, event.clientY));
  if (fire) aimAvatar(toWorld(event.clientX, event.clientY), { x: event.clientX, y: event.clientY });
  if (event.button === 1 && fire) {
    event.preventDefault();
    throwBomb();
    return;
  }
  if (event.button !== 0) return;
  press = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, t: event.timeStamp, drag: false, vx: 0, vy: 0, fire };
  canvas.setPointerCapture(event.pointerId);
  glide.x = glide.y = 0;
  if (fire) pullTrigger(true);
});

canvas.addEventListener("pointermove", (event) => {
  pointer = { x: event.clientX, y: event.clientY };
  if (press?.fire) return;
  if (press) {
    // A move of more than 5 px starts the drag, so a click still clicks.
    if (!press.drag && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) {
      press.drag = true;
      takeCamera();
      zoomTo = null;
      tip.hide();
      canvas.classList.add("grabbing");
    }
    if (press.drag) {
      const dx = event.clientX - press.lastX;
      const dy = event.clientY - press.lastY;
      const dt = Math.max(1, event.timeStamp - press.t) / 1000;
      cam.x -= dx / cam.zoom;
      cam.y -= dy / cam.zoom;
      clampCam();
      press.vx = press.vx * 0.5 + (dx / dt) * 0.5;
      press.vy = press.vy * 0.5 + (dy / dt) * 0.5;
      Object.assign(press, { lastX: event.clientX, lastY: event.clientY, t: event.timeStamp });
      return;
    }
  }
  hover();
});

function release(event) {
  // Release with speed: a short glide (not with calm, and not after a pause).
  if (press?.drag && !calm && event.timeStamp - press.t < 80) {
    glide.x = press.vx;
    glide.y = press.vy;
  }
  if (press?.fire) pullTrigger(false);
  dragged = Boolean(press?.drag || press?.fire);
  press = null;
  canvas.classList.remove("grabbing");
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", () => {
  pointer = null;
  aimAvatar(null, null);
  tip.hide();
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
  zoomBy(Math.exp(-delta * 0.0015), event.clientX, event.clientY);
  tip.hide();
}, { passive: false });

// Click a person (or its "?" bubble): open the chat panel on its agent. Click a stack of sheets: read its newest
// conversation. Click a filing cabinet: the list "Read today". Click a door or a free desk: the form Hire. Click
// elsewhere: close the panel. The second click of a double-click, the click at the end of a drag and a click on a
// person on its way out do nothing.
canvas.addEventListener("click", (event) => {
  if (event.detail > 1 || dragged) return;
  const h = hitAt(event.clientX, event.clientY);
  if (h?.type === "person") return h.p.leaving || openOn(h.p, h.at);
  if (h?.type === "sheets") return openSheet(h.stack);
  if (h?.type === "cabinet") return openCabinet(h);
  if (h && hireHit(h)) return openHire(h);
  if (h?.type === "yard") return tip.hide(), yardClick(h);
  // The avatar is out for the garden work: a click on the lawn walks it there.
  if (!h && yardOn() && walkHere(toWorld(event.clientX, event.clientY))) return;
  closeChat();
});

// at: the place of the person when it is out on the lawn of the game.
function openOn(p, at = null) {
  tip.hide();
  openChat(p.key);
  const m = at ?? middleOf(p);
  glideBeside(m.x, m.y);
}

// When the panel covers the world point x, y, the camera glides so that the point shows in the middle of the free
// part of the screen.
function glideBeside(x, y) {
  const free = width - panelSpace();
  const s = toScreen(x, y);
  if (s.x < free - 40 * SCALE * cam.zoom) return;
  takeCamera();
  zoomTo = null;
  glide.x = glide.y = 0;
  fly({ x: cam.x + (s.x - free / 2) / cam.zoom, y: cam.y, zoom: cam.zoom }, GLIDE_MS);
}

// Right-click a person: a menu with "Open chat", "Rename" (when its host can rename) and "Send home". In a raid,
// right-click a zombie or the lawn: an order to the soldiers (raid.js). Elsewhere: the menu of the page. The menu
// reads the hosts again when the cache is old, for the next time.
canvas.addEventListener("contextmenu", (event) => {
  const h = hitAt(event.clientX, event.clientY);
  if (inRaid() && h?.type !== "person" && order(h?.what === "zombie" ? h.z : null, toWorld(event.clientX, event.clientY))) {
    event.preventDefault();
    tip.hide();
    return;
  }
  if (h?.type !== "person" || h.p.leaving) return;
  event.preventDefault();
  tip.hide();
  const p = h.p;
  const stop = toko.can("agent.close");
  if (toko.can("agent.rename")) hosts().catch((error) => toko.log(error.message));
  toko.ui.menu(event.clientX, event.clientY, [
    { label: "Open chat", icon: "message-square", onSelect: () => openOn(p) },
    ...(canRename(p) ? [{ label: "Rename", title: `Rename ${p.name} (F2)`, onSelect: () => openRename(p) }] : []),
    {
      label: "Send home", icon: "power", danger: true, disabled: !stop,
      title: stop ? `${p.name} goes home: Toko closes its pane.` : "This Toko cannot stop an agent.",
      onSelect: () => sendHome(p),
    },
  ]);
});

// Send home: the person waves and walks to the door while Toko closes the pane of the agent (action agent.close).
// people.js ends the walk: out by the door, or back to the spot with the error (LIFE.fail).
async function sendHome(p) {
  if (p.leaving) return;
  if (chatKey() === p.key) closeChat();
  tip.hide();
  const home = goHome(p);
  try {
    await toko.do("agent.close", target(p.key));
    home.done ??= true;
  } catch (error) {
    home.done ??= error;
  }
}

// Double-click a room: fit this room. Again: fit all the buildings.
canvas.addEventListener("dblclick", (event) => {
  // Two quick clicks in the game (two shots in a raid, two walks on the lawn) do not fit.
  const w = toWorld(event.clientX, event.clientY);
  if (aiming() || hitAt(event.clientX, event.clientY)?.type === "yard" || (yardOn() && strolling() && w.y > 0)) return;
  const r = roomAt(layout, w.x, w.y);
  if (!r || r.id === roomFocus) fitAll(true);
  else fitRoom(r);
});

// The minimap: click or drag moves the camera there.
let miniPress = false;
function miniMove(event) {
  const { s, ox, oy } = miniFit(layout, miniCanvas.clientWidth, miniCanvas.clientHeight);
  takeCamera();
  zoomTo = null;
  glide.x = glide.y = 0;
  cam.x = (event.offsetX - ox) / s;
  cam.y = (event.offsetY - oy) / s;
  clampCam();
}
miniCanvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  miniPress = true;
  miniCanvas.setPointerCapture(event.pointerId);
  miniMove(event);
});
miniCanvas.addEventListener("pointermove", (event) => miniPress && miniMove(event));
miniCanvas.addEventListener("pointerup", () => (miniPress = false));
miniCanvas.addEventListener("pointercancel", () => (miniPress = false));

// The arrows and W A S D pan while they are down (when the avatar is out, they move it). W A S D by their place on the
// keyboard (event.code): Z Q S D on an AZERTY keyboard. Not in a text field, not with Ctrl, Alt, Meta or Shift. This
// listener comes before the letter keys: a letter at the place of a movement key does no other action.
const steering = () => yardOn() && (aiming() || strolling());
document.addEventListener("keydown", (event) => {
  noteLayout(event);
  if (!PAD[event.code] || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (event.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
  event.preventDefault();
  held.add(event.code);
  if (steering()) return;
  takeCamera();
  zoomTo = null;
  glide.x = glide.y = 0;
});
document.addEventListener("keyup", (event) => held.delete(event.code));

// The keyboard layout, for the names of the movement keys in the help of a raid (WASD or ZQSD). The first key at the
// place of W, A, Q or Z tells it; before it, AZERTY for a French browser. Saved (layout).
let azerty = (globalThis.navigator?.language ?? "").toLowerCase().startsWith("fr");
let layoutSeen = false; // A key told the layout in this session.
let savedLayout = false; // The store has the layout.
function noteLayout({ code, key }) {
  if (layoutSeen || !["KeyW", "KeyA", "KeyQ", "KeyZ"].includes(code) || typeof key !== "string" || key.length !== 1) return;
  layoutSeen = true;
  const k = key.toLowerCase();
  const next = (code === "KeyW" && k === "z") || (code === "KeyA" && k === "q") || (code === "KeyQ" && k === "a") || (code === "KeyZ" && k === "w");
  if (next !== azerty || !savedLayout) keep({ layout: next ? "azerty" : "qwerty" });
  savedLayout = loaded;
  azerty = next;
}
const moves = () => (azerty ? "ZQSD" : "WASD");
window.addEventListener("blur", () => held.clear());
toko.ui.key("=", () => zoomBy(1.25));
toko.ui.key("-", () => zoomBy(1 / 1.25));
// toko.ui.key cannot take "+" (it splits the keys on "+"): the same rule, by hand.
document.addEventListener("keydown", (event) => {
  if (event.key !== "+" || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
  event.preventDefault();
  zoomBy(1.25);
});
toko.ui.key("0", () => fitAll(true));
toko.ui.key("m", () => {
  miniEl.hidden = !miniEl.hidden;
  sizeMini();
  keep({ minimap: !miniEl.hidden });
});
toko.ui.key("b", goNextBlocked);
// F2: rename the agent of the panel, also from the message box (F2 types nothing).
document.addEventListener("keydown", async (event) => {
  if (event.key !== "F2" || event.defaultPrevented || event.target.closest?.(".tk-pop")) return;
  const p = people.get(chatKey());
  if (!p || p.leaving || !toko.can("agent.rename")) return;
  event.preventDefault();
  await hosts().catch((error) => toko.log(error.message));
  if (canRename(p) && people.get(chatKey()) === p) openRename(p);
});
namesEl.addEventListener("change", () => keep({ names: namesEl.checked }));
toko.ui.key("n", () => {
  namesEl.checked = !namesEl.checked;
  keep({ names: namesEl.checked });
});
document.getElementById("fit").addEventListener("click", () => fitAll(true));
// The Yard: the check box or Y turns the game on or off. The bounds of the layout change with it.
function setYard(on) {
  yardEl.checked = on;
  setYardOn(on);
  relayout();
}
yardEl.addEventListener("change", () => setYard(yardEl.checked));
toko.ui.key("y", () => setYard(!yardEl.checked));

// Full screen: the button or F. Esc or F stops it.
function toggleFullScreen() {
  const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  request.catch((error) => showError(`Full screen does not work here: ${error.message}`, fullButton));
}
function showFullButton() {
  const on = Boolean(document.fullscreenElement);
  fullButton.replaceChildren(toko.ui.icon(on ? "minimize" : "maximize"));
  fullButton.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");
  fullButton.title = on ? "Exit full screen (F or Esc)" : "Full screen (F)";
}
fullButton.addEventListener("click", toggleFullScreen);
document.addEventListener("fullscreenchange", showFullButton);
// In a raid, F makes the soldiers follow the avatar (or hold): no full screen.
toko.ui.key("f", (event) => event.repeat || (inRaid() ? followMe() : toggleFullScreen()));

// Theme: day in light mode, evening in dark mode.
function setTheme({ mode }) {
  dark = mode !== "light";
  document.documentElement.dataset.mode = dark ? "dark" : "light";
}

initChat(people, STATES, toCabinet);
initYard({ people, keep, popOn, toScreen, layout: () => layout, calm: () => calm, held, moves });
relayout(true);
showFullButton();
if (toko.theme) setTheme(toko.theme);
toko.on("theme", setTheme);
toko.canvas(canvas, { fps: 30, draw, resize });
toko.agents.watch((agents, change) => {
  if (change.type === "list") return update([...agents.values()]);
  const p = people.get(change.id);
  if (p) setState(p, change.state);
});
// toko.agents.watch gives no agent.state for an agent that is not in the list: it is a visitor.
toko.on("agent.state", ({ id, name, state }) => toko.agents.get(id) || visit(id, name, state));
toko.on("agent.done", ({ id, name }) => {
  if (people.has(id)) stretch(people.get(id));
  agentDone(id, name);
});
toko.on("card.created", newCard);
// The hosts for the hire form and Rename: read once at the start.
Promise.resolve(toko.ready).then(() => (canHire() || toko.can("agent.rename")) && hosts().catch((error) => toko.log(error.message)));

// The saved data: { camera: { x, y, zoom }, panelWidth, minimap, names, cabinet: { day, items }, yard (yard.js), layout }. A
// saved camera replaces the first fit. The cabinet of another day is empty. Then the sheets of the unread
// conversations show. An older Toko saves nothing: the defaults.
toko.store.load({ camera: null, panelWidth: null, minimap: true, names: true, cabinet: null, yard: null, layout: null }).then((data) => {
  loaded = true;
  savedLayout = data.layout === "azerty" || data.layout === "qwerty";
  if (savedLayout && !layoutSeen) azerty = data.layout === "azerty";
  const c = data.camera;
  if ([c?.x, c?.y, c?.zoom].every(Number.isFinite) && c.zoom > 0) {
    savedCam = { x: c.x, y: c.y, zoom: c.zoom };
    useSavedCam();
  }
  if (typeof data.panelWidth === "number") setPanelWidth(data.panelWidth);
  miniEl.hidden = data.minimap === false;
  namesEl.checked = data.names !== false;
  sizeMini();
  const items = data.cabinet?.day === today() && Array.isArray(data.cabinet.items) ? data.cabinet.items : [];
  cabinet.items = items.filter((item) => typeof item?.id === "string").slice(0, CABINET_MAX);
  data.cabinet = cabinet; // The next save keeps the cabinet of today, not an older one.
  yardEl.checked = loadYard(data.yard);
  relayout(true);
  toko.threads.watch(syncThreads);
});
