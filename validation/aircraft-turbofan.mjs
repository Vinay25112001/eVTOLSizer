/* =====================================================================
   AIRCRAFT TURBOFAN — the sized jet's engine, station by station
   =====================================================================
   The engine view (src/classes/aircraft/powerplant/) sits in the Build
   tab of the jet airliner and the business jet. Its cycle reproduces
   NASA's open-source pyCycle element by element. This gate holds it to:

     1. THE GAS (thermo.js) against NASA/TP-2002-211556: the formation
        enthalpies of CO2 and H2O, N2's heat capacity and zero enthalpy
        at 298.15 K, the air's gas constant (the studio's own R_GAS), a
        temperature recovered from its enthalpy and from its entropy, the
        molar mass of C12H23 and the Jet-A heating value, recomputed here
        from the report's published enthalpies and above ASTM D1655's
        42.8 MJ/kg minimum.
     2. pyCycle'S PUBLISHED RUNS (OpenMDAO/pyCycle, commit ee7e161), the
        fuel taken as its elements, as pyCycle's examples take it:
        - the N+3 reference engine's top-of-climb point, element by
          element, each fed its published inlet state (Hendricks & Gray,
          Aerospace 6:87, 2019, Appendix A);
        - the separate-flow HBTF whole (tests/benchmark_hbtf.py), its
          specification built from the plan's own TEMPLATE, so a template
          value moved off pyCycle's fails here;
        - the mixed-flow turbofan with its afterburner whole
          (tests/benchmark_mixedflow_turbofan.py);
        - complete combustion reads every fuel-air ratio low against
          pyCycle's equilibrium, least at the coolest burner and most at
          the hottest, and Jet-A's own heat of formation raises it by
          about the ratio of the heating values;
        - the HBTF's core-to-bypass jet velocity ratio, recomputed, is the
          template's 1.6443.
     3. THE PLAN (turbofan-plan.js, pure) on both jets, sized and analysed:
        - the design thrust is the sizer's sea-level thrust times the lapse
          the sizer applies at cruise (its constraint's cruiseThrustRatio
          when sizing, by either lapse method);
        - the sizer's bypass ratio, the databank pressure ratio, the
          template's turbine inlet temperature and the template's five
          efficiencies reach the cycle unchanged (no calibration), and the
          layout's fan rule is met;
        - mass and energy close: air and fuel in, nozzles and overboard
          bleeds out; enthalpy in equals enthalpy out plus the shaft
          extraction; each turbine delivers what its spool takes;
        - the stage split ends at each compressor's exit; the fan diameter,
          spool speeds, efficiencies and TSFC gap are what they say;
        - the reference engines are their type-certificate sheets', typed
          here apart from the module's;
        - the what-ifs move the cycle the right way and leave the sizing
          untouched; the refusals refuse.
     4. THE PANEL, RENDERED in the real Build tab, SI and US: every fact,
        station and component row and every note, no null/undefined/NaN,
        no figure of the other system; the refusals' notices; no jet on
        the piston trainer (the turboprop's engine is aircraft-turboprop.mjs's,
        the trainer's aircraft-piston.mjs's).
     5. SOURCE: allowlisted imports; the plan reads the sizing only through
        tf(); the panel reads no sizing field and works out no number;
        three.js and the scenes load lazily; motion follows the reader's
        setting; nothing outside the two engine views imports the cycle
        (analysis only); mounted once in the Build tab.

   Each check was planted to fail (see the CHG-073 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { R_GAS } from "../src/engine/constants.js";
import * as E from "../src/classes/aircraft/engine.js";
import * as TH from "../src/classes/aircraft/powerplant/thermo.js";
import * as C from "../src/classes/aircraft/powerplant/cycle.js";
import * as P from "../src/classes/aircraft/powerplant/turbofan-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const rel = (a, b) => Math.abs(a / b - 1);
const pc = (x) => `${(100 * x).toFixed(3)} %`;

/* exact unit factors (NIST SP 811) */
const FT = 0.3048, LB = 0.45359237, LBF = 4.4482216152605, PSI = 6894.757293168361, HP = 745.69987158227022, DEG_R = 1.8, BTU_LB = 2326;

console.log("AIRCRAFT TURBOFAN GATE");
console.log("=".repeat(72));

/* ── 1. The gas ── */
console.log("\n1. The gas against NASA/TP-2002-211556");
{
  const one = (k) => ({ far: 0, n: { N2: 0, O2: 0, Ar: 0, CO2: 0, H2O: 0, [k]: 1 }, R: TH.R_UNIVERSAL_TP });
  const air = TH.gasOf(0);
  const hCO2 = TH.h(298.15, one("CO2")), hH2O = TH.h(298.15, one("H2O"));
  /* the reference elements' zero is held to 0.01 J/mol: the fits' ten-figure coefficients leave about 1e-5 there, and a wrong
     integration constant misses by hundreds */
  const h0 = ["N2", "O2"].map((k) => TH.h(298.15, one(k)));
  check("formation enthalpies at 298.15 K: CO2 -393.510 and H2O(g) -241.826 kJ/mol; N2 and O2 hold zero there; N2's heat capacity 29.124 J/(mol K)",
    Math.abs(hCO2 / 1e3 + 393.510) < 0.002 && Math.abs(hH2O / 1e3 + 241.826) < 0.002 && h0.every((x) => Math.abs(x) < 0.01)
    && Math.abs(TH.cp(298.15, one("N2")) - 29.124) < 0.002,
    `${(hCO2 / 1e3).toFixed(3)}, ${(hH2O / 1e3).toFixed(3)}, N2/O2 ${h0.map((x) => x.toExponential(1)).join("/")} J/mol, cp N2 ${TH.cp(298.15, one("N2")).toFixed(3)}`);
  check("the dry air's gas constant is the studio's R_GAS within 2 parts in 10^5", rel(air.R, R_GAS) < 2e-5, `${air.R.toFixed(4)} J/(kg K)`);
  const grid = Array.from({ length: 19 }, (_, i) => 220 + 100 * i);
  const g2 = TH.gasOf(0.025);
  const offH = Math.max(...grid.flatMap((T) => [air, g2].map((g) => Math.abs(TH.TofH(TH.h(T, g), g) - T))));
  const offS = Math.max(...grid.flatMap((T) => [air, g2].map((g) => Math.abs(TH.TofS(TH.sT(T, g), g) - T))));
  check("a temperature comes back from its enthalpy and from its entropy within 1 mK, 220 to 2020 K, air and burned gas", offH < 1e-3 && offS < 1e-3,
    `${offH.toExponential(1)} K, ${offS.toExponential(1)} K`);
  const J = TH.FUELS["Jet-A(L)"];
  const lhvTyped = ((-303.403 + 12 * 393.510 + 11.5 * 241.826) / (12 * 12.0107 + 23 * 1.00794)) * 1e6;   // J/kg, from the report's own numbers
  check("Jet-A(L): C12H23 at 167.311 g/mol, -303.403 kJ/mol; its heating value recomputed from the report is the plan's and above ASTM D1655's 42.8 MJ/kg",
    J.C === 12 && J.H === 23 && Math.abs(J.M - (12 * 12.0107 + 23 * 1.00794)) < 1e-9 && J.hf === -303.403e3 && rel(P.LHV, lhvTyped) < 1e-5 && P.LHV > 42.8e6,
    `${(P.LHV / 1e6).toFixed(3)} MJ/kg vs ${(lhvTyped / 1e6).toFixed(3)}`);
}

/* ── 2. pyCycle's published runs ── */
console.log("\n2. pyCycle's published runs (commit ee7e161), fuel as its elements");
const EL = TH.FUELS.elements;
const T = P.TEMPLATE;
/* the N+3 reference engine at top of climb, element by element (Aerospace 6:87, Appendix A) */
const n3 = {};
{
  const K = (r) => r / DEG_R, air = TH.gasOf(0);
  const st = (name, pt, tt, w, g = air) => ({ name, Pt: pt * PSI, Tt: K(tt), W: w * LB, g, ht: TH.h(K(tt), g), far: g.far });
  const rows = [], comb = [];
  const cmp = (what, ours, ref, list = rows) => list.push([what, ours, ref]);
  const fc = C.flightCondition(35000 * FT, 0.8);
  cmp("free stream Tt", fc.Tt * DEG_R, 444.40); cmp("free stream Pt", fc.Pt / PSI, 5.273); cmp("V0", fc.V0 / FT, 778.62);
  const fan = C.compressor(st("inlet", 5.262, 444.40, 820.921), 1.3, 0.96886);
  cmp("fan Tt", fan.out.Tt * DEG_R, 480.16); cmp("fan power", fan.power / HP, 9952.1); cmp("fan poly eff", fan.etaPoly, 0.97000);
  const lpc = C.compressor(st("duct2", 6.772, 480.16, 33.179), 3.0, 0.88945);
  cmp("LPC Tt", lpc.out.Tt * DEG_R, 678.87); cmp("LPC power", lpc.power / HP, 2242.3); cmp("LPC poly eff", lpc.etaPoly, 0.90500);
  const hpc = C.compressor(st("duct25", 20.012, 678.87, 33.179), 14.1026, 0.84751, [{ name: "lptExit", fracW: 0.02, fracP: 0.1465, fracWork: 0.5 }]);
  cmp("HPC Tt", hpc.out.Tt * DEG_R, 1530.58); cmp("HPC W", hpc.out.W / LB, 32.515); cmp("HPC power", hpc.power / HP, 9985.7); cmp("HPC poly eff", hpc.etaPoly, 0.89043);
  const b = hpc.bleeds.lptExit;
  cmp("bleed Tt", b.Tt * DEG_R, 1115.34); cmp("bleed Pt", b.Pt / PSI, 58.426);
  const bur = C.burner(st("bld3", 282.224, 1530.58, 28.159), K(3150), 0.04, EL);
  cmp("burner Pt", bur.out.Pt / PSI, 270.935);
  cmp("burner FAR", bur.far, 0.02651, comb); cmp("burner fuel flow", bur.Wfuel / LB, 0.7464, comb);
  const hb = (w) => st("hpc exit bleed", 282.224, 1530.58, w);
  const hpt = C.turbine(bur.out, 4.1814, 0.92259, [{ st: hb(2.0690), fracP: 1.0 }, { st: hb(2.2869), fracP: 0.0 }]);
  cmp("HPT Pt", hpt.out.Pt / PSI, 64.795); cmp("HPT W", hpt.out.W / LB, 33.261, comb);
  cmp("HPT Tt", hpt.out.Tt * DEG_R, 2232.96, comb); cmp("HPT power", hpt.power / HP, 10335.7, comb);
  const lpt = C.turbine(st("duct45", 64.471, 2232.96, 33.261, hpt.out.g), 10.9472, 0.94007, [{ st: b, fracP: 0.0 }]);
  cmp("LPT W", lpt.out.W / LB, 33.925); cmp("LPT Tt", lpt.out.Tt * DEG_R, 1299.52, comb); cmp("LPT power", lpt.power / HP, 12317.5, comb);
  const cn = C.nozzleCV(st("duct5", 5.830, 1299.52, 33.925, lpt.out.g), fc.Ps, 0.9999);
  cmp("core nozzle Fg", cn.Fg / LBF, 1556.4); cmp("core nozzle V", cn.V / FT, 1476.3); cmp("core nozzle PR", cn.PR, 1.6860);
  const bn = C.nozzleCV(st("duct17", 6.738, 480.16, 787.742), fc.Ps, 0.9975);
  cmp("bypass nozzle Fg", bn.Fg / LBF, 24436.7); cmp("bypass nozzle V", bn.V / FT, 980.79); cmp("bypass nozzle area", bn.A / 0.0254 ** 2, 4816.55);
  cmp("ram drag", 820.921 * LB * fc.V0 / LBF, 19866.5);
  const hts = [["free stream ht", TH.h(K(444.40), air) / BTU_LB, -23.98], ["fan ht", fan.out.ht / BTU_LB, -15.41], ["HPC ht", hpc.out.ht / BTU_LB, 247.22],
    ["bleed ht", b.ht / BTU_LB, 139.786]];
  const worst = rows.map(([w, o, r]) => [w, rel(o, r)]).sort((a, c) => c[1] - a[1])[0];
  check("N+3 TOC, every figure the burner does not set: within 0.02 % of the published value",
    rows.every(([, o, r]) => rel(o, r) < 2e-4), `${rows.length} figures, worst ${worst[0]} ${pc(worst[1])}`);
  check("N+3 TOC, the air's enthalpies (free stream, fan, HPC, bleed): within 0.01 Btu/lb of the published",
    hts.every(([, o, r]) => Math.abs(o - r) < 0.01), hts.map(([w, o, r]) => `${w} ${(o - r).toFixed(4)}`).join(", "));
  const fr = comb.map(([w, o, r]) => [w, o / r - 1]);
  check("N+3 TOC, what the burner sets: fuel-air ratio and fuel flow 0.6 to 1.2 % low (complete combustion), turbine exits and powers within 0.5 %",
    fr.slice(0, 2).every(([, d]) => d < -0.006 && d > -0.012) && fr.slice(2).every(([, d]) => Math.abs(d) < 0.005), fr.map(([w, d]) => `${w} ${pc(d)}`).join(", "));
  n3.far = fr[0][1];
}
/* the HBTF whole, its specification from the plan's TEMPLATE */
const S = T.separate;
const hbtfSpec = (fuel) => ({ altM: 35000 * FT, M0: 0.8, Fn: 5900 * LBF, BPR: 5.105, fanPR: T.fanPR, lpcPR: T.lpcPR, hpcPR: 9.369, T4: T.T4,
  eta: T.eta, recovery: T.recovery, dPqP: S.dPqP, Cv: S.Cv, bleeds: S.bleeds, coolingEntry: S.coolingEntry, hpx: T.hpx, fuel });
const hbtf = C.turbofanDesign(hbtfSpec(EL));
{
  /* tests/benchmark_hbtf.py, lines 77-113 */
  const REF = { W: 344.303, OPR: 30.094, FAR: 0.02491989, hptPR: 3.61475, lptPR: 4.3656305, Fg: 14232.2, TSFC: 0.63071997, Tt3: 1276.47613 };
  const r = hbtf;
  const got = { W: r.W / LB, OPR: r.OPR, FAR: r.bur.far, hptPR: r.hpt.PR, lptPR: r.lpt.PR, Fg: r.Fg / LBF, TSFC: r.TSFC * 3600 / LB * LBF, Tt3: r.hpc.out.Tt * DEG_R };
  const d = Object.fromEntries(Object.keys(REF).map((k) => [k, got[k] / REF[k] - 1]));
  const BOUND = { W: 0.005, OPR: 1e-4, hptPR: 0.004, lptPR: 0.0075, Fg: 0.003, TSFC: 0.003, Tt3: 1e-4 };
  check("HBTF whole: mass flow, pressure ratio, both turbine ratios, gross thrust, TSFC and HPC exit temperature within their bounds of pyCycle's",
    Object.entries(BOUND).every(([k, b]) => Math.abs(d[k]) < b) && near(r.Fn, 5900 * LBF, 1e-8),
    Object.keys(BOUND).map((k) => `${k} ${pc(d[k])}`).join(", "));
  check("HBTF whole: the fuel-air ratio 0.35 to 0.7 % low (1587 K, complete combustion)", d.FAR < -0.0035 && d.FAR > -0.007, pc(d.FAR));
  const vr = (r.cn.V * S.Cv.core) / (r.bn.V * S.Cv.byp);
  check("the template's velocity ratio 1.6443 is the HBTF run's core-to-bypass jet velocity ratio, each times its Cv, to 4 decimals",
    S.velocityRatio === 1.6443 && vr.toFixed(4) === "1.6443", vr.toFixed(6));
  check("the template's efficiencies, losses, bleeds and turbine inlet temperature are pyCycle's HBTF values (no calibration)",
    JSON.stringify(T.eta) === JSON.stringify({ fan: 0.8948, lpc: 0.9243, hpc: 0.8707, hpt: 0.8888, lpt: 0.8996 }) && T.T4 === 2857 / DEG_R
    && T.recovery === 0.9990 && T.lpcPR === 1.935 && S.dPqP.burner === 0.0540 && S.bleeds.cool4.fracW === 0.101256 && S.Cv.core === 0.9933 && S.Cv.byp === 0.9939
    && T.hpx === 250 * HP && T.mixed.Cv === 0.9933 && T.mixed.ER === 1.05 && T.mixed.MNbyp === 0.4463);
}
/* the mixed-flow turbofan with its afterburner, whole */
let mftf;
{
  const spec = { altM: 35000 * FT, M0: 0.8, Fn: 5500 * LBF, BPR: 1.0, fanPR: 3.3, lpcPR: 1.935, hpcPR: 4.9, T4: 3200 / DEG_R, Tab: 3400 / DEG_R,
    eta: T.eta, recovery: T.recovery,
    dPqP: { inlet: 0.0107, core: 0.0048, lpc: 0.0101, burner: 0.0540, hpt: 0.0051, lpt: 0.0107, byp: 0.0107, mixer: 0.0107, ab: 0.0540 },
    MNbyp: 0.4463, nozzle: { type: "CD", Cfg: 0.9933 },
    bleeds: { cool1: { fracW: 0.050708, fracP: 0.5, fracWork: 0.5 }, cool3: { fracW: 0.067214 } }, coolingEntry: { cool1: 1.0, cool3: 1.0 },
    /* pyCycle's MFTF balances the HP shaft's pwr_in against pwr_out, which leave its 250 hp HPX out (elements/shaft.py, lines 68-72) */
    hpx: 0, fuel: EL, ER: 1.05, solveFor: "BPR" };
  const r = mftf = C.mixedTurbofanDesign(spec);
  /* tests/benchmark_mixedflow_turbofan.py */
  const REF = { W: 53.833997155, FAR: 0.0311248, FARab: 0.0387335612, hptPR: 2.0430265465465354, lptPR: 4.098132533864145, Fg: 6802.79655491, Tt3: 1287.084732 };
  const got = { W: r.W / LB, FAR: r.bur.far, FARab: r.ab.far, hptPR: r.hpt.PR, lptPR: r.lpt.PR, Fg: r.Fg / LBF, Tt3: r.hpc.out.Tt * DEG_R };
  const d = Object.fromEntries(Object.keys(REF).map((k) => [k, got[k] / REF[k] - 1]));
  const BOUND = { W: 0.005, hptPR: 0.003, lptPR: 0.003, Fg: 0.0015, Tt3: 1e-4 };
  check("MFTF whole: mass flow, both turbine ratios, gross thrust and HPC exit temperature within their bounds; the mixer at 1.05 and the thrust met",
    Object.entries(BOUND).every(([k, b]) => Math.abs(d[k]) < b) && Math.abs(r.ER - 1.05) < 1e-9 && near(r.Fn, 5500 * LBF, 1e-8),
    Object.keys(BOUND).map((k) => `${k} ${pc(d[k])}`).join(", ") + `, BPR ${r.BPR.toFixed(4)}`);
  check("MFTF whole: the burner 0.65 to 1.1 % low (1778 K) and the afterburner 0.85 to 1.4 % low (1889 K)",
    d.FAR < -0.0065 && d.FAR > -0.011 && d.FARab < -0.0085 && d.FARab > -0.014, `${pc(d.FAR)}, ${pc(d.FARab)}`);
  const hb = hbtf.bur.far / 0.02491989 - 1;
  check("complete combustion reads every burner low, least at the coolest (HBTF, 1587 K) and most at the hottest (afterburner, 1889 K)",
    [hb, n3.far, d.FAR, d.FARab].every((x) => x < 0) && Math.abs(hb) < Math.min(Math.abs(n3.far), Math.abs(d.FAR)) && Math.abs(d.FARab) > Math.max(Math.abs(n3.far), Math.abs(d.FAR)),
    `${pc(hb)} · ${pc(n3.far)} · ${pc(d.FAR)} · ${pc(d.FARab)}`);
  const jet = C.turbofanDesign(hbtfSpec(TH.FUELS["Jet-A(L)"]));
  const ratio = jet.bur.far / hbtf.bur.far, lhvRatio = C.lhvOf(EL) / C.lhvOf(TH.FUELS["Jet-A(L)"]);
  check("Jet-A's own heat of formation raises the HBTF's fuel-air ratio by the heating-value ratio within 1 %", rel(ratio, lhvRatio) < 0.01,
    `${ratio.toFixed(4)} vs ${lhvRatio.toFixed(4)}`);
}
function near(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)); }

/* ── 3. The plan ── */
console.log("\n3. The plan, both jets, sized and analysed");
const val = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, v?.value ?? v]));
const CASES = {};
for (const type of ["transport", "bizjet"]) for (const mode of ["size", "analyse"]) {
  const t = E.typeOf(type);
  const params = mode === "size" ? { ...t.defaults } : { ...t.defaults, ...val(t.analysisInputs) };
  const result = E.designAircraft({ type, mode, params });
  CASES[`${type}/${mode}`] = { type, mode, params, result, frozen: JSON.stringify(result) };
}
for (const c of Object.values(CASES)) c.plan = P.turbofanPlan(c.result, undefined, "SI");
const live = Object.entries(CASES);
check("both jets get a plan in both modes, of their layout", failing(live.map(([k, c]) =>
  [k, (c.plan.ready && c.plan.kind === (c.type === "transport" ? "separate" : "mixed")) || c.plan.kind])).length === 0);
{
  const off = live.map(([k, c]) => {
    const p = c.result.raw.inputs, B = c.plan.B, want = P.cruiseLapseOf(p);
    const sized = c.mode === "size" ? B.lapse === c.result.raw.constraints.cruiseThrustRatio : true;
    return [k, (B.lapse === want && sized && near(c.plan.r.Fn, c.result.raw.thrustEachLbf * LBF * B.lapse, 1e-8)) || `${B.lapse} vs ${want}, Fn ${c.plan.r.Fn}`];
  });
  const other = ["transport", "bizjet"].map((type) => {
    const t = E.typeOf(type), m = t.defaults.thrustLapseMethod === "deck" ? "scholz" : "deck";
    const res = E.designAircraft({ type, mode: "size", params: { ...t.defaults, thrustLapseMethod: m } }), pl = P.turbofanPlan(res, undefined, "SI");
    return [`${type} ${m}`, (pl.ready && pl.B.lapse === res.raw.constraints.cruiseThrustRatio) || `${pl.B?.lapse} vs ${res.raw.constraints?.cruiseThrustRatio}`];
  });
  check("the design thrust is the sizer's thrust times the lapse the sizer applies at cruise, its own cruiseThrustRatio when sizing, by either lapse method",
    failing([...off, ...other]).length === 0, failing([...off, ...other]).join(" | ") || live.map(([k, c]) => `${k} ${c.plan.B.lapse.toFixed(4)}`).join(", "));
}
check("the sizer's bypass ratio, the databank pressure ratio, the template's turbine inlet temperature and five efficiencies reach the cycle unchanged",
  failing(live.map(([k, c]) => { const r = c.plan.r, ref = P.REF_ENGINES[c.type], p = c.result.raw.inputs;
    const bpr = c.plan.kind === "separate" ? r.spec.BPR : r.BPR;
    return [k, (bpr === p.bypassRatio && near(r.OPR, ref.opr, 1e-10) && r.bur.out.Tt === T.T4 && r.fan.eta === T.eta.fan && r.hpc.eta === T.eta.hpc
      && r.hpt.eta === T.eta.hpt && r.lpt.eta === T.eta.lpt && (!r.lpc || r.lpc.eta === T.eta.lpc) && (c.type === "transport") === !!r.lpc) || "off"]; })).length === 0);
check("the layout's fan rule is met: the airliner's jets at the template's velocity ratio, the business jet's core at 1.05 × the bypass pressure",
  failing(live.map(([k, c]) => { const r = c.plan.r;
    return [k, (c.plan.kind === "separate" ? rel((r.cn.V * S.Cv.core) / (r.bn.V * S.Cv.byp), S.velocityRatio) < 1e-6 : Math.abs(r.ER - T.mixed.ER) < 1e-9) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} FPR ${c.plan.perf.FPR.toFixed(3)}`).join(", "));
const exitsOf = (r) => r.cn ? [r.cn.in, r.bn.in, r.hpc.bleeds.cust, r.bb.bleeds.bypBld] : [r.nz.in];
check("mass closes: the air and the fuel in leave by the nozzles and the overboard bleeds, to 1 part in 10^12",
  failing(live.map(([k, c]) => { const r = c.plan.r, out = exitsOf(r).reduce((a, s) => a + s.W, 0);
    return [k, rel(out, r.W + r.Wfuel) < 1e-12 || `${out} vs ${r.W + r.Wfuel}`]; })).length === 0);
{
  const hfuel = (TH.FUELS["Jet-A(L)"].hf / TH.FUELS["Jet-A(L)"].M) * 1000;
  const res = live.map(([k, c]) => { const r = c.plan.r;
    const inn = r.W * r.inl.out.ht + r.Wfuel * hfuel, out = exitsOf(r).reduce((a, s) => a + s.W * s.ht, 0) + r.spec.hpx;
    return [k, Math.abs(inn - out) / (r.Wfuel * P.LHV)]; });
  check("energy closes: the enthalpy in (air and fuel) is the enthalpy out plus the shaft extraction, to 1 part in 10^7 of the fuel's heat",
    res.every(([, e]) => e < 1e-7), res.map(([k, e]) => `${k} ${e.toExponential(1)}`).join(", "));
}
check("each spool balances: the HPT delivers the HPC's power and the extraction, the LPT the fan's and the booster's",
  failing(live.map(([k, c]) => { const r = c.plan.r;
    return [k, (near(r.hpt.power, r.hpc.power + r.spec.hpx, 1e-9) && near(r.lpt.power, r.fan.power + (r.lpc ? r.lpc.power : 0), 1e-9)) || "off"]; })).length === 0);
{
  /* one more polytropic stage after the next-to-last lands on the element's own exit */
  const step = (el, T0, P0, k) => {
    const g = el.in.g, Tid = TH.isentropicT(T0, P0, P0 * k, g);
    return TH.TofS(TH.sT(Tid, g) + (1 / el.etaPoly - 1) * g.R * Math.log(k), g, Tid);
  };
  const off = live.flatMap(([k, c]) => c.plan.components.filter((x) => x.role === "compressor" && x.stages > 1).map((x) => {
    const el = c.plan.r[x.id], s = C.stagesOf(el, x.stages), kk = Math.pow(el.out.Pt / el.in.Pt, 1 / x.stages), prev = s[x.stages - 2];
    const T2 = step(el, prev.Tt, prev.Pt, kk), mono = s.every((q, i) => q.Tt > (i ? s[i - 1].Tt : el.in.Tt));
    return [`${k} ${x.id}`, (Math.abs(T2 - el.out.Tt) < 1e-3 && rel(prev.Pt * kk, el.out.Pt) < 1e-12 && mono && x.stageExits.length === x.stages) || `${(T2 - el.out.Tt).toFixed(4)} K`];
  }));
  check("the stage split: equal pressure ratio per stage at the polytropic efficiency ends on each compressor's own exit (within 1 mK), rising stage by stage",
    failing(off).length === 0, failing(off).slice(0, 3).join(" | ") || `${off.length} compressors`);
}
check("the turbines' stage exits fall stage by stage and end on the turbine's exit",
  failing(live.flatMap(([k, c]) => c.plan.components.filter((x) => x.role === "turbine").map((x) => [`${k} ${x.id}`,
    (x.stageExits.every((q, i) => q.Tt < (i ? x.stageExits[i - 1].Tt : x.Tin)) && x.stageExits[x.stages - 1].Tt === x.Tout && x.stages === P.REF_ENGINES[c.type].stages[x.id]) || "off"]))).length === 0);
check("the fan diameter is the fan face's area at Mach 0.751 with hub/tip 0.3125; the spool speeds are the sheet's 100 % scaled as √(take-off ÷ sized thrust)",
  failing(live.map(([k, c]) => { const r = c.plan.r, ref = P.REF_ENGINES[c.type];
    const s = TH.staticAtMach(r.inl.out.Tt, r.inl.out.Pt, 0.751, r.inl.out.g), A = r.inl.out.W / (s.rho * s.V);
    const D = 2 * Math.sqrt(A / (Math.PI * (1 - 0.3125 ** 2))), sc = Math.sqrt(ref.takeoffN / (c.result.raw.thrustEachLbf * LBF));
    return [k, (near(c.plan.fp.fanD, D, 1e-12) && near(c.plan.n1, ref.n1Max / (ref.n1MaxPct / 100) * sc, 1e-12) && near(c.plan.n2, ref.n2Max / (ref.n2MaxPct / 100) * sc, 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} ${(c.plan.fp.fanD * 1e3).toFixed(0)} mm`).join(", "));
check("overall efficiency is thermal × propulsive, each between 0 and 1; the TSFC gap is the cycle's against the sizer's input",
  failing(live.map(([k, c]) => { const q = c.plan.perf, p = c.result.raw.inputs, sz = (p.tsfcCruise * LB) / (LBF * 3600);
    return [k, (near(q.etaO, q.etaTh * q.etaP, 1e-12) && [q.etaTh, q.etaP, q.etaO].every((x) => x > 0 && x < 1) && near(q.sizerTSFC, sz, 1e-12)
      && near(q.tsfcGap, q.TSFC / sz - 1, 1e-12) && near(q.TSFC, c.plan.r.Wfuel / c.plan.r.Fn, 1e-12)) || "off"]; })).length === 0,
  live.map(([k, c]) => `${k} gap ${pc(c.plan.perf.tsfcGap)}`).join(", "));
{
  /* the type-certificate sheets, typed here apart from the module's */
  const SHEETS = {
    transport: { model: "CFM56-7B27", takeoffN: 121430, stages: { fan: 1, lpc: 3, hpc: 9, hpcCentrifugal: 0, hpt: 1, lpt: 4 }, n1Max: 5382, n1MaxPct: 104, n2Max: 15183, n2MaxPct: 105, gasLimitC: 950, dryKg: 2386, bpr: 5, opr: 28.63 },
    bizjet: { model: "PW306D1", takeoffN: 26270, stages: { fan: 1, lpc: 0, hpc: 5, hpcCentrifugal: 1, hpt: 2, lpt: 3 }, n1Max: 11138, n1MaxPct: 105, n2Max: 28277, n2MaxPct: 105, gasLimitC: 920, dryKg: 524.4, bpr: 4.5, opr: 20 },
  };
  check("the reference engines are the sheets': EASA TCDS E.004 Issue 07 (CFM56-7B27), IM.E.051 Issue 04 (PW306D1), ICAO databank 3CM034 and 7PW077",
    failing(Object.entries(SHEETS).map(([k, s]) => [k, Object.entries(s).every(([f, v]) => JSON.stringify(P.REF_ENGINES[k][f]) === JSON.stringify(v)) || "off"])).length === 0);
}
{
  const moves = live.map(([k, c]) => {
    const at = (t4, opr) => P.turbofanPlan(c.result, { t4, opr }, "SI");
    const hot = at(100, 1), cold = at(-100, 1), hi = at(0, 1.2), lo = at(0, 0.8), base = c.plan;
    return [k, ([hot, cold, hi, lo].every((x) => x.ready && x.whatIf) && hot.perf.W < base.perf.W && cold.perf.W > base.perf.W
      && hi.perf.TSFC < base.perf.TSFC && lo.perf.TSFC > base.perf.TSFC && near(hi.perf.OPR, 1.2 * base.perf.OPR, 1e-9) && hot.perf.T4 === T.T4 + 100
      && near(hot.r.Fn, base.r.Fn, 1e-8)) || "off"];
  });
  check("the what-ifs: a hotter turbine needs less air, a higher pressure ratio burns less fuel per thrust, at the same thrust",
    failing(moves).length === 0, failing(moves).join(" | "));
}
{
  const j = CASES["transport/size"];
  let threw = "";
  try { P.tf(j.result, "mtow"); } catch (e) { threw = e.message; }
  const tp = E.designAircraft({ type: "turboprop", mode: "size", params: { ...E.typeOf("turboprop").defaults } });
  const nc = P.turbofanPlan({ ...j.result, converged: false }), ne = P.turbofanPlan({ ...j.result, raw: { ...j.result.raw, thrustEachLbf: 0 } });
  const t = E.typeOf("transport"), big = P.turbofanPlan(E.designAircraft({ type: "transport", mode: "size", params: { ...t.defaults, bypassRatio: 40 } }));
  check("refusals: tf() refuses a field outside TURBOFAN_FIELDS; a propeller aircraft, an unconverged sizing, no thrust and an unclosable cycle each refuse in words",
    /not in TURBOFAN_FIELDS/.test(threw) && P.turbofanPlan(tp).kind === "not-jet" && nc.kind === "not-converged" && ne.kind === "no-engine" && big.kind === "no-cycle"
    && [nc, ne, big].every((x) => !x.ready && /^[A-Z][^0-9]*\.$/.test(x.text)), big.text);
}
check("analysis only: planning, what-ifs and refusals leave every sizing result exactly as the engine returned it",
  failing(live.map(([k, c]) => [k, JSON.stringify(c.result) === c.frozen || "changed"])).length === 0);

/* ── 4. The panel, rendered ── */
console.log("\n4. The panel, rendered in the Build tab");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".aircraft-turbofan-"));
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
const BAD = /\b(null|undefined|NaN|Infinity)\b|\[object Object\]/;
const OTHER = {
  SI: /\d\s?(lbf|psi|hp|lb\/s|lb\/h|ft\/s|ft²|°R|Btu|ft|lb|in)(?![\p{L}\/²³])/u,
  IMP: /\d\s?(kN|kPa|kW|kg\/s|kg\/h|m\/s|m²|mm|kg|K|kJ|g\/\(kN|m)(?![\p{L}\/²³])/u,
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
  const R = live.map(([k, c]) => [k, c, P.turbofanPlan(c.result, undefined, sys), render(c.result, sys)]);
  check(`${sys}: both jets render their engine view with the headline, every fact, station row, component row and note, and no null/undefined/NaN`,
    failing(R.map(([k, , pl, r]) => [k, (!r.err && r.view.includes(`data-engine-view="${pl.kind}"`) && !BAD.test(r.txt) && r.txt.includes(pl.ui.headline)
      && ["data-engine-facts", "data-engine-stations", "data-engine-components", "data-engine-ts", "data-engine-notes"].every((a) => r.view.includes(a))
      && pl.facts.every((f) => r.txt.includes(`${f.k} ${f.v}`) && r.txt.includes(f.src))
      && pl.ui.stations.rows.every((s) => r.txt.includes([s.name, ...s.cells].join(" ")))
      && pl.ui.components.rows.every((s) => r.txt.includes([s.name, ...s.cells, s.stagesText].join(" ")))
      && pl.notes.every((n) => r.txt.includes(n))) || r.err || (r.txt.match(BAD) || ["missing"])[0]])).length === 0,
    `transport ${R[0][3].view.length} chars`);
  const leak = (r) => { const m = r.txt.match(OTHER[sys]); return !m || r.txt.slice(Math.max(0, m.index - 60), m.index + 12); };
  check(sys === "SI" ? "SI: no imperial figure in the engine view" : "IMP: no metric figure in the engine view",
    failing(R.map(([k, , , r]) => [k, leak(r)])).length === 0, failing(R.map(([k, , , r]) => [k, leak(r)])).slice(0, 2).join(" | "));
  const w = render(CASES["bizjet/size"].result, sys), pl = P.turbofanPlan(CASES["bizjet/size"].result, undefined, sys);
  check(`${sys}: the T–s chart carries both streams, both isobars, its axis titles and a hover text for every point`,
    !w.err && pl.ui.chart.series.every((s) => w.txt.includes(s.name) && s.dots.every((d) => w.txt.includes(d.tip)))
    && pl.ui.chart.isobars.length === 2 && w.txt.includes(pl.ui.chart.xTitle) && w.txt.includes(pl.ui.chart.yTitle));
}
{
  const j = CASES["transport/size"].result;
  const tp = E.designAircraft({ type: "trainer", mode: "size", params: { ...E.typeOf("trainer").defaults } });
  const nc = render({ ...j, converged: false }, "SI", true), ne = render({ ...j, raw: { ...j.raw, thrustEachLbf: 0 } }, "IMP", true), pr = render(tp, "SI");
  check("the view on its own: an unconverged sizing and one with no thrust get their notice and no engine; the piston trainer's Build tab has no jet (only its piston engine)",
    /data-engine-notice="not-converged"/.test(nc.html) && /data-engine-notice="no-engine"/.test(ne.html) && !/data-engine-view/.test(nc.html + ne.html)
    && !pr.err && pr.html.length > 400 && (pr.html.match(/data-engine-view="[^"]*"/g) || []).every((m) => m === 'data-engine-view="piston"')
    && ![nc, ne].some((r) => r.err || BAD.test(r.txt)));
}

/* ── 5. Source ── */
console.log("\n5. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const PP = "src/classes/aircraft/powerplant/";
  const want = {
    "thermo.js": [],
    "cycle.js": ["../../transport/atmosphere.js", "./thermo.js"],
    "turbofan-plan.js": ["../../../lib/units.js", "../../../panels/cutaway/heat-ramp.js", "../../transport/engine-deck.js", "../../transport/size.js", "./cycle.js", "./thermo.js"],
    "turbofan-scene.js": ["../../../panels/cutaway/kit.js", "./turbofan-plan.js", "three"],
    "EngineView.jsx": ["../../../lib/display.js", "../../../lib/theme.js", "../../../lib/unit-system.jsx", "../../../ui/tokens.js", "../build-fly/ui.jsx", "./piston-plan.js", "./turbofan-plan.js", "./turboprop-plan.js", "react"],
  };
  const off = Object.entries(want).filter(([f, w]) => JSON.stringify(imports(read(PP + f))) !== JSON.stringify([...w].sort())).map(([f]) => `${f}: ${imports(read(PP + f)).join(", ")}`);
  check("each module imports only its allowlist: the gas nothing, the cycle the gas and the atmosphere, the scene three, the kit and the plan",
    off.length === 0, off.join(" | "));
  const plan = strip(read(PP + "turbofan-plan.js"));
  const used = [...plan.matchAll(/tf\(result, "(\w+)"\)/g)].map((m) => m[1]);
  const rest = plan.replace(/export function tf\(result, k\)/, "").replace(/return result\?\.\[k\];/, "").replace(/return result\?\.raw\?\.\[k\];/, "")
    .replace(/tf\(result, "\w+"\)/g, "").replace(/export function turbofanPlan\(result,/, "");
  check("the plan reads the sizing only through tf(), and every field it names is in TURBOFAN_FIELDS and every listed field is read",
    !/\bresult\b/.test(rest) && used.every((k) => P.TURBOFAN_FIELDS.includes(k)) && P.TURBOFAN_FIELDS.every((k) => used.includes(k)),
    `${new Set(used).size} fields${(rest.match(/.{0,40}\bresult\b.{0,20}/) || [""])[0]}`);
  const panel = strip(read(PP + "EngineView.jsx"));
  check("the panel reads no sizing field and works out no number: it hands the result to the plan, and prints the plan's text",
    !/\bresult\s*(\?\.|\.|\[)/.test(panel) && (panel.match(/\bresult\b/g) || []).length === 3
    && !/Math\.|toFixed|toLocaleString|toPrecision|convertDisplay|Number\.|parseFloat|\bfigure\(|\bshow\(|inUnits|unitOf/.test(panel));
  check("three.js stays lazy: the panel fetches each scene by a dynamic import and imports neither them nor three statically; the Build tab neither",
    /import\(\s*["']\.\/turbofan-scene\.js["']\s*\)/.test(panel) && /import\(\s*["']\.\/turboprop-scene\.js["']\s*\)/.test(panel)
    && ![panel, strip(read("src/classes/aircraft/build-fly/BuildTab.jsx"))].some((s) => /^\s*import\b[^;]*?from\s+["'](three(\/[^"']*)?|[^"']*turbo(fan|prop)-scene\.js)["']/m.test(s)
      || /^\s*import\s*["'](three(\/[^"']*)?|[^"']*turbo(fan|prop)-scene\.js)["']/m.test(s)));   // a bare side-effect import loads it too
  const scene = strip(read(PP + "turbofan-scene.js")), kit = read("src/panels/cutaway/kit.js");
  check("motion follows the reader's setting: the kit reads prefers-reduced-motion and the scene stands still under it",
    /prefers-reduced-motion: reduce/.test(kit) && /if \(!S \|\| st\.reduced\) return;/.test(scene));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const who = (re) => walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && re.test(strip(readFileSync(f, "utf8")))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  const PPs = "classes/aircraft/powerplant/";
  /* a module of the view: imported by its path from anywhere, or as ./name from beside it */
  const usersOf = (name) => {
    const n = name.replace(/\./g, "\\.");
    return [...new Set([...who(new RegExp(`["'][^"'\\n]*powerplant/${n}["']`)),
      ...who(new RegExp(`["']\\./${n}["']`)).filter((f) => f.startsWith(PPs))])].sort();
  };
  const users = { cycle: usersOf("cycle.js"), thermo: usersOf("thermo.js"), plan: usersOf("turbofan-plan.js"), view: usersOf("EngineView.jsx") };
  const ok = JSON.stringify(users.cycle) === JSON.stringify([PPs + "turbofan-plan.js", PPs + "turboprop-plan.js"])
    && JSON.stringify(users.thermo) === JSON.stringify([PPs + "cycle.js", PPs + "turbofan-plan.js", PPs + "turboprop-plan.js"])
    && JSON.stringify(users.plan) === JSON.stringify([PPs + "EngineView.jsx", PPs + "piston-plan.js", PPs + "turbofan-scene.js", PPs + "turboprop-plan.js", PPs + "turboprop-scene.js"]) && JSON.stringify(users.view) === JSON.stringify(["classes/aircraft/build-fly/BuildTab.jsx"]);
  check("analysis only: only the two plans import the cycle, only the cycle and the plans the gas, only the panel, the scenes and the turboprop and piston plans the jet plan, only the Build tab the panel",
    ok, Object.entries(users).map(([k, v]) => `${k}: ${v.join(", ")}`).join(" | "));
  const bt = read("src/classes/aircraft/build-fly/BuildTab.jsx");
  check("the Build tab mounts the engine view once, after the build", (bt.match(/<EngineView result=\{result\} \/>/g) || []).length === 1
    && bt.indexOf("<EngineView") > bt.lastIndexOf("</section>"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
