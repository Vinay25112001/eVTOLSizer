/* =====================================================================
   NOISE CONTOUR MAP: WHAT IS DRAWN WHERE (audit F-G05b, N-43, CHG-021)
   =====================================================================
   The Noise tab's plan view of the hover noise footprint. Before CHG-021
   the tab placed every rotor on a fabricated ring of radius bWing/4,
   drew each contour at the model's distance FROM THE ROTORS as if it
   were a radius ON THE GROUND, drew an 85 dBA ring it computed itself
   (without the model's ground term beyond 10 m; the model publishes no
   85 dBA contour), dropped any ring wider than the canvas without saying
   so, and captioned the result "Distances to scale".

   This module states the map once, from the sizing and the shared
   geometry, so the tab and validation/noise-map.mjs read the same thing:

   - ROTORS at their own stations in the geometry (aircraftGeometry), at
     their own disc radius, plan view, nose up, starboard to the right.
   - THE SOURCE. The model sums identical rotors incoherently as one
     source (noise.js: +10 log10 N). The map puts that source at the
     rotors' centroid: ASSUMED, the model gives no position.
   - HEIGHT. In hover the source stands H above the pad:
       H = hoverHeight + (centroid hub z - ground z),
     taking the transition height (the Vertical Transition Height input,
     m AGL) as the wheels' (or the lowest point's) height above the pad:
     ASSUMED, the input does not say which point it measures.
   - RINGS. SR.dist_NNdBA is the distance r from the source at which the
     model's level falls to NN dBA (noise.js contourDist: spherical
     spreading, atmospheric absorption, ground reflection). A listener on
     the ground at radius g is sqrt(g^2 + H^2) from the source, so the
     ground contour is g = sqrt(r^2 - H^2), and when r <= H the level is
     not reached on the ground at all (Pythagoras; no new model). Only the
     four contours the model publishes are drawn.
   - SCALE. One scale for everything, fitted so the widest ring and the
     aircraft both fit; the grid and the scale bar use the same step.
   ===================================================================== */

export const MAP_W = 540, MAP_H = 400;
const MARGIN = 24;

/* The contours runSizing publishes (noise.js), loudest first. */
export const CONTOURS = [
  { dBA: 75, key: "dist_75dBA" },
  { dBA: 70, key: "dist_70dBA" },
  { dBA: 65, key: "dist_65dBA" },
  { dBA: 55, key: "dist_55dBA" },
];

/* 1, 2 or 5 x 10^k: about four grid steps across the half-width. */
export function niceStep(reach) {
  const raw = reach / 4;
  const e = 10 ** Math.floor(Math.log10(raw));
  const m = raw / e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
}

export function noiseMapModel(SR, params, geo) {
  const rotors = (geo?.bodies || []).filter((b) => b.kind === "rotor");
  if (!SR || !rotors.length) return null;
  const n = rotors.length;
  const xc = rotors.reduce((a, b) => a + b.x, 0) / n;
  const yc = rotors.reduce((a, b) => a + b.y, 0) / n;
  const zc = rotors.reduce((a, b) => a + b.z, 0) / n;
  const zGround = geo.gear?.applicable && Number.isFinite(geo.gear.zGround)
    ? geo.gear.zGround : geo.extents.zMin;
  const hHover = (Number(params?.hoverHeight) || 0) + (zc - zGround);

  const rings = CONTOURS.map((c) => {
    const r = Number(SR[c.key]);
    const g = Number.isFinite(r) && r > hHover ? Math.sqrt(r * r - hHover * hHover) : null;
    return { ...c, r, g };
  });

  const aircraftReach = Math.max(...rotors.map((b) => Math.hypot(b.x - xc, b.y - yc) + b.radius));
  const reach = Math.max(aircraftReach, ...rings.map((q) => q.g || 0));
  const scale = (Math.min(MAP_W, MAP_H) / 2 - MARGIN) / reach;   // px per metre
  const cx = MAP_W / 2, cy = MAP_H / 2;
  /* Plan view, nose up: x runs aft (down the screen), y to starboard (right). */
  const toScreen = (x, y) => [cx + (y - yc) * scale, cy + (x - xc) * scale];

  const step = niceStep(reach);
  const grid = [];
  for (let k = -Math.ceil(MAP_W / 2 / (step * scale)); k <= Math.ceil(MAP_W / 2 / (step * scale)); k++)
    grid.push(k * step * scale);

  return {
    W: MAP_W, H: MAP_H, cx, cy, scale, step, grid,
    hHover, zGround, centroid: { x: xc, y: yc, z: zc },
    rings: rings.map((q) => ({ ...q, px: q.g == null ? null : q.g * scale })),
    rotors: rotors.map((b) => {
      const [sx, sy] = toScreen(b.x, b.y);
      return { x: b.x, y: b.y, radius: b.radius, sx, sy, sr: b.radius * scale };
    }),
  };
}
