/* =====================================================================
   SLENDER BODY GATE (CHG-106, WT-4 part 2)
   =====================================================================
   The Stability tab sets Munk's fuselage moment for a body of the sized
   fuselage's length beside the sizer's long-body moment
   (src/lib/slender-body.js, src/panels/FuselageMomentPanel.jsx). This gate
   holds:

   1. MUNK'S TABLE I (NACA Report 184, p. 20, read on the page image): its
      k2 - k1 column is its k2 less its k1 in every row; H. Lamb's exact
      coefficients for ellipsoids of revolution give every entry within
      0.0025 at the printed lengths, and with one length per row (the
      printed length column is approximate) ten of the eleven rows to the
      printed digit; the sphere and the long-body limits.
   2. THE READING of the table: the printed value at every printed length,
      straight lines between, nothing outside, and how far those lines
      stay from Lamb's curve.
   3. THE SIZER'S BODY: the moment, the neutral-point shift and the volume
      the engine prints in its own check row, rebuilt for nine designs; the
      ellipsoid of the same length and volume; the default design pinned;
      the sizing result not changed; the refusals.
   4. THE TAB, rendered: the panel on the Stability tab under the CG and
      neutral-point charts, its sentences and three rows in SI and
      imperial, the notes, and the three refusals.
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MUNK_TABLE_I, MUNK_TABLE_TOP, munkK21, fuselageMoment } from "../src/lib/slender-body.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const HALF = 0.0005 + 1e-9;   // half a unit of the table's third decimal

/* H. Lamb's inertia coefficients of a prolate ellipsoid of revolution, f = length / diameter (Hydrodynamics, s. 373;
   the source of Munk's Table I). Used here only to check the table and its reading. */
function lamb(f) {
  const e = Math.sqrt(1 - 1 / (f * f)), L = Math.log((1 + e) / (1 - e));
  const a0 = ((2 * (1 - e * e)) / e ** 3) * (L / 2 - e), b0 = 1 / (e * e) - ((1 - e * e) / (2 * e ** 3)) * L;
  const k1 = a0 / (2 - a0), k2 = b0 / (2 - b0);
  return { k1, k2, d: k2 - k1, kp: (e ** 4 * (b0 - a0)) / ((2 - e * e) * (2 * e * e - (2 - e * e) * (b0 - a0))) };
}
const rows = MUNK_TABLE_I.slice(1);   // the sphere row is a limit, not a computed entry

/* ── 1. Munk's Table I ─────────────────────────────────────────────── */
console.log("1. MUNK'S TABLE I (NACA R-184, p. 20): length in diameters, k1, k2, k2 - k1, k'");
check("twelve rows from the sphere to 9.97 diameters, lengths increasing, k2 - k1 increasing with length",
  MUNK_TABLE_I.length === 12 && MUNK_TABLE_I[0].join() === "1,0.5,0.5,0,0" && MUNK_TABLE_TOP === 9.97
  && MUNK_TABLE_I.every((r, i) => i === 0 || (r[0] > MUNK_TABLE_I[i - 1][0] && r[3] > MUNK_TABLE_I[i - 1][3])));
const colBad = MUNK_TABLE_I.filter((r) => Math.abs(r[2] - r[1] - r[3]) > 1e-9);
check("the k2 - k1 column is the k2 column less the k1 column, in every row (so no entry was misread alone)", colBad.length === 0,
  colBad.map((r) => r.join(" ")).join(" | "));
let worstPrinted = 0;
for (const [f, k1, k2, d, kp] of rows) {
  const r = lamb(f);
  worstPrinted = Math.max(worstPrinted, Math.abs(r.k1 - k1), Math.abs(r.k2 - k2), Math.abs(r.d - d), Math.abs(r.kp - kp));
}
check(`Lamb's exact coefficients at the printed lengths: all 44 entries within 0.0025 (worst ${worstPrinted.toFixed(4)})`, worstPrinted < 0.0025 && worstPrinted > HALF);
const fitted = rows.map(([f0, ...pr]) => {
  let best = { m: Infinity, f: f0 };
  for (let f = f0 - 0.05; f <= f0 + 0.05; f += 0.0002) {
    const r = lamb(f), m = Math.max(...[r.k1, r.k2, r.d, r.kp].map((x, i) => Math.abs(x - pr[i])));
    if (m < best.m) best = { m, f };
  }
  return { f0, ...best };
});
const missRows = fitted.filter((q) => q.m > HALF);
check("with one length per row, within 0.05 of the printed one, ten of the eleven rows match all four printed entries to the printed digit; the row at 2.00 diameters is the one that does not",
  missRows.length === 1 && missRows[0].f0 === 2 && missRows[0].m < 0.002 && fitted.every((q) => Math.abs(q.f - q.f0) < 0.04),
  fitted.map((q) => `${q.f0}: ${q.f.toFixed(3)} (${(q.m * 1000).toFixed(2)}e-3)`).join(", "));
const sph = lamb(1 + 1e-6), lng = lamb(1e4);
check("the limits: a sphere has k1 = k2 = 1/2, a very long body k2 - k1 = 1 and k' = 1 (the sizer's value)",
  Math.abs(sph.k1 - 0.5) < 1e-5 && Math.abs(sph.k2 - 0.5) < 1e-5 && Math.abs(lng.d - 1) < 1e-5 && Math.abs(lng.kp - 1) < 1e-3);

/* ── 2. The reading of the table ───────────────────────────────────── */
console.log("\n2. THE READING: k2 - k1 at a length, straight lines between the printed rows");
check("at every printed length the printed k2 - k1, exactly", MUNK_TABLE_I.every((r) => munkK21(r[0]) === r[3]));
const mids = MUNK_TABLE_I.slice(1).map((r, i) => [(r[0] + MUNK_TABLE_I[i][0]) / 2, (r[3] + MUNK_TABLE_I[i][3]) / 2]);
check("halfway between two rows, the mean of the two", mids.every(([f, k]) => Math.abs(munkK21(f) - k) < 1e-12));
check("nothing outside the table: below 1, above 9.97, not a number", [0.99, 9.9701, 25, -1, NaN, undefined, null].every((f) => munkK21(f) === null));
const gap = (lo, hi) => { let g = 0; for (let f = lo + 1e-6; f <= hi; f += 0.002) g = Math.max(g, Math.abs(munkK21(f) - lamb(f).d)); return g; };
const g4 = gap(3.99, 9.97), g3 = gap(2.99, 9.97), g15 = gap(1.5, 2.99);
check(`the straight lines stay within 0.0025 of Lamb's curve from 4 to 10 diameters (${g4.toFixed(4)}), 0.007 from 3 (${g3.toFixed(4)}), 0.013 from 1.5 (${g15.toFixed(4)})`,
  g4 < 0.0025 && g3 < 0.007 && g15 < 0.013 && g15 > 0.01);

/* ── 3. The sizer's body ───────────────────────────────────────────── */
console.log("\n3. THE SIZER'S BODY: the engine's own check row, rebuilt");
const run = (over) => { const P = { ...DEFAULT_PARAMS, ...over }; return { P, SR: runSizing(engineInputs(P, null)) }; };
const DESIGNS = [["default", {}], ["elliptic section 1.65 x 1.4 m", { fusHeight: 1.4 }], ["prismatic 0.75", { fusPrismatic: 0.75 }],
  ["prismatic 0.2 (held at 0.3)", { fusPrismatic: 0.2 }], ["prismatic 1.3 (held at 1)", { fusPrismatic: 1.3 }], ["volume typed, 14 m3", { fusVolumeM3: 14 }],
  ["lift + cruise", { configType: "lift_cruise" }], ["tiltrotor", { configType: "tiltrotor" }], ["fuselage 4 m, fixed", { fusLen: 4, fuselageSizing: "fixed" }]];
const rebuilt = DESIGNS.map(([name, over]) => {
  const { P, SR } = run(over), F = fuselageMoment(SR, P);
  const row = (SR.checks ?? []).find((c) => c.label === "Fuselage pitch moment in NP")?.val ?? "";
  const cma = +(row.match(/Cm_alpha,fus = \+([\d.]+)\/rad/)?.[1] ?? NaN), fwd = row.match(/forward ([\d.]+) m = ([\d.]+)% MAC/), vol = +(row.match(/equivalent volume ([\d.]+) m/)?.[1] ?? NaN);
  return { name, ok: agrees(F, SR, cma, fwd, vol), F, SR, P, cma, fwd, vol,
    txt: `${name}: ${F.CmaSizer?.toFixed(4)} vs ${cma}, ${(-F.dxSizer).toFixed(4)} vs ${fwd?.[1]}, vol ${F.vol?.toFixed(2)} vs ${vol}` };
});
/* THE TOLERANCES ARE THE ROUNDING, figure by figure (CHG-135). The row prints
   Cm_alpha and the shift to 3 decimals, % MAC and the volume to 1; this rebuild
   reads Swing (2 decimals), MAC (3), CLaW (4) and, for the volume, the
   fuselage length (3) from the result, while the
   engine's row uses them unrounded. So each bound is the print's half step plus
   the value times the relative half steps of the outputs it is built from. A
   fixed 6e-4 had only 1e-4 above the print's own half step: the tiltrotor's
   Swing 14.94 and MAC 1.350 are worth 0.0008 on its Cm_alpha 1.096, and the
   default's 11.0500 m3 from the length 8.613 sits on the print's 11.05 step
   that the engine's unrounded length falls just below (it prints 11.0). */
function agrees(F, SR, cma, fwd, vol) {
  if (F.status !== "ok" || !fwd) return false;
  const rS = 0.005 / SR.Swing, rC = 0.0005 / SR.MAC, rA = 0.00005 / SR.CLaW, rV = F.volTyped ? 0 : 0.0005 / F.L;
  const pct = (-100 * F.dxSizer) / F.MAC;
  return Math.abs(F.CmaSizer - cma) <= 5e-4 + Math.abs(F.CmaSizer) * (rS + rC + rV) + 1e-9
    && Math.abs(-F.dxSizer - +fwd[1]) <= 5e-4 + Math.abs(F.dxSizer) * (rS + rA + rV) + 1e-9
    && Math.abs(pct - +fwd[2]) <= 0.05 + Math.abs(pct) * (rS + rC + rA + rV) + 1e-9 && Math.abs(F.vol - vol) <= 0.05 + F.vol * rV + 1e-9;
}
/* ...and they are tight enough to see a formula drift: the same rebuild moved
   by 0.5 % (Cm_alpha, the shift with it) must fail on every design. */
const drift = rebuilt.filter((q) => agrees({ ...q.F, CmaSizer: q.F.CmaSizer * 1.005, dxSizer: q.F.dxSizer * 1.005 }, q.SR, q.cma, q.fwd, q.vol));
check("the bounds are each figure's rounding, and a 0.5 % drift in the rebuilt Cm_alpha fails on every design",
  drift.length === 0, drift.map((q) => q.name).join(", ") || `${rebuilt.length} designs`);
check("for nine designs (sections, prismatic coefficients held as the engine holds them, a typed volume, three layouts, a short fuselage) the sizer's Cm_alpha, its neutral-point shift in m and % MAC and its volume are the engine's printed figures",
  rebuilt.every((q) => q.ok), rebuilt.filter((q) => !q.ok).map((q) => q.txt).join(" | ") || rebuilt.map((q) => q.txt).slice(0, 3).join(" | "));
const D = rebuilt[0].F;
check("the ellipsoid has the body's length and volume, and its length in diameters is what the table is read at",
  rebuilt.every(({ F }) => Math.abs((Math.PI / 6) * F.dE ** 2 * F.L - F.vol) < 1e-9 * F.vol && Math.abs(F.f - F.L / F.dE) < 1e-12 && F.k === munkK21(F.f)));
check("Munk's moment is k2 - k1 times the sizer's, and the margin moves by (1 - (k2 - k1)) Cm_alpha / CL_alpha",
  rebuilt.every(({ F, SR }) => Math.abs(F.CmaSizer - (2 * F.vol) / (SR.Swing * SR.MAC)) < 1e-12 && Math.abs(F.CmaMunk - F.k * F.CmaSizer) < 1e-12
    && Math.abs(F.SMmunk - F.SM - ((1 - F.k) * F.CmaSizer) / SR.CLaW) < 1e-12 && F.SM === SR.SM));
const pin = { f: 5.50236, k: 0.85459, vol: 11.05003, CmaSizer: 0.87224, CmaMunk: 0.74540, SMmunk: 0.17517 };
check("the default design: 5.502 diameters, k2 - k1 0.8546, 11.05 m3, Cm_alpha 0.8722 (Munk 0.7454), margin 15.0 % (Munk 17.52 %)",
  Object.entries(pin).every(([k, v]) => Math.abs(D[k] - v) < 1e-5) && D.SM === 0.15, JSON.stringify(Object.fromEntries(Object.keys(pin).map((k) => [k, +D[k].toFixed(6)]))));
const { P: P0, SR: S0 } = run({}), before = JSON.stringify(S0), pBefore = JSON.stringify(P0);
fuselageMoment(S0, P0);
check("the sizing result and the inputs are not changed by the check", JSON.stringify(S0) === before && JSON.stringify(P0) === pBefore);
const mc = run({ configType: "multicopter" }), Fmc = fuselageMoment(mc.SR, mc.P);
const thin = fuselageMoment(S0, { ...P0, fusVolumeM3: 0.5 }), fat = fuselageMoment(S0, { ...P0, fusVolumeM3: 400 });
check("refused: no wing (multicopter: the body, no margin), no body (no diameter, even with a volume typed in; no length; no result), a body outside the table (25.9 and 0.9 diameters)",
  Fmc.status === "no-wing" && Math.abs(Fmc.f - D.f) < 1e-9 && Fmc.SMmunk === undefined
  && fuselageMoment(S0, { ...P0, fusDiam: 0 }).status === "no-body" && fuselageMoment(S0, { ...P0, fusDiam: 0, fusVolumeM3: 14 }).status === "no-body" && fuselageMoment({ ...S0, fusLen: 0 }, P0).status === "no-body" && fuselageMoment(null, null).status === "no-body"
  && thin.status === "outside" && Math.abs(thin.f - 25.87) < 0.01 && fat.status === "outside" && Math.abs(fat.f - 0.915) < 0.001 && thin.CmaMunk === undefined,
  `${Fmc.status} ${thin.status} ${thin.f?.toFixed(2)} ${fat.status} ${fat.f?.toFixed(3)}`);

/* ── 4. The tab, rendered ──────────────────────────────────────────── */
console.log("\n4. THE TAB, rendered: Stability with the slender-body panel");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".slender-body-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  writeFileSync(entry, `export { StabilityTab } from ${at("src/tabs/StabilityTab.jsx")};\nexport { FuselageMomentPanel } from ${at("src/panels/FuselageMomentPanel.jsx")};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const M = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const SI = makeUnits(false), IMP = makeUnits(true);
  const tab = (SR, P, U) => renderToStaticMarkup(React.createElement(M.StabilityTab, { SR, params: P, U, TTP: {}, tab: 6, convertCheckVal: (v) => v }));
  const panel = (SR, P, U = SI) => renderToStaticMarkup(React.createElement(M.FuselageMomentPanel, { SR, params: P, U }));
  const part = (h, key) => { const m = h.match(new RegExp(`data-sb="${key}"[^>]*>([\\s\\S]*?)</div>`)); return m ? text(m[1]) : null; };
  const rowText = (h, key) => { const m = h.match(new RegExp(`data-sb-row="${key}">([\\s\\S]*?)</tr>`)); return m ? text(m[1]) : null; };
  const hSI = tab(S0, P0, SI), hUS = tab(S0, P0, IMP);
  const at1 = hSI.indexOf('data-sb="panel"'), atNP = hSI.indexOf("CG / NP / AC Positions"), atMTOW = hSI.indexOf("MTOW Composition");
  check("the panel is on the Stability tab once, after the CG / NP / AC positions and before the MTOW composition and feasibility checks",
    hSI.split('data-sb="panel"').length === 2 && atNP > 0 && at1 > atNP && atMTOW > at1);
  const bodySI = part(hSI, "body");
  check("SI: the body in words: 8.613 m long and 1.65 m across, 11.05 m³ (0.60 of the cylinder), the ellipsoid 1.565 m across and 5.50 diameters long, k2 - k1 0.855",
    !!bodySI && bodySI.includes("8.613 m long and 1.65 m across, with a volume of 11.05 m³ (0.60 of the cylinder of that length and diameter)")
    && bodySI.includes("1.565 m across, 5.50 diameters long") && bodySI.includes("is 0.855. The sizer takes the long-body value, 1."), bodySI);
  const want = { cma: "Fuselage Cm_α, per radian (destabilising) 0.745 0.872 +17.0 %",
    dx: "Neutral point moved forward by the fuselage 0.215 m (14.8 % MAC) 0.252 m (17.3 % MAC) +2.5 % MAC",
    sm: "Static margin at the sized wing station 17.5 % MAC 15.0 % MAC −2.5 % MAC" };
  check("SI: the three rows: Cm_alpha 0.745 against 0.872, the neutral point moved 14.8 % MAC against 17.3 %, the margin 17.5 % against 15.0 %",
    Object.entries(want).every(([k, v]) => rowText(hSI, k) === v), Object.keys(want).map((k) => rowText(hSI, k)).join(" | "));
  const bodyUS = part(hUS, "body");
  check("imperial: the lengths in feet and the volume in cubic feet (28.26 ft, 5.41 ft, 390.2 ft³, 5.14 ft); the ratios as in SI",
    !!bodyUS && bodyUS.includes("28.26 ft long and 5.41 ft across, with a volume of 390.2 ft³") && bodyUS.includes("5.14 ft across, 5.50 diameters long")
    && rowText(hUS, "dx") === "Neutral point moved forward by the fuselage 0.71 ft (14.8 % MAC) 0.83 ft (17.3 % MAC) +2.5 % MAC"
    && rowText(hUS, "cma") === want.cma && rowText(hUS, "sm") === want.sm, `${bodyUS} | ${rowText(hUS, "dx")}`);
  check("the sentence that reads it: the sizer's margin is on the safe side, by 2.5 % MAC",
    part(hSI, "reading") === "The sizer's fuselage moment is the larger, so the margin it reports is on the safe side: by Munk's figure for a body of this length the margin is 2.5 % MAC more.", part(hSI, "reading"));
  const method = part(hSI, "method"), limits = part(hSI, "limits");
  check("the notes: the chart, NACA Report 184 eq. 23 and Table I from Lamb, and the bare-hull 70 %",
    hSI.includes('data-sb="chart"') && part(hSI, "key")?.startsWith("Blue: Table I")
    && !!method && method.includes("NACA Report 184 (M. M. Munk, 1924)") && method.includes("(its eq. 23)") && method.includes("H. Lamb's for ellipsoids of revolution")
    && !!limits && limits.includes("about 70 % of the perfect-fluid moment"));
  const clean = DESIGNS.flatMap(([, over]) => { const { P, SR } = run(over); return [panel(SR, P, SI), panel(SR, P, IMP)]; }).map(text);
  check("no NaN, undefined or Infinity in the panel, nine designs in SI and imperial", clean.every((t) => !/NaN|undefined|Infinity/.test(t) && t.includes("Sizer against Munk")));
  const hMC = tab(mc.SR, mc.P, SI), noWing = part(hMC, "no-wing"), out = part(panel(S0, { ...P0, fusVolumeM3: 0.5 }), "outside"), none = part(panel(S0, { ...P0, fusDiam: 0 }), "none");
  check("the refusals printed, with no table: no wing (on the multicopter's Stability tab), outside the table, no body",
    !!noWing && noWing.endsWith("This layout has no wing, so no mean aerodynamic chord and no neutral point for the fuselage's moment to move.") && !hMC.includes("data-sb-row")
    && !!out && out.includes("25.87 diameters long. That is outside Munk's Table I, which runs from 1 to 9.97 diameters")
    && none === "The design has no fuselage length or diameter, so there is no body to check.", `${noWing} | ${out} | ${none}`);
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("SLENDER BODY GATE FAILED"); process.exit(1); }
console.log("SLENDER BODY GATE PASSED");
