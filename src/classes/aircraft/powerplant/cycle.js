/* =====================================================================
   ENGINE CYCLE — the design point, station by station
   =====================================================================
   Pure and SI (K, Pa, kg/s, W, N). The gas is thermo.js. The elements
   follow NASA's open-source pyCycle (Hendricks & Gray, "pyCycle: A Tool
   for Efficient Optimization of Gas Turbine Engine Cycles", Aerospace
   6(8):87, 2019; OpenMDAO/pyCycle, Apache-2.0, commit ee7e161), read in
   its source, so that its published results can check this code
   (validation/aircraft-turbofan.mjs):

   compressor  elements/compressor.py: the ideal exit has the inlet's
               entropy at Pt_in x PR; h_out = h_in + (h_ideal - h_in)/eta.
               A bleed leaves at Pt_in + frac_P (Pt_out - Pt_in) with
               h_in + frac_work (h_out - h_in), and the shaft is spared the
               work it did not receive.
   turbine     elements/turbine.py: Pt_out = Pt_in / PR; power =
               W_in eta (h_in - h_ideal) + for each cooling flow, entering
               at Pt_out + frac_P (Pt_in - Pt_out), W_b eta (h_b - h_b,ideal)
               expanded from there; the exit is the mass-weighted mix.
   burner      elements/combustor.py: the fuel enters at its own enthalpy,
               the fuel-air ratio is the one that gives the set exit
               temperature, Pt_out = Pt_in (1 - dP/P). Its FAR is fuel per
               unit of incoming flow (thermo/cea/thermo_add.py), so an
               afterburner on burned gas is the same element.
   duct        Pt_out = Pt_in (1 - dP/P), adiabatic.
   inlet       Pt_out = Pt0 x ram recovery; ram drag W V0.
   nozzle      convergent, 'CV' (elements/nozzle.py): choked at the throat
               when the Mach-1 static pressure is above ambient, and then
               Fg = W V Cv + (Ps - Pamb) A; otherwise expanded to ambient,
               Fg = W V Cv. Convergent-divergent, 'CD' with 'Cfg': expanded
               to ambient, Fg = Cfg W V_ideal, the throat at Mach 1.
   mixer       elements/mixer.py, design: the core stream (1) meets the
               bypass stream (2) at the bypass static pressure, its area is
               the one that pressure needs, the two areas add, and the mixed
               total pressure is the one whose impulse P A + W V at that
               area equals the two incoming impulses; enthalpy is
               mass-averaged.
   shafts      turbine power = compressor power + extraction, no loss
               (pyCycle's Shaft as the HBTF example uses it).
   performance Fn = Fg - W0 V0; TSFC = fuel flow / Fn.

   The turbofan is pyCycle's two-spool separate-flow layout
   (example_cycles/high_bypass_turbofan.py): fan and booster (LPC) on the
   LP spool with the LPT, HPC and HPT on the HP spool, HPC bleeds cooling
   both turbines and serving the cabin, a small bypass bleed overboard. A
   booster pressure ratio of 1 leaves the booster out (the PW306A has
   none, EASA TCDS IM.E.051).
   ===================================================================== */
import * as TH from "./thermo.js";
import { makeJetISA } from "../../transport/atmosphere.js";

function make(name, Tt, Pt, W, g) {
  return { name, Tt, Pt, W, g, ht: TH.h(Tt, g), far: g.far };
}

/* Free stream at altitude (m) and Mach, on an ISA day shifted by dTisa. */
export function flightCondition(altM, M0, dTisa = 0) {
  const a = makeJetISA(dTisa)(altM);
  const air = TH.gasOf(0);
  const V0 = M0 * Math.sqrt(TH.gamma(a.T, air) * air.R * a.T);
  const { Tt, Pt } = TH.totalOf(a.T, a.P, V0, air);
  return { Ts: a.T, Ps: a.P, V0, M0, altM, Tt, Pt, g: air };
}

export function inlet(fc, W, recovery) {
  return { out: make("inlet", fc.Tt, fc.Pt * recovery, W, fc.g), Fram: W * fc.V0 };
}

export function duct(st, dPqP, name) {
  return make(name, st.Tt, st.Pt * (1 - dPqP), st.W, st.g);
}

/* Polytropic efficiency of a change from (T1, P1) to (T2, P2), compression
   or expansion: the ideal entropy change over the actual, as pyCycle's
   eff_poly. */
function etaPolyOf(g, T1, P1, T2, P2) {
  const lnPR = g.R * Math.log(P2 / P1), ds = TH.sT(T2, g) - TH.sT(T1, g) - lnPR;
  return P2 > P1 ? lnPR / (lnPR + ds) : (lnPR + ds) / lnPR;
}

export function compressor(st, PR, eta, bleeds = [], name = "compressor") {
  const Pout = st.Pt * PR;
  const Tid = TH.isentropicT(st.Tt, st.Pt, Pout, st.g);
  const hout = st.ht + (TH.h(Tid, st.g) - st.ht) / eta;
  const Tout = TH.TofH(hout, st.g, Tid);
  let power = st.W * (hout - st.ht);                  // absorbed, W
  let Wout = st.W;
  const out = {};
  for (const b of bleeds) {
    const Wb = st.W * b.fracW, hb = st.ht + b.fracWork * (hout - st.ht);
    power -= Wb * (hout - hb);
    Wout -= Wb;
    out[b.name] = make(b.name, TH.TofH(hb, st.g, st.Tt), st.Pt + b.fracP * (Pout - st.Pt), Wb, st.g);
  }
  return { in: st, out: make(name, Tout, Pout, Wout, st.g), power, bleeds: out, PR, eta,
    etaPoly: etaPolyOf(st.g, st.Tt, st.Pt, Tout, Pout) };
}

export function bleedOut(st, bleeds, name) {
  let W = st.W;
  const out = {};
  for (const b of bleeds) { const Wb = st.W * b.fracW; W -= Wb; out[b.name] = make(b.name, st.Tt, st.Pt, Wb, st.g); }
  return { out: make(name, st.Tt, st.Pt, W, st.g), bleeds: out };
}

/* Lower heating value, J/kg of fuel, water as vapour: the fuel's assigned
   enthalpy less that of its products at 298.15 K. */
export function lhvOf(fuel) {
  const one = (k) => ({ n: { N2: 0, O2: 0, Ar: 0, CO2: 0, H2O: 0, [k]: 1 } });
  const hCO2 = TH.h(298.15, one("CO2")), hH2O = TH.h(298.15, one("H2O"));
  return ((fuel.hf - fuel.C * hCO2 - (fuel.H / 2) * hH2O) / fuel.M) * 1000;
}

export function burner(st, T4, dPqP, fuel, name = "burner") {
  if (st.far > 0 && st.g.fuel !== fuel) throw new Error("burner: the incoming gas burned another fuel");
  const hfuel = (fuel.hf / fuel.M) * 1000;            // J per kg of fuel
  const air = 1 / (1 + st.far);                       // kg of air in a kg of the incoming flow
  const gas = (x) => TH.gasOf(st.far + x / air, fuel); // x: kg of fuel per kg of incoming flow
  const res = (f) => st.ht + f * hfuel - (1 + f) * TH.h(T4, gas(f));
  let f0 = 0.01, f1 = 0.03, r0 = res(f0), r1 = res(f1);
  for (let i = 0; i < 50 && Math.abs(r1) > 1e-3; i++) {   // J/kg: far below a part in 10^8 of the burner's temperature rise
    const f2 = f1 - r1 * (f1 - f0) / (r1 - r0);
    f0 = f1; r0 = r1; f1 = Math.max(1e-6, f2); r1 = res(f1);
  }
  return { in: st, out: make(name, T4, st.Pt * (1 - dPqP), st.W * (1 + f1), gas(f1)), Wfuel: st.W * f1, far: f1 };
}

/* Turbine at a given PR. cooling: [{ st: the bleed stream, fracP }]. */
export function turbine(st, PR, eta, cooling = [], name = "turbine") {
  const Pout = st.Pt / PR;
  const Tid = TH.isentropicT(st.Tt, st.Pt, Pout, st.g);
  const hid = TH.h(Tid, st.g), hb4 = st.ht * (1 - eta) + hid * eta;
  let power = st.W * eta * (st.ht - hid);
  let Wout = st.W, Hout = st.W * hb4, g = st.g;
  for (const c of cooling) {
    const b = c.st, Pin = Pout + c.fracP * (st.Pt - Pout);
    /* throttled to Pin, so its total enthalpy (and temperature) is unchanged */
    const hbid = TH.h(TH.isentropicT(b.Tt, Pin, Pout, b.g), b.g);
    power += b.W * eta * (b.ht - hbid);
    Hout += b.W * (b.ht * (1 - eta) + hbid * eta);
    g = TH.mixGas(g, Wout, b.g, b.W);
    Wout += b.W;
  }
  const Tout = TH.TofH(Hout / Wout, g, Tid);
  return { in: st, out: make(name, Tout, Pout, Wout, g), power, PR, eta, cooling,
    etaPoly: etaPolyOf(st.g, st.Tt, st.Pt, TH.TofH(hb4, st.g, Tid), Pout) };
}

/* The turbine pressure ratio that delivers a required power: the bracket
   grows from 1.5 (a far larger trial ratio would take the gas out of the
   fits' range), then regula falsi, Illinois variant. */
export function turbineFor(st, powerReq, eta, cooling, name) {
  const f = (pr) => turbine(st, pr, eta, cooling, name);
  let a = 1.0001, fa = f(a).power - powerReq, b = 1.5, r = f(b), fb = r.power - powerReq;
  while (fb < 0) {
    a = b; fa = fb; b *= 1.25;
    if (b > 60) throw new Error(`${name}: needs a pressure ratio above 60`);
    r = f(b); fb = r.power - powerReq;
  }
  let side = 0;
  for (let i = 0; i < 80; i++) {
    const c = (a * fb - b * fa) / (fb - fa);
    r = f(c);
    const fc = r.power - powerReq;
    if (Math.abs(fc) <= 1e-10 * powerReq || b - a < 1e-12 * b) return r;
    if (fc > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; }
    else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
  }
  return r;
}

export function nozzleCV(st, Pamb, Cv, name = "nozzle") {
  const choked = TH.staticAtMach1(st.Tt, st.Pt, st.g);
  const isChoked = choked.Ps > Pamb;
  const ex = isChoked ? choked : TH.staticAtPs(st.Tt, st.Pt, Pamb, st.g);
  const A = st.W / (ex.rho * ex.V);
  const Fg = st.W * ex.V * Cv + (ex.Ps - Pamb) * A;
  return { in: st, out: make(name, st.Tt, st.Pt, st.W, st.g), Fg, A, V: ex.V, Ps: ex.Ps, Ts: ex.Ts, M: ex.M, choked: isChoked, PR: st.Pt / Pamb, Cv };
}

export function nozzleCD(st, Pamb, Cfg, name = "nozzle") {
  const th = TH.staticAtMach1(st.Tt, st.Pt, st.g), ex = TH.staticAtPs(st.Tt, st.Pt, Pamb, st.g);
  return { in: st, out: make(name, st.Tt, st.Pt, st.W, st.g), Fg: Cfg * st.W * ex.V, A: st.W / (th.rho * th.V),
    Aexit: st.W / (ex.rho * ex.V), V: ex.V, Ps: ex.Ps, Ts: ex.Ts, M: ex.M, choked: th.Ps > Pamb, PR: st.Pt / Pamb, Cfg };
}

/* Illinois regula falsi on [a, b], f(a) and f(b) of opposite sign. */
function falsi(f, a, b, tolX, tolF) {
  let fa = f(a), fb = f(b), side = 0, c = a, fc = fa;
  if (fa * fb > 0) throw new Error("falsi: no sign change in the bracket");
  for (let i = 0; i < 100; i++) {
    c = (a * fb - b * fa) / (fb - fa); fc = f(c);
    if (Math.abs(fc) <= tolF || Math.abs(b - a) < tolX) break;
    if (fc * fb < 0) { a = b; fa = fb; side = 0; }
    else { fa /= side === 1 ? 2 : 1; side = 1; }
    b = c; fb = fc;
  }
  return c;
}

/* The subsonic state of a flow W that fills an area A. */
export function staticAtArea(Tt, Pt, W, A, g) {
  const res = (M) => { const s = TH.staticAtMach(Tt, Pt, M, g); return Math.log(W / (s.rho * s.V) / A); };
  if (res(1) > 0) throw new Error("staticAtArea: the flow does not pass this area below Mach 1");
  return TH.staticAtMach(Tt, Pt, falsi(res, 1e-3, 1, 1e-13, 1e-13), g);
}

export function mixer(s1, s2, MN2, name = "mixer") {
  const b = TH.staticAtMach(s2.Tt, s2.Pt, MN2, s2.g), A2 = s2.W / (b.rho * b.V);
  if (!(s1.Pt > b.Ps)) throw new Error("mixer: the core total pressure is below the bypass static pressure");
  const c = TH.staticAtPs(s1.Tt, s1.Pt, b.Ps, s1.g), A1 = s1.W / (c.rho * c.V);
  const impulse = b.Ps * (A1 + A2) + s1.W * c.V + s2.W * b.V;
  const W = s1.W + s2.W, g = TH.mixGas(s1.g, s1.W, s2.g, s2.W), A = A1 + A2;
  const Tt = TH.TofH((s1.W * s1.ht + s2.W * s2.ht) / W, g, (s1.W * s1.Tt + s2.W * s2.Tt) / W);
  const res = (Pt) => { const s = staticAtArea(Tt, Pt, W, A, g); return (s.Ps * A + W * s.V) / impulse - 1; };
  const Pm = (s1.W * s1.Pt + s2.W * s2.Pt) / W;
  /* at fixed W, Tt and gas the Mach-1 area goes as 1/Pt: the total pressure at which the mixed flow just chokes */
  const Pch = Pm * areaAt(make("", Tt, Pm, W, g), 1) / A;
  const Pt = falsi(res, Pch * (1 + 1e-9), 1.1 * Math.max(s1.Pt, s2.Pt), 1e-12 * Pm, 1e-13);
  const o = staticAtArea(Tt, Pt, W, A, g);
  return { in1: s1, in2: s2, out: make(name, Tt, Pt, W, g), A1, A2, A, ER: s1.Pt / s2.Pt, Ps: b.Ps, M1: c.M, M2: MN2, M: o.M,
    impulse, V1: c.V, V2: b.V };
}

/* Flow area at a station's Mach number (pyCycle's 'statics': A = W/(rho V)). */
export function areaAt(st, M) {
  const s = TH.staticAtMach(st.Tt, st.Pt, M, st.g);
  return st.W / (s.rho * s.V);
}

/* A compressor or turbine split into n stages of equal pressure ratio at
   its overall polytropic efficiency, for the drawing: the exit of each
   stage. The last is the element's own exit. */
export function stagesOf(el, n) {
  const g = el.in.g, k = Math.pow(el.out.Pt / el.in.Pt, 1 / n), out = [];
  const comp = k > 1;
  let T = el.in.Tt, P = el.in.Pt;
  for (let i = 0; i < n; i++) {
    const P2 = P * k, Tid = TH.isentropicT(T, P, P2, g);
    /* at the polytropic efficiency e: ds = (1/e - 1) R ln k compressing, (1 - e) R ln(1/k) expanding */
    const ds = comp ? (1 / el.etaPoly - 1) * g.R * Math.log(k) : (1 - el.etaPoly) * g.R * Math.log(1 / k);
    const T2 = TH.TofS(TH.sT(Tid, g) + ds, g, Tid);
    out.push({ i: i + 1, Tt: T2, Pt: P2 });
    T = T2; P = P2;
  }
  out[n - 1] = { i: n, Tt: el.out.Tt, Pt: el.out.Pt };
  return out;
}

/* ------------------------------------------------------------------
   Two-spool separate-flow turbofan, design point.
   spec: { altM, M0, dTisa, Fn (N), BPR, fanPR, lpcPR, hpcPR, T4 (K),
           eta: { fan, lpc, hpc, hpt, lpt }, recovery,
           dPqP: { duct4, duct6, burner, duct11, duct13, duct15 },
           Cv: { core, byp }, bleeds: { cool1, cool2, cust:
           { fracW, fracP, fracWork }, cool3, cool4, bypBld: { fracW } },
           coolingEntry: { cool1, cool2, cool3, cool4 } (frac_P),
           hpx (W), fuel }
   The mass flow is the one that gives Fn.
   ------------------------------------------------------------------ */
export function turbofanDesign(spec, W0) {
  const fc = flightCondition(spec.altM, spec.M0, spec.dTisa ?? 0);
  const B = spec.bleeds, E = spec.coolingEntry;
  const run = (W) => {
    const inl = inlet(fc, W, spec.recovery);
    const fan = compressor(inl.out, spec.fanPR, spec.eta.fan, [], "fan exit");
    const Wc = fan.out.W / (1 + spec.BPR);
    const core0 = make("core inlet", fan.out.Tt, fan.out.Pt, Wc, fan.out.g);
    const byp0 = make("bypass inlet", fan.out.Tt, fan.out.Pt, fan.out.W - Wc, fan.out.g);
    const d4 = duct(core0, spec.dPqP.duct4, "LPC inlet");
    const lpc = spec.lpcPR > 1 ? compressor(d4, spec.lpcPR, spec.eta.lpc, [], "LPC exit") : null;
    const d6 = lpc ? duct(lpc.out, spec.dPqP.duct6, "HPC inlet") : d4;
    const hpc = compressor(d6, spec.hpcPR, spec.eta.hpc,
      [{ name: "cool1", ...B.cool1 }, { name: "cool2", ...B.cool2 }, { name: "cust", ...B.cust }], "HPC exit");
    const b3 = bleedOut(hpc.out, [{ name: "cool3", fracW: B.cool3.fracW }, { name: "cool4", fracW: B.cool4.fracW }], "burner inlet");
    const bur = burner(b3.out, spec.T4, spec.dPqP.burner, spec.fuel, "burner exit");
    const hpt = turbineFor(bur.out, hpc.power + (spec.hpx ?? 0), spec.eta.hpt,
      [{ st: b3.bleeds.cool3, fracP: E.cool3 }, { st: b3.bleeds.cool4, fracP: E.cool4 }], "HPT exit");
    const d11 = duct(hpt.out, spec.dPqP.duct11, "LPT inlet");
    const lpt = turbineFor(d11, fan.power + (lpc ? lpc.power : 0), spec.eta.lpt,
      [{ st: hpc.bleeds.cool1, fracP: E.cool1 }, { st: hpc.bleeds.cool2, fracP: E.cool2 }], "LPT exit");
    const d13 = duct(lpt.out, spec.dPqP.duct13, "core nozzle inlet");
    const cn = nozzleCV(d13, fc.Ps, spec.Cv.core, "core nozzle");
    const bb = bleedOut(byp0, [{ name: "bypBld", fracW: B.bypBld.fracW }], "bypass duct");
    const d15 = duct(bb.out, spec.dPqP.duct15, "bypass nozzle inlet");
    const bn = nozzleCV(d15, fc.Ps, spec.Cv.byp, "bypass nozzle");
    const Fg = cn.Fg + bn.Fg, Fn = Fg - inl.Fram;
    return { spec, fc, W, inl, fan, core0, byp0, d4, lpc, d6, hpc, b3, bur, hpt, d11, lpt, d13, cn, bb, d15, bn,
      Fg, Fn, Wfuel: bur.Wfuel, TSFC: bur.Wfuel / Fn, OPR: hpc.out.Pt / inl.out.Pt };
  };
  /* Fn is nearly proportional to W (the shaft extraction is the only fixed power), so a few rescalings converge */
  let W = W0 ?? spec.Fn / 300, r = run(W);
  for (let i = 0; i < 30; i++) {
    const Wn = W * spec.Fn / r.Fn;
    if (!(Wn > 0)) throw new Error("turbofan: no positive mass flow gives this thrust");
    if (Math.abs(Wn - W) < 1e-9 * W) break;
    W = Wn; r = run(W);
  }
  return r;
}

/* ------------------------------------------------------------------
   Two-spool mixed-flow turbofan, design point: pyCycle's layout
   (example_cycles/mixedflow_turbofan.py), the core and bypass streams
   mixed ahead of one nozzle, an afterburner if spec.Tab is set.
   spec: { altM, M0, dTisa, Fn (N), BPR, fanPR, lpcPR, hpcPR, T4 (K),
           Tab (K or null), eta: { fan, lpc, hpc, hpt, lpt }, recovery,
           dPqP: { inlet, core, lpc, burner, hpt, lpt, byp, mixer, ab },
           MNbyp (the bypass duct exit Mach, where the streams meet),
           nozzle: { type: "CD", Cfg } | { type: "CV", Cv },
           bleeds: { cool1: { fracW, fracP, fracWork }, cool3: { fracW } },
           coolingEntry: { cool1, cool3 } (frac_P), hpx (W), fuel,
           ER (core over bypass total pressure at the mixer),
           solveFor: "BPR" (pyCycle's balance) or "fanPR",
           OPR (optional: then the HPC ratio is the one that gives it) }
   The mass flow gives Fn; BPR or the fan pressure ratio gives ER.
   ------------------------------------------------------------------ */
export function mixedTurbofanDesign(spec, W0) {
  const fc = flightCondition(spec.altM, spec.M0, spec.dTisa ?? 0);
  const B = spec.bleeds, E = spec.coolingEntry, D = spec.dPqP;
  const run = (W, x) => {
    const BPR = spec.solveFor === "BPR" ? x : spec.BPR, fanPR = spec.solveFor === "fanPR" ? x : spec.fanPR;
    const inl = inlet(fc, W, spec.recovery);
    const d1 = duct(inl.out, D.inlet ?? 0, "fan face");
    const fan = compressor(d1, fanPR, spec.eta.fan, [], "fan exit");
    const Wc = fan.out.W / (1 + BPR);
    const core0 = make("core inlet", fan.out.Tt, fan.out.Pt, Wc, fan.out.g);
    const byp0 = make("bypass inlet", fan.out.Tt, fan.out.Pt, fan.out.W - Wc, fan.out.g);
    const d4 = duct(core0, D.core, "LPC inlet");
    const lpc = spec.lpcPR > 1 ? compressor(d4, spec.lpcPR, spec.eta.lpc, [], "LPC exit") : null;
    const d6 = lpc ? duct(lpc.out, D.lpc, "HPC inlet") : d4;
    const hpcPR = spec.OPR ? spec.OPR * inl.out.Pt / d6.Pt : spec.hpcPR;
    const hpc = compressor(d6, hpcPR, spec.eta.hpc, [{ name: "cool1", ...B.cool1 }], "HPC exit");
    const b3 = bleedOut(hpc.out, [{ name: "cool3", fracW: B.cool3.fracW }], "burner inlet");
    const bur = burner(b3.out, spec.T4, D.burner, spec.fuel, "burner exit");
    const hpt = turbineFor(bur.out, hpc.power + (spec.hpx ?? 0), spec.eta.hpt, [{ st: b3.bleeds.cool3, fracP: E.cool3 }], "HPT exit");
    const d11 = duct(hpt.out, D.hpt, "LPT inlet");
    const lpt = turbineFor(d11, fan.power + (lpc ? lpc.power : 0), spec.eta.lpt, [{ st: hpc.bleeds.cool1, fracP: E.cool1 }], "LPT exit");
    const d13 = duct(lpt.out, D.lpt, "mixer core inlet");
    const d15 = duct(byp0, D.byp, "mixer bypass inlet");
    const mix = mixer(d13, d15, spec.MNbyp, "mixer exit");
    const d17 = duct(mix.out, D.mixer, spec.Tab ? "afterburner inlet" : "nozzle inlet");
    const ab = spec.Tab ? burner(d17, spec.Tab, D.ab, spec.fuel, "afterburner exit") : null;
    const nin = ab ? ab.out : d17;
    const nz = spec.nozzle.type === "CD" ? nozzleCD(nin, fc.Ps, spec.nozzle.Cfg, "nozzle") : nozzleCV(nin, fc.Ps, spec.nozzle.Cv, "nozzle");
    const Wfuel = bur.Wfuel + (ab ? ab.Wfuel : 0), Fn = nz.Fg - inl.Fram;
    return { spec, fc, W, BPR, fanPR, inl, d1, fan, core0, byp0, d4, lpc, d6, hpc, b3, bur, hpt, d11, lpt, d13, d15, mix, d17, ab, nz,
      Fg: nz.Fg, Fn, Wfuel, TSFC: Wfuel / Fn, OPR: hpc.out.Pt / inl.out.Pt, ER: mix.ER };
  };
  const atW = (x, Wg) => {                     // the mass flow that gives Fn, for this BPR or fan pressure ratio
    let W = Wg, r = run(W, x);
    for (let i = 0; i < 40; i++) {
      const Wn = W * spec.Fn / r.Fn;
      if (!(Wn > 0)) throw new Error("mixed turbofan: no positive mass flow gives this thrust");
      if (Math.abs(Wn - W) < 1e-10 * W) break;
      W = Wn; r = run(W, x);
    }
    return r;
  };
  let W = W0 ?? spec.Fn / 300;
  let x0 = spec.solveFor === "BPR" ? spec.BPR : spec.fanPR, r0 = atW(x0, W);
  let x1 = x0 * 1.02, r1 = atW(x1, r0.W);
  for (let i = 0; i < 40; i++) {
    const e0 = r0.ER - spec.ER, e1 = r1.ER - spec.ER;
    if (Math.abs(e1) < 1e-11) break;
    const x2 = x1 - e1 * (x1 - x0) / (e1 - e0);
    x0 = x1; r0 = r1; x1 = x2; r1 = atW(x1, r0.W);
  }
  return r1;
}

/* ------------------------------------------------------------------
   Three-spool free-turbine engine, design point: pyCycle's
   example_cycles/multi_spool_turboshaft.py. The LP compressor turns on
   the intermediate spool with the LPT; the HP compressor (an axial part,
   if hpcAxiPR > 1, ahead of the centrifugal part) on the HP spool with the
   HPT; the free power turbine on the output shaft. A bleed station after
   the compressor named by bld25After ("lpc" or "hpcAxi") cools the LPT,
   one after the HP compressor the HPT.
   spec: { altM, M0, dTisa, power (W, at the power turbine's shaft),
           nozzlePR, lpcPR, hpcAxiPR, hpcPR, T4 (K),
           eta: { lpc, hpcAxi, hpc, hpt, lpt, pt }, recovery,
           dPqP: { duct1, icduct, duct6, burner, duct43, itduct, duct12 },
           Cv, bld25After, bleeds: { cool1, cool2, cool3, cool4 } (fracW),
           coolingEntry: { cool1, cool2, cool3, cool4 } (frac_P), hpx (W,
           taken off the HP spool), fuel }
   pyCycle's design balance: the power turbine delivers the power and the
   exhaust leaves at the total-to-ambient pressure ratio nozzlePR, which
   fixes the power turbine's exit pressure; the mass flow is the one that
   then gives the power. Every figure per unit of flow is independent of
   the flow (no area is fixed at the design point) but for hpx, a fixed
   power, so rescaling the flow converges: in one step without hpx.
   ------------------------------------------------------------------ */
export function turbopropDesign(spec) {
  const fc = flightCondition(spec.altM, spec.M0, spec.dTisa ?? 0);
  const B = spec.bleeds, E = spec.coolingEntry, D = spec.dPqP;
  const bl = (names) => names.map((k) => ({ name: k, fracW: B[k].fracW }));
  const run = (W) => {
    const inl = inlet(fc, W, spec.recovery);
    const d1 = duct(inl.out, D.duct1, "LPC inlet");
    const lpc = compressor(d1, spec.lpcPR, spec.eta.lpc, [], "LPC exit");
    const atLpc = spec.bld25After === "lpc";
    const b25lp = atLpc ? bleedOut(lpc.out, bl(["cool1", "cool2"]), "LPC bleed") : null;
    const ic = duct(atLpc ? b25lp.out : lpc.out, D.icduct, "HPC inlet");
    const axi = spec.hpcAxiPR > 1 ? compressor(ic, spec.hpcAxiPR, spec.eta.hpcAxi, [], "axial HPC exit") : null;
    if (!atLpc && !axi) throw new Error("turboprop: the LPT's cooling is bled after an axial HPC that is not there");
    const b25 = atLpc ? b25lp : bleedOut(axi.out, bl(["cool1", "cool2"]), "centrifugal HPC inlet");
    const hpc = compressor(atLpc ? (axi ? axi.out : ic) : b25.out, spec.hpcPR, spec.eta.hpc, [], "HPC exit");
    const b3 = bleedOut(hpc.out, bl(["cool3", "cool4"]), "HPC bleed");
    const d6 = duct(b3.out, D.duct6, "combustor inlet");
    const bur = burner(d6, spec.T4, D.burner, spec.fuel, "HPT inlet");
    const hpt = turbineFor(bur.out, (axi ? axi.power : 0) + hpc.power + (spec.hpx ?? 0), spec.eta.hpt,
      [{ st: b3.bleeds.cool3, fracP: E.cool3 }, { st: b3.bleeds.cool4, fracP: E.cool4 }], "HPT exit");
    const d43 = duct(hpt.out, D.duct43, "LPT inlet");
    const lpt = turbineFor(d43, lpc.power, spec.eta.lpt,
      [{ st: b25.bleeds.cool1, fracP: E.cool1 }, { st: b25.bleeds.cool2, fracP: E.cool2 }], "LPT exit");
    const itd = duct(lpt.out, D.itduct, "PT inlet");
    const PtExit = (spec.nozzlePR * fc.Ps) / (1 - D.duct12);
    if (!(itd.Pt > PtExit)) throw new Error("turboprop: no pressure is left for the power turbine");
    const pt = turbine(itd, itd.Pt / PtExit, spec.eta.pt, [], "PT exit");
    const d12 = duct(pt.out, D.duct12, "exhaust inlet");
    const nz = nozzleCV(d12, fc.Ps, spec.Cv, "exhaust");
    const Fn = nz.Fg - inl.Fram;
    return { spec, fc, W, hpx: spec.hpx ?? 0, inl, d1, lpc, b25, ic, axi, hpc, b3, d6, bur, hpt, d43, lpt, itd, pt, d12, nz,
      power: pt.power, Fg: nz.Fg, Fn, Wfuel: bur.Wfuel, PSFC: bur.Wfuel / pt.power, OPR: hpc.out.Pt / inl.out.Pt };
  };
  if (!(spec.power > 0)) throw new Error("turboprop: the design power must be positive");
  let W = spec.power / 2.5e5, r = run(W);              // a start at 250 kJ per kg of air
  for (let i = 0; i < 30; i++) {
    if (!(r.pt.power > 0)) throw new Error("turboprop: the power turbine gives no power");
    const Wn = (W * spec.power) / r.pt.power;
    if (Math.abs(Wn - W) < 1e-12 * W) break;
    W = Wn; r = run(W);
  }
  return r;
}
