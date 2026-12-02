/* =====================================================================
   CONVERGENCE SWEEPS — the tolerance and T/W sweeps, by the real solver
   =====================================================================
   The Convergence tab used to draw two sweeps that runSizing computed with
   its own simplified re-solves, and both disagreed with the converged design
   on the same screen (audit F-G02 and F-G03, HIGH):

   - The T/W sweep never used the T/W it swept. Its loop sized every point at
     T/W = 1.0, so the chart was one flat value, 2016.8 kg, captioned as
     "scales as T/W^1.5", 27 % under the converged MTOW it sat beside.
   - The tolerance sweep was a separate solver seeded at a literal 2177 kg
     with fixed L/D and no weight build-up, converging 26.7 % under the KPI.
   - The T/W table then computed hover power with T/W applied twice and sea
     level density, 18 % under the engine's hover power.

   Each point here is ONE FULL SIZING RUN of the same engine that produced the
   design on screen, with only the swept input changed. Nothing is
   re-derived, so the sweep cannot drift from the solver it describes, and
   the point at the current setting IS the design on screen.

   Cost is a full sizing run per point, so the tab runs this on demand. */

export const TOL_EXPS = [-1, -2, -3, -4, -5, -6, -7, -8, -9, -10];
export const TW_POINTS = [1.0, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5];

/* The sweeps do not depend on the CURRENT tolerance or T/W (they sweep
   them), so those two are left out of the key: moving either slider only
   moves the highlight, it does not invalidate the results. */
export function sweepKey(params) {
  const { convTolExp, twRatio, ...rest } = params || {};
  return JSON.stringify(rest);
}

/* One job per point, in the order they are run. */
export function sweepJobs(params) {
  return [
    ...TOL_EXPS.map((exp) => ({ kind: "tol", value: exp, params: { ...params, convTolExp: exp } })),
    ...TW_POINTS.map((tw) => ({ kind: "tw", value: tw, params: { ...params, twRatio: tw } })),
  ];
}

const num = (v) => (Number.isFinite(v) ? v : null);

/* The row a run contributes. Only fields the engine itself reports. */
export function sweepRow(job, R) {
  if (!R || !(R.MTOW > 0)) return { kind: job.kind, value: job.value, failed: true };
  if (job.kind === "tol") {
    return { kind: "tol", value: job.value, exp: job.value, tol: `1e${job.value}`,
      R1iters: num(R.itersR1), R2iters: num(R.itersR2),
      totalIters: num(R.itersR1) != null && num(R.itersR2) != null ? R.itersR1 + R.itersR2 : null,
      MTOW: R.MTOW, converged: !!R.r2Converged };
  }
  return { kind: "tw", value: job.value, tw: job.value, R1: num(R.MTOW1), R2: R.MTOW,
    Phov: num(R.Phov), PmotInstalledKW: num(R.PmotInstalledKW), motorSizedBy: R.motorSizedBy ?? null,
    converged: !!R.r2Converged };
}

/* Synchronous form, for the gate and for any caller that can wait. */
export function runSweeps(size, params) {
  const rows = sweepJobs(params).map((job) => {
    let R = null;
    try { R = size(job.params); } catch { R = null; }
    return sweepRow(job, R);
  });
  return { key: sweepKey(params), tol: rows.filter((r) => r.kind === "tol"), tw: rows.filter((r) => r.kind === "tw") };
}
