/* =====================================================================
   DRONE MOTOR WINDING LAYOUT GATE (CHG-114, motor internals part 2)
   =====================================================================
   The drone Build tab's motor cut open colours each tooth's coil by the
   phase it is on. No catalogue entry publishes that; winding-layout.js
   derives it by the star of slots of F. Meier's KTH thesis (2008,
   appendix B.2), and this gate holds it to the thesis:

     1. Meier's worked example, 24 slots and 28 poles: his vector S
        (eq. 3.1), his layout (Figure B.1, step d), kw1 = 0.933.
     2. Meier's Table 3.3, as read off the page image (rows 6 to 36):
        every cell within half a unit of its last printed digit, but the
        five the module names, which this gate shows are not what Cros'
        method gives with its ones spread evenly.
     3. Cros' method (appendix B.1), coded here apart from the module as
        the thesis words it, gives the module's layout for every cell.
     4. Three balanced phases; the counts the method refuses; repeats.
     5. The plan's facts and note, for the sized motor, the 18S24P one, a
        combination beyond the table, and one with no balanced winding.
     6. The panel rendered: each coil in its phase's colour, following
        the theme; the strip of letters and bars; nothing on colour alone.
   Each check was planted to fail (see the CHG-114 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, BLDC_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import * as W from "../src/classes/drone/internals/winding-layout.js";
import * as M from "../src/classes/drone/internals/motor-internals-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const labels = (w) => w.coils.map((c) => c.label);
const ascii = (l) => l.replace(W.PRIME, "'");

/* ── 1. Meier's worked example ── */
console.log("1. Meier's worked example: 24 slots, 28 poles (thesis, eq. 3.1, Figure B.1, p. 36)");
const w24 = W.windingLayout(24, 28);
check("phase A's coil sides are Meier's S of eq. 3.1, slot by slot and sign by sign",
  w24.ok && same([...w24.S], [1, -2, -2, 3, -7, 8, 8, -9, 13, -14, -14, 15, -19, 20, 20, -21]), w24.S?.join(" "));
check("the teeth carry Meier's layout, A A′ C′ C B B′ A′ A C C′ B′ B twice round (Figure B.1, step d)",
  same(labels(w24), [..."A A′ C′ C B B′ A′ A C C′ B′ B".split(" "), ..."A A′ C′ C B B′ A′ A C C′ B′ B".split(" ")])
    && same(W.layoutText(w24), { unit: "A A′ C′ C B B′ A′ A C C′ B′ B", repeats: 2 }), W.layoutText(w24)?.unit);
check("kw1 = (cos 15°)², the pitch factor sin 105° = cos 15° times a distribution factor of cos 15°, and prints 0.933 as the thesis gives it (p. 36)",
  Math.abs(w24.kw1 - Math.cos(Math.PI / 12) ** 2) < 1e-12 && w24.kw1.toFixed(3) === "0.933"
    && Math.abs(w24.kp - Math.cos(Math.PI / 12)) < 1e-12 && Math.abs(w24.kd - Math.cos(Math.PI / 12)) < 1e-12,
  w24.kw1.toFixed(7));

/* ── 2. Table 3.3 ── */
console.log("\n2. Meier's Table 3.3 (double-layer kw1), rows 6 to 36 as read");
const cells = Object.entries(W.MEIER_TABLE_3_3).flatMap(([Q, row]) => Object.entries(row).map(([p, v]) => ({ Q: +Q, p: +p, v, key: `${Q}/${p}` })));
/* Half a unit of the last digit the table prints: 0.866 ±0.0005, 0.76 ±0.005, 0.5 ±0.05. */
const half = (v) => 0.5 * 10 ** -((String(v).split(".")[1] ?? "").length) + 1e-12;
const skip = new Set(W.TABLE_3_3_NOT_REPRODUCED);
const off = cells.filter((c) => !skip.has(c.key)).filter((c) => { const w = W.windingLayout(c.Q, c.p); return !w.ok || Math.abs(w.kw1 - c.v) > half(c.v); });
check("97 cells read; all but the five named are reproduced within half a unit of their last printed digit",
  cells.length === 97 && skip.size === 5 && off.length === 0 && [...skip].every((k) => cells.some((c) => c.key === k)),
  off.map((c) => `${c.key} ${c.v} vs ${W.windingLayout(c.Q, c.p).kw1?.toFixed(4)}`).join("; ") || `${cells.length - skip.size} reproduced`);

/* Cros' method (appendix B.1), as the thesis words it: q = n_u/d in lowest terms; d − n_u zeros and n_u ones, the ones as
   evenly as they go; the sequence repeated Qs/n_u times against the q = 1 distributed winding A C' B A' C B'; the
   conductors at the ones are the teeth's coils, in order. */
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function cros(Qs, poles) {
  const g = gcd(Qs, 3 * poles), nu = Qs / g, d = (3 * poles) / g;
  const seq = new Array(d).fill(0);
  for (let i = 0; i < nu; i++) seq[Math.floor((i * d) / nu)] = 1;
  const dist = ["A", "C'", "B", "A'", "C", "B'"], out = [];
  for (let r = 0; r < Qs / nu; r++) seq.forEach((one, j) => { if (one) out.push(dist[(r * d + j) % 6]); });
  return out;
}
const crosKw1 = (Qs, poles) => {
  const a = (Math.PI * poles) / Qs;
  let re = 0, im = 0, n = 0;
  cros(Qs, poles).forEach((c, k) => { if (c[0] === "A") { const s = c.endsWith("'") ? -1 : 1; re += s * Math.cos(a * k); im += s * Math.sin(a * k); n++; } });
  return (Math.hypot(re, im) / n) * Math.abs(Math.sin(a / 2));
};
const notRep = [...skip].map((k) => { const [Q, p] = k.split("/").map(Number), v = W.MEIER_TABLE_3_3[Q][p], w = W.windingLayout(Q, p);
  return { k, v, kw: w.kw1, cros: crosKw1(Q, p) }; });
check("the five named cells: the module's kw1 is Cros' method's with its ones spread evenly, and differs from the printed one by more than its precision",
  notRep.every((x) => Math.abs(x.kw - x.cros) < 1e-12 && Math.abs(x.kw - x.v) > 10 * half(x.v))
    && notRep.find((x) => x.k === "15/8").kw.toFixed(4) === "0.7109" && notRep.find((x) => x.k === "18/10").kw.toFixed(4) === "0.7352",
  notRep.map((x) => `${x.k}: printed ${x.v}, here ${x.kw.toFixed(4)}`).join("; "));

/* ── 3. Cros' method coded apart ── */
console.log("\n3. Cros' method (appendix B.1), coded here apart from the module");
const combos = [...cells.map((c) => [c.Q, c.p]), [36, 42], [12, 14], [18, 24]];
const crosOff = combos.filter(([Q, p]) => { const w = W.windingLayout(Q, p); return !w.ok || !same(labels(w).map(ascii), cros(Q, p)); });
check("for every cell of the table and the catalogue's 36S42P, Cros' conductors are the module's coils, tooth by tooth",
  crosOff.length === 0 && same(cros(24, 28), labels(w24).map(ascii)), crosOff.map(([Q, p]) => `${Q}/${p}`).join(", ") || `${combos.length} combinations`);

/* ── 4. Three phases; refusals; repeats ── */
console.log("\n4. Three balanced phases, the counts refused, the repeats");
const turn = (v, deg) => { const a = (deg * Math.PI) / 180; return [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)]; };
const close = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9;
const unbal = combos.filter(([Q, p]) => { const w = W.windingLayout(Q, p);
  if (!w.ok) return true;
  const n = (ph) => w.coils.filter((c) => c.phase === ph).length, A = w.sums.A, B = w.sums.B, C = w.sums.C;
  const turned = (close(B, turn(A, -120)) && close(C, turn(A, 120))) || (close(B, turn(A, 120)) && close(C, turn(A, -120)));
  return !(n("A") === Q / 3 && n("B") === Q / 3 && n("C") === Q / 3 && turned && Math.hypot(...A) > 0); });
check("every combination: a third of the coils on each phase, and phases B and C summing to A's sum turned by 120° either way",
  unbal.length === 0, unbal.map(([Q, p]) => `${Q}/${p}`).join(", ") || `${combos.length} combinations`);
const r10 = W.windingLayout(10, 8), r12 = W.windingLayout(12, 12), rOdd = W.windingLayout(12, 13);
check("refused, with the reason: 10 slots (not shared among three phases), 12 slots and 12 poles (every coil on A), odd poles",
  !r10.ok && /do not share among three phases/.test(r10.reason) && !r12.ok && /no balanced three-phase tooth winding \(A 12, B 0, C 0 coils\)/.test(r12.reason)
    && !rOdd.ok && /poles even/.test(rOdd.reason), `${r10.reason} · ${r12.reason}`);
const w36 = W.windingLayout(36, 42), w12 = W.windingLayout(12, 14), w18 = W.windingLayout(18, 24);
check("36 slots and 42 poles is 12 slots and 14 poles three times round, the same kw1; 18 slots and 24 poles is A C B six times, all one way",
  same(labels(w36), [...labels(w12), ...labels(w12), ...labels(w12)]) && w36.repeats === 3 && w36.unitTeeth === 12 && Math.abs(w36.kw1 - w12.kw1) < 1e-12
    && same(W.layoutText(w18), { unit: "A C B", repeats: 6 }) && w18.coils.every((c) => c.sign === 1) && w18.kw1.toFixed(3) === "0.866",
  `${W.layoutText(w36).unit} ×${w36.repeats} · ${W.layoutText(w18).unit} ×${w18.repeats}`);
const drawable = BLDC_MOTORS.map((m) => M.motorDrawing(m)).filter(Boolean);
check("every catalogue motor the panel can draw gets a balanced layout, and its drawing marks the phases derived",
  drawable.length >= 4 && drawable.every((g) => g.winding.ok && g.basis.phases === "derived" && g.teeth.every((t, i) => t.label === g.winding.coils[i].label)),
  `${drawable.length} drawable`);

/* ── 5. The plan ── */
console.log("\n5. The plan's facts and note");
function makeDesign(over = {}, motorPatch = null) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId);
  let motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
  const esc = (v.escId ? ESCS.find((e) => e.id === v.escId) : null) ?? ESCS.find((e) => e.continuous_current_a >= 40) ?? ESCS[0];
  const cell = BATTERIES.find((b) => b.id === v.cellId) ?? BATTERIES[0];
  const pack = assemblePack(cell, { series: Math.round(v.series), parallel: Math.round(v.parallel), overheadFraction: v.packOverhead });
  const powerModule = POWER_DISTRIBUTION.find((m) => m.id === v.powerModuleId);
  const selection = { rotors: Math.round(v.rotors), propeller, propellerMassG: v.propellerMassG, motor, esc, powerModule, battery: pack,
    packVoltageV: pack.voltagePrintedV, packCells: pack.cellsSeries };
  const declared = { structureMassKg: v.structureMassKg, usableFraction: v.usableFraction, avionicsMassKg: v.avionicsMassKg,
    avionicsPowerW: v.avionicsPowerW, thrustToWeightRequired: v.thrustToWeightRequired };
  let result;
  try { result = sizeDrone({ mission: { payloadKg: v.payloadKg, hoverEnduranceMin: v.hoverEnduranceMin }, selection, declared, options: { altitudeM: v.altitudeM } }); }
  catch (e) { result = { status: "infeasible", reason: e.message }; }
  /* A motor relabelled after sizing: the same constants, another slot and pole count, to reach the plan's other sentences. */
  return { v, selection: motorPatch ? { ...selection, motor: { ...motor, ...motorPatch } } : selection, declared, result };
}
const fact = (plan, key) => plan.facts?.find((x) => x.key === key);
const D = makeDesign(), D18 = makeDesign({ motorModel: "KDE4014XF-380" });
const D36 = makeDesign({}, { pole_configuration: "36S42P" }), D12 = makeDesign({}, { pole_configuration: "12S12P" });
const D10 = makeDesign({}, { pole_configuration: "18S10P" });
const H = M.motorInternalsPlan(D, {}, "SI"), H18 = M.motorInternalsPlan(D18, {}, "SI"), H36 = M.motorInternalsPlan(D36, {}, "SI"), H12 = M.motorInternalsPlan(D12, {}, "SI");
const H10 = M.motorInternalsPlan(D10, {}, "SI");
check("the sized designs plan (the default 24S28P, the KDE4014XF-380, and the three relabelled ones)",
  [H, H18, H36, H12, H10].every((x) => x.ready) && H.motor.label === "KDE4213XF-360" && H18.motor.label === "KDE4014XF-380",
  [H, H18, H36, H12, H10].map((x) => x.kind ?? "ready").join(" "));
check("24S28P: the layout is derived, Meier's own, twice round; kw1 0.933 beside Table 3.3's 0.933",
  fact(H, "layout").value === "A A′ C′ C B B′ A′ A C C′ B′ B, ×2" && fact(H, "layout").basis === "derived"
    && /star of slots \(Meier 2008, appendix B\.2\)/.test(fact(H, "layout").how) && /Meier's own layout \(Figure B\.1, eq\. 3\.1\)/.test(fact(H, "layout").how)
    && /210° electrical apart/.test(fact(H, "layout").how)
    && fact(H, "kw1").value === "0.933" && fact(H, "kw1").basis === "derived" && /Table 3\.3 prints 0\.933 for 24 slots and 28 poles/.test(fact(H, "kw1").how)
    && /q = 2\/7/.test(fact(H, "kw1").how) && /16 coil sides ÷ 16/.test(fact(H, "kw1").how),
  `${fact(H, "layout").value} · ${fact(H, "kw1").value}`);
check("18S24P: A C B six times round, kw1 0.866 beside the table's 0.866, and no claim to be Meier's worked example",
  fact(H18, "layout").value === "A C B, ×6" && !/Meier's own layout/.test(fact(H18, "layout").how)
    && fact(H18, "kw1").value === "0.866" && /Table 3\.3 prints 0\.866 for 18 slots and 24 poles/.test(fact(H18, "kw1").how) && /q = 1\/4/.test(fact(H18, "kw1").how),
  `${fact(H18, "layout").value} · ${fact(H18, "kw1").how}`);
check("a cell not reproduced (18S10P): kw1 is this layout's own 0.735, beside the table's 0.647, and says it does not reproduce it",
  fact(H10, "kw1").value === "0.735" && /Table 3\.3 prints 0\.647 for 18 slots and 10 poles; this layout, Cros' method with its coils spread evenly, does not reproduce that figure/.test(fact(H10, "kw1").how)
    && !/does not reproduce/.test(fact(H, "kw1").how) && !/does not reproduce/.test(fact(H18, "kw1").how), fact(H10, "kw1").how);
check("beyond the table (36S42P): says the table has no cell, and gives the cell its winding repeats",
  fact(H36, "layout").value === "A A′ C′ C B B′ A′ A C C′ B′ B, ×3"
    && /has no cell for 36 slots and 42 poles; this winding is the one for 12 slots and 14 poles 3 times round, for which it prints 0\.933/.test(fact(H36, "kw1").how),
  fact(H36, "kw1").how);
check("no balanced winding (12S12P): the layout is not derived, the reason given, the coils drawn alike, no kw1 and no strip",
  fact(H12, "layout").value === "not derived" && fact(H12, "layout").basis === "drawn" && /no balanced three-phase tooth winding/.test(fact(H12, "layout").how)
    && !fact(H12, "kw1") && H12.winding === null && H12.drawing.basis.phases === "drawn" && H12.drawing.teeth.every((t) => t.phase === null),
  fact(H12, "layout").how);
const NOTE = /The coils' phases are derived, not published: the double-layer tooth winding Meier's star of slots gives for 24 slots and 28 poles\. A maker may wind it otherwise/;
check("the note says the layout is derived, may differ from the maker's, and that the sizing reads none of it (Kv already holds it)",
  H.notes.some((n) => NOTE.test(n) && /published Kv already holds/.test(n)) && !H12.notes.some((n) => /phases are derived/.test(n)), "");
check("the panel's opening caveat calls the phases derived, not drawn; the wire fact says how the coils are drawn, copper when no winding is derived",
  /is only drawn, and which phase each coil is on is derived; each says so\./.test(M.MOTOR_CAVEAT) && !/\(which phase each coil is on/.test(M.MOTOR_CAVEAT)
    && fact(H, "wire").how === "drawn on each tooth, in its phase's colour across and in copper along the axis"
    && fact(H12, "wire").how === "drawn as copper on each tooth", `${fact(H, "wire").how} · ${fact(H12, "wire").how}`);
check("the plan's winding strip is one repeat of the teeth, with the repeats and kw1",
  same(H.winding.unit.map((c) => c.label), "A A′ C′ C B B′ A′ A C C′ B′ B".split(" ")) && H.winding.repeats === 2 && H.winding.kw1 === "0.933"
    && same(H18.winding.unit.map((c) => c.tooth), [1, 2, 3]), "");

/* ── 6. The panel ── */
console.log("\n6. The panel, rendered (the real MotorInternalsView.jsx)");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-winding-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { MotorInternalsView } from ${abs("src/classes/drone/internals/MotorInternalsView.jsx")};\n`
  + `export { UnitSystemProvider } from ${abs("src/lib/unit-system.jsx")};\n`
  + `export { applyTheme, PHC, SC } from ${abs("src/lib/theme.js")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (design) => {
  globalThis.window = { location: { search: "?units=SI" } };
  let html = "";
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.MotorInternalsView, { design }))); }
  finally { delete globalThis.window; }
  return html;
};
/* Each tooth's group: its coil's label and its four fills (stem, tip, and the coil's two sides). */
const teethOf = (html) => [...html.matchAll(/<g data-mi-tooth="(\d+)" data-mi-coil="([^"]*)">((?:<path [^>]*><\/path>){4})<\/g>/g)]
  .map((x) => ({ i: +x[1], label: x[2], fills: [...x[3].matchAll(/fill="([^"]+)"/g)].map((f) => f[1]) }));
const DARK = { A: "#FF8A5C", B: "#2ED8A7", C: "#A78BFA" }, LIGHT = { A: "#C2410C", B: "#0F766E", C: "#6D28D9" };
const MAGNETS = ["#d9574a", "#4e8fd9"], COPPER = "#c8783a";
const dark = render(D), tD = teethOf(dark);
const coloured = (teeth, pal, w) => teeth.length === w.coils.length && teeth.every((t) => t.label === w.coils[t.i].label
  && t.fills[2] === pal[w.coils[t.i].phase] && t.fills[3] === pal[w.coils[t.i].phase]);
check("dark theme: each of the 24 teeth's two coil sides is in its phase's colour, orange A, teal B, violet C",
  coloured(tD, DARK, w24) && same([MOD.PHC[0], MOD.PHC[2], MOD.PHC[4]], [DARK.A, DARK.B, DARK.C]), `${tD.length} teeth · ${tD[1]?.label} ${tD[1]?.fills[2]}`);
check("the three phase colours differ from each other, from the magnets' red and blue, and from the copper of part 1",
  new Set([...Object.values(DARK), ...MAGNETS.map((c) => c.toUpperCase()), COPPER.toUpperCase()]).size === 6
    && new Set([...Object.values(LIGHT), ...MAGNETS.map((c) => c.toUpperCase()), COPPER.toUpperCase()]).size === 6, "");
MOD.applyTheme(false);
let light;
try { light = render(D); } finally { MOD.applyTheme(true); }
check("light theme: the coils take the light theme's colours for the same phases (the colours follow the theme)",
  coloured(teethOf(light), LIGHT, w24) && !coloured(teethOf(light), DARK, w24), "");
const unit = [...dark.matchAll(/data-mi-unit="([^"]+)"/g)].map((x) => x[1]), bars = [...dark.matchAll(/data-mi-bar="(\w+)"/g)].map((x) => x[1]);
const barStyles = [...dark.matchAll(/data-mi-bar="(\w+)" style="([^"]*)"/g)];
const unitPhase = (l) => l[0];
check("a solid bar is filled in its phase's colour; a hatched one is that colour striped with gaps, so the sense shows without the letter",
  barStyles.length === 12 && barStyles.every((x, i) => x[1] === "solid"
    ? x[2].includes(`background:${DARK[unitPhase(unit[i])]}`) && !/gradient/.test(x[2])
    : x[2].includes(`repeating-linear-gradient(135deg, ${DARK[unitPhase(unit[i])]} 0 3px, transparent 3px 6px)`)), `${barStyles.length} bars`);
check("the strip: teeth 1 to 12 lettered in order, a hatched bar exactly where the coil is primed, ×2 round, kw1 0.933",
  same(unit, "A A′ C′ C B B′ A′ A C C′ B′ B".split(" ")) && same(bars, unit.map((l) => (l.endsWith(W.PRIME) ? "hatched" : "solid")))
    && /data-mi-repeats="2"[^>]*>× 2 round the stator</.test(dark) && /data-mi-kw1="0\.933"[^>]*>kw1 0\.933</.test(dark)
    && /role="list" aria-label="The coils of teeth 1 to 12: A, A′, C′, C, B, B′, A′, A, C, C′, B′, B; the same 2 times round"/.test(dark),
  unit.join(" "));
const items = [...dark.matchAll(/<div role="listitem" data-mi-unit="([^"]+)" title="([^"]+)"[^>]*><div data-mi-bar="\w+" style="[^"]*"><\/div><div style="([^"]*)">([^<]*)<\/div><div style="([^"]*)">(\d+)<\/div><\/div>/g)];
check("each tooth in the strip shows its letter in the text colour and its number in the muted one, its title in words",
  items.length === 12 && items.every((x, i) => x[4] === x[1] && x[3].includes(`color:${MOD.SC.text}`) && +x[6] === i + 1 && x[5].includes(`color:${MOD.SC.muted}`)
    && x[2] === `Tooth ${i + 1}: phase ${x[1][0]}${x[1].endsWith(W.PRIME) ? ", wound the other way round" : ""}`), `${items.length} items · ${items[1]?.[2]}`);
const key = dark.match(/data-mi-winding-key=""[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
check("the key names each phase beside its colour, says the layout is derived and what the prime means",
  ["A", "B", "C"].every((ph) => key.includes(`background:${DARK[ph]}`) && key.includes(`phase ${ph}`))
    && /derived by the star of slots \(Meier 2008\); no maker publishes them/.test(key) && /′ and a hatched bar: wound the other way round/.test(key), "");
check("the drawing's own words: its label says the coils are coloured by phase, its legend that the phases are derived",
  /stator teeth with their coils, coloured by phase, and 28 magnets/.test(dark) && /coils&#x27; size, bearings · drawn; phases · derived/.test(dark), "");
const html12 = render(D12), t12 = teethOf(html12);
check("with no balanced winding the coils stay copper and there is no strip",
  t12.length === 12 && t12.every((t) => t.label === "" && t.fills[2] === COPPER && t.fills[3] === COPPER) && !/data-mi-winding=/.test(html12)
    && /bearings · drawn</.test(html12), `${t12.length} teeth`);
const html18 = render(D18);
check("the KDE4014XF-380: 18 teeth, A C B in the strip and × 6 round", teethOf(html18).length === 18
  && same([...html18.matchAll(/data-mi-unit="([^"]+)"/g)].map((x) => x[1]), ["A", "C", "B"]) && /× 6 round the stator/.test(html18), "");

/* ── 7. Source ── */
console.log("\n7. Source");
const wl = read("src/classes/drone/internals/winding-layout.js");
const importers = ["src/classes/drone/internals/motor-internals-plan.js", "src/classes/drone/internals/MotorInternalsView.jsx",
  "src/classes/drone/internals/power-path-plan.js", "src/classes/drone/build-fly/BuildTab.jsx"].filter((f) => /from "\.\/winding-layout\.js"/.test(read(f)));
check("winding-layout.js imports nothing, cites Meier's thesis and its parts, and only the plan imports it",
  !/^import /m.test(wl) && /Meier/.test(wl) && /appendix B/.test(wl) && /Table 3\.3/.test(wl) && /eqs\. 3\.1-3\.3/.test(wl)
    && same(importers, ["src/classes/drone/internals/motor-internals-plan.js"]) && Object.isFrozen(W.MEIER_TABLE_3_3), importers.join(", "));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE WINDING LAYOUT GATE FAILED"); process.exit(1); }
console.log("DRONE WINDING LAYOUT GATE PASSED");
