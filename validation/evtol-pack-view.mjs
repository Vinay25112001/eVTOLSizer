/* =====================================================================
   EVTOL PACK VIEW — the sized battery pack, module by module, shows the
   sizer's cells and the cell's datasheet and nothing invented
   =====================================================================
   The pack view (src/panels/evtol-pack/) sits in the Build eVTOL tab
   between the build lab and the 3D mission flight. This gate holds it to,
   on the default design, on every layout the app's own layout switch
   makes from it, and on the default flown turboelectric:

     1. THE PACK THE SIZER COUNTED (pack-plan.js, pure):
        - the modules are whole X-57 16S modules and at most one shorter
          one, last, and their series groups add up to the sizer's Nseries;
        - Nseries × Npar = Ncells; the capacity is Npar × the cell's Ah;
          the voltage is Nseries × the cell's V; Nseries is the 800 V
          target over the cell's V, rounded; Npar is the fewest parallel
          cells whose nameplate covers the energy the sizer installs;
        - the hover current, I = P_hover / (Nseries × cell V), gives back
          the sizer's own C-rate and its I² R heat (so the "how" column
          tells the truth), and the pack-systems total is its four parts.
     2. EVERY ROW TRACES: each figure is recomputed here from the sizing
        result and PACK_CELL, formatted to the row's places and passed
        through the unit table, and must match the plan's text exactly, in
        SI and in imperial; no row is untraced and none is missing; the
        rows marked F-13 are exactly the ones that rest on the hover power
        (every figure that follows Npar or the hover current).
     3. THE DRAWING: modules never overlap and stay inside the tray; no
        module stands over a gap; the bus bars run junction box + →
        module 1 + … module n − → junction box −, each module's − to the
        next one's +; every cell the sizer counted is drawn, once, inside
        its module, none closer to another than its own diameter; each
        nickel plate joins one group's + face to the next one's − face, on
        the face it is drawn on; the module's + terminal stands over group
        1's free +, its − over the last group's free −.
     4. THE PANEL, RENDERED (the real PackView.jsx, bundled as
        validation/tab-render.mjs does): every row's figure on the page,
        no null/undefined/NaN, the F-13 caveat above the picture, an F-13
        tag on exactly the F-13 rows; imperial pages show no kg, mm, m, kW
        or Wh/kg figure and SI pages no lb, in, ft or hp; the notices for a
        layout the view does not draw, a sizing that has not converged and
        a sizing with no whole cell count.
     5. SOURCE: each module imports only its allowlist; the plan reads the
        sizing result through psr() only, every field it reads is in
        PACK_FIELDS and every PACK_FIELDS entry is read; the panel and the
        scene read no sizing field and the panel works out no number; one
        dynamic import of the scene; window.* observers; a fresh canvas
        removed with the scene; the WebGL context released; mounted once in
        the Build eVTOL tab, after the lab and before the flight, with U.

   Each check was planted to fail (see the CHG-064 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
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
import * as P from "../src/panels/evtol-pack/pack-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const BAD = /\b(null|undefined|NaN|Infinity)\b/;
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);

/* The app's layout switch (as validation/evtol-build-lab.mjs makes it). */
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
const TE_PARAMS = { ...DEFAULT_PARAMS, powertrain: "turboelectric" };
const CASES = Object.fromEntries([
  ["default", DEFAULT_PARAMS], ...KEYS.map((k) => [k, appSwitch(k)]), ["turboelectric", TE_PARAMS],
].map(([k, p]) => { const SR = runSizing(engineInputs(p)); return [k, { p, SR, si: P.packPlan(p, SR, "SI"), imp: P.packPlan(p, SR, "IMP") }]; }));
const NAMES = Object.keys(CASES);
const each = (f) => NAMES.map((k) => [k, f(CASES[k], k)]);
const over = (pairs, f) => pairs.map(([k, v]) => [k, f(v, k)]);

console.log("eVTOL pack view — the sized battery pack, module by module");
console.log("\n0. Cases");
check("the view draws exactly the six layouts the Build tab builds, and every case is a converged pack it draws",
  JSON.stringify([...P.PACK_LAYOUTS].sort()) === JSON.stringify([...KEYS].sort()) && KEYS.length === 6
  && NAMES.every((k) => CASES[k].si.ready && CASES[k].imp.ready) && CASES.turboelectric.si.te === true && !CASES.default.si.te,
  NAMES.map((k) => `${k} ${CASES[k].si.ready ? CASES[k].si.headline : CASES[k].si.kind}`).join("; "));

/* ── 1. The pack the sizer counted ── */
console.log("\n1. The pack the sizer counted");
const near = (a, b, tol) => Math.abs(a - b) <= tol;
check("the modules are whole 16S modules and at most one shorter one, last, adding up to Nseries",
  failing(each(({ SR, si }) => {
    const sp = si.layout3d.split, short = sp.filter((s) => s !== P.MODULE_SERIES);
    return P.MODULE_SERIES === 16 && sp.reduce((a, b) => a + b, 0) === SR.Nseries && short.length <= 1
      && (short.length === 0 || (sp[sp.length - 1] === short[0] && short[0] > 0 && short[0] < 16)) || sp.join(",");
  })).length === 0, `default ${CASES.default.si.layout3d.split.length} modules: ${CASES.default.si.rows.find((r) => r.key === "modules").text}`);
check("Nseries × Npar = Ncells; Npar × cell Ah = capacity; Nseries × cell V = voltage; Nseries = 800 V ÷ cell V, rounded",
  failing(each(({ SR }) => (SR.Nseries * SR.Npar === SR.Ncells && near(SR.PackAh, SR.Npar * C.ahNom, 0.051)
    && near(SR.PackV, SR.Nseries * C.vNom, 0.51) && SR.Nseries === Math.round(800 / C.vNom)) || `${SR.Nseries}S${SR.Npar}P ${SR.PackAh} Ah ${SR.PackV} V`)).length === 0);
/* The installed energy is reported to 0.001 kWh: one Wh either side. */
check("Npar is the fewest parallel cells whose nameplate covers the energy the sizer installs",
  failing(each(({ SR }) => {
    const need = SR.PackInstalledkWh * 1000, per = SR.Nseries * C.whNom;
    return (SR.Npar * per >= need - 1 && (SR.Npar - 1) * per < need + 1) || `Npar ${SR.Npar}: ${SR.Npar * per} Wh vs ${need} Wh`;
  })).length === 0, `default ${CASES.default.SR.Npar} × ${CASES.default.SR.Nseries * C.whNom} Wh ≥ ${CASES.default.SR.PackInstalledkWh} kWh`);
const Ihov = (SR) => SR.Phov * 1000 / (SR.Nseries * C.vNom), Icr = (SR) => SR.Pcr * 1000 / (SR.Nseries * C.vNom);
const Rpack = (SR) => C.rDcOhm * SR.Nseries / SR.Npar;
check("the hover and cruise currents give back the sizer's C-rates and its I² R heat",
  failing(each(({ SR }, k) => k === "turboelectric" || (near(Ihov(SR) / SR.PackAh, SR.CrateHov, 0.006) && near(Icr(SR) / SR.PackAh, SR.CrateCr, 0.006)
    && near(Ihov(SR) ** 2 * Rpack(SR), SR.Pheat, Math.max(1, SR.Pheat * 0.002)) && near(Icr(SR) ** 2 * Rpack(SR), SR.PheatCruise, Math.max(1, SR.PheatCruise * 0.002)))
    || `${(Ihov(SR) / SR.PackAh).toFixed(3)} C vs ${SR.CrateHov}; ${(Ihov(SR) ** 2 * Rpack(SR)).toFixed(0)} W vs ${SR.Pheat}`)).length === 0,
  `default ${Ihov(CASES.default.SR).toFixed(1)} A, ${(Ihov(CASES.default.SR) / CASES.default.SR.PackAh).toFixed(3)} C, ${(Ihov(CASES.default.SR) ** 2 * Rpack(CASES.default.SR)).toFixed(0)} W`);
check("the pack-systems total is the BMS, cooling, mounts and containment",
  failing(each(({ SR }) => near(SR.bmsMassKg + SR.btmsMassKg + SR.packMountMassKg + SR.packContainmentKg, SR.packSystemsMassKg, 0.25)
    || `${SR.bmsMassKg}+${SR.btmsMassKg}+${SR.packMountMassKg}+${SR.packContainmentKg} vs ${SR.packSystemsMassKg}`)).length === 0);

/* ── 2. Every row traces ── */
console.log("\n2. Every row traces, in SI and in imperial");
const grp = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const u = (v, dp, unit, sys) => { const c = convertDisplay(grp(v, dp), unit, sys); return `${c.value} ${c.unit}`; };
function expected(SR, sys, te) {
  const Ns = SR.Nseries, Np = SR.Npar, sp = P.moduleSplit(Ns), odd = sp.find((s) => s !== 16), nFull = sp.filter((s) => s === 16).length;
  const L = P.packLayout(Ns, Np);
  const E = {
    cell: C.name, cellV: `${grp(C.vNom, 1)} / ${grp(C.vMax, 1)} / ${grp(C.vMin, 1)} V`, cellAh: u(C.ahNom, 1, "Ah", sys), cellWh: u(C.whNom, 1, "Wh", sys),
    cellR: u(C.rDcOhm * 1000, 1, "mΩ", sys), cellI: u(C.iContA, 0, "A", sys), cellKg: u(C.massKg, 3, "kg", sys),
    cellSize: `${convertDisplay(grp(C.diameterMm, 2), "mm", sys).value} × ${u(C.heightMm, 2, "mm", sys)}`, cellSE: u(C.whPerKg, 0, "Wh/kg", sys),
    Ns: String(Ns), Np: String(Np), Ncells: grp(SR.Ncells, 0), modules: `${nFull} × 16S${odd ? ` + 1 × ${odd}S (uneven)` : ""}`,
    moduleV: `${grp(16 * C.vNom, 1)} / ${grp(16 * C.vMax, 1)} V`, ...(odd ? { oddV: `${grp(odd * C.vNom, 1)} / ${grp(odd * C.vMax, 1)} V` } : {}),
    moduleE: u(16 * Np * C.whNom / 1000, 2, "kWh", sys),
    PackV: u(SR.PackV, 0, "V", sys), Vmax: `${grp(Ns * C.vMax, 1)} / ${grp(Ns * C.vMin, 1)} V`, PackAh: u(SR.PackAh, 1, "Ah", sys),
    nameplate: u(SR.Ncells * C.whNom / 1000, 1, "kWh", sys), PackInstalledkWh: u(SR.PackInstalledkWh, 1, "kWh", sys),
    PackUsablekWh: u(SR.PackUsablekWh, 1, "kWh", sys), Rpack: u(Rpack(SR) * 1000, 1, "mΩ", sys), Wbat: u(SR.Wbat, 1, "kg", sys),
    cellsKg: u(SR.Ncells * C.massKg, 1, "kg", sys), packSizedBy: String(SR.packSizedBy ?? "—"),
    ...(te ? {} : {
      Ihov: u(Ihov(SR), 0, "A", sys), IcellHov: u(Ihov(SR) / Np, 1, "A", sys), CrateHov: `${grp(SR.CrateHov, 2)} C`, Pheat: u(SR.Pheat / 1000, 1, "kW", sys),
      cellPeakC: `${grp(SR.cellPeakC, 1)} °C (+${grp(SR.cellDTHoverK, 1)} K)`,
      Icr: u(Icr(SR), 0, "A", sys), CrateCr: `${grp(SR.CrateCr, 2)} C`, PheatCruise: u(SR.PheatCruise / 1000, 2, "kW", sys),
    }),
    bmsMassKg: u(SR.bmsMassKg, 1, "kg", sys), btmsMassKg: u(SR.btmsMassKg, 1, "kg", sys), packMountMassKg: u(SR.packMountMassKg, 1, "kg", sys),
    packContainmentKg: u(SR.packContainmentKg, 1, "kg", sys), packSystemsMassKg: u(SR.packSystemsMassKg, 1, "kg", sys),
    dims: `${L.dims.map((d) => convertDisplay(grp(d, 2), "m", sys).value).join(" × ")} ${sys === "IMP" ? "ft" : "m"}`,
  };
  return E;
}
/* What rests on the hover power: Npar (the energy) and everything that follows it, and the currents. */
const NOT_F13 = new Set(["cell", "cellV", "cellAh", "cellWh", "cellR", "cellI", "cellKg", "cellSize", "cellSE", "Ns", "modules", "moduleV", "oddV", "PackV", "Vmax"]);
for (const sys of ["SI", "IMP"]) {
  const plans = each((c) => (sys === "SI" ? c.si : c.imp));
  check(`${sys}: every row's figure is recomputed here and matches, and no row is missing or untraced`,
    failing(over(plans, (plan, k) => {
      const E = expected(CASES[k].SR, sys, plan.te), got = Object.fromEntries(plan.rows.map((r) => [r.key, r.text]));
      const bad = [...new Set([...Object.keys(E), ...Object.keys(got)])].filter((key) => E[key] !== got[key]);
      return bad.length === 0 && plan.rows.length === Object.keys(E).length || bad.map((key) => `${key} "${got[key]}" ≠ "${E[key]}"`).join("; ");
    })).length === 0, `${plans[0][1].rows.length} rows on the default`);
  check(`${sys}: the rows marked F-13 are exactly those that follow Npar or the hover current`,
    failing(over(plans, (plan, k) => plan.rows.every((r) => r.f13 === !NOT_F13.has(r.key)) || plan.rows.filter((r) => r.f13 === NOT_F13.has(r.key)).map((r) => r.key).join(","))).length === 0,
    `${plans[0][1].rows.filter((r) => r.f13).length} of ${plans[0][1].rows.length} on the default`);
}
check("every row says where it comes from: sized, datasheet, derived or drawn, with its how",
  NAMES.every((k) => CASES[k].si.rows.every((r) => ["sized", "datasheet", "derived", "drawn"].includes(r.basis) && r.how && r.label))
  && CASES.default.si.rows.filter((r) => r.basis === "sized").every((r) => P.PACK_FIELDS.includes(r.key) || ["Ns", "Np", "Ncells"].includes(r.key)));
check("the turboelectric pack has no hover or cruise rows and no current markers; the battery-electric ones have both",
  !CASES.turboelectric.si.rows.some((r) => /^(Hover|Cruise)$/.test(r.group)) && CASES.turboelectric.si.flow === null
  && KEYS.every((k) => CASES[k].si.flow && CASES[k].si.flow.hover > CASES[k].si.flow.cruise && CASES[k].si.rows.some((r) => r.key === "Ihov")));

/* ── 3. The drawing ── */
console.log("\n3. The drawing");
const EPS = 1e-9;
const aabb = (m) => m.center.map((c, i) => [c - m.size[i] / 2, c + m.size[i] / 2]);
const overlap = (a, b) => a.every(([lo, hi], i) => lo < b[i][1] - 1e-6 && b[i][0] < hi - 1e-6);
check("modules never overlap, stay inside the tray, and none stands over a gap",
  failing(each(({ si }) => {
    const L = si.layout3d, B = L.box, bx = L.modules.map(aabb);
    for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) if (overlap(bx[i], bx[j])) return `modules ${i + 1} and ${j + 1} overlap`;
    const inside = bx.every(([x, y, z]) => x[0] >= B.x0 - EPS && x[1] <= B.x1 + EPS && y[0] >= B.y0 - EPS && y[1] <= B.y1 + EPS && z[0] >= B.z0 - EPS && z[1] <= B.z1 + EPS);
    const over = L.modules.filter((m) => m.layer > 0).every((m) => L.modules.some((n) => n.layer === m.layer - 1 && n.col === m.col && n.row === m.row));
    return (inside && over) || (inside ? "a module over a gap" : "a module outside the tray");
  })).length === 0, `default: ${CASES.default.si.layout3d.modules.length} modules, ${new Set(CASES.default.si.layout3d.modules.map((m) => m.layer)).size} layers`);
const same = (a, b) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
check("the bus bars run junction box + → module 1 + … each module's − to the next one's + … last − → junction box −",
  failing(each(({ si }) => {
    const L = si.layout3d, M = L.modules, bars = L.bars;
    if (bars.length !== M.length + 1) return `${bars.length} bars for ${M.length} modules`;
    const ends = [[L.jbPlus, M[0].plus], ...M.slice(0, -1).map((m, i) => [m.minus, M[i + 1].plus]), [M[M.length - 1].minus, L.jbMinus]];
    return bars.every((b, i) => b.path.length === 4 && same(b.path[0], ends[i][0]) && same(b.path[3], ends[i][1])) || "a bar ends in the wrong place";
  })).length === 0, `default ${CASES.default.si.layout3d.bars.length} bars`);
check("the junction box stands in front of the tray, and the string's two ends are its + and −",
  NAMES.every((k) => { const L = CASES[k].si.layout3d; return L.jb.center[0] + L.jb.size[0] / 2 <= L.box.x0 + EPS && L.jbPlus[0] === L.jbMinus[0] && L.jbPlus[2] !== L.jbMinus[2]; }));
check("every cell the sizer counted is drawn once, inside its module, none closer to another than its diameter",
  failing(each(({ SR, si }) => {
    const L = si.layout3d; let n = 0;
    for (const m of L.modules) {
      const mc = P.moduleCells(m, L), [x, , z] = aabb(m), r = L.cellD / 2;
      n += mc.cells.length;
      if (mc.cells.length !== m.series * SR.Npar) return `module ${m.index + 1}: ${mc.cells.length} cells`;
      if (!mc.cells.every((c) => c.x - r >= x[0] - EPS && c.x + r <= x[1] + EPS && c.z - r >= z[0] - EPS && c.z + r <= z[1] + EPS)) return `module ${m.index + 1}: a cell outside`;
      /* cells stand on a grid of pitch L.pitch: hash to the grid; two in one slot would overlap */
      const seen = new Set();
      for (const c of mc.cells) { const key = `${Math.round(c.x / L.pitch * 2)},${Math.round(c.z / L.pitch * 2)}`; if (seen.has(key)) return `module ${m.index + 1}: two cells at one place`; seen.add(key); }
      if (L.pitch < L.cellD - EPS) return "the pitch is less than a cell";
    }
    return n === SR.Ncells || `${n} drawn, ${SR.Ncells} sized`;
  })).length === 0, `default ${CASES.default.SR.Ncells} cells, pitch ${(CASES.default.si.layout3d.pitch * 1000).toFixed(2)} mm for a ${C.diameterMm} mm cell`);
/* A group's + face is up if plusUp; a plate on top touches each group's top face. */
const face = (g, top) => (g.plusUp === top ? "+" : "−");
check("each nickel plate joins one group's + to the next one's −, on the face it is drawn on, and the groups it joins touch",
  failing(each(({ si }) => si.layout3d.modules.every((m) => P.moduleCells(m, si.layout3d).plates.every(({ a, b, top }) => {
    const touch = Math.abs(a.x0 - b.x0) < 1e-9 ? Math.abs(Math.min(a.za, a.zb, b.za, b.zb) - Math.max(a.za, a.zb, b.za, b.zb)) <= Math.abs(a.zb - a.za) * 2 + 1e-9 : Math.abs(a.za - b.za) < 1e-9;
    return face(a, top) !== face(b, top) && touch;
  })) || "a plate joins like to like")).length === 0);
check("the module's + terminal stands over group 1's free +, its − over the last group's free −, both at the spine end",
  failing(each(({ si }) => si.layout3d.modules.every((m) => {
    const mc = P.moduleCells(m, si.layout3d), g0 = mc.groups[0], gl = mc.groups[mc.groups.length - 1];
    const firstTopFree = !mc.plates[0].top, lastTopFree = !mc.plates[mc.plates.length - 1].top;
    return firstTopFree && lastTopFree && face(g0, true) === "+" && face(gl, true) === "−"
      && m.plus[0] >= g0.x0 && m.plus[0] <= g0.x1 && m.minus[0] >= gl.x0 && m.minus[0] <= gl.x1 && g0.j === 0 && gl.j === 0;
  }) || "a terminal over the wrong face")).length === 0);

/* ── 4. The panel, rendered ── */
console.log("\n4. The panel, rendered");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".evtol-pack-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { PackView, PACK_TITLE } from ${abs("src/panels/evtol-pack/PackView.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (props) => {
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.PackView, props)); } catch (e) { err = e.message; }
  return { html, txt: text(html), err };
};
const rowHtml = (html, key) => { const i = html.indexOf(`data-row="${key}"`); return i < 0 ? "" : html.slice(i, html.indexOf("</tr>", i)); };
/* a unit is a whole word: "12.8 mΩ" is not a figure in metres */
const METRIC = /\d\s?(kg|mm|kW|Wh\/kg|g|m)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|in|ft|hp|oz|Wh\/lb)(?![\p{L}\/²³])/u;
for (const sys of ["SI", "IMP"]) {
  const R = each((c) => ({ plan: sys === "SI" ? c.si : c.imp, ...render({ params: c.p, SR: c.SR, U: makeUnits(sys === "IMP") }) }));
  check(`${sys}: every page renders, with every row's figure in its row and no null/undefined/NaN`,
    failing(over(R, (r, k) => (!r.err && /data-evtol-pack-view/.test(r.html) && !BAD.test(r.txt)
      && r.plan.rows.every((row) => text(rowHtml(r.html, row.key)).includes(row.text))) || r.err || r.plan.rows.filter((row) => !text(rowHtml(r.html, row.key)).includes(row.text)).map((row) => row.key).join(","))).length === 0,
    `default ${R[0][1].html.length} chars`);
  check(`${sys}: the F-13 caveat stands above the picture, and exactly the F-13 rows carry the tag`,
    failing(over(R, (r, k) => {
      const i = r.html.indexOf("data-f13-caveat"), j = r.html.indexOf("data-pack-figures");
      const tags = r.plan.rows.filter((row) => /data-f13=""/.test(rowHtml(r.html, row.key))).map((row) => row.key);
      return (i > 0 && i < j && r.txt.includes(P.F13_CAVEAT) && JSON.stringify(tags) === JSON.stringify(r.plan.rows.filter((row) => row.f13).map((row) => row.key)))
        || `caveat at ${i}, tags ${tags.length}`;
    })).length === 0);
  check(sys === "IMP" ? "IMP: no kg, mm, m, kW, g or Wh/kg figure on the page; lb, in, ft and hp where they belong"
                      : "SI: no lb, in, ft, hp, oz or Wh/lb figure on the page",
    failing(over(R, (r, k) => {
      const fig = r.plan.rows.map((row) => `${row.text} ${row.how}`).join(" | ") + " " + r.plan.notes.join(" ") + " " + r.plan.headline;
      if (sys === "SI") return !IMPERIAL.test(r.txt) || r.txt.match(IMPERIAL)[0];
      return (!METRIC.test(r.txt) && /\d lb\b/.test(fig) && /\d in\b/.test(fig) && /\d ft\b/.test(fig) && (r.plan.te || /\d hp\b/.test(fig))) || (r.txt.match(METRIC)?.[0] ?? "no imperial figure");
    })).length === 0);
}
{
  const d = CASES.default;
  const nc = render({ params: d.p, SR: { ...d.SR, r2Converged: false }, U: makeUnits(false) });
  const ny = render({ params: { ...d.p, configType: "gyroplane" }, SR: d.SR, U: makeUnits(false) });
  const np = render({ params: d.p, SR: { ...d.SR, Npar: 0, Ncells: 0 }, U: makeUnits(false) });
  check("a sizing that has not converged, a layout the view does not draw and a sizing with no whole cell count each get their notice and no pack",
    /data-pack-notice="not-converged"/.test(nc.html) && /data-pack-notice="not-yet"/.test(ny.html) && /data-pack-notice="no-pack"/.test(np.html)
    && !/data-evtol-pack-view/.test(nc.html + ny.html + np.html) && !nc.err && !ny.err && !np.err && !BAD.test(nc.txt + ny.txt + np.txt),
    `${nc.txt.slice(0, 60)}… | ${ny.txt.slice(0, 60)}…`);
}

/* ── 5. Source ── */
console.log("\n5. Source");
{
  const plan = read("src/panels/evtol-pack/pack-plan.js"), scene = read("src/panels/evtol-pack/pack-scene.js");
  const kit = read("src/panels/cutaway/kit.js"), panel = read("src/panels/evtol-pack/PackView.jsx");
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const ALLOW = {
    "pack-plan.js": [plan, ["../../engine/battery-thermal.js", "../../engine/configuration.js", "../../lib/units.js"]],
    "pack-scene.js": [scene, ["../cutaway/kit.js", "./pack-plan.js", "three"]],
    "kit.js": [kit, ["./heat-ramp.js", "three", "three/addons/controls/OrbitControls.js", "three/addons/renderers/CSS2DRenderer.js"]],
    "PackView.jsx": [panel, ["../../lib/theme.js", "../../ui/primitives.jsx", "../../ui/tokens.js", "./pack-plan.js", "react"]],
  };
  const off = Object.entries(ALLOW).filter(([, [s, want]]) => JSON.stringify(imports(s)) !== JSON.stringify(want)).map(([f, [s]]) => `${f}: ${imports(s).join(", ")}`);
  check("each module imports only its allowlist: the plan the engine's cell and layouts and the unit table, the scene the kit and the plan, the kit three.js and the shared heat ramp, the panel the plan",
    off.length === 0, off.join(" | "));
  const body = strip(plan).replace(/export function psr\(SR, k\) \{[\s\S]*?\n\}/, "");
  const used = [...new Set([...body.matchAll(/psr\(SR, "([A-Za-z0-9_]+)"\)/g)].map((m) => m[1]))].sort();
  check("the plan reads the sizing result through psr() only, reads only PACK_FIELDS, and reads every one of them",
    !/\bSR\s*(\?\.|\.|\[)/.test(body) && JSON.stringify(used) === JSON.stringify([...P.PACK_FIELDS].sort())
    && (() => { try { P.psr({}, "MTOW"); return false; } catch { return true; } })(), `${used.length} fields`);
  check("the panel and the scene read no sizing field; the panel hands SR to the plan and works out no number",
    !/\bSR\s*(\?\.|\.|\[)/.test(strip(panel) + strip(scene) + strip(kit)) && !/\bSR\b/.test(strip(scene) + strip(kit))
    && (strip(panel).match(/\bSR\b/g) || []).length === 3 && !/Math\.|toFixed|toLocaleString|convertDisplay/.test(strip(panel)));
  check("one dynamic import, of the scene, when the panel comes into view; window.* observers",
    (strip(panel).match(/import\(/g) || []).length === 1 && /import\("\.\/pack-scene\.js"\)/.test(panel)
    && /window\.IntersectionObserver/.test(panel) && /window\.ResizeObserver/.test(panel) && !/[^.]\b(IntersectionObserver|ResizeObserver)\(/.test(strip(panel).replace(/window\.(IntersectionObserver|ResizeObserver)/g, "")));
  check("a fresh canvas for every scene, removed with it, and the WebGL context released",
    /canvas = document\.createElement\("canvas"\);/.test(panel) && /apiRef\.current\?\.dispose\(\); apiRef\.current = null; canvas\?\.remove\(\);/.test(panel)
    && !/<canvas/.test(panel) && /forceContextLoss\(\)/.test(kit) && /dispose\(\)/.test(scene));
  const bt = read("src/tabs/BuildEvtolTab.jsx");
  const iLab = bt.indexOf("<EvtolBuildLab params={params} SR={SR}/>"), iPack = bt.indexOf("<PackView params={params} SR={SR} U={U}/>"), iFly = bt.indexOf("<MissionFlight3D params={params} SR={SR}/>");
  check("the Build eVTOL tab mounts the pack view once, after the lab and before the flight, with the units",
    iLab >= 0 && iPack > iLab && iFly > iPack && (bt.match(/<PackView /g) || []).length === 1 && /const \{ params, SR, U \} = ctx;/.test(bt),
    `lab ${iLab}, pack ${iPack}, flight ${iFly}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
