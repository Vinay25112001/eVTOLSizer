/* =====================================================================
   WING PLANFORM LABELS GATE (audit F-G09, CHG-018)
   =====================================================================
   The Wing & Aero planform draws its leading edge at SR.sweep, which is
   the LEADING-EDGE sweep (engine.js:1697, atan((Cr - Ct)/(b/2)), the
   trailing edge unswept). It then labelled its dashed quarter-chord line
   "Λ¼ = 9.57°": the LE value, on a line that runs at 7.21°. A dimension
   label that disagrees with the line it annotates by 2.36°.

   (The audit read SR.sweep as the quarter-chord sweep and concluded the LE
   was drawn wrong. CHG-015 corrected that reading: the LE is right, the
   label is wrong. This gate holds both halves.)

   The tab is rendered and the planform read back: the drawn LE and c/4
   lines are measured from their SVG coordinates (one scale on both axes)
   and compared with their labels; the c/4 label is also checked against
   the trapezoid identity computed here from the wing's area and span,
     tan L_c/4 = tan L_LE - (1 - lambda) / (A (1 + lambda)),  A = b^2 / S,
   and the LE label against the 3-D model's wing (aircraftGeometry).

   Run:  node validation/wing-planform.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry } from "../src/engine/geometry.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const D = 180 / Math.PI;

const TMP = mkdtempSync(join(ROOT, "node_modules", ".wing-planform-"));
let nB = 0;
async function bundleTab(mutate = []) {
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, `export { WingAeroTab } from ${JSON.stringify(join(ROOT, "src/tabs/WingAeroTab.jsx").replace(/\\/g, "/"))};`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /WingAeroTab\.jsx$/ }, (a) => {
        if (!mutate.length) return undefined;
        let s = readFileSync(a.path, "utf8");
        for (const m of mutate) { if (!s.includes(m.from)) throw new Error(`mutant pattern not found: ${m.from}`); s = s.split(m.from).join(m.to); }
        return { contents: s, loader: "jsx" };
      });
    } }],
  });
  return (await import(pathToFileURL(outfile).href)).WingAeroTab;
}

function appSwitch(key, SR0) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const Dm = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (Dm && isFinite(Dm)) next.propDiam = Dm;
  if (dflt.vCruise_ms && isFinite(dflt.vCruise_ms)) next.vCruise = dflt.vCruise_ms;
  if (dflt.LD_target && isFinite(dflt.LD_target)) next.LD = dflt.LD_target;
  if (dflt.etaHov && isFinite(dflt.etaHov)) next.etaHov = dflt.etaHov;
  if (dflt.tipSpeed_ms && isFinite(dflt.tipSpeed_ms)) next.tipSpeed = dflt.tipSpeed_ms;
  const w = Number(next.fusDiam) || Number(q.fusDiam) || 1.65;
  if (dflt.fusFineness && isFinite(dflt.fusFineness)) next.fusLen = +(dflt.fusFineness * w).toFixed(2);
  if (dflt.ewf && isFinite(dflt.ewf)) next.ewf = dflt.ewf;
  next.fusHeight = dflt.fusHeightRatio && isFinite(dflt.fusHeightRatio) ? +(dflt.fusHeightRatio * w).toFixed(2) : undefined;
  if (dflt.wingLoadingNm2 && isFinite(dflt.wingLoadingNm2)) next.wingLoadingNm2 = dflt.wingLoadingNm2;
  next.twRatio = Math.max(1.30, CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}

const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²",
  wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
const noop = () => {};
const ctx = (params, SR) => ({ SR, params, U, TTP: {}, tab: 2, customAFData: null, customAFError: null,
  customAirfoilInput: "", setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop });

/* Read the planform back. */
function readPlanform(html) {
  const i = html.indexOf('data-label="sweep-qc"');
  if (i < 0) return { why: "no c/4 label" };
  const s0 = html.lastIndexOf("<svg", i), s1 = html.indexOf("</svg>", i);
  const svg = html.slice(s0, s1);
  const poly = svg.match(/<polygon points="([^"]+)"/);
  if (!poly) return { why: "no planform polygon" };
  const [rootLE, tipLE] = poly[1].trim().split(/\s+/).map((t) => t.split(",").map(Number));
  const qc = [...svg.matchAll(/<line ([^>]*stroke-dasharray="5 3"[^>]*)>/g)].map((m) => {
    const g = (k) => Number(m[1].match(new RegExp(`\\b${k}="([^"]+)"`))[1]);
    return [g("x1"), g("y1"), g("x2"), g("y2")];
  }).find(([x1, , x2]) => x2 > x1);
  if (!qc) return { why: "no c/4 line" };
  const label = (k) => {
    const m = svg.match(new RegExp(`data-label="${k}"[^>]*>([^<]*)<`));
    const v = m && m[1].match(/=(-?[\d.]+)°/);
    return v ? Number(v[1]) : NaN;
  };
  return {
    leDrawn: Math.atan2(tipLE[1] - rootLE[1], tipLE[0] - rootLE[0]) * D,
    qcDrawn: Math.atan2(qc[3] - qc[1], qc[2] - qc[0]) * D,
    leLabel: label("sweep-le"), qcLabel: label("sweep-qc"),
  };
}

function findings(SR, p, html) {
  const r = readPlanform(html);
  if (r.why) return [r.why];
  const out = [];
  const A = SR.bWing ** 2 / SR.Swing, lam = SR.Ct_ / SR.Cr_;
  const qcIdentity = Math.atan(Math.tan(SR.sweep / D) - (1 - lam) / (A * (1 + lam))) * D;
  const wing = aircraftGeometry(p, SR).bodies.find((b) => b.kind === "wing");
  /* Coordinates are written to 0.1 px over a ~300 px half-span: about
     0.02 deg of angle. The labels print two decimals. */
  if (Math.abs(r.leLabel - r.leDrawn) > 0.06) out.push(`LE label ${r.leLabel}° vs drawn LE ${r.leDrawn.toFixed(3)}°`);
  if (Math.abs(r.qcLabel - r.qcDrawn) > 0.06) out.push(`c/4 label ${r.qcLabel}° vs drawn c/4 line ${r.qcDrawn.toFixed(3)}°`);
  if (Math.abs(r.qcLabel - qcIdentity) > 0.006) out.push(`c/4 label ${r.qcLabel}° vs the trapezoid identity ${qcIdentity.toFixed(3)}°`);
  if (wing && Math.abs(r.leLabel - wing.sweepDeg) > 0.006) out.push(`LE label ${r.leLabel}° vs the 3-D wing's ${wing.sweepDeg}°`);
  return { out, r, qcIdentity };
}

console.log("WING PLANFORM LABELS GATE — the Wing & Aero planform's sweep labels against the lines they annotate");
console.log("=".repeat(84));

const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
const CASES = [
  ["default", { ...DEFAULT_PARAMS }],
  ["aspect ratio 12", { ...DEFAULT_PARAMS, AR: 12 }],
  ["taper 0.30", { ...DEFAULT_PARAMS, taper: 0.30 }],
  ["taper 0.80", { ...DEFAULT_PARAMS, taper: 0.80 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, SR0)]),
].map(([name, p]) => ({ name, p, SR: runSizing(engineInputs(p)) })).filter((c) => c.SR.bWing > 0);

async function runAll(Tab) {
  return CASES.map((c) => {
    let html;
    try { html = renderToStaticMarkup(React.createElement(Tab, ctx(c.p, c.SR))); }
    catch (e) { return [c.name, { out: [`render threw: ${e.message}`] }]; }
    const f = findings(c.SR, c.p, html);
    return [c.name, Array.isArray(f) ? { out: f } : f];
  });
}

const Tab = await bundleTab();
console.log("\nRENDERED — labels against the drawn lines, the identity and the 3-D wing");
for (const [n, f] of await runAll(Tab)) {
  check(!f.out.length, n, f.out.join("; ") ||
    `LE ${f.r.leLabel}° (drawn ${f.r.leDrawn.toFixed(2)}°); c/4 ${f.r.qcLabel}° (drawn ${f.r.qcDrawn.toFixed(2)}°, identity ${f.qcIdentity.toFixed(3)}°)`);
}

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "c/4 line labelled with the LE sweep (the old label)", m: [{ from: "Λ¼={qcDeg.toFixed(2)}°", to: "Λ¼={SR.sweep}°" }] },
  { name: "c/4 angle with the wrong sign of the taper term", m: [{ from: "Math.tan(sw)-(Cr-Ct)/(2*b)", to: "Math.tan(sw)+(Cr-Ct)/(2*b)" }] },
  { name: "LE drawn at the c/4 angle (the audit's proposed reading)", m: [{ from: "yTip=yRoot+(b/2)*Math.tan(sw)*sc", to: "yTip=yRoot+(b/2)*Math.tan(sw)*0.75*sc" }] },
];
for (const mu of MUTANTS) {
  let caught, why;
  try {
    const res = await runAll(await bundleTab(mu.m));
    const bad = res.filter(([, f]) => f.out.length);
    caught = bad.length > 0; why = caught ? `${bad[0][0]}: ${bad[0][1].out[0]}` : "nothing failed";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("WING PLANFORM LABELS GATE FAILED"); process.exit(1); }
console.log("WING PLANFORM LABELS GATE PASSED");
