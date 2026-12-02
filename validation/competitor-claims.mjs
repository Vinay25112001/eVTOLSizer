/* =====================================================================
   COMPETITOR CLAIMS GATE (N-139..N-142; CHG-038)
   =====================================================================
   What the app said about Joby and Archer, against what they and the FAA
   say. Checked 1 December 2026 against the documents themselves:

   - Joby, Form 10-K for 2024 and for 2025: "designed to transport a pilot
     and up to four passengers - or a targeted payload of up to 1,000 pounds
     ... with a target range of up to 100 miles on a single charge." The
     payload-range chart drew a line at 150 km labelled "Joby S4 ~150 km"
     (Joby's 2021 Form S-4/A said 150 MILES, 241 km).
   - Archer, Form 10-K for 2022: "up to 100 miles"; its Forms 10-K for 2023
     and 2025 state no range. The chart drew "Archer Midnight ~100 km".
   - FAA final rules: Joby JAS4-1 "maximum gross takeoff weight of 4,800
     lbs." (89 FR 17230, 8 March 2024); Archer M001 "6,500 lbs." and "fixed
     tricycle landing gear" (89 FR 45944, 24 May 2024).
   - The constraint diagram called its two wing loadings "published"; they
     are back-computed from a reported mass and span at an assumed aspect
     ratio of 9, from masses above the FAA's. It cited "corpus S1482", an
     internal number, for H. L. Silva's 2019 dissertation.
   - The L/D slider quoted "Archer 11.3 · Joby ~16" (no source found); the
     gear note said "Joby and Archer fold or retract"; the design space said
     "This is what Joby & Archer compute with proprietary tools.", and the
     design space tab's intro in App.jsx "what Joby and Archer compute with
     proprietary tools."

   The gate renders the payload-range caption, the constraint diagram and
   the design space panel on three designs in SI and US units, reads
   App.jsx's slider and gear notes, and holds each to its source: the Joby
   line and caption to CONFIG_REFERENCE and the 10-K's 100 miles and
   1,000 lb; the wing loadings and masses to CONFIG_DEFAULTS and
   CONFIG_REFERENCE; the sentence that the FAA's masses are lower to the
   numbers, so it fails when the reference masses are corrected and the
   sentence is not. 13 source mutants.

   Run:  node validation/competitor-claims.mjs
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
import { SC } from "../src/lib/theme.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".competitor-claims-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { PerformanceTab } from ${src("src/tabs/PerformanceTab.jsx")};`,
    `export { ConstraintDiagramTab } from ${src("src/tabs/ConstraintDiagramTab.jsx")};`,
    `export { DesignSpacePanel } from ${src("src/panels/DesignSpacePanel.jsx")};`,
    `export { CONFIG_DEFAULTS, CONFIG_REFERENCE } from ${src("src/engine/configuration.js")};`,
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
/* App.jsx is not rendered here: its notes are read from the source, with a mutant applied to the text. */
const APP = "src/App.jsx";
const appText = (mutate = []) => {
  let s = readFileSync(join(ROOT, APP), "utf8").replace(/\r\n/g, "\n");
  for (const m of mutate.filter((x) => x.file === APP)) {
    if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${APP}: ${m.from}`);
    s = s.split(m.from).join(m.to);
  }
  return s;
};
const srcText = (file, mutate = []) => {
  let s = readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
  for (const m of mutate.filter((x) => x.file === file)) s = s.split(m.from).join(m.to);
  return s;
};

globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} };
const INPUTS = (q) => engineInputs({ ...DEFAULT_PARAMS, ...q });
/* A layout as the app's layout switch sets it (App.jsx), transcribed as validation/rotor-out-view.mjs does. */
const asApp = (key) => {
  const d = CONFIG_DEFAULTS[key], q = DEFAULT_PARAMS;
  const p = { ...q, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? q.vCruise, tipSpeed: d.tipSpeed_ms ?? q.tipSpeed,
    LD: d.LD_target ?? q.LD, etaHov: d.etaHov ?? q.etaHov, ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}),
    ...(d.ewf ? { ewf: d.ewf } : {}), twRatio: Math.max(1.30, oeiThrustMarginFor(key, d.nRotors) ?? 1.30) };
  p.propDiam = solveRotorDiameter(key, p, runSizing, { seedMTOW: runSizing(INPUTS({})).MTOW })?.propDiam ?? p.propDiam;
  return p;
};
const CASES = [
  ["the default design", {}],
  ["the tiltrotor as the app sets it", asApp("tiltrotor")],
  ["the multicopter as the app sets it", asApp("multicopter")],
].map(([name, q]) => { const p = { ...DEFAULT_PARAMS, ...q }; return { name, p, SR: runSizing(engineInputs(p)) }; });

const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const visible = (html) => ent(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const flat = (s) => s.replace(/\s+/g, " ");
const LB = 0.45359237, MI = 1.609344;
/* Withdrawn wording, in any rendered text. */
const GONE = ["~150 km", "~100 km", "Archer Midnight ~", "2023 spec", "Teal reference", "S1482", "corpus S", "de Vries",
  "battery on energy", "published loadings", "proprietary", "Joby & Archer"];
const APP_GONE = ["Archer 11.3", "Joby ~16", "Joby ~1524 · Archer ~1371", "published PER AIRCRAFT", "proprietary", "Joby and Archer compute"];

function findings(V, mutate = []) {
  const out = [], CD = V.CONFIG_DEFAULTS, CR = V.CONFIG_REFERENCE, J = CR.tiltrotor, A = CR.hybrid;
  let wingBlocks = 0;
  /* The reference the Joby line is drawn from is the 10-K's figure. */
  if (!(Math.abs(J.range_km - 100 * MI) <= 0.5)) out.push(`CONFIG_REFERENCE.tiltrotor.range_km ${J.range_km} is not Joby's 100 miles (${(100 * MI).toFixed(1)} km)`);
  if (!(Math.abs(J.payload_kg - 1000 * LB) <= 1)) out.push(`CONFIG_REFERENCE.tiltrotor.payload_kg ${J.payload_kg} is not Joby's 1,000 lb`);
  for (const c of CASES) for (const imp of [false, true]) {
    const U = makeUnits(imp), tag = `${c.name}, ${imp ? "US" : "SI"}:`;
    const perf = visible(renderToStaticMarkup(React.createElement(V.PerformanceTab, { SR: c.SR, params: c.p, U, TTP: {}, tab: 5 })));
    const want = `Blue line: Joby states a target range of up to 100 miles (${U.dist(J.range_km)} ${U.distU}) on a single charge, for an aircraft designed to carry a pilot and up to four passengers or up to 1,000 lb (Form 10-K for 2025).`;
    if (!perf.includes(want)) out.push(`${tag} payload-range caption lacks "${want}": "${perf.match(/Blue (line|reference).{0,160}/)?.[0]}"`);
    if (!perf.includes("No payload is given for that range, so it is a line, not a payload-range curve.")) out.push(`${tag} payload-range caption does not say the Joby figure has no payload`);
    if (!perf.includes("Archer's Forms 10-K since 2023 state no range for Midnight.")) out.push(`${tag} payload-range caption does not say why Archer has no line`);
    const cd = visible(renderToStaticMarkup(React.createElement(V.ConstraintDiagramTab, { SR: c.SR, params: c.p, TTP: {}, U })));
    const cite = "the three reasons given by H. L. Silva, Contributions to Conceptual Design of Electric and Hybrid-electric Aircraft (dissertation, Federal University of Uberlândia, 2019), sec. 3.2.3.4.";
    if (cd.includes("Power loading against wing loading") && !cd.includes(cite)) out.push(`${tag} constraint diagram does not cite Silva (2019) by name: "${cd.match(/reasons given.{0,140}/)?.[0]}"`);
    if (cd.includes("recovered by inverting")) {
      wingBlocks++;
      const wl = `this tool's wing loadings for Archer (${U.wl(CD.hybrid.wingLoadingNm2)} ${U.wlU}) and Joby (${U.wl(CD.tiltrotor.wingLoadingNm2)} ${U.wlU})`;
      if (!cd.includes(wl)) out.push(`${tag} constraint diagram's wing loadings are not CONFIG_DEFAULTS': want "${wl}", has "${cd.match(/wing loadings for Archer.{0,70}/)?.[0]}"`);
      const est = `Neither is a published figure: each is a reported gross mass (${U.mass(A.MTOW_kg)} and ${U.mass(J.MTOW_kg)} ${U.massU}) over the wing area a reported span gives at an assumed aspect ratio of 9`;
      if (!cd.includes(est)) out.push(`${tag} constraint diagram does not say the wing loadings are estimates from CONFIG_REFERENCE's masses: "${cd.match(/by construction\..{0,200}/)?.[0]}"`);
      const faa = "the FAA's criteria give lower masses: 6,500 lb for Archer's M001 (89 FR 45944, 2024) and 4,800 lb for Joby's JAS4-1 (89 FR 17230, 2024).";
      const lower = 6500 * LB < A.MTOW_kg && 4800 * LB < J.MTOW_kg;
      if (!cd.includes(faa)) out.push(`${tag} constraint diagram does not give the FAA's masses`);
      else if (!lower) out.push(`${tag} constraint diagram says the FAA's masses are lower than the reference's (${A.MTOW_kg}, ${J.MTOW_kg} kg); they are not`);
    }
    const ds = visible(renderToStaticMarkup(React.createElement(V.DesignSpacePanel, { params: c.p, SC, TTP: {}, runSizingFn: runSizing, onApply() {}, U, customAirfoil: null })));
    if (!ds.includes("no design beats them on all 3 objectives simultaneously.")) out.push(`${tag} design space panel's text not rendered`);
    for (const [where, t] of [["payload-range", perf], ["constraint diagram", cd], ["design space", ds]])
      for (const g of GONE) if (t.includes(g)) out.push(`${tag} ${where} still says "${g}"`);
  }
  if (!wingBlocks) out.push("no case reaches the constraint diagram's wing-limit text");
  /* The chart line itself: drawn from the reference, labelled in the display unit (chart-markers holds where it is drawn). */
  const pt = srcText("src/tabs/PerformanceTab.jsx", mutate);
  if (!pt.includes('<ReferenceLine y={JOBY.range_km} stroke={SC.blue}') || !pt.includes('label={{value:`Joby target ${U.dist(JOBY.range_km)} ${U.distU}`'))
    out.push("PerformanceTab: the Joby line is not drawn from CONFIG_REFERENCE with a display-unit label");
  /* y={0} is an axis line; any other literal is a figure written into the chart. */
  const lit = pt.match(/<ReferenceLine y=\{(?!0\})\d[^}]*\}/);
  if (lit) out.push(`PerformanceTab: a reference line at a literal value: ${lit[0]}`);
  /* App.jsx: the slider and gear notes. */
  const app = appText(mutate), fa = flat(app);
  if (!app.includes("note={`estimated: Joby ~${CONFIG_DEFAULTS.tiltrotor.wingLoadingNm2} · Archer ~${CONFIG_DEFAULTS.hybrid.wingLoadingNm2}`"))
    out.push("App.jsx: the wing loading slider's note does not read CONFIG_DEFAULTS and say estimated");
  /* The gear note is the text after the drag table reference, to the end of its block. */
  const g0 = fa.indexOf("Raymer Table 12.6, on wing reference area."), gear = g0 < 0 ? "" : fa.slice(g0, fa.indexOf("</div>", g0));
  if (!gear.includes("The FAA's criteria give Archer's M001 fixed tricycle gear (89 FR 45944, 2024); a skid-gear multicopter is fixed."))
    out.push("App.jsx: the gear note does not give the FAA's fixed gear for Archer");
  if (gear.includes("fold or retract")) out.push('App.jsx: the gear note still says "fold or retract"');
  for (const g of APP_GONE) if (fa.includes(g)) out.push(`App.jsx still says "${g}"`);
  return out;
}

console.log("=".repeat(72));
console.log("COMPETITOR CLAIMS GATE");
console.log("=".repeat(72));
const V0 = await load();
const f0 = findings(V0);
check(f0.length === 0, "the tabs say what Joby's and Archer's filings and the FAA's rules say, or nothing", f0.slice(0, 8).join("\n          "));
check(CASES.some((c) => c.SR.Swing > 0) && CASES.some((c) => !(c.SR.Swing > 0)), "the cases include a winged design and one with no wing",
  CASES.map((c) => `${c.name}: wing ${c.SR.Swing > 0 ? c.SR.Swing.toFixed(1) + " m²" : "none"}`).join("; "));

const PT = "src/tabs/PerformanceTab.jsx", CDT = "src/tabs/ConstraintDiagramTab.jsx", DSP = "src/panels/DesignSpacePanel.jsx", CFG = "src/engine/configuration.js";
const MUTANTS = [
  ["the Joby label back to ~150 km", /PerformanceTab: the Joby line/, [{ file: PT, from: 'label={{value:`Joby target ${U.dist(JOBY.range_km)} ${U.distU}`', to: 'label={{value:"Joby S4 ~150 km"' }]],
  ["the Joby line back at a literal 150", /PerformanceTab: (the Joby line|a reference line at a literal)/, [{ file: PT, from: "<ReferenceLine y={JOBY.range_km} stroke={SC.blue}", to: "<ReferenceLine y={150} stroke={SC.blue}" }]],
  ["the reference's Joby range not the 10-K's", /range_km 150 is not Joby's 100 miles/, [{ file: CFG, from: "range_km: 161, vCruise_ms: 89.4, MTOW_kg: 2404", to: "range_km: 150, vCruise_ms: 89.4, MTOW_kg: 2404" }]],
  ["the caption silent on Archer", /why Archer has no line/, [{ file: PT, from: "                    Archer's Forms 10-K since 2023 state no range for Midnight.\n", to: "" }]],
  ["the caption silent on payload", /has no payload/, [{ file: PT, from: "No payload is given for that range, so it is a line, not a payload-range curve.", to: "It is the range at full payload." }]],
  ["the corpus number back in the citation", /does not cite Silva|still says "corpus S"/, [{ file: CDT, from: "given by H. L. Silva, <i>Contributions", to: "given in corpus S1482, <i>Contributions" }]],
  ["the tab writes the wing loading itself", /wing loadings are not CONFIG_DEFAULTS'/, [
    { file: CDT, from: "{U.wl(CONFIG_DEFAULTS.hybrid.wingLoadingNm2)}", to: "{U.wl(1371)}" },
    { file: CFG, from: "wingLoadingNm2: 1371, oeiThrustShare", to: "wingLoadingNm2: 1300, oeiThrustShare" }]],
  ["the wing loadings called published again", /does not say the wing loadings are estimates/, [{ file: CDT, from: "Neither is a published figure: each", to: "Both are published figures: each" }]],
  ["the reference masses corrected and the sentence not", /says the FAA's masses are lower .* they are not/, [{ file: CFG, from: "MTOW_kg: 3175, pax: 5", to: "MTOW_kg: 2900, pax: 5" }]],
  ["the design space's proprietary line back", /design space still says "proprietary"/, [{ file: DSP, from: "no design beats them on all 3 objectives simultaneously.\n", to: "no design beats them on all 3 objectives simultaneously.<br/>\n            This is what Joby & Archer compute with proprietary tools. Now interactive and free.\n" }]],
  ["App.jsx's design space intro back to proprietary tools", /App\.jsx still says "proprietary"/, [{ file: APP, from: "points show the design frontier as far as the samples find it.", to: "boundary shows the true design frontier — what Joby and Archer compute with proprietary tools." }]],
  ["the unsourced L/D pair back", /App\.jsx still says "Archer 11\.3"/, [{ file: APP, from: "computed L/D is ${SR.LDact}`:\"reference target only\"}/>", to: "computed L/D is ${SR.LDact}. Archer 11.3 · Joby ~16`:\"reference target only\"}/>" }]],
  ["the gear note back to fold or retract", /gear note does not give the FAA's fixed gear/, [{ file: APP, from: "The FAA's criteria give\n              Archer's M001 fixed tricycle gear (89 FR 45944, 2024); a skid-gear multicopter is fixed.", to: "Joby and Archer\n              fold or retract; a skid-gear multicopter is fixed." }]],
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
if (fails.length) { console.log("COMPETITOR CLAIMS GATE FAILED"); process.exit(1); }
console.log("COMPETITOR CLAIMS GATE PASSED");
