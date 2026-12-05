// Aquarium: one fish per agent, from toko.agents.watch.
// working: fast; idle, done, unknown: slow near the bottom; blocked (or failed): red glow.
// agent.done drops a pearl. A click on a fish shows its name and state, and opens the chat of the agent.

const canvas = document.getElementById("tank");
const label = document.getElementById("label");
const empty = document.getElementById("empty");

const MAX_PEARLS = 40;

let width = 0;
let height = 0;
const fish = new Map(); // key: the agent id of the events, hostId|paneId
const pearls = [];
const bubbles = Array.from({ length: 18 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.5 }));

function hash(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// agents: the Map of toko.agents.watch, from the agent key to the agent. colorHex is the color of the agent in Toko.
function update(agents) {
  for (const [key, agent] of agents) {
    const old = fish.get(key);
    const color = agent.colorHex;
    if (old) Object.assign(old, { name: agent.name, state: agent.status, color });
    else {
      fish.set(key, {
        name: agent.name, state: agent.status, color,
        x: Math.random() * width, y: height * (0.2 + Math.random() * 0.6),
        dir: Math.random() < 0.5 ? -1 : 1, phase: Math.random() * 6, size: 16 + (hash(agent.name) % 8),
      });
    }
  }
  for (const key of fish.keys()) if (!agents.has(key)) fish.delete(key);
  empty.hidden = fish.size > 0;
}

function dropPearl({ id }) {
  const owner = fish.get(id);
  pearls.push({ x: owner ? owner.x : Math.random() * width, y: owner ? owner.y : 0, resting: false });
  if (pearls.length > MAX_PEARLS) pearls.shift();
}

function isAlarm(state) {
  return state === "blocked" || state === "failed";
}

function move(f, seconds) {
  const fast = f.state === "working";
  const speed = (fast ? 140 : 25) * seconds;
  f.phase += (fast ? 10 : 3) * seconds;
  f.x += f.dir * speed;
  if (f.x < 30) f.dir = 1;
  if (f.x > width - 30) f.dir = -1;
  const target = fast || isAlarm(f.state) ? height * 0.45 + Math.sin(f.phase * 0.3) * height * 0.2 : height - 50;
  f.y += (target - f.y) * Math.min(1, seconds * (fast ? 2 : 0.5));
  if (fast && Math.random() < seconds * 0.3) f.dir = -f.dir;
}

function drawFish(ctx, f) {
  const s = f.size;
  ctx.save();
  ctx.translate(f.x, f.y + Math.sin(f.phase) * 3);
  ctx.scale(f.dir, 1);
  if (isAlarm(f.state)) {
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 18 + Math.sin(f.phase * 2) * 6;
  }
  ctx.fillStyle = f.color;
  // Tail.
  const wag = Math.sin(f.phase * 2) * s * 0.25;
  ctx.beginPath();
  ctx.moveTo(-s * 0.8, 0);
  ctx.lineTo(-s * 1.5, -s * 0.5 + wag);
  ctx.lineTo(-s * 1.5, s * 0.5 + wag);
  ctx.closePath();
  ctx.fill();
  // Body.
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Eye.
  ctx.fillStyle = "#0b2233";
  ctx.beginPath();
  ctx.arc(s * 0.5, -s * 0.12, s * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw(ctx, { dt: seconds }) {
  const water = ctx.createLinearGradient(0, 0, 0, height);
  water.addColorStop(0, "#12405c");
  water.addColorStop(1, "#071824");
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#1d2f2a";
  ctx.fillRect(0, height - 18, width, 18);

  ctx.fillStyle = "rgba(200, 235, 255, 0.25)";
  for (const b of bubbles) {
    b.y -= seconds * 0.05;
    if (b.y < 0) Object.assign(b, { y: 1, x: Math.random() });
    ctx.beginPath();
    ctx.arc(b.x * width, b.y * height, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const p of pearls) {
    if (!p.resting) {
      p.y += seconds * 120;
      if (p.y >= height - 22) Object.assign(p, { y: height - 22, resting: true });
    }
    const shine = ctx.createRadialGradient(p.x - 1.5, p.y - 1.5, 0.5, p.x, p.y, 5);
    shine.addColorStop(0, "#ffffff");
    shine.addColorStop(1, "#c9d6e3");
    ctx.fillStyle = shine;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const f of fish.values()) {
    move(f, seconds);
    drawFish(ctx, f);
  }
}

canvas.addEventListener("click", (event) => {
  const [key, hit] = [...fish].find(([, f]) => Math.hypot(f.x - event.offsetX, f.y - event.offsetY) < f.size * 1.3) ?? [];
  if (!hit) {
    label.hidden = true;
    return;
  }
  label.textContent = `${hit.name}: ${hit.state}`;
  label.style.left = `${event.clientX}px`;
  label.style.top = `${event.clientY}px`;
  label.hidden = false;
  clearTimeout(label.timer);
  label.timer = setTimeout(() => (label.hidden = true), 3000);
  // The chat panel of Toko shows at the right of the view.
  if (toko.can("chat.open")) toko.chat.open(key).catch((error) => (label.textContent = error.message));
});

// toko.canvas (/_sdk/ui.js) sizes the canvas for the pixel ratio and runs the loop.
toko.canvas(canvas, { fps: 60, draw, resize: (size) => ({ width, height } = size) });

toko.agents.watch(update);
toko.on("agent.done", dropPearl);
