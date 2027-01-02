/* =====================================================================
   WEATHER EFFECTS GATE — the Weather tab reports the engine's aircraft
   =====================================================================
   WHY THIS EXISTS. The Weather tab carried its own copy of the hover-power
   formula under the comment "matches runSizing exactly". The copy dropped
   download and the rotor interference factors, so it read 10.8 % low on
   the default design before the weather did anything (audit F-11, HIGH).
   It compared against sea-level ISA while the engine sizes at its own hover
   and cruise densities, scaled cruise power and Mach on two different
   cruise speeds (F-28), invented a range factor of 0.3 (F-26) and took a
   headwind with no direction of flight (F-27).

   WHAT IT PROVES
   1. IDENTITY. Fed the engine's own sizing air, the tab returns the engine's
      own hover power, cruise power, stall speed and Mach, on every layout,
      powertrain and sizing day. This is the check the old copy fails, and
      the gate shows that it fails it (mutation), so a pass means something.
   2. CRUISE POWER is recomputed here independently, as drag times speed
      from wing area, CD0, aspect ratio and Oswald factor, rather than from
      the exported induced-drag coefficient the module uses.
   3. AIR. Saturation vapour pressure against steam-table values; moist-air
      density against the virtual-temperature form (Wallace & Hobbs 2006,
      eq. 3.16), an algebraically different route to the same density.
   4. WIND. Hand-worked wind triangles, and the course actually matters.
   5. NOTHING INVENTED. No 0.3 range factor, no second hover formula.
   6. RENDER. The real tab, bundled and rendered for every layout, shows
      no NaN / undefined / Infinity / null and labels its baseline. */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runSizing, applySizingDay } from "../src/engine.js";
import * as CFG from "../src/engine/configuration.js";
import * as CO from "../src/engine/coaxial.js";
import * as RC from "../src/engine/rotorcruise.js";
import { makeISA } from "../src/engine/atmosphere.js";
import { R_GAS } from "../src/engine/constants.js";
import { makeUnits } from "../src/lib/display-units.js";
import {
  weatherEffects, measuredAtmosphere, moistAirDensity, saturationVapourPressurePa,
  windTriangle, RV_WATER,
} from "../src/lib/weather-effects.js";

let fails = 0;
const check = (ok, what, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${detail ? `\n      ${detail}` : ""}`);
  if (!ok) fails++;
};
const rel = (a, b) => Math.abs(a / b - 1);

/* Same baseline as tab-render.mjs, so the designs are the ones every other
   tab gate renders. */
const B = { payload:455, range:161, vCruise:50.4, cruiseAlt:1000, hoverHeight:15.24,
  reserveMinutes:20, LD:5.8, AR:9, eOsw:0.85, taper:0.45, tc:0.15, wingLoadingNm2:1371,
  clCruiseMax:0.9, clDesign:0.55, twRatio:1.3, convTolExp:-6, etaHov:0.70, tipSpeed:167.64,
  etaSys:0.8, rateOfClimb:5.08, climbAngle:5, descentAngle:6, climbLDPenalty:0.13,
  deltaISA:0, sedCell:300, etaBat:0.9, socMin:0.19, ewf:0.5,
  weightModel:"buildup", fusLen:5.87, fusDiam:1.65, vtCh:0.45, vtCv:0.032,
  vtGamma:45, vtAR:2.5, autoPositionWing:true, targetSM:0.15 };

const designs = [];
for (const key of Object.keys(CFG.CONFIGURATIONS)) {
  for (const powertrain of ["battery", "turboelectric"]) {
    for (const sizingDay of [undefined, "nasa-uam", "nasa-sl"]) {
      const d = CFG.CONFIG_DEFAULTS[key];
      const p0 = { ...B, configType: key, powertrain, nPropHover: d.nRotors,
        vCruise: d.vCruise_ms ?? B.vCruise, tipSpeed: d.tipSpeed_ms ?? B.tipSpeed,
        LD: d.LD_target ?? B.LD, etaHov: d.etaHov ?? B.etaHov,
        ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}),
        ...(sizingDay ? { sizingDay } : {}) };
      const params = { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam };
      const SR = runSizing(params);
      if (SR && SR.MTOW > 0 && Number.isFinite(SR.Phov)) {
        designs.push({ tag: `${key}/${powertrain}/${sizingDay ?? "sl-isa"}`, key, params, SR });
      }
    }
  }
}
check(designs.length >= 12, "enough converged designs to test", `${designs.length} designs`);

/* The engine's own field air, as a weather station at the vertiport would
   report it: dry, calm. */
const sizingAir = (params) => {
  const pe = applySizingDay(params);
  const a = makeISA(pe.deltaISA || 0)(pe.fieldElev || 0);
  return { T_C: a.T - 273.15, P_hPa: a.P / 100, humidity: 0, elevation: pe.fieldElev || 0,
           wind_ms: 0, wind_dir: 0 };
};

/* ── 1. IDENTITY ─────────────────────────────────────────────────────── */
const idBad = [];
for (const { tag, params, SR } of designs) {
  const fx = weatherEffects(SR, params, sizingAir(params), 0);
  if (rel(fx.PhovToday, SR.Phov) > 1e-4) idBad.push(`${tag} hover ${fx.PhovToday.toFixed(3)} vs ${SR.Phov}`);
  if (rel(fx.PcrToday, SR.Pcr) > 1e-4) idBad.push(`${tag} cruise ${fx.PcrToday.toFixed(3)} vs ${SR.Pcr}`);
  if (Math.abs(fx.MachToday - SR.Mach) > 2e-4) idBad.push(`${tag} Mach ${fx.MachToday.toFixed(5)} vs ${SR.Mach}`);
  if (fx.VstallToday != null && rel(fx.VstallToday, SR.Vstall) > 1e-4) idBad.push(`${tag} Vstall ${fx.VstallToday} vs ${SR.Vstall}`);
  if (rel(fx.rhoHovToday, SR.rhoHov) > 1e-4) idBad.push(`${tag} rhoHov ${fx.rhoHovToday} vs ${SR.rhoHov}`);
  if (rel(fx.rhoCrToday, SR.rhoCr) > 1e-4) idBad.push(`${tag} rhoCr ${fx.rhoCrToday} vs ${SR.rhoCr}`);
}
check(idBad.length === 0,
  "fed the engine's own sizing air, the tab returns the engine's hover power, cruise power, Mach, stall speed and densities",
  idBad.length ? idBad.slice(0, 6).join("; ") : `${designs.length} designs, every layout, both powertrains, three sizing days, within 1e-4`);

/* Mutation: the copy the tab used to carry, at the SAME density. */
const oldCopy = (SR, params) => {
  const W = SR.MTOW * 9.80665;
  const DL = W / (Math.PI * Math.pow(params.propDiam / 2, 2) * params.nPropHover);
  return (W / params.etaHov) * Math.sqrt(DL / (2 * SR.rhoHov)) / 1000;
};
/* The copy dropped download and the twin-rotor interference factor, so it
   can only differ where a layout HAS one of them. Where it has neither
   (lift+cruise, multicopter) the copy coincides with the engine, and the
   check must not be expected to catch a difference that does not exist. */
const hasTerm = ({ key, SR }) => (SR.downloadFraction > 0) || key === "sideBySide";
const caught = designs.filter(({ SR, params }) => rel(oldCopy(SR, params), SR.Phov) > 1e-4);
const shouldCatch = designs.filter(hasTerm);
const missed = shouldCatch.filter((d) => !caught.includes(d)).map((d) => d.tag);
const spurious = caught.filter((d) => !hasTerm(d)).map((d) => d.tag);
const errs = {};
for (const d of shouldCatch) {
  const e = (oldCopy(d.SR, d.params) / d.SR.Phov - 1) * 100;
  errs[d.key] = errs[d.key] == null || Math.abs(e) > Math.abs(errs[d.key]) ? e : errs[d.key];
}
check(missed.length === 0 && spurious.length === 0 && shouldCatch.length > 0,
  "the identity check can fail: the old hover-power copy fails it on every layout with download or rotor interference",
  missed.length || spurious.length ? `missed ${missed.join(", ")}; spurious ${spurious.join(", ")}`
    : `${caught.length}/${shouldCatch.length} caught; old copy ` + Object.entries(errs).map(([k, e]) => `${k} ${e.toFixed(2)} %`).join(", ")
      + "; it coincides on the layouts with neither term");

/* The identity only pins the anchor: ANY scaling f(rho0/rho) with f(1) = 1
   passes it. The exponent is pinned against the ENGINE: size the same
   inputs on a standard and a hot day (rotor diameter held), and remove the
   weight and download change. What is left is the engine's own density
   exponent, which the tab must reproduce.
     ln(P2/P1) = 1.5*ln(T2/T1) + n*ln(rho2/rho1),  T = W/(1 - download)  */
const expBad = [];
let expN = 0;
for (const { tag, params, SR } of designs.filter((d) => !d.params.sizingDay)) {
  const S2 = runSizing({ ...params, deltaISA: 25 });
  if (!(S2 && S2.MTOW > 0)) continue;
  const T1 = SR.MTOW / (1 - SR.downloadFraction), T2 = S2.MTOW / (1 - S2.downloadFraction);
  const n = (Math.log(S2.Phov / SR.Phov) - 1.5 * Math.log(T2 / T1)) / Math.log(S2.rhoHov / SR.rhoHov);
  const air = sizingAir(params);
  const fx = weatherEffects(SR, params, { ...air, T_C: air.T_C + 25 }, 0);
  const nTab = Math.log(fx.PhovToday / SR.Phov) / Math.log(fx.rhoHovToday / SR.rhoHov);
  expN++;
  if (Math.abs(n + 0.5) > 5e-3 || Math.abs(nTab - n) > 5e-3) expBad.push(`${tag} engine ${n.toFixed(4)} tab ${nTab.toFixed(4)}`);
}
check(expBad.length === 0 && expN > 0,
  "the tab's hover-power density exponent equals the engine's own, measured from two engine runs",
  expBad.length ? expBad.slice(0, 5).join("; ") : `${expN} designs: engine exponent -0.500 after removing the weight and download change; the tab uses the same`);

/* ── 2. CRUISE POWER, recomputed independently as drag x speed ────────── */
const crBad = [];
let wingedN = 0, winglessN = 0, rotorN = 0;
for (const { tag, params, SR } of designs) {
  const air = { ...sizingAir(params), T_C: sizingAir(params).T_C + 15 };   // a hot day
  const fx = weatherEffects(SR, params, air, 0);
  if (!(SR.Swing > 0) && SR.rotorCruise) {
    /* the multicopter's predicted cruise (CHG-144), rebuilt here from the ring
       as the engine lays it and engine/geometry.js draws it: hub positions
       and heights (an interleaved ring +/- half the coaxial gap round the
       ring, a plain one the aft rotors raised half NASA's rise and the
       forward ones lowered as much), not the reported hubs (N-251) */
    rotorN++;
    const n = params.nPropHover, R = SR.propDiam / 2, inter = CO.interleavedFor(params.configType, n, params);
    const a = CO.ringRadiusFor(n, R, { interleaved: inter, margin: CO.hubSpacingFor(params.configType, n) });
    const hubs = Array.from({ length: n }, (_, k) => {
      const th = 2 * Math.PI * k / n - Math.PI / 2 + CO.ringTurnFor(n), x = a * Math.cos(th);
      const z = inter ? CO.COAX_DISK_GAP_OVER_D * 2 * R * (k % 2 ? 0.5 : -0.5)
        : Math.abs(x) <= 1e-6 * Math.max(1, a) ? 0 : CO.MC_AFT_RISE_OVER_D * 2 * R * (x > 0 ? 0.5 : -0.5);
      return { x, y: a * Math.sin(th), z };
    });
    const pe = applySizingDay(params), Tday = makeISA(pe.deltaISA || 0)((pe.cruiseAlt || 0)).T + 15;
    const P = (rho, sp) => RC.rotorborneCruise({ W: SR.MTOW * 9.80665, V: pe.vCruise, rho, a: sp, R, sigma: SR.solidityUsed,
      Vtip: pe.tipSpeed ?? 167.64, Dq: SR.rotorCruise.Dq_m2, hubs }).P;
    const want = SR.Pcr * P(fx.rhoCrToday, Math.sqrt(1.4 * R_GAS * fx.TcrToday)) / P(SR.rhoCr, pe.vCruise / SR.Mach);
    if (rel(fx.PcrToday, want) > 1e-3) crBad.push(`${tag} rotor cruise ${fx.PcrToday.toFixed(2)} vs the model in today's air ${want.toFixed(2)}`);
    if (!(rel(fx.PcrToday, SR.Pcr) > 5e-3)) crBad.push(`${tag} rotor cruise did not move on a day 15 C hotter (${fx.PcrToday} vs ${SR.Pcr}; Tday ${Tday.toFixed(1)} K)`);
    continue;
  }
  if (!(SR.Swing > 0)) {
    winglessN++;
    if (fx.PcrToday !== SR.Pcr) crBad.push(`${tag} wingless cruise moved`);
    continue;
  }
  wingedN++;
  const W = SR.MTOW * 9.80665, V = applySizingDay(params).vCruise, S = SR.Swing;
  const k = 1 / (Math.PI * params.AR * SR.eOsw);
  const D = (rho) => { const q = 0.5 * rho * V * V; return q * S * SR.CD0tot + (W * W * k) / (q * S); };
  const want = SR.Pcr * D(fx.rhoCrToday) / D(SR.rhoCr);
  if (rel(fx.PcrToday, want) > 2e-3) crBad.push(`${tag} ${fx.PcrToday.toFixed(2)} vs drag x speed ${want.toFixed(2)}`);
}
check(crBad.length === 0 && wingedN > 0 && winglessN > 0 && rotorN > 0,
  "cruise power on a hot day equals drag x speed recomputed from wing area, CD0, aspect ratio and Oswald factor; the multicopter's predicted cruise equals its rotor model flown in today's air; wingless cruise on NASA's L/De does not move",
  crBad.length ? crBad.slice(0, 5).join("; ") : `${wingedN} winged within 0.2 %, ${rotorN} multicopter on its rotor model within 0.1 % (and moved), ${winglessN} wingless on NASA's L/De unchanged (no density term)`);

/* Direction: hotter or more humid air is thinner and costs hover power. */
const d0 = designs[0];
const base = sizingAir(d0.params);
const hot = weatherEffects(d0.SR, d0.params, { ...base, T_C: base.T_C + 20 }, 0);
const wet = weatherEffects(d0.SR, d0.params, { ...base, humidity: 100 }, 0);
const cold = weatherEffects(d0.SR, d0.params, { ...base, T_C: base.T_C - 20 }, 0);
check(hot.PhovPct > 0 && wet.PhovPct > 0 && cold.PhovPct < 0,
  "hot and humid air raise hover power, cold air lowers it",
  `${d0.tag}: +20 K ${hot.PhovPct.toFixed(2)} %, 100 % RH ${wet.PhovPct.toFixed(2)} %, -20 K ${cold.PhovPct.toFixed(2)} %`);

/* ── 3. AIR ─────────────────────────────────────────────────────────── */
/* IAPWS saturation pressures as tabulated in Cengel & Boles,
   Thermodynamics, Table A-4. Alduchov & Eskridge state their eq. 21 is
   within 0.384 % over -40 to +50 C. */
const STEAM = [[0.01, 611.7], [20, 2339.2], [30, 4246.9], [40, 7385.1]];
const esBad = STEAM.filter(([t, p]) => rel(saturationVapourPressurePa(t), p) > 0.004)
  .map(([t, p]) => `${t} C: ${saturationVapourPressurePa(t).toFixed(1)} vs ${p}`);
check(esBad.length === 0, "saturation vapour pressure is within 0.4 % of the steam tables at 0, 20, 30 and 40 C",
  esBad.length ? esBad.join("; ") : STEAM.map(([t, p]) => `${t} C ${(100 * (saturationVapourPressurePa(t) / p - 1)).toFixed(2)} %`).join(", "));

const P = 101325, T = 303.15;
const e = saturationVapourPressurePa(30);
const eps = R_GAS / RV_WATER;
const Tv = T / (1 - (e / P) * (1 - eps));
const rhoTv = P / (R_GAS * Tv);
const rhoMoist = moistAirDensity(P, T, 100);
const rhoDry = P / (R_GAS * T);
check(rel(rhoMoist, rhoTv) < 1e-9 && rhoMoist < rhoDry && rel(rhoMoist, rhoDry) > 0.01 && rel(rhoMoist, rhoDry) < 0.02,
  "moist-air density matches the virtual-temperature form, and saturated air at 30 C is 1-2 % lighter than dry",
  `30 C, 101325 Pa, 100 % RH: ${rhoMoist.toFixed(5)} kg/m3 (virtual temperature ${rhoTv.toFixed(5)}), dry ${rhoDry.toFixed(5)}, ${(100 * (rhoMoist / rhoDry - 1)).toFixed(2)} %`);
check(moistAirDensity(P, T, 0) === rhoDry, "at 0 % humidity the density is the dry gas law", "");

const m = measuredAtmosphere({ T_C: 15, P_hPa: 1013.25, humidity: 0, elevation: 0 });
check(Math.abs(m.deltaT) < 1e-9 && rel(m.rho, 1.225) < 1e-4,
  "an ISA sea-level reading gives deltaT 0 and 1.225 kg/m3", `deltaT ${m.deltaT.toExponential(2)}, rho ${m.rho.toFixed(5)}`);

/* ── 4. WIND ────────────────────────────────────────────────────────── */
const V = 67;
const w1 = windTriangle(V, 10, 0, 0);       // from ahead
const w2 = windTriangle(V, 10, 90, 0);      // from the right
const w3 = windTriangle(V, 10, 180, 0);     // from behind
const w4 = windTriangle(V, 10, 0, 180);     // same wind, flying south: tailwind
const w5 = windTriangle(V, 80, 90, 0);      // crosswind above airspeed
const near = (a, b) => Math.abs(a - b) < 1e-9;
check(near(w1.groundSpeed, 57) && near(w2.groundSpeed, Math.sqrt(V * V - 100)) && near(w3.groundSpeed, 77)
  && near(w4.head, -10) && near(w4.groundSpeed, 77) && w5.groundSpeed === null,
  "wind triangle: headwind, crosswind with crab, tailwind, the course changes the answer, and an unholdable course is null",
  `GS ${w1.groundSpeed} / ${w2.groundSpeed.toFixed(4)} / ${w3.groundSpeed}; northerly flown south: head ${w4.head.toFixed(1)}, GS ${w4.groundSpeed.toFixed(1)}; 80 m/s crosswind: ${w5.groundSpeed}`);

/* ── 5. NOTHING INVENTED ────────────────────────────────────────────── */
const app = readFileSync("src/App.jsx", "utf8");
const tabSrc = readFileSync("src/tabs/WeatherTab.jsx", "utf8");
const modSrc = readFileSync("src/lib/weather-effects.js", "utf8");
const fw = app.slice(app.indexOf("const fetchWeather="), app.indexOf("const searchCity="));
check(!/etaHov|Math\.sqrt|\*0\.3\b|range_delta_pct|matches runSizing exactly/.test(fw + tabSrc)
  && !/\*\s*0\.3\b/.test(modSrc),
  "no second hover-power formula and no invented range factor in the fetch, the tab or the module",
  "the fetch stores the measurement; every effect is the engine's result scaled by density");

/* ── 6. RENDER ──────────────────────────────────────────────────────── */
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".weather-"));
const entry = join(dir, "entry.jsx");
writeFileSync(entry, `export { WeatherTab } from ${JSON.stringify(join(process.cwd(), "src", "tabs", "WeatherTab.jsx").replace(/\\/g, "/"))};`);
const outfile = join(dir, "bundle.mjs");
/* the tab gets what App gives it (tabCtx): the display units here are App's own, in SI (CHG-108: its standard-atmosphere
   panel prints heights through U.len) */
const U = makeUnits(false);
const BAD = /\bNaN\b|\bundefined\b|\bInfinity\b|\bnull\b/;
const renderBad = [];
let rendered = 0;
try {
  await build({ entryPoints: [entry], outfile, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts"] });
  const { WeatherTab } = await import(pathToFileURL(outfile).href);
  const noop = () => {};
  for (const { tag, params, SR } of designs) {
    const wxData = { cityName: "Test City", lat: 0, lon: 0, elevation: 1609, T_C: 31.5, P_hPa: 838.2,
      wind_ms: 7.3, wind_dir: 250, humidity: 38, wx_desc: "Clear sky" };
    const html = renderToStaticMarkup(React.createElement(WeatherTab, {
      SR, U, WX_PRESETS: [], fetchWeather: noop, params, searchCity: noop, setWxSearch: noop, tab: 14,
      wxData, wxError: "", wxLoading: false, wxSearch: "" }));
    rendered++;
    const hit = html.match(BAD);
    if (hit) renderBad.push(`${tag}: "${hit[0]}"`);
    if (!/Sized for:/.test(html) || !/Course flown/.test(html)) renderBad.push(`${tag}: baseline or course missing`);
    if (/ISA standard day/.test(html)) renderBad.push(`${tag}: still claims an ISA standard-day baseline`);
    if (!(SR.Swing > 0) && !/No wing, so no stall speed/.test(html)) renderBad.push(`${tag}: wingless stall not explained`);
  }
} catch (err) {
  renderBad.push(`render threw: ${String(err.message).slice(0, 120)}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
check(renderBad.length === 0 && rendered === designs.length,
  "the real Weather tab renders for every design with a labelled baseline and no NaN, undefined, Infinity or null",
  renderBad.length ? renderBad.slice(0, 6).join("; ") : `${rendered} renders`);

console.log("");
if (fails) { console.log(`WEATHER EFFECTS GATE FAILED: ${fails}`); process.exit(1); }
console.log("WEATHER EFFECTS GATE PASSED");
