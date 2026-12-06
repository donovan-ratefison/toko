// Office: the life of the people, and their drawing out of the desk (draw.js draws the desk poses with desk()).
// main.js gives each person a goal: the pose and the spot of its state. A person with a new goal stands up, walks
// to the new spot (side view, it faces the walk direction) and takes the pose. A new agent comes in by the door of
// its room, a gone agent walks out by it. With calm (reduce motion) a person does not walk: it fades out and in at
// the new spot.
// A trip is a list of steps: up, walk, door, wave, stretch, take, hold, down, fade, jump, out. A walk keeps the x of
// the person relative to its room (bx), so a new layout does not move a walking person to a wrong place.
// The Yard (raid.js) sends a resting person out: it walks out by the door of its room (goOut), is away while its
// soldier or gardener is on the lawn (outdoors), then comes in again by the same door (comeBack).

import { SCALE as S } from "./world.js";
import { blob, box, bubble, c, cluster, dot, eve, grow, ink, limb, mix, paint, shadow, shrink, TAU, text, TEXT, TROUSERS, v } from "./draw.js";

const SKIN = ["#f6d7c3", "#eec1a2", "#dca47c", "#bf805a", "#93603f", "#6d4532"];
const HAIR = ["#2f2a2a", "#5a3a26", "#8a5a33", "#d1a35e", "#b5523b"];
const SHOE = "#3a3f4b";
export const SPEED = 110; // wu per second.
const STEP_S = { up: 0.4, down: 0.4, wave: 1.2, stretch: 1, take: 0.7, door: 0.6, fade: 0.15 };
const HOME_S = 10; // Send home: the most time to wait for Toko.
const DONE_S = 3; // agent.done this long before a state change still gives a stretch.
const AJAR = 0.4; // The open part of a door that waits for a new agent (main.js hiring).

let clock = 0; // Seconds, from the frames.
let calm = false;
const doors = new Map(); // Room id -> { k: 0 shut to 1 open, want: a person needs it open in this frame }.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smooth = (k) => k * k * (3 - 2 * k);
const walkTo = (to) => ({ type: "walk", to });
const here = (p) => ({ x: p.room.x + p.bx, y: p.room.base });

// The open part of the door of a room, from 0 to 1.
export const doorOpen = (id) => smooth(doors.get(id)?.k ?? 0);

// The x of a target of a walk, relative to the room: the door, the task shelf, or the spot of the goal.
function goalX(p, to) {
  const r = p.room;
  if (to === "door") return r.spots.door.x - r.x;
  if (to === "shelf") return r.spots.shelf.x - r.x;
  return p.goal.spot.x - r.x;
}

// The person shows in the pose of its goal.
function land(p) {
  Object.assign(p, { pose: p.goal.pose, spot: p.goal.spot, rx: p.goal.spot.x - p.room.x, rid: p.room.id });
}
function settle(p) {
  land(p);
  Object.assign(p, { trip: null, carry: null, fetch: false, alpha: 1 });
}

// The stops and the walk to the goal of a standing person: a stretch after agent.done, the shelf after a queued
// send started (the person takes a folder), then the spot and the pose.
function plan(p) {
  const trip = [];
  if (clock - (p.doneAt ?? -Infinity) < DONE_S) trip.push({ type: "stretch" });
  p.doneAt = null;
  if (p.fetch) {
    trip.push(walkTo("shelf"), { type: "take" });
    p.carry = "fetch"; // The folder stays on the shelf until the person takes it.
  }
  p.fetch = false;
  trip.push(walkTo("spot"), { type: "down" });
  return trip;
}

// The person gets up where it is (if it sits or lies), then does the steps.
function rise(p, steps) {
  if (p.pose === "walk") return void (p.trip = steps);
  Object.assign(p, { pose: "walk", bx: p.rx, alpha: 1 });
  p.spot = here(p);
  p.trip = [{ type: "up" }, ...steps];
}

// The goal of the person changed (main.js place). A new person after the first agents list comes in by the door; at
// the first list it shows at its spot at once.
export function aim(p) {
  if (p.leaving || p.outing) return;
  if (!p.spot) return p.fresh ? enter(p) : settle(p);
  if (p.room.id !== p.rid) return settle(p); // Another project: no walk between the rooms.
  if (p.trip) {
    // A queued send started during a trip: the trip goes by the shelf.
    if (p.fetch && !calm && !p.carry) {
      const head = ["up", "stretch", "door"].includes(p.trip[0].type) ? [p.trip[0]] : [];
      p.trip = [...head, ...plan(p)];
    }
    return;
  }
  const moved = p.pose !== p.goal.pose || Math.abs(p.rx - (p.goal.spot.x - p.room.x)) > 1;
  if (calm || !(moved || p.fetch)) {
    p.fetch = false;
    if (!moved) p.spot = p.goal.spot; // The same place, maybe in a new layout.
    else p.trip = [{ type: "fade", to: 0 }, { type: "jump" }, { type: "fade", to: 1 }];
    return;
  }
  rise(p, plan(p));
}

function enter(p) {
  p.rid = p.room.id;
  if (calm) {
    land(p);
    p.alpha = 0;
    p.trip = [{ type: "fade", to: 1 }];
    return;
  }
  Object.assign(p, { pose: "walk", bx: goalX(p, "door"), dir: 1, alpha: 0 });
  p.spot = here(p);
  p.trip = [{ type: "door", in: true }, ...plan(p)];
}

// The Yard: the person walks out by the door of its room, then is away (draw.js does not draw it in its room).
export function goOut(p) {
  if (p.leaving || p.outing) return;
  Object.assign(p, { outing: true, fetch: false, carry: null });
  if (calm) p.trip = [{ type: "fade", to: 0 }, { type: "away" }];
  else rise(p, [walkTo("door"), { type: "door", in: false }, { type: "away" }]);
}

// The person comes back from the lawn: in by the door of its room, then to its spot. A person on its way out turns
// back.
export function comeBack(p) {
  if (!p.outing) return;
  const away = p.away;
  Object.assign(p, { outing: false, away: false });
  if (p.leaving) return;
  if (away) return enter(p);
  p.alpha = 1;
  const head = p.trip?.[0]?.type === "up" ? [p.trip[0]] : [];
  p.trip = [...head, ...plan(p)];
}

// The agent is not in the list any more: the person walks out by the door, then goes (hooks.out).
export function leave(p) {
  if (p.home) return void (p.home.gone = true);
  if (p.leaving) return;
  Object.assign(p, { leaving: true, fetch: false, carry: null });
  if (calm) p.trip = [{ type: "fade", to: 0 }, { type: "out" }];
  else rise(p, [walkTo("door"), { type: "door", in: false }, { type: "out" }]);
}

// The agent is in the list again before the person went out: it goes back to its spot.
export function stay(p) {
  p.leaving = false;
  p.trip = calm ? [{ type: "fade", to: 1 }] : null;
  if (!calm) p.alpha = 1;
}

// Send home: the person stands, waves once and walks to the door while Toko closes the pane. main.js sets done of
// the answer: true, or an error. Done: it goes out by the door. An error, or no answer in HOME_S: it walks back to
// its spot and hooks.fail shows the error.
export function goHome(p) {
  if (p.away) p.alpha = 1;
  Object.assign(p, { leaving: true, fetch: false, carry: null, outing: false, away: false });
  p.home = { start: clock, done: null, gone: false };
  if (calm) p.trip = [{ type: "fade", to: 0 }, { type: "hold" }, { type: "out" }];
  else rise(p, [{ type: "wave" }, walkTo("door"), { type: "hold" }, { type: "door", in: false }, { type: "out" }]);
  return p.home;
}

// agent.done: the person stretches the arms up once before it walks to the lounge. The event can come before or
// after the state change.
export function stretch(p) {
  if (calm || p.leaving) return;
  p.doneAt = clock;
  if (!p.trip || p.pose !== "walk" || p.trip.some((s) => s.type === "stretch")) return;
  p.trip.splice(p.trip[0].type === "up" ? 1 : 0, 0, { type: "stretch" });
  p.doneAt = null;
}

// One frame of all the people. hooks: { out(p): the person went out, fail(p, error): Send home did not work }.
// ajar: the ids of the rooms whose door stays a little open (a new agent is on its way).
export function stepPeople(list, dt, isCalm, hooks, ajar = new Set()) {
  clock += dt;
  calm = isCalm;
  for (const id of ajar) if (!doors.has(id)) doors.set(id, { k: 0 });
  for (const p of list) if (p.trip || p.home) stepOne(p, dt, hooks);
  for (const [id, d] of doors) {
    const goal = d.want ? 1 : ajar.has(id) ? AJAR : 0;
    d.k = d.k < goal ? Math.min(goal, d.k + dt * 4) : Math.max(goal, d.k - dt * 4);
    d.want = false; // A wish of the yard between two frames counts for the next frame.
    if (!d.k && !goal) doors.delete(id);
  }
}

export function openDoor(id) {
  if (!doors.has(id)) doors.set(id, { k: 0 });
  doors.get(id).want = true;
}

function stepOne(p, dt, hooks) {
  const home = p.home;
  if (home && home.done === null && clock - home.start > HOME_S) home.done = new Error("The agent did not stop in 10 s.");
  // After an error, the person first completes the stand-up and the wave.
  if (home?.done instanceof Error && !["up", "wave"].includes(p.trip?.[0]?.type)) {
    Object.assign(p, { home: null, leaving: false });
    p.trip = p.pose === "walk" ? plan(p) : [{ type: "fade", to: 1 }];
    hooks.fail(p, home.done);
  }
  const s = p.trip?.[0];
  if (!s) return;
  s.t = (s.t ?? 0) + dt;
  const next = () => p.trip.shift();
  if (s.type === "walk") {
    const d = goalX(p, s.to) - p.bx;
    const move = SPEED * (p.outing ? 2.6 : 1) * dt; // Out to the yard: it hurries.
    if (d) p.dir = Math.sign(d);
    p.stride = (p.stride ?? 0) + Math.min(move, Math.abs(d));
    if (Math.abs(d) <= move) {
      p.bx += d;
      next();
    } else p.bx += Math.sign(d) * move;
  } else if (s.type === "door") {
    openDoor(p.room.id);
    const k = clamp((s.t - 0.2) / 0.3, 0, 1);
    p.alpha = s.in ? k : 1 - k;
    if (s.t >= STEP_S.door) next();
  } else if (s.type === "take") {
    p.dir = -1; // The shelf is at the left of its spot.
    if (s.t >= STEP_S.take / 2) p.carry = "hold";
    if (s.t >= STEP_S.take) next();
  } else if (s.type === "hold") {
    if (home?.done === true || home?.gone) next();
  } else if (s.type === "fade") {
    p.alpha = clamp((p.alpha ?? 1) + ((s.to ? 1 : -1) * dt) / STEP_S.fade, 0, 1);
    if (p.alpha === s.to) next();
  } else if (s.type === "jump") {
    land(p);
    next();
  } else if (s.type === "out") {
    p.trip = null;
    return hooks.out(p);
  } else if (s.type === "away") {
    p.trip = null;
    p.away = true;
    return;
  } else if (s.type === "down") {
    if (s.t < STEP_S.down) return;
    // The goal moved while the person sat down: it walks again.
    if (Math.abs(goalX(p, "spot") - p.bx) > 1) p.trip = plan(p);
    else return settle(p);
  } else if (s.t >= STEP_S[s.type]) next(); // up, wave, stretch.
  if (p.trip && !p.trip.length) p.trip = null;
  if (p.pose === "walk") p.spot = here(p);
}

// Drawing of a person on its feet, at the size of the people (S). Origin: the feet, on the floor. A standing person
// has about 95 wu in the base drawing (143 wu in the world): the head, the shirt, the hair and the skin of the
// seated poses.

// A folder in the agent color, held in the hand at x, y.
function folder(p, x, y) {
  box(x - 4.5, y - 11, 9, 14, 1.5, eve(p.color));
  if (v.detail) box(x - 2.5, y - 7, 5, 5, 1, eve("#fffdf8"));
}

// Front view: stands up, sits down, waves, stretches, waits at the door.
function front(p, look, s) {
  const type = s?.type;
  const t = s?.t ?? 0;
  const br = breath(p, look);
  if (type === "up") c.scale(1, 0.72 + 0.28 * smooth(Math.min(1, t / STEP_S.up)));
  if (type === "down") c.scale(1, 1 - 0.28 * smooth(Math.min(1, t / STEP_S.down)));
  box(-10, -42, 8.5, 40, [2, 2, 3, 3], eve(TROUSERS));
  box(1.5, -42, 8.5, 40, [2, 2, 3, 3], eve(TROUSERS));
  c.beginPath();
  c.ellipse(-6.5, -2.5, 5.5, 2.6, 0, 0, TAU);
  c.ellipse(6.5, -2.5, 5.5, 2.6, 0, 0, TAU);
  paint(eve(SHOE));
  box(-3.5, -80 + br, 7, 9, 2, look.skin);
  box(-15, -74 + br, 30, 37, [10, 10, 4, 4], look.shirt);
  // The arms: [shoulder, elbow, hand], at rest along the body.
  let arms = [-1, 1].map((sx) => [[sx * 13, -69 + br], [sx * 17, -56], [sx * 19, -43]]);
  let closed = blinking(p);
  let mouth = "smile";
  if (type === "wave") {
    const a = Math.sin((t / STEP_S.wave) * TAU) * 0.45 - 0.1;
    arms[1] = [[13, -69 + br], [23, -82], [23 + Math.sin(a) * 16, -82 - Math.cos(a) * 16]];
  } else if (type === "stretch") {
    // Both arms go up over the head and down again, the eyes close.
    const k = Math.sin(Math.PI * Math.min(1, t / STEP_S.stretch));
    arms = [-1, 1].map((sx) => [[sx * 13, -69 + br], [sx * (17 + 3 * k), -56 - 36 * k], [sx * (19 - 10 * k), -43 - 69 * k]]);
    closed ||= k > 0.5;
    if (k > 0.5) mouth = "o";
  }
  headFront(0, -85 + br, look, { closed, mouth });
  for (const arm of arms) limb(arm, 6.5, look.shirt);
  const [lx, ly] = arms[0][2];
  if (p.carry === "hold") folder(p, lx - 2, ly + 2);
  dot(lx, ly, 3.3, look.skin);
  dot(arms[1][2][0], arms[1][2][1], 3.3, look.skin);
}

// Side view, facing the walk direction: walks (legs and arms swing, the body bobs) or takes a folder from the shelf.
// look.sit: sits on the grass, the knees up (the avatar of The Yard after a knock down). look.kneel: on one knee (it
// plants a seed). look.bend: 0 to 1, the upper body leans forward from the hips (it harvests, opens a crate, fills the
// can).
const LEGS = { sit: [[2, 1.6], [1.9, 1.5]], kneel: [[0.15, 1.75], [1.5, 1.5]] }; // [angle, bend] of the back and the front leg.
function side(p, look, s) {
  if (p.dir < 0) c.scale(-1, 1);
  if (look.sit) c.translate(0, 34);
  else if (look.kneel) c.translate(0, 20);
  const legs = LEGS[look.sit ? "sit" : look.kneel ? "kneel" : ""];
  const take = s.type === "take";
  const ph = ((p.stride ?? 0) / S) * 0.09; // About one stride per second.
  const sw = take ? 0 : Math.sin(ph) * 0.42;
  const drop = 38 * (1 - Math.cos(sw)); // A straight leg keeps its foot on the floor.
  const hip = [0, -40 + drop];
  const shoulder = [0, -67 + drop];
  const leg = (a, bend, color) => {
    const knee = [hip[0] + Math.sin(a) * 19, hip[1] + Math.cos(a) * 19];
    const foot = [knee[0] + Math.sin(a - bend) * 19, knee[1] + Math.cos(a - bend) * 19];
    limb([hip, knee, foot], 8, color);
    c.beginPath();
    c.ellipse(foot[0] + 3, foot[1] - 0.5, 5.5, 2.6, 0, 0, TAU);
    paint(eve(SHOE));
  };
  const arm = (a, color) => {
    const elbow = [shoulder[0] + Math.sin(a) * 13, shoulder[1] + Math.cos(a) * 13];
    const hand = [elbow[0] + Math.sin(a + 0.35) * 12, elbow[1] + Math.cos(a + 0.35) * 12];
    limb([shoulder, elbow, hand], 6, color);
    dot(hand[0], hand[1], 3.2, look.skin);
  };
  const bend = Math.cos(ph) * 0.8;
  const y = drop;
  // The upper body, turned forward from the hips by look.bend (the legs stay).
  const lean = (draw) => {
    if (!look.bend) return draw();
    c.save();
    c.translate(hip[0], hip[1]);
    c.rotate(look.bend * 0.6);
    c.translate(-hip[0], -hip[1]);
    draw();
    c.restore();
  };
  // The yard: a soldier holds a toy blaster in both hands (look.aim), a gardener a watering can (look.can).
  lean(() => {
    if (look.aim) limb([shoulder, [9, -60 + y], [19 - 3 * look.kick, -63 + y]], 6, mix(look.shirt, "#000000", 0.1));
    else arm(sw * 0.9, mix(look.shirt, "#000000", 0.1));
  });
  const still = take || look.still; // Standing still: straight legs.
  leg(legs ? legs[0][0] : -sw, legs ? legs[0][1] : still ? 0 : Math.max(0, -bend), mix(eve(TROUSERS), "#000000", 0.12));
  lean(() => {
    box(-3, -80 + drop, 6, 9, 2, look.skin);
    box(-9.5, -74 + drop, 19, 37, [8, 8, 4, 4], look.shirt);
    if (look.vest) {
      // The vest leaves the collar and the arms in the shirt color.
      box(-8, -70.5 + y, 16, 31, [5, 5, 3, 3], look.vest);
      box(1, -58 + y, 6, 6, 1.5, mix(look.vest, "#000000", 0.08));
    }
    if (look.tie) {
      // A dark tie at the front of the white shirt.
      box(5.6, -73 + y, 4, 4, 1.2, look.tie);
      c.beginPath();
      c.moveTo(6.4, -69.5 + y);
      c.lineTo(9.6, -52 + y);
      c.lineTo(7.4, -48.5 + y);
      c.lineTo(5.4, -69.5 + y);
      c.closePath();
      paint(look.tie);
    }
  });
  leg(legs ? legs[1][0] : sw, legs ? legs[1][1] : still ? 0 : Math.max(0, bend), eve(TROUSERS));
  lean(() => upper(p, look, s, { y, drop, shoulder, take, sw, arm }));
}

// The head, the hat and the front arm of side(), with what the hand holds.
function upper(p, look, s, { y, drop, shoulder, take, sw, arm }) {
  headSide(1, -85 + drop, look, blinking(p));
  if (look.hat) hat(look, -85 + y);
  if (look.phone) {
    // A headset: the band over the cap, a cup on the ear, a small microphone at the mouth.
    const dark = eve("#2f3446");
    limb([[-2.5, -84 + y], [-4.5, -93 + y], [-1, -99 + y]], 2.2, dark);
    dot(-2.5, -84 + y, 3.6, dark);
    limb([[-1.5, -81 + y], [5, -77 + y], [9, -78 + y]], 1.5, dark);
    blob(9.6, -78 + y, 1.9, dark);
  }
  if (look.aim) {
    const k = 3 * look.kick;
    box(2 - k, -67 + y, 23, 8, 3, look.gun);
    box(24 - k, -66 + y, 7, 6, 2, eve("#e8c45e"));
    box(8 - k, -60 + y, 5, 9, 2, look.gun);
    if (look.roll) {
      // A rolled-up sleeve: the forearm shows.
      limb([[5, -55 + y], [10 - k, -58 + y]], 5, look.skin);
      limb([shoulder, [5, -55 + y]], 6, look.shirt);
      box(2.6, -58 + y, 6, 5, 2, mix(look.shirt, "#000000", 0.07));
    } else limb([shoulder, [5, -55 + y], [10 - k, -58 + y]], 6, look.shirt);
    dot(10 - k, -58 + y, 3.2, look.skin);
    dot(19 - k, -63 + y, 3.2, look.skin);
  } else if (look.can) {
    limb([shoulder, [7, -55 + y], [13, -51 + y]], 6, look.shirt);
    can(13, -51 + y, look.pour, look.fill);
    dot(13, -51 + y, 3.2, look.skin);
  } else if (look.basket) {
    // A wicker basket (the avatar harvests); look.basket is the color of the crop in it, or true when it is empty.
    limb([shoulder, [6, -55 + y], [11, -50 + y]], 6, look.shirt);
    basket(11, -50 + y, look.basket);
    dot(11, -50 + y, 3.2, look.skin);
  } else if (take) {
    // The arm reaches up to the shelf and comes down with the folder.
    const k = Math.sin(Math.PI * Math.min(1, s.t / STEP_S.take));
    const elbow = [2 + 8 * k, -54 + drop - 24 * k];
    const hand = [4 + 13 * k, -42 + drop - 50 * k];
    limb([shoulder, elbow, hand], 6, look.shirt);
    if (p.carry === "hold") folder(p, hand[0], hand[1]);
    dot(hand[0], hand[1], 3.2, look.skin);
  } else if (p.carry === "hold") {
    // The folder against the chest.
    limb([shoulder, [3, -55 + drop], [10, -59 + drop]], 6, look.shirt);
    folder(p, 10, -57 + drop);
    dot(10, -59 + drop, 3.2, look.skin);
  } else arm(-sw * 0.9, look.shirt);
}

// A hat on a head seen from the side (headSide at x 1, y): an olive helmet, or a straw hat with a ribbon in the agent
// color.
function hat(look, y) {
  if (look.hat === "cap") {
    // A red cap with its brim to the front.
    const red = eve("#d9473f");
    c.beginPath();
    c.arc(1, y - 3, 11.2, Math.PI, TAU);
    c.closePath();
    paint(red);
    box(7, y - 5, 12, 3.6, 1.8, mix(red, "#000000", 0.14));
    blob(1, y - 14.4, 1.7, mix(red, "#ffffff", 0.3));
    return;
  }
  if (look.hat === "helmet") {
    const olive = eve("#7b8b4f");
    c.beginPath();
    c.arc(1, y - 2, 12.5, Math.PI, TAU);
    c.closePath();
    paint(olive);
    limb([[-12.5, y - 2], [15.5, y - 2]], 3, mix(olive, "#000000", 0.12));
    if (v.detail) blob(-3, y - 8, 2.2, "rgba(255, 255, 255, 0.25)");
    return;
  }
  const straw = eve("#ead08c");
  c.beginPath();
  c.ellipse(1, y - 6, 18, 3.6, 0, 0, TAU);
  paint(straw);
  box(-7.5, y - 18, 17, 12.5, [6, 6, 1, 1], straw);
  box(-7.5, y - 10, 17, 3.2, 1, look.shirt);
}

// A watering can held at its handle (hx, hy); pour tips it toward the front. fill (0 to 1): the water that it holds,
// a band of light blue on its side (the avatar of The Yard).
export function can(hx, hy, pour, fill) {
  c.save();
  c.translate(hx, hy);
  c.rotate(pour ? 0.55 : 0);
  const body = eve("#7cb9b0");
  limb([[10, 4], [19, -4]], 2.4, body);
  box(-3, -1, 14, 11, 3, body);
  if (fill !== undefined) {
    box(0, 1.5, 3.4, 7, 1.2, mix(body, "#000000", 0.18));
    if (fill > 0) box(0, 1.5 + 7 * (1 - fill), 3.4, 7 * fill, 1.2, eve("#cfe9ff"));
  }
  c.beginPath();
  c.arc(4, -1, 5, Math.PI, TAU);
  c.strokeStyle = ink(body);
  c.lineWidth = 1.6;
  c.stroke();
  c.restore();
}

// A wicker basket held at its handle (hx, hy), with a crop of the color crop in it (or empty: true).
function basket(hx, hy, crop) {
  const wicker = eve("#c9a26b");
  c.beginPath();
  c.arc(hx + 3, hy + 4, 6.5, Math.PI, TAU);
  c.strokeStyle = ink(wicker);
  c.lineWidth = 1.8;
  c.stroke();
  if (typeof crop === "string") {
    dot(hx, hy + 3.5, 3.4, crop);
    dot(hx + 5.5, hy + 3, 3.2, crop);
  }
  box(hx - 5, hy + 4, 16, 9, [2, 2, 5, 5], wicker);
  limb([[hx - 3.5, hy + 8], [hx + 9.5, hy + 8]], 1, mix(wicker, "#000000", 0.2));
}

// A person on the lawn of The Yard, side view, facing o.dir: a soldier (an olive helmet and vest over the shirt, a toy
// blaster) or a gardener (a straw hat, a watering can). The shirt, the skin and the hair stay the ones of the agent.
// The avatar of the human (gear "you", lot G4): the office manager, a white shirt with a rolled-up sleeve, a dark tie,
// a headset with a microphone, a red cap and a blue toy blaster; o.sit: it sits on the grass.
// o: { p, x, y, dir, stride, walk, gear: "helmet" | "hat" | "you", kick, pour, alpha, sit; for "you": armed, kneel, bend,
// basket, fill }.
export function outdoors(o) {
  const look = lookOf(o.p);
  if (o.gear === "helmet") Object.assign(look, { hat: "helmet", vest: eve("#8a9a5b"), aim: true, gun: eve("#5d6b45"), kick: o.kick ?? 0 });
  else if (o.gear === "you") {
    // In a raid the avatar holds its blaster; out of a raid (lot G5) its watering can or a basket.
    Object.assign(look, { hat: "cap", tie: eve("#2f3446"), phone: true, roll: true, sit: o.sit, kneel: o.kneel, bend: o.bend ?? 0 });
    if (o.armed) Object.assign(look, { aim: true, gun: eve("#4f7fc2"), kick: o.kick ?? 0 });
    else if (o.basket) look.basket = o.basket;
    else Object.assign(look, { can: true, pour: o.pour, fill: o.fill });
  } else Object.assign(look, { hat: "straw", can: true, pour: o.pour });
  look.still = !o.walk;
  c.save();
  c.globalAlpha = o.alpha;
  grow(o.x, o.y);
  shadow(0, 1, 16, 3);
  side({ h: o.p.h, dir: o.dir, stride: o.walk ? o.stride : 0 }, look, { type: "walk" });
  shrink();
  c.restore();
}

export function walker(p) {
  const s = p.trip?.[0];
  const look = lookOf(p);
  const { x, y: b } = p.spot;
  c.save();
  c.globalAlpha = p.alpha ?? 1;
  grow(x, b);
  shadow(0, 1, 16, 3);
  if (s?.type === "walk" || s?.type === "take") side(p, look, s);
  else front(p, look, s);
  shrink();
  c.restore();
  v.hits.push({ type: "person", p, x0: x - 16 * S, y0: b - 98 * S, x1: x + 16 * S, y1: b });
}

// The look of a person, from the hash of its name when main.js made the person (p.h): skin, hair style, hair color.
// A rename does not change p.h, so the person keeps its look.
export function lookOf(p) {
  const h = p.h;
  return {
    skin: eve(SKIN[h % SKIN.length]), hair: eve(HAIR[(h >> 4) % HAIR.length]), style: (h >> 8) % 4,
    shirt: eve(p.color), phase: (h % 1000) / 160,
  };
}

// Eyes blink every 3 to 6 s.
export function blinking(p) {
  const period = 3 + (p.h % 31) / 10;
  return (v.time + (p.h % 7)) % period < 0.14;
}
export function breath(p, look) {
  return Math.sin(v.time * 1.4 + look.phase) * (v.calm ? 0.25 : 0.5);
}

// A head seen from the front.
export function headFront(x, y, look, { closed = false, mouth = "smile", lit = 0 } = {}) {
  if (look.style === 1) box(x - 12.5, y - 6, 25, 22, [6, 6, 9, 9], look.hair);
  if (look.style === 2) dot(x, y - 12, 5.2, look.hair);
  dot(x, y, 10, look.skin);
  if (lit) {
    const g = c.createLinearGradient(0, y + 10, 0, y - 6);
    g.addColorStop(0, `rgba(255, 244, 222, ${lit})`);
    g.addColorStop(1, "rgba(255, 244, 222, 0)");
    blob(x, y, 9.3, g);
  }
  if (look.style === 3) {
    const curls = [];
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      curls.push([x + Math.cos(a) * 9, y - 1 + Math.sin(a) * 8.5, 4.4]);
    }
    cluster(curls, look.hair);
  } else {
    c.beginPath();
    c.arc(x, y, 10.8, Math.PI * 1.02, Math.PI * 1.98);
    c.lineTo(x + 9.6, y - 2.4);
    c.quadraticCurveTo(x + 3, y - 9, x - 5, y - 5);
    c.quadraticCurveTo(x - 8.5, y - 3.8, x - 10.7, y - 0.4);
    c.closePath();
    paint(look.hair);
  }
  const eye = eve(TEXT);
  if (closed) {
    c.strokeStyle = eye;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(x - 5, y + 1.2);
    c.lineTo(x - 2.4, y + 1.2);
    c.moveTo(x + 2.4, y + 1.2);
    c.lineTo(x + 5, y + 1.2);
    c.stroke();
  } else {
    blob(x - 3.7, y + 1, 1.4, eye);
    blob(x + 3.7, y + 1, 1.4, eye);
  }
  if (v.detail) {
    c.globalAlpha *= 0.22;
    blob(x - 6.3, y + 3.8, 1.9, "#f07a6e");
    blob(x + 6.3, y + 3.8, 1.9, "#f07a6e");
    c.globalAlpha /= 0.22;
  }
  if (mouth === "o") {
    c.beginPath();
    c.ellipse(x, y + 5.3, 1.3, 1.7, 0, 0, TAU);
    c.fillStyle = eye;
    c.fill();
  } else {
    c.beginPath();
    c.arc(x, y + 3.4, 2.4, 0.2 * Math.PI, 0.8 * Math.PI);
    c.strokeStyle = ink(look.skin);
    c.lineWidth = 1.1;
    c.stroke();
  }
}

// A head seen from the side, facing right.
function headSide(x, y, look, closed = false) {
  if (look.style === 1) box(x - 11.5, y - 4, 12, 19, [4, 4, 7, 7], look.hair);
  if (look.style === 2) dot(x - 8.5, y - 8, 4.8, look.hair);
  dot(x, y, 10, look.skin);
  if (look.style === 3) {
    const curls = [];
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * 0.62 + (i / 6) * Math.PI * 1.15;
      curls.push([x + Math.cos(a) * 8.6, y + Math.sin(a) * 8.6, 4.2]);
    }
    cluster(curls, look.hair);
  } else {
    c.beginPath();
    c.arc(x, y, 10.8, Math.PI * 0.62, Math.PI * 1.72);
    c.quadraticCurveTo(x + 1, y - 3.5, x - 3, y + 1.5);
    c.closePath();
    paint(look.hair);
  }
  dot(x - 2.2, y + 1.8, 2.5, look.skin);
  const eye = eve(TEXT);
  if (closed) {
    c.beginPath();
    c.arc(x + 4.6, y + 0.4, 1.7, 0.1 * Math.PI, 0.9 * Math.PI);
    c.strokeStyle = eye;
    c.lineWidth = 1;
    c.stroke();
  } else blob(x + 5, y + 0.6, 1.35, eye);
  c.beginPath();
  c.arc(x + 6.2, y + 4, 1.9, 0.1 * Math.PI, 0.65 * Math.PI);
  c.strokeStyle = ink(look.skin);
  c.lineWidth = 1;
  c.stroke();
}

// Done: on a beanbag or the sofa, side view, faces the TV, plays with a game pad. Origin: the seat, on the floor.
export function gamer(r, p) {
  const { x, y: b } = p.spot;
  const look = lookOf(p);
  const br = breath(p, look);
  const press = v.calm ? 0 : Math.max(0, Math.sin(v.time * 6 + look.phase)) * 0.7;
  grow(x, b);
  c.globalAlpha = p.alpha ?? 1;
  // The back leg, the body, then the front leg.
  limb([[-1, -21], [13, -27], [16, -6]], 7.5, mix(eve(TROUSERS), "#000000", 0.12));
  c.save();
  c.translate(-3, -22);
  c.rotate(-0.2);
  box(-9, -28 + br, 18, 30, [8, 8, 4, 4], look.shirt);
  c.restore();
  limb([[0, -20], [16, -24], [20, -5]], 8, eve(TROUSERS));
  c.beginPath();
  c.ellipse(23, -3.5, 5.6, 2.8, 0, 0, TAU);
  paint(eve("#3a3f4b"));
  headSide(-5, -60 + br, look, blinking(p));
  // The arms hold the pad; a cable goes to the console.
  limb([[-5, -44 + br], [3, -32], [12, -36 + press]], 5.5, look.shirt);
  const cx = (r.lounge.console.x - x) / S;
  const cy = (r.lounge.console.y - b - 4) / S;
  c.beginPath();
  c.moveTo(20, -35);
  c.bezierCurveTo(30, -10, cx - 30, 6, cx - 10, cy);
  c.strokeStyle = eve("#3a3f4b");
  c.lineWidth = 1;
  c.stroke();
  box(9, -39 + press, 13, 6, 3, eve("#3d4352"));
  blob(19, -36.5 + press, 1, "#f08a7e");
  blob(16.5, -36 + press, 1, "#6fa8e8");
  dot(11, -35.5 + press, 3, look.skin);
  shrink();
  v.hits.push({ type: "person", p, x0: x - 24 * S, y0: b - 74 * S, x1: x + 26 * S, y1: b });
}

// Idle: lies on the rug on the back, arms under the head. Origin: the place on the rug.
export function sleeper(r, p) {
  const { x, y: b } = p.spot;
  const look = lookOf(p);
  const br = breath(p, look) * 1.6;
  grow(x, b);
  c.globalAlpha = p.alpha ?? 1;
  shadow(2, 1, 40, 3);
  // Arms folded under the head: the elbows point up.
  limb([[-14, -9], [-22, -20], [-33, -12]], 5.5, mix(look.shirt, "#000000", 0.08));
  limb([[8, -8], [21, -20], [31, -4]], 7.5, eve(TROUSERS));
  limb([[8, -6], [37, -5]], 7.5, mix(eve(TROUSERS), "#000000", 0.1));
  for (const [sx, sy] of [[33, -3.5], [40, -4.5]]) {
    c.beginPath();
    c.ellipse(sx, sy, 2.8, 4.6, 0, 0, TAU);
    paint(eve("#3a3f4b"));
  }
  limb([[-12, -11 - br], [-18, -25], [-30, -7]], 5.5, look.shirt);
  box(-18, -15 - br, 30, 13 + br, 6, look.shirt);
  // The head lies face up, on the hands.
  c.save();
  c.translate(-27, -10);
  c.rotate(-Math.PI / 2);
  headSide(0, 0, look, true);
  c.restore();
  shrink();
  v.hits.push({ type: "person", p, x0: x - 40 * S, y0: b - 28 * S, x1: x + 44 * S, y1: b + 4 });
}

// Bubbles above the people, at the size of the people. No bubble while a person fades.
export function bubbles(p, now) {
  if ((p.alpha ?? 1) < 1) return;
  grow(p.spot.x, p.spot.y);
  bubbleOf(p, now);
  shrink();
}

function bubbleOf(p, now) {
  const x = 0;
  const b = 0;
  const t = v.time;
  if (p.pose === "desk" && p.state === "blocked") {
    const pulse = v.calm ? 0 : Math.sin(t * 2.4) * 0.5 + 0.5;
    const hx = x;
    const hy = b - 100;
    c.globalAlpha = 0.18 + pulse * 0.12;
    blob(hx, hy - 16, 18 + pulse * 3, "#f4a259");
    c.globalAlpha = 1;
    bubble(hx, hy, 26, 25, "#fffaf2", "#e6b47c");
    c.save();
    c.font = "800 17px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineWidth = 2;
    c.strokeStyle = "#d9893f";
    c.strokeText("?", hx, hy - 17);
    c.fillStyle = "#f4a259";
    c.fillText("?", hx, hy - 17);
    c.restore();
  } else if (p.pose === "desk" && p.state === "unknown") {
    bubble(x, b - 92, 26, 14, "#f3f2f0", "#c9c6c0");
    for (const dx of [-6, 0, 6]) blob(x + dx, b - 104, 1.6, "#9a978f");
  } else if (p.pose === "rug") {
    const hx = x - 26;
    const hy = b - 26;
    if (now - p.since > 180000) {
      // Asleep: a slow "z z z" rises.
      for (let i = 0; i < 3; i++) {
        const k = (t * (v.calm ? 0.1 : 0.22) + i / 3) % 1;
        c.globalAlpha = Math.sin(k * Math.PI) * 0.85;
        text("z", hx + 6 + k * 16, hy - k * 34, `600 ${8 + k * 5}px system-ui, sans-serif`, v.dark ? "#d6d9e8" : "#6f7686");
      }
      c.globalAlpha = 1;
    } else if ((t + (p.h % 11)) % (15 + (p.h % 16)) < 2) {
      bubble(hx + 6, hy, 38, 16);
      text("Yawn", hx + 6, hy - 13, "italic 600 8.5px system-ui, sans-serif", eve("#6f7686"));
    }
  }
}
