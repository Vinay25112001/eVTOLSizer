/* =====================================================================
   PASTED SECTION POLAR GATE (CHG-089, N-205..N-208)
   =====================================================================
   The Wing & Aero tab's paste box turns a section polar into the custom
   airfoil the sizing reads. Before CHG-089 it
     N-205  invented CM as the mean of -0.01 CL (the polar held no moment),
            and that CM set the tail trim and weighed in the section score;
     N-206  set t/c to 0.12 for every polar;
     N-207  fitted k as sum(x y) / sum(x), not the least-squares sum(x y) / sum(x^2);
     N-208  said the pasted section "overrides library selection", while the
            engine scores it against the library with a +0.10 bonus and it
            can lose.

   PARSER. Columns are read by the names on the header line, so the same
   polar in another column order or letter case gives the same section; CM
   is the polar's CM at its minimum-drag point; t/c is the typed value; k is
   checked against a polar built on a known k, and against the closed-form
   fit computed here; every refusal says what is missing.

   OLD FILES. A design saved with a polar pasted before CHG-089 opens on
   every path (file, account row, shared link) without that polar, says so,
   and is sized exactly as the same design with no polar. A current pasted
   polar, and a custom airfoil given another way, are applied.

   RENDERED. The tab is bundled and rendered: the t/c box is there, the
   banner says whether the pasted section was chosen and names the winner
   when it was not, and the word "overrides" is gone.

   Run:  node validation/custom-polar.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parsePastedPolar, isCurrentPastedPolar, isOldPastedPolar } from "../src/lib/custom-polar.js";
import { engineInputs, makeDesignRecord, readDesignRecord, recordFromRow, recordToRow, checkContinuity,
         describeContinuity, runRecord } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { runSizing } from "../src/engine.js";
import { fingerprint, sameValue } from "../src/lib/fingerprint.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const throwsWith = (fn, re) => { try { fn(); return "no error"; } catch (e) { return re.test(e.message) ? true : e.message; } };

/* A polar built on known values: CL = CLd + 0.1 alpha, CD = CDmin + k (CL - CLd)^2,
   CM = CM0 + 0.002 alpha, so the minimum-drag row is alpha = 0. */
function polarRows({ CLd, CDmin, k, CM0, a0 = -4, a1 = 11 }) {
  const rows = [];
  for (let a = a0; a <= a1; a++) {
    const CL = CLd + 0.1 * a;
    rows.push({ alpha: a, CL, CD: CDmin + k * (CL - CLd) ** 2, CDp: 0.4 * CDmin, CM: CM0 + 0.002 * a, xt: 0.6, xb: 0.9 });
  }
  return rows;
}
const f = (x, n = 5) => x.toFixed(n).padStart(9);
const xfoilText = (rows) => [
  " ", "       XFOIL         Version 6.99", " ", " Calculated polar for: TEST SECTION", " ",
  " 1 1 Reynolds number fixed          Mach number fixed", " ",
  " xtrf =   1.000 (top)        1.000 (bottom)",
  " Mach =   0.000     Re =     1.000 e 6     Ncrit =   9.000", " ",
  "  alpha    CL        CD       CDp       CM     Top_Xtr  Bot_Xtr",
  " ------- -------- --------- --------- -------- -------- --------",
  ...rows.map((r) => `${f(r.alpha, 3)}${f(r.CL, 4)}${f(r.CD)}${f(r.CDp)}${f(r.CM, 4)}${f(r.xt, 4)}${f(r.xb, 4)}`),
].join("\n");

/* ── 1. Parser ─────────────────────────────────────────────────────── */
console.log("\n1. PARSER — columns by name, CM from the polar, t/c typed, k by least squares");
const WIN = { CLd: 0.5, CDmin: 0.004, k: 0.006, CM0: -0.10 };
const rowsW = polarRows(WIN);
const afW = parsePastedPolar(xfoilText(rowsW), "0.15");
check("an XFOIL-layout polar (title, Re line, header, dashed line) parses to its own minimum-drag point",
  afW.CLd === 0.5 && afW.CDmin === 0.004 && afW.points === rowsW.length,
  `CLd ${afW.CLd}, CDmin ${afW.CDmin}, ${afW.points} rows of ${rowsW.length}`);
check("CM is the polar's CM at that point (not a function of CL)", afW.CM === -0.1, `CM ${afW.CM}`);
check("CLmax is the largest CL in the polar", Math.abs(afW.CLmax - 1.6) < 1e-12, `CLmax ${afW.CLmax}`);
check("t/c is the typed value", afW.tc === 0.15 && parsePastedPolar(xfoilText(rowsW), "0.09").tc === 0.09);
check("k from a polar built on k = 0.006 is 0.006", Math.abs(afW.kPolar - 0.006) < 1e-9, `k ${afW.kPolar}`);
{
  /* the closed form, computed here, on a polar NOT on a parabola */
  const rows = polarRows(WIN).map((r, i) => ({ ...r, CD: r.CD + (i % 3 === 0 ? 2e-4 : i % 3 === 1 ? -1e-4 : 0) }));
  const best = rows.reduce((a, b) => (b.CD < a.CD ? b : a));
  let sxy = 0, sxx = 0, sx = 0;
  for (const r of rows) { const x = (r.CL - best.CL) ** 2, y = r.CD - best.CD; sxy += x * y; sxx += x * x; sx += x; }
  const af = parsePastedPolar(xfoilText(rows), "0.15");
  check("k is sum(x y) / sum(x^2), x = (CL - CLd)^2, on a scattered polar",
    Math.abs(af.kPolar - sxy / sxx) < 1e-6 * Math.abs(sxy / sxx) && Math.abs(sxy / sxx - sxy / sx) > 1e-3 * Math.abs(sxy / sxx),
    `k ${af.kPolar.toExponential(6)}; least squares ${(sxy / sxx).toExponential(6)}; the old sum(x y)/sum(x) ${(sxy / sx).toExponential(6)}`);
}
{
  const shuffled = ["CL\tCm\tALPHA\tcd", ...rowsW.map((r) => `${r.CL}\t${r.CM}\t${r.alpha}\t${r.CD}`)].join("\n");
  const g = parsePastedPolar(shuffled, "0.15");
  check("the same polar in another column order and letter case gives the same section",
    ["CLd", "CDmin", "CM", "CLmax", "points"].every((k) => g[k] === afW[k]) && Math.abs(g.kPolar - afW.kPolar) < 1e-12);
  const csv = ["alpha,CL,CD,CM", ...rowsW.map((r) => `${r.alpha},${r.CL},${r.CD},${r.CM}`)].join("\n");
  check("comma-separated rows parse the same", parsePastedPolar(csv, "0.15").CM === afW.CM);
}
check("the result is marked as the polar's own moment", isCurrentPastedPolar(afW) && !isOldPastedPolar(afW));
const refuse = [
  ["a header with no CM column", xfoilText(rowsW).replace(" CM ", " CX "), "0.15", /no CM column/],
  ["no header line at all", rowsW.map((r) => `${r.alpha} ${r.CL} ${r.CD} ${r.CM}`).join("\n"), "0.15", /header line/],
  ["t/c left empty", xfoilText(rowsW), "", /t\/c/],
  ["t/c of 0", xfoilText(rowsW), "0", /t\/c/],
  ["t/c of 1.2", xfoilText(rowsW), "1.2", /t\/c/],
  ["t/c not a number", xfoilText(rowsW), "abc", /t\/c/],
  ["four rows", ["alpha CL CD CM", "0 0.1 0.01 -0.05", "1 0.2 0.01 -0.05", "2 0.3 0.011 -0.05", "3 0.4 0.012 -0.05"].join("\n"), "0.1", /at least 5/],
  ["CL that does not vary", ["alpha CL CD CM", ...[0, 1, 2, 3, 4].map((a) => `${a} 0.5 ${0.01 + a / 1000} -0.05`)].join("\n"), "0.1", /does not vary/],
  ["two CM columns", ["alpha CL CD CM CM", ...rowsW.map((r) => `${r.alpha} ${r.CL} ${r.CD} ${r.CM} ${r.CM}`)].join("\n"), "0.15", /more than once/],
];
for (const [what, text, tc, re] of refuse) {
  const r = throwsWith(() => parsePastedPolar(text, tc), re);
  check(`refused, saying why: ${what}`, r === true, r === true ? "" : `got: ${r}`);
}

/* ── 2. Designs saved before CHG-089 ───────────────────────────────── */
console.log("\n2. OLD FILES — a polar pasted before CHG-089 is not applied, on every opening path");
const P = DEFAULT_PARAMS;
const fpOf = (R) => fingerprint(R);
const same = (a, b) => Object.keys(a).every((k) => sameValue(a[k], b[k]).same) && Object.keys(a).length === Object.keys(b).length;
const OLD = { name: "Custom (User)", tc: 0.12, CLmax: 1.6, CLd: 0.5, CDmin: 0.004, kPolar: 0.0061, CM: -0.006 };
const Rnone = runSizing(engineInputs(P, null));
const Rold = runSizing(engineInputs(P, OLD));
check("the old polar, applied, does change the result (so dropping it is visible)", !same(fpOf(Rold), fpOf(Rnone)),
  `selected ${Rold.selAF.name}, trim ${Rold.delta_rv_deg.toFixed(3)} deg vs ${Rnone.selAF.name}, ${Rnone.delta_rv_deg.toFixed(3)} deg`);
const recOld = makeDesignRecord({ params: P, customAirfoil: OLD, name: "old" });
const paths = [
  ["a design file", () => readDesignRecord(JSON.stringify(recOld))],
  ["an account or shared-link row", () => { const row = recordToRow(recOld); return recordFromRow(JSON.stringify(row.params), JSON.stringify(row.results)); }],
];
for (const [path, open] of paths) {
  const r = open();
  const c = checkContinuity(r);
  const lines = describeContinuity(c).join(" ");
  check(`${path}: opens without the old polar, the file's checksum still good`,
    r.customAirfoil === null && r.polarNotApplied === true && r.hashOK === true);
  check(`${path}: sized exactly as the design with no polar`, same(fpOf(c.R), fpOf(Rnone)) && same(fpOf(runRecord(r)), fpOf(Rnone)));
  check(`${path}: the stored results are not compared, and the notice asks for the polar again`,
    c.status === "unchecked" && /not applied/.test(lines) && /paste its polar again, with its CM column/.test(lines), lines.slice(0, 160));
}
{
  const r = readDesignRecord(JSON.stringify(makeDesignRecord({ params: P, customAirfoil: afW })));
  const c = checkContinuity(r);
  check("a polar pasted now is applied on opening and reproduces", r.customAirfoil?.cmFromPolar === true && !r.polarNotApplied && c.status === "identical"
    && c.R.selAF.category === "Custom", `status ${c.status}, selected ${c.R.selAF.name}`);
  const own = { ...OLD, name: "Own section" };
  const r2 = readDesignRecord(JSON.stringify(makeDesignRecord({ params: P, customAirfoil: own })));
  check("a custom airfoil given another way (its own CM, not the paste box) is applied", r2.customAirfoil?.name === "Own section" && !r2.polarNotApplied);
}

/* ── 3. The tab, rendered ──────────────────────────────────────────── */
console.log("\n3. RENDERED — the t/c box, and a banner that says whether the section was chosen");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".custom-polar-"));
let tabMod;
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
  writeFileSync(entry, `export { WingAeroTab } from ${JSON.stringify(join(ROOT, "src/tabs/WingAeroTab.jsx").replace(/\\/g, "/"))};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  tabMod = await import(pathToFileURL(outfile).href);
} finally { /* removed at the end */ }
const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²",
  wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
const noop = () => {};
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const render = (af) => {
  const SR = runSizing(engineInputs(P, af));
  const html = renderToStaticMarkup(React.createElement(tabMod.WingAeroTab, { SR, params: P, U, TTP: {}, tab: 2,
    customAFData: af, customAFError: null, customAirfoilInput: af ? xfoilText(rowsW) : "",
    setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
  return { html, t: text(html), SR };
};
{
  const LOSE = parsePastedPolar(xfoilText(polarRows({ CLd: 0.43, CDmin: 0.0055, k: 0.006, CM0: -0.053, a1: 6 })), "0.12");
  const w = render(afW), l = render(LOSE), n = render(null);
  check("a winning pasted section: the banner says it is the wing section", w.SR.selAF.category === "Custom" && /Chosen: it is the wing section\./.test(w.t),
    `selected ${w.SR.selAF.name}`);
  check("a losing pasted section: the banner says so and names the winner", l.SR.selAF.category !== "Custom"
    && l.t.includes(`Not chosen: ${l.SR.selAF.name} scored higher.`), `selected ${l.SR.selAF.name}`);
  check("no rendered state claims the pasted section overrides the library", ![w, l, n].some((x) => /overrid/i.test(x.t)));
  check("the t/c box is there, empty until typed, and the metadata shows the typed t/c and the polar's CM",
    /t\/c \(thickness ÷ chord\)/.test(n.t) && /<input type="number"[^>]*value=""/.test(n.html)
    && w.t.includes("t/c 0.150") && w.t.includes("CM -0.100"), "");
}
{
  const tab = readFileSync(join(ROOT, "src/tabs/WingAeroTab.jsx"), "utf8");
  check("the tab parses through custom-polar.js with the typed t/c, and keeps no guessed CM, fixed t/c or own fit",
    /setCustomAFData\(parsePastedPolar\(txt, tcText\)\)/.test(tab) && !/-0\.01\s*\*\s*p\.CL/.test(tab) && !/tcEst/.test(tab) && !/sumX2Y/.test(tab));
}
rmSync(TMP, { recursive: true, force: true });

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("PASTED SECTION POLAR GATE FAILED"); process.exit(1); }
console.log("PASTED SECTION POLAR GATE PASSED");
