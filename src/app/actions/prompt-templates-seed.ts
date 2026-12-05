// Seeds the default prompt templates once (change herdr-round-3, R10): a board "Prompt templates" with the
// headers in the left column and the footers in the right column. A deleted template does not come back.
import type { StoreContext } from "@/app/context";
import { ensureTag } from "@/app/actions/tags";
import { CARD_HEIGHT, GAP, gridPositions } from "@/domain/layout";
import { PROMPT_FOOTER_TAG, PROMPT_HEADER_TAG } from "@/domain/types";
import { markdownToDoc } from "@/features/editor/markdown";

export const PROMPT_TEMPLATES_BOARD = "Prompt templates";

type Default = [name: string, text: string];

export const DEFAULT_HEADERS: Default[] = [
  ["Plan only", "Make a plan in numbered steps. Do not write code until I approve the plan."],
  ["Bug hunt", "There is a bug. Find the root cause first, with evidence (file:line). Then propose the smallest fix."],
  ["Review", "Review the change below as a senior reviewer. List the defects by severity, with file:line. Do not fix them."],
  ["Context first", "Work in {{folder}}. Read the relevant files before you answer."],
  ["Teach me", "Explain your reasoning step by step, as if I am new to this code."],
  ["Compare options", "Give 2 or 3 options with their pros and cons, then your recommendation. Do not implement yet."],
];

export const DEFAULT_FOOTERS: Default[] = [
  ["Run the tests", "Run the tests that cover your change and show the result."],
  ["Report", "End with a short report: files changed, commands run with their result, open points."],
  ["Ask, don't guess", "If something is unclear, ask me before you guess."],
  ["Short answer", "Answer in 5 lines or less. No preamble."],
  ["Commit, no push", "When it works and the tests pass, commit with a conventional message. Do not push."],
  ["Next step", "End with the one next step you recommend."],
];

/** Rows a bit taller than a card: a template card shows its title and two or three lines. */
const ROW_HEIGHT = CARD_HEIGHT + 2 * GAP;

export async function seedPromptTemplates(ctx: StoreContext): Promise<void> {
  const repos = ctx.get().repos;
  if (repos === null) return;
  if (ctx.platform.loadPromptTemplatesSeeded()) return;
  const board = await repos.boards.create(PROMPT_TEMPLATES_BOARD);
  const header = await ensureTag(repos, PROMPT_HEADER_TAG.name, PROMPT_HEADER_TAG.color);
  const footer = await ensureTag(repos, PROMPT_FOOTER_TAG.name, PROMPT_FOOTER_TAG.color);
  // Two columns, row by row: header 1, footer 1, header 2, footer 2...
  const items = DEFAULT_HEADERS.flatMap((item, index) => [
    { item, tagId: header.id },
    { item: DEFAULT_FOOTERS[index], tagId: footer.id },
  ]);
  const positions = gridPositions(items.length, { x: 0, y: 0 }, 2, items.map(() => ROW_HEIGHT));
  for (const [index, { item, tagId }] of items.entries()) {
    const [name, text] = item;
    const card = await repos.cards.create({ bodyDoc: markdownToDoc(text), bodyMd: text, title: name });
    await repos.tags.addToCard(card.id, tagId);
    await repos.boards.place({ boardId: board.id, cardId: card.id, ...positions[index] });
  }
  ctx.platform.savePromptTemplatesSeeded();
}
