/* =====================================================================
   PILOT TRAINING GATE  (npm run test:pilot)
   =====================================================================
   The Aircraft Sizer's Learn / Pilot training modules (1: angle of
   attack to V-n; 2: weight and the stall speed), checked on five axes:
     1. PHYSICS       the relations the lessons teach, at known points,
                      and the refusals: NaN, Infinity, negatives and a
                      bank near 90° return null, never plausible nonsense.
     2. TRACEABILITY  every section and question cites sources; every
                      cited unit exists in the DURABLE map
                      docs/pilot-training/source-map.json with the same
                      document, chapter, section and pages; every cited
                      PDF page falls inside its unit.
     3. ANSWERS       every numeric answer recomputed here from first
                      principles; no printed handbook number listed as an
                      erratum is used as an answer.
     4. CONTEXT       the training-context adapter exposes only the
                      approved values, refuses unconverged or non-finite
                      results, withholds the limit load factor above
                      4,000 lb, and never offers a clean CLmax.
     5. RENDER        the tab, every lesson section, the check and the
                      sources view render server-side for every type and
                      both jobs with no NaN/undefined/Infinity, carry the
                      disclaimer, and make no approval claim; the module
                      stores progress only under its versioned key and
                      reaches no network.
     7. FLIGHT SHEET  the 3D practice view: its state equals physics.js
                      at every point of a grid, the animated path is a
                      circle of the computed radius flown at the computed
                      rate (and turns the right way), the procedures stall
                      where they predict, the scene computes nothing of
                      its own, and the shell renders cleanly server-side.
   Runs in `npm test` since 2026-11-27, by the holder's choice, as the
   aircraft gates do; `npm run test:pilot` runs it alone.
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const near = (a, b, tol = 1e-3) => typeof a === "number" && Math.abs(a - b) <= tol;
const ROOT = process.cwd();
const PT = join(ROOT, "src/classes/aircraft/pilot-training");

console.log("PILOT TRAINING GATE");
console.log("=".repeat(72));

const P = await import(pathToFileURL(join(PT, "physics.js")).href);
const C = await import(pathToFileURL(join(PT, "training-context.js")).href);
const SRC = await import(pathToFileURL(join(PT, "sources.js")).href);
const ER = await import(pathToFileURL(join(PT, "errata.js")).href);
const PR = await import(pathToFileURL(join(PT, "progress.js")).href);
const M = await import(pathToFileURL(join(PT, "modules/aoa-stall/module.js")).href);
const M2 = await import(pathToFileURL(join(PT, "modules/weight-stall/module.js")).href);
const COURSE = await import(pathToFileURL(join(PT, "course.js")).href);
const MODS = [M, M2];
const FS = await import(pathToFileURL(join(PT, "flight-sheet/model.js")).href);
/* CHG-056: a quotation reads as printed, with the page's units in brackets; the server render below is the SI page. */
const UNITS = await import(pathToFileURL(join(ROOT, "src/lib/units.js")).href);
const E = await import(pathToFileURL(join(ROOT, "src/classes/aircraft/engine.js")).href);

/* ── 1. PHYSICS ─────────────────────────────────────────────────────── */
console.log("\n1. Physics");
check("n = 1/cos φ: 0° → 1.000, 45° → 1.414, 60° → 2.000",
  near(P.loadFactorFromBank(0), 1) && near(P.loadFactorFromBank(45), Math.SQRT2) && near(P.loadFactorFromBank(60), 2, 1e-9),
  [0, 45, 60].map((b) => P.loadFactorFromBank(b).toFixed(4)).join(", "));
check("n at 30° and 80° match the handbook table (1.155, 5.76)", near(P.loadFactorFromBank(30), 1.1547) && near(P.loadFactorFromBank(80), 5.7588));
check("bankForLoadFactor inverts it: 2 g → 60°, 3 g → 70.53°", near(P.bankForLoadFactor(2), 60, 1e-9) && near(P.bankForLoadFactor(3), 70.5288));
check("Vs √n: n = 1 → Vs, n = 2 → 1.414 Vs", near(P.acceleratedStallSpeed(50, 1), 50) && near(P.acceleratedStallSpeed(50, 2), 70.7107));
check("stall boundary n = (V/Vs)²: 1 → 1, 2 → 4; VA/Vs at 3.8 g = 1.949",
  P.stallBoundaryLoadFactor(1) === 1 && P.stallBoundaryLoadFactor(2) === 4 && near(P.manoeuvringSpeedRatio(3.8), 1.9494));
check("V-n regions: (1.5, 1) normal, (1.0, 2) stall, (2.5, 4.5) structural at 3.8 g",
  P.vnRegion(1.5, 1, 3.8) === "normal" && P.vnRegion(1, 2, 3.8) === "stall" && P.vnRegion(2.5, 4.5, 3.8) === "structural");
{
  /* lift at 100 kt, 174 ft², CL 1, sea level, by hand in SI then converted */
  const vMs = 100 * 1852 / 3600, sM2 = 174 * 0.09290304, LN = 0.5 * 1.225 * vMs * vMs * sM2;
  const lb = P.liftLbf({ rhoSlug: P.RHO_SL_SLUG, speedKt: 100, areaFt2: 174, cl: 1 });
  check("unit handling: imperial lift equals the SI computation", near(lb * P.LBF_TO_N, LN, 0.05), `${lb.toFixed(2)} lbf vs ${(LN / P.LBF_TO_N).toFixed(2)}`);
  check("ρ0 = 0.0023769 slug/ft³; 1 kt = 1.68781 ft/s", near(P.RHO_SL_SLUG, 0.0023769, 1e-7) && near(P.KT_TO_FPS, 1.687810, 1e-6));
  check("doubling speed at the same CL quadruples lift",
    near(P.liftLbf({ rhoSlug: P.RHO_SL_SLUG, speedKt: 200, areaFt2: 174, cl: 1 }) / lb, 4, 1e-12));
  check("requiredCl inverts liftLbf", near(P.requiredCl({ weightLb: lb, rhoSlug: P.RHO_SL_SLUG, speedKt: 100, areaFt2: 174 }), 1, 1e-12));
}
{
  const bad = [NaN, Infinity, -Infinity, -1, 89.99, 90, 81, "45", null, undefined];
  check("loadFactorFromBank refuses NaN, ±Infinity, negative, ≥ 81°, strings, null",
    bad.every((b) => P.loadFactorFromBank(b) === null), bad.map((b) => `${String(b)}→${P.loadFactorFromBank(b)}`).join(" "));
  check("stall functions refuse n ≤ 0, NaN, Infinity and a non-positive or absurd Vs",
    [0, -1, NaN, Infinity, 11].every((n) => P.stallSpeedRatio(n) === null)
    && [0, -40, NaN, Infinity, 1e6].every((v) => P.acceleratedStallSpeed(v, 2) === null));
  check("lift and CL refuse negative or zero area, density, speed and NaN",
    P.liftLbf({ rhoSlug: P.RHO_SL_SLUG, speedKt: 100, areaFt2: 0, cl: 1 }) === null
    && P.liftLbf({ rhoSlug: -1, speedKt: 100, areaFt2: 174, cl: 1 }) === null
    && P.requiredCl({ weightLb: 2500, rhoSlug: P.RHO_SL_SLUG, speedKt: 0, areaFt2: 174 }) === null
    && P.requiredCl({ weightLb: NaN, rhoSlug: P.RHO_SL_SLUG, speedKt: 60, areaFt2: 174 }) === null);
  check("V-n helpers refuse a limit below 1 g and non-finite points",
    P.manoeuvringSpeedRatio(0.5) === null && P.vnRegion(NaN, 1, 3.8) === null && P.vnRegion(1, 1, NaN) === null);
  check("illustrative CL peaks at the critical angle and falls after it",
    near(P.illustrativeCl(P.ILLUSTRATIVE_CRITICAL_AOA_DEG), 1.5) && P.illustrativeCl(22) < 1.5 && P.illustrativeCl(10) < 1.5 && P.illustrativeCl(40) === null);
}
{
  /* Vs = √(2W/(ρ S CLmax)) by hand in SI: 2,400 lb, 174 ft², CLmax 1.6 */
  const W = 2400 * 0.45359237 * 9.80665, Sm = 174 * 0.09290304, vsMs = Math.sqrt(2 * W / (1.225 * Sm * 1.6));
  const vs = P.stallSpeedFromWing({ weightLb: 2400, rhoSlug: P.RHO_SL_SLUG, areaFt2: 174, clMax: 1.6 });
  check("stall speed from the wing equals the SI computation", near(vs, vsMs * 3600 / 1852, 0.01), `${vs.toFixed(3)} kt vs ${(vsMs * 3600 / 1852).toFixed(3)}`);
  check("stallSpeedFromWing is the exact inverse of requiredCl (CL needed at Vs is CLmax)",
    near(P.requiredCl({ weightLb: 2400, rhoSlug: P.RHO_SL_SLUG, speedKt: vs, areaFt2: 174 }), 1.6, 1e-12));
  check("Vs ∝ √W: 50 kt at 2,400 lb → 45.64 kt at 2,000 lb; 4× the weight → 2× the speed; same weight → same speed",
    near(P.stallSpeedAtWeight(50, 2400, 2000), 45.644, 1e-3) && near(P.stallSpeedAtWeight(50, 1000, 4000), 100, 1e-12) && P.stallSpeedAtWeight(48, 2605, 2605) === 48);
  check("weight functions refuse zero, negative, NaN, Infinity and a weight ratio above 4",
    [0, -1, NaN, Infinity].every((w) => P.stallSpeedAtWeight(50, 2400, w) === null && P.stallSpeedAtWeight(50, w, 2400) === null && P.stallSpeedFromWing({ weightLb: w, rhoSlug: P.RHO_SL_SLUG, areaFt2: 174, clMax: 1.6 }) === null)
    && P.stallSpeedAtWeight(50, 1000, 4001) === null && P.stallSpeedAtWeight(NaN, 1000, 1000) === null
    && P.stallSpeedFromWing({ weightLb: 2400, rhoSlug: P.RHO_SL_SLUG, areaFt2: 174, clMax: 0 }) === null);
  check("avgas is 6 lb per US gallon (PHAK 10-2)", P.AVGAS_LB_PER_GAL === 6);
}

{
  /* Turn radius and rate (PHAK 5-38 to 5-39), by hand from standard gravity
     and the knot definition: R = V²/(g tan φ), ω = g tan φ / V. */
  const g = 9.80665 / 0.3048, kt = 1852 / 0.3048 / 3600;
  const R = (v, b) => (v * kt) ** 2 / (g * Math.tan(b * Math.PI / 180));
  const w = (v, b) => g * Math.tan(b * Math.PI / 180) / (v * kt) * 180 / Math.PI;
  const pts = [[120, 30], [240, 30], [90, 45], [60, 15], [100, 60], [48, 5]];
  check("turn radius and rate equal the hand computation from g and the knot definition at six points",
    pts.every(([v, b]) => near(P.turnRadiusFt(v, b), R(v, b), 1e-6 * R(v, b)) && near(P.turnRateDegPerSec(v, b), w(v, b), 1e-9)),
    pts.map(([v, b]) => `${v} kt ${b}°: ${P.turnRadiusFt(v, b).toFixed(0)} ft`).join(", "));
  check("PHAK 5-39 worked example: 120 kt, 30° → 2,208 ft and 5.25 °/s (printed 2,215 ft: constants rounded, erratum PHAK-5-39-a)",
    near(P.turnRadiusFt(120, 30), 2208.3, 0.1) && near(P.turnRateDegPerSec(120, 30), 5.2549, 1e-4)
    && Math.abs(P.turnRadiusFt(120, 30) / 2215 - 1) < 0.004, `${P.turnRadiusFt(120, 30).toFixed(1)} ft, ${P.turnRateDegPerSec(120, 30).toFixed(4)} °/s`);
  check("PHAK 5-39: at 240 kt the radius is 4× and the rate half (8,833 ft, 2.63 °/s; printed 8,861 ft); 49.1° of bank restores 5.25 °/s",
    near(P.turnRadiusFt(240, 30) / P.turnRadiusFt(120, 30), 4, 1e-12) && near(P.turnRateDegPerSec(240, 30) * 2, P.turnRateDegPerSec(120, 30), 1e-12)
    && near(P.turnRateDegPerSec(240, 49.08), 5.25, 0.01));
  check("the handbook's rounded constants are recovered: V²/R tan φ = 11.294, ROT·V / tan φ = 1,092.2 (PHAK prints 11.26 and 1,091)",
    near(120 ** 2 / (P.turnRadiusFt(120, 30) * Math.tan(Math.PI / 6)), 11.2943, 1e-4) && near(P.turnRateDegPerSec(120, 30) * 120 / Math.tan(Math.PI / 6), 1092.207, 1e-3));
  check("g in the turn relations is the engine's G0 (imported, not a second copy)", near(P.G_FPS2 * 0.3048, 9.80665, 1e-12));
  check("turn functions refuse: wings level has no radius and a zero rate; zero, negative, NaN, Infinity speed and bank past 80° return null",
    P.turnRadiusFt(100, 0) === null && P.turnRateDegPerSec(100, 0) === 0
    && [0, -50, NaN, Infinity, 401].every((v) => P.turnRadiusFt(v, 30) === null && P.turnRateDegPerSec(v, 30) === null)
    && [85, -5, NaN].every((b) => P.turnRadiusFt(100, b) === null && P.turnRateDegPerSec(100, b) === null));
  const e = ER.erratumById("PHAK-5-39-a");
  check("erratum PHAK-5-39-a states the printed and the independent values, and the latter match physics.js",
    !!e && /2,215/.test(e.printedStatement) && /8,861/.test(e.printedStatement) && /2,208/.test(e.independent) && /8,833/.test(e.independent)
    && Math.round(P.turnRadiusFt(120, 30)) === 2208 && Math.round(P.turnRadiusFt(240, 30)) === 8833 && e.unit === "PHAK-5-16");
}

/* ── 2. TRACEABILITY ────────────────────────────────────────────────── */
console.log("\n2. Traceability to the durable source map");
const MAP = JSON.parse(readFileSync(join(ROOT, "docs/pilot-training/source-map.json"), "utf8"));
const byId = new Map(MAP.units.map((u) => [u.source_id, u]));
{
  const drift = Object.entries(SRC.SOURCE_UNITS).filter(([id, u]) => {
    const m = byId.get(id);
    return !m || m.document !== u.document || m.chapter !== u.chapter || m.section !== u.section
      || m.pdf_pages[0] !== u.pdfPages[0] || m.pdf_pages[1] !== u.pdfPages[1] || m.printed_pages !== u.printedPages;
  });
  check(`every curated unit (${Object.keys(SRC.SOURCE_UNITS).length}) matches source-map.json field for field`, drift.length === 0, drift.map(([id]) => id).join(", "));
  check("document identities match the map's source list",
    Object.entries(SRC.DOCUMENTS).every(([k, d]) => MAP.sources[k]?.id === d.id && MAP.sources[k]?.year === d.year && MAP.sources[k]?.title === d.title));
  const cites = [...MODS.flatMap((m) => [...m.SECTIONS.map((s) => [`${m.MODULE_ID}/${s.id}`, s.refs]), ...m.QUESTIONS.map((q) => [`${m.MODULE_ID}/${q.id}`, q.refs])]),
    ["flight-sheet", FS.SHEET_REFS]];
  const nS = MODS.reduce((a, m) => a + m.SECTIONS.length, 0), nQ = MODS.reduce((a, m) => a + m.QUESTIONS.length, 0);
  check(`every section (${nS}) and question (${nQ}) in ${MODS.length} modules cites at least one source`, cites.every(([, r]) => Array.isArray(r) && r.length > 0));
  const missing = cites.flatMap(([id, r]) => r.filter((x) => !byId.has(x.unit) || !SRC.SOURCE_UNITS[x.unit]).map((x) => `${id}:${x.unit}`));
  check("every cited sourceUnitId exists in the durable map and in the curated subset", missing.length === 0, missing.join(", "));
  const inRange = (ref) => { const u = byId.get(ref.unit); const ps = [ref.pdf].flat(); return ps.every((p) => p >= u.pdf_pages[0] && p <= u.pdf_pages[1]); };
  const outside = cites.flatMap(([id, r]) => r.filter((x) => byId.has(x.unit) && !inRange(x)).map((x) => `${id}:${x.unit}@${x.pdf}`));
  check("every cited PDF page lies inside its unit's page range", outside.length === 0, outside.join(", "));
  const pdfFolio = (ref) => { const u = byId.get(ref.unit); const off = Number(u.printed_pages.split(" ")[0].split("-")[1]) - u.pdf_pages[0];
    return [ref.pdf].flat().every((p, i) => String(ref.printed).split(" to ")[i]?.split("-")[1] == p + off); };
  const folio = cites.flatMap(([id, r]) => r.filter((x) => byId.has(x.unit) && !pdfFolio(x)).map((x) => `${id}:${x.unit} ${x.printed}/${x.pdf}`));
  check("every cited printed folio agrees with its PDF page (unit offset)", folio.length === 0, folio.join(", "));
  check("every curated unit is cited somewhere (no dead entries)", Object.keys(SRC.SOURCE_UNITS).every((id) => cites.some(([, r]) => r.some((x) => x.unit === id))));
  check("describeCitation resolves every reference and refuses an unknown one",
    cites.every(([, r]) => r.every((x) => SRC.describeCitation(x))) && SRC.describeCitation({ unit: "PHAK-99-99" }) === null);
  const errOk = ER.ERRATA.every((e) => byId.has(e.unit) && e.pdf >= byId.get(e.unit).pdf_pages[0] && e.pdf <= byId.get(e.unit).pdf_pages[1]
    && ["document", "printed", "printedStatement", "independent", "reason", "impact", "sourceNote"].every((k) => typeof e[k] === "string" && e[k].length >= 3));
  check(`errata registry (${ER.ERRATA.length}): document, page, unit, statement, independent result, reason, impact all present and in range`, errOk);
}

/* ── 3. ANSWERS ─────────────────────────────────────────────────────── */
console.log("\n3. Knowledge-check answers, computed independently");
{
  const expected = { "q-n-45": 1 / Math.cos(Math.PI / 4), "q-vs-60": 50 * Math.sqrt(1 / Math.cos(Math.PI / 3)), "q-va-ratio": Math.sqrt(3.8) };
  const numeric = M.QUESTIONS.filter((q) => q.kind === "numeric");
  check("every numeric answer equals an independent recomputation",
    numeric.every((q) => q.id in expected && near(q.answer, expected[q.id], 1e-9)), numeric.map((q) => `${q.id}=${q.answer.toFixed(4)}`).join(", "));
  check("numeric tolerances are tighter than the nearest wrong rounding (< 3 % of the answer)", numeric.every((q) => q.tolerance > 0 && q.tolerance / q.answer < 0.03));
  check("every choice question has a valid answer index and distinct options",
    M.QUESTIONS.filter((q) => q.kind === "choice").every((q) => Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length && new Set(q.options).size === q.options.length));
  const printedWrong = [75, 112, 92, 137];
  check("no answer reuses a printed number listed as an erratum (75 kt, 112 kt, 92/137 mph)",
    numeric.every((q) => printedWrong.every((w) => Math.abs(q.answer - w) > q.tolerance)));
  check("the scenario's revealed answers follow the physics (60° → 2.0 g, +41 %)",
    M.SCENARIO.predictions[0].optionBanks[M.SCENARIO.predictions[0].answer] === M.SCENARIO.bankDeg
    && new Set(M.SCENARIO.predictions[0].optionBanks.map((b) => P.loadFactorFromBank(b).toFixed(2))).size === 4
    && /41/.test(M.SCENARIO.predictions[1].options[M.SCENARIO.predictions[1].answer])
    && near(100 * (Math.sqrt(P.loadFactorFromBank(M.SCENARIO.bankDeg)) - 1), 41.42, 0.01));
  check("the worked 45-kt / 3-g example is 77.9 kt, not the printed 75", near(P.acceleratedStallSpeed(45, 3), 77.94, 0.01));
}
{
  /* module 2, recomputed from the lift equation alone */
  const vsAt = (vs, w1, w2) => vs * Math.sqrt(w2 / w1);
  const expected = { "q-vs-lighter": vsAt(50, 2400, 2000), "q-pct-heavier": 100 * (Math.sqrt(1.21) - 1),
                     "q-fuel-burn": vsAt(48, 2400, 2400 - 30 * 6), "q-va-number": vsAt(105, 2550, 2100) };
  const numeric = M2.QUESTIONS.filter((q) => q.kind === "numeric");
  check("module 2: every numeric answer equals an independent recomputation (45.6 kt, 10 %, 46.2 kt, 95 kt)",
    numeric.length === 4 && numeric.every((q) => q.id in expected && near(q.answer, expected[q.id], 1e-9)), numeric.map((q) => `${q.id}=${q.answer.toFixed(3)}`).join(", "));
  check("module 2: tolerances at most 1 unit and under 6 % of the answer; choice answers valid and options distinct",
    numeric.every((q) => q.tolerance > 0 && q.tolerance / q.answer < 0.06 && q.tolerance <= 1)
    && M2.QUESTIONS.filter((q) => q.kind === "choice").every((q) => Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length && new Set(q.options).size === q.options.length));
  check("module 2: the 'proportional' misconception is outside tolerance (50 × 2,000/2,400 = 41.7 kt; 21 %)",
    Math.abs(50 * 2000 / 2400 - expected["q-vs-lighter"]) > 1 && Math.abs(21 - expected["q-pct-heavier"]) > 1);
  const sc = M2.SCENARIO, r = Math.sqrt(sc.weightFraction), turn = r * Math.sqrt(P.loadFactorFromBank(sc.bankDeg));
  const pctIn = (label) => Number((label.match(/(\d+) %/) || [])[1]);
  check("module 2 scenario: the marked answers follow the physics (80 % weight → −11 %, VA lower, 60° turn → +26 %)",
    pctIn(sc.predictions[0].options[sc.predictions[0].answer]) === Math.round(100 * (1 - r))
    && /Lower/.test(sc.predictions[1].options[sc.predictions[1].answer])
    && pctIn(sc.predictions[2].options[sc.predictions[2].answer]) === Math.round(100 * (turn - 1)),
    `−${(100 * (1 - r)).toFixed(2)} %, +${(100 * (turn - 1)).toFixed(2)} %`);
  check("module 2: the AFH 5-13 published-stall-speed assumptions are all four listed", M2.PUBLISHED_ASSUMPTIONS.length === 4
    && /1-g/.test(M2.PUBLISHED_ASSUMPTIONS[0]) && /coordinated/.test(M2.PUBLISHED_ASSUMPTIONS[1]) && /weight/.test(M2.PUBLISHED_ASSUMPTIONS[2]) && /CG/.test(M2.PUBLISHED_ASSUMPTIONS[3]));
}

/* ── 4. TRAINING CONTEXT ────────────────────────────────────────────── */
console.log("\n4. Training-context adapter");
const resultFor = (type, mode) => {
  const t = E.typeOf(type);
  const an = Object.fromEntries(Object.entries(t.analysisInputs).map(([k, v]) => [k, v.value]));
  return E.designAircraft({ type, mode, params: mode === "analyse" ? { ...t.defaults, ...an } : { ...t.defaults } });
};
const APPROVED = ["weightLb", "wingAreaFt2", "wingLoadingPsf", "stallLandingKt", "clMaxLanding", "rhoSeaLevel", "limitLoadFactor"];
{
  for (const mode of ["size", "analyse"]) {
    const r = resultFor("trainer", mode);
    const tc = C.getTrainingAircraftContext({ type: "trainer", mode, result: r });
    const keys = Object.keys(tc.values);
    check(`trainer ${mode}: available, only approved values, all positive finite with source, unit, meaning and audit`,
      tc.available && keys.every((k) => APPROVED.includes(k))
      && Object.values(tc.values).every((v) => Number.isFinite(v.value) && v.value > 0 && v.source && typeof v.unit === "string" && v.meaning && v.audit),
      keys.join(", "));
    check(`trainer ${mode}: values trace to the result (gross, area, stall, 3.8 g)`,
      tc.values.weightLb.value === r.raw.grossLb && tc.values.wingAreaFt2.value === r.raw.geometry.wingAreaFt2
      && near(tc.values.stallLandingKt.value, 48, 0.01) && tc.values.limitLoadFactor?.value === 3.8 && tc.values.clMaxLanding.value === r.raw.inputs.clMaxLanding,
      `${tc.values.weightLb.value.toFixed(0)} lb, ${tc.values.wingAreaFt2.value.toFixed(1)} ft², ${tc.values.stallLandingKt.value.toFixed(2)} kt`);
  }
  for (const mode of ["size", "analyse"]) {
    const v = C.getTrainingAircraftContext({ type: "trainer", mode, result: resultFor("trainer", mode) }).values;
    const vs = P.stallSpeedFromWing({ weightLb: v.weightLb.value, rhoSlug: v.rhoSeaLevel.value, areaFt2: v.wingAreaFt2.value, clMax: v.clMaxLanding.value });
    check(`trainer ${mode}: module 2's Vs from W, S and CLmax reproduces the sizer's landing-flap stall speed`, near(vs, v.stallLandingKt.value, 0.05), `${vs.toFixed(3)} vs ${v.stallLandingKt.value.toFixed(3)} kt`);
  }
  const r = resultFor("trainer", "size");
  const keysAll = JSON.stringify(C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: r }).values);
  check("no clean CLmax, flaps-up stall speed, static margin, neutral point, CG, VC/VD or gust value is exposed",
    !/clean|flapsUp|staticMargin|neutralPoint|cgLimit|vcKt|vdKt|nGust/i.test(keysAll.replace(/"source":"[^"]*"|"meaning":"[^"]*"|"audit":"[^"]*"/g, "")));
  const heavy = { ...r, raw: { ...r.raw, grossLb: 5200 } };
  const tcH = C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: heavy });
  check("above 4,000 lb the limit load factor is withheld with a stated reason", tcH.available && !tcH.values.limitLoadFactor && /4,000 lb/.test(tcH.limitNote));
  check("an unconverged result is refused", !C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: { ...r, converged: false } }).available);
  check("negative fuel (F-02's signature) is refused", !C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: { ...r, raw: { ...r.raw, fuelLb: -40 } } }).available);
  check("a non-finite wing area is refused", !C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: { ...r, raw: { ...r.raw, geometry: { ...r.raw.geometry, wingAreaFt2: NaN } } } }).available);
  check("no result, or another type's result, is refused",
    !C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: null }).available
    && !C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: resultFor("bizjet", "size") }).available);
  check("every non-trainer type is unavailable with a reason",
    E.TYPE_IDS.filter((t) => t !== "trainer").every((t) => { const x = C.getTrainingAircraftContext({ type: t, mode: "size", result: resultFor(t, "size") }); return !x.available && x.reason && !Object.keys(x.values).length; }));
  check("the excluded list names clean CLmax and F-121/F-122", C.EXCLUDED_VALUES.some((e) => /clean/i.test(e.name)) && C.EXCLUDED_VALUES.some((e) => /F-121/.test(e.why) && /F-122/.test(e.why)));
}

/* ── 5. PROGRESS ────────────────────────────────────────────────────── */
console.log("\n5. Progress (localStorage, versioned)");
{
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const s = mem();
  let p = PR.loadProgress(s);
  check("an empty store starts a fresh record", p.version === PR.PROGRESS_VERSION && Object.keys(p.modules).length === 0);
  p = PR.markOpened(p, M.MODULE_ID);
  for (const id of M.SECTION_IDS) p = PR.markSection(p, M.MODULE_ID, id);
  p = PR.markLab(p, M.MODULE_ID);
  p = PR.recordAttempt(p, M.MODULE_ID, 4, 7, M.PASS_FRACTION);
  p = PR.recordAttempt(p, M.MODULE_ID, 7, 7, M.PASS_FRACTION);
  p = PR.recordAttempt(p, M.MODULE_ID, 5, 7, M.PASS_FRACTION);
  PR.saveProgress(p, s);
  const back = PR.moduleProgress(PR.loadProgress(s), M.MODULE_ID);
  check("opened, sections, lab, attempts and best score survive a save/load (a refresh)",
    back.opened && M.SECTION_IDS.every((id) => back.sections[id]) && back.labDone && back.attempts === 3 && back.bestScore === 100 && back.passed);
  check("complete only when every section, the lab and a pass are present",
    PR.isModuleComplete(back, M.SECTION_IDS) && !PR.isModuleComplete({ ...back, labDone: false }, M.SECTION_IDS)
    && !PR.isModuleComplete({ ...back, sections: {} }, M.SECTION_IDS) && !PR.isModuleComplete({ ...back, passed: false }, M.SECTION_IDS));
  check("the key is versioned and the only one written", PR.PROGRESS_KEY === "evtol_pilotTraining_v1" && [...s.m.keys()].join() === PR.PROGRESS_KEY);
  s.setItem(PR.PROGRESS_KEY, "{not json"); const c1 = PR.loadProgress(s);
  s.setItem(PR.PROGRESS_KEY, JSON.stringify({ version: 99, modules: { x: 1 } })); const c2 = PR.loadProgress(s);
  check("a corrupt or other-version record is set aside, not crashed on", Object.keys(c1.modules).length === 0 && Object.keys(c2.modules).length === 0);
  PR.resetProgress(s);
  check("reset removes the record", s.getItem(PR.PROGRESS_KEY) === null);
  const throwing = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  check("blocked storage (private window) never throws", PR.loadProgress(throwing).version === 1 && PR.saveProgress(p, throwing) === false && PR.resetProgress(throwing).version === 1);
}

/* ── 6. RENDER AND SOURCE HYGIENE ───────────────────────────────────── */
console.log("\n6. Server render and source hygiene");
const dir = mkdtempSync(join(ROOT, "node_modules", ".pilotrender-"));
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), [
  `export { default as Tab, SourcesView } from ${src("src/classes/aircraft/pilot-training/PilotTrainingTab.jsx")};`,
  `export { default as Lesson } from ${src("src/classes/aircraft/pilot-training/modules/aoa-stall/Lesson.jsx")};`,
  `export { default as Lesson2 } from ${src("src/classes/aircraft/pilot-training/modules/weight-stall/Lesson.jsx")};`,
  `export { MODULES } from ${src("src/classes/aircraft/pilot-training/modules/index.js")};`,
  `export { default as Assessment, markAnswer } from ${src("src/classes/aircraft/pilot-training/Assessment.jsx")};`,
  `export { bankGeometry } from ${src("src/classes/aircraft/pilot-training/modules/aoa-stall/figures.jsx")};`,
  `export { parseVs1 } from ${src("src/classes/aircraft/pilot-training/lesson-kit.jsx")};`,
  `export { STUDIO_GROUPS } from ${src("src/classes/aircraft/AircraftStudio.jsx")};`,
  `export { applyTheme } from ${src("src/lib/theme.js")};`,
  `export { default as FlightSheet } from ${src("src/classes/aircraft/pilot-training/flight-sheet/FlightSheet.jsx")};`,
  `export { default as FlightSheetTab } from ${src("src/classes/aircraft/pilot-training/FlightSheetTab.jsx")};`,
].join("\n"));
let R;
try {
  await build({ entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node", jsx: "automatic",
                logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) }, external: ["react", "react-dom", "react/jsx-runtime", "recharts"] });
  globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }) };
  R = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }

const BAD = /\bNaN\b|\bundefined\b|Infinity|\[object Object\]|\bnull\b/;
const CLAIM = /FAA[- ]approved (simulator|course|training)|FAA[- ]certified|official FAA (course|training)|approved by the FAA/i;
const text = (html) => html.replace(/<[^>]+>/g, " ");
{
  const problems = [];
  for (const dark of [true, false]) {
    R.applyTheme(dark);
    for (const type of E.TYPE_IDS) for (const mode of ["size", "analyse"]) {
      const result = resultFor(type, mode);
      let html = "";
      try { html = renderToStaticMarkup(React.createElement(R.Tab, { type, mode, result, setType() {} })); }
      catch (e) { problems.push(`${type}/${mode}: threw ${e.message}`); continue; }
      const m = text(html).match(new RegExp(`.{0,50}(${BAD.source}).{0,30}`));
      if (m) problems.push(`${type}/${mode}: ${m[0]}`);
      if (html.length < 40) problems.push(`${type}/${mode}: empty`);
      if (type === "trainer" && !/not FAA-approved/.test(html)) problems.push(`${type}/${mode}: no disclaimer`);
      if (type !== "trainer" && !/light piston trainer/.test(html)) problems.push(`${type}/${mode}: no fallback message`);
    }
  }
  check(`the tab renders for ${E.TYPE_IDS.length} types × 2 jobs × 2 themes: disclaimer on the trainer, an explanation elsewhere, no bad values`,
    problems.length === 0, problems.slice(0, 4).join(" | "));

  const r = resultFor("trainer", "size");
  const tc = C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: r });
  const pieces = M.SECTIONS.map((s, i) => [s.id, React.createElement(R.Lesson, { tc, index: i, setIndex() {}, onSectionDone() {}, onLab() {}, done: false })]);
  const tcHeavy = C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: { ...r, raw: { ...r.raw, grossLb: 5200 } } });
  const tcNone = C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: null });
  pieces.push(["vn, above 4,000 lb", React.createElement(R.Lesson, { tc: tcHeavy, index: 4, setIndex() {}, onSectionDone() {}, onLab() {} })]);
  pieces.push(["lift, no result", React.createElement(R.Lesson, { tc: tcNone, index: 1, setIndex() {}, onSectionDone() {}, onLab() {} })]);
  pieces.push(["check", React.createElement(R.Assessment, { questions: M.QUESTIONS, passFraction: M.PASS_FRACTION, mp: PR.moduleProgress(PR.emptyProgress(), M.MODULE_ID), onSubmit() {} })]);
  pieces.push(["sources", React.createElement(R.SourcesView, { tc })]);
  pieces.push(["sources, no result", React.createElement(R.SourcesView, { tc: tcNone })]);
  const nM1 = pieces.length;
  const pieces2 = M2.SECTIONS.map((s, i) => [`m2/${s.id}`, React.createElement(R.Lesson2, { tc, index: i, setIndex() {}, onSectionDone() {}, onLab() {}, done: false })]);
  pieces2.push(["m2 V-n, above 4,000 lb", React.createElement(R.Lesson2, { tc: tcHeavy, index: 4, setIndex() {}, onSectionDone() {}, onLab() {} })]);
  for (const i of [0, 1, 2, 3]) pieces2.push([`m2 section ${i + 1}, no result`, React.createElement(R.Lesson2, { tc: tcNone, index: i, setIndex() {}, onSectionDone() {}, onLab() {} })]);
  pieces2.push(["m2 check", React.createElement(R.Assessment, { questions: M2.QUESTIONS, passFraction: M2.PASS_FRACTION, mp: PR.moduleProgress(PR.emptyProgress(), M2.MODULE_ID), onSubmit() {} })]);
  pieces2.push(["m2 sources", React.createElement(R.SourcesView, { tc, module: R.MODULES[1] })]);
  pieces.push(...pieces2);
  const bad = [], all = [];
  for (const [id, el] of pieces) {
    let html = "";
    try { html = renderToStaticMarkup(el); } catch (e) { bad.push(`${id}: threw ${e.message}`); continue; }
    all.push(html);
    const m = text(html).match(new RegExp(`.{0,50}(${BAD.source}).{0,30}`));
    if (m) bad.push(`${id}: ${m[0]}`);
    if (html.length < 200) bad.push(`${id}: too short`);
  }
  check(`every lesson section, the degraded cases, the check and the sources view render cleanly (${pieces.length})`, bad.length === 0, bad.slice(0, 4).join(" | "));
  const joined = all.slice(0, M.SECTIONS.length).join(" ");
  const joined2 = all.slice(nM1, nM1 + M2.SECTIONS.length).join(" ");
  check("module 1: the four interactive sections draw their six SVG figures", (joined.match(/<svg/g) || []).length === 6, `${(joined.match(/<svg/g) || []).length} svg`);
  check("module 2: four sections draw their four SVG figures", (joined2.match(/<svg/g) || []).length === 4, `${(joined2.match(/<svg/g) || []).length} svg`);
  const v = tc.values, vsCalc = P.stallSpeedFromWing({ weightLb: v.weightLb.value, rhoSlug: v.rhoSeaLevel.value, areaFt2: v.wingAreaFt2.value, clMax: v.clMaxLanding.value });
  check("module 2 shows the computed stall speed beside the sizer's, and VA at gross 1.95 on the two-weight V-n diagram",
    new RegExp(`${vsCalc.toFixed(1)}<span[^>]*> KCAS`).test(joined2) && /VA gross 1\.95/.test(joined2), `Vs ${vsCalc.toFixed(1)}`);
  const all2 = all.slice(nM1).join(" ");
  check("module 2's degraded cases say why (no result; limit withheld above 4,000 lb)", /no sizing result/.test(all2) && /4,000 lb/.test(all2));
  check("module 2's sources view lists its own new units (PHAK 8-9, PHAK 10-2, PHAK 11-8, AFH 5-13)",
    ["PHAK-8-04", "PHAK-10-01", "PHAK-11-03", "AFH-5-05"].every((id) => all2.includes(id)) && /module 2 uses/.test(all2));
  check("the V-n diagram uses the sizer's 3.8 g and VA = 1.95 Vs", /limit load 3\.8 g/.test(joined) && /VA = 1\.95 Vs/.test(joined));
  check("no rendered text claims FAA approval or certification", !CLAIM.test(text(all.join(" "))) && !CLAIM.test(COURSE.DISCLAIMER));
  check("the disclaimer names the POH/AFM, operating limitations and current FAA guidance",
    /POH\/AFM/.test(COURSE.DISCLAIMER) && /operating limitations/.test(COURSE.DISCLAIMER) && /current FAA guidance/.test(COURSE.DISCLAIMER) && /not FAA-approved/.test(COURSE.DISCLAIMER));
  check("the module list holds both modules in order, each with six sections, a lab and a check",
    R.MODULES.map((m) => m.id).join() === "aoa-stall,weight-stall" && R.MODULES.every((m) => m.sections.length === 6 && m.questions.length >= 7 && m.passFraction === 0.75 && typeof m.Lesson === "function"));
  const sv = all.slice(nM1 - 2, nM1).join(" ");
  check("the sources view lists the sizer's values and the deliberate exclusions", /Deliberately not used/.test(sv) && /F-121/.test(sv) && /lb\/ft²/.test(sv));
  check("numeric answers: text and blanks are 'not a number', within tolerance is right",
    R.markAnswer(M.QUESTIONS[2], "abc").invalid && R.markAnswer(M.QUESTIONS[2], "").invalid && R.markAnswer(M.QUESTIONS[2], "1.41").ok
    && R.markAnswer(M.QUESTIONS[2], "1,41").ok && !R.markAnswer(M.QUESTIONS[2], "1.5").ok && !R.markAnswer(M.QUESTIONS[2], "Infinity").ok);
  check("the student's Vs1 is accepted only as a plain speed in 20-200 kt", R.parseVs1("55") === 55 && [" ", "abc", "0", "-50", "1e9", "Infinity", "NaN"].every((x) => R.parseVs1(x) === null));

  const geo = [15, 30, 45, 60, 75].map((b) => {
    const g = R.bankGeometry(b), c = [200, 140];
    const wing = [g.rightTip[0] - g.leftTip[0], g.rightTip[1] - g.leftTip[1]], lift = [g.liftTip[0] - c[0], g.liftTip[1] - c[1]];
    const cos = (wing[0] * lift[0] + wing[1] * lift[1]) / Math.hypot(...wing) / Math.hypot(...lift);
    /* screen y grows downward: the low wing has the larger y, and the lift must lean toward it */
    const lowRight = g.rightTip[1] > g.leftTip[1], leansRight = lift[0] > 0;
    const vert = -lift[1] / Math.hypot(...lift);
    return { b, cos, ok: Math.abs(cos) < 1e-9 && lowRight === leansRight && near(vert * g.n, 1, 1e-9) };
  });
  check("bank figure: the lift is square to the wings, leans toward the low wing, and its vertical part is 1 × W",
    geo.every((x) => x.ok), geo.map((x) => `${x.b}°: cos ${x.cos.toExponential(1)}`).join(", "));

  const learn = R.STUDIO_GROUPS.find((g) => g.name === "Learn");
  check("the studio shows the Learn group for the trainer only, with the pilot-training and flight-sheet tabs",
    learn && learn.only.length === 1 && learn.only[0] === "trainer" && learn.tabs.length === 2
    && learn.tabs[0][0] === "pilot-training" && learn.tabs[1][0] === "flight-sheet" && learn.tabs[1][2] === R.FlightSheetTab
    && R.STUDIO_GROUPS.filter((g) => g.only).length === 1);
}
{
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); });
  walk(PT);
  const strip = (x) => x.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  const code = files.map((f) => [f.slice(PT.length + 1).replace(/\\/g, "/"), strip(readFileSync(f, "utf8"))]);
  const imports = code.flatMap(([f, s]) => [...s.matchAll(/from\s+"([^"]+)"/g)].map((m) => [f, m[1]]));
  const allowed = /^(react|\.\/.*|\.\.\/.*(lib\/theme\.js|lib\/unit-system\.jsx|lib\/units\.js|ui\/tokens\.js|ui-kit\.jsx|physics\.js|SourcesPanel\.jsx|sources\.js|errata\.js|lesson-kit\.jsx|svg-kit\.jsx)|\.\.\/\.\.\/physics\.js)$/;
  /* Two named exceptions, each confined to one file: physics.js takes the
     DEFINED constant G0 (and nothing else) from engine/constants.js, which
     validation/constants.mjs requires; the 3D scene takes three.js. */
  const EXCEPT = [["physics.js", "../../../engine/constants.js"], ["flight-sheet/scene.js", "three"], ["flight-sheet/scene.js", "three/addons/controls/OrbitControls.js"]];
  const off = imports.filter(([f, m]) => !allowed.test(m) && !EXCEPT.some(([ef, em]) => ef === f && em === m));
  check("the module imports only React, the theme, tokens, the unit toggle, the UI kit and its own files (no engine model, no network client; G0 and three.js are the named exceptions)", off.length === 0, off.map(([f, m]) => `${f}: ${m}`).join(", "));
  const phys = code.find(([f]) => f === "physics.js")[1];
  check("physics.js takes exactly G0 from the engine, and three.js is imported by the scene alone",
    /import \{ G0 \} from "\.\.\/\.\.\/\.\.\/engine\/constants\.js"/.test(phys) && (phys.match(/from "/g) || []).length === 1
    && code.filter(([, s]) => /from "three/.test(s)).every(([f]) => f === "flight-sheet/scene.js"));
  const dyn = code.flatMap(([f, s]) => [...s.matchAll(/\bimport\(\s*([^)]*)\)/g)].map((m) => [f, m[1].trim()]));
  check("the one dynamic import is the 3D scene, from the flight sheet (three.js is fetched only when the sheet opens)",
    dyn.length === 1 && dyn[0][0] === "flight-sheet/FlightSheet.jsx" && dyn[0][1] === '"./scene.js"', dyn.map(([f, m]) => `${f}: ${m}`).join(", "));
  const net = code.filter(([, s]) => /\bfetch\(|supabase|XMLHttpRequest|WebSocket|sendBeacon/i.test(s));
  check("no network call or Supabase reference anywhere in the module", net.length === 0, net.map(([f]) => f).join(", "));
  const keys = code.flatMap(([, s]) => [...s.matchAll(/localStorage|sessionStorage|indexedDB/g)]).length;
  check("browser storage is touched in progress.js only", code.filter(([, s]) => /localStorage|sessionStorage|indexedDB/.test(s)).every(([f]) => f === "progress.js") && keys > 0);
  check("module 2 takes no fuel figure from the sizer (the fuel burned is the student's)", code.filter(([f, s]) => f.startsWith("modules/weight-stall/") && /fuelLb|usableFuel/.test(s)).length === 0);
  check("the lessons never read the raw sizing result (only training-context.js does)",
    code.filter(([f, s]) => f !== "training-context.js" && /\.raw\b|result\.raw|designAircraft|sizeTrainer/.test(s)).length === 0);
}

/* ── 7. FLIGHT SHEET ────────────────────────────────────────────────── */
console.log("\n7. Flight sheet (3D practice view)");
const R0 = R;   /* the server bundle; R is the turn radius inside the block below */
{
  const FM = await import(pathToFileURL(join(PT, "flight-sheet/model.js")).href);
  const r = resultFor("trainer", "size");
  const tc = C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: r });
  const sa = FM.sheetAircraft(tc), ac = sa.ac, v = tc.values;
  check("the sheet flies the training context's values and nothing else",
    sa.ok && ac.weightLb === v.weightLb.value && ac.wingAreaFt2 === v.wingAreaFt2.value && ac.stallLandingKt === v.stallLandingKt.value
    && ac.clMaxLanding === v.clMaxLanding.value && ac.rhoSlug === v.rhoSeaLevel.value && ac.limitLoadFactor === v.limitLoadFactor.value
    && Object.keys(ac).length === 7);
  const none = FM.sheetAircraft(C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: null }));
  check("with no sizing result the sheet refuses and says why", !none.ok && typeof none.reason === "string" && none.reason.length > 10);

  const rg = FM.speedRange(ac), errs = [];
  let stalls = 0, grid = 0;
  for (let sp = rg.min; sp <= rg.max; sp += 3.5) for (const b of [0, 10, 25, 35, 45, 55, 62, 70]) for (const wp of [60, 75, 90, 100]) {
    const s = FM.flightState(ac, { speedKt: sp, bankDeg: b, weightPct: wp }); grid++;
    const W = ac.weightLb * wp / 100, n = P.loadFactorFromBank(b);
    const cl = P.requiredCl({ weightLb: n * W, rhoSlug: ac.rhoSlug, speedKt: sp, areaFt2: ac.wingAreaFt2 });
    const vsW = P.stallSpeedAtWeight(ac.stallLandingKt, ac.weightLb, W), vsT = P.acceleratedStallSpeed(vsW, n);
    if (!(s.n === n && s.clReq === cl && s.vsW === vsW && s.vsTurn === vsT)) errs.push(`state ${sp}/${b}/${wp}`);
    if (s.stalled !== (sp < vsT) || (Math.abs(cl / ac.clMaxLanding - 1) > 1e-9 && s.stalled !== cl > ac.clMaxLanding)) errs.push(`stall flag ${sp}/${b}/${wp}`);
    if (b > 0 && !(s.radiusFt === P.turnRadiusFt(sp, b) && s.rateDegS === P.turnRateDegPerSec(sp, b))) errs.push(`turn ${sp}/${b}`);
    if (!s.stalled && Math.abs(P.illustrativeCl(s.alphaDeg) - 1.5 * s.ratio) > 1e-9) errs.push(`alpha ${sp}/${b}/${wp}`);
    if (s.stalled) stalls++;
  }
  check(`state equals physics.js on a ${grid}-point grid: n, CL needed, Vs at weight, Vs √n, radius, rate; stall exactly when V < Vs √n (= CL needed > CLmax); α on module 1's curve below the stall`,
    errs.length === 0 && stalls > 0 && stalls < grid, errs.length ? errs.slice(0, 4).join(" | ") : `${stalls} stalled points`);
  check("the sheet's Vs from the wing reproduces the sizer's 48 kt at design gross",
    near(P.stallSpeedFromWing({ weightLb: ac.weightLb, rhoSlug: ac.rhoSlug, areaFt2: ac.wingAreaFt2, clMax: ac.clMaxLanding }), ac.stallLandingKt, 0.01));

  /* The animated motion: settle into a 45° turn at 2 Vs, then fly 30 s at
     100 Hz. The heading must change at the computed rate and every
     position must sit on a circle of the computed radius about the centre
     to the RIGHT of the airplane (a right bank turns right). */
  const sp = Math.round(2 * ac.stallLandingKt), c = { speedKt: sp, bankDeg: 45, weightPct: 100 };
  const m = FM.createMotion(c);
  for (let i = 0; i < 2000; i++) FM.stepMotion(m, ac, c, 0.01);
  const st = m.state, R = P.turnRadiusFt(sp, 45), wdeg = P.turnRateDegPerSec(sp, 45);
  const h0 = m.headingDeg, psi = h0 * Math.PI / 180;
  const cx = m.x + R * Math.cos(psi + Math.PI / 2), cz = m.z + R * Math.sin(psi + Math.PI / 2);
  let worst = 0;
  for (let i = 0; i < 3000; i++) { FM.stepMotion(m, ac, c, 0.01); worst = Math.max(worst, Math.abs(Math.hypot(m.x - cx, m.z - cz) / R - 1)); }
  check("the animation flies the computed turn: heading changes at the PHAK rate, the path is a circle of the PHAK radius (30 s, 3,000 steps)",
    near((m.headingDeg - h0) / 30, wdeg, 1e-6) && worst < 1e-4 && near(st.radiusFt, R, 1e-9),
    `${((m.headingDeg - h0) / 30).toFixed(4)} °/s vs ${wdeg.toFixed(4)}; worst radius error ${(worst * 100).toFixed(3)} %`);
  const q = FM.createMotion({ speedKt: sp, bankDeg: 0, weightPct: 100 });
  for (let i = 0; i < 400; i++) FM.stepMotion(q, ac, { speedKt: sp, bankDeg: 0, weightPct: 100 }, 0.01);
  check("wings level flies straight: no heading change", q.headingDeg === 0 && q.state.radiusFt === null && q.state.rateDegS === 0);
  const rt = FM.createMotion({ speedKt: sp, bankDeg: 30, weightPct: 100 });
  for (let i = 0; i < 200; i++) FM.stepMotion(rt, ac, { speedKt: sp, bankDeg: 30, weightPct: 100 }, 0.01);
  check("a right bank turns right: heading increases and the path curves toward +east from north", rt.headingDeg > 0 && rt.z > 0);

  const byId = Object.fromEntries(FM.PROCEDURES.map((p) => [p.id, p]));
  const runs = (p) => { const end = p.keys[p.keys.length - 1][0], out = []; for (let t = 0; t <= end + 1e-9; t += 0.05) out.push(FM.flightState(ac, FM.procedureAt(ac, p, t))); return out; };
  const never = ["level", "steep", "slow"].filter((id) => runs(byId[id]).some((s) => s.stalled));
  check("level flight, the 45° steep turn and slow flight never stall", never.length === 0, never.join(", "));
  const acc = byId.accel, pr = acc.predict(ac), accRun = runs(acc);
  const accV = FM.procedureAt(ac, acc, 0).speedKt, edge = FM.flightState(ac, { speedKt: accV, bankDeg: pr.bankDeg, weightPct: 100 });
  check("accelerated stall: the predicted bank is where Vs √n = V, the procedure banks past it and stalls, then recovers",
    near(edge.marginKt, 0, 1e-9) && Math.max(...acc.keys.map((k) => k[2])) > pr.bankDeg && accRun.some((s) => s.stalled) && !accRun[accRun.length - 1].stalled,
    pr.text);
  const hv = byId.weight, hp = hv.predict(ac), hvRun = runs(hv), hvV = FM.procedureAt(ac, hv, 0).speedKt;
  const hEdge = FM.flightState(ac, { speedKt: hvV, bankDeg: 35, weightPct: hp.weightPct });
  check("heavy vs light: light does not stall, heavy does, at the predicted weight Vs √n = V, and the last key recovers",
    near(hEdge.marginKt, 0, 1e-9) && !hvRun[0].stalled && hvRun.some((s) => s.stalled) && !hvRun[hvRun.length - 1].stalled
    && Math.max(...hv.keys.map((k) => k[3])) <= FM.SHEET_WEIGHT_MAX_PCT, hp.text);
  const notes = FM.PROCEDURES.map((p) => p.note(ac) + " " + (p.predict ? p.predict(ac).text : "")).join(" | ");
  check("procedure notes and predictions are computed, finite and never above design gross", !/NaN|undefined|Infinity|null/.test(notes)
    && FM.PROCEDURES.every((p) => p.keys.every((k) => k[3] >= FM.SHEET_WEIGHT_MIN_PCT && k[3] <= FM.SHEET_WEIGHT_MAX_PCT && k[2] <= FM.SHEET_BANK_MAX_DEG)), notes.slice(0, 140));

  const scene = readFileSync(join(PT, "flight-sheet/scene.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");
  check("the scene computes no flight physics: it draws the model's heading, radius and L/W and has no gravity, load factor or lift relation of its own",
    /headingDeg/.test(scene) && /setScalar\(s\.radiusFt\)/.test(scene) && /s\.liftOverW/.test(scene)
    && !/G0|G_FPS2|9\.8|32\.17|1 \/ Math\.cos|requiredCl|turnRadiusFt|turnRateDegPerSec/.test(scene));

  const pieces = [];
  for (const dark of [true, false]) { R0.applyTheme(dark); pieces.push([`sheet ${dark ? "dark" : "light"}`, renderToStaticMarkup(React.createElement(R0.FlightSheet, { tc }))]); }
  pieces.push(["sheet, no result", renderToStaticMarkup(React.createElement(R0.FlightSheet, { tc: C.getTrainingAircraftContext({ type: "trainer", mode: "size", result: null }) }))]);
  const tabSheet = renderToStaticMarkup(React.createElement(R0.Tab, { type: "trainer", mode: "size", result: r, setType() {} }));
  const bad = pieces.map(([id, h]) => [id, text(h.replace(/<style[\s\S]*?<\/style>/g, "")).match(new RegExp(`.{0,50}(${BAD.source}).{0,30}`))]).filter(([, x]) => x);
  check("the sheet renders server-side in both themes and degraded, with no NaN/undefined/Infinity/null", bad.length === 0, bad.map(([id, x]) => `${id}: ${x[0]}`).join(" | "));
  const h = pieces[0][1];
  check("the sheet carries 'Sizer estimate — not POH data', the drawn-vs-computed lists, the turn erratum note and the PHAK 5-39 citation, and shows a placeholder until three.js loads",
    /Sizer estimate — not POH data/.test(h) && /Drawn, not computed/.test(h) && /Computed, from the handbook relations/.test(h)
    && h.includes(UNITS.annotateText(ER.erratumById("PHAK-5-39-a").sourceNote, "SI")) && /5-39/.test(h) && /Loading the 3D view/.test(h) && !CLAIM.test(text(h)));
  check("the sheet's telemetry shows the turn radius, rate and the stall margin for the starting state",
    /Turn radius/.test(h) && /Rate of turn/.test(h) && /Margin V − Vs √n/.test(h) && /CL needed \/ CLmax/.test(h));
  check("the pilot-training tab points to the flight sheet tab, keeping the disclaimer", /Flight sheet · 3D/.test(tabSheet) && /not FAA-approved/.test(tabSheet));
  const sheetTab = renderToStaticMarkup(React.createElement(R0.FlightSheetTab, { type: "trainer", mode: "size", result: r, setType() {} }));
  const sheetTabOther = renderToStaticMarkup(React.createElement(R0.FlightSheetTab, { type: "transport", mode: "size", result: null, setType() {} }));
  check("the flight sheet tab shows the disclaimer and the sheet for the trainer, and offers to switch for any other type",
    /not FAA-approved/.test(sheetTab) && /Sizer estimate — not POH data/.test(sheetTab) && /Loading the 3D view/.test(sheetTab)
    && /trainer only/.test(sheetTabOther) && /Switch to the trainer/.test(sheetTabOther) && !/Loading the 3D view/.test(sheetTabOther)
    && !new RegExp(BAD.source).test(text(sheetTab.replace(/<style[\s\S]*?<\/style>/g, ""))), `${sheetTab.length} chars`);
}

console.log("");
console.log(fail ? `PILOT TRAINING GATE FAILED: ${fail} check(s)` : `PILOT TRAINING GATE PASSED (${pass} checks)`);
process.exit(fail ? 1 : 0);
