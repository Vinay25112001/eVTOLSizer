/* =====================================================================
   CONVERGENCE SWEEPS GATE — the sweeps are the solver, not a sketch of it
   =====================================================================
   WHY THIS EXISTS. The Convergence tab drew two sweeps that runSizing built
   with its own simplified re-solves (audit F-G02, F-G03, HIGH):
   - the T/W sweep never used the T/W it swept, so every point was the same
     2016.8 kg, 27 % under the converged MTOW beside it, captioned
     "scales as T/W^1.5";
   - the tolerance sweep was a second solver seeded at 2177 kg that
     converged 26.7 % under the KPI;
   - the T/W table applied T/W twice to hover power at sea-level density.

   Both now run the engine itself once per point (src/lib/convergence-sweeps.js).

   WHAT IT PROVES
   1. The engine no longer exports the retired sweeps.
   2. IDENTITY: the row at the current tolerance and the row at the current
      T/W ARE the design on screen (MTOW, iterations, hover power).
   3. The identity can fail: a sweep that ignores its swept variable (the
      F-G02 defect, reproduced as a mutant) fails it.
   4. MECHANISM: T/W moves MTOW only where hover at installed T/W sets the
      motor rating; where another condition sets it, consecutive points are
      the identical design. MTOW never falls as T/W rises.
   5. TOLERANCE: tighter tolerance never takes fewer iterations, and the
      MTOW settles: from 1e-6 down it moves by less than a kilogram. */
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSweeps, sweepJobs, sweepRow, sweepKey, TOL_EXPS, TW_POINTS } from "../src/lib/convergence-sweeps.js";

let fails = 0;
const check = (ok, what, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${detail ? `\n      ${detail}` : ""}`);
  if (!ok) fails++;
};
const size = (p) => runSizing(engineInputs(p, null));

/* Two designs: the app default, and a layout of another family. */
const cases = [{ tag: "app default", params: { ...DEFAULT_PARAMS } }];
{
  const key = "tiltrotor";
  const d = CFG.CONFIG_DEFAULTS[key];
  const p0 = { ...DEFAULT_PARAMS, configType: key, nPropHover: d.nRotors,
    vCruise: d.vCruise_ms ?? DEFAULT_PARAMS.vCruise, tipSpeed: d.tipSpeed_ms ?? DEFAULT_PARAMS.tipSpeed,
    LD: d.LD_target ?? DEFAULT_PARAMS.LD, etaHov: d.etaHov ?? DEFAULT_PARAMS.etaHov };
  cases.push({ tag: key, params: { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam ?? p0.propDiam } });
}

for (const c of cases) {
  c.SR = size(c.params);
  c.sw = runSweeps(size, c.params);
}

/* ── 1 ─────────────────────────────────────────────────────────────── */
check(cases.every((c) => c.SR.tolSweepData === null && c.SR.twSweepData === null),
  "the engine no longer exports its retired simplified sweeps",
  "tolSweepData and twSweepData are null; the tab runs the real solver instead");

/* ── 2. IDENTITY ───────────────────────────────────────────────────── */
const idBad = [];
for (const { tag, params, SR, sw } of cases) {
  const t = sw.tol.find((r) => r.exp === params.convTolExp);
  const w = sw.tw.find((r) => Math.abs(r.tw - params.twRatio) < 1e-9);
  if (!t) idBad.push(`${tag}: current tolerance 1e${params.convTolExp} not in the sweep`);
  else if (t.MTOW !== SR.MTOW || t.R1iters !== SR.itersR1 || t.R2iters !== SR.itersR2)
    idBad.push(`${tag}: tol row ${t.MTOW} kg ${t.R1iters}/${t.R2iters} vs design ${SR.MTOW} kg ${SR.itersR1}/${SR.itersR2}`);
  if (!w) idBad.push(`${tag}: current T/W ${params.twRatio} not in the sweep`);
  else if (w.R2 !== SR.MTOW || w.Phov !== SR.Phov || w.R1 !== SR.MTOW1)
    idBad.push(`${tag}: T/W row ${w.R2} kg ${w.Phov} kW vs design ${SR.MTOW} kg ${SR.Phov} kW`);
}
check(idBad.length === 0,
  "the sweep row at the current tolerance and at the current T/W is the design on screen",
  idBad.length ? idBad.join("; ")
    : cases.map((c) => `${c.tag}: ${c.SR.MTOW} kg, ${c.SR.Phov} kW, ${c.SR.itersR1}+${c.SR.itersR2} iterations`).join("; "));

/* ── 3. the identity can fail ──────────────────────────────────────── */
{
  const { params, SR } = cases[0];
  const blind = (p) => size({ ...p, twRatio: 1.0 });            // the F-G02 defect
  const job = sweepJobs(params).find((j) => j.kind === "tw" && Math.abs(j.value - params.twRatio) < 1e-9);
  const row = sweepRow(job, blind(job.params));
  check(row.R2 !== SR.MTOW,
    "the identity check can fail: a sweep that ignores T/W (the old defect) disagrees with the design",
    `blind sweep at T/W ${params.twRatio}: ${row.R2} kg against the design's ${SR.MTOW} kg (${(100 * (row.R2 / SR.MTOW - 1)).toFixed(2)} %)`);
}

/* ── 4. MECHANISM ──────────────────────────────────────────────────── */
const mechBad = [];
let moved = 0, flat = 0;
for (const { tag, sw } of cases) {
  const rows = sw.tw.filter((r) => !r.failed);
  if (rows.length !== TW_POINTS.length) mechBad.push(`${tag}: ${TW_POINTS.length - rows.length} T/W points failed`);
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (b.R2 < a.R2 - 1e-9) mechBad.push(`${tag}: MTOW falls from ${a.R2} to ${b.R2} as T/W rises ${a.tw}->${b.tw}`);
    const twGoverns = (r) => /installed T\/W/.test(r.motorSizedBy ?? "");
    if (!twGoverns(a) && !twGoverns(b)) {
      flat++;
      if (a.R2 !== b.R2) mechBad.push(`${tag}: T/W ${a.tw}->${b.tw} moved MTOW though "${a.motorSizedBy}" sets the rating`);
    } else if (twGoverns(b)) {
      moved++;
      if (!(b.R2 > a.R2)) mechBad.push(`${tag}: T/W ${a.tw}->${b.tw} sets the rating but MTOW did not rise`);
    }
  }
  if (rows.some((r) => r.R1 !== rows[0].R1)) mechBad.push(`${tag}: Round 1 moved with T/W`);
}
check(mechBad.length === 0 && moved > 0,
  "T/W moves MTOW exactly where hover at installed T/W sets the motor rating, and nowhere else",
  mechBad.length ? mechBad.slice(0, 5).join("; ")
    : `${moved} steps where T/W governs, all rising; ${flat} steps where another condition governs, identical designs; Round 1 never moves`);

/* ── 5. TOLERANCE ──────────────────────────────────────────────────── */
const tolBad = [];
for (const { tag, sw } of cases) {
  const rows = sw.tol;
  if (rows.some((r) => r.failed)) { tolBad.push(`${tag}: a tolerance level failed to size`); continue; }
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].totalIters < rows[i - 1].totalIters)
      tolBad.push(`${tag}: 1e${rows[i].exp} took fewer iterations than 1e${rows[i - 1].exp}`);
  }
  const ref = rows.find((r) => r.exp === -10).MTOW;
  for (const r of rows.filter((r) => r.exp <= -6)) {
    if (Math.abs(r.MTOW - ref) >= 1) tolBad.push(`${tag}: 1e${r.exp} is ${(r.MTOW - ref).toFixed(3)} kg from 1e-10`);
  }
}
check(tolBad.length === 0,
  "tighter tolerance never takes fewer iterations, and from 1e-6 down MTOW moves by less than 1 kg",
  tolBad.length ? tolBad.slice(0, 5).join("; ")
    : cases.map((c) => `${c.tag}: ${c.sw.tol[0].totalIters} -> ${c.sw.tol[c.sw.tol.length - 1].totalIters} iterations, `
      + `1e-1 is ${(c.sw.tol[0].MTOW - c.sw.tol[c.sw.tol.length - 1].MTOW).toFixed(2)} kg off`).join("; "));

/* The sweep key ignores exactly the two swept inputs. */
const k0 = sweepKey(DEFAULT_PARAMS);
check(sweepKey({ ...DEFAULT_PARAMS, twRatio: 1.45, convTolExp: -3 }) === k0
  && sweepKey({ ...DEFAULT_PARAMS, payload: DEFAULT_PARAMS.payload + 1 }) !== k0,
  "moving the tolerance or T/W slider keeps the sweep; changing any other input marks it stale",
  `${TOL_EXPS.length + TW_POINTS.length} runs per sweep`);

console.log("");
if (fails) { console.log(`CONVERGENCE SWEEPS GATE FAILED: ${fails}`); process.exit(1); }
console.log("CONVERGENCE SWEEPS GATE PASSED");
