/* =====================================================================
   A C-GRID ROUND ANY AIRFOIL (CHG-125)
   =====================================================================
   The structured grid the 2-D RANS solver (./rans2d.js) is run on for an
   airfoil the user picks: an outline from a coordinate file (the UIUC
   set) or from a NACA formula. Its layout is that of the TMR's NACA 0012
   grids, on which the solver was verified (CHG-124): i = 0 at the lower
   wake's far end, along the wake cut to the trailing edge, round the lower
   surface, the leading edge and the upper surface, and back along the cut
   to the upper wake's far end at i = NI - 1; j = 0 on that inner line and
   j = NJ - 1 on the far field. Point i and point NI - 1 - i of the cut are
   the same point, which is how rans2d's cgridBC finds the cut. The
   defaults copy the TMR's Family I level 6 grid (225 x 65; 129 points on
   the airfoil and 48 on each side of the wake; far field 500 chords).
   The first spacing at the wall is 4e-6 chords; the TMR grid's is
   3.7e-6 to 8.6e-6. The spacing along the surface is 4.3e-4 chords at the
   leading edge and 4.3e-3 at the trailing edge, as measured on that grid.

   THE POINT DISTRIBUTIONS are Vinokur's stretching functions (NASA
   CR-3313, 1980, pp. 10-16):
   - two-sided, with the slope given at both ends, along each half of the
     surface (eq. 36-52);
   - one-sided, with the slope given at the start and no curvature at the
     end, along the wake and out from the wall (eq. 54-61).
   The inverses of sinh(x)/x and sin(x)/x are found by Newton's method.
   (The report's own approximations, eq. 63-71, are good to 3e-4.)
   Vinokur's end slopes fix the distribution's derivative, not its first
   interval, which comes out up to 15 % off when the stretching is strong.
   So here the requested end spacings are rescaled until the first and
   last intervals are the ones asked for, to 1e-12.

   THE GRID ITSELF is algebraic, by our design. The elliptic methods tried
   first did not hold the wall spacing and the wall angle together on
   these grids (see CHG-125's record): Sorenson's (NASA TM-81198) and
   Thomas and Middlecoff's form (in Thompson and Mastin, NASA CP-2166,
   pp. 37-72).
   1. Each line i runs straight from its wall point to its far-field
      point, its points spaced by the one-sided stretching from the
      first spacing.
      - The far-field points of the wake lines lie straight above and
        below theirs.
      - The others lie on a half circle of 500 chords about the trailing
        edge. Each one's angle is 0.8 of the wall normal's direction (in
        the chord's frame, made monotone so that no two lines cross) plus
        0.2 of the point's index fraction.
   2. Near the wall each line is bent onto the wall normal n: the point at
      distance s along the straight line goes to x_wall + s ((1 - w) u + w n),
      with u the line's direction. w is 1 up to 0.02 chords and falls to 0
      at 0.1 chords by a cosine in log s, as the points are spaced (a cosine
      in s folded the lines back on themselves where n and u differ much).
      So the first point off the wall is exactly the first spacing away,
      along the normal.
      - The normals are smoothed (1-2-1, four passes) within 6 points of
        the trailing edge, where the cut meets the surface at an angle.
      - Where neighbouring normals converge (on a concave surface), the
        two bent lines would cross at s* = -D / ((n_i+1 - n_i) . t), with
        D the wall spacing and t the tangent. There the bend ends by half
        the least s* within 8 lines, smoothed along the wall.
   3. Where two lines still cross, the offsets of the points round the
      crossing from their wall points are smoothed along the j line, till
      no cell is folded. A grid still folded after 50 rounds is refused
      with the reason (on the UIUC set: 4 of the 1,637 sections whose edge
      can be closed, each with a bump, a step or a cove; CHG-125's record).

   A BLUNT TRAILING EDGE up to 1 % of the chord thick is closed first,
   since the C-grid's cut starts at one point. The lower end is moved half
   way to the upper and the upper half way to the lower, each surface by a
   wedge that is zero at the leading edge, so the mean line stays. This is
   the converse of section-flow's openTrailingEdge. Thicker edges are
   refused. Closing a published section to suit the grid has a precedent:
   the TMR's NACA 0012 is the NACA formula with its coefficients changed so
   that it closes at x = 1.

   UNITS: the grid is in chords. The leading edge (the outline's point
   farthest from the trailing edge) is at (0, 0) and the trailing edge at
   (1, 0), so the angle of attack is measured from the chord line.
   ===================================================================== */
import { orientCoords, leaveOutBase, spline2d, splineValue, splineSlope } from "../section-flow/geometry.js";

/** The defaults (the TMR's Family I level 6 grid, see above) and the method's own constants. */
export const CGRID = Object.freeze({
  nSurf: 129, nWake: 48, NJ: 65, R: 500, dsWall: 4e-6, dsLE: 4.3e-4, dsTE: 4.3e-3,
  maxGap: 0.01,          // the thickest trailing edge closed, in chords
  normalShare: 0.8,      // the far-field angle's share taken from the wall normal
  bendFull: 0.02, bendEnd: 0.1, teSmooth: 6, tePasses: 4, crossWindow: 8, maxRepair: 50,
});

/* ── Vinokur's stretching functions ─────────────────────────────────── */
function invSinhc(y) {   // x > 0 with sinh(x)/x = y, for y > 1
  let x = y < 2.7829681 ? Math.sqrt(6 * (y - 1)) : Math.log(2 * y) + Math.log(Math.log(2 * y));
  for (let k = 0; k < 60; k++) {
    const dx = (Math.sinh(x) / x - y) / ((x * Math.cosh(x) - Math.sinh(x)) / (x * x));
    x -= dx;
    if (Math.abs(dx) < 1e-15 * x) break;
  }
  return x;
}
function invSinc(y) {   // 0 < x < pi with sin(x)/x = y, for 0 < y < 1
  let x = y > 0.27 ? Math.sqrt(6 * (1 - y)) : Math.PI * (1 - y);
  for (let k = 0; k < 60; k++) {
    const dx = (Math.sin(x) / x - y) / ((x * Math.cos(x) - Math.sin(x)) / (x * x));
    x = Math.min(Math.max(x - dx, 1e-9), Math.PI - 1e-12);
    if (Math.abs(dx) < 1e-15) break;
  }
  return x;
}
const NEAR = 1e-3;   // |B - 1| below this: the series forms (52) and (60)

// Vinokur writes u = 1/2 + tanh(dy (xi - 1/2)) / (2 tanh(dy/2)) (47) and t = 1 + tanh(dy (xi - 1)) / tanh(dy) (57),
// and the same with tan (50, 59). Near xi = 0 those subtract two numbers close to 1, which leaves the first interval
// of a strong stretching (1e-8 of the length) with only eight good digits. By tanh a + tanh b = sinh(a + b) /
// (cosh a cosh b) they are u = sinh(dy xi) / (2 sinh(dy/2) cosh(dy (1/2 - xi))) and t = sinh(dy xi) / (sinh(dy)
// cosh(dy (1 - xi))), and likewise with sin and cos: the same functions, without the cancellation.
/** Vinokur's two-sided function t(xi) on [0, 1], with d xi / d t = s0 at t = 0 and s1 at t = 1 (eq. 36-52). */
export function vinokurTwoSided(s0, s1) {
  const B = Math.sqrt(s0 * s1), A = Math.sqrt(s0 / s1);
  let u;
  if (B > 1 + NEAR) { const dy = invSinhc(B), d = 2 * Math.sinh(dy / 2); u = (xi) => Math.sinh(dy * xi) / (d * Math.cosh(dy * (0.5 - xi))); }
  else if (B < 1 - NEAR) { const dx = invSinc(B), d = 2 * Math.sin(dx / 2); u = (xi) => Math.sin(dx * xi) / (d * Math.cos(dx * (0.5 - xi))); }
  else u = (xi) => xi * (1 + 2 * (B - 1) * (xi - 0.5) * (1 - xi));
  return (xi) => { const v = u(xi); return v / (A + (1 - A) * v); };
}
/** Vinokur's one-sided function: d xi / d t = s0 at t = 0, no curvature at t = 1 (eq. 54-61). */
export function vinokurOneSided(s0) {
  if (s0 > 1 + NEAR) { const dy = invSinhc(s0) / 2, d = Math.sinh(dy); return (xi) => Math.sinh(dy * xi) / (d * Math.cosh(dy * (1 - xi))); }
  if (s0 < 1 - NEAR) { const dx = invSinc(s0) / 2, d = Math.sin(dx); return (xi) => Math.sin(dx * xi) / (d * Math.cos(dx * (1 - xi))); }
  return (xi) => xi * (1 - 0.5 * (s0 - 1) * (1 - xi) * (2 - xi));
}
function sample(f, N) {
  const t = new Float64Array(N + 1);
  for (let k = 0; k <= N; k++) t[k] = f(k / N);
  t[0] = 0; t[N] = 1;
  return t;
}
/** N + 1 points on [0, 1] whose first interval is d0 and last d1 (fractions of the length). */
export function stretchTwoSided(N, d0, d1) {
  let a = d0, b = d1, t = null;
  for (let k = 0; k < 100; k++) {
    t = sample(vinokurTwoSided(1 / (N * a), 1 / (N * b)), N);
    const e0 = t[1] / d0, e1 = (1 - t[N - 1]) / d1;
    if (Math.abs(e0 - 1) < 1e-12 && Math.abs(e1 - 1) < 1e-12) break;
    a /= e0; b /= e1;
  }
  return t;
}
/** N + 1 points on [0, 1] whose first interval is d0. */
export function stretchOneSided(N, d0) {
  let a = d0, t = null;
  for (let k = 0; k < 100; k++) {
    t = sample(vinokurOneSided(1 / (N * a)), N);
    const e0 = t[1] / d0;
    if (Math.abs(e0 - 1) < 1e-12) break;
    a /= e0;
  }
  return t;
}

/* ── The outline ───────────────────────────────────────────────────── */
/**
 * Closes the trailing edge of an outline in the solver's order (lower trailing edge first, upper last):
 * each end moves half way to the other, each surface by a wedge that is zero at the leading edge.
 * Returns { x, z, gap (the end points' distance before, in chords), refused (gap above maxGap) }.
 */
export function closeTrailingEdge(x, z, maxGap = CGRID.maxGap) {
  // the leading edge: the point farthest from the ends' mid-point; the wedge grows along the chord's direction,
  // so the closing does not depend on how the outline is turned
  const n = x.length, mx = 0.5 * (x[0] + x[n - 1]), mz = 0.5 * (z[0] + z[n - 1]);
  let iLE = 0, far = -1;
  for (let i = 0; i < n; i++) { const r = (x[i] - mx) ** 2 + (z[i] - mz) ** 2; if (r > far) { far = r; iLE = i; } }
  const c = Math.sqrt(far), ex = (mx - x[iLE]) / c, ez = (mz - z[iLE]) / c, dx = x[n - 1] - x[0], dz = z[n - 1] - z[0];
  const gap = Math.hypot(dx, dz) / c;
  if (!(gap <= maxGap)) return { x, z, gap, refused: true };
  const along = (i) => (x[i] - x[iLE]) * ex + (z[i] - z[iLE]) * ez;
  const xc = Float64Array.from(x), zc = Float64Array.from(z), aLo = along(0), aUp = along(n - 1);
  for (let i = 0; i < n; i++) {
    const lower = i < iLE, w = (lower ? 0.5 : -0.5) * Math.max(0, along(i)) / (lower ? aLo : aUp);
    xc[i] += w * dx; zc[i] += w * dz;
  }
  xc[n - 1] = xc[0]; zc[n - 1] = zc[0];
  return { x: xc, z: zc, gap, refused: false };
}
// the place on the spline farthest from the trailing edge (tx, tz): the leading edge. Found where the distance's
// derivative, (p(s) - t) . p'(s), changes sign next to the farthest of 2000 samples, by bisection (the distance
// itself is flat at its top, so a search on it fixes s only to about 1e-8)
function leadingEdge(sp, S, tx, tz) {
  const d = (s) => (splineValue(sp.px, s) - tx) ** 2 + (splineValue(sp.pz, s) - tz) ** 2;
  const g = (s) => (splineValue(sp.px, s) - tx) * splineSlope(sp.px, s) + (splineValue(sp.pz, s) - tz) * splineSlope(sp.pz, s);
  let best = 0, bv = -1;
  for (let k = 0; k <= 2000; k++) { const s = (S * k) / 2000, v = d(s); if (v > bv) { bv = v; best = s; } }
  let a = Math.max(0, best - S / 2000), b = Math.min(S, best + S / 2000);
  if (!(g(a) > 0 && g(b) < 0)) return best;
  for (let k = 0; k < 200 && b - a > 0; k++) { const m = 0.5 * (a + b); if (m <= a || m >= b) break; if (g(m) > 0) a = m; else b = m; }
  return 0.5 * (a + b);
}

/* ── The grid ──────────────────────────────────────────────────────── */
/**
 * The C-grid round an outline given as x, z points (either way round, starting and ending at the trailing
 * edge, as parseAirfoilFile or nacaPoints give it). options override CGRID. Returns { ok: true, NI, NJ, x, y
 * (Float64Array, point (i, j) at i + j NI, in chords), ds (the first spacing of each line), iTEl, iTEu (the
 * trailing edge's two indices), iLE, nWake, chord (in the input's units), gap (the edge closed, in chords),
 * base (the points left out as the base of a blunt edge, as leaveOutBase gives them) } or { ok: false, error }.
 */
export function airfoilCgrid(xin, zin, options = {}) {
  const o = { ...CGRID, ...options };
  const { nSurf, nWake, NJ, R } = o;
  if (!(Number.isInteger(nSurf) && nSurf >= 17 && nSurf % 2 === 1)) throw new Error("nSurf must be an odd integer of 17 or more");
  if (!(Number.isInteger(nWake) && nWake >= 4 && Number.isInteger(NJ) && NJ >= 9)) throw new Error("nWake must be 4 or more and NJ 9 or more");
  if (!(R > 2 && o.dsWall > 0 && o.dsLE > 0 && o.dsTE > 0)) throw new Error("R must exceed 2 chords and the spacings be positive");
  const or = orientCoords(xin, zin), lb = leaveOutBase(or.x, or.z), cl = closeTrailingEdge(lb.x, lb.z, o.maxGap);
  if (cl.refused) {
    return { ok: false, error: `The trailing edge is ${(100 * cl.gap).toFixed(2)} % of the chord thick. The grid closes edges up to ${100 * o.maxGap} % and no thicker.` };
  }
  const sp = spline2d(cl.x, cl.z), S = sp.breaks[sp.breaks.length - 1], Tx = cl.x[0], Tz = cl.z[0];
  const sLE = leadingEdge(sp, S, Tx, Tz), Lx = splineValue(sp.px, sLE), Lz = splineValue(sp.pz, sLE);
  const chord = Math.hypot(Tx - Lx, Tz - Lz), ex = (Tx - Lx) / chord, ez = (Tz - Lz) / chord, nx = -ez, nz = ex;

  // the inner line: the lower wake from its far end, the surface, the upper wake out to its far end
  const nHalf = (nSurf - 1) / 2;
  const lo = stretchTwoSided(nHalf, (o.dsTE * chord) / sLE, (o.dsLE * chord) / sLE);
  const up = stretchTwoSided(nHalf, (o.dsLE * chord) / (S - sLE), (o.dsTE * chord) / (S - sLE));
  const surf = [];
  for (let k = 0; k <= nHalf; k++) surf.push(lo[k] * sLE);
  for (let k = 1; k <= nHalf; k++) surf.push(sLE + up[k] * (S - sLE));
  const wt = stretchOneSided(nWake, o.dsTE / R), wake = [];
  for (let k = nWake; k >= 1; k--) wake.push([Tx + wt[k] * R * chord * ex, Tz + wt[k] * R * chord * ez]);
  const inner = [...wake];
  for (let k = 0; k < nSurf; k++) inner.push(k === 0 || k === nSurf - 1 ? [Tx, Tz] : [splineValue(sp.px, surf[k]), splineValue(sp.pz, surf[k])]);
  for (let k = nWake - 1; k >= 0; k--) inner.push(wake[k]);
  const NI = inner.length, iTEl = nWake, iTEu = nWake + nSurf - 1;

  // the far field: straight above and below the wake, on a half circle about the trailing edge elsewhere
  const outer = new Array(NI), RC = R * chord;
  for (let i = 0; i < NI; i++) {
    if (i < iTEl || i > iTEu) {
      const along = (inner[i][0] - Tx) * ex + (inner[i][1] - Tz) * ez, side = i < iTEl ? -1 : 1;
      outer[i] = [Tx + along * ex + side * RC * nx, Tz + along * ez + side * RC * nz];
    }
  }
  const a0 = iTEl - 1, a1 = iTEu + 1, fN = new Float64Array(NI);
  for (let i = iTEl; i <= iTEu; i++) {   // the wall normal's direction: 0 straight below, 1/2 ahead, 1 straight above
    const tx = inner[i + 1][0] - inner[i - 1][0], tz = inner[i + 1][1] - inner[i - 1][1];
    let th = Math.atan2(-tz * nx + tx * nz, -tz * ex + tx * ez);   // the normal (-tz, tx) in the chord's frame
    if (th > Math.PI / 2) th -= 2 * Math.PI;
    fN[i] = Math.min(1, Math.max(0, (-Math.PI / 2 - th) / Math.PI));
    if (i > iTEl) fN[i] = Math.max(fN[i], fN[i - 1]);   // never back, so no two lines cross
  }
  for (let i = iTEl; i <= iTEu; i++) {
    const f = o.normalShare * fN[i] + (1 - o.normalShare) * ((i - a0) / (a1 - a0)), th = -Math.PI / 2 - Math.PI * f;
    const c = Math.cos(th), s = Math.sin(th);
    outer[i] = [Tx + RC * (c * ex + s * nx), Tz + RC * (c * ez + s * nz)];
  }

  // the wall normals, smoothed near the trailing edge, and how far each line may bend before it meets its neighbour
  const wx = new Float64Array(NI), wz = new Float64Array(NI);
  for (let i = 0; i < NI; i++) {
    const p = inner[Math.min(i + 1, NI - 1)], q = inner[Math.max(i - 1, 0)], tx = p[0] - q[0], tz = p[1] - q[1], l = Math.hypot(tx, tz);
    wx[i] = -tz / l; wz[i] = tx / l;   // left of the clockwise run: away from the body
  }
  for (let k = 0; k < o.tePasses; k++) {
    const ox = wx.slice(), oz = wz.slice();
    for (const c of [iTEl, iTEu]) for (let i = Math.max(1, c - o.teSmooth); i <= Math.min(NI - 2, c + o.teSmooth); i++) {
      const sx = ox[i - 1] + 2 * ox[i] + ox[i + 1], sz = oz[i - 1] + 2 * oz[i] + oz[i + 1], l = Math.hypot(sx, sz);
      wx[i] = sx / l; wz[i] = sz / l;
    }
  }
  const sStar = new Float64Array(NI).fill(Infinity);
  for (let i = 0; i < NI - 1; i++) {
    const tx = inner[i + 1][0] - inner[i][0], tz = inner[i + 1][1] - inner[i][1], D = Math.hypot(tx, tz);
    if (!(D > 0)) continue;
    const c = ((wx[i + 1] - wx[i]) * tx + (wz[i + 1] - wz[i]) * tz) / D;
    if (c < 0) { const st = -D / c; sStar[i] = Math.min(sStar[i], st); sStar[i + 1] = Math.min(sStar[i + 1], st); }
  }
  const W = o.crossWindow, E2 = new Float64Array(NI);
  for (let i = 0; i < NI; i++) {
    let m = Infinity;
    for (let k = Math.max(0, i - W); k <= Math.min(NI - 1, i + W); k++) m = Math.min(m, sStar[k]);
    E2[i] = Math.min(o.bendEnd * chord, 0.5 * m);
  }
  for (let k = 0; k < W; k++) { const e = E2.slice(); for (let i = 1; i < NI - 1; i++) E2[i] = Math.min(e[i], 0.25 * (e[i - 1] + 2 * e[i] + e[i + 1])); }

  // the lines, mapped to the chord's frame (leading edge at 0, trailing edge at 1)
  const x = new Float64Array(NI * NJ), y = new Float64Array(NI * NJ), ds = new Float64Array(NI).fill(o.dsWall);
  const put = (k, px, pz) => { const X = px - Lx, Z = pz - Lz; x[k] = (X * ex + Z * ez) / chord; y[k] = (Z * ex - X * ez) / chord; };
  const T = inner.map(([ax, az], i) => stretchOneSided(NJ - 1, (o.dsWall * chord) / Math.hypot(outer[i][0] - ax, outer[i][1] - az)));
  const line = (i) => {
    const [ax, az] = inner[i], [bx, bz] = outer[i], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    const t = T[i], e2 = E2[i], e1 = Math.min(o.bendFull * chord, 0.2 * e2);
    put(i, ax, az);
    for (let j = 1; j < NJ - 1; j++) {
      const s = t[j] * len, w = s <= e1 ? 1 : s >= e2 ? 0 : 0.5 * (1 + Math.cos((Math.PI * Math.log(s / e1)) / Math.log(e2 / e1)));
      put(i + j * NI, ax + s * ((1 - w) * ux + w * wx[i]), az + s * ((1 - w) * uz + w * wz[i]));
    }
    put(i + (NJ - 1) * NI, bx, bz);
  };
  for (let i = 0; i < NI; i++) line(i);
  // where two lines still cross, the points round the crossing are moved: their offsets from their wall points
  // are smoothed along the j line (1-2-1, four passes at a time) till no cell is folded. The wall row and the far
  // field stay. A grid still folded after maxRepair rounds is refused.
  let repairs = 0;
  for (; repairs < o.maxRepair; repairs++) {
    const hit = new Uint8Array(NI * NJ);
    let any = false;
    for (let j = 0; j < NJ - 1; j++) for (let i = 0; i < NI - 1; i++) {
      const a = i + j * NI, b = a + 1, c = b + NI, d = a + NI;
      if ((x[c] - x[a]) * (y[d] - y[b]) - (x[d] - x[b]) * (y[c] - y[a]) > 0) continue;
      any = true;
      for (let jj = Math.max(1, j - 3); jj <= Math.min(NJ - 2, j + 4); jj++) for (let ii = Math.max(1, i - 3); ii <= Math.min(NI - 2, i + 4); ii++) hit[ii + jj * NI] = 1;
    }
    if (!any) break;
    for (let pass = 0; pass < 4; pass++) {
      const ox = x.slice(), oy = y.slice();
      for (let k = 0; k < NI * NJ; k++) if (hit[k]) {   // the offsets from the wall point are smoothed, not the points
        const i = k % NI;
        x[k] = ox[i] + 0.25 * (ox[k - 1] - ox[i - 1] + 2 * (ox[k] - ox[i]) + ox[k + 1] - ox[i + 1]);
        y[k] = oy[i] + 0.25 * (oy[k - 1] - oy[i - 1] + 2 * (oy[k] - oy[i]) + oy[k + 1] - oy[i + 1]);
      }
    }
  }
  const g = { ok: true, NI, NJ, x, y, ds, iTEl, iTEu, iLE: iTEl + nHalf, nWake, chord, gap: cl.gap, base: lb.base, repairs };
  const folded = gridQuality(g).folded;
  if (folded) {
    return { ok: false, folded, error: `The grid round this section has ${folded} crossing cells: its outline turns too sharply (a bump, a step or a cove) for this grid generator to follow. The flow is not solved on it.` };
  }
  return g;
}

/**
 * The grid's quality as the solver needs it: { spacing: [least, most] (first spacing over the one asked
 * for), cosWall, cosCut (the worst |cos| of the angle between the first j line and the wall, on the
 * airfoil and on the cut), folded (cells whose area is not positive), at (where cosWall is) }.
 */
export function gridQuality(g) {
  const { NI, NJ, x, y } = g, id = (i, j) => i + j * NI;
  let lo = Infinity, hi = 0, cosWall = 0, cosCut = 0, at = -1, folded = 0;
  for (let i = 1; i < NI - 1; i++) {
    const nx = x[id(i, 1)] - x[id(i, 0)], ny = y[id(i, 1)] - y[id(i, 0)], q = Math.hypot(nx, ny) / g.ds[i];
    lo = Math.min(lo, q); hi = Math.max(hi, q);
    const tx = x[id(i + 1, 0)] - x[id(i - 1, 0)], ty = y[id(i + 1, 0)] - y[id(i - 1, 0)];
    const c = Math.abs(tx * nx + ty * ny) / (Math.hypot(tx, ty) * Math.hypot(nx, ny));
    if (i > g.iTEl && i < g.iTEu) { if (c > cosWall) { cosWall = c; at = i; } }
    else if (i !== g.iTEl && i !== g.iTEu) cosCut = Math.max(cosCut, c);
  }
  for (let j = 0; j < NJ - 1; j++) for (let i = 0; i < NI - 1; i++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    if (!((x[c] - x[a]) * (y[d] - y[b]) - (x[d] - x[b]) * (y[c] - y[a]) > 0)) folded++;
  }
  return { spacing: [lo, hi], cosWall, cosCut, folded, at };
}
