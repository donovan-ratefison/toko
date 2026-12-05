// Similarity between prompts (feature similar-tab): pure functions, no I/O.
// Two signals: the significant words shared with the source, weighted by rarity
// across the library, and character trigram overlap, which catches variants of
// one prompt even when the wording drifted. The score goes from 0 (nothing in
// common) to 1 (near-duplicate).
import { bodyWithoutAutoTitle, markdownToPlainText } from "./card";
import type { Card } from "./types";

export interface SimilarHit {
  card: Card;
  /** 0 to 1: 1 is a near-duplicate of the source. */
  score: number;
}

export const SIMILAR_LIMIT = 10;
/** A card below this score does not count as similar. */
export const SIMILAR_THRESHOLD = 0.15;

// Words too common to carry a topic. The list stays small: a word frequent in
// the library already loses weight through the rarity weighting.
const STOP_WORDS = new Set([
  "a", "about", "above", "after", "again", "all", "also", "am", "an", "and", "any", "are", "as", "at",
  "au", "aux", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by",
  "can", "cet", "comme", "could", "dans", "de", "des", "did", "do", "does", "doing", "down", "du",
  "during", "each", "elle", "elles", "en", "est", "et", "eux", "few", "for", "from", "further", "had",
  "has", "have", "having", "he", "her", "here", "hers", "him", "his", "how", "il", "ils", "in", "into",
  "is", "it", "its", "itself", "je", "just", "la", "le", "les", "leur", "leurs", "lui", "ma", "mais",
  "me", "mes", "mon", "more", "most", "ne", "no", "nos", "not", "notre", "nous", "now", "of", "off",
  "on", "once", "only", "or", "other", "our", "ours", "out", "over", "own", "par", "pas", "please",
  "prompt", "prompts", "qu", "que", "qui", "sa", "same", "se", "ses", "she", "should", "so", "some",
  "son", "such", "sur", "ta", "te", "tes", "than", "that", "the", "their", "theirs", "them", "then",
  "there", "these", "they", "this", "those", "through", "to", "toi", "too", "ton", "under", "une",
  "until", "up", "very", "vos", "votre", "vous", "was", "we", "were", "what", "when", "where", "which",
  "while", "who", "whom", "why", "will", "with", "would", "you", "your", "yours",
]);

/** Words of a text: letters and digits only, lowercase, no stop word, 2 characters or more. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word));
}

/** Character trigrams of a text with the punctuation flattened to spaces. */
function trigrams(text: string): Set<string> {
  const flat = ` ${text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const set = new Set<string>();
  for (let start = 0; start + 3 <= flat.length; start += 1) {
    set.add(flat.slice(start, start + 3));
  }
  return set;
}

/** The text that stands for the card: title plus the body without markdown. When the title comes
 * from the body (titleIsAuto), the body loses its first line, so its words do not count twice. */
function cardText(card: Card): string {
  const body = card.titleIsAuto ? bodyWithoutAutoTitle(card) : card.bodyMd;
  return `${card.title}\n${markdownToPlainText(body)}`;
}

/** Share of the significant words of the source that the candidate holds, each word weighted by
 * rarity: a word present in most cards of the library says little about a shared topic. */
function termScore(sourceTerms: Set<string>, candidateTerms: Set<string>, idf: Map<string, number>): number {
  let total = 0;
  let shared = 0;
  for (const term of sourceTerms) {
    const weight = idf.get(term) ?? 0;
    total += weight;
    if (candidateTerms.has(term)) shared += weight;
  }
  if (total === 0) return 0;
  return shared / total;
}

/** Sorensen-Dice coefficient of two trigram sets: twice the shared grams over the total grams. */
function trigramScore(sourceGrams: Set<string>, candidateGrams: Set<string>): number {
  if (sourceGrams.size === 0 || candidateGrams.size === 0) return 0;
  let shared = 0;
  for (const gram of sourceGrams) {
    if (candidateGrams.has(gram)) shared += 1;
  }
  return (2 * shared) / (sourceGrams.size + candidateGrams.size);
}

// Trigrams over plain prose share the frequent grams of the language (" th", "ed "),
// so they weigh less than the words: two unrelated texts stay far below the threshold.
const TERM_WEIGHT = 0.6;
const TRIGRAM_WEIGHT = 0.4;

export interface SimilarInput {
  source: Card;
  /** The library to compare against. The source card and archived cards are skipped. */
  cards: Card[];
  limit?: number;
  threshold?: number;
}

/** The cards that resemble the source, best match first. Ties keep the better rated card first. */
export function similarCards(input: SimilarInput): SimilarHit[] {
  const { source, cards, limit = SIMILAR_LIMIT, threshold = SIMILAR_THRESHOLD } = input;
  const others = cards.filter((card) => card.id !== source.id && card.archivedAt === null);
  if (others.length === 0) return [];

  const sourceText = cardText(source);
  const sourceTerms = new Set(words(sourceText));
  const sourceGrams = trigrams(sourceText);

  const bags = new Map<string, { terms: Set<string>; grams: Set<string> }>();
  for (const card of others) {
    const text = cardText(card);
    bags.set(card.id, { terms: new Set(words(text)), grams: trigrams(text) });
  }

  // Inverse document frequency. The source counts as one document of the library.
  const termSets: Set<string>[] = [sourceTerms];
  for (const bag of bags.values()) termSets.push(bag.terms);
  const documents = termSets.length;
  const frequency = new Map<string, number>();
  for (const terms of termSets) {
    for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  const idf = new Map<string, number>();
  for (const [term, count] of frequency) idf.set(term, Math.log(1 + documents / count));

  const hits: SimilarHit[] = [];
  for (const card of others) {
    const bag = bags.get(card.id);
    if (bag === undefined) continue;
    const score =
      TERM_WEIGHT * termScore(sourceTerms, bag.terms, idf) +
      TRIGRAM_WEIGHT * trigramScore(sourceGrams, bag.grams);
    if (score < threshold) continue;
    hits.push({ card, score });
  }
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      (b.card.rating ?? 0) - (a.card.rating ?? 0) ||
      b.card.updatedAt.localeCompare(a.card.updatedAt),
  );
  return hits.slice(0, limit);
}
