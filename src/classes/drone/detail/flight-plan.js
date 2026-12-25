/* =====================================================================
   DRONE IN DETAIL — ESTIMATE FLIGHT: the plan (pure)

   The drone AS BUILT carrying extra weight: the same parts and the same
   number of packs, at the sized all-up mass plus the extra. Every number
   is the sizer's own. The hover point is sizing.js evaluateAtMass() at
   that mass with the design's packs, which at no extra weight is exactly
   the sizer's own hover point (sizeDrone() ends with the same call). The
   minutes and their P10/P90 band are battery.js usableEnergyWh() and
   enduranceMin(), as sizeDrone() takes them; the thrust ceiling is
   maxThrustPerRotorN(); the limits are the sizer's own checks. The
   Battery & endurance tab answers another question: it re-sizes the
   drone at every payload, so its pack count changes there and not here.

   THE AIRFLOW LINES are a picture of each rotor's ideal hover wake, from
   the NDARC Theory manual (NASA TP-2015-218751, sections 11-4.1 and
   11-8): wake.js holds the wake and its particles.

   Analysis only: nothing here changes the design or the sizing.
   ===================================================================== */
import { evaluateAtMass, maxThrustPerRotorN, G } from "../sizing.js";
import { usableEnergyWh, enduranceMin, dischargeLimitStatus } from "../battery.js";
import { powerModuleStatus } from "../power-module.js";
import { convertDisplay, convertText, chartAxis } from "../../../lib/units.js";
import { niceTicks } from "../../../ui/axis-ticks.js";
import { fixed } from "./inside-plan.js";
import { inducedVelocity, FLOW_SLOWDOWN } from "./wake.js";

export const FLIGHT_CAVEAT = "The drone as built, carrying more: the same parts and packs, each number the sizer's own. "
  + "Hover only, in still air at the design's altitude. The airflow lines are a picture of each rotor's ideal wake, "
  + "not a flow solution.";
export const FLIGHT_BAND = "Line: best guess. Band: the sizer's likely range (P10 to P90), from the measured spread of "
  + "the speed controllers' efficiency, the only measured uncertainty in this chain.";
export const FLIGHT_RESIZE_NOTE = "To see the drone re-sized for each payload (its pack count can change), "
  + "use the Battery & endurance tab.";
export const FLOW_NOTE = "The airflow lines are a picture from the NDARC Theory manual (NASA TP-2015-218751, sections "
  + "11-4.1 and 11-8): air speeds up through each disc to twice its induced speed far below, and the wake narrows. "
  + "No ground, no rotor feels its neighbours, and the air is slowed for the eye.";
export const HEAT_NOTE = "Heat is shown in watts, not degrees: the parts catalogue records no thermal resistance for "
  + "any motor or speed controller, and a temperature needs one.";
export const ALL_CLEAR = "Meets the mission, its worse case too, and the thrust to weight the design asks, inside every published limit.";

/* The sweep: 0.1 kg steps, to the first weight the sizer finds no hover point for, or to 10 kg, the most it
   tries. No separate thrust-ceiling stop is needed: the ceiling is the lower of the propeller's last measured
   rpm and the rpm at duty 1 on the loaded pack (maxThrustPerRotorN), and a hover past either already has no
   hover point (rpmForThrust refuses past the measured range; the speed controller cannot pass duty 1). */
export const EXTRA_STEP_KG = 0.1;
export const EXTRA_MAX_KG = 10;
const hovers = (p) => p.feasible;

/* The fields of the design this plan reads; selection and declared go whole to the sizer's own functions. */
export const FLIGHT_FIELDS = Object.freeze({
  result: ["status", "massKg", "massBreakdown", "rotors", "rho"],
  v: ["altitudeM"],
  mission: ["hoverEnduranceMin"],
  whole: ["selection", "declared"],
});
export function flightField(design, part, key) {
  if (part === "whole") {
    if (!FLIGHT_FIELDS.whole.includes(key)) throw new Error(`estimate flight: ${key} is not a field this view reads`);
    return design?.[key];
  }
  if (!FLIGHT_FIELDS[part]?.includes(key)) throw new Error(`estimate flight: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

/* ── One point: the drone as built at its sized mass plus extraKg ── */
function inputs(design) {
  const result = (k) => flightField(design, "result", k);
  const sel = flightField(design, "whole", "selection"), dec = flightField(design, "whole", "declared");
  return { sel, dec, m0: result("massKg"), packs: result("massBreakdown").packs, N: result("rotors"), rho: result("rho") };
}
export function flightPoint(design, extraKg) {
  const { sel, dec, m0, packs, N, rho } = inputs(design);
  const massKg = m0 + extraKg;
  const ev = evaluateAtMass(massKg, sel, dec, { rho, packs });
  if (!ev.feasible) return { extraKg, massKg, feasible: false, reason: ev.reason, detail: ev.detail };
  const energy = usableEnergyWh(sel.battery, { usableFraction: dec.usableFraction, packs });
  const end = enduranceMin({ usableWh: energy.usableWh, powerW: ev.cellPowerW });
  const endP10 = enduranceMin({ usableWh: energy.usableWh, powerW: ev.cellPowerW_p90 });
  const endP90 = enduranceMin({ usableWh: energy.usableWh, powerW: ev.cellPowerW_p10 });
  const maxT = maxThrustPerRotorN(sel, rho, { avionicsPowerW: dec.avionicsPowerW, packs });
  const discharge = dischargeLimitStatus(sel.battery, (ev.esc.busCurrentA * N) / packs);
  const pm = powerModuleStatus(sel.powerModule, { cells: sel.packCells, hoverCurrentA: ev.pack.currentA, ceilingCurrentA: maxT.packCurrentA });
  return {
    extraKg, massKg, feasible: true, packs, hover: ev,
    minutes: end.minutes, minutesP10: endP10.minutes, minutesP90: endP90.minutes, storedWh: energy.totalWh,
    thrustToWeight: (maxT.thrustN * N) / (massKg * G), thrustToWeightRequired: dec.thrustToWeightRequired,
    hoverThrottle: ev.thrustPerRotorN / maxT.thrustN,
    checks: {
      motorWithinLimits: ev.motorLimits.current.within !== false,
      escWithinLimits: ev.escLimits.withinPublishedLimits !== false,
      packWithinLimits: discharge.within !== false,
      powerModuleWithinLimits: pm.within !== false,
    },
    discharge, powerModule: pm,
    inducedMS: inducedVelocity(ev.thrustPerRotorN, sel.propeller.diameterM / 2, rho),
  };
}

/* The sweep depends only on the sized result (a new object whenever the design changes), so it is kept per
   result: moving the slider or switching units does not run the sizer's chain again. */
const SWEEPS = new WeakMap();
function sweepOf(design) {
  const key = flightField(design, "result", "massBreakdown");
  if (key && typeof key === "object") {
    const hit = SWEEPS.get(key);
    if (hit) return hit;
    const s = flightSweep(design);
    SWEEPS.set(key, s);
    return s;
  }
  return flightSweep(design);
}

export function flightSweep(design) {
  const out = [];
  for (let i = 0; i * EXTRA_STEP_KG <= EXTRA_MAX_KG + 1e-9; i++) {
    const p = flightPoint(design, Math.round(i * EXTRA_STEP_KG * 10) / 10);
    out.push(p);
    if (!hovers(p)) break;
  }
  return out;
}

/* ── Figures in the page's units ── */
function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const kgS = (x, system, dp = 1) => shown(x, dp, "kg", system);
const min = (x) => `${fixed(x, 1)} min`;

/* ── The plan for the panel ── */
export function flightPlan(design, airframe, system = "SI", extraKg = 0) {
  const status = flightField(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The flight is estimated once the sizing converges. Review & fly says why it has not." };
  if (!airframe)
    return { ready: false, kind: "no-airframe", text: "Pick a frame whose rotor count matches the sizing, and the flight is estimated here." };

  const T = (s) => convertText(s, system);
  const mission = flightField(design, "mission", "hoverEnduranceMin");
  const sweep = sweepOf(design);
  const flyable = sweep.filter(hovers);
  if (!flyable.length) return { ready: false, kind: "no-hover", text: "The sized drone has no hover point here. Review & fly says why." };
  const lastOk = flyable[flyable.length - 1];
  const stop = sweep.find((p) => !hovers(p)) ?? null;
  const maxExtraKg = lastOk.extraKg;
  /* Where the design's own thrust-to-weight requirement is lost, if it holds with nothing added. */
  const twLost = flyable[0].thrustToWeight >= flyable[0].thrustToWeightRequired
    ? flyable.find((p) => p.thrustToWeight < p.thrustToWeightRequired) ?? null : null;
  /* The point nearest the slider's weight, never past the last one it can hover with. */
  const at = flyable.reduce((a, b) => (Math.abs(b.extraKg - extraKg) < Math.abs(a.extraKg - extraKg) ? b : a));
  const h = at.hover, N = flightField(design, "result", "rotors"), alt = flightField(design, "v", "altitudeM") ?? 0;

  /* The mission as the design states it: whole minutes as whole, else to a tenth. */
  const missionText = `${fixed(mission, Number.isInteger(mission) ? 0 : 1)} min`;
  const warnings = [];
  if (at.minutes < mission) warnings.push(["w", `The best guess, ${min(at.minutes)}, is short of the ${missionText} mission.`]);
  else if (at.minutesP10 < mission) warnings.push(["c", `The worse case, ${min(at.minutesP10)}, is short of the ${missionText} mission.`]);
  if (at.thrustToWeight < at.thrustToWeightRequired)
    warnings.push(["w", `Thrust to weight ${fixed(at.thrustToWeight, 2)}, below the ${fixed(at.thrustToWeightRequired, 2)} the design asks for: less in hand to climb and to hold against a gust.`]);
  if (!at.checks.motorWithinLimits)
    warnings.push(["w", `Each motor draws ${fixed(h.motor.currentA, 1)} A, over its maker's ${fixed(h.motorLimits.current.max, 0)} A continuous rating.`]);
  if (!at.checks.escWithinLimits) warnings.push(["w", "The speed controllers are outside their maker's published limits at this weight."]);
  if (!at.checks.packWithinLimits)
    warnings.push(["w", `The pack is asked for ${fixed(at.discharge.currentA, 1)} A, over its ${fixed(at.discharge.maxA, 1)} A continuous limit.`]);
  if (!at.checks.powerModuleWithinLimits) warnings.push(["w", "The power module is outside its maker's published limits at this weight."]);
  if (!warnings.length) warnings.push(["g", ALL_CLEAR]);
  if (twLost) warnings.push(["i", T(`From ${kgS(twLost.extraKg, system)} extra, the thrust to weight is below the ${fixed(twLost.thrustToWeightRequired, 2)} the design asks for.`)]);
  if (stop) warnings.push(["i", T(`It cannot hover with more than ${kgS(maxExtraKg, system)} extra: past that, the sizer stops with "${stop.reason}".`)]);
  else warnings.push(["i", T(`Hovers with up to ${kgS(EXTRA_MAX_KG, system)} extra, the most this view tries.`)]);
  warnings.push(["i", HEAT_NOTE]);

  /* What is left of the stored energy after the mission's hover; null when the usable energy runs out first. */
  const leftPct = at.minutes >= mission ? 100 * (1 - (h.cellPowerW * mission) / 60 / at.storedWh) : null;
  const motorMax = h.motorLimits.current.max;
  const V = (x) => shown(x, 1, "m/s", system);
  const reads = [
    { key: "drain", value: `${fixed(h.cellPowerW, 0)} W`, label: "drawn from the battery" },
    { key: "packA", value: `${fixed(h.pack.currentA, 1)} A`,
      label: h.pack.modelled ? `from the ${at.packs === 1 ? "pack" : "packs"}, which ${at.packs === 1 ? "sags" : "sag"} ${fixed(h.pack.sagV, 2)} V to ${fixed(h.pack.voltageV, 1)} V`
        : `from the ${at.packs === 1 ? "pack" : "packs"}, at the printed ${fixed(h.pack.voltageV, 1)} V (the cells publish no resistance, so no sag is modelled)` },
    { key: "motorA", value: `${fixed(h.motor.currentA, 1)} A`,
      label: motorMax != null ? `each motor, ${fixed((100 * h.motor.currentA) / motorMax, 0)} % of its ${fixed(motorMax, 0)} A rating` : "each motor (its maker states no continuous rating)" },
    { key: "motorHeat", value: `${fixed(h.motor.copperLossW + h.motor.noLoadLossW, 1)} W`, label: `heat in each motor, at ${fixed(h.rpm, 0)} rpm` },
    { key: "escHeat", value: `${fixed(h.esc.lossW, 1)} W`, label: "heat in each speed controller" },
    { key: "tw", value: `${fixed(at.thrustToWeight, 2)} ×`, label: `thrust to weight, the design asks ${fixed(at.thrustToWeightRequired, 2)}` },
    { key: "left", value: leftPct == null ? "—" : `${fixed(leftPct, 0)} %`,
      label: leftPct == null ? `the usable energy runs out before a ${missionText} hover ends` : `of the stored energy left after a ${missionText} hover` },
    { key: "air", value: V(at.inducedMS), label: `air through each disc, ${V(2 * at.inducedMS)} far below` },
  ];
  /* The three names the 3D view puts beside the parts, as the approved look has them. */
  const tags = [
    { group: "pack", title: `Battery drain ${fixed(h.cellPowerW, 0)} W`, sub: `${fixed(h.pack.currentA, 1)} A at ${fixed(h.pack.voltageV, 1)} V` },
    { group: "motors", title: `Motor heat ${fixed(h.motor.copperLossW + h.motor.noLoadLossW, 1)} W`, sub: `${fixed(h.motor.currentA, 1)} A, ${fixed(h.rpm, 0)} rpm` },
    { group: "props", title: `Downwash ${V(2 * at.inducedMS)}`, sub: `${V(at.inducedMS)} through the disc` },
  ];

  const ax = chartAxis("kg", system);
  const xt = niceTicks(0, ax.s(maxExtraKg), 1, 6);
  const yTop = Math.max(mission, ...flyable.map((p) => p.minutesP90));
  const yt = niceTicks(0, yTop, 1, 5);
  const yMax = Math.ceil(yTop / yt.step - 1e-9) * yt.step;
  if (yt.ticks[yt.ticks.length - 1] < yMax - 1e-9) yt.ticks.push(yMax);
  const chart = flyable.map((p) => ({
    x: ax.s(p.extraKg), kg: p.extraKg, best: p.minutes, band: [p.minutesP10, p.minutesP90],
    tip: T(`${kgS(p.extraKg, system)} extra: ${min(p.minutes)}, likely ${min(p.minutesP10)} to ${min(p.minutesP90)}`),
  }));

  return {
    ready: true,
    hero: `Hovers about ${fixed(at.minutes, 0)} min`,
    band: `likely ${fixed(at.minutesP10, 0)} to ${fixed(at.minutesP90, 0)} min`,
    conditions: T(`In still air, ${alt > 0 ? `at ${shown(alt, 0, "m", system)}` : "at sea level"}, standard day, with ${fixed(100 * flightField(design, "whole", "declared").usableFraction, 0)} % of the stored energy used and ${at.packs} ${at.packs === 1 ? "pack" : "packs"} as sized`),
    extraKg: at.extraKg, extraLabel: T(`${kgS(at.extraKg, system)} extra`), maxExtraKg, stepKg: EXTRA_STEP_KG,
    allUp: T(`${kgS(at.massKg, system, 2)} all up`), tags,
    chart, chartX: `extra weight (${ax.unit})`, chartY: "hover time (min)", missionMin: mission,
    xTicks: xt.ticks, xFmt: xt.fmt, yTicks: yt.ticks, yFmt: yt.fmt, yMax,
    missionLabel: `the mission asks ${missionText}`,
    /* The chart is one image to a screen reader, so its name carries what the eye reads off it. */
    ariaChart: T(`Hover time against extra weight: ${min(flyable[0].minutes)} with nothing added, ${min(lastOk.minutes)} at ${kgS(maxExtraKg, system)} extra; the mission asks ${missionText}; marked at ${kgS(at.extraKg, system)} extra, ${min(at.minutes)}`),
    chartTwLost: twLost ? ax.s(twLost.extraKg) : null,
    twLostLabel: twLost ? `T/W under ${fixed(twLost.thrustToWeightRequired, 2)}` : null,
    /* Its name on the side of the line with more room (Recharts puts insideTopLeft right of a vertical line). */
    twLostPosition: twLost && ax.s(twLost.extraKg) > ax.s(maxExtraKg) / 2 ? "insideTopRight" : "insideTopLeft",
    chartAt: ax.s(at.extraKg), chartAtMin: at.minutes,
    warnings, reads, band_note: FLIGHT_BAND, resize: FLIGHT_RESIZE_NOTE, flowNote: FLOW_NOTE, caveat: FLIGHT_CAVEAT,
    flow: { inducedMS: at.inducedMS, radiusM: flightField(design, "whole", "selection").propeller.diameterM / 2, rotors: N,
      slowLabel: `Air slowed ${FLOW_SLOWDOWN} times` },
  };
}
