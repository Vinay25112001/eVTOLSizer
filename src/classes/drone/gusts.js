/* =====================================================================
   WIND AND GUSTS FOR THE LIVE FLIGHT — MIL-F-8785C's low-altitude model
   =====================================================================
   The Fly tab's flight had no wind. This adds the mean wind and the
   continuous turbulence of MIL-F-8785C (5 November 1980), section 3.7.3,
   "Low-altitude disturbance model", read from the page images of the
   copy kept beside this work. The standard was superseded by MIL-STD-1797;
   its turbulence model is the one used here because it is the one whose
   text is on hand, and the record says so.

   WHAT THE STANDARD GIVES (page numbers are the printed ones)
   - 3.7.3.1 (p51), figure 9 (p52): u20, the wind 20 ft above the ground,
     with the values to use for light, moderate and severe disturbance
     marked by arrows on a probability plot. U20_KT holds those arrows as
     read off the plot (about 15, 30 and 45 kt): graph readings, not
     printed numbers.
   - 3.7.3.2 (p51): the mean wind profile
         u_w = u20 ln(h / z0) / ln(20 / z0),   h and z0 in feet,
     z0 = 0.15 ft for Category C flight phases (take-off, approach,
     landing), 2.0 ft for the other flight phases. Below h = z0 the law
     would turn the wind round; here it is zero there, the height at which
     the law itself reaches zero, so the profile is continuous.
   - 3.7.3.4 (p53): turbulence of the 3.7.1.1 or 3.7.1.2 form, with
         sigma_w = 0.1 u20,
     sigma_u = sigma_v from figure 11 (p56) and the scale lengths from
     figure 10 (p55). The figures print their curves' laws:
         L_u = L_v = h / (0.177 + 0.000823 h)^1.2        10 < h < 1000 ft
         L_w = h                                          (plotted line)
         sigma_u / sigma_w = sigma_v / sigma_w = 1 / (0.177 + 0.000823 h)^0.4
     The scan prints the scale law's exponent as "12"; the plotted curve
     fixes it at 1.2 (h = 200 ft gives 726 ft, the curve reads about 750;
     "12" would give 8e7 ft). Heights below 10 ft are taken at 10 ft and
     above 1000 ft at 1000 ft for these two laws, their printed range.
   - 3.7.1.2 (p47), the Dryden form, Omega the spatial frequency (rad/ft):
         Phi_u = sigma_u^2 (2 L_u / pi) / (1 + (L_u Omega)^2)
         Phi_v = sigma_v^2 (L_v / pi) (1 + 3 (L_v Omega)^2) / (1 + (L_v Omega)^2)^2
         Phi_w: as Phi_v with w for v.
     3.7.1 (p45) prefers the von Karman form where feasible and permits the
     Dryden form; the Dryden form is used because it has a finite-state
     realisation and the von Karman form does not.

   WHAT IS DERIVED HERE, NOT TRANSCRIBED. The standard prints spectra, not
   filters. Each spectrum is the Fourier transform of a correlation
   function along the flight path, distance xi:
         u:     R(xi) = sigma^2 exp(-xi / L)
         v, w:  R(xi) = sigma^2 (1 - xi / (2 L)) exp(-xi / L)
   (one-sided transform: 2 sigma^2 L / (pi (1 + (L Omega)^2)) for the
   first; sigma^2 (L / pi)(1 + 3 (L Omega)^2) / (1 + (L Omega)^2)^2 for the
   second, which validation/drone-gusts.mjs checks by quadrature). Flying
   through a frozen field at speed V turns distance into time, xi = V t,
   so the time constant is T = L / V. Each process is generated EXACTLY at
   the integration step h, not by an Euler step of a filter:
   - u: a first-order Gauss-Markov sequence, x' = a x + sqrt(1 - a^2) n,
     a = exp(-h / T), n a unit normal draw.
   - v, w: two first-order lags in series driven by the same kind of
     noise, y1 -> y2, with output sqrt(3) y1 + (1 - sqrt(3)) y2. That is the
     filter (1 + sqrt(3) T s) / (1 + T s)^2, the Dryden lateral shape. Its
     stationary covariance, scaled so y1 has unit variance, is
     P = [[1, 1/2], [1/2, 1/2]] for ANY T, and the output variance is then
     2, so the output is multiplied by sigma / sqrt(2). The step is
     z' = Phi z + w with Phi = exp(A h) = [[a, 0], [r a, a]], r = h / T,
     and w drawn with covariance Q = P - Phi P Phi^T, written out below with
     expm1 so it keeps its digits when r is small. The correlation this
     produces at a lag of k steps is (sigma^2/2) a^k (2 - k r), which is
     sigma^2 (1 - xi/(2L)) exp(-xi/L) at xi = k h V: the gate checks it.
   Because the states are kept at unit variance whatever T is, a change of
   airspeed or height (so of T, L and sigma) changes the gust smoothly:
   only the output scale and the next step's Phi move.

   CLAUDE'S CHOICES, STATED (the user's "dont wait for me", 2026-12-28)
   - V, the speed through the frozen field, is the airspeed relative to
     the MEAN wind at the drone. A drone hovering in a 10 m/s wind sweeps
     the field at 10 m/s; one drifting with the air does not sweep it at
     all, so its gust stops changing (a = 1, Q = 0), which is what the
     frozen-field picture says.
   - The u gust lies along the mean wind, v across it to the right, w
     down. With no mean wind there is no turbulence either, since every
     sigma is a multiple of u20.
   - The wind reaches the airframe's drag only (dynamics.js derivative,
     through the relative velocity). The rotors do not feel it: there is
     no rotor inflow, blade flapping or thrust change with wind in the
     model. The Fly tab says so.
   - The random draws come from a seeded generator, so a restart with the
     same seed meets the same gusts.

   NOT MODELLED: the discrete gusts of 3.7.3.5 (their magnitudes come from
   figure 8, a plot not yet read), the vector shear of 3.7.3.3 (the wind
   turning with height), the medium/high-altitude model of 3.7.2 (the Fly
   tab stays below 400 m), and the spatial variation of the gust across
   the airframe.
   ===================================================================== */
import { derivative } from "./dynamics.js";

export const FT_M = 0.3048;                 // exact, by definition
export const KT_MPS = 1852 / 3600;          // exact, by definition

/* Figure 9's arrows, read off the plot (graph readings). */
export const U20_KT = Object.freeze({ light: 15, moderate: 30, severe: 45 });
/* 3.7.3.2 */
export const Z0_FT = Object.freeze({ terminal: 0.15, other: 2.0 });
/* The two figure laws' printed range of height. */
export const LAW_RANGE_FT = Object.freeze({ min: 10, max: 1000 });

export const MIL_F_8785C = Object.freeze({
  document: "MIL-F-8785C, Military Specification: Flying Qualities of Piloted Airplanes, 5 November 1980",
  status: "superseded by MIL-STD-1797",
  sections: "3.7.1 (p45), 3.7.1.2 (p47), 3.7.3.1-3.7.3.4 (p51-53), figures 9-11 (p52, p55, p56)",
});

/* 3.7.3.2: the mean wind at height hM (m) for u20 (m/s). */
export function meanWindMps(hM, u20Mps, z0Ft = Z0_FT.terminal) {
  const hFt = hM / FT_M;
  if (!(u20Mps > 0) || !(hFt > z0Ft)) return 0;
  return u20Mps * Math.log(hFt / z0Ft) / Math.log(20 / z0Ft);
}

/* 3.7.3.4 with figures 10 and 11: intensities (m/s) and scales (m). */
export function lowAltitudeTurbulence(hM, u20Mps) {
  const hFt = Math.min(LAW_RANGE_FT.max, Math.max(LAW_RANGE_FT.min, hM / FT_M));
  const base = 0.177 + 0.000823 * hFt;
  const sigmaW = 0.1 * Math.max(0, u20Mps);
  const ratio = 1 / base ** 0.4;
  const LuFt = hFt / base ** 1.2;
  return {
    hFt, sigmaU: sigmaW * ratio, sigmaV: sigmaW * ratio, sigmaW,
    Lu: LuFt * FT_M, Lv: LuFt * FT_M, Lw: hFt * FT_M,
  };
}

/* The exact one-step transition of the two-state lateral filter, and the
   covariance of the noise it adds, for r = h / T. */
export function lateralStep(r) {
  const a = Math.exp(-r);
  const a2 = Math.exp(-2 * r);
  const q11 = -Math.expm1(-2 * r);                 // 1 - a^2
  return {
    phi: [[a, 0], [r * a, a]],
    q: [[q11, 0.5 * q11 - r * a2], [0.5 * q11 - r * a2, 0.5 * q11 - (r * r + r) * a2]],
  };
}
export const LATERAL_P = Object.freeze([Object.freeze([1, 0.5]), Object.freeze([0.5, 0.5])]);
export const LATERAL_C = Object.freeze([Math.sqrt(3), 1 - Math.sqrt(3)]);

/* mulberry32, with Box-Muller for the normal draws. */
function makeRandom(seed) {
  let s = seed >>> 0, spare = null;
  const uniform = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => {
    if (spare !== null) { const x = spare; spare = null; return x; }
    let u = 0;
    while (u === 0) u = uniform();
    const v = uniform(), m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  };
}

/* A wind for one flight. u20Mps 0 means calm. */
export function makeWind({ u20Mps = 0, fromDeg = 270, z0Ft = Z0_FT.terminal, turbulence = true, seed = 1 } = {}) {
  const normal = makeRandom(seed);
  return {
    u20Mps, fromDeg, z0Ft, turbulence, seed, normal,
    /* Unit-variance states; the outputs are scaled at each step. Drawn
       from the stationary distribution, so the first second is not a
       start-up transient. */
    xu: normal(),
    yv: drawLateral(normal), yw: drawLateral(normal),
    last: null,
  };
}
function drawLateral(normal) {
  /* Cholesky of LATERAL_P: [[1, 0], [0.5, 0.5]]. */
  const n1 = normal(), n2 = normal();
  return [n1, 0.5 * n1 + 0.5 * n2];
}

/* Change the wind's settings in flight. The states are unit-variance
   whatever the settings, so the gust carries on from where it is. */
export function setWind(w, settings) {
  for (const k of ["u20Mps", "fromDeg", "z0Ft", "turbulence"]) if (k in settings) w[k] = settings[k];
  return w;
}

/* The wind at the drone for the coming step, in the flight's NED frame
   (x north, y east, z down), and the step of the gust states. hM is the
   height above the ground, vNED the drone's ground velocity, dt the step. */
export function windStep(w, { hM, vNED, dt }) {
  const mean = meanWindMps(hM, w.u20Mps, w.z0Ft);
  const to = (w.fromDeg + 180) * Math.PI / 180;   // the wind blows TOWARD the opposite bearing
  const eN = Math.cos(to), eE = Math.sin(to);
  const meanNED = [mean * eN, mean * eE, 0];
  let gust = [0, 0, 0], airspeed = Math.hypot(vNED[0] - meanNED[0], vNED[1] - meanNED[1], vNED[2]);
  const tb = lowAltitudeTurbulence(hM, w.u20Mps);
  if (w.turbulence && tb.sigmaW > 0) {
    const ug = tb.sigmaU * w.xu;
    const vg = tb.sigmaV / Math.SQRT2 * (LATERAL_C[0] * w.yv[0] + LATERAL_C[1] * w.yv[1]);
    const wg = tb.sigmaW / Math.SQRT2 * (LATERAL_C[0] * w.yw[0] + LATERAL_C[1] * w.yw[1]);
    /* u along the wind, v across it to the right (east of a north wind), w down. */
    gust = [ug * eN - vg * eE, ug * eE + vg * eN, wg];
    /* Advance the states by dt through the frozen field at the airspeed. */
    const d = airspeed * dt;
    const au = Math.exp(-d / tb.Lu);
    w.xu = au * w.xu + Math.sqrt(-Math.expm1(-2 * d / tb.Lu)) * w.normal();
    w.yv = advanceLateral(w.yv, d / tb.Lv, w.normal);
    w.yw = advanceLateral(w.yw, d / tb.Lw, w.normal);
  }
  const wind = [meanNED[0] + gust[0], meanNED[1] + gust[1], gust[2]];
  w.last = { meanMps: mean, meanNED, gust, wind, airspeed, ...tb };
  return wind;
}
function advanceLateral(y, r, normal) {
  const { phi, q } = lateralStep(r);
  const l11 = Math.sqrt(Math.max(0, q[0][0]));
  const l21 = l11 > 0 ? q[1][0] / l11 : 0;
  const l22 = Math.sqrt(Math.max(0, q[1][1] - l21 * l21));
  const n1 = normal(), n2 = normal();
  return [
    phi[0][0] * y[0] + phi[0][1] * y[1] + l11 * n1,
    phi[1][0] * y[0] + phi[1][1] * y[1] + l21 * n1 + l22 * n2,
  ];
}

/* dynamics.js's classical RK4, the same arithmetic in the same order,
   with the drag seeing the velocity relative to the air. derivative() reads
   the velocity only for the drag, so it is handed v - wind and its first
   three outputs (the position rates) are put back to the ground velocity.
   With a zero wind every number is the one rk4() computes, bit for bit
   (validation/drone-gusts.mjs). The wind is held over the step. */
const qNorm = (q) => { const n = Math.hypot(...q); return q.map((x) => x / n); };
export function rk4Wind(state, model, thrusts, dt, wind) {
  const f = (s) => {
    const d = derivative([s[0], s[1], s[2], s[3] - wind[0], s[4] - wind[1], s[5] - wind[2],
      s[6], s[7], s[8], s[9], s[10], s[11], s[12]], model, thrusts);
    d[0] = s[3]; d[1] = s[4]; d[2] = s[5];
    return d;
  };
  const add = (s, k, g) => s.map((x, i) => x + g * k[i]);
  const k1 = f(state);
  const k2 = f(add(state, k1, dt / 2));
  const k3 = f(add(state, k2, dt / 2));
  const k4 = f(add(state, k3, dt));
  const out = state.map((x, i) => x + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  const q = qNorm([out[6], out[7], out[8], out[9]]);
  out[6] = q[0]; out[7] = q[1]; out[8] = q[2]; out[9] = q[3];
  return out;
}
