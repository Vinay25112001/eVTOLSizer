/* =====================================================================
   DRONE COAXIAL PAIR — the plan (pure: no React, no DOM)
   =====================================================================
   A coaxial frame carries two rotors on each arm, one above the other.
   The sizer treats them as two isolated rotors: each carries its share of
   the weight at the power the measured (isolated-propeller) data give,
   and Risks lists that as high ("coaxial-unmodelled", risk.js). This plan
   works out, by momentum theory, what that leaves out at the sized hover:
   the lower rotor works in the upper rotor's wake, so the pair needs more
   power for its thrust than two rotors apart. It sets the estimate beside
   one published measurement. Every number, sentence and colour slot the
   panel shows is made here; CoaxialPairView.jsx only draws it.

   Analysis only: the sizing does not read it.

   WHERE EACH FIGURE COMES FROM, by its basis tag (as the other panels'):
     sized     the sizer's result, read through droneSized()
     source    a published value or a published table
     derived   worked out here from those, the rule beside it
     assumed   a choice this view makes where nothing is published
     drawn     sized by nothing: the shapes and the layout

   THE MOMENTUM MODEL. Yang et al., "Sizing of Multicopter Air Taxis -
   Weight, Endurance, and Range", Aerospace 2024, 11(3), 200,
   doi 10.3390/aerospace11030200 (CC BY 4.0), section 2.2, Eqs. 29-39 and
   Figure 5, read on the publisher's page 2026-12-28. The upper rotor (thrust
   T, induced velocity u_up, T = 2 rho A u_up^2, Eq. 29) is in free air; its
   wake has contracted to half the disc area by the lower rotor, so the
   inner half of the lower disc meets 2 u_up and the outer half still air.
   The lower rotor (thrust a T) adds u_lo over its whole disc. Momentum
   (Eq. 30) and energy (Eq. 31) across the pair give the quadratic of
   Eq. 36 and its root, Eq. 37:
       u_lo / u_up = (-1 - 2a + sqrt(4a^3 + 8a^2 + 4a + 1)) / (2a).
   The lower rotor's power is a T (u_up + u_lo) (the line above Eq. 38).

   THE PRINTED EQ. 39 CARRIES AN ALGEBRA SLIP, AND THIS PLAN DOES NOT USE
   IT. Eq. 38's first two lines are a [1 + (Eq. 37 ratio)] P_up, which is
   (1/2)(sqrt(1 + 4a(1 + a)^2) - 1) P_up. Its third line prints
   (1/2) a (sqrt(...) - 1) P_up: one factor a too many, and Eq. 39,
       kappa = (1 + (1/2) a (sqrt(X) - 1)) / (1 + a sqrt(a)),
   inherits it. The corrected factor is
       kappa = (1 + sqrt(X)) / (2 (1 + a^1.5)),   X = 1 + 4a(1 + a)^2.
   Three things in the same paper follow the corrected one and not the
   printed one: Figure 5 (1.00 at a = 0, a peak near 1.28 just past a = 1,
   about 1.22 at a = 2.5; the printed form gives 2.75 there), the sentence
   "If the lower rotor thrust is a typical value at 80% ... the power of the
   contra system is 27% higher" (corrected 1.274, printed 1.136), and its
   worst case of 28% at equal thrust, where the two forms meet (1.281).
   The printed form also falls below 1 for a under about 0.54 (0.954 near
   a = 0.3), a pair that beats two rotors apart, which momentum theory
   cannot give. A third
   source agrees: Brazinskas et al. (below) quote 1.26 for the torque-
   balanced pair, and the corrected form gives 1.2657 where the two powers
   are equal (a = 0.6956); the printed form gives 1.07 there.

   THE REFERENCE THE SIZER USES. kappa compares the pair with two isolated
   rotors carrying the SAME two thrusts. The sizer has two isolated rotors
   sharing the pair's thrust EQUALLY. Against that reference the pair needs
       r(a) = (1 + sqrt(X)) / (sqrt(2) (1 + a)^1.5)
   times the ideal power (derived here from Eqs. 29 and 38: the pair's power
   is P_up (1 + sqrt(X)) / 2 with T_up = T_pair / (1 + a)). r is flat: 1.280
   at its least (a = 0.843), 1.281 at equal thrust and at equal power, 1.288
   at a = 0.5 and 1.283 at a = 1.2. So the estimate barely depends on a split
   nobody publishes for these frames.

   THE ESTIMATE. The extra ideal power is (r - 1) times the ideal power of
   two isolated rotors at the sized hover, 2 T^1.5 / sqrt(2 rho A) per pair.
   It is added to the sizer's shaft power for the pair with the profile
   power unchanged, Leishman's way of applying an interference factor to
   the induced power alone (cited by Yang and by Brazinskas; the book was
   not read for this change). As a share of the sizer's shaft power that is
   (r - 1) FM, FM the sizer's own figure of merit at hover.

   THE MEASUREMENT. Brazinskas, Prior and Scanlan, "An Empirical Study of
   Overlapping Rotor Interference for a Small Unmanned Aircraft Propulsion
   System", Aerospace 2016, 3(4), 32, doi 10.3390/aerospace3040032 (CC BY),
   read on the publisher's page 2026-12-28. One pair of T-Motor 16 x 5.4
   propellers (0.4064 m), torque balanced by the lower rotor's speed, at
   8 N and 15 N in all, z/D 0.05 to 0.85. Their loss is a figure-of-merit
   ratio (Eq. 6) whose two figures share one numerator (Eqs. 5 and 7), the
   isolated pair at half the thrust each, so it converts exactly to the
   reference above: power ratio = 1 / (1 - loss). They measured about 22%
   for z/D above 0.25 (x 1.28) and 26% at z/D = 0.05 (x 1.35; their
   abstract says 27%, x 1.37); the upper rotor carried more thrust than the
   lower at every spacing; two co-rotating rotors did about 4% worse than
   a contra-rotating pair.
   ===================================================================== */
import { convertDisplay, convertText, annotateText } from "../../../lib/units.js";

export const COAX_TITLE = "Coaxial pair — the lower rotor in the upper rotor's wake, and the hover power the sizer leaves out";
export const COAX_CAVEAT = "Analysis only. The sizer treats each coaxial pair as two isolated rotors, and Risks lists that as high. "
  + "This panel estimates by momentum theory what that leaves out at the sized hover and sets it beside one measured pair; "
  + "the sizing does not read it.";

export const SOURCES = Object.freeze({
  yang: "Yang et al., Aerospace 2024, 11(3), 200, doi 10.3390/aerospace11030200, section 2.2, Eqs. 29-39 and Figure 5 (CC BY 4.0)",
  brazinskas: "Brazinskas, Prior & Scanlan, Aerospace 2016, 3(4), 32, doi 10.3390/aerospace3040032 (CC BY)",
  frames: "the frame's motor table (src/data/drone-frames.js, ArduPilot's)",
});

/* The measured pair, as published (Brazinskas et al. 2016, Conclusions and abstract). */
export const MEASURED = Object.freeze({
  propeller: "T-Motor 16 x 5.4", diameterM: 0.4064, thrustsN: Object.freeze([8, 15]), zOverD: Object.freeze([0.05, 0.85]),
  lossAbove025: 0.22, lossAt005: 0.26, lossAt005Abstract: 0.27, kIntTorqueBalanced: 1.26, coRotatingWorse: 0.04,
});
/* Their figure-of-merit loss as a power ratio against two isolated rotors at half the thrust each (their Eqs. 5-7). */
export const lossToPowerRatio = (loss) => 1 / (1 - loss);

/* ── The momentum model (Yang Eqs. 29-38) ── */
const X = (a) => 1 + 4 * a * (1 + a) ** 2;
/* Eq. 37: the lower rotor's own induced velocity over the upper's. At a = 0 the root is 0/0; its limit is 0. */
export function lowerInflowRatio(a) {
  if (!(a > 0)) return 0;
  return (-1 - 2 * a + Math.sqrt(X(a))) / (2 * a);
}
/* Eq. 38, lines 1-2, simplified: the lower rotor's ideal power over the upper's. */
export const lowerPowerRatio = (a) => (a > 0 ? (Math.sqrt(X(a)) - 1) / 2 : 0);
/* Eq. 39, corrected (see the header): against two isolated rotors carrying the same two thrusts. */
export const kappaInt = (a) => (1 + lowerPowerRatio(a)) / (1 + Math.max(0, a) ** 1.5);
/* Against two isolated rotors sharing the pair's thrust equally (the sizer's reference). */
export const pairPowerRatio = (a) => (1 + Math.sqrt(X(Math.max(0, a)))) / (Math.SQRT2 * (1 + Math.max(0, a)) ** 1.5);
/* Where the two ideal powers are equal: lowerPowerRatio(a) = 1, i.e. a (1 + a)^2 = 2. Bisection: the left side rises. */
export function equalPowerRatio() {
  let lo = 0, hi = 2;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (m * (1 + m) ** 2 < 2) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/* The flow of one pair at total thrust Tpair, split a = T_lo / T_up, in air of density rho through discs of area A. */
export function pairFlow(Tpair, a, rho, A) {
  const Tup = Tpair / (1 + a), Tlo = a * Tup;
  const uUp = Math.sqrt(Tup / (2 * rho * A));          // Eq. 29
  const uLo = lowerInflowRatio(a) * uUp;                // Eq. 37
  const wLo = (2 * ((1 + a) * uUp + a * uLo)) / (1 + a); // Eq. 34
  const mdot = rho * A * (uUp + uLo);                   // the mass flow through the lower disc (Eq. 30's right side)
  const pUp = Tup * uUp, pLo = Tlo * (uUp + uLo);
  return {
    Tup, Tlo, uUp, uLo, wLo, mdot, pUp, pLo, pPair: pUp + pLo,
    core: 2 * uUp + uLo, outer: uLo,
    /* The combined far wake: the mass flow at w_lo fills an area mdot / (rho w_lo). */
    farAreaFraction: (uUp + uLo) / wLo,
  };
}

/* ── The sized design ── */
export const COAX_FIELDS = Object.freeze({ result: ["status", "rotors", "hover", "rho"], selection: ["propeller"] });
export function droneSized(design, part, key) {
  if (!COAX_FIELDS[part]?.includes(key)) throw new Error(`coaxial-pair: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

export const COAX_CHOICES = Object.freeze({
  split: Object.freeze([["equal", "Equal thrust (as the sizer has it)"], ["power", "Equal power (torque balance at one speed)"]]),
});
export const COAX_DEFAULTS = Object.freeze({ split: "equal" });
/* The curve's range is Yang's Figure 5's; the ratio axis holds the curves (√2 at a = 0 at most) and the measured lines. */
export const CURVE = Object.freeze({ aMax: 2.5, steps: 100, yMin: 1.0, yMax: 1.45 });

export const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const pct = (x, dp = 1) => `${fixed(100 * x, dp)} %`;

/* The pairs on the frame, from the airframe builder: each arm's rotors and the ways they turn. */
export function pairsOf(airframe) {
  const arms = new Map();
  for (const r of airframe?.rotors ?? []) {
    if (!arms.has(r.armIndex)) arms.set(r.armIndex, []);
    arms.get(r.armIndex).push(r);
  }
  return [...arms.values()].map((rs) => ({ motors: rs.map((r) => r.motor), rotations: rs.map((r) => r.rotation), contra: new Set(rs.map((r) => r.rotation)).size > 1 }));
}

export function coaxialPairPlan(design, airframe, settings = {}, system = "SI") {
  const st = { ...COAX_DEFAULTS, ...settings };
  if (!COAX_CHOICES.split.some(([k]) => k === st.split)) st.split = COAX_DEFAULTS.split;
  const status = droneSized(design, "result", "status");
  if (status !== "converged") {
    return { ready: false, kind: "unsized", text: "The coaxial pair is worked out for a converged design. Close the sizing (Review & fly shows why it has not) and it appears here." };
  }
  if (!airframe) {
    return { ready: false, kind: "noframe", text: "Pick a frame whose motor count matches the design's rotors; the pair is read from the airframe the Build tab lays out." };
  }
  if (!airframe.isCoaxial) {
    return { ready: false, kind: "coplanar", text: `This frame carries one rotor on each of its ${airframe.arms} arms, so no rotor works in another's wake and nothing here applies. `
      + "Pick a coaxial frame (OCTAQUAD or DODECAHEXA, two rotors on each arm) to see the pair." };
  }
  if (airframe.motorsPerArm !== 2) {
    return { ready: false, kind: "stack", text: `This frame stacks ${airframe.motorsPerArm} rotors on an arm; the momentum model here is for two.` };
  }
  const f = (v, dp, unit) => shown(v, dp, unit, system), T = (s) => convertText(s, system), Q = (s) => annotateText(s, system);
  const H = droneSized(design, "result", "hover"), rho = droneSized(design, "result", "rho");
  const N = droneSized(design, "result", "rotors"), prop = droneSized(design, "selection", "propeller");
  const D = prop.diameterM, R = D / 2, A = Math.PI * R * R, arms = airframe.arms;
  const Tr = H.thrustPerRotorN, Pr = H.shaftPowerW, FM = H.figureOfMerit, Tpair = 2 * Tr;
  const aPower = equalPowerRatio();
  const a = st.split === "power" ? aPower : 1;
  const flow = pairFlow(Tpair, a, rho, A);
  const k = kappaInt(a), r = pairPowerRatio(a);
  /* The ideal power of two isolated rotors sharing the pair's thrust equally, and what the pair needs over it. */
  const pIdealIso = 2 * Tr ** 1.5 / Math.sqrt(2 * rho * A);
  const extraPair = (r - 1) * pIdealIso, sizerPair = 2 * Pr;
  const extraShare = extraPair / sizerPair;
  const extraDrone = arms * extraPair, sizerDrone = N * Pr;
  const zD = airframe.coaxialSpacingM / D;
  const pairs = pairsOf(airframe), contra = pairs.every((p) => p.contra), coRot = pairs.every((p) => !p.contra);
  const turn = contra ? "contra-rotating" : coRot ? "co-rotating" : "mixed";
  const meas = { above: lossToPowerRatio(MEASURED.lossAbove025), at005: lossToPowerRatio(MEASURED.lossAt005), at005Abstract: lossToPowerRatio(MEASURED.lossAt005Abstract) };
  /* The range's ends count as in it: a spacing declared as 0.05 D comes back as 0.0499... */
  const inMeasured = zD >= MEASURED.zOverD[0] - 1e-9 && zD <= MEASURED.zOverD[1] + 1e-9;
  const flatRegion = zD > 0.25;

  const facts = [];
  /* `how` is the page's own prose unless it is quoted (q): a figure from a document stays as printed (annotateText). */
  const fact = (key, label, value, how, basis, q = false) => facts.push({ key, label, value: T(value), how: q ? Q(how) : T(how), basis });
  fact("pairs", "Pairs", `${arms} arms × 2 rotors · ${turn}`, `${SOURCES.frames}, grouped by arm; ${pairs.map((p) => `${p.motors.join("+")} ${p.rotations.join("/")}`).join(", ")}`, "source");
  fact("spacing", "Rotor spacing", `${f(airframe.coaxialSpacingM * 1000, 0, "mm")} · z/D ${fixed(zD, 2)}`,
    airframe.coaxialSpacingIsDeclared ? "declared for this airframe" : "the airframe builder's 0.7 R (geometry3d.js): no vendor in its survey publishes a spacing", airframe.coaxialSpacingIsDeclared ? "source" : "assumed");
  fact("thrust", "Pair thrust at hover", f(Tpair, 2, "N"), `twice the sizer's ${fixed(Tr, 2)} N per rotor`, "sized");
  fact("disc", "Disc", `${f(D * 1000, 0, "mm")} · ρ ${fixed(rho, 3)} kg/m³`, `${prop.label ?? prop.id}; the sizer's air density`, "sized");
  fact("split", "Thrust split T_lo/T_up", fixed(a, 3), st.split === "power"
    ? "where the two ideal powers are equal: a(1 + a)² = 2 (Eq. 38 with P_lo = P_up); at one rotor speed that is torque balance"
    : "as the sizer has it: both rotors the same thrust", st.split === "power" ? "assumed" : "sized");
  fact("uup", "Upper rotor's induced velocity", f(flow.uUp, 2, "m/s"), "u_up = √(T_up / 2ρA), Yang Eq. 29", "derived");
  fact("ulo", "Lower rotor's own induced velocity", f(flow.uLo, 2, "m/s"), `u_lo / u_up = ${fixed(lowerInflowRatio(a), 3)}, Yang Eq. 37`, "derived");
  fact("core", "Upper wake at the lower disc", f(flow.core, 2, "m/s"), "2 u_up + u_lo over the inner half of the disc (radius R/√2): the model's wake, fully contracted by the lower rotor", "assumed");
  fact("far", "Far wake", f(flow.wLo, 2, "m/s"), `Yang Eq. 34; it fills ${pct(flow.farAreaFraction, 0)} of one disc`, "derived");
  fact("kappa", "Interference factor κ", `× ${fixed(k, 3)}`, "against two isolated rotors carrying the same two thrusts: Yang Eq. 39 corrected, (1 + √X) / 2(1 + a^1.5), X = 1 + 4a(1 + a)²", "derived");
  fact("ratio", "Pair against the sizer's reference", `× ${fixed(r, 3)}`, "against two isolated rotors sharing the thrust equally: (1 + √X) / √2(1 + a)^1.5; 1.280 at its least, 1.288 at a = 0.5", "derived");
  fact("sizer", "The sizer's shaft power, one pair", f(sizerPair, 1, "W"), `two isolated rotors at ${f(Pr, 1, "W")} each, figure of merit ${fixed(FM, 3)}`, "sized");
  fact("extra", "Extra ideal power, one pair", `${f(extraPair, 1, "W")} (+${pct(extraShare)})`, "(r − 1) × 2T^1.5/√(2ρA), added to the induced power alone; a real rotor's induced losses would add to it", "derived");
  fact("drone", "The whole drone at hover", `${f(sizerDrone + extraDrone, 0, "W")} against ${f(sizerDrone, 0, "W")}`, `${arms} pairs: +${f(extraDrone, 0, "W")} shaft power the sizer does not book`, "derived");
  fact("measured", "Measured: one 16-inch pair", `× ${fixed(meas.above, 2)} · × ${fixed(meas.at005, 2)} at z/D 0.05`,
    `${MEASURED.propeller}, torque balanced, 8 N and 15 N: ${pct(MEASURED.lossAbove025, 0)} figure-of-merit loss above z/D 0.25, ${pct(MEASURED.lossAt005, 0)} at 0.05 (${pct(MEASURED.lossAt005Abstract, 0)} in the abstract); as a power ratio 1/(1 − loss)`, "source", true);
  fact("swirl", "Co-rotating pair", `${pct(MEASURED.coRotatingWorse, 0)} worse`, `measured against the contra-rotating pair; momentum theory has no swirl, so the factor above is the same either way${coRot ? ". This frame's pairs co-rotate" : ""}`, "source");

  const notes = [
    "The printed Eq. 39 carries an algebra slip: the last line of Eq. 38 has one factor T_lo/T_up too many, and Eq. 39 inherits it. "
      + "The panel uses the corrected form, which the paper's own Figure 5 and its 27 % at a split of 0.8 follow; at equal thrust the two forms meet at 28 %.",
    `The model has the upper wake fully contracted by the lower disc. The measured loss was flat above z/D 0.25 and rose below it; this frame's z/D is ${fixed(zD, 2)}, ${!inMeasured ? "outside the measured range" : flatRegion ? "in the flat region" : "below it, where the loss rises"}.`,
    T(`Momentum theory adds ${pct(extraShare)} to this drone's hover shaft power; the measured pair needed ${pct(meas.above - 1, 0)} more. `)
      + Q(`The measurement is one propeller family at ${MEASURED.thrustsN.map((t) => `${t} N`).join(" and ")} in all`)
      + T(`, and this drone's pair carries ${fixed(Tpair, 1)} N.`),
    "In the measurement the upper rotor carried more thrust than the lower at every spacing; the sizer has the two equal. The pair's factor hardly moves with the split (the curve's flat top), so the estimate does not rest on it.",
    "Nothing here changes the sizing: Risks keeps \"coaxial-unmodelled\", and the hover power, current and endurance elsewhere are the sizer's, for isolated rotors.",
  ];

  const curve = [];
  for (let i = 0; i <= CURVE.steps; i++) {
    const x = (CURVE.aMax * i) / CURVE.steps;
    const kx = kappaInt(x), px = pairPowerRatio(x);
    curve.push({ a: x, kappa: kx, pair: px, tip: [`T_lo / T_up ${fixed(x, 3)}`, `κ × ${fixed(kx, 3)}`, `pair × ${fixed(px, 3)}`] });
  }
  const markers = [
    { key: "equal", a: 1, kappa: kappaInt(1), pair: pairPowerRatio(1), label: "equal thrust", on: st.split === "equal" },
    { key: "power", a: aPower, kappa: kappaInt(aPower), pair: pairPowerRatio(aPower), label: "equal power", on: st.split === "power" },
  ];
  const references = [
    { key: "above", value: meas.above, label: `measured, z/D > 0.25: × ${fixed(meas.above, 2)}` },
    { key: "at005", value: meas.at005, label: `measured, z/D 0.05: × ${fixed(meas.at005, 2)}` },
  ];

  const headline = `${arms} pairs: momentum theory puts each pair at × ${fixed(r, 3)} the ideal power of two rotors apart, `
    + `${f(extraDrone, 0, "W")} more shaft power at hover than the sizer books (+${pct(extraShare)}); one measured 16-inch pair needed +${pct(meas.above - 1, 0)}.`;

  return {
    ready: true, system, settings: st, splits: COAX_CHOICES.split, title: COAX_TITLE, caveat: COAX_CAVEAT, headline: T(headline),
    pair: { arms, rotors: N, D, R, A, rho, spacingM: airframe.coaxialSpacingM, zOverD: zD, turn, pairs },
    split: { key: st.split, a, aPower }, flow, kappa: k, ratio: r,
    power: { pIdealIso, extraPair, sizerPair, extraShare, extraDrone, sizerDrone },
    measured: meas, curve, markers, references,
    axis: {
      yMin: CURVE.yMin, yMax: CURVE.yMax, xLabel: "thrust split T_lo / T_up",
      yTicks: [1.0, 1.1, 1.2, 1.3, 1.4].map((v) => ({ v, label: `× ${fixed(v, 1)}` })),
      xTicks: [0, 0.5, 1, 1.5, 2, 2.5].map((v) => ({ v, label: fixed(v, v % 1 ? 1 : 0) })),
    },
    series: [
      { key: "kappa", name: "κ: against two rotors carrying the same two thrusts", short: "κ" },
      { key: "pair", name: "pair: against two rotors sharing the thrust equally (the sizer's)", short: "pair" },
    ],
    wakeLegend: [
      { key: "wake", text: "the upper rotor's wake: its inflow, and the inner half of the lower disc it covers" },
      { key: "outer", text: "the lower disc's outer ring, in still air" },
      { key: "far", text: "the combined far wake" },
    ],
    legendMeasured: `measured pair (Brazinskas et al. 2016), same reference as "pair"`,
    chartLabel: `The pair's power ratio against the thrust split, 0 to ${fixed(CURVE.aMax, 1)}. At this split, ${fixed(a, 3)}: κ × ${fixed(k, 3)}, pair × ${fixed(r, 3)}; measured × ${fixed(meas.above, 2)} above z/D 0.25 and × ${fixed(meas.at005, 2)} at 0.05.`,
    labels: {
      up: `upper · ${f(flow.Tup, 2, "N")}`, lo: `lower · ${f(flow.Tlo, 2, "N")}`,
      uUp: `u_up ${f(flow.uUp, 2, "m/s")}`, core: `2u_up + u_lo ${f(flow.core, 2, "m/s")}`, outer: `u_lo ${f(flow.uLo, 2, "m/s")}`,
      far: `far wake ${f(flow.wLo, 2, "m/s")}`, spacing: `z ${f(airframe.coaxialSpacingM * 1000, 0, "mm")} · z/D ${fixed(zD, 2)}`,
      disc: `D ${f(D * 1000, 0, "mm")}`,
    },
    /* Colour slots in the theme's categorical order, one meaning each in the panel: the factor κ and the pair ratio
       (the curves), and the upper rotor's wake (the drawing). The lower disc's outer ring, in still air, is muted ink. */
    colour: { kappa: 0, pair: 2, wake: 4 },
    facts, notes: notes.map((n, i) => (i === 2 ? n : T(n))),
  };
}
