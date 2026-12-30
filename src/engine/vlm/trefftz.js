/* Induced drag of a nonplanar lifting system in the Trefftz plane (CHG-127).

   The method is J. A. Blackwell Jr.'s, "Numerical method to calculate the induced drag or optimum loading for
   arbitrary non-planar aircraft", NASA SP-405 (Vortex-Lattice Utilization, 1976), pp. 49-70, eqs. (3)-(28):

   - Far downstream the wake of a lifting system is a sheet of trailing vorticity whose cross-section is the
     system's own outline seen from behind (its "load perimeter"). The induced drag is found there, where the
     bound vortices contribute nothing and the flow is two-dimensional.
   - The perimeter is cut into straight lifting elements. Element j has its centre (y_j, z_j), its half-width s_j and
     its slope theta_j from the y axis, and carries the load (c_n c)_j along its normal (-sin theta, cos theta).
     It is a pair of trailing vortices of circulation Gamma_j = V (c_n c)_j / 2 (eq. 10) at its two ends; the control
     point is midway between them.
   - Eqs. (4)-(9): the velocities the pair induces at a point, in the element's own axes (y' along it, z' normal).
     Eq. (15): their component along another element's normal. Eqs. (16)-(17): the normal velocity at control point
     i is sum_j ((c_n c)_j / c_AV) A_ij with the geometric influence function
         A_ij = (c_AV / 4 pi) [ ((y'-s')/R1 - (y'+s')/R2) cos(theta_i - theta_j) + (z'/R1 - z'/R2) sin(theta_i - theta_j) ].
   - Eq. (14)/(18): C_Di from the loads and those normal velocities; eq. (22): C_L = 2 sum_j (c_n c / c_AV)_j s_j cos theta_j;
     eq. (23)-(24): the root bending moment and the spanwise centre of pressure; eq. (25): e = C_L^2 / (pi AR C_Di).
   - Eq. (26)-(28), Munk's theorem III: the loading of least induced drag makes the normal velocity w0 cos theta_i at
     every element; it is [A]^-1 [cos theta] scaled to the lift.

   As Blackwell does, the system is symmetric about the x-z plane: only the right half is described, each element
   taken together with its mirror image (centre (-y, z), slope -theta, the same load).

   THE SIGN OF THE DRAG. Eq. (14) is printed C_Di = sum_i (V_ni / V)((c_n c)_i / c_AV) s_i. With eqs. (4)-(5) as
   printed, an element's own pair induces along its normal a velocity opposite to its load (at its centre
   w/V = -(Gamma/V)/(pi s)): the downwash. The drag is the work of the load against that velocity, so it is written
   here as minus the sum, which is positive for every lifting system.

   UNITS. Lengths are in units of the reference semispan b/2 (b the projected span of the flat wing the coefficients
   are referred to); s_j is the half-width of element j in those units. The aspect ratio AR = b^2/S fixes
   c_AV = S/b = 2/AR in the same units; e does not depend on it.

   WHAT THIS IS NOT. The loading is an input (from a lattice or any other method) or the optimum. Nothing here knows
   about chords, sweep, camber or the wing's real lift distribution: an optimum loading is the most a system of that
   outline can give, which a real wing reaches only if it is twisted and cambered for it (Cone, NASA TR R-139, p. 24;
   Lundry, NASA CR-1218, p. 17). */

import { solveLinear } from "./lattice.js";

/* Lifting elements along a polyline on the right half, from its first point to its last: one element per segment.
   points = [[y, z], ...] in units of b/2. */
export function elementsAlong(points) {
  const els = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const [ya, za] = points[k], [yb, zb] = points[k + 1], dy = yb - ya, dz = zb - za, s = Math.hypot(dy, dz) / 2;
    if (!(s > 0)) throw new Error("a lifting element has no width");
    els.push({ y: (ya + yb) / 2, z: (za + zb) / 2, s, th: Math.atan2(dz, dy) });
  }
  return els;
}

/* Eq. (16)'s bracket for the pair of element e at the point (yi, zi), read along the normal of an element of slope thi. */
function pairNormal(yi, zi, thi, e) {
  const dy = yi - e.y, dz = zi - e.z, c = Math.cos(e.th), s = Math.sin(e.th);
  const yp = dy * c + dz * s, zp = -dy * s + dz * c;                    // eqs. (8), (9)
  const R1 = zp * zp + (yp - e.s) ** 2, R2 = zp * zp + (yp + e.s) ** 2; // eqs. (6), (7)
  const d = thi - e.th;
  return ((yp - e.s) / R1 - (yp + e.s) / R2) * Math.cos(d) + (zp / R1 - zp / R2) * Math.sin(d);
}

/* The geometric influence function A_ij of eq. (16), the mirror image of each element included. */
export function influenceMatrix(els, AR) {
  const k = (2 / AR) / (4 * Math.PI), A = [];
  for (const ei of els) {
    A.push(els.map((ej) => k * (pairNormal(ei.y, ei.z, ei.th, ej) + pairNormal(ei.y, ei.z, ei.th, { y: -ej.y, z: ej.z, s: ej.s, th: -ej.th }))));
  }
  return A;
}

/* Coefficients of a loading: x_j = (c_n c)_j / c_AV on each element. Eqs. (14)/(18), (22)-(25). */
export function trefftzCoefficients(els, x, AR, A = influenceMatrix(els, AR)) {
  if (x.length !== els.length) throw new Error("one load per element");
  let CL = 0, CWB = 0, CDi = 0;
  const vn = els.map((_, i) => A[i].reduce((sum, a, j) => sum + a * x[j], 0));
  els.forEach((e, j) => {
    CL += 2 * x[j] * e.s * Math.cos(e.th);
    CWB += 0.5 * x[j] * e.s * (e.y * Math.cos(e.th) + e.z * Math.sin(e.th));
    CDi -= x[j] * vn[j] * e.s;
  });
  return { CL, CDi, e: CL * CL / (Math.PI * AR * CDi), CWB, ycp: 4 * CWB / CL, vn };
}

/* The loading of least induced drag for the lift CL (eq. 28), with its coefficients. */
export function optimumLoading(els, AR, CL = 1) {
  const A = influenceMatrix(els, AR);
  const raw = solveLinear(A.map((r) => r.slice()), els.map((e) => -Math.cos(e.th))); // w0/V = -1: a downwash
  if (!raw) throw new Error("the elements give a singular system");
  const lift = raw.reduce((sum, xj, j) => sum + 2 * xj * els[j].s * Math.cos(els[j].th), 0);
  const x = raw.map((xj) => xj * CL / lift);
  return { x, ...trefftzCoefficients(els, x, AR, A) };
}
