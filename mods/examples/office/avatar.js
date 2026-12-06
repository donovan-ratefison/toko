// Office: "You", the avatar of the human in The Yard. It comes out of the glass doors of the lobby of this computer and
// moves with the movement keys (by their place on the keyboard: W A S D, or Z Q S D on an AZERTY keyboard, and the
// arrows). In a raid (lot G4) it fires at the cursor while the left button is down, and throws a bubble bomb (Space or
// the middle button); a zombie that touches it knocks it down for a short time: it never dies. The Armory of the shed
// makes it better (gear). Out of a raid (lot G5) it does the garden work: it walks to a point (goal), then does a short
// action (act: water, harvest, kneel, open, fill). raid.js starts it, steps it and stops it, and gives it the zombies
// (initAvatar); garden.js sends it out and gives it the garden work; raid-draw.js draws it.

import { openDoor } from "./people.js";
import { zombieBox } from "./raid-draw.js";
import { roomId, SCALE as S, YARD_DEPTH } from "./world.js";
import { BED, YARD } from "./yard-draw.js";

// The movement keys by event.code: the same place on all the keyboards.
export const PAD = {
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
};
export const REACH = 420; // wu: a shot hits the first zombie on its line within this.
export const RELOAD_S = 1.2;
export const BOMB = { reach: 360, flight: 0.6, pop: 0.8, stun: 2 };
const DOOR_S = 0.35;
const STEP_OUT = 110; // wu: the walk from the glass doors down to the lawn at the start.
const DOWN_S = { brute: 4, other: 2.5 }; // A knock down.
const BLINK_S = 1.5; // After a knock down: no new knock.
const TOUCH = { brute: 42, other: 30 }; // wu between the feet of a zombie and the feet of the avatar.
const LURE = 140; // wu: a walking zombie this near goes for the avatar.
const COMBO_S = 2;
const MUZZLE = [31 * S, 95]; // The end of the blaster from the feet, as for a soldier.
const SLOW = 0.65; // On an open bed.

// The Armory: 5 upgrades of 5 levels. ar: the levels, saved in yard.ar.
export const ARMORY = [
  { id: "blaster", name: "Blaster", what: (n) => `${4 + n} shots per second` },
  { id: "magazine", name: "Magazine", what: (n) => `${8 + 3 * n} shots, then a reload` },
  { id: "bomb", name: "Bubble bomb", what: (n) => `Ready every ${8 - n} s, splash ${90 + 10 * n}` },
  { id: "boots", name: "Boots", what: (n) => `Speed ${180 + 12 * n}` },
  { id: "training", name: "Soldier training", what: (n) => (n ? `Soldiers fire ${10 * n} % faster` : "Soldiers fire at the base speed") },
];
export const ARMORY_PRICES = [150, 400, 900, 1800, 3500];
export const gear = (ar = [0, 0, 0, 0, 0]) => ({
  rate: 4 + ar[0], mag: 8 + 3 * ar[1], cool: 8 - ar[2], radius: 90 + 10 * ar[2], speed: 180 + 12 * ar[3], train: 1 + 0.1 * ar[4],
});

let G = null; // From raid.js: { game (yard.js), foes, shots, hurt(z, by, n), fired(), paused(), live() }.
let A = null; // The avatar, or null when it is inside.
export const avatar = () => A;
export const avatarOut = () => Boolean(A) && (A.phase === "door" || A.phase === "out");
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const active = () => avatarOut() && G.live() && !G.paused(); // A raid goes on: the blaster and the bombs work.
const myGear = () => gear(G.game.state().ar);

export function initAvatar(raid) {
  G = raid;
  // Space throws a bubble bomb, R reloads: only during a raid, and not in a text field, a popover or the chat panel.
  document.addEventListener("keydown", (event) => {
    if (!active() || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false']), .tk-pop, #chat")) return;
    const key = event.key?.toLowerCase();
    if (key === " ") throwBomb();
    else if (key === "r") reload();
    else return;
    event.preventDefault();
  });
}

// The counts of one raid.
const fresh = () => ({ shots: 0, hits: 0, knocks: 0, mine: 0, combo: 0, last: -Infinity, bombs: [], hold: false, pull: false });

// The avatar at the glass doors of the lobby of this computer, before it comes out.
function born() {
  const b = G.game.env.layout().buildings[0];
  const door = YARD.of(b).door;
  return { x: door.x, y: door.y + 4, dir: 1, stride: 0, walk: false, phase: "door", alpha: 0, lobby: roomId(null, b.host), aim: null, screen: null, t: 0, kick: 0 };
}
const ready = () => {
  const g = myGear();
  return { ...fresh(), mag: g.mag, magMax: g.mag, reload: 0, cool: 0, bomb: 0, bombMax: g.cool, down: 0, downMax: 0, blink: 0, goal: null, act: null };
};

// A raid starts: the avatar comes out of the glass doors of the lobby of this computer (or turns back if it walks in).
// garden: it was out for the garden work before the raid, so it stays out after the raid.
export function startAvatar() {
  const garden = Boolean(A && (A.phase === "out" || A.phase === "door"));
  if (A && A.phase !== "enter") Object.assign(A, { phase: "out", alpha: 1 });
  else A = born();
  Object.assign(A, ready(), { garden });
}

// The raid ends: the avatar walks back in by the glass doors, or stays out when it was out before the raid.
export function homeAvatar() {
  if (!A) return;
  if (A.garden) Object.assign(A, { phase: "out", alpha: 1, hold: false, down: 0, blink: 0 });
  else Object.assign(A, { phase: A.phase === "door" ? "enter" : "back", hold: false, down: 0, blink: 0 });
}

// Out of a raid (lot G5): G, the HUD button "Go out" or a click on a thing of the garden. The avatar comes out of the
// glass doors (or turns back if it walks in).
export function goOut() {
  if (!A || A.phase === "enter") A = Object.assign(born(), ready());
  else if (A.phase === "back") A.phase = "out";
  A.garden = true;
}

// G again, or a walk into the glass doors: the avatar walks back in.
export function goIn() {
  if (!A || A.phase === "back" || A.phase === "enter") return;
  Object.assign(A, { phase: A.phase === "door" ? "enter" : "back", goal: null, act: null, garden: false });
}

// A walk to the point x, y of the lawn (inside the bounds of the yard), then the function then (on the arrival).
export function walkAvatar(x, y, then = null) {
  if (!A) return null;
  const { x1 } = G.game.env.layout().bounds;
  A.goal = { x: clamp(x, 24, x1 - 24), y: clamp(y, 16, YARD_DEPTH - 6), then };
  if (A.act?.k === "kneel") A.act = null;
  return A.goal;
}

// A short action of the garden: k (water, harvest, open, fill: dur s; kneel: until the avatar moves), facing the point
// x. done: called at the end.
export function busy(k, dur, x, more = {}, done = null) {
  if (!A) return;
  if (Math.abs(x - A.x) > 2) A.dir = Math.sign(x - A.x);
  A.goal = null;
  A.act = { k, t: 0, dur, ...more, done };
}

// The game turns off, or calm turns on: the avatar is inside at once.
export function dropAvatar() {
  A = null;
}

// The pointer: a world point to aim at (null: keep the last one), and its screen point for the crosshair (null: no
// crosshair, the pointer is not on the yard).
export function aimAvatar(world, screen) {
  if (!A) return;
  if (world) A.aim = { x: world.x, y: world.y };
  A.screen = screen ? { x: screen.x, y: screen.y } : null;
}

// The left button: down fires (one shot at least, also for a quick click), up stops.
export function pullTrigger(on) {
  if (!A) return;
  A.hold = on;
  if (on) A.pull = true;
}

export function reload() {
  if (!active() || A.reload > 0 || A.mag >= myGear().mag) return;
  A.reload = RELOAD_S;
}

// A bubble bomb at the cursor (at most BOMB.reach from the avatar), in an arc of BOMB.flight s. Gives true when it goes.
export function throwBomb() {
  if (!active() || A.down > 0 || A.bomb > 0) return false;
  const g = myGear();
  const to = A.aim ?? { x: A.x + A.dir * 200, y: A.y };
  let dx = to.x - A.x;
  let dy = to.y - A.y;
  const d = Math.hypot(dx, dy);
  if (d > BOMB.reach) {
    dx *= BOMB.reach / d;
    dy *= BOMB.reach / d;
  }
  A.dir = Math.sign(dx) || A.dir;
  A.bomb = A.bombMax = g.cool;
  A.bombs.push({ x0: A.x + A.dir * 18, y0: A.y - 100, x1: A.x + dx, y1: clamp(A.y + dy, 0, YARD_DEPTH + 30), t: 0, r: g.radius, popped: false, ...BOMB });
  return true;
}

// A zombie down by the avatar: the combo goes up when the last one fell less than 2 s ago (at most x5). Gives it.
export function comboUp() {
  if (!A) return 1;
  A.combo = A.t - A.last <= COMBO_S ? Math.min(5, A.combo + 1) : 1;
  A.last = A.t;
  A.mine++;
  return A.combo;
}
// The combo that shows: 2 and more, until 2 s after the last zombie down.
export const comboNow = () => (A && A.combo >= 2 && A.t - A.last <= COMBO_S ? A.combo : 0);

// A walking zombie near the avatar goes for it (when the avatar can be knocked down). Gives the point, or null.
export function lure(z) {
  if (!A || A.phase !== "out" || A.down > 0 || A.blink > 0) return null;
  return Math.hypot(z.x - A.x, z.y - A.y) <= LURE ? A : null;
}

// One frame. frozen: a pause, nothing moves.
export function stepAvatar(dt, frozen) {
  if (!A || frozen) return;
  A.t += dt;
  A.walk = false;
  A.kick = Math.max(0, A.kick - dt * 6);
  stepBombs(dt);
  // Out of the glass doors: it fades in and walks a few steps down to the lawn.
  if (A.phase === "door") {
    openDoor(A.lobby);
    A.alpha = Math.min(1, A.alpha + dt / DOOR_S);
    const door = YARD.of(G.game.env.layout().buildings[0]).door;
    if (walkTo(door.x, door.y + STEP_OUT, myGear().speed, dt) && A.alpha >= 1) A.phase = "out";
    return;
  }
  if (A.phase === "back") {
    const door = YARD.of(G.game.env.layout().buildings[0]).door;
    if (walkTo(door.x, door.y + 4, myGear().speed, dt)) A.phase = "enter";
    return;
  }
  if (A.phase === "enter") {
    openDoor(A.lobby);
    A.alpha -= dt / DOOR_S;
    if (A.alpha <= 0 && !A.bombs.length) A = null;
    return;
  }
  const g = myGear();
  A.cool -= dt;
  A.bomb = Math.max(0, A.bomb - dt);
  if (A.reload > 0 && (A.reload -= dt) <= 0) {
    A.reload = 0;
    A.mag = A.magMax = g.mag;
  }
  if (A.down > 0) {
    if ((A.down -= dt) <= 0) {
      A.down = 0;
      A.blink = BLINK_S;
    }
  } else {
    A.blink = Math.max(0, A.blink - dt);
    // A short action of the garden holds the avatar; the keys stop a kneel, a walk to a goal, or move it.
    if (A.act && A.act.k !== "kneel") {
      if ((A.act.t += dt) >= A.act.dur) {
        const done = A.act.done;
        A.act = null;
        done?.();
      }
    } else if (move(dt, g)) {
      A.goal = null;
      A.act = null;
    } else if (A.goal && walkTo(A.goal.x, A.goal.y, g.speed * (onBed() ? SLOW : 1), dt)) {
      const then = A.goal.then;
      A.goal = null;
      then?.();
    }
    if (G.live() && A.aim && Math.abs(A.aim.x - A.x) > 4) A.dir = Math.sign(A.aim.x - A.x);
    if (A.hold || A.pull) fire(g);
  }
  A.pull = false;
  touch();
}

function walkTo(x, y, speed, dt) {
  const dx = x - A.x;
  const dy = y - A.y;
  const d = Math.hypot(dx, dy);
  const move = speed * dt;
  if (Math.abs(dx) > 0.5) A.dir = Math.sign(dx);
  A.walk = true;
  A.stride += Math.min(move, d);
  if (d <= move) {
    A.x = x;
    A.y = y;
    return true;
  }
  A.x += (dx / d) * move;
  A.y += (dy / d) * move;
  return false;
}

// The movement keys that are down: on the lawn, inside the bounds of the yard (never in a building, above the ground
// line), a little slower on an open bed. Out of a raid, a walk up into the glass doors goes in. Gives true when it moves.
function move(dt, g) {
  let dx = 0;
  let dy = 0;
  for (const code of G.game.env.held) {
    dx += PAD[code]?.[0] ?? 0;
    dy += PAD[code]?.[1] ?? 0;
  }
  if (!dx && !dy) return false;
  if (dx) A.dir = Math.sign(dx);
  const speed = g.speed * (onBed() ? SLOW : 1);
  const step = (speed * dt) / Math.hypot(dx, dy);
  const { x1 } = G.game.env.layout().bounds;
  A.x = clamp(A.x + dx * step, 24, x1 - 24);
  A.y = clamp(A.y + dy * step, 16, YARD_DEPTH - 6);
  A.stride += speed * dt;
  A.walk = true;
  const door = YARD.of(G.game.env.layout().buildings[0]).door;
  if (!G.live() && dy < 0 && A.y <= 16 && Math.abs(A.x - door.x) < 50) goIn();
  return true;
}

function onBed() {
  const y = G.game.state();
  for (const b of G.game.env.layout().buildings) {
    const geo = YARD.of(b);
    for (const place of geo.beds) {
      if (A.x < place.x || A.x > place.x + BED.w || A.y < place.y || A.y > place.y + BED.h) continue;
      if (y.beds.some((bed) => bed.b === b.host && bed.i === place.i)) return true;
    }
  }
  return false;
}

// A shot: a tracer from the blaster toward the cursor; it hits the first zombie on the line within REACH.
function fire(g) {
  if (A.reload > 0 || A.cool > 0) return;
  if (A.mag <= 0) return reload();
  A.cool = (A.cool > -0.05 ? A.cool : 0) + 1 / g.rate; // The part of a frame carries over: the rate does not depend on the fps.
  A.mag--;
  A.shots++;
  A.kick = 1;
  const x0 = A.x + A.dir * MUZZLE[0];
  const y0 = A.y - MUZZLE[1];
  const aim = A.aim ?? { x: x0 + A.dir * 100, y: y0 };
  const d = Math.hypot(aim.x - x0, aim.y - y0);
  const ux = d > 1 ? (aim.x - x0) / d : A.dir;
  const uy = d > 1 ? (aim.y - y0) / d : 0;
  let best = null;
  let far = REACH;
  for (const z of G.foes) {
    if (z.down !== null || z.phase === "lurk") continue;
    const t = enter(x0, y0, ux, uy, zombieBox(z));
    if (t !== null && t < far) {
      far = t;
      best = z;
    }
  }
  G.shots.push({ x0, y0, x1: x0 + ux * far, y1: y0 + uy * far, t0: G.game.clock(), you: true });
  if (best) {
    A.hits++;
    G.hurt(best, "you", 1);
  }
  if (!A.mag) A.reload = RELOAD_S;
  G.fired();
}

// The distance along the ray x0, y0 + t * (ux, uy) where it enters the box, or null (slab method).
export function enter(x0, y0, ux, uy, box) {
  let t0 = 0;
  let t1 = Infinity;
  for (const [p, u, lo, hi] of [[x0, ux, box.x0, box.x1], [y0, uy, box.y0, box.y1]]) {
    if (Math.abs(u) < 1e-9) {
      if (p < lo || p > hi) return null;
      continue;
    }
    let a = (lo - p) / u;
    let b = (hi - p) / u;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

// The bombs fly in an arc, then pop: every zombie within the radius falls; a brute loses 1 hit and is stunned.
function stepBombs(dt) {
  for (let i = A.bombs.length - 1; i >= 0; i--) {
    const b = A.bombs[i];
    b.t += dt;
    if (!b.popped && b.t >= BOMB.flight) {
      b.popped = true;
      for (const z of G.foes) {
        if (z.down !== null || z.phase === "lurk" || Math.hypot(z.x - b.x1, z.y - 40 - b.y1) > b.r) continue;
        if (z.kind === "brute") {
          G.hurt(z, "you", 1);
          if (z.down === null) z.stun = BOMB.stun;
        } else G.hurt(z, "you", z.hp);
      }
    }
    if (b.t >= BOMB.flight + BOMB.pop) A.bombs.splice(i, 1);
  }
}

// A zombie that touches the avatar knocks it down (not during the blink after a knock down).
function touch() {
  if (A.phase !== "out" || A.down > 0 || A.blink > 0) return;
  for (const z of G.foes) {
    if (z.down !== null || z.phase === "lurk" || z.stun > 0) continue;
    const big = z.kind === "brute";
    if (Math.abs(z.x - A.x) > (big ? TOUCH.brute : TOUCH.other) || Math.abs(z.y - A.y) > 24) continue;
    A.down = A.downMax = big ? DOWN_S.brute : DOWN_S.other;
    A.knocks++;
    return;
  }
}
