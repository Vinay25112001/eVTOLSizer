/* =====================================================================
   DYNAMICS — a 6-DOF multirotor, and an honest account of its inputs
   =====================================================================
   Everything above this module is measured. This one is not, and the
   difference has to be stated before any of it is used.

   WHAT IS SOURCED:
     equations of motion   Bauersfeld & Scaramuzza, "Range, Endurance and
                           Optimal Speed Estimates for Multicopters",
                           IEEE RA-L 2022 (arXiv 2109.04741), Eqs. (1)-(3)
     control allocation    the effectiveness matrix of Du, Quan, Yang &
                           Cai, already implemented and validated in this
                           repository against their published 1.53 kg
                           hexacopter
     controller gains      ArduPilot's own shipped frame parameters,
                           Tools/Frame_params, Hexsoon EDU450, Copter
                           4.0.0 (md5 0a1e07214c11c5d8f6738fb0a39a3c45)
     rotor thrust          the measured UIUC curve, through rotor.js
     rotor geometry        ArduPilot AP_MotorsMatrix, through geometry3d.js

   WHAT IS NOT SOURCED, AND IS THEREFORE DECLARED:
     1. INERTIA. No commercial multirotor publishes an inertia tensor -
        not one of the seven in the vehicle survey. It is COMPUTED here
        from the sized design (point masses at the rotors, arms as rods,
        body as a cylinder), which is a derivation this tool owns rather
        than a figure anyone published. NASA publishes measured tensors
        for two research vehicles (GAMMA, RAVEN-SWFT) and they are the
        only check available - neither is reproducible here, because
        neither vehicle's rotor is in the measured propeller database.
     2. MOTOR TIME CONSTANT. Unsourceable. KDE publishes rotor inertia
        for two motors and nobody publishes a first-order lag. Declared.
     3. AIRFRAME DRAG COEFFICIENT. The literature archive states in
        writing that this is unusable for preliminary design: Pollet et
        al. (ICAS 2020) survey the options - 0.47 sphere, 1.05 cube, 2.05
        long body, one CFD result of 0.425 for an airframe its own author
        warns was "optimized to minimize drag" - and then simply assume
        1.0. Declared, with that provenance attached.

   SO WHAT IS THIS FOR. It answers questions about the SHAPE of a
   response - does the aircraft hold attitude, what happens to yaw when a
   rotor dies, how fast does it settle - which depend on the structure of
   the equations and only weakly on the declared numbers. It is not a
   performance prediction, and no trajectory it produces should be read
   as one.

   THE ONE RESULT THAT IS EVIDENCE. ACAI answers rotor-loss
   controllability by zonotope geometry at hover, with no time
   integration at all. This module answers it by integrating the
   equations forward with a real controller. The two share no arithmetic.
   Where they agree - and on the quadrotor they agree exactly - that is
   two independent methods reaching the same conclusion, which is worth
   more than either alone.
   ===================================================================== */
import { signedDistance, contactNormal, reflectVelocity } from "./obstacles.js";
import { packPoint } from "./flight-energy.js";
import { effectivenessMatrix, torqueToThrustRatio } from "../../engine/controlauthority.js";

export const G_NED = Object.freeze([0, 0, 9.80665]);   // z DOWN

/* ── ArduPilot's own shipped gains, transcribed ─────────────────────
   Read from Tools/Frame_params/Hexsoon-edu450.param, an ArduPilot
   release artefact, not a tuning invented here. The angle loop is P
   only; the rate loop is PID. Acceleration limits are published in
   centidegrees/s^2 and converted once, here. */
export const ARDUPILOT_GAINS = Object.freeze({
  source: "ArduPilot Tools/Frame_params, Hexsoon EDU450, Copter 4.0.0",
  md5: "0a1e07214c11c5d8f6738fb0a39a3c45",
  angP: Object.freeze({ roll: 11, pitch: 11, yaw: 7.2 }),        // ATC_ANG_*_P
  rate: Object.freeze({
    roll: { p: 0.17, i: 0.17, d: 0.00602 },                      // ATC_RAT_RLL_*
    pitch: { p: 0.17, i: 0.17, d: 0.00602 },
    yaw: { p: 0.6, i: 0.06, d: 0 },
  }),
  accelMaxRadS2: Object.freeze({                                 // ATC_ACC_*_MAX, cdeg/s^2
    roll: 700 * 0.01 * Math.PI / 180 * 100,  // @formula FORMULA-STAB-001
    pitch: 700 * 0.01 * Math.PI / 180 * 100,  // @formula FORMULA-STAB-002
    yaw: 120 * 0.01 * Math.PI / 180 * 100,  // @formula FORMULA-STAB-003
  }),
  note: "These gains were tuned by ArduPilot for a 450-class quadrotor. Applying "
      + "them to a different airframe is what a real operator would then re-tune; "
      + "they are used unmodified here so the controller is a published one.",
});

/* Inputs with no published source. Exposed so a UI can render them as
   declared, with their provenance, rather than as anonymous numbers. */
export const DECLARED_DYNAMICS_INPUTS = Object.freeze([
  Object.freeze({
    key: "motorTimeConstantS", units: "s", typical: 0.05,
    what: "First-order lag from commanded to actual rotor speed.",
    whyDeclared: "Unsourceable. Of 24 catalogue motors only KDE publishes rotor "
      + "inertia, and for 2 of its 4 entries; no vendor publishes a time constant. "
      + "A lag could be derived from rotor inertia, Kt and torque, but that "
      + "derivation would be this tool's, not a citation.",
  }),
  Object.freeze({
    key: "bodyDragCoefficient", units: "-", typical: 1.0,
    what: "Parasite drag coefficient of the airframe, on its reference area.",
    whyDeclared: "The literature archive declares this unusable for preliminary "
      + "design in writing. Pollet et al. (ICAS 2020) list 0.47 for a sphere, 1.05 "
      + "for a cube, 2.05 for a long body, and one CFD value of 0.425 for an "
      + "airframe they warn 'has been optimized to minimize drag ... which is not "
      + "the case for most multicopter designs' - then assume 1.0 themselves.",
  }),
  Object.freeze({
    key: "bodyReferenceAreaM2", units: "m^2", typical: null,
    what: "Frontal reference area the drag coefficient acts on.",
    whyDeclared: "Pollet et al. give a scaling law (S ~ M^(2/3)) but no absolute "
      + "value for an arbitrary airframe. Defaulted here from the body radius, "
      + "which is itself declared.",
  }),
]);

/* ── QUATERNION AND VECTOR HELPERS ──────────────────────────────────
   Quaternion is [w, x, y, z], body -> world. */
const qNorm = (q) => { const n = Math.hypot(...q); return q.map((x) => x / n); };
const qMul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
/* Rotate a body vector into world. */
export function qRotate(q, v) {
  const [w, x, y, z] = q;
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];  // @formula FORMULA-STAB-004
  return [
    v[0] + w * t[0] + (y * t[2] - z * t[1]),
    v[1] + w * t[1] + (z * t[0] - x * t[2]),
    v[2] + w * t[2] + (x * t[1] - y * t[0]),
  ];
}
export function qConj(q) { return [q[0], -q[1], -q[2], -q[3]]; }
export function qToEuler(q) {
  const [w, x, y, z] = q;
  const sinp = 2 * (w * y - z * x);  // @formula FORMULA-STAB-005
  return {
    rollRad: Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)),  // @formula FORMULA-STAB-006
    pitchRad: Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp),  // @formula FORMULA-STAB-007
    yawRad: Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)),  // @formula FORMULA-STAB-008
  };
}
export function eulerToQ({ rollRad = 0, pitchRad = 0, yawRad = 0 }) {
  const cr = Math.cos(rollRad / 2), sr = Math.sin(rollRad / 2);  // @formula FORMULA-STAB-009
  const cp = Math.cos(pitchRad / 2), sp = Math.sin(pitchRad / 2);  // @formula FORMULA-STAB-010
  const cy = Math.cos(yawRad / 2), sy = Math.sin(yawRad / 2);  // @formula FORMULA-STAB-011
  return qNorm([cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy,  // @formula FORMULA-STAB-012
                cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]);
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];  // @formula FORMULA-STAB-013
const matVec = (M, v) => M.map((row) => row.reduce((s, x, i) => s + x * v[i], 0));

/* ── INERTIA, COMPUTED FROM THE SIZED DESIGN ────────────────────────
   Point masses at the rotors, arms as uniform rods from the centre, and
   the body as a uniform cylinder. This is a DERIVATION, not a published
   figure, and the result says so.

   THE KNOWN UNDER-ESTIMATE: battery and payload are placed at the body
   centre, where they contribute only their own small self-inertia. A
   real pack has extent. The eVTOL side of this repository records the
   same caveat for the same reason, and a lumped-centroid attempt there
   came out about 40x low on one axis. Treat this tensor as a floor. */
export function inertiaFromDesign({ rotors, rotorMassKg, armMassKg, bodyMassKg, bodyRadiusM }) {
  let Ixx = 0, Iyy = 0, Izz = 0, Ixz = 0;
  for (const r of rotors) {
    Ixx += rotorMassKg * (r.y * r.y + r.z * r.z);
    Iyy += rotorMassKg * (r.x * r.x + r.z * r.z);
    Izz += rotorMassKg * (r.x * r.x + r.y * r.y);
    Ixz -= rotorMassKg * r.x * r.z;
  }
  /* Arms: a uniform rod from the origin to each distinct arm tip. About
     an axis through one end, a rod of mass m and length L has m L^2 / 3. */
  const armTips = [...new Map(rotors.map((r) => [`${r.x.toFixed(6)},${r.y.toFixed(6)}`, r])).values()];
  const perArm = armTips.length ? armMassKg / armTips.length : 0;
  for (const t of armTips) {
    const L2 = t.x * t.x + t.y * t.y;  // @formula FORMULA-STAB-014
    const c = perArm * L2 / 3;  // @formula FORMULA-STAB-015
    /* The rod lies in the x-y plane, so it adds to the axes perpendicular
       to its own direction and fully to z. */
    Ixx += c * (t.y * t.y) / (L2 || 1);
    Iyy += c * (t.x * t.x) / (L2 || 1);
    Izz += c;
  }
  /* Body as a uniform solid cylinder of radius a, height 2a/3. */
  const a = bodyRadiusM, h = (2 * a) / 3;  // @formula FORMULA-STAB-016
  Ixx += bodyMassKg * (3 * a * a + h * h) / 12;
  Iyy += bodyMassKg * (3 * a * a + h * h) / 12;
  Izz += bodyMassKg * a * a / 2;
  return {
    J: [[Ixx, 0, Ixz], [0, Iyy, 0], [Ixz, 0, Izz]],
    Ixx, Iyy, Izz, Ixz,
    isDerived: true,
    derivation: "point masses at the rotors, arms as uniform rods about one end, "
      + "body as a uniform cylinder",
    caveat: "Battery and payload sit at the body centre and contribute only their own "
      + "self-inertia. A real pack has extent, so this tensor is a FLOOR. No commercial "
      + "multirotor in the survey publishes a measured tensor to check it against.",
  };
}

function invert3(M) {
  const [a, b, c] = M[0], [d, e, f] = M[1], [g, h, i] = M[2];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);  // @formula FORMULA-STAB-017
  if (Math.abs(det) < 1e-18) throw new Error("dynamics: inertia tensor is singular");
  return [
    [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

/* ── THE MIXER ──────────────────────────────────────────────────────
   Desired [collective thrust, Mx, My, Mz] to per-rotor thrusts, by the
   Moore-Penrose pseudo-inverse of Du et al.'s effectiveness matrix. The
   SAME matrix ACAI uses, so the two analyses cannot silently disagree
   about what the airframe can do. */
export function buildMixer(rotorGeom, kMu) {
  const B = effectivenessMatrix(rotorGeom, kMu);   // row per rotor, col [T, Mx, My, Mz]
  const m = B.length;
  /* Normal equations for the least-norm solution: f = B (B^T B)^-1 u. */
  const BtB = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) =>
    B.reduce((s, row) => s + row[i] * row[j], 0)));
  return { B, BtB, rotors: m };
}

function solve4(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 4; c++) {
    let piv = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;      // rank deficient
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];  // @formula FORMULA-STAB-018
      for (let k = c; k <= 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [0, 1, 2, 3].map((i) => M[i][4] / M[i][i]);
}

/* Per-rotor thrust demands for a wrench.

   Returns null when all four axes cannot be spanned - a quadrotor that
   has lost a rotor has three inputs and cannot span four axes, exactly
   the structural result ACAI reports.

   WHAT A REAL AUTOPILOT DOES THEN, and what this models. It does not cut
   the motors. It keeps flying with what it has and loses the axis it
   cannot hold. `allocateDegraded` therefore drops axes from the END of
   the wrench - yaw first, then pitch - until the reduced problem is
   solvable, and reports which axes it gave up.

   This matters for what the simulation shows. Cutting all motors makes a
   failed quadrotor fall flat and level, which is not what happens. Giving
   up yaw makes it hold roll and pitch while spinning up uncontrollably,
   which is what happens, and which is the same conclusion ACAI reaches
   by a completely different route. */
export function allocate(mixer, wrench) {
  const y = solve4(mixer.BtB, wrench);
  if (!y) return null;
  return mixer.B.map((row) => row.reduce((s, x, i) => s + x * y[i], 0));
}

/* Rank is not the only way an allocation can fail, and it is not the
   interesting way.

   A ROTOR CANNOT PULL, AND IT HAS A CEILING. Every thrust lies in
   [0, fMax], and a mixer can be full rank while its solution asks a
   rotor for negative lift. Du, Quan, Yang & Cai's central result is
   exactly this: "a hexacopter is uncontrollable when one rotor fails,
   even though the hexacopter is over-actuated and its controllability
   matrix is row full rank". ACAI measures it as the radius of the
   largest sphere that fits inside the ATTAINABLE set those limits bound.

   WHAT GIVES WAY, AND IN WHAT ORDER, is ArduPilot's (N-199, CHG-082):
   yaw is cut back first; then the THROTTLE moves - raised at a low
   collective, lowered at the ceiling - to keep roll and pitch; and only
   if they still do not fit are roll, pitch and yaw scaled together.
   `mixAttitudeFirst`, at the end of this file, is that order. This
   allocator used to do the opposite: hold the collective and give up
   attitude. An axis is DROPPED only when the mixer cannot span it, a
   rank loss, or holding it would need a rotor to pull; saturation only
   ever scales, as on ArduPilot, which drops no axis. `opts.hoverN`,
   the hover weight, lets the collective rise above a low demand as
   ArduPilot's throttle_avg_max allows; without it the collective is
   never raised. `simulate` and the live flight pass it. `momentScale`
   is the roll and pitch share delivered, `yawScale` the yaw's. */
export function allocateDegraded(mixer, wrench, fMaxN = Infinity, opts = {}) {
  const AXIS = ["thrust", "roll", "pitch", "yaw"];
  const fullRank = mixColumns(mixer, 4) !== null;
  /* Keep every axis it can: all four, then without yaw, then without
     pitch, then thrust alone - the order a rank failure drops them in. */
  for (let keep = 4; keep >= 1; keep--) {
    const r = mixAttitudeFirst(mixer, wrench, fMaxN, keep, opts.hoverN, opts.boost);
    if (!r) continue;
    const met = keep === 4 && r.momentScale * r.yawScale >= 0.999;
    return { ...r, axesDropped: AXIS.slice(keep), degraded: keep < 4 || r.saturated,
             momentScale: keep > 1 ? r.momentScale : 0, yawScale: keep === 4 ? r.yawScale : 0,
             fullRankButUnattainable: fullRank && !met };
  }
  /* No live rotor can lift: there is nothing to allocate. */
  return { thrusts: mixer.B.map(() => 0), axesDropped: AXIS, degraded: true, saturated: true,
           momentScale: 0, yawScale: 0, collectiveN: 0, collectiveSaturated: wrench[0] > 0,
           collectiveRaised: false, fullRankButUnattainable: fullRank };
}

/* Least-norm thrust per unit of each kept axis (the first `keep` of
   [T, Mx, My, Mz]), or null when the kept axes cannot be spanned. The
   allocation is linear in the wrench, so these columns ARE the mixer:
   column 0 is ArduPilot's throttle factor, columns 1 to 3 its roll,
   pitch and yaw factors, up to scale. `direct` is the plain least-norm
   solution for the whole kept wrench, solved the way it always was, so a
   demand that needs nothing moved comes back bit for bit as before. */
function mixColumns(mixer, keep, wrench) {
  const idx = [...Array(keep).keys()];
  const A = idx.map((i) => idx.map((j) => mixer.BtB[i][j]));
  const thrustsFor = (b) => {
    const y = keep === 4 ? solve4(A, b) : solveN(A, b);
    return y && mixer.B.map((row) => idx.reduce((s, j, k) => s + row[j] * y[k], 0));
  };
  const cols = [];
  for (const j of idx) {
    const col = thrustsFor(idx.map((i) => (i === j ? 1 : 0)));
    if (!col) return null;
    cols.push(col);
  }
  return { cols, direct: wrench ? thrustsFor(idx.map((i) => wrench[i])) : null };
}

function solveN(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];  // @formula FORMULA-STAB-023
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [...Array(n).keys()].map((i) => M[i][n] / M[i][i]);
}

/* ── THE CONTROLLER ─────────────────────────────────────────────────
   ArduPilot's cascade: angle error -> rate demand (sqrt_controller), rate
   error -> normalised command (PID) -> N m by its mixer factors (CHG-083). */
/* ── LOITER: ARDUPILOT'S OWN LAW (CHG-087) ──────────────────────────
   In STABILIZE, levelling the aircraft removes the accelerating force but
   not the velocity already built up: it keeps going, because nothing is
   asked to stop it. A drone flown by hand is normally in LOITER, which
   closes velocity and position, so letting go of the stick brakes it to a
   stop and holds the spot.

   WHAT IS IMPLEMENTED IS ARDUPILOT'S LAW, read from its source (master
   branch, December 2026; ArduPilot is GPLv3, so what follows is a
   description of the behaviour, written here, not its code):

   1. THE STICK ASKS FOR AN ACCELERATION, NOT A SPEED (mode_loiter.cpp
      run, control.cpp rc_input_to_roll_pitch_rad). Each stick axis is a
      lean angle, linear in the stick, up to the Loiter angle limit: LOIT_
      ANG_MAX, whose default 0 means two thirds of the lean limit, so 20 deg
      at ANGLE_MAX 30 deg. The pair is limited as a vector in tan space to
      the altitude-hold lean limit, and the lean is an acceleration
      a = g tan(lean) (AC_Loiter.cpp set_pilot_desired_acceleration_rad).

   2. THE ACCELERATION IS INTEGRATED THROUGH A PREDICTED ATTITUDE. The
      lean the aircraft will actually reach is predicted with the
      attitude controller's own command model (AC_AttitudeControl.cpp
      command_model_rate_predictor: a jerk-limited second-order shaping
      with time constant ATC_INPUT_TC 0.10 s), and the acceleration of
      that PREDICTED lean is what becomes velocity.

   3. A LINEAR DRAG MAKES FULL STICK MEAN LOIT_SPEED (AC_Loiter.cpp
      calc_desired_velocity). Each step the desired velocity loses
      drag = a_max |v| / LOIT_SPEED_MS, with a_max = g tan(20 deg), so a
      held stick settles where the two balance: full stick at 12.5 m/s,
      and a smaller stick at a proportionally smaller speed.

   4. LET GO AND IT BRAKES, AFTER A SECOND. With the stick centred for
      longer than LOIT_BRK_DELAY (1 s) a braking deceleration is added:
      sqrt_controller on the speed (gain half PSC_NE_VEL_P, jerk
      LOIT_BRK_JRK_M 5 m/s^3), at most LOIT_BRK_ACC_M 2.5 m/s^2, itself
      slewed at 5 m/s^3. The delay is real behaviour: a pilot feathering
      the stick is not fought.

   5. THE POSITION TARGET MOVES WITH THE DESIRED VELOCITY, ALWAYS. It is
      integrated every step (p += v dt), not latched once stopped, and
      the position loop runs throughout (AC_PosControl.cpp
      NE_update_controller): a P stage of 1.0 /s whose error is capped at
      2 m by moving the TARGET toward the aircraft (AC_P_2D.cpp), plus the
      desired velocity; a velocity PID (P 2.0, I 1.0, D 0.25, IMAX 10
      m/s^2, error and derivative filtered at 5 Hz, D on the filtered
      error, AC_PID_2D.cpp); plus the pilot's acceleration as feed-forward,
      less the brake. The sum is limited to g tan(min(altitude-hold lean
      limit, ANGLE_MAX)) with cross-track priority (control.cpp
      limit_accel_xy) and converted to lean angles with ArduPilot's
      formula: pitch = atan(-a_fwd/g), roll = atan(a_right cos(pitch)/g).

   6. ONE RATE. Position, velocity and attitude run in the same call
      (mode_loiter.cpp run), at the main loop rate, 400 Hz for Copter
      (AP_Scheduler.cpp); here at the integration step, 500 Hz.

   The ALTITUDE-HOLD LEAN LIMIT is ArduPilot's too (AC_AttitudeControl_
   Multi.cpp update_althold_lean_angle_max): cos(lean) = throttle /
   (0.8 x full throttle), filtered with a 1 s time constant, never under
   10 deg. It is what stops a heavy or crippled aircraft leaning so far it
   cannot hold height.

   WHAT IS NOT ARDUPILOT, AND SAYS SO
   - The attitude loop under it (controllerStep) does not shape its
     target through ATC_INPUT_TC; ArduPilot's does. The predictor above
     follows ArduPilot, so the prediction and this simulation's attitude
     response differ by that shaping.
   - The altitude loop is this simulation's own, not AC_PosControl's Z.
   - There is no EKF: position and velocity are the true state, and the
     EKF ground-speed limit is absent (infinite).
   - calc_lowpass_alpha_dt was not read; the filter coefficient used is
     dt / (dt + 1 / (2 pi f)), the first-order form.
   - Coordinated turns (LOIT_OPTIONS bit 0) and avoidance are off, as by
     default. */
export const ARDUPILOT_LOITER = Object.freeze({
  source: "ArduPilot master (read 2026-12-21): AC_Loiter.cpp, AC_PosControl.cpp/.h, AC_P_2D.cpp, "
        + "AC_PID_2D.cpp, AC_AttitudeControl.cpp/.h, AC_AttitudeControl_Multi.cpp, AP_Math/control.cpp, "
        + "ArduCopter/mode_loiter.cpp; Copter defaults",
  /* AC_Loiter (LOIT_*) */
  speedMps: 12.5,             // LOIT_SPEED_MS
  speedMinMps: 0.2,           // LOITER_SPEED_MIN_MS: floor on the speed limit
  accelMaxMps2: 5.0,          // LOIT_ACC_MAX_M: the position correction's acceleration limit
  brakeAccelMps2: 2.5,        // LOIT_BRK_ACC_M
  brakeJerkMps3: 5.0,         // LOIT_BRK_JRK_M
  brakeDelayS: 1.0,           // LOIT_BRK_DELAY
  angleMaxDeg: 0,             // LOIT_ANG_MAX: 0 = two thirds of the lean limit
  correctionSpeedMps: 2.0,    // passed to NE_set_correction_speed_accel_m by init_target
  posErrorMaxM: 2.0,          // LOITER_POS_CORRECTION_MAX_M
  /* AC_PosControl, horizontal (PSC_NE_*), Copter branch */
  posP: 1.0,                  // PSC_NE_POS_P
  velP: 2.0, velI: 1.0, velD: 0.25,          // PSC_NE_VEL_P / I / D
  velIMax: 10.0,              // PSC_NE_VEL_IMAX, m/s^2
  velFiltEHz: 5.0, velFiltDHz: 5.0,          // PSC_NE_VEL_FLTE / FLTD
  velFF: 0,                   // PSC_NE_VEL_FF (constructor default)
  pscAngleMaxDeg: 0,          // PSC_ANGLE_MAX: 0 = ANGLE_MAX
  pscSpeedNeMps: 5.0,         // POSCONTROL_SPEED_MS: what limit_accel_xy normalises the velocity by
  limitAccelMinRef: 0.25,     // LIMIT_ACCEL_XY_MIN_REF
  relaxTcS: 0.16,             // POSCONTROL_RELAX_TC
  /* AC_AttitudeControl (ATC_*); the Hexsoon EDU450 file sets none of these */
  atcAngleMaxDeg: 30,         // ANGLE_MAX
  inputTcS: 0.10,             // ATC_INPUT_TC
  rateMaxDegS: 0,             // ATC_RATE_R_MAX / P_MAX: 0 = no limit
  angleLimitThrottleMax: 0.8, // AC_ATTITUDE_CONTROL_ANGLE_LIMIT_THROTTLE_MAX
  angleLimitTcS: 1.0,         // ATC_ANG_LIM_TC
  angleLimitMinDeg: 10,       // AC_ATTITUDE_CONTROL_ANGLE_LIMIT_MIN
});

/* RETIRED, NEVER CALLED: the cascade Loiter was before CHG-087, a velocity
   target set by the stick, a hold point latched once braking had slowed the
   aircraft, and a fixed braking rate (LOITER_HISTORY, at the end of this
   file, records what it did). It stays, unchanged, because the Formula
   Register pins its lines (FORMULA-STAB-024..047, and 071..075 in a block
   of simulate that never runs), and removing them is a register rebuild,
   which CHG-012 also left to the register's holder. The law above is
   implemented at the end of this file, after the last registered line,
   where adding it moved none. */
function retiredLoiterStep(state, { vel, target, pos, dt, cfg }) {
  const stopping = Math.hypot(target[0] ?? 0, target[1] ?? 0) < 1e-9;  // @formula FORMULA-STAB-024
  state.idleS = stopping ? (state.idleS ?? 0) + dt : 0;  // @formula FORMULA-STAB-025
  const braking = stopping && state.idleS >= cfg.brakeDelayS;
  if (stopping && !braking) {
    state.hold = null;
    return { ax: 0, ay: 0, braking: false, coasting: true, holding: false };
  }

  /* POSITION HOLD closes the outer-most loop. Once braking has brought
     the aircraft below ArduPilot's own minimum loiter speed the spot is
     LATCHED, and from then on the velocity target comes from the
     position error rather than being zero — which is what stops it
     sliding away on the residual and makes "release and it hovers"
     literally true rather than approximately true. */
  let tx = target[0] ?? 0, ty = target[1] ?? 0;
  const speed = Math.hypot(vel[0], vel[1]);  // @formula FORMULA-STAB-026
  if (braking && pos) {
    if (!state.hold && speed < cfg.minSpeedMps) state.hold = [pos[0], pos[1]];
    if (state.hold) {
      tx = cfg.posP * (state.hold[0] - pos[0]);  // @formula FORMULA-STAB-027
      ty = cfg.posP * (state.hold[1] - pos[1]);  // @formula FORMULA-STAB-028
      const tm = Math.hypot(tx, ty);  // @formula FORMULA-STAB-029
      if (tm > cfg.maxSpeedMps) { tx *= cfg.maxSpeedMps / tm; ty *= cfg.maxSpeedMps / tm; }
    }
  } else if (!stopping) {
    state.hold = null;
  }

  const ex = tx - vel[0], ey = ty - vel[1];  // @formula FORMULA-STAB-030

  /* DERIVATIVE ON THE MEASUREMENT, NOT THE ERROR. The position-hold
     latch steps the velocity target the instant it engages, and a
     derivative taken on the error turns that step into a spike — the
     classic derivative kick. Differentiating the measured velocity
     instead gives the same damping with no response to a target change.
     Low-pass filtered at FLTD, as ArduPilot does, because an unfiltered
     derivative of a sampled velocity is mostly noise. */
  const rc = 1 / (2 * Math.PI * cfg.velFiltHz);  // @formula FORMULA-STAB-031
  const a = dt / (dt + rc);  // @formula FORMULA-STAB-032
  const dvx = (vel[0] - (state.lastVx ?? vel[0])) / dt;  // @formula FORMULA-STAB-033
  const dvy = (vel[1] - (state.lastVy ?? vel[1])) / dt;  // @formula FORMULA-STAB-034
  state.dEx = (state.dEx ?? 0) + a * (-dvx - (state.dEx ?? 0));  // @formula FORMULA-STAB-035
  state.dEy = (state.dEy ?? 0) + a * (-dvy - (state.dEy ?? 0));  // @formula FORMULA-STAB-036
  state.lastVx = vel[0]; state.lastVy = vel[1];

  const cap = braking ? cfg.brakeAccelMps2 : cfg.maxAccelMps2;

  /* CONDITIONAL INTEGRATION. The acceleration is capped, so while the
     loop is saturated the integrator is accumulating error it cannot
     act on; releasing it later is an overshoot that has nothing to do
     with the aircraft. Integrating only while unsaturated is the
     standard remedy and costs no gain anybody has to invent — without
     it this loop held position to 2.7 m and plus or minus 1.9 m/s. */
  const pdx = cfg.velP * ex + cfg.velD * state.dEx;  // @formula FORMULA-STAB-037
  const pdy = cfg.velP * ey + cfg.velD * state.dEy;  // @formula FORMULA-STAB-038
  if (Math.hypot(pdx, pdy) < cap) {  // @formula FORMULA-STAB-039
    state.iEx = Math.max(-cfg.velIMax, Math.min(cfg.velIMax, (state.iEx ?? 0) + ex * dt));  // @formula FORMULA-STAB-040
    state.iEy = Math.max(-cfg.velIMax, Math.min(cfg.velIMax, (state.iEy ?? 0) + ey * dt));  // @formula FORMULA-STAB-041
  }

  let ax = pdx + cfg.velI * (state.iEx ?? 0);  // @formula FORMULA-STAB-042
  let ay = pdy + cfg.velI * (state.iEy ?? 0);  // @formula FORMULA-STAB-043

  const mag = Math.hypot(ax, ay);  // @formula FORMULA-STAB-044
  if (mag > cap && mag > 0) { ax *= cap / mag; ay *= cap / mag; }

  const jmax = cfg.brakeJerkMps3 * dt;  // @formula FORMULA-STAB-045
  const dax = ax - (state.ax ?? 0), day = ay - (state.ay ?? 0);  // @formula FORMULA-STAB-046
  const dmag = Math.hypot(dax, day);  // @formula FORMULA-STAB-047
  if (dmag > jmax && dmag > 0) { ax = (state.ax ?? 0) + dax * jmax / dmag; ay = (state.ay ?? 0) + day * jmax / dmag; }
  state.ax = ax; state.ay = ay;
  return { ax, ay, braking, coasting: false, holding: !!state.hold };
}

/* A horizontal acceleration expressed as the lean angle that produces
   it. The exact inverse of tiltAccelerationMps2. */
export function leanForAccel(aMps2, maxTiltRad = 45 * Math.PI / 180) {  // @formula FORMULA-STAB-048
  const th = Math.atan(Math.abs(aMps2) / 9.80665);  // @formula FORMULA-STAB-049
  return Math.sign(aMps2) * Math.min(th, maxTiltRad);  // @formula FORMULA-STAB-050
}

export function makeController(gains = ARDUPILOT_GAINS, authorityNm = null) {
  if (!(authorityNm?.length === 3 && authorityNm.every((k) => k > 0))) throw new Error(AUTHORITY_REQUIRED);
  return { iTerm: [0, 0, 0], lastErr: [0, 0, 0], limit: [false, false, false], gains, authorityNm }; }

export function controllerStep(ctl, { attitude, rates, target, dt }) {
  const e = qToEuler(attitude);
  const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));  // @formula FORMULA-STAB-051
  const angErr = [
    wrap((target.rollRad ?? 0) - e.rollRad),
    wrap((target.pitchRad ?? 0) - e.pitchRad),
    wrap((target.yawRad ?? 0) - e.yawRad),
  ];
  const g = ctl.gains;
  const angP = [g.angP.roll, g.angP.pitch, g.angP.yaw];
  const accMax = [g.accelMaxRadS2.roll, g.accelMaxRadS2.pitch, g.accelMaxRadS2.yaw];
  /* The angle loop is ArduPilot's sqrt_controller on HALF the published
     acceleration limit, clamped to AC_AttitudeControl's range (F-102). */
  const rateDes = angErr.map((x, i) => sqrtController(x, angP[i], angleLoopAccelRadS2(accMax[i], i), dt));
  /* AC_PID: P + I + D, a NORMALISED command, not N m (F-102). The I term is
     capped at IMAX and held while the mixer limits the axis (N-201). */
  const rateErr = [0, 1, 2].map((i) => rateDes[i] - rates[i]);
  const k = [g.rate.roll, g.rate.pitch, g.rate.yaw];
  const command = [0, 1, 2].map((i) => {
    ctl.iTerm[i] = rateIntegrator(ctl.iTerm[i], rateErr[i], k[i].i, dt, ctl.limit[i], ARDUPILOT_RATE_LOOP.imax[i]);
    const d = dt > 0 ? (rateErr[i] - ctl.lastErr[i]) / dt : 0;  // @formula FORMULA-STAB-055
    return k[i].p * rateErr[i] + ctl.iTerm[i] + k[i].d * d;  // @formula FORMULA-STAB-056
  });
  ctl.lastErr = rateErr;
  return { command, moment: command.map((u, i) => u * ctl.authorityNm[i]), rateDes, angErr };
}

/* ── THE EQUATIONS OF MOTION ────────────────────────────────────────
   Bauersfeld & Scaramuzza Eqs. (1)-(3), verbatim in structure:

     p_dot = v
     q_dot = q (x) omega / 2
     v_dot = (1/m) q (x) (f_prop + f_body) + g
     omega_dot = J^-1 (tau_prop - omega x J omega)
     f_prop = SUM f_i,  tau_prop = SUM tau_i + r_i x f_i
     f_body = -0.5 c_body |A . v_rel| v_rel                          */
export function derivative(state, model, thrusts) {
  const { m, Jinv, J, rotors, kMu, cBody, areaM2, rho } = model;
  const [px, py, pz, vx, vy, vz, qw, qx, qy, qz, wx, wy, wz] = state;
  const q = [qw, qx, qy, qz], w = [wx, wy, wz];

  /* Rotor forces act along body -z (thrust up in a z-down frame). */
  let fz = 0;
  const tau = [0, 0, 0];
  for (let i = 0; i < rotors.length; i++) {
    const T = Math.max(0, thrusts[i] ?? 0);
    fz -= T;
    const r = rotors[i];
    const f = [0, 0, -T];
    const mArm = cross([r.x, r.y, r.z], f);
    tau[0] += mArm[0]; tau[1] += mArm[1]; tau[2] += mArm[2];
    /* Reaction torque about z, sign from the rotor's own spin. Du et
       al.'s convention: w = +1 anticlockwise. */
    tau[2] += (r.w ?? 0) * kMu * T;
  }

  /* Airframe drag, in the body frame, opposing the relative airspeed. */
  const vWorld = [vx, vy, vz];
  const vBody = qRotate(qConj(q), vWorld);
  const drag = vBody.map((c) => -0.5 * rho * cBody * areaM2 * Math.abs(c) * c);
  const fBody = [drag[0], drag[1], fz + drag[2]];  // @formula FORMULA-STAB-057

  const aWorld = qRotate(q, fBody).map((c, i) => c / m + G_NED[i]);
  const qd = qMul(q, [0, w[0], w[1], w[2]]).map((c) => 0.5 * c);
  const Jw = matVec(J, w);
  const wd = matVec(Jinv, [tau[0] - cross(w, Jw)[0], tau[1] - cross(w, Jw)[1], tau[2] - cross(w, Jw)[2]]);  // @formula FORMULA-STAB-058

  return [vx, vy, vz, aWorld[0], aWorld[1], aWorld[2], qd[0], qd[1], qd[2], qd[3], wd[0], wd[1], wd[2]];
}

/* Classical RK4. Fixed step, because a variable-step integrator would
   make the trace's time base depend on the solver rather than on the
   request. */
export function rk4(state, model, thrusts, dt) {
  const add = (s, k, f) => s.map((x, i) => x + f * k[i]);
  const k1 = derivative(state, model, thrusts);
  const k2 = derivative(add(state, k1, dt / 2), model, thrusts);  // @formula FORMULA-STAB-059
  const k3 = derivative(add(state, k2, dt / 2), model, thrusts);  // @formula FORMULA-STAB-060
  const k4 = derivative(add(state, k3, dt), model, thrusts);
  const out = state.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  const q = qNorm([out[6], out[7], out[8], out[9]]);
  out[6] = q[0]; out[7] = q[1]; out[8] = q[2]; out[9] = q[3];
  return out;
}

/* Build the simulation model from a converged sizing result and an
   airframe. Every unsourceable quantity must be passed in. */
export function buildModel({ sizing, airframe, declared }) {
  for (const d of DECLARED_DYNAMICS_INPUTS)
    if (d.key !== "bodyReferenceAreaM2" && !(declared?.[d.key] > 0))
      throw new Error(`dynamics: ${d.key} must be declared — ${d.whyDeclared.slice(0, 80)}`);

  const mass = sizing.massKg;
  const unit = sizing.massBreakdown.perUnit.totalKg;
  const inertia = inertiaFromDesign({
    rotors: airframe.rotors,
    rotorMassKg: unit,
    armMassKg: sizing.massBreakdown.structureKg * 0.6,
    bodyMassKg: mass - unit * airframe.rotors.length - sizing.massBreakdown.structureKg * 0.6,
    bodyRadiusM: airframe.bodyRadiusM,
  });
  const kMu = torqueToThrustRatio({
    thrustPerRotorN: sizing.hover.thrustPerRotorN,
    R_m: airframe.propRadiusM,
    tipSpeed_ms: (sizing.hover.rpm * 2 * Math.PI / 60) * airframe.propRadiusM,  // @formula FORMULA-STAB-061
    FM: sizing.hover.figureOfMerit,
    rho: sizing.rho,
  });
  if (kMu == null) throw new Error("dynamics: torque-to-thrust ratio could not be computed");

  const rotors = airframe.rotors.map((r) => ({
    x: r.x, y: r.y, z: r.z, w: r.rotation === "CCW" ? 1 : -1, motor: r.motor,
  }));
  const geom = airframe.rotors.map((r) => ({
    r: Math.hypot(r.x, r.y), phi: Math.atan2(r.y, r.x),  // @formula FORMULA-STAB-062
    w: r.rotation === "CCW" ? 1 : -1, eta: 1,
  }));
  const areaM2 = declared.bodyReferenceAreaM2 ?? Math.PI * airframe.bodyRadiusM * airframe.bodyRadiusM;  // @formula FORMULA-STAB-063

  return {
    m: mass, J: inertia.J, Jinv: invert3(inertia.J), inertia,
    /* The rotor-tip envelope, for contact. A multirotor strikes
       things with its blades, not its hub. */
    envelopeRadiusM: airframe.spanM / 2,
    rotors, geom, kMu, rho: sizing.rho, frameType: airframe.frameType ?? null,
    cBody: declared.bodyDragCoefficient, areaM2,
    motorTauS: declared.motorTimeConstantS,
    maxThrustPerRotorN: sizing.thrustToWeight.maxThrustPerRotorN,
    hoverThrustPerRotorN: sizing.hover.thrustPerRotorN,
    isDerivedInertia: true,
  };
}

/* ── THE SCENARIO RUNNER ────────────────────────────────────────────
   Integrates forward with the controller in the loop and the motors
   lagged. `failed` is a set of motor numbers whose thrust is forced to
   zero, which is the same eta = 0 ACAI uses. */
/* The surface currently penetrated, or null. Works in NED, the frame the
   state is in: `signedDistance` and `contactNormal` take an ALTITUDE, so
   z is negated on the way in and the normal's z on the way out. The
   ground is included as a surface rather than a special case, so a
   landing and a wall strike go down the same path. */
function nearestSurface(state, obstacles, envelopeR) {
  const x = state[0], y = state[1], alt = -state[2];
  let best = null;
  for (const o of obstacles) {
    const d = signedDistance(o, x, y, alt) - envelopeR;  // @formula FORMULA-STAB-064
    if (d < 0 && (best === null || d < best.d)) {
      const n = contactNormal(o, x, y, alt);
      best = { d, depth: -d, name: o.name, nNed: [n[0], n[1], -n[2]] };
    }
  }
  const groundDepth = envelopeR - alt;  // @formula FORMULA-STAB-065
  if (groundDepth > 0 && (best === null || -groundDepth < best.d))
    best = { d: -groundDepth, depth: groundDepth, name: "ground", nNed: [0, 0, -1] };
  return best;
}

/* Which rotor took the blow: the one furthest along the contact normal,
   i.e. nearest the surface. Body offsets are rotated into NED and
   compared by their projection onto -n. */
function nearestRotorIndex(model, state, nNed) {
  const q = [state[6], state[7], state[8], state[9]];
  let best = -1, bestProj = -Infinity;
  /* geom carries rotor positions in POLAR form - {r, phi} - not x/y.
     Reading g.x here gave undefined, every projection was NaN, the
     comparison never matched and no blade ever broke. */
  model.geom.forEach((g, i) => {
    const w = qRotate(q, [g.r * Math.cos(g.phi), g.r * Math.sin(g.phi), 0]);  // @formula FORMULA-STAB-066
    const proj = -(w[0] * nNed[0] + w[1] * nNed[1] + w[2] * nNed[2]);  // @formula FORMULA-STAB-067
    if (proj > bestProj) { bestProj = proj; best = i; }
  });
  return best;
}

export function simulate({ model, scenario, declared, durationS = 8, dt = 0.002,
                           failed = new Set(), obstacles = [], impact = null,
                           energy = null }) {
  const ctl = makeController(ARDUPILOT_GAINS, commandAuthorityNm(model));
  const n = model.rotors.length;
  const geom = model.geom.map((g, i) => ({ ...g, eta: failed.has(model.rotors[i].motor) ? 0 : 1 }));
  const mixer = buildMixer(model.geom.map((g) => ({ ...g, eta: 1 })), model.kMu), loss = makeMotorLoss(model, mixer);

  let state = [
    0, 0, -(scenario.startAltitudeM ?? 2), 0, 0, 0,
    ...eulerToQ(scenario.initialAttitude ?? {}), 0, 0, 0,
  ];
  let thrusts = new Array(n).fill(model.hoverThrustPerRotorN);
  const trace = [];
  const steps = Math.round(durationS / dt);  // @formula FORMULA-STAB-068
  /* ── HOW OFTEN THE TRACE IS RECORDED ────────────────────────────────
     20 ms, as it always was, until a flight is long enough that 20 ms
     would produce a trace nobody can hold. A battery-limited hover on
     the reference hexacopter runs 29 minutes; at 20 ms that is 87,000
     samples and about 46 MB of run crossing the worker boundary on
     every edit. Past MAX_TRACE_SAMPLES the interval stretches so the
     count holds instead.

     The threshold is 240 s, so every flight shorter than that records
     exactly as it did before and the comparisons that pin this
     module keep their meaning. The energy integral follows the same
     interval, which costs it nothing: it is a sum of P*dt either way,
     and exact for a steady power at any interval. */
  const MAX_TRACE_SAMPLES = 12000;
  const every = Math.max(1, Math.round(
    Math.max(0.02, durationS / MAX_TRACE_SAMPLES) / dt));
  let allocationFailed = 0, axesDropped = [], hitGround = false, fullRankButUnattainable = false, ceilingSteps = 0, raisedSteps = 0, yawSteps = 0;
  const impacts = [], broken = [];
  const loiter = makeLoiter(model, ARDUPILOT_GAINS, model.__loiterCfg ?? ARDUPILOT_LOITER);  // all flight: ArduPilot keeps its brake timer and lean limit across modes
  let brakingS = 0;

  /* ── STATE OF CHARGE, WHEN AN ENERGY MODEL IS GIVEN ─────────────────
     Opt-in, and absent by default: with no `energy` the loop, the trace
     and the returned run are exactly what they were, which is what lets
     the validation harnesses and the golden comparisons keep their
     meaning. flight-energy.js explains the model and its limits.

     The integral runs at the TRACE interval, not the integration step.
     One evaluation of the thrust -> rpm -> motor -> ESC chain costs
     about 9 us because `rpmForThrust` inverts the measured curve by
     bisection; doing it every 2 ms step would cost 28 ms per second of
     flight, six times the trajectory itself, while doing it every 20 ms
     costs 2.8 ms. Power is a smooth function of a lagged thrust, so the
     20 ms rectangle is not where this model's error lives — and for a
     steady hover the sum is exact, which is the identity the gate uses
     to check this against enduranceMin(). */
  const traceIntervalS = every * dt;  // @formula FORMULA-STAB-069
  let energyWh = 0, unaccountedMaxWh = 0, batteryEmpty = false, emptyAtS = null;
  let subFloorSamples = 0, refusedSamples = 0, clampedSamples = 0, rotorSamples = 0;
  let peakPackPowerW = 0, peakPackCurrentA = 0;

  for (let s = 0; s <= steps; s++) {
    const t = s * dt;  // @formula FORMULA-STAB-070
    const q = [state[6], state[7], state[8], state[9]];
    const rates = [state[10], state[11], state[12]];
    const target = scenario.target(t, state);

    /* LOITER: ArduPilot's law picks the lean angles (loiterStep, at the end
       of this file) and the attitude loop flies them. The block that never
       runs is the cascade CHG-087 replaced, kept for the register (l.461). */
    if (false) {
      const yaw = qToEuler([state[6], state[7], state[8], state[9]]).yawRad;
      const c = Math.cos(yaw), sn = Math.sin(yaw);  // @formula FORMULA-STAB-071
      /* The stick is in BODY axes — forward is forward whichever way the
         nose points — so the commanded velocity is rotated into the
         world before it is compared with the world velocity. */
      const wantX = target.vxMps * c - target.vyMps * sn;  // @formula FORMULA-STAB-072
      const wantY = target.vxMps * sn + target.vyMps * c;  // @formula FORMULA-STAB-073
      const a = retiredLoiterStep(loiter, { vel: [state[3], state[4]], target: [wantX, wantY],
                                    pos: [state[0], state[1]], dt,
                                    cfg: model.__loiterCfg });
      /* World acceleration back into body axes, then into lean angles.
         Forward is a NEGATIVE pitch: nose down tilts the thrust ahead. */
      const aFwd = a.ax * c + a.ay * sn;  // @formula FORMULA-STAB-074
      const aRight = -a.ax * sn + a.ay * c;  // @formula FORMULA-STAB-075
      target.pitchRad = -leanForAccel(aFwd); target.rollRad = leanForAccel(aRight);
    } else if (target.mode === "loiter") {
      const a = loiterStep(loiter, { state, stick: { fwd: target.stickFwd, right: target.stickRight }, t, dt });
      target.pitchRad = a.pitchRad; target.rollRad = a.rollRad;
      if (a.braking) brakingS += dt;
    } else loiter.active = false;  // leaving Loiter and coming back re-enters it, as a mode switch does in ArduPilot
    const { moment, angErr } = controllerStep(ctl, { attitude: q, rates, target, dt });
    /* Collective: hold altitude on vertical velocity and position, tilted-thrust compensated. */
    const e = qToEuler(q);
    const tiltComp = Math.min(2.5, 1 / Math.max(0.4, Math.cos(e.rollRad) * Math.cos(e.pitchRad)));  // @formula FORMULA-STAB-076
    const altErr = (target.altitudeM ?? scenario.startAltitudeM ?? 2) - (-state[2]);  // @formula FORMULA-STAB-077
    const vz = -state[5];
    const collective = scenario.collective
      ? scenario.collective(t, state)
      : Math.max(0, model.m * 9.80665 * tiltComp + 6 * model.m * altErr - 4 * model.m * vz);
    const boost = spoolBoost(loss, dt);   // ArduPilot's output_logic slews the boost ratio before it mixes
    const demand = allocateDegraded(mixer,
      [collective, moment[0], moment[1], moment[2]], model.maxThrustPerRotorN, { hoverN: model.m * 9.80665, boost });  noteMixerLimits(ctl, demand);  checkForFailedMotor(loss, demand, dt);
    if (demand.degraded) {
      allocationFailed++;
      if (demand.axesDropped.length > axesDropped.length) axesDropped = demand.axesDropped;
      if (demand.fullRankButUnattainable) fullRankButUnattainable = true;  if (demand.collectiveSaturated) ceilingSteps++;  if (demand.collectiveRaised) raisedSteps++;  if (!demand.axesDropped.length && demand.yawScale < 1 - 1e-9) yawSteps++;
    }
    const cmd = demand.thrusts.map((x, i) => (geom[i].eta === 0 ? 0
      : Math.max(0, Math.min(model.maxThrustPerRotorN, x))));
    thrustLossCheck(loss, { t, dt, target, q, velDownMps: state[5], limited: demand.collectiveSaturated, throttleInN: scenario.collective ? collective : collective - model.m * 9.80665 * (tiltComp - 1) });
    /* ArduPilot updates its altitude-hold lean limit from the throttle in every mode; Loiter reads it on the next step. */
    loiterThrottle(loiter, (scenario.collective ? collective : collective - model.m * 9.80665 * (tiltComp - 1)) / (n * model.maxThrustPerRotorN), dt);
    /* First-order motor lag on THRUST, the rotor block's observable: lagging thrust, not rpm, invents no second curve. */
    thrusts = thrusts.map((x, i) => x + (cmd[i] - x) * Math.min(1, dt / model.motorTauS));

    if (s % every === 0) {
      const row = {
        t, x: state[0], y: state[1], altitudeM: -state[2],
        vx: state[3], vy: state[4], vz: -state[5],
        rollDeg: e.rollRad * 180 / Math.PI, pitchDeg: e.pitchRad * 180 / Math.PI,  // @formula FORMULA-STAB-078
        yawDeg: e.yawRad * 180 / Math.PI,  // @formula FORMULA-STAB-079
        p: rates[0], q: rates[1], r: rates[2],
        thrusts: [...thrusts], collective, tiltErrDeg: loss.errDeg,
        yawErrDeg: angErr[2] * 180 / Math.PI,  // @formula FORMULA-STAB-080
      };

      if (energy) {
        /* A failed motor is not being driven, so it is handed zero
           rather than its lagged thrust: eta = 0 in the allocator and no
           pack current are the same statement about the same motor. */
        const driven = thrusts.map((x, i) => (geom[i].eta === 0 ? 0 : x));
        const pp = packPoint(energy, driven);
        rotorSamples += driven.length;
        subFloorSamples += pp.subFloor;
        refusedSamples += pp.refused;
        clampedSamples += pp.clamped;
        if (pp.packPowerW > peakPackPowerW) peakPackPowerW = pp.packPowerW;
        if (pp.packCurrentA > peakPackCurrentA) peakPackCurrentA = pp.packCurrentA;

        /* Energy accrues over the interval that has just ELAPSED, so the
           sample at t = 0 costs nothing. With constant power over T
           seconds the intervals sum to exactly P*T, which is what makes
           the hover identity against enduranceMin() hold. */
        if (s > 0) {
          energyWh += pp.cellPowerW * traceIntervalS / 3600;
          unaccountedMaxWh += pp.unaccountedMaxW * traceIntervalS / 3600;
        }
        row.packPowerW = pp.packPowerW;
        row.packCurrentA = pp.packCurrentA;
        row.energyWh = energyWh;
        /* Fraction of the DECLARED usable energy, not of the pack. */
        row.soc = Math.max(0, 1 - energyWh / energy.usableWh);  // @formula FORMULA-STAB-081

        if (energyWh >= energy.usableWh) {
          /* THE PACK IS THE THING THAT ENDED THE FLIGHT. Same treatment
             the ground already gets: the run stops and says so, rather
             than modelling what happens to an aircraft with no power. */
          batteryEmpty = true;
          emptyAtS = t;
        }
      }
      trace.push(row);
      /* Breaking AFTER the push keeps the exhausted state in the trace.
         Breaking here rather than inside the branch above leaves the
         integration and the contact handling below untouched. */
      if (batteryEmpty) break;
    }
    state = rk4(state, model, thrusts, dt);

    /* ── CONTACT ──────────────────────────────────────────────────────
       With no `impact` declared this is the original behaviour exactly:
       the ground ends the flight. With one, the surface is resolved as
       an impulse and the integration CONTINUES, so a bounce, a skid or
       a tumble comes out of the same 6-DOF loop that produced the rest
       of the flight rather than being drawn on afterwards.

       Worked in NED throughout — the frame the state and the quaternion
       are already in — so no axis is flipped twice between the normal,
       the impulse and the body rates. */
    if (!impact) {
      if (-state[2] < 0) { hitGround = true; break; }   // ground
    } else {
      const hit = nearestSurface(state, obstacles, model.envelopeRadiusM ?? 0);
      if (hit) {
        const vIn = [state[3], state[4], state[5]];
        const vOut = reflectVelocity(vIn, hit.nNed,
          { restitution: impact.restitution, scrub: impact.tangentialScrub });
        const closing = -(vIn[0] * hit.nNed[0] + vIn[1] * hit.nNed[1] + vIn[2] * hit.nNed[2]);  // @formula FORMULA-STAB-082

        /* RESTING CONTACT IS NOT AN IMPACT. Once the aircraft is against a
           surface, thrust and gravity push it a little way in on every
           step, it is pushed back out, and treating each of those as a
           strike logged 2,748 "impacts" at 0.0 m/s in a ten-second flight
           and re-applied an angular impulse each time. Below a threshold
           the contact is resolved silently: pushed out, normal velocity
           removed, nothing recorded and no spin imparted. */
        const RESTING_MPS = 0.15;
        const isImpact = closing > RESTING_MPS;

        /* Out of the surface first. Leaving the aircraft embedded would
           re-trigger contact on the next step and pin it there. */
        state[0] += hit.nNed[0] * hit.depth;
        state[1] += hit.nNed[1] * hit.depth;
        state[2] += hit.nNed[2] * hit.depth;
        state[3] = vOut[0]; state[4] = vOut[1]; state[5] = vOut[2];

        /* An off-centre blow spins it. The arm runs from the CG to the
           contact, which is one envelope radius along -n, and the
           impulse is the momentum the reflection removed. */
        const m = model.m, R = model.envelopeRadiusM ?? 0;
        const r = [-hit.nNed[0] * R, -hit.nNed[1] * R, -hit.nNed[2] * R];  // @formula FORMULA-STAB-083
        const J = [m * (vOut[0] - vIn[0]), m * (vOut[1] - vIn[1]), m * (vOut[2] - vIn[2])];  // @formula FORMULA-STAB-084
        const Lned = [r[1] * J[2] - r[2] * J[1], r[2] * J[0] - r[0] * J[2], r[0] * J[1] - r[1] * J[0]];  // @formula FORMULA-STAB-085
        if (isImpact) {
          const Lb = qRotate(qConj([state[6], state[7], state[8], state[9]]), Lned);
          const dw = matVec(model.Jinv, Lb);
          state[10] += dw[0]; state[11] += dw[1]; state[12] += dw[2];
          impacts.push({ t, name: hit.name, closingMps: closing,
                         speedMps: Math.hypot(...vIn), altitudeM: -state[2] });  // @formula FORMULA-STAB-086
        }

        /* Blades break above a DECLARED closing speed. The rotor gives
           no thrust from then on; the mixer is NOT rebuilt, because
           ArduPilot's mixer is never told a motor stopped: it keeps
           commanding the dead motor, and only its lost-motor handling
           (thrust boost, six motors or more) reacts (N-200). */
        if (isImpact && closing > (impact.bladeBreakSpeedMps ?? Infinity)) {
          const near = nearestRotorIndex(model, state, hit.nNed);
          if (near >= 0 && geom[near].eta !== 0) {
            geom[near] = { ...geom[near], eta: 0 };
            broken.push({ t, motor: model.rotors[near].motor, closingMps: closing });
          }
        }
        /* Settled on the ground ends the flight, as it did before: the
           aircraft is down and nothing after that is modelled. A wall is
           different - it can be slid along - so only the ground stops it. */
        if (hit.name === "ground" && !isImpact) { hitGround = true; break; }
      }
    }
  }

  const last = trace[trace.length - 1];
  return {
    trace, dt, durationS,
    failed: [...failed],
    allocationFailed,
    allocationRankDeficient: allocationFailed > 0,
    axesDropped,
    fullRankButUnattainable, collectiveSaturatedS: ceilingSteps * dt, collectiveRaisedS: raisedSteps * dt, yawCutS: yawSteps * dt,
    yawUncontrolled: axesDropped.includes("yaw"),
    finalAltitudeM: last.altitudeM,
    /* Ground contact is detected by the integrator crossing zero, not by
       whether the last SAMPLED trace point happens to be low: the trace
       is recorded every 20 ms and the crossing can fall between samples. */
    impacts, broken, brakingS,
    crashed: hitGround, ...motorLossOutcome(loss, trace, model),
    hitGroundAtS: hitGround ? last.t : null,
    /* ENERGY, only when an energy model was given. `null` is the honest
       value otherwise: the loop did not compute it, so it must not
       report a zero that reads like a measurement. The interval
       [energyWh, energyWh + unaccountedMaxWh] is where the true figure
       lies — see flight-energy.js on why the gap is bounded, not
       filled — and `assumes` travels with the number so no reader
       inherits the four simplifications silently. */
    energy: energy ? Object.freeze({
      usableWh: energy.usableWh,
      totalWh: energy.totalWh,
      usableFraction: energy.usableFraction,
      energyWh,
      unaccountedMaxWh,
      soc: Math.max(0, 1 - energyWh / energy.usableWh),
      socIsFractionOf: energy.socMeaning.isFractionOf,
      batteryEmpty, emptyAtS,
      peakPackPowerW, peakPackCurrentA,
      meanPackPowerW: last.t > 0 ? energyWh * 3600 / last.t : null,
      rotorSamples, subFloorSamples, refusedSamples, clampedSamples,
      subFloorFraction: rotorSamples ? subFloorSamples / rotorSamples : 0,
      /* A thrust above the measured ceiling cannot be bounded from
         inside the data, so it makes the whole figure unusable rather
         than quietly biasing it low. */
      available: refusedSamples === 0,
      measuredThrustRangeN: energy.measuredThrustRangeN,
      assumes: energy.assumes,
    }) : null,
    maxTiltDeg: Math.max(...trace.map((r) => Math.hypot(r.rollDeg, r.pitchDeg))),
    yawDriftDeg: Math.abs(last.yawDeg - trace[0].yawDeg),
    inertia: model.inertia, rateAuthorityNm: ctl.authorityNm,
    declared,
  };
}

/* Named scenarios. Each is a TARGET function, not a prescribed path:
   the trajectory that comes out is integrated, never drawn. */
export const SCENARIOS = Object.freeze({
  hover: {
    label: "Hover", startAltitudeM: 2,
    target: () => ({ rollRad: 0, pitchRad: 0, yawRad: 0, altitudeM: 2 }),
  },
  yawTurn: {
    label: "Yaw 180°", startAltitudeM: 2,
    target: (t) => ({ rollRad: 0, pitchRad: 0, altitudeM: 2,
                      yawRad: t < 1 ? 0 : Math.PI }),  // @formula FORMULA-STAB-087
  },
  pitchStep: {
    label: "Pitch 15° step", startAltitudeM: 2,
    target: (t) => ({ rollRad: 0, altitudeM: 2, yawRad: 0,
                      pitchRad: t < 1 ? 0 : 15 * Math.PI / 180 }),  // @formula FORMULA-STAB-088
  },
  disturbance: {
    label: "20° roll upset", startAltitudeM: 3,
    initialAttitude: { rollRad: 20 * Math.PI / 180 },  // @formula FORMULA-STAB-089
    target: () => ({ rollRad: 0, pitchRad: 0, yawRad: 0, altitudeM: 3 }),
  },
  descent: {
    label: "Controlled descent", startAltitudeM: 6,
    target: (t) => ({ rollRad: 0, pitchRad: 0, yawRad: 0,
                      altitudeM: Math.max(0.2, 6 - 1.0 * t) }),
  },
});

/* ── SCENARIOS THE USER BUILDS ─────────────────────────────────────────
   The five above are starting points, not the menu. A scenario is only a
   commanded attitude and altitude over time, so there is no reason to
   ship a fixed list: this builds the same thing from segments a user
   types, and `simulate` cannot tell the difference.

   WHAT A SEGMENT IS. A duration, plus the roll, pitch and yaw the
   autopilot is told to hold and the altitude it is told to keep. Segments
   run in order and the last one holds to the end of the run. An altitude
   may be stepped or approached at a stated rate, which is the difference
   between "go to 2 m" and "descend at 1 m/s".

   THE THING THIS HAS TO SAY OUT LOUD. A HELD TILT HAS NO EQUILIBRIUM.
   A Stabilize segment closes an attitude loop and an altitude loop, and no
   position loop, as ArduPilot's Stabilize does (Loiter closes one, CHG-087).
   So a commanded 15 deg pitch is not "fly forward a bit" — the
   horizontal component of thrust is opposed only by drag and the
   aircraft accelerates at g*tan(theta) for as long as the tilt is held.
   The shipped 15 deg pitch step covers 91.6 m in ten seconds for that
   reason. That is the physics behaving correctly, and a scenario editor
   that lets anyone command a held tilt has to report it rather than let
   the view quietly zoom out until the aircraft is a speck. */

/* THE DURATION CAP IS A COMPUTE BUDGET, AND IT IS NO LONGER WHAT ENDS A
   LONG FLIGHT. Given an energy model, the loop integrates state of
   charge and stops when the declared usable energy is gone — see
   flight-energy.js — so the PACK is the binding limit on any scenario
   that runs long enough to matter. The reference hexacopter empties in
   about 29 minutes, and the cap is set above that on purpose, so that
   what ends the flight is the battery rather than the clock.

   The cap still exists, because the cost of a run is real. `simulate`
   integrates at dt = 2 ms: measured on the development machine, 2.4 ms
   per second of flight for a healthy quad and 4.5 ms with a rotor dead
   and the scene and impact response on, the allocator adding a bisection
   per step when a rotor is out. The energy chain adds about 0.7 s over a
   full-length flight, held down by the adaptive trace interval above.
   So 2400 s is roughly 11 s of worst-case work in the worker.

   ITS HISTORY, BECAUSE THE NUMBER LOOKS ARBITRARY AND IS NOT. It was
   120 s while the integration ran on the main thread, inside the render
   body of FlightPanel, where every keystroke in the editor paid the
   whole cost with the browser blocked — so the cap was really a limit on
   how long a tab could freeze. Moving the run into flight-worker.js
   removed that, and 300 s was then a pure compute budget. Integrating
   the pack removed the reason to guess at all: the aircraft now flies
   until it runs out of energy, and this number only has to stay out of
   the way while it does. */
export const SCENARIO_LIMITS = Object.freeze({
  maxSegments: 12,
  maxSegmentDurationS: 2400,
  maxTotalDurationS: 2400,
  maxTiltDeg: 60,
  maxAltitudeM: 400,
});

/* The unopposed horizontal acceleration of a multirotor holding a tilt,
   with no position loop to arrest it. Drag reduces the distance actually
   flown; this is the acceleration the tilt commands. */
export function tiltAccelerationMps2(tiltRad) {
  const a = Math.abs(tiltRad);
  if (!(a >= 0) || a >= Math.PI / 2) return Infinity;  // @formula FORMULA-STAB-090
  return 9.80665 * Math.tan(a);  // @formula FORMULA-STAB-091
}

export function makeScenario({
  label = "Custom", startAltitudeM = 2, initialAttitude = {}, segments,
} = {}) {
  const L = SCENARIO_LIMITS;
  if (!Array.isArray(segments) || segments.length === 0)
    throw new Error("a scenario needs at least one segment");
  if (segments.length > L.maxSegments)
    throw new Error(`at most ${L.maxSegments} segments`);
  if (!(Number(startAltitudeM) >= 0))
    throw new Error("the start altitude cannot be negative");

  let commandedAlt = Number(startAltitudeM);
  let total = 0;
  const prepared = segments.map((s, i) => {
    const n = i + 1;  // @formula FORMULA-STAB-092
    const durationS = Number(s.durationS);
    if (!Number.isFinite(durationS) || durationS <= 0)
      throw new Error(`segment ${n}: duration must be a positive number of seconds`);
    if (durationS > L.maxSegmentDurationS)
      throw new Error(`segment ${n}: duration is capped at ${L.maxSegmentDurationS} s`);

    const deg = (x) => { const v = Number(x ?? 0); return Number.isFinite(v) ? v : 0; };
    const loiterRow = s.mode === "loiter", rollDeg = loiterRow ? 0 : deg(s.rollDeg), pitchDeg = loiterRow ? 0 : deg(s.pitchDeg), yawDeg = deg(s.yawDeg);
    for (const [k, v] of [["roll", rollDeg], ["pitch", pitchDeg]])
      if (Math.abs(v) > L.maxTiltDeg)
        throw new Error(`segment ${n}: ${k} of ${v}° exceeds the ${L.maxTiltDeg}° cap — `
          + `beyond that the thrust vector is closer to horizontal than vertical and the `
          + `altitude loop cannot hold height at any throttle`);

    const altitudeM = s.altitudeM == null ? commandedAlt : Number(s.altitudeM);
    if (!Number.isFinite(altitudeM) || altitudeM < 0)
      throw new Error(`segment ${n}: altitude must be zero or more`);
    if (altitudeM > L.maxAltitudeM)
      throw new Error(`segment ${n}: altitude is capped at ${L.maxAltitudeM} m`);

    const rateRaw = s.altitudeRateMps == null || s.altitudeRateMps === "" ? null : Number(s.altitudeRateMps);
    if (rateRaw != null && (!Number.isFinite(rateRaw) || rateRaw <= 0))
      throw new Error(`segment ${n}: an altitude rate must be a positive speed, or empty for a step`);

    const startAlt = commandedAlt;
    commandedAlt = altitudeM;
    total += durationS;
    /* MODE. "stabilize" commands an ATTITUDE, which is what this
       simulation has always done and is ArduPilot's Stabilize. "loiter"
       holds the sticks where ArduPilot's Loiter settles at the segment's
       speed (vxMps forward, vyMps right, body axes; loiterStickForSpeed),
       and the outer loop chooses the attitude: zero speed is the stick
       centred, so it brakes and holds. Roll and pitch are not read in
       Loiter (above), so neither checked nor kept: Loiter reads sticks. */
    const mode = loiterRow ? "loiter" : "stabilize";
    const speed = (x, axis) => { const v = Number(x ?? 0); if (Number.isFinite(v)) return v;
      throw new Error(`segment ${n}: the ${axis} speed must be a number of m/s`); };
    const vxMps = mode === "loiter" ? speed(s.vxMps, "forward") : 0;
    const vyMps = mode === "loiter" ? speed(s.vyMps, "right") : 0;
    if (mode === "loiter" && Math.hypot(vxMps, vyMps) > ARDUPILOT_LOITER.speedMps + 1e-9)
      throw new Error(`segment ${n}: Loiter's top speed is ${ARDUPILOT_LOITER.speedMps} m/s (LOIT_SPEED_MS)`);
    const stick = mode === "loiter" ? loiterStickForSpeed(vxMps, vyMps) : { fwd: 0, right: 0 };
    const seg = {
      durationS, startAlt, altitudeM, rateMps: rateRaw,
      mode, vxMps, vyMps, stickFwd: stick.fwd, stickRight: stick.right,
      rollDeg, pitchDeg, yawDeg,
      rollRad: rollDeg * Math.PI / 180,  // @formula FORMULA-STAB-093
      pitchRad: pitchDeg * Math.PI / 180,  // @formula FORMULA-STAB-094
      yawRad: yawDeg * Math.PI / 180,  // @formula FORMULA-STAB-095
    };
    seg.tiltRad = Math.acos(Math.max(-1, Math.min(1,  // @formula FORMULA-STAB-096
      Math.cos(seg.rollRad) * Math.cos(seg.pitchRad))));  // @formula FORMULA-STAB-097
    seg.driftAccelMps2 = tiltAccelerationMps2(seg.tiltRad);
    return seg;
  });

  if (total > L.maxTotalDurationS)
    throw new Error(`the scenario runs ${total.toFixed(1)} s; the cap is ${L.maxTotalDurationS} s`);

  const target = (t) => {
    let acc = 0;
    let seg = prepared[prepared.length - 1];
    let tIn = Math.max(0, t - (total - seg.durationS));  // @formula FORMULA-STAB-098
    for (const s of prepared) {
      if (t < acc + s.durationS) { seg = s; tIn = t - acc; break; }
      acc += s.durationS;
    }
    let altitudeM = seg.altitudeM;
    if (seg.rateMps != null) {
      const moved = seg.rateMps * Math.max(0, tIn);  // @formula FORMULA-STAB-099
      altitudeM = seg.altitudeM >= seg.startAlt
        ? Math.min(seg.altitudeM, seg.startAlt + moved)
        : Math.max(seg.altitudeM, seg.startAlt - moved);
    }
    return { rollRad: seg.rollRad, pitchRad: seg.pitchRad, yawRad: seg.yawRad, altitudeM,
             mode: seg.mode, vxMps: seg.vxMps, vyMps: seg.vyMps, stickFwd: seg.stickFwd, stickRight: seg.stickRight };
  };

  return {
    label, startAltitudeM: Number(startAltitudeM), initialAttitude, target,
    segments: prepared, totalDurationS: total, custom: true,
    /* Segments that command a held tilt, with the acceleration that tilt
       implies. The panel shows these so a runaway is explained rather
       than merely rendered. */
    driftingSegments: prepared
      .map((s, i) => ({ index: i + 1, ...s }))
      .filter((s) => s.driftAccelMps2 > 0.05),
  };
}

/* The five shipped scenarios expressed as segments, so the editor can
   open one and the user can change it rather than start from nothing. */
export const SCENARIO_PRESETS = Object.freeze({
  hover: { label: "Hover", startAltitudeM: 2, initialAttitude: {},
    segments: [{ durationS: 10, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 2 }] },
  yawTurn: { label: "Yaw 180°", startAltitudeM: 2, initialAttitude: {},
    segments: [{ durationS: 1, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 2 },
               { durationS: 9, rollDeg: 0, pitchDeg: 0, yawDeg: 180, altitudeM: 2 }] },
  pitchPulse: { label: "Pitch 15° pulse, then level", startAltitudeM: 2, initialAttitude: {},
    segments: [{ durationS: 1, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 2 },
               { durationS: 2, rollDeg: 0, pitchDeg: 15, yawDeg: 0, altitudeM: 2 },
               { durationS: 7, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 2 }] },
  pitchHold: { label: "Pitch 15° held (flies away)", startAltitudeM: 2, initialAttitude: {},
    segments: [{ durationS: 1, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 2 },
               { durationS: 9, rollDeg: 0, pitchDeg: 15, yawDeg: 0, altitudeM: 2 }] },
  disturbance: { label: "20° roll upset", startAltitudeM: 3,
    initialAttitude: { rollRad: 20 * Math.PI / 180 },  // @formula FORMULA-STAB-100
    segments: [{ durationS: 10, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 3 }] },
  descent: { label: "Controlled descent", startAltitudeM: 6, initialAttitude: {},
    segments: [{ durationS: 10, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 0.2, altitudeRateMps: 1.0 }] },

  /* THE ONE PRESET THAT IS NOT A MANOEUVRE, and the reason it exists.
     The six above are ten-second attitude demonstrations — an upset, a
     pulse, a turn, a descent — which is exactly what they are for. None
     of them flies long enough for the pack to matter, so the flight this
     tool's whole energy chain is about was not reachable from the menu
     at all: a reader had to know to open the editor and type a
     four-digit duration into a field whose limit had until recently been
     120. Every preset being 10 s read as though 10 s were the tool's
     natural scale.

     This one holds a hover for the entire budget and lets the BATTERY
     end the flight. On the reference hexacopter that happens at about 29
     minutes, well inside the cap, so what stops it is the energy running
     out rather than the clock — which is the point of integrating it.
     It costs a few seconds in the worker, so it is a choice on the menu
     and deliberately not the default. */
  endurance: { label: "Endurance — hover until the pack is empty",
    startAltitudeM: 4, initialAttitude: {},
    segments: [{ durationS: SCENARIO_LIMITS.maxTotalDurationS,
                 rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 4 }] },
});

/* ── ATTITUDE FIRST: ArduPilot's mixer order (N-199, CHG-082) ─────────
   AP_MotorsMatrix::output_armed_stabilizing (ArduPilot master, read
   2026-12-15), mapped from its normalised 0..1 motor outputs onto this
   allocator's least-norm columns. A live rotor's thrust is
       f_i = c a_i + s (rp_i + ky yv_i),      0 <= f_i <= fMax,
   with a_i its share of one newton of collective (ArduPilot's throttle
   factor) and rp_i, yv_i its share of the demanded roll and pitch, and
   yaw, moments (the roll, pitch and yaw factors). In ArduPilot's order:
   1. YAW IS CUT BACK FIRST, to the room each rotor has once roll and
      pitch are applied at the reference collective min(half the ceiling,
      avg max) - ArduPilot's throttle_thrust_best_rpy, min(0.5, avg max)
      in its units - but never below MOT_YAW_HEADROOM: 200 (PWM units)
      x 0.001 = 0.2 of a full yaw command, whose busiest motor share is
      0.5 (normalise_rpy_factors), so 0.1 fMax on the busiest rotor.
   2. THE LARGEST ATTITUDE SCALE s in [0, 1] that fits for some
      collective in [0, avg max] is kept: ArduPilot's rpy_scale, below 1
      only when the attitude spread exceeds the rotors' range or needs
      more collective than avg max allows.
   3. THE COLLECTIVE IS MOVED THE LEAST THAT FITS: raised to keep the
      lowest rotor at zero (up to avg max), lowered to keep the highest
      at its ceiling - ArduPilot's thr_adj, capped both ways. With no
      attitude demand every rotor then runs at its ceiling: the
      collective is held there, never cut (N-198).
   avg max is ArduPilot's throttle_avg_max (AC_AttitudeControl_Multi::
   get_throttle_avg_max): max(T, T (1 - mix) + hover mix), kept in
   [T, ceiling], with mix 0.5 (AC_ATTITUDE_CONTROL_THR_MIX_DEFAULT, also
   THR_MIX_MAX's default) and hover clamped to [0.125, 0.6875] of the
   ceiling as get_throttle_hover is.
   WHERE THIS IS NOT ArduPilot. The columns are least-norm from the
   frame's own geometry, which for a symmetric frame are ArduPilot's
   factors up to scale; like ArduPilot's they are fixed at start-up and
   never told that a motor stopped (N-200, CHG-085): a dead motor is
   still commanded, and only the thrust boost reacts, on six motors or
   more (ARDUPILOT_MOTOR_LOSS, at the end of this file). The mix is held
   at 0.5; ArduPilot slews it between THR_MIX_MIN (0.1) and THR_MIX_MAX
   with its vertical-velocity tracking. No axis is given up for
   saturation, as ArduPilot gives up none: one goes only when these
   columns cannot span it or the collective would need a rotor to pull,
   which a healthy frame's columns never do (no axis was dropped in any
   of the 1,164 runs CHG-085 measured). */
const ARDUPILOT_MIX = Object.freeze({
  yawHeadroom: 0.2,                     // MOT_YAW_HEADROOM 200 x 0.001
  throttleRpyMix: 0.5,                  // AC_ATTITUDE_CONTROL_THR_MIX_DEFAULT
  hoverMin: 0.125, hoverMax: 0.6875,    // get_throttle_hover's clamp
});

function mixAttitudeFirst(mixer, wrench, fMaxN, keep, hoverN, bo = NO_BOOST) {
  const m = mixColumns(mixer, keep, wrench);
  if (!m) return null;
  const { cols, direct } = m, a = cols[0], F = fMaxN;
  const live = mixer.B.map((row) => row[0] > 0);
  /* A collective that needs a rotor to pull is no collective at all. */
  if (a.some((x, i) => live[i] && x < -1e-12)) return null;
  const aMax = Math.max(0, ...a.filter((_, i) => live[i]));
  if (!(aMax > 0)) return null;
  const lifts = a.map((x, i) => live[i] && x > 1e-9 * aMax);
  const share = (j, i) => (keep > j ? cols[j][i] * wrench[j] : 0);
  const rp = a.map((_, i) => share(1, i) + share(2, i));    // roll and pitch
  const yv = a.map((_, i) => share(3, i));                   // yaw
  const cMax = F / aMax;                   // the most collective at zero moment
  const T = Math.min(Math.max(0, wrench[0]), cMax);
  const MX = ARDUPILOT_MIX;
  const hov = !(hoverN > 0) ? T : Number.isFinite(cMax)
    ? Math.min(Math.max(hoverN, MX.hoverMin * cMax), MX.hoverMax * cMax) : hoverN;
  const cAvg = Math.min(cMax, Math.max(T, T * (1 - MX.throttleRpyMix) + hov * MX.throttleRpyMix));

  /* 1. Yaw first: the room each rotor has at the reference collective,
        and never less than the yaw headroom. */
  let ky = 1;
  const yMax = Math.max(0, ...yv.map((x, i) => (live[i] ? Math.abs(x) : 0)));
  if (yMax > 1e-12) {
    const best = Math.min(0.5 * cMax, cAvg);
    const room = (i) => Math.max(yv[i] > 0 ? F - (best * a[i] + rp[i]) : best * a[i] + rp[i], 0) / Math.abs(yv[i]);
    /* Under thrust boost the lost motor is left out, then blended back by the boost ratio. */
    live.forEach((on, i) => { if (on && Math.abs(yv[i]) > 1e-12 && !(bo.on && i === bo.lost)) ky = Math.min(ky, room(i)); });
    if (bo.on && live[bo.lost] && Math.abs(yv[bo.lost]) > 1e-12) ky = bo.ratio * ky + (1 - bo.ratio) * Math.min(ky, room(bo.lost));
    /* The floor rises from MOT_YAW_HEADROOM to 0.5 with the boost ratio. */
    ky = Math.min(1, Math.max(ky, 0.5 * (bo.ratio * ARDUPILOT_MOTOR_LOSS.boostYawHeadroom + (1 - bo.ratio) * MX.yawHeadroom) * F / yMax));
  }
  const r = rp.map((x, i) => x + ky * yv[i]);
  const rHi = boostedHigh(r, a, live, bo);   // the lost motor's part in ArduPilot's rpy_high, under boost
  /* 2. The largest attitude scale that fits for some collective. A rotor
        with no share of the collective can add thrust, never take it. */
  let sCap = 1;
  live.forEach((on, i) => {
    if (!on || lifts[i]) return;
    if (r[i] < -1e-9) sCap = 0; else if (r[i] > F) sCap = Math.min(sCap, F / r[i]);
  });
  const band = (s) => {
    let lo = 0, hi = cAvg;
    live.forEach((on, i) => {
      if (!on || !lifts[i]) return;
      lo = Math.max(lo, -s * r[i] / a[i]);                  // a rotor cannot pull  // @formula FORMULA-STAB-020
      hi = Math.min(hi, (F - s * rHi[i]) / a[i]);           // nor pass its ceiling
    });
    return [lo, hi];
  };
  const fitsAt = (s) => { const [lo, hi] = band(s); return lo <= hi + 1e-9; };  // @formula FORMULA-STAB-019
  let s = sCap;
  if (!fitsAt(s)) {
    let lo = 0, hi = s;
    for (let n = 0; n < 50; n++) { const mid = 0.5 * (lo + hi); (fitsAt(mid) ? (lo = mid) : (hi = mid)); }  // @formula FORMULA-STAB-021
    s = lo;
  }

  /* 3. The collective moved the least that fits. */
  const [lo, hi] = band(s);
  const c = Math.max(lo, Math.min(T, hi));  // @formula FORMULA-STAB-022
  const asked = s === 1 && ky === 1 && c === wrench[0];
  const thrusts = asked && direct ? direct
    : a.map((x, i) => (live[i] ? Math.min(F, Math.max(0, c * x + s * r[i])) : 0));
  const tol = 1e-9 * Math.max(1, Math.abs(wrench[0]));
  return { thrusts, raw: asked && direct ? direct : a.map((x, i) => (live[i] ? c * x + s * r[i] : 0)), throttle: c / cMax,
           momentScale: s, yawScale: s * ky, collectiveN: c, collectiveSaturated: c < wrench[0] - tol, collectiveRaised: c > wrench[0] + tol,
           saturated: s < 1 - 1e-9 || ky < 1 - 1e-9 || Math.abs(c - wrench[0]) > tol };
}

/* ── THE RATE LOOP IN ArduPilot's UNITS (F-102, N-201; CHG-083) ──────
   WHAT WAS WRONG (F-102). The rate PID's output was used as a moment in
   newton-metres. ArduPilot's is not one: AC_AttitudeControl_Multi hands
   get_rate_roll_pid().update_all(...) to _motors.set_roll(), and
   AP_MotorsMatrix turns that NORMALISED command into thrust fractions
   through roll, pitch and yaw factors each scaled to +-0.5
   (normalise_rpy_factors). output_to_motors sends every fraction through
   the thrust linearisation, so a fraction of 1 is the rotor's full
   thrust. One unit of roll command is therefore sum f_roll_i fMax (-y_i)
   N m, and the loop was that many times too soft or too stiff.
   `commandAuthorityNm` is that conversion, done ArduPilot's way: the
   factors come from each motor's ANGLE alone (add_motor: roll
   cos(angle + 90 deg), pitch cos(angle), yaw +1 for CCW and -1 for CW),
   the moment arms from where the rotor sits, through the same matrix
   the allocator inverts. It is the HEALTHY frame's conversion, because
   ArduPilot's factors do not change when a motor dies.

   The angle loop's limiter was not ArduPilot's either (F-102's second
   part). ArduPilot's sqrt_controller (AP_Math/control.cpp) is linear up
   to a/P^2 and a square root beyond it, and
   update_ang_vel_target_from_att_error calls it with HALF the
   ATC_ACC_*_MAX, clamped to 40..720 deg/s^2 on roll and pitch and
   10..120 deg/s^2 on yaw (AC_AttitudeControl.h). The module took
   min(P e, sqrt(2 a |e|)) on the full limit, which asks 1.51 times
   ArduPilot's rate at 0.2 rad and 1.43 times at 1 rad. F-102 printed
   1.154 and 1.026 because its comparison left the halving out.

   WHAT WAS WRONG (N-201). The integrator summed the rate error, clamped
   that sum to +-1 rad and multiplied it by ki, so the I term could never
   pass ki - 0.17 on roll and pitch, 0.06 on yaw - and it kept growing
   while the mixer was saturated. AC_PID::update_i adds error x ki x dt to
   the I term itself, clamps it to +-IMAX (0.5, AC_AttitudeControl_Multi's
   default; the Hexsoon file sets none) and adds nothing while the motors'
   limit flag for that axis is set, unless the error would shrink it. The
   flags are the ones the mixer left on the step before:
   output_armed_stabilizing sets roll, pitch and yaw when it scales the
   attitude back, and yaw alone when it cuts yaw. `noteMixerLimits` sets
   them from the allocation. An axis the allocator dropped counts as
   limited, since no command on it can act.

   WHERE THIS IS STILL NOT ArduPilot (stated, not modelled):
   - the PID filters: target FLTT 20 Hz; error FLTE 0 on roll and pitch,
     on yaw 2.5 Hz by default and 1.0 Hz in the Hexsoon file; derivative
     FLTD 20 Hz. Without them a step in the target kicks the D term;
   - input shaping: ArduPilot moves its attitude TARGET towards the stick
     within the acceleration limits and feeds that rate forward; here
     the target steps;
   - the attitude error is a difference of Euler angles, not ArduPilot's
     quaternion rotation vector;
   - compensation_gain, ArduPilot's battery-voltage and air-density
     correction, is taken as 1;
   - the PID's slew limiter and PD maximum are not applied, and nothing
     clamps the command;
   - the altitude loop is this module's, not ArduPilot's position
     controller. */
const AUTHORITY_REQUIRED = "dynamics: makeController needs commandAuthorityNm(model), the N m that one "
  + "unit of ArduPilot's normalised command makes on roll, pitch and yaw (F-102)";

const DEG_RAD = Math.PI / 180;
export const ARDUPILOT_RATE_LOOP = Object.freeze({
  source: "ArduPilot AC_PID.cpp, AC_AttitudeControl.cpp/.h, AC_AttitudeControl_Multi.cpp/.h, "
        + "AP_Math/control.cpp, AP_MotorsMatrix.cpp (master, read 2026-12-15)",
  imax: Object.freeze([0.5, 0.5, 0.5]),               // rate IMAX default, roll, pitch, yaw
  accelClampRadS2: Object.freeze([                    // angle loop's clamp on accel / 2
    Object.freeze([40 * DEG_RAD, 720 * DEG_RAD]),
    Object.freeze([40 * DEG_RAD, 720 * DEG_RAD]),
    Object.freeze([10 * DEG_RAD, 120 * DEG_RAD]),
  ]),
});

/* ArduPilot's sqrt_controller, branch for branch: P alone without a
   second-order limit, a pure root without P, otherwise linear to a/P^2
   and a root beyond; then never more than the error can close in one
   step. */
export function sqrtController(error, p, secondOrdLim, dt) {
  let rate;
  if (!(secondOrdLim > 0)) rate = error * p;
  else if (p === 0) rate = Math.sign(error) * Math.sqrt(2 * secondOrdLim * Math.abs(error));
  else {
    const linearDist = secondOrdLim / (p * p);
    rate = Math.abs(error) > linearDist
      ? Math.sign(error) * Math.sqrt(2 * secondOrdLim * (Math.abs(error) - linearDist / 2))  // @formula FORMULA-STAB-053
      : error * p;  // @formula FORMULA-STAB-052
  }
  return dt > 0 ? Math.max(-Math.abs(error) / dt, Math.min(Math.abs(error) / dt, rate)) : rate;
}

/* The acceleration the angle loop hands sqrt_controller: half the
   published limit, clamped; with no limit ArduPilot uses P alone. */
export function angleLoopAccelRadS2(accelMaxRadS2, axis) {
  if (!(accelMaxRadS2 > 0)) return 0;
  const [lo, hi] = ARDUPILOT_RATE_LOOP.accelClampRadS2[axis];
  return Math.max(lo, Math.min(hi, accelMaxRadS2 / 2));
}

/* AC_PID::update_i. The I term itself is integrated and clamped to
   +-IMAX, and it is held while the axis is limited unless the error
   would shrink it. */
export function rateIntegrator(iTerm, error, ki, dt, limited, imax) {
  if (!(dt > 0)) return iTerm;
  if (limited && !((iTerm > 0 && error < 0) || (iTerm < 0 && error > 0))) return iTerm;
  return Math.max(-imax, Math.min(imax, iTerm + error * ki * dt));  // @formula FORMULA-STAB-054
}

/* The N m one unit of ArduPilot's roll, pitch and yaw command makes on
   this airframe at full thrust: AP_MotorsMatrix's normalised factors
   times fMax, through the effectiveness matrix of the healthy frame. */
export function commandAuthorityNm(model) {
  const B = effectivenessMatrix(model.geom.map((g) => ({ ...g, eta: 1 })), model.kMu);
  const half = (f) => {
    const m = Math.max(...f.map(Math.abs));
    return f.map((x) => (m > 0 ? 0.5 * x / m : 0));
  };
  const factors = [
    half(model.geom.map((g) => Math.cos(g.phi + Math.PI / 2))),   // roll
    half(model.geom.map((g) => Math.cos(g.phi))),                 // pitch
    half(model.geom.map((g) => g.w)),                             // yaw
  ];
  const F = model.maxThrustPerRotorN;
  return factors.map((f, axis) => f.reduce((s, fi, i) => s + fi * F * B[i][axis + 1], 0));
}

/* The motors' limit flags as the mixer leaves them, for the next step's
   integrator (N-201): roll, pitch and yaw when the attitude was scaled
   back, yaw when yaw was cut, and any axis the allocator dropped. */
export function noteMixerLimits(ctl, demand) {
  const rpy = demand.momentScale < 1 - 1e-9;
  const dropped = (axis) => demand.axesDropped.includes(axis);
  ctl.limit = [rpy || dropped("roll"), rpy || dropped("pitch"),
               rpy || demand.yawScale < 1 - 1e-9 || dropped("yaw")];
}

/* ── A MOTOR THAT STOPS: ArduPilot's lost-motor handling (N-200) ────
   ArduPilot's mixer is NEVER TOLD that a motor stopped. Its factors are
   fixed from the frame table at start-up (AP_MotorsMatrix add_motor_raw,
   normalise_rpy_factors) and are not recomputed after a failure, so it
   keeps commanding the dead motor while the other motors' commands
   follow the attitude errors that the missing thrust causes. `simulate`
   and the live flight do the same: the mixer is built once from the
   healthy frame, and a dead rotor's command simply produces no thrust.

   What ArduPilot does have is THRUST BOOST, in four parts, all here:
   1. Copter::thrust_loss_check (crash_check.cpp, run every main loop):
      boost is switched on after 1 s (THRUST_LOSS_CHECK_TRIGGER_SEC) in
      which, together, the target lean is within 15 degrees
      (THRUST_LOSS_CHECK_ANGLE_DEVIATION_RAD), the throttle input is at
      least 0.9 (THRUST_LOSS_CHECK_MINIMUM_THROTTLE) or the throttle is
      at its upper limit, the throttle input is at least 0.25, the
      aircraft is descending, and the angle between the target and the
      actual thrust vectors is under 30 degrees
      (CRASH_CHECK_ANGLE_DEVIATION_DEG). Any test failing resets the
      count. It runs on any motor count and prints "Potential Thrust
      Loss (n)".
   2. AP_MotorsMatrix::check_for_failed_motor, after every mix: each
      motor's output is low-passed (alpha = dt / (dt + 0.5)); the
      highest is the lost-motor candidate (frozen while boost is on);
      balance = highest x motors / sum. The thrust is called UNBALANCED
      at 1.5 or more, ONLY with six motors or more and not on a
      co-rotating frame (MOTOR_FRAME_TYPE_X_COR, CW_X_COR), and balanced
      again at 1.25 or less. Boost is switched off once the throttle is
      below its maximum, the highest output is under 0.9 and the thrust
      is balanced.
   3. AP_MotorsMulticopter::output_logic: the boost RATIO rises at
      dt / MOT_SPOOL_TIME (0.5 s default) while boost is on and the
      thrust unbalanced, and falls at the same rate otherwise.
   4. output_armed_stabilizing, blended by that ratio: the lost motor is
      left out of the yaw room, the yaw headroom floor rises from
      MOT_YAW_HEADROOM (0.2) to 0.5, and the lost motor no longer caps
      the attitude scale or the collective (rpy_high), so it may be
      asked for more than it can give. The throttle ceiling also goes to
      1.0, which here it already is: no battery current limit is
      modelled.
   So a quad never gets the boost - the ratio stays 0 below six motors,
   as ArduPilot's comment says ("Quads cannot make use of motor loss
   handling because it doesn't have enough degrees of freedom") - and a
   six-or-more frame gets it only once the check has seen a second of
   descent at full throttle with attitude control.

   WHERE THIS IS NOT ArduPilot. Time, not loop ticks: ArduPilot counts
   400 calls at its default 400 Hz loop; this counts 1 s of 2 ms steps.
   The throttle input is the altitude-hold collective without its
   tilt compensation (ArduPilot's get_throttle_in is before angle
   boost), as a fraction of the most the frame gives at zero moment.
   The compensation gain (voltage and air density) is taken as 1. The
   crash check that DISARMS after 2 s past 30 degrees of attitude error
   (CRASH_CHECK_TRIGGER_SEC) is not modelled: a run ends at the ground.
   Read from ArduPilot master (AP_MotorsMatrix.cpp, AP_MotorsMulticopter
   .cpp, AP_Motors_Class.h, ArduCopter/crash_check.cpp, land_detector.cpp,
   Copter.cpp, AP_Scheduler.cpp, AC_AttitudeControl.h), 2026-12-15.
   ArduPilot is GPLv3: its behaviour is described here, no code is
   copied. */
export const ARDUPILOT_MOTOR_LOSS = Object.freeze({
  minMotors: 6,                 // check_for_failed_motor: number_motors >= 6
  unbalancedAt: 1.5,            // thrust_balance >= 1.5
  balancedAt: 1.25,             // thrust_balance <= 1.25
  filterS: 0.5,                 // alpha = dt / (dt + 0.5)
  clearBelow: 0.9,              // rpyt_high < 0.9 clears boost
  spoolTimeS: 0.5,              // MOT_SPOOL_TIME default (AP_MOTORS_SPOOL_UP_TIME_DEFAULT)
  boostYawHeadroom: 0.5,        // boost_ratio(0.5, MOT_YAW_HEADROOM x 0.001)
  triggerS: 1,                  // THRUST_LOSS_CHECK_TRIGGER_SEC
  leanMaxRad: 15 * Math.PI / 180,  // THRUST_LOSS_CHECK_ANGLE_DEVIATION_RAD
  minThrottle: 0.9,             // THRUST_LOSS_CHECK_MINIMUM_THROTTLE
  lowThrottle: 0.25,            // get_throttle_in() < 0.25 resets
  attitudeErrorMaxDeg: 30,      // CRASH_CHECK_ANGLE_DEVIATION_DEG
  corotating: Object.freeze(["X_COR", "CW_X_COR"]),
});
const NO_BOOST = Object.freeze({ on: false, ratio: 0, lost: -1 });

/* The lost-motor state one flight carries. The filtered outputs start at
   the hover share, because every flight here starts in a steady hover. */
export function makeMotorLoss(model, mixer) {
  const n = model.rotors.length, F = model.maxThrustPerRotorN;
  const a = mixColumns(mixer, 4)?.cols[0] ?? new Array(n).fill(1 / n);
  const corotating = ARDUPILOT_MOTOR_LOSS.corotating.includes(model.frameType);
  return { n, F, cMaxN: F / Math.max(...a), corotating,
           canBoost: n >= ARDUPILOT_MOTOR_LOSS.minMotors && !corotating,
           boost: false, ratio: 0, balanced: true, lost: 0,
           filt: new Array(n).fill(model.hoverThrustPerRotorN / F),
           counter: 0, flagged: [], boostedS: 0, errDeg: 0 };
}

/* output_logic, THROTTLE_UNLIMITED: the ratio slews, then the mix uses it. */
export function spoolBoost(loss, dt) {
  const step = dt / ARDUPILOT_MOTOR_LOSS.spoolTimeS;
  loss.ratio = loss.boost && !loss.balanced ? Math.min(1, loss.ratio + step) : Math.max(0, loss.ratio - step);
  if (loss.ratio > 0) loss.boostedS += dt;
  return { on: loss.boost, ratio: loss.ratio, lost: loss.lost };
}

/* check_for_failed_motor, on the outputs just mixed (unclipped, as a
   fraction of the rotor's ceiling) and the collective they carry. */
export function checkForFailedMotor(loss, demand, dt) {
  if (!demand.raw) return;
  const L = ARDUPILOT_MOTOR_LOSS, alpha = dt / (dt + L.filterS);
  let high = 0, sum = 0;
  demand.raw.forEach((x, i) => {
    loss.filt[i] += alpha * (x / loss.F - loss.filt[i]);
    sum += loss.filt[i];
    if (loss.filt[i] > high) { high = loss.filt[i]; if (!loss.boost) loss.lost = i; }
  });
  const balance = sum > 0.1 ? high * loss.n / sum : 1;
  if (loss.n >= L.minMotors && balance >= L.unbalancedAt && loss.balanced && !loss.corotating) loss.balanced = false;
  if (balance <= L.balancedAt && !loss.balanced) loss.balanced = true;
  if (1 > demand.throttle && high < L.clearBelow && loss.balanced) loss.boost = false;
}

/* The angle between the target and the actual thrust vectors, which is
   what ArduPilot's get_att_error_angle_deg() returns. */
export function thrustErrorDeg(q, target) {
  const zb = qRotate(q, [0, 0, 1]);
  const zt = qRotate(eulerToQ({ rollRad: target.rollRad ?? 0, pitchRad: target.pitchRad ?? 0,
                                yawRad: target.yawRad ?? 0 }), [0, 0, 1]);
  return Math.acos(Math.max(-1, Math.min(1, zb[0] * zt[0] + zb[1] * zt[1] + zb[2] * zt[2]))) * 180 / Math.PI;
}

/* Copter::thrust_loss_check, every step, after the mix. */
export function thrustLossCheck(loss, { t, dt, target, q, velDownMps, limited, throttleInN }) {
  const L = ARDUPILOT_MOTOR_LOSS;
  loss.errDeg = thrustErrorDeg(q, target);
  if (loss.boost) return;
  const thr = throttleInN / loss.cMaxN;
  const lean2 = (target.rollRad ?? 0) ** 2 + (target.pitchRad ?? 0) ** 2;
  const armed = lean2 <= L.leanMaxRad ** 2 && !(thr < L.minThrottle && !limited) && !(thr < L.lowThrottle)
    && velDownMps > 0 && loss.errDeg < L.attitudeErrorMaxDeg;
  if (!armed) { loss.counter = 0; return; }
  if (++loss.counter >= Math.round(L.triggerS / dt)) {
    loss.counter = 0;
    loss.boost = true;
    loss.flagged.push({ t, index: loss.lost });
  }
}

/* boost_ratio(rpy_high without the lost motor, the lost motor's output),
   when the lost motor is the highest: under full boost it no longer caps
   the scale or the collective. In units of each rotor's collective share. */
function boostedHigh(r, a, live, bo) {
  const k = bo.lost;
  if (!bo.on || !live[k] || !(a[k] > 0)) return r;
  const others = Math.max(-Infinity, ...r.map((x, i) => (live[i] && i !== k && a[i] > 0 ? x / a[i] : -Infinity)));
  const own = r[k] / a[k];
  if (!(own > others)) return r;
  return r.map((x, i) => (i === k ? (bo.ratio * others + (1 - bo.ratio) * own) * a[k] : x));
}

/* ── DID THE ATTITUDE COME BACK? ─────────────────────────────────────
   A run that never hits the ground has not therefore flown. A rotor-out
   hexacopter once sat at a fixed 20 degree bank for the whole run and
   read "flew the scenario" (N-200). The attitude is RECOVERED when, over
   the last ATTITUDE_RECOVERY.windowS of the run, the thrust vector stays
   within ATTITUDE_RECOVERY.maxErrorDeg of the commanded one.

   The bound comes from the two cases it must separate, measured on the
   default design sized for each frame's own rotor count, 11 frames (each
   X, each OCTAQUAD), every scenario, healthy and with each motor dead
   (CHG-085): healthy runs end 0; the worst run that is still flying
   under control, a dodecahexacopter with a rotor out turning at its yaw
   limit, ends 2.94 degrees off; the smallest error a run is LEFT with
   when it never recovers is 12.18 degrees (a hexacopter with a rotor
   out, its rate I term held at IMAX). 6 degrees is about twice the one
   and half the other. It is this tool's line, not ArduPilot's: ArduPilot
   only calls 30 degrees for 2 s a crash (crash_check), which a 20 degree
   hold never reaches. */
export const ATTITUDE_RECOVERY = Object.freeze({ windowS: 1, maxErrorDeg: 6 });

export function motorLossOutcome(loss, trace, model) {
  const end = trace[trace.length - 1].t;
  const tail = trace.filter((r) => r.t >= end - ATTITUDE_RECOVERY.windowS - 1e-9);
  const endTiltErrorDeg = Math.max(...tail.map((r) => r.tiltErrDeg ?? 0));
  return {
    attitudeRecovered: endTiltErrorDeg <= ATTITUDE_RECOVERY.maxErrorDeg,
    endTiltErrorDeg,
    thrustLoss: Object.freeze({
      canBoost: loss.canBoost,
      flagged: loss.flagged.map((f) => ({ t: f.t, motor: model.rotors[f.index].motor })),
      boostedS: loss.boostedS,
    }),
  };
}

/* ── LOITER, IMPLEMENTED (CHG-087) ───────────────────────────────────
   The law and its constants are described at l.350 (ARDUPILOT_LOITER).
   Its functions are here, after the last line the Formula Register pins,
   so that adding them moved no registered line. */
/* What CHG-083 recorded while the mode was withdrawn, kept as history:
   the old cascade (a velocity target, a position latched after braking,
   a fixed braking rate) diverged before F-102 was fixed, and was
   replaced rather than restored. */
export const LOITER_HISTORY = Object.freeze({
  withdrawnBy: "7844f03", divergesAfterS: 27, causedBy: "F-102", fixedBy: "CHG-083",
  restoredBy: "CHG-087",
  replaced: "a velocity target, a position latched after braking and a fixed braking rate",
});

const D2R = Math.PI / 180;
const GRAV = 9.80665;

/* control.cpp sqrt_controller, vector form: the scalar law on the length,
   the direction kept. */
function sqrtController2(e, p, L, dt) {
  const m = Math.hypot(e[0], e[1]);
  if (!(m > 0)) return [0, 0];
  const c = sqrtController(m, p, L, dt) / m;
  return [e[0] * c, e[1] * c];
}

/* control.cpp inv_sqrt_controller: the error whose response is `out`. */
export function invSqrtController(out, p, dMax) {
  if (dMax > 0 && p === 0) return out * out / (2 * dMax);
  if (!(dMax > 0) && p !== 0) return out / p;
  if (!(dMax > 0) && p === 0) return 0;
  if (Math.abs(out) < dMax / p) return out / p;
  return Math.sign(out) * (dMax / (2 * p * p) + out * out / (2 * dMax));
}

/* control.cpp sqrt_controller_accel: the rate of the sqrt_controller
   output as the state moves. */
function sqrtControllerAccel(err, rateCmd, rateState, p, L) {
  if (!(rateCmd * rateState > 0)) return 0;
  if (!(L > 0)) return -p * rateState;
  if (!(p > 0)) return rateCmd === 0 ? 0 : -(L / Math.abs(rateCmd)) * rateState;
  if (Math.abs(err) <= L / (p * p)) return -p * rateState;
  return rateCmd === 0 ? 0 : -(L / Math.abs(rateCmd)) * rateState;
}

/* AC_AttitudeControl attitude_command_model, through control.cpp
   shape_angle_vel_accel / shape_pos_vel_accel with the angle at 0 and the
   error as the target, symmetric accel limits and limit_total. `st`
   carries the shaped rate and acceleration between steps. */
function attitudeCommandModel(err, st, maxRate, accelMax, inputTc, dt) {
  if (!(dt > 0)) return;
  if (!(accelMax > 0)) accelMax = 1800 * D2R;
  if (!(inputTc > 0)) inputTc = 10 * dt;
  const jerk = accelMax / inputTc;
  const e = Math.atan2(Math.sin(err), Math.cos(err));
  const kv = jerk / accelMax;
  let vc = sqrtController(e, kv, accelMax, dt);
  vc += sqrtControllerAccel(e, vc, st.rate, kv, accelMax) / kv;
  if (maxRate > 0) vc = Math.max(-maxRate, Math.min(maxRate, vc));
  let vt = vc;
  if (maxRate > 0) vt = Math.max(-maxRate, Math.min(maxRate, vt));
  let at = Math.max(-accelMax, Math.min(accelMax, (vt - st.rate) * kv));
  at = Math.max(-accelMax, Math.min(accelMax, at));
  st.accel += Math.max(-jerk * dt, Math.min(jerk * dt, at - st.accel));
  st.rate += st.accel * dt;
}

/* AC_PosControl lean_angles_rad_to_accel_NED_mss, horizontal part. */
export function leanToAccelNE(rollRad, pitchRad, yawRad) {
  const d = Math.max(Math.cos(rollRad) * Math.cos(pitchRad), 0.1);
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  const sp = Math.sin(pitchRad), cr = Math.cos(rollRad), sr = Math.sin(rollRad);
  return [GRAV * (-c * sp * cr - s * sr) / d, GRAV * (-s * sp * cr + c * sr) / d];
}

/* AC_PosControl accel_NE_mss_to_lean_angles_rad: the exact inverse. */
export function accelToLeanNE(aN, aE, yawRad) {
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  const aFwd = aN * c + aE * s, aRight = -aN * s + aE * c;
  const pitchRad = Math.atan(-aFwd / GRAV);
  return { pitchRad, rollRad: Math.atan(aRight * Math.cos(pitchRad) / GRAV) };
}

/* control.cpp limit_accel_xy: over the limit, keep the cross-track part
   first, fading to a plain magnitude limit as the reference speed falls. */
function limitAccelXY(ref, a, aMax, minRef) {
  if (!(aMax > 0)) return false;
  const am = Math.hypot(a[0], a[1]);
  if (am <= aMax) return false;
  const iso = [a[0] * aMax / am, a[1] * aMax / am];
  const rm = Math.hypot(ref[0], ref[1]);
  if (!(rm > 0)) { a[0] = iso[0]; a[1] = iso[1]; return true; }
  const u = [ref[0] / rm, ref[1] / rm];
  let along = u[0] * a[0] + u[1] * a[1];
  const cross = [a[0] - u[0] * along, a[1] - u[1] * along];
  const cm = Math.hypot(cross[0], cross[1]);
  if (cm > aMax) { cross[0] *= aMax / cm; cross[1] *= aMax / cm; along = 0; }
  else { const lim = Math.sqrt(Math.max(0, aMax * aMax - cm * cm)); along = Math.max(-lim, Math.min(lim, along)); }
  const k = Math.max(0, Math.min(1, rm / minRef));
  a[0] = iso[0] * (1 - k) + (cross[0] + u[0] * along) * k;
  a[1] = iso[1] * (1 - k) + (cross[1] + u[1] * along) * k;
  return true;
}

const lowpassAlpha = (dt, hz) => (hz > 0 ? dt / (dt + 1 / (2 * Math.PI * hz)) : 1);

/* The Loiter angle limit (AC_Loiter get_angle_max_rad) and the lean limit
   AC_PosControl uses (get_lean_angle_max_rad). */
export function loiterAngleMaxRad(cfg = ARDUPILOT_LOITER) {
  const lean = (cfg.pscAngleMaxDeg > 0 ? cfg.pscAngleMaxDeg
    : Math.max(10, Math.min(80, cfg.atcAngleMaxDeg))) * D2R;
  return cfg.angleMaxDeg > 0 ? Math.min(cfg.angleMaxDeg * D2R, lean) : lean * 2 / 3;
}
function pscLeanMaxRad(cfg) {
  return (cfg.pscAngleMaxDeg > 0 ? cfg.pscAngleMaxDeg : Math.max(10, Math.min(80, cfg.atcAngleMaxDeg))) * D2R;
}

/* The stick held, per body axis, for which Loiter settles at the given
   speed: tan(angle_max s) = (v / LOIT_SPEED) tan(angle_max), from the
   balance of the pilot's acceleration and the drag in step 3. Exact for
   one axis, and for two while their combined lean stays inside the
   altitude-hold limit. */
export function loiterStickForSpeed(fwdMps, rightMps, cfg = ARDUPILOT_LOITER) {
  const th = loiterAngleMaxRad(cfg), t = Math.tan(th);
  const s = (v) => Math.atan((Number(v) || 0) / cfg.speedMps * t) / th;
  return { fwd: s(fwdMps), right: s(rightMps) };
}

/* State carried between steps: one per flight, kept across mode changes
   because ArduPilot's brake timer and lean limit are. */
export function makeLoiter(model, ctlGains = ARDUPILOT_GAINS, cfg = ARDUPILOT_LOITER) {
  const n = model.rotors.length;
  const thr0 = model.m * GRAV / (n * model.maxThrustPerRotorN);
  return {
    cfg, active: false,
    accelMaxRP: [ctlGains.accelMaxRadS2.roll, ctlGains.accelMaxRadS2.pitch],
    /* The flight starts in a steady hover, so the filtered lean limit
       starts where that hover has settled it. */
    altholdLean: Math.acos(Math.min(1, thr0 / cfg.angleLimitThrottleMax)),
    brakeTimerS: -Infinity,
    desAccel: [0, 0], predAccel: [0, 0],
    pred: [{ angle: 0, rate: 0, accel: 0 }, { angle: 0, rate: 0, accel: 0 }],
    brakeAccel: 0,
    posDes: [0, 0], velDes: [0, 0], accelDes: [0, 0],
    pid: { reset: true, e: [0, 0], d: [0, 0], i: [0, 0] },
    limit: [0, 0],
    errorMax: 0,
    out: { rollRad: 0, pitchRad: 0 },
  };
}

const altholdLeanRad = (L) => Math.max(L.altholdLean, L.cfg.angleLimitMinDeg * D2R);

/* AC_AttitudeControl_Multi update_althold_lean_angle_max, run once per
   step with the step's throttle as a fraction of full thrust, before
   angle boost. ArduPilot does this in every mode. */
export function loiterThrottle(L, throttleFrac, dt) {
  const target = Math.acos(Math.max(0, Math.min(1, throttleFrac / L.cfg.angleLimitThrottleMax)));
  L.altholdLean += dt / (dt + L.cfg.angleLimitTcS) * (target - L.altholdLean);
}

/* control.cpp rc_input_to_roll_pitch_rad. fwd +1 is the stick forward
   (nose down), right +1 rolls right. */
function sticksToLean(fwd, right, angleMax, angleLimit) {
  angleMax = Math.min(angleMax, 85 * D2R);
  let tx = -Math.tan(angleMax * -fwd), ty = Math.tan(angleMax * right);
  const lim = Math.tan(Math.max(10 * D2R, Math.min(angleMax, angleLimit)));
  const m = Math.hypot(tx, ty);
  if (m > lim) { tx *= lim / m; ty *= lim / m; }
  const pitchRad = -Math.atan(tx);
  return { pitchRad, rollRad: Math.atan(Math.cos(pitchRad) * ty) };
}

/* AC_Loiter set_pilot_desired_acceleration_rad. */
function setPilotAccel(L, lean, yaw, t, dt) {
  L.desAccel = leanToAccelNE(lean.rollRad, lean.pitchRad, yaw);
  if (L.desAccel[0] !== 0 || L.desAccel[1] !== 0) L.brakeTimerS = t;
  const want = [lean.rollRad, lean.pitchRad];
  for (let k = 0; k < 2; k++) {
    const p = L.pred[k];
    const err = Math.atan2(Math.sin(want[k] - p.angle), Math.cos(want[k] - p.angle));
    attitudeCommandModel(err, p, L.cfg.rateMaxDegS * D2R, L.accelMaxRP[k], L.cfg.inputTcS, dt);
    p.angle += p.rate * dt;
  }
  L.predAccel = leanToAccelNE(L.pred[0].angle, L.pred[1].angle, yaw);
}

/* ModeLoiter::init -> AC_Loiter::init_target, entered in flight: the
   position target is where the aircraft is, the desired velocity is the
   one it has, and the predictor starts from its attitude. */
function initLoiter(L, { pos, vel, roll, pitch, yaw }) {
  const c = L.cfg;
  L.errorMax = Math.min(invSqrtController(c.correctionSpeedMps, c.posP, c.accelMaxMps2), c.posErrorMaxM);
  const aMax = GRAV * Math.tan(Math.min(altholdLeanRad(L), pscLeanMaxRad(c)));
  const aT = leanToAccelNE(roll, pitch, yaw);
  limitAccelXY([0, 0], aT, aMax, c.limitAccelMinRef);
  L.posDes = [pos[0], pos[1]];
  L.velDes = [vel[0], vel[1]];
  L.accelDes = [0, 0];
  L.pid = { reset: true, e: [0, 0], d: [0, 0], i: [aT[0], aT[1]] };
  const im = Math.hypot(L.pid.i[0], L.pid.i[1]);
  if (im > c.velIMax) { L.pid.i[0] *= c.velIMax / im; L.pid.i[1] *= c.velIMax / im; }
  L.limit = [0, 0];
  L.predAccel = [aT[0], aT[1]];
  L.pred = [{ angle: roll, rate: 0, accel: 0 }, { angle: pitch, rate: 0, accel: 0 }];
  L.brakeAccel = 0;
  L.active = true;
}

/* One step of Loiter, in mode_loiter.cpp run()'s order. Returns the lean
   angles the attitude loop is to fly. `stick` is { fwd, right } in
   [-1, 1]; `state` is the simulation state (NED). */
export function loiterStep(L, { state, stick, t, dt }) {
  const c = L.cfg;
  const e = qToEuler([state[6], state[7], state[8], state[9]]);
  const yaw = e.yawRad;
  const pos = [state[0], state[1]], vel = [state[3], state[4]];
  const angleMax = loiterAngleMaxRad(c);
  const lean = sticksToLean(Math.max(-1, Math.min(1, Number(stick?.fwd) || 0)),
    Math.max(-1, Math.min(1, Number(stick?.right) || 0)), angleMax, altholdLeanRad(L));

  if (!L.active) {                                   // ModeLoiter::init
    setPilotAccel(L, lean, yaw, t, dt);
    initLoiter(L, { pos, vel, roll: e.rollRad, pitch: e.pitchRad, yaw });
  }
  setPilotAccel(L, lean, yaw, t, dt);

  /* AC_Loiter calc_desired_velocity */
  const gnd = Math.max(c.speedMps, c.speedMinMps);
  const pilotMax = (gnd / c.speedMps) * GRAV * Math.tan(angleMax);
  const v = [L.velDes[0] + L.predAccel[0] * dt, L.velDes[1] + L.predAccel[1] * dt];
  const accelDes = [L.desAccel[0], L.desAccel[1]];
  let sp = Math.hypot(v[0], v[1]);
  let braking = false;
  if (sp > 0) {
    const u = [v[0] / sp, v[1] / sp];
    const drag = pilotMax * sp / gnd;
    let brakeTarget = 0;
    if (t - L.brakeTimerS > Math.max(c.brakeDelayS, dt)) {
      brakeTarget = Math.max(0, Math.min(c.brakeAccelMps2, sqrtController(sp, 0.5 * c.velP, c.brakeJerkMps3, dt)));
      braking = true;
    }
    L.brakeAccel += Math.max(-c.brakeJerkMps3 * dt, Math.min(c.brakeJerkMps3 * dt, brakeTarget - L.brakeAccel));
    sp = Math.max(sp - (drag + L.brakeAccel) * dt, 0);
    v[0] = u[0] * sp; v[1] = u[1] * sp;
    accelDes[0] -= u[0] * L.brakeAccel; accelDes[1] -= u[1] * L.brakeAccel;
  }
  const vm = Math.hypot(v[0], v[1]);
  if (vm > gnd) { v[0] *= gnd / vm; v[1] *= gnd / vm; }
  L.posDes = [L.posDes[0] + v[0] * dt, L.posDes[1] + v[1] * dt];
  L.velDes = v;
  L.accelDes = accelDes;

  /* AC_PosControl NE_update_controller. The P stage (AC_P_2D) caps the
     error by moving the target toward the aircraft. */
  let ep = [L.posDes[0] - pos[0], L.posDes[1] - pos[1]];
  const em = Math.hypot(ep[0], ep[1]);
  if (L.errorMax > 0 && em > L.errorMax) {
    ep = [ep[0] * L.errorMax / em, ep[1] * L.errorMax / em];
    L.posDes = [pos[0] + ep[0], pos[1] + ep[1]];
  }
  const vP = sqrtController2(ep, c.posP, c.accelMaxMps2, 0);
  const vT = [vP[0] + L.velDes[0], vP[1] + L.velDes[1]];

  /* AC_PID_2D update_all, then update_i with last step's limit vector. */
  const pid = L.pid, raw = [vT[0] - vel[0], vT[1] - vel[1]];
  if (pid.reset) { pid.e = raw; pid.d = [0, 0]; pid.reset = false; }
  else {
    const aE = lowpassAlpha(dt, c.velFiltEHz), aD = lowpassAlpha(dt, c.velFiltDHz);
    const prev = pid.e;
    pid.e = [prev[0] + (raw[0] - prev[0]) * aE, prev[1] + (raw[1] - prev[1]) * aE];
    if (dt > 0) {
      const dr = [(pid.e[0] - prev[0]) / dt, (pid.e[1] - prev[1]) / dt];
      pid.d = [pid.d[0] + (dr[0] - pid.d[0]) * aD, pid.d[1] + (dr[1] - pid.d[1]) * aD];
    }
  }
  if (c.velI !== 0) {
    const di = [pid.e[0] * c.velI * dt, pid.e[1] * c.velI * dt];
    const len0 = Math.hypot(pid.i[0], pid.i[1]);
    pid.i = [pid.i[0] + di[0], pid.i[1] + di[1]];
    if (di[0] * L.limit[0] + di[1] * L.limit[1] > 0) {
      const l = Math.hypot(pid.i[0], pid.i[1]);
      if (l > len0) { pid.i = l > 0 ? [pid.i[0] * len0 / l, pid.i[1] * len0 / l] : [0, 0]; }
    }
    const l = Math.hypot(pid.i[0], pid.i[1]);
    if (l > c.velIMax) pid.i = [pid.i[0] * c.velIMax / l, pid.i[1] * c.velIMax / l];
  }
  const a = [
    c.velP * pid.e[0] + pid.i[0] + c.velD * pid.d[0] + c.velFF * vT[0] + L.accelDes[0],
    c.velP * pid.e[1] + pid.i[1] + c.velD * pid.d[1] + c.velFF * vT[1] + L.accelDes[1],
  ];
  const aMax = GRAV * Math.tan(Math.min(altholdLeanRad(L), pscLeanMaxRad(c)));
  const unbounded = [a[0], a[1]];
  const ref = [L.velDes[0] / c.pscSpeedNeMps, L.velDes[1] / c.pscSpeedNeMps];
  L.limit = limitAccelXY(ref, a, aMax, c.limitAccelMinRef) ? unbounded : [0, 0];
  const out = accelToLeanNE(a[0], a[1], yaw);
  L.out = { ...out, braking, accelNE: a, velDesNE: [L.velDes[0], L.velDes[1]], posDesNE: [L.posDes[0], L.posDes[1]] };
  return L.out;
}
