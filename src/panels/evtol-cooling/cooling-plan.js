/* =====================================================================
   EVTOL PACK COOLING — the plan (pure: no React, no DOM)
   =====================================================================
   Six ways to cool the sized pack, each flown through the mission the
   sizer sized it for, second by second (engine/cooling-transient.js):
   no cooling, forced air, a liquid cold-plate ribbon, dielectric
   immersion, a PCM composite, and PCM sleeves with air. The panel shows
   one at a time and all six side by side; every number, sentence, path
   and colour it shows is made here.

   ANALYSIS ONLY. The sizing is not changed: the pack, its mass and the
   cooling mass the sizer books stay as they are (the holder's choice,
   2026-12-08: analysis first; coupling the chosen cooling back into the
   sizing is a later change of its own).

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result, read through csr() from COOLING_FIELDS
     source    a published value, named beside it
     design    a choice made here (a gap, a speed, a thickness); the reader
               can change the ones the panel offers
     estimate  no source was found and a value had to be put; said so
     computed  worked out by the model from the above
   The F-13 caveat stands above the panel: the heat rests on the hover
   power, whose battery boundary is under an open audit finding.
   ===================================================================== */
import { simulateCooling, missionProfile, COOLING_TYPES, COOLING_DEFAULTS, CELL_THERMAL, PCM } from "../../engine/cooling-transient.js";
import { PACK_CELL, THERMAL_CONSTANTS } from "../../engine/battery-thermal.js";
import { CONFIGURATIONS } from "../../engine/configuration.js";
import { convertDisplay } from "../../lib/units.js";
import { HEAT_RAMP, heatHex } from "../cutaway/heat-ramp.js";
import { F13_CAVEAT, PACK_LAYOUTS } from "../evtol-pack/pack-plan.js";

export { COOLING_TYPES, HEAT_RAMP, F13_CAVEAT };
export const COOLING_TITLE = "Pack cooling — six ways to cool the sized cells, through the whole mission";

/* The only sizing-result fields the cooling view reads. */
export const COOLING_FIELDS = Object.freeze([
  "r2Converged", "Nseries", "Npar", "Ncells", "Phov", "Pcl", "Pcr", "Pdc", "Pres",
  "tto", "tcl", "tcr", "tdc", "tld", "tres", "btmsMassKg", "cellPeakC", "emergencyPackKWh",
]);
export function csr(SR, k) {
  if (!COOLING_FIELDS.includes(k)) throw new Error(`cooling view: sizing field "${k}" is not in COOLING_FIELDS`);
  return SR?.[k];
}

/* What the reader may change, and the choices offered. */
export const COOLING_SETTINGS = Object.freeze({
  ambientC: 35, missions: 1, turnaroundMin: 15, reserveFlown: false, endOfLife: false, krLow: false, airVelocity: 5, coolantVelocity: 0.5,
});
export const COOLING_CHOICES = Object.freeze({
  ambientC: [15, 25, 35, 45], missions: [1, 2, 3], turnaroundMin: [15, 30, 60], airVelocity: [2, 5, 10], coolantVelocity: [0.2, 0.5, 1],
});

const T_OPT = THERMAL_CONSTANTS.tCellOptMaxC, T_LIM = THERMAL_CONSTANTS.tCellMaxC;

/* What each type is, in a sentence, and what it rests on. */
export const TYPE_INFO = Object.freeze({
  none: { short: "None", inlet: null, what: "The cells sit in a closed tray and nothing carries their heat away: every joule the current makes stays in them. The bound the other five are measured against.",
    rests: ["Joule heat I²R from the sizer's segment powers", "cell heat capacity: Steinhardt et al. 2022 (cp 911 J/kgK)"] },
  air: { short: "Forced air", inlet: "air", what: "Fans blow air through the gaps between the cells, past a row of cells in turn. Each cell gives its heat to the air, and the air warms as it goes, so the last cell on the path runs hottest.",
    rests: ["heat transfer: Zukauskas tube-bank correlation (Incropera, Table 7.5) [secondhand]", "fan efficiency 0.60: Yang et al., Batteries 12(5):170 (2026)", "row loss factor: ESTIMATE — the published charts start at a pitch of 1.25 cell diameters, wider than a packed pack"] },
  coldplate: { short: "Cold plate", inlet: "glycol", what: "A flat aluminium ribbon carrying water–glycol snakes between two rows of cells and touches each can along an arc, through a gap-filler pad. The heat crosses the pad and the wall into the coolant, which leaves for a radiator.",
    rests: ["path and laminar Sieder–Tate h: Liang et al., IEEE Trans. Transp. Electrif. (2025)", "gap filler 5 W/mK: Martellucci et al., Batteries 12(3):107 (2026)", "50 % glycol: Yang et al. (2026)", "heat-rejection hardware 0.83 kW/kg: Link et al., EUCASS 2023 [secondhand]"] },
  immersion: { short: "Immersion", inlet: "oil", what: "The cells stand in a slow flow of dielectric oil that touches every can all round. The oil carries the heat to a heat exchanger.",
    rests: ["h 150–350 W/m²K measured on an 18650 in oil: Camilleri & Meignen-Viaud, Energies 16(23):7725 (2023); the middle is used", "oil properties: Martellucci et al. (2026)", "pump power: not modelled (no pressure-drop source)"] },
  pcm: { short: "PCM", inlet: null, what: "Each cell is packed in a graphite–paraffin composite that melts at 41–44 °C and soaks up heat as it melts. Nothing blows: the heat leaves only through the pack's skin, so the wax must freeze again before the next flight.",
    rests: ["RT44HC: Rubitherm datasheet (melt 41–44 °C, 250 kJ/kg)", "latent heat ∝ PCM fraction: Bulk et al., NREL (2022)", "composite conductivity and density: ESTIMATE (no source read)"] },
  hybrid: { short: "PCM + air", inlet: "air", what: "A thin sleeve of the same composite on each cell, with air blown past the sleeves as in Forced air: the wax takes the hover peaks and the air carries the heat away in between.",
    rests: ["as Forced air and PCM", "the hybrid arrangement: Yang et al. (2026), who measured it beat air alone"] },
});

const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
function shown(v, dp, unit, system) {
  if (v == null || !isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const minutes = (s) => (s < 60 ? `${fixed(s, 0)} s` : `${fixed(s / 60, s < 600 ? 1 : 0)} min`);
const SEG_SHORT = { to: "Take-off", cl: "Climb", cr: "Cruise", dc: "Descent", res: "Reserve", ld: "Landing", gnd: "Recharge" };

export function verdict(s) {
  if (s.overLimitS > 0) return { level: "over", text: `over the ${T_LIM} °C limit for ${minutes(s.overLimitS)}` };
  if (s.TmaxC > T_OPT) return { level: "warm", text: `above the ${T_OPT} °C optimal band, under the ${T_LIM} °C limit` };
  return { level: "ok", text: `inside the optimal band (under ${T_OPT} °C)` };
}

/* ── the plan ── */
export function coolingPlan(params, SR, settings = COOLING_SETTINGS, system = "SI") {
  const key = params?.configType;
  const layout = (CONFIGURATIONS[key]?.label ?? String(key ?? "this layout")).split(" —")[0];
  if (!PACK_LAYOUTS.includes(key))
    return { ready: false, kind: "not-yet", layout, text: `The cooling analysis runs on the six eVTOL layouts; ${layout} is not one of them yet.` };
  if (!csr(SR, "r2Converged"))
    return { ready: false, kind: "not-converged", layout, text: "The sizing has not converged, so there is no pack to cool. Change the inputs until it converges." };
  const Ns = csr(SR, "Nseries"), Np = csr(SR, "Npar"), Ncells = csr(SR, "Ncells");
  if (![Ns, Np, Ncells].every((x) => Number.isInteger(x) && x > 0) || Ns * Np !== Ncells)
    return { ready: false, kind: "no-pack", layout, text: "The sizing gave no whole cell count, so there is no pack to cool." };
  if (csr(SR, "emergencyPackKWh") != null)
    return { ready: false, kind: "turboelectric", layout, text: "Turboelectric: the generator flies the mission and the pack is sized for the emergency landing only, so there is no mission current to cool." };

  const st = { ...COOLING_SETTINGS, ...settings };
  const S = Object.fromEntries(COOLING_FIELDS.map((k) => [k, csr(SR, k)]));
  const opts = {
    ambientC: st.ambientC, missions: st.missions, turnaroundS: st.turnaroundMin * 60, reserveFlown: st.reserveFlown, endOfLife: st.endOfLife,
    kr: st.krLow ? CELL_THERMAL.krLowWmK : CELL_THERMAL.krWmK,
    air: { gapVelocity: st.airVelocity }, hybrid: { gapVelocity: st.airVelocity }, coldplate: { velocity: st.coolantVelocity },
    dt: 0.5,   // s; the peaks agree with 0.1 s to 0.01 K on the default and on the hottest case the panel offers
  };
  const profile = missionProfile(S, opts);
  const sims = Object.fromEntries(COOLING_TYPES.map(({ key: k }) => [k, simulateCooling(k, S, opts)]));
  const f = (v, dp, unit) => shown(v, dp, unit, system);
  const C = PACK_CELL, n = COOLING_DEFAULTS.stations;

  /* mission timeline */
  let t = 0;
  const segments = profile.map((s) => { const x = { key: s.key, label: SEG_SHORT[s.key] ?? s.label, long: s.label, mission: s.mission, t0: t, t1: t + s.tS }; t += s.tS; return x; });
  const tEnd = t;
  const flownKWh = profile.filter((s) => s.key !== "gnd").reduce((a, s) => a + s.PkW * s.tS / 3600, 0);
  const IcellHov = csr(SR, "Phov") * 1000 / (Ns * C.vNom) / Np;
  const qHov = IcellHov ** 2 * C.rDcOhm * (st.endOfLife ? CELL_THERMAL.rEolFactor : 1);

  /* the chart: one y scale for all six, so switching type shows the change; a wide and a narrow drawing of it */
  const hiAll = Math.max(...COOLING_TYPES.map(({ key: k }) => sims[k].summary.TcoreMaxC), T_LIM + 2);
  const yStep = hiAll - st.ambientC > 60 ? 20 : hiAll - st.ambientC > 30 ? 10 : 5;
  const yLo = Math.floor((st.ambientC - 2) / yStep) * yStep, yHi = Math.ceil((hiAll + 1) / yStep) * yStep;
  const drawChart = (W, H, X0, X1, Y0, Y1, maxTicks, font) => {
    const px = (s) => +(X0 + (X1 - X0) * s / tEnd).toFixed(1), py = (T) => +(Y1 - (Y1 - Y0) * (T - yLo) / (yHi - yLo)).toFixed(1);
    const line = (ser, k) => ser.map((p, i) => `${i ? "L" : "M"}${px(p.t)},${py(p[k])}`).join("");
    const xStepMin = [1, 2, 5, 10, 15, 30, 60, 120].find((m) => tEnd / 60 / m <= maxTicks) ?? 240;
    return {
      W, H, X0, X1, Y0, Y1, font,
      yTicks: Array.from({ length: Math.round((yHi - yLo) / yStep) + 1 }, (_, i) => ({ y: py(yLo + i * yStep), text: `${yLo + i * yStep}` })),
      xTicks: Array.from({ length: Math.floor(tEnd / 60 / xStepMin) + 1 }, (_, i) => ({ x: px(i * xStepMin * 60), text: `${i * xStepMin}` })),
      bands: segments.map((s, i) => ({ ...s, x0: px(s.t0), x1: px(s.t1), w: +(px(s.t1) - px(s.t0)).toFixed(1), xm: +((px(s.t0) + px(s.t1)) / 2).toFixed(1),
        labelled: px(s.t1) - px(s.t0) > s.label.length * 0.6 * font + 6, shade: s.key === "gnd" ? "ground" : i % 2 ? "b" : "a" })),
      limits: [{ key: "opt", y: py(T_OPT), text: `${T_OPT} °C · top of the optimal band` }, { key: "lim", y: py(T_LIM), text: `${T_LIM} °C · cell limit` }],
      yLabel: "°C", yLabelAt: Y0 > 20 ? { x: X0, y: Y0 - 8, anchor: "end" } : { x: 6, y: Y0 + 4, anchor: "start" }, xLabel: "minutes into the flying",
      paths: Object.fromEntries(COOLING_TYPES.map(({ key: k }) => [k, {
        hot: line(sims[k].series, "hot"), first: line(sims[k].series, "first"), last: line(sims[k].series, "last"), core: line(sims[k].series, "core"),
      }])),
      cursorX: (i, k) => px(sims[k].series[Math.min(i, sims[k].series.length - 1)]?.t ?? 0),
    };
  };
  const chart = drawChart(1000, 300, 52, 990, 14, 262, 10, 11), chartNarrow = drawChart(400, 300, 34, 392, 30, 262, 5, 13);

  /* the six side by side */
  const by = (fn) => COOLING_TYPES.map(({ key: k }) => fn(sims[k].summary, sims[k].path, k));
  const table = {
    cols: COOLING_TYPES.map(({ key: k }) => ({ key: k, label: TYPE_INFO[k].short })),
    rows: [
      { key: "peak", label: "Hottest cell, average through it", how: "computed: the cell node's peak over the flying", cells: by((s) => `${fixed(s.TmaxC, 1)} °C`) },
      { key: "core", label: "Hottest cell, at its centre", how: `computed: + q/(8πk_r L), k_r ${fixed(opts.kr, 2)} W/mK`, cells: by((s) => `${fixed(s.TcoreMaxC, 1)} °C`) },
      { key: "spread", label: "Spread along a coolant path", how: `computed: first to last of ${n} cells the coolant passes`, cells: by((s, p) => (Number.isFinite(p.Cdot) ? `${fixed(s.spreadK, 1)} K` : "—")) },
      { key: "over", label: `Time above ${T_LIM} °C`, how: "computed", cells: by((s) => (s.overLimitS > 0 ? minutes(s.overLimitS) : "none")) },
      { key: "removed", label: "Heat carried away", how: `computed, of ${f(sims.none.summary.heatGenMJ / 3.6, 1, "kWh")} the cells make`, cells: by((s) => f(s.heatToFluidMJ / 3.6, 1, "kWh")) },
      { key: "power", label: "Fan or pump power", how: "computed: pressure drop × flow ÷ efficiency", cells: by((s) => (s.parasiticW == null ? "not modelled" : f(s.parasiticW, 0, "W"))) },
      { key: "energy", label: "Its energy, share of the flying's", how: `computed, of ${f(flownKWh, 1, "kWh")} flown`, cells: by((s) => (s.parasiticWh == null ? "—" : `${fixed(s.parasiticWh, 0)} Wh · ${fixed(100 * s.parasiticWh / 1000 / flownKWh, 2)} %`)) },
      { key: "mass", label: "Cooling hardware mass", how: "computed from the geometry; see each type's parts", cells: by((s, p, k) => (k === "none" ? "—" : k === "air" ? "fans, ducts not sized" : f(s.massKg, 1, "kg"))) },
    ],
    verdicts: by((s) => verdict(s)),
  };

  /* each type's own facts: what it is made of and how it was worked */
  const P = (k) => sims[k].path;
  const Rin = sims.none.RinKW;
  const facts = {
    none: [["Heat per cell in hover", f(qHov, 2, "W"), "computed: I² R, F-13"], ["Cell heat capacity", `${fixed(C.massKg * CELL_THERMAL.cpJkgK, 0)} J/K`, "source: datasheet mass × cp 911"], ["Rise if hover lasted a minute", `${fixed(qHov * 60 / (C.massKg * CELL_THERMAL.cpJkgK), 1)} K`, "computed"]],
    air: [
      ["Gap between cells", f(COOLING_DEFAULTS.air.gapMm, 1, "mm"), "design"], ["Air speed in the gaps", f(st.airVelocity, 1, "m/s"), "design (you can change it)"],
      ["Air speed at the pack face", f(P("air").Vface, 2, "m/s"), "computed: continuity"], ["Reynolds number", fixed(P("air").Re, 0), "computed, on the cell diameter"],
      ["h on the can", `${fixed(P("air").h, 0)} W/m²K`, "computed: Zukauskas, staggered"], ["Can to air", `${fixed(P("air").Rout, 2)} K/W`, "computed: 1/(hA)"],
      ["Centre to can", `${fixed(Rin, 3)} K/W`, "computed: 1/(8πk_r L)"], ["Pressure drop", f(P("air").dpPa / 1000, 3, "kPa"), `estimate: rows × ${fixed(COOLING_DEFAULTS.air.rowLossF, 2)} × ρV²/2`],
      ["Fan power", f(P("air").parasiticW, 0, "W"), `computed: Δp × flow ÷ ${fixed(COOLING_DEFAULTS.air.fanEta, 2)}`],
    ],
    coldplate: [
      ["Contact arc on each can", `${COOLING_DEFAULTS.coldplate.arcDeg}°`, "design"], ["Gap filler", `${f(COOLING_DEFAULTS.coldplate.timMm, 1, "mm")} at ${COOLING_DEFAULTS.coldplate.timK} W/mK`, "source: Martellucci 2026"],
      ["Ribbon wall · channel", `${f(COOLING_DEFAULTS.coldplate.wallMm, 1, "mm")} Al · ${f(COOLING_DEFAULTS.coldplate.chanMm, 1, "mm")}`, "design, as Liang 2025"],
      ["Coolant speed", f(st.coolantVelocity, 1, "m/s"), "design (you can change it)"], ["Reynolds number", `${fixed(P("coldplate").Re, 0)} (laminar)`, "computed"],
      ["h in the channel", `${fixed(P("coldplate").h, 0)} W/m²K`, "computed: Sieder–Tate"], ["Can to coolant", `${fixed(P("coldplate").Rout, 2)} K/W`, "computed: pad + wall + 1/(hA)"],
      ["Ribbons", fixed(P("coldplate").ribbons, 0), `computed: one between two rows of ${n}`], ["Pump pressure drop", f(P("coldplate").dpPa / 1000, 2, "kPa"), "computed: f = 96/Re"],
      ["Pump power", f(P("coldplate").parasiticW, 0, "W"), `computed: Δp × flow ÷ ${fixed(COOLING_DEFAULTS.coldplate.pumpEta, 2)} (design)`],
      ["Mass: ribbons · coolant · pads", `${f(P("coldplate").massParts.ribbon, 1, "kg")} · ${f(P("coldplate").massParts.coolant, 1, "kg")} · ${f(P("coldplate").massParts.tim, 1, "kg")}`, "computed; coolant ×2 for manifolds and radiator (design)"],
      ["Mass with heat rejection", f(sims.coldplate.summary.massKg, 1, "kg"), `computed: + peak heat ÷ ${fixed(COOLING_DEFAULTS.rejectKWPerKg, 2)} kW/kg`],
    ],
    immersion: [
      ["h on the can", `${COOLING_DEFAULTS.immersion.h} W/m²K`, "source: Camilleri 2023, middle of 150–350"], ["Can to oil", `${fixed(P("immersion").Rout, 2)} K/W`, "computed"],
      ["Oil around each cell", f(1, 1, "mm"), "design"], ["Mass with heat rejection", f(sims.immersion.summary.massKg, 1, "kg"), `computed: oil + peak heat ÷ ${fixed(COOLING_DEFAULTS.rejectKWPerKg, 2)} kW/kg`],
    ],
    pcm: [
      ["Composite between cells", f(COOLING_DEFAULTS.pcm.gapMm, 1, "mm"), "design"], ["PCM share of the composite", `${fixed(100 * COOLING_DEFAULTS.pcm.pcmMassFrac, 0)} %`, "design"],
      ["Composite per cell", f(P("pcm").pcm.m * 1000, 1, "g"), "computed"], ["Heat it soaks up melting", `${fixed(P("pcm").pcm.latent / 1000, 2)} kJ per cell`, `computed: share × ${fixed(PCM.latentJkg / 1000, 0)} kJ/kg`],
      ["Melts at", `${PCM.tSolidC}–${PCM.tLiquidC} °C`, "source: RT44HC datasheet"], ["Conductivity", `${COOLING_DEFAULTS.pcm.kEff} W/mK`, "estimate"],
      ["Total composite", f(sims.pcm.summary.massKg, 1, "kg"), "computed"],
    ],
    hybrid: [
      ["Sleeve on each cell", f(COOLING_DEFAULTS.hybrid.sleeveMm, 1, "mm"), "design"], ["Composite per cell", f(P("hybrid").pcm.m * 1000, 1, "g"), "computed"],
      ["Air speed in the gaps", f(st.airVelocity, 1, "m/s"), "design (you can change it)"], ["h on the sleeve", `${fixed(P("hybrid").h, 0)} W/m²K`, "computed: Zukauskas"],
      ["Fan power", f(P("hybrid").parasiticW, 0, "W"), "computed"], ["Total composite", f(sims.hybrid.summary.massKg, 1, "kg"), "computed; fans, ducts not sized"],
    ],
  };

  /* the 2D section the animation draws: one coolant path of n cells */
  const drawSection = (W, shown) => {
    const m = shown.length, x0 = 70 * W / 1000, x1 = W - x0;
    return { W, H: 190, n, font: W < 1000 ? 22 : 13, ringR: 23, ringLen: +(2 * Math.PI * 23).toFixed(2),
      drawnNote: m < n ? `every other cell drawn: ${m} of ${n}` : null,
      box: { x: 20, y: 30, w: W - 40, h: 130 }, band: { x: 30, y: 50, w: W - 60, h: 90 }, ribbon: { x: 40, y: 128, w: W - 80, h: 16 }, laneX: [30, W - 30],
      cells: shown.map((idx, j) => ({ idx, label: `${idx + 1}`, x: +(x0 + j * (x1 - x0) / (m - 1)).toFixed(1), y: 95, r: 17 })) };
  };
  const section = drawSection(1000, Array.from({ length: n }, (_, j) => j));
  /* narrow pages draw every other cell, and always the first and the last */
  const sectionNarrow = drawSection(560, [...Array.from({ length: Math.ceil(n / 2) - 1 }, (_, j) => 2 * j), n - 1]);

  const notes = [
    `Analysis only: the sizing is unchanged. The sizer books ${f(csr(SR, "btmsMassKg"), 1, "kg")} for cooling (${f(THERMAL_CONSTANTS.btmsKgPerKW, 2, "kg")} per kW it rejects, calibrated on one published system) and puts the cells at ${fixed(csr(SR, "cellPeakC"), 1)} °C after the hovers.`,
    "Heat is I²R at the datasheet resistance only: no reversible (entropic) heat and no rise in resistance as the cells empty or cool — no data for this cell was found.",
    `The cell's own conductivity is not published; ${fixed(CELL_THERMAL.krWmK, 2)} W/mK (a 21700, Steinhardt 2022) is used, ${fixed(CELL_THERMAL.krLowWmK, 2)} W/mK (Drake 2014) as the low bound — switch it to see the centre rise.`,
    `For air the correlation gives h ≈ ${fixed(P("air").h, 0)} W/m²K here; Akkuş 2026 measured 136–298 W/m²K on an 18650 array at 3–7.5 m/s [secondhand], so this air figure may be on the cautious side.`,
    st.missions > 1 ? `Between flights the pack is recharged with what the flight used in ${st.turnaroundMin} min: ${f(flownKWh * 60 / st.turnaroundMin, 0, "kW")} at the plug.` : null,
    Math.max(...COOLING_TYPES.map(({ key: k }) => sims[k].summary.TcoreMaxC)) > 80
      ? "Some figures run far past the 55 °C limit. The model has no venting or thermal runaway, so read them as “fails”, not as temperatures a cell would reach." : null,
    st.endOfLife ? `End of life: resistance × ${fixed(CELL_THERMAL.rEolFactor, 2)}, as measured on an aged eVTOL cell (Bills et al. 2023, VAH17).` : null,
    "Checked against measured cell temperatures (Bills et al. 2023, Sony VTC6 flying an eVTOL mission): fitted on take-off and cruise, the model put the landing peak at 44.4 °C against 43.3 °C measured, and at end of life 66.5 °C against 61.9 °C.",
  ].filter(Boolean);

  return {
    coolant: Object.fromEntries(COOLING_TYPES.map(({ key: k }) => [k, Number.isFinite(sims[k].path.Cdot)])),
    ready: true, layout, system, caveat: F13_CAVEAT, settings: st, segments, tEnd, chart, chartNarrow, table, facts, section, sectionNarrow, sims, notes,
    info: TYPE_INFO, limits: { opt: T_OPT, lim: T_LIM },
    headline: `${Ns}S${Np}P · ${Ncells.toLocaleString("en-US")} cells · ${fixed(IcellHov, 1)} A and ${f(qHov, 2, "W")} per cell in hover · ${st.missions} flight${st.missions > 1 ? "s" : ""} at ${st.ambientC} °C`,
  };
}

/* One frame of the animation: the cells' colours and the words beside them at sample i of type k. */
export function coolingFrame(plan, k, i, narrow = false) {
  const ser = plan.sims[k].series, p = ser[Math.max(0, Math.min(i, ser.length - 1))], seg = plan.segments[p.si];
  const sec = narrow ? plan.sectionNarrow : plan.section, ch = narrow ? plan.chartNarrow : plan.chart;
  return {
    i, last: ser.length - 1, x: ch.cursorX(i, k), sec, ch,
    clock: clock(p.t), seg: `${seg.long}${plan.settings.missions > 1 ? ` · flight ${seg.mission ?? "—"}` : ""}`,
    cells: sec.cells.map((c) => { const T = p.st[c.idx], mf = p.melt ? p.melt[c.idx] : null;
      return { ...c, T, text: `${fixed(T, 1)}`, fill: heatHex(T), melt: mf, meltDash: mf == null ? null : `${(mf * sec.ringLen).toFixed(1)} ${sec.ringLen}` }; }),
    melted: p.melt ? `${fixed(100 * Math.max(...p.melt), 0)} % melted, most-melted cell` : null,
    current: `${fixed(Math.abs(p.I), 1)} A per cell`, heat: `${shown(p.q, 2, "W", plan.system)} per cell`,
    hot: `${fixed(p.hot, 1)} °C`, core: `${fixed(p.core, 1)} °C`, coreFill: heatHex(p.core),
    fluid: p.fluidOut == null ? null : `${fixed(plan.settings.ambientC, 1)} → ${fixed(p.fluidOut, 1)} °C`,
    fluidInFill: heatHex(plan.settings.ambientC), fluidOutFill: p.fluidOut == null ? null : heatHex(p.fluidOut),
  };
}

/* The sample under a pointer: x from the left of the chart box over its width (both in screen pixels). */
export function frameAtPointer(plan, k, x, width, narrow = false) {
  const C = narrow ? plan.chartNarrow : plan.chart, ser = plan.sims[k].series;
  const t = plan.tEnd * Math.min(1, Math.max(0, (x / width * C.W - C.X0) / (C.X1 - C.X0)));
  let lo = 0, hi = ser.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ser[m].t < t) lo = m + 1; else hi = m; }
  return lo;
}
