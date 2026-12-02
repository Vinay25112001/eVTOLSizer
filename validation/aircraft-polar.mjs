/* =====================================================================
   AIRCRAFT POLAR GATE (audit F-G06, CHG-017)
   =====================================================================
   The Wing & Aero tab drew a 2-D SECTION polar on an aircraft's axes:
   L/D peaked at 148 beside the sized aircraft's 11.86, the curve did not
   move when the design did, its lift slope was the section's and its CL at
   zero incidence the literal 0.40. The report's Figure 4 drew the same curve
   and put the "design point" at the legacy clDesign input, off the curve.

   This gate holds the replacement to the engine, in three layers.

   DATA. Every polar point satisfies the engine's own drag law,
     CD = CD0tot + (CDi / CLcruise^2) CL^2,
   with k read from the engine's induced drag at cruise, not recomputed
   here; the cruise point carries SR.CDtot and SR.LDact; the lift slope is
   SR.CLaW; the zero-lift angle is the section's thin-aerofoil value, and
   that integral reproduces published values (NACA 2412: -2.077 deg,
   Anderson, Fundamentals of Aerodynamics, his worked 2412 example;
   a = 1.0 mean line: exactly -c_li / 2 pi). The polar moves with the
   design (payload, aspect ratio).

   RENDERED. The tab is bundled and rendered with every chart at a fixed
   size, and the drawn curves are read back: each axis must place a point
   linearly by its value (a Recharts CATEGORY axis spaces points by index,
   which is what the old charts did), and the cruise marker must sit on
   the drawn curve. The report's Figure 4 is generated and read the same
   way.

   MUTANTS. Engine and chart mutants are built and run; each must fail.

   Run:  node validation/aircraft-polar.mjs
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
import { zeroLiftAngleRad, meanLineOf } from "../src/engine/naca.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const deg = (r) => (r * 180) / Math.PI;

/* ── Bundling, with optional source mutations ──────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".aircraft-polar-"));
let nBundle = 0;
async function bundle(entrySrc, mutate = []) {
  const entry = join(TMP, `entry-${nBundle}.jsx`), outfile = join(TMP, `out-${nBundle++}.mjs`);
  writeFileSync(entry, entrySrc);
  const shim = join(TMP, "recharts-shim.jsx");
  /* ResponsiveContainer measures the DOM, so it draws nothing in static
     markup; the shim hands its chart a fixed size instead. Everything else
     is the real Recharts. */
  writeFileSync(shim, `export * from "recharts";
import React from "react";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: 400, height: height || 185 });
`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three"],
    plugins: [{
      name: "shim-and-mutate",
      setup(b) {
        b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === shim ? { path: "recharts", external: true } : { path: shim }));
        b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
          const hits = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
          if (!hits.length) return undefined;
          let src = readFileSync(a.path, "utf8");
          for (const m of hits) {
            if (!src.includes(m.from)) throw new Error(`mutant "${m.name}": pattern not found in ${m.file}`);
            src = src.split(m.from).join(m.to);
          }
          return { contents: src, loader: a.path.endsWith("x") ? "jsx" : "js" };
        });
      },
    }],
  });
  return import(pathToFileURL(outfile).href);
}
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
const ENTRY = `export { runSizing } from ${src("src/engine.js")};
export { WingAeroTab } from ${src("src/tabs/WingAeroTab.jsx")};
export { generateReport } from ${src("src/export/report.js")};
`;

/* ── The app's configuration switch, as the other gates replay it ───── */
function appSwitch(key, runSizing, SR0) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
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

/* ── DATA: the polar against the engine ─────────────────────────────── */
function dataFindings(SR) {
  const P = SR.polarData || [], out = [];
  if (!(SR.CLcruise > 0)) return P.length ? ["wingless design carries a polar"] : [];
  const cr = P.find((d) => d.cruise);
  if (!cr) return ["no cruise point in the polar"];
  const k = SR.CDi / SR.CLcruise ** 2;
  let worstCD = 0;
  for (const d of P) worstCD = Math.max(worstCD, Math.abs(d.CD - (SR.CD0tot + k * d.CL * d.CL)));
  /* CD is stored to 5 decimals (0.5e-5) and CL to 4 (0.5e-4, which moves
     k CL^2 by up to 2 k CLmax 0.5e-4): the bound is the rounding, no more. */
  const tolCD = 0.5e-5 + 2 * k * SR.selAF.CLmax * 0.5e-4 + 1e-9;
  if (worstCD > tolCD) out.push(`a point is off CD0tot + k CL^2 by ${worstCD.toExponential(2)} (rounding bound ${tolCD.toExponential(2)})`);
  if (Math.abs(cr.CL - SR.CLcruise) > 1e-4) out.push(`cruise CL ${cr.CL} vs ${SR.CLcruise}`);
  if (Math.abs(cr.CD - SR.CDtot) > 1e-5) out.push(`cruise CD ${cr.CD} vs ${SR.CDtot}`);
  if (Math.abs(cr.LD - SR.LDact) > 0.006) out.push(`cruise L/D ${cr.LD} vs ${SR.LDact}`);
  if (Math.abs(P[P.length - 1].CL - SR.selAF.CLmax) > 1e-4) out.push(`curve ends at CL ${P[P.length - 1].CL}, not CLmax ${SR.selAF.CLmax}`);
  const aL0 = zeroLiftAngleRad(SR.selAF?.name);
  if (aL0 != null) {
    const a = P[0], b = P[P.length - 1];
    const slope = (b.CL - a.CL) / ((b.alpha - a.alpha) * Math.PI / 180);
    if (Math.abs(slope / SR.CLaW - 1) > 2e-3) out.push(`lift slope ${slope.toFixed(4)} /rad vs CLaW ${SR.CLaW}`);
    const at0 = a.alpha - deg(a.CL / slope);
    if (Math.abs(at0 - deg(aL0)) > 0.01) out.push(`alpha at CL = 0 ${at0.toFixed(3)} vs alpha_L0 ${deg(aL0).toFixed(3)}`);
  } else if (P.some((d) => d.alpha != null)) out.push("alpha drawn for a section whose zero-lift angle is unknown");
  return out;
}

/* ── RENDERED: read the drawn curves back ───────────────────────────── */
const num = (s) => Number(s);
function pathVertices(d) {
  return [...String(d).matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [num(m[1]), num(m[2])]);
}
function linFitResidual(xs, vs) {
  const n = xs.length, mv = vs.reduce((a, b) => a + b, 0) / n, mx = xs.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, svv = 0;
  for (let i = 0; i < n; i++) { sxy += (vs[i] - mv) * (xs[i] - mx); svv += (vs[i] - mv) ** 2; }
  const b = sxy / svv, a = mx - b * mv;
  return Math.max(...xs.map((x, i) => Math.abs(x - (a + b * vs[i]))));
}
function chartsIn(html) {
  const i = html.indexOf('data-polar="aircraft"');
  if (i < 0) return null;
  const j = html.indexOf('data-polar="caption"', i);
  const seg = html.slice(i, j < 0 ? undefined : j);
  return seg.split('<svg class="recharts-surface"').slice(1);
}
function renderedFindings(SR, html) {
  const out = [];
  const P = SR.polarData, cr = P.find((d) => d.cruise), ci = P.indexOf(cr);
  const charts = chartsIn(html);
  if (!charts) return ["the aircraft polar block is not rendered"];
  const hasAlpha = P.every((d) => Number.isFinite(d.alpha));
  const spec = [
    { name: "drag polar", cls: "recharts-line-curve", x: "CD", y: "CL" },
    ...(hasAlpha ? [{ name: "lift curve", cls: "recharts-line-curve", x: "alpha", y: "CL" }] : []),
    { name: "L/D", cls: "recharts-area-curve", x: "CL", y: "LD" },
  ];
  if (charts.length !== spec.length) return [`${charts.length} polar charts drawn, ${spec.length} expected`];
  spec.forEach((s, k) => {
    const c = charts[k];
    const m = c.match(new RegExp(`class="recharts-curve ${s.cls}"[^>]*?\\sd="([^"]+)"`)) || c.match(new RegExp(`\\sd="([^"]+)"[^>]*class="recharts-curve ${s.cls}"`));
    if (!m) { out.push(`${s.name}: no curve drawn`); return; }
    const V = pathVertices(m[1]);
    if (V.length !== P.length) { out.push(`${s.name}: ${V.length} vertices for ${P.length} points`); return; }
    const rx = linFitResidual(V.map((v) => v[0]), P.map((d) => d[s.x]));
    const ry = linFitResidual(V.map((v) => v[1]), P.map((d) => d[s.y]));
    if (rx > 0.6) out.push(`${s.name}: x is not linear in ${s.x} (worst ${rx.toFixed(2)} px off)`);
    if (ry > 0.6) out.push(`${s.name}: y is not linear in ${s.y} (worst ${ry.toFixed(2)} px off)`);
    const dots = [...c.matchAll(/<circle[^>]*class="[^"]*recharts-reference-dot-dot[^"]*"[^>]*>/g)].map((t) => [num(t[0].match(/cx="([^"]+)"/)[1]), num(t[0].match(/cy="([^"]+)"/)[1])]);
    if (!dots.length) { out.push(`${s.name}: no cruise marker`); return; }
    const [cx, cy] = dots[0], [vx, vy] = V[ci];
    const off = Math.hypot(cx - vx, cy - vy);
    if (off > 0.75) out.push(`${s.name}: cruise marker ${off.toFixed(2)} px off the curve's cruise point`);
  });
  const cap = html.slice(html.indexOf('data-polar="caption"'));
  for (const [what, val] of [["CD0", (+SR.CD0tot).toFixed(4)], ["e", (+SR.eOsw).toFixed(3)], ["L/D", String(SR.LDact)], ["CLmax", String(SR.selAF.CLmax)]]) {
    if (!cap.includes(val)) out.push(`caption does not carry ${what} = ${val}`);
  }
  if (hasAlpha && !cap.includes((+SR.CLaW).toFixed(3))) out.push(`caption does not carry CLaW ${(+SR.CLaW).toFixed(3)}`);
  if (/CL_des/.test(html)) out.push("the legacy CL_des line is drawn");
  return out;
}

/* The report's Figure 4: the polyline and the cruise circle, read back. */
function reportFindings(SR, p, html) {
  const out = [];
  const i = html.indexOf("Drag Coefficient");
  const s0 = html.lastIndexOf("<svg", i), s1 = html.indexOf("</svg>", i);
  if (i < 0 || s0 < 0) return ["Figure 4 not found"];
  const svg = html.slice(s0, s1);
  const poly = svg.match(/<polyline points="([^"]+)"/);
  if (!poly) return ["Figure 4 draws no polar"];
  const V = poly[1].trim().split(/\s+/).map((t) => t.split(",").map(Number));
  const shown = SR.polarData.filter((d) => d.CL >= 0 && d.CL <= 1.6 && d.CD > 0 && d.CD < 0.3);
  if (V.length !== shown.length) out.push(`Figure 4: ${V.length} vertices for ${shown.length} points`);
  if (Math.abs(shown[shown.length - 1].CL - SR.selAF.CLmax) > 1e-4) out.push("Figure 4 drops the top of the polar");
  const c = svg.match(/<circle cx="([^"]+)" cy="([^"]+)"/);
  if (!c) out.push("Figure 4 has no cruise point");
  else {
    let best = Infinity;
    for (let k = 1; k < V.length; k++) {
      const [x1, y1] = V[k - 1], [x2, y2] = V[k], dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((+c[1] - x1) * dx + (+c[2] - y1) * dy) / L2));
      best = Math.min(best, Math.hypot(+c[1] - (x1 + t * dx), +c[2] - (y1 + t * dy)));
    }
    if (best > 0.75) out.push(`Figure 4: cruise point ${best.toFixed(2)} px off the polar`);
  }
  if (!svg.includes(`Cruise (CL=`)) out.push("Figure 4 does not label the cruise point");
  if (/&#x209F;|₟/.test(html)) out.push("an unassigned code point (U+209F) is used as a subscript D");
  return out;
}

/* ── Run ────────────────────────────────────────────────────────────── */
console.log("AIRCRAFT POLAR GATE — the Wing & Aero polar and the report's Figure 4 against the engine");
console.log("=".repeat(84));

const sig3 = (x) => (Math.abs(x) >= 100 ? Math.round(x) : +x.toPrecision(3));
const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
const U = { mass: nd_((kg) => sig3(kg)), massU: "kg", len: nd_((m) => +m.toFixed(2)), lenU: "m",
  area: nd_((m2) => +m2.toFixed(1)), areaU: "m²", wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²",
  speed: nd_((v) => +v.toFixed(1)), speedU: "m/s", power: nd_((kw) => sig3(kw)), powerU: "kW" };
const noop = () => {};
const ctx = (params, SR) => ({ SR, params, U, TTP: {}, tab: 2, customAFData: null, customAFError: null,
  customAirfoilInput: "", setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop });

async function runAll(M, { quiet } = {}) {
  const SR0 = M.runSizing(engineInputs(DEFAULT_PARAMS));
  const cases = [
    ["default", { ...DEFAULT_PARAMS }],
    ["payload 600 kg", { ...DEFAULT_PARAMS, payload: 600 }],
    ["aspect ratio 12", { ...DEFAULT_PARAMS, AR: 12 }],
    ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, M.runSizing, SR0)]),
  ].map(([name, p]) => ({ name, p, SR: M.runSizing(engineInputs(p)) }));
  const res = { data: [], render: [], report: [], moves: [] };
  for (const c of cases) {
    const d = dataFindings(c.SR);
    res.data.push([c.name, d]);
    if (!(c.SR.CLcruise > 0)) continue;
    let html;
    try { html = renderToStaticMarkup(React.createElement(M.WingAeroTab, ctx(c.p, c.SR))); }
    catch (e) { res.render.push([c.name, [`render threw: ${e.message}`]]); continue; }
    res.render.push([c.name, renderedFindings(c.SR, html)]);
    let rep;
    try { rep = M.generateReport(c.p, c.SR); } catch (e) { res.report.push([c.name, [`report threw: ${e.message}`]]); continue; }
    res.report.push([c.name, reportFindings(c.SR, c.p, typeof rep === "string" ? rep : rep?.html || "")]);
  }
  const by = Object.fromEntries(cases.map((c) => [c.name, c.SR]));
  const cd = (n) => by[n].polarData.find((d) => d.cruise)?.CD, sl = (n) => {
    const P = by[n].polarData; return (P[P.length - 1].CL - P[0].CL) / (P[P.length - 1].alpha - P[0].alpha);
  };
  if (cd("default") === cd("payload 600 kg")) res.moves.push("the polar did not move with payload");
  if (Math.abs(sl("default") - sl("aspect ratio 12")) < 1e-4) res.moves.push("the lift curve did not move with aspect ratio");
  if (!quiet) return { res, by };
  return { res, by };
}

const M = await bundle(ENTRY);
const { res, by } = await runAll(M);

console.log("\nDATA — every point on the engine's drag law, the cruise point at the engine's L/D");
for (const [n, f] of res.data) check(!f.length, `${n}`, f.join("; ") || (by[n].polarData.length
  ? `cruise L/D ${by[n].polarData.find((d) => d.cruise).LD} = LDact ${by[n].LDact}; CLaW ${by[n].CLaW}; ${by[n].selAF?.name}`
  : "no wing, no polar"));
check(!res.moves.length, "the polar follows the design", res.moves.join("; ") ||
  `payload 455 -> 600 kg: cruise CD ${by["default"].CDtot.toFixed(5)} -> ${by["payload 600 kg"].CDtot.toFixed(5)}; AR 9 -> 12: CLaW ${by["default"].CLaW} -> ${by["aspect ratio 12"].CLaW} /rad`);

console.log("\nZERO-LIFT ANGLE — thin-aerofoil theory against published values");
const z2412 = deg(zeroLiftAngleRad("NACA 2412"));
check(Math.abs(z2412 - -2.077) < 0.002, "NACA 2412: -2.077 deg (Anderson, the 2412 thin-aerofoil example)", `computed ${z2412.toFixed(4)} deg`);
const z65 = zeroLiftAngleRad("NACA 65-415");
check(Math.abs(z65 - -0.4 / (2 * Math.PI)) < 2e-5, "NACA 65-415, a = 1.0 mean line: exactly -c_li / 2 pi", `computed ${deg(z65).toFixed(4)} deg, closed form ${deg(-0.4 / (2 * Math.PI)).toFixed(4)} deg`);
check(zeroLiftAngleRad("NACA 0012") === 0 || Math.abs(zeroLiftAngleRad("NACA 0012")) < 1e-12, "NACA 0012: zero (symmetric)", "");
check(zeroLiftAngleRad("NACA 64A-212") === null && meanLineOf("NACA 64A-212")?.camber === false, "NACA 64A-212: unknown, not guessed (the A-series mean line is not here)", "");

console.log("\nRENDERED — the tab's three charts, read back from the drawn SVG");
for (const [n, f] of res.render) check(!f.length, `${n}`, f.join("; ") || "every axis linear in its quantity (≤ 0.6 px); cruise marker on the curve (≤ 0.75 px); caption carries the engine's numbers");

console.log("\nREPORT — Figure 4, read back");
for (const [n, f] of res.report) check(!f.length, `${n}`, f.join("; ") || "polar drawn to CLmax; cruise point on the polyline (≤ 0.75 px), labelled from the engine");

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "polar on the section's CDmin (the old basis)", layer: "data",
    m: [{ file: "src/engine.js", from: "aircraftPolar({CD0:CD0tot,", to: "aircraftPolar({CD0:selAF.CDmin," }] },
  { name: "section lift slope 2 pi (1 + 0.77 t/c) (the old slope)", layer: "data",
    m: [{ file: "src/engine.js", from: "CLalpha:CLaW,", to: "CLalpha:2*Math.PI*(1+0.77*selAF.tc)," }] },
  { name: "zero-lift angle dropped", layer: "data",
    m: [{ file: "src/engine/polar.js", from: "((aL0 + CL / a) * 180)", to: "((CL / a) * 180)" }] },
  { name: "drag polar on a category axis (the old chart)", layer: "render",
    m: [{ file: "src/tabs/WingAeroTab.jsx", from: '<XAxis type="number" dataKey="CD"', to: '<XAxis dataKey="CD"' }] },
  { name: "L/D against alpha slots (the old chart)", layer: "render",
    m: [{ file: "src/tabs/WingAeroTab.jsx", from: '<XAxis type="number" dataKey="CL"', to: '<XAxis dataKey="alpha"' }] },
  { name: "report cruise point at the legacy clDesign input", layer: "report",
    m: [{ file: "src/export/report.js", from: "dp_y_f=py_f(SR.CLcruise||0)", to: "dp_y_f=py_f(p.clDesign+0.1)" }] },
];
for (const mu of MUTANTS) {
  let caught = false, why = "";
  try {
    const MM = await bundle(ENTRY, mu.m);
    const { res: r } = await runAll(MM, { quiet: true });
    /* Caught IN ITS OWN LAYER: a chart mutant caught by a data check would
       prove nothing about the chart checks. The unmutated run is clean in
       every layer, so any finding here is the mutant's. */
    const all = r[mu.layer].filter(([, f]) => f.length);
    const moved = mu.layer === "data" ? r.moves : [];
    caught = all.length > 0 || moved.length > 0;
    why = all.length ? `${all[0][0]}: ${all[0][1][0]}` : moved[0] || "nothing failed in this layer";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("AIRCRAFT POLAR GATE FAILED"); process.exit(1); }
console.log("AIRCRAFT POLAR GATE PASSED");
