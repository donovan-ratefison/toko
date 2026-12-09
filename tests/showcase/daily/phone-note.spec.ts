// Daily use video S5.3 "An idea in the street": the phone page of Toko (mobile.html, src/mobile/). Out of the office,
// with no network, a person writes an idea on the phone. The card waits on the phone, then goes to the Inbox of Toko
// when the phone reaches Toko again. The person talks to a colleague next to them. One test for each language: the
// cards and the subtitles are in that language, the app stays in English.
// The video keeps 1440 x 900: the page of the phone shows in a phone frame at the center, on the Bamboo background.
// The desktop answers the phone through the relay of src-tauri/src/mobile.rs (POST /api/<action>, a device token).
// page.route gives the answers of src/app/actions/mobile.ts for the actions of the Capture tab: capture, agents and
// mods. No network: the requests fail, as on a phone that cannot reach Toko.
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures";
import { click, moveTo, point, type } from "../human";
import { film, prepare } from "./film";

interface Script {
  /** Cards of the last days, already on the desktop. */
  older: string[];
  note: string;
  lines: string[];
}

const SCRIPTS: Record<"en" | "fr", Script> = {
  en: {
    older: ["Buy extension cords for the booth", "Ask Tiana about the badges"],
    note: "Trade show idea\nA wall of client photos on the booth.",
    lines: [
      "Hang on, I have an idea for the trade show.",
      "No network here. Never mind, I write it anyway.",
      "Look: it stays on the phone for now.",
      "Ah, I have signal again.",
      "There, it went to the Toko Inbox, at the office.",
      "Tomorrow it waits for me on my desk. Not in my head.",
    ],
  },
  fr: {
    older: ["Acheter des rallonges pour le stand", "Demander les badges à Tiana"],
    note: "Idée pour le salon\nUn mur de photos des clients sur le stand.",
    lines: [
      "Attends, j'ai une idée pour le salon.",
      "Pas de réseau ici. Tant pis, j'écris quand même.",
      "Regarde : elle reste sur le téléphone, pour l'instant.",
      "Ah, ça capte de nouveau.",
      "Voilà, elle est partie dans l'Inbox de Toko, au bureau.",
      "Demain, elle m'attend sur mon bureau. Pas dans ma tête.",
    ],
  },
};

/** The page of the phone in a phone frame of 390 x 800 at the center. The page fills the frame, not the window. */
const PHONE_CSS = [
  "html, body { background: #fbf7ee !important; }",
  "#root { width: 390px; height: 800px; margin: 40px auto 0; border: 10px solid #3a3d37; border-radius: 44px; overflow: hidden;",
  "  box-shadow: 0 24px 60px rgba(58, 61, 55, 0.25); }",
  "#root > div { height: 100% !important; }",
].join("\n");

/** A paired phone with two older cards on the desktop (src/mobile/storage.ts). */
async function pairPhone(page: Page, older: string[]): Promise<void> {
  await page.addInitScript((bodies) => {
    if (location.pathname !== "/mobile.html") return;
    localStorage.setItem("toko-mobile-token", "video-device-token");
    localStorage.setItem("toko-mobile-device", JSON.stringify({ id: "video-device", name: "Phone" }));
    const day = 24 * 60 * 60 * 1000;
    const cards = bodies.map((body, i) => ({ id: `older-${i}`, body, createdAt: new Date(Date.now() - (i + 1) * day).toISOString(), state: "sent" }));
    localStorage.setItem("toko-mobile-cards", JSON.stringify(cards));
  }, older);
}

/**
 * The answers of the desktop for the Capture tab. reachable() false: the request fails, as with no network.
 * capture: each card is created in the Inbox. agents: no agent. mods: no mod.
 */
async function answerDesktop(page: Page, reachable: () => boolean): Promise<void> {
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    if (!reachable()) return route.abort("internetdisconnected");
    const action = new URL(route.request().url()).pathname.slice("/api/".length);
    if (action === "capture") {
      const { cards } = route.request().postDataJSON() as { cards: { id: string }[] };
      return route.fulfill({ json: { results: cards.map(({ id }) => ({ id, status: "created", queued: false })) } });
    }
    if (action === "agents") return route.fulfill({ json: { agents: [] } });
    if (action === "mods") return route.fulfill({ json: { mods: [] } });
    return route.fulfill({ status: 404, json: { error: "Unknown action." } });
  });
}

test.beforeEach(async ({ page }) => {
  await prepare(page);
});

for (const lang of ["en", "fr"] as const) {
  test(`phone-note-${lang}`, async ({ page }, info) => {
    const script = SCRIPTS[lang];
    const marks = film(info, `phone-note-${lang}`);
    await marks.splash(page);

    let online = true;
    await pairPhone(page, script.older);
    await answerDesktop(page, () => online);
    // The start sync ends with the agent list.
    const synced = page.waitForResponse((response) => response.url().endsWith("/api/agents"));
    await page.goto("/mobile.html");
    await page.addStyleTag({ content: PHONE_CSS });
    await expect(page.getByRole("heading", { name: "Capture", exact: true })).toBeVisible();
    await synced;
    const cards = page.getByTestId("mobile-card");
    await expect(cards).toHaveCount(script.older.length);
    await expect(page.getByRole("status")).toHaveCount(0);
    const textarea = page.getByPlaceholder("Write a card");
    await textarea.blur();
    await page.mouse.move(1100, 650);
    await page.waitForTimeout(600);
    // No network from now on. The banner shows at the next request, the save of the card.
    online = false;
    await page.context().setOffline(true);

    marks.start();
    const [idea, noNetwork, waits, signal, sent, tomorrow] = script.lines;
    await marks.say(page, idea);
    await moveTo(page, 720, 300);
    await page.waitForTimeout(700);
    await click(textarea);
    await marks.say(page, noNetwork);
    await type(page, script.note, 70);
    await page.waitForTimeout(600);
    await click(page.getByRole("button", { name: "Save", exact: true }));

    const card = cards.filter({ hasText: script.note.split("\n")[0] });
    await expect(card).toContainText("Saved on phone");
    await expect(page.getByRole("status")).toContainText("Offline: cards wait on the phone.");
    await marks.say(page, waits);
    await point(card.getByText("Saved on phone"));
    await page.waitForTimeout(1200);
    await point(page.getByRole("status"));
    await page.waitForTimeout(1000);

    // The phone reaches Toko again: the online event starts a sync, and the card goes to the desktop.
    await marks.say(page, signal);
    online = true;
    await page.context().setOffline(false);
    await expect(card).toContainText("On desktop");
    await expect(page.getByRole("status")).toHaveCount(0);
    await marks.say(page, sent);
    await point(card.getByText("On desktop"));
    await page.waitForTimeout(1200);
    await marks.say(page, tomorrow);
    await moveTo(page, 720, 380);
    await marks.end(page, 1000);
  });
}
