/* =====================================================================
   THE FLOW ROUND A SECTION BY RANS (CHG-126)
   =====================================================================
   One angle of attack, one Reynolds number: the section's C-grid
   (engine/rans/cgrid.js, CHG-125), the steady incompressible RANS
   equations with the Spalart-Allmaras model solved on it
   (engine/rans/rans2d.js, CHG-124), and what the views draw: lift and
   drag with their pressure and friction parts, the pressure coefficient
   and skin friction along each surface, and the flow near the section.
   Adds no physics: it calls the two modules and sorts their results.

   UNITS: the solver works in chords and free-stream units. inUnits()
   turns its numbers into the wing's: pressures and shear stresses in Pa
   as coefficient x q (q = rho V^2 / 2), speeds in m/s as fraction x V.
   ===================================================================== */
import { airfoilCgrid, gridQuality } from "../engine/rans/cgrid.js";
import { BC, buildMesh, makeSolver, solveSteady, forceCoefficients, wallDistribution, cgridBC } from "../engine/rans/rans2d.js";

export const SECTION_RANS = Object.freeze({
  maxIter: 3000,             // the CHG-124 airfoil runs converged in 600 to 1,000 steps at 225 x 65
  alphaMax: 20,              // degrees either way: beyond, a steady answer is not to be expected
  ReMin: 1e5, ReMax: 1e8,    // the model is fully turbulent; below about 1e6 a real section's flow is partly laminar
  ReLaminarWarn: 1e6,
  window: Object.freeze({ x0: -0.6, x1: 2.0, y0: -0.8, y1: 0.8 }),   // the field sent for the picture, in chords
});

/** Checks the request: { x, z } an outline, alphaDeg, Re. Returns { ok, error } */
export function checkRequest({ x, z, alphaDeg, Re }) {
  if (!x || !z || x.length !== z.length || x.length < 10) return { ok: false, error: "The section's outline is missing." };
  if (!Number.isFinite(alphaDeg) || Math.abs(alphaDeg) > SECTION_RANS.alphaMax) return { ok: false, error: `The angle must be between -${SECTION_RANS.alphaMax}° and ${SECTION_RANS.alphaMax}°.` };
  if (!Number.isFinite(Re) || Re < SECTION_RANS.ReMin || Re > SECTION_RANS.ReMax) return { ok: false, error: `The Reynolds number must be between ${SECTION_RANS.ReMin.toExponential(0)} and ${SECTION_RANS.ReMax.toExponential(0)}.` };
  return { ok: true };
}

/** The whole computation. onIter(step, norms) as solveSteady gives it. Returns
 *  { ok: false, error } when the outline cannot be gridded, else { ok: true, converged, diverged, iterations, norms,
 *  coefficients: { CL, CD, CDp, CDv, CLp }, upper: [{ x, y, cp, cf }], lower: [...], grid: { NI, NJ, nCells, repairs, gap },
 *  field } with the surfaces ordered from the leading edge to the trailing edge. */
export function runSectionRans({ x, z, alphaDeg, Re, maxIter = SECTION_RANS.maxIter, onIter, grid: gridOptions } = {}) {
  const asked = checkRequest({ x, z, alphaDeg, Re });
  if (!asked.ok) return asked;
  const G = airfoilCgrid(x, z, gridOptions);
  if (!G.ok) return { ok: false, error: G.error, refused: true };
  const a = (alphaDeg * Math.PI) / 180;
  const mesh = buildMesh(G, cgridBC(G));
  const s = makeSolver(mesh, { nu: 1 / Re, uInf: Math.cos(a), vInf: Math.sin(a) });
  const r = solveSteady(s, { maxIter, onIter });
  s.residual(false);
  const c = forceCoefficients(s, a);
  const { upper, lower } = splitWall(G, withShearDirection(mesh, wallDistribution(s)));
  const q = gridQuality(G);
  return {
    ok: true, converged: r.converged, diverged: !!r.diverged, iterations: r.iterations, norms: r.norms,
    coefficients: { CL: c.CL, CD: c.CD, CDp: c.CDp, CDv: c.CDv, CLp: c.CLp },
    upper, lower,
    grid: { NI: G.NI, NJ: G.NJ, nCells: (G.NI - 1) * (G.NJ - 1), repairs: G.repairs, gap: G.gap, cosWall: q.cosWall },
    field: fieldIn(G, s, SECTION_RANS.window),
  };
}

/* The wall faces are the grid's j = 0 segments from the lower trailing edge (iTEl) to the upper (iTEu). Each face is
   matched to its segment by its mid-point; the lower surface is the segments before the leading edge point. */
/* The solver's wallTau is the viscous stress on the fluid's side of each wall face, along (Sy, -Sx)/|S| (rans2d.js: the
   face's viscous flux with the area vector out of the fluid cell). The shear the flow puts on the wall is its opposite.
   Each face gets that unit vector, in the order wallDistribution lists the faces, so splitWall can turn the wall's shear
   to the direction from the leading edge back. On the TMR flat plate this gives wallTau itself: the vector runs
   against the flow there, so the solver's plate cf, checked against the TMR's, is positive. */
export function withShearDirection(mesh, faces) {
  let k = 0;
  for (let f = 0; f < mesh.nf; f++) if (mesh.type[f] === BC.WALL) {
    const S = Math.hypot(mesh.Sx[f], mesh.Sy[f]), w = faces[k++];
    if (!w || w.x !== mesh.xm[f] || w.y !== mesh.ym[f]) throw new Error("wall faces out of order");
    w.tx = mesh.Sy[f] / S; w.ty = -mesh.Sx[f] / S;
  }
  if (k !== faces.length) throw new Error("wall faces out of order");
  return faces;
}

/* The wall faces by surface, each from the leading edge back. cf is signed along that direction: positive where the
   flow next to the wall runs towards the trailing edge, negative where it runs back (ahead of the stagnation point on
   the surface below it, and in a separated region). */
export function splitWall(G, faces) {
  const { x, y, iTEl, iTEu, iLE } = G;
  const key = (px, py) => `${Math.round(px * 1e9)},${Math.round(py * 1e9)}`;
  const seg = new Map();
  for (let i = iTEl; i < iTEu; i++) seg.set(key(0.5 * (x[i] + x[i + 1]), 0.5 * (y[i] + y[i + 1])), i);
  const upper = [], lower = [];
  let missed = 0;
  for (const f of faces) {
    const i = seg.get(key(f.x, f.y));
    if (i === undefined) { missed++; continue; }
    const back = i < iLE ? -1 : 1, bx = back * (x[i + 1] - x[i]), by = back * (y[i + 1] - y[i]);
    (i < iLE ? lower : upper).push({ i, x: f.x, y: f.y, cp: f.cp, cf: f.tx * bx + f.ty * by >= 0 ? -f.cf : f.cf });
  }
  if (missed || upper.length + lower.length !== iTEu - iTEl) throw new Error(`wall faces not matched to the grid (${missed} missed)`);
  lower.sort((p, q) => q.i - p.i);           // from the leading edge back
  upper.sort((p, q) => p.i - q.i);
  return { upper, lower };
}

/* The cells that reach into the window (any part of a cell inside it; the picture clips them at its edges, so a large
   cell across an edge leaves no hole): their corner points (as one index list into xs, ys) and their pressure
   coefficient and speed, for the picture. Quads in grid order, so the picture needs no triangulation. */
export function fieldIn(G, s, w) {
  const { NI, NJ, x, y } = G, nci = NI - 1, q = 0.5 * (s.o.uInf ** 2 + s.o.vInf ** 2), U = Math.sqrt(2 * q);
  const P = (i, j) => i + j * NI;
  const used = new Int32Array(NI * NJ).fill(-1), xs = [], ys = [], quads = [], cp = [], speed = [];
  const pt = (k) => { if (used[k] < 0) { used[k] = xs.length; xs.push(x[k]); ys.push(y[k]); } return used[k]; };
  for (let j = 0; j < NJ - 1; j++) for (let i = 0; i < nci; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    if (Math.max(x[a], x[b], x[c], x[d]) < w.x0 || Math.min(x[a], x[b], x[c], x[d]) > w.x1
      || Math.max(y[a], y[b], y[c], y[d]) < w.y0 || Math.min(y[a], y[b], y[c], y[d]) > w.y1) continue;
    const k = i + j * nci;
    quads.push(pt(a), pt(b), pt(c), pt(d));
    cp.push(s.p[k] / q);
    speed.push(Math.hypot(s.u[k], s.v[k]) / U);
  }
  return { xs: Float64Array.from(xs), ys: Float64Array.from(ys), quads: Int32Array.from(quads), cp: Float64Array.from(cp), speed: Float64Array.from(speed) };
}

/** The coefficients in the wing's units: { V } in m/s, { rho } in kg/m^3. p - p_inf = cp q, tau_w = cf q, |u| = speed V. */
export function inUnits({ V, rho }) {
  if (!(V > 0) || !(rho > 0)) return null;
  const q = 0.5 * rho * V * V;
  return { q, pressure: (cp) => cp * q, shear: (cf) => cf * q, speed: (f) => f * V };
}
