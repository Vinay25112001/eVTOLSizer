// Airfoil geometry: NACA sections by formula, coordinate input, splines and the panel distribution.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). mfoil calls MATLAB's `spline`, the not-a-knot cubic spline; `cubicSpline` below is that
// spline written out: the piecewise cubic through the points with continuous slope and curvature whose
// third derivative is also continuous across the second and the next-to-last points. Those conditions
// fix it uniquely, and validation/section-flow.mjs checks each of them, with the exact reproduction of a
// cubic.

// Five-point Gauss-Legendre on [0, 1] (mfoil quadseg).
const XQ = [0.046910077030668, 0.230765344947158, 0.5, 0.769234655052842, 0.953089922969332];
const WQ = [0.118463442528095, 0.239314335249683, 0.284444444444444, 0.239314335249683, 0.118463442528095];

// Not-a-knot cubic spline through (s[i], y[i]), s strictly increasing, at least 4 points. Piece i is
// c1 (u^3) + c2 (u^2) + c3 u + c4 with u = s - breaks[i]; coefs holds [c1, c2, c3, c4] per piece.
export function cubicSpline(s, y) {
  const n = s.length;
  if (n < 4) throw new Error("cubicSpline: needs at least 4 points");
  const h = new Float64Array(n - 1), del = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = s[i + 1] - s[i];
    if (!(h[i] > 0)) throw new Error("cubicSpline: the abscissae must increase");
    del[i] = (y[i + 1] - y[i]) / h[i];
  }
  // tridiagonal system for the slopes d: lo[i] d[i-1] + di[i] d[i] + up[i] d[i+1] = r[i]
  const lo = new Float64Array(n), di = new Float64Array(n), up = new Float64Array(n), r = new Float64Array(n);
  di[0] = h[1]; up[0] = h[0] + h[1];
  r[0] = ((h[0] + 2 * (h[0] + h[1])) * h[1] * del[0] + h[0] * h[0] * del[1]) / (h[0] + h[1]);
  for (let i = 1; i < n - 1; i++) {
    lo[i] = h[i]; di[i] = 2 * (h[i - 1] + h[i]); up[i] = h[i - 1];
    r[i] = 3 * (h[i] * del[i - 1] + h[i - 1] * del[i]);
  }
  const a = h[n - 3], b = h[n - 2];
  lo[n - 1] = a + b; di[n - 1] = a;
  r[n - 1] = (b * b * del[n - 3] + (2 * (a + b) + b) * a * del[n - 2]) / (a + b);
  // elimination without pivoting (the first pivot is h[1] > 0)
  for (let i = 1; i < n; i++) { const f = lo[i] / di[i - 1]; di[i] -= f * up[i - 1]; r[i] -= f * r[i - 1]; }
  const d = new Float64Array(n);
  d[n - 1] = r[n - 1] / di[n - 1];
  for (let i = n - 2; i >= 0; i--) d[i] = (r[i] - up[i] * d[i + 1]) / di[i];
  const coefs = new Float64Array(4 * (n - 1));
  for (let i = 0; i < n - 1; i++) {
    coefs[4 * i] = (d[i] + d[i + 1] - 2 * del[i]) / (h[i] * h[i]);
    coefs[4 * i + 1] = (3 * del[i] - 2 * d[i] - d[i + 1]) / h[i];
    coefs[4 * i + 2] = d[i];
    coefs[4 * i + 3] = y[i];
  }
  return { breaks: Float64Array.from(s), coefs, pieces: n - 1 };
}

// Index of the piece holding s (the end pieces extrapolate, as MATLAB's ppval does).
function pieceOf(pp, s) {
  const b = pp.breaks;
  let lo = 0, hi = pp.pieces;
  if (s <= b[0]) return 0;
  if (s >= b[hi]) return hi - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s >= b[mid]) lo = mid; else hi = mid; }
  return lo;
}
export function splineValue(pp, s) {
  const i = pieceOf(pp, s), u = s - pp.breaks[i], c = pp.coefs, k = 4 * i;
  return ((c[k] * u + c[k + 1]) * u + c[k + 2]) * u + c[k + 3];
}
export function splineSlope(pp, s) {
  const i = pieceOf(pp, s), u = s - pp.breaks[i], c = pp.coefs, k = 4 * i;
  return (3 * c[k] * u + 2 * c[k + 1]) * u + c[k + 2];
}

// mfoil spline2d: x(s), z(s) splines with s re-integrated to the true arc length over ten passes.
export function spline2d(xs, zs) {
  const n = xs.length;
  let S = new Float64Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  let px = cubicSpline(S, xs), pz = cubicSpline(S, zs);
  for (let pass = 0; pass < 10; pass++) {
    const Sn = new Float64Array(n);
    for (let i = 0; i < n - 1; i++) {
      const ds = S[i + 1] - S[i];
      let sint = 0;
      for (let q = 0; q < 5; q++) {
        const st = XQ[q] * ds, kx = 4 * i;
        const dx = 3 * px.coefs[kx] * st * st + 2 * px.coefs[kx + 1] * st + px.coefs[kx + 2];
        const dz = 3 * pz.coefs[kx] * st * st + 2 * pz.coefs[kx + 1] * st + pz.coefs[kx + 2];
        sint += WQ[q] * Math.hypot(dx, dz);
      }
      Sn[i + 1] = Sn[i] + sint * ds;
    }
    S = Sn;
    px = cubicSpline(S, xs); pz = cubicSpline(S, zs);
  }
  return { px, pz, breaks: px.breaks, pieces: n - 1 };
}

// mfoil space_geom: Np points on [0, L] in geometric progression, the first interval dx0.
export function spaceGeom(dx0, L, Np) {
  if (!(Np > 1)) throw new Error("spaceGeom: needs at least two points");
  const N = Np - 1, d = L / dx0, a = N * (N - 1) * (N - 2) / 6, b = N * (N - 1) / 2, c = N - d;
  const disc = Math.max(b * b - 4 * a * c, 0);
  let r = 1 + (-b + Math.sqrt(disc)) / (2 * a);
  for (let k = 0; k < 10; k++) {
    const R = r ** N - 1 - d * (r - 1), Rr = N * r ** (N - 1) - d, dr = -R / Rr;
    if (Math.abs(dr) < 1e-6) break;
    r -= R / Rr;
  }
  const x = new Float64Array(Np);
  for (let i = 0; i < N; i++) x[i + 1] = x[i] + dx0 * r ** i;
  return x;
}

// mfoil set_coords: the points in mfoil's order (lower trailing edge, leading edge, upper trailing
// edge), whichever way round they were given. Returns { x, z, chord }.
export function orientCoords(xin, zin) {
  let x = Float64Array.from(xin), z = Float64Array.from(zin), A = 0;
  for (let i = 0; i < x.length - 1; i++) A += (x[i + 1] - x[i]) * (z[i + 1] + z[i]);
  if (A < 0) { x = x.reverse(); z = z.reverse(); }
  let lo = Infinity, hi = -Infinity;
  for (const v of x) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return { x, z, chord: hi - lo };
}

// The half thickness of a NACA 4-digit or 5-digit section at x (chord 1), tt its last two digits. The
// polynomial is the open-trailing-edge one (-0.1015 x^4), as in mfoil's naca_points.
export const nacaHalfThickness = (tt, xv) =>
  (0.2969 * Math.sqrt(xv) - 0.126 * xv - 0.3516 * xv ** 2 + 0.2843 * xv ** 3 - 0.1015 * xv ** 4) * (tt * 0.01) / 0.2;

// The mean line at x of a NACA 4-digit section, or of a 5-digit one of the 2X0 family (X = 1..5), with
// mfoil's constants. validation/section-flow.mjs holds the five 5-digit mean lines against the ordinates
// printed in NACA Report 824 (pp. 92-93).
const MEAN_5 = { m: [0.058, 0.126, 0.2025, 0.29, 0.391], c: [361.4, 51.64, 15.957, 6.643, 3.23] };
export function nacaCamber(digits, xv) {
  if (digits.length === 4) {
    const m = Number(digits[0]) * 0.01, p = Number(digits[1]) * 0.1;
    return xv < p ? m / (p * p) * (2 * p * xv - xv * xv) : m / ((1 - p) ** 2) * ((1 - 2 * p) + 2 * p * xv - xv * xv);
  }
  const n = Number(digits[1]), m = MEAN_5.m[n - 1], cc = MEAN_5.c[n - 1];
  return xv > m ? (cc / 6) * m ** 3 * (1 - xv) : (cc / 6) * (xv ** 3 - 3 * m * xv * xv + m * m * (3 - m) * xv);
}

// mfoil naca_points: a NACA 4-digit section, or a 5-digit one of the 2X0 family (X = 1..5), 100
// intervals a side, bunched to the trailing edge. Thickness is laid off vertically from the mean line.
export function nacaPoints(digits) {
  if (!/^\d{4,5}$/.test(digits)) throw new Error("Give 4 or 5 NACA digits");
  if (digits.length === 5 && !(digits[0] === "2" && digits[2] === "0" && digits[1] >= "1" && digits[1] <= "5")) throw new Error("A 5-digit NACA section must begin 2X0, X from 1 to 5");
  const N = 100, te = 1.5, x = new Float64Array(N + 1), t = new Float64Array(N + 1), c = new Float64Array(N + 1), tt = Number(digits.slice(-2));
  for (let i = 0; i <= N; i++) {
    const f = i / N, xv = 1 - (te + 1) * f * (1 - f) ** te - (1 - f) ** (te + 1);
    x[i] = xv; t[i] = nacaHalfThickness(tt, xv); c[i] = nacaCamber(digits, xv);
  }
  const xs = new Float64Array(2 * N + 1), zs = new Float64Array(2 * N + 1);
  for (let i = 0; i <= N; i++) { xs[i] = x[N - i]; zs[i] = c[N - i] - t[N - i]; }
  for (let i = 1; i <= N; i++) { xs[N + i] = x[i]; zs[N + i] = c[i] + t[i]; }
  return { x: xs, z: zs, chord: 1, name: `NACA ${digits}` };
}

// mfoil spline_curvature (called by make_panels with Ufac 2, TEfac 0.1): N nodes spaced by curvature.
// Returns node coordinates x, z, arc length s and the tangents tx, tz (d/ds, not normalised).
export function splineCurvature(xin, zin, N, Ufac = 2, TEfac = 0.1) {
  let xmin = Infinity, xmax = -Infinity;
  for (const v of xin) { if (v < xmin) xmin = v; if (v > xmax) xmax = v; }
  const PP = spline2d(xin, zin), nfine = 501, send = PP.breaks[PP.pieces];
  const xf = new Float64Array(nfine), zf = new Float64Array(nfine);
  for (let i = 0; i < nfine; i++) { const s = send * i / (nfine - 1); xf[i] = splineValue(PP.px, s); zf[i] = splineValue(PP.pz, s); }
  const PF = spline2d(xf, zf), s = PF.breaks, sk = new Float64Array(nfine);
  for (let i = 0; i < nfine - 1; i++) {
    const ds = s[i + 1] - s[i], k = 4 * i;
    let cur = 0;
    for (let q = 0; q < 5; q++) {
      const st = XQ[q] * ds, xss = 6 * PF.px.coefs[k] * st + 2 * PF.px.coefs[k + 1], zss = 6 * PF.pz.coefs[k] * st + 2 * PF.pz.coefs[k + 1];
      cur += WQ[q] * Math.hypot(xss, zss);
    }
    let skint = 0.01 * Ufac + 0.5 * cur * ds;
    const xx = (0.5 * (xf[i] + xf[i + 1]) - xmin) / (xmax - xmin);
    skint += TEfac * 0.5 * Math.exp(-100 * (1 - xx));
    sk[i + 1] = sk[i] + skint;
  }
  let sum = 0;
  for (const v of sk) sum += v;
  const off = 2 * sum / nfine;
  for (let i = 0; i < nfine; i++) sk[i] += off;
  const inv = cubicSpline(sk, s), x = new Float64Array(N), z = new Float64Array(N), S = new Float64Array(N), tx = new Float64Array(N), tz = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const skl = sk[0] + (sk[nfine - 1] - sk[0]) * i / (N - 1), si = splineValue(inv, skl);
    S[i] = si; x[i] = splineValue(PF.px, si); z[i] = splineValue(PF.pz, si); tx[i] = splineSlope(PF.px, si); tz[i] = splineSlope(PF.pz, si);
  }
  return { N, x, z, s: S, tx, tz };
}
