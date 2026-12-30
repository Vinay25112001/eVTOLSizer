/* A vortex lattice for a wing that is not flat: dihedral, a winglet, twist (CHG-128).

   The paneling is NASA TN D-6142's, as src/engine/vlm/lattice.js does it for the flat wing (R. J. Margason and
   J. E. Lamar, 1971): chordwise rows of elemental panels, a horseshoe vortex on each panel's quarter-chord line, the
   control point at the midspan of its three-quarter-chord line, symmetric loading by mirror images. What is added is
   J. E. Lamar's treatment of a bent planform (NASA TN D-8090, 1976, p. 8, eqs. 1-4):

   - each panel lies in its own surface's plane, a plane through the x axis direction tilted by its dihedral phi in the
     y-z plane (a winglet is a surface of dihedral near 90 deg); the horseshoe's bound leg lies in that plane and its
     trailing legs run aft from its ends parallel to x, so "the wakes of these bent lifting planforms are assumed to
     lie in their respective extended bent chord planes with no roll up";
   - the condition at control point i is on the velocity normal to its own plane, w cos(phi_i) - v sin(phi_i) (Lamar's
     eq. 2 writes it divided by cos phi, as a slope); with the free stream at angle of attack alpha and the panel at
     incidence eps_i (twist, washout, a winglet's toe), linear theory makes it
         sum_j Gamma_j [V_ij . n_i] = -U (alpha cos(phi_i) + eps_i),   n_i = (0, -sin phi_i, cos phi_i).
     The system is solved once for alpha = 1 rad with no incidence and once for the incidences at alpha = 0, so any
     angle of attack is the sum of the two.

   The induced drag is not taken from the panels' forces: each chordwise row is one lifting element of the Trefftz
   plane, from its inboard to its outboard edge, carrying the row's total circulation, and src/engine/vlm/trefftz.js
   (J. A. Blackwell Jr., NASA SP-405, 1976) gives the drag, the lift and the root bending moment from those.

   WHAT IS LEFT OUT, as for lattice.js: thickness and camber (an incidence stands for a section's zero-lift angle),
   any fuselage, nacelle or rotor, viscosity, stall, wake roll-up. The flow is incompressible here (Mach 0); the
   Prandtl-Glauert stretch of lattice.js is not carried over, and the caller is told so by the result's `mach`. */

import { horseshoeVelocity, solveLinear } from "./lattice.js";
import { elementsAlong, influenceMatrix, trefftzCoefficients } from "./trefftz.js";

/* A surface: its leading edge from le0 (inboard end) to le1 (outboard end), points [x, y, z] with y >= 0 and x aft;
   chords c0 and c1 along x at those ends; ns rows of equal width along the leading edge, nc panels on each row;
   incidence eps0 at the inboard end to eps1 at the outboard end, linear across the rows (radians, nose up; for a
   winglet, toward its own normal). */
function panelsOf(surface, si) {
  const { le0, le1, c0, c1, ns, nc, eps0 = 0, eps1 = 0 } = surface;
  if (!(ns >= 1 && nc >= 1 && c0 > 0 && c1 > 0)) throw new Error("a surface needs rows, panels and chords");
  const dy = le1[1] - le0[1], dz = le1[2] - le0[2];
  if (!(Math.hypot(dy, dz) > 0)) throw new Error("a surface needs a span");
  const phi = Math.atan2(dz, dy), edge = (t) => [le0[0] + (le1[0] - le0[0]) * t, le0[1] + dy * t, le0[2] + dz * t, c0 + (c1 - c0) * t];
  const at = (e, f) => [e[0] + f * e[3], e[1], e[2]];
  const panels = [], rows = [];
  for (let r = 0; r < ns; r++) {
    const ea = edge(r / ns), eb = edge((r + 1) / ns), eps = eps0 + (eps1 - eps0) * (r + 0.5) / ns;
    rows.push({ surface: si, ya: ea[1], za: ea[2], yb: eb[1], zb: eb[2], phi, eps, ca: ea[3], cb: eb[3] });
    for (let k = 0; k < nc; k++) {
      const f1 = (k + 0.25) / nc, f3 = (k + 0.75) / nc, Ca = at(ea, f3), Cb = at(eb, f3);
      panels.push({ row: rows.length - 1, k, A: at(ea, f1), B: at(eb, f1), C: [(Ca[0] + Cb[0]) / 2, (Ca[1] + Cb[1]) / 2, (Ca[2] + Cb[2]) / 2], phi, eps });
    }
  }
  return { panels, rows };
}

/* Solve the lattice of the right half; the left half is its mirror image. Returns the panels (corners A, B of the
   bound leg, control point C, dihedral phi, incidence eps, circulations ga per radian of alpha and ge for the
   incidences) and the rows (edges, total circulations Ga and Ge). */
export function solveNonplanar(surfaces) {
  const panels = [], rows = [];
  surfaces.forEach((s, si) => {
    const out = panelsOf(s, si), base = rows.length;
    out.panels.forEach((p) => panels.push({ ...p, row: p.row + base }));
    rows.push(...out.rows);
  });
  const n = panels.length, M = new Array(n), ra = new Array(n), re = new Array(n);
  for (let i = 0; i < n; i++) {
    const P = panels[i].C, ny = -Math.sin(panels[i].phi), nz = Math.cos(panels[i].phi), Mi = new Array(n);
    for (let j = 0; j < n; j++) {
      const q = panels[j], v = horseshoeVelocity(P, q.A, q.B);
      // the mirror image on the left half runs from the image of B to the image of A: a symmetric loading
      const m = horseshoeVelocity(P, [q.B[0], -q.B[1], q.B[2]], [q.A[0], -q.A[1], q.A[2]]);
      Mi[j] = (v[1] + m[1]) * ny + (v[2] + m[2]) * nz;
    }
    M[i] = Mi; ra[i] = -nz; re[i] = -panels[i].eps;
  }
  const ga = solveLinear(M.map((r) => r.slice()), ra), ge = solveLinear(M, re);
  if (!ga || !ge) throw new Error("solveNonplanar: singular lattice");
  rows.forEach((r) => { r.Ga = 0; r.Ge = 0; });
  panels.forEach((p, j) => { p.ga = ga[j]; p.ge = ge[j]; rows[p.row].Ga += ga[j]; rows[p.row].Ge += ge[j]; });
  return { mach: 0, panels, rows };
}

/* Coefficients at angle of attack alpha (rad), on the reference area S and semispan b2 (the flat wing's). */
export function nonplanarCoefficients(sol, { S, b2, alpha }) {
  const AR = (2 * b2) ** 2 / S, cAV = S / (2 * b2);
  const els = sol.rows.flatMap((r) => elementsAlong([[r.ya / b2, r.za / b2], [r.yb / b2, r.zb / b2]]));
  const x = sol.rows.map((r) => 2 * (r.Ga * alpha + r.Ge) / cAV);   // (c_n c)/c_AV = 2 Gamma/(U c_AV), U = 1
  return { ...trefftzCoefficients(els, x, AR, influenceMatrix(els, AR)), AR, x, els };
}

/* The angle of attack for a lift coefficient: the lift is linear in alpha. */
export function alphaForCL(sol, ref, CL) {
  const c0 = nonplanarCoefficients(sol, { ...ref, alpha: 0 }).CL, c1 = nonplanarCoefficients(sol, { ...ref, alpha: 1 }).CL;
  return (CL - c0) / (c1 - c0);
}
