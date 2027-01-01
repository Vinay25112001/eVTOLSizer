/* =====================================================================
   THE FLOW ROUND A SECTION BY RANS, IN THE APP (CHG-126)
   =====================================================================
   src/lib/section-rans.js runs CHG-125's grid and CHG-124's solver for
   one section at one angle; src/panels/section-rans-worker.js runs it off
   the main thread; src/panels/SectionRansView.jsx is step 4 of the Wing &
   Aero tab's section panel. This gate checks:

   1. THE REQUEST: angles beyond 20 degrees, Reynolds numbers outside
      1e5 to 1e8 and missing outlines are refused with the reason.
   2. THE COMPUTATION is the verified one: on the TMR's NACA 0012 at its
      case (10 degrees, Re 6e6) the library gives CHG-125's pinned CL and
      CD exactly, so it sets up the grid and the solver as the gates that
      verified them did.
   3. WHAT IT HANDS THE VIEW:
      - every wall face sorted to its surface, each surface from the
        leading edge back;
      - the stagnation point on the lower surface at a positive angle, the
        suction peak on the upper, the two surfaces' pressures meeting at
        the trailing edge (the Kutta condition the viscous flow sets);
      - the pressure the view draws, integrated round the section, gives
        the solver's own pressure lift and drag;
      - the field in the picture's window, every cell reaching into it and
        the window covered, no hole left; the stream
        far from the section at the free-stream speed and pressure;
      - the units: q = rho V^2 / 2, p - p_inf = Cp q, |u| = speed V.
   4. THE WORKER: its steps, its answer, a refused outline and a refused
      request, as the view reads them.
   5. THE VIEW, rendered: step 4 in the tab after the polar, with the
      Reynolds number of step 2; the warning at a Reynolds number where a
      real boundary layer is mostly laminar; each state of a run; the
      results in the wing's units only at the wing's own Reynolds number;
      a new section mounts a new view, which clears the last run.
   6. PINS: the default design's section at 4 degrees, at its wing's
      cruise Reynolds number.

   Run:  node validation/section-rans.mjs
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SECTION_RANS, checkRequest, runSectionRans, inUnits } from "../src/lib/section-rans.js";
import { airfoilCgrid } from "../src/engine/rans/cgrid.js";
import { nacaPoints } from "../src/engine/section-flow/geometry.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let passes = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { passes++; console.log(`  PASS  ${name}${detail ? `   ${detail}` : ""}`); }
  else { fails.push(name); console.log(`  FAIL  ${name}${detail ? `   ${detail}` : ""}`); }
}
const e2 = (v) => v.toExponential(2);
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

// The TMR's NACA 0012, as validation/cgrid.mjs builds it (801 points, cosine-spaced, closed at x = 1)
const half = (x) => 0.594689181 * (0.298222773 * Math.sqrt(x) - 0.127125232 * x - 0.357907906 * x * x + 0.291984971 * x ** 3 - 0.105174696 * x ** 4);
const OX = [], OZ = [];
{ const M = 400, xs = []; for (let k = 0; k <= M; k++) xs.push(0.5 * (1 - Math.cos((Math.PI * k) / M)));
  for (let k = M; k >= 0; k--) { OX.push(xs[k]); OZ.push(-half(xs[k])); }
  for (let k = 1; k <= M; k++) { OX.push(xs[k]); OZ.push(half(xs[k])); } }

/* ── 1. The request ───────────────────────────────────────────────── */
console.log("1. The request");
{
  const ok = checkRequest({ x: OX, z: OZ, alphaDeg: 10, Re: 6e6 });
  const bad = [
    ["no outline", { x: null, z: null, alphaDeg: 4, Re: 6e6 }, /outline is missing/],
    ["21 degrees", { x: OX, z: OZ, alphaDeg: 21, Re: 6e6 }, /between -20° and 20°/],
    ["-20.5 degrees", { x: OX, z: OZ, alphaDeg: -20.5, Re: 6e6 }, /between -20° and 20°/],
    ["Re 5e4", { x: OX, z: OZ, alphaDeg: 4, Re: 5e4 }, /Reynolds number must be between 1e\+5 and 1e\+8/],
    ["Re 2e8", { x: OX, z: OZ, alphaDeg: 4, Re: 2e8 }, /Reynolds number must be between/],
    ["no Re", { x: OX, z: OZ, alphaDeg: 4, Re: NaN }, /Reynolds number must be between/],
  ].map(([n, q, re]) => { const r = checkRequest(q); return [n, !r.ok && re.test(r.error)]; });
  check("a request inside the limits is taken; each one outside is refused with its reason", ok.ok && bad.every((b) => b[1]), bad.filter((b) => !b[1]).map((b) => b[0]).join(", ") || "6 refused");
  const edge = checkRequest({ x: OX, z: OZ, alphaDeg: 20, Re: 1e5 }).ok && checkRequest({ x: OX, z: OZ, alphaDeg: -20, Re: 1e8 }).ok;
  check("the limits themselves are inside", edge);
}

/* ── 2. The computation ───────────────────────────────────────────── */
console.log("\n2. The computation is the verified one");
const t0 = Date.now();
const R = runSectionRans({ x: OX, z: OZ, alphaDeg: 10, Re: 6e6 });
const runMs = Date.now() - t0;   // wall-clock, printed in ms for the report's normaliser (CHG-149)
// CHG-125's pins (validation/cgrid.mjs), from the same outline, grid and case
const C125 = { CL: 1.065497122, CD: 0.01409314974 };
check("the TMR's NACA 0012 at 10 degrees, Re 6e6, converges", R.ok && R.converged, R.ok ? `${R.iterations} steps, ${runMs} ms` : R.error);
check("CL and CD are CHG-125's pins for the same case (to 1e-8)", R.ok && near(R.coefficients.CL, C125.CL, 1e-8) && near(R.coefficients.CD, C125.CD, 1e-8),
  R.ok ? `CL ${R.coefficients.CL.toPrecision(10)}, CD ${R.coefficients.CD.toPrecision(10)}` : "");
check("the grid is the default one: 225 x 65, 14,336 cells, no repair", R.ok && R.grid.NI === 225 && R.grid.NJ === 65 && R.grid.nCells === 14336 && R.grid.repairs === 0);

/* ── 3. What it hands the view ────────────────────────────────────── */
console.log("\n3. What it hands the view");
const G = airfoilCgrid(OX, OZ);
{
  const { upper: U, lower: L } = R;
  const n = G.iTEu - G.iTEl, ordered = (s, d) => s.every((p, k) => k === 0 || p.i - s[k - 1].i === d);
  check("every wall face is on one surface, 64 and 64, each from the leading edge to the trailing edge", U.length + L.length === n && U.length === 64 && L.length === 64
    && U[0].i === G.iLE && L[0].i === G.iLE - 1 && ordered(U, 1) && ordered(L, -1) && U.at(-1).i === G.iTEu - 1 && L.at(-1).i === G.iTEl,
    `${U.length} + ${L.length} of ${n}; upper i ${U[0].i}..${U.at(-1).i}, lower ${L[0].i}..${L.at(-1).i}`);
  const all = [...U, ...L], top = all.reduce((a, b) => (b.cp > a.cp ? b : a)), low = all.reduce((a, b) => (b.cp < a.cp ? b : a));
  check("at +10 degrees the stagnation point is on the lower surface within 5 % of the chord of the nose, Cp near 1; the suction peak on the upper", L.includes(top) && top.x < 0.05 && top.cp > 0.97 && top.cp <= 1
    && U.includes(low) && low.x < 0.02 && low.cp < -4,
    `stagnation Cp ${top.cp.toFixed(4)} at x ${top.x.toExponential(2)} (lower), suction ${low.cp.toFixed(3)} at x ${low.x.toExponential(2)} (upper)`);
  const dTE = Math.abs(U.at(-1).cp - L.at(-1).cp);
  check("the two surfaces' pressures meet at the trailing edge (within 0.05)", dTE < 0.05, `upper ${U.at(-1).cp.toFixed(4)}, lower ${L.at(-1).cp.toFixed(4)}`);
  check("the upper surface lies above the lower at mid-chord", U.find((p) => p.x > 0.5).y > 0.05 && L.find((p) => p.x > 0.5).y < -0.05);
  // -sum Cp n ds over the faces the view draws, n out of the body (towards j = 1), in the free stream's axes
  const P = (i, j) => i + j * G.NI, a = (10 * Math.PI) / 180;
  let fx = 0, fy = 0;
  for (const f of all) {
    const ax = G.x[P(f.i, 0)], ay = G.y[P(f.i, 0)], bx = G.x[P(f.i + 1, 0)], by = G.y[P(f.i + 1, 0)];
    let nx = by - ay, ny = -(bx - ax);
    if (nx * (G.x[P(f.i, 1)] - ax) + ny * (G.y[P(f.i, 1)] - ay) < 0) { nx = -nx; ny = -ny; }
    fx -= f.cp * nx; fy -= f.cp * ny;
  }
  const CLp = fy * Math.cos(a) - fx * Math.sin(a), CDp = fx * Math.cos(a) + fy * Math.sin(a);
  check("the drawn pressure, integrated round the section, is the solver's pressure lift and drag (to 1e-9)", near(CLp, R.coefficients.CLp, 1e-9) && near(CDp, R.coefficients.CDp, 1e-9),
    `CLp ${CLp.toFixed(8)} against ${R.coefficients.CLp.toFixed(8)}, CDp ${CDp.toFixed(8)} against ${R.coefficients.CDp.toFixed(8)}`);
  // cf is signed from the leading edge back: positive where the wall flow runs to the trailing edge
  const cfPos = U.filter((p) => p.x > 0.05 && p.x < 0.95).every((p) => p.cf > 0) && L.filter((p) => p.x > 0.05 && p.x < 0.95).every((p) => p.cf > 0);
  check("the skin friction, signed from the nose back, is positive along both surfaces from 5 % to 95 % of the chord (attached at 10 degrees)", cfPos);
  const kTop = L.indexOf(top), kTurn = L.findIndex((p) => p.cf > 0), backAhead = L.slice(0, kTurn).every((p) => p.cf < 0) && U.every((p) => p.x > 0.95 || p.cf > 0);
  check("on the lower surface the wall flow runs forward, round the nose, ahead of the stagnation point and back behind it: cf turns there", kTurn > 0 && Math.abs(kTurn - kTop) <= 1 && backAhead,
    `cf turns at face ${kTurn} from the nose, Cp is highest at face ${kTop}`);
}
{
  const F = R.field, w = SECTION_RANS.window, nc = F.cp.length;
  let inside = true, valid = F.quads.length === 4 * nc && F.speed.length === nc;
  for (let c = 0; c < nc; c++) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      const q = F.quads[4 * c + k]; if (!(q >= 0 && q < F.xs.length)) { valid = false; continue; }
      x0 = Math.min(x0, F.xs[q]); x1 = Math.max(x1, F.xs[q]); y0 = Math.min(y0, F.ys[q]); y1 = Math.max(y1, F.ys[q]);
    }
    if (x1 < w.x0 || x0 > w.x1 || y1 < w.y0 || y0 > w.y1) inside = false;
  }
  check("every cell sent for the picture reaches into its window, each a quad of points sent with it", nc > 3000 && inside && valid, `${nc} cells, ${F.xs.length} points`);
  // The picture paints its background in the speed ramp's "at rest" and then the cells: a part of the window no cell
  // covers would read as still air. Every point of a 65 x 41 lattice across the window lies in a cell sent, or in the
  // section itself (crossing-number tests on the cells' quads and on the outline).
  const inPoly = (px, py, X, Y, n) => { let o = false; for (let i = 0, j = n - 1; i < n; j = i++) if ((Y[i] > py) !== (Y[j] > py) && px < X[j] + (X[i] - X[j]) * (py - Y[j]) / (Y[i] - Y[j])) o = !o; return o; };
  const qx = new Float64Array(4), qy = new Float64Array(4);
  let holes = 0, inSection = 0, firstHole = "";
  for (let a = 0; a < 65; a++) for (let b = 0; b < 41; b++) {
    const px = w.x0 + (w.x1 - w.x0) * (a + 0.5) / 65, py = w.y0 + (w.y1 - w.y0) * (b + 0.5) / 41;
    if (inPoly(px, py, OX, OZ, OX.length)) { inSection++; continue; }
    let hit = false;
    for (let c = 0; c < nc && !hit; c++) {
      for (let k = 0; k < 4; k++) { qx[k] = F.xs[F.quads[4 * c + k]]; qy[k] = F.ys[F.quads[4 * c + k]]; }
      if (px < Math.min(qx[0], qx[1], qx[2], qx[3]) || px > Math.max(qx[0], qx[1], qx[2], qx[3]) || py < Math.min(qy[0], qy[1], qy[2], qy[3]) || py > Math.max(qy[0], qy[1], qy[2], qy[3])) continue;
      hit = inPoly(px, py, qx, qy, 4);
    }
    if (!hit) { holes++; if (!firstHole) firstHole = `(${px.toFixed(3)}, ${py.toFixed(3)})`; }
  }
  check("the cells cover the whole window: no point of a 65 x 41 lattice outside the section is left unpainted", holes === 0 && inSection > 5,
    `${holes} holes${firstHole ? ", the first at " + firstHole : ""}; ${inSection} points in the section`);
  // Ahead of the nose there is no boundary layer and no wake: the flow keeps its total pressure, p + rho |u|^2 / 2 =
  // p_inf + rho V^2 / 2, so Cp = 1 - (|u| / V)^2 cell by cell. This holds the picture's pressure and speed to each other
  // and to the free stream's scale.
  let worst = 0, n = 0, slow = Infinity;
  for (let c = 0; c < nc; c++) {
    let cx = 0; for (let k = 0; k < 4; k++) cx += F.xs[F.quads[4 * c + k]] / 4;
    if (cx < -0.05) { n++; worst = Math.max(worst, Math.abs(F.cp[c] + F.speed[c] ** 2 - 1)); slow = Math.min(slow, F.speed[c]); }
  }
  check("ahead of the nose the picture's pressure and speed keep the total pressure: Cp = 1 - (|u|/V)^2 to 0.01", n > 300 && worst < 0.01 && slow < 0.8,
    `${n} cells, worst ${e2(worst)}; the slowest ${slow.toFixed(3)} of the stream`);
  let maxCp = -Infinity; for (let c = 0; c < nc; c++) maxCp = Math.max(maxCp, F.cp[c]);
  check("no cell's pressure stands above the stagnation pressure (Cp at most 1)", maxCp <= 1.0005, `largest Cp ${maxCp.toFixed(5)}`);
}
{
  const u = inUnits({ V: 67, rho: 1.11164 });
  check("units: q = rho V^2 / 2, p - p_inf = Cp q, tau = cf q, |u| = speed V; no units without both", u.q === 0.5 * 1.11164 * 67 * 67 && u.pressure(-1.5) === -1.5 * u.q
    && u.shear(0.003) === 0.003 * u.q && u.speed(1.2) === 1.2 * 67 && inUnits({ V: 0, rho: 1 }) === null && inUnits({ V: 50, rho: NaN }) === null, `q ${u.q.toFixed(3)} Pa`);
}

/* ── 4. The worker ────────────────────────────────────────────────── */
console.log("\n4. The worker");
{
  const sent = [];
  globalThis.self = { postMessage: (m, transfer) => sent.push({ m, transfer }) };
  await import("../src/panels/section-rans-worker.js");
  const ask = (job) => { sent.length = 0; self.onmessage({ data: { job } }); return sent.map((s) => s.m); };
  const a = ask({ x: OX, z: OZ, alphaDeg: 10, Re: 6e6, maxIter: 125, every: 50 });
  const steps = a.filter((m) => m.type === "step").map((m) => m.step), done = a.at(-1);
  check("a run: a step message every 50 steps and at the last, then the answer", JSON.stringify(steps) === "[50,100,125]" && done.type === "done" && done.result.iterations === 125
    && done.result.converged === false && a.slice(0, -1).every((m) => m.type === "step" && m.norms.length === 4), `steps ${JSON.stringify(steps)}, then ${done.type}`);
  const tr = sent.at(-1).transfer;
  check("the picture's arrays are handed over, not copied", Array.isArray(tr) && tr.length === 5 && tr.every((b) => b instanceof ArrayBuffer));
  const thick = OZ.map((z, i) => (i < 400 ? z - 0.006 * OX[i] : i > 400 ? z + 0.006 * OX[i] : z));
  const b = ask({ x: OX, z: thick, alphaDeg: 4, Re: 6e6 });
  check("an outline the grid refuses: one message, refused, with the reason", b.length === 1 && b[0].type === "refused" && /1\.20 % of the chord thick/.test(b[0].message), b[0]?.message?.slice(0, 80));
  const c = ask({ x: OX, z: OZ, alphaDeg: 30, Re: 6e6 });
  check("a request outside the limits: one message, an error, with the reason", c.length === 1 && c[0].type === "error" && /between -20° and 20°/.test(c[0].message), c[0]?.message);
  delete globalThis.self;
}

/* ── 5. The view, rendered ────────────────────────────────────────── */
console.log("\n5. The view, rendered");
const P = { ...DEFAULT_PARAMS }, SR = runSizing(engineInputs(P, null));
const TMP = mkdtempSync(join(ROOT, "node_modules", ".section-rans-"));
let PIN_RUN = null;
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), f = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, `export { WingAeroTab } from ${f("src/tabs/WingAeroTab.jsx")};
export { SectionRansView, RansResult, RansStatus, wingUnits, settledShare, polarRowAt, nextRun } from ${f("src/panels/SectionRansView.jsx")};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) }, external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const M = await import(pathToFileURL(outfile).href);
  const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
  const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²", wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
  const noop = () => {}, el = React.createElement;
  const text = (h) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const html = renderToStaticMarkup(el(M.WingAeroTab, { SR, params: P, U, TTP: {}, tab: 2, customAFData: null, customAFError: null, customAirfoilInput: "", setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
  const t = text(html), re = `${(SR.Re_ / 1e6).toFixed(2)}×10⁶`;
  check("step 4 is in the section panel, after the polar's Compute button and before the paste box, with its own button", html.includes('data-rans="view"')
    && html.indexOf('data-sf="compute"') < html.indexOf('data-rans="view"') && html.indexOf('data-rans="view"') < html.indexOf("Custom Airfoil — Paste") && t.includes("4 · The flow round it, by RANS, at one angle")
    && html.includes('data-rans="compute"') && t.includes("Compute the flow"));
  check("it takes the Reynolds number of step 2 (the sized wing's), and says what is computed and what is left out", t.includes(`Re ${re} (step 2)`) && t.includes("14,336 cells")
    && t.includes("turbulent from the leading edge and incompressible: the Mach number is not used"), `Re ${re}`);
  const view = (Re) => text(renderToStaticMarkup(el(M.SectionRansView, { section: { ok: true, label: "NACA 0012", x: OX, z: OZ }, Re, units: null, polar: null, TTP: {} })));
  const lo = view(5e5), hi = view(2e6), none = view(NaN);
  check("below Re 1e6 it warns that a real boundary layer is mostly laminar there and this drag too high; not above", lo.includes("much of a real section's boundary layer is laminar") && lo.includes("its drag is too high")
    && !hi.includes("is laminar"));
  check("with no Reynolds number it names the problem and the button stays off", none.includes("The Reynolds number must be between") && /data-rans="compute"[^>]*disabled|disabled[^>]*data-rans="compute"/.test(renderToStaticMarkup(el(M.SectionRansView, { section: { ok: true, label: "x", x: OX, z: OZ }, Re: NaN, units: null, polar: null, TTP: {} }))));
  const st = (run) => text(renderToStaticMarkup(el(M.RansStatus, { run })));
  const running = st({ state: "running", step: 120, first: 0.3, now: 2.1e-5 }), stopped = st({ state: "stopped", step: 340 });
  const unsettled = st({ state: "unsettled", asked: { alpha: 18 }, result: { iterations: 3000, diverged: false } }), diverged = st({ state: "unsettled", asked: { alpha: 18 }, result: { iterations: 412, diverged: true } });
  const refused = st({ state: "refused", message: "The trailing edge is 1.20 % of the chord thick." });
  check("each state of a run says where it stands: running, stopped, not settled, diverged, refused", running.includes("step 120; the continuity residual 2.1e-5, settled below 1e-10")
    && stopped.includes("Stopped after 340 steps. A stopped run gives no answer.") && unsettled.includes("The flow did not settle in 3,000 steps at 18°: no steady answer, so no lift or drag is given")
    && diverged.includes("The computation diverged at 18°") && refused.includes("1.20 % of the chord thick"));
  check("the progress bar runs on the residual's fall, log scale, from the first step to the tolerance", M.settledShare(1e-1, 1e-1) === 0 && Math.abs(M.settledShare(1e-1, 10 ** -5.5) - 0.5) < 1e-12
    && M.settledShare(1e-1, 1e-11) === 1 && M.settledShare(null, 1e-3) === 0);
  // the default design's section, at 4 degrees and its wing's cruise Re: the answer a user sees first
  const sel = /^NACA\s+(\d{4,5})$/i.exec(SR.selAF?.name ?? "")?.[1] ?? "2412", g = nacaPoints(sel);
  PIN_RUN = { sel, r: runSectionRans({ x: g.x, z: g.z, alphaDeg: 4, Re: SR.Re_ }) };
  const units = M.wingUnits(SR, P.vCruise), r = PIN_RUN.r;
  check("the wing's units come from the sizing: its cruise speed, air, mean chord and Reynolds number", units && units.V === P.vCruise && units.rho === SR.rhoCr && units.chord === SR.MAC && units.Re === SR.Re_
    && Math.abs(units.q - 0.5 * SR.rhoCr * P.vCruise ** 2) < 1e-9, units ? `V ${units.V} m/s, rho ${units.rho} kg/m³, chord ${units.chord} m, q ${units.q.toFixed(1)} Pa` : "none");
  const res = (asked, polar) => text(renderToStaticMarkup(el(M.RansResult, { result: r, asked, units, polar, TTP: {} })));
  const at = res({ label: `NACA ${sel}`, alpha: 4, Re: SR.Re_ }, { cl: 0.71234, cd: 0.00612 }), off = res({ label: `NACA ${sel}`, alpha: 4, Re: 3e6 }, null);
  const q = 0.5 * SR.rhoCr * P.vCruise ** 2, L1 = Math.round(r.coefficients.CL * q * SR.MAC).toLocaleString("en-US");
  check("at the wing's own Re the results are also in its units: q in Pa, lift and drag per metre of span", at.includes(`the dynamic pressure q is ${Math.round(q).toLocaleString("en-US")} Pa`)
    && at.includes(`per metre of span the lift is ${L1} N`) && at.includes(`${(1.8 * P.vCruise).toFixed(0)} m/s (1.8 × the stream)`), `q ${q.toFixed(1)} Pa, lift ${L1} N/m`);
  check("at another Re they stay coefficients, and it says why", off.includes(`Re 3.00×10⁶ is not the sized wing's cruise Re ${re}, so the results stay as coefficients`) && !off.includes("dynamic pressure q is"));
  check("the coefficients shown are the run's, and the panel method's at the same angle beside them when the polar has it", at.includes(`CL · lift ${r.coefficients.CL.toFixed(4)}`) && at.includes(`CD · drag ${r.coefficients.CD.toFixed(5)}`)
    && at.includes("The panel method above at the same angle and Re, with transition: CL 0.7123, CD 0.00612") && !off.includes("panel method above"));
  const pol = (rows, Re = 6e6) => ({ Re, Ma: 0.2, rows });
  check("the polar's row is taken only at the same angle and Reynolds number, and only if it converged", M.polarRowAt(pol([{ alpha: 4, cl: 1, converged: true }]), 4, 6e6)?.cl === 1
    && M.polarRowAt(pol([{ alpha: 4, cl: 1, converged: true }]), 4, 6e6).Ma === 0.2 && M.polarRowAt(pol([{ alpha: 4.5, cl: 1, converged: true }]), 4, 6e6) === null
    && M.polarRowAt(pol([{ alpha: 4, cl: 1, converged: true }], 3e6), 4, 6e6) === null && M.polarRowAt(pol([{ alpha: 4, converged: false }]), 4, 6e6) === null && M.polarRowAt(null, 4, 6e6) === null);
  // the run's states, message by message, as the view keeps them
  const go = { state: "running", asked: { alpha: 4 }, step: 0, first: null, now: null };
  const s1 = M.nextRun(go, { type: "step", step: 10, norms: [0.2, 1, 1, 1] }), s2 = M.nextRun(s1, { type: "step", step: 20, norms: [0.01, 1, 1, 1] });
  const fin = (converged) => M.nextRun(s2, { type: "done", result: { converged } }), halted = { state: "stopped", step: 20 };
  check("a run's states: steps keep the first residual and the latest; a settled answer is done, an unsettled one is not; refused and failed; a stopped run takes no more messages",
    s2.step === 20 && s2.first === 0.2 && s2.now === 0.01 && fin(true).state === "done" && fin(false).state === "unsettled" && fin(true).asked === go.asked
    && M.nextRun(s2, { type: "refused", message: "m" }).state === "refused" && M.nextRun(s2, { type: "error", message: "m" }).state === "failed"
    && M.nextRun(halted, { type: "done", result: { converged: true } }) === halted);
  const resHtml = renderToStaticMarkup(el(M.RansResult, { result: r, asked: { label: "x", alpha: 4, Re: SR.Re_ }, units, polar: null, TTP: {} }));
  check("the Cp and cf charts, each with both surfaces named, and the flow picture with its speed / pressure choice", ['data-rans="chart-cp"', 'data-rans="chart-cf"', 'data-rans="picture"', 'data-rans="show-speed"', 'data-rans="show-pressure"'].every((s) => resHtml.includes(s))
    && (text(resHtml).match(/upper surface lower surface/g) ?? []).length === 2);
  // a new section mounts a new view (which stops its worker and clears its run), keyed by the section itself
  const panel = readFileSync(join(ROOT, "src/panels/SectionFlowPanel.jsx"), "utf8").replace(/\r\n/g, "\n"), ransSrc = readFileSync(join(ROOT, "src/panels/SectionRansView.jsx"), "utf8");
  check("a new section mounts a new view: the panel keys it by the section's kind, name and points", panel.includes("<SectionRansView key={ransKey}")
    && panel.includes("const ransKey = section.ok ? `${section.kind}|${section.label}|${section.x.length}|${section.x[1]}|${section.z[1]}` : \"none\";"));
  check("the view ends its worker when it unmounts, and reads no message from a run it stopped", ransSrc.includes("useEffect(() => stopWorker, []);") && (ransSrc.match(/if \(worker\.current !== w\) return;/g) ?? []).length === 2);
} finally { rmSync(TMP, { recursive: true, force: true }); }

/* ── 6. Pins ──────────────────────────────────────────────────────── */
console.log("\n6. Regression pins (CHG-126's numbers)");
{
  const PIN = { sel: "2412", CL: 0.6596153089, CD: 0.009706089517 };
  const r = PIN_RUN?.r;
  check(`the default design's section (NACA ${PIN_RUN?.sel}) at 4 degrees, its wing's cruise Re: converged, CL and CD pinned`, !!r && r.converged && PIN_RUN.sel === PIN.sel
    && near(r.coefficients.CL, PIN.CL, 1e-6) && near(r.coefficients.CD, PIN.CD, 1e-6), r ? `${r.iterations} steps, CL ${r.coefficients.CL.toPrecision(10)}, CD ${r.coefficients.CD.toPrecision(10)}` : "");
}

console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("SECTION RANS GATE FAILED"); process.exit(1); }
console.log("SECTION RANS GATE PASSED");
