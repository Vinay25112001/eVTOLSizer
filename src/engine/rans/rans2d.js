/* =====================================================================
   STEADY INCOMPRESSIBLE RANS IN 2-D (CHG-124)
   =====================================================================
   A cell-centred finite-volume solver of the incompressible Reynolds-
   averaged Navier-Stokes equations with the Spalart-Allmaras model
   (./spalart-allmaras.js, CHG-123), on one structured block: a C-grid
   round an airfoil or an H-grid over a flat plate. Units: free-stream
   speed 1, chord (or plate unit length) 1, nu = 1/Re, kinematic pressure
   p/rho with p = 0 in the free stream.

   THE METHOD is Rogers' (NASA TM-102199, 1990; artificial compressibility
   after Chorin, as in INS2D, Rogers & Kwak NASA TM-101051):
   - dp/dtau = -beta div u makes the steady equations hyperbolic in pseudo-
     time tau (ch. 2).
   - The convective flux is split by flux differences, third order upwind
     biased (ch. 3, eq. 3.2-3.7): E~ = (E_L + E_R - phi)/2 with
     phi = -(dE+_{i-1/2} - dE+_{i+1/2} + dE-_{i+1/2} - dE-_{i+3/2})/3, the
     split dE+- from the eigensystem of App. B (B.8-B.12) at the arithmetic
     mean state (which has the Roe property, dE+ + dE- = E_R - E_L), with
     Buning and Steger's smoothing lambda+- = (lambda +- sqrt(lambda^2 +
     eps))/2. Here eps is scaled by |S|^2 so it is per unit face area. At a
     face with a missing second neighbour the flux is first order.
   - The viscous flux has the full stress nu_eff (grad u + grad u^T), which
     nonconstant viscosity needs (App. A, eq. A.5). The face gradient is the
     mean of the two cells' Green-Gauss gradients with its component along
     the line between the centroids replaced by the two-point difference.
   - Implicit pseudo-time Euler with local time steps. The Jacobian is the
     first-order one (ch. 4, eq. 4.2-4.4: Barth's and Yee's approximations),
     viscous terms orthogonal only (eq. 4.5), solved by Gauss-Seidel line
     relaxation along j (eq. 4.6). On a C-grid each wake line starts at the
     outer boundary above the cut, crosses the cut and runs back out below,
     so the cut is coupled implicitly. Each line's block LU is formed once
     per iteration and reused by every sweep.
   - Boundaries by ghost cells (ch. 5): wall (no slip, dp/dn = 0), symmetry,
     far field (free stream in the ghost; the upwind flux keeps only the
     incoming characteristics), inflow by total pressure and flow direction
     (eq. 5.2, first set) or by velocity (second set), outflow by static
     pressure. Wall and symmetry faces carry pressure only in the
     convective flux.

   ONE CHANGE FROM THE REPORT, FOUND IN CHG-124: the implicit operator's |A|
   uses its own smoothing epsJ = 0.25 (the residual keeps eps = 0.01). With
   eps = 0.01 the first-order block operator is only weakly diagonally
   dominant and the line Gauss-Seidel diverges at large pseudo-time steps
   (shown on uniform flow on TMR's NACA 0012 grid). The steady answer does
   not depend on the implicit operator, only the path to it does.

   THE TURBULENCE MODEL is loosely coupled: its own implicit scalar line
   solve after the mean flow's, first-order upwind advection, diffusion by
   the identity (1/sigma)[div((nu + nut~ + cb2 nut~) grad nut~) -
   cb2 nut~ lap nut~], the destruction's slope on the diagonal.

   Verified against NASA's Turbulence Modeling Resource (TMR) in
   validation/rans2d.mjs. The grids TMR publishes there are CC0 1.0.
   ===================================================================== */
import { SA, eddyViscosity, diffusivity, sourceTerms } from "./spalart-allmaras.js";

export const BC = Object.freeze({ INTERIOR: 0, WALL: 1, SYM: 2, FAR: 3, IN: 4, OUT: 5, IN0: 6 });
// IN: velocity given (TM-102199 eq. 5.2, second set); IN0: total pressure and flow direction given (first set)
const BCNAME = { wall: BC.WALL, sym: BC.SYM, far: BC.FAR, in: BC.IN, out: BC.OUT, in0: BC.IN0 };

/** Grid { NI, NJ, x, y } (points, i fastest) and bc { iMin(j), iMax(j), jMin(i), jMax(i) } -> 'wall' | 'sym' | 'far' |
 *  'in' | 'in0' | 'out' | 'cut' (jMin only: a C-grid's wake, cell i paired with cell NI-2-i). */
export function buildMesh(g, bc) {
  const { NI, NJ, x, y } = g, nci = NI - 1, ncj = NJ - 1, nc = nci * ncj;
  const P = (i, j) => i + j * NI, C = (i, j) => i + j * nci;
  const xc = new Float64Array(nc), yc = new Float64Array(nc), vol = new Float64Array(nc);
  let neg = 0;
  for (let j = 0; j < ncj; j++) for (let i = 0; i < nci; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    const A1 = 0.5 * ((x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a]));
    const A2 = 0.5 * ((x[c] - x[a]) * (y[d] - y[a]) - (x[d] - x[a]) * (y[c] - y[a]));
    const A = A1 + A2, k = C(i, j);
    xc[k] = (A1 * (x[a] + x[b] + x[c]) + A2 * (x[a] + x[c] + x[d])) / (3 * A);
    yc[k] = (A1 * (y[a] + y[b] + y[c]) + A2 * (y[a] + y[c] + y[d])) / (3 * A);
    vol[k] = Math.abs(A); if (A < 0) neg++;
  }
  if (neg !== 0 && neg !== nc) throw new Error(`mixed cell orientation (${neg} of ${nc})`);
  const nb = new Int32Array(4 * nc).fill(-1);              // neighbour of cell k on side s: 0 i-, 1 i+, 2 j-, 3 j+
  const F = { L1: [], R1: [], sL: [], sR: [], Sx: [], Sy: [], xm: [], ym: [], type: [] };
  const G = { inC: [], type: [], nx: [], ny: [], xc: [], yc: [] };
  const cx = (k) => (k < nc ? xc[k] : G.xc[k - nc]), cy = (k) => (k < nc ? yc[k] : G.yc[k - nc]);
  const edge = (a, b) => [y[b] - y[a], -(x[b] - x[a]), 0.5 * (x[a] + x[b]), 0.5 * (y[a] + y[b])];
  function addInterior(L, sL, R, sR, a, b) {
    let [Sx, Sy, xm, ym] = edge(a, b);
    if (Sx * (xc[R] - xc[L]) + Sy * (yc[R] - yc[L]) < 0) { Sx = -Sx; Sy = -Sy; }
    F.L1.push(L); F.R1.push(R); F.sL.push(sL); F.sR.push(sR); F.Sx.push(Sx); F.Sy.push(Sy); F.xm.push(xm); F.ym.push(ym);
    F.type.push(BC.INTERIOR); nb[4 * L + sL] = R; nb[4 * R + sR] = L;
  }
  function addBoundary(L, sL, a, b, name) {
    const type = BCNAME[name]; if (type === undefined) throw new Error(`unknown boundary '${name}'`);
    let [Sx, Sy, xm, ym] = edge(a, b);
    if (Sx * (xm - xc[L]) + Sy * (ym - yc[L]) < 0) { Sx = -Sx; Sy = -Sy; }
    const s = Math.hypot(Sx, Sy), nx = Sx / s, ny = Sy / s, dn = (xm - xc[L]) * nx + (ym - yc[L]) * ny;
    const k = nc + G.inC.length;                             // the ghost: the cell's centroid mirrored in the face
    G.inC.push(L); G.type.push(type); G.nx.push(nx); G.ny.push(ny); G.xc.push(xc[L] + 2 * dn * nx); G.yc.push(yc[L] + 2 * dn * ny);
    F.L1.push(L); F.R1.push(k); F.sL.push(sL); F.sR.push(-1); F.Sx.push(Sx); F.Sy.push(Sy); F.xm.push(xm); F.ym.push(ym);
    F.type.push(type); nb[4 * L + sL] = k;
  }
  const near = (a, b) => Math.abs(x[a] - x[b]) + Math.abs(y[a] - y[b]) < 1e-10 * (1 + Math.abs(x[a]));
  for (let i = 0; i < nci; i++) if (bc.jMin(i) === "cut") {
    const m = nci - 1 - i;
    if (!near(P(i, 0), P(NI - 1 - i, 0)) || !near(P(i + 1, 0), P(NI - 2 - i, 0))) throw new Error(`cut points do not match at i=${i}`);
    if (bc.jMin(m) !== "cut") throw new Error("cut not symmetric");
    if (i < m) addInterior(C(i, 0), 2, C(m, 0), 2, P(i, 0), P(i + 1, 0));
  }
  for (let j = 0; j < ncj; j++) for (let i = 0; i < NI; i++) {
    const a = P(i, j), b = P(i, j + 1);
    if (i === 0) addBoundary(C(0, j), 0, a, b, bc.iMin(j));
    else if (i === NI - 1) addBoundary(C(nci - 1, j), 1, a, b, bc.iMax(j));
    else addInterior(C(i - 1, j), 1, C(i, j), 0, a, b);
  }
  for (let j = 0; j < NJ; j++) for (let i = 0; i < nci; i++) {
    const a = P(i, j), b = P(i + 1, j);
    if (j === 0) { const t = bc.jMin(i); if (t !== "cut") addBoundary(C(i, 0), 2, a, b, t); }
    else if (j === NJ - 1) addBoundary(C(i, ncj - 1), 3, a, b, bc.jMax(i));
    else addInterior(C(i, j - 1), 3, C(i, j), 2, a, b);
  }
  const nf = F.L1.length, ng = G.inC.length;
  const L1 = Int32Array.from(F.L1), R1 = Int32Array.from(F.R1), L2 = new Int32Array(nf), R2 = new Int32Array(nf);
  const W = new Float64Array(nf), DX = new Float64Array(nf), DY = new Float64Array(nf);
  for (let f = 0; f < nf; f++) {
    L2[f] = nb[4 * L1[f] + (F.sL[f] ^ 1)];                  // the second cell upstream on each side, for third order
    R2[f] = R1[f] < nc ? nb[4 * R1[f] + (F.sR[f] ^ 1)] : -1;
    const dL = Math.hypot(F.xm[f] - cx(L1[f]), F.ym[f] - cy(L1[f])), dR = Math.hypot(F.xm[f] - cx(R1[f]), F.ym[f] - cy(R1[f]));
    W[f] = dR / (dL + dR); DX[f] = cx(R1[f]) - cx(L1[f]); DY[f] = cy(R1[f]) - cy(L1[f]);
  }
  const segs = [];                                         // wall distance: nearest point of any wall face
  for (let f = 0; f < nf; f++) if (F.type[f] === BC.WALL) {
    const s = Math.hypot(F.Sx[f], F.Sy[f]), tx = -F.Sy[f] / s, ty = F.Sx[f] / s;
    segs.push([F.xm[f] - 0.5 * s * tx, F.ym[f] - 0.5 * s * ty, F.xm[f] + 0.5 * s * tx, F.ym[f] + 0.5 * s * ty]);
  }
  const dw = new Float64Array(nc).fill(Infinity);
  if (segs.length) for (let k = 0; k < nc; k++) {
    let best = Infinity;
    for (const [ax, ay, bx, by] of segs) {
      const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((xc[k] - ax) * ex + (yc[k] - ay) * ey) / (ex * ex + ey * ey)));
      const d2 = (xc[k] - ax - t * ex) ** 2 + (yc[k] - ay - t * ey) ** 2; if (d2 < best) best = d2;
    }
    dw[k] = Math.sqrt(best);
  }
  return {
    NI, NJ, nci, ncj, nc, ng, nf, xc, yc, vol, nb, L1, R1, L2, R2, W, DX, DY,
    sL: Int32Array.from(F.sL), sR: Int32Array.from(F.sR),
    Sx: Float64Array.from(F.Sx), Sy: Float64Array.from(F.Sy), xm: Float64Array.from(F.xm), ym: Float64Array.from(F.ym),
    type: Int32Array.from(F.type), gIn: Int32Array.from(G.inC), gType: Int32Array.from(G.type),
    gNx: Float64Array.from(G.nx), gNy: Float64Array.from(G.ny), dw,
  };
}

/** Flux-difference split of the jump a -> b across a face of area vector (kx, ky): dE+ into o[0..2], dE- into o[3..5]
 *  (TM-102199 eq. 3.4-3.6 with App. B eq. B.8-B.12, the metric time term zero; mean state (a + b)/2). */
export function split(beta, eps, pa, ua, va, pb, ub, vb, kx, ky, o) {
  const u = 0.5 * (ua + ub), v = 0.5 * (va + vb), dp = pb - pa, du = ub - ua, dv = vb - va;
  const Q = kx * u + ky * v, S2 = kx * kx + ky * ky, c = Math.sqrt(Q * Q + beta * S2);
  const l1 = Q, l2 = Q + c, l3 = Q - c, e = eps * S2;
  const w1 = (ky * u - kx * v) * dp + (-v * l1 - beta * ky) * du + (u * l1 + beta * kx) * dv;   // X^-1 dq (unscaled rows)
  const w2 = -l3 * dp + beta * kx * du + beta * ky * dv;
  const w3 = -l2 * dp + beta * kx * du + beta * ky * dv;
  const r1 = Math.sqrt(l1 * l1 + e), r2 = Math.sqrt(l2 * l2 + e), r3 = Math.sqrt(l3 * l3 + e);
  const f = 1 / (2 * beta * c * c * c), bc2 = beta * c * c;
  const X10 = -2 * beta * c * ky, X11 = (u * l2 + beta * kx) * c, X12 = (u * l3 + beta * kx) * c;
  const X20 = 2 * beta * c * kx, X21 = (v * l2 + beta * ky) * c, X22 = (v * l3 + beta * ky) * c;
  let a1 = 0.5 * (l1 + r1) * w1, a2 = 0.5 * (l2 + r2) * w2, a3 = 0.5 * (l3 + r3) * w3;
  o[0] = f * (bc2 * a2 - bc2 * a3); o[1] = f * (X10 * a1 + X11 * a2 + X12 * a3); o[2] = f * (X20 * a1 + X21 * a2 + X22 * a3);
  a1 = 0.5 * (l1 - r1) * w1; a2 = 0.5 * (l2 - r2) * w2; a3 = 0.5 * (l3 - r3) * w3;
  o[3] = f * (bc2 * a2 - bc2 * a3); o[4] = f * (X10 * a1 + X11 * a2 + X12 * a3); o[5] = f * (X20 * a1 + X21 * a2 + X22 * a3);
}

/** |A| = X diag(sqrt(lambda^2 + eps |S|^2)) X^-1 at velocity (u, v), into m[9] (row-major, unknowns p, u, v). */
export function absA(beta, eps, u, v, kx, ky, m) {
  const Q = kx * u + ky * v, S2 = kx * kx + ky * ky, c = Math.sqrt(Q * Q + beta * S2);
  const l1 = Q, l2 = Q + c, l3 = Q - c, e = eps * S2;
  const r = [Math.sqrt(l1 * l1 + e), Math.sqrt(l2 * l2 + e), Math.sqrt(l3 * l3 + e)];
  const f = 1 / (2 * beta * c * c * c), bc2 = beta * c * c;
  const X = [0, bc2, -bc2, -2 * beta * c * ky, (u * l2 + beta * kx) * c, (u * l3 + beta * kx) * c,
    2 * beta * c * kx, (v * l2 + beta * ky) * c, (v * l3 + beta * ky) * c];
  const Xi = [ky * u - kx * v, -v * l1 - beta * ky, u * l1 + beta * kx, -l3, beta * kx, beta * ky, -l2, beta * kx, beta * ky];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0; for (let k = 0; k < 3; k++) s += X[3 * i + k] * r[k] * Xi[3 * k + j];
    m[3 * i + j] = f * s;
  }
}

function inv3(a, o) {
  const d = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
  const id = 1 / d;
  o[0] = (a[4] * a[8] - a[5] * a[7]) * id; o[1] = (a[2] * a[7] - a[1] * a[8]) * id; o[2] = (a[1] * a[5] - a[2] * a[4]) * id;
  o[3] = (a[5] * a[6] - a[3] * a[8]) * id; o[4] = (a[0] * a[8] - a[2] * a[6]) * id; o[5] = (a[2] * a[3] - a[0] * a[5]) * id;
  o[6] = (a[3] * a[7] - a[4] * a[6]) * id; o[7] = (a[1] * a[6] - a[0] * a[7]) * id; o[8] = (a[0] * a[4] - a[1] * a[3]) * id;
}

export const DEFAULTS = Object.freeze({
  beta: 5, eps: 0.01, epsJ: 0.25, ft2: true, turbulent: true, ntInf: 3, thirdOrder: true, cfl: 1000, cfl0: 1, cflGrow: 1.05,
});

/** The solver on a mesh. opts: nu (= 1/Re), uInf, vInf (free stream, |U| = 1 expected), and DEFAULTS' keys. */
export function makeSolver(mesh, opts) {
  const { nc, ng, nf, nci, ncj, L1, R1, L2, R2, W, DX, DY, Sx, Sy, type, vol, gIn, gType, gNx, gNy, dw, sL: sideL } = mesh;
  const N = nc + ng;
  const o = { ...DEFAULTS, ...opts };
  if (!(o.nu > 0) || !Number.isFinite(o.uInf) || !Number.isFinite(o.vInf)) throw new Error("nu > 0, uInf and vInf are required");
  const { nu, beta, eps, epsJ } = o;
  const uInf = o.uInf, vInf = o.vInf, pInf = 0, ntInf = o.turbulent ? o.ntInf * nu : 0;
  const p = new Float64Array(N), u = new Float64Array(N).fill(uInf), v = new Float64Array(N).fill(vInf);
  const nt = new Float64Array(N).fill(ntInf), nut = new Float64Array(N);
  const gux = new Float64Array(N), guy = new Float64Array(N), gvx = new Float64Array(N), gvy = new Float64Array(N);
  const gnx = new Float64Array(N), gny = new Float64Array(N);
  const R = new Float64Array(3 * nc), Rn = new Float64Array(nc), lam = new Float64Array(nc);
  const Dg = new Float64Array(9 * nc), Of = new Float64Array(36 * nc), dg = new Float64Array(nc), of = new Float64Array(4 * nc);
  const sideR = mesh.sR;
  // ghost fold matrices M (d q_ghost = M d q_cell), 3x3 for p, u, v and a scalar for nut~
  const gM = new Float64Array(9 * ng), gm = new Float64Array(ng);
  for (let g = 0; g < ng; g++) {
    const t = gType[g], m = gM.subarray(9 * g, 9 * g + 9), nx = gNx[g], ny = gNy[g];
    if (t === BC.WALL) { m[0] = 1; m[4] = -1; m[8] = -1; gm[g] = -1; }
    else if (t === BC.SYM) { m[0] = 1; m[4] = 1 - 2 * nx * nx; m[5] = -2 * nx * ny; m[7] = -2 * nx * ny; m[8] = 1 - 2 * ny * ny; gm[g] = 1; }
    else if (t === BC.FAR) { gm[g] = 0; }
    else if (t === BC.IN) { m[0] = 1; gm[g] = 0; }
    else if (t === BC.OUT) { m[4] = 1; m[8] = 1; gm[g] = 1; }
    else if (t === BC.IN0) { gm[g] = 0; }                  // refreshed in setGhosts
  }
  const Uinf = Math.hypot(uInf, vInf), ex = uInf / Uinf, ey = vInf / Uinf, p0Inf = pInf + 0.5 * Uinf * Uinf;
  function setGhosts() {
    for (let g = 0; g < ng; g++) {
      const c = gIn[g], k = nc + g, t = gType[g];
      if (t === BC.WALL) { p[k] = p[c]; u[k] = -u[c]; v[k] = -v[c]; nt[k] = -nt[c]; }
      else if (t === BC.SYM) { const un = u[c] * gNx[g] + v[c] * gNy[g]; p[k] = p[c]; u[k] = u[c] - 2 * un * gNx[g]; v[k] = v[c] - 2 * un * gNy[g]; nt[k] = nt[c]; }
      else if (t === BC.FAR) { p[k] = pInf; u[k] = uInf; v[k] = vInf; nt[k] = ntInf; }
      else if (t === BC.IN) { p[k] = p[c]; u[k] = uInf; v[k] = vInf; nt[k] = ntInf; }
      else if (t === BC.OUT) { p[k] = pInf; u[k] = u[c]; v[k] = v[c]; nt[k] = nt[c]; }
      else if (t === BC.IN0) {     // along the free-stream direction, speed from the cell, p from the total pressure
        const q = Math.max(0, u[c] * ex + v[c] * ey);
        u[k] = q * ex; v[k] = q * ey; p[k] = p0Inf - 0.5 * q * q; nt[k] = ntInf;
        const M = gM.subarray(9 * g, 9 * g + 9); M.fill(0); M[1] = -q * ex; M[2] = -q * ey; M[4] = ex * ex; M[5] = ex * ey; M[7] = ey * ex; M[8] = ey * ey;
      }
    }
  }
  function gradients() {     // Green-Gauss, face values weighted by distance; a ghost takes its cell's gradient
    gux.fill(0); guy.fill(0); gvx.fill(0); gvy.fill(0); gnx.fill(0); gny.fill(0);
    for (let f = 0; f < nf; f++) {
      const L = L1[f], Rr = R1[f], w = W[f], w1 = 1 - w, sx = Sx[f], sy = Sy[f];
      const uf = w * u[L] + w1 * u[Rr], vf = w * v[L] + w1 * v[Rr], nf_ = w * nt[L] + w1 * nt[Rr];
      gux[L] += uf * sx; guy[L] += uf * sy; gvx[L] += vf * sx; gvy[L] += vf * sy; gnx[L] += nf_ * sx; gny[L] += nf_ * sy;
      if (Rr < nc) { gux[Rr] -= uf * sx; guy[Rr] -= uf * sy; gvx[Rr] -= vf * sx; gvy[Rr] -= vf * sy; gnx[Rr] -= nf_ * sx; gny[Rr] -= nf_ * sy; }
    }
    for (let c = 0; c < nc; c++) { const iv = 1 / vol[c]; gux[c] *= iv; guy[c] *= iv; gvx[c] *= iv; gvy[c] *= iv; gnx[c] *= iv; gny[c] *= iv; }
    for (let g = 0; g < ng; g++) { const c = gIn[g], k = nc + g; gux[k] = gux[c]; guy[k] = guy[c]; gvx[k] = gvx[c]; gvy[k] = gvy[c]; gnx[k] = gnx[c]; gny[k] = gny[c]; }
  }
  const sp = new Float64Array(6), sl = new Float64Array(6), sr = new Float64Array(6), mA = new Float64Array(9);
  const JL = new Float64Array(9), JR = new Float64Array(9), AL = new Float64Array(9), AR = new Float64Array(9);
  const forces = { fx: 0, fy: 0, fpx: 0, fpy: 0 };
  const wallTau = new Float64Array(nf), wallP = new Float64Array(nf);
  const saOpt = { withFt2: o.ft2 };
  function residual(wantJac) {
    setGhosts(); gradients();
    for (let k = 0; k < N; k++) nut[k] = o.turbulent ? eddyViscosity(nt[k], nu) : 0;
    R.fill(0); Rn.fill(0); lam.fill(0);
    if (wantJac) { Dg.fill(0); Of.fill(0); dg.fill(0); of.fill(0); }
    forces.fx = forces.fy = forces.fpx = forces.fpy = 0;
    for (let f = 0; f < nf; f++) {
      const L = L1[f], Rr = R1[f], t = type[f], kx = Sx[f], ky = Sy[f], S2 = kx * kx + ky * ky;
      const dx = DX[f], dy = DY[f], l2 = dx * dx + dy * dy, sd = kx * dx + ky * dy;
      const UL = kx * u[L] + ky * v[L], UR = kx * u[Rr] + ky * v[Rr];
      let F0, F1, F2;
      const isWall = t === BC.WALL || t === BC.SYM;
      if (isWall) { const pw = p[L]; F0 = 0; F1 = kx * pw; F2 = ky * pw; }
      else {
        const EL0 = beta * UL, EL1 = kx * p[L] + u[L] * UL, EL2 = ky * p[L] + v[L] * UL;
        const ER0 = beta * UR, ER1 = kx * p[Rr] + u[Rr] * UR, ER2 = ky * p[Rr] + v[Rr] * UR;
        split(beta, eps, p[L], u[L], v[L], p[Rr], u[Rr], v[Rr], kx, ky, sp);
        const a = L2[f], b = R2[f];
        let ph0, ph1, ph2;
        if (o.thirdOrder && a >= 0 && b >= 0) {
          split(beta, eps, p[a], u[a], v[a], p[L], u[L], v[L], kx, ky, sl);
          split(beta, eps, p[Rr], u[Rr], v[Rr], p[b], u[b], v[b], kx, ky, sr);
          ph0 = -(sl[0] - sp[0] + sp[3] - sr[3]) / 3; ph1 = -(sl[1] - sp[1] + sp[4] - sr[4]) / 3; ph2 = -(sl[2] - sp[2] + sp[5] - sr[5]) / 3;
        } else { ph0 = sp[0] - sp[3]; ph1 = sp[1] - sp[4]; ph2 = sp[2] - sp[5]; }
        F0 = 0.5 * (EL0 + ER0 - ph0); F1 = 0.5 * (EL1 + ER1 - ph1); F2 = 0.5 * (EL2 + ER2 - ph2);
      }
      const il = 1 / l2;
      let gx = 0.5 * (gux[L] + gux[Rr]), gy = 0.5 * (guy[L] + guy[Rr]), cr = (u[Rr] - u[L] - (gx * dx + gy * dy)) * il;
      const ux = gx + cr * dx, uy = gy + cr * dy;
      gx = 0.5 * (gvx[L] + gvx[Rr]); gy = 0.5 * (gvy[L] + gvy[Rr]); cr = (v[Rr] - v[L] - (gx * dx + gy * dy)) * il;
      const vx = gx + cr * dx, vy = gy + cr * dy;
      const nuf = t === BC.WALL ? nu : nu + 0.5 * (nut[L] + nut[Rr]);
      const Fv1 = nuf * (2 * ux * kx + (uy + vx) * ky), Fv2 = nuf * ((uy + vx) * kx + 2 * vy * ky);   // eq. A.5
      F1 -= Fv1; F2 -= Fv2;
      R[3 * L] += F0; R[3 * L + 1] += F1; R[3 * L + 2] += F2;
      if (Rr < nc) { R[3 * Rr] -= F0; R[3 * Rr + 1] -= F1; R[3 * Rr + 2] -= F2; }
      if (t === BC.WALL) {
        forces.fx += F1; forces.fy += F2; forces.fpx += kx * p[L]; forces.fpy += ky * p[L];
        wallTau[f] = (Fv1 * ky - Fv2 * kx) / S2; wallP[f] = p[L];   // shear along (ky, -kx)/|S|, per unit area
      }
      const Uf = 0.5 * (UL + UR), av = nuf * S2 / sd;
      lam[L] += 0.5 * (Math.abs(Uf) + Math.sqrt(Uf * Uf + beta * S2)) + av;
      if (Rr < nc) lam[Rr] += 0.5 * (Math.abs(Uf) + Math.sqrt(Uf * Uf + beta * S2)) + av;
      let bL = 0, bR = 0;
      if (o.turbulent) {        // SA advection (first-order upwind, nonconservative) and diffusion on this face
        const dn = nt[Rr] - nt[L];
        Rn[L] += Math.min(Uf, 0) * dn; if (Rr < nc) Rn[Rr] += Math.max(Uf, 0) * dn;
        gx = 0.5 * (gnx[L] + gnx[Rr]); gy = 0.5 * (gny[L] + gny[Rr]); cr = (dn - (gx * dx + gy * dy)) * il;
        const H = (gx + cr * dx) * kx + (gy + cr * dy) * ky;
        const kf = t === BC.WALL ? nu : 0.5 * (diffusivity(nt[L], nu) + SA.cb2 * nt[L] + diffusivity(nt[Rr], nu) + SA.cb2 * nt[Rr]);
        Rn[L] -= (kf - SA.cb2 * nt[L]) * H / SA.sigma;
        if (Rr < nc) Rn[Rr] += (kf - SA.cb2 * nt[Rr]) * H / SA.sigma;
        bL = Math.max(kf - SA.cb2 * nt[L], 0) * S2 / sd / SA.sigma; bR = Math.max(kf - SA.cb2 * nt[Rr], 0) * S2 / sd / SA.sigma;
      }
      if (!wantJac) continue;
      JL.fill(0); JR.fill(0);            // first-order blocks (eq. 4.4), viscous orthogonal only (eq. 4.5)
      if (isWall) { JL[3] = kx; JL[6] = ky; }
      else {
        absA(beta, epsJ, 0.5 * (u[L] + u[Rr]), 0.5 * (v[L] + v[Rr]), kx, ky, mA);
        AL[1] = beta * kx; AL[2] = beta * ky; AL[3] = kx; AL[4] = kx * u[L] + UL; AL[5] = ky * u[L]; AL[6] = ky; AL[7] = kx * v[L]; AL[8] = ky * v[L] + UL;
        AR[1] = beta * kx; AR[2] = beta * ky; AR[3] = kx; AR[4] = kx * u[Rr] + UR; AR[5] = ky * u[Rr]; AR[6] = ky; AR[7] = kx * v[Rr]; AR[8] = ky * v[Rr] + UR;
        for (let q = 0; q < 9; q++) { JL[q] = 0.5 * (AL[q] + mA[q]); JR[q] = 0.5 * (AR[q] - mA[q]); }
      }
      JL[4] += av; JL[8] += av; JR[4] -= av; JR[8] -= av;
      const dL = 9 * L;
      for (let q = 0; q < 9; q++) Dg[dL + q] += JL[q];
      if (Rr < nc) {
        const oL = 36 * L + 9 * sideL[f], oR = 36 * Rr + 9 * sideR[f], dR = 9 * Rr;
        for (let q = 0; q < 9; q++) { Of[oL + q] = JR[q]; Of[oR + q] = -JL[q]; Dg[dR + q] -= JR[q]; }
        if (o.turbulent) {
          dg[L] += -Math.min(Uf, 0) + bL; of[4 * L + sideL[f]] = Math.min(Uf, 0) - bL;
          dg[Rr] += Math.max(Uf, 0) + bR; of[4 * Rr + sideR[f]] = -Math.max(Uf, 0) - bR;
        }
      } else {
        const g = Rr - nc, M = gM.subarray(9 * g, 9 * g + 9);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          let s = 0; for (let k = 0; k < 3; k++) s += JR[3 * r + k] * M[3 * k + c];
          Dg[dL + 3 * r + c] += s;
        }
        if (o.turbulent) dg[L] += -Math.min(Uf, 0) + bL + (Math.min(Uf, 0) - bL) * gm[g];
      }
    }
    if (o.turbulent) for (let c = 0; c < nc; c++) {       // SA sources; the slope of a net sink goes on the diagonal
      const S = Math.abs(gvx[c] - guy[c]), d = dw[c];
      const q0 = sourceTerms(nt[c], nu, S, d, saOpt), Q = q0.P - q0.D;
      Rn[c] -= vol[c] * Q;
      if (wantJac) {
        const h = Math.max(1e-6 * Math.abs(nt[c]), 1e-8 * nu), q1 = sourceTerms(nt[c] + h, nu, S, d, saOpt);
        dg[c] += vol[c] * Math.max(0, -((q1.P - q1.D) - Q) / h);
      }
    }
  }
  // lines along j; a C-grid's wake line runs down column m (above the cut), across the cut and up column i
  const lines = [];
  for (let i = 0; i < nci; i++) {
    const k = mesh.nb[4 * i + 2], mi = k >= 0 && k < nc ? k : -1;
    if (mi >= 0 && mi < i) continue;
    const cells = [], prev = [], next = [];
    if (mi >= 0) for (let j = ncj - 1; j >= 0; j--) { cells.push(mi + j * nci); prev.push(3); next.push(2); }
    for (let j = 0; j < ncj; j++) { cells.push(i + j * nci); prev.push(2); next.push(3); }
    lines.push({ cells: Int32Array.from(cells), prev: Int32Array.from(prev), next: Int32Array.from(next) });
  }
  const nmax = 2 * ncj;
  const dD = new Float64Array(3 * nc), dN = new Float64Array(nc);
  const FI = new Float64Array(9 * nc), FM = new Float64Array(9 * nc), fP = new Float64Array(nc), fm = new Float64Array(nc);
  const Dp = new Float64Array(9), Rp = new Float64Array(3 * nmax), rP = new Float64Array(nmax);
  function factorLines(dt) {
    for (const { cells, prev, next } of lines) {
      const n = cells.length;
      for (let k = 0; k < n; k++) {
        const c = cells[k], tv = vol[c] / dt[c], C9 = 9 * c;
        for (let q = 0; q < 9; q++) Dp[q] = Dg[C9 + q];
        Dp[0] += tv; Dp[4] += tv; Dp[8] += tv;
        if (k > 0) {                       // m = Lower_k inv(D'_{k-1}); D'_k -= m Upper_{k-1}
          const A = 36 * c + 9 * prev[k], U = 36 * cells[k - 1] + 9 * next[k - 1], P9 = 9 * cells[k - 1];
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++)
            FM[C9 + 3 * a + b] = Of[A + 3 * a] * FI[P9 + b] + Of[A + 3 * a + 1] * FI[P9 + 3 + b] + Of[A + 3 * a + 2] * FI[P9 + 6 + b];
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++)
            Dp[3 * a + b] -= FM[C9 + 3 * a] * Of[U + b] + FM[C9 + 3 * a + 1] * Of[U + 3 + b] + FM[C9 + 3 * a + 2] * Of[U + 6 + b];
        }
        inv3(Dp, FI.subarray(C9, C9 + 9));
        if (o.turbulent) {
          let dd = dg[c] + tv;
          if (k > 0) { const m = of[4 * c + prev[k]] / fP[cells[k - 1]]; dd -= m * of[4 * cells[k - 1] + next[k - 1]]; fm[c] = m; }
          fP[c] = dd;
        }
      }
    }
  }
  function lineSolve(dt, sweeps) {
    dD.fill(0); dN.fill(0);
    factorLines(dt);
    const nl = lines.length;
    for (let sw = 0; sw < sweeps; sw++) for (let ll = 0; ll < nl; ll++) {
      const { cells, prev, next } = lines[sw % 2 === 0 ? ll : nl - 1 - ll], n = cells.length;
      for (let k = 0; k < n; k++) {
        const c = cells[k], C9 = 9 * c;
        let r0 = -R[3 * c], r1 = -R[3 * c + 1], r2 = -R[3 * c + 2];
        for (let s = 0; s < 4; s++) {      // off-line neighbours with their latest corrections
          if ((k > 0 && s === prev[k]) || (k < n - 1 && s === next[k])) continue;
          const nbk = mesh.nb[4 * c + s]; if (nbk < 0 || nbk >= nc) continue;
          const B = 36 * c + 9 * s, d0 = dD[3 * nbk], d1 = dD[3 * nbk + 1], d2 = dD[3 * nbk + 2];
          r0 -= Of[B] * d0 + Of[B + 1] * d1 + Of[B + 2] * d2; r1 -= Of[B + 3] * d0 + Of[B + 4] * d1 + Of[B + 5] * d2; r2 -= Of[B + 6] * d0 + Of[B + 7] * d1 + Of[B + 8] * d2;
        }
        if (k > 0) { const q = 3 * (k - 1);
          r0 -= FM[C9] * Rp[q] + FM[C9 + 1] * Rp[q + 1] + FM[C9 + 2] * Rp[q + 2]; r1 -= FM[C9 + 3] * Rp[q] + FM[C9 + 4] * Rp[q + 1] + FM[C9 + 5] * Rp[q + 2];
          r2 -= FM[C9 + 6] * Rp[q] + FM[C9 + 7] * Rp[q + 1] + FM[C9 + 8] * Rp[q + 2]; }
        Rp[3 * k] = r0; Rp[3 * k + 1] = r1; Rp[3 * k + 2] = r2;
      }
      for (let k = n - 1; k >= 0; k--) {
        const c = cells[k], C9 = 9 * c; let r0 = Rp[3 * k], r1 = Rp[3 * k + 1], r2 = Rp[3 * k + 2];
        if (k < n - 1) { const U = 36 * c + 9 * next[k], cp = cells[k + 1]; const d0 = dD[3 * cp], d1 = dD[3 * cp + 1], d2 = dD[3 * cp + 2];
          r0 -= Of[U] * d0 + Of[U + 1] * d1 + Of[U + 2] * d2; r1 -= Of[U + 3] * d0 + Of[U + 4] * d1 + Of[U + 5] * d2; r2 -= Of[U + 6] * d0 + Of[U + 7] * d1 + Of[U + 8] * d2; }
        dD[3 * c] = FI[C9] * r0 + FI[C9 + 1] * r1 + FI[C9 + 2] * r2; dD[3 * c + 1] = FI[C9 + 3] * r0 + FI[C9 + 4] * r1 + FI[C9 + 5] * r2;
        dD[3 * c + 2] = FI[C9 + 6] * r0 + FI[C9 + 7] * r1 + FI[C9 + 8] * r2;
      }
      if (!o.turbulent) continue;
      for (let k = 0; k < n; k++) {
        const c = cells[k]; let r = -Rn[c];
        for (let s = 0; s < 4; s++) {
          if ((k > 0 && s === prev[k]) || (k < n - 1 && s === next[k])) continue;
          const nbk = mesh.nb[4 * c + s]; if (nbk < 0 || nbk >= nc) continue;
          r -= of[4 * c + s] * dN[nbk];
        }
        if (k > 0) r -= fm[c] * rP[k - 1];
        rP[k] = r;
      }
      for (let k = n - 1; k >= 0; k--) {
        const c = cells[k]; let r = rP[k];
        if (k < n - 1) r -= of[4 * c + next[k]] * dN[cells[k + 1]];
        dN[c] = r / fP[c];
      }
    }
  }
  const dt = new Float64Array(nc);
  function norms() {         // RMS of the residual per unit area: continuity, x and y momentum, SA (over nu)
    let a = 0, b = 0, c2 = 0, d = 0;
    for (let c = 0; c < nc; c++) { const iv = 1 / vol[c]; a += (R[3 * c] * iv) ** 2; b += (R[3 * c + 1] * iv) ** 2; c2 += (R[3 * c + 2] * iv) ** 2; d += (Rn[c] * iv) ** 2; }
    return [Math.sqrt(a / nc), Math.sqrt(b / nc), Math.sqrt(c2 / nc), Math.sqrt(d / nc) / nu];
  }
  let cfl = o.cfl0, it = 0;
  function step(sweeps = 2) {
    residual(true);
    for (let c = 0; c < nc; c++) dt[c] = cfl * vol[c] / lam[c];
    lineSolve(dt, sweeps);
    for (let c = 0; c < nc; c++) { p[c] += dD[3 * c]; u[c] += dD[3 * c + 1]; v[c] += dD[3 * c + 2]; if (o.turbulent) nt[c] += dN[c]; }
    cfl = Math.min(o.cfl, cfl * o.cflGrow); it++;
    return norms();
  }
  return {
    mesh, o, p, u, v, nt, nut, R, Rn, Dg, Of, residual, step, norms, forces, wallTau, wallP, lines, lineSolve, dD, dt, lam,
    get cfl() { return cfl; }, set cfl(x) { cfl = x; }, get it() { return it; },
  };
}

/** Steps until the mean-flow norms are below tol and the SA norm (already divided by nu) below tolSA, or maxIter.
 *  The SA norm's floor is round-off times 1/nu (about 2e-9 at Re 6e6), hence its own tolerance.
 *  Returns { iterations, norms, converged, diverged }. */
export function solveSteady(s, { maxIter = 3000, tol = 1e-10, tolSA = 1e-7, sweeps = 2, onIter } = {}) {
  let r = s.norms();
  for (let k = 0; k < maxIter; k++) {
    r = s.step(sweeps);
    if (!r.every(Number.isFinite)) return { iterations: s.it, norms: r, converged: false, diverged: true };
    if (onIter) onIter(s.it, r);
    if (r[0] < tol && r[1] < tol && r[2] < tol && r[3] < tolSA) return { iterations: s.it, norms: r, converged: true };
  }
  return { iterations: s.it, norms: r, converged: false };
}

/** Lift, drag and their pressure and friction parts per unit span, as coefficients on q = U^2/2 and length lRef,
 *  with alpha the free-stream angle (rad), from the last residual evaluation. */
export function forceCoefficients(s, alpha, lRef = 1) {
  const { fx, fy, fpx, fpy } = s.forces, q = 0.5 * (s.o.uInf ** 2 + s.o.vInf ** 2) * lRef, ca = Math.cos(alpha), sa = Math.sin(alpha);
  const CL = (fy * ca - fx * sa) / q, CD = (fx * ca + fy * sa) / q, CDp = (fpx * ca + fpy * sa) / q;
  return { CL, CD, CDp, CDv: CD - CDp, CLp: (fpy * ca - fpx * sa) / q };
}

/** Wall faces: midpoint, pressure coefficient and skin friction (shear along the face tangent, on q). */
export function wallDistribution(s) {
  const { mesh } = s, q = 0.5 * (s.o.uInf ** 2 + s.o.vInf ** 2), out = [];
  for (let f = 0; f < mesh.nf; f++) if (mesh.type[f] === BC.WALL) out.push({ x: mesh.xm[f], y: mesh.ym[f], cp: s.wallP[f] / q, cf: s.wallTau[f] / q });
  return out;
}

/** Boundary kinds of a C-grid: far field on the outer boundary and the two outflow ends; the wall where j = 0 does not
 *  meet its mirror point, the cut where it does. */
export function cgridBC(g) {
  const { NI, x, y } = g, P = (i, j) => i + j * NI;
  const near = (a, b) => Math.abs(x[a] - x[b]) + Math.abs(y[a] - y[b]) < 1e-10 * (1 + Math.abs(x[a]));
  return { iMin: () => "far", iMax: () => "far", jMax: () => "far",
    jMin: (i) => (near(P(i, 0), P(NI - 1 - i, 0)) && near(P(i + 1, 0), P(NI - 2 - i, 0)) ? "cut" : "wall") };
}

/** TMR 2DZP flat plate: inflow by total pressure (the TMR's), outflow static pressure, far field on top, symmetry
 *  ahead of the plate (x < 0) and the wall from x = 0. */
export function plateBC(g, { inflow = "in0" } = {}) {
  const { x } = g;
  return { iMin: () => inflow, iMax: () => "out", jMax: () => "far", jMin: (i) => (x[i + 1] <= 1e-12 ? "sym" : "wall") };
}
