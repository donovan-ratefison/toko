import type { Repositories } from "../data/index";
import type { JsonDoc } from "../domain/types";

const STRESS_BODY = "Stress test card for the canvas. It checks rendering and pan speed.";
const GRID_COLUMNS = 25;

function stressDoc(heading: string, paragraph: string): JsonDoc {
  return {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: heading }] },
      { type: "paragraph", content: [{ type: "text", text: paragraph }] },
    ],
  };
}

export async function seedStress(repos: Repositories, boardId: string): Promise<void> {
  // Tests run without a window: no stress seed there.
  if (typeof window === "undefined") return;
  const raw = new URLSearchParams(window.location.search).get("stress");
  if (raw === null || !/^\d+$/.test(raw)) {
    return;
  }
  const count = Number(raw);
  if (count <= 0) {
    return;
  }
  const existing = await repos.boards.listPlacements(boardId);
  if (existing.length > 0) {
    return;
  }
  for (let i = 0; i < count; i++) {
    const title = "Card " + String(i + 1);
    const bodyMd = title + "\n\n" + STRESS_BODY;
    const card = await repos.cards.create({ bodyDoc: stressDoc(title, STRESS_BODY), bodyMd });
    const column = i % GRID_COLUMNS;
    const row = Math.floor(i / GRID_COLUMNS);
    await repos.boards.place({ boardId, cardId: card.id, x: column * 280, y: row * 200 });
  }
}
