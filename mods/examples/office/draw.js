// Office: the drawing of the outside, the buildings, the rooms, the furniture, the plants and the people.
// Everything is in world units (wu): drawScene sets the camera transform. Flat shapes with a thin outline in a
// darker tone of the fill, soft ellipse shadows, gradients only for the sky and the lights.
// Light theme: day. Dark theme: evening (the walls mix 45 % toward NIGHT, the lamps are on).

import { FLOOR, PARAPET, SCALE as S, seeded } from "./world.js";
import { blinking, breath, bubbles, doorOpen, gamer, headFront, lookOf, sleeper, walker } from "./people.js";

const NIGHT = "#1b2030";
const TEXT = "#2b2b33";
const WOOD = "#b07d52";
const WHITE = "#f4f1ea";
const SLATE = "#4b5563";
const TROUSERS = "#3f4858";
const LEAVES = ["#5f9e6e", "#4f8a5f", "#7fb77e"];
const POT = "#c8714d";
const GAME = ["#f4a259", "#7fd08f", "#6fa8e8", "#ee8fb8", "#f2cf5b"];
const FACADE = "#efe5d6";
const LIGHT = "255, 214, 150"; // The warm light of the lamps, as "r, g, b".
const TAU = Math.PI * 2;

let c = null; // The 2D context of the frame.
let v = null; // The view of the frame (see drawScene).
let line = 1.5; // The outline width in the current units: 1.5 wu.
// people.js and yard-draw.js draw with the same pen.
export { blob, box, bubble, bush, c, cluster, dot, eve, eveWall, grow, ink, leaf, LEAVES, limb, paint, pot, rr, shadow, shrink, sway, TAU, text, TEXT, tree, TROUSERS, v, visible, WOOD };
// Draw with the helpers on another context (the icons of yard.js), between two frames. Returns the function that
// gives back the pen of the scene.
export function pen(ctx, view) {
  const old = [c, v];
  [c, v] = [ctx, view];
  return () => ([c, v] = old);
}

// Colors.

const colors = new Map();
export function mix(a, b, k) {
  const id = `${a}${b}${k}`;
  let out = colors.get(id);
  if (out) return out;
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const part = (shift) => Math.round(((x >> shift) & 255) + (((y >> shift) & 255) - ((x >> shift) & 255)) * k);
  out = `#${((part(16) << 16) | (part(8) << 8) | part(0)).toString(16).padStart(6, "0")}`;
  colors.set(id, out);
  return out;
}
// The outline: a darker tone of the fill, never black.
const ink = (hex) => mix(hex, "#2a1f24", 0.42);
// The evening tone of a thing, and of a wall.
const eve = (hex) => (v.dark ? mix(hex, NIGHT, 0.22) : hex);
const eveWall = (hex) => (v.dark ? mix(hex, NIGHT, 0.45) : hex);
const tri = (t) => 1 - Math.abs(2 * (t - Math.floor(t)) - 1); // A triangle wave from 0 to 1.

// Shapes.

function rr(x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
function paint(fill, stroke = ink(fill)) {
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = line;
  c.strokeStyle = stroke;
  c.stroke();
}
function box(x, y, w, h, r, fill) {
  rr(x, y, w, h, r);
  paint(fill);
}
function dot(x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  paint(fill);
}
function blob(x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
function shadow(x, y, rx, ry = 3.5) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = v.dark ? "rgba(6, 8, 20, 0.3)" : "rgba(80, 52, 36, 0.14)";
  c.fill();
}
// A rounded thick line with an outline: arms, legs, stems.
function limb(points, w, fill) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.lineWidth = w + 2 * line;
  c.strokeStyle = ink(fill);
  c.stroke();
  c.lineWidth = w;
  c.strokeStyle = fill;
  c.stroke();
}
// A cluster of circles with one outline around all of them: canopies, clouds, curly hair.
function cluster(list, fill, stroke = ink(fill)) {
  for (const [x, y, r] of list) blob(x, y, r + line, stroke);
  for (const [x, y, r] of list) blob(x, y, r, fill);
}
function text(value, x, y, font, fill, align = "center") {
  c.font = font;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillStyle = fill;
  c.fillText(value, x, y);
}
// A speech bubble: its tail tip is at x, y.
function bubble(x, y, w, h, fill = "#fffdf8", stroke = "#c9bfb2") {
  rr(x - w / 2, y - 5 - h, w, h, Math.min(9, h / 2));
  paint(eve(fill), eve(stroke));
  c.beginPath();
  c.moveTo(x - 4.5, y - 6);
  c.lineTo(x - 1, y);
  c.lineTo(x + 4.5, y - 6);
  c.closePath();
  c.fillStyle = eve(fill);
  c.fill();
  c.beginPath();
  c.moveTo(x - 4.5, y - 5);
  c.lineTo(x - 1, y);
  c.lineTo(x + 4.5, y - 5);
  c.strokeStyle = eve(stroke);
  c.lineWidth = line;
  c.stroke();
}
// Draw at the size of the people (S), or k, from x, y; shrink() goes back. The outline stays 1.5 wu.
function grow(x, y, k = S) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  line = 1.5 / k;
}
function shrink() {
  line = 1.5;
  c.restore();
}

// A slow sway of a plant around its base (1 to 2 degrees). No sway with calm.
function sway(x, y, phase, deg = 1.5) {
  if (v.calm) return;
  c.translate(x, y);
  c.rotate(Math.sin(v.time * 0.55 + phase) * deg * (Math.PI / 180));
  c.translate(-x, -y);
}
const visible = (x0, y0, x1, y1) => x1 > v.rect.x0 && x0 < v.rect.x1 && y1 > v.rect.y0 && y0 < v.rect.y1;

// The sky, the outside and the building shell.

function sky(width, height) {
  const g = c.createLinearGradient(0, 0, 0, height);
  if (v.dark) {
    g.addColorStop(0, "#141a30");
    g.addColorStop(0.65, "#2c2c4c");
    g.addColorStop(1, "#4a3a58");
  } else {
    g.addColorStop(0, "#a8d2ef");
    g.addColorStop(0.7, "#dcecf2");
    g.addColorStop(1, "#f8ead2");
  }
  c.fillStyle = g;
  c.fillRect(0, 0, width, height);
}

let farCache = null; // Stars and clouds, from the size of the buildings.
function farThings(layout) {
  if (farCache?.layout === layout) return farCache;
  const rand = seeded(layout.rooms.length * 101 + Math.round(layout.width));
  const { x0, y0, x1 } = layout.bounds;
  const stars = Array.from({ length: 70 }, () => ({ x: x0 - 1600 + rand() * (x1 - x0 + 3200), y: y0 - 1100 + rand() * (1000 - y0 * 0.2), r: 0.8 + rand() * 1.4, a: 0.35 + rand() * 0.5 }));
  const clouds = Array.from({ length: 7 }, () => ({ x: rand(), y: y0 - 420 + rand() * 380, s: 0.7 + rand() * 0.7, speed: 3 + rand() * 4 }));
  farCache = { layout, stars, clouds };
  return farCache;
}

function far(layout) {
  const { stars, clouds } = farThings(layout);
  const { x0, y0, x1 } = layout.bounds;
  const sun = { x: x1 + 280, y: y0 - 160 };
  const glow = c.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, v.dark ? 120 : 190);
  glow.addColorStop(0, v.dark ? "rgba(240, 236, 220, 0.25)" : "rgba(255, 246, 214, 0.75)");
  glow.addColorStop(1, "rgba(255, 246, 214, 0)");
  c.fillStyle = glow;
  c.fillRect(sun.x - 200, sun.y - 200, 400, 400);
  if (v.dark) {
    for (const s of stars) {
      if (!visible(s.x - 2, s.y - 2, s.x + 2, s.y + 2)) continue;
      c.globalAlpha = s.a;
      blob(s.x, s.y, s.r, "#f3efe0");
    }
    c.globalAlpha = 1;
    blob(sun.x, sun.y, 30, "#f1ecdc");
    blob(sun.x - 9, sun.y - 6, 5, "#e2dcc8");
    blob(sun.x + 8, sun.y + 9, 3.5, "#e2dcc8");
  } else {
    blob(sun.x, sun.y, 42, "#fff3cf");
  }
  // Clouds drift slowly across the sky in day mode.
  if (!v.dark) {
    const span = x1 - x0 + 2400;
    for (const cl of clouds) {
      const x = x0 - 1200 + ((cl.x * span + v.time * cl.speed * (v.calm ? 0.3 : 1)) % span);
      const s = cl.s;
      if (!visible(x - 120 * s, cl.y - 60 * s, x + 120 * s, cl.y + 20 * s)) continue;
      cluster([[x - 48 * s, cl.y, 22 * s], [x - 16 * s, cl.y - 16 * s, 30 * s], [x + 22 * s, cl.y - 8 * s, 26 * s], [x + 52 * s, cl.y + 2 * s, 18 * s]], "#ffffff", "#e8eff4");
      c.fillStyle = "#ffffff";
      c.fillRect(x - 48 * s, cl.y, 100 * s, 18 * s);
    }
  }
  // Far hills behind the ground.
  const hill = eveWall("#bcd9a8");
  c.fillStyle = hill;
  c.beginPath();
  c.ellipse(x0 - 300, 10, 900, 120, 0, Math.PI, TAU);
  c.ellipse(x1 + 500, 10, 1100, 150, 0, Math.PI, TAU);
  c.fill();
}

function ground(layout) {
  const { x0, x1, y1 } = v.rect;
  const grass = eveWall("#9ccb84");
  const lawn = eveWall("#8bbd72");
  c.fillStyle = lawn;
  c.fillRect(x0, 0, x1 - x0, Math.max(0, y1));
  c.fillStyle = grass;
  c.fillRect(x0, 0, x1 - x0, 16);
  c.fillStyle = eveWall("#b2d996");
  c.fillRect(x0, 0, x1 - x0, 3);
  // The path from the entrance of each building, wider toward you, down to the end of the yard of the game.
  const paver = eveWall("#e8dcc2");
  const end = Math.max(420, layout.bounds.y1 + 50);
  for (const b of layout.buildings) {
    const cx = (b.x0 + b.x1) / 2;
    c.beginPath();
    c.moveTo(cx - 64, 0);
    c.lineTo(cx + 64, 0);
    c.lineTo(cx + 64 + (86 * end) / 420, end);
    c.lineTo(cx - 64 - (86 * end) / 420, end);
    c.closePath();
    paint(paver);
    c.strokeStyle = ink(paver);
    c.lineWidth = 1;
    for (const y of [22, 52, 92, 144, 210, 290, 390].filter((y) => y < end - 40)) {
      const half = 64 + (86 * y) / 420;
      c.beginPath();
      c.moveTo(cx - half, y);
      c.lineTo(cx + half, y);
      c.stroke();
    }
  }
  // Bushes at the sides of the buildings: nothing hides the cutaway.
  for (const [x, s] of layout.bushes) bush(x, s);
  for (const t of layout.trees) tree(t.x, t.s);
}

// A bush and a tree, with their base at x, y (the ground line by default). The yard uses them too.
function bush(x, s, y = 0) {
  if (!visible(x - 50 * s, y - 40 * s, x + 50 * s, y + 10)) return;
  shadow(x, y + 2, 40 * s, 4);
  cluster([[x - 22 * s, y - 10 * s, 14 * s], [x, y - 18 * s, 18 * s], [x + 22 * s, y - 10 * s, 14 * s]], eve(LEAVES[1]));
}
function tree(x, s, y = 0) {
  if (!visible(x - 90 * s, y - 260 * s, x + 90 * s, y + 10)) return;
  c.save();
  c.translate(0, y);
  shadow(x, 3, 56 * s, 6);
  c.save();
  sway(x, 0, x * 0.01, 1);
  box(x - 7 * s, -110 * s, 14 * s, 112 * s, 4, eve("#8a6248"));
  limb([[x, -70 * s], [x + 22 * s, -104 * s]], 5 * s, eve("#8a6248"));
  cluster([
    [x - 40 * s, -132 * s, 34 * s], [x + 36 * s, -128 * s, 36 * s], [x - 8 * s, -176 * s, 44 * s],
    [x + 30 * s, -194 * s, 30 * s], [x - 34 * s, -196 * s, 28 * s], [x + 2 * s, -126 * s, 30 * s],
  ], eve(LEAVES[0]));
  c.globalAlpha = 0.55;
  for (const [dx, dy, r] of [[-14, -192, 16], [26, -150, 12], [-38, -142, 10]]) blob(x + dx * s, dy * s, r * s, eve(LEAVES[2]));
  c.globalAlpha = 1;
  c.restore();
  c.restore();
}

function shell(b) {
  const facade = eveWall(FACADE);
  // Roof items stand on the roof, behind the parapet.
  for (const item of b.roofItems) {
    if (item.type === "planter") {
      for (const [dx, r] of [[18, 16], [44, 20], [72, 15]]) cluster([[item.x + dx - 8, item.y - 16 - r * 0.6, r * 0.75], [item.x + dx + 6, item.y - 14 - r * 0.8, r * 0.8]], eve(LEAVES[(dx >> 3) % 3]));
    } else {
      box(item.x - 26, item.y - 44, 52, 44, 4, eve("#c9ccd2"));
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(item.x - 18, item.y - 36 + i * 7);
        c.lineTo(item.x + 18, item.y - 36 + i * 7);
        c.strokeStyle = ink(eve("#c9ccd2"));
        c.lineWidth = 1;
        c.stroke();
      }
    }
  }
  c.beginPath();
  b.skyline.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  paint(facade);
  // Parapet caps, and the stone base of the lobby.
  for (const roof of b.roofs) box(roof.x0 - 3, roof.y - PARAPET - 3, roof.x1 - roof.x0 + 6, 7, 2, eveWall("#f8f2e8"));
  box(b.x0 - 4, b.plinth, b.x1 - b.x0 + 8, -b.plinth, 1, eveWall("#cdbfae"));
}

// The top of the parapet cap of the roof over x.
const capAt = (b, x) => (b.roofs.find((roof) => x >= roof.x0 && x <= roof.x1) ?? b.roofs[0]).y - PARAPET - 3;

// The roof sign of a building: the machine name in bold on a panel with two short legs, in the look of the room
// signs. In the evening the letters light up, warm, on a dark panel. Its text stays at least 16 px on the screen.
// The hit gives the counts of the building, as the room sign.
function roofSign(b, n) {
  const font = "700 13px system-ui, sans-serif";
  c.font = font;
  const label = b.label.length > 28 ? `${b.label.slice(0, 27)}…` : b.label;
  const tw = c.measureText(label).width;
  const w = tw + 30;
  const h = 26;
  const legs = 12;
  const k = Math.max(1, 16 / (13 * v.zoom));
  const cx = (b.x0 + b.x1) / 2;
  const base = capAt(b, cx);
  const x0 = cx - (w * k) / 2;
  const y0 = base - (h + legs) * k;
  c.save();
  c.translate(x0, y0);
  c.scale(k, k);
  line = 1.5 / k;
  const post = eve("#9a8f84");
  box(w * 0.22 - 2, h - 2, 4, legs + 2, 1, post);
  box(w * 0.78 - 2, h - 2, 4, legs + 2, 1, post);
  shadow(w / 2 + 2, h + 3, w * 0.42, 2);
  box(0, 0, w, h, 8, v.dark ? "#2a2734" : "#fffdf8");
  rr(4, 4, 4, h - 8, 2);
  c.fillStyle = eve(b.rooms[0].accent);
  c.fill();
  if (v.dark) {
    c.shadowColor = `rgba(${LIGHT}, 0.85)`;
    c.shadowBlur = 10;
  }
  text(label, 17, h / 2 + 0.5, font, v.dark ? "#ffe8c4" : TEXT, "left");
  line = 1.5;
  c.restore();
  v.hits.push({ type: "sign", room: b, ...n, x0, y0, x1: x0 + w * k, y1: y0 + h * k });
}

// The network box on a roof: a small gray box with a green LED. Returns the point where its cable starts.
function netBox(b, x) {
  const y = capAt(b, x);
  box(x - 13, y - 18, 26, 18, 3, eve("#b9bec6"));
  blob(x + 6, y - 9, 2.4, "#5bd17a");
  return { x: x - 4, y: y - 18 };
}

// A network cable between the roofs of two buildings: a hanging curve. A soft light runs along it, left to right and
// back (3 s per way), while an agent of one of the two buildings works. With calm, no light runs.
function cable(a, b, busy) {
  const p0 = netBox(a, a.x1 - 26);
  const p2 = netBox(b, b.x0 + 26);
  const p1 = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 + 120 }; // The middle of the curve hangs 60 wu.
  c.beginPath();
  c.moveTo(p0.x, p0.y);
  c.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
  c.lineWidth = 3;
  c.strokeStyle = v.dark ? "#14161f" : "#3b3f4a";
  c.stroke();
  if (!busy || v.calm) return;
  const t = tri(v.time / 6);
  const at = (q0, q1, q2) => (1 - t) ** 2 * q0 + 2 * (1 - t) * t * q1 + t * t * q2;
  const x = at(p0.x, p1.x, p2.x);
  const y = at(p0.y, p1.y, p2.y);
  const glow = c.createRadialGradient(x, y, 0, x, y, 14);
  glow.addColorStop(0, "rgba(127, 212, 255, 0.6)");
  glow.addColorStop(1, "rgba(127, 212, 255, 0)");
  c.fillStyle = glow;
  c.fillRect(x - 14, y - 14, 28, 28);
  blob(x, y, 3, "#7fd4ff");
}

// The roofs: the cables between the buildings, then the roof signs. counts: host -> { count, working, blocked }.
function roofTops(layout, counts) {
  const none = { count: 0, working: 0, blocked: 0 };
  const bs = layout.buildings;
  for (let i = 0; i + 1 < bs.length; i++) {
    const busy = (counts.get(bs[i].host)?.working ?? 0) + (counts.get(bs[i + 1].host)?.working ?? 0) > 0;
    if (visible(bs[i].x1 - 60, bs[i].top - 60, bs[i + 1].x0 + 60, 0)) cable(bs[i], bs[i + 1], busy);
  }
  for (const b of bs) roofSign(b, counts.get(b.host) ?? none);
}

// Wall things: windows, frames, the clock.

function windowOn(d) {
  const { x, y, w, h } = d;
  const x0 = x - w / 2;
  box(x0, y, w, h, 4, eve("#fbf8f2"));
  const gx = x0 + 6;
  const gy = y + 6;
  const gw = w - 12;
  const gh = h - 12;
  const g = c.createLinearGradient(0, gy, 0, gy + gh);
  g.addColorStop(0, v.dark ? "#1b2648" : "#a9d4f2");
  g.addColorStop(1, v.dark ? "#33406b" : "#e3f1f9");
  rr(gx, gy, gw, gh, 2);
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  if (v.dark) {
    const rand = seeded(d.seed);
    for (let i = 0; i < 4; i++) blob(gx + 6 + rand() * (gw - 12), gy + 5 + rand() * (gh * 0.6), 0.9 + rand() * 0.6, "#f3efe0");
  } else {
    // A far tree line and a soft reflection.
    cluster([[gx + gw * 0.2, gy + gh, 16], [gx + gw * 0.45, gy + gh + 4, 18], [gx + gw * 0.8, gy + gh + 2, 15]], "#a9cf96", "#a9cf96");
    c.fillStyle = "rgba(255, 255, 255, 0.35)";
    c.beginPath();
    c.moveTo(gx + gw * 0.55, gy);
    c.lineTo(gx + gw * 0.75, gy);
    c.lineTo(gx + gw * 0.35, gy + gh);
    c.lineTo(gx + gw * 0.15, gy + gh);
    c.fill();
  }
  c.restore();
  c.strokeStyle = ink(eve("#fbf8f2"));
  c.lineWidth = 1.5;
  c.strokeRect(gx, gy, gw, gh);
  c.fillStyle = eve("#fbf8f2");
  c.fillRect(x - 2, gy, 4, gh);
  c.fillRect(gx, gy + gh * 0.42 - 2, gw, 4);
  box(x0 - 5, y + h - 2, w + 10, 6, 2, eve("#fbf8f2"));
}

const ART = [
  ["#f4a259", "#6fa8e8", "#f2cf5b"], ["#ee8fb8", "#7fd08f", "#a993e6"], ["#4fc9b8", "#f08a7e", "#f2cf5b"],
  ["#6fa8e8", "#f2cf5b", "#ee8fb8"], ["#f08a7e", "#4fc9b8", "#f4a259"], ["#7fd08f", "#6fa8e8", "#f2cf5b"],
];
function frame(d) {
  const { x, y, w, h, v: kind } = d;
  const x0 = x - w / 2;
  shadow(x + 2, y + h + 2, w * 0.45, 1.5);
  const poster = kind === 4;
  if (poster) box(x0, y, w, h, 1, eve("#fbf6ec"));
  else {
    box(x0, y, w, h, 2, eve(kind % 2 ? WOOD : "#3d4352"));
    box(x0 + 4, y + 4, w - 8, h - 8, 1, eve("#fbf6ec"));
  }
  if (!v.detail) return;
  const [a, b, k] = ART[kind].map(eve);
  const ix = x0 + 8;
  const iy = y + 8;
  const iw = w - 16;
  const ih = h - 16;
  c.save();
  c.beginPath();
  c.rect(ix, iy, iw, ih);
  c.clip();
  if (kind === 0) {
    blob(ix + iw * 0.68, iy + ih * 0.35, iw * 0.2, a);
    c.fillStyle = b;
    c.beginPath();
    c.ellipse(ix + iw * 0.3, iy + ih, iw * 0.6, ih * 0.45, 0, Math.PI, TAU);
    c.fill();
  } else if (kind === 1) {
    [a, b, k].forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(ix + iw * (0.12 + i * 0.28), iy + ih * (0.2 + (i % 2) * 0.15), iw * 0.2, ih * 0.7);
    });
  } else if (kind === 2) {
    c.globalAlpha = 0.85;
    blob(ix + iw * 0.38, iy + ih * 0.45, iw * 0.26, a);
    blob(ix + iw * 0.62, iy + ih * 0.58, iw * 0.24, b);
    c.globalAlpha = 1;
  } else if (kind === 3) {
    c.fillStyle = a;
    c.beginPath();
    c.moveTo(ix, iy + ih);
    c.lineTo(ix + iw * 0.38, iy + ih * 0.3);
    c.lineTo(ix + iw * 0.7, iy + ih);
    c.fill();
    c.fillStyle = b;
    c.beginPath();
    c.moveTo(ix + iw * 0.35, iy + ih);
    c.lineTo(ix + iw * 0.72, iy + ih * 0.45);
    c.lineTo(ix + iw * 1.1, iy + ih);
    c.fill();
    blob(ix + iw * 0.8, iy + ih * 0.22, iw * 0.09, k);
  } else if (kind === 4) {
    blob(ix + iw / 2, iy + ih * 0.42, iw * 0.32, a);
    c.fillStyle = b;
    c.fillRect(ix, iy + ih * 0.72, iw, ih * 0.1);
    c.fillStyle = k;
    c.fillRect(ix, iy + ih * 0.86, iw * 0.6, ih * 0.06);
  } else {
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(ix, iy + ih * (0.45 + i * 0.18));
      for (let s = 0; s <= 8; s++) c.lineTo(ix + (iw * s) / 8, iy + ih * (0.45 + i * 0.18) + Math.sin(s * 1.3 + i) * ih * 0.06);
      c.lineTo(ix + iw, iy + ih);
      c.lineTo(ix, iy + ih);
      c.fillStyle = [a, b, k][i];
      c.fill();
    }
  }
  c.restore();
  if (poster) {
    // Two strips of tape.
    c.fillStyle = "rgba(240, 226, 190, 0.85)";
    c.fillRect(x0 - 3, y - 3, 12, 6);
    c.fillRect(x0 + w - 9, y - 3, 12, 6);
  }
}

function clock(d, now) {
  const { x, y, r } = d;
  shadow(x + 2, y + r + 2, r * 0.7, 1.5);
  dot(x, y, r + 2, eve(SLATE));
  dot(x, y, r - 0.5, eve("#fffdf8"));
  if (!v.detail) return;
  c.strokeStyle = eve(TEXT);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    c.lineWidth = i % 3 ? 0.8 : 1.4;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * (r - 3.5), y + Math.sin(a) * (r - 3.5));
    c.lineTo(x + Math.cos(a) * (r - 1.5), y + Math.sin(a) * (r - 1.5));
    c.stroke();
  }
  const hours = (now.getHours() % 12) + now.getMinutes() / 60;
  const minutes = now.getMinutes() + now.getSeconds() / 60;
  const hand = (turn, len, w, color) => {
    const a = turn * TAU - Math.PI / 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  };
  hand(hours / 12, r * 0.5, 1.8, eve(TEXT));
  hand(minutes / 60, r * 0.75, 1.2, eve(TEXT));
  hand(now.getSeconds() / 60, r * 0.8, 0.6, eve("#e5534b"));
  blob(x, y, 1.4, eve(TEXT));
}

// The room: wall, door, sign, floor, furniture, plants, people, lights.

// The door. It opens while a person comes in or goes out (doorOpen of people.js): the leaf of a room door turns on
// its hinge at the left and shows a dim hall; the glass leaves of the lobby slide apart. The door is a hit: a click
// hires an agent for the room (main.js).
function door(r) {
  const d = r.door;
  const top = r.floorY - d.h;
  const k = doorOpen(r.id);
  const m = d.double ? 8 : 6;
  v.hits.push({ type: "door", room: r, x0: d.x - m, y0: top - (d.double ? 30 : 6), x1: d.x + d.w + m, y1: r.floorY });
  if (d.double) {
    box(d.x - 8, top - 30, d.w + 16, d.h + 30, 3, eve(SLATE));
    const g = c.createLinearGradient(0, top - 24, 0, r.floorY);
    g.addColorStop(0, v.dark ? "#26335a" : "#bfe1f4");
    g.addColorStop(1, v.dark ? "#2f4a4a" : "#cfe8c4");
    c.fillStyle = g;
    c.fillRect(d.x, top, d.w, d.h);
    c.save();
    c.beginPath();
    c.rect(d.x, top - 24, d.w, d.h + 24);
    c.clip();
    const slide = k * (d.w / 2 - 8);
    for (const [x, y, w, h] of [[d.x, top - 24, d.w, 18], [d.x - slide, top, d.w / 2 - 2, d.h], [d.x + d.w / 2 + 2 + slide, top, d.w / 2 - 2, d.h]]) {
      rr(x, y, w, h, 1.5);
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = ink(eve(SLATE));
      c.lineWidth = 1.5;
      c.stroke();
    }
    c.fillStyle = "rgba(255, 255, 255, 0.28)";
    for (const x of [d.x + 10 - slide, d.x + d.w / 2 + 12 + slide]) {
      c.beginPath();
      c.moveTo(x + 14, top + 6);
      c.lineTo(x + 26, top + 6);
      c.lineTo(x + 8, top + 70);
      c.lineTo(x - 4, top + 70);
      c.fill();
    }
    box(d.x + d.w / 2 - 9 - slide, top + d.h * 0.45, 3, 34, 1.5, eve("#d9dde3"));
    box(d.x + d.w / 2 + 6 + slide, top + d.h * 0.45, 3, 34, 1.5, eve("#d9dde3"));
    c.restore();
    return;
  }
  const leaf = mix(eve(((r.seed >> 3) & 1) === 0 ? WOOD : r.accent), "#2a1f24", 0.12 * k);
  box(d.x - 6, top - 6, d.w + 12, d.h + 6, 3, eve("#fbf8f2"));
  c.save();
  if (k) {
    box(d.x, top, d.w, d.h, 2, eveWall(mix(r.wall, "#3a3340", 0.55)));
    c.translate(d.x, 0);
    c.scale(1 - 0.78 * k, 1);
    c.translate(-d.x, 0);
  }
  box(d.x, top, d.w, d.h, 2, leaf);
  rr(d.x + 9, top + 12, d.w - 18, 50, 2);
  c.fillStyle = v.dark ? "#3a4870" : "#d8ecf6";
  c.fill();
  c.strokeStyle = ink(leaf);
  c.lineWidth = 1.5;
  c.stroke();
  box(d.x + 9, top + 76, d.w - 18, d.h - 92, 2, mix(leaf, "#ffffff", 0.1));
  dot(d.x + d.w - 10, top + d.h * 0.55, 3, eve("#e3c06a"));
  c.restore();
}

// The room sign: the project name in bold, a stripe in the accent color of the room, the counts. Under zoom 0.9 it
// grows (k) so that its text stays at least 15 px on the screen. It stays inside the room, also with a long name.
function sign(r, folks) {
  let working = 0;
  let blocked = 0;
  for (const p of folks) {
    if (p.state === "working") working++;
    if (p.state === "blocked") blocked++;
  }
  c.font = "700 11px system-ui, sans-serif";
  const label = r.label.length > 28 ? `${r.label.slice(0, 27)}…` : r.label;
  const tw = c.measureText(label).width;
  const w = tw + 26 + (working ? 24 : 0) + (blocked ? 24 : 0);
  const h = 22;
  const k = Math.min(Math.max(1, 15 / (11 * v.zoom)), (r.w - 16) / w);
  const x0 = Math.max(r.x + 8, Math.min(r.x + r.w - w * k - 8, r.sign.x - (w * k) / 2));
  // As it grows, it rises to the ceiling, away from the heads and their labels.
  const y0 = Math.max(r.y + 6, r.sign.y - h / 2 - (k - 1) * 3 * h);
  c.save();
  c.translate(x0, y0);
  c.scale(k, k);
  shadow(w / 2 + 2, h + 3, w * 0.42, 2);
  box(0, 0, w, h, 8, eve("#fffdf8"));
  rr(4, 4, 4, h - 8, 2);
  c.fillStyle = eve(r.accent);
  c.fill();
  text(label, 15, h / 2 + 0.5, "700 11px system-ui, sans-serif", eve(TEXT), "left");
  let x = 15 + tw + 9;
  for (const [count, color] of [[working, "#5bb974"], [blocked, "#e5534b"]]) {
    if (!count) continue;
    dot(x + 3, h / 2, 3.6, color);
    text(String(count), x + 9, h / 2 + 0.5, "600 10px system-ui, sans-serif", eve(TEXT), "left");
    x += 24;
  }
  c.restore();
  v.hits.push({ type: "sign", room: r, working, blocked, count: folks.length, x0, y0, x1: x0 + w * k, y1: y0 + h * k });
}

function floor(r) {
  const { x, w } = r;
  const top = r.floorY;
  if (r.lobby) {
    c.fillStyle = eve("#e7ddcd");
    c.fillRect(x, top, w, FLOOR);
    if (v.detail) {
      c.strokeStyle = eve("#d2c5b1");
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, top + 10);
      c.lineTo(x + w, top + 10);
      for (let px = x + 30; px < x + w; px += 60) {
        c.moveTo(px, top);
        c.lineTo(px - 4, top + 10);
        c.moveTo(px - 4, top + 10);
        c.lineTo(px - 9, top + FLOOR);
      }
      c.stroke();
    }
  } else if (r.carpet) {
    c.fillStyle = eve(mix(r.accent, r.wall, 0.25));
    c.fillRect(x, top, w, FLOOR);
  } else {
    const wood = eve("#c89f74");
    c.fillStyle = wood;
    c.fillRect(x, top, w, FLOOR);
    if (v.detail) {
      c.strokeStyle = ink(wood);
      c.globalAlpha = 0.35;
      c.lineWidth = 1;
      c.beginPath();
      for (let row = 0; row < 3; row++) {
        const y = top + (row * FLOOR) / 3;
        c.moveTo(x, y);
        c.lineTo(x + w, y);
        for (let px = x + ((row * 37 + r.seed) % 70); px < x + w; px += 70) {
          c.moveTo(px, y);
          c.lineTo(px - 2, y + FLOOR / 3);
        }
      }
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  // The skirting board at the back, the front edge of the slab.
  c.fillStyle = eveWall(mix(r.wall, "#ffffff", 0.45));
  c.fillRect(x, top - 4, w, 4);
  c.fillStyle = "rgba(60, 40, 30, 0.18)";
  c.fillRect(x, r.y + r.h - 2, w, 2);
}

// Soft shade under the ceiling and at the side walls: the room looks deep.
function shade(r) {
  const top = c.createLinearGradient(0, r.y, 0, r.y + 30);
  top.addColorStop(0, "rgba(40, 28, 20, 0.16)");
  top.addColorStop(1, "rgba(40, 28, 20, 0)");
  c.fillStyle = top;
  c.fillRect(r.x, r.y, r.w, 30);
  for (const [x, dir] of [[r.x, 1], [r.x + r.w, -1]]) {
    const g = c.createLinearGradient(x, 0, x + dir * 16, 0);
    g.addColorStop(0, "rgba(40, 28, 20, 0.12)");
    g.addColorStop(1, "rgba(40, 28, 20, 0)");
    c.fillStyle = g;
    c.fillRect(Math.min(x, x + dir * 16), r.y, 16, r.h);
  }
}

function lamps(r) {
  const shadeColor = eve(((r.seed >> 4) & 1) === 0 ? "#f4f1ea" : r.accent);
  for (const x of r.lamps) {
    c.beginPath();
    c.moveTo(x, r.y);
    c.lineTo(x, r.y + 18);
    c.strokeStyle = eve(SLATE);
    c.lineWidth = 1;
    c.stroke();
    c.beginPath();
    c.moveTo(x - 14, r.y + 32);
    c.quadraticCurveTo(x - 13, r.y + 18, x, r.y + 18);
    c.quadraticCurveTo(x + 13, r.y + 18, x + 14, r.y + 32);
    c.closePath();
    paint(shadeColor);
    if (v.dark) blob(x, r.y + 33, 3.5, "#fff1cf");
  }
}

// The task shelf: an open wall shelf with 2 boards. One folder per queued send of the agents of the room, in the
// color of its agent: 6 per board, the top board first, 12 at most. An empty board has a small plant or a book.
// The folder of a send that started stays on the shelf until its person takes it (carry "fetch").
function shelf(r, folks) {
  const { x, w } = r.shelf;
  const wood = eve(WOOD);
  const boards = [r.floorY - 112, r.floorY - 62];
  for (const y of boards) {
    for (const bx of [x + 10, x + w - 16]) box(bx, y + 4, 6, 12, [0, 0, 3, 3], eve(SLATE));
    box(x - 3, y, w + 6, 5, 1.5, wood);
  }
  const folders = folks.flatMap((p) => Array(Math.max(0, p.queued | 0) + (p.carry === "fetch" ? 1 : 0)).fill(p.color)).slice(0, 12);
  folders.forEach((color, i) => {
    const y = boards[Math.floor(i / 6)];
    const fx = x + 1 + (i % 6) * 13.6;
    const h = 30 - (i % 3);
    box(fx, y - h, 11, h, 1.5, eve(color));
    if (v.detail) box(fx + 2.5, y - h + 6, 6, 9, 1, eve("#fffdf8"));
  });
  if (!folders.length) {
    const px = x + w - 16;
    box(px - 8, boards[0] - 14, 16, 14, [1, 1, 4, 4], eve(POT));
    cluster([[px - 6, boards[0] - 18, 5], [px + 5, boards[0] - 19, 5], [px, boards[0] - 24, 6]], eve(LEAVES[0]));
  }
  if (folders.length <= 6) {
    box(x + 8, boards[1] - 7, 34, 7, 1.5, eve("#6fa8e8"));
    box(x + 11, boards[1] - 12, 28, 5, 1.5, eve("#f2cf5b"));
  }
}

function reception(r) {
  const { x, w, h } = r.reception;
  const b = r.base;
  shadow(x + w / 2, b + 1, w * 0.55);
  box(x, b - h, w, h, 4, eve(r.accent));
  box(x + 10, b - h + 12, w - 20, 8, 3, eve(mix(r.accent, "#ffffff", 0.35)));
  box(x - 6, b - h - 6, w + 12, 8, 3, eve(WHITE));
  // The mail tray on the counter top (t.y): the sheets of the conversations without an agent and the new cards go
  // in it (see sheets and trayCard).
  const t = r.tray;
  box(t.x - 30, t.y - 6, 60, 6, 1.5, eve(SLATE));
  // A small plant at the right end.
  const px = x + w - 24;
  c.save();
  sway(px, t.y - 12, 1.3, 1.5);
  for (const [dx, dy, a] of [[-6, -18, -0.5], [0, -24, 0], [6, -18, 0.5], [-3, -12, -0.8], [4, -13, 0.9]]) leaf(px + dx * 0.4, t.y - 11, dx, dy, a, eve(LEAVES[(dx + 9) % 3]), 7);
  c.restore();
  box(px - 7, t.y - 13, 14, 13, [1, 1, 4, 4], eve(POT));
}

// A leaf: an ellipse from a base point, with a center vein.
function leaf(x, y, dx, dy, angle, color, size) {
  c.save();
  c.translate(x + dx * 0.5, y + dy * 0.5);
  c.rotate(angle);
  c.beginPath();
  c.ellipse(0, 0, size * 0.42, size, 0, 0, TAU);
  paint(color);
  if (v.detail) {
    c.beginPath();
    c.moveTo(0, size * 0.85);
    c.lineTo(0, -size * 0.7);
    c.strokeStyle = mix(color, "#ffffff", 0.25);
    c.lineWidth = 0.8;
    c.stroke();
  }
  c.restore();
}

function pot(x, b, w, h, color) {
  shadow(x, b + 1, w * 0.7);
  c.beginPath();
  c.moveTo(x - w / 2, b - h);
  c.lineTo(x + w / 2, b - h);
  c.lineTo(x + w * 0.38, b);
  c.lineTo(x - w * 0.38, b);
  c.closePath();
  paint(color);
  box(x - w / 2 - 2, b - h - 4, w + 4, 6, 2, color);
}

const FLOOR_DRAW = {
  bench(d) {
    const { x, y: b } = d;
    shadow(x, b + 1, 60);
    for (const lx of [x - 48, x + 42]) box(lx, b - 26, 6, 26, 1.5, eve(SLATE));
    box(x - 56, b - 33, 112, 9, 3, eve(WOOD));
    box(x - 52, b - 41, 104, 9, 4, eve(mix(WOOD, "#ffffff", 0.25)));
    if (v.detail) {
      c.strokeStyle = ink(eve(WOOD));
      c.lineWidth = 1;
      c.beginPath();
      for (let sx = x - 36; sx < x + 50; sx += 22) {
        c.moveTo(sx, b - 32);
        c.lineTo(sx, b - 25);
      }
      c.stroke();
    }
  },
  bookshelf(d) {
    const { x, y: b } = d;
    const w = 72;
    const h = 134;
    const x0 = x - w / 2;
    const wood = eve(WOOD);
    shadow(x, b + 1, w * 0.6);
    box(x0, b - h, w, h, 3, wood);
    const back = mix(wood, "#3a2a24", 0.32);
    const rand = seeded(Math.round(x));
    for (let s = 0; s < 4; s++) {
      const sy = b - h + 6 + s * 32;
      box(x0 + 5, sy, w - 10, 27, 1, back);
      if (!v.detail) continue;
      let bx = x0 + 7;
      while (bx < x0 + w - 12) {
        const bw = 4 + rand() * 4;
        const bh = 16 + rand() * 9;
        if (rand() < 0.12) {
          bx += bw + 2;
          continue;
        }
        box(bx, sy + 27 - bh, bw, bh, 1, eve(GAME[Math.floor(rand() * 5)]));
        bx += bw + 0.5;
      }
    }
  },
  coffee(d) {
    const { x, y: b } = d;
    shadow(x, b + 1, 36);
    box(x - 30, b - 44, 60, 44, 3, eve(WHITE));
    c.strokeStyle = ink(eve(WHITE));
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x, b - 40);
    c.lineTo(x, b - 4);
    c.stroke();
    box(x - 26, b - 48, 52, 6, 2, eve(WOOD));
    box(x - 16, b - 84, 26, 36, 4, eve(SLATE));
    box(x - 11, b - 78, 16, 8, 2, eve("#2b2f3a"));
    box(x - 6, b - 64, 6, 5, 1, eve("#2b2f3a"));
    box(x - 7, b - 57, 8, 8, [1, 1, 3, 3], eve("#fffdf8"));
    blob(x + 5, b - 80, 1.4, "#7fd08f");
    box(x + 15, b - 57, 8, 8, [1, 1, 3, 3], eve("#ee8fb8"));
  },
  cooler(d) {
    const { x, y: b } = d;
    shadow(x, b + 1, 22);
    box(x - 15, b - 54, 30, 54, 3, eve(WHITE));
    box(x - 5, b - 40, 10, 5, 1, eve(SLATE));
    rr(x - 13, b - 92, 26, 38, 8);
    c.fillStyle = v.dark ? "rgba(120, 170, 220, 0.55)" : "rgba(150, 200, 240, 0.7)";
    c.fill();
    c.strokeStyle = "#7aa6cf";
    c.lineWidth = 1.5;
    c.stroke();
    c.fillStyle = "rgba(255, 255, 255, 0.4)";
    c.fillRect(x - 8, b - 86, 3, 26);
  },
  floorlamp(d) {
    const { x, y: b } = d;
    shadow(x, b + 1, 16);
    c.beginPath();
    c.ellipse(x, b - 2, 12, 3.5, 0, 0, TAU);
    paint(eve(SLATE));
    c.fillStyle = eve(SLATE);
    c.fillRect(x - 1.2, b - 124, 2.4, 122);
    c.beginPath();
    c.moveTo(x - 10, b - 142);
    c.lineTo(x + 10, b - 142);
    c.lineTo(x + 16, b - 120);
    c.lineTo(x - 16, b - 120);
    c.closePath();
    paint(v.dark ? "#ffe2ad" : eve("#f6efe2"));
  },
  snake(d) {
    const { x, y: b } = d;
    const potColor = eve(d.v % 2 ? WHITE : POT);
    c.save();
    sway(x, b - 22, d.phase, 1);
    for (const [dx, h, a] of [[-9, 50, -0.22], [9, 54, 0.2], [-3, 70, -0.06], [4, 62, 0.08], [-1, 44, 0.02]]) {
      const color = eve(dx % 2 ? LEAVES[1] : LEAVES[0]);
      c.save();
      c.translate(x + dx * 0.6, b - 22);
      c.rotate(a);
      c.beginPath();
      c.moveTo(-4, 0);
      c.quadraticCurveTo(-5, -h * 0.6, 0, -h);
      c.quadraticCurveTo(5, -h * 0.6, 4, 0);
      c.closePath();
      paint(color);
      if (v.detail) {
        c.beginPath();
        c.moveTo(-3.3, -2);
        c.quadraticCurveTo(-4.2, -h * 0.6, 0, -h + 2);
        c.strokeStyle = eve("#c9d98a");
        c.lineWidth = 0.9;
        c.stroke();
      }
      c.restore();
    }
    c.restore();
    pot(x, b, 26, 22, potColor);
  },
  monstera(d) {
    const { x, y: b } = d;
    c.save();
    sway(x, b - 26, d.phase, 1.6);
    const leaves = [[-26, -58, -0.9, 0], [24, -62, 0.85, 1], [-12, -84, -0.35, 2], [12, -90, 0.3, 0], [0, -66, 0.05, 1], [-30, -36, -1.25, 2]];
    for (const [dx, dy] of leaves) limb([[x, b - 26], [x + dx * 0.8, b + dy * 0.85]], 1.6, eve("#5f8a4f"));
    for (const [dx, dy, a, k] of leaves) {
      const color = eve(LEAVES[k]);
      c.save();
      c.translate(x + dx, b + dy);
      c.rotate(a);
      c.beginPath();
      c.ellipse(0, 0, 13, 17, 0, 0, TAU);
      paint(color);
      if (v.detail) {
        // The slits of a monstera leaf.
        c.strokeStyle = eveWall("#cfe3d0");
        c.lineWidth = 1.4;
        c.beginPath();
        for (const s of [-1, 1]) {
          for (const t of [-6, 1, 8]) {
            c.moveTo(s * 13 * Math.sqrt(1 - (t / 17) ** 2), t);
            c.lineTo(s * 6, t - 2);
          }
        }
        c.stroke();
        c.beginPath();
        c.moveTo(0, 16);
        c.lineTo(0, -14);
        c.strokeStyle = mix(color, "#ffffff", 0.25);
        c.lineWidth = 0.8;
        c.stroke();
      }
      c.restore();
    }
    c.restore();
    pot(x, b, 32, 26, eve(d.v % 2 ? POT : WHITE));
  },
  bigplant(d) {
    const { x, y: b } = d;
    c.save();
    sway(x, b - 36, d.phase, 1.2);
    limb([[x, b - 36], [x - 2, b - 110], [x + 3, b - 150]], 2.2, eve("#7a5a3e"));
    const rand = seeded(Math.round(x));
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const side = i % 2 ? 1 : -1;
      leaf(x + side * 3, b - 52 - t * 104, side * (14 + (1 - t) * 6), -8, side * (0.9 + rand() * 0.4), eve(LEAVES[i % 3]), 11 + (1 - t) * 4);
    }
    leaf(x + 3, b - 152, 0, -10, 0, eve(LEAVES[2]), 11);
    c.restore();
    pot(x, b, 40, 36, eve(WHITE));
  },
  pothos(d) {
    const { x, y } = d;
    const py = y + 58;
    c.beginPath();
    c.moveTo(x - 10, py - 12);
    c.lineTo(x, y);
    c.lineTo(x + 10, py - 12);
    c.strokeStyle = eve("#8a7a66");
    c.lineWidth = 1;
    c.stroke();
    c.save();
    sway(x, y, d.phase, 2);
    for (const [dx, len] of [[-9, 90], [-2, 120], [6, 70], [11, 104]]) {
      const color = eve(LEAVES[(dx + 12) % 3]);
      c.beginPath();
      c.moveTo(x + dx * 0.6, py);
      c.quadraticCurveTo(x + dx * 1.8, py + len * 0.5, x + dx, py + len);
      c.strokeStyle = eve("#5f8a4f");
      c.lineWidth = 1.2;
      c.stroke();
      for (let j = 1; j <= 5; j++) {
        const k = j / 5;
        const side = j % 2 ? 1 : -1;
        leaf(x + dx * (0.6 + 2.4 * k * (1 - k)) + side * 2, py + len * k, side * 5, 0, side * 1.1, color, 5);
      }
    }
    c.restore();
    box(x - 12, py - 13, 24, 14, [2, 2, 6, 6], eve(d.phase > 3 ? POT : WHITE));
  },
};

// The lounge: a rug, the TV with a game, the console, beanbags or a sofa.

function loungeBack(r, folks) {
  const L = r.lounge;
  const b = r.base;
  // The seats of the people that sit there, and of the people on their way to a seat.
  const gamers = folks.filter((p) => p.pose === "seat" || (p.pose === "walk" && !p.leaving && p.goal?.pose === "seat")).length;
  // The rug, flat on the floor.
  const rug = eve(mix(r.accent, "#ffffff", 0.15));
  box(L.rug.x, r.floorY + 4, L.rug.w, 14, 7, rug);
  if (v.detail) {
    rr(L.rug.x + 6, r.floorY + 7, L.rug.w - 12, 8, 4);
    c.strokeStyle = mix(rug, "#ffffff", 0.45);
    c.lineWidth = 1.2;
    c.stroke();
  }
  // The TV and its cabinet.
  const tv = L.tv;
  tvScreen(tv, gamers > 0);
  const cab = L.cabinet;
  shadow(cab.x + cab.w / 2, b + 1, cab.w * 0.55);
  const cabColor = eve(((r.seed >> 6) & 1) ? WHITE : WOOD);
  box(cab.x, b - cab.h, cab.w, cab.h - 3, 3, cabColor);
  c.strokeStyle = ink(cabColor);
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(cab.x + cab.w / 2, b - cab.h + 4);
  c.lineTo(cab.x + cab.w / 2, b - 7);
  c.stroke();
  box(cab.x + 6, b - 4, 4, 4, 1, eve(SLATE));
  box(cab.x + cab.w - 10, b - 4, 4, 4, 1, eve(SLATE));
  // The game console.
  box(L.console.x - 11, L.console.y - 8, 22, 8, 2, eve("#f7f5f0"));
  blob(L.console.x + 6, L.console.y - 4, 1.3, gamers ? "#6fa8e8" : "#9aa1ab");
  // Seats: one per done person, at least one. They have the size of the people (S).
  const count = Math.max(1, gamers);
  const seat = eve(r.accent);
  if (L.sofa) {
    const x0 = L.seats[count - 1].x - 30 * S;
    const x1 = L.seats[0].x + 18 * S;
    shadow((x0 + x1) / 2, b + 1, (x1 - x0) * 0.55);
    box(x0, b - 22 * S, x1 - x0, 18 * S, 8, seat);
    box(x0 + 6 * S, b - 29 * S, x1 - x0 - 6 * S, 10 * S, 7, mix(seat, "#ffffff", 0.2));
    box(x0 - 4 * S, b - 56 * S, 14 * S, 52 * S, 8, seat);
    box(x0 + 3, b - 6, 6, 6, 1, eve(WOOD));
    box(x1 - 9, b - 6, 6, 6, 1, eve(WOOD));
  } else {
    for (let i = 0; i < count; i++) {
      const s = L.seats[i];
      grow(s.x, b);
      shadow(0, 1, 24);
      c.beginPath();
      c.moveTo(-23, -2);
      c.bezierCurveTo(-28, -20, -16, -30, -2, -27);
      c.bezierCurveTo(12, -32, 26, -20, 22, -2);
      c.closePath();
      paint(i % 2 ? mix(seat, "#ffffff", 0.18) : seat);
      shrink();
    }
  }
}

function tvScreen(tv, on) {
  const x0 = tv.x - tv.w / 2;
  const y0 = tv.y - tv.h / 2;
  box(tv.x - 3, y0 + tv.h, 6, 8, 1, eve(SLATE));
  box(x0, y0, tv.w, tv.h, 4, "#2b2f3a");
  const sx = x0 + 4;
  const sy = y0 + 4;
  const sw = tv.w - 8;
  const sh = tv.h - 8;
  c.save();
  rr(sx, sy, sw, sh, 2);
  c.clip();
  c.fillStyle = on ? "#1e2a46" : "#262d3a";
  c.fillRect(sx, sy, sw, sh);
  if (on) {
    // An original small game: blocks at the top, a ball, a paddle. The blocks change every 3 s.
    const t = v.time * (v.calm ? 0.4 : 1);
    const step = Math.floor(t / 3);
    const bw = sw / 7;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 7; col++) {
        if (((row * 7 + col) * 37 + step * 11) & 4) continue;
        c.fillStyle = GAME[(row + col) % 5];
        c.fillRect(sx + col * bw + 1, sy + 3 + row * 5, bw - 2, 3.6);
      }
    }
    const bx = sx + 3 + tri(t * 0.31) * (sw - 6);
    const by = sy + 20 + tri(t * 0.47) * (sh - 27);
    blob(bx, by, 1.8, "#fffdf8");
    const px = Math.min(sx + sw - 8, Math.max(sx + 8, bx));
    c.fillStyle = "#f4f1ea";
    c.fillRect(px - 7, sy + sh - 4, 14, 2.4);
  } else {
    c.fillStyle = "rgba(255, 255, 255, 0.07)";
    c.beginPath();
    c.moveTo(sx + sw * 0.5, sy);
    c.lineTo(sx + sw * 0.7, sy);
    c.lineTo(sx + sw * 0.35, sy + sh);
    c.lineTo(sx + sw * 0.15, sy + sh);
    c.fill();
  }
  c.restore();
}

const LID = { claude: "#d97757" };

// The logo of the kind on the back of the lid.
function logo(kind, x, y, dim) {
  const color = dim ? "#6b7280" : kind === "claude" ? LID.claude : eve(SLATE);
  c.strokeStyle = color;
  c.fillStyle = color;
  if (kind === "claude") {
    c.lineWidth = 1.3;
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      c.moveTo(x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8);
      c.lineTo(x + Math.cos(a) * 4.4, y + Math.sin(a) * 4.4);
    }
    c.stroke();
  } else if (kind === "pi") {
    text("π", x, y + 0.3, "700 10px Georgia, serif", color);
  } else if (kind === "codex") {
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(x, y, 3.8, 0, TAU);
    c.stroke();
    blob(x, y, 1.2, color);
  } else {
    c.lineWidth = 1;
    c.beginPath();
    c.arc(x, y, 4.4, 0, TAU);
    c.stroke();
    text((kind || "?").slice(0, 1).toUpperCase(), x, y + 0.4, "700 5.5px system-ui, sans-serif", color);
  }
}

// A desk, with or without a person. Origin: the middle of the desk, on the floor (base).
function desk(r, d, i, p) {
  const b = d.y;
  grow(d.x, b);
  const topColor = eve(((r.seed >> 9) & 1) ? WOOD : WHITE);
  const body = eve(((r.seed >> 9) & 1) ? WHITE : mix(WOOD, "#ffffff", 0.15));
  const chair = eve(((r.seed >> 10) & 1) ? SLATE : r.accent);
  shadow(0, 1, 64, 4);
  const look = p && lookOf(p);
  const sat = p && p.pose === "desk";
  const state = sat ? p.state : null;
  const br = sat ? breath(p, look) : 0;
  const t = v.time;
  const sip = state === "working" && (t + (p.h % 13)) % (20 + (p.h % 20)) < 2.4;
  // A fading person (calm), and an unknown agent at 70 %.
  const alpha = sat ? (p.alpha ?? 1) * (state === "unknown" ? 0.7 : 1) : 1;

  // The chair: its back behind the person, its base under the desk.
  // A desk without an agent has its chair pushed in.
  if (p) box(-16, -78, 32, 50, 8, chair);
  else box(-14, -62, 28, 30, 7, chair);
  c.save();
  c.globalAlpha = alpha;
  if (sat) {
    box(-3.5, -66 + br, 7, 9, 2, look.skin);
    box(-15, -58 + br, 30, 36, [10, 10, 3, 3], look.shirt);
    // The arms: on the keyboard, one up and waving (blocked), or one with the mug (a sip).
    const left = [[-13, -53 + br], [-21, -40]];
    limb(left, 6.5, look.shirt);
    if (state === "blocked") {
      const a = Math.sin(t * 2.2) * (v.calm ? 0.12 : 0.35) - 0.12;
      const ex = 22;
      const ey = -70;
      const hx = ex + Math.sin(a) * 16;
      const hy = ey - Math.cos(a) * 16;
      limb([[13, -53 + br], [ex, ey], [hx, hy]], 6.5, look.shirt);
      dot(hx, hy - 2, 3.8, look.skin);
    } else if (sip) {
      limb([[13, -53 + br], [20, -45], [9, -61]], 6.5, look.shirt);
    } else limb([[13, -53 + br], [21, -40]], 6.5, look.shirt);
    headFront(0, -71 + br, look, {
      closed: blinking(p), mouth: state === "blocked" ? "o" : "smile",
      lit: state === "working" ? (v.dark ? 0.42 : 0.22) : 0,
    });
    if (sip) {
      box(6, -68, 9, 10, 2, eve(WHITE));
      dot(9, -61, 3.3, look.skin);
    }
  }
  c.restore();
  // Under the desk: the chair base, and the legs of a seated person.
  box(-1.5, -18, 3, 12, 1, eve(SLATE));
  box(-15, -7, 30, 3, 1.5, eve(SLATE));
  for (const x of [-14, 0, 14]) dot(x, -2.3, 2, eve("#2b2f3a"));
  if (sat) {
    c.save();
    c.globalAlpha = alpha;
    box(-10, -17, 7, 14, 2, eve(TROUSERS));
    box(3, -17, 7, 14, 2, eve(TROUSERS));
    c.beginPath();
    c.ellipse(-7, -2.5, 5, 2.6, 0, 0, TAU);
    c.ellipse(7, -2.5, 5, 2.6, 0, 0, TAU);
    paint(eve("#3a3f4b"));
    c.restore();
  }
  // The desk: legs, a drawer block at the right, the modesty panel and the top.
  box(-55, -33, 5, 33, 1.5, eve(SLATE));
  box(22, -33, 33, 32, 2, body);
  box(26, -28, 25, 11, 1.5, body);
  box(26, -15, 25, 11, 1.5, body);
  box(35, -23.5, 7, 2, 1, eve(SLATE));
  box(35, -10.5, 7, 2, 1, eve(SLATE));
  box(-50, -33, 72, 16, 1.5, mix(body, "#3a2a24", 0.08));
  box(-59, -38, 118, 6, 2, topColor);

  // The laptop: open with the kind logo when the person sits at the desk, else closed.
  const open = sat;
  if (open) {
    const dim = state === "unknown";
    const glow = state === "working" ? `rgba(255, 238, 200, ${v.dark ? 0.95 : 0.75})` : state === "blocked" ? `rgba(240, 110, 100, ${0.55 + 0.25 * Math.sin(t * 2)})` : null;
    rr(-15, -54, 30, 17, 2.5);
    if (glow) {
      c.save();
      c.shadowColor = glow;
      c.shadowBlur = (v.dark ? 16 : 10) * v.zoom;
      c.strokeStyle = glow;
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }
    paint(dim ? eve("#3b4250") : eve("#d6dae0"), dim ? "#2a2f3a" : eve("#9aa1ab"));
    logo(p.kind, 0, -45.5, dim);
    box(-18, -39, 36, 2.5, 1, dim ? eve("#3b4250") : eve("#c3c8cf"));
  } else box(-16, -41, 32, 3.5, 1.5, eve("#d6dae0"));

  // The hands on the keyboard: small alternating typing moves.
  if (sat) {
    c.save();
    c.globalAlpha = alpha;
    const typing = state === "working" ? (v.calm ? 0.35 : 1) : 0;
    dot(-21, -39.5 - Math.max(0, Math.sin(t * 9)) * 1.4 * typing, 3.3, look.skin);
    if (state !== "blocked" && !sip) dot(21, -39.5 - Math.max(0, Math.sin(t * 9 + Math.PI)) * 1.4 * typing, 3.3, look.skin);
    c.restore();
  }
  // The mug. Unread sheets take the right part of the desk: the mug goes to the left part.
  const mx = v.papers.owners.has(p?.key) ? -46 : 30;
  if (!sip) {
    box(mx, -48, 9, 10, [1, 1, 2.5, 2.5], eve(i % 2 ? WHITE : r.accent));
    c.beginPath();
    c.arc(mx + 9.5, -43, 3, -Math.PI / 2, Math.PI / 2);
    c.strokeStyle = ink(eve(i % 2 ? WHITE : r.accent));
    c.lineWidth = 1.4;
    c.stroke();
  }
  // A desk item from the seed of the room, not under the unread sheets.
  if (v.detail && !v.papers.owners.has(p?.key)) {
    const kind = (r.seed >> (i % 8)) % 3;
    if (kind === 0) {
      box(-48, -46, 10, 8, [1, 1, 3, 3], eve(POT));
      cluster([[-46, -50, 3.6], [-40, -50, 3.6], [-43, -54, 3.8]], eve(LEAVES[i % 3]));
    } else if (kind === 1) {
      box(-52, -41, 22, 3, 1, eve("#fffdf8"));
      box(-50, -43.5, 20, 3, 1, eve("#fdf6e6"));
    }
  }
  // The name tag on the modesty panel.
  if (p && v.tags) nameTag(p, -14, -25);
  shrink();
  // A desk without an agent is a hit: a click hires an agent for the room (main.js).
  if (!p) v.hits.push({ type: "free-desk", room: r, desk: i, x0: d.x - 60 * S, y0: b - 62 * S, x1: d.x + 60 * S, y1: b });
  if (sat) v.hits.push({ type: "person", p, x0: d.x - 24 * S, y0: b - (state === "blocked" ? 128 : 84) * S, x1: d.x + 24 * S, y1: b - 37 * S });
}

function nameTag(p, x, y) {
  c.font = "600 8.5px system-ui, sans-serif";
  let name = p.name;
  while (name.length > 3 && c.measureText(name).width > 58) name = name.slice(0, -1);
  if (name !== p.name) name = `${name.slice(0, -1)}…`;
  const w = c.measureText(name).width + 14;
  box(x - w / 2, y - 6.5, w, 13, 4, eve("#fffdf8"));
  rr(x - w / 2 + 1.5, y - 5, 3, 10, 1.5);
  c.fillStyle = eve(p.color);
  c.fill();
  text(name, x - w / 2 + 8, y + 0.4, "600 8.5px system-ui, sans-serif", eve(TEXT), "left");
}

// The middle of a person in world units, by pose.
const LIFT = { desk: 62, seat: 38, rug: 14, walk: 50 };
export const middleOf = (p) => ({ x: p.spot.x, y: p.spot.y - LIFT[p.pose] * S });

// The selected person (its panel is open): a soft halo in its color that breathes slowly (still with calm).
function halo(p) {
  const { x, y } = middleOf(p);
  const r = 58 * S;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, p.color);
  g.addColorStop(1, `${p.color}00`);
  c.globalAlpha = 0.4 + (v.calm ? 0 : 0.15 * Math.sin(v.time * 1.3));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}

// Evening: lamps on with a soft warm cone, the glow of the laptops and the TV.
function lights(r, folks) {
  if (!v.dark) return;
  c.save();
  c.globalCompositeOperation = "lighter";
  for (const x of r.lamps) {
    const top = r.y + 32;
    const bottom = r.floorY + 16;
    const g = c.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, `rgba(${LIGHT}, 0.16)`);
    g.addColorStop(1, `rgba(${LIGHT}, 0)`);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 12, top);
    c.lineTo(x + 12, top);
    c.lineTo(x + 78, bottom);
    c.lineTo(x - 78, bottom);
    c.fill();
    const bulb = c.createRadialGradient(x, top, 0, x, top, 30);
    bulb.addColorStop(0, `rgba(${LIGHT}, 0.4)`);
    bulb.addColorStop(1, `rgba(${LIGHT}, 0)`);
    c.fillStyle = bulb;
    c.fillRect(x - 30, top - 30, 60, 60);
  }
  for (const d of r.decor) {
    if (d.type !== "floorlamp") continue;
    const g = c.createRadialGradient(d.x, d.y - 128, 0, d.x, d.y - 128, 70);
    g.addColorStop(0, `rgba(${LIGHT}, 0.32)`);
    g.addColorStop(1, `rgba(${LIGHT}, 0)`);
    c.fillStyle = g;
    c.fillRect(d.x - 70, d.y - 198, 140, 140);
  }
  for (const p of folks) {
    if (p.pose !== "desk" || (p.state !== "working" && p.state !== "blocked")) continue;
    const { x, y } = p.spot;
    const color = p.state === "working" ? "255, 236, 200" : "240, 110, 100";
    const g = c.createRadialGradient(x, y - 50 * S, 0, x, y - 50 * S, 44 * S);
    g.addColorStop(0, `rgba(${color}, 0.26)`);
    g.addColorStop(1, `rgba(${color}, 0)`);
    c.fillStyle = g;
    c.fillRect(x - 44 * S, y - 94 * S, 88 * S, 88 * S);
  }
  if (folks.some((p) => p.pose === "seat")) {
    const tv = r.lounge.tv;
    const g = c.createRadialGradient(tv.x, tv.y, 0, tv.x, tv.y, 90);
    g.addColorStop(0, "rgba(120, 160, 255, 0.2)");
    g.addColorStop(1, "rgba(120, 160, 255, 0)");
    c.fillStyle = g;
    c.fillRect(tv.x - 90, tv.y - 90, 180, 180);
  }
  c.restore();
}

// The filing cabinet under the task shelf: two drawers in light metal, handles and label holders. With read papers
// today (v.papers.filed), the top drawer is a little open and the papers peek out.
function cabinet(r) {
  const { x, w, h } = r.cabinet;
  const b = r.base;
  const body = eve("#c3c9d1");
  const front = mix(body, "#ffffff", 0.3);
  const filed = Math.min(3, v.papers.filed);
  shadow(x + w / 2, b + 1, w * 0.62);
  box(x + 3, b - 5, 5, 5, 1, eve(SLATE));
  box(x + w - 8, b - 5, 5, 5, 1, eve(SLATE));
  box(x, b - h, w, h - 3, 3, body);
  const dh = (h - 14) / 2;
  for (let i = 0; i < 2; i++) {
    const open = i === 0 && filed ? 3 : 0;
    const dy = b - h + 4 + i * (dh + 3) + open;
    if (open) {
      c.fillStyle = eve("#59606c");
      c.fillRect(x + 5, dy - open, w - 10, open);
      for (let j = 0; j < filed; j++) box(x + 9 + j * 9, dy - open - 3 + (j % 2), 9, 5, 1, eve(j % 2 ? "#fdf6e6" : "#fffdf8"));
    }
    box(x + 4, dy, w - 8, dh, 2, front);
    if (v.detail) box(x + w / 2 - 6, dy + 3.5, 12, 6, 1, eve("#fffdf8"));
    box(x + w / 2 - 7, dy + dh - 7, 14, 3.5, 1.5, eve(SLATE));
  }
  v.hits.push({ type: "cabinet", room: r, x0: x - 2, y0: b - h - 8, x1: x + w + 2, y1: b });
}

// A sheet of paper that lies flat, seen a little from above: x, y is the middle of its bottom edge.
function flatSheet(x, y, angle, fill = "#fffdf8") {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(-16, 0);
  c.lineTo(16, 0);
  c.lineTo(12, -7);
  c.lineTo(-12, -7);
  c.closePath();
  paint(eve(fill));
  c.restore();
}

// The unread sheets of one desk or of the mail tray, at PAPER size: at most 3 drawn, each a little rotated, a soft
// amber glow under them that breathes slowly (none with calm), and a round amber badge with the count. The badge
// keeps a radius of at least 8.5 px on the screen, so you see it at the fit zoom.
const PAPER = 1.6;
const AMBER = "#f4a259";
function sheets(st) {
  const { x, y, list } = st;
  const n = Math.min(3, list.length);
  if (!v.calm) {
    const a = 0.12 + 0.08 * Math.sin((v.time * TAU) / 3);
    c.save();
    c.translate(x, y - 6);
    c.scale(1, 0.6);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 40);
    g.addColorStop(0, `rgba(244, 162, 89, ${a})`);
    g.addColorStop(1, "rgba(244, 162, 89, 0)");
    c.fillStyle = g;
    c.fillRect(-40, -40, 80, 80);
    c.restore();
  }
  grow(x, y, PAPER);
  for (let i = 0; i < n; i++) flatSheet([0, 2.5, -2][i], -i * 2.6, [-0.05, 0.06, -0.025][i]);
  if (v.detail) {
    c.strokeStyle = eve("#b9b2a6");
    c.lineWidth = 0.7;
    c.beginPath();
    for (const [dx, w, dy] of [[-7, 13, 4.6], [-6, 9, 2.4]]) {
      c.moveTo(dx, -(n - 1) * 2.6 - dy);
      c.lineTo(dx + w, -(n - 1) * 2.6 - dy);
    }
    c.stroke();
  }
  shrink();
  const r = Math.max(8, 8.5 / v.zoom);
  const bx = x + 22 + r * 0.3;
  const by = y - 18 - r * 0.6;
  c.beginPath();
  c.arc(bx, by, r, 0, TAU);
  c.fillStyle = AMBER;
  c.fill();
  c.lineWidth = Math.max(1.5, 1.6 / v.zoom);
  c.strokeStyle = "#fffdf8";
  c.stroke();
  text(String(list.length), bx, by + r * 0.06, `700 ${r * 1.1}px system-ui, sans-serif`, "#3a2410");
  v.hits.push({ type: "sheets", stack: st, x0: x - 27, y0: Math.min(y - 28, by - r), x1: Math.max(x + 27, bx + r), y1: y + 3 });
}

// A sheet in the air: it flies to a filing cabinet or fades. flat: 0 lies flat, 1 faces you.
function looseSheet(s) {
  c.save();
  c.globalAlpha = s.alpha;
  c.translate(s.x, s.y);
  c.rotate(s.angle);
  c.scale(s.scale, s.scale * s.flat);
  box(-10, -13, 20, 26, 1.5, eve("#fffdf8"));
  c.fillStyle = eve("#cfc8bc");
  for (let i = 0; i < 4; i++) c.fillRect(-6, -8 + i * 5, i % 2 ? 9 : 12, 1.4);
  c.restore();
}

// The paper plane of a new card: side view, its nose in the flight direction, the wing up.
function plane(pl) {
  c.save();
  c.globalAlpha = pl.alpha;
  c.translate(pl.x, pl.y);
  c.rotate(pl.angle);
  c.scale(pl.scale, pl.scale * (pl.flip ? -1 : 1));
  c.beginPath();
  c.moveTo(18, 0);
  c.lineTo(-15, -10);
  c.lineTo(-9, 0);
  c.lineTo(-15, 6);
  c.closePath();
  paint(eve("#fffdf8"));
  c.beginPath();
  c.moveTo(18, 0);
  c.lineTo(-12, -5);
  c.lineTo(-9, 0);
  c.closePath();
  paint(eve("#e9e3d6"));
  c.restore();
}

// The new card in the mail tray, a little rotated, on the sheets: white with a stripe in the primary blue.
function trayCard(r, alpha) {
  const t = r.tray;
  c.save();
  c.globalAlpha = alpha;
  grow(t.x + 3, t.y - 2, PAPER);
  const y = -2 - Math.min(3, v.papers.trayCount) * 2.6;
  flatSheet(0, y, 0.08);
  c.translate(0, y);
  c.rotate(0.08);
  c.fillStyle = eve("#6fa8e8");
  c.fillRect(-11.5, -6.5, 23, 2);
  shrink();
  c.restore();
}

function drawRoom(r, folks, now) {
  const { x, y, w, h } = r;
  const P = v.papers;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = eveWall(r.wall);
  c.fillRect(x, y, w, h);
  c.fillStyle = eveWall(mix(r.wall, "#7a6250", 0.13));
  c.fillRect(x, r.floorY - 46, w, 46);
  c.fillStyle = eveWall(mix(r.wall, "#ffffff", 0.4));
  c.fillRect(x, r.floorY - 49, w, 3);
  for (const d of r.decor) {
    if (d.type === "window") windowOn(d);
    else if (d.type === "frame") frame(d);
    else if (d.type === "clock") clock(d, now.date);
  }
  door(r);
  floor(r);
  shade(r);
  lamps(r);
  sign(r, folks);
  shelf(r, folks);
  cabinet(r);
  if (r.reception) reception(r);
  loungeBack(r, folks);
  for (const d of r.decor) FLOOR_DRAW[d.type]?.(d);
  const chosen = folks.find((p) => p.key === v.selected);
  if (chosen) halo(chosen);
  const atDesk = new Map();
  for (const p of folks) atDesk.set(p.desk, p);
  r.desks.forEach((d, i) => desk(r, d, i, atDesk.get(i)));
  for (const p of folks) if (p.pose === "seat") gamer(r, p);
  for (const p of folks) if (p.pose === "rug") sleeper(r, p);
  for (const st of P.stacks) if (st.room === r) sheets(st);
  const mail = r.lobby && r.host === "local"; // The mail tray of this computer gets the new cards.
  if (mail && P.card) trayCard(r, P.card);
  for (const p of folks) if (p.pose === "walk") walker(p);
  for (const s of P.loose) if (s.room === r.id) looseSheet(s);
  if (mail && P.plane) plane(P.plane);
  for (const p of folks) if (p.pose !== "walk") bubbles(p, now.perf);
  lights(r, folks);
  c.restore();
}

// The scene: v = { layout, people, cam, width, height, time, calm, dark, hits, selected, papers, hiring, yard, outside }.
// Draws only the rooms in the view. yard: draws the game, or null when it is off. outside: the people out on the lawn
// of the game ({ p, x, y, alpha, role }), for their labels. selected: the key of the person whose panel is open, or null. papers: { stacks, owners,
// loose, filed, trayCount, plane, card } (see paperView of main.js). hiring: room id -> { name } of the agent on its way.
const NO_PAPERS = { stacks: [], owners: new Set(), loose: [], filed: 0, trayCount: 0, plane: null, card: 0 };
export function drawScene(ctx, view) {
  c = ctx;
  v = view;
  v.papers ??= NO_PAPERS;
  const { cam, width, height, layout } = view;
  v.zoom = cam.zoom;
  v.detail = cam.zoom >= 0.5;
  v.tags = cam.zoom >= 0.9;
  const hw = width / 2 / cam.zoom;
  const hh = height / 2 / cam.zoom;
  v.rect = { x0: cam.x - hw, y0: cam.y - hh, x1: cam.x + hw, y1: cam.y + hh };
  c.lineJoin = "round";
  c.lineCap = "round";
  sky(width, height);
  c.save();
  c.translate(width / 2, height / 2);
  c.scale(cam.zoom, cam.zoom);
  c.translate(-cam.x, -cam.y);
  far(layout);
  ground(layout);
  for (const b of layout.buildings) shell(b);
  const byRoom = new Map();
  const counts = new Map(); // host -> { count, working, blocked }
  for (const p of view.people) {
    const n = counts.get(p.room.host) ?? { count: 0, working: 0, blocked: 0 };
    n.count++;
    if (p.state === "working") n.working++;
    if (p.state === "blocked") n.blocked++;
    counts.set(p.room.host, n);
    if (p.away) continue; // Out in the yard: the game draws it (view.outside).
    if (!byRoom.has(p.room)) byRoom.set(p.room, []);
    byRoom.get(p.room).push(p);
  }
  roofTops(layout, counts);
  const now = { date: new Date(), perf: performance.now() };
  const shown = [];
  for (const r of layout.rooms) {
    if (!visible(r.x - 20, r.y - 20, r.x + r.w + 20, r.y + r.h + 20)) continue;
    drawRoom(r, byRoom.get(r) ?? [], now);
    shown.push(...(byRoom.get(r) ?? []));
  }
  view.yard?.(); // The game in front of the buildings (yard-draw.js), over the rooms.
  c.restore();
  if (!v.tags) personTags(shown, now.perf);
  hiringTags();
}

// "Hiring <name>...": a small label above the door (and its sign) of a room that waits for a new agent (v.hiring:
// room id -> { name }). In screen pixels, in the card look of the mod, with a stripe in the accent color of the room.
function hiringTags() {
  const { cam, width, height } = v;
  for (const [id, { name }] of v.hiring ?? []) {
    const r = v.layout.byId.get(id);
    if (!r) continue;
    const sign = v.hits.find((o) => o.type === "sign" && o.room === r);
    const wx = sign ? (sign.x0 + sign.x1) / 2 : r.door.x + r.door.w / 2;
    const wy = sign ? sign.y0 : r.floorY - r.door.h;
    const x = (wx - cam.x) * cam.zoom + width / 2;
    const y = (wy - cam.y) * cam.zoom + height / 2 - 6;
    c.font = TAG.font;
    let label = `Hiring ${name}...`;
    if (c.measureText(label).width > 220) label = `Hiring ${name.slice(0, 16)}…`;
    const w = Math.ceil(c.measureText(label).width) + 30;
    const h = 22;
    const x0 = Math.round(Math.min(Math.max(8, x - w / 2), width - w - 8));
    const y0 = Math.round(y - h);
    c.save();
    c.shadowColor = v.dark ? "rgba(0, 0, 0, 0.35)" : "rgba(40, 30, 20, 0.18)";
    c.shadowBlur = 10;
    c.shadowOffsetY = 3;
    rr(x0 + 0.5, y0 + 0.5, w - 1, h - 1, 8);
    c.fillStyle = v.dark ? "#22252f" : "#fffdf8";
    c.fill();
    c.restore();
    c.strokeStyle = v.dark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.08)";
    c.lineWidth = 1;
    c.stroke();
    rr(x0 + 5, y0 + 5, 4, h - 10, 2);
    c.fillStyle = r.accent;
    c.fill();
    text(label, x0 + 16, y0 + h / 2 + 0.5, TAG.font, v.dark ? "#ecebf3" : "#2b2b33", "left");
  }
}

// Under zoom 0.9 (no name tags): one label per person above its head, or above its bubble, at a fixed size on the
// screen, in the agent color. Drawn in screen pixels after the rooms, so no room clips it. The labels are hits too:
// click, right-click and hover work as on the person (a person that goes home stays not clickable, see main.js).
const TAG = { font: "600 12px system-ui, sans-serif", h: 18, max: 84, pad: 7, tip: 5 };
// The top of the person, or of its bubble, above its spot, in the units of the people.
function topOf(p, now) {
  const bubble = (p.alpha ?? 1) >= 1;
  if (p.pose === "desk") return bubble && p.state === "blocked" ? 132 : bubble && p.state === "unknown" ? 112 : 86;
  if (p.pose === "rug") return bubble && now - p.since > 180000 ? 68 : 50;
  return p.pose === "seat" ? 76 : 100;
}
// Dark text on a light fill, white text on a dark fill.
function onColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? "#1f1a14" : "#ffffff";
}
function personTags(folks, now) {
  const { cam, width, height } = v;
  const toX = (x) => (x - cam.x) * cam.zoom + width / 2;
  const toY = (y) => (y - cam.y) * cam.zoom + height / 2;
  c.font = TAG.font;
  const tags = [];
  // The people of the rooms, and the people out on the lawn (a soldier or a gardener of the game, a hat on the head).
  const all = [
    ...folks.map((p) => ({ p, x: p.spot.x, y: p.spot.y, top: topOf(p, now), alpha: p.alpha ?? 1 })),
    ...(v.outside ?? []).map((o) => ({ p: o.p, x: o.x, y: o.y, top: 106, alpha: o.alpha, out: o })),
  ];
  for (const { p, x: wx, y: wy, top, alpha: seen, out } of all) {
    const alpha = seen * (p.leaving ? 0.5 : p.state === "unknown" ? 0.7 : 1);
    if (alpha <= 0) continue;
    const dotW = p.state === "blocked" ? 10 : 0;
    const x = toX(wx);
    const head = toY(wy - top * S);
    // Names off: a small label in the agent color, with only the red dot of a blocked agent.
    let name = "";
    let w = dotW ? 2 * TAG.pad + 6 : 14;
    if (v.names !== false) {
      name = p.name;
      while (name.length > 1 && c.measureText(name).width > TAG.max - 2 * TAG.pad - dotW) name = name.slice(0, -1);
      if (name !== p.name) name = `${name.slice(0, -1)}…`;
      w = Math.ceil(c.measureText(name).width) + 2 * TAG.pad + dotW;
    }
    tags.push({ p, out, name, w, h: TAG.h, dotW, alpha, x, head, x0: x - w / 2, y0: head - TAG.tip - TAG.h });
  }
  // Overlaps. A label over a room sign moves to the right of the sign. Then, from left to right, a label goes up one
  // step while it overlaps a sign or a label placed before it.
  const placed = v.hits.filter((o) => o.type === "sign")
    .map((o) => ({ x0: toX(o.x0), y0: toY(o.y0), w: (o.x1 - o.x0) * cam.zoom, h: (o.y1 - o.y0) * cam.zoom }));
  const over = (t, o) => t.x0 < o.x0 + o.w && o.x0 < t.x0 + t.w && t.y0 < o.y0 + o.h && o.y0 < t.y0 + TAG.h;
  for (const t of tags) {
    const sign = placed.find((o) => over(t, o));
    if (sign) t.x0 = sign.x0 + sign.w + 3;
  }
  tags.sort((a, b) => a.x0 - b.x0);
  for (const t of tags) {
    while (placed.some((o) => over(t, o))) t.y0 -= TAG.h + 3;
    placed.push(t);
    // The tip points down from the label, as near to the person as the label allows.
    t.tipX = Math.min(Math.max(t.x, t.x0 + 9), t.x0 + t.w - 9);
  }
  // A label that moved: a thin line from its tip to the head, not over the room signs.
  c.save();
  c.beginPath();
  c.rect(0, 0, width, height);
  for (const o of placed) if (!o.p) c.rect(o.x0, o.y0, o.w, o.h);
  c.clip("evenodd");
  for (const t of tags) {
    if (t.tipX === t.x && t.head - t.y0 <= TAG.h + TAG.tip + 1) continue;
    c.globalAlpha = t.alpha;
    c.beginPath();
    c.moveTo(t.tipX, t.y0 + TAG.h);
    c.lineTo(t.x, t.head - 2);
    c.strokeStyle = mix(t.p.color, "#000000", 0.45);
    c.lineWidth = 1;
    c.stroke();
  }
  c.restore();
  // The labels at the top first: a lower label covers the tip of a label above it.
  tags.sort((a, b) => a.y0 - b.y0);
  for (const t of tags) {
    const { p, tipX: x, y0 } = t;
    const fill = p.color;
    const stroke = mix(fill, "#000000", 0.45);
    c.globalAlpha = t.alpha;
    if (p.key === v.selected) {
      rr(t.x0 - 1.5, y0 - 1.5, t.w + 3, TAG.h + 3, 7.5);
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      c.stroke();
    }
    c.beginPath();
    c.roundRect(t.x0 + 0.5, y0 + 0.5, t.w - 1, TAG.h - 1, 6);
    c.moveTo(x - 4.5, y0 + TAG.h - 0.5);
    c.lineTo(x, y0 + TAG.h + TAG.tip);
    c.lineTo(x + 4.5, y0 + TAG.h - 0.5);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = stroke;
    c.lineWidth = 1;
    c.stroke();
    // Cover the line of the box under the tip.
    c.beginPath();
    c.moveTo(x - 3.5, y0 + TAG.h - 1);
    c.lineTo(x, y0 + TAG.h + TAG.tip - 1.5);
    c.lineTo(x + 3.5, y0 + TAG.h - 1);
    c.fill();
    if (t.dotW) blob(t.x0 + TAG.pad + 3, y0 + TAG.h / 2, 3.5, "#e5534b");
    text(t.name, t.x0 + TAG.pad + t.dotW, y0 + TAG.h / 2 + 0.5, TAG.font, onColor(fill), "left");
    c.globalAlpha = 1;
    const k = 1 / cam.zoom;
    v.hits.push({
      type: "person", p, ...(t.out && { at: { x: t.out.x, y: t.out.y - 60 * S }, role: t.out.role }),
      x0: cam.x + (t.x0 - width / 2) * k, y0: cam.y + (y0 - height / 2) * k,
      x1: cam.x + (t.x0 + t.w - width / 2) * k, y1: cam.y + (y0 + TAG.h + TAG.tip - height / 2) * k,
    });
  }
}

// The minimap: the buildings, the rooms in their wall color, one dot per agent, a pulsing red dot for a blocked
// agent, and the view as a rectangle. fit gives the scale and the offset from world to minimap pixels.
export function miniFit(layout, w, h) {
  const { x0, y0, x1, y1 } = layout.bounds;
  const s = Math.min((w - 16) / (x1 - x0), (h - 16) / (y1 - y0));
  return { s, ox: (w - (x1 - x0) * s) / 2 - x0 * s, oy: (h - (y1 - y0) * s) / 2 - y0 * s };
}

// unread: the ids of the rooms with unread sheets (a small amber dot at the top right of the room).
export function drawMinimap(ctx, { layout, people, rect, w, h, time, dark, unread }) {
  c = ctx;
  v = { dark, calm: false, time };
  const { s, ox, oy } = miniFit(layout, w, h);
  c.clearRect(0, 0, w, h);
  c.save();
  c.translate(ox, oy);
  c.scale(s, s);
  c.fillStyle = eveWall("#9ccb84");
  c.fillRect(layout.bounds.x0 - 400, 0, layout.width + 800, Math.max(40, layout.bounds.y1 + 20));
  c.beginPath();
  for (const b of layout.buildings) {
    b.skyline.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }
  c.fillStyle = eveWall(FACADE);
  c.fill();
  c.lineWidth = 1.5 / s;
  c.strokeStyle = ink(eveWall(FACADE));
  c.stroke();
  for (const r of layout.rooms) {
    c.fillStyle = eveWall(r.wall);
    c.fillRect(r.x, r.y, r.w, r.h);
  }
  for (const r of layout.rooms) {
    if (!unread?.has(r.id)) continue;
    c.beginPath();
    c.arc(r.x + r.w - 9 / s, r.y + 9 / s, 3.5 / s, 0, TAU);
    c.fillStyle = AMBER;
    c.fill();
    c.lineWidth = 1 / s;
    c.strokeStyle = "#fffdf8";
    c.stroke();
  }
  for (const p of people) {
    const x = p.spot.x;
    const y = p.spot.y - 40 * S;
    if (p.state === "blocked") {
      c.globalAlpha = 0.25 + 0.25 * Math.sin(time * 3);
      blob(x, y, 9 / s, "#e5534b");
      c.globalAlpha = 1;
      blob(x, y, 3.6 / s, "#e5534b");
    } else blob(x, y, 3 / s, p.color);
  }
  c.lineWidth = 1.5 / s;
  c.strokeStyle = dark ? "rgba(236, 235, 243, 0.85)" : "rgba(43, 43, 51, 0.75)";
  c.strokeRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
  c.restore();
}

