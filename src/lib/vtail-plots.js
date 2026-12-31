/* =====================================================================
   V-TAIL PLOTS: the engine's own relations, from the sized result
   =====================================================================
   The V-tail tab used to recompute the tail with its own formulas. They
   were not the engine's: its pitch trim plot read 27.3 deg for a design
   whose trim deflection is 5.51 deg, its yaw plot used the dimensionally
   wrong form engine.js has since replaced, and its total area was twice
   the area built (N-61, CHG-025).

   Everything here is engine.js, line for line, on the result's own
   numbers, and validation/chart-markers.mjs compares each curve with the
   engine run at that input. Nothing feeds back into sizing.

   ONE ANGLE (CHG-135). The engine sizes, costs, draws and trims the tail
   at one dihedral: the least-area one, or the input when autoVtGamma is
   false (F-135 closed). So the trim curve is now "a tail BUILT at G",
   the design trade, and the design is the point on it at the angle
   built. The control factors are NACA TR-823's: cos G in pitch, sin G in
   yaw, multiplying, not dividing (N-226).
   ===================================================================== */
import {
  tauEffectiveness, ELEVATOR_DEFLECTION_MAX_DEG,
  RUDDERVATOR_CHORD_FRAC_MIN, RUDDERVATOR_CHORD_FRAC_MAX,
} from "../engine/control-surfaces.js";

const RAD = Math.PI / 180;
const ETA_TAIL = 0.90;        // engine.js eta_vt
export const CY_BETA = 0.30;         // engine.js |CY_beta|, an assumption there
export const BETA_TRIM_DEG = 2; // engine.js beta_trim, an assumption there

export const DEFLECTION_LIMIT_DEG = ELEVATOR_DEFLECTION_MAX_DEG;
export const CHORD_BAND = [RUDDERVATOR_CHORD_FRAC_MIN, RUDDERVATOR_CHORD_FRAC_MAX];
/* the range of the dihedral input (App.jsx, V-Tail Design) */
export const GAMMA_INPUT = [20, 70];

export function vtailModel(SR, params) {
  const gammaIn = params.vtGamma;
  const opt = Math.atan(Math.sqrt(SR.Sv_req / SR.Sh_req)) / RAD;
  const atOptimum = params.autoVtGamma !== false && Number.isFinite(opt);
  const builtFor = (input) => (atOptimum ? opt : input);
  const built = builtFor(gammaIn);
  const c2 = (g) => Math.cos(g * RAD) ** 2, s2 = (g) => Math.sin(g * RAD) ** 2;

  /* both panels, m^2: what either axis needs, whichever is more */
  const areaAt = (g) => Math.max(SR.Sh_req / c2(g), SR.Sv_req / s2(g));
  /* a tail built at g: its pitch- and yaw-effective areas */
  const shEff = (g) => areaAt(g) * c2(g);
  const svEff = (g) => areaAt(g) * s2(g);

  /* degrees of ruddervator, both together, that trim the section's Cm_ac
     on a tail built at g: the equivalent elevator's times cos g */
  const pitchDeg = (g = built, cf = SR.rvChordFrac) =>
    -(SR.selAF.CM * SR.Swing * SR.MAC) / (ETA_TAIL * shEff(g) * SR.lv)
    / (SR.CLaH * tauEffectiveness(cf)) * Math.cos(g * RAD) / RAD;
  /* degrees of ruddervator, opposed, that hold a sideslip of beta degrees:
     the equivalent rudder's times sin g */
  const yawDeg = (beta, g = built) =>
    (CY_BETA * beta * SR.Swing) / svEff(g)
    / (SR.CLaH * tauEffectiveness(SR.rvChordFrac)) * Math.sin(g * RAD);

  return { gammaIn, built, atOptimum, areaAt, pitchDeg, yawDeg };
}

/* n + 1 evenly spaced values from lo to hi, and every extra value in range */
export const spaced = (lo, hi, n, ...extra) =>
  [...new Set([...Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n),
    ...extra.filter((v) => v > lo && v < hi)])].sort((a, b) => a - b);
