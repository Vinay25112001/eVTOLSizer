/* The U.S. Standard Atmosphere, 1976 at this design's heights (CHG-108, WT-5 part 1).

   The plan behind the Weather tab's "Standard Atmosphere" panel: the air of engine/ussa76.js at the three heights
   every sizing run uses (the vertiport, the hover point above it and the cruise altitude), beside the sizer's own
   air at the same heights from engine/atmosphere.js. The sizer is not changed: the panel shows how close it is.

   The sizer reads a height as a geopotential one (its pressure law is written in H); the design's heights are taken
   here as geometric ones, the way a height is flown, and converted with eq. (18). At eVTOL heights the two differ
   by centimetres, which is inside the figures shown.

   The sizer's viscosity is a power law, MU0 (T/T0)^0.75 (FORMULA-ATM-008); the standard atmosphere's is
   Sutherland's law, eq. (51). Their difference is printed at each height, and on the design's sizing day when that
   is not the standard day (the sizer then raises every temperature by its deviation and keeps the pressure). */
import { atGeometric, sutherlandViscosity, USSA76, LAYER_BASE_M, LAYER_GRADIENT, LAYER_BASE_T, LAYER_BASE_P, HIGHEST_M, LOWEST_M } from "../engine/ussa76.js";
import { makeISA, viscosity, applySizingDay, atmosphereSet, SIZING_DAYS } from "../engine/atmosphere.js";
import { applyMissionBasis } from "../engine/mission.js";

const rel = (a, b) => a / b - 1;

/* The seven layers of Table 4, with the base temperature and pressure the equations give. */
export function layerTable() {
  return LAYER_GRADIENT.map((L, b) => ({
    layer: b,
    baseM: LAYER_BASE_M[b],
    topM: LAYER_BASE_M[b + 1],
    gradientKperKm: L * 1000,
    baseT: LAYER_BASE_T[b],
    baseP: LAYER_BASE_P[b],
  }));
}

/* One row: the standard atmosphere at geometric height h, and the sizer's standard-day air there. */
function rowAt(key, what, h) {
  const s = atGeometric(h);
  const z = makeISA(0)(h);
  return {
    key, what, h,
    T: s.T, P: s.P, rho: s.rho, a: s.a, mu: s.mu, nu: s.nu,
    sizer: { T: z.T, P: z.P, rho: z.rho, mu: viscosity(z.T) },
    diff: { rho: rel(z.rho, s.rho), mu: rel(viscosity(z.T), s.mu) },
  };
}

/* The panel's plan for a design's inputs. Returns { status: "ok", rows, day, layers } or { status: "out", h } when
   a height is outside the module's -5 to 80 km. */
export function standardAtmospherePlan(params) {
  const p = applySizingDay(applyMissionBasis(params || {}));
  const fieldElev = p.fieldElev || 0;
  const hoverH = fieldElev + (p.hoverHeight || 15.24);   // as atmosphereSet places it
  const cruiseH = p.cruiseAlt || 0;
  for (const h of [fieldElev, hoverH, cruiseH]) {
    if (!(h >= LOWEST_M && h <= HIGHEST_M)) return { status: "out", h };
  }
  const rows = [
    rowAt("field", "Vertiport", fieldElev),
    rowAt("hover", "Hover", hoverH),
    rowAt("cruise", "Cruise", cruiseH),
  ];
  const dT = p.deltaISA || 0;
  let day = null;
  if (dT !== 0) {
    /* The sizing day as the sizer flies it: atmosphereSet(p) at the cruise height, against Sutherland at that day's
       temperature. */
    const cr = atmosphereSet(p).cruise;
    day = { dT, label: SIZING_DAYS[p.sizingDay]?.label, Tcruise: cr.T, muDiff: rel(viscosity(cr.T), sutherlandViscosity(cr.T)) };
  }
  return { status: "ok", rows, day, layers: layerTable(), constants: USSA76 };
}
