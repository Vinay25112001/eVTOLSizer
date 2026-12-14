/* =====================================================================
   AIRCRAFT TURBOPROP — the sized regional turboprop's engine, station
   by station
   =====================================================================
   The engine view (src/classes/aircraft/powerplant/) sits in the Build
   tab of the regional turboprop too: a free-turbine engine of the PW127
   class (three spools, two centrifugal compressors, a two-stage power
   turbine driving the propeller through a reduction gearbox), run as
   pyCycle's multi-spool turboshaft without its axial stage. This gate
   holds it to:

     1. pyCycle'S PUBLISHED RUN: the multi-spool turboshaft benchmark
        (OpenMDAO/pyCycle commit ee7e161, example_cycles/tests/
        benchmark_multi_spool_turboshaft.py), the example's own
        specification typed here and the fuel taken as its elements, as
        pyCycle takes it: air flow, pressure ratios, nozzle Mach, PSFC and
        compressor exit temperature within bounds; complete combustion
        reads the fuel-air ratio low, as it does for the jets.
     2. THE PLAN (turboprop-plan.js, pure), sized and analysed:
        - the design shaft power is the sizer's take-off shaft power times
          the lapse the sizer applies at cruise, at its cruise altitude
          and Mach; the power turbine delivers it over the gearbox's 99 %;
        - NASA's state-of-the-art values (Antcliff et al., AIAA 2016-1028,
          Table 1) and the type-certificate sheet (EASA IM.E.041 Issue 07)
          are typed here apart from the module's, and reach the cycle
          unchanged;
        - mass and energy close; each spool balances; the stage split
          ends on each turbine's exit;
        - the propeller is momentum theory's at the sizer's diameter,
          speed and efficiency; the torque is the power over the shaft
          speed; the slipstream tubes keep their mass flow;
        - the flow path carries the cycle's areas;
        - NASA's static take-off point is reproduced within bounds;
        - the what-ifs move the cycle the right way and leave the sizing
          untouched; the refusals refuse.
     3. THE PANEL, RENDERED in the real Build tab, SI and US: every fact,
        station and component row and every note, no null/undefined/NaN,
        no figure of the other system; the chart and the scene's labels
        are the plan's; the refusals' notices; the trainer gets its piston
        engine (aircraft-piston.mjs's), not this one.
     4. SOURCE: allowlisted imports; the plan reads the sizing only
        through tf(); the scene reads no sizing and stands still under
        reduced motion; three.js and the scene load lazily; only the panel
        uses the plan and the scene (analysis only).

   Each check was planted to fail (see the CHG-074 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import * as E from "../src/classes/aircraft/engine.js";
import * as TH from "../src/classes/aircraft/powerplant/thermo.js";
import * as C from "../src/classes/aircraft/powerplant/cycle.js";
import * as P from "../src/classes/aircraft/powerplant/turboprop-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const rel = (a, b) => Math.abs(a / b - 1);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const pc = (x) => `${(100 * x).toFixed(3)} %`;
const FT = 0.3048, LB = 0.45359237, LBF = 4.4482216152605, HP = 745.6998715822702, R_DEG = 1.8;

console.log("AIRCRAFT TURBOPROP GATE");
console.log("========================================================================");

/* ── 1. pyCycle ── */
console.log("\n1. pyCycle's multi-spool turboshaft (commit ee7e161), fuel as its elements");
{
  /* example_cycles/multi_spool_turboshaft.py: the design point and every cycle parameter */
  const spec = {
    altM: 28000 * FT, M0: 0.5, power: 1800 * HP, nozzlePR: 1.1, lpcPR: 5.0, hpcAxiPR: 3.0, hpcPR: 2.7, T4: 2740 / R_DEG,
    eta: { lpc: 0.89, hpcAxi: 0.89, hpc: 0.88, hpt: 0.89, lpt: 0.9, pt: 0.85 }, recovery: 1.0, Cv: 0.99, bld25After: "hpcAxi",
    dPqP: { duct1: 0, icduct: 0.002, duct6: 0, burner: 0.05, duct43: 0.0051, itduct: 0, duct12: 0 },
    bleeds: { cool1: { fracW: 0.024 }, cool2: { fracW: 0.0146 }, cool3: { fracW: 0.1705 }, cool4: { fracW: 0.1209 } },
    coolingEntry: { cool1: 1.0, cool2: 0.0, cool3: 1.0, cool4: 0.0 }, fuel: TH.FUELS.elements,
  };
  /* tests/benchmark_multi_spool_turboshaft.py, its reg_data: lbm/s, —, —, —, —, —, —, lbm/(hp h), °R */
  const REF = { W: 10.774726815, OPR: 40.419000000000004, FAR: 0.0213592428, hptPR: 4.23253914, lptPR: 1.978929924, ptPR: 4.919002289,
    MN: 0.37581601, PSFC: 0.313564855, Tt3: 1377.8012797 };
  const r = C.turbopropDesign(spec);
  const got = { W: r.W / LB, OPR: r.OPR, FAR: r.bur.far, hptPR: r.hpt.PR, lptPR: r.lpt.PR, ptPR: r.pt.PR, MN: r.nz.M,
    PSFC: (r.PSFC * 3600 * HP) / LB, Tt3: r.d6.Tt * R_DEG };
  const d = Object.fromEntries(Object.keys(REF).map((k) => [k, got[k] / REF[k] - 1]));
  const show = (ks) => ks.map((k) => `${k} ${pc(d[k])}`).join(", ");
  check("the specification passes through: the pressure ratio is the three compressors' product with the duct loss, the power turbine gives the 1,800 hp asked",
    Math.abs(d.OPR) < 1e-9 && near(r.power, 1800 * HP, 1e-12) && near(r.Wfuel / r.power, r.PSFC, 1e-12), `${show(["OPR"])}, power ${(r.power / HP).toFixed(6)} hp`);
  check("the air flow, the three turbines' pressure ratios and the nozzle Mach number are pyCycle's (0.7 %, 0.4 %, 0.4 %, 0.6 %, 0.05 %)",
    Math.abs(d.W) < 0.007 && Math.abs(d.hptPR) < 0.004 && Math.abs(d.lptPR) < 0.004 && Math.abs(d.ptPR) < 0.006 && Math.abs(d.MN) < 0.0005,
    show(["W", "hptPR", "lptPR", "ptPR", "MN"]));
  check("the fuel used per shaft power and the compressor exit temperature are pyCycle's (0.1 %, 0.01 %)",
    Math.abs(d.PSFC) < 0.001 && Math.abs(d.Tt3) < 0.0001, show(["PSFC", "Tt3"]));
  check("complete combustion reads the fuel-air ratio low against pyCycle's equilibrium, by 0.30 to 0.65 %, as it does for the jets",
    d.FAR < -0.003 && d.FAR > -0.0065, show(["FAR"]));
}

/* ── 2. The plan ── */
console.log("\n2. The plan, the regional turboprop, sized and analysed");
const val = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, v?.value ?? v]));
const CASES = {};
for (const mode of ["size", "analyse"]) {
  const t = E.typeOf("turboprop");
  const params = mode === "size" ? { ...t.defaults } : { ...t.defaults, ...val(t.analysisInputs) };
  const result = E.designAircraft({ type: "turboprop", mode, params });
  CASES[mode] = { mode, params, result, frozen: JSON.stringify(result) };
}
for (const c of Object.values(CASES)) c.plan = P.turbopropPlan(c.result, undefined, "SI");
const live = Object.entries(CASES);
const shpOf = (c) => c.result.raw.shpEach ?? c.result.raw.inputs.shpEach;
const T = P.TEMPLATE, REF = P.REF_ENGINE;
check("the turboprop gets a plan in both modes, of its kind and its scene; the trainer and both jets get none",
  failing(live.map(([k, c]) => [k, (c.plan.ready && c.plan.kind === "turboprop" && c.plan.scene === "turboprop") || c.plan.kind])).length === 0
  && ["trainer", "transport", "bizjet"].every((type) => P.turbopropPlan(E.designAircraft({ type, mode: "size", params: { ...E.typeOf(type).defaults } })).kind === "not-turboprop"));
check("the design shaft power is the sizer's take-off shaft power times its cruise lapse, at its cruise altitude and Mach; the power turbine gives it over the gearbox's 99 %",
  failing(live.map(([k, c]) => { const p = c.result.raw.inputs, cr = c.result.raw.cruise, pl = c.plan, r = pl.r;
    return [k, (near(pl.perf.Pshaft, shpOf(c) * HP * cr.lapse, 1e-12) && near(r.power * 0.99, pl.perf.Pshaft, 1e-12) && r.spec.altM === cr.altM
      && r.spec.M0 === p.cruiseMach && pl.B.lapse === cr.lapse) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} ${(c.plan.perf.Pshaft / 1e3).toFixed(1)} kW at lapse ${c.plan.B.lapse.toFixed(4)}`).join(", "));
{
  /* Antcliff et al., AIAA 2016-1028, p. 3, Table 1 (state of the art) and Table 2; NASA CR-159355 p. 104; pyCycle's example for the rest */
  const ANT = { T4R: 2860, recovery: 0.975, eta: { lpc: 0.86, hpc: 0.86, hpt: 0.85, lpt: 0.85, pt: 0.85 }, burnerLoss: 0.07, etaBurner: 0.95, Cv: 0.975,
    cooling: { "HPC-IGV": 0.05, "HPC-HPT": 0.025, "LPC-LPT": 0.035 }, check: { shp: 2400, Wlbs: 12.15, Fjet: 287, psfc: 0.474 }, cruisePsfc: 0.432, gearbox: 0.99 };
  const PYC_MN = { inlet: 0.4, lpc: 0.3, icduct: 0.3, hpc: 0.2, duct6: 0.2, burner: 0.15, hpt: 0.3, duct43: 0.3, lpt: 0.4, itduct: 0.4, pt: 0.4 };
  const typed = near(T.T4 * R_DEG, ANT.T4R, 1e-12) && T.recovery === ANT.recovery && JSON.stringify(T.eta) === JSON.stringify(ANT.eta)
    && T.dPqP.burner === ANT.burnerLoss && T.etaBurner === ANT.etaBurner && T.Cv === ANT.Cv && T.bleeds.cool3.fracW === ANT.cooling["HPC-IGV"]
    && T.bleeds.cool4.fracW === ANT.cooling["HPC-HPT"] && T.bleeds.cool2.fracW === ANT.cooling["LPC-LPT"] && T.bleeds.cool1.fracW === 0
    && near(T.check.power, ANT.check.shp * HP, 1e-12) && near(T.check.W, ANT.check.Wlbs * LB, 1e-12) && near(T.check.Fjet, ANT.check.Fjet * LBF, 1e-12)
    && near(T.check.psfc, (ANT.check.psfc * LB) / (HP * 3600), 1e-12) && near(T.cruisePsfc, (ANT.cruisePsfc * LB) / (HP * 3600), 1e-12)
    && T.etaGearbox === ANT.gearbox && T.nozzlePR === 1.1 && JSON.stringify(T.MN) === JSON.stringify(PYC_MN)
    && JSON.stringify(T.dPqP) === JSON.stringify({ duct1: 0, icduct: 0.002, duct6: 0, burner: 0.07, duct43: 0.0051, itduct: 0, duct12: 0 });
  check("the template is NASA's: Antcliff's Table 1 and Table 2, the 1980 Lockheed study's 99 % gearbox, pyCycle's duct losses and Mach numbers, typed here apart",
    typed);
  /* EASA TCDS IM.E.041 Issue 07, pp. 9-15, PW127M; the stage counts and the take-off pressure ratio Antcliff's (p. 3, Table 2) */
  const SHEET = { model: "PW127M", takeoffW: 2051e3, lengthMm: 2130, widthMm: 720, dryKg: 481.7, shaftRpm: 1212, hpRpm: 34360, lpRpm: 28870, torqueNm: 17354,
    ittC: 800, stages: { lpc: 1, hpc: 1, hpt: 1, lpt: 1, pt: 2 }, opr: 14.7 };
  check("the reference engine is the sheet's: EASA TCDS IM.E.041 Issue 07 (PW127M), with Antcliff's stage counts and take-off pressure ratio",
    Object.entries(SHEET).every(([f, v]) => JSON.stringify(REF[f]) === JSON.stringify(v)), Object.entries(SHEET).filter(([f, v]) => JSON.stringify(REF[f]) !== JSON.stringify(v)).map(([f]) => f).join(", "));
}
check("the template reaches the cycle unchanged: the pressure ratio, the turbine inlet temperature, five efficiencies, the cooling; the two compressors share the ratio; no axial stage",
  failing(live.map(([k, c]) => { const r = c.plan.r;
    return [k, (near(r.OPR, REF.opr, 1e-10) && r.bur.out.Tt === T.T4 && r.lpc.eta === T.eta.lpc && r.hpc.eta === T.eta.hpc && r.hpt.eta === T.eta.hpt
      && r.lpt.eta === T.eta.lpt && r.pt.eta === T.eta.pt && r.lpc.PR === r.hpc.PR && r.spec.hpcAxiPR === 1 && r.spec.bld25After === "lpc"
      && r.spec.hpx === 0 && r.spec.Cv === T.Cv && JSON.stringify(r.spec.bleeds) === JSON.stringify(T.bleeds)) || "off"]; })).length === 0);
check("mass closes: the air and the fuel in leave by the exhaust, the cooling air re-entering the turbines, to 1 part in 10^12",
  failing(live.map(([k, c]) => { const r = c.plan.r; return [k, rel(r.nz.in.W, r.W + r.Wfuel) < 1e-12 || `${r.nz.in.W} vs ${r.W + r.Wfuel}`]; })).length === 0);
{
  const hfuel = (TH.FUELS["Jet-A(L)"].hf / TH.FUELS["Jet-A(L)"].M) * 1000;
  const res = live.map(([k, c]) => { const r = c.plan.r;
    return [k, Math.abs(r.W * r.inl.out.ht + r.Wfuel * hfuel - r.nz.in.W * r.nz.in.ht - r.power - r.spec.hpx) / (r.Wfuel * P.LHV)]; });
  check("energy closes: the enthalpy in (air and fuel) is the exhaust's plus the power turbine's shaft power, to 1 part in 10^8 of the fuel's heat",
    res.every(([, e]) => e < 1e-8), res.map(([k, e]) => `${k} ${e.toExponential(1)}`).join(", "));
}
check("each spool balances: the HPT drives the HPC, the LPT the LPC, the power turbine the gearbox",
  failing(live.map(([k, c]) => { const r = c.plan.r;
    return [k, (near(r.hpt.power, r.hpc.power + r.spec.hpx, 1e-9) && near(r.lpt.power, r.lpc.power, 1e-9) && near(r.pt.power, r.power, 1e-12)) || "off"]; })).length === 0);
check("the stage split: each turbine's stage exits fall stage by stage and end on its exit, at the reference engine's stage counts",
  failing(live.flatMap(([k, c]) => c.plan.components.map((x) => [`${k} ${x.id}`,
    (x.stages === REF.stages[x.id] && x.stageExits.length === x.stages && x.stageExits[x.stages - 1].Tt === x.Tout
      && (x.role !== "turbine" || x.stageExits.every((q, i) => q.Tt < (i ? x.stageExits[i - 1].Tt : x.Tin)))) || "off"]))).length === 0);
check("the propeller: thrust is the sizer's efficiency × shaft power ÷ speed; momentum theory gives the slipstream, the ideal efficiency and the helical tip Mach",
  failing(live.map(([k, c]) => { const pl = c.plan, pr = pl.prop, p = c.result.raw.inputs, V0 = pl.r.fc.V0, om = (2 * Math.PI * pr.rpm) / 60;
    return [k, (pr.D === p.propellerDiameterFt * FT && pr.rpm === p.propellerRpm && pr.blades === p.propellerBlades && near(pl.perf.Tprop, (p.etaCruise * pl.perf.Pshaft) / V0, 1e-12)
      && near(2 * pr.rho * pr.Adisc * pr.vi * (V0 + pr.vi), pl.perf.Tprop, 1e-10) && near(pr.etaIdeal, V0 / (V0 + pr.vi), 1e-12) && pr.etaIdeal > p.etaCruise
      && near(pr.Vtip, (om * pr.D) / 2, 1e-12) && near(pr.Mtip, Math.hypot(pr.Vtip, V0) / (V0 / pl.r.fc.M0), 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} ideal ${pc(c.plan.prop.etaIdeal)}, tip Mach ${c.plan.prop.Mtip.toFixed(3)}`).join(", "));
check("the torque is the power over the propeller's shaft speed, at the design point and at take-off; the spool speeds are the sheet's scaled as √(sheet's ÷ sized take-off power)",
  failing(live.map(([k, c]) => { const pl = c.plan, om = (2 * Math.PI * pl.prop.rpm) / 60, sc = Math.sqrt((shpOf(c) * HP) / REF.takeoffW);
    return [k, (near(pl.prop.Qdesign * om, pl.perf.Pshaft, 1e-12) && near(pl.prop.Qtakeoff * om, shpOf(c) * HP, 1e-12)
      && near(pl.spools.hp, REF.hpRpm / sc, 1e-12) && near(pl.spools.lp, REF.lpRpm / sc, 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} take-off ${(c.plan.prop.Qtakeoff / 1e3).toFixed(2)} kN·m`).join(", "));
check("the slipstream tubes keep their mass flow: radius² × speed is the same far ahead, at the disc and far behind, the disc radii the tubes' share of the propeller's",
  failing(live.flatMap(([k, c]) => c.plan.slipPaths.map((s, i) => { const pr = c.plan.prop, q = s.map((x) => x.r * x.r * x.V);
    return [`${k} ${i}`, (near(q[0], q[1], 1e-12) && near(q[1], q[2], 1e-12) && near(s[1].r, [0.45, 0.7, 0.92][i] * (pr.D / 2), 1e-12)
      && s[0].V === pr.V0 && near(s[2].V, pr.V0 + 2 * pr.vi, 1e-12)) || "off"]; }))).length === 0);
check("the flow path carries the cycle's areas: both impeller eyes, both impeller exits, the combustor and turbine rings and the exhaust; its length and width the PW127M's scaled",
  failing(live.map(([k, c]) => { const pl = c.plan, fp = pl.fp, a = fp.ann, A = Object.fromEntries(pl.rows.map((s) => [s.id, s.A]));
    const sc = pl.spools.scale, eye = (e) => Math.PI * (e.rt ** 2 - e.rh ** 2), ring = (q) => 2 * Math.PI * q.rm * (q.rt - q.rh);
    return [k, (near(fp.L, 2.13 * sc, 1e-12) && near(fp.Rw, 0.36 * sc, 1e-12) && near(eye(a.lpcEye), A.inl, 1e-12) && near(eye(a.hpcEye), A.ic, 1e-12)
      && near(2 * Math.PI * a.lpcTip * a.lpcB, A.lpc, 1e-12) && near(2 * Math.PI * a.hpcTip * a.hpcB, A.hpc, 1e-12)
      && [["comb", "bur"], ["hpt", "hpt"], ["lpt", "lpt"], ["pt1", "itd"], ["pt2", "pt"]].every(([q, s]) => near(ring(a[q]), A[s], 1e-12))
      && near(Math.PI * a.exh ** 2, A.nz, 1e-12) && pl.corePath.every((q, i) => !i || q.x >= pl.corePath[i - 1].x)) || "off"]; })).length === 0);
check("overall efficiency is thermal × propulsive, each between 0 and 1; the PSFC is the bought fuel over the shaft power and its gap is against the sizer's input",
  failing(live.map(([k, c]) => { const q = c.plan.perf, p = c.result.raw.inputs, sz = (p.sfcCruise * LB) / (HP * 3600);
    return [k, (near(q.etaO, q.etaTh * q.etaP, 1e-12) && [q.etaTh, q.etaP, q.etaO].every((x) => x > 0 && x < 1) && near(q.sizerPSFC, sz, 1e-12)
      && near(q.psfc, c.plan.r.Wfuel / T.etaBurner / q.Pshaft, 1e-12) && near(q.psfcGap, q.psfc / sz - 1, 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} gap ${pc(c.plan.perf.psfcGap)}`).join(", "));
{
  const t = P.takeoffCheck();
  check("NASA's static take-off point: the template at 2,400 hp gives Antcliff's air flow within 1.5 %, jet thrust within 7 %, PSFC within 5 %",
    t.r.spec.M0 === 0 && t.r.spec.altM === 0 && near(t.r.power, T.check.power, 1e-12) && Math.abs(t.dW) < 0.015 && Math.abs(t.dF) < 0.07 && Math.abs(t.dPsfc) < 0.05,
    `air ${pc(t.dW)}, jet ${pc(t.dF)}, PSFC ${pc(t.dPsfc)}`);
}
{
  const moves = live.map(([k, c]) => {
    const at = (t4, opr) => P.turbopropPlan(c.result, { t4, opr }, "SI");
    const hot = at(100, 1), cold = at(-100, 1), hi = at(0, 1.2), lo = at(0, 0.8), base = c.plan;
    return [k, ([hot, cold, hi, lo].every((x) => x.ready && x.whatIf) && hot.perf.W < base.perf.W && cold.perf.W > base.perf.W
      && hi.perf.psfc < base.perf.psfc && lo.perf.psfc > base.perf.psfc && near(hi.perf.OPR, 1.2 * base.perf.OPR, 1e-9) && hot.perf.T4 === T.T4 + 100
      && near(hot.perf.Pshaft, base.perf.Pshaft, 1e-10)) || "off"];
  });
  check("the what-ifs: a hotter turbine needs less air, a higher pressure ratio burns less fuel per shaft power, at the same shaft power",
    failing(moves).length === 0, failing(moves).join(" | "));
}
{
  const j = CASES.size.result;
  let threw = "";
  try { P.tf(j, "mtow"); } catch (e) { threw = e.message; }
  const nc = P.turbopropPlan({ ...j, converged: false }), ne = P.turbopropPlan({ ...j, raw: { ...j.raw, shpEach: 0, inputs: { ...j.raw.inputs, shpEach: 0 } } });
  const cold = P.turbopropPlan(j, { t4: -900, opr: 1 });
  check("refusals: tf() refuses a field outside TURBOPROP_FIELDS; an unconverged sizing, no shaft power and a what-if with no design point each refuse in words",
    /not in TURBOPROP_FIELDS/.test(threw) && nc.kind === "not-converged" && ne.kind === "no-engine" && cold.kind === "no-cycle"
    && [nc, ne, cold].every((x) => !x.ready && /^[A-Z][^0-9]*\.$/.test(x.text)), cold.text);
}
check("analysis only: planning, what-ifs and refusals leave every sizing result exactly as the engine returned it",
  failing(live.map(([k, c]) => [k, JSON.stringify(c.result) === c.frozen || "changed"])).length === 0);

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered in the Build tab");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".aircraft-turboprop-"));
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
/* a figure in the other system's units: the jets' list, with the turboprop's fuel-per-power and torque units */
const OTHER = {
  SI: /\d\s?(lbf|psi|hp|lb\/s|lb\/h|lb\/\(hp·h\)|ft\/s|ft²|°R|Btu|ft|lb|in)(?![\p{L}\/²³])/u,
  IMP: /\d\s?(kN|kPa|kW|kg\/s|kg\/h|m\/s|m²|mm|kg|K|kJ|g\/\(kN|g\/\(kW·h\)|m)(?![\p{L}\/²³])/u,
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
  const R = live.map(([k, c]) => [k, c, P.turbopropPlan(c.result, undefined, sys), render(c.result, sys)]);
  check(`${sys}: the turboprop renders its engine view with the headline, every fact, station row, component row, the caption and every note, and no null/undefined/NaN`,
    failing(R.map(([k, , pl, r]) => [k, (!r.err && r.view.includes('data-engine-view="turboprop"') && !BAD.test(r.txt) && r.txt.includes(pl.ui.headline)
      && ["data-engine-facts", "data-engine-stations", "data-engine-components", "data-engine-ts", "data-engine-notes"].every((a) => r.view.includes(a))
      && pl.facts.every((f) => r.txt.includes(`${f.k} ${f.v}`) && r.txt.includes(f.src))
      && pl.ui.stations.rows.every((s) => r.txt.includes([s.name, ...s.cells].join(" ")))
      && pl.ui.components.rows.every((s) => r.txt.includes([s.name, ...s.cells, s.stagesText].join(" "))) && r.txt.includes(pl.ui.components.caption)
      && pl.notes.every((n) => r.txt.includes(n))) || r.err || (r.txt.match(BAD) || ["missing"])[0]])).length === 0,
    `size ${R[0][3].view.length} chars`);
  const leak = (r) => { const m = r.txt.match(OTHER[sys]); return !m || r.txt.slice(Math.max(0, m.index - 60), m.index + 12); };
  check(sys === "SI" ? "SI: no imperial figure in the engine view" : "IMP: no metric figure in the engine view",
    failing(R.map(([k, , , r]) => [k, leak(r)])).length === 0, failing(R.map(([k, , , r]) => [k, leak(r)])).slice(0, 2).join(" | "));
  const [, , pl, w] = R[0];
  check(`${sys}: the T–s chart carries the gas path, both isobars, its axis titles and a hover text for every point; the chart and the scene are labelled in the plan's words`,
    !w.err && pl.ui.chart.series.length === 1 && pl.ui.chart.series.every((s) => w.txt.includes(s.name) && s.dots.every((d) => w.txt.includes(d.tip)))
    && pl.ui.chart.isobars.length === 2 && w.txt.includes(pl.ui.chart.xTitle) && w.txt.includes(pl.ui.chart.yTitle)
    && w.view.includes(`aria-label="${attr(pl.ui.chart.aria)}"`) && w.view.includes(`aria-label="${attr(pl.ui.sceneLabel)}"`) && /turboprop/.test(pl.ui.sceneLabel));
}
{
  const j = CASES.size.result, tr = E.designAircraft({ type: "trainer", mode: "size", params: { ...E.typeOf("trainer").defaults } });
  const nc = render({ ...j, converged: false }, "SI", true), alone = render(tr, "IMP", true);
  check("the view on its own: an unconverged turboprop gets its notice and no engine; the trainer gets its piston engine, not the turboprop's",
    /data-engine-notice="not-converged"/.test(nc.html) && !/data-engine-view/.test(nc.html) && !nc.err && !BAD.test(text(nc.html))
    && !alone.err && /data-engine-view="piston"/.test(alone.html) && !/data-engine-view="turboprop"/.test(alone.html));
}

/* ── 4. Source ── */
console.log("\n4. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const PP = "src/classes/aircraft/powerplant/";
  const want = {
    "turboprop-plan.js": ["../../../lib/units.js", "./cycle.js", "./thermo.js", "./turbofan-plan.js"],
    "turboprop-scene.js": ["../../../panels/cutaway/kit.js", "./turbofan-plan.js", "three"],
  };
  const off = Object.entries(want).filter(([f, w]) => JSON.stringify(imports(read(PP + f))) !== JSON.stringify([...w].sort())).map(([f]) => `${f}: ${imports(read(PP + f)).join(", ")}`);
  check("each module imports only its allowlist: the plan the cycle, the gas, the units and the jet plan's shared kinds; the scene three, the kit and the colour ramp",
    off.length === 0, off.join(" | "));
  const plan = strip(read(PP + "turboprop-plan.js"));
  const used = [...plan.matchAll(/tf\(result, "(\w+)"\)/g)].map((m) => m[1]);
  const rest = plan.replace(/export function tf\(result, k\)/, "").replace(/return result\?\.\[k\];/, "").replace(/return result\?\.raw\?\.\[k\];/, "")
    .replace(/tf\(result, "\w+"\)/g, "").replace(/export function turbopropPlan\(result,/, "");
  check("the plan reads the sizing only through tf(), and every field it names is in TURBOPROP_FIELDS and every listed field is read",
    !/\bresult\b/.test(rest) && used.every((k) => P.TURBOPROP_FIELDS.includes(k)) && P.TURBOPROP_FIELDS.every((k) => used.includes(k)),
    `${new Set(used).size} fields${(rest.match(/.{0,40}\bresult\b.{0,20}/) || [""])[0]}`);
  const scene = strip(read(PP + "turboprop-scene.js")), kit = read("src/panels/cutaway/kit.js");
  check("the scene reads no sizing (only the plan it is handed) and takes only the colour ramp from the jet plan; it stands still under reduced motion",
    !/\bresult\b|\.raw\b|\btf\(/.test(scene) && /^import \{ gasHex \} from "\.\/turbofan-plan\.js";$/m.test(scene)
    && /prefers-reduced-motion: reduce/.test(kit) && /if \(!S \|\| st\.reduced\) return;/.test(scene));
  const panel = strip(read(PP + "EngineView.jsx"));
  check("three.js stays lazy: the panel fetches the turboprop's scene by a dynamic import and imports it nowhere statically",
    /import\(\s*["']\.\/turboprop-scene\.js["']\s*\)/.test(panel)
    && !/^\s*import\b[^;]*?from\s+["'][^"']*turboprop-scene\.js["']/m.test(panel) && !/^\s*import\s*["'][^"']*turboprop-scene\.js["']/m.test(panel));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const who = (re) => walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && re.test(strip(readFileSync(f, "utf8")))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  const PPs = "classes/aircraft/powerplant/";
  const usersOf = (name) => {
    const n = name.replace(/\./g, "\\.");
    return [...new Set([...who(new RegExp(`["'][^"'\\n]*powerplant/${n}["']`)),
      ...who(new RegExp(`["']\\./${n}["']`)).filter((f) => f.startsWith(PPs))])].sort();
  };
  const users = { plan: usersOf("turboprop-plan.js"), scene: usersOf("turboprop-scene.js") };
  check("analysis only: only the panel uses the turboprop plan and names its scene",
    JSON.stringify(users.plan) === JSON.stringify([PPs + "EngineView.jsx"]) && JSON.stringify(users.scene) === JSON.stringify([PPs + "EngineView.jsx"]),
    Object.entries(users).map(([k, v]) => `${k}: ${v.join(", ")}`).join(" | "));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
