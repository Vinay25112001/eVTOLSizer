/* =====================================================================
   DRONE POWER PATH — the plan (pure: no React, no DOM)
   =====================================================================
   The sized drone's electrical path as the Build tab draws it, from the
   cells to the propeller: the pack, the power module the design picked
   (Build, the ESC step), the bus, one speed controller per motor (its six switches
   and the leads it ships with), the motor, and the propeller it turns.
   Every number, sentence and colour the panel shows is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result (sizing.js), read through droneSized()
     source    a published value: a catalogue entry, a datasheet, NBS Handbook 100
     derived   worked out here from those two, the formula beside it
     assumed   a choice this view makes where nothing is published
     drawn     sized by nothing: the shapes and the layout

   TWO OPERATING POINTS. Hover is the sizer's own hover point. The thrust
   ceiling is the point the thrust-to-weight check is made at (N-195,
   CHG-077): the propeller at the sizer's ceiling speed, worked through
   the SAME motor and ESC models the sizer uses (motorPointFromShaftPower,
   escPoint), so its duty is 1 when the pack voltage binds.

   THE LEADS (NBS Handbook 100, Copper Wire Tables, 1966):
     resistivity of standard annealed copper 0.017 241 ohm·mm²/m at 20 °C
     (p. 3, the International Annealed Copper Standard of 1913) and its
     temperature coefficient 0.003 93 per °C at 20 °C (pp. 3-4);
     the AWG diameters: No. 0000 is 0.4600 in, No. 36 is 0.0050 in, and
     the 38 sizes between them are a geometric progression (p. 6), so
     d(n) = 0.0050 in × 92^((36 − n)/39).
   A lead is computed only where its vendor publishes both its gauge and
   its length; everywhere else the panel says the lead is not published.
   Stranded silicone wire is taken at its gauge's area (HB100 p. 6: the
   sizes of stranded conductors are given by their total cross section).

   THE SWITCHING (Microchip AN885, Brushless DC (BLDC) Motor Fundamentals,
   DS00885A, 2003): at each step one winding is driven positive, one
   negative and the third is not energised (p. 5); six steps of 60
   electrical degrees make one electrical cycle, and a mechanical
   revolution is as many electrical cycles as the rotor has pole pairs
   (p. 8); the upper switch can stay on for the whole step while the lower
   one is pulse-width modulated at the duty (p. 8); and the PWM frequency
   should be at least ten times the motor's highest frequency (p. 8, a
   rule of thumb). Each motor lead therefore carries the motor current for
   two thirds of every cycle (+120°, −120°) and none for the rest: its RMS
   is the motor current × √(2/3).

   THE PACK UNDER LOAD AND THE POWER MODULE (CHG-080, N-196, N-197). Since
   CHG-080 the sizer itself runs both points at the pack's loaded voltage
   (the cells' published DC resistance, battery.js) and books the power
   module the design picked, holding it to its published limits. The view
   reads those as sized: the voltage, the pack current, the sag and the
   module's verdicts are the sizer's, not the view's.

   ANALYSIS ONLY. Nothing in the sizing reads this. The sizer books no lead
   resistance; the plan shows what the published leads would add beside the
   sized figures and changes none of them.
   ===================================================================== */
import { staticShaftPowerW, staticThrustN } from "../rotor.js";
import { motorConstants, motorPointFromShaftPower, limitStatus } from "../motor.js";
import { escPoint, escLimitStatus } from "../esc.js";
import { convertDisplay, convertText } from "../../../lib/units.js";

export const POWER_PATH_TITLE = "Power path — from the cells to the propeller, at the sized hover and at the thrust ceiling";
export const POWER_PATH_CAVEAT = "Analysis only. The sizer runs every rotor at the pack's loaded voltage and books the "
  + "power module the design picked, but it books no lead resistance. This view adds what the published leads would lose "
  + "beside the sized figures, and changes none of them.";

/* The only fields of the sized design this view reads. */
export const POWER_PATH_FIELDS = Object.freeze({
  result: ["status", "rotors", "hover", "thrustToWeight", "packDischarge", "powerModule", "rho"],
  selection: ["propeller", "motor", "esc", "powerModule", "battery", "packVoltageV", "packCells"],
  declared: ["avionicsPowerW"],
  built: ["cell"],
});
export function droneSized(design, part, key) {
  if (!POWER_PATH_FIELDS[part]?.includes(key)) throw new Error(`power path: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

/* NBS Handbook 100 (1966). */
export const COPPER = Object.freeze({
  rho20: 0.017241, alpha20: 0.00393, d0000In: 0.46, d36In: 0.005,
  source: "NBS Handbook 100, Copper Wire Tables (1966): standard annealed copper's resistivity and its temperature coefficient (pp. 3-4), the AWG law (p. 6)",
});
export const awgDiameterMm = (n) => 25.4 * COPPER.d36In * 92 ** ((36 - n) / 39);
export function conductorOhm(awg, lengthMm, tempC) {
  const d = awgDiameterMm(awg), area = (Math.PI / 4) * d * d;
  return COPPER.rho20 * (1 + COPPER.alpha20 * (tempC - 20)) * (lengthMm / 1000) / area;
}
export const SIX_STEP_RMS = Math.sqrt(2 / 3);
export const AN885 = Object.freeze({
  pwmTimes: 10,
  source: "Microchip AN885 (DS00885A, 2003) pp. 5, 8",
  /* One electrical cycle: which terminal is driven + and which − (the third is off). */
  steps: Object.freeze([["A", "B"], ["A", "C"], ["B", "C"], ["B", "A"], ["C", "A"], ["C", "B"]]),
});

/* Leads a vendor publishes with both a gauge and a length. Each quote is
   the vendor's own words as the catalogue records them (the gate holds
   every quote to its catalogue field, word for word). */
export const PUBLISHED_LEADS = Object.freeze({
  "HW-XROTOR-PRO-40A": Object.freeze({ quote: "Input wires Red/Black 16AWG 500mm; output wires Black 16AWG 75mm x3",
    input: { awg: 16, lengthMm: 500 }, phase: { awg: 16, lengthMm: 75 } }),
  "HW-XROTOR-MICRO-40A-4IN1": Object.freeze({ quote: "Input Red/Black 14AWG 100mm; XT60 plug enclosed with package; motor outputs are solder tabs (no wires)",
    input: { awg: 14, lengthMm: 100 }, phase: null }),
});

export const POWER_PATH_CHOICES = Object.freeze({
  point: Object.freeze([["hover", "Hover (sized)"], ["ceiling", "Thrust ceiling"]]),
  tempC: Object.freeze([20, 60, 100]),
});
export const POWER_PATH_DEFAULTS = Object.freeze({ point: "hover", tempC: 20 });

export const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const pct = (x) => `${fixed(100 * x, 1)} %`;
/* A conductor temperature in the page's system. The unit table pairs no temperature (src/lib/units.js), so the
   plan writes it: °C on the SI page, °F = °C × 9/5 + 32 on the imperial one. */
export const tempLabel = (c, system) => (system === "IMP" ? `${fixed(c * 1.8 + 32, 0)} °F` : `${fixed(c, 0)} °C`);

/* "24S28P (HE)" → 24 slots, 28 poles. */
export function polesOf(motor) {
  const m = /(\d+)\s*[SN]\s*(\d+)\s*P/i.exec(motor?.pole_configuration ?? "");
  return m ? { slots: +m[1], poles: +m[2], pairs: +m[2] / 2 } : null;
}
/* The motor channels each ESC board carries, board by board. */
export function boardsOf(esc, rotors) {
  const ch = Math.max(1, esc?.channels ?? 1), out = [];
  for (let left = rotors; left > 0; left -= ch) out.push(Math.min(ch, left));
  return out;
}

/* One rotor's electrical point: the sizer's own at hover; at the ceiling,
   the sizer's ceiling speed worked through the sizer's own models. */
export function rotorPoint(design, which) {
  const H = droneSized(design, "result", "hover"), TW = droneSized(design, "result", "thrustToWeight");
  const prop = droneSized(design, "selection", "propeller"), motor = droneSized(design, "selection", "motor");
  const escEntry = droneSized(design, "selection", "esc"), V = TW.packVoltageV;
  const rho = droneSized(design, "result", "rho"), cells = droneSized(design, "selection", "packCells");
  if (which === "hover") {
    return { rpm: H.rpm, thrustN: H.thrustPerRotorN, shaftW: H.shaftPowerW, fm: H.figureOfMerit, m: H.motor, e: H.esc,
      escLim: H.escLimits, motorLim: H.motorLimits, basis: "sized", V: H.pack.voltageV, sagV: H.pack.sagV, packA: H.pack.currentA };
  }
  const rpm = TW.atRpm, mc = motorConstants(motor);
  const shaftW = staticShaftPowerW(prop, rpm, rho).powerW;
  const m = motorPointFromShaftPower(mc, { shaftPowerW: shaftW, rpm });
  const e = escPoint(m, { packVoltageV: V, escEntry });
  const thrustN = staticThrustN(prop, rpm, rho).thrustN;
  return { rpm, thrustN, shaftW, fm: null, m, e, escLim: escLimitStatus(escEntry, e, { cells }), motorLim: limitStatus(mc, m), basis: "derived",
    V, sagV: TW.packSagV, packA: TW.packCurrentA };
}

/* The model's name up to its first descriptive word, for the drawing's small box: "PM02 V3 Power Module (12S)" is
   "PM02 V3". The full name is in the settings and the tables. */
const shortModel = (m) => {
  const s = (m.match(/^(.*?)(?=\s+(?:Power Module|\(|with\b|sensor\b|Digital\b))/)?.[1] ?? m).trim();
  return s.length > 14 ? `${s.slice(0, 13)}…` : s;
};

export function powerPathPlan(design, settings = {}, system = "SI") {
  const st = { ...POWER_PATH_DEFAULTS, ...settings };
  const status = droneSized(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The power path is drawn for a converged design. Close the sizing (Review & fly shows why it has not) and the path appears here." };

  const f = (v, dp, unit) => shown(v, dp, unit, system), T = (s) => convertText(s, system);
  const N = droneSized(design, "result", "rotors"), V0 = droneSized(design, "selection", "packVoltageV");
  const pack = droneSized(design, "selection", "battery"), escEntry = droneSized(design, "selection", "esc");
  const motor = droneSized(design, "selection", "motor"), prop = droneSized(design, "selection", "propeller");
  const avW = droneSized(design, "declared", "avionicsPowerW"), TW = droneSized(design, "result", "thrustToWeight");
  const p = rotorPoint(design, st.point), m = p.m, e = p.e, V = p.V;
  const ceiling = st.point === "ceiling";

  /* ── the pack ── */
  const S = pack.cellsSeries ?? 1, P = pack.cellsParallel ?? 1;
  const rotorsA = N * e.busCurrentA, avA = avW / V, packA = rotorsA + avA;
  const dcr = pack.dcResistance ?? null, packOhm = H0(design).pack.resistanceOhm;
  const sagV = packOhm != null ? p.sagV : null;
  const contA = pack.maxContinuousDischargeA;

  /* ── the power module ── */
  const mod = droneSized(design, "selection", "powerModule"), PM = droneSized(design, "result", "powerModule");
  const cellOk = PM.cellsWithin;
  const vMax = pack.maxChargeVoltageV, voltOk = mod.max_voltage_v != null && vMax != null ? vMax <= mod.max_voltage_v : null;
  const modCont = mod.max_continuous_current_a, modBurst = mod.max_burst_current_a;
  const contOk = modCont != null ? packA <= modCont : null, burstOk = modBurst != null ? packA <= modBurst : null;
  const sizedOn = ceiling ? "modBurst" : "modCont"; /* the limit the sizer's sixth check holds this point to */
  const bec = mod.bec_rails?.[0] ?? null, becA = bec ? avW / bec.voltage_v : null;

  /* ── the speed controllers and their leads ── */
  const boards = boardsOf(escEntry, N), leads = PUBLISHED_LEADS[escEntry.id] ?? null;
  const inR = leads?.input ? conductorOhm(leads.input.awg, leads.input.lengthMm, st.tempC) : null;
  const inLossW = inR != null ? boards.reduce((s, k) => s + (k * e.busCurrentA) ** 2 * 2 * inR, 0) : null;
  const phR = leads?.phase ? conductorOhm(leads.phase.awg, leads.phase.lengthMm, st.tempC) : null;
  const phRms = m.currentA * SIX_STEP_RMS;
  const phLossW = phR != null ? N * 3 * phRms * phRms * phR : null;
  const leadLossW = (inLossW ?? 0) + (phLossW ?? 0);
  const escCont = escEntry.continuous_current_a, escBurst = escEntry.burst_current_a;

  /* ── the motor and its switching ── */
  const pl = polesOf(motor), fe = pl ? (p.rpm / 60) * pl.pairs : null;
  const feCeil = pl ? (TW.atRpm / 60) * pl.pairs : null;
  const backEmfV = m.backEmfV, irV = m.voltageV - m.backEmfV;
  const mc = motorConstants(motor);

  /* ── one rotor's bus power, split where it goes (adds up to the bus power) ── */
  const losses = [
    { key: "residual", label: "ESC + motor-model residual (measured)", W: e.lossW, basis: p.basis },
    { key: "copper", label: "Motor copper, I²R", W: m.copperLossW, basis: p.basis },
    { key: "noload", label: "Motor no-load and model closure", W: m.noLoadLossW + m.closureW, basis: p.basis },
    { key: "shaft", label: "Shaft power to the propeller", W: p.shaftW, basis: p.basis },
  ];
  const propName = `${prop.label} · ${prop.family}`;

  /* ── the layout (drawn) ── */
  const cellsDrawn = Math.min(S * P, 48);
  const grid = Array.from({ length: cellsDrawn }, (_, i) => ({ s: i % S, p: Math.floor(i / S) })).filter((c) => c.p < P);
  const speed = (A) => `${fixed(Math.max(0.35, Math.min(3, 6 / Math.sqrt(Math.max(A, 0.1)))), 2)}s`;

  const verdict = (ok) => (ok === true ? "within" : ok === false ? "ABOVE" : "not stated");
  const checks = [
    { key: "pack", label: "Pack continuous discharge", value: `${fixed(packA, 1)} A of ${contA != null ? `${fixed(contA, 0)} A` : "—"}`,
      ok: contA != null ? packA <= contA : null, basis: "source" },
    { key: "modCont", label: `${mod.model}: continuous`, value: `${fixed(packA, 1)} A of ${modCont != null ? `${fixed(modCont, 0)} A` : "—"}`, ok: contOk, basis: sizedOn === "modCont" ? "sized" : "source" },
    { key: "modBurst", label: `${mod.model}: burst${mod.max_burst_current_duration ? ` (${mod.max_burst_current_duration})` : ""}`,
      value: `${fixed(packA, 1)} A of ${modBurst != null ? `${fixed(modBurst, 0)} A` : "—"}`, ok: burstOk, basis: sizedOn === "modBurst" ? "sized" : "source" },
    { key: "modCells", label: `${mod.model}: cells in series`, value: `${S}S of ${mod.lipo_cell_range ?? "—"}`, ok: cellOk, basis: "sized" },
    { key: "modVolts", label: `${mod.model}: voltage`, value: `${vMax != null ? fixed(vMax, 1) : "—"} V charged of ${mod.max_voltage_v != null ? `${fixed(mod.max_voltage_v, 0)} V` : "—"}`, ok: voltOk, basis: "source" },
    { key: "bec", label: `${mod.model}: regulated output to the flight controller`, value: bec ? `${fixed(becA, 2)} A of ${fixed(bec.max_current_a, 1)} A at ${fixed(bec.voltage_v, 1)} V` : "—",
      ok: bec ? becA <= bec.max_current_a : null, basis: "derived" },
    { key: "escCont", label: `${escEntry.model}: continuous, each motor`, value: `${fixed(e.busCurrentA, 2)} A of ${escCont != null ? `${fixed(escCont, 0)} A` : "—"}`,
      ok: p.escLim.continuousCurrent.within, basis: p.basis },
    { key: "escBurst", label: `${escEntry.model}: burst, each motor`, value: `${fixed(e.busCurrentA, 2)} A of ${escBurst != null ? `${fixed(escBurst, 0)} A` : "—"}`,
      ok: p.escLim.burstCurrent.within, basis: p.basis },
    { key: "motor", label: `${motor.model}: continuous current`, value: `${fixed(m.currentA, 2)} A of ${mc.maxContinuousCurrentA != null ? `${fixed(mc.maxContinuousCurrentA, 0)} A` : "—"}`,
      ok: p.motorLim.current.within, basis: p.basis },
  ].map((c) => ({ ...c, verdict: verdict(c.ok) }));

  const facts = [];
  const fact = (key, label, value, how, basis) => facts.push({ key, label, value, how, basis });
  fact("point", "Operating point", `${fixed(p.rpm, 0)} rpm, duty ${fixed(e.duty, 3)}`,
    ceiling ? `the sizer's thrust ceiling, ${TW.limitedBy}; its shaft power, motor and ESC points through the sizer's own models`
      : "the sizer's hover point", p.basis);
  fact("pack", "Pack", `${S}S${P}P · ${fixed(V0, 1)} V printed · ${fixed(V, 2)} V under load · ${fixed(pack.capacityMah / 1000, 1)} Ah`,
    `${pack.model}; the sizer runs every rotor at the pack's voltage under this load${sagV != null ? "" : " (no resistance published: the printed voltage)"}`, "sized");
  fact("packA", "Pack current: rotors + avionics", `${fixed(rotorsA, 2)} + ${fixed(avA, 2)} = ${fixed(packA, 2)} A`,
    `${N} × the ESC's bus current ${fixed(e.busCurrentA, 3)} A (the sizer's discharge check counts these), + the declared avionics, ${f(avW, 1, "W")} at ${fixed(V, 2)} V`, "derived");
  fact("sag", "Voltage sag in the cells", sagV != null ? `${fixed(sagV, 2)} V (${pct(sagV / V0)})` : "not published",
    dcr ? `${S} × ${fixed(dcr.cellOhm * 1000, 1)} mΩ ÷ ${P} = ${fixed(dcr.ohm * 1000, 1)} mΩ (cell datasheet "${dcr.quote}", cells only: no interconnect)${packOhm !== dcr.ohm ? `, ÷ ${fixed(dcr.ohm / packOhm, 0)} packs in parallel` : ""} × ${fixed(packA, 2)} A; the sizer runs at the loaded voltage (Dai et al. 2019, Eq. 36)`
      : "no DC resistance is published for this cell or pack, so no sag is computed and the sizer uses the printed voltage", dcr ? "sized" : "source");
  fact("module", "Power module", `${mod.manufacturer} ${mod.model} · ${f(PM.massKg * 1000, 1, "g")}`,
    `the design's pick (Build, the ESC step); the sizer books its mass and holds it to its cell range, its continuous rating in hover and its ${PM.ceilingBasis ?? "—"} rating at the ceiling: ${PM.within === true ? "within" : PM.within === false ? "ABOVE" : "not stated"}`, "sized");
  fact("boards", "Speed controllers", boards.length === N ? `${N} × ${escEntry.model}` : `${boards.length} × ${escEntry.model} (${boards.join(" + ")} motors)`,
    `the sizer's ESC, one channel per motor${(escEntry.channels ?? 1) > 1 ? `, ${escEntry.channels} channels a board` : ""}`, "sized");
  fact("duty", "PWM duty", fixed(e.duty, 3), `motor terminal ${fixed(m.voltageV, 2)} V ÷ pack ${fixed(V, 2)} V under load (esc.js escPoint)`, p.basis);
  fact("residual", "Bus power − motor power", f(e.lossW, 1, "W"),
    `${f(e.busPowerW, 1, "W")} at the bus − ${f(m.elecPowerW, 1, "W")} into the motor model: the ESC's loss AND the motor model's error, which no published data separates (esc.js); not an ESC efficiency`, p.basis);
  fact("inLead", "ESC input leads, red + black", inR != null ? `${leads.input.awg} AWG × ${f(leads.input.lengthMm, 0, "mm")}: ${fixed(inR * 1000, 2)} mΩ each` : "not published",
    inR != null ? `the gauge and length ${escEntry.model} publishes; ${COPPER.source}; conductor at ${tempLabel(st.tempC, system)}` : `${escEntry.model} publishes no input lead gauge and length`, inR != null ? "derived" : "source");
  fact("phLead", "Motor leads, three", phR != null ? `${leads.phase.awg} AWG × ${f(leads.phase.lengthMm, 0, "mm")}: ${fixed(phR * 1000, 2)} mΩ each` : "not published",
    phR != null ? `RMS ${fixed(phRms, 2)} A = motor current ${fixed(m.currentA, 2)} A × √(2/3) (six-step: each lead conducts 240° of 360°, AN885)` : `${escEntry.model} publishes no motor lead gauge and length`, phR != null ? "derived" : "source");
  fact("leadLoss", "All published leads", (inLossW != null || phLossW != null) ? `${f(leadLossW, 2, "W")} (${pct(leadLossW / (N * e.busPowerW))} of the rotors' bus power)` : "not computed",
    "input pairs at the mean bus current (assumed: the ESC's input capacitors carry the switching ripple) + three motor leads at their RMS; the sizer books none", "derived");
  fact("motor", "Motor", `${motor.model} · ${motor.pole_configuration} · ${mc.windingTopology ?? "winding not stated"}`,
    `the sizer's motor; ${pl ? `${pl.poles} poles = ${pl.pairs} pole pairs` : "pole count not published"}`, "sized");
  fact("emf", "Back-EMF + resistance drop = terminal", `${fixed(backEmfV, 2)} + ${fixed(irV, 2)} = ${fixed(m.voltageV, 2)} V`,
    `${fixed(p.rpm, 0)} rpm ÷ Kv ${fixed(motor.kv, 0)}, plus ${fixed(m.currentA, 2)} A through the published resistance (motor.js)`, p.basis);
  fact("fe", "Electrical frequency", fe != null ? `${fixed(fe, 0)} Hz · a step every ${fixed(1e6 / (6 * fe), 0)} µs` : "—",
    fe != null ? `${fixed(p.rpm, 0)} rpm ÷ 60 × ${pl.pairs} pole pairs; six steps an electrical cycle (AN885 p. 8)` : "the motor publishes no pole count", "derived");
  fact("pwmMin", "PWM carrier AN885 asks for", feCeil != null ? `≥ ${fixed((AN885.pwmTimes * feCeil) / 1000, 1)} kHz` : "—",
    feCeil != null ? `10 × the highest electrical frequency, ${fixed(feCeil, 0)} Hz at the ${fixed(TW.atRpm, 0)} rpm ceiling (AN885 p. 8, a rule of thumb); ${escEntry.model} publishes no carrier frequency` : "—", "derived");
  fact("prop", "Propeller", `${fixed(p.thrustN, 2)} N at ${fixed(p.rpm, 0)} rpm · ${f(p.shaftW, 1, "W")}`,
    `${propName}, measured static data (UIUC)${p.fm != null ? `; figure of merit ${fixed(p.fm, 3)}` : ""}`, p.basis);

  const headline = `${N} rotors draw ${fixed(packA, 1)} A from the pack at ${fixed(V, 1)} V ${ceiling ? "at the thrust ceiling" : "in hover"}: `
    + `${f(e.busPowerW, 0, "W")} a rotor reaches the bus, ${f(p.shaftW, 0, "W")} reaches the propeller`
    + (inLossW != null || phLossW != null ? `, and the published leads would lose ${f(leadLossW, 1, "W")} more.` : ".");
  const notesRaw = [
    ...(ceiling && !TW.voltageLimited ? ["At this ceiling the pack can drive more than the measured data reaches, so the duty is below 1: the ceiling is the edge of the propeller data."] : []),
    ...(ceiling && TW.voltageLimited ? [`At the ceiling the duty is 1: the motor takes the whole of the pack's ${fixed(V, 2)} V under load (N-195, N-197).`] : []),
    ...(sagV != null ? [`The cells' published DC resistance drops the pack's terminal voltage by ${fixed(sagV, 2)} V at this current, and the sizer runs at that voltage: it lowers the ceiling and the cells' heat shortens the endurance (N-197, CHG-080).`]
      : ["This pack publishes no DC resistance, so the sizer takes it at its printed voltage under load: its sag is not modelled."]),
    ...(e.warnings ?? []).map((w) => `ESC model: ${w}.`),
    "Nothing here changes the sizing: it reads the sized design and draws it.",
  ];
  /* Every sentence in the page's units: a figure the plan wrote in SI converts here (src/lib/units.js). */
  const conv = (x) => ({ ...x, label: T(x.label), value: T(x.value), ...(x.how != null ? { how: T(x.how) } : {}) });
  const notes = notesRaw.map(T);
  return {
    ready: true, system, settings: st, tempChoices: POWER_PATH_CHOICES.tempC.map((t) => [t, tempLabel(t, system)]), title: POWER_PATH_TITLE, caveat: POWER_PATH_CAVEAT, headline: T(headline), ceiling,
    pack: { S, P, grid, cellsDrawn, cellsTotal: S * P, label: `${S}S${P}P`, volts: `${fixed(V, 1)} V`, amps: `${fixed(packA, 1)} A`, dur: speed(packA) },
    module: { label: mod.model, short: shortModel(mod.model), amps: `${fixed(packA, 1)} A`, ok: PM.within !== false && voltOk !== false },
    esc: { label: escEntry.model, boards, busA: `${fixed(e.busCurrentA, 2)} A`, duty: e.duty, dutyText: fixed(e.duty, 3), dur: speed(e.busCurrentA),
      dutyCss: fixed(100 * Math.min(1, e.duty), 1) },
    motor: { label: motor.model, amps: `${fixed(m.currentA, 2)} A`, volts: `${fixed(m.voltageV, 2)} V`, dur: speed(m.currentA), poles: pl, rpm: `${fixed(p.rpm, 0)} rpm` },
    prop: { label: T(propName), thrust: f(p.thrustN, 2, "N"), shaft: f(p.shaftW, 1, "W") },
    rotors: N, steps: AN885.steps, stepMs: 700, checks: checks.map(conv), facts: facts.map(conv), notes,
    losses: losses.map((x) => ({ ...x, text: f(x.W, 1, "W"), share: x.W / e.busPowerW, shareText: pct(x.W / e.busPowerW) })),
    leadLoss: (inLossW != null || phLossW != null) ? { text: f(leadLossW, 2, "W"), share: leadLossW / (N * e.busPowerW) } : null,
    busW: e.busPowerW,
  };
}

const H0 = (design) => droneSized(design, "result", "hover");
