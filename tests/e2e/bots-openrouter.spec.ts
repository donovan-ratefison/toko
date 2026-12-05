// Bots and OpenRouter (change bots-openrouter, design 8). Written, not executed here:
// e2e runs in the project CI.
import { createCard, expect, gotoApp, test } from "./fixtures";

// The help line under the API key label tells if a key is stored.
const NO_KEY = "Not set. The robots run on the mock provider.";
const KEY_STORED = "Stored. The robots call OpenRouter.";

test("the AI tab saves the key, the models and the global system prompt", async ({ page }) => {
  // Two page loads: in the dev server a load fetches about 1800 icon modules of lucide-react, up to 16 s on a cold cache.
  test.setTimeout(60_000);
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-ai").click();

  await expect(page.getByText(NO_KEY)).toBeVisible();
  await page.getByTestId("setting-ai-key").fill("sk-or-test");
  await page.getByTestId("setting-ai-key-save").click();
  await expect(page.getByText(KEY_STORED)).toBeVisible();
  await page.getByTestId("setting-ai-key-clear").click();
  await expect(page.getByText(NO_KEY)).toBeVisible();
  await expect(page.getByTestId("setting-ai-key-clear")).toBeDisabled();

  // The test button refuses to run without a key.
  await page.getByTestId("setting-ai-test").click();
  await expect(page.getByTestId("setting-ai-test-status")).toContainText("No API key stored");

  // The workflow: add models to the list first, then pick Default and Cheap from it.
  await page.getByTestId("setting-ai-model-add").click();
  await page.getByTestId("setting-ai-model-input").fill("anthropic/claude");
  await page.getByTestId("setting-ai-model-confirm").click();
  await page.getByTestId("setting-ai-model-add").click();
  await page.getByTestId("setting-ai-model-input").fill("openai/gpt-4.1-mini");
  await page.getByTestId("setting-ai-model-confirm").click();

  await page.getByTestId("setting-ai-default-model").click();
  await page.getByRole("option", { name: "anthropic/claude" }).click();
  await page.getByTestId("setting-ai-cheap-model").click();
  await page.getByRole("option", { name: "openai/gpt-4.1-mini" }).click();

  await page.getByTestId("setting-ai-system-prompt").click();
  await page.keyboard.type("Leave out filler words and marketing language.");
  await page.getByTestId("settings-back").click();

  // The settings survive a reload.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-ai").click();
  await expect(page.getByTestId("setting-ai-default-model")).toContainText("anthropic/claude");
  await expect(page.getByTestId("setting-ai-cheap-model")).toContainText("openai/gpt-4.1-mini");
  await expect(page.getByTestId("setting-ai-system-prompt")).toContainText("Leave out filler words");
});

test("morphs a card into a bot and keeps a copy", async ({ page }) => {
  await gotoApp(page);
  // The empty board hint sits in the canvas center: create the card on the pane.
  await createCard(page, "The prompt to morph.");
  await page.keyboard.press("Escape");

  await page.locator(".react-flow__node-card").first().click({ button: "right" });
  await page.getByTestId("menu-robots").click();
  await page.getByTestId("menu-morph").click();
  await expect(page.getByTestId("morph-dialog")).toBeVisible();
  await expect(page.getByTestId("morph-keep-copy")).toBeChecked();
  await page.getByTestId("morph-confirm").click();

  // The original card becomes the recipe, the copy keeps the prompt.
  await expect(page.locator(".react-flow__node-card")).toHaveCount(2);

  // The library preview for the bot shows the Bot tab with the same options.
  // The bot and its copy have the same text: the dock button gives the card id of the bot.
  const botButton = page.getByTestId("robot-dock").getByRole("button", { name: "Run The prompt to morph.", exact: true });
  const botCardId = ((await botButton.getAttribute("data-testid")) ?? "").replace("dock-robot-", "");
  await page.getByTestId("library-button").click();
  await page.locator(`[data-testid="library-row"][data-card-id="${botCardId}"]`).click();
  await page.getByTestId("tab-bot").click();
  await expect(page.getByTestId("bot-tab")).toBeVisible();
  await expect(page.getByTestId("bot-model")).toBeVisible();
  await expect(page.getByTestId("bot-remove")).toBeVisible();
});

test("the run dialog shows the system prompt checkboxes and the model input", async ({ page }) => {
  await gotoApp(page);
  await createCard(page, "A prompt for the robot.");
  await page.keyboard.press("Escape");

  await page.locator(".react-flow__node-card").first().click({ button: "right" });
  await page.getByTestId("menu-robots").click();
  await page.getByTestId("menu-morph").click();
  await page.getByTestId("morph-confirm").click();

  // Select the card and run the new bot.
  await page.locator(".react-flow__node-card").first().click();
  await page.keyboard.press("ControlOrMeta+k");
  // The dock also holds the built-in robots: name the new bot.
  await page.getByPlaceholder("Search cards or type a command...").fill("Run robot: A prompt for the robot");
  // Enter opens the first card row (the bot and its copy match the text): click the command.
  await page.getByTestId("palette-command").filter({ hasText: "Run robot: A prompt for the robot" }).click();

  await expect(page.getByTestId("robot-run-dialog")).toBeVisible();
  await expect(page.getByTestId("robot-run-global-prompt")).toBeVisible();
  await expect(page.getByTestId("robot-run-board-prompt")).toBeVisible();
  await expect(page.getByTestId("robot-run-model")).toBeVisible();
  await expect(page.getByTestId("robot-run-prompt")).toBeVisible();

  // The checkbox recomposes: a disabled checkbox means the prompt is empty.
  await page.getByTestId("robot-run-prompt").fill("Edited prompt for this run only.");
  await page.getByTestId("robot-run-dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("robot-run-dialog")).toHaveCount(0);
});

test("the AI integration tab manages the model list", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-ai").click();
  await expect(page.getByTestId("settings-tab-ai")).toHaveText("AI integration");
  await expect(page.getByTestId("setting-ai-models")).toContainText("No models are configured");
  await page.getByTestId("setting-ai-model-add").click();
  await page.getByTestId("setting-ai-model-input").fill("openai/gpt-4.1-mini");
  await page.getByTestId("setting-ai-model-confirm").click();
  await expect(page.getByTestId("setting-ai-model-remove-openai/gpt-4.1-mini")).toBeVisible();

  await page.reload();
  await page.getByTestId("settings-button").click();
  await page.getByTestId("settings-tab-ai").click();
  await expect(page.getByTestId("setting-ai-model-remove-openai/gpt-4.1-mini")).toBeVisible();
});

test("the board menu opens the board settings with the rich prompt editor and the background", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("board-actions").first().click();
  await page.getByTestId("board-settings").click();
  await expect(page.getByTestId("board-settings-dialog")).toBeVisible();
  await expect(page.getByTestId("editor-toolbar")).toBeVisible();
  await page.getByTestId("board-settings-prompt").click();
  await page.keyboard.type("Answer like a caveman.");
  await page.getByTestId("board-settings-background").click();
  await page.getByRole("option", { name: "Notebook" }).click();
  await page.getByTestId("board-settings-save").click();

  // The board background applies at once and is saved on the board.
  // The memory adapter of the browser build loses the boards on reload: reopen the dialog instead.
  await expect(page.locator("[data-background]")).toHaveAttribute("data-background", "notebook");
  await page.getByTestId("board-actions").first().click();
  await page.getByTestId("board-settings").click();
  await expect(page.getByTestId("board-settings-background")).toContainText("Notebook");
});

test("the settings page uses a section sidebar and the back button exits", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-tab-ai")).toHaveText("AI integration");
  await page.getByTestId("settings-tab-data").click();
  await expect(page.getByTestId("settings-tab-data")).toHaveAttribute("data-state", "active");
  await page.getByTestId("settings-go-back").click();
  await expect(page.getByTestId("settings-page")).toHaveCount(0);
  await expect(page.getByTestId("canvas")).toBeVisible();
});

test("the library replaces the sidebar with the filter sections and the back button exits", async ({ page }) => {
  await gotoApp(page);
  await page.getByTestId("library-button").click();
  await expect(page.getByTestId("library-view")).toBeVisible();
  await expect(page.getByTestId("library-sidebar")).toBeVisible();
  await expect(page.getByTestId("filter-board")).toBeVisible();
  // The Status section starts folded: open it, click an option and check the selected mark.
  await page.getByTestId("filter-status-toggle").click();
  const ready = page.getByTestId("filter-status").getByTestId("filter-option").filter({ hasText: "Ready" });
  await ready.click();
  await expect(ready.locator("svg")).toBeVisible();
  await page.getByTestId("library-back").click();
  await expect(page.getByTestId("library-view")).toHaveCount(0);
  await expect(page.getByTestId("canvas")).toBeVisible();
});
