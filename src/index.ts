import { rank, tokenize } from "./bm25";
import { sampleDocs as raw } from "./sample";

const docs = raw.map(tokenize);
const query = tokenize(process.argv[2] ?? "cat");
const k1 = Number(process.argv[3] ?? 1.2);
const b = Number(process.argv[4] ?? 0.75);

console.log(`query=${JSON.stringify(query)} k1=${k1} b=${b}`);
for (const r of rank(query, docs, k1, b)) {
  console.log(r.score.toFixed(3).padStart(7), "|", raw[r.i]);
}
