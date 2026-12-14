/* =====================================================================
   TURBOFAN — the sized jet's engine, station by station (pure: no React,
   no DOM)
   =====================================================================
   The Build tab of the jet airliner and the business jet draws one of the
   sized engines and runs its thermodynamic cycle at the design point, so
   a reader can see what each part does to the air and what it costs.
   Every number, sentence, path and colour the panel and the 3D scene show
   is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result, read through tf() from TURBOFAN_FIELDS
     source    a published value, named beside it
     derived   worked out here by the cycle (cycle.js, thermo.js)
     drawn     sized by nothing: blade counts, hub radii, axial spacing

   THE CYCLE. cycle.js reproduces NASA's pyCycle element by element and is
   checked against its published runs (validation/aircraft-turbofan.mjs).
   The engine is pyCycle's template for its kind, with the sizer's own
   numbers put in:
     jet airliner  separate-flow turbofan, example_cycles/
                   high_bypass_turbofan.py (the "HBTF", a CFM56-class
                   engine): its efficiencies, duct losses, bleeds, turbine
                   inlet temperature and station Mach numbers.
     business jet  mixed-flow turbofan, example_cycles/
                   mixedflow_turbofan.py without its afterburner: core and
                   bypass meet in a mixer ahead of one nozzle. Its inlet
                   duct (dP/P 0.0107) is left out, the intake meeting the
                   fan as the HBTF's does, and its turbine inlet
                   temperature is the HBTF's, as for the airliner. The ICAO
                   emissions databank lists the PW306A and PW306B as "MTF,
                   mixed turbofan"; the PW306D1 the class is sized on is
                   not in it, and is taken to be the same.
   Put in from the sizing: thrust, bypass ratio and flight condition. The
   design thrust is one engine's sea-level
   static thrust times the lapse the sizer itself applies at cruise
   (transport/size.js cruiseLapse: the deck's maximum-thrust ratio times
   the rating fraction, or Scholz's correlation): the most thrust the
   sized engine has there, the condition its cycle is drawn at.
   Chosen here, each stated where it is used:
     pressure ratio  the reference engine's take-off overall pressure ratio
                     in the ICAO emissions databank (EASA download 131424):
                     28.63 for the CFM56-7B27, 20 for the PW306A, applied
                     at the design point (assumption: no cruise value is
                     published).
     fan ratio       separate flow: the one that keeps the template's
                     ratio of core to bypass jet velocity (1.6443 in the
                     HBTF run); mixed: the one that brings the core to the
                     mixer at 1.05 times the bypass total pressure, the
                     mixed-flow template's own design rule.
     efficiencies    the template's, unchanged.
   The cycle's fuel use is its own, and is set beside the TSFC the sizer
   assumes, with the gap. It is not made to agree: matching the transport's
   0.60 lb/(lbf·h) would take all five efficiencies 0.05 higher (the booster
   at 0.976), and the business jet's 0.70 all five 0.06 lower, outside the
   range component efficiencies are published in. The gap is a comparison
   of two estimates, not a finding against either.
   The fuel is Jet-A with its own heat of formation (NASA/TP-2002-211556:
   43.0 MJ/kg lower heating value). pyCycle's examples treat the fuel as
   its elements, 44.8 MJ/kg; the validation reproduces them that way.

   LIMITS. Combustion is complete (no dissociation), so the fuel-air ratio
   reads about 0.5 % low at 1590 K and 0.9 % low at 1750 K against
   pyCycle's chemical equilibrium (measured, gated). The design point is
   one operating point: no compressor maps, no off-design.

   ANALYSIS ONLY. Nothing in the sizing reads this.
   ===================================================================== */
import * as C from "./cycle.js";
import * as TH from "./thermo.js";
import { deckShape } from "../../transport/engine-deck.js";
import { cruiseThrustRatio } from "../../transport/size.js";
import { HEAT_RAMP } from "../../../panels/cutaway/heat-ramp.js";
import { convertDisplay } from "../../../lib/units.js";

export const TURBOFAN_TITLE = "Engine — the sized turbofan, station by station";

const FT = 0.3048, LB = 0.45359237, LBF = 4.4482216152605, HP = 745.6998715822702, R_DEG = 1.8;

/* The only sizing-result fields this view reads. */
export const TURBOFAN_FIELDS = Object.freeze(["type", "converged", "inputs", "thrustEachLbf", "geometryInputs"]);
export function tf(result, k) {
  if (!TURBOFAN_FIELDS.includes(k)) throw new Error(`engine view: sizing field "${k}" is not in TURBOFAN_FIELDS`);
  if (k === "type" || k === "converged") return result?.[k];
  return result?.raw?.[k];
}

/* The reference engines, as their type-certificate data sheets and the
   ICAO emissions databank give them. Page numbers are the sheets' own. */
const E004 = "EASA TCDS E.004, CFM56-7B series, Issue 07, 9 January 2023";
const IME051 = "EASA TCDS IM.E.051, PW305 & PW306 series, Issue 04, 17 November 2015";
const EEDB = "ICAO Aircraft Engine Emissions Databank (EASA download 131424)";
export const REF_ENGINES = Object.freeze({
  transport: Object.freeze({
    model: "CFM56-7B27", maker: "CFM International", exhaust: "separate",
    takeoffN: 12143e1, takeoffSrc: `${E004}, p. 14 (12143 daN)`,
    stages: Object.freeze({ fan: 1, lpc: 3, hpc: 9, hpcCentrifugal: 0, hpt: 1, lpt: 4 }),
    stagesSrc: `${E004}, p. 13: "single stage fan, 3-stage low pressure compressor (LPC), 9-stage high pressure compressor (HPC)", "single stage high pressure turbine (HPT), 4-stage low pressure turbine (LPT)"`,
    combustor: "annular", combustorSrc: `${E004}, p. 13`,
    n1Max: 5382, n1MaxPct: 104, n2Max: 15183, n2MaxPct: 105, speedSrc: `${E004}, p. 19`,
    gasLimitC: 950, gasLimitName: "exhaust gas temperature, take-off, at the stage-2 LPT nozzle", gasLimitSrc: `${E004}, p. 17`,
    lengthMm: 2508, widthMm: 2118, heightMm: 1829, dimSrc: `${E004}, p. 13`,
    dryKg: 2386, drySrc: `${E004}, p. 14`,
    bpr: 5, opr: 28.63, eedbSrc: `${EEDB}, UID 3CM034 (CFM56-7B27): B/P ratio 5, pressure ratio 28.63, engine type TF`,
    bleedPorts: `${E004}, p. 17: air may be bled from the bypass duct and from the 5th and 9th HPC stages`,
  }),
  bizjet: Object.freeze({
    model: "PW306D1", maker: "Pratt & Whitney Canada", exhaust: "mixed",
    takeoffN: 2627e1, takeoffSrc: `${IME051}, p. 7 (2627 daN, PW306D/PW306D1)`,
    stages: Object.freeze({ fan: 1, lpc: 0, hpc: 5, hpcCentrifugal: 1, hpt: 2, lpt: 3 }),
    stagesSrc: `${IME051}, p. 6: "a 4-stage axial and single stage centrifugal high pressure compressor driven by a two stage high pressure turbine. The single stage wide chord fan is driven by a 3-stage low pressure turbine"`,
    combustor: "annular", combustorSrc: `${IME051}, p. 6`,
    n1Max: 11138, n1MaxPct: 105, n2Max: 28277, n2MaxPct: 105, speedSrc: `${IME051}, p. 9`,
    gasLimitC: 920, gasLimitName: "interturbine temperature, take-off", gasLimitSrc: `${IME051}, p. 8`,
    lengthMm: 1923, widthMm: 1139, heightMm: 1139, dimSrc: `${IME051}, p. 6 (overall length and diameter)`,
    dryKg: 524.4, drySrc: `${IME051}, p. 6`,
    bpr: 4.5, opr: 20, eedbSrc: `${EEDB}, UID 7PW077 (PW306A): B/P ratio 4.5, pressure ratio 20, engine type MTF; the PW306D1 is not in the databank`,
    bleedPorts: null,
  }),
});

/* pyCycle's templates (OpenMDAO/pyCycle, Apache-2.0, commit ee7e161). */
const HBTF_SRC = "pyCycle example_cycles/high_bypass_turbofan.py";
const MFTF_SRC = "pyCycle example_cycles/mixedflow_turbofan.py";
export const TEMPLATE = Object.freeze({
  T4: 2857 / R_DEG, hpx: 250 * HP, hpxFn: 5900 * LBF,
  eta: Object.freeze({ fan: 0.8948, lpc: 0.9243, hpc: 0.8707, hpt: 0.8888, lpt: 0.8996 }),
  recovery: 0.9990, lpcPR: 1.935, fanPR: 1.685,
  separate: Object.freeze({
    dPqP: Object.freeze({ duct4: 0.0048, duct6: 0.0101, burner: 0.0540, duct11: 0.0051, duct13: 0.0107, duct15: 0.0149 }),
    Cv: Object.freeze({ core: 0.9933, byp: 0.9939 }),
    bleeds: Object.freeze({ cool1: { fracW: 0.050708, fracP: 0.5, fracWork: 0.5 }, cool2: { fracW: 0.020274, fracP: 0.55, fracWork: 0.5 },
      cust: { fracW: 0.0445, fracP: 0.5, fracWork: 0.5 }, cool3: { fracW: 0.067214 }, cool4: { fracW: 0.101256 }, bypBld: { fracW: 0.005 } }),
    coolingEntry: Object.freeze({ cool1: 1.0, cool2: 0.0, cool3: 1.0, cool4: 0.0 }),
    /* the HBTF's own ratio of core to bypass jet velocity, each times its Cv (recomputed by the gate) */
    velocityRatio: 1.6443,
    MN: Object.freeze({ inlet: 0.751, fan: 0.4578, core: 0.3104, byp: 0.4518, duct4: 0.3121, lpc: 0.3059, duct6: 0.3563, hpc: 0.2442,
      bld3: 0.3000, burner: 0.1025, hpt: 0.3650, duct11: 0.3063, lpt: 0.4127, duct13: 0.4463, bypBld: 0.4489, duct15: 0.4589 }),
    src: `${HBTF_SRC}, lines 300-316 (Mach numbers) and the MPhbtf cycle parameters`,
  }),
  mixed: Object.freeze({
    dPqP: Object.freeze({ inlet: 0, core: 0.0048, lpc: 0.0101, burner: 0.0540, hpt: 0.0051, lpt: 0.0107, byp: 0.0107, mixer: 0.0107 }),
    Cv: 0.9933, MNbyp: 0.4463, ER: 1.05,
    bleeds: Object.freeze({ cool1: { fracW: 0.050708, fracP: 0.5, fracWork: 0.5 }, cool3: { fracW: 0.067214 } }),
    coolingEntry: Object.freeze({ cool1: 1.0, cool3: 1.0 }),
    MN: Object.freeze({ inlet: 0.751, fan: 0.4578, core: 0.3104, byp: 0.4518, duct4: 0.3121, hpc: 0.2442, bld3: 0.3000, burner: 0.1025,
      hpt: 0.3650, duct11: 0.3063, lpt: 0.4127, duct13: 0.4463, mixer: 0.4463 }),
    src: `${MFTF_SRC} (its afterburner and inlet duct left out, its nozzle taken as convergent with the HBTF core's Cv)`,
  }),
});
const FAN_HUB_TIP = 0.3125;      // pyCycle example_cycles/N+3ref/N3ref.py, the fan diameter from the inlet area
const NACELLE_OVER_FAN = 1.22;   // drawn: the widest nacelle radius over the fan tip radius
const FUEL = TH.FUELS["Jet-A(L)"];
export const LHV = C.lhvOf(FUEL);

/* Display units: the table's pairs where it has them (kPa/psi, kN/lbf,
   kW/hp, m²/ft², mm/in, kg/h/lb/h), and the engine's own here. K, kg/s and
   TSFC are paired here rather than in UNIT_TABLE: "K" is also the name of
   a coefficient elsewhere in the studio, and a table unit is converted
   wherever it appears. Each entry: [unit, factor from SI]. */
export const ENGINE_UNITS = Object.freeze({
  T: { SI: ["K", 1], IMP: ["°R", R_DEG] },
  P: { SI: ["kPa", 1e-3], IMP: ["psi", 1 / 6894.757293168361] },
  W: { SI: ["kg/s", 1], IMP: ["lb/s", 1 / LB] },
  F: { SI: ["kN", 1e-3], IMP: ["lbf", 1 / LBF] },
  pow: { SI: ["kW", 1e-3], IMP: ["hp", 1 / HP] },
  V: { SI: ["m/s", 1], IMP: ["ft/s", 1 / FT] },
  A: { SI: ["m²", 1], IMP: ["ft²", 1 / 0.09290304] },
  L: { SI: ["mm", 1e3], IMP: ["in", 1 / 0.0254] },
  mass: { SI: ["kg", 1], IMP: ["lb", 1 / LB] },
  wf: { SI: ["kg/h", 3600], IMP: ["lb/h", 3600 / LB] },
  tsfc: { SI: ["g/(kN·s)", 1e6], IMP: ["lb/(lbf·h)", (3600 * LBF) / LB] },
  s: { SI: ["kJ/(kg·K)", 1e-3], IMP: ["Btu/(lb·°R)", 1 / 4186.8] },
});
export function unitOf(kind, system) { return ENGINE_UNITS[kind][system === "IMP" ? "IMP" : "SI"][0]; }
export function inUnits(v, kind, system) { return v * ENGINE_UNITS[kind][system === "IMP" ? "IMP" : "SI"][1]; }
/* dp is for the SI page; the US page's units are coarser or finer, so they carry their own. An area keeps four
   significant figures on both pages, because the flow areas run from a few square centimetres to over a square metre. */
const IMP_DP = { F: 0, pow: 0, wf: 0, mass: 0, L: 1, P: 2, W: 1, V: 0, T: 0, tsfc: 4, s: 3 };
export function figure(v, kind, dp, system) {
  if (v == null || !isFinite(v)) return "—";
  const x = inUnits(v, kind, system);
  const d = kind === "A" ? Math.max(0, 3 - Math.floor(Math.log10(Math.abs(x) || 1))) : system === "IMP" && kind in IMP_DP ? IMP_DP[kind] : dp;
  return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function show(v, kind, dp, system) {
  const t = figure(v, kind, dp, system);
  return t === "—" ? t : `${t} ${unitOf(kind, system)}`;
}
const pct = (x, dp = 1) => `${(100 * x).toFixed(dp)} %`;

/* Gas temperature as a colour: the heat ramp's six colours (cutaway/
   heat-ramp.js) spread over the engine's range, free stream to turbine
   inlet. */
export const GAS_RAMP_K = Object.freeze([220, 420, 650, 900, 1250, 1650]);
export function gasHex(TK) {
  const stops = GAS_RAMP_K.map((t, i) => [t, HEAT_RAMP[i][1]]);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  if (!(TK > stops[0][0])) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (TK <= stops[i][0]) {
      const a = rgb(stops[i - 1][1]), b = rgb(stops[i][1]), f = (TK - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return hex(a.map((v, k) => v + (b[k] - v) * f));
    }
  }
  return stops[stops.length - 1][1];
}

/* What the reader can change. */
export const TURBOFAN_SETTINGS = Object.freeze({ t4: 0, opr: 1, view: "cutaway" });
export const TURBOFAN_CHOICES = Object.freeze({
  t4: Object.freeze([[-100, "−100 K"], [0, "as designed"], [100, "+100 K"]]),
  opr: Object.freeze([[0.8, "× 0.8"], [1, "as designed"], [1.2, "× 1.2"]]),
  view: Object.freeze([["assembled", "Assembled"], ["cutaway", "Cutaway"], ["section", "Half section"]]),
});

/* The cruise lapse exactly as transport/size.js cruiseLapse takes it. */
export function cruiseLapseOf(p) {
  if (p.thrustLapseMethod === "deck") return deckShape(p.cruiseMach, p.cruiseAltFt).maxThrustRatio * p.cruiseRatingFraction;
  return cruiseThrustRatio(p.bypassRatio, p.cruiseAltFt);
}

/* Secant on x for f(x) = 0, from x0 and x1. */
function secant(f, x0, x1, tol, what) {
  let f0 = f(x0), f1 = f(x1);
  for (let i = 0; i < 40; i++) {
    if (Math.abs(f1.e) < tol) return f1;
    const x2 = x1 - f1.e * (x1 - x0) / (f1.e - f0.e);
    if (!isFinite(x2)) break;
    x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
  }
  if (Math.abs(f1.e) < tol * 1e3) return f1;
  throw new Error(`engine view: the ${what} did not converge`);
}

/* One design point: the fan ratio solved by the layout's rule, the HPC
   ratio by the pressure ratio, the mass flow by the thrust. */
function designPoint(kind, base, t4, opr) {
  const T = TEMPLATE, eta = T.eta;
  if (kind === "separate") {
    const S = T.separate, D = S.dPqP;
    const run = (fpr, W0) => C.turbofanDesign({ ...base, fanPR: fpr, lpcPR: T.lpcPR,
      hpcPR: opr / (fpr * (1 - D.duct4) * T.lpcPR * (1 - D.duct6)), T4: t4, eta, recovery: T.recovery, dPqP: D, Cv: S.Cv,
      bleeds: S.bleeds, coolingEntry: S.coolingEntry, fuel: FUEL }, W0);
    let Wg;
    const f = (fpr) => { const r = run(fpr, Wg); Wg = r.W; return { r, e: (r.cn.V * S.Cv.core) / (r.bn.V * S.Cv.byp) / S.velocityRatio - 1 }; };
    return secant(f, T.fanPR, T.fanPR * 1.03, 1e-10, "fan pressure ratio").r;
  }
  const M = T.mixed;
  return C.mixedTurbofanDesign({ ...base, fanPR: T.fanPR, lpcPR: 1, OPR: opr, T4: t4, Tab: null, eta, recovery: T.recovery,
    dPqP: M.dPqP, MNbyp: M.MNbyp, nozzle: { type: "CV", Cv: M.Cv }, bleeds: M.bleeds, coolingEntry: M.coolingEntry,
    fuel: FUEL, ER: M.ER, solveFor: "fanPR" });
}

const CACHE = new Map();
function memo(key, make) {
  if (CACHE.has(key)) return CACHE.get(key);
  const v = make();
  if (CACHE.size > 24) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, v);
  return v;
}

/* The design point at the template's own settings. */
function baseline(type, p, thrustLbf) {
  const ref = REF_ENGINES[type], kind = ref.exhaust;
  const lapse = cruiseLapseOf(p), Fn = thrustLbf * LBF * lapse;
  const base = { altM: p.cruiseAltFt * FT, M0: p.cruiseMach, dTisa: 0, Fn, BPR: p.bypassRatio,
    hpx: TEMPLATE.hpx * Fn / TEMPLATE.hpxFn };
  const sizerTSFC = (p.tsfcCruise * LB) / (LBF * 3600);        // kg/(N s)
  return { ref, kind, lapse, Fn, base, sizerTSFC, r: designPoint(kind, base, TEMPLATE.T4, ref.opr) };
}

/* ---------------- what the panel and scene show ---------------- */
const STATION_NAMES = {
  separate: [["fc", "Free stream", null], ["inl", "Fan face", "inlet"], ["fan", "Fan exit", "fan"], ["core0", "Core inlet", "core"], ["d4", "Booster inlet", "duct4"],
    ["lpc", "Booster exit", "lpc"], ["d6", "HPC inlet", "duct6"], ["hpc", "HPC exit", "hpc"], ["b3", "Combustor inlet", "bld3"],
    ["bur", "Turbine inlet", "burner"], ["hpt", "HPT exit", "hpt"], ["d11", "LPT inlet", "duct11"], ["lpt", "LPT exit", "lpt"],
    ["d13", "Core nozzle inlet", "duct13"], ["cn", "Core nozzle throat", null], ["byp0", "Bypass duct inlet", "byp"],
    ["d15", "Bypass nozzle inlet", "duct15"], ["bn", "Bypass nozzle throat", null]],
  mixed: [["fc", "Free stream", null], ["inl", "Fan face", "inlet"], ["fan", "Fan exit", "fan"], ["core0", "Core inlet", "core"], ["d4", "HPC inlet", "duct4"],
    ["hpc", "HPC exit", "hpc"], ["b3", "Combustor inlet", "bld3"], ["bur", "Turbine inlet", "burner"], ["hpt", "HPT exit", "hpt"],
    ["d11", "LPT inlet", "duct11"], ["lpt", "LPT exit", "lpt"], ["d13", "Mixer, core side", "duct13"], ["d15", "Mixer, bypass side", "mixer"],
    ["mix", "Mixer exit", null], ["nz", "Nozzle throat", null]],
};
function stOf(r, id) {
  const e = r[id];
  if (!e) return null;
  if (id === "fc") return { Tt: e.Tt, Pt: e.Pt, W: r.W, g: e.g, Ts: e.Ts, Ps: e.Ps, V: e.V0, M: e.M0 };
  if (id === "mix") return { ...e.out, M: e.M, A: e.A };
  if (id === "cn" || id === "bn" || id === "nz") return { Tt: e.in.Tt, Pt: e.in.Pt, W: e.in.W, g: e.in.g, Ts: e.Ts, Ps: e.Ps, V: e.V, M: e.M, A: e.A };
  return e.out ?? e;
}

/* The engine, drawn to the sizer's nacelle and the cycle's areas. Units: m. */
function flowpath(type, kind, ref, rows, geo, fanD) {
  const Lnac = (geo?.nacelleLength ?? 0) * FT, Dnac = (geo?.nacelleDiameter ?? 0) * FT;
  /* the nacelle is drawn round the cycle's fan, its widest at 1.22 × the fan radius (drawn); the sizer's own
     nacelle diameter is drawn beside it as a hoop, so the two can be compared */
  const R = fanD / 2, Rdraw = NACELLE_OVER_FAN * R;
  const S = ref.stages;
  /* axial stations as fractions of the nacelle length (drawn) */
  const sep = kind === "separate";
  const X = sep
    ? { lip: 0, fan: 0.17, split: 0.25, lpc0: 0.26, lpc1: 0.34, hpc0: 0.36, hpc1: 0.58, comb0: 0.59, comb1: 0.68, hpt0: 0.69, hpt1: 0.73,
        lpt0: 0.745, lpt1: 0.88, cowl: 0.70, exit: 0.98, plug: 1.06 }
    : { lip: 0, fan: 0.15, split: 0.22, lpc0: 0.22, lpc1: 0.22, hpc0: 0.24, hpc1: 0.50, comb0: 0.51, comb1: 0.60, hpt0: 0.61, hpt1: 0.67,
        lpt0: 0.68, lpt1: 0.80, mix: 0.82, cowl: 1.0, exit: 1.0, plug: 0.97 };
  const x = (k) => X[k] * Lnac;
  const byId = Object.fromEntries(rows.map((s) => [s.id, s]));
  /* an annulus from a hub radius (drawn, as a fraction of the fan tip) and the cycle's flow area */
  const ann = (id, hubFrac) => { const A = byId[id]?.A ?? 0, rh = hubFrac * R; return { rh, rt: Math.sqrt(rh * rh + A / Math.PI) }; };
  const core = [
    { x: x("split"), ...ann("core0", FAN_HUB_TIP * 1.05) },
    ...(S.lpc ? [{ x: x("lpc0"), ...ann("d4", 0.36) }, { x: x("lpc1"), ...ann("lpc", 0.36) }] : []),
    { x: x("hpc0"), ...ann(S.lpc ? "d6" : "d4", 0.27) },
    { x: x("hpc1"), ...ann("hpc", 0.27) },
    { x: x("comb0"), ...ann("b3", 0.26) },
    { x: x("comb1"), ...ann("bur", 0.26) },
    { x: x("hpt1"), ...ann("hpt", 0.27) },
    { x: x("lpt0"), ...ann("d11", 0.28) },
    { x: x("lpt1"), ...ann("lpt", 0.30) },
  ];
  const rows3 = (n, x0, x1, kindRow) => Array.from({ length: n }, (_, i) => ({ x: x0 + (i + 0.5) * (x1 - x0) / n, kind: kindRow, i: i + 1 }));
  const blades = [
    { part: "fan", x: x("fan"), rh: FAN_HUB_TIP * R, rt: R, n: S.fan },
    ...rows3(S.lpc, x("lpc0"), x("lpc1"), "lpc").map((b) => ({ part: "lpc", ...b })),
    ...rows3(S.hpc - S.hpcCentrifugal, x("hpc0"), x("hpc1") - (S.hpcCentrifugal ? 0.06 * Lnac : 0), "hpc").map((b) => ({ part: "hpc", ...b })),
    ...(S.hpcCentrifugal ? [{ part: "hpc", kind: "impeller", x: x("hpc1") - 0.03 * Lnac, i: S.hpc }] : []),
    ...rows3(S.hpt, x("hpt0"), x("hpt1"), "hpt").map((b) => ({ part: "hpt", ...b })),
    ...rows3(S.lpt, x("lpt0"), x("lpt1"), "lpt").map((b) => ({ part: "lpt", ...b })),
  ];
  return { Lnac, Dnac, R, Rdraw, Rsizer: Dnac / 2, fanD, X: Object.fromEntries(Object.keys(X).map((k) => [k, x(k)])), core, blades,
    nozzle: sep ? { coreExit: x("exit"), plug: x("plug"), fanCowl: x("cowl") } : { mixer: x("mix"), exit: x("exit") } };
}

/* T–s points for the chart: entropy per kg of the gas at each station,
   from the free stream's static state. */
function tsChart(kind, r) {
  const air = r.fc.g, P0 = r.fc.Ps, s0 = TH.sT(r.fc.Ts, air);
  const s = (T, P, g) => TH.sT(T, g) - g.R * Math.log(P / P0) - s0;
  const pt = (label, T, P, g) => ({ label, T, s: s(T, P, g) });
  const st = (label, e) => pt(label, e.Tt, e.Pt, e.g);
  const core = [pt("Free stream (static)", r.fc.Ts, r.fc.Ps, air), st("Fan face", r.inl.out), st("Fan exit", r.fan.out)];
  if (r.lpc) core.push(st("Booster exit", r.lpc.out));
  core.push(st("HPC exit", r.hpc.out), st("Turbine inlet", r.bur.out), st("HPT exit", r.hpt.out), st("LPT exit", r.lpt.out));
  const noz = kind === "separate" ? r.cn : r.nz;
  if (kind === "mixed") core.push(st("Mixer exit", r.mix.out));
  core.push(pt(kind === "separate" ? "Core jet (static)" : "Jet (static)", noz.Ts, noz.Ps, noz.in.g));
  const byp = kind === "separate"
    ? [pt("Fan face", r.inl.out.Tt, r.inl.out.Pt, air), st("Fan exit", r.fan.out), pt("Bypass jet (static)", r.bn.Ts, r.bn.Ps, air)]
    : [pt("Fan face", r.inl.out.Tt, r.inl.out.Pt, air), st("Fan exit", r.fan.out), st("Mixer, bypass side", r.d15)];
  const isobar = (P, g, label) => ({ label, pts: Array.from({ length: 33 }, (_, i) => { const T = 200 + i * 56.25; return { T, s: s(T, P, g) }; }) });
  return { core, byp, isobars: [isobar(P0, air, "ambient static pressure"), isobar(r.hpc.out.Pt, air, "HPC exit pressure")] };
}

/* Round tick values for an axis. */
function ticks(lo, hi, n = 5) {
  const step0 = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(step0))), m = step0 / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
/* The T–s chart drawn: positions in a 640 × 340 box, ticks, labels and each point's hover text, in the page's units. */
export const TS_BOX = Object.freeze({ W: 640, H: 340, l: 58, r: 110, t: 14, b: 44 });
/* ts: { core, byp?, isobars, names?, aria? }: a layout with one stream (the turboprop) leaves byp out. */
export function tsDrawn(ts, system) {
  const B = TS_BOX, tx = (v) => inUnits(v, "s", system), ty = (v) => inUnits(v, "T", system);
  const byp = ts.byp ?? [], names = ts.names ?? { core: "Core stream", byp: "Bypass stream" };
  const all = [...ts.core, ...byp];
  const Tmax = Math.max(...all.map((p) => p.T)) * 1.06, Tmin = Math.min(...all.map((p) => p.T)) * 0.9;
  const s0 = Math.min(...all.map((p) => p.s)), s1 = Math.max(...all.map((p) => p.s)), pad = 0.12 * (s1 - s0);
  const xa = tx(s0 - pad), xb = tx(s1 + pad), ya = ty(Tmin), yb = ty(Tmax);
  const PX = (v) => +(B.l + ((v - xa) / (xb - xa)) * (B.W - B.l - B.r)).toFixed(1);
  const PY = (v) => +(B.H - B.b - ((v - ya) / (yb - ya)) * (B.H - B.t - B.b)).toFixed(1);
  const X = (s) => PX(tx(s)), Y = (T) => PY(ty(T));
  const line = (pts) => pts.map((p) => `${X(p.s)},${Y(p.T)}`).join(" ");
  const series = [["core", names.core, ts.core], ["byp", names.byp, byp]].filter(([, , pts]) => pts.length).map(([k, name, pts]) => {
    const at = pts[k === "core" ? pts.length - 1 : 2];
    return { k, name, points: line(pts), label: { x: X(at.s) + 10, y: Y(at.T) + (k === "core" ? 4 : -10) },
      dots: pts.map((p) => {
        const x = X(p.s), y = Y(p.T), left = x > B.W - B.r - 150;
        return { x, y, title: p.label, sub: `${show(p.T, "T", 0, system)} · ${show(p.s, "s", 3, system)}`,
          tip: `${p.label}: ${show(p.T, "T", 0, system)}, ${show(p.s, "s", 3, system)} from the free stream`,
          box: { x: left ? x - 214 : x + 10, y: Math.max(B.t, y - 40) } };
      }) };
  });
  const isobars = ts.isobars.map((b) => {
    const pts = b.pts.filter((p) => p.T >= Tmin && p.T <= Tmax && p.s >= s0 - pad && p.s <= s1 + pad);
    const e = pts[pts.length - 1];
    return pts.length > 1 ? { label: b.label, points: line(pts), lx: X(e.s) + 4, ly: Y(e.T) + 4 } : null;
  }).filter(Boolean);
  return { ...B, series, isobars, aria: ts.aria ?? "Total temperature against entropy, station by station, for the core and the bypass air",
    yTicks: ticks(ya, yb).map((v) => ({ y: PY(v), label: v.toLocaleString("en-US") })),
    xTicks: ticks(xa, xb).map((v) => ({ x: PX(v), label: v.toLocaleString("en-US") })),
    xTitle: `Entropy from the free stream, ${unitOf("s", system)}`, yTitle: `Total temperature, ${unitOf("T", system)}` };
}

export function turbofanPlan(result, settings = TURBOFAN_SETTINGS, system = "SI") {
  const st = { ...TURBOFAN_SETTINGS, ...settings };
  const type = tf(result, "type");
  const ref = REF_ENGINES[type];
  if (!ref)
    return { ready: false, kind: "not-jet", text: "The engine view draws the turbofans of the jet airliner and the business jet; this aircraft has propellers." };
  if (!tf(result, "converged"))
    return { ready: false, kind: "not-converged", text: "The sizing has not converged, so there is no engine to draw. Change the inputs until it converges." };
  const p = tf(result, "inputs"), thrustLbf = tf(result, "thrustEachLbf"), geo = tf(result, "geometryInputs");
  if (!(thrustLbf > 0) || !(p?.bypassRatio > 0) || !(p?.tsfcCruise > 0))
    return { ready: false, kind: "no-engine", text: "The sizing gave no thrust, bypass ratio or cruise fuel use, so there is no cycle to run." };

  const key = JSON.stringify([type, thrustLbf, p.bypassRatio, p.tsfcCruise, p.cruiseMach, p.cruiseAltFt, p.thrustLapseMethod, p.cruiseRatingFraction]);
  let B;
  try { B = memo(key, () => baseline(type, p, thrustLbf)); }
  catch { return { ready: false, kind: "no-cycle", text: "The cycle could not be closed for these inputs, so there is no engine to draw. A bypass ratio nearer the reference engine's usually closes it." }; }
  const kind = B.kind;
  const what = st.t4 !== 0 || st.opr !== 1;
  let r;
  try { r = what ? memo(key + JSON.stringify([st.t4, st.opr]), () => designPoint(kind, B.base, TEMPLATE.T4 + st.t4, ref.opr * st.opr)) : B.r; }
  catch { return { ready: false, kind: "no-cycle", text: "That what-if has no design point. Pick another." }; }

  const f = (v, k, dp) => show(v, k, dp, system);
  const T = TEMPLATE, S = kind === "separate" ? T.separate : T.mixed;

  /* stations */
  const rows = STATION_NAMES[kind].map(([id, name, mnKey]) => {
    const s = stOf(r, id);
    if (!s) return null;
    const MN = mnKey ? S.MN[mnKey] : s.M;
    const A = s.A ?? (mnKey ? C.areaAt(s, MN) : null);
    return { id, name, Tt: s.Tt, Pt: s.Pt, W: s.W, MN, A, far: s.g.far, g: s.g, hex: gasHex(s.Tt) };
  }).filter(Boolean);

  /* fan diameter from the fan-face area (N3ref's rule) */
  const Aface = C.areaAt(r.inl.out, S.MN.inlet);
  const fanD = 2 * Math.sqrt(Aface / (Math.PI * (1 - FAN_HUB_TIP * FAN_HUB_TIP)));

  /* components */
  const stageN = ref.stages, Wcore = r.fan.out.W / (1 + (r.BPR ?? p.bypassRatio));
  const comp = (id, name, el, n, role) => el && ({ id, name, role, PR: el.PR, eta: el.eta, etaPoly: el.etaPoly, power: el.power,
    Tin: el.in.Tt, Tout: el.out.Tt, Pin: el.in.Pt, Pout: el.out.Pt, stages: n, stageExits: C.stagesOf(el, Math.max(1, n)) });
  const coolW = (el) => (el.cooling ?? []).reduce((a, c) => a + c.st.W, 0);
  const components = [
    comp("fan", "Fan", r.fan, stageN.fan, "compressor"),
    ...(r.lpc ? [comp("lpc", "Booster (LPC)", r.lpc, stageN.lpc, "compressor")] : []),
    comp("hpc", stageN.hpcCentrifugal ? `HPC (${stageN.hpc - stageN.hpcCentrifugal} axial + ${stageN.hpcCentrifugal} centrifugal)` : "HPC", r.hpc, stageN.hpc, "compressor"),
    { ...comp("hpt", "HPT", r.hpt, stageN.hpt, "turbine"), coolW: coolW(r.hpt) },
    { ...comp("lpt", "LPT", r.lpt, stageN.lpt, "turbine"), coolW: coolW(r.lpt) },
  ];

  /* performance */
  const noz = kind === "separate" ? [r.cn, r.bn] : [r.nz];
  const KE = noz.reduce((a, n) => a + 0.5 * n.in.W * (n.Fg / n.in.W) ** 2, 0) - 0.5 * r.W * r.fc.V0 ** 2;
  const Q = r.Wfuel * LHV, thrustPow = r.Fn * r.fc.V0;
  const perf = { Fn: r.Fn, Fg: r.Fg, Fram: r.inl.Fram, W: r.W, Wcore, BPR: r.BPR ?? p.bypassRatio, FPR: r.fan.PR, OPR: r.OPR, T4: r.bur.out.Tt,
    TSFC: r.TSFC, Wfuel: r.Wfuel, far: r.bur.far, etaTh: KE / Q, etaP: thrustPow / KE, etaO: thrustPow / Q, specThrust: r.Fn / r.W, hpx: B.base.hpx,
    sizerTSFC: B.sizerTSFC, tsfcGap: r.TSFC / B.sizerTSFC - 1, Vjets: noz.map((n) => n.Fg / n.in.W) };

  /* spool speeds: 100 % from the sheet, scaled at constant tip speed (diameter as the square root of thrust) */
  const scale = Math.sqrt(ref.takeoffN / (thrustLbf * LBF));
  const n1 = (ref.n1Max / (ref.n1MaxPct / 100)) * scale, n2 = (ref.n2Max / (ref.n2MaxPct / 100)) * scale;

  const fp = flowpath(type, kind, ref, rows, geo, fanD);
  const ts = tsChart(kind, r);

  /* the paths the flow particles follow: [x, r, Tt, V] */
  const at = (id) => rows.find((s) => s.id === id);
  const vOf = (s) => (s?.MN != null ? TH.staticAtMach(s.Tt, s.Pt, Math.min(s.MN, 1), s.g).V : 0);
  const mid = (c) => (c.rh + c.rt) / 2;
  const corePts = fp.core.map((c, i) => ({ x: c.x, r: mid(c) }));
  const coreIds = kind === "separate" ? ["core0", ...(r.lpc ? ["d4", "lpc"] : []), "d6", "hpc", "b3", "bur", "hpt", "d11", "lpt"]
    : ["core0", "d4", "hpc", "b3", "bur", "hpt", "d11", "lpt"];
  const corePath = [{ x: fp.X.lip, r: 0.55 * fp.R, ...pick(at("inl")) }, { x: fp.X.fan, r: 0.45 * fp.R, ...pick(at("inl")) },
    ...corePts.map((c, i) => ({ ...c, ...pick(at(coreIds[Math.min(i, coreIds.length - 1)])) })),
    { x: kind === "separate" ? fp.nozzle.coreExit : fp.nozzle.exit, r: 0.18 * fp.R, ...pick(at(kind === "separate" ? "d13" : "mix")) }];
  function pick(s) { return s ? { Tt: s.Tt, V: vOf(s), hex: s.hex } : { Tt: r.fc.Tt, V: r.fc.V0, hex: gasHex(r.fc.Tt) }; }
  const bypR = (fp.R + Math.max(...fp.core.map((c) => c.rt))) / 2;
  const bypPath = [{ x: fp.X.lip, r: 0.8 * fp.R, ...pick(at("inl")) }, { x: fp.X.fan, r: 0.78 * fp.R, ...pick(at("inl")) },
    { x: fp.X.split, r: bypR, ...pick(at("fan")) },
    { x: kind === "separate" ? fp.nozzle.fanCowl : fp.nozzle.mixer, r: kind === "separate" ? 0.6 * fp.R : 0.55 * fp.R, ...pick(at(kind === "separate" ? "d15" : "d15")) }];
  if (kind === "mixed") bypPath.push({ x: fp.nozzle.exit, r: 0.3 * fp.R, ...pick(at("mix")) });
  else bypPath.push({ x: fp.nozzle.fanCowl + 0.12 * fp.Lnac, r: 0.6 * fp.R, ...pick(at("d15")) });

  /* parts: what a click explains */
  const compById = Object.fromEntries(components.map((c) => [c.id, c]));
  const partLine = (c) => c ? [`pressure ratio ${c.PR.toFixed(3)}`, `isentropic efficiency ${c.eta.toFixed(4)}`, `${c.role === "turbine" ? "delivers" : "absorbs"} ${f(c.power, "pow", 0)}`,
    `${f(c.Tin, "T", 0)} in, ${f(c.Tout, "T", 0)} out`] : [];
  const parts = [
    { id: "nacelle", name: "Nacelle and intake", what: "Slows the free stream to the fan face with almost no loss of total pressure.", lines: [`ram recovery ${T.recovery}`, `ram drag ${f(r.inl.Fram, "F", 2)}`, `nacelle ${f(fp.Dnac, "L", 0)} × ${f(fp.Lnac, "L", 0)} (the sizer's)`] },
    { id: "fan", name: "Fan", what: "Raises the pressure of all the air a little; most of it goes round the core and makes most of the thrust.", lines: [...partLine(compById.fan), `fan diameter ${f(fanD, "L", 0)}`, `bypass ratio ${perf.BPR.toFixed(2)}`] },
    ...(r.lpc ? [{ id: "lpc", name: "Booster (LPC)", what: "Supercharges the core air on the fan's shaft before the HPC.", lines: partLine(compById.lpc) }] : []),
    { id: "hpc", name: compById.hpc.name, what: "Raises the core air to the combustor pressure on the high-pressure shaft; air is bled from it to cool the turbines.", lines: [...partLine(compById.hpc), `overall pressure ratio ${perf.OPR.toFixed(2)}`] },
    { id: "combustor", name: "Combustor (annular)", what: "Burns the fuel at nearly constant pressure, raising the core gas to the turbine inlet temperature.", lines: [`turbine inlet ${f(perf.T4, "T", 0)}`, `fuel-air ratio ${perf.far.toFixed(5)}`, `fuel flow ${f(perf.Wfuel, "wf", 0)}`, `pressure loss ${pct(r.bur.out.Pt / r.bur.in.Pt - 1)}`] },
    { id: "hpt", name: "High-pressure turbine", what: "Drives the HPC and the accessories; cooled by air bled from the HPC.", lines: [...partLine(compById.hpt), `cooling air ${f(compById.hpt.coolW, "W", 2)}`] },
    { id: "lpt", name: "Low-pressure turbine", what: "Drives the fan" + (r.lpc ? " and the booster" : "") + " through the shaft that runs inside the HP shaft.", lines: [...partLine(compById.lpt), `cooling air ${f(compById.lpt.coolW, "W", 2)}`] },
    { id: "shafts", name: "Shafts", what: "Two concentric spools: the LP shaft (fan" + (r.lpc ? ", booster" : "") + ", LPT) inside the HP shaft (HPC, HPT).", lines: [`N1 at 100 % ${n1.toFixed(0)} rpm`, `N2 at 100 % ${n2.toFixed(0)} rpm`, `HP shaft extraction ${f(perf.hpx, "pow", 0)}`] },
    ...(kind === "mixed" ? [{ id: "mixer", name: "Mixer", what: "The core and bypass streams meet at one static pressure and leave as one, through one nozzle.", lines: [`core over bypass total pressure ${r.mix.ER.toFixed(3)}`, `mixed Mach ${r.mix.M.toFixed(3)}`, `area ${f(r.mix.A, "A", 3)}`] }] : []),
    ...noz.map((n, i) => ({ id: kind === "separate" ? (i ? "bypassNozzle" : "coreNozzle") : "nozzle", name: kind === "separate" ? (i ? "Bypass nozzle" : "Core nozzle") : "Nozzle",
      what: n.choked ? "Choked: the gas leaves at the speed of sound and above ambient pressure, which adds pressure thrust." : "Expands the gas to ambient pressure.",
      lines: [`pressure ratio ${n.PR.toFixed(3)}`, `jet ${f(n.V, "V", 0)}`, `throat ${f(n.A, "A", 3)}`, `gross thrust ${f(n.Fg, "F", 2)}`] })),
  ];

  const altC = convertDisplay(p.cruiseAltFt.toLocaleString("en-US"), "ft", system), alt = `${altC.value} ${altC.unit}`;
  const lapseName = p.thrustLapseMethod === "deck" ? `the deck's maximum-thrust ratio${p.cruiseRatingFraction !== 1 ? ` × ${p.cruiseRatingFraction}` : ""}` : "Scholz's correlation (5.29)";
  const facts = [
    { k: "Reference engine", v: `${ref.maker} ${ref.model}`, basis: "source", src: ref.takeoffSrc },
    { k: "Design thrust (one engine)", v: f(r.Fn, "F", 2), basis: "sized", src: `${f(thrustLbf * LBF, "F", 1)} sea-level static × ${B.lapse.toFixed(4)} (${lapseName}) at M ${p.cruiseMach}, ${alt}` },
    { k: "Bypass ratio", v: perf.BPR.toFixed(2), basis: "sized", src: "the sizer's input" },
    { k: "Overall pressure ratio", v: perf.OPR.toFixed(2), basis: what && st.opr !== 1 ? "derived" : "source", src: ref.eedbSrc },
    { k: "Fan pressure ratio", v: perf.FPR.toFixed(3), basis: "derived", src: kind === "separate" ? `keeps the template's core-to-bypass jet velocity ratio ${S.velocityRatio}` : `brings the core to the mixer at ${S.ER} × the bypass total pressure` },
    { k: "Turbine inlet temperature", v: f(perf.T4, "T", 0), basis: "source", src: `${HBTF_SRC}: ${f(T.T4, "T", 0)}${st.t4 ? `, ${st.t4 > 0 ? "+" : "−"}${f(Math.abs(st.t4), "T", 0)} what-if` : ""}` },
    { k: "TSFC, this cycle", v: f(perf.TSFC, "tsfc", system === "IMP" ? 4 : 2), basis: "derived", src: `fuel flow ÷ thrust at the design point${what ? ", with the what-if" : ""}` },
    { k: "TSFC, the sizer's", v: f(B.sizerTSFC, "tsfc", system === "IMP" ? 4 : 2), basis: "sized", src: `the sizer's cruise input; this cycle burns ${Math.abs(100 * perf.tsfcGap).toFixed(1)} % ${perf.tsfcGap >= 0 ? "more" : "less"}` },
    { k: "Air mass flow", v: f(perf.W, "W", 1), basis: "derived", src: "the flow that gives the design thrust" },
    { k: "Fan diameter (cycle)", v: f(fanD, "L", 0), basis: "derived", src: `fan-face area at M ${S.MN.inlet}, hub/tip ${FAN_HUB_TIP} (pyCycle N3ref.py)` },
    { k: "Nacelle diameter (sizer)", v: f(fp.Dnac, "L", 0), basis: "sized", src: "the sizer's: its reference nacelle × √(thrust ÷ reference thrust), FLOPS Eq. 70–71; drawn as the dashed hoop" },
    { k: "Thermal · propulsive · overall efficiency", v: `${pct(perf.etaTh)} · ${pct(perf.etaP)} · ${pct(perf.etaO)}`, basis: "derived", src: `jet kinetic power over fuel power (lower heating value ${(LHV / 1e6).toFixed(2)} MJ/kg); thrust power over jet kinetic power` },
  ];
  const notes = [
    `The cycle is ${kind === "separate" ? "pyCycle's separate-flow turbofan" : "pyCycle's mixed-flow turbofan without its afterburner"} with the sizer's thrust, bypass ratio and flight condition put in. It is one design point: no compressor maps, no off-design.`,
    `Combustion is complete, with no dissociation: the fuel-air ratio reads about 0.5 % low at ${f(1590, "T", 0)} and 0.9 % low at ${f(1750, "T", 0)} against pyCycle's equilibrium chemistry.`,
    `The cycle's fuel use is its own, with pyCycle's component efficiencies; the sizer's cruise TSFC is shown beside it, not forced on it.`,
    `The pressure ratio is the reference engine's take-off value in the ICAO emissions databank, used at cruise; no cruise value is published.`,
    `Stage counts are the ${ref.model}'s (${kind === "separate" ? E004 : IME051}); blade numbers, hub radii and axial spacing are drawn, not sized. Flow areas are the cycle's.`,
    ...(kind === "mixed" ? ["The ICAO databank lists the PW306A and PW306B as mixed turbofans; the PW306D1 is taken to be the same. The nozzle is taken as convergent."] : []),
    `The nacelle is drawn round the cycle's fan, ${NACELLE_OVER_FAN} × its diameter at the widest; the sizer's nacelle (${f(fp.Dnac, "L", 0)}) is the dashed hoop, ${fp.Dnac >= fanD ? `${pct(Math.abs(fp.Dnac / (NACELLE_OVER_FAN * fanD) - 1), 0)} ${fp.Dnac >= NACELLE_OVER_FAN * fanD ? "wider" : "narrower"} than the drawn one` : "narrower than the cycle's fan"}.`,
    "Analysis only: nothing in the sizing reads this view.",
  ];
  /* what the panel prints, formatted here so the panel works out no number */
  const u = (k) => unitOf(k, system);
  const ui = {
    kicker: `Engine · ${kind === "separate" ? "separate-flow turbofan" : "mixed-flow turbofan"}`,
    sceneLabel: "The sized turbofan in 3D, station by station",
    headline: `${ref.maker} ${ref.model} class · ${f(r.Fn, "F", 2)} at the design point · ${perf.BPR.toFixed(2)} bypass ratio · ${perf.OPR.toFixed(1)} pressure ratio`,
    t4: TURBOFAN_CHOICES.t4.map(([v]) => [v, v === 0 ? "as designed" : `${v > 0 ? "+" : "−"}${f(Math.abs(v), "T", 0)}`]),
    opr: TURBOFAN_CHOICES.opr,
    ramp: { gradient: GAS_RAMP_K.map((t, i) => `${gasHex(t)} ${(100 * i) / (GAS_RAMP_K.length - 1)}%`).join(", "),
      ticks: [GAS_RAMP_K[0], GAS_RAMP_K[2], GAS_RAMP_K[4], GAS_RAMP_K[5]].map((t) => figure(t, "T", 0, system)), unit: u("T") },
    stations: { heads: ["Station", `Total temperature (${u("T")})`, `Total pressure (${u("P")})`, `Mass flow (${u("W")})`, "Mach", `Flow area (${u("A")})`],
      rows: rows.map((s) => ({ id: s.id, name: s.name, hex: s.hex, cells: [figure(s.Tt, "T", 1, system), figure(s.Pt, "P", 1, system), figure(s.W, "W", 2, system),
        s.MN != null ? s.MN.toFixed(3) : "—", s.A != null ? figure(s.A, "A", 0, system) : "—"] })) },
    components: { caption: "The turbomachinery. Stage exits split each component at equal pressure ratio per stage, at its polytropic efficiency: a drawing convention, not a stage design.",
      heads: ["Component", "Stages", "Pressure ratio", "Isentropic efficiency", "Polytropic efficiency", `Power (${u("pow")})`, `Stage exit temperatures (${u("T")})`],
      rows: components.map((c) => ({ id: c.id, name: c.name, cells: [String(c.stages), c.PR.toFixed(3), c.eta.toFixed(4), c.etaPoly.toFixed(4), figure(c.power, "pow", 0, system)],
        stagesText: [c.Tin, ...c.stageExits.map((x) => x.Tt)].map((t) => figure(t, "T", 0, system)).join(" → ") })) },
    chart: tsDrawn(ts, system),
  };
  return { ready: true, type, kind, scene: "turbofan", system, settings: st, ref, r, B, rows, components, perf, n1, n2, fp, ts, corePath, bypPath, parts, facts, notes, ui,
    title: TURBOFAN_TITLE, whatIf: what };
}
