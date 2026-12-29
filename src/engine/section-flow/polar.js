// A polar (cl, cd, cm against angle of attack) from the coupled solver, by continuation in angle of
// attack: each angle starts from the converged solution of the one before it.
//
// The solver is the port of mfoil (solver.js). The sweep logic in this file is the project's own:
// `sweep` decides the order of the angles and `reach` the routes to one angle; neither knows anything
// of the flow, so validation/section-flow.mjs drives both with scripted outcomes; `computePolar`
// gives them the solver.

import { createFoil, solveViscous, continueViscous, maxEdgeMach } from "./solver.js";
import { MIN_TE_GAP } from "./geometry.js";

// Everything a later angle needs to start from this one.
const snapshot = (M) => ({
  alpha: M.oper.alpha, U: Float64Array.from(M.glob.U), turb: Uint8Array.from(M.vsol.turb),
  isol: { Istag: [...M.isol.Istag], sgnue: Float64Array.from(M.isol.sgnue), sstag: M.isol.sstag, xstag: [...M.isol.xstag], sstag_ue: [...M.isol.sstag_ue] },
});
function restore(M, s) {
  M.glob.U = Float64Array.from(s.U); M.vsol.turb = Uint8Array.from(s.turb);
  Object.assign(M.isol, { Istag: [...s.isol.Istag], sgnue: Float64Array.from(s.isol.sgnue), sstag: s.isol.sstag, xstag: [...s.isol.xstag], sstag_ue: [...s.isol.sstag_ue] });
}

// Where a surface (0 lower, 1 upper) goes turbulent, as a fraction of chord; 1 when its boundary layer
// is still laminar at the trailing edge (the solver's own record is then left over from an earlier state).
function transitionAt(M, is) {
  const Is = M.vsol.Is[is];
  return M.vsol.turb[Is[Is.length - 1]] ? M.vsol.Xt[is][1] / M.geom.chord : 1;
}

// One angle, from `from` (a snapshot) or from a fresh boundary layer (null).
//   "kept":    the snapshot's boundary layer, edge velocity and stagnation panel (continueViscous);
//   "restart": mfoil's restart, the snapshot's boundary layer under the inviscid edge velocity.
function solveAt(M, alpha, from, mode) {
  M.oper.alpha = alpha; M.oper.givencl = false;
  if (from) { restore(M, from); M.oper.initbl = false; } else M.oper.initbl = true;
  try { if (from && mode === "kept") continueViscous(M); else solveViscous(M); } catch (e) { return { ok: false, why: e.message }; }
  const P = M.post;
  if (!M.glob.conv || ![P.cl, P.cd, P.cm].every(Number.isFinite)) return { ok: false, why: "not converged" };
  return { ok: true };
}

/**
 * One angle by every route in turn: from the converged angle `last`, from scratch, then from `last` in
 * two and in four smaller steps. It knows nothing of the flow:
 *   solve(alpha, from, mode) solves one angle from the state `from` (null: a fresh boundary layer) and
 *                            returns the converged state, or null; a state carries its angle as .alpha
 *   start    "kept" or "restart": how an angle starts from another; "restart" leaves the kept-state
 *            route out
 *   quick    stop after the routes that start from `last` in one step
 *   noFresh  skip the fresh start (it has been tried at this angle)
 * Returns { ok, tries, how, snap (the converged state) }.
 */
export function reach(solve, alpha, last, start, { quick = false, noFresh = false } = {}) {
  let tries = 0, s;
  if (last && start === "kept") { tries++; if ((s = solve(alpha, last, "kept"))) return { ok: true, tries, how: "kept", snap: s }; }
  if (last) { tries++; if ((s = solve(alpha, last, "restart"))) return { ok: true, tries, how: "restart", snap: s }; }
  if (quick) return { ok: false, tries };
  if (!noFresh) { tries++; if ((s = solve(alpha, null))) return { ok: true, tries, how: "fresh", snap: s }; }
  if (last) {
    for (const parts of [2, 4]) {
      s = last;
      for (let k = 1; k <= parts && s; k++) { tries++; s = solve(last.alpha + (alpha - last.alpha) * k / parts, s, start); }
      if (s) return { ok: true, tries, how: `${parts} steps`, snap: s };
    }
  }
  return { ok: false, tries };
}

/** A fresh start is tried at this many angles, nearest zero first, before the sweep is abandoned. */
export const SEED_TRIES = 5;
/** Past `giveUp` angles in a row without a solution, a fresh start is tried at this many angles in a
    row before the direction is abandoned. (NACA 2412 at Re 6.2e6, Mach 0.2, Ncrit 6 has no solution
    at 4 and 5 degrees by any route, and a fresh start at 6 degrees converges.) */
export const JUMP_TRIES = 3;

/**
 * The order in which the angles A (ascending) are solved. It knows nothing of the flow:
 *   tryAngle(i, j, opts) solves angle i starting from the converged angle j (null: a fresh boundary
 *                        layer) and returns { ok, tries, how }; opts { noFresh } or { quick } (see reach)
 *   note(i, result, again) is called after each attempt that settles a row
 * 1. A first solution from a fresh boundary layer, at the angle nearest zero. A fresh start can fail
 *    where a neighbouring angle's does not, so up to SEED_TRIES angles are tried, nearest zero first.
 * 2. From there up, then from there down, each angle starting from the last converged one. After
 *    `giveUp` angles in a row without a solution a fresh start is tried at each angle beyond, and the
 *    first that converges carries the sweep on. After JUMP_TRIES fresh starts in a row without a
 *    solution the angles beyond are not tried (tries 0).
 * 3. An angle left without a solution that has a converged angle on its far side is tried once more,
 *    from that side, by the quick routes only (`again` true). The pass works back towards the first
 *    angle, so an angle recovered this way serves its neighbour in turn.
 */
export function sweep(A, tryAngle, note, { giveUp = 2 } = {}) {
  const n = A.length, ok = new Array(n).fill(false), spent = new Array(n).fill(0);
  const settle = (i, r, again = false) => { ok[i] = r.ok; spent[i] += r.tries; note(i, { ...r, tries: spent[i] }, again); };
  const byNearness = A.map((_, i) => i).sort((i, j) => Math.abs(A[i]) - Math.abs(A[j]) || i - j);
  let seed = -1;
  for (const i of byNearness.slice(0, SEED_TRIES)) {
    const r = tryAngle(i, null, {});
    if (r.ok) { seed = i; settle(i, r); break; }
    spent[i] += r.tries;
  }
  if (seed < 0) { for (let i = 0; i < n; i++) settle(i, { ok: false, tries: 0 }); return; }
  for (const dir of [1, -1]) {
    let last = seed, fails = 0, jumps = 0;
    for (let i = seed + dir; i >= 0 && i < n; i += dir) {
      if (fails < giveUp) {
        const r = tryAngle(i, last, { noFresh: spent[i] > 0 });
        settle(i, r);
        if (r.ok) { last = i; fails = 0; } else fails++;
      } else if (jumps < JUMP_TRIES) {
        const r = spent[i] > 0 ? { ok: false, tries: 0 } : tryAngle(i, null, {});
        settle(i, r);
        if (r.ok) { last = i; fails = 0; jumps = 0; } else jumps++;
      } else settle(i, { ok: false, tries: 0 });
    }
  }
  const second = (i, far) => { if (!ok[i] && ok[far]) settle(i, tryAngle(i, far, { quick: true }), true); };
  for (let i = n - 2; i > seed; i--) second(i, i + 1);
  for (let i = 1; i < seed; i++) second(i, i - 1);
}

/**
 * The polar of one section at one Reynolds number, Mach number and Ncrit.
 *   naca "2412" or x, z coordinates (trailing edge round to trailing edge, either way), name
 *   alphas  degrees, any order
 *   start   "kept" (default) or "restart": how an angle starts from another (see solveAt)
 *   giveUp  after this many angles in a row without a converged solution the sweep stops carrying a
 *           direction on from its neighbour and tries fresh starts (sweep, 2)
 *   onPoint(row, done, total, again) after each angle; `again` true for a second attempt (sweep, 3)
 *   pressureAt  an angle of `alphas` whose pressure coefficient along the surface is wanted as well
 *           (the Wind tunnel tab's chart, CHG-119); left out, the result is as it always was
 * Returns { name, Re, Ma, ncrit, npanel, rows }, rows in ascending angle. A row with converged false
 * has no coefficients; its `tries` is 0 when the angle was not attempted. With pressureAt, also
 * `pressure`: { alpha, chord, x, z, cp } at the surface nodes (trailing edge round to trailing edge,
 * as the solver orders them, in the solver's units, of which the chord is `chord`; cp from the coupled
 * solution's edge speed, the cp the solver's cl and cm integrate), or null when that angle has no
 * converged solution.
 */
export function computePolar({ naca, x, z, name, Re, Ma = 0, ncrit = 9, alphas, npanel = 199, giveUp = 2, start = "kept", onPoint, pressureAt } = {}) {
  if (!(Re > 0)) throw new Error("computePolar: Re must be positive");
  if (!(Ma >= 0 && Ma < 1)) throw new Error("computePolar: Ma must be from 0 up to, not including, 1");
  if (!(ncrit > 0)) throw new Error("computePolar: ncrit must be positive");
  if (!Array.isArray(alphas) || !alphas.length || !alphas.every(Number.isFinite)) throw new Error("computePolar: alphas must be a list of angles");
  const M = createFoil({ naca, x, z, name, npanel, minGap: MIN_TE_GAP, leaveBase: true });
  M.oper.Re = Re; M.oper.Ma = Ma; M.param.ncrit = ncrit;
  const A = [...new Set(alphas)].sort((a, b) => a - b), n = A.length, rows = new Array(n).fill(null), snaps = new Array(n).fill(null);
  let done = 0, pressure = null;
  const solve = (alpha, from, mode) => (solveAt(M, alpha, from, mode).ok ? snapshot(M) : null);
  const tryAngle = (i, j, opts) => {
    const r = j == null ? reach(solve, A[i], null, start) : reach(solve, A[i], snaps[j], start, opts);
    if (r.ok) snaps[i] = r.snap;
    return r;
  };
  const note = (i, r, again) => {
    const P = M.post;          /* the solver still holds angle i when r.ok */
    rows[i] = r.ok
      ? { alpha: A[i], converged: true, cl: P.cl, cd: P.cd, cdp: P.cdp, cdf: P.cdf, cm: P.cm,
          xtrTop: transitionAt(M, 1), xtrBot: transitionAt(M, 0),
          machMax: maxEdgeMach(M), iterations: M.glob.iterations, tries: r.tries, how: r.how }
      : { alpha: A[i], converged: false, tries: r.tries };
    if (r.ok && A[i] === pressureAt) {
      const N = M.foil.N;
      pressure = { alpha: A[i], chord: M.geom.chord, x: Array.from(M.foil.x.slice(0, N)), z: Array.from(M.foil.z.slice(0, N)), cp: Array.from(P.cp.slice(0, N)) };
    }
    if (!again) done++;
    if (onPoint) onPoint(rows[i], done, n, again);
  };
  sweep(A, tryAngle, note, { giveUp });
  const out = { name: M.geom.name, Re, Ma, ncrit, npanel, rows, edge: M.geom.edge, respaced: M.foil.respaced };
  if (pressureAt !== undefined) out.pressure = pressure;
  return out;
}
