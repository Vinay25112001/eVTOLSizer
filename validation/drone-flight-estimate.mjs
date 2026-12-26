/* =====================================================================
   DRONE IN DETAIL — Estimate flight (CHG-098), analysis only
   =====================================================================
   The second view of the "Drone in detail" panel (drone Build tab): the
   drone as built carrying extra weight, its hover time with the likely
   range, the battery drain, the heat in the motors and speed controllers,
   plain warnings, and the air through each rotor drawn in the 3D view.
   This gate holds it:

     1. AT NO EXTRA WEIGHT the view is the sizer: minutes, P10, P90, the
        hover point, the thrust to weight and the four limit checks are
        sizeDrone()'s own, on five designs the Build tab makes.
     2. AS BUILT, CARRYING MORE: the packs stay as sized, the mass is the
        sized mass plus the extra, the minutes are 60 x usable energy /
        cell power and fall with the extra, P10 <= minutes <= P90; the
        Battery & endurance tab's re-sizing would change the pack count
        where this view does not.
     3. WHERE IT STOPS: at the first weight the sizer finds no hover point
        for, quoting its reason, or at 10 kg; every point before has a
        thrust to weight of at least 1 (the stop needs no rule of its own).
     4. THE FLAGS say exactly what the point's own figures say: the
        mission, its worse case, the thrust to weight, the motor, the
        speed controller, the pack and the power module limits (the last
        four also on derated copies of a motor and a speed controller,
        the only way to reach them), the all-clear only when none trips.
     5. THE READOUTS and the 3D names are the point's figures, recomputed
        here; each page in its own units; the chart is one point per
        weight with its range, the mission line and the slider's point.
     6. THE WAKE (wake.js, NDARC Theory sec. 11-4.1 and 11-8): v_i =
        sqrt(T / 2 rho A); along the wake v(0) = v_i, zero far above, 2 v_i
        far below, rising all the way; the same flow at every depth, so
        the far wake's radius is R / sqrt 2; the particles start, move and
        end where the picture says.
     7. THE PANEL, THE SCENE AND THE SOURCE: the panel rendered in flight
        mode on both pages; the scene uses wake.js's particles and has no
        wake of its own, draws the drone together and solid in flight
        mode, stands still for reduced motion; the plan reads only its
        listed fields, keeps its sweep per sized result, changes nothing;
        the catalogue holds no thermal resistance (the heat note's claim).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, BLDC_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack, usableEnergyWh } from "../src/classes/drone/battery.js";
import { sizeDrone, evaluateAtMass } from "../src/classes/drone/sizing.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import * as F from "../src/classes/drone/detail/flight-plan.js";
import * as W from "../src/classes/drone/detail/wake.js";
import { fixed } from "../src/classes/drone/detail/inside-plan.js";
import { convertDisplay } from "../src/lib/units.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const near = (a, b, rel = 1e-12) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const text = (html) => html.replace(/<style>[^<]*<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const KT_PER_MS = 3600 / 1852, LB_PER_KG = 1 / 0.45359237;
/* A figure as the imperial page shows it: the SI figure as shown, converted by the app's own rule (units.js,
   NIST SP 811 B.7.2: the converted figure keeps the precision of the one it comes from). */
const imperial = (x, dp, unit) => { const c = convertDisplay(fixed(x, dp), unit, "IMP"); return `${c.value} ${c.unit}`; };

/* A design shaped as useDroneDesign() returns it (design-state.js). `derate` swaps a catalogue part for a copy with
   a lower published rating: no catalogue part reaches its motor or speed-controller limit before the hover ends. */
function makeDesign(over = {}, derate = {}) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId);
  let motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
  let esc = (v.escId ? ESCS.find((e) => e.id === v.escId) : null) ?? ESCS.find((e) => e.continuous_current_a >= 40) ?? ESCS[0];
  if (derate.motorA != null) motor = { ...motor, max_continuous_current_a: derate.motorA };
  if (derate.escA != null) esc = { ...esc, continuous_current_a: derate.escA };
  const cell = BATTERIES.find((b) => b.id === v.cellId) ?? BATTERIES[0];
  const pack = assemblePack(cell, { series: Math.round(v.series), parallel: Math.round(v.parallel), overheadFraction: v.packOverhead });
  const powerModule = POWER_DISTRIBUTION.find((m) => m.id === v.powerModuleId);
  const selection = { rotors: Math.round(v.rotors), propeller, propellerMassG: v.propellerMassG, motor, esc, powerModule, battery: pack,
    packVoltageV: pack.voltagePrintedV, packCells: pack.cellsSeries };
  const declared = { structureMassKg: v.structureMassKg, usableFraction: v.usableFraction, avionicsMassKg: v.avionicsMassKg,
    avionicsPowerW: v.avionicsPowerW, thrustToWeightRequired: v.thrustToWeightRequired };
  const mission = { payloadKg: v.payloadKg, hoverEnduranceMin: v.hoverEnduranceMin };
  let result;
  try { result = sizeDrone({ mission, selection, declared, options: { altitudeM: v.altitudeM } }); }
  catch (e) { result = { status: "infeasible", reason: e.message }; }
  return { v, mission, built: { propeller, motor, esc, powerModule, cell, pack }, selection, declared, result, ok: !!result.status?.startsWith("converged") };
}
const frameOf = (c, t) => FRAMES.find((f) => f.frameClass === c && f.frameType === t);
const airframeOf = (d, frame) => buildAirframe({ frame, propellerDiameterM: d.built.propeller.diameterM, tipGapFraction: 0.10 });
const QUAD = frameOf("QUAD", "X"), HEXA = frameOf("HEXA", "X"), OCTO = frameOf("OCTAQUAD", "X");

const D = makeDesign(), AF = airframeOf(D, QUAD), before = JSON.stringify(D.result);
const D4 = makeDesign({ escId: "HW-XROTOR-MICRO-40A-4IN1" });
const D6 = makeDesign({ rotors: 6 });
/* Two packs at another overhead fraction: 35 minutes is more than one 6S3P pack holds. */
const D2 = makeDesign({ hoverEnduranceMin: 35, packOverhead: 0.22 });
const DO = makeDesign({ rotors: 8 });
const DESIGNS = [["default quad", D, QUAD], ["4-in-1 board", D4, QUAD], ["hexa", D6, HEXA], ["two packs", D2, QUAD], ["coaxial octo", DO, OCTO]];
check("the five designs size (converged), the two-pack one with two packs", DESIGNS.every(([, d]) => d.ok) && D2.result.massBreakdown.packs === 2,
  DESIGNS.map(([n, d]) => `${n} ${d.ok ? `${d.result.massBreakdown.packs} pack(s)` : d.result.reason}`).join(", "));

/* ── 1. At no extra weight ── */
console.log("\n1. At no extra weight the view is the sizer's own answer, on five designs");
const SW = new Map(DESIGNS.map(([n, d]) => [n, F.flightSweep(d)]));
const zero = DESIGNS.map(([n, d]) => {
  const z = SW.get(n)[0], r = d.result, h = r.hover;
  const same = z.extraKg === 0 && z.massKg === r.massKg && z.packs === r.massBreakdown.packs
    && z.minutes === r.endurance.minutes && z.minutesP10 === r.endurance.minutesP10 && z.minutesP90 === r.endurance.minutesP90
    && ["cellPowerW", "busPowerW", "rpm", "thrustPerRotorN"].every((k) => z.hover[k] === h[k]) && z.hover.pack.voltageV === h.pack.voltageV
    && z.thrustToWeight === r.thrustToWeight.available && z.thrustToWeightRequired === r.thrustToWeight.required;
  const checks = ["motorWithinLimits", "escWithinLimits", "packWithinLimits", "powerModuleWithinLimits"].every((k) => z.checks[k] === r.checks[k]);
  return [n, same, checks];
});
check("minutes, P10, P90, the hover point and the thrust to weight are sizeDrone()'s own", zero.every(([, s]) => s), zero.map(([n, s]) => `${n} ${s ? "same" : "DIFFERS"}`).join(", "));
check("the motor, speed-controller, pack and power-module checks are the sizer's own", zero.every(([, , c]) => c), zero.map(([n, , c]) => `${n} ${c ? "same" : "DIFFERS"}`).join(", "));

/* ── 2. As built, carrying more ── */
console.log("\n2. As built, carrying more: the same parts and packs");
const swOk = (n) => SW.get(n).filter((p) => p.feasible);
const stepRows = DESIGNS.map(([n, d]) => {
  const pts = swOk(n), m0 = d.result.massKg, packs = d.result.massBreakdown.packs;
  const steps = pts.every((p, i) => near(p.extraKg, i / 10, 1e-12) && near(p.massKg, m0 + p.extraKg, 1e-12) && p.packs === packs);
  const falls = pts.every((p, i) => i === 0 || p.minutes < pts[i - 1].minutes);
  const band = pts.every((p) => p.minutesP10 <= p.minutes && p.minutes <= p.minutesP90 && p.minutesP10 < p.minutesP90);
  const e1 = usableEnergyWh(d.selection.battery, { usableFraction: 1, packs: 1 }).usableWh;
  const energy = pts.every((p) => near(p.minutes, (60 * e1 * packs * d.declared.usableFraction) / p.hover.cellPowerW, 1e-9));
  return { n, steps, falls, band, energy, count: pts.length };
});
check("every point keeps the sized pack count, at the sized mass plus the extra, in 0.1 kg steps", stepRows.every((r) => r.steps), stepRows.map((r) => `${r.n} ${r.count} points`).join(", "));
check("the minutes are 60 x the usable energy of the sized packs / the cell power, recomputed here", stepRows.every((r) => r.energy));
check("the minutes fall with every 0.1 kg added", stepRows.every((r) => r.falls));
check("the likely range holds the best guess at every point: P10 <= minutes <= P90", stepRows.every((r) => r.band));
{
  const p = swOk("two packs").find((x) => x.extraKg === 1), d = D2;
  const ev = evaluateAtMass(d.result.massKg + 1, d.selection, d.declared, { rho: d.result.rho, packs: 2 });
  const resized = sizeDrone({ mission: { ...d.mission, payloadKg: d.mission.payloadKg + 1 }, selection: d.selection, declared: d.declared, options: { altitudeM: d.v.altitudeM } });
  check("at 1 kg extra on two packs the hover point is evaluateAtMass() at that mass with two packs; re-sizing (the Battery & endurance tab's question) books another pack",
    p && p.hover.cellPowerW === ev.cellPowerW && p.packs === 2 && resized.massBreakdown.packs !== 2,
    `this view 2 packs, ${p ? fixed(p.minutes, 1) : "?"} min; re-sized ${resized.massBreakdown.packs} packs, ${fixed(resized.endurance.minutes, 1)} min`);
}

/* ── 3. Where it stops ── */
console.log("\n3. Where it stops");
const stopRows = DESIGNS.map(([n, d, frame]) => {
  const sw = SW.get(n), last = sw[sw.length - 1], ok = swOk(n), plan = F.flightPlan(d, airframeOf(d, frame), "SI", 99);
  const capped = last.feasible && near(last.extraKg, F.EXTRA_MAX_KG, 1e-12);
  let sizerSays = true, sentence;
  if (!capped) {
    const ev = evaluateAtMass(d.result.massKg + last.extraKg, d.selection, d.declared, { rho: d.result.rho, packs: d.result.massBreakdown.packs });
    sizerSays = !last.feasible && ev.feasible === false && ev.reason === last.reason && sw.slice(0, -1).every((p) => p.feasible);
    sentence = `It cannot hover with more than ${fixed(ok[ok.length - 1].extraKg, 1)} kg extra: past that, the sizer stops with "${last.reason}".`;
  } else sentence = `Hovers with up to ${fixed(F.EXTRA_MAX_KG, 1)} kg extra, the most this view tries.`;
  const said = plan.warnings.some(([k, t]) => k === "i" && t === sentence);
  return { n, capped, sizerSays, said, tw: Math.min(...ok.map((p) => p.thrustToWeight)), max: plan.maxExtraKg, lastOk: ok[ok.length - 1].extraKg, at: plan.extraKg,
    reason: capped ? "10 kg" : last.reason };
});
check("the sweep ends at the first weight the sizer finds no hover point for, with the sizer's own reason, or at 10 kg",
  stopRows.every((r) => r.sizerSays), stopRows.map((r) => `${r.n}: ${r.reason}${r.capped ? "" : ` past ${fixed(r.lastOk, 1)} kg`}`).join("; "));
check("the page says where it stops, in those words", stopRows.every((r) => r.said));
check("every point it can hover at has a thrust to weight of at least 1: the stop needs no rule of its own", stopRows.every((r) => r.tw >= 1),
  stopRows.map((r) => `${r.n} ${fixed(r.tw, 3)}`).join(", "));
check("the slider runs to the last weight it hovers with, and a weight past it shows that last point", stopRows.every((r) => r.max === r.lastOk && r.at === r.lastOk));
{
  const p = F.flightPlan(D, AF, "SI", 1.04), q = F.flightPlan(D, AF, "SI", 1.06);
  check("a weight between two steps shows the nearer one", p.extraKg === 1 && q.extraKg === 1.1, `${p.extraKg}, ${q.extraKg}`);
}

/* ── 4. The flags ── */
console.log("\n4. The flags say what the point's own figures say");
const MOTOR_A = 5, ESC_A = 5;
const DM = makeDesign({}, { motorA: MOTOR_A }), DE = makeDesign({}, { escA: ESC_A });
const D50E = makeDesign({ cellId: "samsung-sdi-inr21700-50e" });
const FLAG_CASES = [...DESIGNS, ["motor derated to 5 A", DM, QUAD], ["speed controller derated to 5 A", DE, QUAD], ["Samsung 50E cells", D50E, QUAD]];
function expected(design, pts, at) {
  const mission = design.mission.hoverEnduranceMin, out = [];
  if (at.minutes < mission) out.push("w:mission"); else if (at.minutesP10 < mission) out.push("c:mission");
  if (at.thrustToWeight < at.thrustToWeightRequired) out.push("w:tw");
  if (!at.checks.motorWithinLimits) out.push("w:motor");
  if (!at.checks.escWithinLimits) out.push("w:esc");
  if (!at.checks.packWithinLimits) out.push("w:pack");
  if (!at.checks.powerModuleWithinLimits) out.push("w:pm");
  if (!out.length) out.push("g");
  if (pts[0].thrustToWeight >= pts[0].thrustToWeightRequired && pts.some((p) => p.thrustToWeight < p.thrustToWeightRequired)) out.push("i:twLost");
  out.push("i:stop", "i:heat");
  return out;
}
const tag = ([k, t]) => {
  if (k === "g") return t === F.ALL_CLEAR ? "g" : "g?";
  if (/short of the/.test(t)) return `${k}:mission`;
  if (/^Thrust to weight/.test(t)) return `${k}:tw`;
  if (/^Each motor draws/.test(t)) return `${k}:motor`;
  if (/^The speed controllers/.test(t)) return `${k}:esc`;
  if (/^The pack is asked/.test(t)) return `${k}:pack`;
  if (/^The power module/.test(t)) return `${k}:pm`;
  if (/^From .* extra, the thrust to weight/.test(t)) return `${k}:twLost`;
  if (/^It cannot hover|^Hovers with up to/.test(t)) return `${k}:stop`;
  if (t === F.HEAT_NOTE) return `${k}:heat`;
  return `${k}:?`;
};
const seenKinds = new Set();
const flagRows = FLAG_CASES.map(([n, d, frame]) => {
  if (!d.ok) return { n, ok: false, why: d.result.reason };
  const pts = F.flightSweep(d).filter((p) => p.feasible), af = airframeOf(d, frame);
  const bad = [];
  for (const p of pts) {
    const plan = F.flightPlan(d, af, "SI", p.extraKg), got = plan.warnings.map(tag), want = expected(d, pts, p);
    got.forEach((g) => seenKinds.add(g.replace(/^[a-z]:/, "")));
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${fixed(p.extraKg, 1)} kg: ${got.join(" ")} vs ${want.join(" ")}`);
  }
  return { n, ok: bad.length === 0, why: bad.slice(0, 2).join("; ") || `${pts.length} weights` };
});
check("at every weight of eight designs the flags are exactly those the point's figures call for, in order", flagRows.every((r) => r.ok),
  flagRows.map((r) => `${r.n}: ${r.why}`).join(" · "));
const KINDS = ["mission", "tw", "motor", "esc", "pack", "pm", "g", "twLost", "stop", "heat"];
check("every kind of flag is reached somewhere in those sweeps", KINDS.every((k) => seenKinds.has(k)), KINDS.filter((k) => !seenKinds.has(k)).join(", ") || KINDS.join(", "));
{
  const pm = F.flightPlan(DM, AF, "SI", 0), w = pm.warnings.find(([, t]) => /^Each motor draws/.test(t))?.[1] ?? "";
  check("the motor flag names the current and the published rating", w === `Each motor draws ${fixed(DM.result.hover.motor.currentA, 1)} A, over its maker's ${MOTOR_A} A continuous rating.`, w);
}

/* ── 5. The readouts ── */
console.log("\n5. The readouts, the 3D names and the chart, on both pages");
const AT = 1.5, PS = F.flightPlan(D, AF, "SI", AT), PI = F.flightPlan(D, AF, "IMP", AT), pt = swOk("default quad").find((p) => p.extraKg === AT), h = pt.hover;
const R = D.selection.propeller.diameterM / 2, vi = Math.sqrt(h.thrustPerRotorN / (2 * D.result.rho * Math.PI * R * R));
const mission = D.mission.hoverEnduranceMin, stored = usableEnergyWh(D.selection.battery, { usableFraction: 1, packs: 1 }).usableWh;
const left = 100 * (1 - (h.cellPowerW * mission) / 60 / stored);
const rd = (p, k) => p.reads.find((r) => r.key === k);
const RATED_A = D.selection.motor.max_continuous_current_a;   // the catalogue's published rating
const wantSI = {
  drain: `${fixed(h.cellPowerW, 0)} W`, packA: `${fixed(h.busPowerW / h.pack.voltageV, 1)} A`,
  motorA: `${fixed(h.motor.currentA, 1)} A`, motorHeat: `${fixed(h.motor.copperLossW + h.motor.noLoadLossW, 1)} W`, escHeat: `${fixed(h.esc.lossW, 1)} W`,
  tw: `${fixed(pt.thrustToWeight, 2)} ×`, left: `${fixed(left, 0)} %`, air: `${fixed(vi, 1)} m/s`,
};
const readOk = Object.entries(wantSI).filter(([k, v]) => rd(PS, k)?.value !== v);
check("each readout is the point's own figure, recomputed here (the drain, the pack current, the motor current, the heat, the thrust to weight, the energy left, the air)",
  readOk.length === 0 && PS.reads.length === 8, readOk.map(([k, v]) => `${k}: ${rd(PS, k)?.value} vs ${v}`).join("; ") || PS.reads.map((r) => `${r.value}`).join(", "));
check("the labels carry the rest: the pack's sag, the motor's share of its rating, the rpm, the far-wake speed (twice the disc's)",
  rd(PS, "packA").label === `from the pack, which sags ${fixed(h.pack.sagV, 2)} V to ${fixed(h.pack.voltageV, 1)} V`
  && rd(PS, "motorA").label === `each motor, ${fixed((100 * h.motor.currentA) / RATED_A, 0)} % of its ${fixed(RATED_A, 0)} A rating`
  && rd(PS, "motorHeat").label.endsWith(`${fixed(h.rpm, 0)} rpm`) && rd(PS, "air").label === `air through each disc, ${fixed(2 * vi, 1)} m/s far below`,
  `${rd(PS, "packA").label} · ${rd(PS, "motorA").label}`);
check("the 3D names (battery drain, motor heat, downwash) carry the same figures", JSON.stringify(PS.tags.map((t) => t.group)) === '["pack","motors","props"]'
  && PS.tags[0].title === `Battery drain ${wantSI.drain}` && PS.tags[1].title === `Motor heat ${wantSI.motorHeat}` && PS.tags[2].title === `Downwash ${fixed(2 * vi, 1)} m/s`
  && PS.tags[2].sub === `${wantSI.air} through the disc`, PS.tags.map((t) => t.title).join(" · "));
check("the imperial page: the air in knots, the weights in pounds, the rest as on the SI page",
  rd(PI, "air").value === imperial(vi, 1, "m/s") && / kt$/.test(rd(PI, "air").value)
  && Math.abs(parseFloat(rd(PI, "air").value) - vi * KT_PER_MS) <= 0.05 * KT_PER_MS + 0.05   // the shown 0.1 m/s, converted, then rounded to 0.1 kt
  && PI.extraLabel === `${imperial(AT, 1, "kg")} extra` && PI.allUp === `${imperial(pt.massKg, 2, "kg")} all up` && PI.allUp.endsWith(" lb all up")
  && rd(PI, "drain").value === wantSI.drain && rd(PI, "tw").value === wantSI.tw && !/\bkg\b|m\/s/.test(JSON.stringify([PI.reads, PI.tags, PI.extraLabel, PI.allUp, PI.warnings]))
  && !/\blb\b|\bkt\b/.test(JSON.stringify([PS.reads, PS.tags, PS.extraLabel, PS.allUp, PS.warnings])),
  `${rd(PI, "air").value}, ${PI.extraLabel}, ${PI.allUp}`);
check("the headline rounds the best guess, and the range runs P10 to P90", PS.hero === `Hovers about ${fixed(pt.minutes, 0)} min` && PS.band === `likely ${fixed(pt.minutesP10, 0)} to ${fixed(pt.minutesP90, 0)} min`,
  `${PS.hero}, ${PS.band}`);
{
  const hi = makeDesign({ altitudeM: 1500 }), c0 = F.flightPlan(D, AF, "SI").conditions, c1 = F.flightPlan(hi, airframeOf(hi, QUAD), "SI").conditions, c2 = F.flightPlan(hi, airframeOf(hi, QUAD), "IMP").conditions;
  check("the conditions name the altitude (sea level, or the design's own, in the page's units), the energy used and the packs",
    c0 === "In still air, at sea level, standard day, with 85 % of the stored energy used and 1 pack as sized"
    && c1.includes("at 1,500 m,") && c2.includes(`at ${imperial(1500, 0, "m")},`) && / ft,/.test(c2) && hi.ok, `${c1} | ${c2}`);
}
{
  const pts = swOk("default quad"), P0 = F.flightPlan(D, AF, "SI", AT);
  const chartOk = P0.chart.length === pts.length && P0.chart.every((c, i) => c.kg === pts[i].extraKg && near(c.x, pts[i].extraKg, 1e-12) && c.best === pts[i].minutes
    && c.band[0] === pts[i].minutesP10 && c.band[1] === pts[i].minutesP90 && c.tip === `${fixed(pts[i].extraKg, 1)} kg extra: ${fixed(pts[i].minutes, 1)} min, likely ${fixed(pts[i].minutesP10, 1)} min to ${fixed(pts[i].minutesP90, 1)} min`);
  const imp = PI.chart.every((c, i) => near(c.x, pts[i].extraKg * LB_PER_KG, 1e-9)) && PI.chartX === "extra weight (lb)" && near(PI.chartAt, AT * LB_PER_KG, 1e-9);
  /* Its name for a screen reader: the figures at no extra weight, at the most it can carry and at the marker. */
  const last = pts[pts.length - 1], said = (kgText) => (k) => `${fixed(pts[0].minutes, 1)} min with nothing added, ${fixed(last.minutes, 1)} min at ${kgText(last.extraKg)} extra; `
    + `the mission asks ${fixed(mission, Number.isInteger(mission) ? 0 : 1)} min; marked at ${kgText(k)} extra, ${fixed(pts.find((p) => p.extraKg === k).minutes, 1)} min`;
  const named = P0.ariaChart === `Hover time against extra weight: ${said((x) => `${fixed(x, 1)} kg`)(AT)}`
    && PI.ariaChart === `Hover time against extra weight: ${said((x) => imperial(x, 1, "kg"))(AT)}` && / lb extra/.test(PI.ariaChart) && !/ kg\b/.test(PI.ariaChart);
  check("the chart: one point per weight with its range and its words, the axis in the page's units, its name the figures it shows", chartOk && imp && named && P0.chartX === "extra weight (kg)",
    `${P0.chart.length} points; "${PI.ariaChart}"`);
  const top = Math.max(mission, ...pts.map((p) => p.minutesP90)), xt = P0.xTicks, yt = P0.yTicks;
  check("the mission line, the slider's point and where the thrust to weight drops under the design's, on axes that hold them all",
    P0.missionMin === mission && P0.chartAt === AT && P0.chartAtMin === pt.minutes && P0.yMax >= top && yt[yt.length - 1] === P0.yMax && yt[0] === 0 && xt[0] === 0
    && xt[xt.length - 1] <= pts[pts.length - 1].extraKg && P0.chartTwLost != null && P0.chartTwLost === (pts.find((p) => p.thrustToWeight < p.thrustToWeightRequired)?.extraKg ?? null)
    && P0.twLostLabel === `T/W under ${fixed(pt.thrustToWeightRequired, 2)}`
    && P0.twLostPosition === (P0.chartTwLost > pts[pts.length - 1].extraKg / 2 ? "insideTopRight" : "insideTopLeft"),
    `y to ${P0.yMax}, x ticks ${xt.map(P0.xFmt).join(" ")}, "${P0.twLostLabel}" from ${P0.chartTwLost} kg, named on the line's ${P0.twLostPosition === "insideTopLeft" ? "right" : "left"}, the side with more room`);
}

/* ── 6. The wake ── */
console.log("\n6. The wake (wake.js; NDARC Theory, NASA TP-2015-218751, sec. 11-4.1 and 11-8)");
{
  const T = 9.8, r = 0.1778, rho = 1.225, v = W.inducedVelocity(T, r, rho);
  check("v_i = sqrt(T / (2 rho A)) with A the disc's area", near(v, Math.sqrt(T / (2 * rho * Math.PI * r * r)), 1e-14) && near(F.flightPlan(D, AF, "SI", AT).flow.inducedMS, vi, 1e-14),
    `${fixed(v, 3)} m/s for 9.8 N on a 14 in disc`);
  const zs = Array.from({ length: 601 }, (_, i) => (-3 + i / 100) * r), vs = zs.map((z) => W.wakeSpeed(v, r, z));
  check("along the wake: v(0) = v_i, v(R) = v_i (1 + 1/sqrt 2), zero far above, 2 v_i far below, rising all the way",
    W.wakeSpeed(v, r, 0) === v && near(W.wakeSpeed(v, r, r), v * (1 + Math.SQRT1_2), 1e-14) && W.wakeSpeed(v, r, -1e3 * r) < 1e-6 * v
    && W.wakeSpeed(v, r, 1e3 * r) > 2 * v * (1 - 1e-6) && vs.every((x, i) => i === 0 || x > vs[i - 1]),
    `v(-1000 R) = ${W.wakeSpeed(v, r, -1e3 * r).toExponential(2)} m/s, v(1000 R) / v_i = ${fixed(W.wakeSpeed(v, r, 1e3 * r) / v, 6)}`);
  const cont = zs.every((z) => near(W.wakeRadius(v, r, 0.7 * r, z) ** 2 * W.wakeSpeed(v, r, z), (0.7 * r) ** 2 * v, 1e-12));
  check("the same flow at every depth (pi r^2 v constant along a line), so the far wake's radius is R / sqrt 2 (NDARC: Rc = R / sqrt fA)",
    cont && near(W.wakeRadius(v, r, r, 1e4 * r) / r, Math.SQRT1_2, 1e-8) && W.wakeRadius(v, r, r, 0) === r, `r(10000 R) / R = ${fixed(W.wakeRadius(v, r, r, 1e4 * r) / r, 6)}`);
  let seed = 12345;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const flow = { inducedMS: v, radiusM: r };
  const fresh = Array.from({ length: 20000 }, () => W.spawnParticle(flow, rand, true));
  const meanR2 = fresh.reduce((s, p) => s + p.r0 * p.r0, 0) / fresh.length / (W.FLOW_DISC_FRACTION * r) ** 2;
  check("a line starts inside 0.96 R of the disc, evenly over its area, anywhere from R above to 3 R below when the picture opens",
    fresh.every((p) => p.r0 >= 0 && p.r0 <= W.FLOW_DISC_FRACTION * r && p.z >= W.FLOW_START_R * r && p.z <= W.FLOW_DEPTH_R * r && p.th >= 0 && p.th < 2 * Math.PI)
    && Math.abs(meanR2 - 0.5) < 0.01 && W.spawnParticle(flow, rand, false).z === W.FLOW_START_R * r, `mean (r0 / 0.96 R)^2 = ${fixed(meanR2, 3)} (even: 0.5)`);
  const p = { r0: 0.5 * r, th: 1, z: 0 }, dt = 0.016, z1 = W.stepParticle({ ...p }, dt, flow, rand).z, z2 = W.stepParticle({ ...p, z: 2 * r }, dt, flow, rand).z;
  const end = W.stepParticle({ ...p, z: W.FLOW_DEPTH_R * r - 1e-9 }, 1, flow, rand);
  check("a line moves down the wake at the wake's speed, slowed 40 times, and starts again at the top once past 3 R",
    near(z1, (v * dt) / W.FLOW_SLOWDOWN, 1e-12) && near(z2 - 2 * r, (W.wakeSpeed(v, r, 2 * r) * dt) / W.FLOW_SLOWDOWN, 1e-9) && z2 - 2 * r > z1 && W.FLOW_SLOWDOWN === 40 && end.z === W.FLOW_START_R * r, `${fixed((z1 / dt) * 1000, 1)} mm/s on screen at the disc`);
  const t = W.particleTrail({ r0: 0.5 * r, th: 0, z: r }, flow);
  check("a line's head is at its depth below the disc (y = -z) on the narrowing wake, its tail upstream, coloured by its share of 2 v_i",
    near(t.head.y, -r, 1e-15) && near(t.head.x, W.wakeRadius(v, r, 0.5 * r, r), 1e-15) && t.tail.y > t.head.y && t.tail.x > t.head.x
    && near(t.speed, (1 + Math.SQRT1_2) / 2, 1e-12) && t.fade > 0 && W.particleTrail({ r0: 0, th: 0, z: W.FLOW_DEPTH_R * r }, flow).fade === 0,
    `speed share ${fixed(t.speed, 3)} at z = R`);
}

/* ── 7. The panel, the scene and the source ── */
console.log("\n7. The panel rendered in flight mode, the scene and the source");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-flight-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { DroneDetailPanel } from ${abs("src/classes/drone/detail/DroneDetailPanel.jsx")};\n`
  + `export { UnitSystemProvider } from ${abs("src/lib/unit-system.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (design, airframe, sys, initialMode = "flight") => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.DroneDetailPanel, { design, airframe, kit: {}, dark: false, initialMode }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
const si = render(D, AF, "SI"), imp = render(D, AF, "IMP"), P0 = F.flightPlan(D, AF, "SI"), I0 = F.flightPlan(D, AF, "IMP");
const shows = (r, p) => [p.hero, p.band, p.allUp, p.conditions, p.extraLabel, p.band_note, p.flowNote, p.resize, p.caveat,
  ...p.reads.flatMap((x) => [x.value, x.label]), ...p.warnings.map(([, t]) => t)].filter((s) => !r.txt.includes(s));
check("the panel renders in flight mode on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 3000
  && ![si.txt, imp.txt].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
check("the headline, the range, the slider's weight, every readout, every flag, the notes and the caveat, as planned, on both pages",
  shows(si, P0).length === 0 && shows(imp, I0).length === 0 && si.html.includes(`aria-label="${P0.ariaChart}"`) && imp.html.includes(`aria-label="${I0.ariaChart}"`),
  [...shows(si, P0), ...shows(imp, I0)].slice(0, 3).join(" | ") || `${P0.reads.length} readouts, ${P0.warnings.length} flags, the chart named`);
const KIND_WORD = { w: "Warning.", c: "Caution.", i: "Note.", g: "Meets it." };
const flagHtml = [...si.html.matchAll(/data-dd-flag="([a-z])"[^>]*><b>([^<]*)<\/b>/g)].map((m) => [m[1], m[2]]);
check("each flag says its kind in a word, not by colour alone", flagHtml.length === P0.warnings.length && flagHtml.every(([k, w], i) => k === P0.warnings[i][0] && w === KIND_WORD[k]),
  flagHtml.map(([k, w]) => `${k} ${w}`).join(", "));
check("See inside and Estimate flight in the switch, Estimate flight selected; the slider runs 0 to the last hover weight in 0.1 kg steps",
  /data-dd-mode="inside" aria-selected="false"/.test(si.html) && /data-dd-mode="flight" aria-selected="true"/.test(si.html)
  && ((s) => s.includes('type="range"') && s.includes('min="0"') && s.includes(`max="${P0.maxExtraKg}"`) && s.includes('step="0.1"') && s.includes('value="0"'))
    ((si.html.match(/<input[^>]*data-dd-extra=""[^>]*>/) ?? [""])[0]), `0 to ${P0.maxExtraKg} kg`);
{
  const ins = render(D, AF, "SI", "inside"), nb = render(makeDesign({ payloadKg: 50 }), AF, "SI");
  check("See inside is as it was (no flight figure in it); an unsized design gets the notice in both views",
    !ins.err && ins.html.includes("data-dd-row") && !ins.html.includes("data-dd-flight") && !nb.err && nb.html.includes('data-dd-notice="unsized"'), ins.err ?? nb.err ?? "");
}
const plan = read("src/classes/drone/detail/flight-plan.js"), wake = read("src/classes/drone/detail/wake.js"), scene = read("src/classes/drone/detail/inside-scene.js");
const panel = read("src/classes/drone/detail/DroneDetailPanel.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
const ALLOW = { plan: ["../sizing.js", "../battery.js", "../power-module.js", "../../../lib/units.js", "../../../ui/axis-ticks.js", "./inside-plan.js", "./wake.js"], wake: [] };
const off = [["plan", plan], ["wake", wake]].flatMap(([k, s]) => imports(s).filter((x) => !ALLOW[k].includes(x)));
check("the plan imports only the sizer's own functions, the unit and axis helpers and the wake; the wake imports nothing", off.length === 0 && imports(wake).length === 0, off.join(", ") || "all allowed");
check("the wake cites its source: NDARC Theory, NASA TP-2015-218751, sections 11-4.1 and 11-8", /NASA TP-2015-218751/.test(wake) && /Sec\. 11-4\.1/.test(wake) && /Sec\. 11-8/.test(wake));
check("the scene draws the plan's air: wake.js's particles, no wake formula of its own",
  /import \{ spawnParticle, stepParticle, particleTrail, FLOW_PARTICLES \} from "\.\/wake\.js";/.test(scene)
  && /spawnParticle\(/.test(scene) && /stepParticle\(/.test(scene) && /particleTrail\(/.test(scene) && !/Math\.sqrt|wakeSpeed|wakeRadius|inducedVelocity/.test(scene));
check("in Estimate flight the drone is together and solid, a tap picks nothing, and reduced motion stands the air still",
  /const apart = \(\) => \(flow \|\| build \|\| load \? 0 : pullApart\), through = \(\) => \(flow \|\| build \|\| load \? 0 : seeThrough\);/.test(scene) && /seeThroughOpacity\(through\(\)\)/.test(scene)
  && /const f = apart\(\);\n\s+for \(const p of parts\) \{ p\.it\.position\.copy\(p\.home\)\.addScaledVector\(p\.off, f\)/.test(scene)
  && /if \(flow \|\| build \|\| load \|\| !down/.test(scene) && /prefers-reduced-motion: reduce/.test(scene) && /if \(flow && !still && dt > 0\)/.test(scene));
check("the panel hands the scene the plan's flow and names, and shows the plan's slowdown", /setFlight\(flight\?\.flow \?\? null, flight\?\.tags \?\? \[\]\)/.test(panel)
  && /flight\.flow\.slowLabel/.test(panel) && /flightPlan\(design, airframe, system, extra\)/.test(panel));
{
  const seen = new Set();
  const watch = (obj, path) => new Proxy(obj, { get(t, k) {
    if (typeof k === "string") seen.add(path ? `${path}.${k}` : k);
    const x = t[k];
    return !path && x && typeof x === "object" ? watch(x, k) : x;
  } });
  const fresh = makeDesign();
  F.flightPlan(watch(fresh, ""), AF, "SI", 1);
  const outside = [...seen].filter((k) => { const [part, key] = k.split("."); return !(F.FLIGHT_FIELDS.whole.includes(part) || (key ? F.FLIGHT_FIELDS[part]?.includes(key) : F.FLIGHT_FIELDS[part])); });
  check("the plan reads only its listed fields of the design", seen.size > 5 && outside.length === 0, outside.join(", ") || `${seen.size} reads`);
}
{
  const a = makeDesign(), s1 = F.flightPlan(a, AF, "SI", 0.5), s2 = F.flightPlan(a, AF, "IMP", 2), b = makeDesign({ payloadKg: 1 }), s3 = F.flightPlan(b, AF, "SI", 0.5);
  const fresh = F.flightSweep(a).filter((p) => p.feasible);
  check("the sweep is kept per sized result: the slider and the units reuse it, a new result gets its own",
    s1.chart.length === fresh.length && s1.chart.every((c, i) => c.best === fresh[i].minutes) && s2.chart.length === s1.chart.length
    && s3.chart[0].best === b.result.endurance.minutes && s3.chart[0].best !== s1.chart[0].best, `${s1.chart.length} and ${s3.chart.length} points`);
}
check("analysis only: planning on both pages leaves the sizing result as it was", JSON.stringify(D.result) === before);
{
  const keys = (L) => { const ks = new Set(); const walk = (o, p) => { for (const [k, v] of Object.entries(o)) { ks.add(p + k); if (v && typeof v === "object" && !Array.isArray(v)) walk(v, `${p}${k}.`); } }; L.forEach((e) => walk(e, "")); return [...ks]; };
  const all = [...keys(BLDC_MOTORS), ...keys(ESCS)], thermal = all.filter((k) => /thermal|_c_per_w|_k_per_w|(^|\.|_)rth(_|$)/i.test(k));
  const nearMiss = all.filter((k) => /temp|cool/i.test(k));
  check("the heat note's claim: no motor or speed controller in the catalogue records a thermal resistance", thermal.length === 0 && BLDC_MOTORS.length > 0 && ESCS.length > 0,
    thermal.join(", ") || `${BLDC_MOTORS.length} motors, ${ESCS.length} speed controllers; the nearest fields, ${[...new Set(nearMiss)].join(" and ")}, give no °C per W`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE FLIGHT ESTIMATE GATE FAILED"); process.exit(1); }
console.log("DRONE FLIGHT ESTIMATE GATE PASSED");
