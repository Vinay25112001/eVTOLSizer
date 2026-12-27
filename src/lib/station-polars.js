/* =====================================================================
   SECTION POLARS COMPUTED ALONG THE BLADE, FOR THE BEM ROTOR TAB
   (CHG-104, WT-3 part 2)

   The tab's blade-element solver (engine/rotor-bem.js) asks its section
   polar for cl and cd at an angle of attack, a Reynolds number and a Mach
   number (Ning 2021, eq. 18). This module builds that function from polars
   that the section solver (engine/section-flow, the mfoil port of CHG-090)
   computes at six stations along the blade.

   - The stations sit at x = xh + (1 - xh) f for f = 0, 1/4, 1/2, 3/4, 7/8
     and 1, closer together at the tip, where the Mach number narrows the
     range of usable angles. Each is computed at the blade speed of its own
     radius: Re = rho Omega r c / mu, Ma = Omega r / a.
   - Between two stations cl and cd are linear in ln Re. At a fixed chord,
     Re and Ma both scale with the local speed, so one number places an
     annulus between its stations. Within one station they are linear in
     angle between computed rows.
   - Only the rows the section panel would use are used: converged, with the
     flow subsonic everywhere on the section (readPolar's `usable`), and of
     those only the unbroken run of angles around 0 degrees.

   NOTHING IS EXTRAPOLATED. Outside a station's usable angles, cl and cd are
   held at the end row's values so that the solver's bracket search sees a
   continuous function. A solved annulus whose angle lies outside the usable
   angles of either neighbouring station, or whose Reynolds number lies
   outside the stations', is refused and named (pastUsable).
   validation/rotor-polars.mjs shows that the held values do not change any
   accepted result.
   ===================================================================== */

import { readPolar } from "./section-polar.js";

const DEG = Math.PI / 180;

/** Where along the blade the polars are computed, as fractions of the span outside the hub. */
export const STATION_FRACTIONS = [0, 0.25, 0.5, 0.75, 0.875, 1];

/** The angles computed at each station, degrees. */
export const POLAR_ALPHAS = Array.from({ length: 15 }, (_, i) => -2 + i);

/** A station needs at least this many usable angles in its unbroken run. */
export const MIN_STATION_ROWS = 5;

/**
 * The section-solver jobs for one blade: one per station, each in the form
 * engine/section-flow/polar.js computePolar takes (and panels/section-flow-worker.js posts on).
 * rotor { R (m), hubR (fraction of R), chordAt(x) (m), Omega (rad/s) }, air { rho, mu, a },
 * section { naca }, ncrit.
 */
export function stationJobs(rotor, air, section, ncrit) {
  const { R, hubR, chordAt, Omega } = rotor;
  return STATION_FRACTIONS.map((f) => {
    const x = hubR + (1 - hubR) * f, V = Omega * x * R, c = chordAt(x);
    return { x, job: { naca: section.naca, Re: air.rho * V * c / air.mu, Ma: V / air.a, ncrit, alphas: POLAR_ALPHAS.slice() } };
  });
}

/** The cache key of one job: the same section, flow and angles give the same polar. */
export function jobKey(job) {
  return [job.naca, job.Re.toPrecision(6), job.Ma.toFixed(4), job.ncrit, job.alphas.join(",")].join("|");
}

/** The unbroken run of usable rows on the computed angle grid around 0 deg (or the nearest usable angle). */
export function usableRun(polar, alphas = POLAR_ALPHAS) {
  const got = readPolar(polar);
  const ok = new Map(got.usable.map((r) => [r.alpha, r]));
  const grid = [...new Set(alphas)].sort((a, b) => a - b);
  if (!ok.size) return { rows: [], got };
  let k = grid.findIndex((a) => ok.has(a) && a >= 0);
  if (k < 0) k = grid.findLastIndex((a) => ok.has(a));
  let i = k, j = k;
  while (i > 0 && ok.has(grid[i - 1])) i--;
  while (j < grid.length - 1 && ok.has(grid[j + 1])) j++;
  return { rows: grid.slice(i, j + 1).map((a) => ok.get(a)), got };
}

/** cl, cd within one station at angle aDeg, held at the end rows outside them. */
function within(rows, aDeg) {
  const n = rows.length;
  if (aDeg <= rows[0].alpha) return rows[0];
  if (aDeg >= rows[n - 1].alpha) return rows[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rows[m].alpha <= aDeg) lo = m; else hi = m; }
  const A = rows[lo], B = rows[hi], w = (aDeg - A.alpha) / (B.alpha - A.alpha);
  return { cl: A.cl + w * (B.cl - A.cl), cd: A.cd + w * (B.cd - A.cd) };
}

/**
 * The blade's polar from its computed stations. stations: [{ x, job, polar }] with polar the
 * computePolar result for job. Returns { ok, reason, stations, polar(alphaRad, Re), usableAt(Re), ReMin, ReMax }.
 */
export function stationSet(stations) {
  if (!Array.isArray(stations) || stations.length < 2) return { ok: false, reason: "fewer than two stations" };
  const st = stations.map((s) => {
    const { rows, got } = usableRun(s.polar, s.job.alphas);
    return { x: s.x, Re: s.job.Re, Ma: s.job.Ma, rows: rows.map((r) => ({ alpha: r.alpha, cl: r.cl, cd: r.cd })),
             lo: rows[0]?.alpha, hi: rows.at(-1)?.alpha, lost: got.lost, sonic: got.sonic };
  }).sort((p, q) => p.Re - q.Re);
  const short = st.filter((s) => s.rows.length < MIN_STATION_ROWS);
  if (short.length) {
    return { ok: false, stations: st,
             reason: `the section gave fewer than ${MIN_STATION_ROWS} usable angles in a row at r/R ${short.map((s) => s.x.toFixed(3)).join(", ")}` };
  }
  const lnRe = st.map((s) => Math.log(s.Re)), ReMin = st[0].Re, ReMax = st.at(-1).Re;
  const pair = (Re) => {
    const x = Math.log(Re);
    let k = 1;
    while (k < st.length - 1 && lnRe[k] < x) k++;
    const w = Math.min(1, Math.max(0, (x - lnRe[k - 1]) / (lnRe[k] - lnRe[k - 1])));
    return { L: st[k - 1], H: st[k], w };
  };
  const polar = (alpha, Re) => {
    const { L, H, w } = pair(Re), aDeg = alpha / DEG, l = within(L.rows, aDeg), h = within(H.rows, aDeg);
    return { cl: l.cl + w * (h.cl - l.cl), cd: l.cd + w * (h.cd - l.cd) };
  };
  const usableAt = (Re) => {
    if (!(Re >= ReMin * (1 - 1e-9) && Re <= ReMax * (1 + 1e-9))) return null;
    const { L, H } = pair(Re);
    return { lo: Math.max(L.lo, H.lo), hi: Math.min(L.hi, H.hi) };
  };
  return { ok: true, stations: st, polar, usableAt, ReMin, ReMax };
}

/**
 * The solved annuli that the computed polars cannot speak for: Reynolds number outside the
 * stations', or angle of attack outside the usable angles of the two stations around it.
 * Returns [{ x, alphaDeg, Re, lo, hi, why }] ("Re" or "angle").
 */
export function pastUsable(res, set) {
  const out = [];
  for (const s of res?.stations ?? []) {
    if (!s.ok) continue;
    const u = set.usableAt(s.Re), aDeg = s.alpha / DEG;
    if (!u) out.push({ x: s.x, alphaDeg: aDeg, Re: s.Re, lo: null, hi: null, why: "Re" });
    else if (aDeg < u.lo - 1e-9 || aDeg > u.hi + 1e-9) out.push({ x: s.x, alphaDeg: aDeg, Re: s.Re, lo: u.lo, hi: u.hi, why: "angle" });
  }
  return out;
}
