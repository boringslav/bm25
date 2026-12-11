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

## Web visualizer

Live at https://boringslav.github.io/bm25/. Two pages, linked by the navigation bar:

- **BM25 scoring** (`web/index.html`): ranks the sample documents live.
- **Ranking metrics** (`web/metrics.html`): mark results as relevant and watch Found, RR (Reciprocal Rank), MRR (Mean Reciprocal Rank), Recall@k and DCG@k (Discounted Cumulative Gain) recalculate, with their arithmetic shown. The written explanation is in [`docs/metrics.pdf`](docs/metrics.pdf).

The BM25 page ranks the sample documents live as you change the query, `k1` and `b`, shows every step of the calculation for one document, and plots the IDF, saturation and length-penalty curves. It runs the same functions as `src/bm25.ts`.

```sh
bun run web          # dev server with hot reload: / and /metrics
bun run web:build    # static site in dist/
```

On the BM25 page, the state (query, `k1`, `b`, documents, selected doc) lives in the URL, so "Copy link" shares an exact setup.

Pushing to `main` deploys `dist/` to GitHub Pages through `.github/workflows/pages.yml`. One-time setup: in the repo settings, set Pages > Source to "GitHub Actions".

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
| `bun run web` | Serve the visualizer with hot reload |
| `bun run web:build` | Build the visualizer into `dist/` |
| `bun run typecheck` | Type-check with `tsc --noEmit` |
| `bun run docs` | Rebuild `docs/bm25.pdf` and `docs/metrics.pdf` with Tectonic |

The repo includes `.vscode/settings.json` so the LaTeX Workshop extension builds the PDF with Tectonic on save.
