/* =====================================================================
   WHAT THE REPORT CLAIMS: THE ENGINE'S RESULT, NOT A STORY ABOUT IT
   =====================================================================
   The report's abstract called every design "a lift-and-cruise electric"
   aircraft "designated Trail 1", whatever the layout or the powertrain; it
   gave the reserve as the input box's minutes, "regulatory", when the engine
   had flown the minutes a distance gives and reserves the larger of those and
   10 % of the mission energy; and it called a design that fails a scored
   check "MARGINAL" (the cover said "CHECK DESIGN"). Section 10 printed every
   check as ✓ or ✗ whatever its kind, so an advisory or physics the tool does
   not model read as a FAIL. Section 12 judged the design against targets
   with no source (L/D ≥ 12, MTOW/payload ≤ 6, 300 + 1.4 R Wh/km over the
   input range, 150 Wh/kg, 250 W/kg) and credited them to a NASA report that
   is a propulsion hazards analysis. Figure 6 was credited to an NREL report
   whose number belongs to another subject; the reference list gave the FAA's
   powered-lift AC a year and title it does not have (CHG-036).

   Held here, against the engine's result and never through check-words.js:
     1. the engine's own identity: feasible is the AND over the checks with
        no kind, and checksPassed/checksTotal count them
     2. the abstract: powertrain, layout label, mission range, reserve as
        flown, the verdict and the failed checks by name, escaped
     3. the cover badge, section 10 row by row, the reserve row
     4. section 12: no target without a check; the check named, in its word
     5. figure 6, the references and the footer
   on eleven designs in both unit systems, among them the layouts as the
   app's switch sets them, a distance reserve, a turboelectric and a design
   past the tip-Mach check. Source mutants.

   Run:  node validation/report-claims.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs } from "../src/lib/designfile.js";
import { runSizing } from "../src/engine.js";
import { CONFIG_DEFAULTS, solveRotorDiameter, oeiThrustMarginFor } from "../src/engine/configuration.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".report-claims-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { runSizing } from ${src("src/engine.js")};`,
    `export { generateReport } from ${src("src/export/report.js")};`,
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
/* A layout as the app's layout switch sets it (App.jsx, the configType buttons),
   transcribed as validation/rotor-out-view.mjs does. */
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
  ["a turboelectric", { ...DEFAULT_PARAMS, powertrain: "turboelectric" }],
  ["a 25 % energy reserve floor", { ...DEFAULT_PARAMS, reservePctMission: 0.25 }],
  ["tips past the Mach check", { ...DEFAULT_PARAMS, tipSpeed: 250 }],
  ...["hybrid", "hybridPusher", "liftcruise", "tiltrotor", "multicopter", "sideBySide"].map((k) => [`${k} as the app sets it`, asApp(k)]),
];

/* ── the reference, from the result alone ─────────────────────────────── */
const scored = (SR) => SR.checks.filter((c) => !c.kind);
const failed = (SR) => scored(SR).filter((c) => !c.ok);
const word = (c) => /^not applicable/.test(String(c.val)) ? "not applicable"
  : c.kind === "indeterminate" ? "cannot be judged" : c.kind === "omission" ? (c.ok ? "modelled (disclosure)" : "not modelled")
    : c.kind === "advisory" ? (c.ok ? "met (advisory)" : "not met (advisory)") : c.ok ? "met" : "not met";
const rowClass = (c) => (c.kind || word(c) === "not applicable" ? "info" : c.ok ? "ok" : "fail");
const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const visible = (html) => ent(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "¦")).replace(/\s+/g, " ").replace(/¦(?: ?¦)+/g, "¦");
const between = (s, a, b) => { const i = s.indexOf(a); if (i < 0) return ""; const j = s.indexOf(b, i + a.length); return s.slice(i, j < 0 ? undefined : j); };
const dist = (km, imp) => (imp ? (km * 0.539957).toFixed(1) : km.toFixed(1));

function reportFindings(V, p, imp) {
  const out = [], SR = V.runSizing(engineInputs(p)), html = V.generateReport(p, SR, {}, imp), v = visible(html);
  const F = failed(SR), N = scored(SR).length, du = imp ? "nm" : "km";
  const pt = SR.powertrain === "turboelectric" ? "turboelectric" : "battery-electric", other = pt === "turboelectric" ? "battery-electric" : "turboelectric";
  /* ratios with units, in the page's units (Wh/nm, Wh/lb, hp/lb on the imperial page) */
  const ePD = imp ? `${(SR.Etot * 1000 / (SR.missionRange * 0.539957)).toFixed(1)} Wh/nm` : `${(SR.Etot * 1000 / SR.missionRange).toFixed(1)} Wh/km`;
  const sed = imp ? `${(SR.SEDpack * 0.453592).toFixed(1)} Wh/lb` : `${SR.SEDpack.toFixed(1)} Wh/kg`;
  const pL = imp ? `${(SR.Phov * 1.34102 / (SR.MTOW * 2.20462)).toFixed(3)} hp/lb` : `${(SR.Phov * 1000 / SR.MTOW).toFixed(1)} W/kg`;

  /* 2. the abstract */
  const absH = between(html, '<h1 class="fm-heading">Abstract</h1>', "Keywords:"), abs = visible(absH);
  if (!abs) return ["no abstract"];
  if (!abs.includes(`for a ${pt} Vertical Take-Off`)) out.push(`abstract does not say "${pt}"`);
  if (!abs.includes(`Layout: ¦${SR.configLabel}¦.`)) out.push(`abstract layout is not "${SR.configLabel}": "${abs.match(/aircraft.{0,90}/)?.[0]}"`);
  for (const old of ["Trail 1", "lift-and-cruise", "regulatory", "MARGINAL", "FEASIBLE", "assessed as"]) if (abs.includes(old)) out.push(`abstract still says "${old}"`);
  if (!abs.includes(`hover power loading is ¦${pL}¦`)) out.push(`abstract hover power loading is not ${pL}: "${abs.match(/hover power loading.{0,30}/)?.[0]}"`);
  if (!abs.includes(`range of ¦${dist(SR.missionRange, imp)} ${du}¦`)) out.push(`abstract range is not the mission's ${dist(SR.missionRange, imp)} ${du}`);
  const pct = (100 * (p.reservePctMission ?? 0.10)).toFixed(0);
  const res = `The reserve energy is the larger of ¦${SR.reserveMinutesUsed.toFixed(1)} minutes¦ of flight at the reserve speed`
    + (SR.reserveBasisUsed === "distance" ? ` (${dist(SR.reserveDistanceKmUsed, imp)} ${du} to an alternate)` : "") + ` and ${pct} % of the mission energy.`;
  if (!abs.includes(res)) out.push(`abstract reserve is not "${res}": "${abs.match(/The reserve.{0,140}/)?.[0]}"`);
  if (!abs.includes("total energy, reserve included, of")) out.push("abstract calls the total energy the mission energy");
  const verdict = SR.feasible ? `It meets all ¦${N}¦ of the tool's scored checks (section 10).`
    : `It fails ¦${F.length}¦ of the tool's ${N} scored checks (section 10): ${F.map((c) => c.label).join("; ")}.`;
  if (!abs.includes(verdict)) out.push(`abstract verdict is not "${verdict}": "${abs.match(/It (meets|fails).{0,160}/)?.[0]}"`);
  if (!abs.includes("not a finding of compliance with any regulation")) out.push("abstract does not say the checks are the tool's own");
  for (const c of F) if (/[<>&]/.test(c.label) && !absH.includes(c.label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"))) out.push(`abstract prints "${c.label}" unescaped`);
  const kw = between(v, "Keywords:", "cost.");
  if (!kw.includes(`${pt} propulsion`) || kw.includes(`${other} propulsion`) || kw.includes("lift-and-cruise")) out.push(`keywords "${kw}"`);

  /* 3. the cover badge, section 10, the reserve row */
  const badge = SR.feasible ? `✓ All ${N} scored checks met` : `✗ Fails ${F.length} of ${N} scored checks`;
  if (!v.includes(`Design Status¦${badge}¦`)) out.push(`cover badge is not "${badge}": "${between(v, "Design Status", "¦T").slice(0, 60)}"`);
  if (/CHECK DESIGN|⚠ CHECK|✓ FEASIBLE/.test(v)) out.push("the old badge is printed");
  const tbl = between(html, '<table class="check-table">', "</table>");
  const rows = [...tbl.matchAll(/<tr class="(ok|fail|info)"><td>([^<]*)<\/td><td>/g)].map((m) => [m[1], m[2]]);
  if (rows.length !== SR.checks.length) out.push(`section 10 has ${rows.length} rows for ${SR.checks.length} checks`);
  SR.checks.forEach((c, i) => {
    const want = rowClass(c), cell = want === "info" ? word(c) : `${c.ok ? "✓" : "✗"} ${word(c)}`;
    if (rows[i] && (rows[i][0] !== want || ent(rows[i][1]) !== cell)) out.push(`section 10 row "${c.label}" is ${rows[i][0]} "${rows[i][1]}", not ${want} "${cell}"`);
  });
  if (!v.includes(`The engine scores ${N} of these checks and the design meets ${SR.checksPassed}.`)) out.push("section 10 does not state the scored count");
  const rr = v.slice(v.indexOf("¦Reserve Time¦"), v.indexOf("¦Reserve Time¦") + 60);
  if (!rr.includes(`¦${SR.reserveMinutesUsed.toFixed(2)}¦`)) out.push(`reserve row "${rr}", not ${SR.reserveMinutesUsed.toFixed(2)} min`);

  /* 4. section 12 */
  const s12 = visible(between(html, '<section id="benchmarks">', "</section>")), s12t = s12.slice(Math.max(0, s12.indexOf("¦Metric¦")));
  if (!s12) out.push("no section 12. Design Ratios");
  for (const old of ["Community", "≥ 12.0", "≤ 6.0", "≤ 250 W/kg", "≥ 150 Wh/kg", "Above target", "Efficient", "Compressibility", "Subsonic", "Review weight", "220217", "S-1 (2021)"])
    if (s12.includes(old)) out.push(`section 12 says "${old}"`);
  const ratio = (name, val, start) => {
    const c = start ? SR.checks.find((x) => x.label.startsWith(start)) : null;
    const want = `¦${name}¦${val}¦${c ? c.label : "no target"}¦${c ? word(c) : "not judged"}¦`;
    if (!s12t.includes(want)) out.push(`section 12 row is not "${want}": "${s12t.slice(s12t.indexOf(`¦${name}¦`), s12t.indexOf(`¦${name}¦`) + 90)}"`);
  };
  ratio("Actual L/D", SR.LDact.toFixed(2), "Cruise L/D >=");
  ratio("MTOW / Payload", (SR.MTOW / p.payload).toFixed(2), null);
  ratio("Total energy, reserve included / mission range", ePD, null);
  ratio("Pack SED", sed, null);
  ratio("Hover P/MTOW", pL, null);
  if (imp && /Wh\/km|W\/kg|Wh\/kg/.test(abs + s12)) out.push(`an SI ratio on the imperial page: "${(abs + s12).match(/.{0,40}(Wh\/km|W\/kg|Wh\/kg)/)[0]}"`);
  ratio("Tip Mach", SR.TipMach.toFixed(4), "Tip Mach <");
  if (v.includes("Community Design Benchmarks")) out.push("a contents list still says Community Design Benchmarks");
  if ((v.match(/Design Ratios/g) || []).length < 3) out.push("Design Ratios is not in both contents lists");

  /* 5. figure 6, the references, the footer */
  if (/NREL|Battery Lifetime|73548/.test(v)) out.push(`"${v.match(/.{0,40}(NREL|Battery Lifetime|73548).{0,30}/)[0]}"`);
  if (!v.includes("Figure 6.¦ Battery state of health against full cycles: an assumed curve") && !v.includes("Figure 6.¦Battery state of health against full cycles: an assumed curve")) out.push("figure 6 is not called an assumed curve");
  if (!v.includes("No source is known for it.")) out.push("figure 6 does not say it has no source");
  if (!v.includes("an assumed curve¦D8")) out.push("the list of figures does not call figure 6 assumed");
  const refs = visible(between(html, '<section id="references">', "</section>"));
  if (/S-1 Registration/.test(refs)) out.push("the Joby S-1 is still listed");
  if (!refs.includes("Advisory Circular 21.17-4, Type Certification—Powered-lift¦, 18 July 2025")) out.push(`AC 21.17-4 is "${refs.match(/.{0,30}21\.17-4.{0,60}/)?.[0]}"`);
  if (!refs.includes("Part 1: Calculation of the absorption of sound by the atmosphere")) out.push("ISO 9613-1 is not given its part title");
  if (!refs.includes("NASA RP-1218, July 1989") || !refs.includes("NACA TM-1195, October 1948") || !refs.includes("doi:10.2514/4.104909")) out.push("a corrected reference is missing");
  const foot = between(html, "<footer", "</footer>");
  if (!foot) out.push("no footer"); else if (/220217/.test(foot)) out.push("the footer cites NASA/CR-2019-220217");
  return out;
}

/* ── 1. the engine's identity, and what the cases cover ───────────────── */
console.log("=".repeat(84));
console.log("REPORT CLAIMS — the abstract, section 10, section 12 and the references against the result");
console.log("=".repeat(84));
const V0 = await load();
const kinds = new Set();
for (const [name, p] of CASES) {
  const SR = V0.runSizing(engineInputs(p)), S = scored(SR);
  SR.checks.forEach((c) => kinds.add(word(c) === "not applicable" ? "not applicable" : c.kind === "omission" ? word(c) : c.kind || (c.ok ? "scored met" : "scored not met")));
  check(SR.feasible === S.every((c) => c.ok) && SR.checksTotal === S.length && SR.checksPassed === S.filter((c) => c.ok).length,
    `${name}: feasible is the AND over the scored checks, and the counts count them`,
    `feasible ${SR.feasible}, ${SR.checksPassed}/${SR.checksTotal}, failed: ${failed(SR).map((c) => c.label).join("; ") || "none"}`);
}
for (const k of ["scored met", "scored not met", "advisory", "modelled (disclosure)", "not modelled", "indeterminate", "not applicable"])
  check(kinds.has(k), `the cases hold a check that is ${k}`);
{
  const R = Object.fromEntries(CASES.map(([n, p]) => [n, V0.runSizing(engineInputs(p))]));
  check(Math.abs(R["a 30 km distance reserve"].reserveMinutesUsed - DEFAULT_PARAMS.reserveMinutes) > 1,
    "the distance reserve flies other minutes than the input box holds", `${R["a 30 km distance reserve"].reserveMinutesUsed} min against ${DEFAULT_PARAMS.reserveMinutes}`);
  check(CASES.some(([, p]) => { const S = V0.runSizing(engineInputs(p)); return failed(S).some((c) => /[<>&]/.test(c.label)); }),
    "a failed check's label holds a character HTML must escape");
  check(new Set(Object.values(R).map((S) => S.configLabel)).size >= 6, "the cases hold six layout labels");
}

/* ── 2–5. the report, in both unit systems ─────────────────────────────── */
console.log("-".repeat(84));
for (const imp of [false, true]) for (const [name, p] of CASES) {
  const f = reportFindings(V0, p, imp);
  check(f.length === 0, `${imp ? "imperial" : "SI"} report, ${name}`, f.slice(0, 3).join("\n          "));
}

/* ── mutants ──────────────────────────────────────────────────────────── */
console.log("-".repeat(84));
const REP = "src/export/report.js", WORDS = "src/lib/check-words.js";
const MUTANTS = [
  ["the old layout sentence", REP, 'Layout: <em>${esc(SR.configLabel??"not reported")}</em>.', "designated <em>Trail 1</em>."],
  ["battery-electric whatever the powertrain", REP, 'for a ${SR.powertrain==="turboelectric"?"turboelectric":"battery-electric"} Vertical', "for a battery-electric Vertical"],
  ["the input range for the mission's", REP, "range of <strong>${R.dist(SR.missionRange??p.range)}", "range of <strong>${R.dist(SR.totalRange??p.range)}"],
  ["the input box's minutes in the abstract (N-124)", REP, "larger of <strong>${fmt(SR.reserveMinutesUsed,1)} minutes", "larger of <strong>${fmt(p.reserveMinutes,1)} minutes"],
  ["the input box's minutes in the row (N-124)", REP, "fmt(SR.reserveMinutesUsed,2)", "fmt(p.reserveMinutes,2)"],
  ["the alternate's distance left out", REP, 'SR.reserveBasisUsed==="distance"?', "false?"],
  ["the failed checks not named", REP, '${failedChecks.map(c=>esc(c.label)).join("; ")}', "see section 10"],
  ["the failed checks unescaped", REP, "failedChecks.map(c=>esc(c.label))", "failedChecks.map(c=>c.label)"],
  ["the old cover badge", REP, "✗ Fails ${failedChecks.length} of ${SR.checksTotal} scored checks", "⚠ CHECK DESIGN"],
  ["every row a pass or a FAIL (the old section 10)", REP, 'info?"info":c.ok?"ok":"fail"', 'c.ok?"ok":"fail"'],
  ["an old target back in section 12", REP, 'ratioRow("MTOW / Payload",fmt(SR.MTOW/p.payload,2),null)', 'ratioRow("MTOW / Payload",fmt(SR.MTOW/p.payload,2),{label:"≤ 6.0",ok:SR.MTOW/p.payload<=6})'],
  ["tip Mach not judged by the engine's check", REP, 'ratioCheck("Tip Mach <")', "null"],
  ["energy over the total range", REP, "const missionKm = SR.missionRange??p.range;", "const missionKm = SR.totalRange??p.range;"],
  ["energy per km on the imperial page", REP, "const ePerDist = useImperial ?", "const ePerDist = false ?"],
  ["pack energy per kg on the imperial page", REP, 'ratioRow("Pack SED",R.sed(SR.SEDpack)+" "+R.sedU,null)', 'ratioRow("Pack SED",fmt(SR.SEDpack,1)+" Wh/kg",null)'],
  ["hover power per kg on the imperial page", REP, "const pLoad = useImperial ?", "const pLoad = false ?"],
  ["battery-electric keywords whatever the powertrain", REP, '${SR.powertrain==="turboelectric"?"turboelectric":"battery-electric"} propulsion, aeroacoustics', "battery-electric propulsion, aeroacoustics"],
  ["figure 6 credited to NREL again", REP, "No source is known for it.", "(NREL 2023 power-law)."],
  ["AC 21.17-4 dated 2023 again", REP, "Powered-lift</em>, 18 July 2025.", "Powered-lift</em>, 2023."],
  ["220217 back in the footer", REP, "Raymer (2018), Abbott &amp; von Doenhoff (1959)\n", "Raymer (2018), Abbott &amp; von Doenhoff (1959), NASA/CR-2019-220217\n"],
  ["an advisory called met", WORDS, '(c.ok ? "met (advisory)" : "not met (advisory)")', '(c.ok ? "met" : "not met")'],
  ["a modelled disclosure called not modelled", WORDS, 'c.kind === "omission" ? (c.ok ? "modelled (disclosure)" : "not modelled")', 'c.kind === "omission" ? "not modelled"'],
  ["a disclosure called met or not met", WORDS, 'c.kind === "omission" ? (c.ok ? "modelled (disclosure)" : "not modelled")', 'c.kind === "omission" ? (c.ok ? "met" : "not met")'],
  ["a check that does not apply called met", WORDS, '/^not applicable/.test(String(c?.val ?? "")) ? "not applicable"', 'false ? "not applicable"'],
  ["advisories among the failed checks", WORDS, "filter((c) => isScored(c) && !c.ok)", "filter((c) => !c.ok)"],
];
const SOME = [CASES[0], CASES[1], CASES[2], CASES[4], CASES[7], CASES[9]];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const f = [false, true].flatMap((imp) => SOME.flatMap(([, p]) => reportFindings(V, p, imp)));
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("REPORT CLAIMS GATE FAILED"); process.exit(1); }
console.log("REPORT CLAIMS GATE PASSED");
