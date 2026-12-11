// Ranking metrics playground: Found, RR, MRR, Recall@k and DCG@k on a hand-marked ranked list.

const N = 10;

const docs = [
  "a complete guide to the cat",
  "cat cat cat cat cat",
  "the cat sat on the mat",
  "the dog and the cat are friends",
  "how to feed a kitten",
  "the the the the the the",
  "dog ran home",
  "a long story about the city",
  "why cats sleep so much",
  "the history of the river",
];

type Rule = "P" | "Q" | "S";

/** Points a relevant result earns at a position (1 = top). */
const discount: Record<Rule, (position: number) => number> = {
  P: (p) => 1 / p,
  Q: (p) => 1 / Math.log2(p + 1),
  S: () => 1,
};

const ruleText: Record<Rule, string> = {
  P: "1 / position",
  Q: "1 / log₂(position + 1)",
  S: "1 for every position",
};

/** One query: which positions are relevant, and how many relevant docs exist in total. */
type Query = { rel: boolean[]; R: number };
type State = { rule: Rule; k: number; cur: number; qs: Query[] };

const mk = (on: number[], R: number): Query => ({
  rel: Array.from({ length: N }, (_, i) => on.includes(i + 1)),
  R,
});

const presets: Record<string, { on: number[]; R: number }> = {
  "System A": { on: [1], R: 3 },
  "System B": { on: [1, 2, 3], R: 3 },
  "System C": { on: [3, 4, 5], R: 3 },
  "Query X": { on: [1], R: 1 },
  "Query Y": { on: [1, 2, 3], R: 3 },
};

const KEY = "rank-metrics-v1";
let st: State = { rule: "Q", k: 5, cur: 0, qs: [mk([1, 2, 3], 3), mk([2], 1), mk([], 2)] };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as State | null;
  if (saved?.qs?.length === 3) st = saved;
} catch {}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {}
};

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const f2 = (x: number) => x.toFixed(2);
const relCount = (q: Query) => q.rel.filter(Boolean).length;
const current = () => st.qs[st.cur]!;

/** Every metric for one query, cut off at the top k. */
function calc(q: Query) {
  const d = discount[st.rule];
  const hits: number[] = [];
  q.rel.forEach((r, i) => {
    if (r && i < st.k) hits.push(i + 1);
  });
  const first = hits[0];
  const rr = first ? 1 / first : 0;
  const recall = q.R ? hits.length / q.R : 0;
  const parts = hits.map(d);
  const dcg = parts.reduce((a, b) => a + b, 0);
  return { hits, first, rr, recall, parts, dcg };
}

function render() {
  const q = current();
  const d = discount[st.rule];
  if (q.R < relCount(q)) q.R = relCount(q);
  const c = calc(q);

  $("tabs").innerHTML = st.qs
    .map((_, i) => `<button type="button" class="tab" role="tab" aria-selected="${i === st.cur}" data-q="${i}">Query ${i + 1}</button>`)
    .join("");

  let html = "";
  for (let i = 0; i < N; i++) {
    const p = i + 1;
    const on = q.rel[i] ?? false;
    const read = p <= st.k;
    const pts = d(p);
    html += `<button type="button" class="row${read ? "" : " unread"}" aria-pressed="${on}" data-i="${i}">
      <span class="pos">${p}</span>
      <span><span class="doc"><span class="mark" aria-hidden="true">${on ? "✓" : ""}</span><span>${docs[i]}</span></span>
      <span class="bar" style="display:block"><i style="width:${pts * 100}%"></i></span></span>
      <span class="pts">${on && read ? "+" + f2(pts) : read ? "0" : "unread"}</span>
    </button>`;
    if (p === st.k && p < N) html += `<div class="cut">user stops reading here (k = ${st.k})</div>`;
  }
  $("list").innerHTML = html;

  document.querySelectorAll<HTMLElement>("#rule button").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.r === st.rule)),
  );
  $("kv").textContent = String(st.k);
  $("rv").textContent = String(q.R);
  const n = relCount(q);
  $("rh").textContent = n ? `At least ${n}, because you marked ${n}.` : "";

  $("scores").innerHTML = `
    <div class="score"><span class="name">Found?</span><span class="full">any relevant in top ${st.k}</span>
      <span class="big">${c.hits.length ? "yes" : "no"}</span><code>${c.hits.length} relevant in top ${st.k}</code></div>
    <div class="score"><span class="name">RR</span><span class="full">Reciprocal Rank</span>
      <span class="big">${f2(c.rr)}</span><code>${c.first ? `first relevant at ${c.first} → 1 / ${c.first}` : "none in top k → 0"}</code></div>
    <div class="score" style="grid-column:1/-1"><span class="name">Recall@${st.k}</span><span class="full">relevant in top ${st.k} / all relevant that exist</span>
      <span class="big">${f2(c.recall)}</span><code>${c.hits.length} / ${q.R} = ${f2(c.recall)}</code></div>
    <div class="score dcg"><span class="name">DCG@${st.k}</span><span class="full">Discounted Cumulative Gain · points = ${ruleText[st.rule]}</span>
      <span class="big">${f2(c.dcg)}</span><code>${c.parts.length ? c.parts.map(f2).join(" + ") + " = " + f2(c.dcg) : "no relevant results in top k → 0"}</code></div>`;

  const all = st.qs.map(calc);
  $("qs").innerHTML = st.qs
    .map(
      (qq, i) => `<div class="q"><b>Query ${i + 1}</b>
      <span class="dots" aria-label="Query ${i + 1} results">${qq.rel.map((r, j) => `<b class="${r ? "y" : ""}${j >= st.k ? " u" : ""}"></b>`).join("")}</span>
      <span class="v">RR ${f2(all[i]!.rr)}</span></div>`,
    )
    .join("");
  const mrr = all.reduce((a, x) => a + x.rr, 0) / all.length;
  $("mrr").textContent = "MRR " + f2(mrr);
  $("mrrc").textContent = `(${all.map((x) => f2(x.rr)).join(" + ")}) / ${all.length} = ${f2(mrr)}`;
  save();
}

$("presets").innerHTML = Object.keys(presets)
  .map((name) => `<button type="button" class="chip" data-p="${name}">${name}</button>`)
  .join("");

document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest("button");
  if (!t) return;
  const q = current();
  const { i, q: qi, r, p } = t.dataset;
  if (i !== undefined) q.rel[+i] = !q.rel[+i];
  else if (qi !== undefined) st.cur = +qi;
  else if (r) st.rule = r as Rule;
  else if (p && presets[p]) st.qs[st.cur] = mk(presets[p].on, presets[p].R);
  else if (t.id === "km") st.k = Math.max(1, st.k - 1);
  else if (t.id === "kp") st.k = Math.min(N, st.k + 1);
  else if (t.id === "rm") q.R = Math.max(relCount(q), 1, q.R - 1);
  else if (t.id === "rp") q.R = Math.min(N, q.R + 1);
  else if (t.id === "best") {
    const n = relCount(q);
    q.rel = q.rel.map((_, j) => j < n);
  } else if (t.id === "clear") st.qs[st.cur] = mk([], 1);
  else return;
  render();
});

render();
