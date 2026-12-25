/* =====================================================================
   DRONE IN DETAIL · BUILD IT — the plan (pure: no React, no DOM, no three.js)
   =====================================================================
   The third view of the drone Build tab's "Drone in detail" panel
   (CHG-099): the sized drone put together on the bench one step at a
   time, each step saying what to do, the tools it needs, what to watch
   and where the instruction comes from, while the 3D view (inside-scene.js)
   brings that step's parts into place. The steps are written from the one
   design the drone studio reads (design-state.js) and the airframe the
   airframe builder lays out for it: its frame, its motor numbers and spin
   directions, its parts and their published facts.

   WHERE THE STEPS COME FROM. Each step names its sources (BUILD_SOURCES);
   the practice in them was read from these and is said here in our own
   words:
     ArduPilot Copter wiki, "Archived: DJI F330 FlameWheel QuadCopter
       Assembly": removable (blue) thread locker, sparingly on the frame
       screws and on each motor screw, all screws in loosely and then
       tightened, an arm at a time in one sitting; the speed controllers
       tied to the arms and their power leads soldered to the distribution
       board, pad and wire fluxed and heated with an iron hot enough for a
       board that soaks up heat, the joints covered; the flight controller
       on a vibration mount; the propellers right side up (printing on
       top) and not fitted until the setup asks for them.
     ArduPilot Copter wiki, "Connect ESCs and Motors": the spin check with
       no propellers on, the Mission Planner motor test and its lettered
       order, a motor reversed by swapping two of its three leads, and a
       blade's thicker leading edge moving the way it turns.
     PX4 User Guide (CC BY 4.0), "Actuator Configuration and Testing":
       propellers off before outputs are assigned or motors tested; which
       two motor leads are swapped does not matter. "Mounting the Flight
       Controller": as near the centre of gravity as it goes, top side up,
       the arrow to the front, mounted as its maker says against
       vibration. "Mounting a Compass (or GNSS/Compass)": as far from the motor and speed-
       controller power leads as it goes, on a pedestal on a multicopter,
       the marker to the front.
     Duckiedrone Operation Manual, Motors and ESCs, "Checkpoint": red
       leads on the board's + pads and black on its − pads, and no + pad
       joined to any − pad before a battery is first connected.
   The design gives the rest: the arm length, the motor numbers, spin
   directions and test order (ArduPilot's AP_MotorsMatrix.cpp, as
   src/data/drone-frames.js records it), and the parts with what their
   makers publish (the parts catalogue). Practice found only on hobby
   pages (a smoke stopper for the first power-up, a propeller wrench) is
   left out.

   Analysis only: nothing here changes the design or the sizing.
   ===================================================================== */
import { convertText, annotateText } from "../../../lib/units.js";
import { isFourInOne } from "../build-fly/build-steps.js";

export const BUILD_SOURCES = Object.freeze({
  f330: 'ArduPilot Copter wiki, "Archived: DJI F330 FlameWheel QuadCopter Assembly"',
  escs: 'ArduPilot Copter wiki, "Connect ESCs and Motors"',
  px4test: 'PX4 User Guide, "Actuator Configuration and Testing"',
  px4mount: 'PX4 User Guide, "Mounting the Flight Controller" and "Mounting a Compass (or GNSS/Compass)"',
  duckie: 'Duckiedrone Operation Manual, Motors and ESCs, "Checkpoint"',
  frames: "ArduPilot's motor table (AP_MotorsMatrix.cpp), as the app's frame list records it",
  catalogue: "the parts catalogue, from each maker's page",
  design: "the sized design and the airframe builder",
  drawing: "the app's drawing of the frame",
});

/* The tools, in the order the build first needs them. */
export const BUILD_TOOLS = Object.freeze({
  hex: "Small metric hex drivers",
  lock: "Blue removable thread locker",
  ties: "Cable ties",
  iron: "Soldering iron, adjustable",
  solder: "Rosin-core solder and flux",
  cover: "Liquid electrical tape or silicone",
  meter: "Multimeter",
  laptop: "Laptop with the ground-station software",
});

/* Every 3D group the airframe drawing (drone-parts.js) makes; each is brought in by one step. */
export const BUILD_GROUPS = Object.freeze(["plates", "standoffs", "arms", "motors", "escs", "pdb", "avionics", "gear", "cells", "pack", "payload", "props"]);

export const BUILD_CAVEAT = "A build order for the sized design, from published build guides and the parts' published facts. "
  + "Parts the app does not pick (the plates, standoffs, flight controller, GPS, receiver, distribution board and landing gear) "
  + "are drawn, and their steps say so. Nothing here changes the sizing.";
/* Drawing choices: how long a step's parts take to come in and the camera to move, how long Play holds a finished
   step, and how fast the motors turn in the motor check (slowly: the bell's top has six windows, and a faster turn
   would strobe and seem to run backwards). */
export const BUILD_TIMING = Object.freeze({ bringInS: 1.5, flyS: 0.9, holdS: 3.2, spinRevS: 0.5 });

/* The step that brings a drawn part in: the first whose list names the part's group (and, for the two plates,
   its name). -1 for a part no step brings in. */
export function stepOfItem(steps, groupKey, name) {
  return steps.findIndex((s) => s.adds.some((a) => a.group === groupKey && (!a.name || a.name === name)));
}
/* Which way the scene turns a motor's bell, about the motor's own axis, to show it turning as ArduPilot says seen
   from above: three.js turns a positive angle about +y anticlockwise seen from above, and a motor fitted under its
   arm is drawn upside down (its axis points down), which reverses that. */
export const capSpinSign = (rotation, upsideDown) => (rotation === "CCW" ? 1 : -1) * (upsideDown ? -1 : 1);
/* The part of the motor drawing (drone-parts.js motorModel) the motor check turns: the bell's top, a disc with six
   windows centred on the motor's axis, so that its turning shows. */
export const SPIN_PART = "bell-cap";

/* The only fields of the design this view reads. */
export const BUILD_FIELDS = Object.freeze({
  result: ["status", "massBreakdown"],
  selection: ["powerModule"],
  built: ["motor", "propeller", "esc", "pack"],
  v: ["payloadKg"],
});
export function buildField(design, part, key) {
  if (!BUILD_FIELDS[part]?.includes(key)) throw new Error(`build it: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

/* ── Words for the motors ── */
const SIDES = ["front", "front right", "right", "back right", "back", "back left", "left", "front left"];
/* A motor's place from its ArduPilot angle (clockwise from the nose): a side word when the angle is within
   18° of one of the eight, else the angle itself. */
export function placeWord(angleDeg) {
  const a = ((angleDeg % 360) + 360) % 360, k = a / 45, n = Math.round(k);
  if (Math.abs(k - n) < 0.4) return SIDES[n % 8];
  return `${Math.round(10 * (a > 180 ? 360 - a : a)) / 10}° ${a > 180 ? "left" : "right"} of the nose`;
}
export const andList = (xs) => (xs.length <= 1 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const turning = (rotors, rot) => rotors.filter((r) => r.rotation === rot).map((r) => r.motor).sort((a, b) => a - b);
const spinWord = (rot) => (rot === "CCW" ? "anticlockwise" : "clockwise");
const LETTERS = "ABCDEFGHIJKL";

/* ── The plan ── */
export function buildPlan(design, airframe, system = "SI") {
  const status = buildField(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The build is shown step by step once the sizing converges. Review & fly says why it has not." };
  if (!airframe)
    return { ready: false, kind: "no-airframe", text: "Pick a frame whose rotor count matches the sizing, and the build is shown here." };

  const T = (s) => convertText(s, system), Q = (s) => annotateText(s, system);
  const motor = buildField(design, "built", "motor"), prop = buildField(design, "built", "propeller");
  const esc = buildField(design, "built", "esc"), pack = buildField(design, "built", "pack");
  const pm = buildField(design, "selection", "powerModule");
  const packs = buildField(design, "result", "massBreakdown")?.packs ?? 1;
  const payloadKg = buildField(design, "v", "payloadKg");
  const rotors = [...airframe.rotors].sort((a, b) => a.motor - b.motor), n = rotors.length, arms = airframe.arms;
  const coax = !!airframe.isCoaxial, four = isFourInOne(esc), boards = Math.ceil(n / 4);
  const pmBoard = !four && /PDB/i.test(pm?.model ?? "");
  const escName = esc?.model ?? "speed controller", pmName = pm ? `${pm.manufacturer} ${pm.model}` : "power module";
  /* Only the design's own figures are converted to the page's units; a maker's text is quoted as printed (annotateText). */
  const mm = (m) => T(`${Math.round(m * 1000)} mm`);
  const listed = (part, maker) => (part?.connectors
    ? `${maker ?? part.manufacturer ?? "The maker"} lists the connectors: ${Q(part.connectors)}`
    : `The parts catalogue records no connector for the ${part?.model ?? "part"}.`);
  const place = (r) => placeWord(r.angleDeg);
  const ccw = andList(turning(rotors, "CCW")), cw = andList(turning(rotors, "CW"));
  const order = [...rotors].sort((a, b) => a.testingOrder - b.testingOrder).map((r) => r.motor);
  /* The propeller as the app names it everywhere (label and UIUC family); its size is the maker's inches, quoted. */
  const propName = prop ? Q(`${prop.label} ${prop.family}`.trim()) : "";
  const frameName = `${airframe.frameClass} ${airframe.frameType}`;

  const S = [];
  const step = (key, s) => S.push({ key, notes: [], warn: null, tools: [], adds: [], focus: [], one: false, spin: false, solder: false, tags: false, ...s });

  step("base", {
    title: "Screw the standoffs to the bottom plate",
    text: `Lay the bottom plate flat and screw the ${arms} standoffs to it. A little thread locker on the screw threads, kept off the plate.`,
    notes: ["Drawn only: the plates and standoffs are not catalogue parts; the sizing counts the frame as one declared structure mass."],
    tools: ["hex", "lock"], adds: [{ group: "plates", name: "bottom-plate" }, { group: "standoffs" }], from: ["f330", "drawing"],
  });
  step("arms", {
    title: `Fit the ${arms} arms`,
    text: `Lay each arm on the bottom plate along its line, so that each motor centre sits ${mm(airframe.armLengthM)} from the frame centre. `
      + "Put all of an arm's screws in loosely, then tighten them: one arm at a time, each in one sitting.",
    notes: airframe.armIsMinimum
      ? [`The arm length is the airframe builder's: the shortest at which the nearest propeller tips clear each other by ${mm(2 * airframe.tipGapFraction * airframe.propRadiusM)}.`]
      : [],
    tools: ["hex", "lock"], adds: [{ group: "arms" }], from: ["design", "f330"],
  });
  const pattern = motor?.mounting_hole_pattern;
  step("motors", {
    title: "Screw the motors to the mounts",
    text: `${coax ? `Screw one ${motor.model} on top of each arm's motor mount and another under it` : `Screw one ${motor.model} to each arm's motor mount`}`
      + `${pattern ? `, on its published hole pattern (${Q(pattern)})` : ""}. A drop of blue thread locker on each screw: put all of a motor's screws in loosely, then tighten them.`,
    notes: pattern ? [] : [`The parts catalogue records no hole pattern for the ${motor.model}.`],
    tools: ["hex", "lock"], adds: [{ group: "motors" }], from: ["catalogue", "f330"],
  });
  if (four) step("escs", {
    title: boards > 1 ? `Fit the ${boards} speed controller boards` : "Fit the speed controller board",
    text: `Screw ${boards > 1 ? `the ${boards} ${escName} boards` : `the ${escName}`} to the middle of the bottom plate, in the stack between the plates.`,
    tools: ["hex"], adds: [{ group: "escs" }], from: ["drawing"],
  });
  else step("escs", {
    title: "Tie the speed controllers to the arms",
    text: coax
      ? `Lay two ${escName} on each arm, their power leads towards the centre and their motor leads towards the motors, and hold each with two cable ties.`
      : `Lay one ${escName} on each arm, its power leads towards the centre and its motor leads towards the motor, and hold it with two cable ties.`,
    notes: coax ? ["The view draws one speed controller on each arm."] : [],
    tools: ["ties"], adds: [{ group: "escs" }], from: ["f330", "drawing"],
  });
  step("leads", four ? {
    title: "Solder the motor leads to the board",
    text: "Solder each motor's three leads to its three pads on the board. Which lead goes to which pad does not matter yet: "
      + "swapping any two of them reverses the motor, and step {spin} checks the way each one turns.",
    notes: [listed(esc)], tools: ["iron", "solder", "cover"], focus: ["escs"], solder: true, from: ["escs", "px4test", "catalogue"],
  } : {
    title: "Join the motor leads",
    text: "Join each motor's three leads to its speed controller's three motor outputs. Which lead goes to which output does not matter yet: "
      + "swapping any two of them reverses the motor, and step {spin} checks the way each one turns.",
    notes: [listed(esc)], tools: ["iron", "solder", "cover"], focus: ["escs", "motors"], one: true, solder: true, from: ["escs", "px4test", "catalogue"],
  });
  const flux = "Flux the pad and the wire and heat both until the solder flows; the board soaks up heat, so the iron must be hot enough. Cover every joint.";
  if (four) step("power", {
    title: "Join the board to the battery line",
    text: `Join the board's battery input to the power module's output, red to + and black to −. ${flux}`,
    warn: "Before any battery comes near: check with the multimeter that the board's + is not joined to its −.",
    tools: ["iron", "solder", "cover", "meter"], focus: ["escs"], solder: true, from: ["f330", "duckie"],
  });
  else step("power", {
    title: "Solder the power leads",
    text: `Solder each speed controller's red lead to a + pad and its black lead to a − pad on ${pmBoard ? `the ${pmName}, the power module and distribution board in one,` : "the distribution board"} `
      + `between the plates. ${flux}`,
    warn: "Before any battery comes near: check with the multimeter that no + pad is joined to any − pad.",
    notes: [pmBoard ? `The view draws it as a board between the plates; the sizing books it as the power module.`
      : "The sizing books no part and no mass for this board (N-214, open)."],
    tools: ["iron", "solder", "cover", "meter"], adds: [{ group: "pdb" }], focus: ["pdb"], solder: true, from: ["f330", "duckie"],
  });
  if (!pmBoard) step("pm", {
    title: "Put the power module in the battery line",
    text: `The ${pmName} goes between the battery lead and ${four ? "the speed controller board" : "the distribution board"}: every amp the motors draw passes through it.`,
    notes: [listed(pm, pm?.manufacturer), "Not drawn in the 3D view: the sizer books its mass, the model has no shape for it yet."],
    focus: [four ? "escs" : "pdb"], from: ["catalogue", "design"],
  });
  step("top", {
    title: "Screw on the top plate",
    text: "Lay the top plate on the standoffs and arms and screw it down, with a little thread locker as before.",
    tools: ["hex", "lock"], adds: [{ group: "plates", name: "top-plate" }], from: ["f330", "drawing"],
  });
  step("avionics", {
    title: "Mount the flight controller, GPS and receiver",
    text: "Mount the flight controller on the top plate as near the centre of gravity as it goes, top side up and its arrow pointing forward, "
      + "on the vibration mount its maker gives. Raise the GPS on its mast, as far from the motor and speed controller power leads as it goes, "
      + "its arrow forward. Fit the receiver.",
    notes: ["Drawn only: the app picks no flight controller, GPS or receiver yet; the avionics are one declared mass."],
    tools: ["hex"], adds: [{ group: "avionics" }], from: ["px4mount", "f330"],
  });
  step("signal", {
    title: "Plug in the signal leads",
    text: "Plug the power module's lead into the flight controller's power port. Plug each speed controller's signal lead into the "
      + `flight controller output with its motor's number: ${andList(rotors.map((r) => `${r.motor} ${place(r)}`))}.`,
    notes: [`The numbers are ArduPilot's for the ${frameName} frame.`,
      ...(coax ? ["Two motors share each arm. ArduPilot's motor table gives each its place and the way it turns, not which of the two is on top; "
        + "the view draws the lower number on top."] : [])],
    focus: ["avionics"], from: ["frames", "catalogue"],
  });
  step("gear", {
    title: "Fit the landing gear",
    text: "Screw the landing gear to the underside of the bottom plate.",
    notes: ["Drawn only: the landing gear is not sized; its mass is inside the declared structure."],
    tools: ["hex"], adds: [{ group: "gear" }], from: ["drawing"],
  });
  const packName = pack ? `${pack.cellsSeries}S${pack.cellsParallel}P` : "";
  step("pack", {
    title: "Strap on the battery",
    text: packs > 1
      ? `Strap the ${packs} ${packName} packs to the top plate, centred over the frame centre, and leave them unplugged.`
      : `Strap the ${packName} pack to the top plate on its pad, centred over the frame centre, with its two straps. Leave it unplugged.`,
    notes: packs > 1 ? [`The sizing carries ${packs} packs; the view draws one.`] : [],
    adds: [{ group: "cells" }, { group: "pack" }], from: ["design", "drawing"],
  });
  if (payloadKg > 0) step("payload", {
    title: "Fix the payload",
    text: `Fix the ${T(`${payloadKg} kg`)} payload under the frame, centred under the frame centre.`,
    notes: ["Drawn as a box: the mass is the mission's, declared."],
    adds: [{ group: "payload" }], from: ["design"],
  });
  step("spin", {
    title: "Check each motor, propellers off",
    text: "With the propellers off, plug the battery into the power module and open the ground station's motor test "
      + `(in Mission Planner: Setup, Optional Hardware, Motor Test). It spins one motor at a time, ${LETTERS[0]} to ${LETTERS[n - 1]}: here motors ${andList(order)}. `
      + `Seen from above, motors ${ccw} must turn anticlockwise and ${cw} clockwise. Swap any two of the three leads of a motor that turns the wrong way.`,
    warn: "The propellers stay off for this step.",
    tools: ["laptop"], focus: ["motors"], spin: true, tags: true, from: ["escs", "px4test", "frames"],
  });
  step("props", {
    title: "Fit the propellers, last",
    text: `Unplug the battery. Fit the ${propName ? `${propName} ` : ""}propellers that turn anticlockwise on motors ${ccw} and those that turn clockwise on motors ${cw}, `
      + "printing on top, so that each blade's thicker leading edge faces the way its motor turns. Tighten each one.",
    warn: "Fit the propellers only after the motor check, with the battery unplugged.",
    adds: [{ group: "props" }], focus: ["props"], tags: true, from: ["escs", "f330", "frames"],
  });

  const at = Object.fromEntries(S.map((s, i) => [s.key, i + 1]));
  const usedTools = Object.keys(BUILD_TOOLS).filter((k) => S.some((s) => s.tools.includes(k)));
  const steps = S.map((s, i) => ({
    ...s, n: i + 1,
    text: s.text.replace(/\{(\w+)\}/g, (_, k) => String(at[k])),
    flags: [...(s.warn ? [["c", s.warn]] : []), ...s.notes.map((x) => ["i", x])],
    toolNames: s.tools.map((k) => BUILD_TOOLS[k]),
    fromText: `From ${s.from.map((k) => BUILD_SOURCES[k]).join("; ")}.`,
  }));
  return {
    ready: true, steps, count: steps.length,
    headings: steps.map((_, i) => `Step ${i + 1} of ${steps.length}`),
    tools: usedTools.map((k) => ({ key: k, name: BUILD_TOOLS[k] })),
    toolsHeading: `Every tool the build needs (${usedTools.length})`,
    motorTags: rotors.map((r) => ({ motor: r.motor, text: `${r.motor} · ${spinWord(r.rotation)}` })),
    caveat: BUILD_CAVEAT,
  };
}
