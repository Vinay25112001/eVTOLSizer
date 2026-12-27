/* =====================================================================
   BLADE ELEMENT MOMENTUM FOR A ROTOR IN HOVER AND IN AXIAL CLIMB
   =====================================================================
   The BEM Rotor tab's own iteration settled on almost no inflow and
   reported a figure of merit above 1 (N-218, CHG-102). This module
   replaces it. It is written from the paper, not from any code:

     A. Ning, "Using Blade Element Momentum Methods with Gradient-Based
     Design Optimization", Structural and Multidisciplinary Optimization
     (2021); preprint Ning2020.pdf, the document CCBlade.jl's theory page
     points to. Sections 2-4: eq. 3 (Prandtl tip and hub loss), Alg. 1
     (axial induction, with Buhl's high-induction branch), Alg. 2
     (tangential induction), eq. 71 (the one residual), Sec. 3.4.1 and
     eq. 63 (hover, no axial inflow), Tables 1 and 3 (where to look for
     the root) and Sec. 4 (bracket, then Brent).

   ONE UNKNOWN PER STATION, AND A BRACKET. Ning's point is that the inflow
   angle phi alone fixes everything at a blade station, so the station
   is a one-dimensional root-finding problem; with a bracket the root is
   found every time, to machine precision. The old tab iterated two
   induction factors by fixed point with clips, which is how it could
   stop on a state that satisfied neither theory.

   PROPELLER CONVENTIONS (Ning Sec. 2). Vx is the axial inflow (climb
   speed, 0 in hover), Vy = Omega r the tangential; phi > 0 for a rotor
   making thrust; a = u/Vx and a' = v/Vy.

   WHAT IS SOLVED AND WHAT IS REFUSED.
   - Hover (Vx = 0): Ning's Sec. 3.4.1 form, residual sign(phi) - kappa.
     Momentum gives no swirl when there is no axial inflow (Sec. 3.2), so
     the tangential induction is zero, as in Leishman's hover theory.
   - Axial climb (Vx > 0): Ning's eq. 71 with Alg. 1 and 2.
   - Descent (Vx < 0) is REFUSED, not solved: momentum theory does not
     hold through the vortex ring state, and a number there would look
     like an answer.
   - A rotor turning backwards (Vy <= 0) is refused.

   The section polar is passed in, as Ning's f_L and f_D (eq. 18):
   polar(alphaRad, Re, Mach) -> { cl, cd }. */

/** Ning Sec. 4: phi is kept this far from 0 and +-pi, where the residual is singular. */
export const PHI_EPS = 1e-6;
/** Intervals each quadrant is split into while looking for a sign change (Ning's n_int). */
export const N_INT = 20;

/**
 * Brent's method: a root of f between a and b, where f(a) and f(b) differ in sign.
 * Bisection kept as the fallback, so convergence is guaranteed once bracketed.
 * It is the method Ning's Sec. 4 uses (his ref. [7], R. P. Brent, 1973). Written
 * from the method's standard steps, not from any code; Brent's book was not read
 * for this, and validation/rotor-bem.mjs section 1 checks the result.
 */
export function brent(f, a, b, { xtol = 1e-15, rtol = 4 * Number.EPSILON, maxiter = 200 } = {}) {
  let fa = f(a), fb = f(b);
  if (!(Number.isFinite(fa) && Number.isFinite(fb))) return { ok: false, reason: "not finite at an end", x: NaN, fx: NaN, iter: 0 };
  if (fa === 0) return { ok: true, x: a, fx: 0, iter: 0 };
  if (fb === 0) return { ok: true, x: b, fx: 0, iter: 0 };
  if (fa * fb > 0) return { ok: false, reason: "not bracketed", x: NaN, fx: NaN, iter: 0 };
  let c = a, fc = fa, d = b - a, e = d;
  for (let it = 1; it <= maxiter; it++) {
    if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol = 2 * rtol * Math.abs(b) + 0.5 * xtol;
    const m = 0.5 * (c - b);
    if (Math.abs(m) <= tol || fb === 0) return { ok: true, x: b, fx: fb, iter: it };
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      let p, q;
      const s = fb / fa;
      if (a === c) { p = 2 * m * s; q = 1 - s; }
      else {
        const qq = fa / fc, r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < 3 * m * q - Math.abs(tol * q) && p < Math.abs(0.5 * e * q)) { e = d; d = p / q; }
      else { d = m; e = m; }
    } else { d = m; e = m; }
    a = b; fa = fb;
    b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
    fb = f(b);
    if (!Number.isFinite(fb)) return { ok: false, reason: "not finite inside", x: b, fx: fb, iter: it };
  }
  return { ok: false, reason: "too many steps", x: b, fx: fb, iter: maxiter };
}

/** Ning eq. 3: Prandtl's tip and hub loss. The hub term divides by R_hub, as Ning writes it. */
export function prandtlLoss({ B, r, Rhub, Rtip, sinPhi, tip = true, hub = true }) {
  const s = Math.abs(sinPhi);
  let Ftip = 1, Fhub = 1;
  if (tip) Ftip = (2 / Math.PI) * Math.acos(Math.min(1, Math.exp(-(B / 2) * (Rtip - r) / (r * s))));
  if (hub && Rhub > 0) Fhub = (2 / Math.PI) * Math.acos(Math.min(1, Math.exp(-(B / 2) * (r - Rhub) / (Rhub * s))));
  return { F: Ftip * Fhub, Ftip, Fhub };
}

/** Ning Alg. 1: axial induction from kappa, with Buhl's branch below kappa = -2/3. */
export function axialInduction(kappa, phi, F) {
  const k = phi < 0 ? -kappa : kappa;
  /* kappa = 1 makes a infinite; the residual is then nonzero, as Ning asks ("return any
     nonzero residual"): only hover has a solution there, and hover is solved on its own. */
  if (k >= -2 / 3) return { a: k / (1 - k), branch: "momentum" };
  const g1 = F * (2 * k - 1) + 10 / 9, g2 = F * (F - 2 * k - 4 / 3), g3 = 2 * F * (1 - k) - 25 / 9;
  if (g2 < 0) return { a: NaN, branch: "buhl" };
  const a = Math.abs(g3) < 1e-6 ? 1 / (2 * Math.sqrt(g2)) - 1 : (g1 + Math.sqrt(g2)) / g3;
  return { a, branch: "buhl" };
}

/** Ning Alg. 2: tangential induction. */
export function tangentialInduction(kappaP, Vx) {
  const k = Vx < 0 ? -kappaP : kappaP;
  return k / (1 + k);              // kappa' = -1 gives an infinite a' and a nonzero residual, as above
}

/* Everything at one blade station for a given inflow angle phi. */
function stationAt(phi, s) {
  const sphi = Math.sin(phi), cphi = Math.cos(phi);
  const alpha = s.theta - phi;
  const { cl, cd } = s.polar(alpha, s.Re, s.Ma);
  const cn = cl * cphi - cd * sphi, ct = cl * sphi + cd * cphi;
  const { F, Ftip, Fhub } = prandtlLoss({ B: s.B, r: s.r, Rhub: s.Rhub, Rtip: s.Rtip, sinPhi: sphi, tip: s.tipLoss, hub: s.hubLoss });
  const kappa = cn * s.sigmaP / (4 * F * sphi * sphi);
  if (s.Vx === 0) {
    /* Ning Sec. 3.4.1, eqs. 60 and 63 */
    const sg = Math.sign(phi);
    return { R: sg - kappa, phi, alpha, cl, cd, cn, ct, F, Ftip, Fhub, kappa, u: sg * kappa * s.Vy * Math.tan(phi), v: 0, a: NaN, ap: 0, branch: "hover" };
  }
  const kappaP = ct * s.sigmaP / (4 * F * sphi * cphi);
  const { a, branch } = axialInduction(kappa, phi, F);
  const ap = s.swirl ? tangentialInduction(kappaP, s.Vx) : 0;
  const R = sphi / (1 + a) - (s.Vx / s.Vy) * cphi / (1 - ap);   // Ning eq. 71
  return { R, phi, alpha, cl, cd, cn, ct, F, Ftip, Fhub, kappa, u: a * s.Vx, v: ap * s.Vy, a, ap, branch };
}

/* Ning Tables 1 and 3, for a rotor turning the normal way (Vy > 0). Each range is
   listed from the end nearest phi = 0, so the first sign change found is the root
   closest to zero, which Ning names the physically likely one. */
function quadrants(Vx, theta) {
  const I = [PHI_EPS, Math.PI / 2], II = [-PHI_EPS, -Math.PI / 2],
        III = [Math.PI / 2, Math.PI - PHI_EPS], IV = [-Math.PI / 2, -Math.PI + PHI_EPS];
  if (Vx === 0) return theta >= 0 ? [I, II] : [II, I];
  return [I, II, III, IV];
}

/**
 * One blade station. Returns the solved state, or { ok: false, reason }.
 * Input: r (m), c (m), theta (rad, absolute pitch), Vx (m/s, >= 0), Vy (m/s, > 0),
 * B, Rhub, Rtip (m), rho, polar; optional mu, aSound (for Re and Mach given to the
 * polar), tipLoss, hubLoss, swirl (climb only), nint.
 */
export function solveStation(inp) {
  const { r, c, theta, Vx = 0, Vy, B, Rhub, Rtip, rho, polar } = inp;
  if (!(Vx >= 0)) return { ok: false, reason: "descent" };
  if (!(Vy > 0)) return { ok: false, reason: "not turning" };
  if (!(r > Rhub && r < Rtip)) return { ok: false, reason: "outside the blade" };
  const W0 = Math.hypot(Vx, Vy);                       // Ning eq. 17: induction left out of Re and Mach
  const s = {
    r, c, theta, Vx, Vy, B, Rhub, Rtip, polar,
    tipLoss: inp.tipLoss !== false, hubLoss: inp.hubLoss !== false, swirl: inp.swirl !== false,
    sigmaP: B * c / (2 * Math.PI * r),                 // Ning eq. 23
    Re: inp.mu > 0 ? rho * W0 * c / inp.mu : null,
    Ma: inp.aSound > 0 ? W0 / inp.aSound : null,
  };
  const nint = inp.nint ?? N_INT;
  const Rf = (phi) => stationAt(phi, s).R;
  for (const [p0, p1] of quadrants(Vx, theta)) {
    let lo = p0, flo = Rf(lo);
    for (let i = 1; i <= nint; i++) {
      const hi = p0 + (p1 - p0) * i / nint, fhi = Rf(hi);
      if (Number.isFinite(flo) && Number.isFinite(fhi) && flo * fhi <= 0) {
        const z = brent(Rf, lo, hi);
        if (z.ok) {
          const st = stationAt(z.x, s);
          const W = Math.hypot(Vx + st.u, Vy - st.v);
          const q = 0.5 * rho * W * W;
          const dTdr = B * st.cn * q * c, dQdr = B * st.ct * q * c * r;   // Ning eqs. 44-46, per unit radius
          /* The same loads from momentum, for the record and for the gate: thrust from Ning
             eq. 50 in hover and eq. 4 made dimensional in climb (not on Buhl's branch, which is
             an empirical fit, not momentum); torque from eq. 14 made dimensional, climb only,
             since momentum gives no swirl without axial inflow. */
          const mom = Vx === 0
            ? Math.sign(st.u) * 4 * Math.PI * r * rho * st.u * st.u * st.F
            : 4 * Math.PI * r * rho * (Vx + st.u) * st.u * st.F;
          const momQ = Vx > 0 && s.swirl ? 4 * Math.PI * r * r * rho * (Vx + st.u) * st.v * st.F : null;
          return { ok: true, ...st, W, q, dTdr, dQdr, dTdrMomentum: st.branch === "buhl" ? null : mom, dQdrMomentum: momQ,
                   Re: s.Re, Ma: s.Ma, sigmaP: s.sigmaP, iter: z.iter };
        }
      }
      lo = hi; flo = fhi;
    }
  }
  return { ok: false, reason: "no root" };
}

/**
 * A whole rotor: nStations equal annuli between the hub cutout and the tip, each
 * solved at its middle, loads summed (midpoint rule).
 * chordAt(x) and thetaAt(x) take x = r/R and give metres and radians.
 */
export function rotorBEM({ R, rHub, B, Omega, Vx = 0, rho, polar, chordAt, thetaAt, nStations = 40, mu, aSound, tipLoss, hubLoss, swirl, nint }) {
  if (!(R > 0 && Omega > 0 && rho > 0 && B >= 1)) return { ok: false, reason: "bad rotor" };
  if (!(Vx >= 0)) return { ok: false, reason: "descent" };
  const Rhub = rHub * R, dr = (R - Rhub) / nStations;
  const stations = [];
  let T = 0, Q = 0, unsolved = 0, worstMomentum = 0;
  for (let i = 0; i < nStations; i++) {
    const r = Rhub + (i + 0.5) * dr, x = r / R;
    const st = solveStation({ r, c: chordAt(x), theta: thetaAt(x), Vx, Vy: Omega * r, B, Rhub, Rtip: R, rho, polar, mu, aSound, tipLoss, hubLoss, swirl, nint });
    if (!st.ok) { unsolved++; stations.push({ x, ok: false, reason: st.reason }); continue; }
    T += st.dTdr * dr; Q += st.dQdr * dr;
    if (st.dTdrMomentum != null) {
      const ref = Math.max(Math.abs(st.dTdr), Math.abs(st.dTdrMomentum), 1e-300);
      worstMomentum = Math.max(worstMomentum, Math.abs(st.dTdr - st.dTdrMomentum) / ref);
    }
    stations.push({ x, ...st });
  }
  const A = Math.PI * R * R, Vtip = Omega * R, P = Q * Omega;
  const CT = T / (rho * A * Vtip * Vtip), CP = P / (rho * A * Vtip ** 3);
  const out = { ok: unsolved === 0, unsolved, stations, T, Q, P, CT, CP, CQ: CP, A, Vtip, worstMomentum };
  if (Vx === 0) out.FM = T > 0 && P > 0 ? Math.pow(T, 1.5) / Math.sqrt(2 * rho * A) / P : NaN;
  else out.etaProp = P > 0 ? T * Vx / P : NaN;
  if (!out.ok) out.reason = `${unsolved} station${unsolved === 1 ? "" : "s"} without a solution`;
  return out;
}

/**
 * The collective (pitch at 0.75 R, rad) that makes the rotor give thrust Ttarget,
 * with pitch theta(x) = theta75 + twistAt(x). Thrust is searched upward in steps
 * of dStep from lo; if it peaks below the target the answer is refused and the
 * largest thrust found is reported.
 */
export function trimCollective(base, Ttarget, { twistAt = () => 0, lo = -2 * Math.PI / 180, hi = 30 * Math.PI / 180, dStep = 0.5 * Math.PI / 180 } = {}) {
  const run = (t75) => rotorBEM({ ...base, thetaAt: (x) => t75 + twistAt(x) });
  const g = (t75) => { const o = run(t75); return o.ok ? o.T - Ttarget : NaN; };
  let tPrev = lo, gPrev = g(lo), best = { t: lo, T: gPrev + Ttarget };
  for (let t = lo + dStep; t <= hi + 1e-12; t += dStep) {
    const gt = g(t);
    if (Number.isFinite(gt) && gt + Ttarget > best.T) best = { t, T: gt + Ttarget };
    if (Number.isFinite(gPrev) && Number.isFinite(gt) && gPrev <= 0 && gt >= 0) {
      const z = brent(g, tPrev, t, { xtol: 1e-12 });
      if (z.ok) return { ok: true, theta75: z.x, result: run(z.x) };
    }
    if (Number.isFinite(gt) && gt < gPrev && gPrev < 0) break;      // thrust has peaked below the target
    tPrev = t; gPrev = gt;
  }
  return { ok: false, reason: "target above the most thrust this blade gives", Tmax: best.T, theta75AtTmax: best.t };
}
