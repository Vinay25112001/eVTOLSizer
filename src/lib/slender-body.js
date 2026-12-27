/* =====================================================================
   THE FUSELAGE ON SLENDER-BODY THEORY (CHG-106, WT-4 part 2)
   =====================================================================
   The sizer's fuselage pitching moment (engine.js: Cm_alpha,fus = 2 V / (S c),
   Caughey M&AE 5070 Eq. 2.33) is Munk's moment for a very long body. NACA
   Report 184 (M. M. Munk, "The Aerodynamic Forces on Airship Hulls", 1924)
   derives it in eq. 23: each slice of a slender body pitched at phi carries a
   transverse force q sin 2phi dS/dx per unit length, up on the forebody and
   down on the afterbody, which is no lift and a couple of q Vol sin 2phi.

   For a body of finite length Munk multiplies that by (k2 - k1), the body's
   transverse less its longitudinal apparent-mass coefficient (R-184 Fig. 1),
   and for a body "reasonably similar to ellipsoids" takes the value of the
   ellipsoid of revolution with the same length and volume (R-184 p. 12). The
   values are his Table I (p. 20), from H. Lamb's exact solution for the
   ellipsoid. The sizer uses the long-body limit, k2 - k1 = 1.

   This module takes the sizer's own equivalent fuselage (length, diameter and
   prismatic coefficient, or the volume typed in), finds that ellipsoid, reads
   k2 - k1 from Table I and sets the corrected moment, neutral-point shift and
   static margin beside the sizer's. It is a check: it changes nothing in the
   design. R-184 p. 16 adds that a bare hull measured about 70 % of the moment
   a perfect fluid gives, and a hull with fins came nearer the perfect fluid.
   ===================================================================== */
import { equivalentDiameter } from "../engine/cabin.js";

/** NACA R-184, Table I, as printed: [length in diameters, k1, k2, k2 - k1, k']. The infinite row (0, 1, 1, 1) is
 *  the long-body limit the sizer uses. */
export const MUNK_TABLE_I = Object.freeze([
  [1, 0.500, 0.500, 0, 0],
  [1.50, 0.305, 0.621, 0.316, 0.094],
  [2.00, 0.209, 0.702, 0.493, 0.240],
  [2.51, 0.156, 0.763, 0.607, 0.367],
  [2.99, 0.122, 0.803, 0.681, 0.465],
  [3.99, 0.082, 0.860, 0.778, 0.608],
  [4.99, 0.059, 0.895, 0.836, 0.701],
  [6.01, 0.045, 0.918, 0.873, 0.764],
  [6.97, 0.036, 0.933, 0.897, 0.805],
  [8.01, 0.029, 0.945, 0.916, 0.840],
  [9.02, 0.024, 0.954, 0.930, 0.865],
  [9.97, 0.021, 0.960, 0.939, 0.883],
].map(Object.freeze));

/** The longest body in the table, in diameters. */
export const MUNK_TABLE_TOP = MUNK_TABLE_I.at(-1)[0];

/** k2 - k1 at fineness ratio f (length / diameter), linear between the printed rows; null outside the table. */
export function munkK21(f) {
  if (!(f >= MUNK_TABLE_I[0][0] && f <= MUNK_TABLE_TOP)) return null;
  for (let i = 1; i < MUNK_TABLE_I.length; i++) {
    const a = MUNK_TABLE_I[i - 1], b = MUNK_TABLE_I[i];
    if (f <= b[0]) return a[3] + ((f - a[0]) / (b[0] - a[0])) * (b[3] - a[3]);
  }
  return null;
}

/**
 * The sizer's fuselage moment beside Munk's for the same body.
 * @param SR the sizing result (fusLen, Swing, MAC, CLaW, SM)
 * @param params the design's inputs (fusDiam, fusHeight, fusPrismatic, fusVolumeM3), as the engine reads them
 * @returns {status: "no-body" | "no-wing" | "outside" | "ok", ...}
 */
export function fuselageMoment(SR, params) {
  const p = params ?? {};
  const L = Number(SR?.fusLen);
  /* the body the engine uses (engine.js): the diameter of equal area, and the volume of the prismatic body or the one
     typed in. A body with no diameter is refused even with a volume typed in: it is outside the inputs' range (0.8 to
     2.5 m) and the sizing's own static margin is not a number there */
  const d = (Number(p.fusHeight) > 0 && Number(p.fusDiam) > 0) ? equivalentDiameter(p.fusDiam, p.fusHeight) : (Number(p.fusDiam) || 0);
  if (!(L > 0) || !(d > 0)) return { status: "no-body" };
  const prism = Math.min(1, Math.max(0.3, p.fusPrismatic ?? 0.60));
  const vol = Math.max(0, p.fusVolumeM3 ?? prism * (Math.PI / 4) * d * d * L);
  if (!(vol > 0)) return { status: "no-body" };
  /* the ellipsoid of revolution with the same length and volume: Vol = (pi / 6) dE^2 L */
  const dE = Math.sqrt((6 * vol) / (Math.PI * L)), f = L / dE, k = munkK21(f);
  const body = { L, d, prism, vol, volTyped: p.fusVolumeM3 != null, dE, f, k };
  const S = Number(SR?.Swing), c = Number(SR?.MAC), CLa = Number(SR?.CLaW), SM = Number(SR?.SM);
  if (!(S > 0 && c > 0 && CLa > 0 && Number.isFinite(SM))) return { status: "no-wing", ...body };
  if (k == null) return { status: "outside", ...body };
  const CmaSizer = (2 * vol) / (S * c), CmaMunk = k * CmaSizer;
  /* a destabilising Cm_alpha moves the neutral point forward by Cm_alpha c / CL_alpha (engine.js) */
  const dxSizer = -(CmaSizer * c) / CLa, dxMunk = -(CmaMunk * c) / CLa;
  return {
    status: "ok", ...body, MAC: c, CmaSizer, CmaMunk, dxSizer, dxMunk, SM, SMmunk: SM + (dxMunk - dxSizer) / c,
    chart: MUNK_TABLE_I.map((r) => ({ f: r[0], k: r[3] })),
  };
}
