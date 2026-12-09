/* =====================================================================
   EVTOL POWERTRAIN — the plan (pure: no React, no DOM)
   =====================================================================
   The sized powertrain as the Build eVTOL tab draws it, from the pack to
   each rotor: the switching and protection at the pack, one DC feeder to
   each motor's inverter, the inverter, the motor, its gearbox when it has
   one, and the liquid loop that carries their heat away. Every number,
   sentence, path and colour the panel shows is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result, read through pwr() from POWER_FIELDS
     source    a published value, named beside it
     derived   worked out here from those two, the formula beside it
     drawn     sized by nothing: the cable route, the shapes, the layout

   THE FEEDERS ARE SIZED THE WAY NASA'S POWER-SYSTEM FRAMEWORK SIZES THEM.
   Sadey, Csank, Hanlon & Jansen (AIAA 2018-4616, NTRS 20180005332, p. 3)
   "procure the most weight-optimal cable satisfying ampacity and voltage
   drop requirements" from their Table 3 (2 kV copper marine cable, after
   IPCEA P-43-457), counting for DC "the voltage drop incurred on both
   lines (a double voltage drop)"; on p. 6 "the parallel cable limit was
   set to 4 parallel cables and the voltage drop tolerance equal to three
   percent". Thomas et al. (AIAA 2020-3564, Table 2) size an eVTOL
   quadrotor's cables by the same rule. Here:
     current  the motor's continuous rating (sized) ÷ the motor and
              inverter efficiencies (Thomas Table 2: 0.96, 0.95) ÷ the bus
              voltage the reader picks;
     length   the drawn route from the pack to the rotor hub, doubled for
              the return conductor (Aretskin-Hariton et al., AIAA 2020-0014,
              p. 5: "Return cables required for DC power distribution were
              incorporated by doubling the connection length").
   The reader can tighten the drop to the 2 % FAA AC 43.13-1B (par. 11-66 b)
   asks of main power wires, and lower the parallel limit.

   ANALYSIS ONLY. Nothing in the sizing reads this. The sizing books its
   electrical group as a fraction of MTOW (engine/weights.js electricalFrac,
   calibrated to NASA Table 12's systems total); the plan sets the feeders
   it sizes beside that figure and changes neither.

   F-13 (open). The sizer's pack carries the rotors' shaft power divided by
   the figure of merit only, with no motor or inverter efficiency between
   them. A feeder carries the inverter's input, so this view does divide by
   those efficiencies, and says so; the caveat stands above the panel.
   ===================================================================== */
import { PACK_CELL } from "../../engine/battery-thermal.js";
import { CONFIGURATIONS } from "../../engine/configuration.js";
import { convertDisplay } from "../../lib/units.js";
import { buildPlan, sectionAt } from "../evtol-build/build-plan.js";
import { F13_CAVEAT, PACK_LAYOUTS } from "../evtol-pack/pack-plan.js";

export { F13_CAVEAT };
export const POWER_TITLE = "Powertrain — from the pack to every rotor, wired and cooled at the sized ratings";

/* The only sizing-result fields the powertrain view reads itself (the
   build lab's plan, which places the pack and the rotors, reads its own). */
export const POWER_FIELDS = Object.freeze([
  "r2Converged", "Nseries", "Npar", "PackV", "PmotInstalledKW", "cruiseRatingKW", "motorTorqueNm",
  "nPropHover", "weightGroups", "Phov", "Pheat", "emergencyPackKWh",
]);
export function pwr(SR, k) {
  if (!POWER_FIELDS.includes(k)) throw new Error(`powertrain view: sizing field "${k}" is not in POWER_FIELDS`);
  return SR?.[k];
}

const LB = 0.45359237, FT = 0.3048;
/* Sadey et al. 2018, Table 3 ("Weight, Impedance, and Estimated Cable
   Ampacities"): size, weight lb/1000 ft, 60 Hz AC resistance Ω/1000 ft
   (taken as the DC value, as the paper does), DC current A. The paper's
   sizes above 4/0 are in MCM (thousand circular mils). The 646 MCM row is
   left out: its figures run past the page in the copy read. */
export const CABLE_SOURCE = "Sadey, Csank, Hanlon & Jansen, AIAA 2018-4616, Table 3 (2 kV copper marine cable, after IPCEA P-43-457)";
export const CABLE_TABLE = Object.freeze([
  ["18 AWG", 32, 7.1986, 17], ["16 AWG", 34, 4.5132, 25], ["14 AWG", 44, 2.8454, 40], ["12 AWG", 53, 1.7873, 48],
  ["10 AWG", 68, 1.1281, 62], ["8 AWG", 96, 0.6931, 77], ["6 AWG", 130, 0.4350, 103], ["4 AWG", 210, 0.2942, 137],
  ["2 AWG", 314, 0.1799, 181], ["1 AWG", 393, 0.1438, 208], ["1/0 AWG", 485, 0.1150, 243], ["2/0 AWG", 596, 0.0922, 281],
  ["3/0 AWG", 709, 0.0737, 321], ["4/0 AWG", 836, 0.0590, 376], ["262 MCM", 1015, 0.0494, 436], ["313 MCM", 1178, 0.0413, 487],
  ["373 MCM", 1400, 0.0347, 553], ["444 MCM", 1654, 0.0302, 630], ["535 MCM", 2005, 0.0258, 709],
].map(([size, lbKft, ohmKft, amps], rank) => Object.freeze({
  size, rank, lbKft, ohmKft, amps, kgM: (lbKft * LB) / (1000 * FT), ohmM: ohmKft / (1000 * FT),
})));
/* The conductor alone: its area in circular mils (FAA AC 43.13-1B CHG 1,
   Table 11-9, "Nominal conductor area"; an MCM size is its own area in
   thousands) times annealed copper's density, 8.89 g/cm³ (the
   International Annealed Copper Standard). What the cable weighs beyond it
   is insulation and jacket. */
export const COPPER_CMIL = Object.freeze({
  "18 AWG": 1900, "16 AWG": 2426, "14 AWG": 3831, "12 AWG": 5874, "10 AWG": 9354, "8 AWG": 16983, "6 AWG": 26818,
  "4 AWG": 42615, "2 AWG": 66500, "1 AWG": 81700, "1/0 AWG": 104500, "2/0 AWG": 133000, "3/0 AWG": 166500, "4/0 AWG": 210900,
  "262 MCM": 262000, "313 MCM": 313000, "373 MCM": 373000, "444 MCM": 444000, "535 MCM": 535000,
});
const CMIL_M2 = (Math.PI / 4) * (25.4e-6) ** 2, CU_KG_M3 = 8890;
export const copperKgM = (size) => COPPER_CMIL[size] * CMIL_M2 * CU_KG_M3;

/* The rule and the efficiencies, as published. */
export const RULE = Object.freeze({ nMax: 4, dropPct: 3 });
export const EFF = Object.freeze({ motor: 0.96, inverter: 0.95,
  source: "Thomas et al., AIAA 2020-3564, Table 2 (electric machine 0.96, power electronics 0.95)" });
/* Hendricks et al., AIAA 2020-3176, pp. 9 and 11: the loop "first cools
   the battery pack, as it has the lowest temperature limit, nominally at
   50 °C. From there, the flow splits into 4 parallel lines, which run
   through each inverter and its corresponding motor", lumped with "a
   temperature limit of 90 °C"; "coolant in the system limited to a
   maximum temperature of 150 °C"; the heat leaves through an air-coolant
   cross-flow heat exchanger with a puller fan and nozzle; a reservoir and
   a pump close the loop. Their quadrotor has four lines; here there is one
   per motor. */
export const LOOP = Object.freeze({ packC: 50, driveC: 90, coolantC: 150,
  source: "Hendricks et al., AIAA 2020-3176, pp. 9, 11" });

/* What the reader may change, and the choices offered. */
export const POWER_SETTINGS = Object.freeze({ voltage: "cutoff", dropPct: 3, nMax: 4 });
export const POWER_CHOICES = Object.freeze({
  voltage: [["cutoff", "end of discharge"], ["nominal", "nominal"], ["charged", "fully charged"]],
  dropPct: [3, 2], nMax: [1, 2, 3, 4],
});

const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/* A figure in the page's system: SI as worked, the other through the unit table (src/lib/units.js). */
function shown(v, dp, unit, system) {
  if (v == null || !isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}

/* NASA's rule: of every size in the table and every count up to the
   limit, the lightest set that carries the current within its ampacity and
   loses no more than the allowed share of the bus voltage over the run
   there and back. A tie goes to fewer conductors. null: none does. */
export function pickCable(I, runM, V, dropPct = RULE.dropPct, nMax = RULE.nMax) {
  let best = null;
  for (let n = 1; n <= nMax; n++) {
    for (const c of CABLE_TABLE) {
      const dropV = (I * c.ohmM * runM) / n;
      if (c.amps * n < I || dropV > (dropPct / 100) * V) continue;
      const kg = n * c.kgM * runM;
      if (!best || kg < best.kg - 1e-12) best = { ...c, n, dropV, dropPct: (100 * dropV) / V, kg, cuKg: n * copperKgM(c.size) * runM, ampsN: c.amps * n };
    }
  }
  return best;
}

/* The drawn route: from the pack's centre along the floor to the hub's
   station, out along the arm or wing to the hub, then up to it. */
export const routeM = (pack, b) => Math.abs(b.x - pack.x) + Math.abs(b.y - pack.y) + Math.abs(b.z - pack.z);

export function powerPlan(params, SR, settings = POWER_SETTINGS, system = "SI") {
  const st = { ...POWER_SETTINGS, ...settings };
  const key = params?.configType;
  const layout = (CONFIGURATIONS[key]?.label ?? String(key ?? "this layout")).split(" —")[0];
  if (!PACK_LAYOUTS.includes(key))
    return { ready: false, kind: "not-yet", layout, text: `The powertrain view wires the six eVTOL layouts; ${layout} is not one of them yet.` };
  if (!pwr(SR, "r2Converged"))
    return { ready: false, kind: "not-converged", layout, text: "The sizing has not converged, so there is no powertrain to wire. Change the inputs until it converges." };
  if (pwr(SR, "emergencyPackKWh") != null)
    return { ready: false, kind: "turboelectric", layout, text: "This design is turboelectric: the generator, not the pack, feeds the motors in flight, and the view wires a battery-electric bus only." };
  const Ns = pwr(SR, "Nseries"), Prate = pwr(SR, "PmotInstalledKW"), wg = pwr(SR, "weightGroups") || {};
  if (!(Number.isInteger(Ns) && Ns > 0) || !(Prate > 0))
    return { ready: false, kind: "no-rating", layout, text: "The sizing gave no cell count in series or no motor rating, so there is nothing to size a feeder for." };
  const bp = buildPlan(params, SR);
  if (!bp.ready) return { ready: false, kind: "no-build", layout, text: bp.text };

  const f = (v, dp, unit) => shown(v, dp, unit, system);
  const C = PACK_CELL;
  const Vs = { cutoff: Ns * C.vMin, nominal: Ns * C.vNom, charged: Ns * C.vMax };
  const V = Vs[st.voltage] ?? Vs.cutoff, eta = EFF.motor * EFF.inverter;
  const pack = bp.pack, rotors = bp.geo.bodies.filter((b) => b.kind === "rotor"), pusher = bp.geo.bodies.find((b) => b.kind === "pusher");
  if (!rotors.length) return { ready: false, kind: "no-build", layout, text: "The build draws no lift rotor, so there is nothing to wire." };
  const Pcruise = pwr(SR, "cruiseRatingKW");
  const nLift = rotors.length, nProp = pwr(SR, "nPropHover");
  const motorKg = (wg.motors ?? 0) / nLift, invKg = (wg.inverters ?? 0) / nLift, geared = (wg.driveSys ?? 0) > 0;

  /* One feeder per motor. */
  const feed = (b, kind, PkW) => {
    const lenM = routeM(pack, b), runM = 2 * lenM, PdcKW = PkW / eta, I = (PdcKW * 1000) / V;
    const pick = pickCable(I, runM, V, st.dropPct, st.nMax);
    return { label: String(b.label), kind, x: b.x, y: b.y, z: b.z, r: b.radius ?? 0, lenM, runM, PkW, PdcKW, I, pick,
      motorLossKW: PkW / EFF.motor - PkW, invLossKW: PdcKW - PkW / EFF.motor };
  };
  const feeders = [...rotors.map((b) => feed(b, "lift", Prate)), ...(pusher && Pcruise > 0 ? [feed(pusher, "cruise", Pcruise)] : [])];

  /* Mirror twins share a route length and a rating, so they share a row. */
  const groups = [];
  for (const fd of feeders) {
    const g = groups.find((x) => x.kind === fd.kind && Math.abs(x.lenM - fd.lenM) < 0.005 && x.PkW === fd.PkW);
    if (g) g.members.push(fd); else groups.push({ kind: fd.kind, lenM: fd.lenM, PkW: fd.PkW, members: [fd] });
  }
  groups.forEach((g, i) => { g.key = `g${i}`; g.f = g.members[0]; g.count = g.members.length; g.names = g.members.map((m) => m.label).join(", "); });

  const ok = feeders.every((fd) => fd.pick);
  const sum = (k) => feeders.reduce((a, fd) => a + (fd.pick ? fd.pick[k] : 0), 0);
  const cableKg = sum("kg"), cuKg = sum("cuKg"), elecKg = wg.electrical ?? null;
  const lift = feeders.filter((fd) => fd.kind === "lift");
  const IhovPack = ((pwr(SR, "Phov") / eta) * 1000) / V, IsumRate = (feeders.reduce((a, fd) => a + fd.PdcKW, 0) * 1000) / V;
  const branchKW = (fd) => fd.motorLossKW + fd.invLossKW;
  const packHeatKW = (pwr(SR, "Pheat") ?? 0) / 1000;
  const loopKW = packHeatKW + lift.reduce((a, fd) => a + branchKW(fd), 0);

  /* ── the single-line diagram, one row per group ── */
  const ROW = 46, TOP = 70, W = 1000;
  const H = Math.max(TOP + groups.length * ROW + 14, TOP + 104);   // room for the pack and its negative side when there are few rows
  const busX = 420, busY0 = TOP - 10, busY1 = Math.max(TOP + (groups.length - 1) * ROW + 10, TOP + 30);
  const rank = (p) => (p ? p.rank + p.n * 2 : 0);
  const maxRank = Math.max(1, ...groups.map((g) => rank(g.f.pick)));
  const lineW = (p) => (p ? 1.5 + (4.5 * rank(p)) / maxRank : 1.5);
  const dur = (I) => `${Math.min(3, Math.max(0.35, 60 / Math.max(1, I))).toFixed(2)}s`;
  const sld = {
    W, H, busX, busY0, busY1,
    pack: { x: 14, y: TOP - 30, w: 156, h: 100, title: `${Ns}S ${pwr(SR, "Npar")}P`, sub: `${fixed(V, 0)} V`, mode: POWER_CHOICES.voltage.find(([k]) => k === st.voltage)[1] },
    parts: [
      { key: "mainPos", x: 196, label: "main +", note: "contactor" },
      { key: "pre", x: 262, label: "precharge", note: "contactor" },
      { key: "mainNeg", x: 196, label: "main −", note: "contactor", below: true },
      { key: "fuse", x: 336, label: "fuse +", note: "disconnect" },
    ],
    trunkY: TOP + 10, trunkDur: dur(IhovPack / Math.max(1, feeders.length)),
    rows: groups.map((g, i) => {
      const y = TOP + i * ROW, p = g.f.pick;
      return { key: g.key, y, kind: g.kind, count: g.count, names: g.names, width: lineW(p), dur: dur(g.f.I), ok: !!p,
        cable: p ? `${p.n > 1 ? `${p.n} × ` : ""}${p.size}` : "none in the table",
        cableNote: `${f(g.f.lenM, 1, "m")} route · ${fixed(g.f.I, 0)} A`,
        inv: `${fixed(EFF.inverter * 100, 0)} %`, motor: f(g.PkW, 1, "kW"),
        drive: g.kind === "lift" ? (geared ? "gearbox" : "direct") : "pusher" };
    }),
  };

  /* ── the harness, seen from above (metres; x aft, y to starboard) ── */
  const fus = bp.fuselage;
  const xs = Array.from({ length: 25 }, (_, i) => fus.x0 + ((fus.x1 - fus.x0) * i) / 24);
  const half = xs.map((x) => sectionAt(fus, x).w / 2);
  const pts = [...xs.map((x, i) => [x, -half[i]]), ...xs.map((x, i) => [x, half[i]]).reverse()];
  const allX = [...xs, ...feeders.map((fd) => fd.x - fd.r), ...feeders.map((fd) => fd.x + fd.r)];
  const allY = [...feeders.map((fd) => fd.y - fd.r), ...feeders.map((fd) => fd.y + fd.r), ...half, ...half.map((h) => -h)];
  const x0 = Math.min(...allX) - 0.5, x1 = Math.max(...allX) + 0.5, y0 = Math.min(...allY) - 0.5, y1 = Math.max(...allY) + 0.5;
  const MW = 1000, sc = MW / (x1 - x0), MH = Math.round((y1 - y0) * sc);
  const X = (x) => +((x - x0) * sc).toFixed(1), Y = (y) => +((y - y0) * sc).toFixed(1);
  const map = {
    W: MW, H: MH,
    body: pts.map(([x, y], i) => `${i ? "L" : "M"}${X(x)} ${Y(y)}`).join(" ") + " Z",
    pack: { x: X(pack.x - pack.l / 2), y: Y(-pack.w / 2), w: +(pack.l * sc).toFixed(1), h: +(pack.w * sc).toFixed(1) },
    discs: feeders.map((fd, i) => ({ key: `d${i}`, cx: X(fd.x), cy: Y(fd.y), r: +(fd.r * sc).toFixed(1), label: fd.label,
      group: groups.find((g) => g.members.includes(fd)).key })),
    runs: feeders.map((fd, i) => ({ key: `r${i}`, group: groups.find((g) => g.members.includes(fd)).key,
      d: `M${X(pack.x)} ${Y(pack.y)} L${X(fd.x)} ${Y(pack.y)} L${X(fd.x)} ${Y(fd.y)}`, width: lineW(fd.pick) })),
  };

  /* ── the coolant loop (Hendricks): pump → pack → n lines → exchanger → reservoir ── */
  const nL = feeders.length, LW = 640, LH = Math.max(96 + nL * 22, 200);
  const loop = {
    W: LW, H: LH,
    pack: { x: 56, y: LH / 2 - 52, w: 120, h: 84, heat: f(packHeatKW, 1, "kW"), limit: `${LOOP.packC} °C` },
    split: { x: 196 }, join: { x: 488 },
    lines: feeders.map((fd, i) => ({ key: `l${i}`, y: LH / 2 - 10 - (nL - 1) * 11 + i * 22, label: fd.label, heat: f(branchKW(fd), 2, "kW"), kind: fd.kind })),
    hx: { x: 512, y: LH / 2 - 52, w: 118, h: 84, heat: f(loopKW, 1, "kW") },
    pump: { x: 26, y: LH - 24 }, reservoir: { x: 571, y: LH - 24 },
    limits: `pack ${LOOP.packC} °C · each inverter and motor ${LOOP.driveC} °C · coolant ${LOOP.coolantC} °C`,
  };

  /* ── the table: one row per group ── */
  const table = {
    head: ["Feeders", "Route, one way", "Motor rating", "Current", "Cable (NASA rule)", "Drop", "Mass each", "Copper each", "Heat at rating"],
    rows: groups.map((g) => {
      const fd = g.f, p = fd.pick;
      return { key: g.key, kind: g.kind, cells: [
        `${g.names}${g.count > 1 ? ` (${g.count})` : ""}`, f(fd.lenM, 2, "m"), f(fd.PkW, 1, "kW"), `${fixed(fd.I, 1)} A`,
        p ? `${p.n} × ${p.size}` : "none within the rule",
        p ? `${fixed(p.dropV, 2)} V (${fixed(p.dropPct, 2)} %)` : "—",
        p ? f(p.kg, 2, "kg") : "—", p ? f(p.cuKg, 2, "kg") : "—", f(branchKW(fd), 2, "kW")] };
    }),
    total: ["All feeders", "", "", `${fixed(IsumRate, 0)} A`, `${feeders.length} feeders`, "", ok ? f(cableKg, 1, "kg") : "—", ok ? f(cuKg, 1, "kg") : "—", ""],
  };

  /* ── the figures beside it, each with its basis ── */
  const facts = [];
  const fact = (key, label, value, how, basis) => facts.push({ key, label, value, how, basis });
  fact("V", "Bus voltage: end of discharge / nominal / charged", `${fixed(Vs.cutoff, 1)} / ${fixed(Vs.nominal, 1)} / ${fixed(Vs.charged, 1)} V`,
    `${Ns} cells in series × the cell's ${fixed(C.vMin, 1)} / ${fixed(C.vNom, 1)} / ${fixed(C.vMax, 1)} V (${C.name} datasheet); the sizer's PackV is ${fixed(pwr(SR, "PackV"), 0)} V`, "derived");
  fact("rate", "Lift motor, continuous rating", f(Prate, 2, "kW"), "the sizer's PmotInstalledKW, the largest of its sizing conditions", "sized");
  if (pusher) fact("cruise", "Cruise motor, continuous rating", Pcruise > 0 ? f(Pcruise, 2, "kW") : "—",
    Pcruise > 0 ? "the sizer's cruiseRatingKW, its share of cruise power ÷ the cruise duty limit (0.80 unless set)" : "the sizing gives no cruise-motor rating here, so its feeder is not sized", "sized");
  fact("tau", "Lift motor, continuous torque", f(pwr(SR, "motorTorqueNm"), 1, "N·m"), "the sizer's motorTorqueNm, rating ÷ motor speed", "sized");
  fact("motorKg", "Each lift motor / inverter", `${f(motorKg, 1, "kg")} / ${f(invKg, 1, "kg")}`, "the sizer's motors and inverters groups ÷ the lift motors drawn", "sized");
  fact("drive", "Drive", geared ? `gearbox and shaft, ${f(wg.driveSys, 1, "kg")} in all` : "direct: no gearbox",
    geared ? "the sizer's driveSys (NDARC AFDD00, per drive train)" : "the sizer's default gear ratio 1, as NASA's tiltwing", "sized");
  fact("eta", "Motor × inverter efficiency", `${fixed(EFF.motor, 2)} × ${fixed(EFF.inverter, 2)} = ${fixed(eta, 3)}`, EFF.source, "source");
  fact("rule", "Feeder rule: the lightest set within its ampacity and the drop there and back", `${st.dropPct} % drop, ≤ ${st.nMax} cables in parallel`,
    st.dropPct === RULE.dropPct && st.nMax === RULE.nMax ? "Sadey et al. 2018 pp. 3, 6; Thomas et al. 2020 Table 2"
      : `the reader's setting; NASA's is ${RULE.dropPct} % and ${RULE.nMax} (Sadey et al. 2018 p. 6)${st.dropPct === 2 ? "; 2 % is FAA AC 43.13-1B par. 11-66 b for main power wires" : ""}`, "source");
  fact("route", "Route, one way", "pack → floor → arm → hub", "no harness route is sized: along the floor from the pack's centre, out along the arm or wing, up to the hub; the return conductor doubles it", "drawn");
  fact("Ihov", "Pack current in hover, through the efficiencies", `${fixed(IhovPack, 0)} A`, `the sizer's Phov ${f(pwr(SR, "Phov"), 1, "kW")} ÷ ${fixed(eta, 3)} ÷ ${fixed(V, 1)} V (F-13)`, "derived");
  fact("cable", "All feeders: cable / copper alone", ok ? `${f(cableKg, 1, "kg")} / ${f(cuKg, 1, "kg")}` : "—",
    `Sadey Table 3 weights; copper: AC 43.13-1B Table 11-9 area × 8.89 g/cm³`, "derived");
  fact("elec", "The sizer's whole electrical group", elecKg != null ? f(elecKg, 1, "kg") : "—", "the sizer's weightGroups.electrical, a fraction of MTOW calibrated to NASA Table 12", "sized");
  fact("loop", "Heat into the loop: pack in hover + lift motors and inverters at their rating", f(loopKW, 1, "kW"),
    `the sizer's Pheat ${f(packHeatKW, 1, "kW")} + ${lift.length} × ${f(branchKW(lift[0]), 2, "kW")}: each motor loses rating ÷ ${fixed(EFF.motor, 2)} − rating, its inverter input − rating ÷ ${fixed(EFF.motor, 2)}`, "derived");

  const headline = ok
    ? `${feeders.length} feeders at ${fixed(V, 0)} V weigh ${f(cableKg, 1, "kg")} with NASA's cable table (copper alone ${f(cuKg, 1, "kg")}); the sizing books ${elecKg != null ? f(elecKg, 1, "kg") : "—"} for its whole electrical group.`
    : `At ${fixed(V, 0)} V, with a ${st.dropPct} % drop and up to ${st.nMax} cables in parallel, no cable in NASA's table carries every feeder: loosen the rule or raise the voltage.`;
  const notes = [
    `Protection at the pack as NASA's X-57 built it: positive and negative main contactors with a smaller precharge contactor, then a manual disconnect with an inline fuse (Clarke et al., ICAS 2024). No rating is chosen here: X-57's 200 A fuse was slightly undersized for flight loads, yet the largest that still limited arc flash for the ground crew.`,
    `The cable weights are 2 kV marine cable (${CABLE_SOURCE}); lighter aerospace cable exists, so the copper-alone figure is shown beside them as a floor.`,
    ...(nProp !== nLift ? [`The sizing counts ${nProp} lift rotors and the build draws ${nLift}; each drawn rotor gets a feeder.`] : []),
    ...(pusher && !(Pcruise > 0) ? ["The cruise pusher has no sized rating here, so it has no feeder."] : []),
    "Analysis only: nothing in the sizing reads these feeders, and the sizing is unchanged.",
  ];
  return { ready: true, layout, system, settings: st, V, Vs, feeders, groups, ok, cableKg, cuKg, elecKg, loopKW, packHeatKW,
    headline, sld, map, loop, table, facts, notes, title: POWER_TITLE, f13: F13_CAVEAT, cableSource: CABLE_SOURCE, loopSource: LOOP.source };
}
