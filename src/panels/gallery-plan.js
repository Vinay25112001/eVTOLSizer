/* =====================================================================
   THE GALLERY'S TOP VIEW OF A STORED DESIGN
   =====================================================================
   The card drew the same six rotors, wing and V-tail for every design. It
   now draws the design: the record is opened and sized exactly as the app
   would (readDesignRecord, runRecord) and the shapes come from the same
   geometry as the 3-D view and the .vsp3 file.

   Rotors are in helicopter mode, where a disc is a circle from above. A
   closed body is its outline (from its stations) or the hull of its faces,
   which for a convex member seen from above is the same; wheels and control
   surfaces are left out at this size. Metres: x aft, y to the right.

   A sizing that does not converge returns the last iterate of a loop that
   ran away. That is not an aircraft, so nothing is drawn and no number of
   it is passed on.

   Run in gallery-worker.js: one sizing takes 0.1 to 9 s.
   ===================================================================== */

import { readDesignRecord, runRecord } from "../lib/designfile.js";
import { aircraftGeometry } from "../engine/geometry.js";
import { aircraftPolys } from "./projection.js";

const HELICOPTER = { nacelleTiltDeg: 90 };

/* Convex hull (Andrew's monotone chain), counter-clockwise. */
export function hullOf(pts) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1])
        - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 1e-12) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return s.length < 3 ? s : [...half(s), ...half([...s].reverse())];
}

/* A lofted body from above: its width at each station, nose to tail and back. */
const outline = (b) => {
  const x = (s) => b.x0 + s.t * (b.x1 - b.x0), y = b.y ?? 0;
  return [...b.stations.map((s) => [x(s), y - s.w / 2]), ...[...b.stations].reverse().map((s) => [x(s), y + s.w / 2])];
};

export function planShapes(geo) {
  const bodies = geo?.bodies || [], out = [];
  for (const b of bodies) {
    /* at this size a hub, spacer or motor is a dot in the middle of its disc */
    if (b.kind === "wheel" || b.kind === "control" || b.motorPart) continue;
    if (b.kind === "rotor") {
      out.push({ kind: "disc", x: b.x, y: b.y, r: b.radius, stopped: !!b.stopped, tilting: !!b.tilting });
    } else if (b.kind === "pusher") {
      out.push({ kind: "line", role: "pusher", pts: [[b.x, (b.y ?? 0) - b.radius], [b.x, (b.y ?? 0) + b.radius]] });
    } else if (b.stations && !(b.kind === "nacelle" && b.tilting)) {
      out.push({ kind: "area", role: b.kind === "boom" || b.kind === "nacelle" ? "member" : "body", pts: outline(b) });
    } else {
      /* with its rotor, about whose hinge a tilting nacelle turns */
      const mate = b.kind === "nacelle" ? bodies.filter((o) => o.kind === "rotor" && o.label === String(b.label || "").replace(/ nacelle$/, "")) : [];
      const all = aircraftPolys({ bodies: [b, ...mate] }, HELICOPTER), own = all.slice(0, all.length - mate.length);
      const flat = own.map((q) => q.pts.map(([x, y]) => [x, y]));
      const surface = b.kind === "wing" || b.kind === "htail" || b.kind === "vtail" || b.kind === "vfin" || b.kind === "winglet";
      if (b.kind === "vfin") {
        const pts = flat.flat(), xs = pts.map((p) => p[0]);
        if (pts.length) out.push({ kind: "line", role: "tail", pts: [[Math.min(...xs), pts[0][1]], [Math.max(...xs), pts[0][1]]] });
      } else if (surface) for (const pts of flat) out.push({ kind: "area", role: (b.kind === "wing" || b.kind === "winglet") ? "wing" : "tail", pts });
      else if (flat.length) out.push({ kind: "area", role: "member", pts: hullOf(flat.flat()) });
    }
  }
  const r3 = (v) => +v.toFixed(3);
  return out.map((s) => (s.kind === "disc" ? { ...s, x: r3(s.x), y: r3(s.y), r: r3(s.r) } : { ...s, pts: s.pts.map((p) => p.map(r3)) }));
}

export function boxOfShapes(shapes) {
  const pts = shapes.flatMap((s) => (s.kind === "disc" ? [[s.x - s.r, s.y - s.r], [s.x + s.r, s.y + s.r]] : s.pts));
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/* What the card shows of a stored design, computed by today's engine. */
export function planOfRecord(raw) {
  const rec = readDesignRecord(raw);
  const R = runRecord(rec);
  if (!R || R.r2Diverged || R.r2Converged === false || !(R.MTOW > 0)) {
    return { ok: false, diverged: true, why: "The sizing does not converge on these inputs." };
  }
  const shapes = planShapes(aircraftGeometry({ ...rec.inputs, customAirfoil: rec.customAirfoil }, R));
  return {
    ok: true, MTOW: R.MTOW, bWing: R.bWing, Etot: R.Etot,
    SM: Number.isFinite(R.SM) ? R.SM : null,
    feasible: R.feasible === true, shapes,
  };
}
