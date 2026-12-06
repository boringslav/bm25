// BM25 building blocks. You fill each TODO. Run `bun test` or `bun src/index.ts`.

/**
 * Split text into lowercase words, dropping punctuation and empty pieces.
 * Example: "The Cat sat." -> ["the", "cat", "sat"]
 *
 * @param text - Raw text of one document or one query.
 * @returns Array of words, in the order they appear.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

/**
 * Average number of words per doc (called `avgdl` in the formula).
 * Used to decide whether one doc is long or short compared to a typical doc.
 *
 * @param docs - All docs in the collection. Each doc is an array of words.
 * @returns Total words across all docs divided by the number of docs.
 */
export function averageLength(docs: string[][]): number {
  if (docs.length === 0) return 0;
  const totalLength = docs.reduce((total, doc) => total + doc.length, 0);
  return totalLength / docs.length;
}

/**
 * Term frequency (`tf`): how many times a word appears in ONE doc.
 * Example: "cat" in ["cat", "cat", "dog"] -> 2
 *
 * @param word - The word to count.
 * @param doc - One doc, as an array of words.
 * @returns Number of times `word` appears in `doc`. 0 if absent.
 */
export function termFrequency(word: string, doc: string[]): number {
    let count = 0
    for (let wordString of doc) {
        if (word === wordString) count++
    }
    return count
}

/**
 * Document frequency (`n`): how many DOCS contain the word at least once.
 * Counts docs, NOT total occurrences. A doc with "cat" 50 times counts as 1.
 *
 * @param word - The word to look for.
 * @param docs - All docs in the collection. Each doc is an array of words.
 * @returns Number of docs that contain `word` one or more times.
 */
export function docsContaining(word: string, docs: string[][]): number {
    let count = 0
    for (let doc of docs) {
        if(termFrequency(word, doc)) count++
    }
    return count
}

/**
 * Inverse document frequency (IDF): how rare a word is across the collection.
 * Rare word -> high number. Common word -> number near 0. Never negative.
 *
 *   IDF = ln( 1 + (N - n + 0.5) / (n + 0.5) )
 *   N = number of docs, n = number of docs containing the word.
 *
 * @param word - The query word to measure.
 * @param docs - All docs in the collection. Each doc is an array of words.
 * @returns Rarity score for `word`. Same value for every doc.
 */
export function idf(word: string, docs: string[][]): number {
    const N = docs.length
    const n = docsContaining(word, docs)
    return Math.log(1 + (N - n + 0.5) / (n + 0.5))
}

/**
 * How well ONE word matches ONE doc, ignoring rarity.
 * Two effects: repeats count less each time (saturation, `k1`),
 * and long docs are penalized (length penalty, `b`).
 *
 *   tf * (k1 + 1) / ( tf + k1 * ((1 - b) + b * ratio) )
 * 
 *   ratio = docLength / avgdl  (1 = average length, 2 = twice average)
 *   lengthFactor = ((1 - b) + b * ratio)
 *
 * @param tf - Term Frequency - Times the word appears in this doc. 0 gives a result of 0.
 * @param docLength - Number of words in this doc.
 * @param avgdl - Average number of words per doc in the collection.
 * @param k1 - Saturation dial. Low: repeats stop mattering quickly.
 *   High: acts like raw counting. Typical 1.2 to 2.
 * @param b - Length penalty dial from 0 to 1. 0: ignore length.
 *   1: full penalty. Typical 0.75.
 * @returns Match strength of the word in this doc.
 */
export function normalizedTermFrequency(
  tf: number,
  docLength: number,
  avgdl: number,
  k1 = 1.2,
  b = 0.75
): number {
    const ratio = docLength / avgdl // 1 = avg, 2 = 2x avg
    const lengthFactor = (1 - b) + b * ratio
    const top = tf * (k1 + 1) 
    const bottom = tf + k1 * lengthFactor
    
    return top / bottom 
}

/**
 * Full BM25 score of ONE doc for a whole query.
 * Loops over each query word (the Σ), adds `idf(word) * normalizedTermFrequency(...)`.
 *
 *   score(doc, query) = Σ over each word in query of:
 *       IDF(word) * tf * (k1 + 1) / ( tf + k1 * ((1 - b) + b * (docLength / avgdl)) )
 *
 * As a loop:
 *   let total = 0
 *   for (const word of query) {
 *     total += idf(word, docs) * normalizedTermFrequency(tf of word in doc, ...)
 *   }
 *   return total
 *
 * @param query - Query words, e.g. ["cat", "sat"].
 * @param doc - The doc being scored, as an array of words.
 * @param docs - All docs in the collection (needed for IDF and avgdl).
 * @param k1 - Saturation dial, see `normalizedTermFrequency`.
 * @param b - Length penalty dial, see `normalizedTermFrequency`.
 * @returns Relevance score. Higher means more relevant.
 */
export function score(
  query: string[],
  doc: string[],
  docs: string[][],
  k1 = 1.2,
  b = 0.75,
): number {

    const avgdl = averageLength(docs)
    let total = 0

    for (const word of query) {
        const tf = termFrequency(word, doc)
        const wordIdf = idf(word, docs);
        const match = normalizedTermFrequency(tf, doc.length, avgdl, k1, b)
        total += wordIdf * match
    }

    return total
}

/**
 * Score every doc for the query and sort best-first.
 *
 * @param query - Query words.
 * @param docs - All docs in the collection.
 * @param k1 - Saturation dial, see `normalizedTermFrequency`.
 * @param b - Length penalty dial, see `normalizedTermFrequency`.
 * @returns List of `{ i, score }`, where `i` is the doc's position in `docs`.
 */
export function rank(query: string[], docs: string[][], k1 = 1.2, b = 0.75) {
  return docs
    .map((doc, i) => ({ i, score: score(query, doc, docs, k1, b) }))
    .sort((a, z) => z.score - a.score);
}
