/* =====================================================================
   DRONE POWER PATH — the sized drone wired, cells to propeller, analysis only
   =====================================================================
   The power-path view (src/classes/drone/internals/) sits in the drone
   Build tab below the build. This gate holds it, on the app's default
   design and on designs the Build tab can make:

     1. THE SOURCES (pure):
        - NBS Handbook 100: the AWG law's two defining diameters (0000 is
          0.4600 in, 36 is 0.0050 in), its step ratio 1.122 932 2 (p. 6) and
          No. 16's 50.8 mil (p. 7); the copper's 0.017 241 ohm·mm²/m and
          0.003 93 per °C at 20 °C (pp. 3-4), typed here apart from the
          module's;
        - AN885's six-step sequence: every step one terminal high, one low,
          one off (p. 5); six steps, each changing one terminal (p. 8); so
          each lead conducts four steps of six, and its RMS is √(2/3) of
          the motor current;
        - every lead and cell-resistance quote is the catalogue's own words,
          and its numbers are the ones the plan uses.
     2. THE PLAN (power-path-plan.js, pure):
        - hover is the sizer's own point, figure for figure; the pack's
          rotor current is the sizer's discharge-check current;
        - the ceiling is the sizer's ceiling: its speed, its thrust, duty 1
          where the pack voltage binds and below 1 where the data edge does;
        - one rotor's bus power splits into the four parts and adds back;
        - the leads, the sag, the frequencies and the module's verdicts,
          each recomputed here from the typed constants;
        - a four-in-one board carries its motors' summed current;
        - parts that publish nothing say so; an unsized design gets a notice;
        - the reader's switches move it the right way and the sizing result
          is untouched.
     3. THE PANEL, RENDERED (the real PowerPathView.jsx), SI and imperial:
        the caveat first, every check and fact in its row, the bridge at
        step 1 with exactly A+ and B− on, no null/undefined/NaN, and each
        page in its own units.
     4. SOURCE: allowlisted imports; the plan reads the design only through
        droneSized(); the panel works out no number; nothing in the sizing
        imports the view; mounted once in the drone Build tab, below it.

   Each check was planted to fail (see the CHG-078 record).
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
import { assemblePack, publishedCellDcResistance } from "../src/classes/drone/battery.js";
import { cellRangesOf } from "../src/classes/drone/power-module.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import * as P from "../src/classes/drone/internals/power-path-plan.js";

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

/* ── 1. The sources ── */
console.log("1. The sources: NBS Handbook 100, AN885, the catalogue's own words");
const IN = 25.4, RHO20 = 0.017241, A20 = 0.00393;
check("AWG law (HB100 p. 6): No. 0000 is 0.4600 in and No. 36 is 0.0050 in, the step ratio 1.122 932 2",
  near(P.awgDiameterMm(-3), 0.46 * IN, 1e-12) && near(P.awgDiameterMm(36), 0.005 * IN, 1e-12)
  && Math.abs(P.awgDiameterMm(15) / P.awgDiameterMm(16) - 1.1229322) < 5e-8,
  `${(P.awgDiameterMm(-3) / IN).toFixed(4)} in, ${(P.awgDiameterMm(36) / IN).toFixed(4)} in, ratio ${(P.awgDiameterMm(15) / P.awgDiameterMm(16)).toFixed(7)}`);
check("No. 16 AWG is 50.8 mil (HB100 p. 7)", (P.awgDiameterMm(16) / IN * 1000).toFixed(1) === "50.8", `${(P.awgDiameterMm(16) / IN * 1000).toFixed(3)} mil`);
const ohmTyped = (awg, mm, t) => { const d = 0.005 * IN * 92 ** ((36 - awg) / 39); return RHO20 * (1 + A20 * (t - 20)) * (mm / 1000) / (Math.PI * d * d / 4); };
check("a conductor's resistance: 0.017 241 ohm·mm²/m over its area, × (1 + 0.003 93 (t − 20)) (HB100 pp. 3-4)",
  [[16, 500, 20], [16, 75, 60], [14, 100, 100], [12, 60, 20], [8, 230, 60]].every(([a, l, t]) => near(P.conductorOhm(a, l, t), ohmTyped(a, l, t), 1e-12))
  && near(P.conductorOhm(16, 1000, 100) / P.conductorOhm(16, 1000, 20), 1 + 0.00393 * 80, 1e-12),
  `16 AWG: ${(P.conductorOhm(16, 304.8 * 1000, 20)).toFixed(3)} ohm per 1,000 ft at 20 °C`);
const steps = P.AN885.steps;
const each = ["A", "B", "C"].map((t) => steps.filter(([h, l]) => h === t || l === t).length);
check("AN885 p. 5: every step one terminal high, one low, the third off",
  steps.length === 6 && steps.every(([h, l]) => h !== l && "ABC".includes(h) && "ABC".includes(l)));
check("AN885 p. 8: six steps an electrical cycle, each changing exactly one terminal, every terminal high twice and low twice",
  steps.every(([h, l], i) => { const [h2, l2] = steps[(i + 1) % 6]; return (h === h2) !== (l === l2); })
  && ["A", "B", "C"].every((t) => steps.filter(([h]) => h === t).length === 2 && steps.filter(([, l]) => l === t).length === 2));
check("each lead conducts four steps of six, so its RMS is √(2/3) of the motor current",
  each.every((n) => n === 4) && near(P.SIX_STEP_RMS, Math.sqrt(4 / 6), 1e-15), `${each.join(", ")} of 6`);
const leadRows = Object.entries(P.PUBLISHED_LEADS).map(([id, L]) => {
  const e = ESCS.find((x) => x.id === id), q = L.quote;
  const nums = (g) => g ? new RegExp(`${g.awg}AWG ${g.lengthMm}mm`).test(q) : true;
  return [id, !!e && (e.connectors ?? "").includes(q) && nums(L.input) && nums(L.phase) && (L.phase !== null || /no wires/.test(q))];
});
check("every lead the plan computes is the vendor's own gauge and length, word for word from the catalogue",
  leadRows.length >= 2 && leadRows.every(([, ok]) => ok), leadRows.map(([k, ok]) => `${k} ${ok}`).join(" · "));
const DCR = { "molicel-inr21700-p42a": [16, "DC (10A/1s) 16 mOhm"], "molicel-inr21700-p45b": [15, "DC (50% SOC) 15 mOhm"],
  "molicel-inr21700-p50b": [12.8, "DC (50% SOC) 12.8 mOhm"] };
const dcrRows = BATTERIES.map((b) => { const c = publishedCellDcResistance(b), want = DCR[b.id];
  return [b.id, want ? !!c && near(c.ohm, want[0] / 1000, 1e-15) && c.quote === want[1] && (b.internal_impedance ?? "").includes(c.quote) : c === null]; });
check("every cell resistance the sizer uses is the datasheet's DC figure, word for word from the catalogue, never its AC one; none for the rest",
  dcrRows.length === BATTERIES.length && dcrRows.every(([, ok]) => ok), dcrRows.map(([k, ok]) => `${k} ${ok}`).join(" · "));
const RANGES = { "holybro-pm02-v3": [[2, 12, null]], "holybro-pm06-v2": [[2, 14, null]], "holybro-pm07": [[2, 14, null]],
  "holybro-pm02d": [[2, 6, "LV"], [2, 12, "HV"]], "cuav-can-pmu": [[2, 15, null]], "cuav-hv-pm": [[3, 14, null]],
  "mauch-hs-200-hv": [[4, 14, null], [2, 6, null]], "matek-pdb-xt60": [[3, 4, null]] };
const rangesOf = (m) => JSON.stringify(cellRangesOf(m).map((r) => [r.min, r.max, r.variant]));
check("every power module's cell ranges, read from its printed range, every variant it prints",
  POWER_DISTRIBUTION.length === Object.keys(RANGES).length && POWER_DISTRIBUTION.every((m) => rangesOf(m) === JSON.stringify(RANGES[m.id])),
  POWER_DISTRIBUTION.map((m) => `${m.id} ${rangesOf(m)}`).join(" · "));

/* ── 2. The plan ── */
console.log("\n2. The plan, on the app's default design and on designs the Build tab makes");
const D = makeDesign(), R = D.result, before = JSON.stringify(R);
const H = P.powerPathPlan(D, { point: "hover" }, "SI"), C = P.powerPathPlan(D, { point: "ceiling" }, "SI");
const N = R.rotors, V = D.selection.packVoltageV, av = D.declared.avionicsPowerW;
const fact = (plan, k) => (plan.facts ?? []).find((x) => x.key === k)?.value ?? "";
const chk = (plan, k) => (plan.checks ?? []).find((x) => x.key === k) ?? {};
check("the default design is sized and the plan is drawn for it", D.ok && H.ready && C.ready, R.status);
check("hover is the sizer's own point: duty, bus current, motor current and terminal voltage as sized",
  fact(H, "duty") === R.hover.esc.duty.toFixed(3) && H.esc.busA === `${R.hover.esc.busCurrentA.toFixed(2)} A`
  && H.motor.amps === `${R.hover.motor.currentA.toFixed(2)} A` && H.motor.volts === `${R.hover.motor.voltageV.toFixed(2)} V`,
  `${fact(H, "duty")} · ${H.esc.busA} · ${H.motor.amps} · ${H.motor.volts}`);
const Vh = R.hover.pack.voltageV, packA = N * R.hover.esc.busCurrentA + av / Vh;
check("the pack's rotor current is the sizer's discharge-check current, and the avionics come on top, at the pack's loaded voltage",
  near(N * R.hover.esc.busCurrentA, R.packDischarge.currentA, 1e-12) && H.pack.amps === `${packA.toFixed(1)} A`
  && near(packA, R.hover.pack.currentA, 1e-12) && Vh < V,
  `${R.packDischarge.currentA.toFixed(3)} A + ${(av / Vh).toFixed(3)} A = ${H.pack.amps} at ${Vh.toFixed(3)} V of ${V.toFixed(1)} V printed`);
check("the ceiling is the sizer's: its speed and its thrust, at duty 1 where the pack voltage binds",
  R.thrustToWeight.voltageLimited === true && C.motor.rpm === `${R.thrustToWeight.atRpm.toLocaleString("en-US", { maximumFractionDigits: 0 })} rpm`
  && C.prop.thrust === `${R.thrustToWeight.maxThrustPerRotorN.toFixed(2)} N` && fact(C, "duty") === "1.000",
  `${C.motor.rpm} · ${C.prop.thrust} · duty ${fact(C, "duty")}`);
const D8 = makeDesign({ series: 8, motorModel: "KDE4213XF-360" }), C8 = P.powerPathPlan(D8, { point: "ceiling" }, "SI");
check("where the data edge binds (8S), the ceiling is the edge and its duty is below 1",
  D8.ok && D8.result.thrustToWeight.voltageLimited === false && Number(fact(C8, "duty")) < 1
  && C8.motor.rpm === `${D8.result.thrustToWeight.edgeRpm.toLocaleString("en-US")} rpm`, `${C8.motor?.rpm} duty ${fact(C8, "duty")}`);
check("one rotor's bus power splits into four parts that add back to it, at hover and at the ceiling",
  [H, C].every((p) => !!p.losses?.length && near(p.losses.reduce((s, x) => s + x.W, 0), p.busW, 1e-12) && p.losses.every((x) => x.W >= 0)),
  `${(H.losses ?? []).map((x) => x.W.toFixed(2)).join(" + ")} = ${H.busW?.toFixed(2)} W`);
const leadW = (I, Im, tC) => N * (I * I * 2 * ohmTyped(16, 500, tC) + 3 * (Im * Math.sqrt(2 / 3)) ** 2 * ohmTyped(16, 75, tC));
check("the published leads' loss: each input pair at the mean bus current, three motor leads at the six-step RMS",
  H.leadLoss && H.leadLoss.text === `${leadW(R.hover.esc.busCurrentA, R.hover.motor.currentA, 20).toFixed(2)} W`,
  `${H.leadLoss?.text}`);
const H100 = P.powerPathPlan(D, { point: "hover", tempC: 100 }, "SI");
check("a hotter conductor loses more, by HB100's coefficient",
  H100.leadLoss?.text === `${leadW(R.hover.esc.busCurrentA, R.hover.motor.currentA, 100).toFixed(2)} W` && H100.leadLoss?.share > H.leadLoss?.share,
  `${H.leadLoss?.text} → ${H100.leadLoss?.text}`);
const sag = (A) => A * 6 * 0.016 / 3;
check("the cells' sag is the sizer's: the pack current through 6 × 16 mΩ ÷ 3, and none where no resistance is published",
  fact(H, "sag").startsWith(`${sag(packA).toFixed(2)} V`) && near(sag(packA), R.hover.pack.sagV, 1e-9)
  && near(sag(R.thrustToWeight.packCurrentA), R.thrustToWeight.packSagV, 1e-9) && fact(C, "sag").startsWith(`${R.thrustToWeight.packSagV.toFixed(2)} V`)
  && fact(P.powerPathPlan(makeDesign({ cellId: "samsung-sdi-inr21700-50e" }), {}, "SI"), "sag") === "not published",
  fact(H, "sag"));
const fe = (rpm) => rpm / 60 * 14;
check("electrical frequency and step time from the 28 poles, and AN885's carrier from the ceiling's frequency",
  fact(H, "fe") === `${Math.round(fe(R.hover.rpm)).toLocaleString("en-US")} Hz · a step every ${Math.round(1e6 / (6 * fe(R.hover.rpm)))} µs`
  && fact(H, "pwmMin") === `≥ ${(10 * fe(R.thrustToWeight.atRpm) / 1000).toFixed(1)} kHz`, `${fact(H, "fe")} · ${fact(H, "pwmMin")}`);
check("the default power module: within its ratings in hover; above its 60 A continuous at the ceiling, within its 100 A burst; the sizer's check agrees",
  ["modCont", "modBurst", "modCells"].every((k) => chk(H, k).ok === true) && chk(C, "modCont").ok === false && chk(C, "modBurst").ok === true
  && chk(H, "modVolts").ok === null && R.powerModule.id === DESIGN_DEFAULTS.powerModuleId && R.powerModule.within === true
  && R.checks.powerModuleWithinLimits === true && near(R.powerModule.ceilingCurrentA, R.thrustToWeight.packCurrentA, 0)
  && C.module.amps === `${R.thrustToWeight.packCurrentA.toFixed(1)} A`, `${chk(C, "modCont").value} · ${chk(C, "modBurst").value}`);
const byMod = POWER_DISTRIBUTION.map((m) => [m, makeDesign({ powerModuleId: m.id })]);
const shorts = byMod.filter(([, d]) => d.ok).map(([m, d]) => [m, P.powerPathPlan(d, {}, "SI").module?.short ?? ""]);
check("the drawing's module box gets a name of at most 14 characters, the start of the module's own name, for every module the sizer sizes",
  shorts.length === 6 && shorts.every(([m, x]) => x.length > 0 && x.length <= 14 && m.model.startsWith(x.replace(/…$/, ""))), shorts.map(([, x]) => x).join(" · "));
const unmassed = byMod.filter(([m]) => m.mass_g == null);
check("a module that publishes no mass is refused, as any component whose mass is not published is",
  unmassed.length === 2 && unmassed.every(([, d]) => d.result.status === "infeasible" && d.result.reason === "a component mass is not published"),
  unmassed.map(([m, d]) => `${m.id}: ${d.result.detail}`).join(" · "));
const DM = makeDesign({ powerModuleId: "matek-pdb-xt60" }), M = P.powerPathPlan(DM, {}, "SI");
check("a 3S-4S, 18 V board under a 6S pack is flagged on both counts, and the sizer fails the mission on its cell range",
  chk(M, "modCells").ok === false && chk(M, "modVolts").ok === false && M.module?.ok === false
  && DM.result.powerModule.cellsWithin === false && DM.result.checks.powerModuleWithinLimits === false && DM.result.meetsMission === false,
  `${chk(M, "modCells").value} · ${chk(M, "modVolts").value}`);
const D4 = makeDesign({ escId: "HW-XROTOR-MICRO-40A-4IN1", rotors: 6 }), Q4 = P.powerPathPlan(D4, {}, "SI");
const I4 = D4.result.hover?.esc?.busCurrentA;
check("a four-in-one board carries its motors' summed current through its one input pair, and has no motor leads",
  D4.ok && JSON.stringify(P.boardsOf(D4.selection.esc, 6)) === "[4,2]"
  && Q4.leadLoss?.text === `${(((4 * I4) ** 2 + (2 * I4) ** 2) * 2 * ohmTyped(14, 100, 20)).toFixed(2)} W` && fact(Q4, "phLead") === "not published",
  `${Q4.leadLoss?.text} · ${fact(Q4, "phLead")}`);
const QT = P.powerPathPlan(makeDesign({ escId: "TM-ALPHA-60A-12S" }), {}, "SI");
check("an ESC that publishes no leads says so and computes none", fact(QT, "inLead") === "not published" && QT.leadLoss === null);
const bad = P.powerPathPlan(makeDesign({ payloadKg: 50 }), {}, "SI");
check("an unsized design gets a notice, not a drawing", bad.ready === false && /converged design/.test(bad.text), bad.kind);
check("analysis only: planning every point, module and temperature leaves the sizing result as it was",
  (() => { for (const point of ["hover", "ceiling"]) for (const tempC of [20, 60, 100]) P.powerPathPlan(D, { point, tempC }, "IMP"); return JSON.stringify(D.result) === before; })());

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered (the real PowerPathView.jsx), SI and imperial");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-power-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { PowerPathView } from ${abs("src/classes/drone/internals/PowerPathView.jsx")};\n`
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
const render = (design, sys) => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.PowerPathView, { design }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
const si = render(D, "SI"), imp = render(D, "IMP"), PI = P.powerPathPlan(D, {}, "IMP");
check("the panel renders on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 5000
  && ![si.txt, imp.txt].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
check("the caveat comes first, then the headline", si.html.indexOf("data-pp-caveat") > 0 && si.html.indexOf("data-pp-caveat") < si.html.indexOf("data-pp-headline")
  && si.txt.includes(P.POWER_PATH_CAVEAT) && si.txt.includes(H.headline));
check("every rating check and every fact is in its row, as planned",
  !!H.checks?.length && H.checks.every((c) => si.html.includes(`data-check="${c.key}"`) && si.txt.includes(c.value))
  && !!H.facts?.length && H.facts.every((x) => si.html.includes(`data-fact="${x.key}"`) && si.txt.includes(x.value))
  && !!PI.facts?.length && PI.facts.every((x) => imp.txt.includes(x.value)), `${H.checks?.length} checks, ${H.facts?.length} facts`);
const onSw = [...si.html.matchAll(/data-switch="([ABC][HL])" data-on="1"/g)].map((m) => m[1]).sort().join(",");
check("the bridge opens at step 1 with exactly A+ and B− on, and lists the six steps", onSw === "AH,BL" && /data-step="1"/.test(si.html)
  && [1, 2, 3, 4, 5, 6].every((i) => si.html.includes(`data-seq="${i}"`)), onSw);
const bridge = si.html.slice(si.html.indexOf("data-pp-bridge"), si.html.indexOf("</svg>", si.html.indexOf("data-pp-bridge")));
const corners = (bridge.match(/<path d="(M[\d.\s,L]+Z)"/)?.[1].match(/[\d.]+/g) ?? []).map(Number).reduce((a, v, i, all) => (i % 2 ? a : [...a, `${v},${all[i + 1]}`]), []);
const leads = [...bridge.matchAll(/<path d="(M[^"]+)" fill="none"[^>]*><\/path><circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => {
  let x = 0, y = 0; const start = m[1].match(/^M\s*([\d.]+)[\s,]+([\d.]+)/);
  for (const [, c, n] of m[1].matchAll(/([MHVL])\s*([\d.]+(?:[\s,]+[\d.]+)?)/g)) {
    const v = n.split(/[\s,]+/).map(Number);
    if (c === "M" || c === "L") [x, y] = v; else if (c === "H") x = v[0]; else y = v[0];
  }
  return { fromTap: !!start && +start[1] === +m[2] && +start[2] === +m[3], end: `${x},${y}` };
});
check("each motor lead runs from its own leg's tap to its own corner of the delta, three leads, three corners",
  corners.length === 3 && leads.length === 3 && leads.every((l) => l.fromTap && corners.includes(l.end)) && new Set(leads.map((l) => l.end)).size === 3,
  `corners ${corners.join(" ")} · ends ${leads.map((l) => l.end).join(" ")}`);
const tabNames = new Set([...read("src/classes/drone/build-fly/BuildTab.jsx").matchAll(/aria-label=(?:"([^"]+)"|\{([^}]+)\})/g)]
  .flatMap((m) => m[1] ? [m[1]] : [...m[2].matchAll(/"([^"]+)"/g)].map((q) => q[1])));
const ownNames = [...si.html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
check("the panel's step buttons have names of their own, not the Build tab's (one name, one control)",
  ownNames.length >= 2 && tabNames.size >= 2 && ownNames.every((n) => !tabNames.has(n)), ownNames.join(" · "));
const METRIC = /\d\s?(kg|mm|W|N|°C)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|lbf|in|hp|°F)(?![\p{L}\/²³])/u;
const siOther = si.txt.replace(/\d+ in \(\d+ mm\) x \d+ in \(\d+ mm\)/g, "").match(IMPERIAL), impOther = imp.txt.match(METRIC);
check("each page in its own units: no imperial figure on the SI page (bar the propeller's printed size, given in both), no metric one on the imperial page",
  !siOther && !impOther && /\d °C/.test(si.txt) && /\d °F/.test(imp.txt) && /\d hp/.test(imp.txt) && /\d lbf/.test(imp.txt),
  `${siOther?.[0] ?? "—"} · ${impOther?.[0] ?? "—"}`);

/* ── 4. Source ── */
console.log("\n4. Source");
const plan = read("src/classes/drone/internals/power-path-plan.js"), view = read("src/classes/drone/internals/PowerPathView.jsx");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
const PLAN_OK = ["../../../data/drone-components.js", "../rotor.js", "../motor.js", "../esc.js", "../../../lib/units.js"];
const VIEW_OK = ["react", "../../../lib/theme.js", "../../../ui/tokens.js", "../../../ui/primitives.jsx", "../../../lib/unit-system.jsx", "./power-path-plan.js"];
check("the plan and the panel import only what they are allowed", imports(plan).every((x) => PLAN_OK.includes(x)) && imports(view).every((x) => VIEW_OK.includes(x)),
  [...imports(plan), ...imports(view)].filter((x) => !PLAN_OK.includes(x) && !VIEW_OK.includes(x)).join(", ") || "all allowed");
check("the plan reads the design only through droneSized()", !/\bdesign\??\.[A-Za-z_]/.test(plan) && (plan.match(/droneSized\(design, "/g) || []).length >= 10);
check("the panel works out no number: no toFixed, toLocaleString or fixed() in it", !/toFixed|toLocaleString|\bfixed\(|convertDisplay|convertText/.test(view));
const sizingSrc = ["sizing.js", "design-state.js", "trade.js", "risk.js", "dynamics.js"].map((f) => read(`src/classes/drone/${f}`)).join("\n");
check("nothing in the sizing imports the view (analysis only)", !/internals\//.test(sizingSrc));
const tab = read("src/classes/drone/build-fly/BuildTab.jsx");
check("mounted once in the drone Build tab, below the build, with the tab's one design",
  (tab.match(/<PowerPathView /g) || []).length === 1 && /<PowerPathView design=\{design\} \/>/.test(tab) && tab.indexOf("<PowerPathView") > tab.lastIndexOf("</section>"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE POWER PATH GATE FAILED"); process.exit(1); }
console.log("DRONE POWER PATH GATE PASSED");
