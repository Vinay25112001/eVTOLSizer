/* =====================================================================
   LAYOUT SWITCH GATE (CHG-140: N-232, F-140 and N-235)
   =====================================================================
   WHAT CHOOSING A LAYOUT MUST DO. The layout carries its own design disk
   loading (CONFIG_DEFAULTS[key].DL_lbft2: NASA Table 12 for the multicopter
   and side-by-side, Joby/Archer estimates for the winged layouts) and the
   switch solves the rotor diameter so the aircraft flies it. So, from any
   layout the designer comes from, the design must close and fly its target.

   It did not. App.jsx solved the rotor before it applied the new layout's
   cruise speed, L/D, hover efficiency, tip speed, fuselage and empty-weight
   fraction, and with the bare runSizing, without the reserve distance that
   engineInputs adds for the sizing on screen. The rotor was the rotor of
   another aircraft: the multicopter flew 3.77 to 3.98 lb/ft^2 against 3.00
   depending on the layout before it, the side-by-side 4.26 to 4.34 against
   3.50, and from the side-by-side the lift+cruise, hybrid and hybrid-pusher
   flew 706 to 791 lb/ft^2 on rotors under a metre (N-232). Some two dozen
   gates replayed the switch by copying it, and pinned the faults with it.

   A SECOND FAULT UNDER IT (F-140, AUDIT/FINDINGS.md). From the side-by-side
   the tiltrotor did not close at all, in either order. The solve starts from
   the mass on screen, the side-by-side's 1,783 kg, which puts the
   tiltrotor's rotor at 2.50 m; its sizing closes only above about 2.6 m.
   With no feasible point yet the solve only ever shrank the diameter, and
   walked to 0.71 m and "does not close", which the App then wrote into the
   design. It now searches both sides of the seed, and a design that does
   not close keeps its seed's rotor.

   AND A THIRD (N-235). A value the last layout's defaults set stayed on a
   layout that sets none: from the multicopter, the side-by-side and the
   hybrid kept the egg's 5.87 m fuselage (the side-by-side came out 1,705 kg
   against 1,783 from the default), and from the lift+cruise a hybrid kept
   NASA's 0.585 empty-weight fraction. Such a value now returns to the base
   design's; one the designer changed is not the last layout's default and
   stays.

   The switch is src/lib/layout-switch.js, which the App's <select> calls and
   the gates now call too. This gate holds it:
     1. every switch, from the default design and from every layout's own
        switched design, closes and flies its layout's disk loading; nothing
        only the last layout's defaults set is handed on, so a layout comes
        out the same aircraft and rotor from wherever the switch started;
        and a value the designer changed is kept;
     2. every layout closes from a seed far below and far above its answer,
        on the same rotor, and a design that does not close keeps its
        seed's rotor;
     3. App.jsx's handler calls switchLayout and solves nothing itself, and
        no gate carries a copy of the old switch;
   and each fault, put back, is caught. */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import * as LS from "../src/lib/layout-switch.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LBFT2 = 0.0208854;   // N/m^2 -> lb/ft^2, as configuration.js
const TOL = 0.005;         // 0.5 % of the target disk loading; measured worst 0.063 %
/* Two solves that each stop within relTol (1e-3) of the same fixed point can
   differ by about twice it: the rotors measured from seeds of 300 to 15,000
   kg spread 0.09 %. A design handed on from the last layout moved its rotor
   2.2 to 3.4 %. */
const REL = 2e-3;

let fails = 0;
const check = (ok, what, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}`);
  if (detail) console.log(`          ${detail}`);
  if (!ok) fails++;
};

console.log("LAYOUT SWITCH GATE");
console.log("=".repeat(84));

const KEYS = Object.keys(CFG.CONFIGURATIONS);
const size = (p) => runSizing(engineInputs(p));
const flown = (p) => {
  const r = size(p);
  const A = p.nPropHover * Math.PI * (p.propDiam / 2) ** 2;
  return { MTOW: r.MTOW, DL: (r.MTOW * 9.80665 / A) * LBFT2, closed: r.r2Diverged !== true && isFinite(r.MTOW) };
};
const span = (xs) => `${Math.min(...xs).toFixed(3)}-${Math.max(...xs).toFixed(3)} m`;
const apart = (xs) => Math.max(...xs) / Math.min(...xs) - 1;

/* Every path: from the default design, and from each layout as the switch
   itself leaves it, to every other layout. */
function sweep(M) {
  const SR0 = size(DEFAULT_PARAMS);
  const starts = [["default", DEFAULT_PARAMS, SR0.MTOW]];
  for (const k of KEYS) {
    const p = M.switchLayout(DEFAULT_PARAMS, k, runSizing, { seedMTOW: SR0.MTOW }).next;
    starts.push([k, p, size(p).MTOW]);
  }
  const rows = [];
  for (const key of KEYS) for (const [from, q, m] of starts) {
    if (from === key) continue;
    const { next, solved } = M.switchLayout(q, key, runSizing, { seedMTOW: m });
    const f = flown(next), target = CFG.CONFIG_DEFAULTS[key].DL_lbft2;
    /* what this path hands the solve that the path from the default does not */
    const a = M.layoutDefaults(DEFAULT_PARAMS, key), b = M.layoutDefaults(q, key);
    const carried = Object.keys({ ...a, ...b }).filter((k) => k !== "propDiam" && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    rows.push({ from, key, status: solved?.status, D: next.propDiam, ...f, target, err: Math.abs(f.DL / target - 1), carried });
  }
  return rows;
}
const failing = (rows) => rows.filter((r) => r.status !== "converged" || !r.closed || !(r.err <= TOL));
const show = (r) => `${r.from}->${r.key} ${r.status} D ${Number(r.D).toFixed(3)} m, ${Number(r.DL).toFixed(2)} lb/ft^2 against ${r.target}`;
const ref = (rows) => Object.fromEntries(rows.filter((r) => r.from === "default").map((r) => [r.key, r.D]));
const handedOn = (rows) => rows.filter((r) => r.carried.length);
const offRef = (rows) => { const R = ref(rows); return rows.filter((r) => !(Math.abs(r.D / R[r.key] - 1) <= REL)); };

/* A value the designer changed is the designer's: only a value that is still
   the last layout's own default goes back. */
function designerKept(M) {
  const lc = M.layoutDefaults(DEFAULT_PARAMS, "liftcruise"), mc = M.layoutDefaults(DEFAULT_PARAMS, "multicopter");
  const typed = M.layoutDefaults({ ...lc, ewf: 0.61 }, "hybrid"), left = M.layoutDefaults(lc, "hybrid");
  const typedLen = M.layoutDefaults({ ...mc, fusLen: 6.4 }, "sideBySide"), leftLen = M.layoutDefaults(mc, "sideBySide");
  const ok = typed.ewf === 0.61 && typedLen.fusLen === 6.4 && left.ewf === DEFAULT_PARAMS.ewf && leftLen.fusLen === DEFAULT_PARAMS.fusLen;
  return { ok, detail: `lift+cruise -> hybrid: a typed ewf 0.61 gives ${typed.ewf}, NASA's ${lc.ewf} left in place gives ${left.ewf}; `
    + `multicopter -> side-by-side: a typed 6.4 m fuselage gives ${typedLen.fusLen} m, the egg's ${mc.fusLen} m left in place gives ${leftLen.fusLen} m` };
}

/* F-140's seeds: far below and far above every layout's answer. */
const GRID = [300, 1500, 15000];
function seedGrid(C) {
  const bad = [], low = [], spread = [];
  for (const key of KEYS) {
    const p = LS.layoutDefaults(DEFAULT_PARAMS, key);
    const r = GRID.map((s) => C.solveRotorDiameter(key, p, size, { seedMTOW: s }));
    r.forEach((x, i) => { if (x?.converged !== true) bad.push(`${key} from ${GRID[i]} kg ${x?.status} at ${x?.propDiam} m`); });
    const Ds = r.filter((x) => x?.converged === true).map((x) => x.propDiam);
    if (Ds.length > 1 && !(apart(Ds) <= REL)) bad.push(`${key} ${span(Ds)}`);
    if (Ds.length) spread.push(`${key} ${span(Ds)}`);
    if (r[0]?.retreats > 0) low.push(`${key} ${r[0].retreats}`);
  }
  return { bad, low, spread };
}

/* A design that does not close: the first of these that does not. */
const NONCLOSING = [["multicopter", 1800], ["liftcruise", 1800], ["multicopter", 2500], ["liftcruise", 2500]];
function nonClosing(M, C) {
  for (const [key, payload] of NONCLOSING) {
    const seed = payload * 8;
    const { next, solved } = M.switchLayout({ ...DEFAULT_PARAMS, payload }, key, runSizing, { seedMTOW: seed });
    if (solved && solved.converged !== true && solved.status !== "stalled") {
      const want = C.rotorDiameterFor(key, seed, C.CONFIG_DEFAULTS[key].nRotors);
      return { found: true, ok: next.propDiam === want,
        detail: `${key} at payload ${payload} kg: ${solved.status} after ${solved.retreats} retreats, last tried ${solved.propDiam} m; `
          + `written ${next.propDiam} m, the seed's ${want} m` };
    }
  }
  return { found: false, ok: false,
    detail: `none of ${NONCLOSING.map(([k, p]) => `${k}/${p}`).join(", ")} fails to close: give the check a design that does not` };
}

/* ── 1. EVERY PATH CLOSES ON ITS LAYOUT'S DISK LOADING ───────────────── */
const rows = sweep(LS);
console.log("");
console.log("  to             D (m), DL flown (lb/ft^2) from: default .. each layout");
for (const key of KEYS) {
  const r = rows.filter((x) => x.key === key);
  console.log(`    ${key.padEnd(13)} target ${CFG.CONFIG_DEFAULTS[key].DL_lbft2.toFixed(2).padStart(5)}   `
    + r.map((x) => `${x.D.toFixed(2)}/${x.DL.toFixed(2)}`).join("  "));
}
console.log("");
const bad = failing(rows), worst = Math.max(...rows.map((r) => r.err));
check(bad.length === 0 && rows.length === KEYS.length * KEYS.length,
  `every switch closes and flies its layout's disk loading (${rows.length} paths)`,
  bad.length ? bad.map(show).join("; ") : `worst |DL / target - 1| = ${(worst * 100).toFixed(3)} %, within ${TOL * 100} %`);

const handed = handedOn(rows), off = offRef(rows);
check(handed.length === 0,
  "no switch hands on a value only the last layout's defaults set",
  handed.length ? handed.map((r) => `${r.from}->${r.key} [${r.carried.join(", ")}]`).join("; ")
    : "fuselage length, empty-weight fraction and wing loading return to the base design's where the new layout sets none");
check(off.length === 0,
  `the same layout gets the same rotor from wherever the switch started (${rows.length} paths, within ${REL * 100} %)`,
  off.length ? off.map((r) => `${show(r)} against ${ref(rows)[r.key].toFixed(3)} m from the default`).join("; ")
    : KEYS.map((k) => `${k} ${span(rows.filter((r) => r.key === k).map((r) => r.D))}`).join(", ")
      + " (before CHG-140 the multicopter took 4.86-5.01 m by the path and the side-by-side 7.23-7.36 m)");
const dk = designerKept(LS);
check(dk.ok, "a value the designer changed stays; one only the last layout's defaults set returns to the base design's", dk.detail);

/* ── 2. THE SEED SEARCH GOES BOTH WAYS (F-140) ────────────────────────── */
const sg = seedGrid(CFG);
check(sg.bad.length === 0,
  `every layout closes from seeds of ${GRID.map((s) => s.toLocaleString("en-US")).join(", ")} kg, on the same rotor`,
  sg.bad.length ? sg.bad.join("; ") : sg.spread.join(", "));
check(sg.low.length >= 4,
  "the low seed is outside the domain on the winged layouts, so the search upward is exercised",
  sg.low.length ? `retreats from 300 kg: ${sg.low.join(", ")}` : "no layout retreated from 300 kg: lower the seed, do not delete the check");
const nc = nonClosing(LS, CFG);
check(nc.found && nc.ok, "a design that does not close keeps its seed's rotor, not the last one the search tried", nc.detail);

/* ── 3. ONE SWITCH, NOT COPIES ────────────────────────────────────────── */
const app = readFileSync(join(ROOT, "src", "App.jsx"), "utf8");
const h0 = app.indexOf('<select value={params.configType||"hybrid"}'), h1 = app.indexOf("</select>", h0);
const handler = h0 < 0 ? "" : app.slice(h0, h1);
check(/switchLayout\(q,key,runSizing,/.test(handler) && !/solveRotorDiameter\(/.test(handler) && !/solveRotorDiameter/.test(app.replace(/^import[^\n]*\n/gm, "")),
  "App.jsx's layout <select> calls src/lib/layout-switch.js and solves no rotor itself",
  h0 < 0 ? "the configType <select> was not found" : "switchLayout(q,key,runSizing,{seedMTOW, customAirfoil})");
const COPY = /solveRotorDiameter\(key, \{ \.\.\.q, configType: key, nPropHover: d(flt)?\.nRotors \}/;
const copies = [...readdirSync(join(ROOT, "validation")).filter((f) => f.endsWith(".mjs")).map((f) => `validation/${f}`),
  ...readdirSync(join(ROOT, "tools")).filter((f) => f.endsWith(".mjs")).map((f) => `tools/${f}`)]
  .filter((f) => f !== "validation/layout-switch.mjs" && COPY.test(readFileSync(join(ROOT, f), "utf8")));
check(copies.length === 0,
  "no gate replays the switch from a copy of the old one",
  copies.length ? copies.join(", ") : "the replays call switchLayout");

/* ── 4. THE FAULTS, PUT BACK, ARE CAUGHT ──────────────────────────────── */
/* A mutant is a copy of layout-switch.js (and, for the solve, of
   configuration.js) in a temporary directory, its imports pointed back at
   this tree; the sizing underneath is the tree's own. The checks run
   cheapest first, and the first that fails catches it. */
const TMP = mkdtempSync(join(tmpdir(), "layout-switch-"));
const at = (rel) => pathToFileURL(join(ROOT, rel)).href;
const once = (s, [o, n], what) => {
  if (s.split(o).length !== 2) throw new Error(`${what}: text not found once`);
  return s.replace(o, n);
};
async function mutantModules(name, lsEdit, cfgEdit) {
  let cfgUrl = at("src/engine/configuration.js");
  if (cfgEdit) {
    let c = readFileSync(join(ROOT, "src/engine/configuration.js"), "utf8")
      .replace('from "./controlauthority.js"', `from "${at("src/engine/controlauthority.js")}"`)
      .replace('from "./coaxial.js"', `from "${at("src/engine/coaxial.js")}"`);
    c = once(c, cfgEdit, `mutant ${name}: configuration.js`);
    const f = join(TMP, `${name}-configuration.mjs`); writeFileSync(f, c); cfgUrl = pathToFileURL(f).href;
  }
  let s = readFileSync(join(ROOT, "src/lib/layout-switch.js"), "utf8")
    .replace('from "../engine/configuration.js"', `from "${cfgUrl}"`)
    .replace('from "./designfile.js"', `from "${at("src/lib/designfile.js")}"`)
    .replace('from "./defaults.js"', `from "${at("src/lib/defaults.js")}"`);
  if (lsEdit) s = once(s, lsEdit, `mutant ${name}: layout-switch.js`);
  const f = join(TMP, `${name}-layout-switch.mjs`); writeFileSync(f, s);
  return { M: await import(pathToFileURL(f).href), C: await import(cfgUrl) };
}
function firstFailure(M, C) {
  const d = designerKept(M);
  if (!d.ok) return d.detail;
  const n = nonClosing(M, C);
  if (!n.ok) return n.detail;
  const g = seedGrid(C);
  if (g.bad.length) return `${g.bad.length} seed(s) fail, e.g. ${g.bad[0]}`;
  const r = sweep(M);
  const b = [...failing(r).map(show), ...handedOn(r).map((x) => `${x.from}->${x.key} hands on ${x.carried.join(", ")}`),
    ...offRef(r).map((x) => `${show(x)}, not the default's rotor`)];
  return b.length ? `${b.length} path(s) fail, e.g. ${b[0]}` : null;
}
const RETREAT = "D0 * 0.8 ** (retreats % 2 ? (retreats + 1) / 2 : -retreats / 2);";
const MUTANTS = [
  ["the rotor solved before the layout's defaults (the old order)",
    ["solveRotorDiameter(key, next, size,", "solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, size,"], null],
  ["the rotor solved without the reserve (the bare runSizing)",
    ["return runSizingFn(engineInputs(p, customAirfoil));", "return runSizingFn(p);"], null],
  ["the feasible-start search shrinking only (the old retreat)", null, [RETREAT, "D * 0.9;"]],
  ["the search both ways in steps of 0.9", null, [RETREAT, RETREAT.replace("0.8", "0.9")]],
  ["the last layout's defaults handed on (no return to the base design)",
    ["if (prev && q.configType !== key) {", "if (false) {"], null],
  ["every such value returned, the designer's too",
    ["if (was[f] != null && Number(q[f]) === was[f] && DEFAULT_PARAMS[f] != null)", "if (was[f] != null && DEFAULT_PARAMS[f] != null)"], null],
  ["a design that does not close given the last diameter tried",
    ["const D = kept ? solved.propDiam : rotorDiameterFor(key, seed, dflt.nRotors);", "const D = solved?.propDiam ?? rotorDiameterFor(key, seed, dflt.nRotors);"], null],
];
try {
  for (const [name, lsEdit, cfgEdit] of MUTANTS) {
    let why;
    try {
      const { M, C } = await mutantModules(name.replace(/\W+/g, "-").slice(0, 40), lsEdit, cfgEdit);
      why = firstFailure(M, C);
    } catch (e) { why = null; console.log(`          the mutant did not build: ${e.message}`); }
    check(why != null, `mutant caught: ${name}`, why ?? "every check still holds");
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log("");
if (fails) { console.log(`LAYOUT SWITCH GATE FAILED: ${fails}`); process.exit(1); }
console.log("LAYOUT SWITCH GATE PASSED");
