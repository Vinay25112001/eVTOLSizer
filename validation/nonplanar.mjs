/* =====================================================================
   NONPLANAR LATTICE GATE (CHG-128)
   =====================================================================
   src/engine/vlm/nonplanar.js is the vortex lattice of NASA TN D-6142
   (src/engine/vlm/lattice.js) with J. E. Lamar's bent planforms (NASA
   TN D-8090, 1976, p. 8): every panel in its own surface's plane, the
   wakes in the extended chord planes, the tangency condition on the
   velocity normal to each panel, an incidence on every row; the
   induced drag, lift and root bending moment from the rows' loads by
   src/engine/vlm/trefftz.js. This gate holds:

   1. THE PANELS: every corner and control point in its surface's
      plane, the bound leg on the quarter-chord line and the control
      point on the three-quarter-chord line of the local chord, the
      incidence linear across the rows; a surface without rows, chord
      or span refused.
   2. THE FLAT WING IS LATTICE.JS'S: row circulations, lift-curve slope
      and far-field span efficiency equal to the last digits; an
      incidence on every panel is the same as that angle of attack.
   3. INVARIANCE: moving the whole wing and winglet in x and z changes
      nothing; a wing cut into two surfaces is the same wing.
   4. TANGENCY, CHECKED INDEPENDENTLY: the velocity the solved lattice
      and its mirror image induce, found by Gauss-Legendre quadrature of
      the Biot-Savart law (not lattice.js's closed form), cancels the
      free stream's normal to every panel of a wing with a canted,
      swept, toed winglet, for the angle of attack and for the twist.
   5. MUNK'S MINIMUM: no lattice loading has less induced drag than the
      Trefftz optimum of the same trace; the angle found for a lift
      coefficient gives that lift.
   6. NASA TP-1020 (H. H. Heyson, G. D. Riebe, C. L. Fulton, 1977,
      fig. 35, by their vortex lattice NARUVL): the gain in span
      efficiency and in root bending moment from their winglet (15 % of
      the semispan, cant 15 deg, chord half the tip chord, LE sweep 45
      deg) on their wing (taper 0.5, washout 5 deg, LE unswept), toe -4
      to +4 deg, aspect ratios 4 to 12, at the plot's corners, read by
      eye from a scan (0.005 in e, 0.002 in Mr), within bands set below.
   ===================================================================== */

import { solveNonplanar, nonplanarCoefficients, alphaForCL } from "../src/engine/vlm/nonplanar.js";
import { solveLattice, latticeForces, spanEfficiencyMidpoint } from "../src/engine/vlm/lattice.js";
import { optimumLoading } from "../src/engine/vlm/trefftz.js";

let pass = 0, fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass++; console.log(`  PASS  ${name}${detail ? "  (" + detail + ")" : ""}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? "  (" + detail + ")" : ""}`); }
}
const f = (v, d = 4) => Number(v).toFixed(d), g = (v) => Number(v).toExponential(2);
const D = Math.PI / 180;
const maxAbs = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/* TP-1020's family (p. 8 and fig. 29-36): semispan 1, taper 0.5, washout 5 deg linear, LE sweep 0; winglet of 15 % of
   the semispan in its own plane, cant 15 deg outward, chord half the tip chord, TE on the wing's TE, LE sweep 45 deg,
   no taper or twist; NARUVL's 20 x 10 on the wing and 10 x 5 on the winglet. */
function tp1020(AR, { winglet = null, washout = 5 * D, ns = 20, nc = 10, nsw = 10, ncw = 5, dx = 0, dz = 0 } = {}) {
  const b2 = 1, S = 4 / AR, cr = 2 * S / (2 * b2 * 1.5), ct = 0.5 * cr;
  const surf = [{ le0: [dx, 0, dz], le1: [dx, b2, dz], c0: cr, c1: ct, ns, nc, eps0: 0, eps1: -washout }];
  if (winglet) {
    const { len = 0.15, cant = 15 * D, toe = 0, sweep = 45 * D } = winglet, cw = ct / 2, x0 = dx + ct - cw, phi = Math.PI / 2 - cant;
    surf.push({ le0: [x0, b2, dz], le1: [x0 + len * Math.tan(sweep), b2 + len * Math.cos(phi), dz + len * Math.sin(phi)], c0: cw, c1: cw, ns: nsw, nc: ncw, eps0: toe, eps1: toe });
  }
  return { surf, sol: solveNonplanar(surf), ref: { S, b2 } };
}
const at = (c, CL) => nonplanarCoefficients(c.sol, { ...c.ref, alpha: alphaForCL(c.sol, c.ref, CL) });

console.log("\n1. The panels");
{
  const c = tp1020(8, { winglet: { toe: 2 * D } }), wl = c.surf[1], phi = Math.atan2(wl.le1[2] - wl.le0[2], wl.le1[1] - wl.le0[1]);
  const off = (P) => (P[1] - wl.le0[1]) * Math.sin(phi) - (P[2] - wl.le0[2]) * Math.cos(phi);
  const wp = c.sol.panels.filter((p) => c.sol.rows[p.row].surface === 1);
  check("every winglet corner and control point lies in the winglet's plane", wp.length === 50 && maxAbs(wp.flatMap((p) => [off(p.A), off(p.B), off(p.C)])) < 1e-14,
    `${wp.length} panels, largest offset ${g(maxAbs(wp.flatMap((p) => [off(p.A), off(p.B), off(p.C)])))}`);
  // the local chord at a spanwise fraction t of the surface: leading edge x and chord, both linear in t
  const chordAt = (s, t) => ({ x: s.le0[0] + (s.le1[0] - s.le0[0]) * t, c: s.c0 + (s.c1 - s.c0) * t });
  let worst = 0;
  c.sol.panels.forEach((p) => {
    const s = c.surf[c.sol.rows[p.row].surface], r = c.sol.rows[p.row], nsr = s.ns, rr = c.sol.rows.filter((q) => q.surface === r.surface).indexOf(r);
    const nc = s.nc, ta = rr / nsr, tb = (rr + 1) / nsr, ca = chordAt(s, ta), cb = chordAt(s, tb);
    worst = Math.max(worst, Math.abs(p.A[0] - (ca.x + (p.k + 0.25) / nc * ca.c)), Math.abs(p.B[0] - (cb.x + (p.k + 0.25) / nc * cb.c)),
      Math.abs(p.C[0] - (ca.x + (p.k + 0.75) / nc * ca.c + cb.x + (p.k + 0.75) / nc * cb.c) / 2));
  });
  check("the bound leg is on the quarter-chord and the control point on the three-quarter-chord line of each panel", worst < 1e-14, `largest error ${g(worst)}`);
  const wr = c.sol.rows.filter((r) => r.surface === 0);
  check("the washout is linear across the rows, taken at each row's middle", maxAbs(wr.map((r, k) => r.eps - (-5 * D) * (k + 0.5) / 20)) < 1e-15
    && maxAbs(c.sol.rows.filter((r) => r.surface === 1).map((r) => r.eps - 2 * D)) < 1e-15, `root row ${f(wr[0].eps / D, 3)} deg, tip row ${f(wr[19].eps / D, 3)} deg`);
  const refused = (s) => { try { solveNonplanar([s]); return false; } catch (e) { return /^a surface needs/.test(e.message); } };
  const ok = { le0: [0, 0, 0], le1: [0, 1, 0], c0: 0.3, c1: 0.2, ns: 4, nc: 2 };
  check("a surface without rows, without chord or without span is refused, and says why",
    refused({ ...ok, ns: 0 }) && refused({ ...ok, c1: 0 }) && refused({ ...ok, le1: [0.5, 0, 0] }) && !refused(ok));
}

console.log("\n2. The flat wing is lattice.js's");
{
  // a swept, tapered flat wing: lattice.js's own paneling (equal rows, nc per row)
  const AR = 8, b2 = 1, S = 4 / AR, cr = 2 * S / 3, ct = cr / 2, sw = 30 * D;
  const np = solveNonplanar([{ le0: [0, 0, 0], le1: [Math.tan(sw), 1, 0], c0: cr, c1: ct, ns: 20, nc: 10 }]);
  const rows = Array.from({ length: 20 }, (_, k) => ({ ya: k / 20, yb: (k + 1) / 20, nc: 10 }));
  const L = solveLattice({ rows, edgeX: (y, fr) => y * Math.tan(sw) + fr * (cr + (ct - cr) * y), mach: 0 });
  const dG = maxAbs(L.strips.map((s, k) => s.G - np.rows[k].Ga));
  check("the row circulations equal lattice.js's (AR 8, taper 0.5, LE sweep 30 deg, 20 x 10)", dG < 1e-12, `largest difference ${g(dG)}, root row ${f(np.rows[0].Ga, 6)}`);
  const c1 = nonplanarCoefficients(np, { S, b2, alpha: 1 }), CLa = latticeForces(L, { S, b2 }).CLa;
  check("the Trefftz lift per radian equals lattice.js's Kutta-Joukowski lift-curve slope", Math.abs(c1.CL / CLa - 1) < 1e-10, `${f(c1.CL, 6)} vs ${f(CLa, 6)} per rad`);
  const eM = spanEfficiencyMidpoint(L, b2);
  check("the span efficiency equals lattice.js's far-field midpoint value", Math.abs(c1.e - eM) < 1e-10, `${f(c1.e, 6)} vs ${f(eM, 6)}`);
  const CDref = CLa * CLa / (Math.PI * 8 * eM);   // b^2/S = 4/0.5 = 8: the drag from lattice.js's numbers alone
  check("the induced drag per rad^2 is CL_alpha^2/(pi AR e) with AR = b^2/S = 8", Math.abs(c1.CDi / CDref - 1) < 1e-10, `${f(c1.CDi, 6)} vs ${f(CDref, 6)}`);
  const ei = solveNonplanar([{ le0: [0, 0, 0], le1: [Math.tan(sw), 1, 0], c0: cr, c1: ct, ns: 20, nc: 10, eps0: 3 * D, eps1: 3 * D }]);
  check("an incidence of 3 deg on every panel is the same as 3 deg of angle of attack", maxAbs(ei.rows.map((r, k) => r.Ge - 3 * D * np.rows[k].Ga)) < 1e-14,
    `root row ${f(ei.rows[0].Ge, 6)} vs ${f(3 * D * np.rows[0].Ga, 6)}`);
}

console.log("\n3. Invariance");
{
  const a = tp1020(6, { winglet: { toe: 1 * D }, ns: 12, nc: 4, nsw: 6, ncw: 3 }), b = tp1020(6, { winglet: { toe: 1 * D }, ns: 12, nc: 4, nsw: 6, ncw: 3, dx: 0.37, dz: 0.21 });
  const d = maxAbs(a.sol.rows.flatMap((r, k) => [r.Ga - b.sol.rows[k].Ga, r.Ge - b.sol.rows[k].Ge]));
  check("moving the wing and winglet 0.37 aft and 0.21 up changes no circulation", d < 1e-12, `largest change ${g(d)}`);
  const AR = 8, S = 0.5, cr = 2 * S / 3, ct = cr / 2, cm = cr + (ct - cr) * 0.4;
  const one = solveNonplanar([{ le0: [0, 0, 0], le1: [0.3, 1, 0.1], c0: cr, c1: ct, ns: 20, nc: 4, eps0: 1 * D, eps1: -4 * D }]);
  const two = solveNonplanar([{ le0: [0, 0, 0], le1: [0.12, 0.4, 0.04], c0: cr, c1: cm, ns: 8, nc: 4, eps0: 1 * D, eps1: -1 * D },
    { le0: [0.12, 0.4, 0.04], le1: [0.3, 1, 0.1], c0: cm, c1: ct, ns: 12, nc: 4, eps0: -1 * D, eps1: -4 * D }]);
  const d2 = maxAbs(one.rows.flatMap((r, k) => [r.Ga - two.rows[k].Ga, r.Ge - two.rows[k].Ge]));
  check("a wing with dihedral and twist cut into two surfaces at 40 % of the semispan is the same wing", d2 < 1e-12, `largest difference ${g(d2)}`);
}

console.log("\n4. Tangency, checked by quadrature");
{
  // Gauss-Legendre nodes on [0, 1], 8 points, on 64 subintervals: the Biot-Savart law dV = G/(4 pi) dl x r / |r|^3
  const xg = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498, 0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
  const wg = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620, 0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
  const nodes = [];
  for (let m = 0; m < 64; m++) xg.forEach((x, i) => nodes.push([(m + (x + 1) / 2) / 64, wg[i] / 128]));
  const bs = (P, X, dl, w, out) => {
    const r = [P[0] - X[0], P[1] - X[1], P[2] - X[2]], q = Math.hypot(r[0], r[1], r[2]), k = w / (4 * Math.PI * q * q * q);
    out[0] += (dl[1] * r[2] - dl[2] * r[1]) * k; out[1] += (dl[2] * r[0] - dl[0] * r[2]) * k; out[2] += (dl[0] * r[1] - dl[1] * r[0]) * k;
  };
  const segment = (P, A, B, G, out) => { const dl = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; for (const [t, w] of nodes) bs(P, [A[0] + dl[0] * t, A[1] + dl[1] * t, A[2] + dl[2] * t], dl, G * w, out); };
  // a leg from A to +infinity along x, x = A_x + t/(1 - t): dl = dt/(1 - t)^2; sign -1 for the leg coming in from infinity
  const trailing = (P, A, G, out) => { for (const [t, w] of nodes) bs(P, [A[0] + t / (1 - t), A[1], A[2]], [1, 0, 0], G * w / ((1 - t) * (1 - t)), out); };
  const shoe = (P, A, B, G, out) => { trailing(P, A, -G, out); segment(P, A, B, G, out); trailing(P, B, G, out); };
  const c = tp1020(7, { winglet: { toe: -2 * D }, ns: 8, nc: 3, nsw: 4, ncw: 2 });
  const resid = (key, freeNormal) => c.sol.panels.map((p) => {
    const v = [0, 0, 0];
    for (const q of c.sol.panels) { shoe(p.C, q.A, q.B, q[key], v); shoe(p.C, [q.B[0], -q.B[1], q.B[2]], [q.A[0], -q.A[1], q.A[2]], q[key], v); }
    return v[1] * -Math.sin(p.phi) + v[2] * Math.cos(p.phi) + freeNormal(p);
  });
  const ra = resid("ga", (p) => Math.cos(p.phi)), re = resid("ge", (p) => p.eps);
  check("the solved angle-of-attack loading leaves no flow through any panel (wing 8 x 3, winglet 4 x 2)", maxAbs(ra) < 1e-6, `largest normal velocity ${g(maxAbs(ra))} of the free stream's 1 per rad`);
  check("the solved twist and toe loading leaves no flow through any panel", maxAbs(re) < 1e-6, `largest ${g(maxAbs(re))}, incidences ${f(Math.min(...c.sol.panels.map((p) => p.eps)) / D, 1)} to ${f(Math.max(...c.sol.panels.map((p) => p.eps)) / D, 1)} deg`);
}

console.log("\n5. Munk's minimum and the lift asked for");
{
  let worst = Infinity, n = 0, at4 = "";
  for (const AR of [4, 8, 12]) for (const toe of [-4, 0, 4]) {
    const c = tp1020(AR, { winglet: { toe: toe * D } }), r = at(c, 0.4), o = optimumLoading(r.els, r.AR, 0.4);
    worst = Math.min(worst, o.e - r.e); n++;
    if (AR === 4 && toe === 0) at4 = `A 4, toe 0: lattice ${f(r.e)}, optimum ${f(o.e)}`;
  }
  check("no lattice loading beats the Trefftz optimum of its own trace (A 4, 8, 12, toe -4, 0, 4)", worst > 0 && n === 9, `${at4}; least margin ${f(worst, 5)}`);
  const c = tp1020(8, { winglet: { toe: 1 * D } }), r = at(c, 0.73);
  check("the angle of attack found for CL 0.73 gives CL 0.73", Math.abs(r.CL - 0.73) < 1e-12, `CL ${f(r.CL, 12)}`);
}

console.log("\n6. NASA TP-1020, fig. 35 (NARUVL; read by eye)");
{
  const R = {};
  for (const AR of [4, 8, 12]) {
    const base = tp1020(AR), e0 = at(base, 0.4).e, M0 = at(base, 1.0).CWB;
    R[AR] = [-4, -2, 0, 2, 4].map((toe) => { const w = tp1020(AR, { winglet: { toe: toe * D } }); return { toe, e: at(w, 0.4).e / e0, M: at(w, 1.0).CWB / M0 }; });
  }
  const best4 = R[4].reduce((m, p) => (p.e > m.e ? p : m)), end4 = R[4][4], low12 = R[12][0];
  // The plot: A 4 peaks at about e 1.163, Mr 1.054; its +4 deg end is at about (1.060, 1.157); A 12's -4 deg end at
  // about (1.018, 1.015). Ours runs about 0.012 low in e at A 4 at NARUVL's paneling (0.005 of it is paneling: the
  // gain grows by that much at 80 rows). The scan is read to about 0.005 in e (grid 0.05) and 0.002 in Mr (grid
  // 0.02); the bands are 0.02 in e and 0.006 in Mr, which leave 0.008 and 0.004 above the gaps found. 19 of the 25
  // mutants of CHG-128 fail one of these checks.
  check("A 4: the best toe gains e within 0.02 of the plot's 1.163", Math.abs(best4.e - 1.163) < 0.02, `ours ${f(best4.e, 3)} at toe ${best4.toe} deg, Mr ${f(best4.M, 3)} (plot 1.054)`);
  check("A 4, toe +4 deg: Mr within 0.006 of the plot's 1.060, e within 0.02 of 1.157", Math.abs(end4.M - 1.06) < 0.006 && Math.abs(end4.e - 1.157) < 0.02, `ours (${f(end4.M, 3)}, ${f(end4.e, 3)})`);
  check("A 12, toe -4 deg: Mr within 0.006 of the plot's 1.018, e within 0.02 of 1.015", Math.abs(low12.M - 1.018) < 0.006 && Math.abs(low12.e - 1.015) < 0.02, `ours (${f(low12.M, 3)}, ${f(low12.e, 3)})`);
  const rises = [4, 8, 12].every((AR) => R[AR].every((p, i) => i === 0 || p.M > R[AR][i - 1].M));
  const inner = [4, 8, 12].every((AR) => { const k = R[AR].indexOf(R[AR].reduce((m, p) => (p.e > m.e ? p : m))); return k > 0 && k < 4; });
  check("the carpet's shape: Mr rises with toe at every A; the gain in e peaks between -4 and +4 deg", rises && inner,
    [4, 8, 12].map((AR) => `A ${AR}: e ${R[AR].map((p) => f(p.e, 3)).join("/")}`).join("; "));
  check("the gain falls with aspect ratio at every toe, as the carpet's A 4-to-12 order", [0, 1, 2, 3, 4].every((i) => R[4][i].e > R[8][i].e && R[8][i].e > R[12][i].e),
    `toe 0: ${f(R[4][2].e, 3)} > ${f(R[8][2].e, 3)} > ${f(R[12][2].e, 3)}`);
}

console.log(`\nNONPLANAR LATTICE GATE: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
