/* =====================================================================
   COST MODEL GATE (CHG-037) — one direct operating cost, on the tab and in the report

   The Cost tab and the report's appendix D11 each carried their own copy of
   the cost model. The report's was written in literals and ignored the tab's
   four settings; the tab divided its cost per km, and charged its fares, over
   the mission PLUS the reserve distance (161.1 km on the default design, whose
   mission is 100 km), counted revenue for one seat while its break-even
   counted every seat, and printed the energy per flight unrounded. The
   constants table called twelve figures "sourced" or "calibrated" that carry
   another document's name: five of those documents could not be found, the
   others do not hold the figure, and a Boeing hazards analysis
   (NASA/CR-2019-220217) stood in for Booz Allen Hamilton's market study.

   This gate builds the reference from the engine's result and the constants
   table alone, never through src/lib/doc-model.js, CostTab.jsx or report.js,
   and holds, on the default design, a 30 km distance reserve, a 60 km
   mission, a turboelectric and the six layouts as the application sets them,
   each at the app's starting settings and at four other settings:
     1. the model's numbers;
     2. the Cost tab as rendered: its cost, per-km and per-seat-km over the
        mission, revenue with seats, break-even, the sign of the helicopter
        comparison, no unrounded energy, the assumptions panel with every
        constant and limit, and none of the attributions that did not hold;
     3. the report in SI and in US units: D11's settings, every component and
        the total per flight and per km or nm, the revenue rows, the table of
        constants and limits with their statuses, the abstract's cost
        sentence, the reference list;
     4. the constants table: a status of "sourced" never sits on a source
        sentence that says the attribution failed;
     5. that the app passes the tab's settings to both report calls;
   and 13 source mutants. A turboelectric is priced as a battery aircraft of
   the same size: the tab, D11 and the abstract say so, and the abstract
   quotes no figure for it.

   Run:  node validation/cost-model.mjs
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { runSizing } from "../src/engine.js";
import { CONFIG_DEFAULTS, solveRotorDiameter, oeiThrustMarginFor } from "../src/engine/configuration.js";
import { DOC_CONSTANTS as K, COST_STATUS, OCCUPANT_MASS_KG } from "../src/engine/economics/doc-constants.js";
import { makeUnits } from "../src/lib/display-units.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".cost-model-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { generateReport } from ${src("src/export/report.js")};`,
    `export { CostTab } from ${src("src/tabs/CostTab.jsx")};`,
    `export { docModel } from ${src("src/lib/doc-model.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }), __APP_VERSION__: '"test"' },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = mutate.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== mutate.length) throw new Error("a mutant's file was not bundled");
  return import(pathToFileURL(outfile).href);
}

globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} };
const INPUTS = (q) => engineInputs({ ...DEFAULT_PARAMS, ...q });
/* A layout as the app's layout switch sets it (App.jsx), transcribed as validation/rotor-out-view.mjs does. */
const asApp = (key) => {
  const d = CONFIG_DEFAULTS[key], q = DEFAULT_PARAMS;
  const p = { ...q, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? q.vCruise, tipSpeed: d.tipSpeed_ms ?? q.tipSpeed,
    LD: d.LD_target ?? q.LD, etaHov: d.etaHov ?? q.etaHov, ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}),
    ...(d.ewf ? { ewf: d.ewf } : {}), twRatio: Math.max(1.30, oeiThrustMarginFor(key, d.nRotors) ?? 1.30) };
  p.propDiam = solveRotorDiameter(key, p, runSizing, { seedMTOW: runSizing(INPUTS({})).MTOW })?.propDiam ?? p.propDiam;
  return p;
};
const CASES = [
  ["the default design", { ...DEFAULT_PARAMS }],
  ["a 30 km distance reserve", { ...DEFAULT_PARAMS, reserveBasis: "distance", reserveDistanceKm: 30 }],
  ["a 60 km mission", { ...DEFAULT_PARAMS, range: 60 }],
  ["a turboelectric", { ...DEFAULT_PARAMS, powertrain: "turboelectric" }],
  ...["hybrid", "hybridPusher", "liftcruise", "tiltrotor", "multicopter", "sideBySide"].map((k) => [`${k} as the app sets it`, asApp(k)]),
];
const START = { elecRate: 0.16, cellKwh: 149, motorPerKw: 100, flightsPerDay: 10 };   // App.jsx's starting settings
const OTHER = { elecRate: 0.31, cellKwh: 87, motorPerKw: 215, flightsPerDay: 6 };
const SETTINGS = [["the starting settings", START], ["other settings", OTHER]];

/* ── the reference, from the result and the constants table alone ──────── */
function reference(SR, p, I) {
  const v = (k) => K[k].value;
  const fpy = I.flightsPerDay * v("daysPerYear"), hr = SR.Tend / 3600, dist = SR.missionRange;
  const seats = Math.max(1, Math.floor(p.payload / OCCUPANT_MASS_KG));
  const C = SR.CrateHov || 3.0;
  const eta = Math.max(v("chargerEtaFloor"), v("chargerEtaBase") - v("chargerEtaCrateSlope") * C);
  const grid = SR.Etot / eta, energy = grid * I.elecRate;
  const cell = I.cellKwh * Math.pow(v("cellCostRefSED") / Math.max(100, p.sedCell), v("cellCostSEDExponent"));
  const packPerKwh = (cell + v("packOverheadPerKwh")) * v("certFactor");
  const dod = Math.min(0.85, SR.Etot / SR.PackkWh);
  const cyc = Math.floor(Math.min(2000, v("batteryCyclesRated") * Math.pow(0.5 / dod, dod < 0.5 ? v("dodExponentShallow") : v("dodExponentDeep"))
    * Math.max(0.5, Math.pow(v("cRateRefForCycleLife") / Math.max(1, C), v("cRatePenaltyExponent")))));
  const battery = SR.PackkWh * packPerKwh / Math.max(1, cyc);
  const hf = (SR.tto + SR.tld) / Math.max(1, SR.Tend);
  const mmh = v("mmhBase") + v("mmhPerExtraMotor") * Math.max(0, p.nPropHover - 4) + v("mmhHoverPenalty") * hf;
  const maintenance = v("scheduledMxAnnual") / fpy + (mmh * v("labourRatePerHour") + v("partsCostPerFH")) * hr
    + p.nPropHover * (1 / v("mtbfMotorHours") + 1 / v("mtbfEscHours")) * v("unscheduledRepairCost") * hr;
  const motors = SR.PmotKW * I.motorPerKw * p.nPropHover / Math.max(1, Math.floor(v("motorTboHours") / Math.max(0.1, hr)));
  const hull = SR.MTOW * v("aircraftValuePerKgMTOW");
  const insurance = hull * v("insuranceRateAnnual") / fpy;
  const operator = v("rpicSalaryAnnual") / (4 * v("daysPerYear") * v("dutyHoursPerDay")) * (hr + v("turnaroundHours"));
  const cert = v("certCostTotal") / (v("certFleetSize") * fpy * v("aircraftLifeYears"));
  const parts = { Energy: energy, Battery: battery, Motors: motors, Maintenance: maintenance, Insurance: insurance,
    Vertiport: v("vertiportFeePerFlight"), Operator: operator, "Cert/Airw.": cert };
  const total = Object.values(parts).reduce((s, x) => s + x, 0);
  const fare = v("farePerKm"), lf = v("loadFactor");
  const revenue = fare * dist * seats * lf, profit = (revenue - total) * fpy;
  return { fpy, hr, dist, seats, grid, cyc, dod, parts, total, perKm: total / dist, perSeatKm: total / dist / seats, revenue,
    profit, margin: revenue > 0 ? profit / (revenue * fpy) * 100 : -100, payback: profit > 0 ? hull / profit : Infinity,
    beLF: Math.min(1, total / (seats * fare * dist)), beFare: total / (seats * lf * dist), vsHeli: (v("helicopterCostPerKm") - total / dist) / v("helicopterCostPerKm") * 100,
    fare, lf, C };
}

const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const visible = (html) => ent(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "¦")).replace(/\s+/g, " ").replace(/¦(?: ?¦)+/g, "¦");
const between = (s, a, b) => { const i = s.indexOf(a); if (i < 0) return ""; const j = s.indexOf(b, i + a.length); return s.slice(i, j < 0 ? undefined : j); };
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const GONE = ["220217", "BNEF", "Fraunhofer", "Thornton", "Waldmann", "Rolls-Royce", "Siemens", "calibrated against", "2025 USD", "NASA $4.50",
  "Blade $6.00", "NREL", "EIA 2024", "Joby target", "Oliver Wyman", "Vascik", "GAMA", "ICAO Doc 9502", "route is marginal"];

const noop = () => {};
const ctxFor = (params, SR, I) => ({ SR, params, U: makeUnits(false), TTP: {}, darkMode: true, tab: 0,
  costElecRate: I.elecRate, costCellKwh: I.cellKwh, costMotorPerKw: I.motorPerKw, costFlightsPerDay: I.flightsPerDay,
  setCostElecRate: noop, setCostCellKwh: noop, setCostMotorPerKw: noop, setCostFlightsPerDay: noop });

function findings(V, p, I) {
  const out = [], SR = runSizing(engineInputs(p)), r = reference(SR, p, I);
  /* 1. the model */
  const M = V.docModel(SR, p, I);
  for (const [k, want] of [["total", r.total], ["perKm", r.perKm], ["perSeatKm", r.perSeatKm], ["revenue", r.revenue], ["breakEvenLF", r.beLF],
    ["breakEvenFare", r.beFare], ["vsHeliPct", r.vsHeli], ["distanceKm", r.dist], ["nSeats", r.seats], ["cycles", r.cyc], ["gridKwh", r.grid]])
    if (!close(M[k], want)) out.push(`model ${k} = ${M[k]}, reference ${want}`);
  if (Number.isFinite(r.payback) ? !close(M.payback, r.payback) : Number.isFinite(M.payback)) out.push(`model payback ${M.payback}, reference ${r.payback}`);
  for (const x of M.parts) if (!close(x.perFlight, r.parts[x.name])) out.push(`model ${x.name} ${x.perFlight}, reference ${r.parts[x.name]}`);

  /* 2. the Cost tab */
  const t = visible(renderToStaticMarkup(React.createElement(V.CostTab, ctxFor(p, SR, I))));
  const want = [
    `Total DOC / Flight¦$${r.total.toFixed(0)}¦`, `$${r.perKm.toFixed(2)}/km · $${r.perSeatKm.toFixed(2)}/seat-km`,
    `Revenue/Flight¦$${r.revenue.toFixed(0)}¦`, `${r.seats} seats · ${(r.lf * 100).toFixed(0)}% LF · $${r.fare}/km`,
    `Break-Even Load Factor¦${(r.beLF * 100).toFixed(1)}%¦`, `Need $${r.beFare.toFixed(2)}/km at ${(r.lf * 100).toFixed(0)}% LF`,
    `${r.dist.toFixed(1)} km mission`, `${(r.grid).toFixed(1)} kWh × $${I.elecRate.toFixed(2)}/kWh`,
    `${Math.abs(r.vsHeli).toFixed(0)}% ${r.vsHeli >= 0 ? "cheaper" : "costlier"}`,
    `= ${(r.fpy * r.hr).toFixed(0)} flight h/yr`,
  ];
  for (const w of want) if (!t.includes(w)) out.push(`tab lacks "${w}"`);
  if (/-\d+% (cheaper|costlier)/.test(t)) out.push(`tab: "${t.match(/-\d+% (cheaper|costlier)/)[0]}"`);
  if (/\d\.\d{4,} kWh/.test(t)) out.push(`tab prints unrounded energy "${t.match(/\S*\d\.\d{4,} kWh/)[0]}"`);
  for (const g of GONE) if (t.includes(g)) out.push(`tab still says "${g}"`);
  for (const [k, c] of Object.entries(K)) if (c.text && !t.includes(c.text)) out.push(`tab panel lacks constant ${k}`);
  const nK = Object.keys(K).length, nU = Object.values(K).filter((c) => c.status === "unsourced").length;
  if (!t.includes(`${nU} of ${nK} constants have no source.`)) out.push("tab panel does not count the constants with no source");
  if (!t.includes("one pilot's salary shared by 4 aircraft") || !t.includes("effective cycle life capped at 2,000")) out.push("tab panel does not list the model's limits");
  if (SR.powertrain === "turboelectric" && !t.includes("Not a cost for this aircraft.")) out.push("turboelectric: the tab does not say its cost is not this aircraft's");

  /* 3. the report, in both unit systems */
  for (const imp of [false, true]) {
    const html = V.generateReport(p, SR, {}, imp, I), v = visible(html), dU = imp ? "nm" : "km", dK = imp ? 0.539957 : 1, U = imp ? "US" : "SI";
    const d11 = visible(between(html, '<section id="costcalc">', "</section>"));
    if (!d11) { out.push(`${U}: no D11`); continue; }
    const row = (name, val) => { if (!d11.includes(`¦${name}¦`) || !d11.slice(d11.indexOf(`¦${name}¦`)).slice(0, 160).includes(`¦${val}¦`)) out.push(`${U} D11 ${name} is not ${val}: "${d11.slice(d11.indexOf(`¦${name}¦`), d11.indexOf(`¦${name}¦`) + 110)}"`); };
    row("Flights per day", String(I.flightsPerDay)); row("Electricity price", I.elecRate.toFixed(2)); row("Cell price", I.cellKwh.toFixed(0));
    row("Motor price", I.motorPerKw.toFixed(0)); row("Flights per year", String(r.fpy)); row("Seats", String(r.seats));
    for (const [name, x] of Object.entries(r.parts))
      if (!d11.includes(`¦${name}¦${x.toFixed(2)}¦${(x / (r.dist * dK)).toFixed(3)}¦${(x / r.total * 100).toFixed(1)}%¦`)) out.push(`${U} D11 row ${name} is not ${x.toFixed(2)} / ${(x / (r.dist * dK)).toFixed(3)} per ${dU}: "${d11.slice(d11.indexOf(`¦${name}¦`), d11.indexOf(`¦${name}¦`) + 60)}"`);
    if (!d11.includes(`¦Total DOC¦$${r.total.toFixed(2)}¦$${(r.total / (r.dist * dK)).toFixed(2)}/${dU}¦`)) out.push(`${U} D11 total is not $${r.total.toFixed(2)}, $${(r.total / (r.dist * dK)).toFixed(2)}/${dU}`);
    if (!d11.includes(`¦$/${dU}¦`)) out.push(`${U} D11 column is not $/${dU}`);
    if (!d11.includes(`¦Revenue per flight¦fare × distance × seats × load factor¦$${r.revenue.toFixed(0)}¦`)) out.push(`${U} D11 revenue is not $${r.revenue.toFixed(0)}`);
    if (!d11.includes(`¦Break-even load factor¦DOC ÷ (fare × distance × seats)¦${(100 * r.beLF).toFixed(1)}¦`)) out.push(`${U} D11 break-even is not ${(100 * r.beLF).toFixed(1)} %`);
    for (const [k, c] of Object.entries(K)) if (!d11.includes(`¦${k}¦${c.value}${c.unit === "-" ? "" : " " + c.unit}¦${c.status}¦`)) out.push(`${U} D11 constants table: ${k} is not ${c.value} ${c.unit}, ${c.status}`);
    for (const k of ["sedFloor", "dodCap", "cRateFactorFloor", "cyclesCap", "aircraftPerPilot", "cRateFallback"]) if (!d11.includes(`¦${k}¦`)) out.push(`${U} D11 constants table lacks limit ${k}`);
    const abs = visible(between(html, '<h1 class="fm-heading">Abstract</h1>', "Keywords:"));
    /* A turboelectric: the tab says the cost is not this aircraft's; D11 says so and the abstract quotes no figure. */
    const te = SR.powertrain === "turboelectric";
    const cs = te ? "The tool's cost model prices a battery aircraft, so it gives no operating cost for this turboelectric design (appendix D11)."
      : `Direct operating cost is estimated at ¦$${r.total.toFixed(0)} per flight¦ ($${(r.total / (r.dist * dK)).toFixed(2)}/${dU} over the mission range)`;
    if (!abs.includes(cs)) out.push(`${U} abstract: not "${cs}": "${abs.match(/(Direct operating cost|The tool's cost model).{0,110}/)?.[0]}"`);
    if (te && abs.includes("Direct operating cost is estimated")) out.push(`${U} abstract quotes a cost for a turboelectric`);
    if (te !== d11.includes("¦Not a cost for this aircraft.¦")) out.push(`${U} D11 ${te ? "lacks" : "has"} the note that the cost is not this aircraft's`);
    if (!SR.CrateHov !== d11.includes("¦the result has none; taken as 3 C (a limit inside the model)¦")) out.push(`${U} D11 C-rate row does not say where its ${r.C} C comes from`);
    /* D11's constants table names the documents the figures were attributed to, beside the note that the attribution
       failed; everywhere else the names must be gone, and in the table no name may stand without that note. */
    const tbl = between(html, ">The constants and limits</h3>", "</table>"), vRest = tbl ? visible(html.replace(tbl, "")) : v;
    if (!tbl) out.push(`${U} D11 has no table of constants and limits`);
    for (const g of GONE) if (vRest.includes(g)) out.push(`${U} report still says "${g}": "${vRest.match(new RegExp(".{0,50}" + g.replace(/[$.()]/g, "\\$&") + ".{0,20}"))[0]}"`);
    for (const r of tbl.split("<tr>").slice(1)) if (GONE.some((g) => r.includes(g)) && !/(could not be|has not been) (verified|found)|no such|Previously (attributed|carried)/.test(r)) out.push(`${U} D11 table names a source without saying it failed: "${visible(r).slice(0, 90)}"`);
    if (!v.includes("Booz Allen Hamilton, ¦Urban Air Mobility (UAM) Market Study¦, Final Report to NASA ARMD, 21 November 2018. NTRS 20190001472.")) out.push(`${U} references lack the Booz Allen study`);
    if (!v.includes(`(N/${K.batteryCyclesRated.value})^0.8`)) out.push(`${U} figure 6 caption is not the table's curve`);
  }
  return out;
}

console.log("COST MODEL GATE — one direct operating cost, on the tab and in the report (CHG-037)");
console.log("=".repeat(84));
const V0 = await load();

/* ── 4. the constants table says what its sources hold ──────────────────── */
const FAILED = /(could not be|has not been) (verified|found)|not taken from|no such|phantom|no published basis|not a published fit/;
const bad = Object.entries(K).filter(([, c]) => c.status !== "unsourced" && FAILED.test(c.source)).map(([k]) => k);
check(bad.length === 0, "no constant is called sourced or calibrated beside a source sentence that says the attribution failed", bad.join(", ") || `${Object.keys(K).length} constants`);
check(Object.values(K).every((c) => Object.keys(COST_STATUS).includes(c.status)) && !Object.values(K).some((c) => /220217/.test(c.source)),
  "every status is a declared one, and no constant cites NASA/CR-2019-220217 (a Boeing hazards analysis)");

/* ── 5. the app hands the tab's settings to both report calls ───────────── */
const app = readFileSync(join(ROOT, "src/App.jsx"), "utf8");
const calls = app.match(/generateReport\([^)]*\)/g) || [];
check(calls.length === 2 && calls.every((c) => /,costInputs\)$/.test(c)) && /const costInputs=\{elecRate:costElecRate,cellKwh:costCellKwh,motorPerKw:costMotorPerKw,flightsPerDay:costFlightsPerDay\};/.test(app),
  "App.jsx passes the Cost tab's settings to both generateReport calls", calls.join(" | "));
check(/useState\(COST_INPUT_DEFAULTS\.elecRate\)/.test(app) && /useState\(COST_INPUT_DEFAULTS\.flightsPerDay\)/.test(app), "the sliders start from the model's one set of defaults");

/* ── 1–3 on every case and both settings ──────────────────────────────── */
for (const [name, p] of CASES) for (const [sn, I] of SETTINGS) {
  const f = findings(V0, p, I);
  check(f.length === 0, `${name}, ${sn}`, f.slice(0, 3).join("\n          "));
}
/* the cases must reach what they are for */
{
  const d = runSizing(INPUTS({ reserveBasis: "distance", reserveDistanceKm: 30 })), d0 = runSizing(INPUTS({}));
  check(d0.totalRange > d0.missionRange * 1.2 && Math.abs(d.missionRange - 100) < 1e-9, "the mission and the total range differ, so the distance basis is tested",
    `default: mission ${d0.missionRange} km, total ${d0.totalRange.toFixed(1)} km`);
  const rs = CASES.map(([, p]) => reference(runSizing(engineInputs(p)), p, START));
  check(rs.some((r) => r.vsHeli < 0) && rs.some((r) => r.vsHeli > 0), "cases fall on both sides of the helicopter benchmark, so the sign is tested",
    rs.map((r) => r.vsHeli.toFixed(0)).join(" "));
  check(rs.some((r) => r.seats > 1), "a case has more than one seat, so revenue's seat count is tested", rs.map((r) => r.seats).join(" "));
}

/* ── mutants ──────────────────────────────────────────────────────────── */
console.log("-".repeat(84));
const DM = "src/lib/doc-model.js", TAB = "src/tabs/CostTab.jsx", REP = "src/export/report.js";
const MUTANTS = [
  ["cost per km over the mission and the reserve", DM, "const distanceKm = SR.missionRange ?? params.range;", "const distanceKm = SR.totalRange ?? params.range;"],
  ["revenue for one seat", DM, "const revenue = fare * distanceKm * nSeats * loadFactor;", "const revenue = fare * distanceKm * loadFactor;"],
  ["the report ignores the tab's settings", REP, "const DM = docModel(SR, p, costInputs);", "const DM = docModel(SR, p, {});"],
  ["D11 per km on the US page", REP, 'const dU = useImperial ? "nm" : "km", dK = useImperial ? 0.539957 : 1;', 'const dU = "km", dK = 1;'],
  ["the abstract's cost over the input range", REP, "($${perD(DM.total).toFixed(2)}/${dU} over the mission range)", "($${(DM.total/p.range).toFixed(2)}/${dU} over the mission range)"],
  ["the limits left out of D11's table", REP, "Object.entries(COST_MODEL_LIMITS).map(([k,c])=>`<tr><td>${k}</td>", "[].map(([k,c])=>`<tr><td>${k}</td>"],
  ["a costlier design called cheaper", TAB, '${savings_vs_heli_pct >= 0 ? "cheaper" : "costlier"}', '${"cheaper"}'],
  ["the old 75 % in the break-even line", TAB, "Need $${breakEvenFare_km.toFixed(2)}/km at ${(loadFactor*100).toFixed(0)}% LF", "Need $${breakEvenFare_km.toFixed(2)}/km at 75% LF"],
  ["energy printed unrounded", TAB, "${energyPerFlight_kWh.toFixed(1)} kWh ×", "${energyPerFlight_kWh} kWh ×"],
  ["the old calibration claim", TAB, "A direct operating cost built from the", "Lifecycle cost model calibrated against NASA/CR-2019-220217. A direct operating cost built from the"],
  ["the panel's limits left out", TAB, "{Object.entries(COST_MODEL_LIMITS).map(([key,c]) => (", "{[].map(([key,c]) => ("],
  ["the pilot ratio changed in the model only", DM, 'aircraftPerPilot: { value: 4, unit: "aircraft", text: "one pilot\'s salary shared by 4 aircraft" },', 'aircraftPerPilot: { value: 1, unit: "aircraft", text: "one pilot\'s salary shared by 4 aircraft" },'],
  ["a turboelectric's cost reported as its own", REP, 'const notThisAircraft = SR.powertrain === "turboelectric";', "const notThisAircraft = false;"],
];
const SOME = [CASES[0], CASES[1], CASES[3], CASES[8]];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const f = SOME.flatMap(([, p]) => SETTINGS.flatMap(([, I]) => findings(V, p, I)));
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("COST MODEL GATE FAILED"); process.exit(1); }
console.log("COST MODEL GATE PASSED");
