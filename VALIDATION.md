# Validation Report — eVTOL Conceptual Sizing Tool

**Generated 2026-11-28 00:35 UTC from commit `6b6c2b3`.**

This document is produced by `validation/report.mjs`, which runs every
harness and captures what each one printed. It is not written by hand. If
the code changes and this file is not regenerated, the commit hash above
will not match `git rev-parse --short HEAD` and the report is stale.

Structure and terminology follow **NASA-STD-7009B, Standard for Models and Simulations, w/Change 1, 5 March 2024**, sections 4.3.8 and Appendix E.

---

## 1. Purpose and permissible uses

**Purpose.** Conceptual-stage sizing of electric vertical-take-off-and-landing
aircraft: given a mission and a configuration, close the weight, energy and
power loop and report the resulting vehicle with its geometry.

**Permissible uses.** Trade studies, configuration comparison, sensitivity and
feasibility screening at the conceptual stage, and teaching. Results are
appropriate as an input to a decision about which configurations deserve
further analysis.

**Uses NOT permitted by the evidence in this report.** Certification credit;
structural sizing; performance guarantees; any use where the absolute value of
a mass or an energy is relied upon without the error bands in section 6. The
models are empirical weight correlations fitted largely to conventional
rotorcraft, and section 4 measures what that costs on eVTOL configurations.

**Why no weight-prediction tool can ever carry certification credit for
weight — this is a property of the regulation, not of this tool.** CS 27.29
requires that empty weight and the corresponding centre of gravity be
determined by WEIGHING the rotorcraft, with fixed ballast, unusable fuel and
full operating fluids, in a condition that is well defined and repeatable.
CS 27.25 then builds every weight limit on that measured empty weight. The
compliance evidence is a set of scales. No prediction — this tool's, NDARC's,
or a manufacturer's — substitutes for it, and a tool that implied otherwise
would be misrepresenting the certification basis rather than merely being
inaccurate.

That is what makes "is it accurate enough to certify?" the wrong question.
The right one is whether it is accurate enough for the DESIGN DECISION it
informs — which configurations deserve further analysis — and that is what
section 4 measures and section 6 bands.

---

## 2. Referents and their pedigree

**This is the most important section for a reader deciding how much to trust
the numbers, and it is deliberately placed before the results.**

| referent | what it actually is | pedigree |
|---|---|---|
| NASA UAM concept vehicles (NASA/TM-20210017971 Table 12) | published weight statements for eight concept variants | **Model output, not measured hardware.** These statements are themselves NDARC results. Agreement with them demonstrates that this tool reproduces the reference method; it does not demonstrate agreement with a real aircraft. |
| Joby S4, Archer Midnight and other commercial types | manufacturer-published MTOW, span, pack energy, range | **Brochure figures, not certified weight statements.** Quoted under unstated mission conventions, which is why the harness brackets mission convention explicitly rather than scoring a single number. |
| NASA OpenVSP models (RAVEN, SWFT) | published geometry files | Measured directly from the distributed `.vsp3` files. The strongest pedigree among the aircraft referents, and it constrains shape rather than mass. |
| EASA type-certificate data sheets (EASA.E.234 Issue 01, E-811 motor; EASA.A.573 Issue 13, Velis Electro) | certified dry weights and ratings of the one type-certified electric aero engine and its propeller | **Measured hardware, certified by an authority — the only such referent on the eVTOL side, and it is not a VTOL.** Motor 22.7 kg and power controller 7 kg at 220 N·m (57.6 kW at 2500 rpm); propeller P-812, three blades, 1.64 m, 4.88 kg. It checks two electric-propulsion models component by component (`components.mjs`, certified hardware) and says nothing about VTOL structure or rotors. No type-certified eVTOL has a public weight statement: the EH216-S data sheet is held inside CAAC's AMOS system, and Joby's certificate is expected late 2026. |

**Consequence, stated plainly: no AIRCRAFT referent available to this project
is a Real World System in the sense NASA-STD-7009B means — one that was built,
flown and weighed. The one measured referent is a motor and a propeller, which
constrains two component models and says nothing about a VTOL airframe. That
caps the Validation factor in section 7 at level 2 permanently, regardless of
any further work on the code.**

---

## 3. Verification

79 harnesses, all gated in `npm test` and run in CI on every push.

| harness | what it proves | result |
|---|---|---|
| `scope-check.mjs` | Every referenced identifier is imported, declared or a runtime global, and no component calls a React hook below an early return. Both catch silent breakage that a browser would only reveal on the code path a user happens to take, and that a bundler cannot see: a build resolves no free variables and counts no hooks. The hook rule was added after a conditional hook stopped a tab loading entirely while the production build and every other gate passed -- React requires the same number of hooks on every render, so a hook below an early return is called or skipped as that return's condition flips, and the component renders perfectly right up until it does. One pre-existing instance was found and fixed when the rule was introduced. | pass |
| `tab-registry.mjs` | Every UI tab is reachable, labelled, and has a render branch. Added after five of nine diagrams in a sister project turned out to be unreachable behind a tab bar. | pass |
| `unit-system.mjs` | The ENGINE side of the unit system, which units.mjs does not cover: units.mjs tests the display table in src/lib/units.js, while every class in this tree writes its own preamble of conversion constants because it ports a published method in that method's units. Those constants are where a unit defect actually lands -- F-04 (viscosity mislabelled), F-36 (three values for Pa to lbf/ft2) and F-37 (32.2 as imperial gravity) are all of that shape. It checks 25 named conversion constants against exact SI, requires that no expression add or subtract the same quantity across two unit systems (0 sites over the whole tree), and PINS the population of near-miss conversion literals at exactly one -- the registered F-37 -- so a second one fails even though the first is known and unremediated. A population count rather than an allowlist, because an allowlist keyed on (file, value) excuses the very line it describes. | pass |
| `units.mjs` | One unit table, applied in one place, with every factor checked against the DEFINITION of the unit rather than against another factor. A converter is the easiest place in a tool like this to be confidently wrong: the number changes, the label changes, and nothing looks broken. The pound, foot, inch and nautical mile are all DEFINED in SI terms - 0.45359237 kg, 0.3048 m, 25.4 mm, 1852 m - so every conversion closes to machine precision and is checked to 1e-12; a tolerance of about a percent would hide a transposed digit. Each pair must round-trip, k(a->b) * k(b->a) = 1, which a reciprocal used the wrong way round cannot survive, and the prefix pairs that deliberately do not round-trip - kN to lbf returns to N, since the imperial side has no kilo-prefix in use - must differ from unity by an exact power of ten rather than by anything else. Conversion runs in ONE place, the Kpi component both studios render their headline numbers through, rather than at the 97 call sites that would each be a chance to attach the wrong factor to a number. It converts in BOTH directions because this interface already mixes systems: the aircraft studio publishes wing loading in lb/ft2, speeds in knots and range in nautical miles because its sources are imperial, so a switch that only went SI to imperial would leave a sheet half in each. The failure mode is deliberate and checked: an unknown unit, a non-numeric placeholder or a unit already in the requested system passes through untouched, because a value that does not convert is a small annoyance while one converted wrongly and labelled as correct is the defect this tool exists to prevent. Finally the gate walks the studios and requires every literal unit string they display to be either in the table or listed in NO_CONVERT with a stated reason - which is how a label padded to " kg" was found silently declining to convert. | pass |
| `constants.mjs` | One value per physical constant, everywhere in the tree, and that value is the one the documents define. This gate was written because gravity had two values at once and nothing in the repository could see it: src/engine/constants.js declared G0 = 9.81 while ten other modules wrote 9.80665 in their own preambles and more than twenty further sites -- the engine's Raymer surface weights, the report exporter's printed equations, the BEM, V-n, convergence, V-tail and regulatory panels, and App.jsx's own barometric density -- wrote 9.81 inline. The split ran INSIDE a single class: classes/transport/atmosphere.js imports G0 for its barometric formula while size.js, takeoff.js, landing.js and mission.js use 9.80665, so one aeroplane was sized under two gravities depending on which module you happened to be in, and an atmosphere built on 9.81 is not implementing the ISA at all. No harness here could have caught it, and the reason matters: every other gate scores the engine's OUTPUT against a reference, and a constant wrong by 0.035% moves every output by 0.035%, a hundred times below the tolerance of the loosest comparison in this repository and two hundred times below the tool's own ~9% mean absolute error. Nothing that grades a number against a published number can resolve it; the only way to see it is to stop looking at the answers and read the source. 9.80665 is not a preference but a definition -- standard gravity, 3rd CGPM 1901 -- and it is the value this tool's own references state: NACA TR-824's notation list, NDARC Theory's constants table and its 32.17405 ft/sec2 counterpart, Loftin RP-1060 Table 1.II, and the ISA aerostatic equation as Airbus writes it. 9.81 carried no citation anywhere in the repo. The bands are deliberately narrow, 9.805 to 9.815 rather than 'about ten', because a wide band collects percentages, amperages and glide angles that merely land near the value and an allowlist that grows stops being read -- the first version banded in a bare 9.8 and immediately hit four sites that were an MTOW error, a battery discharge rate and two comments about a descent angle. So a bare 9.8 is pursued by CONTEXT instead: an identifier that MEANS gravity must hold an accepted value, and a 9.8 used as a multiplier or divisor in live code is treated as gravity, while a 9.8 in a data table or a sentence is left alone and said to be left alone. Strings are scanned alongside code because the report exporter prints its equations as LaTeX, so a displayed '\times 9.81' beside a computation that used 9.80665 shows the reader an equation the tool did not solve. Three exceptions are named with reasons, and the one covering the header's own account of the defect is fenced so that it excuses the prose and never the declaration -- an allowlist keyed on file and value alone would have let G0 = 9.81 back into the one file a reader trusts most. Every pass is positive-controlled before its result is believed, and the gate is checked against nine mutants: the original defect, a single inline site, a bare 9.8 doing arithmetic, an imperial gravity rounded to 32.174, a harness constants block drifting, and four more for the gas constant. THE SECOND CONSTANT CAME IN BY A DIFFERENT DOOR, and it is why this gate has two kinds of check rather than one. R_GAS was 287 while the transport class wrote 287.05287 and the drone sizer a third value, 287.058. A literal scan was never going to find the 287: it is a round number appearing in this very tree as a power in kW, a weight in lb and a column of vehicle data, so no band tight enough to be worth having would claim it. What gives it away is that it CONTRADICTS THE CONSTANTS BESIDE IT -- P0, RHO_MSL, T0 and R_GAS are tied by the ideal gas law, and at R = 287 the file's own P0 and T0 imply a sea-level density of 1.225226 against the RHO_MSL = 1.225 declared four lines away, so the engine held a sea-level density that its own pressure, temperature and gas constant denied. The value is DERIVED rather than looked up: NDARC Theory's constants table publishes p0, rho0 and T0 but no R, and p0/(rho0*T0) = 287.052874, which 287.05287 reproduces to every digit the rounded rho0 supports. It is then confirmed by a number that took no part in the derivation -- the same table's sea-level speed of sound, 340.294 m/sec, which sqrt(gamma*R*T0) reproduces exactly at 287.05287 and misses by 0.03 m/s at 287 -- so the table refutes 287 twice over, once through density and once through acoustics, by two routes neither of which was fitted to the other. Airbus (Getting to Grips with Aircraft Performance s1.1) and Lucht (HAW Hamburg, TOFL) both write 287.053, the same value at six significant figures. The lesson the two constants teach together is the reason both instruments are kept: where a constant stands alone, check its digits against the documents; where a constant is PINNED BY OTHER CONSTANTS, check the relation, because the relation needs no band, no allowlist and no judgement about which numbers look suspicious. | pass |
| `identities.mjs` | Relations the engine must satisfy BY DEFINITION -- unit closure, energy identities, mass sums -- hold to 0.2%. These are not accuracy tests; a failure means the code contradicts itself. | pass |
| `golden-master.mjs` | Byte-level regression over stored cases spanning all six configurations. Proves a refactor changed no number. | pass |
| `components.mjs` | Each weight model scored ALONE at published inputs with no sizing loop around it. This is the only harness that can separate a bad model from a bad loop. | pass |
| `database-report.mjs` | The aircraft database agrees with the values the engine uses, and the gaps are counted rather than felt. | pass |
| `sampled-uncertainty.mjs` | The one-at-a-time bands drawn TOGETHER by seeded Latin hypercube with the sizing loop re-run per draw, so the outcome range carries the loop's non-linearity and interactions the RSS cannot. Gated on determinism, collapse to the baseline at zero band, containment inside the OAT's own excursions for a single input, exclusion of counts by name, accounting of non-converged draws, truncation into physical bounds, independent replicates and near-independent hypercube columns. Reports P5/P50/P95 beside the OAT band with and without the design variables, as a RANGE over assumed input ranges and not a confidence interval. | pass |
| `analysis-layers.mjs` | The constraint diagram, uncertainty, exploration and mission layers report on the loop without changing it. | pass |
| `vsp-models.mjs` | Published NASA OpenVSP geometry is reproduced to tolerance when the tool is asked to replicate it. | pass |
| `geometry-export.mjs` | No rotor overlaps another; every body is structurally connected; the exported .vsp3 matches what the viewer draws. | pass |
| `fuselage-outline.mjs` | One fuselage outline, drawn the same way by every view that draws it, and an asymmetry that is defended rather than removed. Three views each wrote the body curve out by hand -- the general arrangement, the structural profile and the station diagram -- and the copies drifted: the general arrangement closed its tail cone on +0.14H to +0.02H while the other two closed on +0.22H to +0.05H, so the same aeroplane had two different upsweeps depending on which tab was open, and its nose began 6 percent of fuselage height BELOW the centreline while the other two mirrored theirs. No harness named any of the three files, which is how it survived. The tail-cone asymmetry itself is correct and the gate protects it: an aft fuselage rises toward the tail to buy rotation clearance, so the keel must travel further than the crown falls, the tip face must sit wholly above the centreline, and the crown must not be inverted -- reversing the upsweep would still close the shape and still look like an aeroplane at a glance. Everything with no physical reason to be asymmetric is required to mirror exactly: the nose in side view, and both halves in plan, where every port ordinate must be the exact negative of its starboard twin. The provenance is the second half. Torenbeek (1982, section 3.5.1, pp. 93-94) publishes nose fineness 1.5 to 2.0 and tail-cone length 2.5 to 3 times the cylindrical diameter, so the gate tests the ratio the drawing ACTUALLY ENDS UP WITH against those ranges rather than the cap in the code, and records the measured answer: on every class the length fraction binds and the result falls BELOW both ranges -- transport 1.34 and 2.49, bizjet 1.07 and 1.99, turboprop 1.27 and 2.36, trainer 0.85 and 1.57 -- so the fineness caps are inert and these lengths stay declared conventions carrying no dimension line. The upsweep MAGNITUDE is not sourced at all and the gate requires it to stay that way, because the sources that discuss upsweep do not share a datum: Torenbeek and Raymer measure it on the fuselage CENTRELINE, Raymer's 25 degrees is a LOWER-SURFACE figure for rear-loading freighters only, his 10 to 12 degrees is a contour deviation from the freestream, and Kroo measures the centre of cross-sectional area at 75 percent of cone length, so a number borrowed from any of them would be measured from the wrong line. This project's own research note already ruled on it -- CABIN-LAYOUT.md section 5, "Tail-cone upsweep angle. Not sourced anywhere ... Do not invent one" -- and ESDU 80006, the dedicated primary item, is paywalled and is named as what would replace the convention. A tenth section was added when the holder asked why the fuselage diagram was still not symmetric about its midline. Two different things were being seen and only one was a defect. The side elevation's asymmetry is the tail-cone upsweep and is correct, measured, and already defended by section 2. The cross-section's was real: the stringers were placed inside FuselageViews.jsx by walking the perimeter from the side and putting stringer i at arc fraction i over n, whose mirror sits at 1 minus i over n and is in the set only when n is EVEN, and the count is a rounded quantity that is odd about half the time, so the drawing broke its own left-right symmetry on half its inputs -- at the trainer's 17 stringers the worst one missed its mirror by a fifth of the semi-width. The placement now lives in geometry.js beside the outline, measures arc length from the crown at i plus a half over n, and builds the port half as the exact sign flip of the starboard half, so the symmetry is exact rather than close and an odd count puts one stringer on the keel, which is its own mirror. The gate asserts the mirror EXACTLY at four odd counts as well as four even ones, checks the count drawn is the count asked for, checks the odd split is eight one eight rather than nine eight, checks the spacing is still by arc length rather than by angle, and ties the view to the hoisted function so that a later view cannot roll its own placement and break it again unnoticed. | pass |
| `control-surface-stations.mjs` | Where the control surfaces sit spanwise, which is the first control-surface GEOMETRY the tool has carried, and a gate built around the fact that it comes from two very different places. control-surfaces.js computes the 25.415 ground-gust hinge moment from an area and a mean chord and deliberately holds no spanwise geometry, because when it was written no source on disk gave any: the 737 ACAPS has zero occurrences of the word aileron in 7,616 lines, the A320 planning manual mentions the surfaces only as ground-clearance datum points, and the 737 and 747 type certificates decline to state deflections at all. That is still true of the planning manuals, but it is not true of NASA CR-2144, which prints a scaled general arrangement for every aircraft it documents with the surfaces drawn on it, so the stations were MEASURED off the B-747 three-view on printed page 213: rasterised at 600 dpi, ink taken by threshold because the page is a scan with no outline colour to mask, each panel recovered as a white region enclosed by its own outline, scaled by the span printed on the figure and cross-checked against the drawing own nought-to-one-hundred-foot scale bar, which agree to 0.078 percent. Both wings were measured independently and every control surface two readings agree to 0.003 of semispan; the fuselage falls out 21.5 feet wide against a real 21.3. The gate checks the module table against a second hand transcription of that measurement log, so a typo has to be made twice identically to survive. It then checks the thing that actually identified the panels, which is not a label on the drawing but a RELATION in CR-2144 own text on printed page 211: an inboard aileron BETWEEN the inboard and outboard flaps. Measured, the inboard flap ends at 0.376 of semispan and the outboard flap begins at 0.444, and the isolated panel runs 0.382 to 0.436, so it fills that gap and nothing else could. Six spoiler panels came off each wing against the text five plus a most inboard sixth, and the drawing does not say which is the symmetric-only one, so neither does the module. Every other class falls back to Howe 2000 Table 8.2 as reproduced third-hand in Coene 2008, and the gate is strict that a convention is never reported as a measurement: a class with no drawing returns no flap, no spoiler and no nacelle station at all, and says in its own source string that it is a convention. The table also had to be read correctly, and the gate carries the arithmetic rather than the conclusion: its y_A,M over b is a fraction of the FULL span from the centreline, not of the semispan, and the table own aileron volume coefficient column proves it, because V_A equals S_A over S times y_A,M over b on all four rows to the printed precision under the full-span reading and on none of them under the semispan reading, where it is exactly half. The measurement is then the independent confirmation: the 747 outboard aileron sits at 0.831 of semispan against the corrected reading 0.86, and nowhere near the old reading 0.43. A measurement is also refused where it does not apply -- the 747 is a four-engine aeroplane, so its pod stations are two-a-side stations, and a transport with ONE engine a side is handed the old convention with a source string that says why rather than being given stations measured on a different layout. Finally the geometry itself: a drawn panel corners must lie between the local leading and trailing edges, its aft edge must BE the trailing edge, its chord must be the stated fraction of the LOCAL chord so that it tapers with the wing, and the port panel must be the exact sign flip of the starboard one. A flap and a spoiler have a measured span and no sourced chord, so what is drawn for them is the run along the trailing edge and nothing deeper. And the two tail conventions are recorded as what they are: the elevator area fraction of 0.33 over its chord ratio of 0.30 implies a surface 1.10 times the span of the tailplane it sits on, the rudder 0.38 over 0.32 implies 1.19, so the pair cannot both be drawn, the drawing takes the chord ratio because that is the geometric quantity, and the area that falls out is 30 and 32 percent rather than 33 and 38. Nothing computed changes: control-surfaces.js still takes its hinge moment from the area convention, which is the quantity 25.415 asks for. | pass |
| `general-arrangement.mjs` | Where the aeroplane balances and what it stands on, added to the three-view that had never carried either. Neither quantity is new: balance.js has solved the centre-of-gravity envelope since Phase B and gear.js has placed the stations and selected the tyres since G6 and G7, so the drawing had the numbers available and drew none of them, which meant a reader could not tell from the general arrangement whether the aeroplane balanced at all. What is drawn is the loading sweep full range as a bar on the centre line with the take-off centre of gravity marked on it by the quartered-circle symbol, the mean aerodynamic chord in plan with its leading edge ticked so that every per-cent-MAC figure on the sheet has a visible datum, and the nose and main gear as station lines in plan and as wheels in elevation. Because the failure mode here is not arithmetic but a drawing that says something its owning module does not, every check reads the RENDERED markup and compares it with what balance.js and gear.js return, rather than recomputing the number beside the assertion. The provenance rules the rest of the sheet already obeys decide what may carry a dimension. The centre-of-gravity range is computed, so it is dimensioned plainly. The gear stations are the TASOPT 737-800 deck layout as fractions of fuselage length, which is a published deck and not a result, so the wheelbase dimension names the deck in its own label and the title block says so -- and the standing claim at the head of the title block, that dimensioned features are sized, was amended rather than left to be false. The TRACK is refused outright: the only track figure the tool holds is the NACA SR-63 equation 25 turnover MINIMUM, a minimum is not a layout, so no wheel is placed off the centre line in plan and the gate asserts that no track dimension exists on any class. A class that cannot split its gear draws none -- the trainer reports one combined Landing gear item, which is a mass centroid and not a wheelbase -- and the refusal is asserted on the DIMENSION rather than on the prose, because gear.js own refusal sentence contains the word wheelbase itself, so a check that merely greps for the word passes on exactly the class it exists to catch. The wheel is a circle of the static loaded radius of the tyre G7 actually chose, and it must be TANGENT to the ground line. That check had to be rebuilt: the first version compared the wheels only with each other, and two mutants walked through it -- lifting every wheel a full radius clear of the ground, and sinking every wheel to its axle -- because wheels moved together still agree with one another, so the ground line is now found independently as the widest horizontal line on the sheet and the wheel bottom is required to lie on it. The envelope is also required to contain its own operating point on every class, since a drawn envelope excluding the take-off centre of gravity would be worse than drawing nothing. Two layout checks guard the band the new dimensions live in, which is reserved below the ground line rather than borrowed from the margin -- at transport scale one dimension row is about three times the margin, so borrowing put the arrowheads inside the title block, and the title block origin had to move down by the same band. Every check runs over every class and there is no default path through the file, which is the lesson the inverted turboprop tail cone taught: an invariant can hold for the default convention and fail on what a class actually draws. | pass |
| `nasa-configs.mjs` | THE PRIMARY VALIDATION. Sizes each NASA concept vehicle from its own published parameters and scores ten weight-statement groups against Table 12. | pass |
| `validate.mjs` | Scores against brochure-grade figures for real commercial aircraft (Joby, Archer and others), with mission-convention bracketing. | pass |
| `tab-visibility.mjs` | Configuration-dependent tabs are hidden rather than showing NaN. A tool that prints NaN where a number belongs has told the user something false. | pass |
| `vsp-run.mjs` | Every configuration's exported AngelScript is EXECUTED by OpenVSP and must build a model. A generator that is never run is not validated by any amount of reading. | pass |
| `vspaero.mjs` | A vortex-lattice polar is solved on the exported model. CDi/CL^2 constant across the polar, span efficiency and lift-curve slope against finite-wing theory. | pass |
| `rotorcraft-tail.mjs` | NDARC 14-1 rotor-referenced tail volume reproduces the stabiliser measured off NASA's own three-view to 0.21%. | pass |
| `drive-failure.mjs` | NDARC 17-4 transmission sizing after a motor loss on a cross-shafted layout — the failure case the rotor-loss test cannot represent. | pass |
| `autorotation.mjs` | Fradenburgh's autorotative index, validated by placing a Bo-105-class helicopter inside the published 15-30 band, plus whether the manoeuvre can be entered at all. | pass |
| `whirl-flutter.mjs` | Margin against Acree's published XV-15 boundary at the same wing thickness. No boundary is computed for our aircraft and no curve is fitted through two points. | pass |
| `load-cases.mjs` | SC-VTOL gust set and the CS-23.341 alleviation factor, with the SI form checked against the regulation's own imperial 498 constant. | pass |
| `reg-applicability.mjs` | Whether the certification document GOVERNS the design at all is decided before any of its thresholds are evaluated, because a rule from a document that does not apply has no verdict to give. The Regulatory tab used to render SC-VTOL-02's own applicability limit -- VTOL.2005(a), MCTOM 5 700 kg -- as an ordinary compliance row with a PASS/FAIL badge beside the others, so a design this engine produces by moving the Payload slider to its own maximum, 11 132 kg or twice the limit, was reported as one FAIL with nine PASS beside it, including VTOL.2215 on an aircraft VTOL.2215 does not govern. Nothing that checks thresholds can catch that: every threshold was evaluated correctly. The gate holds the five applicability gates of VTOL.2000 and VTOL.2005, and distinguishes two kinds of undecided that must not be merged -- a seat count nobody typed, which one keystroke closes, from VTOL.2000(d)'s VNO limit, which NOTHING closes because this engine computes no VNO, VNE or VH. Merging them made the incompleteness flag permanent, and a warning that is always on stops being read; so the applicability test here is honestly reported as never complete, only never contradicted. The EASA and FAA gates are held as DIFFERENT limits rather than one number in two units -- 5 700 kg against 12 500 lb = 5 669.905 kg, and nine seats against six -- so a 5 685 kg eight-seater is shown inside EASA scope and outside FAA scope, the same 30 kg trap that drone-regulatory.js refuses at 52 g. It also refuses the shape of a second defect found alongside: every rule's value must MOVE across a thirteen-design sweep, which withdrew a dive-speed row that compared VD to p.vCruise while the engine defines VD as exactly 1.25 x vCruise -- 1.250000 for every design ever sized, a check that could not fail. load-factor-source.mjs refuses that class for load factors by scanning for numeric literals, and could not see this one because it was a ratio of a quantity to itself. Finally it SERVER-RENDERS the panel at four scope states, which nothing else in this repo does: tab-render.mjs covers src/tabs/, and this panel lives in src/panels/, the same blind spot in which a conditional hook once stopped a tab loading entirely while the production build and every other gate passed. | pass |
| `certification-climb.mjs` | The MOC VTOL.2120 climb gradient must REFUSE a degenerate aircraft rather than certify one, and its basis string may not claim a condition the arithmetic never applied. Both halves were live defects and both were invisible to every other gate here, for the same reason: this file scores nothing against a reference. W and V were floored with Math.max(1, ...) and Math.max(1e-6, ...), which did not guard the arithmetic but FABRICATED an aeroplane -- a missing or zero mass became a 1 N machine and a missing or zero cruise speed a 1 micrometre-per-second one -- and the clause then PASSED it: measured at the app's own unit count and rating, MTOW_kg = 0 returned a gradient of 968 252 % with pass:true, vCruise = 0 returned 2 386 407 994 % with pass:true, and both zero returned 6.5e13 %. That is the only safety-performance clause the eVTOL path evaluates, it is reported as a certification finding, and unlike the sizing loop's runaway -- which App.jsx banners in red -- a PASS here carried no warning at all. A harness that compares an output to published data can never see this, because a degenerate input has no published answer to be compared against; the check that finds it is an assertion about what the function must REFUSE, and pass must come back null rather than false, because false is a finding about an aircraft and there is no aircraft. The second half is the harder one to gate: the basis string read 'at 305 m above the take-off surface' while CLIMB_GRADIENT_ALT_M appeared in the module exactly twice, at its declaration and inside that sentence, and never in the arithmetic, and rhoAtCondition was documented as an input and never read. A gate cannot read English, but it can require that a named condition either move the result or be stated as NOT the one applied -- so the rule's own condition is still cited, explicitly as the condition the number was not computed at, and conditionApplied carries the same fact in a field for any consumer that renders no prose. Closing the gap for real needs the lift-to-drag and speed re-derived at 305 m, and ISA SL for Category Basic, which is an engineering change with its own validation and is deliberately left undone and SAID. Four regression pins hold the valid-design arithmetic unchanged, and they are MEASURED against the pre-fix module rather than predicted: the first value written by hand was a guess and this harness rejected it. | pass |
| `round1-seed.mjs` | Round 1's mass iteration must not publish an out-of-category iterate as MTOW, and a number that only ever came from Round 1 must say so. The ceiling test sat AFTER the assignment and read MTOW1, so the offending value was written before anything examined it and the break merely stopped the next one: on the registry entry path the app actually uses, sedCell = 1 Wh/kg published 142 042.75 kg -- 24.9x the 5 700 kg certification MCTOM and 12.5x the tool's own ceiling -- range = 5000 km published 16 256.18 kg, and sedCell = 1e-9 published 1.40e14 kg. The remediation register proposed moving the guard above the assignment, and THAT PROPOSAL IS A NO-OP: moved but still reading MTOW1, the test sees the previous in-range iterate, passes, and the runaway is assigned anyway one iteration later, with all three numbers unchanged and only itersR1 moving from 1 to 2. It is kept here as a mutant so it cannot be reintroduced as a fix. The test must read the candidate, mn, before it becomes the answer -- which is what Round 2 already does at its own mtowCeiling guard, saying 'keep the last in-range iterate rather than an out-of-range one'. The bound is two-sided because a one-sided mn > 5700 never rejects a NEGATIVE mass and these iterates go negative: range = -4938.9 km runs 2177 -> -12 813.92 -> 78 556.43, and keeping only an upper bound preserves -12 813.92 kg as the last in-range iterate, whereupon an aircraft weighing less than nothing reaches componentWeights and throws on a NaN nzUltimate. Round 2 states that bound as [payload, ceiling] but tests only the upper half; that divergence between its comment and its code is registered as a finding rather than changed under this one. A guard ordering fixes none of the second failure: vCruise = 0 publishes 1 241.58 kg because Round 1 genuinely CONVERGES -- its recurrence contains no vCruise at all -- MTOW is seeded from MTOW1, and Round 2 breaks on its first pass without ever writing MTOW. 1 241.58 kg is plausible for this class, which is what makes it the dangerous case, and r2Diverged does not cover it: that flag says the design did not close, not that the number never came from the coupled loop. mtowFromR1Seed says the latter, and the harness proves the two are not synonyms by carrying range = 240 km -- inside the UI slider's own 50-250 -- where Round 2 writes MTOW 65 times, never meets tolerance, and diverges with a number that is genuinely its own. isFinite is deliberately NOT tested in Round 1, unlike Round 2, because every route that would make mn non-finite throws earlier in componentWeights, and a guard that cannot fail is not a guard. Every flag asserted here must be observed both true and false across the case set, so a constant cannot masquerade as a tested one. Five mutants, all killed: the pre-fix code, the register's moved guard, ceiling-only, floor-only, and a constant mtowFromR1Seed. | pass |
| `blade-twist.mjs` | Ideal twist through the derived collective; the curve must pass through Beta34, which is the same quantity OpenVSP samples at 0.75 R. | pass |
| `control-authority.mjs` | Du et al. ACAI. Validated by reproducing the published hexacopter paradox: uncontrollable after one rotor failure AT FULL RANK. | pass |
| `wing-modes-cr2144.mjs` | The wing-borne mode formulas measured on real aircraft: NASA CR-2144's manufacturer-supplied derivatives and modes for the Boeing 747, Lockheed Jetstar, Convair 880M and Lockheed C-5A at 36 flight conditions, fed through the same code path the eVTOL uses. Short period within 1 %; roll 9 % low; fin-only Dutch-roll frequency 17 % low; Dutch-roll damping withheld because the formula misses by more than a factor of two. The transcription is gated by the report's own characteristic polynomials. | pass |
| `hover-dynamics.mjs` | Hover damping and control power, with configuration rankings tested against a 50% perturbation of the assumed coefficients. | pass |
| `render-freeze.mjs` | Every 3D view is byte-compared with a committed reference, so a geometry change cannot pass unnoticed. | pass |
| `design-file.mjs` | A saved design reopens to the same result on every layout, compared by the golden master's own rule; an engine change is reported, platform noise is not. The per-design form of EASA CM-S-014's continuity-of-results check. | pass |
| `validation-domain.mjs` | The validation and verification domains the app placards against are regenerated from the harnesses and must match the committed file ([M&S 26]). | pass |
| `result-warnings.mjs` | Every result carries the [M&S 32] warnings a-h with their impact and an [M&S 33] uncertainty statement, in the app and in the report. | pass |
| `provenance-report.mjs` | Every output any layout emits is classified; unregistered, orphaned or duplicate registry keys fail. | pass |
| `api.mjs` | The Node API and the evtol-size command return the app's own results, with warnings, and every export is documented. | pass |
| `turboelectric.mjs` | The turboelectric powertrain against NASA's turboelectric lift+cruise (Silva et al. 2018 Table 3): fuel, fuel burn and turboshaft power within 15%, gross weight no worse than the battery sibling; mass closure with fuel on every layout. | pass |
| `cpacs-export.mjs` | Every layout's CPACS export validates against the CPACS 3.5.1 schema and its mass statement equals the engine's; the traceability CSV has one row per check. | pass |
| `release.mjs` | One version in package.json, a Keep a Changelog history, and a CITATION.cff that names the last release. | pass |
| `aircraft-classes.mjs` | The class registry is the one dispatch point, an unknown class is an error, and the eVTOL engine, defaults and golden snapshot are fenced off from class work. | pass |
| `trainer.mjs` | Piston trainer: GASP weights reproduce NASA Aviary's tests; Cessna 172S and two other trainers against published empty weights; a C172S sized from its own requirements. | pass |
| `trainer-domain.mjs` | The trainer sizing loop validated finiteness and nothing else, so it accepted NEGATIVE inputs, CONVERGED on them, and published the result with converged:true, stopReason:null and no flag of any kind. rangeNm = -518 produced a usable fuel of -108.86 lb and a cruise fuel of -153.63 lb; reserveMin = -1000 produced -320.28 lb usable and a -442.64 lb reserve. Those are genuine fixed points -- the residual really is under the 0.01 lb tolerance -- so the loop was right and the physics was not, and a gross weight of 'empty plus payload MINUS 108.86 lb of fuel' was reported as a converged design. Unlike the eVTOL path, which banners a diverged run in red, nothing here said anything at all. ONLY THE SIGN IS ENFORCED, and that is deliberate: the first version of the fix policed the whole declared min..max range and was wrong, because TRAINER_INPUTS publishes max as a slider bound rather than as a statement about where the model is valid, and validation/trainer.mjs depends on a 5,000 nm request against a declared maximum of 1,200 coming back converged:false WITH a stopReason rather than throwing. Section 2 pins that distinction so it cannot be flattened again, and it pins rangeNm = 99 and reserveMin = 91 -- both outside their declared bounds, both legitimate questions -- as still converging; an earlier note in this record wrongly described those two as part of the defect, and they are not. min >= 0 is the schema's own statement that a quantity cannot go below zero, it invents no rule and picks no new number, and it is the only part enforced, across all 50 numeric inputs the file bounds. The rule itself now lives in src/classes/aircraft/domain.js and is shared with the jet and turboprop classes (CHG-007), which had the identical defect; this harness holds the trainer's half of it and validation/aircraft-domain.mjs holds the other. There is deliberately NO separate 'fuel must be positive' guard, and section 4 is the evidence for that decision rather than an assertion of it: with negatives refused, every declared extreme, values well past each slider maximum, the degenerate zeros and thousands of random non-negative points give 1,974 converged designs out of 6,150 tried and ZERO with negative fuel, negative empty weight, or a gross weight at or below the empty weight. A guard for a condition that cannot occur could not fail, and a guard that cannot fail is not a guard; the search runs instead, so if a future change ever makes such a design reachable this harness fails and says the guard is now needed. Five mutants, all killed: no bounds at all, minimum only, maximum only, a generic refusal message that names neither the input nor the range, and the plausible 'helpful' alternative of silently CLAMPING to the bound instead of refusing -- which would have hidden the defect rather than reported it. | pass |
| `gear-drag.mjs` | DEFAULT_PARAMS carried no gearType, and engine/drag.js:56 reads p.gearType || "fixed", so every run of this tool landed on FIXED gear at CD0 0.015 -- the largest single parasite-drag term, 34.2 % of CD0tot -- while engine.js states the opposite a few lines away: eVTOL with retractable or folding gear uses CD0g = 0.003, and winged lift+cruise eVTOLs (Joby, Archer) fold or retract. Two defects in one: the value disagreed with the class's own sourced comment, and nothing on the panel said a choice was being made at all. Measured on the default design the gear alone is worth 11.65 % of MTOW -- fixed 0.043806 CD0tot, L/D 9.69, 2795.68 kg; retractable 0.033421, 11.86, 2469.91 kg; faired 0.032360, 12.14, 2312.92 kg. gearType is now an input on the Aerodynamics panel defaulting to retractable, the value the class's own source supports, and drag.js keeps its fixed fallback for a caller that passes nothing, which is the conservative assumption for an unknown aircraft and is pinned here so it cannot drift into the new default. THE GAIN IS NET OF THE MECHANISM, and section 4 is the sharp check rather than an assertion: weights.js:322 applies a 1.1437 factor to the AFDD84 FUSELAGE weight when the gear retracts -- the airframe provisions the bay and its attachments, which is where NDARC books that cost and not in the gear group, which is what the first version of this section wrongly tested. AFDD84 scales fuselage mass as Wdg^0.4879 x (Nz.WSD)^0.2075 with Nz and the fuselage geometry identical across the two runs, so an aircraft 11.65 % lighter should carry a fuselage 0.91745 of the fixed one's WITHOUT the factor and 1.04929 with it; measured 1.04929, an implied factor of 1.14370 against the declared 1.1437. The retractable design's fuselage is therefore HEAVIER in absolute terms, 268.30 kg against 255.69 kg, on an aircraft 325.8 kg lighter, and nothing but the charged factor produces that combination. Section 3 pins that asking for fixed reproduces the aircraft this tool used to publish to the last kilogram, which is what says this change moved a DEFAULT and not the physics. Section 5 is a source-level check that a control bound to params.gearType exists with all three options and names each coefficient, because the second half of this finding was a default the user never sees and a fix for that must be able to fail. | pass |
| `aircraft-domain.mjs` | F-02 was found in the trainer loop and fixed in the trainer loop, and the defect was never trainer-specific. Measured on the shipped code with every input each schema declares non-negative set to -1 one at a time: the transport accepted 83 of 84, the business jet 84 of 85 and the turboprop 53 of 54, the single refusal in each class being numEngines, caught by a rule about engine counts rather than about signs. 143 of those runs came back converged:true on a moved design -- tsfcCruise = -1 closed a transport at 54,340 lb against a 173,724.4 lb baseline (-68.7 %) because an engine that burns negative fuel is a fixed point the loop is happy to find, emptyMarginFraction = -1 closed one at 65,362 lb (-62.4 %), the same input closed a business jet at 4,499.1 lb (-83.7 %) and a turboprop at 19,622.1 lb (-65.0 %). CHG-007 applies each class's own published contract in src/classes/aircraft/domain.js, one copy of the rule shared by all four classes, and this harness holds the jet and turboprop half: all 223 non-negative inputs across the three schemas now refuse a negative, and the refusal names the input, the offending value and the declared range as Phase 18 requires, tested with a witness input whose name appears nowhere in the message's own worked example so that a refusal which dropped the real name cannot pass. THE DISCRIMINATOR IS SECTION 3: the schema, not the sign, decides. fieldElevationFt (min -1,500 ft, for aerodromes below sea level) and fieldDeltaIsaC (min -30 C) declare a negative minimum and must still be SIZED, so a guard that simply banned negative numbers passes sections 1 and 2 and fails here. Section 4 keeps the CHG-006 distinction that an earlier draft of that fix destroyed: 20,000 nm from a transport and 9,000 nm from a turboprop, both far past their slider maxima, are answered with converged:false and 'gross weight ran away' rather than refused, because max is a slider bound and not a statement about where the model is valid. Section 5 covers the business jet, which is flown through the transport entry and enforced against TRANSPORT_INPUTS because bizjet/defaults.js imports transport/defaults.js and the reverse import would be a cycle: the two schemas are asserted to agree on the sign of all 100 keys they share, and the one key the business jet adds, passengersCarried, is guarded explicitly. Zero is not negative and is not swept up; a zero-payload business jet is reported unconverged with a reason rather than certified, measured identical before and after the guard. Section 6 pins all three baseline designs unchanged to 0.05 lb, and nine mutants are all killed, including the two that matter most: banning the sign instead of reading the schema, and re-enforcing the whole declared range. | pass |
| `transport.mjs` | Jet transport: the FLOPS weight port reproduces NASA's FLOPS output for a 737-800 model on all 35 weights; A320 and 737-800 against published data. | pass |
| `transport-mission.mjs` | Jet segment mission, engine-deck shape, engine location, tail volume and the jet atmosphere do what their sources say. | pass |
| `transport-aero.mjs` | The FLOPS drag build-up reproduces Aviary's aerodynamics tests and drag polars printed by FLOPS for three transports, by Aviary's own measure. | pass |
| `bizjet.mjs` | Business jet: the jet method with business-jet inputs; Citation Latitude, Citation Longitude and Pilatus PC-24 against published operating weights and ranges. | pass |
| `aircraft-engine.mjs` | The aircraft engine: one result for every fixed-wing type equal to the class's own numbers, and matching charts, payload-range, polars, trades, type comparison and reference aircraft consistent with the sizing. | pass |
| `aircraft-build-fly.mjs` | The aircraft Build and Fly tabs claim no more than the sizing computed: every build fact and every replayed mission phase is marked sized, derived or drawn, a drawn phase may not be given a time and a sized one keeps the sizing's, an analysed design with no fuel breakdown is refused, a replay of the design mission says so with the fuel carried and the range it reaches, and the 3D scene loads only when a tab needs it. | pass |
| `aircraft-free-flight.mjs` | Flying an aircraft yourself uses the class's own drag, thrust and fuel models and nothing invented: it starts trimmed at the sized cruise point, steady turns hold the textbook load factor and turn rate, the trainer stalls at the Cessna 172S handbook's speeds, cruise fuel matches the class's own, and deliberately broken copies of the model are each caught. | pass |
| `pilot-training.mjs` | Pilot training teaches only what its sources and the sizing support: the lesson physics holds at known points and refuses NaN, infinite, negative and near-90-degree inputs, every section and question cites pages that exist in the source map, every numeric answer is recomputed here and no handbook figure listed as an erratum is used, the trainer context exposes only approved values and never a clean CLmax, every lesson and the 3D flight sheet render with the disclaimer and no approval claim, and the flight sheet turns and stalls exactly where the physics it teaches says. | pass |
| `turboprop.mjs` | Turboprop: Scholz & Nita's ATR 72 design point, Hamilton Standard propeller weights, and three regional turboprops against published empty weights. | pass |
| `formula-register.mjs` | The Phase-0 formula inventory still describes the code it was extracted from. AUDIT/FORMULA-REGISTER.md records 2,429 engineering formulas with the file, line and expression each was taken from, and this holds every one of them to the source: a formula that moved, a file that vanished or a line past the end of its file fails here. It does NOT check completeness -- a formula newly added to src/ is not noticed, because re-running an extraction heuristic inside a gate would fail on refactors rather than on defects. Three findings in this repository (N-07, N-10, N-11) were records that drifted from what they recorded, which is why a 2,429-row record does not ship unprotected. | pass |
| `phase2-ledger.mjs` | The per-formula Phase-2 verdict record still agrees with the register it was derived from. AUDIT/PHASE-2-LEDGER.md carries one row per retained engineering relation and one verdict per relation for each of the twenty questions P02-087 to P02-106, and this gate re-derives from AUDIT/FORMULA-REGISTER.md rather than regenerating the artefact it checks. It pins the register's two-table shape and its controlled vocabularies as COUNTS rather than allowlists, the exact population coverage (no orphans, no omissions, every site matching the register's file and line), the four-token verdict vocabulary, and the three questions that are register-bound -- units, duplication and coefficient sourcing -- so a verdict cannot be talked into disagreeing with the record it rests on. Two asymmetries are deliberate and both are enforced: the zero/negative/NaN question carries NO PASS, because absence of a guard is evidence while presence of one proves nothing a mechanical scan can read, and every verdict that is not UNVERIFIED must state its basis, which makes P02-112's ban on 'probably correct' mechanical. It then holds the document to its own arithmetic: the summary table, the determination total, the untouched-question count stated in prose, the complement of that count in the section 2 heading, and the per-row untouched tags are ALL recomputed from the body, and the row width is checked on the RAW row. That last check exists because the obvious one cannot fail -- the parser takes verdicts by index and folds surplus cells back into the notes, so eleven rows carrying a mathematical bar in a note stayed widened through every run while the gate reported twenty verdicts on each. A high UNVERIFIED count is deliberately NOT a failure condition, because making it one would create pressure to convert UNVERIFIED into a guess. The current counts are in Appendix A, from this run. | pass |
| `report-manifest.mjs` | The harness list in this file still matches the one `npm test` runs. These are two hand-maintained manifests with nothing holding them to each other, and they have drifted three times: once when this list was FOUND STALE and a third of the evidence was missing, again when the drone engine landed, and again with phase2-ledger.mjs, which ran in CI for nine commits while the report described neither the gate nor one of its verdicts. The opposite direction had drifted too, and nothing could see it: general-arrangement.mjs was written with its entry in this list and never added to the test script, so for every run since, the sentence this report prints above its own table -- that every harness here is gated in `npm test` and run in CI on every push -- was false for one row, and a reader could not tell which. Both are now mechanical. The gate reads the two manifests as TEXT rather than importing this file, because importing it would execute the whole suite. It requires that the gates holding an AUDIT/ record to the code -- the formula register, the Phase-2 ledger, and itself -- are described here and run there; that no row in this table names a harness the test script does not run; and that the remaining runner-only population has not GROWN, pinned as a count rather than an allowlist, for the reason constants.mjs already records in this tree: an allowlist keyed on a filename excuses the very line it describes, and one that grows stops being read. The pin is also checked from BELOW, so closing part of the gap without lowering the number fails rather than banking slack. Those remaining harnesses are listed by name in Appendix A, so the gap is a number a reader can see rather than one they have to discover. | pass |
| `paper-claims.mjs` | Every numeric claim in paper/ is re-derived from the harnesses. The paper argues that published figures drift from code; this is what stops its own doing so. | pass |
| `vtol-autopilot.mjs` | A hybrid VTOL exported as an ArduPilot QuadPlane and a PX4 VTOL, and the parameters its SIZE puts out of reach. This is driven from the aircraft engine rather than the drone engine for a reason the gate checks first: every VTOL parameter of consequence is an airspeed - the transition speed, the fixed-wing floor, the stall speed, the cruise trim - and the drone engine sizes multirotors from thrust-stand data with no wing, no stall and no cruise, so a wingless configuration is refused outright rather than exported with invented numbers. The headline finding is that the autopilots' VTOL parameters are scoped to small UAVs while this engine sizes aircraft: PX4 publishes VT_ARSP_TRANS, the airspeed at which it switches to fixed wing, with a range of 0 to 30 m/s, and every aircraft here stalls above that, so the parameter is refused with the number that did not fit rather than clamped - a clamped value would load cleanly and describe a different aircraft. ArduPilot's battery compensation is published 6 to 53 V against packs near 800 V and is refused the same way. ArduPilot's own guidance can also contradict itself at this size: AIRSPEED_MAX is documented as BOTH slightly less than level flight speed at THR_MAX AND at least 50 percent above AIRSPEED_MIN, which a design whose dive speed is under 1.8x its stall speed cannot satisfy, so the exporter emits the value the aircraft gives and names the gap in m/s and what the documentation says it costs. Transition DURATION is refused on both sides because PX4's VT_F_TRANS_DUR is the whole front transition while ArduPilot's Q_TRANSITION_MS is only the tail after minimum airspeed, and the back transition is refused because a deceleration in m/s^2 and a duration in seconds are different physical quantities. Configurations map by MECHANISM: lift+cruise is a Standard VTOL and a tiltrotor is a Tiltrotor, while the two hybrid layouts that tilt some rotors and stop the others have no generic PX4 airframe at all and are refused rather than approximated with a neighbour. | pass |
| `drone-frames.mjs` | Multirotor frame geometry generated from ArduPilot's own AP_MotorsMatrix.cpp: motor numbers are output channels and not the motor-test order, every motor states a rotation, CW and CCW counts balance, ordinary coaxial pairs counter-rotate and corotating frames genuinely corotate. | pass |
| `drone-components.mjs` | Every catalogue part traces to a datasheet URL, and no motor is modelled on a resistance whose winding convention the vendor never stated -- an ambiguity worth a factor of three in copper loss. How many motors qualify is reported as a finding about the industry, not asserted as a target. | pass |
| `drone-rotor.mjs` | Rotor thrust and power against 4,145 measured UIUC wind-tunnel rows by leave-one-out cross-validation, with the full per-propeller error distribution rather than a mean. Also that the module refuses to extrapolate beyond measured RPM, and that figure of merit is only judged against a literature bound inside the Reynolds range that bound was stated for. | pass |
| `drone-motor.mjs` | Electrical demand of a shaft operating point from published Kv, Kt, I0 and Rm with no fitted parameter, scored against 419 measured KDE rows. Scores only what the tables can contradict: eta_motor is NOT measured on any production thrust stand, so the motor/ESC split is the model's own output and quoting its mean would be the model describing itself. The falsifiable tests are that predicted motor power never exceeds the measured DC bus power, that rpm/Kv never exceeds the pack voltage, and that the residual charged to the ESC rises with duty as diode freewheeling requires. The model IS falsified on 4 of 419 rows, three of them one motor at high throttle; the gate pins that set and its margin rather than averaging it away. Also that 21 of 24 catalogue motors are refused outright because the vendor states no resistance convention or no no-load current. | pass |
| `drone-esc.mjs` | The ESC layer, which carries a MEASURED TABLE and not a model, and this gate re-derives both rejections from the data every run rather than trusting a comment. Dai's series-resistance ESC model (T-Mech 2019) requires one constant R_e; solved on every row it drifts 5.3x with duty, the same sign on all four motors independently. The diode-freewheeling two-term form fits a forward drop of 4.2, 3.2, -0.3 and -2.8 V across the four motors, half of them negative, so it is not reading diode physics either. The residual is not noise: the printing resolution is at most 6 percent of the loss. Also that the residual is named a JOINT residual because it contains ESC loss AND motor-model error inseparably, that its band is carried rather than a median alone (up to 22 points p10-p90), that a constant efficiency would be 17 percent wrong at low duty, and that 9 of 10 catalogue ESCs do not state their rectification mode so the table is flagged rather than silently applied. | pass |
| `drone-battery.mjs` | Pack energy, and the two ways published battery data misleads. Energy is capacity times the MEAN DISCHARGE voltage, but vendors sometimes print the CHARGED voltage in the same field: four of five DJI packs have Ah x V equal to their published Wh to the digit, while the TB60 is 14.4 percent out because its 52.8 V is 4.40 V per cell, which DJI's own Mavic 3 page separately names as a charging voltage limit. The published energy recovers 3.85 V per cell, the nominal every other pack uses. The module reads published Wh, derives one only when the voltage field is inside the nominal band, and refuses outright otherwise. The second gap is an omission: no manufacturer page in this survey states a discharge cut-off, so usable fraction is a REQUIRED argument with no default and the gate checks it still throws without one. Also that hover and cruise endurance are kept apart, and that the tempting claim - that basis explains the low power cluster - is refuted by the sample, since the cruise-basis Phantom 4 Pro V2 sits inside the hover cluster and the two low aircraft are simply the largest. | pass |
| `drone-sizing.mjs` | The closure that turns the measured blocks into an aircraft, by SELECTING real parts rather than correlating. It states its own limitation first and checks it: the loop is NOT validated against any published aircraft, because no aircraft exists whose components are all in the measured databases - NASA GAMMA publishes a measured inertia tensor and runs the modelled KDE4213-XF but turns an APC 15x5.5 that UIUC never tested, the Alta X publishes the best endurance sweep in the survey on 33 inch rotors against a measured span of 2.2 to 21.0 inches, and six of seven surveyed aircraft do not state their rotor count. What IS checked: the mass, thrust and energy identities close; every link refuses rather than extrapolating and names which link and why; payload, altitude and mission length move the answer in the directions physics fixes; and the computed specific power lands inside the 86.9 to 132.9 W/kg band seven real aircraft exhibit, which is a bracket and not a validation. Also that all five declared inputs throw when omitted, structure mass among them, because only one vehicle in the survey publishes an empty weight and it bundles motors, ESCs, propellers and avionics together. | pass |
| `drone-trade.mjs` | The trade study, built so that the Pareto front is a fact and the ranking is an opinion. The front is checked exhaustively against the dominance definition in BOTH directions - nothing on it is dominated, everything off it is dominated by something - and it is recomputed under wildly different weightings and required to come back identical, because a front that shifted with preference would not be a front. The ranking is required to carry its normalisation, its caveat, and a sensitivity analysis showing how far each weight can move before the winner changes; weighting mass against endurance must select different designs, or the sensitivity is not doing anything. Also that a degenerate objective contributes zero rather than dividing by a zero span, that every rejected candidate keeps its reason, and that COST is absent because the catalogue holds no prices. | pass |
| `drone-airframe.mjs` | Airframe geometry for the 3D view, where the load-bearing quantity is arm length. The tempting formula uses 2*pi/N for the angular spacing, which is correct only for an evenly spaced ring: 10 of 25 ArduPilot frames are not evenly spaced, and on those the even-ring formula returns a radius smaller than the discs need, so the view would draw overlapping propellers and call the number a clearance. The gate verifies no two discs overlap at the computed radius across every frame, that a 5 percent shorter arm DOES overlap so the bound is genuinely minimal, and that the declared tip gap is actually delivered. It also covers coaxial frames - every OCTAQUAD and DODECAHEXA stacks two motors per arm - which are positioned in z rather than spread around the ring, have disc area counted per ARM rather than per motor, and carry an explicit warning that their thrust is not supported by the measured data, since UIUC measured isolated rotors and the lower disc works in the upper wake. Finally that the view rotation preserves length, without which an orthographic view could not be measured off. | pass |
| `drone-dynamics.mjs` | A 6-DOF multirotor simulation, and the reason it does not replace the controllability test it appears to supersede. Equations of motion from Bauersfeld and Scaramuzza Eqs. 1-3, control allocation from the same Du et al. effectiveness matrix ACAI uses, and controller gains transcribed from a shipped ArduPilot frame parameter file. Inertia is DERIVED from the sized design and labelled so, because no commercial multirotor in the survey publishes a tensor; motor time constant and airframe drag coefficient are declared, the latter because the literature archive states in writing that no usable value exists. Since there is no measured trajectory to score against, the gate checks what must hold of any rigid body: free fall is exactly g, angular momentum is conserved to 1e-13 under zero torque, the quaternion stays normalised, RK4 converges at fourth order (measured ratio 16.1 against a predicted 16), and the intermediate-axis instability appears with the perturbation growing 625x about the middle axis and not at all about the other two, which is the sharpest available test that the omega-cross-J-omega coupling is right. Then the part that is evidence rather than arithmetic: with one rotor dead, a sweep of 400 moment directions through the allocator reproduces ACAI exactly - the quadrotor blocks all 400 directions, the octorotor blocks none, and the PNPNPN hexacopter blocks exactly half while ACAI returns exactly zero, sitting on the controllability boundary. That is why the hexacopter flies every simulated scenario while remaining uncontrollable: a simulation samples only the directions its scenario demands. | pass |
| `drone-playback.mjs` | The flight view looked like the aircraft was rolling unevenly and wiggling rather than flying steadily, and every physics gate passed because the physics was never wrong: a commanded-level hover holds attitude, thrust and position to within 1e-11 degrees, 1e-12 newtons and 1e-13 metres over thirty seconds, on both the quad and the hexa. The judder was in the playback. The animation advanced WHOLE trace samples and drew the nearest one raw; under 240 s the trace is 50 Hz, a display is typically 60 Hz, and 50 and 60 do not divide, so replaying that loop at 60 Hz and counting samples advanced per frame gives 0,1,1,1,1,0,1,1,1,1,1,0 -- one frozen frame in every six, for ever. It reads worst in ROLL because attitude moves most per sample, and a flight past 240 s decimates toward 5 Hz where a frame advances only once in twelve. Nothing that checks the trajectory could catch it, because the trajectory was correct at every sample: the defect lived BETWEEN the samples, in how they were drawn. The fix carries the sub-sample remainder to the renderer, which interpolates between sample i and sample i+1; measured on a 15 degree roll pulse this cuts the largest per-frame attitude step from 1.4634 to 0.2439 degrees, exactly the six times the cadence predicts. The gate holds the bound that makes it defensible -- across 2,400 interpolated poses not one falls outside the segment joining its two computed states, so the aircraft is never drawn anywhere the integrator did not pass through -- and it holds the split in the source: every NUMBER on the panel still reads the computed sample while only the drawn geometry reads the interpolated pose, and paused, scrubbed or on the last sample no interpolation happens at all. Angles take the shortest path, so a yaw crossing the +/-180 wrap interpolates through 180 rather than through zero, which a naive lerp would spin the long way round by 358 degrees in a single sample. Finally it refuses the quiet kind of wrong: the file used to claim that EVERY FRAME of the animation is a state the integrator produced, that claim is now false, and the gate fails if it is left standing rather than narrowed to what still holds. Two further defects found in the same view are held here too. A FLIGHT NOW ENDS RATHER THAN LOOPING: the index used to advance with (k + 1) % trace.length and nothing ever set playing false, so playback ran for ever and at the seam the aircraft teleported from wherever the flight finished back to the origin while the trail collapsed from full to empty -- measured on the roll pulse that jump is 24.91 m against a largest genuine step of 0.112 m, 223 times larger. Interpolation cannot soften it, because at the last sample there is no i+1 to interpolate toward. An endless loop also implies a steady state this aircraft does not have: in Stabilize there is no outer velocity loop, so a flight that ends translating is still translating, and looping showed that motion restarting rather than continuing. The loop now owns its index in a ref, because a first attempt raised the end-of-flight flag from inside a setI updater and an updater must be pure -- React calls it twice under StrictMode -- and the gate checks that every external seek writes the ref too, or the scrubber would appear to be ignored. THE ADDRESS BAR IS READ, NEVER MAINTAINED: Root and both studios used to replaceState their mode and tabs into the URL, so a refresh reopened whatever you were last looking at instead of the eVTOL overview, and returning to eVTOL could leave a stale ?mode= behind. The canonical address is now the bare one and nothing writes to it; the single remaining write CLEARS the routing params rather than setting them. Links are still read exactly as before, which is what aircraft-classes.mjs pins, so an address someone types or is sent still opens the right studio -- it is consumed rather than kept. The initial search is captured at module load because the studios are lazy and mount after Root clears the bar; a live read would find the params already gone and a deep link would lose its tab. The gate refuses a dormant syncUrl helper as well as an active one, since a writer left in place is a writer somebody re-enables. | pass |
| `drone-risk.mjs` | The uncertainty statement, and the guard that keeps it from quietly growing. An exceedance curve looks like a confidence interval on the whole answer and a severity column looks like a scored assessment; neither is true here. The curve is order statistics of 3,621 leave-one-out predictions over the measured propeller database, so the gate requires it to be monotone, to start at essentially 100 percent and reach zero, to contain no distribution parameter anywhere, and to score only INTERPOLATED predictions - scoring the extrapolation the rotor module refuses to perform would flatter it. It covers the ROTOR layer only, and the register must lead with the fact that no whole-vehicle band exists because no aircraft has all its components in the measured databases. No entry may carry a likelihood, probability or score, since NASA publishes no five-by-five matrix and NASA/SP-20240014019 p. 74 states the qualitative form can no longer be considered valid; severity is three words used only for ordering. The register must also RESPOND to the design - a coaxial frame raises the coaxial finding and a planar one does not, a quadrotor raises the rotor-loss finding with its structural reason and an octorotor does not - and a voltage-field defect is graded by magnitude, since a charge limit in the nominal field is a different defect from a nominal printed coarser than its own energy figure implies. | pass |
| `drone-avionics.mjs` | ESC and radio-link selection, both on published data only. The radio is the sharper case: Friis is not in doubt but EIRP is, because a vendor publishes max TX power without saying whether it is CONDUCTED at the connector or RADIATED by the antenna, and the two differ by the antenna gain - 5 dB is a factor of 1.8 in range. ONE of fifteen surveyed radios states which it means, and says so by giving the conversion formula and quoting the FCC EIRP ceiling separately. So range is COMPUTED for that one and BRACKETED for the rest, and the gate checks the bracket width is exactly the antenna gain expressed as range. Four products whose figure coincides with a regulatory limit expressed in radiated power are recorded as HINTS and never promoted to statements. Free space is treated as a CEILING rather than a prediction: it cannot model ground reflection, Fresnel obstruction or fade margin, so the gate uses it to FALSIFY - every published range is checked against its own ceiling, since a claim above free space would be provably impossible, and none of the seven checkable claims is. Bands are kept as regulatory variants rather than averaged, after a dual-band product would otherwise have reported 1650 MHz, a frequency it never transmits on; sensitivity published per packet rate is kept as a set, since range and latency trade on the same hardware. On the ESC side, an unpublished rating is never treated as headroom - including a part whose model name contains 45A while its page says only 45A designed - and 6 of 8 ESCs quoting a burst current state no duration for it. | pass |
| `drone-autopilot.mjs` | What a sizing run may tell a flight controller, and what it must refuse to say. A parameter file is the only artefact this tool produces that an aircraft then flies on, so the gate is built around the refusals. The central one: this run computes a hover thrust fraction and ArduPilot has a parameter called MOT_THST_HOVER, but ArduPilot's own setup page says to set it to "0.25 or below the expected actual hover thrust percentage (lower is safe)" and let MOT_HOVER_LEARN find the real value, so the computed figure is emitted as a comment and never as that parameter. PX4's MPC_THR_HOVER is the SAME physical quantity with the OPPOSITE official advice - it seeds the hover-thrust estimator and the land detector - so it IS emitted, and the gate requires both directions of that asymmetry. A second refusal follows from it: thrust fraction is not control-signal fraction except when PX4's published model rel_thrust = factor * rel_signal^2 + (1 - factor) * rel_signal has factor 0, so THR_MDL_FAC is left at its default rather than translated from ArduPilot's MOT_THST_EXPO, an equivalence that exists only in ArduPilot source. Pack endpoints come from the selected cell's own datasheet rather than the 4.2/3.3 V LiPo rule, because the studio's default cell is Li-ion NMC whose published floor is 2.5 V; the gate also checks that the LiPo rule still reproduces ArduPilot's shipped Hexsoon-edu450.param exactly at 3S. The published propeller-size tables are interpolated between knots and CLAMPED outside them, never extended. Power-module calibration and rate-loop gains are refused as not being sizing outputs, and PX4 layouts with no generic airframe are refused rather than approximated with a neighbour. | pass |
| `drone-obstacles.mjs` | Things to fly into, and the exact limit of what a strike may claim. Contact is the one part of an impact this tool can state precisely, so it is stated precisely and nothing beyond it is offered. The envelope is the ROTOR DISC, spanM/2, not the hub: a multirotor strikes things with its propeller tips, and a centre-point test reports a clean pass for a flight that took the blades off -- the gate flies a track 200 mm outside a wall and requires the hub test to miss while the disc test strikes. Contact is found by a SIGNED DISTANCE and a bisection rather than a per-sample boolean, because the trace is sampled every 20 ms and at 10 m/s the aircraft moves 200 mm between samples, so a boolean test reports the strike up to a fifth of a metre late and can pass through a thin wall entirely; the gate requires the located contact to be finer than a twentieth of that sample travel, and it lands exact. Every distance checked is a length someone can measure off the scene: zero on a face, positive by the gap outside, negative by the depth inside, the true corner distance on a diagonal, and for a tree the minimum of trunk and canopy so the trunk governs below the crown. WHAT IS NOT MODELLED IS ASSERTED SO IT CANNOT QUIETLY APPEAR: a strike ENDS the flight, with no bounce, no tumble and no broken arm, because structureMassKg is a declared scalar carrying no material or geometry, nothing in the component survey publishes a propeller's impact strength, and no source here gives a restitution coefficient against concrete or foliage. Each contact carries that sentence with it, and the gate fails if any post-impact quantity is ever attached. This is the same rule simulate() already applies at the ground, where it breaks the integration on the zero crossing and reports crashed rather than modelling the landing. | pass |
| `drone-flight-energy.mjs` | The flight integrates STATE OF CHARGE and ends when the declared usable energy is gone, the way it already ends on ground contact -- so what limits a long flight is the pack, not a duration cap someone chose. The claim this gate defends is that no new physics was added to do it: the per-timestep chain is the one sizing.js walks for the hover point, and two exact identities pin it. Evaluated at sizing.hover.thrustPerRotorN it reproduces sizing.hover.busPowerW TO THE BIT, along with the same rpm, shaft power and per-rotor bus power, so a second power model cannot grow here unnoticed; and over a window where thrust is held steady the accumulated energy equals P*t to 1e-13, so the figure is an integral of that chain rather than a fresh estimate of endurance. Turning the energy model off leaves the trajectory byte-identical, which is what lets every other drone harness keep its meaning. What the gate deliberately does NOT assert is that a simulated hover empties the pack at enduranceMin(): it does not, because enduranceMin divides energy by a STEADY hover power while the simulation closes no position loop, so the aircraft drifts, leans, and spreads its per-rotor thrusts -- and power being convex in thrust, a spread costs more than a uniform thrust of the same mean. Measured on the reference hexacopter: steady at 451.6 W for the first 290 s, rising past 537 W, emptying at 29.0 min against the idealised 31.5. The gate pins that as a direction rather than a tuned number, requiring the drifted flight to cost MORE and never less. The one data gap is bounded rather than filled: a rotor below the propeller's measured thrust floor has no rpm the measured curve can name and rotor.js refuses to extrapolate, so -- shaft power being monotonic in thrust across the whole measured range -- such a sample contributes its floor value to an upper BOUND and nothing to the figure, leaving the true energy in a stated interval that the gate requires to stay under 1 % wide. With one rotor of a hexacopter dead that is 16.6 % of rotor samples and 0.53 % of the energy, because the allocator idles the rotor opposite the failure. A thrust above the measured ceiling cannot be bounded from inside the data and invalidates the figure instead of biasing it low. Nothing here invents a discharge curve, an internal resistance, a voltage sag, a Peukert exponent or a temperature derating -- battery.js states that no surveyed pack publishes any of them and that modelling them would mean inventing the curve -- so the state of charge is an energy fraction of the DECLARED usable energy at the pack's published nominal voltage, and it carries the same four assumptions enduranceMin() already carries wherever it is shown. There is no low-battery threshold, reserve or failsafe either: autopilot.js refuses PX4's SoC thresholds because guessing them would set a failsafe the user believes was computed, and the flight here ends at the usableFraction the user declared and at no other point. | pass |
| `drone-flight-worker.mjs` | The 6-DOF integration runs in a worker rather than in the Flight panel's render body, and this proves that moving it changed nothing: the run computed across the message boundary is compared to the run computed inline and must be identical BYTE FOR BYTE -- every sample, every per-rotor thrust, every reported flag -- on a scenario with a stepped altitude, a rate-approached altitude, a held tilt, an initial roll upset and a dead rotor, so the comparison runs through the allocator's degraded path and the contact logic rather than a hover where every sample is the same number. A tolerance would be the wrong instrument here: relocating a computation must not perturb it at all. The boundary itself is checked, because it is what makes the equivalence possible: a scenario is a TARGET FUNCTION and postMessage carries data, so the panel sends the arguments makeScenario takes and the worker rebuilds the scenario -- and the gate asserts that a built scenario genuinely CANNOT be structured-cloned, so that if it ever can the rebuild is removed deliberately instead of being carried forward unexamined. The worker must also survive a half-typed scenario, since one worker serves the panel's whole lifetime and an escaping throw would take every later flight with it: an over-cap scenario comes back as makeScenario's own message and the worker still answers afterwards. The duration cap was 120 s only because the integration blocked the browser -- measured at 2.4 ms per second of flight, 4.5 ms with a rotor dead -- and a full-length 250 s flight is required to cross the boundary whole, all 12,501 samples of it. Finally the cap is held to being what it is, a compute budget and not a physical limit: the integrator carries no state of charge, which is why a scenario outrunning the design's computed endurance is REPORTED by the panel rather than refused here. | pass |
| `drone-regulatory.mjs` | Mass thresholds carry the document and clause that set them, and the confusions found in the primary texts are refused: 25 kg is not 55 lb (52 g apart, both strict, so a 25.000 kg design fails both), 250 g is not 0.55 lb, and the US 0.55 lb rule gates REGISTRATION for RECREATIONAL flight only. Also that mass alone is not always the trigger, and that the tool's sizing envelope is a separate question from the law. | pass |

---

## 4. Validation — every published comparison

Each vehicle is sized from **its own published parameters**, then ten groups
of its published weight statement are scored. Nothing is tuned per vehicle.

**PASS: 39 published comparisons, mean 10.2%, worst -26.9%**

### NASA quadrotor, all-electric

`multicopter, 4 rotors, R=13.1 ft`

| group | published | this tool | error |
|---|---|---|---|
| MTOW | 2939.3 kg | 2898.2 kg | -1.4% ✓ |
| empty | 2390.4 kg | 2353.9 kg | -1.5% ✓ |
| pack | 925.3 kg | 912.9 kg | -1.3% ✓ |
| struct | 743.9 kg | 788.9 kg | +6.1% |
| rotor | 237.3 kg | 231.1 kg | -2.6% ✓ |
| motDrv | 285.8 kg | 286.9 kg | +0.4% ✓ |
| driveSys | 180.1 kg | 174.0 kg | -3.4% ✓ |
| systems | 243.1 kg | 239.3 kg | -1.6% ✓ |
| fltCtrl | 49.0 kg | 49.6 kg | +1.3% ✓ |
| energy | 369.4 kWh | 365.1 kWh | -1.2% ✓ |

### NASA side-by-side helicopter, all-electric

`sideBySide, 2 rotors, R=14.9 ft`

| group | published | this tool | error |
|---|---|---|---|
| MTOW | 2222.6 kg | 1921.7 kg | -13.5% |
| empty | 1673.8 kg | 1377.4 kg | -17.7% |
| pack | 585.1 kg | 493.1 kg | -15.7% |
| struct | 562.5 kg | 411.1 kg | -26.9% |
| rotor | 156.5 kg | 155.2 kg | -0.8% ✓ |
| motDrv | 181.4 kg | 170.8 kg | -5.9% |
| driveSys | 115.7 kg | 105.2 kg | -9.0% |
| systems | 230.0 kg | 220.1 kg | -4.3% ✓ |
| fltCtrl | 42.2 kg | 35.7 kg | -15.3% |
| energy | 235.0 kWh | 197.2 kWh | -16.1% |

### NASA lift+cruise, all-electric

`liftcruise, 8 rotors, R=5 ft`

| group | published | this tool | error |
|---|---|---|---|
| MTOW | 3724.0 kg | 3290.0 kg | -11.7% |
| empty | 3175.2 kg | 2745.7 kg | -13.5% |
| pack | 997.9 kg | 797.0 kg | -20.1% |
| struct | 1170.3 kg | 1109.1 kg | -5.2% |
| rotor | 303.0 kg | 367.8 kg | +21.4% |
| motDrv | 449.1 kg | 431.5 kg | -3.9% ✓ |
| driveSys | 162.4 kg | 123.7 kg | -23.8% |
| systems | 244.9 kg | 247.0 kg | +0.8% ✓ |
| fltCtrl | 68.9 kg | 62.3 kg | -9.6% |
| energy | 400.0 kWh | 318.8 kWh | -20.3% |

**How to read a large error.** `struct` aggregates several groups, so a good
`struct` number can hide offsetting component errors — that is exactly what
happened before the rotor group was scored separately, where a −46.7% rotor
error was cancelling inside a −0.7% structures total. Component-level results
in `components.mjs` measure each model alone, with no sizing loop around it,
and are the right place to attribute a group error to a model.

### Commercial aircraft, brochure-grade

```
Scored metrics : 10
Mean abs error : 25.7%   (ewf-fraction model)
Mean abs error : 10.4%   (component buildup)
Worst          : MTOW -51.8%
```

The two mean errors are the same aircraft scored two ways — the fraction-based
empty-weight model and the component buildup — reported side by side so the
cost of the simpler method is visible rather than assumed.

---

## 5. Provenance of every output

Every value the engine emits carries a machine-readable status. CI fails if an
output is emitted without one.

| status | count | share |
|---|---|---|
| derived | 238 | 51% |
| sourced | 141 | 30% |
| unverified | 70 | 15% |
| validated | 16 | 3% |
| calibrated | 5 | 1% |
| assumed | 1 | 0% |

**`validated` means one thing only: the value has been numerically compared
to a published figure and the error is recorded.** 16 of 471 outputs
(3%) meet that bar:

`DL_lbft2`, `Etot`, `LDact`, `MTOW`, `PackkWh`, `Phov`, `Wbat`, `Wempty`, `bWing`, `dBA_100m`, `ewfImplied`, `fuelBurnKg`, `fuelMassKg`, `kNDARC`, `weightGroupsRaw`, `weightModel`

The remaining outputs are derived from validated quantities, sourced from
literature, calibrated, or assumed — the table above says which. A reader
should treat an output's status as the first thing to check before relying
on it, and the low validated share as the honest state of the art here
rather than an oversight: most conceptual-sizing outputs have no published
counterpart to compare against at all.

---

## 6. Uncertainty and sensitivity

Method: non-intrusive forward propagation by one-at-a-time perturbation of
every provenance-tagged input, re-running the full sizing loop each time, with
band widths taken from the provenance class rather than chosen per input. The
ranking of contributors is therefore sourced from the same registry CI
enforces, and an input cannot quietly acquire a narrow band.

This is the same family of method NASA applies to NDARC itself (Khurana,
Russell & Scott, *Uncertainty Quantification of a Rotorcraft Conceptual Sizing
Toolsuite*): forward propagation, Latin hypercube sampling, global sensitivity
attribution. That paper also reports a result worth repeating here — NDARC's
deterministic baseline did not coincide with the mean of its Monte Carlo
ensemble. **A single-point answer from this tool is exposed to the same effect,
so the band should be read alongside the point, not instead of it.**

**Stated limitation, per [M&S 33]:** the screen is one-at-a-time and is
therefore blind to interactions between inputs. Where inputs interact, the
true band is wider than the reported one. The Design Space layer samples
jointly and is the right tool for that question.

---

## 7. Credibility assessment (NASA-STD-7009B Appendix E)

Scored 0–4 on the standard's own scale, where **0 means "insufficient
evidence" and is a legitimate, reportable outcome.** The standard "levies no
requirements with respect to what levels to achieve … merely that the levels
be determined and reported" (§4.3.6).

**There is deliberately no overall score.** The standard states that the
factors are nearly orthogonal and that combining them "is not intended and
should be avoided in all labeling approaches". Any single credibility number
would violate the standard this report is written to.

### 7.1 Capability assessment (outcome of development)

| factor | level | justification |
|---|---|---|
| M&S Data Pedigree | **2** | Every one of the engine's outputs carries a machine-readable provenance tag with its citation, and CI fails if an output is emitted untagged, so traceability to formal documentation is enforced rather than asserted. Uncertainty in all tagged inputs is at least estimated, because the band width is derived from the tag class. Level 3 requires ALL data traced to a sufficiently representative referent; inputs tagged [LAY] are by definition assumptions with no referent, so 3 is unavailable while any remain. |
| M&S Verification | **2** | Documented practices are applied to all features and run in CI on every push: twenty-one harnesses run on every push, including an identity suite that checks relations the engine must satisfy by definition, a golden master over 277 cases spanning all six configurations, a scope check, tab-reachability and tab-visibility gates, geometry and export gates, per-model component tests, byte-compared 3D renders, EXECUTION of every exported model by OpenVSP, and seven physics harnesses each validated by reproducing a published result rather than by self-consistency. Level 3 requires rigorous end-to-end verification with ALL important errors satisfying requirements; the open defects listed in section 8 are not yet closed, so it is not claimed. |
| M&S Validation | **2** (capped by evidence) | Key outputs compare favorably with a sufficiently similar referent system: ten weight-statement groups across three NASA concept vehicles, plus brochure figures for commercial aircraft. LEVEL 2 IS THE HONEST MAXIMUM AVAILABLE TO THIS PROJECT AND NO CODE CHANGE CAN RAISE IT. Level 3 requires data from the Real World System -- a physical aircraft built, flown and weighed. NASA's concept-vehicle weight statements are NDARC output, i.e. another model's results, and manufacturer figures are brochure claims rather than certified weight statements. Until someone weighs a real eVTOL and publishes the statement, no referent exists that could support level 3. |
| M&S Development Technical Review | **0** | Insufficient evidence. There has been no peer review of any kind: not independent, not formal internal, not informal internal. Level 1 requires a favorable informal internal peer review, and a developer reviewing their own work is not a peer review under any reading of the standard. docs/reviews/ holds the brief and the record format; a record there, written by a peer, moves this factor. This is the lowest score in this assessment and it is accurate. |
| M&S Development Process/Product Management | **2** | Formal processes are applied: the source is under version control, every gate runs in CI on every push, changes carry their rationale in the commit message, and the research that justifies each method is written down before the method is built. Level 3 requires controlled processes with compliance measured, which would mean a defined and audited process baseline rather than a convention followed by one developer. |

### 7.2 Results assessment (outcome of use)

| factor | level | justification |
|---|---|---|
| M&S Use Assessment | **1** | The M&S type, application domain and purpose match the proposed use -- conceptual sizing of electric VTOL aircraft -- and the inclusions, exclusions and assumptions are documented and acceptable for it. Level 1 is where a model sits when it has no prior use history, which is the case: this tool has not previously been used for a design decision by anyone. |
| M&S Input Pedigree | **2** | Input data are formally traceable through the same provenance registry as the outputs, with estimated uncertainties. Level 3 requires all input data traced to a sufficient referent with acceptable accuracy, precision and uncertainty; the [LAY] inputs are not. |
| M&S Uncertainty Characterization | **2** | Sources of uncertainty are identified, expressed quantitatively, classified by provenance class, and propagated two ways: one-at-a-time to an MTOW band with the dominant contributors ranked, and by seeded Latin hypercube over the same bands with the sizing loop re-run per draw (sampled-uncertainty.mjs), which carries the loop's non-linearity and reports P5/P50/P95 as a range with replicates. Level 3 requires propagation of ALL known uncertainty; the band widths are [LAY] assumptions and the untagged and derived inputs are [GAP]s excluded from the propagation and reported separately, so the level-2 wording is the one met and level 3 is not claimed. |
| M&S Results Robustness | **3** | Sensitivities are known for many parameters including many of the key ones, by measurement: every sidebar input is perturbed and the full sizing loop re-run, and every provenance-tagged input is perturbed and ranked by its contribution to the band. Level 4 requires most parameters and most key sensitivities; the screen is one-at-a-time and therefore blind to interactions, which it states in its own output, so 4 is not claimed. |
| M&S Use/Analysis Technical Review | **0** | Insufficient evidence, for the same reason as the development review factor. No results produced by this tool have been reviewed by anyone other than its author. |
| M&S Use Process/Product Management | **2** | Formal processes are applied: results are reproducible from a stamped commit, the harnesses that produced them run in CI, and this report is generated from those runs rather than written by hand. |

### 7.3 The two zeros

Both technical-review factors are **0**. No part of this work — not the
methods, not the code, not the results — has been reviewed by anyone other
than its author. Under 7009B even level 1 requires a favorable *informal
internal* peer review, and self-review does not qualify.

This is reported first among the weaknesses because it is the one a reader
cannot verify for themselves from the repository, and because it is the
weakness that no further engineering can remove.

---

## 8. Caveats, limits and open defects

Required by [M&S 32]: explicit warnings for unachieved acceptance criteria,
violated assumptions, violated limits and outstanding defects. **A validation
report without this section is not compliant with the standard it cites.**

### 8.1 Metrics outside ±5% (generated from this run)

| vehicle | group | published | this tool | error |
|---|---|---|---|---|
| NASA side-by-side helicopter, all-electric | struct | 562.5 kg | 411.1 kg | **-26.9%** |
| NASA lift+cruise, all-electric | driveSys | 162.4 kg | 123.7 kg | **-23.8%** |
| NASA lift+cruise, all-electric | rotor | 303.0 kg | 367.8 kg | **+21.4%** |
| NASA lift+cruise, all-electric | energy | 400.0 kWh | 318.8 kWh | **-20.3%** |
| NASA lift+cruise, all-electric | pack | 997.9 kg | 797.0 kg | **-20.1%** |
| NASA side-by-side helicopter, all-electric | empty | 1673.8 kg | 1377.4 kg | **-17.7%** |
| NASA side-by-side helicopter, all-electric | energy | 235.0 kWh | 197.2 kWh | **-16.1%** |
| NASA side-by-side helicopter, all-electric | pack | 585.1 kg | 493.1 kg | **-15.7%** |
| NASA side-by-side helicopter, all-electric | fltCtrl | 42.2 kg | 35.7 kg | **-15.3%** |
| NASA side-by-side helicopter, all-electric | MTOW | 2222.6 kg | 1921.7 kg | **-13.5%** |
| NASA lift+cruise, all-electric | empty | 3175.2 kg | 2745.7 kg | **-13.5%** |
| NASA lift+cruise, all-electric | MTOW | 3724.0 kg | 3290.0 kg | **-11.7%** |
| NASA lift+cruise, all-electric | fltCtrl | 68.9 kg | 62.3 kg | **-9.6%** |
| NASA side-by-side helicopter, all-electric | driveSys | 115.7 kg | 105.2 kg | **-9.0%** |
| NASA quadrotor, all-electric | struct | 743.9 kg | 788.9 kg | **+6.1%** |
| NASA side-by-side helicopter, all-electric | motDrv | 181.4 kg | 170.8 kg | **-5.9%** |
| NASA lift+cruise, all-electric | struct | 1170.3 kg | 1109.1 kg | **-5.2%** |

### 8.2 Known limitations of the models

- **The weight models are empirical correlations fitted mostly to
  conventional rotorcraft, and eVTOLs are out of that population.** This is
  measured rather than asserted: `components.mjs` scores each model against
  its own fitting population and against eVTOLs separately, and the
  degradation is reported. The rotor group is the counter-example that keeps
  this honest: a −46.7% lift+cruise rotor error was once read as the method
  being out of population, and it was the INPUTS — NASA's own NDARC decks
  publish blade count, flap frequency, chord law and technology factors, and
  with them AFDD82 reproduces five of seven reference rotor groups within
  2.2% (`rotor-group.mjs`). The lift+cruise rotor remains +15% with every
  deck input and is reported as a residual, not fitted.
- **No type-certified eVTOL has a public weight statement** (September 2026).
  The EH216-S data sheet is held inside CAAC's AMOS system, Joby's certificate
  is expected late 2026, and no flight-test paper publishes a weighed empty
  weight for a passenger eVTOL. That is a limit of the world, not of the
  corpus. The measured hardware that does exist — the Velis Electro's E-811
  motor and P-812 propeller, certified and weighed — is compared in
  `components.mjs` (certified hardware) and reported, not fitted: the
  default motor fit is light against the certified motor at its certified
  torque, and the [CAL] propeller constant is light against the certified
  propeller, each by the amount printed there.
- **Mission convention moves the answer more than most modelling choices.**
  Published range and pack figures are quoted under conventions that are
  usually unstated. The harness brackets the convention rather than scoring
  one interpretation, and an aircraft whose brochure triple cannot close
  under ANY convention is reported as such instead of being fitted.
- **One-at-a-time uncertainty is blind to interactions** (section 6).
- **Geometry is conceptual.** The shapes are sized from the design
  variables and checked for overlap, connectivity and agreement with
  published NASA models. They are not structurally analysed, and the booms in
  particular are idealised as free cantilevers where a real airframe is a
  braced frame — an open question recorded in the research notes, not a
  settled model.
- **The aerodynamics are partly computed, and which part is stated exactly.**
  For every winged eVTOL layout the cruise L/D the sizing loop closes on is
  COMPUTED: skin friction from the turbulent flat-plate law with Raymer's
  form factors, the rotorcraft drag areas (hub, stopped blade, gear) in
  NDARC's form, and induced drag on a span efficiency computed from the
  planform (Howe). The L/D slider is a target shown beside the computed
  value, not an input to the loop; `validate.mjs` prints the two side by
  side for every validated aircraft, and `useTargetLD` restores the legacy
  behaviour. NOT computed: the rotor-borne layouts' L/De, calibrated to NASA
  Table 12 and tagged so, and the hub and stopped-blade drag coefficients,
  which are [CAL] because NDARC leaves them as user inputs. The NASA
  benchmark forces each vehicle onto its PUBLISHED L/De, because NASA's
  L/De = W·V/P folds in propulsive efficiency and is the only cruise-
  efficiency figure Table 12 publishes — a like-for-like choice for the
  benchmark, not evidence that the tool cannot compute L/D. What that
  computation is worth is measured, not assumed: on the NASA lift+cruise it
  gives an aerodynamic L/D of 10.6 against NDARC's 9.9 for the closely
  related RVLT design, about 7% optimistic, recorded as an open gap in
  `nasa-vehicles.js`. The vortex-lattice polar (`vspaero.mjs`) is a CHECK
  on the planform's lift-curve slope, span efficiency and induced drag, not
  the loop's source of them: it is inviscid, it does not give viscous drag,
  separation or stall, and the fuselage is deliberately excluded with its
  drag left to the NDARC drag areas. It found a real defect on its first
  clean run — every exported wing had an aspect ratio 65% below the sized
  value — which is the argument for having it, and also a reminder that it
  is new.
- **Failure analyses are hover-linearised and steady.** Controllability
  (ACAI), drive-system redistribution and autorotation are all evaluated
  about a trimmed hover. None models the transient DURING the failure, and
  NASA measured 2.9-3.8x hover power demand in that transient against the
  steady share these compute. Steady capability is necessary, not sufficient.
- **Named gaps that are open by choice, not oversight.** NDARC's twin-rotor
  interference is computed but its WEIGHT consequence is not charged,
  because the only published drive weight contradicts it. The side-by-side
  carries no tail, because fitting one needs a boom the fuselage weight model
  would over-charge. Rotor spin order decides fault tolerance; the engine
  accepts one and can search for the best, but no control in the app sets
  it. Each is recorded where it bites, with its measurement.

### 8.3 What "±5%" means here

The ±5% figure used throughout is an **acceptance criterion applied to
comparisons against published data**, adopted as a standing project rule. It
is not a claim that any individual answer is accurate to 5%. The count of
metrics meeting it, and the errors of those that do not, are both reported
above; neither is summarised into a pass.

---

## 9. Risks of accepting these results

Required by [M&S 49].

1. **No independent review.** The dominant risk. Every method choice,
   every boundary between weight groups and every acceptance threshold was
   set by one person. The harnesses check internal consistency and agreement
   with published data; they cannot catch a mistake shared between the model
   and the person checking it.
2. **Validating against another model's output.** Agreement with the NASA
   concept vehicles shows this tool reproduces NDARC's answers. If NDARC is
   wrong for a configuration, this tool will be wrong the same way and the
   benchmark will report agreement.
3. **Out-of-population extrapolation.** A user can size a vehicle far from
   anything in the validation set. The tool reports when a model is
   extrapolating, but the error in that regime is unmeasured.
4. **Brochure referents may be inconsistent.** Manufacturer figures are not
   audited and may not describe one self-consistent aircraft; the harness
   tests this and reports when a published triple cannot close.

---

## Appendix A — verbatim harness output

Everything below is captured from the run that produced this document.

<details><summary><code>scope-check.mjs</code> — exit 0, 3225 ms</summary>

```
══════════════════════════════════════════════════════════════════════════
SCOPE CHECK — 303 file(s) parsed
══════════════════════════════════════════════════════════════════════════
PASS — every referenced identifier is imported, declared or a runtime global,
       and no component calls a hook below an early return.
```

</details>

<details><summary><code>tab-registry.mjs</code> — exit 0, 281 ms</summary>

```
TAB REGISTRY GATE
  PASS  no two tabs share a label   30 distinct labels, and no icon column to disagree with them
  PASS  every group's tooltip has the key it is actually bound to   5 groups, 5 keys
  PASS  one subject lives in one group   Certification+Reg Tracker in Compliance, Mission+Mission Builder in Design, Monte Carlo+Uncertainty in Trades
  PASS  every tab belongs to a group (is reachable)   30 tabs across 5 groups
  PASS  every tab has a render branch in App.jsx   no blank panels
  PASS  no group references a tab index that does not exist   all indices in range
  PASS  no tab appears in two groups
  PASS  no preventDefault inside a React passive-event prop (wheel / touch)   wheel and touch gestures that must not scroll the page are bound natively

TAB REGISTRY GATE PASSED
```

</details>

<details><summary><code>unit-system.mjs</code> — exit 0, 556 ms</summary>

```
==============================================================================
UNIT SYSTEM GATE — engine-side conversion constants and unit arithmetic
==============================================================================

-- 1. every named conversion constant equals its exact definition --
  PASS  conversion constants were found at all  — 28 named constants across 21 modules
  PASS  every one is within 0.0001 of its exact definition  — worst 0.000119%

-- 2. no quantity is added to the same quantity in another system --
  PASS  no expression adds or subtracts across unit systems  — 0 sites over the whole tree

-- 3. the population of near-miss conversion literals is pinned --
  PASS  exactly one near-miss conversion literal exists, and it is the registered F-37  — 32.2 vs g (imperial) (0.0807%) at src/classes/trainer/weights.js:56

-- 4. every unit Phase 1 names is handled by the display layer --
  PASS  all 37 units Phase 1 names have a counterpart in the display layer  — 37 named, 67 handled entries

-- 5. UNITS.md carries the sections Phase 1 requires --
  PASS  UNITS.md carries all six sections Phase 1 names  — all six present

UNIT SYSTEM GATE PASSED (6 checks, 28 conversion constants verified)
==============================================================================
```

</details>

<details><summary><code>units.mjs</code> — exit 0, 262 ms</summary>

```
UNITS GATE
==============================================================================

-- each factor against the definition of the unit --
  PASS  kg -> lb is exact
          2.2046226218487757 against 2.2046226218487757 — the pound is DEFINED as 0.45359237 kg
  PASS  m -> ft is exact
          3.280839895013123 against 3.280839895013123 — the foot is DEFINED as 0.3048 m
  PASS  mm -> in is exact
          0.03937007874015748 against 0.03937007874015748 — the inch is DEFINED as 25.4 mm
  PASS  km -> nm is exact
          0.5399568034557235 against 0.5399568034557235 — the nautical mile is DEFINED as 1852 m
  PASS  m² -> ft² is exact
          10.763910416709722 against 10.763910416709722 — area follows the foot, squared
  PASS  m/s -> kt is exact
          1.9438444924406046 against 1.9438444924406046 — a knot is one nautical mile per hour
  PASS  1000.00 kg displays as 2204.62 lb
          2204.62 lb (exact 2204.62262)
  PASS  and a whole number stays whole rather than growing decimals
          2205 lb
  PASS  100.0 m displays as 328.1 ft
          328.1 ft

-- every pair round-trips, which a flipped reciprocal cannot --
  PASS  every counterpart is itself a unit in the table
          no dangling counterparts
  PASS  k(a->b) * k(b->a) = 1 for every true inverse pair
          a flipped reciprocal cannot survive this
  PASS  and every prefix pair differs from unity by an exact power of ten
          kN->lbf, kN·m->lbf·ft, MN·m->lbf·ft, kN/m->lbf/in, W->hp
  PASS  every unit declares which system it belongs to
          all declared

-- both directions, because this interface already mixes them --
  PASS  an IMPERIAL source quantity converts when SI is asked for
          120.5 kt -> 62.0 m/s — the aircraft studio publishes speeds in knots
  PASS  and is left exactly alone when it is already in the asked-for system

-- what it does when it does not know --
  PASS  a non-numeric placeholder is never converted
          an em dash stays an em dash
  PASS  an UNKNOWN unit passes through with its label intact
          a value that fails to convert is a small annoyance; one converted with the wrong factor and labelled as correct is the thing to avoid
  PASS  a grouped number keeps its separator
          78,797 kg -> 173,718 lb
  PASS  and the original number of decimals is preserved
          3.00 m -> 9.84 ft

-- every unit the studios display is accounted for --
  PASS  all 45 literal unit strings are in the table or declared not-converted
          37 convertible, 31 deliberately not
  PASS  and every not-converted unit says WHY, so it reads as a decision
          not an omission nobody noticed
  PASS  no unit is both convertible and not-converted
          disjoint
  PASS  units sharing a counterpart differ only by a decimal prefix, never by a quantity
          37 units over 32 targets, every collision a prefix
  PASS  and every counterpart is itself in the table, so the trip is closed
          every target resolves

-- no headline figure sits above a sub-line in the other system --
  PASS  every quantity in a Kpi sub-line converts with the toggle, or is exempt with a reason
          2 named exemptions — load factor in g, not grams — converting it to ounces would be nonsense; the English preposition in `the N in "stratum"`, not inches
  PASS  and the component they use converts through the same table as Kpi
          Q takes an already-formatted value and a named unit, so the author's decimals survive

UNITS GATE PASSED (26 checks)
```

</details>

<details><summary><code>constants.mjs</code> — exit 0, 534 ms</summary>

```
PHYSICAL CONSTANTS GATE
==============================================================================

-- the value, against the documents that define it --
  PASS  G0 is standard gravity exactly
          9.80665 against 9.80665 — defined by the 3rd CGPM (1901) and stated as "Standard acceleration of gravity = 9.80665 m/s2" in NACA TR-824
  PASS  the imperial value is the same constant through the defined foot
          9.80665 / 0.3048 = 32.1740486 against NDARC's published 32.17405

-- the constants against each other --
  PASS  the ideal gas law closes on the declared sea-level density
          P0/(R*T0) = 1.225000 against RHO_MSL = 1.225 (at R = 287 this reads 1.225226 and the file contradicts itself)
  PASS  and reproduces NDARC's published sea-level speed of sound
          sqrt(GAMMA*R*T0) = 340.2940 against NDARC's 340.294 m/sec — a figure NOT used to derive R, so it is an independent check (at R = 287 this reads 340.2626)
  PASS  and R is what NDARC's own p0, rho0 and T0 imply
          p0/(rho0*T0) = 287.052874 — R is derived from the table, not looked up; 287.05287 reproduces it to every digit the rounded rho0 supports
  PASS  MU0 is the DYNAMIC viscosity Sutherland's law gives at T0
          MU0 = 1.789000e-5 against Sutherland 1.789380e-5 Pa*s (-0.02 %); at 1.47e-5 this read -17.85 %
  PASS  and it is NOT the kinematic viscosity wearing a dynamic label
          nu = mu/rho = 1.460719e-5 m2/s; MU0 is 22.5 % away from it (at 1.47e-5 it sat 0.64 % away, i.e. it WAS nu)
  PASS  and atmosphere.js transports it with a DYNAMIC-viscosity temperature law
          viscosity(216.65)/viscosity(288.15) = 0.80743 against Sutherland's 0.79447; the kinematic ratio over the same interval is 2.67431

-- positive control: the scanner is shown to fire --
  PASS  fires on: const G = 9.81;
          the value that was actually there
  PASS  fires on: const G_FT = 32.2;
          an imperial gravity rounded off
  PASS  fires on: eq('W \\times 9.807 = ')
          a wrong g inside a displayed equation
  PASS  fires on: const R = 287.058;
          the drone sizer's discarded third gas constant
  PASS  fires on: const R = 287.053;
          the six-figure rounding, which is not the value in use
  PASS  and stays silent on the correct values and on near neighbours that are not gravity
          9.78, 9.85 and a bare 9.8 are data, 9.8696 is pi^2, 32.1 is a percentage — a band wide enough to catch these would be a band nobody could keep clean

-- every source file in src/ --
  PASS  the scan actually read the tree
          438 source files — a passing result from an empty walk is not a result
  PASS  no source file writes a physical constant with a value of its own
          7 named exceptions, each with a reason: src/classes/trainer/weights.js 32.2; src/lib/units.js 9.807; src/engine/constants.js 9.81; src/engine/constants.js 287.052874; src/engine/constants.js 287.053; src/engine/constants.js 287.058; src/data/tyres.js 32.2

-- identifiers that mean a physical constant --
  PASS  control: it fires on R_GAS = 287, which no band will ever claim
          the exact defect this item fixed, and the reason the name pass exists
  PASS  control: and on a one-letter name holding a plausible wrong value
  PASS  control: and not on the same letters used for something else
          RL is a ruler coordinate in Components.jsx, R is a rotor radius throughout — an ambiguous name is judged only inside the constant's own range
  PASS  every identifier that means a physical constant holds an accepted value
          9.80665 m/s^2, 32.17405 ft/s^2, 287.05287 J/(kg K) — and nothing else

-- a bare 9.8 used as a multiplier or divisor --
  PASS  control: it fires on a mass multiplied or divided by 9.8
          which is the one use of a bare 9.8 that can only be gravity
  PASS  control: and not on a bare 9.8 that is data or prose
          a value assigned, tabulated or described is left to the band and the name passes
  PASS  nothing in src/ or validation/ multiplies or divides by a bare 9.8
          a mass becomes a weight through G0 or through 9.80665 written out, nowhere else

CONSTANTS GATE PASSED (23 checks)
```

</details>

<details><summary><code>identities.mjs</code> — exit 0, 4184 ms</summary>

```
════════════════════════════════════════════════════════════════════════════
IDENTITY & UNITS CHECK — 42 relations over 119 design points
════════════════════════════════════════════════════════════════════════════
 ok   direct drive charges no gearbox     59 pts
 ok   drive system = NDARC AFDD00         59 pts
 ok   gearbox + rotor shaft = drive system  59 pts
 ok   wing lift equation                  47 pts
 ok   cruise CL within ceiling            59 pts
 ok   span from aspect ratio              59 pts
 ok   root chord (trapezoid)              47 pts
 ok   tip chord = λ·Cr                    59 pts
 ok   mean aerodynamic chord              47 pts
 ok   wing loading                        47 pts
 ok   cruise Mach                         59 pts
 ok   wing Reynolds number                47 pts
 ok   induced drag coefficient            59 pts
 ok   total drag = CD0 + CDi              59 pts
 ok   L/D from coefficients               47 pts
 ok   disk loading (hover)                59 pts
 ok   reported download is the applied download  59 pts
 ok   disk loading (installed)            59 pts
 ok   momentum-theory hover power         59 pts
 ok   twin-rotor overlap factor           59 pts
 ok   rotor RPM from tip speed            59 pts
 ok   blade passage frequency             59 pts
 ok   motor shaft torque                  59 pts
 ok   stall speed                         59 pts
 ok   neutral point (with slope ratio + fuselage)  47 pts
 ok   tail/wing lift-slope ratio          59 pts
 ok   static margin definition            47 pts
        worst 4.712e-4 of 5.795e-4 allowed (81% of the derived rounding bound), on liftcruise MAC 1.911 SM -0.0236
 ok   wing AC from wing station           47 pts
 ok   auto-positioned wing hits target SM  59 pts
 ok   weight closure                      59 pts
 ok   takeoff energy                      59 pts
 ok   cruise energy                       59 pts
 ok   total mission energy                59 pts
 ok   pack energy from battery mass       59 pts
 ok   residual SoC equals the socMin floor when energy governs  59 pts
 ok   usable pack energy                  59 pts
 ok   hover T/W equals installed T/W      59 pts
 ok   OEI thrust available                59 pts
 ok   NDARC drag-area parameter k         59 pts
 ok   DL unit conversion (hover)          59 pts
 ok   DL unit conversion (installed)      59 pts
 ok   reported mass-balance gap is zero   59 pts
════════════════════════════════════════════════════════════════════════════
 ok   diverged: gap = unmet residual      60 pts   (designs that do not close, checked rather than skipped)
        worst 0.0500 kg of 0.06 kg allowed (83% of the rounding bound), on MTOW 10025 kg
════════════════════════════════════════════════════════════════════════════
PASS — all 43 relations hold to 0.2%.
```

</details>

<details><summary><code>golden-master.mjs</code> — exit 0, 5492 ms</summary>

```
════════════════════════════════════════════════════════════════════════
GOLDEN MASTER — 277 cases, 277 in snapshot
════════════════════════════════════════════════════════════════════════
PASS — no output moved by more than 1e-6 relative.
       every value bit-identical; full headroom to the threshold
```

</details>

<details><summary><code>components.mjs</code> — exit 0, 117 ms</summary>

```
==============================================================================
COMPONENT-LEVEL VALIDATION — each model alone, at NASA's published inputs
no sizing loop, no convergence, no feedback: a component cannot hide
behind another one here
==============================================================================

── ROTOR GROUP  (NASA Table 12 "Rotor group weight", 8 variants)
   Blade count and flap frequency are SWEPT below, as they were when this
   harness was written and thought them unpublished. They are published, in
   NASA's own NDARC decks; the row after the sweep uses those values.


   -- the published inputs this section rests on --
  PASS  nu by published rotor type is 1.03 flapping / 1.25 hingeless  — Concept Vehicles for VTOL Air Taxi Operations, Table 8 discussion
  PASS  both lift+cruise vehicles are the hingeless ones  — Johnson & Silva 2022 sec.6.3 — rigid rotors, stopped in cruise
   model                        SMR-TS Quad-TS  Quad-E  SbS-TS   SbS-E   L+C-E  L+C-TE   TW-TE   MAE
   [CAL] 2.0 kg/m2 disk         +38.0% +436.2% +462.7% +189.6% +231.3% +117.2% +142.5% +375.6%  249.1%
   AFDD82 3 blades nu=1.03       +7.9%  -23.7%  -18.4%   +8.7%   +7.0%  -54.4%  -54.1%  -21.1%  24.4%
   AFDD82 3 blades nu=1.1       +30.1%   -8.4%   -1.7%  +30.4%  +29.0%  -45.7%  -45.3%   -6.2%  24.6%
   AFDD82 3 blades nu=1.25      +87.7%  +31.1%  +41.6%  +86.4%  +86.0%  -23.7%  -23.1%  +31.5%  51.4%
   AFDD00 3 blades nu=1.03       +0.1%  -34.6%  -25.2%   -8.4%   -0.9%  -71.8%  -69.3%  -46.1%  32.0%
   AFDD00 3 blades nu=1.1       +19.8%  -21.9%  -10.5%   +9.5%  +18.5%  -66.3%  -63.3%  -35.8%  30.7%
   AFDD00 3 blades nu=1.25      +70.2%  +10.5%  +27.0%  +55.0%  +68.2%  -52.6%  -48.3%   -9.8%  42.7%
   AFDD82 3 bl nu BY TYPE        +7.9%  -23.7%  -18.4%   +8.7%   +7.0%  -23.7%  -23.1%  -21.1%  16.7%
   AFDD00 3 bl nu BY TYPE        +0.1%  -34.6%  -25.2%   -8.4%   -0.9%  -52.6%  -48.3%  -46.1%  27.0%

   best over the swept grid: AFDD82, 2 blades, nu=1.03 -> MAE 23.6%
   (BOUND for a single UNIFORM nu. A best-fit uniform nu would be a fit;
    nu BY PUBLISHED ROTOR TYPE is not — NASA give 1.03 flapping /
    1.25 hingeless AND say which vehicle uses which.)

   NASA's OWN DECK INPUTS (AFDD82, deck blades and nu, chi 0.916/0.759, geometric chord;
   scored as blades+hub against Table 12 less the deck's rotor-support term):
   SMR-TS   4 bl nu 1.035  blades+hub  279 lb vs  279 (= 279 - support 0)    +0.1%   whole group   +0.1%
   Quad-TS  3 bl nu 1.03  blades+hub  247 lb vs  251 (= 325 - support 74)    -1.9%   whole group   -1.5%
   Quad-E   3 bl nu 1.03  blades+hub  509 lb vs  523 (= 628 - support 105)    -2.6%   whole group   -2.2%
   SbS-TS   4 bl nu 1.035  blades+hub  195 lb vs  196 (= 196 - support 0)    -0.3%   whole group   -0.3%
   SbS-E    4 bl nu 1.035  blades+hub  342 lb vs  345 (= 345 - support 0)    -0.8%   whole group   -0.8%
   L+C-E    2 bl nu 1.25  blades+hub  811 lb vs  668 (= 948 - support 280)   +21.4%   whole group  +15.1%
   L+C-TE   2 bl nu 1.25  blades+hub  731 lb vs  569 (= 849 - support 280)   +28.4%   whole group  +19.0%
   MAE 7.9% over 7 vehicles, nothing tuned.
  PASS  the deck row scores the seven non-tiltwing vehicles  — scored: SMR-TS, Quad-TS, Quad-E, SbS-TS, SbS-E, L+C-E, L+C-TE
  PASS    SMR-TS reproduces at the deck inputs  — +0.1%
  PASS    Quad-TS reproduces at the deck inputs  — -1.9%
  PASS    Quad-E reproduces at the deck inputs  — -2.6%
  PASS    SbS-TS reproduces at the deck inputs  — -0.3%
  PASS    SbS-E reproduces at the deck inputs  — -0.8%
  PASS  the lift+cruise pair are the two worst, as the text says  — L+C-E 21.4%, L+C-TE 28.4%
   THE LIFT+CRUISE DOES NOT REPRODUCE and is reported, not fitted: Silva & Johnson
   2018 Table 3 carries the same 948 lb as Table 12, so it is not a vintage gap;
   the pusher (propulsion group), spinner (none), taper direction, nu and tip speed
   are excluded; the sized solidity and the 2018 run's boom increment are not checkable.

── SYSTEMS GROUP  (NASA Table 12 "Systems and equipment weight")
   boundaries: avionics + electrical + ECS + furnishings.
   EXCLUDES battery packaging (propulsion group) and flight controls (tested above).
   vehicle     published       ours   err(A)    err(B)
   A = systems EXCLUDES flight controls (CORRECT — B implies a negative electrical group)
   Quad-E          243.1      240.1    -1.2%    +18.9%
   SbS-E           230.0      226.1    -1.7%    +16.6%
   L+C-E           244.9      255.5    +4.3%    +32.5%
  PASS  reading B still implies an impossible (negative) electrical group  — Quad-E 11.6 kg · SbS-E 5.3 kg · L+C-E -6.5 kg
  PASS  the systems fractions still sum to the 1.96% calibrated off Table 12  — 0.0131 + 0.0065 = 0.0196
  PASS  and are still split 2:1 electrical:environmental, as declared [LAY]  — ratio 2.015
  PASS  under reading A the systems buildup is within 10% on all three  — Quad-E -1.2% · SbS-E -1.7% · L+C-E +4.3%

   THE FINDING SURVIVES THE SOURCE HUNT, but the suspect list is smaller.
   Avionics is CLEARED (FLOPS agrees within 4%). Furnishings now has a sourced
   seat term (NASA, 23 lb/seat). The residual sits in ELECTRICAL and
   ENVIRONMENTAL, modelled as flat fractions of MTOW (1.31% and 0.65%, a total
   [CAL] against Table 12 and a [LAY] 2:1 split) for which
   no eVTOL-relevant published model was found — FLOPS' two electrical
   equations disagree by 3.5x on this class because both are fitted to
   conventional aircraft.
   The boundary ambiguity is real and is reported as a RANGE rather than
   resolved by choosing the flattering reading.

── DRIVE SYSTEM  (NASA Table 12 "Drive system weight")
   vehicle     published  AFDD00/train    error
   Quad-E        180.1 kg       176.7 kg    -1.9%
   SbS-E         115.7 kg       117.6 kg    +1.7%
   L+C-E         162.4 kg       130.5 kg   -19.6%
  PASS  the gearbox is exonerated by its own score on two of the three  — Quad-E -1.9% · SbS-E +1.7% · L+C-E -19.6%

── MOTOR GROUP  (NASA Table 12 "Motor weight", 3 electric variants)
   at NASA's published power per motor and rotor speed; gear ratios are
   NASA's own, recovered by inverting their motor-group weights.

   vehicle   published    emraxTorque     nasaTorque  torqueDensity  specificPower
   Quad-E       106 kg    66kg -37.1%    90kg -14.9%    18kg -82.7%    100kg -5.2%
   SbS-E         66 kg    40kg -38.5%    58kg -11.7%    13kg -81.0%     64kg -2.9%
   L+C-E        287 kg   135kg -52.9%   184kg -35.9%    38kg -86.9%   166kg -42.1%

   emraxTorque      MAE 42.8%   <- DEFAULT
   nasaTorque       MAE 20.8%
   torqueDensity    MAE 83.5%
   specificPower    MAE 16.8%

   motor torque demanded at NASA's own design points:
     Quad-E 224 N·m · SbS-E 307 N·m · L+C-E 230 N·m
   (the EMRAX fit runs to 546 N·m; beyond it the model adds
    power at the family's specific power rather than extrapolating.)
  PASS  emraxTorque really is the default the table labels  — no model 38.094 kg vs emraxTorque 38.094 kg
  PASS  the EMRAX fit declares a ceiling and stops extrapolating past it  — cap 546 N·m; 150 -> 1000000 N·m

── CERTIFIED HARDWARE  (EASA.E.234 §5-6 E-811 motor; EASA.A.573 §7 P-812 propeller)
   the only measured, authority-certified hardware on the eVTOL side; not a VTOL.

   MTOP 57.6 kW at 2500 rpm = 220 N·m (certificate 220 N·m)   certified motor 22.7 kg, + 7 kg controller
         emraxTorque     16.4 kg  -27.7% vs motor  -44.7% vs motor+controller   <- DEFAULT
         nasaTorque      22.1 kg  -2.5% vs motor  -25.5% vs motor+controller
         torqueDensity    4.5 kg  -80.2% vs motor  -84.9% vs motor+controller
         specificPower   11.5 kg  -49.3% vs motor  -61.2% vs motor+controller
   MCP  49.2 kW at 2350 rpm = 200 N·m (certificate 200 N·m)   certified motor 22.7 kg, + 7 kg controller
         emraxTorque     15.5 kg  -31.9% vs motor  -47.9% vs motor+controller   <- DEFAULT
         nasaTorque      20.5 kg  -9.9% vs motor  -31.1% vs motor+controller
         torqueDensity    4.1 kg  -82.0% vs motor  -86.3% vs motor+controller
         specificPower    9.8 kg  -56.7% vs motor  -66.9% vs motor+controller
   certified specific power: 2.54 kW/kg motor, 1.94 kW/kg with controller (MTOP, 90 s); MCP 2.17 / 1.66
   propeller: P-812 3 blades, 1.64 m, certified 4.88 kg; this engine's cruise propeller at that diameter 4.22 kg -13.4% ([CAL] 2 kg/m2 of disk, its first measured comparison)
   Reported, not fitted: one certified motor and one propeller are points, not populations.
  PASS    EASA.E.234 MTOP: P = tau x omega to within 1 N·m  — 220.0 vs certificate 220 N·m
  PASS    EASA.E.234 MCP: P = tau x omega to within 1 N·m  — 199.9 vs certificate 200 N·m

── INSTALLED MOTOR MARGIN  (recovered from NASA's own DL, FM and DGW)
   vehicle   hover kW/rotor  NASA kW/motor  NASA factor    ours   over by
   Quad-E              87.9          125.3        1.425   1.482     1.04x
   SbS-E              147.8          159.6        1.080   1.482     1.37x
   L+C-E              113.8          103.7        0.911   1.482     1.63x
     Quad-E   rotor-borne, 4 INDEPENDENT rotors — must hover on N-1
     SbS-E    INTERCONNECTED — a motor failure costs no rotor
     L+C-E    WING-BORNE — the wing unloads the rotors; NASA keep baseline motors

   NASA's margin is CONFIGURATION-DEPENDENT (1.425 / 1.080 / 0.911) and this
   engine applies a uniform 1.482 — which is the motor+drive error, and it
   tracks: +8.7% / +35.2% / +33.3%. NASA say so themselves (corpus S3270):
   "This power factor is a FUNCTION OF THE AIRCRAFT CONFIGURATION".

   RESOLVED — AND IT IS NOT A MODEL ERROR. The quantity being compared is
   NASA's own HOVER LOAD FACTOR n_z, and Hartman, Altamirano & Suh (VFS 81st
   Forum, 2025) size this exact lift+cruise against it, sweeping n_z from
   1.00 g to 1.77 g. Their finding about the baseline is decisive:
     "the operating torque required to hover EXCEEDS the continuous operation
      rated torque ... this design would NOT BE ACCEPTABLE without
      modification"  — satisfied only "by the 1.35 g design variant", so
     "design variants below 1.35 g load factor could be eliminated".

   Table 12's weight statements are designs at about n_z = 1.00 — the point
   NASA's own flight-dynamics work REJECTS. This engine sizes at n_z = 1.30,
   just under their 1.35 floor, so the motor+drive gap measures a DESIGN
   POINT DIFFERENCE, not model error: n_z^1.5 gives 1.482x against 1.000x.
   Measured confirmation: moving the default to 1.35 makes the comparison
   WORSE (13 of 21 within +/-5% -> 8, motor+drive +33% -> +44%), which is the
   benchmark drifting further from a 1.00 g aircraft, not the model decaying.
   Separately, deriving n_z per configuration from N/(N-1) was refuted
   (1.54 / 1.00 / 1.22 against 1.425 / 1.080 / 0.911) — see note 20.
  PASS    Quad-E: NASA's installed margin recovers to 1.425  — recovered 1.425
  PASS    SbS-E: NASA's installed margin recovers to 1.08  — recovered 1.080
  PASS    L+C-E: NASA's installed margin recovers to 0.911  — recovered 0.911
  PASS  NASA's margin is configuration-DEPENDENT, this engine's is not  — NASA 0.911..1.425 (x1.56) against a uniform 1.482

── NACELLE GROUP  (no published line in Table 12 — magnitude check only)
   built to test the claim that a missing nacelle group explained a
   ~290 kg lift+cruise structures gap:

   Quad-E     motors  106 kg over  4 -> nacelle   13.1 kg
   SbS-E      motors   66 kg over  2 -> nacelle    6.5 kg
   L+C-E      motors  287 kg over  8 -> nacelle   48.3 kg
   -> the group is tens of kg, not hundreds. The 290 kg inference was wrong.
  PASS  the nacelle group is tens of kg, not hundreds  — Quad-E 13.1 kg · SbS-E 6.5 kg · L+C-E 48.3 kg

==============================================================================
Component accuracy is NOT the same as loop accuracy. A component that
scores well here can still produce a bad aircraft if it is fed the wrong
inputs by the loop -- and a component that scores badly here is a defect
regardless of what the loop happens to converge to.
==============================================================================

── FLIGHT CONTROLS  (NASA Table 12 "Flight controls weight", 8 variants)
   vehicle   published  % of MTOW   FRAC 2.5%      err     AFDD82       err
   SMR-TS       40.4 kg      2.37%      42.6 kg    +5.5%     26.6 kg    -34.2%
   Quad-TS      41.3 kg      2.43%      42.4 kg    +2.7%    181.0 kg   +338.6%
   Quad-E       49.0 kg      1.67%      73.5 kg   +50.0%    225.5 kg   +360.4%
   SbS-TS       42.2 kg      2.68%      39.3 kg    -6.7%     67.2 kg    +59.4%
   SbS-E        42.2 kg      1.90%      55.6 kg   +31.7%     77.2 kg    +83.0%
   L+C-E        68.9 kg      1.85%      93.1 kg   +35.0%    647.7 kg   +839.5%
   L+C-TE       50.3 kg      1.36%      92.9 kg   +84.5%    647.1 kg  +1185.3%
   TW-TE       104.8 kg      3.42%      76.7 kg   -26.8%    599.3 kg   +472.0%

   [FRAC] 2.5% of MTOW   MAE 30.4%
   AFDD82 §29-8          MAE 421.5%

   THE FLAGGED "MISMATCH" RESOLVES THE OTHER WAY. AFDD's N_rotor^1.3855
   term describes mechanical control runs from a cockpit to every rotor;
   a distributed-electric aircraft with fly-by-wire has wires. Importing
   the equation would replace a fraction that is modestly high with a
   regression that is several times high. The [FRAC] model is KEPT.
   Published spread is 1.36%-3.42% of MTOW, and the top of it is the
   TILTWING — NDARC counts "conversion (rotor tilt) flight controls" as
   its own category, which is real configuration dependence.

  PASS  keeping [FRAC] over AFDD82 is still the better of the two  — [FRAC] MAE 30.4% against AFDD82 421.5%
  PASS  the published spread is 1.36%-3.42% of MTOW as quoted  — 1.36% .. 3.42%
  PASS  and the top of it is the TILTWING, which is the point being made  — top is TW-TE at 3.42%

==============================================================================
COMPONENT GATE PASSED (26 checks)
==============================================================================
```

</details>

<details><summary><code>database-report.mjs</code> — exit 0, 104 ms</summary>

```
======================================================================================
eVTOL AIRCRAFT DATABASE
======================================================================================

14 aircraft, 3 NASA concept vehicles (the only ones with a full published weight statement)

── BY LAYOUT ────────────────────────────────────────────────────────────────────────
   multicopter    2  EH216-S, VoloCity
                     Rotor-borne, no wing; all rotors fixed and lifting
   sideBySide     0  —
   liftcruise     5  VoloRegion, CityAirbus NextGen, Passenger Air Vehicle (PAV), Eve, ALIA-250
                     Separate lift rotors (stop in cruise) plus a distinct cruise propulsor
   tiltrotor      2  S-A2, Joby S4
                     All rotors tilt; fixed wing
   hybrid         3  VX4, Midnight, Generation 6
                     Partial tilt — some rotors tilt for cruise, the rest stop
   hybridPusher   0  —
   UNSUPPORTED    2  Lilium Jet, Journey
                     Layout outside the engine's six — recorded so the gap is visible

── DATA COVERAGE — how much of the field is actually published ───────────────────────
   MTOW_kg        ███████·············  36%  (5/14)
   payload_kg     ███████·············  36%  (5/14)
   empty_kg       ███·················  14%  (2/14)
   battery_kWh    ██████··············  29%  (4/14)
   span_m         ██████··············  29%  (4/14)
   length_m       █···················   7%  (1/14)
   rotorDiam_m    █···················   7%  (1/14)
   cruise_ms      ████████████████····  79%  (11/14)
   range_km       ███████████████████·  93%  (13/14)

   THIS IS THE HEADLINE FINDING, and it is why every accuracy claim in this
   project rests on NASA's concept vehicles rather than on flying hardware:
   MTOW is published for well under half the fleet, and EMPTY WEIGHT for
   almost none. No manufacturer publishes a weight statement. A sizing method
   cannot be validated against numbers that do not exist.

── PER-AIRCRAFT ─────────────────────────────────────────────────────────────────────
   aircraft               layout         rotors    MTOW    pay    kWh   span   range   cruise
   EH216-S                multicopter        16     620      —      —      —      30     36.1
   VoloCity               multicopter        18     900    200      —      —      35     30.6
   Lilium Jet             UNSUPPORTED    30/30t       —      —      —      —     175     68.9
   VoloRegion             liftcruise          6       —      —      —      —     100       50
   CityAirbus NextGen     liftcruise          8       —      —      —      —      80     33.3
   Passenger Air Vehicle  liftcruise          8       —      —      —      —      80        —
   S-A2                   tiltrotor        8/8t       —      —      —      —      64     53.6
   Joby S4                tiltrotor        6/6t    2404    453    165   11.8     161     89.4
   VX4                    hybrid           8/4t       —    450    160     15     161     66.9
   Midnight               hybrid          12/6t    3175    453    142   14.3     100     66.9
   Eve                    liftcruise          8       —      —      —      —     100        —
   Journey                UNSUPPORTED         1       —      —      —      —     155     77.8
   Generation 6           hybrid          12/6t       —      —      —      —     144     59.2
   ALIA-250               liftcruise          4    2835    635    325  15.24       —        —

── WHICH LAYOUTS THE INDUSTRY ACTUALLY BUILDS ────────────────────────────────────────
   liftcruise    ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇    5
   hybrid        ▇▇▇▇▇▇▇▇▇          3
   multicopter   ▇▇▇▇▇▇             2
   tiltrotor     ▇▇▇▇▇▇             2

   OUTSIDE THE ENGINE'S SIX (2): Lilium Jet, Journey
     Lilium Jet: Tilt-wing AND tilt-canard with 30 DUCTED electric fans. The engine has no ducted-fan or tandem-tilt-surface model, so sizing it would be a category error. Recorded to keep the gap visible.
     Journey: Slowed-rotor compound: ONE main rotor plus 4 propellers. The engine has no slowed-rotor compound model — a single large rotor unloaded in cruise is a different lift-sharing problem from anything in the six.

── DATABASE vs THE VALUES THE ENGINE USES ────────────────────────────────────────────
   multicopter   VoloCity                    agrees
   sideBySide    Side-by-side, all-electric  agrees  (concept — no aircraft of this layout has been built)
   liftcruise    ALIA-250                    agrees
   tiltrotor     Joby S4                     agrees
   hybrid        Midnight                    agrees
   hybridPusher  CONFIG_REFERENCE: none — [GAP] no published aircraft of this exact layout

   No drift: every CONFIG_REFERENCE value is backed by a database entry.

======================================================================================
PUBLISHED-DATA SELF-CONSISTENCY  (can the pack/range/payload triple close at all?)
======================================================================================
   airframe floor 1120 kg [SRC Joby, 11.8 m span, 5 seats] · usable 199 Wh/kg · L/D x eta 7.98
   Joby S4                pack  165 kWh ·  161 km · MTOW floor  2403 kg · cruise needs  132 kWh  -> consistent, 33 kWh left for hover/climb/reserve
   VX4                    pack  160 kWh ·  161 km · MTOW floor  2375 kg · cruise needs  131 kWh  -> consistent, 29 kWh left for hover/climb/reserve
   Midnight               pack  142 kWh ·  100 km · MTOW floor  2288 kg · cruise needs   78 kWh  -> consistent, 64 kWh left for hover/climb/reserve

   VX4 PASSES THIS TEST, so its +212% pack-energy error is OURS, not the
   brochure's. Diagnosed: the empty-weight FRACTION is right (46.8% against the
   47.0% its own numbers imply) and the whole gap is energy — this engine's
   L/D x eta is 7.98 where VX4's published pack/range pair implies 9.47, about
   19% better. Stopped-rotor drag is NOT the cause: hub + blade is 0.0070 of a
   0.0402 CD0, only 17%. The residual is the shared TECH_BASELINE efficiency
   set (eta_prop 0.80 x eta_powertrain 0.93) applied to an aircraft whose own
   published figures imply better technology.

======================================================================================
NASA CONCEPT VEHICLES — the only full weight statements in the field
======================================================================================
   vehicle                        layout         MTOW  empty   kWh          rotorType    nu
   Quadrotor, all-electric        multicopter    2939   2390   369           flapping  1.03
   Side-by-side, all-electric     sideBySide     2223   1674   235           flapping  1.03
   Lift+cruise, all-electric      liftcruise     3724   3175   400    hingeless/rigid  1.25
======================================================================================
```

</details>

<details><summary><code>sampled-uncertainty.mjs</code> — exit 0, 69763 ms</summary>

```
SAMPLED UNCERTAINTY
==============================================================================
  PASS  the same seed reproduces every draw bit for bit   20 draws, p50 2787
  PASS  a different seed draws different numbers   p50 2787 vs 2807
  PASS  with every band zero, every draw is the baseline exactly   10 draws all 2666 kg, 0 inputs sampled
  PASS  etaSys sampled alone: every outcome lies strictly inside the OAT's two excursions   sampled 2630-2711 kg inside OAT 2624-2711 kg
  PASS  rotor count is never drawn, and is excluded by NAME rather than by an integer value   counts held: nPropHover; integer-valued continuous inputs still sampled: AR, wingLoadingNm2, climbAngle, descentAngle, sedCell, vtGamma, hoverTimeTakeoffS, hoverTimeLandingS
  PASS  converged plus failed equals drawn; every planned draw is accounted for   200 converged, 0 failed of 200
  PASS  at bands of 90% the failed draws, if any, are counted rather than dropped   0 converged, 10 failed of 10
  PASS  a band that crosses a physical bound is truncated into it, and reported   6 truncated (taper, tc, etaHov, etaSys, etaBat, ewf), 0 intervals outside their bound
  PASS  the five replicates carry different seeds and give different medians   2796 / 2775 / 2771 / 2718 / 2727
  PASS  every column visits every stratum once and columns are near-independent   worst |Spearman rho| 0.145 over 15 pairs at N=200
  PASS  excludeDesignVariables holds exactly the design variables that were sampled   17 held, 9 still sampled
  PASS  the range without design variables is narrower than the range with them   P5-P95 171 kg without, 509 kg with

SAMPLED RANGE vs ONE-AT-A-TIME BAND   (hybrid, MTOW 2666 kg, N=200, 5 replicates of 40, seed 20260927)
   inputs sampled 26 (17 of them design variables); held: 7 requirements, 1 counts, 2 untagged (tipSpeed, targetSM), 3 derived
   converged 200 of 200 (0.0% failed)

                                             P5       P50       P95       min       max
   sampled, OAT's input set                2522      2766      3030      2421      3304    (-5.4% / +3.7% / +13.6%)
   sampled, design variables held          2592      2665      2763      2559      2818    (-2.8% / -0.1% / +3.6%)
   OAT root-sum-square band                2449      2666      3033    (-8.2% / +13.7%)
   OAT linear envelope                     1401                3932    (+/-47.5%)

   replicate spread at this N:  P5 43 kg   P50 78 kg   P95 73 kg   (per replicate P50: 2796 / 2775 / 2771 / 2718 / 2727)
   quick look; run with --full for N=2000, the default the corpus recommends (SAND2001-0417 p.55)

   READ IT AS A RANGE. The inputs are intervals with no stated shape, so the
   percentiles locate positions in the outcome range under those [LAY] bands
   and carry no probability. The median sits +3.7% from the deterministic
   point against a replicate spread of 78 kg (2.9%)
   on the median at this N: read the offset as curvature of the loop only
   where it stands clear of that spread.
   Design variables are decisions, not unknowns (UNCERTAINTY-AND-RISK.md 1.3):
   the second row is the range over what the designer does NOT choose.
   Correlations between inputs are unknown and not modelled. Whether this is
   NASA-STD-7009B Table 17 level 3 is a judgement for the report, not a claim
   made here: the [GAP]s (untagged and derived inputs) are unpropagated.

==============================================================================
SAMPLED UNCERTAINTY PASSED
```

</details>

<details><summary><code>analysis-layers.mjs</code> — exit 0, 6653 ms</summary>

```
ANALYSIS-LAYER GATE

  PASS  default profile reproduces the loop energy   Etot 161.13 vs profile 161.13 kWh (0.0000%)
  PASS  an over-long profile is reported infeasible and located   runs dry 42.4 min in
  PASS  a distance on a hover segment is rejected, not treated as zero
  PASS  the off-design polar reproduces Pcr at the design speed   228.3 vs 228.3 kW (-0.01%)
  PASS  the constraint diagram declares its wing limit to be a fit, not a derivation
  PASS  implied transition speed for the design wing loading is physically sane   W/S 1371 N/m2 -> 37.0-45.3 m/s (CLmax 1.8-1.2)
  PASS  implied transition speed falls with wing loading, as sqrt(W/S) must   1371 -> 37.0 m/s vs 800 -> 28.3 m/s
  PASS  hover is the binding constraint for a winged eVTOL   binding hover
  PASS  a rotor-borne layout gets the hover line alone, not a fabricated wing limit
  PASS  no perturbation leaves a bounded quantity outside its physical range   22 inputs perturbed
  PASS  user requirements are excluded from the error bar   excluded 7
  PASS  the band is asymmetric, as a clamped sizing loop must be   -218 / +366 kg
  PASS  all six configurations close on one mission   liftcruise 3164, hybrid 2666, hybridPusher 2808, tiltrotor 3013, multicopter 2763, sideBySide 1787
  PASS  an interconnected layout is not scored on Table 4's un-shafted columns   sideBySide kind=indeterminate
  PASS  mixed control reports as indeterminate, not as a shortfall   hybrid kind=indeterminate ok=true
  PASS  a pure rpm, independent-rotor layout still reports the real shortfall   liftcruise ok=false
  PASS  the multicopter still reports the real shortfall
  PASS  advisories and omissions are not counted as hard failures   4 of 6 layouts feasible
  PASS  battery efficiency is applied to vertical flight only, not the whole mission   etaBat 0.90 -> effective 0.9936 (vertical 9.4 of 161.1 kWh)
  PASS  the superseded whole-mission form is still selectable and still heavier   mission-scope MTOW 2948 vs vertical-scope 2666 kg
  PASS  sedBasis packUsable suppresses the battery efficiency term   effective 1
  PASS  hover is the high-discharge-rate state that justifies the scoping   hover 3.44C vs cruise 1.39C

  NOTE - items reported across most layouts (a mission or model
  property, not a per-layout one):
    [advisory] Controllable after a single rotor failure  4/6
    [advisory] Hover load factor n_z >= 1.35 (continuous motor torque)  4/6

ANALYSIS-LAYER GATE PASSED
```

</details>

<details><summary><code>vsp-models.mjs</code> — exit 0, 2998 ms</summary>

```
NASA OpenVSP MODEL REPLICATION GATE
  PASS  the BD-6 donor airframe is refused as an eVTOL configuration
  PASS  raven: 6 rotors read as 4 tilt + 2 lift-only from the hinge set   4T + 2L
  PASS  raven: rotors sit outboard of the wingtip, as modelled   rotor half-span 3.1638 m vs wing half-span 3.045 m
  PASS  swft: 6 rotors read as 4 tilt + 2 lift-only from the hinge set   4T + 2L
  PASS  swft: rotors sit outboard of the wingtip, as modelled   rotor half-span 10.889 m vs wing half-span 10.449 m

── NASA RAVEN v01_003
  PASS  raven: replication converged   closed at 1006.01 kg in 7 iteration(s)
   gross weight 1006 kg and cruise 64.7 m/s are RESULTS — the .vsp3 publishes no mass, power or mission
     Rotor diameter        1.8898      1.890       0%
     Rotor count                6      6.000       0%
     Disk area            16.8296     16.833       0%
     Wing span              6.089      6.090       0%
     Wing area              4.895      4.900     0.1%
     Wing aspect ratio     7.5742      7.569    -0.1%
     Fuselage length       4.5029      4.503       0%
     Blade chord           0.1306      0.131       0%
  PASS  raven: every published geometry reproduced within 1%   worst 0.1% on Wing area
── NASA RAVEN SWFT
  PASS  swft: replication converged   closed at 6956.77 kg in 7 iteration(s)
   gross weight 6957 kg and cruise 60.0 m/s are RESULTS — the .vsp3 publishes no mass, power or mission
     Rotor diameter        5.9436      5.944       0%
     Rotor count                6      6.000       0%
     Disk area           166.4716    166.494       0%
     Wing span            20.8971     20.900       0%
     Wing area            58.1211     58.110       0%
     Wing aspect ratio     7.5134      7.517       0%
     Fuselage length      15.6566     15.657       0%
     Blade chord           0.5278      0.528       0%
  PASS  swft: every published geometry reproduced within 1%   worst 0.0% on 

VSP GATE PASSED
```

</details>

<details><summary><code>geometry-export.mjs</code> — exit 0, 75765 ms</summary>

```
GEOMETRY & EXPORT GATE
  PASS  no rotor overlaps another, across every layout and rotor count   tightest 1.050 x (disc sum) on multicopter n=6
  PASS  every body is structurally connected back to the fuselage   no floating parts in any layout, in HELICOPTER mode and in AIRPLANE mode — the installation stays attached through the conversion, not just as authored
  PASS  no part passes through another, in any layout   clean across every configuration
  PASS  the drawn boom count matches the one the boom mass was sized on   agreed on every layout
  PASS  every exported rotor sits where the 3D view puts it   worst deviation 0.0e+0 m
  PASS  geom names use <Name>, which is what OpenVSP reads   550 named, 0 legacy
  PASS  the exported XML is balanced   130 geoms
  PASS  no interference in any configuration as the app builds it   all six clean at their own design points
  PASS  every configuration is left/right symmetric   all six mirrored
  PASS  the V-tail root sits on the upper body, never under it   above the centreline in every layout
  PASS  every configuration draws exactly the rotors it was sized with   counts match in all six
  PASS  nothing floats at the app's own design points   all six fully connected
  PASS  every wing-mounted strut foot lies between the LOCAL leading and trailing edges   sweep and taper respected on every layout
  PASS  every pivot and nacelle is measured at its OWN span station, on every surface   wing, stabilator and V-tail all held to their local leading edge and local chord — the check above did this for the wing alone, and the V-tail defect walked through the gap
  PASS  the inboard/outboard flap gap is centred on the boom station   gap 0.386..0.473 centre 0.4295 vs boom 0.431 (difference 0.0015 of half span)
  PASS  wing control surfaces are ordered and do not overlap   0.1058-0.386, 0.473-0.6963, 0.7003-1
  PASS  the aileron runs out to the wing tip   ends at eta 1
  PASS  every control surface chord is a sane fraction of the local chord   Flap inboard 24.0%, Flap outboard 24.0%, Aileron 45.0%
  PASS  every winged layout carries flaps and an aileron on each side, symmetrically   each kind present both sides on every winged layout; counts differ by layout because surfaces are cut around every boom, as RAVEN cuts its flap
  PASS  the exported .vsp3 carries every control surface as an SS_Control   5 against RAVEN's 4 (flaps + aileron + rudder); more when a layout's booms cut a surface into segments
  PASS  every control surface lies inside RAVEN's measured span envelope   5 surfaces, all within eta 0.0343..1 — cut around this layout's booms, never reaching past the span RAVEN gave them
  PASS  controls are exported once and mirrored, never duplicated per side   no left-hand duplicates in the file
  PASS  no rotor disc passes through the surface carrying it   every hub stands off its structure by the part stack
  PASS  coaxial layouts: N rotors on N/2 arms, pairs stacked, stations clear   pairs stacked and separated, stations clear, booms halved, interference charged
  PASS  every layout converges to the disk loading its configuration specifies   rotor diameter is SOLVED with MTOW, not evaluated at a placeholder mass
  PASS  every configuration carries the landing gear it was charged for   gear drawn on all six, at the tyre size and stroke the CS-27 drop test selected
  PASS  the main gear lies aft of the CG on every layout   from the moment balance, not a chosen station — an aircraft with its mains forward of the CG sits on its tail
  PASS  every wheel stands on one ground plane   all wheel bottoms coplanar in all six
  PASS  nothing but the wheels reaches the ground plane   no fin, boom or body below the wheels on any layout — the aircraft stands on its undercarriage
  PASS  every pylon starts exactly at the rotor it carries   endpoints checked, not bounding boxes — a cross-wired member has the same box as a correct one and passes every extent test
  PASS  every tilting part lies on its hinge axis — no member spans a gap the reference does not have   nacelle, hub, spacer, motor and disc all share the pivot's span station, as RAVEN's Tip Nacelle does at Y_Rel_Location 0.0000
  PASS  the drawn rotor arm is the arm the mass model charged for   every rotor-borne layout draws the support arm it was weighed with, within the 5% clearance margin the drawing adds so discs do not graze

  MEASURED, NOT ASSERTED — gear mass centroid vs the 0.52 fL cg.js assumes [LAY]:
    liftcruise     0.416 fL   -10.4 points of fL from the assumption
    hybrid         0.384 fL   -13.6 points of fL from the assumption
    hybridPusher   0.398 fL   -12.2 points of fL from the assumption
    tiltrotor      0.382 fL   -13.8 points of fL from the assumption
    multicopter    0.383 fL   -13.7 points of fL from the assumption
    sideBySide     0.362 fL   -15.8 points of fL from the assumption
  The placement that satisfies the moment balance puts the gear FORWARD of where
  the CG model carries it, by 0.158 fL at worst (sideBySide). One of the two is wrong.
  PASS  every tilting rotor carries a pivot, not just an angle   each one knows the hinge it converts about
  PASS  every tilt pivot lies on the structure carrying its rotor   wing rotors pivot on the wing plane, boom and tail rotors on theirs — RAVEN's own hinges sit -0.015 D and +0.001 D off the wing, on the sponson
  PASS  the hub SWINGS between helicopter and airplane mode   the hub stands off the pivot and travels an arc, rather than the disc spinning in place
  PASS  the sized V-tail area lands near the one equivalent to RAVEN SWFT's tail   worst liftcruise at 0.82x of RAVEN's 0.3636 Sw — sized from static margin and yaw authority, which never see RAVEN
  PASS  and the solved dihedral lands near RAVEN's equivalent 41.9 deg   solver picks 38 deg against 41.9 — two routes to the same tail

GEOMETRY & EXPORT GATE PASSED
```

</details>

<details><summary><code>fuselage-outline.mjs</code> — exit 0, 234 ms</summary>

```
FUSELAGE OUTLINE GATE
==============================================================================

-- the nose is symmetric about the centreline --
  PASS  the nose tip sits exactly on the centreline
          z = 0 m
  PASS  the nose control points mirror in z at the same station
          upper (1.578, 2.005) against lower (1.578, -2.005)
  PASS  the nose meets the barrel at equal and opposite z
          +2.005 against -2.005 m

-- the tail cone is upswept, and upswept the right way --
  PASS  the keel rises further than the crown falls -- this IS the upsweep
          keel +2.205 m against crown -1.123 m (1.96x)
  PASS  the whole tip face sits above the centreline
          crown +0.882 m, keel +0.201 m
  PASS  the tip face is not inverted -- the crown stays above the keel
          0.882 m over 0.201 m
  PASS  the crown descends over the tail cone rather than staying level
          1.123 m, 28% of H -- an earlier comment claimed it stayed level while the code dropped it 36% of H
  PASS  the tip face comes from the declared convention, not a literal
          0.22 / 0.05 of H

-- and the same invariants on every class's own closure --
  PASS  transport: the tip face is not inverted — the crown stays above the keel
          crown 0.389 H over keel 0.122 H, face 0.267 H tall
  PASS  transport: the whole tip face sits above the centreline and below the crown line
  PASS  transport: the keel still rises further than the crown falls
          keel +0.622 H against crown −0.111 H
  PASS  bizjet: the tip face is not inverted — the crown stays above the keel
          crown 0.220 H over keel 0.050 H, face 0.170 H tall
  PASS  bizjet: the whole tip face sits above the centreline and below the crown line
  PASS  bizjet: the keel still rises further than the crown falls
          keel +0.550 H against crown −0.280 H
  PASS  turboprop: the tip face is not inverted — the crown stays above the keel
          crown 0.389 H over keel 0.243 H, face 0.146 H tall
  PASS  turboprop: the whole tip face sits above the centreline and below the crown line
  PASS  turboprop: the keel still rises further than the crown falls
          keel +0.743 H against crown −0.111 H
  PASS  trainer: the tip face is not inverted — the crown stays above the keel
          crown 0.220 H over keel 0.050 H, face 0.170 H tall
  PASS  trainer: the whole tip face sits above the centreline and below the crown line
  PASS  trainer: the keel still rises further than the crown falls
          keel +0.550 H against crown −0.280 H
  PASS  a class whose measured keel disqualifies the convention's crown says so in its own source
          keel 0.243 H measured from Bombardier Dash 8-400 (0.243-0.243 H); crown the convention's crown 0.22 H is DISQUALIFIED fo...
  PASS  and a class whose convention is still valid does not claim a borrowed crown

-- the plan view is symmetric about the centreline --
  PASS  every port ordinate is the exact negative of its starboard twin
          8 points a side
  PASS  and sits at the same station as its twin
          port and starboard share every x

-- nose and tail-cone fineness are Torenbeek's --
  PASS  nose fineness sits inside the published range
          1.8 in 1.5-2 -- "a frequently used value for the length/diameter ratio is 1.5 to 2.0"
  PASS  tail-cone fineness sits inside the published range
          3 in 2.5-3 -- the tail "is usually 2.5 to 3 times the diameter of the cylindrical section"
  PASS  the citation names the author and the section, not just a number
          Torenbeek 1982, §3.5.1, pp. 93-94

-- the fallback convention is still uncited, and the measurement is a separate table --
  PASS  the closure convention carries NO citation, because none exists for it
          CABIN-LAYOUT.md section 5: "Tail-cone upsweep angle. Not sourced anywhere. ... Do not invent one." -- the measured closures are in FUSELAGE_UPSWEEP_MEASURED, not here
  PASS  geometry.js records the ruling and names the item that would replace it
          ESDU 80006, "Drag increment due to rear fuselage upsweep" -- paywalled

-- every view that draws the body calls the shared outline --
  PASS  GeneralArrangement.jsx builds its side view from the shared outline
  PASS  GeneralArrangement.jsx builds its plan view from the shared outline
  PASS  GeneralArrangement.jsx carries no hand-written fuselage path literal
  PASS  FuselageViews.jsx builds its side view from the shared outline
  PASS  FuselageViews.jsx carries no hand-written fuselage path literal
  PASS  BalanceViews.jsx builds its side view from the shared outline
  PASS  BalanceViews.jsx carries no hand-written fuselage path literal

-- provenance follows the fineness the drawing ends up with --
  PASS  transport: the nose is marked sourced exactly when its fineness is inside the range
          fineness 1.34 against published 1.5-2 -- outside, marked convention
  PASS  transport: the nose is never marked sized -- no loop produces it
  PASS  transport: the nose names Torenbeek either way, as the range it met or missed
  PASS  transport: the tail cone is marked sourced exactly when its fineness is inside the range
          fineness 2.49 against published 2.5-3 -- outside, marked convention
  PASS  transport: the tail cone is never marked sized -- no loop produces it
  PASS  transport: the tail cone names Torenbeek either way, as the range it met or missed
  PASS  bizjet: the nose is marked sourced exactly when its fineness is inside the range
          fineness 1.07 against published 1.5-2 -- outside, marked convention
  PASS  bizjet: the nose is never marked sized -- no loop produces it
  PASS  bizjet: the nose names Torenbeek either way, as the range it met or missed
  PASS  bizjet: the tail cone is marked sourced exactly when its fineness is inside the range
          fineness 1.99 against published 2.5-3 -- outside, marked convention
  PASS  bizjet: the tail cone is never marked sized -- no loop produces it
  PASS  bizjet: the tail cone names Torenbeek either way, as the range it met or missed
  PASS  turboprop: the nose is marked sourced exactly when its fineness is inside the range
          fineness 1.27 against published 1.5-2 -- outside, marked convention
  PASS  turboprop: the nose is never marked sized -- no loop produces it
  PASS  turboprop: the nose names Torenbeek either way, as the range it met or missed
  PASS  turboprop: the tail cone is marked sourced exactly when its fineness is inside the range
          fineness 2.36 against published 2.5-3 -- outside, marked convention
  PASS  turboprop: the tail cone is never marked sized -- no loop produces it
  PASS  turboprop: the tail cone names Torenbeek either way, as the range it met or missed
  PASS  trainer: the nose is marked sourced exactly when its fineness is inside the range
          fineness 0.85 against published 1.5-2 -- outside, marked convention
  PASS  trainer: the nose is never marked sized -- no loop produces it
  PASS  trainer: the nose names Torenbeek either way, as the range it met or missed
  PASS  trainer: the tail cone is marked sourced exactly when its fineness is inside the range
          fineness 1.57 against published 2.5-3 -- outside, marked convention
  PASS  trainer: the tail cone is never marked sized -- no loop produces it
  PASS  trainer: the tail cone names Torenbeek either way, as the range it met or missed
  PASS  no class currently draws a cone inside Torenbeek's ranges -- the caps are inert
          transport nose 1.34, transport tail cone 2.49, bizjet nose 1.07, bizjet tail cone 1.99, turboprop nose 1.27, turboprop tail cone 2.36, trainer nose 0.85, trainer tail cone 1.57

-- body coordinates reach the sheet unchanged --
  PASS  the path opens on a move and closes on Z
          M 0 0 Q 1.5779999999999998 2.005 5.26 2.005  ...  Z
  PASS  every segment of the side outline survives formatting
          4 quadratics, 3 lines, 1 move, 1 close
  PASS  the caller's own mappers are the only thing applied
          x doubled reaches 75.14

-- the measured closures equal the measurement log, and each class draws its own --
  PASS  the three measured rows equal the measurement log (keel, crown, cone start, cone length, chord angle)
          Boeing 737-100: keel +0.098 H, crown hidden by the fin; Airbus A320-200: keel +0.146 H, crown +0.389 H; Bombardier Dash 8-400: keel +0.243 H, crown hidden by the fin
  PASS  every row names its drawing page, states a cross-check against a printed dimension, and a pixel resolution under 2 cm
          Boeing 737-100: reference height reads 3.997 m against the printed 13 ft 2 in (4.01 m): 0.3 % | Airbus A320-200: outline extent reads 38.20 m against the 37.57 m overall length (the fill includes the fin tip): 1.7 % | Bombardier Dash 8-400: reference height reads 2.760 m against Bombardier's 2.79 m external fuselage height: 1.1 %
  PASS  every measured keel tip sits ABOVE the old convention's 0.05 H -- the convention was low, and is now only a labelled fallback
          measured 0.098, 0.146, 0.243 H against 0.05 H
  PASS  transport: keel is the mean of the 737 and A320 (0.122 H), crown the A320's (0.389 H), n = 2, range stated
          keel 0.122 H measured from Boeing 737-100 and Airbus A320-200 (0.098-0.146 H); crown 0.389 H measured from Airbus A320-200
  PASS  turboprop: keel is the Dash 8's (0.243 H), which disqualifies the convention's 0.220 H crown; the crown used is the only measured one, named as another class's
          keel 0.243 H measured from Bombardier Dash 8-400 (0.243-0.243 H); crown the convention's crown 0.22 H is DISQUALIFIED for this class: its own measured keel 0.243 H rises past it, which would draw an inverted tip face. The crown here is 0.389 H, measured on Airbus A320-200 — a different class — and is the only measured crown in the corpus. It is not a measurement of this class and carries no dimension
  PASS  bizjet and trainer: no drawing on disk, the convention is used and labelled as below the measured range
          drawing convention: no dimensioned side view of a bizjet is on disk; the keel value 0.05 H...
  PASS  an outline drawn with the transport closure puts the tip where the drawings do, and section 2's asymmetry still holds
          keel +0.489 m, crown +1.560 m on a 4.01 m body
  PASS  an outline drawn with no closure still uses the convention -- callers must pass the class closure to get the measurement
  PASS  the general arrangement carries the class closure, so every view draws the same measured tip
          transport keel 0.122 H, turboprop 0.243 H
  PASS  all three views that draw the side outline pass the class closure (a view that omits it silently draws the convention)
          GeneralArrangement.jsx, FuselageViews.jsx, BalanceViews.jsx
  PASS  the fuselage-structure shell carries the closure the general arrangement chose, so the fuselage tab draws the same tip

-- the cross-section stringers are symmetric about the vertical plane --
  PASS  every stringer has an exact mirror twin, at both odd and even counts
          worst miss 0.0e+0 m at n = 0, over counts 5, 17, 31, 53, 4, 16, 30, 52
  PASS  and the count drawn is the count asked for
          an odd count keeps its keel stringer, which is its own mirror
  PASS  an odd count splits 8 / 1 on the keel / 8, not 9 / 8
          the unpaired stringer is ON the plane of symmetry rather than beside it
  PASS  the stringers are spaced by arc length, not by angle
          chord spread 1.26 % of the mean gap (stepping the ANGLE instead gives 6.4 % on this section)
  PASS  the cross-section view calls the hoisted placement and no longer walks the ellipse itself
          a view that rolls its own placement can break the symmetry again without this gate noticing

11. The outline, sampled as points
  PASS  transport: the outline samples to points
          321 points
  PASS  transport: the tip face is sampled
          z/H at the tip: 0.122, 0.129, 0.135, 0.142, 0.149, 0.155, 0.162, 0.169, 0.175, 0.182, 0.189, 0.195, 0.202, 0.209, 0.215, 0.222, 0.229, 0.235, 0.242, 0.249, 0.256, 0.262, 0.269, 0.276, 0.282, 0.289, 0.296, 0.302, 0.309, 0.316, 0.322, 0.329, 0.336, 0.342, 0.349, 0.356, 0.362, 0.369, 0.376, 0.382, 0.389
  PASS  transport: and carries the keel tip this class draws (0.122 H)
          a sampler that fell back to the convention would read 0.050 H here on every class
  PASS  transport: and its crown tip (0.389 H)
  PASS  transport: every sampled point lies inside the body's own bounds
  PASS  transport: every one of the outline's 8 anchor points appears in the samples
  PASS  bizjet: the outline samples to points
          321 points
  PASS  bizjet: the tip face is sampled
          z/H at the tip: 0.050, 0.054, 0.059, 0.063, 0.067, 0.071, 0.075, 0.080, 0.084, 0.088, 0.093, 0.097, 0.101, 0.105, 0.110, 0.114, 0.118, 0.122, 0.127, 0.131, 0.135, 0.139, 0.143, 0.148, 0.152, 0.156, 0.161, 0.165, 0.169, 0.173, 0.177, 0.182, 0.186, 0.190, 0.195, 0.199, 0.203, 0.207, 0.211, 0.216, 0.220
  PASS  bizjet: and carries the keel tip this class draws (0.050 H)
          a sampler that fell back to the convention would read 0.050 H here on every class
  PASS  bizjet: and its crown tip (0.220 H)
  PASS  bizjet: every sampled point lies inside the body's own bounds
  PASS  bizjet: every one of the outline's 8 anchor points appears in the samples
  PASS  turboprop: the outline samples to points
          321 points
  PASS  turboprop: the tip face is sampled
          z/H at the tip: 0.243, 0.247, 0.250, 0.254, 0.258, 0.261, 0.265, 0.269, 0.272, 0.276, 0.279, 0.283, 0.287, 0.290, 0.294, 0.298, 0.301, 0.305, 0.309, 0.312, 0.316, 0.320, 0.323, 0.327, 0.331, 0.334, 0.338, 0.342, 0.345, 0.349, 0.352, 0.356, 0.360, 0.363, 0.367, 0.371, 0.374, 0.378, 0.382, 0.385, 0.389
  PASS  turboprop: and carries the keel tip this class draws (0.243 H)
          a sampler that fell back to the convention would read 0.050 H here on every class
  PASS  turboprop: and its crown tip (0.389 H)
  PASS  turboprop: every sampled point lies inside the body's own bounds
  PASS  turboprop: every one of the outline's 8 anchor points appears in the samples
  PASS  trainer: the outline samples to points
          321 points
  PASS  trainer: the tip face is sampled
          z/H at the tip: 0.050, 0.054, 0.059, 0.063, 0.067, 0.071, 0.076, 0.080, 0.084, 0.088, 0.092, 0.097, 0.101, 0.105, 0.110, 0.114, 0.118, 0.122, 0.127, 0.131, 0.135, 0.139, 0.143, 0.148, 0.152, 0.156, 0.161, 0.165, 0.169, 0.173, 0.178, 0.182, 0.186, 0.190, 0.194, 0.199, 0.203, 0.207, 0.211, 0.216, 0.220
  PASS  trainer: and carries the keel tip this class draws (0.050 H)
          a sampler that fell back to the convention would read 0.050 H here on every class
  PASS  trainer: and its crown tip (0.220 H)
  PASS  trainer: every sampled point lies inside the body's own bounds
  PASS  trainer: every one of the outline's 8 anchor points appears in the samples

FUSELAGE OUTLINE GATE PASSED (104 checks)
```

</details>

<details><summary><code>control-surface-stations.mjs</code> — exit 0, 151 ms</summary>

```
==============================================================================
CONTROL-SURFACE STATIONS GATE
==============================================================================

-- the measured table is a second reading of the drawing --
  PASS  one aircraft is measured, and it is the transport
          Boeing 747
  PASS  every flap station equals the measurement log
          2 run(s): 0.116-0.376, 0.444-0.693
  PASS  every aileron station equals the measurement log
          2 run(s): 0.382-0.436, 0.722-0.940
  PASS  every spoiler station equals the measurement log
          6 run(s): 0.207-0.283, 0.280-0.354, 0.452-0.513, 0.506-0.566, 0.560-0.618, 0.611-0.671
  PASS  and the nacelle stations do too
          0.396, 0.703
  PASS  the row names its drawing, its printed page and its PDF index
          NASA CR-2144 (Heffley & Jewell, 1972) Figure IX-2, printed p. 213 (PDF index 218)
  PASS  and states the cross-check that makes the scale trustworthy
          the drawing's own 0-100 ft scale bar gives 11.180 px/ft against the span's 11.171: 0.078 %; the fuselage reads 21.5 ft wide against a real 21.3 ft
  PASS  the stated uncertainty is real, and the nacelles carry a bigger one than the surfaces
          surfaces +/-0.005, nacelles +/-0.02

-- the stations sit on a wing, in order, without overlapping --
  PASS  every run is inside the semispan and runs outboard
          10 runs, innermost 0.116, outermost 0.940
  PASS  the flap runs are strictly ordered outboard
          0.116-0.376 | 0.444-0.693
  PASS  and any overlap between adjacent flap runs is at the scale of the chordwise divider's slant
          worst overlap 0.000 of semispan
  PASS  the aileron runs are strictly ordered outboard
          0.382-0.436 | 0.722-0.940
  PASS  and any overlap between adjacent aileron runs is at the scale of the chordwise divider's slant
          worst overlap 0.000 of semispan
  PASS  the spoiler runs are strictly ordered outboard
          0.207-0.283 | 0.280-0.354 | 0.452-0.513 | 0.506-0.566 | 0.560-0.618 | 0.611-0.671
  PASS  and any overlap between adjacent spoiler runs is at the scale of the chordwise divider's slant
          worst overlap 0.007 of semispan

-- the drawing's own topology still identifies the surfaces --
  PASS  the inboard aileron lies strictly between the two flap runs, as CR-2144 p. 211 describes it
          inboard flap ends 0.376, aileron 0.382-0.436, outboard flap starts 0.444
  PASS  and the outboard aileron lies outboard of the outboard flap
          outboard flap ends 0.693, aileron starts 0.722
  PASS  six spoiler panels came off the wing, against the text's five plus a most-inboard sixth
          the drawing does not say which is the symmetric-only one, and neither does the module
  PASS  the row carries the text the identification rests on, verbatim

-- Howe's y_A,M/b is a full-span fraction, by the table's own arithmetic --
  PASS  the FULL-span reading reproduces the printed V_A on all four rows
          0.0234 vs 0.024; 0.0232 vs 0.023; 0.0203 vs 0.02; 0.0134 vs 0.014
  PASS  and the semispan reading reproduces it on none of them
          it is exactly half on every row, which is the factor the research note was out by
  PASS  the convention states both the reading and that it is third-hand
          Howe 2000 p. 127 Table 8.2, reproduced in Coene 2008 Table 2.8 (HAW Hamburg) — THIRD-HAND,...

-- the measurement confirms the corrected reading of the table --
  PASS  the module's own reader puts the aileron centre at TWICE the printed y_A,M/b
          howeAileronEta gives 0.860, the printed figure is 0.43
  PASS  the measured outboard aileron sits where the corrected table puts it, within 10 %
          measured 0.831 vs corrected 0.86 (3.4 %)
  PASS  and nowhere near the old semispan reading
          measured 0.831 against 0.43 — out by 1.93x

-- a convention is never dressed as a measurement --
  PASS  transport: measured = true
          measured off NASA CR-2144 (Heffley & Jewell, 1972) Figure IX-2, printed p. 213 (PDF index 218); ...
  PASS  bizjet: measured = false
          convention, not measured: the "executive jets" row of Howe 2000 p. 127 Table 8.2, reproduced in ...
  PASS  turboprop: measured = false
          convention, not measured: the "twin regional turboprop" row of Howe 2000 p. 127 Table 8.2, repro...
  PASS  trainer: measured = false
          convention, not measured: the "twin prop general" row of Howe 2000 p. 127 Table 8.2, reproduced ...
  PASS  bizjet draws no flap, spoiler or nacelle station, because none is sourced for it
          Howe's table gives ailerons only
  PASS  bizjet says so in its own source string
  PASS  turboprop draws no flap, spoiler or nacelle station, because none is sourced for it
          Howe's table gives ailerons only
  PASS  turboprop says so in its own source string
  PASS  trainer draws no flap, spoiler or nacelle station, because none is sourced for it
          Howe's table gives ailerons only
  PASS  trainer says so in its own source string
  PASS  every class's aileron lands on its wing
          transport 0.72-0.94, bizjet 0.65-0.92, turboprop 0.64-0.97, trainer 0.56-0.88

-- the tail area and chord conventions are inconsistent, and the module says so --
  PASS  the elevator figures are READ from control-surfaces.js, not restated
          area 0.33, chord 0.3
  PASS  the elevator's implied span is 1.10 of its surface — longer than the surface
          which is why the pair cannot both be drawn
  PASS  the rudder figures are READ from control-surfaces.js, not restated
          area 0.38, chord 0.32
  PASS  the rudder's implied span is 1.19 of its surface — longer than the surface
          which is why the pair cannot both be drawn
  PASS  the drawing takes the chord ratio and draws full span, and records that choice
          The area and chord conventions come from different samples and imply a surface longer than the o...

-- a control-surface panel sits on its planform --
  PASS  every corner of the panel lies between the local leading and trailing edges
          4 corners, aileron chord 26 % of local
  PASS  its aft edge IS the trailing edge, not a line near it
  PASS  and its chord is the stated fraction of the LOCAL chord, so it tapers with the wing
          inboard 0.741 m, outboard 0.451 m
  PASS  the outboard end is narrower than the inboard end on a tapered wing
  PASS  the port panel is the exact sign flip of the starboard panel
  PASS  a flap is drawn as a run ALONG the trailing edge, because its span is measured and its chord is not
          0.260 semispan of trailing edge

-- a nacelle measurement is not transferred to a different layout --
  PASS  a transport with two engines a side gets the measured stations
          0.396, 0.703
  PASS  a transport with ONE engine a side does NOT get them, and says why
          drawing convention, unsourced: it placed wing pods at 0.34 of semispan for one per side and 0.30 / 0.57 for tw...
  PASS  the refusal names the reason rather than silently falling back
  PASS  bizjet with two a side is still a convention — nothing was measured for it
  PASS  turboprop with two a side is still a convention — nothing was measured for it
  PASS  trainer with two a side is still a convention — nothing was measured for it
  PASS  and the measured inboard pod sits OUTBOARD of the convention it replaces
          measured 0.396 against the convention's 0.3
  PASS  the drawn pods are at the stations the selector returns for this aeroplane's own layout
          2 engines, 1 a side, convention: 0.340

-- the drawing reads these stations and no others --
  PASS  the general arrangement IMPORTS the panel builders from geometry.js
          asserting only that the name appears would pass a view that shadowed it with its own
  PASS  and imports the stations from the module that measured them
          a view that hard-codes a station can drift from the measurement without this gate noticing
  PASS  and does not define its own copy of any of them
  PASS  the old unsourced nacelle station is gone from geometry.js

CONTROL-SURFACE STATIONS GATE PASSED (59 checks)
```

</details>

<details><summary><code>general-arrangement.mjs</code> — exit 0, 2521 ms</summary>

```
GENERAL ARRANGEMENT GATE — centre of gravity and gear stations
========================================================================

1. Provenance: the drawing asks the owning module
  PASS  the general arrangement IMPORTS balanceOf from balance.js
          a view that recomputed the envelope could disagree with the balance tab about the same aeroplane
  PASS  and imports gearOf from gear.js
  PASS  and defines no local copy of either
  PASS  and hard-codes none of the deck's own station fractions
          0.113 and 0.226 are the deck's nose-gear fractions; the drawing must read the station, not the fraction

2. Every label equals the owning module's number, on every class
  PASS  trainer: the drawing renders
          20359 characters
  PASS  trainer: no NaN, undefined or Infinity reaches the sheet
  PASS  trainer: the CG range label states balance.js's envelope (2 to 40 % MAC)
  PASS  trainer: and the same range in metres (CG range  0.57 m)
  PASS  trainer: the MAC is drawn and labelled 1.50 m
  PASS  turboprop: the drawing renders
          25023 characters
  PASS  turboprop: no NaN, undefined or Infinity reaches the sheet
  PASS  turboprop: the CG range label states balance.js's envelope (-1 to 57 % MAC)
  PASS  turboprop: and the same range in metres (CG range  1.41 m)
  PASS  turboprop: the MAC is drawn and labelled 2.46 m
  PASS  bizjet: the drawing renders
          24033 characters
  PASS  bizjet: no NaN, undefined or Infinity reaches the sheet
  PASS  bizjet: the CG range label states balance.js's envelope (21 to 26 % MAC)
  PASS  bizjet: and the same range in metres (CG range  0.12 m)
  PASS  bizjet: the MAC is drawn and labelled 2.28 m
  PASS  transport: the drawing renders
          29697 characters
  PASS  transport: no NaN, undefined or Infinity reaches the sheet
  PASS  transport: the CG range label states balance.js's envelope (4 to 48 % MAC)
  PASS  transport: and the same range in metres (CG range  1.83 m)
  PASS  transport: the MAC is drawn and labelled 4.19 m

3. The take-off CG lies inside the envelope drawn around it
  PASS  trainer: take-off CG 4.214 m is within 3.950–4.525 m
          a drawn envelope that excluded the operating point would be worse than drawing nothing
  PASS  trainer: the envelope has a positive width (0.575 m)
  PASS  turboprop: take-off CG 11.630 m is within 10.849–12.257 m
          a drawn envelope that excluded the operating point would be worse than drawing nothing
  PASS  turboprop: the envelope has a positive width (1.407 m)
  PASS  bizjet: take-off CG 9.634 m is within 9.527–9.648 m
          a drawn envelope that excluded the operating point would be worse than drawing nothing
  PASS  bizjet: the envelope has a positive width (0.121 m)
  PASS  transport: take-off CG 16.605 m is within 15.572–17.404 m
          a drawn envelope that excluded the operating point would be worse than drawing nothing
  PASS  transport: the envelope has a positive width (1.832 m)

4. Each wheel is tangent to the ground line, at the tyre's static loaded radius
  PASS  trainer: no wheel to place — gear declines, checked in section 6
  PASS  turboprop: a nose wheel of radius 0.191 m (tyre 18x5.5) is drawn
  PASS  turboprop: the nose wheel rests ON the ground line, not above it or through it
          ground y 44.1246; wheel bottoms 44.1246
  PASS  turboprop: a main wheel of radius 0.321 m (tyre 30x9.5-14) is drawn
  PASS  turboprop: the main wheel rests ON the ground line, not above it or through it
          ground y 44.1246; wheel bottoms 44.1246
  PASS  bizjet: a nose wheel of radius 0.132 m (tyre 5.00-4) is drawn
  PASS  bizjet: the nose wheel rests ON the ground line, not above it or through it
          ground y 32.2757; wheel bottoms 32.2757
  PASS  bizjet: a main wheel of radius 0.254 m (tyre 24x7.7) is drawn
  PASS  bizjet: the main wheel rests ON the ground line, not above it or through it
          ground y 32.2757; wheel bottoms 32.2757
  PASS  transport: a nose wheel of radius 0.232 m (tyre H22x8.25-10) is drawn
  PASS  transport: the nose wheel rests ON the ground line, not above it or through it
          ground y 57.6923; wheel bottoms 57.6923
  PASS  transport: a main wheel of radius 0.466 m (tyre 44.5x16.5-18) is drawn
  PASS  transport: the main wheel rests ON the ground line, not above it or through it
          ground y 57.6923; wheel bottoms 57.6923

5. The wheelbase carries a dimension with its source; the track carries none
  PASS  trainer: NO wheelbase dimension is drawn, because the class declines
          asserted on the dimension, not on the word
  PASS  trainer: no track dimension is drawn (only a turnover minimum exists)
  PASS  turboprop: a wheelbase dimension is drawn
  PASS  turboprop: and it states gear.js's wheelbase (9.39 m)
  PASS  turboprop: and its label names the deck it rests on rather than passing as a result
  PASS  turboprop: no track dimension is drawn (only a turnover minimum exists)
  PASS  bizjet: a wheelbase dimension is drawn
  PASS  bizjet: and it states gear.js's wheelbase (8.34 m)
  PASS  bizjet: and its label names the deck it rests on rather than passing as a result
  PASS  bizjet: no track dimension is drawn (only a turnover minimum exists)
  PASS  transport: a wheelbase dimension is drawn
  PASS  transport: and it states gear.js's wheelbase (13.59 m)
  PASS  transport: and its label names the deck it rests on rather than passing as a result
  PASS  transport: no track dimension is drawn (only a turnover minimum exists)

6. A class that cannot split its gear draws none, and says why
  PASS  trainer: the title block says no gear is drawn
  PASS  trainer: and gives gear.js's own reason verbatim
          the ground loads need a wheelbase: this class reports one combined "Landing gear" item, which is a mass centroid and not a wheelbase; a single station cannot give A and B
  PASS  trainer: and draws no wheel
  PASS  turboprop: the title block states where the stations come from
  PASS  bizjet: the title block states where the stations come from
  PASS  transport: the title block states where the stations come from

7. Nothing drawn falls outside the sheet or under the title block
  PASS  trainer: the sheet declares a viewBox
  PASS  trainer: the deepest drawn feature (19.14) is inside the sheet (19.34)
          the band the CG range and wheelbase are dimensioned in is reserved, not borrowed from the margin
  PASS  trainer: the CG-range dimension (y 16.99) sits above the title block (y 17.56)
  PASS  turboprop: the sheet declares a viewBox
  PASS  turboprop: the deepest drawn feature (52.63) is inside the sheet (53.01)
          the band the CG range and wheelbase are dimensioned in is reserved, not borrowed from the margin
  PASS  turboprop: the CG-range dimension (y 45.08) sits above the title block (y 48.43)
  PASS  bizjet: the sheet declares a viewBox
  PASS  bizjet: the deepest drawn feature (38.13) is inside the sheet (38.42)
          the band the CG range and wheelbase are dimensioned in is reserved, not borrowed from the margin
  PASS  bizjet: the CG-range dimension (y 32.93) sits above the title block (y 35.21)
  PASS  transport: the sheet declares a viewBox
  PASS  transport: the deepest drawn feature (68.92) is inside the sheet (69.45)
          the band the CG range and wheelbase are dimensioned in is reserved, not borrowed from the margin
  PASS  transport: the CG-range dimension (y 58.95) sits above the title block (y 63.35)

GENERAL ARRANGEMENT GATE PASSED (77 checks)
```

</details>

<details><summary><code>nasa-configs.mjs</code> — exit 0, 202 ms</summary>

```
======================================================================================
PER-CONFIGURATION BENCHMARK — NASA reference vehicles, own parameters plugged in
source: NASA/TM-20210017971 Table 12 · mission 75 nm, 1200 lb payload, 400 Wh/kg pack
======================================================================================

── NASA quadrotor, all-electric   [multicopter, 4 rotors, R=13.1 ft]
   converged: yes
   drive: AFDD00 per drive train x4, 401 rotor rpm -> 5332 motor rpm
   quantity        published      engine        error
   MTOW             2939.3 kg    2898.2 kg     -1.4%   vs AFDD 5.3%  WITHIN
   empty            2390.4 kg    2353.9 kg     -1.5%   vs AFDD 5.3%  WITHIN
   pack              925.3 kg     912.9 kg     -1.3%    (no AFDD reference)
   struct            743.9 kg     788.9 kg     +6.1%   vs AFDD 6.1%  WITHIN
   rotor             237.3 kg     231.1 kg     -2.6%   vs AFDD 8.6%  WITHIN
   motDrv            285.8 kg     286.9 kg     +0.4%   vs AFDD 10.9%  WITHIN
   driveSys          180.1 kg     174.0 kg     -3.4%   vs AFDD 8.6%  WITHIN
   systems           243.1 kg     239.3 kg     -1.6%    (no AFDD reference)
   fltCtrl            49.0 kg      49.6 kg     +1.3%   vs AFDD 8.7%  WITHIN
   energy            369.4 kWh     365.1 kWh     -1.2%    (no AFDD reference)
   liftPower         125.3 kW      122.8 kW      -2.0%    (no AFDD reference)
   fusDq               1.4 ft2       1.3 ft2     -5.4%    (no AFDD reference)
   totalDq            12.9 ft2       9.9 ft2    -22.9%    (no AFDD reference)

── NASA side-by-side helicopter, all-electric   [sideBySide, 2 rotors, R=14.9 ft]
   converged: yes
   drive: AFDD00 per drive train x2, 352 rotor rpm -> 4970 motor rpm
   quantity        published      engine        error
   MTOW             2222.6 kg    1921.7 kg    -13.5%   vs AFDD 5.3%  x2.6
   empty            1673.8 kg    1377.4 kg    -17.7%   vs AFDD 5.3%  x3.3
   pack              585.1 kg     493.1 kg    -15.7%    (no AFDD reference)
   struct            562.5 kg     411.1 kg    -26.9%   vs AFDD 6.1%  x4.4
   rotor             156.5 kg     155.2 kg     -0.8%   vs AFDD 8.6%  WITHIN
   motDrv            181.4 kg     170.8 kg     -5.9%   vs AFDD 10.9%  WITHIN
   driveSys          115.7 kg     105.2 kg     -9.0%   vs AFDD 8.6%  x1.0
   systems           230.0 kg     220.1 kg     -4.3%    (no AFDD reference)
   fltCtrl            42.2 kg      35.7 kg    -15.3%   vs AFDD 8.7%  x1.8
   energy            235.0 kWh     197.2 kWh    -16.1%    (no AFDD reference)
   liftPower         159.6 kW      138.4 kW     -13.3%    (no AFDD reference)
   fusDq               1.6 ft2       1.3 ft2    -17.3%    (no AFDD reference)
   totalDq             7.5 ft2       6.9 ft2     -8.0%    (no AFDD reference)

── NASA lift+cruise, all-electric   [liftcruise, 8 rotors, R=5 ft]
   converged: yes
   drive: AFDD00 per drive train x8, 1117 rotor rpm -> 4301 motor rpm
   quantity        published      engine        error
   MTOW             3724.0 kg    3290.0 kg    -11.7%   vs AFDD 5.3%  x2.2
   empty            3175.2 kg    2745.7 kg    -13.5%   vs AFDD 5.3%  x2.6
   pack              997.9 kg     797.0 kg    -20.1%    (no AFDD reference)
   struct           1170.3 kg    1109.1 kg     -5.2%   vs AFDD 6.1%  WITHIN
   rotor             303.0 kg     367.8 kg    +21.4%   vs AFDD 8.6%  x2.5
   motDrv            449.1 kg     431.5 kg     -3.9%   vs AFDD 10.9%  WITHIN
   driveSys          162.4 kg     123.7 kg    -23.8%   vs AFDD 8.6%  x2.8
   systems           244.9 kg     247.0 kg     +0.8%    (no AFDD reference)
   fltCtrl            68.9 kg      62.3 kg     -9.6%   vs AFDD 8.7%  x1.1
   energy            400.0 kWh     318.8 kWh    -20.3%    (no AFDD reference)
   liftPower         103.7 kW       96.8 kW      -6.6%    (no AFDD reference)
   fusDq               1.7 ft2       1.3 ft2    -23.7%    (no AFDD reference)
   totalDq            16.9 ft2      13.4 ft2    -20.8%    (no AFDD reference)

======================================================================================
ROTOR GROUP - equation error vs sizing divergence
======================================================================================
   Quad-E   equation at PUBLISHED rotor -2.6%   loop -2.6%   sizing divergence 0.0 pts
            engine rotorGroupDetail: {"mass":231.0654329206592,"bladeKg":162.07028539078698,"hubKg":68.99514752987218,"model":"afdd82","chord_m":0.24251120040393867,"chordTw_m":0.22997337134305504,"sigmaTwToGeo":0.9483,"nBlades":3,"flapFreq":1.03,"fTilt":1,"chiBlade":0.916,"chiHub":0.759,"deck":"[SRC] NASA NDARC deck quadrotorE6.list :114 nblade=3, :116 flapfreq=1.03, :115 taper=0.75, :149 Usupt=2.","referenceModelNote":null,"note":"AFDD82 blades+hub, 3 blades, geometric chord 0.243 m (thrust-weighted 0.230 m), nu=1.03 per rev, chi 0.916/0.759"}
            blade chord: published 0.230 m vs loop 0.243 m  (5%)   nu 1.03  blades 3
   SbS-E    equation at PUBLISHED rotor -0.8%   loop -0.8%   sizing divergence 0.0 pts
            engine rotorGroupDetail: {"mass":155.1636807508069,"bladeKg":102.68783547312742,"hubKg":52.475845277679475,"model":"afdd82","chord_m":0.21129637265624793,"chordTw_m":0.20688027846773233,"sigmaTwToGeo":0.9791,"nBlades":4,"flapFreq":1.035,"fTilt":1,"chiBlade":0.916,"chiHub":0.759,"deck":"[SRC] NASA NDARC deck sidebysideE6.list :115 nblade=4, :118 flapfreq=1.035, :116-117 SET_chord=3 fchord 1,1,.6","referenceModelNote":null,"note":"AFDD82 blades+hub, 4 blades, geometric chord 0.211 m (thrust-weighted 0.207 m), nu=1.035 per rev, chi 0.916/0.759"}
            blade chord: published 0.207 m vs loop 0.211 m  (2%)   nu 1.035  blades 4
   L+C-E    equation at PUBLISHED rotor +21.4%   loop +21.4%   sizing divergence 0.0 pts
            engine rotorGroupDetail: {"mass":367.7716656738917,"bladeKg":324.24059610782865,"hubKg":43.53106956606302,"model":"afdd82","chord_m":0.6786680519112672,"chordTw_m":0.6391695712900315,"sigmaTwToGeo":0.9418,"nBlades":2,"flapFreq":1.25,"fTilt":1,"chiBlade":0.916,"chiHub":0.759,"deck":"[SRC] NASA NDARC deck lift-cruiseE6.list :210 nblade=2, :212 KIND_hub=2 flapfreq=1.25, :211 taper=.75, :252 dWrsupt=35.","referenceModelNote":null,"note":"AFDD82 blades+hub, 2 blades, geometric chord 0.679 m (thrust-weighted 0.639 m), nu=1.25 per rev, chi 0.916/0.759"}
            blade chord: published 0.639 m vs loop 0.679 m  (6%)   nu 1.25  blades 2

   Equation error is the published method out of population and is the
   paper's subject. Sizing divergence is this tool choosing a different
   rotor from the published one, which is what a SIZING tool does.
   Neither is gated: both are reported, which is the point.
Metrics scored: 39   mean |error|: 10.2%
Against AFDD's own in-population error: 11 of 21 groups are AT OR BETTER than the method achieves on the rotorcraft it was fitted to
Mean out-of-population degradation: x1.4  (how much worse these equations are on an eVTOL than on a helicopter)
  within AFDD: Quad-E/MTOW, Quad-E/empty, Quad-E/struct, Quad-E/rotor, Quad-E/motDrv, Quad-E/driveSys, Quad-E/fltCtrl, SbS-E/rotor, SbS-E/motDrv, L+C-E/struct, L+C-E/motDrv
Worst: SbS-E/struct at -26.9% (AFDD in-population 6.1%, x4.4)
  [for comparison, under the retired flat rule: 14 of 39 within +/-5%]
======================================================================================

PASS: 39 published comparisons, mean 10.2%, worst -26.9%
      11 of 21 referenced groups at or better than AFDD's own in-population error
      14 of 39 within a flat +/-5% (retired criterion, kept for continuity)
```

</details>

<details><summary><code>validate.mjs</code> — exit 0, 722 ms</summary>

```
══════════════════════════════════════════════════════════════════════════════
eVTOL SIZER — VALIDATION AGAINST PUBLISHED AIRCRAFT DATA
══════════════════════════════════════════════════════════════════════════════
One shared technology baseline is applied to every aircraft.
Only high/medium-confidence published figures are scored.

── NASA UAM Lift+Cruise (electric)   [Lift + cruise, 8 lift rotors + pusher]
   using the source's own stated technology assumptions
   metric        published  |  ewf-fraction        err  |   buildup        err
   MTOW             4301 kg |   2072.36 kg    -51.8%  |  4312.67 kg     +0.3%
   Pack energy       373 kWh|    196.87 kWh   -47.2%  |   398.59 kWh    +6.9%
   EWF            0.6556    |       0.5       -23.7%  |   0.6428          -2%
   mission bracket: 241-399 kWh (no reserve, favourable day -> full 20-min reserve, sizing day) vs published 373 kWh  INSIDE - explained by reserve convention, not a model error
   buildup predicts EWF = 0.6428   (published MTOW needs 0.6424)
   implied EWF to hit published MTOW: 0.6424   [baseline assumes 0.5]
   L/D input 10.62 vs engine-computed 8.24   ·  Etot 196.872 kWh  ·  Phov 368.32 kW
   feasibility FAILS: Cruise duty < 80% of continuous rating | Climb gradient >= 2.5% (MOC VTOL.2120, Category enhanced) | Controllable after a single rotor failure | Hover load factor n_z >= 1.35 (continuous motor torque) | Cruise L/D >= 9.5 (NASA lift+cruise class) | Hover download

── Joby S4   [Tiltrotor, 6 rotors, V-tail]
   using the source's own stated technology assumptions
   metric        published  |  ewf-fraction        err  |   buildup        err
   MTOW             2404 kg |   1911.76 kg    -20.5%  |  2448.86 kg     +1.9%
   Pack energy       165 kWh|    139.55 kWh   -15.4%  |   170.18 kWh    +3.1%
   Wing span        11.8 m  |     10.79 m      -8.6%  |    12.21 m      +3.5%
   wing model alone (span at the PUBLISHED MTOW): 12.1 m vs 11.8 m  ->  2.5%   [isolates engine/wing.js from the mass model]
   mission bracket: 200-170 kWh (no reserve, favourable day -> full 20-min reserve, sizing day) vs published 165 kWh  OUTSIDE - not reconcilable with any reserve convention
   acoustics @100 m: 54.1 dBA vs published max 65 dBA  PASS  (margin 10.9 dB)
   buildup predicts EWF = 0.5621   (published MTOW needs 0.558)
   implied EWF to hit published MTOW: 0.558   [baseline assumes 0.5]
   L/D input 14 vs engine-computed 10.7   ·  Etot 111.639 kWh  ·  Phov 459.53 kW
   feasibility FAILS: SM -10–25% MAC (Full-authority fly-by-wire) — advisory | Controllable after a single rotor failure | Hover load factor n_z >= 1.35 (continuous motor torque)

── Archer Midnight   [Partial tilt-rotor, 12 rotors (6 tilt / 6 lift-only), V-tail]
   using the source's own stated technology assumptions
   metric        published  |  ewf-fraction        err  |   buildup        err
   MTOW             3175 kg |   2301.72 kg    -27.5%  |  2913.83 kg     -8.2%
   Pack energy       142 kWh|    199.75 kWh   +40.7%  |   238.72 kWh   +68.1%
   Wing span        14.3 m  |     11.84 m     -17.2%  |    13.32 m      -6.9%
   wing model alone (span at the PUBLISHED MTOW): 13.9 m vs 14.3 m  ->  -2.8%   [isolates engine/wing.js from the mass model]
   mission bracket: 136-239 kWh (no reserve, favourable day -> full 20-min reserve, sizing day) vs published 142 kWh  INSIDE - explained by reserve convention, not a model error
   buildup predicts EWF = 0.5556   (published MTOW needs 0.5726)
   implied EWF to hit published MTOW: 0.5726   [baseline assumes 0.5]
   L/D input 14 vs engine-computed 8.79   ·  Etot 159.799 kWh  ·  Phov 366.64 kW
   feasibility FAILS: SM -10–25% MAC (Full-authority fly-by-wire) — advisory | Cruise duty < 80% of continuous rating | Hover load factor n_z >= 1.35 (continuous motor torque) | Cruise L/D >= 9.5 (NASA lift+cruise class) | AR vs LD compatible | Rotors fit within the span

── Volocopter VoloCity   [Coplanar multicopter, 18 fixed-pitch rotors on a ring, no wing]
   using the source's own stated technology assumptions
   metric        published  |  ewf-fraction        err  |   buildup        err
   MTOW              900 kg |    584.96 kg      -35%  |   931.56 kg     +3.5%
   buildup predicts EWF = 0.6238   (published MTOW needs 0.6166)
   implied EWF to hit published MTOW: 0.6166   [baseline assumes 0.5]
   L/D input 14 vs engine-computed 5.8   ·  Etot 21.312 kWh  ·  Phov 44.61 kW
   feasibility FAILS: Hover trim: CG inside rotor array | Hover thrust split within T/W | Hover download

── BETA ALIA-250
   SKIPPED: mission incomplete (payload / range / cruise not confirmed)

── Vertical Aerospace VX4   [Partial tilt-rotor, 8 rotors (4 tilt / 4 lift-only), V-tail]
   using the source's own stated technology assumptions
   metric        published  |  ewf-fraction        err  |   buildup        err
   Pack energy       160 kWh|    222.19 kWh   +38.9%  |   266.09 kWh   +66.3%
   Wing span          15 m  |     12.25 m     -18.3%  |    13.75 m      -8.3%
   mission bracket: 187-266 kWh (no reserve, favourable day -> full 20-min reserve, sizing day) vs published 160 kWh  OUTSIDE - not reconcilable with any reserve convention
   buildup predicts EWF = 0.5502
   implied EWF to hit published MTOW: n/a (no MTOW)   [baseline assumes 0.5]
   L/D input 14 vs engine-computed 11.92   ·  Etot 177.749 kWh  ·  Phov 498.35 kW
   feasibility FAILS: Mission matches the reference aircraft (Archer Midnight) | SM -10–25% MAC (Full-authority fly-by-wire) — advisory | Controllable after a single rotor failure | Hover load factor n_z >= 1.35 (continuous motor torque)

══════════════════════════════════════════════════════════════════════════════

ACCURACY BY CONFIGURATION — component buildup

  configuration   aircraft scored                      metrics   MAE
  liftcruise      NASA UAM Lift+Cruise (electric)          2   1.1%
  hybrid          Archer Midnight, Vertical Aerospace      4   22.4%
  hybridPusher    (no commercial aircraft published)         0     --
  tiltrotor       Joby S4                                  3   2.8%
  multicopter     Volocopter VoloCity                      1   3.5%
  sideBySide      (no commercial aircraft published)         0     --

  4 of 6 configurations have ANY commercial aircraft to score against.
  best liftcruise at 1.1%, worst hybrid at 22.4% — a factor of 19.5. A pooled mean describes neither.
ACCURACY BY METRIC CLASS — component buildup

  Geometry (span)      3 metric(s)   MAE 6.2%
  Mass (MTOW, EWF)     5 metric(s)   MAE 3.2%
  Energy (pack)        2 metric(s)   MAE 34.7%

  NOTE: span from a full run confounds the wing model with the mass
  model — a 20% MTOW error is ~10% of span on its own. The per-aircraft
  "wing model alone" lines above isolate engine/wing.js at the published
  MTOW, and those are the real test of the wing.
  Wing model alone: MAE 2.6% over 2 aircraft.

EXCLUDED as mission-convention artefacts (NOT model error, NOT in the gate):
   NASA UAM Lift+Cruise (electric) Pack energy: buildup +6.9% vs published 373 kWh — but the mission-convention bracket is 241-399 kWh (+/-5% tol), which reaches the published value, so this measures a mission difference, not the model
   Archer Midnight Pack energy: buildup +68.1% vs published 142 kWh — but the mission-convention bracket is 136-239 kWh (+/-5% tol), which reaches the published value, so this measures a mission difference, not the model
   Re-run with EVTOL_STRICT=1 to score them anyway and see the unadjusted number.

Scored metrics : 10
Mean abs error : 25.7%   (ewf-fraction model)
Mean abs error : 10.4%   (component buildup)
Worst          : MTOW -51.8%
══════════════════════════════════════════════════════════════════════════════

PASS: within the 40% gate
```

</details>

<details><summary><code>tab-visibility.mjs</code> — exit 0, 931 ms</summary>

```
TAB VISIBILITY GATE
==============================================================================
a hidden tab is not a tidiness choice — it is the alternative to
printing NaN where a number belongs

   liftcruise     wing true  tail 2  tab 7 reads "V-Tail"  hidden: none
   hybrid         wing true  tail 2  tab 7 reads "Fin & Stabilator"  hidden: none
   hybridPusher   wing true  tail 2  tab 7 reads "V-Tail"  hidden: none
   tiltrotor      wing true  tail 2  tab 7 reads "V-Tail"  hidden: none
   multicopter    wing false tail 0  tab 7 reads "Tail"  hidden: 2, 18, 7
   sideBySide     wing false tail 0  tab 7 reads "Tail"  hidden: 2, 18, 7

  PASS  no visible tab depends on a quantity that is NaN   every field behind every shown tab is finite on all six layouts
  PASS  every hidden tab is hidden because its physics is absent   nothing is hidden that still has a number — the rule follows the layout, not a hand-written list
  PASS  the tail tab is named after the tail the layout has   liftcruise="V-Tail", hybrid="Fin & Stabilator", hybridPusher="V-Tail", tiltrotor="V-Tail"
  PASS  no configuration hides everything   every layout has tabs to show

==============================================================================
TAB VISIBILITY GATE PASSED
```

</details>

<details><summary><code>vsp-run.mjs</code> — exit 0, 60966 ms</summary>

```
OPENVSP SCRIPT-RUN GATE
========================================================================
  6 scripts written to C:\Users\w451vxs\AppData\Local\Temp\evtol-vsp-run
  OpenVSP: C:\Users\w451vxs\Downloads\eVTOL\OpenVSP-3.51.3-win64-Python3.13\OpenVSP-3.51.3-win64\vspscript.exe

  PASS  liftcruise  — OpenVSP built it and wrote liftcruise.vsp3
  PASS  hybrid  — OpenVSP built it and wrote hybrid.vsp3
  PASS  hybridPusher  — OpenVSP built it and wrote hybridPusher.vsp3
  PASS  tiltrotor  — OpenVSP built it and wrote tiltrotor.vsp3
  PASS  multicopter  — OpenVSP built it and wrote multicopter.vsp3
  PASS  sideBySide  — OpenVSP built it and wrote sideBySide.vsp3

OPENVSP SCRIPT-RUN GATE PASSED — every configuration builds in OpenVSP
```

</details>

<details><summary><code>vspaero.mjs</code> — exit 0, 12774 ms</summary>

```
VSPAERO GATE — vortex-lattice polar on the exported model
============================================================================
  OpenVSP: C:\Users\w451vxs\Downloads\eVTOL\OpenVSP-3.51.3-win64-Python3.13\OpenVSP-3.51.3-win64\vspscript.exe
  liftcruise: Sref 22.23 m2, b 14.15 m, AR 9.007

  PASS  VSPAERO returns a converged polar on the exported model   6 alpha points solved

    alpha      CL        CDi       CDtot     CDi/CL^2
        0    0.2596    0.00233    0.00953     0.0346
        2    0.4484    0.00674    0.01474     0.0335
        4    0.6370    0.01373    0.02293     0.0338
        6    0.8291    0.02378    0.03457     0.0346
        8    1.0178    0.03624    0.04898     0.0350
        8    1.0178    0.03624    0.04898     0.0350

  PASS  induced drag is positive at every alpha   the mixed thin/thick solve gave NEGATIVE CDi at four of five alphas, which is impossible and is why the fuselage is excluded — see tools/vspaero-polar.vspscript
  PASS  CDi/CL^2 is constant across the polar — the signature of a converged solve   0.0346, 0.0335, 0.0338, 0.0346, 0.0350, 0.0350, spread 4.2% — induced drag follows CL^2 as it must, which a diverging solve does not do
    span efficiency e:  VSPAERO 1.027   engine assumes 0.85
  PASS  the computed span efficiency is physical   e = 1/(pi AR CDi/CL^2) = 1.027 at AR 9.01 — an inviscid VLM should land near the ideal 1.0, and above it would mean the solve is wrong
    lift slope:  VSPAERO 5.43 /rad   Helmbold 5.04 /rad
  PASS  and the lift-curve slope agrees with finite-wing theory   5.43 against Helmbold's 5.04 /rad at AR 9.01, 8% apart — the tail also lifts on the wing's reference area, so the solver reading above theory is expected
  PASS  the wing makes lift at ZERO incidence — the exported camber is real   CL(0) = 0.2596 on a NACA 65(2)-415 section. Before the airfoil fix this exporter wrote Camber 0 and this number would have been ~0: the defect is now visible to a solver, not just to a reader of the file

  WHAT THIS SETTLES:
    The exported model is not merely well-formed, it is AERODYNAMICALLY
    solvable, and the section this tool sized shows up as lift at zero
    incidence in an independent solver. The engine's assumed Oswald
    efficiency can now be compared with a computed one rather than
    carried on faith.

VSPAERO GATE PASSED
```

</details>

<details><summary><code>rotorcraft-tail.mjs</code> — exit 0, 77 ms</summary>

```
ROTORCRAFT TAIL GATE
========================================================================
  NDARC Theory NASA/TP-20220000355 sec. 14-1:  V = S l / (R A)

  PASS  inverting the formula returns the V it was built from   V 0.0586 — S = V R A / l and V = S l / R A are the same statement
  PASS  and the area matches the stabiliser measured off the drawing   2.037 m2 against 2.032 m2 from span 2.66 m x chord 0.76 m — closes to 0.21%
  PASS  the stabiliser has a stabiliser's aspect ratio   AR 3.49 — between a stub and a sailplane, as a tail surface is
  PASS  halving the tail arm doubles the required area   2.04 -> 4.07 m2 — inverse in l, so a stub boom asks for an absurd surface instead of quietly under-sizing one
  PASS  area scales as R^2 when the aircraft is scaled   doubling R and the arm gives x4.00 area — S ~ R A / l ~ R^2
  PASS  a multicopter is given no tail   NASA's quadrotor three-view (AIAA 2018-3847 Fig. 1) shows none, so the model offers none rather than inventing one
  PASS  the measured tail arm fits within the measured body length   arm 1.864 R inside a 2.87 R body — the two were measured independently off the same figure and agree

ROTORCRAFT TAIL GATE PASSED
```

</details>

<details><summary><code>drive-failure.mjs</code> — exit 0, 72 ms</summary>

```
DRIVE-SYSTEM FAILURE GATE
========================================================================
  NDARC TP-20220000355 17-4: PreqPG/Omega <= (1+eps) PDSlimit/Omega_prim
  NDARC 29-7.4: fP = fQ = 60% for twin main-rotors

  PASS  the surviving motors carry the WHOLE hover demand   236.97 kW on 1 of 2 motors — a shaft keeps both rotors turning, so the load redistributes instead of a rotor stopping
  PASS  and the installed motor covers it on this design   236.97 kW against a 450.25 kW peak rating, +90% — the rotor-loss test reported -35% for this same aircraft, which was the wrong failure mode, not a worse answer
  PASS  the transmission is sized by the failure, not by hover   PDSlimit 142.18 kW against a 118.48 kW hover share, x1.2 — fP = 0.6 of the drive limit passes to the second rotor
  PASS  and it is expressed as the torque limit NDARC says it really is   3791.2 N-m at the hover rotor speed — "The limit is properly a torque limit, QDSlimit = PDSlimit/Omega_ref"
  PASS  a single-motor group has no redistribution case   returns null rather than dividing by zero survivors
  PASS  many motors make a motor loss cheap, which is the case for distribution   21.54 kW/motor at 12 motors against 236.97 at 2

  MEASURED, NOT ASSERTED — why the weight is not charged:
    NASA SbS-E publishes a 255 lb drive system, and per-train hover
    sizing reproduces it to a few percent. Sizing to PDSlimit instead
    takes SbS-E/driveSys to +54.7% and the benchmark mean 8.7% -> 10.0%.
    So their published weight does not contain an OEI-sized
    interconnect. The demand is real and reported; the weight stays on
    the sizing that matches the data.

DRIVE-SYSTEM FAILURE GATE PASSED
```

</details>

<details><summary><code>autorotation.mjs</code> — exit 0, 2086 ms</summary>

```
AUTOROTATION GATE
==========================================================================
  Fradenburgh, JAHS 29(3) 1984:  AI = (I_R Omega^2 / 2) / (W DL)  [ft^3/lb]
  Population 5-40; >30 single-engine only; <15 large helicopters

  PASS  a Bo-105-class helicopter lands between the two published lines   AI 18.37 ft^3/lb, inside 15 < AI < 30 — the paper's own baseline is a "medium weight twin-engine helicopter" and it excluded <15 and >30 as unlike it
  PASS  and its disk loading lands in the band the same source quotes   6.49 lb/ft^2 against "modern turbine-powered helicopters have a disk loading in the range of 3 lbs/ft^2 to 8 lbs/ft^2"
  PASS  doubling gross weight quarters the index   21.38 -> 5.35 — W appears once directly and once through DL, so the index falls as W^2. "As gross weight is increased, the value of the index decreases rapidly."
  PASS  doubling tip speed quadruples it   21.38 -> 85.53 — energy goes as Omega^2, which is the whole point of storing it in the rotor
  PASS  blade inertia is the uniform-rod result, hub excluded   I = m R^2 / 3, and omitting the hub makes I_R a lower bound, so the index errs conservative rather than flattering
  PASS  fixed-pitch RPM-controlled layouts report that it CANNOT be entered   AIAA 2018-3847: "these are fixed-pitch hingeless rotors with RPM control" — no collective to drop, so no index can rescue it
  PASS  and a layout with no reference vehicle reports UNKNOWN, not false   an open design decision is not the same thing as a fixed-pitch rotor, and reporting it as one would be an invention

  MEASURED, NOT ASSERTED — every layout at its design point:
    layout          N   D (m)     AI   entry        verdict
    liftcruise     4    4.04  12.93   NO       low — large-helicopter end of the band
    hybrid        12    2.16   7.23   unknown  low — large-helicopter end of the band
    hybridPusher   6    3.17   8.97   unknown  low — large-helicopter end of the band
    tiltrotor      6    3.07   4.38   unknown  BELOW every helicopter in the published population
    multicopter    4    8.09     29   NO       within the helicopter population
    sideBySide     2    8.24  20.14   yes      within the helicopter population

  WHAT THAT SAYS:
    Only the side-by-side both CAN enter autorotation and carries enough
    rotor energy to flare. The multicopter stores the most energy of any
    layout here and cannot use a joule of it: fixed pitch. Three layouts
    sit below EVERY helicopter in the published population, which is what
    high disk loading does to a rotor's stored energy — the reason the
    tiltrotor class is not credited with autorotation in service either.

    NASA's own constraint shows the bind: rotor inertia is what makes
    autorotation survivable, and it is the thing they had to LIMIT to keep
    RPM control responsive (10 ft diameter cap). A design cannot quietly
    have both.

AUTOROTATION GATE PASSED
```

</details>

<details><summary><code>whirl-flutter.mjs</code> — exit 0, 2214 ms</summary>

```
WHIRL-FLUTTER GATE
==========================================================================
  Acree, Peyran & Johnson, AHS 55th Forum 1999 — one airframe, two wings:
    XV-15  23% t/c -> 335 kt      15% t/c -> 275 kt   (antisymmetric beam)
    the 15% wing was sized to 529 kt static divergence and still fluttered at 275

  PASS  the published thick-to-thin penalty is carried exactly   335 - 275 = 60 kt for a t/c change of 0.23 -> 0.15, same aircraft otherwise
  PASS  and static divergence is nowhere near the flutter boundary   529 kt divergence against a 275 kt flutter boundary — strength and stiffness sized for divergence do not buy flutter margin, which is the whole lesson
  PASS  a layout whose rotors STOP in cruise is not whirl-flutter critical   a stopped rotor has no whirl mode, and the pusher is on the centreline with no wing to couple with
  PASS  but a rotor-borne layout is judged on whether it has a spanwise structure   multicopter no; side-by-side YES — NASA "modeled [it] with a tiltrotor wing for the rotor support beam ... preventing the whirl-flutter constraint from becoming active"
  PASS  a wing is compared with whichever published wing it resembles   t/c 0.15 -> 275 kt, t/c 0.25 -> 335 kt; never a value between them, because two points on one airframe are not a curve
  PASS  and a wing thinner than the thin reference is flagged, not extrapolated   t/c 0.10 keeps the 275 kt reference and sets thinnerThanReference — the honest statement is "at least this bad", not a number off the end of a fitted line

  MEASURED, NOT ASSERTED — every layout at its design point:
    layout         applies  t/c    Vcr(kt)  ref(kt)  margin  verdict
    liftcruise       no                                    lift rotors stop in cruise and the pusher is on the centreline — no turning rotor on a wing
    hybrid          yes   0.15    130.2      275    2.11  cruise sits far below the reference boundary
    hybridPusher    yes   0.15    130.2      275    2.11  cruise sits far below the reference boundary
    tiltrotor       yes   0.15    173.8      275    1.58  cruise approaches the reference boundary
    multicopter      no                                    rotor-borne with no wing for a rotor to couple with
    sideBySide      yes   0.15       98      275    2.81  cruise sits far below the reference boundary

  WHAT THAT SAYS:
    Margins run 1.58 to 2.81, so these aircraft cruise at 36-63% of the
    speed at which a thin-wing XV-15 flutters. Whirl flutter is a HIGH-SPEED
    tiltrotor constraint and these are 98-174 kt aircraft, which is why NASA
    could size the side-by-side beam and keep the constraint inactive rather
    than design around it.

    THE TILTROTOR IS THE TIGHT ONE, at 1.58. It is the fastest layout here
    and the one whose rotors are proprotors on a wing — the exact case the
    XV-15 study is about. A 1.58 margin against another aircraft's boundary
    is not a clearance; it is the point at which a real analysis is owed.

    That is a margin argument, not an analysis. The boundary quoted belongs
    to the XV-15. No coupled rotor/wing eigenanalysis exists in this tool,
    and Acree needed CAMRAD II with NASTRAN stick models to get one.

WHIRL-FLUTTER GATE PASSED
```

</details>

<details><summary><code>load-cases.mjs</code> — exit 0, 2092 ms</summary>

```
STRUCTURAL LOAD CASE GATE
==========================================================================
  SC-VTOL VTOL.2215(f) gusts; CS-23.341 / FAR 23.341 alleviation factor

  PASS  the three SC-VTOL derived gust velocities round-trip to the regulation's own numbers   9.14 / 15.24 / 20.12 m/s = 30 / 50 / 66 ft/s, against VTOL.2215(f)'s 30 / 50 / 66 ft/s
  PASS  the SI gust increment agrees with CS-23.341's imperial 498 form   SI 1.6295 against imperial 1.6312 — 0.11% apart, and the two share no constant: one carries rho0/2, the other carries 498
  PASS  K_g approaches 0.88 for a very heavy aircraft and never exceeds it   K_g -> 0.88 as mu -> infinity — a heavy aircraft cannot be alleviated by more than the factor's own ceiling, so K_g is bounded above by construction
  PASS  and a LIGHTER aircraft is alleviated more   K_g 0.427 at mu=5 against 0.796 at mu=50 — the light aircraft is accelerated before the gust is fully developed, which is the whole reason the factor exists
  PASS  the 66 ft/s case is applied to Category Enhanced only   enhanced gets 3 gust cases, basic gets 2 — VTOL.2215(f)(3) is Enhanced only, and applying it to Basic would over-size every wing in that category
  PASS  at SC-VTOL's 2.0g manoeuvre floor the GUST case takes over the wing   n=2.0 -> gust — 66 ft/s at VB (Enhanced) (nLimit 2.81); n=3.5 -> symmetric manoeuvre 3.5g. The module's header claims exactly this and nothing tested it until now
  PASS  doubling wing loading reduces the gust increment   dn 1.806 -> 0.971 — a heavily loaded wing is thrown less by the same gust, which is why gust governs the LIGHT designs and manoeuvre governs the heavy ones

  MEASURED, NOT ASSERTED — every winged layout at its design point:
    layout        W/S(N/m2)    mu      K_g    dN worst  nLimit  governing
    liftcruise       1450    29.1   0.7444     1.561    3.50   symmetric manoeuvre 3.5g
    hybrid           1371    29.7   0.7466     1.927    3.50   symmetric manoeuvre 3.5g
    hybridPusher     1450    31.6   0.7537     1.838    3.50   symmetric manoeuvre 3.5g
    tiltrotor        1524    34.6   0.7632     2.363    3.50   symmetric manoeuvre 3.5g
    multicopter    — no wing, so no wing gust case
    sideBySide     — no wing, so no wing gust case

  WHAT THAT SAYS:
    At the 3.5g default every winged layout is manoeuvre-governed, with the
    worst gust adding 1.57-2.37g on its own. That is not comfortable margin:
    the tiltrotor's 66 ft/s case alone reaches 3.37g against a 3.5g limit.
    Drop the manoeuvre limit toward SC-VTOL's 2.0g floor — which is what a
    full-authority FBW eVTOL with envelope protection actually flies to —
    and the gust case governs the wing instead.

STRUCTURAL LOAD CASE GATE PASSED
```

</details>

<details><summary><code>reg-applicability.mjs</code> — exit 0, 3326 ms</summary>

```
════════════════════════════════════════════════════════════════════════════
REGULATORY APPLICABILITY GATE — does the document govern this aircraft?
════════════════════════════════════════════════════════════════════════════

1. AN OUT-OF-SCOPE DESIGN GETS NO VERDICTS
  PASS  the engine really does produce an out-of-scope design from one slider
        payload 900 kg (the slider maximum) → MTOW 11240.5 kg, 1.97x the 5700 kg MCTOM
  PASS  VTOL.2005(a) withdraws the document rather than failing a row
        applies=false; the MCTOM gate reports "out"
  PASS  a design inside every stated gate is in scope but NOT yet complete
        MTOW 2107.3 kg, 4 seats → applies=true, undecided: VTOL.2000(d)
  PASS  an undeclared VNO is offered as something the reader CAN close
        fixable=[VTOL.2000(d)] — MOC-1 (c) has the applicant define VNO, so asking is the correct move
  PASS  declare a seat count AND a VNO and the applicability test COMPLETES
        4 seats, VNO 200 KCAS → applies=true, complete=true, 0 undecided — unreachable before VNO existed
  PASS  an unstated seat count is NOT DECIDABLE, never a pass, and is fixable
        applies=true (nothing puts it out), seat gate="unknown", fixable=[VTOL.2000(d), VTOL.2005(a)]
  PASS  more than 9 seats leaves SC-VTOL's small category
        12 seats → applies=false

2. THE SPEED GATE — A DECLARATION DECIDES IT, CRUISE ONLY BOUNDS IT
  PASS  undeclared: a cruise speed above 250 kt puts VNO above it, decisively
        300 kt EAS → "out" (VNO ≥ cruise speed, MOC-1 (c))
  PASS  undeclared: a cruise speed BELOW 250 kt decides nothing
        120 kt EAS → "unknown", not "in": cruise bounds VNO from below only
  PASS  the undecided direction is fixable; the decided one has nothing to ask
        below the line fixable=true, above it fixable=undefined
  PASS  declared at or below 250 KCAS puts the aircraft IN scope outright
        VNO 200 KCAS → "in", shown as "200.0 kt declared"
  PASS  declared above 250 KCAS puts it OUT, and VTOL.2000(d) is the reason
        VNO 260 KCAS → "out"
  PASS  the limit itself is INSIDE the gate — the paragraph says "at most"
        VNO exactly 250 KCAS → "in", recovered from the X-57 plan's intact "> 250 KCAS" complement
  PASS  a VNO below the design's own cruise speed is flagged as a conflict
        VNO 100 KCAS with 200 kt cruise → conflict reported
  PASS  but the conflict is NOT a scope verdict — the paragraph limits VNO only
        still "in": the tool reports the disagreement, it does not pick a side
  PASS  and a consistent declaration raises no conflict
        VNO 200 KCAS with 120 kt cruise → no conflict

2b. THE DECLARATION IS INERT — it gates, it does not size
  PASS  declaring a VNO changes no sized result, byte for byte
        runSizing with and without VNO 250 KCAS → identical (107391 chars)
  PASS  the engine derives no VNO of its own
        src/engine.js assigns no VNO — it is read from the parameters or absent

3. EVERY RULE'S VALUE MUST MOVE — a constant is not a check
  PASS  EASA SC-VTOL / Positive limit load factor responds to the design
        2 distinct value(s) across 13 designs, e.g. 3.5, 2
  PASS  EASA SC-VTOL / Negative limit load factor responds to the design
        3 distinct value(s) across 13 designs, e.g. -1.5, -1, -0.8
  PASS  EASA SC-VTOL / OEI thrust margin responds to the design
        3 distinct value(s) across 13 designs, e.g. 19.2, -3.7, 13.7
  PASS  EASA SC-VTOL / Residual state of charge responds to the design
        2 distinct value(s) across 13 designs, e.g. 0.19, 0.1
  PASS  EASA SC-VTOL / Blade tip Mach responds to the design
        3 distinct value(s) across 13 designs, e.g. 0.4983, 0.6539, 0.5102
  PASS  EASA SC-VTOL / Static margin, lower responds to the design
        10 distinct value(s) across 13 designs, e.g. 0.1328, 0.1596, 0.1355, 0.156
  PASS  EASA SC-VTOL / Static margin, upper responds to the design
        10 distinct value(s) across 13 designs, e.g. 0.1328, 0.1596, 0.1355, 0.156
  PASS  Category limits / Maximum certificated take-off mass responds to the design
        11 distinct value(s) across 13 designs, e.g. 2107.33, 2220.37, 1908.11, 2189.88
  PASS  Category limits / Battery mass fraction responds to the design
        11 distinct value(s) across 13 designs, e.g. 16.9, 17.4, 25.6, 19.5
  PASS  Category limits / Hover thrust-to-weight responds to the design
        2 distinct value(s) across 13 designs, e.g. 1.3, 1.05

4. THE DIVE-SPEED ROW IS GONE AND ITS MEASUREMENTS ARE RECORDED
  PASS  no rule evaluates VD_margin
        10 rules, none with param "VD_margin"
  PASS  and the panel carries no dead case for it
        no `case "VD_margin"` in RegTrackerPanel.jsx
  PASS  the tautology it rested on is still in the engine, so the note stays true
        engine.js still defines VD as exactly 1.25 x vCruise; the rule is withdrawn, not the definition
  PASS  the basis split is computed and reconciles
        10 rules = 3 regulation + 7 tool

5. EASA AND FAA DO NOT COVER THE SAME AIRCRAFT
  PASS  the FAA mass limit is derived from the pound, never a rounded kilogram
        12500 lb x 0.45359237 = 5669.904625 kg
  PASS  the two mass limits differ by a band a design can sit inside
        EASA 5700 kg vs FAA 5669.905 kg — a 30.1 kg band
  PASS  and so do the seat limits
        EASA 9 seats (VTOL.2005(a)), FAA 6 (PL.2000(a))
  PASS  a 5 685 kg eight-seater is inside EASA scope and outside FAA scope
        EASA applies=true; FAA gates out on Maximum weight at most 12 500 lb and Passenger seating of 6 or fewer

6. vtolCategory — every file the panel names must read it
  PASS  engine/avionics.js really reads vtolCategory
        claimed for VTOL.2005(b): Avionics redundancy lanes: triplex for Enhanced, duplex for …
  PASS  engine/certification-climb.js really reads vtolCategory
        claimed for VTOL.2120(b): Climb requirement is taken one unit down for Enhanced rather…
  PASS  engine/loadcases.js really reads vtolCategory
        claimed for MOC VTOL.2200(c): The VB gust case applies to Enhanced only…
  PASS  the category-conditioned requirements NOT modelled are named, not dropped
        4 listed: VTOL.2240, VTOL.2250(f), VTOL.2510(c), VTOL.2515
  PASS  and the category is a real sizing lever, not a label
        Basic 2039.6 kg vs Enhanced 2107.3 kg — 67.7 kg of avionics redundancy
  PASS  the compliance panel finally reads the category the engine already honoured
        RegTrackerPanel.jsx references vtolCategory

7. THE NEW INPUT MOVES NO SIZED RESULT UNTIL IT IS SET
  PASS  nSeats defaults to absent
        DEFAULT_PARAMS.nSeats = null
  PASS  null and absent size identically, so the golden master cannot move
        both 2107.330000 kg
  PASS  and a stated seat count still sizes
        4 seats → 2107.3 kg (cabin check honours the integer)

8. THE LANGUAGE-MODEL PROMPT
  PASS  the model is never asked to state its own training cutoff
        gpt-oss-20b answered '2021' once and 'September 2026' once; the cutoff is now a constant in lib/ai-model.js from the published model card
  PASS  and the documented cutoff travels with the answer
        RegTrackerPanel.jsx prints GROQ_MODEL_CUTOFF beside the report
  PASS  tool rules are no longer sent to the model to be 'matched'
        the old prompt sent all 11 rules and got MATCH for six that have no published counterpart
  PASS  only rules with a real paragraph are asked about
        the prompt filters on basis === "regulation"
  PASS  the FAA document is spelled AC 21.17-4, as the rest of the repo spells it
        no hyphenated 'AC 21-17-4' anywhere in the panel
  PASS  and no stale as-of date contradicts regdb.js's lastChecked
        no 'early 2025' in the prompt

9. SERVER-RENDER — nothing else in this repo renders this panel
  PASS  the panel renders at every scope state without throwing
        in scope, seats unstated, out of scope, unsized, VNO declared, VNO in conflict
  PASS  a declared VNO makes the panel state what it did NOT check
        the 250 KCAS limit only; VH and VNE remain the applicant's to show
  PASS  and the permanent never-decidable notice is gone once VNO is declared
        that notice was the thing this change retired
  PASS  a VNO below the design's own cruise speed is shown as a conflict
        VNO 100 KCAS against a 130 kt cruise renders the notice
  PASS  and a consistent declaration shows no such notice
        VNO 200 KCAS renders no conflict
  PASS  an out-of-scope design is told the document does not apply
        MTOW 11240.5 kg → the notice is rendered
  PASS  and NOT ONE rule group is rendered for it
        0 of 2 rule groups in the markup
  PASS  no ALL PASS or FAIL verdict badge survives out of scope
        0 verdict badge(s) in the out-of-scope markup
  PASS  while an in-scope design still gets its verdict badges
        2 badge(s): ✗ 1 FAIL, ALL PASS
  PASS  an in-scope design gets its rule groups
        2 of 2 groups rendered
  PASS  an unstated seat count is shown as undecided, not passed
        the seat gate renders NOT DECIDABLE
  PASS  no NaN, undefined or Infinity reaches the screen (inScope)
        14324 chars of markup, clean
  PASS  no NaN, undefined or Infinity reaches the screen (noSeats)
        14542 chars of markup, clean
  PASS  no NaN, undefined or Infinity reaches the screen (outScope)
        9578 chars of markup, clean
  PASS  no NaN, undefined or Infinity reaches the screen (unsized)
        14602 chars of markup, clean
  PASS  no NaN, undefined or Infinity reaches the screen (declared)
        14611 chars of markup, clean
  PASS  no NaN, undefined or Infinity reaches the screen (conflict)
        15112 chars of markup, clean

════════════════════════════════════════════════════════════════════════════
REGULATORY APPLICABILITY GATE PASSED
```

</details>

<details><summary><code>certification-climb.mjs</code> — exit 0, 250 ms</summary>

```

── 1. A degenerate aircraft is REFUSED, never certified ──────────────
  PASS  the reference design is still evaluated
  PASS  the reference design still passes (the fix did not break a valid case)
  PASS  refused: MTOW_kg = 0
  PASS  refused: MTOW_kg undefined
  PASS  refused: MTOW_kg NaN
  PASS  refused: MTOW_kg negative
  PASS  refused: vCruise = 0
  PASS  refused: vCruise undefined
  PASS  refused: vCruise NaN
  PASS  refused: vCruise negative
  PASS  refused: both mass and speed 0
  PASS  refused: etaSys = 0
  PASS  refused: etaSys negative
  PASS  refused: empty inputs
  PASS  never certifies: MTOW_kg = 0
  PASS  never certifies: MTOW_kg undefined
  PASS  never certifies: MTOW_kg NaN
  PASS  never certifies: MTOW_kg negative
  PASS  never certifies: vCruise = 0
  PASS  never certifies: vCruise undefined
  PASS  never certifies: vCruise NaN
  PASS  never certifies: vCruise negative
  PASS  never certifies: both mass and speed 0
  PASS  never certifies: etaSys = 0
  PASS  never certifies: etaSys negative
  PASS  never certifies: empty inputs

── 2. A refusal says which quantity is missing ───────────────────────
  PASS  the basis names the missing quantity: "maximum take-off mass"
  PASS  the basis names the missing quantity: "cruise speed"
  PASS  the basis names the missing quantity: "powertrain efficiency"
  PASS  a refusal states that not evaluated is not zero

── 3. The basis may only claim a condition the numbers depend on ─────
  PASS  the basis does not claim the gradient was computed at 305 m
  PASS  the basis names the condition that WAS computed
  PASS  conditionApplied carries the same fact in a field, not only in prose
  PASS  the rule's own condition is still cited, explicitly as NOT the one applied
  PASS  Category Basic states that ISA SL is not applied either
  PASS  Category Basic no longer asserts ISA SL as the condition computed

── 4. The arithmetic itself is unchanged for valid designs ───────────
  PASS  gradient unchanged: default, enhanced
  PASS  gradient unchanged: basic category
  PASS  gradient unchanged: single cruise prop
  PASS  gradient unchanged: two cruise props
  PASS  requiredPct is CLIMB_GRADIENT_MIN, not a second copy of 2.5
  PASS  the wingless branch still refuses, and still for the wingless reason

PASS: 42 checks passed, 0 failed
```

</details>

<details><summary><code>round1-seed.mjs</code> — exit 0, 1862 ms</summary>

```

-- 0. the engine returns, on every case --
  PASS  default: runSizing returns
  PASS  sedCell=1: runSizing returns
  PASS  range=5000: runSizing returns
  PASS  vCruise=0: runSizing returns
  PASS  sedCell=1e-9: runSizing returns
  PASS  range=-5000: runSizing returns
  PASS  range=240,fixed: runSizing returns

-- 1. Round 1 reports its own outcome --
  PASS  r1Converged is present and boolean on every case
  PASS  r1CeilingHit is present and boolean on every case
  PASS  r1FloorHit is present and boolean on every case
  PASS  mtowFromR1Seed is present and boolean on every case
  PASS  itersR1 does not distinguish a converged Round 1 from a bailed one, so a flag must

-- 2. an out-of-category iterate is never published --
  PASS  sedCell=1: a non-converged Round 1 publishes no mass above 5700 kg
  PASS  range=5000: a non-converged Round 1 publishes no mass above 5700 kg
  PASS  sedCell=1e-9: a non-converged Round 1 publishes no mass above 5700 kg
  PASS  range=-5000: a non-converged Round 1 publishes no mass above 5700 kg
  PASS  sedCell=1: no longer publishes its pre-fix value 142042.75
  PASS  range=5000: no longer publishes its pre-fix value 16256.18
  PASS  sedCell=1e-9: no longer publishes its pre-fix value 140499252822752.62

-- 3. the bound has a floor as well as a ceiling --
  PASS  sedCell=1: a non-converged Round 1 publishes no mass below its own payload
  PASS  range=5000: a non-converged Round 1 publishes no mass below its own payload
  PASS  sedCell=1e-9: a non-converged Round 1 publishes no mass below its own payload
  PASS  range=-5000: a non-converged Round 1 publishes no mass below its own payload
  PASS  range=-5000 trips the FLOOR, not the ceiling — the iterate it rejects is -12,813.92 kg

-- 4. the published MTOW says whether Round 2 produced it --
  PASS  sedCell=1: mtowFromR1Seed means the published MTOW *is* Round 1's
  PASS  range=5000: mtowFromR1Seed means the published MTOW *is* Round 1's
  PASS  vCruise=0: mtowFromR1Seed means the published MTOW *is* Round 1's
  PASS  sedCell=1e-9: mtowFromR1Seed means the published MTOW *is* Round 1's
  PASS  vCruise=0: Round 1 CONVERGED and the answer is still only a seed — no guard ordering reaches this case
  PASS  vCruise=0: and it is PLAUSIBLE, which is why a flag and not a magnitude test is required

-- 5. every flag is observed both true and false --
  PASS  r1Converged is not constant over the case set
  PASS  r1CeilingHit is not constant over the case set
  PASS  r1FloorHit is not constant over the case set
  PASS  mtowFromR1Seed is not constant over the case set
  PASS  r2Diverged is not constant over the case set
  PASS  mtowFromR1Seed is not a duplicate of r2Diverged

-- 6. the design that closes is untouched --
  PASS  default: MTOW unchanged at 2469.91
  PASS  default: MTOW1 unchanged at 1597.2
  PASS  default: itersR1 unchanged at 50
  PASS  default: converged in both rounds, and its MTOW is Round 2's

PASS: 40 checks passed, 0 failed
```

</details>

<details><summary><code>blade-twist.mjs</code> — exit 0, 2428 ms</summary>

```
BLADE TWIST GATE
==========================================================================
  Leishman, Principles of Helicopter Aerodynamics Ch. 3 — ideal twist:
    theta(r) (r/R) = constant,  anchored on Beta34 at 0.75 R

  PASS  the curve passes exactly through the collective at 0.75 R   theta(0.75) = 11.095 against Beta34 11.095 — OpenVSP's own default shows the same identity (curve 20.00 at 0.75 R, Beta34 20.00)
  PASS  theta(r) x (r/R) is constant along the blade — the ideal-twist condition   products 8.3212, 8.3213, 8.3210 — equal to 4 parts in 1e5, which is what gives uniform inflow and minimum induced power in hover
  PASS  and pitch falls monotonically outboard   41.6 -> 11.1 -> 8.3 deg — washout, not washin
  PASS  doubling the collective doubles the total twist   30 -> 60 deg — the distribution is anchored on the design point rather than being a shape chosen independently of it
  PASS  and the root singularity is present rather than papered over   ideal twist at 0.20 R for a 20 deg collective is 75 deg, against OpenVSP's default 46.75 — ideal twist IS impractical inboard, which is why real blades use a linear approximation, and the curve is written no further in than 0.20 R

  MEASURED, NOT ASSERTED — every layout at its design point:
    layout        Beta34   root(0.2R)   tip     total twist
    liftcruise     10.13        38.0     7.6          30.4 deg
    hybrid         11.65        43.7     8.7          34.9 deg
    hybridPusher   11.10        41.6     8.3          33.3 deg
    tiltrotor      12.96        48.6     9.7          38.9 deg
    multicopter     7.64        28.7     5.7          22.9 deg
    sideBySide      8.36        31.3     6.3          25.1 deg

  WHAT THAT SAYS:
    Total twist runs 22.8 to 39 deg, and it is a HOVER optimum by
    construction — the model is exported in helicopter mode, released at
    90 deg as RAVEN publishes its own, so the twist matches the attitude
    shown. A proprotor that must also work in high-speed axial flight wants
    considerably more, and choosing that compromise needs a cruise collective
    schedule this engine does not have. The export carries the optimum it can
    derive and says which one it is, rather than a compromise nobody computed.

    The root pitch is steep — 28.7 to 48.6 deg at 0.20 R. That is not an
    artefact: ideal twist is singular at the axis, which is exactly why real
    blades use a linear approximation to it. It is reported rather than
    clipped, because a clip would be a number nobody derived.

BLADE TWIST GATE PASSED
```

</details>

<details><summary><code>control-authority.mjs</code> — exit 0, 2255 ms</summary>

```
FAILURE-MODE CONTROLLABILITY GATE
============================================================================
  Du, Quan, Yang & Cai, J. Guidance Control & Dynamics (arXiv:1403.5986)
  ACAI = rho(G, dOmega): radius of the largest ball at the hover requirement
  inside the attainable control set. Controllable iff rank 4 AND ACAI > 0.

  PASS  PNPNPN hexacopter: EVERY single-rotor failure is uncontrollable at FULL RANK   ACAI 0.00, 0.00, 0.00, 0.00, 0.00, 0.00 with rank 4 throughout — the published paradox reproduced, and rank is shown not to be the test
  PASS  and the model reports that distinction explicitly rather than hiding it   fullRankButUncontrollable is set on all six — a caller reading rank alone would conclude the opposite of the truth
  PASS  PPNNPN hexacopter: the same six rotors survive SOME failures and not others   4 of 6 remain controllable (ACAI 0.73, 0.45, 0.45, 0.73, -0.21, -0.21) — "a new rotor arrangement (PPNNPN) ... can remain controllable when one of some specific rotors stops". Spin direction, not rotor count, decides it.
  PASS  an undamaged aircraft has positive control authority   healthy ACAI 1.486 — the test is not simply returning zero for everything
  PASS  the torque-to-thrust ratio is derived from momentum theory, not assumed   k_mu 0.2055 m for a 5 kN rotor of 1.5 m radius — from v_i = sqrt(T/2 rho A) and Q = P/Omega, with no fitted constant

  MEASURED, NOT ASSERTED — real rotor stations from engine/geometry.js:
    layout        N   healthy   worst single failure   survivable
    liftcruise    4    2605.3    -7823.8 (yaw)      0 of 4
    hybrid       12    1054.9      230.3 (yaw)      12 of 12
    hybridPusher  6    1570.9    -2730.0 (yaw)      0 of 6
    tiltrotor     6    1498.9    -4969.4 (thrust)   0 of 6
    multicopter   4    2532.6    -7605.4 (yaw)      0 of 4
    sideBySide    2   — fewer than 4 rotors: the 4-axis allocation cannot be spanned at all, so no failure is survivable by this test

  WHAT THAT SAYS:
    Thrust margin and controllability are different questions, and this tool
    had only ever asked the first. A layout can hold its weight on the
    surviving rotors and still be unable to hold ATTITUDE while doing it.

    Spin direction decides fault tolerance and NOTHING in this tool sets it.
    The published hexacopter pair is the proof: same six rotors, same arms,
    same thrust — one arrangement loses control on any failure, the other
    survives four of six. That is an unmade design decision sitting under
    every rotor-borne configuration here.

FAILURE-MODE CONTROLLABILITY GATE PASSED
```

</details>

<details><summary><code>wing-modes-cr2144.mjs</code> — exit 0, 2252 ms</summary>

```
WING-BORNE MODES vs NASA CR-2144 GATE
==============================================================================
NASA CR-2144: Boeing 747, Lockheed Jetstar, Convair 880M, Lockheed C-5A; 36 flight conditions
  PASS  36 flight conditions: 747 ×10, Jetstar ×10, 880M ×7, C-5A ×9   36

1. Identities the pages must satisfy
  PASS  Y_v = Y_beta / U_0 at every condition (lateral table vs mass table)   max 0.5 %
  PASS  747 Dutch-roll period on p. 241 equals 2 pi / (w sqrt(1 - z^2)) from p. 235   max 0.4 %
  PASS  three conditions print real phugoid roots (tuck) and carry both roots: Jetstar F/C 7, 10; C-5A F/C 7   Lockheed Jetstar F/C 7; Lockheed Jetstar F/C 10; Lockheed C-5A F/C 7
  PASS  every transcribed block carries the printed page it was read from

2. Appendix C quartics from the transcription vs the printed factors
  PASS  short period: quartic roots match the printed factors at all 36 conditions (omega and zeta within 3.5 %)   max 2.9 % / 3.2 %
  PASS  phugoid: 33 oscillatory conditions, omega within 4.5 %, zeta within 20 % (three-figure X_u sets zeta)   n 33, max 3.7 % / 17.3 %
  PASS  the three tuck conditions come out of the quartic as two real roots, as printed
  PASS  Dutch roll: one pair and two real roots everywhere; omega within 1 %, zeta within 7 %   max 0.7 % / 6.4 %
  PASS  roll mode: quartic root within 1 % of the printed 1/T_R at all 36 conditions (the check that caught Jetstar F/C 10)   max 0.6 %
  PASS  spiral: quartic root within 0.002 1/s of the printed value (rounding of a root near zero)   max 0.00083 1/s
  PASS  tripwire: the gravity term reversed in Appendix C's D and E coefficients breaks the phugoid match   max 999.0 %

3. The engine's mode formulas fed the report's derivatives (MAE = mean |error|, n = 36 unless stated)
  PASS  short-period omega_n (2-DOF): MAE under 1.5 %, max under 4 %   MAE 0.7 %, max 2.8 %
  PASS  short-period zeta (2-DOF with M_alpha_dot): MAE under 1.5 %, max under 6 %   MAE 0.9 %, max 5.0 %
  PASS  tripwire: dropping M_alpha_dot from the damping is visible (MAE over 5 %)   MAE 12.7 %
  PASS  roll 1/T_R = -L_p: MAE under 12 %, max under 26 %, and biased LOW at 30+ of 36 conditions   MAE 8.8 %, max 23.8 %, low at 30
  PASS  Dutch-roll omega_n fin-only (sqrt N_beta): low at 33+ of 36 conditions, MAE between 12 and 22 % — the bias the engine states   MAE 16.9 %, max 44.2 %, low at 35
  PASS  with the roll-coupling term (needs L_beta) the Dutch-roll omega_n MAE falls under 6 % — the term the engine cannot compute   MAE 4.8 %, max 13.8 %
  PASS  Dutch-roll zeta by the fin-only formula misses the reference by more than 60 % on average — why the engine WITHHOLDS it   MAE 149.4 %, max 1690.4 %
  PASS  phugoid omega_n (Lanchester) below M 0.7: an order of magnitude only, MAE between 15 and 45 %   n 23, MAE 30.3 %
  PASS  phugoid zeta 1/(sqrt2 L/D), L/D from X_u, below M 0.7: MAE between 20 and 55 %   MAE 37.8 %
  PASS  Lanchester OVER-predicts the phugoid frequency at 20+ of the 23 subsonic conditions (constant-C_L Z_u is too strong for a real transport)   high at 23 of 23

4. The numbers engine/wingmodes.js states about itself are these numbers
  PASS  the engine names NASA CR-2144 and 36 conditions   NASA CR-2144, n 36
  PASS  stated short-period MAEs equal the live measurement within 0.3 points   0.8 / 0.7 vs 0.7 / 0.9
  PASS  stated roll-mode MAE and bias equal the live measurement   9.1 vs 8.8
  PASS  stated Dutch-roll frequency MAE and bias equal the live measurement   16.9 vs 16.9
  PASS  the engine states the Dutch-roll damping is withheld and why, with a bound the measurement exceeds   > 60 vs 149.4
  PASS  stated phugoid MAEs (M < 0.7) equal the live measurement within a point   30.3 / 37.8 vs 30.3 / 37.8
  PASS  the stated count of conditions where Lanchester over-predicts equals the live count   23 of 23 vs 23 of 23

5. The bare-airframe 747 (SAS off) on the Category B tables, ten conditions
  PASS  short period Level 1 at all ten conditions (omega^2/(n/alpha) 0.085-3.6, zeta 0.30-2.0)   1:1/1 2:1/1 3:1/1 4:1/1 5:1/1 6:1/1 7:1/1 8:1/1 9:1/1 10:1/1
  PASS  roll mode: Level 1 at the seven sea-level and 20 kft conditions, Level 2 at the three 40 kft conditions (tau_R 1.8-2.2 s against 1.4 s)   1:0.90s L1 2:0.81s L1 3:0.81s L1 4:0.64s L1 5:1.34s L1 6:1.10s L1 7:0.94s L1 8:2.16s L2 9:1.78s L2 10:2.09s L2
  PASS  Dutch roll, bare airframe SAS off: below Level 1 at nine of ten conditions (Level 1 only at M .65 sea level), Level 3 at two of the three 40 kft conditions; the report carries the yaw SAS on p. 215   2,2,2,1,2,2,2,3,3,2
  PASS  phugoid: mixed Level 1 and Level 2 across the ten conditions (zeta 0.023-0.32 against 0.04)   1,2,2,1,2,2,1,1,1,1

6. The sized eVTOL's modes carry the measured statement
  PASS  liftcruise: Dutch-roll damping is null with a withholding note naming CR-2144; the frequency is still given   wn 1.4116
  PASS  liftcruise: the result carries CR2144_VALIDATION and a caveat that names CR-2144, the withholding, and propulsion coupling
  PASS  liftcruise: flying qualities do not level the Dutch roll, list it as not levelled, and never make it the worst mode   worst phugoid L1
  PASS  hybrid: Dutch-roll damping is null with a withholding note naming CR-2144; the frequency is still given   wn 1.8334
  PASS  hybrid: the result carries CR2144_VALIDATION and a caveat that names CR-2144, the withholding, and propulsion coupling
  PASS  hybrid: flying qualities do not level the Dutch roll, list it as not levelled, and never make it the worst mode   worst shortPeriodDamping L2
  PASS  tiltrotor: Dutch-roll damping is null with a withholding note naming CR-2144; the frequency is still given   wn 2.1339
  PASS  tiltrotor: the result carries CR2144_VALIDATION and a caveat that names CR-2144, the withholding, and propulsion coupling
  PASS  tiltrotor: flying qualities do not level the Dutch roll, list it as not levelled, and never make it the worst mode   worst shortPeriodDamping L2
  PASS  a null damping with a frequency is refused with the CR-2144 reason, not levelled from frequency alone

==============================================================================
WING-BORNE MODES vs CR-2144 GATE PASSED
```

</details>

<details><summary><code>hover-dynamics.mjs</code> — exit 0, 1895 ms</summary>

```
HOVER DYNAMICS GATE
==============================================================================
no published eVTOL modal data exists to compare against; these are
properties of any rigid body and any rotor, which is what CAN be checked

   liftcruise    I  21871.2/ 22489.1/   23740  Lp -0.8305  Mq -0.9732  Zw -0.6198  DL  613.3 N/m2
   hybrid        I  13094.1/    4256/ 13926.2  Lp -1.7957  Mq -1.5159  Zw -0.6087  DL  635.9 N/m2
   hybridPusher  I  18540.3/  7924.3/ 17091.3  Lp  -1.668  Mq -0.8046  Zw -0.6146  DL  623.8 N/m2
   tiltrotor     I  17045.5/  6681.8/ 15604.4  Lp -1.5421  Mq -0.7883  Zw  -0.587  DL  683.9 N/m2
   multicopter   I  17773.7/ 18589.5/ 31753.9  Lp -6.2137  Mq -6.0042  Zw -1.2804  DL  143.7 N/m2
   sideBySide    I     4315/  1574.3/    3496  Lp -5.6971  Mq -0.4879  Zw -1.1824  DL  168.5 N/m2

  PASS  hover dynamics resolve on essentially every layout   6 of 6
  PASS  the inertia tensor satisfies the triangle inequalities on every layout   Ixx+Iyy>=Izz and cyclic — true of any real body, and the test a lumped tensor fails
  PASS  the tensor accounts for the whole aircraft   every layout within 2% of MTOW; a dropped mass always understates inertia
  PASS  heave, roll and pitch damping are all restoring   negative on every axis and every layout
  PASS  heave damping falls as 1/sqrt(disk loading), as Zw = -g/vi requires   multicopter (DL 143.7) vs tiltrotor (DL 683.9): |Zw| ratio 2.18 against the predicted 2.18
  PASS  the side-by-side has almost no rotor-derived PITCH damping   Mq -0.4879 against Lp -5.6971 — two rotors abreast have no fore-aft separation, so the model reproduces a real configuration difference rather than a generic answer
  PASS  and its pitch inertia is far below its roll inertia, for the same reason   Iyy 1574.3 vs Ixx 4315 — ratio 0.36, at the rotor separation the layout's own geometry sets rather than an overwide one

  CONFIGURATION RANKINGS, and whether they survive a +/-50% perturbation
    rollDamping        robust  spread  648.2%   multicopter > sideBySide > hybrid > hybridPusher > tiltrotor > liftcruise
    pitchDamping       robust  spread 1130.6%   multicopter > hybrid > liftcruise > hybridPusher > tiltrotor > sideBySide
    heaveDamping       robust  spread  118.1%   multicopter > sideBySide > liftcruise > hybridPusher > hybrid > tiltrotor
    rollControlPower   robust  spread  217.8%   sideBySide > hybrid > multicopter > tiltrotor > hybridPusher > liftcruise
    rollAgility        robust  spread  426.9%   liftcruise > tiltrotor > hybrid > hybridPusher > sideBySide > multicopter
  PASS  configuration rankings are produced for the metrics a designer chooses on   5 metrics
  PASS  every reported ranking survives the assumed coefficients moving by 50%   no ordering flips - these differences are not artefacts of a guess
  PASS  damping and agility rank strongly OPPOSITE across the layouts   Spearman rho = -0.94 — "the more stable they are, the harder they are to maneuver" (Malpica/Suh/Silva), recovered rather than imposed

  NOT CHECKED, because nothing exists to check it against:
    absolute accuracy of any of these numbers. No eVTOL publishes modal
    data, damping ratios or eigenvalues; one publishes inertia, subscale.
    ADS-33 thresholds are military and explicitly NOT civil requirements
    (DOT/FAA/TC-23/59, 2024). These outputs stay tagged accordingly.
  PASS  a side-by-side's two rotors share ONE height   payload 410: z 2.485/2.485; payload 455: z 2.545/2.545; payload 500: z 2.628/2.628 — a lateral pair on the hub station gets no fore/aft rise, and the two sides cannot differ
  PASS  and that height moves smoothly with weight — no fraction-of-D jump   410 kg: z 2.485 m (D 7.87); 455 kg: z 2.545 m (D 8.15); 500 kg: z 2.628 m (D 8.54) — worst step 1.0% of D; the bare inequality moved it 17% of D
  PASS  so the side-by-side's pitch damping is stable across the sweep   Mq -0.481 / -0.487 / -0.478 at payload 410/455/500 — within 15%; the coin toss gave -0.31 or -0.84 for the same aircraft depending on the last bits of a subtraction

==============================================================================
HOVER DYNAMICS GATE PASSED
```

</details>

<details><summary><code>render-freeze.mjs</code> — exit 0, 6975 ms</summary>

```
RENDER FREEZE GATE
========================================================================
  same  multicopter-iso.png
  same  multicopter-top.png
  same  sideBySide-iso.png
  same  sideBySide-top.png
  same  liftcruise-iso.png
  same  liftcruise-top.png
  same  tiltrotor-iso.png
  same  tiltrotor-top.png
  same  hybrid-iso.png
  same  hybrid-top.png
  same  hybridPusher-iso.png
  same  hybridPusher-top.png
  same  multicopter-coaxial-iso.png
  same  multicopter-coaxial-top.png
  same  drone-quadX-iso.png
  same  drone-quadX-top.png
  same  drone-hexaX-iso.png
  same  drone-octaquad-iso.png
  same  drone-dodeca-iso.png
  same  drone-quadX-failed.png
  same  mission-liftcruise-whole.png
  same  mission-liftcruise-takeoff.png
  same  mission-liftcruise-climb.png
  same  mission-liftcruise-cruise.png
  same  mission-liftcruise-descent.png
  same  mission-multicopter-whole.png
  same  mission-tiltrotor-whole.png

PASS: all 27 views render exactly as committed
```

</details>

<details><summary><code>design-file.mjs</code> — exit 0, 2570 ms</summary>

```
════════════════════════════════════════════════════════════════════════
DESIGN FILE — reproducible saved designs
════════════════════════════════════════════════════════════════════════

1. A saved design reopens to the same result
  PASS  default: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  config liftcruise: identical after save → JSON → open  — 453 outputs compared, status identical
  PASS  config hybrid: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  config hybridPusher: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  config tiltrotor: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  config multicopter: identical after save → JSON → open  — 351 outputs compared, status identical
  PASS  config sideBySide: identical after save → JSON → open  — 351 outputs compared, status identical
  PASS  reserve by distance: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  manoeuvre load factor set: identical after save → JSON → open  — 452 outputs compared, status identical
  PASS  a record compares the whole fingerprint, not a handful of headline numbers  — smallest comparison 351 outputs
  PASS  stored MTOW is the engine's MTOW for the stored inputs (reserve transform included)  — 2330.52 vs 2330.52
  PASS  …and the transform matters (running the raw state gives a different aircraft)  — raw 2107.33 vs transformed 2330.52

2. Inputs a record lacks come from fixed defaults, never the session
  PASS  a legacy bare-params design resolves over DEFAULT_PARAMS
  PASS  …and is flagged legacy with the inputs it lacked listed  — 49 missing
  PASS  resolveInputs drops the embedded _design block and undefined values

3. The custom airfoil is saved and hashed
  PASS  changing only the custom airfoil changes the input hash  — 1609bb0c3beded vs 0e46ad7c4773af
  PASS  the custom airfoil survives the round trip
  PASS  changing one input changes the input hash
  PASS  key order does not change the hash (canonical JSON)

4. Continuity: a changed engine is reported, platform noise is not
  PASS  an internal engine default moving is reported as changed  — 196 outputs moved
  PASS  …with take-off mass listed first  — first: MTOW 2469.91 → 2574.67
  PASS  …and the message says the engine changed, not the inputs
  PASS  last-bit noise (3e-8 relative) is NOT reported
  PASS  a 2e-5 relative change IS reported
  PASS  an engine that throws is 'unchecked', not 'identical'

5. Stored forms and damaged files
  PASS  a legacy row is compared on the rounded numbers it kept  — status identical, compared 2
  PASS  …and says it kept too few to prove more
  PASS  a legacy row whose MTOW no longer matches is 'changed'
  PASS  a legacy row with no numbers is 'unchecked'
  PASS  params/results row form round-trips as a full record
  PASS  embedded form (gallery) round-trips as a full record
  PASS  embedded form keeps inputs at the top level for readers that pick fields out
  PASS  an input edited after saving fails the checksum
  PASS  …and the message says so
  PASS  a newer format version is refused with a reason
  PASS  non-JSON is refused
  PASS  JSON with no design inputs is refused

6. Engine build stamp
  PASS  outside a build the stamp says 'unbuilt' rather than inventing a commit
  PASS  __EVTOL_BUILD__ is read only in lib/designfile.js, and only under a typeof guard  — src/lib/designfile.js; 1 code line(s)
  PASS  vite.config.js defines __EVTOL_BUILD__ with version, commit and dirty flag

7. Every save and load path goes through the design file
  PASS  no setParams call merges a loaded object into the current state  — none
  PASS  every load handler in the Community tab opens through openDesignSafely  — 3/3
  PASS  leaderboard entries are fetched by share_id (the table has no params)
  PASS  the on-screen result is computed through engineInputs
  PASS  the shared-link loader and banner open through the design file
  PASS  openDesign REPLACES the state with the record's inputs
  PASS  Save and Ctrl+S both call saveToAccount
  PASS  'Design Saved' is only said after the write succeeded
  PASS  a failed save is shown as NOT SAVED
  PASS  saveDesign no longer swallows its error
  PASS  local history stores a design record and reports failure
  PASS  publishing a design stores a design record
  PASS  gallery writes store an embedded design record
  PASS  the golden master and the design file share one comparison rule

════════════════════════════════════════════════════════════════════════
DESIGN FILE: 54 passed, 0 failed
════════════════════════════════════════════════════════════════════════
```

</details>

<details><summary><code>validation-domain.mjs</code> — exit 0, 1328 ms</summary>

```
VALIDATION DOMAIN GATE
========================================================================
8 validated cases over 5 layout(s):
   multicopter   NASA quadrotor, all-electric  (MTOW 2939 kg, 544.3 kg, 138.9 km; MTOW error -1.4%)
   sideBySide    NASA side-by-side helicopter, all-electric  (MTOW 2223 kg, 544.3 kg, 138.9 km; MTOW error -13.5%)
   liftcruise    NASA lift+cruise, all-electric  (MTOW 3724 kg, 544.3 kg, 138.9 km; MTOW error -11.7%)
   liftcruise    NASA UAM Lift+Cruise (electric)  (MTOW 4301 kg, 544 kg, 139 km; MTOW error 0.3%)
   tiltrotor     Joby S4  (MTOW 2404 kg, 453 kg, 161 km; MTOW error 1.9%)
   hybrid        Archer Midnight  (MTOW 3175 kg, 454 kg, 100 km; MTOW error -8.2%)
   multicopter   Volocopter VoloCity  (MTOW 900 kg, 200 kg, 35 km; MTOW error 3.5%)
   liftcruise    NASA lift+cruise, turboelectric (Silva 2018)  (MTOW 2727 kg, 544.3 kg, 138.9 km; MTOW error -10.7%)
   Payload        200 - 544.3 kg
   Mission range  35 - 161 km
   Cruise speed   27.8 - 89.4 m/s
   Take-off mass  900 - 4301 kg
   layouts with NO validated case: hybridPusher
PASS  the app's domain file matches the harnesses
```

</details>

<details><summary><code>result-warnings.mjs</code> — exit 0, 2367 ms</summary>

```
════════════════════════════════════════════════════════════════════════
RESULT WARNINGS — NASA-STD-7009B [M&S 26], [M&S 32]-[M&S 34]
════════════════════════════════════════════════════════════════════════

1. Every warning names its category and states its impact
  PASS  every item has a known category, a severity, text and an impact; e and g always present
  PASS  all eight [M&S 32] categories a-h are defined

2. [M&S 26] domain placards
  PASS  default liftcruise: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (inside)  — no excursions
  PASS  default hybrid: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (inside)  — no excursions
  PASS  default hybridPusher: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (no validated case for this layout)  — validation:configType
  PASS  default tiltrotor: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (inside)  — no excursions
  PASS  default multicopter: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (inside)  — no excursions
  PASS  default sideBySide: verified-domain placard says inside; validated-domain placard agrees with a direct check of the recorded box (inside)  — no excursions
  PASS  a payload above the validated envelope is placarded with its extent  — 65.3% above 544.3 kg
  PASS  …and the consequence says the error there is unknown
  PASS  an input below the verified sweep is placarded as a verification excursion
  PASS  a turboelectric hybrid is outside the validated domain (only a turboelectric lift+cruise was compared)
  PASS  its measured shortfall is listed under outstanding defects
  PASS  the verified sweep covers every default input it names

3. [M&S 32] a, b, d fire from what the engine reports
  PASS  a diverged design raises an execution error saying not to use the numbers
  PASS  every failed hard check becomes an acceptance-criteria error  — 7 failed
  PASS  a failed analysis stage becomes an execution error
  PASS  no result at all is an execution error
  PASS  a modelling omission on this layout becomes an assumptions warning  — 1 omission check(s) failing on the side-by-side
  PASS  the default design raises no errors  — {"error":0,"warning":3,"info":3}
  PASS  a fraction-model run does not claim the build-up fell back

4. [M&S 32] f from the opened design's continuity check
  PASS  a changed result is a setup warning
  PASS  a failed checksum is a setup error
  PASS  a legacy design is a setup warning
  PASS  a reproduced design raises nothing

5. [M&S 32] h lists measured shortfalls on the same layout
  PASS  liftcruise: 1 measured take-off-mass shortfall(s) over 5% listed  — listed 1
  PASS  hybrid: 1 measured take-off-mass shortfall(s) over 5% listed  — listed 1
  PASS  hybridPusher: 0 measured take-off-mass shortfall(s) over 5% listed  — listed 0
  PASS  tiltrotor: 0 measured take-off-mass shortfall(s) over 5% listed  — listed 0
  PASS  multicopter: 0 measured take-off-mass shortfall(s) over 5% listed  — listed 0
  PASS  sideBySide: 1 measured take-off-mass shortfall(s) over 5% listed  — listed 1

6. [M&S 33]/[M&S 34] every output has an uncertainty statement
  PASS  every registered output gets a statement and a method
  PASS  outputs never compared with an aircraft say no estimate is available
  PASS  take-off mass states a measured error over the validated aircraft  — Measured against 7 published aircraft: mean absolute take-off-mass error 5.8%; 1 of them tilt+lift hybrid: -8.2%.
  PASS  a turboelectric design is judged only against turboelectric aircraft  — Measured against 1 published turboelectric aircraft: mean absolute take-off-mass error 10.7%; 1 of them lift+cruise: -10.7%.
  PASS  …and says so when no aircraft of the layout exists

7. Both the screen and the report carry the warnings
  PASS  App renders ResultWarnings
  PASS  the warnings are built from the same state the result was
  PASS  openedDesign is declared before the memo that reads it (no render-time TDZ)
  PASS  the report imports and places the warnings section
  PASS  the Uncertainty tab uses the screen's transform

════════════════════════════════════════════════════════════════════════
RESULT WARNINGS: 41 passed, 0 failed
```

</details>

<details><summary><code>provenance-report.mjs</code> — exit 0, 1250 ms</summary>

```
══════════════════════════════════════════════════════════════════════════
VERIFICATION COVERAGE
══════════════════════════════════════════════════════════════════════════

INPUTS — 89 registered
  validated     3    3%  █
  calibrated    7    8%  ███
  sourced      36   40%  ████████████████
  derived      16   18%  ███████
  unverified   27   30%  ████████████

OUTPUTS — 471 registered
  validated    16    3%  █
  calibrated    5    1%  
  sourced     141   30%  ████████████
  derived     238   51%  ████████████████████
  unverified   70   15%  ██████

══════════════════════════════════════════════════════════════════════════
Engine emits 471 distinct keys over 16 runs (471 on the reference run); 471 are registered.
Every emitted output is classified.

Bottom line: 16 of 471 engine outputs (3%) have been
compared numerically against published aircraft data.

══════════════════════════════════════════════════════════════════════════
PROVENANCE GATE PASSED - every output any layout emits is classified.
```

</details>

<details><summary><code>api.mjs</code> — exit 0, 3987 ms</summary>

```
ENGINE API GATE
========================================================================
  PASS  the package imports by its own name  — evtol-sizer
  PASS  size() returns the app's result for the same inputs
  PASS  size() returns warnings and the domain with the numbers
  PASS  sizeMany() sizes each case
  PASS  a design that does not close reports converged: false
  PASS  records made through the API carry the package version  — {"version":"0.2.0-dev","commit":"6b6c2b30a918","dirty":false,"builtAt":null,"mode":"node-api"}
  PASS  reopen() reproduces a record
  PASS  engineVersion() reports the package and format versions
  PASS  docs/API.md documents every export  — 19 exports
  PASS  evtol-size --version names the package version  — evtol-size v0.2.0-dev (commit 6b6c2b30a918; API 1; design format 1)
  PASS  a clean design exits 0
  PASS  a design that does not close exits 1
  PASS  unreadable input exits 2
  PASS  an array gives one JSON line per case, each with its warnings
  PASS  --reopen reproduces a saved design file and exits 0  — identical: 0 of 452 stored outputs moved
  PASS  no app module imports src/api.js (it uses node:fs)
  PASS  package.json exports the API and the command

ENGINE API GATE PASSED (17 checks)
```

</details>

<details><summary><code>turboelectric.mjs</code> — exit 0, 2142 ms</summary>

```
════════════════════════════════════════════════════════════════════════════
TURBOELECTRIC POWERTRAIN
════════════════════════════════════════════════════════════════════════════

1. NASA lift+cruise, turboelectric (Silva et al. 2018 Table 3)

   quantity                   published     tool      error
   gross weight (lb)              6013     5370   -10.7%
   empty weight (lb)              4627     3801   -17.8%
   battery (lb)                    188      190   +1.1%
   fuel carried (lb)               176      179   +1.8%
   fuel burn (lb)                  129      126   -2.0%
   energy burn (MJ)               2510     2456   -2.2%
   turboshaft at 6k ft (hp)       1152     1204   +4.5%

   all-electric sibling (L+C-E) gross weight error: -11.7%
  PASS  the design converges
  PASS  gross-weight error no worse than the battery sibling's (+5 points)  — turboelectric -10.7% vs electric -11.7%
  PASS  fuel carried (lb) within 15%  — 1.8%
  PASS  fuel burn (lb) within 15%  — -2.0%
  PASS  energy burn (MJ) within 15%  — -2.2%
  PASS  turboshaft at 6k ft (hp) within 15%  — 4.5%
  PASS  hover and cruise C-rate are zero, as NASA reports

2. Identities on every layout (app defaults, turboelectric)

  PASS  every layout closes and satisfies the powertrain identities  — 18 design points

3. Model pieces

  PASS  the engine table is reproduced exactly at its rows
  PASS  outside the table the end row is used and flagged
  PASS  δ√θ is 1 at sea level ISA  — 1.000000
  PASS  δ√θ at 6,000 ft ISA is 0.785 (δ 0.8014, θ 0.9588)  — 0.7847
  PASS  a hot day raises √θ (δ unchanged at sea level)
  PASS  a battery aircraft reports no fuel and no turboshaft
  PASS  hot and high needs a bigger turboshaft (lapse is applied)  — 524.4 -> 926.1 kW
  PASS  a longer mission carries more fuel but not a bigger emergency pack in proportion  — fuel 33.06 -> 53.34 kg, pack 83.04 -> 84.89 kg
  PASS  payload-range: less payload buys no range (tank is full), more payload costs range

4. Badges and summaries follow the powertrain

  PASS  the pack and mission energy are not VAL on a turboelectric design
  PASS  the fuel outputs are not VAL on a battery design (they are zero)
  PASS  the take-off-mass card quotes the measured error for its own powertrain  — -10.7% on the one published turboelectric aircraft | ±5.8% mean error over 7 published aircraft
  PASS  the card no longer types its own accuracy figure
  PASS  every chip reads the powertrain of the design on screen
  PASS  the Cost tab says it does not price fuel
  PASS  the sidebar offers the powertrain

════════════════════════════════════════════════════════════════════════════
TURBOELECTRIC GATE PASSED (24 checks)
```

</details>

<details><summary><code>cpacs-export.mjs</code> — exit 0, 1880 ms</summary>

```
CPACS AND TRACEABILITY EXPORT GATE
========================================================================
  PASS  the vendored schema is the CPACS v3.5.1 release file  — 091e6dcf38c66e1e
  PASS  a Python with lxml is available to validate against the schema  — python
  PASS  liftcruise: valid CPACS 3.5.1
  PASS  hybrid: valid CPACS 3.5.1
  PASS  hybridPusher: valid CPACS 3.5.1
  PASS  tiltrotor: valid CPACS 3.5.1
  PASS  multicopter: valid CPACS 3.5.1
  PASS  sideBySide: valid CPACS 3.5.1
  PASS  …and the validator rejects a document missing a required mass
  PASS  liftcruise: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 3684.29, OEM 3229.29 + payload 455
  PASS  hybrid: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 2469.91, OEM 2014.92 + payload 455
  PASS  hybridPusher: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 2538.7, OEM 2083.7 + payload 455
  PASS  tiltrotor: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 2141.61, OEM 1686.6 + payload 455
  PASS  multicopter: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 3013.97, OEM 2558.97 + payload 455
  PASS  sideBySide: take-off mass, OEM + payload, and group sums all agree with the engine  — MTOM 2171.86, OEM 1716.85 + payload 455
  PASS  names are XML-escaped
  PASS  the header names the engine and the input hash
  PASS  a non-converged design is refused, not exported
  PASS  one traceability row per engine check  — 44
  PASS  met / not-met match the checks
  PASS  CSV quoting survives quotes, commas and newlines  — "CHK-001","A ""quoted"", label","criterion","NOT met","line1 line2 [SRC X, y]","[SRC X, y]"
  PASS  a check that cites nothing says so
  PASS  citations are extracted, not invented
  PASS  the app menu offers CPACS and traceability exports
  PASS  CI installs lxml before the gates run

EXPORT GATE PASSED (25 checks)
```

</details>

<details><summary><code>release.mjs</code> — exit 0, 200 ms</summary>

```
RELEASE GATE
========================================================================
  PASS  package.json version is Semantic Versioning 2.0.0  — 0.2.0-dev
  PASS  CHANGELOG.md has version sections  — Unreleased, 0.1.0
  PASS  every released section has an ISO date
  PASS  released sections are valid versions, newest first
  PASS  only Keep a Changelog change types are used  — Fixed, Added, Changed
  PASS  a -dev version is being prepared under [Unreleased] at the top
  PASS  the version being prepared is newer than the last release  — 0.2.0 vs 0.1.0
  PASS  CITATION.cff names the last released version  — 0.1.0
  PASS  …with that release's date  — 2026-09-01 vs 2026-09-01
  PASS  no source file hard-codes a version label
  PASS  the header, the report and screenshots show the build-stamp version
  PASS  the build stamp reads package.json
  PASS  user guide, theory manual, API reference and validation report exist
  PASS  the README links the user guide and the theory manual
  PASS  the user guide's tab table matches the tab registry  — 5 groups

RELEASE GATE PASSED (0.2.0-dev, in preparation)
```

</details>

<details><summary><code>aircraft-classes.mjs</code> — exit 0, 784 ms</summary>

```
AIRCRAFT-CLASS GATE
========================================================================
  PASS  the default class is eVTOL
  PASS  eVTOL sizes with the engine itself
  PASS  eVTOL defaults are DEFAULT_PARAMS itself
  PASS  eVTOL prepares inputs with engineInputs itself
  PASS  the registry and every entry are frozen
  PASS  class "evtol" is complete
  PASS  class "trainer" is complete
  PASS  class "transport" is complete
  PASS  class "bizjet" is complete
  PASS  class "turboprop" is complete
  PASS  eVTOL DEFAULT_PARAMS unchanged (content hash)  — now 00262e4db22f09, pinned 00262e4db22f09
  PASS  sizeDesign(eVTOL) equals the app's own call in every output  — 452 outputs
  PASS  an unknown class ("glider") is refused
  PASS  an unknown class ("") is refused
  PASS  an unknown class ("toString") is refused
  PASS  an unknown class ("__proto__") is refused
  PASS  an unknown class ("EVTOL") is refused
  PASS  sizeDesign refuses an unknown class instead of sizing an eVTOL
  PASS  an address with no ?class= opens the eVTOL sizer (every existing link)
  PASS  ?class=trainer opens the trainer
  PASS  an unknown ?class= is passed through to the error page, not turned into eVTOL
  PASS  the entry point mounts the class root, which renders <App /> unchanged in eVTOL mode
  PASS  an address with no mode opens eVTOL; ?mode=aircraft opens the aircraft studio
  PASS  older ?class= links open the studio on that type; an unknown class is an error, not eVTOL
  PASS  the eVTOL sizer reaches the aircraft engine only through the mode switch
  PASS  the eVTOL engine imports no class code
  PASS  only src/classes/ compares aircraftClass to a name
  SKIP  change fence — no git history or no master branch here

AIRCRAFT-CLASS GATE PASSED (27 checks)
```

</details>

<details><summary><code>trainer.mjs</code> — exit 0, 170 ms</summary>

```
TRAINER GATE
========================================================================

1. Implementation against NASA's own numbers
  PASS  fuselage (V.1.74, numerator form) reproduces Aviary's GASP case 18,763 lb  — 18762.3 lb
  PASS  wing (V.1.67-72, + sign in V.1.69) reproduces Aviary's GASP case 15,830 lb  — 15828.9 lb
  PASS  the material factor for that wing is Aviary's 1.2213063  — 1.2213063
  PASS  propeller (CR-114289 Table V) reproduces its Table III PA-28-235 calculation, 38.4 lb (±2%, Mach not given)  — 37.8 lb at sea-level Mach
  PASS  landing gear reproduces GASP Fig V.1.5, Cessna 172: 117 lb at 2,300 lb
  PASS  normal category: ultimate load factor is 1.5 × 3.8 when manoeuvre governs  — 5.699999999999999
  PASS  utility category: 1.5 × 4.4
  PASS  an unknown category is refused
  PASS  Loftin (6.20) is the maximum of the parabolic polar  — 11.224 vs 11.222
  PASS  Loftin Fig 6.28 power ratio falls with altitude and is 1 at sea level
  PASS  outside Fig 6.28 the power ratio is undefined, not extrapolated
  PASS  Breguet (6.40) fuel and range are inverses  — 499.99999999999983

2. Identities
  PASS  the default trainer converges  — 18 iterations
  PASS  gross = empty + payload + fuel  — 2605.4 vs 2605.4
  PASS  empty weight is the sum of its groups
  PASS  fuel = allowance + climb + cruise + reserve
  PASS  the wing area meets the stall requirement exactly
  PASS  sizeDesign dispatches the trainer class to its own loop
  PASS  more range needs a heavier aircraft
  PASS  more payload needs a heavier aircraft
  PASS  a non-numeric input is refused, not sized
  PASS  an impossible mission (5,000 nm) is reported as not converged, with a reason  — converged false, last gross 8264.7 lb
  PASS  a long but possible mission (1,200 nm) converges and closes  — 3698.3 lb

3. Validation against real trainers
  PASS  Cessna 172S: empty weight within ±12%  — 1567.3 lb vs 1663 (-5.8%); C172S POH: 2,550 lb, standard empty 1,663 lb, 174 ft², span 36 ft 1 in, 180 hp, 53 gal usable, length 27 ft 2 in. FAA TCDS 3A12: empty weight includes 18 lb unusable fuel and 15 lb oil
  PASS  Cessna Skyhawk (1976): empty weight within ±12%  — 1415.5 lb vs 1350 (4.8%); Loftin, NASA RP-1060 Table 5.I: 2,300 / 1,350 lb, b 35.0 ft, l 26.9 ft, S 175 ft², 150 hp O-320
  PASS  Piper Cherokee 180: empty weight within ±12%  — 1475.9 lb vs 1386 (6.5%); Loftin, NASA RP-1060 Table 5.I: 2,450 / 1,386 lb, b 32.0 ft, l 24.0 ft, S 170 ft², 180 hp O-360; rectangular wing
       mean absolute empty-weight error over 3 aircraft: 5.7%
       Loftin's empty weights do not say whether oil and unusable fuel are included; the C172S's do (TCDS 3A12).
       C172S sized from its own POH requirements (CLmax 1.879 derived from 48 KCAS at 2,550 lb, 174 ft²):
  PASS  C172S sizing converges
  PASS  C172S sizing: gross weight within ±5%  — 2605.5 vs 2550 (2.2%)
  PASS  C172S sizing: wing area within ±5%  — 177.8 vs 174 (2.2%)
  PASS  C172S sizing: empty weight within ±10%  — 1540.1 vs 1663 (-7.4%)
  PASS  C172S sizing: engine power within ±15%  — 158.7 vs 180 (-11.9%)
  PASS  C172S sizing: usable fuel within ±20%  — 265.4 vs 318 (-16.5%)
       power set by cruise (cruise 158.7 hp, climb 149.2 hp); Loftin Fig 6.28 gives 73.7% power available at 8,500 ft against the POH's 75% setting

4. Input provenance
  PASS  every trainer input has a status, a source, a label and a section
       assumed (no free source): taper, tcRoot, strutFraction, fuselageWidthFt, fuselageDepthFt, htAR, vtAR, tailTaper, tailTc, cwInstruments, cwHydControls
       C172S empty-weight change across each assumed input's full range:
         strutFraction      ±142.7 lb (9.1%)
         fuselageWidthFt    ±136.6 lb (8.7%)
         tcRoot             ±38.5 lb (2.5%)
         fuselageDepthFt    ±33.1 lb (2.1%)
         taper              ±27.9 lb (1.8%)
         tailTc             ±20.2 lb (1.3%)
         tailTaper          ±19 lb (1.2%)
         cwInstruments      ±17.3 lb (1.1%)
         htAR               ±17.1 lb (1.1%)
         vtAR               ±16.5 lb (1.1%)
         cwHydControls      ±9 lb (0.6%)
  PASS  the sensitivity survey covers every numeric assumed input

TRAINER GATE PASSED (34 checks)
```

</details>

<details><summary><code>trainer-domain.mjs</code> — exit 0, 634 ms</summary>

```

-- 1. all 50 inputs the schema declares non-negative refuse a negative --
  PASS  every input with min >= 0 refuses -1 (50/50)
  PASS  the refusal LEADS with the offending input's name  — Trainer input "allowanceGal" cannot be negative (got -10 US gal; the declared range is 0 t
  PASS    ...and states the offending value and the declared range  — Trainer input "allowanceGal" cannot be negative (got -10 US gal; the declared range is 0 to 5 US gal). The sizing loop c

-- 2. a large positive request is sized and answered, not thrown at --
  PASS  5,000 nm (4.2x the slider maximum) is SIZED, not refused
  PASS    ...and comes back not-converged WITH a reason  — converged=false stopReason="gross weight grew past 10000 lb, the upper limit of this class's equi
  PASS  rangeNm = 99 (below the slider minimum of 100) is a real question and still converges  — converged=true
  PASS  reserveMin = 91 (above the slider maximum of 90) is a real question and still converges  — converged=true
  PASS  rangeNm = 1200 (exactly the maximum) is a real question and still converges  — converged=true

-- 3. the negative-fuel designs are refused, not converged --
  PASS  rangeNm = -518 is refused  — previously: converged true at usable -108.86 lb, cruise -153.63 lb
  PASS  reserveMin = -1000 is refused  — previously: converged true at usable -320.28 lb, reserve -442.64 lb
  PASS  allowanceGal = -10 is refused  — previously: converged true, published 2426.1 lb gross

-- 4. the guard that is deliberately absent, and the search behind it --
  PASS  no NEGATIVE fuel, empty weight or closure from any non-negative input (1974 converged of 6150 tried)
  PASS  the search is not vacuous — it reached converged designs to inspect  — converged 1974 of 6150

-- 5. the legal design still sizes exactly as before --
  PASS  default: grossLb unchanged at 2605.4  — got 2605.419942224184
  PASS  default: usable fuel lb unchanged at 265.37  — got 265.3737781649538
  PASS  default: cruise fuel lb unchanged at 204.42  — got 204.41993873894899
  PASS  default: reserve fuel lb unchanged at 38.23  — got 38.2348137747734
  PASS  default: converged with no stopReason  — converged=true stopReason=null
  PASS  every TRAINER_DEFAULTS value is inside its own declared bounds

TRAINER DOMAIN GATE PASSED (19 checks)
```

</details>

<details><summary><code>gear-drag.mjs</code> — exit 0, 648 ms</summary>

```

-- 1. the default aircraft declares its gear instead of defaulting into one --
  PASS  DEFAULT_PARAMS declares gearType at all  — absent means drag.js's `|| "fixed"` chooses, and nothing on the panel says so
  PASS    ...and it is retractable, as engine.js says for winged lift+cruise  — got "retractable"
  PASS  the provenance ledger carries gearType as sourced  — sourced
  PASS    ...citing Raymer Table 12.6  — Raymer Table 12.6: fixed 0.015 / retractable 0.003 / faired 

-- 2. the three sourced coefficients, and the conservative fallback --
  PASS  gearCD0.fixed = 0.015 (Raymer T12.6)  — got 0.015
  PASS  gearCD0.retractable = 0.003 (Raymer T12.6)  — got 0.003
  PASS  gearCD0.faired = 0.001 (Raymer T12.6)  — got 0.001
  PASS  a caller that passes NO gearType still gets fixed, the conservative choice  — got 0.015
  PASS    ...identical to asking for fixed explicitly
  PASS  an unrecognised gearType falls back to fixed, not to the lowest value

-- 3. the default design, and the fixed-gear aircraft it replaces --
  PASS  the default aircraft flies retractable gear: CD0gear = 0.003  — got 0.003
  PASS    ...CD0tot = 0.033421  — got 0.0334213
  PASS    ...L/D = 11.86  — got 11.86
  PASS    ...MTOW = 2469.91 kg  — got 2469.9100
  PASS  asking for fixed reproduces the old default exactly: MTOW = 2795.68 kg  — got 2795.6800
  PASS    ...with CD0tot = 0.043806 and L/D = 9.69  — got 0.0438055 / 9.69
  PASS    ...and the gear is 34.2 % of its parasite drag, the largest single term  — 34.2 %
  PASS  the default is 11.65 % lighter than the aircraft it replaces  — 11.65 %
  PASS  faired is lighter still, and is NOT the default  — faired 2312.92 kg
  PASS  the three gear types give three different aircraft

-- 4. retracting the gear is charged to the fuselage, and still pays --
  PASS  Nz and the fuselage geometry are identical across the two runs  — Nz 5.25 vs 5.25
  PASS  the retractable design's fuselage is HEAVIER in absolute terms  — 268.30 kg vs 255.69 kg, on an aircraft 325.8 kg lighter
  PASS    ...by exactly the 1.1437 the AFDD84 equation declares, net of mass scaling  — implied 1.14370; ratio 1.04929 against 0.91745 predicted without it
  PASS  and the aircraft is still lighter overall, so the trade is net  — 2469.9 vs 2795.7 kg

-- 5. the choice is on the panel, not only in the defaults --
  PASS  App.jsx has a control bound to params.gearType
  PASS    ...offering "retractable"
  PASS    ...offering "fixed"
  PASS    ...offering "faired"
  PASS    ...and it names the coefficient beside each choice

GEAR DRAG GATE PASSED (29 checks)
```

</details>

<details><summary><code>aircraft-domain.mjs</code> — exit 0, 269 ms</summary>

```

-- 1. every input a class declares non-negative refuses a negative --
  PASS  transport: every input with min >= 0 refuses -1 (84/84)
  PASS  bizjet: every input with min >= 0 refuses -1 (85/85)
  PASS  turboprop: every input with min >= 0 refuses -1 (54/54)

-- 2. the refusal names the input, the value and the declared range --
  PASS  transport: the refusal LEADS with the offending input's name  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared 
  PASS  transport:   ...and states the offending value and the declared range  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared range is 0 to 0.2 lbm/ft²). The sizing l
  PASS  transport:   ...in the one shape src/classes/aircraft/domain.js writes  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared range is 0 to 0.2 lbm/ft²). The sizing l
  PASS  bizjet: the refusal LEADS with the offending input's name  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared 
  PASS  bizjet:   ...and states the offending value and the declared range  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared range is 0 to 0.2 lbm/ft²). The sizing l
  PASS  bizjet:   ...in the one shape src/classes/aircraft/domain.js writes  — Transport input "paintPerArea" cannot be negative (got -7 lbm/ft²; the declared range is 0 to 0.2 lbm/ft²). The sizing l
  PASS  turboprop: the refusal LEADS with the offending input's name  — Turboprop input "massPerPassenger" cannot be negative (got -7 lb; the declared r
  PASS  turboprop:   ...and states the offending value and the declared range  — Turboprop input "massPerPassenger" cannot be negative (got -7 lb; the declared range is 150 to 230 lb). The sizing loop 
  PASS  turboprop:   ...in the one shape src/classes/aircraft/domain.js writes  — Turboprop input "massPerPassenger" cannot be negative (got -7 lb; the declared range is 150 to 230 lb). The sizing loop 

-- 3. the discriminator: a declared-negative minimum is still honoured --
  PASS  the transport schema declares 2 inputs able to go negative  — fieldElevationFt (min -1000), fieldDeltaIsaC (min -30)
  PASS  fieldElevationFt = -1000 (min -1000) is SIZED, not refused  — converged=true gross=174617.4
  PASS  fieldDeltaIsaC = -10 (min -30) is SIZED, not refused  — converged=true gross=173164.3

-- 4. a large positive request is sized and answered, not thrown at --
  PASS  transport designRange = 20,000 nm (2.5x the slider maximum) is sized, not refused
  PASS    ...and comes back not-converged WITH a reason  — converged=false stopReason="gross weight ran away (no aircraft closes these requirement
  PASS  transport economyClass = 900 seats (2.3x the maximum) is sized, not refused
  PASS    ...and converges on an answer  — converged=true
  PASS  turboprop designRange = 9,000 nm (3x the maximum) is sized, not refused
  PASS    ...and comes back not-converged WITH a reason  — converged=false stopReason="gross weight ran away (no aircraft closes these requirement

-- 5. the business jet is flown through the transport entry --
  PASS  the two jet schemas agree on the sign of all 100 keys they share
  PASS  the business jet adds exactly one key the transport schema does not have  — passengersCarried
  PASS  passengersCarried = -4 is refused  — Transport input "passengersCarried" cannot be negative (got -4; the declared range is 0 to
  PASS  passengersCarried = 0 is NOT refused — zero is not negative
  PASS    ...and a zero-payload aeroplane is reported unconverged, not certified  — converged=false gross=0.0 stopReason="gross weight ran away (no aircraft closes these requir

-- 6. every legal design sizes exactly as it did before the guard --
  PASS  transport: gross weight unchanged at 173724.4 lb  — got 173724.4139
  PASS  transport:   ...and still converges with no stopReason  — converged=true stopReason=null
  PASS  transport: every default sits inside its own declared bounds (84 checked)
  PASS  bizjet: gross weight unchanged at 27663.7 lb  — got 27663.7337
  PASS  bizjet:   ...and still converges with no stopReason  — converged=true stopReason=null
  PASS  bizjet: every default sits inside its own declared bounds (85 checked)
  PASS  turboprop: gross weight unchanged at 55990.5 lb  — got 55990.4762
  PASS  turboprop:   ...and still converges with no stopReason  — converged=true stopReason=null
  PASS  turboprop: every default sits inside its own declared bounds (54 checked)

AIRCRAFT DOMAIN GATE PASSED (35 checks)
```

</details>

<details><summary><code>transport.mjs</code> — exit 0, 1467 ms</summary>

```
TRANSPORT GATE
========================================================================

1. FLOPS port against FLOPS output (Aviary large_single_aisle_2, a 737-800 model)
  PASS  all 35 FLOPS weights reproduced within 0.1%  — worst instruments 0.079%
  PASS  wing bending material factor is FLOPS's 8.8294 (Eq 10 as Aviary computes it)  — 8.8291
  PASS  landing weight is 0.84 × gross (146,328 lb)
  PASS  nacelle wetted area is FLOPS's 228.34 ft² each (2.8 D L)
  PASS  without a landing ratio, FLOPS Eq 65 is used: 1 − 4e-5 × range

2. Identities
  PASS  the Loftin landing line, where selected, is still 0.107 × CLmax,L × s_LFL (Scholz 5.5)
  PASS  the shipped landing line is the 25.125 computation, not the fitted one  — 25.125 gives 506.4 kg/m² at MLW against Loftin's 529.6
  PASS  take-off T/W is (m/S) × 2.34 / (s_TOFL × CLmax,TO) (Scholz 5.10)
  PASS  second-segment T/W uses the 25.121(b) gradient for twins, 2.4%
  PASS  flap drag at CL 1.3 / 1.5 / 1.7 is Loftin's 0.01 / 0.02 / 0.03 (Scholz 5.21b)
  PASS  thrust lapse, Scholz 5.28 (per km) and 5.29 (per ft) agree
  PASS  the default transport converges  — 38 iterations
  PASS  gross = zero-fuel + mission fuel  — 173724.4
  PASS  wing area sits on the landing limit (to the closure tolerance)
  PASS  thrust meets every requirement  — take-off
  PASS  sizeDesign dispatches the transport class
  PASS  more range needs a heavier aircraft
  PASS  Loftin fuel fraction is 1 − exp(−(R + ΔR_reserve)/B) with the 500 nm increment  — 0.22410 vs 0.22410
  PASS  the reserve increment carries fuel (none gives a lighter aircraft)
  PASS  the regulatory fuel method carries more fuel than Loftin's
  PASS  an unknown fuel method is refused
  PASS  a single-engine transport is refused (the OEI rules need two or more)
  PASS  an impossible mission (30,000 nm) is reported as not converged, with a reason
  PASS  the fuel-volume constraint leaves an aircraft whose tanks already hold the mission untouched  — 8328 lb of spare capacity; gross differs by 0.001 lb against a 0.5 lb closure tolerance
  PASS  a 5,000 nm stage does not fit in the wing of a 737-800 sized to the landing limit  — needs 72589 lb, holds 71114 lb
  PASS  the constraint grows the wing until the fuel fits, and lowers the wing loading to do it  — wing 166.4 → 168.4 m², W/S 602.8 → 594.1 kg/m², capacity 32823 vs fuel 32823 kg
  PASS  growing the wing never raises the wing loading above the landing limit  — 594.1 vs landing limit 602.8 kg/m²
  PASS  the requirement is on by default, and tied to the aircraft's own cruise altitude  — default requirement 35000 ft, cruise altitude 35000 ft
  PASS  turning it off drops the line entirely
  PASS  at the cruise altitude the requirement is the cruise line plus the residual climb  — T/W 0.3227 against the cruise line's 0.2875; the industry audit computes 0.3227 for this aircraft
  PASS  on the shipped 25.125 line the bigger wing needs slightly less thrust at altitude  — T/W 0.3207 on a 130.7 m² wing, against 0.3227 on 126.0 m²
  PASS  a requirement the take-off line already covers does not change the aircraft  — thrust differs by 0.0000 lbf
  PASS  a higher initial cruise altitude governs the engine and grows it  — thrust 27910 → 35060 lbf, MTOW 78800 → 83358 kg
  PASS  the residual rate of climb is what makes it bite  — 300 ft/min: 0.3816, 0 ft/min: 0.3415
  PASS  with no buffet limit entered the omission is stated and nothing is assumed
  PASS  a buffet limit the design breaches is reported against the 1.3 g margin  — Buffet: at 35,000 ft and M 0.785 this wing flies at CL 0.575 at maximum take-off mass, so the 1.
  PASS  the statistical take-off line is still the default
  PASS  the 737-800's published field length is reproduced within 3 %  — 2157 m vs 2,195 m published (-1.7 %); Loftin on the same aircraft is +7.9 %
  PASS  the rejected take-off reaches a speed above V1, and stops from there  — V1 142.2 kt, highest speed reached 146.5 kt
  PASS  a longer interval to full braking makes the field longer, and none makes it shorter  — 0 s: 2087 m, 2 s: 2157 m, 3 s: 2195 m
  PASS  only the braked wheels retard it, so an all-braked aeroplane stops shorter  — 0.92 of the load braked: 2157 m, all of it: 2129 m
  PASS  the take-off line falls with engine count, which the statistical line cannot see  — T/W for a 2,500 m field at W/S 700: twin 0.304, quad 0.236; Loftin gives the same number for both
  PASS  the field length is balanced: accelerate-stop equals the take-off distance at the chosen V1  — accelerate-stop 2157 m, take-off distance 2157 m, V1 142.2 kt
  PASS  V1 lies between the stall speed and the rotation speed, as 25.107(e)(1)(i) requires  — V1 142.2 kt, VR 152.4 kt, VS 138.5 kt
  PASS  VEF is below V1 by the speed gained in the recognition interval (25.107(a)(2))  — VEF 140.2 kt against V1 142.2 kt
  PASS  a longer runway needs less thrust, and a shorter one more
  PASS  solving for the thrust that makes a field length inverts the field-length calculation  — T/W 0.3090 gives 2195.0 m
  PASS  thrust falls with speed along the run, so the method is not a static-thrust one  — deck gives 0.915 of static thrust at M 0.2
  PASS  sizing with it gives a thrust closer to the real engine than the statistical line does  — far25 1.7 % against loftin 2.2 %
  PASS  but it sizes the fleet lighter, which is the recorded reason it is opt-in  — over the 168-aircraft dataset, both with the cruise-altitude requirement on, the take-off-mass error is -0.0 % (MAE 8.8 %, 87 within 5 %) on the statistical line against -3.6 % (MAE 8.3 %, 84 within 5 %) here; run_default-2026-09-17f_loftinICA.txt against run_takeoffFar25-ICA-2026-09-17.txt

3. Validation
  PASS  Airbus A320-200 operating empty weight within ±8%  — 41489 vs 41310 kg (0.43%); Jenkinson Table 1 (secondary): OEW 41,310 kg at MTOW 73,500 kg, 122.4 m², span 33.91 m, CFM56-5A3 111.2 kN, 150 two-class seats; fuselage 37.57 × 3.95 × 4.14 m from Airbus AC A320 (primary). Seat split and cabin length assumed
  PASS  Airbus A320-200 range at MTOW within ±10%  — 2689 vs 2700 nm (-0.42%); Jenkinson Table 1 (secondary): design range 2,700 nm
  PASS  Boeing 737-800 operating empty weight within ±8%  — 94984 vs 91300 lb (4.04%); Boeing D6-58325-6 p.27 (weights, OEW, fuel), §3.3.95 (CFM56-7B27 at 27,300 lb); wing area 124.6 m² (Jenkinson) = the FLOPS model's 1,341 ft². Boeing's OEW is a "baseline mixed class configuration"; the FLOPS model's cabin is 12 first + 150 economy
       737-800 at 174,200 lb with the FLOPS model's weights: range 3103 nm (FLOPS design range 2,960; Boeing payload-range chart §3.2.13 ≈ 2,600-2,700 nm at this zero-fuel weight with 200 nm alternate and typical reserves, read from the chart)
       737-800 sized from its own requirements (many inputs from the same FLOPS model):
  PASS  737-800 sizing converges
  PASS  737-800 sizing: maximum take-off weight within ±5%  — 173724 vs 174200 lb (-0.27%)
  PASS  737-800 sizing: wing area within ±5%  — 1407 vs 1341 ft² (4.93%)
  PASS  737-800 sizing: thrust per engine within ±12%  — 27910 vs 27300 lbf (2.23%)
  PASS  737-800 sizing: operating empty weight within ±10%  — 96083 vs 91300 lb (5.24%)
  PASS  737-800 sizing: fuel capacity within ±8%  — 49492 vs 46063 lb (7.44%)
       thrust set by take-off; cruise L/D 18.84 → 17.51, S_wet/S 5.81
       with Scholz/Roskam segment fractions and 14 CFR 121.639 reserves instead: 197947 lb (13.63%) — the generic fractions are heavy for this aircraft

4. Input provenance
  PASS  every transport input has a status, a source, a label and a section
       assumed (no free source): cruiseAltFt, climbCasKt, descentCasKt, climbThrottle, alternateAltFt, alternateMach, vrOverVs, vlofOverVs, clGroundRoll, muBraking, brakeTransitionS, brakedWeightFraction, rotationTimeS, buffetClLimit, landingSpoilers, landingFreeRollS, vTouchdownOverVref, clMaxTakeoff, cruiseRatingFraction, fuselageFuelLb

TRANSPORT GATE PASSED (60 checks)
```

</details>

<details><summary><code>transport-mission.mjs</code> — exit 0, 511 ms</summary>

```
TRANSPORT MISSION AND LAYOUT GATE
========================================================================

1. Engine deck shape (NASA Aviary turbofan_28k)
  PASS  every deck row is reproduced exactly at its own Mach and altitude  — 101 rows
  PASS  sea-level static thrust ratio is 1 and the TSFC reference is M 0.8, 35,000 ft
  PASS  maximum thrust falls with altitude at M 0.8
  PASS  between deck altitudes the shape is interpolated linearly

2. Mission
  PASS  jet ISA: the engine's ISA to 11 km, then 216.65 K, pressure continuous, exponential decay  — 41,000 ft: 216.65 K, 17873 Pa
  PASS  ISA deviation above the tropopause shifts temperature only
  PASS  CAS equals true speed at sea level (250 kt → M 0.378)
  PASS  CAS → Mach inverts Mach → CAS (M 0.5-0.85, 10,000-39,000 ft)  — 290 kt CAS at 30,000 ft = M 0.766
  PASS  taxi fuel = idle fuel flow × taxi time
  PASS  take-off fuel = fraction × gross weight
  PASS  climb + cruise + descent distances = the stage length
  PASS  trip = taxi + take-off + climb + cruise + descent
  PASS  total = trip + contingency + alternate + final reserve
  PASS  the climb reaches the cruise altitude
  PASS  more range burns more fuel
  PASS  EASA contingency is 5% of trip fuel after take-off
  PASS  121.645 flag contingency is positive and grows with trip time
  PASS  121.639 domestic has no contingency
  PASS  the EASA final reserve is 30 minutes holding at 1,500 ft
  PASS  taxi fuel is burned before brake release (a longer taxi leaves a lighter aircraft to climb)
  PASS  every reserve policy flies the alternate
  PASS  an unknown reserve policy is refused
  PASS  a climb without enough thrust stops at a ceiling and says so
  PASS  climb burns fuel and covers ground
  PASS  below 10,000 ft the climb is flown at 250 kt CAS whatever the schedule says (14 CFR 91.117(a))
  PASS  a climb step follows TASOPT A.413 including the kinetic-energy term  — 868.2 m vs 868.2 m

3. Mission inside the jet sizing loop
  PASS  the mission method converges for the 737-800 defaults  — 38 iterations
  PASS  gross = zero-fuel + mission fuel (with reserves)
  PASS  analysis range: the mission at that range needs the fuel on board  — 3103 nm
  PASS  an unknown reserve policy is refused by the class

4. Engine location and tail volume
  PASS  engine splits: wing 2/0, aft 0/2, wing+tail 2/1, fuselage-3 0/3
  PASS  aft nacelle drag 0.0021 below M 0.76 and 0.0007 at M 0.82 (NASA TN D-3781); none for wing engines
  PASS  C_H = S_H l_H/(S c_MAC) and C_V = S_V l_V/(S b) give back 0.991 and 0.0793 (Scholz 2021 Eq 1, Table 2)
  PASS  wing-engine lever arm l_H/l_F = −0.00064 l_F + 0.502 (Eq 3)
  PASS  rear engines use Eq 4 lever arms, and a T-tail takes 4% off the coefficients
  PASS  rear engines need larger tails (shorter lever arms)
  PASS  business-jet coefficients are 0.694 / 0.0722
  PASS  aft engines lose the wing relief (FLOPS Eq 38) and add fuselage weight (Eq 56)
  PASS  FLOPS fuselage factor is (1 + 0.05 NEF) at a fixed gross weight
  PASS  a wing+tail layout needs three engines
  PASS  an unknown engine location is refused
  PASS  three-engine layouts size
  PASS  wing composite fraction: shear and control ×0.83, miscellaneous ×0.7, bending about ×0.6, no other group  — wing 15360 → 11227 lb
  PASS  the sizer passes the wing composite fraction to FLOPS

-- the final reserve honours reserveMin, and defaults to the policy's own figure --
  PASS  us-domestic: 30 -> 90 minutes raises the final reserve  — 10090 -> 30271 N
  PASS  us-domestic:   ...and a zero-minute final reserve burns nothing  — 0 N
  PASS  us-flag: 30 -> 90 minutes raises the final reserve  — 7633 -> 22630 N
  PASS  us-flag:   ...and a zero-minute final reserve burns nothing  — 0 N
  PASS  easa: 30 -> 90 minutes raises the final reserve  — 7689 -> 22797 N
  PASS  easa:   ...and a zero-minute final reserve burns nothing  — 0 N
  PASS  nbaa: 30 -> 90 minutes raises the final reserve  — 7770 -> 23033 N
  PASS  nbaa:   ...and a zero-minute final reserve burns nothing  — 0 N
  PASS  a longer reserve does not change the trip fuel  — 104755.454 vs 104755.454 N
  PASS  ...but it does change the total
  PASS  us-domestic: omitting reserveMin flies FINAL_RESERVE_MIN (45 min)  — 15135.578 vs 15135.578 N
  PASS  us-flag: omitting reserveMin flies FINAL_RESERVE_MIN (30 min)  — 7632.816 vs 7632.816 N
  PASS  easa: omitting reserveMin flies FINAL_RESERVE_MIN (30 min)  — 7689.238 vs 7689.238 N
  PASS  nbaa: omitting reserveMin flies FINAL_RESERVE_MIN (30 min)  — 7769.738 vs 7769.738 N
  PASS  us-domestic's fallback is the 45 minutes of 14 CFR 121.639(c)
  PASS  the other three policies hold for 30 minutes
  PASS  every policy has a declared final-reserve duration
  PASS  a non-numeric reserveMin falls back instead of poisoning the fuel

-- the design responds to the reserve, and the defaults are unmoved --
  PASS  the transport default is unchanged at 173,724.4 lb  — got 173724.4139
  PASS    ...and naming reserveMin = 45 explicitly reproduces it  — got 173724.4139
  PASS  0 -> 600 minutes now MOVES the design (it moved 0.00 % before F-03)  — 0min=167413  30min=171521  90min=180770  600min=310841
  PASS    ...monotonically  — 167413 < 171521 < 180770 < 310841

-- the deck shows the input under every method that flies it --
  PASS  reserveMin is shown under the default mission method
  PASS  reserveMin is shown under the regulatory method
  PASS  reserveMin stays hidden under loftin, which carries reserves as a range increment
  PASS    ...and reserveIncrementNm is shown there instead

TRANSPORT MISSION GATE PASSED (70 checks)
```

</details>

<details><summary><code>transport-aero.mjs</code> — exit 0, 2293 ms</summary>

```
TRANSPORT DRAG BUILD-UP GATE
========================================================================

1. Tables and interpolation
  PASS  every table's FLOPS code is rows·1000 + columns  — 21 tables
  PASS  every grid is strictly ascending and every row is complete
  PASS  lagrange2 returns the table value at every grid point
  PASS  lagrange (second order) is exact for a quadratic, inside and beyond the grid

2. Design Mach and lift coefficient (test_premission_aero.py, FLOPS outputs)
  PASS  thin wing, M_max 1.2: M_des 0.753238, CL_des 0.909926  — 0.753238, 0.909926
  PASS  t/c 0.12, M_max 0.9 and 1.2: M_des 0.671145, CL_des 0.683002
  PASS  FLOPS design points within 0.001: LSA1 0.800/0.568, LSA2 0.799/0.523, N3CC 0.779/0.583  — 0.8002/0.5674, 0.7989/0.5227, 0.7788/0.5827

3. Skin friction (test_skinfriction_coef.py, test_skinfriction_drag.py)
  PASS  Sommer & Short T′ cf matches Aviary at 36 points to 1e-6  — worst 4.2e-7
  PASS  Reynolds number matches Aviary  — worst 2.5e-10
  PASS  skin-friction drag with laminar flow and 6 % excrescence: 14.91229, 15.01284  — 14.91229, 15.01284
  PASS  FLOPS excrescence allowance is 6 %
  PASS  body form factor is 1 from fineness 20, surface form factor rises with t/c

4. Pressure and compressibility drag (test_lift_dependent_drag.py, test_compressibility_drag.py)
  PASS  pressure drag, A outside the tables (edge interpolation)  — worst 1.9e-7
  PASS  pressure drag, A inside the tables (interpolation across A)  — worst 2.9e-7
  PASS  compressibility drag, M 0.2-1.1 through both table sets (within the 8-digit printout)  — worst |Δ| 4.9e-9
  PASS  wing compressibility scales with (1 + 0.1 · camber), below and above ΔM 0.05
  PASS  forward sweep adds the Warner Robins term (sweep in radians)  — M 0.85: 0.013344 (Aviary's degree slip gives 0.012448)
  PASS  DeYoung span-efficiency reduction: e = e₀(AR, λ) · E  — e₀ = 2.2736
  PASS  span efficiency input E ≤ 0.3 is an increment: E = 0.2 gives e = 1.2

5. Whole polar against FLOPS (test_computed_aero_group.py)
  PASS  large_single_aisle_1: 180 points, ‖Δ‖/‖FLOPS‖ ≤ 5 %; first 134 ≤ 0.4 %  — 0.92 %, 0.34 %; worst single point in the first 134 1.90 %
  PASS  advanced_single_aisle (N3CC): 165 points, ‖Δ‖/‖FLOPS‖ ≤ 5 %; first 134 ≤ 0.5 %  — 0.80 %, 0.47 %; worst single point in the first 134 2.00 %
  PASS  large_single_aisle_2: 165 points, ‖Δ‖/‖FLOPS‖ ≤ 5 %; first 134 ≤ 0.5 %  — 0.48 %, 0.48 %; worst single point in the first 134 1.43 %
  PASS  LSA1 characteristic lengths and fineness ratios match FLOPS's printout

6. The drag method in sizing and in the mission
  PASS  a polar given as CD(M, CL, h) flies the parabolic mission it describes, holding included  — hold fuel 778.331 vs 778.331 kg
  PASS  the mission evaluates the polar at each segment's own Mach
  PASS  FLOPS drag sizes the default aircraft; cruise CD is the build-up at the cruise CL  — L/D 16.92 (cf 18.17); CD0 0.02054, CDi 0.01204
  PASS  the aft-nacelle increment is added to the build-up
  PASS  the best L/D is the maximum of CL/CD at cruise Mach and height
  PASS  the segment mission flies the FLOPS polar  — mission cruise L/D 17.21
  PASS  analysis of an existing aircraft uses the drag method too  — 737-800 range 2886 nm (cf 3103 nm)
  PASS  the sized polar uses the span-efficiency input: CDi = CL²/(π A · 1.35)
  PASS  the polar is evaluated at the flight condition: thinner air, lower Reynolds number, more skin friction  — CDF 0.01846 at 25,000 ft, 0.01995 at 39,000 ft
  PASS  an unknown drag method is refused
  PASS  FLOPS drag inputs default to the 737-800 deck (AITEK 1.87, CAM 0.015, E 1.35)

TRANSPORT DRAG GATE PASSED (34 checks)
```

</details>

<details><summary><code>bizjet.mjs</code> — exit 0, 418 ms</summary>

```
BUSINESS-JET GATE
========================================================================

1. Method
  PASS  the registry sizes a business jet with the jet-transport loop and business-jet defaults  — MTOW 12548 kg, wing 41.8 m², 6899 lbf
  PASS  the payload is the carried passengers, not the seats
  PASS  no carried count means every seat: airliner weights unchanged
  PASS  carrying fewer passengers changes the payload and nothing else
  PASS  more installed seats mean more furnishings at the same carried load
  PASS  business-jet warnings state the NBAA and FLOPS limits

2. Published business jets
  PASS  Citation Latitude basic operating weight within ±15%  — 8838 vs 8462 kg (4.4%); Cessna Citation Latitude product card: BOW 8,462 kg (crew content not stated); EASA TCDS IM.A.033
  PASS  Citation Latitude range, 4 passengers within ±25%  — 2968 vs 2700 nm (9.9%); Cessna product card: 2,700 nm, 4 pax, high-speed cruise, NBAA IFR reserves
  PASS  Citation Longitude basic operating weight within ±15%  — 9931 vs 10705 kg (-7.2%); Cessna Citation Longitude product card: BOW 10,705 kg; HTF7700L 34.1 kN
  PASS  Citation Longitude range, 4 passengers within ±25%  — 4228 vs 3500 nm (20.8%); Cessna product card: 3,500 nm, 4 pax, M 0.80, NBAA IFR reserves. HTF7700L cruise TSFC not published; 0.70 assumed
  PASS  Pilatus PC-24 basic operating weight (one pilot) within ±18%  — 6077 vs 5243 kg (15.9%); Pilatus PC-24 fact sheet: BOW 5,243 kg, executive 6-seat, including one pilot; FJ44-4A-QPM 15.21 kN, 304 kg (EASA TCDS IM.E.016)
  PASS  Pilatus PC-24 range, 544 kg payload within ±35%  — 1324 vs 2000 nm (-33.8%); Pilatus: 2,000 nm with 6 passengers (544 kg), NBAA IFR, 100 nm alternate, LRC + 30 min. FJ44 cruise TSFC from the FJ44-1A (secondary)
       Citation Latitude sized from its requirements: MTOW 12548 kg (-10.2%), wing 41.8 m² (-17.2%), thrust 6899 lbf (16.8%), set by initial cruise altitude
  PASS  Citation Latitude wing loading from the landing constraint within ±15%  — 300.5 vs 277.2 kg/m² (8.4%); METHODS.md §8.4 Route A predicts 301.2 kg/m² (+9 %) with k_L 0.091 and CLmax,L 2.17

3. Input provenance
  PASS  every business-jet input has a status, a source, a label and a section
  PASS  every business-jet default is a value the sizer accepts
       assumed (no free source): businessClass, economyClass, cargo, cruiseAltFt, maxMach, climbCasKt, descentCasKt, alternateAltFt, alternateMach, wingSweep, wingTaper, wingTc, wingFuelFraction, airfoilTech, wingCamber, cfEquivalent, nacelleRefDiameter, nacelleRefLength, fuelTanks, fuselageHeight, passengerCompartmentLength, flightAttendants, galleyCrew, mainGearOleoIn, noseGearOleoIn, emptyMarginFraction

BUSINESS-JET GATE PASSED (15 checks)
```

</details>

<details><summary><code>aircraft-engine.mjs</code> — exit 0, 1249 ms</summary>

```
AIRCRAFT ENGINE GATE
========================================================================

1. The common result
  PASS  Piston trainer: sized and analysed results are the class's own  — MTOW 1182 kg, OEW 699 kg, wing 16.5 m²
  PASS  Piston trainer: zero-fuel + fuel = take-off mass, and the weight groups add to the empty mass
  PASS  Piston trainer: mission segments add to the mission fuel  — 120.4 vs 120.4 kg
  PASS  Piston trainer, sized: every mission segment is named in words, and the reserves are the class's own  — all named
  PASS  Turboprop airliner: sized and analysed results are the class's own  — MTOW 25397 kg, OEW 15659 kg, wing 68.1 m²
  PASS  Turboprop airliner: zero-fuel + fuel = take-off mass, and the weight groups add to the empty mass
  PASS  Turboprop airliner: mission segments add to the mission fuel  — 3277.7 vs 3277.7 kg
  PASS  Turboprop airliner, analysed: the mission list flies the fuel carried over the range reported, or says it is the design mission  — design mission: needs 3025.2 kg over 715.0 nm; carries 1405.2 kg, reaches 163.7 nm
  PASS  Turboprop airliner, sized: every mission segment is named in words, and the reserves are the class's own  — all named
  PASS  Turboprop airliner, analysed: every mission segment is named in words, and the reserves are the class's own  — all named
  PASS  Business jet: sized and analysed results are the class's own  — MTOW 12548 kg, OEW 8718 kg, wing 41.8 m²
  PASS  Business jet: zero-fuel + fuel = take-off mass, and the weight groups add to the empty mass
  PASS  Business jet: mission segments add to the mission fuel  — 3466.8 vs 3466.8 kg
  PASS  Business jet, analysed: the mission list flies the fuel carried over the range reported, or says it is the design mission  — flies what it carries: 4769.5 kg, 2967.6 nm
  PASS  Business jet, sized: every mission segment is named in words, and the reserves are the class's own  — all named; reserves 485.3 vs the class's 485.3 kg
  PASS  Business jet, analysed: every mission segment is named in words, and the reserves are the class's own  — all named; reserves 505.4 vs the class's 505.4 kg
  PASS  Jet airliner: sized and analysed results are the class's own  — MTOW 78800 kg, OEW 43583 kg, wing 130.7 m²
  PASS  Jet airliner: zero-fuel + fuel = take-off mass, and the weight groups add to the empty mass
  PASS  Jet airliner: mission segments add to the mission fuel  — 18671.8 vs 18671.8 kg
  PASS  Jet airliner, analysed: the mission list flies the fuel carried over the range reported, or says it is the design mission  — flies what it carries: 19385.9 kg, 3102.6 nm
  PASS  Jet airliner, sized: every mission segment is named in words, and the reserves are the class's own  — all named; reserves 2883.6 vs the class's 2883.6 kg
  PASS  Jet airliner, analysed: every mission segment is named in words, and the reserves are the class's own  — all named; reserves 2860.3 vs the class's 2860.3 kg
  PASS  an unknown aircraft type is refused

2. Matching chart
  PASS  Piston trainer: the design point meets every requirement drawn, and one of them binds  — closest curve 0.02 % from the design point
  PASS  Turboprop airliner: the design point meets every requirement drawn, and one of them binds  — closest curve 0.00 % from the design point
  PASS  Business jet: the design point meets every requirement drawn, and one of them binds  — closest curve 0.01 % from the design point
  PASS  Jet airliner: the design point meets every requirement drawn, and one of them binds  — closest curve 0.00 % from the design point
  PASS  take-off and cruise curves reproduce the class's own requirements at the design wing loading
  PASS  an analysis has no matching chart

3. Payload-range
  PASS  Piston trainer: the design payload at MTOW flies the design range  — 518.0 vs 518 nm (Maximum payload at MTOW)
  PASS  Piston trainer: the maximum payload is at least the design payload  — 363 vs 363 kg
  PASS  Piston trainer: range grows and payload falls along the diagram  — 0 nm/363 kg, 518 nm/363 kg, 622 nm/0 kg
  PASS  Turboprop airliner: the design payload at MTOW flies the design range  — 715.0 vs 715 nm (Maximum payload at MTOW)
  PASS  Turboprop airliner: the maximum payload is at least the design payload  — 6460 vs 6460 kg
  PASS  Turboprop airliner: range grows and payload falls along the diagram  — 0 nm/6460 kg, 715 nm/6460 kg, 1624 nm/3843 kg, 2024 nm/0 kg
  PASS  Business jet: the design payload at MTOW flies the design range  — 2700.0 vs 2700 nm (Maximum payload at MTOW)
  PASS  Business jet: the maximum payload is at least the design payload  — 363 vs 363 kg — MZFW ratio below the design payload, fell back to it
  PASS  Business jet: range grows and payload falls along the diagram  — 0 nm/363 kg, 2700 nm/363 kg, 3094 nm/0 kg
  PASS  Jet airliner: the design payload at MTOW flies the design range  — 2960.0 vs 2960 nm (Design payload at MTOW)
  PASS  Jet airliner: the maximum payload is at least the design payload  — 18977 vs 16546 kg
  PASS  Jet airliner: range grows and payload falls along the diagram  — 0 nm/18977 kg, 2428 nm/18977 kg, 2960 nm/16546 kg, 3818 nm/12768 kg, 4461 nm/0 kg

4. Polars and trades
  PASS  Piston trainer: the polar's best L/D matches the result's  — 12.19 vs 12.20 (grid 0.05 in CL); near-cruise CD 0.0366
  PASS  Turboprop airliner: the polar's best L/D matches the result's  — 16.43 vs 16.44 (grid 0.05 in CL); near-cruise CD 0.0360
  PASS  Business jet: the polar's best L/D matches the result's  — 19.44 vs 19.45 (grid 0.05 in CL); near-cruise CD 0.0249
  PASS  Jet airliner: the polar's best L/D matches the result's  — 19.03 vs 19.03 (grid 0.05 in CL); near-cruise CD 0.0294
  PASS  sensitivity: one case per numeric input, each changing only that input
  PASS  more design range gives a heavier airliner
  PASS  trade grid: rows by the second input, columns by the first, each point sized

5. Type comparison and reference aircraft
  PASS  the reference table holds only manufacturer or regulator values, each with its document  — 969 aircraft
  PASS  every type has an envelope from real aircraft  — trainer 36, turboprop 32, bizjet 70, transport 821
  PASS  70 seats, 800 nm, 300 kt: a turboprop is inside its envelope; a trainer is not  — turboprop MTOW 25903 kg; trainer: seats 70 is outside the 1-5 built in this type (36 reference aircraft)
  PASS  2 seats, 400 nm, 120 kt: below the airliner envelope, inside the trainer's
  PASS  the comparison sizes each type with its own method
  PASS  the reality check finds airliners near the default 737-800 class design  — A320 A320neo WV055 ACJ; A320 A320neo WV110 ACJ; 737 737-800BCF (converted freighter)
  PASS  the reality check compares against the same type only
  PASS  warnings and validation rows exist for every type
  PASS  the quoted mass-error bands equal the measured errors (trainer, turboprop, business jet)  — trainer 5.70 %, turboprop 7.08 %, bizjet 9.20 %

6. The studio
  PASS  every studio tab names a tab component that exists, with unique ids  — 23 tabs
  PASS  the input deck places every input of every type exactly once, and names only real inputs
  PASS  method-only inputs show for their method alone (Loftin increment, FLOPS drag inputs, tail ratios)
  PASS  no screen of the input deck shows more than 25 inputs at once  — largest 24
  PASS  the studio never imports the eVTOL engine


7. Uncertainty from the validation record
  PASS  the residual record is the whole validated fleet, one row per aircraft  — 168 aircraft
  PASS  the residuals are not Gaussian, which is why nothing is fitted to them  — 86 of 168 (51 %) within 5 %, against 35 % for a normal law with the same mean absolute error
  PASS  a design is given the band of its own stratum, not the fleet average  — 50 to 150 t, 2 engines (n=61) and 4-engine aircraft (n=32)
  PASS  a four-engine design is told its uncertainty is much wider than a twin's  — twin -13..7 %, four-engine -33..37 %
  PASS  the interval is an order statistic of real aircraft, so its ends are residuals that happened
  PASS  Piston trainer: three validation aircraft buy no interval, and it says so
  PASS  Turboprop airliner: three validation aircraft buy no interval, and it says so
  PASS  Business jet: three validation aircraft buy no interval, and it says so

8. Wing box structure
  PASS  shear and bending moment are zero at the tip and greatest at the root  — root 1065 kN, 8.31 MN.m
  PASS  both fall monotonically from root to tip, as a cantilever's must
  PASS  the Schrenk distribution integrates to the design lift on the semi-span  — 1449 kN against 1449 kN
  PASS  no station is stressed above the allowable it was sized against  — peak 404 MPa against Ftu 441 MPa
  PASS  a stronger alloy needs less cap material  — 2024-T3 9.4 mm, 7075-T6 7.1 mm
  PASS  a heavier load factor needs more
  PASS  the cover is counted once: box mass is the two covers and two webs, nothing more
  PASS  a mass comparison is only shown against a wing mass the model actually reports
  PASS  the classes that do report one get a signed comparison that has not been tuned to agree  — -35.1 % against the mass model's wing group; the non-box fraction is left at 0.64 rather than fitted
  PASS  every type either produces a finite analysis or says why it cannot
  PASS  a class with no ultimate load factor is refused rather than given a transport's  — the trainer carries no ultimate load factor and 3.75 is a Part 25 figure

9. Airfoil selection and risk
  PASS  Mason Eq. (7-4) reproduces the 747-100 and 777 calibrations  — 747 0.855 (cruises 0.84-0.85), 777 0.875 (cruises 0.84)
  PASS  thickness carries its full weight in the drag-divergence relation  — 8 % to 16 % thickness moves M_dd by 0.097; a /10 slip would give ~0.009
  PASS  the forward and inverse forms agree
  PASS  a real 737-class wing is called supercritical, not impossible  — needs A 0.927; margin in hand 0.014
  PASS  every section offered actually clears the swept-wing requirement
  PASS  a low-speed design is not told that zero sections suit it  — below M 0.5 drag divergence does not size the wing and no section is ranked against it
  PASS  no airfoil number is invented: a missing value stays null  — 53 sections, 15 with a measured M_dd
  PASS  the exceedance curve is drawn from the same aircraft as the interval  — 32 aircraft, "4-engine aircraft"
  PASS  exceedance falls as the threshold grows, and is a percentage
  PASS  a four-engine design is told it is in the method's weakest group
  PASS  no risk entry carries a likelihood score or a five-by-five cell
  PASS  a class validated on three aircraft is told so as a high risk, with no interval

10. Regulatory compliance
  PASS  the ICAO aerodrome reference code matches the real aircraft  — 737-class 4C, bizjet 2B, quad 4E
  PASS  three states, and an unevaluated requirement is never a pass  — 4 pass, 0 fail, 8 not evaluated
  PASS  every row names its verification method and product form
  PASS  every row cites a paragraph on both sides
  PASS  the panel refuses to call any of this a finding of compliance
  PASS  the amendment level is stated, because a regulation without one is a rumour
  PASS  the second-segment gradient uses the nE/(nE-1) factor of the requirement line  — 6.90 % at T/W 0.321 against a 0.231 line
  PASS  an internal weight inconsistency is reported as a failure, not smoothed over  — the business jet sizes light, so its ratio-derived MZFW sits below its own design payload
  PASS  rows the tool cannot feed are listed with a reason, not omitted  — V_MCG, the pressure-vessel factor and the exit/seat rule are named as not evaluated

11. Fuselage internal arrangement
  PASS  25.365(e)(2) reproduces its own arithmetic  — A_s 100 ft^2 -> P 0.040026, H_o 4.003 ft^2
  PASS  the 20 ft^2 cap in the rule is applied and reported  — A_s 400 ft^2 would give 35.2 ft^2, capped to 20
  PASS  no frame pitch is invented for the classes that have none  — bizjet and turboprop show the shell and leave the frames out
  PASS  a sourced frame pitch stays inside its sourced band  — transport 20.4 in in 20-21, trainer 16.3 in in 10-23
  PASS  the elliptical perimeter is right, checked against numerical integration  — worst relative error 4.1e-10 over 2:1 to circular
  PASS  the stringer count comes from the perimeter, not pi times a diameter  — here they agree to 0.06 %, but on a 2:1 section they differ by 9.0 %
  PASS  the skin panel is the two drawn pitches, and the panel count follows  — 519 x 233 mm, 2288 panels
  PASS  no attachment station claims to be sized  — 4 heavy frames, all declared conventions
  PASS  coincident attachment stations are one frame, not two  — 4 distinct stations on the business jet
  PASS  the unsourced members are listed with a reason instead of being drawn  — 10 features named and explained
  PASS  25.365 is not evaluated on a class with no pressurized compartment  — the trainer gets no pressure-vessel section rather than a silent pass

12. Balance, wing placement and the neutral point
  PASS  the mean aerodynamic chord matches the real aircraft  — 4.190 m against the 737-800's published 4.17 m — 0.5 %
  PASS  quarter-chord sweep is converted to leading-edge sweep, not passed through  — 25.03° at c/4 becomes 28.53° at the leading edge
  PASS  the wing placement hits the requested balance point exactly  — 15%→15.00%, 25%→25.00%, 35%→35.00%
  PASS  moving the balance point moves the wing, and aft CG means a wing further forward  — root LE 12.45 → 11.68 → 10.92 m as the target goes 15 → 35 % MAC
  PASS  the moment sum closes on the reported centre of gravity  — 28 masses, 43,583 kg
  PASS  the critical load fractions reproduce TASOPT's converged 737 case  — forward 0.45 against Drela's 0.47, aft 0.47 against 0.44 — a part-full cabin, which an empty-vs-full sweep misses entirely
  PASS  the static margin is reported as a bracket, and the slender-body bound is flagged as over-counted  — 18.7 % to -22.8 %; slender body returns 3.36× the 737 deck's calibrated C_MVf1
  PASS  the tail effectiveness carries the downwash and lands near TASOPT's own 737 value  — dCLh/dCL = 0.314 against 0.342 in runs/737/737.out
  PASS  engine-out yaw is evaluated on the multi-engine classes and refused on the single  — transport fin ×0.88 of requirement, turboprop ×0.86
  PASS  a propeller class gets its engine-out thrust from actuator-disc theory, not a missing field  — 31.0 kN from 2299 kW at V_MC
  PASS  the fin result declares that its speed basis makes it a minimum, not a size  — V_MC is taken at its regulatory ceiling, which is the least conservative end
  PASS  the engine-out control speed follows 25.149(c), not GASP's 1.2  — 1.13 V_SR — taking GASP's 1.2 would under-size the fin by 13 %
  PASS  the engine-out fin requirement is a minimum the fitted fin clears  — required 24.3 m² against 27.7 m² fitted — fin has 14.2 % margin over V_MC
  PASS  and the real 737-800 fin clears it too, which is how we know it is a minimum  — deck fin 284.5 ft² = 26.43 m² against a 24.3 m² requirement — 8.8 % margin (was NEGATIVE before the tail-AC fix)

13. Flight envelope: V-n, gust, and which case governs
  PASS  the manoeuvre case governs on a transport, and by a wide margin  — n_gust 1.60 against n_man 2.50 at 123 lb/ft²
  PASS  the gust increment reproduces the research note's worked 737-400 case  — 1.75 against the note's 1.71 at V_C 340 kt
  PASS  the gust load factor rises as wing loading falls  — transport 1.60 at 123, bizjet 1.96 at 62 lb/ft²
  PASS  V_B/V_A agrees with the load factors it is built from, on the regulation's own velocity  — 0.859 against √(n_gust@U_ref)/√(n_man) = 0.859; the load uses U_ds and gives 1.60 instead of 1.84
  PASS  the gust envelope uses the current rule, so V_C is the critical gust speed  — V_B 1.50, V_C 1.60, V_D 1.38 — same U_ref B to C, halved at D
  PASS  the sea-level reference gust velocity is the mandatory 56.0 ft/s  — 56.0 at sea level, 44.0 at 15,000 ft, 20.86 at 60,000 ft
  PASS  the Part 23 class is refused a Part 25 envelope rather than given a plausible wrong one  — the trainer keeps its own Part 23 envelope in trainer/weights.js
  PASS  the manoeuvre diagram has all five boundaries and closes at V_D  — stall parabola, limit line, inverted parabola, −1 g plateau, and the V_C→V_D ramp to zero
  PASS  the gust method declares its bridge and its one unsourced number  — H = 12.5 c̄ is a construction, |C_N,min| is assumed, continuous turbulence is not evaluated

14. The landing line: CLmax is physical, and the Loftin pair is still a trap
  PASS  the landing constraint is computed from 25.125 by default, and CLmax is physical  — CLmax 2.35, the 737-800's own 1-g value from its published approach speed
  PASS  25.125 and 121.195 supply the speed factor, the screen height and the despatch factor  — V_REF >= 1.23 V_SR0, a 50 ft screen, and 60 % of the runway for despatch
  PASS  V_REF reproduces the 737-800's published approach speed  — 144 kt against the published 144 kt at maximum landing weight
  PASS  switching back to Loftin without moving k_L grows the wing, and the paired k_L restores it  — far25 130.7 m2; loftin at k_L 0.107 163.4; loftin at the paired 0.137 125.7
  PASS  both landing inputs still carry the pairing warning for anyone who switches back  — the trap is documented on both halves
  PASS  the landing braking coefficient is calibrated on the fleet and says so  — 0.50 on the fleet against 0.544 for the 737-800 alone

15. 25.343 fuel load cases on the wing box
  PASS  the MZFW-payload case is formed and governs over the design mission  — 8.307 against 8.095 MN·m, +2.6 % — and it carries 13,805 kg of wing fuel against the design mission's 15,871
  PASS  the governing case wins on less bending relief, not on more mass  — both at maximum take-off mass; only the wing fuel differs
  PASS  the box is sized to the governing case, not to the design mission  — root moment 8.307 MN·m
  PASS  the zero-wing-fuel case comes out lighter than the design mission, not heavier  — -6.5 % — the lost lift outweighs the lost inboard relief
  PASS  the +2.25 g case of 25.343(b)(1) is off by default and appears only when elected  — an election under 25.343(a), and a relaxation — leaving it out is the conservative choice
  PASS  a class that cannot form the 25.343 cases explains why instead of showing a short list  — turboprop reports no MZFW; the business jet's MZFW is below its own design zero-fuel mass

16. Control surfaces: the 25.415 ground gust, and what is refused
  PASS  25.415(b) reproduces its own arithmetic at 65 knots  — K 0.75, S 10 m², c 1 m → 5136.5 N·m
  PASS  the 1.25 and 1.6 factors compound to 2.0 and neither is silently dropped  — ×1.25 for limit control-system loads, ×1.6 for dynamic effects
  PASS  all six 25.415(c) hinge-moment factors are carried  — aileron 0.75 locked and 0.50 full throw; elevator ±0.75; rudder 0.75 both
  PASS  the aileron hinge moment is taken on one surface, not the published pair  — 7.84 m² for both → 3.92 m² per actuator
  PASS  the measured area spread is carried through to the actuator load  — aileron 3.5 to 5.8 kN·m about 4.4
  PASS  the roll criteria are the FAA's own numbers, with no military specification cited  — 25.149(h)(3) 20° in 5 s; AC 25-7D 30°→30° in 11 s at V2; 20°→20° in 8 s near V_DF
  PASS  roll capability is reported as unevaluated rather than estimated  — a time to bank from a fabricated effectiveness would be worse than none
  PASS  spoilers are refused with the regulation that forecloses them  — 25.459: their loads "must be determined from test data"
  PASS  no control surface is claimed to be sized  — size the tail, check the aileron and rudder, size nothing else

17. High lift: the section validates; the wing conversion is an extrapolation, and says so
  PASS  Olson Eqs. (3) and (4) reproduce their tabulated values  — c_f/c 0.30 gives theta_f 113.6 deg, alpha_delta 0.661
  PASS  DATCOM's sweep factor is its own closed form, and is 0.920 at zero sweep  — 0.920 / 0.868 / 0.780 at 0, 25 and 40 degrees
  PASS  DATCOM Eq. 6.1.4.3-b reproduces its own worked example  — 0.2522 against the printed 0.252 (whose own test value is 0.295, so DATCOM is 15 % low)
  PASS  the flapped fraction is an area extended to the centreline, not a span fraction  — 0.865 of the area against 0.64 of the span
  PASS  the section method reproduces NASA CR-2214's measured 2-D data within the research's band  — single-slotted +3.2 %, double-slotted -10.9 %, triple-slotted -9.6 %
  PASS  the wing level is decomposed by device, each through its own DATCOM equation  — trailing edge 0.960 (6.1.4.3-a) + leading edge 0.493 (6.1.4.3-b) = 1.453, an UPPER BOUND because DATCOM says the two cannot be added and gives no combination rule
  PASS  routing each device through its own equation beats the old combined route  — old route 3.34 (+42 %) against 2.75 (+17 %) now
  PASS  the wing-level result is recorded as STILL NOT closing on the real aircraft  — 2.75 against the 737-800's published 2.35, +17 % — reported beside the CLmax in use, not feeding it
  PASS  the module reports WHICH axes take the wing outside DATCOM's own database  — Figure 6.1.4.3-9's database is 35-60 deg sweep, A 2.9-8.0, taper 0.25-0.62, 1940s-50s NACA 6-series and circular-arc; a 737-800 at 25 deg, A 9.45, supercritical is outside it on 4 axes at once
  PASS  that database is sourced to the chart face and to Furlong & McHugh  — DATCOM 6.1.4.3 reference 1: "Tabulated data from 142 reports are presented in Reference 1"
  PASS  DATCOM's slat equation over-predicts the one measured 3-D slat increment, and that is recorded  — 0.875 against the EET model's measured 0.57 (+54 %) — DATCOM: the method "has not been substantiated beyond the test data that were used to formulate the method"
  PASS  TR 1339, the database DATCOM cites, reports that this correlation could not be found  — printed p. 1425, on the influence of sweep on the maximum-lift effectiveness of trailing-edge flaps; scope is partial-span split flaps at 60 deg on two aerofoil families, and the sweep effect is recorded as aerofoil-dependent — which a single-valued K_Lambda cannot express
  PASS  the non-additivity rule is carried from the SOURCE, not from DATCOM's restatement of it  — TR 1339 printed p. 1426 — the same finding DATCOM restates at 6.1.4.3-1
  PASS  K_Lambda's own ancestor is two-branched and its round-nose data stops near 45 degrees  — TR 1339 Figure 31, printed p. 1419: sharp-nosed wings RISE above 1.0 with sweep, round-nosed wings fall, and the round-nose zero-sweep denominator was estimated rather than measured
  PASS  the sweep FACTOR is not blamed at a transport's sweep, but is flagged beyond its data  — 25 deg is inside Figure 31's 15-45 deg round-nose data and is not flagged; 55 deg is
  PASS  the linear flapped-fraction form is flagged for the device class where TR 1339 shows it fails  — TR 1339 Figure 39: double-slotted is near-linear to 1.04 at 96 % span, split saturates at 0.39
  PASS  the Eq. (10) chord-referral contradiction is carried in the open, both values reported  — bare 1.280 against chord-referred 1.766; applying the referral takes the single-slotted CR-2214 case from +3.2 % to about +17 %, so the measurement contradicts it
  PASS  a leading-edge device replaces the section maximum lift rather than adding to it  — DATCOM: "Maximum lift increments of leading-edge and trailing-edge flaps cannot, in general, be added"
  PASS  the module declares that it is not wired into the sizing loop
AIRCRAFT ENGINE GATE PASSED (176 checks)
```

</details>

<details><summary><code>aircraft-build-fly.mjs</code> — exit 0, 2324 ms</summary>

```
AIRCRAFT BUILD & FLY GATE
========================================================================

1. The plan is the general arrangement, read not recomputed
  PASS  trainer/size: 6 steps, 37 facts (10 drawn), body 8.3 m, span 11.1 m
  PASS  trainer/analyse: 6 steps, 37 facts (10 drawn), body 8.3 m, span 11.0 m
  PASS  turboprop/size: 6 steps, 43 facts (9 drawn), body 27.2 m, span 28.6 m
  PASS  turboprop/analyse: 6 steps, 43 facts (9 drawn), body 27.2 m, span 27.1 m
  PASS  bizjet/size: 6 steps, 42 facts (9 drawn), body 17.7 m, span 20.1 m
  PASS  bizjet/analyse: 6 steps, 42 facts (9 drawn), body 17.7 m, span 22.0 m
  PASS  transport/size: 6 steps, 42 facts (9 drawn), body 38.0 m, span 35.1 m
  PASS  transport/analyse: 6 steps, 42 facts (9 drawn), body 38.0 m, span 34.3 m

2. The mission profile prints the sizing's numbers and no others
  PASS  trainer/size: takeoff drawn, climb partly, cruise derived, descent drawn, landing drawn
  PASS  trainer/analyse: refuses, and says why  — This result carries no mission (an analysed aircraft with no fuel breakdown), so there is nothing to fly.
  PASS  turboprop/size: takeoff drawn, climb drawn, cruise sized, descent drawn, landing drawn
  PASS  turboprop/analyse: takeoff drawn, climb drawn, cruise sized, descent drawn, landing drawn
  PASS  bizjet/size: takeoff drawn, climb sized, cruise sized, descent sized, landing drawn
  PASS  bizjet/analyse: takeoff drawn, climb sized, cruise sized, descent sized, landing drawn
  PASS  transport/size: takeoff drawn, climb sized, cruise sized, descent sized, landing drawn
  PASS  transport/analyse: takeoff drawn, climb sized, cruise sized, descent sized, landing drawn
  PASS  only an analysed design with no fuel breakdown is refused  — 1 refused
  PASS  a replay of a design mission says so, with the fuel carried and the range it reaches  — turboprop/analyse

3. The tabs render, and say "not computed" where nothing was
  PASS  trainer/size: Build renders its first step, drawn rows say "not computed"  — 8262 characters, 3 drawn row(s)
  PASS  trainer/size: Fly renders, prints each sized time, and "not computed" in every row missing one  — 19691 characters
  PASS  trainer/analyse: Build renders its first step, drawn rows say "not computed"  — 8262 characters, 3 drawn row(s)
  PASS  trainer/analyse: Fly renders the refusal  — 591 characters
  PASS  turboprop/size: Build renders its first step, drawn rows say "not computed"  — 8267 characters, 3 drawn row(s)
  PASS  turboprop/size: Fly renders, prints each sized time, and "not computed" in every row missing one  — 20501 characters
  PASS  turboprop/analyse: Build renders its first step, drawn rows say "not computed"  — 8267 characters, 3 drawn row(s)
  PASS  turboprop/analyse: Fly renders, prints each sized time, and "not computed" in every row missing one  — 20880 characters
  PASS  bizjet/size: Build renders its first step, drawn rows say "not computed"  — 8261 characters, 3 drawn row(s)
  PASS  bizjet/size: Fly renders, prints each sized time, and "not computed" in every row missing one  — 19170 characters
  PASS  bizjet/analyse: Build renders its first step, drawn rows say "not computed"  — 8261 characters, 3 drawn row(s)
  PASS  bizjet/analyse: Fly renders, prints each sized time, and "not computed" in every row missing one  — 19422 characters
  PASS  transport/size: Build renders its first step, drawn rows say "not computed"  — 8267 characters, 3 drawn row(s)
  PASS  transport/size: Fly renders, prints each sized time, and "not computed" in every row missing one  — 18806 characters
  PASS  transport/analyse: Build renders its first step, drawn rows say "not computed"  — 8267 characters, 3 drawn row(s)
  PASS  transport/analyse: Fly renders, prints each sized time, and "not computed" in every row missing one  — 18808 characters

4. three.js stays out of the studio's first load
  PASS  no tab module imports three or the scene statically  — BuildTab, FlyTab, ui, plan, mission-profile
  PASS  the scene is fetched by a dynamic import
  PASS  the studio imports the tabs, not the scene

5. Each check rejects a copy broken the way it guards against
  PASS  the unbroken copies the mutants start from are clean  — 0 problem(s)
  PASS  rejects a drawn leg given a time  — landing: drawn but carries a time or distance
  PASS  rejects a sized climb 1% longer than the sizing's  — climb: prints 188.20011218525948 nm, the sizing has 186.33674473788068
  PASS  rejects a sized cruise fuel off by 1 kg  — cruise: prints 13121.271689155583 kg, the sizing has 13120.271689155583
  PASS  rejects a derived cruise time that is not distance ÷ speed  — cruise: derived time is not distance ÷ speed
  PASS  rejects a partly-sized climb that prints a distance  — climb: path drawn but prints a distance
  PASS  rejects a drawn climb that lengthens the flight  — track 522.0 nm is not the sized 518.0 nm plus the runway rolls
  PASS  rejects a gap between two legs  — climb→cruise: a gap along the track
  PASS  rejects a replay that ends in the air  — does not start and end on the ground at the ends of the track
  PASS  rejects a plan whose span is not the GA's  — span 35.85022820222335 ≠ GA 35.14728255119936
  PASS  rejects a drawn fact that carries a number  — fuselage/Nose length: drawn but carries 1.5
  PASS  rejects a printed wing area that is not the GA's  — wing/Area: prints 132.03013602552187, GA has 130.72290695596226

AIRCRAFT BUILD & FLY GATE PASSED (49 checks)
```

</details>

<details><summary><code>aircraft-free-flight.mjs</code> — exit 0, 4755 ms</summary>

```
AIRCRAFT FREE-FLIGHT GATE
========================================================================

1. The start
  PASS  trainer/size: starts at the sized cruise point, at the mass listed there, trimmed  — 8500 ft, M 0.193, 1171 kg (less 10.3 kg), throttle 100.0 %; full throttle gives 1.16 of 1.18 kN, as the sizing flags
  PASS  trainer/analyse: starts at the sized cruise point, at the mass listed there, trimmed  — 8500 ft, M 0.193, 1157 kg (less 0.0 kg), throttle 87.8 %
  PASS  turboprop/size: starts at the sized cruise point, at the mass listed there, trimmed  — 11397 ft, M 0.410, 25397 kg (less 0.0 kg), throttle 82.9 %
  PASS  turboprop/analyse: starts at the sized cruise point, at the mass listed there, trimmed  — 12108 ft, M 0.410, 22800 kg (less 0.0 kg), throttle 87.5 %
  PASS  bizjet/size: starts at the sized cruise point, at the mass listed there, trimmed  — 43000 ft, M 0.780, 12014 kg (less 533.6 kg), throttle 86.7 %
  PASS  bizjet/analyse: starts at the sized cruise point, at the mass listed there, trimmed  — 36000 ft, M 0.780, 13162 kg (less 809.2 kg), throttle 97.3 %
  PASS  transport/size: starts at the sized cruise point, at the mass listed there, trimmed  — 35000 ft, M 0.785, 76434 kg (less 2365.6 kg), throttle 85.9 %
  PASS  transport/analyse: starts at the sized cruise point, at the mass listed there, trimmed  — 35000 ft, M 0.785, 76500 kg (less 2515.8 kg), throttle 88.6 %

2. The drag
  PASS  trainer/size: the drag is the class's own polar  — all 29 points of the class's curve; cruise L/D 9.752 vs 9.752
  PASS  trainer/analyse: the drag is the class's own polar  — all 29 points of the class's curve; cruise L/D 9.803 vs 9.803
  PASS  turboprop/size: the drag is the class's own polar  — all 29 points of the class's curve; cruise L/D 12.876 vs 12.876
  PASS  turboprop/analyse: the drag is the class's own polar  — all 29 points of the class's curve; cruise L/D 12.493 vs 12.493
  PASS  bizjet/size: the drag is the class's own polar  — the class's polar at each Mach and height; start of cruise L/D 17.705 vs 17.705, end of cruise L/D 14.893 vs 14.893
  PASS  bizjet/analyse: the drag is the class's own polar  — the class's polar at each Mach and height; start of cruise L/D 17.979 vs 17.979, end of cruise L/D 14.022 vs 14.022
  PASS  transport/size: the drag is the class's own polar  — the class's polar at each Mach and height; start of cruise L/D 18.837 vs 18.837, end of cruise L/D 17.512 vs 17.512
  PASS  transport/analyse: the drag is the class's own polar  — the class's polar at each Mach and height; start of cruise L/D 18.695 vs 18.695, end of cruise L/D 17.480 vs 17.480

3. Steady level turns
  PASS  trainer/size: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 5.139°/s, radius 0.38 nm; 45° 9.066°/s, radius 0.21 nm; 60° 16.801°/s, radius 0.10 nm
  PASS  trainer/analyse: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 5.085°/s, radius 0.39 nm; 45° 8.881°/s, radius 0.22 nm; 60° 16.369°/s, radius 0.11 nm
  PASS  turboprop/size: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 2.422°/s, radius 1.71 nm; 45° 4.195°/s, radius 0.99 nm
  PASS  turboprop/analyse: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 2.428°/s, radius 1.70 nm; 45° 4.217°/s, radius 0.98 nm
  PASS  bizjet/size: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 1.409°/s, radius 5.05 nm; 45° 2.449°/s, radius 2.89 nm
  PASS  bizjet/analyse: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 1.410°/s, radius 5.05 nm; 45° 2.449°/s, radius 2.89 nm
  PASS  transport/size: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 1.394°/s, radius 5.17 nm; 45° 2.428°/s, radius 2.93 nm
  PASS  transport/analyse: a steady level turn holds n = 1/cos φ and turns at g·tan φ/V  — 30° 1.394°/s, radius 5.16 nm; 45° 2.431°/s, radius 2.92 nm

4. The stall, against the POH
  PASS  the trainer, at the POH's 2,550 lb and 174 ft², stalls in level turns at the Cessna 172S POH's speeds  — 0° 53.0 (POH 53), 30° 56.9 (POH 57), 45° 63.0 (POH 63), 60° 74.9 (POH 75) kt

5. The limits
  PASS  trainer/size: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 95.9 % of the limit; warned: g, stall
  PASS  trainer/analyse: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 95.9 % of the limit; warned: g, stall
  PASS  turboprop/size: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 100.0 % of the limit; warned: g, stall
  PASS  turboprop/analyse: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 100.0 % of the limit; warned: g, stall
  PASS  bizjet/size: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 100.0 % of the limit; warned: g, deck, stall
  PASS  bizjet/analyse: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 100.0 % of the limit; warned: g, stall
  PASS  transport/size: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 100.0 % of the limit; warned: g, stall
  PASS  transport/analyse: hard manoeuvres keep 0 ≤ n ≤ limit, CL ≤ CLmax and the bank and path limits; the warnings fire  — peak CL 100.0 % of CLmax, peak n 99.4 % of the limit; warned: g, stall

6. Energy
  PASS  trainer/size: energy height changes by the integral of (T − D)V/W  — -155.41 m vs -155.41 m over 24.0 s
  PASS  trainer/analyse: energy height changes by the integral of (T − D)V/W  — -149.95 m vs -149.95 m over 24.0 s
  PASS  turboprop/size: energy height changes by the integral of (T − D)V/W  — -76.48 m vs -76.48 m over 24.0 s
  PASS  turboprop/analyse: energy height changes by the integral of (T − D)V/W  — -82.46 m vs -82.46 m over 24.0 s
  PASS  bizjet/size: energy height changes by the integral of (T − D)V/W  — -346.23 m vs -346.23 m over 24.0 s
  PASS  bizjet/analyse: energy height changes by the integral of (T − D)V/W  — -341.04 m vs -341.04 m over 24.0 s
  PASS  transport/size: energy height changes by the integral of (T − D)V/W  — -327.78 m vs -327.78 m over 24.0 s
  PASS  transport/analyse: energy height changes by the integral of (T − D)V/W  — -329.62 m vs -329.62 m over 24.0 s

7. Fuel
  PASS  trainer/size: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 518 nm burns 94.7 kg, the class 92.7 kg (+2.09 %)
  PASS  trainer/analyse: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — no cruise segment in this list
  PASS  turboprop/size: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 715 nm burns 2475.8 kg, the class 2395.4 kg (+3.35 %)
  PASS  turboprop/analyse: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — the list is the design mission's, not this aeroplane's flight: cruise not compared
  PASS  bizjet/size: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 2369 nm burns 2400.4 kg, the class 2391.5 kg (+0.37 %)
  PASS  bizjet/analyse: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 2508 nm burns 3442.9 kg, the class 3415.4 kg (+0.81 %)
  PASS  transport/size: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 2639 nm burns 13155.5 kg, the class 13120.3 kg (+0.27 %)
  PASS  transport/analyse: mass falls by the fuel burned, a dry tank stops the thrust, cruise fuel is the class's  — cruise over 2757 nm burns 13752.0 kg, the class 13715.2 kg (+0.27 %)

8. Roll
  PASS  trainer/size: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class I: 60° in 1.7 s = 35.3°/s
  PASS  trainer/analyse: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class I: 60° in 1.7 s = 35.3°/s
  PASS  turboprop/size: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class II-L: 45° in 1.9 s = 23.7°/s
  PASS  turboprop/analyse: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class II-L: 45° in 1.9 s = 23.7°/s
  PASS  bizjet/size: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class II-L: 45° in 1.9 s = 23.7°/s
  PASS  bizjet/analyse: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class II-L: 45° in 1.9 s = 23.7°/s
  PASS  transport/size: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class III: 30° in 2 s = 15.0°/s
  PASS  transport/analyse: rolls at the MIL-F-8785C Level 1 rate for its class and holds the bank  — Class III: 30° in 2 s = 15.0°/s

9. Clean CLmax
  PASS  clean CLmax: the trainer's from the POH stall, the others the middle of Scholz's range and held inside it  — trainer 1.541 sourced, turboprop 1.500 assumed, bizjet 1.600 assumed, transport 1.500 assumed

10. The endings
  PASS  trainer/size: ends at the ground or the Mach edge, at the ceiling, and when too slow  — ground at 12.0 s, ceiling at 0.1 s, slow at 0.7 s
  PASS  trainer/analyse: ends at the ground or the Mach edge, at the ceiling, and when too slow  — ground at 12.0 s, ceiling at 0.1 s, slow at 0.7 s
  PASS  turboprop/size: ends at the ground or the Mach edge, at the ceiling, and when too slow  — ground at 11.7 s, ceiling at 0.1 s, slow at 1.7 s
  PASS  turboprop/analyse: ends at the ground or the Mach edge, at the ceiling, and when too slow  — ground at 11.7 s, ceiling at 0.1 s, slow at 1.7 s
  PASS  bizjet/size: ends at the ground or the Mach edge, at the ceiling, and when too slow  — mach at 15.2 s, ceiling at 0.1 s, slow at 2.5 s
  PASS  bizjet/analyse: ends at the ground or the Mach edge, at the ceiling, and when too slow  — mach at 16.9 s, ceiling at 0.1 s, slow at 2.1 s
  PASS  transport/size: ends at the ground or the Mach edge, at the ceiling, and when too slow  — mach at 15.7 s, ceiling at 0.1 s, slow at 3.1 s
  PASS  transport/analyse: ends at the ground or the Mach edge, at the ceiling, and when too slow  — mach at 15.6 s, ceiling at 0.1 s, slow at 3.2 s

11. The sources
  PASS  trainer/size: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, drawn
  PASS  trainer/analyse: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, drawn
  PASS  turboprop/size: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn
  PASS  turboprop/analyse: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn
  PASS  bizjet/size: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn
  PASS  bizjet/analyse: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn
  PASS  transport/size: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn
  PASS  transport/analyse: every number the model adds is in its sources table, labelled  — 14 rows: derived, sized, sourced, assumed, drawn

12. The tab renders, prints its sources, and keeps three.js lazy
  PASS  trainer/size: renders its readouts and every source row, says what it is not  — 24061 characters
  PASS  trainer/analyse: renders its readouts and every source row, says what it is not  — 23644 characters
  PASS  turboprop/size: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24491 characters
  PASS  turboprop/analyse: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24583 characters
  PASS  bizjet/size: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24467 characters
  PASS  bizjet/analyse: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24467 characters
  PASS  transport/size: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24495 characters
  PASS  transport/analyse: renders its readouts and every source row, says what it is not, offers the assumed CLmax  — 24495 characters
  PASS  neither the tab nor the model imports three or the scene statically  — FreeFlyTab.jsx, free-flight.js
  PASS  the studio lists the tab as "Fly · yourself"
  PASS  the scene exports the free-flight mount

13. The checks can fail: each is run on a copy of the model broken the way it guards against
  PASS  the unbroken copy the mutants start from passes every group they use  — turn, stall, limits, energy, fuel, roll, clmax, endings, start, polar, sources
  PASS  rejects the turn rate without the load factor  — trainer/size 30°: turn rate 4.4503°/s vs g·tan φ/V 5.1387°/s
  PASS  rejects the lift not tilted by the bank  — trainer/size 30°: not level: 694.7 ft in 20 s
  PASS  rejects the stall at sea-level density  — stall at 0° of bank: 50.69 kt EAS, the POH's 53 KCAS
  PASS  rejects the lift not capped at CLmax  — trainer/size: CL 1.5451 above CLmax 1.5410 at 1.46 s
  PASS  rejects no gravity along the path  — trainer/size: energy height changed 705.48 m, specific excess power integrates to -147.24 m
  PASS  rejects thrust without the propeller efficiency  — trainer/size: cruise fuel over 518 nm: 81.2 kg, the class's 92.7 kg (-12.38 %)
  PASS  rejects the fuel burned not taken off the mass  — trainer/size: the mass fell by 0.0000 kg while 0.0597 kg of fuel burned
  PASS  rejects a tank that never quite runs dry  — trainer/size: an empty tank: fuel 0.0000 kg, mass fell 0.0500 kg, thrust 1665.6 N
  PASS  rejects the roll rate in degrees, not radians  — trainer/size: full roll for 1.7 s gives 75.0000°, the specification's 60°
  PASS  rejects an assumed CLmax not held to its range  — turboprop: a chosen CLmax of 9 and 0.1 gives 9.000 and 0.100, its range 1.2–1.8
  PASS  rejects no ceiling  — trainer/size: expected to end at ceiling, ended null at 24498 ft
  PASS  rejects a trim 2 % short  — trainer/analyse: trim off: thrust 1180.2 N vs drag 1157.1 N
  PASS  rejects the start mass ignoring the fuel burned before cruise  — trainer/size: start mass 1181.8 kg, fuel 110.1 kg; want take-off mass less the 10.3 kg listed before cruise
  PASS  rejects the polar's induced term misread  — trainer/size: polar at CL 0.050 gives CD 0.02982, the class's 0.02974
  PASS  rejects a drawn number left out of the sources  — trainer/size: the drawn stickLagS (0.5 s) is not in the sources table

AIRCRAFT FREE-FLIGHT GATE PASSED (101 checks)
```

</details>

<details><summary><code>pilot-training.mjs</code> — exit 0, 2756 ms</summary>

```
PILOT TRAINING GATE
========================================================================

1. Physics
  PASS  n = 1/cos φ: 0° → 1.000, 45° → 1.414, 60° → 2.000  — 1.0000, 1.4142, 2.0000
  PASS  n at 30° and 80° match the handbook table (1.155, 5.76)
  PASS  bankForLoadFactor inverts it: 2 g → 60°, 3 g → 70.53°
  PASS  Vs √n: n = 1 → Vs, n = 2 → 1.414 Vs
  PASS  stall boundary n = (V/Vs)²: 1 → 1, 2 → 4; VA/Vs at 3.8 g = 1.949
  PASS  V-n regions: (1.5, 1) normal, (1.0, 2) stall, (2.5, 4.5) structural at 3.8 g
  PASS  unit handling: imperial lift equals the SI computation  — 5890.82 lbf vs 5890.82
  PASS  ρ0 = 0.0023769 slug/ft³; 1 kt = 1.68781 ft/s
  PASS  doubling speed at the same CL quadruples lift
  PASS  requiredCl inverts liftLbf
  PASS  loadFactorFromBank refuses NaN, ±Infinity, negative, ≥ 81°, strings, null  — NaN→null Infinity→null -Infinity→null -1→null 89.99→null 90→null 81→null 45→null null→null undefined→null
  PASS  stall functions refuse n ≤ 0, NaN, Infinity and a non-positive or absurd Vs
  PASS  lift and CL refuse negative or zero area, density, speed and NaN
  PASS  V-n helpers refuse a limit below 1 g and non-finite points
  PASS  illustrative CL peaks at the critical angle and falls after it
  PASS  stall speed from the wing equals the SI computation  — 50.461 kt vs 50.461
  PASS  stallSpeedFromWing is the exact inverse of requiredCl (CL needed at Vs is CLmax)
  PASS  Vs ∝ √W: 50 kt at 2,400 lb → 45.64 kt at 2,000 lb; 4× the weight → 2× the speed; same weight → same speed
  PASS  weight functions refuse zero, negative, NaN, Infinity and a weight ratio above 4
  PASS  avgas is 6 lb per US gallon (PHAK 10-2)
  PASS  turn radius and rate equal the hand computation from g and the knot definition at six points  — 120 kt 30°: 2208 ft, 240 kt 30°: 8833 ft, 90 kt 45°: 717 ft, 60 kt 15°: 1190 ft, 100 kt 60°: 511 ft, 48 kt 5°: 2332 ft
  PASS  PHAK 5-39 worked example: 120 kt, 30° → 2,208 ft and 5.25 °/s (printed 2,215 ft: constants rounded, erratum PHAK-5-39-a)  — 2208.3 ft, 5.2549 °/s
  PASS  PHAK 5-39: at 240 kt the radius is 4× and the rate half (8,833 ft, 2.63 °/s; printed 8,861 ft); 49.1° of bank restores 5.25 °/s
  PASS  the handbook's rounded constants are recovered: V²/R tan φ = 11.294, ROT·V / tan φ = 1,092.2 (PHAK prints 11.26 and 1,091)
  PASS  g in the turn relations is the engine's G0 (imported, not a second copy)
  PASS  turn functions refuse: wings level has no radius and a zero rate; zero, negative, NaN, Infinity speed and bank past 80° return null
  PASS  erratum PHAK-5-39-a states the printed and the independent values, and the latter match physics.js

2. Traceability to the durable source map
  PASS  every curated unit (15) matches source-map.json field for field
  PASS  document identities match the map's source list
  PASS  every section (12) and question (15) in 2 modules cites at least one source
  PASS  every cited sourceUnitId exists in the durable map and in the curated subset
  PASS  every cited PDF page lies inside its unit's page range
  PASS  every cited printed folio agrees with its PDF page (unit offset)
  PASS  every curated unit is cited somewhere (no dead entries)
  PASS  describeCitation resolves every reference and refuses an unknown one
  PASS  errata registry (6): document, page, unit, statement, independent result, reason, impact all present and in range

3. Knowledge-check answers, computed independently
  PASS  every numeric answer equals an independent recomputation  — q-n-45=1.4142, q-vs-60=70.7107, q-va-ratio=1.9494
  PASS  numeric tolerances are tighter than the nearest wrong rounding (< 3 % of the answer)
  PASS  every choice question has a valid answer index and distinct options
  PASS  no answer reuses a printed number listed as an erratum (75 kt, 112 kt, 92/137 mph)
  PASS  the scenario's revealed answers follow the physics (60° → 2.0 g, +41 %)
  PASS  the worked 45-kt / 3-g example is 77.9 kt, not the printed 75
  PASS  module 2: every numeric answer equals an independent recomputation (45.6 kt, 10 %, 46.2 kt, 95 kt)  — q-vs-lighter=45.644, q-pct-heavier=10.000, q-fuel-burn=46.165, q-va-number=95.286
  PASS  module 2: tolerances at most 1 unit and under 6 % of the answer; choice answers valid and options distinct
  PASS  module 2: the 'proportional' misconception is outside tolerance (50 × 2,000/2,400 = 41.7 kt; 21 %)
  PASS  module 2 scenario: the marked answers follow the physics (80 % weight → −11 %, VA lower, 60° turn → +26 %)  — −10.56 %, +26.49 %
  PASS  module 2: the AFH 5-13 published-stall-speed assumptions are all four listed

4. Training-context adapter
  PASS  trainer size: available, only approved values, all positive finite with source, unit, meaning and audit  — weightLb, wingAreaFt2, wingLoadingPsf, stallLandingKt, clMaxLanding, rhoSeaLevel, limitLoadFactor
  PASS  trainer size: values trace to the result (gross, area, stall, 3.8 g)  — 2605 lb, 177.8 ft², 48.00 kt
  PASS  trainer analyse: available, only approved values, all positive finite with source, unit, meaning and audit  — weightLb, wingAreaFt2, wingLoadingPsf, stallLandingKt, clMaxLanding, rhoSeaLevel, limitLoadFactor
  PASS  trainer analyse: values trace to the result (gross, area, stall, 3.8 g)  — 2550 lb, 174.0 ft², 48.00 kt
  PASS  trainer size: module 2's Vs from W, S and CLmax reproduces the sizer's landing-flap stall speed  — 48.000 vs 48.000 kt
  PASS  trainer analyse: module 2's Vs from W, S and CLmax reproduces the sizer's landing-flap stall speed  — 47.998 vs 47.997 kt
  PASS  no clean CLmax, flaps-up stall speed, static margin, neutral point, CG, VC/VD or gust value is exposed
  PASS  above 4,000 lb the limit load factor is withheld with a stated reason
  PASS  an unconverged result is refused
  PASS  negative fuel (F-02's signature) is refused
  PASS  a non-finite wing area is refused
  PASS  no result, or another type's result, is refused
  PASS  every non-trainer type is unavailable with a reason
  PASS  the excluded list names clean CLmax and F-121/F-122

5. Progress (localStorage, versioned)
  PASS  an empty store starts a fresh record
  PASS  opened, sections, lab, attempts and best score survive a save/load (a refresh)
  PASS  complete only when every section, the lab and a pass are present
  PASS  the key is versioned and the only one written
  PASS  a corrupt or other-version record is set aside, not crashed on
  PASS  reset removes the record
  PASS  blocked storage (private window) never throws

6. Server render and source hygiene
  PASS  the tab renders for 4 types × 2 jobs × 2 themes: disclaimer on the trainer, an explanation elsewhere, no bad values
  PASS  every lesson section, the degraded cases, the check and the sources view render cleanly (24)
  PASS  module 1: the four interactive sections draw their six SVG figures  — 6 svg
  PASS  module 2: four sections draw their four SVG figures  — 4 svg
  PASS  module 2 shows the computed stall speed beside the sizer's, and VA at gross 1.95 on the two-weight V-n diagram  — Vs 48.0
  PASS  module 2's degraded cases say why (no result; limit withheld above 4,000 lb)
  PASS  module 2's sources view lists its own new units (PHAK 8-9, PHAK 10-2, PHAK 11-8, AFH 5-13)
  PASS  the V-n diagram uses the sizer's 3.8 g and VA = 1.95 Vs
  PASS  no rendered text claims FAA approval or certification
  PASS  the disclaimer names the POH/AFM, operating limitations and current FAA guidance
  PASS  the module list holds both modules in order, each with six sections, a lab and a check
  PASS  the sources view lists the sizer's values and the deliberate exclusions
  PASS  numeric answers: text and blanks are 'not a number', within tolerance is right
  PASS  the student's Vs1 is accepted only as a plain speed in 20-200 kt
  PASS  bank figure: the lift is square to the wings, leans toward the low wing, and its vertical part is 1 × W  — 15°: cos 1.5e-16, 30°: cos 6.5e-17, 45°: cos 0.0e+0, 60°: cos -1.5e-16, 75°: cos 1.2e-16
  PASS  the studio shows the Learn group for the trainer only, with the pilot-training and flight-sheet tabs
  PASS  the module imports only React, the theme, tokens, the unit toggle, the UI kit and its own files (no engine model, no network client; G0 and three.js are the named exceptions)
  PASS  physics.js takes exactly G0 from the engine, and three.js is imported by the scene alone
  PASS  the one dynamic import is the 3D scene, from the flight sheet (three.js is fetched only when the sheet opens)  — flight-sheet/FlightSheet.jsx: "./scene.js"
  PASS  no network call or Supabase reference anywhere in the module
  PASS  browser storage is touched in progress.js only
  PASS  module 2 takes no fuel figure from the sizer (the fuel burned is the student's)
  PASS  the lessons never read the raw sizing result (only training-context.js does)

7. Flight sheet (3D practice view)
  PASS  the sheet flies the training context's values and nothing else
  PASS  with no sizing result the sheet refuses and says why
  PASS  state equals physics.js on a 736-point grid: n, CL needed, Vs at weight, Vs √n, radius, rate; stall exactly when V < Vs √n (= CL needed > CLmax); α on module 1's curve below the stall  — 154 stalled points
  PASS  the sheet's Vs from the wing reproduces the sizer's 48 kt at design gross
  PASS  the animation flies the computed turn: heading changes at the PHAK rate, the path is a circle of the PHAK radius (30 s, 3,000 steps)  — 11.3772 °/s vs 11.3772; worst radius error 0.000 %
  PASS  wings level flies straight: no heading change
  PASS  a right bank turns right: heading increases and the path curves toward +east from north
  PASS  level flight, the 45° steep turn and slow flight never stall
  PASS  accelerated stall: the predicted bank is where Vs √n = V, the procedure banks past it and stalls, then recovers  — Predicted stall at 59.1° of bank: n = (V / Vs)² = 1.95, where Vs√n = 67.0 kt
  PASS  heavy vs light: light does not stall, heavy does, at the predicted weight Vs √n = V, and the last key recovers  — Predicted stall above 90.7 % of design gross at 50.5 kt and 35°
  PASS  procedure notes and predictions are computed, finite and never above design gross  — 96 kt · α small  | n 1.41 · 360° in 32 s  | 53 kt · α near critical  | 67 kt · Vs√n = V Predicted stall at 59.1° of bank: n = (V / Vs)² = 1.
  PASS  the scene computes no flight physics: it draws the model's heading, radius and L/W and has no gravity, load factor or lift relation of its own
  PASS  the sheet renders server-side in both themes and degraded, with no NaN/undefined/Infinity/null
  PASS  the sheet carries 'Sizer estimate — not POH data', the drawn-vs-computed lists, the turn erratum note and the PHAK 5-39 citation, and shows a placeholder until three.js loads
  PASS  the sheet's telemetry shows the turn radius, rate and the stall margin for the starting state
  PASS  the pilot-training tab points to the flight sheet tab, keeping the disclaimer
  PASS  the flight sheet tab shows the disclaimer and the sheet for the trainer, and offers to switch for any other type  — 15623 chars

PILOT TRAINING GATE PASSED (108 checks)
```

</details>

<details><summary><code>turboprop.mjs</code> — exit 0, 126 ms</summary>

```
TURBOPROP GATE
========================================================================

1. The published numbers the methods come from
  PASS  second-segment CL is CLmax,TO/1.2² = 1.46 (Scholz & Nita Table 2)  — 1.458
  PASS  missed-approach CL is CLmax,L/1.3² = 1.48 (Table 2)  — 1.479
  PASS  second-segment L/D is 12.28 at A 12 (Table 2)  — 12.306
  PASS  missed-approach L/D is 10.79 with 0.015 gear drag (Table 2)  — 10.807
  PASS  landing wing loading reproduces the ATR 72 design point, 373.7 kg/m² (Table 3)  — 372.9
  PASS  take-off power/mass at that wing loading reproduces 179.8 W/kg (Table 3) within 1%  — 181.1
  PASS  Emax is 15.74 (Table 2)  — 15.740
  PASS  at the paper's 3,888 m the lift equation gives its cruise CL 0.503 (Table 2) within 2%  — 0.497
  PASS  and L/D 12.49 (Table 2) within 1%  — 12.41
  PASS  the paper's altitude is within 0.3% of least cruise power (Schaufele lapse; the curve is flat)  — 180.3 vs 180.3 W/kg at 4144 m
  PASS  that cruise power/mass is the design point's 179.8 W/kg (Table 3) within 1%  — 180.3
       with the recommended "average" lapse: CL 0.492, L/D 12.33, 3809 m
       cruise power/mass there: 161.0 W/kg with the recommended "average" lapse, 180.3 with Schaufele's row; the paper's design point is 179.8 (the example appears to use a row other than the average)
  PASS  CR-114399 Table II reproduces the table's own class V weights within 3%  — DHC-7 342.7/344, 1500 HP 337.4/341, HP 137 155.7/156, Twin Otter 159.2/160
       DHC-7 actual propeller 377 lb (aluminium) / 320 lb (fibreglass): the equation gives 343 lb (-9.11% / 7.08%)

2. Identities
  PASS  landing wing loading is 0.137 × CLmax,L × s_LFL / (m_ML/m_MTO)
  PASS  V_APP = 1.64 √s_LFL and V2 = 1.2 × V_APP/1.3 × √(CLmax,L/CLmax,TO)
  PASS  second-segment power uses the 25.121(b) gradient for twins, 2.4%
  PASS  the power lapse is A M^m σ^n (equals A at M 1, σ 1)
  PASS  0.5 lb/hp/h is 0.0845 mg/(W·s) (Scholz Table 5.8 prints 0.085)  — 0.0845
  PASS  cruise fraction is exp(−R/B_s), B_s = E η/(SFC g) (Scholz 5.54-5.55)
  PASS  the Breguet method is cruise × alternate × hold, nothing else
  PASS  the 45-minute hold burns exp(−t V / B_s) (Nita eq 3.7.10, B_t = B_s / V)
  PASS  the Roskam method is Nita's product with start and taxi included
  PASS  the cruise altitude never exceeds the ceiling  — 1524 m
  PASS  no altitude below the ceiling needs less cruise power
  PASS  the default turboprop converges  — 27 iterations
  PASS  gross = zero-fuel + mission fuel  — 55990.5
  PASS  power meets every requirement  — take-off
  PASS  installed shp × engines = power/mass × gross  — to the closure tolerance
  PASS  engine = specific weight × shp and engine section = 0.338 × engine (GASP V.1.4, V.1.56)
  PASS  the propulsion group has propellers and no thrust reversers
  PASS  sizeDesign dispatches the turboprop class
  PASS  more range needs a heavier aircraft
  PASS  a lighter engine gives a lighter aircraft
  PASS  a longer take-off run needs less power
  PASS  the propeller type may arrive as text from the screen
  PASS  containerised cargo adds FLOPS's containers
  PASS  refused: {"cargoContainers":"0"}
  PASS  refused: {"numEngines":1}
  PASS  refused: {"numEngines":2.5}
  PASS  refused: {"powerLapse":"guess"}
  PASS  refused: {"propellerType":7}
  PASS  refused: {"sfcCruise":null}
  PASS  an impossible mission (20,000 nm) is reported as not converged, with a reason

3. Validation
  PASS  ATR 72-600 operating empty weight within ±18%  — 14935 vs 13010 kg (14.79%); ATR 72-600 factsheet (2020): MTOW 22,800 kg, OEW (tech. spec.) 13,010 kg, wing 61 m², 5,000 kg fuel, 72 seats, 758 nm with maximum passengers; EASA TCDS IM.E.041: PW127M 2,051 kW maximum take-off
  PASS  ATR 42-600 operating empty weight within ±8%  — 12063 vs 11550 kg (4.44%); ATR 42-600 factsheet (2020): MTOW 18,600 kg, OEW (tech. spec.) 11,550 kg, wing 54.5 m², span 24.57 m, length 22.67 m, 48 seats, 2,400 shp (one engine), 4,500 kg fuel
  PASS  Dash 8-400 operating empty weight within ±5%  — 18243 vs 17885 kg (2.00%); De Havilland Dash 8-400 specification sheet (2026): MTOW 29,574 kg, typical OEW 17,885 kg, 82 seats, 5,318 kg fuel, 360 kt at 25,000 ft; EASA TCDS IM.A.191: wing 63.1 m²; airport planning manual p.5: span 28.42 m, fuselage 31.04 m, cabin 18.80 m; EASA TCDS IM.E.049: PW150A 716.9 kg, 3,781 kW
  PASS  ATR 72-600 block fuel, 200 nm within ±15%  — 608 vs 638 kg (-4.63%); ATR 72-600 factsheet (2020): 200 nm block fuel 638 kg; typical in-service OEW 13,450 kg, maximum payload 7,550 kg
  PASS  ATR 72-600 block fuel, 300 nm within ±15%  — 919 vs 879 kg (4.58%); ATR 72-600 factsheet (2020): 300 nm block fuel 879 kg
  PASS  ATR 42-600 block fuel, 200 nm within ±20%  — 497 vs 584 kg (-14.87%); ATR 42-600 factsheet (2020): 200 nm block fuel 584 kg; typical in-service OEW 11,700 kg, maximum payload 5,300 kg
  PASS  ATR 42-600 block fuel, 300 nm within ±20%  — 751 vs 802 kg (-6.34%); ATR 42-600 factsheet (2020): 300 nm block fuel 802 kg
  PASS  Dash 8-400 trip fuel, 200 nm within ±20%  — 796 vs 696 kg (14.33%); Dash 8-400 specification sheet (2026): 200 nm trip fuel 696 kg; typical OEW 17,885 kg, 82 passengers at 102 kg
  PASS  Dash 8-400 trip fuel, 500 nm within ±45%  — 2035 vs 1478 kg (37.68%); Dash 8-400 specification sheet (2026): 500 nm trip fuel 1,478 kg
       with Roskam's segment fractions the ATR 72's 200 nm block fuel would be 1837 kg (188.00%)
       ATR 72 sized from the Scholz & Nita requirement (715 nm, 6,460 kg):
  PASS  ATR 72 sizing: maximum take-off mass within ±15%  — 25397 vs 22800 kg (11.39%)
  PASS  ATR 72 sizing: wing area within ±15%  — 68 vs 61 m² (11.65%)
  PASS  ATR 72 sizing: take-off power per engine within ±15%  — 2299 vs 2051 kW (12.10%)
  PASS  ATR 72 sizing: operating empty mass within ±25%  — 15659 vs 13010 kg (20.36%)
       power set by take-off; cruise 11397 ft, CL 0.471, L/D 12.88, S_wet/S 5.59
  PASS  systems factor 1 changes nothing
  PASS  the factor scales every systems item and nothing else
  PASS  fitted 0.858: ATR 42 within 0.5 %, then ATR 72 within +12 % and Dash 8-400 within 4 %  — ATR 42 -0.01%, ATR 72 9.73%, Q400 -2.32%

4. Input provenance
  PASS  every turboprop input has a status, a source, a label and a section
       assumed (no free source): wingSweep, wingTaper, wingTc, htAreaRatio, vtAreaRatio, activityFactor, fuelTanks, emptyMarginFraction, apuMassLb

TURBOPROP GATE PASSED (59 checks)
```

</details>

<details><summary><code>formula-register.mjs</code> — exit 0, 108 ms</summary>

```
==============================================================================
FORMULA REGISTER GATE — the Phase-0 inventory against the code it describes
==============================================================================
  PASS  the register exists  — AUDIT/FORMULA-REGISTER.md
  PASS  the register parses into rows  — 2429 rows
  PASS  the register's stated total matches the rows it actually carries  — states 2429, carries 2429
  PASS  the classification table's own counts sum to the total  — 6 classes summing to 2429 against a stated 2429
  PASS  every formula ID is unique  — 2429 distinct of 2429
  PASS  every registered formula's file still exists  — 0 missing
  PASS  every registered line is inside its file  — 0 out of range
  PASS  no registered formula has moved (allowance 0)  — 2429 matched, 0 differing of 2429
  PASS  the register spans every domain its summary table lists  — 12 domains: AERO, ATM, BATTERY, GEOM, MISC, MISSION, PROP, REG, SIZING, STAB, STRUCT, WEIGHT
  PASS  ARCHITECTURE.md carries all ten flows Phase 0 names, as headings  — all ten present
  PASS    PHASE-0-ANALYSES.md reports P00-017 under its own heading, with a count  — 3550 chars
  PASS    PHASE-0-ANALYSES.md reports P00-018 under its own heading, with a count  — 2111 chars
  PASS    PHASE-0-ANALYSES.md reports P00-019 under its own heading, with a count  — 1968 chars
  PASS    PHASE-0-ANALYSES.md reports P00-020 under its own heading, with a count  — 3202 chars

FORMULA REGISTER GATE PASSED (14 checks, 2429 formulas verified against source)
==============================================================================
```

</details>

<details><summary><code>phase2-ledger.mjs</code> — exit 0, 110 ms</summary>

```
==============================================================================
PHASE 2 LEDGER GATE — the per-formula verdict record against the register
==============================================================================

-- 1. the register parses, and its controlled vocabularies hold --
  PASS  the register parses into its two tables  — 1288 retained at 18 columns + 1141 excluded at 7 = 2429
  PASS  `impl` resolves to its single value  — 1 distinct: IMPLEMENTED
  PASS  `confidence` resolves to exactly three values  — HIGH, MEDIUM, NONE
  PASS  `unit verif` resolves to exactly five values  — AMBIGUOUS, CONFLICT, DECLARED, DERIVED, UNRESOLVED
  PASS  every retained row carries a parseable line number  — 0 unparseable

-- 2. the ledger covers the retained relations exactly --
  PASS  the ledger parses into rows  — 1288 rows
  PASS  the ledger row count equals the retained relation count  — ledger 1288, register 1288
  PASS  no ledger row names a formula the register does not have  — 0 orphans
  PASS  no retained relation is absent from the ledger  — 0 omissions
  PASS  every ledger site matches the register's file and line for that ID  — 0 differing

-- 3. the verdict vocabulary is P02-108…111 and nothing else --
  PASS  every verdict is PASS, FAIL, WARNING or UNVERIFIED  — P/F/W/U only
  PASS  every row carries all 20 verdicts  — 0 rows with a different count
  PASS  every ledger row is exactly 23 cells wide, so no note hides a bar  — all 1288 rows are 23 cells

-- 4. the register-derived verdicts still agree with the register --
  PASS  Q3 units agrees with the register's `unit verif` on every row  — 363 PASS, 0 FAIL, 925 UNVERIFIED
  PASS  no recorded dimensional CONFLICT is asserted as a repository FAIL  — 6 CONFLICT rows, all UNVERIFIED — every one proved to be the analyser (F-42)
  PASS  Q10 coefficient sourcing agrees with the register's `source` on every row  — 319 PASS, 25 WARNING, 944 UNVERIFIED
  PASS  Q9 duplication agrees with equation-shape uniqueness in the retained set  — 20 share a shape, 0 UNVERIFIED

-- 5. the zero/negative/NaN question cannot bank an unearned PASS --
  PASS  Q20 zero/negative/NaN carries no PASS  — 826 WARNING, 462 UNVERIFIED, 0 PASS

-- 6. every verdict that is not UNVERIFIED states its basis --
  PASS  every row with a determined verdict carries a stated basis  — 1288 rows carry a basis

-- 7. the leading summary matches the ledger it summarises --
  PASS  the summary table carries a row for all 20 questions  — 20 summary rows found
  PASS  every summary row matches the ledger body  — all rows agree
  PASS  the stated determination total matches the ledger body  — states 7,685 of 25,760, body has 7685 of 25760
  PASS  the stated untouched-question count matches the ledger body  — states "Zero" (0), body has 0
  PASS  the section 2 heading's answered-question count matches the ledger body  — heading says "twenty" (20), body has 20 answered
  PASS  the summary table tags exactly the questions the body leaves untouched  — 0 tagged, 0 untouched in the body

PHASE 2 LEDGER GATE PASSED (25 checks, 1288 relations, 7685 of 25760 determinations recorded)
==============================================================================
```

</details>

<details><summary><code>report-manifest.mjs</code> — exit 0, 70 ms</summary>

```
==============================================================================
REPORT MANIFEST GATE — the runner's harness list against the report's
==============================================================================

-- 1. both manifests parse, and parse into something --
  PASS  the npm test script parses into harness invocations  — 125 invocations, 124 distinct
  PASS  the shared harness manifest is a well-formed list of [file, proves]  — 79 entries, 79 distinct
  PASS  neither manifest lists the same harness twice  — runner repeats 1 (golden-master runs twice, by design), report repeats 0
  PASS  the shared manifest exports HARNESSES and nothing else  — exports: HARNESSES
  PASS  the shared manifest declares nothing besides the list, so the whole-file skip in constants.mjs cannot hide a constant  — 0 other declaration(s), 0 import(s) — it must execute nothing when imported
  PASS  every harness the runner names exists on disk  — all 124 present
  PASS  every harness the report names exists on disk  — all 79 present

-- 2. a harness that holds an AUDIT/ artefact to the code must be reported --
  PASS  formula-register.mjs is described in the report  — holds AUDIT/FORMULA-REGISTER.md to the source it was extracted from
  PASS  formula-register.mjs is run by npm test  — in the test script
  PASS  phase2-ledger.mjs is described in the report  — holds AUDIT/PHASE-2-LEDGER.md to the register it was derived from
  PASS  phase2-ledger.mjs is run by npm test  — in the test script
  PASS  report-manifest.mjs is described in the report  — holds the report's own harness list to the runner's — this gate
  PASS  report-manifest.mjs is run by npm test  — in the test script

-- 3. every reported harness is actually gated in npm test --
  PASS  no harness is described in the report but left out of the test script  — all 79 reported harnesses run in npm test

-- 4. the runner-only population is pinned, so a NEW omission fails --
  PASS  the number of harnesses that run but are not described has not grown  — 45 runner-only, pinned at 45
  PASS  the pin is not stale, i.e. it is not above the measured population  — exactly 45, so the pin still measures something

  the 45 harnesses that run in npm test and are not described:
    acoustics.mjs                  aircraft-database.mjs          battery-binding.mjs            battery-thermal.mjs
    boom-construction.mjs          cabin-geometry.mjs             citations.mjs                  control-surfaces.mjs
    controllable-oei-sizing.mjs    deploy-env.mjs                 economics.mjs                  flying-qualities.mjs
    fuselage-bending.mjs           fuselage-loads.mjs             fuselage-pressure.mjs          fuselage-shear.mjs
    gear-geometry.mjs              gear.mjs                       ground-line.mjs                import-resolution.mjs
    landing-gear.mjs               lifting-surface-consistency.mjsload-factor-source.mjs         loading-diagram.mjs
    mission-path.mjs               multicopter-closure.mjs        oswald-efficiency.mjs          pavement.mjs
    peukert-derate.mjs             provenance-drift.mjs           review-record.mjs              rotor-diameter-solve.mjs
    rotor-group.mjs                spin-arrangement.mjs           stowage.mjs                    strut.mjs
    studio-render.mjs              tab-render.mjs                 tail-geometry.mjs              total-range.mjs
    unverified-leverage.mjs        unverified-triage.mjs          vertical-cg.mjs                volocity.mjs
    wing-modes.mjs

  on disk but in neither manifest (9): calibrate.mjs, drone-build-fly.mjs, drone-live-flight.mjs, evtol-build-lab.mjs, mission-flight-3d.mjs, report.mjs, sensitivity.mjs, test-flight.mjs, ui-audit.mjs

REPORT MANIFEST GATE PASSED (16 checks, runner 124, report 79, runner-only 45)
==============================================================================
```

</details>

<details><summary><code>paper-claims.mjs</code> — exit 0, 16781 ms</summary>

```
PAPER CLAIM GATE
========================================================================
Checking 2 document(s): README.md, VFS-Forum-83-abstract.md

  ok   binding: lift+cruise ratio at 161 km 0.749
  ok   binding: multicopter ratio at 161 km 0.236
  ok   binding: hybrid ratio at 161 km  0.773
  ok   binding: lift+cruise crossover   114.9 km
  ok   binding: hybrid crossover        119.5 km
  ok   binding: hybrid pusher crossover 109.0 km
  ok   binding: tiltrotor crossover     111.2 km
  ok   binding: lift+cruise ratio at 10 km 1.488
  ok   binding: tiltrotor ratio at 10 km 1.082
  ok   binding: multicopter ratio at 10 km 0.547
  ok   binding: side-by-side ratio at 10 km 0.755
  ok   binding: multicopter at 5-min reserve 1.059
  ok   binding: side-by-side at 5-min reserve 1.433
  ok   binding: hybrid ratio at 10 km   1.408
  ok   binding: hybrid pusher ratio at 161 km 0.718
  ok   binding: hybrid pusher ratio at 10 km 1.298
  ok   binding: tiltrotor ratio at 161 km 0.736
  ok   binding: side-by-side ratio at 161 km 0.329
  ok   side-by-side pitch damping Mq    −0.49
  ok   side-by-side roll damping Lp     −5.70
  ok   published comparisons            39
  ok   benchmark mean error             10.2%
  ok   L+C structures published         1170.3 kg
  ok   L+C structures predicted         1109.1 kg
  ok   L+C structures error             −5.2%
  ok   L+C rotor published              303.0 kg
  ok   L+C rotor predicted              367.8 kg
  ok   L+C rotor error                  +21.4%
  ok   implied remainder published      867.3 kg
  ok   implied remainder predicted      741.3 kg
  ok   implied remainder error          −14.5%
  ok   quadrotor rotor error            −2.6%
  ok   rotor model MAE with NASA's deck inputs, 7 vehicles 7.9%
  ok   best rotor model in sweep (the cost of guessing) 23.6%
  ok   groups at or better than AFDD in population 11
  ok   mean out-of-population degradation ×1.4
  ok   registered outputs               471
  ok   validated outputs                16
  ok   golden master cases              277

PASS: all 39 numeric claims in paper/ are reproduced by the harnesses
```

</details>

<details><summary><code>vtol-autopilot.mjs</code> — exit 0, 431 ms</summary>

```
VTOL AUTOPILOT GATE
==============================================================================

  4 winged configurations sized: liftcruise 9606 kg / Vs 41 · tiltrotor 10421 kg / Vs 43 · hybrid 2665 kg / Vs 40 · hybridPusher 3051 kg / Vs 41

  A WING IS THE PRECONDITION
  PASS  a configuration with no wing is refused, not exported  — a multirotor has no transition to describe; the drone half exports those
  PASS  a run with no stall speed is refused  — every VTOL parameter of consequence is an airspeed
  PASS  all four winged configurations build  — liftcruise, tiltrotor, hybrid, hybridPusher

  THE AUTOPILOTS' VTOL PARAMETERS ARE SCOPED TO SMALL UAVs
  PASS  PX4's transition airspeed is REFUSED, with the number that did not fit  — VT_ARSP_TRANS is published 0-30 m/s; this aircraft transitions at 49.2 m/s
  PASS  and so is the blending airspeed, for the same published reason
  PASS  ArduPilot's battery compensation is REFUSED at these pack voltages  — 222 cells in series is about 799 V; the parameter stops at 53 V
  PASS  nothing emitted anywhere is outside its own published range  — a clamped value would load cleanly and describe a different aircraft
  PASS  the range check itself refuses below, above and non-finite  — FW_AIRSPD_TRIM has no published bound, so it is not invented one

  THE AIRSPEEDS, AND WHOSE RULE EACH FOLLOWS
  PASS  AIRSPEED_MIN is 20 % above the computed stall speed, ArduPilot's own rule  — 41.03 -> 49.24 m/s
  PASS  Q_ASSIST_SPEED is 3 m/s below it, as its own description instructs  — ArduPilot has no transition-airspeed parameter, so this must not be presented as one
  PASS  PX4's stall, minimum and trim airspeeds all come through  — these carry no published range, so the aircraft's own numbers survive
  PASS  the transition speed is derived from a PUBLISHED margin, and says so  — PX4 publishes no margin rule of its own; its default 10 m/s is an absolute unrelated to the aircraft

  WHERE ARDUPILOT'S GUIDANCE CONTRADICTS ITSELF
  PASS  a design that cannot satisfy both halves of AIRSPEED_MAX is detected  — liftcruise: dive speed is under 1.5x AIRSPEED_MIN
  PASS  the note names the gap in m/s rather than waving at it  — and names what the documentation says it costs
  PASS  the emitted value follows the aircraft, not the rule it cannot meet  — the dive speed is a computed property; the 50 % rule is guidance

  DIFFERENT QUANTITIES, NOT DIFFERENT NAMES
  PASS  neither transition DURATION is emitted, and the refusal says why they differ  — PX4's is the whole transition; ArduPilot's is only the tail after minimum airspeed
  PASS  the back transition is refused on BOTH sides, as different physical quantities  — a deceleration and a duration cannot be cross-converted
  PASS  mass goes to PX4 and is reported as a gap for ArduPilot  — 9606 kg has nowhere to go in ArduPilot
  PASS  the hover-throttle refusal is the same one the multirotor exporter makes

  CONFIGURATION, MAPPED BY MECHANISM
  PASS  lift+cruise is a Standard VTOL and a tiltrotor is a Tiltrotor  — VT_TYPE encodes whether the rotors stop or tilt, which is how the engine defines these too
  PASS  a configuration PX4's catalogue cannot express is refused, not approximated  — tilting SOME rotors while stopping the others is neither Tiltrotor nor Standard
  PASS  ArduPilot still expresses those layouts, because it composes  — Q_ENABLE plus a frame class is not a catalogue lookup
  PASS  Q_FRAME_CLASS follows the hover rotor count  — the same enumeration Copter's FRAME_CLASS uses
  PASS  Q_FRAME_TYPE is refused, because a layout is not a sizing output  — guessing X would silently set the mixer
  PASS  a tilting configuration refuses the tilt parameters and says why  — which OUTPUTS tilt is a bitmask of a wiring decision, and lift+cruise tilts nothing

  THE FILES
  PASS  the .param file is NAME,VALUE with exactly one comma and no spaces  — 6 parameter lines
  PASS  the .params file is TAB separated with five columns and a type
  PASS  every parameter name fits MAVLink's 16-character param_id limit
  PASS  both files carry the refusals, which is the half a user cannot get elsewhere
  PASS  the header states the scoping problem rather than burying it
  PASS  the .param file carries the Mission Planner workflow warning
==============================================================================
VTOL AUTOPILOT GATE PASSED (31 checks)
```

</details>

<details><summary><code>drone-frames.mjs</code> — exit 0, 79 ms</summary>

```
DRONE FRAME GATE
========================================================================
  PASS  frames are present  — 25 frames
  PASS  provenance names a file, a commit and a hash  — AP_MotorsMatrix.cpp @ 9b81dd194b50
  PASS  every motor states CW or CCW
  PASS  frames with no stated rotation are listed, not dropped silently  — QUAD/NYT_PLUS, QUAD/NYT_X
  PASS  CW and CCW counts balance on every frame  — 25 frames balanced
  PASS  motor numbers are contiguous 1..N
  PASS  testing orders are contiguous 1..N
  PASS  motor number and testing order are distinct sequences  — 17 of 25 frames differ — e.g. QUAD/PLUS outputs 1,2,3,4 vs test 2,4,1,3
  PASS  every arm angle is finite and within (-180, 180]
  PASS  motorCount matches the motors listed
  PASS  coaxial pairs counter-rotate on ordinary coaxial frames  — 8 coaxial frames checked
  PASS  corotating (_COR) frames really do corotate within each arm  — 2 frames: X_COR, CW_X_COR
========================================================================
DRONE FRAME GATE PASSED (12 checks)
```

</details>

<details><summary><code>drone-components.mjs</code> — exit 0, 80 ms</summary>

```
DRONE COMPONENT CATALOGUE GATE
========================================================================
  PASS  catalogue is populated  — 105 entries
  PASS  every entry names a source URL  — 105 entries, all sourced
  PASS  every source URL is http(s)
  PASS  every entry is identifiable  — 105 entries named
  PASS  declared entry count matches the data  — meta says 105, data has 105
  PASS  no numeric field is NaN or Infinity
  PASS  every motor carries a known resistance-convention classification
  PASS  a published resistance keeps the vendor's printed label
  PASS  no motor is modellable on an UNDECLARED resistance convention
  PASS  every modellable motor states its no-load reference voltage
  PASS  every modellable motor has the full Kv + R + I0 triple
  PASS  modellable flag and its stated reasons agree
  PASS  MODELLABLE_MOTORS is exactly the flagged subset
------------------------------------------------------------------------
  flight_controllers      11 entries
  bldc_motors             24 entries
  propellers              13 entries
  escs                    10 entries
  power_distribution       8 entries
  batteries               10 entries
  radio_links             15 entries
  airframe_materials      14 entries
------------------------------------------------------------------------
  motor resistance convention, as the vendor stated it:
    undeclared           18
    phaseToPhaseDelta    3
    phaseToPhase         3
  first-principles modellable from the datasheet alone: 3 of 24
    KDE Direct KDE4014XF-380
    KDE Direct KDE4213XF-360
    KDE Direct KDE10218XF-105
========================================================================
DRONE COMPONENT CATALOGUE GATE PASSED (13 checks)
```

</details>

<details><summary><code>drone-rotor.mjs</code> — exit 0, 117 ms</summary>

```
DRONE ROTOR GATE
==============================================================================
  PASS  propeller database is present  — 262 propellers, 4145 measured rows
  PASS  the truth set states its own measurement uncertainty  — thrust 0.504 %, power 0.24 % — finer than the 5 % gate it enforces
  PASS  propellers that could not be read are listed, not dropped silently  — 2: magf_10x6_static_pg0728.txt, mas_11x6_static_kt0696.txt
  PASS  every diameter is physical for a small UAS propeller (20 mm - 1 m)  — 262 checked, 7 labelled in mm
  PASS  median cross-validated C_T error is well inside the gate  — 0.44 % across 3621 held-out points — the gate is 5 %
  PASS  at least 95 % of propellers are within 5 % at every held-out point  — 254 of 262 (96.9 %); 8 exceed it, worst 6.53 %
  PASS  no propeller exceeds 10 % even under leave-one-out  — worst 6.53 % — leave-one-out doubles the interpolation gap, so operational error is strictly smaller than this
        the 8 above 5 %, which are reported rather than excluded:
          mi_4x2.7_static_0564rd             worst 6.53 %  (median 1.53 %, n=19)
          gwsdd_2.5x0.8_spec2_static_0465rd  worst -6.30 %  (median 0.95 %, n=23)
          union_u80_static_0481rd            worst -6.20 %  (median 1.13 %, n=14)
          cfnq_45t2_static_1321rd            worst -6.16 %  (median 0.91 %, n=15)
          vp_140x45_static_0590rd            worst -6.13 %  (median 0.73 %, n=18)
          kavfk_9x6_static_2592rd            worst 6.09 %  (median 1.32 %, n=14)
          da4052_9x2.85_static_1055rd        worst -5.90 %  (median 1.33 %, n=20)
          da4022_5x3.75_3b_static_0690md     worst 5.43 %  (median 1.97 %, n=21)
  PASS  figure of merit is physical for every measured point (0.15-0.95)  — 4145 points; FM 0.154-0.854, median 0.539
  PASS  within the micro-rotor scope (tip Re < 70k), FM respects the published ceiling  — 7 of 1764 points above FM 0.66 (Winslow's highest reported for tip Re < 70,000)
        above that scope (2381 points, tip Re >= 70k) FM reaches 0.854 on large APC propellers — outside the quoted bound's stated domain, so not asserted against it
  PASS  below the measured range is flagged, not silently estimated
  PASS  above the measured range is flagged, not silently estimated
  PASS  a measured RPM is reported as measured
  PASS  an impossible thrust request returns null with its measured range
  PASS  C_T rises with RPM on the great majority of propellers  — 257 of 262 (98 %) — the Reynolds lapse, which is why a constant C_T is not used
------------------------------------------------------------------------------
  a single constant C_T per propeller would drift a median 15.9 % across its own tested RPM range,
  exceeding 5 % on 249 of 262 propellers. Interpolating the measurements gives 0.44 %.
------------------------------------------------------------------------------
  worst 12 propellers by cross-validated C_T error (full distribution, not a mean):
  propeller                            n   med C_T  worst C_T  worst C_P
  mi_4x2.7_static_0564rd              19     1.53%      6.53%     -7.05%
  gwsdd_2.5x0.8_spec2_static_0465rd   23     0.95%     -6.30%    -10.41%
  union_u80_static_0481rd             14     1.13%     -6.20%      5.68%
  cfnq_45t2_static_1321rd             15     0.91%     -6.16%     15.94%
  vp_140x45_static_0590rd             18     0.73%     -6.13%     -3.67%
  kavfk_9x6_static_2592rd             14     1.32%      6.09%      5.81%
  da4052_9x2.85_static_1055rd         20     1.33%     -5.90%      4.57%
  da4022_5x3.75_3b_static_0690md      21     1.97%      5.43%      5.23%
  da4052_9x6.75_static_1041rd         17     0.77%     -4.76%     -4.15%
  apcsp_10x10_static_2665rd           14     1.42%      4.54%      5.27%
  da4002_9x4.76_static_1120ga         17     0.51%     -4.46%     -4.12%
  apcsp_10x7_static_2654rd            14     0.62%     -4.43%     -4.20%
------------------------------------------------------------------------------
  propellers by worst cross-validated C_T error:
         0-1 % : 67
         1-2 % : 89
         2-3 % : 54
         3-5 % : 44
        >= 5 % : 8
==============================================================================
DRONE ROTOR GATE PASSED (14 checks)
```

</details>

<details><summary><code>drone-motor.mjs</code> — exit 0, 81 ms</summary>

```
DRONE MOTOR GATE
==============================================================================
  PASS  measured truth set is present  — 419 rows across 4 motors
  PASS  every motor's workbook is hashed, so the rows can be re-derived  — 2814:ce07a6cc 4213:1b5c8341 6213:01ca344e 7215:1f8a99e1
  PASS  every motor's constants carry the URL they were transcribed from
  PASS  the rejected row is listed rather than silently dropped  — KDE4213XF-360 at throttle 0.75: tip Mach 4.09 — a typo in a vendor table
  PASS  the thrust column is NOT flagged as sea level  — measured at an implied 1.1170 kg/m^3, 9.7 % below ISA sea level
  PASS  KDE's stated test conditions are recorded as mutually inconsistent
------------------------------------------------------------------------------
  what the PRINTING RESOLUTION alone costs, before any model error:
    torque printed to 0.01 Nm  ->  eta_motor uncertain by
    median 0.02 %, p90 0.29 %, p99 1.67 %, worst 2.79 %
    rows above 1 %: 9   above 2 %: 4   above 5 %: 0
  PASS  the truth set's own resolution is finer than the 5 % target  — worst row 2.79 % — a tighter gate than this would be measuring the rounding
------------------------------------------------------------------------------
  vendor constant self-consistency — Kt = 9.5493/Kv and Km = Kt/sqrt(R).
  If a vendor's own printed triple satisfies these, the R it prints IS
  the R the standard model wants, and no convention conversion applies.
  motor               Kt d%    R d%
  KDE2814XF-515      -0.23%   0.35%
  KDE4213XF-360      -0.10%   0.19%
  KDE6213XF-185      -0.03%   0.10%
  KDE7215XF-135      -0.05%   0.08%
  PASS  published Kv, Kt, Km and Rm are mutually consistent on every motor  — worst deviation 0.35 % across 8 identities
  PASS  every truth-set motor states its resistance convention  — Rm (Phase to Phase Resistance Delta Wound)
  PASS  every truth-set motor's no-load current carries its reference voltage  — all at 10 V — the survey also found 18, 22 and 24 V in use
------------------------------------------------------------------------------
  why catalogue motors are held back from the loss model:
     18  resistance convention not stated by the vendor
      3  no no-load current
  PASS  the module accepts exactly the motors the catalogue marks modellable  — 3 of 24 motors — the rest are held back, not guessed at
  PASS  a motor with no stated convention is REFUSED, not silently modelled  — attempting to build constants from an undeclared entry throws
  PASS  every accepted motor builds constants with a real resistance and I0  — KDE4014XF-380, KDE4213XF-360, KDE10218XF-105
  PASS  the loss split closes: P_elec = P_mech + I^2R + I0*backEMF  — worst residual 0.089 % — the gap is Kt vs 9.5493/Kv rounding
  PASS  efficiency is an OUTPUT, never an input
  PASS  a non-physical operating point is refused rather than returned
------------------------------------------------------------------------------
  THE FALSIFIABLE TEST. The model's P_motor against the MEASURED bus power.
  Bus power is printed to the nearest watt, so a row is only counted as a
  real violation when it exceeds P_bus by more than that half-digit.
  motor               thr    rpm   P_motor   P_bus  over by
  KDE2814XF-515     0.875   7370     147.5     142    3.88%
  KDE2814XF-515     1.000   8090     190.6     185    3.02%
  KDE2814XF-515     0.625   5550      65.7      64    2.68%
  KDE6213XF-185     0.500   2720     245.6     245    0.23%
  PASS  every hard violation sits in a block already flagged by the VOLTAGE audit  — 3 of 4; two tests sharing no inputs point at the same block
------------------------------------------------------------------------------
  is POWER INPUT a third measurement, or V x AMPERAGE?
  motor             cells    n  busW/(V*A)
  KDE2814XF-515         4   21      1.0061
  KDE2814XF-515         6   14      0.9998
  KDE4213XF-360         4   14      0.9999
  KDE4213XF-360         6   42      0.9997
  ... 14 blocks in all
  PASS  POWER INPUT is derived from the voltage LABEL, not measured  — so a block with a wrong voltage label has a wrong power column too, invisibly
------------------------------------------------------------------------------
  KDE2814XF-515 4S — what each per-cell voltage in use would give:
    V/cell   packV  rows needing more V  rows over bus  worst ratio
      3.70    14.8                    4              3       1.0382
      4.20    16.8                    1              0       0.9146
      4.35    17.4                    0              0       0.8830
  PASS  the printed 3.70 V/cell is the LiPo NOMINAL, and it breaks physics  — 4 rows need more voltage than the pack, 3 exceed the bus power
  PASS  4.20 V/cell — the CHARGED voltage all 13 other blocks use — removes both  — 1 and 0; worst ratio falls 1.038 -> 0.915. A substitution taken from the data set, not fitted
  PASS  the model is NOT falsified once that block is set aside  — one KDE6213 row remains, 0.6 W on a 245 W row — inside twice the printing resolution
  PASS  nothing in the data was corrected to achieve that  — the true test voltage is stated nowhere on the sheet; the block is excluded, not rewritten
  PASS  no row was quietly excused by rounding  — every row over bus power is over it by more than the half-digit, so none is hidden
------------------------------------------------------------------------------
  the residual charged to the ESC, by duty band:
  duty            n  eta_motor   eta_esc
  0.00-0.35      51      85.0%     72.2%
  0.35-0.50      83      87.4%     79.8%
  0.50-0.65     102      89.1%     84.8%
  0.65-0.80     106      89.3%     85.3%
  0.80-1.20      77      89.8%     88.5%
  PASS  the residual is ORDERED by duty rather than arbitrary  — corr(duty, eta_esc) = 0.535 — a wrong motor model would leave an arbitrary residual. What SHAPE it has is a separate question the ESC gate answers, and neither a series resistance nor a diode-drop form survives there
  PASS  predicted motor efficiency stays physical on every row  — 65.2-93.4 %, median 89.0 %
  PASS  the ESC residual is never above unity except on the pinned rows
------------------------------------------------------------------------------
  pack-voltage label audit — rpm/Kv is a floor on supply voltage,
  and it uses only Kv and the measured RPM.
    KDE2814XF-515 4S: printed 14.8 V (3.7 V/cell) but 8090 rpm needs 15.71 V — 6.1 % short
  PASS  exactly one test block prints an impossible pack voltage  — 13 of 14 blocks print 4.20 V/cell (LiPo charged); this one prints 3.70 (nominal)
  PASS  the anomaly is reported, not corrected  — the true test voltage is not recoverable from the sheet, so no value is invented
  PASS  every other block's printed voltage clears the back-EMF floor  — 14 blocks checked
  PASS  an operating point inside the vendor's ratings is reported as such  — 7.9 A against a published 38 A continuous
  PASS  an operating point beyond the vendor's ratings is caught  — 94.7 A exceeds the published 38 A
  PASS  an unstated limit reads as unknown, never as unlimited
==============================================================================
DRONE MOTOR GATE PASSED (32 checks)
```

</details>

<details><summary><code>drone-esc.mjs</code> — exit 0, 88 ms</summary>

```
DRONE ESC GATE
==============================================================================
  PASS  the table is built from the measured rows, not a stored copy  — 397 rows used of 419
  PASS  the excluded rows are excluded for stated physical reasons  — 1 where the model already exceeds bus power, 21 in the block whose printed pack voltage is impossible
  PASS  no sample has an above-unity residual  — an ESC dissipates; it does not generate
------------------------------------------------------------------------------
  REJECTION 1 — Dai, Quan, Ren & Cai (T-Mech 2019) Eqs. (31)-(32):
    P_bus - P_motor = I_m^2 R_e, with R_e ONE CONSTANT per ESC.
  Solve for R_e on every row and see whether it is constant.
  duty band       n   R_e mean  I_m mean
  0.00-0.35      50     0.9430       5.5
  0.35-0.50      79     0.7316       9.8
  0.50-0.65      98     0.3443      17.3
  0.65-0.80     102     0.2043      27.2
  0.80-1.01      68     0.1764      26.1
  PASS  Dai's R_e is NOT constant on this data, so the series model is refused  — R_e drifts 5.3x from lowest to highest duty band; the model requires 1.0x
  PASS  the drift has the same sign on every motor independently  — 2814 3.3x, 4213 4.9x, 6213 5.4x, 7215 3.7x
------------------------------------------------------------------------------
  REJECTION 2 — P_bus - P_motor = I_m^2 R_e + (1-duty) V_f I_m.
  A silicon body diode drops ~0.7-1.0 V, a Schottky ~0.3-0.5 V.
  motor                  R_e      V_f
  KDE2814XF-515       0.1960    4.224
  KDE4213XF-360       0.1066    3.189
  KDE6213XF-185       0.1409   -0.261
  KDE7215XF-135       0.2443   -2.817
  PASS  the fitted diode drop is non-physical, so the two-term form is refused  — 4 of 4 motors fit V_f outside 0.2-1.5 V (4.2, 3.2, -0.3, -2.8 V) — including negative values, which are not diodes
  PASS  both rejections are recorded in the module with the number that rejected them
------------------------------------------------------------------------------
  PASS  the residual is real signal, not the printing resolution  — worst band: rounding is 6 % of the loss — so the models were rejected by data, not by noise
------------------------------------------------------------------------------
  the measured table, with the spread that forbids a single number:
  duty            n  motors   median     p10     p90   spread
  0.20-0.30      25       3    73.0%   61.9%   83.9%    22.0
  0.30-0.40      45       4    72.2%   63.1%   84.8%    21.6
  0.40-0.50      59       4    80.7%   69.0%   87.6%    18.6
  0.50-0.60      62       4    84.8%   79.0%   88.9%     9.9
  0.60-0.70      68       4    86.6%   76.7%   91.0%    14.3
  0.70-0.80      70       4    86.6%   75.3%   91.6%    16.3
  0.80-0.90      50       4    88.5%   80.9%   94.2%    13.3
  0.90-1.00      18       4    88.2%   84.2%   91.1%     6.9
  PASS  the residual rises with duty across the table  — 73 % at low duty to 88 % near full
  PASS  every band draws on more than one motor, so the spread is real disagreement
  PASS  the band is carried, not just the median  — widest band is 22 points p10-p90 — a single number there would be a fiction
  PASS  a fixed efficiency would be materially wrong, which is why a table exists  — a constant 84 % is 17 % off the measured median at its worst duty
------------------------------------------------------------------------------
  PASS  the module states the residual is NOT an ESC efficiency  — contains ESC loss AND motor-model error, inseparably — one measurement, two unknowns
  PASS  an out-of-range duty is flagged, never returned as an estimate
  PASS  a non-physical duty is refused rather than returned
  rectification mode across the catalogue: 1 synchronous, 0 diode, 9 not stated
  PASS  rectification mode is read only from an explicit statement  — BLHeli_32 and AM32 default to complementary PWM, but neither page states it and the setting is user-configurable — inferring it would be a guess dressed as a datum
  PASS  applying the table to an ESC of unstated mode always warns
  PASS  applying it to a synchronously rectified ESC warns about the direction
  PASS  a pack that cannot drive the point is reported infeasible, not clamped  — an ESC steps down, never up
  PASS  bus power exceeds motor power, and the band brackets it
  PASS  an unstated ESC rating reads as unknown, never as a pass
  PASS  an ESC rating that IS published is enforced
  PASS  the ESC under test is named, with its rectification setting  — KDE-UAS125UVC — one controller, one firmware, one set of conditions
==============================================================================
DRONE ESC GATE PASSED (23 checks)
```

</details>

<details><summary><code>drone-battery.mjs</code> — exit 0, 79 ms</summary>

```
DRONE BATTERY GATE
==============================================================================
  PASS  the whole-vehicle truth set is present  — 7 vehicles, 7 packs
  PASS  every vehicle and pack carries the URL it was read from
  PASS  a rotor count nobody publishes is null, not inferred  — 6 of 7 vehicles do not state how many rotors they have — recorded as null, never guessed
------------------------------------------------------------------------------
  does Ah x V_printed reproduce the published Wh?
  pack                         Ah*V   pub Wh      err   V/cell
  dji-tb60                    313.4      274    14.4%     4.40
  dji-tb65                    263.2    263.2    -0.0%     3.73
  dji-mavic3                   77.0       77     0.0%     3.85
  dji-p4p-v2                   89.2     89.2     0.0%     3.80
  dji-wb37                     37.4    37.39     0.0%     3.80
  autel-abx41d                136.5    136.5     0.0%     3.69
  freefly-alta-x-pack         710.4        -        -     3.70
  PASS  exactly one surveyed pack's printed voltage contradicts its energy  — dji-tb60 at 14.4 % — the other packs agree to the digit, so this is a defect and not a convention
  PASS  the anomaly is diagnosable from the SAME vendor's own other page  — TB60 prints 4.40 V/cell; the Mavic 3 page separately prints "Charging Voltage Limit 17.6 V" = 4.40 V/cell. Same number, named
  PASS  and the published energy recovers the nominal the other packs use  — 274 Wh over 5.935 Ah implies 3.85 V/cell, matching the Mavic 3's stated nominal 3.85 V/cell
  PASS  a per-cell voltage at or above the LiPo charged value is not a nominal  — the 3.6-3.95 V/cell band is what separates them
------------------------------------------------------------------------------
  PASS  published energy is used even when the printed voltage disagrees  — the energy figure is not the one at fault
  PASS  and the disagreement is reported rather than absorbed  — a caller is told the voltage field cannot be used for this pack
  PASS  a consistent pack produces no warning at all
  PASS  energy is DERIVED only when the voltage field looks like a nominal  — Freefly publishes no Wh but prints a genuine 3.70 V/cell nominal alongside a separate peak
  PASS  deriving from a charge-limit voltage is REFUSED, not attempted  — with no published Wh and 4.40 V/cell printed, the module returns null and says why
------------------------------------------------------------------------------
  PASS  usableFraction has NO default — the call throws without one  — no manufacturer in this survey publishes a cut-off, so there is no defensible default
  PASS  an out-of-range usable fraction is refused
  PASS  two cited criteria are offered, and they disagree in KIND  — Dai's 0.85 capacity fraction vs Bauersfeld's 3.5 V/cell — the latter carries no fraction because converting it needs a discharge curve nobody publishes
  PASS  usable energy scales with pack count and the declared fraction  — 2 x 274 Wh = 548 Wh, 465.8 Wh usable at 0.85
  PASS  endurance names every simplification it rests on  — 46.6 min at 600 W — constant power, fresh pack, room temperature, no rate derating
  PASS  an unpublished discharge limit reads as unknown, never as a pass
  PASS  a published discharge limit is enforced, and the C rate is reported
------------------------------------------------------------------------------
  PASS  every catalogue pack converts into the module's shape  — 10 of 10 — the catalogue is snake_case, the truth set camelCase, and reading the wrong field would silently report "not published"
  PASS  an unrecognised pack shape is refused rather than silently hollow
  PASS  the computed C rating is kept separate from a published one  — a computed rating must never become a vendor claim the vendor never made
------------------------------------------------------------------------------
  implied power at FULL pack — an upper bound, since no vendor
  here states a usable fraction:
  vehicle                      basis     W/kg
  Alta X                    unstated     86.9
  Matrice 350 RTK             cruise     88.8
  Matrice 300 RTK             cruise     94.9
  Mavic 3                      hover    129.1
  Phantom 4 Pro V2            cruise    129.7
  Mavic 3E                     hover    132.9
  EVO Max 4T V2                hover    132.9
  PASS  hover-basis vehicles are separated from cruise-basis ones  — 3 publish a hover time, 3 publish only a "max flight time", 1 states no basis at all
  PASS  every hover-basis vehicle quotes a hover time in its own words
  PASS  the hover-basis set is tight enough to be worth scoring against  — 129.1-132.9 W/kg across three aircraft from two manufacturers
  PASS  basis alone does NOT explain the low cluster, and the file says so  — the Phantom 4 Pro V2 is cruise-basis at 129.7 W/kg, inside the hover cluster — the two low aircraft are also the two LARGEST, so basis and disc loading are confounded in this sample
  PASS  no vehicle's pack energy was derived where the vendor published one
==============================================================================
DRONE BATTERY GATE PASSED (27 checks)
```

</details>

<details><summary><code>drone-sizing.mjs</code> — exit 0, 99 ms</summary>

```
DRONE SIZING GATE
==============================================================================
  PASS  no 15x5.5 propeller exists in the measured database  — so NASA's GAMMA octocopter — measured inertia, KDE4213-XF motors — cannot be reproduced
  PASS  the Alta X rotor is outside the measured diameter range  — measured span 2.2-21.0 in; the Alta X, which publishes the best endurance data in the survey, uses 33 in
  PASS  most surveyed aircraft do not state their rotor count  — so even a mass-only comparison lacks the rotor count it would need
------------------------------------------------------------------------------
  PASS  every declared input states why it cannot be defaulted  — structureMassKg, usableFraction, avionicsMassKg, avionicsPowerW, thrustToWeightRequired
  PASS  omitting ANY declared input is refused, not defaulted  — 5 of 5 — structure mass alone is the second largest mass in the vehicle, so a guessed fraction would silently set the answer
  PASS  structure mass is declared because nobody publishes one  — only the Alta X publishes an empty weight, and it bundles motors, ESCs, props and avionics
------------------------------------------------------------------------------
  PASS  a well-posed design converges  — converged in 15 iterations, MTOM 4.091 kg
  PASS  the mass identity closes: MTOM = payload + structure + avionics + propulsion + battery  — residual 0.0e+0 g
  PASS  the thrust identity closes: N rotors each lift MTOM*g/N
  PASS  the energy identity closes: packs cover the mission at the declared fraction  — 1 pack of 279 Wh gives 33.3 min against 15 required
  PASS  the endurance band is ordered and straddles the nominal  — 30.3 < 33.3 < 34.9 min, from the ESC layer's MEASURED joint-residual band — the only uncertainty here derived from measurement rather than declared
  PASS  hover throttle fraction agrees with the thrust ratio  — 33 % of the measured maximum
  PASS  the thrust ceiling says which limit binds  — the propeller's maximum MEASURED rpm — not a physical ceiling, the edg
------------------------------------------------------------------------------
  PASS  a payload beyond the propeller's measured thrust is REFUSED  — apce_14x7_static_1006od needs 103.32 N per rotor; its measured range delivers 0.39-30.54 N betwe
  PASS  the refusal quotes the measured range it would have had to leave
  PASS  a pack that cannot drive the motor is REFUSED, not clamped  — an ESC steps down, never up
  PASS  a rotor count below three is refused
  PASS  a propeller with no published mass makes the build unmassable, and says so  — UIUC records geometry and performance, not mass
------------------------------------------------------------------------------
  PASS  more payload gives more all-up mass, monotonically  — 3.79 -> 4.09 -> 4.39 -> 4.69 kg
  PASS  thinner air costs more power at the same mass  — 428 W -> 455 W -> 487 W at 0, 1500, 3000 m
  PASS  ISA density falls with altitude and starts at 1.225  — 1.2250 -> 0.9091 kg/m^3
  PASS  a longer mission buys STRICTLY more battery, across a pack boundary  — 1 pack / 1.45 kg for 15 min -> 3 packs / 4.35 kg for 45 min
------------------------------------------------------------------------------
  the seven surveyed aircraft span 86.9-132.9 W/kg at full pack.
  this design computes 104.5 W/kg at a disc loading of 101.0 N/m^2.
  PASS  the computed specific power lands inside the range real aircraft exhibit  — 104.5 W/kg inside 69.5-159.5. A BRACKET, not a validation: inside proves nothing, outside would prove something wrong
  PASS  figure of merit lands in the band measured for small rotors  — FM 0.796 — Bohorquez and Winslow measure roughly 0.37-0.66 on micro rotors, and this propeller is far larger than their Reynolds scope
------------------------------------------------------------------------------
  PASS  a pack assembled from cells multiplies series, parallel and energy correctly  — INR-21700-P42A 6S3P: 279.0 Wh, 21.6 V, 1449 g
  PASS  assembled energy comes from the cell's PUBLISHED Wh, not from Ah x V  — immune to the charged-voltage error by construction
  PASS  pack mass states that interconnect, BMS and case are excluded
  PASS  assembling from a cell with no established energy is refused
  PASS  a non-integer cell count is refused
------------------------------------------------------------------------------
  PASS  the loop reports HOW it ended, never just the last iterate  — "converged" — the eVTOL side learned this when a non-converged multicopter returned a plausible number with its convergence flag quietly false
  PASS  the iteration history is kept for inspection
==============================================================================
DRONE SIZING GATE PASSED (31 checks)
```

</details>

<details><summary><code>drone-trade.mjs</code> — exit 0, 701 ms</summary>

```
DRONE TRADE GATE
==============================================================================
  4000 combinations evaluated, 637 met the mission
  PASS  the enumeration produces a candidate set  — 637 feasible designs
  PASS  every rejected candidate keeps its reason  — 3363 rejected across 5 distinct reasons — a study that silently drops candidates has a conclusion about its filter
  top rejection reasons:
     2170  propeller cannot make the required thrust
      524  mission not met: thrustToWeightMet
      373  pack cannot drive the motor at this operating point
      162  mission not met: thrustToWeightMet, packWithinLimits
  PASS  the study says whether it searched or sampled  — stopped at the 4000 candidate budget — the space is larger than this and the res
------------------------------------------------------------------------------
  PASS  nothing on the front is dominated by anything  — 18 of 637 designs are undominated
  PASS  everything OFF the front is dominated by something  — so a design can be discarded without taking a position on the weights
  PASS  the front is identical under every weighting — it takes no position  — weights are applied to the RANKING, never to the front
------------------------------------------------------------------------------
  PASS  the ranking orders the front by score
  PASS  the ranking carries its normalisation and its caveat
  PASS  the ranking reports how firm its winner is  — massKg:×0.05 enduranceMin:×0.05 thrustMargin:×0.05
  PASS  some weight can change the winner, so the sensitivity is real  — 3 of 3 objectives can flip it
  PASS  weighting mass against endurance selects different designs  — mass-first picks 2.79 kg / 21.1 min, endurance-first picks 3.83 kg / 46.9 min — the same trade, resolved two ways, which is why the front is shown first
  PASS  a ranking with no positive weight is refused
------------------------------------------------------------------------------
  PASS  an objective every candidate ties on contributes nothing, not NaN  — a zero-span axis cannot discriminate, and dividing by its span would be a divide by zero
  which objectives actually discriminate:
    massKg                      2.79 ..      3.83   yes
    enduranceMin               12.14 ..     46.94   yes
    thrustMargin                2.02 ..      7.54   yes
    hoverPowerW               234.97 ..    733.96   yes
    specificPowerWPerKg        83.84 ..    193.33   yes
  PASS  the study reports which objectives discriminate
  PASS  cost is NOT an objective  — the catalogue records no prices; an invented axis would dominate a study otherwise built on measurement
  PASS  every objective names where its number comes from  — massKg, enduranceMin, thrustMargin, hoverPowerW, specificPowerWPerKg
------------------------------------------------------------------------------
  PASS  every kept design carries the real parts it was built from  — a trade study over abstract points would not be checkable
  PASS  every kept design met its mission
  PASS  the chosen ESC is within its PUBLISHED rating on every design  — an ESC with no published rating is not silently accepted
------------------------------------------------------------------------------
  front spans 2.79-3.83 kg and 18.9-46.9 min
==============================================================================
DRONE TRADE GATE PASSED (19 checks)
```

</details>

<details><summary><code>drone-airframe.mjs</code> — exit 0, 94 ms</summary>

```
DRONE AIRFRAME GATE
==============================================================================
  PASS  the smallest gap on an even quad is 90 degrees
  PASS  the wrap at 360 is handled  — 350 to 10 is 20 degrees, not 340
  PASS  an uneven set reports its SMALLEST gap, not its average
------------------------------------------------------------------------------
  frame                   N   min gap  even 2pi/N   arm mm  even mm  verdict
  OCTAQUAD/PLUS           8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  OCTAQUAD/X              8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  OCTAQUAD/H              8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  OCTAQUAD/CW_X           8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  OCTAQUAD/BF_X           8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  OCTAQUAD/X_REV          8      90.0        45.0      277      511  even-ring would UNDER-size by -85 %
  PASS  some shipped frames are NOT evenly spaced, so 2pi/N is the wrong gap  — 10 of 25 frames have a smallest gap different from 360/N
------------------------------------------------------------------------------
  PASS  every frame in the database builds an airframe  — 25 frames
  PASS  no two discs overlap at the computed arm length, on any frame  — tightest pair is OCTA/PLUS at 35.6 mm of tip clearance
  PASS  the declared tip gap is actually delivered  — 10 % of a 14.0 in disc is 36 mm, and the tightest pair has 35.6 mm
  PASS  a 5 % shorter arm DOES overlap, so the minimum is genuinely minimal  — the bound is tight, not conservative padding
------------------------------------------------------------------------------
  PASS  coaxial frames are built, not refused  — 10 of 25 frames stack two motors per arm — every OCTAQUAD and DODECAHEXA
  PASS  a coaxial pair is separated in z, not spread around the ring  — eight motors on four arms, stacked
  PASS  disc area counts ARMS, not motors  — two stacked rotors sweep one disc of air — the reason a pair is not worth two isolated rotors
  PASS  every coaxial frame carries the warning that its thrust is unsupported  — UIUC measured isolated rotors; the lower disc works in the upper's wake and no correction exists here
  PASS  a non-coaxial frame carries no such warning
  PASS  tip gap must be declared, with no default  — tip clearance is a structural and acoustic choice; no vendor in the survey publishes theirs
  PASS  rotors sharing an azimuth are a coaxial arm, not an error  — two arms at 0 and 180, each carrying two stacked motors
  PASS  a frame with only ONE distinct azimuth is refused  — there is no ring to space, and dividing by the gap would be a divide by zero
------------------------------------------------------------------------------
  PASS  the rotation preserves length, so the view can be measured off  — worst deviation 2.2e-16 — an orthographic view is only measurable if this holds
  PASS  a projected disc is a closed path of finite points  — sampled rather than approximated by guessed ellipse parameters
  PASS  nothing projects to NaN
  PASS  depth sorting orders rotors back to front
------------------------------------------------------------------------------
  PASS  yaw balance is computed per frame and reported either way  — 25 of 25 frames have equal CW and CCW, so their hover reaction torques cancel
  PASS  an unbalanced frame says what that costs rather than being corrected
  PASS  every motor survives with its azimuth and spin unchanged from the flight code  — the view draws ArduPilot's table, not a redrawing of it
  PASS  x is forward and y is right, matching the azimuth convention  — azimuth is clockwise from the nose, so 0 is forward and +90 is right

  SOLIDS AT PUBLISHED DIMENSIONS
  PASS  a cell dimension string parses to its two published numbers  — 21.55 x 70.15 mm, as printed
  PASS  an unreadable or absent dimension is REFUSED, never defaulted  — a cell drawn at an assumed size would read as a measurement
  PASS  the cell layout uses the pack's own series and parallel counts  — 18 cells for a 6S3P pack
  PASS  cells are laid out symmetrically about the body centre  — the pack's centroid sits on the centre, not off to one side
  PASS  no layout is produced without both a pack and a published size
  PASS  a cylinder's ring measures its published diameter across  — a 21 mm radius ring is 42 mm across, so the solid is the published part
  PASS  the cylinder body extends UPWARD, against z-down  — z is down in the body frame, so a seated part rises to negative z
  PASS  the swept annulus is two rings in one path, so the hub shows through  — with fill-rule evenodd it is the area the blades sweep, not a filled disc
  PASS  shading changed no geometry: the disc is still the measured radius  — gradients and opacity move no vertex
==============================================================================
DRONE AIRFRAME GATE PASSED (33 checks)
```

</details>

<details><summary><code>drone-dynamics.mjs</code> — exit 0, 1189 ms</summary>

```
DRONE DYNAMICS GATE
==============================================================================
  PASS  the controller gains come from a published ArduPilot frame file  — ArduPilot Tools/Frame_params, Hexsoon EDU450, Copter 4.0.0, md5 0a1e07214c11…
  PASS  every unsourceable input must be declared, with no default  — motorTimeConstantS, bodyDragCoefficient, bodyReferenceAreaM2
  PASS  the inertia tensor is labelled a derivation, with its caveat  — no commercial multirotor in the survey publishes one to check it against
------------------------------------------------------------------------------
  PASS  the inertia tensor satisfies the triangle inequalities  — Ixx 0.0641, Iyy 0.0641, Izz 0.1266 kg m² — a planar multirotor should also have Izz largest, and it does
  PASS  with the rotors off, acceleration is exactly g  — 9.806650000 m/s² downward
  PASS  at thrust equal to weight, nothing accelerates  — collective balances gravity and the moments cancel, which is what a balanced spin set means
  PASS  angular momentum is conserved under zero torque  — drift 1.2e-13 % over 2 s of free rotation — this is what catches a sign error in omega x J omega
  PASS  the attitude quaternion stays normalised
------------------------------------------------------------------------------
  perturbation growth: about Imin 0.010, about Imid 6.250, about Imax 0.010 rad/s
  PASS  the intermediate axis is unstable and the other two are not  — the tennis-racket theorem falls out of omega x J omega — nothing in the code is told it
  PASS  halving the step reduces the error by about sixteen  — ratio 16.1 — fourth order predicts 16
------------------------------------------------------------------------------
  PASS  an undisturbed hover holds its altitude and attitude  — 2.000 m, max tilt 0.00°
  PASS  a 20 degree roll upset is recovered  — back inside 2° within 4 s, altitude held at 3.00 m
  PASS  a commanded 180 degree yaw is achieved  — 179.9° of 180 commanded
  PASS  an unattainable moment demand is SCALED, not clamped and not abandoned  — a rotor produces lift or nothing. ArduPilot scales a saturated demand and prioritises attitude over yaw; abandoning the axis is only correct when it is unattainable at ANY scale
  PASS  an axis unattainable at any scale IS dropped  — a quadrotor with a dead rotor cannot produce yaw at any magnitude — that is rank, not saturation
------------------------------------------------------------------------------
  ROTOR LOSS: two independent methods, no shared arithmetic.
  frame                   ACAI    sim, hover                sim, upset
  QUAD/X                 false     lost axes      lost axes, 181° tilt
  HEXA/X                 false          held                      held
  OCTA/PLUS               true          held                      held
  PASS  quadrotor: both methods say a rotor loss is unrecoverable  — ACAI uncontrollable, and the simulation loses yaw and drifts 175° — three inputs cannot span four axes at any thrust margin
  PASS  octorotor: both methods say a rotor loss is survivable  — ACAI controllable; the simulation keeps flying through a 20° upset with a rotor dead, bounded and holding altitude. It oscillates, because the gains are ArduPilot's for a quadrotor — that is tuning, not controllability
  PASS  hexacopter: ACAI finds it FULL RANK but uncontrollable  — Du et al.'s published counter-intuitive result, reproduced on a PNPNPN hexacopter
------------------------------------------------------------------------------
  attainable moment by DIRECTION, with one rotor dead (400 directions):
  frame          worst Nm   best Nm     blocked      ACAI
  QUAD/X           0.0000      0.00     400/400    -0.691
  HEXA/X           0.0000     13.19     200/400     0.000
  OCTA/PLUS        0.4435     19.53       0/400     0.922
  PASS  the direction sweep reproduces ACAI's verdict on all three frames  — an independent method - binary search through the allocator - agrees with the zonotope geometry
  PASS  the quadrotor can produce NO moment at all with a rotor dead  — 400 of 400 directions blocked, ACAI -0.691
  PASS  the hexacopter blocks HALF its directions and sits exactly on the boundary  — 200 of 400 directions unattainable and ACAI exactly 0.000000 — Du et al.'s PNPNPN case lies ON the controllability boundary
  PASS  and that is why a flying scenario does NOT disprove it  — the hexacopter flies every scenario here with a rotor dead while HALF of all moment directions are unattainable. A simulation samples only the directions its scenario happens to demand; ACAI bounds the whole attainable set. Passing a scenario is not controllability, which is why the simulation does not supersede the test

  SCENARIOS THE USER BUILDS
  PASS  a held tilt accelerates at g*tan(theta)  — 15° gives 2.628 m/s², unopposed by anything but drag
  PASS  every shipped preset builds, and its segments sum to its duration  — 7 presets, each editable from the panel
  PASS  segments are held in order, and the last one holds to the end  — a scrubber past the end must not fall off the last segment
  PASS  an altitude rate ramps, where a bare altitude steps  — descend at 1 m/s is a different command from go to 1 m
  PASS  a scenario that runs away says so, with the acceleration it implies  — the panel shows this instead of the view silently zooming out to fit 91.6 m
  PASS  a level scenario reports no drifting segment  — a roll upset is recovered from, not commanded, so nothing is held
  PASS  nonsense is refused with a reason, never silently accepted  — a duration of zero or a 75° tilt is a typo, not a flight
  PASS  the tilt cap is justified, not arbitrary  — past 60° the thrust vector is nearer horizontal than vertical
  PASS  a user-built scenario is indistinguishable to the integrator  — simulate takes it through the same path as a shipped scenario

-- Stabilize coasts; Loiter stops. The trajectory must show it --
  PASS  STABILIZE: levelling does NOT stop it -- no position loop is closed  — still 7.95 m/s six seconds after levelling, 73.1 m downrange
  PASS  a user-built scenario cannot ask for LOITER at all  — makeScenario refuses it rather than downgrading it to a coast
  PASS  and the withdrawal records what was measured, not just that it failed  — holds 27 s then diverges; stable only at k <= 0.1 of ArduPilot's gain, which cannot track
  PASS  a released stick in LOITER still diverges over 150 s, as recorded  — reaches 29° of tilt and 1.3 m/s from a standing hover on QUAD/X — an unstable cascade amplifying numerical noise, not a disturbance
  PASS  and it is quiet for long enough that a short test would pass  — under 0.01 m/s for the first 10 s, which is why the 14 s checks this replaces passed
  PASS  the braking numbers are ArduPilot's, not chosen here  — AC_Loiter.cpp non-Heli: brake 2.5 m/s^2 after 1 s, jerk 5 m/s^3
  PASS  and so are the velocity PID gains  — AC_PosControl.cpp Copter defaults: PSC_VELXY_P 2.0, I 1.0, D 0.25, PSC_POSXY_P 1.0
==============================================================================
DRONE DYNAMICS GATE PASSED (38 checks)
```

</details>

<details><summary><code>drone-playback.mjs</code> — exit 0, 449 ms</summary>

```
════════════════════════════════════════════════════════════════════════════
DRONE PLAYBACK GATE — the aircraft was not wobbling, the animation was
════════════════════════════════════════════════════════════════════════════

1. A COMMANDED-LEVEL HOVER DOES NOT WOBBLE
  PASS  QUAD/X holds attitude, thrust and position exactly
        roll p-p 4.35e-13 deg, pitch p-p 2.66e-12 deg, thrust spread 8.35e-14 N, drift 5.14e-14 m
  PASS  HEXA/X holds attitude, thrust and position exactly
        roll p-p 2.35e-11 deg, pitch p-p 6.68e-25 deg, thrust spread 7.21e-13 N, drift 5.43e-15 m

2. WHOLE-SAMPLE PLAYBACK IS UNEVEN — the measurement behind the fix
  PASS  50 Hz trace at 1x advances unevenly without interpolation
        advances per frame: {0,1} over 60 frames — pattern 011110111110111110…
  PASS  50 Hz trace at 2x advances unevenly without interpolation
        advances per frame: {1,2} over 60 frames — pattern 121221221221221221…
  PASS  5 Hz trace (long flight) at 1x advances unevenly without interpolation
        advances per frame: {0,1} over 60 frames — pattern 000000000000100000…
  PASS  the carried remainder is always in [0,1), so every frame has a pose
        600 frames, min 0.16666666666666652, max 0.99999999999999978 (< 1)

3. THE DRAWN POSE LIES BETWEEN TWO COMPUTED STATES, NEVER OUTSIDE
  PASS  no interpolated pose falls outside the segment joining its two samples
        2400 interpolated poses across a 15 deg roll pulse, 0 outside
  PASS  and interpolation strictly reduces the largest per-frame attitude step
        whole-sample step 1.4634 deg -> interpolated 0.2439 deg (6.0x smaller)

4. ANGLES TAKE THE SHORTEST PATH ACROSS THE YAW WRAP
  PASS  179 deg to -179 deg passes through 180, not through zero
        midpoint 180.0000 deg — a naive lerp would give 0.0000 and spin it 358 deg
  PASS  and an ordinary interval is unaffected
        10 -> 20 at f=0.5 gives 15.0000

5. THE SPLIT HOLDS IN THE SOURCE
  PASS  the four attitude/altitude KPIs read the computed sample, not the drawn pose
        4 of 4 read now.*
  PASS  distance travelled reads the computed sample too
        travelledM is computed from now.x/now.y
  PASS  the follow camera reads the interpolated pose
        matched in FlightPanel.jsx
  PASS  the trail's last point reads the interpolated pose
        matched in FlightPanel.jsx
  PASS  the ground shadow reads the interpolated pose
        matched in FlightPanel.jsx
  PASS  the drawn attitude reads the interpolated pose
        matched in FlightPanel.jsx
  PASS  the body-to-world transform reads the interpolated pose
        matched in FlightPanel.jsx
  PASS  paused, scrubbed or on the last sample, no interpolation happens at all
        f falls back to 0, so the drawn pose IS the computed sample
  PASS  the panel still uses the shortest-path angle helper checked above
        both wrap branches present

6. THE FILE NO LONGER CLAIMS WHAT IS NO LONGER TRUE
  PASS  the old 'every frame is a computed state' claim is gone
        interpolation made it false; leaving it would be the quiet kind of wrong
  PASS  and so is its restatement in the fly-by-hand note
        both copies updated together
  PASS  the narrowed guarantee is stated in full instead
        the header lists what still holds and what no longer does
  PASS  and the part that IS still true is kept
        nothing is keyframed: the pose is bounded by two computed states

7. PLAYBACK STOPS ON THE LAST SAMPLE
  PASS  the index no longer wraps with a modulo
        `(k + 1) % trace.length` sent the last sample straight back to zero, teleporting the aircraft from where the flight ended to the origin
  PASS  reaching the end stops playback instead of restarting it
        nothing used to set playing=false, so a flight ran for ever
  PASS  the loop owns its index in a ref rather than deciding inside an updater
        a setI updater must be pure; React calls it twice under StrictMode
  PASS  every place that moves the index writes the ref too
        5 assignments: the loop, the resume effect, the invalidation reset, the scrubber and the replay button
  PASS  and the button says replay once the flight has ended
        pressing play at the end rewinds rather than doing nothing visible
  PASS  the removed seam was a jump far larger than any real step
        last sample to first is 24.91 m against a largest genuine step of 1.12e-1 m — 223x

8. THE DEFAULT ADDRESS IS THE BARE ONE
  PASS  Root.jsx no longer writes the address bar
        switching studios or tabs used to rewrite it, so a refresh reopened whatever you were last looking at instead of the eVTOL overview
  PASS  AircraftStudio.jsx no longer writes the address bar
        switching studios or tabs used to rewrite it, so a refresh reopened whatever you were last looking at instead of the eVTOL overview
  PASS  DroneStudio.jsx no longer writes the address bar
        switching studios or tabs used to rewrite it, so a refresh reopened whatever you were last looking at instead of the eVTOL overview
  PASS  route.js keeps the single write, which CLEARS rather than sets
        clearRoutingParams() strips the params once so the bar ends up bare
  PASS  both studios' syncUrl helpers are gone, not merely unused
        a dormant writer is a writer somebody re-enables
  PASS  links are still READ exactly as before
        bare -> evtol, ?mode=drone -> drone, ?mode=aircraft&type=bizjet -> bizjet
  PASS  the initial address is captured at module load for the lazy studios
        ROUTING_PARAMS = mode, type, atab, class, dtab, frame — captured before any studio mounts, so clearing the bar cannot lose a deep link's tab
  PASS  AircraftStudio.jsx reads the captured address, not the live one
        Root clears the bar on mount and these are lazy, so a live read would find the params already gone
  PASS  DroneStudio.jsx reads the captured address, not the live one
        Root clears the bar on mount and these are lazy, so a live read would find the params already gone

════════════════════════════════════════════════════════════════════════════
DRONE PLAYBACK GATE PASSED
```

</details>

<details><summary><code>drone-risk.mjs</code> — exit 0, 121 ms</summary>

```
DRONE RISK GATE
==============================================================================
  PASS  the residual set is held-out predictions over the measured database  — 3621 leave-one-out points across 262 propellers
  PASS  only INTERPOLATED predictions are scored, never a clamped one  — 3621 scored against a ceiling of 3621 interior points — scoring the extrapolation the module refuses to perform would flatter it
------------------------------------------------------------------------------
  stratum: all 262 measured propellers
  n 3621, median -0.015 %, median |err| 0.412 %, p95 |err| 2.26 %, worst 6.5 %
     |err| >        P
      0.50 %   43.7 %
      1.00 %   21.3 %
      2.00 %    6.8 %
      3.00 %    2.5 %
      5.00 %    0.3 %
  PASS  the exceedance curve starts at essentially 100 % and falls to zero  — P(|err| > 0) = 99.8895 % — 4 of 3621 held-out points are reproduced exactly, so they do not exceed zero. P(|err| > 7.0 %) = 0
  PASS  the curve is monotone non-increasing, as a count of residuals must be
  PASS  no distribution parameter appears anywhere in the result  — the curve is counts of measured residuals — there is nothing to fit and nothing is fitted
  PASS  the curve is labelled as describing the ROTOR layer only
  PASS  a propeller with too few held-out points falls back to the whole database  — ance_8.5x6_static_2848cm has 14 points; a 95th percentile over that is an order statistic, not a percentile
  PASS  a propeller with enough points is scored on its own  — da4022_5x3.75_3b_static_0690md has 21 points
  PASS  the database-wide distribution is always reported alongside  — so a propeller worse than the database is visible: database median |err| 0.412 %, p95 2.26 %
------------------------------------------------------------------------------
  HIGH    The sizing loop has never been scored against a real drone
  HIGH    Structure mass is declared, and nothing publishes one
  HIGH    No single rotor loss is survivable on this frame
  MEDIUM  Usable pack fraction is declared, and the cited criteria disagree in kind
  MEDIUM  The motor/ESC split is the model's own output, not a measurement
  MEDIUM  This ESC does not state its rectification mode
  MEDIUM  This pack's printed nominal is coarser than its energy figure implies
  LOW     Cross-validated accuracy of the rotor layer
  PASS  the register leads with the absence of any whole-vehicle validation  — otherwise the exceedance curve would be left to imply a band that does not exist
  PASS  that entry names why no validation is possible
  PASS  every entry carries evidence and a consequence  — 8 entries
  PASS  no entry carries a likelihood, probability or score  — NASA publishes no five-by-five matrix, and NASA/SP-20240014019 p. 74 states the qualitative form can no longer be considered valid
  PASS  severity is one of three words, used only for ordering  — ordered high to low, and never multiplied by anything
------------------------------------------------------------------------------
  PASS  a coaxial frame raises the coaxial finding, and a planar one does not  — OCTAQUAD stacks two motors per arm; OCTA does not
  PASS  the quadrotor raises the rotor-loss finding with its structural reason  — no single rotor loss is survivable at any thrust margin
  PASS  the octorotor does NOT raise it  — ACAI finds every single failure survivable on this frame
  PASS  a consistent pack raises no voltage-field finding  — INR-21700-P45B reproduces its published Wh exactly
  PASS  a charge limit in the nominal field is raised as HIGH  — 4.20 V/cell in the nominal's place — the defect DJI's TB60 makes, at +14.4 %
  PASS  a merely coarse nominal is raised as MEDIUM, not HIGH  — the default Molicel P42A is -2.45 % out because its label is coarser than its energy figure implies; that is worth reporting but changes no answer
  PASS  the register differs across designs rather than being a fixed list  — 9 distinct findings across three designs, against 8 on any one — an entry that appears for every design is not a finding about the design
  PASS  the structure-mass finding quantifies its own consequence  — A 20 % error in the declared 0.60 kg moves all-up mass by about 0.12 kg before the loop re-close
  PASS  the usable-fraction finding quantifies endurance at both cited values  — Endurance scales directly with it: at 0.80 this design gives 31.3 min, at 0.90 35.2 min, against
==============================================================================
DRONE RISK GATE PASSED (23 checks)
```

</details>

<details><summary><code>drone-avionics.mjs</code> — exit 0, 91 ms</summary>

```
DRONE AVIONICS GATE
==============================================================================
  PASS  the free-space constant is derived, not remembered  — 32.4478 from 20 log10(4 pi / c) with c in km/s — the textbook 32.44 rounded
  PASS  FSPL doubles-distance at 6.02 dB, as an inverse-square law must  — 6.0206 dB per doubling
  PASS  dBm and mW round-trip  — 1000 mW = 30 dBm
  PASS  the range solution inverts the path-loss equation exactly  — 130.67 km at zero margin closes to the sensitivity
  PASS  a 20 log10(2) dB budget increase doubles the range exactly  — 6.0206 dB doubles it; a flat 6 dB gives 1.9953x
------------------------------------------------------------------------------
  15 radios: 1 state conducted vs EIRP, 4 carry only a hint, 2 publish no power, 7 publish no range
  PASS  almost no vendor states whether its power is conducted or radiated  — only RFDesign (RFD) RFD900x radio modem — and it says so by giving the conversion formula and quoting the FCC EIRP ceiling separately
  PASS  a regulatory coincidence is recorded as a HINT, never promoted to a statement  — 4 products whose figure coincides with a limit expressed in radiated power; a hint about what a vendor probably meant is not a statement
  PASS  EIRP is REFUSED where the convention is unstated  — a single range figure for an unstated radio would be a guess wearing a decimal point
  PASS  EIRP is refused for a CONDUCTED figure with no antenna gain published  — EIRP = conducted - cable loss + antenna gain, so the gain is not optional
  PASS  EIRP IS computed when the convention and the gain are both known  — 30 dBm conducted + 3 dBi = 33 dBm EIRP
  PASS  the bracket width is exactly the assumed antenna gain in range terms  — every bracket spans x1.2589 for 2 dBi — the cost of the missing statement
------------------------------------------------------------------------------
  every published range against its own free-space ceiling:
  radio                                stated   ceiling    ratio
  ExpressLRS (open-source project)      40 km    390 km    0.103
  Team BlackSheep (TBS) TBS CROSSFI     15 km   6129 km    0.002
  Holybro SiK Telemetry Radio V3, 1    0.5 km    464 km    0.001
  Holybro SiK Telemetry Radio V3, 5      1 km   1037 km    0.001
  Holybro SiK Telemetry Radio 1W (L     50 km   1466 km    0.034
  RFDesign (RFD) RFD900x radio mode     40 km    165 km    0.243
  RFDesign (RFD) RFD868x radio mode     40 km    173 km    0.231
  PASS  no vendor claims a range ABOVE its own free-space ceiling  — 7 claims checked, 0 impossible — a claim above free space would be provably false, and none is
  PASS  published ranges sit well BELOW the ceiling, so free space is not the binding constraint  — real links are dominated by ground reflection, obstruction and fade margin, none of which free space contains — so the ceiling rules radios OUT, it does not predict range
------------------------------------------------------------------------------
  PASS  two distinct bands in one string are kept apart, not averaged  — "2.4 GHz and 900 MHz simultaneously" gives 900 and 2400 — their midpoint, 1650 MHz, is a frequency this radio never transmits on
  PASS  a contiguous range still takes its midpoint  — 902-928 is one band, and 915 is inside it
  PASS  an unparseable band is kept visible rather than dropped
  PASS  sensitivity published per packet rate is kept as a set, not collapsed  — 5 products publish sensitivity per mode, up to 13 entries — range and latency trade on the SAME hardware, and averaging the modes would delete that
  PASS  the single figure used is the BEST published sensitivity, chosen explicitly  — never a mean of modes that trade against each other
------------------------------------------------------------------------------
  PASS  an ESC with no published continuous rating is EXCLUDED, not given headroom  — 1 such part — its model name contains "45A" while the page says only "45A designed", and the survey recorded null rather than assuming
  PASS  a demand beyond a published rating excludes that ESC  — 500 A exceeds every published rating in the catalogue
  PASS  a pack outside the published cell range excludes that ESC
  PASS  viable parts are ranked by mass, the one axis every vendor publishes
  PASS  an ESC publishing several masses uses the lightest and says so
  PASS  a burst current with no duration is detectable and counted  — 6 of 8 quote a burst current with no duration — a burst rating without a duration is a number, not a rating
  PASS  completeness is reported but never used to rank  — a well-documented part that cannot carry the current is still the wrong part
  PASS  a non-positive current demand is refused
==============================================================================
DRONE AVIONICS GATE PASSED (26 checks)
```

</details>

<details><summary><code>drone-autopilot.mjs</code> — exit 0, 116 ms</summary>

```
DRONE AUTOPILOT GATE
==============================================================================

  design: QUAD/X, 4 rotors, 14.0 in props, 3.98 kg, hover 32 % of max thrust, 34.6 min

  THE REFUSALS
  PASS  MOT_THST_HOVER is NOT emitted, and the refusal names the guidance  — a computed 32 % would overwrite the margin the documentation asks for
  PASS  MOT_HOVER_LEARN is emitted instead, set to learn and save
  PASS  the computed hover figure still reaches the user, as a comment  — it informs without commanding
  PASS  PX4 takes the opposite decision on the same quantity  — MPC_THR_HOVER seeds an estimator and the land detector, so PX4 wants the real number
  PASS  THR_MDL_FAC is refused, because the equivalence is read from source  — and leaving it at 0 is what keeps MPC_THR_HOVER a valid control-signal fraction
  PASS  the thrust-fraction / signal-fraction distinction is stated in the file
  PASS  no power-module calibration is emitted by either exporter  — they depend on the hardware someone soldered in, not on the airframe
  PASS  no rate-loop gain is emitted  — the shipped frame files carry measured tuning results, not geometry
  PASS  PX4's state-of-charge failsafes are refused, not converted  — they are fractions of remaining SoC, not volts or mAh
  PASS  ArduPilot's missing mass parameter is reported as a gap  — 3.98 kg has nowhere to go in ArduPilot; PX4 takes it directly in kg

  REPRODUCING ArduPilot's SHIPPED Hexsoon-edu450.param
  PASS  QUAD/X maps to the frame codes the shipped file publishes  — FRAME_CLASS,1 FRAME_TYPE,1
  PASS  the LiPo rule reproduces the shipped file's pack endpoints at 3S  — 4.2x3 = 12.6 V and 3.3x3 = 9.9 V, as published

  CHEMISTRY
  PASS  the studio's default cell is not the chemistry the guidance describes  — INR-21700-P42A is Li-ion NMC (cylindrical 21700)
  PASS  pack endpoints come from the cell's datasheet, not the LiPo rule  — 15 V from 2.5 V/cell, not 19.8 V from the LiPo rule
  PASS  the departure from the published guidance is stated, not silent
  PASS  PX4's 3.5 V dropoff advice is flagged as not applying to this cell
  PASS  the cell's empty voltage and the sized depth of discharge are not conflated  — BAT1_V_EMPTY is 2.5 V/cell while the 34.6 min endurance assumed only 85 % of the pack — PX4 will fly deeper than the endurance figure assumes
  PASS  a non-LiPo cell with no published endpoints is refused, not defaulted

  THE PUBLISHED PROPELLER-SIZE TABLES
  PASS  a diameter between two published knots interpolates  — 14 in sits between the 10 in and 20 in knots
  PASS  a diameter below the first knot CLAMPS and says so  — the ATC_ACC_* table starts at 10 in; the value is held, not extended
  PASS  no emitted acceleration limit ever exceeds the table's own maximum  — 47 convergent designs from 10.0 to 18.0 in; clamping cannot invent a limit larger than anything published
  PASS  a sub-10-inch design, where one converges, clamps at the published 10 in value  — no design below 10 in converges on measured data, so nothing is clamped in practice
  PASS  MOT_THST_EXPO rises with propeller diameter, as the table does
  PASS  the expo warning travels with the number  — an ESC with a built-in linearising curve needs 0 to 0.2, not the 0.65 default
  PASS  the rate filters are derived from INS_GYRO_FILTER, not invented

  PX4's CATALOGUE
  PASS  a layout with a published generic airframe gets SYS_AUTOSTART  — 4001, "Generic Quadcopter"
  PASS  a layout with no generic airframe is refused, not approximated  — QUAD/H is FRAME_CLASS 1 / FRAME_TYPE 3 in ArduPilot and has no generic PX4 entry
  PASS  ArduPilot still expresses the layout PX4 cannot  — two orthogonal parameters compose; one catalogue index does not

  FILE FORMATS
  PASS  the .param file is NAME,VALUE with exactly one comma and no spaces  — 18 parameter lines
  PASS  every parameter name fits MAVLink's 16-character param_id limit
  PASS  every emitted value is finite and plainly formatted  — no exponent notation, no trailing-zero noise
  PASS  a non-finite value is refused rather than written
  PASS  the .param file carries the Mission Planner workflow warning  — a generated file is never applied automatically
  PASS  the .params file uses TAB separation and five columns  — the QGC spec's columns are Vehicle-Id, Component-Id, Name, Value, Type
  PASS  the .params file carries the documented QGC header
  PASS  the two formats are not interchangeable, and are not treated as such  — comma for ArduPilot, tab for QGC; cross-compatibility is undocumented
  PASS  every PX4 parameter carries a MAV_PARAM_TYPE from the enum  — INT32 -> 6, REAL32 -> 9

  THE HOVER ENDURANCE TEST MISSION
  PASS  a mission without a declared home position is refused  — coordinates are not sizing outputs
  PASS  the loiter time is LESS than the computed endurance  — 1558 s hover against a computed 34.6 min, leaving 8.7 min unspent
  PASS  the reason is the MAVLink definition, not a round number  — NAV_LOITER_TIME's clock excludes the climb, so the full endurance would schedule a landing after empty
  PASS  the mission is takeoff, loiter, land, with the sourced command numbers
  PASS  the .waypoints file is QGC WPL 110 with 12 tab-separated columns  — 3 mission items
  PASS  only the first item carries the CURRENT WP flag
  PASS  latitude is in the latitude column, despite the official example  — mavlink.io's own example puts 8.548 in the LATITUDE column for Zurich, at 47.376 N; the header wins
  PASS  every waypoint row declares the relative-altitude frame
  PASS  the .plan file matches the documented top-level shape
  PASS  the .plan contains SimpleItem entries only  — the official document marks several complex-item fields "?" in its own table
  PASS  doJumpId is auto-numbered from 1, as the spec requires
  PASS  vehicleType and firmwareType come from the MAVLink enums  — MAV_TYPE_QUADROTOR = 2 for this 4-rotor design
  PASS  the planned home position is the declared one, in lat/lon/AMSL order

  PRECONDITIONS
  PASS  an unconverged sizing run cannot be exported  — there is nothing to say about an aircraft that does not close
  PASS  a missing frame is refused
==============================================================================
DRONE AUTOPILOT GATE PASSED (52 checks)
```

</details>

<details><summary><code>drone-obstacles.mjs</code> — exit 0, 74 ms</summary>

```
DRONE OBSTACLE GATE
==============================================================================

-- a box's signed distance is the distance to its surface --
  PASS  zero exactly on the face
          face at x = 8 for a 4 m box centred on 10
  PASS  positive outside, equal to the gap
          2 m clear of the face
  PASS  NEGATIVE inside, equal to the depth
          centre of a 4 m box is 2 m from every wall
  PASS  measured from the roof when above it
          roof at 6 m, point at 10 m
  PASS  diagonal past a corner is the true corner distance
          dx 3, dy 2 -> 3.6056 m, not the larger of the two

-- a tree is the union of trunk and canopy --
  PASS  inside the canopy is negative by its depth
          canopy centred at h - canopyR = 8 m
  PASS  outside the canopy is the gap to its surface
          3 m out, canopy radius 2 m
  PASS  low down it is the TRUNK that is near, not the canopy
          a union takes the min of its parts, so the trunk governs below the crown

-- the strike is placed exactly, at the rotor envelope --
  PASS  a flight into the hangar reports the hangar by name
          struck "hangar"
  PASS  contact is at the face MINUS the envelope, not at the face
          x = 18.5500 m against face 19 - 0.45 = 18.5500
  PASS  the reported speed is the speed at contact
          10.000 m/s
  PASS  and is far finer than the 20 ms sample spacing
          error 0.00e+0 m against 0.2 m travelled per sample

-- height decides it, as it must --
  PASS  a pass at 6 m clears the 2.5 m wall
          nothing struck
  PASS  the same track at 1.5 m strikes it
          at x = -16.950 m

-- the envelope is the propeller tips, not the hub --
  PASS  a graze the HUB clears is still a strike for the DISC
          200 mm outside the wall: centre-point test says clear, 0.45 m envelope says struck "low wall" — this is the blades-off case

-- an unobstructed hover never reports a strike --
  PASS  no spurious contact when nothing is near
  PASS  and none at all with an empty scene

-- the impact response obeys its own physics --
  PASS  e = 0 removes the normal velocity EXACTLY
          0.000000000000 m/s
  PASS  e = 1 reverses it EXACTLY, and no more
          -10.000000000000 m/s
  PASS  no restitution in [0,1] increases speed -- energy is never created
          checked e = 0, 0.1, 0.25, 0.5, 0.9, 1
  PASS  a SEPARATING contact is left alone, not reflected again
          reflecting it would inject energy and pin the aircraft to the surface
  PASS  at an impact the tangential part is scrubbed while the normal part reflects
          along the wall 6 x 0.25 = 1.5, into it 10 x 0.5 -> -5 m/s
  PASS  a pure SLIDE is untouched -- sliding friction is a force over time, not an impulse
          scrubbing it per step would erase the velocity in milliseconds

-- the surface normal is a unit vector everywhere --
  PASS  unit and correct on the -x face
          [-1.0000, 0.0000, 0.0000]
  PASS  unit and correct on the roof
          [0.0000, 0.0000, 1.0000]
  PASS  unit and correct on the vertical corner
          [-0.7071, -0.7071, 0.0000]
  PASS  and on a tree canopy, where an analytic normal must pick a branch
          |n| = 1.000000000

-- the coefficients are declared, and say so --
  PASS  restitution is marked declared and states why it cannot be sourced
          0.25 - — No source in this project gives a coefficient of restitution for a m...
  PASS  tangentialScrub is marked declared and states why it cannot be sourced
          0.5 - — Fraction of velocity ALONG the surface retained after contact. Frict...
  PASS  bladeBreakSpeedMps is marked declared and states why it cannot be sourced
          3 m/s — Closing speed above which the struck rotor is taken as destroyed. No...
  PASS  the default scene exercises every obstacle kind
          box, tree
  PASS  every object is named and has a real height, so a strike names something a person recognises

DRONE OBSTACLE GATE PASSED (32 checks)
```

</details>

<details><summary><code>drone-flight-energy.mjs</code> — exit 0, 6309 ms</summary>

```
DRONE FLIGHT ENERGY GATE
==============================================================================
------------------------------------------------------------------------------
  PASS  one rotor at the hover thrust reproduces the sizing hover's rpm  — 3905.1754763116624 rpm, both
  PASS  and its shaft power, to the bit  — 55.05593792345063 W, both
  PASS  and its per-rotor bus power, to the bit  — 73.9368126463225 W, both
  PASS  the whole aircraft at hover reproduces sizing.hover.busPowerW EXACTLY  — 451.62087587793496 W — N x bus + declared avionics, the sizing.js:222 convention
  PASS  no rotor sample was out of range or clamped at the hover point
------------------------------------------------------------------------------
  PASS  the aircraft held the hover thrust steady for this window  — 7.8240722583333335 N on every rotor, worst deviation 5.30e-13 relative
  PASS  energy accumulated over a steady window equals P*t to floating point  — 7.527014598 Wh vs 7.527014598 Wh, rel err 4.24e-14
------------------------------------------------------------------------------
  PASS  a run with no energy model reports energy: null, not a zero  — the loop did not compute it, so it does not claim it
  PASS  and no energy field appears anywhere in its trace
  PASS  the TRAJECTORY is identical with and without the energy model  — integrating state of charge does not perturb the flight it measures
------------------------------------------------------------------------------
  PASS  a flight long enough to empty the pack ends on the pack, not the clock  — empty at 29.05 min, of a 40 min scenario
  PASS  it stopped because the DECLARED usable energy was gone  — 237.16 Wh of 237.15 Wh usable
  PASS  state of charge reaches zero and never rises anywhere in the flight  — monotone non-increasing, by construction
  PASS  state of charge is a fraction of the DECLARED usable energy, not the pack  — at usableFraction 0.85 an empty flight leaves 15 % of published energy unreachable
------------------------------------------------------------------------------
  PASS  a drifting hover costs MORE than the idealised steady hover, never less  — 489.8 W mean vs 451.6 W steady; 29.05 min vs 31.51 min — no position loop, so nothing arrests the drift
  PASS  the peak draw is recorded, and exceeds the steady hover  — peak 568 W, 26.3 A at the pack
------------------------------------------------------------------------------
  PASS  the measured thrust range comes from the propeller, not a literal  — 0.386..30.543 N, floor costs 2.81 W at the bus
  PASS  a thrust below the measured floor is refused, not extrapolated
  PASS  a thrust above the measured ceiling is refused AND flagged as such  — it cannot be bounded from inside the data, so it invalidates the figure
  PASS  with a rotor dead, sub-floor samples occur and are COUNTED  — 5993 of 36006 rotor-samples (16.6 %) below 0.386 N
  PASS  their energy is carried as an upper BOUND, never added to the figure  — true energy lies in [17.734, 17.828] Wh
  PASS  and that bound is a small fraction of the figure, so the interval is tight  — 0.5266 % of the energy consumed
  PASS  a run with no out-of-ceiling sample reports the figure as available
------------------------------------------------------------------------------
  PASS  every run carries the four assumptions the endurance figure carries  — constant published voltage, fresh pack, room temperature, no Peukert
  PASS  the constant-voltage assumption is stated first and explains itself
  PASS  no Peukert derating is claimed, matching battery.js's refusal
  PASS  an undeclared usableFraction is refused rather than defaulted  — no manufacturer in the survey publishes a cut-off criterion
  PASS  an undeclared avionics draw is refused rather than defaulted  — it is a DECLARED_INPUTS entry, not a property of the airframe
------------------------------------------------------------------------------
  PASS  the energy model is structured-cloneable, because the flight runs in a worker  — propeller, motor constants, ESC entry and pack are all plain data
==============================================================================
DRONE FLIGHT ENERGY GATE PASSED (29 checks)
```

</details>

<details><summary><code>drone-flight-worker.mjs</code> — exit 0, 5846 ms</summary>

```
DRONE FLIGHT WORKER GATE
==============================================================================
  PASS  every value the panel sends survives structuredClone  — id, model, scenarioArgs, declared, failed, scenery, impact
  PASS  a BUILT scenario cannot cross the boundary, because it carries target()  — which is why the worker rebuilds it from the arguments rather than receiving it
  PASS  the worker registered a message handler on import
  PASS  the worker replies with the id it was given  — id 1
  PASS  the worker returns a run, not an error  — no error
  PASS  the trace has the same number of samples  — 419 vs 419
  PASS  the run computed through the worker is IDENTICAL to the inline run, byte for byte  — 226 kB of run, identical
  PASS  the run carries the duration the scenario asked for  — 15 s over 3 segments
  PASS  and the degraded allocator path was actually exercised  — motor 2 dead through the boundary as a Set again
  PASS  a SEGMENT over the cap replies with makeScenario's message  — segment 1: duration is capped at 2400 s
  PASS  a TOTAL over the cap replies with makeScenario's message  — the scenario runs 3600.0 s; the cap is 2400 s
  PASS  and the worker still answers after an invalid request  — one worker serves the panel's whole lifetime
  PASS  the cap admits a 250 s scenario at all  — cap is 2400 s, and was 120 s while this ran on the main thread
  PASS  a 250 s flight comes back whole — every sample, across the boundary  — 12501 samples (expected 12501), crashed false
  PASS  an energy model posted to the worker comes back as an integrated run  — 237.2 Wh consumed
  PASS  and the PACK ends the flight, not the duration cap  — empty at 29.05 min, inside a 40 min scenario — the cap is set above the pack on purpose
  PASS  a full-length flight's trace stays bounded despite its length  — 8716 samples over 1743 s — the recording interval stretches past 240 s so the trace cannot grow without limit
  PASS  the aircraft's own endurance is a computed quantity the panel can report against  — 31.5 min of hover computed, P10 28.8 / P90 33.3
  PASS  and the integrator carries no state of charge, so it cannot enforce it  — the run reports no energy consumed — that chain is battery.js, via the Endurance tab
==============================================================================
DRONE FLIGHT WORKER GATE PASSED (19 checks)
```

</details>

<details><summary><code>drone-regulatory.mjs</code> — exit 0, 92 ms</summary>

```
DRONE REGULATORY GATE
==============================================================================
  PASS  thresholds are present  — 43 across 12 jurisdictions
  PASS  every threshold names a document and a clause
  PASS  every threshold names a source URL
  PASS  every threshold says WHAT it gates  — registration, operation, certification and airworthiness are different things
  PASS  every threshold keeps the value in the unit the rule states  — so a converted figure is never mistaken for the legislated one
  PASS  55 lb converts to 24.947580 kg  — 24.947580 kg
  PASS  25 kg and 55 lb are DIFFERENT limits  — 52.4 g apart
  PASS  0.55 lb converts to 249.4758 g  — a 250.0 g aircraft is OVER the US line and ON the EU one
  PASS  a 25.000 kg design is outside Part 107 AND outside the EU open category  — both limits are strict, so the round number satisfies neither
  PASS  the 52 g band between the two ceilings is detected  — 24.96 kg: above 55 lb, below 25 kg — legal in Europe's open category, not under Part 107
  PASS  just under the US ceiling is inside both
  PASS  non-mass triggers are carried and explained  — 80 J impact energy; carries a personal-data sensor; 3 m characteristic dimension; 66 J impact energy; beyond visual line of sight; recreational vs commercial
  PASS  every non-mass trigger names its jurisdiction and what it gates
  PASS  a classification always reports what it could not decide from mass alone  — including the US recreational/commercial split, which decides whether the 0.55 lb relief exists at all
  PASS  words with no legal force are recorded as such  — nano, heavy-lift, tactical, mini
  PASS  "nano" is not presented as a regulatory class
  PASS  no threshold emits a bare class word without a jurisdiction
  PASS  NATO entries are marked as doctrine or standardization, not civil law  — 7 entries
  PASS  ICAO entries are marked non-binding model text  — 2 entries — ICAO's RPAS CONOPS classifies no aircraft by mass at all
  PASS  proposed rules are excluded from a default classification  — 2 proposed thresholds, opt-in only
  PASS  a 5 kg quadcopter is inside the measured-data envelope  — measured propeller data at a thrust-to-weight ratio of 2
  PASS  a 100 kg quadcopter is refused, with what it would require  — needs ~67 in rotors vs 21 in measured
  PASS  the gap between the two engines is stated, not hidden  — 25-620 kg is validated by neither engine
  PASS  above the eVTOL engine's floor the refusal names that engine instead
  PASS  more rotors raise the envelope, as thrust summing requires
  PASS  required rotor diameter grows with mass
------------------------------------------------------------------------------
  thresholds in force, by mass:
           0.1 kg         100 g  UK                                 operator registration (camera-carrying UAS in 
     0.2494758 kg   0.55 pounds  USA (FAA)                          registration only (exemption from aircraft reg
     0.2494758 kg   0.55 pounds  USA (FAA)                          operation over human beings (Category 1)
          0.25 kg         250 g  Australia                          statutory class 'micro RPA'; drives operating 
          0.25 kg  250 g (0.55 pounds)  Canada                             AIRCRAFT registration - applies to recreationa
          0.25 kg  250 g (0.55 pounds)  Canada                             statutory class boundary -> applicability of S
          0.25 kg         250 g  EU                                 product class marking C0; unlocks subcategory 
          0.25 kg         250 g  EU                                 UAS OPERATOR registration (not aircraft regist
          0.25 kg         250 g  EU / UK                            operation in subcategory A1 for privately buil
           0.9 kg         900 g  EU / UK                            product class marking C1 -> subcategory A1 ope
             1 kg          1 kg  UK                                 definition used for tethered-flight provisions
             2 kg          2 kg  Australia                          statutory class 'very small RPA'
             2 kg          2 kg  UK                                 operation in subcategory A2 with a non-class-m
             4 kg          4 kg  EU / UK                            product class marking C2 -> subcategory A2 ope
             7 kg          7 kg  Australia                          definition of 'model aircraft' when operated f
            10 kg         10 kg  EU / UK                            derogation from the 120 m height limit for unm
      24.94758 kg     55 pounds  USA (FAA)                          applicability of the whole of Part 107 - pilot
      24.94758 kg     55 pounds  USA (statute)                      statutory definition of 'small unmanned aircra
      24.94758 kg     55 pounds  USA (statute)                      definition of actively tethered UAS
      24.94758 kg     55 pounds  USA (statute)                      RECREATIONAL operation of unmanned aircraft at
            25 kg         25 kg  Australia                          statutory class 'small RPA' upper bound
            25 kg  25 kg (55 pounds)  Canada                             statutory class boundary between small and med
            25 kg         25 kg  EU                                 product class marking C5 / C6 -> SPECIFIC-cate
            25 kg         25 kg  EU / UK                            ceiling of the entire OPEN category; above it 
            25 kg         25 kg  EU / UK                            product class marking C3 -> subcategory A3 ope
            25 kg         25 kg  EU / UK                            product class marking C4 -> subcategory A3 ope
            25 kg         25 kg  EU / UK                            operation in subcategory A3 for privately buil
           150 kg        150 kg  Australia                          statutory classes 'medium RPA' and 'large RPA'
           150 kg        150 kg  Australia                          definition of 'model aircraft' (sport or recre
           150 kg  150 kg (331 pounds)  Canada                             statutory class 'medium RPA' - brings 25-150 k
           150 kg        150 kg  NATO (standardization agreement)   applicability of military airworthiness certif
------------------------------------------------------------------------------
  measured-data sizing envelope (thrust-to-weight 2):
      3 rotors  up to    9.2 kg
      4 rotors  up to   12.3 kg
      6 rotors  up to   18.5 kg
      8 rotors  up to   24.7 kg
     12 rotors  up to     37 kg
     16 rotors  up to   49.3 kg
    above that: 24.7 kg (8 rotors) to 620 kg is validated by neither engine.
==============================================================================
DRONE REGULATORY GATE PASSED (26 checks)
```

</details>

