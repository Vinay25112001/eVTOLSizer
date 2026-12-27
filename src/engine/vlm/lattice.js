/* A vortex lattice for a flat wing (CHG-105, WT-4 part 1).

   The method is that of NASA TN D-6142 (R. J. Margason and J. E. Lamar, "Vortex-Lattice FORTRAN Program for
   Estimating Subsonic Aerodynamic Characteristics of Complex Planforms", 1971), Parts I-III:

   - The wing is cut into chordwise rows (strips) and each row into elemental panels. Each panel carries one horseshoe
     vortex: a bound vortex on the panel's quarter-chord line, swept with it, and two trailing legs that run from its
     ends to infinity parallel to the free stream.
   - The control point is at the midspan of the panel's three-quarter-chord line. There the velocity the whole lattice
     induces normal to the wing cancels the free stream's (the tangency condition), which gives one linear equation
     per panel for the panels' circulations.
   - Symmetric loading: only the right half is solved, each panel's influence taken together with that of its mirror
     image on the left half.
   - Compressibility by the Prandtl-Glauert rule applied to the planform, as TN D-6142 applies it: the problem at Mach
     M is the incompressible one on the planform stretched in x by 1/beta, beta = sqrt(1 - M^2); the lift-curve slope
     is that wing's (on its own, stretched, area) divided by beta. (Here the same thing is done the equivalent way: y is shrunk by beta and x kept.)
   - Lift from the Kutta-Joukowski theorem on each bound vortex, with the free stream only (linear theory).

   The velocity a straight vortex segment induces is the Biot-Savart law in vector form, written here for this
   module; TN D-6142's eqs. (7)-(10) are the same law in closed form for its geometry. validation/wing-lattice.mjs
   reproduces TN D-6142's sample case 5 (61 horseshoes, Mach 0.54): its lift-curve slope, centres of lift and span
   loading to the last printed digit, its panel table to the printed digit or within one unit of it.

   WHAT IS LEFT OUT. The wing is flat and thin: no dihedral, no twist, no camber, no thickness, no fuselage, nacelle or
   rotor. The flow is inviscid and attached, so nothing here knows about stall or viscous drag. The loading solved for
   is the additional loading per radian of angle of attack.

   Units: whatever length the caller uses; circulations are per unit free-stream speed. */

const FOURPI = 4 * Math.PI;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* Velocity at P induced by a straight vortex segment from A to B of unit circulation (right-hand rule along A->B).
   Zero on the segment's own line, where the law has no finite value and TN D-6142 drops the filament. */
export function segmentVelocity(P, A, B) {
  const r1 = sub(P, A), r2 = sub(P, B), r0 = sub(B, A), c = cross(r1, r2), c2 = dot(c, c);
  const n1 = Math.sqrt(dot(r1, r1)), n2 = Math.sqrt(dot(r2, r2)), l2 = dot(r0, r0);
  if (!(c2 > 1e-14 * l2 * l2) || n1 === 0 || n2 === 0) return [0, 0, 0];
  const k = (dot(r0, r1) / n1 - dot(r0, r2) / n2) / (FOURPI * c2);
  return [c[0] * k, c[1] * k, c[2] * k];
}

/* Velocity at P induced by a semi-infinite vortex line of unit circulation that starts at A and runs to +infinity
   along +x (the free stream's direction). */
export function trailingVelocity(P, A) {
  const r = sub(P, A), c = [0, -r[2], r[1]], c2 = c[1] * c[1] + c[2] * c[2], n = Math.sqrt(dot(r, r));
  if (!(c2 > 1e-14 * n * n) || n === 0) return [0, 0, 0];
  const k = (1 + r[0] / n) / (FOURPI * c2);
  return [0, c[1] * k, c[2] * k];
}

/* A horseshoe of unit circulation: in from +infinity to A, bound A -> B, out from B to +infinity. */
export function horseshoeVelocity(P, A, B) {
  const a = trailingVelocity(P, A), s = segmentVelocity(P, A, B), b = trailingVelocity(P, B);
  return [s[0] + b[0] - a[0], s[1] + b[1] - a[1], s[2] + b[2] - a[2]];
}

/* Gaussian elimination with partial pivoting; M is n x n (rows), b length n. Returns x, or null if singular. */
export function solveLinear(M, b) {
  const n = b.length, A = M.map((r, i) => [...r, b[i]]);
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (!(Math.abs(A[p][k]) > 0)) return null;
    if (p !== k) { const t = A[k]; A[k] = A[p]; A[p] = t; }
    const Ak = A[k], piv = Ak[k];
    for (let i = k + 1; i < n; i++) {
      const Ai = A[i], f = Ai[k] / piv;
      if (f !== 0) for (let j = k; j <= n; j++) Ai[j] -= f * Ak[j];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = A[i][n];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j];
    x[i] = s / A[i][i];
  }
  return x;
}

/* Solve the lattice of a flat, symmetric wing.

   rows   the right half's chordwise rows, root to tip: [{ ya, yb, nc }], 0 <= ya < yb, in the caller's length.
   edgeX  (y, f, row) -> x of the point at chord fraction f (0 leading edge, 1 trailing edge) at span station y, on
          that row's edges (x positive aft). A row's edges may be any straight lines between its two stations.
   mach   free-stream Mach number, 0 <= mach < 1.

   Returns the panels (physical coordinates), their circulations for 1 rad angle of attack and unit free-stream
   speed, and each row's total. */
export function solveLattice({ rows, edgeX, mach = 0 }) {
  if (!(mach >= 0 && mach < 1)) throw new Error("solveLattice: Mach must lie in [0, 1)");
  const beta = Math.sqrt(1 - mach * mach), panels = [];
  // transformed point: x kept, y shrunk by beta (TN D-6142's x stretch by 1/beta, scaled by beta)
  const at = (y, f, row) => [edgeX(y, f, row), y * beta, 0];
  rows.forEach((row, ri) => {
    for (let k = 0; k < row.nc; k++) {
      const f1 = (k + 0.25) / row.nc, f3 = (k + 0.75) / row.nc;
      const A = at(row.ya, f1, row), B = at(row.yb, f1, row);
      const Ca = at(row.ya, f3, row), Cb = at(row.yb, f3, row);
      panels.push({ row: ri, k, A, B, C: [(Ca[0] + Cb[0]) / 2, (Ca[1] + Cb[1]) / 2, 0],
        // physical coordinates of the bound vortex, for forces and drawing
        xa: A[0], xb: B[0], ya: row.ya, yb: row.yb });
    }
  });
  const n = panels.length, M = new Array(n), rhs = new Array(n);
  for (let i = 0; i < n; i++) {
    const P = panels[i].C, Mi = new Array(n);
    for (let j = 0; j < n; j++) {
      const q = panels[j];
      // the mirror image on the left half runs from the image of B to the image of A, so its circulation has the
      // same sense: a symmetric loading
      const w = horseshoeVelocity(P, q.A, q.B)[2] + horseshoeVelocity(P, [q.B[0], -q.B[1], 0], [q.A[0], -q.A[1], 0])[2];
      Mi[j] = w;
    }
    M[i] = Mi;
    rhs[i] = -1;          // the induced w cancels the free stream's U sin(alpha) ~ U alpha, alpha = 1 rad, U = 1
  }
  const g = solveLinear(M, rhs);
  if (!g) throw new Error("solveLattice: singular lattice");
  const strips = rows.map((row) => ({ ya: row.ya, yb: row.yb, nc: row.nc, G: 0 }));
  panels.forEach((p, j) => { p.g = g[j]; strips[p.row].G += g[j]; });
  return { beta, mach, panels, strips };
}

/* Forces of a solved lattice, linear theory (Kutta-Joukowski with the free stream).

   S      reference area of the whole wing
   b2     semi-span

   CLa    lift-curve slope, per radian, on S
   ycp    spanwise centre of the right half's lift (same length unit; divide by b2 for a fraction)
   xcp    chordwise centre of the lift (x positive aft); for a flat wing it does not move with angle of attack,
          so it is the wing's aerodynamic centre
   spanLoad  per row: y at the row's middle, and c cl / (c_av CL), c_av = S / (2 b2), the span-load coefficient of
          TN D-6142's "additional loading" table */
export function latticeForces(sol, { S, b2 }) {
  let Lh = 0, Ly = 0, Lx = 0;
  for (const p of sol.panels) {
    const l = p.g * (p.yb - p.ya);                        // physical span of the bound vortex; x is kept by the transform
    Lh += l; Ly += l * (p.ya + p.yb) / 2; Lx += l * (p.xa + p.xb) / 2;
  }
  // transformed circulations are per unit beta of physical: CL_alpha = 2 (2 Lh) / (beta S)
  const CLa = 4 * Lh / (sol.beta * S);
  const Gmean = sol.strips.reduce((s, r) => s + r.G * (r.yb - r.ya), 0) / b2;
  const spanLoad = sol.strips.map((r) => ({ y: (r.ya + r.yb) / 2, sl: r.G / Gmean }));
  return { CLa, ycp: Ly / Lh, xcp: Lx / Lh, spanLoad };
}

/* Span efficiency in the far field (Trefftz plane), from the rows' circulations.

   Munk's far-field result (TN D-6142 eq. 60) needs a continuous span loading. Here the loading is the Glauert sine
   series Gamma(theta) = sum a_n sin(n theta), y = b2 cos(theta), odd n only for a symmetric wing, fitted by least
   squares to each row's AVERAGE circulation across its span (the integral of the series over the row, divided by its
   width). Then e = a_1^2 / sum(n a_n^2), which cannot exceed 1: the elliptic loading is the planar minimum of
   induced drag. `harmonics` odd terms are fitted (default: half the number of rows, at least 3). */
export function spanEfficiency(sol, b2, harmonics) {
  const rows = sol.strips, m = Math.max(1, Math.min(rows.length, harmonics ?? Math.max(3, Math.floor(rows.length / 2))));
  const odd = (k) => 2 * k + 1;
  // integral of sin(n theta) dy over [ya, yb], y = b2 cos(theta), dy = -b2 sin(theta) dtheta
  const F = (n, t) => n === 1 ? t / 2 - Math.sin(2 * t) / 4 : Math.sin((n - 1) * t) / (2 * (n - 1)) - Math.sin((n + 1) * t) / (2 * (n + 1));
  const I = (n, ya, yb) => b2 * (F(n, Math.acos(Math.min(1, ya / b2))) - F(n, Math.acos(Math.min(1, yb / b2))));
  const A = rows.map((r) => Array.from({ length: m }, (_, k) => I(odd(k), r.ya, r.yb) / (r.yb - r.ya)));
  const AtA = Array.from({ length: m }, () => new Array(m).fill(0)), Atb = new Array(m).fill(0);
  A.forEach((row, i) => { for (let p = 0; p < m; p++) { Atb[p] += row[p] * rows[i].G; for (let q = 0; q < m; q++) AtA[p][q] += row[p] * row[q]; } });
  const a = solveLinear(AtA, Atb);
  if (!a) return null;
  let den = 0;
  a.forEach((v, k) => { den += odd(k) * v * v; });
  return { e: (a[0] * a[0]) / den, a };
}

/* The same quantity by the plain discrete Trefftz-plane sum, for checking: a trailing vortex at every row edge with
   the jump in circulation, the downwash at each row's middle, induced drag = (rho/2) sum Gamma (-w) dy. For a coarse
   lattice it can come out above 1. Returns e. */
export function spanEfficiencyMidpoint(sol, b2) {
  const R = sol.strips, vort = [];
  R.forEach((r) => { vort.push({ y: r.ya, s: r.G }, { y: r.yb, s: -r.G }, { y: -r.ya, s: -r.G }, { y: -r.yb, s: r.G }); });
  let D = 0, L = 0;
  for (const r of R) {
    const ym = (r.ya + r.yb) / 2, dy = r.yb - r.ya;
    let w = 0;
    for (const v of vort) { const d = ym - v.y; if (d !== 0) w -= v.s / (2 * Math.PI * d); }
    D += -r.G * w * dy; L += r.G * dy;
  }
  // both halves: L = 2 L, D = 2 * (1/2) * D_half; CDi/CL^2 = D qS / L^2 with q = 1/2, then e = CL^2/(pi A CDi), A = (2 b2)^2 / S
  const S = 1, CL = (2 * 2 * L) / S, CDi = (2 * 0.5 * D * 2) / S, A = (2 * b2) ** 2 / S;
  return (CL * CL) / (Math.PI * A * CDi);
}
