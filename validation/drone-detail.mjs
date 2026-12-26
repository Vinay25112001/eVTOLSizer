/* =====================================================================
   DRONE IN DETAIL — See inside (CHG-097), analysis only
   (Estimate flight, CHG-098, has its own gate: drone-flight-estimate.mjs)
   =====================================================================
   The "Drone in detail" panel (src/classes/drone/detail/) sits in the
   drone Build tab between the guided steps and the power path. Its first
   view, See inside, shows the sized drone in 3D with its shells
   see-through and its parts pulled apart, and splits the all-up mass part
   by part. This gate holds it:

     1. THE MASSES (inside-plan.js, pure), on the default design and on
        designs the Build tab can make (a 4-in-1 board, a hexa, two packs at
        another overhead fraction):
        - the rows add up to the sizer's all-up mass, and each category to
          the sizer's own figure for it (sizing.js massBreakdown);
        - the battery splits as battery.js assembles it: the cells at the
          catalogue's mass, the overhead at the declared fraction of them;
        - each published row is the catalogue's mass × the count, each
          declared row the design's number, and each row says which;
        - the headline names the largest share, recomputed; the rows run
          largest first; a 4-in-1 board and a missing distribution board
          name their open findings (N-215, N-214);
        - each page in its own units; an unsized design or a frame that
          does not match gets a notice; the plan reads only its listed
          fields and leaves the sizing as it was.
     2. THE RULES on the real 3D model (drone-parts.js buildDrone, in Node,
        for a quad, a quad with a 4-in-1 board, a hexa and a coaxial octo):
        - see-through takes exactly the shells the plan names, never the
          stator or a cell;
        - pulled fully apart (Li, Agrawala, Curless and Salesin 2008, § 3.1
          and § 4.1): each propeller clears its motor, each motor its arm;
          the top plate clears the boards in the stack; the pack, cells and
          avionics clear the top plate; the payload and the landing gear
          drop clear of the bottom plate, which stays; each arm moves out
          along its own line, a quarter of its length; nothing moves at 0;
        - every group the model builds has a name and a card.
     3. THE PANEL, rendered (the real DroneDetailPanel.jsx), SI and
        imperial: every row with its figure, declared rows hatched and
        published ones solid, the legend, the caveat, the notice.
     4. SOURCE: allowlisted imports; the scene fetched by one dynamic
        import; the panel works out no figure; NOTICE names the paper the
        pull-apart conventions come from; nothing in the sizing reads the
        panel; mounted once in the Build tab, between the guided steps and
        the power path.
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { Box3, Vector3 } from "three";
import { DESIGN_DEFAULTS } from "../src/classes/drone/design-state.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { buildDrone } from "../src/classes/drone/build-fly/drone-parts.js";
import * as P from "../src/classes/drone/detail/inside-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const near = (a, b, rel = 1e-12) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const text = (html) => html.replace(/<style>[^<]*<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");

/* A design shaped as useDroneDesign() returns it (design-state.js), for any of its inputs. */
function makeDesign(over = {}) {
  const v = { ...DESIGN_DEFAULTS, ...over };
  const propeller = findPropeller(v.propellerId), motor = MODELLABLE_MOTORS.find((m) => m.model === v.motorModel) ?? MODELLABLE_MOTORS[0];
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
  return { v, built: { propeller, motor, esc, powerModule, cell, pack }, selection, declared, result, ok: !!result.status?.startsWith("converged") };
}
const frameOf = (c, t) => FRAMES.find((f) => f.frameClass === c && f.frameType === t);
const airframeOf = (d, frame) => buildAirframe({ frame, propellerDiameterM: d.built.propeller.diameterM, tipGapFraction: 0.10 });
const QUAD = frameOf("QUAD", "X"), HEXA = frameOf("HEXA", "X"), OCTO = frameOf("OCTAQUAD", "X");
const lightest = (m) => (typeof m === "number" ? m : Math.min(...Object.values(m).filter((x) => typeof x === "number")));
/* The motor as the sizer books it (sizing.js unitMass): the maker's with-cables figure where one is published, else the bare motor. */
const motorG = (m) => m.mass_g_with_cables ?? m.mass_g;

/* ── 1. The masses ── */
console.log("1. The masses, on the app's default design and on designs the Build tab makes");
const D = makeDesign(), AF = airframeOf(D, QUAD), before = JSON.stringify(D.result);
const PS = P.insidePlan(D, AF, "SI"), PI = P.insidePlan(D, AF, "IMP");
const D4 = makeDesign({ escId: "HW-XROTOR-MICRO-40A-4IN1" }), P4 = P.insidePlan(D4, airframeOf(D4, QUAD), "SI");
const D6 = makeDesign({ rotors: 6 }), P6 = D6.ok ? P.insidePlan(D6, airframeOf(D6, HEXA), "SI") : null;
/* Two packs at another overhead fraction: 35 minutes of hover is more than one 6S3P pack holds, so the sizer books two. */
const D2 = makeDesign({ hoverEnduranceMin: 35, packOverhead: 0.22 }), P2 = D2.ok ? P.insidePlan(D2, airframeOf(D2, QUAD), "SI") : null;
const DESIGNS = [["default quad", D, PS], ["4-in-1 board", D4, P4], ["hexa", D6, P6], ["two packs at 22 % overhead", D2, P2]].filter(([, d, p]) => d.ok && p?.ready);
check("the plan is drawn for converged designs: the default quad, a 4-in-1 board, a hexa, two packs at 22 % overhead",
  DESIGNS.length === 4 && D2.result.massBreakdown.packs === 2 && D.result.massBreakdown.packs === 1, DESIGNS.map(([n]) => n).join(", ") + ` (packs ${D2.result.massBreakdown?.packs})`);
const CAT_OF = { Battery: "batteryKg", Propulsion: "propulsionKg", "Power module": "powerModuleKg", Structure: "structureKg", Avionics: "avionicsKg", Payload: "payloadKg" };
check("the rows add up to the sizer's all-up mass, and each category to the sizer's own figure for it",
  DESIGNS.every(([, d, p]) => near(p.rows.reduce((s, r) => s + r.kg, 0), d.result.massKg)
    && Object.entries(CAT_OF).every(([c, f]) => near(p.rows.filter((r) => r.category === c).reduce((s, r) => s + r.kg, 0), d.result.massBreakdown[f]))),
  `${PS.rows.reduce((s, r) => s + r.kg, 0).toFixed(6)} of ${D.result.massKg.toFixed(6)} kg`);
const rowOf = (p, k) => p.rows.find((r) => r.key === k);
check("the battery splits as battery.js assembles it: cells at the catalogue's mass, overhead at the declared fraction of them",
  DESIGNS.every(([, d, p]) => {
    const cellKg = (d.result.massBreakdown.packs * d.built.pack.cellCount * lightest(d.built.cell.mass_g)) / 1000;
    return near(rowOf(p, "cells").kg, cellKg) && near(rowOf(p, "pack").kg, cellKg * d.v.packOverhead);
  }), `${rowOf(PS, "cells").value} cells + ${rowOf(PS, "pack").value} overhead (${D.v.packOverhead})`);
check("each published row is the catalogue's mass × the count; each declared row the design's own number",
  DESIGNS.every(([, d, p]) => {
    const N = d.result.rotors;
    return near(rowOf(p, "motors").kg, (N * motorG(d.built.motor)) / 1000) && near(rowOf(p, "escs").kg, (N * lightest(d.built.esc.mass_g)) / 1000)
      && near(rowOf(p, "powerModule").kg, d.built.powerModule.mass_g / 1000) && near(rowOf(p, "props").kg, (N * d.v.propellerMassG) / 1000)
      && near(rowOf(p, "structure").kg, d.v.structureMassKg) && near(rowOf(p, "avionics").kg, d.v.avionicsMassKg) && near(rowOf(p, "payload").kg, d.v.payloadKg);
  }));
const mo = D.built.motor;
check("the motor card states the mass the sizer books, the with-cables figure, and the bare one beside it",
  mo.mass_g_with_cables != null && mo.mass_g != null && PS.cards.motors.mass.includes(`${mo.mass_g_with_cables} g each with its cables`)
  && PS.cards.motors.mass.includes(`(${mo.mass_g} g bare)`), PS.cards.motors.mass);
const BASES = { cells: "published", motors: "published", escs: "published", powerModule: "published",
  pack: "declared", props: "declared", structure: "declared", avionics: "declared", payload: "declared" };
check("each row and its card say where the mass comes from: the makers' parts published, the design's numbers declared",
  PS.rows.length === 9 && PS.rows.every((r) => r.basis === BASES[r.key] && PS.cards[r.key]?.basis === BASES[r.key]),
  PS.rows.map((r) => `${r.key} ${r.basis}`).join(", "));
const tops = DESIGNS.map(([, d, p]) => {
  const cats = Object.entries(CAT_OF).map(([c, f]) => [c, d.result.massBreakdown[f]]).sort((a, b) => b[1] - a[1]);
  return [p.title, `${d.result.massKg.toFixed(3)} kg all up, and ${Math.round((100 * cats[0][1]) / d.result.massKg)} % of it is ${cats[0][0].toLowerCase()}`];
});
check("the headline names the largest share and its size, recomputed from the sizer's breakdown", tops.every(([a, b]) => a === b), tops.map(([a]) => a).join(" · "));
check("the rows run largest first", DESIGNS.every(([, , p]) => p.rows.every((r, i, a) => i === 0 || a[i - 1].kg >= r.kg)));
check("a 4-in-1 board says it is booked once per motor (N-215); separate controllers' distribution board says it is not booked (N-214)",
  /N-215/.test(P4.cards.escs.mass) && !/N-215/.test(PS.cards.escs.mass) && /N-214/.test(PS.cards.pdb.mass) && /^4-in-1/.test(P4.labels.escs),
  `${P4.cards.escs.mass} · ${PS.cards.pdb.mass}`);
const siAll = [PS.title, ...PS.rows.map((r) => r.value), ...Object.values(PS.cards).flatMap((c) => [c.mass, ...c.rows.flat()])].join(" | ");
const impAll = [PI.title, ...PI.rows.map((r) => r.value), ...Object.values(PI.cards).flatMap((c) => [c.mass, ...c.rows.flat()])].join(" | ");
check("each page in its own units: kilograms and grams on the SI page, pounds and ounces on the imperial one",
  /\d kg/.test(siAll) && !/\d (lb|oz)\b/.test(siAll) && /\d lb/.test(impAll) && /\d(\.\d+)? oz/.test(impAll) && !/\d (kg|g)\b/.test(impAll.replace(/\(\d+ mm\)/g, "")),
  `${PS.total} · ${PI.total}`);
const bad = P.insidePlan(makeDesign({ payloadKg: 50 }), AF, "SI"), noFrame = P.insidePlan(D, null, "SI");
check("an unsized design and a frame that does not match get a notice, not a drawing",
  bad.ready === false && bad.kind === "unsized" && noFrame.ready === false && noFrame.kind === "no-airframe", `${bad.kind}, ${noFrame.kind}`);
const seen = new Set();
const watch = (obj, path) => new Proxy(obj, { get(t, k) {
  if (typeof k === "string") seen.add(path ? `${path}.${k}` : k);
  const x = t[k];
  return !path && x && typeof x === "object" ? watch(x, k) : x;
} });
P.insidePlan(watch(D, ""), AF, "SI");
const outside = [...seen].filter((k) => { const [part, key] = k.split("."); return !(key ? P.INSIDE_FIELDS[part]?.includes(key) : P.INSIDE_FIELDS[part]); });
check("the plan reads only its listed fields of the design (the part cards included)", seen.size > 5 && outside.length === 0, outside.join(", ") || `${seen.size} reads`);
check("analysis only: planning on both pages leaves the sizing result as it was", JSON.stringify(D.result) === before);
const tabColours = Object.fromEntries([...read("src/classes/drone/build-fly/BuildTab.jsx").match(/const MASS_COLOURS = \{([^}]+)\}/)[1].matchAll(/(\w+): "(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
check("the categories wear the spec sheet's colours (BuildTab.jsx MASS_COLOURS), the power module one of its own",
  Object.keys(tabColours).length === 5 && Object.entries(tabColours).every(([k, c]) => P.MASS_CATEGORIES[k] === c) && !Object.values(tabColours).includes(P.MASS_CATEGORIES["Power module"]),
  JSON.stringify(tabColours));

/* ── 2. The rules on the real model ── */
console.log("\n2. The see-through and pull-apart rules, on the real 3D model (quad, quad with a 4-in-1 board, hexa, coaxial octo)");
const DO = makeDesign({ rotors: 8 });
const MODELS = [["quad", D, QUAD], ["quad, 4-in-1", D4, QUAD], ["hexa", D6, HEXA], ["coaxial octo", DO, OCTO]].map(([n, d, f]) => {
  const af = airframeOf(d, f);
  const kit = { motor: d.built.motor, propeller: d.built.propeller, esc: d.built.esc, cell: d.built.cell, pack: d.built.pack, payloadKg: d.v.payloadKg };
  const dr = buildDrone(af, kit); dr.group.updateMatrixWorld(true);
  return { n, d, af, dr };
});
const shellsOf = (dr) => { const out = []; for (const it of dr.items) it.traverse((m) => { if (m.isMesh && P.isShell(it.userData.groupKey, m.name)) out.push([it.userData.groupKey, m.name]); }); return out; };
const shellRows = MODELS.map(({ n, dr, af }) => {
  const s = shellsOf(dr), motorShells = s.filter(([g]) => g === "motors");
  const names = new Set(motorShells.map(([, nm]) => nm));
  return [n, motorShells.length === 3 * af.rotors.length && names.size === 3 && !s.some(([, nm]) => nm === "stator" || nm === "cell")
    && s.some(([g]) => g === "plates") && s.some(([g]) => g === "pack") && s.every(([g]) => ["motors", "plates", "pack"].includes(g))];
});
check("see-through takes exactly the shells the plan names: each motor's base, bell and cap, the plates, the pack's wrap; never a stator or a cell",
  shellRows.every(([, ok]) => ok), shellRows.map(([n, ok]) => `${n} ${ok}`).join(" · "));
check("a shell is drawn whole at 0, at the floor of 12 % at full, and fades steadily between",
  P.seeThroughOpacity(0) === 1 && near(P.seeThroughOpacity(1), 0.12) && near(P.seeThroughOpacity(0.5), 0.56) && P.seeThroughOpacity(2) === P.seeThroughOpacity(1));
/* Each part's bounding box, pulled apart by e. */
function boxes({ dr, af }, e) {
  const ctx = { bodyRadiusM: af.bodyRadiusM, armLengthM: af.armLengthM, heightM: dr.topY + dr.gearDepthM };
  return dr.items.map((it) => {
    const b = new Box3().setFromObject(it), c = b.getCenter(new Vector3()), o = P.pullApartOffset(it.userData.groupKey, c, ctx);
    const d = new Vector3(o.x, o.y, o.z).multiplyScalar(e);
    return { it, g: it.userData.groupKey, n: it.userData.motorNumber, c, o, min: b.min.clone().add(d), max: b.max.clone().add(d), name: it.children?.[0]?.name };
  });
}
const apartRows = MODELS.map((m) => {
  const B = boxes(m, 1), of = (g) => B.filter((b) => b.g === g);
  const motors = of("motors"), props = of("props"), arms = of("arms"), plates = of("plates");
  const top = plates.find((b) => b.c.y > 0), bottom = plates.find((b) => b.c.y < 0);
  const above = (b) => b.c.y >= 0;
  const propClear = props.every((p) => { const mo = motors.find((x) => x.n === p.n); return above(p) ? p.min.y > mo.max.y : p.max.y < mo.min.y; });
  const armTop = Math.max(...arms.map((a) => a.max.y)), armLow = Math.min(...arms.map((a) => a.min.y));
  const motorClear = motors.every((mo) => (above(mo) ? mo.min.y > armTop : mo.max.y < armLow));
  const stack = B.filter((b) => (b.g === "escs" || b.g === "pdb") && Math.hypot(b.c.x, b.c.z) <= m.af.bodyRadiusM);
  const topClear = stack.every((b) => top.min.y > b.max.y) && of("standoffs").every((b) => top.min.y > b.max.y);
  const overTop = ["pack", "cells", "avionics"].every((g) => of(g).every((b) => b.min.y > top.max.y));
  const drop = ["payload", "gear"].every((g) => of(g).every((b) => b.max.y < bottom.min.y)) && bottom.o.x === 0 && bottom.o.y === 0 && bottom.o.z === 0;
  const armsOut = arms.every((a) => { const h = Math.hypot(a.c.x, a.c.z), r = Math.hypot(a.o.x, a.o.z);
    return a.o.y === 0 && near(r, 0.25 * m.af.armLengthM, 1e-9) && Math.abs(a.o.x * a.c.z - a.o.z * a.c.x) < 1e-12 && a.o.x * a.c.x + a.o.z * a.c.z > 0 && h > m.af.bodyRadiusM; });
  const still = boxes(m, 0).every((b) => b.min.equals(new Box3().setFromObject(b.it).min));
  return [m.n, { propClear, motorClear, topClear, overTop, drop, armsOut, still, stack: stack.length, escStack: stack.filter((b) => b.g === "escs").length,
    coax: motors.some((mo) => !above(mo)) }];
});
const all = (k) => apartRows.every(([, r]) => r[k]);
const rowsTxt = (k) => apartRows.map(([n, r]) => `${n} ${r[k]}`).join(" · ");
const rowNamed = (n) => apartRows.find(([m]) => m === n)[1];
check("pulled fully apart, each propeller clears its own motor (upward over the arm, downward under it on a coaxial arm)", all("propClear") && rowNamed("coaxial octo").coax, rowsTxt("propClear"));
check("each motor clears its arm, the way it faces", all("motorClear"), rowsTxt("motorClear"));
check("the top plate lifts clear of the boards in the stack (the 4-in-1 board, the distribution board) and the standoffs",
  all("topClear") && apartRows.every(([, r]) => r.stack > 0) && rowNamed("quad, 4-in-1").escStack === 1 && rowNamed("quad").escStack === 0, rowsTxt("topClear"));
check("the pack, its cells and the avionics lift clear of the top plate", all("overTop"), rowsTxt("overTop"));
check("the payload and the landing gear drop clear of the bottom plate, which stays where it is", all("drop"), rowsTxt("drop"));
check("each arm moves out along its own line, a quarter of its length, and not up or down", all("armsOut"), rowsTxt("armsOut"));
check("at 0 nothing has moved", all("still"));
const groupRows = MODELS.map(({ n, d, af, dr }) => { const p = P.insidePlan(d, af, "SI"); const miss = dr.groups.map((g) => g.key).filter((k) => !p.labels[k] || !p.cards[k]); return [n, miss]; });
check("every group the model builds has a name for the view and a card for the tap", groupRows.every(([, m]) => m.length === 0),
  groupRows.map(([n, m]) => `${n}: ${m.join(", ") || "all"}`).join(" · "));

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered (the real DroneDetailPanel.jsx), SI and imperial");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".drone-detail-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { DroneDetailPanel } from ${abs("src/classes/drone/detail/DroneDetailPanel.jsx")};\n`
  + `export { UnitSystemProvider } from ${abs("src/lib/unit-system.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (design, airframe, sys) => {
  globalThis.window = { location: { search: `?units=${sys}` } };
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null, React.createElement(MOD.DroneDetailPanel, { design, airframe, kit: {}, dark: false }))); }
  catch (e) { err = e.message; }
  delete globalThis.window;
  return { html, txt: text(html), err };
};
const si = render(D, AF, "SI"), imp = render(D, AF, "IMP");
check("the panel renders on both pages with no null, undefined or NaN", !si.err && !imp.err && si.html.length > 3000
  && ![si.txt, imp.txt].some((t) => /\b(null|undefined|NaN|Infinity)\b/.test(t)), si.err ?? imp.err ?? `${si.html.length} chars`);
check("the headline, the mass heading, every row with its figure and share, the legend and the caveat, as planned",
  si.txt.includes(PS.title) && si.txt.includes(PS.massHeading) && PS.rows.every((r) => si.html.includes(`data-dd-row="${r.key}"`) && si.txt.includes(r.value) && si.txt.includes(r.shareText))
  && si.txt.includes(P.INSIDE_LEGEND) && si.txt.includes(P.INSIDE_CAVEAT) && PI.rows.every((r) => imp.txt.includes(r.value)), `${PS.rows.length} rows`);
const rowHtml = (k) => { const i = si.html.indexOf(`data-dd-row="${k}"`); return si.html.slice(i, si.html.indexOf("</button>", i)); };
check("declared rows are hatched and published rows solid: the texture carries the basis, never colour alone",
  PS.rows.every((r) => /repeating-linear-gradient/.test(rowHtml(r.key)) === (r.basis === "declared")), PS.rows.map((r) => `${r.key} ${/repeating/.test(rowHtml(r.key)) ? "hatched" : "solid"}`).join(", "));
check("the 3D view waits for the browser (a placeholder on the server), with nothing picked yet",
  /Loading the 3D view/.test(si.txt) && /Nothing picked yet/.test(si.txt) && /aria-pressed="true"/.test(si.html) === false);
const nb = render(makeDesign({ payloadKg: 50 }), AF, "SI");
check("an unsized design shows the notice in place of the view", !nb.err && nb.html.includes('data-dd-notice="unsized"') && !nb.html.includes("data-dd-row"), nb.err ?? "");

/* ── 4. Source ── */
console.log("\n4. Source");
const plan = read("src/classes/drone/detail/inside-plan.js"), panel = read("src/classes/drone/detail/DroneDetailPanel.jsx"), scene = read("src/classes/drone/detail/inside-scene.js");
const imports = (s) => [...s.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
const ALLOW = {
  plan: ["../../../lib/units.js", "../build-fly/build-steps.js"],
  panel: ["react", "recharts", "../../../lib/theme.js", "../../../ui/tokens.js", "../../../ui/primitives.jsx", "../../../lib/unit-system.jsx", "./inside-plan.js",
    "./flight-plan.js", "./build-plan.js", "./load-plan.js"],
  scene: ["three", "three/addons/controls/OrbitControls.js", "three/addons/environments/RoomEnvironment.js", "three/addons/renderers/CSS2DRenderer.js",
    "../build-fly/drone-parts.js", "./inside-plan.js", "./wake.js", "./build-plan.js", "./load-plan.js"],
};
const offList = [["plan", plan], ["panel", panel], ["scene", scene]].flatMap(([k, s]) => imports(s).filter((x) => !ALLOW[k].includes(x)));
check("the plan, the panel and the scene import only what they are allowed", offList.length === 0 && imports(scene).length === ALLOW.scene.length, offList.join(", ") || "all allowed");
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(n) && files.push(p); } };
walk(new URL("../src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const sceneUsers = files.filter((p) => /import\(\s*"[^"]*inside-scene|from\s+"[^"]*inside-scene/.test(readFileSync(p, "utf8"))).map((p) => p.replace(/\\/g, "/").split("/src/")[1]).sort();
check("the panel fetches the scene by one dynamic import, and nothing else imports it",
  (panel.match(/import\("\.\/inside-scene\.js"\)/g) || []).length === 1 && !/from\s+"\.\/inside-scene/.test(panel)
  && JSON.stringify(sceneUsers) === JSON.stringify(["classes/drone/detail/DroneDetailPanel.jsx"]), sceneUsers.join(", "));
check("the panel works out no figure: no toFixed, toLocaleString, fixed() or unit conversion in it", !/toFixed|toLocaleString|\bfixed\(|convertDisplay|convertText/.test(panel));
check("the scene holds no rule of its own: the shells and the offsets are the plan's", /isShell\(/.test(scene) && /pullApartOffset\(/.test(scene) && /seeThroughOpacity\(/.test(scene)
  && !/"bell"|"bell-cap"|"motor-base"/.test(scene));
const npart = read("NOTICE").replace(/\r\n/g, "\n").split(/\n-{20,}\n/).find((x) => /^DRONE IN DETAIL/.test(x)) ?? "";
const nflat = npart.replace(/\s+/g, " ");
check("NOTICE names the exploded-view conventions: the authors, the paper, its sections 3.1 and 4.1, the file that uses them, and that nothing of the paper is reproduced",
  ["W. Li, M. Agrawala, B. Curless and D. Salesin", "Automated Generation of Interactive 3D Exploded View Diagrams", "section 3.1", "section 4.1",
   "src/classes/drone/detail/inside-plan.js", "No code, page, figure or table of the paper is reproduced"].every((w) => nflat.includes(w)), `${npart.length} characters`);
const sizingSrc = ["sizing.js", "design-state.js", "trade.js", "risk.js", "dynamics.js"].map((f) => read(`src/classes/drone/${f}`)).join("\n");
check("nothing in the sizing imports the panel (analysis only)", !/detail\//.test(sizingSrc));
const tab = read("src/classes/drone/build-fly/BuildTab.jsx");
const at = tab.indexOf("<DroneDetailPanel ");
check("mounted once in the drone Build tab, between the guided steps and the power path, with the tab's one design and no airframe on a mismatch",
  (tab.match(/<DroneDetailPanel /g) || []).length === 1 && /<DroneDetailPanel design=\{design\} airframe=\{mismatch \? null : airframe\} kit=\{kit\} dark=\{dark\} \/>/.test(tab)
  && at > tab.lastIndexOf("</section>") && at < tab.indexOf("<PowerPathView"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("DRONE DETAIL GATE FAILED"); process.exit(1); }
console.log("DRONE DETAIL GATE PASSED");
