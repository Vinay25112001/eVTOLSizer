/* =====================================================================
   BLADE ELEMENT MOMENTUM FOR THE LIFTING ROTOR — GATE (CHG-103)
   =====================================================================
   The BEM Rotor tab's own iteration settled on almost no inflow and showed
   a figure of merit of 4.25 on the default design (N-218, CHG-102). The
   tab now runs src/engine/rotor-bem.js, written from A. Ning, "Using Blade
   Element Momentum Methods with Gradient-Based Design Optimization",
   Structural and Multidisciplinary Optimization (2021), through
   src/lib/bem-panel.js. This gate holds both.

   1. BRENT. The root finder on two equations with known roots, in few
      steps, and its refusal of an interval with no sign change.
   2. PRANDTL. Ning's eq. 3 by hand, the hub term over R_hub.
   3. ONE STATION IN HOVER. The solved inflow against an inflow found here
      by bisection on the dimensional balance of blade-element and momentum
      thrust; no swirl in hover (Ning Sec. 3.2).
   4. AGAINST A CLOSED FORM. Small angles, no losses, no profile drag: the
      inflow at each station against the quadratic's root, derived below.
   5. IDEAL TWIST. Pitch inversely proportional to radius, no losses, no
      profile drag: the inflow is nearly uniform and the figure of merit is
      that of ideal power on the annulus the blades sweep.
   6. NEVER ABOVE 1. Three hundred seeded rotors, every station solved, the
      two theories agreeing at each, and every figure of merit below 1.
   7. AXIAL CLIMB. Thrust and torque against momentum, propeller
      efficiency, and the hover limit with swirl left out.
   8. REFUSALS. Descent, a rotor not turning, a station off the blade.
   9. AGAINST THE TUNNEL. NACA TN-626 (Knight & Hefner, 1937), Tables
      I-IV: four rotors in hover. These are MEASURED differences, not
      agreement: the torque band is what the tab prints
      (TN626_TORQUE_BAND), and the check fails if the band moves.
  10. STATIONS. Forty annuli against three hundred and twenty.
  11. TRIM. The collective that gives the required thrust, and the refusal
      when the blade cannot give it.
  12. THE DEFAULT DESIGN. What the tab shows for the sized rotor, and the
      old tab inputs against the independent solution in CHG-102.
  13. THE TAB. The sized rotor it starts from, its refusals, its polar,
      that it runs this module and nothing else, and the tab rendered.

   Run:  node validation/rotor-bem.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { brent, prandtlLoss, solveStation, rotorBEM, trimCollective, PHI_EPS, N_INT } from "../src/engine/rotor-bem.js";
import { tabPolar, sizedRotorOf, runTabBEM, refusalOf, MOMENTUM_TOL, LINEAR_LIMIT_DEG, TN626_TORQUE_BAND, G0 } from "../src/lib/bem-panel.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { SC } from "../src/lib/theme.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const e2 = (v) => Number(v).toExponential(2);
const D = Math.PI / 180;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
let seed = 20261226;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const lin = (a0, cd0 = 0, k = 0) => (al) => ({ cl: a0 * al, cd: cd0 + k * al * al });

/* ── 1. Brent ───────────────────────────────────────────────────────── */
console.log("\n1. BRENT — two known roots, few steps, and an interval without a sign change");
{
  const z1 = brent((x) => Math.cos(x) - x, 0, 1), z2 = brent((x) => x ** 3 - 2 * x - 5, 2, 3);
  /* Bisection alone needs about 50 halvings of [0, 1] to reach 1e-15; Brent takes far fewer. */
  check("cos x = x: the root 0.7390851332151607 to 1e-12, in at most 12 steps",
    z1.ok && Math.abs(z1.x - 0.7390851332151607) < 1e-12 && z1.iter <= 12, `x ${z1.x}, ${z1.iter} steps`);
  check("x^3 - 2x - 5 = 0 (Wallis's equation): the root 2.0945514815423265 to 1e-12, in at most 12 steps",
    z2.ok && Math.abs(z2.x - 2.0945514815423265) < 1e-12 && z2.iter <= 12, `x ${z2.x}, ${z2.iter} steps`);
  const z3 = brent((x) => x * x + 1, -1, 1);
  check("an interval with no sign change is refused, not searched", z3.ok === false && z3.reason === "not bracketed", JSON.stringify(z3.reason));
}

/* ── 2. Prandtl ─────────────────────────────────────────────────────── */
console.log("\n2. PRANDTL — Ning's eq. 3 by hand");
{
  const byHand = (f) => (2 / Math.PI) * Math.acos(Math.exp(-f));
  /* hub: B = 3, r = 0.12, R_hub = 0.1, sin(phi) = 0.3, so f_hub = (3/2)(0.02)/(0.1 x 0.3) = 1 */
  const h = prandtlLoss({ B: 3, r: 0.12, Rhub: 0.1, Rtip: 1, sinPhi: 0.3 });
  const overR = byHand(1.5 * 0.02 / (0.12 * 0.3));
  check("hub loss: f_hub = 1 gives F = (2/pi) acos(e^-1) = 0.760168; the hub term is over R_hub, not r (which would give " + overR.toFixed(6) + ")",
    Math.abs(h.Fhub - byHand(1)) < 1e-14 && Math.abs(h.Fhub - 0.7601678195751438) < 1e-12 && Math.abs(h.Fhub - overR) > 0.01, `F_hub ${h.Fhub}`);
  /* tip: B = 3, r = 0.95, R = 1, sin(phi) = 0.1, so f_tip = (3/2)(0.05)/(0.95 x 0.1) */
  const t = prandtlLoss({ B: 3, r: 0.95, Rhub: 0.1, Rtip: 1, sinPhi: 0.1 });
  check("tip loss: f_tip = (3/2)(0.05)/(0.095) by hand, and F is the product of the two",
    Math.abs(t.Ftip - byHand(1.5 * 0.05 / 0.095)) < 1e-14 && Math.abs(t.F - t.Ftip * t.Fhub) < 1e-15, `F_tip ${t.Ftip.toFixed(6)}, F_hub ${t.Fhub.toFixed(6)}`);
  const off = prandtlLoss({ B: 3, r: 0.95, Rhub: 0.1, Rtip: 1, sinPhi: 0.1, tip: false, hub: false });
  let inRange = true;
  for (let r = 0.11; r < 1; r += 0.01) for (const s of [1e-4, 0.01, 0.1, 0.5, 1]) {
    const p = prandtlLoss({ B: 4, r, Rhub: 0.1, Rtip: 1, sinPhi: s });
    if (!(p.F >= 0 && p.F <= 1)) inRange = false;
  }
  check("losses off give F = 1; with them F stays in [0, 1] over the blade", off.F === 1 && inRange);
}

/* ── 3. One station in hover ────────────────────────────────────────── */
console.log("\n3. ONE STATION IN HOVER — against bisection on the dimensional balance");
{
  const B = 4, r = 0.6, c = 0.08, theta = 12 * D, Vy = 60, rho = 1.2, Rhub = 0.1, Rtip = 1;
  const polar = lin(5.7, 0.01, 0.8);
  const st = solveStation({ r, c, theta, Vy, B, Rhub, Rtip, rho, polar });
  /* Written here, not from the module: for an induced velocity u the inflow angle is atan(u/Vy);
     blade-element thrust B c q cn against momentum thrust 4 pi r rho u^2 F. */
  const F = (phi) => {
    const s = Math.sin(phi);
    const ft = (2 / Math.PI) * Math.acos(Math.exp(-(B / 2) * (Rtip - r) / (r * s)));
    const fh = (2 / Math.PI) * Math.acos(Math.exp(-(B / 2) * (r - Rhub) / (Rhub * s)));
    return ft * fh;
  };
  const g = (u) => {
    const phi = Math.atan2(u, Vy), W2 = u * u + Vy * Vy, { cl, cd } = polar(theta - phi);
    return B * c * 0.5 * rho * W2 * (cl * Math.cos(phi) - cd * Math.sin(phi)) - 4 * Math.PI * r * rho * u * u * F(phi);
  };
  let lo = 1e-9, hi = Vy * Math.tan(theta);
  for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (g(m) > 0) lo = m; else hi = m; }
  const u = 0.5 * (lo + hi);
  check("the solved induced velocity is the one that balances the two theories, to 1e-10",
    st.ok && rel(st.u, u) < 1e-10, `module ${st.u?.toFixed(9)} m/s, bisection ${u.toFixed(9)} m/s`);
  check("blade-element and momentum thrust at the station agree to 1e-12",
    st.ok && rel(st.dTdr, st.dTdrMomentum) < 1e-12, `dT/dr ${st.dTdr?.toFixed(6)} N/m against ${st.dTdrMomentum?.toFixed(6)}`);
  check("hover has no swirl (Ning Sec. 3.2): v = 0, and no momentum torque is claimed",
    st.v === 0 && st.ap === 0 && st.dQdrMomentum === null && st.branch === "hover");
  check("the solved angle is inside quadrant I, clear of its ends", st.phi > PHI_EPS && st.phi < Math.PI / 2 && st.phi < theta,
    `phi ${(st.phi / D).toFixed(4)} deg, theta ${theta / D} deg; ${N_INT} intervals a quadrant`);
}

/* ── 4. Against a closed form ───────────────────────────────────────── */
console.log("\n4. AGAINST A CLOSED FORM — small angles, no losses, no profile drag");
{
  /* With phi = lambda/x small and cl = a0 (theta - phi), blade-element thrust B c (1/2) rho (Omega r)^2
     a0 (theta - lambda/x) equals momentum thrust 4 pi rho r (lambda Omega R)^2 when
     lambda^2 + (sigma a0/8) lambda - (sigma a0/8) theta x = 0, sigma = B c/(pi R), so
     lambda = (sigma a0/16) (sqrt(1 + 32 theta x/(sigma a0)) - 1). Derived here. */
  const R = 1, Omega = 100, B = 4, cR = 0.06, a0 = 5.7, th = 0.5 * D, sig = B * cR / Math.PI;
  const o = rotorBEM({ R, rHub: 0.1, B, Omega, rho: 1.2, polar: lin(a0), chordAt: () => cR, thetaAt: () => th, nStations: 40, tipLoss: false, hubLoss: false });
  let worst = 0;
  for (const s of o.stations) {
    const lcf = (sig * a0 / 16) * (Math.sqrt(1 + 32 * th * s.x / (sig * a0)) - 1);
    worst = Math.max(worst, rel(s.u / (Omega * R), lcf));
  }
  check("at 0.5 deg the inflow ratio at every station is the closed form's, to 0.1 %", o.ok && worst < 1e-3, `worst ${(100 * worst).toFixed(4)} %`);
}

/* ── 5. Ideal twist ─────────────────────────────────────────────────── */
console.log("\n5. IDEAL TWIST — uniform inflow and ideal power");
{
  /* theta = theta_tip / x with constant chord gives uniform inflow at small angles. The induced
     power is then ideal for the annulus the blades sweep, T sqrt(T/(2 rho A')), so with the
     figure of merit taken on the whole disk A, FM = sqrt(A'/A) = sqrt(1 - x_hub^2). */
  for (const xh of [0.1, 0.05]) {
    const o = rotorBEM({ R: 1, rHub: xh, B: 4, Omega: 100, rho: 1.2, polar: lin(5.7), chordAt: () => 0.06, thetaAt: (x) => 2 * D / x, nStations: 40, tipLoss: false, hubLoss: false });
    let umin = Infinity, umax = -Infinity;
    for (const s of o.stations) { umin = Math.min(umin, s.u); umax = Math.max(umax, s.u); }
    const ideal = Math.sqrt(1 - xh * xh);
    check(`hub at ${xh} R: FM = sqrt(1 - x_hub^2) = ${ideal.toFixed(6)} to 1e-4, inflow within 5 % of uniform`,
      o.ok && rel(o.FM, ideal) < 1e-4 && (umax - umin) / umax < 0.05, `FM ${o.FM.toFixed(6)}, inflow spread ${(100 * (umax - umin) / umax).toFixed(2)} %`);
  }
}

/* ── 6. Never above 1 ───────────────────────────────────────────────── */
console.log("\n6. NEVER ABOVE 1 — three hundred seeded rotors in hover");
{
  let n = 0, solved = 0, worstM = 0, maxFM = 0, positive = 0, tabPolars = 0, past = 0;
  for (let i = 0; i < 300; i++) {
    const B = 2 + Math.floor(rnd() * 5), cR = 0.03 + rnd() * 0.27, t75 = (1 + rnd() * 24) * D, tw = (-20 + rnd() * 25) * D;
    const rHub = 0.05 + rnd() * 0.25, R = 0.3 + rnd() * 3, Vtip = 100 + rnd() * 150, rho = 0.9 + rnd() * 0.4;
    const useTab = rnd() < 0.5; if (useTab) tabPolars++;
    const polar = useTab ? tabPolar(5 + rnd() * 1.5, 0.006 + rnd() * 0.014) : lin(5 + rnd() * 1.5, 0.006 + rnd() * 0.014, rnd() * 1.2);
    const o = rotorBEM({ R, rHub, B, Omega: Vtip / R, rho, polar, chordAt: () => cR * R, thetaAt: (x) => t75 + tw * (x - 0.75), nStations: 20 + Math.floor(rnd() * 41) });
    n++;
    if (o.ok) solved++;
    worstM = Math.max(worstM, o.worstMomentum);
    if (o.T > 0) { positive++; maxFM = Math.max(maxFM, o.FM); if (!(o.FM < 1)) past++; }
  }
  check("every station of every rotor solved", solved === n, `${solved} of ${n} rotors; ${tabPolars} with the tab's polar`);
  check("blade-element and momentum thrust agree to 1e-9 at every station", worstM < 1e-9, `worst ${e2(worstM)}`);
  check("no rotor that lifts has a figure of merit of 1 or more", positive > 250 && past === 0, `${positive} lift; highest FM ${maxFM.toFixed(4)}`);
}

/* ── 7. Axial climb ─────────────────────────────────────────────────── */
console.log("\n7. AXIAL CLIMB — thrust and torque against momentum, and the hover limit");
{
  const base = { R: 1, rHub: 0.15, B: 3, Omega: 100, rho: 1.2, polar: lin(5.7, 0.01, 0.8), chordAt: () => 0.08, nStations: 40 };
  for (const Vx of [5, 15]) {
    const o = rotorBEM({ ...base, Vx, thetaAt: (x) => 25 * D + 20 * D * (0.75 - x) });
    let wq = 0, buhl = 0;
    for (const s of o.stations) {
      if (s.branch === "buhl") buhl++;
      if (s.dQdrMomentum != null) wq = Math.max(wq, rel(s.dQdr, s.dQdrMomentum));
    }
    check(`climb at ${Vx} m/s: thrust and torque agree with momentum to 1e-9 at every station, efficiency between 0 and 1`,
      o.ok && o.T > 0 && o.worstMomentum < 1e-9 && wq < 1e-9 && o.etaProp > 0 && o.etaProp < 1,
      `T ${o.T.toFixed(1)} N, efficiency ${o.etaProp.toFixed(4)}; thrust ${e2(o.worstMomentum)}, torque ${e2(wq)}; ${buhl} stations on Buhl's branch`);
  }
  const hb = { ...base, thetaAt: (x) => 10 * D + 8 * D * (0.75 - x) };
  const h = rotorBEM(hb), c0 = rotorBEM({ ...hb, Vx: 1e-6 * 100, swirl: false });
  check("climbing at 1e-6 of tip speed with swirl left out gives hover's thrust and power to 1e-4",
    h.ok && c0.ok && rel(c0.T, h.T) < 1e-4 && rel(c0.P, h.P) < 1e-4, `thrust ${e2(rel(c0.T, h.T))}, power ${e2(rel(c0.P, h.P))}`);
}

/* ── 8. Refusals ────────────────────────────────────────────────────── */
console.log("\n8. REFUSALS — what is not solved");
{
  const s = { r: 0.5, c: 0.1, theta: 0.1, Vy: 50, B: 3, Rhub: 0.1, Rtip: 1, rho: 1.2, polar: lin(5.7, 0.01) };
  check("descent is refused at a station and for a rotor: momentum does not hold through the vortex ring state",
    solveStation({ ...s, Vx: -1 }).reason === "descent"
    && rotorBEM({ R: 1, rHub: 0.1, B: 3, Omega: 100, rho: 1.2, polar: s.polar, chordAt: () => 0.1, thetaAt: () => 0.1, Vx: -2 }).reason === "descent");
  check("a rotor not turning, and a station off the blade, are refused",
    solveStation({ ...s, Vy: 0 }).reason === "not turning" && solveStation({ ...s, r: 1.2 }).reason === "outside the blade"
    && solveStation({ ...s, r: 0.05 }).reason === "outside the blade"
    && rotorBEM({ R: 0, rHub: 0.1, B: 3, Omega: 100, rho: 1.2, polar: s.polar, chordAt: () => 0.1, thetaAt: () => 0.1 }).ok === false);
}

/* ── 9. Against the tunnel ──────────────────────────────────────────── */
console.log("\n9. AGAINST THE TUNNEL — NACA TN-626 (Knight & Hefner, 1937), Tables I-IV");
{
  /* TN-626's coefficients are T = (rho/2) pi R^2 (Omega R)^2 CT and Q = (rho/2) pi R^2 Omega^2 R^3 CQ,
     twice the ones used here. The rotors: R = 30 in, NACA 0015, untwisted, chord 2 in out to r = 5 in
     and faired to 0.25 in at r = 1.5 in, hub 3 in across, 960 rpm. Section: cl = 5.75 alpha, the
     report's slope; cd = cd0 + 0.75 alpha^2, its first drag rule; cd0 from each rotor's torque at zero
     thrust, cd0 = 4 CQ0/sigma in the report's convention. Columns: theta (deg), CT, CQ. */
  const KH = {
    2: { sigma: 0.0424, cq0: 0.000108, rows: [[4, .00248, .000191], [6, .00442, .000316], [8, .00650, .000494], [10, .00847, .000691], [12, .00990, .000878]] },
    3: { sigma: 0.0636, cq0: 0.000185, rows: [[4, .00298, .000300], [6, .00548, .000474], [8, .00833, .000735], [10, .01125, .001048], [12, .01370, .001357]] },
    4: { sigma: 0.0849, cq0: 0.000268, rows: [[4, .00338, .000410], [6, .00645, .000620], [8, .00981, .000920], [10, .01382, .001395], [12, .01745, .00191]] },
    5: { sigma: 0.1061, cq0: 0.000238, rows: [[4, .00362, .000396], [6, .00694, .000680], [8, .01103, .001086], [10, .01548, .001635], [12, .0200, .00228]] },
  };
  const IN = 0.0254, R = 30 * IN, rho = 1.225, Omega = 960 * Math.PI / 30, A = Math.PI * R * R, Vt = Omega * R;
  const chordAt = (x) => { const r = x * R; return r >= 5 * IN ? 2 * IN : (0.25 + 1.75 * (r / IN - 1.5) / 3.5) * IN; };
  const eQ = [], eT8 = [];
  let worstM = 0, worstFM = 0;
  for (const B of [2, 3, 4, 5]) {
    const k = KH[B], polar = lin(5.75, 4 * k.cq0 / k.sigma, 0.75), base = { R, rHub: 0.05, B, Omega, rho, polar, chordAt, nStations: 80 };
    for (const [th, ctKH, cqKH] of k.rows) {
      const ct = ctKH / 2, cq = cqKH / 2;
      const t = trimCollective(base, ct * rho * A * Vt * Vt);
      eQ.push((t.result.CP - cq) / cq);
      worstM = Math.max(worstM, t.result.worstMomentum);
      worstFM = Math.max(worstFM, Math.abs(t.result.FM - Math.pow(ct, 1.5) / Math.SQRT2 / cq));
      if (th >= 8) { const o = rotorBEM({ ...base, thetaAt: () => th * D }); eT8.push((o.CT - ct) / ct); }
    }
  }
  const lo = Math.min(...eQ.map(Math.abs)), hi = Math.max(...eQ.map(Math.abs));
  check(`at the measured thrust every one of the 20 points has less torque than measured, ${(100 * lo).toFixed(1)} to ${(100 * hi).toFixed(1)} %; the tab prints ${TN626_TORQUE_BAND[0]}-${TN626_TORQUE_BAND[1]} %`,
    eQ.length === 20 && eQ.every((e) => e < 0) && Math.round(100 * lo) === TN626_TORQUE_BAND[0] && Math.round(100 * hi) === TN626_TORQUE_BAND[1],
    `lowest ${(100 * lo).toFixed(2)} %, highest ${(100 * hi).toFixed(2)} %; figure of merit at most ${worstFM.toFixed(3)} above the measured one`);
  check("measured band pinned: the torque shortfall lies between 2.6 and 13.7 %", lo > 0.026 && hi < 0.137);
  check("at the measured collective, 8 deg and above, thrust within 10 % of the measured thrust at all 12 points",
    eT8.length === 12 && eT8.every((e) => Math.abs(e) < 0.10), `worst ${(100 * Math.max(...eT8.map(Math.abs))).toFixed(1)} %`);
  check("every trimmed tunnel rotor balances momentum to 1e-9", worstM < 1e-9, `worst ${e2(worstM)}`);
}

/* ── 10. Stations ───────────────────────────────────────────────────── */
console.log("\n10. STATIONS — forty annuli against three hundred and twenty");
const P = { ...DEFAULT_PARAMS };
const PI_ = engineInputs(P, null), SR = runSizing(PI_), Z = sizedRotorOf(SR, PI_);
const tabIn = { twist: -8, chord_r: +Z.chordR.toFixed(4), Nbld: Z.B, theta0: 12, Clalpha: 5.73, Cd0: 0.011, hubR: 0.10, trim: true };
const OUT = runTabBEM(SR, PI_, tabIn);
{
  const base = { R: Z.R, rHub: 0.10, B: Z.B, Omega: Z.RPM * Math.PI / 30, rho: Z.rho, polar: tabPolar(5.73, 0.011), chordAt: () => tabIn.chord_r * Z.R };
  const thetaAt = (x) => OUT.theta75_deg * D - 8 * D * (x - 0.75);
  const a = rotorBEM({ ...base, thetaAt, nStations: 40 }), b = rotorBEM({ ...base, thetaAt, nStations: 320 });
  check("the sized rotor's thrust and power with 40 stations are within 0.5 % of 320", a.ok && b.ok && rel(a.T, b.T) < 0.005 && rel(a.P, b.P) < 0.005,
    `thrust ${(100 * rel(a.T, b.T)).toFixed(3)} %, power ${(100 * rel(a.P, b.P)).toFixed(3)} %`);
}

/* ── 11. Trim ───────────────────────────────────────────────────────── */
console.log("\n11. TRIM — the collective for the required thrust, and its refusal");
{
  const base = { R: 1, rHub: 0.1, B: 3, Omega: 150, rho: 1.2, polar: tabPolar(5.73, 0.011), chordAt: () => 0.08, nStations: 40 };
  const twistAt = (x) => -8 * D * (x - 0.75);
  const t = trimCollective(base, 800, { twistAt });
  check("trimmed to 800 N: the thrust is 800 N to 1e-9", t.ok && rel(t.result.T, 800) < 1e-9, `theta 0.75 ${(t.theta75 / D).toFixed(4)} deg`);
  const f = trimCollective(base, 1e5, { twistAt });
  let most = 0;
  for (let th = -2; th <= 30; th += 0.5) { const o = rotorBEM({ ...base, thetaAt: (x) => th * D + twistAt(x) }); if (o.ok) most = Math.max(most, o.T); }
  check("a thrust the blade cannot give is refused, with the most it gives",
    f.ok === false && /above the most thrust/.test(f.reason) && rel(f.Tmax, most) < 1e-12, `most ${f.Tmax.toFixed(1)} N near ${(f.theta75AtTmax / D).toFixed(1)} deg`);
}

/* ── 12. The default design ─────────────────────────────────────────── */
console.log("\n12. THE DEFAULT DESIGN — what the tab shows for the sized rotor");
{
  check("trimmed to the sized rotor's thrust: 2144.0 N, collective 12.29 deg, FM 0.7243, 500.7 kW for the twelve rotors",
    OUT.ok && OUT.trimmed && Math.abs(OUT.T_total - 2144.0) < 0.051 && Math.abs(OUT.theta75_deg - 12.29) < 0.011
    && Math.abs(OUT.FM - 0.7243) < 0.0006 && Math.abs(OUT.P_BEM_kW - 500.7) < 0.6,
    `T ${OUT.T_total} N, theta ${OUT.theta75_deg} deg, FM ${OUT.FM}, ${OUT.P_BEM_kW} kW`);
  const st = OUT.stations, Vt = Z.RPM * Math.PI / 30 * Z.R;
  const mod = rotorBEM({ R: Z.R, rHub: 0.10, B: Z.B, Omega: Z.RPM * Math.PI / 30, rho: Z.rho, polar: tabPolar(5.73, 0.011),
    chordAt: () => tabIn.chord_r * Z.R, thetaAt: (x) => OUT.theta75_deg * D - 8 * D * (x - 0.75), nStations: 40 });
  const dr = Z.R * 0.9 / 40, sumT = st.reduce((acc, s) => acc + s.dT * dr, 0);
  check("the table and charts: 40 stations from the hub cutout to the tip, inflow ratio u/(Omega R), F at most 1, and dT/dr summing to the thrust",
    st.length === 40 && st[0].rR > 0.10 && st[39].rR < 1 && st.every((s, i) => i === 0 || s.rR > st[i - 1].rR)
    && st.every((s, i) => Math.abs(s.lam - mod.stations[i].u / Vt) < 2e-3 * Math.abs(s.lam) + 1e-5) && st.every((s) => s.F <= 1 && s.F_tip <= 1 && s.F_root <= 1)
    && rel(sumT, OUT.T_total) < 2e-3, `inflow ratio at 0.75 R ${st[27].lam}; dT/dr sums to ${sumT.toFixed(1)} N`);
  check("set beside the sizing's hover power from its assumed figure of merit: 490.0 kW at FM 0.74, BEM 2.2 % more",
    OUT.P_sizer_kW === 490.0 && OUT.FM_sizer === 0.74 && OUT.delta_pct === 2.2 && rel(OUT.P_sizer_kW, SR.Phov) < 1e-3, `${OUT.P_sizer_kW} kW, ${OUT.delta_pct} %`);
  /* CHG-102 solved the tab's old inputs (c/R 0.08, 12 deg, rho 1.225) independently: 1226.7 N, 18.224 kW, FM 0.7171. */
  const o = rotorBEM({ R: Z.R, rHub: 0.10, B: 3, Omega: Z.RPM * Math.PI / 30, rho: 1.225, polar: tabPolar(5.73, 0.011),
    chordAt: () => 0.08 * Z.R, thetaAt: (x) => 12 * D - 8 * D * (x - 0.75), nStations: 40 });
  check("the old tab inputs agree with CHG-102's independent solution: 1226.7 N, 18.224 kW, FM 0.7171",
    o.ok && Math.abs(o.T - 1226.7) < 0.5 && Math.abs(o.P / 1000 - 18.224) < 0.01 && Math.abs(o.FM - 0.7171) < 0.0005,
    `${o.T.toFixed(1)} N, ${(o.P / 1000).toFixed(3)} kW, FM ${o.FM.toFixed(4)}`);
  const old = runTabBEM(SR, PI_, { ...tabIn, chord_r: 0.08 });
  check("with the old chord the blade cannot carry the sized thrust: refused, and the result shown at the slider's 12 deg",
    old.ok && !old.trimmed && old.trimFail && old.trimFail.Tmax < old.T_req && old.theta75_deg === 12 && Math.abs(old.FM - 0.7172) < 0.0006,
    `most ${old.trimFail?.Tmax.toFixed(1)} N of ${old.T_req} N; at 12 deg FM ${old.FM}`);
}

/* ── 13. The tab ────────────────────────────────────────────────────── */
console.log("\n13. THE TAB — the rotor it starts from, its refusals, and the tab rendered");
{
  check("the sized rotor: 3 blades, chord from the sized solidity 0.1794, hover density, weight plus 7.35 % download over 12 rotors",
    Z.B === 3 && rel(Z.chordR, 0.1794 * Math.PI / 3) < 1e-12 && Z.rho === SR.rhoHov && Z.nRot === 12
    && rel(Z.Treq, SR.MTOW * G0 / (1 - SR.downloadFraction) / 12) < 1e-12 && Math.abs(Z.Treq - 2144.04) < 0.01, `T_req ${Z.Treq.toFixed(2)} N`);
  const fb = sizedRotorOf(null, { propDiam: 2, nPropHover: 4 });
  check("without a sizing it falls back to the parameters and the old tab values", fb.R === 1 && fb.nRot === 4 && fb.B === 3 && fb.chordR === 0.08 && fb.rho === 1.225 && fb.kDL === 0);
  const good = { ok: true, worstMomentum: 1e-14, FM: 0.72 };
  check("a figure of merit above 1 (N-218's 4.25), a momentum mismatch, a NaN or a failed solution is refused",
    refusalOf(good) === null && refusalOf({ ...good, FM: 4.2502 }) !== null && refusalOf({ ...good, worstMomentum: 10 * MOMENTUM_TOL }) !== null
    && refusalOf({ ...good, FM: NaN }) !== null && refusalOf({ ok: false, reason: "x" }) !== null);
  /* The polar the tab has always had: straight to 10 deg, blended to 0.90 at 18 deg, held there. */
  const pp = tabPolar(5.73, 0.011), at = (d) => pp(d * D);
  check("the tab's polar is unchanged: 5 deg on the line, 14 deg half way to 0.90, flat 0.90 at 25 deg, odd in angle, Cd = Cd0 + 0.012 Cl^2",
    Math.abs(at(5).cl - 5.73 * 5 * D) < 1e-15 && Math.abs(at(14).cl - (5.73 * 10 * D * 0.5 + 0.45)) < 1e-15 && at(25).cl === 0.90
    && at(-14).cl === -at(14).cl && Math.abs(at(14).cd - (0.011 + 0.012 * at(14).cl ** 2)) < 1e-15 && LINEAR_LIMIT_DEG === 10);
  const src = readFileSync(join(ROOT, "src/panels/BEMPanel.jsx"), "utf8");
  check("the tab runs lib/bem-panel.js and keeps none of the old iteration",
    /import \{[^}]*runTabBEM[^}]*\} from "\.\.\/lib\/bem-panel\.js"/.test(src) && src.includes("runTabBEM(SR, params,")
    && !/CT_local|lam_new|lam_next|a_new/.test(src));

  const TMP = mkdtempSync(join(ROOT, "node_modules", ".rotor-bem-"));
  try {
    const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
    writeFileSync(entry, `export { BEMPanel } from ${JSON.stringify(join(ROOT, "src/panels/BEMPanel.jsx").replace(/\\/g, "/"))};`);
    const FROM = [["const [results, setResults] = useState(null);", "const [results, setResults] = useState(globalThis.__rbShow ?? null);"],
                  ["const runBEM = () => {", "const runBEM = globalThis.__rbRun = () => {"],
                  ["setResults({", "setResults(globalThis.__rbOut = {"],
                  ["setWarning('⚠ ' + warns.join(' | '));", "setWarning(globalThis.__rbWarn = '⚠ ' + warns.join(' | '));"]];
    await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
      jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
      external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
      plugins: [{ name: "run-in-place", setup(b) {
        b.onLoad({ filter: /BEMPanel\.jsx$/ }, (a) => {
          let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
          for (const [f, t] of FROM) { if (s.split(f).length !== 2) throw new Error(`the tab does not hold "${f}" once`); s = s.replace(f, t); }
          return { contents: s, loader: "jsx" };
        });
      } }] });
    const { BEMPanel } = await import(pathToFileURL(outfile).href);
    const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const U = makeUnits(false), el = (params, sr) => React.createElement(BEMPanel, { params, SR: sr, SC, U });
    globalThis.__rbShow = null; globalThis.__rbOut = null; globalThis.__rbWarn = null;
    const before = text(renderToStaticMarkup(el(P, SR)));
    check("before a run: the sized rotor's line, the trim box and the reset button, and no results",
      before.includes("B=3") && before.includes("σ=0.1794") && before.includes("T_req/rotor=2144N (weight + 7.35% download)")
      && before.includes("Trim collective to the required thrust") && before.includes("Use the sized rotor") && !before.includes("Figure of Merit"),
      before.slice(before.indexOf("From sizing"), before.indexOf("From sizing") + 160));
    const err = console.error; console.error = () => {};
    try { globalThis.__rbRun(); } finally { console.error = err; }
    const ran = globalThis.__rbOut, { stations: s1, ...r1 } = ran ?? {}, { stations: s2, ...r2 } = OUT;
    check("pressing Run gives exactly what lib/bem-panel.js gives for the same inputs", ran != null && JSON.stringify(r1) === JSON.stringify(r2) && JSON.stringify(s1) === JSON.stringify(s2));
    globalThis.__rbShow = ran;
    const after = text(renderToStaticMarkup(el(P, SR)));
    check("after a run: FM 0.7243 trimmed at 12.29 deg, the momentum check and the tunnel band on the page, no 4.25",
      after.includes("0.7243") && after.includes("θ₀.₇₅ (trimmed)") && after.includes("12.29°") && after.includes("agree to")
      && after.includes(`Against the NACA TN-626 hover tests (Knight & Hefner, 1937) this solver gives ${TN626_TORQUE_BAND[0]}–${TN626_TORQUE_BAND[1]} % less torque than measured at the measured thrust, so its figure of merit reads high.`) && !after.includes("4.25"),
      after.slice(after.indexOf("✓"), after.indexOf("✓") + 200));
    globalThis.__rbShow = null; globalThis.__rbOut = null; globalThis.__rbWarn = null;
    const small = { ...SR, solidityUsed: 0.0764 * 1 };
    const err2 = console.error; console.error = () => {};
    try { renderToStaticMarkup(el(P, small)); globalThis.__rbRun(); } finally { console.error = err2; }
    check("a blade too small for the sized thrust: the run says so and gives the most it can carry",
      globalThis.__rbOut?.trimmed === false && /is more than this blade gives \(at most \d+ N/.test(globalThis.__rbWarn ?? ""), (globalThis.__rbWarn ?? "").slice(0, 160));
  } finally { rmSync(TMP, { recursive: true, force: true }); delete globalThis.__rbShow; delete globalThis.__rbOut; delete globalThis.__rbRun; delete globalThis.__rbWarn; }
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("ROTOR BEM GATE FAILED"); process.exit(1); }
console.log("ROTOR BEM GATE PASSED");
