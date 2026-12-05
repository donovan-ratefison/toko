// Confetti: an overlay. On each agent.done, a short burst from the two bottom corners.
// The page is transparent: Toko shows through, and the clicks go to Toko.

const COLORS = ["#f87171", "#fb923c", "#facc15", "#4ade80", "#2dd4bf", "#60a5fa", "#a78bfa"];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let pieces = [];
let width = 0;
let height = 0;

function burst() {
  if (reduceMotion.matches) return;
  for (const side of [0, 1]) {
    for (let i = 0; i < 70; i++) {
      const angle = (side === 0 ? -Math.PI / 3 : (-2 * Math.PI) / 3) + (Math.random() - 0.5) * 0.6;
      const speed = 9 + Math.random() * 9;
      pieces.push({
        x: side === 0 ? 0 : width,
        y: height,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        spin: Math.random() * 6,
        turn: (Math.random() - 0.5) * 0.4,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        life: 1,
      });
    }
  }
  loop.start();
}

// The motion is per frame: 60 frames per second, as requestAnimationFrame on most screens.
function draw(ctx) {
  ctx.clearRect(0, 0, width, height);
  pieces = pieces.filter((p) => (p.life -= 0.008) > 0 && p.y < height + 20);
  for (const p of pieces) {
    p.vy += 0.25;
    p.vx *= 0.99;
    p.x += p.vx;
    p.y += p.vy;
    p.spin += p.turn;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.spin);
    ctx.fillStyle = p.color;
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
  }
  // Stop the loop when the burst is over: an idle overlay costs nothing.
  if (pieces.length === 0) loop.stop();
}

// toko.canvas (/_sdk/ui.js) sizes the canvas for the pixel ratio and runs the loop.
const loop = toko.canvas(document.getElementById("confetti"), { fps: 60, draw, resize: (size) => ({ width, height } = size) });
toko.on("agent.done", burst);
