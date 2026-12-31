/* =====================================================================
   WING LATTICE GATE (CHG-105, WT-4 part 1)
   =====================================================================
   The Wing & Aero tab puts the sized wing on a vortex lattice
   (src/engine/vlm/lattice.js, NASA TN D-6142's method) and sets its
   lift-curve slope, span efficiency, aerodynamic centre and spanwise
   centre of lift beside the sizer's (src/lib/wing-lattice.js,
   src/panels/WingLatticePanel.jsx). This gate holds:

   1. TN D-6142 SAMPLE CASE 5 (configuration 15, a cropped double delta
      at Mach 0.54, 61 horseshoes on the half; report pp. 87-90): every
      lift-curve slope, the centres of lift, the additional span loading,
      the areas and aspect ratios, each equal to the printed figure when
      rounded to its printed digits; every panel's quarter- and
      three-quarter-chord x and the first three rows' bound-vortex sweeps
      to the printed digit or, where the report's single-precision
      arithmetic rounded the other way, within one unit of it.
   2. THE LATTICE ITSELF: the half solved with mirror images equals the
      whole wing solved panel by panel; the Prandtl-Glauert rule as TN
      D-6142 states it (x stretched by 1/beta, slope divided by beta);
      the far-field span efficiency on loadings with known answers, never
      above 1 on a lattice, and the plain Trefftz sum closing on it; the
      linear solver's pivoting.
   3. CONVERGENCE on the sized wing: each number moves about half as much
      when the rows are doubled (first order), so 2 v(80) - v(40) is the
      value; it agrees with 2 v(160) - v(80).
   4. THE SIZED WING: the lattice's wing has the sizing's area, span,
      taper, leading-edge sweep, aerodynamic centre and Mach number;
      Schrenk's centre of lift against a numerical integral of the wing
      box's own loading; the default design's figures pinned; every
      winged layout; the refusals (no wing, Mach 0.7 and above).
   5. THE TAB, rendered: the panel under the planform, its four rows
      printing exactly what lib/wing-lattice.js gives, in SI and in
      imperial, the sentence that reads the span efficiencies, and the
      two refusals.
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { solveLattice, latticeForces, spanEfficiency, spanEfficiencyMidpoint, horseshoeVelocity, solveLinear } from "../src/engine/vlm/lattice.js";
import { LATTICE_ROWS, LATTICE_CHORDWISE, LATTICE_MACH_LIMIT, ELLIPSE_YCP, cosineRows, sizedWingOf, latticeOf, schrenkLoad, schrenkYcp, wingLattice } from "../src/lib/wing-lattice.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const r5 = (v) => Number(v.toFixed(5));
const DEG = 180 / Math.PI;

/* ── 1. TN D-6142 sample case 5 ──────────────────────────────────────── */
console.log("\n1. TN D-6142 SAMPLE CASE 5 — configuration 15, Mach 0.54, 61 horseshoes (report pp. 87-90)");
/* The planform's break points as the report prints them (x forward, y to the left, negative), as straight edges over the
   span stations between them: [y from, y to, x there, x here]. */
const TN_LE = [[0, 0.975, 33.325, 25.905], [0.975, 8.03, 18.105, -6.445], [8.03, 9.75, -6.445, -10.795], [9.75, 11.412, -10.795, -14.345]];
const TN_TE = [[0, 0.975, -12.425, -12.425], [0.975, 2.675, -10.445, -10.545], [2.675, 4.275, -10.545, -11.095], [4.275, 5.85, -11.095, -12.095],
  [5.85, 8.03, -12.095, -13.655], [8.03, 9.75, -13.655, -14.745], [9.75, 11.412, -14.745, -15.725]];
const TN_EDGES = [0, 0.975, 2.675, 4.275, 5.85, 8.03, 9.75, 11.412], TN_NC = [13, 9, 9, 9, 9, 8, 4];
const TN = { mach: 0.54, S: 320.688, b2: 11.412, cref: 19.155, trueArea: 355.25921, cAvg: 15.56516, refAR: 1.62443, trueAR: 1.46635,
  CLa: 1.79879, CLaDeg: 0.03139, ycp: -0.42796, cmcl: -0.04886,
  sl: [0.51290, 0.77406, 0.97483, 1.11361, 1.20656, 1.26534, 1.30004], eta: [-0.92718, -0.77900, -0.60813, -0.44361, -0.30450, -0.15992, -0.04272] };
/* The panel table, tip row first as printed: X C/4 and X 3C/4 of each horseshoe, LE to TE, and the first three rows'
   bound-vortex sweep angles (degrees; in the planform stretched by Prandtl-Glauert, as the report prints them). Row 3's
   second sweep is 74.79083: its third decimal is printed in a glyph that a coarse image of the page shows as 5, and the
   page rendered at 4x shows as the font's 9. */
const TN_ROWS = [
  { Y: -10.581, c4: [-12.73656, -13.40281, -14.06906, -14.73531], c34: [-13.06969, -13.73594, -14.40219, -15.06844], sweep: [67.57331, 63.01251, 56.38671, 46.26214] },
  { Y: -8.89, c4: [-8.79437, -9.49187, -10.18937, -10.88687, -11.58437, -12.28187, -12.97937, -13.67687],
    c34: [-9.14312, -9.84062, -10.53812, -11.23562, -11.93312, -12.63062, -13.32812, -14.02562], sweep: [71.18206, 69.34685, 67.13605, 64.43039, 61.06008, 56.78056, 51.24028, 43.95147] },
  { Y: -6.94, c4: [-2.93599, -4.07188, -5.20776, -6.34365, -7.47954, -8.61542, -9.75131, -10.88720, -12.02308],
    c34: [-3.50393, -4.63982, -5.77571, -6.91159, -8.04748, -9.18337, -10.31925, -11.45514, -12.59103],
    sweep: [76.10788, 74.79083, 73.20581, 71.26512, 68.84035, 65.73761, 61.65515, 56.11167, 48.33861] },
  { Y: -5.0625, c4: [3.45141, 1.73182, 0.01223, -1.70736, -3.42695, -5.14654, -6.86613, -8.58572, -10.30531],
    c34: [2.59162, 0.87203, -0.84756, -2.56715, -4.28674, -6.00633, -7.72592, -9.44551, -11.16510] },
  { Y: -3.475, c4: [8.84368, 6.59640, 4.34912, 2.10184, -0.14543, -2.39271, -4.63999, -6.88726, -9.13454],
    c34: [7.72004, 5.47276, 3.22548, 0.97821, -1.26907, -3.51635, -5.76363, -8.01090, -10.25818] },
  { Y: -1.825, c4: [14.43489, 11.58576, 8.73663, 5.88750, 3.03837, 0.18924, -2.65989, -5.50902, -8.35815],
    c34: [13.01032, 10.16119, 7.31206, 4.46293, 1.61380, -1.23533, -4.08446, -6.93359, -9.78272] },
  { Y: -0.4875, c4: [28.80654, 25.57269, 22.33885, 19.10500, 15.87115, 12.63731, 9.40346, 6.16962, 2.93577, -0.29808, -3.53192, -6.76577, -9.99962],
    c34: [27.18962, 23.95577, 20.72192, 17.48808, 14.25423, 11.02038, 7.78654, 4.55269, 1.31885, -1.91500, -5.14885, -8.38269, -11.61654] },
];
const seg = (T, ym) => T.find((t) => ym > t[0] && ym < t[1]), lin = (t, y) => t[2] + (t[3] - t[2]) * (y - t[0]) / (t[1] - t[0]);
/* x aft = -x of the report; each row's edges are the straight edges that run through its middle */
const tnEdgeX = (y, f, row) => { const ym = (row.ya + row.yb) / 2, xl = lin(seg(TN_LE, ym), y), xt = lin(seg(TN_TE, ym), y); return -(xl + f * (xt - xl)); };
const tnRows = TN_NC.map((nc, i) => ({ ya: TN_EDGES[i], yb: TN_EDGES[i + 1], nc }));
const tnSol = solveLattice({ rows: tnRows, edgeX: tnEdgeX, mach: TN.mach }), tnF = latticeForces(tnSol, { S: TN.S, b2: TN.b2 });
{
  const byRow = TN_ROWS.map((_, r) => tnSol.panels.filter((p) => p.row === TN_ROWS.length - 1 - r));
  check("61 horseshoes on the half, in seven rows of 4, 8, 9, 9, 9, 9 and 13 from the tip, each row centred where the report prints it",
    tnSol.panels.length === 61 && byRow.every((ps, r) => ps.length === TN_ROWS[r].c4.length && r5(-(ps[0].ya + ps[0].yb) / 2) === TN_ROWS[r].Y), `${tnSol.panels.length} horseshoes`);
  /* a figure that is not the printed one when rounded must be a tie: exactly half a unit of the fifth decimal from it */
  let same = 0, ties = 0, other = 0;
  const tally = (v, printed) => { if (r5(v) === printed) same++; else if (Math.abs(Math.abs(v - printed) * 1e5 - 0.5) < 1e-6) ties++; else other++; };
  byRow.forEach((ps, r) => ps.forEach((p, k) => { tally(-(p.xa + p.xb) / 2, TN_ROWS[r].c4[k]); tally(-p.C[0], TN_ROWS[r].c34[k]); }));
  check("every horseshoe's bound vortex (X C/4) and control point (X 3C/4) where the report puts it: 114 of 122 to the printed five decimals, and the other 8 exactly on a half unit, which the report rounded down",
    same === 114 && ties === 8 && other === 0, `${same} equal, ${ties} on a half unit, ${other} other`);
  let sw = 0, near = 0, n = 0;
  byRow.forEach((ps, r) => (TN_ROWS[r].sweep ?? []).forEach((s, k) => { n++; const p = ps[k], v = Math.atan((p.B[0] - p.A[0]) / (p.B[1] - p.A[1])) * DEG;
    if (r5(v) === s) sw++; else if (Math.abs(v - s) < 1e-5) near++; }));
  check("the bound vortices' sweep angles of the three tip rows, in the planform stretched by Prandtl-Glauert as the report prints them: 20 of 21 to five decimals, the other within one unit of the fifth",
    n === 21 && sw === 20 && near === 1, `${sw} equal, ${near} within one unit, of ${n}`);
  const half = tnRows.reduce((s, r) => s + (r.yb - r.ya) * (lin(seg(TN_LE, (r.ya + r.yb) / 2), r.ya) + lin(seg(TN_LE, (r.ya + r.yb) / 2), r.yb)
    - lin(seg(TN_TE, (r.ya + r.yb) / 2), r.ya) - lin(seg(TN_TE, (r.ya + r.yb) / 2), r.yb)) / 2, 0);
  const span = 2 * TN.b2, area = 2 * half;
  check("the planform as built: true area 355.25921, mean chord 15.56516, aspect ratio 1.62443 on the reference area and 1.46635 on the true",
    r5(area) === TN.trueArea && r5(area / span) === TN.cAvg && r5(span * span / TN.S) === TN.refAR && r5(span * span / area) === TN.trueAR, `true area ${area.toFixed(6)}`);
  check("lift-curve slope 1.79879 per radian, 0.03139 per degree, on the reference area 320.688",
    r5(tnF.CLa) === TN.CLa && r5(tnF.CLa / DEG) === TN.CLaDeg, `${tnF.CLa.toFixed(8)} per radian`);
  check("spanwise centre of lift -0.42796 of the semi-span (left half, as printed) and CM/CL -0.04886 on the reference chord 19.155 about the report's origin",
    r5(-tnF.ycp / TN.b2) === TN.ycp && r5(-tnF.xcp / TN.cref) === TN.cmcl, `ycp ${(tnF.ycp / TN.b2).toFixed(8)}, x of the centre ${tnF.xcp.toFixed(6)}`);
  const sl = tnF.spanLoad.map((s) => r5(s.sl)).reverse(), eta = tnF.spanLoad.map((s) => r5(-s.y / TN.b2)).reverse();
  check("the additional span loading c cl / (c_av CL), all seven rows, at the seven printed 2y/b, each to five decimals",
    JSON.stringify(sl) === JSON.stringify(TN.sl) && JSON.stringify(eta) === JSON.stringify(TN.eta), `SL ${sl.join(" ")}`);
}

/* ── 2. The lattice itself ───────────────────────────────────────────── */
console.log("\n2. THE LATTICE: mirror images, Prandtl-Glauert, far field, solver");
{
  /* the whole wing solved panel by panel, no images, against the half solved with them */
  const fullSolve = (rows, edgeX, mach) => {
    const beta = Math.sqrt(1 - mach * mach), P = [];
    for (const side of [1, -1]) rows.forEach((row) => { for (let k = 0; k < row.nc; k++) {
      const f1 = (k + 0.25) / row.nc, f3 = (k + 0.75) / row.nc, pt = (y, f) => [edgeX(y, f, row), side * y * beta, 0];
      const a = pt(row.ya, f1), b = pt(row.yb, f1), ca = pt(row.ya, f3), cb = pt(row.yb, f3);
      // a horseshoe's bound vortex runs left to right (-y to +y) on both halves
      P.push(side > 0 ? { A: a, B: b, C: [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, 0] } : { A: b, B: a, C: [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, 0] });
    } });
    return solveLinear(P.map((p) => P.map((q) => horseshoeVelocity(p.C, q.A, q.B)[2])), P.map(() => -1));
  };
  const g = fullSolve(tnRows, tnEdgeX, TN.mach), n = tnSol.panels.length;
  const worst = Math.max(...tnSol.panels.map((p, j) => Math.max(rel(g[j], p.g), rel(g[n + j], p.g))));
  check("the half solved with mirror images gives the same circulations as the whole wing (122 horseshoes) solved without them, on both halves",
    worst < 1e-10, `largest relative difference ${worst.toExponential(2)}`);
  /* Prandtl-Glauert as TN D-6142 states it: the wing at Mach M is the incompressible wing with x stretched by 1/beta,
     its slope divided by beta */
  const beta = Math.sqrt(1 - TN.mach ** 2), stretched = solveLattice({ rows: tnRows, edgeX: (y, f, row) => tnEdgeX(y, f, row) / beta, mach: 0 });
  const slope0 = latticeForces(stretched, { S: TN.S / beta, b2: TN.b2 }).CLa / beta;
  check("Prandtl-Glauert: the slope at Mach 0.54 equals the incompressible slope of the wing stretched in x by 1/beta (on its own area), divided by beta",
    rel(slope0, tnF.CLa) < 1e-12 && rel(latticeForces(solveLattice({ rows: tnRows, edgeX: tnEdgeX, mach: 0 }), { S: TN.S, b2: TN.b2 }).CLa, tnF.CLa) > 0.01,
    `${slope0.toFixed(10)} against ${tnF.CLa.toFixed(10)}; at Mach 0 the slope is ${latticeForces(solveLattice({ rows: tnRows, edgeX: tnEdgeX, mach: 0 }), { S: TN.S, b2: TN.b2 }).CLa.toFixed(5)}`);
  /* the far-field fit on loadings with known answers: an ellipse gives 1, a1 = 1 with a3 = 0.2 gives 1 / (1 + 3 (0.2)^2) */
  const fake = (gam, nRows) => ({ strips: cosineRows(1, nRows, 1).map((r) => {
    const m = 400, h = (r.yb - r.ya) / m; let s = 0;
    for (let i = 0; i < m; i++) s += gam(r.ya + (i + 0.5) * h) * h;          // the row's average circulation
    return { ya: r.ya, yb: r.yb, G: s / (r.yb - r.ya) };
  }) });
  const ellipse = spanEfficiency(fake((y) => Math.sqrt(1 - y * y), 40), 1).e;
  const two = spanEfficiency(fake((y) => { const t = Math.acos(y); return Math.sin(t) + 0.2 * Math.sin(3 * t); }, 40), 1).e;
  check("the far-field fit: an elliptic loading gives a span efficiency of 1 and a1 = 1, a3 = 0.2 gives 1 / 1.12 = 0.89286",
    Math.abs(ellipse - 1) < 1e-5 && Math.abs(two - 1 / 1.12) < 1e-5, `ellipse ${ellipse.toFixed(7)}, two terms ${two.toFixed(7)}`);
  /* on lattices: never above 1, the elliptic wing near 1, and the plain Trefftz sum closing on the fit as the rows double */
  const wingOf = (chord, xLE, b2 = 3, mach = 0) => ({ S: 2 * integrate(chord, b2), b2, chord, xLE, mach });
  const rect = wingOf(() => 1, () => 0), tapered = wingOf((y) => 1 - 0.55 * y / 3, (y) => 0.3 * y), delta = wingOf((y) => 3 * (1 - y / 3) + 1e-9, (y) => 3 * y / 3, 3);
  const ell = wingOf((y) => Math.sqrt(Math.max(1e-12, 1 - (y / 3) ** 2)), (y) => 0.25 * (1 - Math.sqrt(Math.max(0, 1 - (y / 3) ** 2))));
  const es = [rect, tapered, delta, ell].map((w) => latticeOf(w, 40).e), eEll = latticeOf(ell, 80).e;
  const gap = [20, 40, 80].map((n) => { const L = latticeOf(rect, n); return Math.abs(spanEfficiencyMidpoint(L.sol, rect.b2) - L.e); });
  check("on a lattice the span efficiency never exceeds 1 (rectangle, taper, delta, ellipse), the elliptic wing comes within 0.2 % of 1, and the plain Trefftz sum closes on the fit as the rows double",
    es.every((e) => e > 0.5 && e <= 1) && eEll > 0.998 && gap[1] < gap[0] && gap[2] < gap[1] && gap[2] < 0.01,
    `e ${es.map((e) => e.toFixed(5)).join(", ")}; ellipse at 80 rows ${eEll.toFixed(5)}; Trefftz-sum gap ${gap.map((v) => v.toFixed(5)).join(", ")}`);
  const piv = solveLinear([[0, 2], [3, 1]], [4, 5]);
  check("the linear solver pivots: a zero on the diagonal is solved, a singular matrix answers null",
    piv != null && Math.abs(piv[0] - 1) < 1e-15 && Math.abs(piv[1] - 2) < 1e-15 && solveLinear([[1, 2], [2, 4]], [1, 2]) === null, JSON.stringify(piv));
}
function integrate(f, b2, m = 2000) { const h = b2 / m; let s = 0; for (let i = 0; i < m; i++) s += f((i + 0.5) * h) * h; return s; }

/* ── 3. Convergence on the sized wing ────────────────────────────────── */
console.log("\n3. CONVERGENCE on the default design's wing");
const SR = runSizing(engineInputs({ ...DEFAULT_PARAMS }, null)), WING = sizedWingOf(SR);
{
  const L = [20, 40, 80, 160].map((n) => latticeOf(WING, n));
  const keys = ["CLa", "e", "ycp", "xac"], ratio = {}, rich = {};
  for (const k of keys) {
    const d = [L[1][k] - L[0][k], L[2][k] - L[1][k], L[3][k] - L[2][k]];
    ratio[k] = [d[0] / d[1], d[1] / d[2]];
    rich[k] = [2 * L[2][k] - L[1][k], 2 * L[3][k] - L[2][k]];
  }
  check("first order: from 20 to 40, 40 to 80 and 80 to 160 rows each number moves 1.7 to 2.3 times less at each doubling",
    keys.every((k) => ratio[k].every((r) => r > 1.7 && r < 2.3)), keys.map((k) => `${k} ${ratio[k].map((r) => r.toFixed(2)).join("/")}`).join("; "));
  check("so 2 v(80) - v(40) is the value: it agrees with 2 v(160) - v(80) within 0.05 % (centres within 0.0005 of the semi-span and of the chord)",
    rel(rich.CLa[0], rich.CLa[1]) < 5e-4 && rel(rich.e[0], rich.e[1]) < 5e-4 && Math.abs(rich.ycp[0] - rich.ycp[1]) < 5e-4 && Math.abs(rich.xac[0] - rich.xac[1]) / WING.MAC < 5e-4,
    keys.map((k) => `${k} ${rich[k].map((v) => v.toFixed(5)).join(" / ")}`).join("; "));
  const W = wingLattice(SR);
  check("the page's lattice: 40 and 80 cosine rows of 4 panels (160 and 320 horseshoes on the half), value 2 v(80) - v(40), change v(80) - v(40)",
    JSON.stringify(LATTICE_ROWS) === "[40,80]" && LATTICE_CHORDWISE === 4 && W.coarse.panels === 160 && W.fine.panels === 320
    && keys.every((k) => W.best[k] === 2 * W.fine[k] - W.coarse[k] && W.change[k] === W.fine[k] - W.coarse[k] && W.fine[k] === L[2][k]));
  const R = cosineRows(5, 40, 4), w = R.map((r) => r.yb - r.ya);
  check("cosine rows: edges y = (b/2) sin(i pi / 2N) from the root to the tip exactly, narrowing outward, the tip row about 1/60 of the root row's width at N = 40",
    R.length === 40 && R[0].ya === 0 && R[39].yb === 5 && R.every((r, i) => r.nc === 4 && (i === 0 || r.ya === R[i - 1].yb)) && w.every((v, i) => i === 0 || v < w[i - 1])
    && Math.abs(R[20].ya - 5 * Math.sin(Math.PI / 4)) < 1e-12 && w[39] / w[0] > 1 / 70 && w[39] / w[0] < 1 / 50, `tip/root width ${(w[39] / w[0]).toFixed(4)}`);
}

/* ── 4. The sized wing ───────────────────────────────────────────────── */
console.log("\n4. THE SIZED WING: geometry, Schrenk, the default design, every layout, refusals");
{
  const S2 = 2 * integrate(WING.chord, WING.b2), tanLE = (WING.xLE(WING.b2) - WING.xLE(0)) / WING.b2;
  check("the lattice's wing is the sizing's: its area and span exactly, its taper the ratio of SR's chords (rounded to the millimetre), so the chords within 1 mm and the leading-edge sweep within 0.01 deg of SR's, a straight trailing edge, the cruise Mach number",
    rel(S2, SR.Swing) < 1e-9 && WING.b2 * 2 === SR.bWing && rel(WING.ct / WING.cr, SR.Ct_ / SR.Cr_) < 1e-12 && Math.abs(WING.cr - SR.Cr_) < 1e-3 && Math.abs(WING.ct - SR.Ct_) < 1e-3
    && [0, 0.3, 0.7, 1].every((f) => Math.abs(WING.xLE(f * WING.b2) + WING.chord(f * WING.b2) - WING.cr) < 1e-12)
    && Math.abs(Math.atan(tanLE) * DEG - SR.sweep) < 0.01 && WING.mach === SR.Mach && SR.Mach > 0.1,
    `area ${S2.toFixed(6)} vs ${SR.Swing}; chords ${WING.cr.toFixed(4)}, ${WING.ct.toFixed(4)} vs ${SR.Cr_}, ${SR.Ct_}; sweep ${(Math.atan(tanLE) * DEG).toFixed(4)} vs ${SR.sweep}; Mach ${WING.mach}`);
  check("the sizer's aerodynamic centre, a quarter of the mean aerodynamic chord, sits on this wing: x_LE at the MAC's station plus MAC/4 is SR.Xac",
    Math.abs(WING.xLE(SR.Ymac) + SR.MAC / 4 - SR.Xac) < 2e-3 && Math.abs(WING.chord(SR.Ymac) - SR.MAC) < 2e-3, `${(WING.xLE(SR.Ymac) + SR.MAC / 4).toFixed(4)} m vs ${SR.Xac} m`);
  /* Schrenk as the wing box has it (engine/wingbox.js): l(y) = (c(y) + c_ell(y)) / 2 (L / S), c_ell = 4 S / (pi b) sqrt(1 - (2y/b)^2) */
  const box = readFileSync(join(ROOT, "src/engine/wingbox.js"), "utf8");
  const boxLoad = (y) => { const b = 2 * WING.b2; return 0.5 * (WING.chord(y) + (4 * WING.S / (Math.PI * b)) * Math.sqrt(Math.max(0, 1 - (2 * y / b) ** 2))); };
  const m0 = integrate(boxLoad, WING.b2, 20000), m1 = integrate((y) => y * boxLoad(y), WING.b2, 20000);
  check("Schrenk's loading is the wing box's (its formula as engine/wingbox.js writes it), and its centre of lift, half the planform's (1 + 2 taper) / (3 (1 + taper)) and half the ellipse's 4 / (3 pi), is the integral's",
    /const cEll = \(y\) => \(4 \* S \/ \(Math\.PI \* b\)\) \* Math\.sqrt\(Math\.max\(0, 1 - \(2 \* y \/ b\) \*\* 2\)\);/.test(box) && /const load = \(y\) => 0\.5 \* \(chord\(y\) \+ cEll\(y\)\) \* \(Lult \/ S\);/.test(box)
    && [0, 0.4, 0.8, 0.99].every((f) => rel(schrenkLoad(WING, f * WING.b2), boxLoad(f * WING.b2) / (WING.S / (2 * WING.b2))) < 1e-12)
    && Math.abs(schrenkYcp(WING) - m1 / m0 / WING.b2) < 1e-7 && Math.abs(ELLIPSE_YCP - 4 / (3 * Math.PI)) < 1e-15 && rel(m0 * 2, WING.S) < 1e-6,
    `${schrenkYcp(WING).toFixed(7)} against the integral ${(m1 / m0 / WING.b2).toFixed(7)}`);
  const W = wingLattice(SR), C = Object.fromEntries(W.compare.map((r) => [r.key, r]));
  const pin = { CLa: 4.94414, e: 0.99482, xac: 0.81408, ycp: 0.42946 };
  check("the default design, pinned: lattice slope 4.9441 per radian, span efficiency 0.9948, aerodynamic centre 0.8141 m, centre of lift 0.4295 of the semi-span",
    W.status === "ok" && Object.entries(pin).every(([k, v]) => Math.abs(W.best[k] - v) < 2e-5), Object.keys(pin).map((k) => `${k} ${W.best[k].toFixed(6)}`).join(", "));
  check("against the sizer: its slope (Raymer 12.6) 1.9 % above the lattice's, Howe's Oswald factor 16.8 % below, its aerodynamic centre 0.7 % MAC aft, Schrenk's centre of lift 0.3 % outboard",
    C.CLa.sizer === SR.CLaW && C.e.sizer === SR.eOswPlain && C.xac.sizer === SR.Xac && C.ycp.sizer === schrenkYcp(WING)
    && C.CLa.diff.toFixed(3) === "0.019" && C.e.diff.toFixed(3) === "-0.168" && (100 * C.xac.diff).toFixed(1) === "0.7" && (100 * C.ycp.diff).toFixed(1) === "0.3"
    && C.xac.diff === (SR.Xac - W.best.xac) / SR.MAC && C.e.diff === SR.eOswPlain / W.best.e - 1,
    W.compare.map((r) => `${r.key} ${(100 * r.diff).toFixed(2)} ${r.unit}`).join(", "));
  /* CHG-137 fits the default with winglets, so its SR.eOsw (0.9449) carries their gain; the lattice is the planar
     wing, so the row sets it against the plain wing's Howe factor, SR.eOswPlain (0.8278), as its text says. */
  check("the default flies winglets, so its e is not Howe's: the span-efficiency row reads the plain wing's Howe factor (SR.eOswPlain), not the winglet aircraft's SR.eOsw",
    !!SR.winglets && SR.eOsw > SR.eOswPlain + 0.05 && C.e.sizer === SR.eOswPlain && C.e.sizerFrom.includes("SR.eOswPlain"),
    `eOsw ${SR.eOsw}, eOswPlain ${SR.eOswPlain}, row ${C.e.sizer}`);
  const before = JSON.stringify(SR);
  wingLattice(SR);
  check("it changes nothing: the sizing result is the same after the lattice has run", JSON.stringify(SR) === before);
  const layouts = ["lift_cruise", "tiltrotor", "tiltwing", "hybrid"].map((ct) => [ct, runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: ct }, null))]);
  const res = layouts.map(([ct, sr]) => [ct, wingLattice(sr)]);
  check("every winged layout: solved, finite, span efficiency at most 1, Howe's Oswald factor below it",
    res.every(([, r]) => r.status === "ok" && r.compare.every((c) => Number.isFinite(c.lattice) && Number.isFinite(c.diff)) && r.best.e <= 1 && r.compare.find((c) => c.key === "e").diff < 0),
    res.map(([ct, r]) => `${ct} CLa ${r.best?.CLa.toFixed(3)} e ${r.best?.e.toFixed(4)}`).join("; "));
  const mc = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null));
  check("refused: a layout with no wing, and a cruise Mach number of 0.7 or more (0.6999 is run)",
    wingLattice(mc).status === "no-wing" && sizedWingOf(mc) === null && wingLattice(null).status === "no-wing" && LATTICE_MACH_LIMIT === 0.7
    && wingLattice({ ...SR, Mach: 0.7 }).status === "mach" && wingLattice({ ...SR, Mach: 0.85 }).status === "mach" && wingLattice({ ...SR, Mach: 0.6999 }).status === "ok"
    && wingLattice({ ...SR, Mach: undefined }).status === "ok");
}

/* ── 5. The tab, rendered ────────────────────────────────────────────── */
console.log("\n5. THE TAB, rendered: Wing & Aero with the lattice panel");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".wing-lattice-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  writeFileSync(entry, `export { WingAeroTab } from ${at("src/tabs/WingAeroTab.jsx")};\nexport { WingLatticePanel } from ${at("src/panels/WingLatticePanel.jsx")};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const M = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const noop = () => {}, SI = makeUnits(false), IMP = makeUnits(true);
  const tab = (U) => renderToStaticMarkup(React.createElement(M.WingAeroTab, { SR, params: { ...DEFAULT_PARAMS }, U, TTP: {}, tab: 2, customAFData: null, customAFError: null,
    customAirfoilInput: "", setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
  const panel = (sr, U = SI) => renderToStaticMarkup(React.createElement(M.WingLatticePanel, { SR: sr, U }));
  const html = tab(SI), W = wingLattice(SR);
  const row = (h, k) => text((new RegExp(`<tr data-wl-row="${k}">([\\s\\S]*?)</tr>`).exec(h) ?? [])[1] ?? "");
  const sgn = (v, d) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
  check("the panel is on the Wing & Aero tab, under the planform", html.indexOf("Wing on a Vortex Lattice") > html.indexOf("Wing Planform — Top View") && html.indexOf("Wing Planform — Top View") > 0
    && (html.match(/data-wl="panel"/g) || []).length === 1);
  const C = Object.fromEntries(W.compare.map((r) => [r.key, r]));
  const want = {
    CLa: `Lift-curve slope, per radian ${C.CLa.lattice.toFixed(3)} ${C.CLa.sizer.toFixed(3)} ${sgn(100 * C.CLa.diff, 1)} %`,
    e: `Span efficiency ${C.e.lattice.toFixed(3)} ${C.e.sizer.toFixed(3)} ${sgn(100 * C.e.diff, 1)} %`,
    xac: `Aerodynamic centre, aft of the root leading edge ${SI.len(C.xac.lattice)} ${SI.lenU} ${SI.len(C.xac.sizer)} ${SI.lenU} ${sgn(100 * C.xac.diff, 1)} % MAC`,
    ycp: `Spanwise centre of lift, fraction of the semi-span ${C.ycp.lattice.toFixed(3)} ${C.ycp.sizer.toFixed(3)} ${sgn(100 * C.ycp.diff, 1)} %`,
  };
  check("its four rows print what lib/wing-lattice.js gives: 4.944 against 5.040 (+1.9 %), 0.995 against 0.828 (−16.8 %), the centres, each with where the sizer's value comes from",
    Object.entries(want).every(([k, v]) => row(html, k).startsWith(v)) && row(html, "CLa").includes("Raymer eq. 12.6") && row(html, "e").includes("Howe's Oswald factor")
    && row(html, "ycp").includes("Schrenk's loading") && want.CLa.includes("4.944 5.040 +1.9 %") && want.e.includes("0.995 0.828 −16.8 %"),
    Object.keys(want).map((k) => row(html, k).slice(0, 70)).join(" | "));
  const imp = tab(IMP);
  check("in imperial the aerodynamic centre is in feet, and the other rows are as in SI",
    IMP.lenU !== SI.lenU && row(imp, "xac").includes(`${IMP.len(C.xac.lattice)} ${IMP.lenU} ${IMP.len(C.xac.sizer)} ${IMP.lenU}`) && !row(imp, "xac").includes(` ${SI.lenU} `)
    && row(imp, "CLa") === row(html, "CLa") && row(imp, "e") === row(html, "e"), row(imp, "xac").slice(0, 70));
  const t = text(html), reading = text((/data-wl="reading">([\s\S]*?)<\/div>/.exec(html) ?? [])[1] ?? "");
  const flipped = text((/data-wl="reading">([\s\S]*?)<\/div>/.exec(panel({ ...SR, eOsw: 1, eOswPlain: 1 })) ?? [])[1] ?? "");
  check("the sentence under the table reads the span efficiencies the right way round, and says so the other way when Howe's factor is not below",
    reading.startsWith("Howe's Oswald factor is below the lattice's span efficiency, as it should be") && reading.includes(`Schrenk's puts it ${sgn(100 * C.ycp.diff, 1)} % from the lattice's.`)
    && flipped.startsWith("Howe's Oswald factor is not below the lattice's span efficiency, which it should be"), reading.slice(0, 90));
  check("the notes say what the lattice is (80 and 40 rows, 4 panels, 320 horseshoes, the moves from 40 to 80 rows), the method and source, the case-5 match, and what is left out",
    t.includes("The lattice: 80 rows on each half, closer together at the tip, with 4 panels in each, one horseshoe vortex to a panel (320 on each half); solved again with 40 rows.")
    && t.includes(`From 40 to 80 rows the lift-curve slope moved ${sgn((100 * W.change.CLa) / W.fine.CLa, 2)} %`)
    && t.includes("NASA TN D-6142 (Margason and Lamar, 1971)")
    && t.includes("sample case 5, a cropped double delta at Mach 0.54: its lift-curve slope, centres of lift and span loading to every printed digit (validation/wing-lattice.mjs)")
    && t.includes("Left out: thickness, camber, twist, viscosity, stall, and the fuselage, nacelles and rotors.") && t.includes("It changes nothing in the design.")
    && html.includes('data-wl="chart"') && !/\b(NaN|undefined|Infinity)\b/.test(t));
  const mcSR = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null));
  const none = text(panel(mcSR)), fast = text(panel({ ...SR, Mach: 0.72 }));
  check("refusals on the page: no wing says so, Mach 0.72 says why the lattice is not run, and neither prints a table",
    none.includes("This configuration has no wing, so there is no wing to put on a lattice.") && !panel(mcSR).includes("data-wl-row")
    && fast.includes("The cruise Mach number is 0.72. The lattice is not run at Mach 0.7 or above") && !panel({ ...SR, Mach: 0.72 }).includes("data-wl-row"));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("WING LATTICE GATE FAILED"); process.exit(1); }
console.log("WING LATTICE GATE PASSED");
