/* =====================================================================
   DISC CLEARANCE: rotor discs against the fuselage and the tail (CHG-027)
   =====================================================================
   The checklist on the OpenVSP tab said "no interference in the drawn
   geometry" by looking for rotor-fuselage and rotor-vtail entries in
   geometry.js's collision list. That list has rotor-rotor, rotor-wing and
   pusher-vtail entries only, so neither check could ever fail. The gaps are
   measured here, on the drawn bodies.

   A disc is flat and thin: a point at axial distance a and radius r from its
   hub is a from it when r <= R, and hypot(a, r - R) otherwise. The bodies are
   sampled, at most 0.08 m apart on the fuselage, so a gap reads large by at
   most (0.08 / 2)^2 / (2 gap); a disc that cuts a body is found exactly, by
   an edge of the drawn surface passing through it. */
import { tiltPt, tiltAngleRad } from "../engine/mesh.js";
import { thickness } from "../engine/naca.js";
import { bodySectionAt } from "../panels/geometry-preview.js";

/** Tilt angles a converting rotor is measured at, deg: hover to airplane. */
export const TILT_STEPS = [0, 15, 30, 45, 60, 75, 90];
const poseName = (deg) => (deg === 0 ? "hover" : deg === 90 ? "airplane mode" : `${deg}° of tilt`);

/** Every position a disc is drawn in: hub c, unit axis n, radius R. */
export function discPoses(bodies) {
  const out = [];
  for (const b of bodies) {
    if (b.kind === "pusher") out.push({ label: b.label || "Cruise pusher", pose: "cruise", c: [b.x, b.y, b.z], n: [1, 0, 0], R: b.radius });
    if (b.kind !== "rotor") continue;
    const h = b.hinge;
    for (const deg of b.tilting && h ? TILT_STEPS : [0]) {
      const a = deg ? tiltAngleRad(b, deg) : 0;
      out.push({ label: b.label, pose: poseName(deg), R: b.radius,
        c: deg ? tiltPt(b.x - h.x, b.y - h.y, b.z - h.z, h.x, h.y, h.z, a) : [b.x, b.y, b.z],
        n: tiltPt(0, 0, 1, 0, 0, 0, a) });
    }
  }
  return out;
}

/** Distance from a point to a disc. */
export function pointToDisc([x, y, z], { c, n, R }) {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2], a = dx * n[0] + dy * n[1] + dz * n[2];
  const r = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - a * a));
  return r <= R ? Math.abs(a) : Math.hypot(a, r - R);
}
/* Does the segment p-q pass through the disc? */
function cuts(p, q, { c, n, R }) {
  const s = (v) => (v[0] - c[0]) * n[0] + (v[1] - c[1]) * n[1] + (v[2] - c[2]) * n[2];
  const a = s(p), b = s(q);
  if (a * b > 0 || a === b) return false;
  const u = a / (a - b);
  return Math.hypot(...[0, 1, 2].map((i) => p[i] + u * (q[i] - p[i]) - c[i])) <= R;
}

/* A surface as rows of points, each row joined point by point to the next. */
function fuselageRows(f) {
  const L = f.x1 - f.x0, steps = Math.max(2, Math.ceil(L / 0.08));
  const t = [...new Set([...f.stations.map((s) => s.t), ...Array.from({ length: steps + 1 }, (_, i) => i / steps)])].sort((a, b) => a - b);
  return t.map((u) => {
    const s = bodySectionAt(f, u, 96);
    return s.pts.map(([y, z]) => [f.x0 + u * L, (f.y || 0) + y, (f.z || 0) + z]);
  });
}
/* A tail surface: its panels, each a straight-tapered wing with the symmetric
   four-digit section the file gives it. */
function panelRows(b) {
  const g = ((b.dihedralDeg ?? (b.kind === "vtail" ? 45 : 0)) * Math.PI) / 180;
  const dirs = b.kind === "vfin" ? [[0, Math.sign(b.span) || 1]] : [[Math.cos(g), Math.sin(g)], [-Math.cos(g), Math.sin(g)]];
  const len = b.kind === "vfin" ? Math.abs(b.span) : b.kind === "vtail" ? b.span : b.span / 2;
  const tan = Math.tan(((b.sweepDeg || 0) * Math.PI) / 180), SPAN = 40, CHORD = 24;
  return dirs.map(([dy, dz]) => Array.from({ length: SPAN + 1 }, (_, i) => {
    const s = (i / SPAN) * len, c = b.rootChord + (b.tipChord - b.rootChord) * (i / SPAN);
    const row = [];
    for (const side of [1, -1]) for (let k = 0; k <= CHORD; k++) {
      const x = (side > 0 ? k : CHORD - k) / CHORD, h = side * thickness(x, b.thickRatio || 0) * c;
      row.push([b.x + s * tan + x * c, (b.y || 0) + s * dy - h * dz, b.z + s * dz + h * dy]);
    }
    return row;
  }));
}

const gapOf = (p, q) => Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);
/* The nearest disc to one surface given as rows. A row lies in a ball, and a
   row whose ball is further from the disc's ball than the nearest gap found so
   far can neither be nearer nor be cut. */
function nearest(rows, poses, best, surface) {
  const next = (i, j) => [rows[i][(j + 1) % rows[i].length], rows[i + 1]?.[j]].filter(Boolean);
  let edge = 0;
  const balls = rows.map((row, i) => {
    const c = [0, 1, 2].map((k) => row.reduce((a, p) => a + p[k], 0) / row.length);
    row.forEach((p, j) => { for (const q of next(i, j)) edge = Math.max(edge, gapOf(p, q)); });
    return { c, r: Math.max(...row.map((p) => gapOf(p, c))) };
  });
  for (const d of poses) for (let i = 0; i < rows.length; i++) {
    const least = gapOf(balls[i].c, d.c) - balls[i].r - d.R;
    if (best && least > Math.max(best.gap, edge)) continue;
    for (let j = 0; j < rows[i].length; j++) {
      const p = rows[i][j], gap = pointToDisc(p, d);
      if (!best || gap < best.gap) best = { gap, cut: false, label: d.label, pose: d.pose, surface };
      if (gap > edge) continue; /* no edge of the grid reaches that far */
      if (next(i, j).some((q) => cuts(p, q, d))) return { gap: 0, cut: true, label: d.label, pose: d.pose, surface };
    }
  }
  return best;
}

/** The disc nearest the fuselage: { gap, cut, label, pose, surface }; null
    when there is no fuselage or no disc. */
export function fuselageGap(bodies) {
  const f = bodies.find((b) => b.kind === "fuselage"), poses = discPoses(bodies);
  return f?.stations?.length && poses.length ? nearest(fuselageRows(f), poses, null, "Fuselage") : null;
}

/** The disc nearest a tail surface; null when there is no tail or no disc. */
export function tailGap(bodies) {
  const poses = discPoses(bodies);
  let best = null;
  for (const b of bodies) {
    if (!["vtail", "vfin", "htail"].includes(b.kind)) continue;
    const surface = b.kind === "vtail" ? "V-tail" : (b.label || "").replace(/ \(.*/, "") || b.kind;
    for (const rows of panelRows(b)) {
      if (poses.length) best = nearest(rows, poses, best, surface);
      if (best?.cut) return best;
    }
  }
  return best;
}
