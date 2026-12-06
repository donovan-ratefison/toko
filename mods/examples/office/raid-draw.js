// Office: the drawing of a raid of The Yard (raid.js): the people on the lawn (soldiers and gardeners, drawn by
// people.js), the avatar "You" (lot G4, avatar.js) with its label and the crosshair, the zombies, the tracers, the
// bubble bombs, the rally flag and the veil of a pause. Three kinds of zombies, comic and with no blood: a shambler, a
// runner and a brute, with green-gray skin, big eyes and torn clothes in pastel colors. A zombie that is down falls
// over and puffs into dust and petals. World units (screen px for the label and the crosshair); the colors go through
// eve() for the evening.

import { blob, box, bubble, c, dot, eve, grow, ink, limb, mix, paint, shadow, shrink, TAU, text, v } from "./draw.js";
import { outdoors } from "./people.js";
import { SCALE as S, YARD_DEPTH } from "./world.js";

const SKIN = "#a9c49a";
const SHIRTS = ["#f2b6c6", "#c9b8ec", "#bfe3d4", "#f6d5a8"];
const PANTS = "#8e9bb5";
const SHOE = "#6b6f7a";
const WATER = "#6fa8e8";
// Base units, before S: the size of a zombie of each kind.
const BODY = {
  shambler: { w: 24, h: 33, leg: 38, head: 11, arm: 6.5, swing: 0.28 },
  runner: { w: 17, h: 31, leg: 44, head: 10, arm: 5.5, swing: 0.62 },
  brute: { w: 42, h: 44, leg: 30, head: 9.5, arm: 9.5, swing: 0.2 },
};
const zombieTall = (kind) => BODY[kind].leg + BODY[kind].h + 2 * BODY[kind].head;
// The box of a zombie: its hit, and what a shot of the avatar hits.
export function zombieBox(z) {
  const half = (BODY[z.kind].w / 2 + 10) * S;
  return { x0: z.x - half, y0: z.y - zombieTall(z.kind) * S, x1: z.x + half, y1: z.y + 3 };
}

let now = 0; // The clock of the yard (s).
let flash = 0; // 0 to 1: the white of a hit zombie.
// A color of a zombie: in the evening tone, and whiter while it flashes.
const tone = (hex) => (flash ? mix(eve(hex), "#ffffff", flash) : eve(hex));

// A person on the lawn (raid.js outs): a soldier or a gardener, and its hit (a person: hover, click and right-click
// work as on the person in its room).
export function outsider(o, hits, clock) {
  now = clock;
  outdoors(o);
  if (o.pour) pour(o);
  if (o.alpha > 0.5 && o.phase !== "fade" && o.phase !== "enter") {
    hits.push({ type: "person", p: o.p, at: { x: o.x, y: o.y - 60 * S }, role: o.label, x0: o.x - 16 * S, y0: o.y - 106 * S, x1: o.x + 16 * S, y1: o.y });
  }
}

// Drops from the spout of the can of a gardener down to the plant.
function pour(o) {
  const sx = o.x + o.dir * 47;
  const sy = o.y - 67;
  for (let n = 0; n < 5; n++) {
    const k = (now * 1.8 + n / 5) % 1;
    blob(sx + (o.plant.x - sx) * k, sy + (o.plant.y - 10 - sy) * k * k, 2.2, eve(WATER));
  }
}

// A zombie z of raid.js, side view, facing z.dir. Its feet are at z.x, z.y. hits: its hit (a click aims at it).
export function zombie(z, hits, clock, paused) {
  now = clock;
  const b = BODY[z.kind];
  const t = z.down === null ? 0 : now - z.down;
  if (t > 0.4) return puff(z, t - 0.4);
  flash = Math.max(0, 1 - (now - z.flash) / 0.14) * 0.85;
  c.save();
  if (z.down !== null) c.globalAlpha = 1 - t / 0.6;
  else c.globalAlpha = Math.min(1, (now - z.born) / 0.5); // A new zombie fades in.
  grow(z.x, z.y);
  c.beginPath();
  c.ellipse(0, 1, b.w * 0.75 + 6, 3.5, 0, 0, TAU);
  c.fillStyle = v.dark ? "rgba(6, 8, 20, 0.3)" : "rgba(80, 52, 36, 0.14)";
  c.fill();
  if (z.dir < 0) c.scale(-1, 1);
  // Down: it falls on its back, away from where it looked.
  if (z.down !== null) c.rotate(-Math.min(1, t / 0.4) * (Math.PI / 2) * 0.95);
  body(z, b);
  shrink();
  c.restore();
  flash = 0;
  if (z.down !== null) return;
  const tall = zombieTall(z.kind) * S;
  if (z.stun > 0) foam(z.x, z.y - tall + 10, b.head * S + 6, 1);
  if (z.mark) mark(z.x, z.y - tall * 0.5, tall * 0.42);
  if (z.max > 1) healthBar(z, tall);
  if (z.phase === "munch" || z.phase === "knock") talk(z, tall, z.phase === "munch" ? "munch" : "knock knock");
  hits.push({ type: "yard", what: "zombie", act: !paused && z.phase !== "lurk", z, px: z.x, py: z.y, top: z.y - tall, ...zombieBox(z) });
}

// Small soap bubbles around a point (a stunned zombie, a bomb that pops). k: 0 to 1, the life of the foam.
function foam(x, y, r, k) {
  for (let n = 0; n < 7; n++) {
    const a = (n / 7) * TAU + now * 1.3;
    const bx = x + Math.cos(a) * r;
    const by = y + Math.sin(a) * r * 0.55 - (1 - k) * 10 * (n % 3);
    bubbleBall(bx, by, 3.2 + (n % 3) * 1.6, k);
  }
}
// A soap bubble: clear with a white rim, a soft tint and a shine.
function bubbleBall(x, y, r, alpha = 1) {
  c.save();
  c.globalAlpha *= alpha;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = v.dark ? "rgba(170, 210, 255, 0.28)" : "rgba(214, 238, 255, 0.5)";
  c.fill();
  c.strokeStyle = "rgba(255, 255, 255, 0.92)";
  c.lineWidth = Math.max(1, r * 0.12);
  c.stroke();
  c.beginPath();
  c.arc(x, y, r * 0.8, -0.4, 0.9);
  c.strokeStyle = "rgba(242, 182, 198, 0.75)";
  c.stroke();
  blob(x - r * 0.35, y - r * 0.4, r * 0.18, "rgba(255, 255, 255, 0.95)");
  c.restore();
}

// The mark of focus fire: a red target ring that turns slowly around the body of the zombie.
function mark(x, y, r) {
  c.save();
  c.translate(x, y);
  c.rotate(now * 0.8);
  c.strokeStyle = eve("#e5534b");
  c.lineWidth = 2.6;
  c.setLineDash([r * 0.9, r * 0.67]);
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  for (let k = 0; k < 4; k++) {
    const a = (k * TAU) / 4;
    c.moveTo(Math.cos(a) * (r - 7), Math.sin(a) * (r - 7));
    c.lineTo(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7));
  }
  c.stroke();
  c.restore();
}

function body(z, b) {
  const walking = z.phase === "walk" || z.phase === "leave";
  const ph = (z.stride / S) * (z.kind === "runner" ? 0.12 : 0.08);
  const sw = walking ? Math.sin(ph) * b.swing : 0;
  const lean = z.kind === "runner" ? 0.22 : z.phase === "munch" ? 0.32 : z.kind === "shambler" ? 0.1 + Math.sin(ph * 0.5) * 0.04 : 0;
  // A straight leg that swings lifts the foot: the hip goes down so the feet stay on the grass.
  const bob = b.leg * (1 - Math.cos(sw)) + (walking ? 0 : Math.sin(now * 1.6 + z.seed) * 0.6);
  const hip = [0, -b.leg + bob];
  const shirt = z.kind === "runner" ? "#9cc8e8" : z.kind === "brute" ? "#f5e6b8" : SHIRTS[Math.floor(z.seed) % SHIRTS.length];
  const pants = z.kind === "runner" ? "#9cc8e8" : z.kind === "brute" ? "#e39a8a" : PANTS;
  const leg = (a, color) => {
    const knee = [hip[0] + Math.sin(a) * b.leg * 0.5, hip[1] + Math.cos(a) * b.leg * 0.5];
    const foot = [knee[0] + Math.sin(a) * b.leg * 0.5, knee[1] + Math.cos(a) * b.leg * 0.5]; // Stiff legs.
    limb([hip, knee, foot], z.kind === "brute" ? 11 : 8, color);
    // A torn hem: the shin shows.
    if (z.kind !== "runner") limb([[knee[0] + (foot[0] - knee[0]) * 0.55, knee[1] + (foot[1] - knee[1]) * 0.55], foot], 4.5, tone(SKIN));
    c.beginPath();
    c.ellipse(foot[0] + 3, foot[1] - 1, 6, 2.8, 0, 0, TAU);
    paint(tone(SHOE));
  };
  // The arms go forward, a little stiff. A brute swings them; a knock taps the glass.
  const shoulder = [3, hip[1] - b.h + 7];
  const reach = z.kind === "runner" && walking ? Math.sin(ph) * 0.9 : 0;
  const arm = (k, color) => {
    const dy = Math.sin(now * 2 + z.seed + k) * 2;
    let elbow = [shoulder[0] + 12 + k * 2, shoulder[1] + 3 + dy];
    let hand = [shoulder[0] + 25 + k * 2, shoulder[1] + 2 + dy * 1.5];
    if (z.kind === "runner") {
      const a = (k ? reach : -reach) + 0.5;
      elbow = [shoulder[0] + Math.sin(a) * 12, shoulder[1] + Math.cos(a) * 12];
      hand = [elbow[0] + 11, elbow[1] - 6];
    } else if (z.kind === "brute") {
      const a = (k ? sw : -sw) * 1.4;
      elbow = [shoulder[0] + 6 + Math.sin(a) * 14, shoulder[1] + 14];
      hand = [shoulder[0] + 10 + Math.sin(a) * 22, shoulder[1] + 30];
    }
    if (z.phase === "knock" && k) hand = [shoulder[0] + 20, shoulder[1] - 14 + Math.abs(Math.sin(now * 9)) * 6];
    limb([shoulder, elbow, hand], b.arm, color);
    blob(hand[0], hand[1], b.arm * 0.55 + 1, ink(tone(SKIN)));
    blob(hand[0], hand[1], b.arm * 0.55, tone(SKIN));
  };
  arm(0, mix(tone(shirt), "#000000", 0.1));
  leg(-sw, mix(tone(pants), "#000000", 0.12));
  c.save();
  c.translate(hip[0], hip[1]);
  c.rotate(lean);
  c.translate(-hip[0], -hip[1]);
  torso(z, b, hip, shirt);
  head(z, b, [6, hip[1] - b.h - b.head + 3]);
  c.restore();
  leg(sw, tone(pants));
  arm(1, tone(shirt));
}

// The torso: a shirt (or overalls) with a torn zigzag hem and a patch.
function torso(z, b, hip, shirt) {
  const x0 = -b.w / 2;
  const top = hip[1] - b.h;
  box(x0, top, b.w, b.h + 2, [b.w / 3, b.w / 3, 4, 4], tone(shirt));
  if (z.kind === "brute") {
    // Overalls: one strap is broken and hangs.
    box(x0 + 4, top + b.h * 0.42, b.w - 8, b.h * 0.6, 4, tone("#8fb8e2"));
    limb([[x0 + 7, top + b.h * 0.45], [x0 + 9, top + 2]], 3.5, tone("#8fb8e2"));
    limb([[b.w / 2 - 7, top + b.h * 0.45], [b.w / 2 - 2, top + b.h * 0.6]], 3.5, tone("#8fb8e2"));
    blob(x0 + 9, top + b.h * 0.5, 1.8, tone("#e8c45e"));
  } else if (z.kind === "runner") {
    // A tracksuit with a stripe.
    c.fillStyle = tone("#f4f1ea");
    c.fillRect(x0 + b.w * 0.55, top + 4, 3, b.h - 4);
  } else box(x0 + 4, top + b.h * 0.4, 7, 7, 1.5, tone(SHIRTS[(Math.floor(z.seed) + 2) % SHIRTS.length]));
  if (z.kind !== "brute") {
    // The torn hem.
    c.beginPath();
    c.moveTo(x0, hip[1] - 1);
    for (let k = 0; k <= 5; k++) c.lineTo(x0 + (b.w * k) / 5, hip[1] + (k % 2 ? 4 : -1));
    c.lineTo(x0 + b.w, hip[1] - 1);
    c.closePath();
    c.fillStyle = tone(shirt);
    c.fill();
  }
}

// The head: green-gray, big round eyes (one bigger), a tuft of hair, a wobbly mouth. A runner has a sweatband.
function head(z, b, [x, y]) {
  const r = b.head;
  blob(x, y, r + 1.5, ink(tone(SKIN)));
  blob(x, y, r, tone(SKIN));
  if (z.kind !== "brute") {
    c.beginPath();
    c.moveTo(x - 4, y - r + 1);
    c.quadraticCurveTo(x - 6, y - r - 7, x - 1, y - r - 5);
    c.quadraticCurveTo(x + 1, y - r - 9, x + 3, y - r);
    c.strokeStyle = tone("#5d6b55");
    c.lineWidth = 1.6;
    c.stroke();
  }
  if (z.kind === "runner") box(x - r, y - r * 0.55, 2 * r, 4, 2, tone("#f29bb2"));
  const look = Math.sin(now * 0.9 + z.seed) * 0.8;
  for (const [dx, er] of [[1.5, r * 0.42], [r * 0.78, r * 0.34]]) {
    blob(x + dx, y - 1.5, er + 0.9, ink(tone("#fffdf8")));
    blob(x + dx, y - 1.5, er, tone("#fffdf8"));
    blob(x + dx + 1 + look * 0.5, y - 1.5 + look * 0.3, er * 0.38, "#2b2b33");
  }
  const chomp = z.phase === "munch" ? Math.abs(Math.sin(now * 9)) : 0;
  c.beginPath();
  c.ellipse(x + r * 0.45, y + r * 0.5, 2.8, 1 + chomp * 2.4, 0, 0, TAU);
  c.fillStyle = "#4a3b3f";
  c.fill();
  c.fillStyle = "#fffdf8";
  c.fillRect(x + r * 0.45 - 0.8, y + r * 0.5 - 1 - chomp * 1.2, 1.6, 1.6);
}

// The health bar of a brute: one segment per hit, in screen-steady size above its head.
function healthBar(z, tall) {
  const w = 44;
  const x0 = z.x - w / 2;
  const y0 = z.y - tall - 14;
  box(x0 - 2, y0 - 2, w + 4, 9, 4, eve("#fffdf8"));
  for (let k = 0; k < z.max; k++) {
    rrect(x0 + 1 + (k * w) / z.max, y0 + 0.5, w / z.max - 2, 4, k < z.hp ? eve("#e5534b") : eve("#e8e2d6"));
  }
}
function rrect(x, y, w, h, fill) {
  c.beginPath();
  c.roundRect(x, y, w, h, 1.5);
  c.fillStyle = fill;
  c.fill();
}

// A small speech bubble above a busy zombie: "munch", "knock knock".
function talk(z, tall, word) {
  grow(z.x + z.dir * 10, z.y - tall - 2);
  bubble(0, 0, word.length * 5.4 + 12, 15);
  text(word, 0, -12.5, "italic 600 8.5px system-ui, sans-serif", eve("#6f7686"));
  shrink();
}

// Down: a small puff of dust and petals where it fell (0.7 s).
function puff(z, t) {
  const k = Math.min(1, t / 0.7);
  const cx = z.x - z.dir * 30;
  const cy = z.y - 14;
  c.save();
  c.globalAlpha = 1 - k;
  for (let n = 0; n < 8; n++) {
    const a = (n / 8) * TAU + z.seed;
    blob(cx + Math.cos(a) * 34 * k, cy + Math.sin(a) * 16 * k - 10 * k, 9 * (1 - k * 0.5), eve(v.dark ? "#7c7a88" : "#e3dccd"));
  }
  const petals = ["#f2b6c6", "#f6c945", "#fffdf8", "#c9b8ec", "#f2b6c6", "#bfe3d4"];
  petals.forEach((col, n) => {
    const a = (n / petals.length) * TAU + z.seed * 2;
    c.beginPath();
    c.ellipse(cx + Math.cos(a) * 46 * k, cy - 26 * Math.sin(Math.PI * k) + Math.sin(a) * 12 * k + 22 * k * k, 4, 2.2, a + k * 4, 0, TAU);
    c.fillStyle = eve(col);
    c.fill();
  });
  c.restore();
}

// The avatar "You", the office manager (people.js, gear "you"): a soft ring on the grass under it; after a knock down it
// sits on the grass with turning stars, then it blinks. armed: in a raid it holds its blaster, else its watering can
// (fill: 0 to 1, the water in it). Out of a raid (lot G5), a.act gives its pose: it pours water (water), bends with a
// basket while a crop flies into it (harvest), kneels (kneel), bends (open, fill). With calm, no walk and no flight.
const YOU = { h: 37, color: "#f7f5ef" }; // The look: skin, hair (from h) and a white shirt.
const CROP = { daisy: "#fffdf8", carrot: "#f08a3c", tulip: "#e8607a", tomato: "#e5534b", sunflower: "#f6c945", pumpkin: "#f0a040", apple: "#d9473f", blossom: "#f2b6c6" };
export function you(a, clock, armed = true, fill = 1) {
  now = clock;
  c.save();
  c.globalAlpha = a.alpha;
  c.beginPath();
  c.ellipse(a.x, a.y + 1, 36, 11, 0, 0, TAU);
  c.fillStyle = v.dark ? "rgba(255, 228, 170, 0.14)" : "rgba(255, 255, 255, 0.26)";
  c.fill();
  c.strokeStyle = v.dark ? "rgba(255, 228, 170, 0.6)" : "rgba(255, 255, 255, 0.9)";
  c.lineWidth = 2.5;
  c.stroke();
  c.restore();
  const blink = a.blink > 0 && Math.sin(clock * 28) > 0 ? 0.35 : 1;
  const act = armed ? null : a.act;
  const k = act ? Math.min(1, act.t / act.dur) : 0;
  const crop = act?.k === "harvest" ? CROP[act.crop] : null;
  const bend = act?.k === "fill" ? 0.75 : act?.k === "harvest" || act?.k === "open" ? (v.calm ? 0.8 : Math.sin(Math.PI * Math.min(1, k * 1.2))) : 0;
  outdoors({
    p: YOU, x: a.x, y: a.y, dir: a.dir, stride: a.stride, walk: a.walk && !a.down && !v.calm, gear: "you", armed, kick: a.kick, alpha: a.alpha * blink,
    sit: a.down > 0, kneel: act?.k === "kneel", bend, basket: crop && (k > 0.55 || v.calm ? crop : true), pour: act?.k === "water", fill,
  });
  if (act?.k === "water" && k > 0.15 && k < 0.9) pour({ x: a.x, y: a.y, dir: a.dir, plant: act.at });
  // The crop goes up from the plant and down into the basket.
  if (crop && k < 0.55 && !v.calm) {
    const q = k / 0.55;
    const bx = a.x + a.dir * 24;
    const by = a.y - 64;
    dot(act.from.x + (bx - act.from.x) * q, act.from.y + (by - act.from.y) * q - 46 * Math.sin(Math.PI * q), 6, eve(crop));
  }
  if (a.down > 0) {
    for (let k = 0; k < 3; k++) {
      const t = now * 4 + (k * TAU) / 3;
      star(a.x + Math.cos(t) * 30, a.y - 108 + Math.sin(t) * 9, 8, eve("#f6c945"));
    }
  }
}
function star(x, y, r, fill) {
  c.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const d = k % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  c.closePath();
  paint(fill);
}

// The rally point of the soldiers: a small flag on a pole, in the red of the cap of the avatar.
export function flag(r, clock) {
  now = clock;
  const k = Math.min(1, (clock - r.t0) / 0.3);
  c.save();
  c.globalAlpha = k;
  shadow(r.x, r.y + 1, 9, 3);
  limb([[r.x, r.y], [r.x, r.y - 66]], 3.2, eve("#8a6248"));
  const w = Math.sin(now * 5) * 3;
  c.beginPath();
  c.moveTo(r.x + 1.5, r.y - 66);
  c.quadraticCurveTo(r.x + 19, r.y - 63 + w, r.x + 36, r.y - 57 + w * 0.6);
  c.quadraticCurveTo(r.x + 19, r.y - 50 + w, r.x + 1.5, r.y - 45);
  c.closePath();
  paint(eve("#e5534b"));
  blob(r.x, r.y - 68, 3, eve("#f6c945"));
  c.restore();
}

// A bubble bomb: a big soap bubble in an arc, then a splash of foam and small bubbles.
function bomb(b) {
  if (!b.popped) {
    const k = Math.min(1, b.t / b.flight);
    const x = b.x0 + (b.x1 - b.x0) * k;
    const ground = b.y0 + 100 + (b.y1 - b.y0 - 100) * k;
    shadow(x, ground, 8 + 10 * k, 3);
    bubbleBall(x, b.y0 + (b.y1 - b.y0) * k - 160 * 4 * k * (1 - k), 15 + Math.sin(now * 14) * 0.8);
    return;
  }
  const q = Math.min(1, (b.t - b.flight) / b.pop);
  const e = 1 - (1 - q) ** 3;
  c.save();
  c.globalAlpha = 1 - q;
  c.beginPath();
  c.ellipse(b.x1, b.y1, b.r * (0.4 + 0.6 * e), b.r * 0.42 * (0.4 + 0.6 * e), 0, 0, TAU);
  c.fillStyle = v.dark ? "rgba(200, 225, 255, 0.35)" : "rgba(255, 255, 255, 0.6)";
  c.fill();
  c.strokeStyle = "rgba(255, 255, 255, 0.95)";
  c.lineWidth = 3;
  c.stroke();
  c.restore();
  for (let n = 0; n < 12; n++) {
    const a = (n / 12) * TAU + b.r;
    bubbleBall(b.x1 + Math.cos(a) * b.r * e, b.y1 + Math.sin(a) * b.r * 0.42 * e - 46 * Math.sin(Math.PI * q) * (0.5 + (n % 3) * 0.3), 4 + (n % 4) * 1.6, 1 - q);
  }
}

// The label "You" above the avatar, white on dark, in the shape of the name labels of the agents, the prompt of the
// garden over it (lot G5: "E: water Tomato", the key in a small key cap), and the crosshair at the cursor with the
// magazine (an arc) or the reload. Screen px, after the scene: at every zoom.
const TAG = { font: "600 12px system-ui, sans-serif", h: 18, pad: 7, tip: 5 };
const ASK = { font: "600 12.5px system-ui, sans-serif", h: 26, pad: 9, cap: 18 };
export function youScreen(raid, prompt = null) {
  const a = raid.you;
  if (a && a.alpha > 0) {
    const { cam, width, height } = v;
    const x = (a.x - cam.x) * cam.zoom + width / 2;
    const top = (a.y - (a.down > 0 ? 122 : 160) - cam.y) * cam.zoom + height / 2;
    c.font = TAG.font;
    const w = Math.ceil(c.measureText("You").width) + 2 * TAG.pad;
    const y0 = top - TAG.tip - TAG.h;
    c.save();
    c.globalAlpha = a.alpha;
    c.beginPath();
    c.roundRect(x - w / 2 + 0.5, y0 + 0.5, w - 1, TAG.h - 1, 6);
    c.moveTo(x - 4.5, y0 + TAG.h - 0.5);
    c.lineTo(x, y0 + TAG.h + TAG.tip);
    c.lineTo(x + 4.5, y0 + TAG.h - 0.5);
    c.fillStyle = "#2b2b33";
    c.fill();
    c.strokeStyle = v.dark ? "rgba(255, 255, 255, 0.35)" : "#15151b";
    c.lineWidth = 1;
    c.stroke();
    text("You", x, y0 + TAG.h / 2 + 0.5, TAG.font, "#ffffff");
    if (prompt) ask(prompt, x, y0 - 6);
    c.restore();
  }
  if (raid.aim) reticle(raid.aim);
}
// The prompt: a card with a key cap ("E") and the action, its bottom at y.
function ask({ text: line, key }, x, y) {
  const label = key ? line.replace(/^E: /, "") : line;
  c.font = ASK.font;
  const tw = Math.ceil(c.measureText(label).width);
  const w = tw + 2 * ASK.pad + (key ? ASK.cap + 7 : 0);
  const x0 = Math.round(x - w / 2);
  const y0 = Math.round(y - ASK.h);
  c.beginPath();
  c.roundRect(x0 + 0.5, y0 + 0.5, w - 1, ASK.h - 1, 8);
  c.fillStyle = v.dark ? "#2b2e39" : "#fffdf8";
  c.shadowColor = "rgba(30, 20, 10, 0.22)";
  c.shadowBlur = 8;
  c.shadowOffsetY = 2;
  c.fill();
  c.shadowColor = "transparent";
  c.strokeStyle = v.dark ? "rgba(255, 255, 255, 0.18)" : "rgba(70, 50, 30, 0.22)";
  c.lineWidth = 1;
  c.stroke();
  let tx = x0 + ASK.pad;
  if (key) {
    c.beginPath();
    c.roundRect(tx + 0.5, y0 + 4.5, ASK.cap - 1, ASK.cap - 1, 4.5);
    c.fillStyle = v.dark ? "#3a3e4c" : "#f1ece2";
    c.fill();
    c.strokeStyle = v.dark ? "rgba(255, 255, 255, 0.3)" : "rgba(70, 50, 30, 0.35)";
    c.stroke();
    text("E", tx + ASK.cap / 2, y0 + 4 + ASK.cap / 2, "700 11.5px system-ui, sans-serif", v.dark ? "#f2efe8" : "#3a3330");
    tx += ASK.cap + 7;
  }
  text(label, tx, y0 + ASK.h / 2 + 0.5, ASK.font, key ? (v.dark ? "#f2efe8" : "#2f2a28") : (v.dark ? "#f6d68a" : "#8a5a1a"), "left");
}

function reticle({ x, y, k, reloading, down }) {
  c.save();
  const line = (w, color, r0, r1) => {
    c.beginPath();
    c.arc(x, y, 10, 0, TAU);
    for (let n = 0; n < 4; n++) {
      const a = (n * TAU) / 4;
      c.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      c.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    }
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  };
  c.globalAlpha = down ? 0.45 : 1;
  line(4, "rgba(25, 25, 35, 0.55)", 5, 15);
  line(1.8, "#ffffff", 5, 15);
  blob(x, y, 1.6, "#ffffff");
  // The magazine, or the reload.
  c.beginPath();
  c.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.001, k));
  c.strokeStyle = "rgba(25, 25, 35, 0.45)";
  c.lineWidth = 5;
  c.stroke();
  c.strokeStyle = reloading ? "#f6c945" : "#ffffff";
  c.lineWidth = 2.5;
  c.stroke();
  if (reloading) {
    c.font = "700 11px system-ui, sans-serif";
    c.lineWidth = 3;
    c.strokeStyle = "rgba(25, 25, 35, 0.6)";
    c.textAlign = "center";
    c.strokeText("Reload", x, y + 36);
    c.fillStyle = "#ffffff";
    c.fillText("Reload", x, y + 36);
  }
  c.restore();
}

// Over the yard: the tracers and the muzzle flashes (the shots of the avatar are blue), the bubble bombs, then the
// light gray veil of a pause.
export function raidTop(raid, clock) {
  now = clock;
  for (const s of raid.shots) {
    const age = clock - s.t0;
    c.save();
    c.globalAlpha = Math.max(0, 1 - age / 0.14);
    c.beginPath();
    c.moveTo(s.x0, s.y0);
    c.lineTo(s.x1, s.y1);
    c.strokeStyle = s.you ? "rgba(110, 190, 255, 0.6)" : "rgba(255, 196, 80, 0.55)";
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = s.you ? "#eef8ff" : "#fff6d6";
    c.lineWidth = 2.5;
    c.stroke();
    if (age < 0.08) {
      blob(s.x0, s.y0, 9, "rgba(255, 244, 194, 0.95)");
      blob(s.x0, s.y0, 4.5, "#ffffff");
    }
    c.restore();
  }
  for (const b of raid.you?.bombs ?? []) bomb(b);
  if (!raid.paused) return;
  c.fillStyle = v.dark ? "rgba(12, 14, 24, 0.38)" : "rgba(150, 152, 160, 0.32)";
  c.fillRect(v.rect.x0, 0, v.rect.x1 - v.rect.x0, Math.max(YARD_DEPTH, v.rect.y1));
}
