/* =====================================================================
   THE NOISE PAGES SHOW THE ENGINE'S NUMBERS, AND NO VERDICT
   =====================================================================
   The Noise tab and the report's D10 each worked parts of the model out
   again and got other answers: the level against distance with 1.8 dB/km
   where the engine's rate follows the blade-passing frequency, the ten
   harmonics at 1 m under a label that said 150 m, a method list without the
   ground term, the absorption and the rotor interaction, the report's
   vortex line with a constant ten times the engine's, "25 ft" for 25 m, and
   "−2.75 dBA per extra blade" where one more blade raises the engine's
   level by 1.3 to 6.8. Both judged the level by 65 and 75 dBA under the
   names of EASA and the FAA, which publish no limit in this quantity.

   Held here, against the engine and never through lib/noise-view.js:
     1. the distance law at every distance and contour the engine reports,
        and the curve with the ground term's step
     2. the harmonics at 150 m, and the parts of the level at 1 m
     3. the tab in both unit systems: each level beside its own distance,
        the charts' data, the axes
     4. the report in both unit systems: the tables, the curve of figure 8
        read back off its own ticks, the constants as the engine uses them
     5. neither page names a limit, a target or an accuracy; both state
        what the audit found
   Source mutants.

   Run:  node validation/noise-view.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".noise-view-"));
/* Recharts as a recorder: each part renders as an element that carries its props. */
const RC = join(TMP, "recharts.jsx");
{
  const names = new Set();
  for (const f of ["src/tabs/NoiseTab.jsx", "src/ui/primitives.jsx", "src/ui/axis-ticks.js", "src/export/report.js", "src/export/report-derivations.js"])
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
    `export { NoiseTab } from ${src("src/tabs/NoiseTab.jsx")};`,
    `export { generateReport } from ${src("src/export/report.js")};`,
    `export { propagationCurve, harmonicsAt150, levelParts, levelAt } from ${src("src/lib/noise-view.js")};`,
    `export { makeUnits } from ${src("src/lib/display-units.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }), __APP_VERSION__: '"test"' },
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
const INPUTS = (q) => engineInputs({ ...DEFAULT_PARAMS, ...q });
const CASES = [
  ["default", {}], ["lift and cruise", { configType: "liftcruise" }], ["hybrid pusher", { configType: "hybridPusher" }],
  ["tiltrotor", { configType: "tiltrotor" }], ["multicopter", { configType: "multicopter" }], ["side by side", { configType: "sideBySide" }],
  ["five blades, 190 m/s", { nBlades: 5, tipSpeed: 190 }], ["a hot day", { deltaISA: 30 }],
];
const FT = 3.280839895013123;
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");

/* engine/noise.js, transcribed: spherical spreading, one absorption rate, +2.5 dB beyond 10 m */
const RATE = (SR) => 1.5 + 0.5 * Math.log10(Math.max((SR.BPF * 3.5) / 100, 1));
const LAW = (SR, r, g = r > 10) => SR.dBA_1m - 20 * Math.log10(r) - (RATE(SR) / 1000) * r + (g ? 2.5 : 0);
const AT = [25, 50, 100, 150, 300, 500];

/* ── 1 and 2 ─────────────────────────────────────────────────────────── */
function lawFindings(V, SR) {
  const out = [];
  for (const r of AT) if (Math.abs(V.levelAt(SR, r) - SR[`dBA_${r}m`]) > 0.056) out.push(`at ${r} m: ${V.levelAt(SR, r).toFixed(3)}, the engine ${SR[`dBA_${r}m`]}`);
  for (const L of [55, 65, 70, 75]) {
    const r = SR[`dist_${L}dBA`], lo = V.levelAt(SR, r + 0.8, r > 10), hi = V.levelAt(SR, Math.max(1, r - 0.8), r > 10);
    if (r > 14 && !(lo <= L + 0.02 && L - 0.02 <= hi)) out.push(`the ${L} dBA contour is at ${r} m, where the curve runs from ${hi.toFixed(2)} to ${lo.toFixed(2)}`);
  }
  const c = V.propagationCurve(SR);
  for (const q of c.filter((q) => q.r !== 10)) if (Math.abs(q.dBA - LAW(SR, q.r)) > 0.051) out.push(`the curve at ${q.r} m is ${q.dBA}, the engine's law ${LAW(SR, q.r).toFixed(2)}`);
  for (const q of c) if (AT.includes(q.r) && Math.abs(q.dBA - SR[`dBA_${q.r}m`]) > 0.11) out.push(`the curve at ${q.r} m is ${q.dBA}, the engine's ${SR[`dBA_${q.r}m`]}`);
  const ten = c.filter((q) => q.r === 10).map((q) => q.dBA);
  if (ten.length !== 2 || Math.abs(ten[0] - LAW(SR, 10, false)) > 0.051 || Math.abs(ten[1] - LAW(SR, 10, true)) > 0.051) out.push(`the ground step at 10 m is ${ten.join(" to ")}`);
  if (c[0].r !== 1 || c[c.length - 1].r !== 500 || c.some((q, i) => i && q.r < c[i - 1].r)) out.push("the curve does not run from 1 to 500 m");
  return out;
}
function partFindings(V, SR) {
  const out = [], h = V.harmonicsAt150(SR);
  if (h.length !== SR.bpfHarmonics.length) out.push(`${h.length} harmonics of ${SR.bpfHarmonics.length}`);
  SR.bpfHarmonics.forEach((b, i) => {
    const want = b.SPL - (SR.dBA_1m - SR.dBA_150m);
    if (!h[i] || Math.abs(h[i].dBA - want) > 0.051 || h[i].freq !== b.freq || h[i].harmonic !== b.harmonic) out.push(`harmonic ${b.harmonic} at 150 m is ${h[i]?.dBA}, not ${want.toFixed(1)}`);
  });
  const c = SR.noiseComponents, E = (...v) => 10 * Math.log10(v.reduce((a, b) => a + 10 ** (b / 10), 0));
  /* the parts are of one rotor, and the harmonics of all of them: the same total both ways */
  if (Math.abs(E(c.tonal, c.broadband, c.vortex) - c.singleRotor) > 0.11) out.push("the engine's own parts do not sum to its rotor");
  if (Math.abs(E(...SR.bpfHarmonics.map((b) => b.SPL)) - (c.tonal + SR.dBA_1m - c.singleRotor)) > 0.16) out.push("the engine's harmonics do not sum to its tonal level");
  const want = [c.tonal, c.broadband, c.vortex, c.singleRotor].map((v) => `${v.toFixed(1)} dBA`);
  const inter = SR.dBA_1m - c.singleRotor;
  want.push(`${inter < 0 ? "−" : "+"}${Math.abs(inter).toFixed(1)} dB`, `${SR.dBA_1m.toFixed(1)} dBA`);
  const got = V.levelParts(SR).map((p) => p.shown);
  if (got.join("|") !== want.join("|")) out.push(`the parts are ${got.join(", ")}, the engine's ${want.join(", ")}`);
  return out;
}

/* ── 3: the tab ──────────────────────────────────────────────────────── */
/* Words that make a level into a verdict, or a fit into an accuracy. */
const VERDICT = /EASA UAM|EASA limit|UAM limit|UAM target|FAA op|FAA ref|FAA advisory|operational limit|annoyance|hearing|residential|helipad|setback|community \)|near-quiet|Meets target|Above target|±\s*\d+\s*dB|per extra blade|per 1%|[≤<]\s*65 dBA|compliance checker|Measured:|matches/i;
function tabFindings(V, q, imperial) {
  const out = [], params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q)), U = V.makeUnits(imperial);
  const K = imperial ? FT : 1, u = imperial ? "ft" : "m", d = (m) => `${(m * K).toFixed(imperial ? 0 : 0)}`;
  globalThis.__RC = [];
  const html = renderToStaticMarkup(React.createElement(V.NoiseTab, { SR, U, params, darkMode: true, TTP: {}, tab: 11 }));
  const t = text(html), rc = globalThis.__RC;
  /* a distance as the page prints it, read back in metres */
  const spans = [...html.matchAll(/<span[^>]*>([\d.,]+) (m|ft)<\/span>.*?<span[^>]*>(-?[\d.]+) dBA<\/span>/g)].map((m) => ({ m: Number(m[1].replace(/,/g, "")) / K, u: m[2], dBA: Number(m[3]) }));
  for (const r of [1, ...AT]) {
    const row = spans.find((s) => Math.abs(s.m - r) < 0.02 * r + (imperial ? 0.2 : 0));
    if (!row || row.u !== u || Math.abs(row.dBA - SR[`dBA_${r}m`]) > 0.051) out.push(`the level at ${d(r)} ${u} is shown as ${row ? `${row.dBA} at ${row.m.toFixed(1)} m` : "nothing"}, the engine has ${SR[`dBA_${r}m`]}`);
  }
  for (const L of [55, 65, 70, 75]) {
    const m = html.match(new RegExp(`>${L} dBA</span><span[^>]*>([\\d.,]+) (m|ft)</span>`));
    if (!m || m[2] !== u || Math.abs(Number(m[1].replace(/,/g, "")) / K - SR[`dist_${L}dBA`]) > 0.51) out.push(`the ${L} dBA distance is shown as ${m?.[1]} ${m?.[2]}, the engine has ${SR[`dist_${L}dBA`]} m`);
  }
  const line = rc.find((r) => r.n === "LineChart")?.data ?? [];
  for (const r of line) if (r.r !== 10 && Math.abs(r.dBA - LAW(SR, r.r)) > 0.051) out.push(`the chart at ${r.r} m draws ${r.dBA}, the engine's law gives ${LAW(SR, r.r).toFixed(1)}`);
  if (line.length < 10) out.push("the level chart has no data");
  if (rc.find((r) => r.n === "Line")?.p.type !== "linear") out.push("the level line is smoothed, which rounds off the ground step");
  const refs = rc.filter((r) => r.n === "ReferenceLine").map((r) => r.p);
  if (refs.map((r) => r.y).join() !== "55,65,70,75") out.push(`the level lines are at ${refs.map((r) => r.y).join()}`);
  if (refs.some((r) => r.label?.value !== `${r.y} dBA contour`)) out.push(`a level line is called ${refs.map((r) => r.label?.value).find((v) => !/^\d+ dBA contour$/.test(v))}`);
  if (new Set(refs.map((r) => r.stroke)).size !== 1) out.push("the level lines are coloured by a verdict");
  const bars = rc.find((r) => r.n === "BarChart")?.data ?? [];
  SR.bpfHarmonics.forEach((b, i) => { if (!bars[i] || Math.abs(bars[i].dBA - (b.SPL + SR.dBA_150m - SR.dBA_1m)) > 0.051) out.push(`bar ${b.harmonic} is ${bars[i]?.dBA}, the level at 150 m is ${(b.SPL + SR.dBA_150m - SR.dBA_1m).toFixed(1)}`); });
  if (!new RegExp(`Tonal Harmonics at 1[45]?\\d*(?:\\.\\d+)? ?${imperial ? "" : "m"}`).test(t) && !/Tonal Harmonics at 4\d\d/.test(t)) out.push("the harmonics' title does not say where");
  const cell = rc.filter((r) => r.n === "Cell");
  if (cell.length) out.push("the harmonics are coloured by a verdict");
  const said = (s) => t.includes(s);
  if (!said(`a = 1.5 + 0.5·log₁₀(3.5·BPF/100) = ${RATE(SR).toFixed(2)} dB/km`)) out.push("the absorption rate is not the engine's");
  if (!said(`k₂ = ${(1.206e-2 * Math.sqrt(4.448 / 47.88) / 0.3048 ** 2).toFixed(6)}`)) out.push("the vortex constant is not the one the engine uses");
  if (!said(`= ${SR.noiseComponents.K_cal} dB`)) out.push("the calibration term is not the engine's");
  for (const s of ["not validated", "F-87 and F-88", "states a limit in this quantity", "computes no EPNL", "below 65 dBA at 100 m from the flight path"]) if (!said(s)) out.push(`the page does not say "${s}"`);
  const bad = t.match(VERDICT); if (bad) out.push(`the page has "${bad[0]}"`);
  if (imperial && /\d m\b/.test(t.replace(/below 65 dBA at 100 m from|L\(1 m\)|beyond 10 m,|one rotor, 1 m|0\.5 to 3\.5 m|r − a·r/g, ""))) out.push(`metres on the imperial page: ${t.replace(/below 65 dBA at 100 m from|L\(1 m\)|beyond 10 m,|one rotor, 1 m|0\.5 to 3\.5 m/g, "").match(/.{30}\d m\b.{10}/)?.[0]}`);
  return out;
}

/* ── 4: the report ───────────────────────────────────────────────────── */
function reportFindings(V, q, imperial) {
  const out = [], params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q));
  const K = imperial ? 3.28084 : 1, u = imperial ? "ft" : "m";
  const html = V.generateReport(params, SR, {}, imperial), a = html.indexOf('id="noisecalc"'), b = html.indexOf("</section>", a);
  if (a < 0) return ["no noise section"];
  const sec = html.slice(a, b), t = text(sec);
  const cells = [...sec.matchAll(/<tr><td[^>]*>([^<]*)<\/td><td[^>]*>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
  const at = (m) => `${m * K < 10 ? +(m * K).toFixed(1) : Math.round(m * K)} ${u}`;
  for (const r of [1, ...AT]) if (!cells.some(([x, y]) => x === at(r) && y === `${SR[`dBA_${r}m`].toFixed(1)} dBA`)) out.push(`no row "${at(r)}" with ${SR[`dBA_${r}m`]} dBA`);
  for (const L of [55, 65, 70, 75]) if (!cells.some(([x, y]) => x === at(SR[`dist_${L}dBA`]) && y === `${L} dBA contour`)) out.push(`no row "${at(SR[`dist_${L}dBA`])}" for ${L} dBA`);
  for (const h of SR.bpfHarmonics) if (!sec.includes(`<tr><td>${h.harmonic}</td><td>${h.freq}</td><td>${h.SPL}</td><td>${+(h.SPL + SR.dBA_150m - SR.dBA_1m).toFixed(1)}</td></tr>`)) out.push(`harmonic ${h.harmonic} is not stated at both distances`);
  for (const k of ["tonal", "broadband", "vortex", "singleRotor"]) if (!t.includes(`${SR.noiseComponents[k].toFixed(1)} dBA`)) out.push(`the ${k} level is not stated`);
  if (!t.includes(`= ${RATE(SR).toFixed(2)} dB/km`)) out.push("the absorption rate is not the engine's");
  if (!sec.includes(`k_2=${(1.206e-2 * Math.sqrt(4.448 / 47.88) / 0.3048 ** 2).toFixed(6)}`)) out.push("the vortex constant is not the one the engine uses");
  if (!sec.includes(`= ${SR.noiseComponents.K_cal.toFixed(2)}`)) out.push("the calibration term is not the engine's");
  for (const s of ["not validated", "F-87 and F-88", "states a limit in this quantity"]) if (!t.includes(s)) out.push(`the section does not say "${s}"`);
  /* figure 8, read back off its own ticks */
  const i = html.indexOf("A-weighted SPL (dBA)</text>"), svg = html.slice(html.lastIndexOf("<svg", i), html.indexOf("</svg>", i));
  const yt = [...svg.matchAll(/<text x="41\.0" y="([\d.]+)"[^>]*>(\d+)<\/text>/g)].map((m) => ({ y: Number(m[1]) - 3, v: Number(m[2]) }));
  const xt = [...svg.matchAll(/<text x="([\d.]+)" y="167\.0"[^>]*>([\d.]+) ?(m|ft)<\/text>/g)].map((m) => ({ x: Number(m[1]), m: Number(m[2]) / K, u: m[3] }));
  const pts = (svg.match(/<polyline points="([^"]*)"/)?.[1] ?? "").split(" ").map((p) => p.split(",").map(Number));
  if (yt.length < 3 || xt.length < 4 || pts.length < 10) return [...out, `figure 8 has ${yt.length} level ticks, ${xt.length} distance ticks and ${pts.length} points`];
  if (xt.some((x) => x.u !== u)) out.push("figure 8's distance ticks are in another unit");
  const [y0, y1] = [yt[0], yt[yt.length - 1]], [x0, x1] = [xt[0], xt[xt.length - 1]];
  let off = 0;
  for (const [x, y] of pts) {
    const r = 10 ** (Math.log10(x0.m) + (x - x0.x) / (x1.x - x0.x) * Math.log10(x1.m / x0.m)), L = y0.v + (y - y0.y) / (y1.y - y0.y) * (y1.v - y0.v);
    const want = Math.abs(r - 10) < 0.3 ? [LAW(SR, 10, false), LAW(SR, 10, true)] : [LAW(SR, r)];
    off = Math.max(off, Math.min(...want.map((w) => Math.abs(L - Math.max(25, w)))));
  }
  if (off > 0.35) out.push(`figure 8 is ${off.toFixed(2)} dB off the engine's level`);
  const steps = pts.filter(([x], k) => k && Math.abs(x - pts[k - 1][0]) < 0.05).length;
  if (steps !== 1) out.push("figure 8 does not draw the ground step");
  const all = text(html).replace(/\s+/g, " ");
  for (const m of all.matchAll(/.{40}(?:EASA limit|EASA UAM|UAM target|EASA 65|[≤<] ?65 dBA|FAA ref|BVI\) Noise|FIX 2\.|Fixed 3-blade|near-quiet|Joby\/Volocopter).{20}/g)) out.push(`the report has "${m[0].trim()}"`);
  if (/Noise at 150 m/.test(all)) out.push("the benchmark table still judges the level");
  if (!/The hover noise model gives .{0,40} It is not validated/.test(all)) out.push("the abstract does not say that the level is not validated");
  return out;
}
/* The provenance record says the same as the pages. */
function recordFindings() {
  const s = readFileSync(join(ROOT, "src/lib/provenance.js"), "utf8"), out = [];
  const keys = ["dBA_1m", "dBA_25m", "dBA_50m", "dBA_100m", "dBA_150m", "dBA_300m", "dBA_500m", "dist_55dBA", "dist_65dBA", "dist_70dBA", "dist_75dBA", "OASPL_total_1m", "bpfHarmonics", "noise_sensitivity", "noiseComponents"];
  for (const k of keys) { const m = s.match(new RegExp(`\\b${k}\\s*:\\s*\\{\\s*status:"(\\w+)"`)); if (m?.[1] !== "unverified") out.push(`${k} is ${m?.[1]}`); }
  if (/EASA 65 dBA verdict|ISO 9613 propagation|AIAA 2022-3036/.test(s)) out.push("a note still has the old claim");
  const ref = readFileSync(join(ROOT, "validation/reference-aircraft.js"), "utf8");
  if (/AIAA 2022-3036/.test(ref) || !/Joby Aviation, 10 May 2022: NASA measured below 65 dBA at 100 m/.test(ref)) out.push("the Joby figure is not credited to the page that states it");
  return out;
}

const V0 = await load();
console.log("NOISE VIEW GATE\n" + "=".repeat(84));
for (const [n, q] of CASES) {
  const SR = V0.runSizing(INPUTS(q));
  const f = [...lawFindings(V0, SR), ...partFindings(V0, SR)];
  check(!f.length, `${n}: the distance law, the contours, the harmonics and the parts are the engine's`, f.slice(0, 3).join(" | ") || `${SR.dBA_1m} dBA at 1 m, ${RATE(SR).toFixed(3)} dB/km`);
}
for (const imp of [false, true]) for (const [n, q] of CASES) {
  const f = tabFindings(V0, q, imp);
  check(!f.length, `${n}, ${imp ? "imperial" : "SI"}: the tab`, f.slice(0, 3).join(" | "));
}
for (const imp of [false, true]) for (const [n, q] of CASES) {
  const f = reportFindings(V0, q, imp);
  check(!f.length, `${n}, ${imp ? "imperial" : "SI"}: the report`, f.slice(0, 3).join(" | "));
}
{ const f = recordFindings(); check(!f.length, "the provenance record and the reference aircraft say the same", f.join(" | ")); }
{
  /* Why the two sensitivities left the page: the engine's answer to one more blade. */
  const r = CASES.slice(0, 6).map(([, q]) => {
    const a = V0.runSizing(INPUTS(q)), b = V0.runSizing(INPUTS({ ...q, nBlades: a.Nbld + 1 }));
    return { said: a.noise_sensitivity.bladeCount_1more, got: b.dBA_1m - a.dBA_1m };
  });
  check(r.every((x) => x.said < -2 && x.got > 1), "one more blade raises the engine's level where its own sensitivity says it falls: not shown", r.map((x) => `${x.said} / +${x.got.toFixed(1)}`).join(", "));
}

console.log("-".repeat(84));
const VIEW = "src/lib/noise-view.js", TAB = "src/tabs/NoiseTab.jsx", REP = "src/export/report.js";
const X = ' ifOverflow="extendDomain"';
const MUTANTS = [
  ["a fixed 1.8 dB/km (the old curves)", VIEW, "1.5 + 0.5 * Math.log10(Math.max((SR.BPF * 3.5) / 100, 1))", "1.8"],
  ["the ground term left out", VIEW, "(ground ? GROUND_TERM.dB : 0)", "0"],
  ["the ground term from 1 m", VIEW, "beyond: 10", "beyond: 0.5"],
  ["10 m drawn once", VIEW, "at(10, false), at(10, true)", "at(10)"],
  ["20 log of the natural logarithm", VIEW, "20 * Math.log10(r)", "20 * Math.log(r)"],
  ["the harmonics at 1 m (the old chart)", VIEW, "+(h.SPL + SR.dBA_150m - SR.dBA_1m).toFixed(1)", "h.SPL"],
  ["the vortex part left out", VIEW, '    { name: "Vortex shedding", shown: one(c.vortex) },\n', ""],
  ["the interaction shown without its sign", VIEW, '${SR.dBA_1m - c.singleRotor < 0 ? "−" : "+"}', ""],
  ["the levels of the next distance", VIEW, "dBA: SR[`dBA_${r}m`]", "dBA: SR[`dBA_${MODEL_DISTANCES[Math.min(6, MODEL_DISTANCES.indexOf(r) + 1)]}m`]"],
  ["the 70 dBA contour left out", VIEW, "[55, 65, 70, 75]", "[55, 65, 75]"],
  ["the status left out of both pages", VIEW, "These levels are not validated and are not for engineering decisions. ", ""],
  ["a limit under EASA's name (the old tab)", TAB, 'sub="in hover, from the source"', 'sub="EASA UAM limit: 65 dBA"'],
  ["a level line under the FAA's name (the old chart)", TAB, "value:`${dBA} dBA contour`", "value:`${dBA} dBA (FAA op.)`"],
  ["the level line smoothed", TAB, 'type="linear"', 'type="monotone"'],
  ["the level lines coloured by 65 dBA (the old chart)", TAB, "<ReferenceLine key={dBA} y={dBA} stroke={SC.muted}", "<ReferenceLine key={dBA} y={dBA} stroke={dBA<=65?SC.green:SC.red}"],
  ["the distances in metres on the imperial tab", TAB, "const dist = (r) => `${U.len(r)} ${U.lenU}`;", "const dist = (r) => `${r} m`;"],
  ["a fixed absorption in the method list", TAB, "= ${rate.toFixed(2)} dB/km", "= 1.80 dB/km"],
  ["an accuracy claimed (the old footer)", TAB, "not a level anybody hears.", "not a level anybody hears. Model accuracy: ±5 dB."],
  ["the report's figure on a law of its own", REP, "propagationCurve(SR).map(q=>({r:q.r,dBA:Math.max(25,q.dBA)}))", "[1,5,10,10,25,50,100,150,200,300,500].map(r=>({r,dBA:SR.dBA_1m-20*Math.log10(r)-18e-3*r+(r>10?2.5:0)}))"],
  ["25 ft for 25 m (the old table)", REP, "...reportedLevels(SR).map(q=>`<tr><td>${at(q.r)}</td>", "...reportedLevels(SR).map(q=>`<tr><td>${q.r} ${R.lenU}</td>"],
  ["the figure's distance ticks in metres (the old figure)", REP, "${at(r)}</text>`;});\n  const dT_f", "${r}m</text>`;});\n  const dT_f"],
  ["the figure's line called a limit (the old figure)", REP, "65 dBA contour</text>", "EASA limit 65 dBA</text>"],
  ["the vortex constant of the published method under the engine's number (the old line)", REP, 'SCHLEGEL_K2_SI.toFixed(6)', '"0.4259"'],
  ["the harmonics at one distance under both headings", REP, "<td>${SR.bpfHarmonics[i].SPL}</td><td>${h.dBA}</td>", "<td>${h.dBA}</td><td>${h.dBA}</td>"],
  ["the calibration term on a fixed base", REP, "(DV.B.pe.noiseKcalBase??12)+5*Math.log10", "15+5*Math.log10"],
  ["the abstract without its caveat", REP, "It is not validated (appendix D10), and no authority states a limit in this quantity.", ""],
];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const some = [CASES[0], CASES[6]];
    const f = [...some.flatMap(([, q]) => [...lawFindings(V, V.runSizing(INPUTS(q))), ...partFindings(V, V.runSizing(INPUTS(q)))]),
      ...[false, true].flatMap((imp) => (file === REP ? [] : some.flatMap(([, q]) => tabFindings(V, q, imp))).concat(file === TAB ? [] : some.flatMap(([, q]) => reportFindings(V, q, imp))))];
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("NOISE VIEW GATE FAILED"); process.exit(1); }
console.log("NOISE VIEW GATE PASSED");
