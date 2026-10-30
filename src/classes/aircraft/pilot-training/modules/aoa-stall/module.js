/* =====================================================================
   MODULE 1 — ANGLE OF ATTACK → LIFT → LOAD FACTOR → ACCELERATED STALL
   → V-n ENVELOPE (content only)
   =====================================================================
   The words, the citations and the questions. No JSX and no arithmetic:
   the figures live in figures.jsx, the calculations in ../../physics.js,
   and the page that joins them in Lesson.jsx. The prose is our own
   explanation of the handbook material, never a copy of it; each section
   names the units and pages it rests on (`refs`), which the Sources panel
   lists and validation/pilot-training.mjs checks against the source map.
   ===================================================================== */

export const MODULE_ID = "aoa-stall";
export const MODULE_TITLE = "Angle of attack, load factor and the accelerated stall";
export const MODULE_BLURB = "Why a wing stalls at an angle, not a speed; how a turn raises the load on the wing; and how that moves the stall speed and the edge of the V-n envelope.";

export const SECTIONS = Object.freeze([
  { id: "aoa", title: "1 · Why angle of attack matters",
    refs: [{ unit: "PHAK-5-01", printed: "5-2", pdf: 99 }, { unit: "PHAK-4-04", printed: "4-6", pdf: 93 },
           { unit: "PHAK-5-10", printed: "5-25", pdf: 122 }, { unit: "AFH-5-03", printed: "5-9", pdf: 114 }],
    body: [
      "The chord line is the straight line from the wing's leading edge to its trailing edge. The relative wind is the airflow the wing meets, opposite to its flight path. The angle between the two is the angle of attack (AOA).",
      "As the AOA increases, the lift coefficient CL increases, until the airflow can no longer follow the upper surface. That angle is the critical angle of attack, typically about 16° to 20° for light aircraft. Beyond it, CL falls and the wing stalls.",
      "A given wing always stalls at the same critical AOA, whatever its airspeed, weight, load factor or density altitude. Stalling is about angle. Low airspeed only matters because flying slowly makes you raise the AOA.",
    ],
    keyIdea: "A stall happens at the critical angle of attack, at any airspeed and in any attitude." },
  { id: "lift", title: "2 · The lift equation",
    refs: [{ unit: "PHAK-5-02", printed: "5-3 to 5-4", pdf: [100, 101] }],
    body: [
      "Lift depends on air density ρ, airspeed V, wing area S and the lift coefficient CL: L = ½ ρ V² S CL. Speed enters squared, so doubling the airspeed at the same AOA gives four times the lift.",
      "In level flight lift must equal weight. Slow down and V² falls, so CL, and with it the AOA, must rise to keep lift equal to weight. At some speed the required CL equals CLmax. That speed is the 1-g stall speed.",
    ],
    keyIdea: "Slower flight at the same weight needs a higher CL, which means a higher angle of attack." },
  { id: "load-factor", title: "3 · Bank angle and load factor",
    refs: [{ unit: "PHAK-5-13", printed: "5-33 to 5-34", pdf: [130, 131] }, { unit: "AFH-10-01", printed: "10-2", pdf: 211 }],
    body: [
      "Load factor n is the ratio of lift to weight. In straight and level flight it is 1, written 1 g.",
      "In a level turn the lift tilts with the wings. Only its vertical part holds the airplane up, so total lift has to grow to n = 1 / cos(bank). That is about 1.15 g at 30°, 1.41 g at 45° and 2 g at 60°, and it climbs very steeply beyond that.",
    ],
    keyIdea: "A coordinated level turn at 60° of bank doubles the load on the wing, whatever the aircraft." },
  { id: "accelerated-stall", title: "4 · The accelerated stall",
    refs: [{ unit: "PHAK-5-14", printed: "5-35", pdf: 132 }, { unit: "AFH-5-03", printed: "5-9", pdf: 114 },
           { unit: "AFH-5-07", printed: "5-19", pdf: 124 }, { unit: "PHAK-5-10", printed: "5-25", pdf: 122 }],
    body: [
      "Under load factor n the wing must make n times the lift. At any airspeed it needs a higher AOA than in level flight, so it reaches the critical AOA at a higher speed: Vs(n) = Vs(1 g) × √n.",
      "Bank does not stall the wing by itself. The extra lift the turn demands raises the AOA. A stall at more than 1 g is called an accelerated stall, and it can happen well above the published stall speed.",
    ],
    keyIdea: "Stall speed rises with the square root of the load factor: +41 % at 2 g." },
  { id: "vn", title: "5 · The V-n envelope",
    refs: [{ unit: "PHAK-5-15", printed: "5-37 to 5-38", pdf: [134, 135] }, { unit: "PHAK-5-13", printed: "5-33 to 5-34", pdf: [130, 131] },
           { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }],
    body: [
      "The V-n diagram plots airspeed against load factor. Its left edge is the stall boundary: at speed V the wing can produce at most n = (V/Vs)², so any point above that curve is aerodynamically out of reach.",
      "Its top edge is the limit load factor, the largest load the structure is designed to carry in service without damage. A 1.5 factor of safety sits above that. The curve meets the limit at the design manoeuvring speed, VA = Vs × √n_limit. Below VA, an abrupt full pull stalls the wing before the limit is reached. Above VA, the same pull can exceed the limit.",
    ],
    keyIdea: "Below VA the wing stalls before the structure is overloaded; above VA it may not." },
  { id: "scenario", title: "6 · Scenario: a 60° level turn",
    refs: [{ unit: "AFH-5-03", printed: "5-9", pdf: 114 }, { unit: "AFH-10-01", printed: "10-2", pdf: 211 }],
    body: ["You roll this aircraft into a coordinated, level 60° banked turn at its current weight and hold altitude. Predict the result before you reveal it."],
    keyIdea: "Weight sets the stall speed; bank sets the multiplier." },
]);

export const SECTION_IDS = SECTIONS.map((s) => s.id);

/* Knowledge check. Every answer is computed independently (see the test);
   no printed handbook figure that fails its own relation is used. */
export const QUESTIONS = Object.freeze([
  { id: "q-stall-cause", kind: "choice", refs: [{ unit: "PHAK-5-10", printed: "5-25", pdf: 122 }],
    prompt: "What makes a wing stall?",
    options: ["Exceeding the critical angle of attack", "Flying below the published stall speed", "Pitching the nose too high", "Banking more than 60°"],
    answer: 0, explain: "The critical AOA is fixed for a given wing; speed, attitude and bank only change how close you are to it." },
  { id: "q-lift-speed", kind: "choice", refs: [{ unit: "PHAK-5-02", printed: "5-4", pdf: 101 }],
    prompt: "At the same angle of attack and air density, airspeed doubles. Lift becomes…",
    options: ["Twice as large", "Four times as large", "Unchanged, because the AOA is the same", "Half as large"],
    answer: 1, explain: "L = ½ ρ V² S CL: lift goes with the square of the speed." },
  { id: "q-n-45", kind: "numeric", refs: [{ unit: "AFH-10-01", printed: "10-2", pdf: 211 }, { unit: "PHAK-5-13", printed: "5-34", pdf: 131 }],
    prompt: "Load factor in a coordinated level turn at 45° of bank (g, two decimals)?", unit: "g",
    answer: 1 / Math.cos(Math.PI / 4), tolerance: 0.02, explain: "n = 1 / cos 45° = 1.41 g." },
  { id: "q-vs-60", kind: "numeric", refs: [{ unit: "AFH-10-01", printed: "10-2", pdf: 211 }, { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }],
    prompt: "An airplane stalls at 50 kt in level flight. What is its stall speed in a coordinated level 60° turn (kt)?", unit: "kt",
    answer: 50 * Math.SQRT2, tolerance: 1, explain: "n = 2 at 60°, so Vs = 50 × √2 = 70.7 kt." },
  { id: "q-turn-cause", kind: "choice", refs: [{ unit: "PHAK-5-10", printed: "5-25", pdf: 122 }, { unit: "AFH-5-03", printed: "5-9", pdf: 114 }],
    prompt: "Why is the stall speed higher in a level turn?",
    options: ["The bank angle lowers the critical angle of attack", "The wing must produce more lift, so it needs a higher AOA at every speed and reaches the critical AOA sooner",
              "CLmax drops when the wings are not level", "The airplane is heavier in a turn"],
    answer: 1, explain: "The critical AOA and CLmax do not change; the lift required does (n × W), so the critical AOA is reached at a higher speed." },
  { id: "q-va-ratio", kind: "numeric", refs: [{ unit: "PHAK-5-14", printed: "5-35", pdf: 132 }, { unit: "PHAK-5-13", printed: "5-34", pdf: 131 }],
    prompt: "A normal-category airplane has a 3.8 g limit load factor. At what multiple of its 1-g stall speed does its stall boundary reach that limit (VA / Vs)?", unit: "× Vs",
    answer: Math.sqrt(3.8), tolerance: 0.02, explain: "On the stall boundary n = (V/Vs)², so V/Vs = √3.8 = 1.95." },
  { id: "q-vn-below-va", kind: "choice", refs: [{ unit: "PHAK-5-15", printed: "5-37", pdf: 134 }, { unit: "PHAK-5-14", printed: "5-35", pdf: 132 }],
    prompt: "Flying below the manoeuvring speed VA, a pilot pulls the control fully and abruptly. On the V-n diagram, what happens first?",
    options: ["The limit load factor is exceeded", "The wing reaches the stall boundary and stalls", "Nothing: below VA the load factor cannot rise", "The airplane reaches the never-exceed speed"],
    answer: 1, explain: "Below VA the stall boundary is under the limit line, so the wing stalls first. That is why the limit cannot be reached there by one abrupt full input." },
]);

export const PASS_FRACTION = 0.75;

/* The scenario's prediction choices; the reveal computes the answers. The
   load-factor choices are given as BANK ANGLES and the lesson shows the
   load factor each produces, so the choices come from n = 1/cos φ rather
   than from typed-in numbers. */
export const SCENARIO = Object.freeze({
  bankDeg: 60,
  predictions: [
    { id: "n", prompt: "Load factor?", optionBanks: [30, 45, 60, 70.5], answer: 2 },
    { id: "vs", prompt: "Stall speed compared with level flight?", options: ["Unchanged", "About +15 %", "About +41 %", "Doubled"], answer: 2 },
    { id: "risk", prompt: "Main risk if you keep pulling to hold altitude?", options: ["Exceeding the limit load factor", "An accelerated stall at a speed well above the 1-g stall speed", "None while above the published stall speed"], answer: 1 },
  ],
});

export const DISCLAIMER = "Educational content: our own interactive interpretation of FAA handbook material (FAA-H-8083-3C and FAA-H-8083-25C). It is not FAA-approved, certified or official training. Aircraft Sizer values are engineering estimates. For real flight planning and operation, use the approved POH/AFM, the operating limitations and current FAA guidance.";
