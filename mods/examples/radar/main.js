// Radar: a round sonar in a small window. Each agent is a dot at a fixed angle (from its name).
// The distance from the center shows the state: working near the center, idle at the edge.
// Each agent.state event sends a ping from the dot.

const STATE = {
  working: { color: "#4ade80", distance: 0.35 },
  blocked: { color: "#f87171", distance: 0.6 },
  failed: { color: "#f87171", distance: 0.6 },
  done: { color: "#2dd4bf", distance: 0.75 },
  idle: { color: "#94a3b8", distance: 0.85 },
};
const OTHER = { color: "#64748b", distance: 0.85 };
const SWEEP_SECONDS = 4;

let agents = [];
let pings = []; // { name, state, age }: the age is in seconds.

function angleOf(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 360) * Math.PI) / 180;
}

function place(name, state, radius) {
  const { distance } = STATE[state] ?? OTHER;
  const angle = angleOf(name);
  return { x: Math.cos(angle) * radius * distance, y: Math.sin(angle) * radius * distance };
}

function draw(ctx, { dt, time, width: w, height: h }) {
  const radius = Math.min(w, h) / 2 - 8;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);

  // Screen and rings.
  ctx.fillStyle = "rgba(4, 20, 14, 0.92)";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(74, 222, 128, 0.25)";
  ctx.lineWidth = 1;
  for (const r of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  ctx.stroke();

  // Sweep: a fading wedge behind the line.
  const sweep = (time % SWEEP_SECONDS) / SWEEP_SECONDS * Math.PI * 2;
  for (let i = 0; i < 24; i++) {
    const a = sweep - i * 0.03;
    ctx.fillStyle = `rgba(74, 222, 128, ${0.12 * (1 - i / 24)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, a - 0.03, a);
    ctx.closePath();
    ctx.fill();
  }

  // Pings: a ring that grows and fades in 1.2 s.
  pings = pings.filter((p) => (p.age += dt) < 1.2);
  for (const p of pings) {
    const t = p.age / 1.2;
    const { x, y } = place(p.name, p.state, radius);
    ctx.strokeStyle = (STATE[p.state] ?? OTHER).color;
    ctx.globalAlpha = 1 - t;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 4 + t * 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Dots.
  for (const agent of agents) {
    const { x, y } = place(agent.name, agent.status, radius);
    ctx.fillStyle = (STATE[agent.status] ?? OTHER).color;
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.restore();
}

// toko.canvas (/_sdk/ui.js) sizes the canvas for the pixel ratio and runs the loop.
toko.canvas(document.getElementById("radar"), { fps: 60, draw });

// toko.agents.watch gives the live agents. A state change also sends a ping from the dot.
toko.agents.watch((map, change) => {
  agents = [...map.values()];
  if (change.type === "state") pings.push({ name: map.get(change.id).name, state: change.state, age: 0 });
});
