/* =====================================================================
   PROVENANCE MUST DESCRIBE THE VALUE THE CODE ACTUALLY USES
   =====================================================================
   Asked whether the NASA reference aircraft are eVTOLs and whether this
   engine follows them correctly, the answer turned out to be yes on the
   physics and no on the documentation.

   NASA/TM-20210017971 Table 12 publishes four concept vehicles, and they
   are NOT all battery-electric: the tiltwing is TURBOELECTRIC and one
   side-by-side is hybrid. validation/nasa-configs.mjs states the rule
   correctly -- "Only the ALL-ELECTRIC columns are usable as sizing cases
   -- the turboshaft and turboelectric variants burn fuel, which this
   engine does not model" -- and the benchmark obeys it: the 39 scored
   comparisons use Quad-E, SbS-E and L+C-E only.

   The design blade loading is a separate question, because CT/sigma is a
   ROTOR AERODYNAMIC choice set by stall margin and control authority, and
   is independent of whether the shaft power comes from a battery or a
   turbogenerator. Borrowing it across power-train types is legitimate.
   Borrowing it across CONFIGURATIONS is not, and that had already been
   caught: the tiltrotor row once carried the tiltWING's 0.1126 and was
   corrected to 0.0973 from an all-electric six-rotor tiltrotor.

   What had NOT been corrected was provenance.js, which still described
   the old value and the wrong aircraft. The engine was right and its own
   documentation misreported which aircraft it follows -- which is the
   failure mode this whole project exists to prevent, so it gets a gate
   rather than a fix alone.
   ===================================================================== */
import { DESIGN_CT_SIGMA_BY_CONFIG } from "../src/engine/rotorgroup.js";
import * as P from "../src/lib/provenance.js";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { NASA_VEHICLES } from "./nasa-vehicles.js";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { mtomLimitFor } from "../src/engine/certification.js";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const fails = [];
const check = (ok, label, detail) => {
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail) console.log("          " + detail);
  if (!ok) fails.push(label);
};

console.log("PROVENANCE DRIFT GATE");
console.log("=".repeat(78));

/* ── 1. every shipped CT/sigma appears in the note that documents it ── */
const notes = [P.INPUTS?.designCTsigma?.src || "", P.OUTPUTS?.designCTsigma?.src || ""].join(" ");
const missing = [];
console.log("\nDesign blade loading actually shipped, and whether the note says so:\n");
console.log("   configuration   CT/sigma   documented");
for (const [cfg, entry] of Object.entries(DESIGN_CT_SIGMA_BY_CONFIG)) {
  const v = entry.v ?? entry;
  const shown = v.toFixed(4);
  /* accept either the 4-dp or a trimmed form, e.g. 0.0973 or 0.097 */
  const found = notes.includes(shown) || notes.includes(v.toFixed(3)) || notes.includes(String(v));
  if (!found) missing.push(`${cfg}=${shown}`);
  console.log("   " + cfg.padEnd(15) + shown.padStart(8) + "   " + (found ? "yes" : "NO"));
}
check(missing.length === 0,
  "every shipped CT/sigma value is the one its provenance note describes",
  missing.length
    ? "the note documents a value the engine does not use: " + missing.join(", ")
      + " — a reader auditing the source would check the wrong aircraft"
    : `${Object.keys(DESIGN_CT_SIGMA_BY_CONFIG).length} configurations, each value present in its note`);

/* ── 2. no turboelectric or turboshaft vehicle is used as a MASS or
       ENERGY datum, because this engine models neither fuel nor a
       turbogenerator ─────────────────────────────────────────────────── */
/* Imported from the data module (validation/nasa-vehicles.js). This used to
   regex the harness SCRIPT's source for key/label pairs; when the data moved
   out of it the regex matched nothing and the check below passed on ZERO
   vehicles. It now also demands that there are some. */
const vehicles = NASA_VEHICLES.map(v => ({ key: v.key, label: v.label }));
const nonElectric = vehicles.filter(v => !/all-electric/i.test(v.label || ""));
check(vehicles.length > 0, "the NASA sizing cases were found", `${vehicles.length} vehicle(s)`);
console.log("\nVehicles carried as sizing cases:\n");
for (const v of vehicles) console.log("   " + String(v.key).padEnd(10) + (v.label || ""));
check(nonElectric.length === 0,
  "no non-all-electric vehicle is carried as a sizing case",
  nonElectric.length
    ? "these burn fuel and this engine models no fuel system: "
      + nonElectric.map(v => v.key).join(", ")
    : `${vehicles.length} vehicles, every one labelled all-electric`);

/* ── 3. the tiltrotor datum must come from a TILTROTOR ───────────────── */
const tr = DESIGN_CT_SIGMA_BY_CONFIG.tiltrotor;
const trSrc = (tr?.src || "").toLowerCase();
check(/tiltrotor/.test(trSrc) && !/tw-te/.test(trSrc),
  "the tiltrotor blade loading comes from a tiltrotor, not the tiltwing",
  trSrc.includes("tr6-e")
    ? "TR6-E, a six-rotor all-electric tiltrotor — the configuration this row sizes"
    : "source reads: " + (tr?.src || "(none)").slice(0, 120));

/* ── 4. the V-tail decomposition is credited to the source that gives it (CHG-041) ──
   It was credited to "Ruscheweyh / Raymer §6.3": no Ruscheweyh work is in the corpus, and no Raymer text
   is, so the section was never checked. NDARC's theory manual gives the decomposition and names its own
   sources. The text is checked in the corpus when it is beside the repository; the engine is checked
   against it on every run: at the minimum-area angle S_V = S_ht + S_vt. */
const vg = P.INPUTS?.vtGamma?.src || "";
check(/NASA\/TP-20250010468/.test(vg) && /14-4/.test(vg) && !/Ruscheweyh|6\.3/.test(vg),
  "the V-tail dihedral is credited to NDARC sec.14-4, not to Ruscheweyh / Raymer sec.6.3", vg.slice(0, 120));
const credited = [["src/engine.js", readFileSync(join(ROOT, "src/engine.js"), "utf8")], ["docs/THEORY.md", readFileSync(join(ROOT, "docs/THEORY.md"), "utf8")]]
  .filter(([, t]) => /Ruscheweyh/.test(t)).map(([f]) => f);
check(credited.length === 0, "no file credits Ruscheweyh", credited.join(", ") || "none");
const NDARC = join(ROOT, "..", "eVTOL_Sizing_Research", "extracted", "auto", "S0230_NDARC__NASA_Design_and_Analysis_of_Rotorcraft__Theory.txt");
if (existsSync(NDARC)) {
  const t = readFileSync(NDARC, "utf8"), a = t.indexOf("14-4 V-Tail"), b = t.indexOf("14-5 Weights", a), r = t.indexOf("14-6 References", b);
  const sec = a >= 0 && b > a ? t.slice(a, b) : "", refs = r > b ? t.slice(r, r + 600) : "";
  const want = ["Sht = SV cos2", "Svt = SV sin2", "SV = Sht + Svt", "follows references 1 and 2"], miss = want.filter((w) => !sec.includes(w));
  check(t.slice(0, 200).includes("NASA/TP-20250010468") && !miss.length && /Raymer, D\.P\. Aircraft Design/.test(refs) && /NACA Report 823/.test(refs),
    "NDARC TP-20250010468 sec.14-4 says what the credit says, with Raymer and NACA Report 823 as its references",
    miss.length ? `missing: ${miss.join("; ")}` : "found in the corpus text");
} else console.log("  NOTE  the corpus is not beside the repository: NDARC sec.14-4's text not checked here");
for (const [name, p] of [["default (hybrid)", DEFAULT_PARAMS], ["lift + cruise", { ...DEFAULT_PARAMS, configType: "liftcruise" }]]) {
  const R = runSizing(engineInputs(p)), g = (Math.atan(Math.sqrt(R.Sv_req / R.Sh_req)) * 180) / Math.PI;
  check(Math.abs(R.vtGamma_opt - g) <= 0.051 && Math.abs(R.Svt_total - (R.Sh_req + R.Sv_req)) <= 0.002,
    `${name}: the engine's angle is atan(sqrt(Sv/Sh)) and its V-tail area Sh + Sv, as NDARC sec.14-4`,
    `Γ ${R.vtGamma_opt}° (by hand ${g.toFixed(3)}°); S_vt ${R.Svt_total} m² against ${R.Sh_req} + ${R.Sv_req}`);
}
{
  const R = runSizing(engineInputs({ ...DEFAULT_PARAMS, autoVtGamma: false })), want = 2 * Math.max(R.Sh_req, R.Sv_req);
  check(DEFAULT_PARAMS.vtGamma === 45 && Math.abs(R.Svt_total - want) <= 0.002 && R.Svt_total > R.Sh_req + R.Sv_req + 0.1,
    "with the angle fixed at the default 45°, the area is 2·max(Sh, Sv), above the source's minimum",
    `S_vt ${R.Svt_total} m² against 2·max = ${want.toFixed(3)} and Sh + Sv = ${(R.Sh_req + R.Sv_req).toFixed(3)}`);
}

/* ── the certification limit (CHG-046) ───────────────────────────────
   The engine moved to SC-VTOL-02 Issue 2's 5,700 kg; the provenance shown in the app went on saying "Default 3,175 kg
   — EASA SC-VTOL-01". The default the note names must be the limit the default design is checked against, and the
   paragraph it quotes must say that number when the corpus is beside the repository. */
{
  const kg = mtomLimitFor({}), src = P.provenanceOf("mtomLimitKg")?.src || "", want = `Default ${kg.toLocaleString("en-US")} kg`;
  const R = runSizing(engineInputs(DEFAULT_PARAMS)), row = (R.checks || []).find((c) => /^MTOW within certification limit/.test(c.label));
  check(src.includes(want) && /SC-VTOL-02 Issue 2/.test(src) && /VTOL\.2005\(a\)/.test(src) && row?.label.includes(`(${kg.toFixed(0)} kg)`),
    "the default certification limit the provenance names is the one the default design is checked against",
    `engine ${kg} kg; check row "${row?.label}"; note "${src.slice(0, 110)}…"`);
  const SC = join(ROOT, "..", "eVTOL_Sizing_Research", "extracted", "SC-VTOL-02_issue2.txt");
  if (existsSync(SC)) {
    const t = readFileSync(SC, "utf8").replace(/\s+/g, " "), q = src.match(/'([^']+)'/)?.[1] ?? "";
    check(q.length > 40 && t.includes(q) && t.includes("VTOL.2005 Certification of small-category VTOL-capable aircraft"),
      "the provenance quotes SC-VTOL-02 Issue 2's VTOL.2005(a) word for word", q ? `"${q}"` : "no quotation");
  } else console.log("  NOTE  the corpus is not beside the repository: SC-VTOL-02's text not checked here");
}

console.log("");
console.log(fails.length ? `PROVENANCE DRIFT GATE FAILED: ${fails.length} check(s)`
                         : "PROVENANCE DRIFT GATE PASSED");
process.exit(fails.length ? 1 : 0);
