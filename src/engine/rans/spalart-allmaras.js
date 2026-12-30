/* =====================================================================
   THE SPALART–ALLMARAS TURBULENCE MODEL: its terms, and nothing else (CHG-123)
   =====================================================================
   One transport equation for the working variable nut~ (m²/s). The eddy
   viscosity of the Reynolds-averaged equations is nu_t = nut~ fv1, and

     D nut~/Dt = P − D + (1/sigma) [ div((nu + nut~) grad nut~) + cb2 |grad nut~|² ].

   This module gives the model's constants, its functions, the eddy
   viscosity, the diffusion coefficient and the two sources P and D. A flow
   solver assembles the equation from them; the flat plate in
   validation/spalart-allmaras.mjs is the first that does.

   SOURCE. Every formula is one of a single paper:
     S. R. Allmaras, F. T. Johnson and P. R. Spalart, "Modifications and
     clarifications for the implementation of the Spalart-Allmaras
     turbulence model", ICCFD7-1902, Seventh International Conference on
     Computational Fluid Dynamics, Big Island, Hawaii, 2012.
       §2.1, eq. 1-8:  the baseline model, "version Ia" of Spalart and
                       Allmaras (La Recherche Aérospatiale 1994, no. 1,
                       pp. 5-21), and its constants;
       §3.1, eq. 11-13: the modified vorticity S~ kept positive (cv2, cv3);
       §3.2, eq. 14, 21, 22: negative nut~ ("SA-neg"): no eddy viscosity,
                       production on the vorticity itself, destruction with
                       its sign changed, and a diffusion coefficient that
                       stays positive (cn1);
       §4, eq. 30, 33: the law of the wall the model holds exactly, in
                       closed form, for kappa = 0.41 and cv1 = 7.1.
   The flows meant here are fully turbulent, so the trip term (ft1) is left
   out. ft2 is kept, and the free stream must then carry nut~/nu of 3 to 5
   (§2.3).

   NO CAP ON nut~ (§2.4: such caps "produce an artificial Reynolds number
   dependence").

   UNITS. Any consistent set: nu and nut~ in m²/s, S in 1/s, d in m.
   ===================================================================== */

/** The constants of eq. 1-8 (§2.1), cv2 and cv3 (§3.1), and cn1 (§3.2).
 *  cw1 is not a free constant: it is cb1/kappa² + (1 + cb2)/sigma. */
export const SA = (() => {
  const c = {
    cb1: 0.1355, sigma: 2 / 3, cb2: 0.622, kappa: 0.41,
    cw2: 0.3, cw3: 2, cv1: 7.1, ct3: 1.2, ct4: 0.5, rlim: 10,
    cv2: 0.7, cv3: 0.9,
    cn1: 16,
  };
  c.cw1 = c.cb1 / (c.kappa * c.kappa) + (1 + c.cb2) / c.sigma;
  return Object.freeze(c);
})();

/** eq. 1: fv1 = chi³/(chi³ + cv1³), with chi = nut~/nu. */
export function fv1(chi) {
  const c3 = chi * chi * chi;
  return c3 / (c3 + SA.cv1 * SA.cv1 * SA.cv1);
}

/** eq. 4: fv2 = 1 − chi/(1 + chi fv1). */
export function fv2(chi) {
  return 1 - chi / (1 + chi * fv1(chi));
}

/** eq. 6: ft2 = ct3 exp(−ct4 chi²). */
export function ft2(chi) {
  return SA.ct3 * Math.exp(-SA.ct4 * chi * chi);
}

/** eq. 5: fw = g [(1 + cw3⁶)/(g⁶ + cw3⁶)]^(1/6), with g = r + cw2 (r⁶ − r). */
export function fw(r) {
  const g = r + SA.cw2 * (Math.pow(r, 6) - r);
  const c6 = Math.pow(SA.cw3, 6);
  return g * Math.pow((1 + c6) / (Math.pow(g, 6) + c6), 1 / 6);
}

/** The modified vorticity S~ (eq. 4), kept positive by eq. 11-12.
 *  S: the vorticity's magnitude; nut: nut~; nu: the molecular viscosity;
 *  d: the distance to the nearest wall. */
export function modifiedVorticity(S, nut, nu, d) {
  const Sbar = (nut * fv2(nut / nu)) / (SA.kappa * SA.kappa * d * d);     // eq. 11
  if (Sbar >= -SA.cv2 * S) return S + Sbar;                              // eq. 12, first line
  return S + (S * (SA.cv2 * SA.cv2 * S + SA.cv3 * Sbar)) / ((SA.cv3 - 2 * SA.cv2) * S - Sbar);
}

/** eq. 1, with §3.2: nu_t = nut~ fv1 for positive nut~, and none for negative. */
export function eddyViscosity(nut, nu) {
  return nut > 0 ? nut * fv1(nut / nu) : 0;
}

/** The diffusion term's coefficient: nu + nut~ (eq. 2), or nu + nut~ fn for
 *  negative nut~, fn = (cn1 + chi³)/(cn1 − chi³) (eq. 14, 21). Divide it by
 *  sigma where it is used. */
export function diffusivity(nut, nu) {
  if (nut >= 0) return nu + nut;
  const c3 = Math.pow(nut / nu, 3);
  return nu + (nut * (SA.cn1 + c3)) / (SA.cn1 - c3);
}

/** Production P and wall destruction D, so that the source is P − D (eq. 3);
 *  for negative nut~, eq. 22: P = cb1 (1 − ct3) S nut~ and D = −cw1 (nut~/d)².
 *  withFt2 = false drops the laminar-suppression term of the positive model
 *  only (§2.3, "SA-noft2"); eq. 22 keeps ct3. Returns { P, D, St, r }. */
export function sourceTerms(nut, nu, S, d, { withFt2 = true } = {}) {
  const k2d2 = SA.kappa * SA.kappa * d * d;
  if (nut < 0) {
    return { P: SA.cb1 * (1 - SA.ct3) * S * nut, D: -SA.cw1 * (nut / d) * (nut / d), St: S, r: 0 };
  }
  const chi = nut / nu, f2 = withFt2 ? ft2(chi) : 0;
  const St = modifiedVorticity(S, nut, nu, d);
  const r = St > 0 ? Math.min(nut / (St * k2d2), SA.rlim) : SA.rlim;
  const P = SA.cb1 * (1 - f2) * St * nut;
  const D = (SA.cw1 * fw(r) - (SA.cb1 / (SA.kappa * SA.kappa)) * f2) * (nut / d) * (nut / d);
  return { P, D, St, r };
}

/* ── The law of the wall (§4) ─────────────────────────────────────────
   Next to a wall with constant total stress the model is solved exactly by
   nut~ = kappa u_tau y. The velocity in wall units then has the slope of
   eq. 30 and the closed form of eq. 33, whose constants the paper gives for
   kappa = 0.41 and cv1 = 7.1. */
const LAW = Object.freeze({
  B: 5.0333908790505579, a1: 8.148221580024245, b1: 7.4600876082527945,
  a2: -6.9287093849022945, b2: 7.468145790401841,
  c1: 2.5496773539754747, c2: 1.3301651588535228, c3: 3.599459109332379, c4: 3.6397531868684494,
});

/** eq. 33: u+ at y+, from the wall (u+ = 0 at y+ = 0) to the log layer. */
export function lawOfTheWallUplus(yp) {
  const L = LAW;
  return L.B + L.c1 * Math.log((yp + L.a1) ** 2 + L.b1 ** 2) - L.c2 * Math.log((yp + L.a2) ** 2 + L.b2 ** 2)
    - L.c3 * Math.atan2(L.b1, yp + L.a1) - L.c4 * Math.atan2(L.b2, yp + L.a2);
}

/** eq. 30: du+/dy+ = (cv1³ + (kappa y+)³)/(cv1³ + (kappa y+)³ (1 + kappa y+)). */
export function lawOfTheWallSlope(yp) {
  const k = SA.kappa * yp, c3 = SA.cv1 ** 3, k3 = k * k * k;
  return (c3 + k3) / (c3 + k3 * (1 + k));
}

/** The log-law constant B of eq. 33's far end, u+ → (1/kappa) ln(y+ + 1/kappa) + B. */
export const LAW_B = LAW.B;
