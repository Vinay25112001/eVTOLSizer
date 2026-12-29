/* =====================================================================
   DRONE COAXIAL PAIR GATE (CHG-116, coaxial pair aero)
   =====================================================================
   The drone Build tab's coaxial pair panel estimates, by momentum theory,
   the hover power a coaxial frame needs over the sizer's two isolated
   rotors, and sets it beside one measured pair. coaxial-pair.js makes
   every figure; this gate holds it to what was read:

     1. The momentum model solved apart from the module: momentum and
        energy across the pair (Yang et al. 2024, Eqs. 29-31) solved by
        bisection, no closed form shared, against the module's Eq. 37,
        corrected Eq. 39 and pair ratio over the whole split range.
     2. The paper's own figures: Figure 5 (1 at no lower thrust, a peak
        near 1.28 just past equal thrust, about 1.22 at 2.5), its 27 % at
        a split of 0.8 and 28 % at equal thrust; the printed Eq. 39, coded
        here, misses the first two and the module does not use it.
     3. The measured pair (Brazinskas et al. 2016): the torque-balanced
        split, their 1.26, the loss as a power ratio.
     4. The flow of one pair: momentum, energy and mass flow close; the
        far wake; the power against the sizer's reference.
     5. The pair against the sizer's reference: its least, its ends.
     6. The plan for the sized drone on every coaxial frame: notices,
        pairs, facts and their bases, the estimate, the units.
     7. The panel rendered: the pair drawn to scale (half the disc in the
        upper wake, the spacing, the far wake, arrows to the velocities),
        the curves and their markers, the measured lines, labels apart,
        text in text colours, both themes.
     8. Source: imports, the engine's coaxial factor not used, the mount,
        analysis only.
   Each check was planted to fail (see the CHG-116 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { coaxialInterference } from "../src/engine/coaxial.js";
import * as C from "../src/classes/drone/internals/coaxial-pair.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const f4 = (x) => x.toFixed(4);

function makeDesign(over = {}) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId);
  const motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
  const esc = ESCS.find((e) => e.continuous_current_a >= 40) ?? ESCS[0];
  const cell = BATTERIES.find((b) => b.id === v.cellId) ?? BATTERIES[0];
  const pack = assemblePack(cell, { series: Math.round(v.series), parallel: Math.round(v.parallel), overheadFraction: v.packOverhead });
  const powerModule = POWER_DISTRIBUTION.find((m) => m.id === v.powerModuleId);
  const selection = { rotors: Math.round(v.rotors), propeller, propellerMassG: v.propellerMassG, motor, esc, powerModule, battery: pack,
    packVoltageV: pack.voltagePrintedV, packCells: pack.cellsSeries };
  const declared = { structureMassKg: v.structureMassKg, usableFraction: v.usableFraction, avionicsMassKg: v.avionicsMassKg,
    avionicsPowerW: v.avionicsPowerW, thrustToWeightRequired: v.thrustToWeightRequired };
  let result;
  try { result = sizeDrone({ mission: { payloadKg: v.payloadKg, hoverEnduranceMin: v.hoverEnduranceMin }, selection, declared, options: { altitudeM: v.altitudeM } }); }
  catch (e) { result = { status: "infeasible", reason: e.message }; }
  return { v, selection, declared, result };
}
/* As the Build tab builds it (BuildTab.jsx: the frame, the propeller's diameter, a 10 % tip gap). */
const airOf = (frame, d) => buildAirframe({ frame, propellerDiameterM: d.selection.propeller.diameterM, tipGapFraction: 0.10 });
const fact = (P, key) => P.facts.find((x) => x.key === key);
const grid = Array.from({ length: 50 }, (_, i) => 0.05 * (i + 1)); // 0.05 .. 2.5

/* ── 1. The momentum model, apart from the module ── */
console.log("1. The momentum model solved apart from the module (Yang et al. 2024, Eqs. 29-31, by bisection)");
/* Upper rotor in free air: T_up = 2 c u_up^2 with c = rho A. Its wake has half the disc's area at the lower rotor, so
   the lower disc's mass flow is c (u_up + u_lo). Momentum: (1 + a) T_up = c (u_up + u_lo) w. Energy: the two rotors'
   work, a T_up (u_up + u_lo) + T_up u_up, is the far wake's kinetic energy flux, (1/2) c (u_up + u_lo) w^2. With w
   from momentum, the energy residual rises with u_lo; bisect it. Nothing below uses Eq. 37 or Eq. 39. */
function solve(a, c = 0.5, uUp = 1) {
  const Tup = 2 * c * uUp * uUp, Tlo = a * Tup;
  const g = (uLo) => { const m = c * (uUp + uLo), w = ((1 + a) * Tup) / m; return Tlo * (uUp + uLo) + Tup * uUp - 0.5 * m * w * w; };
  let lo = 0, hi = 20;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (g(mid) < 0) lo = mid; else hi = mid; }
  const uLo = (lo + hi) / 2, P = Tup * uUp + Tlo * (uUp + uLo), ideal = (t) => t ** 1.5 / Math.sqrt(2 * c);
  return { uLo, kappa: P / (ideal(Tup) + ideal(Tlo)), pair: P / (2 * ideal((Tup + Tlo) / 2)) };
}
const worst = (fn) => Math.max(...grid.map(fn));
check("the lower rotor's own inflow (Eq. 37) is the momentum solve's, 0.05 to 2.5", worst((a) => Math.abs(C.lowerInflowRatio(a) - solve(a).uLo)) < 1e-9,
  `largest gap ${worst((a) => Math.abs(C.lowerInflowRatio(a) - solve(a).uLo)).toExponential(1)}`);
check("κ (Eq. 39 corrected) is the momentum solve's power over two isolated rotors at the same two thrusts", worst((a) => Math.abs(C.kappaInt(a) - solve(a).kappa)) < 1e-9,
  `largest gap ${worst((a) => Math.abs(C.kappaInt(a) - solve(a).kappa)).toExponential(1)}`);
check("the pair ratio is the momentum solve's power over two isolated rotors sharing the thrust equally", worst((a) => Math.abs(C.pairPowerRatio(a) - solve(a).pair)) < 1e-9,
  `largest gap ${worst((a) => Math.abs(C.pairPowerRatio(a) - solve(a).pair)).toExponential(1)}`);
check("the lower rotor's power over the upper's is Eq. 38's first two lines", worst((a) => Math.abs(C.lowerPowerRatio(a) - a * (1 + C.lowerInflowRatio(a)))) < 1e-12);
check("with no thrust on the lower rotor the pair is one rotor: κ 1, the ratio √2, no lower inflow",
  C.kappaInt(0) === 1 && near(C.pairPowerRatio(0), Math.SQRT2, 1e-12) && C.lowerInflowRatio(0) === 0 && C.lowerPowerRatio(0) === 0,
  `κ ${C.kappaInt(0)} · ratio ${f4(C.pairPowerRatio(0))}`);

/* ── 2. The paper's own figures ── */
console.log("\n2. Yang et al.'s own figures, and the printed Eq. 39");
/* Eq. 39 as printed (Aerospace 2024, 11(3), 200, read on the publisher's page): coded here only to show it is not used. */
const printed = (a) => (1 + 0.5 * a * (Math.sqrt(1 + 4 * a * (1 + a) ** 2) - 1)) / (1 + a * Math.sqrt(a));
check("equal thrust: 28 % more power (κ 1.2808), and the printed form agrees there", near(C.kappaInt(1), 1.2808, 5e-5) && near(printed(1), C.kappaInt(1), 1e-12),
  `κ(1) ${f4(C.kappaInt(1))}`);
check("the lower rotor at 80 %: the paper's \"27% higher\" (κ 1.2741); the printed form gives 14 %",
  Math.round(100 * (C.kappaInt(0.8) - 1)) === 27 && Math.round(100 * (printed(0.8) - 1)) === 14, `κ(0.8) ${f4(C.kappaInt(0.8))} · printed ${f4(printed(0.8))}`);
const peak = grid.reduce((b, a) => (C.kappaInt(a) > C.kappaInt(b) ? a : b), grid[0]);
check("Figure 5: one peak near 1.28 just past equal thrust", peak > 1 && peak <= 1.15 && near(C.kappaInt(peak), 1.28, 0.005), `peak ${f4(C.kappaInt(peak))} at a = ${peak.toFixed(2)}`);
check("Figure 5: about 1.22 at a = 2.5, where the printed form gives 2.75", near(C.kappaInt(2.5), 1.2228, 5e-4) && near(printed(2.5), 2.75, 0.01),
  `κ(2.5) ${f4(C.kappaInt(2.5))} · printed ${f4(printed(2.5))}`);
check("κ never falls below 1 (a pair cannot beat two rotors apart); the printed form does below a = 0.54 (0.954 near 0.3)",
  grid.every((a) => C.kappaInt(a) >= 1) && near(printed(0.3), 0.954, 0.001) && printed(0.53) < 1 && printed(0.55) > 1, `printed(0.3) ${f4(printed(0.3))}`);
check("the module's κ is not the printed form anywhere but equal thrust", grid.filter((a) => Math.abs(a - 1) > 0.01).every((a) => Math.abs(C.kappaInt(a) - printed(a)) > 1e-3));
console.log(`  info  the sizer's engine (src/engine/coaxial.js, N-221 OPEN) gives ${f4(coaxialInterference(0.8))} at 0.8, the printed form; this change does not touch it`);

/* ── 3. The measured pair ── */
console.log("\n3. The measured pair (Brazinskas, Prior & Scanlan 2016)");
const aP = C.equalPowerRatio();
check("the torque-balanced split: the two ideal powers equal, a(1 + a)² = 2", near(aP * (1 + aP) ** 2, 2, 1e-12) && near(C.lowerPowerRatio(aP), 1, 1e-12) && near(aP, 0.695621, 1e-6),
  `a = ${aP.toFixed(6)}`);
check("κ there is their 1.26 for the torque-balanced pair (corrected form 1.2657; the printed one 1.07)",
  near(C.kappaInt(aP), C.MEASURED.kIntTorqueBalanced, 0.01) && !near(printed(aP), C.MEASURED.kIntTorqueBalanced, 0.1), `κ ${f4(C.kappaInt(aP))} · printed ${f4(printed(aP))}`);
check("their figures as read: 16 x 5.4, 0.4064 m, 8 N and 15 N, z/D 0.05 to 0.85, 22 %, 26 % (27 % in the abstract), 4 % co-rotating",
  C.MEASURED.propeller === "T-Motor 16 x 5.4" && C.MEASURED.diameterM === 0.4064 && C.MEASURED.thrustsN.join() === "8,15" && C.MEASURED.zOverD.join() === "0.05,0.85"
    && C.MEASURED.lossAbove025 === 0.22 && C.MEASURED.lossAt005 === 0.26 && C.MEASURED.lossAt005Abstract === 0.27 && C.MEASURED.coRotatingWorse === 0.04);
check("their loss (Eq. 6, Eqs. 5 and 7 sharing a numerator) as a power ratio: 1/(1 − loss)",
  near(C.lossToPowerRatio(0.22), 1.282051, 1e-6) && near(C.lossToPowerRatio(0.26), 1.351351, 1e-6) && C.lossToPowerRatio(0) === 1);

/* ── 4. The flow of one pair ── */
console.log("\n4. The flow of one pair");
let flowBad = [], wakeBad = [];
for (const [Tp, a, rho, A] of [[12.94, 1, 1.225, 0.0993], [12.94, aP, 1.225, 0.0993], [40, 0.3, 1.0, 0.2], [5, 2.2, 1.112, 0.05], [100, 1.7, 1.225, 0.5]]) {
  const F = C.pairFlow(Tp, a, rho, A);
  const res = [
    Math.abs(F.Tup + F.Tlo - Tp) / Tp, Math.abs(F.Tlo / F.Tup - a),
    Math.abs(F.Tup - 2 * rho * A * F.uUp ** 2) / F.Tup,             // Eq. 29
    Math.abs(F.mdot * F.wLo - Tp) / Tp,                             // momentum across the pair
    Math.abs(0.5 * F.mdot * F.wLo ** 2 - F.pPair) / F.pPair,        // energy
    Math.abs(F.mdot - rho * A * (F.uUp + F.uLo)) / F.mdot,          // half the disc at 2 u_up + u_lo, half at u_lo
    Math.abs(F.mdot - rho * (A / 2) * F.core - rho * (A / 2) * F.outer) / F.mdot,
    Math.abs(F.farAreaFraction - F.mdot / (rho * A * F.wLo)),
    Math.abs(F.pPair / (2 * (Tp / 2) ** 1.5 / Math.sqrt(2 * rho * A)) - C.pairPowerRatio(a)),
  ];
  if (res.some((x) => !(x < 1e-9))) flowBad.push(`${Tp}/${a.toFixed(2)}: ${res.map((x) => x.toExponential(0)).join(" ")}`);
  if (!(F.farAreaFraction > 0 && F.farAreaFraction < 1 && F.wLo > 2 * F.uUp)) wakeBad.push(`${a}`);
}
check("thrust, Eq. 29, momentum, energy and mass flow close for five pairs", flowBad.length === 0, flowBad.join("; ") || "all below 1e-9");
check("the far wake is narrower than one disc and faster than the upper wake alone", wakeBad.length === 0, wakeBad.join(", "));
const F1 = C.pairFlow(10, 1, 1.225, 0.1);
check("at equal thrust the far wake runs at the inner core's speed (an identity of the model: w = 2u_up + u_lo at a = 1)", near(F1.wLo, F1.core, 1e-12) && !near(C.pairFlow(10, 0.5, 1.225, 0.1).wLo, C.pairFlow(10, 0.5, 1.225, 0.1).core, 1e-3));

/* ── 5. The pair against the sizer's reference ── */
console.log("\n5. The pair against the sizer's reference (two isolated rotors sharing the thrust equally)");
const fine = Array.from({ length: 2501 }, (_, i) => i / 1000);
const rMin = fine.reduce((b, a) => (C.pairPowerRatio(a) < C.pairPowerRatio(b) ? a : b), fine[0]);
check("flat: 1.280 at its least near a = 0.84, 1.281 at equal thrust and at equal power, 1.288 at 0.5, 1.283 at 1.2",
  near(C.pairPowerRatio(rMin), 1.27995, 5e-5) && near(rMin, 0.843, 0.005) && near(C.pairPowerRatio(1), 1.2808, 5e-5) && near(C.pairPowerRatio(aP), 1.2810, 5e-5)
    && near(C.pairPowerRatio(0.5), 1.2876, 5e-5) && near(C.pairPowerRatio(1.2), 1.2834, 5e-5), `least ${f4(C.pairPowerRatio(rMin))} at ${rMin}`);
check("at equal thrust the two references are one (κ = the ratio)", near(C.kappaInt(1), C.pairPowerRatio(1), 1e-12));

/* ── 6. The plan ── */
console.log("\n6. The plan for the sized drone");
const coaxFrames = FRAMES.filter((fr) => fr.motors.length > 0 && buildAirframe({ frame: fr, propellerDiameterM: 0.3, tipGapFraction: 0.1 }).isCoaxial);
check("the coaxial frames are the eight OCTAQUADs and the two DODECAHEXAs", coaxFrames.length === 10
  && coaxFrames.filter((fr) => fr.frameClass === "OCTAQUAD").length === 8 && coaxFrames.filter((fr) => fr.frameClass === "DODECAHEXA").length === 2,
  coaxFrames.map((fr) => `${fr.frameClass} ${fr.frameType}`).join(", "));
const designs = { 8: makeDesign({ rotors: 8 }), 12: makeDesign({ rotors: 12 }), 4: makeDesign({ rotors: 4 }) };
check("the default drone converges with 8 and with 12 rotors", designs[8].result.status === "converged" && designs[12].result.status === "converged");
const quad = FRAMES.find((fr) => fr.frameClass === "QUAD" && fr.frameType === "X");
const notice = (P) => (P.ready ? "ready" : P.kind);
const stackAir = { ...airOf(coaxFrames[0], designs[8]), motorsPerArm: 3 };
check("notices: a coplanar frame, an unsized design, no airframe, three to an arm",
  notice(C.coaxialPairPlan(designs[4], airOf(quad, designs[4]))) === "coplanar" && /4 arms/.test(C.coaxialPairPlan(designs[4], airOf(quad, designs[4])).text)
    && notice(C.coaxialPairPlan({ ...designs[8], result: { status: "infeasible" } }, airOf(coaxFrames[0], designs[8]))) === "unsized"
    && notice(C.coaxialPairPlan(designs[8], null)) === "noframe" && notice(C.coaxialPairPlan(designs[8], stackAir)) === "stack");
let planBad = [];
const BASES = new Set(["sized", "source", "derived", "assumed", "drawn"]);
const KEYS = "pairs spacing thrust disc split uup ulo core far kappa ratio sizer extra drone measured swirl";
for (const fr of coaxFrames) {
  const d = designs[fr.motors.length], air = airOf(fr, d);
  for (const split of ["equal", "power"]) {
    const P = C.coaxialPairPlan(d, air, { split }), H = d.result.hover, bad = (m) => planBad.push(`${fr.frameType}/${split}: ${m}`);
    if (!P.ready) { bad("not ready"); continue; }
    const a = split === "power" ? aP : 1;
    if (P.pair.arms !== fr.motors.length / 2 || P.pair.pairs.length !== P.pair.arms || P.pair.pairs.some((p) => p.motors.length !== 2)) bad("pairs");
    const rots = P.pair.pairs.map((p) => p.contra);
    if (P.pair.turn !== (rots.every(Boolean) ? "contra-rotating" : rots.every((x) => !x) ? "co-rotating" : "mixed")) bad("turn");
    if (/_COR$/.test(fr.frameType) !== (P.pair.turn === "co-rotating")) bad(`COR frame turn ${P.pair.turn}`);
    if (!near(P.pair.zOverD, air.coaxialSpacingM / d.selection.propeller.diameterM, 1e-12) || !near(P.pair.zOverD, 0.35, 1e-9)) bad("z/D");
    if (P.split.a !== a || P.kappa !== C.kappaInt(a) || P.ratio !== C.pairPowerRatio(a)) bad("split");
    const A = Math.PI * (d.selection.propeller.diameterM / 2) ** 2, ideal = 2 * H.thrustPerRotorN ** 1.5 / Math.sqrt(2 * d.result.rho * A);
    if (!near(P.power.pIdealIso, ideal, 1e-9) || !near(P.power.extraPair, (P.ratio - 1) * ideal, 1e-9) || !near(P.power.sizerPair, 2 * H.shaftPowerW, 1e-12)) bad("power");
    /* The header's shortcut: the share is (r − 1) times the sizer's own figure of merit. */
    if (!near(P.power.extraShare, (P.ratio - 1) * H.figureOfMerit, 2e-3)) bad(`share ${P.power.extraShare} vs (r-1)FM ${(P.ratio - 1) * H.figureOfMerit}`);
    if (!near(P.power.extraDrone, P.pair.arms * P.power.extraPair, 1e-9) || !near(P.power.sizerDrone, d.result.rotors * H.shaftPowerW, 1e-9)) bad("drone");
    if (P.facts.map((x) => x.key).join(" ") !== KEYS) bad(`keys ${P.facts.map((x) => x.key).join(" ")}`);
    if (!P.facts.every((x) => BASES.has(x.basis) && x.label && x.value && x.how)) bad("a fact without a basis, label, value or rule");
    if (fact(P, "split").basis !== (split === "power" ? "assumed" : "sized") || fact(P, "spacing").basis !== "assumed" || fact(P, "core").basis !== "assumed"
      || fact(P, "measured").basis !== "source" || fact(P, "thrust").basis !== "sized" || fact(P, "kappa").basis !== "derived") bad("bases");
    if (fact(P, "kappa").value !== `× ${C.fixed(P.kappa, 3)}` || fact(P, "ratio").value !== `× ${C.fixed(P.ratio, 3)}`) bad("κ/ratio values");
    if (!P.headline.startsWith(`${P.pair.arms} pairs:`) || !P.headline.includes(`× ${C.fixed(P.ratio, 3)}`) || !P.headline.includes(`+${C.fixed(100 * P.power.extraShare, 1)} %`)
      || !P.headline.includes("+28 %")) bad("headline");
    if (P.curve.length !== C.CURVE.steps + 1 || P.curve[0].a !== 0 || P.curve[P.curve.length - 1].a !== C.CURVE.aMax
      || P.curve.some((p) => p.kappa < P.axis.yMin || p.pair > P.axis.yMax || p.tip.length !== 3)) bad("curve");
    if (P.markers.filter((m) => m.on).map((m) => m.key).join() !== split || P.references.map((r) => r.value).join() !== [C.lossToPowerRatio(0.22), C.lossToPowerRatio(0.26)].join()) bad("markers");
    if (P.references.some((r) => r.value > P.axis.yMax)) bad("a measured line off the axis");
    if (/_COR$/.test(fr.frameType) !== /This frame's pairs co-rotate/.test(fact(P, "swirl").how)) bad("swirl note");
    if (!/in the flat region/.test(P.notes[1])) bad("z/D note");
    if (!/Eq\. 39 carries an algebra slip/.test(P.notes[0]) || P.notes.length !== 5) bad("notes");
  }
}
check("every coaxial frame × both splits: pairs, turn, z/D, split, the estimate, facts and bases, headline, curve, markers, notes", planBad.length === 0, planBad.slice(0, 4).join("; ") || "20 plans");
const P8 = C.coaxialPairPlan(designs[8], airOf(coaxFrames[0], designs[8]));
check("the default octocopter: × 1.281, +22.5 % of the hover shaft power, 75 W on 333 W", near(P8.ratio, 1.2808, 5e-5) && near(P8.power.extraShare, 0.225, 0.0015)
  && Math.round(P8.power.extraDrone) === 75 && Math.round(P8.power.sizerDrone) === 333, `+${(100 * P8.power.extraShare).toFixed(2)} % · ${P8.power.extraDrone.toFixed(1)} W`);
check("an unknown split falls back to equal thrust", C.coaxialPairPlan(designs[8], airOf(coaxFrames[0], designs[8]), { split: "lower" }).settings.split === "equal");
let threw = false;
try { C.droneSized(designs[8], "result", "mass"); } catch { threw = true; }
check("the plan reads only the fields it names (droneSized throws on any other)", threw && C.droneSized(designs[8], "result", "rho") === designs[8].result.rho);
const fresh = makeDesign({ rotors: 8 }), before = JSON.stringify(fresh);
for (const split of ["equal", "power"]) for (const sys of ["SI", "IMP"]) C.coaxialPairPlan(fresh, airOf(coaxFrames[0], fresh), { split }, sys);
check("the plan changes nothing in the design it reads (analysis only)", JSON.stringify(fresh) === before);
/* The turn reads every pair: a frame whose first pair counter-rotates but another does not is "mixed". */
const xFrame = coaxFrames.find((fr) => fr.frameClass === "OCTAQUAD" && fr.frameType === "X"), mixAir = airOf(xFrame, designs[8]);
const arm1 = mixAir.rotors.filter((r) => r.armIndex === mixAir.rotors[mixAir.rotors.length - 1].armIndex);
mixAir.rotors = mixAir.rotors.map((r) => (arm1.includes(r) ? { ...r, rotation: arm1[0].rotation } : r));
const PM = C.coaxialPairPlan(designs[8], mixAir);
check("the turn reads every pair: contra-rotating, co-rotating, or mixed", PM.pair.turn === "mixed" && PM.pair.pairs[0].contra && !PM.pair.pairs[PM.pair.pairs.length - 1].contra,
  PM.pair.turn);
/* A declared spacing at either end of the measured range: drawn to it, named as declared, the note placing it. */
const D8 = designs[8].selection.propeller.diameterM;
const spaced = (zD) => buildAirframe({ frame: xFrame, propellerDiameterM: D8, tipGapFraction: 0.10, coaxialSpacingM: zD * D8 });
const Pc = C.coaxialPairPlan(designs[8], spaced(0.05)), Pw = C.coaxialPairPlan(designs[8], spaced(0.9));
check("a declared spacing: its z/D, basis source, and the note says close (loss rises) or beyond the measured range",
  near(Pc.pair.zOverD, 0.05, 1e-12) && fact(Pc, "spacing").basis === "source" && /declared/.test(fact(Pc, "spacing").how) && /below it, where the loss rises/.test(Pc.notes[1])
    && near(Pw.pair.zOverD, 0.9, 1e-12) && /outside the measured range/.test(Pw.notes[1]), `z/D ${C.fixed(Pc.pair.zOverD, 2)} · ${C.fixed(Pw.pair.zOverD, 2)}`);
const PI = C.coaxialPairPlan(designs[8], airOf(coaxFrames[0], designs[8]), {}, "IMP");
const impAll = [PI.headline, ...PI.facts.flatMap((x) => [x.value, x.how]), ...PI.notes, ...Object.values(PI.labels)].join(" | ");
const impQuoted = impAll.replace(/8 N \(1\.8 lbf\) and 15 N \(3\.4 lbf\)/g, "");
check("imperial: the page's own figures converted (lbf, kt, in, hp), the paper's 8 N and 15 N kept as printed with lbf beside them",
  /8 N \(1\.8 lbf\) and 15 N \(3\.4 lbf\)/.test(fact(PI, "measured").how) && /8 N \(1\.8 lbf\) and 15 N \(3\.4 lbf\)/.test(PI.notes[2])
    && !/\d N\b|m\/s|\d mm\b|\d W\b/.test(impQuoted) && /lbf/.test(PI.labels.up) && /kt/.test(PI.labels.uUp) && /in/.test(PI.labels.disc) && /hp/.test(PI.headline),
  (impQuoted.match(/[^|]{0,30}(\d N\b|m\/s|\d mm\b|\d W\b)[^|]{0,10}/g) || []).slice(0, 3).join(" ; ") || "clean");

/* ── 7. The panel, rendered ── */
console.log("\n7. The panel, rendered (the real CoaxialPairView.jsx)");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-coaxial-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { CoaxialPairView } from ${abs("src/classes/drone/internals/CoaxialPairView.jsx")};\n`
  + `export { applyTheme, PHC, SC } from ${abs("src/lib/theme.js")};\nexport { UnitSystemProvider } from ${abs("src/lib/unit-system.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
function render(design, airframe, initial, system = "SI") {
  globalThis.window = { location: { search: `?units=${system}` } };
  try { return renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.CoaxialPairView, { design, airframe, initial }))); }
  finally { delete globalThis.window; }
}
const svgOf = (h, attr) => { const i = h.indexOf(attr); return i < 0 ? "" : h.slice(h.lastIndexOf("<svg", i), h.indexOf("</svg>", i)); };
const num = (s, re) => { const m = s.match(re); return m ? Number(m[1]) : NaN; };
const texts = (svg) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="(\d+)" fill="([^"]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({ x: +m[1], y: +m[2], fill: m[4], t: m[5] }));
const RPX = 170, RIGHT = 360 + RPX + 34, CHART_END = 710;
let geoBad = [], lblBad = [], colBad = [], orderBad = [], cleanBad = [];
for (const dark of [false, true]) {
  MOD.applyTheme(dark);
  const textInk = new Set([MOD.SC.text, MOD.SC.muted]);
  const cases = [...coaxFrames.map((fr) => [`${fr.frameClass} ${fr.frameType}`, designs[fr.motors.length], airOf(fr, designs[fr.motors.length])]),
    ["X at z/D 0.05", designs[8], spaced(0.05)], ["X at z/D 0.85", designs[8], spaced(0.85)],
    /* Tighter than any measured pair, so the two discs' labels must be moved apart to be read. */
    ["X at z/D 0.02", designs[8], spaced(0.02)]];
  for (const [name, d, air] of cases) {
    for (const split of ["equal", "power"]) for (const sys of ["SI", "IMP"]) {
      const tag = `${dark ? "dark" : "light"} ${name} ${split} ${sys}`, P = C.coaxialPairPlan(d, air, { split }, sys);
      const h = render(d, air, { split }, sys), W = svgOf(h, 'data-cx-wake=""'), K = svgOf(h, 'data-cx-chart=""');
      if (/\b(NaN|undefined|null|Infinity)\b/.test(text(h)) || /="(NaN|undefined|null)"/.test(h) || !text(h).includes(P.headline.slice(0, 40))) cleanBad.push(tag);
      const at = ["data-cx-caveat", "data-cx-headline", "data-cx-settings", 'data-cx-wake=""', 'data-cx-chart=""', "data-cx-facts", "data-cx-notes"].map((k) => h.indexOf(k));
      if (at.some((x, i) => x < 0 || (i && x < at[i - 1]))) orderBad.push(tag);
      /* Each key sits above its drawing and outside the drawing's 760 px scroll box, so it wraps with the panel. */
      const box = (attr) => h.lastIndexOf("min-width:760px", h.indexOf(attr)), keyW = h.indexOf("data-cx-wake-legend"), keyC = h.indexOf("data-cx-legend");
      if (!(keyW > h.indexOf("data-cx-headline") && keyW < box('data-cx-wake=""') && keyC > h.indexOf('data-cx-curve=""') && keyC < box('data-cx-chart=""')
        && box('data-cx-chart=""') > h.indexOf('data-cx-wake=""'))) orderBad.push(`${tag} keys`);
      /* To scale: the disc, half its area in the upper wake, the spacing, the far wake. */
      const disc = num(W, /data-cx-disc="up" data-cx-w="([\d.]+)"/), core = num(W, /data-cx-zone="core" data-cx-w="([\d.]+)"/), zpx = num(W, /data-cx-zpx="([\d.]+)"/);
      const tubeU = num(W, /data-cx-tube="upper" data-cx-r1="([\d.]+)"/), tubeF = num(W, /data-cx-tube="far" data-cx-r1="([\d.]+)"/);
      const len = (k) => num(W, new RegExp(`data-cx-arrow="${k}" data-cx-len="([\\d.]+)"`));
      const g = [];
      if (disc !== 2 * RPX) g.push(`disc ${disc}`);
      if (!near((core / disc) ** 2, 0.5, 0.002)) g.push(`core area ${((core / disc) ** 2).toFixed(3)}`);
      if (!near(zpx / disc, P.pair.zOverD, 0.002)) g.push(`spacing ${(zpx / disc).toFixed(3)} vs z/D ${P.pair.zOverD}`);
      if (!near(tubeU, core / 2, 0.15)) g.push(`upper tube ${tubeU}`);
      if (!near(tubeF, RPX * Math.sqrt(P.flow.farAreaFraction), 0.15)) g.push(`far tube ${tubeF}`);
      if (!near(len("core") / len("uUp"), P.flow.core / P.flow.uUp, 0.02) || !near(len("far") / len("core"), P.flow.wLo / P.flow.core, 0.02)
        || !near(len("outer") / len("uUp"), Math.max(6, (88 * P.flow.uLo) / P.flow.core) / len("uUp"), 0.02)) g.push("arrows not to the velocities");
      if (g.length) geoBad.push(`${tag}: ${g.join(", ")}`);
      /* Labels: the wake's column and the chart's line ends at least a line apart, inside the figure; the marker names apart. */
      const vb = num(W, /viewBox="0 0 1000 ([\d.]+)"/);
      const col = texts(W).filter((x) => x.x === RIGHT).sort((p, q) => p.y - q.y), ends = texts(K).filter((x) => x.x === CHART_END).sort((p, q) => p.y - q.y);
      const gaps = (arr, gap) => arr.every((x, i) => !i || x.y - arr[i - 1].y >= gap);
      const L = [];
      if (col.length !== 6 || !gaps(col, 15.9) || col.some((x) => x.y < 12 || x.y > vb - 4 || x.x + 7 * x.t.length > 1000)) L.push(`wake column ${col.map((x) => x.y).join(",")}`);
      if (ends.length !== 4 || !gaps(ends, 14.9) || ends.some((x) => x.y < 20 || x.y > 258 || x.x + 6.5 * x.t.length > 1000)) L.push(`line ends ${ends.map((x) => x.y).join(",")}`);
      const split2 = [...K.matchAll(/data-cx-split="(\w+)"[\s\S]*?<text x="([\d.]+)"[^>]*text-anchor="(\w+)"/g)].map((m) => ({ k: m[1], x: +m[2], a: m[3] }));
      if (split2.length !== 2 || split2[0].a !== "end" || split2[1].a !== "start" || split2[0].x >= split2[1].x) L.push("marker names");
      if (L.length) lblBad.push(`${tag}: ${L.join("; ")}`);
      /* Colour: the series in slots 0 and 2, every word in a text colour, one filled marker per series at the chosen split. */
      const stroke = (k) => (K.match(new RegExp(`stroke="([^"]+)"[^>]*data-cx-series="${k}"`)) || [])[1];
      const on = [...K.matchAll(/data-cx-marker="(\w+)" data-cx-on="1" data-cx-of="(\w+)"/g)].map((m) => `${m[1]}/${m[2]}`).sort().join();
      const refY = [...K.matchAll(/data-cx-ref="(\w+)" data-cx-y="([\d.]+)"/g)].map((m) => +m[2]);
      const sy = (v) => 254 - (230 * (v - P.axis.yMin)) / (P.axis.yMax - P.axis.yMin);
      const c = [];
      if (stroke("kappa") !== MOD.PHC[0] || stroke("pair") !== MOD.PHC[2]) c.push(`series ${stroke("kappa")} ${stroke("pair")}`);
      /* One meaning a colour: the upper wake in slot 4, the outer ring in muted ink, and no theme colour in both drawings. */
      const zone = (k) => (W.match(new RegExp(`fill="([^"]+)" data-cx-zone="${k}"`)) || [])[1];
      const used = (svg) => new Set(MOD.PHC.filter((x) => svg.includes(`"${x}"`)));
      if (zone("core") !== MOD.PHC[4] || zone("outer") !== MOD.SC.muted || [...used(W)].some((x) => used(K).has(x))) c.push(`wake ${zone("core")} ${zone("outer")}`);
      if (on !== `${split}/kappa,${split}/pair`) c.push(`on ${on}`);
      if (refY.length !== 2 || !near(refY[0], sy(P.measured.above), 0.06) || !near(refY[1], sy(P.measured.at005), 0.06)) c.push(`measured lines ${refY}`);
      const ink = [...texts(W), ...texts(K)].filter((x) => !textInk.has(x.fill));
      if (ink.length) c.push(`text not in a text colour: ${ink.slice(0, 2).map((x) => `${x.t}=${x.fill}`).join(", ")}`);
      if (!P.series.every((s) => text(h).includes(s.name)) || !text(h).includes(P.legendMeasured) || !P.wakeLegend.every((k) => text(h).includes(k.text)) || !texts(K).some((x) => x.t === "κ") || !texts(K).some((x) => x.t === "pair")) c.push("legend or direct labels");
      if (c.length) colBad.push(`${tag}: ${c.join("; ")}`);
    }
  }
}
MOD.applyTheme(true);
check("every coaxial frame (and X at z/D 0.02, 0.05 and 0.85) × split × units × theme renders with no NaN, null or undefined, the headline in it", cleanBad.length === 0, cleanBad.slice(0, 3).join("; ") || "104 renders");
check("the caveat first, then the headline, the split, the pair, the curves, the facts, the notes; each key above its drawing, outside the drawing's scroll box", orderBad.length === 0, orderBad.slice(0, 3).join("; "));
check("the pair to scale: half the lower disc in the upper wake, the spacing at z/D, the far wake's area, arrows to the velocities", geoBad.length === 0, geoBad.slice(0, 3).join("; "));
check("labels apart and inside the figure: the wake's six, the curves' four line ends, the two split names", lblBad.length === 0, lblBad.slice(0, 3).join("; "));
check("the curves in slots 0 and 2 of the theme, the upper wake in slot 4 (no colour in both drawings), one filled marker each at the chosen split, the measured lines at their ratios, every word in a text colour, legend and direct labels",
  colBad.length === 0, colBad.slice(0, 3).join("; "));
const hQ = render(designs[4], airOf(quad, designs[4]), {}), hN = render(designs[8], null, {});
check("a coplanar frame or a mismatched frame shows only its notice", /data-cx-notice="coplanar"/.test(hQ) && !/data-cx-wake|data-cx-chart/.test(hQ)
  && /data-cx-notice="noframe"/.test(hN) && !/data-cx-wake/.test(hN));

/* ── 8. Source ── */
console.log("\n8. Source");
const plan = read("src/classes/drone/internals/coaxial-pair.js"), view = read("src/classes/drone/internals/CoaxialPairView.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((x) => x[1]);
const PLAN_OK = ["../../../lib/units.js"];
const VIEW_OK = ["react", "../../../lib/theme.js", "../../../ui/tokens.js", "../../../ui/primitives.jsx", "../../../lib/unit-system.jsx", "./coaxial-pair.js"];
check("the plan and the panel import only what they are allowed", imports(plan).join() === PLAN_OK.join() && imports(view).every((x) => VIEW_OK.includes(x)),
  [...imports(plan), ...imports(view)].filter((x) => !PLAN_OK.includes(x) && !VIEW_OK.includes(x)).join(", ") || "all allowed");
check("the engine's coaxial factor is not used (its printed Eq. 39 is N-221)", !/coaxialInterference|engine\/coaxial/.test(plan + view));
check("the plan reads the design only through droneSized()", !/\bdesign\??\.[A-Za-z_]/.test(plan.replace(/droneSized\(design[^)]*\)|design\?\.\[part\]/g, ""))
  && /droneSized\(design, "result", "hover"\)/.test(plan));
check("the panel works out no number: no toFixed, toLocaleString or fixed() in it", !/toFixed|toLocaleString|\bfixed\(/.test(view));
const sizingSrc = ["sizing.js", "design-state.js", "trade.js", "risk.js", "dynamics.js"].map((f) => read(`src/classes/drone/${f}`)).join("\n");
check("nothing in the sizing imports the view (analysis only)", !/internals\//.test(sizingSrc));
const bt = read("src/classes/drone/build-fly/BuildTab.jsx");
check("mounted once in the drone Build tab, right below the flight electronics, with the tab's design and its airframe unless the rotors mismatch",
  (bt.match(/<CoaxialPairView /g) || []).length === 1
    && /<FlightElectronicsView design=\{design\} \/><\/div>\r?\n\s*<div style=\{\{ marginTop: S\.md \}\}><CoaxialPairView design=\{design\} airframe=\{mismatch \? null : airframe\} \/><\/div>/.test(bt)
    && /CHG-116/.test(bt.slice(0, bt.indexOf("import "))));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE COAXIAL PAIR GATE FAILED"); process.exit(1); }
console.log("DRONE COAXIAL PAIR GATE PASSED");
