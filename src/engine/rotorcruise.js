/* ── ROTOR-BORNE CRUISE POWER, PREDICTED (CHG-144) ──────────────────────────
   A wingless aircraft cruises on its rotors. Until CHG-144 the engine flew
   every wingless layout on NASA's PUBLISHED effective lift-to-drag ratio
   (L/De = W V / P: quadrotor 5.80, side-by-side 7.20), which cannot respond
   to the rotor: a bigger or smaller rotor flew the same cruise. This is the
   prediction that replaces it for the multicopter: NDARC's energy method.

     P = Pi + Po + Pp                                  [SRC] NDARC Theory 12-5
     Pi = kappa T v_ideal                               induced
     Po = rho A Vtip^3 (sigma/8) cd_mean F_P            profile
     Pp = D V                                           parasite (the drag the
                                                        rotors must overcome)

   F_P, the profile power's advance-ratio factor, is DEFINED in NDARC Theory
   12-5.1.2 as (4/2pi) int_0^2pi int_0^1 ((r + mu sin psi)^2 + (mu cos psi)^2
   + muz^2)^(3/2) dr dpsi. Its closed form is unreadable in every extraction
   of the PDF, so it is computed here from that definition by quadrature, and
   validation/rotor-cruise.mjs proves the quadrature against three things it
   must equal: the small-mu series 1 + 4.5 mu^2, the large-mu limit 4 mu^3,
   and the closed form at mu = 0 with axial flow.

   EVERY COEFFICIENT IS NASA'S OWN, from the NDARC input deck of NASA's
   6-passenger electric quadrotor (nasa.gov ndarc-uam-6pax-quadrotor.zip,
   quadrotorE6.list, the rotor block), defaults from the NDARC input manual v3
   where the deck is silent. Nothing here is fitted to an answer; the one
   number that sets the rotor-on-rotor level is the deck's own .65 (below).

   VALIDATED (validation/rotor-cruise.mjs) against two NASA vehicles whose
   inputs and L/De are published: the 6-passenger quadrotor (Silva et al.
   2018, Table 3: L/De 5.8 at 98 kt, 6,000 ft ISA) and the 1-passenger one
   (Johnson et al. 2018, Table 9: L/De 5.24 at 70 kt, 5,000 ft ISA+20 C).

   ROTOR ON ROTOR (N-251, CHG-144). NASA's deck sets one number, xf_multi .65,
   for a rear rotor 2.7 R behind a front one and raised 0.35 R; NDARC leaves
   the factors of any other layout to its user ("input for multiple rotors",
   Theory 2025 sec. 12-5.1.3, default 0). How the factor changes with the
   layout is Prandtl's and Munk's: in edgewise flight a rotor lifts like an
   elliptically loaded wing of span 2R (its induced power T^2/(2 rho A V) is
   that wing's induced drag times V), so two rotors interfere as two such
   lifting lines do, by their mutual induced drag, the biplane factor sigma
   (Prandtl, NACA TN 182, 1924). Munk's stagger theorem keeps the pair's total,
   2 sigma C_T on their C_Te together, whatever the stagger, and measures
   their gap across the stream, "in the wake" (Johnson, "Influence of Lift
   Offset on Rotorcraft Performance", NASA TP-2009-215404, on tandem and
   coaxial rotors). NDARC's own development of a rotor wake's velocity along
   its axis (Theory 12-8: 0 far upstream, 1 at the disk, 2 far downstream)
   splits it: f_w sigma to the rear rotor, (2 - f_w) sigma to the front, so an
   abeam pair shares it, sigma each, and a rear rotor far behind takes it
   all (coincident wakes, sigma = 1, give NDARC's x_F = 2; the front rotor's
   x_R = 0). The gap is measured from the front
   rotor's wake axis as NDARC lays it (Theory 12-8: along the total velocity
   at the disk), at the rear rotor's station, with the drawn rotor heights
   and the trim pitch. THE LEVEL IS NASA'S: the theory gives the deck's own
   rear rotor f_w sigma = 0.75 where NASA's deck, set with comprehensive
   analysis (its derivation is not published), has .65, so every factor is
   the theory's times .65/0.75 (K.xfDeck, K.deckGapR, K.deckStaggerR). The
   deck's aircraft flies the deck's factors (its front rotors .02, the
   upstream share the deck rounds to 0); a layout NASA never flew flies the
   same physics, not a count of rotors in line.

   [ASSUMED], said where they are used: equal thrust on every rotor (NASA trim
   their deck with the CG 0.8 ft forward: front CT/s .105, rear .095 on the
   1-pax, a 5 % split); the rotors' lines level (the trim pitch moves their
   heights, not their slope); the wake's development along its axis the same
   beside the axis as on it (NDARC's f_w applied to sigma); and no credit for
   the upwash beside a wake
   (sigma < 0 taken as 0): NASA's deck gives its front rotors 0 though each
   runs 2.7 R beside another, and the measurements disagree (Kostek, JAHS
   2024: diagonal rotors gain; Misiorowski, AIAA J. 2019: no net change
   behind a plus layout). */

/* NASA's quadrotor deck, rotor block (quadrotorE6.list lines 125-172). */
export const ROTOR_CRUISE_K = {
  /* induced power factor (Theory 12-5.1.1) */
  kappaHover: 1.045,   // Ki_hover (multirotor override of 1.08)
  CTsInd: 0.05,        // CTs_Hind
  kh1: 1.55, kh2: -5.0,
  Xh2: 2.0,            // input manual default (deck silent)
  kappaEdge: 1.75,     // Ki_edge
  muEdge: 0.30,        // mu_edge
  Xe: 3.2,             // ke1 = ke2 = 0, ke3 = 1
  kappaMin: 1.05, kappaMax: 10.0,   // Ki_min (deck), Ki_max (default)
  /* profile drag (Theory 12-5.1.2): d0/d2 propeller = helicopter in the deck,
     dprop 0, so the helicopter/propeller blend drops out exactly */
  d0: 0.0085,          // d0_hel (multirotor override of .0087)
  d1: 0.0, d2: 0.04, CTsDmin: 0.08,
  CTsSep: 0.10, dSep: 2.0, Xsep: 3.0,
  df1: 0.0, df2: 0.015, Xf: 3.0,
  /* stall: CTs_stall against V = sqrt(mu^2 + muz^2); fs, ds1, ds2, Xs1, Xs2 */
  stallMu:  [0.00, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.50, 0.60, 0.80],
  stallCTs: [0.15, 0.14, 0.13, 0.125, 0.12, 0.115, 0.11, 0.105, 0.10, 0.09, 0.09, 0.09],
  fStall: 1.0, dStall1: 0.4, dStall2: 20.0, Xstall1: 2.0, Xstall2: 3.0,
  /* compressibility, drag-divergence model: Mddcl 0 in the deck, so Mdd = Mdd0 */
  Mdd0: 0.79, dm1: 0.01, dm2: 1.0, Xm: 2.7,
  /* the rear rotor behind a front one: xf_multi = .65 (deck lines 165, 172),
     the level of every rotor-on-rotor factor (interferenceFactors) */
  xfDeck: 0.65,
  /* that pair at the deck's own cruise (6 pax, 98 kt, 6,000 ft ISA; Silva
     2018 Table 3), over R: its gap in the front wake (the 0.35 R rise, the
     3.1 deg trim pitch over 2.7 R, the front wake's drop) and the rear
     rotor's distance along the stream. DERIVED, not chosen:
     validation/rotor-cruise.mjs recomputes both from NASA's inputs. */
  deckGapR: 0.5707, deckStaggerR: 2.6772,
  /* the wake's development rate t (Theory 12-8), NDARC's nominal */
  wakeT: 1.0,
  /* technology factor chi: deck silent, 1. Reynolds factor: Re_ref 0 (none). */
  chi: 1.0,
};

/* Gauss-Legendre nodes and weights on [-1, 1], by Newton on P_n. */
const GL = new Map();
function gaussLegendre(n) {
  if (GL.has(n)) return GL.get(n);
  const xs = [], ws = [];
  for (let i = 1; i <= n; i++) {
    let x = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = x;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = n * (x * p1 - p0) / (x * x - 1);
      const dx = p1 / dp; x -= dx;
      if (Math.abs(dx) < 1e-15) break;
    }
    xs.push(x); ws.push(2 / ((1 - x * x) * dp * dp));
  }
  const r = { xs, ws }; GL.set(n, r); return r;
}

/** NDARC's profile-power factor F_P(mu, muz), from its definition (Theory
 *  12-5.1.2), by Gauss-Legendre in r and the midpoint rule in psi (periodic,
 *  so spectrally accurate). */
export function profileFactorFP(mu, muz = 0, nr = 32, npsi = 96) {
  const { xs, ws } = gaussLegendre(nr);
  let s = 0;
  for (let j = 0; j < npsi; j++) {
    const psi = 2 * Math.PI * (j + 0.5) / npsi, sp = Math.sin(psi), cp = Math.cos(psi);
    for (let i = 0; i < nr; i++) {
      const r = 0.5 * (xs[i] + 1), ut = r + mu * sp, ur = mu * cp;
      s += 0.5 * ws[i] * Math.pow(ut * ut + ur * ur + muz * muz, 1.5);
    }
  }
  return 4 * s / npsi;   // (4/2pi) x (2pi/npsi) x sum
}

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
}

/** NDARC's mean blade drag coefficient, standard model (Theory 12-5.1.2):
 *  cd_mean = chi (cd_basic + cd_stall + cd_comp). */
export function meanDragCoefficient(CTs, mu, muz, Mat, K = ROTOR_CRUISE_K) {
  const d = Math.abs(CTs - K.CTsDmin), dsep = Math.abs(CTs) - K.CTsSep;
  const basic = K.d0 + K.d1 * d + K.d2 * d * d + (dsep > 0 ? K.dSep * Math.pow(dsep, K.Xsep) : 0)
    + K.df1 * mu + K.df2 * Math.pow(mu, K.Xf);
  const ds = Math.abs(CTs) - K.fStall * interp(K.stallMu, K.stallCTs, Math.hypot(mu, muz));
  const stall = ds > 0 ? K.dStall1 * Math.pow(ds, K.Xstall1) + K.dStall2 * Math.pow(ds, K.Xstall2) : 0;
  const dM = Mat - K.Mdd0;
  const comp = dM > 0 ? K.dm1 * dM + K.dm2 * Math.pow(dM, K.Xm) : 0;
  return { basic, stall, comp, mean: K.chi * (basic + stall + comp) };
}

/** NDARC's induced power factor, standard model with the deck's inputs
 *  (Theory 12-5.1.1): kappa_axial = kappa_h at this blade loading (the deck's
 *  climb factor equals its hover factor and ka1..ka3 are zero), then
 *  kappa = kappa_axial + (kappa_edge - kappa_axial)(mu/mu_edge)^Xe. */
export function inducedFactor(CTs, mu, K = ROTOR_CRUISE_K) {
  const dh = CTs - K.CTsInd;
  const kAxial = K.kappaHover + K.kh1 * dh + K.kh2 * Math.pow(Math.abs(dh), K.Xh2);
  const k = kAxial + (K.kappaEdge - kAxial) * Math.pow(mu / K.muEdge, K.Xe);
  return { kAxial, kappa: Math.min(K.kappaMax, Math.max(K.kappaMin, k)) };
}

/* complex helpers for the Trefftz-plane potential below */
const csqrt = (re, im) => {
  const m = Math.hypot(re, im);
  return [Math.sqrt((m + re) / 2), (im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (m - re) / 2))];
};

/** The downwash of an elliptically loaded lifting line's far wake (semispan
 *  1, centred at the origin) at the point (y, z) of the Trefftz plane, over
 *  its value on the sheet. The wake of such a line is a flat sheet moving
 *  down at its own far-wake downwash w_T, so the flow about it is that of a
 *  flat plate of width 2 translating normal to itself: complex velocity
 *  i w_T (1 - zeta / sqrt(zeta^2 - 1)), zeta = y + i z, the root taken with
 *  its cut on the sheet, sqrt(zeta - 1) sqrt(zeta + 1). Downwash over w_T:
 *  Re(1 - zeta / sqrt(zeta^2 - 1)): 1 on the sheet, an upwash beside it,
 *  1 - z / sqrt(z^2 + 1) above its centre. */
export function wakeDownwash(y, z) {
  if (z === 0 && Math.abs(y) < 1) return 1;
  const [ar, ai] = csqrt(y - 1, z), [br, bi] = csqrt(y + 1, z);
  const rr = ar * br - ai * bi, ri = ar * bi + ai * br, d = rr * rr + ri * ri;
  return 1 - (y * rr + z * ri) / d;
}

const SIGMA_N = 160;   // Gauss-Chebyshev points: within 1e-4 of 4,000 points down to a 0.02 R gap (rotor-cruise.mjs)
const SIGMA_W = Array.from({ length: SIGMA_N }, (_, k) => Math.sin(((k + 1) * Math.PI) / (SIGMA_N + 1)) ** 2);
const SIGMA_T = Array.from({ length: SIGMA_N }, (_, k) => Math.cos(((k + 1) * Math.PI) / (SIGMA_N + 1)));
const SIGMA_WSUM = SIGMA_W.reduce((a, b) => a + b, 0);

/** Prandtl's mutual-induction factor sigma of two equal elliptically loaded
 *  lifting lines, the second's centre (dy, dz) from the first's, in units of
 *  their semispan: the second's loading integrated against the first's wake
 *  downwash, over the first's own, int Gamma_B w_A / int Gamma_A w_A, by
 *  Gauss-Chebyshev quadrature (the loading is sqrt(1 - t^2)). sigma = 1 for
 *  coincident lines; the biplane's factor for a vertical gap (Prandtl, NACA
 *  TN 182); below zero when the lines sit side by side (the upwash beside a
 *  wake). Their induced drag together is D_A + D_B + 2 sigma sqrt(D_A D_B). */
export function mutualInduction(dy, dz) {
  let num = 0;
  for (let k = 0; k < SIGMA_N; k++) num += SIGMA_W[k] * wakeDownwash(dy + SIGMA_T[k], dz);
  return num / SIGMA_WSUM;
}

/** NDARC's axial development of a rotor wake's induced velocity (Theory
 *  12-8, "vortex theory for hover", w/tR for edgewise flow), over its value
 *  at the disk, with fW = 2 (an open rotor): 1 + (w/tR)/sqrt(1 + (w/tR)^2),
 *  w the distance along the wake axis, signed: 0 far upstream, 1 at the
 *  disk, 2 far downstream. t = 1, NDARC's nominal rate. */
export function wakeDevelopment(wOverR, t = 1) {
  const u = wOverR / t;
  return 1 + u / Math.sqrt(1 + u * u);
}

/** Each rotor's interference factor x_j: C_Te,j = C_T,j + sum_i x_ij C_T,i
 *  (Theory 12-5.1.3, the factors "input for multiple rotors"). hubs [{x, y,
 *  z}] m, x aft, z up, as engine/geometry.js draws them; alpha the disk tilt
 *  (the multicopter pitches nose down by it, so a rotor aft rises by dx sin
 *  alpha); V the flight speed; v the induced velocity at each disk. A pair's
 *  mutual term is 2 sigma whatever its stagger (Munk); NDARC's development
 *  of the front rotor's wake splits it, f_w sigma to the rear rotor and
 *  (2 - f_w) sigma to the front, f_w at the rear rotor's distance along the
 *  stream: an abeam pair sigma each, a rear rotor far behind 2 sigma (x_F =
 *  2 at coincident wakes), the front one nothing (x_R = 0); both at NASA's
 *  level (the header). The gap is measured in the wake: from the front
 *  rotor's wake axis, a straight line from its hub along the total velocity
 *  at its disk (V aft, v along the disk's normal; Theory 12-8), at the rear
 *  rotor's station. Returns the per-rotor sums and the pairs. */
export function interferenceFactors(hubs, R, alpha, V, v, K = ROTOR_CRUISE_K) {
  const ca = Math.cos(alpha), sa = Math.sin(alpha), n = hubs.length;
  const level = K.xfDeck / (wakeDevelopment(K.deckStaggerR, K.wakeT) * mutualInduction(0, K.deckGapR));   // NASA's .65 on its own pair
  const x = hubs.map(() => 0), pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const [f, r] = hubs[j].x >= hubs[i].x ? [i, j] : [j, i];   // front, rear
    const dx = hubs[r].x - hubs[f].x, dy = hubs[r].y - hubs[f].y, dzb = (hubs[r].z ?? 0) - (hubs[f].z ?? 0);
    const X = dx * ca - dzb * sa;                               // the rear rotor's distance along the stream
    const drop = X * v[f] * ca / (V + v[f] * sa);               // the front wake's axis below its hub there
    const dz = dzb * ca + dx * sa + drop;                       // the rear rotor above that axis, across the stream
    const s = mutualInduction(dy / R, dz / R), fw = wakeDevelopment(X / R, K.wakeT);
    const on = s > 0 ? level * s : 0;                           // [ASSUMED] no credit for an upwash (header)
    x[r] += on * fw;
    x[f] += on * (2 - fw);
    pairs.push({ front: f, rear: r, sigma: s, toRear: on * fw, toFront: on * (2 - fw), dzWake: dz, XR: X / R });
  }
  return { x, pairs };
}

/** Ideal induced velocity in forward flight, momentum theory with the disk
 *  tilted forward by alpha (Theory 12-5.1.1): v = T / (2 rho A sqrt((V cos a)^2
 *  + (V sin a + v)^2)), solved by Newton. */
export function idealInflow(T, rho, A, V, alpha) {
  const vx = V * Math.cos(alpha), vz = V * Math.sin(alpha), c = T / (2 * rho * A);
  let v = Math.sqrt(c);
  for (let it = 0; it < 60; it++) {
    const s = Math.hypot(vx, vz + v), f = v * s - c, df = s + v * (vz + v) / s;
    const dv = f / df; v -= dv;
    if (Math.abs(dv) < 1e-12 * Math.max(1, v)) break;
  }
  return v;
}

/** Rotor-borne cruise power and effective L/De, SI units.
 *  W N; V m/s; rho kg/m^3; a speed of sound m/s; R m; sigma; Vtip m/s;
 *  Dq the aircraft's parasite drag area m^2; hubs [{x, y, z}] m, one per
 *  rotor (x aft, z up, as drawn; z 0 where not given); K the coefficients
 *  (NASA's deck by default). The rotors' factors depend on one another's
 *  inflow (a wake's slope is its rotor's v over V), so they are iterated to
 *  their fixed point. */
export function rotorborneCruise({ W, V, rho, a, R, sigma, Vtip, Dq, hubs, K = ROTOR_CRUISE_K }) {
  const n = hubs.length, A = Math.PI * R * R;
  const D = 0.5 * rho * V * V * Dq;                       // parasite drag
  const alpha = Math.atan2(D, W);                          // disk tilt that trims it
  const T = Math.hypot(W, D) / n;                          // [ASSUMED] equal thrusts
  const CT = T / (rho * A * Vtip * Vtip), CTs = CT / sigma;
  const mu = V * Math.cos(alpha) / Vtip, muz = V * Math.sin(alpha) / Vtip;
  const Mat = (Vtip / a) * Math.hypot(1 + mu, muz);       // advancing tip Mach (Theory 12-3)
  const { kAxial, kappa } = inducedFactor(CTs, mu, K);
  let v = hubs.map(() => idealInflow(T, rho, A, V, alpha)), inter = null, Te = null;
  for (let it = 0; it < 50; it++) {
    inter = interferenceFactors(hubs, R, alpha, V, v, K);
    Te = inter.x.map((xj) => T * Math.max(0, 1 + xj));   // C_Te = C_T + sum x C_T (Theory 12-5.1.3)
    const vNew = Te.map((t) => idealInflow(t, rho, A, V, alpha));
    const moved = Math.max(...vNew.map((vj, j) => Math.abs(vj - v[j])));
    v = vNew;
    if (moved <= 1e-12 * Math.max(1, ...v)) break;
  }
  let Pi = 0;
  for (let j = 0; j < n; j++) Pi += kappa * T * v[j];
  const cd = meanDragCoefficient(CTs, mu, muz, Mat, K);
  const FP = profileFactorFP(mu, muz);
  const Po = n * rho * A * Math.pow(Vtip, 3) * (sigma / 8) * cd.mean * FP;
  const Pp = D * V;
  const P = Pi + Po + Pp;
  return {
    P, Pi, Po, Pp, D, Dq, alpha, T, CTs, mu, muz, Mat, kappa, kAxial, cd, FP,
    xf: inter.x, pairs: inter.pairs, hubs: hubs.map((h) => ({ x: h.x, y: h.y, z: h.z ?? 0 })),
    LDe: W * V / P,                                         // NASA's effective L/De
    rotorLDe: W * V / (Pi + Po),
  };
}
