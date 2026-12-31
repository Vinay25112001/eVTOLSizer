/* =====================================================================
   THE BLUEPRINT SHEET — three views, an isometric, dimensions, labels
   =====================================================================
   buildSheet(geo, design, { points, layoutKey, tiltDeg }) lays out the
   drawing sheet the detailed model is printed on: a top (plan) view with
   the nose down, a front view, a side view with the nose to the left, and
   an isometric, as in a third-angle general-arrangement drawing. It is
   pure: it decides where things go on the paper and what the dimension
   lines say; blueprint-render.js draws the model into the same frames.

   WHAT A DIMENSION SAYS IS READ, NEVER WORKED OUT HERE
     wingspan            the sized wing's span (geometry.js wing.span)
     winglets            the sized winglets' height and cant (geometry.js)
     rotor diameter      twice the sized rotor radius
     fuselage length     the sized fuselage, nose to tail
     overall length,     the drawn model's own extremes (every vertex the
     width, height       renderer built, in the pose drawn), so the line
                         ends where the drawing ends
     ground clearance    the ground plane to the fuselage's lowest point
     gear track          between the main wheels' centres
     V-tail dihedral     the sized tail's dihedral
   The three orthographic views share one scale, the smallest standard
   one that fits the sheet; the isometric is fitted on its own and is
   marked NOT TO SCALE. The aircraft's mass is not printed (build-plan.js
   HIDDEN_FIELDS).

   Axes: geometry +x aft, +y right, +z up; the sheet's world is three.js
   (-(x - cx), z - zG, y), the frame detail-model.js builds in.
   ===================================================================== */
import { tiltAngleRad, tiltPt } from "./mesh.js";
import { loftEval, EYE_ABOVE_FLOOR_M } from "./detail-design.js";

export const SHEET = Object.freeze({ w: 420, h: 236.25, frame: 6 });
export const STANDARD_SCALES = Object.freeze([10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500]);

/* Drawing titles and numbers follow the six reference sheets the user
   supplied (LC-VTOL-3V-01 ... SBS-VTOL-3V-06). */
export const LAYOUT_TITLES = Object.freeze({
  liftcruise: { name: "LIFT + CRUISE eVTOL", dwg: "LC-VTOL-3V-01" },
  hybrid: { name: "HYBRID TILT + LIFT eVTOL", dwg: "HTL-VTOL-3V-02" },
  hybridPusher: { name: "HYBRID TILT + LIFT + PUSHER eVTOL", dwg: "HTLP-VTOL-3V-03" },
  tiltrotor: { name: "TILTROTOR eVTOL", dwg: "TR-VTOL-3V-04" },
  multicopter: { name: "MULTICOPTER eVTOL", dwg: "MC-VTOL-3V-05" },
  sideBySide: { name: "SIDE-BY-SIDE ROTOR eVTOL", dwg: "SBS-VTOL-3V-06" },
});

/* Where each view sits on the sheet (mm), and the room its dimension
   lines need inside it: [left, top, right, bottom]. */
export const VIEW_RECTS = Object.freeze({
  top: { x: 10, y: 10, w: 168, h: 128, pad: [17, 10, 0, 9], title: "TOP VIEW (PLAN VIEW)" },
  iso: { x: 240, y: 10, w: 172, h: 118, pad: [3, 3, 3, 3], title: "ISOMETRIC VIEW" },
  front: { x: 10, y: 146, w: 168, h: 76, pad: [11, 10, 0, 10], title: "FRONT VIEW" },
  side: { x: 188, y: 146, w: 140, h: 76, pad: [11, 17, 17, 10], title: "SIDE VIEW" },
});
export const TITLE_BLOCK = Object.freeze({ x: 330, y: 188, w: 82, h: 42 });
/* top-view labels stand in a column to the right; side-view labels in a row under the ground line */
export const CALLOUT_COLUMNS = Object.freeze({ top: { x: 182, y0: 14, y1: 136, wrap: 24 } });
export const CALLOUT_ROWS = Object.freeze({ side: { gap: 2, wrap: 16, size: 2.1 } });

const DEG = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/* The camera of each view: f the direction it looks, u its up. */
export const VIEW_BASES = Object.freeze({
  top: { f: [0, -1, 0], u: [-1, 0, 0] },
  front: { f: [-1, 0, 0], u: [0, 1, 0] },
  side: { f: [0, 0, 1], u: [0, 1, 0] },
  iso: { f: norm([-1, -0.85, 1.05]), u: [0, 1, 0] },
});
export function basisOf(name) {
  const { f, u } = VIEW_BASES[name];
  const r = norm(cross(f, u));
  return { f, r, u: cross(r, f) };
}

export function frameOf(geo) {
  const fus = (geo?.bodies ?? []).find((b) => b.kind === "fuselage");
  const cx = fus ? (fus.x0 + fus.x1) / 2 : 0;
  const zG = geo?.gear?.zGround ?? geo?.extents?.zMin ?? 0;
  return { cx, zG, W: (x, y, z) => [-(x - cx), z - zG, y], G: (X, Y, Z) => [cx - X, Z, Y + zG] };
}

/* Each rotor disc in the pose drawn: centre, unit normal (geometry axes). */
export function posedDiscs(geo, tiltDeg = 0) {
  const bodies = geo?.bodies ?? [];
  return bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher").map((b) => {
    const c0 = [b.x, b.y ?? 0, b.z], n0 = b.kind === "pusher" ? [1, 0, 0] : [0, 0, 1];
    let centre = c0, normal = n0;
    const h = b.tilting ? (b.hinge ?? null) : null, a = h ? tiltAngleRad(b, tiltDeg) : 0;
    if (h && a) {
      const T = (p) => tiltPt(p[0] - h.x, p[1] - h.y, p[2] - h.z, h.x, h.y, h.z, a);
      centre = T(c0); const tip = T(add(c0, n0)); normal = norm([tip[0] - centre[0], tip[1] - centre[1], tip[2] - centre[2]]);
    }
    return { label: String(b.label ?? ""), kind: b.kind, radius: b.radius, centre, normal, tilting: !!b.tilting, stopped: !!b.stopped, blades: b.blades };
  });
}
export function discPoints(d, n = 72) {
  const a = Math.abs(d.normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm(cross(d.normal, a)), e2 = norm(cross(d.normal, e1)), out = [];
  for (let k = 0; k <= n; k++) { const t = (2 * Math.PI * k) / n; out.push(add(add(d.centre, e1, d.radius * Math.cos(t)), e2, d.radius * Math.sin(t))); }
  return out;
}

const fmtLen = (v) => `${(Math.round(v * 100) / 100).toFixed(2)} m`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f2 = (v) => (Math.round(v * 100) / 100).toString();

/* The smallest standard scale 1:N whose drawing fits every frame. */
export function chooseScale(kMax) {
  for (const N of STANDARD_SCALES) if (1000 / N <= kMax + 1e-9) return N;
  return STANDARD_SCALES[STANDARD_SCALES.length - 1];
}

export function buildSheet(geo, design, { points = [], layoutKey = "hybrid", tiltDeg = 90, project = "eVTOL SIZER — SIZED DESIGN" } = {}) {
  const bodies = geo?.bodies ?? [];
  const F = frameOf(geo), W = (p) => F.W(p[0], p[1], p[2]);
  const B = Object.fromEntries(["top", "front", "side", "iso"].map((n) => [n, basisOf(n)]));
  const pr = (view, p) => { const w = W(p), b = B[view]; return [dot(w, b.r), dot(w, b.u)]; };
  const fus = bodies.find((b) => b.kind === "fuselage");
  const discs = posedDiscs(geo, tiltDeg);

  /* Bounds of the drawn model in each view. */
  const pts = points.length ? points : fallbackPoints(geo, discs);
  const bounds = {};
  for (const v of ["top", "front", "side", "iso"]) {
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const p of pts) { const [s, t] = pr(v, p); if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    bounds[v] = { s0, s1, t0, t1 };
  }
  const ext = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const p of pts) { ext.x0 = Math.min(ext.x0, p[0]); ext.x1 = Math.max(ext.x1, p[0]); ext.y0 = Math.min(ext.y0, p[1]); ext.y1 = Math.max(ext.y1, p[1]); ext.z0 = Math.min(ext.z0, p[2]); ext.z1 = Math.max(ext.z1, p[2]); }

  /* One scale for the three orthographic views. */
  const room = (v) => { const R = VIEW_RECTS[v]; return { w: R.w - R.pad[0] - R.pad[2], h: R.h - R.pad[1] - R.pad[3] }; };
  let kMax = Infinity;
  for (const v of ["top", "front", "side"]) {
    const b = bounds[v], r = room(v);
    kMax = Math.min(kMax, r.w / Math.max(1e-6, b.s1 - b.s0), r.h / Math.max(1e-6, b.t1 - b.t0));
  }
  const N = chooseScale(kMax), k = 1000 / N;
  const views = {};
  const place = (v, kk, sc, tc) => {
    const R = VIEW_RECTS[v];
    const cxm = R.x + R.pad[0] + (R.w - R.pad[0] - R.pad[2]) / 2, cym = R.y + R.pad[1] + (R.h - R.pad[1] - R.pad[3]) / 2;
    views[v] = { name: v, rect: R, k: kk, sc, tc, cxm, cym, basis: B[v] };
  };
  /* Top and front share a column; front and side share the ground line. */
  const sCol = (Math.min(bounds.top.s0, bounds.front.s0) + Math.max(bounds.top.s1, bounds.front.s1)) / 2;
  place("top", k, sCol, (bounds.top.t0 + bounds.top.t1) / 2);
  const tRow = (Math.min(bounds.front.t0, bounds.side.t0) + Math.max(bounds.front.t1, bounds.side.t1)) / 2;
  place("front", k, sCol, tRow);
  place("side", k, (bounds.side.s0 + bounds.side.s1) / 2, tRow);
  const ri = room("iso"), bi = bounds.iso;
  place("iso", 0.94 * Math.min(ri.w / (bi.s1 - bi.s0), ri.h / (bi.t1 - bi.t0)), (bi.s0 + bi.s1) / 2, (bi.t0 + bi.t1) / 2);
  const toSheet = (v, p) => { const V = views[v], [s, t] = pr(v, p); return [V.cxm + (s - V.sc) * V.k, V.cym - (t - V.tc) * V.k]; };
  const vb = (v) => { const V = views[v], b = bounds[v]; return { x0: V.cxm + (b.s0 - V.sc) * V.k, x1: V.cxm + (b.s1 - V.sc) * V.k, y0: V.cym - (b.t1 - V.tc) * V.k, y1: V.cym - (b.t0 - V.tc) * V.k }; };

  /* ── Dimensions ── */
  const dims = [];
  const dim = (o) => dims.push(o);
  const wing = bodies.find((b) => b.kind === "wing");
  const vtail = bodies.find((b) => b.kind === "vtail");
  const wheels = bodies.filter((b) => b.kind === "wheel");
  const topB = vb("top"), frB = vb("front"), sdB = vb("side");
  if (wing) {
    const ty = wing.y ?? 0, xLE = wing.x + (wing.span / 2) * Math.tan((wing.sweepDeg ?? 0) * DEG), zT = wing.z + (wing.span / 2) * Math.tan((wing.dihedralDeg ?? 0) * DEG);
    const A = [xLE, ty - wing.span / 2, zT], Bp = [xLE, ty + wing.span / 2, zT];
    dim({ id: "wingspan", view: "front", kind: "h", a: toSheet("front", A), b: toSheet("front", Bp), at: frB.y0 - 5, label: "WINGSPAN", value: wing.span });
    dim({ id: "wingspan-top", view: "top", kind: "h", a: toSheet("top", A), b: toSheet("top", Bp), at: topB.y0 - 5, label: "WINGSPAN", value: wing.span });
    const zW = wing.z;
    dim({ id: "wing-height", view: "front", kind: "v", a: toSheet("front", [wing.x, ty + wing.span / 2 * 0.55, zW]), b: toSheet("front", [wing.x, ty + wing.span / 2 * 0.55, F.zG]), at: frB.x0 - 4, label: "WING ABOVE GROUND", value: zW - F.zG });
  }
  dim({ id: "overall-length-top", view: "top", kind: "v", a: [0, topB.y0], b: [0, topB.y1], at: topB.x0 - 6, label: "OVERALL LENGTH", value: ext.x1 - ext.x0, raw: true });
  dim({ id: "overall-length", view: "side", kind: "h", a: [sdB.x0, 0], b: [sdB.x1, 0], at: sdB.y0 - 11, label: "OVERALL LENGTH", value: ext.x1 - ext.x0, raw: true });
  dim({ id: "height", view: "side", kind: "v", a: [0, sdB.y0], b: [0, toSheet("side", [0, 0, F.zG])[1]], at: sdB.x0 - 4, label: "HEIGHT", value: ext.z1 - F.zG, raw: true });
  if (!wing) dim({ id: "overall-width", view: "front", kind: "h", a: [frB.x0, 0], b: [frB.x1, 0], at: frB.y0 - 5, label: "OVERALL WIDTH", value: ext.y1 - ext.y0, raw: true });
  if (fus) {
    const F0 = loftEval(fus);
    let zMin = Infinity, xAt = fus.x0;
    for (let x = F0.x0; x <= F0.x1; x += 0.02) { const s = F0.at(x); if (s && s.zc - s.hh < zMin) { zMin = s.zc - s.hh; xAt = x; } }
    if (Number.isFinite(zMin) && zMin - F.zG > 0.02) {
      dim({ id: "ground-clearance", view: "side", kind: "v", a: toSheet("side", [xAt, -1, zMin]), b: toSheet("side", [xAt, -1, F.zG]), at: sdB.x1 + 4, label: "CABIN GROUND CLEARANCE", value: zMin - F.zG, small: true });
    }
  }
  const mains = wheels.filter((w) => Math.abs(w.y ?? 0) > 0.05);
  if (mains.length >= 2) {
    const L = mains.reduce((a, b) => (b.y < a.y ? b : a)), R = mains.reduce((a, b) => (b.y > a.y ? b : a));
    dim({ id: "gear-track", view: "front", kind: "h", a: toSheet("front", [L.x, L.y, F.zG]), b: toSheet("front", [R.x, R.y, F.zG]), at: frB.y1 + 5, label: "MAIN GEAR TRACK", value: R.y - L.y });
  }
  /* Rotor diameter: on a disc that the side view sees edge-on (a lift
     rotor), else on one the front view sees face-on (a tilted rotor). */
  const lift = discs.filter((d) => d.kind === "rotor");
  const flat = lift.filter((d) => Math.abs(d.normal[2]) > 0.98).sort((a, b) => a.centre[1] - b.centre[1]);
  if (flat.length) {
    const d = flat[0], A = add(d.centre, [-1, 0, 0], d.radius), Bp = add(d.centre, [1, 0, 0], d.radius);
    dim({ id: "rotor-diameter", view: "side", kind: "h", a: toSheet("side", A), b: toSheet("side", Bp), at: sdB.y0 - 4, label: "ROTOR DIAMETER", value: 2 * d.radius });
  } else if (lift.length) {
    const d = lift.reduce((a, b) => (b.centre[1] < a.centre[1] ? b : a)), A = add(d.centre, [0, -1, 0], d.radius), Bp = add(d.centre, [0, 1, 0], d.radius);
    dim({ id: "rotor-diameter", view: "front", kind: "h", a: toSheet("front", A), b: toSheet("front", Bp), at: frB.y1 + 5, label: "ROTOR DIAMETER", value: 2 * d.radius });
  }
  /* Lateral rotor spacing (top view, below the nose) or, for a
     wingless layout, motor to motor across the diagonal. */
  /* The spacing is measured in one row: the front-most rotors (centres
     within one rotor radius of the foremost, so a swept wing's rotors
     stay one row), and a tail rotor never pairs with a wing rotor; all
     the rotors when that row holds fewer than two columns. */
  const colsOf = (ds) => [...new Set(ds.map((d) => Math.round(d.centre[1] * 1000) / 1000).filter((y) => y < -0.05))].sort((a, b) => b - a);
  const xFront = lift.length ? Math.min(...lift.map((d) => d.centre[0])) : 0, rowTol = lift.length ? Math.max(...lift.map((d) => d.radius)) : 0;
  const row = lift.filter((d) => d.centre[0] <= xFront + rowTol);
  const inRow = colsOf(row).length >= 2, rowSet = inRow ? row : lift, cols = colsOf(rowSet);
  if (wing && cols.length >= 2) {
    const d0 = rowSet.find((d) => Math.abs(d.centre[1] - cols[0]) < 2e-3), d1 = rowSet.find((d) => Math.abs(d.centre[1] - cols[1]) < 2e-3);
    dim({ id: "rotor-spacing", view: "top", kind: "h", a: toSheet("top", d0.centre), b: toSheet("top", d1.centre), at: topB.y1 + 5, label: "ROTOR SPACING", value: Math.abs(d0.centre[1] - d1.centre[1]) });
  } else if (!wing && lift.length >= 2) {
    const ys = [...new Set(lift.map((d) => Math.round(d.centre[1] * 1000) / 1000))].sort((a, b) => a - b);
    const xs = [...new Set(lift.map((d) => Math.round(d.centre[0] * 1000) / 1000))].sort((a, b) => a - b);
    if (ys.length >= 2) {
      const a = lift.find((d) => Math.abs(d.centre[1] - ys[0]) < 2e-3), b = lift.find((d) => Math.abs(d.centre[1] - ys[ys.length - 1]) < 2e-3);
      dim({ id: "rotor-spacing", view: "top", kind: "h", a: toSheet("top", a.centre), b: toSheet("top", b.centre), at: topB.y1 + 5, label: "ROTOR CENTRES, ACROSS", value: b.centre[1] - a.centre[1] });
    }
    if (xs.length >= 2) {
      const a = lift.find((d) => Math.abs(d.centre[0] - xs[0]) < 2e-3), b = lift.find((d) => Math.abs(d.centre[0] - xs[xs.length - 1]) < 2e-3);
      dim({ id: "rotor-spacing-fore-aft", view: "top", kind: "v", a: toSheet("top", b.centre), b: toSheet("top", a.centre), at: topB.x0 - 12, label: "ROTOR CENTRES, FORE-AFT", value: b.centre[0] - a.centre[0] });
    }
  }
  if (vtail) dim({ id: "vtail-dihedral", view: "front", kind: "angle", value: vtail.dihedralDeg, label: "V-TAIL DIHEDRAL", root: toSheet("front", [vtail.x, vtail.y ?? 0, vtail.z]), angRef: 0, tip: toSheet("front", [vtail.x, (vtail.y ?? 0) - vtail.span * Math.cos(vtail.dihedralDeg * DEG), vtail.z + vtail.span * Math.sin(vtail.dihedralDeg * DEG)]) });
  for (const d of dims) d.text = d.kind === "angle" ? `${d.label} ${(Math.round(d.value * 10) / 10).toFixed(1)}\u00b0` : `${d.label}: ${fmtLen(d.value)}`;

  /* ── Callouts ── */
  const counts = geo?.counts ?? {};
  const booms = bodies.filter((b) => b.kind === "boom" && b.stations);
  const arms = bodies.filter((b) => b.kind === "boom" && /^Arm /.test(String(b.label)));
  const callouts = [];
  const co = (view, p, text) => callouts.push({ view, p, at: toSheet(view, p), text });
  const leftOf = (arr) => arr.filter((b) => (b.y ?? 0) < -0.05).sort((a, b) => (a.x - b.x));
  if (wing) {
    const fusZ = fus ? fus.z ?? 0 : 0, hi = wing.z > fusZ + 0.25 * (fus?.diam ?? 1.6);
    co("top", [wing.x + 0.45 * ((wing.rootChord + wing.tipChord) / 2) + 0.3 * wing.span / 2 * Math.tan((wing.sweepDeg ?? 0) * DEG), -0.62 * wing.span / 2, wing.z], hi ? "HIGH FIXED WING" : "FIXED WING");
  }
  if (booms.length) { const b = leftOf(booms)[0] ?? booms[0]; co("top", [b.x0 + 0.72 * (b.x1 - b.x0), b.y ?? 0, b.z], `${booms.length}\u00d7 LONGITUDINAL BOOMS`); }
  if (arms.length) { const b = arms.reduce((a, q) => ((q.y ?? 0) < (a.y ?? 0) ? q : a)); co("top", [(b.x0 + b.x1) / 2, ((b.y0 ?? 0) + (b.y ?? 0)) / 2, b.z], `${arms.length}\u00d7 ROTOR ARMS`); }
  const rotorsL = discs.filter((d) => d.kind === "rotor" && d.centre[1] < -0.05);
  const groups = [["stopped", (d) => d.stopped, (n) => `${n}\u00d7 LIFT ROTORS (STOPPED IN CRUISE)`], ["tilting", (d) => d.tilting, (n) => `${n}\u00d7 TILTING ROTORS (${tiltDeg >= 45 ? "CRUISE" : "HOVER"} POSE)`], ["lift", (d) => !d.tilting && !d.stopped, (n) => `${n}\u00d7 LIFT ROTORS`]];
  for (const [, pick, txt] of groups) {
    const all = discs.filter((d) => d.kind === "rotor" && pick(d)), L = rotorsL.filter(pick);
    if (!all.length) continue;
    const d = (L.length ? L : all).reduce((a, b) => (b.centre[0] > a.centre[0] ? b : a));
    co("top", d.centre, txt(all.length));
  }
  if (vtail) co("top", [vtail.x + vtail.rootChord * 0.7, (vtail.y ?? 0) - vtail.span * Math.cos(vtail.dihedralDeg * DEG) * 0.6, vtail.z], "V-TAIL (RUDDERVATORS)");
  const htail = bodies.find((b) => b.kind === "htail"), vfin = bodies.find((b) => b.kind === "vfin");
  if (htail) co("top", [htail.x + htail.rootChord * 0.6, -0.6 * htail.span / 2, htail.z], htail.label === "Stabilator" ? "STABILATOR" : "HORIZONTAL TAIL");
  const push = discs.find((d) => d.kind === "pusher");
  if (push) co("side", push.centre, "CRUISE PUSHER");
  const cab = design?.cabin;
  const mean = (rows) => { let n = 0; const m = [0, 0, 0]; for (const r of rows ?? []) for (const q of r) { m[0] += q[0]; m[1] += q[1]; m[2] += q[2]; n++; } return n ? m.map((c) => c / n) : null; };
  if (cab?.ok) {
    const ws = cab.windscreen?.panes?.map(mean).filter(Boolean).sort((a, b) => a[1] - b[1])[0];
    if (ws) co("side", ws, cab.postClear === false ? "WINDSCREEN (AC 29.773, NOTE 2)" : "WINDSCREEN (AC 29.773)");
    const door = cab.doors.find((d) => d.side < 0) ?? cab.doors[0];
    if (door) co("side", mean(door.rows), "TYPE I DOOR (14 CFR 29.807)");
    const ex = cab.windows.find((w) => w.side < 0 && w.kind === "exit window");
    if (ex) co("side", mean(ex.rows), "TYPE IV EXIT WINDOW");
  }
  const mainL = mains.find((w) => w.y < 0);
  if (mainL) co("side", [mainL.x, mainL.y, mainL.z], wheels.length >= 3 ? "TRICYCLE LANDING GEAR" : "LANDING GEAR");

  /* Place the labels: in the column beside the plan view in the order of
     their anchors, and in a row under the side view's ground line in the
     order of theirs, without overlaps. */
  const LH = 3.1;
  for (const v of Object.keys(CALLOUT_COLUMNS)) {
    const C = CALLOUT_COLUMNS[v], list = callouts.filter((c) => c.view === v).sort((a, b) => a.at[1] - b.at[1]);
    const hOf = (c) => c.lines.length * LH, GAP = 2.2;
    let y = C.y0;
    for (const c of list) { c.lines = wrap(c.text, C.wrap); c.ly = Math.max(y, c.at[1] - 1); y = c.ly + hOf(c) + GAP; c.lx = C.x; c.mode = "column"; }
    if (list.length && y - GAP > C.y1) {                 // too low: stack again from the bottom up
      let yb = C.y1;
      for (let i = list.length - 1; i >= 0; i--) { list[i].ly = Math.min(list[i].ly, yb - hOf(list[i])); yb = list[i].ly - GAP; }
    }
  }
  for (const v of Object.keys(CALLOUT_ROWS)) {
    const C = CALLOUT_ROWS[v], R = VIEW_RECTS[v], list = callouts.filter((c) => c.view === v).sort((a, b) => a.at[0] - b.at[0]);
    const gy = toSheet(v, [0, 0, F.zG])[1], cw = C.size * 0.56;
    for (const c of list) { c.lines = wrap(c.text, C.wrap); c.w = Math.max(...c.lines.map((q) => q.length)) * cw; c.lx = c.at[0] - c.w / 2; c.ly = gy + 3.2; c.mode = "row"; c.size = C.size; }
    const xMin = R.x + 2, xMax = R.x + R.w - 2;
    let x = xMin;
    for (const c of list) { c.lx = Math.max(c.lx, x); x = c.lx + c.w + C.gap; }
    let xr = xMax;
    for (let i = list.length - 1; i >= 0; i--) { list[i].lx = Math.min(list[i].lx, xr - list[i].w); xr = list[i].lx - C.gap; }
  }

  /* ── Notes and the title block ── */
  const rotorD = lift.length ? 2 * lift[0].radius : null;
  const notes = [];
  notes.push("1. DIMENSIONS IN METRES. ORTHOGRAPHIC VIEWS AT THE SCALE SHOWN ON A 420 mm WIDE SHEET; ISOMETRIC NOT TO SCALE.");
  if (cab?.ok && cab.postClear === false) notes.push(`2. WINDSCREEN CENTRE POST SUBTENDS ${(Math.round(cab.postDeg * 10) / 10).toFixed(1)}\u00b0 FROM THE PILOT'S EYE; AC 29.773 ASKS FOR NO POST WITHIN \u00b120\u00b0 OF AHEAD.`);
  if (cab?.ok && EYE_ABOVE_FLOOR_M.interim) notes.push(`${notes.length + 1}. PILOT EYE HEIGHT ${(Math.round((EYE_ABOVE_FLOOR_M.value) * 100) / 100).toFixed(2)} m ABOVE THE FLOOR IS INTERIM (AWAITS ANTHROPOMETRIC DATA).`);
  if (discs.some((d) => d.tilting)) notes.push(`${notes.length + 1}. TILTING ROTORS DRAWN IN THE ${tiltDeg >= 45 ? "CRUISE" : "HOVER"} POSE.`);
  const T = LAYOUT_TITLES[layoutKey] ?? { name: String(layoutKey).toUpperCase(), dwg: "EV-3V-00" };
  const spec = [];
  if (wing) spec.push(`WINGSPAN ${fmtLen(wing.span)}`);
  const wlt = bodies.find((b) => b.kind === "winglet");
  if (wlt) spec.push(`2 WINGLETS ${fmtLen(wlt.h)} TALL, ${(Math.round(wlt.cantDeg * 10) / 10).toFixed(1)}\u00b0 CANT`);
  spec.push(`LENGTH ${fmtLen(ext.x1 - ext.x0)}`, `HEIGHT ${fmtLen(ext.z1 - F.zG)}`);
  if (lift.length) {
    const nT = lift.filter((d) => d.tilting).length, nS = lift.filter((d) => d.stopped).length, nL = lift.length - nT - nS;
    const parts = [nT && `${nT} TILTING`, nS && `${nS} STOPPED`, nL && nL !== lift.length && `${nL} LIFT`].filter(Boolean);
    spec.push(`${lift.length} ROTORS \u00d8 ${fmtLen(rotorD)}${parts.length ? ` (${parts.join(", ")})` : ""}`);
  }
  if (push) spec.push(`1 PUSHER \u00d8 ${fmtLen(2 * push.radius)}`);
  if (fus) spec.push(`FUSELAGE ${fmtLen(fus.x1 - fus.x0)}`);
  if (vtail) spec.push(`V-TAIL DIHEDRAL ${(Math.round(vtail.dihedralDeg * 10) / 10).toFixed(1)}\u00b0`);
  const title = { ...TITLE_BLOCK, name: T.name, dwg: T.dwg, scale: `1:${N}`, spec, project };

  const sheet = { N, k, views, bounds, ext, dims, callouts, notes, title, discs, frame: F };
  sheet.svg = sheetSvg(sheet, { toSheet, discs, geo, fus, wing });
  return sheet;
}

function wrap(text, n) {
  const words = String(text).split(" "), lines = [];
  let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > n && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
  if (cur) lines.push(cur);
  return lines;
}

function fallbackPoints(geo, discs) {
  const pts = [];
  const e = geo?.extents;
  if (e) for (const x of [e.xMin, e.xMax]) for (const y of [e.yMin, e.yMax]) for (const z of [e.zMin, e.zMax]) pts.push([x, y, z]);
  for (const d of discs) pts.push(...discPoints(d, 24));
  if (geo?.gear?.zGround != null) pts.push([0, 0, geo.gear.zGround]);
  return pts;
}

/* ── The SVG ── */
const INK = "#1d3763", INK2 = "#3b5683";
function sheetSvg(S, { toSheet, discs, fus, wing }) {
  const o = [];
  const line = (a, b, w = 0.18, extra = "") => o.push(`<line x1="${f2(a[0])}" y1="${f2(a[1])}" x2="${f2(b[0])}" y2="${f2(b[1])}" stroke="${INK}" stroke-width="${w}"${extra}/>`);
  const text = (x, y, s, size = 2.4, extra = "") => o.push(`<text x="${f2(x)}" y="${f2(y)}" font-size="${size}"${extra}>${esc(s)}</text>`);
  const arrow = (p, dir) => { const L = 2.2, Wd = 0.75, n = [-dir[1], dir[0]]; o.push(`<path d="M${f2(p[0])} ${f2(p[1])} L${f2(p[0] - dir[0] * L + n[0] * Wd)} ${f2(p[1] - dir[1] * L + n[1] * Wd)} L${f2(p[0] - dir[0] * L - n[0] * Wd)} ${f2(p[1] - dir[1] * L - n[1] * Wd)} Z" fill="${INK}"/>`); };
  const { w, h, frame } = SHEET;
  /* frame and zone ticks */
  o.push(`<rect x="${frame}" y="${frame}" width="${w - 2 * frame}" height="${h - 2 * frame}" fill="none" stroke="${INK}" stroke-width="0.45"/>`);
  for (let i = 1; i < 8; i++) { const x = (w * i) / 8; line([x, 0], [x, frame], 0.2); line([x, h - frame], [x, h], 0.2); }
  for (let i = 1; i < 4; i++) { const y = (h * i) / 4; line([0, y], [frame, y], 0.2); line([w - frame, y], [w, y], 0.2); }
  line([w / 2, 0], [w / 2, frame], 0.35); line([w / 2, h - frame], [w / 2, h], 0.35);
  /* dashed rotor discs in every view */
  for (const v of ["top", "front", "side", "iso"]) {
    for (const d of discs) {
      const P = discPoints(d, 72).map((p) => toSheet(v, p));
      o.push(`<path d="M${P.map((q) => `${f2(q[0])} ${f2(q[1])}`).join(" L")}" fill="none" stroke="${INK2}" stroke-width="0.16" stroke-dasharray="1.4 0.9"/>`);
      if (v === "top" && Math.abs(d.normal[2]) > 0.9) { const c = toSheet(v, d.centre), r = d.radius * S.views[v].k; line([c[0] - r - 1, c[1]], [c[0] + r + 1, c[1]], 0.1, ` stroke-dasharray="3 0.8 0.6 0.8"`); line([c[0], c[1] - r - 1], [c[0], c[1] + r + 1], 0.1, ` stroke-dasharray="3 0.8 0.6 0.8"`); }
    }
  }
  /* centrelines */
  const cl = ` stroke-dasharray="5 1 0.8 1"`;
  if (fus) {
    const a = toSheet("top", [S.ext.x0 - 0.4, 0, 0]), b = toSheet("top", [S.ext.x1 + 0.4, 0, 0]); line(a, b, 0.12, cl);
    const fz = fus.z ?? 0; const c = toSheet("side", [S.ext.x0 - 0.4, 0, fz]), d = toSheet("side", [S.ext.x1 + 0.4, 0, fz]); line(c, d, 0.12, cl);
    const e = toSheet("front", [0, 0, S.frame.zG - 0.2]), g = toSheet("front", [0, 0, S.ext.z1 + 0.3]); line(e, g, 0.12, cl);
  }
  if (wing) { const xq = wing.x + 0.25 * wing.rootChord; line(toSheet("top", [xq, -wing.span / 2 - 0.4, 0]), toSheet("top", [xq, wing.span / 2 + 0.4, 0]), 0.12, cl); }
  /* ground datum */
  for (const v of ["front", "side"]) {
    const V = S.views[v], gy = toSheet(v, [0, 0, S.frame.zG])[1], x0 = V.rect.x + 2, x1 = V.rect.x + V.rect.w - 2;
    line([x0, gy], [x1, gy], 0.3);
    if (v === "front") text(x1 - 1, gy - 1.2, "GROUND DATUM", 2.1, ` text-anchor="end" fill="${INK}"`);
  }
  /* dimensions */
  for (const d of S.dims) {
    if (d.kind === "h" || d.kind === "v") {
      const H = d.kind === "h";
      const a = H ? [d.a[0], d.at] : [d.at, d.a[1]], b = H ? [d.b[0], d.at] : [d.at, d.b[1]];
      /* which side the drawing is on: the extension lines come from there */
      const objSide = H ? Math.sign(((d.a[1] + d.b[1]) / 2) - d.at) || -1 : Math.sign(((d.a[0] + d.b[0]) / 2) - d.at) || 1;
      if (!d.raw) {
        for (const [p, q] of [[d.a, a], [d.b, b]]) {
          const dir = H ? Math.sign(q[1] - p[1]) || 1 : Math.sign(q[0] - p[0]) || 1;
          if (H) line([p[0], p[1] + dir * 0.8], [q[0], q[1] + dir * 1.4], 0.12); else line([p[0] + dir * 0.8, p[1]], [q[0] + dir * 1.4, q[1]], 0.12);
        }
      } else {
        for (const q of [a, b]) if (H) line([q[0], q[1] - 1.4], [q[0], q[1] + 1.4], 0.12); else line([q[0] - 1.4, q[1]], [q[0] + 1.4, q[1]], 0.12);
      }
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u = H ? [Math.sign(b[0] - a[0]) || 1, 0] : [0, Math.sign(b[1] - a[1]) || 1];
      if (len >= 6) { line(a, b, 0.16); arrow(b, u); arrow(a, [-u[0], -u[1]]); }
      else {                                   // too short for arrows inside: point in from outside
        line([a[0] - u[0] * 3.5, a[1] - u[1] * 3.5], [b[0] + u[0] * 3.5, b[1] + u[1] * 3.5], 0.16);
        arrow(a, u); arrow(b, [-u[0], -u[1]]);
      }
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const base = d.small ? 2.0 : 2.3, fit = (len - 1.5) / Math.max(1, d.text.length * 0.56);
      const size = d.small ? base : Math.max(1.7, Math.min(base, fit));
      if (H) {
        const ty = objSide > 0 ? m[1] - 0.9 : m[1] + size + 0.5;   // above a line drawn above the object, below one drawn below
        text(m[0], ty, d.text, size, ` text-anchor="middle" fill="${INK}"`);
      } else if (d.small) {
        const L = wrap(d.text.replace(": ", " "), 12), tx = m[0] + (objSide < 0 ? 1.6 : -1.6);
        L.forEach((q, i) => text(tx, m[1] - (L.length - 1) * 1.3 + i * 2.6, q, size, ` fill="${INK}"${objSide < 0 ? "" : ` text-anchor="end"`}`));
      } else {
        const tx = m[0] + (objSide > 0 ? -1.0 : size + 0.4);
        o.push(`<text x="${f2(tx)}" y="${f2(m[1])}" font-size="${f2(size)}" text-anchor="middle" fill="${INK}" transform="rotate(-90 ${f2(tx)} ${f2(m[1])})">${esc(d.text)}</text>`);
      }
    } else if (d.kind === "aligned") {
      const a = d.a, b = d.b, u = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...u) || 1, e = [u[0] / L, u[1] / L];
      line(a, b, 0.16); arrow(b, e); arrow(a, [-e[0], -e[1]]);
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ang = (Math.atan2(e[1], e[0]) * 180) / Math.PI, A = ang > 90 || ang < -90 ? ang + 180 : ang;
      o.push(`<text x="${f2(m[0])}" y="${f2(m[1] - 1.0)}" font-size="2.3" text-anchor="middle" fill="${INK}" transform="rotate(${f2(A)} ${f2(m[0])} ${f2(m[1])})">${esc(d.text)}</text>`);
    } else if (d.kind === "angle") {
      const r = Math.hypot(d.tip[0] - d.root[0], d.tip[1] - d.root[1]) * 0.75, a1 = Math.atan2(d.tip[1] - d.root[1], d.tip[0] - d.root[0]);
      /* the reference arm: horizontal, towards the tip's side */
      const sgn = Math.sign(d.tip[0] - d.root[0]) || 1, a0 = sgn > 0 ? 0 : Math.PI;
      line(d.root, [d.root[0] + sgn * r * 1.15, d.root[1]], 0.12, ` stroke-dasharray="1.2 0.8"`);
      const p0 = [d.root[0] + r * Math.cos(a0), d.root[1] + r * Math.sin(a0)], p1 = [d.root[0] + r * Math.cos(a1), d.root[1] + r * Math.sin(a1)];
      const sweep = sgn > 0 ? 0 : 1;
      o.push(`<path d="M${f2(p0[0])} ${f2(p0[1])} A${f2(r)} ${f2(r)} 0 0 ${sweep} ${f2(p1[0])} ${f2(p1[1])}" fill="none" stroke="${INK}" stroke-width="0.14"/>`);
      const am = (a0 + a1) / 2, tx = d.root[0] + (r + 1.2) * Math.cos(am), ty = d.root[1] + (r + 1.2) * Math.sin(am);
      text(tx + sgn * 0.6, ty, `${(Math.round(d.value * 10) / 10).toFixed(1)}\u00b0`, 2.0, ` fill="${INK}"${sgn > 0 ? "" : ` text-anchor="end"`}`);
    }
  }
  /* callouts */
  for (const c of S.callouts) {
    if (c.lx == null) continue;
    if (c.mode === "row") {
      const end = [c.lx + c.w / 2, c.ly - 0.4];
      line(c.at, end, 0.12);
      const u = [c.at[0] - end[0], c.at[1] - end[1]], L = Math.hypot(...u) || 1; arrow(c.at, [u[0] / L, u[1] / L]);
      c.lines.forEach((s, i) => text(c.lx + c.w / 2, c.ly + 2.2 + i * 2.7, s, c.size, ` text-anchor="middle" fill="${INK}"`));
      continue;
    }
    const ly = c.ly + 0.9, ex = c.lx - 1.2, bend = [ex - 3, ly];
    line(c.at, bend, 0.12); line(bend, [ex, ly], 0.12);
    const u = [c.at[0] - bend[0], c.at[1] - bend[1]], L = Math.hypot(...u) || 1; arrow(c.at, [u[0] / L, u[1] / L]);
    c.lines.forEach((s, i) => text(c.lx, c.ly + 1.8 + i * 3.1, s, 2.3, ` fill="${INK}"`));
  }
  /* view titles */
  for (const v of ["top", "front", "side", "iso"]) {
    const V = S.views[v], R = V.rect, y = v === "iso" ? R.y + R.h + 6 : v === "top" ? R.y + R.h + 6 : R.y + R.h + 7;
    text(R.x + (R.w - (v === "top" || v === "front" ? 0 : 0)) / 2, y, R.title, 3.4, ` text-anchor="middle" font-weight="700" fill="${INK}"`);
  }
  /* the axis triad and a scale bar, under the front view */
  {
    const k = S.views.front.k, steps = [1, 2, 5, 10, 20].find((q) => q * k >= 6 && 4 * q * k <= 46) ?? 5, x0 = 40, y0 = SHEET.h - 12.5;
    for (let i = 0; i < 4; i++) o.push(`<rect x="${f2(x0 + i * steps * k)}" y="${f2(y0)}" width="${f2(steps * k)}" height="1.2" fill="${i % 2 ? "white" : INK}" stroke="${INK}" stroke-width="0.12"/>`);
    for (let i = 0; i <= 4; i++) text(x0 + i * steps * k, y0 + 3.6, `${i * steps}`, 1.9, ` text-anchor="middle" fill="${INK}"`);
    text(x0 + 4 * steps * k + 2, y0 + 1.3, "m", 2.0, ` fill="${INK}"`);
    const t = [18, SHEET.h - 11];
    line(t, [t[0], t[1] - 7], 0.2); arrow([t[0], t[1] - 7], [0, -1]); text(t[0] + 1.2, t[1] - 6.4, "Z", 2.2, ` fill="${INK}"`);
    line(t, [t[0] + 7, t[1]], 0.2); arrow([t[0] + 7, t[1]], [1, 0]); text(t[0] + 7.6, t[1] + 2.6, "\u2212Y", 2.0, ` fill="${INK}"`);
    o.push(`<circle cx="${f2(t[0])}" cy="${f2(t[1])}" r="1.1" fill="none" stroke="${INK}" stroke-width="0.2"/>`);
    line([t[0] - 0.75, t[1] - 0.75], [t[0] + 0.75, t[1] + 0.75], 0.18); line([t[0] - 0.75, t[1] + 0.75], [t[0] + 0.75, t[1] - 0.75], 0.18);
    text(t[0] - 1.6, t[1] + 4.2, "X AFT", 1.8, ` fill="${INK}"`);
  }
  /* notes, under the isometric */
  {
    let y = VIEW_RECTS.iso.y + VIEW_RECTS.iso.h + 10.5;
    text(VIEW_RECTS.iso.x + 2, y, "NOTES", 2.2, ` font-weight="700" fill="${INK}"`);
    for (const n of S.notes) for (const s of wrap(n, 118)) { y += 2.6; text(VIEW_RECTS.iso.x + 2, y, s, 1.85, ` fill="${INK}"`); }
  }
  /* title block */
  {
    const T = S.title, x = T.x, y = T.y, W2 = T.w, H2 = T.h, xs = x + W2 * 0.54;
    o.push(`<rect x="${x}" y="${y}" width="${W2}" height="${H2}" fill="white" stroke="${INK}" stroke-width="0.4"/>`);
    line([x, y + 11], [x + W2, y + 11], 0.25); line([xs, y + 11], [xs, y + H2], 0.25);
    line([xs, y + 21], [x + W2, y + 21], 0.25); line([xs, y + 34], [x + W2, y + 34], 0.25);
    const nm = wrap(`AIRCRAFT CONFIGURATION: ${T.name}`, 44);
    nm.forEach((s, i) => text(x + 1.6, y + 3.6 + i * 3.0, s, 2.4, ` font-weight="700" fill="${INK}"`));
    text(x + 1.6, y + 3.6 + nm.length * 3.0, "3-VIEW GEOMETRY & ISOMETRIC BLUEPRINT", 2.2, ` font-weight="700" fill="${INK}"`);
    text(x + 1.6, y + 14.6, "SPECIFICATIONS:", 2.0, ` font-weight="700" fill="${INK}"`);
    let yy = y + 14.6;
    for (const s of T.spec) for (const q of wrap(s, 26)) { yy += 2.8; text(x + 1.6, yy, q, 1.9, ` fill="${INK}"`); }
    text(xs + 1.4, y + 14.2, "PROJECT:", 1.9, ` font-weight="700" fill="${INK}"`);
    wrap(T.project, 22).forEach((s, i) => text(xs + 1.4, y + 17 + i * 2.5, s, 1.8, ` fill="${INK}"`));
    text(xs + 1.4, y + 24.2, "DWG NO:", 1.9, ` font-weight="700" fill="${INK}"`);
    text(xs + 1.4, y + 29.6, T.dwg, 3.0, ` font-weight="700" fill="${INK}"`);
    text(xs + 1.4, y + 38.6, `SCALE: ${T.scale}  |  UNITS: METRIC`, 1.9, ` fill="${INK}"`);
  }
  return o.join("\n");
}

/* The whole sheet as one SVG document, the rendered views as an image
   underneath the annotation. */
export function sheetDocument(sheet, imageHref, { pxW = 2520 } = {}) {
  const { w, h } = SHEET;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${pxW}" height="${Math.round((pxW * h) / w)}" font-family="'Segoe UI', 'Helvetica Neue', Arial, sans-serif">`
    + `<rect width="${w}" height="${h}" fill="#fbfcfe"/>`
    + (imageHref ? `<image x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" href="${imageHref}" xlink:href="${imageHref}"/>` : "")
    + sheet.svg + `</svg>`;
}
