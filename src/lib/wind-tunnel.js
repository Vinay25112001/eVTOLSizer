/* =====================================================================
   THE WIND TUNNEL TAB'S PLAN (CHG-091)
   =====================================================================
   What the flow picture is asked to compute, and what the page says about
   it. The picture is a 2D lattice-Boltzmann flow (engine/flow-lbm) past a
   wing section drawn as whole cells, at a Reynolds number of 500 to 2,000.
   A wing flies at millions. So the picture is offered for what it does
   show (how the air turns, where it lets go of the surface, how the wake
   rolls up and sheds) and no force is taken from it: the section's lift,
   drag and moment at the flight Reynolds number are computed apart, by the
   Wing & Aero tab's section solver (lib/wind-tunnel-forces.js, CHG-119).

   This file holds no physics. It fixes the lattice for each choice the
   page offers, turns an outline into cells, and words the banner.
   ===================================================================== */
import { tauFor } from "../engine/flow-lbm/d2q9.js";
import { rasterOutline } from "../engine/flow-lbm/raster.js";

/* The lattices offered: columns by rows. The work per step grows with their product. */
export const GRIDS = [
  { key: "fast", nx: 288, ny: 120, label: "288 × 120 cells (fastest)" },
  { key: "std", nx: 384, ny: 160, label: "384 × 160 cells" },
  { key: "fine", nx: 512, ny: 208, label: "512 × 208 cells (sharpest)" },
];
export const PICTURE_REYNOLDS = [500, 1000, 2000];
export const ANGLES = { min: -10, max: 25, step: 0.5 };
export const NOZZLES = { min: 12, max: 48, step: 2 };
/* The coarsest lattice is the one the tab opens with. What is watched is how many chords the stream goes in a second,
   and that is the steps a second times the stream's speed over the chord's cells. In Edge on a laptop, with smoke
   across the tunnel, the three lattices ran at about 490, 200 and 130 steps a second after CHG-121 sped the solver
   up (CHG-120's build, timed in turn with it: 260, 120 and 66): a chord in about 2, 6 and 11 seconds. */
export const DEFAULTS = { grid: "fast", reynolds: 1000, angle: 6, nozzles: 28, field: "none" };

export const STREAM = 0.05;            // the stream, in cells per step: a Mach number of 0.09 on the lattice (see below)
export const EDDY = 0.01;              // C in nu_t = C |S|, cells squared: (0.1 cells) squared
export const CHORDS_HIGH = 2.9;        // the test section's height, in chords
export const PIVOT_ALONG = 0.27;       // where the quarter-chord point stands, as a fraction of the lattice's length
export const SPONGE_SHARE = 0.1;       // the share of the length, before the outlet, where the viscosity is raised
export const CALM_SHARE = 0.5;         // chords from the box that holds the section to where the calm rule starts
/* Why the stream is no faster. Behind a stalled section the eddy pair shed at the start climbs to the ceiling and runs
   along it; the air between eddy and wall was measured at up to 3.7 times the stream, whatever the stream's speed.
   This lattice was seen to break down once air on it passed about a quarter of a cell per step: at a stream of 0.1
   the stalled section on the coarsest lattice did, some 3,100 steps after the start. At 0.05 the fastest air stays
   under 0.19 cells per step, and every case run (three lattices, sections stalled at up to 25 degrees, the angle
   changed at once in a running flow) went 30 chords of travel without breaking down. With the calm rule (CHG-120),
   at 25 degrees and Reynolds number 2,000 over 30 chords, the fastest air was 2.91, 3.32 and 2.98 times the stream
   on the three lattices (3.50, 3.24 and 2.80 without it), and every run stayed whole. */

/* What the gate (validation/flow-lbm.mjs) measures for this solver on the DFG benchmark of the flow past a cylinder
   in a channel, with the cylinder 10 cells across: per cent from the reference values. The page quotes these, and
   the gate fails when one of them is not the figure it has just measured, rounded as here. */
export const CYLINDER_CHECK = { cells: 10, steadyDrag: 4.7, steadyPressure: -0.9, strouhal: -3.3, dragPeak: 7.8, liftSwing: -12.4 };

/* The lattice for a choice of grid and picture Reynolds number. */
export function tunnelPlan({ grid = DEFAULTS.grid, reynolds = DEFAULTS.reynolds } = {}) {
  const g = GRIDS.find((q) => q.key === grid) ?? GRIDS.find((q) => q.key === DEFAULTS.grid);
  const Re = PICTURE_REYNOLDS.includes(Number(reynolds)) ? Number(reynolds) : DEFAULTS.reynolds;
  const chord = Math.round(g.ny / CHORDS_HIGH);
  return {
    grid: g.key, nx: g.nx, ny: g.ny, chord, reynolds: Re,
    /* in the lattice's own coordinates, where cell i, j has its centre at (i, j): the mid-height of rows 0..ny-1 */
    pivotX: Math.round(g.nx * PIVOT_ALONG), pivotY: (g.ny - 1) / 2,
    speed: STREAM, eddy: EDDY, sponge: Math.round(g.nx * SPONGE_SHARE),
    /* The calm rule (engine/flow-lbm/d2q9.js) beyond half a chord from the section: there the air damps the pressure
       waves a start sends along the tunnel; nearer, the plain rule is kept, and the section's forces with it. */
    calm: Math.round(CALM_SHARE * chord),
    tau: tauFor(STREAM, chord, Re),
    pulsePeriod: Math.round(0.7 * chord / STREAM),
  };
}

/* The section as cells: 1 where a cell's centre lies inside the outline, turned nose up by the angle about its
   quarter-chord point. x and z are the outline in chords, the leading edge at x = 0. */
export function bodyMask(plan, outline, angleDeg) {
  const solid = new Uint8Array(plan.nx * plan.ny);
  const made = rasterOutline({ x: outline.x, z: outline.z, chordCells: plan.chord, angleDeg, pivotChord: 0.25, pivotX: plan.pivotX, pivotY: plan.pivotY, nx: plan.nx, ny: plan.ny, solid, mark: 1 });
  return { solid, cells: made.cells };
}

/* An angle typed or dragged, held to the range the tunnel's turntable is marked for. */
export function clampAngle(a) {
  const v = Number(a);
  if (!Number.isFinite(v)) return DEFAULTS.angle;
  return Math.max(ANGLES.min, Math.min(ANGLES.max, Math.round(v / ANGLES.step) * ANGLES.step));
}

const whole = (v) => Math.round(v).toLocaleString("en-US");
/* A Reynolds number in words, to two figures: 1,000, 810,000, 3.2 million, 12 million. */
export function reynoldsWords(Re) {
  if (Re >= 1e6) return `${(Re / 1e6).toFixed(Re >= 9.95e6 ? 0 : 1)} million`;
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Re)) - 1);
  return whole(Math.round(Re / unit) * unit);
}

/* The line that stays on the picture. flightRe is the sized wing's Reynolds number, when there is one. */
export function pictureBanner(reynolds, flightRe) {
  const flight = flightRe > 0 ? `The sized wing flies at ${reynoldsWords(flightRe)}` : "A wing flies at millions";
  return `2D picture at Reynolds number ${whole(reynolds)}. ${flight}, so this shows the shape of the flow, not its forces.`;
}

/* How far the picture's Reynolds number is from flight, for the readout: "3,200 times lower". */
export function reynoldsGap(reynolds, flightRe) {
  if (!(flightRe > 0) || !(reynolds > 0)) return null;
  const k = flightRe / reynolds;
  return k >= 1.5 ? `${whole(k >= 100 ? Math.round(k / 10) * 10 : k)} times lower than flight` : null;
}
