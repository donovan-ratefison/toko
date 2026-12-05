// Prompt templates of the Herdr sends (change herdr-round-3, R10): a header and a footer around the card text.
import { dayKey } from "@/domain/dates";
import type { HerdrPane, PromptTemplate, TemplateChoice } from "@/domain/herdr";
import { imageLines } from "@/herdr/images";
import { paneName } from "@/herdr/view";

export const NO_TEMPLATES: TemplateChoice = { header: null, footer: null };

/** Key of an agent in HerdrSettings.templateChoices. */
export function templateChoiceKey(hostId: string, pane: HerdrPane): string {
  return `${hostId}|${paneName(pane)}`;
}

/** The values of {{agent}}, {{folder}} and {{date}} for a send to this pane. */
export function templateVars(pane: HerdrPane, now = new Date()): Record<string, string> {
  return { agent: paneName(pane), folder: pane.cwd, date: dayKey(now) };
}

/** Replaces each {{name}} that vars knows. Unknown variables stay as typed. */
function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? vars[name] : match));
}

/** The sent text: header, blank line, card text, blank line, image lines, blank line, footer. Empty parts are left
 * out. The variables are replaced in the header and the footer only: the card text goes as typed. */
export function composePrompt({
  header,
  text,
  images = [],
  footer,
  vars,
}: {
  header?: string | null;
  text: string;
  /** The paths of the attached images (R9). */
  images?: string[];
  footer?: string | null;
  vars: Record<string, string>;
}): string {
  const part = (template: string | null | undefined) => fill(template ?? "", vars).trim();
  const attached = images.length === 0 ? "" : imageLines(images);
  return [part(header), text.trim(), attached, part(footer)].filter((item) => item !== "").join("\n\n");
}

/** The choice with a template that does not exist (deleted, archived, tag removed) as None. */
export function liveChoice(choice: TemplateChoice | undefined, templates: PromptTemplate[]): TemplateChoice {
  const live = (kind: PromptTemplate["kind"], id: string | null | undefined) =>
    templates.some((template) => template.kind === kind && template.id === id) ? (id as string) : null;
  return { header: live("header", choice?.header), footer: live("footer", choice?.footer) };
}

/** The choice of the template names of a send (header first, as applyTemplates gives them). One name is a header,
 * else a footer. A name without a live template is None. */
export function namedChoice(names: string[], templates: PromptTemplate[]): TemplateChoice {
  const id = (kind: PromptTemplate["kind"], name: string | undefined) =>
    templates.find((template) => template.kind === kind && template.name === name)?.id ?? null;
  const [first, second] = names;
  const header = id("header", first);
  return { header, footer: second !== undefined ? id("footer", second) : header === null ? id("footer", first) : null };
}

/** The composed text and the names of the templates used (header first). images: the image paths after the body. */
export function applyTemplates(
  templates: PromptTemplate[],
  choice: TemplateChoice,
  body: string,
  vars: Record<string, string>,
  images: string[] = [],
): { text: string; names: string[] } {
  const header = templates.find((template) => template.kind === "header" && template.id === choice.header);
  const footer = templates.find((template) => template.kind === "footer" && template.id === choice.footer);
  return {
    text: composePrompt({ header: header?.text, text: body, images, footer: footer?.text, vars }),
    names: [header, footer].flatMap((template) => (template === undefined ? [] : [template.name])),
  };
}

/** "Sent to impl-ui.", or with the templates: "Sent to impl-ui with Plan only and Report." */
export function sentMessage(paneLabel: string, names: string[]): string {
  return names.length === 0 ? `Sent to ${paneLabel}.` : `Sent to ${paneLabel} with ${names.join(" and ")}.`;
}
