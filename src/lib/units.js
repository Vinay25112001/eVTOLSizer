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
  /* ── specific energy ── */
  "Wh/kg":   { system: "SI",  to: "Wh/lb",  k: 0.45359237 },
  "Wh/lb":   { system: "IMP", to: "Wh/kg",  k: 1 / 0.45359237 },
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
  const m = e > 0 ? Math.round(n / 10 ** e) * 10 ** e : n;   // a zero keeps its decimals: "0.0 nm" is "0.0 km"
  /* Keep a thousands separator if the original had one — dropping it
     would make a converted mass harder to read than the one it replaced. Add one where the rounding reached tens or
     more on a figure of five digits, and where an original under 1,000 had no digit group to show its style: the
     studios write figures with fmt, which groups from 1,000, so "910 kg" is "2,006 lb" beside "1,707 kg" as
     "3,763 lb". An original of 1,000 or more written without one ("4598 kW") is its author's style and stays so. */
  const grouped = /[, ]/.test(text) || (e > 0 && Math.abs(m) >= 1e4)   // and one rounded to tens or more
    || (Math.abs(Number(cleaned)) < 1000 && Math.abs(Number(m.toFixed(dp))) >= 1000);
  const out = m.toFixed(dp);
  return { value: grouped ? Number(out).toLocaleString("en-US", {
    minimumFractionDigits: dp, maximumFractionDigits: dp }) : out, unit: padL + spec.to + padR };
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
  "in": "the English preposition (\"the 5 in 'stratum'\")",
  "W": "the aircraft weight (W/S, \"1.2 × W\")",
});
const TEXT_UNITS = UNITS_BY_LENGTH.filter((u) => !(u in TEXT_EXCLUDED));
const escRe = (u) => u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NUM_RE = String.raw`[-−]?\d[\d,]*(?:\.\d+)?`;
const UNIT_RE = TEXT_UNITS.map(escRe).join("|");
const TEXT_RE = new RegExp(String.raw`(?<![\p{L}\p{N}.,_/\-×÷*^])(${NUM_RE})(?:(\s?(?:to|–|—)\s?)(${NUM_RE}))?[ \u00a0\u202f](${UNIT_RE})(?![\p{L}\p{N}/·²³])`, "gu");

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
  const s = String(text ?? "");
  return s.replace(TEXT_RE, (all, a, sep, b, unit, at) => {
    const spec = UNIT_TABLE[unit];
    if (!spec || spec.system === system) return all;
    /* "2 × 1,846 kW" is a count of engines times a power and converts; "22 × 13 mm" is a stator's two dimensions under
       one unit, and converting the second alone would read "22 × 0.512 in". Text cannot tell the two apart beyond a
       single-digit count, so anything else before a "×" is left for its call site (and studio-units.mjs finds it). */
    const times = /(\d[\d,.]*)\s*×\s*$/.exec(s.slice(0, at));
    if (times && !/^[1-9]$/.test(times[1])) return all;
    const other = otherUnitsRe(spec.system);
    // Already in both systems: "30.7 kN (6,902 lbf)", "2,299.2 kW (3,083 shp)", or the SI figure in brackets after the
    // imperial one, "1,060 lb (481 kg)".
    if (new RegExp(String.raw`^\s*\(\s*${NUM_RE}\s?(?:${other})\s*\)`).test(s.slice(at + all.length))) return all;
    if (new RegExp(String.raw`${NUM_RE}\s?(?:${other})\s*\(\s*$`).test(s.slice(0, at))) return all;
    if (sep === undefined) { const x = convertSigned(a, unit, system, lastDigit); return `${x.value} ${x.unit}`; }
    // Both ends of a range to the finer end's precision: "70,400 to 86,332 kg" is not "155,200 to 190,329 lb".
    const last = (v) => lastDigitOf(v.replace(/[−,]/g, ""));
    const step = lastDigit ?? Math.min(last(a), last(b));
    const x = convertSigned(a, unit, system, step), y = convertSigned(b, unit, system, step);
    return `${x.value}${sep}${y.value} ${x.unit}`;
  });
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
