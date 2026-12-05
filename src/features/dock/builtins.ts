// The four built-in robots (change robot-dock, design 5), seeded once at first start.
// The face strings are product data: one glyph shown on the dock button of each robot.
import type { LibraryScope, RobotInputPolicy } from "@/domain/types";
import { DEFAULT_LIBRARY_SCOPE } from "@/domain/types";

export interface BuiltinRobot {
  title: string;
  face: string;
  description: string;
  inputPolicy: RobotInputPolicy;
  model: "default" | "cheap";
  /** Id of the mock transform. "cleaner" is the deterministic no-AI robot. */
  mockTransform: string | null;
  /** Body of the recipe card. Empty for The Cleaner: no model call, no recipe. */
  bodyMd: string;
  /** Scope of a library robot (change library-robots). Absent: the default scope. */
  library?: LibraryScope;
}

export const DEFAULT_ROBOT_FACE = "🤖";

/** Title of the built-in night report robot (change shift-planner, task 3.1): the Shift page opens its
 * run dialog with {{period}} and {{stats}} injected. */
export const REPORT_ROBOT_TITLE = "Rapport de nuit";

/** Starter body of a new robot (change robot-dock). The Bot tab replaces it with the plan
 * template when the output switches to "plan" (change bot-plan). */
export const NEW_ROBOT_BODY = "Rewrite the prompt below. Keep the intent, remove the noise.\n\n{{input}}";

/** Starter body for a plan bot: the intent driven template (change bot-plan). */
export const PLAN_BOT_TEMPLATE = [
  "Apply this instruction to the board:",
  "",
  "{{input}}",
  "",
  "Rules:",
  "- Use only the card ids of the digest.",
  "- Group the cards into frames named after their common topic, in the language of the titles.",
  '- When a card fits nowhere, put it in a frame called "To sort".',
  "- Archive nothing unless the instruction says so.",
].join("\n");

/** The faces the user can pick in the Bot tab (product data). */
export const FACE_CHOICES: string[] = ["🤖", "🧹", "✂️", "🤓", "🌶️", "🧠", "🎯", "🪄", "🛠️", "🧪", "📦", "🧭"];

export const BUILT_IN_ROBOTS: BuiltinRobot[] = [
  {
    title: "The Cleaner",
    face: "🧹",
    description: "Archives duplicate and empty cards",
    inputPolicy: "board",
    model: "default",
    mockTransform: "cleaner",
    bodyMd: "",
  },
  {
    title: "The Simplifier",
    face: "✂️",
    description: "Removes ambiguity, repetition and filler",
    inputPolicy: "selection",
    model: "default",
    mockTransform: "simplify",
    bodyMd:
      "Rewrite the prompt below. Remove ambiguity, repetition and filler. Keep the original intent, the tone and the output format. Answer with the rewritten prompt only.\n\n{{input}}",
  },
  {
    title: "Ackshually-guy",
    face: "🤓",
    description: "Pedantic review of the prompt",
    inputPolicy: "selection",
    model: "cheap",
    mockTransform: "ackshully",
    bodyMd:
      "Review the prompt below like a pedantic reviewer. List what is ambiguous, missing or contradictory, with one fix per point. Be short.\n\n{{input}}",
  },
  {
    title: "Roast me",
    face: "🌶️",
    description: "A witty, useful roast of the prompt",
    inputPolicy: "selection",
    model: "cheap",
    mockTransform: "roast",
    bodyMd:
      "Roast the prompt below. Be witty but useful: name what makes it weak and how to fix it. Answer with the roast only.\n\n{{input}}",
  },
];

const CITE = "Cite cards as [#id|label], with a label of 2 to 5 words about the content of the card.";

/** The four built-in library robots (change library-robots, design 8), seeded once to the shelf only. */
export const LIBRARY_ROBOTS: BuiltinRobot[] = [
  {
    title: "Weekly review",
    face: "lucide:calendar-check",
    description: "Review of the last 7 days of the library",
    inputPolicy: "library",
    model: "default",
    mockTransform: null,
    library: { sinceDays: 7, includeArchived: false },
    bodyMd: [
      "Review my prompt library for the last 7 days. Write for a busy reader: short sentences, plain words, no filler.",
      "",
      "Use exactly this structure:",
      "",
      "## This week",
      "One sentence that sums up the week.",
      "",
      "Written N · Sent N · In draft N · Ready N",
      "",
      "## What you worked on",
      '3 or 4 themes at most. One line per theme: **Theme name** (N cards): what it was about, in one short sentence. Then "See:" and 2 or 3 card citations.',
      "",
      "## Next",
      "5 items at most, most useful first. Numbered. Each item: **Finish**, **Decide** or **Send**, one card citation, then one short reason.",
      "",
      "## Clean up",
      "6 items at most. Each item: **Merge**, **Archive** or **Tag**, the card citations, then one short reason. Group the cards that go together on one line.",
      "",
      "## One suggestion",
      "One concrete change to my way of working, based on what you saw.",
      "",
      "Rules:",
      "- Never list more than 3 citations on one line.",
      '- Do not repeat a card in two sections, except in "What you worked on".',
      "- Leave out a section when it has nothing useful.",
      "",
      "{{library}}",
      "",
      CITE,
    ].join("\n"),
  },
  {
    title: "Pattern scan",
    face: "lucide:shapes",
    description: "Finds recurring intents and what to make of them",
    inputPolicy: "library",
    model: "default",
    mockTransform: null,
    library: { sinceDays: null, includeArchived: true },
    bodyMd: [
      "Find the intents that come back across the prompts and their links.",
      "",
      "For each intent, give one verdict:",
      "- Make a robot: give the recipe.",
      "- Make a template with {{variables}}: give the template.",
      "- Make a static tool without AI: say what it does.",
      "- Leave as is.",
      "",
      "Order the intents by how often they come back.",
      "",
      "{{library}}",
      "",
      CITE,
    ].join("\n"),
  },
  {
    title: "Organization review",
    face: "lucide:folder-tree",
    description: "Judges tags, frames, boards and links",
    inputPolicy: "library",
    model: "default",
    mockTransform: null,
    library: { sinceDays: null, includeArchived: false },
    bodyMd: [
      "Judge how my library is organized: tags, frames, boards and links. Use the numbers of the Stats section.",
      "",
      "Then list concrete changes: tags to add or merge, frames to create, cards to link or archive.",
      "",
      "{{library}}",
      "",
      CITE,
    ].join("\n"),
  },
  {
    title: "Ask the library",
    face: "lucide:message-circle-question",
    description: "Answers a question from the library only",
    inputPolicy: "library",
    model: "default",
    mockTransform: null,
    library: { sinceDays: null, includeArchived: false },
    bodyMd: [
      "Answer the question below. Use only the library that follows it. When the library does not hold the answer, say so.",
      "",
      "Question: {{input}}",
      "",
      "{{library}}",
      "",
      CITE,
    ].join("\n"),
  },
  {
    // The night report of the Shift planner (change shift-planner, task 3.1): the Shift page runs it
    // with the visible period and its stats injected. No library export: Toko replaces {{period}} and
    // {{stats}} before the run.
    title: REPORT_ROBOT_TITLE,
    face: "lucide:moon-star",
    description: "Rapport des envois de la période choisie",
    inputPolicy: "library",
    model: "default",
    mockTransform: null,
    library: DEFAULT_LIBRARY_SCOPE,
    bodyMd: [
      "Rédige le rapport de nuit des envois de Toko pour la période donnée. Écris pour un lecteur pressé, en français, sans remplissage.",
      "",
      "Période : {{period}}",
      "",
      "Statistiques brutes :",
      "",
      "{{stats}}",
      "",
      "Structure attendue :",
      "",
      "## En bref",
      "Deux ou trois phrases : ce qui a tourné, ce qui a bloqué.",
      "",
      "## Par projet",
      "Une ligne par projet : succès, échecs, en cours, durée totale. Nomme les projets sans envoi sur la période seulement si tous en ont.",
      "",
      "## À surveiller",
      "Les échecs et envois en cours, un par ligne, avec une hypothèse courte de cause quand les statistiques le permettent.",
      "",
      "N'invente aucune donnée qui ne figure pas dans les statistiques.",
    ].join("\n"),
  },
];
