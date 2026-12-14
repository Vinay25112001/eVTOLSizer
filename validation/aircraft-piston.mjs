/* =====================================================================
   AIRCRAFT PISTON — the sized trainer's engine, cylinder by cylinder
   =====================================================================
   The engine view (src/classes/aircraft/powerplant/) sits in the Build
   tab of the piston trainer too: the 172S's Lycoming IO-360-L2A scaled to
   the sizer's rated power at the sizer's propeller speed, its four
   cylinders turning through the four strokes in the L2A's firing order,
   with what the sizing asks of it in cruise. This gate holds it to:

     1. THE SOURCES, typed here apart from the module: EASA type
        certificate IM.E.032 Issue 03, FAA type certificate 3A12 Rev. 80,
        Lycoming's operator's manual 60297-12, MIT OpenCourseWare 2.61 and
        NASA's X-57 estimates; the sheet's own figures agree with each
        other (bore and stroke give its displacement, its rating in kW is
        its rating in hp), and the sizer's propeller is the 172S's.
     2. THE PLAN (piston-plan.js, pure), sized and analysed:
        - the engine gives the sizer's rated power at the sizer's propeller
          speed at the L2A's brake mean effective pressure (the same at
          both its ratings), in the L2A's proportions; at the C172S's own
          180 hp it is the L2A itself;
        - the cruise power, fuel flow and full-throttle power are the
          sizer's own, with its lapse; the fuel's energy closes; the
          efficiency ladder is the ideal and fuel-air cycles' at 8.5:1;
        - the propeller is momentum theory's at the sizer's own;
        - the sizer's fuel use and engine weight are set against
          Lycoming's table and both dry weights, as worked here apart;
        - the cylinders fire 180° apart in the L2A's order, one in each
          stroke at every crank angle;
        - the refusals refuse; the plan changes nothing and takes no
          what-if.
     3. THE PANEL, RENDERED in the real Build tab, SI and US: every fact,
        stroke and cylinder row and every note, no null/undefined/NaN, no
        figure of the other system, no what-if; the chart and the scene
        are labelled in the plan's words; the refusals' notices.
     4. SOURCE: allowlisted imports; the plan reads the sizing only
        through tf(); the scene reads no sizing and stands still under
        reduced motion; three.js and the scene load lazily; only the panel
        and the scene use the plan (analysis only).

   Each check was planted to fail (see the CHG-075 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import * as E from "../src/classes/aircraft/engine.js";
import * as P from "../src/classes/aircraft/powerplant/piston-plan.js";
import { pistonPowerRatio } from "../src/classes/trainer/performance.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const pc = (x, dp = 3) => `${(100 * x).toFixed(dp)} %`;
const FT = 0.3048, IN = 0.0254, LB = 0.45359237, HP = 745.6998715822702, KT = 1852 / 3600;

console.log("AIRCRAFT PISTON GATE");
console.log("========================================================================");

/* ── 1. The sources ── */
console.log("\n1. The sources, typed here apart");
/* EASA TCDS IM.E.032 Issue 03: p. 6 (bore, stroke, displacement, compression ratio of the L2A), p. 7 (overall length, width,
   height), p. 9 (dry weight), p. 12 (alternate rating, kW at rpm). FAA TCDS 3A12 Rev. 80 p. 28 (172S: IO-360-L2A, 180 hp,
   2,700 rpm limit, propeller diameter 75-76 in). Lycoming 60297-12: p. 2-2 (firing order, spark, drive, the two ratings), p. 2-8
   (dry weight), p. 3-14 (IO-360-L2A operating table: rpm, hp, US gal/h). MIT 2.61 lecture 6 p. 3 (Heywood's Fig. 5-9, the
   stoichiometric curve at r = 8.5 and its marked point at r = 10; 0.85 for the best real engine), lecture 3 (γ = 1.4).
   NASA X-57 (avgas lower heating value). */
const SHEET = { boreIn: 5.125, strokeIn: 4.375, dispIn3: 361.0, dispDm3: 5.916, boreMm: 130.2, strokeMm: 111.1, cr: 8.5,
  lengthMm: 757, widthMm: 848, heightMm: 631, dryLb: 268, dryKg: 122, altKw: 134, altRpm: 2700 };
const MANUAL = { firing: [1, 3, 2, 4], sparkBTC: 25, normal: [160, 2400], rated: [180, 2700], dryLb: 278,
  table: [[2180, 120, 8.8], [2080, 104, 7.6]] };
const FAA = { hp: 180, rpm: 2700, diaIn: [75, 76] };
const MITX = { gamma: 1.4, fuelAir: 0.435, fuelAirAt10: 0.46, realFrac: 0.85 }, LHV = 43.5e6;
const R = P.REF_ENGINE, T = P.TEMPLATE;
check("the reference engine is the type certificates' and Lycoming's, typed here apart",
  R.boreIn === SHEET.boreIn && R.strokeIn === SHEET.strokeIn && R.dispIn3 === SHEET.dispIn3 && R.dispDm3 === SHEET.dispDm3 && R.cr === SHEET.cr
  && R.lengthMm === SHEET.lengthMm && R.widthMm === SHEET.widthMm && R.heightMm === SHEET.heightMm && R.dryLb === SHEET.dryLb
  && R.cylinders === 4 && JSON.stringify(R.firing) === JSON.stringify(MANUAL.firing) && R.sparkBTC === MANUAL.sparkBTC
  && R.ratedHp === MANUAL.rated[0] && R.ratedRpm === MANUAL.rated[1] && R.normalHp === MANUAL.normal[0] && R.normalRpm === MANUAL.normal[1]
  && R.dryLbManual === MANUAL.dryLb && JSON.stringify(R.table.map(([, rpm, hp, g]) => [rpm, hp, g])) === JSON.stringify(MANUAL.table)
  && R.ratedHp === FAA.hp && R.ratedRpm === FAA.rpm && R.model === "IO-360-L2A");
{
  const vIn3 = (Math.PI / 4) * SHEET.boreIn ** 2 * SHEET.strokeIn * 4;
  const d = { disp: vIn3 / SHEET.dispIn3 - 1, dm3: (SHEET.dispIn3 * IN ** 3 * 1e3) / SHEET.dispDm3 - 1, bore: SHEET.boreIn * 25.4 - SHEET.boreMm,
    stroke: SHEET.strokeIn * 25.4 - SHEET.strokeMm, kw: (FAA.hp * HP) / 1e3 / SHEET.altKw - 1, kg: (SHEET.dryLb * LB) / SHEET.dryKg - 1 };
  check("the sheet agrees with itself: four cylinders of its bore and stroke sweep its displacement (in³ and dm³), its millimetres are its inches, its 180 hp is its 134 kW, its 268 lb its 122 kg",
    Math.abs(d.disp) < 2e-4 && Math.abs(d.dm3) < 1e-4 && Math.abs(d.bore) < 0.05 && Math.abs(d.stroke) < 0.05 && Math.abs(d.kw) < 0.005 && Math.abs(d.kg) < 0.005,
    `displacement ${pc(d.disp)}, ${pc(d.dm3)}; bore ${d.bore.toFixed(3)} mm, stroke ${d.stroke.toFixed(3)} mm; ${pc(d.kw)}; ${pc(d.kg)}`);
}
check("the efficiency template is MIT's and NASA's: γ 1.4, the fuel-air cycle 0.435 at 8.5:1 under its 0.46 at 10:1, 0.85 of it for the best real engine, avgas 43.5 MJ/kg",
  T.gamma === MITX.gamma && T.fuelAir === MITX.fuelAir && T.fuelAirCheck === MITX.fuelAirAt10 && T.realFrac === MITX.realFrac && T.lhv === LHV
  && T.fuelAir < T.fuelAirCheck && T.fuelAir < 1 - Math.pow(SHEET.cr, 1 - MITX.gamma));
{
  const d = Object.fromEntries(Object.entries(E.typeOf("trainer").defaults).map(([k, v]) => [k, v?.value ?? v]));
  check("the sizer's propeller is the 172S's: its diameter inside FAA's 75–76 in and its speed the 2,700 rpm limit; four cylinders at the L2A's 1:1 drive",
    d.propDiameterIn >= FAA.diaIn[0] && d.propDiameterIn <= FAA.diaIn[1] && d.propRpm === FAA.rpm, `${d.propDiameterIn} in at ${d.propRpm} rpm`);
}

/* ── 2. The plan ── */
console.log("\n2. The plan, the trainer, sized and analysed");
const val = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, v?.value ?? v]));
const CASES = {};
for (const mode of ["size", "analyse"]) {
  const t = E.typeOf("trainer");
  const params = mode === "size" ? { ...t.defaults } : { ...t.defaults, ...val(t.analysisInputs) };
  const result = E.designAircraft({ type: "trainer", mode, params });
  CASES[mode] = { mode, params, result, frozen: JSON.stringify(result) };
}
for (const c of Object.values(CASES)) c.plan = P.pistonPlan(c.result, undefined, "SI");
const live = Object.entries(CASES);
const raw = (c) => c.result.raw, inp = (c) => c.result.raw.inputs;
const cruiseOf = (c) => raw(c).cruise ?? raw(c).fuel.cruise;
check("the trainer gets a plan in both modes, of its kind and its scene; the jets and the turboprop get none",
  failing(live.map(([k, c]) => [k, (c.plan.ready && c.plan.kind === "piston" && c.plan.scene === "piston") || c.plan.kind])).length === 0
  && ["transport", "bizjet", "turboprop"].every((type) => P.pistonPlan(E.designAircraft({ type, mode: "size", params: { ...E.typeOf(type).defaults } })).kind === "not-piston"));
{
  const r = CASES.size.result, withRaw = (o) => ({ ...r, raw: { ...r.raw, ...o } });
  const nc = P.pistonPlan({ ...r, converged: false }), nh = P.pistonPlan(withRaw({ hp: 0 })), nr = P.pistonPlan(withRaw({ inputs: { ...r.raw.inputs, propRpm: undefined } }));
  const ncr = P.pistonPlan(withRaw({ fuel: { ...r.raw.fuel, cruise: undefined } }));
  check("the refusals: an unconverged sizing, no rated power, no propeller speed, no cruise power each refuse, with their notice",
    nc.kind === "not-converged" && [nh, nr, ncr].every((x) => x.kind === "no-engine" && !x.ready) && [nc, nh].every((x) => x.text.length > 40));
}
{
  const refVd = (Math.PI / 4) * (SHEET.boreIn * IN) ** 2 * (SHEET.strokeIn * IN) * 4;
  const bmepRated = (2 * MANUAL.rated[0] * HP) / (refVd * (MANUAL.rated[1] / 60)), bmepNormal = (2 * MANUAL.normal[0] * HP) / (refVd * (MANUAL.normal[1] / 60));
  check("the L2A's brake mean effective pressure is the same at its 180 hp, 2,700 rpm and its 160 hp, 2,400 rpm ratings, and the plan's is it",
    near(bmepRated, bmepNormal, 1e-12) && near(P.refEngine().bmep, bmepRated, 1e-12), `${(bmepRated / 1e5).toFixed(3)} bar`);
  check("the engine gives the sizer's rated power at the sizer's propeller speed at that pressure, in the L2A's proportions, four cylinders sweeping its displacement",
    failing(live.map(([k, c]) => { const e = c.plan.eng, N = inp(c).propRpm / 60;
      return [k, (near(e.P, raw(c).hp * HP, 1e-12) && e.rpm === inp(c).propRpm && near((e.Vd * bmepRated * N) / 2, e.P, 1e-12)
        && near(e.bore / e.stroke, SHEET.boreIn / SHEET.strokeIn, 1e-12) && near((Math.PI / 4) * e.bore ** 2 * e.stroke * 4, e.Vd, 1e-12)) || "off"]; })).length === 0,
    live.map(([k, c]) => `${k} ${(c.plan.eng.Vd * 1e3).toFixed(3)} L, ${(c.plan.eng.bore * 1e3).toFixed(1)} × ${(c.plan.eng.stroke * 1e3).toFixed(1)} mm`).join(", "));
  const a = CASES.analyse.plan.eng;
  check("at the analysed C172S's own 180 hp and 2,700 rpm the engine is the L2A itself: its displacement, bore and stroke",
    raw(CASES.analyse).hp === 180 && near(a.Vd, refVd, 1e-12) && near(a.bore, SHEET.boreIn * IN, 1e-12) && near(a.stroke, SHEET.strokeIn * IN, 1e-12),
    `${(a.Vd / IN ** 3).toFixed(2)} in³`);
}
check("the torque is the power over the shaft's angular speed, the mean piston speed twice the stroke per turn, and the clearance volume gives back the 8.5:1 compression ratio",
  failing(live.map(([k, c]) => { const e = c.plan.eng, N = inp(c).propRpm / 60;
    return [k, (near(e.torque * 2 * Math.PI * N, e.P, 1e-12) && near(e.Sp, 2 * e.stroke * N, 1e-12) && near(e.cylSwept * 4, e.Vd, 1e-12)
      && near((e.cylSwept + e.clearance) / e.clearance, SHEET.cr, 1e-12) && near(e.crank * 2, e.stroke, 1e-12)) || "off"]; })).length === 0);
check("cruise is the sizer's: its level-flight shaft power, its fuel use times that, at its fuel density",
  failing(live.map(([k, c]) => { const pl = c.plan.perf, cr = cruiseOf(c), p = inp(c);
    const lbh = p.sfc * cr.shaftHp, galh = lbh / p.fuelDensityLbGal;
    return [k, (near(pl.Pc, cr.shaftHp * HP, 1e-12) && near((pl.wf * 3600) / LB, lbh, 1e-12) && near((pl.volFlow * 3600) / 3.785411784e-3, galh, 1e-12)
      && near(pl.frac, cr.shaftHp / raw(c).hp, 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} ${cruiseOf(c).shaftHp.toFixed(2)} hp, ${(inp(c).sfc * cruiseOf(c).shaftHp).toFixed(2)} lb/h`).join(", "));
check("the fuel's energy closes: shaft power plus heat out is the fuel's power; the brake efficiency is the shaft power over it",
  failing(live.map(([k, c]) => { const pl = c.plan.perf;
    return [k, (near(pl.fuelPower, pl.wf * LHV, 1e-12) && near(pl.Pc + pl.heat, pl.fuelPower, 1e-12) && near(pl.etaB, pl.Pc / pl.fuelPower, 1e-12)) || "off"]; })).length === 0);
{
  const otto = 1 - Math.pow(SHEET.cr, 1 - MITX.gamma), best = MITX.realFrac * MITX.fuelAir;
  check("the efficiency ladder at 8.5:1: the ideal cycle over the fuel-air cycle over the best real engine over the sizer's brake efficiency",
    failing(live.map(([k, c]) => { const pl = c.plan.perf;
      return [k, (near(pl.otto, otto, 1e-12) && pl.fuelAir === MITX.fuelAir && near(pl.best, best, 1e-12) && otto > pl.fuelAir && pl.fuelAir > best && best > pl.etaB
        && pl.aboveBest === false) || "off"]; })).length === 0,
    `${pc(otto, 1)} > ${pc(MITX.fuelAir, 1)} > ${pc(best, 1)} > ${pc(CASES.size.plan.perf.etaB, 1)} (size), ${pc(CASES.analyse.plan.perf.etaB, 1)} (analyse)`);
}
{
  /* Loftin, NASA RP-1060, Fig. 6.28, as the sizer types it: [ft, ratio] */
  const LOFTIN = [[0, 1.0], [4000, 0.87], [8000, 0.75], [12000, 0.645], [16000, 0.55], [20000, 0.47]];
  const c = CASES.size, pl = c.plan, cd = pl.chartData;
  check("power with altitude is the sizer's own lapse: the one it applied at its cruise altitude, every 1,000 ft of the chart to the figure's end, through Loftin's points",
    pl.perf.lapse === raw(c).cruiseAltitudePowerRatio && near(pl.perf.Pavail, pl.perf.lapse * pl.eng.P, 1e-12) && near(pl.perf.margin, pl.perf.Pavail / pl.perf.Pc - 1, 1e-12)
    && cd.curve.every((q, i) => near(q.altM, i * 1000 * FT, 1e-12) && near(q.P, pistonPowerRatio(i * 1000) * pl.eng.P, 1e-12))
    && !isFinite(pistonPowerRatio(cd.curve.length * 1000)) && LOFTIN.every(([ft, r]) => near(cd.curve[ft / 1000].P, r * pl.eng.P, 1e-12))
    && near(cd.cruise.P, pl.perf.Pc, 1e-12) && near(cd.setting, inp(c).cruisePowerFrac * pl.eng.P, 1e-12),
    `at ${inp(c).cruiseAltFt} ft: ${pl.perf.lapse.toFixed(4)}, full throttle ${(pl.perf.Pavail / HP).toFixed(2)} hp against ${(pl.perf.Pc / HP).toFixed(2)} hp needed (${pc(pl.perf.margin, 2)})`);
}
check("the propeller is momentum theory's at the sizer's own: thrust η·P/V at the standard-day density, induced velocity from T = 2ρA(V+v)v, ideal efficiency above the sizer's, tip Mach at the rated speed",
  failing(live.map(([k, c]) => { const pr = c.plan.prop, p = inp(c), h = p.cruiseAltFt * FT;
    const rho = 1.225 * Math.pow(1 - (0.0065 * h) / 288.15, 4.25588), V = p.cruiseKt * KT, D = p.propDiameterIn * IN, A = (Math.PI * D * D) / 4;
    const Tp = (p.etaCruise * cruiseOf(c).shaftHp * HP) / V, v = pr.vi;
    return [k, (near(pr.rho, rho, 2e-4) && near(pr.Tprop, Tp, 1e-12) && near(2 * pr.rho * A * (V + v) * v, Tp, 1e-9) && near(pr.etaIdeal, V / (V + v), 1e-12)
      && pr.etaIdeal > p.etaCruise && near(pr.MtipStatic, ((2 * Math.PI * p.propRpm) / 60) * (D / 2) / 340.294, 2e-4) && pr.D === D && pr.blades === p.propBlades) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} thrust ${(c.plan.prop.Tprop / 4.4482216152605).toFixed(1)} lbf, ideal ${pc(c.plan.prop.etaIdeal, 1)}, tip Mach ${c.plan.prop.MtipStatic.toFixed(3)}`).join(", "));
{
  const c = CASES.size, p = inp(c), pl = c.plan;
  const gaps = MANUAL.table.map(([, hp, g]) => (p.sfc * hp) / p.fuelDensityLbGal / g - 1);
  const w = p.engineLbPerHp * MANUAL.rated[0];
  check("the checks are worked here apart: the sizer's fuel use at Lycoming's two cruise settings, and its engine weight at the L2A's rating against both dry weights",
    pl.tableCheck.every((t, i) => near(t.gap, gaps[i], 1e-12) && t.hp === MANUAL.table[i][1] && t.gph === MANUAL.table[i][2])
    && near(pl.weightCheck.lb, w, 1e-12) && near(pl.weightCheck.vsTc, w / SHEET.dryLb - 1, 1e-12) && near(pl.weightCheck.vsManual, w / MANUAL.dryLb - 1, 1e-12),
    `fuel ${gaps.map((g) => pc(g, 2)).join(", ")}; weight ${w} lb: ${pc(w / SHEET.dryLb - 1, 2)} on 268, ${pc(w / MANUAL.dryLb - 1, 2)} on 278`);
  check("the sizer's default fuel use is within 3 % of Lycoming's table at both cruise settings, and its default engine weight within 3 % of both dry weights",
    gaps.every((g) => Math.abs(g) < 0.03) && Math.abs(w / SHEET.dryLb - 1) < 0.03 && Math.abs(w / MANUAL.dryLb - 1) < 0.03);
  check("the masses shown are the sizer's groups",
    failing(live.map(([k, c2]) => { const g = raw(c2).groups, m = c2.plan.masses;
      return [k, (near(m.engine, g.engine * LB, 1e-12) && near(m.section, g.engineSection * LB, 1e-12) && near(m.propeller, g.propeller * LB, 1e-12)) || "off"]; })).length === 0);
}
{
  const cyl = CASES.size.plan.cyls, order = MANUAL.firing;
  let spread = true;
  for (let th = 0; th < 720; th += 0.5) {
    const ids = new Set(cyl.map((c) => P.strokeAt(c, th).stroke.id));
    if (ids.size !== 4) spread = false;
  }
  const len = Object.fromEntries(P.STROKES.map((s) => [s.id, 0]));
  for (let th = 0; th < 720; th += 1) len[P.strokeAt(cyl[0], th).stroke.id]++;
  check("the cylinders fire 180° apart in the L2A's order, odd numbers on the right; at every crank angle the four are in four different strokes, each stroke 180°",
    cyl.length === 4 && cyl.every((c) => c.fire === 180 * order.indexOf(c.n) && c.side === (c.n % 2 ? "right" : "left")) && spread
    && Object.values(len).every((n) => n === 180) && P.strokeAt(cyl[0], 0).stroke.id === "power" && P.strokeAt(cyl[0], 719).stroke.id === "compression",
    cyl.map((c) => `${c.n}@${c.fire}°`).join(" "));
}
check("analysis only: the plan leaves the sizing untouched and takes no what-if",
  failing(live.map(([k, c]) => [k, (JSON.stringify(c.result) === c.frozen
    && JSON.stringify(P.pistonPlan(c.result, { t4: 1900, opr: 40, view: "section" }, "SI")) === JSON.stringify(c.plan) && c.plan.whatIf === false
    && !c.plan.ui.t4 && !c.plan.ui.opr && !c.plan.ui.ramp) || "off"])).length === 0);
check("the drawn engine is the L2A's size scaled with its bore, and the scene's bore, stroke, crank, compression ratio, spark angle and cylinders are the plan's",
  failing(live.map(([k, c]) => { const pl = c.plan, fp = pl.fp, s = pl.eng.s;
    return [k, (near(fp.L, (SHEET.lengthMm / 1e3) * s, 1e-12) && near(fp.W, (SHEET.widthMm / 1e3) * s, 1e-12) && near(fp.H, (SHEET.heightMm / 1e3) * s, 1e-12)
      && fp.bore === pl.eng.bore && fp.stroke === pl.eng.stroke && fp.crank === pl.eng.crank && fp.cr === SHEET.cr && fp.sparkBTC === MANUAL.sparkBTC
      && fp.cyls === pl.cyls && fp.prop === pl.prop) || "off"]; })).length === 0);
check("every fact carries its basis, and every source fact names its document's page",
  failing(live.map(([k, c]) => [k, c.plan.facts.every((f) => ["sized", "source", "derived"].includes(f.basis) && f.src.length > 10 && (f.basis !== "source" || /p\. \d/.test(f.src)))
    || c.plan.facts.find((f) => !["sized", "source", "derived"].includes(f.basis) || (f.basis === "source" && !/p\. \d/.test(f.src)))?.k])).length === 0,
  `${CASES.size.plan.facts.length} facts`);

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered in the Build tab");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".aircraft-piston-"));
const abs = (p) => JSON.stringify(join(process.cwd(), p).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), [
  `export { AircraftBuildTab } from ${abs("src/classes/aircraft/build-fly/BuildTab.jsx")};`,
  `export { UnitSystemProvider } from ${abs("src/lib/unit-system.jsx")};`,
  `export { EngineView } from ${abs("src/classes/aircraft/powerplant/EngineView.jsx")};`,
].join("\n"));
let UI;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  globalThis.window = { location: { search: "", pathname: "/", hash: "" }, history: { replaceState() {} }, addEventListener() {}, removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  UI = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const BAD = /\b(null|undefined|NaN|Infinity)\b|\[object Object\]/;
/* a figure in the other system's units: the jets' list, with the piston engine's torque, volume, fuel and pressure units */
const OTHER = {
  SI: /\d\s?(lbf·ft|lbf|psi|hp|lb\/s|lb\/h|lb\/\(hp·h\)|ft\/s|ft²|gal\/h|gal|in³|°R|Btu|ft|lb|in)(?![\p{L}\/²³])/u,
  IMP: /\d\s?(kN|kPa|kW|kg\/s|kg\/h|m\/s|m²|mm|kg|K|kJ|N·m|L\/h|L|bar|g\/\(kW·h\)|m)(?![\p{L}\/²³])/u,
};
const render = (result, sys, alone = false) => {
  globalThis.window.location.search = `?units=${sys}`;
  let html = "", err = null;
  const inner = alone ? React.createElement(UI.EngineView, { result }) : React.createElement(UI.AircraftBuildTab, { result, setTab() {} });
  try { html = renderToStaticMarkup(React.createElement(UI.UnitSystemProvider, null, inner)); }
  catch (e) { err = e.message; }
  const i = html.indexOf('aria-label="The sized engine"');
  const view = i < 0 ? "" : html.slice(html.lastIndexOf("<section", i));
  return { html, view, txt: text(view), err };
};
for (const sys of ["SI", "IMP"]) {
  const RR = live.map(([k, c]) => [k, c, P.pistonPlan(c.result, undefined, sys), render(c.result, sys)]);
  check(`${sys}: the trainer renders its engine view with the headline, every fact, stroke and cylinder row, the captions, the stroke key and every note, no what-if and no null/undefined/NaN`,
    failing(RR.map(([k, , pl, r]) => [k, (!r.err && r.view.includes('data-engine-view="piston"') && !BAD.test(r.txt) && r.txt.includes(pl.ui.headline)
      && ["data-engine-facts", "data-engine-stations", "data-engine-components", "data-engine-ts", "data-engine-notes"].every((a) => r.view.includes(a))
      && pl.facts.every((f) => r.txt.includes(`${f.k} ${f.v}`) && r.txt.includes(f.src)) && r.txt.includes(pl.ui.factsCaption)
      && pl.ui.stations.rows.every((s) => r.txt.includes([s.name, ...s.cells, s.note].join(" "))) && r.txt.includes(pl.ui.stations.caption)
      && pl.ui.components.rows.every((s) => r.txt.includes([s.name, ...s.cells, s.stagesText].join(" "))) && r.txt.includes(pl.ui.components.caption)
      && r.txt.includes(`${pl.ui.swatches.title} ${pl.ui.swatches.items.map((x) => x.name).join(" ")}`)
      && pl.notes.every((n) => r.txt.includes(n)) && !/Turbine inlet|Pressure ratio|Gas total temperature|What-if/.test(r.txt)) || r.err || (r.txt.match(BAD) || ["missing"])[0]])).length === 0,
    `size ${RR[0][3].view.length} chars`);
  const leak = (r) => { const m = r.txt.match(OTHER[sys]); return !m || r.txt.slice(Math.max(0, m.index - 60), m.index + 12); };
  check(sys === "SI" ? "SI: no imperial figure in the engine view" : "IMP: no metric figure in the engine view",
    failing(RR.map(([k, , , r]) => [k, leak(r)])).length === 0, failing(RR.map(([k, , , r]) => [k, leak(r)])).slice(0, 2).join(" | "));
  const [, , pl, w] = RR[0];
  check(`${sys}: the chart carries the full-throttle line and the cruise point with a hover text for every point, both reference lines, its axis titles and caption; the chart, the scene and the view buttons are the plan's`,
    !w.err && pl.ui.chart.series.length === 2 && pl.ui.chart.series.every((s) => w.txt.includes(s.name) && s.dots.every((d) => w.txt.includes(d.tip)))
    && pl.ui.chart.isobars.length === 2 && pl.ui.chart.isobars.every((b) => w.txt.includes(b.label)) && w.txt.includes(pl.ui.chart.xTitle) && w.txt.includes(pl.ui.chart.yTitle)
    && w.txt.includes(pl.ui.chart.caption) && w.txt.includes(pl.ui.chart.refLegend)
    && w.view.includes(`aria-label="${attr(pl.ui.chart.aria)}"`) && w.view.includes(`aria-label="${attr(pl.ui.sceneLabel)}"`) && /piston/.test(pl.ui.sceneLabel)
    && pl.ui.views.every(([, l]) => w.view.includes(`>${l}</button>`)));
}
{
  const tr = CASES.size.result;
  const nc = render({ ...tr, converged: false }, "SI", true);
  const others = ["transport", "bizjet", "turboprop"].map((type) => render(E.designAircraft({ type, mode: "size", params: { ...E.typeOf(type).defaults } }), "SI", true));
  check("the view on its own: an unconverged trainer gets its notice and no engine; the jets and the turboprop get their own engine, not this one",
    /data-engine-notice="not-converged"/.test(nc.html) && !/data-engine-view/.test(nc.html) && !nc.err && !BAD.test(text(nc.html))
    && others.every((o) => !o.err && /data-engine-view="/.test(o.html) && !/data-engine-view="piston"/.test(o.html)));
}

/* ── 4. Source ── */
console.log("\n4. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const PP = "src/classes/aircraft/powerplant/";
  const want = {
    "piston-plan.js": ["../../../engine/atmosphere.js", "../../trainer/performance.js", "./turbofan-plan.js"],
    "piston-scene.js": ["../../../panels/cutaway/kit.js", "./piston-plan.js", "three"],
  };
  const off = Object.entries(want).filter(([f, w]) => JSON.stringify(imports(read(PP + f))) !== JSON.stringify([...w].sort())).map(([f]) => `${f}: ${imports(read(PP + f)).join(", ")}`);
  check("each module imports only its allowlist: the plan the atmosphere, the sizer's lapse and the jet plan's shared units; the scene three, the kit and the plan's strokes",
    off.length === 0, off.join(" | "));
  const plan = strip(read(PP + "piston-plan.js"));
  const used = [...plan.matchAll(/tf\(result, "(\w+)"\)/g)].map((m) => m[1]);
  const rest = plan.replace(/export function tf\(result, k\)/, "").replace(/return result\?\.\[k\];/, "").replace(/return result\?\.raw\?\.\[k\];/, "")
    .replace(/tf\(result, "\w+"\)/g, "").replace(/export function pistonPlan\(result,/, "");
  check("the plan reads the sizing only through tf(), and every field it names is in PISTON_FIELDS and every listed field is read",
    !/\bresult\b/.test(rest) && used.every((k) => P.PISTON_FIELDS.includes(k)) && P.PISTON_FIELDS.every((k) => used.includes(k)),
    `${new Set(used).size} fields${(rest.match(/.{0,40}\bresult\b.{0,20}/) || [""])[0]}`);
  const scene = strip(read(PP + "piston-scene.js")), kit = read("src/panels/cutaway/kit.js");
  check("the scene reads no sizing (only the plan it is handed) and takes only the strokes from the plan module; it stands still under reduced motion",
    !/\bresult\b|\.raw\b|\btf\(/.test(scene) && /^import \{ STROKES, strokeAt \} from "\.\/piston-plan\.js";$/m.test(scene)
    && /prefers-reduced-motion: reduce/.test(kit) && /if \(!S \|\| st\.reduced\) return;/.test(scene));
  const panel = strip(read(PP + "EngineView.jsx"));
  check("three.js stays lazy: the panel fetches the piston scene by a dynamic import and imports it nowhere statically",
    /import\(\s*["']\.\/piston-scene\.js["']\s*\)/.test(panel)
    && !/^\s*import\b[^;]*?from\s+["'][^"']*piston-scene\.js["']/m.test(panel) && !/^\s*import\s*["'][^"']*piston-scene\.js["']/m.test(panel));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const who = (re) => walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && re.test(strip(readFileSync(f, "utf8")))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  const PPs = "classes/aircraft/powerplant/";
  const usersOf = (name) => {
    const n = name.replace(/\./g, "\\.");
    return [...new Set([...who(new RegExp(`["'][^"'\\n]*powerplant/${n}["']`)),
      ...who(new RegExp(`["']\\./${n}["']`)).filter((f) => f.startsWith(PPs))])].sort();
  };
  const users = { plan: usersOf("piston-plan.js"), scene: usersOf("piston-scene.js") };
  check("analysis only: only the panel and the scene use the piston plan, and only the panel names the scene",
    JSON.stringify(users.plan) === JSON.stringify([PPs + "EngineView.jsx", PPs + "piston-scene.js"]) && JSON.stringify(users.scene) === JSON.stringify([PPs + "EngineView.jsx"]),
    Object.entries(users).map(([k, v]) => `${k}: ${v.join(", ")}`).join(" | "));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
