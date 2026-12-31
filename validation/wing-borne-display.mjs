/* =====================================================================
   WING-BORNE QUANTITIES GATE (audit N-50, N-52, N-55, CHG-023)
   =====================================================================
   On a rotor-borne layout the engine publishes null for the static margin
   and 0 for the stall and manoeuvre speeds. null * 100 is 0 in JavaScript,
   so before CHG-023:

   - the Overview and Convergence tabs, the certification rows, the CSV,
     the PDF report, the design space, the design gallery, the version
     history and the saved-reports list printed a static margin of "0.0 %"
     for an aircraft that has none;
   - the Convergence tab and the report printed a stall speed and a
     manoeuvre speed of 0.0;
   - the AI optimiser added a penalty for a margin under 4 % (null < 0.04
     is true) to every wingless design;
   - the engine's V-n table started with NaN (0/0 at v = 0);
   - the report's V-n figure drew a stall curve for a wing loading of
     500 N/m2 and a stall speed of 20 m/s that nothing has, marked VA at 0,
     joined the limit load factor to the curve at VA (a jump when VA is
     capped at VC), and printed m/s ticks under an axis labelled in the
     display unit and titled equivalent airspeed, which it is not.

   And on designs with a wing most of those displays graded the margin
   against the literals 5 % and 25 %, whatever criterion the design has:
   a design 3 % stable under full-authority fly-by-wire (band -10 to 25 %)
   was red.

   This gate:
   1. renders the tabs and panels (react-dom/server) and the report for all
      six layouts, SI and imperial, and reads back what they print;
   2. compares each verdict with the engine's own band, at margins chosen
      on both sides of each limit of two criteria;
   3. reads the report's V-n figure back through its own tick labels and
      compares both boundaries with the closed form, its markers with the
      speeds, and requires no marker and no curve a wingless design lacks;
   4. checks the engine's V-n table for every layout;
   5. runs the version history and the design space code itself (fake
      localStorage; the panel's own run function);
   6. scans src/ for any other place that multiplies a static margin by
      100 or compares one with a literal, against a list that says why
      each remaining one is right.

   Source mutants, each must be caught by a finding the clean run does not
   have. A mutant that does not run is a failure, not a catch.

   Run:  node validation/wing-borne-display.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { CONFIG_DEFAULTS, capabilitiesFor, solveRotorDiameter } from "../src/engine/configuration.js";
import { staticMarginCriterion } from "../src/engine/cg.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

/* ── Bundling, with state hooks opened and optional mutations ───────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".wing-borne-"));
let nBundle = 0;
/* react-dom/server runs no effect and no click, so the panels' states are
   given from outside and the design space's run function is taken out. */
const OPEN = [
  { file: "src/panels/DesignSpacePanel.jsx", from: "const [results,  setResults]  = useState(null);", to: "const [results,  setResults]  = useState(globalThis.__dse?.results ?? null);" },
  { file: "src/panels/DesignSpacePanel.jsx", from: "const [nSamples, setNSamples] = useState(300);", to: "const [nSamples, setNSamples] = useState(8);" },
  { file: "src/panels/DesignSpacePanel.jsx", from: 'const [xAxis,    setXAxis]    = useState("range");', to: 'const [xAxis,    setXAxis]    = useState(globalThis.__dse?.x ?? "range");' },
  { file: "src/panels/DesignSpacePanel.jsx", from: 'const [colorBy,  setColorBy]  = useState("feasible");', to: 'const [colorBy,  setColorBy]  = useState(globalThis.__dse?.c ?? "feasible");' },
  { file: "src/panels/DesignSpacePanel.jsx", from: "onClick={runDSE}", to: "onClick={(globalThis.__dseRun = runDSE)}" },
  { file: "src/panels/DesignSpacePanel.jsx", from: "setResults({pts,", to: "setResults(globalThis.__dseOut = {pts," },
  { file: "src/panels/DesignGallery.jsx", from: "const [expanded,       setExpanded]        = useState(null);", to: "const [expanded,       setExpanded]        = useState(globalThis.__gal?.open ?? null);" },
  { file: "src/panels/DesignGallery.jsx", from: "const [dbDesigns,      setDbDesigns]       = useState([]);", to: "const [dbDesigns,      setDbDesigns]       = useState(globalThis.__gal?.rows ?? []);" },
];
async function bundle(entrySrc, mutate = []) {
  const entry = join(TMP, `entry-${nBundle}.jsx`), outfile = join(TMP, `out-${nBundle++}.mjs`);
  writeFileSync(entry, entrySrc);
  const shim = join(TMP, "recharts-shim.jsx");
  writeFileSync(shim, `export * from "recharts";
import React from "react";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: 420, height: height || 185 });
`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    loader: { ".png": "dataurl", ".svg": "dataurl", ".css": "empty" },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three"],
    plugins: [{
      name: "shim-and-mutate",
      setup(b) {
        b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === shim ? { path: "recharts", external: true } : { path: shim }));
        b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
          const p = a.path.replace(/\\/g, "/");
          const ms = [...mutate, ...OPEN].filter((m) => p.endsWith(m.file));
          if (!ms.length) return undefined;
          return { contents: applyTo(p, readFileSync(a.path, "utf8").replace(/\r\n/g, "\n"), ms), loader: p.endsWith("x") ? "jsx" : "js" };
        });
      },
    }],
  });
  return import(pathToFileURL(outfile).href);
}
function applyTo(p, src, ms) {
  for (const m of ms) {
    const n = src.split(m.from).length - 1;
    if (n !== 1) throw new Error(`pattern found ${n} times in ${p}: ${m.from.slice(0, 70)}`);
    src = src.split(m.from).join(m.to);
  }
  return src;
}
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
const ENTRY = ["OverviewTab", "ConvergenceTab", "PerformanceTab", "VnDiagramTab", "VTailTab", "StabilityTab", "CertificationTab"]
  .map((t) => `export { ${t} } from ${src(`src/tabs/${t}.jsx`)};`).join("\n") + `
export { runSizing } from ${src("src/engine.js")};
export { DesignSpacePanel } from ${src("src/panels/DesignSpacePanel.jsx")};
export { DesignGallery } from ${src("src/panels/DesignGallery.jsx")};
export { DesignVersionHistory } from ${src("src/panels/DesignVersionHistory.jsx")};
export { generateReport } from ${src("src/export/report.js")};
export * as history from ${src("src/lib/history.js")};
export { makeUnits } from ${src("src/lib/display-units.js")};
export { SC } from ${src("src/lib/theme.js")};
`;

/* ── localStorage for the history and the gallery ───────────────────── */
let store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window ??= { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };

/* ── Designs: the six layouts as the app sizes them ─────────────────── */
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
/* the hybrid's other tail, NASA RAVEN's fin and all-moving stabilator: no
   layout's default since CHG-136, so its tab is rendered as a design here */
{
  const h = DESIGNS.find((x) => x.key === "hybrid"), p = { ...h.p, tailType: "conventional" };
  DESIGNS.push({ key: "hybrid+conventional", p, SR: M0.runSizing(engineInputs(p)), wing: true });
}
const WINGLESS = DESIGNS.filter((d) => !d.wing), WINGED = DESIGNS.filter((d) => d.wing);
for (const d of DESIGNS) console.log(`  ${d.key}: ${d.wing ? `SM ${(d.SR.SM * 100).toFixed(1)} %, with the tail ${(d.SR.SM_vt * 100).toFixed(1)} %, Vs ${d.SR.Vstall}, Va ${d.SR.VA}` : "no wing"}`);
check(WINGLESS.length === 2 && WINGED.filter((d) => !d.key.includes("+")).length === 4 && WINGED.length === 5,
  "two layouts without a wing and four with one, and the hybrid's fin and stabilator");
check(WINGLESS.every((d) => d.SR.SM === null && d.SR.SM_vt === null && d.SR.Vstall === 0 && d.SR.VA === 0), "the engine publishes null margins and zero speeds for them (what the displays must not print)");

const noop = () => {};
const ctxFor = (M, p, SR, imp, extra = {}) => ({ SR, params: p, U: M.makeUnits(imp), set: noop, setParams: noop, darkMode: true, PHASE_TYPES: {}, TTP: {}, WX_PRESETS: {}, computeCustomMission: () => null,
  convertCheckVal: (v) => v, costCellKwh: 100, costElecRate: 0.12, costFlightsPerDay: 10, costMotorPerKw: 50, customAFData: null, customAFError: null, customAirfoilInput: "", customPhases: [], dragIdx: null, dragOverIdx: null,
  fetchWeather: noop, handleAuth: noop, mbResults: null, mcN: 100, mcRanges: {}, mcResults: null, mcRunning: false, runMonteCarlo: noop, searchCity: noop, setCostCellKwh: noop, setCostElecRate: noop, setCostFlightsPerDay: noop,
  setCostMotorPerKw: noop, setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop, setCustomPhases: noop, setDragIdx: noop, setDragOverIdx: noop, setMbResults: noop, setMcN: noop, setMcRanges: noop,
  setWxSearch: noop, tab: 0, uid2: () => "x", user: null, wxData: null, wxError: null, wxLoading: false, wxResults: null, wxSearch: "", ...extra });
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const visible = (h) => unesc(h.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "¦").replace(/(¦\s*)+/g, "¦"));
/* the text after a label, up to n cells */
const after = (html, label, n = 1) => { const v = visible(html), i = v.indexOf(`¦${label}¦`); return i < 0 ? null : v.slice(i + label.length + 2).split("¦").slice(0, n).join(" ").trim(); };
/* the colour of the element whose own text is `text`, after `label` */
const colourAfter = (html, label, text) => {
  const i = html.indexOf(`>${label}<`); if (i < 0) return null;
  const m = html.slice(i).match(new RegExp(`color:([^;"]+)[^>]*>${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`));
  return m ? m[1].trim() : null;
};
/* the Static Margin KPI: its provenance chip ("SRC"), value, unit, sub, band */
const kpiText = (html) => (after(html, "Static Margin", 5) ?? "").replace(/\s+/g, " ").replace(/^SRC /, "");
const f1 = (v) => (v * 100).toFixed(1);
/* ponytail: the band's words are restated here, so the helper is tested against an independent spelling */
const bandWords = (lo, hi) => `${(lo * 100).toFixed(0).replace("-", "−")} to ${(hi * 100).toFixed(0)} %`;
const verdict = (sm, lo, hi) => (sm < lo ? "low" : sm > hi ? "high" : "ok");

/* margins either side of each limit, for the design's own criterion and for an unaugmented one */
const UNAUG = staticMarginCriterion({ stabAugmentation: "none" });
check(UNAUG.smMin !== staticMarginCriterion(DEFAULT_PARAMS).smMin, "the unaugmented criterion has another band than the default one, or the grades below test one band twice", `${UNAUG.smMin} to ${UNAUG.smMax}`);
function gradeCases(SR) {
  const C = [["own", SR.smMin, SR.smMax, SR.smCriterionLabel], ["unaugmented", UNAUG.smMin, UNAUG.smMax, UNAUG.smCriterionLabel ?? UNAUG.label ?? "Unaugmented"]];
  return C.flatMap(([n, lo, hi, lab]) => [lo - 0.004, lo + 0.004, 0.03, hi - 0.004, hi + 0.004].map((sm) => ({ n, lo, hi, sm, want: verdict(sm, lo, hi), SR: { ...SR, SM: sm, SM_vt: sm, smMin: lo, smMax: hi, smCriterionLabel: lab } })));
}

/* ── 1-2: tabs ─────────────────────────────────────────────────────── */
function tabFindings(M) {
  const out = [];
  const el = (t, d, imp, SR = d.SR, extra) => renderToStaticMarkup(React.createElement(M[t], ctxFor(M, d.p, SR, imp, extra)));
  const COL = { ok: M.SC.green, low: M.SC.red, high: M.SC.red };
  for (const d of DESIGNS) for (const imp of [false, true]) {
    const w = `${d.key}${imp ? " imperial" : ""}`, U = M.makeUnits(imp);
    const ov = el("OverviewTab", d, imp), cv = el("ConvergenceTab", d, imp), pf = el("PerformanceTab", d, imp), ce = el("CertificationTab", d, imp), st = el("StabilityTab", d, imp);
    for (const [t, h] of [["OverviewTab", ov], ["ConvergenceTab", cv], ["PerformanceTab", pf], ["CertificationTab", ce], ["StabilityTab", st]])
      if (/\bNaN\b/.test(visible(h))) out.push(`${w} ${t}: prints NaN`);
    const kpi = kpiText(ov);
    const wantK = d.wing ? `${f1(d.SR.SM)} % MAC ref ${bandWords(d.SR.smMin, d.SR.smMax)}${d.SR.smAdvisory ? ", advisory" : ""}` : "— no wing";
    if (!kpi.startsWith(wantK)) out.push(`${w} Overview KPI: "${kpi}", not "${wantK}"`);
    if (!d.wing && /%/.test(kpi.slice(0, 12))) out.push(`${w} Overview KPI carries a unit: "${kpi}"`);
    const cells = { SM: d.wing ? `${f1(d.SR.SM)}%` : "—", Vstall: d.wing ? `${U.speed(d.SR.Vstall)} ${U.speedU}` : "—", Va: d.wing ? `${U.speed(d.SR.VA)} ${U.speedU}` : "—" };
    for (const [k, want] of Object.entries(cells)) if (after(cv, k) !== want) out.push(`${w} Convergence ${k}: "${after(cv, k)}", not "${want}"`);
    for (const [lbl, v] of [["Stall Speed Vs", d.SR.Vstall], ["Corner Speed Va", d.SR.VA]]) {
      const got = (after(pf, lbl) ?? ""), want = d.wing ? String(U.speed(v)) : "—";
      if (got !== want) out.push(`${w} Performance ${lbl}: "${got}", not "${want}"`);
    }
    const smLine = d.wing ? `static margin ${f1(d.SR.SM_vt)} % MAC` : "no wing, no static margin", seen = visible(ce).split(smLine).length - 1;
    if (seen !== 2) out.push(`${w} Certification: "${smLine}" ${seen} times, not under both documents`);
    if (!d.wing && /static margin -?[\d.]/.test(visible(ce))) out.push(`${w} Certification: a static margin without a wing`);
  }
  /* verdicts */
  const d = DESIGNS.find((x) => x.key === "liftcruise");
  for (const g of gradeCases(d.SR)) {
    const w = `${g.n} band ${bandWords(g.lo, g.hi)}, SM ${f1(g.sm)} %`, ov = el("OverviewTab", d, false, g.SR), cv = el("ConvergenceTab", d, false, g.SR), ce = el("CertificationTab", d, false, g.SR);
    /* KPI prints a nominal value in the text colour and an off-nominal one in its verdict colour */
    const kc = colourAfter(ov, "Static Margin", f1(g.sm)), wantK = g.want === "ok" ? M.SC.text : M.SC.red;
    if (kc !== wantK) out.push(`${w}: Overview KPI colour ${kc}, not ${wantK}`);
    if (!kpiText(ov).includes(`ref ${bandWords(g.lo, g.hi)}`)) out.push(`${w}: Overview KPI does not name the band: "${kpiText(ov)}"`);
    const cc = colourAfter(cv, "SM", `${f1(g.sm)}%`); if (cc !== COL[g.want]) out.push(`${w}: Convergence SM colour ${cc}, not ${COL[g.want]}`);
    if (!visible(ce).includes(`band is ${bandWords(g.lo, g.hi)} MAC`)) out.push(`${w}: Certification does not name the band`);
    for (const key of ["liftcruise", "hybrid", "hybrid+conventional"]) {
      const dd = DESIGNS.find((x) => x.key === key), vt = el("VTailTab", dd, false, { ...dd.SR, SM: g.sm, SM_vt: g.sm, smMin: g.lo, smMax: g.hi });
      const lbl = vt.includes(">Static Margin (w/ Vtail)<") ? "Static Margin (w/ Vtail)" : "Static Margin";
      const vc = colourAfter(vt, lbl, f1(g.sm)); if (vc !== wantK) out.push(`${w}: ${key} tail tab KPI colour ${vc}, not ${wantK}`);
      if (lbl !== "Static Margin") { const tc = colourAfter(vt, "Updated SM (V-tail NP)", `${f1(g.sm)}% MAC`); if (tc !== COL[g.want]) out.push(`${w}: ${key} tail table colour ${tc}, not ${COL[g.want]}`); }
    }
  }
  /* the V-n tab: hidden without a wing, and must still not invent a wing if it is rendered */
  for (const dd of DESIGNS) {
    const h = el("VnDiagramTab", dd, false), v = visible(h), lab = (t) => new RegExp(`>${t}</tspan>`).test(h);
    for (const [t, has] of [["VS", dd.wing], ["VA", dd.wing], ["VC", true], ["VD", true]]) if (lab(t) !== has) out.push(`${dd.key} V-n tab: ${t} line ${has ? "missing" : "drawn"}`);
    if (!dd.wing && (after(h, "Stall Speed VS") !== "— (no wing)" || after(h, "Manoeuvre Speed VA") !== "— (no wing)")) out.push(`${dd.key} V-n tab prints "${after(h, "Stall Speed VS")}" and "${after(h, "Manoeuvre Speed VA")}"`);
    if (dd.wing && !(after(h, "Stall Speed VS") ?? "").startsWith(`${dd.SR.Vstall.toFixed(1)} m/s`)) out.push(`${dd.key} V-n tab stall speed "${after(h, "Stall Speed VS")}"`);
    if (/\bNaN\b/.test(h)) out.push(`${dd.key} V-n tab: NaN in the drawing`);
    if (!v.includes("True airspeed at cruise height (m/s)") || /\bEAS \(/.test(v)) out.push(`${dd.key} V-n tab: axis not titled true airspeed`);
    /* its positive boundary starts at the limit when nothing stalls, at 0 when the wing does */
    const c = h.match(/class="recharts-curve recharts-line-curve"[^>]*? d="([^"]+)"|d="([^"]+)"[^>]*class="recharts-curve recharts-line-curve"/);
    const [x0, y0] = c ? (c[1] ?? c[2]).match(/^M([\d.-]+),([\d.-]+)/).slice(1).map(Number) : [NaN, NaN];
    const left = Math.min(...[...h.matchAll(/<line[^>]*class="recharts-reference-line-line"[^>]*>/g)].map((m) => +m[0].match(/ x1="([\d.-]+)"/)[1]));
    const line = [...h.matchAll(/<line[^>]*class="recharts-reference-line-line"[^>]*>/g)].map((m) => m[0]).filter((l) => l.match(/ y1="([\d.-]+)"/)?.[1] === l.match(/ y2="([\d.-]+)"/)?.[1]).map((l) => +l.match(/ y1="([\d.-]+)"/)[1]);
    const wantY = dd.wing ? line[0] : line[1];
    if (!(Math.abs(x0 - left) < 0.6)) out.push(`${dd.key} V-n tab: the boundary starts at x ${x0}, not at v = 0 (x ${left})`);
    if (!(Math.abs(y0 - wantY) < 0.6)) out.push(`${dd.key} V-n tab: boundary starts at y ${y0}, not ${wantY}`);
  }
  return out;
}

/* ── 3: the report ─────────────────────────────────────────────────── */
function reportFindings(M) {
  const out = [];
  for (const d of DESIGNS) for (const imp of [false, true]) {
    const w = `${d.key} report${imp ? " imperial" : ""}`, h = M.generateReport(d.p, d.SR, {}, imp), v = visible(h).replace(/\s+/g, " "), k = imp ? 1.94384 : 1, u = imp ? "kts" : "m/s";
    const smT = d.wing ? `${f1(d.SR.SM_vt)}%` : "—";
    const kp = h.match(/<div class="kpi-val">([^<]*)<\/div><div class="kpi-lbl">Static Margin/)?.[1]; if (kp !== smT) out.push(`${w}: KPI "${kp}", not "${smT}"`);
    const all = [...v.matchAll(/¦([^¦]*)¦\s*(?:% ?MAC)/g)].map((m) => m[1]);
    if (!d.wing && all.length) out.push(`${w}: a value in % MAC is printed: "${all[0]}"`);
    const zero = v.match(/.{0,40}(?:0\.0 ?%? ?¦? ?% ?MAC|0\.0% MAC)|Static Margin ?¦[^¦]*0\.0 ?%?.{0,20}/i);
    if (!d.wing && zero) out.push(`${w}: prints "${zero[0]}"`);
    const abs = v.match(/Abstract¦.*?tip Mach/)?.[0] ?? "";
    if (d.wing ? !abs.includes(`static margin of ¦${f1(d.SR.SM_vt)}% MAC¦with the sized tail`) : !(abs.includes("With no wing it has no static margin") && !/static margin of/.test(abs))) out.push(`${w}: abstract says "${abs.match(/.{0,80}static margin.{0,40}/)?.[0]}"`);
    const bm = v.match(/Static Margin ?¦ ?([^¦]*)¦ ?([^¦]*) MAC \(this tool's ([^¦]*)\) ?¦ ?([^¦]*)¦/);
    if (!bm) out.push(`${w}: benchmark row not found`);
    else {
      const st = d.wing ? { ok: "✓ Inside", low: "✗ Below", high: "✗ Above" }[verdict(d.SR.SM_vt, d.SR.smMin, d.SR.smMax)] : "n/a, no wing";
      if (bm[1].trim() !== (d.wing ? `${f1(d.SR.SM_vt)}% MAC` : "—") || bm[2].trim() !== bandWords(d.SR.smMin, d.SR.smMax) || bm[4].trim() !== st) out.push(`${w}: benchmark row "${bm[1]}" "${bm[2]}" "${bm[4]}"`);
    }
    for (const [lbl, s] of [["Stall Speed", d.SR.Vstall], ["Manoeuvre Speed", d.SR.VA]]) {
      const r = v.match(new RegExp(`¦${lbl}¦(.*?)¦([^¦]*)¦([^¦]*)¦`)), cells = v.slice(v.indexOf(`¦${lbl}¦`)).split("¦").slice(2, 6).join("|");
      const want = d.wing ? `${(s * k).toFixed(1)}` : "— (no wing)";
      if (!r || !cells.includes(want) || (!d.wing && /\b0\.0\b/.test(cells))) out.push(`${w}: ${lbl} row "${cells}", not "${want}"`);
    }
    out.push(...figureFindings(h, d, k, u).map((x) => `${w} V-n figure: ${x}`));
    const der = v.match(/Static margin, % MAC \((.*?)\): (✓ within|✗ outside)/);
    if (d.wing ? !(der && der[1].includes(bandWords(d.SR.smMin, d.SR.smMax)) && der[2] === (verdict(d.SR.SM, d.SR.smMin, d.SR.smMax) === "ok" ? "✓ within" : "✗ outside")) : der) out.push(`${w}: derivation D9 says "${der?.[0]}"`);
  }
  const d = DESIGNS.find((x) => x.key === "liftcruise");
  for (const g of gradeCases(d.SR)) {
    const v = visible(M.generateReport(d.p, g.SR, {}, false)).replace(/\s+/g, " "), w = `report, ${g.n} band, SM ${f1(g.sm)} %`;
    const bm = v.match(/Static Margin ?¦ ?([^¦]*)¦ ?([^¦]*) MAC \(this tool's ([^¦]*)\) ?¦ ?([^¦]*)¦/)?.[4]?.trim(), st = { ok: "✓ Inside", low: "✗ Below", high: "✗ Above" }[g.want];
    if (bm !== st) out.push(`${w}: benchmark "${bm}", not "${st}"`);
    const der = v.match(/Static margin, % MAC \((.*?)\): (✓ within|✗ outside)/)?.[2], wd = g.want === "ok" ? "✓ within" : "✗ outside";
    if (der !== wd) out.push(`${w}: derivation "${der}", not "${wd}"`);
  }
  return out;
}

/* the V-n figure, read back through its own tick labels */
function figureFindings(html, d, k, u) {
  const out = [], SR = d.SR;
  const cap = html.indexOf("V-n envelope diagram"), start = html.lastIndexOf("<svg", html.indexOf("Load Factor", html.lastIndexOf("<svg", cap) - 1)), svg0 = [...html.matchAll(/<svg viewBox="0 0 480 197"[\s\S]*?<\/svg>/g)].map((m) => m[0]).find((s) => /airspeed/i.test(s));
  if (!svg0 || start < -1) return ["not found"];
  if (!svg0.includes(`True airspeed at cruise height (${u})`)) out.push(`axis title "${svg0.match(/>([^<]*irspeed[^<]*)</)?.[1]}"`);
  const xt = [...svg0.matchAll(/<line x1="([\d.]+)" y1="15" x2="\1" y2="165\.0" stroke="#e5e7eb"[^>]*\/><text x="[\d.]+" y="177\.0"[^>]*>([\d.]+)<\/text>/g)].map((m) => [+m[1], +m[2]]);
  const yt = [...svg0.matchAll(/<line x1="45" y1="([\d.]+)" x2="465\.0" y2="\1" stroke="#(?:e5e7eb|374151)"[^>]*\/><text[^>]*>(-?[\d.]+)<\/text>/g)].map((m) => [+m[1], +m[2]]);
  if (xt.length < 4 || yt.length < 4) return [...out, `${xt.length} speed ticks and ${yt.length} load factor ticks read`];
  /* the value axis: the ticks must be one straight line */
  const fit = (t) => { const a = t[0], b = t.at(-1), m = (b[1] - a[1]) / (b[0] - a[0]); return (px) => a[1] + m * (px - a[0]); };
  const X = fit(xt), Y = fit(yt), pxS = Math.abs(1 / (X(1) - X(0))), pxN = Math.abs(1 / (Y(1) - Y(0)));
  for (const [px, v] of xt) if (Math.abs(X(px) - v) * pxS > 0.2) out.push(`tick "${v}" is ${((X(px) - v) * pxS).toFixed(1)} px off a linear axis`);
  for (const [px, v] of yt) if (Math.abs(Y(px) - v) * pxN > 8 * 0.05 + 0.2 + 0.06 * pxN) out.push(`load factor tick "${v}" off a linear axis`);
  /* the load factors' tick labels are rounded to 0.1, so the mapping is taken from the integer ones */
  const yi = yt.filter((t) => Number.isInteger(t[1])), YY = fit([yi[0], yi.at(-1)]);
  const rho = SR.vnBasis?.rho ?? null, cap1 = SR.vnBasis?.capPos ?? SR.nLimit, cap2 = SR.vnBasis?.capNeg ?? SR.nLimitNeg;
  const q = (v) => 0.5 * RHO_CR(d) * v * v, CL = CLMAX(d);
  void rho;
  const nP = (v) => (SR.WL > 0 ? Math.min(cap1, (q(v) * CL) / SR.WL) : cap1), nN = (v) => (SR.WL > 0 ? Math.max(cap2, (-q(v) * 0.8 * CL) / SR.WL) : cap2);
  const pl = [...svg0.matchAll(/<polyline points="([^"]+)"[^>]*stroke="(#[0-9a-f]{6})"/g)].map((m) => ({ c: m[2], P: m[1].trim().split(" ").map((s) => s.split(",").map(Number)) }));
  for (const [name, col, f] of [["positive boundary", "#1e40af", nP], ["negative boundary", "#dc2626", nN]]) {
    const L = pl.find((x) => x.c === col);
    if (!L || L.P.some((q2) => q2.some((z) => !Number.isFinite(z)))) { out.push(`${name} missing or not finite`); continue; }
    const tol = 0.05 * pxN < 1 ? 0.8 : 0.8;
    let worst = 0, at = 0;
    for (const [px, py] of L.P) { const v = X(px) / k, e = Math.abs(YY(py) - f(v)) * pxN; /* 0.1 px of position is worth a slope's share */ const slope = Math.abs(f(v + 0.5) - f(Math.max(0, v - 0.5))) * pxN; const slack = tol + slope * (0.4 / (pxS * k)); if (e - slack > worst) { worst = e - slack; at = v; } }
    if (worst > 0) out.push(`${name} ${worst.toFixed(1)} px off the closed form at ${at.toFixed(1)} m/s`);
    const a = X(L.P[0][0]) / k, b = X(L.P.at(-1)[0]) / k;
    if (Math.abs(a) * pxS * k > 0.6 || Math.abs(b - SR.VD) * pxS * k > 0.6) out.push(`${name} runs from ${a.toFixed(1)} to ${b.toFixed(1)} m/s, not 0 to VD = ${SR.VD}`);
  }
  /* markers */
  const mk = [...svg0.matchAll(/<line x1="([\d.]+)" y1="15" x2="\1" y2="165\.0" stroke="#64748b"[^>]*\/><text x="([\d.]+)" y="([\d.]+)"[^>]*>(V[SAD])=([\d.]+) ([^<]+)<\/text>/g)].map((m) => ({ x: +m[1], tx: +m[2], ty: +m[3], n: m[4], v: +m[5], u: m[6] }));
  const want = { ...(d.wing ? { VS: SR.Vstall, VA: SR.VA } : {}), VD: SR.VD };
  for (const [n, v] of Object.entries(want)) {
    const m = mk.find((z) => z.n === n);
    if (!m) { out.push(`${n} not marked`); continue; }
    if (Math.abs(X(m.x) / k - v) * pxS * k > 0.6) out.push(`${n} drawn at ${X(m.x).toFixed(1)} ${u}, not ${(v * k).toFixed(1)}`);
    if (m.u !== u || Math.abs(m.v - v * k) > 0.051) out.push(`${n} labelled ${m.v} ${m.u}, not ${(v * k).toFixed(1)} ${u}`);
  }
  for (const m of mk) if (!(m.n in want)) out.push(`${m.n} marked on a design with no wing`);
  if (/\bV[SA]=/.test(svg0) && !d.wing) out.push("VS or VA printed on a design with no wing");
  for (let i = 0; i < mk.length; i++) for (let j = 0; j < i; j++) {
    const W = (m) => `${m.n}=${m.v.toFixed(1)} ${m.u}`.length * 3.5, a = mk[i], b = mk[j];
    if (Math.abs(a.ty - b.ty) < 7 && Math.min(a.tx, b.tx) > Math.max(a.tx - W(a), b.tx - W(b))) out.push(`labels ${a.n} and ${b.n} print over one another`);
  }
  for (const g of SR.vnBasis?.gustLines ?? []) {
    const ends = [...svg0.matchAll(/<line x1="45\.0" y1="[\d.]+" x2="([\d.]+)" y2="([\d.]+)" stroke="#d97706"/g)].map((m) => [X(+m[1]) / k, YY(+m[2])]);
    if (!ends.some(([v, n]) => Math.abs(v - g.V) * pxS * k < 0.6 && Math.abs(n - g.nPos) * pxN < 0.8)) out.push(`gust line to (${g.V}, ${g.nPos}) not drawn there`);
  }
  return out;
}
/* engine.js vnData's own inputs: the cruise density and the wing CLmax input (1.5 when unset; the stall
   speed uses the airfoil's CLmax instead, which is N-58, a model finding, not a drawing one) */
const RHO_CR = (d) => d.SR.rhoCr;
const CLMAX = (d) => d.p.clMaxWing ?? 1.5;

/* ── 4: the engine's V-n table ─────────────────────────────────────── */
function engineFindings(M) {
  const out = [];
  for (const d of DESIGNS) {
    const SR = M.runSizing(engineInputs(d.p)), cap1 = SR.vnBasis?.capPos ?? SR.nLimit, cap2 = SR.vnBasis?.capNeg ?? SR.nLimitNeg;
    for (const [i, r] of SR.vnData.entries()) {
      if (![r.v, r.nPos, r.nNeg].every(Number.isFinite)) { out.push(`${d.key} vnData[${i}] = ${JSON.stringify(r, (k, x) => (typeof x === "number" && !Number.isFinite(x) ? String(x) : x))}`); break; }
      if (!d.wing && (r.nPos !== cap1 || r.nNeg !== cap2)) { out.push(`${d.key} vnData[${i}]: ${r.nPos} / ${r.nNeg}, not the limits ${cap1} / ${cap2} (no wing, nothing to stall)`); break; }
      if (d.wing && i === 0 && (Math.abs(r.nPos) > 0 || Math.abs(r.nNeg) > 0)) { out.push(`${d.key} vnData[0]: ${r.nPos} / ${r.nNeg}, not 0`); break; }
    }
  }
  return out;
}

/* ── 5: history, gallery, design space ─────────────────────────────── */
async function panelFindings(M) {
  const out = [], U = M.makeUnits(false);
  /* version history: saved in this order, so the newest is the multicopter, then a lift+cruise, then an old entry */
  store = {};
  const lc = DESIGNS.find((d) => d.key === "liftcruise"), mc = DESIGNS.find((d) => d.key === "multicopter");
  const entry = (d) => { const r = M.history.saveVersionToHistory(d.p, d.SR); if (!r.ok) out.push(`history: ${d.key} not saved: ${r.error}`); return JSON.parse(store[M.history.HISTORY_KEY])[0]; };
  const eL = entry(lc), eM = entry(mc), eL2 = entry(lc);
  if (Math.abs(parseFloat(eL.SM) - lc.SR.SM_vt * 100) > 0.051 || M.history.entrySM(eL) !== parseFloat(eL.SM)) out.push(`history: lift+cruise entry SM "${eL.SM}"`);
  if (eM.SM !== "—" || M.history.entrySM(eM) !== null) out.push(`history: multicopter entry SM "${eM.SM}", read as ${M.history.entrySM(eM)}`);
  const old = { ...eM, SM: "0.0" }, oldParams = { ...old, design: undefined };
  if (M.history.entrySM(old) !== null || M.history.entrySM(oldParams) !== null) out.push(`history: a multicopter saved before CHG-023 reads as ${M.history.entrySM(old)} / ${M.history.entrySM(oldParams)}`);
  const hist = (list) => { store[M.history.HISTORY_KEY] = JSON.stringify(list); try { return renderToStaticMarkup(React.createElement(M.DesignVersionHistory, { params: lc.p, SR: lc.SR, SC: M.SC, U, user: null, onAuth: noop, onLoadVersion: noop })); } catch (e) { out.push(`history panel: threw ${e.message}`); return "<i>Stat. Margin</i><i>threw</i>"; } };
  const unitOf = (h) => after(h, "Stat. Margin", 3).replace(/\s+/g, " ");
  const a = unitOf(hist([eM, eL])), b = unitOf(hist([old, eL])), c = unitOf(hist([eL2, eM])), e2 = unitOf(hist([eL2, { ...eL, SM: (parseFloat(eL.SM) - 2).toFixed(1) }]));
  for (const [n, t] of [["new multicopter entry", a], ["old multicopter entry", b]]) if (!t.startsWith("— ") || /%|NaN|\d\.\d\s*%?/.test(t.slice(0, 4))) out.push(`history: ${n} shown as "${t}"`);
  if (/NaN/.test(a + b + c + e2)) out.push("history: NaN printed");
  if (!c.startsWith(`${eL2.SM} %`) || /[+-]\d/.test(c)) out.push(`history: a margin change against a design that has none: "${c}"`);
  if (!e2.includes("+2.0")) out.push(`history: the margin change between two winged designs is "${e2}", not +2.0`);
  /* N-57: the headline numbers are stored as text, and must print as numbers in either system, with the change in the printed unit */
  for (const imp of [false, true]) {
    const UU = M.makeUnits(imp), k = imp ? 2.20462 : 1;
    store[M.history.HISTORY_KEY] = JSON.stringify([{ ...eL, MTOW: "2750", range: "160", bWing: "12.35", payload: "455" }, { ...eL, MTOW: "2650", range: "150", bWing: "12.15", payload: 400 }]);
    let h; try { h = renderToStaticMarkup(React.createElement(M.DesignVersionHistory, { params: lc.p, SR: lc.SR, SC: M.SC, U: UU, user: null, onAuth: noop, onLoadVersion: noop })); } catch (e) { out.push(`history panel${imp ? " imperial" : ""}: threw ${e.message}`); continue; }
    const m = after(h, "MTOW", 3).replace(/\s+/g, " "), want = `${UU.mass(2750)} ${UU.massU} +${(100 * k).toFixed(1)}${UU.massU}`;
    if (m.replace(/ \+/, " +").replace(/\s+(?=[a-z]+$)/, "") !== want) out.push(`history panel${imp ? " imperial" : ""}: MTOW "${m}", not "${want}"`);
  }
  /* gallery */
  const row = (d, id) => ({ id, name: `${d.key} ${id}`, author: "x", mtow: d.SR.MTOW, range_km: d.p.range, bwing: d.SR.bWing || 0, n_prop: d.p.nPropHover, drotor: d.p.propDiam, payload: d.p.payload,
    sm: Number.isFinite(d.SR.SM) ? +f1(d.SR.SM) : 0, etot: d.SR.Etot, tags: "[]", color: "#123456", owner_token: "x", params: JSON.stringify({ ...d.p }) });
  for (const d of [lc, mc]) {
    globalThis.__gal = { rows: [row(d, 901)], open: 901 };
    const h = renderToStaticMarkup(React.createElement(M.DesignGallery, { SC: M.SC, SR: d.SR, params: d.p, U, user: null, onAuth: noop, onLoadDesign: noop })), v = visible(h);
    const card = [...v.matchAll(/¦SM: ?¦([^¦]*)¦/g)].map((m) => m[1]), open = after(h, "SM", 2);
    const want = d.wing ? `${+f1(d.SR.SM)}%` : "—";
    if (!card.includes(want) || (!d.wing && card.includes("0%"))) out.push(`gallery card, ${d.key}: "${card.join(", ")}", not "${want}"`);
    const wantO = d.wing ? `${+f1(d.SR.SM)}` : "—";
    if (open === null || !open.startsWith(wantO) || (!d.wing && /%/.test(open))) out.push(`gallery detail, ${d.key}: "${open}", not "${wantO}"`);
    globalThis.__gal = null;
  }
  /* design space: the panel's own run, 8 samples */
  for (const d of [lc, mc]) {
    globalThis.__dse = null; globalThis.__dseOut = null; globalThis.__dseRun = null;
    const el = () => renderToStaticMarkup(React.createElement(M.DesignSpacePanel, { params: d.p, SR: d.SR, runSizingFn: M.runSizing, SC: M.SC, U, onApply: noop }));
    el();
    if (typeof globalThis.__dseRun !== "function") { out.push("design space: no run function"); continue; }
    const err = console.error; console.error = noop; try { await globalThis.__dseRun(); } finally { console.error = err; }
    const R = globalThis.__dseOut;
    if (!R || !R.pts.length) { out.push(`design space, ${d.key}: no point`); continue; }
    if (d.wing ? !R.pts.every((q) => Number.isFinite(q.SM)) : !R.pts.every((q) => q.SM === null)) out.push(`design space, ${d.key}: margins ${JSON.stringify(R.pts.slice(0, 3).map((q) => q.SM))}`);
    R.pts.forEach((q) => { q.pareto = true; });
    globalThis.__dse = { results: R, x: "SM", c: "SM" };
    const h = el(), v = visible(h), plotted = (h.match(/recharts-scatter-symbol/g) || []).length;
    if (/undefined|NaN/.test(h)) out.push(`design space, ${d.key}: undefined or NaN in the drawing`);
    if (d.wing ? plotted !== R.pts.length : plotted !== 0) out.push(`design space, ${d.key}, static margin axis: ${plotted} of ${R.pts.length} points drawn`);
    if (!d.wing && !v.includes("These designs have no wing, so they have no static margin to plot.")) out.push(`design space, ${d.key}: nothing says why the plot is empty`);
    const cell = v.slice(v.indexOf("¦Pack SED Wh/kg¦")).split("¦").slice(2, 12)[6];
    const wantCell = d.wing ? /^-?[\d.]+%$/ : /^—$/; if (!wantCell.test((cell ?? "").trim())) out.push(`design space, ${d.key}: table margin "${cell}"`);
    globalThis.__dse = { results: R, x: "range", c: "SM" };
    const h2 = el(), n2 = (h2.match(/recharts-scatter-symbol/g) || []).length;
    if (n2 !== R.pts.length) out.push(`design space, ${d.key}, range axis: ${n2} of ${R.pts.length} points drawn`);
    if (!d.wing) { const sc = [...h2.matchAll(/<circle[^>]*fill="([^"]+)"/g)].map((m) => m[1]); if (sc.some((x) => x !== M.SC.muted)) out.push(`design space, ${d.key}: coloured by a margin it has not (${sc.find((x) => x !== M.SC.muted)})`); }
    globalThis.__dse = null;
  }
  return out;
}

/* ── 6: source scan ────────────────────────────────────────────────── */
const TIMES = /\bSM(?:_vt)?\)?\s*\*\s*100/, LITERAL = /\bSM(?:_vt)?\s*(?:>=|<=|>|<)\s*-?0?\.\d+/, SPEED = /\.speed\((?:SR|R)\.(?:Vstall|VA)\)/;
const ALLOWED = [
  ["src/engine.js", /smCrit\.governingCriterion/, "a WING_ONLY_CHECKS row, dropped for a wingless layout"],
  ["src/lib/wing-borne.js", /Number\.isFinite\(sm\)/, "the formatter"],
  ["src/lib/mc-stats.js", /Number\.isFinite\(Rs\.SM_vt\)/, "guarded (chart-axes gate)"],
  ["src/Components.jsx", /hasMargin\?/, "guarded"],
  ["src/export/report.js", /x_\{NP\}|row\("Static Margin","SM"/, "section 9 prints them only with a wing"],
  ["src/export/report-derivations.js", /SM = 100\\,\\frac/, "inside npTerms, only with a wing"],
  ["src/panels/DesignSpacePanel.jsx", /Number\.isFinite\(R\.SM_vt\)\?/, "guarded"],
  ["src/tabs/StabilityTab.jsx", /KPI label="Static Margin"|\["Static Margin",`|"OK" : SR\.SM<0\.05/, "inside hasWing (and a comment that quotes the retired grading)"],
  ["src/tabs/VTailTab.jsx", /ReferenceLine x=\{SR\.SM_vt\*100\}|value:`SM=\$\{/, "the tab is hidden without a tail (the chart itself is CHG-024)"],
  ["src/tabs/WeatherTab.jsx", /fx\.VstallToday==null/, "guarded"],
];
function files(dir) { return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === "engine" ? [] : files(p)) : /\.jsx?$/.test(f) ? [p] : []; }); }
const SRC_FILES = files(join(ROOT, "src")).map((p) => [relative(ROOT, p).replace(/\\/g, "/"), readFileSync(p, "utf8").replace(/\r\n/g, "\n")]);
function scanFindings(mutate = []) {
  const out = [];
  for (const [f, text0] of SRC_FILES) {
    const ms = mutate.filter((m) => f.endsWith(m.file) || m.file.endsWith(f));
    const text = ms.length ? applyTo(f, text0, ms) : text0;
    for (const line of text.split("\n")) {
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue;
      if (!TIMES.test(line) && !LITERAL.test(line) && !SPEED.test(line)) continue;
      if (ALLOWED.some(([p, rx]) => p === f && rx.test(line))) continue;
      if (f.startsWith("src/export/report.js") && /wingSpeed/.test(line)) continue;
      if (f === "src/tabs/ConvergenceTab.jsx" && /wingSpeed\(v\)==null/.test(line)) continue;
      out.push(`${f}: ${line.trim().slice(0, 120)}`);
    }
  }
  return out;
}

/* ── run ───────────────────────────────────────────────────────────── */
const SECTIONS = { tabs: tabFindings, report: reportFindings, "engine V-n table": engineFindings, "history, gallery, design space": panelFindings };
async function runAll(M, only = Object.keys(SECTIONS)) {
  const out = [];
  for (const n of only) out.push([n, await SECTIONS[n](M)]);
  return out;
}
/* a mutant can only show where its file is used */
const sectionOf = (f) => (/wing-borne\.js$/.test(f) ? Object.keys(SECTIONS) : /engine\.js$/.test(f) ? ["engine V-n table"] : /src\/tabs\/|certification-view\.js$/.test(f) ? ["tabs"] : /src\/export\//.test(f) ? ["report"] : ["history, gallery, design space"]);
console.log("\nWHAT THE APP PRINTS");
const CLEAN = [...await runAll(M0), ["source scan", scanFindings()]];
const KNOWN = new Set(CLEAN.flatMap(([n, f]) => f.map((x) => `${n}: ${x}`)));
for (const [name, f] of CLEAN) check(!f.length, name, f.slice(0, 6).join("\n          ") + (f.length > 6 ? `\n          ... ${f.length - 6} more` : ""));

console.log("\nMUTANTS — each must be caught");
const m1 = (file, from, to) => [{ file, from, to }];
const MUTANTS = [
  ["formatter: null * 100", m1("src/lib/wing-borne.js", "export const smPct = (sm, dp = 1) => (Number.isFinite(sm) ? (sm * 100).toFixed(dp) : NO_VALUE);", "export const smPct = (sm, dp = 1) => (sm * 100).toFixed(dp);")],
  ["formatter with unit: null * 100", m1("src/lib/wing-borne.js", "(Number.isFinite(sm) ? `${(sm * 100).toFixed(dp)}${unit}` : NO_VALUE)", "(`${(sm * 100).toFixed(dp)}${unit}`)")],
  ["verdict: no lower limit", m1("src/lib/wing-borne.js", 'sm < SR.smMin ? "low" : ', "")],
  ["verdict: no upper limit", m1("src/lib/wing-borne.js", 'sm > SR.smMax ? "high" : "ok"', '"ok"')],
  ["verdict: the literals 5 % and 25 %", m1("src/lib/wing-borne.js", 'return sm < SR.smMin ? "low" : sm > SR.smMax ? "high" : "ok";', 'return sm < 0.05 ? "low" : sm > 0.25 ? "high" : "ok";')],
  ["band text from literals", m1("src/lib/wing-borne.js", "`${pc(SR.smMin)} to ${pc(SR.smMax)} %`", '"5 to 25 %"')],
  ["speeds: 0 shown as a speed", m1("src/lib/wing-borne.js", "(v) => (v > 0 ? v : null)", "(v) => v")],
  ["hasWingOf always true", m1("src/lib/wing-borne.js", "?.hasWing !== false;", "?.hasWing !== 0;")],
  ["Overview KPI: the old value", m1("src/tabs/OverviewTab.jsx", "value={smPct(SR.SM)} color={smColour(SR.SM,SR,SC)}", 'value={(SR.SM*100).toFixed(1)} color={smColour(SR.SM,SR,SC)}')],
  ["Overview KPI: the old literals", m1("src/tabs/OverviewTab.jsx", "color={smColour(SR.SM,SR,SC)}", "color={SR.SM>5/100&&SR.SM<25/100?SC.green:SC.red}")],
  ["Overview KPI: a fixed band", m1("src/tabs/OverviewTab.jsx", 'band:`${smBandText(SR)}${SR.smAdvisory?", advisory":""}`', 'band:"FBW −10 to 25%"')],
  ["Overview KPI: the band shown on a wingless design", m1("src/tabs/OverviewTab.jsx", "...(Number.isFinite(SR.SM)?{unit", "...(true?{unit")],
  ["Convergence: the old margin cell", m1("src/tabs/ConvergenceTab.jsx", "smText(SR.SM),smColour(SR.SM,SR,SC)", "`${(+SR.SM*100).toFixed(1)}%`,smColour(SR.SM,SR,SC)")],
  ["Convergence: the old speeds", m1("src/tabs/ConvergenceTab.jsx", "wingSpeed(v)==null?NO_VALUE:", "")],
  ["tail tab KPI: the old literals", m1("src/tabs/VTailTab.jsx", "color={smColour(SR.SM_vt, SR, SC)}\n", "color={SR.SM_vt>=5/100&&SR.SM_vt<=25/100?SC.green:SC.red}\n")],
  ["conventional tail KPI: the old literals", m1("src/tabs/VTailTab.jsx", "color={smColour(SR.SM, SR, SC)}", "color={SR.SM>5/100&&SR.SM<25/100?SC.green:SC.red}")],
  ["tail table: the old literals", m1("src/tabs/VTailTab.jsx", '"",smColour(SR.SM_vt, SR, SC)]', '"",SR.SM_vt>=5/100&&SR.SM_vt<=25/100?SC.green:SC.red]')],
  ["certification: the margin printed without a wing", m1("src/lib/certification-view.js", 'Number.isFinite(SR?.SM_vt) ? `static margin', 'true ? `static margin')],
  ["certification: a fixed band", m1("src/lib/certification-view.js", "This tool's own band is ${smBandText(SR)} MAC.", "This tool's own band is −10 to 25 % MAC.")],
  ["V-n tab: VS drawn at 0", m1("src/tabs/VnDiagramTab.jsx", '["VS",Vstall,SC.amber]', '["VS",Vstall??0,SC.amber]')],
  ["V-n tab: VA drawn at 0", m1("src/tabs/VnDiagramTab.jsx", '["VA",VA,SC.purple]', '["VA",VA??0,SC.purple]')],
  ["V-n tab: 0/0 at v = 0", m1("src/tabs/VnDiagramTab.jsx", "Math.min(WL>0?0.5*rhoCr_vn*v*v*CLmax_vn/WL:Infinity,", "Math.min(0.5*rhoCr_vn*v*v*CLmax_vn/WL,")],
  ["V-n tab: equivalent airspeed title", m1("src/tabs/VnDiagramTab.jsx", "True airspeed at cruise height (${U.speedU})", "EAS (${U.speedU})")],
  ["engine: nPos 0/0 at v = 0", m1("src/engine.js", "Math.min(WL>0?0.5*rhoCr*v**2*CLmax/WL:Infinity,nManPos)", "Math.min(0.5*rhoCr*v**2*CLmax/WL,nManPos)")],
  ["engine: nNeg 0/0 at v = 0", m1("src/engine.js", "Math.max(WL>0?-0.5*rhoCr*v**2*0.8*CLmax/WL:-Infinity,nManNeg)", "Math.max(-0.5*rhoCr*v**2*0.8*CLmax/WL,nManNeg)")],
  ["engine: no wing taken as a wing that gives no lift", m1("src/engine.js", "Math.min(WL>0?0.5*rhoCr*v**2*CLmax/WL:Infinity,nManPos)", "Math.min(WL>0?0.5*rhoCr*v**2*CLmax/WL:0,nManPos)")],
  ["report KPI: the old value", m1("src/export/report.js", '<div class="kpi-val">${smText(SR.SM_vt)}</div>', '<div class="kpi-val">${fmt(+SR.SM_vt*100,1)}%</div>')],
  ["report abstract: the old sentence", m1("src/export/report.js", "kWh</strong>${Number.isFinite(SR.SM_vt)", "kWh</strong>${true")],
  ["report benchmark: the old target", m1("src/export/report.js", "${smBandText(SR)} MAC (this tool's", "5–25 % MAC (this tool's")],
  ["report benchmark: the old literals", m1("src/export/report.js", 'high:"✗ Above"}[smStatus(SR.SM_vt,SR)]', 'high:"✗ Above"}[SR.SM_vt>=5/100&&SR.SM_vt<=25/100?"ok":"low"]')],
  ["report speeds: 0.0 on a wingless design", m1("src/export/report.js", "wingSpeed(v)==null?row(n,s,`${NO_VALUE} (no wing)`,\"\"):", "")],
  ["report figure: a wing loading of 500 for a wingless design", m1("src/export/report.js", "SR.WL>0?0.5*rho_vf*v*v*CL/SR.WL:Infinity", "0.5*rho_vf*v*v*CL/(SR.WL||500)")],
  ["report figure: VS at 20 m/s for a wingless design", m1("src/export/report.js", "const Vstall_f=wingSpeed(SR.Vstall)", "const Vstall_f=SR.Vstall||20")],
  ["report figure: VA at 0 for a wingless design", m1("src/export/report.js", "VA_f=wingSpeed(SR.VA)", "VA_f=SR.VA")],
  ["report figure: ticks in m/s under the display unit", m1("src/export/report.js", "niceTicks(0,Vmx_f,R.speedK,8)", "niceTicks(0,Vmx_f,1,8)")],
  ["report figure: the positive side stops at VA", m1("src/export/report.js", "const mPts_f=vGrid_f.map(v=>", "const mPts_f=vGrid_f.filter(v=>v<=(VA_f??VD_f)).map(v=>")],
  ["report figure: the negative side stops at 0.9 VD", m1("src/export/report.js", "const mNeg_f=vGrid_f.map(v=>", "const mNeg_f=vGrid_f.filter(v=>v<=0.9*VD_f).map(v=>")],
  ["report figure: the negative side on the positive CLmax", m1("src/export/report.js", "Math.max(nNeg_f,-nAero_f(v,CLmax_n2))).toFixed(1)}`).join", "Math.max(nNeg_f,-nAero_f(v,CLmax_f))).toFixed(1)}`).join")],
  ["report figure: VA and VD labels swapped", m1("src/export/report.js", "${vMark_f(VA_f,'VA',0)}${vMark_f(VD_f,'VD',1)}", "${vMark_f(VA_f,'VD',0)}${vMark_f(VD_f,'VA',1)}")],
  ["report figure: equivalent airspeed title", m1("src/export/report.js", ">True airspeed at cruise height (${R.speedU})</text>", ">Equivalent Airspeed (${R.speedU})</text>")],
  ["derivation D9: the old literals", m1("src/export/report-derivations.js", 'smStatus(SR.SM, SR) === "ok" ?', "SR.SM >= 5/100 && SR.SM <= 25/100 ?")],
  ["derivation D9: the old target", m1("src/export/report-derivations.js", "${SR.smCriterionLabel} band ${smBandText(SR)}", "target 5–25 %")],
  ["history: the stored text passed to the unit formatters (N-57)", m1("src/lib/history.js", "out[k] = Number.isFinite(v) ? v : null;", "")],
  ["history: the change printed in kg under the display unit", m1("src/panels/DesignVersionHistory.jsx", "(of(cur) - of(prev)) * k;", "of(cur) - of(prev);")],
  ["history: 0.0 saved for a wingless design", m1("src/lib/history.js", "smPct(R?.SM_vt ?? R?.SM)", "Number((R?.SM_vt||R?.SM||0)*100).toFixed(1)")],
  ["history: an old wingless entry believed", m1("src/lib/history.js", "if (inputs && !hasWingOf(inputs)) return null;", "")],
  ["history: a change against a design with no margin", m1("src/panels/DesignVersionHistory.jsx", "if (of(cur)===null || of(prev)===null) return null;", "")],
  ["history: the stored text shown with its unit", m1("src/panels/DesignVersionHistory.jsx", "['Stat. Margin', entrySM(cur)===null?NO_VALUE:cur.SM, entrySM(cur)===null?'':'%', true]", "['Stat. Margin', cur.SM, '%', true]")],
  ["gallery: the stored 0 believed", m1("src/panels/DesignGallery.jsx", "hasWingOf(paramsOf(d)) ? (d.sm || d.SM || 0) : null", "(d.sm || d.SM || 0)")],
  ["gallery card: a unit on the dash", m1("src/panels/DesignGallery.jsx", "['SM',d.SM==null?NO_VALUE:d.SM+'%']", "['SM',(d.SM??NO_VALUE)+'%']")],
  ["gallery detail: a unit on the dash", m1("src/panels/DesignGallery.jsx", "sel.SM==null?'':'%'", "'%'")],
  ["design space: null * 100 collected", m1("src/panels/DesignSpacePanel.jsx", "SM:Number.isFinite(R.SM_vt)?+(R.SM_vt*100).toFixed(2):null,", "SM:+((+R.SM_vt)*100).toFixed(2),")],
  ["design space: nothing said when the plot is empty", m1("src/panels/DesignSpacePanel.jsx", "if(!filterPts.length&&(", "if(false&&(")],
  ["design space: coloured by a margin it has not", m1("src/panels/DesignSpacePanel.jsx", "return pt.SM==null?SC.muted:`hsl(", "return `hsl(")],
  ["design space: a unit on the dash in the table", m1("src/panels/DesignSpacePanel.jsx", 'pt.SM==null?NO_VALUE:pt.SM+"%",pt.bWing', 'pt.SM+"%",pt.bWing')],
  ["CSV: the old value", m1("src/App.jsx", '["Static Margin baseline (% MAC)",smPct(SR.SM,2),""]', '["Static Margin baseline (% MAC)",(SR.SM*100).toFixed(2),""]')],
  ["saved reports list: the old value", m1("src/AuthSystem.jsx", "SM: {smText(r.results.SM)}", "SM: {(r.results.SM*100)?.toFixed(1)}%")],
  ["AI optimiser: the old penalty", m1("src/panels/AIAssistantPanel.jsx", "if (sm !== null && sm < 0.04)   penalty += (0.04 - sm) * 8000;", "if (R.SM_vt < 0.04) penalty += (0.04 - R.SM_vt) * 8000;")],
  ["AI prompt: the old value", m1("src/panels/AIAssistantPanel.jsx", "`Static Margin:${smText(liveR.SM_vt)}\\n` +", "`Static Margin:${((liveR.SM_vt)*100).toFixed(1)}%\\n` +")],
];
/* App.jsx, AuthSystem.jsx and the AI panel are not rendered here; the scan reads them, and the mutants of those files are applied to its text. */
const SCAN_ONLY = /App\.jsx$|AuthSystem\.jsx$|AIAssistantPanel\.jsx$/;
for (const [name, ms] of MUTANTS) {
  let caught = false, why = "";
  try {
    const scanOnly = ms.every((m) => SCAN_ONLY.test(m.file));
    const res = scanOnly ? [["source scan", scanFindings(ms)]] : await runAll(await bundle(ENTRY, ms), sectionOf(ms[0].file));
    const bad = res.flatMap(([n, f]) => f.map((x) => `${n}: ${x}`)).filter((x) => !KNOWN.has(x));
    caught = bad.length > 0; why = bad[0] || "nothing the unmutated run does not also report";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("WING-BORNE DISPLAY GATE FAILED"); process.exit(1); }
console.log("WING-BORNE DISPLAY GATE PASSED");
