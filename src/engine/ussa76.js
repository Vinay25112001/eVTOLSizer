/* The U.S. Standard Atmosphere, 1976, below 80 km (CHG-108, WT-5 part 1).

   One reference atmosphere for the whole app, written from the document itself: U.S. Standard Atmosphere, 1976
   (NOAA, NASA and the U.S. Air Force; NASA TM-X-74335, October 1976), read from its printed pages:

   - Constants (Table 2B and pp. 3-4): g0 = 9.80665 m/s^2, R* = 8.31432e3 N m/(kmol K), M0 = 28.9644 kg/kmol,
     P0 = 101325 Pa, T0 = 288.15 K, r0 = 6356.766 km, Sutherland's beta = 1.458e-6 kg/(s m K^1/2) and S = 110.4 K,
     gamma = 1.40. (Table 2 prints S as "110 K"; the text under eq. (51) on p. 19 gives 110.4, and Table 10's
     sea-level viscosity 1.7894e-5 is the value 110.4 gives: 110 would give 1.7912e-5.)
   - The seven layers of Table 4: geopotential bases 0, 11, 20, 32, 47, 51, 71 and 84.852 km', molecular-scale
     temperature gradients -6.5, 0.0, +1.0, +2.8, 0.0, -2.8 and -2.0 K/km'.
   - Geopotential height from geometric height, eq. (18): H = r0 Z / (r0 + Z), and back, eq. (19): Z = r0 H / (r0 - H).
     Gravity, eq. (17): g = g0 (r0 / (r0 + Z))^2.
   - Pressure, eqs. (33a) and (33b), layer by layer from the bases up, with the exponent g0' M0 / (R* L).
   - Density from the gas law, P M0 / (R* T_M); the speed of sound, eq. (50): (gamma R* T_M / M0)^1/2; dynamic
     viscosity, eq. (51): beta T^3/2 / (T + S); kinematic viscosity, eq. (52): mu / rho.

   Below 80 km the molecular weight is M0 (the document's ratio M/M0 departs from 1 only above it), so the kinetic
   temperature T equals the molecular-scale temperature T_M and the module stops there: it refuses a height above
   80 km geometric, and below -5 km, where the document's tables start. validation/ussa76.mjs checks it against rows
   of the document's Table I and its Table 10, read from the printed pages, and checks every other atmosphere in the
   app against it over the heights that atmosphere is used at.

   Units: SI. Heights in metres; a "geopotential metre" (m') is the document's unit for H. */

export const USSA76 = Object.freeze({
  g0: 9.80665,        // m/s^2 (and m^2/(s^2 m') for g0' in the pressure exponent)
  Rstar: 8.31432e3,   // N m/(kmol K)
  M0: 28.9644,        // kg/kmol, sea-level mean molecular weight
  P0: 101325,         // Pa
  T0: 288.15,         // K
  r0: 6356766,        // m, the effective earth radius of eq. (17)
  beta: 1.458e-6,     // kg/(s m K^1/2), Sutherland's constant
  S: 110.4,           // K, Sutherland's temperature
  gamma: 1.4,
});

/* Table 4: geopotential base of each layer, m', and its molecular-scale temperature gradient, K/m'. */
export const LAYER_BASE_M = Object.freeze([0, 11000, 20000, 32000, 47000, 51000, 71000, 84852]);
export const LAYER_GRADIENT = Object.freeze([-6.5e-3, 0, 1.0e-3, 2.8e-3, 0, -2.8e-3, -2.0e-3]);

export const LOWEST_M = -5000;   // geometric, where the document's Table I starts
export const HIGHEST_M = 80000;  // geometric, the top of the constant-M0 region

const { g0, Rstar, M0, P0, T0, r0, beta, S, gamma } = USSA76;
const EXP = g0 * M0 / Rstar;     // g0' M0 / R*, K/m'

export const geopotentialHeight = (Z) => r0 * Z / (r0 + Z);   // eq. (18)
export const geometricHeight = (H) => r0 * H / (r0 - H);      // eq. (19)
export const gravity = (Z) => g0 * (r0 / (r0 + Z)) ** 2;      // eq. (17)

/* Pressure through one layer, from its base (Tb, Pb) a geopotential distance dH up it: eq. (33a) for a gradient,
   eq. (33b) for an isothermal layer. */
function layerPressure(Pb, Tb, L, dH) {
  return L === 0 ? Pb * Math.exp(-EXP * dH / Tb) : Pb * Math.pow(Tb / (Tb + L * dH), EXP / L);
}

/* The temperature and pressure at each base, worked up from sea level by the same equations. */
const BASE_T = [T0], BASE_P = [P0];
for (let b = 0; b < LAYER_GRADIENT.length; b++) {
  const dH = LAYER_BASE_M[b + 1] - LAYER_BASE_M[b];
  BASE_T.push(BASE_T[b] + LAYER_GRADIENT[b] * dH);
  BASE_P.push(layerPressure(BASE_P[b], BASE_T[b], LAYER_GRADIENT[b], dH));
}
export const LAYER_BASE_T = Object.freeze(BASE_T);
export const LAYER_BASE_P = Object.freeze(BASE_P);

export const sutherlandViscosity = (T) => beta * T ** 1.5 / (T + S);   // eq. (51)

/* The standard atmosphere at a geopotential height H (m'). The first layer's law runs on below sea level, as the
   document's tables do. */
export function atGeopotential(H) {
  if (!Number.isFinite(H)) throw new Error(`ussa76: height must be a number, got ${H}`);
  const Z = geometricHeight(H);
  if (Z < LOWEST_M - 1e-6 || Z > HIGHEST_M + 1e-6) {
    throw new Error(`ussa76: ${Z.toFixed(0)} m is outside ${LOWEST_M} to ${HIGHEST_M} m, the heights this module covers`);
  }
  let b = 0;
  while (b < LAYER_GRADIENT.length - 1 && H >= LAYER_BASE_M[b + 1]) b++;
  const dH = H - LAYER_BASE_M[b], L = LAYER_GRADIENT[b];
  const T = LAYER_BASE_T[b] + L * dH;   // T_M, equal to T below 80 km
  const P = layerPressure(LAYER_BASE_P[b], LAYER_BASE_T[b], L, dH);
  const rho = P * M0 / (Rstar * T);
  const mu = sutherlandViscosity(T);
  return {
    Z, H, T, P, rho,
    a: Math.sqrt(gamma * Rstar * T / M0),   // eq. (50)
    mu,
    nu: mu / rho,                            // eq. (52)
    g: gravity(Z),
    layer: b,
  };
}

/* The standard atmosphere at a geometric height Z (m). */
export const atGeometric = (Z) => atGeopotential(geopotentialHeight(Z));
