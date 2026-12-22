// Panel influence functions and a dense linear solver.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). Each function names the mfoil function it follows. Points are (x, z); a panel runs
// from (x1, z1) to (x2, z2).

const TWO_PI = 2 * Math.PI;

// Panel-aligned coordinates of the point (px, pz): tangent t, normal n, x along, z across, length d,
// distances r1, r2 and angles th1, th2 to the two ends.
function local(x1, z1, x2, z2, px, pz) {
  const dx = x2 - x1, dz = z2 - z1, d = Math.hypot(dx, dz);
  const tx = dx / d, tz = dz / d, nx = -tz, nz = tx;
  const rx = px - x1, rz = pz - z1;
  const x = rx * tx + rz * tz, z = rx * nx + rz * nz;
  return { tx, tz, nx, nz, x, z, d, r1: Math.hypot(x, z), r2: Math.hypot(x - d, z), th1: Math.atan2(z, x), th2: Math.atan2(z, x - d) };
}

// mfoil panel_linvortex_velocity. Returns [ax, az, bx, bz]: velocity = a g1 + b g2.
export function linVortexVelocity(x1, z1, x2, z2, px, pz, onmid = false) {
  const L = local(x1, z1, x2, z2, px, pz), { x, z, d, r1, r2, th1, th2 } = L;
  let ug1, ug2, wg1, wg2;
  if (onmid) { ug1 = 0.25; ug2 = 0.25; wg1 = -1 / TWO_PI; wg2 = 1 / TWO_PI; }
  else {
    let t1 = (th2 - th1) / TWO_PI, t2 = (2 * z * Math.log(r1 / r2) - 2 * x * (th2 - th1)) / (4 * Math.PI * d);
    ug1 = t1 + t2; ug2 = -t2;
    t1 = Math.log(r2 / r1) / TWO_PI; t2 = (x * Math.log(r1 / r2) - d + z * (th2 - th1)) / (TWO_PI * d);
    wg1 = t1 + t2; wg2 = -t2;
  }
  return [ug1 * L.tx + wg1 * L.nx, ug1 * L.tz + wg1 * L.nz, ug2 * L.tx + wg2 * L.nx, ug2 * L.tz + wg2 * L.nz];
}

// mfoil panel_linvortex_stream. Returns [a, b]: streamfunction = a g1 + b g2.
export function linVortexStream(x1, z1, x2, z2, px, pz) {
  const { x, z, d, r1, r2, th1, th2 } = local(x1, z1, x2, z2, px, pz), ep = 1e-10;
  const l1 = r1 < ep ? 0 : Math.log(r1), l2 = r2 < ep ? 0 : Math.log(r2);
  const P1 = (0.5 / Math.PI) * (z * (th2 - th1) - d + x * l1 - (x - d) * l2);
  const P2 = x * P1 + (0.5 / Math.PI) * (0.5 * r2 * r2 * l2 - 0.5 * r1 * r1 * l1 - r2 * r2 / 4 + r1 * r1 / 4);
  return [P1 - P2 / d, P2 / d];
}

// mfoil panel_constsource_velocity. Returns [ax, az]: velocity = a s.
export function constSourceVelocity(x1, z1, x2, z2, px, pz) {
  const L = local(x1, z1, x2, z2, px, pz), ep = 1e-9;
  let { th1, th2 } = L, l1, l2;
  if (L.r1 < ep) { l1 = 0; th1 = Math.PI; th2 = Math.PI; } else l1 = Math.log(L.r1);
  if (L.r2 < ep) { l2 = 0; th1 = 0; th2 = 0; } else l2 = Math.log(L.r2);
  const u = (0.5 / Math.PI) * (l1 - l2), w = (0.5 / Math.PI) * (th2 - th1);
  return [u * L.tx + w * L.nx, u * L.tz + w * L.nz];
}

// mfoil panel_constsource_stream. Returns a: streamfunction = a s.
export function constSourceStream(x1, z1, x2, z2, px, pz) {
  const L = local(x1, z1, x2, z2, px, pz), ep = 1e-9, { x, z, d } = L;
  let { th1, th2 } = L, l1, l2;
  if (L.r1 < ep) { l1 = 0; th1 = Math.PI; th2 = Math.PI; } else l1 = Math.log(L.r1);
  if (L.r2 < ep) { l2 = 0; th1 = 0; th2 = 0; } else l2 = Math.log(L.r2);
  const P = (x * (th1 - th2) + d * th2 + z * l1 - z * l2) / TWO_PI;
  return th1 + th2 > Math.PI ? P - 0.25 * d : P + 0.75 * d;
}

// mfoil panel_linsource_velocity. Returns [ax, az, bx, bz]: velocity = a s1 + b s2.
export function linSourceVelocity(x1, z1, x2, z2, px, pz) {
  const L = local(x1, z1, x2, z2, px, pz), { x, z, d, r1, r2, th1, th2 } = L;
  let t1 = Math.log(r1 / r2) / TWO_PI, t2 = (x * Math.log(r1 / r2) - d + z * (th2 - th1)) / (TWO_PI * d);
  const ug1 = t1 - t2, ug2 = t2;
  t1 = (th2 - th1) / TWO_PI; t2 = (-z * Math.log(r1 / r2) + x * (th2 - th1)) / (TWO_PI * d);
  const wg1 = t1 - t2, wg2 = t2;
  return [ug1 * L.tx + wg1 * L.nx, ug1 * L.tz + wg1 * L.nz, ug2 * L.tx + wg2 * L.nx, ug2 * L.tz + wg2 * L.nz];
}

// mfoil panel_linsource_stream. Returns [a, b]: streamfunction = a s1 + b s2.
export function linSourceStream(x1, z1, x2, z2, px, pz) {
  const L = local(x1, z1, x2, z2, px, pz), ep = 1e-9, { x, z, d, r1, r2 } = L;
  let { th1, th2 } = L, l1, l2;
  if (th1 < 0) th1 += TWO_PI;
  if (th2 < 0) th2 += TWO_PI;
  if (r1 < ep) { l1 = 0; th1 = Math.PI; th2 = Math.PI; } else l1 = Math.log(r1);
  if (r2 < ep) { l2 = 0; th1 = 0; th2 = 0; } else l2 = Math.log(r2);
  const P1 = (0.5 / Math.PI) * (x * (th1 - th2) + th2 * d + z * l1 - z * l2);
  const P2 = x * P1 + (0.5 / Math.PI) * (0.5 * r2 * r2 * th2 - 0.5 * r1 * r1 * th1 - 0.5 * z * d);
  return [P1 - P2 / d, P2 / d];
}

// Dense matrix, row-major.
export class Mat {
  constructor(n, m) { this.n = n; this.m = m; this.a = new Float64Array(n * m); }
  get(i, j) { return this.a[i * this.m + j]; }
  set(i, j, v) { this.a[i * this.m + j] = v; }
  add(i, j, v) { this.a[i * this.m + j] += v; }
}

// LU factorisation with partial pivoting, in place. Returns the pivot rows; throws on a zero pivot.
export function luFactor(A) {
  const n = A.n, a = A.a, piv = new Int32Array(n), cols = new Int32Array(n);
  if (A.m !== n) throw new Error("luFactor: the matrix is not square");
  for (let k = 0; k < n; k++) {
    let p = k, big = Math.abs(a[k * n + k]);
    for (let i = k + 1; i < n; i++) { const v = Math.abs(a[i * n + k]); if (v > big) { big = v; p = i; } }
    if (!(big > 0)) throw new Error("luFactor: the matrix is singular");
    piv[k] = p;
    if (p !== k) for (let j = 0; j < n; j++) { const t = a[k * n + j]; a[k * n + j] = a[p * n + j]; a[p * n + j] = t; }
    // the pivot row's non-zero columns: the boundary-layer rows are sparse, so most updates are short
    const rk = k * n, d = 1 / a[rk + k];
    let nnz = 0;
    for (let j = k + 1; j < n; j++) if (a[rk + j] !== 0) cols[nnz++] = j;
    for (let i = k + 1; i < n; i++) {
      const ri = i * n, f = a[ri + k] * d;
      if (f === 0) continue;
      a[ri + k] = f;
      if (nnz === n - k - 1) for (let j = k + 1; j < n; j++) a[ri + j] -= f * a[rk + j];
      else for (let q = 0; q < nnz; q++) { const j = cols[q]; a[ri + j] -= f * a[rk + j]; }
    }
  }
  return piv;
}

// LU factorisation in place that prefers marked (sparse) rows as pivots: at each column the first
// marked row whose entry is at least tau times the largest entry in the column is the pivot; if no
// marked row qualifies, the row with the largest entry is (ordinary partial pivoting). With the
// boundary-layer rows marked and ordered along the march, their pivots stay short, and only the last
// block (edge-velocity rows against displacement thickness) is dense. Returns the pivot rows, in the
// form luSolve takes. `marked` (a Uint8Array, one flag per row) is permuted in place.
export function luFactorPreferMarked(A, marked, tau = 0.1) {
  const n = A.n, a = A.a, piv = new Int32Array(n), cols = new Int32Array(n);
  if (A.m !== n) throw new Error("luFactorPreferMarked: the matrix is not square");
  for (let k = 0; k < n; k++) {
    let p = k, big = 0;
    for (let i = k; i < n; i++) { const v = Math.abs(a[i * n + k]); if (v > big) { big = v; p = i; } }
    if (!(big > 0)) throw new Error("luFactorPreferMarked: the matrix is singular");
    const lim = tau * big;
    for (let i = k; i < n; i++) if (marked[i] && Math.abs(a[i * n + k]) >= lim) { p = i; break; }
    piv[k] = p;
    if (p !== k) {
      for (let j = 0; j < n; j++) { const t = a[k * n + j]; a[k * n + j] = a[p * n + j]; a[p * n + j] = t; }
      const f = marked[k]; marked[k] = marked[p]; marked[p] = f;
    }
    const rk = k * n, d = 1 / a[rk + k];
    let nnz = 0;
    for (let j = k + 1; j < n; j++) if (a[rk + j] !== 0) cols[nnz++] = j;
    for (let i = k + 1; i < n; i++) {
      const ri = i * n, f = a[ri + k] * d;
      if (f === 0) continue;
      a[ri + k] = f;
      if (nnz === n - k - 1) for (let j = k + 1; j < n; j++) a[ri + j] -= f * a[rk + j];
      else for (let q = 0; q < nnz; q++) { const j = cols[q]; a[ri + j] -= f * a[rk + j]; }
    }
  }
  return piv;
}

// Solves L U x = b for one right-hand side, in place in b (a Float64Array of length n).
export function luSolve(A, piv, b) {
  const n = A.n, a = A.a;
  for (let k = 0; k < n; k++) { const p = piv[k]; if (p !== k) { const t = b[k]; b[k] = b[p]; b[p] = t; } }
  for (let i = 1; i < n; i++) { let s = b[i]; const ri = i * n; for (let j = 0; j < i; j++) s -= a[ri + j] * b[j]; b[i] = s; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; const ri = i * n; for (let j = i + 1; j < n; j++) s -= a[ri + j] * b[j]; b[i] = s / a[ri + i]; }
  return b;
}
