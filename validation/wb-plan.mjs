/* =====================================================================
   W&B PLAN GATE — the CG envelope is drawn on the sized aircraft
   (audit N-32, N-33; CHG-016)
   =====================================================================
   The weight-and-balance panel drew its plan view from tables of its own:
   a fuselage 98.6 % too wide at 0.70 L, one boom a side at
   fusDiam/2 + R + 0.2 m carrying rotors the sized aircraft does not have,
   batteries in the wings the engine does not carry, and the battery pack
   0.43 L while the loading table balanced it at 0.38 L, both literals.

   THE DRAWING. The panel is rendered for every configuration and
   measured: the fuselage outline's half-width at every drawn station is
   the lofted body's; every rotor drawn is one of aircraftGeometry()'s, at
   its position and radius, and every one of those is drawn; the battery
   is drawn where its mass is balanced. Repeated with the battery station
   input moved, which the drawing AND the loading table must follow.

   MUTANTS. The old outline, the old rotor station, the 0.43 L pack, the
   literal battery station in the table, and null CG stations drawn as lines
   are put back one at a time; each must fail. The wingless layouts used to
   crash this panel outright (N-35); rendering them at all is a check.

   THE WING, ONLY WHEN THERE IS ONE (N-222, CHG-117). On the multicopter and
   the side-by-side the plan drew two zero-area wing polygons, a MAC
   quarter-chord and its label at y = NaN (Ymac / bHalf with bHalf = 0),
   "RIGHT WING", "LEFT WING" and a "b = 0 m" span, under a header that says
   "no wing". The wing, the MAC line, the three labels and the span (line
   and text) are counted on every layout against whether it has a wing, and
   no attribute of the plan may be NaN. And the header (N-223): its four
   separators were the bytes of a middle dot saved twice, so each showed a
   capital A with a circumflex before it; it is read as text, both ways.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { bodySectionAt } from "../src/panels/geometry-preview.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

/* THE APP'S CONFIGURATION SWITCH, as validation/evtol-build-lab.mjs replays it. */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
function appSwitch(key) {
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
const CASES = [
  ["default", { ...DEFAULT_PARAMS }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k)]),
  ["default, battery at 0.45 L", { ...DEFAULT_PARAMS, batStationFrac: 0.45 }],
].map(([name, p]) => ({ name, p, r: runSizing(engineInputs(p)) }));

console.log("W&B PLAN GATE — the CG envelope is drawn on the sized aircraft\n");

const { build } = await import("esbuild");
const dir = mkdtempSync(join(ROOT, "node_modules", ".wb-plan-"));
const COMP = join(ROOT, "src/Components.jsx").replace(/\\/g, "/");
const THEME = join(ROOT, "src/lib/theme.js").replace(/\\/g, "/");
writeFileSync(join(dir, "entry.jsx"), `import { renderToStaticMarkup } from "react-dom/server";
import { WBEnvelopePanel } from "${COMP}";
import { SC } from "${THEME}";
export const render = (params, SR) => renderToStaticMarkup(<WBEnvelopePanel params={params} SR={SR} SC={SC} />);`);
let nBuild = 0;
async function renderer(mutate) {
  const out = join(dir, `wb${nBuild++}.mjs`);
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: out, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "error", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    nodePaths: [join(ROOT, "node_modules")],
    plugins: mutate ? [{ name: "mutant", setup(b) {
      b.onLoad({ filter: /Components\.jsx$/ }, () => {
        const src = readFileSync(COMP, "utf8").replace(/\r\n/g, "\n");
        const m = mutate(src);
        if (m === src) throw new Error("mutant did not apply");
        return { contents: m, loader: "jsx", resolveDir: dirname(COMP) };
      });
    } }] : [],
  });
  return (await import(pathToFileURL(out).href)).render;
}

/* One rendered panel, measured against the engine. */
function measure(render, c) {
  const html = render(c.p, c.r);
  const i = html.indexOf('data-wb="plan"');
  const svg = html.slice(html.lastIndexOf("<svg", i), html.indexOf("</svg>", i));
  const A = (n) => Number((svg.match(new RegExp(`${n}="([^"]+)"`)) || [])[1]);
  const k = A("data-scale"), CX = A("data-cx"), fNY = A("data-fny");
  const geo = aircraftGeometry(c.p, c.r);
  const body = geo.bodies.find((b) => b.kind === "fuselage");
  const fL = body.x1 - body.x0;
  // fuselage: top half of the outline, nose to tail
  const pts = (svg.match(/<polygon points="([^"]+)" data-part="fuselage"/) || [])[1]?.trim().split(/\s+/).map((q) => q.split(",").map(Number)) || [];
  const top = pts.slice(0, (pts.length) / 2);
  let fusErr = Infinity;
  if (top.length > 10) {
    fusErr = 0;
    for (const [px, py] of top) {
      const x = (py - fNY) / k, hw = (CX - px) / k;
      fusErr = Math.max(fusErr, Math.abs(hw - bodySectionAt(body, Math.min(1, Math.max(0, x / fL))).w / 2));
    }
  }
  // rotors
  const drawn = [...svg.matchAll(/<g data-rotor="([^"]+)"><circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)]
    .map((m) => ({ tag: m[1].split(",").map(Number), cx: +m[2], cy: +m[3], r: +m[4] }));
  const eng = geo.bodies.filter((b) => b.kind === "rotor");
  let rotErr = drawn.length === eng.length ? 0 : Infinity;
  const used = new Set();
  for (const e of eng) {
    let best = Infinity, bi = -1;
    drawn.forEach((d, j) => {
      if (used.has(j)) return;
      const err = Math.max(Math.abs((d.cx - CX) / k - e.y), Math.abs((d.cy - fNY) / k - e.x), Math.abs(d.r / k - e.radius));
      if (err < best) { best = err; bi = j; }
    });
    used.add(bi);
    rotErr = Math.max(rotErr, best);
  }
  // battery
  const bm = svg.match(/<rect data-part="battery" x="[^"]+" y="([^"]+)" width="[^"]+" height="([^"]+)"/);
  const xBatDrawn = bm ? ((+bm[1] + +bm[2] / 2) - fNY) / k : NaN;
  const xBat = fL * (c.p.batStationFrac ?? 0.38);
  // the loading table's first row
  const row = html.match(/>OEW \+ Battery<\/td><td[^>]*>[^<]*<\/td><td[^>]*>([^<]+)<\/td>/);
  const We = c.r.Wempty, Wb = c.r.Wbat + (Number(c.r.fuelMassKg) || 0);
  const cgOEW = (We * c.r.xCGempty + Wb * xBat) / (We + Wb);
  // CG reference lines: one per station that exists (a wingless layout has no limits)
  const nLines = (svg.match(/<line x1="0"/g) || []).length;
  const hasMargin = Number.isFinite(c.r.MAC) && c.r.MAC > 0 && Number.isFinite(c.r.SM_vt);
  const nWant = hasMargin ? 5 : [c.r.xACwing, c.r.xCGtotal].filter(Number.isFinite).length;
  // the wing (N-222): its two polygons, the MAC quarter-chord, the three labels, the span's line and text
  const count = (re) => (svg.match(re) || []).length;
  const hasWing = Number(c.r.bWing) > 0;
  const wing = { polygons: count(/data-part="wing"/g), mac: count(/data-part="mac"/g),
    labels: count(/>(?:RIGHT WING|LEFT WING|MAC c\/4)</g), span: count(/data-part="span"/g) + count(/>b = /g) };
  const nanAttrs = count(/="[^"]*NaN[^"]*"/g);
  // the header over the plan (N-223), as text
  const head = ((html.match(/>fL=[\s\S]*?uniform scale/) || [""])[0]).replace(/<!-- -->/g, "").replace(/<[^>]*>/g, "").replace(/^>/, "");
  const headOk = hasWing ? /^fL=[\d.]+m \u00b7 b=[\d.]+m \u00b7 Cr=[\d.]+m \u00b7 uniform scale$/.test(head)
                         : /^fL=[\d.]+m \u00b7 no wing \u00b7 uniform scale$/.test(head);
  return { k, fusErr, rotErr, nDrawn: drawn.length, nEng: eng.length, xBatDrawn, xBat, rowCG: row ? Number(row[1]) : NaN, cgOEW, fL, nLines, nWant, hasMargin,
    hasWing, wing, nanAttrs, head, headOk };
}

function drawingChecks(render, quiet) {
  const bad = [];
  for (const c of CASES) {
    const m = measure(render, c);
    const tol = 0.6 / m.k + 1e-4;          // the drawing rounds to 0.1 px
    const okF = m.fusErr <= tol, okR = m.rotErr <= tol, okB = Math.abs(m.xBatDrawn - m.xBat) <= tol;
    const okT = Math.abs(m.rowCG - +m.cgOEW.toFixed(3)) < 1e-9;
    if (!okF) bad.push(`fuselage ${c.name}: worst half-width error ${m.fusErr.toFixed(4)} m`);
    if (!okR) bad.push(`rotors ${c.name}: ${m.nDrawn} drawn vs ${m.nEng}, worst ${m.rotErr.toFixed(4)} m`);
    if (!okB) bad.push(`battery ${c.name}: drawn ${m.xBatDrawn.toFixed(4)} vs ${m.xBat.toFixed(4)} m`);
    if (!okT) bad.push(`table ${c.name}: OEW row ${m.rowCG} vs ${m.cgOEW.toFixed(3)} m`);
    const okL = m.nLines === m.nWant;
    if (!okL) bad.push(`markers ${c.name}: ${m.nLines} CG lines drawn, ${m.nWant} stations exist`);
    const wantW = m.hasWing ? { polygons: 2, mac: 1, labels: 3, span: 2 } : { polygons: 0, mac: 0, labels: 0, span: 0 };
    const okW = Object.keys(wantW).every((q) => m.wing[q] === wantW[q]) && m.nanAttrs === 0;
    if (!okW) bad.push(`wing ${c.name}: ${JSON.stringify(m.wing)} drawn, ${m.nanAttrs} NaN attributes (${m.hasWing ? "winged" : "no wing"})`);
    if (!m.headOk) bad.push(`header ${c.name}: "${m.head}"`);
    if (quiet) continue;
    check(okW, `${c.name}: the wing, its MAC quarter-chord, its labels and its span are drawn exactly when the layout has one, and no attribute is NaN (N-222)`,
      `${m.hasWing ? "winged" : "no wing"}: ${m.wing.polygons} wing polygons, ${m.wing.mac} MAC line, ${m.wing.labels} labels, ${m.wing.span} span parts; ${m.nanAttrs} NaN attributes`);
    check(m.headOk, `${c.name}: the header over the plan reads as text, dots for separators (N-223)`, `"${m.head}"`);
    check(okL, `${c.name}: a CG reference line is drawn for each station that exists, and none at the nose for one that does not`,
      `${m.nLines} lines, ${m.nWant} stations (${m.hasMargin ? "winged: limits, AC, CG, NP" : "wingless: no limits, AC or NP"})`);
    check(okF, `${c.name}: the drawn fuselage's half-width at every drawn station is the lofted body's`,
      `worst ${(m.fusErr * 1000).toFixed(2)} mm (bound ${(tol * 1000).toFixed(2)} mm, 0.1 px rounding at ${m.k.toFixed(1)} px/m)`);
    check(okR, `${c.name}: every rotor drawn is one of the engine's, at its station and radius, and every one is drawn`,
      `${m.nDrawn} drawn, ${m.nEng} in aircraftGeometry(); worst ${(m.rotErr * 1000).toFixed(2)} mm`);
    check(okB && okT, `${c.name}: the battery is drawn, and the loading table balances it, at the engine's battery station`,
      `drawn ${m.xBatDrawn.toFixed(4)} m, station ${m.xBat.toFixed(4)} m (${(m.xBat / m.fL).toFixed(2)} L); OEW + battery row ${m.rowCG} m`);
  }
  return bad;
}

console.log("-- the rendered panel, every configuration and a moved battery --");
const render = await renderer(null);
drawingChecks(render, false);
{
  const a = CASES.find((c) => c.name === "default"), b = CASES.find((c) => c.name === "default, battery at 0.45 L");
  check(Math.abs(measure(render, b).xBatDrawn - measure(render, a).xBatDrawn) > 0.3 && b.r.xCGtotal !== a.r.xCGtotal,
    "moving the battery station input moves the engine's CG and the drawn pack together (non-vacuous)",
    `pack ${measure(render, a).xBatDrawn.toFixed(3)} -> ${measure(render, b).xBatDrawn.toFixed(3)} m; xCGtotal ${a.r.xCGtotal} -> ${b.r.xCGtotal} m`);
}

console.log("\n-- mutants: each defect put back must fail --");
const MUTANTS = [
  ["the nine-station fusDiam outline",
    (s) => s.replace("const fuseHW = t => fusBody ? bodySectionAt(fusBody, t).w / 2 : 0;",
      "const fusSt=[{p:0,w:0.005},{p:0.06,w:0.22},{p:0.15,w:0.68},{p:0.35,w:1},{p:0.55,w:0.96},{p:0.70,w:0.82},{p:0.82,w:0.52},{p:0.92,w:0.20},{p:1,w:0.04}];"
      + " const fuseHW = t => { for (let i = 0; i < fusSt.length-1; i++) { const a=fusSt[i], b=fusSt[i+1]; if (t>=a.p && t<=b.p) { const f=(t-a.p)/(b.p-a.p); return (fD/2)*(a.w+f*(b.w-a.w)); } } return fD*0.02; };"),
    /^fuselage/],
  ["rotors at the old boom station fusDiam/2 + R + 0.2 m",
    (s) => s.replace('const rotorsG = (geo?.bodies || []).filter(b => b.kind === "rotor");',
      'const rotorsG = (geo?.bodies || []).filter(b => b.kind === "rotor").map(r => ({ ...r, y: Math.sign(r.y) * (fD / 2 + r.radius + 0.2) }));'),
    /^rotors/],
  ["the pack drawn at 0.43 L",
    (s) => s.replace("y={(sx(xBat)-mbW/2).toFixed(1)}", "y={(sx(fL*0.43)-mbW/2).toFixed(1)}"), /^battery/],
  ["null CG stations drawn as lines (at the nose)",
    (s) => s.replace("          {sortedM.map(m=>(\n", "          {MARKERS.map(m=>(\n"), /^markers (multicopter|sideBySide)/],
  ["the loading table's literal 0.38 L battery station",
    (s) => s.replace("const cgOEW=(We*SR.xCGempty+Wb*xBat)/(We+Wb);", "const cgOEW=(We*SR.xCGempty+Wb*fL*0.38)/(We+Wb);"), /^table default, battery at 0\.45/],
  /* N-222 and N-223 (CHG-117) */
  ["the wing and its MAC quarter-chord drawn on a layout with none",
    (s) => s.replace("{bHalf > 0 && <>\n          <polygon", "{<>\n          <polygon"), /^wing (multicopter|sideBySide)/],
  ["the RIGHT WING and LEFT WING labels on a layout with none",
    (s) => s.replace("{bHalf > 0 && <>\n          <text x={(sy(-bHalf)-10)", "{<>\n          <text x={(sy(-bHalf)-10)"), /^wing (multicopter|sideBySide)/],
  ["the span dimension on a layout with none",
    (s) => s.replace("{bHalf > 0 && <>\n          <line x1={sy(-bHalf)", "{<>\n          <line x1={sy(-bHalf)"), /^wing (multicopter|sideBySide)/],
  ["the wing left off the layouts that have one",
    (s) => s.replace("{bHalf > 0 && <>\n          <polygon", "{bHalf < 0 && <>\n          <polygon"), /^wing (default|liftcruise)/],
  ["the header's separators saved twice",
    (s) => s.replace(" \u00b7 uniform scale", " \u00c2\u00b7 uniform scale"), /^header/],
];
for (const [label, mutate, want] of MUTANTS) {
  const bad = drawingChecks(await renderer(mutate), true);
  check(bad.some((b) => want.test(b)), `mutant fails: ${label}`, bad.find((b) => want.test(b)) || "NOT CAUGHT");
}

/* N-164 (CHG-051). On the fraction weight model the CG is a documented split of empty mass over stations. A wingless
   layout has no wing and no tail to put 18 % and 4 % of it at; doing so multiplied a NaN wing station (no MAC) into the
   CG, and the result showed it as an absent quantity. Expected here from the split itself, over the stations the result
   reports, with the rotors at the middle of the array. */
{
  const SPLIT = { fuselage: 0.28, propulsion: 0.22, gear: 0.04, electrical: 0.15, avionics: 0.04, furnishings: 0.05 };
  const expectCG = (R, withWingTail) => {
    const st = R.cgStations, xRot = (R.xRotFwd + R.xRotAft) / 2;
    const terms = Object.entries(SPLIT).map(([k, f]) => [f, k === "propulsion" ? xRot : st[k]]);
    if (withWingTail) terms.push([0.18, st.wing], [0.04, st.vtail]);
    return terms.reduce((a, [f, x]) => a + f * x, 0) / terms.reduce((a, [f]) => a + f, 0);
  };
  for (const ct of ["multicopter", "sideBySide"]) {
    const R = runSizing({ ...DEFAULT_PARAMS, configType: ct, weightModel: "fraction" });
    const trim = (R.checks || []).filter((c) => /Hover trim|Hover thrust split/.test(c.label));
    check(Number.isFinite(R.xCGempty) && Math.abs(R.xCGempty - expectCG(R, false)) < 2e-3 && Number.isFinite(R.xCGtotal)
          && trim.length === 2 && trim.every((c) => !/NaN/.test(c.val)),
          `fraction model, ${ct}: a CG, with no wing or tail mass in it`,
          `xCGempty ${R.xCGempty} against ${expectCG(R, false).toFixed(4)} from the split; xCGtotal ${R.xCGtotal}; `
          + trim.map((c) => c.val.slice(0, 44)).join(" | "));
  }
  const H = runSizing({ ...DEFAULT_PARAMS, configType: "hybrid", weightModel: "fraction" });
  check(Math.abs(H.xCGempty - expectCG(H, true)) < 2e-3, "fraction model, winged (hybrid): the wing and the tail keep their 18 % and 4 %",
        `xCGempty ${H.xCGempty} against ${expectCG(H, true).toFixed(4)}`);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("W&B PLAN GATE FAILED"); process.exit(1); }
console.log("W&B PLAN GATE PASSED");
