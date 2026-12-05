// Chart: a card mod. Toko shows it in each card with the tag "chart".
// It reads the card body and draws one horizontal bar for each line "label: number".
// Example card body:
//   Monday: 4
//   Tuesday: 7.5
//   - Wednesday: 2

const canvas = document.getElementById("chart");
const ctx = canvas.getContext("2d");
const message = document.getElementById("message");
const LINE = /^\s*(?:[-*]\s+)?(.+?)\s*:\s*(-?\d+(?:\.\d+)?)\s*$/;

let rows = [];
let errorText = "";

function parse(body) {
  return body
    .split("\n")
    .map((line) => LINE.exec(line))
    .filter(Boolean)
    .map(([, label, value]) => ({ label, value: Number(value) }));
}

function color(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(`--toko-${name}`).trim() || fallback;
}

function draw() {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  message.hidden = rows.length > 0;
  if (rows.length === 0) {
    message.textContent = errorText || "Write lines like \"Monday: 4\" in this card.";
    return;
  }

  const font = getComputedStyle(document.body).font;
  ctx.font = font;
  ctx.textBaseline = "middle";
  const labelWidth = Math.min(width * 0.4, Math.max(...rows.map((r) => ctx.measureText(r.label).width)) + 8);
  const valueWidth = Math.max(...rows.map((r) => ctx.measureText(String(r.value)).width)) + 6;
  const barSpace = Math.max(1, width - labelWidth - valueWidth - 4);
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9);
  const rowHeight = Math.min(28, height / rows.length);
  const foreground = color("foreground", "#333");
  const muted = color("muted-foreground", "#888");

  rows.forEach((row, i) => {
    const y = i * rowHeight + rowHeight / 2;
    const length = (Math.abs(row.value) / max) * barSpace;
    ctx.fillStyle = muted;
    ctx.textAlign = "right";
    ctx.fillText(row.label, labelWidth - 6, y, labelWidth - 6);
    ctx.fillStyle = row.value < 0 ? color("destructive", "#d33") : color("primary", "#555");
    ctx.beginPath();
    ctx.roundRect(labelWidth, y - rowHeight * 0.32, Math.max(1, length), rowHeight * 0.64, 3);
    ctx.fill();
    ctx.fillStyle = foreground;
    ctx.textAlign = "left";
    ctx.fillText(String(row.value), labelWidth + length + 4, y);
  });
}

async function load(cardId) {
  try {
    const card = await toko.query("card", { id: cardId });
    rows = parse(card.body);
    errorText = "";
  } catch (error) {
    rows = [];
    errorText = error.message;
  }
  draw();
}

toko.ready.then(({ cardId }) => {
  if (!cardId) {
    errorText = "This mod shows in a card with the tag chart.";
    draw();
    return;
  }
  load(cardId);
  toko.on("card.updated", ({ id }) => {
    if (id === cardId) load(cardId);
  });
});
// The SDK sets the --toko-* variables before it calls this function.
toko.on("theme", draw);
window.addEventListener("resize", draw);
