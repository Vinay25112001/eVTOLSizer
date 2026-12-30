/* =====================================================================
   TREFFTZ-PLANE GATE (CHG-127)
   =====================================================================
   src/engine/vlm/trefftz.js finds the induced drag of a nonplanar
   lifting system, and the loading that makes it least, in the Trefftz
   plane by J. A. Blackwell Jr.'s method (NASA SP-405, 1976, pp. 49-70).
   This gate holds:

   1. THE ELEMENTS: centre, half-width and slope of each segment; a
      segment of no width refused.
   2. EXACT ANSWERS (C. D. Cone Jr., NASA TR R-139, 1962, pp. 19-21, by
      conformal mapping): a semicircular arc of the flat wing's span has
      k = 1.5, a full circle k = 2. The arc bowed down equals the arc
      bowed up.
   3. THE ELLIPTIC WING: with the elliptic loading, e -> 1, the lift
      -> pi/4 of the unit loading, the centre of pressure -> 4/(3 pi) of
      the semispan; at elements 0.01 of the semispan wide e is high by
      about 0.5 %, as Blackwell found (p. 59); the least-drag loading of
      the flat wing is the ellipse.
   4. THE BIPLANE (Blackwell p. 59): AR 8, equal spans, gap half the
      span, optimally loaded: his 1.6307 at elements 0.0125 b/2 wide;
      the limit under refinement against Durand's 1.6260.
   5. LUNDRY'S FENCES (J. L. Lundry, NASA CR-1218, 1968, fig. 5, by
      Schwarz-Christoffel mapping): k of a wing with a vertical fence of
      length l at eta of the semispan, eta 1, 0.85 and 0.5, l/s 0.1-0.5,
      each within the plot's reading.
   6. MUNK'S MINIMUM: a change of the least-drag loading that keeps the
      lift raises the drag; every loading has a positive drag; e does not
      depend on AR, the drag goes as 1/AR; the order of the elements
      does not matter.
   7. CONE'S END PLATES (fig. 30, an electrolytic analog): only the
      order of the three forms is held (B > A > C > 1). The analog's
      values are 4-8 % above both this method and Lundry's figure at the
      same geometry; that is recorded in CHG-127, not hidden.
   ===================================================================== */

import { elementsAlong, influenceMatrix, trefftzCoefficients, optimumLoading } from "../src/engine/vlm/trefftz.js";

let pass = 0, fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass++; console.log(`  PASS  ${name}${detail ? "  (" + detail + ")" : ""}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? "  (" + detail + ")" : ""}`); }
}
const f = (v, d = 4) => Number(v).toFixed(d);
const line = (n, y0, z0, y1, z1) => Array.from({ length: n + 1 }, (_, k) => [y0 + (y1 - y0) * k / n, z0 + (z1 - z0) * k / n]);
const wing = (n) => line(n, 0, 0, 1, 0);
const arc = (n, sweep, sign = 1) => Array.from({ length: n + 1 }, (_, k) => [Math.sin(sweep * k / n), sign * Math.cos(sweep * k / n)]);
const AR = 8;

console.log("\n1. The elements");
{
  const [e] = elementsAlong([[0.2, 0.1], [0.5, 0.5]]);
  check("centre, half-width and slope of a segment", Math.abs(e.y - 0.35) < 1e-15 && Math.abs(e.z - 0.3) < 1e-15
    && Math.abs(e.s - 0.25) < 1e-15 && Math.abs(e.th - Math.atan2(0.4, 0.3)) < 1e-15, `y ${e.y}, z ${e.z}, s ${e.s}, theta ${f(e.th, 6)}`);
  let threw = false; try { elementsAlong([[0, 0], [0, 0]]); } catch { threw = true; }
  check("a segment of no width is refused", threw);
}

console.log("\n2. Exact answers by conformal mapping (Cone pp. 19-21)");
{
  const circle = optimumLoading(elementsAlong(arc(400, Math.PI)), AR).e;
  check("a full circle of the wing's span: k = 2", Math.abs(circle - 2) < 2e-4, `k ${f(circle, 5)}`);
  const s200 = optimumLoading(elementsAlong(arc(200, Math.PI / 2)), AR).e, s400 = optimumLoading(elementsAlong(arc(400, Math.PI / 2)), AR).e;
  check("a semicircular arc: k = 1.5 (first order: 2 k(400) - k(200))", Math.abs(2 * s400 - s200 - 1.5) < 3e-4,
    `k(200) ${f(s200, 5)}, k(400) ${f(s400, 5)}, extrapolated ${f(2 * s400 - s200, 5)}`);
  const down = optimumLoading(elementsAlong(arc(400, Math.PI / 2, -1)), AR).e;
  check("the arc bowed down gives what the arc bowed up gives", Math.abs(down - s400) < 1e-10, `${f(down, 8)} vs ${f(s400, 8)}`);
}

console.log("\n3. The elliptic wing (Blackwell p. 59)");
{
  const run = (n) => { const els = elementsAlong(wing(n)); return trefftzCoefficients(els, els.map((e) => Math.sqrt(1 - e.y * e.y)), AR); };
  const a = run(100), b = run(200), c = run(400);
  check("at elements 0.01 b/2 wide e is high by about 0.5 % (0.3-0.6 %)", a.e > 1.003 && a.e < 1.006, `e ${f(a.e, 5)}`);
  check("e -> 1 under refinement (2 e(400) - e(200))", Math.abs(2 * c.e - b.e - 1) < 2e-4, `e(200) ${f(b.e, 5)}, e(400) ${f(c.e, 5)}`);
  check("the lift of the unit elliptic loading -> pi/4, the integral of sqrt(1 - y^2) over the semispan (eq. 22)", Math.abs(c.CL - Math.PI / 4) < 2e-4, `CL ${f(c.CL, 6)}, pi/4 ${f(Math.PI / 4, 6)}`);
  check("its centre of pressure -> 4/(3 pi) of the semispan (eqs. 23-24)", Math.abs(c.ycp - 4 / (3 * Math.PI)) < 2e-4, `y_cp ${f(c.ycp, 5)}, 4/(3 pi) ${f(4 / (3 * Math.PI), 5)}`);
  const els = elementsAlong(wing(400)), o = optimumLoading(els, AR, 0.5);
  const ratio = o.x.map((x, j) => x / Math.sqrt(1 - els[j].y ** 2)), inner = ratio.filter((_, j) => els[j].y < 0.9);
  const spread = (Math.max(...inner) - Math.min(...inner)) / inner[0];
  check("the flat wing's least-drag loading is the ellipse (inside 0.9 of the semispan)", spread < 0.003, `spread of load / ellipse ${f(spread * 100, 3)} %`);
  check("it is scaled to the lift asked for", Math.abs(o.CL - 0.5) < 1e-12, `CL ${o.CL}`);
  const o100 = optimumLoading(elementsAlong(wing(100)), AR).e;
  check("its e at elements 0.01 b/2 wide: about 0.5 % high (Blackwell fig. 10)", o100 > 1.003 && o100 < 1.007, `e ${f(o100, 5)}`);
}

console.log("\n4. The biplane (Blackwell p. 59)");
{
  const bi = (n) => optimumLoading(elementsAlong(line(n, 0, 0.5, 1, 0.5)).concat(elementsAlong(line(n, 0, -0.5, 1, -0.5))), AR).e;
  const e80 = bi(80), e320 = bi(320), e640 = bi(640), lim = 2 * e640 - e320;
  check("AR 8, gap half the span, elements 0.0125 b/2: Blackwell's 1.6307 within 0.3 %", Math.abs(e80 / 1.6307 - 1) < 0.003, `e ${f(e80, 5)}, ${f((e80 / 1.6307 - 1) * 100, 2)} %`);
  check("the limit under refinement: Durand's 1.6260 within 0.15 %", Math.abs(lim / 1.6260 - 1) < 0.0015, `limit ${f(lim, 5)} (${f(e320, 5)}, ${f(e640, 5)}), ${f((lim / 1.626 - 1) * 100, 2)} %`);
}

console.log("\n5. Lundry's fences (CR-1218 fig. 5)");
{
  const READ = { 1.0: [1.115, 1.22, 1.32, 1.415, 1.51], 0.85: [1.025, 1.075, 1.145, 1.21, 1.28], 0.5: [1.003, 1.012, 1.027, 1.047, 1.068] };
  const n = 400;
  for (const eta of [1.0, 0.85, 0.5]) {
    const got = [0.1, 0.2, 0.3, 0.4, 0.5].map((l) => {
      const m = Math.round(n * l);
      return optimumLoading(elementsAlong(wing(n)).concat(elementsAlong(line(m, eta, 0, eta, -l))), AR).e;
    });
    const worst = Math.max(...got.map((g, i) => Math.abs(g - READ[eta][i])));
    check(`eta ${eta}: k at l/s 0.1-0.5 within 0.008 of the plot`, worst < 0.008, `${got.map((g) => f(g, 3)).join(", ")} vs ${READ[eta].join(", ")}; worst ${f(worst, 4)}`);
  }
}

console.log("\n6. Munk's minimum and the drag's form");
{
  const pts = [...wing(120), ...line(24, 1, 0, 1.03, 0.2).slice(1)], els = elementsAlong(pts), A = influenceMatrix(els, AR);
  const o = optimumLoading(els, AR, 0.6);
  let worse = 0, tries = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let t = 0; t < 20; t++) {
    const d = els.map(() => rnd()), lift = d.reduce((s, dj, j) => s + 2 * dj * els[j].s * Math.cos(els[j].th), 0);
    const ref = o.x.map((_, j) => 2 * els[j].s * Math.cos(els[j].th)), refL = ref.reduce((s, r) => s + r * r, 0);
    const keep = d.map((dj, j) => dj - lift * ref[j] / refL); // the same lift
    const x = o.x.map((xj, j) => xj + 0.05 * keep[j]), c = trefftzCoefficients(els, x, AR, A);
    tries++; if (c.CDi > o.CDi && Math.abs(c.CL - 0.6) < 1e-12) worse++;
  }
  check("every lift-keeping change of the least-drag loading raises the drag", worse === tries, `${worse} of ${tries}`);
  let positive = 0;
  for (let t = 0; t < 20; t++) { const x = els.map(() => rnd()); if (trefftzCoefficients(els, x, AR, A).CDi > 0) positive++; }
  check("any loading has a positive induced drag", positive === 20, `${positive} of 20`);
  const o4 = optimumLoading(els, 4, 0.6);
  check("e does not depend on AR; the drag goes as 1/AR", Math.abs(o4.e - o.e) < 1e-12 && Math.abs(o4.CDi / o.CDi - 2) < 1e-12, `e ${f(o.e, 6)} / ${f(o4.e, 6)}; CDi ratio ${f(o4.CDi / o.CDi, 12)}`);
  const perm = els.map((_, j) => j).reverse(), pe = perm.map((j) => els[j]), op = optimumLoading(pe, AR, 0.6);
  check("the order of the elements does not matter", Math.abs(op.e - o.e) < 1e-10 && perm.every((j, k) => Math.abs(op.x[k] - o.x[j]) < 1e-10), `e ${f(op.e, 10)} vs ${f(o.e, 10)}`);
  { // eq. 23 against the moment about the x axis of each element's force F = x 2s n, n = (-sin th, cos th): y Fz - z Fy
    const M = els.reduce((sum, e, j) => { const F = o.x[j] * 2 * e.s; return sum + e.y * F * Math.cos(e.th) - e.z * (-F * Math.sin(e.th)); }, 0) / 4;
    const zArm = els.reduce((sum, e, j) => sum + e.z * o.x[j] * 2 * e.s * Math.sin(e.th), 0) / 4;
    check("the root bending moment (eq. 23) is the moment of the element forces about the x axis, the winglet's side force included",
      Math.abs(o.CWB - M) < 1e-12 && Math.abs(zArm) > 1e-4, `C_WB ${f(o.CWB, 6)}, r x F / 4 ${f(M, 6)}, of which the side forces ${f(zArm, 6)}`);
  }
  check("a canted winglet carries load along its normal (inboard: positive, as an upper winglet does)", o.x[els.length - 1] > 0, `x at the winglet tip ${f(o.x[els.length - 1], 5)}`);
}

console.log("\n7. Cone's end plates (fig. 30): the order only");
{
  const n = 300, m = (l) => Math.round(n * l);
  const A = optimumLoading(elementsAlong(wing(n)).concat(elementsAlong(line(m(0.15), 1, 0, 1, 0.15))), AR).e;
  const B = optimumLoading(elementsAlong(wing(n)).concat(elementsAlong(line(m(0.15), 1, 0, 1, 0.15)), elementsAlong(line(m(0.1), 1, 0, 1, -0.1))), AR).e;
  const C = optimumLoading(elementsAlong(wing(n)).concat(elementsAlong(line(m(0.15), 0.85, 0, 0.85, 0.15))), AR).e;
  check("B (up and down) > A (up) > C (inboard) > 1, as Cone found", B > A && A > C && C > 1, `A ${f(A)} (Cone 1.22), B ${f(B)} (1.30), C ${f(C)} (1.14)`);
}

console.log(`\nTREFFTZ GATE: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
