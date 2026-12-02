/* =====================================================================
   AIRCRAFT POLAR FOR THE WING & AERO CHARTS (audit F-G06, CHG-017)
   =====================================================================
   The charts drew a 2-D SECTION polar, CL = 0.40 + 2 pi (1 + 0.77 t/c) a
   and CD = CDmin + k (CL - CLcruise)^2, on the axes of an aircraft: its
   L/D peaked at 158 beside the aircraft's 9.77, it did not move when the
   design did (CD0 changed 5.9 % and the curve stayed byte-identical), its
   lift slope was the section's, 1.31 times the wing's, and its CL at zero
   incidence was the literal 0.40 for every section.

   This is the polar the sizing flies:
     CD = CD0 + k CL^2,   k = 1 / (pi AR e)
   with CD0 the engine's component build-up and k the factor its induced
   drag uses, so L/D at the cruise CL IS the engine's L/D.

   Incidence comes from the WING's lift curve, not the section's:
     CL = CL_alpha (alpha - alpha_L0)
   CL_alpha is the engine's own wing slope, CLaW (engine.js, Raymer,
   Aircraft Design: A Conceptual Approach, eq. 12.6), the one its
   downwash and stability use, so the chart and the stability model read one
   number. alpha_L0 is the section's thin-aerofoil zero-lift angle
   (engine/naca.js); where the section's mean line is not known, alpha is
   null and only the drag polar is drawn.

   The parabolic polar does not model stall. The curve stops at the CLmax
   the engine's stall speed uses, so nothing beyond it is drawn.
   ===================================================================== */
import { zeroLiftAngleRad } from "./naca.js";

export const POLAR_POINTS = 81;

/** POLAR_POINTS points of the aircraft polar, CL from -0.2 to CLmax, plus
    the cruise point itself (flagged `cruise`) so the chart carries the
    engine's L/D exactly. Same fields as before: alpha (deg, or null), CL,
    CD, LD. Empty when there is no wing. */
export function aircraftPolar({ CD0, k, CLcruise, CLalpha, CLmax, section }) {
  if (![CD0, k, CLalpha, CLmax].every((v) => Number.isFinite(v) && v > 0)) return [];
  const a = CLalpha, CL0 = -0.2, dCL = (CLmax - CL0) / (POLAR_POINTS - 1);
  const aL0 = zeroLiftAngleRad(section?.name);
  const point = (CL, cruise) => {
    const CD = CD0 + k * CL * CL;
    const alpha = aL0 == null ? null : ((aL0 + CL / a) * 180) / Math.PI;
    return { alpha: alpha == null ? null : +alpha.toFixed(3), CL: +CL.toFixed(4), CD: +CD.toFixed(5), LD: +(CL / CD).toFixed(3), ...(cruise ? { cruise: true } : {}) };
  };
  const out = Array.from({ length: POLAR_POINTS }, (_, i) => point(CL0 + i * dCL, false));
  if (Number.isFinite(CLcruise)) {
    out.push(point(CLcruise, true));
    out.sort((p, q) => p.CL - q.CL);
  }
  return out;
}
