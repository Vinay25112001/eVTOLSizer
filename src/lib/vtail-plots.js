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

   TWO ANGLES. The tail is built at the dihedral of least area; the engine
   takes the trim deflections at the dihedral INPUT (F-135, N-62, open).
   The curves follow the engine in both places, so a curve "against the
   dihedral input" moves the deflection and not the tail. When the engine
   has one angle these functions change with it, or the gate fails.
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
  const c2 = (g) => Math.cos(g * RAD) ** 2, s2 = (g) => Math.sin(g * RAD) ** 2;

  /* both panels, m^2: what either axis needs, whichever is more */
  const areaAt = (g) => Math.max(SR.Sh_req / c2(g), SR.Sv_req / s2(g));
  const shEff = (input) => areaAt(builtFor(input)) * c2(builtFor(input));
  const svEff = (input) => areaAt(builtFor(input)) * s2(builtFor(input));

  /* degrees of ruddervator, both together, that trim the section's Cm_ac */
  const pitchDeg = (input, cf = SR.rvChordFrac) =>
    -(SR.selAF.CM * SR.Swing * SR.MAC) / (ETA_TAIL * shEff(input) * SR.lv)
    / (SR.CLaH * tauEffectiveness(cf)) / Math.cos(input * RAD) / RAD;
  /* degrees of ruddervator, opposed, that hold a sideslip of beta degrees */
  const yawDeg = (beta, input = gammaIn) =>
    (CY_BETA * beta * SR.Swing) / svEff(input)
    / (SR.CLaH * tauEffectiveness(SR.rvChordFrac)) / Math.sin(input * RAD);

  return { gammaIn, built: builtFor(gammaIn), atOptimum, areaAt, pitchDeg, yawDeg };
}

/* n + 1 evenly spaced values from lo to hi, and every extra value in range */
export const spaced = (lo, hi, n, ...extra) =>
  [...new Set([...Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n),
    ...extra.filter((v) => v > lo && v < hi)])].sort((a, b) => a - b);
