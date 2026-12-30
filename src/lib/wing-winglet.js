/* =====================================================================
   A WINGLET ON THE SIZED WING (CHG-129)

   What a winglet would do for the sized wing, on the Wing & Aero tab. The
   wing (span, root and tip chord, straight trailing edge, no twist: the
   wing src/lib/wing-lattice.js puts on the flat lattice) is put on the
   lattice for a wing that is not flat, src/engine/vlm/nonplanar.js (NASA
   TN D-6142's paneling with J. E. Lamar's bent planforms, TN D-8090), whose
   induced drag, lift and root bending moment come from the Trefftz plane
   (J. A. Blackwell Jr., NASA SP-405), once without a winglet and once with
   one. It changes nothing in the design.

   THE WINGLET is Whitcomb's upper winglet (R. T. Whitcomb, NASA TN D-8260,
   1976, fig. 3), scaled to the sized wing's tip chord c_t: height c_t, root
   chord 0.65 c_t, tip chord 0.21 c_t, leading edge swept 38 deg, canted 15
   deg outward from the vertical, its root trailing edge on the wing's
   trailing edge; the height and lengths along x are as the figure's side
   view gives them. The toe angle is an AERODYNAMIC incidence (the lattice
   has no camber: geometric incidence less the section's zero-lift angle),
   positive toe-in, the leading edge turned inboard. Whitcomb's -4 deg is
   geometric, on a section of much more camber than the wing's (TN D-8260
   p. 7), so it is not used as it stands: the default is 0 deg, and the
   page scans -4 to +4 deg as NASA TP-1020 does (fig. 35).

   THE COMPARISON is NASA TP-1020's (H. H. Heyson, G. D. Riebe, C. L.
   Fulton, 1977): every ratio at equal lift, on the UNMODIFIED wing's area
   and span, so the ratio of span efficiencies is the whole cut in induced
   drag; the induced drag at the cruise lift coefficient (1 g), the root
   bending moment at the structural design lift coefficient, the limit load
   factor times the cruise one (TP-1020 pp. 13-14: e at 1 g, the root
   bending moment at 2.5 g), and set against a tip extension, the wing
   carried on in a straight line, of the same root bending moment. With no
   twist and no toe both ratios do not depend on the lift coefficient.

   THE LATTICE. Rows of equal width, 40 on the wing and 12 on the winglet
   (or on the tip extension), 4 panels chordwise; the same with twice the
   rows is solved too, and the change of each ratio is reported beside it.
   The winglet's loading is linear in its toe, so the wing and winglet are
   solved once and any toe is the sum (nonplanar.js's own superposition).

   LEFT OUT: compressibility (the lattice is incompressible; the cruise Mach
   number of these designs is low), the winglet's own profile drag and
   weight, viscous and wake-roll-up effects, the fuselage and the rotors and
   their wakes. REFUSED: a design without a wing, a cruise Mach number of
   0.7 or more (the flat lattice's limit), a design with no cruise lift
   coefficient or limit load factor.
   ===================================================================== */

import { sizedWingOf, LATTICE_MACH_LIMIT } from "./wing-lattice.js";
import { solveNonplanar, nonplanarCoefficients, alphaForCL } from "../engine/vlm/nonplanar.js";

const D = Math.PI / 180;

/** Whitcomb's upper winglet, NASA TN D-8260 fig. 3: lengths as fractions of the wing's tip chord, angles in degrees. */
export const WHITCOMB_WINGLET = { height: 1, rootChord: 0.65, tipChord: 0.21, sweepDeg: 38, cantDeg: 15 };
/** Rows of equal width on the wing and on the winglet or tip extension, and panels chordwise, for the two lattices. */
export const WINGLET_ROWS = [{ wing: 40, tip: 12, nc: 4 }, { wing: 80, tip: 24, nc: 4 }];
/** The toe angles the page scans, degrees of aerodynamic incidence, positive toe-in (TP-1020 fig. 35's range). */
export const WINGLET_TOES = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
/** Winglet heights the page offers, as fractions of the tip chord. */
export const WINGLET_HEIGHTS = [0.5, 0.75, 1, 1.25, 1.5];

/** The wing as a surface of nonplanar.js: leading edge from the root (x 0) to the tip (x = c_r - c_t), straight TE. */
export function wingSurface(wing, ns, nc) {
  return { le0: [0, 0, 0], le1: [wing.cr - wing.ct, wing.b2, 0], c0: wing.cr, c1: wing.ct, ns, nc };
}

/** Whitcomb's winglet on the wing's tip, height h as a fraction of c_t, toe in radians. */
export function wingletSurface(wing, { height = WHITCOMB_WINGLET.height, toe = 0 } = {}, ns = 12, nc = 4) {
  const w = WHITCOMB_WINGLET, h = height * wing.ct, c0 = w.rootChord * wing.ct, c1 = w.tipChord * wing.ct;
  const x0 = wing.cr - c0;                     // the winglet's root trailing edge on the wing's trailing edge
  return {
    le0: [x0, wing.b2, 0],
    le1: [x0 + h * Math.tan(w.sweepDeg * D), wing.b2 + h * Math.tan(w.cantDeg * D), h],
    c0, c1, ns, nc, eps0: toe, eps1: toe,
  };
}

/** A tip extension of length d along the span: the wing's leading edge and chord carried on in a straight line. */
export function extensionSurface(wing, d, ns = 12, nc = 4) {
  const cEnd = wing.ct + ((wing.ct - wing.cr) / wing.b2) * d;
  if (!(cEnd > 0)) return null;
  return { le0: [wing.cr - wing.ct, wing.b2, 0], le1: [wing.cr - cEnd, wing.b2 + d, 0], c0: wing.ct, c1: cEnd, ns, nc };
}

/** Coefficients of a solved lattice at the lift coefficient CL, on the flat wing's area and semispan; the toe solution
    scaled by k (the lattice is linear in the incidences). */
function at(sol, ref, CL, k = 1) {
  const s = k === 1 ? sol : { ...sol, rows: sol.rows.map((r) => ({ ...r, Ge: r.Ge * k })) };
  return nonplanarCoefficients(s, { ...ref, alpha: alphaForCL(s, ref, CL) });
}

/** Tip extensions of these lengths, as fractions of the semispan, make the line the winglet is set against. */
export const EXTENSION_FRACTIONS = [0.025, 0.05, 0.1, 0.15, 0.2];

/** One lattice: the wing alone, the winglet at a unit toe (1 rad), the ratios at each toe, and the tip extensions. */
function study(wing, rows, { height, toeDeg, CLc, CLs }) {
  const ref = { S: wing.S, b2: wing.b2 };
  const baseSol = solveNonplanar([wingSurface(wing, rows.wing, rows.nc)]);
  const b1 = at(baseSol, ref, CLc), bS = at(baseSol, ref, CLs);
  const wlSol = solveNonplanar([wingSurface(wing, rows.wing, rows.nc), wingletSurface(wing, { height, toe: 1 }, rows.tip, rows.nc)]);
  const ratios = (t) => {
    const c1 = at(wlSol, ref, CLc, t * D), cS = at(wlSol, ref, CLs, t * D);
    return { toeDeg: t, eRatio: c1.e / b1.e, MrRatio: cS.CWB / bS.CWB, c1 };
  };
  const chosen = ratios(toeDeg);
  const ext = (d) => {
    const s = extensionSurface(wing, d, rows.tip, rows.nc);
    if (!s) return null;
    const sol = solveNonplanar([wingSurface(wing, rows.wing, rows.nc), s]);
    const c1 = at(sol, ref, CLc), cS = at(sol, ref, CLs);
    return { d, eRatio: c1.e / b1.e, MrRatio: cS.CWB / bS.CWB };
  };
  const curve = [{ d: 0, eRatio: 1, MrRatio: 1 }, ...EXTENSION_FRACTIONS.map((f) => ext(f * wing.b2)).filter(Boolean)];
  // the extension of the winglet's root bending moment: bracketed on the curve (the moment rises with the length),
  // then the Illinois form of false position
  const target = chosen.MrRatio;
  let extension = null, k = curve.findIndex((c) => c.MrRatio >= target);
  if (k > 0 && target > 1) {
    let a = curve[k - 1], b = curve[k], side = 0;
    let fa = a.MrRatio - target, fb = b.MrRatio - target;
    for (let i = 0; i < 40 && Math.abs(b.d - a.d) > 1e-12 * wing.b2; i++) {
      const d = (a.d * fb - b.d * fa) / (fb - fa), m = ext(d), fm = m.MrRatio - target;
      if (Math.abs(fm) < 1e-10) { a = m; b = m; break; }
      if (fm * fb > 0) { b = m; fb = fm; if (side === 1) fa /= 2; side = 1; }
      else { a = m; fa = fm; if (side === -1) fb /= 2; side = -1; }
    }
    extension = Math.abs(a.MrRatio - target) <= Math.abs(b.MrRatio - target) ? a : b;
  }
  return { base: { e: b1.e, CDi: b1.CDi, CWB: bS.CWB, ycp: bS.ycp, c1: b1, sol: baseSol }, wlSol, chosen, scan: WINGLET_TOES.map(ratios), curve, extension };
}

/** What the page needs before anything is solved: the wing, the two lift coefficients, or why there is nothing to do.
    status: "no-wing" | "mach" | "no-loads" | "ok". */
export function wingletRequest(SR) {
  const wing = sizedWingOf(SR);
  if (!wing) return { status: "no-wing" };
  const plain = { S: wing.S, b2: wing.b2, cr: wing.cr, ct: wing.ct, taper: wing.taper, AR: wing.AR, mach: wing.mach };
  if (!(wing.mach < LATTICE_MACH_LIMIT)) return { status: "mach", wing: plain };
  const CLc = SR?.CLcruise, nLimit = SR?.nLimit;
  if (!(CLc > 0 && nLimit > 0)) return { status: "no-loads", wing: plain };
  return { status: "ok", wing: plain, CLcruise: CLc, nLimit, CLdesign: nLimit * CLc, key: JSON.stringify([wing.S, wing.b2, wing.cr, wing.ct, wing.mach, CLc, nLimit]) };
}

const pick = (r) => r && { toeDeg: r.toeDeg, d: r.d, eRatio: r.eRatio, MrRatio: r.MrRatio };

/** Everything the page shows, as plain numbers (it is sent from a worker). status as wingletRequest's. */
export function wingWinglet(SR, { height = WHITCOMB_WINGLET.height, toeDeg = 0 } = {}) {
  const req = wingletRequest(SR);
  if (req.status !== "ok") return req;
  const wing = sizedWingOf(SR), CLc = req.CLcruise, CLs = req.CLdesign;
  const [coarse, fine] = WINGLET_ROWS.map((rows) => study(wing, rows, { height, toeDeg, CLc, CLs }));
  const w = WHITCOMB_WINGLET, h = height * wing.ct;
  const winglet = {
    heightFraction: height, height: h, rootChord: w.rootChord * wing.ct, tipChord: w.tipChord * wing.ct, sweepDeg: w.sweepDeg, cantDeg: w.cantDeg, toeDeg,
    area: 0.5 * (w.rootChord + w.tipChord) * wing.ct * h / Math.cos(w.cantDeg * D),   // one winglet, in its own plane
  };
  const change = {
    eRatio: coarse.chosen.eRatio - fine.chosen.eRatio,
    MrRatio: coarse.chosen.MrRatio - fine.chosen.MrRatio,
    extensionE: coarse.extension && fine.extension ? coarse.extension.eRatio - fine.extension.eRatio : null,
  };
  const best = fine.scan.reduce((a, b) => (b.eRatio > a.eRatio ? b : a));
  // TP-1020's comparison: the winglet's gain over the gain of a tip extension of the same root bending moment
  const merit = fine.extension && fine.extension.eRatio > 1 ? (fine.chosen.eRatio - 1) / (fine.extension.eRatio - 1) : null;
  // the span loading at the cruise lift coefficient, c_n c / c_AV on each row, along the perimeter seen from behind:
  // s = y / (b/2) on the wing, then 1 + the distance up the winglet from its root over b/2
  const loadOf = (c, sol) => sol.rows.map((r, i) => {
    const yc = (r.ya + r.yb) / 2, zc = (r.za + r.zb) / 2;
    return { surface: r.surface, s: r.surface === 0 ? yc / wing.b2 : 1 + Math.hypot(yc - wing.b2, zc) / wing.b2, x: c.x[i] };
  });
  return {
    ...req, height, toeDeg, winglet,
    base: { e: fine.base.e, ycp: fine.base.ycp, CDi: fine.base.CDi },
    chosen: pick(fine.chosen), scan: fine.scan.map(pick), curve: fine.curve.map(pick), extension: pick(fine.extension),
    coarse: { chosen: pick(coarse.chosen), extension: pick(coarse.extension) }, change, best: pick(best), merit,
    spanLoad: { without: loadOf(fine.base.c1, fine.base.sol), with: loadOf(fine.chosen.c1, fine.wlSol) },
    rows: WINGLET_ROWS,
  };
}
