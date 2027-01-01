/* =====================================================================
   THE SPALART–ALLMARAS TURBULENCE MODEL, VERIFIED (CHG-123)
   =====================================================================
   src/engine/rans/spalart-allmaras.js is the one-equation turbulence model
   the app's RANS flow solvers will use, written from ICCFD7-1902 (Allmaras,
   Johnson and Spalart 2012). This gate checks it in four ways, each able to
   see what the others cannot:

   1. CONSTANTS. The module's constants are the paper's (§2.1, §3.1, §3.2),
      and cw1 is cb1/kappa² + (1 + cb2)/sigma.
   2. FUNCTIONS. fv1, fv2, ft2, fw, the modified vorticity and its limiter,
      the eddy viscosity, the diffusion coefficient and the sources, at
      points worked out by hand from the paper's formulas, for positive and
      for negative nut~ (SA-neg, eq. 14, 21, 22).
   3. THE LAW OF THE WALL (§4). eq. 33's closed form starts at u+ = 0, is the
      integral of eq. 30, and ends on the log law; and the model itself,
      solved on a grid for a layer of constant total stress (the paper's
      "Couette flow at high Re"), gives nut~ = kappa y and eq. 33's velocity.
      At that solution r = 1, so fw = 1 whatever cw2 and cw3 are, and ft2's
      two terms cancel: this check cannot see cw2, cw3, rlim, ct3, ct4.
   4. THE FLAT PLATE. NASA's Turbulence Modeling Resource verification case
      2DZP (Re = 5 million per unit length, nut~/nu = 3 in the free stream),
      solved here with the boundary-layer equations marched along the plate
      (Newton at each station). First laminar (nut~ = 0), against Blasius,
      to prove the march; then with the model, against the TMR's
      incompressible results at x = 0.97008, its peak eddy viscosity, and
      the law of the wall in its inner layer. The outer layer has r < 1, so
      here cb1, sigma, kappa, cv1 and cw2 all move the friction.

   WHAT THE FLAT PLATE CANNOT SEE, MEASURED (CHG-123 record): cw3, ct3, ct4
   and rlim move cf(0.97) by less than 0.002 % for a 10 % change, and ft2
   not at all (the TMR says so too: SA-noft2 gives "essentially identical
   results"). They are held by checks 1 and 2.

   THE TOLERANCE. The march's cf(0.97) is 0.4 % below the TMR's finest
   incompressible value: the boundary-layer equations leave out the leading
   edge's elliptic region, where the plate's history starts. That gap is
   the same on grids 161 to 321 points high and 1,000 to 3,000 stations long
   (0.03 %), and with the outer edge at half or twice the height (0.01 %).
   The bound is 1 %: each mutant of the model's formulas the record lists
   moves cf by more than that, or fails another check.

   Every check here is killed by at least one mutant of the module (CHG-123's
   record).
   ===================================================================== */
import {
  SA, fv1, fv2, ft2, fw, modifiedVorticity, eddyViscosity, diffusivity, sourceTerms,
  lawOfTheWallUplus, lawOfTheWallSlope, LAW_B,
} from "../src/engine/rans/spalart-allmaras.js";

let passes = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { passes++; console.log(`  PASS  ${name}${detail ? `   ${detail}` : ""}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `   ${detail}` : ""}`); }
}
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const near = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol;

console.log("THE SPALART–ALLMARAS MODEL (ICCFD7-1902)\n");

/* ── 1. Constants ─────────────────────────────────────────────────── */
console.log("1. Constants");
{
  const PAPER = {   // §2.1 (eq. 1-8), §3.1, §3.2
    cb1: 0.1355, sigma: 2 / 3, cb2: 0.622, kappa: 0.41, cw2: 0.3, cw3: 2, cv1: 7.1,
    ct3: 1.2, ct4: 0.5, rlim: 10, cv2: 0.7, cv3: 0.9, cn1: 16,
  };
  const bad = Object.entries(PAPER).filter(([k, v]) => SA[k] !== v).map(([k]) => k);
  check("the module's thirteen constants are the paper's", bad.length === 0, bad.length ? `differ: ${bad.join(", ")}` : "");
  const cw1 = 0.1355 / 0.41 ** 2 + 1.622 / (2 / 3);
  check("cw1 = cb1/kappa² + (1 + cb2)/sigma", near(SA.cw1, cw1, 1e-14), `cw1 ${SA.cw1.toFixed(6)}`);
  check("the constants cannot be changed at run time", Object.isFrozen(SA));
}

/* ── 2. Functions ─────────────────────────────────────────────────── */
console.log("\n2. Functions, at points worked from the paper's formulas");
{
  check("fv1(cv1) = 1/2 and fv1(2) = 8/(8 + 7.1³)", near(fv1(7.1), 0.5, 1e-15) && near(fv1(2), 8 / (8 + 357.911), 1e-15));
  check("fv2(0) = 1 and fv2(2) = 1 − 2/(1 + 2 fv1(2))", near(fv2(0), 1, 0) && near(fv2(2), 1 - 2 / (1 + 16 / 365.911), 1e-15));
  check("ft2(0) = ct3 and ft2(2) = 1.2 e^-2", near(ft2(0), 1.2, 0) && near(ft2(2), 1.2 * Math.exp(-2), 1e-15));
  const fwHand = (r) => { const g = r + 0.3 * (r ** 6 - r); return g * (65 / (g ** 6 + 64)) ** (1 / 6); };
  check("fw(1) = 1, and fw at r = 0.5 and 2 as eq. 5", near(fw(1), 1, 1e-15) && near(fw(0.5), fwHand(0.5), 1e-14) && near(fw(2), fwHand(2), 1e-14),
    `fw(0.5) ${fw(0.5).toFixed(6)}, fw(2) ${fw(2).toFixed(6)}`);
  check("fw tends to (1 + cw3⁶)^(1/6) for large r", near(fw(50), 65 ** (1 / 6), 1e-9), `fw(50) ${fw(50).toFixed(9)}`);
  // modified vorticity: S = 2, nut = 3, nu = 1, d = 10: Sbar = 3 fv2(3)/(0.1681 × 100), above −0.7 S
  const Sb = (3 * (1 - 3 / (1 + 3 * fv1(3)))) / 16.81;
  check("S~ = S + nut~ fv2/(kappa² d²) where that is at least −cv2 S", Sb > -1.4 && near(modifiedVorticity(2, 3, 1, 10), 2 + Sb, 1e-12),
    `Sbar ${Sb.toFixed(6)}, S~ ${modifiedVorticity(2, 3, 1, 10).toFixed(6)}`);
  // a strongly negative Sbar: chi large makes fv2 negative; choose d small to push Sbar below −0.7 S
  const S = 1, nut = 10, d = 1, sbar = (nut * fv2(nut)) / (0.1681 * d * d);
  const lower = S + (S * (0.49 * S + 0.9 * sbar)) / ((0.9 - 1.4) * S - sbar);
  check("below −cv2 S the limiter's second line of eq. 12 is used, and S~ stays positive",
    sbar < -0.7 * S && near(modifiedVorticity(S, nut, 1, d), lower, 1e-12) && modifiedVorticity(S, nut, 1, d) > 0,
    `Sbar ${sbar.toFixed(4)}, S~ ${modifiedVorticity(S, nut, 1, d).toFixed(6)}`);
  // continuity of eq. 12 at Sbar = −cv2 S: both lines give 0.3 S
  const at = (sb) => S + (S * (0.49 * S + 0.9 * sb)) / (-0.5 * S - sb);
  check("eq. 12's two lines meet at Sbar = −cv2 S (S~ = 0.3 S)", near(at(-0.7), 0.3, 1e-15));
  check("nu_t = nut~ fv1 for positive nut~, and none for negative", near(eddyViscosity(14.2, 2), 14.2 * 0.5, 1e-14) && eddyViscosity(-3, 1) === 0);
  check("diffusion coefficient nu + nut~, and nu + nut~ fn below zero (fn(−1) = 15/17)",
    diffusivity(3, 1) === 4 && near(diffusivity(-1, 1), 1 - 15 / 17, 1e-15) && near(diffusivity(-1e-9, 1), 1, 1e-8),
    `at chi −1: ${diffusivity(-1, 1).toFixed(6)}`);
  // positive sources at nut = 3, nu = 1, S = 2, d = 10, with and without ft2
  const St = 2 + Sb, r = Math.min(3 / (St * 16.81), 10), f2 = 1.2 * Math.exp(-0.5 * 9);
  const P = 0.1355 * (1 - f2) * St * 3, D = (SA.cw1 * fwHand(r) - (0.1355 / 0.1681) * f2) * 0.09;
  const s = sourceTerms(3, 1, 2, 10), s0 = sourceTerms(3, 1, 2, 10, { withFt2: false });
  check("P = cb1 (1 − ft2) S~ nut~ and D = (cw1 fw − cb1 ft2/kappa²)(nut~/d)²",
    near(s.P, P, 1e-12) && near(s.D, D, 1e-12) && near(s.r, r, 1e-14), `P ${s.P.toFixed(6)}, D ${s.D.toFixed(6)}, r ${s.r.toFixed(6)}`);
  check("without ft2: P = cb1 S~ nut~ and D = cw1 fw (nut~/d)²", near(s0.P, 0.1355 * St * 3, 1e-12) && near(s0.D, SA.cw1 * fwHand(r) * 0.09, 1e-14));
  const big = sourceTerms(30, 1, 0.01, 1);
  check("r is held at rlim = 10", big.r === 10 && near(big.D, (SA.cw1 * fw(10) - (0.1355 / 0.1681) * ft2(30)) * 900, 1e-9));
  const n = sourceTerms(-2, 1, 3, 0.5);
  check("negative nut~ (eq. 22): P = cb1 (1 − ct3) S nut~ and D = −cw1 (nut~/d)²",
    near(n.P, 0.1355 * (1 - 1.2) * 3 * -2, 1e-14) && near(n.D, -SA.cw1 * 16, 1e-12), `P ${n.P.toFixed(6)}, D ${n.D.toFixed(6)}`);
  check("for negative nut~ both terms push it back up (P > 0 and −D > 0)", n.P > 0 && -n.D > 0);
}

/* ── 3. Law of the wall ───────────────────────────────────────────── */
console.log("\n3. The law of the wall (§4)");
const GL = [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665],
  [0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]];
{
  check("eq. 33 gives u+ = 0 at the wall", near(lawOfTheWallUplus(0), 0, 1e-12), `u+(0) ${lawOfTheWallUplus(0).toExponential(2)}`);
  let u = 0, worst = 0;
  const ys = [0, ...Array.from({ length: 400 }, (_, i) => 1e-3 * Math.pow(1e7, i / 399))];
  for (let i = 1; i < ys.length; i++) {
    const a = ys[i - 1], b = ys[i];
    for (const [x, w] of GL) u += 0.5 * (b - a) * w * lawOfTheWallSlope(0.5 * (a + b) + 0.5 * (b - a) * x);
    worst = Math.max(worst, Math.abs(u - lawOfTheWallUplus(b)));
  }
  check("eq. 33 is the integral of eq. 30, from the wall to y+ = 10⁴", worst < 1e-8, `largest gap ${worst.toExponential(2)}`);
  const slopeHand = (yp) => 1 / (1 + 0.41 * yp * fv1(0.41 * yp));
  let ws = 0; for (const yp of [0.5, 3, 10, 30, 100, 1000]) ws = Math.max(ws, Math.abs(lawOfTheWallSlope(yp) - slopeHand(yp)));
  check("eq. 30 is 1/(1 + nu_t/nu) with nu_t = nut~ fv1 at nut~ = kappa y+", ws < 1e-14, `largest gap ${ws.toExponential(2)}`);
  const yp = 1e7, far = Math.log(yp + 1 / 0.41) / 0.41 + LAW_B;
  check("eq. 33 ends on the log law (1/kappa) ln(y+ + 1/kappa) + B", near(lawOfTheWallUplus(yp), far, 1e-5), `at y+ 10⁷: ${(lawOfTheWallUplus(yp) - far).toExponential(2)}`);
}
{
  // the model on a grid: a layer of constant total stress in wall units (nu = 1, u_tau = 1), y+ from 0 to 2,000
  const N = 161, Y = 2000, y = new Float64Array(N);
  { const q = 1.07; let h = (Y * (q - 1)) / (q ** (N - 1) - 1); for (let i = 1; i < N; i++) { y[i] = y[i - 1] + h; h *= q; } y[N - 1] = Y; }
  const nt = new Float64Array(N); for (let i = 0; i < N; i++) nt[i] = 0.2 * SA.kappa * y[i] + 3 * (y[i] / Y); nt[N - 1] = SA.kappa * Y;
  let it, res = 0;
  for (it = 0; it < 4000; it++) {
    const a = new Float64Array(N), b = new Float64Array(N), c = new Float64Array(N), rhs = new Float64Array(N);
    res = 0;
    for (let i = 1; i < N - 1; i++) {
      const hm = y[i] - y[i - 1], hp = y[i + 1] - y[i], hc = 0.5 * (hm + hp);
      const S = 1 / (1 + eddyViscosity(nt[i], 1));
      const { P, D } = sourceTerms(nt[i], 1, S, y[i]);
      const kp = diffusivity(0.5 * (nt[i] + nt[i + 1]), 1) / SA.sigma, km = diffusivity(0.5 * (nt[i] + nt[i - 1]), 1) / SA.sigma;
      const g = (nt[i + 1] - nt[i - 1]) / (hm + hp);
      const R = (kp * (nt[i + 1] - nt[i]) / hp - km * (nt[i] - nt[i - 1]) / hm) / hc + (SA.cb2 / SA.sigma) * g * g + P - D;
      res = Math.max(res, Math.abs(R));
      const dt = (25 * hc * hc) / (kp + km + 1e-30), dD = Math.max(0, (2 * D) / Math.max(nt[i], 1e-30));
      a[i] = -kp / hp / hc; c[i] = -km / hm / hc; b[i] = 1 / dt + kp / hp / hc + km / hm / hc + dD; rhs[i] = R;
    }
    const cp = new Float64Array(N), dp = new Float64Array(N), dn = new Float64Array(N);
    for (let i = 1; i < N - 1; i++) { const m = b[i] - c[i] * cp[i - 1]; cp[i] = a[i] / m; dp[i] = (rhs[i] - c[i] * dp[i - 1]) / m; }
    for (let i = N - 2; i >= 1; i--) dn[i] = dp[i] - cp[i] * dn[i + 1];
    for (let i = 1; i < N - 1; i++) nt[i] += dn[i];
    if (res < 1e-11) break;
  }
  let e = 0; for (let i = 1; i < N; i++) e = Math.max(e, Math.abs(nt[i] / (SA.kappa * y[i]) - 1));
  check("solved on a grid, a constant-stress layer settles", res < 1e-11, `${it} iterations, residual ${res.toExponential(2)}`);
  check("its nut~ is kappa y+ from the wall to y+ = 2,000", e < 1e-9, `largest |nut~/(kappa y+) − 1| ${e.toExponential(2)}`);
  // its velocity: du+/dy+ = 1/(1 + nu_t), nut~ linear between nodes, Gauss-Legendre per cell
  let up = 0, eu = 0;
  for (let i = 1; i < N; i++) {
    const a = y[i - 1], b = y[i];
    for (const [x, w] of GL) { const t = 0.5 * (1 + x), nn = nt[i - 1] + t * (nt[i] - nt[i - 1]); up += 0.5 * (b - a) * w / (1 + eddyViscosity(nn, 1)); }
    eu = Math.max(eu, Math.abs(up - lawOfTheWallUplus(b)));
  }
  check("its velocity is eq. 33's, to y+ = 2,000", eu < 1e-6, `largest |u+ − eq. 33| ${eu.toExponential(2)}`);
}

/* ── 4. The flat plate ────────────────────────────────────────────── */
console.log("\n4. The flat plate: NASA TMR case 2DZP, boundary-layer equations marched along the plate");
/** Zero-pressure-gradient boundary layer, incompressible, x and y in plate lengths, U = 1, nu = 1/Re.
 *  Second-order backward differences in x, central (upwind where the cell Péclet number passes 2) in y,
 *  Newton on (u, nut~) at each station with a 2×2 block-tridiagonal Jacobian, v from continuity. */
function march({ Re, chiInf, NY = 161, NX = 1000, X1 = 2, keepAt = [] }) {
  const nu = 1 / Re, nInf = chiInf * nu, Y1 = 2e-7, YMAX = 0.08;
  const y = new Float64Array(NY);
  { let lo = 1.0001, hi = 2;
    for (let k = 0; k < 200; k++) { const q = 0.5 * (lo + hi); (Y1 * (q ** (NY - 1) - 1)) / (q - 1) > YMAX ? (hi = q) : (lo = q); }
    const q = 0.5 * (lo + hi); let h = Y1; for (let j = 1; j < NY; j++) { y[j] = y[j - 1] + h; h *= q; } }
  const xs = new Float64Array(NX);
  { const x0 = 1e-6, h0 = 1e-7; let lo = 1.0001, hi = 2;
    for (let k = 0; k < 200; k++) { const q = 0.5 * (lo + hi); x0 + (h0 * (q ** (NX - 1) - 1)) / (q - 1) > X1 ? (hi = q) : (lo = q); }
    const q = 0.5 * (lo + hi); xs[0] = x0; let h = h0; for (let i = 1; i < NX; i++) { xs[i] = xs[i - 1] + h; h *= q; } xs[NX - 1] = X1; }
  let u = new Float64Array(NY).fill(1), n = new Float64Array(NY).fill(nInf); u[0] = 0; n[0] = 0;
  let u1 = Float64Array.from(u), n1 = Float64Array.from(n), u2 = Float64Array.from(u), n2 = Float64Array.from(n);
  const v = new Float64Array(NY), cen = new Uint8Array(NY);
  let bd = [0, 0, 0];
  const src = (nC, S, d) => { const t = sourceTerms(nC, nu, S, d); return t.P - t.D; };
  function F(j, uL, uC, uR, nL, nC, nR) {
    const hm = y[j] - y[j - 1], hp = y[j + 1] - y[j], hc = 0.5 * (hm + hp), vj = v[j];
    const mp = nu + 0.5 * (eddyViscosity(nC, nu) + eddyViscosity(nR, nu)), mm = nu + 0.5 * (eddyViscosity(nC, nu) + eddyViscosity(nL, nu));
    const kp = diffusivity(0.5 * (nC + nR), nu) / SA.sigma, km = diffusivity(0.5 * (nC + nL), nu) / SA.sigma;
    const dyu = cen[j] ? (uR - uL) / (hp + hm) : vj > 0 ? (uC - uL) / hm : (uR - uC) / hp;
    const dyn = cen[j] ? (nR - nL) / (hp + hm) : vj > 0 ? (nC - nL) / hm : (nR - nC) / hp;
    const Fu = uC * (bd[0] * uC + bd[1] * u1[j] + bd[2] * u2[j]) + vj * dyu - (mp * (uR - uC) / hp - mm * (uC - uL) / hm) / hc;
    if (chiInf === 0) return [Fu, 0];
    const S = Math.abs((uR - uL) / (hp + hm)), g = (nR - nL) / (hp + hm);
    const Fn = uC * (bd[0] * nC + bd[1] * n1[j] + bd[2] * n2[j]) + vj * dyn - (kp * (nR - nC) / hp - km * (nC - nL) / hm) / hc
      - (SA.cb2 / SA.sigma) * g * g - src(nC, S, y[j]);
    return [Fu, Fn];
  }
  const A = new Float64Array(NY * 4), B = new Float64Array(NY * 4), C = new Float64Array(NY * 4), R = new Float64Array(NY * 2);
  const Cp = new Float64Array(NY * 4), Dp = new Float64Array(NY * 2), X = new Float64Array(NY * 2);
  const wallSlope = (uu) => { const h1 = y[1], h2 = y[2] - y[1]; return (-(2 * h1 + h2) / (h1 * (h1 + h2))) * uu[0] + ((h1 + h2) / (h1 * h2)) * uu[1] - (h1 / (h2 * (h1 + h2))) * uu[2]; };
  const cf = new Float64Array(NX), kept = [];
  let notConverged = 0, finite = true, worstLeft = 0, worstLeftN = 0, lastDu = 0, lastDn = 0;
  for (let i = 1; i < NX; i++) {
    const dx = xs[i] - xs[i - 1], dxp = i > 1 ? xs[i - 1] - xs[i - 2] : dx, w = dx / dxp;
    bd = i > 1 ? [(1 + 2 * w) / (1 + w) / dx, -(1 + w) / dx, (w * w) / (1 + w) / dx] : [1 / dx, -1 / dx, 0];
    u2 = u1; n2 = n1; u1 = Float64Array.from(u); n1 = Float64Array.from(n);
    let ok = false;
    for (let it = 0; it < 60 && !ok; it++) {
      v[0] = 0;
      for (let j = 1; j < NY; j++) { const dd = (k) => bd[0] * u[k] + bd[1] * u1[k] + bd[2] * u2[k]; v[j] = v[j - 1] - 0.5 * (dd(j) + dd(j - 1)) * (y[j] - y[j - 1]); }
      if (it < 4) for (let j = 1; j < NY - 1; j++) { const h = Math.max(y[j] - y[j - 1], y[j + 1] - y[j]); cen[j] = (Math.abs(v[j]) * h) / (nu + eddyViscosity(n[j], nu)) < 2 ? 1 : 0; }
      for (let j = 1; j < NY - 1; j++) {
        const base = F(j, u[j - 1], u[j], u[j + 1], n[j - 1], n[j], n[j + 1]);
        R[2 * j] = -base[0]; R[2 * j + 1] = -base[1];
        const vars = [u[j - 1], u[j], u[j + 1], n[j - 1], n[j], n[j + 1]];
        for (let q = 0; q < 6; q++) {
          const isN = q >= 3, which = q % 3;
          if ((which === 0 && j === 1) || (which === 2 && j === NY - 2)) continue;
          const h = 1e-7 * (Math.abs(vars[q]) + (isN ? 10 * nu : 1e-3)), vp = vars.slice(); vp[q] += h;
          const f = F(j, vp[0], vp[1], vp[2], vp[3], vp[4], vp[5]), col = isN ? 1 : 0, T = which === 0 ? A : which === 1 ? B : C;
          T[4 * j + col] = (f[0] - base[0]) / h; T[4 * j + 2 + col] = (f[1] - base[1]) / h;
        }
        if (chiInf === 0) { B[4 * j + 3] = 1; R[2 * j + 1] = 0; A[4 * j + 3] = 0; C[4 * j + 3] = 0; }
      }
      for (let j = 1; j < NY - 1; j++) {
        let b00 = B[4 * j], b01 = B[4 * j + 1], b10 = B[4 * j + 2], b11 = B[4 * j + 3], r0 = R[2 * j], r1 = R[2 * j + 1];
        if (j > 1) {
          const a00 = A[4 * j], a01 = A[4 * j + 1], a10 = A[4 * j + 2], a11 = A[4 * j + 3], k = 4 * (j - 1), m = 2 * (j - 1);
          b00 -= a00 * Cp[k] + a01 * Cp[k + 2]; b01 -= a00 * Cp[k + 1] + a01 * Cp[k + 3];
          b10 -= a10 * Cp[k] + a11 * Cp[k + 2]; b11 -= a10 * Cp[k + 1] + a11 * Cp[k + 3];
          r0 -= a00 * Dp[m] + a01 * Dp[m + 1]; r1 -= a10 * Dp[m] + a11 * Dp[m + 1];
        }
        const det = b00 * b11 - b01 * b10, i00 = b11 / det, i01 = -b01 / det, i10 = -b10 / det, i11 = b00 / det;
        const c00 = C[4 * j], c01 = C[4 * j + 1], c10 = C[4 * j + 2], c11 = C[4 * j + 3];
        Cp[4 * j] = i00 * c00 + i01 * c10; Cp[4 * j + 1] = i00 * c01 + i01 * c11; Cp[4 * j + 2] = i10 * c00 + i11 * c10; Cp[4 * j + 3] = i10 * c01 + i11 * c11;
        Dp[2 * j] = i00 * r0 + i01 * r1; Dp[2 * j + 1] = i10 * r0 + i11 * r1;
      }
      let du = 0, dn = 0;
      for (let j = NY - 2; j >= 1; j--) {
        let x0 = Dp[2 * j], x1 = Dp[2 * j + 1];
        if (j < NY - 2) { x0 -= Cp[4 * j] * X[2 * (j + 1)] + Cp[4 * j + 1] * X[2 * (j + 1) + 1]; x1 -= Cp[4 * j + 2] * X[2 * (j + 1)] + Cp[4 * j + 3] * X[2 * (j + 1) + 1]; }
        X[2 * j] = x0; X[2 * j + 1] = x1;
      }
      for (let j = 1; j < NY - 1; j++) { u[j] += X[2 * j]; n[j] += X[2 * j + 1]; du = Math.max(du, Math.abs(X[2 * j])); dn = Math.max(dn, Math.abs(X[2 * j + 1]) / nu); }
      if (!(du < 1e9)) { finite = false; break; }
      lastDu = du; lastDn = dn; ok = du < 1e-12 && dn < 1e-9;
    }
    if (!ok) { notConverged++; worstLeft = Math.max(worstLeft, lastDu); worstLeftN = Math.max(worstLeftN, lastDn); }
    if (!finite) break;
    cf[i] = 2 * nu * wallSlope(u);
    for (const xq of keepAt) if (xs[i - 1] < xq && xs[i] >= xq) {          // the profile at xq, between the two stations
      const t = (xq - xs[i - 1]) / (xs[i] - xs[i - 1]);
      kept.push({ x: xq, u: u.map((q, j) => u1[j] + t * (q - u1[j])), n: n.map((q, j) => n1[j] + t * (q - n1[j])) });
    }
  }
  const cfAt = (xq) => { const k = xs.findIndex((x) => x >= xq); return cf[k - 1] + ((cf[k] - cf[k - 1]) * (xq - xs[k - 1])) / (xs[k] - xs[k - 1]); };
  return { y, xs, cf, cfAt, kept, nu, notConverged, worstLeft, worstLeftN, finite, wallSlope };
}

{
  const lam = march({ Re: 5e6, chiInf: 0, X1: 1 });
  const pts = [0.01, 0.1, 1].map((x) => ({ x, cf: lam.cfAt(x), bl: 0.664115 / Math.sqrt(x * 5e6) }));
  const worst = Math.max(...pts.map((p) => rel(p.cf, p.bl)));
  check("laminar (nut~ = 0): the march's cf is Blasius's 0.664/√Re_x to 0.2 %, Re_x 5×10⁴ to 5×10⁶",
    lam.finite && worst < 0.002, pts.map((p) => `Re_x ${(p.x * 5e6).toExponential(0)}: ${p.cf.toFixed(6)} vs ${p.bl.toFixed(6)}`).join("; "));
}
{
  const XQ = 0.970084071;
  const t0 = Date.now();
  const tur = march({ Re: 5e6, chiInf: 3, X1: 1, keepAt: [XQ] });
  const secs = Date.now() - t0;   // wall-clock, printed in ms for the report's normaliser (CHG-149)
  check("turbulent: the march converges at every station", tur.finite && tur.notConverged === 0, `${tur.notConverged} stations short of 1e-12 (last update ${tur.worstLeft.toExponential(1)} in u, ${tur.worstLeftN.toExponential(1)} nu in nut~), ${secs} ms`);
  // TMR, FlatPlate_validation/cf_incomp_results_sa.dat, finest grid (545×385): FUN3D incompressible 2.729090163e-3,
  // SC/TETRA 2.72937e-3. Their mean is the reference.
  const ref = 0.5 * (2.729090163e-3 + 2.72937e-3), cf97 = tur.cfAt(XQ);
  check("cf at x = 0.97008 is the TMR's incompressible SA result to 1 %", rel(cf97, ref) < 0.01,
    `${cf97.toFixed(7)} vs ${ref.toFixed(7)} (${(100 * (cf97 / ref - 1)).toFixed(2)} %)`);
  const k = tur.kept[0];
  let peak = 0; for (let j = 0; j < tur.y.length; j++) peak = Math.max(peak, eddyViscosity(k.n[j], tur.nu) / tur.nu);
  // TMR FlatPlate/SA/mut_0.97.dat, finest grid: peak mu_t/mu 208.316 (CFL3D) and 208.333 (FUN3D) at x = 0.970
  // 0.75 %: this march is +0.32 %; the profile of the next station instead (x 0.0125 downstream) is +0.89 %
  check("the peak eddy viscosity there is the TMR's 208.3 nu to 0.75 %", rel(peak, 208.32) < 0.0075, `${peak.toFixed(2)} nu`);
  // TMR FlatPlate/SA/find_peak_mut.dat: mu_t/mu 0.21054 in the free stream (nut~ = 3 nu there)
  const top = eddyViscosity(k.n[tur.y.length - 1], tur.nu) / tur.nu;
  check("outside the layer nu_t is the TMR's free-stream 0.2105 nu to 0.5 %", rel(top, 0.21054) < 0.005, `${top.toFixed(5)} nu`);
  const ut = Math.sqrt(tur.nu * tur.wallSlope(k.u));
  const rows = [1, 5, 10, 30].map((yq) => {
    const j = tur.y.findIndex((yy) => (yy * ut) / tur.nu >= yq), yp = (tur.y[j] * ut) / tur.nu;
    return { yp, up: k.u[j] / ut, law: lawOfTheWallUplus(yp), ratio: k.n[j] / (SA.kappa * ut * tur.y[j]) };
  });
  const wu = Math.max(...rows.map((r) => rel(r.up, r.law)));
  check("its inner layer is the law of the wall: u+ within 0.5 % of eq. 33 from y+ 1 to 30", wu < 0.005,
    rows.map((r) => `y+ ${r.yp.toFixed(1)}: ${r.up.toFixed(3)}/${r.law.toFixed(3)}`).join(", "));
  const wn = Math.max(...rows.map((r) => Math.abs(r.ratio - 1)));
  check("and nut~ is kappa u_tau y there to 1 %", wn < 0.01, rows.map((r) => r.ratio.toFixed(4)).join(", "));
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("SPALART-ALLMARAS GATE FAILED"); process.exit(1); }
console.log("SPALART-ALLMARAS GATE PASSED");
