/* =====================================================================
   PROJECTION — aircraft geometry to flat polygons, in one place
   =====================================================================
   These three functions were private to Aircraft3D.jsx, which was fine
   while it was the only view that drew the aircraft. The mission
   animation draws the same aircraft at a position on a flight profile,
   and a second copy of the projection is how two views of one aircraft
   start disagreeing — the same argument geometry.js already makes about
   the viewer and the .vsp3 exporter sharing one module.

   Nothing here was changed in the move. The render freeze compares the
   rendered PNGs byte for byte, so if a character of this had drifted the
   gate would have said so rather than this comment.

   CHG-020 changed bodyPolys: the tails and the lofted bodies are now
   drawn from the same stations, spans and in-plane sweeps as the 3-D
   view (validation/tail-views.mjs measures both).

   CHG-028 added aircraftPolys: every body the 3-D view draws, in one
   stated attitude. The nacelles, wheels and control surfaces had no
   branch here and were missing; straight members were rings normal to x
   whatever their direction, so an arm across the fuselage or a pylon
   standing on a boom had no thickness; and a tilting rotor's disc was in
   cruise attitude at its hover place, beside its own stack in hover
   (validation/three-view.mjs measures every body against the mesh).

   They are pure: geometry in, polygons out, no React and no clock.
   ===================================================================== */
import { SC } from "../lib/theme.js";
/* The section ring the 3-D view lofts with: the same stations, the same
   RAVEN rounded-rectangle shape (CHG-020). mesh.js imports nothing. */
import { ring, tiltPt, tiltAngleRad, boomFaces, wheelFaces, controlFaces } from "../engine/mesh.js";
import { wingletFrame } from "../engine/winglet.js";

/* Orthographic projection with yaw/pitch, aircraft axes -> screen. */
export function project(pt, yaw, pitch) {
  const [x, y, z] = pt;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = x * cy + y * sy;
  const y1 = -x * sy + y * cy;
  const z1 = z;
  return { u: y1, v: -(z1 * cp - x1 * sp), depth: x1 * cp + z1 * sp };
}

/* A circle in 3D (rotor disk) sampled as a polygon in the plane z = const. */
export function diskPoints(cx, cy, cz, r, n = 28, tilted = false) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    /* A tilting rotor is drawn in its CRUISE attitude (disk in the x-normal
       plane); a lift rotor is drawn horizontal. That is the visual difference
       between a tiltrotor and a lift+cruise, so it should be visible. */
    pts.push(tilted
      ? [cx, cy + r * Math.cos(t), cz + r * Math.sin(t)]
      : [cx + r * Math.cos(t), cy + r * Math.sin(t), cz]);
  }
  return pts;
}

/* Quads between consecutive section rings: the loft mesh.js draws, through
   the body's own stations, each raised by its dz. */
function loftPolys(b, n, style) {
  const L = b.x1 - b.x0, y = b.y ?? 0;
  const rings = b.stations.map((s) =>
    ring(b.x0 + s.t * L, y, b.z + (s.dz || 0), s.w / 2, s.h / 2, n, s.r || 0));
  const P = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k], B = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      P.push({ pts: [A[i], B[i], B[j], A[j]], ...style });
    }
  }
  return P;
}

export function bodyPolys(b) {
  const P = [];
  /* CONTRAST, and this was the whole bug on first release: the fuselage was
     filled SC.panel (#0F1520) on a SC.bg (#0A0E14) background — near-black on
     near-black — while every other body drew at 0.16-0.30 fill opacity. The
     view rendered 968 polygons and looked like blank space. Bodies now carry
     a visible stroke and a fill with real contrast against the panel. */
  const BODY = { fill: SC.muted, stroke: SC.text, op: 0.30 };
  if ((b.kind === "fuselage" || b.kind === "sponson") && b.stations) {
    /* THE FUSELAGE IS THE ONE THE 3-D VIEW DRAWS (CHG-020). This view drew a
       generic body of revolution, diameter b.diam, on the centreline from
       x = 0, whatever the stations said. RAVEN's fuselage rises 0.636 m to
       its tail, so every tail, mounted on that upswept boom, stood in the air
       behind a body that tapered to a point at z = 0. */
    P.push(...loftPolys(b, 12, BODY));
  } else if (b.kind === "fuselage") {
    /* No stations: the old fineness-ratio body of revolution. */
    const n = 18, r = b.diam / 2;
    const prof = (s) => r * Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, s)), 0.62));
    for (let i = 0; i < n; i++) {
      const s0 = i / n, s1 = (i + 1) / n;
      const x0 = s0 * b.len, x1 = s1 * b.len;
      const r0 = prof(s0), r1 = prof(s1);
      for (let k = 0; k < 12; k++) {
        const t0 = (2 * Math.PI * k) / 12, t1 = (2 * Math.PI * (k + 1)) / 12;
        P.push({ pts: [
          [x0, r0 * Math.cos(t0), r0 * Math.sin(t0)],
          [x1, r1 * Math.cos(t0), r1 * Math.sin(t0)],
          [x1, r1 * Math.cos(t1), r1 * Math.sin(t1)],
          [x0, r0 * Math.cos(t1), r0 * Math.sin(t1)]], ...BODY });
      }
    }
  } else if (b.kind === "wing" || b.kind === "htail") {
    /* The wing and the stabilator: `span` is the full span, the tip LE at
       x + (span/2) tan(sweep), raised by the dihedral, as mesh.js draws them.
       The stabilator had no branch here, so the hybrid three-view had no
       horizontal tail (CHG-020). */
    const sw = Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);
    const dh = Math.tan(((b.dihedralDeg ?? 0) * Math.PI) / 180);
    /* SC.teal and SC.green are the SAME hex (#00C896) in this theme, so a
       teal wing was indistinguishable from a green turning rotor while the
       legend claimed otherwise. The wing uses SC.blue (advisory) instead. */
    const col = b.kind === "wing" ? SC.blue : SC.amber;
    for (const s of [1, -1]) {
      const yT = s * b.span / 2, zT = b.z + Math.abs(yT) * dh;
      const xT = b.x + Math.abs(yT) * sw;
      P.push({ pts: [
        [b.x, 0, b.z], [b.x + b.rootChord, 0, b.z],
        [xT + b.tipChord, yT, zT], [xT, yT, zT]],
        fill: col, stroke: col, op: 0.55 });
    }
  } else if (b.kind === "winglet") {
    /* A WINGLET (CHG-137): one body per tip, on wingletFrame's points, in the wing's colour. */
    const F = wingletFrame(b);
    P.push({ pts: [F.root, F.rootTE, F.tipTE, F.tip], fill: SC.blue, stroke: SC.blue, op: 0.55 });
  } else if (b.kind === "vtail") {
    /* A V-TAIL PANEL'S SPAN RUNS ALONG THE SURFACE (bvt_panel) and its sweep
       is in the panel's own plane (sweep_vt), so the tip sits at
       y = span cos(gamma), z = span sin(gamma), with its LE at
       x + span tan(sweep): where the engine, the 3-D view and the .vsp3 file
       put it. This view had sin and cos exchanged (a 38 deg tail drawn at
       52 deg) and the tip LE at a fixed 0.6 x root chord whatever the sweep
       (CHG-020). */
    const g = ((b.dihedralDeg ?? 45) * Math.PI) / 180;
    const xT = b.x + b.span * Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);
    for (const s of [1, -1]) {
      const yT = s * b.span * Math.cos(g), zT = b.z + b.span * Math.sin(g);
      P.push({ pts: [
        [b.x, 0, b.z], [b.x + b.rootChord, 0, b.z],
        [xT + b.tipChord, yT, zT], [xT, yT, zT]],
        fill: SC.amber, stroke: SC.amber, op: 0.55 });
    }
  } else if (b.kind === "vfin") {
    /* A FIN stands on its root: `span` is its height, a negative one hangs
       it (the ventral fin), and its sweep is in its own plane. It had no
       branch here (CHG-020). */
    const y = b.y ?? 0;
    const xT = b.x + Math.abs(b.span) * Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);
    const zT = b.z + b.span;
    P.push({ pts: [
      [b.x, y, b.z], [b.x + b.rootChord, y, b.z],
      [xT + b.tipChord, y, zT], [xT, y, zT]],
      fill: SC.amber, stroke: SC.amber, op: 0.55 });
  } else if (b.kind === "boom" && b.stations) {
    /* A boom carrying stations is lofted, as the 3-D view lofts it. */
    P.push(...loftPolys(b, 8, { fill: SC.muted, stroke: SC.text, op: 0.75 }));
  } else if (b.kind === "boom") {
    /* A straight member is the 3-D view's own cylinder, whatever its direction. */
    for (const face of boomFaces(b, "")) P.push({ pts: face.v, fill: SC.muted, stroke: SC.text, op: 0.75 });
  } else if (b.kind === "nacelle" && b.stations) {
    P.push(...loftPolys(b, 8, { fill: SC.muted, stroke: SC.text, op: 0.75 }));
  } else if (b.kind === "wheel") {
    for (const face of wheelFaces(b, "")) P.push({ pts: face.v, fill: SC.subtle, stroke: SC.text, op: 0.75 });
  } else if (b.kind === "control") {
    const top = controlFaces(b, "")[0];
    if (top) P.push({ pts: top.v, fill: SC.panel, stroke: SC.text, op: 0.45 });
  } else if (b.kind === "rotor" || b.kind === "pusher") {
    const col = b.kind === "pusher" ? SC.amber : b.stopped ? SC.red : SC.green;
    P.push({ pts: diskPoints(b.x, b.y, b.z, b.radius, 28, b.tilting || b.kind === "pusher"),
      fill: col, stroke: col, op: b.stopped ? 0.34 : 0.50 });
  }
  return P;
}

/* THE WHOLE AIRCRAFT IN ONE ATTITUDE. `nacelleTiltDeg` is RAVEN's
   convention, as in mesh.js: 0 airplane mode, 90 helicopter mode. The
   bodies that turn (the disc, its stack, its nacelle and members) turn
   about the hinge the geometry states, by mesh.js's own angle; a tilting
   rotor without a hinge turns about its own hub, as the mesh does. */
export function aircraftPolys(geo, { nacelleTiltDeg = 0 } = {}) {
  const bodies = geo?.bodies || [], tiltDeg = 90 - nacelleTiltDeg, out = [];
  const turned = (b, pivot, ps) => ps.map((q) => ({ ...q, pts: q.pts.map(([x, y, z]) =>
    tiltPt(x - pivot.x, y - pivot.y, z - pivot.z, pivot.x, pivot.y, pivot.z, tiltAngleRad(b, tiltDeg))) }));
  for (const b of bodies) {
    const mate = b.kind === "nacelle" && b.tilting
      ? bodies.find((o) => o.kind === "rotor" && o.label === String(b.label || "").replace(/ nacelle$/, "")) : null;
    if (b.kind === "rotor" && b.tilting) {
      /* drawn flat where the geometry states it, then turned */
      const style = bodyPolys(b)[0];
      out.push(...turned(b, b.hinge || b, [{ ...style, pts: diskPoints(b.x, b.y, b.z, b.radius, 28, false) }]));
    } else if (mate) out.push(...turned(b, mate.hinge || mate, bodyPolys(b)));
    else if (b.kind === "boom" && b.hinge && (b.motorPart || b.nacelleMember)) out.push(...turned(b, b.hinge, bodyPolys(b)));
    else out.push(...bodyPolys(b));
  }
  return out;
}

/* SIDE AND FRONT WERE THE WRONG WAY ROUND, and had been since the view
   was written. project() puts the screen's horizontal axis at u = y at
   yaw 0, and y is SPANWISE — so `side: { yaw: 0 }` was looking straight
   down the fuselage and the pane labelled "Side" was the front
   elevation. The two are easy to confuse on a layout whose fuselage is
   short and whose span is wide, which is every configuration here.

   Measured, on a nose at x=0, tail at x=10, tips at y=+/-6:

     yaw 0      nose-tail spread 0.0, tip-tip spread 12.0   -> FRONT
     yaw pi/2   nose-tail spread 10.0, tip-tip spread 0.0   -> SIDE

   Found by drawing an aircraft on a flight profile with VIEWS.side and
   getting one seen nose-on. The labels were right about what the reader
   wanted; the angles were wrong. Swapping the angles keeps the four-up
   in its usual order and makes each pane show what it says. */
export const VIEWS = {
  iso:   { yaw: -0.62, pitch: 0.42, label: "Isometric" },
  top:   { yaw: 0,     pitch: Math.PI / 2 - 0.0001, label: "Top" },
  side:  { yaw: Math.PI / 2, pitch: 0, label: "Side" },
  front: { yaw: 0,     pitch: 0,    label: "Front" },
};
