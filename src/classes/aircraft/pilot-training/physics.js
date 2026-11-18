/* =====================================================================
   PILOT TRAINING PHYSICS — the arithmetic the lessons teach
   =====================================================================
   Pure functions, written out here from the relations the FAA handbooks
   state, not imported from the sizing engine: a lesson must keep teaching
   the same physics when an engineering model changes.

     L = ½ ρ V² S CL                  PHAK 5-3 to 5-5 (FAA-H-8083-25C)
     n = L / W = 1 / cos φ            PHAK 5-33 to 5-34, AFH 10-2
     Vs(n) = Vs(1 g) √n               PHAK 5-35, AFH 5-9
     n_max(V) = (V / Vs)²             PHAK 5-35, 5-37 (the Vg diagram)
     Vs = √(2W / (ρ S CLmax))         PHAK 5-4 (L = W at the critical AOA)
     Vs2 = Vs1 √(W2 / W1)             the same relation at two weights
     R = V² / (g tan φ), ω = g tan φ / V   PHAK 5-38 to 5-39 (turns)

   EVERY FUNCTION REFUSES RATHER THAN GUESSES. An input that is not a
   finite number inside the stated domain returns null, and the interface
   shows a dash and the reason. A bank angle of 89.99° has a load factor
   (5,730 g) but it is not a number a trainer lesson can show, so the bank
   domain stops at MAX_BANK_DEG, the steepest bank the PHAK tabulates.
   ===================================================================== */

import { G0 } from "../../../engine/constants.js";

export const KT_TO_FPS = 1852 / 0.3048 / 3600;   // 1.6878099 ft/s per knot (exact definitions)
export const KT_TO_MS = 1852 / 3600;
export const LB_TO_KG = 0.45359237;
export const FT2_TO_M2 = 0.3048 ** 2;
export const LBF_TO_N = 4.4482216152605;
/* ISA sea-level density: 1.225 kg/m³ = 0.0023769 slug/ft³. */
export const RHO_SL_KGM3 = 1.225;
export const RHO_SL_SLUG = 1.225 / (14.59390294 / 0.3048 ** 3);

/* PHAK 5-34 tabulates load factor up to an 80° bank (5.76 g). */
export const MAX_BANK_DEG = 80;
/* Upper bound on any load factor a lesson evaluates; above the acrobatic
   limit of 6 g with margin, far beyond any trainer. */
export const MAX_LOAD_FACTOR = 10;
export const MAX_SPEED_KT = 400;

const num = (x) => typeof x === "number" && Number.isFinite(x);
const deg = (r) => r * 180 / Math.PI;
const rad = (d) => d * Math.PI / 180;

/* n = 1 / cos φ for a coordinated level turn. */
export function loadFactorFromBank(bankDeg) {
  if (!num(bankDeg) || bankDeg < 0 || bankDeg > MAX_BANK_DEG) return null;
  return 1 / Math.cos(rad(bankDeg));
}

/* The bank that gives load factor n in a level turn: φ = acos(1/n). */
export function bankForLoadFactor(n) {
  if (!num(n) || n < 1 || n > MAX_LOAD_FACTOR) return null;
  return deg(Math.acos(1 / n));
}

/* Vs(n) / Vs(1 g) = √n. Defined for any positive load factor: below 1 g
   the wing is unloaded and stalls at a lower speed. */
export function stallSpeedRatio(n) {
  if (!num(n) || n <= 0 || n > MAX_LOAD_FACTOR) return null;
  return Math.sqrt(n);
}

export function acceleratedStallSpeed(vs1gKt, n) {
  const r = stallSpeedRatio(n);
  if (r === null || !num(vs1gKt) || vs1gKt <= 0 || vs1gKt > MAX_SPEED_KT) return null;
  return vs1gKt * r;
}

/* The most load factor the wing can produce at V, flying at its critical
   AOA: n = (V / Vs)². The stall boundary of the V-n diagram. */
export function stallBoundaryLoadFactor(speedRatio) {
  if (!num(speedRatio) || speedRatio < 0 || speedRatio > 10) return null;
  return speedRatio * speedRatio;
}

/* Where the stall boundary meets the limit load: VA / Vs = √n_limit. */
export function manoeuvringSpeedRatio(nLimit) {
  if (!num(nLimit) || nLimit < 1 || nLimit > MAX_LOAD_FACTOR) return null;
  return Math.sqrt(nLimit);
}

/* Which region of the positive V-n diagram a point lies in.
     "stall"       above the stall boundary: the wing cannot produce it
     "structural"  reachable aerodynamically but above the limit load
     "normal"      inside the envelope */
export function vnRegion(speedRatio, n, nLimit) {
  const nStall = stallBoundaryLoadFactor(speedRatio);
  if (nStall === null || !num(n) || n < 0 || manoeuvringSpeedRatio(nLimit) === null) return null;
  if (n > nStall) return "stall";
  if (n > nLimit) return "structural";
  return "normal";
}

/* Lift, imperial: ρ slug/ft³, V kt, S ft², result lbf. */
export function liftLbf({ rhoSlug, speedKt, areaFt2, cl }) {
  if (![rhoSlug, speedKt, areaFt2, cl].every(num) || rhoSlug <= 0 || speedKt < 0 || areaFt2 <= 0 || cl < 0) return null;
  return 0.5 * rhoSlug * (speedKt * KT_TO_FPS) ** 2 * areaFt2 * cl;
}

/* The lift coefficient level flight needs at V: CL = 2W / (ρ V² S). */
export function requiredCl({ weightLb, rhoSlug, speedKt, areaFt2 }) {
  if (![weightLb, rhoSlug, speedKt, areaFt2].every(num) || weightLb <= 0 || rhoSlug <= 0 || speedKt <= 0 || areaFt2 <= 0) return null;
  return 2 * weightLb / (rhoSlug * (speedKt * KT_TO_FPS) ** 2 * areaFt2);
}

/* An ILLUSTRATIVE wing-section lift curve for the angle-of-attack
   figure, shaped after PHAK Figure 5-5 (CL rising roughly linearly to a
   maximum near 1.5 at about 18-20°, then falling). It is a teaching
   shape, not this aircraft's polar, and the lesson says so. */
export const ILLUSTRATIVE_CRITICAL_AOA_DEG = 18;
export function illustrativeCl(aoaDeg) {
  if (!num(aoaDeg) || aoaDeg < -5 || aoaDeg > 25) return null;
  const a0 = -2, slope = 1.5 / (ILLUSTRATIVE_CRITICAL_AOA_DEG - a0);   // CL 1.5 at the critical angle
  if (aoaDeg <= ILLUSTRATIVE_CRITICAL_AOA_DEG) return slope * (aoaDeg - a0);
  return Math.max(0.9, 1.5 - 0.09 * (aoaDeg - ILLUSTRATIVE_CRITICAL_AOA_DEG));
}

/* Avgas weighs 6 lb per US gallon (PHAK 10-2). */
export const AVGAS_LB_PER_GAL = 6;

/* The 1-g stall speed from the lift equation with L = W at CLmax:
   Vs = √(2W / (ρ S CLmax)). Imperial in, knots out. */
export function stallSpeedFromWing({ weightLb, rhoSlug, areaFt2, clMax }) {
  if (![weightLb, rhoSlug, areaFt2, clMax].every(num) || weightLb <= 0 || rhoSlug <= 0 || areaFt2 <= 0 || clMax <= 0) return null;
  return Math.sqrt(2 * weightLb / (rhoSlug * areaFt2 * clMax)) / KT_TO_FPS;
}

/* The same wing, flaps and CG at another weight: Vs2 = Vs1 √(W2 / W1).
   A weight ratio outside (0, 4] is not a trainer loading and is refused. */
export const MAX_WEIGHT_RATIO = 4;
export function stallSpeedAtWeight(vsRefKt, weightRefLb, weightLb) {
  if (![vsRefKt, weightRefLb, weightLb].every(num) || vsRefKt <= 0 || vsRefKt > MAX_SPEED_KT || weightRefLb <= 0 || weightLb <= 0) return null;
  const k = weightLb / weightRefLb;
  return k > MAX_WEIGHT_RATIO ? null : vsRefKt * Math.sqrt(k);
}

/* ── RATE AND RADIUS OF A LEVEL, COORDINATED TURN ────────────────────
   PHAK 5-38 to 5-39 (FAA-H-8083-25C, PDF pp. 135-136), all speeds TRUE:
       ROT = 1,091 × tan φ / V(kt)    [°/s]
       R   = V(kt)² / (11.26 × tan φ) [ft]
   Both come from the horizontal lift component, L sin φ = W tan φ,
   supplying the centripetal force: R = V² / (g tan φ), ω = g tan φ / V.
   They are computed here from standard gravity and the knot definition,
   which gives 1,092.2 and 11.294; the handbook's two constants are
   rounded (its 120 kt, 30° example prints 2,215 ft against 2,208 ft
   exact) — see errata PHAK-5-39-a.
   G0 is the SI DEFINITION of standard gravity, imported rather than
   written out because validation/constants.mjs allows one copy of it in
   the tree; it is a defined constant, not an engineering model.
   At sea level on a standard day TAS equals CAS, the only condition the
   flight sheet flies. Wings level (φ = 0) is not a turn: radius null,
   rate 0. */
export const G_FPS2 = G0 / 0.3048;
export function turnRadiusFt(speedKtTas, bankDeg) {
  if (!num(speedKtTas) || speedKtTas <= 0 || speedKtTas > MAX_SPEED_KT || loadFactorFromBank(bankDeg) === null || bankDeg <= 0) return null;
  return (speedKtTas * KT_TO_FPS) ** 2 / (G_FPS2 * Math.tan(rad(bankDeg)));
}
export function turnRateDegPerSec(speedKtTas, bankDeg) {
  if (!num(speedKtTas) || speedKtTas <= 0 || speedKtTas > MAX_SPEED_KT || loadFactorFromBank(bankDeg) === null) return null;
  return deg(G_FPS2 * Math.tan(rad(bankDeg)) / (speedKtTas * KT_TO_FPS));
}
