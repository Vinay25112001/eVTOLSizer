/* =====================================================================
   CHART MARKERS GATE (N-53, N-59, N-60, N-63, F-99, F-G08b, F-G08c,
   F-G10, F-23 in part; CHG-024. N-61; CHG-025. N-65, N-70, N-71; CHG-026)
   =====================================================================
   A Recharts axis without type="number" is a category axis: each row gets
   the same width whatever its x, and a reference line or dot at an x that
   is not one of the rows is dropped without a word. A reference outside
   the y axis is dropped too. CHG-022 fixed that on the V-n and Monte Carlo
   charts and recorded (N-53) that it is on more of them. Found there:

   - the constraint diagram drew neither its wing limit nor its design dot,
     and the hover line it should have met was up to 17 % too high: it was
     given no download (SR.downloadFrac, which the result does not have),
     no coaxial or overlap factor, and its own Oswald efficiency (F-99,
     F-G10, F-23);
   - the stability tab's neutral point, the mission tab's pack line, the
     drone's hover rpm and the blade element panel's stall lines were not
     drawn, or only for some designs; nor was the noise tab's 85 dBA line
     for an aircraft quiet enough to be under it everywhere;
   - the noise chart put 1, 2, 5, ... 500 m in equal slots, the T/W sweep
     likewise, and the fuselage load diagram gave the two stations it has
     at a load (before and after the step) a slot each;
   - the design space, the mission builder and the noise chart printed SI
     numbers on axes labelled in the display unit (N-59);
   - the sensitivity panel sized an aircraft with no diversion distance
     (2107 kg against the app's 2470 on the default) and called it the base
     (N-60); it, the one-click sensitivity, the design space, the layout
     comparison, the Monte Carlo and the AI search all left out a pasted
     airfoil (N-63);
   - the drag pie gave nine parts seven colours, by position (F-G08c);
   - the V-tail tab's plots recomputed the tail with formulas that were not
     the engine's: 27.3 deg of pitch trim for a design at 5.51, twice the
     area built, a limit of 20 deg where the engine's is 15 (N-61);
   - half of the charts had a text cut off by the chart's edge or printed
     over another (N-65), and the empty weight chart was titled with a
     method the masses are not from and two of the code's own names (N-70);
   - fourteen axes had ticks at uneven steps, one of them with every mass
     rounded to the same "1t" (N-71).

   This gate finds every Recharts chart in src/ (each opening tag, stamped
   by the bundler), renders all of them with react-dom/server and the real
   Recharts, over the six layouts in SI and imperial units, the aircraft
   types in both jobs and the drone studio's tabs, and reads the SVG:

   1. every chart in the source is rendered by at least one case;
   2. every reference line and dot a chart declares is drawn, where the
      chart's own scale puts its value (0.6 px);
   3. numeric x values that are not evenly spaced are on a number axis;
   4. each numeric tick is the value at its position, in the unit the axis
      label names: the imperial render is compared with the SI one, so an
      axis whose label changes unit and whose numbers do not is found;
   5. the constraint diagram against the sized design: its hover line, its
      cruise curve at the design's wing loading, its climb curve, its wing
      limit and both marks, on every layout;
   6. the sensitivity panel's base is the app's design;
   7. the stability tab's margin band is the engine's, both loading orders
      are drawn, and a layout with no wing has no margin chart;
   8. the drag pie: one colour per component, the same one on every layout;
      and marks and numbers read against the result they show (the T/W
      mark, the payload-range mark, the levels of a 40 dB quieter aircraft,
      round distance ticks, the Pareto table);
   9. in src/, every sizing call passes through engineInputs, and every
      engineInputs call outside the design file passes the pasted airfoil,
      against a list that says why each exception is right;
  10. the V-tail plots: each curve against the engine run at that input,
      the dots, marks and limit against the result, and the tab's texts
      against the result's numbers;
  11. every text of every chart is inside the chart and clear of the other
      texts, at 420 px and at 340 px of width. There is no browser in CI:
      the boxes are estimated (lib/svg-text.mjs), on the large side. The
      ticks of one axis are compared with one another where Recharts draws
      them all or the axis is vertical; on the others a browser leaves out
      those that would meet. Legends are HTML and are not read. The ticks of
      a linear axis are at even steps, no two ticks read the same and no
      name lies on its own line.

   Section 3 needs values, so a chart drawn from no data is not excused by
   it; section 1 requires at least one case with data.

   Source mutants, each must be caught by a finding the unmutated run does
   not have. A mutant that does not run is a failure, not a catch.

   Run:  node validation/chart-markers.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { CONFIG_DEFAULTS, capabilitiesFor, solveRotorDiameter } from "../src/engine/configuration.js";
import { hiddenTabs, TAB } from "../src/lib/tabvisibility.js";
import { staticMarginCriterion } from "../src/engine/cg.js";
import { textBoxes, textFindings } from "./lib/svg-text.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
console.log("CHART MARKERS GATE");
console.log("=".repeat(84));

/* ── Every chart in the source ──────────────────────────────────────── */
const TAG = /<(Line|Area|Bar|Composed|Scatter)Chart(?=[\s>])/g;
const walkAll = (d) => readdirSync(join(ROOT, d)).flatMap((n) => {
  const p = `${d}/${n}`;
  return statSync(join(ROOT, p)).isDirectory() ? walkAll(p) : /\.jsx?$/.test(n) ? [p] : [];
});
const walk = (d) => walkAll(d).filter((p) => p.endsWith("x"));
const FILES = walk("src");
const text = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const SITES = FILES.flatMap((p) => [...text(p).matchAll(TAG)].map((m, i) => `${p}#${i + 1}`));

/* ── Bundling ───────────────────────────────────────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".chart-markers-"));
let nBundle = 0;
/* react-dom/server runs no click and no effect: the panels' states are
   given from outside, and their run functions are taken out. */
const OPEN = [
  { file: "src/panels/DesignSpacePanel.jsx", from: "const [results,  setResults]  = useState(null);", to: "const [results,  setResults]  = useState(globalThis.__dse?.results ?? null);" },
  { file: "src/panels/DesignSpacePanel.jsx", from: "const [nSamples, setNSamples] = useState(300);", to: "const [nSamples, setNSamples] = useState(8);" },
  { file: "src/panels/DesignSpacePanel.jsx", from: 'const [xAxis,    setXAxis]    = useState("range");', to: 'const [xAxis,    setXAxis]    = useState(globalThis.__dse?.x ?? "range");' },
  { file: "src/panels/DesignSpacePanel.jsx", from: 'const [yAxis,    setYAxis]    = useState("MTOW");', to: 'const [yAxis,    setYAxis]    = useState(globalThis.__dse?.y ?? "MTOW");' },
  { file: "src/panels/DesignSpacePanel.jsx", from: "onClick={runDSE}", to: "onClick={(globalThis.__dseRun = runDSE)}" },
  { file: "src/panels/DesignSpacePanel.jsx", from: "setResults({pts,", to: "setResults(globalThis.__dseOut = {pts," },
  { file: "src/panels/SensitivityAnalysis.jsx", from: "const [sensData,setSensData]=useState(null);", to: "const [sensData,setSensData]=useState(globalThis.__sens ?? null);" },
  { file: "src/panels/SensitivityAnalysis.jsx", from: "const deltas=[", to: "const deltas=globalThis.__deltas??[" },
  { file: "src/panels/SensitivityAnalysis.jsx", from: "const runSens=()=>{", to: "const runSens=globalThis.__sensRun=()=>{" },
  { file: "src/panels/SensitivityAnalysis.jsx", from: "setSensData(results);", to: "globalThis.__sensOut=results;setSensData(results);" },
  { file: "src/panels/BEMPanel.jsx", from: "const [results, setResults] = useState(null);", to: "const [results, setResults] = useState(globalThis.__bem ?? null);" },
  { file: "src/panels/BEMPanel.jsx", from: "const runBEM = () => {", to: "const runBEM = globalThis.__bemRun = () => {" },
  { file: "src/panels/BEMPanel.jsx", from: "setResults({", to: "setResults(globalThis.__bemOut = {" },
  { file: "src/tabs/ConvergenceTab.jsx", from: "const [sw, setSw] = useState(null);", to: "const [sw, setSw] = useState(globalThis.__sweep ?? null);" },
  { file: "src/panels/SensitivityAnalysis.jsx", from: 'const [sensParam,setSensParam]=useState("ewf");', to: 'const [sensParam,setSensParam]=useState(globalThis.__sensParam ?? "ewf");' },
  { file: "src/classes/drone/TradePanel.jsx", from: "const [study, setStudy] = useState(null);", to: "const [study, setStudy] = useState(globalThis.__trade ?? null);" },
  { file: "src/classes/drone/TradePanel.jsx", from: "const run = () => {", to: "const run = globalThis.__tradeRun = () => {" },
  { file: "src/classes/drone/TradePanel.jsx", from: "setStudy(s);", to: "globalThis.__tradeOut = s; setStudy(s);" },
  { file: "src/classes/drone/TradePanel.jsx", from: "maxCandidates: 6000", to: "maxCandidates: 400" },
  { file: "src/classes/drone/FlightPanel.jsx", from: "const FlightTraces = memo(", to: "export const FlightTraces = memo(" },
  { file: "src/classes/drone/detail/DroneDetailPanel.jsx", from: "const [mode, setMode] = useState(initialMode);", to: "const [mode, setMode] = useState(globalThis.__ddMode ?? initialMode);" },
  { file: "src/panels/SectionFlowPanel.jsx", from: 'const [run, setRun] = useState({ state: "idle" });', to: 'const [run, setRun] = useState(globalThis.__sf ?? { state: "idle" });' },
  { file: "src/panels/SectionRansView.jsx", from: 'const [run, setRun] = useState({ state: "idle" });', to: 'const [run, setRun] = useState(globalThis.__sr ?? { state: "idle" });' },
  { file: "src/panels/WingletPanel.jsx", from: 'const [run, setRun] = useState({ state: "idle" });', to: 'const [run, setRun] = useState(globalThis.__wlt?.(SR) ?? { state: "idle" });' },
  { file: "src/panels/WindTunnelForces.jsx", from: 'const [run, setRun] = useState({ state: "idle", deps: null });', to: 'const [run, setRun] = useState(globalThis.__wtf?.(make(), deps) ?? { state: "idle", deps: null });' },
];
const fileOf = new Map();
async function bundle(entrySrc, mutate = []) {
  const entry = join(TMP, `entry-${nBundle}.jsx`), outfile = join(TMP, `out-${nBundle++}.mjs`);
  writeFileSync(entry, entrySrc);
  const shim = join(TMP, "recharts-shim.jsx");
  /* Every chart records what it is given; a Customized child hands back the
     scales Recharts built from it. */
  writeFileSync(shim, `export * from "recharts";
import React from "react";
import * as R from "recharts";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: globalThis.__width ?? 420, height: typeof height === "number" ? height : 240 });
const G = globalThis.__charts ||= [];
const flat = (c) => React.Children.toArray(c).flatMap((e) => (e?.type === React.Fragment ? flat(e.props.children) : [e]));
const wrap = (name) => ({ __site, ...props }) => {
  const Real = R[name];
  const kids = flat(props.children).filter((e) => e && e.type);
  const nm = (e) => e.type.displayName || e.type.name;
  const rec = { id: G.length, site: __site ?? "?", name, data: props.data, layout: props.layout,
    x: kids.filter((e) => nm(e) === "XAxis").map((e) => e.props), y: kids.filter((e) => nm(e) === "YAxis").map((e) => e.props),
    refs: kids.filter((e) => /^Reference/.test(nm(e))).map((e) => ({ kind: nm(e), ...e.props })),
    tip: kids.find((e) => nm(e) === "Tooltip")?.props, legend: kids.some((e) => nm(e) === "Legend"),
    series: kids.filter((e) => /^(Line|Area|Bar|Scatter)$/.test(nm(e))).map((e) => ({ kind: nm(e), ...e.props })) };
  G.push(rec);
  return <Real {...props} className={"cx-" + rec.id + "-"}>{props.children}<R.Customized key="probe" component={(p) => { rec.X = p.xAxisMap; rec.Y = p.yAxisMap; return null; }} /></Real>;
};
export const LineChart = wrap("LineChart"), AreaChart = wrap("AreaChart"), BarChart = wrap("BarChart"), ComposedChart = wrap("ComposedChart"), ScatterChart = wrap("ScatterChart");
`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    loader: { ".png": "dataurl", ".svg": "dataurl", ".css": "empty" },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three"],
    plugins: [{
      name: "shim-stamp-and-mutate",
      setup(b) {
        b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === shim ? { path: "recharts", external: true } : { path: shim }));
        b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
          const p = a.path.replace(/\\/g, "/"), rel = p.slice(p.lastIndexOf("/src/") + 1);
          if (!p.includes("/src/") || p.includes("/node_modules/")) return undefined;
          let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
          for (const m of [...mutate, ...OPEN].filter((q) => p.endsWith(q.file))) s = applyOne(p, s, m);
          let i = 0;
          if (p.endsWith("x")) s = s.replace(TAG, (t) => `${t} __site="${rel}#${++i}"`);
          return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
        });
      },
    }],
  });
  const m = await import(pathToFileURL(outfile).href);
  fileOf.set(m, outfile);
  return m;
}
function applyOne(p, s, m) {
  const n = s.split(m.from).length - 1;
  if (n !== (m.n ?? 1)) throw new Error(`pattern found ${n} times in ${p}: ${m.from.slice(0, 70)}`);
  return s.split(m.from).join(m.to);
}
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
const TABS = readdirSync(join(ROOT, "src/tabs")).filter((f) => f.endsWith("Tab.jsx")).map((f) => f.slice(0, -4));
const ENTRY = TABS.map((t) => `export { ${t} } from ${src(`src/tabs/${t}.jsx`)};`).join("\n") + `
export { runSizing } from ${src("src/engine.js")};
export { makeUnits } from ${src("src/lib/display-units.js")};
export { SC, applyTheme } from ${src("src/lib/theme.js")};
export { DesignSpacePanel } from ${src("src/panels/DesignSpacePanel.jsx")};
export { SensitivityAnalysis } from ${src("src/panels/SensitivityAnalysis.jsx")};
export { BEMPanel } from ${src("src/panels/BEMPanel.jsx")};
export { computePolar } from ${src("src/engine/section-flow/polar.js")};
export { nacaPoints } from ${src("src/engine/section-flow/geometry.js")};
export { runSectionRans } from ${src("src/lib/section-rans.js")};
export { wingWinglet } from ${src("src/lib/wing-winglet.js")};
export { angleJob, FORCE_NCRIT } from ${src("src/lib/wind-tunnel-forces.js")};
export { measureSection } from ${src("src/lib/airfoil-file.js")};
export { DragPie } from ${src("src/panels/charts.jsx")};
export { labelShifts } from ${src("src/ui/axis-ticks.js")};
export { runSweeps, sweepKey } from ${src("src/lib/convergence-sweeps.js")};
export { newSamples, addSample, mcSummary } from ${src("src/lib/mc-stats.js")};
export { constraintDiagram } from ${src("src/engine/constraints.js")};
export { default as DroneStudio } from ${src("src/classes/drone/DroneStudio.jsx")};
export { FlightTraces } from ${src("src/classes/drone/FlightPanel.jsx")};
export { STUDIO_GROUPS } from ${src("src/classes/aircraft/AircraftStudio.jsx")};
export * as E from ${src("src/classes/aircraft/engine.js")};
export { REFERENCE_AIRCRAFT } from ${src("src/classes/aircraft/reference-aircraft.js")};
export * as ACharts from ${src("src/classes/aircraft/charts.jsx")};
`;

let store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
/* The studios read their address at import; the drone's tab comes from it. */
globalThis.window = { location: { search: "", pathname: "/", hash: "" }, history: { replaceState() {} }, addEventListener() {}, removeEventListener() {},
  matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };

/* ── The six layouts as the app sizes them ──────────────────────────── */
globalThis.__charts = [];
const M0 = await bundle(ENTRY);
const S0 = M0.runSizing(engineInputs(DEFAULT_PARAMS));
const DESIGNS = Object.keys(CONFIG_DEFAULTS).map((key) => {
  const d = CONFIG_DEFAULTS[key], q = DEFAULT_PARAMS;
  const p = { ...q, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? q.vCruise, tipSpeed: d.tipSpeed_ms ?? q.tipSpeed,
    LD: d.LD_target ?? q.LD, etaHov: d.etaHov ?? q.etaHov, ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  p.propDiam = solveRotorDiameter(key, p, M0.runSizing, { seedMTOW: S0.MTOW })?.propDiam ?? p.propDiam;
  const SR = M0.runSizing(engineInputs(p));
  return { key, p, SR, wing: capabilitiesFor(key, p.nPropHover).hasWing !== false };
});
for (const d of DESIGNS) console.log(`  ${d.key}: MTOW ${d.SR.MTOW.toFixed(0)} kg, MTOW/Phov ${(d.SR.MTOW / d.SR.Phov).toFixed(3)} kg/kW, download ${d.SR.downloadFraction}, coaxial × overlap ${((d.SR.coaxKappa ?? 1) * (d.SR.twinKappa ?? 1)).toFixed(3)}${d.wing ? "" : ", no wing"}`);
check(DESIGNS.length === 6 && DESIGNS.filter((d) => !d.wing).length === 2, "six layouts, two of them without a wing");
check(DESIGNS.some((d) => d.SR.downloadFraction > 0.05) && DESIGNS.some((d) => (d.SR.twinKappa ?? 1) * (d.SR.coaxKappa ?? 1) > 1.01),
  "the layouts include hover download and a coaxial or overlap factor (what F-99 left out)");

const noop = () => {};
const ctxFor = (M, p, SR, imp, extra = {}) => ({ SR, params: p, U: M.makeUnits(imp), set: noop, setParams: noop, darkMode: true, PHASE_TYPES: {}, TTP: {}, WX_PRESETS: [], computeCustomMission: () => null,
  convertCheckVal: (v) => v, costCellKwh: 100, costElecRate: 0.12, costFlightsPerDay: 10, costMotorPerKw: 50, customAFData: null, customAFError: null, customAirfoilInput: "", customPhases: [], dragIdx: null, dragOverIdx: null,
  fetchWeather: noop, handleAuth: noop, mbResults: MB, mcN: 60, mcRanges: MCR, mcResults: null, mcRunning: false, runMonteCarlo: noop, searchCity: noop, setCostCellKwh: noop, setCostElecRate: noop, setCostFlightsPerDay: noop,
  setCostMotorPerKw: noop, setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop, setCustomPhases: noop, setDragIdx: noop, setDragOverIdx: noop, setMbResults: noop, setMcN: noop, setMcRanges: noop,
  setWxSearch: noop, tab: 0, uid2: () => "x", user: null, wxData: null, wxError: null, wxLoading: false, wxResults: null, wxSearch: "", ...extra });
const MCR = { range: { min: 80, max: 120, dist: "normal" }, payload: { min: 400, max: 500, dist: "normal" }, LD: { min: 12, max: 16, dist: "normal" }, sedCell: { min: 260, max: 320, dist: "normal" },
  etaHov: { min: 0.65, max: 0.75, dist: "normal" }, ewf: { min: 0.4, max: 0.5, dist: "normal" }, propDiam: { min: 2.5, max: 3.5, dist: "normal" }, vCruise: { min: 60, max: 75, dist: "normal" }, nPropHover: { min: 4, max: 8, dist: "uniform" },
  etaSys: { min: 0.75, max: 0.85, dist: "normal" }, etaBat: { min: 0.85, max: 0.95, dist: "normal" }, twRatio: { min: 1.1, max: 1.3, dist: "normal" }, AR: { min: 8, max: 12, dist: "normal" } };
/* a custom mission of three phases, 100, 40 and 60 kW */
const MB = { totalE: 30, totalT: 1200, totalRange: 50, finalSoC: 40, feasible: true,
  phases: [["a", 100, 5], ["b", 40, 20], ["c", 60, 5]].map(([label, power, energy], i) => ({ id: i, type: "cruise", label, power, energy, dist: 10, duration: 400, speed: 60, soc: 80 - 10 * i, dt: 400, E: energy, t: 400 })) };
/* Monte Carlo results by the app's collector, from scaled copies of the design */
const mcOf = (M, SR) => {
  const S = M.newSamples();
  for (let i = 0; i < 60; i++) M.addSample(S, { ...SR, MTOW: SR.MTOW * (0.9 + 0.004 * ((i * 37) % 60)), Etot: SR.Etot * (0.9 + 0.004 * ((i * 23) % 60)), Phov: SR.Phov * (0.9 + 0.004 * ((i * 41) % 60)),
    Wbat: SR.Wbat * (0.9 + 0.004 * ((i * 29) % 60)), SM_vt: Number.isFinite(SR.SM_vt) ? SR.SM_vt + 0.002 * ((i * 31) % 60) : SR.SM_vt, feasible: true });
  return M.mcSummary(S, 60, 0);
};

/* ── Rendering and reading back ─────────────────────────────────────── */
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const at = (s, k) => { const m = s.match(new RegExp(`\\s${k}="(-?[0-9.eE+-]+)"`)); return m ? +m[1] : NaN; };
function render(el, where) {
  globalThis.__charts.length = 0;
  const html = renderToStaticMarkup(el);
  return { html, charts: [...globalThis.__charts].map((c) => ({ ...c, where, svg: svgOf(html, c.id) })).filter((c) => c.svg) };
}
function svgOf(html, id) {
  const a = html.indexOf(`cx-${id}-`);
  if (a < 0) return null;
  const s = html.indexOf('<svg class="recharts-surface"', a);
  return html.slice(s, html.indexOf("</svg>", s));
}
const layer = (svg, cls) => [...svg.matchAll(new RegExp(`<g class="recharts-layer ${cls}">([\\s\\S]*?)</g>`, "g"))].map((m) => m[1]);
const axisOf = (map, id) => (map ? map[id ?? 0] ?? Object.values(map)[0] : null);
/* where a scale puts a value: a band scale (bars) puts it at the middle of its band */
const place = (ax, v) => { const p = ax?.scale?.(v); return Number.isFinite(p) ? p + (ax.scale.bandwidth ? ax.scale.bandwidth() / 2 : 0) : NaN; };
const num = (v) => (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.trim() !== "" && Number.isFinite(+v));
const val = (row, k) => (typeof k === "function" ? k(row) : row?.[k]);

/* 2: what is declared is drawn, where its value is */
function markerFindings(c) {
  const out = [], W = `${c.site} (${c.where})`;
  const lines = layer(c.svg, "recharts-reference-line").map((s) => (s.match(/<line[^>]*>/) || [""])[0]).map((s) => ({ x1: at(s, "x1"), y1: at(s, "y1"), x2: at(s, "x2"), y2: at(s, "y2") }));
  const dots = layer(c.svg, "recharts-reference-dot").map((s) => (s.match(/<circle[^>]*>/) || [""])[0]).map((s) => ({ cx: at(s, "cx"), cy: at(s, "cy") }));
  for (const r of c.refs) {
    const X = axisOf(c.X, r.xAxisId), Y = axisOf(c.Y, r.yAxisId), tag = `${r.kind}${r.label?.value ? ` "${r.label.value}"` : typeof r.label === "string" ? ` "${r.label}"` : ""} at ${[r.x, r.y].filter((v) => v !== undefined).join(", ")}`;
    const bad = [r.x, r.y].find((v) => v !== undefined && (typeof v === "number" ? !Number.isFinite(v) : v === null));
    if (bad !== undefined) { out.push(`${W}: ${tag}: its value is ${bad}`); continue; }
    if (r.kind === "ReferenceLine" && r.segment) {
      const [a, b] = r.segment.map((s) => [place(X, s.x), place(Y, s.y)]);
      if (!lines.some((l) => Math.hypot(l.x1 - a[0], l.y1 - a[1], l.x2 - b[0], l.y2 - b[1]) < 0.8)) out.push(`${W}: a declared segment is not drawn`);
    } else if (r.kind === "ReferenceLine") {
      const v = r.x !== undefined, want = v ? place(X, r.x) : place(Y, r.y);
      const mine = lines.filter((l) => (v ? l.x1 === l.x2 : l.y1 === l.y2)), got = mine.map((l) => (v ? l.x1 : l.y1));
      if (!got.some((g) => Math.abs(g - want) < 0.6)) out.push(`${W}: ${tag} is not drawn${Number.isFinite(want) ? ` where its value is (${want.toFixed(1)} px)` : " (it is not on the axis)"}`);
    } else if (r.kind === "ReferenceDot") {
      const a = place(X, r.x), b = place(Y, r.y);
      if (!dots.some((d) => Math.abs(d.cx - a) < 0.6 && Math.abs(d.cy - b) < 0.6)) out.push(`${W}: ${tag} is not drawn`);
    }
  }
  const areas = c.refs.filter((r) => r.kind === "ReferenceArea").length, drawn = layer(c.svg, "recharts-reference-area").length;
  if (areas !== drawn) out.push(`${W}: ${areas} reference areas declared, ${drawn} drawn`);
  return out;
}

/* 3: uneven numeric x on a category axis */
/* a legend shows a series' own colour: a row that carries another, or a series without one, is drawn in a colour the legend does not name */
function legendFindings(c) {
  if (!c.legend) return [];
  const out = [], W = `${c.site} (${c.where})`;
  for (const s of c.series.filter((q) => q.legendType !== "none" && !q.hide)) {
    const own = s.kind === "Line" ? s.stroke : s.fill;
    if (s.kind === "Bar" && (s.data?.length ? s.data : c.data ?? []).some((r) => r?.fill !== undefined && r.fill !== own)) out.push(`${W}: the bars of "${s.name ?? s.dataKey}" take another colour than its legend entry`);
    if (!own) out.push(`${W}: "${s.name ?? s.dataKey}" has no colour of its own and its legend entry none`);
  }
  return out;
}
function slotFindings(c) {
  const X = c.x[0];
  if (!X || X.type === "number" || c.name === "ScatterChart" || c.layout === "vertical") return [];
  const v = (c.data ?? []).map((r) => val(r, X.dataKey));
  if (v.length < 3 || !v.every(num)) return [];
  const st = v.slice(1).map((q, i) => +q - +v[i]), lo = Math.min(...st), hi = Math.max(...st);
  return hi - lo > 0.02 * Math.max(Math.abs(hi), Math.abs(lo)) ? [`${c.site} (${c.where}): x values ${v.slice(0, 4).join(", ")} ... ${v.at(-1)} in equal slots`] : [];
}

/* 4: tick labels in the unit the axis names. Factors: the gate's own. */
const IMP = { kg: ["lb", 2.20462], km: ["nm", 0.539957], "m/s": ["kts", 1.94384], kW: ["hp", 1.34102], "m²": ["ft²", 10.7639], m: ["ft", 3.28084], "N/m²": ["lbf/ft²", 0.020885], "kg/kW": ["lb/hp", 2.20462 / 1.34102], "Wh/kg": ["Wh/lb", 0.453592] };
const unitOf = (a) => { const t = typeof a?.label === "string" ? a.label : a?.label?.value ?? ""; const m = String(t).match(/\(([^()]+)\)\s*$/); return m ? m[1] : String(t).trim(); };
const logUnit = (a) => String(typeof a?.label === "string" ? a.label : a?.label?.value ?? "").match(/^log₁₀\(.* (\S+)\)$/)?.[1] ?? null;
function tickTexts(svg, dir) {
  return [...svg.matchAll(new RegExp(`<g class="recharts-layer recharts-cartesian-axis recharts-${dir}Axis[^"]*">`, "g"))].map((m, i, all) => {
    const part = svg.slice(m.index, all[i + 1]?.index ?? svg.length);
    const cut = part.slice(1).search(/<g class="recharts-layer recharts-(cartesian-axis recharts-[xy]Axis|line|area|bar|scatter|reference)/);
    return [...(cut > 0 ? part.slice(0, cut + 1) : part).matchAll(/<text([^>]*)recharts-cartesian-axis-tick-value([^>]*)>([\s\S]*?)<\/text>/g)]
      .map((t) => ({ px: at(" " + t[1] + " " + t[2], dir), text: unesc(t[3].replace(/<[^>]*>/g, "")) }));
  });
}
let ticksRead = 0;
function rowsOf(c, ax, dir) {
  const own = dir === "x" ? (c.layout === "vertical" ? null : ax.dataKey) : c.layout === "vertical" ? ax.dataKey : null;
  if (own != null) return (c.data ?? c.series.flatMap((s) => s.data ?? [])).map((r) => val(r, own));
  const id = (dir === "x" ? ax.xAxisId : ax.yAxisId) ?? 0;
  return c.series.filter((s) => ((dir === "x" ? s.xAxisId : s.yAxisId) ?? 0) === id).flatMap((s) => (s.data?.length ? s.data : c.data ?? []).map((r) => val(r, c.name === "ScatterChart" ? ax.dataKey : s.dataKey)));
}
function unitFindings(si, im) {
  const out = [], W = `${im.site} (${im.where})`;
  for (const dir of ["x", "y"]) {
    const axes = im[dir].filter((a) => !a.hide), T = tickTexts(im.svg, dir);
    axes.forEach((ax, i) => {
      const sAx = si[dir].filter((a) => !a.hide)[i], lg = [sAx, ax].map(logUnit), [u0, u1] = lg[0] && lg[1] ? lg : [unitOf(sAx), unitOf(ax)];
      const K = IMP[u0] && IMP[u0][0] === u1 ? IMP[u0][1] : u0 === u1 ? 1 : null;
      if (K === null) { out.push(`${W}: ${dir} axis unit "${u0}" became "${u1}"`); return; }
      const a = rowsOf(si, sAx, dir), b = rowsOf(im, ax, dir);
      /* the logarithm of a quantity: another unit moves every value by one offset, and a tick reads what stands there */
      if (lg[0] && lg[1]) {
        const off = a.map((v, j) => (num(v) && num(b[j]) ? +b[j] - +v : NaN)).filter(Number.isFinite).sort((p, q) => p - q);
        if (!off.length || Math.abs(off[0] - Math.log10(K)) > 2e-3 || Math.abs(off.at(-1) - Math.log10(K)) > 2e-3) { out.push(`${W}: ${dir} axis of logarithms moved by ${off[0]} to ${off.at(-1)} between the unit systems, its label by ${Math.log10(K)}`); return; }
        const scale = axisOf(dir === "x" ? im.X : im.Y, dir === "x" ? ax.xAxisId : ax.yAxisId).scale;
        for (const t of T[i] ?? []) {
          const clean = t.text.replace("−", "-").trim(), dec = (clean.split(".")[1] || "").length;
          if (!/^-?\d*\.?\d+$/.test(clean)) continue;
          ticksRead++;
          if (Math.abs(+clean - scale.invert(t.px)) > 0.5000001 * 10 ** -dec + 1e-9) { out.push(`${W}: ${dir} axis tick "${t.text}" stands at ${scale.invert(t.px)}`); return; }
        }
        return;
      }
      const ratios = a.map((v, j) => (num(v) && num(b[j]) && Math.abs(+v) > 1e-9 ? +b[j] / +v : NaN)).filter(Number.isFinite).sort((p, q) => p - q);
      if (!ratios.length) return;
      const r = ratios[Math.floor(ratios.length / 2)], rr = Math.abs(r - 1) < 2e-3 ? 1 : Math.abs(r / K - 1) < 1e-2 ? K : null;
      if (rr === null) { out.push(`${W}: ${dir} axis data scaled by ${r.toPrecision(4)} between the unit systems, its label by ${K}`); return; }
      const map = axisOf(dir === "x" ? im.X : im.Y, dir === "x" ? ax.xAxisId : ax.yAxisId);
      /* a band or point scale has no inverse: the category that stands there */
      const cats = typeof map?.scale?.invert === "function" ? null : map?.scale ? b.filter(num).map((v) => [place(map, v), +v]) : [];
      for (const t of T[i] ?? []) {
        const clean = t.text.replace(/[,$%°]/g, "").replace("−", "-").trim();
        if (!/^-?\d*\.?\d+$/.test(clean)) continue;
        const at0 = cats ? cats.find(([px]) => Math.abs(px - t.px) < 0.6)?.[1] : map.scale.invert(t.px);
        if (at0 === undefined) continue;
        const want = (at0 * K) / rr, dec = (clean.split(".")[1] || "").length;
        ticksRead++;
        if (Math.abs(+clean - want) > 0.5000001 * 10 ** -dec + 1e-6 * Math.abs(want) + 1e-9) { out.push(`${W}: ${dir} axis tick "${t.text}" stands at ${want.toPrecision(5)} ${u1}`); return; }
      }
    });
  }
  return out;
}

/* ── The cases: which charts a source file is drawn by ──────────────── */
async function evtolCharts(M, only = null, designs = DESIGNS) {
  const all = [], out = [];
  for (const d of designs) {
    const hid = hiddenTabs(capabilitiesFor(d.key, d.p.nPropHover));
    globalThis.__sweep = { key: M.sweepKey(d.p), ...SWEEPS.get(d.key) };
    const sens = SENS;
    const pts = DSE.get(d.key);
    for (const t of only ?? [...TABS, "DesignSpacePanel", "SensitivityAnalysis", "BEMPanel"]) {
      if (hid.has(TAB[TABKEY[t]])) continue;
      const pair = [];
      for (const imp of [false, true]) {
        const w = `${d.key}${imp ? ", imperial" : ""}`, U = M.makeUnits(imp);
        globalThis.__sens = sens; globalThis.__dse = { results: pts }; globalThis.__bem = BEM.get(d.key) ?? null; globalThis.__sf = SF; globalThis.__sr = SR_RUN; globalThis.__wtf = wtRun; globalThis.__wlt = wltRun;
        const runs = t === "DesignSpacePanel" ? [["range", "MTOW"], ["payload", "Phov"], ["bWing", "Swing"], ["WL", "Pcr"], ["Wempty", "Wbat"]] : [null];
        try {
          const cs = runs.flatMap((xy) => {
            if (xy) globalThis.__dse = { results: pts, x: xy[0], y: xy[1] };
            const el = t === "DesignSpacePanel" ? React.createElement(M[t], { params: d.p, SR: d.SR, runSizingFn: M.runSizing, SC: M.SC, TTP: {}, U, onApply: noop })
              : t === "SensitivityAnalysis" || t === "BEMPanel" ? React.createElement(M[t], { params: d.p, SR: d.SR, SC: M.SC, TTP: {}, U })
              : React.createElement(M[t], ctxFor(M, d.p, d.SR, imp, { mcResults: mcOf(M, d.SR) }));
            return render(el, w + (xy ? `, ${xy.join(" against ")}` : "")).charts;
          });
          pair.push(cs); all.push(...cs);
        } catch (e) { out.push(`${t} (${w}): threw ${e.message.slice(0, 120)}`); }
        globalThis.__sens = globalThis.__dse = globalThis.__bem = globalThis.__sf = globalThis.__sr = globalThis.__wtf = globalThis.__wlt = null;
      }
      if (pair.length === 2) {
        if (pair[0].length !== pair[1].length) out.push(`${t} (${d.key}): ${pair[0].length} charts in SI, ${pair[1].length} in imperial`);
        else pair[0].forEach((c, i) => { out.push(...unitFindings(c, pair[1][i])); });
      }
    }
    globalThis.__sweep = null;
  }
  return { charts: all, out };
}
/* the tab each file is, for the layouts that hide it */
const TABKEY = { WingAeroTab: "WING_AERO", VTailTab: "TAIL", VnDiagramTab: "VN_DIAGRAM" };
const SWEEPS = new Map(DESIGNS.map((d) => { const s = M0.runSweeps((x) => M0.runSizing(engineInputs(x)), d.p); return [d.key, s]; }));
async function sensOf(M, d, deltas) {
  globalThis.__sens = null; globalThis.__sensOut = null; globalThis.__deltas = deltas;
  renderToStaticMarkup(React.createElement(M.SensitivityAnalysis, { params: d.p, SR: d.SR, SC: M.SC, TTP: {}, U: M.makeUnits(false), customAirfoil: null }));
  const T = globalThis.setTimeout;
  globalThis.setTimeout = (f) => { f(); return 0; };
  try { globalThis.__sensRun(); } finally { globalThis.setTimeout = T; }
  globalThis.__deltas = null;
  return globalThis.__sensOut;
}
async function dseOf(M, d) {
  globalThis.__dse = null; globalThis.__dseOut = null;
  const rnd = Math.random; let s = 7;
  Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  try {
    renderToStaticMarkup(React.createElement(M.DesignSpacePanel, { params: d.p, SR: d.SR, runSizingFn: M.runSizing, SC: M.SC, TTP: {}, U: M.makeUnits(false), onApply: noop }));
    await globalThis.__dseRun();
  } finally { Math.random = rnd; }
  return globalThis.__dseOut;
}
function bemOf(M, d) {
  globalThis.__bem = null; globalThis.__bemOut = null;
  renderToStaticMarkup(React.createElement(M.BEMPanel, { params: d.p, SR: d.SR, SC: M.SC, U: M.makeUnits(false) }));
  globalThis.__bemRun();
  return globalThis.__bemOut;
}
const SENS = await sensOf(M0, DESIGNS[2], [-0.2, 0, 0.2]);
const DSE = new Map(), BEM = new Map();
for (const d of DESIGNS) { DSE.set(d.key, await dseOf(M0, d)); BEM.set(d.key, bemOf(M0, d)); }
/* The section polar panel (CHG-090) computes in a worker, which react-dom/server never starts: the finished run
   it would hold is computed here, once, with the solver the worker runs. The angles are at uneven steps, as a
   sweep that lost some leaves them, so section 3 has something to find on its charts. */
const SF_ANGLES = [-4, -2, 0, 1, 2, 3, 4, 6, 8, 10, 12, 14, 16];
function sectionRunOf(M) {
  const g = M.nacaPoints("2412"), asked = { label: "NACA 2412", kind: "naca", measured: M.measureSection(g.x, g.z), Re: 6e6, Ma: 0, ncrit: 9 };
  const polar = M.computePolar({ naca: "2412", Re: asked.Re, Ma: asked.Ma, ncrit: asked.ncrit, alphas: SF_ANGLES });
  return { state: "done", asked, polar, rows: polar.rows };
}
const SF = sectionRunOf(M0);
check(SF.rows.filter((r) => r?.converged).length >= 10, `the section polar its panel is given: ${SF.rows.filter((r) => r?.converged).length} of ${SF_ANGLES.length} angles have a solution`);
/* The section's flow by RANS (CHG-126), step 4 of the same panel, runs in a worker too: NACA 2412 at 4 degrees and
   Re 6e6, computed once; its Cp and cf charts are checked here as charts. */
const SR_RUN = (() => {
  const g = M0.nacaPoints("2412"), result = M0.runSectionRans({ x: g.x, z: g.z, alphaDeg: 4, Re: 6e6 });
  return { state: "done", asked: { label: "NACA 2412", alpha: 4, Re: 6e6 }, result };
})();
check(SR_RUN.result.ok && SR_RUN.result.converged, `the section's RANS run its view is given: settled in ${SR_RUN.result.iterations} steps`);
/* The winglet on the sized wing (CHG-129) runs in a worker too: here each winged design's own run, at the panel's
   first height and toe, computed once for it (about a second each), as the worker would send it. */
const WLT = new Map();
const wltRun = (sr) => {
  const k = JSON.stringify([sr?.Swing, sr?.bWing, sr?.Cr_, sr?.Ct_, sr?.Mach, sr?.CLcruise, sr?.nLimit]);
  if (!WLT.has(k)) { const r = M0.wingWinglet(sr); WLT.set(k, r.status === "ok" ? { state: "done", result: r } : null); }
  return WLT.get(k);
};
/* The Wind tunnel tab's section in flight (CHG-119) runs two jobs in workers too: the tunnel's angle, with the pressure
   along the chord, and a sweep for its lift and drag against the angle. The angle's job is the panel's own
   (lib/wind-tunnel-forces.js) for NACA 2412 at the tab's first angle and a fixed flight condition, computed once; the
   sweep is stood in by the section polar's run above, the same section and solver. Neither is the design's: the charts
   are checked here as charts. */
const WT_ANGLE = 6;
const WT_ANGLE_RUN = M0.computePolar(M0.angleJob({ ok: true, label: "NACA 2412", digits: "2412" }, WT_ANGLE, { ok: true, Re: 6e6, Ma: 0.2, ncrit: M0.FORCE_NCRIT }));
const wtRun = (job, deps) => {
  if (!job) return null;
  const polar = job.pressureAt === undefined ? SF.polar : WT_ANGLE_RUN;
  return { state: "done", deps, done: polar.rows.length, total: polar.rows.length, rows: polar.rows, polar };
};
check(WT_ANGLE_RUN.pressure?.alpha === WT_ANGLE && WT_ANGLE_RUN.rows.find((r) => r.alpha === WT_ANGLE)?.converged === true,
  `the section in flight its panel is given: ${WT_ANGLE}° with ${WT_ANGLE_RUN.pressure ? `the pressure at ${WT_ANGLE_RUN.pressure.cp.length} surface points` : "no pressure"}`);

function aircraftCharts(M, onlyTab = null, types = M.E.TYPE_IDS) {
  const all = [], out = [], tabs = M.STUDIO_GROUPS.flatMap((g) => g.tabs).filter(([id]) => !onlyTab || id === onlyTab);
  for (const type of types) {
    const t = M.E.typeOf(type), analysis = Object.fromEntries(Object.entries(t.analysisInputs).map(([k, v]) => [k, v.value]));
    for (const mode of ["size", "analyse"]) {
      const params = mode === "analyse" ? { ...t.defaults, ...analysis } : { ...t.defaults };
      const result = AIR.get(`${type}/${mode}`) ?? AIR.set(`${type}/${mode}`, M.E.designAircraft({ type, mode, params })).get(`${type}/${mode}`);
      for (const [id, , Comp] of tabs) {
        try { all.push(...render(React.createElement(Comp, { type, mode, params, analysis, result, reference: M.REFERENCE_AIRCRAFT, setType() {}, setParamsFor() {}, onOpen() {} }), `aircraft ${type}/${mode}/${id}`).charts); }
        catch (e) { out.push(`aircraft ${type}/${mode}/${id}: threw ${e.message.slice(0, 120)}`); }
      }
    }
  }
  /* the trades tab draws this after its run button */
  if (!onlyTab) all.push(...render(React.createElement(M.ACharts.LineFamily, { family: [30, 40].map((y) => ({ y, row: [8, 9, 12].map((x) => ({ x, value: x * y })) })), xLabel: "AR", yLabel: "m", seriesLabel: "b =" }), "aircraft trades").charts);
  return { charts: all, out };
}
const AIR = new Map();
/* The drone studio reads its address once, when the module loads, so each
   tab is a fresh import of the same bundle. */
const DTABS = [...text("src/classes/drone/DroneStudio.jsx").slice(0, 60000).matchAll(/^\s*\["([a-z]+)",\s*"/gm)].map((m) => m[1]);
function traceCharts(M) {
  const trace = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5, alt: i, altCmd: 5, speed: 1, roll: 0, pitch: 0, yaw: 0, throttle: 0.5 }));
  try { return { charts: render(React.createElement(M.FlightTraces, { trace }), "drone flight trace").charts, out: [] }; }
  catch (e) { return { charts: [], out: [`drone flight trace: threw ${e.message.slice(0, 120)}`] }; }
}
async function droneCharts(M, onlyTab = null) {
  const all = [], out = [], file = fileOf.get(M);
  for (const t of onlyTab ? [onlyTab] : DTABS) {
    globalThis.window.location.search = `?mode=drone&dtab=${t}`;
    try {
      const m = await import(`${pathToFileURL(file).href}?d=${t}`);
      if (t === "trade") {
        renderToStaticMarkup(React.createElement(m.DroneStudio));
        const T = globalThis.setTimeout;
        globalThis.setTimeout = (f) => { f(); return 0; };
        try { globalThis.__tradeRun(); } finally { globalThis.setTimeout = T; }
        globalThis.__trade = globalThis.__tradeOut;
      }
      all.push(...render(React.createElement(m.DroneStudio), `drone ${t}`).charts);
      /* The Build tab's "Drone in detail" panel opens on See inside; its Estimate flight chart (CHG-098) is drawn
         from a second render of the tab with the panel opened on that view. */
      if (t === "build") {
        globalThis.__ddMode = "flight";
        try { all.push(...render(React.createElement(m.DroneStudio), `drone ${t}, Estimate flight`).charts.filter((c) => c.site.startsWith("src/classes/drone/detail/"))); }
        finally { globalThis.__ddMode = undefined; }
      }
    } catch (e) { out.push(`drone ${t}: threw ${e.message.slice(0, 120)}`); }
    globalThis.__trade = null;
  }
  globalThis.window.location.search = "";
  if (onlyTab) return { charts: all, out };
  const tr = traceCharts(M);
  all.push(...tr.charts); out.push(...tr.out);
  return { charts: all, out };
}
const generic = ({ charts, out }) => [...out, ...charts.flatMap((c) => [...markerFindings(c), ...slotFindings(c), ...legendFindings(c)])];

/* ── 5: the constraint diagram ──────────────────────────────────────── */
const G0 = 9.80665;
const textOf = (h) => unesc(h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "¦").replace(/(¦\s*)+/g, "¦"));
/* the gate's own ISA: troposphere, offset at constant pressure */
const isaRho = (h, dT = 0) => { const t = 288.15 - 0.0065 * h; return (101325 * (t / 288.15) ** (G0 / (287.05287 * 0.0065))) / (287.05287 * (t + dT)); };
const sized = (d, over) => { const p = { ...d.p, ...over }; return { ...d, p, SR: M0.runSizing(engineInputs(p)) }; };
/* a wing loading above and one below the wing limit's neighbourhood: the
   diagram has to reach both */
const LC = DESIGNS.find((d) => d.key === "liftcruise");
const CASES5 = [...DESIGNS, { ...sized(LC, { wingLoadingNm2: 2600, vCruise: 67 }), key: "liftcruise at W/S 2600, 67 m/s" }, { ...sized(LC, { wingLoadingNm2: 900, rateOfClimb: 12 }), key: "liftcruise at W/S 900, climb 12 m/s" }];
function constraintFindings(M) {
  const out = [];
  for (const d of CASES5) for (const imp of [false, true]) {
    const w = `${d.key}${imp ? ", imperial" : ""}`, U = M.makeUnits(imp), SR = d.SR, p = d.p;
    const { html, charts } = render(React.createElement(M.ConstraintDiagramTab, ctxFor(M, p, SR, imp)), w);
    out.push(...charts.flatMap(markerFindings));
    const t = textOf(html), kPL = imp ? 2.20462 / 1.34102 : 1, kWL = imp ? 0.020885 : 1, u = imp ? "lb/hp" : "kg/kW", uW = imp ? "lbf/ft²" : "N/m²";
    const own = SR.MTOW / SR.Phov, says = `${(own * kPL).toFixed(2)} ${u}`;
    const card = (l) => { const i = t.indexOf(`¦${l}¦`); return i < 0 ? "" : t.slice(i + l.length + 2).split("¦")[0]; };
    if (/\b(NaN|null|undefined)\b/.test(t)) out.push(`${w}: prints ${t.match(/\b(NaN|null|undefined)\b/)[0]}`);
    if (!t.includes(`the loop sizes hover at ${says}`)) out.push(`${w}: the loop's hover power loading ${says} is not stated`);
    if (!d.wing) {
      if (charts.length) out.push(`${w}: a chart against wing loading for a layout with no wing`);
      const stated = [parseFloat((t.split("hover line alone: ¦")[1] ?? "")), parseFloat(card("Design power loading"))];
      if (!html.includes("data-constraint-none") || stated.some((v) => !(Math.abs(v - own * kPL) < 0.0151))) out.push(`${w}: states ${stated.join(" and ")} ${u}, the design hovers at ${says}`);
      if (card("Wing loading (an input)") !== "—") out.push(`${w}: wing loading card reads "${card("Wing loading (an input)")}"`);
      continue;
    }
    const c = charts[0];
    if (!c) { out.push(`${w}: no diagram`); continue; }
    const X = axisOf(c.X), Y = axisOf(c.Y);
    const rho = isaRho(p.cruiseAlt, p.deltaISA ?? 0), V = p.vCruise, q = 0.5 * rho * V * V;
    /* W/P, kg/kW, of an aeroplane on the design's own polar, at load factor n and climb angle sine s */
    const aero = (ws, n = 1, s = 0) => 1000 / G0 / ((V / p.etaSys) * (s + (q * SR.CD0tot) / ws + (n * n * ws) / (q * Math.PI * p.AR * SR.eOsw)));
    const curve = (k) => (c.data ?? []).map((r) => [r.WS, r[k]]).filter((v) => Number.isFinite(v[1]));
    const sinG = p.rateOfClimb / V;
    for (const [k, f, tol, what] of [["hover", () => own, 1e-3, `MTOW/Phov ${own.toFixed(3)} kg/kW`], ["cruise", (x) => aero(x), 1e-3, "the design's own polar in level flight"],
      ["climb", (x) => aero(x, 1, sinG), 1e-3, "the polar with sin γ = RoC/V"], ["turn", (x) => aero(x, p.turnLoadFactor ?? 1.3), 1e-3, "the polar at the turn's load factor"]]) {
      const pts = curve(k), worst = pts.map(([x, y]) => [x, y, Math.abs(y / f(x) - 1)]).sort((a, b) => b[2] - a[2])[0];
      if (!worst) out.push(`${w}: no ${k} curve`);
      else if (worst[2] > tol) out.push(`${w}: ${k} curve at ${worst[1].toFixed(3)} kg/kW (W/S ${worst[0].toFixed(0)}), ${(worst[2] * 100).toFixed(1)} % from ${what}`);
    }
    if (Math.abs(aero(SR.WL) / (SR.MTOW / SR.Pcr) - 1) > 0.01) out.push(`${w}: cruise power loading at the design's wing loading ${aero(SR.WL).toFixed(3)}, the loop's ${(SR.MTOW / SR.Pcr).toFixed(3)} kg/kW`);
    if (!c.refs.some((k) => k.kind === "ReferenceDot" && Math.abs(k.x / SR.WL - 1) < 1e-9 && Math.abs(k.y / own - 1) < 1e-9)) out.push(`${w}: no dot at this design, ${SR.WL} N/m², ${own.toFixed(3)} kg/kW`);
    const D = M.constraintDiagram(p, { hasWing: true, CD0: SR.CD0tot, e: SR.eOsw, diskLoadingNm2: SR.DL_hover_Nm2, downloadFrac: SR.downloadFraction, hoverKappa: SR.coaxKappa * SR.twinKappa });
    /* the speeds in the page's own units (CHG-045): the US page printed m/s and a second, hand-converted pair in knots */
    const kV = imp ? 3600 / 1852 : 1, uV = imp ? "kts" : "m/s", it = D.impliedTransition;
    const band = `${(it.slowMS * kV).toFixed(0)}–${(it.fastMS * kV).toFixed(0)} ${uV}`, trans = `the ~${(41 * kV).toFixed(0)} ${uV} transition speed`;
    if (!t.includes(`¦${band}¦`)) out.push(`${w}: the speeds the wing carries the aircraft at are not stated as ${band}`);
    if (!t.includes(trans)) out.push(`${w}: the fitted transition speed is not stated as "${trans}"`);
    /* N-162 (CHG-054): the climb line names a rate of climb, a vertical speed: ft/min on the US page, from the foot's
       definition (0.3048 m), never knots */
    const climbName = c.series.find((s) => s.dataKey === "climb")?.name ?? "";
    const rocSays = imp ? `Climb at ${Math.round((p.rateOfClimb / 0.3048) * 60)} ft/min` : `Climb at ${+p.rateOfClimb.toFixed(1)} m/s`;
    if (climbName !== rocSays) out.push(`${w}: the climb line is named "${climbName}", not "${rocSays}"`);
    const ms = t.search(/\bm\/s\b/);
    if (imp && ms >= 0) out.push(`${w}: m/s on the US page: "…${t.slice(Math.max(0, ms - 40), ms + 3)}"`);
    const lines = layer(c.svg, "recharts-reference-line").map((s) => ({ x: at((s.match(/<line[^>]*>/) || [""])[0], "x1"), label: unesc([...s.matchAll(/<tspan[^>]*>([^<]*)/g)].map((k) => k[1]).join(" ")) }));
    for (const [tag, x] of [["wing limit", D.stallWS], ["this design", SR.WL]]) {
      const l = lines.find((k) => k.label.startsWith(tag));
      if (!l) out.push(`${w}: "${tag}" line not drawn`);
      else {
        if (Math.abs(l.x - X.scale(x)) > 0.6) out.push(`${w}: "${tag}" line at ${X.scale.invert(l.x).toFixed(0)} N/m², its value is ${x.toFixed(0)}`);
        if (Math.abs(+l.label.slice(tag.length) / (x * kWL) - 1) > 0.01) out.push(`${w}: "${l.label}", its value is ${(x * kWL).toPrecision(4)} ${uW}`);
      }
    }
    if (!c.x[0].label.value.includes(`(${uW})`) || !c.y[0].label.value.includes(`(${u})`)) out.push(`${w}: axis titles "${c.x[0].label.value}", "${c.y[0].label.value}"`);
    const dp = D.designPoint;
    if (!dp || Math.abs(dp.WS / D.stallWS - 1) > 1e-9) out.push(`${w}: the corner is at ${dp?.WS?.toFixed(1)} N/m², the wing limit is ${D.stallWS.toFixed(1)}`);
    else {
      const low = Math.min(own, aero(D.stallWS), aero(D.stallWS, 1, sinG), aero(D.stallWS, p.turnLoadFactor ?? 1.3));
      if (Math.abs(dp.WP_kgPerKW / low - 1) > 1e-3) out.push(`${w}: the corner is at ${dp.WP_kgPerKW.toFixed(3)} kg/kW, the lowest limit there at ${low.toFixed(3)}`);
      if (Math.abs(parseFloat(card("Design power loading")) - low * kPL) > 0.0151) out.push(`${w}: power loading card "${card("Design power loading")}", the corner is at ${(low * kPL).toFixed(2)} ${u}`);
    }
    if (Math.abs(parseFloat(card("Wing loading (an input)")) / (SR.WL * kWL) - 1) > 0.01 || !card("Wing loading (an input)").endsWith(uW)) out.push(`${w}: wing loading card "${card("Wing loading (an input)")}", the design's is ${(SR.WL * kWL).toPrecision(4)} ${uW}`);
    if (!(SR.WL <= X.scale.domain()[1] && own <= Y.scale.domain()[1])) out.push(`${w}: the design is off the diagram`);
  }
  /* a hover line out of the way, so that the wing-borne curves set the corner */
  const p = LC.p, SR = LC.SR, V = p.vCruise, rho = isaRho(p.cruiseAlt, p.deltaISA ?? 0), q = 0.5 * rho * V * V, n = p.turnLoadFactor ?? 1.3;
  const D = M.constraintDiagram(p, { hasWing: true, CD0: SR.CD0tot, e: SR.eOsw, diskLoadingNm2: 1 });
  const at1 = (s, k) => p.etaSys / (V * (s + (q * SR.CD0tot) / D.stallWS + (k * k * D.stallWS) / (q * Math.PI * p.AR * SR.eOsw)));
  const low = Math.min(at1(0, 1), at1(p.rateOfClimb / V, 1), at1(0, n));
  if (D.binding === "hover" || Math.abs(D.designPoint.WP / low - 1) > 2e-5) out.push(`with no hover limit: corner W/P ${D.designPoint.WP}, the lowest curve at the wing limit is ${low}`);
  return out;
}

/* ── 6: the sensitivity panel sizes the app's aircraft ──────────────── */
async function sensFindings(M) {
  const out = [];
  for (const d of DESIGNS) {
    const S = await sensOf(M, d, [0]);
    for (const k of Object.keys(S)) {
      const b = S[k].find((r) => r.delta === 0);
      if (!b || Math.abs(b.MTOW / d.SR.MTOW - 1) > 1e-9) { out.push(`${d.key}: "${k}" sweep's base is ${b?.MTOW?.toFixed(0)} kg, the app sizes ${d.SR.MTOW.toFixed(0)}`); break; }
    }
  }
  const d = LC;
  for (const imp of [false, true]) {
    globalThis.__sens = SENS;
    globalThis.__sensParam = "payload";
    const { html, charts } = render(React.createElement(M.SensitivityAnalysis, { params: d.p, SR: d.SR, SC: M.SC, TTP: {}, U: M.makeUnits(imp) }), imp ? "imperial" : "SI");
    globalThis.__sens = globalThis.__sensParam = null;
    const c = charts[0], w = imp ? "imperial" : "SI", t = textOf(html);
    if (!c) { out.push("the sweep is not drawn"); continue; }
    for (const [k, v, want, u] of [["Etot", 60.5, 60.5, "kWh"], ["MTOW", 2000, imp ? 4409.24 : 2000, imp ? "lb" : "kg"]]) {
      const got = c.tip?.formatter?.(v, k, { dataKey: k })?.[0] ?? "";
      if (Math.abs(parseFloat(got) / want - 1) > 0.005 || !got.endsWith(` ${u}`)) out.push(`${w} tooltip of ${k} ${v}: "${got}", not ${want} ${u}`);
    }
    const base = parseFloat((t.split("— base: ¦")[1] ?? "").split("¦")[0]), want = d.p.payload * (imp ? 2.20462 : 1);
    if (!(Math.abs(base / want - 1) < 0.005)) out.push(`${w}: payload sweep's base reads ${base}, the payload is ${want.toFixed(0)} ${imp ? "lb" : "kg"}`);
  }
  return out;
}

const BAND = (d) => staticMarginCriterion(d.p);
/* ── 7: the stability tab ───────────────────────────────────────────── */
function stabilityFindings(M) {
  const out = [];
  for (const d of DESIGNS) {
    const { charts } = render(React.createElement(M.StabilityTab, ctxFor(M, d.p, d.SR, false)), d.key);
    const cg = charts.find((c) => c.series.some((s) => s.dataKey === "cgAlt")), sm = charts.find((c) => c.series.some((s) => s.dataKey === "sm"));
    if (!cg) { out.push(`${d.key}: no CG chart`); continue; }
    const np = cg.refs.some((r) => r.label?.value === "NP");
    if (np !== d.wing) out.push(`${d.key}: the neutral point is ${np ? "marked on a layout that has none" : "not marked"}`);
    if (!d.wing) { if (sm) out.push(`${d.key}: a static margin chart for a layout with no margin`); continue; }
    if (!sm) { out.push(`${d.key}: no static margin chart`); continue; }
    if (!sm.series.some((s) => s.dataKey === "smAlt")) out.push(`${d.key}: the payload-first margins are not drawn`);
    const want = [BAND(d).smMin, BAND(d).smMax].filter(Number.isFinite).map((v) => +(v * 100).toFixed(1)).join(","), got = sm.refs.map((r) => r.y).join(",");
    if (got !== want) out.push(`${d.key}: the margin band is drawn at ${got} %, the design's is ${want} %`);
    /* the payload-first branch is its own: mid-loading it differs from the battery-first one */
    if (sm.data.every((r) => r.sm === r.smAlt)) out.push(`${d.key}: the two branches are the same points`);
    for (const r of sm.data) if (Math.abs(r.smAlt - (d.SR.xNP - r.cgAlt) / d.SR.MAC * 100) > 0.6) { out.push(`${d.key}: payload-first margin ${r.smAlt} % at CG ${r.cgAlt} m is not (xNP − xCG)/MAC`); break; }
  }
  return out;
}

/* ── 8: the drag pie ────────────────────────────────────────────────── */
function pieFindings(M) {
  const out = [], seen = new Map();
  for (const dark of [true, false]) {
    M.applyTheme(dark);
    seen.clear();
    for (const d of DESIGNS.filter((x) => x.SR.dragComp?.length)) {
      const html = renderToStaticMarkup(React.createElement(M.DragPie, { SR: d.SR, SC: M.SC, TTP: {} }));
      const f = [...html.matchAll(/<path[^>]*class="recharts-sector"[^>]*>/g)].map((m) => (m[0].match(/\sfill="([^"]*)"/) || [])[1]?.toLowerCase());
      const names = d.SR.dragComp.map((c) => c.name), total = d.SR.dragComp.reduce((s, c) => s + c.val, 0);
      if (f.length !== names.length) { out.push(`${d.key}: ${f.length} wedges for ${names.length} components`); continue; }
      if (new Set(f).size !== f.length) out.push(`${d.key}${dark ? "" : ", light"}: ${names.filter((_, i) => f.indexOf(f[i]) !== i).join(", ")} share a colour with another part`);
      names.forEach((n, i) => {
        if (seen.has(n) && seen.get(n) !== f[i]) out.push(`${d.key}: ${n} is ${f[i]}, on another layout ${seen.get(n)}`);
        seen.set(n, f[i]);
        if (!unesc(html).includes(`${n} ${((d.SR.dragComp[i].val / total) * 100).toFixed(1)}%`)) out.push(`${d.key}: the legend does not give the share of ${n}`);
      });
    }
  }
  M.applyTheme(true);
  return out;
}
/* ── 8b: marks and cells whose value the generic checks cannot know ─── */
function valueFindings(M) {
  const out = [], d = LC, p = { ...d.p, twRatio: 1.23 };
  globalThis.__sweep = { key: M.sweepKey(p), ...TW };
  const cv = render(React.createElement(M.ConvergenceTab, ctxFor(M, p, d.SR, false)), "T/W 1.23").charts.find((c) => c.x[0]?.dataKey === "tw");
  globalThis.__sweep = null;
  if (!cv) out.push("the T/W sweep is not drawn");
  else if (!cv.refs.some((r) => Math.abs(r.x - 1.23) < 1e-9)) out.push(`the T/W sweep marks ${cv.refs.map((r) => r.x).join(", ")}, the design is at 1.23`);
  for (const k of DESIGNS) {
    const pr = render(React.createElement(M.PerformanceTab, ctxFor(M, k.p, k.SR, false)), k.key).charts.find((c) => c.x[0]?.dataKey === "payload");
    if (!pr?.refs.some((r) => r.kind === "ReferenceDot" && r.x === k.p.payload && r.y === k.SR.totalRange)) out.push(`${k.key}: no mark at the design's payload and range on the payload-range chart`);
  }
  /* the level lines of a much quieter aircraft, and round distances in both units */
  const quiet = { ...d.SR, ...Object.fromEntries(Object.entries(d.SR).filter(([k, v]) => /^dBA_/.test(k) && Number.isFinite(v)).map(([k, v]) => [k, v - 40])), bpfHarmonics: d.SR.bpfHarmonics.map((h) => ({ ...h, SPL: h.SPL - 40 })) };
  for (const imp of [false, true]) {
    const cs = render(React.createElement(M.NoiseTab, ctxFor(M, d.p, quiet, imp)), `40 dB quieter${imp ? ", imperial" : ""}`).charts, line = cs.find((c) => c.x[0]?.dataKey === "r");
    out.push(...cs.flatMap(markerFindings));
    if (line?.refs.map((r) => r.y).sort().join() !== "55,65,70,75") out.push("the noise chart does not draw 55, 65, 70 and 75 dBA");
    const bad = (line ? tickTexts(line.svg, "x")[0] : []).filter((t) => !/^[125]0*$|^0\.0*[125]$/.test(t.text.replace(/,/g, "")));
    if (bad.length) out.push(`noise distance axis (${imp ? "imperial" : "SI"}): ticks ${bad.map((t) => t.text).join(", ")}`);
  }
  globalThis.__bem = BEM.get(d.key);
  const cd = render(React.createElement(M.BEMPanel, { params: d.p, SR: d.SR, SC: M.SC, U: M.makeUnits(false) }), d.key).charts.flatMap((c) => c.series.filter((s) => s.name === "Cd×10").map((s) => [c, s]))[0];
  globalThis.__bem = null;
  if (!cd) out.push("no Cd×10 line");
  else if (cd[0].data.some((r) => Math.abs(val(r, cd[1].dataKey) - 10 * r.Cd) > 1e-12)) out.push("the line called Cd×10 does not plot ten times Cd");
  /* the Pareto table in the display unit */
  for (const imp of [false, true]) {
    const R0 = DSE.get(d.key), R = { ...R0, pts: R0.pts.map((q) => ({ ...q, pareto: true })) };
    globalThis.__dse = { results: R };
    const html = renderToStaticMarkup(React.createElement(M.DesignSpacePanel, { params: d.p, SR: d.SR, runSizingFn: M.runSizing, SC: M.SC, TTP: {}, U: M.makeUnits(imp), onApply: noop }));
    globalThis.__dse = null;
    const t = textOf(html), [uD, uM, uL, kD, kM, kL] = imp ? ["nm", "lb", "ft", 0.539957, 2.20462, 3.28084] : ["km", "kg", "m", 1, 1, 1];
    const head = `¦Range ${uD}¦Payload ${uM}¦MTOW ${uM}¦Batt ${uM}¦Energy kWh¦L/D¦SM %¦Span ${uL}¦`;
    if (!t.includes(head)) { out.push(`design space table (${imp ? "imperial" : "SI"}): its header is not ${head}`); continue; }
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((k) => parseFloat(k[1].replace(/<[^>]*>/g, "").replace(/,/g, "")))).filter((r) => r.length >= 10);
    if (!rows.length) out.push("design space table: no rows");
    for (const r of rows) if (!R.pts.some((q) => [[0, q.range * kD], [1, q.payload * kM], [2, q.MTOW * kM], [3, q.Wbat * kM], [7, q.bWing * kL]].every(([i, v]) => Math.abs(r[i] / v - 1) < 0.01))) { out.push(`design space table (${imp ? "imperial" : "SI"}): row ${r.slice(0, 8).join(", ")} is none of the points in ${uD}, ${uM}, ${uL}`); break; }
  }
  return out;
}
/* ── 10: the V-tail plots ───────────────────────────────────────────── */
const VT = DESIGNS.filter((d) => d.wing && capabilitiesFor(d.p.configType, d.p.nPropHover).tailType !== "conventional");
const VCASES = [...VT.map((d) => [d.key, d, {}]),
  ["tail at the dihedral input", LC, { autoVtGamma: false, vtGamma: 52 }],
  ["dihedral input 22", LC, { vtGamma: 22 }],
  ["taper 0.5, wing t/c 0.12, chord 0.34", LC, { vtTaper: 0.5, tc: 0.12, vtRuddervatorChordFrac: 0.34 }],
  ["a small tail, Ch 0.15 and short travel", LC, { vtCh: 0.15 }]]
  .map(([name, d, over]) => { const p = { ...d.p, ...over }; return { name, p, SR: Object.keys(over).length ? M0.runSizing(engineInputs(p)) : d.SR }; });
/* the engine itself at other inputs, run once for all the mutants */
const VRUN = new Map();
const engineAt = (c, over) => { const k = `${c.name} ${JSON.stringify(over)}`; if (!VRUN.has(k)) VRUN.set(k, M0.runSizing(engineInputs({ ...c.p, ...over }))); return VRUN.get(k); };
const DEG = Math.PI / 180;
function vtailFindings(M) {
  const out = [];
  for (const c of VCASES) for (const imp of [false, true]) {
    const { SR, p } = c, w = `V-tail, ${c.name}${imp ? ", imperial" : ""}`, U = M.makeUnits(imp);
    const { html, charts } = render(React.createElement(M.VTailTab, ctxFor(M, p, SR, imp)), w);
    out.push(...charts.flatMap(markerFindings), ...charts.flatMap(slotFindings));
    if (charts.length !== 5) { out.push(`${w}: ${charts.length} plots, not 5`); continue; }
    const [split, area, pitch, yaw, chord] = charts;
    const read = (k, x) => {
      const P = k.data.map((q) => [q.x, val(q, k.series[0].dataKey)]), i = P.findIndex((q, j) => j + 1 < P.length && q[0] <= x && x <= P[j + 1][0]);
      return i < 0 ? NaN : P[i][1] + ((P[i + 1][1] - P[i][1]) * (x - P[i][0])) / (P[i + 1][0] - P[i][0]);
    };
    const near = (what, got, want, tol) => { if (!(Math.abs(got - want) <= tol)) out.push(`${w}: ${what} ${Number(got).toFixed(3)}, the engine's is ${Number(want).toFixed(3)}`); };
    const dot = (k, what, x, y, tx) => {
      const q = k.refs.filter((z) => z.kind === "ReferenceDot");
      if (q.length !== 1 || !(Math.abs(q[0].x - x) <= tx && q[0].y === y)) out.push(`${w}: ${what} dot at ${q.map((z) => `${z.x}, ${z.y}`).join("; ") || "nowhere"}, the design is at ${x.toFixed(2)}, ${y}`);
    };
    /* the dihedral built, from the areas the engine returns */
    const built = Math.acos(Math.sqrt(SR.Sh_eff / SR.Svt_total)) / DEG;
    const need = (g) => Math.max(SR.Sh_req / Math.cos(g * DEG) ** 2, SR.Sv_req / Math.sin(g * DEG) ** 2);
    for (const g of [20, 30, 45, 60, 70]) near(`area of both panels at ${g}°`, read(area, g), need(g), 0.004 * need(g));
    near("area at the dihedral built", read(area, built), SR.Svt_total, 0.003 * SR.Svt_total);
    dot(area, "area", built, SR.Svt_total, 0.08);
    for (const [k, n] of [[split, "authority"], [area, "area"]]) {
      const at_ = (t) => k.refs.find((z) => z.label?.value?.startsWith(t))?.x;
      if (!(Math.abs(at_("built") - built) <= 0.08)) out.push(`${w}: ${n} plot marks the built dihedral at ${at_("built")}, it is ${built.toFixed(2)}`);
      if (Math.abs(built - p.vtGamma) > 0.1 && at_("input") !== p.vtGamma) out.push(`${w}: ${n} plot marks the input at ${at_("input")}, it is ${p.vtGamma}`);
    }
    for (const g of [20, 35, 50, 70]) for (const [k, f] of [["pitch", Math.cos], ["yaw", Math.sin]]) near(`${k} share at ${g}°`, split.data.find((q) => q.x === g)?.[k], 100 * f(g * DEG) ** 2, 1e-6);
    /* a tail BUILT at g is the engine told to keep g (CHG-135) */
    for (const g of [25, 40, 55, 68]) near(`pitch trim of a tail built at ${g}°`, read(pitch, g), engineAt(c, { vtGamma: g, autoVtGamma: false }).delta_rv_deg, 0.02 + 0.004 * Math.abs(SR.delta_rv_deg));
    near("pitch trim at the design", read(pitch, built), SR.delta_rv_deg, 0.02);
    dot(pitch, "pitch trim", built, SR.delta_rv_deg, 0.08);
    for (const b of [0, 5, 10]) near(`yaw trim at β ${b}°`, read(yaw, b), (SR.delta_yaw_rv_deg * b) / 2, 0.02 + 0.01 * b);
    dot(yaw, "yaw trim", 2, SR.delta_yaw_rv_deg, 1e-9);
    for (const cf of [0.25, 0.3, 0.36, 0.4]) near(`pitch trim at ${cf * 100} % chord`, read(chord, cf * 100), engineAt(c, { vtRuddervatorChordFrac: cf }).delta_rv_deg, 0.02);
    dot(chord, "chord", SR.rvChordFrac * 100, SR.delta_rv_deg, 1e-9);
    if (SR.rvChordRequired != null && SR.rvChordRequired !== SR.rvChordFrac && !chord.refs.some((z) => Math.abs(z.x - 100 * SR.rvChordRequired) < 0.01)) out.push(`${w}: the least chord, ${(100 * SR.rvChordRequired).toFixed(1)} %, is not marked`);
    for (const [k, n] of [[pitch, "pitch"], [yaw, "yaw"], [chord, "chord"]]) {
      const l = k.refs.filter((z) => z.kind === "ReferenceLine" && z.y != null), want = n !== "yaw" && SR.delta_rv_deg < 0 ? -15 : 15;
      if (l.length !== 1 || l[0].y !== want || l[0].label?.value !== `${want}° limit`) out.push(`${w}: ${n} plot's limit is ${l.map((z) => `${z.y} "${z.label?.value}"`).join(", ") || "not drawn"}, the engine's is ${want}°`);
    }
    const t = textOf(html), has = (x) => { if (!t.includes(x)) out.push(`${w}: does not say "${x}"`); };
    const both = Math.abs(SR.delta_rv_deg) + Math.abs(SR.delta_yaw_rv_deg), grade = (v) => (v <= 15 ? "Within limit" : "Exceeds");
    for (const x of [`¦Taper ratio¦${SR.vtTaper.toFixed(2)}¦`, `¦t/c¦${(SR.vtTC * 100).toFixed(1)}%¦`, `${(SR.rvChordFrac * 100).toFixed(0)}% chord`, "¦±15°¦",
      `¦Both on one panel¦${both.toFixed(2)}°¦`, `¦Pitch¦${grade(Math.abs(SR.delta_rv_deg))}¦`, `¦Pitch + yaw¦${grade(both)}¦`]) has(x);
    /* The built angle as printed. The page derives it from Sv_req/Sh_req, this gate from Sh_eff/Svt_total, each
       from the engine's 3-place outputs; on this gate's 14 cases they differ by up to 0.0069°, and near x.x5°
       they print different tenths (CHG-063: 53.5454° and 53.5523° on the small tail). Half a tenth and 0.02°
       covers that: the worst innocent gap is 0.052°. The input printed instead is off by degrees, a whole-degree
       rounding by up to 0.5°. */
    const bm = /Built at ([\d.]+)° · input ([\d.]+)°/.exec(t);
    if (!bm || Math.abs(+bm[1] - built) > 0.07 || +bm[2] !== p.vtGamma)
      out.push(`${w}: says "${bm ? bm[0] : "no built angle"}", built ${built.toFixed(3)}°, input ${p.vtGamma}°`);
    const says = t.match(/CS-23|FAR 23|±20°|NACA 0009/);
    if (says) out.push(`${w}: still says "${says[0]}"`);
    const spans = [...html.matchAll(/<text[^>]*>([^<]*(?:<!-- -->[^<]*)*)<\/text>/g)].map((m) => unesc(m[1].replace(/<!-- -->/g, ""))).filter((x) => x === `${U.len(SR.bvt_panel)} ${U.lenU}`);
    if (spans.length !== 2) out.push(`${w}: the rear view does not give the panel span as ${U.len(SR.bvt_panel)} ${U.lenU} on both panels`);
    const arm = html.match(/<line x1="0" y1="0" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/), drawn = arm ? Math.atan2(-arm[2], Math.abs(arm[1])) / DEG : NaN;
    if (!(Math.abs(drawn - built) <= 0.1)) out.push(`${w}: the rear view draws ${drawn.toFixed(1)}°, the tail is built at ${built.toFixed(1)}°`);
  }
  /* the grades are against the engine's limit, not 20 degrees; a section
     with a nose-up moment trims the other way */
  const say = (over) => textOf(render(React.createElement(M.VTailTab, ctxFor(M, LC.p, { ...LC.SR, ...over }, false)), "graded").html);
  if (!say({ delta_rv_deg: 17, delta_yaw_rv_deg: 1 }).includes("¦Pitch¦Exceeds¦")) out.push("a pitch trim of 17° is passed against a limit of 15°");
  const t2 = say({ delta_rv_deg: 9, delta_yaw_rv_deg: 8 });
  if (!t2.includes("¦Pitch¦Within limit¦") || !t2.includes("¦Pitch + yaw¦Exceeds¦")) out.push("9° of pitch and 8° of yaw on one panel are passed against a limit of 15°");
  const up = { ...LC.SR, selAF: { ...LC.SR.selAF, CM: 0.02 }, delta_rv_deg: -LC.SR.delta_rv_deg * 0.02 / Math.abs(LC.SR.selAF.CM) };
  const cu = render(React.createElement(M.VTailTab, ctxFor(M, LC.p, up, false)), "nose-up section").charts;
  out.push(...cu.flatMap(markerFindings));
  for (const k of [cu[2], cu[4]]) {
    if (!k?.data.every((q) => val(q, k.series[0].dataKey) < 0)) out.push("a section with a nose-up moment does not trim upward");
    if (!k?.refs.some((z) => z.y === -15)) out.push("a section with a nose-up moment has no upward limit");
  }
  return out;
}
const TW = M0.runSweeps((x) => M0.runSizing(engineInputs(x)), { ...LC.p, twRatio: 1.23 });

/* ── 9: the sizing calls ────────────────────────────────────────────── */
/* [file, what the call starts with, why it is right] */
const CALLS_OK = [
  ["src/App.jsx", "engineInputs(deferredParams,deferredCustomAF)", "the app's own run, on the deferred copy of the airfoil"],
  ["src/data/vsp-models.js", "runSizingFn(p)", "the parameters come from the caller's buildParams, which is the next line"],
  ["src/tabs/VspModelsTab.jsx", "engineInputs({ ...base, vCruise: V,", "published OpenVSP models, sized without the user's section"],
  ["src/engine/configuration.js", "runSizingFn({ ...baseParams, configType: key, nPropHover: N,", "the rotor diameter and T/W solvers (F-19, open, for the model corrections)"],
  ["src/lib/designfile.js", "engineInputs(inputs, customAirfoil)", "the design file passes its own"],
  ["src/lib/designfile.js", "engineInputs(record.inputs, record.customAirfoil)", "the design file passes its own"],
  ["src/lib/domain.js", "engineInputs(params)", "reads the range with its reserve; nothing is sized"],
];
const FED = ["SensPanel", "SensitivityAnalysis", "DesignSpacePanel", "AIAssistantPanel"];
function callFindings(mutate = []) {
  const out = [];
  for (const p of walkAll("src")) {
    let s = text(p);
    for (const m of mutate.filter((q) => p.endsWith(q.file))) s = applyOne(p, s, m);
    const blank = (c) => c.replace(/[^\n]/g, " ");
    const code = s.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:])\/\/[^\n]*/g, (c) => blank(c));
    const ok = (i) => CALLS_OK.some(([f, t]) => f === p && code.startsWith(t, i));
    for (const m of code.matchAll(/(?<!function )\b(runSizing|runSizingFn)\(/g)) {
      const i = m.index + m[0].length;
      if (!code.startsWith("engineInputs(", i) && !ok(m.index)) out.push(`${p}: ${code.slice(m.index, m.index + 60).split("\n")[0]}: sized without engineInputs`);
    }
    for (const m of code.matchAll(/(?<!function )\bengineInputs\(/g)) {
      let depth = 1, i = m.index + m[0].length, brace = 0, start = i;
      const args = [];
      for (; i < code.length && depth; i++) {
        const ch = code[i];
        if (ch === "(") depth++; else if (ch === ")") depth--; else if ("{[".includes(ch)) brace++; else if ("}]".includes(ch)) brace--;
        if ((ch === "," && depth === 1 && !brace) || !depth) { args.push(code.slice(start, i).trim()); start = i + 1; }
      }
      if (!ok(m.index) && !/^(customAirfoil|customAFData)(\s*\?\?\s*null)?$/.test(args[1] ?? "")) out.push(`${p}: ${code.slice(m.index, i).split("\n")[0].slice(0, 70)}: does not pass the pasted airfoil`);
    }
    for (const m of code.matchAll(new RegExp(`<(${FED.join("|")})\\b[^>]*>`, "g")))
      if (!/customAirfoil=\{customAFData\}/.test(m[0])) out.push(`${p}: <${m[1]}> is not given the pasted airfoil`);
  }
  return out;
}

/* ── 11: the text of the charts ─────────────────────────────────────── */
/* linear ticks at even steps, no two that read the same, no name on its own line */
const linear = (c, o) => !(o === "left" || o === "right" ? c.y : c.x).some((p) => p.scale === "log");
function evenOf(c) {
  const out = [], say = (text) => out.push({ site: c.site, where: c.where, text });
  for (const o of ["left", "right", "top", "bottom"]) {
    const k = o === "left" || o === "right" ? "y" : "x";
    const t = [...c.svg.matchAll(/<text\b([^>]*)>([^]*?)<\/text>/g)].filter((q) => /axis-tick-value/.test(q[1]) && q[1].includes(`orientation="${o}"`)).map((q) => ({ p: at(q[1], k), s: unesc(q[2].replace(/<[^>]*>/g, "")) }));
    if (t.some((q) => !Number.isFinite(parseFloat(q.s.replace(/[$,]/g, ""))))) continue;
    if (new Set(t.map((q) => q.s)).size < t.length) say(`the ${o} axis prints one number twice: ${t.map((q) => q.s).join(" ")}`);
    const d = t.slice(1).map((q, i) => Math.abs(q.p - t[i].p));
    if (linear(c, o) && d.length > 1 && Math.max(...d) / Math.min(...d) > 1.05) say(`the ${o} axis has uneven ticks: ${t.map((q) => q.s).join(" ")}`);
  }
  for (const r of c.refs) if (r.kind === "ReferenceLine" && (typeof r.label === "string" || (r.label?.value !== undefined && !r.label.position))) say(`"${r.label.value ?? r.label}" is struck through by its own line`);
  return out;
}
const boxesOf = (c) => textFindings(c.svg, { all: ["left", "right", ...(c.x.some((p) => p.interval === 0) ? ["bottom", "top"] : [])] })
  .map((f) => ({ site: c.site, where: c.where, text: f.kind === "clip" ? `"${f.t}" leaves the chart by ${f.px.toFixed(0)} px` : `"${f.t}" overprint by ${f.px.toFixed(0)} px` }));
const textLine = (f) => `${f.site} (${f.where}): ${f.text}`;
/* one line per chart and text; the first design that shows it */
const textLines = (cs) => [...new Map(cs.flatMap(boxesOf).map((f) => [f.site + f.text.replace(/[\d.]+/g, "#"), textLine(f)])).values()];
async function atWidth(w, run) { globalThis.__width = w; try { return await run(); } finally { globalThis.__width = undefined; } }
function estimatorFindings() {
  const out = [], svg = (s) => `<svg class="recharts-surface" width="200" height="100">${s}</svg>`;
  const is = (name, s, want, o) => { const f = textFindings(svg(s), o).map((x) => x.kind).join(" "); if (f !== want) out.push(`estimator, ${name}: "${f}", not "${want}"`); };
  is("a text inside", '<text x="20" y="50" font-size="10">ten chars</text>', "");
  is("past the right edge", '<text x="150" y="50" font-size="10">ten chars.</text>', "clip");
  is("the same, ending there", '<text x="198" y="50" font-size="10" text-anchor="end">ten chars.</text>', "");
  is("the same, as a style", '<text x="198" y="50" font-size="10" text-anchor="start" style="text-anchor:end">ten chars.</text>', "");
  is("above the top", '<text x="20" y="4" font-size="10">top</text>', "clip");
  is("on its side, from the middle up", '<text x="20" y="50" font-size="10" text-anchor="start" transform="rotate(-90, 20, 50)">eleven char</text>', "clip");
  is("on its side, centred", '<text x="20" y="50" font-size="10" text-anchor="middle" transform="rotate(-90, 20, 50)">eleven char</text>', "");
  is("two over each other", '<text x="20" y="50" font-size="10">one</text><text x="30" y="55" font-size="10">two</text>', "over");
  is("two rows", '<text x="20" y="50" font-size="10">one</text><text x="20" y="62" font-size="10">two</text>', "");
  is("a slanted one clear of one it would box with", '<text x="60" y="30" font-size="10" transform="rotate(45, 60, 30)">slanted text</text><text x="10" y="90" font-size="10">flat</text>', "");
  is("a slanted one over another", '<text x="60" y="30" font-size="10" transform="rotate(45, 60, 30)">slanted text</text><text x="80" y="60" font-size="10">flat</text>', "over");
  const tick = (o, y, t) => `<text orientation="${o}" width="50" class="recharts-text recharts-cartesian-axis-tick-value" x="60" y="${y}" font-size="10" text-anchor="end"><tspan x="60" dy="0.355em">${t}</tspan></text>`;
  is("ticks of one axis", tick("bottom", 50, "100") + tick("bottom", 55, "200"), "");
  is("ticks of one axis that draws all", tick("bottom", 50, "100") + tick("bottom", 55, "200"), "over", { all: ["bottom"] });
  is("a name wrapped at the axis over the next row", tick("left", 50, "Flight controls") + tick("left", 64, "Wing"), "over");
  is("a name that fits", tick("left", 50, "Controls") + tick("left", 64, "Wing"), "");
  try { textBoxes(svg('<text transform="translate(3,4)">x</text>')); out.push("estimator: a move it cannot follow was read"); } catch { /* it says so */ }
  return out;
}
/* labels beside level lines: 12 px apart, in the order of the lines, on the plot */
function levelFindings(M) {
  const out = [];
  for (const [v, want] of [[[9, 1], [0, 0]], [[10, 9.9], [0, 11]], [[0.1, 0], [-11, 0]], [[9.9, 10], [11, 0]], [[5, 5.1, 4.9], [11, 0, 22]], [[0.2, 0.1, 0], [-22, -11, 0]]]) {
    const got = M.labelShifts(v, 0, 10, 100).map((x) => +x.toFixed(6));
    const p = v.map((x, i) => 100 - 10 * x + got[i]);
    if (got.join() !== want.join()) out.push(`levels ${v}: labels moved ${got}, not ${want}`);
    if (p.some((y, i) => p.some((z, j) => j > i && Math.abs(y - z) < 12 - 1e-6))) out.push(`levels ${v}: labels closer than 12 px`);
    if (p.some((y) => y < -1e-6 || y > 100 + 1e-6)) out.push(`levels ${v}: a label off the plot`);
  }
  /* On every design whose level lines lie close enough for their names to be moved.
     This was the lift+cruise alone, until its eight rotors (CHG-142) moved its CG
     lines apart and left nothing to move; whichever designs it is, one must exist,
     or the tab's shifting goes untested. */
  const lc = DESIGNS.find((q) => q.key === "liftcruise"), p4 = { ...lc.p, nPropHover: 4 };
  p4.propDiam = solveRotorDiameter("liftcruise", p4, M0.runSizing, { seedMTOW: lc.SR.MTOW })?.propDiam ?? p4.propDiam;
  const four = { key: "liftcruise at four rotors", p: p4, SR: M0.runSizing(engineInputs(p4)), wing: true };
  let moved = 0;
  for (const d of [...DESIGNS, four]) {
    const c = render(React.createElement(M.StabilityTab, ctxFor(M, d.p, d.SR, false)), d.key).charts.find((q) => q.site === `${"src/tabs/StabilityTab.jsx"}#2`);
    if (!c) continue;
    const lv = c.refs.filter((r) => /^(NP|OEW|MTOW)$/.test(r.label?.value)), [lo, hi] = c.y[0].domain;
    const want = M.labelShifts(lv.map((r) => r.y), lo, hi, 127);
    if (want.some((w) => w !== 0)) moved++;
    /* a wingless design has no neutral point: its two CG lines */
    if (lv.length !== (d.wing ? 3 : 2) || lv.some((r, i) => Math.abs((r.label.dy ?? 0) - want[i]) > 1e-9)) out.push(`${d.key}: the stability tab's level names are not moved as their lines lie (${lv.map((r) => r.label.value).join(" ")})`);
  }
  if (!moved) out.push("no design's level names lie close enough to be moved: the tab's shifting goes untested");
  return out;
}
function weightChartFindings(M) {
  const out = [];
  for (const d of DESIGNS) {
    const r = render(React.createElement(M.StabilityTab, ctxFor(M, d.p, d.SR, false)), d.key);
    const c = r.charts.find((q) => q.layout === "vertical"), names = c?.data.map((q) => q.name) ?? [];
    if (!unesc(r.html).includes(`Empty Weight Breakdown — ${d.SR.weightBreakBasis}`)) out.push(`${d.key}: the empty weight chart does not name its method (${d.SR.weightBreakBasis})`);
    if (names.length !== d.SR.weightBreak.length) out.push(`${d.key}: ${names.length} weight rows of ${d.SR.weightBreak.length}`);
    for (const n of names) if (/^[a-z]/.test(n) || /[a-z][A-Z]/.test(n)) out.push(`${d.key}: the weight row "${n}" is a name from the code`);
    if (new Set(names).size !== names.length) out.push(`${d.key}: two weight rows of one name`);
    if (c?.y[0].interval !== 0) out.push(`${d.key}: a browser may leave out weight rows' names`);
  }
  return out;
}

/* ── Running ────────────────────────────────────────────────────────── */
const t0 = Date.now(), log = (s) => process.argv.includes("--time") && console.log(`          [${((Date.now() - t0) / 1000).toFixed(0)} s] ${s}`);
const report = (label, f) => check(f.length === 0, label, [...new Set(f)].slice(0, 8).join("\n          "));
const tag = (c) => c.site.split("#")[0];
const E0 = await evtolCharts(M0); log("eVTOL tabs");
const A0 = aircraftCharts(M0); log("aircraft");
const D0 = await droneCharts(M0); log("drone");
const ALL = [...E0.charts, ...A0.charts, ...D0.charts];

console.log("\n1. every chart in the source is drawn by a case here");
const has = (c) => c.data?.length || c.series.some((x) => x.data?.length);
const seen = new Set(ALL.filter(has).map((c) => c.site));
check(SITES.length > 50 && SITES.every((x) => seen.has(x)), `${SITES.length} charts in ${new Set(SITES.map((x) => x.split("#")[0])).size} files, every one drawn with data`, SITES.filter((x) => !seen.has(x)).join(", "));
report("no page here fails to render", [...E0.out, ...A0.out, ...D0.out].filter((f) => / threw /.test(f)));

console.log("\n2. every reference line and dot declared is drawn where its value is");
const M2 = ALL.flatMap(markerFindings), nRef = ALL.reduce((n, c) => n + c.refs.length, 0);
report(`${nRef} marks on ${ALL.length} drawn charts`, M2);

console.log("\n3. numeric x values at uneven steps are on a number axis");
report("on every chart", ALL.flatMap(slotFindings));
report(`${ALL.filter((c) => c.legend).length} legends show the colours drawn`, ALL.flatMap(legendFindings));

console.log("\n4. numeric ticks are the value at their position, in the unit the axis names");
report(`${ticksRead} ticks of the eVTOL charts read in SI and imperial`, E0.out.filter((f) => !/ threw /.test(f)));
check(ticksRead > 2500, "enough ticks were read for this to mean something");

console.log("\n5. the constraint diagram is the sized design's");
report("hover, cruise, climb, turn, wing limit, corner and design on every layout, SI and imperial", constraintFindings(M0)); log("constraint");

console.log("\n6. the sensitivity panel sizes the app's aircraft");
report("the base of every sweep on every layout; the base, tooltip and units shown", await sensFindings(M0)); log("sensitivity");

console.log("\n7. the stability tab");
report("neutral point, both loading orders, the engine's margin band, no margin chart without a wing", stabilityFindings(M0));

console.log("\n8. one colour per drag component");
report("every layout, light and dark", pieFindings(M0));
report("the T/W mark, the payload-range mark, the level lines of a quiet aircraft, the Cd×10 line, the design space table", valueFindings(M0)); log("values");

console.log("\n9. sizing calls in the source");
report("every one goes through engineInputs, with the pasted airfoil", callFindings()); log("calls");

console.log("\n10. the V-tail plots are the engine's");
report(`${VCASES.length} designs, SI and imperial: curves, dots, marks, limit, texts`, vtailFindings(M0)); log("V-tail");
check(VT.length >= 3, "the layouts with a V-tail are among the cases", VT.map((d) => d.key).join(", "));

console.log("\n11. the text of every chart");
report("the estimator reads 16 texts whose place is known", estimatorFindings());
{
  const n = ALL.reduce((k, c) => k + textBoxes(c.svg).length, 0), bare = [...new Set(ALL.filter((c) => textBoxes(c.svg).length < 2).map((c) => c.site))];
  check(n > 8000 && !bare.length, `${n} texts read, some on every chart`, bare.join(", "));
  report("at 420 px: inside the chart, clear of the other texts", textLines(ALL)); log("text at 420");
  report("ticks at even steps, no number twice, no name on its own line", [...new Map(ALL.flatMap(evenOf).map((f) => [f.site + f.text.slice(0, 24), textLine(f)])).values()]);
  const narrow = await atWidth(340, async () => [...(await evtolCharts(M0)).charts, ...aircraftCharts(M0).charts, ...(await droneCharts(M0)).charts]);
  check(narrow.length === ALL.length, `the same ${narrow.length} charts at 340 px`);
  report("at 340 px", textLines(narrow)); log("text at 340");
  report("the empty weight chart names its method and its rows", weightChartFindings(M0));
  report("the names beside level lines stand apart, in order, on the plot", levelFindings(M0));
}
if (process.argv.includes("--no-mutants")) { rmSync(TMP, { recursive: true, force: true }); process.exit(fails.length ? 1 : 0); }

/* ── Source mutants ─────────────────────────────────────────────────── */
console.log("\nSource mutants (each must be caught):");
const TWO = DESIGNS.filter((d) => ["tiltrotor", "multicopter"].includes(d.key));
const ev = (t, designs = DESIGNS) => async (M) => { const r = await evtolCharts(M, [t], designs); return [...r.out, ...r.charts.flatMap((c) => [...markerFindings(c), ...slotFindings(c), ...legendFindings(c)])]; };
const air = (t) => (M) => generic(aircraftCharts(M, t));
const dr = (t) => async (M) => generic(await droneCharts(M, t));
const calls = (M, m) => callFindings([m]);
const CD = "src/tabs/ConstraintDiagramTab.jsx", CN = "src/engine/constraints.js", ST = "src/tabs/StabilityTab.jsx", DS = "src/panels/DesignSpacePanel.jsx", SA = "src/panels/SensitivityAnalysis.jsx";
const VP = "src/lib/vtail-plots.js", VV = "src/tabs/VTailTab.jsx";
const X = ' ifOverflow="extendDomain"';
const MUT = [
  ["a rate of climb in knots (N-162)", CD, "U.roc(params.rateOfClimb ?? 5.08)} ${U.rocU}", "U.speed(params.rateOfClimb ?? 5.08)} ${U.speedU}", constraintFindings],
  ["the hover line without the coaxial and overlap factor", CN, "kappa: opts.hoverKappa ?? 1,", "kappa: 1,", constraintFindings],
  ["the hover line without the download", CN, "Math.sqrt(DL / (2 * rhoHover)) / (1 - k);", "Math.sqrt(DL / (2 * rhoHover));", constraintFindings],
  ["the download counted twice in the disk loading", CN, "const DL = diskLoadingNm2; ", "const DL = diskLoadingNm2 / (1 - k); ", constraintFindings],
  ["the diagram's own Oswald efficiency", CN, "const e       = opts.e ?? p.eOsw ?? 0.85;", "const e       = p.eOsw ?? 0.85;", constraintFindings],
  ["tan γ = RoC/V", CN, "Math.asin(Math.min(1, (p.rateOfClimb ?? 5.08) / Math.max(1, V)))", "Math.atan((p.rateOfClimb ?? 5.08) / Math.max(1, V))", constraintFindings],
  ["the corner at the nearest grid point", CN, ".concat(WSmax > lo ? [WSmax] : []).sort((a, b) => a - b)", "", constraintFindings],
  ["a diagram that ends at the wing limit", CN, "1.25 * Math.max(320, WSmax ?? 2500, hasWing ? p.wingLoadingNm2 || 0 : 0)", "1.25 * Math.max(320, WSmax ?? 2500)", constraintFindings],
  ["the result's download under a name it does not have", CD, "SR.downloadFraction ?? 0", "SR.downloadFrac ?? 0", constraintFindings],
  ["no coaxial or overlap factor from the result", CD, "hoverKappa: (SR.coaxKappa ?? 1) * (SR.twinKappa ?? 1),", "", constraintFindings],
  ["no Oswald efficiency from the result", CD, "CD0: SR.CD0tot, e: SR.eOsw,", "CD0: SR.CD0tot,", constraintFindings],
  ["the installed disk loading", CD, "SR.DL_hover_Nm2 ?? 0, ", "SR.DL_installed_lbft2 / 0.0208854, ", constraintFindings],
  ["wing loading on a category axis", CD, "{...numberAxis(xLo, xHi, U.wlK, 7)}", "", constraintFindings],
  ["residuals in kilograms under pounds", "src/tabs/ConvergenceTab.jsx", "d.logResidual + Math.log10(U.massK)", "d.logResidual", ev("ConvergenceTab")],
  ["residual ticks of another power of ten", "src/tabs/ConvergenceTab.jsx", 'label={{value:`log₁₀(|ΔW₀| ${U.massU})`', 'tickFormatter={(v)=>String(v-1)} label={{value:`log₁₀(|ΔW₀| ${U.massU})`', ev("ConvergenceTab")],
  ["mission builder: kilowatts under horsepower", "src/tabs/MissionBuilderTab.jsx", "{...numberAxis(...niceSpan([0,1,...mbResults.phases.map(ph=>ph.power)],U.powerK,5),U.powerK,5)}", "", ev("MissionBuilderTab")],
  ["mission builder: bars in colours the legend does not show", "src/tabs/MissionBuilderTab.jsx", "power:ph.power,energy:ph.energy}))", 'power:ph.power,energy:ph.energy,fill:"#22c55e"}))', ev("MissionBuilderTab")],
  ["mission builder: a series without a colour", "src/tabs/MissionBuilderTab.jsx", ' fill={SC.amber} radius', ' radius', ev("MissionBuilderTab")],
  ["the section polar's angles in equal slots", "src/panels/SectionFlowPanel.jsx", "const alphaAxis = span(pts.map((r) => r.alpha)),", "const alphaAxis = {},", ev("WingAeroTab")],
  ["overview: kilowatts under horsepower", "src/tabs/OverviewTab.jsx", "U.powerK,5),U.powerK,5)}", "U.powerK,5),1,5)}", ev("OverviewTab")],
  ["wing loading ticks in SI under the imperial label", CD, "{...numberAxis(xLo, xHi, U.wlK, 7)}", "{...numberAxis(xLo, xHi, 1, 7)}", ev("ConstraintDiagramTab")],
  ["the corner drawn as the design", CD, "{ WS: SR.WL, WP: SR.MTOW / SR.Phov }", "{ WS: D.stallWS, WP: D.designPoint.WP_kgPerKW }", constraintFindings],
  ["the wing's speeds in m/s whatever the units", CD, "(D.impliedTransition.fastMS * U.speedK).toFixed(0)} ${U.speedU}`}", "(D.impliedTransition.fastMS * U.speedK).toFixed(0)} m/s`}", constraintFindings],
  ["the wing's speeds not converted", CD, "(D.impliedTransition.slowMS * U.speedK)", "(D.impliedTransition.slowMS)", constraintFindings],
  ["the fitted transition speed in m/s", CD, "`~${(41 * U.speedK).toFixed(0)} ${U.speedU}`", "`~41 m/s`", constraintFindings],
  ["the wing limit's label in SI", CD, "`wing limit ${U.wl(D.stallWS)}`", "`wing limit ${D.stallWS.toFixed(0)}`", constraintFindings],
  ["power loading in kg/kW under the imperial label", CD, "const kPL = U.massK / U.powerK,", "const kPL = 1,", constraintFindings],
  ["no power loading stated for a layout with no wing", CD, "hover line alone: <b>{pl(dp?.WP_kgPerKW)} {plU}</b>", "hover line alone: <b>{pl(null)} {plU}</b>", constraintFindings],
  ["a wing loading for a layout with no wing", CD, 'v: own ? `${U.wl(own.WS)} ${U.wlU}` : "—",', "v: `${U.wl(params.wingLoadingNm2)} ${U.wlU}`,", constraintFindings],
  ["display-units: the wing loading factor left at 1", "src/lib/display-units.js", /* filled below */ null, null, ev("ConstraintDiagramTab")],
  ["axis-ticks: log ticks placed in SI", "src/ui/axis-ticks.js", "if (v >= a * (1 - 1e-9) && v <= b * (1 + 1e-9)) ticks.push(v / k);", "if (v >= a * (1 - 1e-9) && v <= b * (1 + 1e-9)) ticks.push(v);", valueFindings],
  ["axis-ticks: the number axis is a category axis", "src/ui/axis-ticks.js", 'return { type: "number", domain: [lo, hi], ticks: t.ticks', "return { ticks: t.ticks", ev("ConvergenceTab")],
  ["axis-ticks: a span not rounded out", "src/ui/axis-ticks.js", "Math.ceil((hi * k) / step - 1e-9)", "Math.floor((hi * k) / step - 1e-9)", ev("StabilityTab")],
  ["a CG axis fitted to the travel alone", ST, "...pts.flatMap(p=>[p.cg,p.cgAlt]),...levels.map(l=>l[1])]", "...pts.flatMap(p=>[p.cg,p.cgAlt])]", stabilityFindings2],
  ["the neutral point left out", ST, '["NP",SR.xNP,SC.blue,"4 2"],', "", stabilityFindings],
  ["the margin band of 5 and 25 %", ST, '[["min",smCrit.smMin],["max",smCrit.smMax]]', '[["min",0.05],["max",0.25]]', stabilityFindings],
  ["the payload-first margins not drawn", ST, 'dataKey="smAlt"', 'dataKey="sm"', stabilityFindings],
  ["the payload-first margins of the other order", ST, "smAlt:payFirst[i].sm", "smAlt:batFirst[i].sm", stabilityFindings],
  ["a margin chart for a layout with no wing", ST, "{hasWing&&(<div>", "{(<div>", stabilityFindings],
  ["mass in kg under the imperial label", ST, "const massX=numberAxis(pts[0].mass,pts.at(-1).mass,U.massK,5);", "const massX={};", ev("StabilityTab", TWO)],
  ["distances in equal slots on the noise chart", "src/tabs/NoiseTab.jsx", "{...logAxis(1,500,U.lenK)}", "", ev("NoiseTab")],
  ["the level lines dropped off the noise chart", "src/tabs/NoiseTab.jsx", ", ...CONTOUR_LEVELS], 1, 6)", "], 1, 6)", valueFindings],
  ["the pack line dropped off the energy chart", "src/tabs/MissionTab.jsx", `y={SR.PackkWh}${X}`, "y={SR.PackkWh}", ev("MissionTab")],
  ["payload on a category axis", "src/tabs/PerformanceTab.jsx", "{...numberAxis(0,Math.max(...SR.rpData.map(d=>d.payload)),U.massK,7)}", "", ev("PerformanceTab")],
  ["the payload-range mark at the required range", "src/tabs/PerformanceTab.jsx", "<ReferenceDot x={params.payload} y={SR.totalRange}", "<ReferenceDot x={params.payload} y={params.range}", valueFindings],
  ["T/W on a category axis", "src/tabs/ConvergenceTab.jsx", "{...numberAxis(Math.min(params.twRatio,...fresh.tw.map(d=>d.tw)),Math.max(params.twRatio,...fresh.tw.map(d=>d.tw)),1,6)}", "", ev("ConvergenceTab")],
  ["the T/W mark rounded", "src/tabs/ConvergenceTab.jsx", "<ReferenceLine x={params.twRatio}", "<ReferenceLine x={+params.twRatio.toFixed(1)}", valueFindings],
  ["the sensitivity panel sizes the raw sliders", SA, "runSizing(engineInputs({...params,[k]:base*(1+d)},customAirfoil??null))", "runSizing({...params,[k]:base*(1+d)})", sensFindings],
  ["the sensitivity panel leaves out the pasted airfoil", SA, "customAirfoil??null));", "null));", calls],
  ["energy in kilograms in the sensitivity tooltip", SA, 'row?.dataKey==="Etot"?', "false?", sensFindings],
  ["the sensitivity base in SI", SA, "cur.fmt?cur.fmt(cur.base):cur.base", "cur.base", sensFindings],
  ["design space MTOW ticks in kg under \"lb\"", DS, '{key:"MTOW",     label:`MTOW (${uc.massU})`, k:uc.massK},', '{key:"MTOW",     label:`MTOW (${uc.massU})`},', ev("DesignSpacePanel")],
  ["design space wing area ticks in m² under \"ft²\"", DS, "k:uc.areaK},", "},", ev("DesignSpacePanel")],
  ["design space axes left to Recharts", DS, "<XAxis {...axisFor(xAxis,filterPts)}", '<XAxis type="number"', ev("DesignSpacePanel")],
  ["design space table in kg under \"lb\"", DS, "uc.mass(pt.MTOW),", "pt.MTOW,", valueFindings],
  ["the stall line dropped off the angle of attack chart", "src/panels/BEMPanel.jsx", `y={-10}${X}`, "y={-10}", ev("BEMPanel")],
  ["the Cd×10 line of ten times the row's index", "src/panels/BEMPanel.jsx", "dataKey={d=>d.Cd*10}", 'dataKey="Cd"', valueFindings],
  ["two drag components of one colour", "src/panels/charts.jsx", '"V-Stab":["#eda100","#c98500"]', '"V-Stab":["#2a78d6","#3987e5"]', pieFindings],
  ["drag colours by position", "src/panels/charts.jsx", "SR.dragComp.map(d=>cd0Hue(d.name))", "SR.dragComp.map((d,i)=>cd0Hue(Object.keys(CD0_HUES)[i]))", pieFindings],
  ["a drag component without a colour of its own", "src/panels/charts.jsx", '"Stopped Blades":["#6250d6","#9085e9"],', "", pieFindings],
  ["no shares in the drag legend", "src/panels/charts.jsx", "`${n} ${(e?.payload?.value/total*100).toFixed(1)}%`", "`${n}`", pieFindings],
  ["SensPanel without the pasted airfoil", "src/panels/SensPanel.jsx", "hi=runSizing(engineInputs({...params,[k]:v*1.1},customAirfoil??null));", "hi=runSizing(engineInputs({...params,[k]:v*1.1}));", calls],
  ["design space without the pasted airfoil", DS, "runSizingFn(engineInputs(pS, customAirfoil ?? null))", "runSizingFn(engineInputs(pS))", calls],
  ["the AI search on the raw sliders", "src/panels/AIAssistantPanel.jsx", "runSizing(engineInputs(p, customAirfoil ?? null))", "runSizing(p)", calls],
  ["the layout comparison without the pasted airfoil", "src/tabs/CompareLayoutsTab.jsx", "engineInputs(x, customAFData ?? null)", "engineInputs(x)", calls],
  ["Monte Carlo without the pasted airfoil", "src/App.jsx", "engineInputs(pSample,customAFData)", "engineInputs(pSample)", calls],
  ["V-tail: the area of the two panels counted twice", VP, "const areaAt = (g) => Math.max(", "const areaAt = (g) => 2 * Math.max(", vtailFindings],
  ["V-tail: the effective area of one panel", VP, "const shEff = (g) => areaAt(", "const shEff = (g) => 0.5 * areaAt(", vtailFindings],
  ["V-tail: no lift slope in the trim", VP, "    / (SR.CLaH * tauEffectiveness(cf)) * Math.cos", "    / tauEffectiveness(cf) * Math.cos", vtailFindings],
  ["V-tail: no control effectiveness in the trim", VP, "    / (SR.CLaH * tauEffectiveness(cf)) * Math.cos", "    / SR.CLaH * Math.cos", vtailFindings],
  ["V-tail: the pitch factor 1/cos G again (N-226)", VP, "* Math.cos(g * RAD) / RAD;", "/ Math.cos(g * RAD) / RAD;", vtailFindings],
  ["V-tail: the yaw factor 1/sin G again (N-226)", VP, "* Math.sin(g * RAD);", "/ Math.sin(g * RAD);", vtailFindings],
  ["V-tail: the pitch trim dot at the input", VV, "dot: { x: gB, y: SR.delta_rv_deg }", "dot: { x: gIn, y: SR.delta_rv_deg }", vtailFindings],
  ["V-tail: the tail built at the input", VP, "const builtFor = (input) => (atOptimum ? opt : input);", "const builtFor = (input) => input;", vtailFindings],
  ["V-tail: the tail always at the optimum", VP, "params.autoVtGamma !== false && Number", "Number", vtailFindings],
  ["V-tail: a fixed section moment", VP, "-(SR.selAF.CM * SR.Swing", "-(-0.02 * SR.Swing", vtailFindings],
  ["V-tail: the yaw plot's old form", VP, "(CY_BETA * beta * SR.Swing) / svEff(g)", "(CY_BETA * beta * SR.Swing) / (2 * svEff(g) / SR.lv)", vtailFindings],
  ["V-tail: yaw with the pitch area", VP, "const svEff = (g) => areaAt(g) * s2(", "const svEff = (g) => areaAt(g) * c2(", vtailFindings],
  ["V-tail: the trim's sign dropped", VP, "    -(SR.selAF.CM", "    (SR.selAF.CM", vtailFindings],
  ["V-tail: a limit of 20 degrees", VP, "export const DEFLECTION_LIMIT_DEG = ELEVATOR_DEFLECTION_MAX_DEG;", "export const DEFLECTION_LIMIT_DEG = 20;", vtailFindings],
  ["V-tail: the chord plot at the set chord", VV, "(c) => M.pitchDeg(gB, c / 100)", "(c) => M.pitchDeg(gB)", vtailFindings],
  ["V-tail: angles on a category axis", VV, '<XAxis dataKey="x" {...x}', '<XAxis dataKey="x"', vtailFindings],
  ["V-tail: the built mark at the input", VV, "mark(gB, `built ${gB.toFixed(1)}°`, SC.green), mark(gIn,", "mark(gIn, `built ${gB.toFixed(1)}°`, SC.green), mark(gIn,", vtailFindings],
  ["V-tail: the area dot at the input", VV, "dot: { x: gB, y: SR.Svt_total }", "dot: { x: gIn, y: SR.Svt_total }", vtailFindings],
  ["V-tail: the area ticks in m² under \"ft²\"", VV, "numberAxis(...niceSpan([0, ...area.map((r) => r.v), SR.Svt_total], U.areaK, 4), U.areaK, 4)", "numberAxis(...niceSpan([0, ...area.map((r) => r.v), SR.Svt_total], 1, 4), 1, 4)", ev("VTailTab", VT)],
  ["V-tail: no limit line", VV, "{limit!=null&&<ReferenceLine", "{limit===undefined&&<ReferenceLine", vtailFindings],
  ["V-tail: the limit off the axis", VV, "niceSpan([0, ...d.map((r) => r.v), ...more], 1, 4)", "niceSpan([0, ...d.map((r) => r.v)], 1, 4)", vtailFindings],
  ["V-tail: the upward limit for every section", VV, "pLim = SR.delta_rv_deg < 0 ? -lim : lim;", "pLim = lim;", vtailFindings],
  ["V-tail: the least chord not marked", VV, "mark(req, `least", "mark(cf, `least", vtailFindings],
  ["V-tail: the rear view at the input", VV, "const gr=T.M.built*Math.PI/180;", "const gr=params.vtGamma*Math.PI/180;", vtailFindings],
  ["V-tail: the rear view's span in metres", VV, 'y={y2l-7} textAnchor="middle" fill={SC.amber} fontSize={8} fontFamily="IBM Plex Mono,monospace">{U.len(SR.bvt_panel)} {U.lenU}<', 'y={y2l-7} textAnchor="middle" fill={SC.amber} fontSize={8} fontFamily="IBM Plex Mono,monospace">{SR.bvt_panel}m<', vtailFindings],
  ["V-tail: the taper as a literal", VV, "SR.vtTaper.toFixed(2)", '"0.40"', vtailFindings],
  ["V-tail: the thickness as a literal", VV, "`${(SR.vtTC*100).toFixed(1)}%`", '"9%"', vtailFindings],
  ["V-tail: the chord as a literal", VV, "sub={`${(SR.rvChordFrac*100).toFixed(0)}% chord`}", 'sub="30% chord"', vtailFindings],
  ["V-tail: graded against 20 degrees", VV, '["Pitch",Math.abs(SR.delta_rv_deg)<=lim?', '["Pitch",Math.abs(SR.delta_rv_deg)<=20?', vtailFindings],
  ["V-tail: pitch graded without the yaw on the same panel", VV, '["Pitch + yaw",both<=lim?', '["Pitch + yaw",Math.abs(SR.delta_rv_deg)<=lim?', vtailFindings],
  ["a panel not given the pasted airfoil", "src/tabs/OverviewTab.jsx", " customAirfoil={customAFData}", "", calls],
  ["weight chart: a name from the code", ST, "name:GROUP_NAME[w.name]||w.name,", "", weightChartFindings],
  ["weight chart: a method the masses are not from", ST, "{`Empty Weight Breakdown — ${SR.weightBreakBasis}`}", '"Empty Weight Breakdown (Roskam)"', weightChartFindings],
  ["weight chart: a browser may leave names out", ST, 'type="category" interval={0} width={96}', 'type="category" width={96}', weightChartFindings],
  ["levels: labels not moved apart", "src/ui/axis-ticks.js", "Math.max(y[i], p[k - 1] + gap)", "y[i]", levelFindings],
  ["levels: labels past the end of the axis", "src/ui/axis-ticks.js", "p[k] = Math.min(p[k], end);", "{}", levelFindings],
  ["levels: moved the wrong way", "src/ui/axis-ticks.js", "out[i] = p[k] - y[i];", "out[i] = y[i] - p[k];", levelFindings],
  ["levels: not moved on the tab", ST, "dy:cgShift[i]", "dy:0", levelFindings],
];
const DRONE = [
  ["propulsion rpm on a category axis", "src/classes/drone/PropulsionPanel.jsx", "{...numberAxis(...niceSpan([...motorCurve.map((r) => r.rpm), ok ? result.hover.rpm : NaN], 1, 6), 1, 6)}", "", "propulsion"],
  ["sizing rpm on a category axis", "src/classes/drone/SizingPanel.jsx", "{...numberAxis(...niceSpan([...thrustCurve.map((r) => r.rpm), result.hover.rpm], 1, 6), 1, 6)}", "", "sizing"],
];
const AIRM = [
  ["fuselage stations on a category axis", "src/classes/aircraft/StructureViews.jsx", "{...numberAxis(data[0].x, data.at(-1).x, X.k, 7)}", "", "fuselage"],
  ["the ultimate strength line off the axis", "src/classes/aircraft/StructureViews.jsx", `y={P.s(m.ftu / 1e6)}${X}`, "y={P.s(m.ftu / 1e6)}", "structure"],
];
function stabilityFindings2(M) { return DESIGNS.flatMap((d) => render(React.createElement(M.StabilityTab, ctxFor(M, d.p, d.SR, false)), d.key).charts.flatMap(markerFindings)); }
{
  const row = text("src/lib/display-units.js").split("\n").find((l) => /wlK/.test(l) && /NM2_LBFFT2/.test(l));
  const m = MUT.find((q) => q[2] === null), frag = row.match(/wlK:[^,]*/)[0];
  m[2] = frag; m[3] = "wlK: 1";
}
for (const [, , , , t] of DRONE) if (!DTABS.includes(t)) throw new Error(`no drone tab ${t}`);
const JOBS = [...MUT, ...AIRM.map(([n, f, a, b, t]) => [n, f, a, b, air(t)]), ...DRONE.map(([n, f, a, b, t]) => [n, f, a, b, dr(t)])];
const CLEAN = new Map();
const picked = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
for (const [name, file, from, to, run] of JOBS.filter((j) => !picked || j[0].includes(picked))) {
  try {
    const m = { file, from, to };
    if (!CLEAN.has(run)) CLEAN.set(run, new Set(run === calls ? callFindings() : await run(M0)));
    const f = run === calls ? callFindings([m]) : await run(await bundle(ENTRY, [m]));
    const fresh = f.filter((x) => !CLEAN.get(run).has(x)), caught = fresh.filter((x) => !/ threw /.test(x));
    check(caught.length > 0, `mutant ${name}`, caught[0] ?? (fresh[0] ? `does not run: ${fresh[0]}` : "survived"));
  } catch (e) { check(false, `mutant ${name}`, `did not run: ${e.message.slice(0, 160)}`); }
  log("");
}
/* Text mutants run together, one per chart and bundle: a finding names its
   chart, so it is laid to the mutant that is there. */
const AT = "src/ui/axis-ticks.js", MI = "src/tabs/MissionTab.jsx", VN = "src/tabs/VnDiagramTab.jsx", WA = "src/tabs/WingAeroTab.jsx", CV = "src/tabs/ConvergenceTab.jsx", CO = "src/tabs/CostTab.jsx";
const BA = "src/tabs/BatteryTab.jsx", BE = "src/panels/BEMPanel.jsx", BV = "src/classes/aircraft/BalanceViews.jsx", EV = "src/classes/aircraft/EnvelopeViews.jsx", AC = "src/classes/aircraft/charts.jsx";
const AV = "src/classes/drone/AvionicsPanel.jsx", EN = "src/classes/drone/EndurancePanel.jsx", RI = "src/classes/drone/RiskPanel.jsx", SZ = "src/classes/drone/SizingPanel.jsx", TR = "src/classes/drone/TradePanel.jsx", FP = "src/classes/drone/FlightPanel.jsx";
const AFT = (a, b) => `"${a}" }} />\n        <ReferenceLine y={aftLimit} stroke={SC.caution} strokeDasharray="4 3"\n          label={{ value: \`aft limit — \${(100 * bal.neutralPoint.marginMin).toFixed(0)} % static margin\`, fill: SC.caution, fontSize: 10, position: "${b}"`;
const MID = 'style:{textAnchor:"middle"},', MID2 = ' style: { textAnchor: "middle" },';
/* [name, file, from, to, chart, the text it must be caught by, shared by other charts] */
const TEXT = [
  ["rows: labels not kept apart", AT, "while (r < ends.length && ends[r] > c - half - 4) r++;", "", `${MI}#1`, /Climb|Desc|Land|Res/, true],
  ["rows: a label over the top tick", AT, "let r = c - half < 0 ? 1 : 0;", "let r = 0;", `${MI}#1`, /" and "Climb/, true],
  ["rows: every label on the lowest row", AT, "offset: 4 + r * ROW_PX", "offset: 4", `${VN}#1`, /V[ASCD]/, true],
  ["rows: no room above the plot", AT, "(n) => 6 + n * ROW_PX", "(n) => 6", `${MI}#1`, /leaves/, true],
  ["battery: the axis title outside", BA, "margin={{top:8,right:16,left:0,bottom:16}}", "margin={{top:8,right:16,left:-10,bottom:16}}", `${BA}#1`, /Battery|SoC|leaves/],
  ["battery: the limit's name right of the plot", BA, 'fill:SC.red,fontSize:11,position:"insideTopLeft"', 'fill:SC.red,fontSize:11,position:"right"', `${BA}#1`, /leaves/],
  ["battery: the x title over the ticks", BA, 'position:"insideBottom",offset:-8,', 'position:"insideBottom",', `${BA}#1`, /Time/],
  ["convergence: the x titles over the ticks", CV, 'label={{value:"Iteration",position:"insideBottom",offset:-8,', 'label={{value:"Iteration",position:"insideBottom",', `${CV}#1`, /Iteration/, false, 3],
  ["convergence: the y title from the middle up", CV, MID, "", `${CV}#2`, /leaves/, false, 4],
  ["convergence: the tolerance's name right of the plot", CV, 'fontSize:10,position:"insideBottomLeft"', 'fontSize:10,position:"right"', `${CV}#3`, /W·ε/],
  ["convergence: the T/W sweep's axis title outside", CV, "margin={{top:5,right:20,left:0,bottom:20}}", "margin={{top:5,right:20,left:-10,bottom:20}}", `${CV}#4`, /leaves/],
  ["cost: the replacement line's name right of the plot", CO, 'fill:SC.red,fontSize:9,position:"insideTopLeft"', 'fill:SC.red,fontSize:9,position:"right"', `${CO}#1`, /80%/],
  ["cost: break-even right of the plot", CO, 'fill:SC.muted,fontSize:9,position:"insideBottomLeft"', 'fill:SC.muted,fontSize:9,position:"right"', `${CO}#3`, /Break-even/],
  ["mission: the pack line's name above it", MI, 'kWh`,fill:SC.amber,fontSize:10,position:"insideTopRight"', 'kWh`,fill:SC.amber,fontSize:10,position:"insideBottomRight"', `${MI}#2`, /Pack/],
  ["mission: rows judged at a plot wider than the chart", MI, "SR.tPhases[SR.tPhases.length-1],PLOT_PX)", "SR.tPhases[SR.tPhases.length-1],600)", `${MI}#3`, /Climb|Desc|Land|Res/],
  ["mission: no room above the power and energy chart", MI, "margin={{top:phTop,right:60,", "margin={{top:10,right:60,", `${MI}#5`, /leaves/],
  ["performance: V-n marks judged at a plot wider than the chart", "src/tabs/PerformanceTab.jsx", "labelRows(vnMarks, 0, vnHi, 220);", "labelRows(vnMarks, 0, vnHi, 600);", "src/tabs/PerformanceTab.jsx#1", /V[sacd] /],
  ["performance: the design range over the reference range", "src/tabs/PerformanceTab.jsx", 'fill:SC.amber,fontSize:10,position:rpDesignBelow?"insideTopLeft":"insideBottomLeft"', 'fill:SC.amber,fontSize:10,position:"insideTopRight"', "src/tabs/PerformanceTab.jsx#2", /Design/],
  ["performance: the design range's and Joby's names put without the rule", "src/tabs/PerformanceTab.jsx", "const rpDesignBelow = rpUp > 0 && rpUp < 17, rpJobyAbove = rpUp > 0;", "const rpDesignBelow = false, rpJobyAbove = true;", "src/tabs/PerformanceTab.jsx#2", /Joby target/],
  ["propulsion: the axis title outside", "src/tabs/PropulsionTab.jsx", "margin={{top:5,right:8,left:0,bottom:0}}", "margin={{top:5,right:8,left:-10,bottom:0}}", "src/tabs/PropulsionTab.jsx#1", /leaves|overprint/],
  ["stability: the weight names wrapped over the next row", ST, "interval={0} width={96}", "interval={0}", `${ST}#1`, /overprint/],
  ["stability: the margin band's names right of the chart", ST, "margin={{top:6,right:56,left:-4,bottom:14}}", "margin={{top:6,right:34,left:-4,bottom:14}}", `${ST}#3`, /leaves/],
  ["V-n: the limit's name right of the plot", VN, 'fontSize:9,position:"insideBottomLeft"', 'fontSize:9,position:"right"', `${VN}#1`, /n\+lim|leaves/],
  ["V-n: load factor ticks at uneven steps", VN, "{...numberAxis(yMin,yMax,1,8)}", "domain={[yMin,yMax]}", `${VN}#1`, /uneven/],
  ["battery: time ticks at uneven steps", BA, "{...numberAxis(SR.socSteps[0].t,SR.socSteps[SR.socSteps.length-1].t,1,6)}", 'type="number" domain={["dataMin","dataMax"]}', `${BA}#1`, /bottom axis has uneven/],
  ["battery: charge ticks at uneven steps", BA, "{...numberAxis(0,105,1,6)}", "domain={[0,105]}", `${BA}#1`, /left axis has uneven/],
  ["cost: health ticks at uneven steps", CO, "{...numberAxis(50,105,1,6)}", "domain={[50,105]}", `${CO}#1`, /uneven/],
  ["mission: time ticks at uneven steps", MI, "const tAxis = numberAxis(SR.tPhases[0],SR.tPhases[SR.tPhases.length-1],1,6);", 'const tAxis = {type:"number",domain:["dataMin","dataMax"]};', `${MI}#4`, /uneven/, true],
  ["mission: energy left ticks at uneven steps", MI, "{...numberAxis(0,+(SR.PackkWh*1.08).toFixed(1),1,6)}", "domain={[0, +(SR.PackkWh*1.08).toFixed(1)]}", `${MI}#3`, /uneven/],
  ["mission: share ticks at uneven steps", MI, "{...numberAxis(0,110,1,6)}", "domain={[0,110]}", `${MI}#6`, /uneven/],
  ["performance: load factor ticks at uneven steps", "src/tabs/PerformanceTab.jsx", "{...numberAxis(Math.min(-2.5,(SR.vnBasis?.capNeg??0)-0.5),Math.max(4.5,(SR.vnBasis?.capPos??0)+1),1,8)}", "domain={[Math.min(-2.5,(SR.vnBasis?.capNeg??0)-0.5),Math.max(4.5,(SR.vnBasis?.capPos??0)+1)]}", "src/tabs/PerformanceTab.jsx#1", /uneven/],
  ["performance: range ticks at uneven steps", "src/tabs/PerformanceTab.jsx", "{...numberAxis(0,Math.ceil(SR.ferryRange*1.1/50)*50,U.distK,6)}", "domain={[0, Math.ceil(SR.ferryRange*1.1/50)*50]} tickFormatter={v=>U.dist(v)}", "src/tabs/PerformanceTab.jsx#2", /uneven/],
  ["performance: the limit's name on its line", "src/tabs/PerformanceTab.jsx", 'fontWeight:600,position:"insideBottomLeft"', "fontWeight:600", "src/tabs/PerformanceTab.jsx#1", /struck/],
  ["convergence: the converged mass's name on its line", CV, ',position:closed?"insideTopRight":"insideTopLeft",offset:8', "", `${CV}#1`, /struck/, false, 2],
  ["drone: flight time ticks at uneven steps", FP, "{...numberAxis(trace[0]?.t ?? 0, trace[trace.length - 1]?.t ?? 1, 1, 6)}", 'type="number" domain={["dataMin", "dataMax"]}', `${FP}#1`, /uneven/],
  ["aircraft: the loading chart's masses rounded to one number", BV, "{...numberAxis(data[0].mass, data[data.length - 1].mass, M.conv ? 1 : 1 / 1000, 5)}", 'type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => (v / 1000).toFixed(0) + "t"}', `${BV}#1`, /prints one number twice/],
  ["aircraft: CG ticks at uneven steps", BV, "{...numberAxis(Math.floor(lo), Math.ceil(hi), 1, 6)}", "domain={[Math.floor(lo), Math.ceil(hi)]}", `${BV}#1`, /left axis has uneven/],
  ["aircraft: V-n speed ticks at uneven steps", EV, "{...numberAxis(0, vMax, V.k, 7)}", 'type="number" domain={[0, +vMax.toFixed(0)]}', `${EV}#1`, /uneven/],
  ["V-n: speed ticks as the number falls", VN, "{...vAxis}", 'type="number" domain={[0,VD*1.15]}', `${VN}#1`, /\.\d/],
  ["wing: the polar's axis title outside", WA, 'insideLeft",offset:12,', 'insideLeft",', `${WA}#1`, /"CL"/],
  ["wing: the lift curve's x title over the ticks", WA, 'value:"α (°)",position:"insideBottom",offset:-8,', 'value:"α (°)",position:"insideBottom",', `${WA}#2`, /α/],
  ["wing: cruise and best L/D named on one side", WA, '`cruise ${SR.LDact}`,"bottom")', '`cruise ${SR.LDact}`,"top")', `${WA}#3`, /cruise/],
  ["blade element: the axis titles outside", BE, "margin={{top:4,right:12,left:0,bottom:16}}", "margin={{top:4,right:12,left:-10,bottom:16}}", `${BE}#1`, /leaves/, false, 4],
  ["aircraft: the neutral point's name over the aft limit's", BV, AFT("insideBottomLeft", "insideTopRight"), AFT("insideTopLeft", "insideBottomRight"), `${BV}#1`, /overprint/],
  ["aircraft: V_A and V_C on one row", EV, "spRows.rows[i]", "0", `${EV}#1`, /V_/],
  ["aircraft: the design point named where there is no room", AC, 'position: dx < 1 / 3 ? "right" : dx > 2 / 3 ? "left" : "top"', 'position: "left"', `${AC}#1`, /design point/],
  ["aircraft: the last drag tick past the edge", AC, "{...niceTicks(0, Math.max(...data.map((d) => d.cd)), 5)}", 'domain={["dataMin", "dataMax"]}', `${AC}#3`, /leaves/],
  ["drone: the avionics axis titles from the middle up", AV, MID2, "", `${AV}#1`, /leaves/, false, 2],
  ["drone: no room for the demand's name", AV, "escChart} margin={{ top: 8, right: 36,", "escChart} margin={{ top: 8, right: 16,", `${AV}#1`, /1\.0x/],
  ["drone: the endurance titles from the middle up", EN, MID2, "", `${EN}#1`, /leaves/, false, 3],
  ["drone: the usable fraction's ticks as they fall", EN, "{...numberAxis(0.5, 1, 1, 5)}", 'type="number" domain={[0.5, 1]}', `${EN}#2`, /0000/],
  ["drone: the usable fraction's marks above the chart", EN, "usableSweep} margin={{ top: 20,", "usableSweep} margin={{ top: 8,", `${EN}#2`, /leaves/],
  ["drone: the risk gate's name above the chart", RI, "ex.curve} margin={{ top: 20,", "ex.curve} margin={{ top: 8,", `${RI}#1`, /leaves/],
  ["drone: the mass bar's end ticks past the edge", SZ, "margin={{ top: 4, right: 18, bottom: 4, left: 16 }}", "margin={{ top: 4, right: 8, bottom: 4, left: 8 }}", `${SZ}#1`, /leaves/],
  ["drone: the trade's axis title from the middle up", TR, MID2, "", `${TR}#1`, /leaves/],
];
{
  const mine = TEXT.filter((j) => !picked || `text ${j[0]}`.includes(picked)), groups = [];
  for (const j of mine) {
    const g = j[6] ? null : groups.find((q) => !q.shared && !q.some((k) => k[4] === j[4] || k[1] === j[1]));
    if (g) g.push(j); else { const q = [j]; q.shared = !!j[6]; groups.push(q); }
  }
  const file = (p) => p.split("#")[0], tabOf = (p) => p.split("/").pop().replace(".jsx", "");
  const DR = { [AV]: "avionics", [EN]: "endurance", [RI]: "risk", [SZ]: "sizing", [TR]: "trade" };
  for (const t of Object.values(DR)) if (!DTABS.includes(t)) throw new Error(`no drone tab ${t}`);
  const draw = async (M, sites) => {
    const fs = [...new Set(sites.map(file))], cs = [], out = [];
    const ev = fs.filter((p) => /^src\/(tabs|panels)\//.test(p)).map(tabOf);
    for (const w of [420, 340]) await atWidth(w, async () => {
      const got = [ev.length ? await evtolCharts(M, ev) : null, fs.some((p) => p.startsWith("src/classes/aircraft/")) ? aircraftCharts(M) : null];
      for (const p of fs) if (DR[p]) got.push(await droneCharts(M, DR[p])); else if (p === FP) got.push(traceCharts(M));
      for (const g of got) if (g) { cs.push(...g.charts); out.push(...g.out.filter((q) => / threw /.test(q))); }
    });
    return { f: cs.flatMap((c) => [...boxesOf(c), ...evenOf(c)]), out };
  };
  for (const g of groups) {
    let r = null, err = "";
    try { r = await draw(await bundle(ENTRY, g.map(([, f0, from, to, , , , n]) => ({ file: f0, from, to, n }))), g.map((j) => j[4])); } catch (e) { err = e.message.slice(0, 160); }
    for (const [name, , , , site, re] of g) {
      const hit = r?.f.find((x) => x.site === site && re.test(x.text));
      check(!!hit && !r.out.length, `mutant text ${name}`, err ? `did not run: ${err}` : r.out[0] ? `does not run: ${r.out[0]}` : hit ? textLine(hit) : "survived");
    }
    log("");
  }
}
rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`CHART MARKERS: ${passes} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
