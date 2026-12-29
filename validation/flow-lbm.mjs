/* =====================================================================
   FLOW PICTURE ON A LATTICE — GATE (CHG-091)
   =====================================================================
   The wind tunnel draws the air moving past a section with a
   two-dimensional lattice-Boltzmann solver (src/engine/flow-lbm). It is a
   PICTURE at the lattice's own low Reynolds number: no force shown in the
   app is taken from it. This gate holds the solver to what it is built
   from and states how far its numbers are from a published benchmark.

   1. THE LATTICE. The nine velocities and weights, the equilibrium's
      moments (Zou & He, arXiv comp-gas/9611001, Eq. 10-11), the viscosity,
      and the pressure condition on the east boundary (their Eq. 22-23
      turned to face east).
   2. AN EMPTY TUNNEL AND A CHANNEL. A uniform stream stays uniform. Between
      two walls the profile is a parabola whose zeros stand off the
      half-way planes by a distance that was MEASURED here and is held:
      (16 (tau - 1/2)^2 - 3) / (12 M) cells for M rows.
   3. THE FORCE ON A BODY. The force summed over the cut links (Ladd, arXiv
      comp-gas/9306004, Eq. 3.12) against the momentum that crosses a box
      drawn round the body, which is another sum over other links. A body
      with a mirror plane along the stream feels no lift. The short way an
      interior cell takes gives the same bits as the general one.
   4. THE CYLINDER BENCHMARK. The DFG "flow around a cylinder" cases 2D-1
      (steady, Re 20) and 2D-2 (periodic, Re 100) as defined and tabulated on
      the FeatFlow pages of TU Dortmund (read in the browser for this work).
      These are MEASURED differences, not agreement: the cylinder here is a
      stair of whole cells, and the check fails if a difference moves. Run
      as it is in npm test, the cylinder is 10 cells across. With --fine it
      is also run 20 cells across (about five minutes more), where the drag
      of 2D-1 was 1.5 % above the reference instead of 4.7 %, and the
      shedding frequency of 2D-2 1.9 % below the page's instead of 3.3 %.
   5. THE EDDY VISCOSITY. The stress the rule reads against the strain
      rate in a channel, and the relaxation time it then sets.
   6. A SECTION ON THE LATTICE. An outline turned into cells; a symmetric
      section at zero angle; a cambered one at an angle; a new angle in a
      running flow.
   7. SMOOTH WALLS. The picture's floor and ceiling turn the air back as a
      mirror would, so no speed is lost along them. A tunnel is run
      against one twice as high holding the same things and their mirror
      images: the two agree to rounding.
   8. THE SMOKE. Particles let out of a rake and carried by the computed
      velocity (midpoint rule, bilinear between cell centres): exact in a
      uniform stream, the rule's own error and no more in a turning field,
      a line broken where it meets a body, pulsed smoke, the cap on a
      line's length.
   9. THE COLOURS. What a colour stands for when the speed, the pressure or
      the vorticity is painted: the ramps, their scales, the row order.
      The pressure is counted from the stream where it enters; in a
      computed flow the highest is then at the section's nose, just under
      1, and the lowest on the upper side behind it.
  10. THE WORKER. The run loop as the page drives it: one field at a time
      and none until the last was taken; a flow that breaks down is begun
      again and says so; the worker file gets back to the event queue by
      a message to itself after every slice, and sets no timer.
  11. THE TUNNEL AND ITS TAB. The lattice each choice gets; the section as
      drawn against the cells the solver is given; the smoke's picture, put
      on its pixels by hand (what a pixel holds for a level, a sloping and
      a steep piece of line and at the picture's edge; fainter where a line
      is pulled out, stronger where it bunches; strength to opacity; the
      canvas it is kept on, written only when the smoke has moved); the
      plates laid over the picture (inside the test section, over none of
      its words) and the picture's line under it; the words on the picture
      (its Reynolds number beside the wing's, and no force); the cylinder
      figures the page quotes against those measured in section 4; the
      hardest picture offered, run as the page runs it; how long the
      pressure picture stays unsettled after a start (MEASURED: the page's
      note quotes it); the tab as rendered; the tab's place in the
      registry.

   Run:  node validation/flow-lbm.mjs [--fine]
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { CX, CY, WEIGHT, OPPOSITE, BODY, WALL, FLUID, tauFor, equilibrium, eastPressure, createD2Q9 } from "../src/engine/flow-lbm/d2q9.js";
import { rasterOutline, outlineArea } from "../src/engine/flow-lbm/raster.js";
import { nacaPoints } from "../src/engine/section-flow/geometry.js";
import { velocityAt, createSmoke, SMOKE_START } from "../src/engine/flow-lbm/smoke.js";
import { SPEED_RAMP, SIGNED_RAMP, SOLID_COLOUR, SPEED_TOP, SUCTION_TOP, VORTICITY_TOP, rampInto, speedLevel, pressureCoefficient, streamDensity, pressureLevel, vorticityAt, vorticityLevel, paintField, FIELD_LEGEND, rampCss } from "../src/engine/flow-lbm/picture.js";
import { createSession, SLICE_MS } from "../src/engine/flow-lbm/session.js";
import { GRIDS, PICTURE_REYNOLDS, ANGLES, NOZZLES, DEFAULTS, STREAM, EDDY, CHORDS_HIGH, CYLINDER_CHECK, tunnelPlan, bodyMask, clampAngle, pictureBanner, reynoldsGap, reynoldsWords } from "../src/lib/wind-tunnel.js";
import { stageGeometry, toCanvas, toLattice, sectionPath, drawTunnel, drawTurntable, smokeLayer, drawSmoke, drawVectors, drawSection, TEST_SECTION_SHARE, TEST_SECTION_HEIGHT, STAGE_INSET } from "../src/panels/wind-tunnel-draw.js";
import { SMOKE_JOIN, SMOKE_DENSEST, SMOKE_FADE, SMOKE_SPREAD, SMOKE_GAIN, SMOKE_INK, SMOKE_WIDEST, smokePictureSize, createSmokePicture, depositSmoke, smokeInk, smokeOpacity } from "../src/engine/flow-lbm/smoke-picture.js";
import { TABS, TAB_GROUPS } from "../src/lib/tabs.js";
import { TAB } from "../src/lib/tabvisibility.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const e2 = (v) => v.toExponential(2);
const pct = (v) => `${v >= 0 ? "+" : ""}${(100 * v).toFixed(2)} %`;
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const FINE = process.argv.includes("--fine");
const T0 = performance.now();
const lap = (what) => { if (process.env.GATE_TIMES) console.log(`          [${what}: ${((performance.now() - T0) / 1000).toFixed(1)} s]`); };

/* ── 1. The lattice ─────────────────────────────────────────────────── */
console.log("\n1. THE LATTICE — velocities, weights, the equilibrium's moments, viscosity, the east pressure condition");
{
  const sum = (f) => { let s = 0; for (let i = 0; i < 9; i++) s += f(i); return s; };
  const m = [sum((i) => WEIGHT[i]) - 1, sum((i) => WEIGHT[i] * CX[i]), sum((i) => WEIGHT[i] * CY[i]), sum((i) => WEIGHT[i] * CX[i] * CX[i]) - 1 / 3,
    sum((i) => WEIGHT[i] * CY[i] * CY[i]) - 1 / 3, sum((i) => WEIGHT[i] * CX[i] * CY[i]), sum((i) => WEIGHT[i] * CX[i] ** 4) - 1 / 3,
    sum((i) => WEIGHT[i] * CY[i] ** 4) - 1 / 3, sum((i) => WEIGHT[i] * CX[i] * CX[i] * CY[i] * CY[i]) - 1 / 9];
  const worst = Math.max(...m.map(Math.abs));
  check("the weights sum to 1; first moments 0; second moments 1/3 on the diagonal; fourth moments 1/3, 1/3 and 1/9", worst < 1e-15, `worst ${e2(worst)}`);
  let back = true, distinct = new Set();
  for (let i = 0; i < 9; i++) { back = back && CX[OPPOSITE[i]] === -CX[i] && CY[OPPOSITE[i]] === -CY[i]; distinct.add(`${CX[i]},${CY[i]}`); }
  check("nine different velocities, numbered as Zou & He number them, each with its opposite", back && distinct.size === 9
    && [CX[1], CY[1], CX[2], CY[2], CX[5], CY[5], CX[6], CY[6], CX[7], CY[7], CX[8], CY[8]].join() === "1,0,0,1,1,1,-1,1,-1,-1,1,-1");

  let w = 0;
  const f = new Float64Array(9);
  for (let k = 0; k < 200; k++) {
    const r = 0.9 + 0.2 * rnd(), u = 0.3 * (rnd() - 0.5), v = 0.3 * (rnd() - 0.5);
    equilibrium(r, u, v, f);
    w = Math.max(w, Math.abs(sum((i) => f[i]) - r), Math.abs(sum((i) => f[i] * CX[i]) - u), Math.abs(sum((i) => f[i] * CY[i]) - v),
      Math.abs(sum((i) => f[i] * CX[i] * CX[i]) - (r / 3 + u * u)), Math.abs(sum((i) => f[i] * CY[i] * CY[i]) - (r / 3 + v * v)), Math.abs(sum((i) => f[i] * CX[i] * CY[i]) - u * v));
  }
  check("equilibrium (Zou & He Eq. 10): density rho, momentum v, momentum flux rho/3 + v v (200 states)", w < 1e-15, `worst ${e2(w)}`);
  {
    const tau = tauFor(0.05, 20, 100);
    check("tauFor: nu = (2 tau - 1)/6 is U L / Re", Math.abs((2 * tau - 1) / 6 - 0.05 * 20 / 100) < 1e-17 && tau === 0.53, `tau ${tau}`);
  }
  let wp = 0, wz = 0;
  for (let k = 0; k < 200; k++) {
    const p = Float64Array.from(equilibrium(0.9 + 0.2 * rnd(), 0.1 * (rnd() - 0.5), 0.1 * (rnd() - 0.5), new Float64Array(9)), (v) => v * (1 + 0.05 * (rnd() - 0.5)));
    p[3] = p[6] = p[7] = NaN;
    const r0 = 0.95 + 0.1 * rnd(), ue = eastPressure(p, r0);
    wp = Math.max(wp, Math.abs(sum((i) => p[i]) - r0), Math.abs(sum((i) => p[i] * CX[i]) - ue), Math.abs(sum((i) => p[i] * CY[i])));
    // Zou & He's closure: the part off equilibrium is turned back along the normal (their Eq. 21, facing east)
    equilibrium(r0, ue, 0, f);
    wz = Math.max(wz, Math.abs((p[3] - f[3]) - (p[1] - f[1])));
  }
  check("east pressure condition: the density asked for, no cross flow, and the speed it returns (200 states)", wp < 1e-15, `worst ${e2(wp)}`);
  check("east pressure condition: the part off equilibrium is turned back along the normal (Zou & He's closure)", wz < 1e-15, `worst ${e2(wz)}`);
}

/* ── 2. An empty tunnel and a channel ───────────────────────────────── */
console.log("\n2. AN EMPTY TUNNEL AND A CHANNEL — a uniform stream stays uniform; where the walls stand");
const departure = (L, U) => { let w = 0; for (let n = 0; n < L.N; n++) { const d = Math.max(Math.abs(L.ux[n] - U), Math.abs(L.uy[n]), Math.abs(L.rho[n] - 1)); if (!(d <= w)) w = d; } return w; };
{
  const cases = [["tau 0.52, sponge, pressure outlet", { tau: 0.52, outlet: "pressure", sponge: 20 }], ["tau 0.505, sponge, eddy viscosity 0.02", { tau: 0.505, outlet: "pressure", sponge: 30, smagorinsky: 0.02 }],
    ["tau 0.52, carried outlet", { tau: 0.52, outlet: "carry" }]];
  for (const [label, o] of cases) {
    const L = createD2Q9({ nx: 160, ny: 60, sides: "open", farSpeed: 0.08, spongeTau: 1, ...o }); L.reset();
    for (let k = 0; k < 2000; k++) L.step();
    const w = departure(L, 0.08);
    check(`open tunnel with nothing in it, 2,000 steps (${label}): still the far stream everywhere`, w < 1e-12, `worst departure in speed or density ${e2(w)}`);
  }
}
/* A channel M rows high and len M long between half-way walls, parabola in at the west, density 1 at the east.
   Returns the fit u = a q + s over the mid-length column, q = y (M - y) measured from the lower half-way plane.
   (The ends are felt for several heights: at 2.5 M from them the fitted s was still off by a few parts in 10^4.) */
const channel = (M, tau, steps, len = 8, extra = {}) => {
  const nx = len * M, ny = M + 2, U = 0.04;
  const L = createD2Q9({ nx, ny, tau, sides: "walls", outlet: "pressure", farSpeed: U, ...extra });
  L.setInlet((j) => { const y = j - 0.5; return y <= 0 || y >= M ? 0 : 4 * U * y * (M - y) / (M * M); });
  L.reset();
  for (let k = 0; k < steps; k++) L.step();
  const x = nx >> 1; let sq = 0, sq2 = 0, su = 0, squ = 0;
  for (let y = 1; y <= M; y++) { const q = (y - 0.5) * (M - (y - 0.5)), u = L.ux[y * nx + x]; sq += q; sq2 += q * q; su += u; squ += q * u; }
  const a = (M * squ - sq * su) / (M * sq2 - sq * sq), s = (su - a * sq) / M, uc = a * M * M / 4;
  let res = 0, cross = 0, along = 0;
  for (let y = 1; y <= M; y++) {
    const n = y * nx + x, q = (y - 0.5) * (M - (y - 0.5));
    res = Math.max(res, Math.abs(L.ux[n] - a * q - s)); cross = Math.max(cross, Math.abs(L.uy[n])); along = Math.max(along, Math.abs(L.ux[n] - L.ux[n + M]));
  }
  let east = 0; for (let y = 1; y <= M; y++) { const n = y * nx + nx - 1; east = Math.max(east, Math.abs(L.rho[n] - 1), Math.abs(L.uy[n])); }
  const slope = (L.rho[(M >> 1) * nx + x - M] - L.rho[(M >> 1) * nx + x + M]) / (2 * M);      // about mid-length
  let through = 0; for (let y = 1; y <= M; y++) through += L.ux[y * nx + x];
  return { L, M, nx, U, a, s, uc, res, cross, along, east, slope, through };
};
const CHANNEL = {};
{
  const law = (M, tau) => (16 * (tau - 0.5) ** 2 - 3) / (3 * M * M);
  const exactTau = 0.5 + Math.sqrt(3) / 4;
  let worst = 0, line = "";
  for (const [M, tau, steps, len] of [[8, 0.6, 30000, 12], [16, 0.8, 40000, 8], [12, 1.5, 20000, 12]]) {
    const c = channel(M, tau, steps, len), d = c.s / c.uc - law(M, tau);
    if (!CHANNEL.first) CHANNEL.first = c;
    worst = Math.max(worst, Math.abs(d) / Math.abs(law(M, tau)), c.res / c.uc);
    line += `${line ? "; " : ""}M ${M} tau ${tau}: ${(c.s / c.uc).toExponential(5)} against ${law(M, tau).toExponential(5)}`;
  }
  check("channel: the speed left at the half-way planes, over the centre speed, is (16 (tau - 1/2)^2 - 3)/(3 M^2) (measured law, three cases)", worst < 1e-4, `${line}\n          worst relative difference or residual off the fitted parabola ${e2(worst)}`);
  const c = channel(16, exactTau, 40000);
  CHANNEL.exact = c;
  check("channel at tau = 1/2 + sqrt(3)/4: the parabola's zeros are on the half-way planes", Math.abs(c.s / c.uc) < 1e-6 && c.res / c.uc < 1e-6,
    `speed left at the planes ${e2(c.s / c.uc)} of the centre speed; off the fitted parabola ${e2(c.res / c.uc)}`);
  check("channel: no cross flow, the same profile one channel height downstream", c.cross / c.uc < 1e-6 && c.along / c.uc < 1e-5, `cross flow ${e2(c.cross / c.uc)}, change along ${e2(c.along / c.uc)} of the centre speed`);
  check("channel: the east column holds density 1 with no cross flow", c.east < 1e-12, `worst ${e2(c.east)}`);
  /* The inlet adds 2/3 of the stream's speed at the row and 1/6 at each half row beside it: Simpson's rule, exact for
     a parabola. What crosses between two columns is conserved exactly; the sum of a column's own speeds is that
     only where the flow no longer changes along the channel, which the first case (12 heights long) reaches. */
  const f = CHANNEL.first, simpson = 2 * f.U * f.M / 3;
  check("channel: what flows through a column far from both ends is the inlet parabola's own integral, 2/3 U M", Math.abs(f.through / simpson - 1) < 1e-9, `${f.through.toFixed(13)} against ${simpson.toFixed(13)} (${e2(f.through / simpson - 1)})`);
  // Poiseuille: dp/dx = 8 nu u_c / H^2 with p = rho/3, H the distance between the parabola's zeros
  const nu = (exactTau - 0.5) / 3, want = 3 * 8 * nu * c.uc / (16 * 16);
  check("channel: the density falls along it as 8 nu u_c / (H^2 cs^2)", Math.abs(c.slope / want - 1) < 1e-4, `${c.slope.toExponential(6)} per cell against ${want.toExponential(6)} (${pct(c.slope / want - 1)})`);
}

lap("section before this one done");
/* ── 3. The force on a body ─────────────────────────────────────────── */
console.log("\n3. THE FORCE ON A BODY — cut links against a momentum box; a mirror plane; the short way against the general one");
/* The DFG channel on the lattice, N cells to the cylinder's diameter: 22 N columns from the inlet plane, 4.1 N rows
   between the walls, the cylinder's centre 2 N from the inlet plane and 2 N above the lower wall (its 0.2 m and 0.2 m),
   on a corner shared by four cells. um is the mean inflow speed in cells per step. */
const dfg = (N, um, Re, extra = {}) => {
  const M = Math.round(4.1 * N), nx = 22 * N, ny = M + 2;
  const L = createD2Q9({ nx, ny, tau: tauFor(um, N, Re), sides: "walls", outlet: "pressure", farSpeed: um, sponge: 2 * N, spongeTau: 1, ...extra });
  const profile = (j, s) => { const y = j - 0.5; return y <= 0 || y >= M ? 0 : s * 6 * um * y * (M - y) / (M * M); };
  let cells = 0;
  for (let j = 1; j <= M; j++) for (let x = 0; x < nx; x++) if ((x + 0.5 - 2 * N) ** 2 + (j - 0.5 - 2 * N) ** 2 < N * N / 4) { L.solid[j * nx + x] = BODY; cells++; }
  L.setInlet((j) => profile(j, 0));
  L.reset();
  const ramp = Math.round(10 * N / um);     // the stream is brought up from rest over ten diameter-passing times
  const step = () => { const s = L.steps; if (s <= ramp && s % 10 === 0) { const f = 0.5 * (1 - Math.cos(Math.PI * s / ramp)); L.setInlet((j) => profile(j, f)); } L.step(); };
  const k = 2 / (um * um * N);
  // pressure on the cylinder's front and back points, which lie half a cell past the last flow column and between
  // rows 2N and 2N + 1: carried there along a straight line through the two nearest flow columns
  const col = (x) => (L.rho[(2 * N) * nx + x] + L.rho[(2 * N + 1) * nx + x]) / 6;
  const pdiff = (uPhys) => ((1.5 * col(1.5 * N - 1) - 0.5 * col(1.5 * N - 2)) - (1.5 * col(2.5 * N) - 0.5 * col(2.5 * N + 1))) * (uPhys / um) ** 2;
  return { L, N, M, nx, ny, um, cells, ramp, step, k, pdiff };
};
const settle = (d, tol, most) => { let prev = 0; for (;;) { for (let i = 0; i < 2000; i++) d.step(); const f = d.L.forceX; if ((d.L.steps > 2 * d.ramp && Math.abs(f - prev) < tol * Math.abs(f)) || d.L.steps >= most) return; prev = f; } };
const steady10 = dfg(10, 0.1, 20);
settle(steady10, 1e-13, 200000);
{
  const { L, nx } = steady10;
  let worst = 0, line = "";
  for (const [x0, x1, y0, y1] of [[12, 27, 12, 29], [8, 40, 5, 37], [3, 120, 2, 40]]) {
    let bx = 0, by = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x > x0 && x < x1 && y > y0 && y < y1) continue;
      const f = L.populations(y * nx + x);
      for (let i = 1; i < 9; i++) {
        const xx = x + CX[i], yy = y + CY[i];
        if (xx >= x0 && xx <= x1 && yy >= y0 && yy <= y1) continue;
        const g = L.populations(yy * nx + xx)[OPPOSITE[i]];      // what comes in along the same link
        bx -= (f[i] + g) * CX[i]; by -= (f[i] + g) * CY[i];
      }
    }
    worst = Math.max(worst, Math.abs(bx - L.forceX) / L.forceX, Math.abs(by - L.forceY) / L.forceX);
    line += `${line ? "; " : ""}box ${x1 - x0 + 1} x ${y1 - y0 + 1}: ${bx.toExponential(9)}, ${by.toExponential(6)}`;
  }
  check("steady flow past the cylinder: the force from the cut links is the momentum crossing a box round it (three boxes)", worst < 1e-10,
    `cut links ${L.forceX.toExponential(9)}, ${L.forceY.toExponential(6)}; ${line}\n          worst difference ${e2(worst)} of the drag, after ${L.steps} steps`);
}
{
  // a cylinder on the centre line of an open tunnel: the lattice, the body and the stream are mirror images in that line
  const nx = 160, ny = 64, L = createD2Q9({ nx, ny, tau: 0.56, sides: "open", outlet: "pressure", farSpeed: 0.08, sponge: 24, spongeTau: 1 });
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if ((x - 40) ** 2 + (y - 31.5) ** 2 < 36) L.solid[y * nx + x] = BODY;
  L.reset();
  let lift = 0; for (let k = 0; k < 3000; k++) { L.step(); lift = Math.max(lift, Math.abs(L.forceY)); }
  check("a cylinder on the centre line of an open tunnel: no lift at any of 3,000 steps, and a drag", lift < 1e-12 * L.forceX && L.forceX > 0, `largest lift ${e2(lift)}, drag ${L.forceX.toExponential(4)}`);
}
{
  const same = (a, b) => { let d = 0; for (let n = 0; n < a.length; n++) if (!Object.is(a[n], b[n])) d++; return d; };
  const pts = nacaPoints("2412");
  const run = (plain) => {
    const nx = 240, ny = 96, L = createD2Q9({ nx, ny, tau: tauFor(0.1, 40, 1500), sides: "open", outlet: "pressure", farSpeed: 0.1, smagorinsky: 0.01, sponge: 40, spongeTau: 1, plain });
    rasterOutline({ x: pts.x, z: pts.z, chordCells: 40, angleDeg: 9, pivotX: 70, pivotY: 47.5, nx, ny, solid: L.solid });
    L.reset(); for (let k = 0; k < 1500; k++) L.step();
    return L;
  };
  const a = run(false), b = run(true), d = same(a.rho, b.rho) + same(a.ux, b.ux) + same(a.uy, b.uy);
  check("the short way for interior cells gives the same bits as the general one (a section at 9 deg, eddy viscosity on, 1,500 steps)",
    d === 0 && Object.is(a.forceX, b.forceX) && Object.is(a.forceY, b.forceY) && a.forceY > 0, `values that differ: ${d}; force ${a.forceX}, ${a.forceY}`);
}

lap("section before this one done");
/* ── 4. The cylinder benchmark ──────────────────────────────────────── */
console.log("\n4. THE CYLINDER BENCHMARK — DFG 2D-1 and 2D-2 (FeatFlow pages, TU Dortmund): measured differences on a stair cylinder");
const REF1 = { cD: 5.57953523384, cL: 0.010618948146, pdiff: 0.11752016697 };          // 2D-1, the page's reference values
const REF2 = { cDmax: 3.2200, cDmin: 3.1569, cLmax: 0.9859, cLmin: -1.0206, St: 0.30188 };   // 2D-2, the page's finest row (level 6, time step 1/200)
const BENCH = {};
{
  const d = steady10, r = { cD: d.k * d.L.forceX, cL: d.k * d.L.forceY, pdiff: d.pdiff(0.2) };
  BENCH.s10 = r;
  console.log(`          2D-1, 10 cells to the diameter (${d.cells} cells, tau ${d.L.tau}): C_D ${r.cD.toFixed(5)} (${pct(r.cD / REF1.cD - 1)}), C_L ${r.cL.toFixed(6)} (${pct(r.cL / REF1.cL - 1)}), pressure difference ${r.pdiff.toFixed(6)} (${pct(r.pdiff / REF1.pdiff - 1)})`);
}

const within = (v, lo, hi) => v > lo && v < hi;
{
  const a = BENCH.s10, eD10 = a.cD / REF1.cD - 1, eL10 = a.cL / REF1.cL - 1, eP10 = a.pdiff / REF1.pdiff - 1;
  BENCH.err = { steadyDrag: eD10, steadyPressure: eP10 };               // what the app's page quotes: held to these in section 11
  check("2D-1 drag at 10 cells to the diameter: 4.7 % above the reference (held between 3.7 % and 5.7 %)", within(eD10, 0.037, 0.057), `${pct(eD10)} of ${REF1.cD}`);
  check("2D-1 lift (a hundredth of the drag) at 10 cells: the reference's sign, 49 % high (held between 40 % and 58 %)", within(eL10, 0.40, 0.58), `${pct(eL10)} of ${REF1.cL}`);
  check("2D-1 pressure difference across the cylinder at 10 cells: 0.9 % below the reference (held between 2.4 % below and 0.6 % above)", within(eP10, -0.024, 0.006), `${pct(eP10)} of ${REF1.pdiff}`);
  if (FINE) {
    const d = dfg(20, 0.1, 20);
    settle(d, 1e-5, 200000);
    const r = { cD: d.k * d.L.forceX, cL: d.k * d.L.forceY, pdiff: d.pdiff(0.2) };
    console.log(`          2D-1, 20 cells to the diameter (${d.cells} cells, tau ${d.L.tau}, ${d.L.steps} steps): C_D ${r.cD.toFixed(5)} (${pct(r.cD / REF1.cD - 1)}), C_L ${r.cL.toFixed(6)} (${pct(r.cL / REF1.cL - 1)}), pressure difference ${r.pdiff.toFixed(6)} (${pct(r.pdiff / REF1.pdiff - 1)})`);
    const eD20 = r.cD / REF1.cD - 1, eL20 = r.cL / REF1.cL - 1, eP20 = r.pdiff / REF1.pdiff - 1;
    check("--fine: 2D-1 at 20 cells: drag 1.5 % above the reference, under half the distance at 10 cells; lift 9 % high; pressure difference within 2.1 %",
      within(eD20, 0.005, 0.025) && eD20 < 0.5 * eD10 && within(eL20, 0.0, 0.18) && within(eP20, -0.009, 0.021), `drag ${pct(eD20)} (ratio to 10 cells ${(eD20 / eD10).toFixed(3)}), lift ${pct(eL20)}, pressure difference ${pct(eP20)}`);
  }
}
/* 2D-2: `seconds` benchmark seconds, the last five recorded. One benchmark second is the time the mean stream takes to
   pass ten diameters: 10 N / um steps. A cycle runs from one minimum of the lift to the next (the page's rule). */
const shedding = (N, um, seconds) => {
  const d = dfg(N, um, 100), perSecond = 10 * d.N / d.um, total = seconds * perSecond, from = (seconds - 5) * perSecond;
  const cl = [], cd = [];
  let healthy = true;
  for (let s = 0; s < total; s++) { d.step(); if (s >= from) { cd.push(d.k * d.L.forceX); cl.push(d.k * d.L.forceY); } if (s % 5000 === 0 && !d.L.healthy()) { healthy = false; break; } }
  const mins = []; for (let i = 1; i < cl.length - 1; i++) if (cl[i] < cl[i - 1] && cl[i] <= cl[i + 1] && cl[i] < 0) mins.push(i);
  const cyc = [];
  for (let m = 0; m + 1 < mins.length; m++) {
    const a = mins[m], b = mins[m + 1]; let cDmax = -1e9, cDmin = 1e9, cLmax = -1e9, cLmin = 1e9;
    for (let i = a; i < b; i++) { cDmax = Math.max(cDmax, cd[i]); cDmin = Math.min(cDmin, cd[i]); cLmax = Math.max(cLmax, cl[i]); cLmin = Math.min(cLmin, cl[i]); }
    cyc.push({ period: (b - a) / perSecond, cDmax, cDmin, cLmax, cLmin });
  }
  const last = cyc[cyc.length - 1] ?? {}, first = cyc[0] ?? {}, St = 0.1 / last.period;
  console.log(`          2D-2, ${N} cells to the diameter (tau ${d.L.tau}, ${d.L.steps} steps, ${cyc.length} cycles in the last five seconds): Strouhal number ${St.toFixed(4)} (${pct(St / REF2.St - 1)}),`
    + ` C_D ${last.cDmin?.toFixed(4)} to ${last.cDmax?.toFixed(4)} (page ${REF2.cDmin} to ${REF2.cDmax}), C_L ${last.cLmin?.toFixed(4)} to ${last.cLmax?.toFixed(4)} (page ${REF2.cLmin} to ${REF2.cLmax})`);
  const repeats = healthy && cyc.length >= 10 && Math.abs(last.cLmax - first.cLmax) < 1e-3 && Math.abs(last.cDmax - first.cDmax) < 1e-3 && Math.abs(last.period - first.period) <= 1.5 / perSecond;
  return { d, cyc, last, first, St, repeats, swing: (last.cLmax - last.cLmin) / (REF2.cLmax - REF2.cLmin) - 1, peak: last.cDmax / REF2.cDmax - 1, tone: St / REF2.St - 1 };
};
{
  const r = shedding(10, 0.05, 20);
  Object.assign(BENCH.err, { strouhal: r.tone, dragPeak: r.peak, liftSwing: r.swing });
  check("2D-2 at 10 cells stays whole at tau 0.515 and settles into a cycle that repeats", r.repeats,
    `${r.cyc.length} cycles; first to last: lift peak ${e2(r.last.cLmax - r.first.cLmax)}, drag peak ${e2(r.last.cDmax - r.first.cDmax)}, period ${e2(r.last.period - r.first.period)} s`);
  check("2D-2 shedding frequency at 10 cells: 3.3 % below the page's finest row (held between 1.8 % and 4.8 % below)", within(r.tone, -0.048, -0.018), `Strouhal number ${r.St.toFixed(5)} against ${REF2.St}`);
  check("2D-2 drag peak at 10 cells: 7.8 % above the page's (held between 6.3 % and 9.3 %)", within(r.peak, 0.063, 0.093), `${r.last.cDmax.toFixed(5)} against ${REF2.cDmax} (${pct(r.peak)})`);
  check("2D-2 lift swing at 10 cells: 12.4 % smaller than the page's (held between 9.4 % and 15.4 %)", within(r.swing, -0.154, -0.094),
    `${(r.last.cLmax - r.last.cLmin).toFixed(5)} against ${(REF2.cLmax - REF2.cLmin).toFixed(4)} (${pct(r.swing)})`);
  if (FINE) {
    const f = shedding(20, 0.05, 30);
    check("--fine: 2D-2 at 20 cells: a cycle that repeats; frequency 1.9 % below the page's, drag peak 4.5 % above, lift swing 6.9 % larger (each held to 1.5 points either side)",
      f.repeats && within(f.tone, -0.034, -0.004) && within(f.peak, 0.030, 0.060) && within(f.swing, 0.054, 0.084) && Math.abs(f.tone) < Math.abs(r.tone) && f.peak < r.peak,
      `Strouhal number ${f.St.toFixed(5)} (${pct(f.tone)}), drag peak ${f.last.cDmax.toFixed(5)} (${pct(f.peak)}), lift swing ${pct(f.swing)}`);
  } else {
    console.log("          Not run here: both cases with the cylinder 20 cells across (add --fine).");
  }
}

/* ── 5. The eddy viscosity ──────────────────────────────────────────── */
console.log("\n5. THE EDDY VISCOSITY — the stress the rule reads, and the viscosity it adds");
{
  // In the channel the only strain is du/dy, and the populations between steps hold (1 - 1/tau) of what the collision saw.
  const { L, M, nx } = CHANNEL.exact, tau = L.tau, x = nx >> 1, feq = new Float64Array(9);
  let w1 = 0, w2 = 0;
  for (let j = 2; j < M; j++) {
    if (j === M / 2 || j === M / 2 + 1) continue;                   // next to the centre line the strain passes through zero
    const n = j * nx + x, f = L.populations(n); equilibrium(L.rho[n], L.ux[n], L.uy[n], feq);
    let pxy = 0, pxx = 0, pyy = 0; for (let i = 0; i < 9; i++) { const d = (f[i] - feq[i]) / (1 - 1 / tau); pxy += CX[i] * CY[i] * d; pxx += CX[i] * CX[i] * d; pyy += CY[i] * CY[i] * d; }
    const dudy = (L.ux[n + nx] - L.ux[n - nx]) / 2;                  // exact for a parabola
    w1 = Math.max(w1, Math.abs(pxy / (-(tau / 3) * dudy) - 1));
    w2 = Math.max(w2, Math.abs(Math.sqrt(pxx * pxx + pyy * pyy + 2 * pxy * pxy) / (Math.SQRT2 * (tau / 3) * Math.abs(dudy)) - 1));
  }
  check("the stress off equilibrium in a channel is -(tau/3) du/dy; its size sqrt(P:P) is (sqrt 2 tau/3) |du/dy| but for the diagonal's second-order part",
    w1 < 1e-6 && w2 < 5e-4, `worst relative difference ${e2(w1)} and ${e2(w2)} over ${M - 4} rows`);
}
{
  /* With nu_t = C |du/dy| the channel's shear stress is still G (h - y), h the half height and G the pressure gradient,
     so (nu + C u') u' = G (h - y) and u' = [-nu + sqrt(nu^2 + 4 C G (h - y))] / (2 C), which integrates in closed
     form. The solver's profile between rows two apart is held to that integral, with G read from its own density.
     This rule adds most viscosity at the walls, where the shear is, and none on the centre line, so the profile is
     more pointed than the laminar one, not flatter. On the centre line |du/dy| has a corner and the lattice is
     less exact there (0.7 % in the row beside it at 16 rows, 0.4 % at 24): the four rows nearer the wall are held. */
  const M = 16, C = 2, tau = 0.6, nu = (tau - 0.5) / 3, c = channel(M, tau, 30000, 8, { smagorinsky: C }), lam = channel(M, tau, 30000, 8);
  const { L, nx } = c, x = nx >> 1, G = c.slope / 3, h = M / 2;
  const F = (y) => (-nu * y - (nu * nu + 4 * C * G * (h - y)) ** 1.5 / (6 * C * G)) / (2 * C);      // the integral of u' up to y
  let worst = 0, laminar = 0;
  for (let j = 2; j <= 5; j++) {
    const got = L.ux[(j + 1) * nx + x] - L.ux[(j - 1) * nx + x], want = F(j + 0.5) - F(j - 1.5);
    worst = Math.max(worst, Math.abs(got / want - 1));
    laminar = Math.max(laminar, Math.abs(got / (2 * G * (h - (j - 0.5)) / nu) - 1));      // what plain viscosity would give for the same G
  }
  const peak = L.ux[(M / 2) * nx + x] / lam.L.ux[(M / 2) * nx + x];
  check("a channel with the eddy viscosity on (C 2): the profile is the closed-form one for nu + C |du/dy| (within 0.3 %; plain viscosity is 20 % or more off)",
    worst < 3e-3 && laminar > 0.2 && peak > 1.02 && peak < 1.04 && Math.abs(c.through / lam.through - 1) < 1e-9,
    `worst relative difference in u(y + 1) - u(y - 1) over rows 2 to 5: ${e2(worst)}; against plain viscosity ${e2(laminar)}; centre speed ${peak.toFixed(4)} of the laminar one for the same flow through`);
}

lap("section before this one done");
/* ── 6. A section on the lattice ────────────────────────────────────── */
console.log("\n6. A SECTION ON THE LATTICE — cells from an outline; a symmetric section; a cambered one; a new angle in a running flow");
{
  const p12 = nacaPoints("0012"), area = outlineArea(p12.x, p12.z);
  const mark = (pts, C, ang, nx, ny, px, py) => { const solid = new Uint8Array(nx * ny); return { solid, ...rasterOutline({ x: pts.x, z: pts.z, chordCells: C, angleDeg: ang, pivotX: px, pivotY: py, nx, ny, solid }) }; };
  const a40 = mark(p12, 40, 0, 160, 80, 40.5, 39.5), a160 = mark(p12, 160, 0, 640, 320, 160.5, 159.5);
  check("NACA 0012 as cells: the area is the outline's within 5 % at 40 cells to the chord and within 0.5 % at 160",
    Math.abs(a40.cells / (area * 1600) - 1) < 0.05 && Math.abs(a160.cells / (area * 25600) - 1) < 0.005,
    `${a40.cells} cells (${pct(a40.cells / (area * 1600) - 1)}) and ${a160.cells} cells (${pct(a160.cells / (area * 25600) - 1)}); outline area ${area.toFixed(5)} chord^2`);
  let odd = 0; for (let j = 0; j < 80; j++) for (let i = 0; i < 160; i++) if (a40.solid[j * 160 + i] !== a40.solid[(79 - j) * 160 + i]) odd++;
  check("NACA 0012 at zero angle is its own mirror image in the cells", odd === 0 && a40.cells > 0, `${odd} cells without a partner`);
  const span40 = a40.lastX - a40.firstX + 1, span160 = a160.lastX - a160.firstX + 1;
  check("what is thinner than a cell is not there: the sharp trailing edge loses the last cells of the chord, fewer as the lattice is refined",
    span40 < 40 && span40 >= 36 && span160 < 160 && span160 >= 156 && (40 - span40) / 40 > (160 - span160) / 160, `${span40} of 40 cells, ${span160} of 160 cells`);
  // nose up for a positive angle with the stream from the west: the rear half sits lower than the front half
  const t = mark(p12, 80, 10, 320, 160, 100.5, 79.5); let fy = 0, fn = 0, ry = 0, rn = 0;
  for (let j = 0; j < 160; j++) for (let i = 0; i < 320; i++) if (t.solid[j * 320 + i]) { if (i < (t.firstX + t.lastX) / 2) { fy += j; fn++; } else { ry += j; rn++; } }
  check("a positive angle is nose up (rows count upward, the stream comes from the west)", fy / fn > ry / rn + 3, `front half's mean row ${(fy / fn).toFixed(2)}, rear half's ${(ry / rn).toFixed(2)}`);
}
const section = (digits, angle, Re, steps, each) => {
  const C = 32, nx = 224, ny = 92, pts = nacaPoints(digits);
  const L = createD2Q9({ nx, ny, tau: tauFor(0.1, C, Re), sides: "open", outlet: "pressure", farSpeed: 0.1, smagorinsky: 0.01, sponge: C, spongeTau: 1 });
  const maskAt = (a) => { const m = new Uint8Array(nx * ny); rasterOutline({ x: pts.x, z: pts.z, chordCells: C, angleDeg: a, pivotX: 68, pivotY: 45.5, nx, ny, solid: m }); return m; };
  L.solid.set(maskAt(angle)); L.reset();
  for (let k = 0; k < steps; k++) { L.step(); each?.(L); }
  return { L, maskAt, k: 2 / (0.1 * 0.1 * C), nx, ny };
};
{
  let lift = 0;
  const { L } = section("0012", 0, 1000, 2000, (S) => { lift = Math.max(lift, Math.abs(S.forceY)); });
  check("NACA 0012 at zero angle in the open tunnel: no lift at any of 2,000 steps", lift < 1e-12 * L.forceX && L.forceX > 0 && L.healthy(), `largest lift ${e2(lift)}, drag ${L.forceX.toExponential(4)}`);
}
{
  const run = section("2412", 6, 1000, 6000), { L, k } = run;
  const cl = k * L.forceY, cd = k * L.forceX;
  check("NACA 2412 at 6 deg, Re 1,000, eddy viscosity 0.01: whole after 6,000 steps, lift up and drag downstream", L.healthy() && cl > 0.2 && cd > 0 && cd < cl,
    `lift coefficient ${cl.toFixed(3)}, drag coefficient ${cd.toFixed(3)} (a picture's numbers at Re 1,000 between far boundaries 1.4 chords away: not shown as forces)`);
  // the same body again changes nothing; a new angle keeps the flow and the clock
  {
    const a = section("2412", 6, 1000, 300), b = section("2412", 6, 1000, 300);
    b.L.remask(b.maskAt(6));
    for (let k2 = 0; k2 < 50; k2++) { a.L.step(); b.L.step(); }
    let diff = 0; for (let n = 0; n < a.L.N; n++) if (!Object.is(a.L.ux[n], b.L.ux[n]) || !Object.is(a.L.rho[n], b.L.rho[n])) diff++;
    check("handing the solver the body it already has changes nothing (the next 50 steps are bit for bit the ones it would have taken)", diff === 0 && a.L.steps === 350, `${diff} values differ`);
  }
  const steps = L.steps, m12 = run.maskAt(12); L.remask(m12);
  let wrong = 0, freed = 0;
  for (let n = 0; n < L.N; n++) { if ((L.solid[n] === BODY) !== (m12[n] !== 0)) wrong++; if (!m12[n] && L.solid[n] === FLUID && L.ux[n] === 0 && L.uy[n] === 0 && L.rho[n] === 1) freed++; }
  for (let k2 = 0; k2 < 3000; k2++) L.step();
  check("a new angle in a running flow: the body is the new one, the cells it left start at rest, the flow carries on", wrong === 0 && freed > 0 && L.steps === steps + 3000 && L.healthy() && k * L.forceY > cl,
    `${freed} cells freed; ${L.steps} steps on the clock; lift coefficient at 12 deg ${(k * L.forceY).toFixed(3)}`);
  // back to 6 deg: the cells the body leaves this time were flow once, and must not keep what they held then
  const m6 = run.maskAt(6); L.remask(m6);
  let stale = 0, back = 0;
  for (let n = 0; n < L.N; n++) if (m12[n] && !m6[n]) { back++; const f = L.populations(n); for (let i = 0; i < 9; i++) if (f[i] !== WEIGHT[i]) stale++; }
  check("a cell the body leaves holds fluid at rest, whatever it held before the body came", back > 0 && stale === 0, `${back} cells, ${stale} populations not at rest`);
  L.ux[L.N >> 1] = NaN; const sawNaN = !L.healthy(); L.ux[L.N >> 1] = 0.6; const sawFast = !L.healthy(); L.ux[L.N >> 1] = 0.1;
  check("healthy() says no to a value that is not a number and to a speed past half a cell per step", sawNaN && sawFast && L.healthy());
}
{
  // a wall the caller marks (a floor under the section, say) is not the body: a new body leaves it standing
  const nx = 40, ny = 20, L = createD2Q9({ nx, ny, tau: 0.8, sides: "open" });
  for (let x = 10; x < 30; x++) L.solid[2 * nx + x] = WALL;
  L.solid[10 * nx + 20] = BODY; L.reset();
  const next = new Uint8Array(nx * ny); next[12 * nx + 22] = 1; L.remask(next);
  let walls = 0; for (let x = 10; x < 30; x++) if (L.solid[2 * nx + x] === WALL) walls++;
  check("a new body leaves a wall the caller marked where it is", walls === 20 && L.solid[10 * nx + 20] === FLUID && L.solid[12 * nx + 22] === BODY, `${walls} of 20 wall cells still wall`);
}

lap("section before this one done");
/* ── 7. Smooth walls ────────────────────────────────────────────────── */
console.log("\n7. SMOOTH WALLS — the picture's floor and ceiling are mirrors: nothing crosses them, nothing is slowed along them");
const slipTunnel = (nx, ny, tau, extra = {}) => createD2Q9({ nx, ny, tau, sides: "slip", outlet: "pressure", farSpeed: 0.1, sponge: Math.round(nx / 10), spongeTau: 1, ...extra });
{
  const a = slipTunnel(160, 60, 0.52), b = slipTunnel(160, 60, 0.506, { smagorinsky: 0.01 });
  a.reset(); b.reset();
  let wa = 0, wb = 0;
  for (let s = 0; s < 2000; s++) { a.step(); b.step(); if (s % 100 === 99) { wa = Math.max(wa, departure(a, 0.1)); wb = Math.max(wb, departure(b, 0.1)); } }
  check("between smooth walls a uniform stream stays uniform to rounding over 2,000 steps, with the eddy viscosity and without", wa < 1e-12 && wb < 1e-12, `largest departure ${e2(wa)} without, ${e2(wb)} with`);
}
{
  /* A tunnel 40 rows high with a section nearer its ceiling than its floor and a block standing on the ceiling;
     and a tunnel 80 rows high holding the same things and their mirror images in the ceiling. If the ceiling is a
     mirror, the lower half of the second is the first. */
  const nx = 120, ny = 40, pts = nacaPoints("2412"), tau = tauFor(0.1, 24, 100);
  const mask = new Uint8Array(nx * ny);
  rasterOutline({ x: pts.x, z: pts.z, chordCells: 24, angleDeg: 8, pivotX: 36, pivotY: 24.5, nx, ny, solid: mask, mark: 1 });
  for (let j = ny - 3; j < ny; j++) for (let i = 70; i < 76; i++) mask[j * nx + i] = 1;
  const A = slipTunnel(nx, ny, tau), B = slipTunnel(nx, 2 * ny, tau), F = slipTunnel(nx, ny, tau);
  let cells = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (mask[j * nx + i]) {
    const what = j >= ny - 3 && i >= 70 && i < 76 ? WALL : BODY;         // the block is a wall, so the force counted is the section's alone
    cells++; A.solid[j * nx + i] = what; B.solid[j * nx + i] = what; B.solid[(2 * ny - 1 - j) * nx + i] = what; F.solid[(ny - 1 - j) * nx + i] = what;
  }
  A.reset(); B.reset(); F.reset();
  for (let s = 0; s < 3000; s++) { A.step(); B.step(); F.step(); }
  let dAB = 0, dAF = 0, dBB = 0, cross = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, m = (2 * ny - 1 - j) * nx + i, f = (ny - 1 - j) * nx + i;
    dAB = Math.max(dAB, Math.abs(A.ux[n] - B.ux[n]), Math.abs(A.uy[n] - B.uy[n]), Math.abs(A.rho[n] - B.rho[n]));
    dBB = Math.max(dBB, Math.abs(B.ux[m] - B.ux[n]), Math.abs(B.uy[m] + B.uy[n]), Math.abs(B.rho[m] - B.rho[n]));
    dAF = Math.max(dAF, Math.abs(A.ux[n] - F.ux[f]), Math.abs(A.uy[n] + F.uy[f]), Math.abs(A.rho[n] - F.rho[f]));
    cross = Math.max(cross, Math.abs(A.uy[n]));
  }
  check("the ceiling is a mirror: a tunnel with a section and a block on its ceiling is the lower half of a tunnel twice as high holding them and their mirror images", A.healthy() && cells > 50 && cross > 0.02 && dAB < 1e-11 && dBB < 1e-11,
    `${cells} solid cells, 3,000 steps, cross flow up to ${(cross / 0.1).toFixed(2)} of the stream; largest difference in velocity or density ${e2(dAB)}; the taller tunnel's two halves differ by ${e2(dBB)}`);
  check("the floor does what the ceiling does: the same tunnel turned upside down gives the same flow upside down", dAF < 1e-11, `largest difference ${e2(dAF)}`);
  check("the pair in the taller tunnel feels twice the section's drag and no lift; upside down the section's lift changes sign", Math.abs(A.forceY) > 0.01 && Math.abs(B.forceX - 2 * A.forceX) < 1e-11 && Math.abs(B.forceY) < 1e-11
    && Math.abs(F.forceX - A.forceX) < 1e-11 && Math.abs(F.forceY + A.forceY) < 1e-11, `section: drag ${A.forceX.toFixed(6)}, lift ${A.forceY.toFixed(6)}; pair: drag ${B.forceX.toFixed(6)}, lift ${e2(B.forceY)}`);
}

/* ── 8. The smoke ───────────────────────────────────────────────────── */
console.log("\n8. THE SMOKE — particles carried by the flow: where they start, how they move, where a line breaks");
const fieldOf = (nx, ny, fn, speed = 0.1) => {
  const F = { nx, ny, ux: new Float64Array(nx * ny), uy: new Float64Array(nx * ny), rho: new Float64Array(nx * ny).fill(1), solid: new Uint8Array(nx * ny), speed, chord: 20 };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [u, v] = fn(i + 0.5, j + 0.5); F.ux[j * nx + i] = u; F.uy[j * nx + i] = v; }
  return F;
};
const live = (L) => { const out = []; for (let k = 0; k < L.n; k++) if (!L.dead[k]) out.push([L.x[k], L.y[k]]); return out; };
const COMPUTED = { F: null };      // the flow computed below, which section 9 reads the pressure from
{
  const lin = (x, y) => [0.1 + 0.002 * x - 0.003 * y, -0.05 + 0.004 * x + 0.001 * y], F = fieldOf(40, 30, lin), v = [0, 0];
  let worst = 0, inside = true, sd = 777;
  const r = () => (sd = (sd * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 500; k++) { const x = 0.5 + 39 * r(), y = 0.5 + 29 * r(), w = lin(x, y); inside = velocityAt(F, x, y, v) && inside; worst = Math.max(worst, Math.abs(v[0] - w[0]), Math.abs(v[1] - w[1])); }
  const out = [[0.2, 10], [39.8, 10], [10, 0.3], [10, 29.7]].map(([x, y]) => [velocityAt(F, x, y, v), v[0], v[1]]);
  F.solid[12 * 40 + 20] = 1;
  const inSolid = velocityAt(F, 20.4, 12.6, v), beside = velocityAt(F, 21.4, 12.6, v);
  check("the velocity between cell centres is the straight-line blend of the four round it: exact for a field that varies in a straight line", inside && worst < 1e-15, `500 points, largest error ${e2(worst)}`);
  check("outside the cell centres it answers the far stream and says so; inside a solid cell it says so too", out.every((o) => o[0] === false && o[1] === 0.1 && o[2] === 0) && inSolid === false && beside === true);
}
{
  const S = createSmoke({ nx: 100, ny: 60, speed: 0.1 }), want = Math.floor((98 - SMOKE_START) / 1.3) + 1;
  const heights = S.lines.map((L) => L.y0), even = heights.every((y, k) => Math.abs(y - (3 + 54 * (k + 0.5) / 28)) < 1e-12);
  const straight = S.lines.every((L) => L.n === want && live(L).length === want && live(L).every(([x, y], k) => y === L.y0 && Math.abs(x - (SMOKE_START + (want - 1 - k) * 1.3)) < 1e-12));
  check("the rake: 28 nozzles spread evenly between 3 cells from the floor and 3 from the ceiling, each line filled straight across at the spacing new smoke is let out at, the oldest first", S.lines.length === 28 && even && straight
    && S.count() === 28 * want, `${want} particles a line, heights ${heights[0].toFixed(3)} to ${heights[27].toFixed(3)}`);
  const solid = new Uint8Array(6000); for (let j = 20; j < 40; j++) for (let i = 50; i < 60; i++) solid[j * 100 + i] = 1;
  S.reset(solid);
  const hit = S.lines.filter((L) => L.y0 >= 20 && L.y0 < 40), miss = S.lines.filter((L) => !(L.y0 >= 20 && L.y0 < 40));
  const broken = hit.every((L) => { let d = 0; for (let k = 0; k < L.n; k++) d += L.dead[k]; return d === 1 && live(L).every(([x]) => !(x >= 50 && x < 60)); });
  check("a line that starts through a body is broken there once, with no particle inside it; the other lines are whole", hit.length > 5 && broken && miss.every((L) => L.n === want && live(L).length === want), `${hit.length} lines broken, ${miss.length} whole`);
  S.clear();
  check("clear() empties every line", S.count() === 0 && S.lines.every((L) => L.n === 0));
}
{
  const F = fieldOf(100, 60, () => [0.1, 0]), A = createSmoke({ nx: 100, ny: 60, speed: 0.1 }), B = createSmoke({ nx: 100, ny: 60, speed: 0.1 });
  const before = live(A.lines[5]);
  A.advance(40, F);
  const after = live(A.lines[5]), gone = before.filter(([x]) => x + 4 > 98.5).length, clear = before.every(([x]) => Math.abs(x + 4 - 98.5) > 0.2);
  const moved = before.slice(gone).every(([x, y], k) => Math.abs(after[k][0] - (x + 4)) < 1e-12 && after[k][1] === y);
  let gap = 0; for (let k = 1; k < after.length; k++) gap = Math.max(gap, Math.abs(after[k - 1][0] - after[k][0] - 1.3));
  check("in a uniform stream every particle moves the stream's speed times the steps, those past the end are dropped, and the new ones keep the spacing", clear && gone === 3 && moved && after.length === before.length - gone + 3 && gap < 1e-12,
    `40 steps: ${before.length} particles, ${gone} dropped, ${after.length - (before.length - gone)} let out, spacing off by at most ${e2(gap)}`);
  for (const n of [5, 7, 9, 1, 18]) B.advance(n, F);
  const b = live(B.lines[5]);
  check("moved in five pieces the smoke is where one move of the same steps puts it", b.length === after.length && b.every(([x, y], k) => Math.abs(x - after[k][0]) < 1e-12 && y === after[k][1]) && B.steps === 40 && A.steps === 40);
}
{
  /* A field turning about a point at a fixed rate: the true path is a circle. One midpoint step multiplies the radius
     by sqrt(1 + a^4/4), a being the turn in the step; a step that used the starting velocity alone would multiply it
     by sqrt(1 + a^2). A move of more than 6 steps is taken in equal parts of at most 6. */
  const om = 0.01, F = fieldOf(100, 100, (x, y) => [-om * (y - 50), om * (x - 50)]);
  const radius = (calls, steps) => {
    const S = createSmoke({ nx: 100, ny: 100, speed: 0.1, nozzles: 1 }), L = S.lines[0];
    S.clear(); L.n = 1; L.x[0] = 70; L.y[0] = 50; L.dead[0] = 0;
    for (let c = 0; c < calls; c++) S.advance(steps, F);
    return L.dead[0] ? NaN : Math.hypot(L.x[0] - 50, L.y[0] - 50) / 20;
  };
  const one = radius(40, 6), wantOne = (1 + 0.06 ** 4 / 4) ** 20, euler = (1 + 0.06 ** 2) ** 20;
  const parts = radius(10, 13), wantParts = (1 + (om * 13 / 3) ** 4 / 4) ** 15, whole6 = radius(20, 12);
  check("a particle is moved by the midpoint rule: in a turning field its radius grows by exactly the rule's own factor, a thousand times less than a one-velocity step would add", Math.abs(one / wantOne - 1) < 1e-12 && one - 1 < 1e-3 * (euler - 1),
    `40 moves of 6 steps: radius ${one.toFixed(9)} of the start (rule ${wantOne.toFixed(9)}; a one-velocity step ${euler.toFixed(4)})`);
  check("a move of 13 steps is taken as three equal parts and one of 12 as two sixes", Math.abs(parts / wantParts - 1) < 1e-12 && Math.abs(whole6 / wantOne - 1) < 1e-12, `13 steps: ${parts.toFixed(12)} against ${wantParts.toFixed(12)}`);
}
{
  /* smoke in a flow the solver computed: a section at 10 degrees between smooth walls */
  const nx = 160, ny = 60, pts = nacaPoints("2412"), L = slipTunnel(nx, ny, tauFor(0.1, 30, 200)), mask = new Uint8Array(nx * ny);
  rasterOutline({ x: pts.x, z: pts.z, chordCells: 30, angleDeg: 10, pivotX: 45, pivotY: 29.5, nx, ny, solid: mask, mark: 1 });
  for (let n = 0; n < L.N; n++) if (mask[n]) L.solid[n] = BODY;
  L.reset();
  const S = createSmoke({ nx, ny, speed: 0.1, nozzles: 20 }), F = { nx, ny, ux: L.ux, uy: L.uy, rho: L.rho, solid: mask, speed: 0.1, chord: 30 };
  S.reset(mask);
  let inSolid = 0, outside = 0, doubles = 0, first = 0;
  for (let k = 0; k < 300; k++) {
    for (let s = 0; s < 10; s++) L.step();
    S.advance(10, F);
    for (const Q of S.lines) {
      if (Q.n && Q.dead[0]) first++;
      for (let i = 0; i < Q.n; i++) {
        if (Q.dead[i]) { if (i && Q.dead[i - 1]) doubles++; continue; }
        if (mask[Math.floor(Q.y[i]) * nx + Math.floor(Q.x[i])]) inSolid++;
        if (!(Q.x[i] >= 0 && Q.x[i] <= nx - 1.5 && Q.y[i] >= 0.6 && Q.y[i] <= ny - 0.6)) outside++;
      }
    }
  }
  COMPUTED.F = F; COMPUTED.nose = [45 - 0.25 * 30 * Math.cos(10 * Math.PI / 180), 29.5 + 0.25 * 30 * Math.sin(10 * Math.PI / 180)];
  const breaks = S.lines.map((Q) => { let d = 0; for (let i = 0; i < Q.n; i++) d += Q.dead[i]; return d; });
  const bent = S.lines.map((Q) => Math.max(...live(Q).map(([, y]) => Math.abs(y - Q.y0))));
  const mid = S.lines.findIndex((Q) => Math.abs(Q.y0 - 31) < 2);
  check("in a computed flow no particle is ever drawn inside the section or outside the tunnel, and a line carries one break at a time, never first", L.healthy() && inSolid === 0 && outside === 0 && doubles === 0 && first === 0 && S.count() > 1500,
    `3,000 steps, ${S.count()} particles on 20 lines`);
  check("the lines that meet the section are broken there, and the lines round it are bent by more than a cell while those by the walls are bent least", breaks[mid] >= 1 && bent[mid - 2] > 1 && bent[mid + 2] > 1 && bent[0] < bent[mid - 2] && bent[19] < bent[mid + 2]
    && breaks[0] === 0 && breaks[19] === 0, `breaks per line ${breaks.join(" ")}; furthest from its nozzle's height ${bent.map((v) => v.toFixed(1)).join(" ")} cells`);
}
{
  const F = fieldOf(200, 40, () => [0.1, 0]);
  const run = (pulse) => { const S = createSmoke({ nx: 200, ny: 40, speed: 0.1, nozzles: 1, pulse, pulsePeriod: 50 }); S.clear(); for (let k = 0; k < 40; k++) S.advance(10, F); return S.lines[0]; };
  const P = run(true), U = run(false), stretches = [];
  let cur = 0; for (let k = 0; k < P.n; k++) { if (P.dead[k]) { if (cur) stretches.push(cur); cur = 0; } else cur++; } if (cur) stretches.push(cur);
  const xs = live(P).map((q) => q[0]), gaps = []; for (let k = 1; k < xs.length; k++) gaps.push(xs[k - 1] - xs[k]);
  const wide = gaps.filter((g) => g > 2), tight = gaps.filter((g) => g <= 2);
  check("pulsed smoke: let out for 50 steps and held back for 50, the line is stretches of smoke 5 cells long with 5 cells clear between them; unpulsed it is one line", stretches.length === 4 && stretches.every((c) => c === 3 || c === 4 || c === 5)
    && wide.length === 3 && wide.every((g) => g > 5 && g < 7.7) && tight.every((g) => Math.abs(g - 1.3) < 1e-12) && live(U).length === Math.floor(40 / 1.3) && U.n === live(U).length,
    `400 steps: stretches of ${stretches.join(", ")} particles, clear gaps ${wide.map((g) => g.toFixed(1)).join(", ")} cells; unpulsed ${U.n} particles`);
  /* which half comes first: a start (and Reset flow) begins with smoke, so the first puff leaves the rake at once */
  const Q = createSmoke({ nx: 200, ny: 40, speed: 0.1, nozzles: 1, pulse: true, pulsePeriod: 50 }); Q.clear();
  for (let k = 0; k < 5; k++) Q.advance(10, F); const first = live(Q.lines[0]).length;
  for (let k = 0; k < 5; k++) Q.advance(10, F); const QL = Q.lines[0], second = live(QL).length;
  check("pulsed smoke begins with smoke: it is let out in the first 50 steps after a start and held back in the next 50", first === 3 && second === 3 && QL.n === 4 && QL.dead[3] === 1,
    `${first} particles after 50 steps, ${second} after 100 with a break behind them`);
  const S = createSmoke({ nx: 200, ny: 40, speed: 0.1, nozzles: 1, most: 20 }); S.clear();
  for (let k = 0; k < 60; k++) S.advance(10, F);
  const kept = live(S.lines[0]);
  check("a line keeps at most the number of particles it is given room for, and it is the oldest that go", S.lines[0].n === 20 && kept.length === 20 && kept[0][0] - kept[19][0] < 19 * 1.3 + 1e-9 && kept[19][0] < SMOKE_START + 1.3 + 1e-9, `the line runs from ${kept[19][0].toFixed(2)} to ${kept[0][0].toFixed(2)} cells`);
}

/* ── 9. The colours ─────────────────────────────────────────────────── */
console.log("\n9. THE COLOURS — what a colour stands for when the speed, the pressure or the vorticity is painted");
{
  const at = (stops, t) => { const o = [0, 0, 0]; try { rampInto(stops, t, o, 0); } catch { return [NaN, NaN, NaN]; } return o; };   // a ramp that throws fails its check by name
  const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const stopsHit = [SPEED_RAMP, SIGNED_RAMP].every((R) => R.length === 5 && R.every((c, k) => at(R, k / 4).join() === c.join()) && at(R, -3).join() === R[0].join() && at(R, 7).join() === R[4].join());
  check("a ramp gives its five stops at 0, 1/4, 1/2, 3/4 and 1, and its end colours beyond them", stopsHit && at(SPEED_RAMP, 0.125).join() === [15.5, 33, 49.5].join());
  let rising = true, down = true, up = true;
  for (let k = 1; k <= 100; k++) {
    rising = rising && lum(at(SPEED_RAMP, k / 100)) > lum(at(SPEED_RAMP, (k - 1) / 100));
    if (k <= 50) down = down && lum(at(SIGNED_RAMP, k / 100)) < lum(at(SIGNED_RAMP, (k - 1) / 100)); else up = up && lum(at(SIGNED_RAMP, k / 100)) > lum(at(SIGNED_RAMP, (k - 1) / 100));
  }
  const mid = SIGNED_RAMP[2], lo = SIGNED_RAMP[0], hi = SIGNED_RAMP[4];
  check("speed is one hue growing lighter all the way from the tunnel's own dark: still air is dark, fast air light", rising && SPEED_RAMP.every((c) => c[2] > c[1] && c[1] > c[0]) && SPEED_RAMP[0].join() === SOLID_COLOUR.join(),
    `luminance ${lum(SPEED_RAMP[0]).toFixed(4)} to ${lum(SPEED_RAMP[4]).toFixed(3)}`);
  check("pressure and vorticity run from blue through a dark neutral middle to orange, darkest at zero and lighter all the way to either end", down && up && Math.max(...mid) - Math.min(...mid) <= 6 && lo[2] > lo[0] + 100 && hi[0] > hi[2] + 100,
    `middle rgb(${mid.join(", ")}), luminance ${lum(lo).toFixed(3)}, ${lum(mid).toFixed(4)}, ${lum(hi).toFixed(3)}`);
  const U = 0.1;
  check("the speed's scale: rest at one end, 1.8 times the stream at the other", speedLevel(0, 0, U) === 0 && Math.abs(speedLevel(U, 0, U) - 1 / 1.8) < 1e-15 && Math.abs(speedLevel(0.6 * 1.8 * U, 0.8 * 1.8 * U, U) - 1) < 1e-15 && SPEED_TOP === 1.8);
  check("the pressure's scale: Cp is (p - p of the stream) over the stream's dynamic pressure, 0 in the stream and 1 where the air is brought to rest; zero sits mid-ramp, -2.5 and +1 at its ends",
    pressureCoefficient(1, U) === 0 && Math.abs(pressureCoefficient(1 + 1.5 * U * U, U) - 1) < 1e-13 && Math.abs(pressureCoefficient(1 - 3 * U * U, U) + 2) < 1e-13 && pressureCoefficient(1.02, U, 1.02) === 0
    && Math.abs(pressureCoefficient(1.02 + 1.5 * U * U, U, 1.02) - 1) < 1e-13 && pressureLevel(0) === 0.5 && pressureLevel(1) === 1 && pressureLevel(3) === 1
    && pressureLevel(-2.5) === 0 && pressureLevel(-9) === 0 && pressureLevel(-1.25) === 0.25 && pressureLevel(0.5) === 0.75 && SUCTION_TOP === 2.5);
  const om = 0.002, F = fieldOf(30, 20, (x, y) => [-om * (y - 10), om * (x - 15)]), Sh = fieldOf(30, 20, (x, y) => [0.004 * y, 0]);
  const wRot = vorticityAt(F, 7 * 30 + 9), wSh = vorticityAt(Sh, 7 * 30 + 9), edges = [5, 19 * 30 + 5, 7 * 30, 7 * 30 + 29].every((n) => vorticityAt(F, n) === 0);
  check("vorticity is counted in stream speeds per chord, anticlockwise positive: twice the rate of a turning field, minus the slope of a shear; none is claimed on the lattice's edge", Math.abs(wRot - 2 * om * 20 / 0.1) < 1e-12 && Math.abs(wSh + 0.004 * 20 / 0.1) < 1e-12 && edges,
    `turning at ${om} a step: ${wRot.toFixed(6)}; shear 0.004 a cell: ${wSh.toFixed(6)}`);
  check("the vorticity's scale is a square root either side of zero, reaching its ends at 30", vorticityLevel(0) === 0.5 && vorticityLevel(30) === 1 && vorticityLevel(-30) === 0 && vorticityLevel(99) === 1 && Math.abs(vorticityLevel(7.5) - 0.75) < 1e-15
    && Math.abs(vorticityLevel(-7.5) - 0.25) < 1e-15 && VORTICITY_TOP === 30);
  /* painting: 6 by 4 cells, one solid, each field different in every cell */
  const P = fieldOf(6, 4, (x, y) => [0.02 * x, 0.01 * y]); for (let n = 0; n < 24; n++) P.rho[n] = 1 + 0.001 * (n - 12); P.solid[2 * 6 + 3] = 1; P.chord = 20;
  const img = (kind, G = P) => paintField(kind, G, new Uint8ClampedArray(96)), px = (d, i, j) => [...d.slice(((3 - j) * 6 + i) * 4, ((3 - j) * 6 + i) * 4 + 4)];
  const sp = img("speed"), pr = img("pressure"), vo = img("vorticity");
  const want = (stops, t) => { const o = new Uint8ClampedArray(3); rampInto(stops, t, o, 0); return [...o, 255]; };
  const cell = (i, j) => j * 6 + i;
  const okSpeed = [[0, 0], [5, 3], [1, 2]].every(([i, j]) => px(sp, i, j).join() === want(SPEED_RAMP, speedLevel(P.ux[cell(i, j)], P.uy[cell(i, j)], 0.1)).join());
  const okPress = [[0, 0], [5, 3], [1, 2]].every(([i, j]) => px(pr, i, j).join() === want(SIGNED_RAMP, pressureLevel(pressureCoefficient(P.rho[cell(i, j)], 0.1, streamDensity(P)))).join());
  const okVort = [[1, 1], [4, 2]].every(([i, j]) => px(vo, i, j).join() === want(SIGNED_RAMP, vorticityLevel(vorticityAt(P, cell(i, j)))).join());
  const solidEach = [sp, pr, vo].every((d) => px(d, 3, 2).join() === [...SOLID_COLOUR, 255].join()), opaque = [sp, pr, vo].every((d) => d.every((v, k) => k % 4 !== 3 || v === 255));
  const Q = { ...P, rho: P.rho.map((v) => 2 - v) }, R = { ...P, ux: P.ux.map((v) => v * 0.5) };
  check("a painted cell is its own value's colour, the lattice's bottom row at the bottom of the picture, a solid cell the tunnel's dark, every cell opaque", okSpeed && okPress && okVort && solidEach && opaque && px(sp, 0, 0).join() !== px(sp, 0, 3).join());
  check("each picture reads its own field: the speed does not change with the density, nor the pressure with the velocity", img("speed", Q).join() === sp.join() && img("pressure", Q).join() !== pr.join() && img("pressure", R).join() === pr.join() && img("speed", R).join() !== sp.join());
  /* the stream the pressure is counted from: the first column's flow cells (densities 0.988, 0.994, 1, 1.006 here) */
  const blocked = { ...P, solid: P.solid.slice() }; blocked.solid[6] = 1;
  const walled = { ...P, solid: P.solid.slice() }; for (const n of [0, 6, 12, 18]) walled.solid[n] = 1;
  const raised = { ...P, rho: P.rho.map((v) => v + 0.004) }, prRaised = img("pressure", raised);
  let moved = 0; for (let k = 0; k < 96; k++) moved = Math.max(moved, Math.abs(prRaised[k] - pr[k]));
  check("the pressure is counted from the stream where it enters: the mean density over the first column's flow cells, so the same flow at a higher pressure throughout paints the same picture",
    Math.abs(streamDensity(P) - 0.997) < 1e-15 && Math.abs(streamDensity(blocked) - 0.998) < 1e-15 && streamDensity(walled) === 1 && moved <= 1
    && px(pr, 0, 1).join() !== want(SIGNED_RAMP, pressureLevel(pressureCoefficient(P.rho[cell(0, 1)], 0.1))).join(),
    `the first column's mean ${streamDensity(P).toFixed(6)}; with one of its cells solid ${streamDensity(blocked).toFixed(6)}; every density raised by 0.004 moves no colour by more than ${moved} in 255`);
  {
    /* the flow computed in section 8 (a section at 10 degrees, Reynolds number 200, 10 chords after the start). Where the
       air is brought to rest the coefficient is 1; the cell at the nose has its centre half a cell from the surface and
       reads a little under (0.94 measured). Counted from the outlet's density instead, it reads 1.13 here. */
    const G = COMPUTED.F, far = streamDensity(G);
    let hi = -9, lo = 9, hn = 0, ln = 0;
    for (let n = 0; n < G.nx * G.ny; n++) { if (G.solid[n]) continue; const c = pressureCoefficient(G.rho[n], G.speed, far); if (c > hi) { hi = c; hn = n; } if (c < lo) { lo = c; ln = n; } }
    const at = (n) => [n % G.nx, Math.floor(n / G.nx)], [hx, hy] = at(hn), [lx, ly] = at(ln), [nx0, ny0] = COMPUTED.nose;
    check("in a computed flow the highest pressure is at the section's nose, with a coefficient just under 1, and the lowest is on the upper side just behind it",
      hi > 0.85 && hi < 1.03 && Math.hypot(hx - nx0, hy - ny0) < 2 && lo < -1.2 && lo > -2.2 && lx >= hx && lx - nx0 < 0.2 * 30 && ly > hy,
      `highest Cp ${hi.toFixed(3)} at cell (${hx}, ${hy}), the nose at (${nx0.toFixed(1)}, ${ny0.toFixed(1)}); lowest ${lo.toFixed(3)} at (${lx}, ${ly}); the stream's density ${far.toFixed(6)}, which against the outlet's would add ${pressureCoefficient(far, G.speed).toFixed(3)}`);
  }
  check("the words under each ramp name its two ends, with the numbers the scales use", FIELD_LEGEND.speed.join("|") === "at rest|1.8 × the stream" && FIELD_LEGEND.pressure.join("|") === "suction, Cp −2.5|pressure, Cp +1"
    && FIELD_LEGEND.vorticity.join("|") === "turning clockwise|anticlockwise" && rampCss(SPEED_RAMP).startsWith("linear-gradient(90deg,rgb(11,14,17),rgb(20,52,82),") && rampCss(SIGNED_RAMP).endsWith("rgb(255,110,60))"));
}

lap("section before this one done");
/* ── 10. The worker ─────────────────────────────────────────────────── */
console.log("\n10. THE WORKER — the solver as the page drives it: one field at a time, none until the last was taken");
const count = (a, v) => { let c = 0; for (let n = 0; n < a.length; n++) if (a[n] === v) c++; return c; };
{
  const sent = [], pts = nacaPoints("2412"), plan = tunnelPlan({ grid: "fast", reynolds: 1000 }), body = bodyMask(plan, pts, 6);
  let clock = 0, poke = null;
  const S = createSession({ post: (m, transfer) => sent.push({ m, transfer }), now: () => { clock += 5; if (poke) poke(); return clock; } });
  const init = { type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, calm: plan.calm, solid: body.solid };
  S.handle({ type: "run" });
  const early = S.slice() === false && sent.length === 0 && S.lattice === null;
  S.handle(init);
  const L = S.lattice, ready = sent[0]?.m;
  check("it does nothing until it is given a lattice, then says it is ready with the relaxation time the Reynolds number asks for", early && sent.length === 1 && ready.type === "ready" && ready.tau === tauFor(plan.speed, plan.chord, plan.reynolds) && L.tau === ready.tau
    && S.slice() === false, `tau ${ready?.tau}`);
  check("the lattice is the picture's: smooth floor and ceiling, a fixed pressure at the outlet behind the sponge, the eddy viscosity on, the section's cells solid and nothing else",
    L.sides === "slip" && L.outlet === "pressure" && L.farSpeed === STREAM && L.smagorinsky === EDDY && L.sponge === plan.sponge && L.spongeTau === 1 && L.nx === plan.nx && L.ny === plan.ny
    && count(L.solid, BODY) === body.cells && count(L.solid, WALL) === 0 && body.cells > 100, `${body.cells} cells of section on ${L.nx} x ${L.ny}`);
  S.handle({ type: "run" });
  const went = S.slice(), f1 = sent[1]?.m, t1 = sent[1]?.transfer;
  check("running, one slice takes steps for 12 ms and posts the fields with their count; the arrays are handed over, not copied twice", went === true && SLICE_MS === 12 && sent.length === 2 && f1.type === "field" && f1.steps === 3 && f1.total === 3 && L.steps === 3
    && f1.ux instanceof Float32Array && f1.ux.length === L.N && f1.rho.length === L.N && t1.length === 3 && t1[0] === f1.ux.buffer && t1[1] === f1.uy.buffer && t1[2] === f1.rho.buffer
    && f1.ux[5000] === Math.fround(L.ux[5000]) && f1.uy[5000] === Math.fround(L.uy[5000]) && f1.rho[5000] === Math.fround(L.rho[5000]) && f1.restarted === false);
  S.slice(); S.slice();
  const held = sent.length === 2 && L.steps === 9;
  S.handle({ type: "ack" }); S.slice();
  const f2 = sent[2]?.m;
  check("until the page says it took a field the solver goes on stepping and posts nothing; the next field then carries every step since the last", held && sent.length === 3 && f2.steps === 9 && f2.total === 12 && L.steps === 12);
  S.handle({ type: "pause" });
  const paused = S.slice() === false && L.steps === 12 && S.running === false;
  S.handle({ type: "ack" }); S.handle({ type: "run" });
  const other = bodyMask(plan, pts, 12);
  S.handle({ type: "solid", solid: other.solid });
  let same = true; for (let n = 0; n < L.N; n++) same = same && (L.solid[n] === BODY) === (other.solid[n] === 1);
  S.slice();
  check("paused it takes no step; a new section is put into the running flow without starting it again", paused && same && S.lattice === L && sent[3]?.m.total === 15 && sent[3]?.m.steps === 3 && sent[3]?.m.restarted === false);
  /* a flow that has broken down: a speed that is not a number, put there after the slice's last step */
  S.handle({ type: "ack" });
  poke = () => { L.ux[5000] = NaN; };
  S.slice(); poke = null;
  const f4 = sent[4]?.m;
  let whole = true; for (let n = 0; n < L.N; n++) whole = whole && (L.solid[n] ? f4.ux[n] === 0 : f4.ux[n] === Math.fround(STREAM)) && f4.uy[n] === 0 && f4.rho[n] === 1;
  S.handle({ type: "ack" }); S.slice();
  check("a flow that has broken down is started again from the undisturbed stream and the field says so, once", f4.restarted === true && f4.total === 0 && whole && sent[5]?.m.restarted === false && sent[5]?.m.total === 3 && L.healthy());
  poke = () => { L.ux[5000] = NaN; }; S.slice(); poke = null;
  const quiet = sent.length === 6;
  S.slice(); S.handle({ type: "ack" }); S.slice();
  check("a breakdown while the page still holds the last field is reported with the next one", quiet && sent.length === 7 && sent[6].m.restarted === true && sent[6].m.total === 6);
  /* a new lattice while the page still holds a field of the old one, with steps not yet counted out and a breakdown not yet told */
  S.slice(); poke = () => { L.ux[5000] = NaN; }; S.slice(); poke = null;
  const before = sent.length;
  S.handle(init);
  const L2 = S.lattice, again = sent[before]?.m;
  S.slice();
  const g = sent[before + 1]?.m;
  check("a new lattice begins clean while the page still holds a field of the old one: ready again, and its first field comes with the next slice, counted from the new start, with no breakdown told",
    before === 7 && L2 !== L && L2.steps === 3 && again?.type === "ready" && sent.length === 9 && g?.type === "field" && g.steps === 3 && g.total === 3 && g.restarted === false,
    `${sent.length - before} messages after the new lattice; its first field: ${g ? `${g.steps} steps, ${g.total} in all, restarted ${g.restarted}` : "none"}`);
}
{
  /* the worker file itself, on a real clock. It sends itself a message to get back to the event queue. The channel
     it is given here delivers each message as an event of its own, as a browser does (measured in Edge: a message
     from the page answered within one slice). Node's own MessageChannel does not: it hands a port a long run of
     waiting messages before any timer is looked at, and the waits below then last 12 s instead of 0.1 s. */
  const got = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), channels = [];
  let toItself = 0;
  globalThis.self = { postMessage: (m, transfer) => got.push({ m, transfer }),
    MessageChannel: class { constructor() { channels.push(this); const port1 = { onmessage: null }; this.port1 = port1; this.port2 = { postMessage: (v) => { toItself++; setImmediate(() => port1.onmessage?.({ data: v })); } }; } } };
  await import("../src/panels/flow-lbm-worker.js");
  const plan = tunnelPlan({ grid: "fast", reynolds: 500 }), body = bodyMask(plan, nacaPoints("0012"), 4), send = (m) => globalThis.self.onmessage({ data: m });
  send({ type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, calm: plan.calm, solid: body.solid });
  const ready = got.length === 1 && got[0].m.type === "ready";
  await wait(40);
  const idle = got.length === 1;
  send({ type: "run" });
  await wait(120);
  const one = got.length === 2 && got[1].m.type === "field" && got[1].m.steps > 0 && got[1].transfer.length === 3;
  send({ type: "ack" });
  await wait(120);
  const two = got.length === 3 && got[2].m.total > got[1].m.total && got[2].m.total === got[1].m.steps + got[2].m.steps;
  send({ type: "pause" }); send({ type: "ack" });
  await wait(80);
  const stopped = got.length === 3;
  const before = toItself;
  send({ type: "run" }); send({ type: "run" });
  const once = toItself === before + 1;
  await wait(120);
  send({ type: "pause" });
  await wait(40);
  const quietAfter = toItself; await wait(40);
  /* the line printed under this check names the messages and no step count: how many steps a slice takes on a real
     clock depends on the machine, and VALIDATION.md copies this line, which report:check compares byte for byte.
     Printing the counts made the report fail its own check (N-217: 100 steps and 4 in the first slice in one run,
     147 and 12 in the next, on the same commit). The check is the same as before. */
  check("the worker file answers ready, waits to be told to run, posts one field and waits for the page, stops when paused and starts again", ready && idle && one && two && stopped && got.length === 4 && got[3].m.total > got[2].m.total,
    `${got.length} messages: ${got.map((x) => x.m.type).join(", ")} (the step counts depend on the machine's speed, so none is printed)`);
  /* between slices the page's messages must be heard, so the loop goes back to the event queue each time; and it
     must not wait there (see the worker file) */
  const src = readFileSync(join(ROOT, "src/panels/flow-lbm-worker.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  check("the worker goes back to the event queue after every slice by a message to itself, one at a time, and sets no timer", channels.length === 1 && once && toItself > 10 && toItself === quietAfter && !/setTimeout|setInterval/.test(src)
    && /again\.port1\.onmessage = \(\) => \{ queued = false; if \(session\.slice\(\)\) next\(\); \};/.test(src) && /const next = \(\) => \{ if \(!queued\) \{ queued = true; again\.port2\.postMessage\(0\); \} \};/.test(src));
  delete globalThis.self;
}

lap("section before this one done");
/* ── 11. The tunnel and its tab ─────────────────────────────────────── */
console.log("\n11. THE TUNNEL AND ITS TAB — the lattice each choice gets, the section as drawn and as cells, the words on the picture");
const insidePath = (path, x, y) => { let c = false; for (let i = 0, j = path.length - 1; i < path.length; j = i++) { const [xi, yi] = path[i], [xj, yj] = path[j]; if ((yi > y) !== (yj > y) && x < xi + (y - yi) * (xj - xi) / (yj - yi)) c = !c; } return c; };
{
  const all = GRIDS.flatMap((g) => PICTURE_REYNOLDS.map((Re) => tunnelPlan({ grid: g.key, reynolds: Re })));
  const right = all.every((p) => { const g = GRIDS.find((q) => q.key === p.grid); return p.nx === g.nx && p.ny === g.ny && p.chord === Math.round(g.ny / 2.9) && p.pivotX === Math.round(0.27 * g.nx) && p.pivotY === (g.ny - 1) / 2
    && p.speed === 0.05 && p.eddy === 0.01 && p.sponge === Math.round(g.nx / 10) && p.tau === tauFor(0.05, p.chord, p.reynolds) && p.tau > 0.503 && p.pulsePeriod === 14 * p.chord; });
  const d = tunnelPlan(), odd = tunnelPlan({ grid: "huge", reynolds: 123456 });
  check("each of the three lattices at each of the three Reynolds numbers: chord 1/2.9 of the height, quarter-chord point at mid-height 27 % along, stream 0.05, a tenth of the length as sponge, relaxation time above 0.503, a smoke pulse every 0.7 chords of travel",
    all.length === 9 && right && GRIDS.map((g) => `${g.nx}x${g.ny}`).join() === "288x120,384x160,512x208" && PICTURE_REYNOLDS.join() === "500,1000,2000" && STREAM === 0.05 && EDDY === 0.01 && CHORDS_HIGH === 2.9,
    all.filter((p) => p.reynolds === 2000).map((p) => `${p.nx} x ${p.ny}: chord ${p.chord}, tau ${p.tau.toFixed(5)} at Re 2,000`).join("; "));
  check("with nothing chosen the lattice is the coarsest, 288 by 120, at Reynolds number 1,000, and a choice that is not offered gets the same", d.grid === "fast" && d.nx === 288 && d.ny === 120 && d.reynolds === 1000 && odd.grid === "fast" && odd.reynolds === 1000 && odd.tau === d.tau && DEFAULTS.grid === GRIDS[0].key
    && DEFAULTS.angle === 6 && DEFAULTS.nozzles === 28 && DEFAULTS.field === "none");
  const sym = nacaPoints("0012"), cam = nacaPoints("2412");
  let mirror = true, room = true, counted = true, detail = [];
  for (const g of GRIDS) {
    const p = tunnelPlan({ grid: g.key }), m = bodyMask(p, sym, 0);
    for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) mirror = mirror && m.solid[j * p.nx + i] === m.solid[(p.ny - 1 - j) * p.nx + i];
    counted = counted && count(m.solid, 1) === m.cells && count(m.solid, 0) === p.nx * p.ny - m.cells;
    for (const a of [ANGLES.min, 0, ANGLES.max]) {
      const b = bodyMask(p, cam, a); let x0 = p.nx, x1 = -1, y0 = p.ny, y1 = -1;
      for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) if (b.solid[j * p.nx + i]) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
      room = room && y0 > p.ny / 4 && y1 < 3 * p.ny / 4 && x0 > 1.2 * p.chord && x1 + 3 * p.chord < p.nx - 1 - p.sponge;
      if (g.key === "fast") detail.push(`${a} deg: columns ${x0}-${x1}, rows ${y0}-${y1}`);
    }
  }
  check("a symmetric section at zero angle is the same cells above the mid-height as below, so the lattice adds no lift of its own", mirror && counted);
  check("from -10 to 25 degrees the section stays in the middle half of the height, more than a chord from the inlet and three chords clear of the sponge", room && ANGLES.min === -10 && ANGLES.max === 25 && ANGLES.step === 0.5,
    `288 x 120 (sponge from column ${288 - 1 - 29}): ${detail.join("; ")}`);
  /* the outline as drawn against the cells the solver is given: they are the same shape in the same place */
  let agree = true, n = 0;
  for (const [key, a] of [["fast", 8], ["std", -10], ["fine", 25]]) {
    const p = tunnelPlan({ grid: key }), b = bodyMask(p, cam, a), path = sectionPath(p, cam, a);
    for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) { const inP = insidePath(path, i + 0.5, j + 0.5); if (inP) n++; agree = agree && inP === (b.solid[j * p.nx + i] === 1); }
  }
  const p0 = tunnelPlan({ grid: "fast" }), q = (x, z, a) => sectionPath(p0, { x: [x], z: [z] }, a)[0];
  check("the outline drawn on the picture covers exactly the cells the solver was given (a cell is solid when its centre is inside the outline)", agree && n > 700, `${n} cells over three lattices and angles`);
  check("the section turns about its quarter-chord point, which stays where it is, and a positive angle lifts the nose", [-10, 0, 25].every((a) => Math.abs(q(0.25, 0, a)[0] - (p0.pivotX + 0.5)) < 1e-12 && Math.abs(q(0.25, 0, a)[1] - (p0.pivotY + 0.5)) < 1e-12)
    && q(0, 0, 10)[1] > q(0, 0, 0)[1] + 1 && q(1, 0, 10)[1] < q(1, 0, 0)[1] - 4 && Math.abs(q(1, 0, 0)[0] - q(0, 0, 0)[0] - p0.chord) < 1e-12);
  check("an angle is held to the turntable's range and to half degrees", clampAngle(7.3) === 7.5 && clampAngle("12.2") === 12 && clampAngle(99) === 25 && clampAngle(-99) === -10 && clampAngle("x") === 6 && clampAngle(-0.2) === 0);
}
{
  check("the line on the picture gives its Reynolds number beside the sized wing's and says what the picture is for", pictureBanner(1000, 3234567) === "2D picture at Reynolds number 1,000. The sized wing flies at 3.2 million, so this shows the shape of the flow, not its forces."
    && pictureBanner(2000, null) === "2D picture at Reynolds number 2,000. A wing flies at millions, so this shows the shape of the flow, not its forces." && pictureBanner(500, NaN).includes("A wing flies at millions")
    && reynoldsWords(812345) === "810,000" && reynoldsWords(9.96e6) === "10 million" && reynoldsWords(12.4e6) === "12 million" && reynoldsWords(1000) === "1,000"
    && reynoldsGap(1000, 3234567) === "3,230 times lower than flight" && reynoldsGap(2000, 150000) === "75 times lower than flight" && reynoldsGap(1000, null) === null && reynoldsGap(2000, 2500) === null);
  const m = BENCH.err, c = CYLINDER_CHECK, r1 = (v) => Math.round(1000 * v) / 10;
  check("the cylinder figures the page quotes are the ones measured in section 4, to a tenth of a per cent", c.cells === 10 && r1(m.steadyDrag) === c.steadyDrag && r1(m.steadyPressure) === c.steadyPressure && r1(m.strouhal) === c.strouhal
    && r1(m.dragPeak) === c.dragPeak && r1(m.liftSwing) === c.liftSwing, `measured ${[m.steadyDrag, m.steadyPressure, m.strouhal, m.dragPeak, m.liftSwing].map(pct).join(", ")}; quoted ${[c.steadyDrag, c.steadyPressure, c.strouhal, c.dragPeak, c.liftSwing].join(", ")}`);
}
{
  /* The hardest picture offered: the coarsest lattice at the highest Reynolds number, the section stalled at 25 degrees,
     started as the page starts it (the section put into a uniform stream at once). The eddy pair shed at the start
     climbs to the ceiling and runs along it, and the air between eddy and wall is the fastest in the tunnel: up to
     3.7 times the stream in the cases measured, whatever the stream's speed. At a stream of 0.1 that broke this flow
     down some 3,100 steps after the start. The run here goes past the eddies' arrival at the ceiling (10 chords of
     travel; 30 with --fine). The bound on the fastest air is a quarter of a cell per step, 5 times the stream, about
     where breakdowns were seen to begin; a flow counts as broken down, and is started again, at half a cell per step. */
  const plan = tunnelPlan({ grid: "fast", reynolds: 2000 }), body = bodyMask(plan, nacaPoints("2412"), 25), sent = [];
  let clock = 0;
  const S = createSession({ post: (m) => sent.push(m), now: () => (clock += 5) });
  S.handle({ type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, calm: plan.calm, solid: body.solid });
  S.handle({ type: "run" });
  const most = FINE ? 24600 : 8200, L = S.lattice;
  let fastest = 0, lo = 1, hi = 1, restarts = 0;
  for (let k = 0; k < most && L.steps < most && restarts === 0; k++) {        // bounded: a loop that takes no step fails the check below and does not hang the gate
    S.slice(); S.handle({ type: "ack" });
    const f = sent[sent.length - 1]; if (f.restarted) restarts++;
    if (L.steps % 30 === 0) for (let n = 0; n < L.N; n++) { if (L.solid[n]) continue; fastest = Math.max(fastest, Math.hypot(L.ux[n], L.uy[n])); lo = Math.min(lo, L.rho[n]); hi = Math.max(hi, L.rho[n]); }
  }
  check(`the hardest picture offered (288 x 120, Reynolds number 2,000, the section stalled at 25 degrees) runs ${most.toLocaleString("en-US")} steps without breaking down`, restarts === 0 && L.healthy() && L.steps >= most && fastest < 0.25 && fastest > 1.3 * STREAM
    && lo > 0.9 && hi < 1.1, `tau ${plan.tau.toFixed(5)}; fastest air ${(fastest / STREAM).toFixed(2)} times the stream (${fastest.toFixed(3)} cells per step), density ${lo.toFixed(4)} to ${hi.toFixed(4)}`);
}
const SETTLING = { early: 0, late: [] };
{
  /* What the note shown with the pressure picture says, measured. The page's own start (the lattice it sends the worker,
     the stream at full speed from the first step) is a sudden one, and the pressure waves it sends along the tunnel take
     their time to die: the smooth walls and the two ends send them back, and away from the section the calm rule
     (CHG-120) damps them. The measure is the spread (rms) of the pressure coefficient over the part of the tunnel ahead
     of the section, where a settled flow is nearly even. Measured here on the coarsest lattice at 6 degrees and Reynolds
     number 1,000: 0.148, 0.088, 0.142, 0.049 and 0.101 at one to five chords of travel, then 0.084, 0.052, 0.016 and
     0.014 at six to nine (without the calm rule 0.31, 0.23, 0.25, 0.14, 0.24, 0.14, 0.10, 0.07, 0.06; gate flow-calm
     holds the two side by side). The bounds: a mean between 0.05 and 0.15 over the first five (a start that left the
     picture quiet would make the note untrue the other way; the plain rule's 0.24 is above), and under 0.03 at eight and
     at nine (the plain rule's 0.07 and 0.06 are above). */
  const plan = tunnelPlan({ grid: "fast", reynolds: DEFAULTS.reynolds }), body = bodyMask(plan, nacaPoints("2412"), DEFAULTS.angle);
  const S = createSession({ post: () => {}, now: () => 0 });
  S.handle({ type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, calm: plan.calm, solid: body.solid });
  const L = S.lattice, perChord = Math.round(plan.chord / plan.speed), ahead = Math.round(plan.pivotX - 0.9 * plan.chord), spread = [];
  for (let c = 1; c <= 9; c++) {
    for (let k = 0; k < perChord; k++) L.step();
    const far = streamDensity({ nx: plan.nx, ny: plan.ny, rho: L.rho, solid: L.solid });
    let sum = 0, sq = 0, cells = 0;
    for (let y = 0; y < plan.ny; y++) for (let x = 0; x <= ahead; x++) { const v = pressureCoefficient(L.rho[y * plan.nx + x], plan.speed, far); sum += v; sq += v * v; cells++; }
    spread.push(Math.sqrt(sq / cells - (sum / cells) ** 2));
  }
  SETTLING.early = spread.slice(0, 5).reduce((a, b) => a + b, 0) / 5; SETTLING.late = spread.slice(7);
  check("after the page's own start the pressure ahead of the section is unsettled by pressure waves for about seven chords of travel: its spread averages between 0.05 and 0.15 of the stream's dynamic pressure over the first five and is under 0.03 at the eighth and the ninth",
    L.healthy() && L.steps === 9 * perChord && ahead > 20 && SETTLING.early > 0.05 && SETTLING.early < 0.15 && SETTLING.late.length === 2 && SETTLING.late.every((v) => v < 0.03 && v > 0),
    `288 x 120, NACA 2412 at ${DEFAULTS.angle} degrees, Reynolds number ${DEFAULTS.reynolds.toLocaleString("en-US")}, ${perChord} steps a chord; spread at 1 to 9 chords: ${spread.map((v) => v.toFixed(3)).join(", ")}`);
}
lap("hardest picture done");
{
  const G = stageGeometry(1000, 384, 160, 1), s = 800 / 384, H = Math.round(160 * s / 0.78);
  const back = toLattice(G, ...toCanvas(G, 123.4, 56.7));
  check("the stage: the test section takes 80 % of the width, a cell is square, the lattice's bottom row is at the bottom, and a point goes to the canvas and back", TEST_SECTION_SHARE === 0.8 && Math.abs(G.s - s) < 1e-12 && Math.abs(G.x0 - 100) < 1e-9 && G.H === H
    && Math.abs(G.y0 - (H - 160 * s) / 2) < 1e-12 && toCanvas(G, 0, 160).join() === [G.x0, G.y0].join() && Math.abs(toCanvas(G, 384, 0)[0] - 900) < 1e-9 && Math.abs(toCanvas(G, 384, 0)[1] - (G.y0 + 160 * s)) < 1e-9
    && Math.abs(back[0] - 123.4) < 1e-9 && Math.abs(back[1] - 56.7) < 1e-9 && stageGeometry(1000, 384, 160, 3).d === 2 && stageGeometry(1000, 384, 160, undefined).d === 1 && stageGeometry(50, 384, 160, 1).W === 240);
  /* a canvas that writes down what is drawn on it */
  const pen = () => { const calls = []; const cx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : (...a) => { calls.push([k, ...a]); }), set: (t, k, v) => { t[k] = v; calls.push(["set:" + String(k), v]); return true; } }); return { cx, calls, n: (k) => calls.filter((c) => c[0] === k).length }; };
  const S = createSmoke({ nx: 384, ny: 160, speed: 0.1, nozzles: 2 }); S.clear();
  const L0 = S.lines[0], put = (L, list) => { L.n = list.length; list.forEach(([x, y, d], k) => { L.x[k] = x; L.y[k] = y; L.dead[k] = d ? 1 : 0; }); };
  put(L0, [[50, 20], [48.7, 20], [47.4, 20], [0, 0, 1], [44, 20], [42.7, 20], [30, 20], [28.7, 20]]);          // a break, then a gap of 12.7 cells
  put(S.lines[1], [[10, 90], [8.7, 90]]);
  /* --- the smoke's picture: what a pixel holds. A lattice 100 by 40 on a picture 200 by 120: 2 pixels a cell across, 3 up --- */
  const near = (a, b, tol = 2e-6) => Math.abs(a - b) <= tol;
  const fade = (xa, xb, nx) => SMOKE_FADE[0] + (SMOKE_FADE[1] - SMOKE_FADE[0]) * Math.min(1, Math.max(0, (xa + xb) / (2 * nx))), g = SMOKE_SPREAD;
  const sum = (I) => { let t = 0; for (let k = 0; k < I.length; k++) t += I[k]; return t; };
  const lineOf = (nx, ny, list) => { const Q = createSmoke({ nx, ny, speed: 0.1, nozzles: 1 }); Q.clear(); put(Q.lines[0], list); return Q; };
  check("the smoke's picture has a pixel to a CSS pixel of the test section and no more than 900 across, whatever the lattice",
    SMOKE_WIDEST === 900 && JSON.stringify(smokePictureSize(288, 120, 881.6)) === '{"w":882,"h":368}' && JSON.stringify(smokePictureSize(288, 120, 1600)) === '{"w":900,"h":375}'
    && JSON.stringify(smokePictureSize(512, 208, 490)) === '{"w":490,"h":199}' && smokePictureSize(288, 120, NaN).w === 1 && smokePictureSize(288, 120, 0).h === 1);
  {
    /* three particles as let out, on a level line through the middle of row 61 (lattice y counts upward: 19.5 of 40 is 20.5 cells down) */
    const Q = lineOf(100, 40, [[50, 19.5], [48.7, 19.5], [47.4, 19.5]]), P = createSmokePicture(100, 40, 200, 120), I = P.strength, at = (c, r) => I[r * 200 + c];
    const n = depositSmoke(P, Q), a1 = fade(50, 48.7, 100), a2 = fade(48.7, 47.4, 100), once = sum(I), again = (depositSmoke(P, Q), sum(I));
    check("a level line of smoke as it was let out: each piece covers the columns whose centres it passes and no other, at its full strength on its own row, a share on the row either side, nothing beyond; put down again it is the same picture, not twice the smoke",
      SMOKE_JOIN === 7 && n === 2 && [97, 98, 99].every((c) => near(at(c, 61), a1) && near(at(c, 60), g * a1) && near(at(c, 62), g * a1) && at(c, 59) === 0 && at(c, 63) === 0)
      && [95, 96].every((c) => near(at(c, 61), a2) && near(at(c, 60), g * a2) && near(at(c, 62), g * a2)) && at(94, 61) === 0 && at(100, 61) === 0 && at(97, 58) === 0
      && a2 > a1 && near(a1, 0.95 - 0.6 * 0.4935, 1e-12) && near(once, (3 * a1 + 2 * a2) * (1 + 2 * g), 1e-5) && again === once && SMOKE_SPREAD === 0.23 && SMOKE_FADE.join() === "0.95,0.35",
      `strength ${at(97, 61).toFixed(4)} on the line, ${at(97, 60).toFixed(4)} beside it; ${once.toFixed(4)} in all`);
  }
  {
    /* neighbours 1.3 cells apart as let out, then 2.6 (pulled out to twice), 0.65 (bunched to half), 0.26 (to a fifth), 6.9, a gap of 7.1, 1.3, a break with
       3.89 cells across it (near enough to join, were it not a break), 1.3 */
    const xs = [90, 88.7, 86.1, 85.45, 85.19, 78.29, 71.19, 69.89], Q = lineOf(100, 40, [...xs.map((x) => [x, 19.5]), [0, 0, 1], [66, 19.5], [64.7, 19.5]]);
    const P = createSmokePicture(100, 40, 200, 120), n = depositSmoke(P, Q), on = (x) => P.strength[61 * 200 + Math.floor(2 * x)];
    const rel = (k) => on((xs[k] + xs[k + 1]) / 2) / fade(xs[k], xs[k + 1], 100);
    check("what is drawn is the amount of smoke: a piece pulled out to twice its length shows half as strong, one bunched to half shows one and a half times (the most there is), one of 6.9 cells a fifth, and neighbours more than 7 cells apart or either side of a break are not joined",
      Q.spacing === 1.3 && SMOKE_DENSEST === 1.5 && n === 7 && near(rel(0), 1) && near(rel(1), 0.5) && near(rel(2), 1.5) && near(rel(3), 1.5) && near(rel(4), 1.3 / 6.9) && on(75) === 0 && on(73) === 0 && near(rel(6), 1)
      && xs[7] - 66 < SMOKE_JOIN && on(69) === 0 && on(68) === 0 && on(67) === 0 && near(on(65.3) / fade(66, 64.7, 100), 1),
      `strengths ${[0, 1, 2, 3, 4, 6].map((k) => rel(k).toFixed(3)).join(", ")} of the first for pieces ${[0, 1, 2, 3, 4, 6].map((k) => (xs[k] - xs[k + 1]).toFixed(2)).join(", ")} cells long; ${n} pieces, none across the break of ${(xs[7] - 66).toFixed(2)} cells`);
  }
  {
    /* a picture with a pixel to a cell. A gently sloping piece and a steep one, both 1.3 cells long (1.2 along, 0.5 across) */
    const P = createSmokePicture(40, 30, 40, 30), I = P.strength, at = (c, r) => I[r * 40 + c], m = 0.5 / 1.2, long = 1.3 / 1.2;
    depositSmoke(P, lineOf(40, 30, [[10, 10], [11.2, 10.5]]));
    const a = fade(10, 11.2, 40) * long, f = 0.5 - 0.5 * m, flat = [at(10, 18), at(10, 19), at(10, 20), at(10, 21)], tFlat = sum(I);
    depositSmoke(P, lineOf(40, 30, [[20, 10], [20.5, 11.2]]));
    const b = fade(20, 20.5, 40) * long, h = 1 - 0.7 * m, steep = [at(18, 19), at(19, 19), at(20, 19), at(21, 19)], tSteep = sum(I);
    check("a sloping piece: where it crosses a column's centre its strength is shared between the two pixels it passes between by how near it is to each, with a share of each on the pixel either side, and it counts for its own length, not for the column's width; a steep piece is put down the same way along the rows",
      near(flat[0], a * g * (1 - f)) && near(flat[1], a * (1 - f + g * f)) && near(flat[2], a * (f + g * (1 - f))) && near(flat[3], a * g * f) && near(tFlat, a * (1 + 2 * g), 1e-5)
      && near(steep[0], b * g * (1 - h)) && near(steep[1], b * (1 - h + g * h)) && near(steep[2], b * (h + g * (1 - h))) && near(steep[3], b * g * h) && near(tSteep, b * (1 + 2 * g), 1e-5) && flat[1] > 1.5 * flat[2] && steep[2] > 1.5 * steep[1] && flat[3] > 0 && steep[0] > 0,
      `across the gentle piece ${flat.map((v) => v.toFixed(3)).join(", ")}; across the steep one ${steep.map((v) => v.toFixed(3)).join(", ")}`);
    /* pieces that reach the picture's edge: nothing may land on the far end of the row above or below */
    const E = createSmokePicture(40, 30, 40, 30), J = E.strength, e = (c, r) => J[r * 40 + c], rowsOf = (r) => { let t = 0; for (let c = 0; c < 40; c++) t += J[r * 40 + c]; return t; };
    depositSmoke(E, lineOf(40, 30, [[0.2, 15.5], [0.2, 14.2]]));          // down the west edge: 0.3 of a pixel left of the first column's centre
    const west = [e(0, 15), e(1, 15), e(2, 15)], wOther = e(39, 13) + e(38, 13) + e(39, 14) + e(38, 14) + e(39, 15) + e(38, 15), aw = fade(0.2, 0.2, 40);
    depositSmoke(E, lineOf(40, 30, [[39.7, 15.5], [39.7, 14.2]]));        // down the east edge: 0.2 of a pixel right of the last column's centre
    const east = [e(37, 15), e(38, 15), e(39, 15)], eOther = e(0, 15) + e(1, 15) + e(0, 16) + e(1, 16), ae = fade(39.7, 39.7, 40);
    depositSmoke(E, lineOf(40, 30, [[-2, 15.5], [1.7, 15.5]]));           // level, from two cells outside the west edge to inside
    const inW = [e(0, 14), e(1, 14)], outW = e(38, 13) + e(39, 13) + e(38, 14) + e(39, 14) + e(38, 12) + e(39, 12), aL = 1.3 / 3.7 * fade(-2, 1.7, 40), wRow = rowsOf(14);
    depositSmoke(E, lineOf(40, 30, [[38.5, 15.5], [42, 15.5]]));          // level, from inside to two cells outside the east edge
    const inE = [e(38, 14), e(39, 14)], outE = e(0, 15) + e(1, 15) + e(0, 14) + e(1, 14) + e(0, 16) + e(1, 16), aR = 1.3 / 3.5 * fade(38.5, 42, 40), eRow = rowsOf(14);
    depositSmoke(E, lineOf(40, 30, [[10, 29.8], [11.3, 29.8]]));          // level, 0.3 of a pixel above the top row's centre
    const top = [e(10, 0), e(10, 1), e(10, 2)], at0 = fade(10, 11.3, 40), topAll = sum(J);
    depositSmoke(E, lineOf(40, 30, [[10, 0.2], [11.3, 0.2]]));            // and 0.3 of a pixel below the bottom row's centre
    const bottom = [e(10, 27), e(10, 28), e(10, 29)];
    check("a piece at the picture's edge puts down only what falls inside it: the part beyond is left out and none of it lands at the far end of the neighbouring row",
      near(west[0], aw * (0.7 + g * 0.3)) && near(west[1], aw * g * 0.7) && west[2] === 0 && wOther === 0 && near(east[2], ae * (0.8 + g * 0.2)) && near(east[1], ae * g * 0.8) && east[0] === 0 && eOther === 0
      && near(inW[0], aL) && near(inW[1], aL) && near(wRow, 2 * aL) && outW === 0 && near(inE[0], aR) && near(inE[1], aR) && near(eRow, 2 * aR) && outE === 0 && near(fade(38.5, 42, 40), 0.35, 1e-12) && near(fade(-2, 1.7, 40), 0.95, 1e-12)
      && near(top[0], at0 * (0.7 + g * 0.3)) && near(top[1], at0 * g * 0.7) && top[2] === 0 && near(topAll, at0 * (0.7 + g), 1e-5) && near(bottom[2], at0 * (0.7 + g * 0.3)) && near(bottom[1], at0 * g * 0.7) && bottom[0] === 0,
      `west edge ${west.map((v) => v.toFixed(3)).join(", ")}; east edge ${east.map((v) => v.toFixed(3)).join(", ")}; top rows ${top.map((v) => v.toFixed(3)).join(", ")}`);
  }
  {
    const P = createSmokePicture(4, 2, 4, 2), data = new Uint8ClampedArray(32).fill(9);
    P.strength.set([0, 0.1, 0.5, 1, 2, 3.999, 4, 100]);
    smokeInk(data); const inked = [...data]; smokeOpacity(P, data);
    const al = [...data].filter((v, k) => k % 4 === 3), want = [0.1, 0.5, 1, 2].map((v) => 255 * (1 - Math.exp(-SMOKE_GAIN * v)));
    check("strength becomes opacity by 1 - exp(-2.7 x strength): none where there is no smoke, rising with it, never past full, and the smoke's own colour in every pixel",
      SMOKE_GAIN === 2.7 && SMOKE_INK.join() === "238,243,247" && inked.every((v, k) => v === [238, 243, 247, 9][k % 4]) && [...data].every((v, k) => k % 4 === 3 || v === SMOKE_INK[k % 4])
      && al[0] === 0 && [1, 2, 3, 4].every((k) => Math.abs(al[k] - want[k - 1]) <= 2) && al[1] < al[2] && al[2] < al[3] && al[3] < al[4] && al[4] <= al[5] && al[5] === 255 && al[6] === 255 && al[7] === 255,
      `opacity ${al.join(", ")} of 255 for strengths 0, 0.1, 0.5, 1, 2, 3.999, 4, 100`);
  }
  {
    /* the canvas the picture is kept on: made when the stage has another size, written only when the smoke has moved */
    let canvases = 0, writes = 0;
    const canvasOf = (w, h) => { canvases++; return { width: w, height: h, getContext: () => ({ createImageData: (a, b) => ({ data: new Uint8ClampedArray(4 * a * b) }), putImageData() { writes++; } }) }; };
    const F0 = fieldOf(288, 120, () => [0.05, 0], 0.05), Q = createSmoke({ nx: 288, ny: 120, speed: 0.05, nozzles: 4 }), keep = {}, G1 = stageGeometry(1102, 288, 120, 2);
    const m0 = Q.moved; Q.advance(0, F0); const m1 = Q.moved; Q.advance(4, F0); const m2 = Q.moved; Q.reset(null); const m3 = Q.moved; Q.clear(); const m4 = Q.moved; Q.reset(null);
    const c1 = smokeLayer(keep, G1, Q, canvasOf), w1 = writes, lit1 = keep.layer.image.data.filter((v, k) => k % 4 === 3 && v > 0).length, c2 = smokeLayer(keep, G1, Q, canvasOf), w2 = writes;
    Q.advance(4, F0); const c3 = smokeLayer(keep, G1, Q, canvasOf), w3 = writes;
    const Q2 = createSmoke({ nx: 288, ny: 120, speed: 0.05, nozzles: 4 });
    for (let k = 0; k < 1000 && Q2.moved < Q.moved; k++) Q2.clear();     // bounded: a clear() that is not counted fails the check below by name and does not hang the gate
    const c4 = smokeLayer(keep, G1, Q2, canvasOf), w4 = writes, lit4 = keep.layer.image.data.filter((v, k) => k % 4 === 3 && v > 0).length, n4 = canvases;
    const c5 = smokeLayer(keep, stageGeometry(720, 288, 120, 2), Q2, canvasOf), w5 = writes;
    const c6 = smokeLayer(keep, stageGeometry(720, 384, 160, 2), Q2, canvasOf);
    check("the smoke's picture is kept on a canvas of its own, a pixel to a CSS pixel on a screen of any density: written when the smoke has moved or is another smoke, left alone on every other frame, and the canvas made again only for a stage of another size or another lattice",
      m1 === m0 && m2 === m0 + 1 && m3 === m2 + 1 && m4 === m3 + 1 && c1.width === 882 && c1.height === 368 && w1 === 1 && lit1 > 1000 && c2 === c1 && w2 === 1 && c3 === c1 && w3 === 2 && Q2.moved === Q.moved && c4 === c1 && w4 === 3 && lit4 === 0 && n4 === 1
      && c5 !== c1 && c5.width === 576 && c5.height === 240 && w5 === 4 && canvases === 3 && c6 !== c5 && c6.width === 576 && keep.layer.P.nx === 384 && keep.layer.made === 1,
      `${c1.width} x ${c1.height} for a stage 1102 px wide, ${c5.width} x ${c5.height} for one of 720 px; ${w4} writes in 4 frames of which 1 had nothing new`);
    const a = pen(), layer = { is: "the layer" };
    drawSmoke(a.cx, G, layer);
    const d = a.calls.find((c) => c[0] === "drawImage");
    check("the picture is laid over the test section and nothing else, stretched smoothly", a.n("drawImage") === 1 && d[1] === layer && d.slice(2).join() === [G.x0, G.y0, G.nx * G.s, G.ny * G.s].join() && G.nx * G.s < G.W
      && a.calls.some((c) => c[0] === "set:imageSmoothingEnabled" && c[1] === true) && a.n("stroke") === 0);
  }
  const plan = tunnelPlan(), cam = nacaPoints("2412"), path = sectionPath(plan, cam, 6), b = pen();
  drawSection(b.cx, G, path);
  const first = b.calls.find((c) => c[0] === "moveTo"), want = toCanvas(G, path[0][0], path[0][1]);
  check("the section is drawn as its own closed outline, every point of it, filled and edged", b.n("moveTo") === 1 && b.n("lineTo") === path.length - 1 && b.n("closePath") === 1 && b.n("fill") === 1 && b.n("stroke") === 1
    && Math.abs(first[1] - want[0]) < 1e-9 && Math.abs(first[2] - want[1]) < 1e-9, `${path.length} points`);
  const c = pen(), F = fieldOf(384, 160, () => [0.1, 0]); F.solid = bodyMask(plan, cam, 6).solid;
  drawTunnel(c.cx, G, 0.6); drawTurntable(c.cx, G, plan); drawVectors(c.cx, G, F);
  const words = c.calls.filter((q) => q[0] === "fillText").map((q) => q[1]), step = Math.max(10, Math.round(160 / 12)); let arrows = 0; const v = [0, 0];
  for (let j = step / 2; j < 160; j += step) for (let i = step / 2; i < 384; i += step) if (velocityAt(F, i, j, v)) arrows++;
  const narrow = pen(); drawTunnel(narrow.cx, stageGeometry(500, 384, 160, 1), 0);
  check("the circuit is labelled (on a narrow stage only the test section, where there is room), and an arrow is drawn at every grid point in the air and none in the section",
    words.join("|") === "test section|contraction|diffuser · fan" && narrow.calls.filter((q) => q[0] === "fillText").map((q) => q[1]).join() === "test section" && c.n("arc") === 2
    && arrows > 300 && c.calls.filter((q) => q[0] === "closePath").length === 2 + arrows, `${arrows} arrows`);
  /* the turntable: where it is drawn, against the point the section turns about */
  const tt = pen(); drawTurntable(tt.cx, G, plan);
  const ring = tt.calls.find((e) => e[0] === "arc") ?? [], quarter = sectionPath(plan, { x: [0.25], z: [0] }, 17)[0], centre = toCanvas(G, quarter[0], quarter[1]), marks = tt.calls.filter((e) => e[0] === "moveTo");
  check("the turntable is drawn about the point the section turns on, its quarter chord, three quarters of a chord in radius, with a mark every 5 degrees from -30 to 30 starting on the ring",
    tt.n("arc") === 1 && Math.abs(ring[1] - centre[0]) < 1e-9 && Math.abs(ring[2] - centre[1]) < 1e-9 && Math.abs(ring[3] - 0.75 * plan.chord * G.s) < 1e-9 && marks.length === 13
    && marks.every((e) => Math.abs(Math.hypot(e[1] - centre[0], e[2] - centre[1]) - ring[3]) < 1e-9) && JSON.stringify(sectionPath(plan, { x: [0.25], z: [0] }, -8)[0]) === JSON.stringify(quarter),
    `centre (${(+ring[1]).toFixed(2)}, ${(+ring[2]).toFixed(2)}) on the canvas, radius ${(+ring[3]).toFixed(2)} px, ${marks.length} marks`);
  /* which way an arrow points and how long it is: air going up and to the right at the stream's speed, on two streams */
  const shaft = (speed) => { const q = pen(); drawVectors(q.cx, G, fieldOf(384, 160, () => [0.6 * speed, 0.8 * speed], speed)); const k = q.calls.findIndex((e) => e[0] === "moveTo"); return k < 0 ? { tail: [NaN, NaN], tip: [NaN, NaN], line: false } : { tail: q.calls[k].slice(1), tip: q.calls[k + 1].slice(1), line: q.calls[k + 1][0] === "lineTo" }; };   // no arrow drawn fails the check by name
  const A1 = shaft(0.1), A2 = shaft(0.05), tail = toCanvas(G, step / 2, step / 2), long = 0.85 * step * G.s / 1.6, off = (p, x, y) => Math.hypot(p[0] - x, p[1] - y);
  check("an arrow starts at its grid point and points the way the air goes there, up the picture for air going up; air at the stream's speed gets an arrow 0.85 of the grid's step long at 1.6 times the stream, whatever the stream",
    A1.line && off(A1.tail, tail[0], tail[1]) < 1e-9 && off(A1.tip, tail[0] + 0.6 * long, tail[1] - 0.8 * long) < 1e-9 && A1.tip[1] < A1.tail[1] && A1.tip[0] > A1.tail[0] && off(A2.tail, tail[0], tail[1]) < 1e-9 && off(A2.tip, A1.tip[0], A1.tip[1]) < 1e-9,
    `from (${A1.tail.map((x) => x.toFixed(1)).join(", ")}) to (${A1.tip.map((x) => x.toFixed(1)).join(", ")}) on the canvas for air going up and to the right; ${off(A1.tip, A1.tail[0], A1.tail[1]).toFixed(2)} px long at the stream's speed`);
}
{
  const tabsFile = read("src/lib/tabs.js"), app = read("src/App.jsx"), panel = read("src/panels/WindTunnelPanel.jsx"), worker = read("src/panels/flow-lbm-worker.js");
  const BEFORE = ["Overview", "Mission", "Wing & Aero", "Propulsion", "Battery", "Performance", "Stability", "V-Tail", "Convergence", "Monte Carlo", "Certification", "Noise", "Cost", "Mission Builder", "Weather & Atmos", "OpenVSP",
    "Designs & References", "Collaboration", "V-n Diagram", "Design Space", "BEM Rotor", "Reg Tracker", "AI Assistant", "W&B Envelope", "Components", "Constraint Diagram", "Compare Layouts", "Uncertainty", "NASA VSP Models", "Build eVTOL"];
  const physics = TAB_GROUPS.find((g) => g.label === "Physics")?.tabs ?? [];
  check("Wind tunnel is tab 30, appended: the thirty tabs before it keep their numbers, so no ?tab= link moves; it closes the Physics group and App renders it",
    TABS.length === 31 && TABS[30] === "Wind tunnel" && TABS.slice(0, 30).join("|") === BEFORE.join("|") && physics[physics.length - 1] === 30 && physics.join() === "8,5,6,23,18,25,20,30" && TAB.WIND_TUNNEL === 30
    && TAB_GROUPS.filter((g) => g.tabs.includes(30)).length === 1 && /\{tab===30&&<WindTunnelTab \{\.\.\.tabCtx\}\/>\}/.test(app) && (app.match(/<WindTunnelTab\b/g) || []).length === 1
    && /^import \{ WindTunnelTab \} from "\.\/tabs\/WindTunnelTab\.jsx";\r?$/m.test(app) && /31 tabs/.test(tabsFile), `${TABS.length} tabs; Physics ${physics.join(",")}`);
  const code = panel.replace(/\/\*[\s\S]*?\*\//g, "");
  check("the page runs the solver in a worker of its own and ends it when the tab is left or the lattice changes; the worker file only passes messages to the session",
    /new Worker\(new URL\("\.\/flow-lbm-worker\.js", import\.meta\.url\), \{ type: "module" \}\)/.test(code) && /return \(\) => \{ w\.terminate\(\);/.test(code) && (code.match(/new Worker\(/g) || []).length === 1
    && /import \{ createSession \} from "\.\.\/engine\/flow-lbm\/session\.js";/.test(worker) && !/createD2Q9|step\(\)/.test(worker));
  check("it tells the worker each field was taken, stops the computing while the page is hidden, and starts paused for a reader who asked for less motion",
    /s\.worker\?\.postMessage\(\{ type: "ack" \}\)/.test(code) && /type: live\.current\.playing && !document\.hidden \? "run" : "pause"/.test(code) && /addEventListener\("visibilitychange", tell\)/.test(code)
    && /removeEventListener\("visibilitychange", tell\)/.test(code) && /useState\(\(\) => !stillWanted\(\)\)/.test(code) && /prefers-reduced-motion: reduce/.test(code) && /cancelAnimationFrame\(raf\)/.test(code));
  check("each frame it lays the kept picture of the smoke it is showing now on the stage, and strokes no line of smoke itself",
    /if \(v\.smokeOn\) drawSmoke\(cx, G, smokeLayer\(s, G, s\.smoke\)\);/.test(code) && !/\.stroke\(\)|lineTo\(/.test(code));
  check("the note on the pressure picture is shown with that picture only",
    /\{fieldKind === "pressure" && <div style=\{\{ \.\.\.note\(\), marginTop: 4 \}\} data-wt="pressure-note">\{PRESSURE_NOTE\}<\/div>\}/.test(code) && (code.match(/PRESSURE_NOTE/g) || []).length === 2 && DEFAULTS.field === "none");
  /* The section in flight (CHG-119, WindTunnelForces.jsx) prints the section's lift and drag at flight Reynolds number from
     the section solver; it neither imports nor reads the lattice, so no figure of it is the picture's. */
  const forces = read("src/panels/WindTunnelForces.jsx").replace(/\/\*[\s\S]*?\*\//g, "");
  check("no force is taken from the picture: the panel never reads the lattice solver's force and has no lift or drag figure of its own to print; The section in flight neither imports nor reads the lattice",
    !/forceX|forceY|\.force\b/.test(code) && !/forceX|forceY/.test(read("src/engine/flow-lbm/session.js"))
    && !/\bC[LD]\b|cl\b|cd\b|liftCoefficient|dragCoefficient/.test(code.replace(/clear|clip|clamp|client|close|cells?\b/g, ""))
    && !/flow-lbm|forceX|forceY|createD2Q9|createSmoke/.test(forces) && /from "\.\.\/lib\/wind-tunnel-forces\.js"/.test(forces) && /new URL\("\.\/section-flow-worker\.js"/.test(forces));
}
/* the tab, rendered: what a reader sees before the first field arrives */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".flow-lbm-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  writeFileSync(entry, `export { WindTunnelTab } from ${at("src/tabs/WindTunnelTab.jsx")};\nexport { WindTunnelMethod, WindTunnelNotes, angleWords, PRESSURE_NOTE } from ${at("src/panels/WindTunnelPanel.jsx")};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const mod = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const SR = runSizing(engineInputs({ ...DEFAULT_PARAMS }, null));
  /* the tab gets what App gives it (tabCtx): the sizing, the inputs, the display units (SI here) and the tab number */
  const render = (sr) => { const html = renderToStaticMarkup(React.createElement(mod.WindTunnelTab, { SR: sr, params: DEFAULT_PARAMS, U: makeUnits(false), tab: 30 })); return { html, t: text(html) }; };
  const r = render(SR), bare = render(null), own = /^NACA\s+(\d{4,5})$/i.exec(SR.selAF?.name ?? ""), startsWith = own ? `NACA ${own[1]}` : "NACA 2412";
  const part = (html, id) => (new RegExp(`data-wt="${id}"[^>]*>([\\s\\S]*?)</div>`).exec(html) ?? [])[1] ?? "";
  check("the sized wing has a Reynolds number and the picture's line names it beside its own", SR.Re_ > 1e5 && SR.Re_ < 1e8 && text(part(r.html, "banner")) === pictureBanner(1000, SR.Re_) && r.t.includes(`The sized wing flies at ${reynoldsWords(SR.Re_)}`)
    && text(part(bare.html, "banner")) === pictureBanner(1000, null), `wing Re ${Math.round(SR.Re_).toLocaleString("en-US")}: "${text(part(r.html, "banner"))}"`);
  check("the plate names the section in the tunnel, its angle and the picture's Reynolds number; the section is the sized wing's when that is a NACA 4- or 5-digit one, NACA 2412 otherwise",
    text(part(r.html, "plate")).includes(`${startsWith} · 6.0°`) && r.t.includes("2D · Reynolds number 1,000") && text(part(bare.html, "plate")).includes("NACA 2412 · 6.0°") && mod.angleWords(-4.5) === "−4.5°" && mod.angleWords(0) === "0.0°",
    `sized wing section: ${SR.selAF?.name}; the tunnel starts with ${startsWith}`);
  /* which section the tunnel starts with: sized wings whose section the generator makes or does not, and a layout that has no wing */
  const plateOf = (sr) => text(part(render(sr).html, "plate")), named = (sr, name) => ({ ...sr, selAF: { ...sr.selAF, name } });
  const wingless = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null)), wl = render(named(wingless, "NACA 4415"));
  check("the tunnel starts with the sized wing's own section when the generator makes it (4 or 5 digits) and with NACA 2412 when it does not; on a layout with no wing it starts with NACA 2412 whatever section the sizing names, and its line names no sized wing",
    plateOf(named(SR, "NACA 4415")).includes("NACA 4415 · 6.0°") && plateOf(named(SR, "NACA 23012")).includes("NACA 23012 · 6.0°") && plateOf(named(SR, "NACA 2400")).includes("NACA 2412 · 6.0°")
    && plateOf(named(SR, "NACA 65-415")).includes("NACA 2412 · 6.0°") && !(wingless.Re_ > 0) && text(part(wl.html, "plate")).includes("NACA 2412 · 6.0°") && plateOf(wingless).includes("NACA 2412 · 6.0°")
    && text(part(wl.html, "banner")) === pictureBanner(1000, null) && !/\b(NaN|undefined|Infinity|null)\b/.test(wl.t),
    `NACA 4415 -> ${plateOf(named(SR, "NACA 4415")).trim().slice(0, 9)}, NACA 23012 -> ${plateOf(named(SR, "NACA 23012")).trim().slice(0, 10)}, NACA 2400 -> ${plateOf(named(SR, "NACA 2400")).trim().slice(0, 9)}; the multicopter's sizing names ${wingless.selAF?.name} with no wing (Reynolds number ${wingless.Re_}) -> ${plateOf(wingless).trim().slice(0, 9)}`);
  const pressed = (html, name) => new RegExp(`aria-pressed="true"[^>]*>(?:<!-- -->)?[^<]*${name}`).test(html);
  check("the controls: four fields with smoke alone chosen, smoke lines on, pulsed smoke and arrows off, Pause, Reset flow, and how it is made",
    ["Smoke only", "Speed", "Pressure", "Vorticity", "Smoke lines", "Pulsed smoke", "Arrows", "Pause", "Reset flow", "How is this made?"].every((w) => r.t.includes(w)) && pressed(r.html, "Smoke only") && pressed(r.html, "Smoke lines")
    && !pressed(r.html, "Pulsed smoke") && !pressed(r.html, "Arrows") && !pressed(r.html, "Speed") && !r.html.includes('data-wt="legend"') && !r.html.includes('data-wt="method"') && !r.html.includes('data-wt="paused"'));
  check("the settings: the angle from -10 to 25 degrees by half degrees at 6, Reynolds numbers 500, 1,000 and 2,000, the three lattices, 12 to 48 nozzles at 28",
    /<input type="range" min="-10" max="25" step="0\.5"[^>]*value="6"/.test(r.html) && /<input type="range" min="12" max="48" step="2"[^>]*value="28"/.test(r.html)
    && ["500", "1,000", "2,000"].every((w) => new RegExp(`<option value="${w.replace(",", "")}"[^>]*>${w}</option>`).test(r.html)) && /<option value="1000" selected="">/.test(r.html) && /<option value="fast" selected="">288 × 120 cells \(fastest\)<\/option>/.test(r.html)
    && r.html.includes("384 × 160 cells") && r.html.includes("512 × 208 cells (sharpest)") && (r.html.match(/<option [^>]*selected=""/g) || []).length === 2 && new RegExp(`<input type="text"[^>]*value="${startsWith.slice(5)}"`).test(r.html));
  check("the canvas has a description for a reader who cannot see it, and the status line says what is being computed", new RegExp(`<canvas role="img"[^>]*aria-label="Smoke lines past ${startsWith} at 6\\.0° in a two-dimensional tunnel, at Reynolds number 1,000"`).test(r.html)
    && text(part(r.html, "status")).includes("288 × 120 cells") && text(part(r.html, "status")).includes("chord 41") && text(part(r.html, "status")).includes("step 0"));
  check("that note says what was measured: the pressure counted from the stream where it enters, unsettled for about seven chords of travel after a start, the waves damped away from the section; the tab as it opens, with no picture chosen, does not show it",
    mod.PRESSURE_NOTE.startsWith("The pressure is counted from the stream's own, where it enters the tunnel.") && mod.PRESSURE_NOTE.includes("for about seven chords of travel afterwards") && mod.PRESSURE_NOTE.includes("A start, or a large change of angle,")
    && mod.PRESSURE_NOTE.includes("away from the section the air is made to damp them")
    && SETTLING.early > 0.05 && SETTLING.early < 0.15 && SETTLING.late.length === 2 && SETTLING.late.every((v) => v < 0.03) && !r.html.includes("pressure-note") && !r.t.includes("pressure waves"));
  {
    /* the plates over the picture: in the test section's upper corners, so that no word of the circuit is under one; the
       line about the Reynolds number in a strip of its own under the picture (on a narrow screen it takes two rows) */
    const G = stageGeometry(1000, 288, 120, 1), style = (id) => (new RegExp(`<div style="([^"]*)" data-wt="${id}"`).exec(r.html) ?? [])[1] ?? "?";
    const panel = readFileSync(join(ROOT, "src/panels/WindTunnelPanel.jsx"), "utf8");
    check("the plates on the picture stand inside the test section's upper corners, 8 px in from its edges, the word that it is paused on its floor, and the picture's line is under the canvas, not laid over it",
      TEST_SECTION_HEIGHT === 0.78 && Math.abs(STAGE_INSET.side - G.x0 / G.W) < 1e-12 && Math.abs(STAGE_INSET.top - G.y0 / G.H) < 0.5 / G.H && Math.abs(STAGE_INSET.top - 0.11) < 1e-12
      && /position:absolute;[^"]*right:calc\(10% \+ 8px\);top:calc\(11% \+ 8px\)/.test(style("plate")) && /onStage\(\{ left: CORNER\.side, top: CORNER\.top, \.\.\.PLATE,[^\n]*data-wt="legend"/.test(panel)
      && /onStage\(\{ left: "50%", bottom: CORNER\.top, transform: "translateX\(-50%\)",[^\n]*data-wt="paused"/.test(panel)
      && style("picture") === "position:relative" && !/position/.test(style("banner")) && !/position/.test(style("stage"))
      && r.html.indexOf('data-wt="banner"') > r.html.indexOf('data-wt="plate"') && /<\/div><\/div><div style="[^"]*" data-wt="banner">/.test(r.html), `plate: ${style("plate").slice(0, 96)}`);
  }
  /* The section in flight is the one part of the tab that prints such figures (at flight Reynolds number, from the section
     solver); it alone is cut out here, from its own opening tag to its own closing tag, and the rest is read. */
  const closeOf = (html, from) => { const re = /<div\b|<\/div>/g; re.lastIndex = from; for (let d = 0, m; (m = re.exec(html));) if ((d += m[0] === "</div>" ? -1 : 1) === 0) return re.lastIndex; return -1; };
  const cutAt = r.html.lastIndexOf("<div", r.html.indexOf('data-wt="forces"')), cutTo = cutAt > 0 ? closeOf(r.html, cutAt) : -1;
  const rest = cutAt > 0 && cutTo > cutAt ? r.html.slice(0, cutAt) + r.html.slice(cutTo) : "", outside = text(rest);
  check("outside The section in flight the tab prints no lift, drag or moment figure", cutAt > 0 && cutTo > cutAt && outside.includes("Not the wing's numbers") && !/data-wt="forces/.test(rest)
    && !/\b(C[LDM]|c[ldm]|CLmax|L\/D)\b\s*[=:]?\s*-?\d/.test(outside) && !/\b(lift|drag|moment)\b[^.]{0,30}\b\d+\.\d+/.test(part(r.html, "status") + part(r.html, "plate") + part(r.html, "banner")));
  const notes = text(renderToStaticMarkup(React.createElement(mod.WindTunnelNotes, { reynolds: 1000, flightRe: SR.Re_ })));
  check("three cards say what to look for, and the third sends the reader to The section in flight for lift and drag", r.html.includes('data-wt="notes"') && ["What the smoke shows", "Letting go", "Not the wing's numbers"].every((w) => notes.includes(w) && r.t.includes(w))
    && notes.includes(`This picture is at a Reynolds number ${reynoldsGap(1000, SR.Re_)}.`) && notes.includes("take lift and drag from The section in flight under the controls, computed as the Wing & Aero tab's section polar is.")
    && text(renderToStaticMarkup(React.createElement(mod.WindTunnelNotes, { reynolds: 1000, flightRe: null }))).includes("This picture is at a Reynolds number far lower than flight."));
  const plan = tunnelPlan({ grid: "fast", reynolds: 2000 }), how = text(renderToStaticMarkup(React.createElement(mod.WindTunnelMethod, { plan, cells: 137, flightRe: SR.Re_ })));
  const c = CYLINDER_CHECK;
  check("asked how it is made, the page names the method, the lattice and the section's cells, the smooth walls and the extra viscosity", how.includes("lattice-Boltzmann method") && how.includes("a grid of 288 × 120 square cells")
    && how.includes("137 of them at this resolution") && how.includes("a stair half a cell deep") && how.includes("Zou and He, 1997") && how.includes("Ladd, 1994") && how.includes("2.9 chords apart, are smooth walls")
    && how.includes("an eddy viscosity in proportion to the local rate of strain")
    && how.includes("A line shows the smoke in it: fainter where the air has pulled it out long, stronger where it has bunched. The particles do not act on the flow.")
    && how.includes("pressure as the coefficient Cp, counted from the pressure of the stream where it enters, from −2.5 (suction) to +1;"));
  check("and it gives the cylinder benchmark's differences as measured, says there is no reference for a wing section here, and why no force is shown",
    how.includes(`With the cylinder only ${c.cells} cells across, the steady drag at Reynolds number 20 comes out ${c.steadyDrag.toFixed(1)} % high and the pressure difference across the cylinder ${Math.abs(c.steadyPressure).toFixed(1)} % low.`)
    && how.includes(`At Reynolds number 100 the eddies are shed at a frequency ${Math.abs(c.strouhal).toFixed(1)} % low, the drag peaks ${c.dragPeak.toFixed(1)} % high and the lift swings ${Math.abs(c.liftSwing).toFixed(1)} % less than the reference.`)
    && how.includes("There is no such reference here for a wing section at Reynolds number 2,000.") && how.includes(`Why no forces: the picture is at Reynolds number 2,000, ${reynoldsGap(2000, SR.Re_)}.`)
    && how.includes("are under the controls, in The section in flight: computed by the solver of the Wing & Aero tab's section polar, not read from this picture.") && how.includes("FeatFlow benchmark pages"), how.slice(how.indexOf("How far it has been checked"), how.indexOf("How far it has been checked") + 330));
} finally { rmSync(TMP, { recursive: true, force: true }); }

lap("end");
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("FLOW PICTURE GATE FAILED"); process.exit(1); }
console.log("FLOW PICTURE GATE PASSED");
