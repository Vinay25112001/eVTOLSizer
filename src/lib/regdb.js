/* =====================================================================
   REGULATORY TRACKER — WHAT IS A RULE, AND WHAT IS OURS
   =====================================================================
   THIS FILE USED TO BE A TABLE OF INVENTED REGULATIONS. Eleven engineering
   thresholds, each wearing a certification paragraph number, rendered in a
   panel with PASS/FAIL badges as though an authority had demanded them.
   Checked line by line against SC-VTOL-02 Issue 2, every one of the seven
   EASA entries was wrong:

     claimed para  claimed subject      what that paragraph actually is
       2280        OEI thrust margin    DOES NOT EXIST — the 22xx series runs
                                        2260, 2265, 2270, then jumps to 2500
       2315        positive load factor "Means of egress and emergency exits"
       2320        negative load factor "Occupant physical environment"
       2500        min battery reserve  "General requirements on systems and
                                         equipment function"
       2510        max tip Mach         "Equipment, systems, and installations"
       2540        static margin min    "(reserved)" — an EMPTY paragraph
       2541        static margin max    DOES NOT EXIST

   (Paragraph numbers above are written bare, without the VTOL. prefix, so that
   validation/citations.mjs does not read this post-mortem as a live citation
   and keep them on its unconfirmed queue for ever.)

   The specification numbers its paragraphs in multiples of five. 2241, 2280
   and 2541 are not in the scheme at all — the same signature as the invented
   reserve paragraph removed in commit 1c2562c, which validation/citations.mjs
   now bans by name.

   The FAA set fared no better: "MTOW Limit (Part 27) 5,700 kg" attributes an
   EASA figure to an American rule. 5 700 kg is SC-VTOL Issue 2's own MCTOM,
   which that document raised from 3,175 kg; Part 27 applicability is 7,000 lb.
   An advisory circular does not set battery mass fractions or hover thrust-to-
   weight ratios in any case.

   ── WHAT CHANGED ─────────────────────────────────────────────────────
   The THRESHOLDS are mostly sound engineering. What was false was the claim
   that somebody official requires them. Every row declares a `basis`:

     "regulation"  a paragraph verified to exist AND verified to be about this
                   subject, quoted with its real title.
     "tool"        this project's own design rule.

   The table holds regulation rows only. It used to hold seven tool rules,
   labelled as such one by one and then counted with the others in a badge
   headed "EASA SC-VTOL". They repeated the engine's own checks with other
   numbers (a static margin of 5 to 25 % where the engine's band follows the
   flight control system) or with a formula of two inputs where the engine has
   a test (one rotor out). The engine's checks are on the Certification tab,
   under no authority's name.

   A threshold labelled "our rule" is honest. The same threshold wearing a
   paragraph number that turns out to be about emergency exits is not, and it
   is worse than no citation at all, because a reader cannot tell the
   difference without the document in front of them.
   ===================================================================== */

export const REG_DB = {
  "EASA SC-VTOL": {
    lastChecked: "2026-09-15",
    source: "SC-VTOL-02 Issue 2 and MOC SC-VTOL Issues 1-4, read from the "
          + "project research corpus. validation/citations.mjs confirms every "
          + "paragraph number below against those documents on each run.",
    rules: [
      /* VTOL.2200 is the paragraph the factors belong to (its MOC states
         them); VTOL.2215 is "Flight load conditions". */
      {
        id: "VTOL.2200", basis: "regulation",
        title: "Structural design envelope",
        name: "Positive limit load factor", param: "n_pos_limit", constructed: true,
        threshold: 2.0, unit: "g", direction: "min",
        desc: "A minimum, not a cap: MOC VTOL.2200(f) has the positive limit "
            + "manoeuvring load factor not less than 2.0. The load cases never "
            + "use less, so this row cannot fail. The value above the floor is "
            + "the applicant's proposal and has no source.",
      },
      {
        id: "VTOL.2200", basis: "regulation",
        title: "Structural design envelope",
        name: "Negative limit load factor", param: "n_neg_limit", constructed: true,
        threshold: -0.5, unit: "g", direction: "max",
        desc: "MOC VTOL.2200(f) has it \"not less than -0.5\". Read here as a "
            + "floor in magnitude, so -0.5 or more negative; that reading is an "
            + "interpretation. The load cases use the more negative of the "
            + "proposal and the floor.",
      },
      {
        id: "VTOL.2120", basis: "regulation",
        title: "Climb requirements",
        name: "Climb gradient", param: "climbGradientPct",
        threshold: 2.5, unit: "%", direction: "min",
        desc: "MOC VTOL.2120: at 305 m above the take-off surface; Category "
            + "Enhanced after a critical failure for performance, Category Basic "
            + "with no failure at ISA sea level. Computed here at the converged "
            + "cruise condition, and not for a layout without a wing.",
      },
    ],
  },

  "Applicability": {
    lastChecked: "2026-09-15",
    source: "SC-VTOL-02 Issue 2.",
    rules: [
      {
        id: "VTOL.2005", basis: "regulation", scope: true,
        title: "Certification of small-category VTOL-capable aircraft",
        name: "Maximum certificated take-off mass", param: "MTOW",
        threshold: 5700, unit: "kg", direction: "max",
        desc: "A limit of the document's scope, decided above. Issue 1 of the "
            + "same Special Condition used 3 175 kg (7 000 lb).",
      },
    ],
    /* A dive-speed row stood here: V_D / V_C >= 1.25 on an engine that sets
       VD = 1.25 vCruise, so it read 1.250000 on every design. MOC VTOL.2200(c)
       bounds V_NE and V_NO, which the engine does not compute, so there is no
       honest row to put in its place. */
  },
};

/* =====================================================================
   APPLICABILITY — WHICH AIRCRAFT THE DOCUMENT GOVERNS AT ALL
   =====================================================================
   THE DEFECT THIS EXISTS FOR. The panel scored every design against all
   eleven rules and rendered "MTOW <= 5700 kg" as an ordinary compliance
   row with a PASS/FAIL badge. So a design the engine produces from one
   slider move -- vCruise 110 m/s, which sizes to MTOW 11 284 kg -- was
   shown as:

       EASA SC-VTOL   [x 1 FAIL]
         VTOL.2215  Positive limit load factor  >= 2 g   3.795   PASS
         VTOL.2215  Negative limit load factor <= -0.5 g  -1.5   PASS
         ... nine of eleven rows PASS

   VTOL.2215 does not apply to an 11-tonne aircraft. A mass above the
   MCTOM is not a non-compliance; it means SC-VTOL-02 does not govern
   this aircraft and every other row in the table is void. The panel had
   no way to say that, so it said PASS.

   ── THE FIVE GATES, AND WHY ONLY SOME ARE CHECKABLE ──────────────────
   SC-VTOL-02 Issue 2 gates its own applicability in five places. This
   tool can decide three of them, bound one, and cannot see the last:

     VTOL.2000(a)  person-carrying VTOL, small category   ASSUMED
     VTOL.2000(c)  not pressurised                        STRUCTURAL
     VTOL.2000(d)  VNO <= 250 KCAS                        NEEDS vno
     VTOL.2005(a)  <= 9 passenger seats                   NEEDS nSeats
     VTOL.2005(a)  MCTOM <= 5 700 kg                      COMPUTED

   VTOL.2000(d) IS DECIDED BY A DECLARATION, NOT BY A CALCULATION. MOC-1
   SC-VTOL Issue 2 (c) states it outright: "VNO should be defined by the
   applicant". No equation in the corpus produces a VNO, so this tool
   asks for one instead of inventing one, and checks it once given.

   WITHOUT A DECLARED VNO the old one-sided bound still stands and is
   still implemented. MOC-1 (c) defines VNO as "the maximum structural
   cruising speed", so VNO >= the design cruise speed always. A cruise
   speed above 250 kt therefore puts VNO above 250 kt and the aircraft
   out of scope decisively, whatever is later declared. A cruise speed
   below it decides NOTHING, because the bound is from below. The panel
   reports that asymmetry rather than reading a pass into it.

   THE OPERATOR IN VTOL.2000(d) WAS RECOVERED, NOT ASSUMED. The extracted
   text of SC-VTOL-02 reads "a VNO  250 knots calibrated airspeed" — the
   glyph is GONE, and the file contains no "<=" character anywhere, so the
   direction of the test is not recoverable from it. It is fixed here by
   complementarity: the X-57 Airworthiness Validation Plan quotes the same
   Part 23 split, where the mangled low-speed branch pairs with an intact
   "High speed--for airplanes with a VNO or VMO > 250 KCAS". The two
   branches are exhaustive, so the low-speed one is "<=".

   The speed is compared in EAS, not CAS. The paragraph says KCAS; this
   engine carries true airspeed at cruise density and no compressibility
   correction, so what is computed is equivalent airspeed. Below about
   250 kt the two differ by under one percent, which does not matter for
   a bound that only fires well above the line -- but it is a bound on
   the wrong quantity by a small margin, and saying so is cheaper than
   pretending the engine has a VNO.

   ── THE TWO REGIMES DISAGREE ABOUT WHO THEY COVER ────────────────────
   These limits are NOT the same number in different units, and a tool
   that rounds one to the other designs straight into the gap:

                    EASA SC-VTOL-02 Iss.2    FAA AC 21.17-4 App.A
       mass         <= 5 700 kg              <= 12 500 lb = 5 669.905 kg
       seats        <= 9                     <= 6
       pressurised  excluded, VTOL.2000(c)   permitted, conditional
       speed        VNO <= 250 KCAS          no limit
       propulsion   unrestricted             battery-electric propellers

   A 5 690 kg eight-seater is inside EASA scope and outside FAA scope on
   BOTH counts, in a 30.1 kg band. This is the same defect class that
   data/drone-regulatory.js was written to refuse -- "25 kg IS NOT 55 lb
   ... rounding one to the other designs straight into a 52 g band where
   an aircraft is legal in neither place" -- on the other half of this
   codebase, 30 kg instead of 52 g. So the FAA figure is derived from the
   pound here, never written as a rounded kilogramme.
   ===================================================================== */

/** Exact, by definition: the international avoirdupois pound. */
export const KG_PER_LB = 0.45359237;

/** FAA AC 21.17-4 appendix A, PL.2000(a): 12 500 lb, stated in pounds. */
export const FAA_MGW_LB = 12500;
export const FAA_MGW_KG = FAA_MGW_LB * KG_PER_LB;   // 5 669.904 625 kg

/** EASA SC-VTOL-02 Issue 2, VTOL.2005(a). Issue 1 used 3 175 kg. */
export const EASA_MCTOM_KG = 5700;
export const EASA_MAX_SEATS = 9;
export const FAA_MAX_SEATS = 6;

/** VTOL.2000(d). Knots; compared against EAS, see the note above. */
export const EASA_VNO_LIMIT_KT = 250;
const MS_PER_KT = 1852 / 3600;

/* THE PARAGRAPHS LIMIT PASSENGER SEATS; THE INPUT COUNTS EVERY SEAT, crew
   included, because the cabin check needs all of them. The number of crew
   seats is not an input, so between the limit and the limit plus two the gate
   has no answer. Two is an assumption: no aircraft of this mass has more
   flight crew seats. Comparing the total with the limit put a ten-seater with
   one pilot and nine passengers outside a document that covers it. */
export const MAX_CREW_SEATS = 2;

/* A gate's verdict. "out" withdraws the whole document; "unknown" leaves
   the applicability test INCOMPLETE, which is not the same as passing. */
export const GATE = { IN: "in", OUT: "out", UNKNOWN: "unknown" };

/** The state of a passenger-seat limit for a seat count that includes crew. */
export function passengerSeatState(seats, limit) {
  if (!(Number.isFinite(seats) && seats > 0)) return GATE.UNKNOWN;
  return seats <= limit ? GATE.IN : seats <= limit + MAX_CREW_SEATS ? GATE.UNKNOWN : GATE.OUT;
}

const seatNote = (seats, limit) => {
  const s = passengerSeatState(seats, limit);
  return s === GATE.IN ? "The seats entered include crew, so the passenger seats are at most " + seats + "."
    : s === GATE.OUT ? "With " + MAX_CREW_SEATS + " crew seats there are " + (seats - MAX_CREW_SEATS) + " passenger seats."
    : "The seats entered include crew: with one crew seat there are " + (seats - 1) + " passenger seats, with two " + (seats - 2)
      + ". The number of crew seats is not an input.";
};

/**
 * Decide whether SC-VTOL-02 Issue 2 governs this design at all.
 *
 * @param p   the parameter set (needs nSeats, vCruise, cruiseAlt)
 * @param sr  the sizing result (needs MTOW)
 * @param eas cruise equivalent airspeed in m/s, or null if not computable
 * "NOT DECIDABLE" MUST SAY WHETHER ANYTHING CAN BE DONE ABOUT IT, which
 * is what `fixable` marks: the panel ASKS for those and merely states the
 * rest. Reporting every kind of undecided as one "incomplete" flag made
 * the flag permanent and therefore meaningless — a warning that is always
 * on is not a warning.
 *
 * VTOL.2000(d) USED TO BE THE PERMANENT ONE and no longer is. It was
 * undecidable because the engine had no VNO and cruise speed bounds VNO
 * only from BELOW, so nothing a user typed could close it. VNO is now a
 * declared parameter — MOC-1 (c) says it "should be defined by the
 * applicant", so declaring it is the correct way to obtain one and
 * computing it would have been wrong. Both undecided gates are therefore
 * fixable now, and `complete` is reachable for the first time.
 *
 * @returns {{gates, applies, undecided, fixable, complete}}
 */
export function scVtolApplicability(p, sr, eas) {
  const seats = Number(p?.nSeats);
  const hasSeats = Number.isFinite(seats) && seats > 0;
  const vno = Number(p?.vno);
  const hasVno = Number.isFinite(vno) && vno > 0;
  const mtow = Number(sr?.MTOW);
  const easKt = Number.isFinite(eas) ? eas / MS_PER_KT : null;

  const gates = [
    {
      para: "VTOL.2000(a)",
      name: "Person-carrying VTOL-capable aircraft, small category",
      state: GATE.IN,
      shown: "assumed",
      note: "This engine sizes nothing else. Not a measurement.",
    },
    {
      para: "VTOL.2000(c)",
      name: "Aircraft is not pressurised",
      state: GATE.IN,
      shown: "unpressurised",
      note: "Structural, not a check: the eVTOL weight model carries no "
          + "pressure term at all (engine/weights.js, the cabin is sized "
          + "with dP = 0). Pressurisation exists only in AIRCRAFT mode.",
    },
    (() => {
      /* DECLARED FIRST, BOUNDED SECOND. A stated VNO decides this gate
         outright, in the unit the paragraph uses. With none stated the
         old one-sided bound still applies: cruise speed bounds VNO from
         BELOW, so above the line it decides and below it does not. */
      if (hasVno) {
        const over = vno > EASA_VNO_LIMIT_KT;
        /* THE DECLARATION CAN CONTRADICT THE DESIGN, and the tool must
           not quietly prefer one. VNO is the maximum structural cruising
           speed, so a design that cruises faster than its own declared
           VNO cruises outside normal operations. That is not a scope
           verdict -- the paragraph limits VNO and nothing else -- so the
           gate still answers on the declared number and the conflict is
           reported beside it. */
        const conflict = easKt !== null && easKt > vno;
        return {
          para: "VTOL.2000(d)",
          name: "VNO at most 250 KCAS",
          state: over ? GATE.OUT : GATE.IN,
          shown: vno.toFixed(1) + " kt declared",
          conflict: conflict
            ? "Declared VNO is below this design's cruise speed of "
            + easKt.toFixed(1) + " kt. VNO is the maximum structural "
            + "cruising speed (MOC-1 (c)), so the aircraft would cruise "
            + "above it. One of the two is wrong; the tool will not "
            + "choose."
            : undefined,
          note: "Declared by the applicant, as MOC-1 (c) requires: VNO "
              + "\"should be defined by the applicant\". Not computed "
              + "here, because no equation in the corpus produces one."
              + (over
                  ? " Above 250 KCAS the Special Condition does not apply."
                  : " MOC-1 (c) also requires VNO <= VH and VNO <= VNE; "
                  + "this engine computes neither, so those two are NOT "
                  + "checked."),
        };
      }
      if (easKt === null) return {
        para: "VTOL.2000(d)", name: "VNO at most 250 KCAS",
        state: GATE.UNKNOWN, fixable: true, shown: "not stated",
        note: "No VNO declared and no cruise speed to bound one with.",
      };
      const over = easKt > EASA_VNO_LIMIT_KT;
      return {
        para: "VTOL.2000(d)",
        name: "VNO at most 250 KCAS",
        state: over ? GATE.OUT : GATE.UNKNOWN,
        fixable: over ? undefined : true,
        shown: easKt.toFixed(1) + " kt EAS at cruise, VNO not stated",
        note: over
          ? "VNO is the maximum structural cruising speed (MOC VTOL.2200(c)), "
          + "so VNO >= this. Above 250 kt the aircraft is out of scope, "
          + "whatever VNO is declared to be."
          : "Cruise is below the line, which decides NOTHING: cruise speed "
          + "bounds VNO from BELOW, and only VNO is what the paragraph "
          + "limits. Declare a VNO to close this gate. Compared in EAS; "
          + "the paragraph says KCAS.",
      };
    })(),
    {
      para: "VTOL.2005(a)",
      name: "Passenger seating configuration of 9 or fewer",
      state: passengerSeatState(seats, EASA_MAX_SEATS),
      fixable: !hasSeats,      // one keystroke closes this one
      shown: hasSeats ? seats + " seats including crew" : "not stated",
      note: hasSeats
        ? seatNote(seats, EASA_MAX_SEATS)
        : "Declare a seat count to complete the applicability test. It is "
        + "NOT inferred from payload: occupants and cargo are the same "
        + "kilogrammes to this engine, and a certification gate must not "
        + "rest on a guess about which is which.",
    },
    {
      para: "VTOL.2005(a)",
      name: "Maximum certificated take-off mass at most 5 700 kg",
      state: !Number.isFinite(mtow) ? GATE.UNKNOWN
           : mtow <= EASA_MCTOM_KG ? GATE.IN : GATE.OUT,
      shown: Number.isFinite(mtow) ? mtow.toFixed(1) + " kg" : "not sized",
      note: "Issue 2 raised this from Issue 1's 3 175 kg (7 000 lb). The "
          + "FAA's comparable gate is 12 500 lb = "
          + FAA_MGW_KG.toFixed(3) + " kg, which is a DIFFERENT limit.",
    },
  ];

  const undecided = gates.filter((g) => g.state === GATE.UNKNOWN);
  return {
    gates,
    applies:   !gates.some((g) => g.state === GATE.OUT),
    undecided,
    fixable:   undecided.filter((g) => g.fixable === true),
    /* True only if every gate is decided. REACHABLE SINCE VNO BECAME A
       DECLARED PARAMETER: state a seat count and a VNO and the
       applicability test against SC-VTOL-02 completes. It was previously
       unreachable by construction, and this field existed to say so. */
    complete:  undecided.length === 0,
  };
}

/**
 * The FAA's gate, for contrast only. Reported beside the EASA one so the
 * two limits are never silently treated as the same number.
 */
export function faaApplicability(p, sr) {
  const seats = Number(p?.nSeats);
  const mtow  = Number(sr?.MTOW);
  return [
    { para: "PL.2000(a)", name: "Maximum weight at most 12 500 lb",
      state: !Number.isFinite(mtow) ? GATE.UNKNOWN
           : mtow <= FAA_MGW_KG ? GATE.IN : GATE.OUT,
      shown: Number.isFinite(mtow) ? mtow.toFixed(1) + " kg" : "not sized",
      note: "12 500 lb = " + FAA_MGW_KG.toFixed(3) + " kg exactly." },
    { para: "PL.2000(a)", name: "Passenger seating of 6 or fewer",
      state: passengerSeatState(seats, FAA_MAX_SEATS),
      shown: Number.isFinite(seats) && seats > 0 ? seats + " seats including crew" : "not stated",
      note: Number.isFinite(seats) && seats > 0 ? seatNote(seats, FAA_MAX_SEATS) : "Three fewer than EASA allows." },
    { para: "AC 21.17-4 §5.2", name: "Battery-powered electric engine driven propellers",
      state: p?.powertrain === "turboelectric" ? GATE.OUT : GATE.IN,
      shown: p?.powertrain === "turboelectric" ? "turbo-electric" : "battery-electric",
      note: p?.powertrain === "turboelectric"
        ? "The inputs ask for a turboshaft-generator, which appendix A does not cover. The FAA sets the criteria for the project."
        : "The powertrain input." },
  ];
}

/* =====================================================================
   CATEGORY BASIC vs ENHANCED — VTOL.2005(b)
   =====================================================================
   The category is NOT cosmetic and it is NOT this panel's invention: it
   is already a sizing lever in this engine, and this panel was the only
   consumer ignoring it.

   VTOL.2005(b) requires certification in one or both categories, and
   makes Enhanced MANDATORY for operations over congested areas or for
   commercial air transport of passengers -- which is the mission this
   tool exists to size. The two are named in 21 places across the
   specification, from VTOL.2005 to VTOL.2510.

   Only what the engine ACTUALLY does with it is listed below. The rest
   of the category-conditioned text (durability VTOL.2240, bird strike
   VTOL.2250(f), lightning VTOL.2515, monitoring VTOL.2510(c)) is real
   and is NOT modelled here, so it is named as unmodelled rather than
   quietly dropped.
   ===================================================================== */
export const CATEGORY_EFFECTS = {
  modelled: [
    { para: "VTOL.2005(b)",
      what: "Avionics redundancy lanes: triplex for Enhanced, duplex for "
          + "Basic, worth about 2% of MTOW",
      where: "engine/avionics.js" },
    { para: "VTOL.2120(b)",
      what: "Climb requirement is taken one unit down for Enhanced rather "
          + "than all-operating",
      where: "engine/certification-climb.js" },
    { para: "MOC VTOL.2200(c)",
      what: "The VB gust case applies to Enhanced only",
      where: "engine/loadcases.js" },
  ],
  notModelled: [
    { para: "VTOL.2240", what: "Durability: in-service monitoring provisions" },
    { para: "VTOL.2250(f)", what: "Bird strike, which also turns on a seat count of 7 or more" },
    { para: "VTOL.2510(c)", what: "In-service monitoring of hazardous-failure systems" },
    { para: "VTOL.2515", what: "Lightning protection of flight-critical functions" },
  ],
};

/** how many rules are actually regulatory, for the panel to state up front */
export function ruleBasisCounts() {
  const all = Object.values(REG_DB).flatMap((g) => g.rules);
  return {
    total: all.length,
    regulation: all.filter((r) => r.basis === "regulation").length,
    tool: all.filter((r) => r.basis === "tool").length,
  };
}
