/* =====================================================================
   FLIGHT SHEET MODEL — every number and every motion on the 3D sheet
   =====================================================================
   Pure functions over physics.js and the training context. The 3D scene
   (scene.js) draws what this returns and computes nothing of its own, so
   validation/pilot-training.mjs can check the sheet in Node: the state
   against physics.js, and the animated heading and path against the
   turn rate and radius the handbook relations give.

   WHAT IS COMPUTED (and checked):
     n = 1/cos φ; CL needed = n W / (q S); Vs at this weight = Vs √(W/W0);
     Vs √n in this turn; stalled exactly when V < Vs √n (CL needed > CLmax);
     turn radius and rate (PHAK 5-39); time for 360°.
   WHAT IS DRAWN, NOT COMPUTED (and labelled so on the sheet):
     α below the stall is read off module 1's ILLUSTRATIVE lift curve at
       the same fraction of CLmax (the curve is a teaching shape, not this
       wing's polar); α past the stall, the nose drop, the buffet, the
       reduced lift and the separated wake are a drawn picture of a stall.
     The airplane flies landing flaps at every speed: it is the only
       configuration with a Sizer CLmax, and no clean CLmax or
       flap-extension speed is invented.
     Sea level, standard day: TAS = CAS, so the KCAS on the slider is the
       true airspeed the turn relations need.
   ===================================================================== */
import {
  KT_TO_FPS, loadFactorFromBank, bankForLoadFactor, requiredCl, stallSpeedAtWeight, acceleratedStallSpeed,
  illustrativeCl, ILLUSTRATIVE_CRITICAL_AOA_DEG, turnRadiusFt, turnRateDegPerSec,
} from "../physics.js";

/* What the sheet draws on, as printed folio and FAA PDF page; the pilot
   gate checks each against the durable source map like a lesson's refs. */
export const SHEET_REFS = Object.freeze([
  { unit: "PHAK-5-02", printed: "5-3 to 5-5", pdf: [100, 102] },
  { unit: "PHAK-5-13", printed: "5-33 to 5-34", pdf: [130, 131] },
  { unit: "PHAK-5-14", printed: "5-35", pdf: 132 },
  { unit: "PHAK-5-15", printed: "5-38", pdf: 135 },
  { unit: "PHAK-5-16", printed: "5-39", pdf: 136 },
  { unit: "PHAK-10-01", printed: "10-1 to 10-2", pdf: [245, 246] },
  { unit: "AFH-5-03", printed: "5-9", pdf: 114 },
  { unit: "AFH-5-07", printed: "5-19", pdf: 124 },
  { unit: "AFH-10-01", printed: "10-2", pdf: 211 },
]);

export const SHEET_BANK_MAX_DEG = 70;
export const SHEET_WEIGHT_MIN_PCT = 60;
export const SHEET_WEIGHT_MAX_PCT = 100;    // design gross: the sheet never loads the airplane above it
const fin = (x) => typeof x === "number" && Number.isFinite(x);

/* The aircraft the sheet flies, from the training context only. */
export function sheetAircraft(tc) {
  if (!tc || !tc.available) return { ok: false, reason: tc?.reason ?? "No training context." };
  const v = tc.values;
  const ac = {
    weightLb: v.weightLb?.value, wingAreaFt2: v.wingAreaFt2?.value, wingLoadingPsf: v.wingLoadingPsf?.value,
    stallLandingKt: v.stallLandingKt?.value, clMaxLanding: v.clMaxLanding?.value, rhoSlug: v.rhoSeaLevel?.value,
    limitLoadFactor: fin(v.limitLoadFactor?.value) ? v.limitLoadFactor.value : null,
  };
  const need = ["weightLb", "wingAreaFt2", "stallLandingKt", "clMaxLanding", "rhoSlug"];
  if (!need.every((k) => fin(ac[k]) && ac[k] > 0)) return { ok: false, reason: "A value the sheet needs is missing from the training context." };
  return { ok: true, ac: Object.freeze(ac) };
}

/* Slider range in whole knots, from the stall speed: 0.8 Vs to 2.4 Vs. */
export const speedRange = (ac) => ({ min: Math.floor(0.8 * ac.stallLandingKt), max: Math.ceil(2.4 * ac.stallLandingKt) });

/* α on the illustrative curve at a CL fraction f of its peak (0 ≤ f ≤ 1),
   by bisection on illustrativeCl so the sheet cannot drift from module 1. */
const A_LO = -2;
function alphaOnCurve(f) {
  const target = 1.5 * Math.max(0, Math.min(1, f));
  let lo = A_LO, hi = ILLUSTRATIVE_CRITICAL_AOA_DEG;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; (illustrativeCl(mid) < target ? (lo = mid) : (hi = mid)); }
  return (lo + hi) / 2;
}

export function flightState(ac, { speedKt, bankDeg, weightPct }) {
  const W = ac.weightLb * weightPct / 100;
  const n = loadFactorFromBank(bankDeg);
  const clReq = n === null ? null : requiredCl({ weightLb: n * W, rhoSlug: ac.rhoSlug, speedKt, areaFt2: ac.wingAreaFt2 });
  const vsW = stallSpeedAtWeight(ac.stallLandingKt, ac.weightLb, W);
  const vsTurn = n === null || vsW === null ? null : acceleratedStallSpeed(vsW, n);
  if ([n, clReq, vsW, vsTurn].some((x) => x === null)) return null;
  const qPsf = 0.5 * ac.rhoSlug * (speedKt * KT_TO_FPS) ** 2;
  const ratio = clReq / ac.clMaxLanding;
  const stalled = speedKt < vsTurn;
  /* drawn: past the stall α runs on beyond the critical angle and lift
     falls along the illustrative curve's post-stall branch */
  const alphaDeg = stalled ? Math.min(25, ILLUSTRATIVE_CRITICAL_AOA_DEG + 2 + 14 * (ratio - 1)) : alphaOnCurve(ratio);
  const liftShare = stalled ? (illustrativeCl(alphaDeg) / 1.5) / ratio : 1;   // L / (n W), drawn
  const radiusFt = turnRadiusFt(speedKt, bankDeg);
  const rateDegS = turnRateDegPerSec(speedKt, bankDeg);
  return {
    speedKt, bankDeg, weightPct, W, n, qPsf, clReq, ratio, vsW, vsTurn, stalled, marginKt: speedKt - vsTurn,
    alphaDeg, alphaComputed: !stalled, liftShare, liftOverW: n * liftShare,
    radiusFt, rateDegS, t360S: rateDegS > 0 ? 360 / rateDegS : null,
    centripetalOverW: n * Math.sin(bankDeg * Math.PI / 180),
  };
}

/* Where this speed and weight stall in a turn: Vs √n = V. */
export function stallBankDeg(ac, speedKt, weightPct) {
  const vsW = stallSpeedAtWeight(ac.stallLandingKt, ac.weightLb, ac.weightLb * weightPct / 100);
  if (vsW === null) return null;
  if (speedKt <= vsW) return 0;
  return bankForLoadFactor((speedKt / vsW) ** 2);
}
/* The weight (% of design gross) above which this speed and bank stall. */
export function stallWeightPct(ac, speedKt, bankDeg) {
  const n = loadFactorFromBank(bankDeg);
  return n === null ? null : 100 * (speedKt / (ac.stallLandingKt * Math.sqrt(n))) ** 2;
}

/* ── PROCEDURES ───────────────────────────────────────────────────────
   Key frames [t s, speed × Vs, bank °, weight %], speeds as multiples of
   the design-gross landing-flap stall speed so a re-sized trainer keeps
   the same lesson. Notes and predictions are computed, never typed. */
const r1 = (x) => Math.round(x * 2) / 2;
export const PROCEDURES = Object.freeze([
  { id: "level", title: "Level flight", keys: [[0, 2.0, 0, 100], [6, 2.0, 0, 100]],
    note: (ac) => `${r1(2 * ac.stallLandingKt)} kt · α small` },
  { id: "steep", title: "Steep turn 45°", keys: [[0, 2.0, 0, 100], [2, 2.0, 0, 100], [5, 2.0, 45, 100], [16, 2.0, 45, 100]],
    note: (ac) => { const s = flightState(ac, { speedKt: r1(2 * ac.stallLandingKt), bankDeg: 45, weightPct: 100 }); return `n ${s.n.toFixed(2)} · 360° in ${Math.round(s.t360S)} s`; } },
  { id: "slow", title: "Slow flight", keys: [[0, 1.45, 0, 100], [6, 1.1, 0, 100], [10, 1.1, 0, 100], [13, 1.1, 15, 100], [18, 1.1, 15, 100]],
    note: (ac) => `${r1(1.1 * ac.stallLandingKt)} kt · α near critical` },
  { id: "accel", title: "Accelerated stall", keys: [[0, 1.4, 0, 100], [2, 1.4, 0, 100], [11, 1.4, 66, 100], [13.5, 1.4, 66, 100], [16, 1.4, 25, 100], [19, 1.4, 25, 100]],
    note: (ac) => `${r1(1.4 * ac.stallLandingKt)} kt · Vs√n = V`,
    predict: (ac) => { const v = r1(1.4 * ac.stallLandingKt), b = stallBankDeg(ac, v, 100); return { text: `Predicted stall at ${b.toFixed(1)}° of bank: n = (V / Vs)² = ${(1 / Math.cos(b * Math.PI / 180)).toFixed(2)}, where Vs√n = ${v.toFixed(1)} kt`, bankDeg: b }; } },
  { id: "weight", title: "Heavy vs light", keys: [[0, 1.05, 0, 60], [3, 1.05, 35, 60], [6, 1.05, 35, 60], [16, 1.05, 35, 100], [19, 1.05, 35, 100], [24, 1.05, 35, 75]],
    note: (ac) => `${r1(1.05 * ac.stallLandingKt)} kt, 35° · Vs ∝ √W`,
    predict: (ac) => { const v = r1(1.05 * ac.stallLandingKt), w = stallWeightPct(ac, v, 35); return { text: `Predicted stall above ${w.toFixed(1)} % of design gross at ${v.toFixed(1)} kt and 35°`, weightPct: w }; } },
]);

/* Controls at time t of a procedure (smoothstep between key frames). */
export function procedureAt(ac, proc, t) {
  const k = proc.keys;
  let a = k[k.length - 1], b = a;
  for (let j = 0; j < k.length - 1; j++) if (t >= k[j][0] && t <= k[j + 1][0]) { a = k[j]; b = k[j + 1]; break; }
  const f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 1, e = f * f * (3 - 2 * f);
  const lerp = (i) => a[i] + (b[i] - a[i]) * e;
  return { speedKt: r1(lerp(1) * ac.stallLandingKt), bankDeg: Math.round(lerp(2) * 10) / 10, weightPct: Math.round(lerp(3)), done: t >= k[k.length - 1][0] };
}

/* ── MOTION ───────────────────────────────────────────────────────────
   The controls are smoothed by critically damped springs (roll rate held
   under 30 °/s, as a trainer rolls), then the airplane flies the state at
   the smoothed controls: heading changes at exactly the turn rate and the
   CG advances at the true airspeed, so the path is a circle of exactly
   the turn radius. Past the stall the drawn lift share reduces the turn
   rate and the nose falls (drawn). Units: ft, s, degrees, % of gross. */
const spring = (s, target, w, dt, vmax = Infinity) => {
  const a = w * w * (target - s.x) - 2 * w * s.v;
  s.v = Math.max(-vmax, Math.min(vmax, s.v + a * dt)); s.x += s.v * dt;
};
export function createMotion(controls) {
  return { V: { x: controls.speedKt, v: 0 }, B: { x: controls.bankDeg, v: 0 }, Wp: { x: controls.weightPct, v: 0 },
    alpha: { x: 4, v: 0 }, drop: { x: 0, v: 0 }, buffet: 0, headingDeg: 0, x: 0, z: 0, propRev: 0, state: null };
}
export function stepMotion(m, ac, controls, dt) {
  spring(m.V, controls.speedKt, 1.1, dt, 6);
  spring(m.B, controls.bankDeg, 2.4, dt, 30);
  spring(m.Wp, controls.weightPct, 1.6, dt, 15);
  const s = flightState(ac, { speedKt: m.V.x, bankDeg: Math.max(0, m.B.x), weightPct: m.Wp.x });
  if (!s) return m.state;
  spring(m.alpha, s.alphaDeg, 4.2, dt);
  spring(m.drop, s.stalled ? 13 : 0, s.stalled ? 1.3 : 0.8, dt);
  const shake = s.ratio > 0.9 ? Math.min(1, (s.ratio - 0.9) / 0.1) * (s.stalled ? 1.6 : 0.5) : 0;
  m.buffet += (shake - m.buffet) * Math.min(1, dt * 4);
  const gammaRad = -m.drop.x * Math.PI / 180;
  /* the CG advances along the MID-STEP heading, the chord of the arc, so
     the drawn path stays on the computed circle (not a spiral) */
  const dPsi = s.rateDegS * s.liftShare * dt;                            // turning right with positive bank
  const psi = (m.headingDeg + dPsi / 2) * Math.PI / 180, vFps = s.speedKt * KT_TO_FPS * Math.cos(gammaRad);
  m.x += vFps * Math.cos(psi) * dt;                                      // north
  m.z += vFps * Math.sin(psi) * dt;                                      // east
  m.headingDeg += dPsi;
  m.propRev = (m.propRev + dt * 2300 / 60) % 1;                         // drawn: a nominal 2,300 rpm
  m.state = { ...s, gammaDeg: -m.drop.x, alphaShownDeg: m.alpha.x, rollRateDegS: m.B.v };
  return m.state;
}
