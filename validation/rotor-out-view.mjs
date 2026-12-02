/* =====================================================================
   ONE ROTOR STOPPED: THE PAGES SHOW THE ENGINE'S ANSWER
   =====================================================================
   The V-n tab and the report's section 11 each worked the case out again
   with params.twRatio || 1.2 and passed "SURVIVABLE" or "NOT SURVIVABLE
   −35 %" under the name of "CS-VTOL AMC 27.65", which is not a paragraph
   of any document. They did so on the side-by-side too, whose rotors are
   joined by a shaft and for which the engine says the test does not apply.
   Their motor check compared the hover share with PpeakKW, which is the
   transient REQUIREMENT and at least 1.25 times that share, so it could not
   fail; the tab's yaw check used the fin at cruise speed in hover; its
   "VA = VS √n+" failed whenever the engine holds VA at VC; and its speeds
   were in m/s on the imperial page (CHG-035).

   Held here, against the engine and never through lib/rotor-out-view.js:
     1. the motor comparison cannot fail, on a sweep of rotor counts and
        control schemes: why it left the pages
     2. the V-n tab in both unit systems: the count, the forces, the powers,
        the engine's two checks with their kind, the layout the test does not
        apply to, how VA is defined, every speed in the display unit
     3. the report's section 11 in both unit systems, and its lists
     4. the Performance tab's tile
     5. no page or record names AMC 27.65 or passes a verdict
   Source mutants.

   Run:  node validation/rotor-out-view.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { runSizing } from "../src/engine.js";
import { CONFIG_DEFAULTS, solveRotorDiameter, oeiThrustMarginFor } from "../src/engine/configuration.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".rotor-out-view-"));
/* Recharts as a recorder: each part renders as an element that carries its props. */
const RC = join(TMP, "recharts.jsx");
{
  const names = new Set();
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) ? [p] : []; });
  for (const f of walk(join(ROOT, "src")))
    for (const m of readFileSync(f, "utf8").matchAll(/import\s*\{([^}]*)\}\s*from\s*"recharts"/g))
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
    `export { VnDiagramTab } from ${src("src/tabs/VnDiagramTab.jsx")};`,
    `export { PerformanceTab } from ${src("src/tabs/PerformanceTab.jsx")};`,
    `export { generateReport } from ${src("src/export/report.js")};`,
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
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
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
/* A layout as the app's layout switch sets it (App.jsx, the configType buttons):
   the layout's rotor count, cruise speed, tip speed, L/D, hover efficiency,
   wing loading and empty-weight fraction, T/W = max(1.30, oeiThrustMarginFor),
   and the rotor diameter solved with the mass. Transcribed, as chart-markers
   does; built from the source on disk, never from a mutated bundle. */
const asApp = (key) => {
  const d = CONFIG_DEFAULTS[key], q = DEFAULT_PARAMS;
  const p = { ...q, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? q.vCruise, tipSpeed: d.tipSpeed_ms ?? q.tipSpeed,
    LD: d.LD_target ?? q.LD, etaHov: d.etaHov ?? q.etaHov, ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}),
    ...(d.ewf ? { ewf: d.ewf } : {}), twRatio: Math.max(1.30, oeiThrustMarginFor(key, d.nRotors) ?? 1.30) };
  p.propDiam = solveRotorDiameter(key, p, runSizing, { seedMTOW: runSizing(INPUTS({})).MTOW })?.propDiam ?? p.propDiam;
  return p;
};
const CASES = [
  ["default", {}], ["lift and cruise", { configType: "liftcruise" }], ["tiltrotor", { configType: "tiltrotor" }],
  ["multicopter", { configType: "multicopter" }], ["side by side as the app sets it, two rotors", asApp("sideBySide")],
  ["six rotors", { nPropHover: 6 }], ["80 m/s cruise", { vCruise: 80 }],
  ["six rotors at T/W 1.15, short of thrust", { nPropHover: 6, twRatio: 1.15 }],
  ["multicopter as the app sets it, four rotors at 1.333", asApp("multicopter")],
];
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const G = 9.80665, LBF = 0.2248089, KT = 1.94384, HP = 1.34102;
const CHECKS = ["Motor peak capability ≥ OEI transient requirement", "Controllable after a single rotor failure"];
/* the engine's one-rotor test, transcribed from engine.js */
const truth = (SR) => {
  const W = SR.MTOW * G, N = SR.nPropHover;
  return { N, W, each: SR.T_each_oei_N, left: SR.T_avail_oei_N, margin: ((N - 1) * SR.T_each_oei_N - W) / W * 100, applies: SR.oeiRotorLossApplies };
};
const force = (N, imp) => (imp ? `${Math.round(N * LBF).toLocaleString("en-US")} lbf` : `${(N / 1000).toFixed(2)} kN`);
const VERDICT = /AMC 27\.65|CS-VTOL|CS-23|SURVIVABLE|Survivable|survivable|NOT SURVIVABLE|CRITICAL|One-Engine-Inoperative|OEI Verdict|Motor Survivable|Yaw controllable|Peak motor rating|✓ PASS|✗ FAIL|⚠ Check/;

/* What any page must say of one stopped rotor, as name -> value. */
function wantRows(SR, imp, power) {
  const t = truth(SR);
  if (t.applies === false) return null;
  const pct = `${SR.OEI_margin_pct > 0 ? "+" : SR.OEI_margin_pct < 0 ? "−" : ""}${Math.abs(SR.OEI_margin_pct).toFixed(2)} %`;
  const rows = [["Rotors", String(t.N)], ["Weight", force(t.W, imp)], ["Installed thrust per rotor", force(t.each, imp)],
    [`Installed thrust of ${t.N - 1} rotors`, force(t.left, imp)], ["Thrust margin over the weight", pct],
    ["Hover power per motor, all turning", power(SR.P_mot_nom_kW)], [`Hover power per motor, ${t.N - 1} turning, equal shares`, power(SR.P_mot_oei_kW)]];
  if (SR.PmotInstalledKW > 0) rows.push(["Continuous rating per motor, as sized", power(SR.PmotInstalledKW)]);
  return { rows, pct, head: `Thrust of ${t.N - 1} of ${t.N} rotors ${SR.OEI_margin_pct > 0 ? "holds" : "does not hold"} the weight, ${pct}` };
}
const word = (c) => (c.kind === "indeterminate" ? "cannot be judged" : c.kind === "advisory" ? (c.ok ? "met (advisory)" : "not met (advisory)") : c.ok ? "met" : "not met");

/* ── 1: the motor comparison could not fail ─────────────────────────── */
function sweepFindings(V) {
  const out = []; let least = Infinity, runs = 0;
  for (const configType of ["hybrid", "multicopter", "liftcruise", "tiltrotor"]) for (const nPropHover of [2, 4, 6, 8, 12, 20]) for (const rotorControl of ["rpm", "collective"]) {
    const SR = V.runSizing(INPUTS({ configType, nPropHover, rotorControl })); runs++;
    least = Math.min(least, SR.PpeakKW / SR.P_mot_oei_kW);
    if (SR.oeiMotorOK !== true) out.push(`${configType}, ${nPropHover} rotors, ${rotorControl}: oeiMotorOK ${SR.oeiMotorOK}`);
    const t = truth(SR);
    if (Math.abs(t.margin - SR.OEI_margin_pct) > 0.011) out.push(`${configType}, ${nPropHover}: margin ${SR.OEI_margin_pct}, from the thrusts ${t.margin.toFixed(3)}`);
    if (SR.oeiSurvivable !== null && SR.oeiSurvivable !== SR.OEI_margin_pct > 0) out.push(`${configType}, ${nPropHover}: the verdict is not the margin's sign`);
  }
  return { out, least, runs };
}

/* ── 2: the V-n tab ───────────────────────────────────────────────────── */
function tabFindings(V, q, imp) {
  const out = [], params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q)), U = V.makeUnits(imp);
  globalThis.__RC = [];
  const html = renderToStaticMarkup(React.createElement(V.VnDiagramTab, { SR, U, params, TTP: {}, tab: 18 }));
  const t = text(html), rc = globalThis.__RC;
  const pairs = [...html.matchAll(/<span[^>]*>([^<]*)<\/span><span[^>]*>([^<]*)<\/span>/g)].map((m) => [m[1], m[2]]);
  const w = wantRows(SR, imp, (kW) => `${U.power(kW)} ${U.powerU}`);
  if (w) {
    for (const [k, v] of w.rows) if (!pairs.some(([a, b]) => a === k && b === v)) out.push(`no row "${k}" with "${v}" (has "${pairs.find(([a]) => a === k)?.[1]}")`);
    if (!t.includes(w.head)) out.push(`the headline is not "${w.head}"`);
    if (!t.includes("lower bound") || !t.includes("not a paragraph of a regulation")) out.push("the tab does not say what the test is and is not");
  } else {
    if (!t.includes("Not evaluated for this layout") || !t.includes(SR.oeiBasis)) out.push("the layout the test does not apply to is not said to be one, with the engine's reason");
    if (/Installed thrust|Thrust margin/.test(t)) out.push("thrusts shown for a layout the test does not apply to");
  }
  for (const label of CHECKS) {
    const c = SR.checks.find((k) => k.label === label);
    if (c && !t.includes(`${label}: ${word(c)}.`)) out.push(`the check "${label}" is not shown as "${word(c)}"`);
    if (c && !t.includes(String(c.val).slice(0, 60))) out.push(`the check "${label}" is shown without the engine's words`);
  }
  const bad = t.match(VERDICT); if (bad) out.push(`the tab has "${bad[0]}"`);
  /* VA as the engine defines it */
  if (SR.VA > 0) {
    const capped = SR.Vstall * Math.sqrt(SR.vnBasis.capPos) > SR.VA + 0.05;
    const want = capped ? "VC, because VS √n+ is above it" : "VS √n+";
    if (!pairs.some(([a, b]) => a === "VA" && b === want)) out.push(`VA is not said to be ${want}`);
  }
  /* speeds in the display unit */
  const sp = (v) => (imp ? `${+(v * KT).toFixed(1)} kts` : `${v.toFixed(1)} m/s (${(v * KT).toFixed(0)} kt)`);
  for (const [k, v] of [["Cruise Speed VC", params.vCruise], ["Dive Speed VD", SR.VD], ...(SR.Vstall > 0 ? [["Stall Speed VS", SR.Vstall]] : [])])
    if (!pairs.some(([a, b]) => a === k && b === sp(v))) out.push(`${k} is "${pairs.find(([a]) => a === k)?.[1]}", not "${sp(v)}"`);
  for (const gl of SR.vnBasis.gustLines || []) if (!t.includes(`${gl.nPos.toFixed(3)} g at ${imp ? +(gl.V * KT).toFixed(1) : +gl.V.toFixed(1)} ${imp ? "kts" : "m/s"}`)) out.push(`gust ${gl.label} not at its speed in the display unit`);
  if (imp && /m\/s/.test(t)) out.push(`m/s on the imperial tab: "${t.match(/.{30}m\/s.{10}/)?.[0]}"`);
  const x = rc.find((r) => r.n === "XAxis")?.p ?? {};
  if (x.label?.value !== `True airspeed at cruise height (${imp ? "kts" : "m/s"})`) out.push(`the speed axis is titled "${x.label?.value}"`);
  const k = imp ? KT : 1, d = (x.ticks || []).map((v) => v * k), step = d[1] - d[0];
  if (d.length < 3 || d.some((v) => Math.abs(v / step - Math.round(v / step)) > 1e-6) || ![1, 2, 5, 10, 20, 25, 50].some((s) => Math.abs(step / s - Math.round(step / s)) < 1e-9 && Math.log10(step / s) % 1 === 0))
    out.push(`the speed ticks are not round in ${imp ? "kts" : "m/s"}: ${d.slice(0, 4).map((v) => v.toFixed(2)).join(", ")}`);
  return out;
}

/* ── 3: the report ────────────────────────────────────────────────────── */
function reportFindings(V, q, imp) {
  const out = [], params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q));
  const html = V.generateReport(params, SR, {}, imp), a = html.indexOf('id="vn-oei"'), b = html.indexOf("</section>", a);
  if (a < 0) return ["no section 11"];
  const sec = html.slice(a, b), t = text(sec);
  const cells = [...sec.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
  const w = wantRows(SR, imp, (kW) => `${imp ? (kW * HP).toFixed(1) : kW.toFixed(1)} ${imp ? "hp" : "kW"}`);
  if (!sec.includes("One Rotor Stopped in Hover</h3>")) out.push("no heading for one rotor stopped");
  if (w) {
    for (const [k, v] of w.rows) if (!cells.some(([x, y]) => x === k && y === v)) out.push(`no row "${k}" with "${v}" (has "${cells.find(([x]) => x === k)?.[1]}")`);
    if (!t.includes(w.head)) out.push(`the headline is not "${w.head}"`);
    if (!t.includes("lower bound")) out.push("the section does not say the power is a lower bound");
  } else {
    if (!t.includes("Not evaluated for this layout") || !t.includes(SR.oeiBasis)) out.push("the layout the test does not apply to is not said to be one");
    if (!cells.some(([x, y]) => x === "Evaluated" && y === "no, as stated above")) out.push("the table of one rotor stopped is missing");
  }
  for (const label of CHECKS) {
    const c = SR.checks.find((k) => k.label === label);
    if (c && !t.includes(`${label}: ${word(c)}.`)) out.push(`the check "${label}" is not stated as "${word(c)}"`);
  }
  const all = text(html), bad = all.match(VERDICT); if (bad) out.push(`the report has "${bad[0]}": "${all.match(new RegExp(`.{40}${bad[0]}.{20}`))?.[0]}"`);
  for (const s of ["V-n Diagram & One Rotor Stopped", "One Rotor Stopped in Hover", "MOC SC-VTOL VTOL.2200(f) and VTOL.2215(f)"]) if (!all.includes(s)) out.push(`the lists do not say "${s}"`);
  if (/FAR Part 23|CS-23 Amendment 5/.test(all)) out.push("figure 7 is still credited to CS-23 / Part 23");
  return out;
}

/* ── 4: the Performance tab's tile ────────────────────────────────────── */
function perfFindings(V, q) {
  const out = [], params = { ...DEFAULT_PARAMS, ...q }, SR = V.runSizing(INPUTS(q)), U = V.makeUnits(false);
  globalThis.__RC = [];
  const html = renderToStaticMarkup(React.createElement(V.PerformanceTab, { SR, U, params, TTP: {}, tab: 5, customAFData: null }));
  const m = html.match(/>Thrust, one rotor stopped<\/div><div[^>]*>([^<]*)<\/div>/);
  const w = wantRows(SR, false, (v) => v);
  if (!m || m[1] !== (w ? w.pct : "not evaluated")) out.push(`the tile shows "${m?.[1]}", not "${w ? w.pct : "not evaluated"}"`);
  if (/Survivable|⚠ Check|OEI Status/.test(html)) out.push("the tile still passes the old verdict");
  return out;
}

/* ── 5: the records ───────────────────────────────────────────────────── */
function recordFindings() {
  const out = [], s = readFileSync(join(ROOT, "src/lib/provenance.js"), "utf8");
  const want = { oeiSurvivable: "unverified", oeiMotorOK: "unverified", OEI_margin_pct: "derived" };
  for (const [k, st] of Object.entries(want)) { const m = s.match(new RegExp(`\\b${k}\\s*:\\s*\\{\\s*status:"(\\w+)"`)); if (m?.[1] !== st) out.push(`${k} is ${m?.[1]}, not ${st}`); }
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) ? [p] : []; });
  for (const f of walk(join(ROOT, "src"))) if (readFileSync(f, "utf8").includes("27.65")) out.push(`${f.slice(ROOT.length + 1)} names AMC 27.65`);
  return out;
}

const V0 = await load();
console.log("ROTOR OUT VIEW GATE\n" + "=".repeat(84));
{
  const { out, least, runs } = sweepFindings(V0);
  check(!out.length && least >= 1.25, "the steady share cannot exceed the transient requirement it was compared with, so that check left the pages",
    out.slice(0, 3).join(" | ") || `${runs} designs, the requirement at least ${least.toFixed(3)} times the share`);
}
for (const [n, q] of CASES) {
  const SR = V0.runSizing(INPUTS(q)), t = truth(SR);
  check(Math.round(t.left / t.each) + 1 === t.N && Math.abs(t.margin - SR.OEI_margin_pct) < 0.011, `${n}: the result holds the count and the margin the pages print`, `${t.N} rotors, ${SR.OEI_margin_pct} %, applies ${t.applies}`);
}
for (const imp of [false, true]) for (const [n, q] of CASES) {
  const f = tabFindings(V0, q, imp);
  check(!f.length, `${n}, ${imp ? "imperial" : "SI"}: the V-n tab`, f.slice(0, 3).join(" | "));
}
for (const imp of [false, true]) for (const [n, q] of CASES) {
  const f = reportFindings(V0, q, imp);
  check(!f.length, `${n}, ${imp ? "imperial" : "SI"}: the report's section 11`, f.slice(0, 3).join(" | "));
}
for (const [n, q] of [...CASES.slice(0, 5), CASES[7]]) { const f = perfFindings(V0, q); check(!f.length, `${n}: the Performance tab's tile`, f.join(" | ")); }
{ const f = recordFindings(); check(!f.length, "the provenance record says what the test is, and no source names AMC 27.65", f.join(" | ")); }
{
  const caps = CASES.map(([, q]) => V0.runSizing(INPUTS(q))).filter((S) => S.VA > 0).map((S) => S.Vstall * Math.sqrt(S.vnBasis.capPos) > S.VA + 0.05);
  check(caps.includes(true) && caps.includes(false), "the cases hold VA at VC and VA at VS √n+ both", caps.join(","));
  const m = CASES.map(([, q]) => V0.runSizing(INPUTS(q))).filter((S) => S.oeiRotorLossApplies).map((S) => S.OEI_margin_pct > 0);
  check(m.includes(true) && m.includes(false), "the cases hold thrust enough and thrust short both", m.join(","));
}

console.log("-".repeat(84));
const VIEW = "src/lib/rotor-out-view.js", TAB = "src/tabs/VnDiagramTab.jsx", REP = "src/export/report.js", PERF = "src/tabs/PerformanceTab.jsx";
const MUTANTS = [
  ["the count off by one", VIEW, "Math.round(left / each) + 1", "Math.round(left / each)"],
  ["a pass whatever the margin", VIEW, "holds = SR.OEI_margin_pct > 0", "holds = true"],
  ["a verdict on the side-by-side (the old pages)", VIEW, '  if (SR.oeiRotorLossApplies === false) return none("Not evaluated for this layout", SR.oeiBasis);\n', ""],
  ["newtons under lbf", VIEW, "Math.round(N * LBF_N)", "Math.round(N)"],
  ["the all-rotor power for the stopped case", VIEW, "v: SR.P_mot_oei_kW", "v: SR.P_mot_nom_kW"],
  ["the transient requirement as the rating (the old row)", VIEW, "SR.PmotInstalledKW > 0 ? SR.PmotInstalledKW", "SR.PpeakKW > 0 ? SR.PpeakKW"],
  ["an unjudgeable check called met", "src/lib/check-words.js", 'c.kind === "indeterminate" ? "cannot be judged"', 'c.kind === "indeterminate" ? (c.ok ? "met" : "not met")'],
  ["the equal shares not called a lower bound", VIEW, "so the number is a lower bound", "so the number is exact"],
  ["the old verdict on the tab", TAB, "marginBottom:8}}>{out.head}</div>", "marginBottom:8}}>{out.tone===\"ok\"?\"OEI SURVIVABLE\":out.head}</div>"],
  ["the engine's checks left off the tab", TAB, "{out.checks.map(c=>(", "{[].map(c=>("],
  ["speed ticks round in m/s on the imperial tab", TAB, "numberAxis(0,VD*1.15,U.speedK,6)", "numberAxis(0,VD*1.15,1,6)"],
  ["the speeds in m/s whatever the units (the old rows)", TAB, 'U.speedU==="m/s"?', "true?"],
  ["the gust speeds in m/s (the old rows)", TAB, "g at ${U.speed(gl.V)} ${U.speedU}", "g at ${gl.V.toFixed(1)} m/s"],
  ["VA said to be VS √n+ when it is VC", TAB, "SR.Vstall*Math.sqrt(nPosLimit)>SR.VA+0.05", "false"],
  ["the old verdict in the report", REP, "<p><strong>${out.head}.</strong>", "<p><strong>${out.tone===\"ok\"?\"SURVIVABLE\":out.head}.</strong>"],
  ["kN in the imperial report", REP, 'R.powerU,useImperial)', 'R.powerU,false)'],
  ["the report's checks left out", REP, "${out.checks.map(c=>`<p>", "${[].map(c=>`<p>"],
  ["figure 7 credited to CS-23 (the old caption)", REP, '"V-n envelope, with the load factors of MOC SC-VTOL VTOL.2200(f) and VTOL.2215(f). Blue', '"V-n envelope diagram per CS-23 Amendment 5 / FAR Part 23. Blue'],
  ["the old tile", PERF, 'val:out.margin??"not evaluated"', 'val:SR.oeiSurvivable?"✓ Survivable":"⚠ Check"'],
];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const some = [CASES[0], CASES[4], CASES[6], CASES[7]];
    const f = file === PERF ? some.flatMap(([, q]) => perfFindings(V, q))
      : [false, true].flatMap((imp) => some.flatMap(([, q]) => [...(file === REP ? [] : tabFindings(V, q, imp)), ...(file === TAB ? [] : reportFindings(V, q, imp))]));
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("ROTOR OUT VIEW GATE FAILED"); process.exit(1); }
console.log("ROTOR OUT VIEW GATE PASSED");
