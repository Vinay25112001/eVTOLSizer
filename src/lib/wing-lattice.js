/* =====================================================================
   THE SIZED WING ON A VORTEX LATTICE, FOR THE WIND TUNNEL TAB
   (CHG-105, WT-4 part 1)

   The sizer gives its wing four aerodynamic numbers from formulas:
     - lift-curve slope SR.CLaW, Raymer eq. 12.6 without sweep or Mach
       (engine.js; the SC-VTOL gust load factor, the polar and the
       downwash gradient use it);
     - Oswald factor SR.eOswPlain, Howe 2000 eq. 6.14a (engine/wing.js) for
       the plain wing; the induced drag uses SR.eOsw, the same number unless
       winglets are fitted (CHG-137), and the lattice, a planar wing with no
       winglets, is set against the plain wing's;
     - aerodynamic centre SR.Xac, a quarter of the mean aerodynamic chord;
     - spanwise lift by Schrenk's approximation (engine/wingbox.js; the
       wing box's root bending moment comes from it).
   This module puts the same wing (span, root and tip chord, straight
   trailing edge, cruise Mach number) on engine/vlm/lattice.js and returns
   the lattice's value of each, beside the sizer's. It changes nothing in the
   design.

   THE LATTICE. Rows on each half are spaced by half a cosine, closer at the
   tip, where the loading changes fastest: y_i = (b/2) sin(i pi / (2 N)).
   Each row has 4 panels chordwise (TN D-6142's lattice study asks for at
   least 4 on a simple planform). The wing is solved twice, with N = 40 and
   N = 80 rows; validation/wing-lattice.mjs shows that each answer moves by
   about half as much when N doubles (first order), so the value reported is
   2 v(80) - v(40), and the change from 40 to 80 rows is reported beside it.

   NOT COMPARABLE ONE FOR ONE. The lattice's span efficiency is the inviscid
   one of the air load alone. Howe's Oswald factor also carries the profile
   drag that grows with lift, so it ought to come out lower; the page says
   which way it does. Schrenk's loading is compared on its spanwise centre of
   lift, which sets the root bending moment of the air load: the wing box
   also takes off the inertial relief, which is not an aerodynamic quantity
   and is left out here.

   REFUSED: a design without a wing, and a cruise Mach number of 0.7 or more,
   where the Prandtl-Glauert rule the lattice uses is not to be trusted
   (TN D-6142's own sample cases go to Mach 0.70).
   ===================================================================== */

import { solveLattice, latticeForces, spanEfficiency } from "../engine/vlm/lattice.js";

/** Rows on each half for the two solutions, and panels chordwise in each row. */
export const LATTICE_ROWS = [40, 80];
export const LATTICE_CHORDWISE = 4;
/** At or above this cruise Mach number the lattice is not run. */
export const LATTICE_MACH_LIMIT = 0.7;
/** Spanwise centre of an elliptic loading's half, as a fraction of the semi-span: 4 / (3 pi). */
export const ELLIPSE_YCP = 4 / (3 * Math.PI);

/** Half-cosine row edges on [0, b2], closer together at the tip. */
export function cosineRows(b2, n, nc) {
  const y = Array.from({ length: n + 1 }, (_, i) => (i === n ? b2 : b2 * Math.sin((i / n) * Math.PI / 2)));
  return y.slice(1).map((yb, i) => ({ ya: y[i], yb, nc }));
}

/** The sized wing as the lattice needs it, or null for a design with no wing. Lengths in metres, x aft of the root
    leading edge. The sizer's wing has a straight trailing edge at x = root chord (engine.js: sweep is the
    leading-edge angle atan((Cr - Ct) / (b/2)), and Xac = Cr - MAC + MAC/4). */
export function sizedWingOf(SR) {
  const S = SR?.Swing, b = SR?.bWing, taper = SR?.Ct_ / SR?.Cr_;
  if (!(S > 0 && b > 0 && taper > 0 && taper <= 1)) return null;
  // the taper is the ratio of SR's chords (rounded to the millimetre); the chords then follow from area, span and taper
  // as engine.js makes them, so that the lattice's wing has the area S exactly
  const b2 = b / 2, cr = (2 * S) / (b * (1 + taper)), ct = cr * taper;
  const chord = (y) => cr + (ct - cr) * (y / b2);
  return { S, b2, cr, ct, taper, AR: (b * b) / S, mach: SR.Mach ?? 0, chord, xLE: (y) => cr - chord(y),
    MAC: SR.MAC, Ymac: SR.Ymac, Xac: SR.Xac, CLaW: SR.CLaW,
    eOsw: SR.eOswPlain ?? SR.eOsw };   // the plain wing's Howe factor: the lattice has no winglets (CHG-137)
}

/** One lattice solution of a wing { S, b2, chord, xLE, mach }. ycp as a fraction of the semi-span, xac in metres. */
export function latticeOf(wing, n, nc = LATTICE_CHORDWISE) {
  const rows = cosineRows(wing.b2, n, nc);
  const sol = solveLattice({ rows, edgeX: (y, f) => wing.xLE(y) + f * wing.chord(y), mach: wing.mach });
  const F = latticeForces(sol, { S: wing.S, b2: wing.b2 });
  const e = spanEfficiency(sol, wing.b2)?.e ?? null;
  return { n, nc, panels: sol.panels.length, CLa: F.CLa, ycp: F.ycp / wing.b2, xac: F.xcp, e,
    spanLoad: F.spanLoad.map((s) => ({ eta: s.y / wing.b2, sl: s.sl })), sol };
}

/** Schrenk's span-load coefficient c cl / (c_av CL) at y: the mean of the chord and the elliptic chord of equal area
    and span (NACA TM-948), over the mean chord. */
export function schrenkLoad(wing, y) {
  const cav = wing.S / (2 * wing.b2), cell = (4 * wing.S / (Math.PI * 2 * wing.b2)) * Math.sqrt(Math.max(0, 1 - (y / wing.b2) ** 2));
  return 0.5 * (wing.chord(y) + cell) / cav;
}

/** Spanwise centre of Schrenk's loading, fraction of the semi-span: half of each part's lift sits at its own centre,
    the planform's (the half-area centroid of the trapezoid, (1 + 2 taper) / (3 (1 + taper)), where SR.Ymac is) and the
    ellipse's (4 / (3 pi)). From the taper, not from SR.Ymac, which is rounded to the millimetre. */
export function schrenkYcp(wing) {
  return 0.5 * ((1 + 2 * wing.taper) / (3 * (1 + wing.taper)) + ELLIPSE_YCP);
}

/** Everything the page shows. status: "no-wing" | "mach" | "ok". */
export function wingLattice(SR) {
  const wing = sizedWingOf(SR);
  if (!wing) return { status: "no-wing" };
  if (!(wing.mach < LATTICE_MACH_LIMIT)) return { status: "mach", wing };
  const [coarse, fine] = LATTICE_ROWS.map((n) => latticeOf(wing, n));
  const best = {}, change = {};
  for (const k of ["CLa", "e", "ycp", "xac"]) {
    best[k] = 2 * fine[k] - coarse[k];
    change[k] = fine[k] - coarse[k];
  }
  const ySch = schrenkYcp(wing);
  const compare = [
    { key: "CLa", what: "Lift-curve slope, per radian", lattice: best.CLa, sizer: wing.CLaW, sizerFrom: "Raymer eq. 12.6 without sweep or Mach (SR.CLaW): the gust load factor, the polar and the downwash use it", diff: wing.CLaW / best.CLa - 1, unit: "%" },
    { key: "e", what: "Span efficiency", lattice: best.e, sizer: wing.eOsw, sizerFrom: "Howe's Oswald factor of the plain wing (SR.eOswPlain: winglets, which the lattice does not model, are not in it), which also carries the profile drag that grows with lift: it should be the lower", diff: wing.eOsw / best.e - 1, unit: "%" },
    { key: "xac", what: "Aerodynamic centre, aft of the root leading edge", lattice: best.xac, sizer: wing.Xac, sizerFrom: "a quarter of the mean aerodynamic chord (SR.Xac)", diff: (wing.Xac - best.xac) / wing.MAC, unit: "% MAC" },
    { key: "ycp", what: "Spanwise centre of lift, fraction of the semi-span", lattice: best.ycp, sizer: ySch, sizerFrom: "Schrenk's loading, which the wing box sizes to: the root bending moment of the air load goes with it", diff: ySch / best.ycp - 1, unit: "%" },
  ];
  const chart = fine.spanLoad.map((s) => ({ eta: s.eta, lattice: s.sl, schrenk: schrenkLoad(wing, s.eta * wing.b2), ellipse: (4 / Math.PI) * Math.sqrt(Math.max(0, 1 - s.eta * s.eta)) }));
  return { status: "ok", wing, coarse, fine, best, change, compare, chart, schrenkYcp: ySch };
}
