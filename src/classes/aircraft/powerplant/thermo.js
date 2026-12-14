/* =====================================================================
   GAS PROPERTIES FOR THE ENGINE CYCLES — air and its combustion products
   =====================================================================
   Pure and SI: K, Pa, J/kg, J/(kg K). Used by cycle.js for every engine
   view of the aircraft studio.

   SPECIES DATA. McBride, Zehe & Gordon, "NASA Glenn Coefficients for
   Calculating Thermodynamic Properties of Individual Species", NASA/TP-
   2002-211556 (public domain), p. 2 eqs. (1)-(3), the form CEA uses:
     cp/R  = a1 T^-2 + a2 T^-1 + a3 + a4 T + a5 T^2 + a6 T^3 + a7 T^4
     h/RT  = -a1 T^-2 + a2 ln(T)/T + a3 + a4 T/2 + a5 T^2/3 + a6 T^3/4
             + a7 T^4/5 + b1/T
     s0/R  = -a1 T^-2/2 - a2 T^-1 + a3 ln T + a4 T + a5 T^2/2 + a6 T^3/3
             + a7 T^4/4 + b2
   per mole, gas standard state 1 bar, h measured from the elements at
   298.15 K, so a formation enthalpy is inside h. R = 8.314510 J/(mol K)
   (p. 7), the value the coefficients were fitted with. The coefficients
   below, 200-1000 K and 1000-6000 K, are the TP's own listing for N2, O2,
   Ar, CO2 and H2O, copied by script and checked by the same script against
   pyCycle's copy (OpenMDAO/pyCycle, pycycle/thermo/cea/thermo_data/
   janaf.py, Apache-2.0, commit ee7e161): every value agrees except N2's two
   b2, which pyCycle carries 4.3e-6 lower (an entropy constant; it cancels
   in every process here).

   WHAT IS MODELLED AND WHAT IS NOT. Dry air of fixed composition (pyCycle
   pycycle/constants.py CEA_AIR_COMPOSITION, in element moles per gram:
   N 5.39157698e-2, O 1.44860137e-2, Ar 3.23319235e-4, C 1.10132233e-5)
   burning a CxHy fuel lean and COMPLETELY, to CO2 and H2O. pyCycle and
   CEA solve for chemical equilibrium instead; at turbine-inlet
   temperatures under about 2000 K the dissociated species (CO, OH, NO)
   are a small part of the gas, and the validation gate measures the
   difference against pyCycle's published results rather than assuming it.

   THE FUEL'S OWN ENTHALPY. Jet-A is C12H23, 167.31102 g/mol, with an
   assigned enthalpy of -303.403 kJ/mol as a liquid and -249.657 kJ/mol as
   a gas at 298.15 K (NASA/TP-2002-211556 Table B3, p. 40). Liquid fuel at
   298.15 K is the default here. pyCycle's combustor adds the fuel with an
   enthalpy of zero (its 'mix:h' input defaults to 0 Btu/lbm and its HBTF
   example leaves it so), which treats the fuel as its elements and so
   releases about 1.8 MJ/kg more heat per kilogram than the liquid. The
   'elements' option reproduces that, for the validation only.
   ===================================================================== */

export const R_UNIVERSAL_TP = 8.314510;            // J/(mol K), NASA/TP-2002-211556 p. 7

export const SPECIES = Object.freeze({
  N2: Object.freeze({ M: 28.0134, lo: [2.210371497e+04, -3.818461820e+02, 6.082738360e+00, -8.530914410e-03, 1.384646189e-05, -9.625793620e-09, 2.519705809e-12, 7.108460860e+02, -1.076003744e+01], hi: [5.877124060e+05, -2.239249073e+03, 6.066949220e+00, -6.139685500e-04, 1.491806679e-07, -1.923105485e-11, 1.061954386e-15, 1.283210415e+04, -1.586640027e+01] }),
  O2: Object.freeze({ M: 31.9988, lo: [-3.425563420e+04, 4.847000970e+02, 1.119010961e+00, 4.293889240e-03, -6.836300520e-07, -2.023372700e-09, 1.039040018e-12, -3.391454870e+03, 1.849699470e+01], hi: [-1.037939022e+06, 2.344830282e+03, 1.819732036e+00, 1.267847582e-03, -2.188067988e-07, 2.053719572e-11, -8.193467050e-16, -1.689010929e+04, 1.738716506e+01] }),
  Ar: Object.freeze({ M: 39.948, lo: [0.000000000e+00, 0.000000000e+00, 2.500000000e+00, 0.000000000e+00, 0.000000000e+00, 0.000000000e+00, 0.000000000e+00, -7.453750000e+02, 4.379674910e+00], hi: [2.010538475e+01, -5.992661070e-02, 2.500069401e+00, -3.992141160e-08, 1.205272140e-11, -1.819015576e-15, 1.078576636e-19, -7.449939610e+02, 4.379180110e+00] }),
  CO2: Object.freeze({ M: 44.0095, lo: [4.943650540e+04, -6.264116010e+02, 5.301725240e+00, 2.503813816e-03, -2.127308728e-07, -7.689988780e-10, 2.849677801e-13, -4.528198460e+04, -7.048279440e+00], hi: [1.176962419e+05, -1.788791477e+03, 8.291523190e+00, -9.223156780e-05, 4.863676880e-09, -1.891053312e-12, 6.330036590e-16, -3.908350590e+04, -2.652669281e+01] }),
  H2O: Object.freeze({ M: 18.01528, lo: [-3.947960830e+04, 5.755731020e+02, 9.317826530e-01, 7.222712860e-03, -7.342557370e-06, 4.955043490e-09, -1.336933246e-12, -3.303974310e+04, 1.724205775e+01], hi: [1.034972096e+06, -2.412698562e+03, 4.646110780e+00, 2.291998307e-03, -6.836830480e-07, 9.426468930e-11, -4.822380530e-15, -1.384286509e+04, -7.978148510e+00] }),
});
const NAMES = Object.keys(SPECIES);
export const T_MIN = 200, T_MAX = 6000;            // K, the range of the fits

/* Fuels: formula, molar mass (g/mol), and the assigned enthalpy (J/mol)
   of the state it enters the burner in. */
export const FUELS = Object.freeze({
  "Jet-A(L)": Object.freeze({ C: 12, H: 23, M: 167.31102, hf: -303.403e3, src: "NASA/TP-2002-211556 Table B3, p. 40 (liquid, 298.15 K)" }),
  "Jet-A(g)": Object.freeze({ C: 12, H: 23, M: 167.31102, hf: -249.657e3, src: "NASA/TP-2002-211556 Table B3, p. 40 (gas, 298.15 K)" }),
  elements: Object.freeze({ C: 12, H: 23, M: 167.31102, hf: 0, src: "pyCycle's convention: the fuel enters with zero enthalpy, as its elements" }),
});

/* Dry air, moles of each species per kg, from the element moles per gram. */
const AIR = (() => {
  const N = 5.39157698e-2, O = 1.44860137e-2, Ar = 3.23319235e-4, C = 1.10132233e-5;   // mol/g
  return Object.freeze({ N2: 1000 * N / 2, O2: 1000 * (O - 2 * C) / 2, Ar: 1000 * Ar, CO2: 1000 * C, H2O: 0 });
})();
export const airMolesPerKg = () => ({ ...AIR });

/* The gas after f kg of fuel per kg of air has burned completely. A
   "gas" is { far, n: moles of each species per kg of mixture, R: J/(kg K) }.
   far is fuel per unit AIR mass; f = 0 is air. Lean only: the oxygen must
   suffice. */
export function gasOf(far = 0, fuel = FUELS["Jet-A(L)"]) {
  const f = Math.max(0, Number(far) || 0);
  const nf = (1000 * f) / fuel.M;                  // mol of fuel per kg of air
  const per = { ...AIR };
  per.CO2 += fuel.C * nf;
  per.H2O += (fuel.H / 2) * nf;
  per.O2 -= (fuel.C + fuel.H / 4) * nf;
  if (per.O2 < 0) throw new Error(`gas: fuel-air ratio ${f} is richer than stoichiometric`);
  const n = {};
  let ntot = 0;
  for (const k of NAMES) { n[k] = per[k] / (1 + f); ntot += n[k]; }
  return Object.freeze({ far: f, fuel, n: Object.freeze(n), R: ntot * R_UNIVERSAL_TP });
}
/* kg of fuel per kg of air that uses all the oxygen. */
export const stoichiometricFAR = (fuel = FUELS["Jet-A(L)"]) => (AIR.O2 / (fuel.C + fuel.H / 4)) * fuel.M / 1000;

/* Mixing two gases by mass (W in kg/s): the result's far is total fuel over total air. */
export function mixGas(gA, wA, gB, wB) {
  const airA = wA / (1 + gA.far), airB = wB / (1 + gB.far);
  if (gA.fuel !== gB.fuel && gA.far > 0 && gB.far > 0) throw new Error("mixGas: two different fuels");
  return gasOf((airA * gA.far + airB * gB.far) / (airA + airB), gA.far > 0 ? gA.fuel : gB.fuel);
}

function coeff(sp, T) { return T < 1000 ? sp.lo : sp.hi; }
function inRange(T) {
  if (!(T >= T_MIN && T <= T_MAX)) throw new Error(`gas properties: T = ${T} K is outside ${T_MIN}-${T_MAX} K`);
}
/* cp, J/(kg K) */
export function cp(T, g) {
  inRange(T);
  let s = 0;
  for (const k of NAMES) {
    const a = coeff(SPECIES[k], T);
    s += g.n[k] * (a[0] / (T * T) + a[1] / T + a[2] + a[3] * T + a[4] * T * T + a[5] * T ** 3 + a[6] * T ** 4);
  }
  return s * R_UNIVERSAL_TP;
}
/* h, J/kg, from the elements at 298.15 K, plus the fuel's own enthalpy
   carried by the burnt mixture (so that energy balances close). */
export function h(T, g) {
  inRange(T);
  let s = 0;
  for (const k of NAMES) {
    const a = coeff(SPECIES[k], T);
    s += g.n[k] * T * (-a[0] / (T * T) + a[1] * Math.log(T) / T + a[2] + a[3] * T / 2 + a[4] * T * T / 3
      + a[5] * T ** 3 / 4 + a[6] * T ** 4 / 5 + a[7] / T);
  }
  return s * R_UNIVERSAL_TP;
}
/* The temperature part of the entropy at 1 bar, J/(kg K), composition
   fixed: s(T, P) = sT(T) - R ln(P / 1 bar) + (a constant of mixing). */
export function sT(T, g) {
  inRange(T);
  let s = 0;
  for (const k of NAMES) {
    const a = coeff(SPECIES[k], T);
    s += g.n[k] * (-a[0] / (2 * T * T) - a[1] / T + a[2] * Math.log(T) + a[3] * T + a[4] * T * T / 2
      + a[5] * T ** 3 / 3 + a[6] * T ** 4 / 4 + a[8]);
  }
  return s * R_UNIVERSAL_TP;
}
export const gamma = (T, g) => { const c = cp(T, g); return c / (c - g.R); };

/* Inverses by Newton's method on the monotonic functions above. */
export function TofH(hTarget, g, T0 = 800) {
  let T = T0;
  for (let i = 0; i < 60; i++) {
    const dT = (h(T, g) - hTarget) / cp(T, g);
    T = Math.min(T_MAX, Math.max(T_MIN, T - dT));
    if (Math.abs(dT) < 1e-9 * T) return T;
  }
  throw new Error("TofH: no convergence");
}
/* T after an isentropic change from (T1, P1) to P2. */
export function TofS(sTarget, g, T0 = 800) {
  let T = T0;
  for (let i = 0; i < 60; i++) {
    const dT = (sT(T, g) - sTarget) * T / cp(T, g);
    T = Math.min(T_MAX, Math.max(T_MIN, T - dT));
    if (Math.abs(dT) < 1e-9 * T) return T;
  }
  throw new Error("TofS: no convergence");
}
export const isentropicT = (T1, P1, P2, g) => TofS(sT(T1, g) + g.R * Math.log(P2 / P1), g, T1 * (P2 / P1) ** 0.28);

/* A flow station: total state plus mass flow. */
export function station({ Tt, Pt, W, g, name }) {
  return Object.freeze({ name, Tt, Pt, W, g, ht: h(Tt, g), far: g.far });
}

/* Static state of a stream of total (Tt, Pt) moving at speed: either at a
   given static pressure Ps (expanded to it), or at Mach 1 (choked). */
export function staticAtPs(Tt, Pt, Ps, g) {
  const Ts = isentropicT(Tt, Pt, Ps, g);
  const V = Math.sqrt(Math.max(0, 2 * (h(Tt, g) - h(Ts, g))));
  const a = Math.sqrt(gamma(Ts, g) * g.R * Ts);
  return { Ts, Ps, V, M: V / a, rho: Ps / (g.R * Ts) };
}
export function staticAtMach1(Tt, Pt, g) {
  const ht = h(Tt, g);
  let Ts = Tt / 1.2;
  for (let i = 0; i < 60; i++) {
    const a2 = gamma(Ts, g) * g.R * Ts, res = 2 * (ht - h(Ts, g)) - a2;
    const d = -2 * cp(Ts, g) - gamma(Ts, g) * g.R;      // d(res)/dTs, gamma's own slope neglected (Newton still converges)
    const step = res / d;
    Ts -= step;
    if (Math.abs(step) < 1e-10 * Ts) break;
  }
  const Ps = Pt * Math.exp((sT(Ts, g) - sT(Tt, g)) / g.R);
  const V = Math.sqrt(gamma(Ts, g) * g.R * Ts);
  return { Ts, Ps, V, M: 1, rho: Ps / (g.R * Ts) };
}
/* Static state at a given Mach number (for flow areas). */
export function staticAtMach(Tt, Pt, M, g) {
  const ht = h(Tt, g);
  let Ts = Tt / (1 + 0.2 * M * M);
  for (let i = 0; i < 60; i++) {
    const a2 = gamma(Ts, g) * g.R * Ts, res = 2 * (ht - h(Ts, g)) - M * M * a2;
    const d = -2 * cp(Ts, g) - M * M * gamma(Ts, g) * g.R;
    const step = res / d;
    Ts -= step;
    if (Math.abs(step) < 1e-10 * Ts) break;
  }
  const Ps = Pt * Math.exp((sT(Ts, g) - sT(Tt, g)) / g.R);
  const V = M * Math.sqrt(gamma(Ts, g) * g.R * Ts);
  return { Ts, Ps, V, M, rho: Ps / (g.R * Ts) };
}
/* Total state of a stream at static (Ts, Ps) moving at V. */
export function totalOf(Ts, Ps, V, g) {
  const Tt = TofH(h(Ts, g) + V * V / 2, g, Ts);
  const Pt = Ps * Math.exp((sT(Tt, g) - sT(Ts, g)) / g.R);
  return { Tt, Pt };
}
