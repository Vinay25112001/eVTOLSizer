/* =====================================================================
   STUDIO UNITS GATE (N-171, CHG-055, CHG-056, CHG-057, CHG-058, CHG-059)
   =====================================================================
   The SI/imperial toggle converted Kpi's own value and unit, and the
   figures a call site handed to Q. Everything else stayed in the units
   it was written in: on the imperial page the aircraft studio still
   showed about 570 SI figures across 17 of its 28 tabs, in tables,
   their headings, card titles and the second line of a tile. A page
   that says "lb" in its header strip and "1,436 kg" in its table is
   showing two systems at once, which is worse than showing one badly.

   CHG-055 converts those four places through src/lib/units.js
   (convertText, convertHeading). CHG-056 converts the running prose:
   a Card's text, Note and Lead, captions, list items, the build and
   fly tabs' words. A figure QUOTED from a document or a rule keeps
   the document's figure and adds the page's units in brackets (the
   holder's decision, 2026-12-02): "2,550 lb (1,157 kg)" on the SI
   page, "2,550 lb" on the US page. This gate holds both.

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
      Since CHG-056: a list under one unit converts whole ("800, 1,200
      and 1,800 m"), and a plain comma does not make one ("M 0.80,
      35,000 ft"); feet and inches are one length; a range may be
      hyphenated ("20-25 ft") but a model number is not a range ("72-
      600, 300 nm"); an equation already in both systems is left alone
      ("6,460 kg = 14,242 lb"); the five pairs N-180 added; annotateText
      (the page's units in brackets); and QUOTED_FIGURES, the quoted
      figures in strings, annotated where they occur and nowhere else.
      Since CHG-057: the foot per second and the foot per minute convert
      to m/s (N-180), and a length in inches converts inside an
      INCH_FIGURES phrase and nowhere else (N-182): a quoted one keeps
      its figure, a computed one converts, and "6 in series" is left.
      Since CHG-058 (N-184): the dropped digits go by SP 811 B.7.1's
      three rules on the exact decimal, an exact tie to the even digit
      (9.25 in is 235.0 mm, 75 in is 1,900 mm), on hand-worked rows and
      on every figure of two decimals to 200 and every whole one to
      999 through eleven factors held to exact rational arithmetic.

   2. The words it may not convert are PINNED: TEXT_EXCLUDED is exactly
      g, oz, in, W and L. A sixth exclusion would hide a unit from the
      toggle and from section 3 at once, so it has to be argued here.

   3. Every aircraft tab, for every type and both jobs, and every drone
      tab, rendered on the SI page and on the imperial page. In ALL the
      text on the page (since CHG-056; CHG-055 held table cells and
      headings, card titles and tile sub-lines), no figure may carry a
      unit of the other system. Since CHG-059 that takes in the SVG
      drawings: each label (<text>) and tooltip (<title>) is a piece
      of text, and so is an <svg>'s aria-label, the drawing as a
      screen reader gives it. Since CHG-060 that takes in the charts:
      each is drawn at a fixed size, so its axes, ticks, legend and
      reference labels are text, and each axis title and tooltip is
      read as well. Form controls are inputs, which N-171 does not
      reach. The net here is wider than the
      converter's (it
      also catches "12kg" with no space, and a figure glued to a
      symbol), so a quantity the converter cannot reach fails rather
      than passes unseen. The only other-system figures allowed are a
      quantity already given in both systems ("30.7 kN (6,902 lbf)",
      "100 or 200 nm (185 or 370 km)", "6,460 kg = 14,242 lb"), a table
      that has a column in each, an element marked data-units="as-
      stated", a passage QUOTED_FIGURES calls "stated", and RESIDUALS,
      each pinned with its reason and each required to still occur.
      A unit with no pair in the table cannot convert at all, so the
      other-system ones a page shows are pinned too (NO_PAIR, N-180),
      and a new one fails. Every QUOTED_FIGURES entry must match a
      rendered page, so one whose sentence has changed is noticed.
      And no height may be written in km or nm. The toggle reads a km
      as a distance and makes it nautical miles, so free flight's
      ceiling read "the tropopause, 5.9 nm" on the US page. A height is
      written in m or ft, which convert to each other. The Regulations
      table's masses convert to whole pounds, the kilogram they were
      written to, restated here from the engine's own figures.
      Since CHG-057 (N-182) a figure followed by "in" on the SI page is
      an inch unless the word after it makes "in" the preposition (a
      word in PREPOSITION, a number or section, a quotation); an inch
      must be converted or given in both systems, and every
      INCH_FIGURES entry must match a rendered page.

   4. The as-stated markers are PINNED, file by file, each with its
      reason: a rule's threshold in the rule's own unit ("55 lb" is the
      point of a card whose subject is that 55 lb is not 25 kg), and a
      vendor's words quoted. A new marker fails until it is argued here,
      because a marker is a way of not converting something. So are the
      as-printed markers (data-units="as-printed", Printed), each a
      quotation, because a marker is a way of not converting it alone.

   ── WHAT IS NOT CHECKED (yet) ────────────────────────────────────────
   A chart's tooltip is read by calling its formatters on the middle
   row of its data, not by pointing at the chart: a tooltip that
   reads another field than the one it is given is read only as far
   as that row goes. The drone Fly tab's live view, which no static
   page shows (N-186), and the drone trade ranking, which only a run
   draws (N-189). Inputs are out of N-171's scope.
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { UNIT_TABLE, NO_CONVERT, TEXT_EXCLUDED, QUOTED_FIGURES, INCH_FIGURES, convertText, annotateText, convertHeading, headingUnit, convertDisplay }
  from "../src/lib/units.js";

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
  ["ATR 72-600 block fuel, 200 nm", "SI", "ATR 72-600 block fuel, 200 nm (370 km)"],  // quoted (QUOTED_FIGURES)
  ["xfix 7.00 ft of 124 ft", "SI", "xfix 2.134 m of 37.8 m"],
  ["27,300 lbf", "SI", "121,400 N"],
  ["0.0 nm", "SI", "0.0 km"],
  ["×1.33 to 45,000 ft", "SI", "×1.33 to 45,000 ft (13,720 m)"],  // quoted
  ["cruise at 45,000 ft", "SI", "cruise at 13,720 m"],              // the same figure, not quoted
  // CHG-056: lists, feet and inches, hyphenated ranges, the five new pairs
  ["800, 1,200 and 1,800 m", "IMP", "2,625, 3,937 and 5,906 ft"],
  ["10, 20, and 30 m", "IMP", "33, 66, and 98 ft"],
  ["100 or 200 nm alternate", "SI", "185 or 370 km alternate"],
  ["27 ft 2 in overall", "SI", "8.28 m overall"],
  ["20-25 ft", "SI", "6.1-7.6 m"],
  ["1,000-3,000 nm", "SI", "1,850-5,560 km"],
  ["165 psi", "SI", "1,138 kPa"],
  ["1380 kPa", "IMP", "200 psi"],
  ["23 kg/h", "IMP", "51 lb/h"],
  ["3,083 shp", "SI", "2,299.0 kW"],
  ["0.5 lb/hp", "SI", "0.30 kg/kW"],
  ["50 US gal", "SI", "189 L"],
  // CHG-057: the speed family (N-180) and lengths in inches (N-182)
  ["U_ds 37.4 ft/s", "SI", "U_ds 11.40 m/s"],
  ["730 fpm", "SI", "3.708 m/s"],
  ["300 ft/min", "SI", "1.524 m/s"],
  ["10 fps sink", "SI", "3.0 m/s sink"],
  ["11.40 m/s", "IMP", "22.16 kt"],
  ["only 56.0 ft/s at sea level", "SI", "only 56.0 ft/s (17.07 m/s) at sea level"],                    // quoted
  ["20-21 in: Boeing IAS (NASA CR-2000-209337) Fig. 5-4", "SI", "20-21 in (510-530 mm): Boeing IAS (NASA CR-2000-209337) Fig. 5-4"],
  ["Assumed, not sourced (0.063 in, assumed).", "SI", "Assumed, not sourced (1.60 mm, assumed)."],   // computed
  ["for a 14.0 in propeller", "SI", "for a 356 mm propeller"],
  ["14 in x 7 in apce, turning CW", "SI", "14 in (360 mm) x 7 in (180 mm) apce, turning CW"],          // a catalogue label
  ["130 mm x 70 mm apce", "IMP", "130 mm (5.12 in) x 70 mm (2.76 in) apce"],
  ["414 mm x 231 mm", "IMP", "16.30 in x 9.09 in"],                                                    // not a label
  // CHG-059: the TASOPT deck's stations, quoted (N-185), and NASA CR-166173's panel pitches under the planform
  ["TASOPT 737 deck: xeng 52.0 ft against xwing 62.14 ft, i.e. 0.082", "SI",
   "TASOPT 737 deck: xeng 52.0 ft (15.85 m) against xwing 62.14 ft (18.940 m), i.e. 0.082"],
  ["xapu 120.0 ft", "SI", "xapu 120.0 ft (36.58 m)"],
  ["xlgnose 14.0 ft — the 200-seat variant of the same deck uses 28.0 ft", "SI",
   "xlgnose 14.0 ft (4.27 m) — the 200-seat variant of the same deck uses 28.0 ft (8.53 m)"],
  ["xhtail centroid, 118.45 ft", "SI", "xhtail centroid, 118.45 ft (36.104 m)"],
  ["xvtail centroid, 114.67 ft", "SI", "xvtail centroid, 114.67 ft (34.951 m)"],
  ["xcabin, ½(xshell1+xshell2) = 59.5 ft", "SI", "xcabin, ½(xshell1+xshell2) = 59.5 ft (18.14 m)"],
  ["NASA CR-166173 App. B: T-2A trainer, stringer 6.0 in, rib 9.0 in", "SI",
   "NASA CR-166173 App. B: T-2A trainer, stringer 6.0 in (152 mm), rib 9.0 in (229 mm)"],
  ["xapu 120.0 ft", "IMP", "xapu 120.0 ft"],
  // left alone
  ["3.75 g ultimate", "IMP", "3.75 g ultimate"],
  ['the 5 in "stratum"', "SI", 'the 5 in "stratum"'],
  ["times 6 in series", "SI", "times 6 in series"],
  ["survives only as the 1.32 in 25.335(a)(2)", "SI", "survives only as the 1.32 in 25.335(a)(2)"],
  ["at 9.11 in around 3.94 m", "SI", "at 9.11 in around 3.94 m"],   // outside a phrase it is left, and the page net finds it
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
  ["M 0.80, 35,000 ft", "SI", "M 0.80, 10,670 m"],                  // a comma alone is not a list
  ["CS-25 and 72-600, 300 nm", "SI", "CS-25 and 72-600, 556 km"],    // a model number is not a range
  ["6,460 kg = 14,242 lb", "IMP", "6,460 kg = 14,242 lb"],
  ["6,460 kg = 14,242 lb", "SI", "6,460 kg = 14,242 lb"],
  ["200 L", "IMP", "200 L"],
  ["800, 1,200 and 1,800 m, agree with NASA/TM-20250002858 Table 10 (2,625, 3,937 and 5,906 ft)", "IMP",
   "800, 1,200 and 1,800 m, agree with NASA/TM-20250002858 Table 10 (2,625, 3,937 and 5,906 ft)"],  // stated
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

/* N-184 (CHG-058): HOW THE DROPPED DIGITS GO. NIST SP 811 (2008) App. B.7.1, after ISO 31-0: dropped digits that begin
   with less than 5 leave the last kept digit; a 5 followed by any digit above 0 raises it by 1, as does a first dropped
   digit above 5; a 5 followed by zeros alone, an exact tie, leaves it if even and raises it if odd ("the final digit is
   always even"). Each row is worked by hand from the defined factor. Until CHG-058 the binary product was rounded, so
   9.25 in, exactly 234.95 mm and carried as 234.9499..., read 234.9, and Math.round took 75 in (1,905 mm) up to 1,910. */
const TIE = [
  ["9.25", "in", "SI", "235.0"],     // 234.95: a tie, 9 odd, up
  ["2.25", "in", "SI", "57.2"],      // 57.15: a tie, 1 odd, up
  ["75", "in", "SI", "1,900"],       // 1,905 kept to tens: a tie, 0 even, stays
  ["13.5", "kt", "SI", "6.94"],      // 13.5 × 1852/3600 = 6.945 exactly, a factor that does not end: a tie, 4 even, stays
  ["37.5", "nm", "SI", "69.4"],      // 69.45: a tie, 4 even, stays
  ["-37.5", "nm", "SI", "-69.4"],    // and the same below zero
  ["-9.25", "in", "SI", "-235.0"],   // a tie below zero on an odd digit goes away from zero, as above it
  ["0", "in", "SI", "0"],            // zero kept to tens is still written 0
  ["0.625", "nm", "SI", "1.158"],    // 1.1575: a tie, 7 odd, up
  ["1.0", "nm", "SI", "1.9"],        // 1.852 to tenths: a 5 then a 2, more than a half, up; "any 5 is a tie" reads 1.8
  ["9.26", "in", "SI", "235.2"],     // 235.204: less than a half, stays
];
const wrongT = TIE.filter(([v, u, sys, want]) => convertDisplay(v, u, sys).value !== want)
  .map(([v, u, sys, want]) => `${v} ${u} on ${sys}: ${convertDisplay(v, u, sys).value}, want ${want}`);
check("a converted figure drops its digits as NIST SP 811 B.7.1 does: 9.25 in is 235.0 mm, a tie to the even digit (75 in is 1,900 mm)",
      wrongT.length === 0, wrongT.join(" | ") || `${TIE.length} values`);

/* Not only on those rows: through eleven factors this gate defines exactly (NIST SP 811 App. B.8: the inch 25.4 mm, the
   foot 0.3048 m, the pound 0.45359237 kg, the foot per minute 0.00508 m/s; the nautical mile 1852 m; the knot 1852 m in
   3600 s), each way where the table has it, every figure of two decimals from 0.01 to 200.00 and every whole one from
   1 to 999 is converted and held to the exact rational product, rounded by the three rules in integer arithmetic. The
   kept digit is restated here (B.7.2: the largest power of ten within the last digit times the factor), so convertDisplay
   is never used to check itself. The reverse factors do not end, so they meet no exact tie; they show that reading the
   product to 14 digits makes no false one. */
const EXACT = [["in", 254n, 10n], ["mm", 10n, 254n], ["ft", 3048n, 10000n], ["m", 10000n, 3048n], ["nm", 1852n, 1000n],
               ["km", 1000n, 1852n], ["lb", 45359237n, 100000000n], ["kg", 100000000n, 45359237n], ["kt", 1852n, 3600n],
               ["m/s", 3600n, 1852n], ["ft/min", 3048n, 600000n]];
const ratBad = [];
let ratN = 0;
const badK = EXACT.filter(([u, kn, kd]) => Math.abs(UNIT_TABLE[u].k / (Number(kn) / Number(kd)) - 1) > 1e-15).map(([u]) => u);
for (const [u, kn, kd] of EXACT) {
  const sys = UNIT_TABLE[u].system === "SI" ? "IMP" : "SI";
  for (const [scale, last] of [[100n, 20000n], [1n, 999n]]) {          // the figure is i / scale
    const e = Math.floor(Math.log10(Number(kn) / Number(kd) / Number(scale)) + 1e-9);
    for (let i = 1n; i <= last; i++) {
      const v = scale === 1n ? String(i) : `${i / 100n}.${String(i % 100n).padStart(2, "0")}`;
      const N = i * kn * (e < 0 ? 10n ** BigInt(-e) : 1n), D = scale * kd * (e > 0 ? 10n ** BigInt(e) : 1n);
      const q = N / D, r2 = 2n * (N % D);                                // the product in units of the kept digit
      const k = r2 > D || (r2 === D && q % 2n === 1n) ? q + 1n : q;     // more than a half, or a tie on an odd digit
      let want = k.toString();
      if (e < 0) { want = want.padStart(1 - e, "0"); want = `${want.slice(0, e)}.${want.slice(e)}`; }
      else if (k !== 0n) want += "0".repeat(e);
      const got = convertDisplay(v, u, sys).value.replace(/,/g, "");
      ratN++;
      if (got !== want) ratBad.push(`${v} ${u}: ${got}, want ${want}`);
    }
  }
}
check("every figure of two decimals to 200 and every whole one to 999, through eleven exactly defined factors, rounds as the exact product does",
      ratBad.length === 0 && badK.length === 0,
      badK.length ? `factor not as defined: ${badK.join(", ")}` : ratBad.length ? `${ratBad.length} of ${ratN}: ${ratBad.slice(0, 4).join(" | ")}` : `${ratN} conversions`);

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

/* A quotation keeps its figure and adds the page's units (the holder's decision, 2026-12-02); on its own page it is left
   as printed. */
const AN = [[annotateText("2,550 lb", "SI"), "2,550 lb (1,157 kg)"], [annotateText("2,550 lb", "IMP"), "2,550 lb"],
            [annotateText("100 or 200 nm", "SI"), "100 or 200 nm (185 or 370 km)"], [annotateText("27 ft 2 in", "SI"), "27 ft 2 in (8.28 m)"],
            [annotateText("30 m, or 5 m", "IMP"), "30 m (98 ft), or 5 m (16 ft)"],
            [annotateText("10 fps", "SI"), "10 fps (3.0 m/s)"], [annotateText("730 fpm", "IMP"), "730 fpm"]];
check("a quoted figure stays as printed, with the page's units in brackets: 2,550 lb (1,157 kg)",
      AN.every(([got, want]) => got === want), AN.map(([got, want]) => `${got}${got === want ? "" : ` (want ${want})`}`).join(" · "));
const qBad = QUOTED_FIGURES.filter((q) => !(q.re instanceof RegExp) || !q.re.global || String(q.source ?? "").length < 10
  || !["printed", "stated", undefined].includes(q.how));
check("every quoted figure in QUOTED_FIGURES names its source", qBad.length === 0,
      qBad.map((q) => String(q.re)).join(" | ") || `${QUOTED_FIGURES.length} entries`);
const iBad = INCH_FIGURES.filter((q) => !(q.re instanceof RegExp) || !q.re.global || String(q.source ?? "").length < 10
  || !["printed", "computed"].includes(q.how));
check("every phrase in INCH_FIGURES says whether it is printed or computed, and names its source", iBad.length === 0,
      iBad.map((q) => String(q.re)).join(" | ") || `${INCH_FIGURES.length} entries`);

/* ── 2. THE EXCLUSIONS ARE PINNED ───────────────────────────────────── */
console.log("\n2. The words a text pass may not convert");
const EXCLUDED = ["L", "W", "g", "in", "oz"];
const ex = Object.keys(TEXT_EXCLUDED).sort();
check("TEXT_EXCLUDED is exactly g, oz, in, W and L, each with its reason",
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
/* CHG-060: recharts measures its ResponsiveContainer in the DOM, so a chart drew nothing into static markup and the
   gate read none of it. Each chart is given a fixed size, as validation/chart-markers.mjs gives it, and draws its
   axes, ticks, legend and reference labels; and each records what it was given, so that its axis titles and its
   tooltip, which draws only under a pointer, are read too (readCharts). */
const SHIM = join(dir, "rc-shim.jsx");
writeFileSync(SHIM, `export * from "recharts";
import React from "react";
import * as R from "recharts";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: 420, height: typeof height === "number" ? height : 240 });
const flat = (c) => React.Children.toArray(c).flatMap((e) => (e?.type === React.Fragment ? flat(e.props.children) : [e]));
const nm = (e) => e.type.displayName || e.type.name;
const wrap = (name) => (props) => {
  const kids = flat(props.children).filter((e) => e && e.type);
  (globalThis.__charts ||= []).push({ name, data: props.data, layout: props.layout, axes: kids.filter((e) => /^[XY]Axis$/.test(nm(e))).map((e) => ({ kind: nm(e), ...e.props })),
    tip: kids.find((e) => nm(e) === "Tooltip")?.props, series: kids.filter((e) => /^(Line|Area|Bar|Scatter)$/.test(nm(e))).map((e) => ({ kind: nm(e), ...e.props })) });
  return React.createElement(R[name], props);
};
export const LineChart = wrap("LineChart"), AreaChart = wrap("AreaChart"), BarChart = wrap("BarChart"),
  ComposedChart = wrap("ComposedChart"), ScatterChart = wrap("ScatterChart");
`);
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
/* The page's own units, every one, for the allowances: "(189 L)" is the page's figure though L is not converted in text. */
const PAGE_UNIT = (sys) => Object.keys(UNIT_TABLE).filter((u) => UNIT_TABLE[u].system === sys)
  .sort((a, b) => b.length - a.length).map(esc).join("|");
const SNUM = String.raw`[-−]?${NUM}`;
/* What joins the figures of a range or a list, as units.js reads them. */
const JOIN = String.raw`(?:\s?(?:to|–|—)\s?|-|,\s(?:and\s|or\s)?|\s(?:and|or)\s)`;
/* Allowed: the same quantity in both systems. "30.7 kN (6,902 lbf)", "100 or 200 nm (185 or 370 km)", "1,060 lb (481 kg)",
   "20-25 ft (6.1-7.6 m)", or by an equation, "6,460 kg = 14,242 lb". Feet and inches are one length: "27 ft 2 in (8.28 m)". */
const dualAfter = (sys) => new RegExp(String.raw`^\s*\(\s*${SNUM}(?:${JOIN}${SNUM})*\s?(?:${PAGE_UNIT(sys)})\s*\)`, "u");
const dualBefore = (sys) => new RegExp(String.raw`${SNUM}\s?(?:${PAGE_UNIT(sys)})\s*\(\s*(?:${SNUM}${JOIN})*$`, "u");
const twinAfter = (sys) => new RegExp(String.raw`^\s*[=≈]\s*${SNUM}\s?(?:${PAGE_UNIT(sys)})(?![\p{L}²³·/])`, "u");
const twinBefore = (sys) => new RegExp(String.raw`${SNUM}\s?(?:${PAGE_UNIT(sys)})\s*[=≈]\s*$`, "u");
const INCHES = /^[  ]\d+(?:\.\d+)?[  ]in(?![\p{L}\p{N}])/u;

/* INCHES ON THE SI PAGE (N-182, CHG-057). "in" is a word too, so the net above leaves it out. Here a figure followed by
   "in" is the inch unless what follows makes "in" the preposition: a word listed, a number or a section ("1.32 in
   25.335(a)(2)"), or a quotation ('the 61 in "50 to 150 t"'). An inch must be converted or given in both systems. */
const INCH_NET = /(?<![\p{L}\p{N}_.,])\d[\d,]*(?:\.\d+)?(?:-\d[\d,]*(?:\.\d+)?)?\s?in(?![\p{L}\p{N}])/gu;
const PREPOSITION = /^\s(?:[\d"“'‘]|(?:the|a|an|series|parallel|between|climb)\b)/u;

/* RESIDUALS: other-system figures in text that this change leaves, each with its reason and the change that takes it.
   Each must still occur on some page, so one that is fixed or reworded leaves this list. */
const RESIDUALS = [
  { re: /\b\d+\/\d+\/\d+ lb\b/g, why: "FLOPS Eq 129-130's three figures by range, quoted in Methods: a slash list, which the text pass does not read as one quantity" },
  { re: /\b70 × 200 lb\b/g, why: "a passenger count times a standard mass in a quoted derivation: the × guard leaves it, as it leaves \"22 × 13 mm\"" },
];
/* NO_PAIR: other-system units a page shows that the table has no pair for, so nothing can convert them (N-180). A unit
   found and not listed fails. The speed family (ft/s, fps, ft/min, fpm) left this list in CHG-057, when the holder chose
   a one-way pair to m/s (2026-12-03). */
const NO_PAIR = {
  "KTAS": "an airspeed as a factsheet publishes it (ATR's 275 KTAS); airspeeds are flown in knots in both systems, as "
    + "KCAS is (units.js NO_CONVERT)",
  "°F": "Boeing's 86 °F take-off day, quoted beside its ISA+15; a temperature is affine, and the table holds factors only",
  "kg/m³": "the landing coefficient k_L (Loftin, Scholz) is defined in kg/m³ for an SI formula, and the ISA sea-level "
    + "density is ISO 2533's constant; converted, neither fits the formula or the standard it belongs to",
  "t": "the name of a validation stratum, \"50 to 150 t, 2 engines\", the corpus's own band",
};
const CANDIDATES = {
  SI: ["lb/ft²", "lb/ft2", "psf", "fps", "ft/s", "ft/min", "fpm", "lb/hr", "gal", "mph", "°F", "inHg", "lbm", "slug", "mi",
       "kts", "KCAS", "KTAS", "KEAS", "ft·lbf", "lb/in", "in²", "in³", "ft³", "lb/s"],
  IMP: ["km/h", "Pa", "hPa", "kN/m²", "°C", "N/mm²", "GPa", "kg/s", "g/kWh", "kg/kWh", "kg/m³", "m³", "cm", "cm²", "mm²",
        "kWh", "MJ", "kJ", "Nm", "kgf", "t", "W/kg", "kW/kg", "N/kg", "g/s", "mm/s", "m/s²"],
};
const candNet = (sys) => new RegExp(String.raw`(?<![\p{L}\p{N}_.,])${NUM}\s?(${CANDIDATES[sys].filter((u) => !(u in UNIT_TABLE))
  .sort((a, b) => b.length - a.length).map(esc).join("|")})(?![\p{L}\p{N}/·²³])`, "gu");
const CAND = { SI: candNet("SI"), IMP: candNet("IMP") };

const decode = (s) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/* Cut every element an opening tag starts, with all it holds, nesting counted. */
function cut(html, open) {
  let out = "", i = 0, n = 0;
  for (;;) {
    open.lastIndex = i;
    const m = open.exec(html);
    if (!m) break;
    out += html.slice(i, m.index) + " ";
    const tag = m[1], re = new RegExp(String.raw`<(/?)${tag}\b[^>]*?(/?)>`, "g");
    let depth = 1, j = m.index + m[0].length, t;
    re.lastIndex = j;
    while (depth && (t = re.exec(html))) { if (!t[2]) depth += t[1] ? -1 : 1; j = t.index + t[0].length; }
    i = j; n++;
  }
  return [out + html.slice(i), n];
}
const MARKED = /<(\w+)\b[^>]*\bdata-units="as-stated"[^>]*>/g;
/* Since CHG-059 an <svg> is read like the rest: a drawing's labels are text a reader reads, and a drawing converts at
   its own call sites (Q, Ruled), since Card's pass leaves an <svg> alone. Each <text> and <title> is a piece of its own
   (BLOCK), as each label stands alone on the drawing: decode drops a tag without a space, so read as one run one
   label's last word ran into the next label's first. Since CHG-060 a chart's labels are read the same way. */
const NOT_TEXT = /<(select|textarea|style|script)\b[^>]*>/g;
const BLOCK = /<(\/?)(p|li|div|label|button|summary|h[1-6]|figcaption|dt|dd|blockquote|pre|td|th|tr|table|ul|ol|section|details|figure|dl|header|footer|text|title)\b[^>]*>|<br\s*\/?>/g;
const TABLE = /<table\b[\s\S]*?<\/table>/g;
const STATED = QUOTED_FIGURES.filter((q) => q.how === "stated");

const offenders = new Map();
/* A height in a distance unit. The words are heights only: a radio's "range ceiling" is a distance, so "ceiling" is not
   among them. */
const HEIGHT_AS_DISTANCE = /\b(?:altitude|height|tropopause|isothermal layer|stratosphere)\b[^.;:]{0,20}?\d[\d,]*(?:\.\d+)?\s?(?:km|nm)\b/giu;
const heights = [];
let pages = 0, chunks = 0, asStated = 0, asPrinted = 0;
const drawn = { text: 0, title: 0, aria: 0 };
const residualSeen = new Map(), noPair = new Map(), quotedSeen = new Set(), inchSeen = new Set(), prepSeen = new Map();
const liveSeen = { flight: 0, trade: 0 }, hover = { n: 0 };
/* CHG-061: an element's title attribute is text a reader reads under the pointer, and the net read none: the Flight sim
   pad's "climb 1 m" was a hover title on the US page. Each is read as one more paragraph of its page, by the same net
   and its exceptions. (An <svg>'s own label is read with its drawing, below.) */
const HOVER = /<(?!svg\b)[a-z]+\b[^>]*?\stitle="([^"]*)"/g;
/* CHG-061: a table's figures move with its unit. A cell holds a bare figure under a heading that names its unit
   ("mass (lb)"), or beside a row label that does ("All-up mass (lb)"), and no net can tell a figure converted from one
   left as it came: the trade study's masses were kilograms on the US page (N-189). Each page's tables are kept, and once
   both systems have rendered, a cell whose unit changes must read its SI twin's figure times the pair's factor, as a
   chart's axis must (twin), and a cell whose unit stays must read the same figure. */
const tableStore = new Map();
const rowUnit = (r) => { const u = /\(([^()]+)\)\s*$/.exec(r[0] ?? "")?.[1].trim(); return u in UNIT_TABLE && !(u in TEXT_EXCLUDED) ? u : null; };
/* Only a bare figure: one with its unit beside it ("38 %", "2.79 kg") is the net's to read. */
const figOf = (c) => { const m = /^\s*-?\d[\d,]*(?:\.\d+)?\s*$/.exec(c.replace(/−/g, "-")); return m ? Number(m[0].replace(/,/g, "")) : null; };
function keepTables(html, sys, where) {
  const key = where.replace(/^(SI|IMP) /, "");
  const tabs = [...html.replace(/<table data-units="as-stated"[\s\S]*?<\/table>/g, "").matchAll(TABLE)].map((t) => ({
    heads: [...t[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((x) => headingUnit(decode(x[1])) ?? null),
    rows: [...t[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((r) => [...r[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => decode(c[1]))).filter((r) => r.length),
  }));
  if (!tableStore.has(key)) tableStore.set(key, {});
  tableStore.get(key)[sys] = tabs;
}
const note = (where, what) => { const k = `${where}: ${what}`; offenders.set(k, (offenders.get(k) ?? 0) + 1); };
function scan(html, sys, where, page = true) {
  if (page) { pages++; keepTables(html, sys, where); }
  html += [...html.matchAll(HOVER)].map((a) => { hover.n++; return `<p>${a[1]}</p>`; }).join("");
  asPrinted += (html.match(/data-units="as-printed"/g) || []).length;
  /* An <svg>'s aria-label is the drawing as a screen reader gives it: read as one more <title> of it (CHG-059). */
  html = html.replace(/<svg\b[^>]*?\saria-label="([^"]*)"[^>]*>/g, (t, a) => { drawn.aria++; return `${t}<title>${a}</title>`; });
  /* A heading naming an other-system unit, unless its table also has a column in this system's counterpart. */
  for (const t of html.replace(/<table data-units="as-stated"[\s\S]*?<\/table>/g, "").matchAll(TABLE)) {
    const texts = [...t[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((x) => decode(x[1]));
    const heads = texts.map((h) => headingUnit(h));
    for (const u of heads) {
      if (u && UNIT_TABLE[u].system === other[sys] && !heads.includes(UNIT_TABLE[u].to)) note(where, `th "(${u})"`);
    }
    /* A table with a column in each system ("kg" and "lb") keeps both. Converted, it would read "kg" over "kg" and no
       figure would be in the wrong system, so the net would pass it: two columns headed by the same bare unit. */
    const bare = texts.filter((h) => h in UNIT_TABLE);
    if (new Set(bare).size < bare.length) note(where, `th twice "${bare.join(", ")}"`);
  }
  let n;
  [html, n] = cut(html, MARKED); asStated += n;
  [html] = cut(html, NOT_TEXT);
  html = html.replace(/<input\b[^>]*>/g, " ");
  /* Chunk by block element: the text a reader reads as one piece. */
  const parts = [];
  let last = 0, tag = "top";
  for (const m of html.matchAll(BLOCK)) {
    parts.push([tag, html.slice(last, m.index)]);
    tag = m[2] ?? "br";
    last = m.index + m[0].length;
  }
  parts.push([tag, html.slice(last)]);
  const net = NET[sys], cand = CAND[sys];
  const after = dualAfter(sys), before = dualBefore(sys), tAfter = twinAfter(sys), tBefore = twinBefore(sys);
  for (const [tg, raw] of parts) {
    let text = decode(raw);
    if (!text) continue;
    chunks++;
    if (tg === "text" || tg === "title") drawn[tg]++;
    QUOTED_FIGURES.forEach((q, i) => { if (text.search(q.re) >= 0) quotedSeen.add(i); });
    INCH_FIGURES.forEach((q, i) => { if (text.search(q.re) >= 0) inchSeen.add(i); });
    for (const q of STATED) text = text.replace(q.re, " ");
    for (const h of text.matchAll(HEIGHT_AS_DISTANCE)) heights.push(`${where}: ${tg} "${h[0]}"`);
    const spans = RESIDUALS.flatMap((r, k) => [...text.matchAll(r.re)].map((m) => [m.index, m.index + m[0].length, k]));
    for (const h of text.matchAll(net)) {
      const i = h.index, head = text.slice(0, i);
      let tail = text.slice(i + h[0].length);
      if (h[2] === "ft") { const x = INCHES.exec(tail); if (x) tail = tail.slice(x[0].length); }
      if (after.test(tail) || before.test(head) || tAfter.test(tail) || tBefore.test(head)) continue;
      const r = spans.find(([s, e]) => i >= s && i < e);
      if (r) { residualSeen.set(r[2], (residualSeen.get(r[2]) ?? 0) + 1); continue; }
      note(where, `${tg} "${text.slice(Math.max(0, i - 40), i + h[0].length + 12)}"`);
    }
    if (sys === "SI") for (const h of text.matchAll(INCH_NET)) {
      const head = text.slice(0, h.index), tail = text.slice(h.index + h[0].length), p = PREPOSITION.exec(tail);
      if (p) { const w = /^\s[a-z]/.test(p[0]) ? p[0].trim() : "a figure or a quotation"; prepSeen.set(w, (prepSeen.get(w) ?? 0) + 1); continue; }
      if (after.test(tail) || before.test(head) || tAfter.test(tail) || tBefore.test(head)) continue;
      note(where, `${tg} inch "${text.slice(Math.max(0, h.index - 40), h.index + h[0].length + 12)}"`);
    }
    for (const h of text.matchAll(cand)) {
      const e = noPair.get(h[1]) ?? { n: 0, ex: `${where}: "${text.slice(Math.max(0, h.index - 40), h.index + h[0].length + 10)}"` };
      e.n++; noPair.set(h[1], e);
    }
  }
}

/* CHG-060: what each chart drawn since the last call was given. An axis title, or an axis's tick unit, names its unit
   in brackets ("Range (nm)", "mass (lb), at zero fuel"), whole ("N") or last ("all-up kg"); a unit of the other
   system there is noted as a figure in it is. A tooltip draws only under a pointer, so its formatters are called on the
   middle row of the chart's data, each series's figure as Recharts hands it over, and what they return is read as text. */
const charts = { n: 0, drone: 0, titles: 0, tips: 0, tipsDrone: 0 }, rawTips = [];
const htmlEsc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* CHG-060: a chart's figures move with its title. Each chart on the US page is set beside the same chart on the SI page.
   Where an axis's title names a unit on one page and its pair on the other, the figure the axis shows for the row that
   reaches furthest along it, as its ticks print it, is that pair's factor apart; where the title is the same, the figure
   is the same. A title that converts over figures that do not is what the text checks cannot see. The factor is the
   table's, which units.mjs holds to NIST SP 811; the tonne, which the table does not pair, is 1,000 kg (SP 811 B.8).
   The bound is half the nearest pair to 1 (kW and hp, 1.341) in log: a figure left unconverted is at least that far
   off, and the ticks' own rounding is far less (the check prints the furthest it found). */
const PAIR_T = { t: { to: "lb", k: 1000 / 0.45359237 } };
const TWIN_BOUND = Math.log(745.6998715822702 / 1000) / -2;
const twins = new Map(), twinBad = [], moved = { conv: 0, same: 0, worst: 0, at: "" };
const titleOf = (a) => {
  const t = typeof a.label === "object" ? a.label?.value : a.label;
  return { title: typeof t === "string" ? t.trim() : "", unit: typeof a.unit === "string" ? a.unit.trim() : "" };
};
const brackets = (t) => [...t.matchAll(/\(([^()]+)\)/g)].map((m) => m[1].trim());
function pairOf(s, i) {
  for (const [a, b] of [[brackets(s.title), brackets(i.title)], [[s.unit], [i.unit]], [s.title.split(/\s+/), i.title.split(/\s+/)]]) {
    if (a.length !== b.length) continue;
    const j = a.findIndex((x, n) => x !== b[n]);
    if (j < 0) continue;
    const p = UNIT_TABLE[a[j]] ?? PAIR_T[a[j]], q = UNIT_TABLE[b[j]] ?? PAIR_T[b[j]];
    return { u: a[j], v: b[j], k: p?.to === b[j] ? p.k : q?.to === a[j] ? 1 / q.k : null };
  }
  return null;
}
const rowsOf = (c) => [...(Array.isArray(c.data) ? c.data : []), ...c.series.flatMap((x) => (Array.isArray(x.data) ? x.data : []))];
function fieldsOf(c, a) {
  if (typeof a.dataKey === "string") return [a.dataKey];
  if ((a.kind === "YAxis") === (c.layout === "vertical")) return [];
  const id = (a.kind === "YAxis" ? a.yAxisId : a.xAxisId) ?? 0;
  return c.series.filter((x) => typeof x.dataKey === "string" && ((a.kind === "YAxis" ? x.yAxisId : x.xAxisId) ?? 0) === id).map((x) => x.dataKey);
}
function shown(a, v) {
  if (typeof a.tickFormatter !== "function") return v;
  const m = /^(-?[\d.]+(?:e[-+]?\d+)?)\s*([kM]?)/.exec(String(a.tickFormatter(v, 0)).replace(/,/g, "").replace(/−/g, "-").trim());
  return m ? +m[1] * (m[2] === "k" ? 1e3 : m[2] === "M" ? 1e6 : 1) : NaN;
}
function twin(cS, cI, where) {
  if (!cS || cS.name !== cI.name || cS.axes.length !== cI.axes.length) { twinBad.push(`${where}: a ${cI.name} with no twin on the SI page`); return; }
  cI.axes.forEach((aI, n) => {
    const aS = cS.axes[n], tS = titleOf(aS), tI = titleOf(aI), p = pairOf(tS, tI);
    if (p && p.k == null) { twinBad.push(`${where}: axis "${tS.title || tS.unit}" against "${tI.title || tI.unit}", units that do not pair`); return; }
    const want = p ? p.k : 1, rS = rowsOf(cS), rI = rowsOf(cI);
    for (const f of fieldsOf(cS, aS)) {
      let j = -1, best = 0;
      rS.forEach((r, m) => { const v = Math.abs(Number(r?.[f])); if (Number.isFinite(v) && v > best) { best = v; j = m; } });
      if (j < 0 || !rI[j]) continue;
      const dS = shown(aS, Number(rS[j][f])), dI = shown(aI, Number(rI[j][f]));
      if (!Number.isFinite(dS) || !Number.isFinite(dI) || dS === 0) continue;
      const q = dI / dS / want, off = q > 0 ? Math.abs(Math.log(q)) : Infinity;
      if (p) moved.conv++; else moved.same++;
      if (off > moved.worst) { moved.worst = off; moved.at = `${where.slice(4)} "${tI.title || tI.unit || f}"`; }
      if (off > TWIN_BOUND) twinBad.push(`${where}: "${tI.title || tI.unit || f}" ${f} reads ${dI} against ${dS} on the SI page, ${(dI / dS).toPrecision(4)} apart, want ${want.toPrecision(4)}`);
    }
  });
}

function readCharts(sys, where, Units) {
  const got = globalThis.__charts ?? [], drone = where.includes(" drone ");
  globalThis.__charts = [];
  const key = where.slice(sys.length + 1);
  if (sys === "SI") twins.set(key, got); else got.forEach((c, n) => twin(twins.get(key)?.[n], c, where));
  for (const c of got) {
    charts.n++; if (drone) charts.drone++;
    for (const a of c.axes) {
      for (const t of [typeof a.label === "object" ? a.label?.value : a.label, a.unit]) {
        if (typeof t !== "string" || !t.trim()) continue;
        charts.titles++;
        const named = [...t.matchAll(/\(([^()]+)\)/g)].map((m) => m[1].trim()).concat(t.trim(), t.trim().split(/\s+/).at(-1));
        if (named.some((u) => UNIT_TABLE[u]?.system === other[sys])) note(where, `axis "${t}"`);
      }
    }
    const tip = c.tip, rows = c.data ?? c.series.find((x) => Array.isArray(x.data))?.data ?? [];
    const row = rows[Math.floor(rows.length / 2)];
    if (!tip || !row) continue;
    const item = (dataKey, name) => ({ value: row[dataKey], name: name ?? dataKey, dataKey, payload: row });
    const items = c.series.some((x) => x.kind === "Scatter")
      ? c.axes.filter((a) => typeof a.dataKey === "string").map((a) => item(a.dataKey, a.name))
      : c.series.filter((x) => typeof x.dataKey === "string").map((x) => item(x.dataKey, x.name));
    const cat = c.axes.find((a) => typeof a.dataKey === "string" && (a.kind === "XAxis") !== (c.layout === "vertical"));
    const label = cat ? row[cat.dataKey] : row.name;
    let html;
    try {
      if (typeof tip.content === "function") html = renderToStaticMarkup(React.createElement(Units, null, tip.content({ active: true, payload: items, label })));
      else {
        const said = items.map((it) => { const r = tip.formatter ? tip.formatter(it.value, it.name, it, 0, items) : [it.value, it.name];
                                          return Array.isArray(r) ? r.filter((x) => x != null).join(" ") : r; });
        html = [tip.labelFormatter ? tip.labelFormatter(label, items) : label, ...said].map((t) => `<p>${htmlEsc(t)}</p>`).join("");
      }
    } catch (e) { note(where, `tooltip of a ${c.name} threw: ${e.message.slice(0, 60)}`); continue; }
    charts.tips++; if (drone) charts.tipsDrone++;
    for (const m of html.matchAll(/\d\.\d{8,}/g)) rawTips.push(`${where}: ${m[0]}`);
    scan(html, sys, `${where} tooltip`, false);
  }
}

/* CHG-061: two views draw only after something static markup never does. The Flight sim tab draws its flown view, its
   controls and its outcome once the worker's flight arrives, and until then reads "Integrating the flight…"; the trade
   tab draws its front, its ranking and its rejections once Run is pressed. So the gate read neither (N-186, N-189). The
   bundle seeds each with what it would hold: the flight the worker computes, by the worker's own code on the panel's
   own request, and the study Run computes, on the panel's own pools. A seed that stops matching fails the build. */
const SEED = {
  FlightPanel: ["useState({ run: null, error: null, pending: true })",
    "useState(() => globalThis.__flyNow({ model, scenarioArgs: args, declared, failed: [...failedMotors], scenery, impact, energy: energyModel }))"],
  TradePanel: ["  const run = () => {",
    "  if (study == null) setStudy(globalThis.__tradeNow({ mission, declared, pools, altitudeM }));\n  const run = () => {"],
};
const live = { flight: 0, trade: 0, designs: 0 };
let reply;
globalThis.self = { postMessage: (m) => { reply = m; } };
await import(pathToFileURL(join(process.cwd(), "src/classes/drone/flight-worker.js")).href);
const onFly = globalThis.self.onmessage;
delete globalThis.self;
globalThis.__flyNow = (req) => {
  if (!req.model) return { run: null, error: null, pending: true };
  globalThis.self = { postMessage: (m) => { reply = m; } };
  try { onFly({ data: { id: 1, ...req } }); } finally { delete globalThis.self; }
  live.flight++;
  return reply.error ? { run: null, error: reply.error, pending: false } : { run: reply.run, error: null, pending: false };
};
const { enumerateDesigns } = await import(pathToFileURL(join(process.cwd(), "src/classes/drone/trade.js")).href);
let study;
globalThis.__tradeNow = ({ mission, declared, pools, altitudeM }) => {
  /* Run's own options (TradePanel.jsx), restated: the study is a fixture here, any real one serves. */
  study ??= enumerateDesigns({ mission, declared, pools,
    options: { propellerMassG: 45, packOverhead: 0.15, altitudeM, maxCandidates: 6000 } });
  live.trade++; live.designs = study.designs.length;
  return study;
};

try {
  await build({ entryPoints: [join(dir, "entry.jsx")], outfile, bundle: true, format: "esm", platform: "node", jsx: "automatic",
    logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime"],
    plugins: [{ name: "recharts-shim", setup(b) {
      b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === SHIM ? { path: "recharts", external: true } : { path: SHIM }));
    } }, { name: "live-seed", setup(b) {
      b.onLoad({ filter: /[\\/](FlightPanel|TradePanel)\.jsx$/ }, (a) => {
        const s = readFileSync(a.path, "utf8"), [from, to] = SEED[a.path.match(/(\w+)\.jsx$/)[1]];
        if (s.split(from).length !== 2) throw new Error(`${a.path.match(/\w+\.jsx$/)[0]}: "${from.slice(0, 50)}" moved; the gate seeds there`);
        return { contents: s.replace(from, to), loader: "jsx" };
      });
    } }] });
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
          scan(html, sys, `${sys} aircraft ${id} ${type} ${mode}`);
          readCharts(sys, `${sys} aircraft ${id} ${type} ${mode}`, M.UnitSystemProvider);
        }
      }
    }
    /* The drone studio reads its address once, at import, so each tab is a fresh import of the same bundle. */
    const DTABS = [...readFileSync("src/classes/drone/DroneStudio.jsx", "utf8").slice(0, 60000).matchAll(/^\s*\["([a-z]+)",\s*"/gm)].map((m) => m[1]);
    for (const d of DTABS) {
      window.location.search = `?mode=drone&dtab=${d}&units=${sys}`;
      try {
        const m = await import(`${pathToFileURL(outfile).href}?d=${d}&u=${sys}`);
        const html = renderToStaticMarkup(React.createElement(m.UnitSystemProvider, null, React.createElement(m.DroneStudio)));
        if (d === "flight" && html.includes("drag to orbit")) liveSeen.flight++;
        if (d === "trade" && html.includes("this half is an opinion") && html.includes("Rejected")) liveSeen.trade++;
        scan(html, sys, `${sys} drone ${d}`);
        readCharts(sys, `${sys} drone ${d}`, m.UnitSystemProvider);
      } catch (e) { threw.push(`${sys}/drone/${d}: ${e.message.slice(0, 80)}`); }
    }
  }
  check("every page renders", threw.length === 0, threw.slice(0, 3).join(" | ") || `${pages} pages`);
  check("and the views that draw only live are read: the Flight sim tab's flown view, and a trade study's front, ranking and rejections (CHG-061)",
        liveSeen.flight === 2 && liveSeen.trade === 2 && live.flight >= 2 && live.designs > 0 && hover.n > 0,
        `flight ${liveSeen.flight} of 2 pages (${live.flight} flights flown), trade ${liveSeen.trade} of 2 (${live.designs} feasible designs); ${hover.n} hover titles read`);

  /* convertNode reads a cell's text as one run, and leaves a marked element alone. */
  const el = React.createElement;
  const run = renderToStaticMarkup(M.convertNode(el("th", null, "meets ", 2, " km?"), "IMP"));
  const kept = renderToStaticMarkup(M.convertNode(el("td", { "data-units": "as-stated" }, "55 lb = 24.947580 kg"), "SI"));
  check("a cell written in pieces converts as one run of text, and a marked one is left as written",
        run === "<th>meets 1.1 nm?</th>" && kept.includes("55 lb = 24.947580 kg"), `${run} · ${kept}`);
  const list = [...offenders].map(([k, n]) => `${k}${n > 1 ? ` ×${n}` : ""}`);
  check("no text on either page, prose, table, title or tile, carries a figure in the other system",
        list.length === 0, list.length ? `${list.length} sites: ${list.slice(0, 6).join(" | ")}` : `${chunks} pieces of text on ${pages} pages`);
  check("and the drawings are read as the text around them is: every label, tooltip and screen-reader label (CHG-059)",
        drawn.text > 0 && drawn.title > drawn.aria && drawn.aria > 0,
        `${drawn.text} labels, ${drawn.title - drawn.aria} tooltips, ${drawn.aria} screen-reader labels`);
  check("and the charts are read as the text around them is: every axis title, tick, legend, reference label and tooltip (CHG-060)",
        charts.n > charts.drone && charts.drone > 0 && charts.titles > 0 && charts.tips > charts.tipsDrone && charts.tipsDrone > 0,
        `${charts.n} charts (${charts.drone} in the drone studio), ${charts.titles} axis titles, ${charts.tips} tooltips (${charts.tipsDrone})`);
  /* A figure no formatter rounded prints as the binary float holds it: "0.6499999999999999", "3.9676796875", ten
     decimals or more. The longest a formatter writes is six, a drag coefficient's "0.061520". Eight lies between. */
  check("and no tooltip prints a figure as the float holds it: none runs to eight decimals (CHG-060)",
        rawTips.length === 0, rawTips.slice(0, 3).join(" | ") || `${charts.tips} tooltips`);
  check("and a chart's figures move with its title: on the US page each axis reads its SI twin's figure times its unit pair's factor, or the same figure where the title is the same",
        twinBad.length === 0 && moved.conv > 0 && moved.same > 0,
        twinBad.slice(0, 3).join(" | ") || `${moved.conv} axes that change unit, ${moved.same} that keep it; the furthest apart ${(100 * Math.expm1(moved.worst)).toFixed(2)} % (bound ${(100 * Math.expm1(TWIN_BOUND)).toFixed(1)} %), ${moved.at}`);
  const tblBad = [], tbl = { conv: 0, same: 0, worst: 0, worstAt: "" };
  for (const [key, p] of tableStore) {
    if (!p.SI || !p.IMP || p.SI.length !== p.IMP.length) { if (p.SI && p.IMP) tblBad.push(`${key}: ${p.SI.length} tables on the SI page, ${p.IMP.length} on the US`); continue; }
    p.SI.forEach((tS, ti) => tS.rows.forEach((rS, ri) => {
      const tI = p.IMP[ti], rI = tI.rows[ri];
      if (!rI || rI.length !== rS.length) return;
      rS.forEach((cS, ci) => {
        const uS = (tS.heads.length === rS.length && tS.heads[ci]) || (ci > 0 && rowUnit(rS)) || null;
        const uI = (tI.heads.length === rI.length && tI.heads[ci]) || (ci > 0 && rowUnit(rI)) || null;
        const a = figOf(cS), b = figOf(rI[ci]);
        if (!uS || !uI || a == null || b == null || a === 0) return;
        const at = `${key}: table ${ti + 1} row ${ri + 1} "${rS[0].slice(0, 30)}" column ${ci + 1}`;
        if (uS === uI) { tbl.same++; if (a !== b) tblBad.push(`${at} reads ${b} ${uI} against ${a} ${uS} on the SI page`); return; }
        if (UNIT_TABLE[uS]?.to !== uI) return;   // headings that disagree otherwise are the heading check's
        const off = Math.abs(Math.log(Math.abs(b) / Math.abs(a * UNIT_TABLE[uS].k)));
        tbl.conv++;
        if (off > tbl.worst) { tbl.worst = off; tbl.worstAt = `${at}, ${a} ${uS} to ${b} ${uI}`; }
        if (!(off <= TWIN_BOUND) || Math.sign(a) !== Math.sign(b)) tblBad.push(`${at} reads ${b} ${uI} against ${a} ${uS} on the SI page, want ${(a * UNIT_TABLE[uS].k).toPrecision(4)}`);
      });
    }));
  }
  check("and a table's figures move with its unit: on the US page a cell whose heading or row names a unit that changes reads its SI twin's figure times the pair's factor, and one whose unit stays reads the same figure (CHG-061)",
        tblBad.length === 0 && tbl.conv > 0 && tbl.same > 0,
        tblBad.slice(0, 4).join(" | ") || `${tbl.conv} cells that change unit, ${tbl.same} that keep it; the furthest apart ${(100 * Math.expm1(tbl.worst)).toFixed(2)} % (bound ${(100 * Math.expm1(TWIN_BOUND)).toFixed(1)} %), ${tbl.worstAt}`);
  check("and no height is written in km or nm, which the toggle reads as distances",
        heights.length === 0, heights.length ? [...new Set(heights)].slice(0, 3).join(" | ") : `${chunks} pieces of text`);
  const stale = RESIDUALS.filter((r, k) => !residualSeen.has(k)).map((r) => String(r.re));
  check("every pinned residual still occurs, so a fixed one leaves the list", stale.length === 0,
        stale.join(" | ") || RESIDUALS.map((r, k) => `${String(r.re).slice(1, 28)}… ×${residualSeen.get(k)}`).join(" · "));
  const unpinned = [...noPair].filter(([u]) => !(u in NO_PAIR) && !(u in NO_CONVERT));
  const gone = Object.keys(NO_PAIR).filter((u) => !noPair.has(u));
  check("every other-system unit with no pair in the table is pinned with its reason, and every pin still occurs",
        unpinned.length === 0 && gone.length === 0,
        [...unpinned.map(([u, e]) => `unpinned ${u} ×${e.n} (${e.ex})`), ...gone.map((u) => `gone ${u}`)].slice(0, 4).join(" | ")
          || [...noPair].map(([u, e]) => `${u} ×${e.n}`).join(", "));
  const unseen = QUOTED_FIGURES.map((q, i) => i).filter((i) => !quotedSeen.has(i)).map((i) => String(QUOTED_FIGURES[i].re).slice(0, 60));
  check("every QUOTED_FIGURES entry matches a rendered page, so a reworded sentence is noticed", unseen.length === 0,
        unseen.join(" | ") || `${QUOTED_FIGURES.length} entries`);
  const inchUnseen = INCH_FIGURES.map((q, i) => i).filter((i) => !inchSeen.has(i)).map((i) => String(INCH_FIGURES[i].re).slice(0, 60));
  check("every INCH_FIGURES entry matches a rendered page, and \"in\" left alone on the SI page is the preposition",
        inchUnseen.length === 0, inchUnseen.join(" | ")
          || `${INCH_FIGURES.length} entries; the preposition, by what follows: ${[...prepSeen].map(([w, n]) => `${w} ×${n}`).join(", ")}`);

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
  if (process.argv.includes("--all")) {
    for (const l of list) console.log("      " + l);
    for (const [u, e] of noPair) console.log(`      no pair ${u} ×${e.n}: ${e.ex}`);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }

/* ── 4. THE AS-STATED MARKERS ARE PINNED ────────────────────────────── */
console.log("\n4. Every as-stated marker, file by file, with its reason");
const AS_STATED = {
  "src/classes/drone/DroneStudio.jsx": [6, "the class tab's rule tables: the two ceilings (55 lb beside 25 kg, the card's "
    + "whole point), the thresholds crossed beside the clause's own words, what each rule turns on, and the words with no "
    + "legal force as their documents define them; drone-regulatory.mjs holds every figure. Since CHG-056 also the mass "
    + "entered beside it in pounds (both systems already), and the next threshold's own figure and jurisdiction beside "
    + "the same threshold in the page's units"],
  "src/classes/drone/AvionicsPanel.jsx": [2, "a radio vendor's power convention and range conditions, quoted; the computed "
    + "and stated ranges beside them convert"],
  "src/classes/drone/MaterialsCard.jsx": [2, "each material's product form as its handbook designates it (MIL-HDBK-5J's "
    + "thickness ranges are part of the form's name), and the source's own table and page; the figures in the card convert"],
};
/* A quotation, as printed with the page's units in brackets (CHG-056). Marked where it is written, so pinned here. */
const AS_PRINTED = {
  "src/classes/aircraft/tabs.jsx": [6, "each default's source in Methods; 25.337(b)'s 50,000 lb, where its 2.5 floor binds; "
    + "the 3,800 lb the control-surface conventions were measured under; the pre-1996 rule's 66 ft/s; Part 25's 10 fps "
    + "sink, 25.473(a)(2) (CHG-057); a reference aircraft's designation, \"737-800/-800W (MTOW 172,500 lb)\", as its "
    + "ACAP or TCDS prints it (CHG-060)"],
  "src/classes/aircraft/charts.jsx": [1, "the same designation in the reality chart's tooltip (CHG-060)"],
  "src/classes/drone/DroneStudio.jsx": [2, "what the next threshold turns on, in its rule's words; NATO's 2 kg MICRO"],
  "src/classes/drone/build-fly/FlyTab.jsx": [1, "the airspeed audit finding F-101 was measured at"],
  "src/classes/aircraft/pilot-training/SourcesPanel.jsx": [1, "a handbook's relation, with its own constants in knots and feet"],
};
const found = {}, foundP = {};
/* Sorted, so the printed lists read the same on every file system (CHG-149). */
const walk = (d) => {
  for (const e of readdirSync(d).sort()) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.jsx?$/.test(e)) continue;
    const s = readFileSync(p, "utf8"), k = p.replace(/\\/g, "/");
    const n = (s.match(/<\w+(?:\s+\w+=\{[^{}]*\})*\s+data-units="as-stated"/g) || []).length;
    const m = (s.match(/<\w+(?:\s+\w+=\{[^{}]*\})*\s+data-units="as-printed"|<Printed\b/g) || []).length;
    if (n) found[k] = n;
    if (m) foundP[k] = m;
  }
};
walk("src");
const same = Object.keys({ ...found, ...AS_STATED }).every((f) => found[f] === AS_STATED[f]?.[0]);
check("the markers in src/ are exactly the pinned ones, each with its reason", same,
      Object.entries(found).map(([f, n]) => `${f.split("/").pop()} ${n}`).join(", ")
      + (same ? "" : ` (pinned: ${Object.entries(AS_STATED).map(([f, [n]]) => `${f.split("/").pop()} ${n}`).join(", ")})`));
check("and the rendered pages skip some, so a marker that stops reaching the page is noticed", asStated > 0,
      `${asStated} marked elements skipped`);
const sameP = Object.keys({ ...foundP, ...AS_PRINTED }).every((f) => foundP[f] === AS_PRINTED[f]?.[0]);
check("the as-printed markers in src/ are exactly the pinned ones, each with its reason", sameP,
      Object.entries(foundP).map(([f, n]) => `${f.split("/").pop()} ${n}`).join(", ")
      + (sameP ? "" : ` (pinned: ${Object.entries(AS_PRINTED).map(([f, [n]]) => `${f.split("/").pop()} ${n}`).join(", ")})`));
check("and the rendered pages carry them", asPrinted > 0, `${asPrinted} as-printed elements rendered`);

/* ── 5. "fps" IS THE FOOT PER SECOND ───────────────────────────────────
   Since CHG-057 the text pass converts "10 fps" to m/s. A frame rate written the same way would convert as a speed and
   pass every check above, so every figure src/ writes in fps outside a comment is pinned, file by file. */
console.log("\n5. Every figure written in fps is a speed");
const FPS = {
  "src/classes/aircraft/tabs.jsx": [2, "the gear tile's sink speed: Part 25's as printed, Part 23's through Q"],
  "src/engine/gear/sink-speed.js": [3, "23.473(d)'s 7 and 10 fps bounds, in the Part 23 sink note, which no page shows"],
  "src/data/drone-components.js": [2,"a camera's video modes (\"720p@30fps\"), glued to the figure, which the "
    + "text pass never reads (it needs a space)"],
};
const fpsFound = {};
const walkFps = (d) => {
  for (const e of readdirSync(d).sort()) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) { walkFps(p); continue; }
    if (!/\.jsx?$/.test(e)) continue;
    const s = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|\s)\/\/.*$/gm, "$1");
    const n = (s.match(/(?:\d|\})\s?fps\b|\bu="fps"/g) || []).length;
    if (n) fpsFound[p.replace(/\\/g, "/")] = n;
  }
};
walkFps("src");
const sameF = Object.keys({ ...fpsFound, ...FPS }).every((f) => fpsFound[f] === FPS[f]?.[0]);
check("every figure src/ writes in fps is pinned with what it is, so a frame rate is noticed", sameF,
      Object.entries(fpsFound).map(([f, n]) => `${f.split("/").pop()} ${n}`).join(", ")
      + (sameF ? "" : ` (pinned: ${Object.entries(FPS).map(([f, [n]]) => `${f.split("/").pop()} ${n}`).join(", ")})`));

console.log("");
console.log(fail ? `STUDIO UNITS GATE FAILED: ${fail} check(s)` : `STUDIO UNITS GATE PASSED (${pass} checks)`);
process.exit(fail ? 1 : 0);
