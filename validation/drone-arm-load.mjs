/* =====================================================================
   DRONE IN DETAIL — Load a part (CHG-100), analysis only
   =====================================================================
   The fourth view of the "Drone in detail" panel (drone Build tab): the
   arm motor 1 sits on, as a carbon tube held at the centre plates' edge,
   in a hover, a full-throttle climb or a hard landing; its stress on both
   faces against ACP Composites' comparison figures for the nearest of
   its listed tubes, 14 CFR 27.303's factor of 1.5, the bend and the weak
   point. This gate holds it:

     1. THE FIGURES: ACP's strengths, moduli, density and the 13 in drop
        in SI by the app's own unit factors, checked against NIST SP 811's
        exact factors; the nearest listed tube, its section against a
        numeric ring sum, the thinnest wall ACP's tolerances allow.
     2. THE ARM AS DRAWN, measured on the real 3D model (drone-parts.js
        buildDrone, in Node) on a quad, a quad on a 4-in-1 board, a hexa
        and a coaxial octo: the tube's radius and start, the plates' edge
        along the arm, the speed controller's place, motor 1 at the end
        of the arm the scene picks, and which side of the tube faces
        clockwise seen from above.
     3. THE STATICS: the bending at the plate edge recomputed as r x F in
        3D from the model's own part positions and the sizer's own masses
        and thrusts; the bend and the stress from the closed forms checked
        against each other by numeric second differences, and the motor
        end's move against the textbook cantilever.
     4. THE CASES: the landing's load factor 1 + drop / give, the climb's
        the sizer's available thrust to weight, the hover's 1; two rotors
        and two motors' masses on the coaxial arm and their turning
        reactions cancelling; no speed controller on the arm with a 4-in-1
        board; the factor's 1.5 boundary and the thin-wall caution; the
        squeezed face named from the bend, sideways included.
     5. THE PAGE: the panel rendered in this view on both pages, the
        figures in each page's units, every read and note shown, each flag
        saying its kind in a word; the plan reads only its listed fields
        and changes no sizing; the scene draws the plan's beam and holds
        no formula; the NOTICE names the sources.
   ===================================================================== */
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { Vector3 } from "three";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { staticShaftPowerW } from "../src/classes/drone/rotor.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { buildDrone } from "../src/classes/drone/build-fly/drone-parts.js";
import { DETAIL_MODES } from "../src/classes/drone/detail/inside-plan.js";
import * as LP from "../src/classes/drone/detail/load-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<style>[^<]*<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const num = (s) => Number(String(s).replace(/,/g, "").match(/-?[\d.]+/)?.[0]);

/* NIST SP 811 (2008) appendix B, exact: 1 in = 0.0254 m; 1 lbf = 4.448 221 615 260 5 N; 1 psi = 6 894.757 293 168 Pa. */
const IN = 0.0254, LBF = 4.4482216152605, PSI = 6894.757293168361, G0 = 9.80665;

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
const D = makeDesign(), AF = airframeOf(D, QUAD), before = JSON.stringify(D.result);
const CASES = [["quad", D, QUAD], ["quad on a 4-in-1 board", makeDesign({ escId: "HW-XROTOR-MICRO-40A-4IN1" }), QUAD], ["hexa", makeDesign({ rotors: 6 }), HEXA],
  ["coaxial octo", makeDesign({ rotors: 8 }), OCTO]].map(([n, d, f]) => ({ n, d, f, af: d.ok ? airframeOf(d, f) : null }));

/* ── 1. The figures ── */
console.log("1. ACP's figures, the drop and the tube");
const S = LP.ACP_SI;
check("ACP's strengths and moduli in pascals by the app's unit factor (1 ksi = 6.894 757 293 168 MPa, NIST SP 811), its density in kg/m³, the 13 in drop in metres",
  near(S.tensilePa, 275e3 * PSI, 1e-12) && near(S.compressivePa, 132e3 * PSI, 1e-12) && near(S.tensileModulusPa, 17e6 * PSI, 1e-12)
  && near(S.compressiveModulusPa, 14.5e6 * PSI, 1e-12) && S.densityKgM3 === 1520 && near(S.dropM, 13 * IN, 1e-12),
  `${(S.tensilePa / 1e6).toFixed(1)} / ${(S.compressivePa / 1e6).toFixed(1)} MPa, drop ${(S.dropM * 1000).toFixed(1)} mm`);
check("the datasheet's figures as the plan holds them: 275 and 132 ksi, 17 and 14.5 msi, 1.52 g/cm³, ±0.015 in outside and ±0.010 in inside, 13 sizes; Part 27's 1.5, 13 in and two thirds",
  LP.ACP_TUBE.tensileKsi === 275 && LP.ACP_TUBE.compressiveKsi === 132 && LP.ACP_TUBE.tensileModulusMsi === 17 && LP.ACP_TUBE.compressiveModulusMsi === 14.5
  && LP.ACP_TUBE.densityGcm3 === 1.52 && LP.ACP_TUBE.odToleranceIn === 0.015 && LP.ACP_TUBE.idToleranceIn === 0.010 && LP.ACP_TUBE.sizesIn.length === 13
  && LP.ACP_TUBE.sizesIn.every(([i, o], k, a) => o > i && (k === 0 || o > a[k - 1][1])) && LP.PART27.factorOfSafety === 1.5 && LP.PART27.dropIn === 13
  && Math.abs(LP.PART27.rotorLiftMax - 2 / 3) < 1e-15);
/* The second moment and area of a ring by a numeric sum over a polar grid: no closed form. */
const ringSum = (od, id) => {
  const NR = 400, NT = 720, r0 = id / 2, r1 = od / 2, dr = (r1 - r0) / NR, dt = (2 * Math.PI) / NT;
  let I = 0, A = 0;
  for (let i = 0; i < NR; i++) { const r = r0 + (i + 0.5) * dr; for (let j = 0; j < NT; j++) { const y = r * Math.cos((j + 0.5) * dt), dA = r * dr * dt; I += y * y * dA; A += dA; } }
  return { I, A };
};
{
  const bad = [];
  for (const od of [0.0080, 0.0150, 0.0196, 0.0300, 0.0400]) {
    const t = LP.acpTube(od), best = LP.ACP_TUBE.sizesIn.map(([i, o]) => [i, o, Math.abs(o * IN - od)]).sort((a, b) => a[2] - b[2])[0];
    const rs = ringSum(t.odIn * IN, t.idIn * IN), rt = ringSum((t.odIn - 0.015) * IN, (t.idIn + 0.010) * IN);
    if (t.odIn !== best[1] || t.idIn !== best[0]) bad.push(`${od}: picked ${t.odIn}, nearest ${best[1]}`);
    if (!near(t.nominal.I, rs.I, 1e-5) || !near(t.nominal.A, rs.A, 1e-5) || t.nominal.c !== (t.odIn * IN) / 2) bad.push(`${od}: section`);
    if (!near(t.thinnest.I, rt.I, 1e-5) || !near(t.thinnest.A, rt.A, 1e-5)) bad.push(`${od}: thinnest wall`);
  }
  const q = LP.acpTube(2 * LP.drawnArm(AF).tubeRM);
  check("the nearest listed tube to the drawn one, its section against a numeric ring sum, and the thinnest wall at outside −0.015 in, inside +0.010 in",
    bad.length === 0 && q.odIn === 0.814 && q.idIn === 0.750, bad.join("; ") || `quad: ${q.idIn} × ${q.odIn} in, thin/nominal I ${(q.thinnest.I / q.nominal.I).toFixed(3)}`);
}

/* ── 2. The arm as drawn ── */
console.log("\n2. The arm as the 3D model draws it");
const MODELS = CASES.filter((c) => c.af).map((c) => { const dr = buildDrone(c.af, kitOf(c.d)); dr.group.updateMatrixWorld(true); return { ...c, dr }; });
const items = (dr, key) => dr.groups.find((g) => g.key === key)?.items ?? [];
const gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const armOf = (m, phi) => items(m.dr, "arms").reduce((a, b) => (gap(b.rotation.y, Math.PI / 2 - phi) < gap(a.rotation.y, Math.PI / 2 - phi) ? b : a));
const worldOf = (o, v = new Vector3()) => o.localToWorld(v.clone());
const flat = (v) => new Vector3(v.x, 0, v.z);
check("four models built: a quad, a quad on a 4-in-1 board, a hexa and a coaxial octo", MODELS.length === 4 && MODELS[3].af.isCoaxial
  && /4[\s-]?in[\s-]?1/i.test(MODELS[1].d.built.esc.model), MODELS.map((m) => m.n).join(", "));
const armRows = MODELS.map((m) => {
  const a = LP.drawnArm(m.af), one = LP.armOfMotorOne(m.af), arm = armOf(m, one.phi), tube = arm.getObjectByName(LP.LOAD_PARTS.tube), bad = [];
  if (!tube) return [m.n, ["no tube"]];
  const g = tube.geometry.parameters, o = worldOf(arm), dir = flat(worldOf(arm, new Vector3(1, 0, 0)).sub(o)).normalize();
  if (Math.abs(g.radiusTop - a.tubeRM) > 1e-12 || Math.abs(g.radiusBottom - a.tubeRM) > 1e-12) bad.push("tube radius");
  if (Math.abs(tube.position.x - g.height / 2 - LP.DRAWN_ARM.tubeStartPerBodyRadius * m.af.bodyRadiusM) > 1e-9) bad.push("tube start");
  /* The plates' outline along the arm: the furthest vertex of the bottom plate in the arm's direction, less its 0.35 mm bevel. */
  const plate = m.dr.group.getObjectByName("bottom-plate"), pos = plate.geometry.attributes.position, v = new Vector3();
  let edge = -Infinity;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); plate.localToWorld(v); edge = Math.max(edge, flat(v).sub(flat(o)).dot(dir)); }
  if (Math.abs(edge - 0.00035 - a.clampM) > 5e-5) bad.push(`plate edge ${(edge * 1000).toFixed(2)} vs ${(a.clampM * 1000).toFixed(2)} mm`);
  /* Motor 1 at the end of the arm the scene picks, and the other motors of that arm on it too. */
  for (const r of one.rotors) {
    const mo = items(m.dr, "motors").find((it) => it.userData.motorNumber === r.motor), p = flat(worldOf(mo)).sub(flat(o));
    if (!mo || Math.abs(p.dot(dir) - a.tipM) > 1e-9 || p.clone().addScaledVector(dir, -p.dot(dir)).length() > 1e-9) bad.push(`motor ${r.motor} off the arm`);
  }
  if (one.rotors[0].motor !== 1 || m.af.rotors.filter((r) => Math.hypot(r.x - one.rotors[0].x, r.y - one.rotors[0].y) < 1e-6).length !== one.rotors.length) bad.push("rotors on the arm");
  /* The separate speed controller's body at its drawn place on this arm. */
  const four = /4[\s-]?in[\s-]?1/i.test(m.d.built.esc.model), esc = items(m.dr, "escs").find((it) => gap(it.rotation.y, arm.rotation.y) < 1e-3);
  if (!four) {
    const body = esc?.getObjectByName("esc-body"), p = body && flat(worldOf(body)).sub(flat(o));
    if (!p || Math.abs(p.dot(dir) - a.escM) > 1e-9) bad.push("speed controller place");
  } else if (esc && items(m.dr, "escs").length !== 1) bad.push("4-in-1 drawn on the arm");
  /* The arm's own +z, seen from above, points clockwise from the arm: (x, z) turned about −y. */
  const side = flat(worldOf(arm, new Vector3(0, 0, 1)).sub(o)).normalize();
  if (side.distanceTo(new Vector3(-dir.z, 0, dir.x)) > 1e-9) bad.push("+z is not the clockwise side");
  return [m.n, bad, (edge * 1000).toFixed(1)];
});
check("the drawn arm as the plan reads it, on all four models: tube radius and start, the plates' edge along the arm, motor 1 (and the coaxial pair) at the end of the arm the scene picks, the speed controller's place",
  armRows.every(([, b]) => b.length === 0), armRows.map(([n, b, e]) => `${n}: ${b.length ? b.join(", ") : `edge ${e} mm`}`).join(" · "));
check("the arm's place in words from motor 1's angle: front-right on the quad X, right on the hexa X",
  LP.armOfMotorOne(AF).words === "front-right" && LP.armOfMotorOne(MODELS[2].af).words === "right" && LP.armOfMotorOne(MODELS[3].af).rotors.map((r) => r.motor).join() === "1,6",
  CASES.filter((c) => c.af).map((c) => `${c.n}: ${LP.armOfMotorOne(c.af).words}`).join(", "));

/* ── 3. The statics ── */
console.log("\n3. Statics, bend and stress");
/* Everything from the model and the sizer, nothing from the plan but the plate edge (held in 2): forces on the arm's parts in
   3D, world axes (y up), moments about the plate edge on the arm's axis. */
function staticsOf(m, caseKey, giveMm) {
  const d = m.d, R = d.result, u = R.massBreakdown.perUnit, one = LP.armOfMotorOne(m.af), k = one.rotors.length;
  const arm = armOf(m, one.phi), o = worldOf(arm), dir = flat(worldOf(arm, new Vector3(1, 0, 0)).sub(o)).normalize();
  const a = LP.drawnArm(m.af), root = o.clone().addScaledVector(dir, a.clampM);
  const n = caseKey === "landing" ? 1 + (13 * IN) / (giveMm / 1000) : caseKey === "climb" ? R.thrustToWeight.available : 1;
  const T = caseKey === "landing" ? 0 : caseKey === "climb" ? R.thrustToWeight.maxThrustPerRotorN : R.hover.thrustPerRotorN;
  const Q = caseKey === "landing" ? 0 : caseKey === "climb"
    ? staticShaftPowerW(d.selection.propeller, R.thrustToWeight.atRpm, R.rho).powerW / (R.thrustToWeight.atRpm * Math.PI / 30)
    : R.hover.shaftPowerW / (R.hover.rpm * Math.PI / 30);
  const M = new Vector3(), add = (p, Fy) => M.add(p.clone().sub(root).cross(new Vector3(0, Fy, 0)));
  for (const r of one.rotors) {
    const mo = items(m.dr, "motors").find((it) => it.userData.motorNumber === r.motor), p = worldOf(mo);
    add(p, T); add(p, -n * (u.motorKg + u.propellerKg) * G0);
    /* A propeller turning anticlockwise seen from above spins about +y; the motor pushes the arm the other way. */
    M.add(new Vector3(0, r.rotation === "CCW" ? -Q : Q, 0));
  }
  const four = /4[\s-]?in[\s-]?1/i.test(d.built.esc.model);
  if (!four) { const esc = items(m.dr, "escs").find((it) => gap(it.rotation.y, arm.rotation.y) < 1e-3); add(worldOf(esc.getObjectByName("esc-body")), -n * k * u.escKg * G0); }
  const tube = LP.acpTube(2 * a.tubeRM), rs = ringSum(tube.odIn * IN, tube.idIn * IN), NS = 400, ds = (a.tipM - a.clampM) / NS;
  for (let i = 0; i < NS; i++) add(o.clone().addScaledVector(dir, a.clampM + (i + 0.5) * ds), -n * 1520 * rs.A * G0 * ds);
  return { M, dir, n, k, T, Q, rs, sigma: (M.length() * tube.odIn * IN / 2) / rs.I };
}
{
  const rows = [];
  for (const m of MODELS) for (const [c, g] of [["hover", 10], ["climb", 10], ["landing", 10], ["landing", 3]]) {
    const r = LP.armLoad(m.d, m.af, c, g), s = staticsOf(m, c, g);
    rows.push([`${m.n} ${c}${c === "landing" ? ` ${g} mm` : ""}`, near(r.rootMomentNm, s.M.length(), 2e-4) && Math.abs(s.M.dot(s.dir)) < 1e-9 * s.M.length() + 1e-12
      && near(r.peakPa, s.sigma, 2e-4) && near(r.factorCompression, S.compressivePa / s.sigma, 2e-4), `${r.rootMomentNm.toFixed(3)} vs ${s.M.length().toFixed(3)} N·m`]);
  }
  check("the bending at the plate edge, the peak stress and the factor: r × F in 3D from the model's part positions and the sizer's masses, thrusts and shaft power, 16 cases, no twist",
    rows.every(([, ok]) => ok), rows.filter(([, ok]) => !ok).map(([n, , t]) => `${n}: ${t}`).join("; ") || rows.slice(0, 4).map(([n, , t]) => `${n} ${t}`).join(" · "));
}
{
  const bad = [];
  for (const m of MODELS) for (const c of ["hover", "climb", "landing"]) {
    const r = LP.armLoad(m.d, m.af, c, 10), sc = r.sc, E = sc.EI / sc.I, h = 2e-4;
    if (!near(E, S.compressiveModulusPa, 1e-12)) bad.push(`${m.n} ${c}: modulus`);
    for (const f of [0.05, 0.3, 0.55, 0.8, 0.97]) {
      const x = sc.clampM + f * sc.spanM, p0 = LP.beamAt(sc, x - h), p1 = LP.beamAt(sc, x), p2 = LP.beamAt(sc, x + h);
      const kY = (p0.y - 2 * p1.y + p2.y) / (h * h), kZ = (p0.z - 2 * p1.z + p2.z) / (h * h);
      if (!near(p1.top, -E * sc.c * kY, 3e-4) || Math.abs(p1.side - -E * sc.c * kZ) > 3e-4 * Math.hypot(p1.top, p1.side) + 1) bad.push(`${m.n} ${c} at ${f}`);
    }
    const held = LP.beamAt(sc, sc.clampM - 0.01), e0 = LP.beamAt(sc, sc.clampM + 1e-6);
    if (!held.held || held.y !== 0 || held.top !== 0 || Math.abs(e0.y) > 1e-9 * Math.abs(r.tipY) + 1e-15) bad.push(`${m.n} ${c}: not held`);
    /* The textbook cantilever at the free end: F a²(3s − a)/6EI per point load, q s⁴/8EI for the spread weight, −C s²/2EI sideways. */
    const s = sc.spanM, EI = sc.EI;
    const tip = sc.loads.reduce((t, { F, a }) => t + (F * a * a * (3 * s - a)) / (6 * EI), 0) + (sc.wNm * s ** 4) / (8 * EI);
    if (!near(r.tipY, tip, 1e-9) || !near(r.tipZ, (-sc.Cy * s * s) / (2 * EI), 1e-9) && Math.abs(sc.Cy) > 0) bad.push(`${m.n} ${c}: motor end`);
    const past = LP.beamAt(sc, r.arm.tipM + 0.01);
    if (past.top !== 0 || past.side !== 0 || !(Math.abs(past.y) >= Math.abs(r.tipY))) bad.push(`${m.n} ${c}: past the motor`);
  }
  check("the bend and the stress agree: the stress on the top and the side fibre is −E c times the bend's curvature (numeric second differences), the tube is held at the plate edge, and the motor end moves as the textbook cantilever",
    bad.length === 0, bad.slice(0, 4).join("; ") || "12 cases, 5 points each");
}

/* ── 4. The cases ── */
console.log("\n4. The cases");
{
  const land = [3, 10, 25, 50].map((g) => [g, LP.armLoad(D, AF, "landing", g).n]);
  const clampG = [[1, 3], [99, 50], [10.4, 10]].map(([g, w]) => LP.loadPlan(D, AF, "SI", { caseKey: "landing", gearGiveMm: g }).gear.value === w);
  check("a hard landing: the parts weigh 1 + 330.2 mm ÷ give times their weight, no rotor thrust taken; the give runs 3 to 50 mm in whole millimetres",
    land.every(([g, n]) => near(n, 1 + 330.2 / g, 1e-12)) && clampG.every(Boolean) && !LP.armLoad(D, AF, "landing", 10).loads.some((l) => l.key === "thrust")
    && LP.loadPlan(D, AF, "SI", { caseKey: "hover" }).gear === null, land.map(([g, n]) => `${g} mm: ${n.toFixed(2)}`).join(", "));
}
{
  const rows = MODELS.map((m) => {
    const R = m.d.result, c = LP.armLoad(m.d, m.af, "climb", 10), h = LP.armLoad(m.d, m.af, "hover", 10), k = c.k;
    return [m.n, near(c.n, R.thrustToWeight.available, 1e-12) && c.loads.find((l) => l.key === "thrust").F === k * R.thrustToWeight.maxThrustPerRotorN
      && h.n === 1 && near(h.loads.find((l) => l.key === "thrust").F, k * R.hover.thrustPerRotorN, 1e-12), `${c.n.toFixed(3)}`];
  });
  check("a full-throttle climb at the sizer's thrust ceiling: the parts weigh the available thrust to weight times their weight; a hover at the sizer's hover thrust and their own weight",
    rows.every(([, ok]) => ok), rows.map(([n, ok, t]) => `${n} ${ok ? t : "WRONG"}`).join(", "));
}
{
  const o = MODELS[3], h = LP.armLoad(o.d, o.af, "hover", 10), u = o.d.result.massBreakdown.perUnit, ro = LP.armOfMotorOne(o.af).rotors;
  const p = LP.loadPlan(o.d, o.af, "SI", { caseKey: "hover" });
  check("the coaxial arm carries two rotors' thrust and two motors, propellers and speed controllers, and the two motors' turning reactions, opposite ways, cancel",
    h.k === 2 && near(h.loads.find((l) => l.key === "tip").F, -2 * (u.motorKg + u.propellerKg) * G0, 1e-12) && near(h.loads.find((l) => l.key === "esc").F, -2 * u.escKg * G0, 1e-12)
    && ro[0].rotation !== ro[1].rotation && h.Cy === 0 && p.scene.couple === null && /they cancel/.test(p.reads.find((r) => r.key === "turn").label)
    && /motors 1 and 6/.test(p.title), `${ro.map((r) => `${r.motor} ${r.rotation}`).join(", ")}`);
  const q = LP.armLoad(D, AF, "hover", 10), r1 = AF.rotors.find((r) => r.motor === 1), Q = D.result.hover.shaftPowerW / (D.result.hover.rpm * Math.PI / 30);
  check("a single motor's turning reaction bends its arm sideways, opposite to its propeller's turn seen from above", near(q.Cy, r1.rotation === "CCW" ? -Q : Q, 1e-12)
    && LP.loadPlan(D, AF, "SI", { caseKey: "hover" }).scene.couple?.sign === (r1.rotation === "CCW" ? -1 : 1), `motor 1 ${r1.rotation}, ${q.Cy.toFixed(3)} N·m`);
  const f4 = MODELS[1], l4 = LP.armLoad(f4.d, f4.af, "landing", 10), p4 = LP.loadPlan(f4.d, f4.af, "SI", {});
  check("with a 4-in-1 board the speed controller sits in the stack, not on the arm", !l4.escOnArm && !l4.loads.some((l) => l.key === "esc") && p4.scene.escM === null
    && !p4.reads.some((r) => r.key === "esc") && LP.armLoad(D, AF, "landing", 10).loads.some((l) => l.key === "esc"));
}
/* The factor's boundary: the parts' masses scaled (the tube's own weight is not) so the factor lands just either side of 1.5. */
const scaled = (d, lam) => { const x = structuredClone({ result: d.result, selection: { propeller: d.selection.propeller, esc: d.selection.esc } }); const u = x.result.massBreakdown.perUnit;
  u.motorKg *= lam; u.propellerKg *= lam; u.escKg *= lam; return x; };
{
  const at = (lam, g = 3) => LP.loadPlan(scaled(D, lam), AF, "SI", { caseKey: "landing", gearGiveMm: g });
  const s0 = LP.armLoad(scaled(D, 0), AF, "landing", 3).peakPa, s1 = LP.armLoad(scaled(D, 1), AF, "landing", 3).peakPa;
  const lamFor = (f) => ((S.compressivePa / f) - s0) / (s1 - s0);
  const lo = at(lamFor(1.49)), hi = at(lamFor(1.51)), thin = at(lamFor(2.0)), base = at(1);
  check("the factor of 1.5: just below it the view warns, just above it meets it; met at the nominal wall but not the thinnest, it cautions; the default quad meets it",
    !lo.meets && lo.flags[0][0] === "w" && num(lo.bigFactor) < 1.5 && hi.meets && hi.flags[0][0] === "g" && num(hi.bigFactor) >= 1.5
    && thin.meets && !thin.thinMeets && thin.flags.some(([k]) => k === "c") && base.meets && base.flags.length === (base.thinMeets ? 1 : 2),
    `${lo.bigFactor} / ${hi.bigFactor} / thin ${thin.reads.find((r) => r.key === "thin").value}; default ${base.bigFactor}`);
}
{
  const p = (d, af, c) => LP.loadPlan(d, af, "SI", { caseKey: c, weak: true });
  const hov = p(D, AF, "hover"), land = p(D, AF, "landing");
  /* The hover thrust set so the up and down bending cancel at the plate edge: the motor's turning reaction is left. */
  const u = D.result.massBreakdown.perUnit, a = LP.drawnArm(AF), s = a.spanM, tube = LP.acpTube(2 * a.tubeRM), w = 1520 * tube.nominal.A * G0;
  const T0 = ((u.motorKg + u.propellerKg) * G0 * s + u.escKg * G0 * (a.escM - a.clampM) + (w * s * s) / 2) / s;
  const side = structuredClone({ result: D.result, selection: { propeller: D.selection.propeller, esc: D.selection.esc } }); side.result.hover.thrustPerRotorN = T0;
  const flip = { ...AF, rotors: AF.rotors.map((r) => ({ ...r, rotation: r.rotation === "CCW" ? "CW" : "CCW" })) };
  const cw = p(side, AF, "hover"), acw = p(side, flip, "hover");
  check("the squeezed face named from the bend: the top in a hover (the thrust bends the arm up), the bottom in a landing, the side the motor end swings to when its turn is all that is left",
    /top of the tube at the plate edge, squeezed/.test(hov.weakText) && /bottom of the tube at the plate edge, squeezed/.test(land.weakText)
    && /^The bottom of the tube stretches and the top squeezes/.test(hov.faces) && /^The top of the tube stretches and the bottom squeezes/.test(land.faces)
    && /faces clockwise, seen from above/.test(cw.weakText) && /faces anticlockwise, seen from above/.test(acw.weakText) && /sideways/.test(cw.faces)
    && cw.scene.weak.sin > 0.99 && acw.scene.weak.sin < -0.99, `${cw.weakText} | ${acw.weakText}`);
  const sc = land.scene, wp = LP.beamAt(sc, sc.weak.xM);
  const strength = LP.loadPlan(D, AF, "SI", { caseKey: "landing", colour: "strength" }).scene;
  check("the colours: the weak fibre is exactly the case's peak, and against strength the share the factor says; the ramp runs pale to dark red",
    near(LP.fibreShare(sc.ref, wp.top, wp.side, sc.weak.cos, sc.weak.sin), 1, 1e-9)
    && near(LP.fibreShare(strength.ref, wp.top, wp.side, sc.weak.cos, sc.weak.sin), 1 / LP.armLoad(D, AF, "landing", 10).factorCompression, 1e-9)
    && LP.rampColour(0).every((v, i) => Math.abs(v - [226, 233, 238][i] / 255) < 1e-12) && LP.rampColour(1).every((v, i) => Math.abs(v - [168, 26, 26][i] / 255) < 1e-12)
    && LP.rampColour(2).join() === LP.rampColour(1).join() && LP.rampColour(-1).join() === LP.rampColour(0).join(), `${land.weakText}`);
}
{
  const bad = [];
  for (const m of MODELS) for (const c of ["hover", "climb", "landing"]) {
    const en = LP.loadPlan(m.d, m.af, "SI", { caseKey: c, bend: "enlarged" }), tr = LP.loadPlan(m.d, m.af, "SI", { caseKey: c, bend: "true" });
    const r = LP.armLoad(m.d, m.af, c, 10), move = Math.hypot(r.tipY, r.tipZ) * en.scene.ex, lead = en.scene.ex / 10 ** Math.floor(Math.log10(en.scene.ex));
    if (tr.scene.ex !== 1 || ![1, 2, 5].some((x) => Math.abs(lead - x) < 1e-9) || move > 0.12 * r.arm.spanM * (1 + 1e-9) || move < 0.4 * 0.12 * r.arm.spanM
      || en.bendChoices[1][1] !== `Enlarged ×${en.scene.ex.toLocaleString("en-US")}`) bad.push(`${m.n} ${c}: ×${en.scene.ex}`);
  }
  check("the bend drawn true size or enlarged by 1, 2 or 5 times a power of ten so the motor end moves 5 to 12 % of the tube's free length, the choice saying how much",
    bad.length === 0, bad.join("; ") || "12 cases");
}

/* ── 5. The page ── */
console.log("\n5. The page, the fields, the scene and the source");
{
  const si = LP.loadPlan(D, AF, "SI", {}), imp = LP.loadPlan(D, AF, "IMP", {}), r = LP.armLoad(D, AF, "landing", 10);
  const v = (p, k) => p.reads.find((x) => x.key === k)?.value ?? "";
  const unitsOk = /^[\d.,]+ MPa$/.test(v(si, "stress")) && /^[\d.,]+ ksi$/.test(v(imp, "stress")) && /^[\d.,]+ N·m$/.test(v(si, "moment")) && /^[\d.,]+ lbf·ft$/.test(v(imp, "moment"))
    && /^[\d.,]+ N$/.test(v(si, "tip")) && /^[\d.,]+ lbf$/.test(v(imp, "tip")) && /^[\d.,]+ mm$/.test(v(si, "move")) && /^[\d.,]+ in$/.test(v(imp, "move"));
  /* The app converts the figure it shows (NIST SP 811 B.7.2, lib/units.js): the SI figure is the value rounded, the imperial one that figure
     converted, to within half its last digit. */
  const half = (s) => 0.5 * 10 ** -((String(s).replace(/,/g, "").match(/\.(\d+)/)?.[1].length) ?? 0);
  const pair = (k, trueSi, perImp) => Math.abs(num(v(si, k)) - trueSi) <= half(v(si, k)) * (1 + 1e-9) && Math.abs(num(v(imp, k)) - num(v(si, k)) / perImp) <= half(v(imp, k)) * (1 + 1e-9);
  const valsOk = pair("stress", r.peakPa / 1e6, 1000 * PSI / 1e6) && pair("tip", Math.abs(r.loads.find((l) => l.key === "tip").F), LBF)
    && pair("moment", r.rootMomentNm, LBF * 12 * IN) && pair("move", Math.abs(r.tipY) * 1000, 1000 * IN);
  const strong = LP.loadPlan(D, AF, "IMP", { colour: "strength" }).rampHigh, strongSi = LP.loadPlan(D, AF, "SI", { colour: "strength" }).rampHigh;
  check("each page in its own units: newtons, newton metres, megapascals and millimetres on SI; pounds-force, pound-foot, ksi and inches on imperial, the same figures; ACP's strengths as printed",
    unitsOk && valsOk && strong === "strength: 275 ksi stretched, 132 ksi squeezed" && strongSi === "strength: 1,896 MPa stretched, 910 MPa squeezed"
    && /0\.750 in inside by 0\.814 in outside \(19\.05 by 20\.68 mm\)/.test(si.tubeNote) && !/ mm\)/.test(imp.tubeNote),
    `${v(si, "stress")} = ${v(imp, "stress")}; ${v(si, "moment")} = ${v(imp, "moment")}${unitsOk && valsOk ? "" : ` [units ${unitsOk}, values ${valsOk}, ${v(si, "tip")}/${v(imp, "tip")}, ${v(si, "move")}/${v(imp, "move")}]`}${strong === "strength: 275 ksi stretched, 132 ksi squeezed" ? "" : ` [${strong}]`}${strongSi === "strength: 1,896 MPa stretched, 910 MPa squeezed" ? "" : ` [${strongSi}]`}`);
  check("the notes say where the rules and the figures come from and what is not checked: §§ 27.303, 27.725, 27.473 and 27.305, ACP's comparison-only figures, twisting",
    ["§ 27.303", "§ 27.725", "§ 27.473", "§ 27.305", "14 CFR Part 27"].every((w) => si.rulesNote.includes(w))
    && ["for comparison only", "not as a specification", "Revision B, December 2014", "twisting is not checked"].every((w) => si.tubeNote.includes(w))
    && /Not checked against a test/.test(si.caveat) && /Nothing here changes the sizing/.test(si.caveat) && /fatigue/.test(si.notCounted));
  const uns = LP.loadPlan(makeDesign({ payloadKg: 50 }), AF, "SI", {}), noAf = LP.loadPlan(D, null, "SI", {});
  check("an unsized design and a frame that does not match get the notice, not a figure", uns.ready === false && uns.kind === "unsized" && noAf.ready === false && noAf.kind === "no-airframe");
}
{
  const seen = new Set();
  const watch = (obj, path) => new Proxy(obj, { get(t, k) {
    if (typeof k === "string") seen.add(path ? `${path}.${k}` : k);
    const x = t[k];
    return !path && x && typeof x === "object" ? watch(x, k) : x;
  } });
  for (const c of ["hover", "climb", "landing"]) LP.loadPlan(watch(makeDesign(), ""), AF, "SI", { caseKey: c });
  const outside = [...seen].filter((k) => { const [part, key] = k.split("."); return part === "selection" ? !LP.LOAD_FIELDS.whole.includes(part) : !(key ? LP.LOAD_FIELDS[part]?.includes(key) : LP.LOAD_FIELDS[part]); });
  let threw = false; try { LP.loadField(D, "result", "packs"); } catch { threw = true; }
  check("the plan reads only its listed fields of the design, and refuses any other", seen.size > 5 && outside.length === 0 && threw, outside.join(", ") || `${seen.size} reads`);
}
check("analysis only: loading every arm in every case leaves the sizing result as it was", JSON.stringify(D.result) === before);

const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-load-"));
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
const render = (design, airframe, sys, initialMode = "load") => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.DroneDetailPanel, { design, airframe, kit: {}, dark: false, initialMode }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
{
  const si = render(D, AF, "SI"), imp = render(D, AF, "IMP"), P = LP.loadPlan(D, AF, "SI", {}), I = LP.loadPlan(D, AF, "IMP", {});
  check("the panel renders in Load a part on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 5000
    && ![si.txt, imp.txt].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
  const shows = (r, p) => [p.title, p.sub, p.caseNote, p.gear.label, p.gear.note, p.bigShare, p.bigShareLabel, p.bigFactor, p.bigFactorLabel, ...p.flags.map(([, t]) => t),
    ...p.reads.flatMap((x) => [x.value, x.label]), p.rampLow, p.rampHigh, p.faces, p.tubeNote, p.rulesNote, p.notCounted, p.caveat, ...p.cases.map(([, n]) => n),
    ...p.bendChoices.map(([, n]) => n), ...p.colourChoices.map(([, n]) => n)].filter((x) => !r.txt.includes(x));
  check("everything the plan says is on the page, on both pages: title, case, gear note, the two big figures, every read, the flags, the colour key, the notes, the caveat",
    shows(si, P).length === 0 && shows(imp, I).length === 0, [...shows(si, P), ...shows(imp, I)].slice(0, 3).join(" | ") || `${P.reads.length} reads`);
  const KIND_WORD = { w: "Warning.", c: "Caution.", i: "Note.", g: "Meets it." };
  const flagHtml = [...si.html.matchAll(/data-dd-flag="([a-z])"[^>]*><b>([^<]*)<\/b>/g)].map((m) => [m[1], m[2]]);
  check("each flag says its kind in a word, not by colour alone", flagHtml.length === P.flags.length && flagHtml.every(([k, w]) => w === KIND_WORD[k]), flagHtml.map(([k, w]) => `${k} ${w}`).join(", "));
  const give = (si.html.match(/<input[^>]*data-dd-give=""[^>]*>/) ?? [""])[0];
  check("four views in the user's order, Load a part selected; the hard landing picked, the give slider 3 to 50 mm at 10, the weak point off, the enlarged bend and the peak colours picked",
    DETAIL_MODES.map(([k]) => k).join() === "inside,flight,build,load" && /data-dd-mode="load" aria-selected="true"/.test(si.html) && /data-dd-mode="build" aria-selected="false"/.test(si.html)
    && /data-dd-case="landing" aria-pressed="true"/.test(si.html) && (si.html.match(/data-dd-case="[a-z]+" aria-pressed="false"/g) || []).length === 2
    && give.includes('min="3"') && give.includes('max="50"') && give.includes('value="10"') && /data-dd-weak="off" aria-pressed="false"/.test(si.html)
    && /data-dd-bend="enlarged" aria-pressed="true"/.test(si.html) && /data-dd-colour="peak" aria-pressed="true"/.test(si.html) && !si.html.includes("data-dd-weak-text"),
    give || "no slider");
  const ins = render(D, AF, "SI", "inside"), nb = render(makeDesign({ payloadKg: 50 }), AF, "SI");
  check("See inside is as it was (no load in it); an unsized design gets the notice in this view too",
    !ins.err && ins.html.includes("data-dd-row") && !ins.html.includes("data-dd-load") && !nb.err && nb.html.includes('data-dd-notice="unsized"'), ins.err ?? nb.err ?? "");
}
const plan = read("src/classes/drone/detail/load-plan.js"), scene = read("src/classes/drone/detail/inside-scene.js"), panel = read("src/classes/drone/detail/DroneDetailPanel.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
const ALLOW = ["../sizing.js", "../rotor.js", "../build-fly/build-steps.js", "../../../lib/units.js", "./inside-plan.js"];
check("the plan imports only the sizer's gravity and shaft power, the 4-in-1 test, the unit helpers and the number format", imports(plan).every((x) => ALLOW.includes(x)) && imports(plan).length === ALLOW.length,
  imports(plan).join(", "));
check("the scene draws the plan's beam: the bend and the colours through beamAt and fibreShare, the speed controller and the wires along the arm bent by the same beam, the tube found by the plan's name, no formula and no part name of its own",
  /import \{ beamAt, fibreShare, rampColour, LOAD_PARTS \} from "\.\/load-plan\.js";/.test(scene) && /beamAt\(load, x\)/.test(scene) && /fibreShare\(load\.ref, p\.top, p\.side, cs, sn\)/.test(scene)
  && /getObjectByName\(LOAD_PARTS\.tube\)/.test(scene) && /p\.y \* load\.ex/.test(scene) && !/"arm-tube"|\bEI\b|Math\.sqrt|ACP|compressive/.test(scene)
  && /const at = \(x\) => \{ const p = beamAt\(load, x\); return new THREE\.Vector3\(0, p\.y \* load\.ex, p\.z \* load\.ex\); \};/.test(scene)
  && /for \(const it of groupItems\("escs"\)\) \{/.test(scene) && /v\.add\(at\(v\.x\)\)\.applyMatrix4\(back\); p\.setXYZ\(i, v\.x, v\.y, v\.z\);/.test(scene));
check("in Load a part the drone is together and solid, the names are off, a tap picks nothing, and leaving it puts every moved part back",
  /const apart = \(\) => \(flow \|\| build \|\| load \? 0 : pullApart\), through = \(\) => \(flow \|\| build \|\| load \? 0 : seeThrough\);/.test(scene)
  && /o\.visible = namesOn && !flow && !build && !load;/.test(scene) && /if \(flow \|\| build \|\| load \|\| !down/.test(scene)
  && /for \(const m of beam\.moved\) m\.obj\.position\.copy\(m\.home\);/.test(scene) && /beam\.tube\.visible = true;/.test(scene)
  && /for \(const b of beam\.bent\) \{ b\.mesh\.geometry\.dispose\(\); b\.mesh\.geometry = b\.geo; \}/.test(scene));
check("the panel hands the scene the plan's beam and shows the plan's caveat in this view",
  /loadPlan\(design, airframe, system, \{ caseKey: lcase, gearGiveMm: give, bend, colour, weak \}\)/.test(panel) && /setLoad\(load \?\? null\)/.test(panel)
  && /mode === "load" && lp\?\.ready \? lp\.caveat/.test(panel));
const npart = read("NOTICE").replace(/\r\n/g, "\n").split(/\n-{20,}\n/).find((x) => /^DRONE IN DETAIL · LOAD A PART/.test(x)) ?? "";
const nflat = npart.replace(/\s+/g, " ");
check("NOTICE names the tube maker's datasheet and the rules the view borrows, the file that uses them, and that nothing of them is reproduced",
  ["ACP Composites", "Carbon Fiber Uni Roll Wrapped Tubes", "Revision B, December 2014", "for comparison only", "14 CFR Part 27", "27.303", "27.305", "27.473", "27.725",
   "src/classes/drone/detail/load-plan.js", "No text, drawing or table"].every((w) => nflat.includes(w)), `${npart.length} characters`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE ARM LOAD GATE FAILED"); process.exit(1); }
console.log("DRONE ARM LOAD GATE PASSED");
