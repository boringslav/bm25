import {
  averageLength,
  docsContaining,
  idf,
  normalizedTermFrequency,
  rank,
  termFrequency,
  tokenize,
} from "../src/bm25";
import { sampleDocs } from "../src/sample";

const DEFAULTS = { query: "cat dog", k1: 1.2, b: 0.75, docs: sampleDocs.join("\n") };
/** One colour per query word. Pink first, then hues that read on both the ice and the dark band. */
const COLORS = ["#ff2e7e", "#1b9ac2", "#f0a020", "#7a5cff", "#1aa37a", "#f06a2a", "#c03ad6", "#6b8a96"];

type State = { query: string; k1: number; b: number; docs: string; selected: number };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const queryInput = $<HTMLInputElement>("query");
const k1Input = $<HTMLInputElement>("k1");
const bInput = $<HTMLInputElement>("b");
const docsInput = $<HTMLTextAreaElement>("docs");

const state: State = readHash();
/** Doc shown in the detail view: the clicked one, else the top-ranked one. */
let active = -1;

// ---------- URL state ----------

function readHash(): State {
  const p = new URLSearchParams(location.hash.slice(1));
  const num = (key: string, fallback: number) => {
    const v = Number(p.get(key));
    return p.has(key) && Number.isFinite(v) ? v : fallback;
  };
  return {
    query: p.get("q") ?? DEFAULTS.query,
    k1: num("k1", DEFAULTS.k1),
    b: num("b", DEFAULTS.b),
    docs: p.get("docs") ?? DEFAULTS.docs,
    selected: num("doc", -1),
  };
}

function writeHash() {
  const p = new URLSearchParams({ q: state.query, k1: String(state.k1), b: String(state.b) });
  if (state.docs !== DEFAULTS.docs) p.set("docs", state.docs);
  if (state.selected >= 0) p.set("doc", String(state.selected));
  history.replaceState(null, "", "#" + p.toString());
}

// ---------- model ----------

type WordRow = {
  word: string;
  color: string;
  count: number; // times the word appears in the query
  tf: number;
  n: number;
  idf: number;
  match: number;
  contribution: number; // idf * match * count
};

type DocResult = { i: number; raw: string; tokens: string[]; score: number; words: WordRow[] };

function compute() {
  const raws = state.docs.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
  const docs = raws.map(tokenize);
  const query = tokenize(state.query);
  const unique = [...new Set(query)];
  const color = new Map(unique.map((w, i) => [w, COLORS[i % COLORS.length]!]));
  const avgdl = averageLength(docs);
  const N = docs.length;

  const results: DocResult[] = rank(query, docs, state.k1, state.b).map(({ i, score }) => {
    const tokens = docs[i]!;
    const words = unique.map((word) => {
      const tf = termFrequency(word, tokens);
      const wordIdf = idf(word, docs);
      const match = normalizedTermFrequency(tf, tokens.length, avgdl, state.k1, state.b);
      const count = query.filter((q) => q === word).length;
      return {
        word,
        color: color.get(word)!,
        count,
        tf,
        n: docsContaining(word, docs),
        idf: wordIdf,
        match,
        contribution: wordIdf * match * count,
      };
    });
    return { i, raw: raws[i]!, tokens, score, words };
  });

  return { docs, raws, query, unique, color, avgdl, N, results };
}

type Model = ReturnType<typeof compute>;

// ---------- formatting helpers ----------

const f = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "—");
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Wrap query words in the raw text with colored marks, keeping punctuation. */
function highlight(raw: string, color: Map<string, string>): string {
  return raw
    .split(/([a-zA-Z0-9]+)/)
    .map((part) => {
      const c = color.get(part.toLowerCase());
      return c ? `<mark style="--c:${c}">${esc(part)}</mark>` : esc(part);
    })
    .join("");
}

// ---------- rendering ----------

function renderStats(m: Model) {
  const fig = (name: string, value: string, full: string) =>
    `<div class="fig"><span class="name">${name}</span><span class="big">${value}</span><span class="full">${full}</span></div>`;
  $("stats").innerHTML =
    fig("N", String(m.N), "documents") +
    fig("avgdl", f(m.avgdl, 1), "average words per doc") +
    fig("Query", String(m.query.length), m.query.length ? esc(m.query.join(" · ")) : "no words yet");
}

function renderLegend(m: Model) {
  $("legend").innerHTML = m.unique
    .map((w) => `<span><i style="background:${m.color.get(w)}"></i>${esc(w)}</span>`)
    .join("");
}

function renderRanking(m: Model) {
  const max = Math.max(...m.results.map((r) => r.score), 1e-9);
  $("ranking").innerHTML = m.results
    .map((r) => {
      const segments = r.words
        .filter((w) => w.contribution > 0)
        .map(
          (w) =>
            `<span class="seg" style="width:${(w.contribution / max) * 100}%;background:${w.color}"
               title="${esc(w.word)}: ${f(w.contribution)}"></span>`,
        )
        .join("");
      return `<li class="${r.i === active ? "selected" : ""}" data-i="${r.i}" tabindex="0">
        <div class="row-head">
          <span class="score">${f(r.score)}</span>
          <span class="docid">doc #${r.i} · ${r.tokens.length} words</span>
        </div>
        <div class="bar">${segments}</div>
        <div class="text">${highlight(r.raw, m.color)}</div>
      </li>`;
    })
    .join("");
}

function renderDetail(m: Model) {
  const r = m.results.find((x) => x.i === active);
  if (!r) {
    $("detail-title").textContent = "—";
    $("detail").innerHTML = "<p>Add some documents.</p>";
    return;
  }
  const ratio = r.tokens.length / m.avgdl;
  const lengthFactor = 1 - state.b + state.b * ratio;
  const { k1, b } = state;

  $("detail-title").textContent = `doc #${r.i}`;

  const rows = r.words
    .map(
      (w) => `<tr>
        <td><i class="dot" style="background:${w.color}"></i>${esc(w.word)}${w.count > 1 ? ` ×${w.count}` : ""}</td>
        <td>${w.tf}</td>
        <td>${w.n} / ${m.N}</td>
        <td>${f(w.idf)}</td>
        <td>${f(w.match)}</td>
        <td><b>${f(w.contribution)}</b></td>
      </tr>`,
    )
    .join("");

  const steps = r.words
    .map((w) => {
      const idfLine = `IDF = ln(1 + (${m.N} − ${w.n} + 0.5) / (${w.n} + 0.5)) = <b>${f(w.idf)}</b>`;
      const matchLine =
        w.tf === 0
          ? `match = 0 (word not in this doc, tf = 0)`
          : `match = ${w.tf}·(${f(k1, 2)} + 1) / (${w.tf} + ${f(k1, 2)}·${f(lengthFactor)}) = <b>${f(w.match)}</b>`;
      const times = w.count > 1 ? ` × ${w.count} (word repeated in query)` : "";
      return `<div class="step">
        <h3><i class="dot" style="background:${w.color}"></i>${esc(w.word)}</h3>
        <p>${idfLine}</p>
        <p>${matchLine}</p>
        <p class="result">contribution = IDF × match${times} = <b>${f(w.contribution)}</b></p>
      </div>`;
    })
    .join("");

  $("detail").innerHTML = `
    <div class="doctext">${highlight(r.raw, m.color)}</div>
    <div class="steps">
      <div class="step">
        <h3>Length (same for every word in this doc)</h3>
        <p>ratio = docLength / avgdl = ${r.tokens.length} / ${f(m.avgdl, 2)} = <b>${f(ratio)}</b></p>
        <p>lengthFactor = (1 − ${f(b, 2)}) + ${f(b, 2)}·${f(ratio)} = <b>${f(lengthFactor)}</b>
          <span class="hint">${lengthFactor > 1 ? "(longer than average: penalized)" : lengthFactor < 1 ? "(shorter than average: boosted)" : "(neutral)"}</span></p>
      </div>
      ${steps}
    </div>
    <div class="scroll"><table class="calc">
      <thead><tr><th>word</th><th>tf</th><th>n / N</th><th>IDF</th><th>match</th><th>IDF × match</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="5">score = sum of contributions</td><td><b>${f(r.score)}</b></td></tr></tfoot>
    </table></div>`;
}

// ---------- SVG charts ----------

type Series = { fn: (x: number) => number; color: string; label: string; faint?: boolean; dashed?: boolean };
type Dot = { x: number; y: number; color: string; label: string };
type ChartSpec = {
  xMax: number;
  yMax: number;
  xLabel: string;
  yLabel: string;
  series: Series[];
  dots?: Dot[];
  xMin?: number;
  vlines?: { x: number; label: string }[];
};

function chart(spec: ChartSpec): string {
  const W = 640, H = 300, L = 48, R = 16, T = 16, B = 40;
  const xMin = spec.xMin ?? 0;
  const sx = (x: number) => L + ((x - xMin) / (spec.xMax - xMin)) * (W - L - R);
  const sy = (y: number) => H - B - (y / spec.yMax) * (H - T - B);

  const ticks = (max: number, min = 0) => {
    const step = niceStep((max - min) / 5);
    const out: number[] = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  };

  const grid = [
    ...ticks(spec.xMax, xMin).map(
      (v) => `<line class="grid" x1="${sx(v)}" x2="${sx(v)}" y1="${T}" y2="${H - B}"/>
              <text class="tick" x="${sx(v)}" y="${H - B + 14}" text-anchor="middle">${v}</text>`,
    ),
    ...ticks(spec.yMax).map(
      (v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/>
              <text class="tick" x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`,
    ),
  ].join("");

  const vlines = (spec.vlines ?? [])
    .map(
      (v) => `<line class="vline" x1="${sx(v.x)}" x2="${sx(v.x)}" y1="${T}" y2="${H - B}"/>
              <text class="tick" x="${sx(v.x) + 4}" y="${T + 10}">${esc(v.label)}</text>`,
    )
    .join("");

  const paths = spec.series
    .map((s) => {
      const pts: string[] = [];
      const steps = 200;
      for (let k = 0; k <= steps; k++) {
        const x = xMin + ((spec.xMax - xMin) * k) / steps;
        const y = Math.min(s.fn(x), spec.yMax * 1.05);
        if (Number.isFinite(y)) pts.push(`${f(sx(x), 1)},${f(sy(y), 1)}`);
      }
      return `<polyline fill="none" stroke="${s.color}" stroke-width="${s.faint ? 1.25 : 2.5}"
        ${s.dashed ? 'stroke-dasharray="5 4"' : ""} opacity="${s.faint ? 0.45 : 1}" points="${pts.join(" ")}">
        <title>${esc(s.label)}</title></polyline>`;
    })
    .join("");

  // Dots on the same spot share one label; a label that would overlap an earlier one moves down a line.
  const merged = new Map<string, Dot>();
  for (const d of spec.dots ?? []) {
    const key = `${Math.round(sx(d.x))},${Math.round(sy(d.y))}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, label: `${prev.label}, ${d.label}` } : d);
  }
  const placed: { x: number; y: number; w: number }[] = [];
  const dots = [...merged.values()]
    .map((d) => {
      const cx = sx(d.x), cy = sy(d.y);
      const w = d.label.length * 6.5;
      let ly = cy - 7;
      while (placed.some((p) => Math.abs(p.x - cx) < (p.w + w) / 2 + 8 && Math.abs(p.y - ly) < 14)) ly += 15;
      placed.push({ x: cx, y: ly, w });
      const lx = cx > W * 0.7 ? `x="${cx - 7}" text-anchor="end"` : `x="${cx + 7}"`;
      return `<g><circle cx="${cx}" cy="${cy}" r="5" fill="${d.color}" stroke="var(--card)" stroke-width="1.5"/>
        <text class="dotlabel" ${lx} y="${ly}">${esc(d.label)}</text>
        <title>${esc(d.label)}</title></g>`;
    })
    .join("");

  const legend = spec.series
    .filter((s) => !s.faint)
    .map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`)
    .join("");

  return `<svg viewBox="0 0 ${W} ${H}" role="img">
      ${grid}${vlines}
      <line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
      <line class="axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/>
      <text class="axlabel" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${esc(spec.xLabel)}</text>
      <text class="axlabel" transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(spec.yLabel)}</text>
      ${paths}${dots}
    </svg>
    <div class="legend small">${legend}</div>`;
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

function renderIdfChart(m: Model) {
  const N = Math.max(m.N, 1);
  const idfOf = (n: number) => Math.log(1 + (N - n + 0.5) / (n + 0.5));
  $("idf-chart").innerHTML = chart({
    xMax: N,
    yMax: Math.max(idfOf(0) * 1.1, 0.5),
    xLabel: "n = docs containing the word",
    yLabel: "IDF",
    series: [{ fn: idfOf, color: "var(--ink)", label: `IDF for N = ${N}` }],
    dots: m.unique.map((w) => {
      const n = docsContaining(w, m.docs);
      return { x: n, y: idfOf(n), color: m.color.get(w)!, label: `${w} (n=${n})` };
    }),
  });
}

function renderSaturationChart(m: Model) {
  const { k1, b } = state;
  const r = m.results.find((x) => x.i === active);
  const docLen = r?.tokens.length ?? m.avgdl;
  const maxTf = Math.max(10, ...(r?.words.map((w) => w.tf + 1) ?? []));
  const at = (len: number, kk = k1) => (tf: number) => normalizedTermFrequency(tf, len, m.avgdl, kk, b);

  const series: Series[] = [
    ...[0.5, 2, 5].filter((kk) => Math.abs(kk - k1) > 0.05).map((kk) => ({
      fn: at(m.avgdl, kk),
      color: "var(--soft)",
      label: `k1 = ${kk}`,
      faint: true,
    })),
    { fn: () => k1 + 1, color: "var(--soft)", label: `ceiling k1 + 1 = ${f(k1 + 1, 2)}`, dashed: true },
    { fn: at(m.avgdl), color: "var(--ink)", label: `average-length doc (k1 = ${f(k1, 2)})` },
  ];
  if (r && Math.abs(docLen - m.avgdl) > 1e-9) {
    series.push({ fn: at(docLen), color: "var(--pink)", label: `doc #${r.i} (${docLen} words)` });
  }

  $("sat-chart").innerHTML = chart({
    xMax: maxTf,
    yMax: (k1 + 1) * 1.2 || 1,
    xLabel: "tf = times the word appears in the doc",
    yLabel: "match",
    series,
    dots: (r?.words ?? []).map((w) => ({
      x: w.tf,
      y: w.match,
      color: w.color,
      label: `${w.word} in #${r!.i} (tf=${w.tf})`,
    })),
  });
}

function renderLengthChart(m: Model) {
  const { b } = state;
  const ratios = m.docs.map((d) => d.length / (m.avgdl || 1));
  const xMax = Math.max(2, ...ratios) * 1.08;
  const lf = (bb: number) => (ratio: number) => 1 - bb + bb * ratio;
  $("len-chart").innerHTML = chart({
    xMax,
    yMax: Math.max(lf(1)(xMax), 1.2),
    xLabel: "docLength / avgdl",
    yLabel: "lengthFactor",
    vlines: [{ x: 1, label: "average length" }],
    series: [
      { fn: lf(0), color: "var(--soft)", label: "b = 0", faint: true },
      { fn: lf(1), color: "var(--soft)", label: "b = 1", faint: true },
      { fn: lf(b), color: "var(--ink)", label: `b = ${f(b, 2)}` },
    ],
    dots: ratios.map((ratio, i) => ({
      x: ratio,
      y: lf(b)(ratio),
      color: i === active ? "var(--pink)" : "var(--soft)",
      label: `#${i}`,
    })),
  });
}

function render() {
  const m = compute();
  if (state.selected >= m.N) state.selected = -1;
  active = state.selected >= 0 ? state.selected : (m.results[0]?.i ?? -1);
  $("k1-out").textContent = f(state.k1, 2);
  $("b-out").textContent = f(state.b, 2);
  renderStats(m);
  renderLegend(m);
  renderRanking(m);
  renderDetail(m);
  renderIdfChart(m);
  renderSaturationChart(m);
  renderLengthChart(m);
  writeHash();
}

// ---------- wiring ----------

function syncInputs() {
  queryInput.value = state.query;
  k1Input.value = String(state.k1);
  bInput.value = String(state.b);
  docsInput.value = state.docs;
}

queryInput.addEventListener("input", () => { state.query = queryInput.value; render(); });
k1Input.addEventListener("input", () => { state.k1 = Number(k1Input.value); render(); });
bInput.addEventListener("input", () => { state.b = Number(bInput.value); render(); });
docsInput.addEventListener("input", () => { state.docs = docsInput.value; render(); });

const ranking = $("ranking");
const select = (e: Event) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-i]");
  if (!li) return;
  state.selected = Number(li.dataset.i);
  render();
  $("detail-title").scrollIntoView({ behavior: "smooth", block: "start" });
};
ranking.addEventListener("click", select);
ranking.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e); } });

$("reset").addEventListener("click", () => {
  Object.assign(state, { ...DEFAULTS, selected: -1 });
  syncInputs();
  render();
});

$("share").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("share");
  try {
    await navigator.clipboard.writeText(location.href);
    btn.textContent = "Copied";
  } catch {
    btn.textContent = "Copy failed";
  }
  setTimeout(() => (btn.textContent = "Copy link"), 1500);
});

syncInputs();
render();
