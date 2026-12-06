# BM25

A small BM25 ranking implementation in TypeScript, built to understand how the formula works by running it on a tiny collection and changing its parameters.

BM25 scores a document for a query by summing, over each query word, how rare the word is (IDF) times how well the word matches the document (repeats and length).

The explanation of the math, written for readers without a math background, is in [`docs/bm25.pdf`](docs/bm25.pdf) (source: `docs/bm25.tex`).

## Requirements

- [Bun](https://bun.sh)
- [Tectonic](https://tectonic-typesetting.org), only to rebuild the PDF

```sh
bun install
```

## Usage

Rank the sample documents in `src/index.ts` for a query:

```sh
bun run start <query> [k1] [b]
```

```sh
bun run start cat            # defaults: k1 = 1.2, b = 0.75
bun run start "cat dog"      # multi-word query
bun run start cat 0.01 0     # almost no repeat or length effect
```

| Argument | Meaning | Default |
|---|---|---|
| `query` | Words to search for | `cat` |
| `k1` | Saturation: low means repeats stop mattering quickly, high means closer to plain counting | `1.2` |
| `b` | Length penalty from 0 (ignore length) to 1 (full penalty) | `0.75` |

To try your own data, edit the `raw` array in `src/index.ts`.

## Code

`src/bm25.ts`:

| Function | Computes |
|---|---|
| `tokenize(text)` | Lowercase words, punctuation removed |
| `averageLength(docs)` | Average document length in words (`avgdl`) |
| `termFrequency(word, doc)` | `tf`: times the word appears in one document |
| `docsContaining(word, docs)` | `n`: number of documents containing the word (not occurrences) |
| `idf(word, docs)` | `ln(1 + (N - n + 0.5) / (n + 0.5))` |
| `normalizedTermFrequency(tf, docLength, avgdl, k1, b)` | `tf * (k1 + 1) / (tf + k1 * ((1 - b) + b * docLength / avgdl))` |
| `score(query, doc, docs, k1, b)` | Sum over query words of `idf * normalizedTermFrequency` |
| `rank(query, docs, k1, b)` | All documents sorted best-first |

## Scripts

| Script | Does |
|---|---|
| `bun run start` | Run the ranking demo |
| `bun run typecheck` | Type-check with `tsc --noEmit` |
| `bun run docs` | Rebuild `docs/bm25.pdf` with Tectonic |

The repo includes `.vscode/settings.json` so the LaTeX Workshop extension builds the PDF with Tectonic on save.
