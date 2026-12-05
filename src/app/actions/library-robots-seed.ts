// Seeds the built-in library robots once, to the shelf only (change library-robots, design 8).
import type { StoreContext } from "@/app/context";
import { ensureTag } from "@/app/actions/tags";
import { markdownAsTyped } from "@/domain/text";
import { BOT_ANSWER_TAG, DEFAULT_LIBRARY_SCOPE } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";
import { LIBRARY_ROBOTS } from "@/features/dock/builtins";

/** Creates the recipe cards and robot rows of the library robots once. No dock item. */
export async function seedLibraryRobots(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  if (ctx.platform.loadLibraryRobotsSeeded()) return;
  for (const builtin of LIBRARY_ROBOTS) {
    const card = await repos.cards.create({ bodyDoc: markdownToDoc(builtin.bodyMd), bodyMd: builtin.bodyMd, title: builtin.title });
    await repos.robots.upsert({
      cardId: card.id,
      face: builtin.face,
      description: builtin.description,
      group: null,
      inputPolicy: builtin.inputPolicy,
      model: builtin.model,
      mockTransform: builtin.mockTransform,
      output: "text",
      autoApply: false,
      library: builtin.library ?? DEFAULT_LIBRARY_SCOPE,
      createdAt: card.createdAt,
    });
  }
  ctx.platform.saveLibraryRobotsSeeded();
}

// Recipe bodies of the earlier releases, without the last line. The seed ran once, so the stored
// recipes keep the body of the release that seeded them. upgradeLibraryRecipes() replaces only a
// body that is still one of these texts: a recipe that the owner edited never changes.
const LEGACY_HEADS: Record<string, string> = {
  "Weekly review": [
    "Review my prompt library for the last 7 days.",
    "",
    "1. What I wrote, what I sent, and what stayed in draft.",
    "2. The 3 intents that come back most often.",
    "3. A short list of cards to finish, merge or archive, with one reason each.",
  ].join("\n"),
  "Pattern scan": [
    "Find the intents that come back across the prompts and their links.",
    "",
    "For each intent, give one verdict:",
    "- Make a robot: give the recipe.",
    "- Make a template with {{variables}}: give the template.",
    "- Make a static tool without AI: say what it does.",
    "- Leave as is.",
    "",
    "Order the intents by how often they come back.",
  ].join("\n"),
  "Organization review": [
    "Judge how my library is organized: tags, frames, boards and links. Use the numbers of the Stats section.",
    "",
    "Then list concrete changes: tags to add or merge, frames to create, cards to link or archive.",
  ].join("\n"),
  "Ask the library": [
    "Answer the question below. Use only the library that follows it. When the library does not hold the answer, say so.",
    "",
    "Question: {{input}}",
  ].join("\n"),
};

/** The last line of the first release, then of the second release. */
const LEGACY_CITES = ["Cite the card ids in the form [#id].", "Cite cards only as [#id]."];

export const LEGACY_LIBRARY_BODIES: Record<string, string[]> = Object.fromEntries(
  Object.entries(LEGACY_HEADS).map(([title, head]) => [title, LEGACY_CITES.map((cite) => `${head}\n\n{{library}}\n\n${cite}`)]),
);

/** Replaces the unedited recipe of a library robot with the current built-in recipe. */
export async function upgradeLibraryRecipes(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  for (const robot of await repos.robots.all()) {
    if (robot.inputPolicy !== "library") continue;
    const card = await repos.cards.get(robot.cardId);
    const builtin = LIBRARY_ROBOTS.find((item) => item.title === card?.title);
    if (card === null || builtin === undefined) continue;
    const body = markdownAsTyped(card.bodyMd).trim();
    // A newer robot (the Shift night report) has no legacy body: an edited or unknown recipe stays.
    const legacy = LEGACY_LIBRARY_BODIES[builtin.title];
    if (legacy === undefined || !legacy.some((item) => item.trim() === body)) continue;
    await repos.cards.updateBody(card.id, markdownToDoc(builtin.bodyMd), builtin.bodyMd);
  }
}

/**
 * Tags the answers of library robots made before the tag bot-answer existed, once. An answer has a
 * derived_by_recipe link from itself to the robot recipe card (beginRobotAnswer).
 */
export async function tagOldLibraryAnswers(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  if (ctx.platform.loadOldAnswersTagged()) return;
  const robotIds = (await repos.robots.all()).filter((robot) => robot.inputPolicy === "library").map((robot) => robot.cardId);
  const links = Object.values(await repos.cards.listLinksForCards(robotIds)).flat();
  const answerIds = new Set(
    links
      .filter((link) => link.relation === "derived_by_recipe" && robotIds.includes(link.toCardId))
      .map((link) => link.fromCardId),
  );
  if (answerIds.size > 0) {
    const tag = await ensureTag(repos, BOT_ANSWER_TAG.name, BOT_ANSWER_TAG.color);
    for (const cardId of answerIds) await repos.tags.addToCard(cardId, tag.id);
  }
  ctx.platform.saveOldAnswersTagged();
}
