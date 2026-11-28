/* =====================================================================
   MODULE 2 — WEIGHT AND THE STALL SPEED (content only)
   =====================================================================
   Why a heavier airplane stalls faster, by how much (the square-root
   rule), what wing loading has to do with it, what a published stall
   speed assumes, and how weight moves the manoeuvring speed. Words,
   citations and questions only; the figures are in figures.jsx, the
   arithmetic in ../../physics.js, the page in Lesson.jsx. The prose is
   our own explanation of the handbook material, never a copy of it.

   Every relation here follows from the lift equation the PHAK states on
   5-3 to 5-4 with L = W at the critical angle of attack. The handbooks
   say the direction of each effect (heavier → higher stalling speed,
   PHAK 10-2; VA depends on weight, AFH 5-19); the size of it is computed,
   not quoted. The Aircraft Sizer supplies only values already approved
   in training-context.js: weight, wing area, landing-flap CLmax and stall
   speed, and the limit load factor.
   ===================================================================== */

export const MODULE_ID = "weight-stall";
export const MODULE_TITLE = "Weight and the stall speed";
export const MODULE_BLURB = "Why a heavier airplane stalls at a higher speed, by how much, what a published stall speed assumes about weight, and why the manoeuvring speed is lower when the airplane is light.";

export const SECTIONS = Object.freeze([
  { id: "weight-lift", title: "1 · Weight sets the stall speed",
    refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }, { unit: "AFH-5-03", printed: "5-9", pdf: 114 }],
    body: [
      "In steady level flight lift equals weight. The wing makes the most lift it can at the critical angle of attack, where CL reaches CLmax. The 1-g stall speed is the speed at which even CLmax only just gives L = W.",
      "Set L = ½ ρ V² S CL equal to W with CL = CLmax and solve for V: Vs = √(2W / (ρ S CLmax)). Weight is under the square root. A heavier airplane needs more lift at the same critical angle, and the only way to get it is more speed.",
    ],
    keyIdea: "The critical angle of attack does not change with weight. The speed at which you reach it does." },
  { id: "sqrt-rule", title: "2 · The square-root rule",
    refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }, { unit: "PHAK-10-01", printed: "10-2", pdf: 246 }],
    body: [
      "Keep the wing, the flap setting and the air the same and change only the weight. Then Vs2 = Vs1 × √(W2 / W1).",
      "Because of the square root, the stall speed changes by roughly half the percentage of the weight change: 10 % lighter gives about 5 % slower, 21 % heavier gives 10 % faster. The PHAK lists a higher stalling speed among the effects of excess weight.",
    ],
    keyIdea: "Stall speed changes with the square root of weight: about half the percentage change." },
  { id: "wing-loading", title: "3 · Wing loading",
    refs: [{ unit: "PHAK-11-03", printed: "11-8", pdf: 264 }, { unit: "PHAK-5-02", printed: "5-4", pdf: 101 }],
    body: [
      "Wing loading is the weight divided by the wing area, W/S, in pounds per square foot. In the stall-speed relation W and S appear only as W/S, so two airplanes with the same wing loading and the same CLmax stall at the same speed, whatever their size.",
      "The PHAK notes that wing loading determines the landing speed. A larger wing for the same weight lowers W/S and the stall speed; a heavier load on the same wing raises both.",
    ],
    keyIdea: "Stall speed depends on weight through the wing loading W/S." },
  { id: "published", title: "4 · What a published stall speed assumes",
    refs: [{ unit: "PHAK-8-04", printed: "8-9", pdf: 211 }, { unit: "AFH-5-05", printed: "5-13", pdf: 118 }, { unit: "PHAK-10-01", printed: "10-2", pdf: 246 }],
    body: [
      "The airspeed indicator's arcs mark two stall speeds. VS0, the bottom of the white arc, is for small airplanes the stall speed in the landing configuration at the maximum landing weight. VS1, the bottom of the green arc, is for a specified configuration, usually flaps up, at the maximum takeoff weight.",
      "The AFH points out that a published 1-g stall speed holds only in 1-g flight, coordinated, at one weight (typically the maximum) and at one CG (typically the most forward). At a lower weight the real 1-g stall speed is lower than the published one; above the maximum weight it is higher.",
      "In flight the weight normally changes only as fuel burns. Avgas weighs about 6 lb per US gallon, so the airplane, and its stall speed, slowly come down during a flight.",
    ],
    keyIdea: "A published stall speed belongs to one weight. Lighter, it stalls slower; overloaded, faster." },
  { id: "weight-and-va", title: "5 · Weight, load factor and the manoeuvring speed",
    refs: [{ unit: "AFH-5-07", printed: "5-19", pdf: 124 }, { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }, { unit: "AFH-10-01", printed: "10-2", pdf: 211 }],
    body: [
      "Load factor and weight act the same way: the wing must make n × W of lift. So the stall speed is Vs at the reference weight × √(W / W_ref) × √n.",
      "The manoeuvring speed VA is where the stall boundary meets the limit load factor, VA = Vs × √n_limit. The limit load factor in g is the same at every weight, but a lighter airplane's stall speed is lower, so its stall boundary reaches the limit at a lower speed. The AFH stresses knowing how VA changes with weight. Flying light at the heavy-weight VA puts you above the light-weight VA, where the limit load can be reached before the wing stalls.",
    ],
    keyIdea: "VA falls with the square root of weight. A lighter airplane has a lower manoeuvring speed." },
  { id: "scenario", title: "6 · Scenario: flying light",
    refs: [{ unit: "AFH-5-07", printed: "5-19", pdf: 124 }, { unit: "PHAK-10-01", printed: "10-2", pdf: 246 }],
    body: ["The same trainer is flown solo with part of its fuel, 20 % below the design gross weight. The flaps, the CG range and the air are unchanged. Predict before you reveal."],
    keyIdea: "Lighter: lower stall speed, and a lower manoeuvring speed too." },
]);

export const SECTION_IDS = SECTIONS.map((s) => s.id);

/* What a published 1-g stall speed assumes (AFH 5-13), as the lesson
   lists it. */
export const PUBLISHED_ASSUMPTIONS = Object.freeze([
  "unaccelerated, 1-g flight",
  "coordinated flight, ball centred",
  "one weight, typically the maximum",
  "one CG position, typically the most forward",
]);

/* Knowledge check. Every numeric answer is recomputed independently in
   validation/pilot-training.mjs. */
export const QUESTIONS = Object.freeze([
  { id: "q-heavy-why", kind: "choice", refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }, { unit: "AFH-5-03", printed: "5-9", pdf: 114 }],
    prompt: "Why does a heavier airplane stall at a higher airspeed?",
    options: ["Extra weight lowers the critical angle of attack", "It needs more lift, and at the same critical angle of attack that needs more speed",
              "Extra weight reduces CLmax", "It does not; the stall speed is fixed for each airplane"],
    answer: 1, explain: "The critical angle and CLmax are unchanged. L = W needs more lift, and at CLmax that means a higher V." },
  { id: "q-vs-lighter", kind: "numeric", refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }],
    prompt: "An airplane stalls at 50 kt at 2,400 lb. Same flaps and CG: what is its stall speed at 2,000 lb (kt, one decimal)?", unit: "kt",
    answer: 50 * Math.sqrt(2000 / 2400), tolerance: 0.5, explain: "Vs = 50 × √(2,000 / 2,400) = 45.6 kt." },
  { id: "q-pct-heavier", kind: "numeric", refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }, { unit: "PHAK-10-01", printed: "10-2", pdf: 246 }],
    prompt: "The weight goes up by 21 %. By what percentage does the 1-g stall speed go up?", unit: "%",
    answer: 100 * (Math.sqrt(1.21) - 1), tolerance: 0.5, explain: "√1.21 = 1.10, so the stall speed rises 10 %, about half the weight change." },
  { id: "q-vs1-weight", kind: "choice", refs: [{ unit: "PHAK-8-04", printed: "8-9", pdf: 211 }],
    prompt: "For most airplanes, VS1 (the bottom of the green arc) is the power-off stall speed in a specified configuration at…",
    options: ["the maximum takeoff weight", "the empty weight", "the average weight on a typical flight", "the maximum landing weight with full flaps"],
    answer: 0, explain: "VS1 is given at the maximum takeoff weight; VS0, the landing-configuration stall speed, at the maximum landing weight." },
  { id: "q-published", kind: "choice", refs: [{ unit: "AFH-5-05", printed: "5-13", pdf: 118 }],
    prompt: "A published level-flight 1-g stall speed is valid…",
    options: ["at any weight, since the critical angle of attack never changes", "only in 1-g coordinated flight, at one weight and one CG position",
              "in any coordinated turn below 30° of bank", "only at sea level"],
    answer: 1, explain: "The AFH lists 1-g, coordinated flight, one weight (typically the maximum) and one CG (typically the most forward)." },
  { id: "q-fuel-burn", kind: "numeric", refs: [{ unit: "PHAK-10-01", printed: "10-2", pdf: 246 }, { unit: "PHAK-5-02", printed: "5-4", pdf: 101 }],
    prompt: "A trainer weighs 2,400 lb and stalls at 48 kt with landing flaps. It burns 30 US gallons of avgas (6 lb/gal). Its landing-flap stall speed is now (kt, one decimal)…", unit: "kt",
    answer: 48 * Math.sqrt((2400 - 30 * 6) / 2400), tolerance: 0.5, explain: "30 gal × 6 lb = 180 lb, so 2,220 lb; Vs = 48 × √(2,220 / 2,400) = 46.2 kt." },
  { id: "q-va-lighter", kind: "choice", refs: [{ unit: "AFH-5-07", printed: "5-19", pdf: 124 }, { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }],
    prompt: "Compared with its value at the maximum weight, the manoeuvring speed VA at a lighter weight is…",
    options: ["higher", "lower", "the same: VA is a structural speed and does not depend on weight", "lower only at high altitude"],
    answer: 1, explain: "VA = Vs × √n_limit, and Vs is lower at a lighter weight, so VA is lower too." },
  { id: "q-va-number", kind: "numeric", refs: [{ unit: "AFH-5-07", printed: "5-19", pdf: 124 }, { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }],
    prompt: "An airplane's VA is 105 kt at 2,550 lb. On the stall-boundary model, what is it at 2,100 lb (kt, nearest knot)?", unit: "kt",
    answer: 105 * Math.sqrt(2100 / 2550), tolerance: 1, explain: "VA scales like Vs: 105 × √(2,100 / 2,550) = 95 kt. In the airplane, use the VA your POH gives." },
]);

export const PASS_FRACTION = 0.75;

/* The scenario. The weight is a fraction of the design gross weight; the
   reveal computes each answer from physics.js and the test checks that
   the marked option agrees. */
export const SCENARIO = Object.freeze({
  weightFraction: 0.8,
  bankDeg: 60,
  predictions: [
    { id: "vs", prompt: "Stall speed, same flaps, compared with gross weight?", options: ["Unchanged", "About 5 % lower", "About 11 % lower", "About 20 % lower"], answer: 2 },
    { id: "va", prompt: "Manoeuvring speed VA?", options: ["Higher than at gross weight", "Lower than at gross weight", "Unchanged: VA is one fixed number"], answer: 1 },
    { id: "turn", prompt: "Stall speed in a level 60° turn at this weight, compared with the level-flight stall speed at gross weight?",
      options: ["About 41 % higher", "About 26 % higher", "About 13 % higher", "Unchanged"], answer: 1 },
  ],
});
