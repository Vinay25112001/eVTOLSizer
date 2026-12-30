/* =====================================================================
   THE C-GRID ROUND ANY AIRFOIL, VERIFIED (CHG-125)
   =====================================================================
   src/engine/rans/cgrid.js builds the structured C-grid the 2-D RANS
   solver (rans2d.js, CHG-124) is run on, round any outline. This gate
   checks it in five ways:

   1. THE POINT DISTRIBUTIONS (Vinokur, NASA CR-3313):
      - each branch of the two-sided and one-sided functions has the end
        slopes asked for;
      - the cancellation-free forms equal the report's printed ones;
      - the discrete distributions have the first and last intervals asked
        for, to 1e-10, and rise monotonically.
   2. THE OUTLINE. A blunt edge is closed half way from each side by a
      wedge that leaves the leading edge where it was. An edge thicker than
      1 % of the chord is refused.
   3. THE GRID ROUND THE TMR'S NACA 0012 (the formula of its grids):
      - the TMR's layout and size;
      - the surface points on the formula;
      - the surface and wake spacings asked for;
      - the wake cut mirrored, as cgridBC finds it;
      - the first spacing exact and along the wall normal;
      - no folded cell, and the far field at 500 chords;
      - the same grid, to round-off, from the outline turned, scaled and
        moved.
   4. THE FLOW ON IT. The solver on this grid against the same solver on
      the TMR's own 225 x 65 grid, at the TMR's case (10 degrees, Re 6e6).
      Two grids of one size and layout, so what is left is the grid
      generator's.
   5. THE UIUC SET. Every file the reader takes gets a grid without a
      folded cell or is refused with its reason, and the grids are held to
      the wall-angle bounds. Two sections the TMR grid does not resemble
      (S1223, a sharp cusp; the NACA 4412, its edge closed by 0.26 % of the
      chord) are solved at 5 degrees and must converge.
   And regression pins.

   THE TOLERANCES come from the failure modes. They are measured by
   CHG-125's mutants of the module, and the record lists them.
   ===================================================================== */
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CGRID, vinokurTwoSided, vinokurOneSided, stretchTwoSided, stretchOneSided, closeTrailingEdge, airfoilCgrid, gridQuality,
} from "../src/engine/rans/cgrid.js";
import { buildMesh, makeSolver, solveSteady, forceCoefficients, cgridBC } from "../src/engine/rans/rans2d.js";
import { parseAirfoilFile } from "../src/lib/airfoil-file.js";

const HERE = dirname(fileURLToPath(import.meta.url));
let passes = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { passes++; console.log(`  PASS  ${name}${detail ? `   ${detail}` : ""}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `   ${detail}` : ""}`); }
}
const pct = (a, b) => 100 * (a - b) / b;
const e2 = (v) => v.toExponential(2);

/* ── 1. Vinokur's distributions ───────────────────────────────────── */
console.log("\n1. The point distributions (Vinokur, NASA CR-3313)");
{
  // the end slopes: d t / d xi = 1/s0 at 0 and 1/s1 at 1 (eq. 32-35), by a fourth-order one-sided difference
  const slope0 = (f) => { const h = 1e-4; return (-25 * f(0) + 48 * f(h) - 36 * f(2 * h) + 16 * f(3 * h) - 3 * f(4 * h)) / (12 * h); };
  const slope1 = (f) => slope0((xi) => -f(1 - xi));
  const cases = [["B > 1 (sinh)", 6, 2.5], ["B < 1 (sin)", 0.55, 0.8], ["B near 1 (series)", 1.0006, 1.0002]];
  for (const [name, s0, s1] of cases) {
    const f = vinokurTwoSided(s0, s1), a = slope0(f) * s0 - 1, b = slope1(f) * s1 - 1, tol = name.includes("series") ? 1e-6 : 1e-7;
    check(`two-sided, ${name}: the end slopes are 1/s0 and 1/s1`, Math.abs(a) < tol && Math.abs(b) < tol && f(0) === 0 && Math.abs(f(1) - 1) < 1e-15, `errors ${e2(a)}, ${e2(b)}`);
  }
  for (const [name, s0] of [["s0 > 1 (sinh)", 7], ["s0 < 1 (sin)", 0.6], ["s0 near 1 (series)", 1.0004]]) {
    // eq. 54-61: no curvature at the far end (each form runs on past 1, so a centred difference there)
    const f = vinokurOneSided(s0), a = slope0(f) * s0 - 1, h = 1e-3, curv = (f(1 + h) - 2 * f(1) + f(1 - h)) / (h * h) / slope1(f);
    const tol = name.includes("series") ? 1e-6 : 1e-7;
    check(`one-sided, ${name}: the slope at 0 is 1/s0, the end has no curvature`, Math.abs(a) < tol && Math.abs(curv) < 1e-5, `error ${e2(a)}, curvature/slope at 1 ${e2(curv)}`);
  }
  // the cancellation-free forms against the printed ones, (47), (50), (57), (59), well inside (0, 1)
  {
    let worst = 0;
    for (const [s0, s1] of [[6, 2.5], [0.55, 0.8]]) {
      const B = Math.sqrt(s0 * s1), A = Math.sqrt(s0 / s1), f = vinokurTwoSided(s0, s1);
      const dy = B > 1 ? solve((x) => Math.sinh(x) / x - B, 1e-6, 30) : solve((x) => Math.sin(x) / x - B, 1e-6, Math.PI - 1e-9);
      for (let k = 1; k < 20; k++) {
        const xi = k / 20, u = B > 1 ? 0.5 + Math.tanh(dy * (xi - 0.5)) / (2 * Math.tanh(dy / 2)) : 0.5 + Math.tan(dy * (xi - 0.5)) / (2 * Math.tan(dy / 2));
        worst = Math.max(worst, Math.abs(f(xi) - u / (A + (1 - A) * u)));
      }
    }
    for (const s0 of [7, 0.6]) {
      const f = vinokurOneSided(s0), d = s0 > 1 ? solve((x) => Math.sinh(2 * x) / (2 * x) - s0, 1e-6, 30) : solve((x) => Math.sin(2 * x) / (2 * x) - s0, 1e-6, Math.PI / 2 - 1e-9);
      for (let k = 1; k < 20; k++) { const xi = k / 20, t = s0 > 1 ? 1 + Math.tanh(d * (xi - 1)) / Math.tanh(d) : 1 + Math.tan(d * (xi - 1)) / Math.tan(d); worst = Math.max(worst, Math.abs(f(xi) - t)); }
    }
    check("the forms used equal Vinokur's printed (47), (50), (57), (59) at xi = 0.05 .. 0.95", worst < 1e-12, `largest difference ${e2(worst)}`);
  }
  // the discrete distributions the grid uses
  {
    const R = [];
    for (const [N, d] of [[64, CGRID.dsWall / CGRID.R], [64, 1e-4], [48, CGRID.dsTE / CGRID.R], [20, 0.04]]) {
      const t = stretchOneSided(N, d); let mono = true; for (let k = 1; k <= N; k++) if (!(t[k] > t[k - 1])) mono = false;
      R.push([Math.abs(t[1] / d - 1), mono]);
    }
    for (const [N, d0, d1] of [[64, 4.3e-3, 4.3e-4], [64, 1e-5, 0.2], [16, 0.05, 0.05], [30, 0.02, 0.06]]) {
      const t = stretchTwoSided(N, d0, d1); let mono = true; for (let k = 1; k <= N; k++) if (!(t[k] > t[k - 1])) mono = false;
      R.push([Math.max(Math.abs(t[1] / d0 - 1), Math.abs((1 - t[N - 1]) / d1 - 1)), mono]);
    }
    const worst = Math.max(...R.map((r) => r[0]));
    check("one- and two-sided distributions: the end intervals asked for (to 1e-10), rising monotonically", worst < 1e-10 && R.every((r) => r[1]), `worst relative error ${e2(worst)} over ${R.length} cases`);
  }
}
function solve(f, a, b) { for (let k = 0; k < 200; k++) { const m = 0.5 * (a + b); if (f(a) * f(m) <= 0) b = m; else a = m; } return 0.5 * (a + b); }

/* ── 2. The outline ───────────────────────────────────────────────── */
console.log("\n2. Closing a blunt trailing edge");
{
  // a cambered outline with an edge 0.6 % thick, lower trailing edge first
  const N = 120, xs = [], zs = [];
  for (let k = N; k >= 0; k--) { const x = 0.5 * (1 - Math.cos((Math.PI * k) / N)); xs.push(x); zs.push(0.03 * x * (1 - x) - (0.06 * Math.sqrt(x) * (1 - x) + 0.003 * x)); }
  for (let k = 1; k <= N; k++) { const x = 0.5 * (1 - Math.cos((Math.PI * k) / N)); xs.push(x); zs.push(0.03 * x * (1 - x) + (0.06 * Math.sqrt(x) * (1 - x) + 0.003 * x)); }
  const n = xs.length, c = closeTrailingEdge(xs, zs);
  const mid = [0.5 * (xs[0] + xs[n - 1]), 0.5 * (zs[0] + zs[n - 1])];
  let most = 0, meanMove = 0;
  for (let i = 0; i < n; i++) most = Math.max(most, Math.hypot(c.x[i] - xs[i], c.z[i] - zs[i]));
  for (let k = 0; k < N; k++) { const lo = k, up = n - 1 - k; meanMove = Math.max(meanMove, Math.abs(0.5 * (c.z[lo] + c.z[up]) - 0.5 * (zs[lo] + zs[up]))); }
  check("the two ends meet at their mid-point", c.x[0] === c.x[n - 1] && c.z[0] === c.z[n - 1] && Math.hypot(c.x[0] - mid[0], c.z[0] - mid[1]) < 1e-15, `gap was ${(100 * c.gap).toFixed(3)} % of the chord`);
  check("no point moves more than half the gap; the leading edge does not move; the mean line stays", most <= 0.5 * c.gap * 1 + 1e-15 && c.x[N] === xs[N] && c.z[N] === zs[N] && meanMove < 1e-15, `largest move ${e2(most)} (half the gap ${e2(0.5 * c.gap)}), mean line ${e2(meanMove)}`);
  const thick = zs.map((z, i) => (i < N ? z - 0.003 * xs[i] : i > N ? z + 0.003 * xs[i] : z));   // the gap 0.6 % wider: 1.2 %
  const r1 = closeTrailingEdge(xs, thick), r2 = airfoilCgrid(xs, thick);
  check("an edge thicker than 1 % of the chord is refused, with the reason", r1.refused && r1.gap > 0.01 && !r2.ok && /1 %/.test(r2.error), `gap ${(100 * r1.gap).toFixed(2)} %: "${(r2.error ?? "").slice(0, 60)}..."`);
}

/* ── 3. The grid round the TMR's NACA 0012 ────────────────────────── */
console.log("\n3. The grid round the TMR's NACA 0012");
// The TMR's NACA 0012 (its grids page): y = +-0.594689181 (0.298222773 sqrt(x) - 0.127125232 x - 0.357907906 x^2
// + 0.291984971 x^3 - 0.105174696 x^4), x in [0, 1], closed at x = 1.
const half = (x) => 0.594689181 * (0.298222773 * Math.sqrt(x) - 0.127125232 * x - 0.357907906 * x * x + 0.291984971 * x ** 3 - 0.105174696 * x ** 4);
const OX = [], OZ = [];
{ const M = 400, xs = []; for (let k = 0; k <= M; k++) xs.push(0.5 * (1 - Math.cos((Math.PI * k) / M)));
  for (let k = M; k >= 0; k--) { OX.push(xs[k]); OZ.push(-half(xs[k])); }
  for (let k = 1; k <= M; k++) { OX.push(xs[k]); OZ.push(half(xs[k])); } }
const G = airfoilCgrid(OX, OZ);
const QG = G.ok ? gridQuality(G) : null;
{
  const { NI, NJ, x, y } = G, id = (i, j) => i + j * NI;
  check("the TMR's layout: 225 x 65, 129 points on the airfoil, the edge at i = 48 and 176, the leading edge at 112", G.ok && NI === 225 && NJ === 65 && G.iTEl === 48 && G.iTEu === 176 && G.iLE === 112, `${NI} x ${NJ}`);
  let off = 0; for (let i = G.iTEl; i <= G.iTEu; i++) off = Math.max(off, Math.abs(Math.abs(y[i]) - half(Math.min(1, Math.max(0, x[i])))));
  check("the surface points lie on the TMR's formula (to 1e-6 chords)", off < 1e-6 && Math.abs(x[G.iLE]) < 1e-9 && Math.abs(y[G.iLE]) < 1e-9, `largest distance ${e2(off)}`);
  const d = (a, b) => Math.hypot(x[a] - x[b], y[a] - y[b]);
  const sTE = [d(G.iTEl, G.iTEl + 1) / CGRID.dsTE, d(G.iTEu, G.iTEu - 1) / CGRID.dsTE], sLE = [d(G.iLE, G.iLE - 1) / CGRID.dsLE, d(G.iLE, G.iLE + 1) / CGRID.dsLE];
  const sW = [d(G.iTEl, G.iTEl - 1) / CGRID.dsTE, d(G.iTEu, G.iTEu + 1) / CGRID.dsTE];
  const sp = [...sTE, ...sLE, ...sW].map((v) => Math.abs(v - 1));
  check("the spacings along the surface (4.3e-3 at the edge, 4.3e-4 at the nose) and the wake's first (4.3e-3)", Math.max(...sp) < 1e-4, `worst ${e2(Math.max(...sp))}`);
  let mirror = true; for (let i = 0; i <= G.iTEl; i++) if (x[i] !== x[NI - 1 - i] || y[i] !== y[NI - 1 - i]) mirror = false;
  const bc = cgridBC(G); let cut = 0, wall = 0; for (let i = 0; i < NI - 1; i++) { const b = bc.jMin(i); if (b === "cut") cut++; else if (b === "wall") wall++; }
  check("the wake cut: point i is point NI - 1 - i, from the edge (1, 0) to 501 chords; cgridBC finds 96 cut faces and 128 wall faces", mirror && cut === 96 && wall === 128 && x[G.iTEl] === 1 && y[G.iTEl] === 0 && Math.abs(x[0] - 501) < 1e-9, `cut ${cut}, wall ${wall}, far end x ${x[0].toFixed(6)}`);
  check("the first spacing is the 4e-6 chords asked for, on every line", Math.abs(QG.spacing[0] - 1) < 1e-9 && Math.abs(QG.spacing[1] - 1) < 1e-9, `${QG.spacing.map((v) => v.toFixed(12)).join(" .. ")}`);
  check("the first line leaves the wall at right angles (|cos| below 0.05 on the airfoil and on the cut; 0 away from the edge, where the normals are not smoothed; the TMR grid's, measured so, 0.0045)", QG.cosWall < 0.05 && QG.cosCut < 0.05, `airfoil ${QG.cosWall.toFixed(4)} (i ${QG.at}), cut ${QG.cosCut.toFixed(4)}`);
  check("no folded cell", QG.folded === 0, `${QG.folded}`);
  let far = 0; for (let i = G.iTEl; i <= G.iTEu; i++) far = Math.max(far, Math.abs(Math.hypot(x[id(i, NJ - 1)] - 1, y[id(i, NJ - 1)]) - 500));
  let farW = 0; for (let i = 0; i < G.iTEl; i++) farW = Math.max(farW, Math.abs(y[id(i, NJ - 1)] + 500), Math.abs(y[id(NI - 1 - i, NJ - 1)] - 500));
  check("the far field: a half circle of 500 chords about the edge, straight lines 500 chords above and below the wake", far < 1e-9 && farW < 1e-9, `${e2(far)}, ${e2(farW)}`);
  // the same outline turned by 7 degrees, scaled by 2.5 and moved: the grid is in the chord's frame, so the same grid
  const a = (7 * Math.PI) / 180, X2 = OX.map((v, k) => 3 + 2.5 * (Math.cos(a) * v - Math.sin(a) * OZ[k])), Z2 = OX.map((v, k) => -1 + 2.5 * (Math.sin(a) * v + Math.cos(a) * OZ[k]));
  const H = airfoilCgrid(X2, Z2); let dif = 0, difFar = 0;
  for (let k = 0; k < NI * NJ; k++) { const e = Math.hypot(H.x[k] - x[k], H.y[k] - y[k]); if (Math.hypot(x[k] - 1, y[k]) < 2) dif = Math.max(dif, e); else difFar = Math.max(difFar, e / Math.hypot(x[k] - 1, y[k])); }
  check("the outline turned 7 degrees, scaled 2.5 times and moved gives the same grid (chord frame)", H.ok && Math.abs(H.chord / 2.5 - 1) < 1e-12 && dif < 1e-11 && difFar < 1e-11, `within 2 chords ${e2(dif)}, farther (relative) ${e2(difFar)}`);
}

/* ── 4. The flow on the generated grid ────────────────────────────── */
console.log("\n4. The flow on it: NACA 0012, 10 degrees, Re 6e6, against the same solver on the TMR's own 225 x 65 grid");
const A10 = (10 * Math.PI) / 180;
const flow = (g, alpha, maxIter = 2000) => {
  const s = makeSolver(buildMesh(g, cgridBC(g)), { nu: 1 / 6e6, uInf: Math.cos(alpha), vInf: Math.sin(alpha) });
  const r = solveSteady(s, { maxIter }); s.residual(false);
  return { r, c: forceCoefficients(s, alpha) };
};
const F0 = flow(G, A10);
{
  // the CHG-124 gate's pins: the same solver on the TMR's Family I level 6 grid (validation/rans2d.mjs)
  const TMR = { CL: 1.067435264, CD: 0.01409418971 };
  const { r, c } = F0;
  check("converged", r.converged, `${r.iterations} iterations`);
  check("CL within 0.5 % of the solver's on the TMR grid", Math.abs(pct(c.CL, TMR.CL)) < 0.5, `${c.CL.toFixed(5)} vs ${TMR.CL.toFixed(5)} (${pct(c.CL, TMR.CL).toFixed(3)} %)`);
  check("CD within 1 % of the solver's on the TMR grid", Math.abs(pct(c.CD, TMR.CD)) < 1, `${c.CD.toFixed(6)} vs ${TMR.CD.toFixed(6)} (${pct(c.CD, TMR.CD).toFixed(3)} %)`);
}

/* ── 5. The UIUC set ──────────────────────────────────────────────── */
console.log("\n5. Every UIUC file the reader takes");
const UIUC = join(HERE, "..", "public", "airfoils", "uiuc");
const SCAN = { files: 0, unread: 0, thick: 0, folded: 0, gridded: 0, cos02: 0, worstCos: 0, worstSp: 0, worst: "" };
{
  for (const f of readdirSync(UIUC).filter((n) => n.endsWith(".dat")).sort()) {
    SCAN.files++;
    const p = parseAirfoilFile(readFileSync(join(UIUC, f), "latin1"));
    if (!p.ok) { SCAN.unread++; continue; }
    const g = airfoilCgrid(p.x, p.z);
    if (!g.ok) { if (g.folded) SCAN.folded++; else SCAN.thick++; continue; }
    const q = gridQuality(g);
    SCAN.gridded++;
    if (q.cosWall < 0.2) SCAN.cos02++;
    if (q.cosWall > SCAN.worstCos) { SCAN.worstCos = q.cosWall; SCAN.worst = f; }
    SCAN.worstSp = Math.max(SCAN.worstSp, Math.abs(q.spacing[0] - 1), Math.abs(q.spacing[1] - 1));
    if (q.folded) SCAN.folded += 1000;   // cannot happen: a folded grid is refused
  }
  const S = SCAN;
  check("every file the reader takes is gridded or refused with its reason", S.unread + S.thick + S.folded + S.gridded === S.files && S.folded < 1000,
    `${S.files} files: ${S.gridded} gridded, ${S.thick} edges above 1 %, ${S.folded} with crossing cells, ${S.unread} the reader refuses`);
  check("the counts (pins: 1,633 gridded, 42 refused, 4 unread)", S.gridded === 1633 && S.thick === 38 && S.folded === 4 && S.unread === 4, `${S.gridded} / ${S.thick} + ${S.folded} / ${S.unread}`);
  check("the first spacing as asked (to 1e-3) on every grid", S.worstSp < 1e-3, `worst ${e2(S.worstSp)}`);
  check("the wall angle: |cos| below 0.2 on 99.5 % of the grids, below 0.5 on all", S.cos02 >= 0.995 * S.gridded && S.worstCos < 0.5, `${S.cos02} of ${S.gridded}; worst ${S.worstCos.toFixed(3)} (${S.worst})`);
}
const A5 = (5 * Math.PI) / 180, SOLVED = {};
for (const f of ["s1223.dat", "naca4412.dat"]) {
  const p = parseAirfoilFile(readFileSync(join(UIUC, f), "latin1")), g = airfoilCgrid(p.x, p.z), { r, c } = flow(g, A5, 1500);
  SOLVED[f] = c;
  check(`${p.name}: gridded${g.gap > 1e-6 ? ` (edge closed by ${(100 * g.gap).toFixed(2)} %)` : ""}, the flow at 5 degrees converges`, g.ok && r.converged, `${r.iterations} iterations, CL ${c.CL.toFixed(4)}, CD ${c.CD.toFixed(5)}`);
}

/* ── Regression pins ──────────────────────────────────────────────── */
console.log("\nRegression pins (CHG-125's numbers)");
{
  const PIN = { all: 1099790.839516969, body: 5628.178441515252, CL: 1.065497122, CD: 0.01409314974, s1223: 1.811654423, n4412: 0.9688920965 };
  // two sums of |x| + |y|: over every point (the far field dominates) and over the points within 2 chords of the edge
  let all = 0, body = 0;
  for (let k = 0; k < G.x.length; k++) { const v = Math.abs(G.x[k]) + Math.abs(G.y[k]); all += v; if (Math.hypot(G.x[k] - 1, G.y[k]) < 2) body += v; }
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.abs(b);   // the flows are converged to 1e-10
  check("the NACA 0012 grid (sums of |x| + |y|, all points and those within 2 chords)", near(all, PIN.all, 1e-12) && near(body, PIN.body, 1e-12), `${all.toPrecision(16)}, ${body.toPrecision(16)}`);
  check("NACA 0012 CL and CD on it", near(F0.c.CL, PIN.CL) && near(F0.c.CD, PIN.CD), `CL ${F0.c.CL.toPrecision(10)}, CD ${F0.c.CD.toPrecision(10)}`);
  check("S1223 and NACA 4412 CL at 5 degrees", near(SOLVED["s1223.dat"].CL, PIN.s1223) && near(SOLVED["naca4412.dat"].CL, PIN.n4412), `${SOLVED["s1223.dat"].CL.toPrecision(10)}, ${SOLVED["naca4412.dat"].CL.toPrecision(10)}`);
}

console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("C-GRID GATE FAILED"); process.exit(1); }
console.log("C-GRID GATE PASSED");
