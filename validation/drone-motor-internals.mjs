/* =====================================================================
   DRONE MOTOR INTERNALS — the sized motor cut open, analysis only
   =====================================================================
   The motor-internals view (src/classes/drone/internals/) sits in the
   drone Build tab below the power path. This gate holds it, on the app's
   default design and on the other motor the Build tab can size:

     1. THE SOURCES (pure):
        - every outside size, bearing, wire and thermal-class quote is the
          catalogue's own words, found in that motor's notes, and its
          numbers are the ones the drawing uses;
        - the slot and magnet counts are the catalogue's printed "24S28P",
          and the magnets alternate north and south (AN885);
        - one turn is as many electrical cycles as pole pairs, six steps
          each (AN885 p. 8);
        - NBS Handbook 100's 0.003 93 per °C at 20 °C, typed here apart
          from the module's;
        - a delta's terminal-to-terminal resistance is one winding beside
          the other two in series, 2/3 of a winding, worked out here from
          three equal windings; a wye's is two windings.
     2. THE PLAN (motor-internals-plan.js, pure):
        - at 20 °C, hover is the sizer's own hover point figure for figure,
          and the ceiling is the power path's ceiling at duty 1;
        - the electrical power splits into shaft, copper, no-load and the
          closure residual and adds back, at every point and temperature;
        - a hot winding: the same current, the copper loss up by exactly
          1 + α(t − 20 °C), the terminal voltage up, the efficiency down,
          in order from 20 to 60 to 100 °C;
        - at the ceiling a hot winding needs more than the pack gives and
          the view says so; in hover it does not;
        - the drawing is to the published sizes, and draws, and says it
          draws, what is not published; a motor without its sizes is not
          drawn; an unsized design gets a notice;
        - the maker's words stay as printed on the imperial page;
        - planning every point and temperature leaves the sizing as it was.
     3. THE PANEL, RENDERED (the real MotorInternalsView.jsx), SI and
        imperial: the caveat first, every row and fact in its row, as many
        teeth as slots and magnets as poles, drawn to scale, the rotor
        turning, no null/undefined/NaN, each page in its own units, and its
        controls named apart from the power path's.
     4. SOURCE: allowlisted imports; the plan reads the design only through
        the power path's readers; the panel works out no number; nothing in
        the sizing imports the view; mounted once, below the power path.

   Each check was planted to fail (see the CHG-110 record).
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
import { motorConstants } from "../src/classes/drone/motor.js";
import * as P from "../src/classes/drone/internals/power-path-plan.js";
import * as M from "../src/classes/drone/internals/motor-internals-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const near = (a, b, rel = 1e-12) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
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
const fact = (plan, key) => plan.facts?.find((x) => x.key === key);
const row = (plan, key) => plan.rows?.find((x) => x.key === key);

/* ── 1. The sources ── */
console.log("1. The sources: the catalogue's own words, AN885, NBS Handbook 100");
const A20 = 0.00393;
const byModel = Object.fromEntries(MODELLABLE_MOTORS.map((m) => [m.model, m]));
const outs = Object.entries(M.PUBLISHED_OUTSIDE);
check("every outside size, bearing, wire and thermal-class quote is found word for word in that motor's catalogue notes",
  outs.length === 2 && outs.every(([model, o]) => byModel[model] && ["quote", "bearings", "wire", "thermal"].every((k) => o[k] == null || byModel[model].notes.includes(o[k]))),
  outs.map(([model, o]) => `${model}: ${["quote", "bearings", "wire", "thermal"].filter((k) => o[k] != null).join(", ")}`).join(" · "));
check("each quote's numbers are the ones the drawing uses (diameter, length, thermal class)",
  outs.every(([, o]) => +o.quote.match(/Phi([\d.]+) mm/)[1] === o.diameterMm && +o.quote.match(/length ([\d.]+) mm/)[1] === o.lengthMm
    && (o.thermal == null || +o.thermal.match(/(\d+) degC/)[1] === o.thermalC)),
  outs.map(([model, o]) => `${model} ${o.diameterMm}/${o.lengthMm}${o.thermalC ? ` ${o.thermalC} °C` : ""}`).join(" · "));
const drawn = MODELLABLE_MOTORS.map((m) => [m, M.motorDrawing(m)]);
check("each motor's slots and magnets are its printed \"NNSmmP\", the magnets alternate north and south (AN885), the teeth evenly spaced",
  drawn.length === 3 && drawn.every(([m, g]) => {
    const [, s, p] = m.pole_configuration.match(/^(\d+)S(\d+)P/);
    return g && g.slots === +s && g.poles === +p && g.pairs === +p / 2 && g.teeth.length === +s && g.magnets.length === +p
      && g.magnets.every((x, i) => x.pole === (i % 2 ? "S" : "N") && near(x.deg, (360 * i) / +p)) && g.teeth.every((t, i) => near(t.deg, (360 * i) / +s));
  }), drawn.map(([m, g]) => `${m.model} ${m.pole_configuration} → ${g?.slots}/${g?.poles}`).join(" · "));
check("NBS Handbook 100: 0.003 93 per °C at 20 °C, and the hot winding follows it",
  P.COPPER.alpha20 === A20 && near(M.windingOhmAt(0.081, 100), 0.081 * (1 + A20 * 80)) && M.windingOhmAt(0.081, 20) === 0.081,
  `${P.COPPER.alpha20} · ${M.windingOhmAt(0.081, 100)}`);
/* Three equal windings R. Delta: between two terminals, one winding beside the other two in series, R·2R/(R + 2R). Wye: two in series. */
const Rw = 1, deltaTT = (Rw * 2 * Rw) / (Rw + 2 * Rw), wyeTT = 2 * Rw;
check("one winding from the terminal-to-terminal resistance: 3/2 of it in delta, 1/2 in wye, worked out from three equal windings",
  near(M.WINDING_FROM_TERMINALS.delta, Rw / deltaTT) && near(M.WINDING_FROM_TERMINALS.wye, Rw / wyeTT), `delta ${Rw / deltaTT} · wye ${Rw / wyeTT}`);

/* ── 2. The plan ── */
console.log("\n2. The plan (motor-internals-plan.js)");
const D = makeDesign(), R = D.result, before = JSON.stringify(R);
const D4 = makeDesign({ motorModel: "KDE4014XF-380" });
const H = M.motorInternalsPlan(D, {}, "SI"), C = M.motorInternalsPlan(D, { point: "ceiling" }, "SI");
const mc = motorConstants(D.built.motor);
check("the default design and the KDE4014 design are sized, and both draw", D.ok && D4.ok && H.ready && C.ready && M.motorInternalsPlan(D4, {}, "SI").ready,
  `${D.built.motor.model} ${R.status} · ${D4.built.motor.model} ${D4.result.status}`);
const KEYS = ["torqueNm", "rpm", "currentA", "backEmfV", "voltageV", "elecPowerW", "mechPowerW", "copperLossW", "noLoadLossW", "closureW", "etaMotor"];
check("at 20 °C, hover is the sizer's own hover point, figure for figure",
  KEYS.every((k) => H.hot.m[k] === R.hover.motor[k]) && row(H, "current").value === `${P.fixed(R.hover.motor.currentA, 2)} A`
    && row(H, "terminal").value === `${P.fixed(R.hover.motor.voltageV, 2)} V` && row(H, "duty").value === P.fixed(R.hover.esc.duty, 3),
  `${H.hot.m.currentA} A · ${H.hot.m.voltageV} V · duty ${row(H, "duty").value}`);
const PC = P.powerPathPlan(D, { point: "ceiling" }, "SI"), Cp = P.rotorPoint(D, "ceiling");
check("at 20 °C, the ceiling is the power path's ceiling: its speed, its motor point, duty 1 where the pack binds",
  R.thrustToWeight.voltageLimited === true && C.point.rpm === PC.motor.rpm && KEYS.every((k) => near(C.hot.m[k], Cp.m[k], 1e-14))
    && Math.abs(C.hot.duty - 1) < 1e-12 && C.hot.pastPack === false && row(C, "duty").value === "1.000",
  `${C.point.rpm} · duty ${C.hot.duty}`);
const grid = [];
for (const d of [D, D4]) for (const point of ["hover", "ceiling"]) for (const tempC of [20, 60, 100]) grid.push(M.motorInternalsPlan(d, { point, tempC }, "SI"));
check("the electrical power splits into shaft, copper, no-load and closure and adds back, at every point and temperature, on both motors",
  grid.length === 12 && grid.every((g) => near(g.heat.reduce((a, x) => a + x.W, 0), g.hot.m.elecPowerW, 1e-12)
    && g.heat.map((x) => x.key).join() === "shaft,copper,noload,closure" && near(g.heat.reduce((a, x) => a + x.share, 0), 1, 1e-9)),
  `${grid.length} points; closure ${grid.map((g) => g.heat[3].W.toFixed(3)).slice(0, 3).join(", ")} W`);
const hov = [20, 60, 100].map((t) => M.motorInternalsPlan(D, { tempC: t }, "SI").hot);
check("a hot winding: the same current, the copper loss up by exactly 1 + α(t − 20 °C), the terminal voltage up, the efficiency down",
  hov.every((h) => h.m.currentA === hov[0].m.currentA && h.m.torqueNm === hov[0].m.torqueNm)
    && hov.every((h) => near(h.m.copperLossW / hov[0].m.copperLossW, 1 + A20 * (h.tempC - 20), 1e-12))
    && hov[0].m.voltageV < hov[1].m.voltageV && hov[1].m.voltageV < hov[2].m.voltageV
    && hov[0].m.etaMotor > hov[1].m.etaMotor && hov[1].m.etaMotor > hov[2].m.etaMotor,
  hov.map((h) => `${h.tempC} °C ${h.m.copperLossW.toFixed(3)} W η ${h.m.etaMotor.toFixed(4)}`).join(" · "));
const C100 = M.motorInternalsPlan(D, { point: "ceiling", tempC: 100 }, "SI"), H100 = M.motorInternalsPlan(D, { tempC: 100 }, "SI");
const REACH = /could not be reached/;
check("at the ceiling a 100 °C winding needs more than the pack gives, and the view says so; in hover it does not",
  C100.hot.duty > 1 && C100.hot.pastPack && C100.notes.some((n) => REACH.test(n) && n.includes(`${P.fixed(C100.hot.m.voltageV, 2)} V`))
    && H100.hot.duty < 1 && !H100.hot.pastPack && !H100.notes.some((n) => REACH.test(n)) && !C.notes.some((n) => REACH.test(n)),
  `ceiling ${C100.hot.duty.toFixed(4)} · hover ${H100.hot.duty.toFixed(4)}`);
check("one winding and the hot resistance in the facts are the printed resistance × 1.5 and × (1 + α·80) for the delta",
  mc.windingTopology === "delta" && fact(H, "rw").value === `${P.fixed(mc.rmOhm * 1.5 * 1000, 1)} mΩ`
    && fact(H100, "rT").value === `${P.fixed(mc.rmOhm * (1 + A20 * 80) * 1000, 1)} mΩ`, `${fact(H, "rw").value} · ${fact(H100, "rT").value}`);
check("one turn is as many electrical cycles as pole pairs, six steps each (AN885 p. 8); the frequency is rpm ÷ 60 × pairs",
  fact(H, "cycles").value === "14 cycles · 84 steps" && fact(H, "fe").value === `${P.fixed((R.hover.rpm / 60) * 14, 0)} Hz`,
  `${fact(H, "cycles").value} · ${fact(H, "fe").value}`);
const g13 = M.motorDrawing(byModel["KDE4213XF-360"]), m13 = byModel["KDE4213XF-360"];
check("the drawing is to the published sizes: stator, stack, shaft, and the outside the notes give; its radii in order",
  g13.rs * 2 === m13.stator_diameter_mm && g13.stackMm === m13.stator_height_mm && g13.rShaft * 2 === m13.shaft_diameter_mm
    && g13.rBell * 2 === 48.2 && g13.lengthMm === 34 && g13.basis.bell === "source"
    && [g13.rShaft, g13.rHub, g13.rRoot, g13.rTip, g13.rs, g13.rGap, g13.rMag, g13.rBell].every((r, i, a) => i === 0 || a[i - 1] < r),
  `${g13.rs * 2}×${g13.stackMm} mm stator, ${g13.rBell * 2}×${g13.lengthMm} mm outside`);
const g102 = M.motorDrawing(byModel["KDE10218XF-105"]);
check("a motor whose outside is not published is drawn to the view's own proportions and says it is drawn",
  g102 && !g102.outsidePublished && near(g102.rBell, g102.rs * M.DRAWN.bellIfUnpublished) && near(g102.lengthMm, g102.stackMm * M.DRAWN.lengthIfUnpublished)
    && g102.basis.bell === "drawn" && g102.basis.length === "drawn", `${g102?.rBell * 2} mm × ${g102?.lengthMm} mm`);
const P4 = M.motorInternalsPlan(D4, {}, "SI");
check("the KDE4014's bearings, wire and thermal class are its catalogue's; the KDE4213's say they are not published",
  ["bearings", "wire", "thermal"].every((k) => fact(P4, k).basis === "source" && fact(P4, k).how.includes(M.PUBLISHED_OUTSIDE["KDE4014XF-380"][k]))
    && fact(P4, "thermal").value === "200 °C"
    && ["bearings", "wire", "thermal"].every((k) => fact(H, k).value === "not published") && fact(H, "bearings").basis === "drawn",
  ["bearings", "wire", "thermal"].map((k) => fact(P4, k).value).join(" · "));
check("a motor without its stator size or shaft is not drawn; an unsized design gets a notice, not a drawing",
  M.motorDrawing({ ...m13, shaft_diameter_mm: undefined }) === null && M.motorDrawing({ ...m13, pole_configuration: "unknown" }) === null
    && M.motorInternalsPlan(makeDesign({ payloadKg: 50 }), {}, "SI").kind === "unsized", "");
const HI = M.motorInternalsPlan(D, {}, "IMP");
check("the maker's words stay as printed on the imperial page, the page's units in brackets; the figure beside them converts",
  fact(HI, "outside").how.includes('"Motor diameter Phi48.2 mm, length 34 mm (1.34 in)"') && /^1\.898 in across × 1\.339 in long$/.test(fact(HI, "outside").value)
    && fact(H, "outside").how.includes('"Motor diameter Phi48.2 mm, length 34 mm"'), `${fact(HI, "outside").value} · ${fact(HI, "outside").how}`);
check("analysis only: planning every point and temperature on both pages leaves the sizing result as it was",
  (() => { for (const point of ["hover", "ceiling"]) for (const tempC of [20, 60, 100]) for (const s of ["SI", "IMP"]) M.motorInternalsPlan(D, { point, tempC }, s); return JSON.stringify(D.result) === before; })());

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered (the real MotorInternalsView.jsx), SI and imperial");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-motor-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { MotorInternalsView } from ${abs("src/classes/drone/internals/MotorInternalsView.jsx")};\n`
  + `export { PowerPathView } from ${abs("src/classes/drone/internals/PowerPathView.jsx")};\n`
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
const render = (View, design, sys) => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(View, { design }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
const si = render(MOD.MotorInternalsView, D, "SI"), imp = render(MOD.MotorInternalsView, D, "IMP");
check("the panel renders on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 5000
  && ![si.txt, imp.txt, si.html, imp.html].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
check("the caveat comes first, then the headline", si.html.indexOf("data-mi-caveat") > 0 && si.html.indexOf("data-mi-caveat") < si.html.indexOf("data-mi-headline")
  && si.txt.includes(M.MOTOR_CAVEAT) && si.txt.includes(H.headline));
check("every row and every fact is in its row with its value, on both pages",
  H.rows.length === 7 && H.rows.every((r) => si.html.includes(`data-row="${r.key}"`) && si.txt.includes(r.value))
    && H.facts.length >= 15 && H.facts.every((x) => si.html.includes(`data-fact="${x.key}"`) && si.txt.includes(x.value))
    && HI.rows.every((r) => imp.txt.includes(r.value)) && HI.facts.every((x) => imp.txt.includes(x.value)) && H.heat.every((x) => si.txt.includes(x.text)),
  `${H.rows.length} rows, ${H.facts.length} facts`);
const teeth = (si.html.match(/data-mi-tooth="/g) || []).length, poles = [...si.html.matchAll(/data-mi-magnet="([NS])"/g)].map((x) => x[1]);
check("as many teeth as slots and as many magnets as poles, north and south in turn",
  teeth === g13.slots && poles.length === g13.poles && poles.every((p, i) => p === (i % 2 ? "S" : "N")), `${teeth} teeth · ${poles.length} magnets`);
/* The drawing to scale: every tooth's outermost point at the stator's radius, every magnet's innermost at the gap's, the
   bell's ring out to the bell's: in the drawing's pixels, each over the bell's, as the millimetres are. */
const across = si.html.slice(si.html.indexOf("data-mi-across"), si.html.indexOf("Cut across"));
/* The points a path passes through: M and L take a point, A five numbers and then its end point. */
const ends = (d) => {
  const tok = d.match(/[MLAZ]|-?[\d.]+/g) ?? [], out = [];
  for (let i = 0; i < tok.length; i++) {
    if (tok[i] === "M" || tok[i] === "L") { out.push([+tok[i + 1], +tok[i + 2]]); i += 2; }
    else if (tok[i] === "A") { out.push([+tok[i + 6], +tok[i + 7]]); i += 7; }
  }
  return out;
};
const radii = (re) => [...across.matchAll(re)].map((x) => ends(x[1]).map(([px, py]) => Math.hypot(px, py)));
const toothR = radii(/<path d="([^"]+)" fill="#8d96a3"/g).flat(), magR = radii(/<path d="([^"]+)" fill="#(?:d9574a|4e8fd9)" data-mi-magnet/g).flat();
const bell = across.match(/<circle r="([\d.]+)" fill="none" stroke="#4a515c" stroke-width="([\d.]+)" data-mi-bell/);
const kpx = bell ? +bell[1] + +bell[2] / 2 : NaN;
check("the cut across is to scale: the stator's teeth, the magnets' inner face and the bell at their millimetres' ratios",
  toothR.length > 0 && magR.length > 0 && near(Math.max(...toothR) / kpx, g13.rs / g13.rBell, 1e-4) && near(Math.min(...magR) / kpx, g13.rGap / g13.rBell, 1e-4),
  `tooth ${(Math.max(...toothR) / kpx).toFixed(5)} vs ${(g13.rs / g13.rBell).toFixed(5)} · gap ${(Math.min(...magR) / kpx).toFixed(5)} vs ${(g13.rGap / g13.rBell).toFixed(5)}`);
/* The cut along, one scale both ways: the bell's width across the cap, the motor's length from the cap's top to the
   base's foot, and the stack's height, each over its millimetres. */
const along = si.html.slice(si.html.indexOf("data-mi-along"), si.html.indexOf("Cut along the axis"));
const rects = (attr) => [...along.matchAll(new RegExp(`<rect x="(-?[\\d.]+)" y="(-?[\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"[^>]*${attr}`, "g"))]
  .map((x) => ({ x: +x[1], y: +x[2], w: +x[3], h: +x[4] }));
const capR = rects("data-mi-cap"), baseR = rects("data-mi-base"), stackR = rects("data-mi-stack");
const widthPx = capR.length === 2 ? Math.max(...capR.map((r) => r.x + r.w)) - Math.min(...capR.map((r) => r.x)) : NaN;
const lengthPx = capR.length && baseR.length ? Math.max(...baseR.map((r) => r.y + r.h)) - Math.min(...capR.map((r) => r.y)) : NaN;
const sAcross = widthPx / (2 * g13.rBell), sLong = lengthPx / g13.lengthMm, sStack = stackR.length === 2 ? stackR[0].h / g13.stackMm : NaN;
check("the cut along is to one scale both ways: the bell's width, the motor's length and the stack at their millimetres",
  stackR.length === 2 && near(sAcross, sLong, 1e-9) && near(sStack, sLong, 1e-9) && stackR.every((r) => near(r.w, stackR[0].w, 1e-12)),
  `${sAcross.toFixed(5)} · ${sLong.toFixed(5)} · ${sStack.toFixed(5)} px/mm`);
/* The rotor turns about the centre of its own box (CSS fill-box), so that box must be centred on the axis, or it wobbles:
   every circle, line and path the rotor carries, its extent each way from the motor's centre. */
const rotorHtml = across.slice(across.indexOf("data-mi-rotor"), across.indexOf("data-mi-stator"));
const ext = { x0: 0, x1: 0, y0: 0, y1: 0 };
const grow = ([px, py]) => { ext.x0 = Math.min(ext.x0, px); ext.x1 = Math.max(ext.x1, px); ext.y0 = Math.min(ext.y0, py); ext.y1 = Math.max(ext.y1, py); };
for (const c of rotorHtml.matchAll(/<circle r="([\d.]+)"/g)) { grow([+c[1], +c[1]]); grow([-c[1], -c[1]]); }
for (const l of rotorHtml.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/g)) { grow([+l[1], +l[2]]); grow([+l[3], +l[4]]); }
for (const pth of rotorHtml.matchAll(/<path d="([^"]+)"/g)) ends(pth[1]).forEach(grow);
check("the rotor turns about the motor's axis: what it carries is bounded by a box centred on the shaft, out to the bell",
  /mispin/.test(si.html) && /transform-box:fill-box/.test(si.html) && near(ext.x1, -ext.x0, 1e-9) && near(ext.y1, -ext.y0, 1e-9) && near(ext.x1, kpx, 1e-9) && near(ext.y1, kpx, 1e-9),
  `x ${ext.x0.toFixed(3)}..${ext.x1.toFixed(3)} · y ${ext.y0.toFixed(3)}..${ext.y1.toFixed(3)} · bell ${kpx}`);
check("the rotor turns once every 12 s on the screen, and the panel stops it for a reader who asks for reduced motion",
  si.html.includes(`mispin ${M.DRAWN.revSeconds}s linear infinite`) && /data-mi-rotor/.test(si.html)
    && /prefers-reduced-motion: reduce/.test(read("src/classes/drone/internals/MotorInternalsView.jsx")) && si.txt.includes(H.spin.text));
const METRIC = /\d\s?(kg|mm|W|N|°C)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|lbf|in|hp|°F)(?![\p{L}\/²³])/u;
const unquoted = (t) => t.replace(/"[^"]*"/g, "");
const siOther = unquoted(si.txt).match(IMPERIAL), impOther = unquoted(imp.txt).match(METRIC);
check("each page in its own units: no imperial figure on the SI page, no metric one on the imperial page outside the maker's quoted words",
  !siOther && !impOther && /\d °C/.test(si.txt) && /\d °F/.test(imp.txt) && /\d hp/.test(imp.txt) && /\d lbf·ft/.test(imp.txt) && /\d in across/.test(imp.txt),
  `${siOther?.[0] ?? "—"} · ${impOther?.[0] ?? "—"}`);
const pp = render(MOD.PowerPathView, D, "SI");
/* A control's name: its aria-label, or a button's text. An option chip is named inside its group, as the power path's
   are, so the panel's own names are its labels and its stand-alone buttons, and each chip must sit in a group of its own.
   A list's label (the winding strip, CHG-114) names no control, so it is not counted. */
const names = (html, chips) => [...html.matchAll(/<\w+([^>]*?)aria-label="([^"]+)"/g)].filter((x) => !/role="list"/.test(x[1])).map((x) => x[2])
  .concat([...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)].filter((x) => chips || !/data-mi-choice=/.test(x[1])).map((x) => x[2]));
const ppNames = new Set(names(pp.html, true)), ownNames = [...new Set(names(si.html, false))];
const groups = [...si.html.matchAll(/<div role="group" aria-label="([^"]+)"[^>]*>(.*?)<\/div>/g)];
const chipsIn = groups.reduce((n, x) => n + [...x[2].matchAll(/data-mi-choice="([^"]+)"/g)].filter((c) => c[1] === x[1]).length, 0);
const chipsAll = (si.html.match(/data-mi-choice="/g) || []).length;
check("the panel's controls have names of their own, not the power path's, and each option chip sits in a group the panel names (one name, one control)",
  ownNames.length === 4 && ["Motor operating point", "Motor winding temperature"].every((n) => ownNames.includes(n)) && ppNames.size >= 6 && ownNames.every((n) => !ppNames.has(n)) && groups.length === 2 && chipsAll === 5 && chipsIn === chipsAll,
  ownNames.filter((n) => ppNames.has(n)).join(" · ") || `${ownNames.length} names · ${chipsIn} of ${chipsAll} chips in ${groups.length} groups`);

/* ── 4. Source ── */
console.log("\n4. Source");
const plan = read("src/classes/drone/internals/motor-internals-plan.js"), view = read("src/classes/drone/internals/MotorInternalsView.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((x) => x[1]);
const PLAN_OK = ["../motor.js", "./power-path-plan.js", "../../../lib/units.js", "./winding-layout.js"];
const VIEW_OK = ["react", "../../../lib/theme.js", "../../../ui/tokens.js", "../../../ui/primitives.jsx", "../../../lib/unit-system.jsx", "./motor-internals-plan.js"];
check("the plan and the panel import only what they are allowed", imports(plan).length === 4 && imports(plan).every((x) => PLAN_OK.includes(x))
  && imports(view).every((x) => VIEW_OK.includes(x)),
  [...imports(plan).filter((x) => !PLAN_OK.includes(x)).map((x) => `plan: ${x}`), ...imports(view).filter((x) => !VIEW_OK.includes(x)).map((x) => `view: ${x}`)]
    .join(", ") || "all allowed");
check("the plan reads the design only through the power path's droneSized() and rotorPoint()",
  !/\bdesign\??\.[A-Za-z_]/.test(plan) && /droneSized\(design, "result", "status"\)/.test(plan) && /rotorPoint\(design, st\.point\)/.test(plan)
    && /^export function rotorPoint\(design, which\)/m.test(read("src/classes/drone/internals/power-path-plan.js")));
check("the panel works out no number: no toFixed, toLocaleString, fixed() or unit conversion in it", !/toFixed|toLocaleString|\bfixed\(|convertDisplay|convertText|annotateText/.test(view));
const sizingSrc = ["sizing.js", "design-state.js", "trade.js", "risk.js", "dynamics.js"].map((f) => read(`src/classes/drone/${f}`)).join("\n");
check("nothing in the sizing imports the view (analysis only)", !/internals\//.test(sizingSrc));
const tab = read("src/classes/drone/build-fly/BuildTab.jsx");
check("mounted once in the drone Build tab, right below the power path, with the tab's one design",
  (tab.match(/<MotorInternalsView /g) || []).length === 1 && /<PowerPathView design=\{design\} \/><\/div>\r?\n\s*<div style=\{\{ marginTop: S\.md \}\}><MotorInternalsView design=\{design\} \/><\/div>/.test(tab));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE MOTOR INTERNALS GATE FAILED"); process.exit(1); }
console.log("DRONE MOTOR INTERNALS GATE PASSED");
