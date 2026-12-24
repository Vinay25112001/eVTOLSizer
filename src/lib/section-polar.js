/* =====================================================================
   A SECTION POLAR COMPUTED IN THE APP (eVTOL Wing & Aero tab), CHG-090
   =====================================================================
   The guided flow asks for a section (NACA digits, or a coordinate file),
   the Reynolds and Mach numbers (the sized wing's by default), the air the
   wing meets (Ncrit) and a range of angles. It computes the section's polar
   (engine/section-flow, a port of mfoil) and turns it into the custom
   airfoil the sizing reads: the record the paste box makes
   (lib/custom-polar.js), with the marker `computed`.

   WHAT IS TAKEN FROM THE POLAR
   - Only angles with a converged solution, and of those only angles where
     the flow stays subsonic everywhere on the section. The solver's
     compressibility correction is Karman-Tsien's, which its paper applies
     to subcritical flow (Fidkowski, "A Coupled Inviscid-Viscous Airfoil
     Analysis Solver, Revisited", AIAA Journal 60(5), 2022, section VI).
   - CLmax is the highest computed CL. `peaked` records whether CL was lower
     again at a higher angle. When it was not, the number is the highest CL
     reached, not a maximum, and the panel says so.
   - CDmin, CLd, CM and k are fitted over the angles up to the one of highest
     CL (custom-polar.js, sectionFromPoints). Past that angle CL falls while
     CD rises, and a parabola in CL cannot hold both branches.
   - t/c is measured from the coordinates (lib/airfoil-file.js), never typed.

   NCRIT. The choices are the "typical values of Ncrit for various
   situations" of the XFOIL 6.9 User Primer (Drela & Youngren, last update
   30 Nov 2001, section "Transition criterion"); where the primer prints a
   range the middle of it is used. The primer says the method covers
   transition by the growth of two-dimensional Tollmien-Schlichting waves
   only, and that roughness or high free-stream turbulence can be imitated
   "to some extent" by a small Ncrit. Surface roughness is not modelled.

   WHAT IS NOT CLAIMED. The computed polar is a viscous-inviscid interaction
   result for a smooth section. validation/section-flow.mjs measures its
   highest CL and its least CD against the variable-density-tunnel values of
   NACA TR-586 (Jacobs & Sherman, Table I) for four sections; the bands it
   holds are CLMAX_AGAINST_TR586 and CDMIN_AGAINST_TR586 below, and the panel
   prints both. They are differences, not agreement, and no correction is
   applied to a computed value.
   ===================================================================== */

import { sectionFromPoints } from "./custom-polar.js";
import { orientCoords, leaveOutBase, openTrailingEdge, crossingText, MIN_TE_GAP } from "../engine/section-flow/geometry.js";

/** XFOIL primer, "Transition criterion": situation, the printed Ncrit range, the value used. */
export const AIR_CHOICES = [
  { id: "sailplane", label: "Sailplane", range: [12, 14], ncrit: 13 },
  { id: "motorglider", label: "Motorglider", range: [11, 13], ncrit: 12 },
  { id: "clean-tunnel", label: "Clean wind tunnel", range: [10, 12], ncrit: 11 },
  { id: "average-tunnel", label: "Average wind tunnel", range: [9, 9], ncrit: 9 },
  { id: "dirty-tunnel", label: "Dirty wind tunnel", range: [4, 8], ncrit: 6 },
];
/** The primer's "average wind tunnel" value, its standard e^9 method; also mfoil's default. */
export const DEFAULT_AIR = "average-tunnel";
export const DEFAULT_ANGLES = { from: -4, to: 20, step: 1 };
export const MAX_ANGLES = 81;
export const MIN_ROWS = 5;

/** Computed over measured, for NACA 0012, 2412, 4415 and 23012 at the effective Reynolds number of
    NACA TR-586's Table I nearest 6 million (6.28, 6.10, 6.28 and 6.07 million), Ncrit 9, Mach 0: the
    lowest and the highest of the four ratios, to two decimals. validation/section-flow.mjs measures
    them (highest CL 1.091 to 1.139 of the tunnel's, least CD 0.623 to 0.695) and fails if either end
    moves a percentage point from what is written here, because the panel prints these numbers. */
export const CLMAX_AGAINST_TR586 = { low: 1.09, high: 1.14 };
export const CDMIN_AGAINST_TR586 = { low: 0.62, high: 0.70 };

const num = (v) => (typeof v === "number" ? v : String(v ?? "").trim() === "" ? NaN : Number(v));

/** NACA digits the section generator can make: any 4-digit section, and the 5-digit 2X0 family. */
export function nacaDigits(text) {
  const d = String(text ?? "").replace(/^\s*naca\s*/i, "").replace(/[\s-]/g, "");
  if (!/^\d{4,5}$/.test(d)) return { ok: false, error: "Type 4 or 5 digits, for example 2412 or 23012." };
  if (Number(d.slice(-2)) < 1) return { ok: false, error: "The last two digits are the thickness in percent of chord; they cannot be 00." };
  if (d.length === 4) {
    if (d[0] !== "0" && d[1] === "0") return { ok: false, error: "A cambered 4-digit section needs the position of its camber: the second digit cannot be 0." };
  } else if (!(d[0] === "2" && d[2] === "0" && d[1] >= "1" && d[1] <= "5")) {
    return { ok: false, error: "Of the 5-digit sections only 210, 220, 230, 240 and 250 are made here (for example 23012). Upload a coordinate file for any other." };
  }
  return { ok: true, digits: d, label: `NACA ${d}` };
}

/** The angles asked for, in degrees. */
export function anglesOf(from, to, step) {
  const a = num(from), b = num(to), s = num(step);
  if (![a, b, s].every(Number.isFinite)) return { ok: false, error: "Give the first angle, the last angle and the step, in degrees." };
  if (!(s > 0)) return { ok: false, error: "The step must be more than zero." };
  if (!(b > a)) return { ok: false, error: "The last angle must be more than the first." };
  if (a < -30 || b > 30) return { ok: false, error: "Angles are kept between -30 and 30 degrees." };
  const n = Math.floor((b - a) / s + 1e-9) + 1;
  if (n > MAX_ANGLES) return { ok: false, error: `That is ${n} angles; at most ${MAX_ANGLES} are computed. Use a larger step.` };
  if (n < MIN_ROWS) return { ok: false, error: `That is ${n} angles; at least ${MIN_ROWS} are needed to fit a polar.` };
  return { ok: true, alphas: Array.from({ length: n }, (_, i) => +(a + i * s).toFixed(6)) };
}

/** Reynolds number, Mach number and Ncrit as typed. */
export function flowOf(ReIn, MaIn, ncritIn) {
  const Re = num(ReIn), Ma = num(MaIn), ncrit = num(ncritIn);
  if (!(Re > 0) || !Number.isFinite(Re)) return { ok: false, error: "The Reynolds number must be more than zero." };
  if (!(Ma >= 0 && Ma < 1)) return { ok: false, error: "The Mach number must be from 0 up to, not including, 1." };
  if (!(ncrit > 0) || !Number.isFinite(ncrit)) return { ok: false, error: "Ncrit must be more than zero." };
  return { ok: true, Re, Ma, ncrit };
}

/** True for a custom airfoil this module made. */
export const isComputedSection = (af) => !!af && af.cmFromPolar === true && !!af.computed;

/* What the solver will do to the trailing edge of these coordinates, known before anything is computed:
   { was (the gap found, in chords), opened, gap (the gap solved with), base (only when points on the base
   of a blunt edge are left out: geometry.js, leaveOutBase) }. computePolar returns the same as `edge`.
   `error` is there when the solver will refuse the outline, with its reason. */
export function edgeOf(x, z) {
  const g = orientCoords(x, z), b = leaveOutBase(g.x, g.z), o = openTrailingEdge(b.x, b.z, MIN_TE_GAP);
  return { was: o.was, opened: o.opened, gap: o.opened ? MIN_TE_GAP : o.was, ...(b.base ? { base: b.base } : {}), ...(o.crossing ? { error: crossingText(o.crossing) } : {}) };
}
const gapText = (g) => `${+(100 * g).toPrecision(2)} %`;
/* The sentences shown beside a section whose trailing edge is opened; "" when it is left as given. */
export function edgeSentence(edge) {
  if (!edge?.opened) return "";
  const found = Math.abs(edge.was) < 1e-9 ? "These coordinates close the trailing edge to a point."
    : edge.was < 0 ? "In these coordinates the two surfaces cross at the trailing edge."
    : `These coordinates leave a trailing edge ${gapText(edge.was)} of the chord thick.`;
  return `${found} The flow solution needs a gap there, so the section is solved with the edge opened to ${gapText(edge.gap)} of the chord: the lower surface is moved down and the upper up by a thin wedge, nothing at the leading edge and most at the trailing edge.`;
}
export const edgeSolvedSentence = (gap) => `Run with the trailing edge opened to ${gapText(gap)} of the chord.`;
/* The sentence shown beside a section whose coordinates give points on the base of a blunt trailing edge,
   naming them; "" when there are none. */
const pointText = ([px, pz]) => `(${px.toFixed(5)}, ${pz.toFixed(5)})`;
const listText = (items) => (items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
export function baseSentence(edge) {
  const b = edge?.base;
  if (!b) return "";
  const n = b.points.length, lo = b.lower ? b.lower.n : 0, ends = [b.lower, b.upper].filter(Boolean);
  const twice = n === 2 && lo === 1 && b.points[0][0] === b.points[1][0] && b.points[0][1] === b.points[1][1];
  const at = [b.lower && `${listText(b.points.slice(0, lo).map(pointText))} at the end of the lower surface`,
    b.upper && `${listText(b.points.slice(lo).map(pointText))} at the end of the upper surface`].filter(Boolean);
  const which = twice ? `the point ${pointText(b.points[0])}, given at both ends of the outline,`
    : n === 1 ? `the point ${at[0]}` : `the points ${at.length === 2 ? `${at[0]}, and ${at[1]},` : at[0]}`;
  const corners = ends.map((e) => `${Math.round(e.corner)}°`), steep = Math.floor(Math.min(...ends.map((e) => e.steep)));
  const done = twice ? "it is left out at both ends and the section is solved without it"
    : n === 1 ? "this point is left out and the section is solved without it" : `these ${n} points are left out and the section is solved without them`;
  return `In these coordinates ${which} ${n === 1 || twice ? "lies" : "lie"} on the base of a blunt trailing edge: past ${corners.length === 1 ? `a corner of ${corners[0]}` : corners[0] === corners[1] ? `a corner of ${corners[0]} at each end` : `corners of ${corners.join(" and ")}`} the outline runs across the chord line, at ${steep}° or more to it. The flow solution takes the base as one panel between the two corners, so ${done}.`;
}
export const baseSolvedSentence = (n) => `Run with ${n === 1 ? "1 point" : `${n} points`} on the trailing edge's base left out.`;

const reText = (Re) => `${(Re / 1e6).toFixed(Re >= 1e7 ? 1 : 2)}e6`;

/**
 * What the computed polar says, row by row, before any record is made.
 *   polar     { Re, Ma, ncrit, rows } from engine/section-flow/polar.js (rows may still be arriving)
 * Returns { rows (ascending angle), usable, lost (angles with no solution), untried (those of them the
 * sweep did not attempt: see untriedSentence), sonic (angles left out because the flow is supersonic
 * somewhere), top (the usable row of highest CL), peaked, fitted }.
 */
export function readPolar(polar) {
  const rows = (polar?.rows ?? []).filter(Boolean).slice().sort((a, b) => a.alpha - b.alpha);
  const lost = rows.filter((r) => !r.converged).map((r) => r.alpha);
  const untried = rows.filter((r) => !r.converged && r.tries === 0).map((r) => r.alpha);
  const sonic = rows.filter((r) => r.converged && !(r.machMax < 1)).map((r) => r.alpha);
  const usable = rows.filter((r) => r.converged && r.machMax < 1);
  let top = null;
  for (const r of usable) if (!top || r.cl > top.cl) top = r;
  const peaked = !!top && usable.some((r) => r.alpha > top.alpha && r.cl < top.cl);
  const fitted = top ? usable.filter((r) => r.alpha <= top.alpha) : [];
  return { rows, usable, lost, untried, sonic, top, peaked, fitted };
}

const angleText = (a) => `${+(+a).toFixed(2)}°`;

/**
 * Why some angles were not attempted, in the panel's words; "" when every angle was. The counts are the
 * sweep's own (engine/section-flow/polar.js: two angles in a row, JUMP_TRIES fresh starts, SEED_TRIES
 * first angles), written out here so the page does not load the solver to print a sentence;
 * validation/section-flow.mjs holds the words to those constants.
 */
export function untriedSentence(got) {
  if (!got?.untried?.length) return "";
  const list = got.untried.map(angleText).join(", "), was = got.untried.length === 1 ? "was" : "were";
  return got.rows.some((r) => r.converged)
    ? `After two angles in a row without a solution a fresh start is tried at each of the next three; none of those converged, so the sweep stopped in that direction and ${list} ${was} not tried.`
    : `No start converged at the five angles nearest zero, so ${list} ${was} not tried.`;
}

/**
 * What to say when the highest CL is not a maximum; "" when it is one. A polar that ends while CL is
 * still rising is told apart from one whose higher angles were asked for and gave nothing usable:
 * widening the range helps only the first.
 */
export function notMaximumSentence(got) {
  if (!got?.top || got.peaked) return "";
  return got.rows.some((r) => r.alpha > got.top.alpha)
    ? `No angle above ${angleText(got.top.alpha)} gave a solution that can be used: this is the highest lift reached, not a maximum.`
    : "CL had not turned down by the last computed angle: this is the highest lift reached, not a maximum. Widen the angles to find it.";
}

/**
 * The custom airfoil the sizing reads, from a computed polar.
 *   polar     the finished polar
 *   measured  { tc, xtc, camber, xcamber } from measureSection
 *   label     "NACA 4415" or the coordinate file's name
 *   kind      "naca", "file" (uploaded) or "uiuc" (picked from the UIUC set)
 *   file      for "uiuc", the set's file the coordinates came from; kept in the record
 *   CLmaxUse  optional: the CLmax to hand the sizing in place of the computed one (typed by the
 *             user, who may trust a measured value more); empty or missing keeps the computed value
 * Returns { ok: true, record } or { ok: false, error }.
 */
export function sectionFromPolar({ polar, measured, label, kind, file, CLmaxUse }) {
  const p = readPolar(polar);
  if (p.fitted.length < MIN_ROWS)
    return { ok: false, error: `Only ${p.fitted.length} computed angles lie at or below the highest lift; at least ${MIN_ROWS} are needed. Widen the range of angles or use a smaller step.` };
  if (!(measured?.tc > 0 && measured.tc < 1)) return { ok: false, error: "The section's thickness could not be measured from its coordinates." };
  let fit;
  try { fit = sectionFromPoints(p.fitted.map((r) => ({ CL: r.cl, CD: r.cd, CM: r.cm }))); } catch (e) { return { ok: false, error: e.message }; }
  const typed = String(CLmaxUse ?? "").trim() !== "", own = typed ? Number(CLmaxUse) : NaN;
  if (typed && !(own > 0 && own < 5)) return { ok: false, error: "The CLmax typed in its place must be a number above 0 and below 5." };
  const { Re, Ma, ncrit } = polar;
  const name = `${String(label).trim().slice(0, 40)} (computed)`;
  return {
    ok: true,
    record: {
      name, tc: +measured.tc.toFixed(4), ...fit, ...(typed ? { CLmax: own } : {}), cmFromPolar: true, points: p.fitted.length,
      source: `Computed in the app at Re ${reText(Re)}, Mach ${(+Ma).toFixed(2)}, Ncrit ${+ncrit}`,
      computed: {
        section: String(label).trim().slice(0, 80), kind, ...(kind === "uiuc" && file ? { file: String(file).slice(0, 80) } : {}), Re, Ma, ncrit,
        asked: p.rows.length, converged: p.rows.length - p.lost.length, fitted: p.fitted.length,
        alphaFirst: p.rows[0].alpha, alphaLast: p.rows[p.rows.length - 1].alpha,
        CLmaxComputed: fit.CLmax, CLmaxTyped: typed, alphaCLmax: p.top.alpha, peaked: p.peaked,
        camber: +measured.camber.toFixed(4), xtc: +measured.xtc.toFixed(3),
        ...(polar.edge?.opened ? { teOpenedTo: polar.edge.gap, teGiven: +polar.edge.was.toPrecision(4) } : {}),
        ...(polar.edge?.base ? { baseLeftOut: polar.edge.base.points.length } : {}),
        ...(polar.respaced ? { respaced: true } : {}),
      },
    },
  };
}
