/* =====================================================================
   SECTION POLAR COMPUTED IN THE APP — GATE (CHG-090)
   =====================================================================
   The Wing & Aero tab computes a section's polar in the browser and hands
   the section to the sizing. The solver (src/engine/section-flow) is a port
   of mfoil (K. J. Fidkowski, MIT licence); this gate holds the port, the
   places it departs from mfoil, and the path from a polar to the sizing.

   1. THE SECTION. The generated NACA ordinates against two sources that
      are not mfoil: this repo's engine/naca.js (Abbott & von Doenhoff's
      equations) and the mean-line ordinates printed in NACA Report 824,
      pp. 92-93, read from the page images. The coordinate-file reader on
      both layouts, and what it refuses.
   2. THE SOLVER'S PARTS. Every closure and residual derivative against a
      central difference; the spline's defining conditions; the whole
      Newton matrix against differences of the whole residual; the ordered
      factorisation against plain partial pivoting.
   3. AGAINST AN EXACT SOLUTION. The inviscid solver on Karman-Trefftz
      sections, whose lift is known in closed form, given as coordinates.
   4. THE PAPER'S RESULT. Table 1 of the mfoil paper (Fidkowski, AIAA
      Journal 60(5), 2022): NACA 2412, Re 1e6, alpha 2 deg, Mach 0.4.
   5. CONTINUATION IN ANGLE. The kept-state start does not stop before the
      edge-velocity equation holds (it once did, and reported one drag for
      every angle), and gives what mfoil's own restart gives. The order the
      angles are solved in, driven with scripted outcomes: a fresh start that
      fails at the first angle, an angle reached only from its far side, a
      fresh start past two angles without a solution, and where a sweep
      gives up. (A sweep whose first angle failed once marked five angles it
      had never tried as having no solution, and one that met two angles
      without a solution left the seventeen beyond them untried.)
   6. AGAINST THE TUNNEL. Highest CL and least CD for NACA 0012, 2412, 4415
      and 23012 against NACA Report 586, Table I (Jacobs & Sherman), at the
      table's effective Reynolds number nearest 6 million. These are
      MEASURED differences, not agreement: the band is what the panel
      prints (lib/section-polar.js), and the check fails if the band moves.
   7. FROM THE POLAR TO THE SIZING. What is kept and what is left out, the
      answers that are refused, the worker's messages, the section in the
      airfoil selection, and the design file.
   8. RENDERED. The tab with the panel in it.
   9. OUTLINES AS FILES GIVE THEM (CHG-092). The panel points in order along
      the curve where mfoil's placement leaves them out of order, on a
      formula-made outline that does it. A trailing edge that is closed,
      crossed or thinner than 0.01 % of the chord, opened by a thin wedge
      before the viscous solution, against the same sections with the gap
      written into their thickness formula; surfaces that cross ahead of
      the edge refused. Sections that need neither are left exactly as
      they were.
  10. THE START-UP PAST A STATION IT CANNOT SOLVE (CHG-092). A station of
      the start-up march whose system holds a non-number is left to mfoil's
      own fallbacks instead of ending the solution: a fresh start at a high
      angle against the same angle reached by stepping up.
  11. POINTS ON THE BASE OF A BLUNT TRAILING EDGE (CHG-093). Points a
      coordinate file gives on the base itself, past the corner where a
      surface ends, are left out before the edge is measured, and the
      page names them: formula-made outlines with such points added, the
      three ways files give them, against the same outlines without them;
      each threshold a degree either side; sections made from digits
      untouched.

   Run:  node validation/section-flow.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as c from "../src/engine/section-flow/closures.js";
import { residualStation, residualTransition, stagnationState, wakeSys } from "../src/engine/section-flow/residuals.js";
import { cubicSpline, splineValue, splineSlope, nacaPoints, nacaCamber, orientCoords, openTrailingEdge, edgeGap, nodesInOrder, monotoneSlopes, hermiteValue, MIN_TE_GAP,
         baseEnds, leaveOutBase, BASE_STEEP, BASE_CORNER } from "../src/engine/section-flow/geometry.js";
import { teInfo } from "../src/engine/section-flow/inviscid.js";
import { createFoil, solveViscous, solveInviscid, continueViscous, maxEdgeMach, buildGlobSys, internals, marchStep } from "../src/engine/section-flow/solver.js";
import { computePolar, sweep, reach, SEED_TRIES, JUMP_TRIES } from "../src/engine/section-flow/polar.js";
import { thickness, meanLineOf } from "../src/engine/naca.js";
import { parseAirfoilFile, measureSection } from "../src/lib/airfoil-file.js";
import { AIR_CHOICES, DEFAULT_AIR, DEFAULT_ANGLES, CLMAX_AGAINST_TR586, CDMIN_AGAINST_TR586, nacaDigits, anglesOf, flowOf, readPolar,
         untriedSentence, notMaximumSentence, sectionFromPolar, isComputedSection, edgeOf, edgeSentence, edgeSolvedSentence, baseSentence, baseSolvedSentence } from "../src/lib/section-polar.js";
import { parsePastedPolar, isOldPastedPolar } from "../src/lib/custom-polar.js";
import { engineInputs, makeDesignRecord, readDesignRecord, checkContinuity } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const e2 = (v) => v.toExponential(2);
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

/* ── 1. The section ─────────────────────────────────────────────────── */
console.log("\n1. THE SECTION — generated ordinates against two sources, and the coordinate-file reader");
{
  /* engine/naca.js: Abbott & von Doenhoff's thickness polynomial and the 4-digit and 230 mean lines */
  let wt = 0, wc = 0;
  for (const d of ["0012", "2412", "4415", "6409", "23012", "23018"]) {
    const g = nacaPoints(d), n = (g.x.length - 1) / 2, ml = meanLineOf(`NACA ${d}`), tt = Number(d.slice(-2)) / 100;
    for (let i = 0; i <= n; i++) {
      const x = g.x[n + i], zu = g.z[n + i], zl = g.z[n - i];
      wt = Math.max(wt, Math.abs(0.5 * (zu - zl) - thickness(x, tt)));
      wc = Math.max(wc, Math.abs(0.5 * (zu + zl) - ml.yc(x)));
    }
  }
  check("NACA 0012, 2412, 4415, 6409, 23012, 23018: half thickness equals engine/naca.js at every generated point", wt < 1e-15, `worst difference ${e2(wt)} chord`);
  check("the same six: mean line equals engine/naca.js (4-digit and 230 mean lines)", wc < 1e-15, `worst difference ${e2(wc)} chord`);

  /* NACA Report 824, "II - Data for mean lines", printed pp. 92-93: y_c in percent of chord, c_li = 0.30 */
  const X824 = [0, 1.25, 2.5, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 95, 100];
  const Y824 = {
    210: [0, .596, .928, 1.114, 1.087, 1.058, .999, .940, .881, .823, .705, .588, .470, .353, .235, .118, .059, 0],
    220: [0, .442, .793, 1.257, 1.479, 1.535, 1.463, 1.377, 1.291, 1.205, 1.033, .861, .689, .516, .344, .172, .086, 0],
    230: [0, .357, .666, 1.155, 1.492, 1.701, 1.838, 1.767, 1.656, 1.546, 1.325, 1.104, .883, .662, .442, .221, .110, 0],
    240: [0, .301, .572, 1.035, 1.397, 1.671, 1.991, 2.079, 2.018, 1.890, 1.620, 1.350, 1.080, .810, .540, .270, .135, 0],
    250: [0, .258, .498, .922, 1.277, 1.570, 1.982, 2.199, 2.263, 2.212, 1.931, 1.609, 1.287, .965, .644, .322, .161, 0],
  };
  for (const [line, ys] of Object.entries(Y824)) {
    let w = 0, at = 0;
    X824.forEach((xp, i) => { const d = Math.abs(100 * nacaCamber(`${line}12`, xp / 100) - ys[i]); if (d > w) { w = d; at = xp; } });
    /* The table prints three decimals of percent chord, and the constants (m, k1) are themselves rounded:
       the worst of the five is 0.0028 at one station. A wrong constant moves an ordinate by far more. */
    check(`mean line ${line}: the 18 ordinates of NACA Report 824 within 0.004 percent of chord`, w < 0.004, `worst ${w.toFixed(5)} at x = ${at} %`);
  }
  check("digits that cannot be made are refused, with the reason", [["12", /4 or 5 digits/], ["2400", /cannot be 00/], ["2012", /second digit cannot be 0/], ["64212", /only 210, 220, 230, 240 and 250/], ["26012", /only 210/], ["abcd", /4 or 5 digits/]]
    .every(([d, re]) => { const r = nacaDigits(d); return r.ok === false && re.test(r.error); })
    && ["0012", "naca 2412", "NACA 23012", "4415", "25018"].every((d) => nacaDigits(d).ok === true) && nacaDigits("naca 23-012").digits === "23012");
}
{
  const g = nacaPoints("2412"), n = g.x.length, iLE = Array.from(g.x).indexOf(Math.min(...g.x));
  const selig = ["NACA 2412 test"]; for (let i = n - 1; i >= 0; i--) selig.push(`  ${g.x[i].toFixed(6)}  ${g.z[i].toFixed(6)}`);
  const a = parseAirfoilFile(selig.join("\n"));
  check("a Selig file is read: its name, every point, upper surface first", a.ok === true && a.layout === "Selig" && a.n === n && a.name === "NACA 2412 test" && a.z[5] > 0 && a.z[a.n - 6] < 0, `${a.error ?? a.n}`);
  const up = [], lo = [];
  for (let i = iLE; i < n; i++) up.push(`${g.x[i].toFixed(6)} ${g.z[i].toFixed(6)}`);
  for (let i = iLE; i >= 0; i--) lo.push(`${g.x[i].toFixed(6)} ${g.z[i].toFixed(6)}`);
  const b = parseAirfoilFile(["NACA 2412 Lednicer", `${up.length}. ${lo.length}.`, "", ...up, "", ...lo].join("\r\n"));
  check("a Lednicer file (point counts, two surfaces) gives the same loop", b.ok === true && b.layout === "Lednicer" && b.n === a.n && a.x.every((v, i) => Math.abs(v - b.x[i]) < 1e-9 && Math.abs(a.z[i] - b.z[i]) < 1e-9), `${b.error ?? b.n}`);
  const rev = parseAirfoilFile([selig[0], ...selig.slice(1).reverse()].join("\n"));
  check("a loop given lower surface first is turned round", rev.ok && rev.z[5] > 0 && Math.abs(rev.z[5] - a.z[5]) < 1e-9);
  const m = measureSection(a.x, a.z), mr = measureSection(g.x, g.z);
  check("NACA 2412 measured from its coordinates: t/c 0.120 near 30 % chord, camber 2.0 % near 40 %",
    Math.abs(m.tc - 0.12) < 0.0005 && Math.abs(m.xtc - 0.30) < 0.005 && Math.abs(m.camber - 0.02) < 0.0003 && Math.abs(m.xcamber - 0.4) < 0.005, `t/c ${m.tc.toFixed(5)} at ${m.xtc.toFixed(3)}, camber ${m.camber.toFixed(5)} at ${m.xcamber.toFixed(3)}`);
  /* The panel prints the two stations as whole percents of chord, and a user who typed the digits knows what
     they should be: thickest at 30 %, and the camber where the digits put it (second digit of a 4-digit
     section in tenths; second and third digits of a 5-digit one, halved, in percent). Both are flat maxima:
     surfaces read on straight lines between the points put 2412's camber at 41 %. */
  const DIGITS = { "0012": null, "2315": 30, "2412": 40, "2512": 50, "4412": 40, "4415": 40, "4612": 60, "6409": 40, "21009": 5, "22012": 10, "23012": 15, "24015": 20, "25018": 25 };
  const printed = Object.entries(DIGITS).map(([d, want]) => { const q = nacaPoints(d), s = measureSection(q.x, q.z); return { d, want, xt: (100 * s.xtc).toFixed(0), xc: (100 * s.xcamber).toFixed(0) }; });
  const off = printed.filter((p) => p.xt !== "30" || (p.want !== null && p.xc !== String(p.want)));
  check(`the stations print as the digits say for ${printed.length} generated sections: thickest at 30 % chord, camber where the digits put it`, off.length === 0,
    off.length ? off.map((p) => `NACA ${p.d}: thickest at ${p.xt} %, camber at ${p.xc} % (digits: ${p.want})`).join("; ") : printed.map((p) => `${p.d}: ${p.xt}${p.want === null ? "" : `/${p.xc}`}`).join(", "));
  /* The same section from a file with a third of the points. */
  const third = selig.filter((_, i) => i === 0 || (i - 1) % 3 === 0 || i === selig.length - 1), c3 = parseAirfoilFile(third.join("\n")), m3 = measureSection(c3.x, c3.z);
  check("with a third of the points in the file: t/c within 0.0005 and the camber station within 1 % of chord", c3.ok && c3.n < 0.4 * a.n && Math.abs(m3.tc - 0.12) < 0.0005 && Math.abs(m3.xcamber - 0.4) < 0.01 && Math.abs(m3.xtc - 0.3) < 0.01,
    `${c3.n} points: t/c ${m3.tc.toFixed(5)} at ${m3.xtc.toFixed(3)}, camber ${m3.camber.toFixed(5)} at ${m3.xcamber.toFixed(3)}`);
  /* A point entered twice with its last decimal different, beside the thickest part of the upper surface. The
     two give a slope of 1 from nothing; a parabola through them and the next point would lift the surface by
     half a percent of chord. */
  const k = third.findIndex((l, i) => i > 0 && Number(l.trim().split(/\s+/)[0]) < 0.31), [xk, zk] = third[k].trim().split(/\s+/).map(Number);
  const twin = [...third.slice(0, k + 1), `  ${(xk - 1e-6).toFixed(6)}  ${(zk - 1e-6).toFixed(6)}`, ...third.slice(k + 1)], ct = parseAirfoilFile(twin.join("\n")), mt = measureSection(ct.x, ct.z);
  check("a point entered twice with its last decimal different does not move the thickness", ct.ok && ct.n === c3.n + 1 && Math.abs(mt.tc - m3.tc) < 0.0002 && Math.abs(mt.camber - m3.camber) < 0.0002,
    `t/c ${mt.tc.toFixed(5)} against ${m3.tc.toFixed(5)}, camber ${mt.camber.toFixed(5)} against ${m3.camber.toFixed(5)}; the twin is at x ${xk.toFixed(6)}`);
  check("the measurement does not depend on which way round the loop runs", Math.abs(mr.tc - m.tc) < 1e-6 && Math.abs(mr.camber - m.camber) < 1e-6, `${mr.tc.toFixed(6)} against ${m.tc.toFixed(6)}`);
  /* Thickness and camber are fractions of the chord the loop itself has: the same loop three times the
     size and moved along x measures the same. */
  const big = measureSection(Array.from(a.x, (v) => 3 * v + 0.7), Array.from(a.z, (v) => 3 * v));
  check("nor on the chord the coordinates are given at: three times the size, moved along x, the same t/c, camber and stations", Math.abs(big.tc - m.tc) < 1e-9 && Math.abs(big.camber - m.camber) < 1e-9
    && Math.abs(big.xtc - m.xtc) < 1e-9 && Math.abs(big.xcamber - m.xcamber) < 1e-9 && Math.abs(big.teGap - m.teGap) < 1e-12, `t/c ${big.tc.toFixed(6)} at ${big.xtc.toFixed(4)}, camber ${big.camber.toFixed(6)} at ${big.xcamber.toFixed(4)}`);
  const scaled = parseAirfoilFile([selig[0], ...selig.slice(1).map((l) => { const [x, z] = l.trim().split(/\s+/).map(Number); return `${(100 * x + 5).toFixed(4)} ${(100 * z).toFixed(4)}`; })].join("\n"));
  check("a file in other units is rescaled to a chord of 1 and says so", scaled.ok && scaled.scaled === true && a.scaled === false && Math.abs(measureSection(scaled.x, scaled.z).tc - 0.12) < 0.0005);
  const refusals = [["empty text", "  \n"], ["too few rows", "x\n1 0\n0.5 0.1\n0 0\n0.5 -0.1\n1 0"], ["text among the numbers", selig.slice(0, 30).join("\n") + "\nhello world\n" + selig.slice(30).join("\n")],
    ["three columns", selig.map((l, i) => (i ? l + " 0.0" : l)).join("\n")], ["one surface only", [selig[0], ...selig.slice(1, 60)].join("\n")], ["counts that do not add up", ["n", "50. 50.", ...up, ...lo].join("\n")]];
  /* a reader that threw on one of them would leave the panel with no reason to show: that is not a refusal */
  const kept = refusals.map(([l, text]) => { try { const r = parseAirfoilFile(text); return r.ok === false && typeof r.error === "string" && r.error.length > 10 ? null : l; } catch (e) { return `${l} (the reader threw: ${e.message})`; } }).filter(Boolean);
  check("six files that are not a section are refused, each with a reason", kept.length === 0, kept.join(", "));
}

/* ── 2. The solver's parts ──────────────────────────────────────────── */
console.log("\n2. THE SOLVER'S PARTS — derivatives against differences, the spline, the Newton matrix, the factorisation");
function mkParam(Minf, mode) {
  const p = c.defaultParam(); p.Vinf = 1; p.Minf = Minf; p.muinf = 1e-6; p.mu0 = 1e-6; p.rho0 = 1;
  p.KTb = Math.sqrt(1 - Minf * Minf); p.KTl = Minf * Minf / (1 + p.KTb) ** 2; p.H0 = Minf > 0 ? (1 + 0.2 * Minf * Minf) / (0.4 * Minf * Minf) : 0;
  p.turb = mode !== "lam"; p.wake = mode === "wake"; return p;
}
{
  const one = { getH: (U) => c.getH(U), getHk: c.getHk, getRet: c.getRet, getHs: c.getHs, getHss: c.getHss, getDe: c.getDe, getUs: c.getUs, getCf: c.getCf, getCDi: c.getCDi,
    getCDiLam: c.getCDiLam, getCDiLamwake: c.getCDiLamwake, getCDiTurbwall: c.getCDiTurbwall, getCDiOuter: c.getCDiOuter, getCDiLamstress: c.getCDiLamstress, getCteq: c.getCteq,
    getCttr: c.getCttr, getDamp: c.getDamp, getMach2: c.getMach2, getRho: c.getRho, getCfxt: (U, p) => c.getCfxt(U, 0.7, p), getCDixt: (U, p) => c.getCDixt(U, 0.7, p) };
  const rel = (fd, an, scale) => Math.abs(fd - an) / (Math.abs(fd) + Math.abs(an) + 1e-9 * scale + 1e-300);
  const worst = {}; let n = 0;
  const note = (name, e) => { n++; worst[name] = Math.max(worst[name] ?? 0, e); };
  for (const Minf of [0, 0.4]) for (const mode of ["lam", "turb", "wake"]) {
    const p = mkParam(Minf, mode), sa = mode === "lam" ? [3.2, 7.5, 8.7] : [0.06, 0.09, 0.12];
    const states = [[0.001, 0.0026, sa[0], 1.1], [0.002, 0.0034, sa[1], 0.8], [0.0015, 0.0075, sa[2], 1.3], [0.0012, 0.0019, sa[0], 0.9]];
    for (const U of states) {
      for (const [name, f] of Object.entries(one)) {
        const [v, dv] = f(U, p);
        for (let k = 0; k < 4; k++) {
          const h = 1e-6 * Math.abs(U[k]), Up = [...U], Um = [...U]; Up[k] += h; Um[k] -= h;
          note(name, rel((f(Up, p)[0] - f(Um, p)[0]) / (2 * h), dv[k], Math.abs(v) / Math.abs(U[k])));
        }
      }
      for (const g of [c.getCfxt, c.getCDixt]) { const x = 0.7, h = 1e-6; note(`${g.name} d/dx`, rel((g(U, x + h, p)[0] - g(U, x - h, p)[0]) / (2 * h), g(U, x, p)[2], 1)); }
      for (const U2 of states) {
        if (U2 === U) continue;
        const two = {
          getUpw: (A, B) => c.getUpw(A, B, p),
          upwind: (A, B) => { const [u, uU] = c.getUpw(A, B, p), [a, aU] = c.getHs(A, p), [b, bU] = c.getHs(B, p); return c.upwind(u, uU, a, aU, b, bU); },
          getUq: (A, B) => {
            const [u, uU] = c.getUpw(A, B, p), [h1, h1U] = c.getHk(A, p), [h2, h2U] = c.getHk(B, p), [Hk, HkU] = c.upwind(u, uU, h1, h1U, h2, h2U);
            const [r1, r1U] = c.getRet(A, p), [r2, r2U] = c.getRet(B, p), [Ret, RetU] = c.upwind(0.5, 0, r1, r1U, r2, r2U), [f1, f1U] = c.getCf(A, p), [f2, f2U] = c.getCf(B, p), [cf, cfU] = c.upwind(u, uU, f1, f1U, f2, f2U);
            return c.getUq(0.5 * (A[1] + B[1]), [0, 0.5, 0, 0, 0, 0.5, 0, 0], cf, cfU, Hk, HkU, Ret, RetU, p);
          },
        };
        for (const [name, f] of Object.entries(two)) {
          const [v, dv] = f(U, U2);
          for (let k = 0; k < 8; k++) {
            const A1 = [...U], B1 = [...U2], A2 = [...U], B2 = [...U2], base = k < 4 ? U[k] : U2[k - 4], h = 1e-6 * Math.abs(base);
            if (k < 4) { A1[k] += h; A2[k] -= h; } else { B1[k - 4] += h; B2[k - 4] -= h; }
            note(name, rel((f(A1, B1)[0] - f(A2, B2)[0]) / (2 * h), dv[k], Math.abs(v) / Math.abs(base)));
          }
        }
      }
    }
  }
  /* Analytic and difference derivatives agree to 6e-6 or better (difference noise); a wrong term is O(1). */
  const over = Object.entries(worst).filter(([, e]) => !(e < 1e-4)).map(([k, e]) => `${k} ${e2(e)}`);
  check(`closure relations: ${Object.keys(worst).length} of them, ${n} derivatives, laminar, turbulent and wake, Mach 0 and 0.4, each within 1e-4 of a central difference`, over.length === 0,
    over.length ? over.join(", ") : `worst ${e2(Math.max(...Object.values(worst)))}`);
  /* Deviation 1: the amplification rate's derivative. Named on its own because mfoil's differs here. */
  check("amplification rate (getDamp): its derivative is the difference quotient's (mfoil has -1 where the term is -2 exp(-20 Hmi))", worst.getDamp < 1e-4, `worst ${e2(worst.getDamp)}`);
}
{
  let n = 0; const worst = {};
  const rel = (fd, an, sc) => Math.abs(fd - an) / (Math.abs(fd) + Math.abs(an) + 1e-8 * sc + 1e-300);
  const ping = (group, f, args, getR, getJ, idx, h0) => {
    const base = f(...args), R = getR(base), J = getJ(base);
    const A1 = args.map((a) => (Array.isArray(a) ? [...a] : a)), A2 = args.map((a) => (Array.isArray(a) ? [...a] : a));
    const v = args[idx.a][idx.k], h = h0 * Math.abs(v);
    A1[idx.a][idx.k] = v + h; A2[idx.a][idx.k] = v - h;
    const Rp = getR(f(...A1)), Rm = getR(f(...A2));
    for (let r = 0; r < R.length; r++) { n++; worst[group] = Math.max(worst[group] ?? 0, rel((Rp[r] - Rm[r]) / (2 * h), J[r][idx.col], Math.abs(R[r]) / Math.abs(v) + 1)); }
  };
  let xtInside = true;
  for (const Minf of [0, 0.4]) {
    for (const mode of ["lam", "turb", "wake", "simi"]) {
      const p = mkParam(Minf, mode === "simi" ? "lam" : mode); p.simi = mode === "simi";
      const sa = p.turb ? [0.06, 0.07] : [3.2, 4.1];
      const cases = mode === "simi" ? [[[1e-6, 1e-6], [0.0002, 0.00044, 0, 1e-4], [0.0002, 0.00044, 0, 1e-4], [0, 0]]]
        : [[[0.31, 0.34], [0.001, 0.0022, sa[0], 1.1], [0.0011, 0.0026, sa[1], 1.05], mode === "wake" ? [0.0004, 0.0002] : [0, 0]],
           [[0.6, 0.66], [0.002, 0.0052, sa[0], 0.9], [0.0023, 0.0068, sa[1], 0.85], mode === "wake" ? [0.0002, 0.0001] : [0, 0]]];
      for (const [x, U1, U2, aux] of cases) {
        const f = (x_, A, B) => residualStation(p, x_, A, B, aux);
        for (let k = 0; k < 4; k++) {
          if (mode === "simi" && k === 2) continue;
          ping("station", f, [x, U1, U2], (o) => o.R, (o) => o.R_U, { a: 1, k, col: k }, 1e-6);
          ping("station", f, [x, U1, U2], (o) => o.R, (o) => o.R_U, { a: 2, k, col: 4 + k }, 1e-6);
        }
        if (mode !== "simi") for (let k = 0; k < 2; k++) ping("station", f, [x, U1, U2], (o) => o.R, (o) => o.R_x, { a: 0, k, col: k }, 1e-7);
      }
    }
    const p = mkParam(Minf, "lam");
    for (const [x, U1, U2] of [[[0.30, 0.33], [0.0006, 0.0021, 8.2, 1.2], [0.0007, 0.0019, 0.05, 1.18]], [[0.5, 0.52], [0.0009, 0.0030, 8.6, 1.0], [0.00095, 0.0027, 0.04, 0.99]]]) {
      U1[2] = p.ncrit - 0.5 * c.getDamp(U1, p)[0] * (x[1] - x[0]);
      for (const tr of [{ forcet: false }, { forcet: true, xift: x[0] + 0.4 * (x[1] - x[0]) }]) {
        const f = (x_, A, B) => residualTransition(p, x_, A, B, [0, 0], tr);
        const b = f(x, U1, U2); if (!(b.xt > x[0] && b.xt < x[1])) xtInside = false;
        for (let k = 0; k < 4; k++) {
          ping("transition", f, [x, U1, U2], (o) => o.R, (o) => o.R_U, { a: 1, k, col: k }, 1e-6);
          ping("transition", f, [x, U1, U2], (o) => o.R, (o) => o.R_U, { a: 2, k, col: 4 + k }, 1e-6);
        }
        if (!tr.forcet) for (let k = 0; k < 2; k++) ping("transition", f, [x, U1, U2], (o) => o.R, (o) => o.R_x, { a: 0, k, col: k }, 1e-7);
      }
    }
    {
      const f = (x_, A, B) => stagnationState(A, B, x_), x = [0.002, 0.005], U1 = [0.0002, 0.00044, 0.1, 0.05], U2 = [0.00021, 0.00047, 0.2, 0.12];
      for (let k = 0; k < 4; k++) {
        ping("stagnation", f, [x, U1, U2], (o) => o.Ust, (o) => o.Ust_U, { a: 1, k, col: k }, 1e-6);
        ping("stagnation", f, [x, U1, U2], (o) => o.Ust, (o) => o.Ust_U, { a: 2, k, col: 4 + k }, 1e-6);
      }
      for (let k = 0; k < 2; k++) ping("stagnation", f, [x, U1, U2], (o) => o.Ust, (o) => o.Ust_x, { a: 0, k, col: k }, 1e-7);
      for (const [tl, tu] of [[true, true], [false, true], [false, false]]) {
        const g = (Ul, Uu, Uw) => wakeSys(p, Ul, Uu, Uw, tl, tu, 0.002), Ul = [0.002, 0.0041, tl ? 0.05 : 6, 0.9], Uu = [0.003, 0.0072, tu ? 0.07 : 7, 0.92], Uw = [0.005, 0.013, 0.06, 0.91];
        for (let a = 0; a < 3; a++) for (let k = 0; k < 4; k++) ping("wake start", g, [Ul, Uu, Uw], (o) => o.R, (o) => o.R_U, { a, k, col: 4 * a + k }, 1e-6);
      }
    }
  }
  for (const group of ["station", "transition", "stagnation", "wake start"])
    check(`residual Jacobians, ${group}: within 1e-4 of central differences`, worst[group] < 1e-4, `worst ${e2(worst[group])}`);
  check(`(${n} residual derivatives in all) the free-transition location lies inside its interval`, xtInside);
}
{
  /* Not-a-knot cubic: C2 through the points, third derivative continuous across the second and next-to-last points. */
  const worst = { interp: 0, c1: 0, c2: 0, c3: 0, cubic: 0 }; let cases = 0;
  for (const n of [4, 5, 6, 9, 50, 201]) for (let rep = 0; rep < 20; rep++) {
    const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + 0.05 + rnd());
    const y = s.map(() => 2 * rnd() - 1), co = cubicSpline(s, y).coefs; cases++;
    for (let i = 0; i < n - 1; i++) {
      const h = s[i + 1] - s[i], k = 4 * i;
      worst.interp = Math.max(worst.interp, Math.abs(co[k + 3] - y[i]), Math.abs(((co[k] * h + co[k + 1]) * h + co[k + 2]) * h + co[k + 3] - y[i + 1]));
      if (i < n - 2) {
        const d1 = (3 * co[k] * h + 2 * co[k + 1]) * h + co[k + 2], d2 = 6 * co[k] * h + 2 * co[k + 1];
        worst.c1 = Math.max(worst.c1, Math.abs(d1 - co[k + 6]) / (1 + Math.abs(d1)));
        worst.c2 = Math.max(worst.c2, Math.abs(d2 - 2 * co[k + 5]) / (1 + Math.abs(d2)));
      }
    }
    const j = 4 * (n - 3);
    worst.c3 = Math.max(worst.c3, Math.abs(co[0] - co[4]) / (1 + Math.abs(co[0])), Math.abs(co[j] - co[j + 4]) / (1 + Math.abs(co[j])));
    const a = [rnd(), rnd(), rnd(), rnd()], f = (t) => ((a[0] * t + a[1]) * t + a[2]) * t + a[3], fp = (t) => (3 * a[0] * t + 2 * a[1]) * t + a[2];
    const pc = cubicSpline(s, s.map(f)), L = s[n - 1];
    for (let q = 0; q < 40; q++) { const t = L * rnd(); worst.cubic = Math.max(worst.cubic, Math.abs(splineValue(pc, t) - f(t)) / (1 + Math.abs(f(t))), Math.abs(splineSlope(pc, t) - fp(t)) / (1 + Math.abs(fp(t)))); }
  }
  check(`the spline (${cases} random ones, 4 to 201 points) passes through its points with continuous slope and curvature`, worst.interp < 1e-11 && worst.c1 < 1e-11 && worst.c2 < 1e-10,
    `interpolation ${e2(worst.interp)}, slope jump ${e2(worst.c1)}, curvature jump ${e2(worst.c2)}`);
  check("it is the not-a-knot spline: no third-derivative jump at the second and next-to-last points, and a cubic is reproduced", worst.c3 < 1e-9 && worst.cubic < 1e-10, `jump ${e2(worst.c3)}, cubic to ${e2(worst.cubic)}`);
}
{
  /* The whole Newton matrix part-way through an iteration, column by column, against differences of the whole
     residual (the stations' distances following the stagnation point). NACA 4415, alpha 8, Re 6e6, 10 iterations. */
  const M = createFoil({ naca: "4415" }); M.oper.alpha = 8; M.oper.Re = 6e6; M.oper.Ma = 0; M.param.niglob = 10;
  solveViscous(M);
  const Nsys = M.glob.Nsys, U0 = Float64Array.from(M.glob.U), Istag0 = [...M.isol.Istag];
  const full = () => { internals.stagpointMove(M); buildGlobSys(M); const { RV, R } = internals.assembleGlob(M); return { RV, R: Float64Array.from(R) }; };
  const base = full(), Is = M.vsol.Is, pick = new Set([4 * M.isol.Istag[0] + 3, 4 * M.isol.Istag[1] + 3]);
  for (const s of Is) for (const j of [s[0], s[1], s[2], s[s.length - 1]]) for (let k = 0; k < 4; k++) pick.add(4 * j + k);
  for (let is = 0; is < 2; is++) for (let i = 1; i < Is[is].length; i++) if (M.vsol.turb[Is[is][i - 1]] !== M.vsol.turb[Is[is][i]]) for (const j of [Is[is][i - 1], Is[is][i]]) for (let k = 0; k < 4; k++) pick.add(4 * j + k);
  while (pick.size < 60) pick.add(Math.floor(rnd() * 4 * Nsys));
  const nn = base.R.length; let n = 0, big = 0, cols = 0, worst = 0;
  for (const k of pick) {
    const v = U0[k], h = 1e-6 * Math.max(Math.abs(v), k % 4 === 2 ? 1e-3 : 1e-9);
    M.glob.U = Float64Array.from(U0); M.glob.U[k] = v + h; const Rp = full().R, moved1 = M.isol.Istag[0] !== Istag0[0];
    M.glob.U = Float64Array.from(U0); M.glob.U[k] = v - h; const Rm = full().R, moved2 = M.isol.Istag[0] !== Istag0[0];
    if (moved1 || moved2) continue;
    cols++;
    let colNorm = 0; for (let r = 0; r < nn; r++) colNorm = Math.max(colNorm, Math.abs(base.RV.a[r * nn + k]));
    for (let r = 0; r < nn; r++) {
      const fd = (Rp[r] - Rm[r]) / (2 * h), an = base.RV.a[r * nn + k], e = Math.abs(fd - an) / (Math.abs(fd) + Math.abs(an) + 1e-6 * colNorm + 1e-300);
      n++; if (e > worst) worst = e; if (e > 1e-3) big++;
    }
  }
  /* A missing coupling term gives entries that differ by O(1) in a whole column; difference noise on the
     small entries of a column reaches a few 1e-4. */
  check(`the Newton matrix: ${cols} columns (${n} entries) agree with differences of the whole residual`, cols >= 50 && big === 0, `worst relative difference ${e2(worst)}; entries over 1e-3: ${big}`);
}
{
  /* Deviation 2: the reordered factorisation against plain partial pivoting. */
  let w = 0; const lines = [];
  for (const [naca, alpha, Re, Ma] of [["2412", 2, 1e6, 0.4], ["0012", 5, 3e6, 0], ["23012", 8, 6e6, 0.15]]) {
    const r = [true, false].map((plain) => { const M = createFoil({ naca }); M.oper.alpha = alpha; M.oper.Re = Re; M.oper.Ma = Ma; M.param.plainLU = plain; solveViscous(M); return { conv: M.glob.conv, it: M.glob.iterations, cl: M.post.cl, cd: M.post.cd, cm: M.post.cm }; });
    const d = Math.max(Math.abs(r[0].cl - r[1].cl), Math.abs(r[0].cd - r[1].cd), Math.abs(r[0].cm - r[1].cm));
    w = Math.max(w, r[0].conv && r[1].conv && r[0].it === r[1].it ? d : 1);
    lines.push(`NACA ${naca} a ${alpha}: ${e2(d)}`);
  }
  check("the ordered factorisation gives plain partial pivoting's answer in the same number of iterations (three cases)", w < 1e-9, lines.join("; "));
}

/* ── 3. Against an exact solution ───────────────────────────────────── */
console.log("\n3. AGAINST AN EXACT SOLUTION — the inviscid solver on Karman-Trefftz sections, given as coordinates");
function karmanTrefftz({ eps, kappa, tauDeg, n = 240 }) {
  const b = 1, k = 2 - tauDeg / 180, cx = -eps * b, cy = kappa * b, a = Math.hypot(b - cx, cy), beta = Math.asin(cy / a);
  const cpow = (re, im, p) => { const r = Math.hypot(re, im) ** p, t = Math.atan2(im, re) * p; return [r * Math.cos(t), r * Math.sin(t)]; };
  const x = [], z = [];
  for (let i = 0; i <= n; i++) {
    const th = -beta + 2 * Math.PI * (0.5 * (1 - Math.cos(Math.PI * i / n)));
    const zr = cx + a * Math.cos(th), zi = cy + a * Math.sin(th);
    const [pr, pi] = cpow(zr + b, zi, k), [mr, mi] = i === 0 || i === n ? [0, 0] : cpow(zr - b, zi, k);
    const nr = pr + mr, ni = pi + mi, dr = pr - mr, di = pi - mi, den = dr * dr + di * di;
    x.push(k * b * (nr * dr + ni * di) / den); z.push(k * b * (ni * dr - nr * di) / den);
  }
  const x0 = Math.min(...x), ch = Math.max(...x) - x0;
  return { x: x.map((v) => (v - x0) / ch), z: z.map((v) => v / ch), a, c: ch, beta };
}
{
  /* Lift of the mapped circle with the Kutta condition: cl = 8 pi (a / c) sin(alpha + beta). */
  const err = { 199: 0, 399: 0 }, lines = [];
  for (const shape of [{ eps: 0.08, kappa: 0, tauDeg: 10 }, { eps: 0.08, kappa: 0.05, tauDeg: 10 }, { eps: 0.12, kappa: 0.08, tauDeg: 16 }]) {
    const g = karmanTrefftz(shape);
    for (const npanel of [199, 399]) for (const alpha of [4, 8]) {
      const M = createFoil({ x: g.x, z: g.z, npanel }); M.oper.alpha = alpha; solveInviscid(M);
      const exact = 8 * Math.PI * (g.a / g.c) * Math.sin(alpha * Math.PI / 180 + g.beta), e = Math.abs(M.post.cl / exact - 1);
      err[npanel] = Math.max(err[npanel], e);
      if (npanel === 199 && alpha === 4) lines.push(`cl ${M.post.cl.toFixed(5)} against ${exact.toFixed(5)}`);
    }
  }
  /* Measured: 0.07 % at worst with 199 panels at these angles, 0.03 % with 399. A wrong Kutta condition or
     panel integral is off by percent. */
  check("three sections, 4 and 8 degrees, 199 panels: lift within 0.2 % of the closed form", err[199] < 0.002, `worst ${(100 * err[199]).toFixed(3)} %; at 4 degrees: ${lines.join("; ")}`);
  check("with 399 panels the error is under 0.6 of that with 199: the method converges on the exact lift", err[399] < 0.6 * err[199], `${(100 * err[399]).toFixed(3)} % against ${(100 * err[199]).toFixed(3)} %`);
}

/* ── 4. The paper's result ──────────────────────────────────────────── */
console.log("\n4. THE PAPER'S RESULT — Fidkowski, AIAA Journal 60(5) 2022, Table 1: NACA 2412, Re 1e6, alpha 2 deg, Mach 0.4");
{
  const M = createFoil({ naca: "2412" }); M.oper.alpha = 2; M.oper.Re = 1e6; M.oper.Ma = 0.4;
  solveViscous(M);
  const P = M.post, xl = M.vsol.Xt[0][1], xu = M.vsol.Xt[1][1];
  check("converged", M.glob.conv === true && M.glob.iterations <= 20, `${M.glob.iterations} iterations, residual ${e2(M.glob.Rnorm)}`);
  /* The paper prints cl and cm to four decimals, cd and cdf to five, the transition locations to five. */
  check("cl 0.4889, cm -0.0501 as printed", P.cl.toFixed(4) === "0.4889" && P.cm.toFixed(4) === "-0.0501", `cl ${P.cl.toFixed(6)}, cm ${P.cm.toFixed(6)}`);
  check("cd 0.00617, skin-friction cd 0.00421 as printed", P.cd.toFixed(5) === "0.00617" && P.cdf.toFixed(5) === "0.00421", `cd ${P.cd.toFixed(7)}, cdf ${P.cdf.toFixed(7)}`);
  check("transition at 0.49082 of chord on the upper surface and 0.94872 on the lower, within 0.0001", Math.abs(xu - 0.49082) < 1e-4 && Math.abs(xl - 0.94872) < 1e-4, `upper ${xu.toFixed(5)}, lower ${xl.toFixed(5)}`);
  /* The highest edge Mach number is the project's addition. Written out here from the energy equation:
     Karman-Tsien speed uk = u (1 - l) / (1 - l (u/V)^2) with l = M^2 / (1 + sqrt(1 - M^2))^2, and the
     speed of sound a^2 = a_inf^2 + (gamma - 1)/2 (V^2 - uk^2) with a_inf = V/M. */
  const Minf = 0.4, V = M.param.Vinf, gam = M.param.gam, l = Minf ** 2 / (1 + Math.sqrt(1 - Minf ** 2)) ** 2;
  let top = 0;
  for (let j = 0; j < M.glob.Nsys; j++) {
    const u = M.glob.U[4 * j + 3], uk = u * (1 - l) / (1 - l * (u / V) ** 2);
    top = Math.max(top, uk / Math.sqrt((V / Minf) ** 2 + 0.5 * (gam - 1) * (V * V - uk * uk)));
  }
  check("the highest edge Mach number is the largest uk/a over the stations, the speed of sound from the energy equation", gam === 1.4 && Math.abs(maxEdgeMach(M) - top) < 1e-12 && top > Minf + 0.1 && top < 1,
    `${maxEdgeMach(M).toFixed(6)} against ${top.toFixed(6)}; free stream ${Minf}`);
}

/* ── 5. Continuation in angle ───────────────────────────────────────── */
console.log("\n5. CONTINUATION IN ANGLE — the kept-state start");
const polarOf = (o) => computePolar({ Ma: 0, ncrit: 9, ...o });
const sweep4415 = () => polarOf({ naca: "4415", Re: 6165874, Ma: 0.1991, alphas: [-2, -1, 0, 1, 2] });
{
  /* Deviation 4. The kept state satisfies the three boundary-layer equations at once; only the edge-velocity
     equation shows that the angle changed. Without that test every angle "converged" in one iteration with
     the first angle's drag. */
  const fresh = (alpha) => { const M = createFoil({ naca: "4415" }); M.oper.Re = 6e6; M.oper.alpha = alpha; solveViscous(M); return M; };
  const M = fresh(2), cd2 = M.post.cd, cl2 = M.post.cl;
  M.oper.alpha = 6; continueViscous(M);
  const F = fresh(6);
  check("from 2 to 6 degrees the kept-state start iterates and reaches the solution a fresh start reaches", M.glob.conv && F.glob.conv && M.glob.iterations > 1
    && Math.abs(M.post.cl - F.post.cl) < 1e-8 && Math.abs(M.post.cd - F.post.cd) < 1e-8 && Math.abs(M.post.cm - F.post.cm) < 1e-8,
    `${M.glob.iterations} iterations; cl ${M.post.cl.toFixed(6)} against ${F.post.cl.toFixed(6)} (at 2 degrees it was ${cl2.toFixed(4)}); cd ${M.post.cd.toFixed(6)} against ${F.post.cd.toFixed(6)} (was ${cd2.toFixed(6)})`);
  check("the edge-velocity equation holds at the converged state, as the boundary-layer equations do", internals.edgeResidualNorm(M) < 1e-10 && M.glob.Rnorm < 1e-10, `${e2(internals.edgeResidualNorm(M))} and ${e2(M.glob.Rnorm)}`);
  /* Deviation 3. On the next step the transition equation has more than one crossing in its interval.
     With mfoil's rule (Newton from the middle of the interval) put back, this step ran its 50 iterations
     and stopped at a residual of 1.3e-2; with the first crossing it converges. */
  M.oper.alpha = 8; continueViscous(M);
  check("on from 6 to 8 degrees it converges: the transition location is the first crossing in its interval, not whichever one Newton's method lands on", M.glob.conv === true && M.glob.iterations <= 25
    && M.glob.Rnorm < 1e-10 && M.post.cl > 1.30 && M.post.cl < 1.37, `${M.glob.iterations} iterations, residual ${e2(M.glob.Rnorm)}; cl ${M.post.cl.toFixed(6)}, cd ${M.post.cd.toFixed(6)}`);
}
{
  /* The routes to one angle, with the flow solver replaced by a rule. A state here is just its angle. */
  const route = (rule, last, start, opts) => {
    const calls = [];
    const r = reach((a, from, mode) => { calls.push([+a.toFixed(4), from ? from.alpha : null, mode ?? ""]); return rule(a, from, mode) ? { alpha: a } : null; }, 6, last, start, opts);
    return { r, calls: JSON.stringify(calls) };
  };
  const at4 = { alpha: 4 }, none = route(() => false, at4, "kept");
  check("one angle is tried from its neighbour by the kept state, then by mfoil's restart, then from a fresh boundary layer, then in two and in four steps; a set of steps ends at its first failure",
    none.r.ok === false && none.r.tries === 5 && none.calls === JSON.stringify([[6, 4, "kept"], [6, 4, "restart"], [6, null, ""], [5, 4, "kept"], [4.5, 4, "kept"]]), none.calls);
  const small = route((a, from, mode) => !!from && mode === "kept" && Math.abs(a - from.alpha) < 0.6, at4, "kept");
  check("where only half-degree steps converge the angle is reached in four steps, each from the one before, and the state returned is the last step's", small.r.ok === true && small.r.how === "4 steps" && small.r.tries === 8
    && small.r.snap.alpha === 6 && small.calls.endsWith(JSON.stringify([[5, 4, "kept"], [4.5, 4, "kept"], [5, 4.5, "kept"], [5.5, 5, "kept"], [6, 5.5, "kept"]]).slice(1)), small.calls);
  const quick = route(() => false, at4, "kept", { quick: true }), noFresh = route(() => false, at4, "kept", { noFresh: true }), plainStart = route(() => false, at4, "restart"), first = route(() => true, null, "kept");
  check("the quick routes are the two that start from the neighbour in one step; a fresh start already tried is not repeated; the restart-only mode never uses the kept state; with no neighbour there is the fresh start alone",
    quick.r.tries === 2 && quick.calls === JSON.stringify([[6, 4, "kept"], [6, 4, "restart"]])
    && noFresh.r.tries === 4 && noFresh.calls === JSON.stringify([[6, 4, "kept"], [6, 4, "restart"], [5, 4, "kept"], [4.5, 4, "kept"]])
    && plainStart.r.tries === 4 && plainStart.calls === JSON.stringify([[6, 4, "restart"], [6, null, ""], [5, 4, "restart"], [4.5, 4, "restart"]])
    && first.r.ok && first.r.how === "fresh" && first.r.tries === 1 && first.calls === JSON.stringify([[6, null, ""]]), `${quick.calls} | ${noFresh.calls} | ${plainStart.calls} | ${first.calls}`);
}
{
  /* The order of a sweep, with the flow solver replaced by a rule that says which attempts succeed. */
  const script = (A, rule, opts) => {
    const calls = [], rows = [];
    sweep(A, (i, j, o) => { calls.push([A[i], j == null ? null : A[j], o.quick ? "quick" : o.noFresh ? "noFresh" : ""]); return { ok: rule(A[i], j == null ? null : A[j]), tries: 1, how: j == null ? "fresh" : "kept" }; },
      (i, r, again) => { rows[i] = { alpha: A[i], ok: r.ok, tries: r.tries, again }; }, opts);
    return { calls: JSON.stringify(calls), rows };
  };
  const A = [-2, -1, 0, 1, 2, 3, 4, 5, 6], lostOf = (s) => s.rows.filter((r) => !r.ok).map((r) => r.alpha);
  const plain = script(A, () => true);
  check("the sweep starts fresh at the angle nearest zero, goes up from it and then down from it, each angle from its neighbour", plain.calls
    === JSON.stringify([[0, null, ""], [1, 0, ""], [2, 1, ""], [3, 2, ""], [4, 3, ""], [5, 4, ""], [6, 5, ""], [-1, 0, ""], [-2, -1, ""]]) && lostOf(plain).length === 0, plain.calls);
  const seed = script(A, (a, from) => !(from == null && a === 0));
  check("when the fresh start fails at the first angle, the next nearest is started fresh and the first is reached from it: no angle is given up untried", lostOf(seed).length === 0
    && seed.calls.startsWith(JSON.stringify([[0, null, ""], [-1, null, ""], [0, -1, "noFresh"], [1, 0, ""]]).slice(0, -1)) && seed.rows[2].tries === 2, `${seed.calls}; lost ${JSON.stringify(lostOf(seed))}`);
  const far = script(A, (a, from) => !(a === 3 && from === 2));
  check("an angle with no solution from below is tried once more from the converged angle above it, by the quick routes", lostOf(far).length === 0 && far.calls.endsWith(',[3,4,"quick"]]')
    && far.rows[5].again === true && far.rows[5].tries === 2 && far.calls.includes("[4,2,"), far.calls);
  /* Two angles in a row without a solution: the sweep stops carrying the direction on from its neighbour
     and tries a fresh start at each angle beyond. (NACA 2412 at the default wing's flow and Ncrit 6 has no
     solution at 4 and 5 degrees; a fresh start at 6 converges, and the old sweep never tried it.) */
  const jump = script(A, (a, from) => !((a === 3 || a === 4) && from !== a + 1));
  check("after two angles in a row without a solution a fresh start is tried at the next angle and the sweep carries on from it; the two are then reached from above, the nearer first", lostOf(jump).length === 0
    && jump.calls === JSON.stringify([[0, null, ""], [1, 0, ""], [2, 1, ""], [3, 2, ""], [4, 2, ""], [5, null, ""], [6, 5, ""], [-1, 0, ""], [-2, -1, ""], [4, 5, "quick"], [3, 4, "quick"]])
    && jump.rows[5].again === true && jump.rows[6].again === true, jump.calls);
  const B = [-5, -4, -3, -2, -1, 0, 1], down = script(B, (a, from) => !((a === -1 || a === -2) && from !== a - 1));
  check("the same going down: a fresh start past the two, and they are reached from below", down.rows.every((r) => r.ok)
    && down.calls === JSON.stringify([[0, null, ""], [1, 0, ""], [-1, 0, ""], [-2, 0, ""], [-3, null, ""], [-4, -3, ""], [-5, -4, ""], [-2, -3, "quick"], [-1, -2, "quick"]]), down.calls);
  const L = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9], stop = script(L, (a) => a < 3);
  check(`after ${JUMP_TRIES} such fresh starts in a row without a solution the angles beyond are not tried and say so (tries 0); the other direction is not affected`, JSON.stringify(lostOf(stop)) === "[3,4,5,6,7,8,9]"
    && JUMP_TRIES === 3 && stop.calls === JSON.stringify([[0, null, ""], [1, 0, ""], [2, 1, ""], [3, 2, ""], [4, 2, ""], [5, null, ""], [6, null, ""], [7, null, ""], [-1, 0, ""], [-2, -1, ""]])
    && stop.rows.slice(5, 10).every((r) => r.tries === 1) && stop.rows[10].tries === 0 && stop.rows[11].tries === 0 && stop.rows[0].ok, stop.calls);
  /* Two bands without a solution, each four angles wide: the fresh start converges at the third angle
     tried past each. The count of fresh starts begins again after one converges, or the second band's
     third would not be tried. */
  const T = Array.from({ length: 15 }, (_, i) => i), twice = script(T, (a) => !((a >= 3 && a <= 6) || (a >= 9 && a <= 12)));
  check("a fresh start that converges only at the third angle tried still carries the sweep on, and the count begins again after it: a second band is passed the same way", JSON.stringify(lostOf(twice)) === "[3,4,5,6,9,10,11,12]"
    && twice.calls === JSON.stringify([[0, null, ""], [1, 0, ""], [2, 1, ""], [3, 2, ""], [4, 2, ""], [5, null, ""], [6, null, ""], [7, null, ""], [8, 7, ""], [9, 8, ""], [10, 8, ""], [11, null, ""], [12, null, ""], [13, null, ""], [14, 13, ""], [12, 13, "quick"], [6, 7, "quick"]])
    && twice.rows[6].tries === 2 && twice.rows[12].tries === 2 && twice.rows[13].ok && twice.rows[14].ok, twice.calls);
  /* A fresh start is not repeated where the first step already tried one: here it failed at 0, -1, 1
     and -2 before 2 converged, so going down the fresh starts pass over -1 and -2 and begin at -3. */
  const C = [-4, -3, -2, -1, 0, 1, 2, 3], spent = script(C, (a) => a >= 2 || a <= -3);
  check("going down, an angle whose fresh start already failed is not started fresh a second time, and still counts as tried", spent.calls
    === JSON.stringify([[0, null, ""], [-1, null, ""], [1, null, ""], [-2, null, ""], [2, null, ""], [3, 2, ""], [1, 2, "noFresh"], [0, 2, "noFresh"], [-3, null, ""], [-4, -3, ""], [-2, -3, "quick"]])
    && spent.rows[0].ok && spent.rows[1].ok && !spent.rows[2].ok && spent.rows[2].tries === 2 && !spent.rows[3].ok && spent.rows[3].tries === 1, spent.calls);
  const never = script(A, (a, from) => from != null);
  check(`when no fresh start converges at the ${SEED_TRIES} angles nearest zero the sweep ends there: every angle is without a solution, none claimed`, lostOf(never).length === A.length
    && never.calls === JSON.stringify([[0, null, ""], [-1, null, ""], [1, null, ""], [-2, null, ""], [2, null, ""]]), never.calls);
}
{
  /* The case that showed it: at the default wing's Reynolds and Mach numbers the fresh start at 0 degrees
     does not converge for this section, and the old sweep left 0 degrees out. */
  const p = sweep4415();
  check("NACA 4415 at Re 6.17e6, Mach 0.199, -2 to 2 degrees: every angle has a solution, and CL rises through them", p.rows.every((r) => r.converged) && p.rows.every((r, i) => i === 0 || r.cl > p.rows[i - 1].cl + 0.08),
    p.rows.map((r) => `${r.alpha}: ${r.converged ? `${r.cl.toFixed(4)} (${r.how}, ${r.tries})` : "none"}`).join("; "));
  /* A surface still laminar at its trailing edge: the solver's stored transition location is then left over
     from an earlier state (0.9998 here), and the polar reports 1. */
  const q = computePolar({ naca: "2412", Re: 1e6, Ma: 0, ncrit: 9, alphas: [0, 2, 4, 6] }).rows;
  check("NACA 2412, Re 1e6: with angle the upper surface's transition moves forward and the lower surface's aft, and the lower is reported as 1 once that surface is laminar to the trailing edge", q.every((r) => r.converged)
    && q[0].xtrBot > 0.6 && q[0].xtrBot < 0.75 && q[1].xtrBot > q[0].xtrBot && q[1].xtrBot < 1 && q[2].xtrBot === 1 && q[3].xtrBot === 1
    && q[0].xtrTop < 0.7 && q.every((r, i) => i === 0 || r.xtrTop < q[i - 1].xtrTop) && q.every((r) => r.machMax === 0),
    q.map((r) => `${r.alpha}: lower ${r.xtrBot?.toFixed(5)}, upper ${r.xtrTop?.toFixed(3)}`).join("; "));
}
const A_TUNNEL = [0, 2, 4, 6, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
/* NACA Report 586, Table I: effective Reynolds number (millions) nearest 6, cl max, cd0 min. */
const TR586 = [["0012", 6.28, 1.62, 0.0073], ["2412", 6.10, 1.68, 0.0080], ["4415", 6.28, 1.66, 0.0093], ["23012", 6.07, 1.67, 0.0079]];
const tunnel = TR586.map(([naca, ReM, clmax, cdmin]) => ({ naca, ReM, clmax, cdmin, polar: polarOf({ naca, Re: ReM * 1e6, alphas: A_TUNNEL }) }));
{
  const t = tunnel.find((x) => x.naca === "2412"), old = polarOf({ naca: "2412", Re: t.ReM * 1e6, alphas: A_TUNNEL, start: "restart" });
  const both = t.polar.rows.filter((r, i) => r.converged && old.rows[i].converged);
  let w = 0; t.polar.rows.forEach((r, i) => { const q = old.rows[i]; if (r.converged && q.converged) w = Math.max(w, Math.abs(r.cl - q.cl), Math.abs(r.cd - q.cd), Math.abs(r.cm - q.cm)); });
  /* Deviation 5. Same equations, same tolerance, another start. Measured 1e-11; two different roots differ
     by 1e-5 or more (see solver.js, continueViscous). */
  check(`NACA 2412 at Re ${t.ReM}e6, ${A_TUNNEL.length} angles: the kept-state start and mfoil's restart give the same cl, cd and cm wherever both converge`, both.length >= 14 && w < 1e-8,
    `${both.length} angles in common, worst difference ${e2(w)}; kept-state ${t.polar.rows.filter((r) => r.converged).length} converged, restart ${old.rows.filter((r) => r.converged).length}`);
  check("kept-state rows say how each angle was reached, the first from a fresh start", t.polar.rows.find((r) => r.alpha === 0).how === "fresh" && t.polar.rows.filter((r) => r.how === "kept").length >= 12,
    t.polar.rows.map((r) => r.how ?? "none").join(" "));
}

/* ── 6. Against the tunnel ──────────────────────────────────────────── */
console.log("\n6. AGAINST THE TUNNEL — NACA Report 586, Table I, at its effective Reynolds number nearest 6 million (Ncrit 9, Mach 0)");
{
  const rl = [], rd = [];
  for (const t of tunnel) {
    const p = readPolar(t.polar), cdmin = Math.min(...p.usable.map((r) => r.cd));
    t.ratioCL = p.top.cl / t.clmax; t.ratioCD = cdmin / t.cdmin; rl.push(t.ratioCL); rd.push(t.ratioCD);
    check(`NACA ${t.naca}, Re ${t.ReM}e6: every one of the ${A_TUNNEL.length} angles converges, and CL turns down before 20 degrees`, p.lost.length === 0 && p.peaked === true,
      `highest CL ${p.top.cl.toFixed(4)} at ${p.top.alpha} deg (tunnel ${t.clmax}: ${(100 * (t.ratioCL - 1)).toFixed(1)} % above); least CD ${cdmin.toFixed(5)} (tunnel ${t.cdmin}: ${(100 * (1 - t.ratioCD)).toFixed(1)} % below)`);
  }
  const lo = Math.min(...rl), hi = Math.max(...rl), dlo = Math.min(...rd), dhi = Math.max(...rd);
  /* The panel prints these bands in whole percent. Each end is held to one percentage point, so the printed
     words stay true; a solver change that moves a section's highest CL or least CD by more shows here. */
  check(`computed highest CL is ${Math.round(100 * (CLMAX_AGAINST_TR586.low - 1))} to ${Math.round(100 * (CLMAX_AGAINST_TR586.high - 1))} % above the tunnel's, the band the panel prints`,
    Math.abs(lo - CLMAX_AGAINST_TR586.low) < 0.01 && Math.abs(hi - CLMAX_AGAINST_TR586.high) < 0.01, `measured ${lo.toFixed(4)} to ${hi.toFixed(4)}; printed ${CLMAX_AGAINST_TR586.low} to ${CLMAX_AGAINST_TR586.high}`);
  check(`computed least CD is ${Math.round(100 * (1 - CDMIN_AGAINST_TR586.high))} to ${Math.round(100 * (1 - CDMIN_AGAINST_TR586.low))} % below the tunnel's, the band the panel prints`,
    Math.abs(dlo - CDMIN_AGAINST_TR586.low) < 0.01 && Math.abs(dhi - CDMIN_AGAINST_TR586.high) < 0.01, `measured ${dlo.toFixed(4)} to ${dhi.toFixed(4)}; printed ${CDMIN_AGAINST_TR586.low} to ${CDMIN_AGAINST_TR586.high}`);
}

/* ── 7. From the polar to the sizing ────────────────────────────────── */
console.log("\n7. FROM THE POLAR TO THE SIZING — what is kept, what is refused, the worker, the selection, the file");
const P = { ...DEFAULT_PARAMS };
const t4415 = tunnel.find((x) => x.naca === "4415");
const m4415 = (() => { const g = nacaPoints("4415"); return measureSection(g.x, g.z); })();
const made = sectionFromPolar({ polar: t4415.polar, measured: m4415, label: "NACA 4415", kind: "naca" });
{
  /* a polar built by hand: CL rises to 12 degrees then falls; drag least at 2 degrees; one angle lost, one supersonic */
  const row = (alpha, cl, cd, extra = {}) => ({ alpha, converged: true, cl, cd, cm: -0.05 - 0.001 * alpha, machMax: 0.3, ...extra });
  const rows = [row(-2, 0.0, 0.0062), row(0, 0.2, 0.0058), row(2, 0.4, 0.0055), row(4, 0.6, 0.0059), row(6, 0.8, 0.0071), row(8, 1.0, 0.0091), row(10, 1.15, 0.0125),
    row(12, 1.25, 0.019), { alpha: 13, converged: false, tries: 6 }, row(14, 1.10, 0.060), row(16, 1.40, 0.02, { machMax: 1.05 })];
  const p = readPolar({ rows: rows.slice().reverse() });
  check("rows are read in ascending angle; an angle with no solution and an angle with supersonic flow are named and left out",
    p.rows[0].alpha === -2 && JSON.stringify(p.lost) === "[13]" && JSON.stringify(p.untried) === "[]" && JSON.stringify(p.sonic) === "[16]" && p.usable.length === 9);
  const cut = readPolar({ rows: [...rows.filter((q) => q.alpha <= 12), { alpha: 13, converged: false, tries: 6 }, { alpha: 14, converged: false, tries: 9 }, { alpha: 15, converged: false, tries: 0 }, { alpha: 16, converged: false, tries: 0 }] });
  check("angles the sweep did not attempt are told apart from angles it tried", JSON.stringify(cut.lost) === "[13,14,15,16]" && JSON.stringify(cut.untried) === "[15,16]");
  {
    /* The sentences the panel prints. Their counts are written out as words, so they are held here to the
       sweep's constants (and to the scripted sweeps of section 5, which show two angles before a fresh start). */
    const WORD = { 3: "three", 5: "five" };
    const said = untriedSentence(cut), none = readPolar({ rows: [-1, 0, 1].map((a) => ({ alpha: a, converged: false, tries: 1 })).concat([{ alpha: 2, converged: false, tries: 0 }]) });
    check("the panel's sentence about untried angles names them and gives the sweep's own counts; a polar with no solution at all gets the other sentence; a full polar gets none",
      said === `After two angles in a row without a solution a fresh start is tried at each of the next ${WORD[JUMP_TRIES]}; none of those converged, so the sweep stopped in that direction and 15°, 16° were not tried.`
      && untriedSentence(none) === `No start converged at the ${WORD[SEED_TRIES]} angles nearest zero, so 2° was not tried.` && untriedSentence(p) === "", `${said} | ${untriedSentence(none)}`);
    const rising = readPolar({ rows: rows.filter((q) => q.alpha <= 10) });
    check("a highest CL that is not a maximum is said to be one of two things: the range ended while CL was rising (widen it), or the higher angles gave nothing usable (widening does not help)",
      notMaximumSentence(p) === "" && rising.peaked === false && /^CL had not turned down by the last computed angle: .*not a maximum\. Widen the angles to find it\.$/.test(notMaximumSentence(rising))
      && cut.peaked === false && notMaximumSentence(cut) === "No angle above 12° gave a solution that can be used: this is the highest lift reached, not a maximum.", `${notMaximumSentence(rising)} | ${notMaximumSentence(cut)}`);
  }
  check("the highest CL is the highest of the angles kept, not the supersonic row's, and it counts as a maximum because CL is lower at a higher angle", p.top.alpha === 12 && p.top.cl === 1.25 && p.peaked === true);
  const r = sectionFromPolar({ polar: { Re: 2e6, Ma: 0.1, ncrit: 9, rows }, measured: { tc: 0.1234, xtc: 0.3, camber: 0.02, xcamber: 0.4 }, label: "Test section", kind: "file" });
  const fitRows = rows.filter((q) => q.converged && q.machMax < 1 && q.alpha <= 12);
  let sxy = 0, sxx = 0; for (const q of fitRows) { const x = (q.cl - 0.4) ** 2, y = q.cd - 0.0055; sxy += x * y; sxx += x * x; }
  check("the section: CLmax 1.25, least drag 0.0055 at CL 0.4 with the CM of that row, t/c as measured, marked as computed", r.ok && r.record.CLmax === 1.25 && r.record.CDmin === 0.0055 && r.record.CLd === 0.4
    && Math.abs(r.record.CM - (-0.052)) < 1e-12 && r.record.tc === 0.1234 && r.record.cmFromPolar === true && isComputedSection(r.record) && r.record.name === "Test section (computed)", JSON.stringify(r.record ?? r.error).slice(0, 200));
  check("k is fitted over the 8 angles up to the highest lift: the post-stall row (CD 0.060) is not in the fit", r.ok && r.record.points === 8 && Math.abs(r.record.kPolar - sxy / sxx) < 1e-15 && r.record.kPolar < 0.03, `k ${r.record?.kPolar}`);
  check("the record says what it was computed at and is not mistaken for a pasted polar", r.ok && r.record.computed.Re === 2e6 && r.record.computed.Ma === 0.1 && r.record.computed.ncrit === 9 && r.record.computed.asked === 11
    && r.record.computed.converged === 10 && r.record.computed.alphaCLmax === 12 && /Re 2\.00e6, Mach 0\.10, Ncrit 9/.test(r.record.source) && !isOldPastedPolar(r.record));
  const rising = sectionFromPolar({ polar: { Re: 2e6, Ma: 0, ncrit: 9, rows: rows.filter((q) => q.alpha <= 12) }, measured: { tc: 0.12, xtc: 0.3, camber: 0, xcamber: 0 }, label: "Rising", kind: "naca" });
  check("a polar whose CL is still rising at its last angle is marked: the highest CL reached, not a maximum", rising.ok && rising.record.computed.peaked === false && rising.record.CLmax === 1.25);
  const typed = sectionFromPolar({ polar: { Re: 2e6, Ma: 0, ncrit: 9, rows }, measured: { tc: 0.12, xtc: 0.3, camber: 0, xcamber: 0 }, label: "Typed", kind: "naca", CLmaxUse: "1.10" });
  check("a CLmax typed in its place is handed over, and the computed one is kept beside it", typed.ok && typed.record.CLmax === 1.1 && typed.record.computed.CLmaxComputed === 1.25 && typed.record.computed.CLmaxTyped === true
    && r.record.computed.CLmaxTyped === false && sectionFromPolar({ polar: { Re: 2e6, Ma: 0, ncrit: 9, rows }, measured: { tc: 0.12, xtc: 0.3, camber: 0, xcamber: 0 }, label: "T", kind: "naca", CLmaxUse: "-1" }).ok === false);
  const few = sectionFromPolar({ polar: { Re: 2e6, Ma: 0, ncrit: 9, rows: rows.slice(0, 4) }, measured: { tc: 0.12, xtc: 0.3, camber: 0, xcamber: 0 }, label: "Few", kind: "naca" });
  check("four angles are not enough to fit a polar, and the refusal says so", few.ok === false && /at least 5/.test(few.error), few.error);
}
{
  const bad = [[anglesOf("", 10, 1), /first angle/], [anglesOf(0, 10, 0), /step must be more than zero/], [anglesOf(5, 5, 1), /last angle must be more/], [anglesOf(-40, 10, 1), /between -30 and 30/],
    [anglesOf(-10, 20, 0.1), /at most 81/], [anglesOf(0, 3, 1), /at least 5/], [flowOf(0, 0.2, 9), /Reynolds number must be more than zero/], [flowOf(1e6, 1, 9), /Mach number must be/], [flowOf(1e6, -0.1, 9), /Mach number must be/], [flowOf(1e6, 0.2, 0), /Ncrit must be more/]];
  check("answers that cannot be computed are refused, each with its reason (six ranges of angles, four flows)", bad.every(([r, re]) => r.ok === false && re.test(r.error)), bad.filter(([r, re]) => !(r.ok === false && re.test(r.error))).map(([r]) => r.error ?? "accepted").join("; "));
  const d = anglesOf(DEFAULT_ANGLES.from, DEFAULT_ANGLES.to, DEFAULT_ANGLES.step);
  check("the default answers: -4 to 20 degrees by 1 (25 angles), and Ncrit 9", d.ok && d.alphas.length === 25 && d.alphas[0] === -4 && d.alphas[24] === 20 && AIR_CHOICES.find((x) => x.id === DEFAULT_AIR).ncrit === 9);
  /* XFOIL 6.9 User Primer, "Transition criterion": the printed situations and ranges */
  check("the five kinds of air are the XFOIL primer's, each at the middle of its printed range", JSON.stringify(AIR_CHOICES.map((x) => [x.label, x.range, x.ncrit]))
    === JSON.stringify([["Sailplane", [12, 14], 13], ["Motorglider", [11, 13], 12], ["Clean wind tunnel", [10, 12], 11], ["Average wind tunnel", [9, 9], 9], ["Dirty wind tunnel", [4, 8], 6]]));
}
{
  /* the worker, driven as the panel drives it */
  const sent = []; globalThis.self = { postMessage: (m) => sent.push(m) };
  await import("../src/panels/section-flow-worker.js");
  const alphas = anglesOf(0, 8, 2).alphas;
  globalThis.self.onmessage({ data: { job: { naca: "2412", Re: 1e6, Ma: 0.4, ncrit: 9, alphas } } });
  const pts = sent.filter((m) => m.type === "point"), done = sent[sent.length - 1];
  check("the worker reports each angle as it is solved, then the whole polar", pts.length === 5 && pts.every((m, i) => m.done === i + 1 && m.total === 5) && done.type === "done" && done.polar.rows.length === 5 && done.polar.rows.every((r) => r.converged),
    sent.map((m) => m.type).join(" "));
  const r2 = done.polar.rows.find((r) => r.alpha === 2);
  check("its 2-degree row is the paper's Table 1 result, with the highest local Mach number beside it", r2.cl.toFixed(4) === "0.4889" && r2.cd.toFixed(5) === "0.00617" && r2.cm.toFixed(4) === "-0.0501" && r2.machMax > 0.4 && r2.machMax < 1
    && Math.abs(r2.xtrTop - 0.49082) < 1e-4 && Math.abs(r2.xtrBot - 0.94872) < 1e-4, `cl ${r2.cl.toFixed(4)}, cd ${r2.cd.toFixed(5)}, highest Mach ${r2.machMax.toFixed(3)}`);
  /* An angle reached only from its far side, in the solver and not in a script: at Ncrit 6 the sweep cannot
     reach 1 degree from 0 degrees by any route, goes on to 2 degrees, and reaches 1 degree from there. */
  sent.length = 0;
  globalThis.self.onmessage({ data: { job: { naca: "23012", Re: 6.07e6, Ma: 0, ncrit: 6, alphas: [-1, 0, 1, 2, 3] } } });
  const seq = sent.filter((m) => m.type === "point"), last = sent[sent.length - 1], firstTry = seq.find((m) => m.row.alpha === 1), second = seq[seq.length - 1];
  check("the worker reports an angle left without a solution, then the same angle again once it is reached from the other side, without counting it twice", seq.length === 6 && last.type === "done"
    && firstTry.row.converged === false && !firstTry.again && second.again === true && second.row.alpha === 1 && second.row.converged === true && second.done === 5 && seq.every((m) => m.done <= m.total)
    && seq.filter((m) => m.again).length === 1 && last.polar.rows.every((r) => r.converged) && last.polar.rows.every((r, i) => i === 0 || r.cl > last.polar.rows[i - 1].cl + 0.08),
    seq.map((m) => `${m.row.alpha}${m.row.converged ? "" : " none"}: ${m.done}/${m.total}${m.again ? " again" : ""}`).join("; ") + `; 1 degree after ${last.polar?.rows[2].tries} tries, cl ${last.polar?.rows[2].cl?.toFixed(4)}`);
  sent.length = 0;
  globalThis.self.onmessage({ data: { job: { naca: "2412", Re: -1, Ma: 0, ncrit: 9, alphas } } });
  check("a job that cannot run comes back as an error message, not an exception", sent.length === 1 && sent[0].type === "error" && /Re must be positive/.test(sent[0].message), JSON.stringify(sent[0]));
  delete globalThis.self;
}
{
  check("NACA 4415 computed at Re 6.28e6 makes a section: t/c 0.150 measured, CLmax the polar's highest CL, CM negative", made.ok && Math.abs(made.record.tc - 0.15) < 0.0005
    && made.record.CLmax === readPolar(t4415.polar).top.cl && made.record.CM < -0.05 && made.record.CM > -0.15 && made.record.computed.peaked === true,
    made.ok ? `t/c ${made.record.tc}, CLmax ${made.record.CLmax.toFixed(4)}, CDmin ${made.record.CDmin.toFixed(5)} at CL ${made.record.CLd.toFixed(3)}, CM ${made.record.CM.toFixed(4)}, k ${made.record.kPolar.toFixed(5)}` : made.error);
  const SR = runSizing(engineInputs(P, made.record)), none = runSizing(engineInputs(P, null));
  const row = SR.afScored.find((a) => a.category === "Custom");
  check("in the sizing it is scored with the library and carries its own name and where it came from", !!row && row.name === "NACA 4415 (computed)" && /^Computed in the app at Re 6\.28e6, Mach 0\.00, Ncrit 9$/.test(row.source)
    && SR.afScored.length === none.afScored.length + 1 && row.CLmax === made.record.CLmax && row.CM === made.record.CM && row.tc === made.record.tc, `${row?.name}: ${row?.source}`);
  check("it can lose: on the default design this one does, and the sizing's stall speed and take-off mass are then those without it", SR.selAF.category !== "Custom" && SR.selAF.name === none.selAF.name
    && SR.Vstall === none.Vstall && SR.MTOW === none.MTOW, `selected ${SR.selAF.name}; its score ${row.score.toFixed(4)} against ${SR.selAF.score.toFixed(4)}`);
  /* And it can win. The same design cruising at 47 m/s in place of 67 flies at a lift coefficient of 0.9,
     near this section's least drag (CL 0.93) and outside the low-drag range of the library's laminar
     sections. Vstall = sqrt(2 (W/S) / (rho CLmax)) with the same wing loading and air in both runs, so
     Vstall^2 CLmax is the same; each printed speed is rounded to 0.01 m/s. */
  const Pslow = { ...P, vCruise: 47 }, slow = runSizing(engineInputs(Pslow, made.record)), slow0 = runSizing(engineInputs(Pslow, null));
  const srow = slow.afScored.find((a) => a.category === "Custom"), rival = slow.afScored.filter((a) => a.category !== "Custom").reduce((a, b) => (b.score > a.score ? b : a));
  check("on a design cruising at 47 m/s it is chosen, clear of the best library section, and the stall speed is the one its CLmax gives", slow.feasible === true && slow.selAF.category === "Custom"
    && slow.selAF.name === "NACA 4415 (computed)" && srow.score - rival.score > 0.03 && slow.selAF.CLmax === made.record.CLmax && slow0.selAF.category !== "Custom" && slow.WL === slow0.WL
    && slow.Vstall < slow0.Vstall - 2 && Math.abs(slow.Vstall - slow0.Vstall * Math.sqrt(slow0.selAF.CLmax / made.record.CLmax)) < 0.011,
    `score ${srow.score.toFixed(4)} against ${rival.name} ${rival.score.toFixed(4)}; Vstall ${slow.Vstall} m/s against ${slow0.Vstall} with ${slow0.selAF.name} (CLmax ${slow0.selAF.CLmax}): ${(slow0.Vstall * Math.sqrt(slow0.selAF.CLmax / made.record.CLmax)).toFixed(3)} expected`);
  const pasted = runSizing(engineInputs(P, parsePastedPolar("alpha CL CD CM\n0 0.2 0.006 -0.05\n2 0.4 0.0058 -0.05\n4 0.6 0.0065 -0.05\n6 0.8 0.008 -0.05\n8 1.0 0.011 -0.05", "0.12")));
  check("a pasted polar still shows as the user's own (no source of its own)", pasted.afScored.find((a) => a.category === "Custom").source === "User / XFoil");
  const rec = readDesignRecord(JSON.stringify(makeDesignRecord({ params: P, customAirfoil: made.record }))), cont = checkContinuity(rec);
  check("a design saved with it opens with it, the checksum good, and sizes to the same numbers", isComputedSection(rec.customAirfoil) && rec.hashOK === true && !rec.polarNotApplied && cont.status === "identical"
    && rec.customAirfoil.computed.Re === 6.28e6, `status ${cont.status}`);
}

/* ── 8. The tab, rendered ───────────────────────────────────────────── */
console.log("\n8. RENDERED — the panel in the Wing & Aero tab");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".section-flow-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
  writeFileSync(entry, `export { WingAeroTab } from ${JSON.stringify(join(ROOT, "src/tabs/WingAeroTab.jsx").replace(/\\/g, "/"))};
export { SectionFlowReport } from ${JSON.stringify(join(ROOT, "src/panels/SectionFlowPanel.jsx").replace(/\\/g, "/"))};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const tabMod = await import(pathToFileURL(outfile).href);
  const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
  const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²",
    wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
  const noop = () => {};
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const render = (af) => {
    const SR = runSizing(engineInputs(P, af));
    const html = renderToStaticMarkup(React.createElement(tabMod.WingAeroTab, { SR, params: P, U, TTP: {}, tab: 2, customAFData: af, customAFError: null, customAirfoilInput: "",
      setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
    return { html, t: text(html), SR };
  };
  const n = render(null), w = render(made.record);
  const valueOf = (html, id) => (new RegExp(`<input[^>]*value="([^"]*)"[^>]*data-sf="${id}"`).exec(html) ?? new RegExp(`<input[^>]*data-sf="${id}"[^>]*value="([^"]*)"`).exec(html) ?? [])[1];
  check("the panel is in the tab above the paste box, with its three questions and the Compute button", n.html.includes('data-section-flow="panel"') && n.html.indexOf('data-section-flow="panel"') < n.html.indexOf("Paste XFoil")
    && ["1 · Which section?", "2 · What flow does it meet?", "3 · Over which angles?", "Compute the polar"].every((s) => n.t.includes(s)));
  check("Reynolds and Mach numbers are filled in from the sized wing", valueOf(n.html, "re") === String(Math.round(n.SR.Re_)) && Number(valueOf(n.html, "mach")) === +n.SR.Mach.toFixed(3) && n.t.includes("Filled in from the sized wing at cruise"),
    `Re ${valueOf(n.html, "re")} (wing ${n.SR.Re_}), Mach ${valueOf(n.html, "mach")} (wing ${n.SR.Mach})`);
  const slow = n.SR.Vstall / P.vCruise;
  check("it also gives the wing's Reynolds and Mach numbers at the sizing's stall speed, for the highest lift", slow > 0.3 && slow < 0.9
    && n.t.includes(`At the sizing's stall speed the same wing is at Re ${(n.SR.Re_ * slow / 1e6).toFixed(2)}×10⁶, Mach ${(n.SR.Mach * slow).toFixed(3)}: use the stall values to see the highest lift there.`),
    `stall ${n.SR.Vstall} m/s over cruise ${P.vCruise} m/s: Re ${(n.SR.Re_ * slow / 1e6).toFixed(2)}e6, Mach ${(n.SR.Mach * slow).toFixed(3)}`);
  check("the section is drawn and measured before anything is computed, and no result is shown", n.html.includes('data-sf="outline"') && /Measured from the coordinates: t\/c 0\.1\d\d at \d+ % chord/.test(n.t) && !n.html.includes('data-sf="results"') && !n.html.includes('data-sf="in-use"'));
  check("it says plainly that roughness is not modelled and where the Ncrit choices come from", n.t.includes("Surface roughness is not modelled.") && n.t.includes("XFOIL user primer"));
  check("with a computed section in the selection the panel says so, whether it was chosen, and what it was computed at", w.html.includes('data-sf="in-use"') && w.t.includes("NACA 4415 (computed) is in the airfoil selection (+0.10 bonus).")
    && (w.SR.selAF.category === "Custom" ? w.t.includes("Chosen: it is the wing section.") : w.t.includes(`Not chosen: ${w.SR.selAF.name} scored higher.`))
    && w.t.includes("Computed at Re 6.28×10⁶, Mach 0.000, Ncrit 9") && w.t.includes("t/c 0.150 measured from its coordinates"), `selected ${w.SR.selAF.name}`);
  check("it compares the Reynolds number the polar was computed at with the wing's now, and says the polar is not recomputed", /The wing now flies at Re \d+\.\d\d×10⁶, (the same|\d+\.\d % (higher|lower))/.test(w.t) && w.t.includes("The polar is not recomputed when the wing changes"));
  check("it puts the library's own NACA 4415 beside it", w.t.includes("The library's own NACA 4415 carries CLmax 1.65."));
  /* What the banner says of the CLmax the sizing was given: the polar's maximum, the highest lift of a polar
     that never turned down (the same polar cut off at 8 degrees), or a typed value with the computed one beside it. */
  const cut4415 = sectionFromPolar({ polar: { ...t4415.polar, rows: t4415.polar.rows.filter((q) => q.alpha <= 8) }, measured: m4415, label: "NACA 4415", kind: "naca" });
  const typed4415 = sectionFromPolar({ polar: t4415.polar, measured: m4415, label: "NACA 4415", kind: "naca", CLmaxUse: "1.40" });
  const wc = cut4415.ok ? render(cut4415.record) : { t: "" }, wy = typed4415.ok ? render(typed4415.record) : { t: "" };
  check("the banner says which CLmax the sizing was given: as computed, the highest lift reached and not a maximum, or as typed with the computed one beside it",
    made.record.computed.peaked === true && w.t.includes(`CLmax ${made.record.CLmax.toFixed(3)} as computed.`) && !w.t.includes("not a maximum")
    && cut4415.ok && cut4415.record.computed.peaked === false && cut4415.record.CLmax < made.record.CLmax && wc.t.includes(`CLmax ${cut4415.record.CLmax.toFixed(3)} (the highest lift reached, not a maximum).`) && !wc.t.includes("as computed.")
    && typed4415.ok && wy.t.includes(`CLmax 1.400 as typed (computed ${made.record.CLmax.toFixed(3)}).`),
    `whole polar: ${/CLmax \d\.\d{3}[^.]*\./.exec(w.t)?.[0]} | cut at 8 degrees: ${cut4415.ok ? /CLmax \d\.\d{3}[^.]*\./.exec(wc.t)?.[0] : cut4415.error} | typed: ${typed4415.ok ? /CLmax \d\.\d{3}[^.]*\.\d{3}\)\./.exec(wy.t)?.[0] : typed4415.error}`);
  check("the paste box does not call a computed section a pasted one, and does not take its t/c as typed", w.t.includes("computed in the panel above, not a pasted polar") && !w.t.includes("Pasted section entered") && !w.t.includes("as typed")
    && /<input type="number"[^>]*min="0" max="1"[^>]*value=""/.test(w.html));
  /* The report under the charts appears only after a polar has been computed, which a static render of the
     tab never has. It is a component without state, rendered here with the NACA 4415 polar of section 6
     and with a polar built by hand. */
  const report = (props) => text(renderToStaticMarkup(React.createElement(tabMod.SectionFlowReport, props)));
  const g4415 = readPolar(t4415.polar), twin4415 = n.SR.afScored.find((a) => a.category !== "Custom" && a.name === "NACA 4415");
  const asked0 = { Ma: 0 }, fin = report({ got: g4415, made, twin: twin4415, run: { state: "done", asked: asked0, total: g4415.rows.length } });
  check("the report of a finished polar gives the count of angles with a solution, the highest CL and its angle, and the fitted least drag", g4415.usable.length === g4415.rows.length
    && fin.includes(`${g4415.usable.length} of ${g4415.rows.length} angles have a converged solution.`) && !fin.includes("so far")
    && fin.includes(`Highest CL ${g4415.top.cl.toFixed(3)} at ${g4415.top.alpha}°`) && !fin.includes("reaches Mach")
    && fin.includes(`Least drag: CD ${made.record.CDmin.toFixed(5)} at CL ${made.record.CLd.toFixed(3)}, where CM is ${made.record.CM.toFixed(3)} about the quarter-chord point.`)
    && fin.includes(`Fitted over the ${made.record.points} angles up to the highest lift`), fin.slice(0, 260));
  {
    const run9 = (polar) => ({ state: "done", asked: asked0, total: g4415.rows.length, polar });
    const opened = report({ got: g4415, made, twin: twin4415, run: run9({ edge: { was: 0, opened: true, gap: MIN_TE_GAP }, respaced: true }) });
    const asGiven = report({ got: g4415, made, twin: twin4415, run: run9({ edge: { was: 0.00252, opened: false, gap: 0.00252 }, respaced: false }) });
    check("the report says when the section was solved with its trailing edge opened, and when the panel points were placed the second way; for a section left as given it says neither",
      opened.includes("Run with the trailing edge opened to 0.01 % of the chord.") && opened.includes("The panel points were placed a second way on this outline")
      && !asGiven.includes("opened to") && !asGiven.includes("placed a second way") && !fin.includes("opened to") && !fin.includes("placed a second way"));
    const wo = render({ ...made.record, computed: { ...made.record.computed, teOpenedTo: MIN_TE_GAP, teGiven: 0 } });
    check("the line for the section in use repeats it, and the tab as it opens (NACA digits) shows no such sentence",
      wo.t.includes("Run with the trailing edge opened to 0.01 % of the chord.") && !w.t.includes("opened to") && !n.html.includes('data-sf="edge"') && !w.html.includes('data-sf="edge"'));
    const based = report({ got: g4415, made, twin: twin4415, run: run9({ edge: { was: 0.00252, opened: false, gap: 0.00252, base: { lower: { n: 1, corner: 80, steep: 85 }, upper: null, points: [[1, 0.001]], chord: 1 } }, respaced: false }) });
    const wb = render({ ...made.record, computed: { ...made.record.computed, baseLeftOut: 2 } });
    check("the report says when points on the trailing edge's base were left out, and so does the line for the section in use; neither says it otherwise (CHG-093)",
      based.includes("Run with 1 point on the trailing edge's base left out.") && !opened.includes("base left out") && !asGiven.includes("base left out") && !fin.includes("base left out")
      && wb.t.includes("Run with 2 points on the trailing edge's base left out.") && !w.t.includes("base left out") && !wo.t.includes("base left out") && !n.t.includes("base left out"));
  }
  const up = (v, ref) => `${(100 * Math.abs(v / ref - 1)).toFixed(0)} % ${v > ref ? "higher" : "lower"}`;
  check("it says how far to trust the numbers: the two bands against NACA Report 586, that no correction is applied, and what the CLmax and the least drag are used for",
    fin.includes(`this method's highest CL is ${Math.round(100 * (CLMAX_AGAINST_TR586.low - 1))} to ${Math.round(100 * (CLMAX_AGAINST_TR586.high - 1))} % above, and its least drag ${Math.round(100 * (1 - CDMIN_AGAINST_TR586.high))} to ${Math.round(100 * (1 - CDMIN_AGAINST_TR586.low))} % below, the variable-density-tunnel values of NACA Report 586.`)
    && fin.includes("No correction is applied to either.") && fin.includes("The stall speed, the manoeuvre speed and the wing's load cases use the CLmax handed over, so type a value you trust more if you have one.")
    && fin.includes("The least drag enters only the choice between sections; the aircraft's drag is built up separately."));
  check("and puts the library's own NACA 4415 beside the computed values, each difference worked out here", twin4415 && twin4415.CLmax === 1.65 && Number.isFinite(twin4415.CDmin)
    && g4415.top.cl > twin4415.CLmax && made.record.CDmin < twin4415.CDmin
    && fin.includes(`The library's own NACA 4415 carries CLmax 1.65 and, at the wing's Reynolds number, CDmin ${twin4415.CDmin.toFixed(4)} (${twin4415.source}): the computed CLmax ${g4415.top.cl.toFixed(3)} is ${up(g4415.top.cl, twin4415.CLmax)}, the computed CDmin ${made.record.CDmin.toFixed(4)} ${up(made.record.CDmin, twin4415.CDmin)}.`),
    `CLmax ${g4415.top.cl.toFixed(3)} against ${twin4415?.CLmax}: ${up(g4415.top.cl, twin4415?.CLmax)}; CDmin ${made.record.CDmin.toFixed(4)} against ${twin4415?.CDmin}: ${up(made.record.CDmin, twin4415?.CDmin)}`);
  {
    const row = (alpha, cl, cd, extra = {}) => ({ alpha, converged: true, cl, cd, cm: -0.05, machMax: 0.4, ...extra });
    const rows = [row(0, 0.2, 0.0058), row(2, 0.4, 0.0055), row(4, 0.6, 0.0059), row(6, 0.8, 0.0071), row(8, 1.0, 0.0091), row(10, 1.15, 0.0125), { alpha: 11, converged: false, tries: 6 },
      { alpha: 12, converged: false, tries: 9 }, { alpha: 13, converged: false, tries: 1 }, { alpha: 14, converged: false, tries: 1 }, { alpha: 15, converged: false, tries: 1 }, { alpha: 16, converged: false, tries: 0 },
      { alpha: 17, converged: false, tries: 0 }, row(-2, 0.9, 0.02, { machMax: 1.02 })];
    const g = readPolar({ rows }), asked = { Ma: 0.5 };
    const cutR = report({ got: g, made: null, twin: null, run: { state: "done", asked, total: rows.length } });
    check("a polar that lost angles: the report names them, says nothing is filled in, says which were never tried and why, names the supersonic angle, and says the highest CL is not a maximum",
      cutR.includes("6 of 14 angles have a converged solution.") && cutR.includes("No converged solution at 11°, 12°, 13°, 14°, 15°, 16°, 17°: they are left out, and nothing is filled in across them.")
      && cutR.includes(untriedSentence(g)) && /16°, 17° were not tried\./.test(cutR) && cutR.includes("Left out because the flow goes supersonic somewhere on the section, which the method does not cover: -2°.")
      && cutR.includes("Highest CL 1.150 at 10°, where the fastest flow on the section reaches Mach 0.40.") && cutR.includes("No angle above 10° gave a solution that can be used: this is the highest lift reached, not a maximum.")
      && !cutR.includes("Least drag: CD") && !cutR.includes("The library's own"), cutR.slice(0, 420));
    /* part-way: four solutions, one angle without, and one the sweep has passed over but may still come back to */
    const part = report({ got: readPolar({ rows: [...rows.slice(0, 4), rows[6], rows[11]] }), made: null, twin: null, run: { state: "running", asked, total: 25 } });
    check("while it is still computing the report counts against the angles asked for, says 'so far', and gives no highest CL, no trust paragraph and no 'not tried' yet",
      part.includes("4 of 25 angles have a converged solution so far.") && part.includes("No converged solution at 11°, 16°: they are left out") && !part.includes("Highest CL") && !part.includes("No correction is applied")
      && !part.includes("not tried"), part.slice(0, 260));
  }
  /* The other way round: a pasted polar carries the same polar marker and no `computed` record. */
  const pastedAF = parsePastedPolar("alpha CL CD CM\n0 0.2 0.006 -0.05\n2 0.4 0.0058 -0.05\n4 0.6 0.0065 -0.05\n6 0.8 0.008 -0.05\n8 1.0 0.011 -0.05", "0.12");
  /* a panel that took it for a computed section would read a record it does not have, and the render would throw */
  let pp; try { pp = render(pastedAF); } catch (e) { pp = { html: 'data-sf="in-use"', t: "", threw: `the render threw: ${e.message}` }; }
  check("a pasted polar is not taken for a computed section: the panel shows no section in use, and the paste box keeps its own banner and its typed t/c", pastedAF.cmFromPolar === true && isComputedSection(pastedAF) === false
    && !pp.html.includes('data-sf="in-use"') && pp.t.includes("Pasted section entered") && !pp.t.includes("computed in the panel above") && /<input type="number"[^>]*min="0" max="1"[^>]*value="0.12"/.test(pp.html), pp.threw ?? "");
} finally { rmSync(TMP, { recursive: true, force: true }); }
{
  const notice = readFileSync(join(ROOT, "NOTICE"), "utf8"), solver = readFileSync(join(ROOT, "src/engine/section-flow/solver.js"), "utf8");
  check("NOTICE names mfoil, its author and its MIT licence with the permission notice; the solver's header lists where the port departs from it", /mfoil/.test(notice) && /Krzysztof J\. Fidkowski/.test(notice)
    && /Permission is hereby granted, free of charge/.test(notice) && /WHERE THE PORT DEPARTS FROM mfoil/.test(solver) && ["getDamp", "solveOrdered", "residualTransition", "solveCoupled", "continueViscous"].every((s) => solver.includes(s)));
  /* The copyright line and the licence text, with runs of white space read as one space, were compared word
     for word with the header of mfoil.m (version string 2026-02-17) when this gate was written: 168 words.
     The digest holds them to that text. */
  const lic = (/Copyright \(C\) 2025 Krzysztof J\. Fidkowski[\s\S]*?DEALINGS IN THE\s+SOFTWARE\./.exec(notice) ?? [""])[0].replace(/\s+/g, " ").trim();
  check("the copyright line and the licence text in NOTICE are mfoil's own, unaltered (168 words)", lic.split(" ").length === 168
    && createHash("sha256").update(lic, "utf8").digest("hex") === "f8b4c5cbea013c72f0c387a44c7c35b2ec056efec1fd681c7f295f6430045ef5", `${lic.split(" ").length} words, ${lic.length} characters`);
}

/* ── 9. Outlines as files give them ─────────────────────────────────── */
console.log("\n9. OUTLINES AS FILES GIVE THEM — panel points in order along the curve, and a trailing edge too thin to solve");
{
  const F64 = (a) => Float64Array.from(a);
  check("the order test: rising arc lengths inside the curve pass; a repeated value, a step backward, a start before the curve, an end past it and a value that is not a number each fail",
    nodesInOrder(F64([0, 0.5, 1.2, 2]), 0, 2) === true && nodesInOrder(F64([0, 0.5, 0.5, 2]), 0, 2) === false && nodesInOrder(F64([0, 1.2, 0.5, 2]), 0, 2) === false
    && nodesInOrder(F64([-1e-3, 0.5, 1.2, 2]), 0, 2) === false && nodesInOrder(F64([0, 0.5, 1.2, 2.001]), 0, 2) === false && nodesInOrder(F64([0, NaN, 1.2, 2]), 0, 2) === false);

  /* Rising data with a jump. The cubic spline through it turns back between the points: that is the defect
     in the placement of the panel points. The monotone interpolant must not. */
  const X = F64([0, 1, 2, 3, 4, 5, 6, 7]), Y = F64([0, 0.01, 0.02, 0.03, 1, 1.01, 1.02, 1.03]);
  const sp = cubicSpline(X, Y), ms = monotoneSlopes(X, Y);
  let cubicBack = 0, monoBack = 0, nodeErr = 0, pc = -Infinity, pm = -Infinity, deepest = 0;
  for (let i = 0; i <= 700; i++) {
    const q = 7 * i / 700, vc = splineValue(sp, q), vm = hermiteValue(X, Y, ms, q);
    if (vc < pc) { cubicBack++; deepest = Math.max(deepest, pc - vc); } if (vm < pm) monoBack++;
    pc = vc; pm = vm;
  }
  for (let k = 0; k < 8; k++) nodeErr = Math.max(nodeErr, Math.abs(hermiteValue(X, Y, ms, X[k]) - Y[k]));
  check("on rising data with a jump the cubic spline goes backward between the points and the monotone interpolant never does, while passing through every point",
    cubicBack > 0 && monoBack === 0 && nodeErr < 1e-14, `cubic: ${cubicBack} of 700 steps backward; monotone: ${monoBack}; at the points off by ${e2(nodeErr)}`);
  let back = 0, sets = 0, steep = 0;
  for (let trial = 0; trial < 200; trial++) {
    const n = 4 + Math.floor(rnd() * 12), Xr = new Float64Array(n), Yr = new Float64Array(n);
    for (let k = 1; k < n; k++) { Xr[k] = Xr[k - 1] + 0.01 + rnd(); Yr[k] = Yr[k - 1] + (rnd() < 0.3 ? 1e-6 : 1) * (1e-3 + rnd() ** 4 * 50); }
    const mr = monotoneSlopes(Xr, Yr); let p = -Infinity; sets++;
    for (let i = 0; i <= 400; i++) { const v = hermiteValue(Xr, Yr, mr, Xr[n - 1] * i / 400); if (v < p - 1e-12 * Yr[n - 1]) back++; p = v; }
    for (let k = 0; k < n; k++) { const dl = k > 0 ? (Yr[k] - Yr[k - 1]) / (Xr[k] - Xr[k - 1]) : Infinity, dr = k < n - 1 ? (Yr[k + 1] - Yr[k]) / (Xr[k + 1] - Xr[k]) : Infinity; if (!(mr[k] >= 0 && mr[k] <= 3 * Math.min(dl, dr) * (1 + 1e-12))) steep++; }
  }
  check("on 200 sets of random rising data, some with steps a million times smaller than their neighbours, it never goes backward, and no slope is negative or more than three times a neighbouring secant",
    sets === 200 && back === 0 && steep === 0, `${back} backward steps, ${steep} slopes out of range`);

  /* NACA 0012 with its ordinates rounded to three decimals, as a coarse coordinate file gives them. With
     mfoil's placement some panel points land past the trailing edge (found on real coordinate files; this
     is a formula-made outline that does the same). `respaced` is set only when the first placement failed
     the order test. */
  const g12 = nacaPoints("0012"), xr = Array.from(g12.x, (v) => +v.toFixed(3)), zr = Array.from(g12.z, (v) => +v.toFixed(3));
  const Mr = createFoil({ x: xr, z: zr }), fr = Mr.foil, n12 = xr.length;
  let rising = true, shortest = Infinity;
  for (let i = 1; i < fr.N; i++) { if (!(fr.s[i] > fr.s[i - 1])) rising = false; shortest = Math.min(shortest, Math.hypot(fr.x[i] - fr.x[i - 1], fr.z[i] - fr.z[i - 1])); }
  const endsOn = Math.hypot(fr.x[0] - xr[0], fr.z[0] - zr[0]) < 1e-12 && Math.hypot(fr.x[fr.N - 1] - xr[n12 - 1], fr.z[fr.N - 1] - zr[n12 - 1]) < 1e-12;
  check("NACA 0012 rounded to three decimals: the first placement of the panel points fails the order test, and the second places all 200 in order, from the outline's first point to its last, none closer than 0.0001 chord to the next",
    fr.respaced === true && fr.N === 200 && rising && endsOn && shortest > 1e-4, `respaced ${fr.respaced}, in order ${rising}, ends on the outline ${endsOn}, shortest panel ${shortest.toFixed(5)}`);
  /* The lift is checked on NACA 23012 rounded the same way. Its first placement puts a point past the trailing
     edge too (by 0.0017 chord), and with it the lift is 41 % and 23 % off at this number of panels. On the
     rounded NACA 0012 above the two placements give the same lift within 0.03 %, so it is no test of them. */
  const g23 = nacaPoints("23012"), x23 = Array.from(g23.x, (v) => +v.toFixed(3)), z23 = Array.from(g23.z, (v) => +v.toFixed(3));
  let worstInv = 0; const invLines = [];
  for (const alpha of [4, 8]) {
    const A = createFoil({ x: x23, z: z23 }), B = createFoil({ naca: "23012" }); A.oper.alpha = alpha; B.oper.alpha = alpha; solveInviscid(A); solveInviscid(B);
    worstInv = Math.max(worstInv, Math.abs(A.post.cl / B.post.cl - 1)); invLines.push(`${alpha} deg: ${A.post.cl.toFixed(5)} against ${B.post.cl.toFixed(5)}`);
  }
  /* Measured 1.61 % and 0.75 %, which is the rounding: to four decimals the same section is 0.10 % off and to
     five 0.01 %, both on the first placement. */
  check("NACA 23012 rounded to three decimals, whose first placement also fails the order test: on the second the inviscid lift at 4 and 8 degrees is within 3 % of the unrounded section's", worstInv < 0.03, `worst ${(100 * worstInv).toFixed(3)} %; ${invLines.join("; ")}`);
  const kept = ["0012", "2412", "4412", "4415", "23012", "23015"].map((d) => {
    const g = nacaPoints(d), M = createFoil({ naca: d, minGap: MIN_TE_GAP });
    return M.foil.respaced === false && M.geom.edge.opened === false && M.geom.x.length === g.x.length && M.geom.x.every((v, i) => v === g.x[i]) && M.geom.z.every((v, i) => v === g.z[i]);
  });
  check("the six sections the panel offers by name, as generated: the first placement stands, the trailing edge is left alone, and the outline solved is the generated one to the last bit", kept.every((v) => v === true), JSON.stringify(kept));

  /* The trailing edge. A Karman-Trefftz section closes to a point; it is the outline of part 3. */
  const kt = karmanTrefftz({ eps: 0.08, kappa: 0.05, tauDeg: 10 }), o0 = orientCoords(kt.x, kt.z), n = o0.x.length, z0 = Float64Array.from(o0.z);
  const op = openTrailingEdge(o0.x, o0.z, MIN_TE_GAP), eg = edgeGap(op.x, op.z), te9 = teInfo(op.x, op.z);
  let iLE = 0; for (let i = 0; i < n; i++) if (o0.x[i] < o0.x[iLE]) iLE = i;
  const lowerAt = (zz, xq) => { for (let i = 0; i < iLE; i++) { const xa = o0.x[i + 1], xb = o0.x[i]; if (xq >= xa && xq <= xb) return zz[i + 1] + (zz[i] - zz[i + 1]) * (xq - xa) / (xb - xa); } return NaN; };
  let maxMove = 0, apart = true, midErr = 0, grew = 0;
  for (let i = 0; i < n; i++) { const d = op.z[i] - o0.z[i]; maxMove = Math.max(maxMove, Math.abs(d)); if ((i < iLE && d > 0) || (i > iLE && d < 0)) apart = false; }
  for (let i = iLE + 1; i < n - 1; i++) {
    const lb = lowerAt(o0.z, o0.x[i]), la = lowerAt(op.z, o0.x[i]);
    midErr = Math.max(midErr, Math.abs((op.z[i] + la) - (o0.z[i] + lb)) / 2); grew = Math.max(grew, (op.z[i] - la) - (o0.z[i] - lb));
  }
  check("opening a closed edge: by the solver's own measure the edge is then the asked gap thick; x, the leading edge and the arrays given are untouched; the lower surface moves down and the upper up, by little more than half the gap at most",
    op.opened === true && op.crossing === null && Math.abs(op.was) < 1e-12 && Math.abs(eg.h - MIN_TE_GAP) < 1e-12 && eg.h === te9.hTE && eg.tx === te9.tx && eg.tz === te9.tz && op.x === o0.x && op.z !== o0.z && op.z[iLE] === o0.z[iLE]
    && o0.z.every((v, i) => v === z0[i]) && apart && maxMove >= 0.5 * MIN_TE_GAP * (1 - 1e-9) && maxMove < 0.55 * MIN_TE_GAP, `gap found ${e2(op.was)}, after ${eg.h.toExponential(6)}, largest move ${e2(maxMove)}`);
  check("the mean line does not move, and nowhere does the thickness grow by more than twice that move", midErr < 1e-12 && grew > 0.9 * MIN_TE_GAP && grew <= 2 * maxMove * (1 + 1e-9), `mean line moved by ${e2(midErr)} at most; thickness grew by ${e2(grew)} at most`);
  /* The same section sheared so that its surfaces cross at the edge (by 0.02 %) or stand apart by less than
     the gap (0.003 %): opening must undo the shear, so all three end as one outline. */
  const shear = (dz) => Float64Array.from(o0.z, (v, i) => v + (i < iLE ? dz : i > iLE ? -dz : 0) * (o0.x[i] - o0.x[iLE]));
  const zc = shear(1e-4), zt = shear(-1.5e-5), apartFrom = (zz) => zz.reduce((mx, v, i) => Math.max(mx, Math.abs(v - op.z[i])), 0);
  const oc = openTrailingEdge(o0.x, zc, MIN_TE_GAP), ot = openTrailingEdge(o0.x, zt, MIN_TE_GAP), g24 = nacaPoints("2412"), on = openTrailingEdge(g24.x, g24.z, MIN_TE_GAP), oz = openTrailingEdge(o0.x, o0.z, 0);
  check("surfaces that cross at the edge by 0.02 % and an edge open by 0.003 % are opened to the very outline the closed section is opened to; NACA 2412 as generated (0.25 %) and any outline when no gap is asked for come back as the arrays given",
    oc.opened && oc.crossing === null && oc.was < -1.9e-4 && oc.was > -2e-4 - 1e-12 && apartFrom(oc.z) < 1e-12 && ot.opened && ot.crossing === null && ot.was > 2.9e-5 && ot.was < 3e-5 + 1e-12 && apartFrom(ot.z) < 1e-12
    && on.opened === false && on.x === g24.x && on.z === g24.z && on.was > 0.0025 && on.was < 0.00252 + 1e-12 && oz.opened === false && oz.z === o0.z,
    `found ${e2(oc.was)}, ${e2(ot.was)}, ${on.was.toFixed(5)}; opened outlines apart by ${e2(Math.max(apartFrom(oc.z), apartFrom(ot.z)))}`);
  /* Surfaces that cross well ahead of the edge: the lower surface pushed up through the upper between 85
     and 95 % chord. No wedge mends that. And an edge whose last segments both point straight up, so that
     their bisector does not point aft: there is no telling which way to open it. */
  const zx = Float64Array.from(o0.z, (v, i) => (i < iLE && o0.x[i] > 0.85 && o0.x[i] < 0.95 ? v + 0.03 : v)), ox = openTrailingEdge(o0.x, zx, MIN_TE_GAP);
  /* The deepest crossing, found here on its own: at each upper point of the aft half, how far the lower
     surface stands above it. It is not the first one met: the section thins toward its edge. A second
     outline crosses near 60 % chord, to hold the search to the whole aft half. */
  const c9 = o0.x.reduce((m, v) => Math.max(m, v), -Infinity) - o0.x[iLE];
  let deep = { at: 0, by: 0 }, firstAt = 0;
  for (let i = iLE + 1; i < n; i++) {
    const at = (o0.x[i] - o0.x[iLE]) / c9; if (at < 0.5) continue;
    const by = (lowerAt(ox.z, o0.x[i]) - ox.z[i]) / c9;
    if (by > 1e-9 && !firstAt) firstAt = at;
    if (by > deep.by) deep = { at, by };
  }
  const want9 = `The two surfaces cross ahead of the trailing edge in these coordinates, by ${+(100 * deep.by).toPrecision(2)} % of the chord at ${Math.round(100 * deep.at)} % chord, so there is no outline to solve.`;
  const zm = Float64Array.from(o0.z, (v, i) => (i < iLE && o0.x[i] > 0.55 && o0.x[i] < 0.65 ? v + 0.3 : v)), om = openTrailingEdge(o0.x, zm, MIN_TE_GAP);
  /* A third outline crosses within a hundredth of the chord of the edge. Its place is given to the first decimal
     that keeps it short of 100 %: "at 100 % chord" would not be ahead of the edge. */
  const zn9 = Float64Array.from(o0.z, (v, i) => (i < iLE && o0.x[i] > 0.99 && o0.x[i] < 0.998 ? v + 0.002 : v)), on9 = openTrailingEdge(o0.x, zn9, MIN_TE_GAP);
  let near9 = "accepted", place9 = "";
  try { createFoil({ x: o0.x, z: zn9, minGap: MIN_TE_GAP }); } catch (e) { near9 = e.message; }
  if (on9.crossing) for (let d = 0; d < 6 && !place9; d++) if (+(100 * on9.crossing.at).toFixed(d) < 100) place9 = (100 * on9.crossing.at).toFixed(d);
  let refused = "", unasked = "threw";
  try { createFoil({ x: o0.x, z: zx, minGap: MIN_TE_GAP }); refused = "accepted"; } catch (e) { refused = e.message; }
  try { unasked = createFoil({ x: o0.x, z: zx }).geom.edge.opened === false ? "left alone" : "opened"; } catch (e) { unasked = e.message; }
  const xu = Float64Array.from(o0.x), zu = Float64Array.from(o0.z); xu[1] = xu[0]; zu[1] = zu[0] - 0.01; xu[n - 2] = xu[n - 1]; zu[n - 2] = zu[n - 1] - 0.01;
  const ou = openTrailingEdge(xu, zu, MIN_TE_GAP);
  check("an outline whose surfaces still cross ahead of the edge once it is opened is refused, saying by how much and where, and the panel has the same words before anything is computed; with no gap asked for it is not looked at; an edge whose bisector does not point aft is left as given",
    ox.opened === true && ox.crossing !== null && ox.crossing.by > 0.01 && ox.crossing.by < 0.03 && ox.crossing.at > 0.85 && ox.crossing.at < 0.95
    && Math.abs(ox.crossing.by - deep.by) < 1e-12 && Math.abs(ox.crossing.at - deep.at) < 1e-12 && deep.at > firstAt + 0.05 && firstAt > 0.85 && refused === want9
    && om.crossing !== null && om.crossing.at > 0.55 && om.crossing.at < 0.65 && om.crossing.by > 0.1
    && edgeOf(o0.x, zx).error === refused && unasked === "left alone" && ou.opened === false && ou.z === zu && ou.crossing === null && !("error" in edgeOf(g24.x, g24.z)), `${refused} | first met at ${firstAt.toFixed(3)}, deepest at ${deep.at.toFixed(3)}; the second outline at ${om.crossing ? om.crossing.at.toFixed(3) : "nowhere"} | unasked: ${unasked}`);
  check("a crossing within a hundredth of the chord of the trailing edge is placed to the decimal that keeps it short of 100 % chord",
    on9.opened === true && on9.crossing !== null && on9.crossing.at > 0.995 && on9.crossing.at < 0.998 && /^\d\d\.\d+$/.test(place9) && +place9 < 100
    && near9 === `The two surfaces cross ahead of the trailing edge in these coordinates, by ${+(100 * on9.crossing.by).toPrecision(2)} % of the chord at ${place9} % chord, so there is no outline to solve.`
    && !/ at 100 % chord/.test(near9) && edgeOf(o0.x, zn9).error === near9, `${near9} | found at ${on9.crossing ? on9.crossing.at.toFixed(5) : "nowhere"}`);
  let said = "";
  try { const Mc = createFoil({ x: kt.x, z: kt.z }); Mc.oper.alpha = 2; Mc.oper.Re = 1e6; if (Mc.geom.edge.opened !== false) said = "opened without being asked"; else { solveViscous(Mc); said = "solved"; } } catch (e) { said = e.message; }
  check("createFoil opens nothing unless a gap is asked for (part 3 solves these closed sections inviscidly as given), and the viscous solution of a closed edge is refused in plain words", /^The trailing edge is closed: the viscous solution needs a gap there/.test(said), said);

  /* Against something that is not the wedge: NACA sections whose thickness formula is closed (x^4
     coefficient -0.1036), opened by the wedge, against the same sections with a gap of 0.012 % written
     into the formula (coefficient -0.1036 + gap / (10 t)), which are solved as given. Thickness is added
     straight up and down from the mean line; across the bisector that gap is 0.0119 %. Measured: lift
     within 0.0005, drag within 0.03 %. Opening to 0.1 % instead moves the lift of the first by 0.004. */
  const naca4 = (m, p, t, gap, half = 100) => {
    const a4 = 0.1036 - gap / (10 * t), xs = [], Xo = [], Zo = [];
    const yt = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - a4 * x ** 4);
    const yc = (x) => (m === 0 ? 0 : x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x));
    for (let j = 0; j <= half; j++) xs.push(0.5 * (1 - Math.cos(Math.PI * j / half)));
    for (let j = half; j >= 0; j--) { Xo.push(xs[j]); Zo.push(yc(xs[j]) - yt(xs[j])); }
    for (let j = 1; j <= half; j++) { Xo.push(xs[j]); Zo.push(yc(xs[j]) + yt(xs[j])); }
    return { x: Xo, z: Zo };
  };
  let dcl = 0, dcd = 0, solved = 0, edges = true; const lines = [];
  for (const [m, p, t, name] of [[0.02, 0.4, 0.12, "2412"], [0.04, 0.4, 0.15, "4415"]]) for (const alpha of [0, 4]) {
    const c0 = naca4(m, p, t, 0), c1 = naca4(m, p, t, 1.2e-4);
    const pw = polarOf({ x: c0.x, z: c0.z, Re: 1e6, alphas: [alpha] }), pf = polarOf({ x: c1.x, z: c1.z, Re: 1e6, alphas: [alpha] }), a = pw.rows[0], b = pf.rows[0];
    const e0 = edgeOf(c0.x, c0.z), e1 = edgeOf(c1.x, c1.z);
    if (!(pw.edge.opened === true && pw.edge.gap === MIN_TE_GAP && Math.abs(pw.edge.was) < 1e-12 && pf.edge.opened === false && pf.edge.was > 1.18e-4 && pf.edge.was < 1.2e-4 + 1e-12 && pw.respaced === false
      && e0.opened === pw.edge.opened && e0.gap === pw.edge.gap && e0.was === pw.edge.was && e1.opened === false && e1.was === pf.edge.was)) edges = false;
    if (a.converged && b.converged) { solved++; dcl = Math.max(dcl, Math.abs(a.cl - b.cl)); dcd = Math.max(dcd, Math.abs(a.cd / b.cd - 1)); lines.push(`${name} at ${alpha} deg: ${a.cl.toFixed(5)} / ${a.cd.toFixed(6)} against ${b.cl.toFixed(5)} / ${b.cd.toFixed(6)}`); }
  }
  check("closed NACA 2412 and 4415 through the polar: the edge is opened to the gap the panel prints, the polar says what was found and done, and it is what the panel says beforehand", edges && solved === 4, `${solved} of 4 solved`);
  check("opened by the wedge they give the lift within 0.002 and the drag within 0.3 % of the same sections with that gap in their thickness formula", solved === 4 && dcl < 0.002 && dcd < 0.003,
    `lift apart by ${dcl.toFixed(5)} at most, drag by ${(100 * dcd).toFixed(3)} %; ${lines.join("; ")}`);

  /* The words. */
  const eOpen = edgeOf(g24.x, g24.z), eClosed = edgeOf(kt.x, kt.z), eCross = edgeOf(o0.x, zc), eThin = edgeOf(o0.x, zt);
  check("the gap is 0.01 % of the chord, and the sentences say so: none for a section left as given; closed, crossed and thin edges each named for what the coordinates give",
    MIN_TE_GAP === 1e-4 && edgeSolvedSentence(MIN_TE_GAP) === "Run with the trailing edge opened to 0.01 % of the chord." && eOpen.opened === false && edgeSentence(eOpen) === "" && edgeSentence(null) === ""
    && edgeSentence(eClosed).startsWith("These coordinates close the trailing edge to a point. ") && edgeSentence(eCross).startsWith("In these coordinates the two surfaces cross at the trailing edge. ")
    && edgeSentence(eThin).startsWith("These coordinates leave a trailing edge 0.003 % of the chord thick. ")
    && [eClosed, eCross, eThin].every((e) => e.opened === true && e.gap === MIN_TE_GAP && edgeSentence(e).endsWith("so the section is solved with the edge opened to 0.01 % of the chord: the lower surface is moved down and the upper up by a thin wedge, nothing at the leading edge and most at the trailing edge.")),
    edgeSentence(eThin).slice(0, 120));
  const openedPolar = { ...t4415.polar, edge: { was: -2e-4, opened: true, gap: MIN_TE_GAP }, respaced: true };
  const rec = sectionFromPolar({ polar: openedPolar, measured: m4415, label: "a file", kind: "file" }), plain = made.record.computed;
  check("the record the sizing keeps carries the gap solved with, the gap found and the second placement only when they happened: the record of NACA 4415 as generated has none of the three",
    rec.ok === true && rec.record.computed.teOpenedTo === MIN_TE_GAP && rec.record.computed.teGiven === -2e-4 && rec.record.computed.respaced === true
    && t4415.polar.edge.opened === false && t4415.polar.respaced === false && !("teOpenedTo" in plain) && !("teGiven" in plain) && !("respaced" in plain)
    && JSON.stringify({ ...rec.record, computed: undefined }) === JSON.stringify({ ...sectionFromPolar({ polar: t4415.polar, measured: m4415, label: "a file", kind: "file" }).record, computed: undefined }));
}

/* ── 10. The start-up past a station it cannot solve ────────────────── */
console.log("\n10. THE START-UP PAST A STATION IT CANNOT SOLVE — a non-number in one station's system no longer ends the solution");
{
  const tryStep = (A, b) => { try { return marchStep(A, b); } catch (e) { return e.message; } };
  const sNaN = tryStep([[2, 0, 0], [0, 4, 0], [NaN, 0, 5]], [2, 4, 10]), sInf = tryStep([[2, 0, 0], [0, Infinity, 0], [0, 0, 5]], [2, 4, 10]);
  const s4 = tryStep([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, NaN], [0, 0, 0, 1]], [1, 1, 1, 1]);
  const sOk = tryStep([[2, 1, 0], [0, 4, 0], [0, 0, 5]], [3, 4, 10]), sFlat = tryStep([[1, 2, 3], [2, 4, 6], [1, 0, 1]], [1, 2, 3]);
  const allNaN = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isNaN);
  check("a step of the start-up march: a system holding a non-number gives non-numbers back, as the library solver mfoil calls there does, a regular one is solved, and one that is singular in finite numbers still stops",
    allNaN(sNaN, 3) && allNaN(sInf, 3) && allNaN(s4, 4) && Array.isArray(sOk) && Math.abs(sOk[0] - 1) + Math.abs(sOk[1] - 1) + Math.abs(sOk[2] - 2) < 1e-15 && sFlat === "singular station system",
    `a NaN entry: ${String(sNaN)}; an infinite one: ${String(sInf)}; regular: ${String(sOk)}; singular in finite numbers: ${String(sFlat)}`);

  const fresh = (naca, alpha) => {
    const M = createFoil({ naca }); M.oper.Re = 1e6; M.oper.Ma = 0; M.param.ncrit = 9; M.oper.alpha = alpha; M.oper.givencl = false; M.oper.initbl = true;
    let threw = ""; try { solveViscous(M); } catch (e) { threw = e.message; }
    return { threw, conv: !threw && M.glob.conv === true, cl: M.post.cl, cd: M.post.cd };
  };
  /* NACA 0012 at 16 degrees: a fresh boundary layer separates near the upper surface's trailing edge during the
     march, and the direct step there turns into non-numbers. Stepping up from 0 degrees reaches the same angle
     without a fresh start, so its answer does not pass through the changed code. */
  const f16 = fresh("0012", 16), up16 = computePolar({ naca: "0012", Re: 1e6, alphas: [0, 2, 4, 6, 8, 10, 12, 14, 16] }).rows.at(-1), one16 = computePolar({ naca: "0012", Re: 1e6, alphas: [16] }).rows[0];
  check("NACA 0012 at 16 degrees, Re 1e6, from a fresh boundary layer: the solution is reached, and it is the one reached by stepping up from 0 degrees",
    f16.conv && up16.converged === true && up16.how === "kept" && Math.abs(f16.cl - up16.cl) < 1e-4 && Math.abs(f16.cd - up16.cd) < 1e-5,
    f16.threw || `fresh: cl ${f16.cl.toFixed(6)}, cd ${f16.cd.toFixed(6)}; stepping up: cl ${up16.cl.toFixed(6)}, cd ${up16.cd.toFixed(6)}`);
  check("a polar asked for at 16 degrees alone gives that angle, from a fresh start at the first try",
    one16.converged === true && one16.how === "fresh" && one16.tries === 1 && Math.abs(one16.cl - up16.cl) < 1e-4, `converged ${one16.converged}, ${one16.how ?? "no route"}, ${one16.tries} tries`);
  /* NACA 2306 at 12 degrees: the non-number comes in the wake, in inverse mode. The coupled solution that follows
     is left to converge or not; what is held is that the start-up hands it a state. */
  const w12 = fresh("2306", 12);
  check("NACA 2306 at 12 degrees, Re 1e6, from a fresh boundary layer: a non-number met in inverse mode in the wake does not end the solution in the start-up",
    w12.threw === "", w12.threw || `the coupled solution ran; converged ${w12.conv}`);
}

console.log("\n11. POINTS ON THE BASE OF A BLUNT TRAILING EDGE (CHG-093) — left out before the edge is measured, and named");
{
  const arr = (g) => ({ x: Array.from(g.x), z: Array.from(g.z) });
  const same = (a, b) => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
  const rowsOf = (p) => p.rows.map((r) => (r.converged ? `${r.alpha}:${r.cl}/${r.cd}/${r.cm}` : `${r.alpha}:none`)).join(" ");
  const pts = (b) => JSON.stringify(b?.points ?? null);

  /* Formula-made outlines with points added on the base, the three ways coordinate files give them:
     (a) NACA 0012 closed through a point just aft of the middle of its base, given at both ends;
     (b) NACA 6412 whose lower surface runs on up the base to the upper corner;
     (c) NACA 2412 whose upper surface runs on down the base, two points of it. */
  const g12 = nacaPoints("0012"), g64 = nacaPoints("6412"), g24c = nacaPoints("2412");
  const A0 = arr(g12), A = { x: [1.0001, ...A0.x, 1.0001], z: [0, ...A0.z, 0] };
  const B0 = arr(g64), nB = B0.x.length, B = { x: [B0.x[nB - 1], ...B0.x], z: [B0.z[nB - 1], ...B0.z] };
  const C0 = arr(g24c), nC = C0.x.length, C = { x: [...C0.x], z: [...C0.z] };
  for (const f of [1 / 3, 2 / 3]) { C.x.push(C0.x[nC - 1] + f * (C0.x[0] - C0.x[nC - 1])); C.z.push(C0.z[nC - 1] + f * (C0.z[0] - C0.z[nC - 1])); }
  const lA = leaveOutBase(Float64Array.from(A.x), Float64Array.from(A.z)), lB = leaveOutBase(Float64Array.from(B.x), Float64Array.from(B.z));
  const lC = leaveOutBase(Float64Array.from(C.x), Float64Array.from(C.z));
  check("three outlines with points added on the base: each point is found at its end, left out, and the outline left is the formula's to the last bit",
    lA.base?.lower?.n === 1 && lA.base?.upper?.n === 1 && pts(lA.base) === JSON.stringify([[1.0001, 0], [1.0001, 0]]) && same(lA.x, A0.x) && same(lA.z, A0.z) && lA.base.chord === 1
    && lB.base?.lower?.n === 1 && lB.base.upper === null && pts(lB.base) === JSON.stringify([[B0.x[nB - 1], B0.z[nB - 1]]]) && same(lB.x, B0.x) && same(lB.z, B0.z)
    && lC.base?.lower === null && lC.base?.upper?.n === 2 && pts(lC.base) === JSON.stringify([[C.x[nC + 1], C.z[nC + 1]], [C.x[nC], C.z[nC]]]) && same(lC.x, C0.x) && same(lC.z, C0.z),
    `(a) ${pts(lA.base)}, corners ${lA.base?.lower?.corner.toFixed(1)} and ${lA.base?.upper?.corner.toFixed(1)} deg; (b) corner ${lB.base?.lower?.corner.toFixed(1)}, steepness ${lB.base?.lower?.steep.toFixed(1)}; (c) ${lC.base?.upper?.n} points, corner ${lC.base?.upper?.corner.toFixed(1)}`);

  /* The two thresholds, a degree either side. NACA 0012 with two points added at its upper end: a short
     segment at psi degrees to the chord, then one at phi; the corner between them is |phi - psi|. The
     whole outline may then be turned by rot degrees about its leading edge. */
  const bend = (psi, phi, rot = 0) => {
    const g = arr(g12), n = g.x.length, r = Math.PI / 180, qx = g.x[n - 1] + 0.002 * Math.cos(psi * r), qz = g.z[n - 1] + 0.002 * Math.sin(psi * r);
    g.x.push(qx, qx + 0.001 * Math.cos(phi * r)); g.z.push(qz, qz + 0.001 * Math.sin(phi * r));
    const c = Math.cos(rot * r), s = Math.sin(rot * r);
    return baseEnds(Float64Array.from(g.x, (v, i) => v * c - g.z[i] * s), Float64Array.from(g.z, (v, i) => g.x[i] * s + v * c));
  };
  const d1 = bend(0, -61), d2 = bend(-2, -61), d3 = bend(2, -59), d4 = bend(0, 170), d5 = bend(0, 119), d6 = bend(0, -61, 5);
  check("the thresholds are 60 degrees to the chord line and a 60-degree corner, each held a degree either side: steep by 61 and turned into by 61 is left out, the outline turned or not; turned into by 59, or steep by 59, is kept",
    BASE_STEEP === 60 && BASE_CORNER === 60 && d1.lower === null && d1.upper?.n === 1 && Math.abs(d1.upper.corner - 61) < 0.01 && Math.abs(d1.upper.steep - 61) < 0.1
    && d2.lower === null && d2.upper === null && d3.lower === null && d3.upper === null && d6.upper?.n === 1 && Math.abs(d6.upper.steep - 61) < 0.3,
    `61/61: ${JSON.stringify(d1.upper)}; corner 59: ${JSON.stringify(d2.upper)}; steepness 59: ${JSON.stringify(d3.upper)}; 61/61 turned by 5 degrees: ${JSON.stringify(d6.upper)}`);
  check("steepness is taken either way along the chord line: a last segment running forward at 10 degrees to it is kept, one running forward and up at 61 degrees is left out",
    d4.upper === null && d5.upper?.n === 1 && Math.abs(d5.upper.steep - 61) < 0.1, `forward at 10: ${JSON.stringify(d4.upper)}; forward at 61: ${JSON.stringify(d5.upper)}`);

  /* NACA sections made from digits never have a point on the base. */
  const digits = [];
  for (const m of [0, 1, 2, 4, 6, 9]) for (const p of [2, 4, 6]) for (const t of ["06", "09", "12", "15", "18", "21", "24"]) digits.push(m ? `${m}${p}${t}` : `00${t}`);
  const set = [...new Set([...digits, "21012", "22012", "23012", "24012", "25012", "23015", "23018", "23021", "23024"])];
  const touched = set.filter((d) => { const g = nacaPoints(d), l = leaveOutBase(g.x, g.z), e = edgeOf(g.x, g.z); return !(l.base === null && l.x === g.x && l.z === g.z && !("base" in e)); });
  check(`the ${set.length} NACA 4-digit and 5-digit sections tried, made from digits: nothing is left out, the very arrays come back, and the panel's forecast has no base`,
    set.length === 121 && touched.length === 0, touched.length ? `touched: ${touched.join(", ")}` : "");

  /* Through the solver. */
  const Mg = createFoil({ x: A.x, z: A.z, minGap: MIN_TE_GAP }), Ml = createFoil({ x: A.x, z: A.z, minGap: MIN_TE_GAP, leaveBase: true });
  check("createFoil leaves the points in unless asked: as given, (a) closes to a point and is opened by the wedge; asked, the outline solved is the formula's, with the base named and the chord of the outline left",
    Mg.geom.edge.opened === true && Math.abs(Mg.geom.edge.was) < 1e-12 && !("base" in Mg.geom.edge) && Mg.geom.chord > 1.00009
    && Ml.geom.edge.opened === false && same(Ml.geom.x, A0.x) && same(Ml.geom.z, A0.z) && pts(Ml.geom.edge.base) === pts(lA.base) && Ml.geom.chord === 1,
    `as given: opened ${Mg.geom.edge.opened}, chord ${Mg.geom.chord}; asked: opened ${Ml.geom.edge.opened}, gap ${Ml.geom.edge.was.toPrecision(4)}, chord ${Ml.geom.chord}`);
  const pA = polarOf({ x: A.x, z: A.z, Re: 1e6, alphas: [0, 4] }), pA0 = polarOf({ x: A0.x, z: A0.z, Re: 1e6, alphas: [0, 4] });
  const pB = polarOf({ x: B.x, z: B.z, Re: 1e6, alphas: [0, 4] }), pB0 = polarOf({ x: B0.x, z: B0.z, Re: 1e6, alphas: [0, 4] });
  const eA = edgeOf(A.x, A.z), eB = edgeOf(B.x, B.z);
  check("the polar leaves them out: (a) and (b) give, angle for angle, the coefficients of the same outlines without the added points, to the last bit, and say what was left out as the panel did beforehand",
    rowsOf(pA) === rowsOf(pA0) && rowsOf(pB) === rowsOf(pB0) && pA.rows.every((r) => r.converged) && pB.rows.every((r) => r.converged)
    && pA.edge.opened === false && pts(pA.edge.base) === pts(lA.base) && !("base" in pA0.edge) && pts(pB.edge.base) === pts(lB.base)
    && eA.was === pA.edge.was && eA.opened === pA.edge.opened && eA.gap === pA.edge.gap && pts(eA.base) === pts(pA.edge.base) && pts(eB.base) === pts(pB.edge.base),
    `(a) ${rowsOf(pA)}; (b) ${rowsOf(pB)}`);

  /* The words. */
  const deg = (e) => `${Math.round(e.corner)}°`;
  const sA = baseSentence(eA), sB = baseSentence(eB), sC = baseSentence({ base: lC.base });
  const sD = baseSentence({ base: { lower: { n: 1, corner: 70.2, steep: 88.4 }, upper: { n: 1, corner: 82.6, steep: 85.7 }, points: [[1, 0], [1.0002, 0.0001]], chord: 1 } });
  const tail = "The flow solution takes the base as one panel between the two corners, so ";
  check("the sentence names the points and where they are: one point given at both ends, one point, two points at one end and one at each end each read as such; none when nothing is left out",
    sA === `In these coordinates the point (1.00010, 0.00000), given at both ends of the outline, lies on the base of a blunt trailing edge: past ${deg(eA.base.lower) === deg(eA.base.upper) ? `a corner of ${deg(eA.base.lower)} at each end` : `corners of ${deg(eA.base.lower)} and ${deg(eA.base.upper)}`} the outline runs across the chord line, at ${Math.floor(Math.min(eA.base.lower.steep, eA.base.upper.steep))}° or more to it. ${tail}it is left out at both ends and the section is solved without it.`
    && sB === `In these coordinates the point (${B0.x[nB - 1].toFixed(5)}, ${B0.z[nB - 1].toFixed(5)}) at the end of the lower surface lies on the base of a blunt trailing edge: past a corner of ${deg(eB.base.lower)} the outline runs across the chord line, at ${Math.floor(eB.base.lower.steep)}° or more to it. ${tail}this point is left out and the section is solved without it.`
    && sC === `In these coordinates the points (${C.x[nC + 1].toFixed(5)}, ${C.z[nC + 1].toFixed(5)}) and (${C.x[nC].toFixed(5)}, ${C.z[nC].toFixed(5)}) at the end of the upper surface lie on the base of a blunt trailing edge: past a corner of ${deg(lC.base.upper)} the outline runs across the chord line, at ${Math.floor(lC.base.upper.steep)}° or more to it. ${tail}these 2 points are left out and the section is solved without them.`
    && sD === `In these coordinates the points (1.00000, 0.00000) at the end of the lower surface, and (1.00020, 0.00010) at the end of the upper surface, lie on the base of a blunt trailing edge: past corners of 70° and 83° the outline runs across the chord line, at 85° or more to it. ${tail}these 2 points are left out and the section is solved without them.`
    && baseSentence(edgeOf(A0.x, A0.z)) === "" && baseSentence(null) === ""
    && baseSolvedSentence(1) === "Run with 1 point on the trailing edge's base left out." && baseSolvedSentence(2) === "Run with 2 points on the trailing edge's base left out.",
    sA.slice(0, 160));
  const recB = sectionFromPolar({ polar: { ...t4415.polar, edge: { ...t4415.polar.edge, base: lC.base } }, measured: m4415, label: "NACA 4415", kind: "naca" });
  check("the record the sizing keeps counts the points left out, and only when there were some: otherwise it is the record of the same polar",
    recB.ok === true && recB.record.computed.baseLeftOut === 2 && !("baseLeftOut" in made.record.computed)
    && JSON.stringify({ ...recB.record, computed: { ...recB.record.computed, baseLeftOut: undefined } }) === JSON.stringify(made.record));
}

/* ── 12. A new section clears the last run (CHG-096) ─────────────────── */
console.log("\n12. A NEW SECTION CLEARS THE LAST RUN (CHG-096) — the rule, the panel's wiring, and the panel drawn in each state");
{
  const { clearedRun, clearedSentence } = await import(pathToFileURL(join(ROOT, "src/panels/section-run.js")).href);
  const asked = { label: "NACA 4415", kind: "naca", measured: m4415, Re: made.record.computed.Re, Ma: made.record.computed.Ma, ncrit: made.record.computed.ncrit };
  const rows = t4415.polar.rows, N = rows.length;
  const R = {
    idle: { state: "idle" },
    running: { state: "running", asked, rows: rows.slice(0, 3), done: 3, total: N },
    done: { state: "done", asked, polar: t4415.polar, rows },
    stopped: { state: "stopped", asked, rows: rows.slice(0, 3), done: 3, total: N },
    failed: { state: "failed", message: "The computation stopped with an error." },
  };
  const cl = (s) => clearedRun(R[s]), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cleared = cl("done");
  check("the rule: a run going, done or stopped becomes a cleared run naming its section (and whether it was still going), a failure becomes idle, and an idle or cleared run is left as it is",
    same(cl("running"), { state: "cleared", label: "NACA 4415", stopped: true }) && same(cleared, { state: "cleared", label: "NACA 4415", stopped: false })
    && same(cl("stopped"), { state: "cleared", label: "NACA 4415", stopped: false }) && same(cl("failed"), { state: "idle" })
    && clearedRun(R.idle) === R.idle && clearedRun(cleared) === cleared && same(clearedRun(null), { state: "idle" })
    && !("rows" in cleared) && !("polar" in cleared) && !("asked" in cleared),
    ["running", "done", "stopped", "failed", "idle"].map((s) => `${s} -> ${JSON.stringify(cl(s))}`).join("; "));
  check("the line in its place names the section whose result was cleared, and says so when its computation was stopped",
    clearedSentence(cleared) === "Another section was chosen, so the result for NACA 4415 was cleared. Compute the polar again for this one."
    && clearedSentence(cl("running")) === "Another section was chosen, so the result for NACA 4415 was cleared and its computation stopped. Compute the polar again for this one.",
    clearedSentence(cl("running")));

  /* The wiring. Every way the panel changes the section (the kind, the digits typed or clicked, a file read, a
     file of the set picked) clears the run first, and a message from a stopped or cleared run is not read. */
  const ps = readFileSync(join(ROOT, "src/panels/SectionFlowPanel.jsx"), "utf8").replace(/\r\n/g, "\n");
  const count = (t) => ps.split(t).length - 1;
  const SITES = {
    "the clearing itself": 'const newSection = () => { stopWorker(); setRun(clearedRun); setClmaxText(""); };',
    "the kind": "onChange={() => { newSection(); setKind(id); }}",
    "the digits typed": "onChange={(e) => { newSection(); setDigits(e.target.value); }}",
    "the digits clicked": "onClick={() => { if (q !== digits) { newSection(); setDigits(q); } }}",
    "a file read": "    if (!f) return;\n    newSection();\n    const r = new FileReader();\n    r.onload = () => setFile(parseAirfoilFile(String(r.result ?? \"\")));\n    r.onerror = () => setFile({",
    "a file of the set picked": "  const pickFile = (name) => {\n    if (name !== pick?.file) newSection();\n    const seq = ++pickSeq.current;\n    setPick({",
    "the line drawn": '{run.state === "cleared" && <span style={note()} data-sf="cleared">{clearedSentence(run)}</span>}',
  };
  const missing = Object.entries(SITES).filter(([, t]) => count(t) !== 1).map(([k]) => k);
  const calls = { setKind: count("setKind("), setDigits: count("setDigits("), setFile: count("setFile("), setPick: count("setPick(") };
  check("every way the panel changes the section clears the run first: the kind, the digits typed or clicked (not the digits already chosen), a file read, a file of the set picked (not the one already picked)",
    missing.length === 0 && same(calls, { setKind: 1, setDigits: 2, setFile: 2, setPick: 2 }) && count("newSection()") === 5,
    `missing: ${missing.join(", ") || "none"}; calls ${JSON.stringify(calls)}; newSection() ${count("newSection()")}`);
  check("a message from a run already stopped or cleared is not read: the worker's handlers return unless it is still the panel's worker",
    count("if (worker.current !== w) return;") === 2 && /w\.onmessage = \(e\) => \{\n\s*if \(worker\.current !== w\) return;/.test(ps) && ps.includes("w.onerror = (e) => { if (worker.current !== w) return; stopWorker();"),
    `${count("if (worker.current !== w) return;")} guards`);

  /* The panel drawn with each state, the run put in place of its first state as the chart gate does. */
  const TMP12 = mkdtempSync(join(ROOT, "node_modules", ".section-run-"));
  try {
    const entry = join(TMP12, "e.jsx"), outfile = join(TMP12, "o.mjs");
    writeFileSync(entry, `export { WingAeroTab } from ${JSON.stringify(join(ROOT, "src/tabs/WingAeroTab.jsx").replace(/\\/g, "/"))};`);
    const FROM = 'const [run, setRun] = useState({ state: "idle" });';
    await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
      jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
      external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
      plugins: [{ name: "run-in-place", setup(b) {
        b.onLoad({ filter: /SectionFlowPanel\.jsx$/ }, (a) => {
          const s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
          if (s.split(FROM).length !== 2) throw new Error("the panel's run state is not declared as the gate expects");
          return { contents: s.replace(FROM, 'const [run, setRun] = useState(globalThis.__sfRun ?? { state: "idle" });'), loader: "jsx" };
        });
      } }] });
    const tab = (await import(pathToFileURL(outfile).href)).WingAeroTab;
    const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
    const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²",
      wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
    const SR = runSizing(engineInputs(P, null)), noop = () => {};
    const draw = (run) => {
      globalThis.__sfRun = run;
      try {
        return renderToStaticMarkup(React.createElement(tab, { SR, params: P, U, TTP: {}, tab: 2, customAFData: null, customAFError: null, customAirfoilInput: "",
          setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop })).replace(/<!-- -->/g, "");
      } finally { globalThis.__sfRun = undefined; }
    };
    const hD = draw(R.done), hC = draw(cleared), hS = draw(cl("running")), hR = draw(R.running), hI = draw(R.idle);
    const has = (h, id) => h.includes(`data-sf="${id}"`);
    check("drawn: the result of a finished run is shown with its offer to the sizing, and once cleared none of it is, only the line naming what was cleared",
      has(hD, "results") && has(hD, "use") && hD.includes("NACA 4415 at Re") && !has(hD, "cleared")
      && !has(hC, "results") && !has(hC, "use") && !hC.includes("NACA 4415 at Re") && has(hC, "cleared") && hC.includes(clearedSentence(cleared)),
      `done: results ${has(hD, "results")}, use ${has(hD, "use")}; cleared: results ${has(hC, "results")}, line ${has(hC, "cleared")}`);
    check("drawn: a run stopped by the change shows no progress, no Stop button and no partial result, and the line says its computation was stopped; an idle panel shows no line",
      has(hR, "progress") && has(hR, "stop") && has(hR, "results")
      && !has(hS, "progress") && !has(hS, "stop") && !has(hS, "results") && hS.includes(clearedSentence(cl("running")))
      && !has(hI, "cleared") && !has(hI, "results"),
      `running: progress ${has(hR, "progress")}, stop ${has(hR, "stop")}; cleared from running: progress ${has(hS, "progress")}, line ${has(hS, "cleared")}`);
  } finally { rmSync(TMP12, { recursive: true, force: true }); }
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("SECTION POLAR GATE FAILED"); process.exit(1); }
console.log("SECTION POLAR GATE PASSED");
