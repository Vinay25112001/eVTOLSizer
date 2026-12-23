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

// Not in mfoil. The thinnest trailing edge the viscous solution is run on, in chords. mfoil's coupled
// method has no solution for a closed edge: its wake starts from the gap's own vector and its dead-air
// thickness divides by the gap. With a gap of rounding size it solves some outlines and not others; on
// NACA sections with the gap written into the thickness formula it solved every case tried between a
// hundred-thousandth and a thousandth of the chord (measured for CHG-092, see AUDIT/CHANGE-CONTROL.md).
// So an outline given with a thinner edge is opened to this, the smallest of the gaps tried on real
// files, before it is solved.
export const MIN_TE_GAP = 1e-4;

// The trailing edge's thickness as the solver measures it (inviscid.js, teInfo: mfoil's TE_info): the step
// from the lower end point to the upper one, taken across the bisector of the two surfaces' last
// segments. Negative when the surfaces cross there. Returns { h (in the units of x), tx, tz (the bisector) }.
export function edgeGap(x, z) {
  const n = x.length;
  let t1x = x[0] - x[1], t1z = z[0] - z[1], l = Math.hypot(t1x, t1z); t1x /= l; t1z /= l;
  let t2x = x[n - 1] - x[n - 2], t2z = z[n - 1] - z[n - 2]; l = Math.hypot(t2x, t2z); t2x /= l; t2z /= l;
  let tx = 0.5 * (t1x + t2x), tz = 0.5 * (t1z + t2z); l = Math.hypot(tx, tz); tx /= l; tz /= l;
  return { h: -(x[n - 1] - x[0]) * tz + (z[n - 1] - z[0]) * tx, tx, tz };
}

// Not in mfoil. mfoil's outline starts and ends at the trailing edge (mfoil.py, set_coords: "Coordinates
// should start and end at the trailing edge"), and the base of a blunt edge is the one panel between those
// two end points (mfoil.pdf, p. 3: "A constant source and linear vortex panel spans the trailing-edge gap").
// Some coordinate files go on past the corner where a surface ends and give points on the base itself.
// At each end of an outline in the solver's order (lower trailing edge first, upper last), the segments
// that lie at BASE_STEEP degrees or more to the chord line (leading edge to the mid-point of the two end
// points) are counted from the end; when there is at least one, and the surface turns into the first of
// them by BASE_CORNER degrees or more, the points past that corner lie on the base. The two thresholds
// were chosen on the 1,675 UIUC files the reader takes (CHG-093, see AUDIT/CHANGE-CONTROL.md). Returns
// { lower, upper }: each null, or { n (the points past the corner), corner (degrees), steep (the least
// steepness of the segments past it, degrees) }.
export const BASE_STEEP = 60, BASE_CORNER = 60;
const angleOf = (ax, az, bx, bz) => Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 180 / Math.PI;
export function baseEnds(x, z) {
  const N = x.length;
  let ile = 0;
  for (let i = 1; i < N; i++) if (x[i] < x[ile]) ile = i;
  const cx = 0.5 * (x[0] + x[N - 1]) - x[ile], cz = 0.5 * (z[0] + z[N - 1]) - z[ile];
  const steep = (a, b) => { const s = angleOf(cx, cz, x[b] - x[a], z[b] - z[a]); return Math.min(s, 180 - s); };
  const end = (pt) => {             // pt(k): the k-th point from this end, the end point itself at k = 0
    let k = 0, least = 90;
    while (k + 1 < N && steep(pt(k + 1), pt(k)) >= BASE_STEEP) { least = Math.min(least, steep(pt(k + 1), pt(k))); k++; }
    if (k === 0 || k + 1 >= N) return null;
    const corner = angleOf(x[pt(k)] - x[pt(k + 1)], z[pt(k)] - z[pt(k + 1)], x[pt(k - 1)] - x[pt(k)], z[pt(k - 1)] - z[pt(k)]);
    return corner >= BASE_CORNER ? { n: k, corner, steep: least } : null;
  };
  return { lower: end((k) => k), upper: end((k) => N - 1 - k) };
}

// The outline with those points left out: { x, z, base }, the very arrays given and base null when there
// are none; otherwise base = { lower, upper (as baseEnds gives them), points ([x, z] of each point left
// out, the lower end's first), chord (of the outline that is left, as orientCoords measures it) }.
export function leaveOutBase(x, z) {
  const e = baseEnds(x, z), N = x.length, lo = e.lower ? e.lower.n : 0, up = e.upper ? e.upper.n : 0;
  if (!lo && !up) return { x, z, base: null };
  const points = [];
  for (let i = 0; i < lo; i++) points.push([x[i], z[i]]);
  for (let i = N - 1; i >= N - up; i--) points.push([x[i], z[i]]);
  const xs = x.slice(lo, N - up), zs = z.slice(lo, N - up);
  let a = Infinity, b = -Infinity;
  for (const v of xs) { if (v < a) a = v; if (v > b) b = v; }
  return { x: xs, z: zs, base: { lower: e.lower, upper: e.upper, points, chord: b - a } };
}

// Not in mfoil. Opens the trailing edge of an outline in the solver's order (lower trailing edge first,
// upper last) to `gap` chords when it is thinner than that by the solver's own measure (edgeGap): closed,
// crossed, or open by less. The lower surface is moved straight down and the upper straight up by the same
// wedge, nothing at the leading edge and most at the trailing edge, so the mean line stays where it was.
// The size of the wedge is found by repeating, six times at most, the step that would be exact if the
// bisector did not turn. An outline whose edge is at least `gap` thick, or whose bisector does not point
// aft, comes back as the very arrays given. Returns { x, z, was (the gap found, in chords), opened,
// crossing }. `crossing` is null, or { at, by } (x/c, and the depth in chords) when the two surfaces of
// the opened outline still pass through each other somewhere over the aft half of the chord: the wedge
// cannot mend that, and there is no outline to solve. Only an outline that was opened is looked at.
export function openTrailingEdge(x, z, gap) {
  const n = x.length;
  let iLE = 0, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (x[i] < x[iLE]) iLE = i; if (x[i] > hi) hi = x[i]; }
  const c = hi - x[iLE], e0 = edgeGap(x, z), was = e0.h / c;
  if (!(gap > 0) || !(was < gap) || !(e0.tx > 0.2)) return { x, z, was, opened: false, crossing: null };
  const zo = new Float64Array(n);
  let d = 0;
  const wedge = () => { for (let i = 0; i < n; i++) zo[i] = z[i] + (i < iLE ? -d : d) * (x[i] - x[iLE]) / c; };
  for (let it = 0; it < 6; it++) {
    wedge();
    const e = edgeGap(x, zo), miss = gap * c - e.h;
    if (Math.abs(miss) <= 1e-13 * c) break;
    d += 0.5 * miss / e.tx;
  }
  wedge();
  let crossing = null;
  for (let i = iLE + 1; i < n; i++) {
    const at = (x[i] - x[iLE]) / c;
    if (at < 0.5) continue;
    for (let j = 0; j < iLE; j++) {
      const xa = x[j + 1], xb = x[j];
      if (!(xb > xa) || x[i] < xa || x[i] > xb) continue;
      const by = (zo[j + 1] + (zo[j] - zo[j + 1]) * (x[i] - xa) / (xb - xa) - zo[i]) / c;
      if (by > 1e-9 && (!crossing || by > crossing.by)) crossing = { at, by };
      break;
    }
  }
  return { x, z: zo, was, opened: true, crossing };
}
// A place along the chord in per cent, to the first decimal that keeps a place ahead of the edge from reading 100.
const chordPlace = (at) => { for (let d = 0; d < 6; d++) { const s = (100 * at).toFixed(d); if (+s < 100) return s; } return (100 * at).toFixed(6); };
export const crossingText = (k) => `The two surfaces cross ahead of the trailing edge in these coordinates, by ${+(100 * k.by).toPrecision(2)} % of the chord at ${chordPlace(k.at)} % chord, so there is no outline to solve.`;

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
  // Not in mfoil. The cubic inverse above overshoots where the curvature measure jumps (a nose given by a
  // few points), and then the nodes are no longer in order along the curve: they zigzag near the nose or
  // run past the trailing edge, and the outline crosses itself. When that happens, and only then, the
  // nodes are placed again with a monotone inverse, which cannot overshoot. An outline whose nodes come
  // out in order keeps mfoil's placement to the last bit.
  const s0 = s[0], s1 = s[nfine - 1], respaced = !nodesInOrder(S, s0, s1);
  if (respaced) {
    const m = monotoneSlopes(sk, s);
    for (let i = 0; i < N; i++) {
      const skl = sk[0] + (sk[nfine - 1] - sk[0]) * i / (N - 1), si = i === 0 ? s0 : i === N - 1 ? s1 : hermiteValue(sk, s, m, skl);
      S[i] = si; x[i] = splineValue(PF.px, si); z[i] = splineValue(PF.pz, si); tx[i] = splineSlope(PF.px, si); tz[i] = splineSlope(PF.pz, si);
    }
    if (!nodesInOrder(S, s0, s1)) throw new Error("The outline could not be panelled: its points do not follow one another along the curve");
  }
  return { N, x, z, s: S, tx, tz, respaced };
}

// True when the arc lengths S run strictly upward and stay on the curve [s0, s1].
export function nodesInOrder(S, s0, s1) {
  if (!(S[0] >= s0 - 1e-12) || !(S[S.length - 1] <= s1 + 1e-12)) return false;
  for (let i = 1; i < S.length; i++) if (!(S[i] > S[i - 1])) return false;
  return true;
}

// Node slopes of a monotone piecewise-cubic Hermite interpolant of Y over strictly increasing X: at an
// inner node the weighted harmonic mean of the two neighbouring secant slopes (zero where they differ in
// sign), at an end the three-point slope, limited. For rising data every slope is positive and at most
// three times either neighbouring secant, which keeps each cubic piece rising.
export function monotoneSlopes(X, Y) {
  const n = X.length, h = new Float64Array(n - 1), d = new Float64Array(n - 1), m = new Float64Array(n);
  for (let k = 0; k < n - 1; k++) { h[k] = X[k + 1] - X[k]; d[k] = (Y[k + 1] - Y[k]) / h[k]; }
  for (let k = 1; k < n - 1; k++) {
    if (!(d[k - 1] * d[k] > 0)) continue;
    const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1];
    m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  }
  const end = (h0, h1, d0, d1) => {
    const v = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (!(v * d0 > 0)) return 0;
    return !(d0 * d1 > 0) && Math.abs(v) > 3 * Math.abs(d0) ? 3 * d0 : v;
  };
  m[0] = end(h[0], h[1], d[0], d[1]); m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  return m;
}

// The cubic Hermite interpolant with node slopes m, at q inside [X[0], X[n - 1]].
export function hermiteValue(X, Y, m, q) {
  let lo = 0, hi = X.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (X[mid] <= q) lo = mid; else hi = mid; }
  const h = X[hi] - X[lo], t = (q - X[lo]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * Y[lo] + (t3 - 2 * t2 + t) * h * m[lo] + (3 * t2 - 2 * t3) * Y[hi] + (t3 - t2) * h * m[hi];
}
