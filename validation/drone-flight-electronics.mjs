/* =====================================================================
   DRONE FLIGHT ELECTRONICS GATE (CHG-115, flight electronics part 1)
   =====================================================================
   The drone Build tab's flight electronics panel wires the sized drone to
   a flight controller and draws the throttle command it sends at the
   sized hover. electronics-plan.js makes every figure; this gate holds it
   to what was read:

     1. The DShot frame as PX4's driver words it (PX4-Autopilot 58453d9,
        dshot.c and px4_arch/dshot.h): 11 throttle bits, 1 telemetry bit,
        a 4-bit checksum that is the XOR of the three nibbles above it,
        sent most significant first; coded here apart from the module and
        compared for every value; a worked example by hand.
     2. The timings (the rate is kilobits a second; a one high 75 % of its
        bit, a zero 37.5 %) and the straight-line command map.
     3. The PWM range: PX4's 1000 to 2000 µs, or the ESC's own where its
        entry publishes one (only the ALPHA 60A does).
     4. What every ESC in the catalogue takes, and the fastest DShot it
        names chosen first (PX4's advice).
     5. Where the motor signals go on every board in the catalogue: AUX
        (the FMU's) for DShot on boards with an IO processor, MAIN for
        PWM, MAIN on boards with one group; how many there are, where the
        catalogue says.
     6. Where every power module's readings go, and a DroneCAN one on a
        board with no CAN port.
     7. The plan for sized designs: facts, bases, settings, notes.
     8. The panel rendered: N signal wires out of the right group, the 16
        bits of the frame drawn at their published widths, the field
        colours following the theme, the two time scales, the facts.
     9. Source: imports, the mount, analysis only.
   Each check was planted to fail (see the CHG-115 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION, FLIGHT_CONTROLLERS } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import * as E from "../src/classes/drone/internals/electronics-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function makeDesign(over = {}) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId);
  const motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
  const esc = (v.escId ? ESCS.find((e) => e.id === v.escId) : null) ?? ESCS.find((e) => e.continuous_current_a >= 40) ?? ESCS[0];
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
const fact = (P, key) => P.facts.find((x) => x.key === key);

/* ── 1. The DShot frame ── */
console.log("1. The DShot frame, as PX4's driver words it (PX4-Autopilot 58453d9, dshot.c)");
/* Coded apart from the module, as the comments word it: the 11-bit value, then the telemetry bit, make 12 bits; cut
   them into three nibbles, XOR the three, append the result; the 16 bits go out most significant first. Strings of
   0s and 1s, not shifts, so it shares nothing with the module's arithmetic. */
const bin = (n, w) => n.toString(2).padStart(w, "0");
const ref = (value, telem) => {
  const twelve = bin(value, 11) + (telem ? "1" : "0");
  const nib = [twelve.slice(0, 4), twelve.slice(4, 8), twelve.slice(8, 12)].map((s) => parseInt(s, 2));
  const ck = nib[0] ^ nib[1] ^ nib[2];
  return { ck, bits: (twelve + bin(ck, 4)).split("").map(Number) };
};
let bad = [];
for (let v = 0; v <= 2047; v++) for (const t of [false, true]) {
  const f = E.dshotFrame(v, t), r = ref(v, t);
  if (f.checksum !== r.ck || !same(f.bits, r.bits) || f.packet !== parseInt(r.bits.join(""), 2) || f.value !== v || f.telemetry !== t) bad.push(`${v}/${t}`);
}
check("for every value 0 to 2047, with and without the telemetry bit, the module's frame is the one coded here from the driver's words",
  bad.length === 0, bad.length ? `${bad.length} differ, first ${bad[0]}` : "4,096 frames");
/* By hand: 1046 is 100 0001 0110; with the telemetry bit 0 the twelve bits are 1000 0010 1100; 8 XOR 2 XOR C = 6;
   the frame is 1000 0010 1100 0110, 0x82C6. */
const f1046 = E.dshotFrame(1046, false);
check("by hand: value 1046, no telemetry, is 1000 0010 1100 0110 (0x82C6), checksum 0110",
  f1046.packet === 0x82c6 && f1046.checksum === 0b0110 && f1046.bits.join("") === "1000001011000110", `${f1046.packet.toString(16)} ${f1046.bits.join("")}`);
check("the fields follow the driver: bits 1 to 11 the throttle, 12 the telemetry, 13 to 16 the checksum; slots 0, 2 and 4",
  same(E.DSHOT_FIELDS.map((f) => [f.key, f.from, f.to, f.slot]), [["throttle", 0, 11, 0], ["telemetry", 11, 12, 2], ["checksum", 12, 16, 4]])
    && E.DSHOT.bits === 16 && E.DSHOT.throttleBits + E.DSHOT.telemetryBits + E.DSHOT.checksumBits === 16, "");
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
check("a value outside 0 to 2047, or not whole, is refused", [2048, -1, 1.5, NaN].every((v) => throws(() => E.dshotFrame(v))) && !throws(() => E.dshotFrame(2047)), "");

/* ── 2. Timings and the command map ── */
console.log("\n2. The timings, and the command at the sized hover");
const t150 = E.dshotTiming(150), t600 = E.dshotTiming(600), t1200 = E.dshotTiming(1200);
check("the rate is kilobits a second: DShot150's bit 6.667 µs and frame 106.67 µs; DShot600's frame 26.67 µs; DShot1200's 13.33 µs",
  near(t150.bitUs, 1000 / 150, 1e-12) && near(t150.frameUs, 16e3 / 150, 1e-9) && near(t600.frameUs, 16e3 / 600, 1e-9) && near(t1200.frameUs, 16e3 / 1200, 1e-9)
    && same(E.DSHOT.kbps, { DShot150: 150, DShot300: 300, DShot600: 600, DShot1200: 1200 }), `${t150.frameUs.toFixed(2)} · ${t600.frameUs.toFixed(2)} · ${t1200.frameUs.toFixed(2)}`);
check("a one is high for 75 % of its bit and a zero for 37.5 % (px4_arch/dshot.h)",
  near(t600.high1Us / t600.bitUs, 0.75, 1e-12) && near(t600.high0Us / t600.bitUs, 0.375, 1e-12) && near(t150.high1Us, 5, 1e-12), "");
const cmds = Array.from({ length: 2000 }, (_, i) => E.dshotCommand(i / 1999));
check("the command map: duty 0 is 48, duty 1 is 2047, clamped outside; 2000 duties give the 2000 throttle steps in order",
  E.dshotCommand(0) === 48 && E.dshotCommand(1) === 2047 && E.dshotCommand(-0.2) === 48 && E.dshotCommand(1.3) === 2047
    && new Set(cmds).size === 2000 && cmds.every((c, i) => !i || c === cmds[i - 1] + 1), `${cmds[0]} … ${cmds[1999]}`);

/* ── 3. PWM ── */
console.log("\n3. The PWM range");
const ALPHA = ESCS.find((e) => e.id === "TM-ALPHA-60A-12S");
const ranges = ESCS.map((e) => [e.id, E.escPwmRange(e)]);
check("only the ALPHA 60A publishes its range, 1100 to 1940 µs; every other ESC takes PX4's 1000 to 2000 µs",
  same(E.escPwmRange(ALPHA), { minUs: 1100, maxUs: 1940, from: "esc" })
    && ranges.filter(([id]) => id !== ALPHA.id).every(([, r]) => same(r, { minUs: 1000, maxUs: 2000, from: "px4" })) && ranges.length === 10,
  ranges.filter(([, r]) => r.from === "esc").map(([id]) => id).join(", "));
check("the pulse runs the range in a straight line, clamped: 1000 µs at no throttle, 1500 at half, 2000 at full; 1520 on the ALPHA at half",
  E.pwmPulseUs({ minUs: 1000, maxUs: 2000 }, 0) === 1000 && E.pwmPulseUs({ minUs: 1000, maxUs: 2000 }, 0.5) === 1500
    && E.pwmPulseUs({ minUs: 1000, maxUs: 2000 }, 1.4) === 2000 && E.pwmPulseUs(E.escPwmRange(ALPHA), 0.5) === 1520 && same(E.PWM, { minUs: 1000, maxUs: 2000, rateHz: 400 }), "");

/* ── 4. What each ESC takes ── */
console.log("\n4. What every ESC in the catalogue takes");
const D4 = ["PWM", "DShot150", "DShot300", "DShot600", "DShot1200"], D3 = ["PWM", "DShot150", "DShot300", "DShot600"];
const WANT = {
  "HW-XROTOR-PRO-40A": [["PWM"], "PWM", []], "HW-XROTOR-MICRO-40A-4IN1": [D4, "DShot1200", ["OneShot125", "OneShot42", "MultiShot"]],
  "TM-ALPHA-60A-12S": [["PWM"], "PWM", []], "TM-FLAME-60A-12S": [["PWM"], "PWM", []],
  "APD-40F3v2": [D3, "DShot600", []], "APD-80F3Xv2": [D3, "DShot600", []], "APD-HVPRO-14S-240A": [["PWM"], "PWM", []],
  "HB-TEKKO32-F4-4IN1-50A": [D4, "DShot1200", ["OneShot", "MultiShot", "ProShot"]],
  "HB-TEKKO32-F4-METAL-4IN1-65A": [D4, "DShot1200", ["OneShot", "MultiShot", "ProShot"]], "HB-TEKKO32-F4-45A": [["DShot1200"], "DShot1200", []],
};
const gotP = Object.fromEntries(ESCS.map((e) => [e.id, E.escProtocols(e)]));
const wrongP = ESCS.filter((e) => { const g = gotP[e.id], w = WANT[e.id]; return !w || !same(g.choices.map(([k]) => k), w[0]) || g.fallback !== w[1] || !same(g.others, w[2]); });
check("each of the 10 ESCs: the protocols drawn, the fastest DShot first chosen, the others named but not drawn",
  ESCS.length === 10 && wrongP.length === 0, wrongP.map((e) => `${e.id}: ${gotP[e.id].choices.map(([k]) => k)} → ${gotP[e.id].fallback}`).join("; ") || "all 10");
const flame = gotP["TM-FLAME-60A-12S"];
check("the FLAME names no protocol: PWM is drawn and called assumed; the others are published",
  flame.published === false && same(flame.choices, [["PWM", "PWM (assumed)"]]) && ESCS.filter((e) => e.id !== "TM-FLAME-60A-12S").every((e) => gotP[e.id].published), "");

/* ── 5. The boards ── */
console.log("\n5. Where the motor signals go, on every board in the catalogue");
/* [model, PWM group, PWM count, DShot group, DShot count]: AUX for DShot and MAIN for PWM where there is an IO
   processor; the counts only where the catalogue gives them (the 6C's "8 from IO, 8 from FMU", the Kakute's "8 motor
   outputs", the outputs of a board with one group); the X7+'s entry does not say whether it has an IO processor. */
const BOARDS = [
  ["Pixhawk 6X", "MAIN", null, "AUX", null], ["Pixhawk 6X Pro", "MAIN", null, "AUX", null], ["Pixhawk 6C", "MAIN", 8, "AUX", 8],
  ["Pixhawk V6X", "MAIN", null, "AUX", null], ["Cube Orange", "MAIN", null, "AUX", null], ["Cube Orange+", "MAIN", null, "AUX", null],
  ["Cube Purple", "MAIN", null, "AUX", null], ["X7+ (X7 family)", null, 14, null, null], ["Pixracer", "MAIN", null, "MAIN", null],
  ["Kakute H7 V2", "MAIN", 8, "MAIN", 8], ["H743 series (WING / SLIM / MINI / WLITE)", "MAIN", 13, "MAIN", 13],
];
const wrongB = BOARDS.filter(([model, gp, cp, gd, cd], i) => {
  const fc = FLIGHT_CONTROLLERS[i]; if (fc?.model !== model) return true;
  const p = E.boardOutputs(fc, "PWM", 4), d = E.boardOutputs(fc, "DShot600", 4);
  return p.group !== gp || p.count !== cp || d.group !== gd || d.count !== cd;
});
check("all 11 boards: the group and the count for PWM and for DShot, as the table above",
  FLIGHT_CONTROLLERS.length === 11 && wrongB.length === 0, wrongB.map(([m]) => m).join(", ") || "all 11");
const fits = (i, prot, n) => E.boardOutputs(FLIGHT_CONTROLLERS[i], prot, n).fits;
check("the motors fit where the count is known, and the answer is unknown where it is not: 6C 8 of 8, Kakute 12 of 8 no, X7+ DShot unknown",
  fits(2, "DShot600", 8) === true && fits(2, "PWM", 9) === false && fits(9, "DShot600", 12) === false && fits(10, "PWM", 8) === true
    && fits(7, "PWM", 8) === true && fits(7, "DShot600", 4) === null && fits(0, "DShot600", 4) === null && fits(8, "PWM", 4) === null, "");
const x7 = E.boardOutputs(FLIGHT_CONTROLLERS[7], "DShot600", 4), k9 = E.boardOutputs(FLIGHT_CONTROLLERS[9], "PWM", 4);
check("the reasons are said: the X7+'s IO processor not stated, the 6C's split quoted, the Kakute's motor outputs, DShot on the FMU, PWM on MAIN with PX4's preference for AUX said",
  x7.hasIO === null && /does not say whether it has an IO processor/.test(x7.groupText) && /how many carry DShot: not in the catalogue \(14 outputs in all\)/.test(x7.countText)
    && /8 in that group \(8 from IO, 8 from FMU\)/.test(E.boardOutputs(FLIGHT_CONTROLLERS[2], "PWM", 4).countText) && k9.countText === "8 motor outputs"
    && /DShot needs the FMU/.test(E.boardOutputs(FLIGHT_CONTROLLERS[0], "DShot150", 4).groupText)
    && /where PX4's Pixhawk 6X quick start wires the motor signals; PX4's actuator guide prefers AUX for motors \(lower latency\), and a PWM ESC can take either/.test(E.boardOutputs(FLIGHT_CONTROLLERS[0], "PWM", 4).groupText), x7.countText);

/* ── 6. The power module's readings ── */
console.log("\n6. Where every power module's readings go");
const MODS = { "holybro-pm02-v3": "analog", "holybro-pm06-v2": "analog", "holybro-pm07": "analog", "holybro-pm02d": "I2C",
  "cuav-can-pmu": "DroneCAN", "cuav-hv-pm": "analog", "mauch-hs-200-hv": "analog", "matek-pdb-xt60": "none" };
const TO = { analog: "power port", I2C: "power port", DroneCAN: "CAN port", none: null };
const wrongM = POWER_DISTRIBUTION.filter((m) => { const l = E.moduleLink(m, FLIGHT_CONTROLLERS[0]); return l.kind !== MODS[m.id] || l.to !== TO[MODS[m.id]]; });
check("each of the 8 modules by its output type: five analog and the PM02D's I2C to the power port, the CAN PMU to a CAN port, the PDB none",
  POWER_DISTRIBUTION.length === 8 && wrongM.length === 0, wrongM.map((m) => m.id).join(", ") || "all 8");
const can = POWER_DISTRIBUTION.find((m) => m.id === "cuav-can-pmu");
const l0 = E.moduleLink(can, FLIGHT_CONTROLLERS[0]), l9 = E.moduleLink(can, FLIGHT_CONTROLLERS[9]), l6 = E.moduleLink(can, FLIGHT_CONTROLLERS[6]);
check("DroneCAN: to one of the 6X's 2 CAN ports; nowhere on the Kakute, which has none; not known on the Cube Purple, whose count is not given",
  l0.ok === true && /one of the board's 2 CAN ports/.test(l0.text) && l9.ok === false && /has no CAN port: they have nowhere to go/.test(l9.text)
    && l6.ok === null && /does not say how many this board has/.test(l6.text)
    && E.moduleLink(POWER_DISTRIBUTION[0], FLIGHT_CONTROLLERS[0]).ok === null, `${l0.ok} ${l9.ok} ${l6.ok}`);
check("the board's own power-port text is quoted where its entry has one (the 6X), and only there",
  /as its entry gives them: "2 power ports with SMBus"/.test(E.moduleLink(POWER_DISTRIBUTION[0], FLIGHT_CONTROLLERS[0]).text)
    && !/as its entry gives them/.test(E.moduleLink(POWER_DISTRIBUTION[0], FLIGHT_CONTROLLERS[2]).text), "");

/* ── 7. The plan ── */
console.log("\n7. The plan, for sized designs");
const D = makeDesign(), T = makeDesign({ escId: "HB-TEKKO32-F4-4IN1-50A" }), A = makeDesign({ escId: "TM-ALPHA-60A-12S" });
const K = makeDesign({ escId: "HB-TEKKO32-F4-4IN1-50A", rotors: 8, powerModuleId: "cuav-can-pmu" });
const before = JSON.stringify([D.result, T.result, A.result, K.result]);
const P = E.electronicsPlan(D), PT = E.electronicsPlan(T), PA = E.electronicsPlan(A, { board: 4 }), PK = E.electronicsPlan(K, { board: 9 });
check("the four sized designs converge and plan", [D, T, A, K].every((x) => x.result.status.startsWith("converged")) && [P, PT, PA, PK].every((x) => x.ready),
  [D, T, A, K].map((x) => x.result.status).join(" "));
const dutyD = D.result.hover.esc.duty, dutyT = T.result.hover.esc.duty;
const KEYS_PWM = ["range", "pulse", "period", "resolution", "escTakes", "duty", "board", "fmu", "io", "sensors", "group", "count", "module", "signal"];
const KEYS_DSHOT = ["rate", "frame", "highs", "value", "checksum", "resolution", "escTakes", "duty", "board", "fmu", "io", "sensors", "group", "count", "module", "signal"];
check("the default design (XRotor Pro, PWM only) on the 6X: PWM, MAIN, a pulse of 1000 + duty × 1000 µs every 2500 µs",
  same(P.settings, { board: 0, protocol: "PWM" }) && P.frame.kind === "pwm" && near(P.frame.pulseUs, 1000 + dutyD * 1000, 1e-9) && P.frame.periodUs === 2500
    && P.board.group === "MAIN" && same(P.facts.map((x) => x.key), KEYS_PWM) && same(P.protocols, [["PWM", "PWM"]]),
  `${P.frame.pulseUs?.toFixed(1)} µs, duty ${dutyD.toFixed(3)}`);
const fr = E.dshotFrame(E.dshotCommand(dutyT));
check("the Tekko32 4in1 design: DShot1200, AUX, the frame of 48 + duty × 1999, its bits and checksum, its time",
  same(PT.settings, { board: 0, protocol: "DShot1200" }) && PT.frame.kind === "dshot" && PT.frame.value === 48 + Math.round(dutyT * 1999)
    && same(PT.frame.bits, fr.bits) && PT.frame.checksum === fr.checksum && near(PT.frame.frameUs, 16e3 / 1200, 1e-9) && PT.board.group === "AUX"
    && same(PT.facts.map((x) => x.key), KEYS_DSHOT) && fact(PT, "checksum").value === bin(fr.checksum, 4) && near(PT.frame.pwmUs, 1000 + dutyT * 1000, 1e-9),
  `value ${PT.frame.value}, ${PT.frame.bits.join("")}`);
const BASES = { range: "source", pulse: "assumed", period: "source", resolution: "source", escTakes: "source", duty: "sized", board: "assumed",
  fmu: "source", io: "source", sensors: "source", group: "derived", count: "drawn", module: "derived", signal: "source",
  rate: "source", frame: "source", highs: "source", value: "assumed", checksum: "derived" };
const wrongBasis = [...P.facts, ...PT.facts].filter((x) => x.basis !== BASES[x.key]);
check("every fact carries its basis: the command at hover and the board assumed, the duty sized, the group and checksum derived, the rest from sources",
  wrongBasis.length === 0 && /assumed: no ESC maker states its map/.test(fact(P, "pulse").how) && /assumed: no ESC maker states its map/.test(fact(PT, "value").how)
    && fact(P, "board").how === "the panel's choice: the sizing chooses none" && fact(P, "duty").value === dutyD.toFixed(3),
  wrongBasis.map((x) => `${x.key}:${x.basis}`).join(" ") || "");
check("the sources are named where the figures are: the driver at its pinned commit, the guides with the date read",
  E.PX4_COMMIT === "58453d9a20067aa6be057bc39ed757deeb9e71a3" && fact(PT, "frame").how.includes("PX4-Autopilot 58453d9 (2026-12-04, BSD-3-Clause)")
    && fact(PT, "rate").how.includes(E.SOURCES.apDshot) && fact(P, "range").how.includes(E.SOURCES.px4Cal) && fact(P, "period").how.includes(E.SOURCES.px4Act)
    && fact(P, "signal").how.includes("There is no setup that does not require signal ground to be connected!") && fact(P, "group").how.includes(E.SOURCES.px4Wiring) && fact(P, "group").how.includes(E.SOURCES.px4Act), "");
check("the ALPHA on the Cube Orange: its own 1100 to 1940 µs, quoted, the pulse 1100 + duty × 840",
  PA.frame.minUs === 1100 && PA.frame.maxUs === 1940 && PA.frame.from === "esc" && near(PA.frame.pulseUs, 1100 + A.result.hover.esc.duty * 840, 1e-9)
    && fact(PA, "range").how === "the ESC's own range, \"Throttle Pos. Range 1100-1940 us\"" && PA.board.label === "CubePilot (Hex/ProfiCNC) Cube Orange", fact(PA, "range").how);
check("eight motors and the CAN PMU on the Kakute: 8 of 8 on MAIN, the readings with nowhere to go said first in the notes",
  PK.board.group === "MAIN" && fact(PK, "count").value === "8 of 8" && fact(PK, "count").basis === "derived" && PK.wiring.module.ok === false
    && /^The power module reports over DroneCAN and this board has no CAN port/.test(PK.notes[0]) && same(PK.wiring.escBoards, [4, 4]), PK.notes[0]);
const K12 = { ...K, result: { ...K.result, rotors: 12 } }, P12 = E.electronicsPlan(K12, { board: 9 });
check("a design with more motors than the board has outputs (12 on the Kakute, the rotor count altered here) is told it cannot drive them all",
  fact(P12, "count").value === "12 needed, 8 there" && P12.notes.some((n) => /has 8 outputs where the motors' signals go, and the design has 12 motors: it cannot drive them all/.test(n))
    && !P.notes.some((n) => /cannot drive them all/.test(n)), fact(P12, "count").value);
const F = { ...D, selection: { ...D.selection, esc: ESCS.find((e) => e.id === "TM-FLAME-60A-12S") } }, PF = E.electronicsPlan(F);
check("an ESC that names no protocol (the FLAME, swapped in here): PWM drawn, the fact assumed and saying so",
  PF.settings.protocol === "PWM" && same(PF.protocols, [["PWM", "PWM (assumed)"]]) && fact(PF, "escTakes").value === "not published"
    && fact(PF, "escTakes").basis === "assumed" && /names no protocol; PWM is drawn \(assumed\)/.test(fact(PF, "escTakes").how), fact(PF, "escTakes").how);
const s1 = E.electronicsPlan(T, { board: 2, protocol: "DShot300" }), s2 = E.electronicsPlan(D, { board: 99, protocol: "DShot600" }), s3 = E.electronicsPlan(D, { board: "2" });
check("the settings: a protocol the ESC takes and a board in the list are kept; anything else falls back to the first board and the ESC's first choice",
  same(s1.settings, { board: 2, protocol: "DShot300" }) && near(s1.frame.frameUs, 16e3 / 300, 1e-9) && fact(s1, "count").value === "4 of 8"
    && same(s2.settings, { board: 0, protocol: "PWM" }) && same(s3.settings, { board: 0, protocol: "PWM" }) && same(E.ELEC_DEFAULTS, { board: 0, protocol: null }), "");
const U = makeDesign({ payloadKg: 40 }), PU = E.electronicsPlan(U);
check("a design that does not converge is not drawn, and says why", !U.result.status.startsWith("converged") && PU.ready === false && PU.kind === "unsized"
  && /drawn for a converged design/.test(PU.text), U.result.status);
check("the headline gives the command at hover, and for DShot the same command's PWM length beside it",
  P.headline === `Each of the 4 speed controllers takes its throttle as a PWM pulse: ${Math.round(1000 + dutyD * 1000).toLocaleString("en-US")} µs wide at the sized hover, once every 2,500 µs at PX4's default 400 Hz.`
    && PT.headline.startsWith(`Each of the 4 speed controllers takes its throttle as DShot1200: a 16-bit frame of 13.3 µs, value ${PT.frame.value} at the sized hover. The same command as a PWM pulse would last `)
    && PT.headline.endsWith(`${Math.round(PT.frame.pwmUs / PT.frame.frameUs)} times longer.`), PT.headline);
for (const x of [D, T, A, K]) for (let b = 0; b < 11; b++) for (const p of ["PWM", "DShot150", "DShot300", "DShot600", "DShot1200"]) E.electronicsPlan(x, { board: b, protocol: p });
check("analysis only: planning every board and every protocol leaves the four sizing results as they were",
  JSON.stringify([D.result, T.result, A.result, K.result]) === before, "");
const all = [D, T, A, K].flatMap((x) => FLIGHT_CONTROLLERS.map((_, b) => E.electronicsPlan(x, { board: b })));
check("every board with every design plans with no null, undefined or NaN in what it shows",
  all.length === 44 && all.every((x) => x.ready && ![x.headline, ...x.facts.flatMap((f) => [f.value, f.how]), ...x.notes, JSON.stringify(x.frame.labels), x.wiring.aria, x.wiring.senseLabel, x.board.fmu, String(x.board.io)]
    .some((s) => /\b(undefined|NaN|Infinity)\b|\?/.test(s) || (s !== "null" && /\bnull\b/.test(s)))), "");

/* ── 8. The panel ── */
console.log("\n8. The panel, rendered (the real FlightElectronicsView.jsx)");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-electronics-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { FlightElectronicsView } from ${abs("src/classes/drone/internals/FlightElectronicsView.jsx")};\n`
  + `export { applyTheme, PHC, SC } from ${abs("src/lib/theme.js")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (design, initial) => renderToStaticMarkup(React.createElement(MOD.FlightElectronicsView, { design, initial }));
const hD = render(D), hT = render(T), hK = render(K, { board: 9, protocol: "DShot300" }), hU = render(U);
check("the panel renders for each design with no null, undefined or NaN",
  [hD, hT, hK].every((h) => h.length > 8000 && !/\b(null|undefined|NaN|Infinity)\b/.test(text(h)) && !/="(null|undefined|NaN)"/.test(h)), `${hD.length} · ${hT.length} chars`);
check("the caveat comes first, then the headline, then the choices", hD.indexOf("data-fe-caveat") > 0 && hD.indexOf("data-fe-caveat") < hD.indexOf("data-fe-headline")
  && hD.indexOf("data-fe-headline") < hD.indexOf("data-fe-settings") && text(hD).includes(E.ELEC_CAVEAT) && text(hD).includes(P.headline) && text(hT).includes(PT.headline), "");
const chips = (h, label) => [...h.matchAll(new RegExp(`<button type="button" aria-pressed="(true|false)" data-fe-choice="${label}"[^>]*>([^<]*)</button>`, "g"))].map((x) => [x[1] === "true", x[2]]);
const bD = chips(hD, "Flight controller"), pT = chips(hT, "Throttle protocol"), pK = chips(hK, "Throttle protocol"), bK = chips(hK, "Flight controller");
check("a chip for each of the 11 boards and each protocol the ESC takes, the chosen one pressed; the initial choice is honoured",
  bD.length === 11 && bD.filter(([on]) => on).length === 1 && bD[0][0] && same(bD.map(([, n]) => n), P.boards.map(([, n]) => n))
    && same(pT.map(([, n]) => n), D4) && pT[4][0] && pK[2][0] && pK.filter(([on]) => on).length === 1 && bK[9][0] && /Kakute H7 V2/.test(text(hK)), "");
/* The signal wires: each leaves the board from the active group's tab and comes down to its own ESC, in order. */
const tab = (h) => { const m = h.match(/<g data-fe-tab="(\w+)" data-fe-active="yes"><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/); return m ? { k: m[1], x: +m[2], w: +m[3] } : null; };
const wires = (h) => [...h.matchAll(/<path data-fe-signal="(\d+)" d="M([\d.]+) [\d.]+ V[\d.]+ H([\d.]+) V250" fill="none" stroke="([^"]+)"/g)].map((x) => ({ i: +x[1], x0: +x[2], x1: +x[3], c: x[4] }));
const wiresOk = (h, n, group) => {
  const t = tab(h), w = wires(h);
  return t && t.k === group && w.length === n && w.every((s, i) => s.i === i + 1 && s.x0 > t.x && s.x0 < t.x + t.w && (!i || (s.x0 > w[i - 1].x0 && s.x1 > w[i - 1].x1)));
};
check("the PWM design: 4 signal wires out of MAIN; the DShot design: 4 out of AUX; the Kakute: 8 out of its one group",
  wiresOk(hD, 4, "MAIN") && wiresOk(hT, 4, "AUX") && wiresOk(hK, 8, "MAIN") && (hK.match(/data-fe-tab="/g) || []).length === 1 && (hD.match(/data-fe-tab="/g) || []).length === 2,
  `${tab(hD)?.k} ${wires(hD).length} · ${tab(hT)?.k} ${wires(hT).length} · ${tab(hK)?.k} ${wires(hK).length}`);
const escBoxes = (h) => [...h.matchAll(/data-fe-esc="\d+" data-fe-channels="(\d+)"/g)].map((x) => +x[1]);
check("the speed controllers as the ESC comes: four single XRotors, one Tekko 4in1, two on the eight-motor Kakute design; a motor each",
  same(escBoxes(hD), [1, 1, 1, 1]) && same(escBoxes(hT), [4]) && same(escBoxes(hK), [4, 4])
    && (hD.match(/data-fe-motor="/g) || []).length === 4 && (hK.match(/data-fe-motor="/g) || []).length === 8, "");
check("the readings: an analog line to the power port on the default design; on the Kakute the DroneCAN line in caution, saying it has no CAN port",
  /data-fe-sense="analog" data-fe-sense-ok="yes"/.test(hD) && /data-fe-sense="DroneCAN" data-fe-sense-ok="no"><path [^>]*stroke="#E8A020"/.test(hK) && /⚠ DroneCAN: no CAN port/.test(text(hK)), "");
/* The drawings' geometry, swept over every board, both output groups and 3 to 12 motors, on single ESCs (the
   default's XRotor, PWM only) and 4-in-1 boards (the Tekko, PWM and DShot600). Wires are 2 px wide, so two that come
   within 3 px read as one. A label's box is estimated wide (0.62 em a character), so a label close to a line counts
   as on it. */
const segsOf = (d) => {
  const out = []; let x = 0, y = 0;
  for (const [, c, a, b] of d.matchAll(/([MLHV])([-\d.]+)(?: ([-\d.]+))?/g)) {
    const nx = c === "V" ? x : +a, ny = c === "H" ? y : c === "V" ? +a : +b;
    if (c !== "M") out.push({ x0: Math.min(x, nx), x1: Math.max(x, nx), y0: Math.min(y, ny), y1: Math.max(y, ny) });
    x = nx; y = ny;
  }
  return out;
};
const meet = (s, t, g) => s.x0 - g <= t.x1 && t.x0 - g <= s.x1 && s.y0 - g <= t.y1 && t.y0 - g <= s.y1;
const svgOf = (h, attr) => { const i = h.indexOf(attr); return i < 0 ? "" : h.slice(h.lastIndexOf("<svg", i), h.indexOf("</svg>", i)); };
const unent = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const labelsOf = (svg) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([^<]*)<\/text>/g)]
  .map(([, x, y, fs, a, t]) => {
    const s = unent(t), wd = [...s].length * +fs * 0.62, x0 = a === "start" ? +x : a === "end" ? +x - wd : +x - wd / 2;
    return { t: s, x0, x1: x0 + wd, y0: +y - 0.78 * +fs, y1: +y + 0.22 * +fs };
  });
const rectsOf = (svg) => [...svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
  .map(([, x, y, w, hh]) => ({ x0: +x, y0: +y, x1: +x + +w, y1: +y + +hh }));
const over = (l, r) => l.x0 < r.x1 - 0.5 && r.x0 < l.x1 - 0.5 && l.y0 < r.y1 - 0.5 && r.y0 < l.y1 - 0.5;
const inside = (l, r) => l.x0 >= r.x0 - 0.5 && l.x1 <= r.x1 + 0.5 && l.y0 >= r.y0 - 0.5 && l.y1 <= r.y1 + 0.5;
const geo = { renders: 0, wires: new Set(), labels: new Set() };
for (const [base, prots] of [[D, ["PWM"]], [K, ["PWM", "DShot600"]]]) for (let n = 3; n <= 12; n++) for (let b = 0; b < FLIGHT_CONTROLLERS.length; b++) for (const protocol of prots) {
  const h = render({ ...base, result: { ...base.result, rotors: n } }, { board: b, protocol }), wv = svgOf(h, "data-fe-wiring"), tag = `${n} motors, board ${b}, ${protocol}`;
  geo.renders++;
  const ds = [...wv.matchAll(/<path data-fe-signal="\d+" d="([^"]+)"/g)].map((m) => m[1]), W8 = ds.map(segsOf);
  const sense = segsOf(wv.match(/<g data-fe-sense="[^"]*" data-fe-sense-ok="[^"]*"><path d="([^"]+)"/)?.[1] ?? "");
  const bus = segsOf(wv.match(/<path d="([^"]+)"[^>]*data-fe-bus=""/)?.[1] ?? "");
  const senseY = sense.find((s) => s.y0 === s.y1 && s.x1 > s.x0)?.y0 ?? NaN;
  if (W8.length !== n || !sense.length || !bus.length) geo.wires.add(`${tag}: ${W8.length} wires, ${sense.length} readings and ${bus.length} bus segments`);
  W8.forEach((w, i) => {
    const turn = +(ds[i].match(/^M[\d.]+ [\d.]+ V([\d.]+)/)?.[1] ?? NaN);
    if (!(turn >= senseY + 4 && turn <= 240)) geo.wires.add(`${tag}: wire ${i + 1} turns at ${turn}`);
    for (let j = i + 1; j < W8.length; j++) if (w.some((s) => W8[j].some((t) => meet(s, t, 3)))) geo.wires.add(`${tag}: wires ${i + 1} and ${j + 1} meet`);
    if (w.some((s) => [...sense, ...bus].some((t) => meet(s, t, 3)))) geo.wires.add(`${tag}: wire ${i + 1} meets the readings line or the bus`);
  });
  const fv = svgOf(h, 'data-fe-frame="'), wave = segsOf(fv.match(/<path d="([^"]+)"[^>]*data-fe-wave=""/)?.[1] ?? "");
  for (const [svg, lines] of [[wv, [...W8.flat(), ...sense, ...bus]], [fv, wave]]) {
    const L8 = labelsOf(svg), R8 = rectsOf(svg), nText = (svg.match(/<text /g) || []).length;
    if (!L8.length || L8.length !== nText || !lines.length) geo.labels.add(`${tag}: ${L8.length} of ${nText} labels read, ${lines.length} lines`);
    for (const l of L8) {
      if (lines.some((s) => meet(l, s, 1))) geo.labels.add(`${tag}: "${l.t}" on a line`);
      if (R8.some((r) => over(l, r) && !inside(l, r))) geo.labels.add(`${tag}: "${l.t}" across a box's edge`);
    }
  }
  for (const s of bus) if (rectsOf(wv).some((r) => s.x0 < r.x1 - 1 && r.x0 < s.x1 - 1 && s.y0 > r.y0 && s.y0 < r.y1)) geo.labels.add(`${tag}: the bus runs inside a box`);
}
const firsts = (set) => `${set.size} problems${set.size ? ": " + [...set].slice(0, 3).join("; ") : ""}`;
check("the wiring, swept over every board, both output groups and 3 to 12 motors (330 drawings): no two signal wires cross or come within 3 px, none comes within 3 px of the readings line or the bus, and each turns between the readings line and the ESCs",
  geo.renders === 330 && geo.wires.size === 0, firsts(geo.wires));
check("in the same 330, the wiring and the command drawn: no label sits on a wire, the readings line, the bus or the wave, none straddles a box's edge, and the bus runs only in the gaps between the boxes",
  geo.renders === 330 && geo.labels.size === 0, firsts(geo.labels));
/* The frame as drawn: the wave's high runs, read back from its path. */
const runs = (h) => {
  const d = h.match(/<path d="([^"]+)" fill="none" stroke="[^"]+" stroke-width="2" data-fe-wave=""/)?.[1] ?? "";
  const pts = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]), out = [];
  for (let i = 1; i < pts.length; i++) if (pts[i - 1][1] === 44 && pts[i][1] === 44) out.push([pts[i - 1][0], pts[i][0] - pts[i - 1][0]]);
  return out;
};
const rT = runs(hT), bw = 920 / 16, bitsT = [...hT.matchAll(/data-fe-bit="\d+" data-fe-bit-value="([01])"/g)].map((x) => +x[1]);
check("the frame drawn: 16 bits in order, each starting on its slot, a one high 75 % of its width and a zero 37.5 %, read back from the wave",
  same(bitsT, PT.frame.bits) && rT.length === 16 && rT.every(([x, w], i) => near(x, 40 + i * bw, 0.06) && near(w, (PT.frame.bits[i] ? 0.75 : 0.375) * bw, 0.11)),
  `${rT.length} runs · ${rT.slice(0, 3).map(([, w]) => w.toFixed(1)).join(" ")}`);
const fieldFills = (h) => [...h.matchAll(/<g data-fe-field="(\w+)"><rect [^>]*fill="([^"]+)"/g)].map((x) => [x[1], x[2]]);
const sigColour = (h) => wires(h)[0]?.c;
const DK = { f: [["throttle", "#FF8A5C"], ["telemetry", "#2ED8A7"], ["checksum", "#A78BFA"]], s: "#4FA8DA" };
const LT = { f: [["throttle", "#C2410C"], ["telemetry", "#0F766E"], ["checksum", "#6D28D9"]], s: "#0E5C8A" };
check("dark theme: the three fields orange, teal and violet, named on the drawing; the signal wires blue, a colour the fields do not use",
  same(fieldFills(hT), DK.f) && sigColour(hT) === DK.s && !DK.f.some(([, c]) => c === DK.s)
    && [`throttle value ${PT.frame.value}`, "telemetry 0", `checksum ${bin(PT.frame.checksum, 4)}`].every((s) => text(hT).includes(s)), JSON.stringify(fieldFills(hT)));
MOD.applyTheme(false);
let hTL;
try { hTL = render(T); } finally { MOD.applyTheme(true); }
check("light theme: the same fields and wires take the light theme's colours (the colours follow the theme)",
  same(fieldFills(hTL), LT.f) && sigColour(hTL) === LT.s, JSON.stringify(fieldFills(hTL)));
const sc = (h, k) => +(h.match(new RegExp(`data-fe-scale-${k}="([\\d.]+)"`))?.[1] ?? NaN);
check("on one time scale: the frame's bar is to the PWM pulse's as 13.3 µs is to the pulse's length",
  sc(hT, "pwm") >= 600 && near(sc(hT, "dshot"), sc(hT, "pwm") * PT.frame.frameUs / PT.frame.pwmUs, 0.051) && text(hT).includes(PT.frame.labels.pwm) && text(hT).includes(PT.frame.labels.dshot),
  `${sc(hT, "dshot")} of ${sc(hT, "pwm")}`);
const pulse = +(hD.match(/data-fe-pulse="([\d.]+)"/)?.[1] ?? NaN), rng = hD.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*data-fe-range=""/);
check("the PWM period drawn: the pulse as wide as its µs over the 2500 µs period, the range's band from 1000 to 2000 µs",
  near(pulse, 920 * P.frame.pulseUs / 2500, 0.051) && rng && near(+rng[1], 40 + 920 * 0.4, 0.051) && near(+rng[2], 920 * 0.4, 0.051) && /data-fe-frame="pwm"/.test(hD) && !/data-fe-frame="dshot"/.test(hD),
  `${pulse} px · ${rng?.[1]} ${rng?.[2]}`);
check("every fact is in its row with its value and basis, and every note is shown",
  [[P, hD], [PT, hT]].every(([p, h]) => p.facts.every((x) => h.includes(`data-fe-fact="${x.key}" data-fe-basis="${x.basis}"`) && text(h).includes(x.value))
    && p.notes.every((n) => text(h).includes(n))), "");
check("the wiring and the frame name themselves for a screen reader", hD.includes(`aria-label="${P.wiring.aria.replace(/'/g, "&#x27;")}"`)
  && hT.includes(`aria-label="${PT.frame.labels.aria}"`) && /role="group" aria-label="Flight controller"/.test(hD), "");
check("a design that does not converge shows only its notice", /data-fe-notice="unsized"/.test(hU) && !/data-fe-wiring/.test(hU) && text(hU).includes(PU.text), "");

/* ── 9. Source ── */
console.log("\n9. Source");
const plan = read("src/classes/drone/internals/electronics-plan.js"), view = read("src/classes/drone/internals/FlightElectronicsView.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((x) => x[1]);
const PLAN_OK = ["../../../data/drone-components.js", "./power-path-plan.js"];
const VIEW_OK = ["react", "../../../lib/theme.js", "../../../ui/tokens.js", "../../../ui/primitives.jsx", "./electronics-plan.js"];
check("the plan and the panel import only what they are allowed", same(imports(plan), PLAN_OK) && imports(view).every((x) => VIEW_OK.includes(x)),
  [...imports(plan), ...imports(view)].filter((x) => !PLAN_OK.includes(x) && !VIEW_OK.includes(x)).join(", ") || "all allowed");
check("the plan reads the design only through the power path's droneSized()", !/\bdesign\??\.[A-Za-z_]/.test(plan) && /droneSized\(design, "result", "status"\)/.test(plan)
  && /droneSized\(design, "selection", "esc"\)/.test(plan));
check("the panel works out no number: no toFixed, toLocaleString or fixed() in it", !/toFixed|toLocaleString|\bfixed\(/.test(view));
const sizingSrc = ["sizing.js", "design-state.js", "trade.js", "risk.js", "dynamics.js"].map((f) => read(`src/classes/drone/${f}`)).join("\n");
check("nothing in the sizing imports the view (analysis only)", !/internals\//.test(sizingSrc));
const bt = read("src/classes/drone/build-fly/BuildTab.jsx");
check("mounted once in the drone Build tab, right below the motor cut open, with the tab's one design",
  (bt.match(/<FlightElectronicsView /g) || []).length === 1
    && /<MotorInternalsView design=\{design\} \/><\/div>\r?\n\s*<div style=\{\{ marginTop: S\.md \}\}><FlightElectronicsView design=\{design\} \/><\/div>/.test(bt));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE FLIGHT ELECTRONICS GATE FAILED"); process.exit(1); }
console.log("DRONE FLIGHT ELECTRONICS GATE PASSED");
