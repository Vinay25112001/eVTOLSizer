/* =====================================================================
   EVTOL POWERTRAIN — the sized motors wired from the pack, analysis only
   =====================================================================
   The powertrain view (src/panels/evtol-power/) sits in the Build eVTOL
   tab after the cooling view. This gate holds it to, on the default
   design, on every layout the app's own layout switch makes from it, on
   the coaxial multicopter and on the default flown turboelectric:

     1. THE RULE AND ITS TABLE (pure):
        - Sadey et al. 2018 Table 3 as published, size by size (a copy typed
          here, apart from the module's), converted from lb/1000 ft and
          Ω/1000 ft exactly; each size's copper alone lighter than its cable;
        - NASA's rule, 3 % drop there and back and up to 4 in parallel
          (Sadey p. 6), and the efficiencies 0.96 and 0.95 (Thomas Table 2);
        - pickCable is the lightest set that meets the ampacity and the drop
          (brute force over a grid of currents, runs, voltages and limits),
          and none when none does.
     2. THE PLAN (power-plan.js, pure), on every layout:
        - one feeder per rotor the build draws, plus one for the cruise
          motor where the sizer rates one, and the layouts with a pusher
          all get it;
        - each feeder's current is its sized rating through the two
          efficiencies at the bus voltage (the cell's datasheet voltage ×
          the sizer's series count); its run is the drawn route doubled;
          its cable is the brute force's;
        - totals, groups, the hover current and the loop's heat add up;
        - the cruise rating the engine now exports is the one that weighed
          the cruise motor and inverter (the sizer's own weight group);
        - the reader's switches move it the right way and leave the sizing
          result untouched.
     3. THE PANEL, RENDERED (the real PowerView.jsx): every table figure in
        its row, no null/undefined/NaN, the F-13 caveat first, SI pages with
        no imperial figure and imperial pages with no metric one; notices
        for the cases it does not wire; a design no cable carries says so.
     4. SOURCE: allowlisted imports; the plan reads the sizing only through
        pwr() and hands it to the build plan; the panel reads no sizing
        field and works out no number; motion follows the reader's setting;
        nothing in the sizing imports the plan (analysis only); mounted once
        in the Build eVTOL tab after the cooling view.

   Each check was planted to fail (see the CHG-069 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { runSizing } from "../src/engine.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { engineInputs } from "../src/lib/designfile.js";
import { makeUnits } from "../src/lib/display-units.js";
import { convertDisplay } from "../src/lib/units.js";
import { PACK_CELL as C } from "../src/engine/battery-thermal.js";
import { WEIGHT_CONSTANTS as K } from "../src/engine/weights.js";
import { buildPlan } from "../src/panels/evtol-build/build-plan.js";
import { PACK_LAYOUTS } from "../src/panels/evtol-pack/pack-plan.js";
import * as P from "../src/panels/evtol-power/power-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const BAD = /\b(null|undefined|NaN|Infinity)\b/;
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const near = (a, b, rel = 1e-12) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const fx = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const shown = (v, dp, unit, sys) => { const c = convertDisplay(fx(v, dp), unit, sys); return `${c.value}${c.unit ? ` ${c.unit}` : ""}`; };

/* The app's layout switch (as validation/evtol-pack-view.mjs makes it). */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
function appSwitch(key) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
  if (dflt.vCruise_ms && isFinite(dflt.vCruise_ms)) next.vCruise = dflt.vCruise_ms;
  if (dflt.LD_target && isFinite(dflt.LD_target)) next.LD = dflt.LD_target;
  if (dflt.etaHov && isFinite(dflt.etaHov)) next.etaHov = dflt.etaHov;
  if (dflt.tipSpeed_ms && isFinite(dflt.tipSpeed_ms)) next.tipSpeed = dflt.tipSpeed_ms;
  const w = Number(next.fusDiam) || Number(q.fusDiam) || 1.65;
  if (dflt.fusFineness && isFinite(dflt.fusFineness)) next.fusLen = +(dflt.fusFineness * w).toFixed(2);
  if (dflt.ewf && isFinite(dflt.ewf)) next.ewf = dflt.ewf;
  next.fusHeight = dflt.fusHeightRatio && isFinite(dflt.fusHeightRatio) ? +(dflt.fusHeightRatio * w).toFixed(2) : undefined;
  if (dflt.wingLoadingNm2 && isFinite(dflt.wingLoadingNm2)) next.wingLoadingNm2 = dflt.wingLoadingNm2;
  next.twRatio = Math.max(1.30, CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}
const KEYS = Object.keys(CFG.CONFIGURATIONS);
const CASES = Object.fromEntries([
  ["default", DEFAULT_PARAMS], ...KEYS.map((k) => [k, appSwitch(k)]),
  ["coaxial", { ...DEFAULT_PARAMS, configType: "multicopter", nPropHover: 8, rotorArrangement: "coaxial" }],
  ["turboelectric", { ...DEFAULT_PARAMS, powertrain: "turboelectric" }],
].map(([k, p]) => { const SR = runSizing(engineInputs(p)), frozen = JSON.stringify(SR);   /* frozen before any plan sees it */
  return [k, { p, SR, frozen, si: P.powerPlan(p, SR, {}, "SI"), imp: P.powerPlan(p, SR, {}, "IMP") }]; }));
const LIVE = Object.fromEntries(Object.entries(CASES).filter(([, c]) => c.si.ready));
const over = (cases, fn) => Object.entries(cases).map(([k, c]) => [k, fn(c, k)]);

/* ── 1. The rule and its table ── */
console.log("1. The rule and its table");
/* Sadey, Csank, Hanlon & Jansen, AIAA 2018-4616, Table 3: size, lb/1000 ft, Ω/1000 ft (60 Hz), A (DC). */
const SADEY = [
  ["18 AWG", 32, 7.1986, 17], ["16 AWG", 34, 4.5132, 25], ["14 AWG", 44, 2.8454, 40], ["12 AWG", 53, 1.7873, 48],
  ["10 AWG", 68, 1.1281, 62], ["8 AWG", 96, 0.6931, 77], ["6 AWG", 130, 0.4350, 103], ["4 AWG", 210, 0.2942, 137],
  ["2 AWG", 314, 0.1799, 181], ["1 AWG", 393, 0.1438, 208], ["1/0 AWG", 485, 0.1150, 243], ["2/0 AWG", 596, 0.0922, 281],
  ["3/0 AWG", 709, 0.0737, 321], ["4/0 AWG", 836, 0.0590, 376], ["262 MCM", 1015, 0.0494, 436], ["313 MCM", 1178, 0.0413, 487],
  ["373 MCM", 1400, 0.0347, 553], ["444 MCM", 1654, 0.0302, 630], ["535 MCM", 2005, 0.0258, 709],
];
check("Sadey et al. Table 3 as published, size by size, ranked in its order, converted exactly to kg/m and Ω/m",
  P.CABLE_TABLE.length === SADEY.length && SADEY.every(([s, lb, ohm, a], i) => { const c = P.CABLE_TABLE[i];
    return c.size === s && c.lbKft === lb && c.ohmKft === ohm && c.amps === a && c.rank === i
      && near(c.kgM, lb * 0.45359237 / 304.8) && near(c.ohmM, ohm / 304.8); }),
  `${P.CABLE_TABLE.length} sizes, ${P.CABLE_TABLE[0].size} to ${P.CABLE_TABLE.at(-1).size}`);
/* AC 43.13-1B Table 11-9 areas, circular mils; 1 cmil = π/4 × (0.001 in)². 14 AWG: 3,831 cmil = 1.941 mm², 17.26 g/m of copper. */
const cu14 = 3831 * Math.PI / 4 * (0.0254e-3) ** 2 * 8890;
check("copper alone: AC 43.13-1B's area × 8.89 g/cm³ (14 AWG 17.26 g/m), and every size's copper lighter than its whole cable",
  near(P.copperKgM("14 AWG"), cu14) && Math.abs(cu14 - 0.01726) < 5e-5 && P.CABLE_TABLE.every((c) => P.copperKgM(c.size) > 0 && P.copperKgM(c.size) < c.kgM)
  && Object.keys(P.COPPER_CMIL).join() === SADEY.map(([s]) => s).join(),
  P.CABLE_TABLE.filter((c) => !(P.copperKgM(c.size) < c.kgM)).map((c) => c.size).join(", "));
check("NASA's rule: a 3 % drop there and back, up to 4 in parallel (Sadey p. 6); motor 0.96, inverter 0.95 (Thomas Table 2); the panel opens on them at the cut-off voltage",
  P.RULE.dropPct === 3 && P.RULE.nMax === 4 && P.EFF.motor === 0.96 && P.EFF.inverter === 0.95
  && P.POWER_SETTINGS.dropPct === 3 && P.POWER_SETTINGS.nMax === 4 && P.POWER_SETTINGS.voltage === "cutoff");
function brute(I, run, V, drop, nMax) {
  const ok = [];
  for (let n = 1; n <= nMax; n++) for (const [s, lb, ohm, a] of SADEY) {
    const kgM = lb * 0.45359237 / 304.8, ohmM = ohm / 304.8;
    if (a * n >= I && I * ohmM * run / n <= drop / 100 * V) ok.push({ s, n, kg: n * kgM * run });
  }
  ok.sort((x, y) => x.kg - y.kg || x.n - y.n);
  return ok[0] ?? null;
}
{
  const bad = [];
  let n = 0, none = 0;
  for (const I of [5, 17, 40, 41, 119.4, 200, 452, 709, 710, 1000, 2836, 2837]) for (const run of [2, 10, 24, 60]) for (const V of [400, 555, 800])
    for (const drop of [3, 2]) for (const nMax of [1, 2, 3, 4]) {
      n++;
      const got = P.pickCable(I, run, V, drop, nMax), want = brute(I, run, V, drop, nMax);
      if (!want) { none++; if (got) bad.push(`${I} A ${run} m ${V} V ${drop}% ≤${nMax}: got ${got.n}×${got.size}, none fits`); continue; }
      if (!got || got.size !== want.s || got.n !== want.n || !near(got.kg, want.kg, 1e-9)
        || !(got.ampsN >= I) || !(got.dropV <= drop / 100 * V) || !near(got.dropV, I * got.ohmM * run / got.n, 1e-12))
        bad.push(`${I} A ${run} m ${V} V ${drop}% ≤${nMax}: got ${got ? `${got.n}×${got.size}` : "none"}, want ${want.n}×${want.s}`);
    }
  check("the pick is the lightest set within ampacity and the drop, by brute force, and none when none fits",
    bad.length === 0 && none > 0, bad.length ? bad.slice(0, 3).join(" | ") : `${n} cases, ${none} with nothing that fits`);
}

/* ── 2. The plan, on every layout ── */
console.log("\n2. The plan");
check("every eVTOL layout, the coaxial multicopter and the default design are wired; turboelectric gets its notice",
  PACK_LAYOUTS.every((k) => LIVE[k]) && LIVE.default && LIVE.coaxial && CASES.turboelectric.si.kind === "turboelectric",
  Object.entries(CASES).map(([k, c]) => `${k} ${c.si.ready ? c.si.feeders.length : c.si.kind}`).join(", "));
const geo = (c) => { const bp = buildPlan(c.p, c.SR); return { bp, rotors: bp.geo.bodies.filter((b) => b.kind === "rotor"), pusher: bp.geo.bodies.find((b) => b.kind === "pusher") }; };
check("one feeder per rotor the build draws, plus the cruise motor wherever the sizer rates one",
  failing(over(LIVE, (c) => { const { rotors, pusher } = geo(c), pl = c.si;
    const want = rotors.length + (pusher && c.SR.cruiseRatingKW > 0 ? 1 : 0);
    return (pl.feeders.length === want && pl.feeders.filter((f) => f.kind === "lift").length === rotors.length) || `${pl.feeders.length} feeders, want ${want}`; })).length === 0,
  Object.entries(LIVE).map(([k, c]) => `${k} ${c.si.feeders.length}`).join(", "));
check("every layout with a cruise pusher has a sized rating for it, and a feeder",
  failing(over(LIVE, (c) => { const { pusher } = geo(c); return !pusher || (c.SR.cruiseRatingKW > 0 && c.si.feeders.some((f) => f.kind === "cruise")) || `pusher, rating ${c.SR.cruiseRatingKW}`; })).length === 0,
  Object.entries(LIVE).filter(([, c]) => geo(c).pusher).map(([k, c]) => `${k} ${c.SR.cruiseRatingKW} kW`).join(", "));
check("the cruise rating the engine exports is the one that weighed the cruise motor and inverter: cruise group − rating × (1/5 + 1/20 kg per kW) = the cruise propeller",
  failing(Object.entries(CASES).map(([k, c]) => { const R = c.SR.cruiseRatingKW, cp = c.SR.weightGroups?.cruisePropulsion ?? 0;
    if (!(R > 0)) return [k, (R === 0 && cp === 0) || `rating ${R}, cruise group ${cp}`];
    const Dc = c.p.cruisePropDiam ?? c.SR.propDiam, prop = K.rotorMassPerDiskAreaKgM2 * Math.PI * (Dc / 2) ** 2;
    return [k, Math.abs(cp - R * (1 / K.motorSpecPowerKWkg + 1 / K.inverterSpecPowerKWkg) - prop) < 0.01 || `${(cp - R * 0.25).toFixed(3)} vs ${prop.toFixed(3)}`]; })).length === 0,
  Object.entries(CASES).filter(([, c]) => c.SR.cruiseRatingKW > 0).map(([k, c]) => `${k} ${c.SR.cruiseRatingKW} kW`).join(", "));
check("each feeder: the sized rating ÷ 0.96 ÷ 0.95 ÷ the bus voltage (the cell's 2.5 V × the sizer's series count); its run the drawn route from the pack, doubled",
  failing(over(LIVE, (c) => { const { bp } = geo(c), pl = c.si, V = c.SR.Nseries * C.vMin;
    return (near(pl.V, V) && C.vMin === 2.5 && pl.feeders.every((f) => near(f.PkW, f.kind === "lift" ? c.SR.PmotInstalledKW : c.SR.cruiseRatingKW)
      && near(f.I, f.PkW / 0.96 / 0.95 * 1000 / V, 1e-12)
      && near(f.lenM, Math.abs(f.x - bp.pack.x) + Math.abs(f.y - bp.pack.y) + Math.abs(f.z - bp.pack.z)) && f.runM === 2 * f.lenM)) || "off"; })).length === 0,
  `default ${fx(LIVE.default.si.feeders[0].I, 1)} A at ${fx(LIVE.default.si.V, 1)} V`);
check("each feeder's cable is the brute force's pick, and the totals are their sum; the sizer's electrical group beside them is its own",
  failing(over(LIVE, (c) => { const pl = c.si;
    const off = pl.feeders.filter((f) => { const w = brute(f.I, f.runM, pl.V, 3, 4); return !w || f.pick?.size !== w.s || f.pick?.n !== w.n; });
    return (off.length === 0 && pl.ok && near(pl.cableKg, pl.feeders.reduce((a, f) => a + f.pick.kg, 0)) && near(pl.cuKg, pl.feeders.reduce((a, f) => a + f.pick.cuKg, 0))
      && pl.elecKg === c.SR.weightGroups.electrical) || `${off.length} off`; })).length === 0,
  `default ${fx(LIVE.default.si.cableKg, 1)} kg (copper ${fx(LIVE.default.si.cuKg, 1)}) vs electrical ${fx(LIVE.default.si.elecKg, 1)} kg`);
check("mirror twins share a row: each group one kind, one rating, one route length (to 5 mm); every feeder in exactly one",
  failing(over(LIVE, (c) => { const pl = c.si, seen = pl.groups.flatMap((g) => g.members);
    return (seen.length === pl.feeders.length && new Set(seen).size === seen.length && pl.groups.every((g) => g.count === g.members.length
      && g.members.every((m) => m.kind === g.kind && m.PkW === g.PkW && Math.abs(m.lenM - g.lenM) < 0.005))) || "off"; })).length === 0,
  `default ${LIVE.default.si.groups.length} rows for ${LIVE.default.si.feeders.length}`);
check("the hover current is the sizer's Phov ÷ 0.912 ÷ V; the loop's heat is the sizer's Pheat plus each lift motor's and inverter's loss at its rating",
  failing(over(LIVE, (c) => { const pl = c.si, lift = pl.feeders.filter((f) => f.kind === "lift");
    const loop = c.SR.Pheat / 1000 + lift.reduce((a, f) => a + f.PkW * (1 / (0.96 * 0.95) - 1), 0);
    return (near(pl.loopKW, loop, 1e-12) && pl.facts.find((x) => x.key === "Ihov").value === `${fx(c.SR.Phov / 0.912 * 1000 / pl.V, 0)} A`
      && pl.loop.lines.length === pl.feeders.length && pl.loop.hx.heat === shown(loop, 1, "kW", "SI")) || `${pl.loopKW} vs ${loop}`; })).length === 0,
  `default ${fx(LIVE.default.si.loopKW, 1)} kW`);
check("the drawings carry every feeder: a row per group, a disc and a run per feeder from the pack's centre to its hub",
  failing(over(LIVE, (c) => { const pl = c.si;
    return (pl.sld.rows.length === pl.groups.length && pl.map.discs.length === pl.feeders.length && pl.map.runs.length === pl.feeders.length
      && pl.map.runs.every((r, i) => { const d = pl.map.discs[i], m = r.d.match(/^M([\d.-]+) ([\d.-]+) L.* L([\d.-]+) ([\d.-]+)$/);
        return m && +m[3] === d.cx && +m[4] === d.cy && Math.abs(+m[1] - (pl.map.pack.x + pl.map.pack.w / 2)) < 0.2 && Math.abs(+m[2] - (pl.map.pack.y + pl.map.pack.h / 2)) < 0.2; })) || "off"; })).length === 0);
check("every table figure is the feeder's own, through the unit table, in both systems; every fact carries its basis",
  failing(over(LIVE, (c) => ["si", "imp"].every((s) => { const pl = c[s], sys = s === "si" ? "SI" : "IMP";
    return pl.table.rows.every((r) => { const g = pl.groups.find((x) => x.key === r.key), f = g.f;
      return r.cells[1] === shown(f.lenM, 2, "m", sys) && r.cells[2] === shown(f.PkW, 1, "kW", sys) && r.cells[3] === `${fx(f.I, 1)} A`
        && r.cells[4] === `${f.pick.n} × ${f.pick.size}` && r.cells[6] === shown(f.pick.kg, 2, "kg", sys) && r.cells[7] === shown(f.pick.cuKg, 2, "kg", sys); })
      && pl.facts.every((x) => ["sized", "source", "derived", "drawn"].includes(x.basis) && x.how); }) || "off")).length === 0);
{
  const d = LIVE.default;
  const at = (st) => P.powerPlan(d.p, d.SR, st, "SI");
  const [cut, nom, chg] = ["cutoff", "nominal", "charged"].map((v) => at({ voltage: v }));
  const two = at({ dropPct: 2 }), one = at({ nMax: 1 });
  check("the reader's switches: a higher bus voltage lowers every current and never adds cable; a 2 % drop or fewer in parallel never saves any, and each pick obeys the setting",
    cut.V < nom.V && nom.V < chg.V && near(nom.V, d.SR.Nseries * C.vNom) && near(chg.V, d.SR.Nseries * C.vMax)
    && cut.feeders.every((f, i) => f.I > nom.feeders[i].I && nom.feeders[i].I > chg.feeders[i].I)
    && cut.cableKg >= nom.cableKg && nom.cableKg >= chg.cableKg
    && two.cableKg >= cut.cableKg && two.feeders.every((f) => f.pick.dropPct <= 2) && one.cableKg >= cut.cableKg && one.feeders.every((f) => f.pick.n === 1),
    `${fx(cut.cableKg, 1)} / ${fx(nom.cableKg, 1)} / ${fx(chg.cableKg, 1)} kg; 2 %: ${fx(two.cableKg, 1)}; one each: ${fx(one.cableKg, 1)}`);
  let threw = "";
  try { P.pwr(d.SR, "MTOW"); } catch (e) { threw = e.message; }
  check("pwr() refuses a sizing field outside POWER_FIELDS", /not in POWER_FIELDS/.test(threw));
}

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".evtol-power-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { PowerView, POWER_TITLE } from ${abs("src/panels/evtol-power/PowerView.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (props) => {
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.PowerView, props)); } catch (e) { err = e.message; }
  return { html, txt: text(html), err };
};
const rowHtml = (html, key) => { const i = html.indexOf(`<tr data-row="${key}"`); return i < 0 ? "" : html.slice(i, html.indexOf("</tr>", i)); };
const METRIC = /\d\s?(kg|mm|kW|g|m|W)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|in|ft|hp|oz)(?![\p{L}\/²³])/u;
for (const sys of ["SI", "IMP"]) {
  const R = over(LIVE, (c) => ({ plan: sys === "SI" ? c.si : c.imp, ...render({ params: c.p, SR: c.SR, U: makeUnits(sys === "IMP") }) }));
  check(`${sys}: every page renders with its three drawings, every table figure in its row, no null/undefined/NaN`,
    failing(R.map(([k, r]) => [k, (!r.err && /data-evtol-power-view/.test(r.html) && !BAD.test(r.txt)
      && ["data-power-sld", "data-power-map", "data-power-loop", "data-power-table"].every((a) => r.html.includes(a))
      && r.plan.table.rows.every((row) => row.cells.every((x) => text(rowHtml(r.html, row.key)).includes(x)))
      && r.txt.includes(r.plan.headline)) || r.err || "missing"])).length === 0,
    `default ${R[0][1].html.length} chars`);
  check(`${sys}: the F-13 caveat stands above the drawings and the table`,
    failing(R.map(([k, r]) => { const i = r.html.indexOf("data-f13-caveat"); return [k, (i > 0 && i < r.html.indexOf("data-power-sld") && i < r.html.indexOf("data-power-table") && r.txt.includes(P.F13_CAVEAT)) || `at ${i}`]; })).length === 0);
  const unitOff = (r) => (sys === "SI" ? (!IMPERIAL.test(r.txt) || r.txt.slice(Math.max(0, r.txt.search(IMPERIAL) - 60), r.txt.search(IMPERIAL) + 20))
    : (!METRIC.test(r.txt) || r.txt.slice(Math.max(0, r.txt.search(METRIC) - 60), r.txt.search(METRIC) + 20)));
  check(sys === "IMP" ? "IMP: no kg, mm, m, kW, g or W figure on the page" : "SI: no lb, in, ft, hp or oz figure on the page",
    failing(R.map(([k, r]) => [k, unitOff(r)])).length === 0, failing(R.map(([k, r]) => [k, unitOff(r)])).slice(0, 2).join(" | "));
}
{
  const d = LIVE.default;
  const nc = render({ params: d.p, SR: { ...d.SR, r2Converged: false }, U: makeUnits(false) });
  const ny = render({ params: { ...d.p, configType: "gyroplane" }, SR: d.SR, U: makeUnits(false) });
  const nr = render({ params: d.p, SR: { ...d.SR, PmotInstalledKW: 0 }, U: makeUnits(false) });
  const te = render({ params: CASES.turboelectric.p, SR: CASES.turboelectric.SR, U: makeUnits(false) });
  check("a sizing that has not converged, a layout it does not wire, no motor rating and the turboelectric design each get their notice and no wiring",
    /data-power-notice="not-converged"/.test(nc.html) && /data-power-notice="not-yet"/.test(ny.html) && /data-power-notice="no-rating"/.test(nr.html)
    && /data-power-notice="turboelectric"/.test(te.html) && !/data-evtol-power-view/.test(nc.html + ny.html + nr.html + te.html)
    && ![nc, ny, nr, te].some((r) => r.err || BAD.test(r.txt)));
  const huge = { ...d.SR, PmotInstalledKW: 5000 }, hp = P.powerPlan(d.p, huge, {}, "SI"), hr = render({ params: d.p, SR: huge, U: makeUnits(false) });
  check("a feeder no cable in the table carries is said so, in the headline and its row, with no figure made up",
    !hp.ok && hp.feeders.every((f) => f.pick === null) && /no cable in NASA's table carries every feeder/.test(hr.txt)
    && /none within the rule/.test(hr.txt) && !hr.err && !BAD.test(hr.txt), hp.headline.slice(0, 80));
}
check("analysis only: wiring, re-wiring and rendering leave every sizing result exactly as the engine returned it",
  failing(Object.entries(CASES).map(([k, c]) => [k, JSON.stringify(c.SR) === c.frozen || "changed"])).length === 0);

/* ── 4. Source ── */
console.log("\n4. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const files = {
    "power-plan.js": ["src/panels/evtol-power/power-plan.js", ["../../engine/battery-thermal.js", "../../engine/configuration.js", "../../lib/units.js", "../evtol-build/build-plan.js", "../evtol-pack/pack-plan.js"]],
    "PowerView.jsx": ["src/panels/evtol-power/PowerView.jsx", ["../../lib/theme.js", "../../ui/primitives.jsx", "../../ui/tokens.js", "./power-plan.js", "react"]],
  };
  const off = Object.entries(files).filter(([, [f, want]]) => JSON.stringify(imports(read(f))) !== JSON.stringify(want)).map(([n, [f]]) => `${n}: ${imports(read(f)).join(", ")}`);
  check("each module imports only its allowlist: the plan the cell, the layouts, the units and the build and pack plans; the panel the plan",
    off.length === 0, off.join(" | "));
  const plan = strip(read("src/panels/evtol-power/power-plan.js"));
  const used = [...plan.matchAll(/pwr\(SR, "(\w+)"\)/g)].map((m) => m[1]);
  const rest = plan.replace(/export function pwr\(SR, k\)/, "").replace(/return SR\?\.\[k\];/, "").replace(/pwr\(SR, "\w+"\)/g, "")
    .replace(/export function powerPlan\(params, SR,/, "").replace(/buildPlan\(params, SR\)/, "");
  check("the plan reads the sizing only through pwr(), every field it names is in POWER_FIELDS and every listed field is read, and it hands SR only to the build plan",
    !/\bSR\b/.test(rest) && used.every((k) => P.POWER_FIELDS.includes(k)) && P.POWER_FIELDS.every((k) => used.includes(k)),
    `${new Set(used).size} fields; ${P.POWER_FIELDS.filter((k) => !used.includes(k)).join(", ")}${(rest.match(/.{0,40}\bSR\b.{0,20}/) || [""])[0]}`);
  const panel = strip(read("src/panels/evtol-power/PowerView.jsx"));
  check("the panel reads no sizing field and works out no number: it hands SR to the plan, and all it calls are the plan's",
    !/\bSR\s*(\?\.|\.|\[)/.test(panel) && (panel.match(/\bSR\b/g) || []).length === 3 && !/Math\.|toFixed|toLocaleString|convertDisplay|Number\.|parseFloat|pickCable/.test(panel));
  check("motion follows the reader's setting: with prefers-reduced-motion the flow stands still; the observer is window.*",
    /prefers-reduced-motion: reduce/.test(panel) && /const moving = playing && !still;/.test(panel) && /window\.ResizeObserver/.test(panel)
    && !/[^.](setInterval|ResizeObserver)\(/.test(panel.replace(/window\.(setInterval|clearInterval|ResizeObserver)/g, "")));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const who = (re) => walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && re.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  const planUsers = who(/["'][^"'\n]*\/power-plan\.js["']/), viewUsers = who(/evtol-power\/PowerView\.jsx["']/);
  check("analysis only: only the panel imports the plan, and only the Build eVTOL tab imports the panel",
    JSON.stringify(planUsers) === JSON.stringify(["panels/evtol-power/PowerView.jsx"]) && JSON.stringify(viewUsers) === JSON.stringify(["tabs/BuildEvtolTab.jsx"]),
    `${planUsers.join(", ")} | ${viewUsers.join(", ")}`);
  const bt = read("src/tabs/BuildEvtolTab.jsx");
  const iCool = bt.indexOf("<CoolingView params={params} SR={SR} U={U}/>"), iPow = bt.indexOf("<PowerView params={params} SR={SR} U={U}/>"), iFly = bt.indexOf("<MissionFlight3D params={params} SR={SR}/>");
  check("the Build eVTOL tab mounts the powertrain once, after the cooling and before the flight, with the units",
    iCool >= 0 && iPow > iCool && iFly > iPow && (bt.match(/<PowerView /g) || []).length === 1, `cooling ${iCool}, power ${iPow}, flight ${iFly}`);
  const eng = read("src/engine.js");
  check("the engine exports the cruise motor's rating from the weight build-up, to 2 decimals, 0 when there is none",
    /cruiseRatingKWOut=cw\.cruiseRatingKW \?\? 0;/.test(eng) && /cruiseRatingKW:\+\(cruiseRatingKWOut\?\?0\)\.toFixed\(2\)/.test(eng));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
