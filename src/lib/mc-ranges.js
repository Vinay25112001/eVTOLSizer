/* =====================================================================
   MONTE CARLO INPUT RANGES (CHG-039)
   =====================================================================
   The inputs App.jsx's runMonteCarlo draws, and the ranges the Monte Carlo
   tab opens with. They were written in App.jsx, and the tab gave them
   sources: "peer-reviewed eVTOL uncertainty literature", "validated
   Joby/Lilium/Alia", "Joby/Archer 2025 range", and Raymer, Ng & Willcox,
   and Sripad & Viswanathan, with no work, table or page for any range.
   Sripad and Viswanathan's paper (PNAS 118(45), 2021; the arXiv v1 main
   text read, not its supplement) bounds the empty weight fraction at 0.45
   and 0.55 about 0.5, not 0.43 to 0.57, states none of the other ranges,
   and runs no Monte Carlo. No source was found for these ranges, and six
   of the twelve half-widths printed beside them were not the ranges' own
   to the nearest percent (L/D 11 to 17 is ±21 %, not ±18 %; aspect ratio
   7 to 11 is ±22 %, not ±20 %). They are this tool's assumptions, and
   they are fixed: none is set from the design on screen.

   mcNote gives a range's note from the range itself, so an edited range
   keeps a true note. mcOutside names the design's inputs that lie outside
   their ranges. validation/monte-carlo-text.mjs holds both, and that this
   list is the list runMonteCarlo draws.
   ===================================================================== */

export const MC_RANGE_DEFAULTS = {
  sedCell:    { min: 250,  max: 350,  dist: "normal" },
  ewf:        { min: 0.43, max: 0.57, dist: "normal" },
  LD:         { min: 11,   max: 17,   dist: "normal" },
  etaHov:     { min: 0.62, max: 0.78, dist: "normal" },
  etaSys:     { min: 0.73, max: 0.87, dist: "normal" },
  etaBat:     { min: 0.85, max: 0.95, dist: "normal" },
  AR:         { min: 7,    max: 11,   dist: "normal" },
  payload:    { min: 410,  max: 500,  dist: "uniform" },
  propDiam:   { min: 2.0,  max: 4.0,  dist: "uniform" },
  vCruise:    { min: 55,   max: 80,   dist: "uniform" },
  range:      { min: 150,  max: 230,  dist: "uniform" },
  nPropHover: { min: 4,    max: 8,    dist: "uniform" },
};

/* The tab's cards, in its order; name is what a sentence calls the input. */
export const MC_PARAMS = [
  { key: "sedCell",    label: "Battery SED",    unit: "Wh/kg", name: "cell specific energy" },
  { key: "ewf",        label: "Empty Wt Frac",  unit: "",      name: "empty weight fraction" },
  { key: "LD",         label: "Lift/Drag L/D",  unit: "",      name: "L/D" },
  { key: "etaHov",     label: "Hover FOM η",    unit: "",      name: "hover η" },
  { key: "etaSys",     label: "System η",       unit: "",      name: "system η" },
  { key: "etaBat",     label: "Battery η",      unit: "",      name: "battery η" },
  { key: "AR",         label: "Aspect Ratio",   unit: "",      name: "aspect ratio" },
  { key: "payload",    label: "Payload",        unit: "kg",    name: "payload" },
  { key: "propDiam",   label: "Rotor Diameter", unit: "m",     name: "rotor diameter" },
  { key: "vCruise",    label: "Cruise Speed",   unit: "m/s",   name: "cruise speed" },
  { key: "range",      label: "Mission Range",  unit: "km",    name: "mission range" },
  { key: "nPropHover", label: "No. Rotors",     unit: "",      name: "rotor count" },
];

/* runMonteCarlo rounds a drawn rotor count to the nearest even number. */
export const evenRotors = (x) => Math.round(x / 2) * 2;

const ends = (r) => [Math.min(r?.min, r?.max), Math.max(r?.min, r?.max)];
const num = (v) => String(+(+v).toPrecision(3));

/* The note under a range: its half-width over its midpoint, or the even
   rotor counts it can give. */
export function mcNote(key, r) {
  const [lo, hi] = ends(r);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return "";
  if (key === "nPropHover") {
    const a = evenRotors(lo), b = evenRotors(hi);
    return a === b ? `${a} rotors` : `even counts, ${a} to ${b}`;
  }
  const mid = (lo + hi) / 2;
  return mid > 0 ? `±${Math.round((hi - lo) / 2 / mid * 100)} % about the midpoint` : "";
}

/* The design's inputs that lie outside their ranges, each as
   "name value unit (range lo to hi)". */
export function mcOutside(params, ranges) {
  if (!params || !ranges) return [];
  return MC_PARAMS.flatMap(({ key, unit, name }) => {
    const v = params[key], [lo, hi] = ends(ranges[key]);
    if (!Number.isFinite(v) || !Number.isFinite(lo) || !Number.isFinite(hi) || (v >= lo && v <= hi)) return [];
    return [`${name} ${num(v)}${unit ? " " + unit : ""} (range ${num(lo)} to ${num(hi)})`];
  });
}

/* "a", "a and b", "a, b and c". */
export const andList = (xs) => xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
