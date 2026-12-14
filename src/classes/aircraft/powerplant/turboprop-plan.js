/* =====================================================================
   TURBOPROP — the sized regional turboprop's engine, station by station
   (pure: no React, no DOM)
   =====================================================================
   The Build tab of the regional turboprop draws one of the sized engines,
   its gearbox and its propeller, and runs the engine's thermodynamic cycle
   at the design point, so a reader can see what each part does to the air
   and what it costs. Every number, sentence, path and colour the panel and
   the 3D scene show is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result, read through tf() from TURBOPROP_FIELDS
     source    a published value, named beside it
     derived   worked out here by the cycle (cycle.js, thermo.js) or by
               momentum theory
     drawn     sized by nothing: impeller and blade shapes, hub radii,
               axial spacing

   THE ENGINE. A three-spool engine with a free power turbine and a
   reduction gearbox, as the PW100 series' type-certificate data sheet
   describes it (EASA TCDS IM.E.041, Issue 07, p. 9); the sizer's own
   defaults are the ATR 72-600's PW127M. NASA's PW127E-like model (Antcliff
   et al., AIAA 2016-1028, p. 3) gives the stages: two centrifugal
   compressors, each driven by a single-stage turbine, and a two-stage
   power turbine driving the propeller through the gearbox.

   THE CYCLE. cycle.js turbopropDesign: pyCycle's example_cycles/
   multi_spool_turboshaft.py, element by element, without its axial HPC
   stage (checked against pyCycle's published run, validation/
   aircraft-turboprop.mjs). Its values are NASA's state-of-the-art set for
   the PW127E-like engine (Antcliff Table 1): component efficiencies,
   cooling flows, burner loss and efficiency, turbine inlet temperature,
   nozzle coefficient. pyCycle's are kept where Antcliff gives none: the
   duct losses, the station Mach numbers and the exhaust rule (the power
   turbine leaves 1.1 times ambient pressure for the exhaust).
   Put in from the sizing: the shaft power and the flight condition. The
   design shaft power is one engine's take-off power times the lapse the
   sizer itself applies at cruise (turboprop/size.js cruise): the most
   power the sized engine has there, the condition its cycle is drawn at.
   Chosen here, each stated where it is used:
     pressure ratio  14.7, the manufacturer's take-off value Antcliff quotes,
                     applied at the design point (NASA's own model runs at
                     15.9 at the start of cruise).
     split           the two compressors share it equally (a 4.0 / 3.7
                     split moves the flow and the fuel use by under 0.1 %).
     gearbox         99 % efficient (NASA CR-159355, p. 104): the power
                     turbine delivers the shaft power over 0.99.
     readings        Antcliff's "diffuser" efficiency 0.975 is taken as the
                     intake's total-pressure recovery; its "HPC-IGV"
                     cooling enters ahead of the HPT rotor and its
                     "HPC-HPT" cooling behind it; its "LPC-LPT" cooling
                     enters at the LPT exit, the LPC's delivery pressure
                     being below the LPT inlet's.
   The burner efficiency (0.95) is applied to the fuel flow: the cycle
   burns its fuel completely, and the fuel bought is that over 0.95.
   The cycle's fuel use is its own, set beside the specific fuel
   consumption the sizer assumes, with the gap; it is not made to agree.

   LIMITS. Combustion is complete (no dissociation): the fuel-air ratio
   reads about 0.5 % low against pyCycle's chemical equilibrium (measured,
   gated). The design point is one operating point: no compressor maps, no
   off-design, no propeller map.

   ANALYSIS ONLY. Nothing in the sizing reads this.
   ===================================================================== */
import * as C from "./cycle.js";
import * as TH from "./thermo.js";
import { ENGINE_UNITS, GAS_RAMP_K, TURBOFAN_CHOICES, TURBOFAN_SETTINGS, gasHex, tsDrawn } from "./turbofan-plan.js";
import { convertDisplay } from "../../../lib/units.js";

export const TURBOPROP_TITLE = "Engine — the sized turboprop, station by station";

const FT = 0.3048, LB = 0.45359237, LBF = 4.4482216152605, HP = 745.6998715822702, R_DEG = 1.8;

/* The only sizing-result fields this view reads. */
export const TURBOPROP_FIELDS = Object.freeze(["type", "converged", "inputs", "shpEach", "cruise", "propulsion"]);
export function tf(result, k) {
  if (!TURBOPROP_FIELDS.includes(k)) throw new Error(`engine view: sizing field "${k}" is not in TURBOPROP_FIELDS`);
  if (k === "type" || k === "converged") return result?.[k];
  return result?.raw?.[k];
}

/* The reference engine, as its type-certificate data sheet gives it, and
   NASA's model of its class. Page numbers are the documents' own. */
const IME041 = "EASA TCDS IM.E.041, PW100 series, Issue 07, 20 December 2023";
const ANT = "Antcliff et al., AIAA 2016-1028 (NASA's PW127E-like NPSS model)";
const CR = "NASA CR-159355 (Lockheed-Georgia, 1980)";
const PYC = "pyCycle example_cycles/multi_spool_turboshaft.py";
export const REF_ENGINE = Object.freeze({
  model: "PW127M", maker: "Pratt & Whitney Canada",
  layoutSrc: `${IME041}, p. 9: "a three spool turbomachine (including a free turbine), and a reduction gearbox"`,
  takeoffW: 2051e3, takeoffSrc: "p. 10 (maximum take-off, PW127M)",
  lengthMm: 2130, widthMm: 720, dryKg: 481.7, dimSrc: `${IME041}, p. 9 (overall length and width, dry weight, PW127M)`,
  shaftRpm: 1212, shaftSrc: `${IME041}, p. 13 (maximum take-off output shaft speed)`,
  hpRpm: 34360, hpSrc: `${IME041}, p. 14`, lpRpm: 28870, lpSrc: `${IME041}, p. 15`,
  torqueNm: 17354, torqueSrc: `${IME041}, p. 15 (maximum take-off output torque, PW127M)`,
  ittC: 800, ittSrc: `${IME041}, p. 12 (maximum take-off inter-turbine temperature, PW127M); the sheet does not say where it is measured`,
  stages: Object.freeze({ lpc: 1, hpc: 1, hpt: 1, lpt: 1, pt: 2 }),
  stagesSrc: `${ANT}, p. 3: "two stages of centrifugal compression", each "powered by a single stage turbine", and "a two stage power turbine"`,
  opr: 14.7, oprSrc: `${ANT}, p. 3 and Table 2: 14.7, the manufacturer's value at static take-off`,
});

/* NASA's state-of-the-art values (Antcliff Table 1) in pyCycle's layout. */
export const TEMPLATE = Object.freeze({
  T4: 2860 / R_DEG, recovery: 0.975, etaBurner: 0.95, Cv: 0.975,
  eta: Object.freeze({ lpc: 0.86, hpc: 0.86, hpt: 0.85, lpt: 0.85, pt: 0.85 }),
  dPqP: Object.freeze({ duct1: 0, icduct: 0.002, duct6: 0, burner: 0.07, duct43: 0.0051, itduct: 0, duct12: 0 }),
  bleeds: Object.freeze({ cool1: { fracW: 0 }, cool2: { fracW: 0.035 }, cool3: { fracW: 0.05 }, cool4: { fracW: 0.025 } }),
  coolingEntry: Object.freeze({ cool1: 1.0, cool2: 0.0, cool3: 1.0, cool4: 0.0 }),
  src: `${ANT}, Table 1 (state of the art)`,
  /* pyCycle's own, where Antcliff gives none */
  nozzlePR: 1.1, MN: Object.freeze({ inlet: 0.4, lpc: 0.3, icduct: 0.3, hpc: 0.2, duct6: 0.2, burner: 0.15, hpt: 0.3, duct43: 0.3, lpt: 0.4, itduct: 0.4, pt: 0.4 }),
  pycSrc: `${PYC}: the duct losses, the station Mach numbers and the exhaust rule`,
  etaGearbox: 0.99, gearboxSrc: `${CR}, p. 104: "a gearbox efficiency of 99 percent"`,
  accessoryW: 149e3, accessorySrc: `${CR}, p. 104`,
  /* NASA's model at static take-off (Antcliff Table 2): power, air flow, jet thrust, PSFC; the PSFC is the manufacturer's */
  check: Object.freeze({ power: 2400 * HP, W: 12.15 * LB, Fjet: 287 * LBF, psfc: (0.474 * LB) / (HP * 3600) }),
  checkSrc: `${ANT}, Table 2, static take-off`,
  /* and at the start of cruise, 20,000 ft, M 0.5, 90 % power (Table 2) */
  cruisePsfc: (0.432 * LB) / (HP * 3600),
});
const FUEL = TH.FUELS["Jet-A(L)"];
export const LHV = C.lhvOf(FUEL);

/* Display units: the jet view's, with this engine's own two. */
export const TURBOPROP_UNITS = Object.freeze({
  ...ENGINE_UNITS,
  psfc: { SI: ["g/(kW·h)", 3.6e9], IMP: ["lb/(hp·h)", (3600 * HP) / LB] },
  Q: { SI: ["kN·m", 1e-3], IMP: ["lbf·ft", 1 / (LBF * FT)] },
});
const IMP_DP = { F: 0, pow: 0, wf: 0, mass: 0, L: 1, P: 2, V: 0, T: 0, s: 3, Q: 0 };
const unitOf = (kind, system) => TURBOPROP_UNITS[kind][system === "IMP" ? "IMP" : "SI"][0];
const inUnits = (v, kind, system) => v * TURBOPROP_UNITS[kind][system === "IMP" ? "IMP" : "SI"][1];
function figure(v, kind, dp, system) {
  if (v == null || !isFinite(v)) return "—";
  const x = inUnits(v, kind, system);
  const d = kind === "A" ? Math.max(0, 3 - Math.floor(Math.log10(Math.abs(x) || 1))) : system === "IMP" && kind in IMP_DP ? IMP_DP[kind] : dp;
  return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function show(v, kind, dp, system) {
  const t = figure(v, kind, dp, system);
  return t === "—" ? t : `${t} ${unitOf(kind, system)}`;
}
const pct = (x, dp = 1) => `${(100 * x).toFixed(dp)} %`;
const rpm = (x) => Math.round(x).toLocaleString("en-US");
const signed = (x, dp = 1) => `${x >= 0 ? "+" : "−"}${(100 * Math.abs(x)).toFixed(dp)} %`;

/* One design point: equal compressor ratios that make the pressure ratio,
   the flow the one that gives the power turbine's power. */
function designPoint(base, t4, opr) {
  const T = TEMPLATE, pr = Math.sqrt(opr / (1 - T.dPqP.icduct));
  return C.turbopropDesign({ ...base, T4: t4, lpcPR: pr, hpcAxiPR: 1, hpcPR: pr, eta: T.eta, recovery: T.recovery, dPqP: T.dPqP,
    Cv: T.Cv, nozzlePR: T.nozzlePR, bld25After: "lpc", bleeds: T.bleeds, coolingEntry: T.coolingEntry, hpx: 0, fuel: FUEL });
}

const CACHE = new Map();
function memo(key, make) {
  if (CACHE.has(key)) return CACHE.get(key);
  const v = make();
  if (CACHE.size > 24) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, v);
  return v;
}

/* The template at NASA's static take-off point: the check beside the view. */
export function takeoffCheck() {
  return memo("takeoff-check", () => {
    const T = TEMPLATE, r = designPoint({ altM: 0, M0: 0, dTisa: 0, power: T.check.power }, T.T4, REF_ENGINE.opr);
    const psfc = r.Wfuel / T.etaBurner / r.power;
    return { r, W: r.W, Fjet: r.Fn, psfc, dW: r.W / T.check.W - 1, dF: r.Fn / T.check.Fjet - 1, dPsfc: psfc / T.check.psfc - 1 };
  });
}

/* The design point at the template's own settings. */
function baseline(p, shp, cruise) {
  const Pto = shp * HP, Pshaft = Pto * cruise.lapse;
  const base = { altM: cruise.altM, M0: p.cruiseMach, dTisa: 0, power: Pshaft / TEMPLATE.etaGearbox };
  const sizerPSFC = (p.sfcCruise * LB) / (HP * 3600);        // kg/(W s)
  return { Pto, Pshaft, lapse: cruise.lapse, base, sizerPSFC, r: designPoint(base, TEMPLATE.T4, REF_ENGINE.opr) };
}

/* ---------------- what the panel and scene show ---------------- */
const STATIONS = [["fc", "Free stream", null], ["inl", "LPC inlet", "inlet"], ["lpc", "LPC exit", "lpc"], ["ic", "HPC inlet", "icduct"],
  ["hpc", "HPC exit", "hpc"], ["d6", "Combustor inlet", "duct6"], ["bur", "HPT inlet", "burner"], ["hpt", "HPT exit", "hpt"],
  ["d43", "LPT inlet", "duct43"], ["lpt", "LPT exit", "lpt"], ["itd", "Power turbine inlet", "itduct"], ["pt", "Power turbine exit", "pt"],
  ["nz", "Exhaust", null]];
function stOf(r, id) {
  const e = r[id];
  if (!e) return null;
  if (id === "fc") return { Tt: e.Tt, Pt: e.Pt, W: r.W, g: e.g, Ts: e.Ts, Ps: e.Ps, V: e.V0, M: e.M0 };
  if (id === "nz") return { Tt: e.in.Tt, Pt: e.in.Pt, W: e.in.W, g: e.in.g, Ts: e.Ts, Ps: e.Ps, V: e.V, M: e.M, A: e.A };
  return e.out ?? e;
}

/* The engine drawn: the PW127M's length and width scaled with the power,
   the propeller and the nacelle the sizer's, the flow areas the cycle's,
   the rest drawn. Units: m; x from the propeller plane, aft. */
function flowpath(rows, scale, prop, nac) {
  const L = (REF_ENGINE.lengthMm / 1e3) * scale, Rw = (REF_ENGINE.widthMm / 2e3) * scale;
  /* axial stations as fractions of the engine length (drawn) */
  const F = { gb0: 0.03, gb1: 0.22, in0: 0.235, in1: 0.30, lpcEye: 0.31, lpcTip: 0.37, xo1: 0.445, hpcEye: 0.46, hpcTip: 0.52,
    comb0: 0.555, comb1: 0.68, hpt: 0.715, lpt: 0.775, pt1: 0.835, pt2: 0.885, exh0: 0.91, exh1: 1.0 };
  const X = Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v * L]));
  const A = Object.fromEntries(rows.map((s) => [s.id, s.A ?? 0]));
  /* an annulus from a hub radius (drawn) and the cycle's area; a ring of the cycle's area about a mean radius (drawn) */
  const eye = (id, rh) => ({ rh, rt: Math.sqrt(rh * rh + A[id] / Math.PI) });
  const ring = (id, rm) => { const h = A[id] / (2 * Math.PI * rm); return { rh: rm - h / 2, rt: rm + h / 2, rm }; };
  const ann = {
    lpcEye: eye("inl", 0.22 * Rw), lpcTip: 0.86 * Rw,
    hpcEye: eye("ic", 0.26 * Rw), hpcTip: 0.78 * Rw,
    comb: ring("bur", 0.62 * Rw), hpt: ring("hpt", 0.5 * Rw), lpt: ring("lpt", 0.52 * Rw), pt1: ring("itd", 0.56 * Rw), pt2: ring("pt", 0.6 * Rw),
    exh: Math.sqrt(A.nz / Math.PI),
  };
  const gearbox = { x0: X.gb0, x1: X.gb1, r: 0.92 * Rw };
  /* the impellers' exit widths, from the cycle's exit areas at the impeller tips */
  ann.lpcB = A.lpc / (2 * Math.PI * ann.lpcTip); ann.hpcB = A.hpc / (2 * Math.PI * ann.hpcTip);
  return { L, Rw, X, ann, gearbox, prop, nac, intake: { x0: 0.04 * L, ri: gearbox.r, ro: 1.18 * Rw },
    spinner: { r: Math.min(0.1 * prop.D, 0.95 * gearbox.r), len: 0.26 * L }, shafts: { pt: 0.05 * Rw, lp: 0.09 * Rw, hp: 0.13 * Rw } };
}

/* T–s points for the chart: entropy per kg of the gas at each station, from the free stream's static state. */
function tsChart(r) {
  const air = r.fc.g, P0 = r.fc.Ps, s0 = TH.sT(r.fc.Ts, air);
  const s = (T, P, g) => TH.sT(T, g) - g.R * Math.log(P / P0) - s0;
  const pt = (label, T, P, g) => ({ label, T, s: s(T, P, g) });
  const st = (label, e) => pt(label, e.Tt, e.Pt, e.g);
  const core = [pt("Free stream (static)", r.fc.Ts, r.fc.Ps, air), st("LPC inlet", r.inl.out), st("LPC exit", r.lpc.out), st("HPC exit", r.hpc.out),
    st("HPT inlet", r.bur.out), st("HPT exit", r.hpt.out), st("LPT exit", r.lpt.out), st("Power turbine exit", r.pt.out),
    pt("Exhaust (static)", r.nz.Ts, r.nz.Ps, r.nz.in.g)];
  const isobar = (P, g, label) => ({ label, pts: Array.from({ length: 33 }, (_, i) => { const T = 200 + i * 56.25; return { T, s: s(T, P, g) }; }) });
  return { core, isobars: [isobar(P0, air, "ambient static pressure"), isobar(r.hpc.out.Pt, air, "HPC exit pressure")],
    names: { core: "Gas path" }, aria: "Total temperature against entropy, station by station, along the engine's gas path" };
}

export function turbopropPlan(result, settings = TURBOFAN_SETTINGS, system = "SI") {
  const st = { ...TURBOFAN_SETTINGS, ...settings };
  const type = tf(result, "type");
  if (type !== "turboprop")
    return { ready: false, kind: "not-turboprop", text: "The turboprop engine view draws the regional turboprop's engines; this aircraft has none." };
  if (!tf(result, "converged"))
    return { ready: false, kind: "not-converged", text: "The sizing has not converged, so there is no engine to draw. Change the inputs until it converges." };
  const p = tf(result, "inputs"), cruise = tf(result, "cruise"), group = tf(result, "propulsion");
  const shp = tf(result, "shpEach") ?? p?.shpEach;
  if (!(shp > 0) || !(cruise?.lapse > 0) || !(cruise?.altM >= 0) || !(p?.sfcCruise > 0) || !(p?.propellerDiameterFt > 0) || !(p?.propellerRpm > 0))
    return { ready: false, kind: "no-engine", text: "The sizing gave no shaft power, cruise condition, fuel use or propeller, so there is no cycle to run." };

  const key = JSON.stringify([shp, cruise.lapse, cruise.altM, p.cruiseMach, p.sfcCruise]);
  let B;
  try { B = memo(key, () => baseline(p, shp, cruise)); }
  catch { return { ready: false, kind: "no-cycle", text: "The cycle could not be closed for these inputs, so there is no engine to draw." }; }
  const what = st.t4 !== 0 || st.opr !== 1;
  let r;
  try { r = what ? memo(key + JSON.stringify([st.t4, st.opr]), () => designPoint(B.base, TEMPLATE.T4 + st.t4, REF_ENGINE.opr * st.opr)) : B.r; }
  catch { return { ready: false, kind: "no-cycle", text: "That what-if has no design point. Pick another." }; }

  const f = (v, k, dp) => show(v, k, dp, system);
  const T = TEMPLATE, ref = REF_ENGINE;

  /* stations */
  const rows = STATIONS.map(([id, name, mnKey]) => {
    const s = stOf(r, id);
    if (!s) return null;
    const MN = mnKey ? T.MN[mnKey] : s.M;
    const A = s.A ?? (mnKey ? C.areaAt(s, MN) : null);
    return { id, name, Tt: s.Tt, Pt: s.Pt, W: s.W, MN, A, far: s.g.far, g: s.g, hex: gasHex(s.Tt) };
  }).filter(Boolean);

  /* components */
  const comp = (id, name, el, n, role) => ({ id, name, role, PR: el.PR, eta: el.eta, etaPoly: el.etaPoly, power: el.power,
    Tin: el.in.Tt, Tout: el.out.Tt, Pin: el.in.Pt, Pout: el.out.Pt, stages: n, stageExits: C.stagesOf(el, Math.max(1, n)) });
  const coolW = (el) => (el.cooling ?? []).reduce((a, c) => a + c.st.W, 0);
  const S = ref.stages;
  const components = [
    comp("lpc", "LPC (centrifugal)", r.lpc, S.lpc, "compressor"),
    comp("hpc", "HPC (centrifugal)", r.hpc, S.hpc, "compressor"),
    { ...comp("hpt", "HPT", r.hpt, S.hpt, "turbine"), coolW: coolW(r.hpt) },
    { ...comp("lpt", "LPT", r.lpt, S.lpt, "turbine"), coolW: coolW(r.lpt) },
    comp("pt", "Power turbine", r.pt, S.pt, "turbine"),
  ];

  /* performance: the shaft power after the gearbox, the fuel bought at the burner's efficiency */
  const V0 = r.fc.V0, Pshaft = r.power * T.etaGearbox, Wfuel = r.Wfuel / T.etaBurner, Q = Wfuel * LHV;
  const etaProp = p.etaCruise, Tprop = (etaProp * Pshaft) / V0, Fjet = r.Fn;
  const KE = 0.5 * r.nz.in.W * (r.nz.Fg / r.nz.in.W) ** 2 - 0.5 * r.W * V0 ** 2;
  const perf = { Pshaft, Ppt: r.power, Fjet, Fg: r.Fg, Fram: r.inl.Fram, Tprop, W: r.W, OPR: r.OPR, T4: r.bur.out.Tt, far: r.bur.far,
    Wfuel, psfc: Wfuel / Pshaft, jetShare: Fjet / (Tprop + Fjet), etaTh: (r.power + KE) / Q, etaO: ((Tprop + Fjet) * V0) / Q,
    sizerPSFC: B.sizerPSFC, psfcGap: Wfuel / Pshaft / B.sizerPSFC - 1, Vjet: r.nz.V, T45: r.d43.Tt, T49: r.itd.Tt };
  perf.etaP = perf.etaO / perf.etaTh;

  /* the propeller: the sizer's diameter, blades, speed and efficiency; momentum theory for the slipstream */
  const D = p.propellerDiameterFt * FT, n = p.propellerRpm, Adisc = (Math.PI * D * D) / 4, rho = r.fc.Ps / (r.fc.g.R * r.fc.Ts);
  const vi = (-V0 + Math.sqrt(V0 * V0 + (2 * Tprop) / (rho * Adisc))) / 2;
  const omega = (2 * Math.PI * n) / 60, Vtip = omega * (D / 2), a0 = V0 / r.fc.M0;
  const prop = { D, blades: p.propellerBlades, rpm: n, Vtip, Mtip: Math.sqrt(Vtip * Vtip + V0 * V0) / a0, vi, etaIdeal: V0 / (V0 + vi),
    rho, Adisc, Qdesign: Pshaft / omega, Qtakeoff: B.Pto / omega, V0 };

  /* spool speeds: the sheet's take-off limits, scaled at constant tip speed (size as the square root of power) */
  const scale = Math.sqrt(B.Pto / ref.takeoffW);
  const spools = { hp: ref.hpRpm / scale, lp: ref.lpRpm / scale, scale };

  const lb = (x) => x * LB;
  const masses = { engine: lb(group?.engine ?? NaN), section: lb(group?.section ?? NaN), propeller: lb(group?.propeller ?? NaN) };
  const nac = { D: (p.nacelleDiameterFt ?? 0) * FT, L: (p.nacelleLengthFt ?? 0) * FT };
  const fp = flowpath(rows, scale, prop, nac);
  const ts = tsChart(r);

  /* the paths the flow particles follow: [x, r, Tt, V] */
  const at = (id) => rows.find((s) => s.id === id);
  const vOf = (s) => (s?.MN != null ? TH.staticAtMach(s.Tt, s.Pt, Math.min(s.MN, 1), s.g).V : 0);
  const pick = (id) => { const s = at(id); return { Tt: s.Tt, V: id === "fc" ? V0 : id === "nz" ? r.nz.V : vOf(s), hex: s.hex }; };
  const X = fp.X, a = fp.ann, mid = (c) => (c.rh + c.rt) / 2;
  const corePath = [
    { x: fp.intake.x0, r: 0.5 * (fp.intake.ri + fp.intake.ro), ...pick("fc") }, { x: X.gb1, r: 0.5 * (fp.intake.ri + fp.intake.ro), ...pick("fc") },
    { x: X.in1, r: 0.6 * fp.Rw, ...pick("inl") }, { x: X.lpcEye, r: mid(a.lpcEye), ...pick("inl") }, { x: X.lpcTip, r: a.lpcTip, ...pick("lpc") },
    { x: X.xo1, r: mid(a.hpcEye), ...pick("ic") }, { x: X.hpcEye, r: mid(a.hpcEye), ...pick("ic") }, { x: X.hpcTip, r: a.hpcTip, ...pick("hpc") },
    { x: X.comb0, r: a.comb.rm, ...pick("d6") }, { x: X.comb1, r: a.comb.rm, ...pick("bur") }, { x: X.hpt, r: a.hpt.rm, ...pick("hpt") },
    { x: X.lpt, r: a.lpt.rm, ...pick("lpt") }, { x: X.pt1, r: a.pt1.rm, ...pick("itd") }, { x: X.pt2, r: a.pt2.rm, ...pick("pt") },
    { x: X.exh1, r: 0.6 * a.exh, ...pick("nz") },
  ];
  /* the slipstream: stream tubes through the disc, contracting as momentum theory has them */
  const up = Math.sqrt((V0 + vi) / V0), wake = Math.sqrt((V0 + vi) / (V0 + 2 * vi)), fc = at("fc");
  const slipPaths = [0.45, 0.7, 0.92].map((k) => [
    { x: -0.9 * D, r: k * (D / 2) * up, Tt: fc.Tt, V: V0, hex: fc.hex }, { x: 0, r: k * (D / 2), Tt: fc.Tt, V: V0 + vi, hex: fc.hex },
    { x: fp.L + 0.6 * D, r: k * (D / 2) * wake, Tt: fc.Tt, V: V0 + 2 * vi, hex: fc.hex }]);

  /* parts: what a click explains */
  const byId = Object.fromEntries(components.map((c) => [c.id, c]));
  const partLine = (c) => [`pressure ratio ${c.PR.toFixed(3)}`, `isentropic efficiency ${c.eta.toFixed(4)}`, `${c.role === "turbine" ? "delivers" : "absorbs"} ${f(c.power, "pow", 0)}`,
    `${f(c.Tin, "T", 0)} in, ${f(c.Tout, "T", 0)} out`];
  const parts = [
    { id: "propeller", name: "Propeller", what: "Turns the shaft power into thrust by accelerating a large stream of air a little.",
      lines: [`${prop.blades} blades, ${f(D, "L", 0)} diameter, ${n.toLocaleString("en-US")} rpm (the sizer's)`, `thrust ${f(Tprop, "F", 2)} at efficiency ${etaProp} (the sizer's)`,
        `tip speed ${f(Vtip, "V", 0)}, helical tip Mach ${prop.Mtip.toFixed(3)}`, `slipstream ${f(vi, "V", 1)} faster at the disc, ${f(2 * vi, "V", 1)} far behind`] },
    { id: "gearbox", name: "Reduction gearbox", what: "Steps the power turbine's speed down to the propeller's, losing about 1 % of the power as heat in the oil.",
      lines: [`${f(r.power, "pow", 0)} in, ${f(Pshaft, "pow", 0)} out (99 % efficient)`, `output torque ${f(prop.Qdesign, "Q", 2)} here, ${f(prop.Qtakeoff, "Q", 2)} at take-off`,
        `the PW127M's limit ${f(ref.torqueNm, "Q", 2)}`] },
    { id: "intake", name: "Intake", what: "Slows the free stream and brings it to the first compressor with a small loss of total pressure.",
      lines: [`total-pressure recovery ${T.recovery}`, `ram drag ${f(r.inl.Fram, "F", 2)}`, `air flow ${f(r.W, "W", 2)}`] },
    { id: "lpc", name: "Low-pressure compressor", what: "A centrifugal impeller on the LP spool: it flings the air outward, raising its pressure, and a diffuser slows it.",
      lines: [...partLine(byId.lpc), `LP spool ${rpm(spools.lp)} rpm at the take-off limit`] },
    { id: "hpc", name: "High-pressure compressor", what: "A second centrifugal impeller, on the HP spool: it takes the air to the combustor pressure; cooling air is bled after it.",
      lines: [...partLine(byId.hpc), `overall pressure ratio ${perf.OPR.toFixed(2)}`, `HP spool ${rpm(spools.hp)} rpm at the take-off limit`] },
    { id: "combustor", name: "Combustor", what: "Burns the fuel at nearly constant pressure, raising the gas to the turbine inlet temperature. Drawn as an annular liner: no source used here gives the PW127's combustor type.",
      lines: [`turbine inlet ${f(perf.T4, "T", 0)}`, `fuel-air ratio ${perf.far.toFixed(5)}`, `fuel flow ${f(Wfuel, "wf", 0)}`, `pressure loss ${pct(r.bur.out.Pt / r.bur.in.Pt - 1)}`] },
    { id: "hpt", name: "High-pressure turbine", what: "Drives the HPC through the HP spool; cooled by air bled after the HPC.",
      lines: [...partLine(byId.hpt), `cooling air ${f(byId.hpt.coolW, "W", 3)}`] },
    { id: "lpt", name: "Low-pressure turbine", what: "Drives the LPC through the LP spool, which runs inside the HP spool.",
      lines: [...partLine(byId.lpt), `cooling air ${f(byId.lpt.coolW, "W", 3)}`] },
    { id: "pt", name: "Power turbine (free)", what: "Two stages on their own shaft, turning only the gearbox and the propeller: it takes the gas's remaining pressure down to what the exhaust needs.",
      lines: [...partLine(byId.pt), `${ref.stages.pt} stages`] },
    { id: "shafts", name: "Shafts", what: "Three concentric spools: the power-turbine shaft innermost, running forward to the gearbox, inside the LP spool, inside the HP spool.",
      lines: [`HP ${rpm(spools.hp)} rpm, LP ${rpm(spools.lp)} rpm at the take-off limits, scaled`, `propeller ${rpm(n)} rpm`] },
    { id: "exhaust", name: "Exhaust", what: "Lets the gas out a little above ambient pressure: a small jet thrust adds to the propeller's.",
      lines: [`pressure ratio ${r.nz.PR.toFixed(3)}`, `jet ${f(r.nz.V, "V", 0)}`, `area ${f(r.nz.A, "A", 3)}`, `jet thrust ${f(Fjet, "F", 2)}, ${pct(perf.jetShare)} of the total`] },
    { id: "nacelle", name: "Nacelle", what: "The sizer's pod round the engine and gearbox.",
      lines: [`${f(nac.D, "L", 0)} × ${f(nac.L, "L", 0)} (the sizer's)`, `engine, nacelle and mount ${f(masses.engine + masses.section, "mass", 0)} (the sizer's)`] },
  ];

  const altC = convertDisplay(Math.round(cruise.altFt ?? cruise.altM / FT).toLocaleString("en-US"), "ft", system), alt = `${altC.value} ${altC.unit}`;
  const chk = takeoffCheck(), C0 = T.check;
  const psfcDp = system === "IMP" ? 4 : 1;
  const facts = [
    { k: "Reference engine", v: `${ref.maker} ${ref.model}`, basis: "source", src: `${ref.layoutSrc}; ${ref.takeoffSrc}: ${f(ref.takeoffW, "pow", 0)}` },
    { k: "Design shaft power (one engine)", v: f(Pshaft, "pow", 0), basis: "sized", src: `${f(B.Pto, "pow", 0)} take-off × ${B.lapse.toFixed(4)} (the sizer's "${p.powerLapse}" power lapse) at M ${p.cruiseMach}, ${alt}` },
    { k: "Power turbine power", v: f(r.power, "pow", 0), basis: "derived", src: `the shaft power over the gearbox's 0.99 (${T.gearboxSrc})` },
    { k: "Overall pressure ratio", v: perf.OPR.toFixed(2), basis: what && st.opr !== 1 ? "derived" : "source", src: `${ref.oprSrc}${st.opr !== 1 ? `, × ${st.opr} what-if` : ""}` },
    { k: "Turbine inlet temperature", v: f(perf.T4, "T", 0), basis: "source", src: `${T.src}: ${f(T.T4, "T", 0)}${st.t4 ? `, ${st.t4 > 0 ? "+" : "−"}${f(Math.abs(st.t4), "T", 0)} what-if` : ""}` },
    { k: "Air mass flow", v: f(r.W, "W", 2), basis: "derived", src: "the flow that gives the power turbine's power" },
    { k: "PSFC, this cycle", v: f(perf.psfc, "psfc", psfcDp), basis: "derived", src: `fuel flow ÷ shaft power, with the burner's 0.95 efficiency and the gearbox${what ? ", with the what-if" : ""}; NASA's model at its start of cruise ${f(T.cruisePsfc, "psfc", psfcDp)} (${ANT}, Table 2)` },
    { k: "PSFC, the sizer's", v: f(B.sizerPSFC, "psfc", psfcDp), basis: "sized", src: `the sizer's cruise input; this cycle burns ${Math.abs(100 * perf.psfcGap).toFixed(1)} % ${perf.psfcGap >= 0 ? "more" : "less"}` },
    { k: "Propeller thrust", v: f(Tprop, "F", 2), basis: "derived", src: `the sizer's propeller efficiency ${etaProp} × shaft power ÷ flight speed ${f(V0, "V", 1)}` },
    { k: "Jet thrust", v: f(Fjet, "F", 2), basis: "derived", src: `the exhaust's gross thrust less the intake's ram drag: ${pct(perf.jetShare)} of the total` },
    { k: "Propeller", v: `${prop.blades} × ${f(D, "L", 0)}`, basis: "sized", src: `the sizer's blades and diameter, at ${n.toLocaleString("en-US")} rpm: tip speed ${f(Vtip, "V", 0)}, helical tip Mach ${prop.Mtip.toFixed(3)}` },
    { k: "Ideal propeller efficiency", v: pct(prop.etaIdeal), basis: "derived", src: `momentum theory for this thrust through the sizer's disc: the most any propeller of this diameter could reach (the sizer assumes ${pct(etaProp, 0)})` },
    { k: "Output torque", v: f(prop.Qdesign, "Q", 2), basis: "derived", src: `here; ${f(prop.Qtakeoff, "Q", 2)} at the sized take-off power, ${signed(prop.Qtakeoff / ref.torqueNm - 1)} against the PW127M's ${f(ref.torqueNm, "Q", 2)} limit (${ref.torqueSrc})` },
    { k: "Spool speeds at the take-off limit", v: `HP ${rpm(spools.hp)} · LP ${rpm(spools.lp)} rpm`, basis: "derived", src: `the PW127M's ${rpm(ref.hpRpm)} and ${rpm(ref.lpRpm)} rpm (${IME041}, pp. 14–15) scaled at constant tip speed; the design-point speeds need compressor maps` },
    { k: "Gas between the turbines", v: `${f(perf.T45, "T", 0)} · ${f(perf.T49, "T", 0)}`, basis: "derived", src: `after the HPT and after the LPT, at NASA's turbine inlet temperature. The PW127M's inter-turbine limit is ${f(ref.ittC + 273.15, "T", 0)} (${ref.ittSrc}): not compared` },
    { k: "Engine mass (sizer)", v: f(masses.engine, "mass", 0), basis: "sized", src: `the sizer's engine weight per take-off power, the PW127M's ${f(ref.dryKg, "mass", 1)} at ${f(ref.takeoffW, "pow", 0)} (${ref.dimSrc})` },
    { k: "Thermal · propulsive · overall efficiency", v: `${pct(perf.etaTh)} · ${pct(perf.etaP)} · ${pct(perf.etaO)}`, basis: "derived", src: `shaft and jet power over fuel power (lower heating value ${(LHV / 1e6).toFixed(2)} MJ/kg); thrust power over that, gearbox and propeller included` },
    { k: "Check at static take-off", v: `${f(chk.W, "W", 2)} · ${f(chk.Fjet, "F", 2)} · ${f(chk.psfc, "psfc", psfcDp)}`, basis: "derived",
      src: `this template at ${f(C0.power, "pow", 0)}, sea level: air flow, jet thrust, PSFC. ${T.checkSrc}: ${f(C0.W, "W", 2)} · ${f(C0.Fjet, "F", 2)} · ${f(C0.psfc, "psfc", psfcDp)}, so ${signed(chk.dW)} · ${signed(chk.dF)} · ${signed(chk.dPsfc)}` },
  ];
  const notes = [
    `The cycle is pyCycle's multi-spool turboshaft without its axial compressor stage, with NASA's state-of-the-art values for a PW127E-like engine (${T.src}) and the sizer's shaft power and flight condition put in. It is one design point: no compressor maps, no off-design, no propeller map.`,
    `Read from Antcliff's table: the diffuser efficiency ${T.recovery} as the intake's total-pressure recovery; the HPC–IGV cooling (${pct(T.bleeds.cool3.fracW)}) as entering ahead of the HPT rotor, the HPC–HPT cooling (${pct(T.bleeds.cool4.fracW)}) behind it; the LPC–LPT cooling (${pct(T.bleeds.cool2.fracW)}) as entering at the LPT exit, since the LPC delivers it below the LPT's inlet pressure.`,
    `The two compressors share the pressure ratio equally; a 4.0 to 3.7 split moves the flow and the fuel use by under 0.1 %. The pressure ratio is the take-off value; NASA's model runs at 15.9 at the start of cruise.`,
    `pyCycle's exhaust rule sets the power turbine's work: it leaves ${T.nozzlePR} × ambient pressure for the exhaust. Its duct losses and station Mach numbers are kept.`,
    `Combustion is complete, with no dissociation: the fuel-air ratio reads about 0.5 % low against pyCycle's equilibrium chemistry. The burner's 0.95 efficiency is applied to the fuel flow; the unburnt ${pct(perf.far * (1 / T.etaBurner - 1), 2)} of the air flow is not carried through the turbines.`,
    `The gearbox is 99 % efficient (${T.gearboxSrc}). No accessory power is taken off: Antcliff's table lists none (the 1980 Lockheed study took ${f(T.accessoryW, "pow", 0)}).`,
    `The cycle's fuel use is its own; the sizer's cruise PSFC is shown beside it, not forced on it.`,
    `Stage counts are NASA's for the class (${ref.stagesSrc.split(":")[0]}). The engine is drawn to the PW127M's length and width (${f(ref.lengthMm / 1e3, "L", 0)} × ${f(ref.widthMm / 1e3, "L", 0)}) scaled by the square root of the power ratio, ${spools.scale.toFixed(3)}; impeller and blade shapes, hub radii and axial spacing are drawn, the flow areas are the cycle's. It is drawn on one axis: the PW127's own gearbox, intake, combustor and exhaust arrangement is not drawn from a source; the gearbox is drawn as one planetary stage.`,
    `The propeller, its speed and efficiency, and the nacelle are the sizer's. The slipstream is momentum theory's: ${f(vi, "V", 1)} faster at the disc and twice that far behind.`,
    "Analysis only: nothing in the sizing reads this view.",
  ];
  /* what the panel prints, formatted here so the panel works out no number */
  const u = (k) => unitOf(k, system);
  const ui = {
    kicker: "Engine · free-turbine turboprop",
    sceneLabel: "The sized turboprop in 3D, station by station",
    headline: `${ref.maker} ${ref.model} class · ${f(Pshaft, "pow", 0)} shaft power at the design point · ${perf.OPR.toFixed(1)} pressure ratio · ${prop.blades}-blade propeller`,
    t4: TURBOFAN_CHOICES.t4.map(([v]) => [v, v === 0 ? "as designed" : `${v > 0 ? "+" : "−"}${f(Math.abs(v), "T", 0)}`]),
    opr: TURBOFAN_CHOICES.opr,
    ramp: { gradient: GAS_RAMP_K.map((t, i) => `${gasHex(t)} ${(100 * i) / (GAS_RAMP_K.length - 1)}%`).join(", "),
      ticks: [GAS_RAMP_K[0], GAS_RAMP_K[2], GAS_RAMP_K[4], GAS_RAMP_K[5]].map((t) => figure(t, "T", 0, system)), unit: u("T") },
    stations: { heads: ["Station", `Total temperature (${u("T")})`, `Total pressure (${u("P")})`, `Mass flow (${u("W")})`, "Mach", `Flow area (${u("A")})`],
      rows: rows.map((s) => ({ id: s.id, name: s.name, hex: s.hex, cells: [figure(s.Tt, "T", 1, system), figure(s.Pt, "P", 1, system), figure(s.W, "W", 3, system),
        s.MN != null ? s.MN.toFixed(3) : "—", s.A != null ? figure(s.A, "A", 0, system) : "—"] })) },
    components: { caption: "The turbomachinery. Each compressor is one centrifugal stage and each gas-generator turbine one stage; the power turbine's two stage exits split it at equal pressure ratio per stage, at its polytropic efficiency: a drawing convention, not a stage design.",
      heads: ["Component", "Stages", "Pressure ratio", "Isentropic efficiency", "Polytropic efficiency", `Power (${u("pow")})`, `Stage exit temperatures (${u("T")})`],
      rows: components.map((c) => ({ id: c.id, name: c.name, cells: [String(c.stages), c.PR.toFixed(3), c.eta.toFixed(4), c.etaPoly.toFixed(4), figure(c.power, "pow", 0, system)],
        stagesText: [c.Tin, ...c.stageExits.map((x) => x.Tt)].map((t) => figure(t, "T", 0, system)).join(" → ") })) },
    chart: tsDrawn(ts, system),
  };
  return { ready: true, type, kind: "turboprop", scene: "turboprop", system, settings: st, ref, r, B, rows, components, perf, prop, spools, masses,
    fp, ts, corePath, slipPaths, parts, facts, notes, ui, title: TURBOPROP_TITLE, whatIf: what };
}
