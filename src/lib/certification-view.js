/* =====================================================================
   THE CERTIFICATION TAB'S ROWS
   =====================================================================
   The tab held two lists of fifteen and sixteen rows, one under each
   authority's name, each scored as a percentage. Most rows compared a
   quantity with a number the cited paragraph does not contain (a static
   margin, an L/D, a fuselage-to-span ratio, a tip speed, 65 dBA). One used
   the mass limit of a superseded issue and one a seat limit that Issue 2 does
   not have. Four could not fail. On a layout without a wing five compared
   null with a number.

   There are four kinds of row now, and no score:

     scope        does the document govern this aircraft (lib/regdb.js)
     paragraphs   what a paragraph says, and what this tool can say about it
     own checks   the engine's checks with the engine's verdicts, under no
                  authority's name
     not covered  subjects of the documents that nothing here computes

   A quantity the engine itself sets from the rule is "by construction":
   shown as a pass it would be a number checked against itself. A comparison
   made at one condition, where the paragraph asks for an envelope, says so.
   ===================================================================== */

import { scVtolApplicability, faaApplicability, GATE } from "./regdb.js";
import { eptsText, eptsScope, EPTS_HOVER_HEIGHT_M } from "./noise-limits.js";
import { smText, smBandText } from "./wing-borne.js";
import { atmosphereSet } from "../engine/atmosphere.js";
import { capabilitiesFor } from "../engine/configuration.js";
import { SC_VTOL_N_LIMIT_FLOOR, SC_VTOL_N_NEG_FLOOR, ULTIMATE_FACTOR_OF_SAFETY } from "../engine/loadcases.js";

export const STATUS = {
  MET: "met",
  NOT_MET: "not met",
  MET_POINT: "met at the design point",
  NOT_MET_POINT: "not met at the design point",
  CONSTRUCTION: "by construction",
  NOT_EVALUATED: "not evaluated",
  NOT_CONVERGED: "design not converged",
  WITHDRAWN: "document does not apply",
};

const num = (v, dp) => (Number.isFinite(v) ? v.toFixed(dp) : "—");

/** Cruise speed as an equivalent airspeed, m/s, for VTOL.2000(d). */
export function cruiseEAS(p) {
  try {
    const atm = atmosphereSet(p);
    const rho0 = atm.isa(0).rho, rho = atm.cruise?.rho, V = Number(p.vCruise);
    return rho0 > 0 && Number.isFinite(rho) && Number.isFinite(V) ? V * Math.sqrt(rho / rho0) : null;
  } catch { return null; }
}

/** 14 CFR 91.151 and 91.167, as 194.302 applies them to powered-lift (its
 *  table 1 rows (l) and (q): AUDIT/data/14CFR-194.302-reserve-rows.txt). */
export const RESERVE_RULES = [
  { para: "14 CFR 194.302(l)(1)", under: "91.151(b)", min: 20, when: "VFR, if the flight manual shows a vertical landing along the entire route" },
  { para: "14 CFR 194.302(l)(2)", under: "91.151(a)(1)", min: 30, when: "VFR by day, otherwise" },
  { para: "14 CFR 194.302(l)(2)", under: "91.151(a)(2)", min: 45, when: "VFR by night, otherwise" },
  { para: "14 CFR 194.302(q)", under: "91.167(a)(3)", min: 30, when: "IFR, if authorised for copter procedures and able to land vertically for the entire flight" },
  { para: "14 CFR 194.302(q)(2)", under: "91.167(a)(3)", min: 45, when: "IFR, otherwise" },
];

/** Both sections state the reserve as a time at normal cruising speed. The
 *  sizing flies it at its own reserve speed, 0.76 of cruise unless the user
 *  asks for cruise, so the energy is turned into minutes at cruise power. */
export function reserveMinutesAtCruise(SR) {
  return SR?.Pcr > 0 && Number.isFinite(SR?.Eres) ? (SR.Eres / SR.Pcr) * 60 : null;
}

/** The sizing loop closed: neither stopped short nor diverged. */
const closedRun = (SR) => SR?.r2Converged !== false && !SR?.r2Diverged;

/** The note under the Mission panel's Reserve Time slider (CHG-043). The
 *  slider sets minutes at the reserve speed; the rules count minutes at
 *  normal cruising speed. So the note gives the reserve at cruise power, as
 *  the Certification tab does, and the rules' minutes from RESERVE_RULES. */
export function reserveTimeNote(SR) {
  const m = SR && closedRun(SR) ? reserveMinutesAtCruise(SR) : null;
  const [vfrRoute, vfrDay, vfrNight, ifrCopter, ifr] = RESERVE_RULES.map((r) => r.min);
  return `${m == null ? "" : `= ${num(m, 1)} min at cruise power · `}FAA 194.302, at normal cruising speed: VFR ${vfrRoute} `
    + `if the AFM shows a vertical landing possible along the whole route, else ${vfrDay} day / ${vfrNight} night; `
    + `IFR ${ifrCopter} or ${ifr} · EASA: no number`;
}

/* The engine's checks the tab used to present as requirements, by the start
   of the engine's own label. Verdict, value and limit are the engine's. */
const OWN = [
  ["Tip Mach", "No paragraph sets a tip Mach number."],
  ["Mach <", "The range of the aerodynamic model. No paragraph sets it."],
  ["Battery Frac", "Closure of the weight loop. No paragraph sets a battery mass fraction."],
  ["Cell peak", "The thermal model's own limit. RTCA DO-311A is not held here."],
  ["Residual SoC", "The floor is the input. No paragraph sets a state of charge."],
  ["SM ", "No paragraph sets a static margin. The band is this tool's."],
  ["Cruise L/D", "Compared with published aircraft of the class. No paragraph sets an L/D."],
  ["Fus/Span", "A proportion of published aircraft. No paragraph sets it."],
  ["V-tail pitch auth.", "The tail is sized to this, so it is 100 % by construction.", true],
  ["V-tail yaw auth.", "The tail is sized to this, so it is 100 % by construction.", true],
  ["Controllable after a single rotor failure", "Control authority left at the spin arrangement chosen."],
  ["Hover T/W", "The installed thrust-to-weight ratio is the input.", true],
];

export function ownChecks(SR) {
  return OWN.map(([start, note, constructed]) => {
    const c = (SR?.checks ?? []).find((x) => x.label.startsWith(start));
    const n = c ? null : (SR?.checksNotApplicable ?? []).find((x) => x.label.startsWith(start));
    if (n) return { label: n.label, value: "—", verdict: "not applicable", note: "The check is wing-borne and this layout has no wing." };
    if (!c) return null;
    if (/^not applicable/.test(String(c.val))) return { label: c.label, value: String(c.val).replace(/^not applicable\s*—\s*/, ""), note: "", verdict: "not applicable" };
    const word = c.ok ? "met" : "not met";
    return { label: c.label, value: c.val, note,
             verdict: c.kind === "omission" ? "not modelled" : constructed && c.ok ? STATUS.CONSTRUCTION : c.kind === "advisory" ? `advisory, ${word}` : word };
  }).filter(Boolean);
}

/** Subjects of both documents that nothing in this tool computes. */
export const NOT_COVERED = [
  "stall characteristics and warning (VTOL.2150, PL.2150)",
  "structural durability (VTOL.2240, PL.2240)",
  "bird strike (VTOL.2250(f), PL.2311)",
  "emergency conditions (VTOL.2270, PL.2270)",
  "egress (VTOL.2315, PL.2315)",
  "fire protection (VTOL.2325, PL.2325)",
  "equipment, systems and installations (VTOL.2510, PL.2510)",
  "lightning (VTOL.2515, PL.2515)",
  "flight in icing (VTOL.2165, PL.2540)",
  "flight crew interface (VTOL.2600, PL.2600)",
];

export function certificationView(p, SR, U) {
  const easa = scVtolApplicability(p, SR, cruiseEAS(p));
  const faaGates = faaApplicability(p, SR);
  const faaApplies = !faaGates.some((g) => g.state === GATE.OUT);
  const closed = closedRun(SR);
  const winged = SR?.loadFactorBasis === "wing-borne";
  const enhanced = (p?.vtolCategory ?? "enhanced") !== "basic";
  const FS = ULTIMATE_FACTOR_OF_SAFETY;
  const tilts = capabilitiesFor(p?.configType, p?.nPropHover).rotorsTilt === true;
  const limits = eptsText(SR?.MTOW), epts = limits[0].toLowerCase() + limits.slice(1);
  const at = (m) => (U ? `${U.len(m)} ${U.lenU}` : `${m} m`);

  const climb = SR?.certClimbPass === true ? STATUS.MET_POINT : SR?.certClimbPass === false ? STATUS.NOT_MET_POINT : STATUS.NOT_EVALUATED;
  const resMin = reserveMinutesAtCruise(SR);
  const flown = `flown as ${num(SR?.tres / 60, 1)} min at ${U ? `${U.speed(SR?.reserveSpeedMS)} ${U.speedU}` : `${num(SR?.reserveSpeedMS, 1)} m/s`}`;
  const factors = `limit ${num(SR?.nLimit, 2)} g, ultimate ${num(SR?.nUltimate, 2)} g`;
  const nz = SR?.weightsNzUltimate;
  const structure = nz == null ? "This weight model sizes no structure to a load factor."
    : `The weight model sized the structure to ${num(nz, 2)} g ultimate.`;
  const margin = Number.isFinite(SR?.SM_vt) ? `static margin ${smText(SR.SM_vt, 1, " % MAC")}` : "no wing, no static margin";
  const hover = Number.isFinite(SR?.dBA_150m) ? `hover estimate ${num(SR.dBA_150m, 1)} dBA at ${at(150)}` : "—";

  const easaRows = [
    { para: "VTOL.2005(b)", title: "Certification category", status: STATUS.NOT_EVALUATED,
      says: enhanced ? "Enhanced: capable of continued safe flight and landing. Required over congested areas and for commercial air transport of passengers."
        : "Basic: capable of a controlled emergency landing.",
      value: `${enhanced ? "Enhanced" : "Basic"}, as declared`, note: "What the sizing does with the category is on the Regulatory tracker." },
    { para: "MOC VTOL.2200(f)", title: "Positive limit manoeuvring load factor", status: STATUS.CONSTRUCTION,
      says: `Defined by the maximum capability of the aircraft, and not less than ${SC_VTOL_N_LIMIT_FLOOR.toFixed(1)}.`,
      value: `${num(SR?.nLimitManoeuvre ?? SR?.nLimit, 2)} g`,
      note: `The load cases never use less, so this cannot fail. ${winged ? "The value above the floor is the applicant's proposal." : "Without a wing it is the installed thrust-to-weight ratio, or the floor."}` },
    { para: "MOC VTOL.2200(f)", title: "Negative limit manoeuvring load factor", status: STATUS.CONSTRUCTION,
      says: `"Not less than ${num(SC_VTOL_N_NEG_FLOOR, 1)}", read as a floor in magnitude: ${num(SC_VTOL_N_NEG_FLOOR, 1)} g or more negative.`,
      value: `${num(SR?.nLimitNeg, 2)} g`, note: "The load cases use the more negative of the proposal and this floor." },
    { para: "MOC VTOL.2215(f)", title: "Gust loads", status: winged ? STATUS.CONSTRUCTION : STATUS.NOT_EVALUATED,
      says: "Vertical gusts, and the speeds they are applied at.", value: winged ? `governing case: ${SR.loadGoverningCase}` : "—",
      note: winged ? "The wing is sized to the worse of these and the manoeuvre." : "The gust loads of a wingless aircraft are not modelled." },
    { para: "VTOL.2230(a)(2)", title: "Ultimate loads", status: STATUS.CONSTRUCTION,
      says: `The limit loads times ${FS}.`, value: factors, note: `The engine forms the one from the other. ${structure}` },
    { para: "MOC VTOL.2120", title: "Climb gradient", status: climb,
      says: enhanced ? "Enhanced, (a): at least 2.5 % at 305 m above the take-off surface, in cruise configuration, after a critical failure for performance, for each weight, CG, altitude and temperature."
        : "Basic, (b): at least 2.5 % at 305 m above the take-off surface, with no failure, at ISA sea level, for each weight and CG.",
      value: Number.isFinite(SR?.certClimbGradientPct) ? `${num(SR.certClimbGradientPct, 1)} %` : "—",
      note: climb === STATUS.NOT_EVALUATED ? `${SR?.certClimbBasis ?? "No result"}.`.replace(/\.\.$/, ".")
        : `Computed at the converged cruise condition. Failure taken: ${SR.certClimbCFP}. ${SR.certClimbNote ?? ""}`.trim() },
    { para: "VTOL.2145", title: "Flying qualities", status: STATUS.NOT_EVALUATED,
      says: "Suitable stability and control feel in all axes, and no divergent stability characteristic that requires exceptional piloting.",
      value: margin, note: `No margin is stated.${winged && smBandText(SR) ? ` This tool's own band is ${smBandText(SR)} MAC.` : ""}` },
    { para: "VTOL.2135", title: "Controllability", status: STATUS.NOT_EVALUATED,
      says: "Controllable and manoeuvrable within the flight envelopes, in all degraded flight control modes.",
      value: "—", note: "The control authority left after a rotor failure is among the tool's own checks." },
    { para: "VTOL.2245", title: "Aeroelasticity", status: STATUS.NOT_EVALUATED,
      says: "Free from flutter, control reversal and divergence.", value: "—",
      note: "A tip Mach number does not show this. The whirl-flutter and wing-mode estimates are conceptual." },
    { para: "VTOL.2430(b)(4)", title: "Energy reserve", status: STATUS.NOT_EVALUATED,
      says: "A sufficient reserve based on a standard flight. No value is stated.",
      value: `${num(SR?.Eres, 1)} kWh`, note: `${flown[0].toUpperCase()}${flown.slice(1)}.` },
    { para: "EPTS Subpart D", title: "Noise", status: STATUS.NOT_EVALUATED,
      says: `At this take-off mass: ${epts}. In hover at ${at(EPTS_HOVER_HEIGHT_M)}: measured and reported, no limit.`,
      value: hover, note: `${eptsScope(tilts)} An A-weighted hover level cannot be compared with these limits.` },
  ];

  const faaRows = [
    { para: "PL.2200(b)", title: "Design manoeuvring load factors", status: STATUS.NOT_EVALUATED,
      says: "Not less than those which service history shows may occur. No number is stated.", value: factors,
      note: "There is no service history of this class here to read." },
    { para: "PL.2230(b)", title: "Ultimate loads", status: STATUS.CONSTRUCTION,
      says: `The limit loads times ${FS}.`, value: factors, note: `The engine forms the one from the other. ${structure}` },
    { para: "PL.2120", title: "Climb requirements", status: STATUS.NOT_EVALUATED,
      says: "All engines, at the end of the take-off: 8.3 % for essential performance, 4.5 % for increased. Increased, after a critical change of thrust: 2.5 % at 200 ft and 1.7 % at 1 000 ft.", value: "—",
      note: "No take-off path is modelled, and neither performance level. The climb gradient under EASA is another rule at another condition." },
    { para: "PL.2145", title: "Stability and handling qualities", status: STATUS.NOT_EVALUATED,
      says: "Handling qualities assessed by task, and no divergent stability characteristic in any axis.", value: margin, note: "No margin is stated." },
    { para: "PL.2430(a)(4)", title: "Useable energy", status: STATUS.NOT_EVALUATED,
      says: "A means to determine the total useable energy available. No value is stated.", value: "—", note: "" },
    { para: "14 CFR part 36", title: "Noise", status: STATUS.NOT_EVALUATED,
      says: "Decided for each application. AC 21.17-4 states no level.", value: hover, note: "Part 36 has standards for tiltrotors; where it is not sufficient the FAA prescribes a rule of particular applicability." },
  ];

  const operating = RESERVE_RULES.map((r) => ({
    para: r.para, title: `Reserve of ${r.min} min at normal cruising speed`,
    status: resMin == null ? STATUS.NOT_EVALUATED : resMin >= r.min - 1e-6 ? STATUS.MET : STATUS.NOT_MET,
    says: `${r.when} (${r.under}).`, value: `${num(resMin, 1)} min at cruise power`, note: "",
  }));

  const settle = (list, applies) => list.map((r) => (!applies ? { ...r, status: STATUS.WITHDRAWN } : !closed ? { ...r, status: STATUS.NOT_CONVERGED } : r));
  return {
    easa: { scope: easa, gates: easa.gates, applies: easa.applies, rows: settle(easaRows, easa.applies) },
    faa: { gates: faaGates, applies: faaApplies, rows: settle(faaRows, faaApplies) },
    operating: { rows: settle(operating, true), note: `The reserve energy is ${num(SR?.Eres, 1)} kWh, ${flown}, which is ${num(resMin, 1)} min at the cruise power of ${num(SR?.Pcr, 1)} kW. Operating rules apply to the flight, whatever the type-certification basis. Part 135 operations have fuel and energy rules of their own, which are not shown.` },
    own: ownChecks(SR),
    closed,
    notCovered: NOT_COVERED,
  };
}
