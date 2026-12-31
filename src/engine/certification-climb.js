/* =====================================================================
   CERTIFICATION CLIMB GRADIENT — THE CATEGORY AS A SIZING CONSTRAINT
   =====================================================================
   WHY THIS EXISTS

   SC-VTOL splits the fleet into Category Basic and Category Enhanced, and the
   tool already knew it: engine/avionics.js sizes the flight-critical chain
   with three redundancy lanes under Enhanced and two under Basic, which is
   worth about 2% of gross weight. But the category was only ever an AVIONICS
   input. The regulation makes it a PERFORMANCE requirement, and that is the
   part nothing here computed.

   MOC-2 SC-VTOL Issue 3 (22 Dec 2022), MOC VTOL.2120 "Climb requirements",
   read from the corpus and quoted exactly:

     "(a) For Category Enhanced, the climb gradient without ground effect, at
      305 m (1 000 ft) above the take-off surface, should be at least 2.5 %,
      for each combination of weight and CG, altitude, and temperature for
      which take-off data are to be determined, and for the duration of the
      flight: following a critical failure for performance (CFP) and with the
      remaining lift/thrust engines at maximum continuous power, if approved,
      or at take-off power for aircraft for which certification for use of
      take-off power is requested; and with the landing gear retracted (if
      applicable) and the aircraft in cruise configuration; and at the speed
      selected by the applicant."

     "(b) For Category Basic, the climb gradient without ground effect, at
      305 m (1 000 ft) above the take-off surface, should be at least 2.5 %,
      for each combination of weight and CG, in nominal conditions (no failure
      conditions), at ISA SL and for the duration of the flight."

   SAME GRADIENT, DIFFERENT AIRCRAFT. Enhanced must make 2.5% one unit down,
   across the whole envelope. Basic must make it with everything running, at
   sea level. That is the sharpest statement in the regulation of what the
   category actually costs, and it is computable from quantities the sizing
   loop already produces: gross weight, cruise speed, the converged lift-to-
   drag ratio, installed power per unit and the unit count.

   ── WHAT THIS IS NOT ─────────────────────────────────────────────────
   It is not a compliance finding. It is one point check of one MOC clause on
   a converged conceptual design, at the applicant-selected speed this tool
   takes to be cruise speed. The regulation asks for the gradient at EVERY
   combination of weight, CG, altitude and temperature; this evaluates the
   design point. A real showing sweeps the envelope with flight-test data.
   The output says so.

   ── WHY THE GRADIENTS LOOK LARGE ─────────────────────────────────────
   A transport aeroplane makes 2-5% after an engine failure because its
   engines are sized by CRUISE. An eVTOL's motors are sized by HOVER, so in
   wing-borne cruise they carry enormous excess: a hover-sized tiltrotor comes
   out above 20% one unit down. That is a real property of the configuration,
   not an error, and it is the reason this clause is easy for tilting layouts
   and unreachable for a single-pusher lift+cruise.

   The caveat: this takes the per-unit CONTINUOUS rating the engine derives
   (cruiseUnitRatingKW) as maximum continuous power. For a separate pusher
   that is its own cruise rating and is right. For tilting rotors it is the
   lift motor rating, which is set by a two-minute hover peak -- a motor may
   not hold that continuously without exceeding thermal limits the tool does
   not model. Where the margin is large the conclusion is insensitive to it;
   where a layout sits near 2.5% it is not, and the number should be read as
   optimistic.

   ── THE CRITICAL FAILURE FOR PERFORMANCE ─────────────────────────────
   "Critical" means the worst single failure, and which failure that is
   depends on the layout — which is the whole reason this belongs in a tool
   that knows the configuration:

     tilting layouts (tiltrotor, hybrid, hybrid pusher): every rotor makes
       cruise thrust, so losing one leaves (N-1)/N of the installed power.
     lift+cruise: the lift rotors are stopped in cruise and a SEPARATE
       propulsor does the work. The critical failure for performance is that
       propulsor, and on a single-pusher aircraft it takes ALL cruise thrust
       with it, so no wing-borne gradient survives it.

       WHAT THAT DOES AND DOES NOT MEAN. engine.js's own cruise-thrust-loss
       check already argues, correctly, that losing a centreline pusher is
       RECOVERABLE on a layout whose lift rotors stop and can restart: the
       aircraft decelerates and reverts to rotor-borne flight, which is the
       mode it takes off and lands in anyway. This output does not contradict
       that and does not call the aircraft unsafe. It says something narrower
       and still worth knowing: the 2.5% gradient of MOC VTOL.2120(a) is
       specified "in cruise configuration", and a machine that has reverted to
       rotor-borne flight is not in cruise configuration, so the clause is not
       satisfied by that recovery. An applicant would have to argue a
       different critical failure, or show the gradient another way. The tool
       reports the arithmetic and names the argument rather than settling it.
     rotor-borne (multicopter, side-by-side): no wing, so there is no
       lift-to-drag climb gradient in the fixed-wing sense. Reported as not
       applicable rather than as a number, in the same spirit as the tail
       outputs being absent rather than zero on a wingless layout.
   ===================================================================== */

/** MOC VTOL.2120 — the gradient both categories must make. */
export const CLIMB_GRADIENT_MIN = 0.025;           // 2.5%
/** "at 305 m (1 000 ft) above the take-off surface" */
export const CLIMB_GRADIENT_ALT_M = 305;

/**
 * Climb gradient at the MOC VTOL.2120 condition.
 *
 * @param p  parameter set — vtolCategory, vCruise, etaSys
 * @param g  converged geometry/state:
 *           { MTOW_kg, LD, nUnits, pMotInstalledKW, hasWing, separateCruiseProp,
 *             nCruiseProps, g0 }
 *
 * `rhoAtCondition` was listed here and is gone: nothing ever read it and
 * engine.js never passed it. A documented input that no line consumes reads
 * as a condition being applied, which is the claim this function stopped
 * making — see the basis string below.
 */
export function certificationClimb(p = {}, g = {}) {
  const enhanced = (p.vtolCategory ?? "enhanced") !== "basic";
  const category = enhanced ? "enhanced" : "basic";

  /* ── A DEGENERATE AIRCRAFT IS REFUSED, NOT CERTIFIED ──────────────────
     W and V were floored here with Math.max(1, …) and Math.max(1e-6, …).
     Those floors did not protect the arithmetic, they FABRICATED an
     aircraft: a missing or zero mass became a 1 N machine and a missing or
     zero cruise speed a 1 micrometre-per-second one, and the clause then
     PASSED it. Measured before this change, with the app's own unit count
     and rating: MTOW_kg = 0 gave a gradient of 968,252% with pass:true;
     vCruise = 0 gave 2,386,407,994% with pass:true; both zero gave 6.5e13%.

     That is the worst place in this engine for a permissive default. This
     is the ONLY safety-performance clause the eVTOL path evaluates, it is
     reported as a certification finding, and — unlike the sizing loop's
     runaway, which App.jsx banners in red — a PASS here is shown with no
     warning at all. Several upstream paths can deliver a zero or absent
     mass, so the case is reachable rather than theoretical.

     NOT EVALUATED IS NOT ZERO, which is the rule this repository already
     states in those words in fuselage-structure/pressure-shell, and which
     the wingless branch below has always followed.

     A VALID DESIGN IS UNAFFECTED. Each floor could only ever bind on an
     input that is already non-finite or non-positive, so every finite,
     positive case returns exactly the number it returned before. */
  const mtowKg = g.MTOW_kg;
  const vCruise = p.vCruise;
  const etaIn = p.etaSys ?? 0.8;
  const missing = !Number.isFinite(mtowKg) || mtowKg <= 0 ? "maximum take-off mass"
                : !Number.isFinite(vCruise) || vCruise <= 0 ? "cruise speed"
                : !Number.isFinite(etaIn) || etaIn <= 0 ? "powertrain efficiency"
                : null;
  if (missing) {
    return {
      category, applicable: false, gradientPct: null,
      requiredPct: CLIMB_GRADIENT_MIN * 100, pass: null,
      basis: `not evaluated — ${missing} is missing or not positive, so there `
           + "is no aircraft to apply MOC VTOL.2120 to. Not evaluated is not "
           + "zero, and it is not a pass.",
      conditionApplied: null,
      unitsTotal: g.nUnits ?? 0, unitsAvailable: null, cfp: null,
    };
  }

  const W = mtowKg * (g.g0 ?? 9.80665);  // @formula FORMULA-MISSION-136
  const V = vCruise;
  const LD = g.LD ?? 0;
  const eta = etaIn;

  /* A wingless aircraft has no L/D climb gradient of this kind. Absent, not
     zero — the same rule the tail outputs follow. */
  if (!g.hasWing || !(LD > 0)) {
    return {
      category, applicable: false, gradientPct: null,
      requiredPct: CLIMB_GRADIENT_MIN * 100, pass: null,
      basis: "not evaluated — this layout is rotor-borne, and the gradient of "
           + "MOC VTOL.2120 is modelled here for a wing-borne cruise only",
      conditionApplied: null,
      unitsTotal: g.nUnits ?? 0, unitsAvailable: null, cfp: null,
    };
  }

  const nUnits = Math.max(1, g.nUnits ?? 1);
  const perUnitKW = Math.max(0, g.pMotInstalledKW ?? 0);

  /* Which unit is the critical failure for performance, and what is left. */
  let unitsAvailable, cfp, note = "";
  if (!enhanced) {
    unitsAvailable = nUnits;
    cfp = "none — Category Basic is evaluated in nominal conditions, ISA SL";
  } else if (g.separateCruiseProp) {
    const nCruise = Math.max(1, g.nCruiseProps ?? 1);
    unitsAvailable = nCruise - 1;  // @formula FORMULA-MISSION-137
    cfp = `cruise propulsor (${nCruise} fitted)`;
    if (unitsAvailable <= 0)
      note = "A SINGLE cruise propulsor is itself the critical failure for "
           + "performance: losing it removes all cruise thrust and no "
           + "wing-borne gradient survives it, however much lift power is "
           + "installed, because those rotors are stopped. This is NOT a "
           + "finding that the aircraft is unsafe — the engine's own "
           + "cruise-thrust-loss check holds that a centreline pusher loss is "
           + "recoverable by restarting the lift rotors and reverting to "
           + "rotor-borne flight. It is a finding that MOC VTOL.2120(a), "
           + "which asks for the gradient IN CRUISE CONFIGURATION, is not met "
           + "by that recovery. A second cruise thrust path, or a different "
           + "critical failure argued to the authority, would be the routes.";
  } else {
    unitsAvailable = nUnits - 1;  // @formula FORMULA-MISSION-138
    cfp = `one lift/thrust unit of ${nUnits}`;
  }

  /* Level-flight shaft power at this speed is W·V/((L/D)·eta); anything above
     it climbs. gamma = P_avail·eta/(W·V) - 1/(L/D). */
  const pAvailKW = Math.max(0, unitsAvailable) * perUnitKW;  // @formula FORMULA-MISSION-139
  const gradient = (pAvailKW * 1000 * eta) / (W * V) - 1 / LD;  // @formula FORMULA-MISSION-140

  return {
    category, applicable: true,
    gradientPct: +(gradient * 100).toFixed(3),
    requiredPct: CLIMB_GRADIENT_MIN * 100,
    pass: gradient >= CLIMB_GRADIENT_MIN,
    unitsTotal: nUnits,
    unitsAvailable: Math.max(0, unitsAvailable),
    cfp,
    /* ── THE BASIS NAMES WHAT WAS COMPUTED, NOT WHAT THE RULE ASKS FOR ────
       This string used to read ", at 305 m above the take-off surface". It
       was not true of any run. CLIMB_GRADIENT_ALT_M appeared in this file
       exactly twice — at its declaration and inside this sentence — and
       never in the arithmetic; rhoAtCondition was documented as an input at
       the top of this function and never read, and engine.js has never
       passed it. The gradient is evaluated at whatever cruise condition the
       design converged to.

       THE GAP IS REAL AND IS NOT CLOSED HERE. Evaluating at 305 m needs the
       lift-to-drag and the speed AT that condition, not the converged cruise
       ones, and MOC VTOL.2120(b) additionally puts Category Basic at ISA SL.
       Re-deriving the polar at a second condition is an engineering change
       with its own validation, not a wording fix, so it is left undone and
       SAID rather than implied. What is fixed is the false claim: a reader
       can no longer be told the number was computed somewhere it was not.
       `conditionApplied` carries the same fact in a field, so a consumer
       that never renders prose still sees it. */
    conditionApplied: "converged cruise condition",
    basis: (enhanced
      ? "MOC VTOL.2120(a) — Category Enhanced, following a critical failure "
        + "for performance, remaining units at maximum continuous power"
      : "MOC VTOL.2120(b) — Category Basic, nominal conditions")
      + ", cruise configuration, at the applicant-selected speed (taken here "
      + "as cruise speed). COMPUTED AT THE CONVERGED CRUISE CONDITION, not at "
      + `the ${CLIMB_GRADIENT_ALT_M} m above the take-off surface the rule `
      + (enhanced ? "specifies" : "specifies, nor at the ISA sea level Category Basic requires")
      + " — the lift-to-drag and speed at that condition are not derived, so "
      + "this is an indication at the design point rather than a showing at "
      + "the required condition. ONE POINT, not an envelope showing.",
    note,
  };
}
