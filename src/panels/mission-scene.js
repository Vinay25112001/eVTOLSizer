/* =====================================================================
   MISSION SCENE — the flight profile as a flat list of primitives
   =====================================================================
   A time goes in, a drawing comes out. The drawing is a list of flat
   primitives in screen coordinates, exactly as scene3d.js does for the
   drone, and for the same reason: one description consumed by both the
   panel and a headless renderer, so a render gate freezes the drawing
   itself rather than a copy of it.

   NO CLOCK. `t` is an argument. Two calls with the same arguments give
   the same list, which is what makes a frame at a declared time
   reproducible.

   THE AIRCRAFT IS THE REAL AIRCRAFT. Its outline comes from
   aircraftGeometry through the same projection Aircraft3D uses, so the
   thing flying the mission is the configuration the user sized and the
   one the .vsp3 export writes. It is not a symbol chosen to look like
   an aircraft.

   ── THE TWO DISPLAY CONVENTIONS, BOTH STATED ON THE DRAWING ─────────
   A 100 km mission climbing to 1 km is 100:1. Drawn true, the whole
   flight is a horizontal line and nothing can be read off it. So:

     1. THE VERTICAL SCALE IS EXAGGERATED, by a factor this module
        computes and returns so the view can print it. An exaggeration
        nobody states is a lie about the climb angle.
     2. THE AIRCRAFT IS NOT TO SCALE. A 10 m aircraft on a 39 km axis is
        a quarter of a pixel. It is drawn at a fixed readable size, and
        the view says so.

   Neither convention touches a computed quantity: the PATH is to scale
   in both axes, and only the mapping to pixels is stretched.

   ── WHAT IS NOT DRAWN ───────────────────────────────────────────────
   THE AIRCRAFT IS DRAWN LEVEL, ALWAYS. Its attitude is not computed
   anywhere in this tool — attitude is the flight-path angle plus an
   angle of attack, and nothing solves for the second. Rotating the
   outline to the flight-path angle would look more convincing and would
   assert something the sizing never worked out; in the vertical legs it
   would be plainly wrong as well, since a lift+cruise aircraft does not
   stand on its tail to climb at 100 ft/min. The path carries the angle;
   the aircraft does not pretend to.

   A TILTING ROTOR IS IN HELICOPTER MODE on the two vertical legs, which
   the sizing flies on the rotors, and in airplane mode on the others,
   which it flies on the wing. It changes at the phase boundary, as the
   speed does.

   The transition and the engine-failure transient are not drawn at all.
   mission-path.js carries the list and the citations; a view built on
   this prints them.
   ===================================================================== */
import { SC } from "../lib/theme.js";
import { missionPathAt, missionPathSamples, groundTrackM, PHASE_LABEL } from "../engine/mission-path.js";
import { project, aircraftPolys, VIEWS } from "./projection.js";
import { makeUnits } from "../lib/display-units.js";

/* Above the plot: one line for the readout, then up to three lines for the
   phase names. They used to stand inside the plot, each at its own phase's
   start, so the names of two phases that start together were printed over
   each other, the last ones ran off the right edge and the readout off the
   left (N-89). */
const PAD = { l: 52, r: 36, t: 58, b: 34 };
const ROW0 = 28, ROW = 11;
const SI_UNITS = makeUnits(false);

/* The width of a text in the drawing's monospaced face, never less than it
   is: 0.62 em a character (the faces in use are 0.55 to 0.60). */
export const textWidth = (s, size) => String(s).length * size * 0.62;

/* The aircraft outline, projected once and normalised to a unit box so
   the caller can place it at any size without re-projecting. */
function aircraftOutline(geo, nacelleTiltDeg) {
  if (!geo || !geo.bodies || !geo.bodies.length) return null;
  const polys = [];
  for (const q of aircraftPolys(geo, { nacelleTiltDeg })) {
    const proj = q.pts.map((pt) => project(pt, VIEWS.side.yaw, VIEWS.side.pitch));
    polys.push({ fill: q.fill, stroke: q.stroke, op: q.op, proj,
      depth: proj.reduce((a, pp) => a + pp.depth, 0) / proj.length });
  }
  if (!polys.length) return null;
  polys.sort((a, b) => a.depth - b.depth);   /* painter's algorithm, far first */

  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const q of polys) for (const pp of q.proj) {
    if (pp.u < uMin) uMin = pp.u; if (pp.u > uMax) uMax = pp.u;
    if (pp.v < vMin) vMin = pp.v; if (pp.v > vMax) vMax = pp.v;
  }
  const w = Math.max(1e-9, uMax - uMin), h = Math.max(1e-9, vMax - vMin);
  return { polys, uMin, vMin, w, h, aspect: w / h };
}

/* The part of the segment a-b inside the box, or null. */
function clipTo([ax, ay], [bx, by], [x0, y0, x1, y1]) {
  let lo = 0, hi = 1;
  for (const [d, q] of [[ax - bx, ax - x0], [bx - ax, x1 - ax], [ay - by, ay - y0], [by - ay, y1 - ay]]) {
    if (d === 0) { if (q < -1e-9) return null; continue; }
    if (d < 0) lo = Math.max(lo, q / d); else hi = Math.min(hi, q / d);
  }
  return lo > hi + 1e-12 ? null : [ax + (bx - ax) * lo, ay + (by - ay) * lo, ax + (bx - ax) * hi, ay + (by - ay) * hi];
}

function niceStep(span, target) {
  const raw = span / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, raw))));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag;
  return 10 * mag;
}

/* `phaseFilter` is null for the whole mission, or a phase key, in which
   case the axes frame that phase alone and the path outside it is drawn
   faintly so the phase keeps its place in the flight rather than
   floating free. */
export function buildMissionScene({ geo, r, p, t, w = 900, h = 340, phaseFilter = null, samples = 240, U = SI_UNITS }) {
  const prims = [];
  const tPhases = r?.tPhases;
  if (!Array.isArray(tPhases) || tPhases.length < 7) {
    return { prims, meta: { ok: false, reason: "no mission in this result" } };
  }

  /* The boundaries are points of the path: between two samples the line cut
     every corner off (the top of the climb, the end of the take-off). */
  const path = [...missionPathSamples(r, p, samples).filter(Boolean),
    ...tPhases.slice(0, 6).map((tj) => missionPathAt(r, p, tj)).filter(Boolean)].sort((a, b) => a.t - b.t);
  const now = missionPathAt(r, p, t);
  const trackM = groundTrackM(r);

  /* The window. A phase filter zooms both axes to that phase, with a
     margin, so "choose climb and watch the climb" shows the climb. */
  let x0 = 0, x1 = Math.max(1, trackM);
  let yTop = Math.max(10, Math.max(...path.map((s) => s.altitudeAglM)) * 1.12);
  const idx = phaseFilter ? ["TO", "Climb", "Cruise", "Desc", "Land", "Res"].indexOf(phaseFilter) : -1;
  if (idx >= 0) {
    /* both its ends: the point at the end belongs to the next phase, and the
       take-off's window stopped 3 m below the top of the leg */
    const inPhase = path.filter((s) => s.t >= tPhases[idx] - 1e-9 && s.t <= tPhases[idx + 1] + 1e-9);
    if (inPhase.length) {
      const a = Math.min(...inPhase.map((s) => s.groundM));
      const b = Math.max(...inPhase.map((s) => s.groundM));
      const m = Math.max(50, (b - a) * 0.12);
      x0 = a - m; x1 = b + m;
      /* A vertical leg has no ground extent at all, so a window around
         it would be zero wide. Give it one the height can be read in. */
      if (b - a < 1) { x0 = a - 400; x1 = b + 400; }
      /* AND THE HEIGHT MUST FRAME THE PHASE TOO. Framing only the
         horizontal left the take-off — 15 m of climb — drawn against a
         1,120 m axis, where it was a speck on the ground line and the
         phase view was useless. Caught by rendering it and looking. */
      const hi = Math.max(...inPhase.map((s) => s.altitudeAglM));
      const lo = Math.min(...inPhase.map((s) => s.altitudeAglM));
      yTop = Math.max(hi * 1.15, hi + Math.max(2, (hi - lo) * 0.15), 5);
    }
  }

  const plotW = w - PAD.l - PAD.r, plotH = h - PAD.t - PAD.b;
  const sx = (m) => PAD.l + (m - x0) / Math.max(1e-9, x1 - x0) * plotW;
  const sy = (m) => PAD.t + plotH - (m / yTop) * plotH;

  /* The exaggeration this drawing applies, as a number the view prints.
     Metres per pixel vertically against metres per pixel horizontally. */
  const mPerPxX = (x1 - x0) / Math.max(1, plotW);
  const mPerPxY = yTop / Math.max(1, plotH);
  const exaggeration = mPerPxX / Math.max(1e-9, mPerPxY);

  /* ── axes ─────────────────────────────────────────────────────────── */
  /* Round numbers of the display unit, not of the metre. */
  const kX = U.distK / 1000, kY = U.lenK;
  const xStep = niceStep((x1 - x0) * kX, 6) / kX, yStep = niceStep(yTop * kY, 4) / kY;
  const xDec = Math.max(0, -Math.floor(Math.log10(xStep * kX) + 1e-9)), dec = (v, n) => (+v.toFixed(n)).toFixed(n);
  for (let i = Math.ceil(x0 / xStep); i * xStep <= x1; i++) {
    const m = i * xStep;
    prims.push({ type: "line", x1: sx(m), y1: PAD.t, x2: sx(m), y2: PAD.t + plotH,
      stroke: SC.border, width: 1, op: 0.35 });
    prims.push({ type: "text", x: sx(m), y: PAD.t + plotH + 14, anchor: "middle",
      text: dec(m * kX, xStep * kX === 2.5 ? Math.max(1, xDec) : xDec), fill: SC.subtle, size: 10 });
  }
  for (let i = 0; i * yStep <= yTop; i++) {
    const m = i * yStep;
    prims.push({ type: "line", x1: PAD.l, y1: sy(m), x2: PAD.l + plotW, y2: sy(m),
      stroke: SC.border, width: 1, op: 0.35 });
    prims.push({ type: "text", x: PAD.l - 6, y: sy(m) + 3, anchor: "end",
      text: `${+(m * kY).toFixed(1)}`, fill: SC.subtle, size: 10 });
  }
  prims.push({ type: "text", x: PAD.l + plotW / 2, y: h - 6, anchor: "middle",
    text: `ground distance  ${U.distU}`, fill: SC.muted, size: 10 });
  prims.push({ type: "text", x: 12, y: PAD.t + plotH / 2, anchor: "middle", rotate: -90,
    text: `height above the vertiport  ${U.lenU}`, fill: SC.muted, size: 10 });

  /* the ground */
  prims.push({ type: "line", x1: PAD.l, y1: sy(0), x2: PAD.l + plotW, y2: sy(0),
    stroke: SC.text, width: 1.5, op: 0.8 });

  /* ── the flight path ──────────────────────────────────────────────── */
  const PHASE_COLOR = { TO: SC.green, Climb: SC.blue, Cruise: SC.teal ?? SC.green,
                        Desc: SC.amber, Land: SC.green, Res: SC.muted };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (!(b.t > a.t) || !a.flown) continue;  /* the reserve is not flown */
    const of = missionPathAt(r, p, (a.t + b.t) / 2);  // a segment ending on a boundary is its own phase's
    const dim = idx >= 0 && of.phaseIndex !== idx;
    const cut = clipTo([sx(a.groundM), sy(a.altitudeAglM)], [sx(b.groundM), sy(b.altitudeAglM)], [PAD.l, PAD.t, PAD.l + plotW, PAD.t + plotH]);
    if (!cut) continue;                      /* outside the window */
    prims.push({ type: "line", x1: cut[0], y1: cut[1], x2: cut[2], y2: cut[3],
      stroke: PHASE_COLOR[of.phase] || SC.text, width: dim ? 1.2 : 2.4, op: dim ? 0.22 : 0.95 });
  }

  /* phase boundaries, each named above the plot: on the first line where the
     name does not reach into another one, and inside the drawing */
  const rows = [];
  for (let j = 0; j < 6; j++) {
    const s = missionPathAt(r, p, tPhases[j]);
    if (!s) continue;
    const inWindow = s.groundM >= x0 && s.groundM <= x1;
    if (!inWindow) continue;
    const name = PHASE_LABEL[["TO", "Climb", "Cruise", "Desc", "Land", "Res"][j]];
    const tw = textWidth(name, 9), lx = Math.max(4, Math.min(w - 4 - tw, sx(s.groundM) + 4));
    let row = rows.findIndex((taken) => taken.every(([a, b]) => lx > b + 6 || lx + tw < a - 6));
    if (row < 0) { row = rows.length; rows.push([]); }
    rows[row].push([lx, lx + tw]);
    prims.push({ type: "line", x1: sx(s.groundM), y1: PAD.t - 4, x2: sx(s.groundM), y2: sy(0),
      stroke: SC.border, width: 1, op: 0.55, dash: "3 3" });
    prims.push({ type: "text", x: lx, y: ROW0 + row * ROW, anchor: "start", text: name, fill: SC.subtle, size: 9 });
  }

  /* ── the aircraft, at the position the path puts it ───────────────── */
  const hover = now && !["Climb", "Cruise", "Desc"].includes(now.phase);
  const out = aircraftOutline(geo, hover ? 90 : 0);
  let aircraftPx = 0;
  if (out && now) {
    /* A fixed readable size, stated as not-to-scale. Kept modest so it
       does not swamp a zoomed phase window. */
    aircraftPx = Math.max(26, Math.min(64, plotW * 0.055));
    const scale = aircraftPx / Math.max(1e-9, out.w);
    const cx = sx(now.groundM), cy = sy(now.altitudeAglM);
    for (const q of out.polys) {
      prims.push({ type: "polygon", fill: q.fill, stroke: q.stroke, op: q.op, width: 0.7,
        pts: q.proj.map((pp) => [
          cx + (pp.u - out.uMin - out.w / 2) * scale,
          cy + (pp.v - out.vMin - out.h / 2) * scale]) });
    }
  }

  /* where it is, in one line at the top, over the aircraft as far as it fits */
  if (now) {
    const text = `${now.label} — ${Math.round(now.altitudeAglM * U.lenK)} ${U.lenU}, ${(now.groundM * U.distK / 1000).toFixed(1)} ${U.distU}, ${(now.speedMS * U.speedK).toFixed(1)} ${U.speedU}, ${Math.round(now.powerKW * U.powerK)} ${U.powerU}`;
    const half = textWidth(text, 10) / 2;
    prims.push({ type: "text", x: Math.max(4 + half, Math.min(w - 4 - half, sx(now.groundM))), y: 12,
      anchor: "middle", size: 10, fill: SC.text, text });
  }

  return {
    prims,
    meta: {
      ok: true,
      exaggeration,
      aircraftToScale: false,
      aircraftPx,
      attitudeDrawn: false,
      trackM,
      now,
      xRangeM: [x0, x1],
      yTopM: yTop,
      topM: Math.max(...path.map((s) => s.altitudeAglM)),
    },
  };
}
