// Keep the fire on: each agent.done and each card.created adds a log. The fire grows, sparks fly,
// and the heat goes down slowly when nothing happens.

const countText = document.getElementById("count");

const COOL_PER_SECOND = 0.004; // About 4 minutes from full heat to embers.
const MAX_FLAMES = 600;
let heat = 0.3; // 0: embers only, 1: full fire.
let logs = 0;
let flames = [];
let sparks = [];
let width = 0;
let height = 0;

function addLog() {
  logs += 1;
  heat = Math.min(1, heat + 0.2);
  countText.textContent = logs === 1 ? "1 log" : `${logs} logs`;
  for (let i = 0; i < 40; i++) {
    sparks.push({
      x: width / 2 + (Math.random() - 0.5) * 60,
      y: height * 0.8,
      vx: (Math.random() - 0.5) * 4,
      vy: -3 - Math.random() * 5,
      life: 1,
    });
  }
}

function spawnFlames() {
  const base = height * 0.8;
  const spread = 40 + heat * 120;
  const count = Math.round(2 + heat * 10);
  for (let i = 0; i < count && flames.length < MAX_FLAMES; i++) {
    flames.push({
      x: width / 2 + (Math.random() - 0.5) * spread,
      y: base - Math.random() * 6,
      vx: (Math.random() - 0.5) * 0.6,
      vy: -1 - Math.random() * (1 + heat * 2.5),
      size: 8 + Math.random() * (10 + heat * 24),
      life: 1,
    });
  }
}

// Flame color: white-yellow when young, then orange, then dark red.
function flameColor(life) {
  const g = Math.round(60 + 180 * life);
  const b = Math.round(Math.max(0, life - 0.7) * 300);
  return `rgba(255, ${g}, ${b}, ${0.5 * life})`;
}

function drawLogs(ctx) {
  const visible = Math.min(logs, 8);
  const base = height * 0.8;
  ctx.save();
  ctx.translate(width / 2, base + 12);
  for (let i = 0; i < Math.max(visible, 2); i++) {
    const angle = (i % 2 === 0 ? 1 : -1) * (0.25 + 0.05 * Math.floor(i / 2));
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = i < visible ? "#5a3a24" : "#3a2a20";
    ctx.beginPath();
    ctx.roundRect(-70, -7 - Math.floor(i / 2) * 6, 140, 14, 7);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// The motion is per frame: 60 frames per second, as requestAnimationFrame on most screens.
function draw(ctx, { dt: seconds }) {
  heat = Math.max(0, heat - COOL_PER_SECOND * seconds);

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#0d0b0a";
  ctx.fillRect(0, 0, width, height);

  // Glow on the ground.
  const glow = ctx.createRadialGradient(width / 2, height * 0.8, 0, width / 2, height * 0.8, 120 + heat * 260);
  glow.addColorStop(0, `rgba(255, 120, 40, ${0.08 + heat * 0.25})`);
  glow.addColorStop(1, "rgba(255, 120, 40, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  drawLogs(ctx);
  spawnFlames();

  ctx.globalCompositeOperation = "lighter";
  const fade = 0.012 + (1 - heat) * 0.02;
  flames = flames.filter((f) => (f.life -= fade) > 0);
  for (const f of flames) {
    f.x += f.vx + (width / 2 - f.x) * 0.01;
    f.y += f.vy;
    ctx.fillStyle = flameColor(f.life);
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.size * f.life, 0, Math.PI * 2);
    ctx.fill();
  }
  sparks = sparks.filter((s) => (s.life -= 0.012) > 0);
  for (const s of sparks) {
    s.x += s.vx;
    s.y += s.vy;
    s.vy += 0.05;
    ctx.fillStyle = `rgba(255, 210, 120, ${s.life})`;
    ctx.fillRect(s.x, s.y, 2, 2);
  }
}

// toko.canvas (/_sdk/ui.js) sizes the canvas for the pixel ratio and runs the loop.
toko.canvas(document.getElementById("fire"), { fps: 60, draw, resize: (size) => ({ width, height } = size) });

toko.on("agent.done", addLog);
toko.on("card.created", addLog);
toko.on("command", ({ id }) => {
  if (id === "add-log") addLog();
});
