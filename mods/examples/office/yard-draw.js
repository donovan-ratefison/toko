// Office: the drawing of The Yard (yard.js), in the flat look of the office: the beds, the 8 species at 5 stages, the
// garden shed, the decorations, the supply crates on their parachutes, the fence and the border of each garden, the
// effects and the small life of the garden (butterflies, fireflies, petals), and the badges of the achievements;
// raid-draw.js draws the people on the lawn and the zombies of a raid. World units; the ground line is y = 0 and the
// yard is in front of the buildings (y > 0). The colors go through eve() for the evening.

import {
  blob, box, bush, c, cluster, dot, eve, eveWall, grow, ink, leaf, LEAVES, limb, mix, paint, pen, rr, shadow, shrink, TAU, text, tree, v, visible, WOOD,
} from "./draw.js";
import { YARD_DEPTH } from "./world.js";
import { flag, outsider, raidTop, you, youScreen, zombie } from "./raid-draw.js";
import { can } from "./people.js";

export const BED = { w: 112, h: 54, gap: 28, path: 150, rows: [26, 132, 238] };
const POST_Y = 336; // The line of the soldiers of a raid, just in front of the beds.
const CRATE_Y = 424;
const FENCE_Y = 540; // The low fence at the bottom of the garden of each building.
const SOIL = "#8b5e3c";
const STEM = "#5f9e6e";
const TRUNK = "#8a6248";
const COIN = "#f2c14e";
const WATER = "#6fa8e8";
const K = 2.4; // The plants: big beside the people (world.js SCALE 1.5).
const KD = 1.25; // The decorations.
const KS = 1.82; // The garden shed.
const KC = 1.8; // The crates and their parachutes.
const KT = 1.6; // The garden tap.
// The height of a plant at each stage, before K: the hit box and the drop of a thirsty plant.
const TALL = {
  daisy: [6, 12, 16, 24, 32], carrot: [6, 12, 16, 22, 26], tulip: [6, 12, 18, 34, 38], tomato: [6, 12, 20, 50, 52],
  sunflower: [6, 12, 24, 58, 90], pumpkin: [6, 12, 14, 18, 28], apple: [6, 14, 44, 82, 86], blossom: [6, 14, 44, 84, 88],
};

// The places of the yard of a building b: 12 beds in 2 columns and 3 rows on each side of the path, the column near the
// path first (index i: odd at the right, the row is floor(i / 2) % 3, the column floor(i / 6)); 8 drop spots for the
// crates and 6 posts for the soldiers (between the crates), in a free band in front of the beds; the shed at the left of the beds and 10
// decor spots (used in front of this computer). A building is at least 1268 wu wide, so all of them are in front of it.
const geos = new WeakMap();
export const YARD = {
  of(b) {
    let geo = geos.get(b);
    if (geo) return geo;
    const cx = (b.x0 + b.x1) / 2;
    const beds = Array.from({ length: 12 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const inner = BED.path + Math.floor(i / 6) * (BED.w + BED.gap);
      return { i, x: side > 0 ? cx + inner : cx - inner - BED.w, y: BED.rows[Math.floor(i / 2) % 3] };
    });
    const crates = [185, 300, 415, 530].flatMap((dx) => [{ x: cx - dx, y: CRATE_Y }, { x: cx + dx, y: CRATE_Y }]);
    const posts = [243, 358, 473].flatMap((dx) => [{ x: cx - dx, y: POST_Y, dir: -1 }, { x: cx + dx, y: POST_Y, dir: 1 }]);
    const decor = [
      [-235, 482], [235, 482], [530, 150], [-530, 300], [530, 268], [-400, 488], [400, 488], [575, 470], [-575, 470], [530, 40],
    ].map(([dx, y]) => ({ x: cx + dx, y }));
    // The tap (lot G5): in front of the right corner of the shed, a free place between the shed and the beds.
    geo = { cx, beds, crates, posts, shed: { x: cx - 520, y: 200 }, tap: { x: cx - 440, y: 262 }, door: { x: cx, y: 8 }, decor };
    geos.set(b, geo);
    return geo;
  },
};

let view = null; // The yard view of the frame (yardView of yard.js).

// The hits of a crate, the shed and the tap (the drawing and garden.js use them), and the top of a plant.
export const boxOf = {
  crate: (x, y) => ({ type: "yard", what: "crate", act: true, px: x, py: y, top: y - 31 * KC, x0: x - 20 * KC, y0: y - 34 * KC, x1: x + 20 * KC, y1: y + 3 }),
  shed: (sh) => ({ type: "yard", what: "shed", act: true, x0: sh.x - 40 * KS, y0: sh.y - 86 * KS, x1: sh.x + 40 * KS, y1: sh.y + 2 }),
  tap: (t) => ({ type: "yard", what: "tap", act: true, px: t.x, py: t.y, top: t.y - 58 * KT, x0: t.x - 14 * KT, y0: t.y - 58 * KT, x1: t.x + 26 * KT, y1: t.y + 3 }),
};
export const plantTop = (id, stage) => TALL[id][stage] * K;

// A thing that just came in: it pops (a short grow over 0.45 s), or fades in with calm. Call inside save/restore.
function popIn(key, x, y) {
  const t0 = view.pops.get(key);
  const k = t0 === undefined ? 1 : (view.clock - t0) / 0.45;
  if (k >= 1) return;
  if (view.calm) {
    c.globalAlpha *= Math.max(0, k);
    return;
  }
  const s = k < 0.6 ? 0.2 + (k / 0.6) * 0.92 : 1.12 - ((k - 0.6) / 0.4) * 0.12;
  c.translate(x, y);
  c.scale(s, s);
  c.translate(-x, -y);
}

// The beds.

function bed(pl) {
  const { x, y } = pl;
  if (!pl.bed) {
    rr(x + 3, y + 3, BED.w - 6, BED.h - 6, 15);
    c.fillStyle = v.dark ? "rgba(220, 235, 210, 0.06)" : "rgba(255, 255, 255, 0.12)";
    c.fill();
    c.setLineDash([8, 7]);
    c.strokeStyle = v.dark ? "rgba(220, 235, 210, 0.32)" : "rgba(255, 255, 255, 0.7)";
    c.lineWidth = 2;
    c.stroke();
    c.setLineDash([]);
    return;
  }
  const soil = eveWall(SOIL);
  shadow(x + BED.w / 2, y + BED.h - 1, BED.w / 2 + 3, 7);
  box(x, y, BED.w, BED.h, 17, soil);
  rr(x + 6, y + 6, BED.w - 12, BED.h - 14, 12);
  c.fillStyle = eveWall(mix(SOIL, "#ffffff", 0.1));
  c.fill();
  if (v.detail) {
    c.strokeStyle = eveWall(mix(SOIL, "#2a1f24", 0.25));
    c.lineWidth = 1.4;
    c.beginPath();
    for (const [dy, a, b] of [[17, 19, 48], [17, 67, 93], [31, 14, 38], [31, 58, 98]]) {
      c.moveTo(x + a, y + dy);
      c.lineTo(x + b, y + dy);
    }
    c.stroke();
  }
}

// The plants. x, y: the base, in the soil of the bed. s: the stage, 0 seed to 4 ripe. i: the place, for the colors.

const stem = (x, y, h, lean = 0, w = 1.8) => limb([[x, y], [x + lean * 0.4, y - h * 0.55], [x + lean, y - h]], w, eve(STEM));
function rosette(x, y, n, size, color) {
  for (let k = 0; k < n; k++) {
    const a = -1.25 + (2.5 * k) / (n - 1);
    leaf(x, y - 1, Math.sin(a) * size * 1.3, -Math.cos(a) * size * 1.1, a, color, size);
  }
}
function mound(x, y) {
  c.beginPath();
  c.ellipse(x, y, 10, 5, 0, Math.PI, TAU);
  paint(eveWall(mix(SOIL, "#2a1f24", 0.12)));
  blob(x + 2, y - 2.6, 1.6, eve("#e8d6a8"));
}
function sprout(x, y, tree) {
  limb([[x, y], [x, y - (tree ? 13 : 9)]], tree ? 2.2 : 1.8, eve(tree ? TRUNK : STEM));
  const top = y - (tree ? 13 : 9);
  leaf(x - 1, top, -8, -3, -1.15, eve(LEAVES[2]), 4.4);
  leaf(x + 1, top, 8, -3, 1.15, eve(LEAVES[2]), 4.4);
}
function daisyHead(x, y, r) {
  c.save();
  c.translate(x, y);
  for (let k = 0; k < 9; k++) {
    c.rotate(TAU / 9);
    c.beginPath();
    c.ellipse(r * 0.58, 0, r * 0.5, r * 0.24, 0, 0, TAU);
    paint(eve("#fffdf8"), eve("#c9bfb2"));
  }
  c.restore();
  dot(x, y, r * 0.36, eve("#f2c14e"));
}
const TULIPS = ["#e8607a", "#f29bb2", "#f2c14e", "#b98ae0"];
function tulipHead(x, y, color) {
  c.beginPath();
  c.moveTo(x - 6.5, y - 8);
  c.quadraticCurveTo(x - 7.5, y + 4, x, y + 4.5);
  c.quadraticCurveTo(x + 7.5, y + 4, x + 6.5, y - 8);
  c.lineTo(x + 3.5, y - 4);
  c.lineTo(x, y - 9.5);
  c.lineTo(x - 3.5, y - 4);
  c.closePath();
  paint(eve(color));
  c.beginPath();
  c.ellipse(x, y - 1.5, 3, 6.2, 0, 0, TAU);
  paint(eve(mix(color, "#ffffff", 0.22)));
}
function vine(x, y, h) {
  box(x + 9, y - h - 4, 3.5, h + 4, 1.5, eve(mix(WOOD, "#ffffff", 0.15)));
  limb([[x, y], [x + 4, y - h * 0.3], [x - 2, y - h * 0.6], [x + 5, y - h]], 2, eve(STEM));
  for (let k = 0; k < 5; k++) {
    const side = k % 2 ? 1 : -1;
    leaf(x + side * 2, y - 8 - k * (h / 5.5), side * 11, -4, side * 1.05, eve(LEAVES[k % 2]), 5.6);
  }
}
function fruit(x, y, r, color) {
  dot(x, y, r, eve(color));
  blob(x - r * 0.35, y - r * 0.35, r * 0.28, "rgba(255, 255, 255, 0.55)");
}
function bigLeaf(x, y, side, size) {
  leaf(x, y, side * size * 1.6, -size * 0.5, side * 1.2, eve(LEAVES[1]), size);
}
function sunHead(x, y, ripe) {
  if (!ripe) {
    cluster([[x, y, 8]], eve("#7fb77e"));
    dot(x, y, 5.5, eve("#5f9e6e"));
    return;
  }
  c.save();
  c.translate(x, y);
  for (let k = 0; k < 14; k++) {
    c.rotate(TAU / 14);
    c.beginPath();
    c.ellipse(12, 0, 6, 2.8, 0, 0, TAU);
    paint(eve("#f6c945"));
  }
  c.restore();
  dot(x, y, 8, eve("#7a5230"));
  if (v.detail) for (let k = 0; k < 6; k++) blob(x + Math.cos(k) * 4, y + Math.sin(k) * 4, 1, eve("#a3774c"));
}
// Wide lobed leaves on a vine along the soil.
function pumpkinLeaves(x, y, n) {
  limb([[x - 22, y - 1], [x - 6, y - 4], [x + 10, y - 2], [x + 24, y - 3]], 1.6, eve(STEM));
  for (const [dx, r] of [[-17, 5.5], [16, 6], [2, 5]].slice(0, n)) {
    const lx = x + dx;
    const ly = y - r - 2;
    cluster([[lx - r * 0.6, ly + r * 0.15, r * 0.62], [lx + r * 0.6, ly + r * 0.15, r * 0.62], [lx, ly - r * 0.35, r * 0.7]], eve(LEAVES[2]));
    if (v.detail) {
      c.beginPath();
      c.moveTo(lx, y - 1);
      c.lineTo(lx, ly - r * 0.5);
      c.moveTo(lx, ly + r * 0.2);
      c.lineTo(lx - r * 0.7, ly);
      c.moveTo(lx, ly + r * 0.2);
      c.lineTo(lx + r * 0.7, ly);
      c.strokeStyle = eve(LEAVES[0]);
      c.lineWidth = 0.8;
      c.stroke();
    }
  }
}
function pumpkin(x, y, w, h, color) {
  limb([[x, y - h * 2 + 1], [x + 2, y - h * 2 - 5]], 2.6, eve(TRUNK));
  c.beginPath();
  c.ellipse(x, y - h, w, h, 0, 0, TAU);
  paint(eve(color));
  c.strokeStyle = ink(eve(color));
  c.lineWidth = 1;
  for (const k of [0.42, 0.78]) {
    c.beginPath();
    c.ellipse(x, y - h, w * k * 0.62, h * 0.97, 0, 0, TAU);
    c.stroke();
  }
}
function treeTop(x, y, s, fill) {
  const k = s === 2 ? 0.55 : 1;
  limb([[x, y], [x, y - 44 * k]], s === 2 ? 3 : 5, eve(TRUNK));
  if (s > 2) limb([[x, y - 30], [x + 12, y - 44]], 2.6, eve(TRUNK));
  const top = y - 58 * k;
  cluster([[x - 16 * k, top + 4 * k, 15 * k], [x + 15 * k, top + 2 * k, 16 * k], [x, top - 12 * k, 19 * k], [x + 2 * k, top + 10 * k, 13 * k]], eve(fill));
  return top;
}

const PLANTS = {
  daisy(x, y, s) {
    rosette(x, y, s === 2 ? 4 : 5, s === 2 ? 6 : 7, eve(LEAVES[0]));
    if (s === 3) {
      stem(x - 5, y, 18, -2);
      stem(x + 5, y, 14, 2);
      dot(x - 7, y - 18, 2.8, eve("#e3ecd0"));
      dot(x + 7, y - 14, 2.6, eve("#e3ecd0"));
    }
    if (s === 4) {
      stem(x - 6, y, 24, -3);
      stem(x + 6, y, 19, 3);
      stem(x + 1, y, 27, 1);
      daisyHead(x - 9, y - 24, 7);
      daisyHead(x + 9, y - 19, 6.4);
      daisyHead(x + 2, y - 28, 5.6);
    }
  },
  carrot(x, y, s) {
    const n = s === 2 ? 3 : 5;
    const h = [0, 0, 12, 17, 21][s];
    for (let k = 0; k < n; k++) {
      const a = -0.55 + (1.1 * k) / (n - 1);
      const tx = x + Math.sin(a) * h;
      const ty = y - 2 - Math.cos(a) * h;
      limb([[x, y - 2], [tx, ty]], 1.3, eve(STEM));
      for (const t of [0.5, 0.75, 1]) leaf(x + (tx - x) * t, y - 2 + (ty - y + 2) * t, 0, -4, a, eve(LEAVES[2]), 3);
    }
    if (s >= 3) {
      const w = s === 4 ? 7 : 4.5;
      c.beginPath();
      c.ellipse(x, y, w, s === 4 ? 5.5 : 3, 0, Math.PI, TAU);
      paint(eve("#ef8a3c"));
    }
  },
  tulip(x, y, s, i) {
    leaf(x - 2, y, -6, -18, -0.32, eve(LEAVES[0]), 9.5);
    leaf(x + 2, y, 6, -16, 0.3, eve(LEAVES[1]), 8.5);
    if (s === 3) {
      stem(x, y, 28);
      c.beginPath();
      c.ellipse(x, y - 31, 4, 6.5, 0, 0, TAU);
      paint(eve("#8cc48a"));
    }
    if (s === 4) {
      stem(x - 5, y, 30, -2);
      stem(x + 6, y, 24, 2);
      tulipHead(x - 7, y - 30, TULIPS[i % 4]);
      tulipHead(x + 8, y - 24, TULIPS[(i + 1) % 4]);
    }
  },
  tomato(x, y, s) {
    if (s === 2) {
      stem(x, y, 14);
      rosette(x, y - 4, 4, 6, eve(LEAVES[0]));
      return;
    }
    vine(x, y, 44);
    const spots = [[-6, -20], [6, -27], [-4, -35], [5, -41]];
    for (const [dx, dy] of spots.slice(0, s === 4 ? 4 : 3)) {
      fruit(x + dx, y + dy, s === 4 ? 4.6 : 3.4, s === 4 ? "#e5534b" : "#9fcd7a");
      if (s === 4) blob(x + dx, y + dy - 4.4, 1.6, eve(LEAVES[1]));
    }
  },
  sunflower(x, y, s) {
    if (s === 2) {
      stem(x, y, 20, 0, 2.4);
      bigLeaf(x, y - 9, -1, 7);
      bigLeaf(x, y - 12, 1, 7);
      return;
    }
    const h = s === 4 ? 74 : 50;
    stem(x, y, h, 2, 3.2);
    bigLeaf(x, y - 14, -1, 8.5);
    bigLeaf(x + 1, y - 26, 1, 8);
    if (s === 4) bigLeaf(x + 1, y - 46, -1, 7);
    sunHead(x + 2, y - h - 2, s === 4);
  },
  pumpkin(x, y, s) {
    if (s === 2) return pumpkinLeaves(x, y, 2);
    pumpkinLeaves(x, y, 3);
    if (s === 3) pumpkin(x - 2, y + 1, 8, 6, "#9fcd7a");
    else pumpkin(x - 1, y + 2, 16, 11.5, "#f08a3c");
  },
  apple(x, y, s) {
    if (s === 2) return treeTop(x, y, s, LEAVES[2]);
    const top = treeTop(x, y, s, LEAVES[0]);
    if (s === 4) for (const [dx, dy] of [[-16, 8], [12, 6], [-3, -6], [17, -6], [-12, -10], [4, 14]]) fruit(x + dx, top + dy, 3.6, "#e5534b");
  },
  blossom(x, y, s) {
    if (s === 2) {
      const top = treeTop(x, y, s, LEAVES[2]);
      blob(x - 4, top - 4, 2, eve("#f4b8c8"));
      return;
    }
    const top = treeTop(x, y, s, s === 4 ? "#f2b6c6" : "#a9d39a");
    const spots = [[-14, 4, 2.6], [10, 0, 2.4], [0, -12, 3], [14, 10, 2.2], [-6, 12, 2.4], [-18, -4, 2]];
    if (s === 3) for (const [dx, dy, r] of spots.slice(0, 4)) blob(x + dx, top + dy, r, eve("#f4b8c8"));
    else {
      c.globalAlpha = 0.75;
      for (const [dx, dy, r] of spots) blob(x + dx, top + dy, r * 2, eve("#fbe1e8"));
      c.globalAlpha = 1;
      for (const [dx, dy] of [[-22, 3], [-10, 2], [16, 4]]) {
        c.beginPath();
        c.ellipse(x + dx, y + dy - 2, 2.2, 1.2, dx * 0.1, 0, TAU);
        c.fillStyle = eve("#f2b6c6");
        c.fill();
      }
    }
  },
};

export function plant(id, x, y, s, i = 0) {
  if (s === 0) return mound(x, y);
  if (s === 1) return sprout(x, y, id === "apple" || id === "blossom");
  PLANTS[id](x, y, s, i);
}

// A short twinkle on a ripe fruit (plant units: the place of the shine of each species), a: 0 to 1.
const SHINE = { carrot: [3, -4], tomato: [4.5, -29], pumpkin: [-7, -16], apple: [10, -54] };
function sparkle(x, y, r, a) {
  if (a < 0.03) return;
  c.save();
  c.globalAlpha = a * 0.5;
  blob(x, y, r * 1.2, "#fff6d6");
  c.globalAlpha = a;
  c.beginPath();
  c.moveTo(x, y - r * 1.6);
  for (const [dx, dy] of [[1, 0], [0, 1.6], [-1, 0], [0, -1.6]]) c.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  c.fillStyle = "#ffffff";
  c.fill();
  c.restore();
}

// A soft warm ring under a ripe plant; it breathes slowly (still with calm).
function glow(x, y, w) {
  const a = view.calm ? 0.55 : 0.42 + 0.2 * Math.sin(view.clock * 2.4);
  c.save();
  c.translate(x, y);
  c.scale(1, 0.34);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, w);
  g.addColorStop(0, `rgba(255, 226, 140, ${a * 0.5})`);
  g.addColorStop(1, "rgba(255, 226, 140, 0)");
  c.fillStyle = g;
  c.fillRect(-w, -w, 2 * w, 2 * w);
  c.beginPath();
  c.arc(0, 0, w * 0.8, 0, TAU);
  c.restore();
  c.strokeStyle = `rgba(255, 214, 110, ${a})`;
  c.lineWidth = 2.2;
  c.stroke();
}

// A water drop: x, y is its middle. It keeps at least a few px on the screen.
function drop(x, y, k = 1) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.beginPath();
  c.moveTo(0, -8);
  c.bezierCurveTo(5.5, -1.5, 5, 5, 0, 5);
  c.bezierCurveTo(-5, 5, -5.5, -1.5, 0, -8);
  paint(eve(WATER));
  blob(-1.6, 1, 1.4, "rgba(255, 255, 255, 0.8)");
  c.restore();
}

// A bed and its plant. Two hits: the plant (its stem and leaves, and the drop) in the drawing order, and the bed; the
// beds go after all the plants (late), so a click on a bed is for this bed, also under a tall plant of the next row.
function bedAndPlant(pl, hits, late) {
  const px = pl.x + BED.w / 2;
  const py = pl.y + 33;
  const key = `bed:${pl.host}|${pl.i}`;
  c.save();
  popIn(key, px, pl.y + BED.h / 2);
  bed(pl);
  c.restore();
  const b = pl.bed;
  let top = py - 6;
  if (b?.p) {
    top = py - TALL[b.p][pl.stage] * K;
    if (pl.ripe) glow(px, py, 56);
    c.save();
    popIn(`${key}:p`, px, py);
    // A plant at a new stage: a short squash and stretch (0.6 s).
    const k = pl.bounce / 0.6;
    if (!view.calm && k < 1) {
      const s = Math.sin(k * TAU) * (1 - k) * 0.16;
      c.translate(px, py);
      c.scale(1 - s * 0.5, 1 + s);
      c.translate(-px, -py);
    }
    grow(px, py, K);
    plant(b.p, 0, 0, pl.stage, pl.i);
    if (pl.ripe && !view.calm && SHINE[b.p]) sparkle(...SHINE[b.p], 3.4, Math.max(0, Math.sin(view.clock * 1.5 + pl.i * 1.7)) ** 6);
    shrink();
    c.restore();
    if (pl.thirsty) drop(px + 20, top - 10 + (view.calm ? 0 : Math.sin(view.clock * 2.2 + pl.i) * 2), Math.min(3, Math.max(1.4, 1 / v.zoom)));
  }
  const what = pl.bed ? "bed" : "place";
  const hit = { type: "yard", what, act: what === "place" || !b.p || pl.thirsty || pl.ripe, host: pl.host, i: pl.i, bed: b, px, py, top };
  if (b?.p) hits.push({ ...hit, x0: px - 36, y0: top - (pl.thirsty ? 34 : 8), x1: px + 36, y1: pl.y });
  late.push({ ...hit, x0: pl.x, y0: pl.y, x1: pl.x + BED.w, y1: pl.y + BED.h });
}

// The garden shed: wood walls, a sage roof, a door, a small window (lit in the evening) and a watering can on a hook.
function shed(x, y) {
  const wall = eve("#d2a274");
  shadow(x, y + 1, 46, 5);
  box(x - 32, y - 52, 64, 52, 2, wall);
  if (v.detail) {
    c.strokeStyle = ink(wall);
    c.globalAlpha = 0.35;
    c.lineWidth = 1;
    c.beginPath();
    for (let lx = x - 24; lx < x + 32; lx += 8) {
      c.moveTo(lx, y - 50);
      c.lineTo(lx, y - 1);
    }
    c.stroke();
    c.globalAlpha = 1;
  }
  const roof = eve("#7f9a7a");
  c.beginPath();
  c.moveTo(x - 40, y - 47);
  c.lineTo(x, y - 80);
  c.lineTo(x + 40, y - 47);
  c.lineTo(x + 40, y - 53);
  c.lineTo(x, y - 86);
  c.lineTo(x - 40, y - 53);
  c.closePath();
  paint(roof);
  c.beginPath();
  c.moveTo(x - 33, y - 52);
  c.lineTo(x, y - 79);
  c.lineTo(x + 33, y - 52);
  c.closePath();
  paint(mix(wall, "#ffffff", 0.08));
  dot(x, y - 64, 4.5, eve("#f4f1ea"));
  const door = eve("#9b6a45");
  box(x - 24, y - 40, 20, 40, [3, 3, 0, 0], door);
  c.beginPath();
  c.moveTo(x - 21, y - 6);
  c.lineTo(x - 7, y - 34);
  c.strokeStyle = ink(door);
  c.lineWidth = 1.2;
  c.stroke();
  blob(x - 8, y - 19, 1.6, eve("#e8c45e"));
  const glass = v.dark ? "#f6d68a" : eve("#cfe5ef");
  box(x + 4, y - 40, 18, 15, 2, glass);
  c.fillStyle = ink(glass);
  c.fillRect(x + 12.4, y - 39, 1.2, 13);
  // The watering can on its hook, right of the window.
  limb([[x + 27, y - 25], [x + 27, y - 21]], 1.2, eve("#4b5563"));
  const can = eve("#7cb9b0");
  limb([[x + 22, y - 16], [x + 17, y - 22]], 1.6, can);
  c.beginPath();
  c.arc(x + 27, y - 15, 4, Math.PI, TAU);
  c.strokeStyle = ink(can);
  c.lineWidth = 1.2;
  c.stroke();
  box(x + 22, y - 15, 10, 9, 2, can);
}

// The bottom of the garden of a building: a low wood fence with a gate opening at the path, bushes at its ends and at
// the gate, and a small tree at each side. Items to sort by depth: [y, draw].
function border(b, geo, items) {
  const { cx } = geo;
  const gate = 64 + (86 * FENCE_Y) / 420 + 16; // The half width of the path at the fence, and a margin.
  for (const [x0, x1] of [[b.x0 + 20, cx - gate], [cx + gate, b.x1 - 20]]) items.push([FENCE_Y, () => fence(x0, x1)]);
  items.push([FENCE_Y + 12, () => bush(b.x0 + 70, 0.8, FENCE_Y + 12)], [FENCE_Y + 12, () => bush(b.x1 - 70, 0.8, FENCE_Y + 12)]);
  items.push([FENCE_Y + 14, () => bush(cx - gate - 34, 0.65, FENCE_Y + 14)], [FENCE_Y + 14, () => bush(cx + gate + 34, 0.65, FENCE_Y + 14)]);
  items.push([FENCE_Y + 30, () => tree(b.x0 - 40, 0.78, FENCE_Y + 30)], [FENCE_Y + 30, () => tree(b.x1 + 40, 0.84, FENCE_Y + 30)]);
}
function fence(x0, x1) {
  if (!visible(x0, FENCE_Y - 40, x1, FENCE_Y + 10)) return;
  const wood = eve(mix(WOOD, "#ffffff", 0.32));
  shadow((x0 + x1) / 2, FENCE_Y + 1, (x1 - x0) / 2, 4);
  for (const dy of [-27, -14]) box(x0, FENCE_Y + dy, x1 - x0, 5, 2, wood);
  const n = Math.max(1, Math.round((x1 - x0) / 54));
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    box(x - 4, FENCE_Y - 34, 8, 34, [4, 4, 1, 1], wood);
  }
}

// A small wood sign in front of the closed places of a building with no open bed, between the two columns at the right
// of the path. Its hit opens the place pl.
export const SIGN_Y = BED.rows[2] + BED.h + 70;
function bedSign(pl, price, hits) {
  const x = pl.x + BED.w + BED.gap / 2;
  const y = SIGN_Y;
  const label = `Open a bed: ${price} coins`;
  const font = "600 11px system-ui, sans-serif";
  c.font = font;
  const w = c.measureText(label).width + 14;
  const k = 1.5;
  const board = eve(mix(WOOD, "#ffffff", 0.45));
  grow(x, y, k);
  shadow(0, 1, 10, 2.5);
  box(-2, -24, 4, 24, 1, eve(WOOD));
  box(-w / 2, -40, w, 19, 4, board);
  if (v.detail) text(label, 0, -30.5, font, eve("#5b4632"));
  shrink();
  hits.push({ type: "yard", what: "place", act: true, host: pl.host, i: pl.i, x0: x - (w / 2) * k, y0: y - 40 * k, x1: x + (w / 2) * k, y1: y });
}

// The small life of the garden, with no calm: butterflies over the flowers in the day, fireflies in the evening,
// petals that fall from a blossom tree. Gives the list of the particles of the frame: { k, x, y, ... }.
const FLOWERS = new Set(["daisy", "tulip", "sunflower"]);
const WINGS = ["#f2b6c6", "#c9b8ec", "#f6c945", "#9cc8e8"];
export function particles(yard, dark) {
  if (yard.calm) return [];
  const t = yard.clock;
  const out = [];
  for (const { places } of yard.buildings) {
    for (const pl of places) {
      const b = pl.bed;
      if (!b?.p || pl.stage < 3) continue;
      const px = pl.x + BED.w / 2;
      const py = pl.y + 33;
      const top = py - TALL[b.p][pl.stage] * K;
      const ph = pl.i * 1.9 + pl.x * 0.01;
      if (b.p === "blossom" && pl.stage === 4) {
        for (let n = 0; n < 5; n++) {
          const k = (t * 0.08 + n / 5 + pl.i * 0.13) % 1;
          out.push({ k: "petal", x: px - 46 + ((n * 37 + pl.i * 11) % 92) + Math.sin(t * 1.2 + n) * 9 + k * 22, y: top + 36 + k * (py - top - 30), a: k < 0.85 ? 1 : (1 - k) / 0.15, spin: t * 2 + n });
        }
      }
      if (!FLOWERS.has(b.p)) continue;
      if (dark) {
        for (let n = 0; n < 2; n++) {
          out.push({ k: "firefly", x: px + Math.sin(t * 0.55 + ph + n * 2.4) * 48, y: top - 8 + Math.sin(t * 0.8 + ph * 1.3 + n) * 22, a: 0.3 + 0.7 * Math.max(0, Math.sin(t * 2 + ph + n * 1.7)) });
        }
      } else if (pl.i % 2 === 0) {
        out.push({ k: "butterfly", x: px + Math.sin(t * 0.4 + ph) * 66, y: top - 20 + Math.sin(t * 0.85 + ph) * 16, flap: Math.abs(Math.sin(t * 10 + ph)), col: WINGS[(pl.i / 2) % 4], dir: Math.cos(t * 0.4 + ph) >= 0 ? 1 : -1 });
      }
    }
  }
  return out;
}
function particle(p) {
  c.save();
  if (p.k === "firefly") {
    c.globalAlpha = p.a * 0.35;
    blob(p.x, p.y, 8, "#fff0a0");
    c.globalAlpha = p.a;
    blob(p.x, p.y, 2.4, "#fffbd8");
  } else if (p.k === "petal") {
    c.globalAlpha = p.a;
    c.beginPath();
    c.ellipse(p.x, p.y, 3.4, 1.8, p.spin, 0, TAU);
    c.fillStyle = eve("#f2b6c6");
    c.fill();
  } else {
    // A butterfly, seen from the front: two pairs of wings that flap, a dark body.
    c.translate(p.x, p.y);
    c.scale(1.8, 1.8);
    const w = 0.25 + 0.75 * p.flap;
    for (const [dy, rx, ry, a] of [[-2.5, 6.5, 5.5, -0.35], [3, 4.5, 3.6, 0.35]]) {
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(side * rx * w * 0.9, dy, rx * w, ry, side * a, 0, TAU);
        paint(eve(p.col));
      }
    }
    limb([[0, -5], [0, 5]], 1.8, eve("#4b5563"));
  }
  c.restore();
}

// The decorations. x, y: the base.
const DECOR_DRAW = {
  bench(x, y) {
    shadow(x, y + 1, 32, 4);
    for (const lx of [x - 24, x + 20]) box(lx, y - 14, 4, 14, 1, eve("#4b5563"));
    box(x - 29, y - 18, 58, 6, 2, eve(WOOD));
    box(x - 27, y - 30, 54, 5, 2, eve(mix(WOOD, "#ffffff", 0.2)));
    box(x - 27, y - 24, 54, 4, 2, eve(mix(WOOD, "#ffffff", 0.2)));
  },
  lamp(x, y) {
    shadow(x, y + 1, 10, 3);
    if (v.dark) {
      const g = c.createRadialGradient(x, y - 76, 0, x, y - 76, 60);
      g.addColorStop(0, "rgba(255, 214, 150, 0.45)");
      g.addColorStop(1, "rgba(255, 214, 150, 0)");
      c.fillStyle = g;
      c.fillRect(x - 60, y - 136, 120, 120);
    }
    box(x - 5, y - 6, 10, 6, 2, eve("#4b5563"));
    box(x - 2, y - 70, 4, 66, 1.5, eve("#4b5563"));
    box(x - 7, y - 84, 14, 14, 3, v.dark ? "#ffe2a6" : eve("#f4efe2"));
    box(x - 9, y - 88, 18, 5, 2, eve("#4b5563"));
  },
  bath(x, y) {
    shadow(x, y + 1, 18, 3.5);
    const stone = eve("#c9c4bb");
    box(x - 10, y - 6, 20, 6, 2, stone);
    box(x - 5, y - 26, 10, 21, 2, stone);
    c.beginPath();
    c.ellipse(x, y - 30, 20, 6, 0, 0, Math.PI);
    paint(stone);
    c.beginPath();
    c.ellipse(x, y - 31, 20, 4.5, 0, 0, TAU);
    paint(stone);
    c.beginPath();
    c.ellipse(x, y - 31, 16, 3, 0, 0, TAU);
    c.fillStyle = eve("#9cc8e8");
    c.fill();
    // A small bird on the rim.
    const bird = eve("#8a9bb0");
    c.beginPath();
    c.ellipse(x + 13, y - 38, 5, 3.6, -0.3, 0, TAU);
    paint(bird);
    dot(x + 17, y - 41, 2.6, bird);
    blob(x + 17.8, y - 41.6, 0.7, "#2b2b33");
    c.beginPath();
    c.moveTo(x + 19.4, y - 41);
    c.lineTo(x + 22, y - 40.4);
    c.lineTo(x + 19.4, y - 39.8);
    c.fillStyle = eve("#e8c45e");
    c.fill();
  },
  gnome(x, y) {
    shadow(x, y + 1, 11, 3);
    box(x - 8, y - 4, 7, 4, 2, eve("#7a5a48"));
    box(x + 1, y - 4, 7, 4, 2, eve("#7a5a48"));
    box(x - 8, y - 18, 16, 15, 5, eve("#e8b04f"));
    cluster([[x - 4, y - 18, 4.5], [x + 4, y - 18, 4.5], [x, y - 15, 5]], eve("#f7f3ea"));
    dot(x, y - 23, 5, eve("#f2c9a8"));
    blob(x, y - 21.5, 1.6, eve("#e39aae"));
    c.beginPath();
    c.moveTo(x - 7, y - 25);
    c.quadraticCurveTo(x - 2, y - 44, x + 6, y - 40);
    c.quadraticCurveTo(x + 4, y - 32, x + 7, y - 25);
    c.closePath();
    paint(eve("#4fa6a0"));
  },
  scarecrow(x, y) {
    shadow(x, y + 1, 14, 3);
    box(x - 2, y - 52, 4, 52, 1.5, eve(TRUNK));
    box(x - 26, y - 48, 52, 4, 1.5, eve(TRUNK));
    box(x - 12, y - 50, 24, 26, 4, eve("#e39a8a"));
    if (v.detail) {
      c.strokeStyle = ink(eve("#e39a8a"));
      c.lineWidth = 1;
      c.beginPath();
      for (const lx of [x - 4, x + 4]) {
        c.moveTo(lx, y - 49);
        c.lineTo(lx, y - 25);
      }
      c.moveTo(x - 11, y - 38);
      c.lineTo(x + 11, y - 38);
      c.stroke();
    }
    for (const side of [-1, 1]) cluster([[x + side * 27, y - 46, 3], [x + side * 29, y - 43, 2.6]], eve("#e8c45e"));
    cluster([[x - 4, y - 22, 3], [x + 3, y - 21, 3]], eve("#e8c45e"));
    dot(x, y - 58, 8, eve("#e3cfa6"));
    blob(x - 3, y - 59, 1.2, "#3a3a40");
    blob(x + 3, y - 59, 1.2, "#3a3a40");
    c.beginPath();
    c.ellipse(x, y - 64, 15, 3.5, 0, 0, TAU);
    paint(eve("#e8c45e"));
    box(x - 8, y - 75, 16, 11, [5, 5, 1, 1], eve("#e8c45e"));
    c.fillStyle = eve("#c2412f");
    c.fillRect(x - 8, y - 68, 16, 2.5);
  },
  fountain(x, y) {
    shadow(x, y + 1, 38, 5);
    const stone = eve("#cfc9bf");
    box(x - 34, y - 14, 68, 14, 6, stone);
    c.beginPath();
    c.ellipse(x, y - 14, 30, 4.5, 0, 0, TAU);
    c.fillStyle = eve("#9cc8e8");
    c.fill();
    box(x - 4, y - 38, 8, 25, 2, stone);
    box(x - 15, y - 44, 30, 7, 3.5, stone);
    c.beginPath();
    c.ellipse(x, y - 44, 13, 2.4, 0, 0, TAU);
    c.fillStyle = eve("#9cc8e8");
    c.fill();
    // Water falls from the top bowl into the basin.
    c.strokeStyle = eve("#bcdcf2");
    c.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(x + side * 14, y - 42);
      c.quadraticCurveTo(x + side * 21, y - 38, x + side * 22, y - 16);
      c.stroke();
    }
    limb([[x, y - 46], [x, y - 54]], 2, eve("#bcdcf2"));
    if (!view.calm) {
      for (let k = 0; k < 4; k++) {
        const t = (view.clock * 0.8 + k / 4) % 1;
        const side = k % 2 ? 1 : -1;
        blob(x + side * (14 + 8 * t), y - 42 + 26 * t * t, 1.3, eve("#e3f1fb"));
      }
    }
  },
  greenhouse(x, y) {
    shadow(x, y + 1, 48, 5);
    const frame = eve("#f4f1ea");
    const glass = v.dark ? "rgba(170, 205, 220, 0.45)" : "rgba(196, 228, 238, 0.7)";
    box(x - 44, y - 6, 88, 6, 1.5, eve("#cdbfae"));
    for (const [dx, r] of [[-28, 9], [-10, 11], [10, 10], [28, 8]]) cluster([[x + dx, y - 6 - r, r]], eve(LEAVES[(dx + 30) % 3]));
    c.beginPath();
    c.moveTo(x - 42, y - 6);
    c.lineTo(x - 42, y - 44);
    c.lineTo(x, y - 66);
    c.lineTo(x + 42, y - 44);
    c.lineTo(x + 42, y - 6);
    c.closePath();
    c.fillStyle = glass;
    c.fill();
    c.strokeStyle = ink(frame);
    c.lineWidth = 3.2;
    c.stroke();
    c.strokeStyle = frame;
    c.lineWidth = 1.8;
    c.stroke();
    c.beginPath();
    for (const dx of [-21, 0, 21]) {
      c.moveTo(x + dx, y - 6);
      c.lineTo(x + dx, y - 66 + Math.abs(dx) * (22 / 42));
    }
    c.moveTo(x - 42, y - 44);
    c.lineTo(x + 42, y - 44);
    c.stroke();
  },
  flag(x, y) {
    shadow(x, y + 1, 8, 2.5);
    box(x - 2, y - 92, 4, 92, 1.5, eve("#c9ccd2"));
    dot(x, y - 94, 3, eve("#e8c45e"));
    const wave = view.calm ? 0 : Math.sin(view.clock * 2.2);
    c.beginPath();
    c.moveTo(x + 2, y - 88);
    c.bezierCurveTo(x + 16, y - 92 + wave * 3, x + 28, y - 84 - wave * 3, x + 42, y - 88 + wave * 2);
    c.lineTo(x + 42, y - 62 + wave * 2);
    c.bezierCurveTo(x + 28, y - 58 - wave * 3, x + 16, y - 66 + wave * 3, x + 2, y - 62);
    c.closePath();
    paint(eve("#f4efe2"));
    // The three stones of the Toko logo.
    for (const [dx, dy, w, h, fill] of [[10, -74, 9, 11, "#a49a83"], [20, -73, 8, 13, "#8e8471"], [29, -74, 8, 11, "#5b5341"]]) {
      c.beginPath();
      c.ellipse(x + dx, y + dy + wave * 1.5, w / 2, h / 2, 0, 0, TAU);
      paint(eve(fill));
    }
  },
  hive(x, y) {
    shadow(x, y + 1, 18, 3.5);
    for (const lx of [x - 13, x + 9]) box(lx, y - 6, 4, 6, 1, eve("#7a5a48"));
    box(x - 16, y - 22, 32, 16, 2, eve("#f2cf5b"));
    box(x - 16, y - 37, 32, 15, 2, eve("#f6e3a6"));
    box(x - 19, y - 42, 38, 6, 2, eve("#cfb48c"));
    box(x - 6, y - 11, 12, 3, 1, eve("#7a5a48"));
    if (!view.calm) {
      for (let k = 0; k < 2; k++) {
        const t = view.clock * 0.9 + k * 2.4;
        const bx = x + Math.sin(t) * 22;
        const by = y - 30 + Math.sin(t * 2.3) * 8;
        blob(bx, by, 1.8, eve("#e8c45e"));
        blob(bx, by - 1.6, 1.2, "rgba(255, 255, 255, 0.8)");
      }
    }
  },
};

export function decor(id, x, y) {
  DECOR_DRAW[id](x, y);
}

// A supply crate in the agent color (on wood), with a paper label and the agent name; a medal crate (the end of a won
// raid) is gold, with a star on its label. Base units: call it inside grow(x, y, KC). Origin: the bottom middle.
function crate(col, name, medal) {
  const body = medal ? eve("#e9b949") : eve(mix(col, WOOD, 0.3));
  const rim = mix(body, "#2a1f24", 0.16);
  shadow(0, 1, 22, 4);
  box(-17, -26, 34, 26, 3, body);
  c.strokeStyle = ink(body);
  c.lineWidth = 1 / KC;
  c.beginPath();
  c.moveTo(-12, -13);
  c.lineTo(12, -13);
  c.stroke();
  box(-17, -26, 6, 26, 2, rim);
  box(11, -26, 6, 26, 2, rim);
  box(-19, -31, 38, 7, 2.5, mix(body, "#ffffff", 0.14));
  box(-13, -22.5, 26, 12, 1.5, eve("#fffdf8"));
  if (medal) return star(0, -16.5, 4.8, eve("#e39a2e"));
  if (!v.detail) return;
  c.font = "600 6px system-ui, sans-serif";
  let label = name;
  while (label.length > 2 && c.measureText(label).width > 23) label = label.slice(0, -1);
  text(label === name ? name : `${label.slice(0, -1)}…`, 0, -16.2, "600 6px system-ui, sans-serif", eve("#3a3a40"));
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

// The parachute above a crate: a dome with stripes in the agent color and 4 lines. open: 1, 0 when it lies down.
function chute(col, open) {
  const top = -76;
  const h = 22 * open;
  c.strokeStyle = v.dark ? "rgba(236, 235, 243, 0.55)" : "rgba(60, 50, 40, 0.45)";
  c.lineWidth = 0.9 / KC;
  c.beginPath();
  for (const [dx, cx] of [[-28, -14], [-10, -12], [10, 12], [28, 14]]) {
    c.moveTo(dx, top);
    c.lineTo(cx, -30);
  }
  c.stroke();
  c.save();
  c.beginPath();
  c.ellipse(0, top, 30, Math.max(1, h), 0, Math.PI, TAU);
  c.closePath();
  paint(eve("#fffdf8"), eve("#c9bfb2"));
  c.clip();
  c.fillStyle = eve(mix(col, "#ffffff", 0.3));
  for (const dx of [-21, 3]) c.fillRect(dx, top - 24, 18 * (dx < 0 ? 0.85 : 1), 26);
  c.restore();
}

// A crate in the air or on the grass. fall: 0 to 1 (3 s). With calm, it fades in at its spot, with no parachute.
function crateAt(item, hits) {
  const { cr, x, y, fall, since } = item;
  const col = cr.m ? "#e9b949" : cr.col;
  c.save();
  if (view.calm) c.globalAlpha = Math.min(1, since / 0.6);
  else if (fall < 1) {
    const y0 = Math.min(v.rect.y0 - 40, y - 360);
    const k = 1 - (1 - fall) ** 1.4;
    const cy = y0 + (y - y0) * k;
    const swing = Math.sin(view.clock * 2.1) * 0.13 * (1 - fall);
    grow(x, cy - 76 * KC, KC);
    c.rotate(swing);
    c.translate(0, 76);
    chute(col, 1);
    crate(cr.col, cr.n, cr.m);
    shrink();
    c.restore();
    return;
  } else if (since - 3 < 0.6) {
    // The parachute folds down in 0.6 s after the landing.
    const fold = since - 3;
    c.save();
    c.globalAlpha = 1 - fold / 0.6;
    grow(x + fold * 54, y + fold * 90, KC);
    chute(col, 1 - fold / 0.6);
    shrink();
    c.restore();
  }
  grow(x, y, KC);
  crate(cr.col, cr.n, cr.m);
  shrink();
  c.restore();
  hits.push({ ...boxOf.crate(x, y), cr });
}

// The effects in the world: floating text, soil of a new plant, the splash of a full can, the lid of an open crate.
function effect(f) {
  const t = view.clock - f.t0 - (f.delay ?? 0);
  if (t < 0) return;
  const k = Math.min(1, t / f.dur);
  c.save();
  if (f.k === "float") {
    c.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
    const size = Math.max(11, 13 / v.zoom);
    const y = f.y - (view.calm ? 0 : 26 * Math.sqrt(k));
    c.font = `700 ${size}px system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineWidth = size * 0.22;
    c.strokeStyle = v.dark ? "rgba(20, 20, 30, 0.8)" : "rgba(70, 45, 20, 0.75)";
    c.strokeText(f.text, f.x, y);
    c.fillStyle = f.note ? "#ffffff" : f.seed ? "#d7efc0" : "#ffd36b";
    c.fillText(f.text, f.x, y);
  } else if (f.k === "plop") {
    c.globalAlpha = 1 - k;
    for (let n = 0; n < 6; n++) {
      const a = Math.PI + (Math.PI * (n + 0.5)) / 6;
      blob(f.x + Math.cos(a) * 14 * k, f.y - 2 + Math.sin(a) * 10 * k + 12 * k * k, 1.8, eveWall(SOIL));
    }
  } else if (f.k === "splash") {
    // The can is full: a small splash of drops at the tap.
    c.globalAlpha = 1 - k;
    for (let n = 0; n < 7; n++) {
      const a = Math.PI + (Math.PI * (n + 0.5)) / 7;
      blob(f.x + Math.cos(a) * 18 * k, f.y + Math.sin(a) * 16 * k + 14 * k * k, 2, eve(WATER));
    }
  } else if (f.k === "lid") {
    c.globalAlpha = 1 - k;
    const body = eve(mix(f.col, WOOD, 0.3));
    grow(f.x + (view.calm ? 0 : 36 * k), f.y - 28 * KC - (view.calm ? 0 : 72 * k - 61 * k * k), KC);
    c.rotate(view.calm ? 0 : k * 1.6);
    box(-19, -3.5, 38, 7, 2.5, mix(body, "#ffffff", 0.14));
    shrink();
  }
  c.restore();
}

// The yard of the frame, in world units, after the rooms. hits: the hits of the game, front last.
export function drawYard(yard, hits) {
  view = yard;
  const items = [];
  const late = [];
  for (const { b, geo, places, closed } of yard.buildings) {
    if (!visible(b.x0 - 160, -220, b.x1 + 160, FENCE_Y + 40)) continue;
    for (const pl of places) items.push([pl.y + BED.h, () => bedAndPlant(pl, hits, late)]);
    if (closed) items.push([SIGN_Y, () => bedSign(places[1], yard.price, late)]);
    border(b, geo, items);
  }
  const { shed: sh } = yard;
  items.push([sh.y, () => {
    grow(sh.x, sh.y, KS);
    shed(0, 0);
    shrink();
    hits.push(boxOf.shed(sh));
  }]);
  const { garden } = yard;
  const tp = yard.tap;
  items.push([tp.y, () => {
    grow(tp.x, tp.y, KT);
    tap(0, 0, garden.filling);
    shrink();
    hits.push(boxOf.tap(tp));
  }]);
  // The ring of a walk on the grass, under the avatar.
  if (garden.ring) items.push([garden.ring.y - 40, () => ring(garden.ring)]);
  for (const d of yard.decor) {
    items.push([d.y, () => {
      c.save();
      popIn(`d:${d.id}`, d.x, d.y);
      grow(d.x, d.y, KD);
      decor(d.id, 0, 0);
      shrink();
      c.restore();
    }]);
  }
  for (const item of yard.crates) items.push([item.y + (item.fall < 1 ? 1000 : 0), () => crateAt(item, hits)]);
  // A raid: the people on the lawn and the zombies. Their hits go after the beds: a click on a zombie wins.
  const { raid } = yard;
  const folks = [];
  const foes = [];
  for (const o of raid.outs) items.push([o.y + 0.5, () => outsider(o, folks, yard.clock)]);
  for (const z of raid.foes) items.push([z.y + 0.5, () => zombie(z, foes, yard.clock, raid.paused)]);
  if (raid.you) items.push([raid.you.y + 0.6, () => you(raid.you, yard.clock, raid.armed, garden.fill)]);
  if (raid.rally) items.push([raid.rally.y, () => flag(raid.rally, yard.clock)]);
  items.sort((a, b) => a[0] - b[0]);
  for (const [, draw] of items) draw();
  hits.push(...late, ...folks, ...foes);
  for (const f of yard.fx) if (f.k !== "fly") effect(f);
  if (garden.arrow) arrow(garden.arrow);
  for (const p of particles(yard, v.dark)) particle(p);
  raidTop(raid, yard.clock);
}

// The garden tap (lot G5): a stand pipe on a flat stone, a red wheel, a spout and a green hose in a coil. filling: the
// water runs from the spout into the can of the avatar.
function tap(x, y, filling) {
  const pipe = eve("#9aa7b5");
  const stone = eve("#c9c2b4");
  shadow(x + 4, y + 1, 22, 4);
  box(x - 12, y - 5, 24, 7, 3, stone);
  const hose = eve("#5f9e6e");
  c.lineWidth = 2.6;
  c.strokeStyle = hose;
  for (const r of [9, 6.5]) {
    c.beginPath();
    c.ellipse(x + 17, y - 3, r, r * 0.38, 0, 0, TAU);
    c.stroke();
  }
  limb([[x + 3, y - 9], [x + 8, y - 4], [x + 12, y - 3]], 2.6, hose);
  box(x - 4, y - 52, 8, 48, 2, pipe);
  limb([[x + 2, y - 44], [x + 11, y - 44], [x + 13, y - 38]], 4.2, pipe);
  limb([[x, y - 52], [x, y - 55]], 2, pipe);
  dot(x, y - 56, 4.6, eve("#d9473f"));
  blob(x, y - 56, 1.4, mix(eve("#d9473f"), "#ffffff", 0.45));
  if (!filling) return;
  c.save();
  c.globalAlpha = 0.85;
  limb([[x + 13, y - 37], [x + 13.5, y - 27]], 2.2, eve(WATER));
  c.restore();
}

// The ring of a walk: where the avatar goes (it shrinks a little at the start, no motion with calm).
function ring(r) {
  const k = view.calm ? 1 : Math.min(1, (view.clock - r.t0) / 0.25);
  c.save();
  c.beginPath();
  c.ellipse(r.x, r.y + 1, 26 + 10 * (1 - k), 8.5 + 3 * (1 - k), 0, 0, TAU);
  c.strokeStyle = v.dark ? "rgba(255, 228, 170, 0.75)" : "rgba(255, 255, 255, 0.95)";
  c.lineWidth = 2.5;
  c.stroke();
  c.beginPath();
  c.ellipse(r.x, r.y + 1, 4, 1.6, 0, 0, TAU);
  c.fillStyle = c.strokeStyle;
  c.fill();
  c.restore();
}

// The hint arrow over the plant to water or to harvest: a soft chevron, its tip just over the plant, that bobs and
// pulses (still with calm). It keeps at least its size on the screen.
function arrow(a) {
  const k = Math.max(1.5, 1.3 / v.zoom);
  const t = view.calm ? 0 : view.clock;
  const bob = view.calm ? 0 : Math.abs(Math.sin(t * 3)) * 8;
  c.save();
  c.globalAlpha = view.calm ? 0.95 : 0.7 + 0.3 * Math.abs(Math.sin(t * 3));
  grow(a.x, a.y - bob * k + 6 * k, k); // a.x, a.y: the tip.
  c.beginPath();
  c.moveTo(-11, -22);
  c.lineTo(0, -6);
  c.lineTo(11, -22);
  c.lineTo(5, -22);
  c.lineTo(0, -15);
  c.lineTo(-5, -22);
  c.closePath();
  c.lineJoin = "round";
  paint(eve("#f6c945"), v.dark ? "rgba(20, 20, 30, 0.8)" : "#8a6a2a");
  shrink();
  c.restore();
}

// The coins and seeds that fly to the HUD, the label of the avatar and the crosshair, in screen px, over all the scene.
export function drawYardScreen(yard) {
  view = yard;
  youScreen(yard.raid, yard.garden.prompt);
  for (const f of yard.fx) {
    if (f.k !== "fly") continue;
    const t = view.clock - f.t0 - f.delay;
    if (t < 0) continue;
    const k = Math.min(1, t / f.dur);
    const e = k * k * (3 - 2 * k);
    const mx = (f.sx + f.tx) / 2;
    const my = Math.min(f.sy, f.ty) - 60;
    const x = (1 - e) ** 2 * f.sx + 2 * (1 - e) * e * mx + e * e * f.tx;
    const y = (1 - e) ** 2 * f.sy + 2 * (1 - e) * e * my + e * e * f.ty;
    c.save();
    c.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
    if (f.item === "coin") {
      dot(x, y, 6.5, COIN);
      c.beginPath();
      c.arc(x, y, 3.6, 0, TAU);
      c.strokeStyle = ink(COIN);
      c.lineWidth = 1.1;
      c.stroke();
    } else {
      box(x - 5, y - 7, 10, 14, 2, "#f4efe2");
      leaf(x, y + 2, 0, -6, 0.3, LEAVES[0], 3);
    }
    c.restore();
  }
}

// A small drawing on a canvas of size px (2 pixels per px) with the pen of draw.js: the icons and the badges.
function pad(size, dark, className, draw) {
  const ratio = 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  canvas.className = className;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const back = pen(ctx, { dark, detail: true, calm: true, time: 0, zoom: 2, rect: { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 } });
  const saved = view;
  view = { calm: true, clock: 0, pops: new Map() };
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  draw();
  view = saved;
  back();
  return canvas;
}

// A small drawing of a ripe plant, a decoration or a bed, for the popovers: a canvas of 32 px. kind "arm": an upgrade of
// the Armory (blaster, magazine, bomb, boots, training), drawn on the 32 px grid.
const ICON = { plant: (id) => TALL[id][4] + 4, decor: (id) => ({ lamp: 92, flag: 96, scarecrow: 78, greenhouse: 90, fountain: 70 })[id] ?? 46, bed: () => 74 };
export function iconOf(kind, id, dark) {
  const size = 32;
  if (kind === "arm") return pad(size, dark, "yard-icon", () => ARM[id]());
  if (kind === "can") {
    return pad(size, dark, "yard-icon", () => {
      grow(9, 13, 1.25);
      can(0, 0, false, 1);
      shrink();
    });
  }
  return pad(size, dark, "yard-icon", () => {
    const k = Math.min(0.9, 28 / ICON[kind](id));
    grow(size / 2, size - 3, k);
    if (kind === "plant") plant(id, 0, 0, 4, 0);
    else if (kind === "decor") decor(id, id === "flag" ? -18 : 0, 0);
    else {
      bed({ x: -56, y: -48, bed: {} });
      grow(0, -15, 1.6);
      PLANTS.carrot(0, 0, 2);
    }
    shrink();
  });
}

// The Armory icons.
const BLUE = "#4f7fc2";
const ARM = {
  blaster: () => {
    box(5, 12, 19, 7, 3, eve(BLUE));
    box(23, 13, 5, 5, 2, eve("#e8c45e"));
    box(9, 17, 5, 8, 2, eve(mix(BLUE, "#000000", 0.2)));
  },
  magazine: () => {
    box(10, 7, 12, 19, 3, eve("#7f8796"));
    for (let k = 0; k < 3; k++) box(13, 10 + k * 5, 6, 3, 1.5, eve("#e8c45e"));
  },
  bomb: () => {
    dot(16, 16, 10, v.dark ? "rgba(170, 210, 255, 0.35)" : "rgba(214, 238, 255, 0.9)");
    c.beginPath();
    c.arc(16, 16, 10, 0, TAU);
    c.strokeStyle = eve("#7aa6d8");
    c.lineWidth = 1.5;
    c.stroke();
    c.beginPath();
    c.arc(16, 16, 7.5, -0.5, 0.9);
    c.strokeStyle = eve("#f2b6c6");
    c.stroke();
    blob(12.5, 12, 2, "#ffffff");
  },
  boots: () => {
    box(9, 6, 9, 16, 3, eve("#8a6248"));
    box(9, 18, 17, 8, [3, 5, 3, 3], eve("#8a6248"));
    box(8, 25, 19, 3, 1.5, eve("#4a3b3f"));
  },
  training: () => {
    c.beginPath();
    c.arc(16, 19, 11, Math.PI, TAU);
    c.closePath();
    paint(eve("#7b8b4f"));
    box(4, 18, 24, 3.5, 1.75, eve("#6b7742"));
    star(16, 12, 4.5, eve("#f6c945"));
  },
};

// The badge of an achievement (yard.js ACH): a round medal in a soft color, a small drawing, and a number for a count.
// A canvas of 36 px. The journal grays a locked badge (style.css).
const BADGES = {
  crate1: ["#f6e3a6", "crate"], crate10: ["#f6e3a6", "crate", "10"], crate100: ["#f3d58c", "crate", "100"], crate500: ["#efc56f", "crate", "500"],
  harvest1: ["#d7efc0", "plant", "carrot"], harvest50: ["#d7efc0", "plant", "tomato", "50"], pumpkin: ["#f8dcc4", "plant", "pumpkin"],
  apple: ["#d7efc0", "plant", "apple"], decor5: ["#cfe5ef", "decor", "gnome"], decorAll: ["#cfe5ef", "decor", "fountain"],
  raid1: ["#f2d6cf", "medal"], zombies100: ["#f2d6cf", "zombie", "100"], clean: ["#e1ecd0", "helmet"], day20: ["#fbe7b0", "sun", "20"],
  ripe12: ["#d7efc0", "plant", "daisy", "12"], level10: ["#e3d6f5", "level"], sharp: ["#d6e6f7", "target"], untouched: ["#f6dcd6", "cap"],
};
export function badgeOf(id, dark) {
  const [fill, kind, ...rest] = BADGES[id];
  const tag = rest.find((item) => /^\d+$/.test(item));
  const what = rest.find((item) => !/^\d+$/.test(item));
  return pad(36, dark, "yard-badge", () => {
    dot(18, 18, 16, eve(fill));
    c.save();
    c.beginPath();
    c.arc(18, 18, 15, 0, TAU);
    c.clip();
    if (kind === "crate" || kind === "medal") {
      grow(18, 28, 0.56);
      crate(kind === "medal" ? "#e9b949" : "#e8a25e", "", kind === "medal");
      shrink();
    } else if (kind === "plant") {
      grow(18, 30, Math.min(0.75, 24 / (TALL[what][4] + 4)));
      plant(what, 0, 0, 4, 1);
      shrink();
    } else if (kind === "decor") {
      grow(18, 30, Math.min(0.75, 24 / ICON.decor(what)));
      decor(what, 0, 0);
      shrink();
    } else if (kind === "zombie") {
      dot(18, 19, 9, eve("#a9c49a"));
      for (const [x, r] of [[14.5, 3.4], [21, 2.8]]) {
        dot(x, 17.5, r, eve("#fffdf8"));
        blob(x + 0.8, 17.8, r * 0.38, "#2b2b33");
      }
      c.beginPath();
      c.ellipse(18.5, 23.5, 2.6, 1.1, 0, 0, TAU);
      c.fillStyle = "#4a3b3f";
      c.fill();
    } else if (kind === "helmet") {
      sprout(18, 30, false);
      c.beginPath();
      c.ellipse(18, 17, 10, 8, 0, Math.PI, TAU);
      c.closePath();
      paint(eve("#7d8a4e"));
      box(6.5, 16, 23, 3.5, 1.75, eve("#6b7742"));
    } else if (kind === "target") {
      for (const [r, col] of [[12, "#fffdf8"], [9, "#e5534b"], [6, "#fffdf8"], [3, "#e5534b"]]) dot(18, 18, r, eve(col));
      limb([[18, 18], [29, 8]], 2, eve(BLUE));
      limb([[26, 6], [29, 8], [27, 11]], 1.6, eve(BLUE));
    } else if (kind === "cap") {
      c.beginPath();
      c.arc(17, 22, 10, Math.PI, TAU);
      c.closePath();
      paint(eve("#d9473f"));
      box(17, 20, 13, 3.6, 1.8, eve("#b33a33"));
      blob(17, 11.5, 1.6, eve("#ef8d86"));
    } else if (kind === "sun") {
      c.strokeStyle = eve("#e0a92e");
      c.lineWidth = 2;
      c.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * TAU) / 8;
        c.moveTo(18 + Math.cos(a) * 9, 18 + Math.sin(a) * 9);
        c.lineTo(18 + Math.cos(a) * 12.5, 18 + Math.sin(a) * 12.5);
      }
      c.stroke();
      dot(18, 18, 6.5, eve("#f6c945"));
    } else {
      // A level ring with 10 in the middle.
      c.beginPath();
      c.arc(18, 18, 10.5, -Math.PI / 2, Math.PI * 1.5);
      c.strokeStyle = eve("#7fb77e");
      c.lineWidth = 3;
      c.stroke();
      text("10", 18, 18.5, "700 10px system-ui, sans-serif", eve("#3a3a40"));
    }
    c.restore();
    if (tag) {
      c.font = "700 7.5px system-ui, sans-serif";
      const w = c.measureText(tag).width + 7;
      box(34 - w, 26, w, 10, 5, eve("#fffdf8"));
      text(tag, 34 - w / 2, 31.3, "700 7.5px system-ui, sans-serif", eve("#3a3a40"));
    }
  });
}
