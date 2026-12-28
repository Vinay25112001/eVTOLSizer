/* =====================================================================
   THE FAILURE EXPLORER — every motor stopped, one at a time
   =====================================================================
   The Flight sim lets the reader stop motors by clicking them, one
   flight at a time. This runs the same flight for EVERY single motor
   stopped and, on six or eight rotors, for every pair, and lays the
   outcomes side by side, so the question "which failures does this
   drone survive?" is answered for the whole frame at once.

   IT ADDS NO PHYSICS. Each case is dynamics.js's `simulate`, with the
   case's motors in its `failed` set, exactly as the Flight sim runs a
   motor the reader clicked: no thrust from the start, the mixer not
   told, ArduPilot's thrust boost the only reaction (N-200). The outcome
   is `simulate`'s own: the ground reached (`crashed`, `hitGroundAtS`),
   the attitude recovered or not (`attitudeRecovered`, ATTITUDE_RECOVERY),
   the axes the allocator dropped (yaw among them when it is lost) and
   the boost. Two figures are read off
   the trace: the height lost and the worst tilt.

   THE FLIGHT IT RUNS, AND WHY ITS OWN. A hover at 30 m for 8 s, the
   motors stopped from the first step. The reader's own scenario often
   starts at 2 or 3 m, where any failure that tips the drone ends on the
   ground within a second and every row would read the same; 30 m leaves
   room to see whether the drone holds its height, sinks or falls.
   No scenery, no impact model, no energy model: none of them changes
   whether the drone can hold itself up.

   Claude's choices, stated (the user's "dont wait for me", 2026-12-28):
   the 30 m and 8 s; pairs only on six and eight rotors (in this model a
   quad reaches the ground with any one motor stopped, so its pairs say
   nothing new, and ten or twelve rotors have 45 and 66 pairs, more runs
   than a click should start); "held" meaning the run ended in the air
   with the attitude recovered (ATTITUDE_RECOVERY, the Flight sim's test).
   ===================================================================== */
import { makeScenario, simulate } from "./dynamics.js";

export const EXPLORER_FLIGHT = Object.freeze({
  label: "Failure explorer: hover at 30 m for 8 s",
  startAltitudeM: 30, initialAttitude: {},
  segments: [{ durationS: 8, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 30 }],
});
export const PAIRS_FOR_ROTORS = Object.freeze([6, 8]);

/* The cases, in order: no failure (the reference), each motor, then each pair. */
export function failureCases(model) {
  const motors = model.rotors.map((r) => r.motor);
  const cases = [[], ...motors.map((m) => [m])];
  if (PAIRS_FOR_ROTORS.includes(motors.length))
    for (let i = 0; i < motors.length; i++)
      for (let j = i + 1; j < motors.length; j++) cases.push([motors[i], motors[j]]);
  return cases;
}

const DEG = 180 / Math.PI;
/* The tilt of the thrust axis from vertical, from roll and pitch. */
export const tiltDeg = (rollDeg, pitchDeg) =>
  Math.acos(Math.max(-1, Math.min(1, Math.cos(rollDeg / DEG) * Math.cos(pitchDeg / DEG)))) * DEG;

export function summarise(motors, run) {
  const start = EXPLORER_FLIGHT.startAltitudeM;
  const minAlt = Math.min(...run.trace.map((r) => r.altitudeM));
  const held = !run.crashed && run.attitudeRecovered;
  return {
    motors: [...motors],
    outcome: run.crashed ? "ground" : run.attitudeRecovered ? "held" : "attitude lost",
    held,
    hitGroundAtS: run.hitGroundAtS,
    heightLostM: Math.max(0, start - minAlt),
    worstTiltDeg: Math.max(...run.trace.map((r) => tiltDeg(r.rollDeg, r.pitchDeg))),
    endTiltErrorDeg: run.endTiltErrorDeg,
    axesDropped: [...run.axesDropped],
    boostedS: run.thrustLoss.boostedS,
    canBoost: run.thrustLoss.canBoost,
  };
}

export function exploreCase(model, declared, motors) {
  const scenario = makeScenario(EXPLORER_FLIGHT);
  const run = simulate({ model, scenario, declared, durationS: scenario.totalDurationS, failed: new Set(motors) });
  return summarise(motors, run);
}

/* Every case, in failureCases' order (the worker does the same, one case at a time). */
export function exploreFailures(model, declared) {
  return failureCases(model).map((m) => exploreCase(model, declared, m));
}

/* What the table's head says. */
export function explorerSummary(rows) {
  const singles = rows.filter((r) => r.motors.length === 1), pairs = rows.filter((r) => r.motors.length === 2);
  return {
    reference: rows.find((r) => r.motors.length === 0) ?? null,
    singlesHeld: singles.filter((r) => r.held).length, singles: singles.length,
    pairsHeld: pairs.filter((r) => r.held).length, pairs: pairs.length,
  };
}
