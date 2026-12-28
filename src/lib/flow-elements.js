/* =====================================================================
   FLOW ELEMENTS (CHG-107, WT-4 part 3) — what the sizer's checks see
   =====================================================================
   The Wind tunnel tab's 3D picture of the sized aircraft as the flow
   elements the app's own methods use: the wing as its vortex lattice
   (CHG-105, TN D-6142), the fuselage as Munk's slender body (CHG-106,
   NACA Report 184) and every rotor or propeller as an actuator disc with
   its slipstream (momentum theory). This module works out every number
   and every shape; the scene only draws them. It is a PICTURE: nothing
   here changes the design, and no force is read from it.

   SOURCES, read on the page images
   - W. Z. Stepniewski, "Rotary-Wing Aerodynamics, Volume I: Basic
     Theories of Rotor Aerodynamics", NASA CR-3082, 1979:
       eq. (2.17), printed p. 55: the fully developed slipstream's radius
         R_u / R = sqrt[(1 + V/v) / (2 + V/v)]
       for axial translation at V with the induced velocity v at the disc;
       in hover 0.707. Eq. (2.17b) writes it in V / v_h.
       Section 4.1, printed pp. 154-156: the rotor with a single
       cylindrical wake (many blades, constant circulation, no
       contraction); eq. (4.19) v_P = (1/4 pi)(dGamma/dy)[omega(y2) -
       omega(y1)], omega the solid angle; at the disc v = -1/2 dGamma/dy,
       far below 2v, as momentum theory has it.
   - On the cylinder's axis the solid angle of a circle of radius R seen
     from a distance s along its axis is 2 pi (1 - s / sqrt(s^2 + R^2)),
     so eq. (4.19) gives the axial speed s radii below the disc
         w / v = 1 + s / sqrt(1 + s^2)
     (the gate checks this against Biot-Savart summed over rings).
   - Momentum theory for the disc's own induced velocity in axial flow,
     T = 2 rho A v (V + v), so v = -V/2 + sqrt(V^2/4 + T / (2 rho A));
     the gate checks it reproduces eq. (2.17b) as printed.

   WHAT IS A PICTURE AND SAYS SO
   - The tube's shape between the disc and the far wake: continuity with
     the axial speed of the UNCONTRACTED cylinder's axis, as if uniform
     across the tube. It meets eq. (2.17) far downstream and the disc's
     radius at the disc, and nothing in between is claimed.
   - Measured tip vortices contract less than momentum theory's 0.707:
     NASA TM-81232 (Caradonna and Tung, 1981) fig. 9 and CR-3082 fig. 4.38
     plot it. No tip-vortex helix is drawn (Landgrebe's prescribed wake,
     USAAMRDL TR 71-24, was not read).
   - Munk's cross-flow load on the body: eq. 23 of R-184, dF/dx = q sin 2a
     dS/dx, with the k2 - k1 of CHG-106, on the ellipsoid of the same
     length and volume; the arrows are per unit q sin 2a.
   - The lattice is drawn coarser than the Wing & Aero tab's check
     (PICTURE_ROWS rows a side) and loaded to the sizer's cruise CL.
   ===================================================================== */
import { aircraftGeometry } from "../engine/geometry.js";
import { tiltPt } from "../engine/mesh.js";
import { G0 } from "../engine/constants.js";
import { sizedWingOf, latticeOf } from "./wing-lattice.js";
import { fuselageMoment } from "./slender-body.js";

export const FLOW_TITLE = "Flow Elements in 3D — the Wing as a Vortex Lattice, the Body as a Slender Body, the Rotors as Actuator Discs";
export const FLOW_CONDITIONS = Object.freeze(["cruise", "hover"]);
/** Lattice rows a side drawn in the picture (the Wing & Aero tab's check uses 40 and 80). */
export const PICTURE_ROWS = 12;
/** Slipstream tubes are drawn to this many disc radii downstream, at this many stations. */
export const WAKE_LENGTH_R = 4;
export const TUBE_STATIONS = 33;
/** Arrows along the body for Munk's cross-flow load. */
export const BODY_ARROWS = 15;
/** The wing's trailing legs are drawn this many semi-spans aft of the trailing edge. */
export const TRAIL_LENGTH_B2 = 1.2;

/** Axial speed on the axis of a semi-infinite vortex cylinder, s radii downstream of its disc, over the speed at the
    disc (CR-3082 eq. 4.19 with the solid angle of a circle on its axis): 1 at the disc, 2 far downstream. */
export function cylinderAxisSpeed(s) {
  return 1 + s / Math.sqrt(1 + s * s);
}

/** Induced velocity at an actuator disc of area A giving thrust T in a stream V along its axis (momentum theory). */
export function inducedAtDisc(T, rho, A, V = 0) {
  if (!(T > 0 && rho > 0 && A > 0 && V >= 0)) return null;
  return -V / 2 + Math.sqrt((V * V) / 4 + T / (2 * rho * A));
}

/** Far-wake radius over the disc's, CR-3082 eq. (2.17), with Vv = V / v. */
export function farWakeRatio(Vv) {
  return Math.sqrt((1 + Vv) / (2 + Vv));
}

/** The tube's radius over the disc's, s radii downstream: continuity with the cylinder's axial speed (a picture). */
export function tubeRatio(s, Vv) {
  return Math.sqrt((Vv + 1) / (Vv + cylinderAxisSpeed(s)));
}

/** The tube's profile from the disc to WAKE_LENGTH_R radii: [{ s, r }] in disc radii. */
export function tubeProfile(Vv, n = TUBE_STATIONS, sMax = WAKE_LENGTH_R) {
  return Array.from({ length: n }, (_, i) => { const s = (sMax * i) / (n - 1); return { s, r: tubeRatio(s, Vv) }; });
}

/* The body: Munk's ellipsoid of the same length and volume, on the fuselage's own axis (the height of its fullest
   station), and his cross-flow load per unit q sin 2a at BODY_ARROWS stations. */
function bodyOf(SR, params, fus, condition) {
  const M = fuselageMoment(SR, params);
  if (M.status === "no-body" || !fus) return null;
  const st = fus.stations ?? [];
  const full = st.reduce((b, s) => (s.w * s.h > (b?.w ?? 0) * (b?.h ?? 0) ? s : b), null);
  const a = M.L / 2, b = M.dE / 2, xc = fus.x0 + a, zc = (fus.z ?? 0) + (full?.dz ?? 0);
  const arrows = [];
  if (condition === "cruise" && M.status === "ok") {
    for (let i = 0; i < BODY_ARROWS; i++) {
      const xi = -1 + (2 * (i + 0.5)) / BODY_ARROWS;                 // -1 nose .. +1 tail
      const dSdx = (-2 * Math.PI * b * b * xi) / a;                  // S = pi b^2 (1 - xi^2), x aft
      arrows.push({ x: xc + a * xi, xi, f: M.k * dSdx });            // m: dF/dx over q sin 2a
    }
  }
  return { status: M.status, L: M.L, dE: M.dE, a, b, xc, y: fus.y ?? 0, zc, k: M.k ?? null, vol: M.vol,
    couple: M.status === "ok" ? M.k * M.vol : null, CmaMunk: M.CmaMunk ?? null, arrows };
}

/* The wing: a coarse lattice at the sizer's cruise CL, placed at the geometry's root leading edge. */
function wingOf(SR, params, wb) {
  const wing = sizedWingOf(SR);
  if (!wing || !wb) return null;
  const L = latticeOf(wing, PICTURE_ROWS);
  const CL = Number(SR.CLcruise), U = Number(params?.vCruise);
  if (!(CL > 0 && U > 0)) return null;
  let Lh = 0;
  for (const p of L.sol.panels) Lh += p.g * (p.yb - p.ya);
  const scale = (CL * U * wing.S) / (4 * Lh);                       // lift 2 rho U sum(Gamma dy) = q S CL
  const X = (x) => wb.x + x, Z = wb.z;
  const bound = L.sol.panels.map((p) => ({ a: [X(p.xa), p.ya, Z], b: [X(p.xb), p.yb, Z], G: p.g * scale }));
  const strips = L.sol.strips.map((s) => s.G * scale);
  const xTE = X(wing.cr), xEnd = xTE + TRAIL_LENGTH_B2 * wing.b2;
  /* the trailing legs at each row's edge carry the jump in the strips' circulation; the root's legs cancel */
  const rows = L.sol.strips;
  const trail = rows.map((r, i) => ({ y: r.yb, G: strips[i] - (i + 1 < rows.length ? strips[i + 1] : 0) }))
    .map((t) => ({ ...t, x0: X(wing.xLE(t.y) + wing.chord(t.y)), x1: xEnd }));
  return { CL, U, S: wing.S, b2: wing.b2, rows: PICTURE_ROWS, nc: L.nc, CLa: L.CLa, bound, trail,
    Gmax: Math.max(...strips), Gtip: trail.at(-1).G, z: Z,
    outline: [[X(0), 0], [X(wing.xLE(wing.b2)), wing.b2], [X(wing.cr), wing.b2], [X(wing.cr), 0]] };
}

/* A rotor's disc in the pose the condition holds, with its axis (the way the slipstream goes). */
function poseOf(r, condition) {
  if (r.kind === "pusher") return { c: [r.x, r.y, r.z], axis: [1, 0, 0] };
  if (condition === "cruise" && r.tilting && r.hinge) {
    const ang = Math.PI / 2;                                         // tilted through 90 deg to the airplane pose
    const c = tiltPt(r.x - r.hinge.x, r.y - r.hinge.y, r.z - r.hinge.z, r.hinge.x, r.hinge.y, r.hinge.z, ang);
    return { c, axis: [1, 0, 0] };                                   // the disc faces forward, the stream goes aft
  }
  return { c: [r.x, r.y, r.z], axis: [0, 0, -1] };                   // hover: the stream goes down
}

/**
 * The picture's plan for one flight condition.
 * @param SR the sizing result; @param params the design's inputs; @param condition "cruise" | "hover"
 * @returns {status: "none" | "ok", condition, wing, body, discs, notes}
 */
export function flowPlan(SR, params, condition = "cruise") {
  if (!FLOW_CONDITIONS.includes(condition)) throw new Error(`flowPlan: unknown condition ${condition}`);
  /* no sizing result, or a geometry with no fuselage and no rotor: nothing to draw */
  if (!SR || !(Number(SR.MTOW) > 0)) return { status: "none", condition };
  let g = null;
  try { g = aircraftGeometry(params, SR); } catch { g = null; }
  if (!g || !Array.isArray(g.bodies) || !g.bodies.some((b) => ["fuselage", "rotor", "pusher"].includes(b.kind))) return { status: "none", condition };
  const fus = g.bodies.find((b) => b.kind === "fuselage") ?? null;
  const wb = g.bodies.find((b) => b.kind === "wing") ?? null;
  const rotors = g.bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher");
  const notes = [];
  const body = bodyOf(SR, params, fus, condition);
  const wing = condition === "cruise" ? wingOf(SR, params, wb) : null;
  const discs = [];
  if (condition === "hover") {
    const DL = Number(SR.DL_hover_Nm2), rho = Number(SR.drv?.rhoHov);
    for (const r of rotors.filter((b) => b.kind === "rotor")) {
      const A = Math.PI * r.radius * r.radius, v = inducedAtDisc(DL * A, rho, A, 0);
      discs.push({ label: r.label, R: r.radius, ...poseOf(r, "hover"), T: DL * A, v, Vv: 0, ratio: farWakeRatio(0),
        profile: tubeProfile(0), working: v != null });
    }
  } else {
    const W = Number(SR.MTOW) * G0, T = Number(SR.TW_cruise) * W, rho = Number(SR.drv?.rhoCr), V = Number(params?.vCruise);
    /* the cruise units: the pushers and the tilting rotors (the geometry stops every rotor that does not tilt) */
    const units = rotors.filter((b) => b.kind === "pusher" || b.tilting);
    const each = units.length ? T / units.length : null;
    for (const r of rotors) {
      const working = units.includes(r);
      const A = Math.PI * r.radius * r.radius, v = working ? inducedAtDisc(each, rho, A, V) : null;
      const Vv = v ? V / v : null;
      discs.push({ label: r.label, R: r.radius, ...poseOf(r, "cruise"), T: working ? each : 0, v, Vv,
        ratio: Vv != null ? farWakeRatio(Vv) : null, profile: Vv != null ? tubeProfile(Vv) : null, working: v != null });
    }
    if (!units.length) notes.push("edgewise");
    if (!wing) notes.push("no-wing");
  }
  if (!body) notes.push("no-body");
  else if (condition === "cruise" && body.status !== "ok") notes.push(`body-${body.status}`);
  const pts = [];
  if (body) pts.push([body.xc - body.a, body.y - body.b, body.zc - body.b], [body.xc + body.a, body.y + body.b, body.zc + body.b]);
  if (wing) { pts.push([wing.outline[0][0], -wing.b2, wing.z], [wing.trail[0].x1, wing.b2, wing.z]); }
  for (const d of discs) {
    const tip = d.c.map((c, i) => c + d.axis[i] * (d.profile ? WAKE_LENGTH_R * d.R : 0));
    pts.push(d.c.map((c) => c - d.R), d.c.map((c) => c + d.R), tip);
  }
  const lo = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])));
  return { status: "ok", condition, config: g.config?.key ?? null, wing, body, discs, notes,
    box: { lo, hi }, rho: condition === "hover" ? Number(SR.drv?.rhoHov) : Number(SR.drv?.rhoCr),
    DL: condition === "hover" ? Number(SR.DL_hover_Nm2) : null, V: condition === "cruise" ? Number(params?.vCruise) : 0 };
}
