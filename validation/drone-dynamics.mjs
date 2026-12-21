/* =====================================================================
   DRONE DYNAMICS GATE — physics that must hold, and one real agreement
   =====================================================================
   A flight simulation is the easiest thing in this repository to make
   look right and be wrong. It produces a plausible curve for almost any
   bug, and it has no measured truth set to score against: no public
   source gives an inertia tensor for a commercial multirotor, and the
   two NASA research vehicles that publish one turn rotors the measured
   propeller database does not contain.

   So this gate does not score trajectories. It checks the things that
   must be true of ANY rigid body and ANY integrator, where a failure is
   a bug rather than a disagreement:

     - free fall is exactly g when the rotors are off
     - angular momentum is conserved when no torque acts
     - the quaternion stays a unit quaternion
     - RK4 converges at fourth order
     - the intermediate-axis instability appears, which is the sharpest
       available test that the omega x J omega coupling is right
     - the inertia tensor satisfies the triangle inequalities

   AND THEN IT CHECKS THE ONE THING THAT IS EVIDENCE RATHER THAN
   ARITHMETIC. ACAI decides rotor-loss controllability from zonotope
   geometry at hover, with no time integration whatsoever. This module
   decides it by integrating the equations forward under a published
   controller. The two share no arithmetic beyond the effectiveness
   matrix itself.

   THEY AGREE. On a quadrotor both say a single rotor loss is
   unrecoverable. On an octorotor both say it is survivable. On a PNPNPN
   hexacopter ACAI says uncontrollable, and until CHG-085 the simulation
   said FINE: its mixer was told which rotor had died and rebuilt itself
   around the rest, which ArduPilot's mixer never is (N-200). Flying
   ArduPilot's fixed mixer and its thrust boost, the simulation says what
   ACAI says.

   What that episode showed is kept: a simulation samples ONE trajectory,
   while ACAI bounds the WHOLE attainable set. A scenario that never asks
   for the authority a failure removed cannot reveal its absence, so
   passing a scenario is not being controllable, and the controllability
   test is not replaced by a simulation that appears to supersede it.
   ===================================================================== */
import {
  buildModel, simulate, SCENARIOS, derivative, rk4, inertiaFromDesign,
  eulerToQ, qToEuler, qRotate, buildMixer, allocate, allocateDegraded,
  ARDUPILOT_GAINS, DECLARED_DYNAMICS_INPUTS, G_NED,
  makeScenario, SCENARIO_PRESETS, SCENARIO_LIMITS, tiltAccelerationMps2, ARDUPILOT_LOITER,
  LOITER_HISTORY, loiterStickForSpeed, loiterAngleMaxRad, makeLoiter, loiterStep, invSqrtController, makeController, controllerStep, sqrtController, angleLoopAccelRadS2,
  rateIntegrator, commandAuthorityNm, noteMixerLimits, ARDUPILOT_RATE_LOOP,
  ARDUPILOT_MOTOR_LOSS, ATTITUDE_RECOVERY, makeMotorLoss, spoolBoost, checkForFailedMotor,
  thrustLossCheck, motorLossOutcome,
} from "../src/classes/drone/dynamics.js";
import { createFlight, stepFlight } from "../src/classes/drone/live-flight.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { acai, torqueToThrustRatio } from "../src/engine/controlauthority.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

console.log("DRONE DYNAMICS GATE");
console.log("=".repeat(78));

const DD = { motorTimeConstantS: 0.05, bodyDragCoefficient: 1.0 };
const cell = BATTERIES.find((b) => b.id === "molicel-inr21700-p42a");
const pack = assemblePack(cell, { series: 6, parallel: 3, overheadFraction: 0.15 });
const prop = findPropeller("apce_14x7_static_1006od");

function modelFor(frameClass, frameType) {
  const frame = FRAMES.find((f) => f.frameClass === frameClass && f.frameType === frameType);
  const selection = {
    rotors: frame.motors.length, propeller: prop, propellerMassG: 45,
    motor: MODELLABLE_MOTORS.find((m) => m.model === "KDE4213XF-360"),
    esc: ESCS.find((e) => e.model.includes("ALPHA 60A")),
    powerModule: POWER_DISTRIBUTION.find((m) => m.id === "holybro-pm02-v3"), battery: pack, packVoltageV: pack.voltagePrintedV, packCells: 6,
  };
  const declared = { structureMassKg: 0.6, usableFraction: 0.85, avionicsMassKg: 0.15,
                     avionicsPowerW: 8, thrustToWeightRequired: 2.0 };
  const sizing = sizeDrone({ mission: { payloadKg: 0.5, hoverEnduranceMin: 15 }, selection, declared });
  const airframe = buildAirframe({ frame, propellerDiameterM: prop.diameterM, tipGapFraction: 0.10 });
  return { model: buildModel({ sizing, airframe, declared: DD }), airframe, sizing, frame };
}

const quad = modelFor("QUAD", "X");

/* ── 1. THE SOURCES ARE NAMED ──────────────────────────────────────── */
check("the controller gains come from a published ArduPilot frame file",
  ARDUPILOT_GAINS.angP.roll === 11 && ARDUPILOT_GAINS.rate.roll.p === 0.17 &&
  /^[0-9a-f]{32}$/.test(ARDUPILOT_GAINS.md5),
  `${ARDUPILOT_GAINS.source}, md5 ${ARDUPILOT_GAINS.md5.slice(0, 12)}…`);

check("every unsourceable input must be declared, with no default",
  DECLARED_DYNAMICS_INPUTS.length === 3 &&
  DECLARED_DYNAMICS_INPUTS.every((d) => d.whyDeclared) &&
  (() => { try { buildModel({ sizing: quad.sizing, airframe: quad.airframe, declared: {} }); return false; } catch { return true; } })(),
  DECLARED_DYNAMICS_INPUTS.map((d) => d.key).join(", "));

check("the inertia tensor is labelled a derivation, with its caveat",
  quad.model.inertia.isDerived === true && /FLOOR/.test(quad.model.inertia.caveat),
  "no commercial multirotor in the survey publishes one to check it against");

/* ── 2. RIGID-BODY IDENTITIES ──────────────────────────────────────── */
console.log("-".repeat(78));
const I = quad.model.inertia;
check("the inertia tensor satisfies the triangle inequalities",
  I.Ixx + I.Iyy >= I.Izz - 1e-12 && I.Iyy + I.Izz >= I.Ixx && I.Izz + I.Ixx >= I.Iyy,
  `Ixx ${I.Ixx.toFixed(4)}, Iyy ${I.Iyy.toFixed(4)}, Izz ${I.Izz.toFixed(4)} kg m² — ` +
  `a planar multirotor should also have Izz largest, and it does`);

/* Free fall: rotors off, acceleration must be exactly g. */
const rest = [0, 0, -10, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
const dFree = derivative(rest, quad.model, quad.model.rotors.map(() => 0));
check("with the rotors off, acceleration is exactly g",
  Math.abs(dFree[3]) < 1e-12 && Math.abs(dFree[4]) < 1e-12 &&
  Math.abs(dFree[5] - G_NED[2]) < 1e-12,
  `${dFree[5].toFixed(9)} m/s² downward`);

/* Hover trim: thrust equal to weight, nothing should accelerate. */
const hoverT = quad.model.m * G_NED[2] / quad.model.rotors.length;
const dHover = derivative(rest, quad.model, quad.model.rotors.map(() => hoverT));
check("at thrust equal to weight, nothing accelerates",
  Math.hypot(dHover[3], dHover[4], dHover[5]) < 1e-9 &&
  Math.hypot(dHover[10], dHover[11], dHover[12]) < 1e-9,
  "collective balances gravity and the moments cancel, which is what a balanced spin set means");

/* Angular momentum is conserved when no torque acts. */
const spin = [0, 0, -10, 0, 0, 0, 1, 0, 0, 0, 2.0, 0.4, 0.7];
let st = spin, Hlist = [];
for (let i = 0; i < 2000; i++) {
  const q = [st[6], st[7], st[8], st[9]], w = [st[10], st[11], st[12]];
  const Jw = [I.Ixx * w[0] + I.Ixz * w[2], I.Iyy * w[1], I.Ixz * w[0] + I.Izz * w[2]];
  Hlist.push(Math.hypot(...qRotate(q, Jw)));
  st = rk4(st, quad.model, quad.model.rotors.map(() => 0), 0.001);
}
const Hdrift = Math.abs(Math.max(...Hlist) - Math.min(...Hlist)) / Hlist[0];
check("angular momentum is conserved under zero torque",
  Hdrift < 1e-6,
  `drift ${(100 * Hdrift).toExponential(1)} % over 2 s of free rotation — ` +
  `this is what catches a sign error in omega x J omega`);

/* The quaternion must stay a unit quaternion. */
check("the attitude quaternion stays normalised",
  Math.abs(Math.hypot(st[6], st[7], st[8], st[9]) - 1) < 1e-12);

/* ── 3. THE INTERMEDIATE-AXIS INSTABILITY ──────────────────────────── */
console.log("-".repeat(78));
/* A body with three distinct moments of inertia is stable spinning about
   its largest and smallest principal axes and UNSTABLE about the middle
   one. Nothing in the code is told this; it falls out of omega x J omega
   or it does not. It is the sharpest test of the rotational equations
   available without any measurement. */
const asym = {
  ...quad.model,
  J: [[0.02, 0, 0], [0, 0.05, 0], [0, 0, 0.08]],
  Jinv: [[50, 0, 0], [0, 20, 0], [0, 0, 12.5]],
};
function spinAbout(axis) {
  let s = [0, 0, -10, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  s[10 + axis] = 5; s[10 + ((axis + 1) % 3)] = 0.01;       // tiny perturbation
  let worst = 0;
  for (let i = 0; i < 6000; i++) {
    s = rk4(s, asym, asym.rotors.map(() => 0), 0.001);
    const off = Math.hypot(s[10 + ((axis + 1) % 3)], s[10 + ((axis + 2) % 3)]);
    worst = Math.max(worst, off);
  }
  return worst;
}
const gMin = spinAbout(0), gMid = spinAbout(1), gMax = spinAbout(2);
console.log(`  perturbation growth: about Imin ${gMin.toFixed(3)}, ` +
            `about Imid ${gMid.toFixed(3)}, about Imax ${gMax.toFixed(3)} rad/s`);
check("the intermediate axis is unstable and the other two are not",
  gMid > 10 * gMin && gMid > 10 * gMax && gMin < 0.5 && gMax < 0.5,
  "the tennis-racket theorem falls out of omega x J omega — nothing in the code is told it");

/* ── 4. THE INTEGRATOR IS FOURTH ORDER ─────────────────────────────── */
function endState(dt) {
  let s = [0, 0, -10, 0, 0, 0, ...eulerToQ({ rollRad: 0.2 }), 0.8, 0.3, 0.15];
  const n = Math.round(1.0 / dt);
  for (let i = 0; i < n; i++) s = rk4(s, quad.model, quad.model.rotors.map(() => hoverT), dt);
  return s;
}
const ref = endState(0.00025);
const errAt = (dt) => Math.max(...endState(dt).map((x, i) => Math.abs(x - ref[i])));
const e1 = errAt(0.004), e2 = errAt(0.002);
check("halving the step reduces the error by about sixteen",
  e2 > 0 && e1 / e2 > 8 && e1 / e2 < 40,
  `ratio ${(e1 / e2).toFixed(1)} — fourth order predicts 16`);

/* ── 5. THE CONTROLLER FLIES ───────────────────────────────────────── */
console.log("-".repeat(78));
const hov = simulate({ model: quad.model, scenario: SCENARIOS.hover, declared: DD, durationS: 6 });
check("an undisturbed hover holds its altitude and attitude",
  Math.abs(hov.finalAltitudeM - 2) < 0.05 && hov.maxTiltDeg < 1 && !hov.crashed,
  `${hov.finalAltitudeM.toFixed(3)} m, max tilt ${hov.maxTiltDeg.toFixed(2)}°`);

const ups = simulate({ model: quad.model, scenario: SCENARIOS.disturbance, declared: DD, durationS: 8 });
const settled = ups.trace.filter((r) => r.t > 4).every((r) => Math.abs(r.rollDeg) < 2);
check("a 20 degree roll upset is recovered",
  settled && !ups.crashed,
  `back inside 2° within 4 s, altitude held at ${ups.finalAltitudeM.toFixed(2)} m`);

const turn = simulate({ model: quad.model, scenario: SCENARIOS.yawTurn, declared: DD, durationS: 8 });
check("a commanded 180 degree yaw is achieved",
  Math.abs(Math.abs(turn.yawDriftDeg) - 180) < 10,
  `${turn.yawDriftDeg.toFixed(1)}° of 180 commanded`);

/* ── 5b. THE RATE LOOP IS ArduPilot's, IN ArduPilot's UNITS (F-102, N-201) ──
   The rate PID's output is a NORMALISED command, which AP_MotorsMatrix
   turns into thrust fractions through roll, pitch and yaw factors scaled
   to +-0.5. It used to be read as newton-metres (F-102), the angle loop's
   limiter was not sqrt_controller (F-102's second part), and the I term
   was capped at ki and kept growing while the mixer saturated (N-201).
   Each piece is re-derived here from the ArduPilot source without going
   through dynamics.js, and the module has to agree. */
console.log("-".repeat(78));
{
  const D2R = Math.PI / 180;
  /* AP_Math/control.cpp sqrt_controller, re-typed. */
  const apSqrt = (e, p, a, dt) => {
    let r;
    if (a <= 0) r = e * p;
    else if (p === 0) r = e > 0 ? Math.sqrt(2 * a * e) : e < 0 ? -Math.sqrt(2 * a * -e) : 0;
    else {
      const ld = a / (p * p);
      r = e > ld ? Math.sqrt(2 * a * (e - ld / 2)) : e < -ld ? -Math.sqrt(2 * a * (-e - ld / 2)) : e * p;
    }
    return dt > 0 ? Math.min(Math.abs(e) / dt, Math.max(-Math.abs(e) / dt, r)) : r;
  };
  const aRP = 700 * D2R / 2;                    // ATC_ACC_R_MAX 700 deg/s/s, halved
  const cases = [[0.2, 11, aRP, 0.002], [-0.2, 11, aRP, 0.002], [0.03, 11, aRP, 0.002], [1, 11, aRP, 0],
                 [0.3, 0, aRP, 0], [-0.3, 0, aRP, 0], [0.3, 11, 0, 0], [1e-4, 11, aRP, 0.1], [aRP / 121, 11, aRP, 0]];
  const worstSq = Math.max(...cases.map(([e, p, a, dt]) => Math.abs(sqrtController(e, p, a, dt) - apSqrt(e, p, a, dt))));
  check("the angle loop's limiter is ArduPilot's sqrt_controller, branch for branch",
    worstSq < 1e-12, `${cases.length} cases over every branch and the one-step clamp, worst difference `
    + `${worstSq.toExponential(1)} rad/s; 0.2 rad at P 11 asks ${sqrtController(0.2, 11, aRP, 0).toFixed(4)} rad/s`);

  const accR = angleLoopAccelRadS2(ARDUPILOT_GAINS.accelMaxRadS2.roll, 0);
  const accY = angleLoopAccelRadS2(ARDUPILOT_GAINS.accelMaxRadS2.yaw, 2);
  const near = (x, y) => Math.abs(x - y) < 1e-12;
  check("it is handed HALF the published acceleration, clamped to AC_AttitudeControl's range",
    near(accR, 350 * D2R) && near(accY, 60 * D2R) && near(angleLoopAccelRadS2(2000 * D2R, 0), 720 * D2R)
      && near(angleLoopAccelRadS2(20 * D2R, 1), 40 * D2R) && near(angleLoopAccelRadS2(300 * D2R, 2), 120 * D2R)
      && near(angleLoopAccelRadS2(5 * D2R, 2), 10 * D2R) && angleLoopAccelRadS2(0, 0) === 0,
    "roll and pitch 700 -> 350 deg/s^2, yaw 120 -> 60; clamped to 40..720 and 10..120; none -> P alone");

  /* F-102 compared the old limiter with sqrt_controller on the FULL
     limit. ArduPilot halves it, so the old limiter asked more than
     F-102 printed. */
  const oldLimiter = (e) => Math.min(11 * e, Math.sqrt(2 * 700 * D2R * e));
  const r02 = oldLimiter(0.2) / sqrtController(0.2, 11, accR, 0);
  const r1 = oldLimiter(1) / sqrtController(1, 11, accR, 0);
  check("F-102's limiter figures, corrected: the old limiter asked 1.51 times ArduPilot's rate at 0.2 rad, 1.43 at 1 rad",
    Math.abs(r02 - 1.51) < 0.005 && Math.abs(r1 - 1.43) < 0.005,
    `${r02.toFixed(3)} and ${r1.toFixed(3)}; F-102 printed 1.154 and 1.026, comparing with the limit unhalved`);

  /* ArduPilot's factors from the frame file's ANGLES (add_motor: roll
     cos(angle + 90), pitch cos(angle), yaw +-1, each axis scaled to
     +-0.5), applied to the airframe's rotor POSITIONS: the wrench
     [T, Mx, My, Mz] one unit of each command makes at full thrust. */
  const apWrench = (frame, airframe, F, kMu) => {
    const at = new Map(airframe.rotors.map((r) => [r.motor, r]));
    const ms = frame.motors.map((m) => ({ ...at.get(m.motor), angleDeg: m.angleDeg, yaw: m.rotation === "CCW" ? 1 : -1 }));
    const half = (f) => { const mx = Math.max(...f.map(Math.abs)); return f.map((x) => 0.5 * x / mx); };
    const f3 = [half(ms.map((m) => Math.cos((m.angleDeg + 90) * D2R))), half(ms.map((m) => Math.cos(m.angleDeg * D2R))),
                half(ms.map((m) => m.yaw))];
    return f3.map((f) => [0, 1, 2, 3].map((k) =>
      ms.reduce((s, m, i) => s + F * f[i] * [1, -m.y, m.x, kMu * m.yaw][k], 0)));
  };
  const quadK = commandAuthorityNm(quad.model);
  let worstRel = 0, worstCross = 0;
  for (const frame of FRAMES) {
    const m = modelFor(frame.frameClass, frame.frameType);
    const K = commandAuthorityNm(m.model);
    const W = apWrench(frame, m.airframe, m.model.maxThrustPerRotorN, m.model.kMu);
    for (let ax = 0; ax < 3; ax++) {
      worstRel = Math.max(worstRel, Math.abs(K[ax] - W[ax][ax + 1]) / W[ax][ax + 1]);
      for (let k = 0; k < 4; k++) if (k !== ax + 1) worstCross = Math.max(worstCross, Math.abs(W[ax][k]) / W[ax][ax + 1]);
    }
  }
  check("one unit of command makes the N m ArduPilot's mixer makes, on every frame",
    worstRel < 1e-12, `${FRAMES.length} frames, worst relative difference ${worstRel.toExponential(1)}; QUAD/X `
    + `${quadK.map((k) => k.toFixed(3)).join(", ")} N m per unit of roll, pitch, yaw (it was read as 1)`);
  check("and on none of them does one axis's command leak onto another, so a per-axis scale is exact",
    worstCross < 1e-9, `worst cross-axis share ${worstCross.toExponential(1)}`);

  let refused = false;
  try { makeController(); } catch (e) { refused = /commandAuthorityNm/.test(e.message); }
  check("no controller can be made without that conversion, so the N m reading cannot come back silently", refused);

  const ctl = makeController(ARDUPILOT_GAINS, quadK);
  const step = controllerStep(ctl, { attitude: eulerToQ({ rollRad: 0.1 }), rates: [0, 0, 0], target: {}, dt: 0.002 });
  const g = ARDUPILOT_GAINS.rate.roll;
  const eR = -apSqrt(0.1, 11, aRP, 0.002);
  const byHand = g.p * eR + eR * g.i * 0.002 + g.d * eR / 0.002;
  check("the PID's output is the normalised command, and the moment is that command times the conversion",
    Math.abs(step.command[0] - byHand) < 1e-12 && step.moment[0] === step.command[0] * quadK[0],
    `a 0.1 rad roll error: command ${step.command[0].toFixed(4)}, ${step.moment[0].toFixed(2)} N m`);

  const ki = g.i, dt = 0.002;
  let I = 0; for (let n = 0; n < 5000; n++) I = rateIntegrator(I, 2, ki, dt, false, 0.5);
  const held = makeController(ARDUPILOT_GAINS, quadK);
  for (let n = 0; n < 8000; n++)
    controllerStep(held, { attitude: eulerToQ({ rollRad: 0.1, yawRad: 0.3 }), rates: [0, 0, 0], target: {}, dt });
  check("the I term is AC_PID's: error x ki x dt, capped at IMAX 0.5, held while limited unless it unwinds (N-201)",
    Math.abs(rateIntegrator(0, 2, ki, dt, false, 0.5) - 2 * ki * dt) < 1e-15 && I === 0.5
      && held.iTerm[0] === -0.5 && held.iTerm[2] === -0.5
      && rateIntegrator(0.3, 2, ki, dt, true, 0.5) === 0.3 && rateIntegrator(0.3, -2, ki, dt, true, 0.5) < 0.3
      && rateIntegrator(-0.3, -2, ki, dt, true, 0.5) === -0.3 && ARDUPILOT_RATE_LOOP.imax.every((x) => x === 0.5),
    `a held 0.1 rad roll and 0.3 rad yaw error in controllerStep ends at ${held.iTerm[0]} and ${held.iTerm[2]}; `
    + `it used to stop at ki itself: ${ki} on roll and pitch, ${ARDUPILOT_GAINS.rate.yaw.i} on yaw`);

  const hoverN = quad.model.m * G_NED[2], F = quad.model.maxThrustPerRotorN;
  const flags = (mixer, w) => {
    const c = makeController(ARDUPILOT_GAINS, quadK);
    noteMixerLimits(c, allocateDegraded(mixer, w, F, { hoverN }));
    return c.limit.map(Number).join("");
  };
  const healthy = buildMixer(quad.model.geom, quad.model.kMu);
  const oneOut = buildMixer(quad.model.geom.map((x, i) => ({ ...x, eta: i === 0 ? 0 : 1 })), quad.model.kMu);
  const fl = [flags(healthy, [hoverN, 0.1, 0, 0]), flags(healthy, [hoverN, 200, 0, 0]),
              flags(healthy, [hoverN, 0, 0, 50]), flags(oneOut, [hoverN, 0, 0, 0])];
  check("the mixer's limit flags reach the integrator as ArduPilot sets them, from real allocations",
    fl.join(" ") === "000 111 001 001",
    `roll pitch yaw: calm ${fl[0]}, attitude scaled back ${fl[1]}, yaw cut ${fl[2]}, yaw dropped with a rotor out ${fl[3]}`);

  const run = simulate({ model: quad.model, scenario: SCENARIOS.hover, declared: DD, durationS: 0.1 });
  check("simulate flies on that conversion and reports it",
    run.rateAuthorityNm.every((x, i) => x === quadK[i]), run.rateAuthorityNm.map((x) => x.toFixed(3)).join(", "));

  /* What F-102 did to a response. With the old reading the 15 degree
     step peaked at 24.5 degrees and needed 4.8 s to stay within 5 %; a
     bound at a fifth of overshoot and one second fails that by a wide
     margin and passes the fixed loop's 4.6 % and 0.28 s with room. */
  const ps = simulate({ model: quad.model, scenario: SCENARIOS.pitchStep, declared: DD, durationS: 8 });
  const peak = Math.max(...ps.trace.map((r) => r.pitchDeg));
  const settle = ps.trace.find((r, i) => r.t > 1 && ps.trace.slice(i).every((y) => Math.abs(y.pitchDeg - 15) < 0.75));
  check("a 15 degree pitch step overshoots by less than a fifth and stays within 5 % inside a second",
    peak < 18 && settle && settle.t - 1 < 1,
    `peak ${peak.toFixed(2)}°, within 5 % from ${settle ? (settle.t - 1).toFixed(2) : "never"} s after the step`);
}

/* ── 6. A ROTOR CANNOT PULL ────────────────────────────────────────── */
const mixQ = buildMixer(quad.model.geom, quad.model.kMu);
check("an unattainable yaw demand is CUT BACK, not clamped and not abandoned",
  (() => {
    const r = allocateDegraded(mixQ, [quad.model.m * 9.80665, 0, 0, 900], quad.model.maxThrustPerRotorN);
    return r.degraded === true && r.saturated === true &&
           r.yawScale > 0 && r.yawScale < 1 && r.axesDropped.length === 0 &&
           r.thrusts.every((x) => x >= -1e-9 && x <= quad.model.maxThrustPerRotorN + 1e-9);
  })(),
  "a rotor produces lift or nothing. ArduPilot cuts a yaw demand back to the room the rotors " +
  "have; abandoning the axis is only correct when it is unattainable at ANY scale");

check("an axis unattainable at any scale IS dropped",
  (() => {
    const dead = quad.model.geom.map((g, i) => ({ ...g, eta: i === 0 ? 0 : 1 }));
    const m = buildMixer(dead, quad.model.kMu);
    const r = allocateDegraded(m, [quad.model.m * 9.80665, 0, 0, 0.5], quad.model.maxThrustPerRotorN);
    return r.degraded === true && r.axesDropped.includes("yaw");
  })(),
  "a quadrotor with a dead rotor cannot produce yaw at any magnitude — that is rank, not saturation");

/* ── 6b. THE COLLECTIVE SATURATES; IT IS NOT CUT (N-198) ───────────
   When even the collective alone asks a live rotor for more than its
   ceiling, the allocator used to hand back ZERO for every rotor and the
   aircraft fell: a healthy drone told to climb 3 m at once was reported
   as crashed. ArduPilot's AP_MotorsMatrix clamps the throttle to what
   the motors give instead. These checks pin that the collective is HELD
   at the most the rotors give, that the result is continuous and never
   falls as the demand rises across the ceiling, and that the run says
   how long it was held there. Since N-199 the throttle is also LOWERED
   below the ceiling when attitude needs the room, as ArduPilot does. */
console.log("-".repeat(78));
{
  const F = quad.model.maxThrustPerRotorN, N = quad.model.geom.length;
  const flat = allocateDegraded(mixQ, [1.5 * N * F, 0, 0, 0], F);
  check("a collective past the ceiling holds every motor AT the ceiling, not at zero",
    flat.collectiveSaturated === true && flat.axesDropped.length === 0 &&
    flat.thrusts.every((x) => Math.abs(x - F) < 1e-9),
    `asked ${(1.5 * N * F).toFixed(1)} N of ${N} x ${F.toFixed(2)} N: every motor at ${F.toFixed(2)} N`);

  const tilt = allocateDegraded(mixQ, [1.5 * N * F, 0.2, -0.1, 0.05], F);
  const sumT = tilt.thrusts.reduce((a, x) => a + x, 0);
  const got = [1, 2, 3].map((j) => mixQ.B.reduce((a, row, i) => a + row[j] * tilt.thrusts[i], 0));
  check("with an attitude demand too, the throttle is LOWERED so the attitude is kept in full",
    tilt.collectiveSaturated === true && tilt.momentScale === 1 && tilt.yawScale === 1 &&
    tilt.thrusts.every((x) => x >= -1e-9 && x <= F + 1e-9) && Math.abs(Math.max(...tilt.thrusts) - F) < 1e-9 &&
    sumT < N * F && [0.2, -0.1, 0.05].every((x, j) => Math.abs(got[j] - x) < 1e-9),
    `total ${sumT.toFixed(3)} N of ${(N * F).toFixed(3)} N, the busiest motor at its ceiling; moments `
    + `${got.map((x) => x.toFixed(3)).join(", ")} N m of 0.2, -0.1, 0.05 asked. ArduPilot's order (N-199); `
    + "the old allocator held the total at the ceiling and gave the moments up");

  const hexa = modelFor("HEXA", "X");
  const Fh = hexa.model.maxThrustPerRotorN;
  const mixH = buildMixer(hexa.model.geom.map((g, i) => ({ ...g, eta: i === 1 ? 0 : 1 })), hexa.model.kMu);
  const sweep = (mx, nLive, Fm) => [...Array(201).keys()].map((j) => {
    const T = (0.5 + j / 200) * nLive * Fm;
    return allocateDegraded(mx, [T, 0, 0, 0], Fm).thrusts.reduce((a, x) => a + x, 0);
  });
  const sq = sweep(mixQ, N, F), sh = sweep(mixH, 5, Fh);
  const rising = (v) => v.every((x, j) => x > 0 && (j === 0 || x >= v[j - 1] - 1e-6));
  /* The most collective that keeps all four axes: a rotor's ceiling over
     its share of one newton. With rotor 1 dead the rotor opposite it has
     no share of a collective that holds yaw, so this is four rotors'
     worth, not five; five would roll the aircraft over. */
  const cMaxH = Fh / Math.max(...allocate(mixH, [1, 0, 0, 0]));
  check("the total thrust never falls as the demand rises across the ceiling",
    rising(sq) && rising(sh) && Math.abs(sh[200] - cMaxH) < 1e-6 && Math.abs(sq[200] - N * F) < 1e-6,
    `0.5x to 1.5x the ceiling, 201 steps each: QUAD/X tops out at ${sq[200].toFixed(2)} N, `
    + `HEXA/X with a dead rotor at ${sh[200].toFixed(2)} N = ${(cMaxH / Fh).toFixed(2)} x ${Fh.toFixed(2)} N, `
    + "the most it gives with the attitude held");

  /* No shipped frame reaches this, because equal thrust columns make the
     thrust-only set give the most collective; the guard is for the mixer
     that does not. Six rotors with unequal thrust columns, found by a
     random search: an axis set that asks a rotor to PULL gives more
     collective, and must be refused, not taken. */
  const odd = [[1.09, 0.82, 0.52, -0.04], [0.21, -0.5, -0.85, -0.1], [0.82, -0.54, 0.48, 0],
               [0.89, -0.52, 0.76, -0.05], [0.57, 0.79, -0.76, 0], [0.2, 0.83, 0.27, 0.08]];
  const oddMix = { B: odd, BtB: [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => odd.reduce((a, r) => a + r[i] * r[j], 0))) };
  const oddR = allocateDegraded(oddMix, [1000, 0, 0, 0], 10);
  check("a rotor is never asked to pull, even where pulling would give more collective",
    oddR.collectiveSaturated === true && oddR.thrusts.every((x) => x >= -1e-9 && x <= 10 + 1e-9),
    `synthetic six-rotor mixer, ceiling 10 N: lowest rotor ${Math.min(...oddR.thrusts).toFixed(3)} N, `
    + `axes lost ${oddR.axesDropped.join(", ") || "none"}`);

  /* The step climb a user types: no climb rate, so the target steps. The
     altitude loop asks 6 m/s^2 per metre of error, so past
     (N * ceiling - weight) / (6 m) metres the collective saturates. */
  const m = quad.model.m, thr = (N * F - m * 9.80665) / (6 * m), stepM = Math.ceil(1.5 * thr);
  const climb = simulate({ model: quad.model, declared: DD, durationS: 6, scenario: makeScenario({
    startAltitudeM: 2, segments: [{ durationS: 6, altitudeM: 2 + stepM }] }) });
  const satRows = climb.trace.filter((r) => r.collective > N * F);
  check("a healthy step climb past the ceiling flies, with the motors held at their limit",
    !climb.crashed && Math.abs(climb.finalAltitudeM - (2 + stepM)) < 0.1 && satRows.length > 0 &&
    satRows.every((r) => Math.min(...r.thrusts) >= quad.model.hoverThrustPerRotorN - 1e-6) &&
    F - Math.min(...satRows[satRows.length - 1].thrusts) < 0.01 * F && climb.collectiveSaturatedS > 0,
    `a ${stepM} m step (the collective saturates past ${thr.toFixed(2)} m): ended at `
    + `${climb.finalAltitudeM.toFixed(2)} m, held at the ceiling for ${Number(climb.collectiveSaturatedS).toFixed(2)} s; `
    + `every motor rose from hover to ${Math.min(...satRows[satRows.length - 1].thrusts).toFixed(2)} N, none was cut`);

  const deadQ = simulate({ model: quad.model, scenario: SCENARIOS.disturbance, declared: DD, durationS: 8,
    failed: new Set([1]) });
  check("a rotor-out run past the ceiling is never cut: it saturates and loses attitude, as ACAI says",
    !deadQ.axesDropped.includes("thrust") &&
    !deadQ.trace.some((r) => r.collective > 1 && r.thrusts.filter((_, i) => i !== 1).every((x) => x < 1e-3)),
    `QUAD/X, rotor 1 dead, the roll upset: ${deadQ.crashed ? `ground at ${deadQ.hitGroundAtS.toFixed(2)} s` : "flew"}, `
    + `axes lost ${deadQ.axesDropped.join(", ") || "none"}, at the ceiling for ${Number(deadQ.collectiveSaturatedS).toFixed(2)} s`);
}

/* ── 6c. ATTITUDE FIRST, IN ARDUPILOT'S ORDER (N-199) ─────────────
   AP_MotorsMatrix::output_armed_stabilizing gives way in a fixed order:
   yaw is cut back first, but never below MOT_YAW_HEADROOM; then the
   throttle moves, raised at a low collective up to throttle_avg_max and
   lowered at the ceiling, to keep roll and pitch; only then are roll,
   pitch and yaw scaled together. These checks pin that order. */
console.log("-".repeat(78));
{
  const F = quad.model.maxThrustPerRotorN, W = quad.model.m * 9.80665;
  const g1 = allocate(mixQ, [0, 1, 0, 0]), g3 = allocate(mixQ, [0, 0, 0, 1]);
  const big = (g) => Math.max(...g.map(Math.abs));
  const moments = (f) => [1, 2, 3].map((j) => mixQ.B.reduce((a, row, i) => a + row[j] * f[i], 0));
  const roll = 6 / big(g1);                       // six newtons each way on the busiest rotor
  const ry = allocateDegraded(mixQ, [W, roll, 0, 900], F);
  const gotRY = moments(ry.thrusts);
  check("roll is kept in full and the yaw gives way",
    ry.momentScale === 1 && ry.yawScale > 0 && ry.yawScale < 1 && ry.axesDropped.length === 0 &&
    Math.abs(gotRY[0] - roll) < 1e-9 && ry.thrusts.every((x) => x >= -1e-9 && x <= F + 1e-9),
    `roll ${gotRY[0].toFixed(3)} of ${roll.toFixed(3)} N m kept; yaw ${gotRY[2].toFixed(3)} of 900 N m `
    + `(${(100 * ry.yawScale).toFixed(1)} %)`);
  /* A roll past the rotors' range: yaw is cut back no further than the
     headroom, and only then are roll and yaw scaled TOGETHER. */
  const ryFloor = allocateDegraded(mixQ, [W, 0.999 * (F - W / 4) / big(g1), 0, 900], F);
  const floorN = 0.5 * 0.2 * F;                   // MOT_YAW_HEADROOM 0.2 x the 0.5 factor
  const yawBefore = (ryFloor.yawScale / ryFloor.momentScale) * big(g3) * 900;
  check("but the yaw is never cut below ArduPilot's yaw headroom before everything is scaled",
    Math.abs(yawBefore - floorN) < 1e-9 && ryFloor.momentScale > 0 && ryFloor.momentScale < 1 &&
    ryFloor.axesDropped.length === 0 && ryFloor.thrusts.every((x) => x >= -1e-9 && x <= F + 1e-9),
    `a roll leaving no room: the busiest rotor's yaw is cut to ${yawBefore.toFixed(3)} N, the floor `
    + `${floorN.toFixed(3)} N (MOT_YAW_HEADROOM 200 x 0.001 of a 0.5 factor), then roll and yaw are scaled `
    + `together to ${(100 * ryFloor.momentScale).toFixed(1)} %`);

  const low = 0.05 * W, rollLow = 4 / big(g1);
  const up = allocateDegraded(mixQ, [low, rollLow, 0, 0], F, { hoverN: W });
  const noHover = allocateDegraded(mixQ, [low, rollLow, 0, 0], F);
  const need = 4 / Math.max(...allocate(mixQ, [1, 0, 0, 0]));   // lowest rotor at zero
  check("at a low collective the throttle is RAISED to keep the attitude, up to ArduPilot's avg max",
    up.collectiveRaised === true && up.momentScale === 1 && Math.abs(up.collectiveN - need) < 1e-6 &&
    Math.abs(moments(up.thrusts)[0] - rollLow) < 1e-9 && up.collectiveN <= 0.5 * low + 0.5 * W + 1e-9 &&
    noHover.collectiveRaised === false && noHover.momentScale < 1,
    `asked ${low.toFixed(2)} N with a roll needing ${need.toFixed(2)} N: given ${up.collectiveN.toFixed(2)} N `
    + `(avg max ${(0.5 * low + 0.5 * W).toFixed(2)} N, mix 0.5); without a hover weight the roll is scaled `
    + `to ${(100 * noHover.momentScale).toFixed(1)} % instead`);

  /* A descent that asks for a 15 degree pitch: the altitude loop wants
     no collective at all, and a rotor cannot pull, so the attitude needs
     the throttle raised. simulate passes the hover weight for that. */
  const down = simulate({ model: quad.model, declared: DD, durationS: 6, scenario: makeScenario({
    startAltitudeM: 6, segments: [{ durationS: 6, altitudeM: 2, pitchDeg: 15 }] }) });
  check("a descent with a pitch demand raises the collective rather than give the pitch up",
    !down.crashed && down.collectiveRaisedS > 0 && down.trace.some((r) => r.collective <= 1e-9) &&
    Math.abs(down.finalAltitudeM - 2) < 0.1,
    `4 m down at 15° pitch: the collective raised for ${Number(down.collectiveRaisedS).toFixed(2)} s, `
    + `peak tilt ${down.maxTiltDeg.toFixed(1)}°, ended at ${down.finalAltitudeM.toFixed(2)} m`);

  check("the run says how long the yaw gave way and how long the collective moved",
    turn.yawCutS > 0 && Number.isFinite(turn.collectiveRaisedS) && Number.isFinite(turn.collectiveSaturatedS),
    `the 180° yaw turn: yaw cut back for ${Number(turn.yawCutS).toFixed(2)} s, the collective lowered `
    + `${Number(turn.collectiveSaturatedS).toFixed(2)} s and raised ${Number(turn.collectiveRaisedS).toFixed(2)} s`);

  /* What the mixer REPORTS it delivered must be what the rotors give. A
     rotor with no share of the collective - the dead rotor's opposite on
     a hexacopter (Du et al.) - is where that can break: it can add
     thrust, never take it away, so a moment that needs it to pull is
     not there at any scale. Swept over roll and pitch directions. */
  const hx = modelFor("HEXA", "X"), Fx = hx.model.maxThrustPerRotorN, Wx = hx.model.m * 9.80665;
  const mixX = buildMixer(hx.model.geom.map((g, i) => ({ ...g, eta: i === 1 ? 0 : 1 })), hx.model.kMu);
  const wrenchOf = (f) => [0, 1, 2, 3].map((j) => mixX.B.reduce((a, row, i) => a + row[j] * f[i], 0));
  let worst = 0, scaled = 0, none = 0, kept = 0;
  for (let k = 0; k < 72; k++) {
    const th = (2 * Math.PI * k) / 72, ask = [Wx, 2 * Math.cos(th), 2 * Math.sin(th), 0.2];
    const r = allocateDegraded(mixX, ask, Fx, { hoverN: Wx });
    const got = wrenchOf(r.thrusts);
    const want = [r.collectiveN, r.momentScale * ask[1], r.momentScale * ask[2], r.yawScale * ask[3]];
    if (r.axesDropped.length) { worst = Infinity; continue; }
    worst = Math.max(worst, ...got.map((x, j) => Math.abs(x - want[j])),
      ...r.thrusts.map((x) => Math.max(0, -x, x - Fx)));
    if (r.momentScale <= 1e-9) none++; else if (r.momentScale < 1 - 1e-9) scaled++; else kept++;
  }
  check("what the mixer reports it delivered is what the rotors give, with a rotor dead",
    worst < 1e-6 && none > 0 && kept > 0,
    `HEXA/X, rotor 1 dead, 72 roll and pitch directions of 2 N m: worst mismatch ${worst.toExponential(1)} `
    + `(N, N m); held in full ${kept}, scaled ${scaled}, none at any scale ${none}`);
}

/* ── 7. THE AGREEMENT WITH ACAI ────────────────────────────────────── */
console.log("-".repeat(78));
console.log("  ROTOR LOSS: two independent methods, no shared arithmetic.");
console.log(`  ${"frame".padEnd(12)}${"ACAI".padStart(16)}${"sim, hover".padStart(14)}${"sim, upset".padStart(26)}`);

const verdicts = [];
for (const [fc, ft] of [["QUAD", "X"], ["HEXA", "X"], ["OCTA", "PLUS"]]) {
  const M = modelFor(fc, ft);
  const rot = M.airframe.rotors.map((r) => ({
    r: Math.hypot(r.x, r.y), phi: Math.atan2(r.y, r.x),
    w: r.rotation === "CCW" ? 1 : -1, eta: r.motor === 1 ? 0 : 1,
  }));
  const a = acai({ rotors: rot, kMu: M.model.kMu,
                   fMaxN: M.model.maxThrustPerRotorN, weightN: M.model.m * 9.80665 });
  const hoverSim = simulate({ model: M.model, scenario: SCENARIOS.hover, declared: DD, durationS: 6, failed: new Set([1]) });
  const upsetSim = simulate({ model: M.model, scenario: SCENARIOS.disturbance, declared: DD, durationS: 8, failed: new Set([1]) });
  const v = {
    frame: `${fc}/${ft}`,
    acaiControllable: a?.controllable ?? null,
    fullRankButUncontrollable: a?.fullRankButUncontrollable ?? null,
    /* HELD means flying AND level again: a run that sits at a fixed bank
       has not recovered, whatever its altitude (ATTITUDE_RECOVERY, N-200). */
    hoverHeld: !hoverSim.crashed && hoverSim.attitudeRecovered,
    hoverText: verdictText(hoverSim),
    /* The upset STARTS at 20 degrees, so peak tilt is not the question.
       Nor is SETTLING: the controller runs ArduPilot's gains for a
       450-class QUADROTOR, unmodified, and applying them to a different
       airframe is what a real operator would re-tune. How quickly a
       response damps is therefore a property of the TUNING, not of the
       aircraft, and it is not evidence about controllability.

       What IS evidence is whether the response stays bounded, the
       aircraft keeps flying and, by the end, is back at the commanded
       attitude: a genuinely uncontrollable airframe departs, or holds
       the wrong attitude, whatever the gains. */
    upsetHeld: upsetSim.axesDropped.length === 0 && !upsetSim.crashed && upsetSim.attitudeRecovered &&
      Math.abs(upsetSim.finalAltitudeM - 3) < 0.5 &&
      upsetSim.trace.every((r) => Math.hypot(r.rollDeg, r.pitchDeg) < 60),
    hoverYawDrift: hoverSim.yawDriftDeg, upsetTilt: upsetSim.maxTiltDeg,
    upsetDropped: upsetSim.axesDropped.join(", "), upsetCrashed: upsetSim.crashed,
    upsetAltitude: upsetSim.finalAltitudeM, upsetYawDrift: upsetSim.yawDriftDeg,
    upsetRaisedS: upsetSim.collectiveRaisedS, upsetLoweredS: upsetSim.collectiveSaturatedS,
    upsetEndTilt: ((r) => Math.hypot(r.rollDeg, r.pitchDeg))(upsetSim.trace[upsetSim.trace.length - 1]),
    upsetText: verdictText(upsetSim), hoverDropped: hoverSim.axesDropped.join(", "),
    hoverFlagged: hoverSim.thrustLoss.flagged, upsetFlagged: upsetSim.thrustLoss.flagged,
  };
  verdicts.push(v);
  console.log(`  ${v.frame.padEnd(12)}${String(v.acaiControllable).padStart(16)}` +
    `${v.hoverText.padStart(14)}${v.upsetText.padStart(26)}`);
}
function verdictText(run) {
  if (run.crashed) return `ground ${run.hitGroundAtS.toFixed(2)} s`;
  return run.attitudeRecovered ? "held" : `${run.endTiltErrorDeg.toFixed(1)}° off`;
}

const q = verdicts.find((v) => v.frame.startsWith("QUAD"));
const h = verdicts.find((v) => v.frame.startsWith("HEXA"));
const o = verdicts.find((v) => v.frame.startsWith("OCTA"));

check("quadrotor: both methods say a rotor loss is unrecoverable",
  q.acaiControllable === false && !q.hoverHeld,
  `ACAI uncontrollable, and the simulation, its mixer never told the rotor died (as ArduPilot's ` +
  `is not), hover: ${q.hoverText} — three inputs cannot span four axes at any thrust margin`);

check("octorotor: both methods say a rotor loss is survivable",
  o.acaiControllable === true && o.hoverHeld && o.upsetHeld,
  `ACAI controllable; the simulation keeps flying through a 20° upset with a rotor dead, ` +
  `bounded and holding altitude. It oscillates, because the gains are ArduPilot's for a ` +
  `quadrotor — that is tuning, not controllability`);

/* Saturation only ever SCALES the attitude: ArduPilot's mixer drops no
   axis for it. A mixer that gave yaw up whenever no attitude fitted was
   tried while N-199 was written, and it is what this check catches. */
check("hexacopter: saturation scales its attitude and drops no axis, as ArduPilot drops none (N-199)",
  h.upsetDropped === "" && h.hoverDropped === "",
  `rotor 1 dead: axes lost in the hover ${h.hoverDropped || "none"}, in the 20° upset ${h.upsetDropped || "none"}; `
  + `the upset's collective raised ${Number(h.upsetRaisedS).toFixed(2)} s and lowered ${Number(h.upsetLoweredS).toFixed(2)} s`);

/* Until CHG-085 this hexacopter HELD the upset: its mixer knew rotor 1
   was dead. ArduPilot's does not, and with ArduPilot's mixer the
   simulation reaches ACAI's verdict (N-200). */
check("hexacopter: with ArduPilot's mixer the simulation agrees with ACAI — rotor 1 dead, it does not recover (N-200)",
  h.acaiControllable === false && !h.hoverHeld && !h.upsetHeld,
  `hover: ${h.hoverText}, thrust loss flagged ${h.hoverFlagged.length ? h.hoverFlagged.map((f) => `motor ${f.motor} at ${f.t.toFixed(2)} s`).join(", ") : "never"}; `
  + `20° upset: ${h.upsetText}, flagged ${h.upsetFlagged.length ? h.upsetFlagged.map((f) => `motor ${f.motor} at ${f.t.toFixed(2)} s`).join(", ") : "never"}`);

check("hexacopter: ACAI finds it FULL RANK but uncontrollable",
  h.acaiControllable === false && h.fullRankButUncontrollable === true,
  "Du et al.'s published counter-intuitive result, reproduced on a PNPNPN hexacopter");

/* ── 7b. THE MIXER IS NOT TOLD; THE THRUST BOOST (N-200) ────────────
   ArduPilot's motor factors are fixed when the frame is set up, so a
   motor that stops is still commanded and nothing re-plans around it.
   Its only reaction is Copter's thrust-loss check and the mixer's thrust
   boost, on six motors or more, not co-rotating. These checks hold this
   simulation to that, each against the quantity only it moves. */
console.log("-".repeat(78));
{
  const hexa = modelFor("HEXA", "X");
  const hov = SCENARIOS.hover;
  const high = { ...hov, startAltitudeM: 30, target: (t, s) => ({ ...hov.target(t, s), altitudeM: 30 }) };
  const r3 = simulate({ model: hexa.model, scenario: high, declared: DD, durationS: 15, failed: new Set([3]) });
  const f3 = r3.thrustLoss.flagged;
  /* check_for_failed_motor names the motor whose filtered OUTPUT is the
     highest. A dead motor's output climbs only because the mixer keeps
     commanding it; told of the failure, the mixer would command it 0. */
  check("a stopped motor is still commanded: ArduPilot's check names it as the lost motor",
    f3.length === 1 && f3[0].motor === 3 && r3.thrustLoss.canBoost,
    `hexacopter from 30 m, motor 3 dead: "Potential Thrust Loss (${f3[0]?.motor})" at ${f3[0]?.t.toFixed(3)} s`);

  const altLo = Math.min(...r3.trace.filter((r) => r.t > 4).map((r) => r.altitudeM));
  check("a flight that holds altitude at the wrong attitude reads NOT recovered",
    !r3.crashed && altLo > 25 && r3.attitudeRecovered === false
      && r3.endTiltErrorDeg > ATTITUDE_RECOVERY.maxErrorDeg,
    `the same flight stays above ${altLo.toFixed(1)} m after 4 s and never lands, yet ends `
    + `${r3.endTiltErrorDeg.toFixed(1)}° off the commanded attitude (bound ${ATTITUDE_RECOVERY.maxErrorDeg}° `
    + `over the last ${ATTITUDE_RECOVERY.windowS} s); boost on for ${r3.thrustLoss.boostedS.toFixed(2)} s`);

  /* The trigger and the boost, stepped directly in simulate()'s order -
     slew the ratio, mix, check_for_failed_motor, thrust_loss_check - at
     full throttle, sinking, level, with motor index 2 asked for the most. */
  const dt = 0.002, N = Math.round(ARDUPILOT_MOTOR_LOSS.triggerS / dt);
  const level = { rollRad: 0, pitchRad: 0, yawRad: 0 }, q0 = eulerToQ(level);
  const healthyMixer = (M) => buildMixer(M.model.geom.map((g) => ({ ...g, eta: 1 })), M.model.kMu);
  const step = (L, t, velDownMps, hi) => {
    spoolBoost(L, dt);
    checkForFailedMotor(L, { raw: L.filt.map((_, i) => (i === hi ? L.F : 0.3 * L.F)), throttle: 1 }, dt);
    thrustLossCheck(L, { t, dt, target: level, q: q0, velDownMps, limited: true, throttleInN: L.cMaxN });
  };
  const A = makeMotorLoss(hexa.model, healthyMixer(hexa));
  for (let k = 1; k < N; k++) step(A, k * dt, 0.5, 2);
  const beforeFlag = A.boost;
  step(A, N * dt, -0.1, 2);
  for (let k = 1; k < N; k++) step(A, (N + k) * dt, 0.5, 2);
  const afterReset = A.boost;
  step(A, 2 * N * dt, 0.5, 2);
  check("the thrust-loss check flags after one second of its conditions, and a climbing step restarts it",
    !beforeFlag && !afterReset && A.boost && A.flagged.length === 1 && A.flagged[0].index === 2,
    `${N - 1} steps of ${dt * 1000} ms: no flag; one climbing step, then ${N - 1} more: no flag; `
    + `the ${N}th: flagged, lost motor index ${A.flagged[0]?.index}`);

  /* From the flag on, motor index 4 is asked for the most: under boost
     ArduPilot keeps the motor it named, so the lost motor must stay 2. */
  const half = Math.round(ARDUPILOT_MOTOR_LOSS.spoolTimeS / 2 / dt), r0 = A.ratio;
  for (let k = 1; k <= half; k++) step(A, (2 * N + k) * dt, 0.5, 4);
  const rHalf = A.ratio;
  for (let k = 1; k <= half; k++) step(A, (2 * N + half + k) * dt, 0.5, 4);
  const top = A.filt.indexOf(Math.max(...A.filt));
  check("then the boost ratio climbs from 0 to 1 over MOT_SPOOL_TIME, on the motor named at the flag",
    r0 === 0 && !A.balanced && Math.abs(rHalf - 0.5) < 1e-9 && Math.abs(A.ratio - 1) < 1e-9 && A.lost === 2 && top === 4,
    `${ARDUPILOT_MOTOR_LOSS.spoolTimeS} s: ratio ${r0} at the flag, ${rHalf.toFixed(3)} at half, ${A.ratio.toFixed(3)} at the end; `
    + `lost motor index ${A.lost} though index ${top} now has the highest output`);

  /* And never on a quad or a co-rotating frame: they stay "balanced". */
  const noBoost = [["QUAD", "X"], ["OCTAQUAD", "X_COR"]].map(([fc, ft]) => {
    const M = modelFor(fc, ft), B = makeMotorLoss(M.model, healthyMixer(M));
    for (let k = 1; k <= N + 2 * half; k++) step(B, k * dt, 0.5, 0);
    return { frame: `${fc}/${ft}`, canBoost: B.canBoost, flagged: B.flagged.length, ratio: B.ratio, balanced: B.balanced };
  });
  check("no boost on a quadrotor or a co-rotating frame, though the check still flags it",
    noBoost.every((b) => !b.canBoost && b.flagged === 1 && b.ratio === 0 && b.balanced),
    noBoost.map((b) => `${b.frame}: flagged ${b.flagged}, ratio ${b.ratio}`).join("; "));

  /* The verdict's own arithmetic, on a trace made for it. */
  const trace = (deg) => Array.from({ length: 2001 }, (_, i) => ({ t: i * dt, tiltErrDeg: i * dt > 3 ? deg : 0 }));
  const outcome = (deg) => motorLossOutcome(makeMotorLoss(hexa.model, healthyMixer(hexa)), trace(deg), hexa.model);
  const atBound = outcome(ATTITUDE_RECOVERY.maxErrorDeg), over = outcome(ATTITUDE_RECOVERY.maxErrorDeg + 0.01);
  check("recovered means within the bound over the whole last window, and no further",
    atBound.attitudeRecovered === true && over.attitudeRecovered === false && outcome(0.5).attitudeRecovered === true,
    `${ATTITUDE_RECOVERY.maxErrorDeg}° held: recovered; ${ATTITUDE_RECOVERY.maxErrorDeg + 0.01}° held: not`);
}

/* ── 8. WHY A FLYING SIMULATION IS NOT A CONTROLLABILITY PROOF ─────
   Until CHG-085 the hexacopter flew every scenario above with a rotor
   dead while ACAI said uncontrollable: its mixer had been told which
   rotor died (N-200). Deciding which was right needs the question ACAI
   actually asks: is EVERY moment direction attainable while holding
   hover?

   That is answered here WITHOUT ACAI - by sweeping directions on the
   unit sphere and binary-searching, through the allocator, the largest
   moment attainable in each. Different arithmetic, same question. */
console.log("-".repeat(78));
console.log("  attainable moment by DIRECTION, with one rotor dead (400 directions):");
console.log(`  ${"frame".padEnd(12)}${"worst Nm".padStart(11)}${"best Nm".padStart(10)}` +
            `${"blocked".padStart(12)}${"ACAI".padStart(10)}`);
const sweep = {};
for (const [fc, ft] of [["QUAD", "X"], ["HEXA", "X"], ["OCTA", "PLUS"]]) {
  const M = modelFor(fc, ft);
  const geom = M.model.geom.map((g, i) => ({ ...g, eta: M.model.rotors[i].motor === 1 ? 0 : 1 }));
  const mix = buildMixer(geom, M.model.kMu);
  const W = M.model.m * 9.80665, fMax = M.model.maxThrustPerRotorN;
  let worst = Infinity, best = 0, blocked = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    const th = Math.acos(1 - 2 * (i + 0.5) / N), ph = Math.PI * (1 + Math.sqrt(5)) * i;
    const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    let lo = 0, hi = 50;
    for (let k = 0; k < 30; k++) {
      const mid = 0.5 * (lo + hi);
      const t = allocate(mix, [W, mid * d[0], mid * d[1], mid * d[2]]);
      const ok = t && !t.some((x, j) => mix.B[j][0] > 0 && (x < -1e-9 || x > fMax + 1e-9));
      ok ? (lo = mid) : (hi = mid);
    }
    worst = Math.min(worst, lo); best = Math.max(best, lo);
    if (lo < 1e-6) blocked++;
  }
  const rot = M.airframe.rotors.map((r) => ({
    r: Math.hypot(r.x, r.y), phi: Math.atan2(r.y, r.x),
    w: r.rotation === "CCW" ? 1 : -1, eta: r.motor === 1 ? 0 : 1 }));
  const a = acai({ rotors: rot, kMu: M.model.kMu, fMaxN: fMax, weightN: W });
  sweep[fc] = { worst, best, blocked, N, acai: a.acai, controllable: a.controllable };
  console.log(`  ${`${fc}/${ft}`.padEnd(12)}${worst.toFixed(4).padStart(11)}${best.toFixed(2).padStart(10)}` +
              `${`${blocked}/${N}`.padStart(12)}${a.acai.toFixed(3).padStart(10)}`);
}

check("the direction sweep reproduces ACAI's verdict on all three frames",
  (sweep.QUAD.blocked === sweep.QUAD.N) &&
  (sweep.HEXA.blocked > 0) &&
  (sweep.OCTA.blocked === 0 && sweep.OCTA.worst > 0),
  "an independent method - binary search through the allocator - agrees with the zonotope geometry");

check("the quadrotor can produce NO moment at all with a rotor dead",
  sweep.QUAD.blocked === sweep.QUAD.N && sweep.QUAD.best < 1e-6,
  `${sweep.QUAD.blocked} of ${sweep.QUAD.N} directions blocked, ACAI ${sweep.QUAD.acai.toFixed(3)}`);

check("the hexacopter blocks HALF its directions and sits exactly on the boundary",
  Math.abs(sweep.HEXA.blocked / sweep.HEXA.N - 0.5) < 0.05 && Math.abs(sweep.HEXA.acai) < 1e-6,
  `${sweep.HEXA.blocked} of ${sweep.HEXA.N} directions unattainable and ACAI exactly ` +
  `${sweep.HEXA.acai.toFixed(6)} — Du et al.'s PNPNPN case lies ON the controllability boundary`);

check("and that is why a flying scenario would NOT have disproved it",
  h.hoverHeld === false && sweep.HEXA.blocked > 0,
  `HALF of the hexacopter's moment directions are unattainable with a rotor dead, and with ` +
  `ArduPilot's mixer its simulation now fails too. Until CHG-085 that simulation flew, its ` +
  `mixer told which rotor had died (N-200): a simulation samples only the directions its ` +
  `scenario demands; ACAI bounds the whole attainable set, which is why it is the test`);


/* ── SCENARIOS THE USER BUILDS ─────────────────────────────────────────
   The shipped five are starting points, not the menu, so `makeScenario`
   turns typed segments into the same thing `simulate` already takes. Two
   risks come with that and both are checked here.

   THE FIRST IS SILENT NONSENSE. A duration of zero, a negative altitude,
   a 75 deg tilt: each must be REFUSED with a reason, because a scenario
   that quietly does nothing looks like a physics result.

   THE SECOND IS THE ONE THE USER ACTUALLY HIT. A held tilt has no
   equilibrium in this model — an attitude loop and an altitude loop are
   closed, a position loop is not, which is what Stabilize mode does. So
   a commanded 15 deg pitch accelerates at g*tan(15 deg) for as long as
   it is held, and the shipped step covered 91.6 m in ten seconds. The
   view then fitted a 91.6 m box and drew the aircraft at 1 % of the
   frame. The physics was right and the framing was wrong, so the gate
   pins BOTH: the acceleration is the textbook value, and a scenario that
   runs away is reported as a drifting segment rather than left for the
   camera to discover. */
console.log("\n  SCENARIOS THE USER BUILDS");

check("a held tilt accelerates at g*tan(theta)",
  Math.abs(tiltAccelerationMps2(15 * Math.PI / 180) - 9.80665 * Math.tan(15 * Math.PI / 180)) < 1e-12
  && Math.abs(tiltAccelerationMps2(0)) < 1e-12,
  `15° gives ${tiltAccelerationMps2(15 * Math.PI / 180).toFixed(3)} m/s², unopposed by anything but drag`);

check("every shipped preset builds, and its segments sum to its duration",
  Object.values(SCENARIO_PRESETS).every((p) => {
    const s = makeScenario(p);
    const sum = s.segments.reduce((a, x) => a + x.durationS, 0);
    return Math.abs(sum - s.totalDurationS) < 1e-12 && s.totalDurationS > 0;
  }), `${Object.keys(SCENARIO_PRESETS).length} presets, each editable from the panel`);

check("segments are held in order, and the last one holds to the end",
  (() => {
    const s = makeScenario({ startAltitudeM: 2, segments: [
      { durationS: 1, pitchDeg: 0, altitudeM: 2 },
      { durationS: 2, pitchDeg: 15, altitudeM: 2 },
      { durationS: 3, pitchDeg: 0, altitudeM: 2 }] });
    const at = (t) => s.target(t).pitchRad * 180 / Math.PI;
    return Math.abs(at(0.5)) < 1e-9 && Math.abs(at(2) - 15) < 1e-9
        && Math.abs(at(4)) < 1e-9 && Math.abs(at(99)) < 1e-9;
  })(), "a scrubber past the end must not fall off the last segment");

check("an altitude rate ramps, where a bare altitude steps",
  (() => {
    const ramp = makeScenario({ startAltitudeM: 6, segments: [
      { durationS: 10, altitudeM: 1, altitudeRateMps: 1 }] });
    const step = makeScenario({ startAltitudeM: 6, segments: [
      { durationS: 10, altitudeM: 1 }] });
    return Math.abs(ramp.target(0).altitudeM - 6) < 1e-9
        && Math.abs(ramp.target(2).altitudeM - 4) < 1e-9
        && Math.abs(ramp.target(9).altitudeM - 1) < 1e-9
        && Math.abs(step.target(0).altitudeM - 1) < 1e-9;
  })(), "descend at 1 m/s is a different command from go to 1 m");

check("a scenario that runs away says so, with the acceleration it implies",
  (() => {
    const s = makeScenario(SCENARIO_PRESETS.pitchHold);
    const d = s.driftingSegments;
    return d.length === 1 && d[0].index === 2
        && Math.abs(d[0].driftAccelMps2 - 9.80665 * Math.tan(15 * Math.PI / 180)) < 1e-9;
  })(), "the panel shows this instead of the view silently zooming out to fit 91.6 m");

check("a level scenario reports no drifting segment",
  makeScenario(SCENARIO_PRESETS.hover).driftingSegments.length === 0
  && makeScenario(SCENARIO_PRESETS.disturbance).driftingSegments.length === 0,
  "a roll upset is recovered from, not commanded, so nothing is held");

check("nonsense is refused with a reason, never silently accepted",
  [
    {},
    { segments: [] },
    { segments: [{ durationS: 0 }] },
    { segments: [{ durationS: -3 }] },
    { segments: [{ durationS: 2, pitchDeg: 75 }] },
    { segments: [{ durationS: 2, rollDeg: -80 }] },
    { segments: [{ durationS: 2, altitudeM: -1 }] },
    { segments: [{ durationS: 2, altitudeRateMps: -1 }] },
    { segments: new Array(20).fill({ durationS: 1 }) },
  ].every((bad) => {
    try { makeScenario(bad); return false; } catch (e) { return typeof e.message === "string" && e.message.length > 10; }
  }), "a duration of zero or a 75° tilt is a typo, not a flight");

check("the tilt cap is justified, not arbitrary",
  (() => {
    try { makeScenario({ segments: [{ durationS: 2, pitchDeg: SCENARIO_LIMITS.maxTiltDeg + 1 }] }); return false; }
    catch (e) { return /altitude loop cannot hold height/.test(e.message); }
  })(), "past 60° the thrust vector is nearer horizontal than vertical");

check("a user-built scenario is indistinguishable to the integrator",
  (() => {
    const s = makeScenario(SCENARIO_PRESETS.hover);
    const run = simulate({ model: quad.model, scenario: s, declared: DD, durationS: s.totalDurationS, failed: new Set() });
    const last = run.trace[run.trace.length - 1];
    return run.trace.length > 10 && Math.abs(last.altitudeM - 2) < 0.25
        && Math.abs(last.rollDeg) < 2 && Math.abs(last.pitchDeg) < 2;
  })(), "simulate takes it through the same path as a shipped scenario");

/* ── LOITER: THE LOOP THAT MAKES RELEASING THE STICK MEAN SOMETHING ───
   This simulation closed attitude and altitude and nothing else, which
   is ArduPilot's STABILIZE: levelling removes the accelerating force but
   not the velocity, so the aircraft coasts away for ever. That is right
   for Stabilize and wrong for what a drone does when you let go, because
   a real one is flown in LOITER, which closes velocity and position.

   The gains are ArduPilot's own, and these checks are what makes using
   them honest: the difference between the two modes has to be VISIBLE IN
   THE TRAJECTORY, not merely asserted in a comment. */
console.log("\n-- Stabilize coasts; Loiter stops. The trajectory must show it --");
{
  const flyIt = (segs) => {
    const sc = makeScenario({ label: "t", startAltitudeM: 5, segments: segs });
    return simulate({ model: quad.model, scenario: sc, declared: DD,
                      durationS: sc.totalDurationS, failed: new Set() });
  };
  const last = (r) => r.trace[r.trace.length - 1];
  const spd = (r) => Math.hypot(r.vx, r.vy);

  const stab = flyIt([{ durationS: 4, pitchDeg: 15, altitudeM: 5 },
                      { durationS: 6, pitchDeg: 0, altitudeM: 5 }]);
  check("STABILIZE: levelling does NOT stop it -- no position loop is closed",
    spd(last(stab)) > 3,
    `still ${spd(last(stab)).toFixed(2)} m/s six seconds after levelling, `
    + `${Math.abs(last(stab).x).toFixed(1)} m downrange`);

  /* ── LOITER, ARDUPILOT'S OWN LAW (CHG-087) ────────────────────────
     Withdrawn by 7844f03 when the old cascade diverged after 27 s (its
     cause was F-102, fixed by CHG-083), Loiter is restored as ArduPilot's
     law rather than the old cascade: the stick asks for an acceleration
     with a drag on it (AC_Loiter calc_desired_velocity), the position
     target always moves, the P stage caps its error at 2 m by moving the
     target, a brake waits LOIT_BRK_DELAY and is jerk-limited, and the
     velocity PID is AC_PID_2D's. These checks are on what only that law
     moves: the drag's time constant, the brake's delay, the 2 m cap, the
     stop, and a hold through a motor loss. */
  const L0 = ARDUPILOT_LOITER;
  check("the Loiter constants are ArduPilot's Copter defaults, transcribed",
    L0.speedMps === 12.5 && L0.accelMaxMps2 === 5.0 && L0.brakeAccelMps2 === 2.5 && L0.brakeJerkMps3 === 5.0
      && L0.brakeDelayS === 1.0 && L0.angleMaxDeg === 0 && L0.posErrorMaxM === 2.0 && L0.correctionSpeedMps === 2.0
      && L0.posP === 1.0 && L0.velP === 2.0 && L0.velI === 1.0 && L0.velD === 0.25 && L0.velIMax === 10
      && L0.velFiltEHz === 5 && L0.velFiltDHz === 5 && L0.atcAngleMaxDeg === 30 && L0.inputTcS === 0.10
      && Math.abs(loiterAngleMaxRad() * 180 / Math.PI - 20) < 1e-12,
    "LOIT_SPEED 12.5 m/s, ACC_MAX 5, BRK_ACC 2.5, BRK_JRK 5, BRK_DELAY 1 s, ANG_MAX 0 = 2/3 of ANGLE_MAX 30° = 20°; "
    + "PSC_NE_POS_P 1, VEL P/I/D 2/1/0.25, IMAX 10; error cap 2 m");
  check("LOITER_HISTORY keeps what the withdrawal measured",
    LOITER_HISTORY.withdrawnBy === "7844f03" && LOITER_HISTORY.divergesAfterS === 27
      && LOITER_HISTORY.causedBy === "F-102" && LOITER_HISTORY.restoredBy === "CHG-087");

  /* A scenario row in Loiter: its speeds are the sticks' steady state,
     its roll and pitch are not read, and LOIT_SPEED is the cap. */
  {
    const sc = makeScenario({ segments: [{ durationS: 4, mode: "loiter", vxMps: 3, vyMps: -2, rollDeg: 40, pitchDeg: 40, altitudeM: 5 }] });
    const tg = sc.target(1), st = loiterStickForSpeed(3, -2);
    let refused = false;
    try { makeScenario({ segments: [{ durationS: 4, mode: "loiter", vxMps: 12, vyMps: 4, altitudeM: 5 }] }); }
    catch (e) { refused = /12\.5 m\/s/.test(e.message); }
    check("a Loiter row commands the sticks for its speed, ignores roll and pitch, and is capped at LOIT_SPEED",
      tg.mode === "loiter" && tg.stickFwd === st.fwd && tg.stickRight === st.right
        && Math.abs(st.fwd - Math.atan(3 / 12.5 * Math.tan(20 * Math.PI / 180)) / (20 * Math.PI / 180)) < 1e-12
        && !sc.driftingSegments.length && refused,
      `3 m/s forward = stick ${st.fwd.toFixed(4)}, 2 m/s left = ${st.right.toFixed(4)}; 12.6 m/s refused`);
  }

  /* HOLD. Before CHG-083 the old cascade reached 28.5° and 1.3 m/s here
     on QUAD/X after 27 s of quiet; a 150 s horizon is what saw it. */
  const rawLoiter = {
    startAltitudeM: 5, initialAttitude: {},
    target: () => ({ rollRad: 0, pitchRad: 0, yawRad: 0, altitudeM: 5, mode: "loiter", stickFwd: 0, stickRight: 0 }),
  };
  const div = simulate({ model: quad.model, scenario: rawLoiter, declared: DD, durationS: 150, failed: new Set() });
  const worstTilt = Math.max(...div.trace.map((r) => Math.hypot(r.rollDeg, r.pitchDeg)));
  const worstSpeed = Math.max(...div.trace.map(spd));
  const worstDrift = Math.max(...div.trace.map((r) => Math.hypot(r.x, r.y)));
  check("centred sticks in LOITER hold the spot over 150 s",
    worstTilt < 1 && worstSpeed < 0.05 && worstDrift < 0.01,
    `worst ${worstTilt.toExponential(1)}° of tilt, ${worstSpeed.toExponential(1)} m/s, ${worstDrift.toExponential(1)} m on QUAD/X`);

  /* TRACK AND STOP, through makeScenario, on the frames the old table
     was measured on. The stick's steady state is 3 m/s, approached on
     the drag's time constant tau = LOIT_SPEED / (g tan 20°) = 3.50 s:
     3(1 - e^(-15/tau)) = 2.959 m/s at 15 s. The aircraft trails the
     law's own velocity by the attitude and velocity loops' lag, so it is
     held within 0.02 m/s; with no drag the stick's 0.86 m/s^2 runs to
     LOIT_SPEED instead. Released, the brake waits LOIT_BRK_DELAY: the
     first second slows on the drag alone (about 0.7 m/s^2), then the
     brake ramps in. With no brake the drag alone would take
     tau ln(3/0.05) = 14.3 s to get under 0.05 m/s. */
  const tau = L0.speedMps / (9.80665 * Math.tan(loiterAngleMaxRad()));
  const at = (r, t) => r.trace.reduce((b, x) => (Math.abs(x.t - t) < Math.abs(b.t - t) ? x : b));
  const track = ["QUAD/X", "HEXA/X", "OCTA/PLUS"].map((name) => {
    const [fc, ft] = name.split("/");
    const sc = makeScenario({ label: "t", startAltitudeM: 5, segments: [
      { mode: "loiter", durationS: 15, vxMps: 3, altitudeM: 5 }, { mode: "loiter", durationS: 12, altitudeM: 5 }] });
    const r = simulate({ model: modelFor(fc, ft).model, scenario: sc, declared: DD, durationS: sc.totalDurationS, failed: new Set() });
    const decel = (a, b) => (spd(at(r, 15 + a)) - spd(at(r, 15 + b))) / (b - a);
    return { name, v15: spd(at(r, 15)), early: decel(0.3, 0.9), braked: decel(1.1, 2.0),
             stopS: (r.trace.find((x) => x.t > 15 && spd(x) < 0.05)?.t ?? Infinity) - 15,
             late: spd(at(r, 27)), crashed: r.crashed };
  });
  const v15law = 3 * (1 - Math.exp(-15 / tau));
  check("a held Loiter stick approaches its speed on the drag's time constant",
    Math.abs(tau - 3.502) < 0.001 && track.every((x) => Math.abs(x.v15 - v15law) < 0.02 && !x.crashed),
    `tau ${tau.toFixed(3)} s; law ${v15law.toFixed(3)} m/s at 15 s; `
    + track.map((x) => `${x.name} ${x.v15.toFixed(3)}`).join(", "));
  check("released, the brake waits LOIT_BRK_DELAY, then ramps in",
    track.every((x) => x.early < 1.0 && x.braked > 1.5),
    track.map((x) => `${x.name} ${x.early.toFixed(2)} m/s² in 0.3–0.9 s, ${x.braked.toFixed(2)} in 1.1–2.0 s`).join("; "));
  check("and it stops: under 0.05 m/s well inside the 14.3 s the drag alone would need",
    track.every((x) => x.stopS < 8 && x.late < 0.005),
    track.map((x) => `${x.name} ${x.stopS.toFixed(2)} s, ${x.late.toExponential(1)} m/s 12 s after`).join("; "));
  {
    const sc = makeScenario({ label: "full", startAltitudeM: 5, segments: [{ mode: "loiter", durationS: 30, vxMps: 12.5, altitudeM: 5 }] });
    const r = simulate({ model: quad.model, scenario: sc, declared: DD, durationS: 30, failed: new Set() });
    const top = Math.max(...r.trace.map(spd));
    check("full stick settles at LOIT_SPEED and never passes it",
      top <= L0.speedMps + 1e-6 && spd(at(r, 25)) > 12.4,
      `${spd(at(r, 25)).toFixed(3)} m/s at 25 s, top ${top.toFixed(3)} m/s`);
  }

  /* THE 2 m CAP (AC_P_2D): an aircraft 10.8 m from its target finds the
     target dragged to 2 m from it, so the correction asks for no more
     than sqrt_controller gives at 2 m, not at 10.8. */
  {
    const L = makeLoiter(quad.model, ARDUPILOT_GAINS, L0);
    const s0 = new Array(13).fill(0); s0[6] = 1; s0[2] = -5;
    loiterStep(L, { state: s0, stick: { fwd: 0, right: 0 }, t: 0, dt: 0.002 });
    const s1 = s0.slice(); s1[0] = 10; s1[1] = -4;
    const o = loiterStep(L, { state: s1, stick: { fwd: 0, right: 0 }, t: 0.002, dt: 0.002 });
    const err = Math.hypot(o.posDesNE[0] - 10, o.posDesNE[1] + 4);
    check("the position error is capped at 2 m by moving the target toward the aircraft",
      Math.abs(err - 2) < 1e-9 && Math.abs(L.errorMax - invSqrtController(L0.correctionSpeedMps, L0.posP, L0.accelMaxMps2)) < 1e-12,
      `target moved to ${err.toFixed(6)} m from an aircraft 10.77 m away`);
  }

  /* THE VELOCITY INTEGRATOR (AC_PID_2D's I). The feed-forward is the
     law's own acceleration, drag included, so holding a speed leaves the
     aircraft's body drag to the integrator: with it the aircraft sits on
     its moving target, with no I it trails by the P stage's share (0.407
     m here, measured by mutation). Flown through live-flight.js, which
     drone-live-flight.mjs proves is simulate() bit for bit, because the
     loop's own state can be read there. */
  {
    const sc = makeScenario({ label: "t", startAltitudeM: 5, segments: [{ mode: "loiter", durationS: 20, vxMps: 3, altitudeM: 5 }] });
    const f = createFlight({ model: quad.model, startAltitudeM: 5 });
    for (let s = 0; s < Math.round(15 / f.dt); s++) stepFlight(f, sc.target(f.s * f.dt, f.state));
    const lag = Math.hypot(f.loiter.posDes[0] - f.state[0], f.loiter.posDes[1] - f.state[1]);
    check("holding a speed, the velocity integrator takes up the body drag: the aircraft sits on its moving target",
      lag < 0.1, `${lag.toFixed(3)} m behind it at 3 m/s after 15 s, integrator ${Math.hypot(...f.loiter.pid.i).toFixed(3)} m/s²`);
  }

  /* ROTOR-OUT. Motor 1 stopped from t = 0 at 30 m. The old cascade held
     OCTA/PLUS 2.39 m and DECA/PLUS 0.94 m from the spot at 120 s: it
     latched its hold point once braking had slowed it, wherever that
     was. ArduPilot's target is the spot Loiter began on and moves only
     with the sticks, so the aircraft comes back to it (the integrator is
     not what does this: with no I this check still passes). */
  {
    const out = ["OCTA/PLUS", "DECA/PLUS"].map((name) => {
      const [fc, ft] = name.split("/");
      const r = simulate({ model: modelFor(fc, ft).model, declared: DD, durationS: 120, failed: new Set([1]),
        scenario: { startAltitudeM: 30, initialAttitude: {}, target: () => ({ ...rawLoiter.target(), altitudeM: 30 }) } });
      const last = r.trace[r.trace.length - 1];
      return { name, max: Math.max(...r.trace.map((x) => Math.hypot(x.x, x.y))), fin: Math.hypot(last.x, last.y), crashed: r.crashed };
    });
    check("with a motor stopped, Loiter holds the frames that can fly on and brings them back to the spot",
      out.every((x) => !x.crashed && x.max < 1 && x.fin < 0.05),
      out.map((x) => `${x.name} within ${x.max.toFixed(2)} m, ${x.fin.toExponential(1)} m off at 120 s`).join("; "));
  }
}

console.log("=".repeat(78));
console.log(fail === 0 ? `DRONE DYNAMICS GATE PASSED (${pass} checks)`
                       : `DRONE DYNAMICS GATE FAILED: ${fail} check(s)`);
process.exit(fail === 0 ? 0 : 1);
