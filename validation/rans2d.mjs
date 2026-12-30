/* =====================================================================
   THE 2-D RANS SOLVER, VERIFIED (CHG-124)
   =====================================================================
   src/engine/rans/rans2d.js solves the steady incompressible RANS
   equations with the Spalart-Allmaras model by Rogers' artificial
   compressibility method (NASA TM-102199). This gate checks it in six ways,
   from the parts to the whole, on grids NASA's Turbulence Modeling Resource
   (TMR) publishes (validation/tmr/, CC0 1.0):

   1. THE FLUX SPLIT (TM-102199 App. B). dE+ + dE- = E(b) - E(a) (the Roe
      property, which makes the scheme conservative), and dE+ - dE- is |A|
      times the jump, with the |A| the implicit operator uses.
   2. FREE STREAM, BOUNDARIES, STRESS. Uniform flow, every boundary far
      field, leaves no residual on the airfoil's C-grid (with its wake cut)
      or the plate's H-grid: the faces of every cell close. At a random state
      every ghost cell holds its boundary's condition as ch. 5 states it (the
      wall's no slip, the mirror, the free stream, the total pressure), so a
      boundary the plate barely loads (its symmetry ahead of the leading edge)
      is held too. And a rigid rotation, which has no strain, leaves no
      viscous residual where the eddy viscosity varies: the stress is the full
      nu_eff (grad u + grad u^T) of App. A, not nu_eff grad u.
   3. THE IMPLICIT OPERATOR. Its blocks are the first-order residual's
      Jacobian (finite differences along a random direction, at uniform flow
      where Barth's frozen |A| is exact), boundary folds included; and the
      line Gauss-Seidel converges at a pseudo-time step of 1e6 CFL with the
      operator's own smoothing epsJ = 0.25, where with the residual's eps =
      0.01 it diverges on the same grid (the CHG-124 finding; the guard shows
      this check can tell the two apart); and at CFL 1, where the time term
      dominates, it converges to round-off.
   4. THE LAMINAR PLATE. Re 1e5 on TMR's 2DZP grids: friction against
      Blasius, cf = 0.664/sqrt(Re_x), at x = 1, with the error falling as the
      grid is refined.
   5. THE TURBULENT PLATE. TMR's 2DZP verification case (Re 5e6 per unit
      length, nut~/nu = 3 in the free stream): cf at x = 0.97008 against
      FUN3D's incompressible results ON THE SAME GRIDS, and the peak eddy
      viscosity there against the TMR's 208.32.
   6. THE AIRFOIL. TMR's NACA 0012 grid-convergence study at 10 degrees
      (Re 6e6, M 0.15) on its 14,336-cell Family I grid: CL, CD and its parts against
      CFL3D on the same grid, CL scaled to incompressible flow by Prandtl-
      Glauert (sqrt(1 - 0.15^2) = 0.98868); Cp and cf along both sides
      against CFL3D's finest-grid solution (Family II, 7169 x 2049).
   And regression pins on the converged numbers, so a change of numerics
   cannot pass silently.

   THE TOLERANCES come from the failure modes, measured by the CHG-124
   mutants of the module (its record lists them), not from the innocent
   values: each bound sits between what the module gives and what the
   nearest mutant gives. Where the reference is the same grid, the
   remaining gap is the two codes' different discretisations; it about
   halves per grid level (CHG-124 record: L6 -> L5 CL -0.36 -> -0.18 %,
   CD -3.0 -> -1.4 %). Changes smaller than that gap (the ft2 term, the
   free stream's nut~, beta, outflow at the C-grid's ends, the third-order
   1/3 on the continuity row, inverted face weights: at most 0.8 % in cf, CL or CD) are held by the
   pins alone.
   ===================================================================== */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMesh, makeSolver, solveSteady, forceCoefficients, wallDistribution, cgridBC, plateBC, split, absA, BC,
} from "../src/engine/rans/rans2d.js";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "tmr");
let passes = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { passes++; console.log(`  PASS  ${name}${detail ? `   ${detail}` : ""}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `   ${detail}` : ""}`); }
}
const pct = (a, b) => 100 * (a - b) / b;
const f3 = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} %`;
/** A one-block PLOT3D 2-D grid as TMR gives it (formatted, gzipped here). */
function readGrid(name) {
  const t = gunzipSync(readFileSync(join(HERE, name))).toString("latin1").trim().split(/\s+/).map(Number);
  const NI = t[1], NJ = t[2], n = NI * NJ;
  if (t[0] !== 1 || t.length !== 3 + 2 * n) throw new Error(`${name}: not a one-block 2-D grid`);
  return { NI, NJ, x: Float64Array.from(t.slice(3, 3 + n)), y: Float64Array.from(t.slice(3 + n)) };
}
const G6 = readGrid("n0012familyI.6.p2dfmt.gz");
const P69 = readGrid("flatplate_clust2_3levelsdown_69x49.p2dfmt.gz");
const P137 = readGrid("flatplate_clust2_2levelsdown_137x97.p2dfmt.gz");
const allFar = (g) => { const c = cgridBC(g); return { iMin: () => "far", iMax: () => "far", jMax: () => "far", jMin: (i) => (c.jMin(i) === "cut" ? "cut" : "far") }; };
const A10 = 10 * Math.PI / 180;
/** Friction along the plate's wall at x, linear between face midpoints. */
function cfAt(s, x) {
  const w = wallDistribution(s).sort((a, b) => a.x - b.x);
  for (let k = 1; k < w.length; k++) if (w[k].x >= x) return w[k - 1].cf + (w[k].cf - w[k - 1].cf) * (x - w[k - 1].x) / (w[k].x - w[k - 1].x);
  return NaN;
}

console.log("THE 2-D RANS SOLVER (NASA TM-102199 with Spalart-Allmaras, against TMR)\n");

/* ── 1. The flux split ────────────────────────────────────────────── */
console.log("1. The flux split (App. B)");
{
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const o = new Float64Array(6), m = new Float64Array(9);
  let roe = 0, abs = 0;
  for (let n = 0; n < 200; n++) {
    const beta = [1, 5, 20][n % 3], pa = rnd(), ua = rnd(), va = rnd(), pb = rnd(), ub = rnd(), vb = rnd(), kx = rnd(), ky = rnd();
    split(beta, 0.01, pa, ua, va, pb, ub, vb, kx, ky, o);
    const E = (p, u, v) => { const U = kx * u + ky * v; return [beta * U, kx * p + u * U, ky * p + v * U]; };
    const Ea = E(pa, ua, va), Eb = E(pb, ub, vb);
    absA(beta, 0.01, 0.5 * (ua + ub), 0.5 * (va + vb), kx, ky, m);
    const dq = [pb - pa, ub - ua, vb - va];
    for (let r = 0; r < 3; r++) {
      roe = Math.max(roe, Math.abs(o[r] + o[3 + r] - (Eb[r] - Ea[r])));
      abs = Math.max(abs, Math.abs(o[r] - o[3 + r] - (m[3 * r] * dq[0] + m[3 * r + 1] * dq[1] + m[3 * r + 2] * dq[2])));
    }
  }
  check("dE+ + dE- = E(b) - E(a) (Roe property), 200 random states and faces", roe < 1e-12, `worst ${roe.toExponential(1)}`);
  check("dE+ - dE- = |A| (q_b - q_a) with the implicit operator's |A|", abs < 1e-12, `worst ${abs.toExponential(1)}`);
}

/* ── 2. Free stream ───────────────────────────────────────────────── */
console.log("\n2. Free stream, every boundary far field");
for (const [name, g, bc] of [["NACA 0012 C-grid 14,336 cells, wake cut", G6, allFar(G6)],
  ["flat-plate H-grid 3,264 cells", P69, { iMin: () => "far", iMax: () => "far", jMin: () => "far", jMax: () => "far" }]]) {
  const m = buildMesh(g, bc), s = makeSolver(m, { nu: 1 / 6e6, uInf: Math.cos(A10), vInf: Math.sin(A10) });
  s.residual(false);
  let worst = 0, sa = 0;
  for (let c = 0; c < m.nc; c++) { const h = Math.sqrt(m.vol[c]); for (let r = 0; r < 3; r++) worst = Math.max(worst, Math.abs(s.R[3 * c + r]) / h); sa = Math.max(sa, Math.abs(s.Rn[c]) / h); }
  check(`${name}: no residual`, worst < 1e-11 && sa < 1e-15, `max |R|/sqrt(V) ${worst.toExponential(1)}, SA ${sa.toExponential(1)}`);
}

/* ── 2b. The boundary ghosts ──────────────────────────────────────── */
console.log("\n2b. Every ghost cell holds its boundary's condition (ch. 5), at a random state");
function ghostErrors(g, bc, uInf, vInf) {
  const m = buildMesh(g, bc), nu = 1 / 5e6, s = makeSolver(m, { nu, uInf, vInf });
  let seed = 99; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let c = 0; c < m.nc; c++) { s.p[c] = 0.2 * rnd(); s.u[c] = uInf + 0.2 * rnd(); s.v[c] = vInf + 0.2 * rnd(); s.nt[c] = nu * (3 + 50 * rnd()); }
  s.residual(false);
  const E = {}, put = (t, e) => { E[t] = Math.max(E[t] ?? 0, e); };
  const q0 = 0.5 * (uInf * uInf + vInf * vInf);
  for (let k = 0; k < m.ng; k++) {
    const c = m.gIn[k], q = m.nc + k, nx = m.gNx[k], ny = m.gNy[k], t = m.gType[k];
    const du = s.u[q] - s.u[c], dv = s.v[q] - s.v[c], su = s.u[q] + s.u[c], sv = s.v[q] + s.v[c];
    if (t === BC.WALL) put("wall: no slip, nut~ = 0 and dp/dn = 0 at the face", Math.abs(su) + Math.abs(sv) + Math.abs(s.nt[q] + s.nt[c]) + Math.abs(s.p[q] - s.p[c]));
    else if (t === BC.SYM) put("symmetry: the mirror image (no normal flow, tangential flow, p and nut~ even)",
      Math.abs(su * nx + sv * ny) + Math.abs(-du * ny + dv * nx) + Math.abs(s.p[q] - s.p[c]) + Math.abs(s.nt[q] - s.nt[c]));
    else if (t === BC.FAR) put("far field: the free stream", Math.abs(s.p[q]) + Math.abs(s.u[q] - uInf) + Math.abs(s.v[q] - vInf) + Math.abs(s.nt[q] - 3 * nu) / nu);
    else if (t === BC.IN0) put("inflow: the free stream's total pressure and direction, nut~ = 3 nu",
      Math.abs(s.p[q] + 0.5 * (s.u[q] ** 2 + s.v[q] ** 2) - q0) + Math.abs(s.u[q] * vInf - s.v[q] * uInf) + Math.abs(s.nt[q] - 3 * nu) / nu);
    else if (t === BC.OUT) put("outflow: the free stream's static pressure, velocity and nut~ from inside",
      Math.abs(s.p[q]) + Math.abs(du) + Math.abs(dv) + Math.abs(s.nt[q] - s.nt[c]) / nu);
  }
  return E;
}
{
  const E = { ...ghostErrors(G6, cgridBC(G6), Math.cos(A10), Math.sin(A10)), ...ghostErrors(P69, plateBC(P69), 1, 0) };
  const kinds = Object.keys(E);
  for (const k of kinds) check(k, E[k] < 1e-14, `worst ${E[k].toExponential(1)}`);
  check("all five kinds were present", kinds.length === 5, `${kinds.length}`);
}

/* ── 2c. The viscous stress ───────────────────────────────────────── */
console.log("\n2c. The viscous stress is the full nu_eff (grad u + grad u^T) (App. A)");
{
  // A rigid rotation u = (-w y, w x) has no strain: the full stress is zero whatever nu_t is, while nu_eff grad u alone
  // (the Laplacian form, right only for constant viscosity) is not, and its divergence is not zero where nu_t varies.
  // The viscous part is isolated as the momentum residual with a varying nu_t less the same with none.
  const m = buildMesh(P69, plateBC(P69)), nu = 1 / 5e6, w = 0.7, s = makeSolver(m, { nu, uInf: 1, vInf: 0 });
  const set = (on) => { for (let c = 0; c < m.nc; c++) { s.u[c] = -w * m.yc[c]; s.v[c] = w * m.xc[c]; s.p[c] = 0.5 * w * w * (m.xc[c] ** 2 + m.yc[c] ** 2);
    s.nt[c] = on ? nu * (2000 + 3000 * m.xc[c] + 5000 * m.yc[c]) : 0; } };
  set(true); s.residual(false); const R1 = s.R.slice(); set(false); s.residual(false);
  let worst = 0, scale = 0;
  for (let j = 2; j < m.ncj - 2; j++) for (let i = 2; i < m.nci - 2; i++) {
    const c = i + j * m.nci, h = Math.sqrt(m.vol[c]), nut = s.nut[c] > 0 ? s.nut[c] : nu * (2000 + 3000 * m.xc[c] + 5000 * m.yc[c]);
    for (let r = 1; r < 3; r++) worst = Math.max(worst, Math.abs(R1[3 * c + r] - s.R[3 * c + r]) / h);
    scale = Math.max(scale, nut * w);
  }
  // Bound: round-off in the thin wall cells' Green-Gauss gradients leaves 1.4e-8 of nu_t w; the Laplacian form leaves
  // 5e-2, a transpose term 1 % short 5e-4 (CHG-124 mutants).
  check("a rigid rotation with a varying eddy viscosity has no viscous residual (cells two from the edge)", worst < 1e-6 * scale,
    `max ${worst.toExponential(1)} against nu_t w ${scale.toExponential(1)}`);
}

/* ── 3. The implicit operator ─────────────────────────────────────── */
console.log("\n3. The implicit operator (ch. 4)");
function jacobianError(g, bc, uInf, vInf) {
  const m = buildMesh(g, bc), nc = m.nc;
  const s = makeSolver(m, { nu: 1e-14, uInf, vInf, turbulent: false, thirdOrder: false, epsJ: 0.01 });
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const d = new Float64Array(3 * nc); for (let k = 0; k < 3 * nc; k++) d[k] = rnd();
  const h = 1e-7, set = (e) => { for (let c = 0; c < nc; c++) { s.p[c] = e * d[3 * c]; s.u[c] = uInf + e * d[3 * c + 1]; s.v[c] = vInf + e * d[3 * c + 2]; } };
  set(h); s.residual(false); const Rp = s.R.slice(); set(-h); s.residual(false); const Rm = s.R.slice(); set(0); s.residual(true);
  let num = 0, den = 0;
  for (let c = 0; c < nc; c++) for (let r = 0; r < 3; r++) {
    let jd = 0; for (let k = 0; k < 3; k++) jd += s.Dg[9 * c + 3 * r + k] * d[3 * c + k];
    for (let sd = 0; sd < 4; sd++) { const nb = m.nb[4 * c + sd]; if (nb < 0 || nb >= nc) continue; for (let k = 0; k < 3; k++) jd += s.Of[36 * c + 9 * sd + 3 * r + k] * d[3 * nb + k]; }
    const fd = (Rp[3 * c + r] - Rm[3 * c + r]) / (2 * h); num += (jd - fd) ** 2; den += fd * fd;
  }
  return Math.sqrt(num / den);
}
{
  const e6 = jacobianError(G6, cgridBC(G6), Math.cos(A10), Math.sin(A10));
  check("airfoil grid (wall, cut, far field): blocks = finite-difference Jacobian", e6 < 1e-6, `relative error ${e6.toExponential(1)}`);
  const ep = jacobianError(P69, plateBC(P69), 1, 0);
  check("plate grid (total-pressure inflow, outflow, symmetry, wall, far field): the same", ep < 1e-6, `relative error ${ep.toExponential(1)}`);
}
function lineGS(epsJ, sweeps, cfl = 1e6) {   // linear residual of the line Gauss-Seidel after `sweeps`, perturbed uniform flow
  const m = buildMesh(G6, cgridBC(G6)), nc = m.nc;
  const s = makeSolver(m, { nu: 1 / 6e6, uInf: Math.cos(A10), vInf: Math.sin(A10), turbulent: false, epsJ });
  for (let c = 0; c < nc; c++) s.u[c] += 1e-3 * Math.sin(c);
  s.residual(true); for (let c = 0; c < nc; c++) s.dt[c] = cfl * m.vol[c] / s.lam[c];
  s.lineSolve(s.dt, sweeps);
  let n = 0, n0 = 0;
  for (let c = 0; c < nc; c++) for (let r = 0; r < 3; r++) {
    let a = s.R[3 * c + r] + m.vol[c] / s.dt[c] * s.dD[3 * c + r];
    for (let k = 0; k < 3; k++) a += s.Dg[9 * c + 3 * r + k] * s.dD[3 * c + k];
    for (let sd = 0; sd < 4; sd++) { const nb = m.nb[4 * c + sd]; if (nb < 0 || nb >= nc) continue; for (let k = 0; k < 3; k++) a += s.Of[36 * c + 9 * sd + 3 * r + k] * s.dD[3 * nb + k]; }
    n += a * a; n0 += s.R[3 * c + r] ** 2;
  }
  return Math.sqrt(n / n0);
}
{
  const good = lineGS(0.25, 32), bad = lineGS(0.01, 32);
  check("line Gauss-Seidel at CFL 1e6 with epsJ = 0.25: linear residual down 100-fold in 32 sweeps", good < 1e-2, `${good.toExponential(1)}`);
  check("guard: with epsJ = eps = 0.01 the same sweeps diverge (this check sees the difference)", bad > 1, `${bad.toExponential(1)}`);
  const small = lineGS(0.25, 8, 1);   // where the time term V/dt dominates the diagonal
  check("and at CFL 1 (the time term dominant): down 1e8-fold in 8 sweeps", small < 1e-8, `${small.toExponential(1)}`);
}

/* ── 4. The laminar plate ─────────────────────────────────────────── */
console.log("\n4. The laminar plate, Re 1e5, against Blasius");
{
  const Re = 1e5, out = [];
  for (const [g, n] of [[P69, "3,264"], [P137, "13,056"]]) {
    const s = makeSolver(buildMesh(g, plateBC(g)), { nu: 1 / Re, uInf: 1, vInf: 0, turbulent: false });
    const r = solveSteady(s, { maxIter: 2000 }); s.residual(false);
    const ratio = cfAt(s, 1) * Math.sqrt(Re) / 0.664;
    check(`${n} cells: converged`, r.converged, `${r.iterations} iterations`);
    out.push(ratio);
  }
  check("13,056 cells: cf(1) within 1.5 % of Blasius", Math.abs(out[1] - 1) < 0.015, `cf/Blasius ${out[1].toFixed(4)} (3,264 cells ${out[0].toFixed(4)})`);
  check("the error falls at least 3-fold from 3,264 to 13,056 cells", Math.abs(out[1] - 1) * 3 < Math.abs(out[0] - 1),
    `ratio ${(Math.abs(out[0] - 1) / Math.abs(out[1] - 1)).toFixed(1)}`);
}

/* ── 5. The turbulent plate ───────────────────────────────────────── */
console.log("\n5. The turbulent plate, TMR 2DZP (Re 5e6, SA)");
const PLATE = {};
{
  const Re = 5e6, nu = 1 / Re;
  // TMR, "Convergence of Cf at x=0.970084071 with grid size, incompressible codes", FUN3D incompressible SA
  const FUN3D = { 3264: 2.720381133e-3, 13056: 2.726642415e-3 };
  // TMR FlatPlate/SA mut_0.97.dat: peak mu_t/mu at x = 0.97 on the finest grid, CFL3D 208.316, FUN3D 208.333
  for (const [g, N] of [[P69, 3264], [P137, 13056]]) {
    const m = buildMesh(g, plateBC(g)), s = makeSolver(m, { nu, uInf: 1, vInf: 0 });
    const r = solveSteady(s, { maxIter: 3000 }); s.residual(false);
    const cf = cfAt(s, 0.970084071);
    const peak = (i) => { let q = 0; for (let j = 0; j < m.ncj; j++) q = Math.max(q, s.nut[i + j * m.nci] / nu); return q; };
    let i0 = 0; for (let i = 0; i + 1 < m.nci; i++) if (m.xc[i] <= 0.97 && m.xc[i + 1] > 0.97) i0 = i;
    const pk = peak(i0) + (peak(i0 + 1) - peak(i0)) * (0.97 - m.xc[i0]) / (m.xc[i0 + 1] - m.xc[i0]);
    PLATE[N] = { cf, pk };
    check(`${N.toLocaleString("en-US")} cells: converged`, r.converged, `${r.iterations} iterations`);
    check(`${N.toLocaleString("en-US")} cells: cf(0.97008) within 1 % of FUN3D incompressible on the same grid`, Math.abs(pct(cf, FUN3D[N])) < 1,
      `${cf.toExponential(5)} vs ${FUN3D[N].toExponential(5)} (${f3(pct(cf, FUN3D[N]))})`);
    check(`${N.toLocaleString("en-US")} cells: peak nu_t/nu at x 0.97 within 2 % of the TMR's 208.32`, Math.abs(pct(pk, 208.32)) < 2,
      `${pk.toFixed(2)} (${f3(pct(pk, 208.32))})`);
  }
}

/* ── 6. The airfoil ───────────────────────────────────────────────── */
console.log("\n6. NACA 0012 at 10 degrees, Re 6e6 (TMR grid-convergence study), 14,336-cell Family I grid");
const AIR = {};
{
  const PG = Math.sqrt(1 - 0.15 * 0.15);
  // TMR naca0012numerics_val: CFL3D no PV, Family I, SA, 10 deg, 1st order turb advection, N = 14336
  // (NACA0012numerics_val/cfl3d_results_sa_nopv_withN.dat)
  const CFL3D = { CL: 1.0835690990, CD: 0.014532239861, CDp: 0.0083712011451, CDv: 0.0061610387161 };
  const m = buildMesh(G6, cgridBC(G6)), s = makeSolver(m, { nu: 1 / 6e6, uInf: Math.cos(A10), vInf: Math.sin(A10) });
  const r = solveSteady(s, { maxIter: 2000 }); s.residual(false);
  const c = forceCoefficients(s, A10);
  Object.assign(AIR, c);
  check("converged", r.converged, `${r.iterations} iterations, residuals ${r.norms.map((x) => x.toExponential(0)).join(" ")}`);
  check("CL within 1 % of CFL3D's (x Prandtl-Glauert)", Math.abs(pct(c.CL, PG * CFL3D.CL)) < 1, `${c.CL.toFixed(5)} vs ${(PG * CFL3D.CL).toFixed(5)} (${f3(pct(c.CL, PG * CFL3D.CL))})`);
  check("CD within 5 % of CFL3D's", Math.abs(pct(c.CD, CFL3D.CD)) < 5, `${c.CD.toFixed(6)} vs ${CFL3D.CD.toFixed(6)} (${f3(pct(c.CD, CFL3D.CD))})`);
  check("friction drag CDv within 2 % of CFL3D's", Math.abs(pct(c.CDv, CFL3D.CDv)) < 2, `${c.CDv.toFixed(6)} vs ${CFL3D.CDv.toFixed(6)} (${f3(pct(c.CDv, CFL3D.CDv))})`);
  const ref = JSON.parse(readFileSync(join(HERE, "naca0012-surface-cfl3d.json"), "utf8"));
  const w = wallDistribution(s), side = (up) => w.filter((q) => (up ? q.y >= 0 : q.y < 0)).sort((a, b) => a.x - b.x);
  const at = (arr, x, k) => { let i = 0; while (i + 2 < arr.length && arr[i + 1].x < x) i++; const t = (x - arr[i].x) / (arr[i + 1].x - arr[i].x); return arr[i][k] + t * (arr[i + 1][k] - arr[i][k]); };
  const rms = (xs, mine, theirs) => Math.sqrt(xs.reduce((a, x, k) => a + (mine(x) - theirs[k]) ** 2, 0) / xs.length);
  const U = side(true), L = side(false);
  const cpU = rms(ref.xCp, (x) => at(U, x, "cp"), ref.cpUpper.map((v) => PG * v)), cpL = rms(ref.xCp, (x) => at(L, x, "cp"), ref.cpLower.map((v) => PG * v));
  const mean = (a) => a.reduce((t, v) => t + Math.abs(v), 0) / a.length;
  const cfU = rms(ref.xCf, (x) => Math.abs(at(U, x, "cf")), ref.cfUpper) / mean(ref.cfUpper), cfL = rms(ref.xCf, (x) => Math.abs(at(L, x, "cf")), ref.cfLower) / mean(ref.cfLower);
  AIR.cpU = cpU; AIR.cfU = cfU;
  check("Cp along each side (x 0.02-0.98): rms difference from CFL3D's finest (x PG) below 0.03", cpU < 0.03 && cpL < 0.03, `upper ${cpU.toFixed(4)}, lower ${cpL.toFixed(4)}`);
  check("cf along each side (x 0.1-0.9): rms difference below 7 % of CFL3D's finest", cfU < 0.07 && cfL < 0.07, `upper ${(100 * cfU).toFixed(2)} %, lower ${(100 * cfL).toFixed(2)} %`);
}

/* ── Regression pins ──────────────────────────────────────────────── */
console.log("\nRegression pins (CHG-124's converged numbers)");
{
  const PIN = { cf3264: 2.738462706e-3, cf13056: 2.719262789e-3, CL: 1.067435264, CD: 0.01409418971 };
  const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.abs(b);   // the solutions are converged to 1e-10
  check("plate 3,264 cells cf(0.97008)", near(PLATE[3264].cf, PIN.cf3264), `${PLATE[3264].cf.toExponential(9)}`);
  check("plate 13,056 cells cf(0.97008)", near(PLATE[13056].cf, PIN.cf13056), `${PLATE[13056].cf.toExponential(9)}`);
  check("NACA 0012 CL and CD", near(AIR.CL, PIN.CL) && near(AIR.CD, PIN.CD), `CL ${AIR.CL.toPrecision(10)}, CD ${AIR.CD.toPrecision(10)}`);
}

console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("RANS 2-D GATE FAILED"); process.exit(1); }
console.log("RANS 2-D GATE PASSED");
