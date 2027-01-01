/* =====================================================================
   ENGINE SECTION / NACELLE GROUP
   =====================================================================
   NDARC's weight statement (TP-20250010468 fig. 8-3a) puts an "engine section
   or nacelle group" inside STRUCTURE, and this engine did not model it at all.
   Every benchmark comparison against a NASA structures figure was therefore
   comparing our structure against one that contains a group we omit.

   ── THE EQUATIONS ARE NDARC'S, QUOTED ────────────────────────────────
   TP-20250010468 section 29-6, "Engine Section or Nacelle Group and Air
   Induction Group". AFDD82 model:

     "The engine section or nacelle group consists of: engine support
      structure, engine cowling, and pylon support structure."

        W_supt   = X_supt  0.0412 (1 - f_airind)(W_eng/N_eng)^1.1433 N_eng^1.3762
        W_cowl   = X_cowl  0.2315 S_nac^1.3476
        W_pylon  = X_pylon f_pylon W_MTO
        W_airind = X_airind 0.0412 f_airind (W_eng/N_eng)^1.1433 N_eng^1.3762

     "Based on 12 aircraft, the average error of the engine support equation is
      11.0% ... the engine cowling equation is 17.9% ... the air induction
      equation is 11.0%.  Typically f_airind = 0.3 (range 0.1 to 0.6)."

   Units (table 29-9): W_MTO and W_eng in lb, S_nac in ft^2 (wetted area of
   nacelles and pylon, less spinner), f_airind and f_pylon are fractions.

   ── REFERENCE CLASS: THREE SEPARATE JUDGEMENTS, NOT ONE ──────────────
   Rule 2 of this project. AFDD82 is fitted to 12 aircraft with TURBOSHAFT
   ENGINES, and the four terms above do NOT all survive the move to electric
   propulsion equally. Taking them one at a time rather than importing the set:

   1. AIR INDUCTION IS ZERO, and that is physics, not a guess. The group is
      the intake ducting that feeds combustion air to a gas turbine. An
      all-electric aircraft has no combustion and no intake. `f_airind`
      therefore defaults to 0 here, against NDARC's turboshaft-typical 0.3 —
      which also removes the (1 - f_airind) discount from the support term.

   2. ENGINE SUPPORT MAPS TO MOTOR SUPPORT. `W_eng` is "weight all main
      engines": the mass the support structure has to carry and react loads
      from. For an electric aircraft that is the MOTOR group. The substitution
      is a reference-class stretch and it is stated as one — a turboshaft mount
      also reacts hot-section thermal growth and a different vibration
      spectrum. The exponent is superlinear (1.1433), so it is not a scaling
      this model should be trusted far outside the fitted mass range.

   3. PYLON SUPPORT IS ALREADY MODELLED HERE, UNDER ANOTHER NAME. NDARC's
      pylon support is the structure carrying the propulsor away from the
      airframe. On this engine that is engine/booms.js, which sizes booms from
      the rotor thrust they carry and the arm they carry it over. Charging
      f_pylon * W_MTO on top would double-count it. `nacellePylonFrac`
      therefore defaults to 0, and is exposed for layouts that carry a genuine
      pylon distinct from a boom (a tilting nacelle, say).

   4. COWLING NEEDS A WETTED AREA THAT IS NOT AVAILABLE, so it is NOT guessed.
      S_nac is a geometric input. NASA/TM-20210017971 6.1.2.2 publishes motor
      diameter and length regressions that would give it, but their
      coefficients do not survive extraction: both `-layout` and raw reading
      order render them as run-together digits ("= 0.81810.3094"), and the two
      readings disagree. Taken as INCHES the diameter and length equations
      agree on the same motor torque to 4% (459 vs 478 ft-lb); taken as the
      FEET the surrounding text states, they disagree by a factor of 14. A
      recovered unit is not a source, so cowling is returned only when the
      caller supplies `nacelleWettedAreaM2`, and is otherwise ZERO and
      reported as a stated omission. This is the same discipline that kept
      NDARC's F_P out of the rotorborne L/D model.

   ── SO WHAT THIS ACTUALLY ADDS ───────────────────────────────────────
   With air induction zero, pylon zero and cowling unavailable, what is left is
   the engine-support term alone. That is deliberately a SMALL number — for
   NASA's lift+cruise, 9 motors totalling 632 lb give about 110 lb (50 kg), not
   the ~290 kg that a cursory reading of the structures gap suggested. Measuring
   that, rather than assuming the group was large enough to explain the gap, is
   the point of implementing it.
   ===================================================================== */

const LB = 2.20462;
const FT2_PER_M2 = 10.7639;

/**
 * Engine section / nacelle group mass.
 *
 * @param {object} p parameters. Reads `nacelleAirInductionFrac` (default 0 —
 *   electric), `nacellePylonFrac` (default 0 — booms already carry it),
 *   `nacelleWettedAreaM2` (no default; cowling omitted when absent),
 *   `nacelleTechFactor` (default 1.0).
 * @param {object} g { motorMassKg, nMotors, MTOW }
 */
/* ── THE MOTOR POD'S FAIRING (CHG-139) ────────────────────────────────
   The user's multicopter picture (MC-VTOL-3V-05) hangs every lift motor in a
   pod under its arm: a can, then a cone about as long as the can is wide. The
   can is the motor itself, drawn at RAVEN's measured diameter (geometry.js
   RAVEN_ROTOR_STACK.motorDiaOverD, 0.121 D; a gate holds the two equal); it is
   the motor's own case and already in the motor mass. The CONE is a fairing
   over the motor's end, which is what NDARC calls cowling, so its wetted area
   is the S_nac the cowling equation above has been waiting for, and it is
   weighed rather than drawn for free.
   THE CAN IS A REAL MOTOR OF THE SIZED MASS, in diameter and in length. The
   motor mass comes from the EMRAX family (engine/motormass.js), so the can's
   size does too, read from the manufacturer's own pages (emrax.com/e-motors,
   EMRAX 188, 228, 268 and 348, read 2026-12-31; "Casing diameter", "Axial
   length", "Dry mass", the combined-cooled figure): 188, 228, 268, 348 mm
   across, 77, 86, 94, 112 mm long, 7.6, 13.2, 21.9, 43.5 kg. Least-squares
   power laws over the four: diameter 0.09199 m^0.3508 (worst residual 1.3 %),
   length 0.04969 m^0.2125 (1.9 %), m in kg, lengths in m; the diameter's
   exponent near 1/3 is a motor of constant proportions. Past the largest,
   43.5 kg, EMRAX stacks two equal motors on one shaft ("Two motors can be
   stacked together to achieve doubled power / torque"; the EMRAX Twin), so the
   can is two motors of half the mass, end to end; the brackets and rods of
   the twin are not dimensioned there and are left out. More than two is past
   anything EMRAX publishes, and the pod says so (beyondPublished).
   src/Components.jsx holds older EMRAX figures (the 348 at 29.0 kg against
   43.5 kg on the page) that the motor-mass fit was made from: N-234, its own
   change. RAVEN's 0.121 D and 0.145 D stay only as the fallback when no motor
   mass is known (the ewf weight model). They used to be the rule, and at the
   default's 6.45 m rotor drew a 0.78 m can for a 36 kg motor and weighed
   9.9 m^2 of cone, and a can 0.9 m long that put the cone's tip
   below the skids' ground; the EMRAX rule gives about 0.32 by 0.11 m.
   The cone length (one motor diameter) and its tip (a fifth of the can's
   radius, so the point is rounded off rather than a needle) are read off the
   user's picture; no source gives a fairing shape for an electric lift motor.
   AFDD82's cowling fit is to turboshaft cowls, which carry fire walls and
   hinged doors a motor fairing does not, so the weight is high rather than
   low; that is the side to err on, and it is stated here. */
export const MOTOR_POD = {
  motorDiaOverD: 0.121,          // RAVEN, = geometry.js RAVEN_ROTOR_STACK.motorDiaOverD (fallback only)
  motorLenOverD: 0.145,          // RAVEN, = geometry.js's stack offset (fallback only)
  /* [kg combined cooled, casing diameter m, axial length m], emrax.com, read 2026-12-31 */
  emrax: [[7.6, 0.188, 0.077], [13.2, 0.228, 0.086], [21.9, 0.268, 0.094], [43.5, 0.348, 0.112]],
  emraxDiaFit: { a: 0.09199, b: 0.3508 },   // D_m = a m_kg^b over the four (above)
  emraxLenFit: { a: 0.04969, b: 0.2125 },   // L_m = a m_kg^b over the four (above)
  emraxMaxKg: 43.5,              // the largest; beyond it the motors stack
  emraxStackMax: 2,              // the EMRAX Twin; more is past the published range
  coneLenOverMotorDia: 1.0,      // the user's picture
  tipRadiusFrac: 0.2,            // the user's picture
};
/** How many equal EMRAX motors make one of this mass (kg): one up to the
    largest, then as many as it takes (two is the EMRAX Twin). */
export function motorPodStack(motorKgEach) {
  return motorKgEach > 0 ? Math.max(1, Math.ceil(motorKgEach / MOTOR_POD.emraxMaxKg)) : 1;
}
/** The can's diameter, m: an EMRAX motor of this mass (kg each), stacked past
    the largest, or RAVEN's 0.121 of the rotor diameter D when no motor mass
    is known. */
export function motorPodDiaM(motorKgEach, D) {
  const f = MOTOR_POD.emraxDiaFit;
  if (motorKgEach > 0) return f.a * Math.pow(motorKgEach / motorPodStack(motorKgEach), f.b);
  return D > 0 ? MOTOR_POD.motorDiaOverD * D : 0;
}
/** The can's length, m: the stacked motors end to end, or RAVEN's 0.145 D
    when no motor mass is known. */
export function motorPodLenM(motorKgEach, D) {
  const f = MOTOR_POD.emraxLenFit, n = motorPodStack(motorKgEach);
  if (motorKgEach > 0) return n * f.a * Math.pow(motorKgEach / n, f.b);
  return D > 0 ? MOTOR_POD.motorLenOverD * D : 0;
}
/** Wetted area of the n cone fairings, m^2: the lateral area of a frustum
    from the can's radius down to the tip radius, exactly what mesh.js draws.
    diaM is the can's diameter (motorPodDiaM). */
export function motorPodCowlAreaM2(diaM, n) {
  const r1 = Math.max(0, diaM) / 2, r0 = MOTOR_POD.tipRadiusFrac * r1;
  const len = MOTOR_POD.coneLenOverMotorDia * 2 * r1;
  const slant = Math.sqrt((r1 - r0) * (r1 - r0) + len * len);
  return Math.max(0, n) * Math.PI * (r1 + r0) * slant;
}

export function nacelleGroup(p = {}, g = {}) {
  const nEng = Math.max(1, Math.round(g.nMotors ?? 0));
  const wEngLb = Math.max(0, (g.motorMassKg ?? 0) * LB);  // @formula FORMULA-PROP-148
  const fAir = Math.min(0.6, Math.max(0, p.nacelleAirInductionFrac ?? 0));
  const fPyl = Math.max(0, p.nacellePylonFrac ?? 0);
  const tf = Math.max(0, p.nacelleTechFactor ?? 1.0);

  /* AFDD82 engine support. Zero if there is no motor mass to support. */
  const perEng = wEngLb / nEng;  // @formula FORMULA-PROP-149
  const supportLb = wEngLb > 0
    ? 0.0412 * (1 - fAir) * Math.pow(perEng, 1.1433) * Math.pow(nEng, 1.3762)  // @formula FORMULA-PROP-150
    : 0;

  /* Air induction — zero for an all-electric aircraft, see header note 1. */
  const airIndLb = wEngLb > 0 && fAir > 0
    ? 0.0412 * fAir * Math.pow(perEng, 1.1433) * Math.pow(nEng, 1.3762)  // @formula FORMULA-PROP-151
    : 0;

  /* Cowling — only when a wetted area is supplied. Never guessed. */
  const sNacFt2 = p.nacelleWettedAreaM2 != null
    ? Math.max(0, p.nacelleWettedAreaM2) * FT2_PER_M2 : null;
  const cowlLb = sNacFt2 != null ? 0.2315 * Math.pow(sNacFt2, 1.3476) : 0;  // @formula FORMULA-PROP-152

  /* Pylon — zero unless the layout has one distinct from its booms. */
  const pylonLb = fPyl > 0 ? fPyl * Math.max(0, (g.MTOW ?? 0) * LB) : 0;  // @formula FORMULA-PROP-153

  const massKg = tf * (supportLb + airIndLb + cowlLb + pylonLb) / LB;  // @formula FORMULA-PROP-154
  return {
    mass: massKg,
    supportKg: tf * supportLb / LB,
    airInductionKg: tf * airIndLb / LB,
    cowlingKg: tf * cowlLb / LB,
    pylonKg: tf * pylonLb / LB,
    cowlingModelled: sNacFt2 != null,
    note: sNacFt2 != null
      ? `AFDD82 support + cowling over ${nEng} motor(s)`
      : `AFDD82 engine support over ${nEng} motor(s); cowling OMITTED `
        + `(no nacelle wetted area supplied — see engine/nacelle.js)`,
  };
}
