// Office: the raids of The Yard (lot G2), and the gardeners. Sometimes zombies come to the lawn: the human chooses to
// defend the yard or not. The human leads the defense with its avatar "You" (lot G4, avatar.js): it moves, fires and
// throws bubble bombs, and gives orders to the soldiers (a rally point, focus fire, follow me). The resting agents
// (idle or done) put on a helmet, walk out and shoot. A raid never changes the agents: a soldier whose agent works
// again goes back to its desk, and a blocked agent pauses the raid. The end banner gives a score and a grade. Out of a
// raid, an idle agent waters a plant that stays thirsty for 5 minutes (lot G5: the human has the first chance, with its
// avatar and garden.js). yard.js gives the state and the effects (initRaid), raid-draw.js draws
// the people on the lawn, the avatar and the zombies.

import { avatar, avatarOut, comboNow, comboUp, dropAvatar, gear, homeAvatar, initAvatar, lure, RELOAD_S, startAvatar, stepAvatar, throwBomb } from "./avatar.js";
import { chatKey, el, panelSpace } from "./chat.js";
import { comeBack, goOut, openDoor, SPEED } from "./people.js";
import { roomId, SCALE as S, YARD_DEPTH } from "./world.js";
import { BED, YARD } from "./yard-draw.js";
import { stageOf, thirsty, water } from "./yard.js";

export const SOLDIERS = 6; // The most soldiers in a raid.
export const RANGE = 300; // wu: a soldier shoots by itself at a zombie this near.
export const COOL = 1.6; // s between two shots of a soldier.
// Speeds in wu/s (lot G3: faster than the first design, so that the first zombie comes in range in 6 to 8 s). pts: the
// points of the score (a zombie down by the avatar, times the combo; by a soldier, half).
export const KINDS = {
  shambler: { name: "Shambler", speed: 35, hp: 1, coins: 3, xp: 1, pts: 10 },
  runner: { name: "Runner", speed: 80, hp: 1, coins: 3, xp: 1, pts: 10 },
  brute: { name: "Brute", speed: 25, hp: 5, coins: 12, xp: 4, pts: 40 },
};
export const GRADES = "CBAS"; // From the lowest grade to the best.
const WAVES = 3;
const WAVE_S = 25; // A new wave every 25 s: 3 waves in about 75 s.
const SPREAD_S = 12; // The zombies of a wave come in this time.
const MUNCH_S = 4;
const KNOCK_S = 2.5;
const MAX_S = 110; // After this, the last zombies go away.
const OFFER_S = 30; // An offer with no answer goes away.
const GAP_MIN = [25, 40]; // Minutes from a raid (or a "Not now") to the next offer.
const GARDENERS = 2;
const IDLE_MS = 120000; // An agent idle for this long can water the garden,
const THIRST_MS = 5 * 60000; // a plant thirsty for this long (the human has the first chance).
const DOWN_S = 1.1; // A zombie that is down: it falls (0.4 s), then puffs into dust and petals.
const SHOT_S = 0.14;
const SPAWN_DX = 60; // The zombies come from behind the trees at the side of a building,
const REACH = 850; // but at most this far from the middle of its yard (a wide building): there, they fade in.

let G = null; // From yard.js: { env, state, clock, fx, fly, changed, medal, banner, xp, earn }.
// The raid: { t, queue, downs, mine, came, pts, coins, bitten, planted, paused, hosts, follow, rally, focus, help }.
let R = null;
let offer = null; // The offer that shows: { t0 }.
let nextOffer = 0; // Date.now() of the next offer.
let lastCheck = -Infinity; // The last search for a gardener (yard clock).
const outs = new Map(); // Person key -> the person on the lawn (a soldier or a gardener).
const foes = []; // The zombies, of the offer or of the raid.
const shots = []; // The tracers: { x0, y0, x1, y1, t0 }.
const thirst = new Map(); // A thirsty bed -> Date.now() when it became thirsty.

const gap = () => (GAP_MIN[0] + Math.random() * (GAP_MIN[1] - GAP_MIN[0])) * 60000;
const resting = (p) => (p.state === "idle" || p.state === "done") && !p.leaving && p.until === undefined;

// Rules, pure functions for the tests too.

// Fewer zombies when the avatar defends alone (no soldier at the start of the raid).
export const waveSize = (wave, lv, alone = false) => (alone ? 2 + wave + lv : 4 + 2 * wave + lv);
// A brute is every 5th zombie from level 3, a runner every 3rd, the others are shamblers.
export const kindOf = (k, lv) => (lv >= 3 && k % 5 === 4 ? "brute" : k % 3 === 1 ? "runner" : "shambler");
// A munched plant goes back to the start of the stage before. A seed (stage 0) loses nothing: a plant never dies.
export function munch(bed) {
  const s = stageOf(bed.g);
  if (!bed.p || s === 0) return false;
  bed.g = (s - 1) / 4;
  return true;
}
// The agents that can defend the yard: idle or done, this computer first, at most SOLDIERS.
export const teamOf = (people) => [...people.values()].filter(resting)
  .sort((a, b) => (a.hostId === "local" ? 0 : 1) - (b.hostId === "local" ? 0 : 1) || a.key.localeCompare(b.key)).slice(0, SOLDIERS);
// "" when a raid can start, else the reason. The human first: no raid while an agent waits for you. The avatar can
// defend alone: no idle or done agent is needed.
export function raidBlock(people, calm) {
  if (calm) return "Reduce motion is on: no raids.";
  const blocked = [...people.values()].find((p) => p.state === "blocked" && !p.leaving);
  if (blocked) return `${blocked.name} needs you.`;
  return R ? "A raid is on." : "";
}
// The score of a raid: the points of the zombies down, 25 per plant saved, and the accuracy (from 5 shots).
export const scoreOf = ({ pts, saved, shots, hits }) => Math.round(pts + 25 * saved + (shots >= 5 ? (100 * hits) / shots : 0));
// The grade: half for the zombies down, 30 % for the plants saved, 20 % for the accuracy. S needs all the zombies, all
// the plants and 75 % accuracy (or a little less of one and more of another).
export function gradeOf({ down, came, saved, planted, shots, hits }) {
  const k = 0.5 * (came ? down / came : 1) + 0.3 * (planted ? saved / planted : 1) + 0.2 * (shots ? hits / shots : 0);
  return k >= 0.95 ? "S" : k >= 0.8 ? "A" : k >= 0.6 ? "B" : "C";
}
const rank = (grade) => (grade ? GRADES.indexOf(grade) : -1); // "" (no grade yet) is below C.
export const better = (grade, than) => rank(grade) > rank(than);

// The game with yard.js.

const pill = {};
export function initRaid(game) {
  G = game;
  nextOffer = Date.now() + gap();
  pill.el = document.getElementById("raid-pill");
  for (const id of ["raid-help", "hud-bomb", "bomb-ring", "hud-combo", "yard-hud"]) pill[id] = document.getElementById(id);
  pill["hud-bomb"].addEventListener("click", () => throwBomb()); // At the last point of the cursor.
  initAvatar({ game, foes, shots, hurt, fired: () => hideHelp(), paused: () => Boolean(R?.paused), live: () => Boolean(R) });
  // P pauses or resumes the raid. Esc pauses it, when the chat panel and the popovers do not take Esc (capture: before
  // the Esc of the chat panel).
  toko.ui.key("p", () => R && (R.paused ? resume() : pause("you")));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !R || R.paused || chatKey() || document.querySelector(".tk-pop")) return;
    if (event.target.closest?.("input, textarea, select")) return;
    pause("you");
  }, true);
}

// For the tests and the mock mode: the state of the raids, and the people of main.js.
export const raidState = () => ({ raid: R, offer, nextOffer, outs, foes, shots, people: G?.env.people, you: avatar() });
// A raid is on (also in a pause). aiming: the avatar is out and the raid goes on: the keys and the mouse play.
export const inRaid = () => Boolean(R);
export const aiming = () => Boolean(R && !R.paused && avatarOut());

// Every 3rd opened crate brings the next offer now.
export function crateOpened() {
  if (G.state().st.crates % 3 === 0) nextOffer = Math.min(nextOffer, Date.now());
}

// Mock mode: the offer comes now (when a raid can start). Gives the reason when it cannot.
export function askRaid() {
  nextOffer = 0;
  return raidBlock(G.env.people, G.env.calm());
}

// The HUD button: the raid starts now.
export function callRaid() {
  if (raidBlock(G.env.people, G.env.calm())) return;
  offer = null;
  startRaid();
}

// The game turns off (off), or calm turns on: all the people come in at once, the zombies go, nothing is left. With
// calm, an avatar that was out for the garden work stays out (lot G5).
export function stopRaid(off = true) {
  for (const o of outs.values()) comeBack(o.p);
  outs.clear();
  foes.length = 0;
  shots.length = 0;
  if (off || !avatar()?.garden) dropAvatar();
  else homeAvatar();
  R = null;
  offer = null;
  showPill();
  showGear();
}

// The buildings of the layout by host, with the places of their yard.
const buildingOf = (host) => G.env.layout().buildings.find((b) => b.host === host) ?? G.env.layout().buildings[0];

// A person goes out: it walks out by the door of its room (people.js), comes out by the glass doors of the lobby, then
// walks to its post (a soldier) or to a thirsty plant (a gardener).
function sendOut(p, role, to) {
  const b = buildingOf(p.hostId);
  const door = YARD.of(b).door;
  goOut(p);
  const o = outs.get(p.key) ?? { p, key: p.key, phase: "inside", wait: p.room?.lobby ? 0 : 0.6, x: door.x, y: door.y, dir: 1, stride: 0, alpha: 0, cool: 0, kick: 0 };
  Object.assign(o, { role, host: b.host, lobby: roomId(null, b.host), ...to });
  outs.set(p.key, o);
  return o;
}

// The soldiers of a building take its posts in order.
function postsOf(host) {
  const posts = YARD.of(buildingOf(host)).posts;
  [...outs.values()].filter((o) => o.role === "soldier" && o.host === host && !["back", "enter", "fade"].includes(o.phase))
    .forEach((o, k) => Object.assign(o, { tx: posts[k % posts.length].x, ty: posts[k % posts.length].y, face: posts[k % posts.length].dir }));
}

// The avatar comes out first, then the soldiers. With no soldier, the waves are smaller. The first raid shows the help.
function startRaid() {
  const y = G.state();
  const team = teamOf(G.env.people);
  startAvatar();
  for (const p of team) {
    // A gardener on the lawn takes a helmet and goes to a post.
    const o = outs.get(p.key);
    if (o && o.phase !== "fade") Object.assign(o, { role: "soldier", bed: null }, ["water", "back", "enter"].includes(o.phase) && { phase: "go", alpha: 1 });
    else sendOut(p, "soldier", {});
  }
  const hosts = new Set(team.map((p) => buildingOf(p.hostId).host));
  for (const bed of y.beds) if (bed.p) hosts.add(bed.b);
  for (const host of hosts) postsOf(host);
  const queue = [];
  for (let w = 1; w <= WAVES; w++) {
    const n = waveSize(w, y.lv, !team.length);
    for (let k = 0; k < n; k++) queue.push({ at: 2 + (w - 1) * WAVE_S + (k / n) * SPREAD_S, kind: kindOf(k, y.lv) });
  }
  R = {
    t: 0, queue, downs: 0, mine: 0, came: 0, pts: 0, coins: 0, bitten: new Set(), planted: y.beds.filter((bed) => bed.p).length, paused: null,
    hosts: [...hosts].filter((host) => G.env.layout().buildings.some((b) => b.host === host)), follow: false, rally: null, focus: null, help: 0,
  };
  if (!R.hosts.length) R.hosts.push(G.env.layout().buildings[0].host);
  for (const z of foes) {
    if (z.phase !== "lurk") continue;
    z.phase = "walk";
    R.came++;
  }
  if (!y.tut) {
    y.tut = 1;
    R.help = 8;
    showHelp();
    G.changed();
  }
  offer = null;
  showPill();
}

// A zombie at the side of a building: of the raid (walk), or one that waits at the edge of the yard during an offer.
function spawn(kind, host, phase = "walk", side = Math.random() < 0.5 ? -1 : 1) {
  const b = buildingOf(host);
  const cx = (b.x0 + b.x1) / 2;
  const x = side < 0 ? Math.max(b.x0 - SPAWN_DX, cx - REACH) : Math.min(b.x1 + SPAWN_DX, cx + REACH);
  const k = KINDS[kind];
  if (R && phase === "walk") R.came++;
  foes.push({
    kind, hp: k.hp, max: k.hp, speed: k.speed, x: phase === "lurk" ? x + side * -110 : x, y: phase === "lurk" ? 230 : 40 + Math.random() * (YARD_DEPTH - 90),
    side, home: x, dir: -side, stride: Math.random() * 40, phase, t: 0, flash: -Infinity, down: null, seed: Math.random() * 6, born: G.clock(), stun: 0,
  });
}

// The next goal of a zombie: the nearest bed with a plant (it stands at the side of the bed), else the glass doors of
// the nearest building. cx: the middle of the goal, that the zombie faces.
function aimZombie(z) {
  const y = G.state();
  const goals = [];
  const doors = [];
  for (const b of G.env.layout().buildings) {
    const geo = YARD.of(b);
    for (const place of geo.beds) {
      const bed = y.beds.find((item) => item.b === b.host && item.i === place.i);
      const cx = place.x + BED.w / 2;
      if (bed?.p) goals.push({ x: z.x < cx ? place.x - 8 : place.x + BED.w + 8, y: place.y + BED.h + 2, cx, bed });
    }
    doors.push({ x: geo.door.x + (z.x < geo.door.x ? -40 : 40), y: geo.door.y + 6, cx: geo.door.x, bed: null });
  }
  const far = (g) => Math.hypot(g.x - z.x, g.y - z.y);
  z.goal = (goals.length ? goals : doors).sort((a, b) => far(a) - far(b))[0];
}

// Walks o toward x, y at speed. True at the end.
function walk(o, x, y, speed, dt) {
  const dx = x - o.x;
  const dy = y - o.y;
  const d = Math.hypot(dx, dy);
  const move = speed * dt;
  if (Math.abs(dx) > 0.5) o.dir = Math.sign(dx);
  o.stride += Math.min(move, d);
  if (d <= move) {
    o.x = x;
    o.y = y;
    return true;
  }
  o.x += (dx / d) * move;
  o.y += (dy / d) * move;
  return false;
}

// A soldier shoots a zombie: a tracer and a flash; the zombie loses one hit. Soldier training makes it fire faster.
function shoot(o, z) {
  o.dir = Math.sign(z.x - o.x) || o.dir;
  o.cool = COOL / gear(G.state().ar).train;
  o.kick = 1;
  shots.push({ x0: o.x + o.dir * 31 * S, y0: o.y - 95, x1: z.x, y1: z.y - (z.kind === "brute" ? 70 : 60) * S * 0.9, t0: G.clock() });
  hurt(z);
}

// A zombie loses n hits (by: "you" for the avatar, null for a soldier); it flashes white.
function hurt(z, by = null, n = 1) {
  if (z.down !== null || z.hp <= 0) return;
  z.hp -= n;
  z.flash = G.clock();
  if (z.hp <= 0) zombieDown(z, by);
}

// A zombie is down: it falls over and puffs into dust and petals; its coins float up and fly to the HUD. Down by the
// avatar: the combo multiplies its coins and its points.
function zombieDown(z, by) {
  const y = G.state();
  const k = by ? comboUp() : 1;
  const coins = KINDS[z.kind].coins * k;
  z.down = G.clock();
  z.mark = false;
  G.earn(coins);
  G.xp(KINDS[z.kind].xp);
  y.st.zombies++;
  y.day.zombies++;
  if (R) {
    R.downs++;
    R.coins += coins;
    R.pts += KINDS[z.kind].pts * (by ? k : 0.5);
    if (by) R.mine++;
    if (R.focus === z) R.focus = null;
  }
  G.fx.push({ k: "float", x: z.x, y: z.y - 150, text: `+${coins}`, t0: G.clock(), delay: 0.3, dur: 1.3 });
  G.fly(z.x, z.y - 90, { coin: Math.min(4, z.kind === "brute" ? 3 : k) }, 0.35);
  G.changed();
}

// The soldiers on the lawn (not on their way in).
const soldiers = () => [...outs.values()].filter((o) => o.role === "soldier" && !["back", "enter", "fade"].includes(o.phase));
// The places of a group around x, y: soldier k of the group.
const SLOTS = [[-50, -28], [50, -28], [-50, 28], [50, 28], [0, -56], [0, 56]]; // Not on the point: the flag shows.
const slot = (k, x, y) => ({ x: x + SLOTS[k % 6][0], y: Math.min(YARD_DEPTH - 6, Math.max(16, y + SLOTS[k % 6][1])) });

// A right click in a raid: on a zombie, focus fire; on the lawn, a rally point. Gives true when it is an order.
export function order(z, w) {
  if (!R) return false;
  if (z) {
    if (z.down !== null || z.phase === "lurk") return true;
    for (const f of foes) f.mark = false;
    z.mark = true;
    R.focus = z;
    for (const o of soldiers()) if (o.phase === "post" && Math.hypot(z.x - o.x, z.y - o.y) <= RANGE) shoot(o, z);
    return true;
  }
  if (w.y < 0 || w.y > YARD_DEPTH + 30 || w.x < 0 || w.x > G.env.layout().bounds.x1) return false;
  R.follow = false;
  R.rally = { x: w.x, y: Math.min(YARD_DEPTH - 6, Math.max(16, w.y)), t0: G.clock() };
  soldiers().forEach((o, k) => {
    const at = slot(k, R.rally.x, R.rally.y);
    Object.assign(o, { tx: at.x, ty: at.y, face: 0 });
    if (o.phase === "post") o.phase = "go";
  });
  return true;
}

// F: the soldiers follow the avatar (a loose group behind it); F again: they hold where they stand.
export function followMe() {
  if (!R) return;
  R.follow = !R.follow;
  R.rally = null;
  const you = avatar();
  if (you) G.fx.push({ k: "float", x: you.x, y: you.y - 175, text: R.follow ? "Follow me!" : "Hold here!", t0: G.clock(), dur: 1.2 });
  if (R.follow) return;
  for (const o of soldiers()) {
    if (o.phase === "go") o.phase = "post";
    Object.assign(o, { tx: o.x, ty: o.y, face: 0 });
  }
}

function pause(who) {
  if (!R || R.paused) return;
  R.paused = { who };
  showPill();
}

function resume() {
  if (!R?.paused || raidBlockedBy()) return;
  R.paused = null;
  showPill();
}

const raidBlockedBy = () => [...G.env.people.values()].find((p) => p.state === "blocked" && !p.leaving) ?? null;

// The end of the last wave: the banner with the counts, the score and the grade (the best ones are saved), a medal
// crate; the soldiers and the avatar walk back in.
function endRaid() {
  const y = G.state();
  for (const z of foes) {
    if (z.down === null) z.phase = "leave";
    z.mark = false;
  }
  for (const o of outs.values()) if (o.role === "soldier" && !["fade", "enter"].includes(o.phase)) o.phase = o.phase === "inside" ? "fade" : "back";
  const you = avatar();
  const shots = you?.shots ?? 0;
  const hits = you?.hits ?? 0;
  homeAvatar();
  hideHelp();
  const saved = Math.max(0, R.planted - R.bitten.size);
  const score = scoreOf({ pts: R.pts, saved, shots, hits });
  const grade = gradeOf({ down: R.downs, came: R.came, saved, planted: R.planted, shots, hits });
  const acc = shots ? Math.round((100 * hits) / shots) : 0;
  y.st.raids++;
  if (R.planted && !R.bitten.size) y.st.cl++;
  if (shots >= 20 && hits >= 0.8 * shots) y.st.ss++;
  if (!you?.knocks && R.mine >= 10) y.st.ut++;
  const best = score > y.rb;
  if (best) y.rb = score;
  if (better(grade, y.rg)) y.rg = grade;
  if (better(grade, y.day.rg)) y.day.rg = grade;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  G.banner("Yard defended", [
    `You: ${R.mine} down. Soldiers: ${R.downs - R.mine} down. Accuracy: ${shots ? `${acc} %` : "no shot"}.`,
    `${plural(saved, "plant")} saved, ${plural(R.coins, "coin")}. Score ${score}${best ? ", a new best" : ""}.`,
  ], grade);
  G.medal();
  R = null;
  nextOffer = Date.now() + gap();
  G.changed();
  showPill();
  showGear();
}

function dismiss(due) {
  offer = null;
  for (const z of foes) if (z.phase === "lurk") z.phase = "leave";
  if (!due) nextOffer = Date.now() + gap();
  showPill();
}

// One frame of the game: the offer, the raid, the people on the lawn, the zombies, the gardeners.
export function stepRaid(dt) {
  const { env } = G;
  const now = G.clock();
  const calm = env.calm();
  if (calm && (R || offer || outs.size || foes.length)) return stopRaid(false);
  const block = raidBlock(env.people, calm);
  // The offer.
  if (offer) {
    if (block) dismiss(true);
    else if (now - offer.t0 > OFFER_S) dismiss(false);
  } else if (!R && !block && Date.now() >= nextOffer && !document.hidden) {
    offer = { t0: now };
    const home = env.layout().buildings[0].host;
    spawn("shambler", home, "lurk", -1);
    spawn(G.state().lv >= 3 ? "brute" : "runner", home, "lurk", 1);
    showPill();
  }
  // The human first: a blocked agent pauses the raid at once, and the pill names it.
  const blocked = raidBlockedBy();
  if (R && blocked && (!R.paused || R.paused.who === "you")) R.paused = { who: blocked.key };
  const frozen = Boolean(R?.paused);
  stepAvatar(dt, frozen);
  stepOuts(dt, frozen);
  if (!frozen) stepFoes(dt);
  for (let i = shots.length - 1; i >= 0; i--) if (now - shots[i].t0 > SHOT_S) shots.splice(i, 1);
  // The avatar defends the yard too: a raid with no soldier goes on.
  if (R && !frozen) {
    R.t += dt;
    if (R.help > 0 && (R.help -= dt) <= 0) hideHelp();
    while (R.queue.length && R.queue[0].at <= R.t) spawn(R.queue.shift().kind, R.hosts[Math.floor(Math.random() * R.hosts.length)]);
    if (R.t > MAX_S) for (const z of foes) if (z.down === null) z.phase = "leave";
    if (!R.queue.length && !foes.some((z) => z.down === null)) endRaid();
  } else if (!R && now - lastCheck > 1) {
    lastCheck = now;
    gardeners();
  }
  showPill();
  showGear();
  placePill();
}

// The people on the lawn. A soldier whose agent is not idle or done any more, or a gardener whose agent is not idle,
// fades and goes back to its desk at once (also during a pause). Frozen: the others wait.
function stepOuts(dt, frozen) {
  const { env } = G;
  for (const o of [...outs.values()]) {
    const p = env.people.get(o.key);
    if (!p || p.leaving || !p.outing) {
      outs.delete(o.key);
      if (p && !p.leaving) comeBack(p);
      continue;
    }
    o.p = p;
    const stay = o.role === "soldier" ? resting(p) : p.state === "idle";
    if (!stay && o.phase !== "fade" && o.phase !== "enter") o.phase = o.phase === "inside" && !p.away ? "gone" : "fade";
    o.kick = Math.max(0, o.kick - dt * 6);
    if (o.phase === "gone") {
      outs.delete(o.key);
      comeBack(p);
      continue;
    }
    if (o.phase === "fade") {
      o.alpha -= dt / 0.3;
      if (o.alpha <= 0) {
        outs.delete(o.key);
        comeBack(p);
      }
      continue;
    }
    if (frozen) continue;
    if (o.phase === "inside") {
      if (p.away && (o.wait -= dt) <= 0) o.phase = "door";
    } else if (o.phase === "door") {
      openDoor(o.lobby);
      o.alpha = Math.min(1, o.alpha + dt / 0.35);
      if (o.alpha >= 1) o.phase = "go";
    } else if (o.phase === "go") {
      if (o.role === "soldier" && R?.follow && avatarOut()) Object.assign(o, behind(o));
      if (walk(o, o.tx, o.ty, SPEED * (o.role === "soldier" ? 2.2 : 1), dt)) {
        o.phase = o.role === "soldier" ? "post" : "water";
        o.t = 0;
        if (o.face) o.dir = o.face; // A soldier looks out, to the side of the yard where the zombies come from.
      }
    } else if (o.phase === "post") {
      o.cool -= dt;
      // Follow me: a soldier far from its place behind the avatar walks there.
      if (R?.follow && avatarOut()) {
        const at = behind(o);
        if (Math.hypot(at.tx - o.x, at.ty - o.y) > 70) {
          Object.assign(o, at, { phase: "go", face: 0 });
          continue;
        }
      }
      // Focus fire on the zombie of the order when it is in range, else the nearest zombie.
      const focus = R?.focus?.down === null && Math.hypot(R.focus.x - o.x, R.focus.y - o.y) <= RANGE ? R.focus : null;
      const live = foes.filter((z) => z.down === null && z.phase !== "lurk");
      const z = focus ?? live.sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0];
      if (z && Math.hypot(z.x - o.x, z.y - o.y) <= RANGE) {
        o.dir = Math.sign(z.x - o.x) || o.dir;
        if (o.cool <= 0) shoot(o, z);
      }
    } else if (o.phase === "water") {
      o.t += dt;
      if (o.t >= 0.6 && !o.done) {
        o.done = true;
        if (o.bed && thirsty(o.bed)) {
          water(o.bed);
          G.xp(1);
          G.changed();
        }
      }
      if (o.t >= 1.6) o.phase = "back";
    } else if (o.phase === "back") {
      const door = YARD.of(buildingOf(o.host)).door;
      if (walk(o, door.x, door.y, SPEED, dt)) o.phase = "enter";
    } else if (o.phase === "enter") {
      openDoor(o.lobby);
      o.alpha -= dt / 0.5;
      if (o.alpha <= 0) {
        outs.delete(o.key);
        comeBack(p);
      }
    }
  }
}

// The place of soldier o in the loose group behind the avatar (two by two).
function behind(o) {
  const you = avatar();
  const k = Math.max(0, soldiers().indexOf(o));
  const x = you.x - you.dir * (80 + 55 * Math.floor(k / 2));
  return { tx: x, ty: Math.min(YARD_DEPTH - 6, Math.max(16, you.y + (k % 2 ? 36 : -36))) };
}

function stepFoes(dt) {
  const now = G.clock();
  for (let i = foes.length - 1; i >= 0; i--) {
    const z = foes[i];
    if (z.down !== null) {
      if (now - z.down > DOWN_S) foes.splice(i, 1);
      continue;
    }
    if (z.phase === "lurk") continue;
    // Foam of a bubble bomb: the zombie stands still.
    if (z.stun > 0) {
      z.stun = Math.max(0, z.stun - dt);
      continue;
    }
    if (z.phase === "leave") {
      if (walk(z, z.home, z.y, z.speed * 1.2, dt)) foes.splice(i, 1);
      continue;
    }
    if (z.phase === "walk") {
      // A zombie near the avatar goes for it.
      const you = lure(z);
      if (you) {
        walk(z, you.x, you.y, z.speed, dt);
        continue;
      }
      if (!z.goal || (z.goal.bed && !z.goal.bed.p)) aimZombie(z);
      if (walk(z, z.goal.x, z.goal.y, z.speed, dt)) {
        z.phase = z.goal.bed ? "munch" : "knock";
        z.t = 0;
        z.dir = Math.sign(z.goal.cx - z.x) || z.dir;
      }
      continue;
    }
    z.t += dt;
    if (z.phase === "munch") {
      const bed = z.goal.bed;
      if (!bed.p) {
        z.phase = "walk";
        z.goal = null;
      } else if (z.t >= MUNCH_S) {
        if (munch(bed)) {
          R?.bitten.add(bed);
          G.changed();
        }
        z.phase = "leave";
      }
    } else if (z.phase === "knock" && z.t >= KNOCK_S) z.phase = "leave";
  }
}

// An agent idle for more than 2 minutes waters a plant thirsty for more than 5 minutes: at most 2 gardeners, one per
// plant.
function gardeners() {
  const { env } = G;
  const now = Date.now();
  for (const bed of G.state().beds) {
    if (!thirsty(bed)) thirst.delete(bed);
    else if (!thirst.has(bed)) thirst.set(bed, now);
  }
  if (env.calm()) return;
  const busy = [...outs.values()].filter((o) => o.role === "gardener");
  if (busy.length >= GARDENERS) return;
  const taken = new Set(busy.map((o) => o.bed));
  const y = G.state();
  const beds = y.beds.filter((bed) => thirsty(bed) && !taken.has(bed) && now - thirst.get(bed) >= THIRST_MS);
  if (!beds.length) return;
  const nowMs = performance.now();
  const idle = [...env.people.values()].filter((p) => p.state === "idle" && !p.leaving && !p.outing && p.until === undefined && nowMs - p.since > IDLE_MS);
  for (const p of idle.slice(0, GARDENERS - busy.length)) {
    const host = buildingOf(p.hostId).host;
    const bed = beds.find((item) => item.b === host) ?? beds[0];
    const place = YARD.of(buildingOf(bed.b)).beds.find((item) => item.i === bed.i);
    if (!place) continue;
    beds.splice(beds.indexOf(bed), 1);
    sendOut(p, "gardener", { tx: place.x - 6, ty: place.y + BED.h + 4, face: 1, bed, done: false, plant: { x: place.x + BED.w / 2, y: place.y + 33 } });
    if (!beds.length) return;
  }
}

// What raid-draw.js draws.
export function raidView() {
  const list = [...outs.values()].filter((o) => o.phase !== "inside" && o.phase !== "gone" && o.alpha > 0);
  return {
    outs: list.map((o) => ({
      ...o, walk: o.phase === "go" || o.phase === "back", gear: o.role === "soldier" ? "helmet" : "hat",
      pour: o.phase === "water" && o.t > 0.2 && o.t < 1.4, label: o.role === "soldier" ? "on guard in the yard" : "waters the garden",
    })),
    foes, shots, paused: Boolean(R?.paused), you: avatar(), armed: Boolean(R), rally: R?.rally ?? null, aim: crosshair(),
  };
}
// The crosshair at the cursor (screen px), with the magazine (k: 0 to 1) or the reload; null when it does not show.
function crosshair() {
  const you = avatar();
  if (!you?.screen || !aiming()) return null;
  const reloading = you.reload > 0;
  return { ...you.screen, k: reloading ? 1 - you.reload / RELOAD_S : you.mag / you.magMax, reloading, down: you.down > 0 };
}

// The tooltip of a zombie.
export function zombieTip(z) {
  if (z.phase === "lurk") return ["Zombies at the fence", "Defend the yard, or let them go."];
  const name = `${KINDS[z.kind].name} zombie`;
  if (R?.paused) return [name, "Raid paused."];
  const hits = z.max > 1 ? `${z.hp} of ${z.max} hits left. ` : "";
  return [name, `${hits}Hold click: fire. Right click: the soldiers shoot it.`];
}

// The keys of a raid: in the help card of the first raid, and in the "?" popover of the pill. moves: WASD or ZQSD.
function helpList(more = false) {
  const list = el("dl", "raid-keys");
  const lines = [[G.env.moves(), "move"], ["Hold click", "fire"], ["Space", "bubble bomb"], ["Right click", "give orders"], ["F", "follow me"]];
  if (more) lines.push(["R", "reload"], ["P", "pause"]);
  for (const [key, what] of lines) {
    const dt = el("dt");
    dt.append(el("kbd", "", key));
    list.append(dt, el("dd", "", what));
  }
  return list;
}
function showHelp() {
  const card = pill["raid-help"];
  card.replaceChildren(el("h3", "", "You lead the defense"), helpList());
  card.hidden = false;
  card.style.right = `${panelSpace() + 12}px`; // Under the controls at the top right, beside the chat panel.
}
function hideHelp() {
  if (R) R.help = 0;
  pill["raid-help"].hidden = true;
}
// The "?" of the pill: the same keys in a popover. One button for all the pills, so an open popover keeps its anchor.
let helpButton = null;
let helpPop = null;
function helpOf() {
  if (helpButton) return helpButton;
  helpButton = el("button", "btn help", "?");
  helpButton.type = "button";
  helpButton.title = "Keys of a raid";
  helpButton.setAttribute("aria-label", "Keys of a raid");
  helpButton.addEventListener("click", () => {
    if (helpPop) return helpPop.close();
    const node = el("div", "yard-pop raid-help-pop");
    node.append(el("h3", "", "Keys of a raid"), helpList(true));
    helpPop = toko.ui.popover(helpButton, node, { placement: "bottom", onClose: () => (helpPop = null) });
    helpPop.el.setAttribute("aria-label", "Keys of a raid");
  });
  return helpButton;
}

// The HUD during a raid: the bubble bomb button with its cooldown ring, and the combo. Changes only when a value does.
let gearSig = "";
function showGear() {
  const button = pill["hud-bomb"];
  if (!button) return;
  const you = R ? avatar() : null;
  const left = you ? Math.ceil(you.bomb * 10) / 10 : 0;
  const combo = you ? comboNow() : 0;
  const sig = `${Boolean(you)} ${left} ${combo}`;
  if (sig === gearSig) return;
  gearSig = sig;
  button.hidden = !you;
  pill["hud-combo"].hidden = combo < 2;
  pill["hud-combo"].textContent = `x${combo}`;
  if (!you) return;
  pill["bomb-ring"].style.strokeDashoffset = String(Math.round((left / you.bombMax) * 100));
  const text = left > 0 ? `Bubble bomb: ready in ${Math.ceil(left)} s` : "Bubble bomb (Space)";
  button.title = text;
  button.setAttribute("aria-label", text);
  button.classList.toggle("cool", left > 0);
}

// The pill at the top of the yard: the offer (a siren, Defend, Not now), the raid (the wave) or the pause (Resume),
// each with "?" (the keys). It is in the look of the controls; showPill builds it again when its content changes,
// placePill follows the yard each frame.
let pillSig = "";
const waveOf = () => Math.min(WAVES, Math.max(1, Math.floor((R.t - 2) / WAVE_S) + 1));
function showPill() {
  const box = pill.el;
  if (!box) return;
  const blocked = G ? raidBlockedBy() : null;
  const mode = offer ? "offer" : R?.paused ? "paused" : R ? "raid" : "";
  const who = R?.paused?.who && R.paused.who !== "you" ? G.env.people.get(R.paused.who)?.name ?? "An agent" : "";
  const wave = mode === "raid" ? waveOf() : 0;
  const sig = `${mode}|${who}|${Boolean(blocked)}|${wave}`;
  if (sig === pillSig) return;
  pillSig = sig;
  box.hidden = !mode;
  box.className = `card ${mode}`;
  if (!mode) {
    helpPop?.close();
    return box.replaceChildren();
  }
  const button = (text, primary, onClick) => {
    const b = el("button", primary ? "btn primary" : "btn", text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  if (mode === "offer") {
    const light = el("span", "siren");
    light.setAttribute("aria-hidden", "true");
    const defend = button("Defend", true, callRaid);
    box.replaceChildren(light, el("span", "text", "Zombies at the fence!"), defend, button("Not now", false, () => dismiss(false)), helpOf());
    return;
  }
  if (mode === "raid") {
    const hold = button("Pause", false, () => pause("you"));
    hold.title = "Pause the raid (P)";
    box.replaceChildren(el("span", "text", `Wave ${wave} of ${WAVES}`), hold, helpOf());
    return;
  }
  const text = who ? `${who} needs you. Raid paused.` : "Raid paused.";
  const go = button("Resume", true, resume);
  go.disabled = Boolean(blocked);
  go.title = blocked ? `${blocked.name} needs you first.` : "Resume the raid (P)";
  box.replaceChildren(el("span", "text", text), go, helpOf());
}

// The offer: just above the yard (its bottom on the ground line). A raid: at the top of the screen, so it does not
// cover the avatar that the camera follows. In the middle of the free part of the screen (not under the chat panel),
// and always in the screen.
let pillAt = "";
function placePill() {
  if (!pill.el || pill.el.hidden) return;
  const top = R ? pill["yard-hud"].getBoundingClientRect().bottom + 10 : G.env.toScreen(0, 0).y - (pill.el.offsetHeight || 44) - 10;
  const at = `${Math.round((innerWidth - panelSpace()) / 2)}px,${Math.round(Math.min(Math.max(top, 60), innerHeight - 120))}px`;
  if (at === pillAt) return;
  pillAt = at;
  const [left, y] = at.split(",");
  Object.assign(pill.el.style, { left, top: y });
}
