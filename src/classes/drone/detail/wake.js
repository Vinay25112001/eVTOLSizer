/* =====================================================================
   DRONE IN DETAIL — ESTIMATE FLIGHT: each rotor's hover wake (pure)

   The airflow lines are a picture, not a flow solution: each rotor's
   ideal hover wake as the NDARC Theory manual (NASA TP-2015-218751)
   describes it.

   Sec. 11-4.1: the ideal induced velocity from Glauert's momentum
   theory; in hover

       v_i = sqrt(T / (2 rho A)).

   Sec. 11-8: vortex theory for hover gives the velocity along the wake
   axis at a distance z below the disc,

       v(z) = v_i [1 + (z/R) / sqrt(1 + (z/R)^2)],

   zero far above the disc and 2 v_i far below it (an open rotor's far
   wake factor fW = 2). The wake carries the same flow at every depth,
   A(z) v(z) = A v_i, so a line that leaves the disc at radius r0 is at

       r(z) = r0 sqrt(v_i / v(z)),

   and the far wake's radius is R / sqrt 2 (the manual's contracted
   radius Rc = R / sqrt(fA)). No ground, no rotor feels its neighbours,
   and a coaxial pair's lower rotor is drawn in its own wake, not in the
   upper rotor's.

   The particles below are the picture's: where a line starts, how it
   moves along the wake, and where it ends. The scene (inside-scene.js)
   only places them at each rotor and colours them.
   ===================================================================== */

/* The picture is slowed this many times: the default quad's wake leaves its discs at about 6 m/s. */
export const FLOW_SLOWDOWN = 40;
/* The lines start one radius above a disc and end three radii below it. */
export const FLOW_START_R = -1;
export const FLOW_DEPTH_R = 3;
/* Lines leave the disc inside this fraction of its radius (the tip vortex is not drawn). */
export const FLOW_DISC_FRACTION = 0.96;
/* Particles per rotor, and how long a line's tail is, in seconds of the slowed picture. */
export const FLOW_PARTICLES = 70;
export const FLOW_TRAIL_S = 0.12;

export function inducedVelocity(thrustN, radiusM, rho) {
  return Math.sqrt(thrustN / (2 * rho * Math.PI * radiusM * radiusM));
}
export function wakeSpeed(vi, radiusM, zM) {
  const s = zM / radiusM;
  return vi * (1 + s / Math.sqrt(1 + s * s));
}
export function wakeRadius(vi, radiusM, r0M, zM) {
  return r0M * Math.sqrt(vi / wakeSpeed(vi, radiusM, zM));
}

/* A particle: r0 its radius where it crosses the disc, th its angle round the axis, z its depth below the disc (m).
   `fresh` scatters it anywhere along the wake, so the picture opens in its steady state; otherwise it starts at the top. */
export function spawnParticle(flow, rand = Math.random, fresh = false, p = {}) {
  const R = flow.radiusM;
  p.r0 = Math.sqrt(rand()) * FLOW_DISC_FRACTION * R;   // even over the disc's area
  p.th = rand() * 2 * Math.PI;
  p.z = (fresh ? FLOW_START_R + rand() * (FLOW_DEPTH_R - FLOW_START_R) : FLOW_START_R) * R;
  return p;
}
/* Move a particle dt seconds of the picture along the wake (in place); past the end it starts again at the top. */
export function stepParticle(p, dt, flow, rand = Math.random) {
  p.z += (wakeSpeed(flow.inducedMS, flow.radiusM, p.z) * dt) / FLOW_SLOWDOWN;
  if (p.z > FLOW_DEPTH_R * flow.radiusM) spawnParticle(flow, rand, false, p);
  return p;
}
/* A particle's line, head and tail, about its rotor's centre (three.js axes: y up, so y = -z); speed as a share of
   the far wake's 2 v_i, and fade from 1 to 0 over the last radius of the drawn wake. */
export function particleTrail(p, flow) {
  const { inducedMS: vi, radiusM: R } = flow;
  const v = wakeSpeed(vi, R, p.z);
  const zt = Math.max(FLOW_START_R * R, p.z - (v * FLOW_TRAIL_S) / FLOW_SLOWDOWN);
  const at = (z) => { const r = wakeRadius(vi, R, p.r0, z); return { x: r * Math.cos(p.th), y: -z, z: r * Math.sin(p.th) }; };
  const end = FLOW_DEPTH_R * R;
  return { head: at(p.z), tail: at(zt), speed: v / (2 * vi), fade: Math.max(0, Math.min(1, (end - p.z) / R, (p.z - FLOW_START_R * R) / (0.5 * R))) };
}
