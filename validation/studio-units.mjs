/* =====================================================================
   STUDIO UNITS GATE (N-171, CHG-055)
   =====================================================================
   The SI/imperial toggle converted Kpi's own value and unit, and the
   figures a call site handed to Q. Everything else stayed in the units
   it was written in: on the imperial page the aircraft studio still
   showed about 570 SI figures across 17 of its 28 tabs, in tables,
   their headings, card titles and the second line of a tile. A page
   that says "lb" in its header strip and "1,436 kg" in its table is
   showing two systems at once, which is worse than showing one badly.

   CHG-055 converts those four places through src/lib/units.js
   (convertText, convertHeading), and this gate holds them there.

   ── WHAT IS CHECKED ──────────────────────────────────────────────────
   1. The converter on known strings: the conversions it must make, the
      text it must leave alone (a load factor in g, the preposition
      "in", a quantity already given in both systems, an engine name
      with digits in it, two dimensions under one unit), and the
      precision rule, NIST SP 811 (2008) Sec. B.7.2: the converted
      value's last digit is the largest power of ten within the
      original's last digit times the factor (36 ft is 11.0 m, NIST's
      own example), with a whole number's trailing zeros read as
      significant to the third figure only; a caller's own last digit
      where it knows one (a mass written to the kilogram); and the
      thousands separator, kept as written and added where a figure
      under 1,000 converts past it, as the studios' fmt writes one.

   2. The words it may not convert are PINNED: TEXT_EXCLUDED is exactly
      g, oz, in and W. A fifth exclusion would hide a unit from the
      toggle and from section 3 at once, so it has to be argued here.

   3. Every aircraft tab, for every type and both jobs, and every drone
      tab, rendered on the SI page and on the imperial page. In every
      table cell and heading, card title and tile sub-line, no figure
      may carry a unit of the other system. The net here is wider than
      the converter's (it also catches "12kg" with no space, and a
      figure glued to a symbol), so a quantity the converter cannot
      reach fails rather than passes unseen. The only other-system
      figures allowed are a quantity already given in both systems,
      "30.7 kN (6,902 lbf)", a table that has a column in each, and an
      element marked data-units="as-stated".
      And no height may be written in km or nm. The toggle reads a km
      as a distance and makes it nautical miles, so free flight's
      ceiling read "the tropopause, 5.9 nm" on the US page. A height is
      written in m or ft, which convert to each other. The Regulations
      table's masses convert to whole pounds, the kilogram they were
      written to, restated here from the engine's own figures.

   4. The as-stated markers are PINNED, file by file, each with its
      reason: a rule's threshold in the rule's own unit ("55 lb" is the
      point of a card whose subject is that 55 lb is not 25 kg), and a
      vendor's words quoted. A new marker fails until it is argued here,
      because a marker is a way of not converting something.

   ── WHAT IS NOT CHECKED (yet) ────────────────────────────────────────
   Running prose (paragraphs, list items), the SVG drawings and the
   charts. They are N-171's later parts (CHG-056 to CHG-058) and this
   gate widens as each lands. Inputs are out of N-171's scope.
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { UNIT_TABLE, TEXT_EXCLUDED, convertText, convertHeading, headingUnit, convertDisplay } from "../src/lib/units.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
console.log("STUDIO UNITS GATE");
console.log("=".repeat(72));

/* ── 1. THE CONVERTER ON KNOWN STRINGS ─────────────────────────────── */
console.log("\n1. The converter on known strings");
const CASES = [
  // converts
  ["Landing 1067 m", "IMP", "Landing 3501 ft"],
  ["0.2 to 0.3 kN·m", "IMP", "150 to 220 lbf·ft"],
  ["70,400 to 86,332 kg, 5th-95th", "IMP", "155,205 to 190,329 lb, 5th-95th"],
  ["8.31 MN·m", "IMP", "6,129,000 lbf·ft"],
  ["−5.2 m", "IMP", "−17.1 ft"],
  ["2 × 1,846 kW", "IMP", "2 × 2,476 hp"],
  ["web 1.6 mm · skin 2.0 mm", "IMP", "web 0.063 in · skin 0.079 in"],
  ["Thresholds crossed at 2 kg", "IMP", "Thresholds crossed at 4 lb"],
  ["V_C 261 kt EAS", "SI", "V_C 134.3 m/s EAS"],
  ["range 450 nm", "SI", "range 833 km"],
  ["ATR 72-600 block fuel, 200 nm", "SI", "ATR 72-600 block fuel, 370 km"],
  ["xfix 7.00 ft of 124 ft", "SI", "xfix 2.134 m of 37.8 m"],
  ["27,300 lbf", "SI", "121,400 N"],
  ["0.0 nm", "SI", "0.0 km"],
  ["×1.33 to 45,000 ft", "SI", "×1.33 to 13,720 m"],
  // left alone
  ["3.75 g ultimate", "IMP", "3.75 g ultimate"],
  ['the 5 in "stratum"', "SI", 'the 5 in "stratum"'],
  ["1.2 × W at 3 W/S", "IMP", "1.2 × W at 3 W/S"],
  ["30.7 kN (6,902 lbf)", "IMP", "30.7 kN (6,902 lbf)"],
  ["1,060 lb (481 kg)", "IMP", "1,060 lb (481 kg)"],
  ["2,299.2 kW (3,083 shp)", "IMP", "2,299.2 kW (3,083 shp)"],
  ["PW127M / PW127N", "IMP", "PW127M / PW127N"],
  ["Zlin Z 242 L", "IMP", "Zlin Z 242 L"],
  ["A320 m", "IMP", "A320 m"],
  ["76 kg/m²", "IMP", "15.6 lbm/ft²"],
  ["-352 kg", "IMP", "-776 lb"],
  ["1.2 kg/s", "IMP", "1.2 kg/s"],
  ["22 × 13 mm", "IMP", "22 × 13 mm"],
  ["Landing 1067 m", "SI", "Landing 1067 m"],
];
const wrong = CASES.filter(([s, sys, want]) => convertText(s, sys) !== want)
  .map(([s, sys, want]) => `${JSON.stringify(s)} on ${sys}: got ${JSON.stringify(convertText(s, sys))}, want ${JSON.stringify(want)}`);
check(`${CASES.length} strings convert, or are left alone, as written`, wrong.length === 0, wrong.slice(0, 3).join(" | "));

const HEAD = [["Fuel (kg)", "IMP", "Fuel (lb)"], ["kg", "IMP", "lb"], ["Range (nm)", "SI", "Range (km)"],
              ["n (g)", "IMP", "n (g)"], ["Station (m)", "SI", "Station (m)"], ["Share", "IMP", "Share"]];
const wrongHead = HEAD.filter(([s, sys, want]) => convertHeading(s, sys) !== want).map(([s, sys]) => `${s} on ${sys}`);
check("column headings name their unit and follow it; a load factor's (g) is not a unit",
      wrongHead.length === 0 && headingUnit("Fuel (kg)") === "kg" && headingUnit("n (g)") === null,
      wrongHead.join(", ") || `${HEAD.length} headings`);

/* The precision rule on convertDisplay, which Kpi uses too: NIST SP 811 (2008) Sec. B.7.2, whose own example is the
   first row. The rows after it hold each way the rule can be got wrong: the author's decimals kept through a large factor
   (8.31 MN·m read "6129141.46") or a small one (411 W read "1 hp"); figures invented for a one-figure value (0.1 kN·m
   read "73.8"); every trailing zero read as significant (45,000 ft read "13,716.0 m") or none (200 nm read "400 km"). */
const D = [["36", "ft", "SI", "11.0"], ["8.31", "MN·m", "IMP", "6,129,000"], ["411", "W", "IMP", "0.551"],
           ["0.1", "kN·m", "IMP", "70"], ["45,000", "ft", "SI", "13,720"], ["200", "nm", "SI", "370"],
           ["1000.00", "kg", "IMP", "2204.62"], ["312", "kN·m", "IMP", "230,100"], ["78,797", "kg", "IMP", "173,718"],
           ["3.0", "g", "IMP", "0.106"], ["3.00", "m", "IMP", "9.84"], ["100", "hp", "SI", "74.6"], ["0.0", "nm", "SI", "0.0"]];
const wrongD = D.filter(([v, u, sys, want]) => convertDisplay(v, u, sys).value !== want)
  .map(([v, u, sys, want]) => `${v} ${u} on ${sys}: ${convertDisplay(v, u, sys).value}, want ${want}`);
check("a converted figure is rounded as NIST SP 811 B.7.2 rounds it: 36 ft is 11.0 m, 0.1 kN·m is 70 lbf·ft",
      wrongD.length === 0, wrongD.join(" | ") || `${D.length} values`);

/* The thousands separator: kept as the original wrote it, and added where a figure under 1,000 converts past it, as the
   studios' fmt writes one ("910 kg" read "2006 lb" beside "3,763 lb"). An original of 1,000 or more written without one
   is its author's style. */
const SEP = [["910", "kg", "IMP", "2,006"], ["1,707", "kg", "IMP", "3,763"], ["4598", "kW", "IMP", "6166"], ["352", "kg", "IMP", "776"]];
const wrongSep = SEP.filter(([v, u, sys, want]) => convertDisplay(v, u, sys).value !== want)
  .map(([v, u, sys, want]) => `${v} ${u} on ${sys}: ${convertDisplay(v, u, sys).value}, want ${want}`);
check("a thousands separator is kept as written, and added where a figure under 1,000 converts past 1,000",
      wrongSep.length === 0, wrongSep.join(" | ") || `${SEP.length} values`);

/* A caller that knows a figure's last digit says so. Text cannot show that the zero of "8,730 kg" is significant; to
   the kilogram it is 8,730 / 0.45359237 = 19,246.3 lb, read from the text it is tens of kilograms, so tens of pounds. */
const LD = [[convertText("8,730 kg", "IMP", 1), "19,246 lb"], [convertText("8,730 kg", "IMP"), "19,250 lb"],
            [convertText("8,730 to 9,081 kg", "IMP", 1), "19,246 to 20,020 lb"]];
check("a caller's own last digit replaces the one read from the text: 8,730 kg to the kilogram is 19,246 lb",
      LD.every(([got, want]) => got === want), LD.map(([got, want]) => `${got}${got === want ? "" : ` (want ${want})`}`).join(" · "));

/* ── 2. THE EXCLUSIONS ARE PINNED ───────────────────────────────────── */
console.log("\n2. The words a text pass may not convert");
const EXCLUDED = ["W", "g", "in", "oz"];
const ex = Object.keys(TEXT_EXCLUDED).sort();
check("TEXT_EXCLUDED is exactly g, oz, in and W, each with its reason",
      JSON.stringify(ex) === JSON.stringify(EXCLUDED) && ex.every((u) => u in UNIT_TABLE && String(TEXT_EXCLUDED[u]).length > 20),
      ex.join(", "));

/* ── 3. EVERY TAB ON BOTH PAGES ─────────────────────────────────────── */
console.log("\n3. No figure in the other system, on either page");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".studiounits-"));
const src = (p) => JSON.stringify(join(process.cwd(), p).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), [
  `export { STUDIO_GROUPS } from ${src("src/classes/aircraft/AircraftStudio.jsx")};`,
  `export * as E from ${src("src/classes/aircraft/engine.js")};`,
  `export { REFERENCE_AIRCRAFT } from ${src("src/classes/aircraft/reference-aircraft.js")};`,
  `export { UnitSystemProvider } from ${src("src/lib/unit-system.jsx")};`,
  `export { default as DroneStudio } from ${src("src/classes/drone/DroneStudio.jsx")};`,
  `export { convertNode } from ${src("src/classes/ui-kit.jsx")};`,
  `export { ComplianceTab } from ${src("src/classes/aircraft/tabs.jsx")};`,
  `export { complianceMatrix } from ${src("src/classes/aircraft/compliance.js")};`,
].join("\n"));
const outfile = join(dir, "bundle.mjs");
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window = { location: { search: "", pathname: "/", hash: "" }, history: { replaceState() {} }, addEventListener() {}, removeEventListener() {},
  matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };

/* The net: a figure, then (optionally) a space, then a unit of the given system that is not one of the pinned words,
   and nothing that would make it part of a longer unit. Wider than the converter's own pattern on purpose. */
const esc = (u) => u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const unitsOf = (sys) => Object.keys(UNIT_TABLE).filter((u) => UNIT_TABLE[u].system === sys && !EXCLUDED.includes(u))
  .sort((a, b) => b.length - a.length);
const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const netFor = (sys) => new RegExp(String.raw`(?<![\p{L}\p{N}_.,])(${NUM})\s?(${unitsOf(sys).map(esc).join("|")})(?![\p{L}\p{N}/·²³])`, "gu");
const other = { SI: "IMP", IMP: "SI" };
const NET = { SI: netFor("IMP"), IMP: netFor("SI") };
const ANY_PAGE_UNIT = (sys) => [...unitsOf(sys), "shp"].map(esc).join("|");
/* Allowed: the same quantity in both systems, "30.7 kN (6,902 lbf)" or "1,060 lb (481 kg)". */
const dualAfter = (sys) => new RegExp(String.raw`^\s*\(\s*[-−]?${NUM}\s?(?:${ANY_PAGE_UNIT(sys)})\s*\)`, "u");
const dualBefore = (sys) => new RegExp(String.raw`[-−]?${NUM}\s?(?:${ANY_PAGE_UNIT(sys)})\s*\(\s*$`, "u");

const decode = (s) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/* The four places CHG-055 converts: table cells and headings, card titles (h2), tile sub-lines ([data-sub]). A table or
   cell marked data-units="as-stated" is left out, and section 4 pins every such marker. */
const REGION = /<(td|th|h2)\b([^>]*)>([\s\S]*?)<\/\1>|<div data-sub=""[^>]*>([\s\S]*?)<\/div>/g;
const AS_STATED_TABLE = /<table data-units="as-stated"[\s\S]*?<\/table>/g;
const TABLE = /<table\b[\s\S]*?<\/table>/g;

const offenders = new Map();
/* A height in a distance unit. The words are heights only: a radio's "range ceiling" is a distance, so "ceiling" is not
   among them. */
const HEIGHT_AS_DISTANCE = /\b(?:altitude|height|tropopause|isothermal layer|stratosphere)\b[^.;:]{0,20}?\d[\d,]*(?:\.\d+)?\s?(?:km|nm)\b/giu;
const heights = [];
let pages = 0, regions = 0;
const note = (where, what) => { const k = `${where}: ${what}`; offenders.set(k, (offenders.get(k) ?? 0) + 1); };
let asStated = 0;
function scan(html, sys, where) {
  pages++;
  html = html.replace(AS_STATED_TABLE, () => { asStated++; return ""; });
  const net = NET[sys], after = dualAfter(sys), before = dualBefore(sys);
  for (const m of html.matchAll(REGION)) {
    if (/data-units="as-stated"/.test(m[2] ?? "")) { asStated++; continue; }
    regions++;
    const text = decode(m[3] ?? m[4] ?? "");
    for (const h of text.matchAll(HEIGHT_AS_DISTANCE)) heights.push(`${where}: ${m[1] ?? "sub"} "${h[0]}"`);
    for (const h of text.matchAll(net)) {
      const i = h.index, tail = text.slice(i + h[0].length), head = text.slice(0, i);
      if (after.test(tail) || before.test(head)) continue;
      note(where, `${m[1] ?? "sub"} "${text.slice(Math.max(0, i - 30), i + h[0].length + 10)}"`);
    }
  }
  /* A heading naming an other-system unit, unless its table also has a column in this system's counterpart. */
  for (const t of html.matchAll(TABLE)) {
    const texts = [...t[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((x) => decode(x[1]));
    const heads = texts.map((h) => headingUnit(h));
    for (const u of heads) {
      if (u && UNIT_TABLE[u].system === other[sys] && !heads.includes(UNIT_TABLE[u].to)) note(where, `th "(${u})"`);
    }
    /* A table with a column in each system ("kg" and "lb") keeps both. Converted, it would read "kg" over "kg" and no
       figure would be in the wrong system, so the net above would pass it: two columns headed by the same bare unit. */
    const bare = texts.filter((h) => h in UNIT_TABLE);
    if (new Set(bare).size < bare.length) note(where, `th twice "${bare.join(", ")}"`);
  }
}

try {
  await build({ entryPoints: [join(dir, "entry.jsx")], outfile, bundle: true, format: "esm", platform: "node", jsx: "automatic",
    logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts"] });
  const M = await import(pathToFileURL(outfile).href);
  const tabs = M.STUDIO_GROUPS.flatMap((g) => g.tabs);
  const threw = [];
  for (const sys of ["SI", "IMP"]) {
    window.location.search = `?units=${sys}`;
    for (const type of M.E.TYPE_IDS) {
      const t = M.E.typeOf(type);
      const analysis = Object.fromEntries(Object.entries(t.analysisInputs).map(([k, v]) => [k, v.value]));
      for (const mode of ["size", "analyse"]) {
        const params = mode === "analyse" ? { ...t.defaults, ...analysis } : { ...t.defaults };
        const result = M.E.designAircraft({ type, mode, params });
        for (const [id, , Comp] of tabs) {
          let html;
          try {
            html = renderToStaticMarkup(React.createElement(M.UnitSystemProvider, null, React.createElement(Comp,
              { type, mode, params, analysis, result, reference: M.REFERENCE_AIRCRAFT, setType() {}, setParamsFor() {}, onOpen() {} })));
          } catch (e) { threw.push(`${sys}/${type}/${mode}/${id}: ${e.message.slice(0, 80)}`); continue; }
          scan(html, sys, `${sys} aircraft ${id}`);
        }
      }
    }
    /* The drone studio reads its address once, at import, so each tab is a fresh import of the same bundle. */
    const DTABS = [...readFileSync("src/classes/drone/DroneStudio.jsx", "utf8").slice(0, 60000).matchAll(/^\s*\["([a-z]+)",\s*"/gm)].map((m) => m[1]);
    for (const d of DTABS) {
      window.location.search = `?mode=drone&dtab=${d}&units=${sys}`;
      try {
        const m = await import(`${pathToFileURL(outfile).href}?d=${d}&u=${sys}`);
        scan(renderToStaticMarkup(React.createElement(m.UnitSystemProvider, null, React.createElement(m.DroneStudio))), sys, `${sys} drone ${d}`);
      } catch (e) { threw.push(`${sys}/drone/${d}: ${e.message.slice(0, 80)}`); }
    }
  }
  check("every page renders", threw.length === 0, threw.slice(0, 3).join(" | ") || `${pages} pages`);

  /* convertNode reads a cell's text as one run, and leaves a marked element alone. */
  const el = React.createElement;
  const run = renderToStaticMarkup(M.convertNode(el("th", null, "meets ", 2, " km?"), "IMP"));
  const kept = renderToStaticMarkup(M.convertNode(el("td", { "data-units": "as-stated" }, "55 lb = 24.947580 kg"), "SI"));
  check("a cell written in pieces converts as one run of text, and a marked one is left as written",
        run === "<th>meets 1.1 nm?</th>" && kept.includes("55 lb = 24.947580 kg"), `${run} · ${kept}`);
  const list = [...offenders].map(([k, n]) => `${k}${n > 1 ? ` ×${n}` : ""}`);
  check("no table cell, heading, card title or tile sub-line carries a figure in the other system",
        list.length === 0, list.length ? `${list.length} sites: ${list.slice(0, 6).join(" | ")}` : `${regions} regions on ${pages} pages`);
  check("and no height is written in km or nm, which the toggle reads as distances",
        heights.length === 0, heights.length ? [...new Set(heights)].slice(0, 3).join(" | ") : `${regions} regions`);

  /* The Regulations table passes its masses' last digit, a kilogram, so each converts to whole pounds. Restated here
     from the engine's own figures, not through units.js. Today bizjet's required 8,730 kg is the cell this tells apart
     (19,246 lb, not 19,250); the check holds every mass cell whatever the design. */
  const regWrong = [];
  let regCells = 0;
  window.location.search = "?units=IMP";
  for (const type of M.E.TYPE_IDS) {
    const t = M.E.typeOf(type);
    const result = M.E.designAircraft({ type, mode: "size", params: { ...t.defaults } });
    const mx = M.complianceMatrix(type, result);
    if (mx.notApplicable) continue;
    const html = decode(renderToStaticMarkup(React.createElement(M.UnitSystemProvider, null,
      React.createElement(M.ComplianceTab, { type, result }))));
    for (const r of mx.rows.filter((x) => x.units === "kg")) {
      for (const [v, sign] of [[r.achieved, ""], [r.required, ""], [r.margin, r.margin >= 0 ? "+" : ""]]) {
        if (!Number.isFinite(v)) continue;
        regCells++;
        const want = `${sign}${Math.round(Math.round(v) / 0.45359237).toLocaleString("en-US")} lb`;
        if (!html.includes(want)) regWrong.push(`${type} ${r.id}: ${Math.round(v)} kg, want "${want}"`);
      }
    }
  }
  check("the Regulations table's masses convert from the kilogram they were written to: whole pounds",
        regCells > 0 && regWrong.length === 0, regWrong.slice(0, 3).join(" | ") || `${regCells} cells`);
  if (list.length && process.argv.includes("--all")) for (const l of list) console.log("      " + l);
} finally { rmSync(dir, { recursive: true, force: true }); }

/* ── 4. THE AS-STATED MARKERS ARE PINNED ────────────────────────────── */
console.log("\n4. Every as-stated marker, file by file, with its reason");
const AS_STATED = {
  "src/classes/drone/DroneStudio.jsx": [4, "the class tab's rule tables: the two ceilings (55 lb beside 25 kg, the card's "
    + "whole point), the thresholds crossed beside the clause's own words, what each rule turns on, and the words with no "
    + "legal force as their documents define them; drone-regulatory.mjs holds every figure"],
  "src/classes/drone/AvionicsPanel.jsx": [2, "a radio vendor's power convention and range conditions, quoted; the computed "
    + "and stated ranges beside them convert"],
};
const found = {};
const walk = (d) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.jsx?$/.test(e)) continue;
    const n = (readFileSync(p, "utf8").match(/<\w+ data-units="as-stated"/g) || []).length;
    if (n) found[p.replace(/\\/g, "/")] = n;
  }
};
walk("src");
const same = Object.keys({ ...found, ...AS_STATED }).every((f) => found[f] === AS_STATED[f]?.[0]);
check("the markers in src/ are exactly the pinned ones, each with its reason", same,
      Object.entries(found).map(([f, n]) => `${f.split("/").pop()} ${n}`).join(", ")
      + (same ? "" : ` (pinned: ${Object.entries(AS_STATED).map(([f, [n]]) => `${f.split("/").pop()} ${n}`).join(", ")})`));
check("and the rendered pages skip some, so a marker that stops reaching the page is noticed", asStated > 0,
      `${asStated} marked tables or cells skipped`);

console.log("");
console.log(fail ? `STUDIO UNITS GATE FAILED: ${fail} check(s)` : `STUDIO UNITS GATE PASSED (${pass} checks)`);
process.exit(fail ? 1 : 0);
