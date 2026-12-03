/* =====================================================================
   UNITS — every factor exact, and no unit quietly unhandled
   =====================================================================
   A unit converter is the easiest place in a tool like this to be
   confidently wrong: the number changes, the label changes, and nothing
   looks broken. So the factors are checked against their DEFINITIONS
   rather than against each other, and the set of units the interface
   actually displays is checked against the table, so a new one cannot
   appear unhandled and unnoticed.

   THE FACTORS ARE EXACT, NOT APPROXIMATE. The pound, the foot, the inch
   and the nautical mile are all DEFINED in SI terms — 0.45359237 kg,
   0.3048 m, 25.4 mm, 1852 m — so every conversion here closes to machine
   precision and is checked to 1e-12. A tolerance of "about a percent"
   would hide a transposed digit.

   ROUND-TRIPPING IS THE SHARPEST TEST: convert to the other system and
   back, and the original number must return. That catches a reciprocal
   used the wrong way round, which is the single most likely error and
   the one that looks most plausible on screen.
   ===================================================================== */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { UNIT_TABLE, NO_CONVERT, convertDisplay, isKnownUnit } from "../src/lib/units.js";

const fails = [];
let passes = 0;
const check = (ok, label, detail) => {
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail) console.log("          " + detail);
  ok ? passes++ : fails.push(label);
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

console.log("UNITS GATE");
console.log("=".repeat(78));

/* ── 1. THE DEFINED FACTORS ─────────────────────────────────────────── */
console.log("\n-- each factor against the definition of the unit --");
const DEFINED = [
  ["kg", "lb", 1 / 0.45359237, "the pound is DEFINED as 0.45359237 kg"],
  ["m", "ft", 1 / 0.3048, "the foot is DEFINED as 0.3048 m"],
  ["mm", "in", 1 / 25.4, "the inch is DEFINED as 25.4 mm"],
  ["km", "nm", 1 / 1.852, "the nautical mile is DEFINED as 1852 m"],
  ["m²", "ft²", 1 / (0.3048 * 0.3048), "area follows the foot, squared"],
  ["m/s", "kt", 3600 / 1852, "a knot is one nautical mile per hour"],
  /* N-180 (CHG-057): one-way, to m/s (below). NIST SP 811 (2008) App. B.8. */
  ["ft/s", "m/s", 0.3048, "a foot per second: the foot is DEFINED as 0.3048 m"],
  ["fps", "m/s", 0.3048, "fps is the foot per second, as 14 CFR 25.473 prints it"],
  ["ft/min", "m/s", 0.3048 / 60, "a foot per minute is 0.00508 m/s exactly"],
  ["fpm", "m/s", 0.3048 / 60, "fpm is the foot per minute, as the C172S POH prints it"],
];
for (const [from, to, k, why] of DEFINED) {
  const spec = UNIT_TABLE[from];
  check(!!spec && spec.to === to && near(spec.k, k, 1e-12),
    `${from} -> ${to} is exact`, `${spec ? spec.k : "missing"} against ${k} — ${why}`);
}

/* A worked case a reader can check by hand, so the table is not just
   self-consistent but produces the number a person expects. */
/* The displayed precision follows the value as written. Since CHG-055 it
   is rounded as NIST SP 811 (2008) Sec. B.7.2 rounds a converted value:
   the last digit is the largest power of ten within the original's last
   digit times the factor. 0.01 kg is 0.022 lb, so hundredths; a whole
   number stays whole. */
const t = convertDisplay("1000.00", "kg", "IMP");
/* Tolerance is half the last DISPLAYED digit, not machine epsilon: the
   exact value is 2204.62262 and two decimals is what the reader sees. */
check(t.unit === "lb" && near(Number(t.value), 2204.62262, 0.005),
  "1000.00 kg displays as 2204.62 lb", `${t.value} ${t.unit} (exact 2204.62262)`);
/* "1000" kg: its trailing zeros are read as significant to the third
   figure only (units.js, lastDigitOf), so its last digit is 10 kg, which
   is 22 lb, and it reads 2200 lb. Before CHG-055 it read 2205. */
const whole = convertDisplay("1000", "kg", "IMP");
check(whole.value === "2200",
  "and a whole number stays whole rather than growing decimals", `${whole.value} lb`);
const f = convertDisplay("100.0", "m", "IMP");
check(f.unit === "ft" && near(Number(f.value), 328.1, 0.05),
  "100.0 m displays as 328.1 ft", `${f.value} ${f.unit}`);

/* ── 2. ROUND TRIP ──────────────────────────────────────────────────── */
console.log("\n-- every pair round-trips, which a flipped reciprocal cannot --");
const missing = Object.entries(UNIT_TABLE).filter(([, s2]) => !UNIT_TABLE[s2.to]);
check(missing.length === 0, "every counterpart is itself a unit in the table",
  missing.map(([u, s2]) => `${u} -> ${s2.to}`).join(", ") || "no dangling counterparts");

/* Round-trip only TRUE inverse pairs. kN -> lbf -> N is deliberate and
   correct: the imperial side has no kilo-prefix in use, so the return
   trip lands on the base SI unit. The VALUE is right; only the prefix
   differs, and requiring symmetry there would force a fake "klbf". */
let bad = [];
for (const [unit, spec] of Object.entries(UNIT_TABLE)) {
  const back = UNIT_TABLE[spec.to];
  if (back.to !== unit) continue;                    // prefix pair, checked below
  if (!near(spec.k * back.k, 1, 1e-12)) bad.push(`${unit}<->${spec.to}: ${spec.k * back.k}`);
}
check(bad.length === 0, "k(a->b) * k(b->a) = 1 for every true inverse pair",
  bad.slice(0, 3).join(" | ") || "a flipped reciprocal cannot survive this");

/* ONE-WAY UNITS (N-180, CHG-057; the holder's decision, 2026-12-03). The foot per second and the foot per minute
   convert to m/s, and m/s converts on to the knot, not back to them. They are not prefix pairs, and their trip is
   checked below on its own terms. */
const ONE_WAY = ["ft/s", "fps", "ft/min", "fpm"];
const prefix = Object.entries(UNIT_TABLE).filter(([u, s2]) => UNIT_TABLE[s2.to].to !== u && !ONE_WAY.includes(u));
const prefixBad = prefix.filter(([u, s2]) => {
  const back = UNIT_TABLE[s2.to];
  const ratio = s2.k * back.k;                       // must be a clean power of ten
  return !near(Math.log10(ratio) - Math.round(Math.log10(ratio)), 0, 1e-9);
});
check(prefixBad.length === 0,
  "and every prefix pair differs from unity by an exact power of ten",
  prefix.map(([u, s2]) => `${u}->${s2.to}`).join(", ") || "none");

/* A one-way unit's trip out and on lands on the knot: ft/s -> m/s -> kt. The product of the two legs must be the unit
   in knots as defined here, from the foot, the minute and the nautical mile, so a wrong factor on either leg fails. */
const KT_PER = { "ft/s": 0.3048 * 3600 / 1852, "fps": 0.3048 * 3600 / 1852, "ft/min": 0.3048 * 60 / 1852, "fpm": 0.3048 * 60 / 1852 };
const owBad = ONE_WAY.filter((u) => {
  const s = UNIT_TABLE[u], on = s && UNIT_TABLE[s.to];
  return !s || s.system !== "IMP" || !on || on.to !== "kt" || !near(s.k * on.k, KT_PER[u], 1e-12);
});
check(owBad.length === 0, "and each one-way unit is imperial and lands on the knot at its defined factor",
  owBad.join(", ") || ONE_WAY.map((u) => `${u} -> m/s -> kt ${KT_PER[u].toPrecision(6)}`).join(", "));

const sysBad = Object.entries(UNIT_TABLE).filter(([, s]) => !["SI", "IMP"].includes(s.system));
check(sysBad.length === 0, "every unit declares which system it belongs to",
  sysBad.map(([u]) => u).join(", ") || "all declared");

/* ── 3. IT CONVERTS BOTH WAYS ───────────────────────────────────────── */
console.log("\n-- both directions, because this interface already mixes them --");
const imp = convertDisplay("120.5", "kt", "SI");
check(imp.unit === "m/s" && near(Number(imp.value), 62.0, 0.1),
  "an IMPERIAL source quantity converts when SI is asked for",
  `120.5 kt -> ${imp.value} ${imp.unit} — the aircraft studio publishes speeds in knots`);
const same = convertDisplay("120.5", "kt", "IMP");
check(same.value === "120.5" && same.unit === "kt",
  "and is left exactly alone when it is already in the asked-for system");

/* ── 4. THE SAFE FAILURE ────────────────────────────────────────────── */
console.log("\n-- what it does when it does not know --");
const dash = convertDisplay("—", "kg", "IMP");
check(dash.value === "—" && dash.unit === "kg",
  "a non-numeric placeholder is never converted", "an em dash stays an em dash");
const unknown = convertDisplay("42.0", "furlongs", "IMP");
check(unknown.value === "42.0" && unknown.unit === "furlongs",
  "an UNKNOWN unit passes through with its label intact",
  "a value that fails to convert is a small annoyance; one converted with "
  + "the wrong factor and labelled as correct is the thing to avoid");
const grouped = convertDisplay("78,797", "kg", "IMP");
check(/,/.test(grouped.value) && near(Number(grouped.value.replace(/,/g, "")), 173717, 1),
  "a grouped number keeps its separator", `78,797 kg -> ${grouped.value} lb`);
const dp = convertDisplay("3.00", "m", "IMP");
check(decimals(dp.value) === 2, "and the original number of decimals is preserved",
  `3.00 m -> ${dp.value} ft`);
function decimals(s) { const m = /\.(\d+)/.exec(String(s)); return m ? m[1].length : 0; }

/* ── 5. NOTHING THE INTERFACE SHOWS IS UNHANDLED ────────────────────── */
console.log("\n-- every unit the studios display is accounted for --");
const roots = ["src/classes/aircraft", "src/classes/drone", "src/classes"];
const seen = new Map();
const walk = (dir) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.jsx?$/.test(e)) continue;
    const src = readFileSync(p, "utf8");
    for (const m of src.matchAll(/unit="([^"]*)"/g)) {
      if (!seen.has(m[1])) seen.set(m[1], p);
    }
  }
};
for (const r of roots) { try { walk(r); } catch { /* absent in some builds */ } }

const unhandled = [...seen.entries()].filter(([u]) => !isKnownUnit(u));
check(unhandled.length === 0,
  `all ${seen.size} literal unit strings are in the table or declared not-converted`,
  unhandled.length
    ? unhandled.map(([u, f]) => `"${u}" in ${f}`).slice(0, 5).join(" | ")
    : `${Object.keys(UNIT_TABLE).length} convertible, ${Object.keys(NO_CONVERT).length} deliberately not`);

check(Object.values(NO_CONVERT).every((why) => typeof why === "string" && why.length > 3),
  "and every not-converted unit says WHY, so it reads as a decision",
  "not an omission nobody noticed");

const overlap = Object.keys(UNIT_TABLE).filter((u) => u in NO_CONVERT);
check(overlap.length === 0, "no unit is both convertible and not-converted", overlap.join(", ") || "disjoint");

/* ── THE TABLE MUST BE A BIJECTION, AND NOTHING USED TO CHECK IT ───────
   The round-trip test above converts a unit out and back through its OWN
   pair, so it passes even when two different SI units both claim the same
   imperial name — each round-trips fine on its own. That is exactly what
   had happened: "lb/ft²" was the counterpart of N/m² (force per area),
   and kg/m² (MASS per area, which differs by g) could not be converted at
   all because the name it needed was taken. It sat in NO_CONVERT with an
   honest note, so wing loading showed SI to an imperial reader.

   Worse, while one name meant two things nothing could tell a correctly
   labelled force from a mislabelled mass — and paintPerArea, a paint mass
   per wetted area, was declared "lb/ft²" in two classes. Splitting the
   name into lbf/ft² and lbm/ft² is what exposed it.

   So: no two units may share a target. A name that means two quantities
   is not a unit, and the table is the only place that can refuse it. */
{
  /* SHARING A TARGET IS LEGITIMATE ONLY BETWEEN DECIMAL PREFIXES. N and
     kN both convert to lbf, W and kW both to hp, and N·m/kN·m/MN·m all to
     lbf·ft — same quantity, different prefix, and their factors differ by
     a power of ten. N/m² and kg/m² differed by 9.80665, which is not a
     prefix: it is g, and it is the fingerprint of one name being used for
     two different physical quantities. So the test is not "one source per
     target" but "any two sources for a target differ by a power of ten". */
  const byTarget = new Map();
  for (const [unit, spec] of Object.entries(UNIT_TABLE)) {
    if (!byTarget.has(spec.to)) byTarget.set(spec.to, []);
    byTarget.get(spec.to).push([unit, spec.k]);
  }
  const isDecimal = (r) => {
    const e = Math.log10(Math.abs(r));
    return Math.abs(e - Math.round(e)) < 1e-9;
  };
  /* ONE QUANTITY IN SEVERAL IMPERIAL UNITS (N-180, CHG-057). The knot, the foot per second and the foot per minute are
     all speeds and all convert to m/s; their factors differ by 0.5925 and by 60, which are not prefixes. They pass only
     because this gate defines each of them itself, from the foot, the minute and the nautical mile, and the table's
     factor must equal that definition. A unit not defined here that shares a counterpart off a power of ten still
     fails, which is what caught N/m² and kg/m² sharing lb/ft². */
  const ONE_QUANTITY = { "m/s": { "kt": 1852 / 3600, "ft/s": 0.3048, "fps": 0.3048, "ft/min": 0.3048 / 60, "fpm": 0.3048 / 60 } };
  const defined = (target, [u, k]) => !!ONE_QUANTITY[target] && u in ONE_QUANTITY[target]
    && near(k, ONE_QUANTITY[target][u], 1e-12);
  const collisions = [];
  for (const [target, sources] of byTarget) {
    for (let i = 1; i < sources.length; i++) {
      const ratio = sources[i][1] / sources[0][1];
      if (!isDecimal(ratio) && !(defined(target, sources[0]) && defined(target, sources[i]))) {
        collisions.push(`${sources[0][0]} and ${sources[i][0]} both -> ${target}, `
          + `factors differ by ${ratio.toPrecision(6)}, which is not a decimal prefix`);
      }
    }
  }
  check(collisions.length === 0,
    "units sharing a counterpart differ only by a decimal prefix, never by a quantity",
    collisions.join("; ")
      || `${Object.keys(UNIT_TABLE).length} units over ${byTarget.size} targets, every collision a prefix or one `
        + `quantity defined here (${Object.keys(ONE_QUANTITY["m/s"]).join(", ")} -> m/s)`);

  /* And every target is itself a key, or the round trip has nowhere to
     land. A one-way entry would convert out and never come back. */
  const orphans = Object.values(UNIT_TABLE).map((s) => s.to).filter((t) => !(t in UNIT_TABLE));
  check(orphans.length === 0,
    "and every counterpart is itself in the table, so the trip is closed",
    orphans.join(", ") || "every target resolves");
}

/* ── 6. THE SECOND LINE OF A TILE IS A DISPLAY TOO ──────────────────── */
console.log("\n-- no headline figure sits above a sub-line in the other system --");

/* Kpi converts its own value/unit pair, so the toggle needed no change
   at the call sites. Its `sub` line had no such route: it is free text,
   and a span written as `${fmt(spanM, 1)} m` went on saying metres while
   the figure above it switched to feet. The tile then read "6.56 ft"
   over "commanded 2.00 m" — two numbers side by side in two systems,
   which is worse than showing one system badly.

   This scans for the SHAPE of that bug: an interpolated value followed
   immediately by a convertible unit, inside a `sub` template literal.
   The fix is the Q component, which converts like Kpi does.

   WHY THIS IS A SOURCE SCAN AND NOT A CONVERTER. A pass over the
   finished text would find the `g` in "at 3.75 g ultimate" — a LOAD
   FACTOR, not a mass — and turn it into ounces. Only the call site knows
   which `g` it wrote, so the exemptions below are named, with the reason,
   exactly as NO_CONVERT names its own.

   SINCE CHG-055 (N-171) a sub-line IS also converted as text, by Kpi, through
   convertText, which may not touch g, oz, in or W (TEXT_EXCLUDED) and needs
   a figure standing alone. That pass is the net under this rule, not a
   reason to drop it: a unit named at its call site through Q is still the
   only way that cannot be misread, and validation/studio-units.mjs checks the
   rendered result. */
const SUB_EXEMPT = [
  { needle: "g ultimate",
    why: "load factor in g, not grams — converting it to ounces would be nonsense" },
  { needle: 'in "',
    why: 'the English preposition in `the N in "stratum"`, not inches' },
];

/* Longest token first, so "m/s" is not read as "m" and "kg/m²" is not
   read as "kg". A unit followed by / · or a superscript is part of a
   larger unit that this table does not convert, so it is not the bug. */
const TOKENS = Object.keys(UNIT_TABLE).sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
const RAW_IN_SUB = new RegExp(`\\}\\s*(?:${TOKENS})(?![A-Za-z0-9/·²³])`, "g");

const offenders = [];
const scanSubs = (dir) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) { scanSubs(p); continue; }
    if (!/\.jsx$/.test(e)) continue;
    const src = readFileSync(p, "utf8");
    src.split("\n").forEach((line, i) => {
      if (!/sub=\{/.test(line)) return;
      for (const lit of line.matchAll(/`[^`]*`/g)) {
        const text = lit[0];
        if (SUB_EXEMPT.some((x) => text.includes(x.needle))) continue;
        const hit = text.match(RAW_IN_SUB);
        if (hit) offenders.push(`${p}:${i + 1} ${hit[0].trim()}`);
      }
    });
  }
};
for (const r of roots) { try { scanSubs(r); } catch { /* absent in some builds */ } }

check(offenders.length === 0,
  "every quantity in a Kpi sub-line converts with the toggle, or is exempt with a reason",
  offenders.length ? offenders.slice(0, 5).join(" | ")
    : `${SUB_EXEMPT.length} named exemptions — ${SUB_EXEMPT.map((x) => x.why).join("; ")}`);

const kit = readFileSync("src/classes/ui-kit.jsx", "utf8");
check(/export function Q\(/.test(kit) && /convertDisplay\(v, u, system\)/.test(kit),
  "and the component they use converts through the same table as Kpi",
  "Q takes an already-formatted value and a named unit, so the author's decimals survive");

console.log("");
console.log(fails.length ? `UNITS GATE FAILED: ${fails.length} check(s)`
                         : `UNITS GATE PASSED (${passes} checks)`);
process.exit(fails.length ? 1 : 0);
