# Similar prompts: embeddings, for later reference

Status: not planned. The Similar tab ships with a lexical score only. This note
records what embeddings would add, what they cost, and how to add them later.

## What ships today

`similarCards()` in `src/domain/similarity.ts` scores every card of the library
against the open card. Two signals:

1. Shared significant words. Each word is weighted by rarity across the library
   (inverse document frequency). Boilerplate words lose weight on their own.
2. Character trigram overlap (Sorensen-Dice). This catches variants and
   near-duplicates of one prompt, even when the wording drifted.

The final score is 0.6 times the word signal plus 0.4 times the trigram signal.
Cards below `SIMILAR_THRESHOLD` (0.15) do not count as similar. The list is
capped at `SIMILAR_LIMIT` (10). The score is a pure function over the cards that
the client store already holds. There is no index, no background job, and no new
data.

## The limit of the lexical score

The score sees words, not meaning. Two prompts that say the same thing with
different words ("summarize this article" against "give me a short recap of the
text") share few words and few trigrams. The lexical score ranks them low or
misses them. This is the gap embeddings close.

## What an embedding is

An embedding model turns a text into a vector of numbers (for example 384
numbers). Two texts with a similar meaning get vectors that point in a similar
direction. The cosine of the two vectors (a number from -1 to 1) measures the
semantic similarity. Words do not need to match.

## Options

### A. Local model in the webview (recommended when the time comes)

Run a small model in the Tauri webview with transformers.js (ONNX runtime for
JavaScript). Candidate model: `all-MiniLM-L6-v2`, 384 dimensions, about 23 MB
as int8 ONNX, about 90 MB as fp32.

- Positive: offline, no per-use cost, no data leaves the machine. Fits the
  local-first design.
- Negative: one model download, webview memory and startup latency, slower than
  native code. Quality of int8 is slightly below fp32.

### B. Compute in Rust (sidecar)

Embed in the Tauri Rust process with fastembed or candle. Same model family.

- Positive: faster, no webview memory.
- Negative: new Rust dependencies, a bridge for vectors and progress, more build
  work on the three desktop targets.

### C. External API (Voyage, OpenAI, Mistral)

- Positive: best quality, no local resource.
- Negative: the content of every prompt goes to a third party. Recurring cost.
  Needs network. This conflicts with the local-first design. Not recommended.

## Data model

One sqlite table:

```sql
CREATE TABLE card_embedding (
  card_id TEXT PRIMARY KEY REFERENCES card(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  dim INTEGER NOT NULL,
  vector BLOB NOT NULL,        -- dim float32 values, little-endian
  embedded_at TEXT NOT NULL    -- ISO date-time of the source card revision
);
```

Store the model id. A change of model invalidates every row at once. Store the
embedded revision date: a card with `embedded_at < updated_at` is stale.

## Pipeline

1. On app start, embed stale or missing cards in the background, oldest first.
   Batch 16 to 32 texts. A library of 1000 cards embeds in seconds, once.
2. On card edit, mark the card stale. Re-embed it one second after the last
   edit, the same debounce the Similar tab already uses.
3. On query, embed the open card on the fly (one text, tens of milliseconds on
   a laptop), then compare.

Comparison stays brute force: cosine against every stored vector. 10 000 cards
at 384 dimensions is about 4 million multiply-adds, a few milliseconds in
JavaScript. No vector index (ANN, sqlite-vec) is needed below roughly 100 000
cards.

## Ranking

Keep the lexical score. The two signals fail in opposite directions:

- Lexical: strong on exact variants and shared rare terms, blind to paraphrase.
- Embedding: strong on paraphrase, weaker on exact variants of long prompts.

Proposed blend, to tune on real data:
`score = max(lexical, 0.7 * cosine)` or a weighted sum. The threshold and the
UI stay as they are. Everything happens behind `similarCards()`: the hook
`use-similar-cards.ts` and `SimilarTab.tsx` do not change.

## Risks

- First load: the model download needs network once, then it is cached.
- Memory: the ONNX runtime adds tens of MB to the webview.
- Short texts: prompts with a few words embed poorly. The lexical score covers
  them better, which is another reason to keep the blend.
- Multilingual content: MiniLM is English-centered. For a French library, pick
  a multilingual model (for example `paraphrase-multilingual-MiniLM-L12-v2`,
  384 dimensions, slightly bigger).

## Decision checklist

Start this work when the lexical Similar tab shows its limit on real use:

1. You know two prompts are close, but the tab does not list one of them.
2. This happens often, not once.
3. The pair shares no rare word (a true paraphrase, not a typo).

If the three points hold, pick option A, add the table, and blend the scores.
