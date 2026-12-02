/* =====================================================================
   MONTE CARLO TEXT GATE (CHG-039)
   =====================================================================
   Checked 2 December 2026. The Monte Carlo tab said its ranges were
   "based on peer-reviewed eVTOL uncertainty literature" and on "Raymer,
   Ng & Willcox (MIT), and Sripad & Viswanathan", and wrote a source under
   each range ("validated Joby/Lilium/Alia", "Joby/Archer 2025 range") with
   a half-width that, for six of the twelve, was not the range's own (L/D
   11 to 17 is ±21 %, it said ±18 %). No source was found for the ranges.
   They are fixed, and the design on screen is not in them: the default
   design flies 100 km on 12 rotors at L/D 8.5, the ranges are 150 to
   230 km, 4 to 8 rotors and L/D 11 to 17. The tab said nothing of that,
   called the spread "confidence intervals", and said 95 % of "technology
   combinations" were covered and every design "passed all constraints".

   This gate holds, on the default design, the tiltrotor and the
   multicopter as the app sets them, in SI and US units:
   1. each range's note is that range's half-width over its midpoint, to
      the nearest percent, and the rotor count's is the even counts
      App.jsx's rounding can give; for the ranges the tab opens with and
      for edited ones (centred on the design, one input moved off it, a
      range typed in reverse, odd rotor bounds);
   2. the tab calls the ranges this tool's fixed assumptions with no
      source, and names the design's inputs that lie outside them, worked
      out here on its own, or says all lie inside;
   3. the tab lists exactly the inputs App.jsx's runMonteCarlo draws, and
      the sampler is the one the tab describes (μ the midpoint, σ a sixth
      of the range, ends held; rotor counts rounded to even);
   4. the results: P95 over the median, the number of designs counted and
      that at least 95 % of them are at or below P95, the feasible share
      worked out here from each design's own feasible flag, the same flag
      the status bar reads; the no-result bounds in the page's units;
   5. the Overview's box calls its figures the last run's spread over the
      tab's fixed ranges;
   6. the withdrawn wording is gone.
   14 source mutants.

   Run:  node validation/monte-carlo-text.mjs
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { runSizing } from "../src/engine.js";
import { CONFIG_DEFAULTS, solveRotorDiameter, oeiThrustMarginFor } from "../src/engine/configuration.js";
import { makeUnits } from "../src/lib/display-units.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const MCT = "src/tabs/MonteCarloTab.jsx", OVT = "src/tabs/OverviewTab.jsx", LIB = "src/lib/mc-ranges.js", STATS = "src/lib/mc-stats.js", APP = "src/App.jsx";
const TMP = mkdtempSync(join(ROOT, "node_modules", ".monte-carlo-text-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { MonteCarloTab } from ${src(MCT)};`,
    `export { OverviewTab } from ${src(OVT)};`,
    `export { MC_RANGE_DEFAULTS, MC_PARAMS } from ${src(LIB)};`,
    `export { newSamples, addSample, mcSummary } from ${src(STATS)};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }), __APP_VERSION__: '"test"' },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = mutate.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== mutate.filter((m) => m.file !== APP).length) throw new Error("a mutant's file was not bundled");
  return import(pathToFileURL(outfile).href);
}
/* App.jsx is not rendered here: its sampler is read from the source, with a mutant applied to the text. */
const appText = (mutate = []) => {
  let s = readFileSync(join(ROOT, APP), "utf8").replace(/\r\n/g, "\n");
  for (const m of mutate.filter((x) => x.file === APP)) {
    if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${APP}: ${m.from}`);
    s = s.split(m.from).join(m.to);
  }
  return s;
};

globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} };
const INPUTS = (q) => engineInputs({ ...DEFAULT_PARAMS, ...q });
/* A layout as the app's layout switch sets it (App.jsx), transcribed as validation/competitor-claims.mjs does. */
const asApp = (key) => {
  const d = CONFIG_DEFAULTS[key], q = DEFAULT_PARAMS;
  const p = { ...q, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? q.vCruise, tipSpeed: d.tipSpeed_ms ?? q.tipSpeed,
    LD: d.LD_target ?? q.LD, etaHov: d.etaHov ?? q.etaHov, ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}),
    ...(d.ewf ? { ewf: d.ewf } : {}), twRatio: Math.max(1.30, oeiThrustMarginFor(key, d.nRotors) ?? 1.30) };
  p.propDiam = solveRotorDiameter(key, p, runSizing, { seedMTOW: runSizing(INPUTS({})).MTOW })?.propDiam ?? p.propDiam;
  return p;
};
/* Each case's results: 24 of its own designs, range and payload stepped, collected by the app's collector (the
   bundled one, so a mutant to it is seen); two more counted as failed. Each design's feasible flag is kept here. */
const CASES = [
  ["the default design", {}],
  ["the tiltrotor as the app sets it", asApp("tiltrotor")],
  ["the multicopter as the app sets it", asApp("multicopter")],
].map(([name, q]) => {
  const p = { ...DEFAULT_PARAMS, ...q };
  const runs = Array.from({ length: 24 }, (_, i) => runSizing(engineInputs({ ...p, range: Math.round(p.range * (0.8 + 0.02 * i)), payload: Math.round(p.payload * (0.9 + 0.01 * i)) })));
  return { name, p, SR: runSizing(engineInputs(p)), runs };
});
const resultsOf = (V, c) => {
  const A = V.newSamples(), counted = [];
  for (const R of c.runs) if (V.addSample(A, R)) counted.push(R);
  return { mc: V.mcSummary(A, c.runs.length + 2, c.runs.length - counted.length + 2), counted };
};

const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const visible = (html) => ent(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").replace(/ ([,.:;])/g, "$1");
const fmt = (v) => String(+(+v).toPrecision(3));
const ends = (r) => [Math.min(r.min, r.max), Math.max(r.min, r.max)];
const andList = (xs) => xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
/* The note, worked out here: half-width over midpoint; App.jsx rounds a drawn rotor count to 2 × round(x / 2). */
const wantNote = (key, r) => {
  const [lo, hi] = ends(r);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return "";
  if (key === "nPropHover") { const a = 2 * Math.round(lo / 2), b = 2 * Math.round(hi / 2); return a === b ? `${a} rotors` : `even counts, ${a} to ${b}`; }
  return (hi + lo) / 2 > 0 ? `±${Math.round(100 * ((hi - lo) / 2) / ((hi + lo) / 2))} % about the midpoint` : "";
};
const wantOutside = (p, R, PARAMS) => PARAMS.flatMap(({ key, unit, name }) => {
  const v = p[key];
  if (!R[key] || !Number.isFinite(v)) return [];
  const [lo, hi] = ends(R[key]);
  return v < lo || v > hi ? [`${name} ${fmt(v)}${unit ? " " + unit : ""} (range ${fmt(lo)} to ${fmt(hi)})`] : [];
});
const ASSUMED = "These ranges are this tool's assumptions, with no source found for any of them, and they are fixed: none is set from this design.";
/* The range sets: the tab's own; each input centred on the design ±10 % (rotors ±2); the same with the mission range
   moved off the design; the tab's own with L/D typed in reverse and odd rotor bounds. */
const SETS = (V, p) => {
  const centred = Object.fromEntries(V.MC_PARAMS.map(({ key }) => [key, key === "nPropHover"
    ? { min: p[key] - 2, max: p[key] + 2, dist: "uniform" } : { min: p[key] * 0.9, max: p[key] * 1.1, dist: "normal" }]));
  return [
    ["the tab's ranges", V.MC_RANGE_DEFAULTS],
    ["ranges centred on the design", centred],
    ["centred, the mission range moved off it", { ...centred, range: { min: p.range + 50, max: p.range + 100, dist: "uniform" } }],
    ["L/D typed in reverse, rotors 5 to 9", { ...V.MC_RANGE_DEFAULTS, LD: { min: 17, max: 11, dist: "normal" }, nPropHover: { min: 5, max: 9, dist: "uniform" } }],
  ];
};
const GONE = ["peer-reviewed", "Ng & Willcox", "Sripad", "Viswanathan", "Joby/Archer", "Joby/Lilium/Alia", "validated", "confidence intervals",
  "technology combinations", "pass all checks", "pass all constraints", "mass growth risk", "conceptual design uncertainty", "NMC pack",
  "Sizing the structure and battery"];
const OV_GONE = ["UNCERTAINTY BANDS", "deterministic point estimate"];
const noop = () => {};
const mcCtx = (c, U, R, mc) => ({ SR: c.SR, TTP: {}, U, params: c.p, mcN: 1000, mcRanges: R, mcResults: mc, mcRunning: false,
  runMonteCarlo: noop, setMcN: noop, setMcRanges: noop, tab: 9 });

const seen = { many: false, one: false, none: false };
function findings(V, mutate = []) {
  const out = [];
  /* 3. The tab's list is the list App.jsx draws; the sampler is the one the tab describes. */
  const app = appText(mutate), drawn = [...app.matchAll(/(\w+)\s*:[^\n]*sampleParam\(mcRanges\.(\w+)\)/g)];
  const keys = V.MC_PARAMS.map((x) => x.key);
  for (const [, k, r] of drawn) {
    if (k !== r) out.push(`App.jsx draws ${k} from the ${r} range`);
    if (!keys.includes(k)) out.push(`App.jsx draws ${k}; the tab does not list it`);
  }
  for (const k of keys) if (!drawn.some((d) => d[1] === k)) out.push(`the tab lists ${k}; App.jsx does not draw it`);
  if (!app.includes("nPropHover: Math.round(sampleParam(mcRanges.nPropHover)/2)*2")) out.push("App.jsx does not round the drawn rotor count to the nearest even number, as the note says");
  for (const s of ["const mu=(min+max)/2;", "const sigma=(max-min)/6;", "return Math.max(min,Math.min(max,s));", 'if(dist==="uniform") return min+Math.random()*(max-min);'])
    if (!app.includes(s)) out.push(`App.jsx's sampler is not the one the tab describes: no "${s}"`);
  if (!app.includes("useState(MC_RANGE_DEFAULTS)")) out.push("App.jsx does not open the tab with MC_RANGE_DEFAULTS");
  if (!app.includes('SR.feasible?"FEASIBLE"')) out.push("the status bar does not read SR.feasible");

  for (const c of CASES) for (const imp of [false, true]) {
    const U = makeUnits(imp), tag = `${c.name}, ${imp ? "US" : "SI"}:`;
    /* 1, 2. Notes and the outside sentence, for every range set. */
    for (const [sName, R] of SETS(V, c.p)) {
      let html;
      try { html = renderToStaticMarkup(React.createElement(V.MonteCarloTab, mcCtx(c, U, R, null))); }
      catch (e) { out.push(`${tag} ${sName}: render threw: ${e.message}`); continue; }
      const t = visible(html);
      for (const { key, label, unit } of V.MC_PARAMS) {
        const want = `${label} MIN MAX 𝒩 Normal ⊡ Uniform ${wantNote(key, R[key])}${unit ? " " + unit : ""} `.replace(/\s+/g, " ");
        if (!t.includes(want)) {
          const at = t.indexOf(`${label} MIN MAX`);
          out.push(`${tag} ${sName}: the note for ${label} is not "${wantNote(key, R[key])}": "${at < 0 ? "no card" : t.slice(at, at + 90)}"`);
        }
      }
      const o = wantOutside(c.p, R, V.MC_PARAMS);
      const sentence = o.length ? `This design's ${andList(o)} ${o.length > 1 ? "lie" : "lies"} outside them, so the samples are of other aircraft, not of this one with its inputs varied.`
        : "This design's inputs all lie inside them.";
      if (!t.includes(`${ASSUMED} ${sentence}`)) {
        const at = t.indexOf("These ranges are");
        out.push(`${tag} ${sName}: the outside sentence is not "${sentence}": "${at < 0 ? "no sentence" : t.slice(at, at + 260)}"`);
      }
      seen[o.length > 1 ? "many" : o.length ? "one" : "none"] = true;
      if (!t.includes("the spread of the results over the ranges set below, not a confidence interval.")) out.push(`${tag} does not say the spread is not a confidence interval`);
      if (!t.includes(ASSUMED)) out.push(`${tag} does not call the ranges this tool's assumptions`);
      for (const g of GONE) if (t.includes(g)) out.push(`${tag} the Monte Carlo tab still says "${g}"`);
    }
    /* 4. The results. */
    const { mc, counted } = resultsOf(V, c);
    const st = mc.MTOW.stats, n = counted.length;
    let html;
    try { html = renderToStaticMarkup(React.createElement(V.MonteCarloTab, mcCtx(c, U, V.MC_RANGE_DEFAULTS, mc))); }
    catch (e) { out.push(`${tag} results: render threw: ${e.message}`); continue; }
    const t = visible(html);
    const atOrBelow = counted.filter((R) => R.MTOW <= st.p95).length;
    if (!(atOrBelow >= 0.95 * n)) out.push(`${tag} only ${atOrBelow} of ${n} designs are at or below P95`);
    const pSent = `P95 MTOW is ${(st.p95 / st.p50 * 100 - 100).toFixed(1)}% above the median: at least 95% of the ${n} designs counted have an MTOW at or below P95 = ${U.mass(st.p95)} ${U.massU}, under the ranges set above.`;
    if (!t.includes(pSent)) { const at = t.indexOf("P95 MTOW is"); out.push(`${tag} the P95 sentence is not "${pSent}": "${at < 0 ? "none" : t.slice(at, at + 200)}"`); }
    const feas = (counted.filter((R) => R.feasible).length / n * 100).toFixed(1);
    const fSent = `Feasible: ${feas}% of them pass the checks the status bar's FEASIBLE needs.`;
    if (!t.includes(fSent)) { const at = t.indexOf("Feasible:"); out.push(`${tag} the feasible rate is not ${feas}% of the designs' own flags: "${at < 0 ? "none" : t.slice(at, at + 110)}"`); }
    for (const s of ["same test as the status bar", "≥ 95% of counted designs at or below"]) if (!t.includes(s)) out.push(`${tag} a KPI does not say "${s}"`);
    for (const g of GONE) if (t.includes(g)) out.push(`${tag} the Monte Carlo results still say "${g}"`);
    /* The no-result bounds, in the page's units. */
    const empty = V.mcSummary(V.newSamples(), 10, 10);
    const te = visible(renderToStaticMarkup(React.createElement(V.MonteCarloTab, mcCtx(c, U, V.MC_RANGE_DEFAULTS, empty))));
    const eSent = `None of the 10 samples gave a design between ${U.mass(500)} and ${U.mass(6000)} ${U.massU}, so there is no distribution to show.`;
    if (!te.includes(eSent)) { const at = te.indexOf("None of the"); out.push(`${tag} the no-result sentence is not "${eSent}": "${at < 0 ? "none" : te.slice(at, at + 120)}"`); }
    /* 5. The Overview's box. */
    let ov;
    try { ov = visible(renderToStaticMarkup(React.createElement(V.OverviewTab, { SR: c.SR, TTP: {}, U, mcResults: mc, params: c.p, tab: 0, customAFData: null }))); }
    catch (e) { out.push(`${tag} Overview: render threw: ${e.message}`); continue; }
    if (!ov.includes(`MONTE CARLO SPREAD — ${mc.N.toLocaleString()} SAMPLES`)) out.push(`${tag} the Overview's box is not titled MONTE CARLO SPREAD`);
    if (!ov.includes("The large figure is this design's. Below it, the spread of the last Monte Carlo run over the fixed ranges on its tab: they are not set from this design, so the spread is not this design's uncertainty."))
      out.push(`${tag} the Overview's box does not say its spread is the last run's, over the tab's fixed ranges`);
    for (const g of OV_GONE) if (ov.includes(g)) out.push(`${tag} the Overview still says "${g}"`);
  }
  /* The collector keeps the engine's own flag, which the status bar reads. */
  if (!readFileSync(join(ROOT, STATS), "utf8").includes("A.feasible.push(Rs.feasible ? 1 : 0);")) out.push("mc-stats.js does not collect Rs.feasible");
  return out;
}

console.log("=".repeat(72));
console.log("MONTE CARLO TEXT GATE");
console.log("=".repeat(72));
const V0 = await load();
const f0 = findings(V0);
check(f0.length === 0, "the Monte Carlo tab's notes, ranges, results and the Overview's box say what the ranges and results are", f0.slice(0, 8).join("\n          "));
const o0 = wantOutside(CASES[0].p, V0.MC_RANGE_DEFAULTS, V0.MC_PARAMS);
check(seen.many && seen.one && seen.none, "the sets give several inputs outside, one, and none",
  `the default design against the tab's ranges: ${andList(o0) || "none"}`);
check(CASES.some((c) => c.runs.some((R) => R.feasible)) && CASES.some((c) => c.runs.some((R) => !R.feasible)), "the results include feasible and infeasible designs",
  CASES.map((c) => `${c.name}: ${c.runs.filter((R) => R.feasible).length} of ${c.runs.length} feasible`).join("; "));

const MUTANTS = [
  ["a note written in again", /the note for Lift\/Drag L\/D is not/, [{ file: MCT, from: "{mcNote(key,r)}", to: '{key==="LD"?"±18 % about the midpoint":mcNote(key,r)}' }]],
  ["the note's half-width taken as the full width", /the note for Battery SED is not/, [{ file: LIB, from: "Math.round((hi - lo) / 2 / mid * 100)", to: "Math.round((hi - lo) / mid * 100)" }]],
  ["the rotor note not rounded as App.jsx rounds", /the note for No\. Rotors is not "even counts, 6 to 10"/, [{ file: LIB, from: "export const evenRotors = (x) => Math.round(x / 2) * 2;", to: "export const evenRotors = (x) => Math.round(x);" }]],
  ["App.jsx rounds a drawn rotor count to a whole number", /does not round the drawn rotor count/, [{ file: APP, from: "nPropHover: Math.round(sampleParam(mcRanges.nPropHover)/2)*2", to: "nPropHover: Math.round(sampleParam(mcRanges.nPropHover))" }]],
  ["App.jsx's σ a quarter of the range", /sampler is not the one the tab describes/, [{ file: APP, from: "const sigma=(max-min)/6;", to: "const sigma=(max-min)/4;" }]],
  ["App.jsx draws an input the tab does not list", /App\.jsx draws nPropHover; the tab does not list it/, [{ file: LIB, from: '  { key: "nPropHover", label: "No. Rotors",     unit: "",      name: "rotor count" },\n', to: "" }]],
  ["the literature line back", /still says "(confidence intervals|Sripad|Ng & Willcox)"/, [{ file: MCT, from: "the spread of the results over the ranges set below, not a confidence interval.", to: "giving confidence intervals instead of single-point estimates. Based on literature uncertainty bounds from <em>Raymer, Ng &amp; Willcox (MIT), and Sripad &amp; Viswanathan</em>." }]],
  ["the ranges called sourced again", /does not call the ranges this tool's assumptions/, [{ file: MCT, from: "These ranges are this tool's assumptions, with no source found for any of them, and they are fixed: none is set from this design.", to: "Ranges are based on peer-reviewed eVTOL uncertainty literature." }]],
  ["no input reported outside its range", /the outside sentence is not/, [{ file: LIB, from: "(v >= lo && v <= hi)) return [];", to: "true) return [];" }]],
  ["the P95 sentence back to technology combinations", /the P95 sentence is not/, [{ file: MCT, from: "under the ranges set above.", to: "covers 95% of the sampled technology combinations, under the uncertainty ranges set above." }]],
  ["the feasible sentence back to all constraints", /the feasible rate is not/, [{ file: MCT, from: "of them pass the checks the status bar's FEASIBLE needs.", to: "of designs pass all constraints." }]],
  ["the feasible rate from another flag", /the feasible rate is not/, [{ file: STATS, from: "A.feasible.push(Rs.feasible ? 1 : 0);", to: "A.feasible.push(Rs.r2Converged !== false ? 1 : 0);" }]],
  ["the no-result bounds back in kg", /the no-result sentence is not/, [{ file: MCT, from: "between {U.mass(500)} and {U.mass(6000)} {U.massU}, so", to: "between 500 and 6000 kg, so" }]],
  ["the Overview's footer back", /the Overview's box does not say/, [{ file: OVT, from: "The large figure is this design's. Below it, the spread of the last Monte Carlo run over the fixed ranges on its tab: they are not set from this design, so the spread is not this design's uncertainty.", to: "Run Monte Carlo (Tab 9) to update these bands. Current nominal is the deterministic point estimate." }]],
];
console.log("\n── MUTANTS (each must fail for its own reason) " + "─".repeat(25));
for (const [name, why, mutate] of MUTANTS) {
  let f;
  try { f = findings(await load(mutate), mutate); }
  catch (e) { check(false, `mutant ran: ${name}`, String(e.message).slice(0, 200)); continue; }
  check(f.some((x) => why.test(x)), `mutant caught: ${name}`, f.find((x) => why.test(x)) ?? `not for its reason: ${f[0] ?? "no finding"}`);
}

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("MONTE CARLO TEXT GATE FAILED"); process.exit(1); }
console.log("MONTE CARLO TEXT GATE PASSED");
