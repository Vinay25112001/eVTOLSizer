/* =====================================================================
   FLOW ELEMENTS GATE (CHG-107, WT-4 part 3)
   =====================================================================
   The Wind tunnel tab draws the sized aircraft in 3D as the flow elements
   the app's checks use (src/lib/flow-elements.js, the scene and panel in
   src/panels/flow-elements/). This gate holds:

   1. THE VORTEX CYLINDER (NASA CR-3082 section 4.1, read on the page
      images): the axial speed on its axis, 1 + s / sqrt(1 + s^2) of the
      disc's, against Biot-Savart summed over its rings; 1 at the disc and
      2 far below, as momentum theory has it.
   2. MOMENTUM THEORY: the disc's induced velocity satisfies T = 2 rho A v
      (V + v); the far wake's radius is CR-3082 eq. (2.17), and the same
      as eq. (2.17b) as printed; 0.707 in hover; the contraction fades in
      fast axial flow.
   3. THE TUBE: the disc's radius at the disc, eq. (2.17)'s far
      downstream, narrowing all the way, and continuity at every station.
   4. THE WING: the drawn lattice is the Wing & Aero tab's solver at
      PICTURE_ROWS rows, its circulations carry the sizer's cruise lift,
      the trailing legs carry the jumps and sum to the root's, and every
      element sits on the sized wing.
   5. THE BODY: Munk's ellipsoid of the same length and volume, his load
      sampled exactly, summing to no force and to CHG-106's couple.
   6. THE DISCS on the six layouts as the app switches to them: one per
      rotor, the sizer's hover thrust in hover and its cruise thrust over
      its cruise units in cruise, the tilted discs in the airplane pose,
      the edgewise layouts with no cruise slipstream.
   7. NOTHING CHANGED, THE REFUSALS, AND WHAT IMPORTS WHAT (three.js only
      in the lazy scene, and the scene reads only the plan).
   8. THE TAB, rendered: the panel under the smoke tunnel, its banner,
      rows in SI and imperial for both conditions, and the notes.
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  cylinderAxisSpeed, inducedAtDisc, farWakeRatio, tubeRatio, tubeProfile, flowPlan,
  FLOW_CONDITIONS, PICTURE_ROWS, WAKE_LENGTH_R, TUBE_STATIONS, BODY_ARROWS, TRAIL_LENGTH_B2,
} from "../src/lib/flow-elements.js";
import { sizedWingOf, latticeOf, LATTICE_CHORDWISE } from "../src/lib/wing-lattice.js";
import { fuselageMoment } from "../src/lib/slender-body.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { G0 } from "../src/engine/constants.js";
import * as CFG from "../src/engine/configuration.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ── 1. The vortex cylinder ───────────────────────────────────────── */
console.log("1. THE VORTEX CYLINDER (CR-3082 s. 4.1): the axial speed on its axis");
/* Biot-Savart on the axis of a ring of radius 1 and circulation dG, a distance h away: dG / (2 (1 + h^2)^1.5).
   A cylinder from the disc (depth 0) down to infinity, of circulation gamma per length, seen from depth s on the
   axis; gamma = 2 makes the disc's speed 1. Midpoint rule in t, with depth = e^t - 1, out to 10^5 radii. */
function ringSum(s, n = 400000, H = 1e5) {
  const T = Math.log(1 + H), dt = T / n;
  let w = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * dt, h = Math.exp(t) - 1, d = h - s;
    w += (2 * Math.exp(t) * dt) / (2 * Math.pow(1 + d * d, 1.5));
  }
  return w;
}
const SS = [0, 0.25, 0.5, 1, 2, 4];
const sums = SS.map((s) => ({ s, num: ringSum(s), law: cylinderAxisSpeed(s) }));
check("the law 1 + s / sqrt(1 + s^2) is Biot-Savart summed over the cylinder's rings to 1e-5, at the disc and 0.25 to 4 radii below",
  sums.every((r) => near(r.num, r.law, 1e-5)), sums.map((r) => `${r.s}: ${r.num.toFixed(6)} / ${r.law.toFixed(6)}`).join("  "));
check("1 at the disc, 2 far below (CR-3082 eqs. 4.19a and 4.19b: v and 2v), and rising all the way down",
  cylinderAxisSpeed(0) === 1 && near(cylinderAxisSpeed(1e6), 2, 1e-9)
  && SS.every((s, i) => i === 0 || cylinderAxisSpeed(s) > cylinderAxisSpeed(SS[i - 1])));

/* ── 2. Momentum theory ───────────────────────────────────────────── */
console.log("\n2. MOMENTUM THEORY: the disc's induced velocity and the far wake (CR-3082 eq. 2.17)");
const cases = [[1000, 1.225, 3, 0], [1000, 1.225, 3, 10], [337, 1.1116, 4.41, 67], [25000, 1.0, 50, 2], [5, 1.2, 0.1, 40]];
check("v = -V/2 + sqrt(V^2/4 + T/(2 rho A)) gives back T = 2 rho A v (V + v) to 1e-12 of T, in hover and in axial flow",
  cases.every(([T, r, A, V]) => { const v = inducedAtDisc(T, r, A, V); return v > 0 && near(2 * r * A * v * (V + v), T, 1e-12 * T); }));
check("in hover v = sqrt(T / (2 rho A)), the ideal induced velocity of CR-3082 p. 156",
  near(inducedAtDisc(1000, 1.225, 3, 0), Math.sqrt(1000 / (2 * 1.225 * 3)), 1e-12));
/* eq. 2.17b as printed, with the climb speed over the hover induced velocity Vb: v_h = 1 (T = 2 rho A) */
const eq217b = (Vb) => Math.sqrt((Vb / 2 + Math.sqrt(Vb * Vb / 4 + 1)) / (2 * Math.sqrt(Vb * Vb / 4 + 1)));
const VB = [0, 0.5, 1, 2, 5, 10];
check("eq. (2.17) with momentum theory's v is eq. (2.17b) as printed, at V / v_h = 0 to 10",
  VB.every((Vb) => { const v = inducedAtDisc(2 * 1.2 * 3, 1.2, 3, Vb); return near(farWakeRatio(Vb / v), eq217b(Vb), 1e-12); }),
  VB.map((Vb) => eq217b(Vb).toFixed(4)).join(" "));
check("0.707 in hover (CR-3082 p. 55), and the contraction fading in fast axial flow (0.995 at V / v_h = 10)",
  farWakeRatio(0).toFixed(3) === "0.707" && near(farWakeRatio(0), Math.SQRT1_2, 1e-15) && eq217b(10) > 0.994 && eq217b(10) < 0.996);
check("no thrust, no density, no area or a negative speed: no induced velocity",
  [[0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 0], [1, 1, 1, -1], [NaN, 1, 1, 0]].every((a) => inducedAtDisc(...a) === null));

/* ── 3. The tube ──────────────────────────────────────────────────── */
console.log("\n3. THE TUBE: from the disc's radius to the far wake's, by continuity");
const KK = [0, 1, 8, 100];
check("the disc's radius at the disc and eq. (2.17)'s far downstream (to 1e-6 at 10^6 radii), for V / v = 0, 1, 8 and 100",
  KK.every((k) => tubeRatio(0, k) === 1 && near(tubeRatio(1e6, k), farWakeRatio(k), 1e-6)));
check("continuity at every drawn station: r^2 (V + w) = R^2 (V + v), w the cylinder's axial speed",
  KK.every((k) => tubeProfile(k).every((p) => near(p.r * p.r * (k + cylinderAxisSpeed(p.s)), k + 1, 1e-12))));
const prof0 = tubeProfile(0);
check(`${TUBE_STATIONS} stations an eighth of a radius apart, from the disc to ${WAKE_LENGTH_R} radii, narrowing all the way; in hover 0.7124 R at the last (0.707 far off)`,
  prof0.length === TUBE_STATIONS && prof0[0].s === 0 && prof0.at(-1).s === WAKE_LENGTH_R && prof0.every((p, i) => near(p.s, i / 8, 1e-15))
  && prof0.every((p, i) => i === 0 || p.r < prof0[i - 1].r) && prof0.at(-1).r.toFixed(4) === "0.7124", prof0.at(-1).r.toFixed(5));

/* ── the designs ──────────────────────────────────────────────────── */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS)), P0 = DEFAULT_PARAMS;
/* the app's configuration switch, replayed from the default as validation/evtol-build-lab.mjs replays it */
function appSwitch(key) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
  if (dflt.vCruise_ms && isFinite(dflt.vCruise_ms)) next.vCruise = dflt.vCruise_ms;
  if (dflt.LD_target && isFinite(dflt.LD_target)) next.LD = dflt.LD_target;
  if (dflt.etaHov && isFinite(dflt.etaHov)) next.etaHov = dflt.etaHov;
  if (dflt.tipSpeed_ms && isFinite(dflt.tipSpeed_ms)) next.tipSpeed = dflt.tipSpeed_ms;
  const w = Number(next.fusDiam) || Number(q.fusDiam) || 1.65;
  if (dflt.fusFineness && isFinite(dflt.fusFineness)) next.fusLen = +(dflt.fusFineness * w).toFixed(2);
  if (dflt.ewf && isFinite(dflt.ewf)) next.ewf = dflt.ewf;
  next.fusHeight = dflt.fusHeightRatio && isFinite(dflt.fusHeightRatio) ? +(dflt.fusHeightRatio * w).toFixed(2) : undefined;
  if (dflt.wingLoadingNm2 && isFinite(dflt.wingLoadingNm2)) next.wingLoadingNm2 = dflt.wingLoadingNm2;
  next.twRatio = Math.max(1.30, CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}
const KEYS = Object.keys(CFG.CONFIGURATIONS);
const CASES = KEYS.map((key) => { const p = appSwitch(key), r = runSizing(engineInputs(p)); return { key, p, r, cr: flowPlan(r, p, "cruise"), hv: flowPlan(r, p, "hover") }; });
const C0 = flowPlan(SR0, P0, "cruise"), H0 = flowPlan(SR0, P0, "hover");

/* ── 4. The wing ──────────────────────────────────────────────────── */
console.log("\n4. THE WING: the Wing & Aero tab's lattice, loaded to the sizer's cruise lift");
const W0 = C0.wing, wing0 = sizedWingOf(SR0), wb0 = aircraftGeometry(P0, SR0).bodies.find((b) => b.kind === "wing");
const L12 = latticeOf(wing0, PICTURE_ROWS);
const scale0 = W0.bound[0].G / L12.sol.panels[0].g;
check(`the lattice is the Wing & Aero tab's solver at ${PICTURE_ROWS} rows a side and ${LATTICE_CHORDWISE} chordwise (${PICTURE_ROWS * LATTICE_CHORDWISE} bound vortices a side), each circulation the solver's times one factor`,
  W0.rows === PICTURE_ROWS && W0.nc === LATTICE_CHORDWISE && W0.bound.length === L12.sol.panels.length && W0.bound.length === PICTURE_ROWS * LATTICE_CHORDWISE
  && W0.bound.every((b, i) => near(b.G, L12.sol.panels[i].g * scale0, 1e-12 * Math.abs(b.G))) && W0.CLa === L12.CLa);
const liftCL = (w) => (4 * w.bound.reduce((s, b) => s + b.G * (b.b[1] - b.a[1]), 0)) / (w.U * w.S);
check("the drawn circulations carry the sizer's cruise lift: 2 rho U sum(Gamma dy), both halves, is q S CL, CL 0.549 at 67 m/s, for every winged layout",
  near(liftCL(W0), SR0.CLcruise, 1e-12) && W0.CL === SR0.CLcruise && W0.U === P0.vCruise
  && CASES.filter((c) => c.cr.wing).every((c) => near(liftCL(c.cr.wing), c.r.CLcruise, 1e-12)) && CASES.filter((c) => c.cr.wing).length === 4,
  `CL ${liftCL(W0).toFixed(6)}; winged ${CASES.filter((c) => c.cr.wing).map((c) => c.key).join(" ")}`);
const strips = L12.sol.strips.map((s) => s.G * scale0);
check("each trailing leg carries the jump in the strips' circulation, the tip's the last strip's, and together the root strip's (32.1 m^2/s on the default)",
  W0.trail.length === PICTURE_ROWS && W0.trail.every((t, i) => near(t.G, strips[i] - (strips[i + 1] ?? 0), 1e-12))
  && near(W0.Gtip, strips.at(-1), 1e-12) && near(W0.trail.reduce((s, t) => s + t.G, 0), strips[0], 1e-9) && W0.Gmax === Math.max(...strips) && W0.Gmax.toFixed(1) === "32.1",
  `root ${strips[0].toFixed(3)}, tip ${W0.Gtip.toFixed(3)}`);
const X0 = wb0.x;
check("on the sized wing: the first bound vortex a sixteenth of the root chord aft of the root leading edge, every leg from the straight trailing edge to 1.2 semi-spans aft, all at the wing's height",
  near(W0.bound[0].a[0], X0 + 0.25 / LATTICE_CHORDWISE * wing0.cr, 1e-12) && W0.bound[0].a[1] === 0
  && W0.trail.every((t) => near(t.x0, X0 + wing0.cr, 1e-12) && near(t.x1, X0 + wing0.cr + TRAIL_LENGTH_B2 * wing0.b2, 1e-12))
  && near(W0.trail.at(-1).y, wing0.b2, 1e-12) && W0.bound.every((b) => b.a[2] === wb0.z && b.b[2] === wb0.z) && W0.z === wb0.z);
check("hover draws no lattice", H0.wing === null);

/* ── 5. The body ──────────────────────────────────────────────────── */
console.log("\n5. THE BODY: Munk's ellipsoid and his cross-flow load (NACA R-184 eq. 23)");
const B0 = C0.body, M0 = fuselageMoment(SR0, P0);
check("the ellipsoid of the same length and volume as CHG-106's: 8.613 m long, 1.565 m across, 11.05 m^3",
  near(2 * B0.a, M0.L, 1e-12) && near((4 / 3) * Math.PI * B0.a * B0.b * B0.b, M0.vol, 1e-9) && near(2 * B0.b, M0.dE, 1e-12)
  && B0.L === 8.613 && (2 * B0.b).toFixed(3) === "1.565" && B0.vol.toFixed(2) === "11.05");
const fus0 = aircraftGeometry(P0, SR0).bodies.find((b) => b.kind === "fuselage");
const full0 = fus0.stations.reduce((m, q) => (q.w * q.h > m.w * m.h ? q : m));
check("on the sized fuselage: from its nose to its tail, on the centre line, at the height of its fullest station (0.636 m)",
  near(B0.xc - B0.a, fus0.x0, 1e-12) && near(B0.xc + B0.a, fus0.x0 + M0.L, 1e-12) && B0.y === 0 && near(B0.zc, fus0.z + full0.dz, 1e-12) && B0.zc.toFixed(3) === "0.636",
  `${B0.xc} ${B0.zc}`);
check(`${BODY_ARROWS} arrows, each Munk's load per unit q sin 2a at its station exactly: (k2 - k1) dS/dx, S = pi b^2 (1 - xi^2)`,
  B0.arrows.length === BODY_ARROWS && B0.arrows.every((a, i) => {
    const xi = -1 + (2 * (i + 0.5)) / BODY_ARROWS;
    return near(a.xi, xi, 1e-15) && near(a.f, (M0.k * -2 * Math.PI * B0.b * B0.b * xi) / B0.a, 1e-12) && near(a.x, B0.xc + B0.a * xi, 1e-12);
  }));
const dx = M0.L / BODY_ARROWS, fsum = B0.arrows.reduce((s, a) => s + a.f * dx, 0), msum = B0.arrows.reduce((s, a) => s + a.f * dx * (B0.xc - a.x), 0);
check("they sum to no force, and their moment is Munk's couple (k2 - k1) vol = 9.44 m^3 per unit q sin 2a to 0.5 % (the midpoint rule's own 0.44 %)",
  Math.abs(fsum) < 1e-12 && Math.abs(msum / B0.couple - 1) < 0.005 && Math.abs(msum / B0.couple - 1) > 0.004 && B0.couple.toFixed(3) === "9.443",
  `sum ${fsum.toExponential(2)}, moment ${msum.toFixed(4)} / ${B0.couple.toFixed(4)}`);
check("the couple is CHG-106's: (k2 - k1) vol = Cm_alpha,Munk S c / 2, the nose up on the forebody",
  near(B0.couple, (M0.CmaMunk * SR0.Swing * SR0.MAC) / 2, 1e-12) && B0.arrows[0].f > 0 && B0.arrows.at(-1).f < 0 && B0.k === M0.k);
check("hover draws the body with no load; a body the check refuses (the multicopter's, no wing) has no load either",
  H0.body && H0.body.arrows.length === 0 && CASES.find((c) => c.key === "multicopter").cr.body.arrows.length === 0
  && CASES.find((c) => c.key === "multicopter").cr.notes.includes("body-no-wing"));

/* ── 6. The discs ─────────────────────────────────────────────────── */
console.log("\n6. THE DISCS: six layouts as the app switches to them");
const geoRotors = (c) => aircraftGeometry(c.p, c.r).bodies.filter((b) => b.kind === "rotor");
check("hover: one disc per lifting rotor (no pusher), each at the sizer's hover disc loading; together the sizer's hover thrust to 2e-4 (its loading is printed to 0.1 N/m^2)",
  CASES.every((c) => c.hv.discs.length === geoRotors(c).length && c.hv.discs.length === c.r.nPropHover
    && c.hv.discs.every((d) => near(d.T, c.r.DL_hover_Nm2 * Math.PI * d.R * d.R, 1e-9) && d.working && d.Vv === 0 && near(d.ratio, Math.SQRT1_2, 1e-15))
    && Math.abs(c.hv.discs.reduce((s, d) => s + d.T, 0) / c.r.drv.T_hov - 1) < 2e-4),
  CASES.map((c) => `${c.key} ${c.hv.discs.length}: ${(c.hv.discs.reduce((s, d) => s + d.T, 0) / c.r.drv.T_hov).toFixed(5)}`).join("  "));
const winged = CASES.filter((c) => ["liftcruise", "hybrid", "hybridPusher", "tiltrotor"].includes(c.key));
/* 38 rotors: lift + cruise 4 (its pusher is not a rotor body), hybrid 12,
   hybrid with pusher 6, tilt-rotor 6,
   side-by-side 2, and the multicopter's 8 on its ring since CHG-139 (4 before). */
const geoAll = CASES.flatMap((c) => aircraftGeometry(c.p, c.r).bodies.filter((b) => b.kind === "rotor"));
check("the geometry stops every rotor that does not tilt and no rotor that does, so the tilting rotors and the pushers are the cruise units",
  geoAll.length === 38 && geoAll.every((b) => !(b.tilting && b.stopped)) && CASES.filter((c) => ["hybrid", "hybridPusher", "liftcruise"].includes(c.key))
    .every((c) => aircraftGeometry(c.p, c.r).bodies.filter((b) => b.kind === "rotor").every((b) => b.tilting !== b.stopped)), `${geoAll.length} rotors`);
check("cruise: the working discs are the sizer's cruise units (lift + cruise 1, hybrid 6, hybrid with pusher 3, tiltrotor 6), sharing its cruise thrust T/W W",
  winged.length === 4 && winged.every((c) => {
    const on = c.cr.discs.filter((d) => d.working);
    return on.length === c.r.nCruiseUnits && near(on.reduce((s, d) => s + d.T, 0), c.r.TW_cruise * c.r.MTOW * G0, 1e-9 * c.r.MTOW * G0)
      && on.every((d) => near(d.v, inducedAtDisc(d.T, c.r.drv.rhoCr, Math.PI * d.R * d.R, c.p.vCruise), 1e-15) && near(d.ratio, farWakeRatio(c.p.vCruise / d.v), 1e-15));
  }), winged.map((c) => `${c.key} ${c.cr.discs.filter((d) => d.working).length}/${c.r.nCruiseUnits}`).join("  "));
const tilt = winged.flatMap((c) => aircraftGeometry(c.p, c.r).bodies.filter((b) => b.kind === "rotor" && b.tilting && !b.stopped && b.hinge)
  .map((b) => ({ b, d: c.cr.discs.find((d) => d.label === b.label) })));
check("the 14 tilted discs (hybrid 6, hybrid with pusher 2, tiltrotor 6) in the airplane pose: turned a quarter turn about the hinge, as far from it as in hover, ahead of it, facing forward with the stream aft; the pushers' streams aft; hover's down",
  tilt.length === 14 && tilt.every(({ b, d }) => {
    const h = b.hinge, r0 = Math.hypot(b.x - h.x, b.z - h.z), r1 = Math.hypot(d.c[0] - h.x, d.c[2] - h.z);
    const turned = (b.x - h.x) * (d.c[0] - h.x) + (b.z - h.z) * (d.c[2] - h.z);   // a quarter turn: the arm is square to hover's
    return near(r0, r1, 1e-12) && Math.abs(turned) < 1e-9 * r0 * r0 && d.c[0] < h.x && d.c[1] === b.y && d.axis.join() === "1,0,0";
  }) && CASES.flatMap((c) => c.cr.discs.filter((d) => d.label === "Cruise pusher")).every((d) => d.axis.join() === "1,0,0" && d.working)
  && CASES.every((c) => c.hv.discs.every((d) => d.axis.join() === "0,0,-1")), `${tilt.length} tilted`);
const edge = CASES.filter((c) => ["multicopter", "sideBySide"].includes(c.key));
check("the multicopter and the side-by-side fly their rotors edgewise: no working disc, no slipstream, no lattice, and the panel says why",
  edge.length === 2 && edge.every((c) => c.cr.discs.every((d) => !d.working && d.profile === null && d.T === 0) && c.cr.notes.includes("edgewise") && c.cr.notes.includes("no-wing") && c.cr.wing === null));
const idle0 = C0.discs.filter((d) => !d.working), on0 = C0.discs.filter((d) => d.working);
check("the default (hybrid) in cruise: 6 of 12 discs working at 0.498 m/s induced, V/v 135, far wake 0.9963 R; the 6 stopped ones drawn idle; in hover 12 at 14.09 m/s",
  on0.length === 6 && idle0.length === 6 && on0[0].v.toFixed(3) === "0.498" && Math.round(on0[0].Vv) === 135 && on0[0].ratio.toFixed(4) === "0.9963"
  && idle0.every((d) => d.profile === null) && H0.discs.length === 12 && H0.discs[0].v.toFixed(2) === "14.09" && H0.DL === 485.8,
  `${on0[0].v} ${on0[0].Vv} ${on0[0].ratio} ${H0.discs[0].v}`);

/* ── 7. Nothing changed, the refusals, the imports ────────────────── */
console.log("\n7. NOTHING CHANGED, THE REFUSALS, WHAT IMPORTS WHAT");
const SRf = runSizing(engineInputs(DEFAULT_PARAMS)), Pf = { ...DEFAULT_PARAMS }, before = JSON.stringify([SRf, Pf]);
FLOW_CONDITIONS.forEach((c) => flowPlan(SRf, Pf, c));
check("a fresh sizing result and its inputs are not changed by drawing them in either condition", JSON.stringify([SRf, Pf]) === before);
let threw = false;
try { flowPlan(SR0, P0, "landing"); } catch { threw = true; }
check("nothing to draw with no sizing result, an empty one, or one with no mass (the geometry alone draws an aircraft); an unknown condition is an error",
  flowPlan(null, null).status === "none" && flowPlan({}, {}).status === "none" && flowPlan(null, P0).status === "none"
  && [{}, { ...SR0, MTOW: NaN }, { ...SR0, MTOW: 0 }].every((r) => flowPlan(r, P0).status === "none") && threw);
const src = (f) => readFileSync(join(ROOT, f), "utf8");
const imports = (f) => [...src(f).matchAll(/^\s*import\s[^;]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
const lib = imports("src/lib/flow-elements.js"), scene = imports("src/panels/flow-elements/flow-scene.js"), pane = imports("src/panels/flow-elements/FlowElementsPanel.jsx");
check("three.js only in the lazy scene: the plan imports no three.js and no React, the panel no three.js and the scene only by import(); the scene imports three and the kit, nothing else",
  !lib.some((m) => /three|react/.test(m)) && !pane.some((m) => /three|flow-scene/.test(m)) && src("src/panels/flow-elements/FlowElementsPanel.jsx").includes('import("./flow-scene.js")')
  && scene.join() === "three,../cutaway/kit.js", `${lib.join(" ")} | ${pane.join(" ")} | ${scene.join(" ")}`);
const sceneSrc = src("src/panels/flow-elements/flow-scene.js");
check("the scene reads only the plan: no sizing field, no engine module, no formula of the flow (no sqrt, no momentum, no Munk factor)",
  !/\bSR\b|engine\/|Math\.sqrt\(\s*\(?[A-Za-z]*\s*\/\s*\(2|inducedAtDisc|farWakeRatio|cylinderAxisSpeed|\.k\s*\*/.test(sceneSrc.replace(/\/\*[\s\S]*?\*\//g, "")));

/* ── 8. The tab, rendered ─────────────────────────────────────────── */
console.log("\n8. THE TAB, rendered: the Wind tunnel tab with the flow-elements panel");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".flow-elements-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  writeFileSync(entry, `export { WindTunnelTab } from ${at("src/tabs/WindTunnelTab.jsx")};\nexport { FlowElementsPanel, flowRows } from ${at("src/panels/flow-elements/FlowElementsPanel.jsx")};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const M = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const SI = makeUnits(false), IMP = makeUnits(true);
  const tab = (SR, P, U) => renderToStaticMarkup(React.createElement(M.WindTunnelTab, { SR, params: P, U }));
  const part = (h, key) => { const m = h.match(new RegExp(`data-fe="${key}"[^>]*>([\\s\\S]*?)</div>`)); return m ? text(m[1]) : null; };
  const hSI = tab(SR0, P0, SI), hUS = tab(SR0, P0, IMP);
  const atTunnel = hSI.indexOf('data-wind-tunnel="tab"'), atFe = hSI.indexOf('data-fe="panel"'), atStage = hSI.indexOf('data-fe="stage"');
  const atSmoke = hSI.indexOf("Wind Tunnel — Smoke Picture of a Section"), atTitle = hSI.indexOf("Flow Elements in 3D");
  check("on the Wind tunnel tab, once, under the smoke tunnel, in cruise first, the 3D stage waiting to load (no canvas of its own server-side)",
    atTunnel >= 0 && atSmoke > atTunnel && atTitle > atSmoke && atFe > atTitle && hSI.split('data-fe="panel"').length === 2 && hSI.includes('data-fe-condition="cruise"') && atStage > atFe
    && hSI.includes("Loading the 3D flow elements") && !hSI.slice(atTitle).includes("<canvas"), `${atTunnel} ${atSmoke} ${atTitle} ${atFe} ${atStage}`);
  check("the banner: a picture of the checks' own elements that changes nothing and reads no force",
    part(hSI, "banner") === "A picture of the flow elements the app's own checks use: the wing as the vortex lattice of the Wing & Aero tab, the fuselage as Munk's slender body of the Stability tab, and each rotor as an actuator disc of momentum theory. It changes nothing in the design, and no force is read from it.",
    part(hSI, "banner"));
  const rowsTxt = (P, U) => M.flowRows(P, U).map(([k, l, t]) => `${k}|${l}|${t}`);
  const want = [
    "wing|Wing: vortex lattice|12 rows a side, 4 chordwise, loaded to the sizer's cruise lift at 67 m/s; the Wing & Aero tab prints the lattice's own check",
    "body|Body: Munk's cross-flow load|k2 − k1 0.855, Munk's factor for this body's fineness ratio; the Stability tab prints its moment",
    "discs|Cruise rotors: actuator discs|6 of 12 working; induced 0.498 m/s at the disc, V/v 135, far wake 0.9963 R (CR-3082 eq. 2.17)",
  ];
  const got = rowsTxt(C0, SI);
  check("SI, cruise: the wing, body and rotor rows as pinned", got.join("\n") === want.join("\n"), got.join(" || "));
  const wantH = [
    "discs|Lifting rotors: actuator discs|12 discs at the sizer's hover disc loading; induced 14.1 m/s at the disc, 28.2 m/s far below, far wake 0.7071 R (CR-3082 eq. 2.17, hover)",
    "body|Body|drawn only: Munk's load is for a body in a stream, and in hover the sizer books the body in the downwash as download",
  ];
  check("SI, hover: the rotor and body rows as pinned", rowsTxt(H0, SI).join("\n") === wantH.join("\n"), rowsTxt(H0, SI).join(" || "));
  const us = rowsTxt(C0, IMP).join(" || "), usH = rowsTxt(H0, IMP).join(" || ");
  check("imperial: the speeds in knots (130 kts, 0.968 kts at the disc; hover 27.4 kts at the disc, 54.8 kts far below); the ratios as in SI",
    us.includes("at 130 kts") && us.includes("induced 0.968 kts at the disc") && us.includes("V/v 135") && us.includes("far wake 0.9963 R")
    && usH.includes("induced 27.4 kts at the disc, 54.8 kts far below") && usH.includes("far wake 0.7071 R") && part(hUS, "banner") === part(hSI, "banner"), `${us} ## ${usH}`);
  /* the picture's rule since CHG-091 (flow-lbm checks it on the tab outside The section in flight, CHG-119): no lift, drag or moment figure; here on every layout's rows */
  const allRows = CASES.flatMap((c) => [c.cr, c.hv].flatMap((P) => [SI, IMP].flatMap((u) => M.flowRows(P, u))));
  const figure = allRows.filter(([, , t]) => /\b(C[LDM]|c[ldm]|CLmax|L\/D)\b\s*[=:]?\s*-?\d/.test(t)
    || /\d\s*(?:N\/m²|lbf\/ft²|m²\/s|ft²\/s|m³|ft³|N·m|lbf·ft|kN|lbf|N)(?![A-Za-z])/.test(t) || /\b(?:root strip|tip leg|couple|each at)\b/.test(t));
  check("the rows print no lift, drag or moment figure, as the panel promises: no coefficient, circulation, disc loading or couple on any layout, in either condition or unit system; the wing and body rows name the tab that prints their loads",
    allRows.length >= 12 && figure.length === 0 && allRows.filter(([k]) => k === "wing").every(([, , t]) => t.endsWith("the Wing & Aero tab prints the lattice's own check"))
    && allRows.filter(([k, l]) => k === "body" && l !== "Body").every(([, , t]) => t.endsWith("the Stability tab prints its moment"))
    && allRows.some(([k]) => k === "wing") && allRows.some(([k, l]) => k === "body" && l !== "Body"), `${allRows.length} rows; with a figure: ${figure.map((r) => r[2]).join(" | ")}`);
  const limits = part(hSI, "limits"), sources = part(hSI, "sources");
  check("the limits say what is drawn and not claimed: the tube's shape, the measured tip vortices, no helix, the coarser lattice, no ground",
    !!limits && limits.includes("continuity with the axial speed of an uncontracted vortex cylinder (CR-3082 section 4.1)") && limits.includes("nothing in between is claimed")
    && limits.includes("Measured tip vortices contract less than 0.707 R in hover (NASA TM-81232 fig. 9; CR-3082 fig. 4.38), and no tip-vortex helix is drawn")
    && limits.includes(`drawn with ${PICTURE_ROWS} rows a side, coarser than the Wing & Aero tab's check`) && limits.includes("out of ground effect")
    && !!sources && sources.includes("NASA CR-3082 (1979), eq. 2.17 and section 4.1") && sources.includes("NACA Report 184 (1924), eq. 23 and Table I") && sources.includes("NASA TN D-6142 (1971)"), limits);
  const mc = CASES.find((c) => c.key === "multicopter"), hMC = tab(mc.r, mc.p, SI);
  check("the multicopter: the edgewise and no-wing notes, and the body refused by the slender-body check named",
    part(hMC, "edgewise")?.startsWith("No rotor here turns its disc into the stream in cruise") && part(hMC, "no-wing") === "This design has no wing, so there is no lattice to draw."
    && part(hMC, "body-out") === "The body is drawn without Munk's load: the Stability tab's slender-body check refuses this body (no-wing).", `${part(hMC, "body-out")}`);
  const hNone = renderToStaticMarkup(React.createElement(M.FlowElementsPanel, { SR: null, params: P0, U: SI }));
  check("no sizing result: the panel says there is nothing to draw, and no stage", part(hNone, "none") === "This design has no aircraft geometry to draw, so there are no flow elements to show." && !hNone.includes('data-fe="stage"'));
  const clean = CASES.flatMap((c) => FLOW_CONDITIONS.flatMap((k) => { const P = flowPlan(c.r, c.p, k); return [SI, IMP].map((U) => rowsTxt(P, U).join(" ")); }))
    .concat([hSI, hUS, hMC].map(text));
  check("no NaN, undefined or Infinity in any row or the tab, six layouts in both conditions in SI and imperial", clean.every((t) => !/NaN|undefined|Infinity/.test(t)));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("FLOW ELEMENTS GATE FAILED"); process.exit(1); }
console.log("FLOW ELEMENTS GATE PASSED");
