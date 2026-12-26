/* =====================================================================
   DRONE IN DETAIL — Build it (CHG-099), analysis only
   =====================================================================
   The third view of the "Drone in detail" panel (drone Build tab): the
   sized drone put together one step at a time, each step saying what to
   do, its tools, what to watch and the guides it follows, while the 3D
   view brings that step's parts in. This gate holds it:

     1. THE ORDER on five designs the Build tab makes (the default quad,
        a quad on a 4-in-1 board, a hexa, a coaxial octo, two packs) and
        one with no payload: the frame first, the motors before their
        leads, the board's power leads before the top plate covers them,
        the pack on the top plate, the motor check with the propellers off
        and the propellers last; the unsized and mismatched designs get
        the notice.
     2. EVERY DRAWN PART is brought in by exactly one step, on the real 3D
        model (drone-parts.js buildDrone, in Node): every item of every
        group, the two plates by name; no step brings in a part the model
        does not draw.
     3. THE MOTORS: the numbers, places, directions and test order are the
        frame table's (ArduPilot's AP_MotorsMatrix.cpp, as drone-frames.js
        records it), recomputed here; the motor check turns each bell the
        way the table says seen from above, measured on the model's own
        bell, coaxial lower motors included.
     4. THE WORDS: the makers' text quoted as printed on both pages, the
        design's own figures in the page's units; the tools from the one
        list, the iron drawn exactly at the steps that use it; every step
        names its guides; nothing reads null, undefined or NaN.
     5. THE PANEL, THE SCENE AND THE SOURCE: the panel rendered in build
        mode on both pages; the scene draws the plan's steps (its own
        choices are drawing ones), keeps the drone together and solid,
        stands still for reduced motion; the plan reads only its listed
        fields and changes nothing; NOTICE names the guides.
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { Box3, Vector3 } from "three";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { buildDrone } from "../src/classes/drone/build-fly/drone-parts.js";
import { convertText, annotateText } from "../src/lib/units.js";
import * as B from "../src/classes/drone/detail/build-plan.js";
import { DETAIL_MODES } from "../src/classes/drone/detail/inside-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<style>[^<]*<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");

/* A design shaped as useDroneDesign() returns it (design-state.js), for any of its inputs. */
function makeDesign(over = {}) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId), motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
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
  return { v, built: { propeller, motor, esc, powerModule, cell, pack }, selection, declared, result, ok: !!result.status?.startsWith("converged") };
}
const frameOf = (c, t) => FRAMES.find((f) => f.frameClass === c && f.frameType === t);
const airframeOf = (d, frame) => buildAirframe({ frame, propellerDiameterM: d.built.propeller.diameterM, tipGapFraction: 0.10 });
const kitOf = (d) => ({ motor: d.built.motor, propeller: d.built.propeller, esc: d.built.esc, cell: d.built.cell, pack: d.built.pack, payloadKg: d.v.payloadKg });
const QUAD = frameOf("QUAD", "X"), HEXA = frameOf("HEXA", "X"), OCTO = frameOf("OCTAQUAD", "X");

/* ── 1. The order ── */
console.log("1. The order, on the designs the Build tab makes");
const D = makeDesign(), AF = airframeOf(D, QUAD), before = JSON.stringify(D.result);
const CASES = [
  ["default quad", D, QUAD], ["quad, 4-in-1 board", makeDesign({ escId: "HW-XROTOR-MICRO-40A-4IN1" }), QUAD], ["hexa", makeDesign({ rotors: 6 }), HEXA],
  ["coaxial octo", makeDesign({ rotors: 8 }), OCTO], ["two packs", makeDesign({ hoverEnduranceMin: 35, packOverhead: 0.22 }), QUAD],
  ["no payload", makeDesign({ payloadKg: 0 }), QUAD],
].map(([n, d, f]) => { const af = d.ok ? airframeOf(d, f) : null; return { n, d, af, si: af && B.buildPlan(d, af, "SI"), imp: af && B.buildPlan(d, af, "IMP") }; });
const ready = CASES.filter((c) => c.si?.ready && c.imp?.ready);
check("a plan for every case: the default quad, a 4-in-1 board, a hexa, a coaxial octo, two packs, no payload",
  ready.length === 6 && CASES[1].d.built.esc.model.includes("4-in-1") && CASES[3].af.isCoaxial && CASES[4].d.result.massBreakdown.packs === 2 && CASES[5].d.v.payloadKg === 0,
  ready.map((c) => `${c.n} ${c.si.count} steps`).join(", "));
const idx = (p, k) => p.steps.findIndex((s) => s.key === k);
const ORDER = [["base", "arms"], ["arms", "motors"], ["motors", "escs"], ["escs", "leads"], ["leads", "power"], ["power", "top"], ["top", "avionics"],
  ["avionics", "signal"], ["top", "pack"], ["pack", "spin"], ["signal", "spin"], ["gear", "spin"], ["spin", "props"]];
const orderRows = ready.map((c) => [c.n, ORDER.filter(([a, b]) => !(idx(c.si, a) >= 0 && idx(c.si, a) < idx(c.si, b)))]);
check("the frame first, the motors before their leads, the power leads before the top plate covers them, the pack on the top plate, the check before the propellers",
  orderRows.every(([, bad]) => bad.length === 0) && ready.every((c) => c.si.steps[0].key === "base"), orderRows.map(([n, b]) => `${n}: ${b.length ? b.map((x) => x.join(">")).join(" ") : "in order"}`).join(" · "));
check("the propellers are the last step, brought in by it alone, with the battery unplugged and only after the motor check",
  ready.every((c) => { const s = c.si.steps, last = s[s.length - 1]; return last.key === "props" && last.adds.length === 1 && last.adds[0].group === "props"
    && /unplug the battery/i.test(last.text) && last.flags.some(([k, t]) => k === "c" && /only after the motor check/.test(t) && /unplugged/.test(t)); }));
check("one motor check, the step before the propellers, with the propellers off and a caution that says so",
  ready.every((c) => { const s = c.si.steps, sp = s.filter((x) => x.spin); return sp.length === 1 && sp[0].key === "spin" && idx(c.si, "spin") === s.length - 2
    && /with the propellers off/i.test(sp[0].text) && sp[0].flags.some(([k, t]) => k === "c" && /propellers stay off/.test(t)); }));
{
  const sep = ready.filter((c) => !/4[\s-]?in[\s-]?1/i.test(c.d.built.esc.model)), four = ready.filter((c) => /4[\s-]?in[\s-]?1/i.test(c.d.built.esc.model));
  check("separate speed controllers: tied to the arms, their power leads soldered to the distribution board, a multimeter check before any battery, the board's unbooked mass said (N-214)",
    sep.length === 5 && sep.every((c) => { const s = c.si.steps, e = s[idx(c.si, "escs")], pw = s[idx(c.si, "power")];
      return /cable ties/.test(e.text) && pw.adds.some((a) => a.group === "pdb") && /red lead to a \+ pad and its black lead to a − pad/.test(pw.text)
        && pw.flags.some(([k, t]) => k === "c" && /multimeter/.test(t) && /no \+ pad is joined to any − pad/.test(t)) && pw.flags.some(([, t]) => /N-214, open/.test(t)); }));
  const f = four[0], fs = f?.si.steps ?? [];
  check("a 4-in-1 board: screwed into the stack, the motor leads soldered to its pads, its battery leads red to + and black to −, the multimeter check, and no distribution board",
    four.length === 1 && /in the stack between the plates/.test(fs[idx(f.si, "escs")].text) && /three pads on the board/.test(fs[idx(f.si, "leads")].text)
    && /red to \+ and black to −/.test(fs[idx(f.si, "power")].text) && fs[idx(f.si, "power")].flags.some(([k, t]) => k === "c" && /multimeter/.test(t))
    && fs.every((s) => !s.adds.some((a) => a.group === "pdb")) && idx(f.si, "pm") > 0, f ? fs.map((s) => s.key).join(" ") : "none");
}
{
  const two = CASES[4], none = CASES[5], pk = two.si.steps[idx(two.si, "pack")];
  check("two packs: the pack step straps both and says the view draws one; one pack: no such note",
    /Strap the 2 6S\dP packs/.test(pk.text) && pk.flags.some(([, t]) => /carries 2 packs; the view draws one/.test(t))
    && !CASES[0].si.steps[idx(CASES[0].si, "pack")].flags.some(([, t]) => /the view draws one/.test(t)), pk.text);
  check("no payload, no payload step; a payload, a step that fixes it", idx(none.si, "payload") === -1 && idx(CASES[0].si, "payload") > idx(CASES[0].si, "top"),
    `${none.si.count} steps without, ${CASES[0].si.count} with`);
}
{
  const nb = makeDesign({ payloadKg: 50 }), u = B.buildPlan(nb, AF, "SI"), m = B.buildPlan(D, null, "SI");
  check("an unsized design and a frame that does not match the sizing get the notice, not steps",
    !nb.ok && u.ready === false && u.kind === "unsized" && m.ready === false && m.kind === "no-airframe", `${u.kind}, ${m.kind}`);
}

/* ── 2. Every drawn part ── */
console.log("\n2. Every drawn part brought in by exactly one step, on the real 3D model");
const MODELS = ready.map((c) => { const dr = buildDrone(c.af, kitOf(c.d)); dr.group.updateMatrixWorld(true); return { ...c, dr }; });
const matching = (steps, it) => steps.filter((s) => s.adds.some((a) => a.group === it.userData.groupKey && (!a.name || a.name === it.name))).length;
const partRows = MODELS.map(({ n, dr, si }) => [n, dr.items.length, dr.items.filter((it) => matching(si.steps, it) !== 1).map((it) => `${it.userData.groupKey}/${it.name}`)]);
check("every item the model draws is brought in by exactly one step", partRows.every(([, k, bad]) => k > 10 && bad.length === 0),
  partRows.map(([n, k, bad]) => `${n} ${k} items${bad.length ? ` (${bad.join(", ")})` : ""}`).join(" · "));
check("stepOfItem finds that step for every item, and -1 for a part no step brings in",
  MODELS.every(({ dr, si }) => dr.items.every((it) => { const i = B.stepOfItem(si.steps, it.userData.groupKey, it.name); return i >= 0 && si.steps[i].adds.length > 0; }))
  && B.stepOfItem(CASES[0].si.steps, "no-such-group", "x") === -1);
const plates = MODELS[0].dr.items.filter((it) => it.userData.groupKey === "plates");
check("the two plates come in at their own steps by name: the bottom plate first, the top one after the power leads",
  plates.length === 2 && B.stepOfItem(CASES[0].si.steps, "plates", "bottom-plate") === 0
  && B.stepOfItem(CASES[0].si.steps, "plates", "top-plate") === idx(CASES[0].si, "top") && idx(CASES[0].si, "top") > idx(CASES[0].si, "power"),
  plates.map((p) => p.name).join(", "));
const extraRows = MODELS.map(({ n, dr, si }) => { const drawn = new Set(dr.items.map((it) => it.userData.groupKey));
  return [n, si.steps.flatMap((s) => s.adds.map((a) => a.group)).filter((g) => !drawn.has(g))]; });
check("no step brings in a part the model does not draw, and every group key is one the plan knows",
  extraRows.every(([, x]) => x.length === 0) && MODELS.every(({ dr }) => dr.groups.every((g) => B.BUILD_GROUPS.includes(g.key))), extraRows.map(([n, x]) => `${n}: ${x.join(",") || "none"}`).join(" · "));
check("the power module, which the model has no shape for, has a step of its own that says it is not drawn",
  ready.every((c) => { const s = c.si.steps[idx(c.si, "pm")]; return s && s.adds.length === 0 && s.flags.some(([, t]) => /Not drawn in the 3D view/.test(t)); }));

/* ── 3. The motors ── */
console.log("\n3. The motors: numbers, places, directions, test order and the turning bells");
const WORD = { 0: "front", 45: "front right", 90: "right", 135: "back right", 180: "back", "-45": "front left", "-90": "left", "-135": "back left", 30: "front right",
  "-150": "back left", 22.5: "22.5° right of the nose", "-157.5": "157.5° left of the nose", 200: "160° left of the nose" };
const wordBad = Object.entries(WORD).filter(([a, w]) => B.placeWord(Number(a)) !== w);
check("a motor's place in words from its angle: the eight sides within 18°, else the angle itself", wordBad.length === 0,
  wordBad.map(([a, w]) => `${a}: ${B.placeWord(Number(a))} (want ${w})`).join("; ") || `${Object.keys(WORD).length} angles`);
const motorRows = ready.map((c) => {
  const rs = [...c.af.rotors].sort((a, b) => a.motor - b.motor), s = c.si.steps;
  const list = rs.map((r) => `${r.motor} ${B.placeWord(r.angleDeg)}`), sig = s[idx(c.si, "signal")].text, sp = s[idx(c.si, "spin")].text, pr = s[idx(c.si, "props")].text;
  const ccw = B.andList(rs.filter((r) => r.rotation === "CCW").map((r) => r.motor)), cw = B.andList(rs.filter((r) => r.rotation === "CW").map((r) => r.motor));
  const test = B.andList([...rs].sort((a, b) => a.testingOrder - b.testingOrder).map((r) => r.motor));
  const ok = sig.includes(`its motor's number: ${B.andList(list)}.`) && sp.includes(`A to ${"ABCDEFGHIJKL"[rs.length - 1]}: here motors ${test}.`)
    && sp.includes(`motors ${ccw} must turn anticlockwise and ${cw} clockwise`) && pr.includes(`anticlockwise on motors ${ccw}`) && pr.includes(`clockwise on motors ${cw}`)
    && c.si.motorTags.length === rs.length && c.si.motorTags.every((t, i) => t.motor === rs[i].motor && t.text === `${rs[i].motor} · ${rs[i].rotation === "CCW" ? "anticlockwise" : "clockwise"}`);
  return [c.n, ok, test];
});
check("the signal leads, the motor test's order, the directions and the propellers are the frame table's, recomputed here; each motor's tag says its way of turning",
  motorRows.every(([, ok]) => ok), motorRows.map(([n, ok, t]) => `${n} ${ok ? "test " + t : "MISMATCH"}`).join(" · "));
check("the default quad, in full: 1 front right, 2 back left, 3 front left, 4 back right; A to D = 1, 4, 2, 3; 1 and 2 anticlockwise",
  CASES[0].si.steps[idx(CASES[0].si, "signal")].text.includes("1 front right, 2 back left, 3 front left and 4 back right")
  && CASES[0].si.steps[idx(CASES[0].si, "spin")].text.includes("A to D: here motors 1, 4, 2 and 3") && CASES[0].si.steps[idx(CASES[0].si, "spin")].text.includes("motors 1 and 2 must turn anticlockwise and 3 and 4 clockwise"));
check("a coaxial frame says the table gives no top or bottom and how the view draws them",
  CASES[3].si.steps[idx(CASES[3].si, "signal")].flags.some(([, t]) => /not which of the two is on top/.test(t)) && !CASES[0].si.steps[idx(CASES[0].si, "signal")].flags.some(([, t]) => /on top/.test(t)));
/* The bell as the scene turns it: SPIN_PART of each motor, turned by capSpinSign × a small angle, must move anticlockwise seen from above
   (+y) exactly for the table's CCW motors. Measured on the model's own geometry, so a wrong sign, a wrong flip or a wrong part shows. */
const spinRows = MODELS.map(({ n, af, dr }) => {
  const bad = [];
  let lower = 0;
  for (const it of dr.groups.find((g) => g.key === "motors").items) {
    const r = af.rotors.find((q) => q.motor === it.userData.motorNumber), cap = it.getObjectByName(B.SPIN_PART);
    if (!cap) { bad.push(`${r?.motor}: no ${B.SPIN_PART}`); continue; }
    const flipped = Math.abs(it.rotation.x) > 1; if (flipped) lower++;
    const axisW = cap.localToWorld(new Vector3(0, 0, 0)), rimL = new Vector3(0.01, 0, 0), p0 = cap.localToWorld(rimL.clone());
    const motorC = new Box3().setFromObject(it).getCenter(new Vector3());
    if (Math.hypot(axisW.x - motorC.x, axisW.z - motorC.z) > 1e-4) bad.push(`${r.motor}: off its axis`);
    cap.rotation.y += B.capSpinSign(r.rotation, flipped) * 0.05; cap.updateMatrixWorld(true);
    const p1 = cap.localToWorld(rimL.clone()); cap.rotation.y = 0; cap.updateMatrixWorld(true);
    const rr = p0.clone().sub(axisW), d = p1.clone().sub(p0), turnUp = rr.z * d.x - rr.x * d.z;   // (r × d)·ŷ: > 0 is anticlockwise seen from above
    if ((turnUp > 0) !== (r.rotation === "CCW")) bad.push(`${r.motor} ${r.rotation}${flipped ? " lower" : ""}`);
  }
  return [n, bad, lower];
});
check("in the motor check each bell turns as the table says seen from above, measured on the model's own bell, the coaxial lower motors (drawn upside down) included",
  spinRows.every(([, bad]) => bad.length === 0) && spinRows.find(([n]) => n === "coaxial octo")[2] === 4,
  spinRows.map(([n, bad, lo]) => `${n}${lo ? ` (${lo} lower)` : ""}: ${bad.join(", ") || "right"}`).join(" · "));

/* ── 4. The words ── */
console.log("\n4. The words: quotes as printed, figures in the page's units, tools, guides");
const allText = (p) => p.steps.flatMap((s) => [s.title, s.text, s.fromText, ...s.flags.map(([, t]) => t), ...s.toolNames]).concat(p.headings, p.toolsHeading, p.caveat);
check("nothing in any plan reads null, undefined, NaN or an unfilled {step}",
  ready.every((c) => [c.si, c.imp].every((p) => allText(p).every((t) => typeof t === "string" && t.length > 0 && !/\b(null|undefined|NaN|Infinity)\b|\{\w+\}/.test(t)))));
{
  const c = CASES[0], esc = c.d.built.esc, pm = c.d.built.powerModule, hole = c.d.built.motor.mounting_hole_pattern;
  const quoted = (p) => p.steps[idx(p, "leads")].flags.some(([, t]) => t.includes(esc.connectors)) && p.steps[idx(p, "pm")].flags.some(([, t]) => t.includes(pm.connectors))
    && p.steps[idx(p, "motors")].text.includes(`(${hole})`);
  check("the makers' text is quoted as printed on both pages: the speed controller's and the power module's connectors, the motor's hole pattern",
    esc.connectors && pm.connectors && hole && quoted(c.si) && quoted(c.imp), `"${hole}"`);
  const noCon = ESCS.find((e) => !e.connectors && e.continuous_current_a >= 40 && !/4[\s-]?in[\s-]?1/i.test(e.model));
  const dn = noCon && makeDesign({ escId: noCon.id }), pn = dn?.ok && B.buildPlan(dn, airframeOf(dn, QUAD), "SI");
  check("a part with no connector in the catalogue says so, and invents none", !!pn && pn.steps[idx(pn, "leads")].flags.some(([, t]) => t === `The parts catalogue records no connector for the ${noCon.model}.`),
    noCon ? noCon.model : "no such speed controller");
  const L = `${Math.round(c.af.armLengthM * 1000)} mm`, kg = `${c.d.v.payloadKg} kg`;
  const armSI = c.si.steps[idx(c.si, "arms")].text, armIMP = c.imp.steps[idx(c.imp, "arms")].text;
  const paySI = c.si.steps[idx(c.si, "payload")].text, payIMP = c.imp.steps[idx(c.imp, "payload")].text;
  check("the design's own figures in the page's units: the arm length and the payload, converted on the imperial page",
    armSI.includes(`sits ${L} from`) && armIMP.includes(`sits ${convertText(L, "IMP")} from`) && convertText(L, "IMP") !== L
    && paySI.includes(`the ${kg} payload`) && payIMP.includes(`the ${convertText(kg, "IMP")} payload`) && convertText(kg, "IMP") !== kg,
    `${L} → ${convertText(L, "IMP")}, ${kg} → ${convertText(kg, "IMP")}`);
  const pn2 = c.si.steps[idx(c.si, "props")].text;
  check("the propeller named as the app names it everywhere, its maker's inches quoted with the page's units beside them",
    pn2.includes(annotateText(`${c.d.built.propeller.label} ${c.d.built.propeller.family}`, "SI")) && /14 in \(360 mm\) x 7 in \(180 mm\) apce/.test(pn2)
    && /14 in x 7 in apce/.test(c.imp.steps[idx(c.imp, "props")].text), pn2.slice(0, 60));
}
check("each step's tools come from the one list, and the build's list is every tool a step uses, in the list's order",
  ready.every((c) => { const used = Object.keys(B.BUILD_TOOLS).filter((k) => c.si.steps.some((s) => s.tools.includes(k)));
    return c.si.steps.every((s) => s.tools.every((k) => B.BUILD_TOOLS[k]) && s.toolNames.join("|") === s.tools.map((k) => B.BUILD_TOOLS[k]).join("|"))
      && c.si.tools.map((t) => t.key).join() === used.join() && c.si.toolsHeading === `Every tool the build needs (${used.length})`; }),
  CASES[0].si.toolsHeading);
check("the iron is drawn exactly at the steps that use it, and the multimeter wherever + and − must be checked apart",
  ready.every((c) => c.si.steps.every((s) => s.solder === s.tools.includes("iron") && (s.flags.some(([, t]) => /multimeter/.test(t)) === s.tools.includes("meter")))),
  CASES[0].si.steps.filter((s) => s.solder).map((s) => s.key).join(", "));
check("every step names at least one guide, each from the one list, and says which in its From line",
  ready.every((c) => c.si.steps.every((s) => s.from.length > 0 && s.from.every((k) => B.BUILD_SOURCES[k]) && s.fromText === `From ${s.from.map((k) => B.BUILD_SOURCES[k]).join("; ")}.`)));
check("the step that joins the motor leads points at the motor check by its number", ready.every((c) => c.si.steps[idx(c.si, "leads")].text.includes(`step ${idx(c.si, "spin") + 1} checks`)));
check("the headings count the steps; the motor check turns slowly enough not to strobe (six windows repeat every 60°)",
  ready.every((c) => c.si.headings.length === c.si.count && c.si.headings.every((h, i) => h === `Step ${i + 1} of ${c.si.count}`))
  && B.BUILD_TIMING.bringInS > 0 && B.BUILD_TIMING.holdS > 0 && (360 * B.BUILD_TIMING.spinRevS) / 30 < 15,
  `the bell turns ${(360 * B.BUILD_TIMING.spinRevS) / 30}° a frame at 30 frames a second, under half its windows' 60° repeat`);

/* ── 5. The panel, the scene and the source ── */
console.log("\n5. The panel rendered in build mode, the scene and the source");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-build-"));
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
const render = (design, airframe, sys, initialMode = "build") => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.DroneDetailPanel, { design, airframe, kit: {}, dark: false, initialMode }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
const si = render(D, AF, "SI"), imp = render(D, AF, "IMP"), P0 = CASES[0].si, I0 = CASES[0].imp;
check("the panel renders in build mode on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 3000
  && ![si.txt, imp.txt].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
const first = (r, p) => { const s = p.steps[0]; return [p.headings[0], s.title, s.text, s.fromText, ...s.flags.map(([, t]) => t), ...s.toolNames, p.toolsHeading, p.caveat,
  ...p.steps.map((x) => x.title), ...p.tools.map((t) => t.name)].filter((x) => !r.txt.includes(x)); };
check("step 1 as planned on both pages: its heading, title, text, notes, tools and guides, every step's title in the list, every tool, the caveat",
  first(si, P0).length === 0 && first(imp, I0).length === 0, [...first(si, P0), ...first(imp, I0)].slice(0, 3).join(" | ") || `${P0.count} steps listed`);
const KIND_WORD = { w: "Warning.", c: "Caution.", i: "Note.", g: "Meets it." };
const flagHtml = [...si.html.matchAll(/data-dd-flag="([a-z])"[^>]*><b>([^<]*)<\/b>/g)].map((m) => [m[1], m[2]]);
check("each flag says its kind in a word, not by colour alone", flagHtml.length === P0.steps[0].flags.length && flagHtml.every(([k, w]) => w === KIND_WORD[k]),
  flagHtml.map(([k, w]) => `${k} ${w}`).join(", "));
const scrub = (si.html.match(/<input[^>]*data-dd-scrub=""[^>]*>/) ?? [""])[0];
check("four views in the switch in the user's order, Build it selected; Back off at step 1, Play off, the scrub 1 to N at 1, the list marks the step",
  DETAIL_MODES.map(([k]) => k).join() === "inside,flight,build,load" && /data-dd-mode="inside" aria-selected="false"/.test(si.html) && /data-dd-mode="build" aria-selected="true"/.test(si.html)
  && /<button[^>]*data-dd-back=""[^>]*disabled=""/.test(si.html) && /data-dd-play="off" aria-pressed="false"/.test(si.html)
  && scrub.includes('min="1"') && scrub.includes(`max="${P0.count}"`) && scrub.includes('value="1"')
  && (si.html.match(/aria-current="step"/g) || []).length === 1 && /data-dd-step="now" aria-current="step"/.test(si.html) && (si.html.match(/data-dd-step="next"/g) || []).length === P0.count - 1,
  `scrub ${scrub.length ? "1 to " + P0.count : "missing"}`);
{
  const ins = render(D, AF, "SI", "inside"), nb = render(makeDesign({ payloadKg: 50 }), AF, "SI");
  check("See inside is as it was (no build step in it); an unsized design gets the notice in this view too",
    !ins.err && ins.html.includes("data-dd-row") && !ins.html.includes("data-dd-build") && !nb.err && nb.html.includes('data-dd-notice="unsized"'), ins.err ?? nb.err ?? "");
}
const plan = read("src/classes/drone/detail/build-plan.js"), scene = read("src/classes/drone/detail/inside-scene.js"), panel = read("src/classes/drone/detail/DroneDetailPanel.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
const ALLOW = ["../../../lib/units.js", "../build-fly/build-steps.js"];
check("the plan imports only the unit helpers and the guided steps' 4-in-1 test", imports(plan).every((x) => ALLOW.includes(x)) && imports(plan).length === 2,
  imports(plan).join(", "));
check("the scene draws the plan's steps: it finds each part's step, the bell and its turn through the plan, and names no part of the model itself",
  /import \{ stepOfItem, capSpinSign, SPIN_PART, BUILD_TIMING \} from "\.\/build-plan\.js";/.test(scene) && /stepOfItem\(build\.steps, p\.it\.userData\.groupKey, p\.it\.name\)/.test(scene)
  && /getObjectByName\(SPIN_PART\)/.test(scene) && /capSpinSign\(r\.rotation, /.test(scene) && !/"bell"|"bell-cap"|"motor-base"|"top-plate"|"bottom-plate"/.test(scene));
check("in Build it the drone is together and solid, the names are off, a tap picks nothing, and reduced motion places everything at once and turns nothing",
  /const apart = \(\) => \(flow \|\| build \|\| load \? 0 : pullApart\), through = \(\) => \(flow \|\| build \|\| load \? 0 : seeThrough\);/.test(scene)
  && /o\.visible = namesOn && !flow && !build && !load;/.test(scene) && /if \(flow \|\| build \|\| load \|\| !down/.test(scene)
  && /const st = steps\[buildStep\], moving = animate && !still;/.test(scene) && /if \(still \|\| dt <= 0\) return;\n\s+if \(spinOn\)/.test(scene));
check("a part is shown exactly when its step has come, at its own place once in",
  /p\.it\.visible = p\.step >= 0 && p\.step <= buildStep;/.test(scene) && /q\.p\.it\.position\.copy\(q\.p\.home\)\.addScaledVector\(q\.from, 1 - e\)/.test(scene));
check("the panel hands the scene the plan's steps and plays each for its bring-in plus its hold, stopping at the last",
  /buildPlan\(design, airframe, system\)/.test(panel) && /setBuild\(build \?\? null\)/.test(panel) && /setBuildStep\(buildStep\)/.test(panel)
  && /1000 \* \(BUILD_TIMING\.bringInS \+ BUILD_TIMING\.holdS\)/.test(panel) && /if \(at >= bp\.count - 1\) \{ setPlaying\(false\)/.test(panel));
{
  const seen = new Set();
  const watch = (obj, path) => new Proxy(obj, { get(t, k) {
    if (typeof k === "string") seen.add(path ? `${path}.${k}` : k);
    const x = t[k];
    return !path && x && typeof x === "object" ? watch(x, k) : x;
  } });
  B.buildPlan(watch(makeDesign(), ""), AF, "SI");
  const outside = [...seen].filter((k) => { const [part, key] = k.split("."); return !(key ? B.BUILD_FIELDS[part]?.includes(key) : B.BUILD_FIELDS[part]); });
  let threw = false; try { B.buildField(D, "result", "massKg"); } catch { threw = true; }
  check("the plan reads only its listed fields of the design, and refuses any other", seen.size > 5 && outside.length === 0 && threw, outside.join(", ") || `${seen.size} reads`);
}
check("analysis only: planning on both pages leaves the sizing result as it was", JSON.stringify(D.result) === before);
const npart = read("NOTICE").replace(/\r\n/g, "\n").split(/\n-{20,}\n/).find((x) => /^DRONE IN DETAIL · BUILD IT/.test(x)) ?? "";
const nflat = npart.replace(/\s+/g, " ");
check("NOTICE names the guides the steps follow, the PX4 guide's licence, the file that uses them, and that nothing of them is reproduced",
  ["Archived: DJI F330 FlameWheel QuadCopter Assembly", "Connect ESCs and Motors", "Actuator Configuration and Testing", "Mounting the Flight Controller",
   "Mounting a Compass (or GNSS/Compass)", "CC BY 4.0", "Duckiedrone Operation Manual", "src/classes/drone/detail/build-plan.js",
   "No text, figure or table of these pages is reproduced"].every((w) => nflat.includes(w))
  && Object.values(B.BUILD_SOURCES).filter((s) => /wiki|User Guide|Manual/.test(s)).every((s) => (s.match(/"[^"]+"/g) ?? []).every((q) => nflat.includes(q))), `${npart.length} characters`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE BUILD GUIDE GATE FAILED"); process.exit(1); }
console.log("DRONE BUILD GUIDE GATE PASSED");
