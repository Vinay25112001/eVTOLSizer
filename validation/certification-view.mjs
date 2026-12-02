/* =====================================================================
   CERTIFICATION VIEW GATE (F-R03 to F-R13, N-108 to N-110, CHG-033)
   =====================================================================
   The Certification tab scored fifteen and sixteen rows as a percentage under
   each authority's name. Most compared a quantity with a number that is not in
   the paragraph cited, one used the mass limit of a superseded issue and one a
   seat limit that Issue 2 does not have, four could not fail, and a layout
   without a wing was compared with numbers it does not have. The tracker repeated seven of this tool's own
   rules with other numbers and counted them in a badge under EASA's name.

   1. The noise limits against the document's own formula and end points.
   2. Every row's value against the engine on the inputs as sized, on the six
      layouts and on designs that fail, leave the documents' scope or do not
      converge; every status against a verdict worked out here.
   3. The reserve in minutes at cruise power, which is what 14 CFR 91.151 and
      91.167 count, against a reserve flown at cruise speed.
   4. The tool's own checks against the engine's own list.
   5. What the two pages say: no score, no verdict for a document that does not
      apply, none of the numbers that had no source, the display unit.
   6. The seat limits against every possible number of crew seats.

   Source mutants, each must be caught.

   Run:  node validation/certification-view.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
console.log("CERTIFICATION VIEW GATE\n" + "=".repeat(84));

const TMP = mkdtempSync(join(ROOT, "node_modules", ".certification-view-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { CertificationTab } from ${src("src/tabs/CertificationTab.jsx")};`,
    `export { RegTrackerPanel } from ${src("src/panels/RegTrackerPanel.jsx")};`,
    `export * as CV from ${src("src/lib/certification-view.js")};`,
    `export * as NL from ${src("src/lib/noise-limits.js")};`,
    `export * as REG from ${src("src/lib/regdb.js")};`,
    `export { makeUnits } from ${src("src/lib/display-units.js")};`,
    `export { SC } from ${src("src/lib/theme.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "silent", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test", VITE_GROQ_KEY: "" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = mutate.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          const n = m.n || 1;
          if (s.split(m.from).length !== n + 1) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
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

/* ── the designs ─────────────────────────────────────────────────────── */
const DESIGNS = [];
/* The layout's own count of stopped rotors, as the App leaves it when a layout is chosen. */
const layout = (configType) => ({ configType, ...(configType === "hybrid" ? {} : { nRotorsStopped: undefined }) });
const add = (name, q, over = {}, wing = true, tilt = false) => {
  const p = { ...DEFAULT_PARAMS, ...q };
  DESIGNS.push({ name, p, SR: { ...runSizing(engineInputs(p)), ...over }, wing, tilt });
};
add("default", {}, {}, true, true);
add("lift+cruise", layout("liftcruise"), {}, true, false);
add("hybrid pusher", layout("hybridPusher"), {}, true, true);
add("tiltrotor", layout("tiltrotor"), {}, true, true);
add("multicopter", layout("multicopter"), {}, false, false);
add("side by side", layout("sideBySide"), {}, false, false);
add("Category Basic, five seats", { vtolCategory: "basic", nSeats: 5 }, {}, true, true);
add("turbo-electric", { powertrain: "turboelectric", nSeats: 3 }, {}, true, true);
add("reserve at cruise speed", { reserveAtCruiseSpeed: true }, {}, true, true);
add("reserve at cruise speed, 45 min", { reserveAtCruiseSpeed: true, reserveMinutes: 45 }, {}, true, true);
add("reserve of 60 km", { reserveBasis: "distance", reserveDistanceKm: 60 }, {}, true, true);
add("ten seats", { nSeats: 10 }, {}, true, true);
add("twelve seats", { nSeats: 12 }, {}, true, true);
add("900 kg of payload", { payload: 900, nSeats: 4 }, {}, true, true);
add("did not converge", { nSeats: 4 }, { r2Converged: false }, true, true);
add("diverged", { nSeats: 4 }, { r2Diverged: true }, true, true);

const f = (v, dp) => v.toFixed(dp);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const unesc = (h) => h.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const text = (h) => unesc(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

/* ── references that do not pass through the modules under test ──────── */
/* EPTS Issue 1, Subpart D, transcribed here a second time: the maximum at
   80 t and over, the slope from 80 t to 0.788 t, the floor below it. */
const EPTS = [[87.0314, 86, 106], [85.0314, 84, 104], [90.0314, 89, 109]];
const eptsRef = (kg) => EPTS.map(([a, lo, hi]) => (kg / 1000 >= 80 ? hi : kg / 1000 <= 0.788 ? lo : a + 9.9673 * Math.log(kg / 1000) / Math.LN10));
/* ISA density ratio below 11 km */
const sigma = (h) => (1 - 0.0065 * h / 288.15) ** (9.80665 / (287.05287 * 0.0065) - 1);
/* the rows of the operating rules, in minutes */
const RESERVES = [["194.302(l)(1)", "91.151(b)", 20], ["194.302(l)(2)", "91.151(a)(1)", 30], ["194.302(l)(2)", "91.151(a)(2)", 45], ["194.302(q)", "91.167(a)(3)", 30], ["194.302(q)(2)", "91.167(a)(3)", 45]];
/* the engine's checks shown as the tool's own, and the three that are set from the rule they test */
const OWN = ["Tip Mach", "Mach <", "Battery Frac", "Cell peak", "Residual SoC", "SM ", "Cruise L/D", "Fus/Span", "V-tail pitch auth.", "V-tail yaw auth.", "Controllable after a single rotor failure", "Hover T/W"];
const SET = ["V-tail pitch auth.", "V-tail yaw auth.", "Hover T/W"];
const out5700 = (d) => d.SR.MTOW > 5700, out12500 = (d) => d.SR.MTOW > 12500 * 0.45359237;
const seatsOut = (d, limit) => d.p.nSeats != null && [0, 1, 2].every((crew) => d.p.nSeats - crew > limit);
const easaIn = (d) => !out5700(d) && !seatsOut(d, 9);
const faaIn = (d) => !out12500(d) && !seatsOut(d, 6) && d.p.powertrain !== "turboelectric";
const closedOf = (d) => d.SR.r2Converged !== false && !d.SR.r2Diverged;
/* what every row becomes when its document does not apply or the design did not close */
const settled = (d, applies, s) => (!applies ? "document does not apply" : !closedOf(d) ? "design not converged" : s);

/* ── 1: the noise limits ─────────────────────────────────────────────── */
function noiseFindings(V) {
  const out = [];
  for (const kg of [100, 600, 787.9, 788, 789, 1000, 1234.5, 2000, 3175, 5700, 20000, 79999, 80000, 90000]) {
    const L = V.NL.eptsLimits(kg), R = eptsRef(kg);
    if (!L || L.length !== 3 || L.some((l, i) => !near(l.epndB, R[i], 1e-9))) out.push(`${kg} kg: ${L?.map((l) => l.epndB.toFixed(3))}, not ${R.map((x) => x.toFixed(3))}`);
  }
  /* the document's own words: 3 EPNdB per halving, and the line meets both ends */
  for (let i = 0; i < 3; i++) {
    const at = (kg) => V.NL.eptsLimits(kg)[i].epndB;
    if (!near(at(4000) - at(2000), 3, 2e-4)) out.push(`limit ${i}: ${at(4000) - at(2000)} dB per halving of the mass`);
    if (Math.abs(at(788.5) - at(787)) > 0.01 || Math.abs(at(80000) - at(79990)) > 0.01) out.push(`limit ${i}: a step at an end of the slope`);
  }
  if (V.NL.eptsLimits(0) !== null || V.NL.eptsLimits(NaN) !== null) out.push("a limit without a mass");
  return out;
}

/* ── 2, 3, 4: the rows ───────────────────────────────────────────────── */
function rowFindings(V, d) {
  const out = [], { SR, p } = d, v = V.CV.certificationView(p, SR, V.makeUnits(false));
  const bad = (s) => out.push(`${d.name}: ${s}`);
  const row = (list, para, title) => {
    const r = list.filter((x) => x.para === para && (!title || x.title === title));
    if (r.length !== 1) { bad(`${r.length} rows for ${para} ${title ?? ""}`); return { status: "", value: "", note: "", says: "" }; }
    return r[0];
  };
  const E = (para, title, status, has = []) => { const r = row(v.easa.rows, para, title), w = settled(d, easaIn(d), status);
    if (r.status !== w) bad(`${para} ${title}: "${r.status}", not "${w}"`);
    for (const h of has) if (!`${r.says} | ${r.value} | ${r.note}`.includes(h)) bad(`${para} ${title} does not say "${h}": ${r.says} | ${r.value} | ${r.note}`.slice(0, 300)); return r; };
  const A = (para, status, has = []) => { const r = row(v.faa.rows, para), w = settled(d, faaIn(d), status);
    if (r.status !== w) bad(`${para}: "${r.status}", not "${w}"`);
    for (const h of has) if (!`${r.says} | ${r.value}`.includes(h)) bad(`${para} does not say "${h}"`); };
  if (v.easa.applies !== easaIn(d)) bad(`SC-VTOL-02 applies: ${v.easa.applies}`);
  if (v.faa.applies !== faaIn(d)) bad(`appendix A applies: ${v.faa.applies}`);
  if (v.closed !== closedOf(d)) bad(`closed: ${v.closed}`);
  if (v.easa.rows.length !== 11 || v.faa.rows.length !== 6) bad(`${v.easa.rows.length} and ${v.faa.rows.length} rows`);

  const enhanced = p.vtolCategory !== "basic";
  E("VTOL.2005(b)", "Certification category", "not evaluated", [enhanced ? "Enhanced" : "Basic", enhanced ? "continued safe flight and landing" : "controlled emergency landing"]);
  E("MOC VTOL.2200(f)", "Positive limit manoeuvring load factor", "by construction", [`${f(SR.nLimitManoeuvre ?? SR.nLimit, 2)} g`, "not less than 2.0"]);
  E("MOC VTOL.2200(f)", "Negative limit manoeuvring load factor", "by construction", [`${f(SR.nLimitNeg, 2)} g`, "-0.5"]);
  if (!(SR.nLimit >= 2) || !(SR.nLimitNeg <= -0.5)) bad("the load cases are below the MOC's floors");
  E("MOC VTOL.2215(f)", "Gust loads", d.wing ? "by construction" : "not evaluated", [d.wing ? SR.loadGoverningCase : "not modelled"]);
  E("VTOL.2230(a)(2)", "Ultimate loads", "by construction", [`limit ${f(SR.nLimit, 2)} g`, `ultimate ${f(1.5 * SR.nLimit, 2)} g`, ...(SR.weightsNzUltimate == null ? ["no structure"] : [`${f(SR.weightsNzUltimate, 2)} g ultimate`])]);
  const G = SR.certClimbGradientPct;
  if (d.wing !== Number.isFinite(G)) bad(`a climb gradient of ${G}`);
  E("MOC VTOL.2120", "Climb gradient", !d.wing ? "not evaluated" : G >= 2.5 ? "met at the design point" : "not met at the design point",
    [enhanced ? "Enhanced, (a)" : "Basic, (b)", "305 m", "2.5 %", ...(d.wing ? [`${f(G, 1)} %`, SR.certClimbCFP, "converged cruise condition"] : ["rotor-borne"])]);
  const sm = E("VTOL.2145", "Flying qualities", "not evaluated", d.wing ? [`${f(Math.abs(SR.SM_vt) * 100, 1)} % MAC`, "No margin is stated", "tool's own band"] : ["no wing, no static margin"]);
  if (!d.wing && /\d ?% MAC/.test(`${sm.value}${sm.note}`)) bad("a static margin without a wing");
  E("VTOL.2135", "Controllability", "not evaluated"); E("VTOL.2245", "Aeroelasticity", "not evaluated", ["tip Mach number does not show this"]);
  E("VTOL.2430(b)(4)", "Energy reserve", "not evaluated", [`${f(SR.Eres, 1)} kWh`, "No value is stated"]);
  const L = eptsRef(SR.MTOW).map((x) => f(x, 1));
  E("EPTS Subpart D", "Noise", "not evaluated", [`take-off ${L[0]}, overflight ${L[1]}, approach ${L[2]} EPNdB`, "25 m", "no limit", `${f(SR.dBA_150m, 1)} dBA at 150 m`,
    d.tilt ? "this layout tilts some" : "12 December 2023", "cannot be compared"]);
  A("PL.2200(b)", "not evaluated", ["No number is stated", `limit ${f(SR.nLimit, 2)} g`]);
  A("PL.2230(b)", "by construction", [`ultimate ${f(1.5 * SR.nLimit, 2)} g`]);
  A("PL.2120", "not evaluated", ["8.3 %", "4.5 %", "2.5 % at 200 ft", "1.7 % at 1 000 ft"]);
  A("PL.2145", "not evaluated"); A("PL.2430(a)(4)", "not evaluated"); A("14 CFR part 36", "not evaluated", ["states no level"]);

  /* 3: the reserve, at cruise power */
  const atCr = SR.Eres / SR.Pcr * 60, atCruise = p.reserveAtCruiseSpeed === true;
  if (atCruise && !near(atCr, SR.tres / 60, 2e-3)) bad(`the reference itself: ${atCr} min at cruise power, flown as ${SR.tres / 60}`);
  if (!atCruise && !(atCr < SR.tres / 60 - 1)) bad("the reserve flown slower is not shorter at cruise power");
  if (v.operating.rows.length !== RESERVES.length) bad(`${v.operating.rows.length} reserve rows`);
  RESERVES.forEach(([para, under, min], i) => {
    const r = v.operating.rows[i] ?? {}, want = !closedOf(d) ? "design not converged" : atCr >= min - 1e-6 ? "met" : "not met";
    if (!String(r.para).endsWith(para) || !String(r.says).includes(under) || !String(r.title).includes(`${min} min at normal cruising speed`)) bad(`reserve row ${i}: ${r.para} ${r.title} ${r.says}`);
    if (r.status !== want || !String(r.value).startsWith(`${f(atCr, 1)} min`)) bad(`${para}, ${min} min: "${r.status}" ${r.value}, not "${want}" ${f(atCr, 1)}`);
  });
  for (const h of [`${f(SR.Eres, 1)} kWh`, `${f(SR.tres / 60, 1)} min`, `${f(atCr, 1)} min`, `${f(SR.Pcr, 1)} kW`]) if (!v.operating.note.includes(h)) bad(`the reserve note does not say ${h}`);

  /* 4: the tool's own checks */
  const all = [...SR.checks, ...(SR.checksNotApplicable ?? [])];
  for (const s of OWN) {
    const c = all.find((x) => x.label.startsWith(s)), r = v.own.filter((x) => x.label.startsWith(s));
    if (!c) { if (r.length) bad(`own check "${s}" is not one of the engine's`); continue; }
    if (r.length !== 1) { bad(`${r.length} rows for the engine's check "${s}"`); continue; }
    const na = !SR.checks.includes(c) || /^not applicable/.test(String(c.val));
    /* the rule of check-words.js, transcribed: the report and the V-n page say these words (CHG-044) */
    const want = na ? "not applicable" : SET.includes(s) && c.ok ? "by construction" : c.kind === "indeterminate" ? "cannot be judged"
      : c.kind === "omission" ? (c.ok ? "modelled (disclosure)" : "not modelled") : c.kind === "advisory" ? (c.ok ? "met (advisory)" : "not met (advisory)") : c.ok ? "met" : "not met";
    if (r[0].verdict !== want) bad(`own check "${c.label}": "${r[0].verdict}", not "${want}"`);
    if (!na && r[0].value !== c.val) bad(`own check "${c.label}": another value`);
    if (na && SR.checks.includes(c) && r[0].value !== String(c.val).replace(/^not applicable\s*—\s*/, "")) bad(`own check "${c.label}": "${r[0].value}", not the engine's reason`);
    if (r[0].label !== c.label) bad(`own check "${c.label}" is labelled "${r[0].label}"`);
  }
  if (v.own.length !== OWN.filter((s) => all.some((x) => x.label.startsWith(s))).length) bad(`${v.own.length} own checks`);

  /* the gate that needs an equivalent airspeed */
  const eas = p.vCruise * Math.sqrt(sigma(p.cruiseAlt)), kt = eas / (1852 / 3600);
  if (!near(V.CV.cruiseEAS(p), eas, 1e-3)) bad(`cruise EAS ${V.CV.cruiseEAS(p)}, not ${eas}`);
  const vno = v.easa.gates.find((g) => g.para === "VTOL.2000(d)");
  if (!vno || Math.abs(parseFloat(vno.shown) - kt) > 0.15) bad(`VTOL.2000(d) shows ${vno?.shown}, the cruise is ${kt.toFixed(1)} kt EAS`);
  return out;
}

/* ── 5: what the two pages say ───────────────────────────────────────── */
const NEVER = ["65 dBA", "75 dBA", "3,175", "3175 kg", "AMC 27.65", "CS-23", "Part 23", "Compliance", "compliant", " score:", "ALL PASS", "AC 21-17-4"];
function pageFindings(V, d) {
  const out = [], bad = (s) => out.push(`${d.name}: ${s}`);
  for (const imp of [false, true]) {
    const U = V.makeUnits(imp);
    const html = renderToStaticMarkup(React.createElement(V.CertificationTab, { SR: d.SR, U, params: d.p })), t = text(html);
    for (const w of NEVER) if (t.includes(w)) bad(`the tab says "${w}"`);
    if (/\b(PASS|FAIL)\b/.test(t)) bad("the tab has a PASS or a FAIL");
    if (/\d+ ?% (complete|of)/i.test(t)) bad("the tab has a score");
    if (/NaN|undefined|Infinity/.test(html)) bad("a bad number on the tab");
    const rows = (html.match(/class="cert-row"/g) || []).length, v = V.CV.certificationView(d.p, d.SR, U);
    if (rows !== v.easa.rows.length + v.faa.rows.length + v.operating.rows.length + v.own.length) bad(`${rows} rows drawn`);
    if (t.includes("did not converge") !== !closedOf(d)) bad("the non-convergence notice");
    if (t.includes("SC-VTOL-02 does not govern this design") !== !easaIn(d)) bad("the SC-VTOL-02 scope sentence");
    if (t.includes("appendix A does not govern this design") !== !faaIn(d)) bad("the appendix A scope sentence");
    if (imp) {
      if (/\d m\/s/.test(t) || /dBA at 150 m/.test(t)) bad("an SI length or speed in imperial");
      if (!t.includes(`dBA at ${U.len(150)} ft`) || !t.includes(`min at ${U.speed(d.SR.reserveSpeedMS)} ${U.speedU}`)) bad("the imperial tab lacks a converted value");
    }
    for (const w of V.CV.NOT_COVERED) if (!t.includes(w)) bad(`"${w}" is not listed as not covered`);
  }
  /* the tracker */
  const h = renderToStaticMarkup(React.createElement(V.RegTrackerPanel, { params: d.p, SR: d.SR, SC: V.SC })), t = text(h);
  for (const w of NEVER) if (w !== "3175 kg" && t.includes(w)) bad(`the tracker says "${w}"`);
  if (/\b(PASS|FAIL)\b/.test(t)) bad("the tracker has a PASS or a FAIL");
  if (/NaN|undefined|Infinity/.test(h)) bad("a bad number on the tracker");
  const cells = [...h.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => text(c[1]).trim())).filter((c) => c.length === 6);
  if (!easaIn(d)) { if (cells.length) bad(`${cells.length} rows on the tracker of a design outside the document`); if (!t.includes("DOES NOT APPLY")) bad("the tracker does not say the document does not apply"); return out; }
  const nc = !closedOf(d), G = d.SR.certClimbGradientPct;
  const want = [
    ["VTOL.2200", "Positive limit load factor", d.SR.nLimit, nc ? "design not converged" : "by construction"],
    ["VTOL.2200", "Negative limit load factor", d.SR.nLimitNeg, nc ? "design not converged" : "by construction"],
    ["VTOL.2120", "Climb gradient", G, !d.wing ? "not evaluated" : nc ? "design not converged" : G >= 2.5 ? "met at the design point" : "not met at the design point"],
    ["VTOL.2005", "Maximum certificated take-off mass", d.SR.MTOW, nc ? "design not converged" : "in scope"],
  ];
  if (cells.length !== want.length) bad(`${cells.length} rows on the tracker`);
  want.forEach(([id, name, val, word], i) => {
    const c = cells[i] ?? [], shown = Number.isFinite(val) ? String(+val.toFixed(2)) : "—";
    if (c[0] !== id || c[1] !== name || c[3] !== shown || c[4] !== word) bad(`tracker row ${i}: ${c.slice(0, 5).join(" | ")}, not ${id} | ${name} | ${shown} | ${word}`);
  });
  return out;
}

/* ── 6: the seats ────────────────────────────────────────────────────── */
function seatFindings(V) {
  const out = [], G = V.REG.GATE, sr = { MTOW: 2000 };
  for (const [who, limit, gate] of [
    ["EASA", 9, (n) => V.REG.scVtolApplicability({ ...DEFAULT_PARAMS, nSeats: n }, sr, 60).gates.find((g) => g.name.includes("seating"))],
    ["FAA", 6, (n) => V.REG.faaApplicability({ ...DEFAULT_PARAMS, nSeats: n }, sr).find((g) => g.name.includes("seating"))],
  ]) for (const n of [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 20]) {
    const inside = [0, 1, 2].map((crew) => n - crew <= limit);
    const want = n == null ? G.UNKNOWN : inside.every(Boolean) ? G.IN : inside.some(Boolean) ? G.UNKNOWN : G.OUT, g = gate(n);
    if (g?.state !== want) out.push(`${who}, ${n} seats: ${g?.state}, not ${want}`);
    if (n != null && want === G.UNKNOWN && (g?.fixable || !/crew/.test(g?.note ?? ""))) out.push(`${who}, ${n} seats: the crew seats are not named`);
  }
  for (const [pt, want] of [[undefined, G.IN], ["battery", G.IN], ["turboelectric", G.OUT]]) {
    const g = V.REG.faaApplicability({ ...DEFAULT_PARAMS, powertrain: pt }, sr).find((x) => /5\.2/.test(x.para));
    if (g?.state !== want || !new RegExp(want === G.OUT ? "turbo-electric" : "battery-electric").test(g?.shown)) out.push(`§5.2 with powertrain ${pt}: ${g?.state} ${g?.shown}`);
  }
  const rules = Object.values(V.REG.REG_DB).flatMap((g) => g.rules);
  if (rules.some((r) => r.basis !== "regulation")) out.push("a tool rule in the table of regulation rows");
  return out;
}
/* App.jsx cannot be rendered here: its seat note must come from the same function */
function appFindings() {
  const a = readFileSync(join(ROOT, "src/App.jsx"), "utf8"), out = [];
  if (!/passengerSeatState\(Number\(raw\),lim\)/.test(a)) out.push("App.jsx does not take the seat note from passengerSeatState");
  if (/Number\(raw\)>(9|6)/.test(a)) out.push("App.jsx compares the total seats with a passenger limit");
  if (!a.includes("note={reserveTimeNote(SR)}")) out.push("the Reserve Time slider does not take its note from reserveTimeNote");
  return out;
}

/* ── 7: the reserve note and the reserve texts (CHG-043) ──────────────────
   The Reserve Time slider's note is the Certification tab's: the reserve at
   cruise power, and the rules' minutes at normal cruising speed. */
function reserveNoteFindings(V, d) {
  const out = [], n = V.CV.reserveTimeNote(d.SR), atCr = d.SR.Eres / d.SR.Pcr * 60;
  const want = [`VFR ${RESERVES[0][2]} if the AFM shows a vertical landing possible along the whole route`,
    `else ${RESERVES[1][2]} day / ${RESERVES[2][2]} night`, `IFR ${RESERVES[3][2]} or ${RESERVES[4][2]}`,
    "FAA 194.302, at normal cruising speed", "EASA: no number"];
  for (const w of want) if (!n.includes(w)) out.push(`${d.name}: the reserve note lacks "${w}": ${n}`);
  if (closedOf(d) ? !n.startsWith(`= ${atCr.toFixed(1)} min at cruise power · `) : n.includes("min at cruise power"))
    out.push(`${d.name}: the reserve note gives "${n.slice(0, 40)}", the engine ${atCr.toFixed(1)} min at cruise power${closedOf(d) ? "" : " on a run that did not close"}`);
  return out;
}
/* What the five rows are transcribed from: 194.302's rows (l) and (q), kept in
   the repository, and 91.151 and 91.167 in the corpus when it is beside it. */
function sourceFindings() {
  const out = [], flat = (s) => s.replace(/\s+/g, " ");
  const t = flat(readFileSync(join(ROOT, "AUDIT/data/14CFR-194.302-reserve-rows.txt"), "utf8"));
  for (const w of ["along the entire route of flight may use the VFR fuel requirements outlined in § 91.151(b)",
    "Powered-lift unable to meet the requirements of paragraph (l)(1) of this section must use the rule requirements outlined in § 91.151(a)",
    "apply to powered-lift authorized to conduct copter procedures and that have the performance capability for the entire flight to conduct a landing in the vertical-lift flight mode",
    "may use the helicopter provisions under § 91.167(a)(3)", "must use the 45-minute fuel requirement outlined in § 91.167(a)(3)",
    "Amdt. 194-1, 89 FR 92489, Nov. 21, 2024"])
    if (!t.includes(w)) out.push(`194.302 text lacks: ${w}`);
  const C = join(ROOT, "..", "eVTOL_Sizing_Research", "datasets", "mission-methods", "extracted");
  try {
    const a = flat(readFileSync(join(C, "regs__14CFR_91.151.txt"), "utf8")), b = flat(readFileSync(join(C, "regs__14CFR_91.167.txt"), "utf8"));
    for (const w of ["assuming normal cruising speed— (1) During the day, to fly after that for at least 30 minutes", "(2) At night, to fly after that for at least 45 minutes",
      "rotorcraft under VFR conditions", "assuming normal cruising speed, to fly after that for at least 20 minutes"]) if (!a.includes(w)) out.push(`91.151 lacks: ${w}`);
    if (!b.includes("Fly after that for 45 minutes at normal cruising speed or, for helicopters, fly after that for 30 minutes at normal cruising speed")) out.push("91.167(a)(3) lacks its 45 and 30 minutes");
  } catch { console.log("  NOTE  the corpus is not beside the repository: 91.151 and 91.167 not read here"); }
  return out;
}
/* No text repeats the old reading: a flat 20/30, a proposal the record never read, a date it never checked. */
function textFindings() {
  const out = [], files = [], walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(m?js|jsx)$/.test(e.name)) files.push(p); } };
  walk(join(ROOT, "src")); walk(join(ROOT, "validation"));
  const BAD = [/SFAR[^"\n]{0,40}\b20 min(utes)?\b[^"\n]{0,30}\bVFR/, /SFAR[^"\n]{0,30}VFR minimum/, /powered-lift SFAR/, /reduced from (the )?30\/45/, /2023 proposal/, /operations(\/training)? final A/];
  for (const f of files.filter((x) => !x.endsWith("certification-view.mjs"))) readFileSync(f, "utf8").split(/\r?\n/).forEach((l, i) => { if (BAD.some((r) => r.test(l))) out.push(`${f.slice(ROOT.length + 1).replace(/\\/g, "/")}:${i + 1}`); });
  const readme = readFileSync(join(ROOT, "README.md"), "utf8").replace(/\s+/g, " ");
  if (BAD.some((r) => r.test(readme))) out.push("README.md");
  return out;
}

const everything = (V) => [...noiseFindings(V), ...seatFindings(V), ...DESIGNS.flatMap((d) => [...rowFindings(V, d), ...pageFindings(V, d), ...reserveNoteFindings(V, d)])];

const V0 = await load();
{
  let x = noiseFindings(V0); check(!x.length, "the noise limits are the document's, at fourteen masses, its slope and both ends", x.slice(0, 3).join(" | "));
  x = seatFindings(V0); check(!x.length, "seat limits: in, out or undecided for every possible number of crew seats; the powertrain gate", x.slice(0, 3).join(" | "));
  x = appFindings(); check(!x.length, "the seat input's and the reserve slider's notes come from the same functions as the tab", x.join(" | "));
  x = DESIGNS.flatMap((d) => reserveNoteFindings(V0, d)); check(!x.length, "the reserve note: the reserve at cruise power and the rules' minutes at normal cruising speed, on every design", x.slice(0, 3).join(" | "));
  x = sourceFindings(); check(!x.length, "the five reserve rows are what 194.302's rows (l) and (q), 91.151 and 91.167 say", x.slice(0, 3).join(" | "));
  x = textFindings(); check(!x.length, "no source says the SFAR sets a flat 20 min VFR, or cites a proposal or date the record never read", x.slice(0, 6).join(", "));
  for (const d of DESIGNS) {
    x = rowFindings(V0, d); check(!x.length, `${d.name}: every row's value is the engine's and every status the verdict worked out here`, x.slice(0, 4).join(" | "));
    x = pageFindings(V0, d); check(!x.length, `${d.name}: the two pages`, x.slice(0, 4).join(" | "));
  }
}
/* the sample has each kind of case, or a check above compared nothing */
{
  const V = (d) => V0.CV.certificationView(d.p, d.SR, V0.makeUnits(false));
  const st = new Set(DESIGNS.flatMap((d) => { const v = V(d); return [...v.easa.rows, ...v.operating.rows].map((r) => r.status); }));
  for (const s of ["met", "not met", "met at the design point", "not met at the design point", "by construction", "not evaluated", "design not converged", "document does not apply"])
    check(st.has(s), `the designs reach the status "${s}"`);
  const own = new Set(DESIGNS.flatMap((d) => V(d).own.map((r) => r.verdict)));
  for (const s of ["met", "not met", "met (advisory)", "not met (advisory)", "by construction", "not applicable"]) check(own.has(s), `the designs reach an own check that is "${s}"`);
}

/* ── mutants ─────────────────────────────────────────────────────────── */
const CVF = "src/lib/certification-view.js", WORDS = "src/lib/check-words.js", NLF = "src/lib/noise-limits.js", REGF = "src/lib/regdb.js", PAN = "src/panels/RegTrackerPanel.jsx", TAB = "src/tabs/CertificationTab.jsx";
const MUTANTS = [
  ["the reserve in minutes as flown, not at cruise power", CVF, "(SR.Eres / SR.Pcr) * 60", "SR.tres / 60"],
  ["every climb gradient met", CVF, "SR?.certClimbPass === true ? STATUS.MET_POINT", "SR?.certClimbPass != null ? STATUS.MET_POINT"],
  ["a wingless gradient called not met", CVF, "SR?.certClimbPass === false ? STATUS.NOT_MET_POINT", "!SR?.certClimbPass ? STATUS.NOT_MET_POINT"],
  ["verdicts from a document that does not apply", CVF, "!applies ? { ...r, status: STATUS.WITHDRAWN }", "false ? { ...r, status: STATUS.WITHDRAWN }"],
  ["verdicts on a design that did not converge", CVF, "!closed ? { ...r, status: STATUS.NOT_CONVERGED }", "false ? { ...r, status: STATUS.NOT_CONVERGED }"],
  ["a diverged design taken as closed", CVF, "SR?.r2Converged !== false && !SR?.r2Diverged", "SR?.r2Converged !== false"],
  ["gust loads of a wingless aircraft said to be covered", CVF, "status: winged ? STATUS.CONSTRUCTION : STATUS.NOT_EVALUATED", "status: STATUS.CONSTRUCTION"],
  ["a floor shown as a requirement met", CVF, 'title: "Positive limit manoeuvring load factor", status: STATUS.CONSTRUCTION', 'title: "Positive limit manoeuvring load factor", status: STATUS.MET'],
  ["the ultimate factor 1.4", CVF, "const FS = ULTIMATE_FACTOR_OF_SAFETY;", "const FS = 1.4;", (V) => DESIGNS.slice(0, 1).flatMap((d) => { const r = V.CV.certificationView(d.p, d.SR, V.makeUnits(false)).easa.rows.find((x) => x.para === "VTOL.2230(a)(2)"); return r.says.includes("1.5") ? [] : [r.says]; })],
  ["a static margin printed without a wing", CVF, 'Number.isFinite(SR?.SM_vt) ? `static margin ${smText(SR.SM_vt, 1, " % MAC")}`', 'true ? `static margin ${((SR.SM_vt ?? 0) * 100).toFixed(1)} % MAC`'],
  ["own checks all met", WORDS, ': c.ok ? "met" : "not met";', ': "met";'],
  ["advisories shown as requirements", WORDS, '(c.ok ? "met (advisory)" : "not met (advisory)")', '(c.ok ? "met" : "not met")'],
  ["the tab's own words, not the report's", CVF, "STATUS.CONSTRUCTION : checkWord(c) };", 'STATUS.CONSTRUCTION : c.kind === "advisory" ? `advisory, ${c.ok ? "met" : "not met"}` : c.ok ? "met" : "not met" };'],
  ["a quantity set from the rule shown as met", CVF, "constructed && c.ok ? STATUS.CONSTRUCTION : ", ""],
  ["checks of a wingless layout left out", CVF, "if (n) return {", "if (false) return {"],
  ["a check that does not apply shown as met", WORDS, '/^not applicable/.test(String(c?.val ?? ""))', "false"],
  ["a check that does not apply shown with its prefix", CVF, 'if (/^not applicable/.test(String(c.val)))', "if (false)"],
  ["true airspeed for equivalent", CVF, "V * Math.sqrt(rho / rho0)", "V"],
  ["the Basic wording on Enhanced", CVF, 'says: enhanced ? "Enhanced, (a)', 'says: !enhanced ? "Enhanced, (a)'],
  ["the tilting rotors not named", CVF, "capabilitiesFor(p?.configType, p?.nPropHover).rotorsTilt === true", "false"],
  ["the hover distance in metres whatever the units", CVF, "const at = (m) => (U ? `${U.len(m)} ${U.lenU}` : `${m} m`);", "const at = (m) => `${m} m`;"],
  ["the reserve speed in m/s whatever the units", CVF, "U ? `${U.speed(SR?.reserveSpeedMS)} ${U.speedU}` :", "false ? \"\" :"],
  ["the 45 min rule at 30", CVF, 'under: "91.167(a)(3)", min: 45', 'under: "91.167(a)(3)", min: 30'],
  ["the reserve note's minutes as flown", CVF, "closedRun(SR) ? reserveMinutesAtCruise(SR) : null", "closedRun(SR) ? SR.tres / 60 : null"],
  ["the reserve note without the rules' speed", CVF, "194.302, at normal cruising speed: ", "194.302: "],
  ["the reserve note with a number on a run that did not close", CVF, "SR && closedRun(SR) ? reserveMinutesAtCruise", "SR ? reserveMinutesAtCruise"],
  ["4 EPNdB a halving", NLF, "EPTS_SLOPE = 9.9673", "EPTS_SLOPE = 13.2877"],
  ["no floor below 788 kg", NLF, "M <= EPTS_MASS_T.low ? l.floor", "false ? l.floor"],
  ["the overflight and approach limits exchanged", NLF, "at1t: 85.0314", "at1t: 90.0314"],
  ["all seats counted as passenger seats", REGF, "seats <= limit + MAX_CREW_SEATS ?", "false ?"],
  ["the crew seats never decide", REGF, "return seats <= limit ? GATE.IN", "return seats <= limit + 2 ? GATE.IN"],
  ["appendix A on a turbo-electric aircraft", REGF, 'state: p?.powertrain === "turboelectric" ? GATE.OUT : GATE.IN,', "state: GATE.IN,"],
  ["tracker: a floor shown as met", PAN, "if (rule.constructed) return", "if (false) return"],
  ["tracker: scope shown as met", PAN, "if (rule.scope) return", "if (false) return"],
  ["tracker: a wingless gradient shown", PAN, "return sr?.certClimbGradientPct ?? null;", "return sr?.certClimbGradientPct ?? 0;"],
  ["tracker: verdicts on a design that did not converge", PAN, "if (sr.r2Converged === false || sr.r2Diverged) return", "if (false) return"],
  ["tracker: rows of a document that does not apply", PAN, "{scope.easa.applies && Object.entries(regData)", "{Object.entries(regData)"],
  ["tracker: the rows folded away", PAN, "          {expanded[regName] !== false && (", "          {expanded[regName] && ("],
  ["the tab: the operating rules not drawn", TAB, "{rows(v.operating.rows)}", ""],
  ["the tab: no notice of a run that did not converge", TAB, "{!v.closed && (", "{false && ("],
  ["the tab: a design outside the document told it is inside", TAB, "const verdict = !applies ?", "const verdict = false ?"],
];
for (const [name, file, from, to, own] of MUTANTS) {
  let found = null, why = "nothing failed";
  try { const V = await load([{ file, from, to }]); found = own ? own(V) : everything(V); } catch (e) { why = `the mutant did not run: ${String(e.message).slice(0, 160)}`; found = null; }
  check(found && found.length > 0, `mutant caught: ${name}`, found && found.length ? found[0].slice(0, 170) : why);
}
rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
console.log(fails.length ? "CERTIFICATION VIEW GATE FAILED" : "CERTIFICATION VIEW GATE PASSED");
process.exit(fails.length ? 1 : 0);
