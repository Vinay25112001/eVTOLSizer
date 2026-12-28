/* =====================================================================
   THE U.S. STANDARD ATMOSPHERE, 1976 (CHG-108, WT-5 part 1)
   =====================================================================
   src/engine/ussa76.js is the standard atmosphere written from NASA
   TM-X-74335 itself, and src/lib/standard-atmosphere.js with
   src/panels/StandardAtmospherePanel.jsx puts it on the Weather tab at
   the design's heights. This gate checks:

   1. CONSTANTS. The module's constants and layers are the document's
      (Table 2B, pp. 3-4, Table 4), with S = 110.4 K (p. 19, eq. (51)),
      not Table 2's "110 K".
   2. TABLE I. Seventeen rows of the document's Table I, read from its
      printed pages (geopotential and geometric pages, -5 to 75 km, at
      least one row in each of the seven layers): temperature, pressure,
      density and the other height,
      each to within one unit of the last printed figure. The table's
      last figure is not rounded the same way throughout (its pressures
      sit below the equations' by up to one unit, its densities either
      side), so one unit is the tolerance; the equations' own values are
      not moved to meet it.
   3. TABLE 10. The sea-level speed of sound, viscosity, kinematic
      viscosity, density and pressure scale height.
   4. LIMITS. The module refuses heights outside -5 to 80 km.
   5. THE OTHER ATMOSPHERES. makeISA (to 11 km'), makeJetISA (to 20
      km'), the drone's isaDensity (to 11 km') and the engine cycle's
      flight condition (to 20 km') agree with it to 1e-5; the sizer's
      viscosity, a power law, is within 2 % of Sutherland's over 0-6 km
      and days from ISA-30 to ISA+35 (it is 1.51 % at worst there).
   6. THE PLAN. The panel's rows are the module's at the design's three
      heights; its last two columns the sizer's own air against it; a
      sizing day other than the standard one gets its own line.
   7. THE PANEL. The real Weather tab, rendered without a city, in SI and
      imperial: the panel under the city panels, the rows as pinned.

   Every check here is killed by at least one mutant of the module, the
   plan or the panel (CHG-108's record).
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as A from "../src/engine/ussa76.js";
import { makeISA, viscosity } from "../src/engine/atmosphere.js";
import { makeJetISA } from "../src/classes/transport/atmosphere.js";
import { isaDensity } from "../src/classes/drone/sizing.js";
import { flightCondition } from "../src/classes/aircraft/powerplant/cycle.js";
import { standardAtmospherePlan, layerTable } from "../src/lib/standard-atmosphere.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";

let passes = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { passes++; console.log(`  PASS  ${name}${detail ? `   ${detail}` : ""}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `   ${detail}` : ""}`); }
}
const rel = (a, b) => a / b - 1;

/* ── 1. CONSTANTS ─────────────────────────────────────────────────── */
const C = A.USSA76;
check("the constants are the document's (Table 2B, pp. 3-4)",
  C.g0 === 9.80665 && C.Rstar === 8.31432e3 && C.M0 === 28.9644 && C.P0 === 101325 && C.T0 === 288.15
  && C.r0 === 6356766 && C.beta === 1.458e-6 && C.gamma === 1.4,
  "g0 9.80665, R* 8.31432e3, M0 28.9644, P0 101325, T0 288.15, r0 6356.766 km, beta 1.458e-6, gamma 1.40");
check("Sutherland's temperature is 110.4 K, as p. 19 gives it under eq. (51) and Table 10's viscosity needs, not Table 2's 110 K",
  C.S === 110.4, `S = ${C.S} K`);
check("the layers are Table 4's: bases 0, 11, 20, 32, 47, 51, 71, 84.852 km' and gradients -6.5, 0, +1.0, +2.8, 0, -2.8, -2.0 K/km'",
  JSON.stringify(A.LAYER_BASE_M) === JSON.stringify([0, 11000, 20000, 32000, 47000, 51000, 71000, 84852])
  && JSON.stringify(A.LAYER_GRADIENT.map((g) => +(g * 1000).toFixed(6))) === JSON.stringify([-6.5, 0, 1, 2.8, 0, -2.8, -2]));
check("each base temperature follows from the one below it and the layer's gradient",
  A.LAYER_BASE_T.every((t, b) => b === 0 ? t === 288.15 : Math.abs(t - (A.LAYER_BASE_T[b - 1] + A.LAYER_GRADIENT[b - 1] * (A.LAYER_BASE_M[b] - A.LAYER_BASE_M[b - 1]))) < 1e-9),
  A.LAYER_BASE_T.map((t) => t.toFixed(2)).join(", ") + " K");

/* ── 2. TABLE I ROWS ──────────────────────────────────────────────── */
/* [page kind, its height, the other height, T (K), P (mb) mantissa and exponent, rho (kg/m3) mantissa and exponent, PDF page] */
const ROWS = [
  ["Z", -5000, -5004, 320.676, 1.7776, 3, 1.9311, 0, 66],
  ["H", 0, 0, 288.150, 1.01325, 3, 1.2250, 0, 67],
  ["H", 3000, 3001, 268.650, 7.0108, 2, 9.0912, -1, 69],
  ["Z", 3000, 2999, 268.659, 7.0121, 2, 9.0925, -1, 70],
  ["H", 7000, 7008, 242.650, 4.1060, 2, 5.8950, -1, 71],
  ["Z", 7000, 6992, 242.700, 4.1105, 2, 5.9002, -1, 72],
  ["H", 11000, 11019, 216.650, 2.2632, 2, 3.6392, -1, 73],
  ["Z", 11000, 10981, 216.774, 2.2699, 2, 3.6480, -1, 74],
  ["H", 19000, 19057, 216.650, 6.4100, 1, 1.0307, -1, 75],
  ["H", 27000, 27115, 223.650, 1.8474, 1, 2.8777, -2, 77],
  ["Z", 27000, 26886, 223.536, 1.8799, 1, 2.9298, -2, 78],
  ["H", 38000, 38229, 245.450, 3.6545, 0, 5.1869, -3, 79],
  ["Z", 38000, 37774, 244.818, 3.7713, 0, 5.3666, -3, 80],
  ["H", 50000, 50396, 270.650, 7.5944, -1, 9.7752, -4, 79],
  ["H", 60000, 60572, 245.450, 2.0314, -1, 2.8832, -4, 81],
  ["Z", 60000, 59439, 247.021, 2.1958, -1, 3.0968, -4, 82],
  ["H", 75000, 75896, 206.650, 2.0679, -2, 3.4861, -5, 81],
];
const places = (m) => (String(m).split(".")[1] || "").length;
for (const [kind, h, other, T, pm, pe, rm, re, page] of ROWS) {
  const name = `Table I, ${kind === "H" ? "geopotential" : "geometric"} ${h} m (PDF p. ${page}): T, p, rho and the other height within one unit of the printed figure`;
  let s;
  try { s = kind === "H" ? A.atGeopotential(h) : A.atGeometric(h); } catch (err) { check(name, false, `the module threw: ${err.message}`); continue; }
  const got = kind === "H" ? s.Z : s.H;
  const uP = Math.abs(s.P / 100 / 10 ** pe - pm) / 10 ** -Math.max(4, places(pm));
  const uR = Math.abs(s.rho / 10 ** re - rm) / 1e-4;
  const uT = Math.abs(s.T - T) / 1e-3;
  const uH = Math.abs(got - other);
  const worst = Math.max(uP, uR, uT, uH);
  check(name, worst <= 1,
    `T ${s.T.toFixed(3)} (${T}), p ${(s.P / 100).toPrecision(6)} mb (${pm}e${pe}), rho ${s.rho.toPrecision(6)} (${rm}e${re}), ${kind === "H" ? "Z" : "H"} ${got.toFixed(1)} (${other}); worst ${worst.toFixed(2)} unit`);
}

/* ── 3. TABLE 10, SEA LEVEL ───────────────────────────────────────── */
const sl = A.atGeopotential(0);
const Hp = C.Rstar * sl.T / (C.M0 * sl.g);
check("sea-level speed of sound 340.294 m/s (Table 10)", Math.abs(sl.a - 340.294) <= 0.001, sl.a.toFixed(4));
check("sea-level viscosity 1.7894e-5 Pa s (Table 10), by Sutherland with S = 110.4 K", Math.abs(sl.mu / 1e-5 - 1.7894) <= 1e-4, (sl.mu / 1e-5).toFixed(6) + "e-5");
check("the same check fails with Table 2's 110 K, so it reads S", Math.abs(C.beta * 288.15 ** 1.5 / (288.15 + 110) / 1e-5 - 1.7894) > 1e-4,
  `110 K gives ${(C.beta * 288.15 ** 1.5 / (288.15 + 110) / 1e-5).toFixed(5)}e-5`);
check("sea-level kinematic viscosity 1.4607e-5 m2/s and density 1.2250 kg/m3 (Table 10)",
  Math.abs(sl.nu / 1e-5 - 1.4607) <= 1e-4 && Math.abs(sl.rho - 1.225) <= 1e-4, `${(sl.nu / 1e-5).toFixed(6)}e-5, ${sl.rho.toFixed(6)}`);
check("sea-level pressure scale height 8434.5 m (Table 10), from the module's T and g", Math.abs(Hp - 8434.5) <= 0.1, Hp.toFixed(2) + " m");
check("gravity at 10 km geometric by eq. (17) and back-and-forth heights by eqs. (18), (19)",
  Math.abs(A.gravity(10000) - 9.80665 * (6356766 / 6366766) ** 2) < 1e-12 && Math.abs(A.geometricHeight(A.geopotentialHeight(12345.6)) - 12345.6) < 1e-6,
  `g(10 km) ${A.gravity(10000).toFixed(5)} m/s2`);

/* ── 4. LIMITS ────────────────────────────────────────────────────── */
const throws = (f) => { try { f(); return false; } catch { return true; } };
check("the module refuses a height below -5 km or above 80 km, or not a number, and takes both ends",
  throws(() => A.atGeometric(-5001)) && throws(() => A.atGeometric(80001)) && throws(() => A.atGeopotential(NaN))
  && !throws(() => A.atGeometric(-5000)) && !throws(() => A.atGeometric(80000)));

/* ── 5. THE OTHER ATMOSPHERES ─────────────────────────────────────── */
function gap(f, top) {
  let m = 0;
  for (let h = 0; h <= top; h += 250) {
    const s = A.atGeopotential(h), z = f(h);
    for (const k of ["T", "P", "rho", "a"]) if (z[k] != null) m = Math.max(m, Math.abs(rel(z[k], s[k])));
  }
  return m;
}
const TOL = 1e-5;
const g1 = gap(makeISA(0), 11000), g2 = gap(makeJetISA(0), 20000), g3 = gap((h) => ({ rho: isaDensity(h) }), 11000);
const g4 = gap((h) => { const f = flightCondition(h, 0.5, 0); return { T: f.Ts, P: f.Ps }; }, 20000);
check("the sizer's makeISA agrees with it to 11 km' (T, p, rho, a)", g1 <= TOL, `largest difference ${g1.toExponential(2)}`);
check("makeJetISA, the jets' atmosphere, agrees with it to 20 km'", g2 <= TOL, `largest difference ${g2.toExponential(2)}`);
check("the drone's isaDensity agrees with it to 11 km'", g3 <= TOL, `largest difference ${g3.toExponential(2)}`);
check("the engine cycle's flight condition (static T and p) agrees with it to 20 km'", g4 <= TOL, `largest difference ${g4.toExponential(2)}`);
let muWorst = 0, muAt = "";
for (let h = 0; h <= 6000; h += 100) for (let d = -30; d <= 35; d += 5) {
  const T = A.atGeopotential(h).T + d, r = Math.abs(rel(viscosity(T), A.sutherlandViscosity(T)));
  if (r > muWorst) { muWorst = r; muAt = `${h} m, ISA${d >= 0 ? "+" : ""}${d}`; }
}
check("the sizer's viscosity, a power law, is within 2 % of Sutherland's over 0-6 km and ISA-30 to ISA+35", muWorst <= 0.02,
  `worst ${(100 * muWorst).toFixed(3)} % at ${muAt}`);

/* ── 6. THE PLAN ──────────────────────────────────────────────────── */
const P = standardAtmospherePlan(DEFAULT_PARAMS);
const heightsOk = P.status === "ok" && P.rows.map((r) => r.key).join() === "field,hover,cruise"
  && P.rows[0].h === (DEFAULT_PARAMS.fieldElev || 0) && Math.abs(P.rows[1].h - ((DEFAULT_PARAMS.fieldElev || 0) + DEFAULT_PARAMS.hoverHeight)) < 1e-9
  && P.rows[2].h === DEFAULT_PARAMS.cruiseAlt;
check("the plan's heights are the design's vertiport, hover point and cruise altitude", heightsOk, P.rows.map((r) => `${r.key} ${r.h} m`).join(", "));
check("each row is the module's air at that geometric height",
  P.rows.every((r) => { const s = A.atGeometric(r.h); return r.T === s.T && r.P === s.P && r.rho === s.rho && r.a === s.a && r.mu === s.mu && r.nu === s.nu; }));
check("its last two columns are the sizer's own standard-day air at the same height against the module's",
  P.rows.every((r) => { const z = makeISA(0)(r.h); return r.diff.rho === rel(z.rho, r.rho) && r.diff.mu === rel(viscosity(z.T), r.mu); }),
  P.rows.map((r) => `${r.key} rho ${(100 * r.diff.rho).toFixed(4)} %, mu ${(100 * r.diff.mu).toFixed(3)} %`).join("; "));
check("the layer table is Table 4 with the bases' temperature and pressure", JSON.stringify(layerTable().map((l) => [l.baseM, l.topM, l.baseT, l.baseP]))
  === JSON.stringify(A.LAYER_GRADIENT.map((g, b) => [A.LAYER_BASE_M[b], A.LAYER_BASE_M[b + 1], A.LAYER_BASE_T[b], A.LAYER_BASE_P[b]])));
const N = standardAtmospherePlan({ ...DEFAULT_PARAMS, sizingDay: "nasa-uam" });
check("on NASA's UAM day (5,000 ft, ISA+20) the plan's heights are the day's, and it says so, with the sizer's viscosity at the day's cruise temperature",
  P.day === null && N.day && N.day.dT === 20 && Math.abs(N.day.Tcruise - 298.244) < 1e-9 && Math.abs(N.day.muDiff - rel(viscosity(298.244), A.sutherlandViscosity(298.244))) < 1e-15
  && N.rows[0].h === 1524 && Math.abs(N.rows[1].h - 1539.24) < 1e-9 && N.rows[2].h === 1524,
  N.day ? `${N.day.Tcruise.toFixed(3)} K, ${(100 * N.day.muDiff).toFixed(3)} %` : "no day line");
{
  let out, why = "";
  try { out = standardAtmospherePlan({ ...DEFAULT_PARAMS, cruiseAlt: 90000 }); } catch (err) { why = `the plan threw: ${err.message}`; }
  check("a height outside -5 to 80 km gets the plan's refusal, not a row", out?.status === "out" && out.h === 90000, why || JSON.stringify(out?.status));
}

/* ── 7. THE PANEL ON THE REAL WEATHER TAB ─────────────────────────── */
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".ussa76-"));
const entry = join(dir, "entry.jsx");
writeFileSync(entry, [
  `export { WeatherTab } from ${JSON.stringify(join(process.cwd(), "src", "tabs", "WeatherTab.jsx").replace(/\\/g, "/"))};`,
  `export { atmosphereRows, sizingDayLine } from ${JSON.stringify(join(process.cwd(), "src", "panels", "StandardAtmospherePanel.jsx").replace(/\\/g, "/"))};`,
].join("\n"));
const outfile = join(dir, "bundle.mjs");
const noop = () => {};
const BAD = /\bNaN\b|\bundefined\b|\bInfinity\b|\bnull\b/;
try {
  await build({ entryPoints: [entry], outfile, bundle: true, format: "esm", platform: "node", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) }, external: ["react", "react-dom", "react/jsx-runtime", "recharts"] });
  const M = await import(pathToFileURL(outfile).href);
  const { runSizing } = await import("../src/engine.js");
  const { engineInputs } = await import("../src/lib/designfile.js");
  const SR = runSizing(engineInputs(DEFAULT_PARAMS));
  const render = (params, U) => renderToStaticMarkup(React.createElement(M.WeatherTab, {
    SR, U, WX_PRESETS: [], fetchWeather: noop, params, searchCity: noop, setWxSearch: noop, tab: 14,
    wxData: null, wxError: "", wxLoading: false, wxSearch: "" }));
  const SI = makeUnits(false), IMP = makeUnits(true);
  const html = render(DEFAULT_PARAMS, SI), htmlImp = render(DEFAULT_PARAMS, IMP), htmlDay = render({ ...DEFAULT_PARAMS, sizingDay: "nasa-uam" }, SI);
  const panel = (h) => h.slice(h.indexOf('data-sa="panel"'));
  check("the panel is on the Weather tab without a city, under the city search",
    html.includes('data-sa="panel"') && html.indexOf("Search Any City or Airport") >= 0 && html.indexOf("Search Any City or Airport") < html.indexOf('data-sa="panel"')
    && html.indexOf("No location selected") < html.indexOf('data-sa="panel"'));
  const rowsSI = M.atmosphereRows(P, SI).map((r) => r.join("|"));
  const want = [
    "Vertiport|0 m|288.15|101,325|1.2250|340.3|1.789 × 10⁻⁵|1.461 × 10⁻⁵|+0.000 %|−0.021 %",
    "Hover|15 m|288.05|101,142|1.2232|340.2|1.789 × 10⁻⁵|1.462 × 10⁻⁵|+0.000 %|−0.020 %",
    "Cruise|1,000 m|281.65|89,876|1.1117|336.4|1.758 × 10⁻⁵|1.581 × 10⁻⁵|−0.001 %|+0.045 %",
  ];
  check("the SI rows print as pinned", JSON.stringify(rowsSI) === JSON.stringify(want), rowsSI.join("  ·  "));
  check("each pinned row is in the rendered panel, cell by cell",
    P.rows.every((r, i) => { const seg = panel(html).slice(panel(html).indexOf(`data-sa-row="${r.key}"`)); return want[i].split("|").every((c) => seg.includes(c.replace(/&/g, "&amp;"))); }));
  const rowsImp = M.atmosphereRows(P, IMP).map((r) => r[1]);
  check("in imperial the heights are in feet and the properties stay in SI", JSON.stringify(rowsImp) === JSON.stringify(["0 ft", "50 ft", "3,281 ft"])
    && panel(htmlImp).includes("3,281 ft") && panel(htmlImp).includes("1.1117") && !panel(htmlImp).includes("1,000 m"), rowsImp.join(", "));
  const line = M.sizingDayLine(N);
  check("on NASA's UAM day the panel prints the day line, and not on the standard day",
    !html.includes('data-sa="day"') && htmlDay.includes('data-sa="day"') && htmlDay.includes(line.replace(/'/g, "&#x27;"))
    && /ISA\+20 K day/.test(line) && line.includes("298.24 K") && line.includes("−0.102 %"), line);
  check("the panel prints no NaN, undefined, Infinity or null in either unit system or on the sizing day",
    ![panel(html), panel(htmlImp), panel(htmlDay)].some((h) => BAD.test(h)));
  let htmlOut = "", whyOut = "";
  try { htmlOut = render({ ...DEFAULT_PARAMS, cruiseAlt: 90000 }, SI); } catch (err) { whyOut = `the tab threw: ${err.message}`; }
  check("a height outside the module's range prints the refusal, with the range", htmlOut.includes('data-sa="out"') && htmlOut.includes("90,000 m")
    && htmlOut.includes("−5,000 m") && htmlOut.includes("80,000 m") && !htmlOut.includes('data-sa="table"'), whyOut);
} catch (err) {
  check("the Weather tab bundles and renders", false, String(err?.message || err).slice(0, 160));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("USSA76 GATE FAILED"); process.exit(1); }
console.log("USSA76 GATE PASSED");
