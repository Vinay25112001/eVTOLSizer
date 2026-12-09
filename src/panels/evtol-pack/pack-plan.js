/* =====================================================================
   EVTOL PACK VIEW — the plan (pure: no three.js, no DOM)
   =====================================================================
   The sized battery pack as the Build eVTOL tab draws it: the cells the
   sizer counted, grouped the way a flight pack is built, every figure
   traced to the sizer or to the cell's datasheet.

   SIZED, FROM THE DATASHEET, DERIVED, DRAWN. Each figure says which.
     sized      the sizer's result, read through psr() from PACK_FIELDS:
                cells in series and parallel, pack voltage and capacity,
                its energies, the battery mass, hover and cruise C-rate,
                ohmic heat, cell temperature, and the masses of the BMS,
                cooling, mounts and containment.
     datasheet  PACK_CELL, the Molicel INR-21700-P50B sheet the sizer uses
                (engine/battery-thermal.js): cell voltages, capacity, DC
                resistance, energy, mass, size, continuous current.
     derived    worked here from those two, the formula beside each:
                modules, module and string voltages, nameplate energy,
                pack resistance, current per string and per cell.
     drawn      not sized by anything: the cell spacing, how a parallel
                group's cells sit, how the modules lie in the tray, the bus
                bars' section, the junction box parts and the enclosure's
                shape. Each is named as drawn, with the design it follows.

   MODULES. The sizer counts cells in series and has no modules. The view
   groups them as NASA's X-57 Maxwell pack did, sixteen series groups to a
   module ("Battery Module 20P-16S ... 57.6 Volts": S. Clarke, X-57
   Traction Power System, NASA, 2024, NTRS 20240003364, p. 5). 222 in
   series is then 13 modules of 16S and one of 14S. The uneven module is
   drawn as it is and labelled so, and the sizer is not changed to make a
   whole number of modules (the holder's choice, 2026-12-08).

   F-13. The pack's size rests on the hover power, and audit finding F-13
   (AUDIT/FINDINGS.md) holds open whether that power reaches the battery
   through a motor and inverter efficiency at all: the hover chain divides
   by the figure of merit only. Every figure marked f13 rests on it, and
   the panel shows the caveat wherever one of them is shown (the holder's
   choice, 2026-12-08). F-E10, the pack-layout finding that kept these
   figures off the Build tab, was closed by CHG-063.
   ===================================================================== */
import { PACK_CELL } from "../../engine/battery-thermal.js";
import { CONFIGURATIONS } from "../../engine/configuration.js";
import { convertDisplay } from "../../lib/units.js";

export const PACK_TITLE = "Battery pack — the sized cells, module by module";

/* The only sizing-result fields the pack view reads. */
export const PACK_FIELDS = Object.freeze([
  "r2Converged", "Nseries", "Npar", "Ncells", "PackV", "PackAh", "PackUsablekWh", "PackInstalledkWh",
  "Wbat", "Phov", "Pcr", "CrateHov", "CrateCr", "Pheat", "PheatCruise", "cellPeakC", "cellDTHoverK",
  "bmsMassKg", "btmsMassKg", "packMountMassKg", "packContainmentKg", "packSystemsMassKg",
  "packSizedBy", "emergencyPackKWh",
]);
export function psr(SR, k) {
  if (!PACK_FIELDS.includes(k)) throw new Error(`pack view: sizing field "${k}" is not in PACK_FIELDS`);
  return SR?.[k];
}

/* The layouts whose pack the view draws: the six the Build tab builds. */
export const PACK_LAYOUTS = Object.freeze(["liftcruise", "multicopter", "sideBySide", "hybridPusher", "hybrid", "tiltrotor"]);

/* X-57 module: 16 series groups (Clarke 2024, NTRS 20240003364, p. 5). */
export const MODULE_SERIES = 16;
/* Drawn: 0.5 mm between cans, as NASA's design for safe high-power
   batteries spaces its cells, in mica paper sleeves joined by Ni-201 bus
   (Darcy et al., Driving Design Factors for Safe, High Power Batteries for
   Space Applications, NTRS 20180004170). */
export const CELL_GAP_MM = 0.5;
/* Drawn: a parallel group laid out about 2.5 times as long as it is wide. */
const GROUP_ASPECT = 2.5;
/* Drawn: module walls, plates and the gaps the tray leaves (mm). */
const WALL_MM = 6, PLATE_MM = 4, LID_MM = 8, MOD_GAP_MM = 30, SPINE_MM = 120;

export const F13_CAVEAT = "F-13 (open): the hover power these figures rest on is the rotors' shaft power divided by "
  + "the figure of merit only. No motor, inverter or bus efficiency stands between it and the pack, so the pack's "
  + "hover current and heat may read low. The audit's agent-reported, unverified estimate: hover current 6.5–15.6 % "
  + "low, heat 13–34 % low, mission energy about 1 % low.";

const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/* A figure in the page's system: SI as worked, the other through the unit table (src/lib/units.js). */
function shown(v, dp, unit, system) {
  if (v == null || !isFinite(v)) return { text: "—", value: null, unit };
  const c = convertDisplay(fixed(v, dp), unit, system);
  return { text: `${c.value}${c.unit ? ` ${c.unit}` : ""}`, value: c.value, unit: c.unit };
}

/* 222 in series as 13 × 16S + 1 × 14S: whole X-57 modules, then the rest. */
export function moduleSplit(Ns) {
  const full = Math.floor(Ns / MODULE_SERIES), rest = Ns - full * MODULE_SERIES;
  return [...Array(full).fill(MODULE_SERIES), ...(rest > 0 ? [rest] : [])];
}

/* Drawn: a parallel group as cols (along the module) × rows (across). */
export function groupGrid(Np) {
  const cols = Math.max(1, Math.round(Math.sqrt(Np / GROUP_ASPECT)));
  return { cols, rows: Math.ceil(Np / cols) };
}

/* Drawn: the tray. Modules lie flat with their long side across the pack,
   in two columns either side of a bus-bar spine, one layer up to eight
   modules and two above. The string snakes through them so it starts and
   ends at the junction box at the front. Metres, pack frame: x forward
   (the junction box at x < 0), y up, z to the side. */
export function packLayout(Ns, Np) {
  const split = moduleSplit(Ns), g = groupGrid(Np);
  const pitch = (PACK_CELL.diameterMm + CELL_GAP_MM) / 1000;
  const perRowMax = Math.ceil(MODULE_SERIES / 2);
  const modU = perRowMax * g.cols * pitch + 2 * WALL_MM / 1000;          // along the module, across the pack
  const modV = 2 * g.rows * pitch + 2 * WALL_MM / 1000;                  // across the module, along the pack
  const modH = (PACK_CELL.heightMm + 2 * PLATE_MM + WALL_MM) / 1000;
  const n = split.length, cols = n > 2 ? 2 : 1, layers = n > 8 ? 2 : 1;
  const perLayer = Math.ceil(n / layers), rowsN = Math.ceil(perLayer / cols);
  const gap = MOD_GAP_MM / 1000, spine = SPINE_MM / 1000;
  const slots = [];
  for (let L = 0; L < layers; L++) {
    const order = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rowsN; r++) order.push({ c, r: c % 2 ? rowsN - 1 - r : r });
    if (L % 2) order.reverse();
    for (const o of order) if (slots.length < n) slots.push({ ...o, L });   // a lower layer fills before the next: nothing stands over a gap
  }
  const modules = split.map((s, i) => {
    const { c, r, L } = slots[i];
    const side = cols === 1 ? 1 : c === 0 ? -1 : 1;
    const cx = r * (modV + gap) + modV / 2;
    const cz = cols === 1 ? 0 : side * (spine / 2 + modU / 2);
    const cy = L * (modH + gap) + modH / 2;
    /* both terminals on the end that faces the spine: the groups snake out and back */
    const tz = cols === 1 ? -modU / 2 : cz - side * modU / 2;
    return { index: i, series: s, cells: s * Np, col: c, row: r, layer: L, side,
             center: [cx, cy, cz], size: [modV, modH, modU],
             plus: [cx - modV / 4, cy + modH / 2, tz], minus: [cx + modV / 4, cy + modH / 2, tz] };
  });
  const len = rowsN * (modV + gap) - gap, wid = cols === 1 ? modU : 2 * modU + spine, hgt = layers * (modH + gap) - gap;
  const box = { x0: -0.02, x1: len + 0.02, y0: -0.01, y1: hgt + LID_MM / 1000, z0: -wid / 2 - 0.02, z1: wid / 2 + 0.02 };
  const jb = { center: [-0.16, 0.09, 0], size: [0.24, 0.18, Math.min(0.6, wid * 0.8)] };
  const jbPlus = [jb.center[0] + jb.size[0] / 2, 0.12, -0.06], jbMinus = [jb.center[0] + jb.size[0] / 2, 0.12, 0.06];
  /* bus bars: the junction box's + to module 1's +, each module's − to the next module's +, the last − back */
  const hop = (a, b) => [a, [a[0], Math.max(a[1], b[1]) + 0.03, a[2]], [b[0], Math.max(a[1], b[1]) + 0.03, b[2]], b];
  const bars = [{ from: "junction box +", to: "module 1 +", path: hop(jbPlus, modules[0].plus) }];
  for (let i = 0; i + 1 < modules.length; i++)
    bars.push({ from: `module ${i + 1} −`, to: `module ${i + 2} +`, path: hop(modules[i].minus, modules[i + 1].plus) });
  bars.push({ from: `module ${modules.length} −`, to: "junction box −", path: hop(modules[modules.length - 1].minus, jbMinus) });
  return { split, group: g, pitch, modules, bars, box, jb, jbPlus, jbMinus, dims: [box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0],
           cellD: PACK_CELL.diameterMm / 1000, cellH: PACK_CELL.heightMm / 1000 };
}

/* Drawn: where each cell of a module stands, which way up, and the nickel
   plates. The parallel groups snake out along the module and back, so the
   module's string starts and ends at the spine end. Neighbouring groups
   stand opposite ways up, so a flat plate joins one group's + to the
   next one's -; the plates alternate bottom and top, the first at the
   bottom, which leaves group 1's + and the last group's - free on top,
   under the module's + and - terminals. */
export function moduleCells(m, lay) {
  const { group: g, pitch } = lay, s = m.series, perGroup = m.cells / s, perRow = Math.ceil(s / 2), side = m.side;
  const [mx] = m.center, tz = m.plus[2], wall = WALL_MM / 1000;
  const gx = (half) => mx - m.size[0] / 2 + wall + half * g.rows * pitch;
  const gz = (j) => tz + side * (wall + j * g.cols * pitch);
  const groups = [], cells = [];
  for (let k = 0; k < s; k++) {
    const half = k < perRow ? 0 : 1, j = half ? s - 1 - k : k, plusUp = k % 2 === 0;
    const x0 = gx(half), z0 = gz(j);
    groups.push({ k, half, j, plusUp, x0, x1: x0 + g.rows * pitch, za: z0, zb: z0 + side * g.cols * pitch });
    for (let q = 0; q < perGroup; q++) {
      const i = Math.floor(q / g.cols), c = q % g.cols;
      cells.push({ group: k, x: x0 + (i + 0.5) * pitch, z: z0 + side * (c + 0.5) * pitch, plusUp });
    }
  }
  const plates = groups.slice(0, -1).map((a, k) => ({ k, top: k % 2 === 1, a, b: groups[k + 1] }));
  return { groups, cells, plates, zIn: tz, zOut: gz(perRow) + side * wall };
}

/* ── the plan ── */
export function packPlan(params, SR, system = "SI") {
  const key = params?.configType;
  const layout = (CONFIGURATIONS[key]?.label ?? String(key ?? "this layout")).split(" —")[0];   // as the build lab names it
  if (!PACK_LAYOUTS.includes(key))
    return { ready: false, kind: "not-yet", layout, text: `The pack view draws the six eVTOL layouts; ${layout} is not one of them yet.` };
  if (!psr(SR, "r2Converged"))
    return { ready: false, kind: "not-converged", layout, text: "The sizing has not converged, so there is no pack to draw. Change the inputs until it converges." };
  const Ns = psr(SR, "Nseries"), Np = psr(SR, "Npar"), Ncells = psr(SR, "Ncells");
  if (![Ns, Np, Ncells].every((x) => Number.isInteger(x) && x > 0) || Ns * Np !== Ncells)
    return { ready: false, kind: "no-pack", layout, text: "The sizing gave no whole cell count, so there is no pack to draw." };

  const C = PACK_CELL, te = psr(SR, "emergencyPackKWh") != null;
  const lay = packLayout(Ns, Np);
  const Vstr = Ns * C.vNom, Ihov = te ? null : psr(SR, "Phov") * 1000 / Vstr, Icr = te ? null : psr(SR, "Pcr") * 1000 / Vstr;
  const nameplate = Ns * Np * C.whNom / 1000;
  const cellsKg = Ncells * C.massKg, Wbat = psr(SR, "Wbat");
  const f = (v, dp, unit) => shown(v, dp, unit, system);
  const rows = [];
  /* basis: sized | datasheet | derived | drawn.  f13: rests on the hover power. */
  const row = (group, key, label, value, how, basis, f13 = false) => rows.push({ group, key, label, ...value, how, basis, f13 });

  row("Cell", "cell", "Cell", { text: C.name }, C.source, "datasheet");
  row("Cell", "cellV", "Voltage: nominal / charged / cut-off", { text: `${fixed(C.vNom, 1)} / ${fixed(C.vMax, 1)} / ${fixed(C.vMin, 1)} V` }, "datasheet", "datasheet");
  row("Cell", "cellAh", "Capacity, typical", f(C.ahNom, 1, "Ah"), `datasheet (minimum ${fixed(C.ahMin, 2)} Ah)`, "datasheet");
  row("Cell", "cellWh", "Energy", f(C.whNom, 1, "Wh"), "datasheet", "datasheet");
  row("Cell", "cellR", "DC resistance at 50 % charge", f(C.rDcOhm * 1000, 1, "mΩ"), "datasheet", "datasheet");
  row("Cell", "cellI", "Continuous discharge", f(C.iContA, 0, "A"), "datasheet", "datasheet");
  row("Cell", "cellKg", "Mass, maximum", f(C.massKg, 3, "kg"), "datasheet", "datasheet");
  row("Cell", "cellSize", "Diameter × length", { text: `${f(C.diameterMm, 2, "mm").value} × ${f(C.heightMm, 2, "mm").text}` }, "datasheet, maximum", "datasheet");
  row("Cell", "cellSE", "Specific energy", f(C.whPerKg, 0, "Wh/kg"), "datasheet", "datasheet");

  row("Layout", "Ns", "Cells in series", { text: String(Ns) }, "sizer: Nseries = its 800 V target ÷ cell V, rounded", "sized");
  row("Layout", "Np", "Cells in parallel", { text: String(Np) }, "sizer: Npar = nameplate energy ÷ (Nseries × cell V × cell Ah), rounded up", "sized", true);
  row("Layout", "Ncells", "Cells", { text: Ncells.toLocaleString("en-US") }, "sizer: Ncells = Nseries × Npar", "sized", true);
  const nFull = lay.split.filter((s) => s === MODULE_SERIES).length, odd = lay.split.find((s) => s !== MODULE_SERIES);
  row("Layout", "modules", "Modules", { text: `${nFull} × ${MODULE_SERIES}S${odd ? ` + 1 × ${odd}S (uneven)` : ""}` },
    `${MODULE_SERIES} series groups to a module, as NASA's X-57 (NTRS 20240003364)`, "derived");
  row("Layout", "moduleV", `${MODULE_SERIES}S module: nominal / charged`, { text: `${fixed(MODULE_SERIES * C.vNom, 1)} / ${fixed(MODULE_SERIES * C.vMax, 1)} V` }, `${MODULE_SERIES} × cell V`, "derived");
  if (odd) row("Layout", "oddV", `${odd}S module: nominal / charged`, { text: `${fixed(odd * C.vNom, 1)} / ${fixed(odd * C.vMax, 1)} V` }, `${odd} × cell V`, "derived");
  row("Layout", "moduleE", `${MODULE_SERIES}S module energy`, f(MODULE_SERIES * Np * C.whNom / 1000, 2, "kWh"), `${MODULE_SERIES} × Npar × cell Wh`, "derived", true);

  row("Pack", "PackV", "Voltage, nominal", f(psr(SR, "PackV"), 0, "V"), "sizer: PackV = Nseries × cell V", "sized");
  row("Pack", "Vmax", "Voltage, charged / at cut-off", { text: `${fixed(Ns * C.vMax, 1)} / ${fixed(Ns * C.vMin, 1)} V` }, "Nseries × cell V charged, cut-off", "derived");
  row("Pack", "PackAh", "Capacity", f(psr(SR, "PackAh"), 1, "Ah"), "sizer: PackAh = Npar × cell Ah", "sized", true);
  row("Pack", "nameplate", "Energy the cells hold (nameplate)", f(nameplate, 1, "kWh"), "Ncells × cell Wh", "derived", true);
  row("Pack", "PackInstalledkWh", "Energy the sizing needs installed", f(psr(SR, "PackInstalledkWh"), 1, "kWh"), "sizer: W_bat × derated specific energy", "sized", true);
  row("Pack", "PackUsablekWh", "Energy the mission may spend", f(psr(SR, "PackUsablekWh"), 1, "kWh"), "sizer: total less the state-of-charge floor", "sized", true);
  row("Pack", "Rpack", "Resistance", f(C.rDcOhm * Ns / Np * 1000, 1, "mΩ"), "cell DC resistance × Nseries ÷ Npar (as the sizer's heat)", "derived", true);
  row("Pack", "Wbat", "Battery mass the sizer books", f(Wbat, 1, "kg"), `sizer: W_bat, at ${f(psr(SR, "PackInstalledkWh") * 1000 / Wbat, 0, "Wh/kg").text} installed`, "sized", true);
  row("Pack", "cellsKg", "The same cells at the datasheet's mass", f(cellsKg, 1, "kg"), `Ncells × ${f(C.massKg * 1000, 0, "g").text}, maximum`, "derived", true);
  row("Pack", "packSizedBy", "What sized the pack", { text: String(psr(SR, "packSizedBy") ?? "—") }, "sizer", "sized", true);

  if (!te) {
    row("Hover", "Ihov", "Pack current", f(Ihov, 0, "A"), "hover power ÷ (Nseries × cell V)", "derived", true);
    row("Hover", "IcellHov", "Current per cell", f(Ihov / Np, 1, "A"), `÷ Npar; the cell is rated ${C.iContA} A continuous`, "derived", true);
    row("Hover", "CrateHov", "C-rate on rated capacity", { text: `${fixed(psr(SR, "CrateHov"), 2)} C` }, "sizer: CrateHov", "sized", true);
    row("Hover", "Pheat", "Ohmic heat in the cells", f(psr(SR, "Pheat") / 1000, 1, "kW"), "sizer: I² × pack resistance", "sized", true);
    row("Hover", "cellPeakC", "Cell temperature, end of the hovers", { text: `${fixed(psr(SR, "cellPeakC"), 1)} °C (+${fixed(psr(SR, "cellDTHoverK"), 1)} K)` }, "sizer: lumped pack, cooling on", "sized", true);
    row("Cruise", "Icr", "Pack current", f(Icr, 0, "A"), "cruise power ÷ (Nseries × cell V)", "derived", true);
    row("Cruise", "CrateCr", "C-rate on rated capacity", { text: `${fixed(psr(SR, "CrateCr"), 2)} C` }, "sizer: CrateCr", "sized", true);
    row("Cruise", "PheatCruise", "Ohmic heat in the cells", f(psr(SR, "PheatCruise") / 1000, 2, "kW"), "sizer: I² × pack resistance", "sized", true);
  }
  row("Pack systems", "bmsMassKg", "Battery management (BMS)", f(psr(SR, "bmsMassKg"), 1, "kg"), "sizer: engine/battery-thermal.js", "sized", true);
  row("Pack systems", "btmsMassKg", "Cooling (BTMS)", f(psr(SR, "btmsMassKg"), 1, "kg"), "sizer: from the heat it rejects (engine/battery-thermal.js); not drawn until the cooling analysis", "sized", true);
  row("Pack systems", "packMountMassKg", "Mounts", f(psr(SR, "packMountMassKg"), 1, "kg"), "sizer: crash load factors (EASA MOC VTOL.2325)", "sized", true);
  row("Pack systems", "packContainmentKg", "Containment", f(psr(SR, "packContainmentKg"), 1, "kg"), "sizer: engine/battery-thermal.js", "sized", true);
  row("Pack systems", "packSystemsMassKg", "Pack systems, total", f(psr(SR, "packSystemsMassKg"), 1, "kg"), "sizer: the four above", "sized", true);
  row("As drawn", "dims", "Tray, length × height × width", { text: `${lay.dims.map((d) => f(d, 2, "m").value).join(" × ")} ${f(1, 2, "m").unit}` },
    `drawn: cells ${f(CELL_GAP_MM, 1, "mm").text} apart (NASA, Darcy et al., NTRS 20180004170), modules either side of a bus-bar spine`, "drawn", true);

  /* the parts a click names: what each is, sized or drawn, and its figures */
  const mod = (s) => `${s}S${Np}P`;
  const parts = {
    cell: { title: `Cell · ${C.name}`, basis: "datasheet", rows: rows.filter((r) => r.group === "Cell").map((r) => [r.label, r.text]) },
    group: { title: `Parallel group · ${Np} cells`, basis: "sized",
      rows: [["Cells in parallel", String(Np)], ["Capacity", f(Np * C.ahNom, 1, "Ah").text], ["Voltage, nominal", `${fixed(C.vNom, 1)} V`],
             ...(te ? [] : [["Hover current per cell", f(Ihov / Np, 1, "A").text]]), ["Laid out", `${lay.group.cols} × ${lay.group.rows} (drawn)`]] },
    plate: { title: "Series links · nickel plates", basis: "drawn",
      rows: [["Joins", "each parallel group's + to the next one's −, bottom and top in turn"], ["Leaves free", "group 1's + and the last group's −, under the module's terminals"], ["Section", "drawn, not sized"], ["Follows", "NASA's Ni-201 bus (Darcy et al., NTRS 20180004170)"]] },
    module: { title: `Module · ${mod(MODULE_SERIES)}`, basis: "derived",
      rows: [["Cells", (MODULE_SERIES * Np).toLocaleString("en-US")], ["Voltage, nominal / charged", `${fixed(MODULE_SERIES * C.vNom, 1)} / ${fixed(MODULE_SERIES * C.vMax, 1)} V`],
             ["Energy", f(MODULE_SERIES * Np * C.whNom / 1000, 2, "kWh").text], ["How many", String(nFull)], ["Cells sleeved", "in mica paper, as NASA's design (drawn)"]] },
    ...(odd ? { oddModule: { title: `Module · ${mod(odd)} (uneven)`, basis: "derived",
      rows: [["Cells", (odd * Np).toLocaleString("en-US")], ["Voltage, nominal / charged", `${fixed(odd * C.vNom, 1)} / ${fixed(odd * C.vMax, 1)} V`],
             ["Energy", f(odd * Np * C.whNom / 1000, 2, "kWh").text], ["Why uneven", `${Ns} = ${nFull} × ${MODULE_SERIES} + ${odd}; the sizer's count is drawn as it is`]] } } : {}),
    sense: { title: "Cell-monitoring board", basis: "drawn",
      rows: [["One per module", "reads each parallel group's voltage and temperatures"], ["Links", "daisy-chained to the BMS in the junction box"],
             ["BMS mass (sized)", f(psr(SR, "bmsMassKg"), 1, "kg").text], ["Follows", "X-57: two temperature sensors and a voltage sensor per brick, a daisy-chained serial link (NTRS 20240003364)"]] },
    busbar: { title: "Module bus bars", basis: "drawn",
      rows: [["Carry", te ? "the pack current" : `${f(Ihov, 0, "A").text} in hover, ${f(Icr, 0, "A").text} in cruise`], ["Links", `${lay.bars.length}: the junction box, ${lay.modules.length} modules, back`],
             ["Markers", "conventional current in discharge: in at the junction box's −, through the modules, out at its +"], ["Section", "drawn, not sized"]] },
    junction: { title: "Junction box", basis: "drawn",
      rows: [["Contactors", "the main battery contactors, with a pre-charger"], ["Also", "a lock-out fuse, a current sensor, an isolation monitor, the BMS"],
             ["Out", "two high-voltage connectors and a low-voltage one"], ["Follows", "X-57's battery control module: BMS, contactors, high-voltage distribution (NTRS 20240003364)"], ["Sizes", "drawn, not sized"]] },
    tray: { title: "Enclosure", basis: "sized",
      rows: [["Containment (sized)", f(psr(SR, "packContainmentKg"), 1, "kg").text], ["Mounts (sized)", f(psr(SR, "packMountMassKg"), 1, "kg").text],
             ["Shape", "tray, lid and vent valve, drawn"], ["Size as drawn", rows.find((r) => r.key === "dims").text]] },
  };

  /* the words on the parts in the 3D view, and the two currents its flow markers run at */
  const labels = {
    module: `Module 1 · ${mod(lay.split[0])} · ${fixed(lay.split[0] * C.vNom, 1)} V`,
    ...(odd ? { oddModule: `Module ${lay.split.length} · ${mod(odd)} · uneven` } : {}),
    junction: "Junction box", cell: `Cell · ${C.name.replace(/^Molicel /, "")}`,
    busbar: te ? "Bus bars" : `Bus bars · ${f(Ihov, 0, "A").text} in hover`,
    tray: `Tray · ${rows.find((r) => r.key === "dims").text}`,
  };
  const flow = te ? null : { hover: Ihov, cruise: Icr, hoverText: f(Ihov, 0, "A").text, cruiseText: f(Icr, 0, "A").text };

  return {
    ready: true, layout, system, te, caveat: F13_CAVEAT, rows, parts, layout3d: lay, labels, flow,
    headline: `${Ns}S${Np}P · ${Ncells.toLocaleString("en-US")} cells · ${f(psr(SR, "PackV"), 0, "V").text} · ${f(nameplate, 1, "kWh").text}`,
    notes: [
      te ? "Turboelectric: the generator flies the mission, and the pack is sized for the emergency landing, so no hover or cruise current is drawn from it here." : null,
      odd ? `${Ns} cells in series is not a whole number of ${MODULE_SERIES}S modules: the last module is ${odd}S, drawn as the sizer counted.` : null,
      cellsKg > Wbat ? `The sizer books ${f(Wbat, 0, "kg").text} for these cells; at the datasheet's maximum they weigh ${f(cellsKg, 0, "kg").text}.` : null,
      "Bus-bar sections, the junction box parts, the tray and the cell spacing are drawn, not sized; cooling hardware is not drawn yet.",
    ].filter(Boolean),
  };
}
