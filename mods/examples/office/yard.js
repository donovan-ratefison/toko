// Office: The Yard, a small game in front of the buildings. The work of the agents makes the garden: each working agent
// makes the plants grow faster, and each finished task (agent.done) drops a supply crate with seeds and coins. A crate
// keeps the conversation of the task: "Read" opens it in the chat panel. This file has the state, the rules, the save
// (toko.store, key yard), the HUD, the popovers, the journal and the achievements (lot G3). yard-draw.js draws the
// yard, raid.js runs the raids of zombies (lot G2) and the gardeners, avatar.js the avatar of the human in a raid (lot
// G4); the Armory of the shed makes the avatar and the soldiers better. garden.js (lot G5): the avatar does the garden
// work (a click on a thing of the garden walks it there), with the watering can, the First steps and the tips. Off: no
// drawing, no timer, no hit; the saved progress stays.

import { ARMORY, ARMORY_PRICES } from "./avatar.js";
import { el, openChat, openThread, target } from "./chat.js";
import { askRaid, callRaid, crateOpened, GRADES, initRaid, raidBlock, raidView, stepRaid, stopRaid, zombieTip } from "./raid.js";
import { ARROWS, BIG_CAN, canMax, gardenOff, gardenView, initGarden, reach, soonTip, stepGarden } from "./garden.js";
import { badgeOf, iconOf, YARD } from "./yard-draw.js";
import { today } from "./world.js";

// grow: minutes to ripe at rate 1. again: minutes to fruit again after a harvest (from the mature stage). times: how
// many times it fruits again (no times: forever). A tree without again stays in bloom after its one harvest.
export const SPECIES = {
  daisy: { name: "Daisy", type: "flower", grow: 8, coins: 2, bloom: 3, lv: 1, price: 5 },
  carrot: { name: "Carrot", type: "vegetable", grow: 12, coins: 6, bloom: 0, lv: 1, price: 8 },
  tulip: { name: "Tulip", type: "flower", grow: 20, coins: 4, bloom: 6, lv: 2, price: 12 },
  tomato: { name: "Tomato", type: "vegetable", grow: 30, again: 15, times: 3, coins: 8, bloom: 0, lv: 3, price: 20 },
  sunflower: { name: "Sunflower", type: "flower", grow: 45, coins: 6, bloom: 12, lv: 4, price: 25 },
  pumpkin: { name: "Pumpkin", type: "vegetable", grow: 90, coins: 40, bloom: 0, lv: 5, price: 45 },
  apple: { name: "Apple tree", type: "tree", grow: 240, again: 60, coins: 10, bloom: 0, lv: 6, price: 90 },
  blossom: { name: "Blossom tree", type: "tree", grow: 480, coins: 0, bloom: 60, lv: 8, price: 150 },
};
export const DECOR = {
  bench: { name: "Bench", price: 30 },
  lamp: { name: "Lamp post", price: 40 },
  bath: { name: "Bird bath", price: 60 },
  gnome: { name: "Garden gnome", price: 80 },
  scarecrow: { name: "Scarecrow", price: 100 },
  fountain: { name: "Stone fountain", price: 250 },
  greenhouse: { name: "Greenhouse", price: 400, note: "+10 % growth rate" },
  flag: { name: "Toko flag", price: 120 },
  hive: { name: "Beehive", price: 200, note: "+1 coin on each flower harvest" },
};
// The 18 achievements: an id (saved in ach), a name, the rule, and the test on the state y.
const ripeNow = (y) => y.beds.filter((bed) => bed.p && bed.g >= 1).length;
export const ACH = [
  ["crate1", "First crate", "Open your first crate.", (y) => y.st.crates >= 1],
  ["crate10", "10 crates", "Open 10 crates.", (y) => y.st.crates >= 10],
  ["crate100", "100 crates", "Open 100 crates.", (y) => y.st.crates >= 100],
  ["crate500", "500 crates", "Open 500 crates.", (y) => y.st.crates >= 500],
  ["harvest1", "First harvest", "Harvest a plant.", (y) => y.st.harvests >= 1],
  ["harvest50", "50 harvests", "Harvest 50 times.", (y) => y.st.harvests >= 50],
  ["pumpkin", "First pumpkin", "Harvest a pumpkin.", (y) => y.st.pk >= 1],
  ["apple", "Apple time", "Grow an apple tree until it is ripe.", (y) => y.beds.some((bed) => bed.p === "apple" && bed.g >= 1)],
  ["decor5", "Decorator", "Own 5 decorations.", (y) => y.d.length >= 5],
  ["decorAll", "Full yard", "Own all the decorations.", (y) => y.d.length >= Object.keys(DECOR).length],
  ["raid1", "Defender", "Win a raid.", (y) => y.st.raids >= 1],
  ["zombies100", "100 zombies", "Get 100 zombies down.", (y) => y.st.zombies >= 100],
  ["clean", "Not a leaf lost", "Win a raid with no plant damaged.", (y) => y.st.cl >= 1],
  ["day20", "Busy day", "Open 20 crates in one day.", (y) => y.day.crates >= 20],
  ["ripe12", "Harvest festival", "Have 12 plants ripe at the same time.", (y) => ripeNow(y) >= 12],
  ["level10", "Level 10", "Reach level 10.", (y) => y.lv >= 10],
  ["sharp", "Sharpshooter", "Win a raid with 80 % accuracy or more, with 20 shots at least.", (y) => y.st.ss >= 1],
  ["untouched", "Untouchable", "Win a raid with no knock down and 10 zombies down by you.", (y) => y.st.ut >= 1],
].map(([id, name, rule, test]) => ({ id, name, rule, test }));
const STAGES = ["Seed", "Sprout", "Young", "Mature", "Ripe"];
const LOCAL = "local";
const PLACES = 12; // Bed places per building.
const MAX_CRATES = 8;
const AWAY_S = 12 * 3600; // The most offline growth.
const AWAY_RATE = 0.5;
const SAVE_MS = 5000; // At most one save in 5 s.
const GROW_SAVE_MS = 60000; // Growth alone saves at most once a minute.
const LONG_MS = 20 * 60000; // A task longer than this gives one more packet.
const FALL_S = 3;
const CRATE_XP = 4; // xp of a crate (a task done by an agent).
const MEDAL_XP = 10; // xp of a medal crate (a raid won).

let Y = null; // The saved state, null before the load.
let env = null; // From main.js: { people, keep, popOn, toScreen, layout(), calm() }.
let clock = 0; // Seconds, from the frames: the animations.
let lastTick = 0; // Date.now() of the last growth step.
let lastSave = -Infinity;
let dirty = false;
let pop = null; // The open popover of the game.
let threads = [];
const fx = []; // Effects: { k, t0, dur, delay?, ... }. World units, or screen px for k "fly".
const falls = new Map(); // Crate id -> clock at the start of its fall.
const pops = new Map(); // Key of a new thing (bed, plant, decoration) -> clock at its pop.
const spots = new Map(); // Crate id -> index of its drop spot in front of its building.
const stages = new Map(); // Bed key -> the stage of its plant at the last frame.
const bounces = new Map(); // Bed key -> clock when its plant reached a new stage.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const num = (value, other) => (Number.isFinite(value) ? value : other);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Rules. Pure functions of a state y, for the tests too.

export const stageOf = (g) => (g >= 1 ? 4 : Math.floor(g * 4));
// Stages 1 to 3 need water one time (w: the highest watered stage). A thirsty plant does not grow.
export function thirsty(bed) {
  const s = stageOf(bed.g);
  return Boolean(bed.p) && s >= 1 && s <= 3 && bed.w < s;
}
export const ripe = (bed) => Boolean(bed.p) && bed.g >= 1 && !(bed.h && !SPECIES[bed.p].again);
export const rateOf = (working, greenhouse = false) => (1 + 0.25 * Math.min(6, working)) * (greenhouse ? 1.1 : 1);
export const need = (lv) => 50 * lv * lv;
// 40 coins, then 20 more for each bed that you bought (4 beds at the start, one free bed at each level up).
export const bedPrice = (y) => 40 + 20 * Math.max(0, y.beds.length - 3 - y.lv);
// The bloom of the ripe flowers and trees in the yard.
export const beauty = (y) => y.beds.reduce((sum, bed) => sum + (bed.p && bed.g >= 1 ? SPECIES[bed.p].bloom : 0), 0);
// The time of a full growth: the species time, or after a harvest the time from the mature stage times 4.
const span = (bed) => 60 * (bed.h && SPECIES[bed.p].again ? SPECIES[bed.p].again * 4 : SPECIES[bed.p].grow);

// sec seconds at rate: g += sec * rate / growTime. The plant stops at the start of a stage that needs water.
export function growBed(bed, sec, rate) {
  if (!bed.p || bed.g >= 1 || thirsty(bed)) return false;
  const next = stageOf(bed.g) + 1;
  let g = bed.g + (sec * rate) / span(bed);
  if (next <= 3 && bed.w < next) g = Math.min(g, next / 4);
  const grew = g > bed.g;
  bed.g = Math.min(1, g);
  return grew;
}
// Gives the count of the plants that grew.
export const grow = (y, sec, rate) => y.beds.filter((bed) => growBed(bed, sec, rate)).length;

export function water(bed) {
  if (!thirsty(bed)) return false;
  bed.w = stageOf(bed.g);
  return true;
}

// Coins that you earn: they count in the statistics of today and of all time (not the coins of a debug or a sale).
export function earn(y, n) {
  y.c += n;
  y.st.coins += n;
  y.day.coins += n;
}

// xp to the next level: 50 * level * level. Gives the new levels.
export function gain(y, xp) {
  y.xp += xp;
  const ups = [];
  while (y.xp >= need(y.lv)) {
    y.xp -= need(y.lv);
    y.lv++;
    ups.push(y.lv);
  }
  return ups;
}

// A ripe plant gives its coins (a flower +1 with the beehive) and xp = coins + bloom. A flower or a vegetable goes
// away, and its seed comes back with a 30 % chance. A tomato fruits again `times` times, a tree forever (an apple
// tree) or stays in bloom (a blossom tree). Gives { id, coins, bloom, seed, ups } or null.
export function harvest(y, bed, rand = Math.random) {
  if (!ripe(bed)) return null;
  const id = bed.p;
  const sp = SPECIES[id];
  const coins = sp.coins + (sp.type === "flower" && y.d.includes("hive") ? 1 : 0);
  bed.h++;
  let seed = false;
  if (sp.type === "tree" || (sp.times && bed.h <= sp.times)) {
    if (sp.again) bed.g = 0.75;
  } else {
    seed = rand() < 0.3;
    if (seed) y.s[id] = (y.s[id] ?? 0) + 1;
    Object.assign(bed, { p: null, g: 0, w: 0, h: 0 });
  }
  earn(y, coins);
  y.st.harvests++;
  y.day.harvests++;
  if (id === "pumpkin") y.st.pk++;
  return { id, coins, bloom: sp.bloom, seed, ups: gain(y, coins + sp.bloom) };
}

// The loot of a crate: coins 8 + 2 * level with the beauty bonus (+1 % per 10 beauty, at most +50 %), double for the
// first crate of the day; 2 seed packets (3 for a task of more than 20 minutes) of the species of the level and
// below, the cheap ones more often; a 10 % chance of a rare seed of the next species above the level.
// A medal crate (a raid won, cr.m): coins 20 + 5 * level, 3 packets and a 30 % chance of a rare seed; it is not a task.
// xp: 4 for a crate, 10 for a medal crate.
export function lootOf(y, cr, rand = Math.random) {
  const pool = Object.keys(SPECIES).filter((id) => SPECIES[id].lv <= y.lv);
  const weight = (id) => 100 / SPECIES[id].price;
  const total = pool.reduce((sum, id) => sum + weight(id), 0);
  const pick = () => {
    let r = rand() * total;
    return pool.find((id) => (r -= weight(id)) < 0) ?? pool[0];
  };
  const seeds = {};
  const add = (id) => (seeds[id] = (seeds[id] ?? 0) + 1);
  for (let i = 0; i < (cr.m || cr.long ? 3 : 2); i++) add(pick());
  const rare = Object.keys(SPECIES).find((id) => SPECIES[id].lv > y.lv);
  if (rare && rand() < (cr.m ? 0.3 : 0.1)) add(rare);
  if (cr.m) return { coins: 20 + 5 * y.lv, seeds, first: false, medal: true, xp: MEDAL_XP };
  const first = !y.day.first;
  const bonus = Math.min(0.5, Math.floor(beauty(y) / 10) / 100);
  const coins = Math.round((8 + 2 * y.lv) * (1 + bonus)) * (first ? 2 : 1);
  return { coins, seeds, first, xp: CRATE_XP };
}

// The loot goes to the inventory. A task crate counts for today and for the streak. Gives the new levels.
export function takeLoot(y, loot) {
  earn(y, loot.coins);
  for (const [id, n] of Object.entries(loot.seeds)) y.s[id] = (y.s[id] ?? 0) + n;
  if (!loot.medal) {
    y.day.first = true;
    y.day.crates++;
    y.st.crates++;
    keepStreak(y);
  }
  return gain(y, loot.xp ?? 0);
}

// The daily streak: each day with an opened crate. The day after the last one, the streak goes on; later, it starts
// again at 1. sk: { n: the count, d: the last day with a crate }.
const dayBefore = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
function keepStreak(y) {
  if (y.sk.d === y.day.d) return;
  y.sk.n = y.sk.d === dayBefore(y.day.d) ? y.sk.n + 1 : 1;
  y.sk.d = y.day.d;
}
// The streak that shows: 0 when the last crate is older than yesterday (a broken streak).
export const streakOf = (y) => (y.sk.d === y.day.d || y.sk.d === dayBefore(y.day.d) ? y.sk.n : 0);

// The new achievements of the state y: they go into y.ach, each one time. Gives them.
export function achieve(y) {
  const got = ACH.filter((a) => !y.ach.includes(a.id) && a.test(y));
  y.ach.push(...got.map((a) => a.id));
  return got;
}

// The next closed bed place: this computer first, then the other buildings, the places near the path first.
export function nextPlace(y, hosts) {
  for (const b of hosts) for (let i = 0; i < PLACES; i++) if (!y.beds.some((bed) => bed.b === b && bed.i === i)) return { b, i };
  return null;
}

// today: crates, harvests, zombies down, coins earned, first crate opened, and wk, the seconds of work of the agents.
// rg: the best grade of a raid today.
const newToday = () => ({ d: today(), crates: 0, harvests: 0, zombies: 0, coins: 0, first: false, wk: 0, rg: "" });
function newDay(y) {
  if (y.day.d === today()) return;
  y.day = newToday();
  y.st.days++;
  y.tp[1] = 0;
}

// A new game: 4 open beds in front of this computer, a few coins and seeds. Lot G4: rb and rg, the best score and the
// best grade of a raid; ar, the levels of the 5 upgrades of the Armory; tut, 1 when the help of the first raid showed.
// Lot G5: q, the First steps (bits 0 to 5: the done steps, 64: the card is folded); wc, the water in the can; tp, the
// tips [index of the next tip, tip lines shown today]; hint, the hint arrows left; bc, the level of the Big can.
function fresh() {
  return {
    v: 1, on: true, t: Date.now(), c: 20, xp: 0, lv: 1, s: { daisy: 3, carrot: 2 },
    beds: [0, 1, 2, 3].map((i) => ({ b: LOCAL, i, p: null, g: 0, w: 0, h: 0 })), d: [], cr: [],
    // pk: pumpkins harvested, cl: raids won with no plant damaged, ss: raids won with 80 % accuracy (Sharpshooter),
    // ut: raids won with no knock down (Untouchable).
    st: { crates: 0, harvests: 0, zombies: 0, raids: 0, coins: 0, days: 0, pk: 0, cl: 0, ss: 0, ut: 0 },
    day: newToday(), ach: [], sk: { n: 0, d: "" }, rb: 0, rg: "", ar: [0, 0, 0, 0, 0], tut: 0, q: 0, wc: 5, tp: [0, 0], hint: ARROWS, bc: 0,
  };
}
const grade = (value) => (typeof value === "string" && value.length === 1 && GRADES.includes(value) ? value : "");

// The saved data, checked: a wrong field takes the value of a new game.
export function clean(data) {
  const y = fresh();
  if (data?.v !== 1) return y;
  Object.assign(y, {
    on: data.on !== false, t: num(data.t, y.t), c: Math.max(0, num(data.c, y.c)), xp: Math.max(0, num(data.xp, 0)),
    lv: Math.max(1, Math.floor(num(data.lv, 1))), ach: Array.isArray(data.ach) ? [...new Set(data.ach.filter((id) => ACH.some((a) => a.id === id)))] : [],
  });
  if (typeof data.sk?.d === "string") y.sk = { n: Math.max(0, num(data.sk.n, 0)), d: data.sk.d };
  Object.assign(y, { rb: Math.max(0, Math.round(num(data.rb, 0))), rg: grade(data.rg), tut: data.tut ? 1 : 0 });
  if (Array.isArray(data.ar)) y.ar = y.ar.map((n, i) => clamp(Math.floor(num(data.ar[i], 0)), 0, ARMORY_PRICES.length));
  const int = (value, other, high) => clamp(Math.floor(num(value, other)), 0, high);
  y.q = int(data.q, 0, 127);
  y.bc = int(data.bc, 0, BIG_CAN.length);
  y.wc = int(data.wc, canMax(y), canMax(y));
  y.hint = int(data.hint, ARROWS, ARROWS);
  if (Array.isArray(data.tp)) y.tp = [int(data.tp[0], 0, 1e6), int(data.tp[1], 0, 9)];
  if (data.s && typeof data.s === "object") y.s = Object.fromEntries(Object.entries(data.s).filter(([id, n]) => SPECIES[id] && n > 0));
  if (Array.isArray(data.beds)) {
    y.beds = data.beds.filter((bed) => typeof bed?.b === "string" && Number.isInteger(bed.i) && bed.i >= 0 && bed.i < PLACES)
      .map((bed) => ({ b: bed.b, i: bed.i, p: SPECIES[bed.p] ? bed.p : null, g: clamp(num(bed.g, 0), 0, 1), w: num(bed.w, 0), h: num(bed.h, 0) }));
  }
  if (Array.isArray(data.d)) y.d = [...new Set(data.d.filter((id) => DECOR[id]))];
  if (Array.isArray(data.cr)) y.cr = data.cr.filter((cr) => typeof cr?.id === "string" && typeof cr.a === "string").slice(0, MAX_CRATES);
  for (const key of Object.keys(y.st)) y.st[key] = num(data.st?.[key], 0);
  if (typeof data.day?.d === "string") {
    Object.assign(y.day, data.day);
    for (const key of ["crates", "harvests", "zombies", "coins", "wk"]) y.day[key] = num(y.day[key], 0);
    y.day.rg = grade(y.day.rg);
  }
  return y;
}

// The game with main.js.

const hud = {};
export function initYard(options) {
  env = options;
  for (const id of [
    "yard-hud", "hud-open", "hud-level", "hud-lv", "hud-ring", "hud-coins", "hud-coins-n", "hud-seeds", "hud-seeds-n", "hud-sun-n", "hud-streak",
    "hud-streak-n", "hud-raid", "yard-banner",
  ]) hud[id] = document.getElementById(id);
  hud["hud-raid"].addEventListener("click", callRaid);
  hud["hud-open"].addEventListener("click", () => (journal ? journal.close() : openJournal()));
  toko.threads.watch((list) => (threads = list));
  initRaid({
    env, fx, fly, state: () => Y, clock: () => clock, banner, medal,
    changed: () => (dirty = true),
    xp: (n) => gain(Y, n).forEach(levelUp),
    earn: (n) => earn(Y, n),
  });
  initGarden({
    env, fx, state: () => Y, clock: () => clock, changed: () => (dirty = true), earn: (n) => earn(Y, n),
    water: waterBed, harvest: harvestBed, plant: openPlant, crate: openCrate, shop: openShop, buyBed: (h) => buyBed({ b: h.host, i: h.i }),
  });
  if (!toko.mock) return;
  // Mock mode only: drive the game from the console or a test.
  window.yardDebug = {
    done: (key, name) => agentDone(key, name),
    skip(minutes) {
      grow(Y, minutes * 60, rate());
      for (const cr of Y.cr) cr.at -= minutes * 60000;
      dirty = true;
    },
    coins(n) {
      Y.c += n;
      dirty = true;
    },
    // The raid offer comes now; gives the reason when a raid cannot start ("" when it can).
    raid: askRaid,
    // The next tip line under the HUD comes now (when the avatar is out).
    tip: soonTip,
    state: () => Y,
  };
}

export const yardOn = () => Boolean(Y?.on);

// The saved data at the start. On: the time since the last save, at most 12 h, grows the plants at rate 0.5.
export function loadYard(data) {
  Y = clean(data);
  newDay(Y);
  award(true); // The achievements of a save from before lot G3: no toast.
  if (Y.on) catchUp();
  showHud();
  return Y.on;
}

function catchUp() {
  const n = grow(Y, clamp((Date.now() - Y.t) / 1000, 0, AWAY_S), AWAY_RATE);
  if (n) toko.ui.toast(`While you were away: ${plural(n, "plant")} grew.`);
  lastTick = Date.now();
  dirty = true;
}

export function setYardOn(on) {
  if (!Y || Y.on === on) return;
  Y.on = on;
  if (on) catchUp();
  else {
    stopRaid();
    pop?.close();
    journal?.close();
    fx.length = 0;
    falls.clear();
    clearTimeout(bannerTimer);
    hud["yard-banner"].hidden = true;
    gardenOff();
  }
  save();
  showHud();
}

// One save of all the yard, with rounded numbers; the other keys of the store stay (toko.store.set merges).
function save() {
  Y.t = Date.now();
  env.keep({ yard: { ...Y, beds: Y.beds.map((bed) => ({ ...bed, g: Math.round(bed.g * 1000) / 1000 })), day: { ...Y.day, wk: Math.round(Y.day.wk) } } });
  dirty = false;
  lastSave = performance.now();
}

const working = () => [...env.people.values()].filter((p) => p.state === "working" && !p.leaving).length;
const rate = () => rateOf(working(), Y.d.includes("greenhouse"));

// One frame, while the game is on: the growth from the clock (also the time that the view was hidden), the time of
// work of the agents today, the new achievements, the save at most every 5 s, the end of the effects, the HUD.
export function stepYard(dt) {
  clock += dt;
  newDay(Y);
  const now = Date.now();
  const sec = clamp((now - lastTick) / 1000, 0, AWAY_S);
  const n = grow(Y, sec, rate());
  Y.day.wk += sec * working();
  lastTick = now;
  award();
  if (n && performance.now() - lastSave > GROW_SAVE_MS) dirty = true;
  if (dirty && performance.now() - lastSave >= SAVE_MS) save();
  for (let i = fx.length - 1; i >= 0; i--) if (clock > fx[i].t0 + (fx[i].delay ?? 0) + fx[i].dur) fx.splice(i, 1);
  for (const [id, t0] of falls) if (clock - t0 > FALL_S + 0.6) falls.delete(id);
  stepRaid(dt);
  stepGarden(dt);
  showHud();
}

// A finished task: a crate falls in front of the building of the agent. With 8 crates in the yard, the new crate opens
// into the inventory at once.
export function agentDone(key, name) {
  if (!Y?.on) return;
  const p = env.people.get(key);
  const t = toko.threads.of(key);
  const now = Date.now();
  const cr = {
    id: `${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, a: key, n: p?.name ?? name ?? "Agent",
    col: p?.color ?? "#cfb48c", ti: (t?.title ?? "").slice(0, 80), cid: t?.rootCardId ?? "", at: now,
    long: p?.workFrom != null && performance.now() - p.workFrom > LONG_MS,
  };
  drop(cr, `Crate from ${cr.n} added to your seeds.`);
}

// A crate falls in the yard. With 8 crates in the yard, it opens into the inventory at once (toast).
function drop(cr, toast) {
  if (Y.cr.length >= MAX_CRATES) {
    takeLoot(Y, lootOf(Y, cr)).forEach(levelUp);
    toko.ui.toast(toast);
  } else {
    Y.cr.push(cr);
    falls.set(cr.id, clock);
  }
  dirty = true;
}

// A raid won: a gold medal crate with a star falls in front of this computer.
function medal() {
  const now = Date.now();
  drop({ id: `${now.toString(36)}m`, a: "", n: "Medal", col: "#e9b949", ti: "Yard defended", cid: "", at: now, long: false, m: 1 }, "Medal crate added to your seeds.");
}

// What yard-draw.js draws: the beds of each building, the shed, the decorations and the crates, the effects.
const hostsOf = (layout) => layout.buildings.map((b) => b.host);
export function yardView() {
  const layout = env.layout();
  const buildings = layout.buildings.map((b) => {
    const geo = YARD.of(b);
    const places = geo.beds.map((place) => {
      const bed = Y.beds.find((item) => item.b === b.host && item.i === place.i) ?? null;
      const stage = bed?.p ? stageOf(bed.g) : -1;
      // A plant that reaches a new stage bounces a little.
      const key = keyOf(b.host, place.i);
      if (stages.get(key) >= 0 && stage > stages.get(key)) bounces.set(key, clock);
      stages.set(key, stage);
      return { ...place, host: b.host, bed, stage, thirsty: Boolean(bed && thirsty(bed)), ripe: Boolean(bed && ripe(bed)), bounce: clock - (bounces.get(key) ?? -Infinity) };
    });
    return { b, geo, places, closed: places.every((pl) => !pl.bed) };
  });
  const home = buildings[0].geo;
  const crates = Y.cr.map((cr) => {
    const where = buildings.find((item) => item.b.host === cr.a.split("|")[0]) ?? buildings[0];
    const taken = new Set(Y.cr.filter((o) => o !== cr && spots.has(o.id) && o.a.split("|")[0] === where.b.host).map((o) => spots.get(o.id)));
    if (!spots.has(cr.id) || taken.has(spots.get(cr.id))) {
      let i = 0;
      while (taken.has(i)) i++;
      spots.set(cr.id, i);
    }
    const spot = where.geo.crates[spots.get(cr.id) % where.geo.crates.length];
    const t0 = falls.get(cr.id);
    return { cr, x: spot.x, y: spot.y, fall: t0 === undefined ? 1 : Math.min(1, (clock - t0) / FALL_S), since: t0 === undefined ? Infinity : clock - t0 };
  });
  const raid = raidView();
  return {
    buildings, shed: home.shed, tap: home.tap, decor: Y.d.map((id, i) => ({ id, ...home.decor[i % home.decor.length] })),
    crates, fx, pops, clock, calm: env.calm(), raid, price: bedPrice(Y), garden: gardenView({ buildings, crates, shed: home.shed, tap: home.tap }),
    outside: raid.outs.map((o) => ({ p: o.p, x: o.x, y: o.y, alpha: o.alpha, role: o.label })),
  };
}

// The tooltip of a hit of the game.
export function yardTip(h) {
  if (h.what === "shed") return ["Garden shed", "Click to buy seeds, beds and decorations."];
  if (h.what === "tap") return ["Garden tap", `The watering can: ${Y.wc} of ${canMax(Y)}. Click to fill it.`];
  if (h.what === "place") return [`Open this bed: ${bedPrice(Y)} coins`, "Click to open it."];
  if (h.what === "zombie") return zombieTip(h.z);
  if (h.what === "crate") {
    const { n, ti, m } = h.cr;
    if (m) return ["Medal crate", "You defended the yard. Click to open."];
    return `Task done by ${n}${ti ? `: ${ti}` : ""}. Click to open.`;
  }
  const bed = h.bed;
  if (!bed.p) return ["Empty bed", "Click to plant a seed."];
  const sp = SPECIES[bed.p];
  if (thirsty(bed)) return [sp.name, `${STAGES[stageOf(bed.g)]}, thirsty. Click to water it.`];
  if (ripe(bed)) return [sp.name, sp.coins ? `Ripe. Click to harvest: ${plural(sp.coins, "coin")}.` : `In full bloom. Click to harvest: ${sp.bloom} bloom.`];
  if (bed.g >= 1) return [sp.name, `In full bloom: ${sp.bloom} beauty.`];
  const min = Math.max(1, Math.ceil(((1 - bed.g) * span(bed)) / rate() / 60));
  return [sp.name, `${STAGES[stageOf(bed.g)]}. Ripe in about ${plural(min, "minute")}.`];
}

// A click on a hit of the game: the avatar walks to the thing and does its work (garden.js). In a raid, the avatar
// fires (main.js); a zombie of an offer takes no click.
export function yardClick(h) {
  if (h.what !== "zombie") reach(h);
}

// The garden work of the avatar (garden.js). Water a thirsty plant: +1 xp (the avatar pours, no can in the air).
function waterBed(h) {
  if (!water(h.bed)) return false;
  gain(Y, 1).forEach(levelUp);
  dirty = true;
  return true;
}
// Harvest a ripe plant: the coins float up and fly to the HUD after delay s (the crop goes into the basket first).
function harvestBed(h, delay = 0) {
  const got = harvest(Y, h.bed);
  if (!got) return null;
  fx.push({ k: "float", x: h.px, y: h.top - 6, text: got.coins ? `+${got.coins}` : `+${got.bloom} bloom`, t0: clock, delay, dur: 1.4 });
  if (got.seed) fx.push({ k: "float", x: h.px, y: h.top + 8, text: "+1 seed", seed: true, t0: clock, delay: delay + 0.35, dur: 1.4 });
  if (got.coins) fly(h.px, h.top, { coin: Math.min(4, got.coins) }, delay + 0.1);
  got.ups.forEach(levelUp);
  dirty = true;
  return got;
}

const keyOf = (host, i) => `bed:${host}|${i}`;

// Items fly from the world point x, y to the counters of the HUD (not with calm: the counters change).
function fly(x, y, { coin = 0, seed = 0 }, delay = 0) {
  if (env.calm()) return;
  const s = env.toScreen(x, y);
  const at = (id) => {
    const box = hud[id].getBoundingClientRect();
    return { tx: box.left + 13, ty: box.top + box.height / 2 };
  };
  const items = [...Array(coin).fill("coin"), ...Array(seed).fill("seed")];
  items.forEach((item, i) => fx.push({ k: "fly", item, sx: s.x + (i - (items.length - 1) / 2) * 9, sy: s.y, ...at(item === "coin" ? "hud-coins" : "hud-seeds"), t0: clock, delay: delay + i * 0.08, dur: 0.9 }));
}

function openBed(place, free = false) {
  if (!place) return;
  if (!free) Y.c -= bedPrice(Y);
  Y.beds.push({ b: place.b, i: place.i, p: null, g: 0, w: 0, h: 0 });
  pops.set(keyOf(place.b, place.i), clock);
  dirty = true;
}

function buyBed(place) {
  const price = bedPrice(Y);
  if (Y.c < price) return toko.ui.toast(`You need ${price} coins to open a bed. You have ${Y.c}.`);
  openBed(place);
  toko.ui.toast("Bed opened.");
}

// Level up: a banner over the yard, and one bed more for free.
let bannerTimer = 0;
function levelUp(lv) {
  const place = nextPlace(Y, hostsOf(env.layout()));
  openBed(place, true);
  const sp = Object.values(SPECIES).find((item) => item.lv === lv);
  banner(sp ? `Level ${lv}: ${sp.name} unlocked` : place ? `Level ${lv}: one more bed` : `Level ${lv}`);
}

// The banner over the yard: a title, and lines under it (the end of a raid), with the grade of a raid.
function banner(title, sub = "", mark = "") {
  const node = hud["yard-banner"];
  node.textContent = title;
  node.classList.toggle("graded", Boolean(mark));
  if (mark) {
    const letter = el("b", `grade g${mark}`, mark);
    letter.setAttribute("aria-label", `Grade ${mark}`);
    node.prepend(letter);
  }
  for (const line of [sub].flat().filter(Boolean)) node.append(el("span", "sub", line));
  node.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (node.hidden = true), mark ? 8000 : sub ? 6000 : 3500);
}

// The HUD: the level ring, the coins, the seeds, the growth rate and the streak (from 2 days). A click opens the
// journal. It changes only when a value changes.
let hudSig = "";
function showHud() {
  const root = hud["yard-hud"];
  root.hidden = !Y?.on;
  if (root.hidden) return;
  const r = Math.round(rate() * 100) / 100;
  const seeds = Object.values(Y.s).reduce((sum, n) => sum + n, 0);
  const why = raidBlock(env.people, env.calm());
  const streak = streakOf(Y);
  const sig = `${Y.lv} ${Y.xp} ${Y.c} ${seeds} ${r} ${streak} ${why}`;
  if (sig === hudSig) return;
  hudSig = sig;
  const raid = hud["hud-raid"];
  raid.disabled = Boolean(why);
  raid.title = why ? `Call a raid. ${why}` : "Call a raid: zombies come now. You lead the defense with your idle and done agents.";
  raid.setAttribute("aria-label", why ? `Call a raid. ${why}` : "Call a raid");
  const k = Y.xp / need(Y.lv);
  hud["hud-lv"].textContent = String(Y.lv);
  hud["hud-ring"].style.strokeDashoffset = String(Math.round((1 - k) * 100));
  hud["hud-level"].title = `Level ${Y.lv}: ${Y.xp} of ${need(Y.lv)} xp`;
  hud["hud-coins-n"].textContent = String(Y.c);
  hud["hud-seeds-n"].textContent = String(seeds);
  hud["hud-sun-n"].textContent = `x${r}`;
  hud["hud-streak"].hidden = streak < 2;
  hud["hud-streak-n"].textContent = String(streak);
  const days = streak >= 2 ? `, a streak of ${streak} days` : "";
  hud["hud-open"].setAttribute("aria-label", `Journal. Level ${Y.lv}, ${Y.xp} of ${need(Y.lv)} xp, ${plural(Y.c, "coin")}, ${plural(seeds, "seed")}, growth x${r}${days}.`);
}

// The popovers of the game, in the card look of the office (style.css, class yard-pop).

const dark = () => document.documentElement.dataset.mode === "dark";

// after: called when the popover closes.
function show(h, node, label, after = null) {
  pop = env.popOn(h, node, label, () => {
    pop = null;
    after?.();
  });
  return pop;
}

function row({ icon, name, sub, side, disabled = false, label, onClick }) {
  const button = el("button", "tk-row");
  button.type = "button";
  button.disabled = disabled;
  if (label) button.setAttribute("aria-label", label);
  const text = el("span", "tk-name");
  text.append(el("span", "", name), el("span", "sub", sub));
  button.append(icon, text);
  if (side) button.append(side);
  button.addEventListener("click", onClick);
  return button;
}

// A price with a small coin. node.n: the number.
function price(n) {
  const node = el("span", "tk-count price");
  node.n = el("span", "", String(n));
  node.append(el("i", "coin"), node.n);
  return node;
}

// An open empty bed: the seeds that you have. A click on a seed plants it. after: called when the popover closes.
function openPlant(h, after = null) {
  const node = el("div", "yard-pop");
  const list = Object.keys(SPECIES).filter((id) => Y.s[id] > 0);
  const rows = list.map((id) => row({
    icon: iconOf("plant", id, dark()), name: SPECIES[id].name, sub: `${SPECIES[id].grow >= 60 ? `${SPECIES[id].grow / 60} h` : `${SPECIES[id].grow} min`} to ripe`,
    side: el("span", "tk-count", `x${Y.s[id]}`), label: `Plant a ${SPECIES[id].name}. You have ${Y.s[id]}.`,
    onClick: () => {
      pop?.close();
      if (h.bed.p || !(Y.s[id] > 0)) return;
      Y.s[id]--;
      if (!Y.s[id]) delete Y.s[id];
      Object.assign(h.bed, { p: id, g: 0, w: 0, h: 0 });
      pops.set(keyOf(h.host, h.i), clock);
      if (!env.calm()) fx.push({ k: "plop", x: h.px, y: h.py, t0: clock, dur: 0.5 });
      dirty = true;
    },
  }));
  node.append(el("h3", "", "Plant a seed"), ...(rows.length ? rows : [el("p", "hint", "No seeds. Open the crates of the agents, or buy seeds in the garden shed.")]));
  show(h, node, "Plant a seed", after);
}

// Tabs in a popover: names, and fill(i) that gives the rows of tab i. The left and right arrows move between the tabs.
// show(i, focusId) shows tab i; after a buy, the focus stays on the row focusId, or goes to the tab when the row is off.
function tabbed(id, label, names, fill) {
  const tabs = el("div", "yard-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", label);
  const panel = el("div", "yard-panel");
  panel.setAttribute("role", "tabpanel");
  panel.id = `${id}-panel`;
  const t = { tab: 0, tabs, panel };
  const buttons = names.map((text, i) => {
    const button = el("button", "yard-tab", text);
    Object.assign(button, { type: "button", id: `${id}-tab-${i}` });
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panel.id);
    button.addEventListener("click", () => t.show(i));
    return button;
  });
  tabs.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    t.show((t.tab + (event.key === "ArrowLeft" ? names.length - 1 : 1)) % names.length);
    buttons[t.tab].focus();
  });
  tabs.append(...buttons);
  t.buttons = buttons;
  t.show = (i, focusId = null) => {
    t.tab = i;
    buttons.forEach((button, k) => {
      button.setAttribute("aria-selected", String(k === i));
      button.tabIndex = k === i ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", buttons[i].id);
    const rows = fill(i);
    panel.replaceChildren(...rows);
    if (focusId) {
      const next = rows.find((item) => item.dataset.id === focusId);
      (next && !next.disabled ? next : buttons[i]).focus();
    }
  };
  return t;
}

// Click the shed: the shop, with the tabs Seeds, Yard and Armory (lot G4: 5 upgrades of 5 levels, for the raids).
function openShop(h) {
  const node = el("div", "yard-pop shop");
  const head = el("div", "yard-head");
  const coins = price(Y.c);
  head.append(el("h3", "", "Garden shed"), coins);
  const buy = (spend, done, again) => () => {
    Y.c -= spend;
    done();
    dirty = true;
    showHud();
    render(again);
  };
  const t = tabbed("yard-shop", "Shop", ["Seeds", "Yard", "Armory"], (tab) => {
    if (tab === 2) {
      return ARMORY.map((item, i) => {
        const n = Y.ar[i];
        const max = n >= ARMORY_PRICES.length;
        const cost = ARMORY_PRICES[n];
        const button = row({
          icon: iconOf("arm", item.id, dark()), name: `${item.name} · level ${n} of ${ARMORY_PRICES.length}`,
          sub: max ? item.what(n) : `Next: ${item.what(n + 1)}`, side: max ? el("span", "tk-count", "Max") : price(cost), disabled: max || Y.c < cost,
          label: max ? `${item.name}: level ${n}, the highest. ${item.what(n)}.` : `Buy ${item.name} level ${n + 1} for ${cost} coins: ${item.what(n + 1)}.`,
          onClick: buy(cost, () => {
            Y.ar[i]++;
            toko.ui.toast(`${item.name}: level ${Y.ar[i]}. ${item.what(Y.ar[i])}.`);
          }, item.id),
        });
        button.dataset.id = item.id;
        return button;
      });
    }
    if (tab === 0) {
      return Object.keys(SPECIES).map((id) => {
        const sp = SPECIES[id];
        const locked = sp.lv > Y.lv;
        const button = row({
          icon: iconOf("plant", id, dark()), name: sp.name, sub: locked ? `Unlocks at level ${sp.lv}` : `You have ${Y.s[id] ?? 0}`,
          side: price(sp.price), disabled: locked || Y.c < sp.price,
          label: locked ? `${sp.name}: unlocks at level ${sp.lv}` : `Buy a ${sp.name} seed for ${sp.price} coins. You have ${Y.s[id] ?? 0}.`,
          onClick: buy(sp.price, () => {
            Y.s[id] = (Y.s[id] ?? 0) + 1;
            toko.ui.toast(`1 ${sp.name} seed bought.`);
          }, id),
        });
        button.classList.toggle("locked", locked);
        button.dataset.id = id;
        return button;
      });
    }
    const place = nextPlace(Y, hostsOf(env.layout()));
    const bed = row({
      icon: iconOf("bed", "", dark()), name: "Open a bed", sub: place ? "The next free place" : "All the places are open",
      side: price(bedPrice(Y)), disabled: !place || Y.c < bedPrice(Y), label: `Open a bed for ${bedPrice(Y)} coins`,
      onClick: () => {
        openBed(place);
        toko.ui.toast("Bed opened.");
        showHud();
        render("bed");
      },
    });
    bed.dataset.id = "bed";
    // Lot G5: the Big can holds 3 more units of water a level (3 levels).
    const bc = Y.bc;
    const full = bc >= BIG_CAN.length;
    const cost = BIG_CAN[bc];
    const big = row({
      icon: iconOf("can", "", dark()), name: `Big can · level ${bc} of ${BIG_CAN.length}`,
      sub: full ? `${canMax(Y)} units of water` : `Next: ${canMax(Y) + 3} units of water`, side: full ? el("span", "tk-count", "Max") : price(cost),
      disabled: full || Y.c < cost, label: full ? `Big can: level ${bc}, the highest. ${canMax(Y)} units of water.` : `Buy the Big can level ${bc + 1} for ${cost} coins: ${canMax(Y) + 3} units of water.`,
      onClick: buy(cost, () => {
        Y.bc++;
        toko.ui.toast(`Big can: level ${Y.bc}. It holds ${canMax(Y)} units of water.`);
      }, "can"),
    });
    big.dataset.id = "can";
    return [bed, big, ...Object.keys(DECOR).map((id) => {
      const item = DECOR[id];
      const owned = Y.d.includes(id);
      const button = row({
        icon: iconOf("decor", id, dark()), name: item.name, sub: item.note ?? (owned ? "In the yard" : "A decoration for the yard"),
        side: owned ? el("span", "tk-count", "Owned") : price(item.price), disabled: owned || Y.c < item.price,
        label: owned ? `${item.name}: owned` : `Buy the ${item.name} for ${item.price} coins`,
        onClick: buy(item.price, () => {
          Y.d.push(id);
          pops.set(`d:${id}`, clock);
          toko.ui.toast(`${item.name} placed in the yard.`);
        }, id),
      });
      button.dataset.id = id;
      return button;
    })];
  });
  function render(focusId = null) {
    coins.n.textContent = String(Y.c);
    coins.setAttribute("aria-label", plural(Y.c, "coin"));
    t.show(t.tab, focusId);
  }
  render();
  node.append(head, t.tabs, t.panel);
  show(h, node, "Garden shed");
  t.buttons[0].focus();
}

// The journal (a click on the HUD): Today, Garden and Achievements, in a popover under the HUD.
let journal = null;
const workText = (sec) => {
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
};
// A list of rows: a label and a value.
function facts(list) {
  const node = el("dl", "facts");
  for (const [name, value] of list) node.append(el("dt", "", name), el("dd", "", String(value)));
  return node;
}
function openJournal() {
  pop?.close();
  journal?.close();
  const node = el("div", "yard-pop journal");
  const head = el("div", "yard-head");
  head.append(el("h3", "", "Journal"));
  const t = tabbed("yard-journal", "Journal", ["Today", "Garden", "Achievements"], (tab) => {
    if (tab === 0) {
      const streak = streakOf(Y);
      return [
        el("p", "lead", Y.day.wk >= 60 ? `Your agents worked ${workText(Y.day.wk)} today.` : "Your agents did not work yet today."),
        facts([
          ["Tasks done", Y.day.crates], ["Harvests", Y.day.harvests], ["Zombies down", Y.day.zombies], ["Coins earned", Y.day.coins],
          ["Best raid grade", Y.day.rg || "No raid yet"],
        ]),
        el("p", "hint", streak >= 2 ? `Streak: ${streak} days with a crate. Open a crate each day to keep it.` : "Open a crate each day: from 2 days, a flame shows your streak in the HUD."),
      ];
    }
    if (tab === 1) {
      const bar = el("div", "xp");
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-label", `Level ${Y.lv}`);
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(need(Y.lv)));
      bar.setAttribute("aria-valuenow", String(Y.xp));
      bar.style.setProperty("--k", String(Y.xp / need(Y.lv)));
      const stages = STAGES.map((name, s) => [name, Y.beds.filter((bed) => bed.p && stageOf(bed.g) === s).length]);
      const bonus = Math.min(50, Math.floor(beauty(Y) / 10));
      const decor = el("div", "decor");
      decor.append(...Y.d.map((id) => {
        const icon = iconOf("decor", id, dark());
        icon.title = DECOR[id].name;
        return icon;
      }));
      return [
        el("p", "lead", `Level ${Y.lv}: ${Y.xp} of ${need(Y.lv)} xp`), bar,
        facts([["Beauty", `${beauty(Y)} (+${bonus} % coins in crates)`], ["Best raid", Y.rg ? `${Y.rg}, score ${Y.rb}` : "No raid yet"]]),
        el("p", "lead", `Plants: ${Y.beds.filter((bed) => bed.p).length} in ${plural(Y.beds.length, "bed")}`),
        facts(stages),
        el("p", "lead", `Decorations: ${Y.d.length} of ${Object.keys(DECOR).length}`),
        Y.d.length ? decor : el("p", "hint", "No decoration yet. Buy them in the garden shed."),
      ];
    }
    const grid = el("ul", "badges");
    grid.append(...ACH.map((a) => {
      const got = Y.ach.includes(a.id);
      const item = el("li", got ? "" : "locked");
      const text = el("span", "tk-name");
      text.append(el("span", "", a.name), el("span", "sub", a.rule));
      item.append(badgeOf(a.id, dark()), text);
      item.setAttribute("aria-label", `${a.name}: ${got ? "done" : "locked"}. ${a.rule}`);
      return item;
    }));
    return [el("p", "lead", `${Y.ach.length} of ${ACH.length} achievements`), grid];
  });
  t.show(0);
  node.append(head, t.tabs, t.panel);
  const open = hud["hud-open"];
  journal = toko.ui.popover(open, node, { placement: "bottom", onClose: () => (journal = null) });
  journal.el.setAttribute("aria-label", "Journal");
  t.buttons[0].focus();
  return journal;
}

// A new achievement: a toast with its badge. quiet: no toast (the achievements of an old save at the start).
function award(quiet = false) {
  for (const a of achieve(Y)) {
    dirty = true;
    if (quiet) continue;
    const node = toko.ui.toast(`Achievement: ${a.name}. ${a.rule}`);
    node.classList.add("yard-toast");
    node.prepend(badgeOf(a.id, dark()));
  }
}

function ago(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "Done just now";
  if (min < 60) return `Done ${min} min ago`;
  if (min < 48 * 60) return `Done ${plural(Math.floor(min / 60), "hour")} ago`;
  return `Done ${plural(Math.floor(min / 1440), "day")} ago`;
}

// Click a crate: it opens. Its loot goes to the HUD, and a popover shows the task, the loot and "Read".
function openCrate(h) {
  const cr = h.cr;
  const loot = lootOf(Y, cr);
  takeLoot(Y, loot).forEach(levelUp);
  Y.cr = Y.cr.filter((item) => item !== cr);
  spots.delete(cr.id);
  dirty = true;
  if (!cr.m) crateOpened();
  const seeds = Object.values(loot.seeds).reduce((sum, n) => sum + n, 0);
  fx.push({ k: "lid", x: h.px, y: h.py, col: cr.col, t0: clock, dur: 0.8 });
  fly(h.px, h.py - 20, { coin: Math.min(3, Math.max(1, Math.round(loot.coins / 10))), seed: Math.min(2, seeds) }, 0.15);
  showHud();

  const node = el("div", "yard-pop crate-pop");
  node.style.setProperty("--agent", cr.col);
  const head = el("div", "yard-head");
  head.append(el("span", "stripe"), el("h3", "", cr.ti || "Task done"));
  const things = Object.entries(loot.seeds).map(([id, n]) => `${n} ${SPECIES[id].name} seed${n === 1 ? "" : "s"}`);
  const lootLine = el("p", "loot", [...things, plural(loot.coins, "coin")].join(", "));
  if (cr.m) {
    node.append(head, el("p", "meta", `Medal crate · ${ago(Date.now() - cr.at).replace("Done", "Won")}`), lootLine);
    show(h, node, "Medal crate");
    return;
  }
  const read = el("button", "btn primary", "Read");
  read.type = "button";
  const p = env.people.get(cr.a);
  read.disabled = !cr.cid && !p;
  read.title = cr.cid ? "Open this conversation in the chat panel" : p ? `Open the chat with ${cr.n}` : "This task has no conversation.";
  read.addEventListener("click", () => {
    pop?.close();
    if (!cr.cid) return openChat(cr.a);
    const t = threads.find((item) => item.rootCardId === cr.cid) ?? { rootCardId: cr.cid, leafCardId: cr.cid, agent: target(cr.a), agentLabel: cr.n };
    openThread(t, cr.n);
  });
  const actions = el("div", "actions");
  actions.append(read);
  node.append(
    head, el("p", "meta", `${cr.n} · ${ago(Date.now() - cr.at)}`),
    ...(loot.first ? [el("p", "first", "First task of the day: double coins.")] : []),
    lootLine, actions,
  );
  show(h, node, `Crate from ${cr.n}`);
  read.focus();
}
