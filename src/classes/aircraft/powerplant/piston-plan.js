/* =====================================================================
   PISTON — the sized trainer's engine, cylinder by cylinder
   (pure: no React, no DOM)
   =====================================================================
   The Build tab of the piston trainer draws its engine: four opposed
   cylinders, the crankshaft, pistons and rods, the valve train, the two
   magnetos, the fuel injection and the propeller, turning through the
   four strokes in the engine's firing order, and sets beside it what the
   sizing asks of it: the rated power, the power in cruise, the fuel it
   burns there and what becomes of the fuel's energy. Every number,
   sentence, path and colour the panel and the 3D scene show is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result, read through tf() from PISTON_FIELDS
     source    a published value, named beside it
     derived   worked out here from those
     drawn     sized by nothing: fin pitch, rod length, baffle shapes,
               the stagger between the banks, the exhaust routing

   THE ENGINE. The 172S's engine, the Lycoming IO-360-L2A (FAA TCDS 3A12,
   Rev. 80, p. 28): "fuel injected, naturally aspirated, horizontally
   opposed, four cylinder, four stroke, spark ignited, aircooled, wet sump"
   (EASA TCDS IM.E.032, Issue 03, p. 6). Its bore, stroke, displacement,
   compression ratio, firing order, spark timing and drive ratio are the
   type certificate's and Lycoming's operator's manual's (60297-12); the
   parts are drawn as the manual's Section 1 describes them.

   SCALED TO THE SIZING at the L2A's brake mean effective pressure at its
   180 hp, 2,700 rpm rating: the displacement is the one that gives the
   sizer's rated power at the sizer's propeller speed (the L2A drives its
   propeller directly, 1:1), the bore and stroke keep the L2A's ratio, and
   four cylinders are kept at every size.

   IN CRUISE. The shaft power is the sizer's level-flight power at its
   cruise speed and altitude; the fuel flow is that times the sizer's
   specific fuel consumption. The brake efficiency follows from the fuel's
   lower heating value (43.5 MJ/kg, NASA's X-57 estimates for avgas). It
   is set beside three ceilings at the L2A's 8.5:1 compression ratio: the
   ideal constant-volume cycle, the fuel-air cycle (Heywood's Fig. 5-9, as
   MIT's 2.61 lectures show it) and the best real engine's indicated
   efficiency, 0.85 times the fuel-air cycle's (the same lectures).

   LIMITS. No cycle is run cylinder by cylinder: there is no pressure
   trace, no valve timing, no friction split. The power with altitude is
   the sizer's (Loftin's Fig. 6.28); Lycoming's altitude chart for the
   L2A is not read here.

   ANALYSIS ONLY. Nothing in the sizing reads this.
   ===================================================================== */
import { makeISA } from "../../../engine/atmosphere.js";
import { pistonPowerRatio } from "../../trainer/performance.js";
import { ENGINE_UNITS, TURBOFAN_CHOICES } from "./turbofan-plan.js";

export const PISTON_TITLE = "Engine — the sized piston engine, cylinder by cylinder";

const FT = 0.3048, IN = 0.0254, LB = 0.45359237, LBF = 4.4482216152605, HP = 745.6998715822702, GAL = 3.785411784e-3, KT = 1852 / 3600;
const isa = makeISA(0);

/* The only sizing-result fields this view reads. */
export const PISTON_FIELDS = Object.freeze(["type", "converged", "hp", "inputs", "fuel", "cruise", "groups"]);
export function tf(result, k) {
  if (!PISTON_FIELDS.includes(k)) throw new Error(`engine view: sizing field "${k}" is not in PISTON_FIELDS`);
  if (k === "type" || k === "converged") return result?.[k];
  return result?.raw?.[k];
}

/* The reference engine, as its type certificates and its maker give it. Page numbers are the documents' own. */
const IME032 = "EASA TCDS IM.E.032, Lycoming IO-360 series, Issue 03, 24 August 2022";
const LYC = "Lycoming Operator's Manual 60297-12 (O-360 and associated models, 8th ed., October 2005)";
const TC3A12 = "FAA TCDS 3A12, Cessna 172, Rev. 80";
const MIT = "MIT OpenCourseWare 2.61, Internal Combustion Engines, Spring 2017";
const X57 = "Borer, Flight Performance Estimates for the NASA X-57 Distributed Electric Propulsion Flight Demonstrator (NASA, 2024)";
const LOFTIN = "Loftin, NASA RP-1060 (1980), Fig. 6.28";
export const REF_ENGINE = Object.freeze({
  model: "IO-360-L2A", maker: "Lycoming",
  layoutSrc: `${IME032}, p. 6: "fuel injected, naturally aspirated, horizontally opposed, four cylinder, four stroke, spark ignited, aircooled, wet sump"`,
  installSrc: `${TC3A12}, p. 28: the 172S's engine, at its 2,700 rpm limit`,
  cylinders: 4, boreIn: 5.125, strokeIn: 4.375, dispIn3: 361.0, dispDm3: 5.916,
  geomSrc: `${IME032}, p. 6; ${LYC}, p. 2-2`,
  cr: 8.5, crSrc: `${IME032}, p. 6; ${LYC}, p. 2-2`,
  firing: Object.freeze([1, 3, 2, 4]), sparkBTC: 25, firingSrc: `${LYC}, p. 2-2 (firing order, spark timing)`,
  magnetoSrc: `${LYC}, p. 1-3: "Dual ignition is furnished by two Bendix magnetos"`,
  ratedHp: 180, ratedRpm: 2700, ratingSrc: `${IME032}, p. 12 (alternate rating); ${LYC}, p. 2-2`,
  normalHp: 160, normalRpm: 2400, normalSrc: `${LYC}, p. 2-2 (normal rating)`,
  driveSrc: `${LYC}, p. 2-2: propeller drive ratio 1:1, clockwise viewed from the rear`,
  dryLb: 268, drySrc: `${IME032}, p. 9`, dryLbManual: 278, dryManualSrc: `${LYC}, p. 2-8`,
  lengthMm: 757, widthMm: 848, heightMm: 631, dimSrc: `${IME032}, p. 7 (overall length, width, height)`,
  injectionSrc: `${IME032}, p. 13: "a mechanical RSA-5 fuel injection system"; ${LYC}, p. 1-3`,
  sidesSrc: `${LYC}, p. 1-1: the cylinders are numbered from front to rear, odd numbers on the right (seen from the rear); the shroud tubes are on top, the sump at the bottom`,
  /* the operating table, at the 160 hp normal rating: [name, rpm, hp, US gal/h] */
  table: Object.freeze([["performance cruise", 2180, 120, 8.8], ["economy cruise", 2080, 104, 7.6]]),
  tableSrc: `${LYC}, p. 3-14, operating conditions, IO-360-L2A`,
});

export const TEMPLATE = Object.freeze({
  gamma: 1.4, ottoSrc: `${MIT}, lecture 3: the ideal constant-volume cycle, 1 − 1/r^(γ−1), at γ = 1.4`,
  fuelAir: 0.435, fuelAirCheck: 0.46,
  fuelAirSrc: `${MIT}, lecture 6, p. 3 (Heywood's Fig. 5-9: octene, one atmosphere at the inlet, 5 % residual gas): the stoichiometric curve read at r = 8.5`,
  realFrac: 0.85, realSrc: `${MIT}, lecture 6: the best real engine reaches about 0.85 times the fuel-air cycle's indicated efficiency`,
  lhv: 43.5e6, lhvSrc: `${X57}: avgas, "estimated fuel lower heating value of 43.5 MJ/kg"`,
});

/* the four strokes, each cylinder's own crank angle from its firing top centre; colours checked with the dataviz validator, light and dark */
export const STROKES = Object.freeze([
  { id: "power", name: "Power", from: 0, piston: "head → crank", inlet: "shut", exhaust: "shut", light: "#f47230", dark: "#e76624",
    note: "The burning charge drives the piston in: the only stroke that gives work. At the best spark timing the pressure peaks 14–17° after top centre." },
  { id: "exhaust", name: "Exhaust", from: 180, piston: "crank → head", inlet: "shut", exhaust: "open", light: "#00b894", dark: "#00a888",
    note: "The piston pushes the burnt gas out through the exhaust valve." },
  { id: "intake", name: "Intake", from: 360, piston: "head → crank", inlet: "open", exhaust: "shut", light: "#257de0", dark: "#338ced",
    note: "The piston draws air in; the injection nozzle sprays fuel at the intake port." },
  { id: "compression", name: "Compression", from: 540, piston: "crank → head", inlet: "shut", exhaust: "shut", light: "#f2a600", dark: "#d28e05",
    note: "Both valves shut, the piston squeezes the charge; both plugs fire before top centre." },
]);

/* Display units: the jet view's, with this engine's own. Each entry: [unit, factor from SI]. */
export const PISTON_UNITS = Object.freeze({
  ...ENGINE_UNITS,
  Q: { SI: ["N·m", 1], IMP: ["lbf·ft", 1 / (LBF * FT)] },
  bore: ENGINE_UNITS.L,
  vol: { SI: ["L", 1e3], IMP: ["in³", 1 / IN ** 3] },
  volh: { SI: ["L/h", 3.6e6], IMP: ["gal/h", 3600 / GAL] },
  alt: { SI: ["m", 1], IMP: ["ft", 1 / FT] },
  psfc: { SI: ["g/(kW·h)", 3.6e9], IMP: ["lb/(hp·h)", (3600 * HP) / LB] },
  bmep: { SI: ["bar", 1e-5], IMP: ["psi", 1 / 6894.757293168361] },
});
const IMP_DP = { F: 0, pow: 1, L: 1, bore: 3, vol: 1, Q: 0, V: 1, wf: 1, volh: 2, mass: 0, alt: 0, psfc: 3, bmep: 0 };
const unitOf = (kind, system) => PISTON_UNITS[kind][system === "IMP" ? "IMP" : "SI"][0];
const inUnits = (v, kind, system) => v * PISTON_UNITS[kind][system === "IMP" ? "IMP" : "SI"][1];
function figure(v, kind, dp, system) {
  if (v == null || !isFinite(v)) return "—";
  const d = system === "IMP" && kind in IMP_DP ? IMP_DP[kind] : dp;
  return inUnits(v, kind, system).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function show(v, kind, dp, system) {
  const t = figure(v, kind, dp, system);
  return t === "—" ? t : `${t} ${unitOf(kind, system)}`;
}
const pct = (x, dp = 1) => `${(100 * x).toFixed(dp)} %`;
const signed = (x, dp = 1) => `${x >= 0 ? "+" : "−"}${(100 * Math.abs(x)).toFixed(dp)} %`;
const rpmText = (x) => Math.round(x).toLocaleString("en-US");

/* The L2A at its rating: swept volume and brake mean effective pressure. */
export function refEngine() {
  const R = REF_ENGINE, Vd = (Math.PI / 4) * (R.boreIn * IN) ** 2 * (R.strokeIn * IN) * R.cylinders;
  return { Vd, bmep: (2 * R.ratedHp * HP) / (Vd * (R.ratedRpm / 60)) };
}

/* The engine sized: displacement for the power at the reference's bmep, the L2A's proportions. Units: m, W, rev/s. */
export function sizeEngine(P, rpm) {
  const R = REF_ENGINE, ref = refEngine(), N = rpm / 60;
  const Vd = (2 * P) / (ref.bmep * N), s = Math.cbrt(Vd / ref.Vd);
  const bore = R.boreIn * IN * s, stroke = R.strokeIn * IN * s;
  return { P, rpm, N, Vd, s, bore, stroke, crank: stroke / 2, bmep: ref.bmep, cylSwept: Vd / R.cylinders,
    clearance: Vd / R.cylinders / (R.cr - 1), torque: P / (2 * Math.PI * N), Sp: 2 * stroke * N, perCyl: P / R.cylinders,
    firesPerS: (N * R.cylinders) / 2, interval: 720 / R.cylinders };
}

/* Each cylinder: its side (odd on the right, seen from the rear) and the crank angle of its firing top centre. */
export function cylinderList() {
  const R = REF_ENGINE;
  return [1, 2, 3, 4].map((n) => ({ n, side: n % 2 ? "right" : "left", fire: (720 / R.cylinders) * R.firing.indexOf(n) }));
}
/* The stroke a cylinder is in at crank angle th (degrees from cylinder 1's firing top centre). */
export function strokeAt(cyl, th) {
  const phi = (((th - cyl.fire) % 720) + 720) % 720;
  return { phi, stroke: STROKES[Math.floor(phi / 180)] };
}

/* Power with altitude: the sizer's full-throttle lapse, the cruise point, the rated power and the cruise setting. */
const BOX = Object.freeze({ W: 640, H: 340, l: 64, r: 150, t: 14, b: 44 });
function niceTicks(lo, hi, n = 6) {
  const step0 = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(step0))), m = step0 / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function altChart(c, system) {
  const B = BOX, ux = (m) => inUnits(m, "alt", system), uy = (w) => inUnits(w, "pow", system);
  const xb = ux(c.maxAltM), yb = uy(c.rated * 1.1);
  const PX = (v) => +(B.l + (v / xb) * (B.W - B.l - B.r)).toFixed(1), PY = (v) => +(B.H - B.b - (v / yb) * (B.H - B.t - B.b)).toFixed(1);
  const X = (m) => PX(ux(m)), Y = (w) => PY(uy(w));
  const dot = (p, label) => {
    const x = X(p.altM), y = Y(p.P), left = x > B.W - B.r - 150;
    const head = `${show(p.altM, "alt", 0, system)}: ${show(p.P, "pow", 1, system)}`;
    return { x, y, title: label, sub: `${head}, ${pct(p.P / c.rated)} of rated`, tip: `${label} at ${head}, ${pct(p.P / c.rated)} of rated`,
      box: { x: left ? x - 214 : x + 10, y: Math.max(B.t, y - 40) } };
  };
  const ft = c.curve, last = ft[ft.length - 1];
  const series = [
    { k: "core", name: "Full throttle", points: ft.map((p) => `${X(p.altM)},${Y(p.P)}`).join(" "), label: { x: X(last.altM) + 10, y: Y(last.P) + 4 },
      dots: ft.map((p) => dot(p, "Full throttle")) },
    { k: "byp", name: "Cruise needs", points: `${X(c.cruise.altM)},${Y(c.cruise.P)}`, label: { x: X(c.cruise.altM) - 96, y: Y(c.cruise.P) + 34 },
      dots: [dot(c.cruise, "Cruise needs")] },
  ];
  const flat = (w, label) => ({ label, points: `${PX(0)},${Y(w)} ${PX(xb)},${Y(w)}`, lx: PX(xb) + 4, ly: Y(w) + 4 });
  return { ...B, series, isobars: [flat(c.rated, "rated power"), flat(c.setting, `cruise setting, ${pct(c.settingFrac, 0)}`)],
    aria: "Full-throttle power against altitude, with the power level flight needs at the cruise altitude",
    caption: "Power with altitude: what the engine gives at full throttle, and what cruise needs", refLegend: "rated power and the cruise setting",
    yTicks: niceTicks(0, yb).map((v) => ({ y: PY(v), label: v.toLocaleString("en-US") })),
    xTicks: niceTicks(0, xb).map((v) => ({ x: PX(v), label: v.toLocaleString("en-US") })),
    xTitle: `Altitude, standard day, ${unitOf("alt", system)}`, yTitle: `Power, ${unitOf("pow", system)}` };
}

export function pistonPlan(result, settings = {}, system = "SI") {
  const type = tf(result, "type");
  if (type !== "trainer")
    return { ready: false, kind: "not-piston", text: "The piston engine view draws the trainer's engine; this aircraft has none." };
  if (!tf(result, "converged"))
    return { ready: false, kind: "not-converged", text: "The sizing has not converged, so there is no engine to draw. Change the inputs until it converges." };
  const p = tf(result, "inputs"), hp = tf(result, "hp"), groups = tf(result, "groups");
  const cr = tf(result, "cruise") ?? tf(result, "fuel")?.cruise;
  if (!(hp > 0) || !(p?.propRpm > 0) || !(p?.sfc > 0) || !(p?.fuelDensityLbGal > 0) || !(p?.propDiameterIn > 0) || !(cr?.shaftHp > 0)
    || !(p?.cruiseKt > 0) || !(p?.cruiseAltFt >= 0))
    return { ready: false, kind: "no-engine", text: "The sizing gave no rated power, propeller speed, fuel use or cruise power, so there is no engine to draw." };

  const f = (v, k, dp) => show(v, k, dp, system);
  const R = REF_ENGINE, T = TEMPLATE, ref = refEngine();
  const eng = sizeEngine(hp * HP, p.propRpm);
  const cyls = cylinderList();

  /* cruise: the sizer's shaft power and fuel use; the efficiency ladder at the L2A's compression ratio */
  const altM = p.cruiseAltFt * FT, Pc = cr.shaftHp * HP, frac = cr.shaftHp / hp;
  const sfc = (p.sfc * LB) / (HP * 3600);                     // kg/J
  const wf = sfc * Pc, rhoFuel = (p.fuelDensityLbGal * LB) / GAL, volFlow = wf / rhoFuel;
  const fuelPower = wf * T.lhv, etaB = 1 / (sfc * T.lhv);
  const otto = 1 - Math.pow(R.cr, 1 - T.gamma), best = T.realFrac * T.fuelAir;
  const lapse = pistonPowerRatio(p.cruiseAltFt), Pavail = lapse * eng.P;
  const perf = { Pc, frac, wf, volFlow, fuelPower, heat: fuelPower - Pc, etaB, otto, fuelAir: T.fuelAir, best, sfc,
    lapse, Pavail, margin: Pavail / Pc - 1, aboveBest: etaB > best };

  /* the propeller: the sizer's diameter, blades, speed and cruise efficiency; momentum theory in cruise */
  const atm = isa(altM), sl = isa(0), V0 = p.cruiseKt * KT, D = p.propDiameterIn * IN, Adisc = (Math.PI * D * D) / 4;
  const Tprop = (p.etaCruise * Pc) / V0, vi = (-V0 + Math.sqrt(V0 * V0 + (2 * Tprop) / (atm.rho * Adisc))) / 2;
  const omega = (2 * Math.PI * p.propRpm) / 60, Vtip = omega * (D / 2);
  const prop = { D, blades: p.propBlades, rpm: p.propRpm, V0, vi, Tprop, eta: p.etaCruise, etaIdeal: V0 / (V0 + vi), rho: atm.rho, Adisc,
    Vtip, MtipStatic: Vtip / sl.a, MtipCruise: Math.sqrt(Vtip * Vtip + V0 * V0) / atm.a, kind: p.propKind };

  /* checks: the sizer's fuel use at Lycoming's two cruise settings; its engine weight at the L2A's rating */
  const tableCheck = R.table.map(([name, rpm, php, gph]) => {
    const g = (p.sfc * php) / p.fuelDensityLbGal;
    return { name, rpm, hp: php, gph, sizerGph: g, gap: g / gph - 1 };
  });
  const weightAt = p.engineLbPerHp * R.ratedHp;
  const weightCheck = { lb: weightAt, vsTc: weightAt / R.dryLb - 1, vsManual: weightAt / R.dryLbManual - 1 };
  const lb = (x) => x * LB;
  const masses = { engine: lb(groups?.engine ?? NaN), section: lb(groups?.engineSection ?? NaN), propeller: lb(groups?.propeller ?? NaN) };

  /* power with altitude, for the chart: the sizer's lapse every 1,000 ft up to the figure's end */
  const curve = [];
  for (let a = 0; ; a += 1000) { const r = pistonPowerRatio(a); if (!isFinite(r)) break; curve.push({ altM: a * FT, P: r * eng.P }); }
  const chartData = { curve, cruise: { altM, P: Pc }, rated: eng.P, setting: p.cruisePowerFrac * eng.P, settingFrac: p.cruisePowerFrac,
    maxAltM: curve[curve.length - 1].altM };

  /* the engine drawn: the L2A's length, width and height scaled with the bore; the rest the scene draws */
  const fp = { L: (R.lengthMm / 1e3) * eng.s, W: (R.widthMm / 1e3) * eng.s, H: (R.heightMm / 1e3) * eng.s,
    bore: eng.bore, stroke: eng.stroke, crank: eng.crank, cr: R.cr, sparkBTC: R.sparkBTC, cyls, prop,
    spinner: { r: 0.11 * D, len: 0.13 * D } };

  /* cylinders: what the table and the scene show */
  const rng = (a) => `${a % 720}–${(a + 180) % 720 || 720}°`;
  const cylRows = cyls.map((c) => ({ id: `c${c.n}`, name: `Cylinder ${c.n}`,
    cells: [c.side, `${c.fire}°`, `${(c.fire + 720 - R.sparkBTC) % 720}°`, figure(eng.bore, "bore", 1, system), figure(eng.stroke, "bore", 1, system), figure(eng.cylSwept, "vol", 3, system)],
    stagesText: STROKES.map((s) => `${s.name.toLowerCase()} ${rng(c.fire + s.from)}`).join(" · ") }));

  const altC = show(altM, "alt", 0, system);
  const parts = [
    { id: "propeller", name: "Propeller", what: "Bolted to the crankshaft's front flange: it turns at the engine's own speed, clockwise seen from the cockpit.",
      lines: [`${prop.blades} blades, ${f(D, "L", 0)} diameter, ${p.propKind === "fixed" ? "fixed pitch" : "constant speed"} (the sizer's)`,
        `${rpmText(prop.rpm)} rpm at the rating: tip ${f(Vtip, "V", 0)}, tip Mach ${prop.MtipStatic.toFixed(3)} standing, ${prop.MtipCruise.toFixed(3)} in cruise`,
        `thrust in cruise ${f(Tprop, "F", 3)} at efficiency ${p.etaCruise} (the sizer's)`, `slipstream ${f(vi, "V", 1)} faster at the disc`] },
    { id: "crankcase", name: "Crankcase", what: "Two aluminium-alloy castings bolted together along the engine's centre line; they carry the crankshaft and camshaft bearings and the cylinders.",
      lines: [`${f(fp.L, "L", 0)} long, ${f(fp.W, "L", 0)} across the cylinder heads, ${f(fp.H, "L", 0)} high (the L2A's, × ${eng.s.toFixed(4)})`, `${LYC}, p. 1-1`] },
    { id: "cylinders", name: "Cylinders", what: "Steel barrels with deep cooling fins, aluminium-alloy heads screwed and shrunk on; the fins carry the heat to the cooling air.",
      lines: [`bore ${f(eng.bore, "bore", 1)}, stroke ${f(eng.stroke, "bore", 1)}, ${f(eng.cylSwept, "vol", 3)} swept each`,
        `compression ${R.cr}:1: ${f(eng.clearance, "vol", 3)} left above the piston at top centre`, `${f(eng.perCyl, "pow", 1)} from each at the rating`] },
    { id: "pistons", name: "Pistons and rods", what: "Aluminium-alloy pistons on full-floating pins; H-section steel connecting rods turn their push into the crankshaft's turn.",
      lines: [`mean piston speed ${f(eng.Sp, "V", 2)} at ${rpmText(eng.rpm)} rpm`, `brake mean effective pressure ${f(eng.bmep, "bmep", 2)} at the rating`, `rod length drawn: no source used here gives it`] },
    { id: "crankshaft", name: "Crankshaft", what: "A chrome-nickel-molybdenum steel forging with nitrided journals: four throws, opposite cylinders' pistons moving out and in together.",
      lines: [`torque ${f(eng.torque, "Q", 0)} at the rating`, `a power stroke every ${eng.interval}° of crank: ${eng.firesPerS.toFixed(1)} a second at ${rpmText(eng.rpm)} rpm`,
        `firing order ${R.firing.join("-")}`] },
    { id: "valvetrain", name: "Camshaft and valve train", what: "The camshaft, above and parallel to the crankshaft at half its speed, lifts hydraulic tappets; push rods in shroud tubes work the rockers that open the valves.",
      lines: ["one intake and one exhaust valve a cylinder", `the camshaft turns ${rpmText(eng.rpm / 2)} rpm: each valve opens once in two turns`, "valve events drawn at the dead centres"] },
    { id: "ignition", name: "Magnetos and plugs", what: "Two magnetos on the accessory housing, each firing its own plug in every cylinder: either one alone keeps the engine running.",
      lines: [`spark ${R.sparkBTC}° before top centre`, `${eng.firesPerS.toFixed(1)} sparks a second from each magneto at ${rpmText(eng.rpm)} rpm`, R.magnetoSrc] },
    { id: "induction", name: "Fuel injection", what: "The injector on the sump meters fuel in proportion to the air the engine takes; nozzles spray it at each intake port, and intake pipes carry the air up from the sump.",
      lines: [`fuel in cruise ${f(wf, "wf", 1)}, ${f(volFlow, "volh", 1)}`, `${pct(frac)} of rated power at ${altC}`, R.injectionSrc] },
    { id: "sump", name: "Oil sump", what: "The wet sump under the crankcase holds the oil; a pump in the accessory housing sends it under pressure to the bearings.",
      lines: [`${LYC}, pp. 1-2 to 1-3`] },
    { id: "accessory", name: "Accessory housing", what: "The aluminium casting at the rear: the oil pump, the magnetos and the other accessory drives.",
      lines: [`${LYC}, p. 1-2`] },
    { id: "exhaust", name: "Exhaust", what: "Takes the burnt gas from each cylinder overboard; with the cooling air it carries most of the fuel's energy away.",
      lines: [`heat out in cruise ${f(perf.heat, "pow", 1)}: ${pct(1 - etaB)} of the fuel's power, to the exhaust, the cooling air and the oil (not split)`, "routing drawn"] },
    { id: "baffles", name: "Cooling baffles", what: "Sheet-metal baffles hold the air the propeller and the flight speed push into the cowling and force it down through the cylinder fins.",
      lines: [`${LYC}, p. 1-2: air pressure forces the air through the fins`, "shapes drawn"] },
  ];

  const psfcDp = system === "IMP" ? 3 : 0;
  const facts = [
    { k: "Reference engine", v: `${R.maker} ${R.model}`, basis: "source", src: `${R.layoutSrc}; ${R.installSrc}` },
    { k: "Rated power", v: f(eng.P, "pow", 1), basis: "sized", src: `the sizer's, at its propeller speed ${rpmText(eng.rpm)} rpm: the L2A drives its propeller directly (${R.driveSrc})` },
    { k: "Displacement", v: f(eng.Vd, "vol", 3), basis: "derived",
      src: `the L2A's ${f(ref.Vd, "vol", 3)} at ${f(R.ratedHp * HP, "pow", 1)} and ${rpmText(R.ratedRpm)} rpm (${R.ratingSrc}), scaled at the same brake mean effective pressure` },
    { k: "Bore × stroke", v: `${figure(eng.bore, "bore", 1, system)} × ${f(eng.stroke, "bore", 1)}`, basis: "derived",
      src: `the L2A's ${figure(R.boreIn * IN, "bore", 1, system)} × ${f(R.strokeIn * IN, "bore", 1)} (${R.geomSrc}) × ${eng.s.toFixed(4)}, the cube root of the displacement ratio` },
    { k: "Brake mean effective pressure", v: f(eng.bmep, "bmep", 2), basis: "derived", src: "the L2A's at its rating, kept at every size: twice the power over the displacement and the shaft speed" },
    { k: "Compression ratio", v: `${R.cr}:1`, basis: "source", src: R.crSrc },
    { k: "Firing order", v: R.firing.join("-"), basis: "source", src: `${R.firingSrc}: a cylinder fires every ${eng.interval}° of crank, ${R.sparkBTC}° before its top centre` },
    { k: "Torque at the rating", v: f(eng.torque, "Q", 0), basis: "derived", src: "rated power over the shaft's angular speed" },
    { k: "Mean piston speed", v: f(eng.Sp, "V", 2), basis: "derived", src: `twice the stroke times the shaft speed; the L2A's at ${rpmText(R.ratedRpm)} rpm is ${f(2 * R.strokeIn * IN * (R.ratedRpm / 60), "V", 2)}` },
    { k: "Cruise power", v: f(Pc, "pow", 1), basis: "sized", src: `the sizer's level-flight power at ${f(V0, "V", 1)} and ${altC}: ${pct(frac)} of rated` },
    { k: "Full-throttle power at the cruise altitude", v: f(Pavail, "pow", 1), basis: "derived",
      src: `rated × ${lapse.toFixed(4)}, the sizer's lapse (${LOFTIN}): ${perf.margin >= 0 ? `${pct(perf.margin)} to spare over` : `${pct(-perf.margin)} short of`} the cruise power` },
    { k: "Fuel flow in cruise", v: `${f(wf, "wf", 1)} · ${f(volFlow, "volh", 1)}`, basis: "derived", src: `the sizer's ${f(sfc, "psfc", psfcDp)} × the cruise power; fuel at the sizer's density` },
    { k: "Brake efficiency in cruise", v: pct(etaB), basis: "derived", src: `the shaft power over the fuel's, the fuel's lower heating value ${(T.lhv / 1e6).toFixed(1)} MJ/kg (${T.lhvSrc})` },
    { k: "Ideal cycle · fuel-air cycle · best real", v: `${pct(otto)} · ${pct(T.fuelAir)} · ${pct(best)}`, basis: "source",
      src: `at ${R.cr}:1: ${T.ottoSrc}; ${T.fuelAirSrc}; ${T.realSrc}${perf.aboveBest ? ". The sizer's fuel use asks more than the best real engine's indicated efficiency" : ""}` },
    { k: "Heat out in cruise", v: f(perf.heat, "pow", 1), basis: "derived", src: `the fuel's power ${f(fuelPower, "pow", 1)} less the shaft power: to the exhaust, the cooling air and the oil (not split)` },
    ...tableCheck.map((c) => ({ k: `Check: Lycoming's ${c.name}, ${f(c.hp * HP, "pow", 1)}`, v: `${f((c.sizerGph * GAL) / 3600, "volh", 2)} vs ${f((c.gph * GAL) / 3600, "volh", 2)}`, basis: "derived",
      src: `the sizer's fuel use at that power against Lycoming's (${R.tableSrc}, at ${rpmText(c.rpm)} rpm): ${signed(c.gap)}` })),
    { k: "Engine mass (sizer)", v: f(masses.engine, "mass", 0), basis: "sized",
      src: `the sizer's weight per rated power; at the L2A's ${f(R.ratedHp * HP, "pow", 1)} it gives ${f(weightAt * LB, "mass", 0)}, ${signed(weightCheck.vsTc)} on the dry ${f(R.dryLb * LB, "mass", 0)} (${R.drySrc}), ${signed(weightCheck.vsManual)} on the manual's ${f(R.dryLbManual * LB, "mass", 0)} (${R.dryManualSrc})` },
    { k: "Propeller", v: `${prop.blades} × ${f(D, "L", 0)}`, basis: "sized", src: `the sizer's blades and diameter at ${rpmText(prop.rpm)} rpm: tip Mach ${prop.MtipStatic.toFixed(3)} standing at sea level` },
    { k: "Ideal propeller efficiency", v: pct(prop.etaIdeal), basis: "derived", src: `momentum theory for the cruise thrust ${f(Tprop, "F", 3)} through the sizer's disc (the sizer assumes ${pct(p.etaCruise, 0)})` },
  ];
  const notes = [
    `The engine is the 172S's Lycoming IO-360-L2A (${TC3A12}) scaled to the sizer's power: its displacement at the L2A's brake mean effective pressure at its ${f(R.ratedHp * HP, "pow", 1)}, ${rpmText(R.ratedRpm)} rpm rating (the same as at its ${f(R.normalHp * HP, "pow", 1)}, ${rpmText(R.normalRpm)} rpm normal rating, ${R.normalSrc}), bore and stroke in the L2A's ratio, four cylinders at every size.`,
    `The crankshaft turns at the sizer's propeller speed: the L2A drives its propeller directly. Cylinders are numbered front to rear, odd on the right seen from the rear (${R.sidesSrc.split(":")[0]}).`,
    `Efficiencies in cruise: the ideal constant-volume cycle at ${R.cr}:1; the fuel-air cycle read off Heywood's Fig. 5-9 as MIT's lecture shows it, ${T.fuelAir} at r = ${R.cr} on the stoichiometric curve (the figure's own marked point, r = 10, reads ${T.fuelAirCheck} the same way); 0.85 of that for the best real engine. The brake efficiency is the sizer's fuel use with avgas at ${(T.lhv / 1e6).toFixed(1)} MJ/kg. Between the best indicated and the brake efficiency lie friction, pumping and the mixture setting, not split here.`,
    `Power with altitude is the sizer's own lapse (${LOFTIN}, unsupercharged engine). Lycoming's altitude chart for the L2A (manual Fig. 3-25, p. 3-40) is not read here.`,
    `The check against Lycoming's operating table is at the L2A's ${f(R.normalHp * HP, "pow", 1)} normal rating, its two cruise settings (75 % and 65 %): the sizer's fuel use times those powers, at the sizer's fuel density.`,
    `Valve events are drawn at the dead centres: the L2A's valve timing is not in the sources used. The rod length, fin pitch, baffle shapes, exhaust routing, the stagger between the two banks and the camshaft's sense of turn are drawn. The engine is drawn to the L2A's length, width and height (${f(R.lengthMm / 1e3, "L", 0)} × ${f(R.widthMm / 1e3, "L", 0)} × ${f(R.heightMm / 1e3, "L", 0)}, ${R.dimSrc}) scaled with the bore.`,
    `The propeller, its speed and efficiency are the sizer's. The cruise slipstream is momentum theory's; the cruise speed of a fixed-pitch propeller is not modelled, so its tip Mach is given at the rated speed.`,
    "Analysis only: nothing in the sizing reads this view.",
  ];
  const u = (k) => unitOf(k, system);
  const ui = {
    kicker: "Engine · four-cylinder opposed piston",
    sceneLabel: "The sized piston engine in 3D, cylinder by cylinder",
    headline: `${R.maker} ${R.model} class · ${f(eng.P, "pow", 1)} at ${rpmText(eng.rpm)} rpm · ${f(eng.Vd, "vol", 3)} · ${prop.blades}-blade propeller`,
    views: TURBOFAN_CHOICES.view,
    factsCaption: "The engine at its rating and in cruise, and where each figure comes from.",
    swatches: { title: "Charge in each cylinder", items: STROKES.map((s) => ({ name: s.name, light: s.light, dark: s.dark })) },
    stations: { caption: "The four strokes, each cylinder's crank angle from its own firing top centre. Valve events are drawn at the dead centres.",
      heads: ["Stroke", "Crank angle", "Piston", "Intake valve", "Exhaust valve", "What happens"],
      rows: STROKES.map((s) => ({ id: s.id, name: s.name, hex: s.light, hexDark: s.dark, cells: [rng(s.from), s.piston, s.inlet, s.exhaust], note: s.note })) },
    components: { caption: `The cylinders, in firing order ${R.firing.join("-")}: crank angles from cylinder 1's firing top centre, over the two turns of one cycle.`,
      heads: ["Cylinder", "Side", "Fires at", "Spark", `Bore (${u("bore")})`, `Stroke (${u("bore")})`, `Swept (${u("vol")})`, "Strokes"],
      rows: cylRows },
    chart: altChart(chartData, system),
  };
  return { ready: true, type, kind: "piston", scene: "piston", system, ref: R, eng, cyls, perf, prop, masses, tableCheck, weightCheck,
    chartData, fp, parts, facts, notes, ui, title: PISTON_TITLE, whatIf: false };
}
