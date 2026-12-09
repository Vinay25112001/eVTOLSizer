/* =====================================================================
   EVTOL PACK COOLING — six ways to cool the sized pack, flown through the
   whole mission, analysis only
   =====================================================================
   The cooling view (src/panels/evtol-cooling/, on engine/cooling-
   transient.js) sits in the Build eVTOL tab after the pack view. This
   gate holds it to, on the default design, on every layout the app's own
   layout switch makes from it, and on the default flown turboelectric:

     1. THE MODEL (engine/cooling-transient.js, pure):
        - it flies the sizer's own segments, powers and times, adds the
          reserve only when asked, and recharges between flights exactly
          the energy the flight used;
        - its Joule heat is the sizer's: the cruise heat per cell × cells
          is the sizer's PheatCruise; with nothing cooling the cells their
          rise is Σ q t / (m cp) exactly;
        - energy balance for every type: the heat made = the heat the
          coolant carried + what the cells and the wax still hold;
        - the published pieces as published: Zukauskas's bands, laminar
          f = 96/Re, the PCM's latent heat by its mass fraction;
        - the published ranking (Yang et al. 2026; Martellucci et al. 2026):
          no cooling hottest, the two liquid types coolest, PCM + air no
          hotter than air; over three flights PCM alone ends hotter than
          PCM + air (it cannot refreeze; Ling et al. 2015, secondhand);
        - it answers the reader's switches the right way round, and its
          0.5 s step agrees with 0.1 s;
        - MEASURED: replayed on Bills et al. (2023, Sci. Data 10:344, data
          figshare 14226830), cell VAH17, with the cell resistance and
          surface h fitted on take-off and cruise only, it predicts the
          landing peak and the end-of-life rise it was never fitted to,
          and the panel quotes those numbers.
     2. THE PLAN (cooling-plan.js, pure): reads the sizing result through
        csr() only; every figure in the table is recomputed here from the
        model's run and passed through the unit table; verdicts follow the
        sizer's 45 °C / 55 °C; one y scale for all six; every cell's
        colour is the shared heat ramp at its temperature.
     3. THE PANEL, RENDERED (the real CoolingView.jsx, bundled as
        validation/evtol-pack-view.mjs does): every figure on the page, no
        null/undefined/NaN, the F-13 caveat above it, SI pages with no
        imperial figure and imperial pages with no metric one; notices for
        the cases it does not run.
     4. SOURCE: allowlisted imports; the panel reads no sizing field and
        works out no number; no sizing module imports the model (analysis
        only); mounted once in the Build eVTOL tab after the pack view.

   Each check was planted to fail (see the CHG-065 record).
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
import { PACK_CELL as C, THERMAL_CONSTANTS as TC } from "../src/engine/battery-thermal.js";
import * as M from "../src/engine/cooling-transient.js";
import * as P from "../src/panels/evtol-cooling/cooling-plan.js";
import { HEAT_RAMP, heatHex } from "../src/panels/cutaway/heat-ramp.js";
import { PACK_LAYOUTS } from "../src/panels/evtol-pack/pack-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const BAD = /\b(null|undefined|NaN|Infinity)\b/;
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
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
const TE_PARAMS = { ...DEFAULT_PARAMS, powertrain: "turboelectric" };
const HOT = { missions: 3, reserveFlown: true, endOfLife: true, krLow: true, ambientC: 45 };
const CASES = Object.fromEntries([
  ["default", DEFAULT_PARAMS], ...KEYS.map((k) => [k, appSwitch(k)]), ["turboelectric", TE_PARAMS],
].map(([k, p]) => { const SR = runSizing(engineInputs(p)); return [k, { p, SR, si: P.coolingPlan(p, SR, {}, "SI"), imp: P.coolingPlan(p, SR, {}, "IMP") }]; }));
const NAMES = Object.keys(CASES), LIVE = NAMES.filter((k) => k !== "turboelectric");
const over = (names, f) => names.map((k) => [k, f(CASES[k], k)]);
const TYPES = M.COOLING_TYPES.map((t) => t.key);

console.log("eVTOL pack cooling — six ways to cool the sized pack, through the whole mission");
console.log("\n0. Cases");
check("the analysis runs on exactly the six layouts the pack view draws, and every converged case is a ready plan",
  JSON.stringify([...PACK_LAYOUTS].sort()) === JSON.stringify([...KEYS].sort())
  && failing(over(LIVE, (c) => (c.si.ready && c.imp.ready) || c.si.text)).length === 0, `${LIVE.length} cases`);
check("the turboelectric pack (sized for the emergency landing only) gets its notice, not a mission",
  CASES.turboelectric.si.ready === false && CASES.turboelectric.si.kind === "turboelectric");

/* ── 1. The model ── */
console.log("\n1. The model");
const D = CASES.default, SR = D.SR, N = SR.Ncells;
{
  const prof = M.missionProfile(SR, {}), profR = M.missionProfile(SR, { reserveFlown: true }), prof3 = M.missionProfile(SR, { missions: 3, turnaroundS: 900 });
  const want = [["to", SR.Phov, SR.tto], ["cl", SR.Pcl, SR.tcl], ["cr", SR.Pcr, SR.tcr], ["dc", SR.Pdc, SR.tdc], ["ld", SR.Phov, SR.tld]];
  const same = (pr, w) => pr.length === w.length && pr.every((s, i) => s.key === w[i][0] && s.PkW === w[i][1] && s.tS === w[i][2]);
  const flown = (pr) => pr.filter((s) => s.key !== "gnd").reduce((a, s) => a + s.PkW * s.tS, 0) / 3;
  const gnd = prof3.filter((s) => s.key === "gnd");
  check("it flies the sizer's segments, powers and times; the reserve only when asked; between flights it recharges what a flight used",
    same(prof, want) && same(profR, [...want.slice(0, 4), ["res", SR.Pres, SR.tres], want[4]])
    && gnd.length === 2 && gnd.every((g) => near(g.PkW * g.tS, flown(prof3), 1e-6 * flown(prof3)) && g.tS === 900),
    `${prof.map((s) => `${s.key} ${fx(s.PkW, 1)} kW × ${fx(s.tS, 0)} s`).join(", ")}`);
  const Icr = SR.Pcr * 1000 / (SR.Nseries * C.vNom) / SR.Npar, qcr = Icr * Icr * C.rDcOhm;
  const gen = prof.reduce((a, s) => { const I = s.PkW * 1000 / (SR.Nseries * C.vNom) / SR.Npar; return a + I * I * C.rDcOhm * s.tS; }, 0);
  const none = M.simulateCooling("none", SR, { dt: 0.5 });
  /* the sizer divides by its pack voltage rounded to the volt (799 V for 799.2 V) and reports the heat to 0.1 W: 0.1 % */
  check("its Joule heat is the sizer's: cruise heat per cell × cells = the sizer's PheatCruise, and the mission's heat is Σ I² R t",
    near(qcr * N, SR.PheatCruise, 1e-3 * SR.PheatCruise) && near(none.summary.heatGenMJ, gen * N / 1e6, 0.006),
    `${fx(qcr * N, 1)} W vs ${fx(SR.PheatCruise, 1)} W; ${none.summary.heatGenMJ} MJ`);
  check("with nothing cooling them the cells rise by Σ q t / (m cp), exactly",
    near(none.summary.TmaxC - 35, gen / (C.massKg * M.CELL_THERMAL.cpJkgK), 0.006), `${fx(none.summary.TmaxC - 35, 3)} K`);
  const bal = (k, o) => {
    const r = M.simulateCooling(k, SR, { dt: 0.5, ...o }), T0 = o.ambientC ?? 35, paths = r.path.paths;
    const held = (r.final.T.reduce((a, t) => a + r.mcpJK * (t - T0), 0) + r.final.H.reduce((a, h) => a + h, 0)) * paths / 1e6;
    const gen2 = r.summary.heatGenMJ, out = r.summary.heatToFluidMJ;
    return Math.abs(gen2 - out - held) <= 0.002 * gen2 + 0.01 || `${k}: made ${gen2}, carried ${out}, held ${fx(held, 2)} MJ`;
  };
  check("energy balance, every type, one flight and three with the reserve: heat made = heat carried away + heat still held",
    failing(TYPES.flatMap((k) => [[k, bal(k, {})], [`${k}-3`, bal(k, { missions: 3, reserveFlown: true })]])).length === 0,
    failing(TYPES.flatMap((k) => [[k, bal(k, {})], [`${k}-3`, bal(k, { missions: 3, reserveFlown: true })]])).join(" | "));
}
{
  const bands = [[50, true, 0.90, 0.40], [50, false, 0.80, 0.40], [500, true, 0.51, 0.50], [5e4, true, 0.35, 0.60], [5e4, false, 0.27, 0.63], [5e5, true, 0.022, 0.84], [5e5, false, 0.021, 0.84]];
  check("Zukauskas, as Incropera Table 7.5 tabulates it: Nu = C Re^m Pr^0.36, C and m by band and arrangement",
    bands.every(([Re, stg, Cc, m]) => near(M.zukauskasNu(Re, 0.7, stg), Cc * Re ** m * 0.7 ** 0.36, 1e-9)));
  const cfg = { ...M.COOLING_DEFAULTS }, pk = { Ncells: N };
  const ok = P.COOLING_CHOICES.coolantVelocity.map((v) => {
    const c = { ...cfg, coldplate: { ...cfg.coldplate, velocity: v } }, p = M.coolingPath("coldplate", c, C, pk), g = M.FLUIDS.glycol;
    const Dh = 2 * c.coldplate.chanMm / 1000, Re = g.rho * v * Dh / g.mu, Lp = cfg.stations * (C.diameterMm / 1000 + 0.5e-3);
    return Re < 2300 && near(p.Re, Re, 1e-9) && near(p.dpPa, 96 / Re * Lp / Dh * g.rho * v * v / 2, 1e-9) && p.h >= 3.66 * g.k / Dh - 1e-9;
  });
  check("the cold plate's channel stays laminar at every speed offered, its pressure drop is f = 96/Re, its h no lower than fully developed",
    ok.every(Boolean), ok.join(","));
  const a = M.coolingPath("air", cfg, C, pk), Dm = C.diameterMm / 1000, gap = cfg.air.gapMm / 1000;
  const pc = M.coolingPath("pcm", cfg, C, pk);
  check("air: the face speed is the gap speed by continuity and h = Nu k / D; PCM: latent heat = its mass share × 250 kJ/kg × the composite",
    near(a.Vface, cfg.air.gapVelocity * gap / (Dm + gap), 1e-12) && near(a.h, M.zukauskasNu(a.Re, M.FLUIDS.air.Pr, true) * M.FLUIDS.air.k / Dm, 1e-9)
    && near(pc.pcm.latent, cfg.pcm.pcmMassFrac * M.PCM.latentJkg * pc.pcm.m, 1e-9) && M.PCM.latentJkg === 250e3,
    `face ${fx(a.Vface, 3)} m/s, h ${fx(a.h, 1)}, latent ${fx(pc.pcm.latent, 0)} J per cell`);
}
{
  const pk = (o, k) => D.si.sims && P.coolingPlan(D.p, SR, o, "SI").sims[k].summary;
  const one = Object.fromEntries(TYPES.map((k) => [k, D.si.sims[k].summary.TmaxC]));
  const three = P.coolingPlan(D.p, SR, { missions: 3 }, "SI").sims;
  const cool2 = [...TYPES].sort((x, y) => one[x] - one[y]).slice(0, 2).sort();
  check("the published ranking: no cooling hottest, the two liquid types coolest, PCM + air no hotter than air; over three flights PCM alone ends hotter than PCM + air",
    TYPES.every((k) => k === "none" || one.none > one[k]) && JSON.stringify(cool2) === JSON.stringify(["coldplate", "immersion"])
    && one.hybrid <= one.air + 1e-9 && three.pcm.summary.TmaxC > three.hybrid.summary.TmaxC,
    TYPES.map((k) => `${k} ${one[k]}`).join(", ") + ` | three: pcm ${three.pcm.summary.TmaxC}, hybrid ${three.hybrid.summary.TmaxC}`);
  const fast = pk({ airVelocity: 10 }, "air").TmaxC, slow = pk({ airVelocity: 2 }, "air").TmaxC;
  const eol = P.coolingPlan(D.p, SR, { endOfLife: true }, "SI").sims, hot45 = pk({ ambientC: 45 }, "none").TmaxC;
  const lowk = P.coolingPlan(D.p, SR, { krLow: true }, "SI").sims;
  check("it answers the switches the right way round: faster air cooler, aged cells hotter, +10 K ambient = +10 K with no cooling, low conductivity a hotter centre",
    slow > one.air && one.air > fast && TYPES.every((k) => eol[k].summary.TmaxC > one[k]) && near(hot45 - one.none, 10, 1e-6)
    && TYPES.every((k) => lowk[k].summary.TcoreMaxC - lowk[k].summary.TmaxC > D.si.sims[k].summary.TcoreMaxC - D.si.sims[k].summary.TmaxC),
    `air 2/5/10 m/s: ${slow}/${one.air}/${fast} °C`);
  const step = TYPES.map((k) => [k, near(M.simulateCooling(k, SR, { dt: 0.1 }).summary.TmaxC, D.si.sims[k].summary.TmaxC, 0.05) || "off"]);
  check("its 0.5 s step agrees with 0.1 s to 0.05 K on every type", failing(step).length === 0, failing(step).join(" | "));
}
{
  /* Bills et al. 2023, cell VAH17, mission 1 (beginning of life) and mission 951 (end of life), extracted from the
     figshare CSV: segment-mean currents (A) and the surface thermocouple at each segment's end (°C). The 18650's
     size and mass are typical VTC6 figures (its datasheet was not read). */
  const cell = { diameterMm: 18.4, heightMm: 65.0, massKg: 0.0466, vNom: 3.6, rDcOhm: 0.0215 };
  const MEAS = { bol: { T0: 23.02, I: [13.85, 4.29, 16.63], T: [30.75, 30.22, 43.33] }, eol: { T0: 22.40, I: [15.01, 4.43, 19.58], T: [37.88, 33.28, 61.87] } };
  const FIT = { rOhm: 0.0248, h: 17.5 };   // fitted on take-off and cruise of mission 1 only (k_r 1.35 W/mK)
  const run = (m, rOhm) => {
    const profile = [75, 800, 105].map((tS, i) => ({ key: `s${i}`, tS, IA: m.I[i] }));
    const r = M.simulateCooling("immersion", { Nseries: 1, Npar: 1 }, { cell, rOhm, profile, stations: 1, ambientC: m.T0, immersion: { h: FIT.h, velocity: 1e6 }, sampleS: 5, dt: 0.1 });
    const A = Math.PI * cell.diameterMm / 1000 * cell.heightMm / 1000;
    return [75, 875, 980].map((ts) => { const p = r.series.find((x) => near(x.t, ts, 1e-6)); return m.T0 + (p.first - m.T0) / (1 + FIT.h * A * r.RinKW); });
  };
  const b = run(MEAS.bol, FIT.rOhm), e = run(MEAS.eol, FIT.rOhm * M.CELL_THERMAL.rEolFactor);
  const riseP = e[2] - MEAS.eol.T0, riseM = MEAS.eol.T[2] - MEAS.eol.T0;
  check("measured (Bills 2023, VAH17): fitted on take-off and cruise only, it reproduces both to 0.1 K",
    near(b[0], MEAS.bol.T[0], 0.1) && near(b[1], MEAS.bol.T[1], 0.1), `${fx(b[0], 2)} vs ${MEAS.bol.T[0]}, ${fx(b[1], 2)} vs ${MEAS.bol.T[1]}`);
  check("measured: it PREDICTS the landing peak it was not fitted to, within 1.5 K",
    near(b[2], MEAS.bol.T[2], 1.5), `${fx(b[2], 2)} °C vs ${MEAS.bol.T[2]} °C measured`);
  check("measured: with the resistance aged as measured, it PREDICTS the end-of-life landing rise within −5 %/+15 %",
    riseP >= 0.95 * riseM && riseP <= 1.15 * riseM, `${fx(riseP, 1)} K vs ${fx(riseM, 1)} K measured (${fx(100 * (riseP / riseM - 1), 1)} %)`);
  const note = D.si.notes.find((n) => n.startsWith("Checked against measured"));
  check("the panel quotes those numbers as the replay gives them",
    !!note && note.includes(`${fx(b[2], 1)} °C against ${fx(MEAS.bol.T[2], 1)} °C`) && note.includes(`${fx(e[2], 1)} °C against ${fx(MEAS.eol.T[2], 1)} °C`), note);
}

/* ── 2. The plan ── */
console.log("\n2. The plan");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const plan = read("src/panels/evtol-cooling/cooling-plan.js");
  const body = strip(plan).replace(/export function csr\(SR, k\) \{[\s\S]*?\n\}/, "");
  const used = [...new Set([...body.matchAll(/csr\(SR, "([A-Za-z0-9_]+)"\)/g)].map((m) => m[1]))];
  const viaMap = /COOLING_FIELDS\.map\(\(k\) => \[k, csr\(SR, k\)\]\)/.test(body);
  check("the plan reads the sizing result through csr() only, and only COOLING_FIELDS",
    !/\bSR\s*(\?\.|\.|\[)/.test(body) && viaMap && used.every((k) => P.COOLING_FIELDS.includes(k))
    && (() => { try { P.csr({}, "MTOW"); return false; } catch { return true; } })(), `${P.COOLING_FIELDS.length} fields`);
  const model = read("src/engine/cooling-transient.js");
  const want = P.COOLING_FIELDS.filter((k) => !["r2Converged", "Nseries", "Npar", "Ncells", "btmsMassKg", "cellPeakC", "emergencyPackKWh"].includes(k));
  check("every field it hands the model is one the model reads, and every field the plan itself reads is in its list",
    want.every((k) => new RegExp(`SR\\.${k}\\b`).test(model)) && ["r2Converged", "Nseries", "Npar", "Ncells", "btmsMassKg", "cellPeakC", "emergencyPackKWh"].every((k) => used.includes(k)),
    want.join(","));
}
for (const sys of ["SI", "IMP"]) {
  const rows = over(LIVE, (c) => {
    const pl = sys === "SI" ? c.si : c.imp, s = (k) => pl.sims[k].summary;
    const flown = pl.sims.none.profile.filter((x) => x.key !== "gnd").reduce((a, x) => a + x.PkW * x.tS / 3600, 0);
    const exp = {
      peak: TYPES.map((k) => `${fx(s(k).TmaxC, 1)} °C`), core: TYPES.map((k) => `${fx(s(k).TcoreMaxC, 1)} °C`),
      spread: TYPES.map((k) => (["none", "pcm"].includes(k) ? "—" : `${fx(s(k).spreadK, 1)} K`)),
      removed: TYPES.map((k) => shown(s(k).heatToFluidMJ / 3.6, 1, "kWh", sys)),
      power: TYPES.map((k) => (k === "immersion" ? "not modelled" : shown(s(k).parasiticW, 0, "W", sys))),
      energy: TYPES.map((k) => (k === "immersion" ? "—" : `${fx(s(k).parasiticWh, 0)} Wh · ${fx(100 * s(k).parasiticWh / 1000 / flown, 2)} %`)),
      mass: TYPES.map((k) => (k === "none" ? "—" : k === "air" ? "fans, ducts not sized" : shown(s(k).massKg, 1, "kg", sys))),
    };
    const bad = Object.entries(exp).filter(([key, v]) => JSON.stringify(pl.table.rows.find((r) => r.key === key)?.cells) !== JSON.stringify(v)).map(([k]) => k);
    return bad.length === 0 || bad.join(",");
  });
  check(`${sys}: every figure in the six-way table is recomputed here from the model's run, through the unit table`, failing(rows).length === 0, failing(rows).join(" | "));
}
{
  const v = over(LIVE, (c) => c.si.table.verdicts.every((x, j) => {
    const s = c.si.sims[TYPES[j]].summary;
    return x.level === (s.overLimitS > 0 ? "over" : s.TmaxC > TC.tCellOptMaxC ? "warm" : "ok");
  }) || "wrong level");
  check(`verdicts follow the sizer's own limits (${TC.tCellOptMaxC} °C optimal, ${TC.tCellMaxC} °C limit)`, failing(v).length === 0 && TC.tCellMaxC === 55 && TC.tCellOptMaxC === 45);
  const ch = over(LIVE, (c) => {
    const pl = c.si, top = Math.max(...TYPES.map((t) => pl.sims[t].summary.TcoreMaxC), TC.tCellMaxC);
    const one = (k, name) => {
      const ys = k.yTicks.map((y) => +y.text);
      const bandsOk = k.bands.length === pl.segments.length && k.bands[0].x0 === k.X0 && near(k.bands[k.bands.length - 1].x1, k.X1, 0.05)
        && k.bands.every((b, i) => i === 0 || b.x0 === k.bands[i - 1].x1);
      const pts = TYPES.every((t) => (k.paths[t].hot.match(/[ML]/g) || []).length === pl.sims[t].series.length);
      return (ys[ys.length - 1] >= top && ys[0] <= pl.settings.ambientC && bandsOk && pts) || `${name}: y ${ys[0]}–${ys[ys.length - 1]} vs ${fx(top, 1)}, bands ${bandsOk}, points ${pts}`;
    };
    const same = JSON.stringify(pl.chart.yTicks.map((y) => y.text)) === JSON.stringify(pl.chartNarrow.yTicks.map((y) => y.text));
    const a = one(pl.chart, "wide"), b = one(pl.chartNarrow, "narrow");
    return (a === true && b === true && same) || [a, b, same ? "" : "narrow y ticks differ"].filter((x) => x !== true && x).join("; ");
  });
  check("the chart, wide and narrow: one y scale holding every type's centre peak and the limit; the mission's segments edge to edge; one point per sample", failing(ch).length === 0, failing(ch).join(" | "));
  const pl = D.si, fr = TYPES.map((k) => { const f = P.coolingFrame(pl, k, 40), p = pl.sims[k].series[40];
    const g = P.coolingFrame(pl, k, 40, true), n = p.st.length;
    const narrowOk = g.cells[0].idx === 0 && g.cells[g.cells.length - 1].idx === n - 1 && g.cells.length >= n / 2
      && g.cells.every((c, j) => c.fill === heatHex(p.st[c.idx]) && c.T === p.st[c.idx] && (j === 0 || c.idx > g.cells[j - 1].idx));
    return narrowOk && f.cells.length === n && f.cells.every((c, j) => c.fill === heatHex(p.st[j]) && c.T === p.st[j]) && (["pcm", "hybrid"].includes(k) ? f.cells.every((c) => c.melt != null) : f.cells.every((c) => c.melt == null))
      && P.coolingFrame(pl, k, 1e9).i === 1e9 && P.coolingFrame(pl, k, 1e9).clock === P.coolingFrame(pl, k, pl.sims[k].series.length - 1).clock; });
  check("the animation: each cell is coloured by the shared heat ramp at its own temperature (narrow pages: every other cell, first and last always); wax melt only on the PCM types; past the end it holds the last moment",
    fr.every(Boolean), fr.join(","));
  const kit = read("src/panels/cutaway/kit.js");
  check("one heat ramp: the 3D kit re-exports heat-ramp.js's stops, and the 2D colour hits each stop exactly",
    /import \{ HEAT_RAMP \} from "\.\/heat-ramp\.js";/.test(kit) && /export \{ HEAT_RAMP \};/.test(kit) && !/HEAT_RAMP = /.test(kit)
    && HEAT_RAMP.every(([t, h]) => heatHex(t) === h) && heatHex(-50) === HEAT_RAMP[0][1] && heatHex(500) === HEAT_RAMP[HEAT_RAMP.length - 1][1]);
  const cp = pl.sims.coldplate.path;
  check("the cold plate's ribbons: one between two rows, so half the coolant paths",
    near(cp.ribbons, cp.paths / 2, 1e-9) && pl.facts.coldplate.some(([a, b]) => a === "Ribbons" && b === fx(cp.ribbons, 0)), fx(cp.ribbons, 1));
}

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".evtol-cooling-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { CoolingView, COOLING_TITLE } from ${abs("src/panels/evtol-cooling/CoolingView.jsx")};\n`);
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
  try { html = renderToStaticMarkup(React.createElement(MOD.CoolingView, props)); } catch (e) { err = e.message; }
  return { html, txt: text(html), err };
};
const rowHtml = (html, key) => { const i = html.indexOf(`data-row="${key}"`); return i < 0 ? "" : html.slice(i, html.indexOf("</tr>", i)); };
const METRIC = /\d\s?(kg|mm|kW|g|m|W)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|in|ft|hp|oz)(?![\p{L}\/²³])/u;
for (const sys of ["SI", "IMP"]) {
  const R = over(LIVE, (c) => ({ plan: sys === "SI" ? c.si : c.imp, ...render({ params: c.p, SR: c.SR, U: makeUnits(sys === "IMP") }) }));
  check(`${sys}: every page renders, all six types offered, every table figure in its row, no null/undefined/NaN`,
    failing(R.map(([k, r]) => [k, (!r.err && /data-evtol-cooling-view/.test(r.html) && !BAD.test(r.txt)
      && TYPES.every((t) => r.html.includes(`data-cooling-type="${t}"`))
      && r.plan.table.rows.every((row) => row.cells.every((x) => text(rowHtml(r.html, row.key)).includes(x)))) || r.err || "missing"])).length === 0,
    `default ${R[0][1].html.length} chars`);
  check(`${sys}: the F-13 caveat stands above the six types and the table`,
    failing(R.map(([k, r]) => { const i = r.html.indexOf("data-f13-caveat"); return [k, (i > 0 && i < r.html.indexOf("data-cooling-type") && i < r.html.indexOf("data-cooling-table") && r.txt.includes(P.F13_CAVEAT)) || `at ${i}`]; })).length === 0);
  check(sys === "IMP" ? "IMP: no kg, mm, m, kW, g or W figure on the page" : "SI: no lb, in, ft, hp or oz figure on the page",
    failing(R.map(([k, r]) => [k, sys === "SI" ? (!IMPERIAL.test(r.txt) || r.txt.match(IMPERIAL)[0]) : (!METRIC.test(r.txt) || r.txt.slice(Math.max(0, r.txt.search(METRIC) - 60), r.txt.search(METRIC) + 20))])).length === 0,
    failing(R.map(([k, r]) => [k, sys === "SI" ? (!IMPERIAL.test(r.txt) || r.txt.match(IMPERIAL)[0]) : (!METRIC.test(r.txt) || r.txt.slice(Math.max(0, r.txt.search(METRIC) - 60), r.txt.search(METRIC) + 20))])).slice(0, 2).join(" | "));
}
{
  const d = CASES.default;
  const nc = render({ params: d.p, SR: { ...d.SR, r2Converged: false }, U: makeUnits(false) });
  const ny = render({ params: { ...d.p, configType: "gyroplane" }, SR: d.SR, U: makeUnits(false) });
  const np = render({ params: d.p, SR: { ...d.SR, Npar: 0, Ncells: 0 }, U: makeUnits(false) });
  const te = render({ params: CASES.turboelectric.p, SR: CASES.turboelectric.SR, U: makeUnits(false) });
  check("a sizing that has not converged, a layout it does not run, no whole cell count and the turboelectric pack each get their notice and no analysis",
    /data-cooling-notice="not-converged"/.test(nc.html) && /data-cooling-notice="not-yet"/.test(ny.html) && /data-cooling-notice="no-pack"/.test(np.html)
    && /data-cooling-notice="turboelectric"/.test(te.html) && !/data-evtol-cooling-view/.test(nc.html + ny.html + np.html + te.html)
    && ![nc, ny, np, te].some((r) => r.err || BAD.test(r.txt)));
}

/* ── 4. Source ── */
console.log("\n4. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const files = {
    "cooling-transient.js": ["src/engine/cooling-transient.js", ["./battery-thermal.js"]],
    "cooling-plan.js": ["src/panels/evtol-cooling/cooling-plan.js", ["../../engine/battery-thermal.js", "../../engine/configuration.js", "../../engine/cooling-transient.js", "../../lib/units.js", "../cutaway/heat-ramp.js", "../evtol-pack/pack-plan.js"]],
    "CoolingView.jsx": ["src/panels/evtol-cooling/CoolingView.jsx", ["../../lib/theme.js", "../../ui/primitives.jsx", "../../ui/tokens.js", "./cooling-plan.js", "react"]],
    "heat-ramp.js": ["src/panels/cutaway/heat-ramp.js", []],
  };
  const off = Object.entries(files).filter(([, [f, want]]) => JSON.stringify(imports(read(f))) !== JSON.stringify(want)).map(([n, [f]]) => `${n}: ${imports(read(f)).join(", ")}`);
  check("each module imports only its allowlist: the model the cell, the plan the model, the units and the shared ramp, the panel the plan, the ramp nothing",
    off.length === 0, off.join(" | "));
  const panel = strip(read("src/panels/evtol-cooling/CoolingView.jsx"));
  check("the panel reads no sizing field and works out no number: it hands SR to the plan, and all it calls are the plan's",
    !/\bSR\s*(\?\.|\.|\[)/.test(panel) && (panel.match(/\bSR\b/g) || []).length === 3 && !/Math\.|toFixed|toLocaleString|convertDisplay|Number\.isFinite|heatHex/.test(panel));
  check("motion follows the reader's setting: with prefers-reduced-motion the coolant marks stand still; timers and observers are window.*",
    /prefers-reduced-motion: reduce/.test(panel) && /moving=\{playing && !still\}/.test(panel) && /window\.setInterval/.test(panel) && /window\.clearInterval/.test(panel)
    && /window\.ResizeObserver/.test(panel) && !/[^.](setInterval|ResizeObserver)\(/.test(panel.replace(/window\.(setInterval|clearInterval|ResizeObserver)/g, "")));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const users = walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && /cooling-transient/.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  check("analysis only: nothing in the sizing imports the model; only the cooling plan does",
    JSON.stringify(users) === JSON.stringify(["panels/evtol-cooling/cooling-plan.js"]), users.join(", "));
  const bt = read("src/tabs/BuildEvtolTab.jsx");
  const iPack = bt.indexOf("<PackView params={params} SR={SR} U={U}/>"), iCool = bt.indexOf("<CoolingView params={params} SR={SR} U={U}/>"), iFly = bt.indexOf("<MissionFlight3D params={params} SR={SR}/>");
  check("the Build eVTOL tab mounts the cooling view once, after the pack view and before the flight, with the units",
    iPack >= 0 && iCool > iPack && iFly > iCool && (bt.match(/<CoolingView /g) || []).length === 1, `pack ${iPack}, cooling ${iCool}, flight ${iFly}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
