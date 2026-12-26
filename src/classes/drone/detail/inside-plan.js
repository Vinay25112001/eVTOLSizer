/* =====================================================================
   DRONE IN DETAIL · SEE INSIDE — the plan (pure: no React, no DOM, no three.js)
   =====================================================================
   The first view of the drone Build tab's "Drone in detail" panel
   (CHG-097): the sized drone in 3D, its shells made see-through and its
   parts pulled apart, each part named with its mass and where that mass
   comes from, and the all-up mass split part by part. Every number and
   sentence the panel shows is made here, from the one design the drone
   studio reads (design-state.js). The 3D scene (inside-scene.js) takes
   its see-through and pull-apart rules from here and adds only drawing.

   WHERE EACH MASS COMES FROM, by its basis:
     published  the maker's catalogue figure: motor, speed controller,
                cell, power module
     declared   a number the design states: the propeller mass (UIUC
                publishes none), the pack's overhead, the structure, the
                avionics, the mission's payload
     drawn      a shape only, not a catalogue part: its mass is inside a
                declared one, or the sizing books none (N-214)
   The rows are the sizer's own mass breakdown (sizing.js massBreakdown),
   with the battery split as battery.js assembles it, cells × (1 +
   the declared overhead); they add up to the sizer's all-up mass.

   PULLING THE PARTS APART follows the conventions Li, Agrawala, Curless
   and Salesin distilled from technical illustration ("Automated
   generation of interactive 3D exploded view diagrams", ACM Transactions
   on Graphics 27(3), article 101, 2008, § 3.1 and § 4.1): parts move in
   directions they are not blocked in; along a few canonical axes only,
   here the drone's vertical and each arm's own line; a part's offset is
   counted from the larger part it sits on, so a propeller rides with its
   motor and a motor with its arm; and parts move no further than it takes
   to see them. The offsets in PULL_APART are this view's drawing choices.

   SEEING THROUGH. The same paper's introduction names transparency, with
   cutaways, as a way to show inner parts in place. Only shells with a
   modelled inside go see-through: the motor's bell over its stator (to
   its published size), the centre plates over the stack between them,
   and the pack's wrap and straps over its cells.

   Analysis only: nothing here changes the design or the sizing.
   ===================================================================== */
import { convertDisplay, convertText } from "../../../lib/units.js";
import { partFacts, isFourInOne } from "../build-fly/build-steps.js";

export const DETAIL_TITLE = "Drone in detail";
/* The panel's views, in the user's order (2026-12-24). */
export const DETAIL_MODES = Object.freeze([["inside", "See inside"], ["flight", "Estimate flight"], ["build", "Build it"], ["load", "Load a part"]]);
export const INSIDE_CAVEAT = "A drawing of the sized design: each part says what is drawn to its published size and what is "
  + "only drawn. The masses are the sizer's own. Nothing here changes the sizing.";
export const INSIDE_LEGEND = "Solid bars are the makers' published masses; hatched bars are masses the design declares.";

/* The only fields of the design this view reads (partFacts included). */
export const INSIDE_FIELDS = Object.freeze({
  result: ["status", "massKg", "massBreakdown", "rotors"],
  selection: ["powerModule"],
  built: ["motor", "propeller", "esc", "cell", "pack"],
  v: ["propellerMassG", "structureMassKg", "avionicsMassKg", "avionicsPowerW", "payloadKg"],
});
export function insideField(design, part, key) {
  if (!INSIDE_FIELDS[part]?.includes(key)) throw new Error(`see inside: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

/* The spec sheet's mass categories (BuildTab.jsx MASS_COLOURS); the power
   module, which the spec sheet lists without a colour (N-216), gets its own. */
export const MASS_CATEGORIES = Object.freeze({
  Battery: "#e0574a", Propulsion: "#f2a33c", Structure: "#9b8cff", Avionics: "#54c7a8", Payload: "#4ea1ff", "Power module": "#8b96a5",
});
const NOUN = { Battery: "battery", Propulsion: "propulsion", Structure: "structure", Avionics: "avionics", Payload: "payload", "Power module": "power module" };

/* What a mass row or a tapped part selects, and the 3D groups it lights. */
export const SELECT_GROUPS = Object.freeze({
  structure: Object.freeze(["plates", "standoffs", "arms", "gear"]),
  powerModule: Object.freeze([]),
});
export const groupsOf = (key) => SELECT_GROUPS[key] ?? (key ? [key] : []);

/* ── SEE-THROUGH: the shells, by 3D group and mesh name (drone-parts.js) ── */
export const SEE_THROUGH = Object.freeze({
  motors: Object.freeze(["motor-base", "bell", "bell-cap"]),
  plates: "all",
  pack: "all",
});
export const SEE_THROUGH_FLOOR = 0.12;                 // the least opacity a shell is drawn at
export const isShell = (groupKey, meshName) => {
  const s = SEE_THROUGH[groupKey];
  return s === "all" || (Array.isArray(s) && s.includes(meshName));
};
const clamp01 = (f) => Math.min(1, Math.max(0, Number(f) || 0));
export const seeThroughOpacity = (f) => 1 - (1 - SEE_THROUGH_FLOOR) * clamp01(f);

/* ── PULL APART: per 3D group, the vertical move of a part above the arm
   plane and of one below it (in units of a quarter of the drone's drawn
   height), and whether it rides its arm out along the arm's own line (a
   quarter of the arm length). Stacked parts move further than the part
   they sit on: propeller 1.2 over motor 0.6 over arm 0; pack and cells
   2.0 and avionics 1.6 over the top plate's 1.0; the bottom plate is the
   base and stays; the landing gear and payload drop below it. A board in
   the stack (a 4-in-1 speed controller, a distribution board) lifts into
   the space the top plate leaves. ── */
export const PULL_APART = Object.freeze({
  props:     Object.freeze({ above: 1.2, below: -1.2, arm: true }),
  motors:    Object.freeze({ above: 0.6, below: -0.6, arm: true }),
  escs:      Object.freeze({ above: 0.35, below: 0.45, arm: true }),
  arms:      Object.freeze({ above: 0, below: 0, arm: true }),
  plates:    Object.freeze({ above: 1.0, below: 0, arm: false }),
  standoffs: Object.freeze({ above: 0, below: 0, arm: false }),
  pdb:       Object.freeze({ above: 0.45, below: 0.45, arm: false }),
  cells:     Object.freeze({ above: 2.0, below: 2.0, arm: false }),
  pack:      Object.freeze({ above: 2.0, below: 2.0, arm: false }),
  avionics:  Object.freeze({ above: 1.6, below: 1.6, arm: false }),
  gear:      Object.freeze({ above: -0.7, below: -0.7, arm: false }),
  payload:   Object.freeze({ above: -1.5, below: -1.5, arm: false }),
});
export const PULL_APART_UNITS = Object.freeze({ vertical: 0.25, alongArm: 0.25, cameraBack: 0.6 });
/* A part's offset when pulled fully apart, from its centre at home (three's
   axes: y up, the arm plane at y = 0). A part rides its arm only if its
   centre lies outside the body: a board in the stack does not. */
export function pullApartOffset(groupKey, centre, { bodyRadiusM, armLengthM, heightM }) {
  const r = PULL_APART[groupKey];
  if (!r) return { x: 0, y: 0, z: 0 };
  const h = Math.hypot(centre.x, centre.z);
  const out = r.arm && h > bodyRadiusM ? (PULL_APART_UNITS.alongArm * armLengthM) / h : 0;
  const up = (centre.y >= 0 ? r.above : r.below) * PULL_APART_UNITS.vertical * heightM;
  return { x: centre.x * out, y: up, z: centre.z * out };
}
export const INSIDE_DEFAULTS = Object.freeze({ seeThrough: 0.35, pullApart: 0, names: true });

/* ── Figures ── */
export const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const kg = (x, system) => shown(x, 3, "kg", system);
const pct = (x, dp = 1) => `${fixed(100 * x, dp)} %`;

/* ── The plan ── */
export function insidePlan(design, airframe, system = "SI") {
  const status = insideField(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The drone is shown in detail once the sizing converges. Review & fly says why it has not." };
  if (!airframe)
    return { ready: false, kind: "no-airframe", text: "Pick a frame whose rotor count matches the sizing, and the drone is shown in detail here." };

  const T = (s) => convertText(s, system);
  const total = insideField(design, "result", "massKg"), mb = insideField(design, "result", "massBreakdown");
  const N = insideField(design, "result", "rotors"), u = mb.perUnit;
  const motor = insideField(design, "built", "motor"), esc = insideField(design, "built", "esc");
  const cell = insideField(design, "built", "cell"), pack = insideField(design, "built", "pack");
  const pm = insideField(design, "selection", "powerModule");
  const propG = insideField(design, "v", "propellerMassG");
  const four = isFourInOne(esc);

  const cellsKg = (mb.packs * pack.cellsMassG) / 1000;
  const ROWS = [
    { key: "cells", label: "Battery cells", category: "Battery", basis: "published", kg: cellsKg },
    { key: "pack", label: "Pack overhead", category: "Battery", basis: "declared", kg: mb.batteryKg - cellsKg },
    { key: "motors", label: "Motors", category: "Propulsion", basis: "published", kg: N * u.motorKg },
    { key: "props", label: "Propellers", category: "Propulsion", basis: "declared", kg: N * u.propellerKg },
    { key: "escs", label: "Speed controllers", category: "Propulsion", basis: "published", kg: N * u.escKg },
    { key: "powerModule", label: "Power module", category: "Power module", basis: "published", kg: mb.powerModuleKg },
    { key: "structure", label: "Structure", category: "Structure", basis: "declared", kg: mb.structureKg },
    { key: "avionics", label: "Avionics", category: "Avionics", basis: "declared", kg: mb.avionicsKg },
    { key: "payload", label: "Payload", category: "Payload", basis: "declared", kg: mb.payloadKg },
  ];
  const rows = ROWS.filter((r) => r.kg > 0)
    .map((r) => ({ ...r, share: r.kg / total, colour: MASS_CATEGORIES[r.category], value: kg(r.kg, system), shareText: pct(r.kg / total) }))
    .sort((a, b) => b.kg - a.kg);
  const categories = Object.keys(MASS_CATEGORIES).map((c) => ({ category: c, kg: ROWS.filter((r) => r.category === c).reduce((s, r) => s + r.kg, 0) }));
  const top = categories.reduce((a, b) => (b.kg > a.kg ? b : a));
  const title = `${kg(total, system)} all up, and ${pct(top.kg / total, 0)} of it is ${NOUN[top.category]}`;
  const massHeading = `Where the ${kg(total, system)} go`;

  /* What each part's card says about its mass. */
  /* One mass each, or, where the maker publishes several, the lightest (the one the sizer books) and the rest. */
  /* Grams in the page's own units: convertText leaves "g" alone on purpose (it cannot tell grams from a load factor), so it is converted here. */
  const g = (x) => shown(x, 0, "g", system);
  const each = (m) => {
    if (m && typeof m === "object") {
      const vals = Object.values(m).filter((x) => typeof x === "number");
      if (vals.length) return `${g(Math.min(...vals))} each, the lightest of the masses the maker publishes (${vals.map(g).join(" / ")})`;
    }
    return m == null ? "no mass published" : `${g(m)} each, the maker's published mass`;
  };
  /* The motor as sizing.js unitMass() books it: the with-cables figure where the maker publishes one, else the bare motor. */
  const motorEach = (m) => (m?.mass_g_with_cables != null
    ? `${g(m.mass_g_with_cables)} each with its cables, the maker's published mass${m.mass_g != null ? ` (${g(m.mass_g)} bare)` : ""}`
    : m?.mass_g != null ? `${g(m.mass_g)} each, the maker's published mass of the bare motor (no with-cables figure is published)` : "no mass published");
  const structureLine = `inside the ${kg(mb.structureKg, system)} structure the design declares`;
  const MASS_LINE = {
    motors: [`${kg(N * u.motorKg, system)} for ${N}: ${motorEach(motor)}`, "published"],
    props: [`${kg(N * u.propellerKg, system)} for ${N}: ${g(propG)} each, declared in the design (UIUC publishes no propeller mass)`, "declared"],
    escs: [`${kg(N * u.escKg, system)} for ${N}: ${each(esc?.mass_g)}`
      + (four ? "; a 4-in-1 board is booked once per motor, not once per board (N-215, open)" : ""), "published"],
    cells: [`${kg(cellsKg, system)} for ${mb.packs * pack.cellCount} cells: ${each(cell?.mass_g)}`, "published"],
    pack: [`${kg(mb.batteryKg - cellsKg, system)}: the ${pct(pack.overheadFraction, 0)} the design declares for interconnect, BMS, case and wiring`, "declared"],
    plates: [structureLine, "drawn"], standoffs: [structureLine, "drawn"], arms: [structureLine, "drawn"], gear: [structureLine, "drawn"],
    pdb: ["not booked: the sizing counts no part and no mass for it (N-214, open)", "drawn"],
    avionics: [`${kg(mb.avionicsKg, system)}, declared: no flight controller is picked yet`, "declared"],
    payload: [`${kg(mb.payloadKg, system)}, the mission's`, "declared"],
    structure: [`${kg(mb.structureKg, system)}, declared as one mass for the whole frame`, "declared"],
    powerModule: [`${kg(mb.powerModuleKg, system)}, the maker's published mass`, "published"],
  };
  /* partFacts' own mass rows give way to the line above, which says the same with its basis. */
  const OWN_MASS_ROWS = new Set(["mass", "mass, each", "counted", "the sizing counts the frame as one declared structure mass"]);
  const cards = {};
  for (const key of Object.keys(MASS_LINE)) {
    const [mass, basis] = MASS_LINE[key];
    let base;
    if (key === "structure") base = { title: "Frame: centre plates, arms, standoffs, landing gear", scale: "Drawn: not catalogue parts. The arm length is the airframe builder's.", rows: [] };
    else if (key === "powerModule") base = pm && { title: `${pm.manufacturer} ${pm.model}`, scale: "Not drawn in this view: the sizer books it, the 3D model has no shape for it yet.", rows: [
      ["continuous current", pm.max_continuous_current_a != null ? `${pm.max_continuous_current_a} A` : "not published"],
      ["burst current", pm.max_burst_current_a != null ? `${pm.max_burst_current_a} A` : "not published"],
      ["cells", pm.lipo_cell_range ?? "not published"]] };
    else base = partFacts(key, design, airframe);
    if (!base) continue;
    cards[key] = {
      key, basis, title: T(base.title), mass: T(mass), scale: T(base.scale), groups: groupsOf(key),
      rows: base.rows.filter(([k]) => !OWN_MASS_ROWS.has(k)).map(([k, v]) => [T(k), T(v)]),
    };
  }

  const boards = Math.ceil(N / 4);
  const labels = {
    motors: `Motors ×${N}`, props: `Propellers ×${N}`, escs: four ? (boards > 1 ? `4-in-1 speed controller ×${boards}` : "4-in-1 speed controller") : `Speed controllers ×${N}`,
    cells: `Cells ×${mb.packs * pack.cellCount}`, pack: "Pack wrap and straps", plates: "Centre plates", standoffs: "Standoffs",
    arms: `Arms ×${airframe.arms}`, gear: "Landing gear", pdb: "Power distribution board", avionics: "Flight controller, GPS, receiver", payload: "Payload",
  };
  return { ready: true, title, massHeading, total: kg(total, system), totalKg: total, rows, categories, cards, labels, legend: INSIDE_LEGEND, caveat: INSIDE_CAVEAT };
}
