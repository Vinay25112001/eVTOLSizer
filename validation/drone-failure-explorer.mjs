/* =====================================================================
   DRONE FAILURE EXPLORER GATE — every motor stopped, one flight each
   =====================================================================
   src/classes/drone/failure-explorer.js runs the Flight sim's `simulate`
   once per stopped motor (and per pair on six and eight rotors) and
   summarises each run; failure-worker.js runs it off the main thread and
   FailureExplorerCard.jsx shows it under the Flight sim. It adds no
   physics, so this gate holds:

     1. THE CASES: which motors are stopped, in which order, per frame.
     2. ONE CASE IS THE FLIGHT SIM'S RUN: each row is `simulate` with that
        failed set, summarised; the outcome, height lost and worst tilt
        follow from the run as stated (checked on built runs).
     3. WHAT IT FINDS on the example drones, each tied to its run.
     4. THE WORKER: the same rows as the inline call, a progress line,
        an error answered rather than thrown.
     5. THE CARD AND THE PANEL: where it sits, when its table is cleared,
        "Fly it", the notes, the imports.

   Run:  node validation/drone-failure-explorer.mjs
   ===================================================================== */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { buildModel, makeScenario, simulate, ATTITUDE_RECOVERY } from "../src/classes/drone/dynamics.js";
import { buildAirframe } from "../src/classes/drone/geometry3d.js";
import { sizeDrone } from "../src/classes/drone/sizing.js";
import { assemblePack } from "../src/classes/drone/battery.js";
import { FRAMES } from "../src/data/drone-frames.js";
import { findPropeller } from "../src/data/drone-propellers.js";
import { MODELLABLE_MOTORS, ESCS, BATTERIES, POWER_DISTRIBUTION } from "../src/data/drone-components.js";
import {
  EXPLORER_FLIGHT, PAIRS_FOR_ROTORS, failureCases, tiltDeg, summarise, exploreCase, exploreFailures, explorerSummary,
} from "../src/classes/drone/failure-explorer.js";

const inbox = [];
globalThis.self = { onmessage: null, postMessage: (m) => inbox.push(m) };
await import("../src/classes/drone/failure-worker.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("DRONE FAILURE EXPLORER GATE");
console.log("=".repeat(78));

const DD = { motorTimeConstantS: 0.05, bodyDragCoefficient: 1.0 };
const cell = BATTERIES.find((b) => b.id === "molicel-inr21700-p42a");
const pack = assemblePack(cell, { series: 6, parallel: 3, overheadFraction: 0.15 });
const prop = findPropeller("apce_14x7_static_1006od");
const declared = { structureMassKg: 0.6, usableFraction: 0.85, avionicsMassKg: 0.15,
                   avionicsPowerW: 8, thrustToWeightRequired: 2.0 };
function modelFor(frameClass, frameType) {
  const frame = FRAMES.find((f) => f.frameClass === frameClass && f.frameType === frameType);
  const selection = {
    rotors: frame.motors.length, propeller: prop, propellerMassG: 45,
    motor: MODELLABLE_MOTORS.find((m) => m.model === "KDE4213XF-360"),
    esc: ESCS.find((e) => e.model.includes("ALPHA 60A")),
    powerModule: POWER_DISTRIBUTION.find((m) => m.id === "holybro-pm02-v3"),
    battery: pack, packVoltageV: pack.voltagePrintedV, packCells: 6,
  };
  const sizing = sizeDrone({ mission: { payloadKg: 0.5, hoverEnduranceMin: 15 }, selection, declared });
  const airframe = buildAirframe({ frame, propellerDiameterM: prop.diameterM, tipGapFraction: 0.10 });
  return buildModel({ sizing, airframe, declared: DD });
}
const quad = modelFor("QUAD", "X"), hexa = modelFor("HEXA", "X"), octa = modelFor("OCTA", "PLUS");
const deca = modelFor("DECA", "X/CW_X"), dodeca = modelFor("DODECAHEXA", "X");
const motorsOf = (m) => m.rotors.map((r) => r.motor);

/* ── 1. THE CASES ──────────────────────────────────────────────────── */
console.log("\n1. The cases");
{
  const q = failureCases(quad);
  check("a quad: no failure, then each motor alone, in the model's order (5)",
    same(q, [[], ...motorsOf(quad).map((m) => [m])]), JSON.stringify(q));
  const h = failureCases(hexa);
  const hp = h.filter((c) => c.length === 2);
  const unordered = new Set(hp.map((c) => [...c].sort((a, b) => a - b).join(",")));
  check("a hexa: 1 + 6 + 15 = 22, every pair once, no motor paired with itself",
    h.length === 22 && h.filter((c) => c.length === 1).length === 6 && hp.length === 15
    && unordered.size === 15 && hp.every(([a, b]) => a !== b));
  check("an octa: 1 + 8 + 28 = 37", failureCases(octa).length === 37);
  check("ten and twelve rotors: singles only (11, 13)",
    failureCases(deca).length === 11 && failureCases(dodeca).length === 13
    && failureCases(dodeca).every((c) => c.length <= 1));
  check("the explorer's flight: a level hover at 30 m for 8 s; pairs on 6 and 8 rotors; both frozen",
    EXPLORER_FLIGHT.startAltitudeM === 30 && EXPLORER_FLIGHT.segments.length === 1
    && same(EXPLORER_FLIGHT.segments[0], { durationS: 8, rollDeg: 0, pitchDeg: 0, yawDeg: 0, altitudeM: 30 })
    && same(PAIRS_FOR_ROTORS, [6, 8]) && Object.isFrozen(EXPLORER_FLIGHT) && Object.isFrozen(PAIRS_FOR_ROTORS));
}

/* ── 2. ONE CASE IS THE FLIGHT SIM'S RUN ───────────────────────────── */
console.log("\n2. One case is the Flight sim's run");
const scenario = makeScenario(EXPLORER_FLIGHT);
const runOf = (model, motors) => simulate({ model, scenario, declared: DD, durationS: scenario.totalDurationS, failed: new Set(motors) });
{
  const singles = motorsOf(hexa).map((m) => {
    const run = runOf(hexa, [m]);
    return { m, row: exploreCase(hexa, DD, [m]), run };
  });
  check("each hexa motor: the row is simulate() with that motor failed, summarised",
    singles.every(({ m, row, run }) => same(row, summarise([m], run))));
  check("the run lasts the explorer's 8 s",
    singles.every(({ run }) => Math.abs(run.trace[run.trace.length - 1].t - 8) < 0.01));
  const pair = motorsOf(hexa).slice(0, 2);
  check("a pair is one run with both motors failed",
    same(exploreCase(hexa, DD, pair), summarise(pair, runOf(hexa, pair))));
  const { run } = singles[0];
  const r = summarise([singles[0].m], run);
  const minAlt = Math.min(...run.trace.map((x) => x.altitudeM));
  check("height lost is the start less the lowest altitude of the run",
    Math.abs(r.heightLostM - (30 - minAlt)) < 1e-12, `${r.heightLostM.toFixed(3)} m`);
  const worst = Math.max(...run.trace.map((x) => Math.acos(Math.cos(x.rollDeg * Math.PI / 180) * Math.cos(x.pitchDeg * Math.PI / 180)) * 180 / Math.PI));
  check("worst tilt is the largest angle of the thrust axis from vertical in the run",
    Math.abs(r.worstTiltDeg - worst) < 1e-9, `${r.worstTiltDeg.toFixed(2)}°`);
  check("the tilt from roll and pitch: 30/0 -> 30, 0/-20 -> 20, 30/30 -> 41.41, 180/0 -> 180",
    Math.abs(tiltDeg(30, 0) - 30) < 1e-9 && Math.abs(tiltDeg(0, -20) - 20) < 1e-9
    && Math.abs(tiltDeg(30, 30) - Math.acos(0.75) * 180 / Math.PI) < 1e-9 && Math.abs(tiltDeg(180, 0) - 180) < 1e-9,
    `${tiltDeg(30, 30).toFixed(2)}°`);
  check("the row carries the run's own verdicts: recovery, ground time, axes dropped, boost",
    r.endTiltErrorDeg === run.endTiltErrorDeg && r.hitGroundAtS === run.hitGroundAtS
    && same(r.axesDropped, run.axesDropped)
    && r.boostedS === run.thrustLoss.boostedS && r.canBoost === run.thrustLoss.canBoost);
  const dropped = ["yaw", "pitch"];
  const base = { trace: [{ altitudeM: 30.5, rollDeg: 0, pitchDeg: 0 }, { altitudeM: 31, rollDeg: 2, pitchDeg: 0 }],
                 endTiltErrorDeg: 0, axesDropped: dropped, yawUncontrolled: true, hitGroundAtS: null,
                 thrustLoss: { boostedS: 0, canBoost: true } };
  const o = (crashed, rec) => summarise([1], { ...base, crashed, attitudeRecovered: rec });
  check("the outcome: on the ground wins; in the air, held only with the attitude recovered",
    o(true, true).outcome === "ground" && o(true, false).outcome === "ground"
    && o(false, true).outcome === "held" && o(false, false).outcome === "attitude lost"
    && o(false, true).held && !o(false, false).held && !o(true, true).held);
  check("a run that only climbs has lost no height (0, not negative)", o(false, true).heightLostM === 0);
  check("the axes a run dropped are listed as the run gives them, yaw included, in a copy",
    same(o(false, false).axesDropped, ["yaw", "pitch"]) && o(false, false).axesDropped !== dropped);
}

/* ── 3. WHAT IT FINDS ON THE EXAMPLE DRONES ────────────────────────── */
console.log("\n3. What it finds");
const quadRows = exploreFailures(quad, DD);
const hexaRows = exploreFailures(hexa, DD);
{
  const ref = quadRows[0];
  check("with no motor stopped the quad holds its hover: under 5 cm and 0.5° off",
    ref.motors.length === 0 && ref.held && ref.heightLostM < 0.05 && ref.worstTiltDeg < 0.5,
    `${(ref.heightLostM * 100).toFixed(2)} cm, ${ref.worstTiltDeg.toFixed(3)}°`);
  check("the quad reaches the ground with any one motor stopped, inside the 8 s",
    quadRows.slice(1).every((r) => r.outcome === "ground" && r.hitGroundAtS > 0 && r.hitGroundAtS < 8),
    quadRows.slice(1).map((r) => `${r.motors[0]}: ${r.hitGroundAtS.toFixed(2)} s`).join(", "));
  check("a quad cannot boost (ArduPilot boosts six motors or more)", quadRows.every((r) => !r.canBoost));
  const hs = hexaRows.filter((r) => r.motors.length === 1);
  check("the hexa stays in the air with any one motor stopped, the boost on in each",
    hs.every((r) => r.outcome !== "ground" && r.canBoost && r.boostedS > 0),
    hs.map((r) => `${r.motors[0]}: ${r.outcome}, ${r.heightLostM.toFixed(1)} m`).join("; "));
  const os = motorsOf(octa).map((m) => exploreCase(octa, DD, [m]));
  check("the octa holds with any one motor stopped, within 6° at the end, never needing the boost",
    os.every((r) => r.outcome === "held" && r.endTiltErrorDeg < ATTITUDE_RECOVERY.maxErrorDeg && r.canBoost && r.boostedS === 0),
    os.map((r) => `${r.motors[0]}: ${r.endTiltErrorDeg.toFixed(1)}°`).join(", "));
  const sum = explorerSummary(hexaRows);
  check("the summary counts the rows: singles and pairs held, the reference found",
    sum.reference === hexaRows[0] && sum.singles === 6 && sum.pairs === 15
    && sum.singlesHeld === hs.filter((r) => r.held).length
    && sum.pairsHeld === hexaRows.filter((r) => r.motors.length === 2 && r.held).length,
    `held ${sum.singlesHeld}/6 singles, ${sum.pairsHeld}/15 pairs`);
  check("the same airframe explored twice gives the same rows", same(exploreFailures(quad, DD), quadRows));
}

/* ── 4. THE WORKER ─────────────────────────────────────────────────── */
console.log("\n4. The worker");
{
  const payload = { id: 7, model: hexa, declared: DD };
  let cloneErr = null;
  try { structuredClone(payload); } catch (e) { cloneErr = e.message; }
  check("what the card sends survives structuredClone", cloneErr === null, cloneErr ?? "");
  inbox.length = 0;
  self.onmessage({ data: structuredClone(payload) });
  const progress = inbox.filter((m) => m.done != null), last = inbox[inbox.length - 1];
  check("the worker reports after each case, 1 to 22, under the request's id",
    progress.length === 22 && progress.every((m, i) => m.done === i + 1 && m.count === 22 && m.id === 7));
  check("its rows are the inline call's rows", last.id === 7 && same(last.rows, hexaRows));
  inbox.length = 0;
  let threw = false;
  try { self.onmessage({ data: { id: 8, model: { rotors: null }, declared: DD } }); } catch { threw = true; }
  check("a bad request is answered with an error, not thrown",
    !threw && inbox.length === 1 && inbox[0].id === 8 && typeof inbox[0].error === "string");
}

/* ── 5. THE CARD, THE PANEL AND THE SOURCES ────────────────────────── */
console.log("\n5. The card and the panel");
{
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const card = read("../src/classes/drone/FailureExplorerCard.jsx");
  const panel = read("../src/classes/drone/FlightPanel.jsx");
  const ex = read("../src/classes/drone/failure-explorer.js");
  const wk = read("../src/classes/drone/failure-worker.js");
  const imports = (src) => [...src.matchAll(/^import[^;]*?from "([^"]+)";/gms)].map((m) => m[1]);
  check("FlightPanel shows the card, given the model, the inputs and the stopped motors",
    panel.includes('import FailureExplorerCard from "./FailureExplorerCard.jsx";')
    && panel.includes("<FailureExplorerCard model={model} declared={declared} failedKey={failedKey}")
    && panel.includes("onFly={(motors) => setFailedMotors(new Set(motors))} />"));
  check("the card sits under the Flight sim, before the traces",
    panel.indexOf("<FailureExplorerCard") > panel.indexOf('<Card title="Flight — every frame')
    && panel.indexOf("<FailureExplorerCard") < panel.indexOf('<Card title="Traces'));
  check("the card runs failure-worker.js as a module worker, on request only",
    card.includes('new Worker(new URL("./failure-worker.js", import.meta.url), { type: "module" })')
    && card.includes('data-explorer="run" onClick={run}') && (card.match(/new Worker\(/g) ?? []).length === 1);
  check("a new airframe or new inputs clear the table and stop a run",
    card.includes("useEffect(() => { stop(); setState({ rows: null, progress: null, error: null }); }, [model, declared]);")
    && card.includes("useEffect(() => stop, []);"));
  check("a stopped worker's late answer is dropped", card.includes("if (worker.current !== w) return;"));
  check('"Fly it" stops that row\'s motors in the Flight sim; the case flying is marked',
    card.includes("onClick={() => onFly(r.motors)}")
    && card.includes("const key = [...r.motors].sort((a, b) => a - b).join(\",\");")
    && card.includes("const flying = key === failedKey;")
    && panel.includes('const failedKey = [...failedMotors].sort((a, b) => a - b).join(",");'));
  const outs = ["held", "attitude lost", "ground"];
  check("every outcome has its colour and its word in the note",
    outs.every((o) => card.includes(`"${o}": "#`) || card.includes(`${o}: "#`))
    && card.includes('"Held" means') && card.includes('"attitude lost" means') && card.includes('"ground" means'));
  check("the note states the recovery test from dynamics.js, not a copy of its numbers",
    card.includes("${ATTITUDE_RECOVERY.maxErrorDeg}°") && card.includes("${ATTITUDE_RECOVERY.windowS} s")
    && ATTITUDE_RECOVERY.maxErrorDeg === 6 && ATTITUDE_RECOVERY.windowS === 1);
  check("the card says what the flights are and what they leave out",
    card.includes("the motors stopped from the start, the mixer not told")
    && card.includes("Same physics, same thrust boost; no scenery, impacts or pack.")
    && card.includes('Pairs are run on ${PAIRS_FOR_ROTORS.join(" and ")} rotors only.'));
  check("failure-explorer.js imports only dynamics.js; the worker only failure-explorer.js",
    same(imports(ex), ["./dynamics.js"]) && same(imports(wk), ["./failure-explorer.js"]),
    `${JSON.stringify(imports(ex))} ${JSON.stringify(imports(wk))}`);
  const users = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p);
    else if (/\.(jsx?|mjs)$/.test(n) && /failure-explorer\.js"|failure-worker\.js"/.test(readFileSync(p, "utf8"))) users.push(p.replace(/\\/g, "/").split("/src/")[1]); } };
  walk(new URL("../src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  check("only the card and the worker use the explorer; nothing in the sizing does",
    same(users.sort(), ["classes/drone/FailureExplorerCard.jsx", "classes/drone/failure-worker.js"]), JSON.stringify(users));
}

console.log("\n" + "=".repeat(78));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
