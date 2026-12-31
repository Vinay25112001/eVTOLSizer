/* =====================================================================
   REPORT CLOSURE GATE — every worked equation in the exported report adds up
   =====================================================================
   WHAT IT PROVES
   The exported report prints its working as  LHS = symbols = numbers = answer.
   This gate re-reads every such equation as arithmetic, evaluates the
   numbers step, and requires it to reproduce the printed answer to within the
   precision the numbers were printed at. It does so on a matrix of designs
   chosen to reach every branch of the derivation module: all six layouts, a
   hot day, both NASA sizing days, the legacy fixed-CL wing and flat climb
   penalty, regeneration, an input descent angle, reserve at cruise speed,
   multi-hop missions, the pack-usable energy basis, a turboelectric
   powertrain, and imperial display units.

   WHY (audit F-06, F-07, F-R15; CHG-013)
   Before CHG-013 the report re-derived its intermediate values with its own
   constants and simplified formulas, then printed the engine's answer beside
   them. A probe of this kind found 11 equations on the default design whose
   own printed numbers did not give the printed answer, and more on other
   designs: Mach +3.5 % on a hot day (standard-day speed of sound), Round-1
   MTOW -22..-30 % (mission range without reserve), cruise power +40..+46 %
   (target L/D instead of the computed one), cruise time -75 %, and others.
   A reader checking the working by hand would have found the tool wrong in
   places where only its explanation was.

   HOW THE BOUND IS SET
   The tolerance is first-order rounding: each printed decimal literal is
   moved by half its last digit, the change in the result is summed, and the
   bound is 1.5 x that sum for the numbers step plus the same for the answer.
   It is therefore as tight as the printing allows and no tighter. Section 6
   measures how tight: every closing equation's answer is moved by 0.5 % and
   the gate requires that most of them then FAIL, so a bound loosened until
   nothing can fail is itself a failure (see feedback: a check can pass for
   the wrong reason; gate thresholds from the failure mode).

   MUTANTS
   The gate is run against results doctored the way the old report was wrong
   (standard-day density on a hot day, hover thrust without download, a
   cruise power at the target L/D) and must fail on each, in the equation
   that carries the defect.
   ===================================================================== */
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { build } = await import("esbuild");
const { runSizing } = await import(pathToFileURL(join(ROOT, "src", "engine.js")).href);
const { engineInputs } = await import(pathToFileURL(join(ROOT, "src", "lib", "designfile.js")).href);
const { DEFAULT_PARAMS } = await import(pathToFileURL(join(ROOT, "src", "lib", "defaults.js")).href);
const CFG = await import(pathToFileURL(join(ROOT, "src", "engine", "configuration.js")).href);
const { steps, evalNumeric, isArithmetic } = await import(pathToFileURL(join(ROOT, "validation", "lib", "latex-arith.mjs")).href);

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const bar = "=".repeat(78);
console.log(bar);
console.log("REPORT CLOSURE GATE — every worked equation reproduces its printed answer");
console.log(bar);

/* ── the evaluator, on known answers ─────────────────────────────────── */
console.log("\n-- 1. the LaTeX arithmetic reader, on equations with known answers --");
const L = String.raw;
const KNOWN = [
  [L`\frac{2\times 3}{4}`, 1.5], [L`\sqrt{16}`, 4], [L`\sqrt[3]{27}`, 3], [L`2^{10}`, 1024],
  [L`\log_{10}(1000)`, 3], [L`\arctan\left(\frac{1}{1}\right)`, 45], [L`\sin(30^\circ)`, 0.5],
  [L`\left\lceil\frac{7}{2}\right\rceil`, 4], [L`\operatorname{round}\left(\frac{800}{3.6}\right)`, 222],
  [L`\max(0,\,-3)`, 0], [L`1.789\times10^{-5}`, 1.789e-5], [L`\pi\left(\frac{2}{2}\right)^2`, Math.PI],
  [L`3\pi(1)`, 3 * Math.PI], [L`(1-0.13)\,12`, 10.44], [L`\frac{150.92\times\$408}{490}`, 150.92 * 408 / 490],
  [L`12.5\text{ m}^2`, 12.5], [L`- 5`, -5],
];
const bad = KNOWN.filter(([t, v]) => { const r = evalNumeric(t); return r == null || Math.abs(r - v) > 1e-9 * Math.max(1, Math.abs(v)); });
check("every known-answer expression evaluates to its answer", bad.length === 0,
  bad.length ? bad.map(([t]) => t).join(" | ") : `${KNOWN.length} expressions`);
const SYMBOLIC = [L`\frac{W}{S}`, L`C_L^2`, L`x_{CG}+1`, L`\text{MTOW}\times 2`, L`2e`];
const leaked = SYMBOLIC.filter((t) => evalNumeric(t) != null && isArithmetic(t));
check("an expression with a symbol in it is never treated as numbers", leaked.length === 0,
  leaked.length ? leaked.join(" | ") : `${SYMBOLIC.length} symbolic expressions refused`);
const st = steps(L`a = \frac{b}{c} = \frac{6}{3} = 2\text{ m}`);
check("an equation splits into its steps at top-level equals signs", st.length === 1 && st[0].length === 4,
  JSON.stringify(st));

/* ── the report, built the way the app builds it ─────────────────────── */
const dir = mkdtempSync(join(ROOT, "node_modules", ".closure-"));
let generateReport;
try {
  const out = join(dir, "report.mjs");
  await build({ entryPoints: [join(ROOT, "src", "export", "report.js")], outfile: out,
    bundle: true, format: "esm", platform: "node", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts"] });
  ({ generateReport } = await import(pathToFileURL(out).href));
} catch (e) {
  rmSync(dir, { recursive: true, force: true });
  throw e;
}

const unq = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const strip = (s) => unq(s.replace(/<[^>]*>/g, ""));
function equations(html) {
  return [...html.matchAll(/class="katex-eq" data-latex="([^"]*)"><\/span>(?:<div class="eq-note">(.*?)<\/div>)?/g)]
    .map((m) => ({ latex: unq(m[1]), note: strip(m[2] || "") }));
}
/* First-order rounding bound: move each printed literal by half its last
   digit and sum the effect. Only ROUNDED numbers are moved. Exact ones are
   not, because treating them as rounded loosens the bound for nothing: a
   rotor count of 12 moved by 0.5 is a 4 % allowance on every per-rotor
   equation, and 0.5 in q = 0.5 rho V^2 moved by 0.05 is 10 %. Exact are:
   exponents, subscripts and the base of 10^n; integers below 10; the
   design's own counts (rotors, hops, blades, series cells, parallel
   strings); and the defined constants below, each written in the engine
   with exactly these digits. A literal listed here that was in fact a
   rounded engine value would make the bound TIGHTER, so a mistake in this
   list fails the gate rather than excusing it. */
const EXACT_CONSTANTS = new Set([
  "288.15", "0.0065", "101325", "287.05287", "1.4", "1.789", "0.75", "9.80665",   // ISA, gas, Sutherland-power law, g0
  "0.5", "60", "100", "1000", "3600", "30", "400",                                 // definitions, unit factors, 60/l^3 + l/400
  "0.13", "0.87", "0.76", "1.00",                                                  // flat climb penalty, reserve speed factor
  "0.25", "0.10", "0.455", "2.58", "0.144", "0.65", "0.6", "0.30", "1.05",          // Raymer wetted area, Cf, FF; nacelle 10 %
  "1.15", "800", "3.6", "5.0", "0.030", "0.88", "0.18", "0.699",                   // motor margin, pack, NP model, noise Mtip cap
  "0.0128",                                                                          // the P50B cell's DC resistance (PACK_CELL)
]);
/* Also exact: the design's own inputs, as the report prints them (as
   entered, or at a fixed number of decimals that the input already fits). */
const countsOf = (SR) => {
  const set = new Set([SR.drv?.inp?.nPropHover, SR.drv?.hops, SR.Nbld, SR.Nseries, SR.Npar]
    .filter((v) => Number.isInteger(v)).map(String));
  for (const v of Object.values(SR.drv?.inp || {})) {
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    set.add(String(v));
    for (let d = 1; d <= 4; d++) if (+v.toFixed(d) === v) set.add(v.toFixed(d));
  }
  return set;
};
function halfUlp(latex, exact) {          // exact: null = move every literal
  const base = evalNumeric(latex);
  if (base == null) return 0;
  const lits = [...latex.matchAll(/(?<![\d.]|\^\{?|_\{?)(\d+\.\d+|\d+)(?![\d.])/g)]
    .filter((m) => (m[1].includes(".") || +m[1] >= 10) && !(m[1] === "10" && latex[m.index + 2] === "^")
      && !(exact && (EXACT_CONSTANTS.has(m[1]) || exact.has(m[1]))));
  let sum = 0;
  for (const m of lits) {
    const d = (m[1].split(".")[1] || "").length;
    const v2 = evalNumeric(latex.slice(0, m.index) + String(+m[1] + 0.5 * 10 ** -d) + latex.slice(m.index + m[1].length));
    if (v2 != null) sum += Math.abs(v2 - base);
  }
  return sum;
}
/* Every step pair (numbers, answer) that is arithmetic and numeric. */
function closures(html, SR) {
  const exact = SR ? countsOf(SR) : new Set();
  const res = [];
  for (const e of equations(html)) {
    for (const chain of steps(e.latex)) {
      const ans = chain[chain.length - 1], plug = chain[chain.length - 2];
      if (!isArithmetic(plug)) continue;
      const v = evalNumeric(plug), a = evalNumeric(ans);
      if (v == null || a == null) continue;
      /* Exactness applies to the numbers step only: an answer is always an
         engine value printed at some precision, so it is always moved. */
      const tol = 1.5 * halfUlp(plug, exact) + 1.5 * halfUlp(ans, null) + 1e-9 * Math.abs(a);
      res.push({ note: e.note, latex: e.latex, plug, ans, v, a, tol, ok: Math.abs(v - a) <= tol });
    }
  }
  return res;
}

/* ── the design matrix ───────────────────────────────────────────────── */
const designs = [
  ["default", { ...DEFAULT_PARAMS }],
  ["ISA+20", { ...DEFAULT_PARAMS, deltaISA: 20 }],
  ["nasa-uam day", { ...DEFAULT_PARAMS, sizingDay: "nasa-uam" }],
  ["nasa-sl day", { ...DEFAULT_PARAMS, sizingDay: "nasa-sl" }],
  ["fixed-CL wing", { ...DEFAULT_PARAMS, wingSizedBy: "cl" }],
  ["flat climb penalty", { ...DEFAULT_PARAMS, flatClimbPenalty: true }],
  ["regeneration", { ...DEFAULT_PARAMS, regenDescent: true }],
  ["descent angle input", { ...DEFAULT_PARAMS, descentAngle: 6 }],
  ["reserve at cruise speed", { ...DEFAULT_PARAMS, reserveAtCruiseSpeed: true }],
  ["three hops", { ...DEFAULT_PARAMS, missionHops: 3 }],
  ["pack-usable SED", { ...DEFAULT_PARAMS, sedBasis: "packUsable" }],
  ["turboelectric", { ...DEFAULT_PARAMS, powertrain: "turboelectric" }],
  /* the default (hybrid) built with its other tail, NASA RAVEN's fin and
     all-moving stabilator (CHG-136: no layout's default any more), with and
     without v01_003's ventral fin */
  ["fin and stabilator", { ...DEFAULT_PARAMS, tailType: "conventional" }],
  ["ventral fin", { ...DEFAULT_PARAMS, tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }],
];
for (const key of Object.keys(CFG.CONFIG_DEFAULTS)) {
  const d = CFG.CONFIG_DEFAULTS[key];
  const p0 = { ...DEFAULT_PARAMS, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? DEFAULT_PARAMS.vCruise,
    tipSpeed: d.tipSpeed_ms ?? DEFAULT_PARAMS.tipSpeed, LD: d.LD_target ?? DEFAULT_PARAMS.LD, etaHov: d.etaHov ?? DEFAULT_PARAMS.etaHov };
  designs.push([`layout ${key}`, { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam ?? p0.propDiam }]);
  if (key === "liftcruise") designs.push(["V-tail at the entered 45 deg", { ...designs.at(-1)[1], autoVtGamma: false, vtGamma: 45 }]);
}

console.log(`\n-- 2. the report generates for each of ${designs.length + 1} designs, with nothing undefined in it --`);
const runs = [];
const genProblems = [];
for (const [tag, p] of designs) {
  try {
    const SR = runSizing(engineInputs(p, null));
    const html = String(generateReport(p, SR, {}, false));
    runs.push({ tag, p, SR, html });
  } catch (e) { genProblems.push(`${tag}: ${e.message}`); }
}
try {
  const SR = runSizing(engineInputs(DEFAULT_PARAMS, null));
  runs.push({ tag: "imperial display", p: DEFAULT_PARAMS, SR, html: String(generateReport(DEFAULT_PARAMS, SR, {}, true)) });
} catch (e) { genProblems.push(`imperial display: ${e.message}`); }
check("every design's report generates", genProblems.length === 0 && runs.length === designs.length + 1,
  genProblems.length ? genProblems.join("; ") : `${runs.length} reports`);

const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
const leaks = [];
for (const r of runs) {
  const text = visible(r.html);
  for (const w of ["undefined", "NaN", "Infinity", "[object Object]"]) {
    const i = text.indexOf(w);
    if (i >= 0) leaks.push(`${r.tag}: "${w}" near …${strip(text.slice(Math.max(0, i - 80), i + 20)).slice(-70)}`);
  }
  for (const e of equations(r.html)) if (/null|—/.test(e.latex)) leaks.push(`${r.tag}: placeholder inside "${e.latex.slice(0, 70)}"`);
}
check("no undefined, NaN, Infinity or [object Object] in any report, and no null or — inside an equation",
  leaks.length === 0, leaks.length ? leaks.slice(0, 6).join("; ") + (leaks.length > 6 ? ` (+${leaks.length - 6})` : "") : "");

/* ── closure ─────────────────────────────────────────────────────────── */
console.log("\n-- 3. every worked equation reproduces its printed answer from its printed numbers --");
const open = [];
let nClosed = 0;
for (const r of runs) {
  r.cl = closures(r.html, r.SR);
  for (const c of r.cl) c.ok ? nClosed++ : open.push(`${r.tag} | ${c.note.slice(0, 50)} | ${c.plug.slice(0, 60)} = ${c.ans.slice(0, 16)} (${((c.v / c.a - 1) * 100).toFixed(3)} %)`);
}
check("zero equations whose numbers do not give their answer", open.length === 0,
  open.length ? `${open.length}: ` + open.slice(0, 5).join(" ;; ") : `${nClosed} equation steps checked over ${runs.length} designs`);

/* Coverage: a report that stopped printing its working would pass the line
   above vacuously, so the working must be there and must be checked. */
const WINGED_KEYS = ["Density at cruise", "Speed of sound at cruise", "Cruise Mach number", "Hover density",
  "Range-energy battery mass fraction", "Cruise distance", "Hover thrust including rotor download", "Hover disk loading",
  "Hover power — momentum theory", "Climb power", "Cruise power —", "Reserve power", "Energy-limited battery mass",
  "Weight closure at convergence", "Cruise time", "Reserve energy", "Total mission energy", "Cruise dynamic pressure",
  "Cruise lift coefficient", "Mean aerodynamic chord", "Wing skin friction", "Parasite drag — sum of the components",
  "Induced drag at the cruise", "Disk area per rotor", "Rotational speed", "Series cells", "Loaded CG at MTOW",
  "Stick-fixed neutral point", "Static margin, % MAC", "Figure of merit implied by the sized power", "Induced velocity"];
const ROTORBORNE_KEYS = WINGED_KEYS.filter((k) => !/lift coefficient|aerodynamic chord|skin friction|Parasite|Induced drag|neutral point|Static margin|dynamic pressure/.test(k));
const missing = [];
for (const r of runs) {
  const keys = (r.SR.drv?.hasWing === false ? ROTORBORNE_KEYS : WINGED_KEYS)
    .filter((k) => !(r.SR.powertrain === "turboelectric" && k === "Energy-limited battery mass"));   // TE: battery sized by engine-out
  for (const k of keys) {
    const hit = r.cl.filter((c) => c.note.includes(k));
    if (!hit.length) missing.push(`${r.tag}: "${k}"`);
  }
}
check("the equations that carry the sizing are present and checked on every design", missing.length === 0,
  missing.length ? `${missing.length} missing: ` + missing.slice(0, 6).join("; ") : `${WINGED_KEYS.length} winged / ${ROTORBORNE_KEYS.length} rotor-borne keys on every design`);
const minPer = Math.min(...runs.map((r) => r.cl.length));
check("each report carries at least 80 checked equation steps", minPer >= 80,
  runs.map((r) => `${r.tag} ${r.cl.length}`).join(", "));

/* ── answers are the engine's ────────────────────────────────────────── */
console.log("\n-- 4. the printed answers are the engine's own numbers --");
const def = runs.find((r) => r.tag === "ISA+20");
const ans = (r, note) => r.cl.find((c) => c.note.includes(note))?.a;
const pairs = [["Density at cruise", def.SR.rhoCr, 5e-6], ["Cruise Mach number", def.SR.Mach, 5e-5],
  ["Hover density", def.SR.rhoHov, 5e-6], ["Weight closure at convergence", def.SR.MTOW, 5e-3],
  ["Total mission energy", def.SR.Etot, 5e-4], ["Stick-fixed neutral point", def.SR.xNP, 5e-4]];
const off = pairs.filter(([n, v, t]) => !(Math.abs(ans(def, n) - v) <= t));
check("on the hot day, the worked answers equal the engine's outputs", off.length === 0,
  off.length ? off.map(([n, v]) => `${n}: printed ${ans(def, n)}, engine ${v}`).join("; ") : pairs.map(([n]) => n.split(" ").slice(0, 2).join(" ")).join(", "));
const isa = runs.find((r) => r.tag === "default");
check("the hot day and the standard day print different densities (the sizing day reaches the report)",
  Math.abs(ans(def, "Density at cruise") - ans(isa, "Density at cruise")) > 0.01,
  `${ans(isa, "Density at cruise")} vs ${ans(def, "Density at cruise")} kg/m³`);

/* ── mutants: the old report's defects must fail here ────────────────── */
/* ── section 9 describes the tail the aircraft has ───────────────────── */
console.log("\n-- 4b. section 9 works the tail the aircraft carries, at the angle the sizing used --");
const TAIL = {
  wingless: [], conventional: ["Fin span", "Fin root and tip chord", "Fin leading edge sweep",
    "Stabilator span", "Stabilator root and tip chord", "Stabilator leading edge sweep"],
  vee: ["Dihedral of least panel area", "Area of one V-tail panel", "V-tail panel span", "V-tail panel root and tip chord", "V-tail panel leading edge sweep"],
};
const tailKind = (SR) => (SR.drv?.hasWing === false ? "wingless" : SR.tailType === "conventional" ? "conventional" : "vee");
const section = (html, id) => strip(html.slice(html.indexOf(`<section id="${id}">`)).split("</section>")[0].replace(/data-latex="([^"]*)"/g, ">$1<"));
function tailProblems(html, SR, cl) {
  const bad = [], kind = tailKind(SR), s9 = section(html, "tail"), s1 = section(html, "inputs");
  for (const [k, keys] of Object.entries(TAIL)) for (const key of keys) {
    const n = cl.filter((c) => c.note.startsWith(key)).length;
    if (k === kind && n === 0) bad.push(`"${key}" missing`);
    if (k !== kind && n > 0) bad.push(`"${key}" on a ${kind} tail`);
  }
  const req = cl.filter((c) => /^Required (horizontal|vertical) tail area/.test(c.note)).length;
  if (req !== (kind === "wingless" ? 0 : 2)) bad.push(`${req} required tail areas`);
  if (!s9.startsWith("9. Tail Sizing")) bad.push(`section 9 is "${s9.slice(0, 30)}"`);
  if (kind !== "vee" && /V-tail panel|Γ =|Γ used/.test(s9)) bad.push(`V-tail text on a ${kind} tail`);
  if (kind !== "vee" && /V-Tail/.test(s1)) bad.push(`V-tail inputs on a ${kind} tail`);
  if (kind === "wingless" && /Wing AR|Taper|Tail Vol|Fin AR/.test(s1)) bad.push("wing or tail inputs on a layout with neither");
  if (kind !== "wingless" && !/Wing AR/.test(s1)) bad.push("no wing inputs");
  if (kind === "conventional" && /Ventral/.test(s9) !== SR.ventralArea > 0) bad.push("ventral fin rows");
  if (kind === "vee") {
    const want = SR.drv.inp.autoVtGamma === false ? String(SR.drv.inp.vtGamma) : SR.vtGamma_opt.toFixed(1);
    const said = /stands at Γ = ([\d.]+)°/.exec(s9)?.[1], used = /Γ usedΓ([\d.]+)°/.exec(s9)?.[1];
    if (said !== want || used !== want) bad.push(`dihedral ${said} / ${used}, the sizing used ${want}`);
    if (/not the .* entered/.test(s9) !== (SR.drv.inp.autoVtGamma !== false && SR.drv.inp.vtGamma !== SR.vtGamma_opt)) bad.push("the entered angle is not set apart");
  }
  return bad;
}
const tailBad = runs.flatMap((r) => tailProblems(r.html, r.SR, r.cl).map((b) => `${r.tag}: ${b}`));
const kinds = [...new Set(runs.map((r) => tailKind(r.SR)))].sort();
check("section 9 and the tail rows of section 1 fit the tail on every design", tailBad.length === 0 && kinds.length === 3,
  tailBad.length ? tailBad.slice(0, 5).join("; ") : runs.length + " designs: " + kinds.join(", "));
/* the section as it was: a V-tail at the entered dihedral on every winged layout */
const lc = runs.find((r) => r.tag === "layout liftcruise"), mc = runs.find((r) => r.tag === "layout multicopter");
const fs = runs.find((r) => r.tag === "fin and stabilator");
for (const [tag, base, mutate] of [
  ["a V-tail section on an aircraft with a fin and a stabilator", fs, (S) => { S.tailType = "vee"; }],
  ["a fin and a stabilator on an aircraft with a V-tail", lc, (S) => { S.tailType = "conventional"; }],
  ["the entered dihedral where the sizing used the least-area one", lc, (S) => { S.drv.inp = { ...S.drv.inp, autoVtGamma: false }; }],
  ["a tail on a rotor-borne layout", mc, (S) => { S.drv.hasWing = true; S.Swing = 17; }],
]) {
  const SR = structuredClone(base.SR); mutate(SR);
  const html = String(generateReport(base.p, SR, {}, false)), bad = tailProblems(html, base.SR, closures(html, base.SR));
  check(`mutant: ${tag}`, bad.length > 0, bad.length ? bad.slice(0, 2).join("; ") : "not caught");
}

console.log("\n-- 5. results doctored the way the old report was wrong must fail --");
function mutantFails(tag, base, mutate, where) {
  const SR = structuredClone(base.SR);
  mutate(SR);
  const html = String(generateReport(base.p, SR, {}, false));
  const bad = closures(html, SR).filter((c) => !c.ok);
  const inPlace = bad.some((c) => c.note.includes(where));
  check(`mutant: ${tag}`, inPlace, inPlace ? `fails in "${where}" (${bad.length} equation step${bad.length === 1 ? "" : "s"} open)` : `not caught; open: ${bad.map((c) => c.note.slice(0, 30)).join(", ") || "none"}`);
}
const T0 = 288.15, h = def.SR.drv.inp.cruiseAlt;
mutantFails("standard-day density on a hot day (the old section 2)", def,
  (S) => { S.rhoCr = +(1.225 * Math.pow((T0 - 0.0065 * h) / T0, 4.2559)).toFixed(4); }, "Density at cruise");
mutantFails("hover thrust without download", isa,
  (S) => { S.drv.T_hov = S.MTOW * 9.80665; }, "Hover power — momentum theory");
mutantFails("cruise power at the target L/D instead of the computed one", isa,
  (S) => { S.drv.LDcr = S.drv.inp.LD; }, "Cruise power —");
mutantFails("Round-1 fraction on the mission range without the reserve", isa,
  (S) => { S.drv.inp = { ...S.drv.inp, range: S.missionRange }; }, "Fixed point of the Round-1 iteration");

mutantFails("a panel area without the factor 2 (the old section 9's formula)", lc,
  (S) => { S.Svt_panel *= 2; }, "Area of one V-tail panel");
mutantFails("a fin sized on the whole vertical area beside a ventral fin", runs.find((r) => r.tag === "ventral fin"),
  (S) => { S.finArea = S.Sv_req; }, "Fin area");
mutantFails("a stabilator at the fin's aspect ratio", fs, (S) => { S.stabAR = S.finAR; }, "Stabilator span");

/* ── power: the bound is tight enough to fail ────────────────────────── */
console.log("\n-- 6. the bound is tight: a 0.5 % error in a printed answer is caught --");
let caught = 0, total = 0;
const slack = [];
/* the default's equations and, since CHG-136 moved the default to a V-tail,
   the fin, stabilator and ventral rows of the fin-and-stabilator designs */
const finRows = runs.filter((r) => r.tag === "fin and stabilator" || r.tag === "ventral fin")
  .flatMap((r) => r.cl.filter((c) => /^(Fin|Stabilator|Ventral)/.test(c.note)));
if (finRows.length < 6) check("the fin-and-stabilator rows are found for the bound", false, `${finRows.length} rows`);
for (const c of [...isa.cl, ...finRows]) {
  if (!c.ok || c.a === 0) continue;
  if (/\\lceil|\\operatorname\{round\}/.test(c.plug)) continue;   // integer results: a 0.5 % move is not a value they can take
  total++;
  const a2 = c.a * 1.005;
  if (Math.abs(c.v - a2) > c.tol) caught++;
  else slack.push(`${c.note.slice(0, 34)} (±${(100 * c.tol / Math.abs(c.a)).toFixed(2)} %)`);
}
check("at least 95 % of the default report's equations, and its fin and stabilator rows, reject their answer moved by 0.5 %",
  total > 0 && caught / total >= 0.95, `${caught} of ${total} (${(100 * caught / Math.max(1, total)).toFixed(1)} %)`
    + (slack.length ? `; looser: ${slack.join("; ")}` : ""));

/* ── the old private re-derivations are gone from the exporter ───────── */
console.log("\n-- 7. the exporter no longer re-derives what the engine computed --");
const src = readFileSync(join(ROOT, "src", "export", "report.js"), "utf8");
const relics = [["standard-day density 1.225·(T/T0)^n", /1\.225\s*\*\s*Math\.pow/], ["fixed wing-AC fraction 0.2589", /0\.2589/],
  ["sea-level V-n density", /rho_vf\s*=\s*1\.225/], ["standard-day speed of sound for the noise model", /aMSL_n\s*=\s*Math\.sqrt/]];
const found = relics.filter(([, re]) => re.test(src));
check("none of the old private formulas remain in report.js", found.length === 0,
  found.length ? found.map(([n]) => n).join(", ") : relics.map(([n]) => n).join("; "));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${bar}`);
if (fail) {
  console.log(`REPORT CLOSURE GATE FAILED (${fail} of ${pass + fail} checks)`);
  console.log(bar);
  process.exit(1);
}
console.log(`REPORT CLOSURE GATE PASSED (${pass} checks, ${nClosed} equation steps over ${runs.length} designs)`);
console.log(bar);
