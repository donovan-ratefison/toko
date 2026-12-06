// Office: the garden work of the avatar "You" out of a raid (The Yard, lot G5). G or the HUD button "Go out" brings
// the avatar out of the glass doors; the movement keys or a click on the lawn walk it; a click on a thing of the garden
// (a bed, a plant, a crate, the shed, the tap) walks it there and does the work. Next to a thing (60 wu), a prompt
// floats above the avatar ("E: water Tomato") and E does the work. The watering can holds 5 units (the Big can of the
// shed: 3 more a level) and fills at the tap. A "First steps" card teaches the game, the "Tips" popover and a tip line
// under the HUD give tips, and ? opens the card of all the keys. yard.js gives the state and the work (initGarden),
// avatar.js moves the avatar, yard-draw.js and raid-draw.js draw the tap, the prompt, the ring of a walk and the arrow.

import { avatar, avatarOut, busy, goIn, goOut, PAD, walkAvatar } from "./avatar.js";
import { el } from "./chat.js";
import { aiming, inRaid } from "./raid.js";
import { YARD_DEPTH } from "./world.js";
import { BED, boxOf, plantTop } from "./yard-draw.js";
import { ripe, SPECIES, thirsty } from "./yard.js";

export const NEAR = 60; // wu: the avatar does the work of a thing this near.
export const BIG_CAN = [80, 200, 450]; // The prices of the 3 levels of the Big can.
export const canMax = (y) => 5 + 3 * y.bc;
export const ARROWS = 3; // The hint arrow shows the first 3 times.
const TIP_GAP_S = 600; // A tip line under the HUD each 10 minutes outside,
const TIP_S = 6; // for 6 s,
const TIPS_A_DAY = 3; // 3 times a day at most.
const FOLD = 64; // q: bits 0 to 5 are the done steps, 64 the folded card.
const ALL = 63;
const STEP_COINS = 5;
const DONE_COINS = 50;
// The First steps: the name and the keys (moves: WASD or ZQSD).
const STEPS = [
  ["Go out", () => ["G"]],
  ["Walk", (moves) => [moves, "or click the lawn"]],
  ["Fill the can at the tap", () => ["E"]],
  ["Water a thirsty plant", () => ["E"]],
  ["Harvest a ripe plant", () => ["E"]],
  ["Open a crate", () => ["E"]],
];
export const TIPS = [
  "Working agents are the sun: each one makes the garden grow faster.",
  "Idle agents water a plant that you forget for 5 minutes.",
  "Open crates to get seeds: each finished task drops one.",
  "The first crate of the day gives double coins.",
  "Ripe plants have a glowing ring.",
  "Pumpkins take long but pay well.",
  "Fill the can at the tap next to the shed.",
  "The Big can in the shed holds 3 more units of water.",
  "Click a plant: you walk to it and do the work.",
  "Flowers in full bloom make the yard beautiful: crates give more coins.",
  "Open a crate each day to keep your streak.",
  "Press ? to see all the keys.",
  "Spend coins in the Armory to win raids more easily.",
  "Press F in a raid: the soldiers follow you.",
  "Right click a zombie: all soldiers shoot it.",
];

let G = null; // From yard.js: { env, state, clock, fx, changed, earn, water, harvest, plant, crate, shop, buyBed }.
let things = []; // The things of the garden of the last frame: { key, h (as a hit), foot (the rect on the grass) }.
let near = null; // The nearest thing in reach that has a prompt: { ...thing, text }.
let walked = 0; // Seconds of walk outside (the step Walk).
let tipWait = 0; // Seconds outside since the last tip line.
let tipUntil = 0; // The tip line shows until this clock.
let finished = -1; // The clock when the First steps were all done (the card folds 5 s later).
let tipsPop = null;
let keysPop = null;
const dom = {};

// The distance from the point x, y to the rect r (0 inside).
const gap = (r, x, y) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
const blocked = () => [...G.env.people.values()].some((p) => p.state === "blocked" && !p.leaving);
// The avatar is out of the building (or comes out) and no raid is on.
export const strolling = () => avatarOut() && !inRaid();

export function initGarden(game) {
  G = game;
  for (const id of ["hud-can", "hud-can-fill", "hud-out", "hud-tips", "yard-under", "yard-mode", "yard-tip", "yard-tip-text", "yard-steps", "controls"]) {
    dom[id] = document.getElementById(id);
  }
  dom["hud-out"].addEventListener("click", toggleOut);
  dom["hud-tips"].addEventListener("click", openTips);
  // E does the work of the nearest thing, G goes out or in, ? shows all the keys. Not in the chat panel or a popover,
  // and not a letter at the place of a movement key (a Dvorak "e" is at the place of D: it moves, it does no work).
  const skip = (event) => event.repeat || Boolean(PAD[event.code]) || Boolean(event.target?.closest?.(".tk-pop, #chat"));
  toko.ui.key("e", (event) => skip(event) || (G.state()?.on && perform(near)));
  toko.ui.key("g", (event) => skip(event) || toggleOut());
  toko.ui.key("?", (event) => event.repeat || openKeys());
}

// The avatar comes out (the step Go out), or goes in. Not in a raid.
function toggleOut() {
  if (!G.state()?.on || inRaid()) return;
  if (avatarOut()) return goIn();
  comeOut();
}
function comeOut() {
  goOut();
  step(0);
}

// The things of the garden of the yard view: the beds and the closed places, the crates on the grass, the shed and the
// tap. Each with its hit (for the work of yard.js and the popovers) and its rect on the grass (the reach).
function thingsOf(view) {
  const list = [];
  for (const { places } of view.buildings) {
    for (const pl of places) {
      const top = pl.bed?.p ? pl.y + 33 - plantTop(pl.bed.p, pl.stage) : pl.y + 27;
      const foot = { x0: pl.x, y0: pl.y, x1: pl.x + BED.w, y1: pl.y + BED.h };
      const h = { type: "yard", what: pl.bed ? "bed" : "place", act: true, host: pl.host, i: pl.i, bed: pl.bed, px: pl.x + BED.w / 2, py: pl.y + 33, top, ...foot, y0: Math.min(top, pl.y) };
      list.push({ key: `bed:${pl.host}|${pl.i}`, h, foot });
    }
  }
  for (const item of view.crates) {
    if (item.fall < 1) continue;
    const h = { ...boxOf.crate(item.x, item.y), cr: item.cr };
    list.push({ key: `crate:${item.cr.id}`, h, foot: { x0: h.x0, y0: item.y - 18, x1: h.x1, y1: item.y + 3 } });
  }
  const shed = boxOf.shed(view.shed);
  list.push({ key: "shed", h: shed, foot: { x0: shed.x0, y0: shed.y1 - 42, x1: shed.x1, y1: shed.y1 } });
  const tap = boxOf.tap(view.tap);
  list.push({ key: "tap", h: tap, foot: { x0: tap.px - 14, y0: tap.py - 10, x1: tap.px + 14, y1: tap.py + 3 } });
  return list;
}
const keyOf = (h) => (h.what === "bed" || h.what === "place" ? `bed:${h.host}|${h.i}` : h.what === "crate" ? `crate:${h.cr.id}` : h.what === "shed" || h.what === "tap" ? h.what : null);

// The prompt of a thing, or null when it has no work now. In a raid, only the tap. A closed place has no prompt (E
// never spends coins by chance): a click on it walks there and opens it.
function promptOf({ h }, y) {
  if (inRaid() && h.what !== "tap") return null;
  if (h.what === "tap") return y.wc < canMax(y) ? "E: fill the can" : null;
  if (h.what === "shed") return "E: open the shed";
  if (h.what === "crate") return h.cr.m ? "E: open the medal crate" : `E: open crate from ${h.cr.n}`;
  if (h.what === "place") return null;
  const bed = h.bed;
  if (!bed.p) return "E: plant a seed";
  const name = SPECIES[bed.p].name;
  if (thirsty(bed)) return y.wc > 0 ? `E: water ${name}` : "The can is empty. Fill it at the tap.";
  return ripe(bed) ? `E: harvest ${name}` : null;
}

// Where the avatar stands to do the work of a thing, from the point "from": at the side of a bed or a crate (the side
// near "from"), in front of the door of the shed, at the left of the tap.
function standOf({ h, foot }, from) {
  if (h.what === "shed") return { x: h.x0 + 0.33 * (h.x1 - h.x0), y: foot.y1 + 16 };
  if (h.what === "tap") return { x: h.px - 24, y: h.py + 6 };
  const left = from.x < (foot.x0 + foot.x1) / 2;
  if (h.what === "crate") return { x: left ? foot.x0 - 18 : foot.x1 + 18, y: h.py + 2 };
  return { x: left ? foot.x0 - 8 : foot.x1 + 8, y: foot.y1 + 4 };
}

// What the drawing needs, each frame (yardView of yard.js): the prompt, the ring of a walk, the hint arrow, the water in
// the can, the tap that runs. view: { buildings, crates, shed, tap }.
export function gardenView(view) {
  const y = G.state();
  const you = avatar();
  things = thingsOf(view);
  near = null;
  // No prompt while the avatar comes out, does a work, is down, or the raid is paused.
  if (you?.phase === "out" && !you.act && !(you.down > 0) && (!inRaid() || aiming())) {
    let best = NEAR;
    for (const t of things) {
      const d = gap(t.foot, you.x, you.y);
      if (d > best) continue;
      const text = promptOf(t, y);
      if (!text) continue;
      best = d;
      near = { ...t, text };
    }
  }
  // The hint arrow: over the nearest thirsty or ripe plant, the first times.
  let arrow = null;
  if (y.hint > 0 && you && strolling()) {
    let far = Infinity;
    for (const { h } of things) {
      if (h.what !== "bed" || !(thirsty(h.bed) || ripe(h.bed))) continue;
      const d = Math.hypot(h.px - you.x, h.py - you.y);
      if (d < far) {
        far = d;
        arrow = { x: h.px, y: h.top - 4 };
      }
    }
  }
  const goal = you?.goal;
  return {
    prompt: near ? { text: near.text, key: near.text.startsWith("E:") } : null,
    ring: goal && you.phase !== "door" ? { x: goal.x, y: goal.y, t0: goal.t0 ?? (goal.t0 = G.clock()) } : null,
    arrow, fill: y.wc / canMax(y), filling: you?.act?.k === "fill" && you.act.t > 0.15,
  };
}

// The work of a thing, by the avatar next to it (E, or the end of a walk after a click). Gives true when it works.
function perform(t) {
  const you = avatar();
  if (!t || you?.phase !== "out" || (you.act && you.act.k !== "kneel") || you.down > 0) return false;
  if (gap(t.foot, you.x, you.y) > NEAR + 1) return false;
  if (inRaid() && (!aiming() || t.h.what !== "tap")) return false;
  const y = G.state();
  const { h } = t;
  // A popover of the work (shed, crate, seeds) opens above the thing and the avatar: both stay in view.
  const box = { ...h, x0: Math.min(h.x0, you.x - 24), x1: Math.max(h.x1, you.x + 24), y0: Math.min(h.y0, you.y - 175) };
  if (h.what === "tap") {
    if (y.wc >= canMax(y)) return false;
    busy("fill", 1, h.px, {}, () => {
      y.wc = canMax(y);
      G.fx.push({ k: "splash", x: h.px + 20, y: h.py - 52, t0: G.clock(), dur: 0.5 });
      G.changed();
      step(2);
    });
    return true;
  }
  if (h.what === "shed") return G.shop(box), true;
  if (h.what === "place") return G.buyBed(h), true;
  if (h.what === "crate") {
    if (!y.cr.includes(h.cr)) return false;
    busy("open", 0.5, h.px);
    G.crate(box);
    step(5);
    return true;
  }
  const bed = h.bed;
  if (!bed.p) {
    busy("kneel", Infinity, h.px);
    G.plant(box, () => avatar()?.act?.k === "kneel" && (avatar().act = null));
    return true;
  }
  if (thirsty(bed)) {
    if (y.wc <= 0) {
      G.fx.push({ k: "float", x: you.x, y: you.y - 196, text: "Fill the can at the tap", note: true, t0: G.clock(), dur: 1.6 });
      return false;
    }
    y.wc--;
    G.water(h);
    busy("water", 1, h.px, { at: { x: h.px, y: h.py } });
    hinted(y);
    step(3);
    return true;
  }
  if (!ripe(bed)) return false;
  const id = bed.p;
  G.harvest(h, 0.6);
  busy("harvest", 1.1, h.px, { crop: id, from: { x: h.px, y: (h.top + h.py) / 2 } });
  hinted(y);
  step(4);
  return true;
}
function hinted(y) {
  if (y.hint > 0) y.hint--;
}

// A click on a thing of the garden (yard.js): the avatar comes out when it is in, walks to the thing, then does its
// work. Not in a raid.
export function reach(h) {
  const key = keyOf(h);
  if (inRaid() || !key) return;
  const t = things.find((item) => item.key === key);
  if (!t) return;
  if (!avatarOut()) comeOut();
  const you = avatar();
  const at = standOf(t, you.phase === "door" ? { x: you.x, y: you.y + 110 } : you);
  walkAvatar(at.x, at.y, () => perform(things.find((item) => item.key === key)));
}

// A click on the lawn (main.js) while the avatar is out: it walks there. Gives true when it walks.
export function walkHere(w) {
  if (!G.state()?.on || !strolling() || w.y < 0 || w.y > YARD_DEPTH + 40) return false;
  walkAvatar(w.x, w.y);
  return true;
}

// A step of the First steps is done: a check mark and 5 coins. All the steps: 50 coins more, and the card folds.
function step(i) {
  const y = G.state();
  const bit = 1 << i;
  if (y.q & bit) return;
  y.q |= bit;
  G.earn(STEP_COINS);
  if ((y.q & ALL) === ALL) {
    G.earn(DONE_COINS);
    finished = G.clock();
    toko.ui.toast("First steps done: +50 coins, you are a gardener.");
  }
  G.changed();
}

// One frame, while the game is on: the step Walk, the tip line each 10 minutes outside, the fold of a done card.
export function stepGarden(dt) {
  const y = G.state();
  const you = avatar();
  const out = strolling();
  if (out && you.phase === "out" && you.walk && (walked += dt) > 0.4) step(1);
  const now = G.clock();
  if (out) tipWait += dt;
  if (tipWait >= TIP_GAP_S && y.tp[1] < TIPS_A_DAY && out && !blocked()) {
    tipWait = 0;
    y.tp[1]++;
    dom["yard-tip-text"].textContent = nextTip(y);
    tipUntil = now + TIP_S;
    G.changed();
  }
  if (tipUntil && (now > tipUntil || inRaid() || blocked())) tipUntil = 0;
  if (finished >= 0 && now - finished > 5) {
    finished = -1;
    y.q |= FOLD;
    G.changed();
  }
  showGarden();
}
const nextTip = (y) => TIPS[y.tp[0]++ % TIPS.length];

// The game turns off: the popovers close and the parts under the HUD hide.
export function gardenOff() {
  tipsPop?.close();
  tipUntil = 0;
  finished = -1;
  showGarden();
}

// The HUD and the parts under it: the can gauge, the buttons Go out and Tips, the mode chip, the tip line and the First
// steps card. Each changes only when its content does.
const sigs = {};
const changed = (id, sig) => sigs[id] !== sig && ((sigs[id] = sig), true);
function showGarden() {
  const y = G.state();
  const on = Boolean(y?.on);
  dom["yard-under"].hidden = !on || inRaid();
  if (!on) return;
  const max = canMax(y);
  if (changed("can", `${y.wc}/${max}`)) {
    const label = `Watering can: ${y.wc} of ${max}`;
    dom["hud-can"].setAttribute("aria-label", label);
    dom["hud-can"].title = y.wc ? label : `${label}. Fill it at the tap next to the shed.`;
    dom["hud-can-fill"].style.setProperty("--k", String(y.wc / max));
    dom["hud-can"].classList.toggle("empty", !y.wc);
  }
  const out = avatarOut();
  if (changed("out", `${out} ${inRaid()}`)) {
    const button = dom["hud-out"];
    button.disabled = inRaid();
    button.classList.toggle("on", out);
    const label = inRaid() ? "Go in: not during a raid" : out ? "Go in (G)" : "Go out (G)";
    button.title = label;
    button.setAttribute("aria-label", label);
  }
  const moves = G.env.moves();
  const mode = dom["yard-mode"];
  mode.hidden = !strolling();
  if (changed("mode", moves)) mode.replaceChildren("Outside: ", el("kbd", "", moves), " move, ", el("kbd", "", "E"), " use, ", el("kbd", "", "G"), " go in");
  dom["yard-tip"].hidden = !tipUntil;
  const card = dom["yard-steps"];
  card.hidden = Boolean(y.q & FOLD);
  if (!card.hidden && changed("steps", `${y.q} ${moves} ${finished >= 0}`)) renderSteps(y, moves);
}

// The First steps card: 6 steps in any order, each with its key; a done step has a check mark and "+5 coins".
function renderSteps(y, moves) {
  const card = dom["yard-steps"];
  const done = STEPS.filter((_, i) => y.q & (1 << i)).length;
  const head = el("div", "steps-head");
  const fold = el("button", "fold");
  fold.type = "button";
  fold.title = "Fold the card. The Tips button opens it again.";
  fold.setAttribute("aria-label", "Fold First steps");
  fold.append(toko.ui.icon("chevron-down"));
  fold.addEventListener("click", () => {
    y.q |= FOLD;
    G.changed();
    showGarden();
  });
  head.append(el("h3", "", "First steps"), el("span", "count", `${done} of ${STEPS.length}`), fold);
  const list = el("ol", "steps");
  STEPS.forEach(([name, keys], i) => {
    const ok = Boolean(y.q & (1 << i));
    const item = el("li", ok ? "done" : "");
    const mark = el("span", "mark", ok ? "" : String(i + 1));
    mark.setAttribute("aria-hidden", "true");
    if (ok) mark.append(toko.ui.icon("check"));
    const side = el("span", "keys");
    if (ok) {
      side.append(el("i", "coin"), `+${STEP_COINS}`);
      side.className = "got";
    } else for (const key of keys(moves)) side.append(key.length <= 4 ? el("kbd", "", key) : ` ${key}`);
    item.append(mark, el("span", "what", name), side);
    item.setAttribute("aria-label", `${name}${ok ? `: done, +${STEP_COINS} coins` : `: ${keys(moves).join(" ")}`}`);
    list.append(item);
  });
  card.replaceChildren(head, list);
  if (done === STEPS.length) card.append(el("p", "end", `+${DONE_COINS} coins, you are a gardener`));
}

// The Tips button of the HUD: one tip at a time with "Next tip", the First steps when they are folded and not done,
// and the keys.
function openTips() {
  if (tipsPop) return tipsPop.close();
  const y = G.state();
  const node = el("div", "yard-pop tips-pop");
  const line = el("p", "tip-text");
  const count = el("span", "tip-n");
  const show = () => {
    const i = y.tp[0] % TIPS.length;
    line.textContent = nextTip(y);
    count.textContent = `${i + 1} of ${TIPS.length}`;
    G.changed();
  };
  const head = el("div", "yard-head");
  head.append(el("h3", "", "Tips"), count);
  const actions = el("div", "actions");
  const button = (text, primary, onClick) => {
    const b = el("button", primary ? "btn primary" : "btn", text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  if ((y.q & FOLD) && (y.q & ALL) !== ALL) {
    const n = STEPS.filter((_, i) => y.q & (1 << i)).length;
    actions.append(button(`First steps (${n} of ${STEPS.length})`, false, () => {
      y.q &= ~FOLD;
      G.changed();
      tipsPop?.close();
      showGarden();
    }));
  }
  const next = button("Next tip", true, show);
  actions.append(button("Keys", false, () => (tipsPop?.close(), openKeys())), next);
  show();
  node.append(head, line, actions);
  tipsPop = toko.ui.popover(dom["hud-tips"], node, { placement: "bottom", onClose: () => (tipsPop = null) });
  tipsPop.el.setAttribute("aria-label", "Tips");
  next.focus();
}

// ?: the card of all the keys of the office and of the game, under the controls at the top right.
function openKeys() {
  if (keysPop) return keysPop.close();
  const moves = G.env.moves();
  const groups = [
    ["Office", [
      [["Drag"], "move the view"], [[moves, "Arrows"], "move the view"], [["Wheel", "+", "-"], "zoom"], [["0"], "fit all the buildings"],
      [["Double click"], "fit a room"], [["M"], "minimap on or off"], [["N"], "names on or off"], [["B"], "next agent that waits for you"],
      [["F"], "full screen"], [["F2"], "rename the agent of the chat"], [["Esc"], "close the chat panel"],
    ]],
    ["The Yard", [
      [["Y"], "the game on or off"], [["G"], "go out or go in"], [[moves, "Arrows"], "walk, when you are out"], [["Click"], "walk there, or use a thing"],
      [["E"], "water, harvest, plant, open"], [["?"], "this card"],
    ]],
    ["A raid", [
      [["Hold click"], "fire"], [["Space"], "bubble bomb"], [["R"], "reload"], [["Right click"], "give orders"], [["F"], "follow me"], [["P", "Esc"], "pause"],
    ]],
  ];
  const node = el("div", "yard-pop keys-pop");
  const cols = el("div", "cols");
  for (const [title, lines] of groups) {
    const group = el("section");
    const list = el("dl", "raid-keys");
    for (const [keys, what] of lines) {
      const dt = el("dt");
      dt.append(...keys.map((key) => el("kbd", "", key)));
      list.append(dt, el("dd", "", what));
    }
    group.append(el("h4", "", title), list);
    cols.append(group);
  }
  node.append(el("h3", "", "Keys"), cols);
  keysPop = toko.ui.popover(dom.controls, node, { placement: "bottom", onClose: () => (keysPop = null) });
  keysPop.el.setAttribute("aria-label", "Keys");
}

// For the tests and the mock mode: the nearest thing and its prompt, the things, the tip line; soonTip: the next tip
// line comes at the next frame (when it can show).
export const gardenState = () => ({ near, things, tipWait, tipUntil, tips: Boolean(tipsPop), keys: Boolean(keysPop) });
export const soonTip = () => (tipWait = TIP_GAP_S);
