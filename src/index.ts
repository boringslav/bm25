import { rank, tokenize } from "./bm25";


const raw = [
  "the cat sat on the mat",
  "cat cat cat cat cat",
  "dog ran home",
  "the dog and the cat are friends and the dog likes the cat",
  "a long story about the history of the city, the river, the bridge, the market, the people, and once a cat crossed the street",
  "the the the the the the",
  "a complete guide to the cat: every cat has a unique personality, and a cat needs food, play and sleep. the cat grooms itself daily, and a healthy cat purrs when happy. an indoor cat lives longer than an outdoor cat, and a kitten grows into a cat within a year. learn to read your cat",
];

const docs = raw.map(tokenize);
const query = tokenize(process.argv[2] ?? "cat");
const k1 = Number(process.argv[3] ?? 1.2);
const b = Number(process.argv[4] ?? 0.75);

console.log(`query=${JSON.stringify(query)} k1=${k1} b=${b}`);
for (const r of rank(query, docs, k1, b)) {
  console.log(r.score.toFixed(3).padStart(7), "|", raw[r.i]);
}
