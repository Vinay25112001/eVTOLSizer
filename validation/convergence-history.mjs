/* =====================================================================
   CONVERGENCE HISTORY GATE (F-G11, N-105, N-106, N-107, CHG-032)
   =====================================================================
   A pass of the sizing loop takes a mass and gives a mass, an energy and
   the difference between the two masses. The history kept the mass it
   gave with the NEXT pass's energy and difference, so every bar stood one
   iteration early and the pass that met the tolerance had neither. The
   next pass is not given the mass this one gave (the solver takes a secant
   or a relaxed step), so the bar was not the step drawn beside it either.

   The tab's chart of it was in kilograms with a tooltip in pounds; it
   called the last mass of a run that does not close "Converged", and told
   every such run that it had hit the 600-iteration cap, at 4 iterations;
   and it named a cause for the difference between the two rounds that
   nothing had computed.

   1. The history, on designs that close and designs that do not, with
      each solver: row 0 is Round 1's mass; row k is pass k. Pass k is
      known independently: the same design sized at a looser tolerance
      stops at some pass k, and its mass and energy are that pass's.
   2. The residual: with the fixed-point solver the mass a pass is given is
      the mass the one before gave, so the bar is the step drawn. On every
      solver the last bar of a run that closed is the first below the
      tolerance as applied.
   3. The tab, in SI and imperial: what the charts and the texts say, read
      from the rendered tab, against the run.

   Fourteen source mutants, each must be caught.

   Run:  node validation/convergence-history.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { switchLayout } from "../src/lib/layout-switch.js";
import { runSizing as sizeForSwitch } from "../src/engine.js";   // picks the inputs only; every run below is V's

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const KG_LB = 2.2046226218487757;

const TMP = mkdtempSync(join(ROOT, "node_modules", ".convergence-history-"));
/* Recharts as a recorder: each part renders as an element that carries its props. */
const RC = join(TMP, "recharts.jsx");
{
  const names = new Set();
  for (const f of ["src/tabs/ConvergenceTab.jsx", "src/tabs/OverviewTab.jsx", "src/ui/primitives.jsx", "src/ui/axis-ticks.js"])
    for (const m of readFileSync(join(ROOT, f), "utf8").matchAll(/import\s*\{([^}]*)\}\s*from\s*"recharts"/g))
      m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => names.add(n));
  writeFileSync(RC, `import React from "react";
const rec = (n) => ({ children, data, ...p }) => { (globalThis.__RC ||= []).push({ n, data, p }); return React.createElement("i", { "data-rc": n }, typeof children === "function" ? null : children); };
${[...names].map((n) => `export const ${n} = rec(${JSON.stringify(n)});`).join("\n")}\n`);
}
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { runSizing } from ${src("src/engine.js")};`,
    `export { ConvergenceTab } from ${src("src/tabs/ConvergenceTab.jsx")};`,
    `export { OverviewTab } from ${src("src/tabs/OverviewTab.jsx")};`,
    `export { makeUnits } from ${src("src/lib/display-units.js")};`,
    `export { SC } from ${src("src/lib/theme.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server"], alias: { recharts: RC },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = mutate.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          const n = m.n || 1;
          if (s.split(m.from).length !== n + 1) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== mutate.length) throw new Error("a mutant's file was not bundled");
  return import(pathToFileURL(outfile).href);
}

globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} };
/* A whole input set (marked, so a spread of it stays whole) is sized as it stands: the default's spread under it
   would put back what the layout switch removes. */
const WHOLE = Symbol("a whole input set");
const INPUTS = (q) => engineInputs(q[WHOLE] ? q : { ...DEFAULT_PARAMS, ...q });
/* THE MULTICOPTER AS THE APP MAKES IT (CHG-144). This row was the default hybrid's inputs with only the layout key
   changed: twelve fixed 2.37 m rotors at 67 m/s. Once the multicopter flies the cruise its own rotors predict, that
   aircraft does not close (five passes to the mass ceiling), so the row stopped being what it was here for, a
   multicopter that closes slowly. The app's own switch gives the multicopter it hands over. */
const MULTI = { ...switchLayout(DEFAULT_PARAMS, "multicopter", sizeForSwitch).next, [WHOLE]: true };
const CASES = [
  ["default", {}], ["default, fixed-point solver", { solver: "fixed-point" }],
  ["fraction weights (the secant at work)", { weightModel: "fraction" }], ["multicopter", MULTI],
  ["tiltrotor, loose tolerance", { configType: "tiltrotor", convTolExp: -3 }],
  ["does not close, 4 passes", { sedCell: 150, range: 150 }], ["does not close, 31 passes", { payload: 1000 }],   // CHG-063: 900 kg now closes (6,272.78 kg)
];

/* ── 1 and 2 ─────────────────────────────────────────────────────────── */
function historyFindings(V, name, q) {
  const out = [], R = V.runSizing(INPUTS(q)), d = R.convData, N = R.itersR2;
  const eps = 10 ** (q.convTolExp ?? DEFAULT_PARAMS.convTolExp);
  if (d.length !== N + 1) out.push(`${d.length} rows for ${N} passes`);
  if (Math.abs(d[0].MTOW - R.MTOW1) > 0.051) out.push(`row 0 is ${d[0].MTOW}, Round 1 gave ${R.MTOW1}`);
  if (d[0].Energy != null || d[0].residual != null || d[0].logResidual != null) out.push("row 0 has an energy or a residual before any pass");
  d.forEach((r, i) => {
    if (r.iter !== i) out.push(`row ${i} says ${r.iter}`);
    if (!i) return;
    if (!(r.Energy > 0) || !(r.residual >= 0)) out.push(`pass ${i} has no energy or no residual`);
    else if (r.residual > 0 && Math.abs(r.logResidual - Math.log10(r.residual)) > 6e-5) out.push(`pass ${i}: log ${r.logResidual} of ${r.residual}`);
  });
  if (out.length) return out;
  if (Math.abs(d[1].residual - Math.abs(d[1].MTOW - d[0].MTOW)) > 0.11) out.push(`pass 1 was given Round 1's mass and moved it ${Math.abs(d[1].MTOW - d[0].MTOW).toFixed(1)} kg, its bar is ${d[1].residual.toFixed(1)}`);
  if (q.solver === "fixed-point") for (let i = 1; i <= N; i++)
    if (Math.abs(d[i].residual - Math.abs(d[i].MTOW - d[i - 1].MTOW)) > 0.11) { out.push(`pass ${i} moved ${Math.abs(d[i].MTOW - d[i - 1].MTOW).toFixed(2)} kg, its bar is ${d[i].residual.toFixed(2)}`); break; }
  /* the tolerance as applied is 0.01·W·eps on the mass the pass was given */
  const given = (r) => [r.MTOW - r.residual, r.MTOW + r.residual];
  for (let i = 1; i < N; i++) if (d[i].residual < 0.01 * eps * Math.min(...given(d[i])) * 0.99) { out.push(`pass ${i} met the tolerance and the loop went on`); break; }
  if (R.r2Converged && !(d[N].residual < 0.01 * eps * Math.max(...given(d[N])) * 1.01)) out.push(`the last bar, ${d[N].residual}, is not below the tolerance`);
  if (R.r2Converged && Math.abs(d[N].Energy - R.Etot) > 2e-3) out.push(`the last energy is ${d[N].Energy}, the design's ${R.Etot}`);
  return out;
}
/* A run stopped earlier by a looser tolerance: its result is that pass's. Round 1
   stops earlier too and starts Round 2 a little off, so the row must be nearer to
   the stopped run than its neighbours are. */
function truncatedFindings(V, name, q) {
  const out = [], full = V.runSizing(INPUTS({ ...q, convTolExp: -10 }));
  let tested = 0;
  for (const e of [-1, -2, -3]) {
    const r = V.runSizing(INPUTS({ ...q, convTolExp: e })), k = r.itersR2, d = full.convData;
    if (!r.r2Converged || !d[k + 1] || !d[k - 1]) continue;
    for (const [w, key, own] of [["mass", "MTOW", r.MTOW], ["energy", "Energy", r.Etot]]) {
      const at = Math.abs(d[k][key] - own), step = Math.min(...[d[k - 1], d[k + 1]].map((n) => n[key] == null ? Infinity : Math.abs(n[key] - own)));
      if (step < (key === "MTOW" ? 0.4 : 0.02)) continue;      // the history is flat there: the neighbours cannot be told apart
      tested++;
      if (!(at < 0.5 * step)) out.push(`sized to ${k} passes the ${w} is ${own}; row ${k} says ${d[k][key]}, a neighbour is ${step.toFixed(3)} off`);
    }
  }
  if (tested < 2) out.push("no pass could be told apart from its neighbours");
  return out;
}

/* ── 3: the tab ──────────────────────────────────────────────────────── */
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
function tabOf(V, q, imperial) {
  const params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q)), U = V.makeUnits(imperial);
  globalThis.__RC = [];
  const ctx = { SR, U, params, set: () => () => {}, tab: 8, customAFData: null, TTP: {}, SC: V.SC };
  const html = renderToStaticMarkup(React.createElement(V.ConvergenceTab, ctx));
  return { SR, U, html, t: text(html), rc: globalThis.__RC };
}
const num = (s) => Number(String(s).replace(/,/g, ""));
function tabFindings(V, name, q, imperial) {
  const out = [], { SR, U, t, rc } = tabOf(V, q, imperial);
  const K = imperial ? KG_LB : 1, u = imperial ? "lb" : "kg", closed = SR.r2Converged && !SR.r2Diverged;
  const N = SR.itersR2, tolU = `${(SR.tol * K).toExponential(1)} ${u}`;
  const bars = rc.filter((r) => r.n === "ComposedChart").map((r) => r.data).find((d) => d?.[0]?.logResidual != null);
  if (!bars) return ["no residual chart"];
  if (bars.length !== N || bars[0].iter !== 1 || bars[N - 1]?.iter !== N) out.push(`${bars.length} bars from ${bars[0].iter} for ${N} passes`);
  for (const b of bars) if (Math.abs(b.logResidual - Math.log10(SR.convData[b.iter].residual * K)) > 1.5e-4) { out.push(`bar ${b.iter} is ${b.logResidual}, the difference is 10^${Math.log10(SR.convData[b.iter].residual * K).toFixed(4)} ${u}`); break; }
  const lines = rc.filter((r) => r.n === "ReferenceLine").map((r) => r.p);
  const thr = lines.find((l) => l.label?.value === "0.01·W·ε");
  if (!thr || Math.abs(thr.y - Math.log10(SR.tol * K)) > 1e-4) out.push(`the threshold is drawn at ${thr?.y}, it is ${Math.log10(SR.tol * K).toFixed(4)} in ${u}`);
  if (closed && !(bars[N - 1]?.logResidual < thr?.y + 2e-4)) out.push("no bar is below the threshold on a run that closed");
  const yTitles = rc.filter((r) => r.n === "YAxis").map((r) => r.p.label?.value);
  if (!yTitles.includes(`log₁₀(|ΔW₀| ${u})`)) out.push(`the residual axis is titled ${yTitles.find((s) => /ΔW/.test(s || ""))}`);
  const tip = rc.filter((r) => r.n === "Tooltip").map((r) => r.p.formatter).map((f) => { try { return f(-1, "n")[0]; } catch { return ""; } }).find((s) => /^10\^/.test(s));
  if (tip !== `10^-1.00 ${u}`) out.push(`the residual tooltip says ${tip}`);
  if (!t.includes(`threshold 0.01·W·ε = ${tolU}`)) out.push(`the threshold is not stated as ${tolU}`);
  if (/ kg\b/.test(t) && imperial) out.push(`kilograms in the imperial tab: ${t.match(/.{40} kg\b.{10}/)?.[0]}`);
  const mLine = lines.find((l) => /MTOW|onverged|last mass/.test(l.label?.value || "") && String(l.label.value).includes(u));
  const eLine = lines.filter((l) => l.y === SR.Etot)[0];
  const said = (s) => t.includes(s) || lines.some((l) => String(l.label?.value || "").includes(s));
  const mText = U.mass(SR.MTOW);
  if (closed) {
    if (!t.includes("✓ converged") || !t.includes("Converged MTOW")) out.push("a run that closed is not called converged");
    if (!lines.some((l) => l.label?.value === `Converged: ${mText} ${u}`)) out.push("the converged mass is not labelled");
    if (eLine?.label?.value !== "Converged") out.push("the converged energy is not labelled");
    if (/mass ceiling|iteration cap|not converged|did not converge/i.test(t)) out.push("a run that closed is said not to");
    const pct = ((SR.MTOW / SR.MTOW1 - 1) * 100).toFixed(1);
    if (!t.replace(/\s+/g, " ").includes(`${pct}% from it`)) out.push("the difference between the rounds is not stated");
    if (/driven by|due to|because of/.test((t.match(/Round 1 gives.{0,220}/) || [""])[0])) out.push("a cause is named for the difference between the rounds");
  } else {
    const bad = t.match(/✓ converged|Converged MTOW|Final Converged|converges to/) || lines.map((l) => l.label?.value).find((v) => /^Converged/.test(v || ""));
    if (bad) out.push(`a run that did not close is called converged: ${bad}`);
    if (!/Last MTOW, not converged/.test(t) || !/Not Converged, Not a Result/.test(t)) out.push("a run that did not close is not said to");
    if (!lines.some((l) => l.label?.value === `Not converged, last mass: ${mText} ${u}` && l.stroke === V.SC.red)) out.push("the last mass is not labelled as one");
    if (eLine?.label?.value !== "Not converged, last pass") out.push("the last pass's energy is labelled as a result");
    if (SR.mtowCeilingHit) {
      const c = `${U.mass(SR.mtowCeilingKg)} ${u} mass ceiling`;
      if (!said(c)) out.push(`the ceiling that stopped it is not stated (${c})`);
      if (/600/.test(t)) out.push("the 600-iteration cap is named on a run that never reached it");
      if (!t.includes(`after ${N} iterations`)) out.push(`the ${N} iterations are not stated`);
    }
  }
  return out;
}
/* the cap, which no design here reaches: the run with the loop's own flags of one that did */
function capFindings(V) {
  const { ConvergenceTab } = V, SR = { ...V.runSizing(INPUTS({})), r2Converged: false, r2Diverged: true, mtowCeilingHit: false, itersR2: 600 };
  globalThis.__RC = [];
  const t = text(renderToStaticMarkup(React.createElement(ConvergenceTab, { SR, U: V.makeUnits(false), params: DEFAULT_PARAMS, set: () => () => {}, tab: 8, customAFData: null, TTP: {}, SC: V.SC })));
  return /hit the 600-iteration cap after 600 iterations/.test(t) && !/mass ceiling/.test(t) ? [] : ["a run that did reach the cap is not told so"];
}
function overviewFindings(V) {
  const src = readFileSync(join(ROOT, "src/tabs/OverviewTab.jsx"), "utf8");
  return /title=\{SR\.r2Converged!==false&&!SR\.r2Diverged\?"Mission Timeline — Final Converged Values":"Mission Timeline — Not Converged, Not a Result"\}/.test(src) ? [] : ["the mission timeline's title does not read the run"];
}

const V0 = await load();
console.log("CONVERGENCE HISTORY GATE\n" + "=".repeat(84));
const runs = CASES.map(([n, q]) => V0.runSizing(INPUTS(q)));
check(runs.filter((r) => r.r2Converged).length === 5 && runs.filter((r) => r.r2Diverged && r.mtowCeilingHit).length === 2,
  `${CASES.length} designs: five close, two stop at the mass ceiling`, runs.map((r, i) => `${CASES[i][0]}: ${r.itersR2} passes`).join("; "));
check(runs.some((r) => r.solverSecantSteps > 0), "the secant takes steps on at least one of them", runs.map((r) => r.solverSecantSteps).join(", "));
for (const [n, q] of CASES) {
  const f = historyFindings(V0, n, q);
  check(!f.length, `${n}: row 0 is Round 1's mass and row k is pass k, to the tolerance as applied`, f.slice(0, 3).join(" | "));
}
for (const [n, q] of CASES.slice(0, 4)) {
  const f = truncatedFindings(V0, n, q);
  check(!f.length, `${n}: row k is the same design sized to k passes`, f.slice(0, 3).join(" | "));
}
for (const imp of [false, true]) for (const [n, q] of CASES) {
  const f = tabFindings(V0, n, q, imp);
  check(!f.length, `${n}, ${imp ? "imperial" : "SI"}: the tab says what the run did, in its unit`, f.slice(0, 3).join(" | "));
}
check(!capFindings(V0).length, "a run that did reach the cap is told so");
check(!overviewFindings(V0).length, "the mission timeline does not call an unclosed run's values converged");

console.log("-".repeat(84));
const ENG = "src/engine.js", TAB = "src/tabs/ConvergenceTab.jsx";
const MUTANTS = [
  ["the residual of the next pass (the old history)", ENG, "    residual: residualH[i-1]!=null ? residualH[i-1] : null,", "    residual: residualH[i]!=null ? residualH[i] : null,"],
  ["its logarithm of the next pass (the old history)", ENG, "(residualH[i-1]!=null && residualH[i-1]>0) ? +Math.log10(residualH[i-1])", "(residualH[i]!=null && residualH[i]>0) ? +Math.log10(residualH[i])"],
  ["the energy of the next pass (the old history)", ENG, "Energy:energyH[i-1]||null", "Energy:energyH[i]||null"],
  ["the energy of the pass before", ENG, "Energy:energyH[i-1]||null", "Energy:energyH[i-2]||null"],
  ["the mass a pass was given instead of the one it gave", ENG, "mtowH.push(+mn.toFixed(2));", "mtowH.push(+MTOW.toFixed(2));"],
  ["the tolerance taken on a fixed mass", ENG, "if(residual<tolFor(MTOW)){", "if(residual<30*tolFor(MTOW)){"],
  ["the bars in kilograms under pounds", TAB, "+(d.logResidual + Math.log10(U.massK)).toFixed(4)", "d.logResidual"],
  ["the threshold in kilograms under pounds", TAB, "+Math.log10(SR.tol*U.massK).toFixed(4)", "+Math.log10(SR.tol).toFixed(4)"],
  ["the threshold's text in kilograms (the old text)", TAB, "`${(SR.tol * U.massK).toExponential(1)} ${U.massU}`", "`${SR.tol.toExponential(1)} kg`"],
  ["the axis titled in kilograms (the old title)", TAB, "`log₁₀(|ΔW₀| ${U.massU})`", "`log₁₀(|ΔW₀| kg)`"],
  ["every run that did not close at the 600 cap (the old text)", TAB, "closed ? \"\" : SR.mtowCeilingHit", "closed ? \"\" : false"],
  ["every run called converged (the old labels)", TAB, "const closed = SR.r2Converged !== false && !SR.r2Diverged;", "const closed = true;"],
  ["a cause named for the difference between the rounds (the old text)", TAB, "%</span> from it.</>", "%</span> from it, driven by peak hover power sizing.</>"],
  ["the residual chart without the last pass", TAB, "const residuals = SR.convData.filter((d) => d.logResidual != null)", "const residuals = SR.convData.slice(0, -1).filter((d) => d.logResidual != null)"],
];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const f = file === ENG
      ? [...CASES.slice(0, 5).flatMap(([n, q]) => historyFindings(V, n, q)), ...CASES.slice(0, 3).flatMap(([n, q]) => truncatedFindings(V, n, q))]
      : [...[false, true].flatMap((imp) => [CASES[0], CASES[5]].flatMap(([n, q]) => tabFindings(V, n, q, imp))), ...capFindings(V)];
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("CONVERGENCE HISTORY GATE FAILED"); process.exit(1); }
console.log("CONVERGENCE HISTORY GATE PASSED");
