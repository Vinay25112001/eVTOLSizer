/* =====================================================================
   DRONE IN DETAIL · LOAD A PART — the plan (pure: no React, no DOM, no three.js)
   =====================================================================
   The fourth view of the drone Build tab's "Drone in detail" panel
   (CHG-100): one arm of the sized drone as a carbon tube held where it
   leaves the centre plates, its motor at the end, under one of three
   loads. Every number and sentence the panel shows is made here, and so
   are the bend and the stress the 3D scene draws (beamAt, fibreShare).

   THE ARM is the one motor 1 sits on, drawn as drone-parts.js draws it:
   a round tube held at the plates' edge (the plates' outline reaches
   1.02 body radii along each arm), the motor at the arm's length, a
   separate speed controller tied on at its drawn place. The tube itself
   is the nearest of ACP Composites' listed sizes to the drawn tube (the
   user's decision, 2026-12-25): "Carbon Fiber Uni Roll Wrapped Tubes",
   product data sheet Revision B, December 2014, and the sizes on ACP's
   product page. ACP gives its figures for comparison only, not as a
   specification; this view says so wherever it uses them.

   THE LOADS, each from the sizer's own numbers:
     hover     each rotor's hover thrust (sizing.js evaluateAtMass at the
               sized mass); the parts at their own weight
     climb     each rotor at the sizer's thrust ceiling
               (maxThrustPerRotorN), so the drone speeds up at the
               available thrust to weight, and the parts weigh that many
               times their weight
     landing   14 CFR 27.725's limit drop, 13 in, onto gear that gives a
               distance the reader sets (no catalogue part publishes it).
               With an ideal gear (a constant force over the give) the
               airframe's load factor is n = 1 + h/d: from 27.725(d), the
               gear force is W(h + (1 - L)d)/d and n = that over W, plus
               L, whatever the rotor lift L. 27.473 lets up to two thirds
               of the weight be carried by the rotors; lift pushes these
               arms up and eases them, so none is taken.
   The masses on the arm are the sizer's own per-unit masses (motor,
   propeller, speed controller) times the rotors on the arm, and the
   tube's own weight from ACP's density. The motor's turning reaction,
   the shaft power over the shaft speed, bends the arm sideways; on a
   coaxial arm the two motors turn opposite ways and it cancels.

   THE BEAM is the textbook cantilever, held rigidly at the plate edge:
   bending stress M c / I on a round tube, the deflection by superposing
   each point load's and the spread weight's closed forms, with the
   lower of ACP's two moduli (compression). A round tube is stretched on
   one face as much as it is squeezed on the other; ACP's compression
   strength is the lower, so the squeezed face sets the factor. The
   factor of safety is 14 CFR 27.303's 1.5. Both rules are borrowed from
   crewed rotorcraft: no small-drone rule sets either.

   Analysis only: nothing here changes the design or the sizing.
   ===================================================================== */
import { G } from "../sizing.js";
import { staticShaftPowerW } from "../rotor.js";
import { isFourInOne } from "../build-fly/build-steps.js";
import { convertDisplay, UNIT_TABLE } from "../../../lib/units.js";
import { fixed } from "./inside-plan.js";

export const LOAD_CAVEAT = "One arm as a straight tube held at the plate edge: textbook beam bending, with ACP's comparison figures "
  + "for its nearest tube and rules borrowed from crewed rotorcraft. Not checked against a test. Nothing here changes the sizing.";

/* ── The drawn arm: drone-parts.js's own rules (the gate measures the built model against these). ── */
export const DRAWN_ARM = Object.freeze({
  tubeRadiusPerPropRadius: 0.055, tubeRadiusMinM: 0.005, tubeRadiusMaxM: 0.020,
  plateEdgePerBodyRadius: 1.02,   // the plates' lobed outline along an arm: 0.8 + 0.22 body radii
  tubeStartPerBodyRadius: 0.42,
  escAlong: 0.45,                 // a separate speed controller's centre: this share of the way from the tube's start to the motor
});
/* The 3D model's names the scene needs (drone-parts.js). */
export const LOAD_PARTS = Object.freeze({ tube: "arm-tube" });

/* ── ACP Composites, "Carbon Fiber Uni Roll Wrapped Tubes", product data sheet Revision B, December 2014; the sizes
   [inside, outside diameter, in] as ACP's product page lists them. ── */
export const ACP_TUBE = Object.freeze({
  name: "Carbon Fiber Uni Roll Wrapped Tubes", maker: "ACP Composites", sheet: "product data sheet, Revision B, December 2014",
  tensileKsi: 275, compressiveKsi: 132, tensileModulusMsi: 17, compressiveModulusMsi: 14.5, densityGcm3: 1.52,
  odToleranceIn: 0.015, idToleranceIn: 0.010,
  sizesIn: Object.freeze([[0.176, 0.198], [0.244, 0.292], [0.250, 0.320], [0.375, 0.439], [0.500, 0.564], [0.555, 0.619], [0.625, 0.711],
    [0.750, 0.814], [1.00, 1.12], [1.25, 1.374], [1.50, 1.624], [1.75, 1.874], [2.00, 2.124]].map((s) => Object.freeze(s))),
});
/* 14 CFR Part 27, borrowed: § 27.303 the factor of safety, § 27.725(a) the limit drop, § 27.473 the most rotor lift. */
export const PART27 = Object.freeze({ factorOfSafety: 1.5, dropIn: 13, rotorLiftMax: 2 / 3 });
export const GEAR_GIVE_MM = Object.freeze({ min: 3, max: 50, step: 1, start: 10 });
export const LOAD_CASES = Object.freeze([["hover", "Hover"], ["climb", "Full-throttle climb"], ["landing", "Hard landing"]]);
export const BEND_CHOICES = Object.freeze(["true", "enlarged"]);
export const COLOUR_CHOICES = Object.freeze([["peak", "Share of this case's peak"], ["strength", "Share of strength"]]);
export const LOAD_DEFAULTS = Object.freeze({ caseKey: "landing", gearGiveMm: GEAR_GIVE_MM.start, bend: "enlarged", colour: "peak", weak: false });
/* The enlarged bend moves the motor end this share of the tube's free length, rounded down to 1, 2 or 5 times a power of ten. */
export const BEND_TARGET = 0.12;

/* The stress colours (the prototype's ramp, approved 2026-12-23): pale at nothing, dark red at the reference. */
export const STRESS_RAMP = Object.freeze([[0, [226, 233, 238]], [0.35, [242, 205, 110]], [0.7, [226, 120, 40]], [1, [168, 26, 26]]]);
export function rampColour(f) {
  const v = Math.max(0, Math.min(1, Number(f) || 0));
  for (let i = 1; i < STRESS_RAMP.length; i++) if (v <= STRESS_RAMP[i][0]) {
    const [a, ca] = STRESS_RAMP[i - 1], [b, cb] = STRESS_RAMP[i], t = (v - a) / (b - a);
    return ca.map((x, j) => (x + (cb[j] - x) * t) / 255);
  }
  return STRESS_RAMP[STRESS_RAMP.length - 1][1].map((x) => x / 255);
}
export const rampCss = () => `linear-gradient(90deg, ${STRESS_RAMP.map(([f, c]) => `rgb(${c.join(" ")}) ${Math.round(100 * f)}%`).join(", ")})`;

/* The fields of the design this view reads. */
export const LOAD_FIELDS = Object.freeze({
  result: ["status", "massKg", "massBreakdown", "rotors", "rho", "hover", "thrustToWeight"],
  whole: ["selection"],
});
export function loadField(design, part, key) {
  if (part === "whole") {
    if (!LOAD_FIELDS.whole.includes(key)) throw new Error(`load a part: ${key} is not a field this view reads`);
    return design?.[key];
  }
  if (!LOAD_FIELDS[part]?.includes(key)) throw new Error(`load a part: ${part}.${key} is not a field this view reads`);
  return design?.[part]?.[key];
}

/* ── Units: the app's own factors (lib/units.js, NIST SP 811). ── */
const IN_M = UNIT_TABLE.in.k / 1000;            // metres per inch
const KSI_PA = UNIT_TABLE.ksi.k * 1e6;           // pascals per ksi
const MSI_PA = UNIT_TABLE.ksi.k * 1e9;           // pascals per msi (a thousand ksi)
export const ACP_SI = Object.freeze({
  tensilePa: ACP_TUBE.tensileKsi * KSI_PA, compressivePa: ACP_TUBE.compressiveKsi * KSI_PA,
  tensileModulusPa: ACP_TUBE.tensileModulusMsi * MSI_PA, compressiveModulusPa: ACP_TUBE.compressiveModulusMsi * MSI_PA,
  densityKgM3: ACP_TUBE.densityGcm3 * 1000, dropM: PART27.dropIn * IN_M,
});

/* ── The arm and its tube ── */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function drawnArm(airframe) {
  const R = airframe.propRadiusM, L = airframe.armLengthM, b = airframe.bodyRadiusM, A = DRAWN_ARM;
  const tubeR = clamp(A.tubeRadiusPerPropRadius * R, A.tubeRadiusMinM, A.tubeRadiusMaxM);
  const startM = A.tubeStartPerBodyRadius * b, clampM = A.plateEdgePerBodyRadius * b;
  return { tubeRM: tubeR, clampM, spanM: L - clampM, tipM: L, escM: startM + A.escAlong * (L - startM) };
}
/* The arm motor 1 sits on, grouped as the drawing groups its arms (by the rotor's x, y), and its place in words. */
const DIR_WORDS = ["front", "front-right", "right", "back-right", "back", "back-left", "left", "front-left"];
export function armOfMotorOne(airframe) {
  const r1 = airframe.rotors.find((r) => r.motor === 1) ?? airframe.rotors[0];
  const at = (r) => `${r.x.toFixed(4)},${r.y.toFixed(4)}`;
  const rotors = airframe.rotors.filter((r) => at(r) === at(r1)).sort((a, b) => a.motor - b.motor);
  const deg = Math.atan2(r1.y, r1.x) * (180 / Math.PI);
  return { phi: Math.atan2(r1.y, r1.x), words: DIR_WORDS[((Math.round(deg / 45) % 8) + 8) % 8], rotors };
}
/* A round tube's section from its diameters (m): second moment of area, outer radius, area. */
export const section = (odM, idM) => ({ odM, idM, I: (Math.PI / 64) * (odM ** 4 - idM ** 4), c: odM / 2, A: (Math.PI / 4) * (odM ** 2 - idM ** 2) });
export function acpTube(drawnOdM) {
  const pick = ACP_TUBE.sizesIn.reduce((best, s) => (Math.abs(s[1] * IN_M - drawnOdM) < Math.abs(best[1] * IN_M - drawnOdM) ? s : best));
  const [idIn, odIn] = pick;
  return {
    idIn, odIn, nominal: section(odIn * IN_M, idIn * IN_M),
    thinnest: section((odIn - ACP_TUBE.odToleranceIn) * IN_M, (idIn + ACP_TUBE.idToleranceIn) * IN_M),
  };
}

/* ── One load case on the arm, in SI. Local axes: x out along the arm from the plate edge, y up, z = x × y. ── */
export function armLoad(design, airframe, caseKey, gearGiveMm, which = "nominal") {
  const res = (k) => loadField(design, "result", k);
  const sel = loadField(design, "whole", "selection");
  const m = res("massKg"), N = res("rotors"), rho = res("rho"), unit = res("massBreakdown").perUnit;
  const hover = res("hover"), tw = res("thrustToWeight");
  const arm = drawnArm(airframe), one = armOfMotorOne(airframe), k = one.rotors.length;
  const tube = acpTube(2 * arm.tubeRM), sec = tube[which];
  const s = arm.spanM, E = ACP_SI.compressiveModulusPa;
  const give = clamp(Number(gearGiveMm) || GEAR_GIVE_MM.start, GEAR_GIVE_MM.min, GEAR_GIVE_MM.max) / 1000;
  const torque = (powerW, rpm) => powerW / ((rpm * 2 * Math.PI) / 60);
  let n, thrustN = 0, torqueNm = 0;
  if (caseKey === "climb") {
    n = (N * tw.maxThrustPerRotorN) / (m * G);
    thrustN = tw.maxThrustPerRotorN;
    torqueNm = torque(staticShaftPowerW(sel.propeller, tw.atRpm, rho).powerW, tw.atRpm);
  } else if (caseKey === "landing") {
    n = 1 + ACP_SI.dropM / give;
  } else {
    n = 1;
    thrustN = hover.thrustPerRotorN;
    torqueNm = torque(hover.shaftPowerW, hover.rpm);
  }
  /* A propeller turning anticlockwise seen from above turns the airframe clockwise (ArduPilot's yaw factor, +1 for
     CCW): a couple about -y. One turning clockwise: about +y. */
  const Cy = one.rotors.reduce((sum, r) => sum + (r.rotation === "CCW" ? -1 : 1) * torqueNm, 0);
  const escOnArm = !isFourInOne(sel.esc) && arm.escM > arm.clampM;
  const loads = [];
  if (thrustN > 0) loads.push({ key: "thrust", F: k * thrustN, a: s });
  loads.push({ key: "tip", F: -n * k * (unit.motorKg + unit.propellerKg) * G, a: s });
  if (escOnArm) loads.push({ key: "esc", F: -n * k * unit.escKg * G, a: arm.escM - arm.clampM });
  const w = -n * ACP_SI.densityKgM3 * sec.A * G;   // the tube's own weight, N per metre, spread over the free length
  const sc = { clampM: arm.clampM, spanM: s, EI: E * sec.I, I: sec.I, c: sec.c, loads, wNm: w, Cy };
  /* The weak point: the section with the largest bending, and its most squeezed fibre. */
  let at = 0, best = -1;
  const NS = 400, xs = [...Array(NS + 1).keys()].map((i) => (s * i) / NS).concat(loads.map((l) => l.a));
  for (const x of xs) { const p = beamAt(sc, arm.clampM + x), mag = Math.hypot(p.top, p.side); if (mag > best + 1e-9) { best = mag; at = x; } }
  const p = beamAt(sc, arm.clampM + at), tip = beamAt(sc, arm.tipM);
  const peakPa = Math.hypot(p.top, p.side), rootM = beamAt(sc, arm.clampM);
  const squeezedAt = Math.atan2(-p.side, -p.top);   // the fibre angle from the top (towards +z) where the stress is most negative
  return {
    caseKey, n, give, thrustN, torqueNm, Cy, k, arm, one, tube, sec, loads, w, sc, escOnArm,
    rootMomentNm: (Math.hypot(rootM.top, rootM.side) * sec.I) / sec.c,
    peakPa, weakX: at, squeezedAt, topStretched: p.top > 0,
    tipY: tip.y, tipZ: tip.z,
    factorCompression: ACP_SI.compressivePa / peakPa, factorTension: ACP_SI.tensilePa / peakPa,
    breakN: (ACP_SI.compressivePa * sec.I) / (sec.c * s),
  };
}

/* ── The beam at a point x (m from the frame centre along the arm): its deflection (m; past the motor, straight on at
   the motor's slope) and the stress on its top fibre and on its +z fibre (Pa), for the scene and the plan alike. ── */
export function beamAt(sc, xM) {
  const x = xM - sc.clampM;
  if (!(x >= 0)) return { held: true, y: 0, z: 0, top: 0, side: 0 };
  const s = sc.spanM, EI = sc.EI, u = Math.min(x, s);
  let y = 0, dy = 0, Mz = 0;
  for (const { F, a } of sc.loads) {
    y += (F / (6 * EI)) * (u <= a ? u * u * (3 * a - u) : a * a * (3 * u - a));
    dy += (F / (2 * EI)) * (u <= a ? u * (2 * a - u) : a * a);
    if (a > u) Mz += F * (a - u);
  }
  const q = sc.wNm;
  y += (q * u * u * (6 * s * s - 4 * s * u + u * u)) / (24 * EI);
  dy += (q * u * (3 * s * s - 3 * s * u + u * u)) / (6 * EI);
  Mz += (q * (s - u) * (s - u)) / 2;
  let z = -(sc.Cy * u * u) / (2 * EI), My = sc.Cy;
  if (x > s) { y += dy * (x - s); z += (-(sc.Cy * s) / EI) * (x - s); Mz = 0; My = 0; }
  return { held: false, y, z, top: (-Mz * sc.c) / sc.I, side: (My * sc.c) / sc.I };
}
/* The share a fibre at (cos, sin) round the tube (0 = top, towards +z) shows: stretched against the tension reference,
   squeezed against the compression one. */
export function fibreShare(ref, top, side, cos, sin) {
  const sigma = top * cos + side * sin;
  return sigma >= 0 ? sigma / ref.tension : -sigma / ref.compression;
}

/* ── Figures in the page's units ── */
function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const dpFor = (v) => (Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0);
const force = (N, system) => shown(Math.abs(N), dpFor(N), "N", system);
const moment = (Nm, system) => shown(Math.abs(Nm), dpFor(Nm), "N·m", system);
const stress = (Pa, system) => shown(Pa / 1e6, dpFor(Pa / 1e6), "MPa", system);
const mm = (m, system, dp = 1) => shown(m * 1000, dp, "mm", system);
const factorText = (f) => fixed(f, f < 3 ? 2 : f < 10 ? 1 : 0);
const pctText = (x) => `${fixed(100 * x, 100 * x < 10 ? 1 : 0)} %`;
const asPrinted = (ksi, unit, si, system) => (system === "SI" ? `${ksi} ${unit} (${si})` : `${ksi} ${unit}`);
/* A strength as ACP prints it on the imperial page, converted on the SI page. */
const strength = (ksi, Pa, system) => (system === "SI" ? stress(Pa, "SI") : `${ksi} ksi`);
export function bendFactor(r) {
  const move = Math.hypot(r.tipY, r.tipZ);
  if (!(move > 0)) return 1;
  const want = (BEND_TARGET * r.arm.spanM) / move;
  if (want <= 1) return 1;
  const p = 10 ** Math.floor(Math.log10(want)), lead = want / p;
  return (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * p;
}
const faceWords = (r) => {
  const deg = Math.abs((r.squeezedAt * 180) / Math.PI);
  return deg < 45 ? "the top of the tube" : deg > 135 ? "the bottom of the tube"
    : r.squeezedAt > 0 ? "the side of the tube that faces clockwise, seen from above" : "the side of the tube that faces anticlockwise, seen from above";
};
const whereWords = (r, system) => (r.weakX < 1e-4 ? "at the plate edge" : `${mm(r.weakX, system, 0)} out from the plate edge`);
const motorList = (rs) => (rs.length === 1 ? `motor ${rs[0].motor}` : `motors ${rs.map((q) => q.motor).join(" and ")}`);

/* ── The plan for the panel ── */
export function loadPlan(design, airframe, system = "SI", state = {}) {
  const status = loadField(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The arm is loaded once the sizing converges. Review & fly says why it has not." };
  if (!airframe)
    return { ready: false, kind: "no-airframe", text: "Pick a frame whose rotor count matches the sizing, and the arm is loaded here." };
  const st = { ...LOAD_DEFAULTS, ...state };
  const caseKey = LOAD_CASES.some(([k]) => k === st.caseKey) ? st.caseKey : LOAD_DEFAULTS.caseKey;
  const giveMm = clamp(Math.round(Number(st.gearGiveMm) || GEAR_GIVE_MM.start), GEAR_GIVE_MM.min, GEAR_GIVE_MM.max);
  const bend = BEND_CHOICES.includes(st.bend) ? st.bend : LOAD_DEFAULTS.bend;
  const colour = COLOUR_CHOICES.some(([k]) => k === st.colour) ? st.colour : LOAD_DEFAULTS.colour;
  const r = armLoad(design, airframe, caseKey, giveMm), thin = armLoad(design, airframe, caseKey, giveMm, "thinnest");
  const { arm, one, tube, k } = r, F = (key) => r.loads.find((l) => l.key === key);
  const meets = r.factorCompression >= PART27.factorOfSafety, thinMeets = thin.factorCompression >= PART27.factorOfSafety;
  const fs = PART27.factorOfSafety, ex = bend === "true" ? 1 : bendFactor(r);
  const S = ACP_SI;
  const twoMotors = k > 1;

  const caseNote = caseKey === "hover"
    ? `Hovering at the sized all-up mass: ${twoMotors ? "each of the arm's two rotors" : "the rotor"} lifts its share, ${force(r.thrustN, system)}, and the parts weigh what they weigh.`
    : caseKey === "climb"
      ? `Every motor at full throttle from a hover: each rotor lifts ${force(r.thrustN, system)}, the sizer's thrust ceiling, so the drone speeds up and the parts weigh ${fixed(r.n, 2)} times their weight.`
      : `A drop of ${PART27.dropIn} in (${mm(S.dropM, "SI", 0)}) onto the landing gear, which gives ${mm(r.give, system, 0)} as it stops the drone: `
        + `the parts weigh ${fixed(r.n, 1)} times their weight. No rotor lift is taken: it would ease the arm.`;
  const reads = [
    { key: "n", value: fixed(r.n, r.n < 10 ? 2 : 1), label: "load factor on the arm's parts (times their weight)" },
    ...(F("thrust") ? [{ key: "thrust", value: force(F("thrust").F, system), label: `thrust at the motor end, up${twoMotors ? ", both rotors" : ""}` }] : []),
    { key: "tip", value: force(F("tip").F, system), label: `motor${twoMotors ? "s" : ""} and propeller${twoMotors ? "s" : ""}, down` },
    ...(F("esc") ? [{ key: "esc", value: force(F("esc").F, system), label: `speed controller${twoMotors ? "s" : ""}, down, where ${twoMotors ? "they sit" : "it sits"}` }] : []),
    { key: "tube", value: force(r.w * arm.spanM, system), label: "the tube's own weight, down, spread along it" },
    ...(r.torqueNm > 0 ? [{ key: "turn", value: Math.abs(r.Cy) > 1e-9 ? moment(r.Cy, system) : shown(0, 0, "N·m", system),
      label: Math.abs(r.Cy) > 1e-9 ? "the motor's turning reaction, bending the arm sideways" : "the motors' turning reactions, opposite ways: they cancel" }] : []),
    { key: "moment", value: moment(r.rootMomentNm, system), label: "bending at the plate edge" },
    { key: "stress", value: stress(r.peakPa, system), label: `peak stress, ${whereWords(r, system)}` },
    { key: "ultimate", value: stress(fs * r.peakPa, system), label: `with the factor of ${fs} (the ultimate load)` },
    { key: "move", value: mm(Math.abs(r.tipY), system, 2), label: `the motor end moves ${r.tipY >= 0 ? "up" : "down"}${Math.abs(r.tipZ) > 1e-7 ? `, and ${mm(Math.abs(r.tipZ), system, 3)} sideways` : ""}` },
    { key: "break", value: force(r.breakN, system), label: "one force at the motor that would, on its own, squeeze the tube to its strength" },
    { key: "thin", value: factorText(thin.factorCompression), label: "the factor at the thinnest wall ACP's tolerances allow" },
  ];
  const flags = [meets
    ? ["g", `Meets the factor of ${fs} on both faces, by ACP's figures: the squeezed face would reach its strength at about ${factorText(r.factorCompression)} times these loads.`]
    : ["w", `Below the factor of ${fs} the rule asks: the squeezed face would reach its strength at ${factorText(r.factorCompression)} times these loads.`]];
  if (meets && !thinMeets)
    flags.push(["c", `At the thinnest wall ACP's tolerances allow, the factor falls to ${factorText(thin.factorCompression)}, below ${fs}.`]);
  const ref = colour === "strength" ? { tension: S.tensilePa, compression: S.compressivePa } : { tension: r.peakPa, compression: r.peakPa };
  const Fmax = Math.max(...r.loads.map((l) => Math.abs(l.F)), Math.abs(r.w * arm.spanM));
  const ARROW_NAME = { thrust: "Thrust", tip: twoMotors ? "Motors and propellers" : "Motor and propeller", esc: twoMotors ? "Speed controllers" : "Speed controller" };
  const arrows = r.loads.map((l) => ({ key: l.key, xM: arm.clampM + l.a, up: l.F > 0, rel: Math.abs(l.F) / Fmax, text: `${ARROW_NAME[l.key]} ${force(l.F, system)}` }));
  const squeezed = faceWords(r);
  return {
    ready: true,
    title: `The ${one.words} arm (${motorList(one.rotors)}), held at the plate edge`,
    sub: `A carbon tube held where it leaves the centre plates, with ${twoMotors ? "its two motors" : "the motor"} at its end. Pick what happens to it. `
      + "Every arm carries the same, mirrored where its motor turns the other way.",
    cases: LOAD_CASES, caseKey, caseNote,
    gear: caseKey === "landing" ? { min: GEAR_GIVE_MM.min, max: GEAR_GIVE_MM.max, step: GEAR_GIVE_MM.step, value: giveMm,
      label: mm(giveMm / 1000, system, 0), note: "Assumed: no part in the catalogue publishes how far the landing gear gives." } : null,
    bigShare: pctText(r.peakPa / S.compressivePa), bigShareLabel: "peak stress, share of the squeezed face's strength",
    bigFactor: factorText(r.factorCompression), bigFactorLabel: `factor of safety (strength ÷ stress); the rule asks ${fs}`,
    meets, thinMeets, flags, reads,
    bend, bendChoices: [["true", "True size"], ["enlarged", ex > 1 ? `Enlarged ×${fixed(ex, 0)}` : "Enlarged"]],
    colour, colourChoices: COLOUR_CHOICES,
    rampCss: rampCss(), rampLow: "nothing",
    rampHigh: colour === "strength"
      ? `strength: ${strength(ACP_TUBE.tensileKsi, S.tensilePa, system)} stretched, ${strength(ACP_TUBE.compressiveKsi, S.compressivePa, system)} squeezed`
      : `this case's peak, ${stress(r.peakPa, system)}`,
    faces: Math.abs(r.squeezedAt) < Math.PI / 4 || Math.abs(r.squeezedAt) > (3 * Math.PI) / 4
      ? `The ${r.topStretched ? "top" : "bottom"} of the tube stretches and the ${r.topStretched ? "bottom" : "top"} squeezes; `
        + "the pale band along the sides carries almost nothing."
      : "The motor's turning reaction bends the tube more sideways than up or down here: one side stretches, the other squeezes.",
    weakOn: !!st.weak, weakText: `Weak point: ${squeezed} ${whereWords(r, system)}, squeezed`,
    tubeNote: `The tube: ${ACP_TUBE.maker}' ${ACP_TUBE.name} (${ACP_TUBE.sheet}), the nearest of ACP's ${ACP_TUBE.sizesIn.length} listed sizes `
      + `to the drawn ${mm(2 * arm.tubeRM, system, 1)} arm: ${fixed(tube.idIn, 3)} in inside by ${fixed(tube.odIn, 3)} in outside`
      + `${system === "SI" ? ` (${fixed(tube.idIn * IN_M * 1000, 2)} by ${fixed(tube.odIn * IN_M * 1000, 2)} mm)` : ""}. ACP's figures: strength ${asPrinted(ACP_TUBE.tensileKsi, "ksi", stress(S.tensilePa, "SI"), system)} `
      + `stretched and ${asPrinted(ACP_TUBE.compressiveKsi, "ksi", stress(S.compressivePa, "SI"), system)} squeezed; stiffness ${ACP_TUBE.tensileModulusMsi} msi and `
      + `${ACP_TUBE.compressiveModulusMsi} msi, and the bend here uses the lower; density ${ACP_TUBE.densityGcm3} g/cm³. ACP gives them for comparison only, `
      + "not as a specification, and says lots vary: a design value would be lower. ACP's torsional strength is printed in a unit a strength cannot have, so twisting is not checked.",
    rulesNote: `The rules are borrowed from crewed rotorcraft, 14 CFR Part 27: no small-drone rule sets a landing load or a factor of safety. The factor of ${fs} is § 27.303's. `
      + `The hard landing is § 27.725's limit drop of ${PART27.dropIn} in; with an ideal landing gear the parts then weigh 1 + drop ÷ give times their weight, `
      + "whatever the rotors lift. § 27.473 lets up to two thirds of the weight be carried by the rotors in the drop; lift eases these arms, so none is taken. "
      + "ACP publishes no limit for a lasting bend, so § 27.305's no permanent bend at the limit load is not checked.",
    notCounted: "Not counted: the clamps and the motor mount (drawn only: the frame's mass is one declared figure), the motor leads, "
      + "the thin wall's local buckling, twisting in a yaw or a gust, vibration and fatigue, heat, and crash damage.",
    caveat: LOAD_CAVEAT,
    scene: {
      phi: one.phi, motors: one.rotors.map((q) => q.motor), clampM: arm.clampM, spanM: arm.spanM, tipM: arm.tipM, escM: r.escOnArm ? arm.escM : null,
      EI: r.sc.EI, I: r.sc.I, c: r.sc.c, loads: r.loads.map(({ F, a }) => ({ F, a })), wNm: r.w, Cy: r.Cy, ex, ref,
      arrows, couple: Math.abs(r.Cy) > 1e-9 ? { sign: Math.sign(r.Cy), text: `Turning reaction ${moment(r.Cy, system)}` } : null,
      weak: { xM: arm.clampM + r.weakX, cos: Math.cos(r.squeezedAt), sin: Math.sin(r.squeezedAt), text: `Weak point: ${squeezed.replace(/^the /, "")}`, on: !!st.weak },
      clampText: "Held here: the plate edge",
    },
  };
}
