// The mock provider (change robot-dock, design 2.2): deterministic answers, no network.
// The transforms turn the composed user prompt into a plausible result, from real stats of the text.
import { estimateCostUsd, estimateTokens } from "./compose";
import type { AIProvider, AIRequest, AIResult } from "./types";

export type MockTransform = (user: string, system: string) => string;

/** Word chunks of the text, spaces kept. */
function chunksOf(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[a-zàâäéèêëîïôöùûüç']+/g) ?? [];
}

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/** Stable small hash, so the canned lines follow the input and the tests stay deterministic. */
function hashOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return hash;
}

function wordCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of wordsOf(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** Words used more than limit times, longest first, at most 3. */
function repeatedWords(text: string, limit: number): { word: string; count: number }[] {
  return [...wordCounts(text).entries()]
    .filter(([word, count]) => word.length > 3 && count > limit)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 3)
    .map(([word, count]) => ({ word, count }));
}

const VAGUE_WORDS = /\b(stuff|things?|etc|good|nice|better|fine|something|somehow)\b/gi;

function vagueCount(text: string): number {
  return text.match(VAGUE_WORDS)?.length ?? 0;
}

// --- The Simplifier: fewer words, same meaning. ---

const FILLER_WORDS = /\b(just|really|very|actually|maybe|basically|please|simply|quite)\s*/gi;

export const mockSimplify: MockTransform = (user) => {
  const seen = new Set<string>();
  const cleaned = sentencesOf(user)
    .map((sentence) =>
      sentence
        .replace(FILLER_WORDS, "")
        .replace(/\s{2,}/g, " ")
        .trim(),
    )
    .filter((sentence) => {
      if (sentence === "") return false;
      const key = sentence.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return cleaned.join(" ").replace(/\n{3,}/g, "\n\n").trim();
};

// --- Ackshually-guy: pedantic precision remarks. ---

const ACKSHUALLY_REMARKS = [
  "Actually, a model cannot read your mind: say who does what, and what done means.",
  "Actually, one term per notion. The same idea under two names reads as two ideas.",
  "Actually, put the constraint first. It is the part you care about, so lead with it.",
];

export const mockAckshually: MockTransform = (user) => {
  const words = wordsOf(user).length;
  const sentences = sentencesOf(user);
  const repeated = repeatedWords(user, 3);
  const vagueStarts = sentences.filter((sentence) => /^(maybe|perhaps|somehow|try to|if possible)\b/i.test(sentence));
  const lines = [
    "Ackshually, some precision is in order.",
    "",
    `- This prompt holds ${words} words in ${sentences.length} sentences.`,
  ];
  for (const { word, count } of repeated) {
    lines.push(`- The word "${word}" shows up ${count} times. One term per notion, please.`);
  }
  if (vagueStarts.length > 0) {
    lines.push(`- ${vagueStarts.length} sentence(s) start with a hedge (maybe, perhaps). A model obeys hedges badly.`);
  }
  if (repeated.length === 0 && vagueStarts.length === 0) {
    lines.push("- Actually, nothing to flag. This is suspiciously clean.");
  }
  lines.push("", ACKSHUALLY_REMARKS[hashOf(user) % ACKSHUALLY_REMARKS.length] ?? ACKSHUALLY_REMARKS[0]);
  return lines.join("\n");
};

// --- Roast me about my prompting. ---

const ROAST_PUNCHLINES = [
  "Your prompt is a wish, not an order. Models grant wishes badly.",
  "Somewhere in there is a sharp prompt. It is waiting for you to delete the rest.",
  "If clarity cost tokens, this prompt would be bankrupt.",
];

export const mockRoast: MockTransform = (user) => {
  const sentences = sentencesOf(user);
  const longest = sentences.reduce<string>((best, sentence) => (sentence.length > best.length ? sentence : best), "");
  const vague = vagueCount(user);
  const repeated = repeatedWords(user, 2);
  const trimmed = longest.length > 60 ? `${longest.slice(0, 60)}...` : longest;
  const lines = [
    "Roast served.",
    "",
    `- ${sentences.length} sentence(s), and the longest one carries everything: "${trimmed}"`,
  ];
  if (vague > 0) lines.push(`- ${vague} vague word(s) (stuff, things, nice...). Your model now improvises.`);
  if (repeated.length > 0) lines.push(`- "${repeated[0]?.word}" appears ${repeated[0]?.count} times. We get it.`);
  lines.push("", ROAST_PUNCHLINES[hashOf(user) % ROAST_PUNCHLINES.length] ?? ROAST_PUNCHLINES[0]);
  return lines.join("\n");
};

// --- Generic answer for the robots without a transform. ---

/** A library export starts with "# Stats" and has one "### [#id]" heading per card (change library-robots). */
function libraryLine(user: string): string[] {
  const start = user.search(/^# Stats$/m);
  if (start < 0) return [];
  const exported = user.slice(start);
  const cards = exported.match(/^#{3,4} \[#/gm)?.length ?? 0;
  const lines = [`Library export: ${cards} cards, about ${estimateTokens(exported).toLocaleString("en-US")} tokens.`];
  // Cite the first card of the export, so that the answer has one real citation.
  // The label is the heading text of that card, so the link shows the card title.
  const first = /^#{3,4} \[(#[0-9a-f]+)\] (.*)$/m.exec(exported);
  if (first !== null) lines.push(`First card: [${first[1]}|${first[2]}].`);
  return lines;
}

export const mockGeneric: MockTransform = (user, system) => {
  const words = wordsOf(user).length;
  const firstLine = user.split("\n").find((line) => line.trim()) ?? "";
  const name = /\bnamed (.+?) to the given input\b/.exec(system)?.[1] ?? "The robot";
  return [
    `[mock] ${name} answers.`,
    "",
    `Input: ${words} words, starting with "${firstLine.slice(0, 60)}".`,
    ...libraryLine(user),
    "Set an OpenRouter key in the settings to call a real model. The mechanics of this run are the real ones.",
  ].join("\n");
};

// --- Plan demo: a valid board plan for the plan bots (change bot-plan). ---

export const mockPlanDemo: MockTransform = (user) => {
  // The digest section lists "id | title" lines: the demo plan synthesizes one card and moves the rest.
  const cardsSection = user.split("\nFrames:")[0] ?? "";
  const ids = [...cardsSection.matchAll(/^- ([^|]+) \| /gm)].map((match) => match[1].trim());
  const operations: Record<string, unknown>[] = [
    { op: "createFrame", title: "Mock plan" },
    { op: "createCard", title: "Mock synthesis", body: "[mock] One card about the main topic.", frame: "Mock plan" },
  ];
  if (ids.length > 0) operations.push({ op: "move", cardIds: ids.slice(0, 3), frame: "Mock plan" });
  return JSON.stringify({ operations }, null, 2);
};

const MOCK_TRANSFORMS: Record<string, MockTransform> = {
  simplify: mockSimplify,
  ackshully: mockAckshually,
  roast: mockRoast,
  planDemo: mockPlanDemo,
};

function transformOf(id: string | null | undefined): MockTransform {
  if (id === null || id === undefined) return mockGeneric;
  return MOCK_TRANSFORMS[id] ?? mockGeneric;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function abortError(): DOMException {
  return new DOMException("This operation was aborted", "AbortError");
}

export interface MockProviderOptions {
  /** Delay between two word chunks. 0 in the tests. */
  chunkDelayMs?: number;
}

export function createMockProvider(options: MockProviderOptions = {}): AIProvider {
  const chunkDelayMs = options.chunkDelayMs ?? 15;

  async function run(request: AIRequest, onChunk: (delta: string) => void): Promise<AIResult> {
    const text = transformOf(request.mockTransform)(request.user, request.system);
    for (const chunk of chunksOf(text)) {
      if (request.signal.aborted) throw abortError();
      if (chunkDelayMs > 0) await sleep(chunkDelayMs);
      onChunk(chunk);
    }
    if (request.signal.aborted) throw abortError();
    const inputTokens = estimateTokens(request.system + request.user);
    const outputTokens = estimateTokens(text);
    return {
      text,
      usage: {
        inputTokens,
        outputTokens,
        costUsd: estimateCostUsd(inputTokens + outputTokens),
      },
    };
  }

  return { id: "mock", run };
}
