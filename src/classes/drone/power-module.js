/* =====================================================================
   DRONE POWER MODULE — the part every pack current passes through
   =====================================================================
   N-196 (CHG-079) found that the sizer booked no power module: no mass and
   no limit, although every amp the pack gives, to the rotors and to the
   avionics, passes through one. The design now picks one from the catalogue
   (POWER_DISTRIBUTION), as it picks its ESC, and the sizer (sizing.js):

     books its published mass with the other fixed masses, and refuses a
     design whose module publishes none, as it refuses any component whose
     mass is not published (unitMass): the mass is real and unknown;

     holds it to three of its published limits, the sixth mission check:
       cells    the pack's cells in series lie in its published range. A
                module that publishes two variants ("2~6S (LV) / 2~12S (HV)")
                passes if either covers the pack, and the result names which;
       hover    the whole pack current at the sized hover (every rotor's bus
                current and the avionics') is within its continuous rating;
       ceiling  the whole pack current at the thrust ceiling is within its
                burst rating, or its continuous rating where it publishes no
                burst. A module is never held to more than it publishes.
   A limit the vendor does not publish is unknown (null), shown as unknown;
   as with the other mission checks, an unknown does not fail the check.

   The ceiling is a transient (the thrust-to-weight check's all-rotors-full
   point), which is why it is held to the burst rating: Holybro states its
   burst for under 60 s. The module's own voltage drop and its regulated
   output to the flight controller are not modelled here; the power-path view
   shows the regulated output beside the sized figures.
   ===================================================================== */
import { POWER_DISTRIBUTION } from "../../data/drone-components.js";

export const DEFAULT_POWER_MODULE_ID = "holybro-pm02-v3";
export const findPowerModule = (id) => POWER_DISTRIBUTION.find((m) => m.id === id) ?? null;

/* Every cell range the module publishes: "2S-12S" is one; "2~6S (LV) / 2~12S (HV)"
   and "4-14S, maximum 60V (HV). LV variant: 2-6S" are two. "9 - 18 V" is a voltage, not a range of cells. */
export function cellRangesOf(module) {
  const out = [];
  for (const m of String(module?.lipo_cell_range ?? "").matchAll(/(\d+)\s*S?\s*[-~]\s*(\d+)\s*S(?:\s*\((LV|HV)\))?/gi))
    out.push(Object.freeze({ min: +m[1], max: +m[2], variant: m[3] ? m[3].toUpperCase() : null }));
  return out;
}

/* The mass the sizer books, or why it cannot book one. */
export function powerModuleMass(module) {
  if (!module) return { kg: null, reason: "no power module is selected",
    detail: "every current the pack gives passes through a power module, and its mass is real: pick one (N-196)" };
  if (!(module.mass_g > 0)) return { kg: null, reason: "a component mass is not published",
    detail: `${module.manufacturer} ${module.model} publishes no mass` };
  return { kg: module.mass_g / 1000, reason: null, detail: null };
}

export function powerModuleStatus(module, { cells, hoverCurrentA, ceilingCurrentA }) {
  const ranges = cellRangesOf(module), fits = ranges.filter((r) => cells >= r.min && cells <= r.max);
  const cellsWithin = ranges.length ? fits.length > 0 : null;
  const continuousA = module.max_continuous_current_a ?? null, burstA = module.max_burst_current_a ?? null;
  const ceilingLimitA = burstA ?? continuousA;
  const hoverWithin = continuousA != null && Number.isFinite(hoverCurrentA) ? hoverCurrentA <= continuousA : null;
  const ceilingWithin = ceilingLimitA != null && Number.isFinite(ceilingCurrentA) ? ceilingCurrentA <= ceilingLimitA : null;
  const parts = [cellsWithin, hoverWithin, ceilingWithin];
  return Object.freeze({
    id: module.id, model: `${module.manufacturer} ${module.model}`, massKg: module.mass_g / 1000,
    cells, cellRange: module.lipo_cell_range ?? null, ranges, variantsFitting: fits.map((r) => r.variant),
    cellsWithin, continuousA, burstA, burstDuration: module.max_burst_current_duration ?? null,
    ceilingLimitA, ceilingBasis: burstA != null ? "burst" : continuousA != null ? "continuous (no burst rating is published)" : null,
    hoverCurrentA, ceilingCurrentA, hoverWithin, ceilingWithin,
    within: parts.includes(false) ? false : parts.every((x) => x === true) ? true : null,
    sourceUrl: module.source_url ?? null,
  });
}
