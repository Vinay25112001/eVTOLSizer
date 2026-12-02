/* =====================================================================
   MONTE CARLO SUMMARY: samples, statistics, histogram bins, empirical CDF
   =====================================================================
   Moved out of App.jsx runMonteCarlo (CHG-022) so the Monte Carlo tab and
   validation/chart-axes.mjs collect and bin exactly the same way. mcStats
   and buildCDF are unchanged in the move; buildHist and addSample are
   changed as noted.
   ===================================================================== */

export const newSamples = () => ({ MTOW: [], Etot: [], Phov: [], LDact: [], SM: [], Wbat: [], feasible: [] });

/* Adds one sized sample; false when it is not counted (App.jsx's bounds,
   500 to 6000 kg). A design with no wing has no static margin: the engine
   returns null, and null * 100 is 0, so every multicopter run used to
   report a static margin of 0 %. Such a sample adds nothing to SM. */
export function addSample(A, Rs) {
  if (!Rs || !isFinite(Rs.MTOW) || Rs.MTOW > 6000 || Rs.MTOW < 500) return false;
  A.MTOW.push(Rs.MTOW);
  A.Etot.push(Rs.Etot);
  A.Phov.push(Rs.Phov);
  A.LDact.push(Rs.LDact);
  if (Number.isFinite(Rs.SM_vt)) A.SM.push(Rs.SM_vt * 100);
  A.Wbat.push(Rs.Wbat);
  A.feasible.push(Rs.feasible ? 1 : 0);
  return true;
}

/* The results the Monte Carlo and Overview tabs read. */
export function mcSummary(A, N, failCount) {
  const one = (k) => ({ stats: mcStats(A[k]), hist: buildHist(A[k]) });
  return {
    N, failCount,
    MTOW: { ...one("MTOW"), cdf: buildCDF(A.MTOW), raw: A.MTOW },
    Etot: one("Etot"), Phov: one("Phov"), LDact: one("LDact"),
    SM: { ...one("SM"), raw: A.SM },
    Wbat: one("Wbat"),
    feasRate: A.feasible.length ? (A.feasible.reduce((s, v) => s + v, 0) / A.feasible.length * 100).toFixed(1) : "0.0",
  };
}

/* Mean, population standard deviation, and the order statistics at
   floor(f n) of the sorted samples. */
export function mcStats(arr) {
  if (!arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
  const variance = arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length;
  const std = Math.sqrt(variance);
  const q = (f) => sorted[Math.floor(f * sorted.length)];
  return { mean, std, p5: q(0.05), p25: q(0.25), p50: q(0.50), p75: q(0.75), p95: q(0.95),
           min: sorted[0], max: sorted[sorted.length - 1], n: arr.length };
}

/* Forty equal bins from the smallest sample to the largest. Each bin
   carries its centre x and its edges x0, x1 at full precision (CHG-022):
   rounded to 0.1, the centres of a narrow distribution collided (a static
   margin spread of 14.56-14.60 % put many bins at x = 14.6), and on the
   number axes the charts now use, bars that share an x have no width.
   When every sample is equal there is one bin; the width w = 0 used to
   make every bin index NaN and leave all forty bins empty. */
export function buildHist(arr, bins = 40) {
  if (!arr.length) return [];
  const mn = Math.min(...arr), mx = Math.max(...arr);
  if (!(mx > mn)) return [{ x: mn, x0: mn - 0.5, x1: mn + 0.5, count: arr.length, pct: 100 }];
  const w = (mx - mn) / bins;
  const counts = Array(bins).fill(0);
  arr.forEach((val) => { counts[Math.min(bins - 1, Math.floor((val - mn) / w))]++; });
  return counts.map((cnt, i) => ({
    x: mn + i * w + w / 2, x0: mn + i * w, x1: mn + (i + 1) * w, count: cnt,
    pct: +(cnt / arr.length * 100).toFixed(2),
  }));
}

/* About 200 points of the sorted samples, each with its share of the
   points so far, in percent. */
export function buildCDF(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted.filter((_, i) => i % Math.max(1, Math.floor(sorted.length / 200)) === 0)
    .map((v, i, all) => ({ x: +v.toFixed(1), cdf: +((i + 1) / all.length * 100).toFixed(1) }));
}
