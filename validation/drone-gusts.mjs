/* =====================================================================
   DRONE GUSTS GATE — MIL-F-8785C's low-altitude wind in the Fly tab
   =====================================================================
   src/classes/drone/gusts.js gives the live flight a mean wind (3.7.3.2)
   and Dryden turbulence (3.7.1.2 with 3.7.3.4's intensities and figures
   10 and 11's scales). The standard prints spectra; the filters are
   derived there. This gate holds:

     1. THE STANDARD'S LAWS: the profile, the scales, the intensities, the
        figure-9 readings and the phase roughness, at numbers worked by
        hand, at both ends of the figures' printed range and outside it.
     2. THE DERIVATION: the correlation functions gusts.js generates are
        the printed spectra's transforms (quadrature); the two-state
        lateral filter's step reproduces the Dryden lateral correlation
        exactly at every lag, keeps the stationary covariance and adds
        noise with a valid covariance; a long seeded run has the stated
        intensities and correlations.
     3. THE FLIGHT: with a zero wind the wind-aware RK4 is dynamics.js's
        RK4 bit for bit; a calm wind leaves the flight as it was; in a
        steady wind a level drone drifts downwind exactly as the drag law
        says and Loiter holds the spot leaning into the wind by the drag
        to weight angle; turbulence is repeatable by seed and changes in
        flight without a restart.
     4. THE FLY TAB AND THE SOURCES: the controls, the HUD line, the
        notes on what is and is not modelled, and the imports.

   Run:  node validation/drone-gusts.mjs
   ===================================================================== */
import { readFileSync } from "node:fs";
import { buildModel, rk4, qToEuler } from "../src/classes/drone/dynamics.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { createFlight, stepFlight, sticksToTarget, initialSetpoint } from "../src/classes/drone/live-flight.js";
import {
  FT_M, KT_MPS, U20_KT, Z0_FT, LAW_RANGE_FT, MIL_F_8785C,
  meanWindMps, lowAltitudeTurbulence, lateralStep, LATERAL_P, LATERAL_C,
  makeWind, setWind, windStep, rk4Wind,
} from "../src/classes/drone/gusts.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

console.log("DRONE GUSTS GATE");
console.log("=".repeat(78));

/* ── 1. THE STANDARD'S LAWS ─────────────────────────────────────────── */
console.log("\n1. MIL-F-8785C 3.7.3, figures 9-11");
{
  check("the conversion factors are the definitions and figure 9's arrows read 15, 30 and 45 kt",
    FT_M === 0.3048 && KT_MPS === 1852 / 3600 && U20_KT.light === 15 && U20_KT.moderate === 30 && U20_KT.severe === 45,
    `${KT_MPS.toFixed(6)} m/s per kt`);
  check("3.7.3.2's roughness: 0.15 ft for Category C, 2.0 ft for other phases",
    Z0_FT.terminal === 0.15 && Z0_FT.other === 2.0);
  const u20 = 30 * KT_MPS;
  const at = (ft, z0) => meanWindMps(ft * FT_M, u20, z0) / KT_MPS;
  /* By hand: 30 ln(200/0.15) / ln(20/0.15) = 30 x 7.19544 / 4.89280 = 44.118 kt;
     30 ln(100) / ln(10) = 60.000 kt. */
  check("the log profile: u20 at 20 ft in either phase, 44.118 kt at 200 ft (Cat C), 60.000 kt at 200 ft (other)",
    Math.abs(at(20, 0.15) - 30) < 1e-9 && Math.abs(at(20, 2.0) - 30) < 1e-9
    && Math.abs(at(200, 0.15) - 44.118) < 5e-4 && Math.abs(at(200, 2.0) - 60) < 1e-9,
    `${at(200, 0.15).toFixed(4)} and ${at(200, 2.0).toFixed(4)} kt`);
  check("below z0 the wind is zero (the law's own zero), not reversed; calm stays calm",
    at(0.15, 0.15) === 0 && at(0.1, 0.15) === 0 && at(1.5, 2.0) === 0 && meanWindMps(30, 0, 0.15) === 0
    && at(0.3, 0.15) > 0);
  const t200 = lowAltitudeTurbulence(200 * FT_M, u20);
  check("figure 10 with the exponent 1.2: L_u = L_v = 725.8 ft at 200 ft (the curve reads about 750; \"12\" would give 8e7), L_w = h",
    Math.abs(t200.Lu / FT_M - 725.8) < 0.1 && t200.Lv === t200.Lu && Math.abs(t200.Lw / FT_M - 200) < 1e-9,
    `${(t200.Lu / FT_M).toFixed(2)} ft`);
  const t1000 = lowAltitudeTurbulence(1000 * FT_M, u20), t10 = lowAltitudeTurbulence(10 * FT_M, u20);
  check("the figures' top end: L_u = 1000 ft and sigma_u = sigma_w at 1000 ft",
    Math.abs(t1000.Lu / FT_M - 1000) < 1 && Math.abs(t1000.sigmaU / t1000.sigmaW - 1) < 1e-3,
    `${(t1000.Lu / FT_M).toFixed(2)} ft, ratio ${(t1000.sigmaU / t1000.sigmaW).toFixed(4)}`);
  check("figure 11's ground end: sigma_u / sigma_w = 1.963 at 10 ft (the curve starts near 2)",
    Math.abs(t10.sigmaU / t10.sigmaW - 1.963) < 1e-3 && t10.sigmaV === t10.sigmaU,
    `${(t10.sigmaU / t10.sigmaW).toFixed(4)}`);
  check("3.7.3.4: sigma_w = 0.1 u20 at every height",
    [10, 200, 1000].every((ft) => Math.abs(lowAltitudeTurbulence(ft * FT_M, u20).sigmaW - 0.1 * u20) < 1e-12));
  const lo = lowAltitudeTurbulence(1 * FT_M, u20), hi = lowAltitudeTurbulence(3000 * FT_M, u20);
  check("outside the printed 10-1000 ft the laws are held at their ends",
    LAW_RANGE_FT.min === 10 && LAW_RANGE_FT.max === 1000
    && lo.Lu === t10.Lu && lo.sigmaU === t10.sigmaU && lo.Lw === t10.Lw && hi.Lu === t1000.Lu && hi.sigmaU === t1000.sigmaU);
  check("the source is named with its status",
    /MIL-F-8785C/.test(MIL_F_8785C.document) && /1980/.test(MIL_F_8785C.document) && /superseded by MIL-STD-1797/.test(MIL_F_8785C.status));
}

/* ── 2. THE DERIVATION ──────────────────────────────────────────────── */
console.log("\n2. The Dryden processes, derived and generated");
{
  /* One-sided transform, (2/pi) int_0^inf R(xi) cos(Omega xi) dxi, by Simpson's rule
     out to 60 L, against the printed spectra with sigma = L = 1. */
  const transform = (R, W) => {
    const n = 120000, h = 60 / n;
    let s = R(0) + R(60) * Math.cos(W * 60);
    for (let i = 1; i < n; i++) { const x = i * h; s += (i % 2 ? 4 : 2) * R(x) * Math.cos(W * x); }
    return (2 / Math.PI) * s * h / 3;
  };
  const Ru = (x) => Math.exp(-x), Rv = (x) => (1 - x / 2) * Math.exp(-x);
  const Pu = (W) => (2 / Math.PI) / (1 + W * W), Pv = (W) => (1 / Math.PI) * (1 + 3 * W * W) / (1 + W * W) ** 2;
  const Ws = [0, 0.3, 1, 2.5, 7];
  const eu = Math.max(...Ws.map((W) => Math.abs(transform(Ru, W) - Pu(W)))), ev = Math.max(...Ws.map((W) => Math.abs(transform(Rv, W) - Pv(W))));
  check("exp(-xi/L) transforms to 3.7.1.2's Phi_u and (1 - xi/2L) exp(-xi/L) to its Phi_v and Phi_w",
    eu < 1e-6 && ev < 1e-6, `max error ${eu.toExponential(1)}, ${ev.toExponential(1)}`);

  const mul = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, _x, k) => s + A[i][k] * B[k][j], 0)));
  const T = (A) => A[0].map((_, j) => A.map((r) => r[j]));
  let worstCorr = 0, worstStat = 0, minDet = Infinity;
  for (const r of [1e-4, 0.01, 0.3, 2]) {
    const { phi, q } = lateralStep(r);
    const PP = mul(mul(phi, LATERAL_P), T(phi));
    worstStat = Math.max(worstStat, ...[0, 1].flatMap((i) => [0, 1].map((j) => Math.abs(PP[i][j] + q[i][j] - LATERAL_P[i][j]))));
    minDet = Math.min(minDet, (q[0][0] * q[1][1] - q[0][1] * q[1][0]) / (q[0][0] * q[0][0] + 1e-300));
    let Pk = LATERAL_P;
    for (let k = 0; k * r <= 6; k++) {
      const c = LATERAL_C, v = [Pk[0][0] * c[0] + Pk[0][1] * c[1], Pk[1][0] * c[0] + Pk[1][1] * c[1]];
      const corr = (c[0] * v[0] + c[1] * v[1]) / 2;
      const xi = k * r;                                   // in units of L
      worstCorr = Math.max(worstCorr, Math.abs(corr - (1 - xi / 2) * Math.exp(-xi)));
      Pk = mul(phi, Pk);
      if (k > 200000) break;
    }
  }
  check("the lateral filter's step gives sigma^2 (1 - xi/2L) exp(-xi/L) at every lag, for steps of 1e-4 L to 2 L",
    worstCorr < 1e-9, `max error ${worstCorr.toExponential(1)}`);
  check("the step keeps the stationary covariance (Phi P Phi^T + Q = P) and its noise covariance is valid",
    worstStat < 1e-14 && minDet > -1e-12, `${worstStat.toExponential(1)}, det/q11^2 >= ${minDet.toExponential(1)}`);
  const cPc = LATERAL_C[0] ** 2 * LATERAL_P[0][0] + 2 * LATERAL_C[0] * LATERAL_C[1] * LATERAL_P[0][1] + LATERAL_C[1] ** 2 * LATERAL_P[1][1];
  check("the output's variance is 2, so sigma / sqrt(2) scales it to sigma",
    Math.abs(cPc - 2) < 1e-14 && Math.abs(LATERAL_C[0] - Math.sqrt(3)) < 1e-15 && Math.abs(LATERAL_C[1] - (1 - Math.sqrt(3))) < 1e-15,
    `${cPc}`);

  /* A long seeded run, hovering in the mean wind at 30 m. The step is 50 ms
     here: the generation is exact at any step, and the run then covers
     about 2,000 vertical and 450 horizontal scale lengths, so an intensity
     is known to about 3 % and a correlation to about 0.03; a missing
     1/sqrt(2) moves an intensity by 41 % and the u law in place of the
     lateral one moves the correlation at one scale from 0.18 to 0.37. */
  const w = makeWind({ u20Mps: 10, fromDeg: 0, seed: 11 });
  const N = 300000, dt = 0.05, h = 30;
  const along = [], across = [], down = [];
  let last;
  for (let i = 0; i < N; i++) {
    windStep(w, { hM: h, vNED: [0, 0, 0], dt });
    last = w.last;
    /* From 000 the wind blows south: along it is -N, across it (to its right, west) is -E. */
    const to = Math.PI, eN = Math.cos(to), eE = Math.sin(to);
    along.push(last.gust[0] * eN + last.gust[1] * eE);
    across.push(-last.gust[0] * eE + last.gust[1] * eN);
    down.push(last.gust[2]);
  }
  const sd = (a) => { const m = a.reduce((s, x) => s + x, 0) / a.length; return [m, Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length)]; };
  const corrAt = (a, k) => { const [m, s] = sd(a); let c = 0; for (let i = 0; i + k < a.length; i++) c += (a[i] - m) * (a[i + k] - m); return c / (a.length - k) / s ** 2; };
  const [mu, su] = sd(along), [mv, sv] = sd(across), [mw, sw] = sd(down);
  check("the run's intensities are sigma_u, sigma_v, sigma_w within 6 %, about a zero mean",
    rel(su, last.sigmaU) < 0.06 && rel(sv, last.sigmaV) < 0.06 && rel(sw, last.sigmaW) < 0.06
    && Math.abs(mu) < 0.1 * last.sigmaU && Math.abs(mv) < 0.1 * last.sigmaV && Math.abs(mw) < 0.1 * last.sigmaW,
    `${su.toFixed(3)}/${last.sigmaU.toFixed(3)}, ${sv.toFixed(3)}/${last.sigmaV.toFixed(3)}, ${sw.toFixed(3)}/${last.sigmaW.toFixed(3)} m/s`);
  const V = last.meanMps;
  const ku = Math.round(last.Lu / (V * dt)), kv = Math.round(last.Lv / (V * dt)), kw = Math.round(last.Lw / (V * dt));
  const cu = corrAt(along, ku), cv = corrAt(across, kv), cw = corrAt(down, kw), cw2 = corrAt(down, 2 * kw);
  check("one scale length downstream the correlation is exp(-1) along the wind and exp(-1)/2 across and down; two scales down it is 0",
    Math.abs(cu - Math.exp(-1)) < 0.04 && Math.abs(cv - Math.exp(-1) / 2) < 0.04 && Math.abs(cw - Math.exp(-1) / 2) < 0.04 && Math.abs(cw2) < 0.04,
    `${cu.toFixed(3)}, ${cv.toFixed(3)}, ${cw.toFixed(3)}; ${cw2.toFixed(3)}`);
  check("the time base is the airspeed against the mean wind: hovering in it, the speed is the mean wind's",
    Math.abs(last.airspeed - V) < 1e-12 && V > 0, `${V.toFixed(3)} m/s`);

  /* The noise each step adds, seen where it matters: a step of about two
     lateral scale lengths, so the states are mostly new noise. Their
     covariance must stay P = [[1, 1/2], [1/2, 1/2]]; 100,000 nearly
     independent draws know it to about 1 %. A noise factor that leaves out
     the cross term puts 0.71 where 0.5 belongs. */
  const wl = makeWind({ u20Mps: 10, fromDeg: 0, seed: 5 });
  const hL = 30, tbL = lowAltitudeTurbulence(hL, 10), Vl = meanWindMps(hL, 10, Z0_FT.terminal);
  const dtL = 2 * tbL.Lv / Vl;
  let c11 = 0, c12 = 0, c22 = 0;
  const NL = 100000;
  for (let i = 0; i < NL; i++) {
    windStep(wl, { hM: hL, vNED: [0, 0, 0], dt: dtL });
    c11 += wl.yv[0] ** 2; c12 += wl.yv[0] * wl.yv[1]; c22 += wl.yv[1] ** 2;
  }
  c11 /= NL; c12 /= NL; c22 /= NL;
  check("at a step of two scale lengths the lateral states keep the covariance [[1, 1/2], [1/2, 1/2]] within 3 %",
    rel(c11, 1) < 0.03 && rel(c12, 0.5) < 0.03 && rel(c22, 0.5) < 0.03,
    `${c11.toFixed(3)}, ${c12.toFixed(3)}, ${c22.toFixed(3)}`);

  /* The axes: u along the wind, v to its right, w down. A wind from 000
     blows south, so its right is west. */
  const wa = makeWind({ u20Mps: 10, fromDeg: 0, seed: 1 });
  const ax = (xu, yv, yw) => { wa.xu = xu; wa.yv = yv; wa.yw = yw; windStep(wa, { hM: 30, vNED: [0, 0, 0], dt: 0 }); return wa.last.gust; };
  const gu = ax(1, [0, 0], [0, 0]), gv = ax(0, [1, 1], [0, 0]), gw = ax(0, [0, 0], [1, 1]);
  const tA = lowAltitudeTurbulence(30, 10);
  check("the gust axes: u along the wind (south), v to its right (west), w down",
    Math.abs(gu[0] + tA.sigmaU) < 1e-12 && Math.abs(gu[1]) < 1e-12 && gu[2] === 0
    && Math.abs(gv[0]) < 1e-12 && Math.abs(gv[1] + tA.sigmaV / Math.SQRT2) < 1e-12 && gv[2] === 0
    && gw[0] === 0 && gw[1] === 0 && Math.abs(gw[2] - tA.sigmaW / Math.SQRT2) < 1e-12,
    `u ${gu.map((x) => x.toFixed(2))}, v ${gv.map((x) => x.toFixed(2))}, w ${gw.map((x) => x.toFixed(2))}`);
}

/* ── 3. THE FLIGHT ──────────────────────────────────────────────────── */
console.log("\n3. The wind in the live flight");
const DD = { motorTimeConstantS: 0.05, bodyDragCoefficient: 1.0 };
const pack = assemblePack(BATTERIES.find((b) => b.id === "molicel-inr21700-p42a"), { series: 6, parallel: 3, overheadFraction: 0.15 });
const prop = findPropeller("apce_14x7_static_1006od");
const declared = { structureMassKg: 0.6, usableFraction: 0.85, avionicsMassKg: 0.15, avionicsPowerW: 8, thrustToWeightRequired: 2.0 };
const frame = FRAMES.find((f) => f.frameClass === "QUAD" && f.frameType === "X");
const selection = {
  rotors: 4, propeller: prop, propellerMassG: 45, motor: MODELLABLE_MOTORS.find((m) => m.model === "KDE4213XF-360"),
  esc: ESCS.find((e) => e.continuous_current_a >= 40) ?? ESCS[0], powerModule: POWER_DISTRIBUTION.find((m) => m.id === "holybro-pm02-v3"),
  battery: pack, packVoltageV: pack.voltagePrintedV, packCells: 6,
};
const sizing = sizeDrone({ mission: { payloadKg: 0.5, hoverEnduranceMin: 15 }, selection, declared });
const model = buildModel({ sizing, airframe: buildAirframe({ frame, propellerDiameterM: prop.diameterM, tipGapFraction: 0.10 }), declared: DD });
const fly = (opts, seconds, mode, sticks = () => ({})) => {
  const f = createFlight({ model, startAltitudeM: 10, ...opts });
  let sp = initialSetpoint(f);
  const rows = [];
  const n = Math.round(seconds / f.dt);
  for (let i = 0; i < n && !f.ended; i++) {
    sp = sticksToTarget(sp, sticks(i * f.dt), f.dt, { mode });
    const r = stepFlight(f, sp);
    if (r) rows.push(r);
  }
  return { f, rows };
};
{
  let same = true, k = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let t = 0; t < 50; t++) {
    const s = [rnd() * 10, rnd() * 10, -rnd() * 20, rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 4 - 2];
    const q = [1 + rnd(), rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], n = Math.hypot(...q);
    const state = [...s, ...q.map((x) => x / n), rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
    const thr = model.rotors.map(() => model.hoverThrustPerRotorN * (0.6 + 0.8 * rnd()));
    const a = rk4(state, model, thr, 0.002), b = rk4Wind(state, model, thr, 0.002, [0, 0, 0]);
    for (let i = 0; i < 13; i++) { k++; if (!Object.is(a[i], b[i])) same = false; }
  }
  check("with a zero wind, the wind-aware RK4 is dynamics.js's rk4 bit for bit (50 random states)", same, `${k} numbers`);

  const sticks = (t) => ({ pitch: t < 1 ? 1 : 0, roll: t > 2 && t < 3 ? -1 : 0, yaw: t > 3 ? 0.5 : 0, climb: t > 4 ? 1 : 0 });
  const a = fly({}, 5, "stabilize", sticks), b = fly({ wind: { u20Mps: 0 } }, 5, "stabilize", sticks);
  const strip = (r) => { const { windNED, meanWindMps: m, airspeedMps, ...rest } = r; return rest; };
  check("a calm wind leaves the flight as it was: every row equal to the still-air flight's",
    a.rows.length === b.rows.length && JSON.stringify(a.rows) === JSON.stringify(b.rows.map(strip)), `${a.rows.length} rows`);
  check("still air has no wind columns; a given wind adds them",
    !("windNED" in a.rows[0]) && Array.isArray(b.rows[0].windNED) && b.rows[0].meanWindMps === 0);

  /* A level drone in a steady wind along body y (from 270, yaw 0): the
     body-axis drag gives m dv/dt = k (W - v)^2, k = rho Cd A / 2, so
     W - v(t) = 1 / (1/W + k t / m). */
  const W = meanWindMps(10, 6, Z0_FT.terminal);
  const st = fly({ wind: { u20Mps: 6, fromDeg: 270, turbulence: false } }, 120, "stabilize");
  const r = st.rows[st.rows.length - 1];
  const kq = 0.5 * model.rho * model.cBody * model.areaM2;
  const gap = 1 / (1 / W + kq * r.t / model.m);
  check("Stabilize, level, in a steady wind from 270: the drone drifts east and W - v follows 1 / (1/W + k t / m)",
    r.y > 100 && Math.abs(r.vx) < 1e-6 && rel(W - r.vy, gap) < 0.01 && Math.abs(r.altitudeM - 10) < 0.05,
    `after ${r.t.toFixed(0)} s: ${(W - r.vy).toFixed(4)} m/s against ${gap.toFixed(4)}`);
  const lo = fly({ wind: { u20Mps: 6, fromDeg: 270, turbulence: false } }, 60, "loiter");
  const e = qToEuler([lo.f.state[6], lo.f.state[7], lo.f.state[8], lo.f.state[9]]);
  const lean = Math.atan(kq * W * W / (model.m * 9.80665));
  check("Loiter holds the spot and leans into the wind by the drag to weight angle",
    Math.hypot(lo.f.state[0], lo.f.state[1]) < 0.5 && e.rollRad < 0 && rel(-e.rollRad, lean) < 0.03,
    `${(-e.rollRad * 180 / Math.PI).toFixed(3)}° against ${(lean * 180 / Math.PI).toFixed(3)}°, ${Math.hypot(lo.f.state[0], lo.f.state[1]).toFixed(3)} m off`);

  const gust = (seed) => fly({ wind: { u20Mps: U20_KT.moderate * KT_MPS, fromDeg: 200, seed } }, 30, "loiter");
  const g1 = gust(1), g1b = gust(1), g2 = gust(2);
  const moved = Math.max(...g1.rows.map((x) => Math.hypot(x.x, x.y)));
  check("in moderate turbulence Loiter flies on, is pushed about and recovers within a few metres",
    !g1.f.ended && moved > 0.05 && moved < 10 && g1.rows.every((x) => Number.isFinite(x.altitudeM)),
    `${moved.toFixed(2)} m at most`);
  check("the same seed meets the same gusts; another seed other gusts",
    JSON.stringify(g1.rows) === JSON.stringify(g1b.rows) && JSON.stringify(g1.rows) !== JSON.stringify(g2.rows));

  const w = makeWind({ u20Mps: 5, fromDeg: 90, seed: 3 });
  windStep(w, { hM: 20, vNED: [0, 0, 0], dt: 0.002 });
  const xu = w.xu, m1 = w.last.meanMps;
  setWind(w, { u20Mps: 10 });
  windStep(w, { hM: 20, vNED: [0, 0, 0], dt: 0.002 });
  check("a wind change applies at the next step and the gust carries on from where it was",
    Math.abs(w.last.meanMps - 2 * m1) < 1e-12 && w.xu !== xu && Math.abs(w.last.gust[0]) > 0
    && Math.abs(w.last.meanNED[0]) < 1e-9 && w.last.meanNED[1] < 0,
    `mean ${m1.toFixed(3)} -> ${w.last.meanMps.toFixed(3)} m/s, blowing west`);
}

/* ── 4. THE FLY TAB AND THE SOURCES ─────────────────────────────────── */
console.log("\n4. The Fly tab and the sources");
{
  const tab = readFileSync(new URL("../src/classes/drone/build-fly/FlyTab.jsx", import.meta.url), "utf8");
  const gsrc = readFileSync(new URL("../src/classes/drone/gusts.js", import.meta.url), "utf8");
  const lsrc = readFileSync(new URL("../src/classes/drone/live-flight.js", import.meta.url), "utf8");
  const dyn = readFileSync(new URL("../src/classes/drone/dynamics.js", import.meta.url), "utf8");
  check("the Fly tab offers calm and figure 9's three levels, the flight phase's roughness and the turbulence switch",
    /\["light", "Light", U20_KT\.light\]/.test(tab) && /\["moderate", "Moderate", U20_KT\.moderate\]/.test(tab)
    && /\["severe", "Severe", U20_KT\.severe\]/.test(tab) && /\["calm", "Calm", 0\]/.test(tab)
    && /z0Ft: Z0_FT\[surface\]/.test(tab) && /Turbulence \(Dryden\)/.test(tab));
  check("the flight is created with the wind and a change is handed to it in flight",
    /createFlight\(\{ model, startAltitudeM: 2, energy, obstacles, wind: windRef\.current \}\)/.test(tab)
    && tab.includes("useEffect(() => { if (flightRef.current?.wind) setWind(flightRef.current.wind, wind); }, [wind]);")
    && /wind=\{wind\}/.test(tab));
  check("the HUD shows the wind's bearing, its mean, the gust and the airspeed",
    /data-hud="wind"/.test(tab) && /WIND \{String/.test(tab) && /AIR \{num\(hud\.wind\.air/.test(tab));
  check("the notes name the standard and its status, say the rotors do not feel the wind and name what is left out",
    /MIL-F-8785C, 1980, since superseded by MIL-STD-1797/.test(tab) && /The rotors do not feel it/.test(tab)
    && /discrete gusts \(3\.7\.3\.5\)/.test(tab) && /\(3\.7\.3\.3\)/.test(tab)
    && /Not modelled\..*Wind.*voltage sag.*ground effect.*take-off/.test(tab));
  const imports = (s) => [...s.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  check("gusts.js imports only dynamics.js, and only its derivative",
    imports(gsrc).length === 1 && imports(gsrc)[0] === "./dynamics.js" && /import \{ derivative \} from "\.\/dynamics\.js"/.test(gsrc)
    && !/function\s+derivative\b/.test(gsrc), imports(gsrc).join(", "));
  check("rk4Wind repeats rk4's arithmetic line for line",
    [/const k2 = f\(add\(state, k1, dt \/ 2\)\);/, /const k4 = f\(add\(state, k3, dt\)\);/].every((re) => re.test(gsrc))
    && gsrc.includes("const out = state.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));")
    && dyn.includes("const out = state.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));")
    && dyn.includes("const qNorm = (q) => { const n = Math.hypot(...q); return q.map((x) => x / n); };")
    && gsrc.includes("const qNorm = (q) => { const n = Math.hypot(...q); return q.map((x) => x / n); };"));
  check("live-flight.js runs rk4 itself when no wind is given",
    lsrc.includes("f.state = air ? rk4Wind(state, model, f.thrusts, dt, air) : rk4(state, model, f.thrusts, dt);")
    && lsrc.includes("wind: wind ? makeWind(wind) : null,"));
}

console.log("\n" + "=".repeat(78));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
