/* =====================================================================
   UNITS — one table, applied in one place
   =====================================================================
   The eVTOL studio had a SI/IMP switch and the aircraft and drone
   studios did not, because the converter was an object built inside
   App.jsx's component body and could not be imported. This is that
   decision extracted, so all three studios read one table.

   IT CONVERTS IN BOTH DIRECTIONS, which the eVTOL switch never had to.
   The aircraft studio already displays some quantities in IMPERIAL by
   choice — wing loading in lb/ft², speeds in kt, range in nm, frame
   pitch in inches — because the sources those come from are imperial.
   A switch that only went SI -> IMP would leave those untouched and the
   sheet would be half one system and half the other. So every unit
   declares which system it belongs to and is converted when the reader
   asks for the other one.

   THE CONVERSION IS APPLIED IN `Kpi`, NOT AT 97 CALL SITES. Both studios
   render their numbers through the same component, and every call passes
   the unit it is already labelling the value with. Editing 97 sites by
   hand would mean 97 chances to attach the wrong converter to a number —
   the failure this tool exists to avoid — whereas one table keyed by the
   unit string is checkable, and `validation/units.mjs` checks it.

   ANYTHING NOT IN THE TABLE IS LEFT ALONE, deliberately. An unknown unit
   passes through with its value and its label untouched, so the worst
   case is a quantity that does not convert rather than one that converts
   wrongly and is labelled as though it had. Dimensionless ratios, angles,
   electrical quantities, times and rpm are listed explicitly in
   NO_CONVERT so that "not converted" is a recorded decision rather than
   an omission nobody noticed.
   ===================================================================== */

/* system: which of the two a unit belongs to. `to`: its counterpart.
   `k`: multiply by this to reach the counterpart. Exact factors, since
   every one of these is defined rather than measured. */
export const UNIT_TABLE = Object.freeze({
  /* ── mass ── */
  "kg":      { system: "SI",  to: "lb",     k: 1 / 0.45359237 },
  "g":       { system: "SI",  to: "oz",     k: 1 / 28.349523125 },
  "lb":      { system: "IMP", to: "kg",     k: 0.45359237 },
  "oz":      { system: "IMP", to: "g",      k: 28.349523125 },
  /* ── length ── */
  "m":       { system: "SI",  to: "ft",     k: 1 / 0.3048 },
  "mm":      { system: "SI",  to: "in",     k: 1 / 25.4 },
  "km":      { system: "SI",  to: "nm",     k: 1 / 1.852 },
  "ft":      { system: "IMP", to: "m",      k: 0.3048 },
  "in":      { system: "IMP", to: "mm",     k: 25.4 },
  "nm":      { system: "IMP", to: "km",     k: 1.852 },
  /* ── area ── */
  "m²":      { system: "SI",  to: "ft²",    k: 1 / 0.09290304 },
  "ft²":     { system: "IMP", to: "m²",     k: 0.09290304 },
  /* ── speed ── */
  "m/s":     { system: "SI",  to: "kt",     k: 3600 / 1852 },
  "kt":      { system: "IMP", to: "m/s",    k: 1852 / 3600 },
  "kt EAS":  { system: "IMP", to: "m/s EAS", k: 1852 / 3600 },
  "m/s EAS": { system: "SI",  to: "kt EAS",  k: 3600 / 1852 },
  /* N-180 (CHG-057): the foot per second and the foot per minute, as 14 CFR 25.341 and 25.473 and the handbooks print
     them ("56.0 ft/sec EAS", "10 fps", "730 fpm"). Each converts to m/s, and m/s goes on converting to the knot, so
     these four are one-way: they share m/s with kt at a factor that is not a power of ten. units.mjs allows that only
     for units it defines itself as one quantity (the holder's decision, 2026-12-03). NIST SP 811 (2008) App. B.8: a
     foot per second is 0.3048 m/s and a foot per minute 0.00508 m/s, both exact. "fps" is the foot per second here;
     studio-units.mjs lists every source line that writes a figure in it, so a frame rate would be noticed. */
  "ft/s":    { system: "IMP", to: "m/s",    k: 0.3048 },
  "fps":     { system: "IMP", to: "m/s",    k: 0.3048 },
  "ft/min":  { system: "IMP", to: "m/s",    k: 0.3048 / 60 },
  "fpm":     { system: "IMP", to: "m/s",    k: 0.3048 / 60 },
  /* ── force, pressure, power, energy ── */
  "N":       { system: "SI",  to: "lbf",    k: 1 / 4.4482216152605 },
  "kN":      { system: "SI",  to: "lbf",    k: 1000 / 4.4482216152605 },
  "N·m":     { system: "SI",  to: "lbf·ft", k: 1 / (4.4482216152605 * 0.3048) },
  "kN·m":    { system: "SI",  to: "lbf·ft", k: 1000 / (4.4482216152605 * 0.3048) },
  "MN·m":    { system: "SI",  to: "lbf·ft", k: 1e6 / (4.4482216152605 * 0.3048) },
  /* force per length: the shear flow round a fuselage section (F4). */
  "N/m":     { system: "SI",  to: "lbf/in", k: 0.0254 / 4.4482216152605 },
  "kN/m":    { system: "SI",  to: "lbf/in", k: 1000 * 0.0254 / 4.4482216152605 },
  /* ── areal loading: FORCE per area and MASS per area are different
     quantities and now have different imperial names ──────────────────
     "lb/ft²" used to be the imperial counterpart of N/m², while kg/m² was
     left unconverted because a single "lb/ft²" key cannot mean both: the
     two differ by g, so mapping both onto it would make the round-trip
     come back a factor of 9.807 out. That was recorded honestly in
     NO_CONVERT, but it left wing loading -- the aircraft classes' own
     m/S, in kg/m² -- showing SI to an imperial reader.

     The ambiguity is in the NAME, not in the arithmetic, so the fix is to
     stop using one name for two quantities. "lbf/ft²" is force per area
     and "lbm/ft²" is mass per area; both are standard, and with them the
     table is a strict bijection again, which is what convertDisplay's
     round-trip assumes. Anyone reading "lb/ft²" in aerospace normally
     means lbf/ft², so that quantity keeps its factor unchanged and only
     its label is made explicit. */
  "N/m²":    { system: "SI",  to: "lbf/ft²", k: 0.09290304 / 4.4482216152605 },
  "kg/m²":   { system: "SI",  to: "lbm/ft²", k: 0.09290304 / 0.45359237 },
  "MPa":     { system: "SI",  to: "ksi",    k: 1 / 6.894757293168361 },
  "kW":      { system: "SI",  to: "hp",     k: 1000 / 745.6998715822702 },
  "W":       { system: "SI",  to: "hp",     k: 1 / 745.6998715822702 },
  "lbf":     { system: "IMP", to: "N",      k: 4.4482216152605 },
  "lbf/in":  { system: "IMP", to: "N/m",    k: 4.4482216152605 / 0.0254 },
  "lbf·ft":  { system: "IMP", to: "N·m",    k: 4.4482216152605 * 0.3048 },
  "lbf/ft²": { system: "IMP", to: "N/m²",   k: 4.4482216152605 / 0.09290304 },
  "lbm/ft²": { system: "IMP", to: "kg/m²",  k: 0.45359237 / 0.09290304 },
  "ksi":     { system: "IMP", to: "MPa",    k: 6.894757293168361 },
  "hp":      { system: "IMP", to: "kW",     k: 745.6998715822702 / 1000 },
  /* N-180 (CHG-056): five pairs the text carried and the table lacked, so the toggle passed them by. NIST SP 811 (2008)
     App. B.8; each is exact from the pound, the foot, the inch and the horsepower. Shaft horsepower is the mechanical
     horsepower, 550 ft·lbf/s, so it shares the kilowatt with hp at the same factor. The US gallon is 231 in³. */
  "shp":     { system: "IMP", to: "kW",     k: 745.6998715822702 / 1000 },
  "psi":     { system: "IMP", to: "kPa",    k: 6.894757293168361 },
  "kPa":     { system: "SI",  to: "psi",    k: 1 / 6.894757293168361 },
  "lb/h":    { system: "IMP", to: "kg/h",   k: 0.45359237 },
  "kg/h":    { system: "SI",  to: "lb/h",   k: 1 / 0.45359237 },
  "lb/hp":   { system: "IMP", to: "kg/kW",  k: 0.45359237 / 0.7456998715822702 },
  "kg/kW":   { system: "SI",  to: "lb/hp",  k: 0.7456998715822702 / 0.45359237 },
  "US gal":  { system: "IMP", to: "L",      k: 3.785411784 },
  "L":       { system: "SI",  to: "US gal", k: 1 / 3.785411784 },
  /* ── specific energy ── */
  "Wh/kg":   { system: "SI",  to: "Wh/lb",  k: 0.45359237 },
  "Wh/lb":   { system: "IMP", to: "Wh/kg",  k: 1 / 0.45359237 },
  /* ── power loading (CHG-060) ── the matching chart's y axis. The light aircraft's is power per WEIGHT, P/W in hp/lb,
     as the light-aircraft sources print it; the others' is power per MASS, P/m in W/kg, and the drone studio's specific
     power is the same W/kg. The two differ by g, as wing loading's two do (lbf/ft² and lbm/ft² above), and are kept
     apart the same way: the hp/lb pairs with the watt per newton and the W/kg with the horsepower per pound-mass. NIST
     SP 811 (2008) App. B.8, each factor exact: the horsepower is 550 ft·lbf/s, 745.699 871 582 270 W from the foot and
     the pound-force; the pound-force is 4.448 221 615 260 5 N; the pound is 0.453 592 37 kg. */
  "hp/lb":   { system: "IMP", to: "W/N",    k: 745.6998715822702 / 4.4482216152605 },
  "W/N":     { system: "SI",  to: "hp/lb",  k: 4.4482216152605 / 745.6998715822702 },
  "W/kg":    { system: "SI",  to: "hp/lbm", k: 0.45359237 / 745.6998715822702 },
  "hp/lbm":  { system: "IMP", to: "W/kg",   k: 745.6998715822702 / 0.45359237 },
});

/* Not converted, and each for a reason. Listed rather than left out so a
   reader can tell a deliberate decision from an oversight. */
export const NO_CONVERT = Object.freeze({
  "": "no unit",
  "%": "a ratio is the same number in any system",
  "% MAC": "a position expressed as a fraction of the mean aerodynamic chord",
  "fraction": "dimensionless",
  "t/c": "thickness-to-chord, dimensionless",
  "M_dd": "a Mach number, dimensionless",
  "M": "Mach, dimensionless",
  "°": "an angle; degrees are used in both systems",
  "deg": "an angle",
  "min": "time is not a system-dependent unit here",
  "s": "time",
  "ms": "time",
  "h": "time",
  "rpm": "revolutions per minute is used in both systems",
  "rpm/V": "motor velocity constant, quoted this way by every vendor",
  "Nm/A": "torque constant, quoted this way by every vendor",
  "A": "electrical",
  "V": "electrical",
  "Ah": "electrical charge",
  "Wh": "energy; the imperial alternative (BTU) is not used in this field",
  "mΩ": "electrical resistance",
  "Ω": "electrical resistance",
  "dBm": "logarithmic power, dimensionless ratio to 1 mW",
  "dBi": "antenna gain, a ratio",
  "MHz": "frequency",
  "mW": "electrical",
  "KCAS": "calibrated airspeed in knots; airspeeds are published and flown in knots in both systems (pilot training)",
  "× W": "a multiple of the aircraft weight, dimensionless (pilot training)",
  "× Vs1": "a multiple of the 1-g stall speed, dimensionless (pilot training)",
  "gal": "US gallons of avgas, the unit fuel is uplifted in and the unit of the handbook's 6 lb/gal density (pilot training)",
  "°/s": "a rate of turn in degrees per second, the same in both systems (pilot training flight sheet)",
});

export const SYSTEMS = Object.freeze(["SI", "IMP"]);

/* How many decimals a formatted string is carrying, so the converted
   number is shown to the same precision rather than to whatever
   toFixed's default happens to be. */
function decimalsOf(text) {
  const m = /\.(\d+)/.exec(text);
  return m ? m[1].length : 0;
}

/* The unit of the last digit a plain number string states: "8.31" 0.01, "0.1" 0.1, "124" 1. The trailing zeros of a
   whole number are ambiguous (NIST SP 811, 2008, Sec. 7.9: "1200 m" against "1.200 km"). They are read as significant
   up to the third figure and as placeholders past it: "200" is 1 ("200 nm" is not 400 km), "450" 1, "45,000" 100,
   "27,300" 100, "13,010" 10. No figure in a sizing tool is good past its third or fourth, and reading every zero as
   significant would write a 45,000 ft ceiling as 13,716.0 m. */
function lastDigitOf(cleaned) {
  const bare = cleaned.replace(/^[-+]/, "");
  if (bare.includes(".")) return 10 ** -(bare.length - bare.indexOf(".") - 1);
  const digits = bare.replace(/^0+/, "").length;
  if (!digits) return 1;                                         // "0"
  const zeros = /0*$/.exec(bare)[0].length;
  return 10 ** Math.max(0, Math.min(zeros, digits - 3));
}

/* N-184 (CHG-058): ROUND THE DECIMAL, NOT THE BINARY. NIST SP 811 (2008) App. B.7.1, after ISO 31-0, drops digits by
   three rules: dropped digits that begin with less than 5 leave the last kept digit; a 5 followed by any digit above 0
   raises it by 1 (and so, by its own example, does a first dropped digit above 5); a 5 followed by zeros alone, an exact
   tie, leaves it if even and raises it if odd, so that "the final digit is always even". Until CHG-058 toFixed rounded
   the binary product and Math.round took a tie up: 9.25 in is exactly 234.95 mm, its binary product is 234.9499..., and
   the SI page read 234.9 mm where the rules give 235.0; 75 in (1,905 mm, kept to tens) read 1,910 where they give 1,900.
   The product is read to 14 significant digits first. A double holds 15.9, and the figure and the factor, each made
   from its definition in at most three operations, put the product within a few units of its 16th digit, so a product
   of 14 or fewer significant digits is recovered exactly. Every exact tie is one (the kept digits and a 5; no figure here
   keeps more than eight), whether the factor ends (25.4) or not: 13.5 kt × 1852/3600 is exactly 6.945 m/s. A product of
   more digits lying within 5 parts in 10^14 of a tie is taken as the tie; its last kept digit can then differ by one
   from the exact rounding, far below anything the figure states. e: the power of ten of the last digit kept. */
function roundAt(n, e) {
  const [mant, ex] = Math.abs(n).toExponential(13).split("e");
  const digits = mant.replace(".", "");                       // |n| = digits × 10^(ex - 13), fourteen of them
  const cut = Number(ex) + 1 - e;                             // how many lie at or above the kept digit
  let kept;
  if (cut >= digits.length) kept = digits + "0".repeat(cut - digits.length);   // nothing to drop
  else {
    const dropped = cut > 0 ? digits.slice(cut) : "0".repeat(-cut) + digits;
    const k = cut > 0 ? Number(digits.slice(0, cut)) : 0;     // under 10^14, so exact
    const half = dropped[0] === "5" && !/[1-9]/.test(dropped.slice(1));      // rule 3: exactly a half
    kept = String(half ? k + (k % 2) : dropped[0] >= "5" ? k + 1 : k);       // rules 3, 2, 1
  }
  kept = kept.replace(/^0+(?=\d)/, "");
  if (e < 0) { kept = kept.padStart(1 - e, "0"); kept = `${kept.slice(0, e)}.${kept.slice(e)}`; }
  else if (kept !== "0") kept += "0".repeat(e);
  return (n < 0 ? "-" : "") + kept;
}

/* Convert an ALREADY FORMATTED display string.

   Returns the original untouched whenever anything is uncertain: an
   unknown unit, a value that is not a number ("—", "n/a"), or a unit
   already in the requested system. A value that does not convert is a
   small annoyance; a value converted with the wrong factor and labelled
   as though it were right is the thing this must never do. */
/* lastDigit (optional, CHG-055): the unit of the value's last digit, in place of the one read from it. convertText
   passes the finer of a range's two ends, so both ends convert to the same precision. */
export function convertDisplay(value, unit, system = "SI", lastDigit = undefined) {
  /* " kg" and "kg" are the same unit. One call site pads its label for
     spacing, and a lookup on the raw string silently declined to convert
     it — found by the gate, which is the only reason it was ever noticed.
     The padding is preserved on the way out so the layout is unchanged. */
  const key = String(unit ?? "").trim();
  const padL = String(unit ?? "").match(/^\s*/)[0];
  const padR = String(unit ?? "").match(/\s*$/)[0];
  const spec = UNIT_TABLE[key];
  if (!spec || spec.system === system) return { value, unit };

  const text = String(value);
  const cleaned = text.replace(/[\s, ]/g, "");
  if (!/^[-+]?\d*\.?\d+$/.test(cleaned)) return { value, unit };   // not a plain number

  const n = Number(cleaned) * spec.k;
  if (!Number.isFinite(n)) return { value, unit };

  /* AS MANY FIGURES AS THE VALUE WARRANTS (N-171, N-173, CHG-055). NIST SP 811 (2008) Sec. B.7.2: a converted value
     is rounded "to the number of significant digits that is consistent with the maximum possible rounding error of the
     unconverted numerical value". Its example converts 36 ft to 11.0 m: not 11 m, which discards what "36" says, and
     not 10.97 m, which says more than "36" does. As a rule: the converted value's last digit is the largest power of
     ten not above the original's last digit times the factor. 36 ft: 1 ft × 0.3048 = 0.30 m, so tenths, 11.0 m.
     Until CHG-055 the author's decimals were kept whatever the factor. Through a large factor that invented figures:
     8.31 MN·m read "6129141.46 lbf·ft", nine from three (now 6,129,000). Through a small one it lost them: a 411 W
     hover power read "1 hp" (now 0.551) and a 3.0 g radio "0.1 oz" (now 0.106). */
  const step = lastDigit ?? lastDigitOf(cleaned);
  const e = Math.floor(Math.log10(step * Math.abs(spec.k)) + 1e-9);
  const dp = Math.max(0, -e);
  const out = roundAt(n, e);   // by B.7.1 (N-184, CHG-058); a zero keeps its decimals: "0.0 nm" is "0.0 km"
  const m = Number(out);
  /* Keep a thousands separator if the original had one — dropping it
     would make a converted mass harder to read than the one it replaced. Add one where the rounding reached tens or
     more on a figure of five digits, and where an original under 1,000 had no digit group to show its style: the
     studios write figures with fmt, which groups from 1,000, so "910 kg" is "2,006 lb" beside "1,707 kg" as
     "3,763 lb". An original of 1,000 or more written without one ("4598 kW") is its author's style and stays so. */
  const grouped = /[, ]/.test(text) || (e > 0 && Math.abs(m) >= 1e4)   // and one rounded to tens or more
    || (Math.abs(Number(cleaned)) < 1000 && Math.abs(m) >= 1000);
  return { value: grouped ? Number(out).toLocaleString("en-US", {
    minimumFractionDigits: dp, maximumFractionDigits: dp }) : out, unit: padL + spec.to + padR };
}

/* A figure a view is ruled in (CHG-059), as text: "5 m" on its own system's page, "5 m ≈ 16 ft" on the other's. The
   ruling does not change with the page, so the figure reads as drawn and its value there follows after "≈" (ui-kit's
   Ruled says why not "="). A string, so a caption in an <svg>, which no text pass walks, and a hover title can carry
   it as a drawing's label does (CHG-061). */
export function ruledText(v, u, system = "SI") {
  const c = convertDisplay(v, u, system);
  return c.unit === u ? `${v} ${u}` : `${v} ${u} ≈ ${c.value} ${c.unit}`;
}

/* Every unit this build displays, for the gate to check against. */
export function isKnownUnit(unit) {
  const key = String(unit ?? "").trim();
  return key in UNIT_TABLE || key in NO_CONVERT;
}

/* Convert a string that already carries its unit — "78,797 kg", "2,960 nm".

   The studios' header strips build value and label into one string
   rather than passing them to `Kpi` separately, and those are the most
   prominent numbers on the page: a toggle that left them alone would
   show a sheet reading "78,797 kg" beside "173,718 lb". Rather than
   restructure those call sites, the unit is recovered from the end of
   the string.

   Longest match first, so "kt EAS" is not mistaken for "kt" and "m/s"
   is not mistaken for "s". A string whose tail matches nothing known is
   returned untouched, the same safe failure as everywhere else. */
const UNITS_BY_LENGTH = Object.keys(UNIT_TABLE).sort((a, b) => b.length - a.length);

export function convertLabelled(text, system = "SI") {
  const s = String(text ?? "");
  for (const u of UNITS_BY_LENGTH) {
    if (!s.endsWith(u)) continue;
    const head = s.slice(0, s.length - u.length);
    /* The character before the unit must not be a letter, or "in" would
       match the end of "Robin" and "m" the end of "trim". */
    if (/[A-Za-z0-9]$/.test(head.trimEnd()) && !/\s$/.test(head)) continue;
    const { value, unit } = convertDisplay(head.trim(), u, system);
    if (unit === u && value === head.trim()) return s;          // nothing changed
    return `${value} ${unit}`;
  }
  return s;
}

/* ── QUANTITIES IN RUNNING TEXT (N-171, CHG-055) ────────────────────────
   Kpi converts its own value and unit, and Q converts a quantity its call site names. Everything else — table cells,
   headings, sub-lines, card titles — stayed in the units it was written in, and the imperial page of the aircraft
   studio carried about 570 SI figures across 17 of its 28 tabs. Converting each at its call site would mean hundreds
   of chances to attach the wrong unit to a number.

   The earlier objection to a pass over finished text still holds, and is met rather than waived. It was that such a
   pass finds the "g" of a load factor ("2.50 g manoeuvre limit") and the preposition "in" and converts them. So the
   units a text pass may convert are the table's units LESS the ones that are also words or symbols here (TEXT_EXCLUDED,
   each with its reason), a figure must stand alone (not "PW127N", not "A320"), and it must be separated from its unit
   by one space, and not follow a multiplication sign ("×1.33 to 45,000 ft" is a factor and a height, not a range of
   heights). A component that holds such text converts it (Table, Kpi's sub-line, Card's title), and a call site
   that must keep the text as written says so (convert={false}). A quantity already given in both systems,
   "30.7 kN (6,902 lbf)", is left as it is. */
export const TEXT_EXCLUDED = Object.freeze({
  "g": "a load factor is written in g (\"2.50 g manoeuvre limit\"); only the call site knows it is not grams",
  "oz": "the counterpart of g, excluded with it",
  "in": "the English preposition (\"the 5 in 'stratum'\"); a length in inches converts only inside an INCH_FIGURES "
    + "phrase (CHG-057), or at a call site that names the unit (Q)",
  "W": "the aircraft weight (W/S, \"1.2 × W\")",
  "L": "a letter in a model's name (\"Zlin Z 242 L\"); the litre is in the table for the US gallon's sake (CHG-056)",
});
const TEXT_UNITS = UNITS_BY_LENGTH.filter((u) => !(u in TEXT_EXCLUDED));
const escRe = (u) => u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NUM_RE = String.raw`[-−]?\d[\d,]*(?:\.\d+)?`;
const UNIT_RE = TEXT_UNITS.map(escRe).join("|");
/* A range is "a to b", "a–b", or (CHG-056) "a-b" with no spaces, "20-25 ft", "1,000-3,000 nm". A model number is not
   one, "ATR 72-600, 200 nm", because no unit follows its second half. */
const textRe = (units) => new RegExp(String.raw`(?<![\p{L}\p{N}.,_/\-×÷*^])(${NUM_RE})(?:(\s?(?:to|–|—)\s?|-)(${NUM_RE}))?[ \u00a0\u202f](${units})(?![\p{L}\p{N}/·²³])`, "gu");
const TEXT_RE = textRe(UNIT_RE);
/* The same, with the inch: used only inside an INCH_FIGURES phrase, where "in" is known to be the unit (CHG-057). */
const INCH_TEXT_RE = textRe(`${UNIT_RE}|in`);

/* A LIST UNDER ONE UNIT (CHG-056): "800, 1,200 and 1,800 m", "100 or 200 nm". Converting the figure the unit follows and
   not the others read "800, 1,200 and 5,910 ft" and "100 or 370 km": every figure in a list converts, or none does.
   Only "and" or "or" makes a list; "M 0.80, 35,000 ft" is a Mach number and a height. */
/* Grouped in threes or not at all, so the comma of "20, and 30 m" stays a separator rather than joining the number. */
const UNUM_RE = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const LIST_TAIL_RE = new RegExp(String.raw`(?<![\p{L}\p{N}.,_/\-×÷*^])((?:${UNUM_RE},\s)*${UNUM_RE},?\s(?:and|or)\s)$`, "u");
const LIST_ITEM_RE = new RegExp(String.raw`(${UNUM_RE})(,\s(?:and\s|or\s)?|\s(?:and|or)\s)`, "gu");
/* FEET AND INCHES (CHG-056): "27 ft 2 in" is one length. "27 ft" converted alone read "8.2 m 2 in". */
const FT_IN_RE = /^[ \u00a0](\d+(?:\.\d+)?)[ \u00a0]in(?![\p{L}\p{N}])/u;
/* What joins the figures of a range or a list, for the guard that finds a quantity already given in both systems. */
const JOIN_RE = String.raw`(?:\s?(?:to|–|—)\s?|-|,\s(?:and\s|or\s)?|\s(?:and|or)\s)`;

/* The second half of a quantity given in both systems: any unit of the other system, and shaft horsepower, which the
   table does not list because nothing converts to it ("2,299.2 kW (3,083 shp)"). */
const otherUnitsRe = (system) => [...TEXT_UNITS.filter((u) => UNIT_TABLE[u].system !== system), "shp"].map(escRe).join("|");

const convertSigned = (num, unit, system, lastDigit) => {
  const neg = num.startsWith("−");
  const r = convertDisplay(neg ? num.slice(1) : num, unit, system, lastDigit);
  return { value: (neg ? "−" : "") + r.value, unit: r.unit };
};

/* Every quantity in a string, in the requested system. Text with nothing to convert comes back as it was.
   lastDigit (optional): the unit of every figure's last digit, from a caller that knows it. Text cannot show that a
   trailing zero is significant: "8,730 kg" read alone is tens of kilograms (19,250 lb); written by compliance.js,
   which rounds to the kilogram, it is kilograms (19,246 lb). */
export function convertText(text, system = "SI", lastDigit = undefined) {
  return prose(text, system, lastDigit, false);
}

/* A figure QUOTED from a document or a rule (N-176, N-177; CHG-056). The user's decision (2026-12-02) is "as printed,
   with the page's units in brackets": the figure stays as the document prints it, so a reader checking the source
   finds it there, and the page's own units follow it. On the SI page "2,550 lb" reads "2,550 lb (1,157 kg)"; on the US
   page it reads as printed. The figures it finds, the ones it leaves, and the rounding are convertText's. */
export function annotateText(text, system = "SI", lastDigit = undefined) {
  return prose(text, system, lastDigit, true);
}

/* QUOTED FIGURES IN TEXT THAT ARRIVES AS A STRING (N-176, N-177; CHG-056). Text written in a JSX file marks a quoted
   figure where it is written (data-units="as-printed", or Printed). A warning, an engine note or a cell is a string
   built in a .js file, several of them registered, and cannot carry a marker; these phrases are its quoted figures,
   each with its source. convertText annotates them wherever it meets them, as annotateText does: as printed, the page's
   units in brackets. "stated" is a passage already in both systems, left as written. The lookbehinds hold each figure to
   its sentence, so the same number computed elsewhere still converts. studio-units.mjs fails on an entry no page shows. */
export const QUOTED_FIGURES = Object.freeze([
  { re: /(?<=(?:×1\.33 to|approval to|1\.67 above) )45,000 ft/g, source: "14 CFR 25.365(d), the altitude its two factors divide at" },
  { re: /(?<=min\(12\.5 c̄, )350 ft(?=\))/g, source: "14 CFR 25.341(a)(3): H runs from 30 ft to 350 ft" },
  { re: /(?<=25\.415, )\d+ kt/g, source: "14 CFR 25.415(a): the ground-gust speed" },
  { re: /(?<=\b(?:above|below) )10,000 ft/g, source: "14 CFR 91.117(a): 250 kt below 10,000 ft MSL" },
  { re: /\b(?:35|50) ft(?= (?:screen|point)\b)/g, source: "14 CFR 25.113 and 25.125: the take-off and landing screen heights" },
  { re: /(?<=2\.5 above )50,000 lb/g, source: "14 CFR 25.337(b): 2.1 + 24,000/(W + 10,000) reaches 2.5 at W = 50,000 lb" },
  { re: /(?<=\bnone over )3,800 lb/g, source: "the four light singles the control-surface conventions were measured on (control-surfaces.js)" },
  { re: /(?<=POH quotes \d+% at )[\d,]+ ft/g, source: "Cessna 172S POH p.ii: 75 % power at 8,500 ft" },
  { re: /(?<=stall at \d+ KCAS, )[\d,]+ lb/g, source: "Cessna 172S POH Fig. 5-3 (p. 5-12)" },
  { re: /(?<=which ends at )24,000 ft|24,000 ft(?=, where the class's piston power lapse)/g, source: "Loftin, NASA RP-1060 Fig. 6.28, where its curve ends" },
  { re: /(?<=\b(?:ATR (?:42|72)-600|Dash 8-400)(?: block fuel| trip fuel)?, )[\d,]+ nm/g, source: "the ATR and De Havilland Canada factsheet missions" },
  { re: /(?<=manufacturers quote )100 or 200 nm/g, source: "the business-jet brochures' NBAA alternates" },
  { re: /(?<=\bx(?:hpesys|lgnose|apu) )[\d.]+ ft|(?<=\bx[hv]tail centroid, )[\d.]+ ft|(?<=\bxcabin, ½\(xshell1\+xshell2\) = )[\d.]+ ft|(?<=the fixed cockpit weight, )[\d.]+ ft of [\d.]+ ft|(?<=\bx(?:LGmain|eng) )[\d.]+ ft against xwing [\d.]+ ft|(?<=\bvariant of the same deck uses )[\d.]+ ft/g,
    source: "the TASOPT 737-800 deck's stations (balance.js). Until CHG-059 only xhpesys, xfix and xLGmain were here, and the SI page converted the rest as the tool's own figures, \"xeng 15.85 m against xwing 18.940 m\" (N-185)" },
  { re: /(?<=fuselage bottom )1\.27–1\.55 m|(?<=, top )5\.05–5\.51 m/g, source: "Boeing 737-7 ACAP §2.3.1" },
  { re: /(?<=code-letter bands, )15 to 80 m/g, source: "ICAO Annex 14 Vol. I Table 1-1, as the corpus transcribes it" },
  { re: /800, 1,200 and 1,800 m, agree with NASA\/TM-20250002858 Table 10 \(2,625, 3,937 and 5,906 ft\)/g, how: "stated", source: "ICAO's bands beside NASA's feet, already in both systems" },
  { re: /(?<=\bonly )56\.0 ft\/s(?= at sea)/g, source: "14 CFR 25.341(a)(5)(i): 56.0 ft/sec EAS at sea level, the reference gust velocity (N-180)" },
]);

/* LENGTHS IN INCHES IN TEXT (N-182; CHG-057). "in" is a word as well as a unit, so the text pass leaves it alone
   (TEXT_EXCLUDED): "0.7 in the climb", "6 in series", "1.32 in 25.335(a)(2)". The SI page went on showing every length a
   string gave in inches. These phrases say where "in" is the inch, each with its source; inside one, the pass reads it
   as a unit. "printed": a figure quoted from a document or a catalogue, kept as printed with the page's units in
   brackets, as QUOTED_FIGURES keeps one. "computed": the tool's own figure, which converts. Text written in a JSX file
   names its unit at the call site instead (Q). studio-units.mjs fails on an SI page that shows a length in inches
   outside them, and on an entry no page shows; an entry's later alternatives are the same sentence's other states. */
export const INCH_FIGURES = Object.freeze([
  { re: /\b\d+(?:\.\d+)?(?:-\d+)? in(?=(?:, mean \d+\.\d in)?: (?:Boeing IAS|FAA-H-8083-31B|ATCAS))|(?<=, mean )\d+\.\d in(?=: FAA-H-8083-31B)|(?<=outside the sourced )\d+-\d+ in(?= band)/g,
    how: "printed", source: "the fuselage frame and stringer pitches: Boeing IAS (NASA CR-2000-209337) Fig. 5-4, ATCAS 5.1, FAA-H-8083-31B Fig. 1-88" },
  { re: /(?<=Handbook \(Rev\. 4\) §1: )\d+ in(?=, fixed pitch)/g, how: "printed", source: "Cessna 172S POH §1: the propeller diameter" },
  { re: /(?<=\d rows × )\d+ in(?= \(factsheet)/g, how: "printed", source: "the ATR factsheet's cabin layout: the seat pitch FLOPS Eq 201-205 takes" },
  { re: /(?<=737-800's )\d+ in(?= by landing weight)/g, how: "printed", source: "the 737-800's main-gear oleo stroke, which the business jet's default is scaled from" },
  { re: /(?<=CR-166173 App\. B: [^·]*?\bstringer )\d+(?:\.\d+)? in(?=, rib )|(?<=CR-166173 App\. B: [^·]*?, rib )\d+(?:\.\d+)? in/g,
    how: "printed", source: "NASA CR-166173 App. B: the stringer and rib pitches of the panels the wing layout takes (wing-structure.js), under the structure tab's planform (CHG-059)" },
  { re: /(?<=published table \()[^()]*?\d in[^()]*(?=\))|(?<=clamped at the )10 in(?= end)|(?<=it starts at )10 in(?= and)/g,
    how: "printed", source: "ArduPilot Copter, Setting up for tuning: the parameters by propeller size, in inches" },
  { re: /\b\d+(?:\.\d+)? (?:in x \d+(?:\.\d+)? in|mm x \d+(?:\.\d+)? mm)(?= (?:· )?[a-z][a-z0-9]*\b)/g,
    how: "printed", source: "a propeller's catalogue label, diameter x pitch (src/data/drone-propellers.js; 7 of 262 in millimetres)" },
  { re: /\b\d\.\d{3} in(?=, assumed\b)|(?<=frame pitch lands at )\d+(?:\.\d+)? in/g,
    how: "computed", source: "the aircraft's own lengths: the assumed minimum gauge (wing-structure.js, thicknessM) and the frame pitch" },
  { re: /(?<=\bfor a )\d+(?:\.\d+)? in(?= propeller\b)|(?<=\bthis propeller is )\d+(?:\.\d+)? in|(?<=\brotors, )\d+(?:\.\d+)? in(?= propellers\b)|(?<=\bneeds about )\d+ in(?= rotors\b)|(?<=largest measured propeller of )\d+(?:\.\d+)? in/g,
    how: "computed", source: "the drone's propeller diameter (autopilot.js) and the rotor size a mass needs (classify.js)" },
]);

function quotedSpans(s) {
  const spans = [];
  for (const q of QUOTED_FIGURES) for (const m of s.matchAll(q.re)) spans.push([m.index, m.index + m[0].length, q.how ?? "printed", false]);
  for (const q of INCH_FIGURES) for (const m of s.matchAll(q.re)) spans.push([m.index, m.index + m[0].length, q.how, true]);
  spans.sort((x, y) => x[0] - y[0]);
  const out = [];
  let end = -1;
  for (const sp of spans) if (sp[0] >= end) { out.push(sp); end = sp[1]; }
  return out;
}

function prose(text, system, lastDigit, annotate) {
  const s = String(text ?? "");
  const spans = quotedSpans(s);
  if (!spans.length) return textPass(s, system, lastDigit, annotate);
  let out = "", at = 0;
  for (const [a, b, how, inch] of spans) {
    out += textPass(s.slice(at, a), system, lastDigit, annotate)
      + (how === "stated" ? s.slice(a, b)
        : textPass(s.slice(a, b), system, lastDigit, how === "computed" ? annotate : true, inch ? INCH_TEXT_RE : TEXT_RE));
    at = b;
  }
  return out + textPass(s.slice(at), system, lastDigit, annotate);
}

function textPass(text, system, lastDigit, annotate, re = TEXT_RE) {
  const s = String(text ?? "");
  let out = "", done = 0;
  for (const m of s.matchAll(re)) {
    if (m.index < done) continue;
    const q = quantityAt(s, m, system, lastDigit, annotate, done);
    if (!q) continue;
    out += s.slice(done, q.start) + q.text;
    done = q.end;
  }
  return out + s.slice(done);
}

/* One quantity, from the match of its last figure and its unit: where it starts and ends in s, and what replaces it; or
   null to leave it as written. floor: where the text already rewritten ends, which a list may not reach back past. */
function quantityAt(s, m, system, lastDigit, annotate, floor) {
  const [all, a, sep, b, unit] = m;
  const spec = UNIT_TABLE[unit];
  if (!spec || spec.system === system) return null;
  let start = m.index, end = m.index + all.length, list = null, inches = null;
  if (sep === undefined) {
    const t = LIST_TAIL_RE.exec(s.slice(0, start));
    if (t && t.index >= floor) { list = [...t[1].matchAll(LIST_ITEM_RE)].map((x) => [x[1], x[2]]); start = t.index; }
    else if (unit === "ft") { const fi = FT_IN_RE.exec(s.slice(end)); if (fi) { inches = fi[1]; end += fi[0].length; } }
  }
  /* "2 × 1,846 kW" is a count of engines times a power and converts; "22 × 13 mm" is a stator's two dimensions under
     one unit, and converting the second alone would read "22 × 0.512 in". Text cannot tell the two apart beyond a
     single-digit count, so anything else before a "×" is left for its call site (and studio-units.mjs finds it). */
  const times = /(\d[\d,.]*)\s*×\s*$/.exec(s.slice(0, start));
  if (times && !/^[1-9]$/.test(times[1])) return null;
  const other = otherUnitsRe(spec.system), after = s.slice(end), before = s.slice(0, start);
  // Already in both systems: "30.7 kN (6,902 lbf)", "2,299.2 kW (3,083 shp)", "20-25 ft (6.1-7.6 m)", or the SI figure in
  // brackets after the imperial one, "1,060 lb (481 kg)".
  if (new RegExp(String.raw`^\s*\(\s*${NUM_RE}(?:${JOIN_RE}${NUM_RE})*\s?(?:${other})\s*\)`).test(after)) return null;
  if (new RegExp(String.raw`${NUM_RE}\s?(?:${other})\s*\(\s*$`).test(before)) return null;
  // Already in both systems by an equation, "6,460 kg = 14,242 lb" (CHG-056): converted, it read "6,460 kg = 6,460 kg".
  // The other side must be this unit's own counterpart, so "174,200 lb ≈ 7,200 ft" (a mass and a field length) is not.
  const twin = escRe(spec.to);
  if (new RegExp(String.raw`^\s*[=≈]\s*${NUM_RE}\s?${twin}(?![A-Za-z²³·/])`).test(after)) return null;
  if (new RegExp(String.raw`${NUM_RE}\s?${twin}\s*[=≈]\s*$`).test(before)) return null;
  const last = (v) => lastDigitOf(v.replace(/[−,]/g, ""));
  let v;
  if (inches !== null) {
    // One length to the inch: 27 ft 2 in is 27.17 ft, and an inch is 0.0254 m, so hundredths, 8.28 m.
    const x = convertDisplay(String(Number(a.replace(/,/g, "")) + Number(inches) / 12), "ft", system, lastDigit ?? last(inches) / 12);
    v = `${x.value} ${x.unit}`;
  } else if (list) {
    // Every figure of a list to the finest one's precision, as a range's two ends are.
    const figs = [...list.map(([n]) => n), a];
    const step = lastDigit ?? Math.min(...figs.map(last));
    const xs = figs.map((n) => convertSigned(n, unit, system, step));
    v = list.map(([, j], i) => xs[i].value + j).join("") + `${xs[xs.length - 1].value} ${xs[0].unit}`;
  } else if (sep === undefined) {
    const x = convertSigned(a, unit, system, lastDigit);
    v = `${x.value} ${x.unit}`;
  } else {
    // Both ends of a range to the finer end's precision: "70,400 to 86,332 kg" is not "155,200 to 190,329 lb".
    const step = lastDigit ?? Math.min(last(a), last(b));
    const x = convertSigned(a, unit, system, step), y = convertSigned(b, unit, system, step);
    v = `${x.value}${sep}${y.value} ${x.unit}`;
  }
  return { start, end, text: annotate ? `${s.slice(start, end)} (${v})` : v };
}

/* The unit a column heading names, "Fuel (kg)" or a bare "kg", if it is one a text pass may convert; else null. */
export function headingUnit(text) {
  if (typeof text !== "string") return null;
  const ok = (u) => (u in UNIT_TABLE && !(u in TEXT_EXCLUDED) ? u : null);
  return ok(text.trim()) ?? ok(((/\(([^()]+)\)\s*$/.exec(text) || [])[1] || "").trim());
}

/* A column heading: "Fuel (kg)" or a bare "kg" names the unit its column is in, and follows it. A table that converts
   its headings must convert the bare figures under them with the same unit (Table does), or the heading would say lb
   over numbers still in kg. */
export function convertHeading(text, system = "SI") {
  if (typeof text !== "string") return text;
  const swap = (u) => {
    const spec = UNIT_TABLE[u];
    return spec && !(u in TEXT_EXCLUDED) && spec.system !== system ? spec.to : null;
  };
  const whole = swap(text.trim());
  if (whole) return text.replace(text.trim(), whole);
  return text.replace(/\(([^()]+)\)/g, (all, u) => { const t = swap(u.trim()); return t ? `(${t})` : all; });
}

/* ── CHARTS (N-171 part 4, CHG-060) ──────────────────────────────────────────────────────────────────────────────────
   A chart draws numbers, not strings, so no text pass reaches its axes, and until CHG-060 every chart was drawn in the
   units its data came in on both pages: the light aircraft's matching chart in lbf/ft² and hp/lb on the SI page, the
   airliner's in kg/m² on the US one. A chart converts at its call site instead, as a drawing does (CHG-059). chartAxis
   names the unit an axis is drawn in on the page and the factor that takes the data there. A chart whose ticks
   numberAxis draws gives it the factor and keeps its data; one whose ticks Recharts or niceTicks picks scales its data
   (s), so the ticks are round numbers of the page's unit: 400 kg/m² is 81.93 lbm/ft², which no tick should read. fmt
   converts a figure the chart prints, formatted in the data's unit, by convertDisplay, so a tooltip reads as the same
   quantity does in a table beside the chart. On the page in the data's own system the factor is 1, the unit is the
   data's, and fmt returns the figure it is given: that page draws exactly as before. */
export function chartAxis(unit, system = "SI") {
  const key = String(unit ?? "").trim(), spec = UNIT_TABLE[key];
  const conv = !!spec && spec.system !== system, k = conv ? spec.k : 1;
  return { unit: conv ? spec.to : key, k, conv,
           s: (x) => (conv && Number.isFinite(x) ? x * k : x),
           fmt: (text) => (conv ? convertDisplay(text, key, system).value : text) };
}

/* An axis title that ends in its unit, "Range (nm)": the title on this page, with chartAxis's unit, factor and fmt. */
export function chartTitle(text, system = "SI") {
  const s = String(text ?? ""), m = /\(([^()]+)\)\s*$/.exec(s);
  const ax = chartAxis(m ? m[1] : "", system);
  return { ...ax, title: ax.conv ? `${s.slice(0, m.index)}(${ax.unit})${s.slice(m.index + m[0].length)}` : s };
}
