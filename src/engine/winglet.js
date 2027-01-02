/* =====================================================================
   WINGLETS, SIZED (CHG-137)

   The winglet as a part of the aircraft the loop sizes, not a study beside
   it. Its effect on the induced drag, its own profile drag, its own mass and
   the extra bending it puts into the wing each come from a primary source,
   and each is carried into the sizing loop (engine.js) and the wing box
   (engine/wingbox.js). CHG-129's view (src/lib/wing-winglet.js) uses the
   same shape and the same lattice and re-exports the surfaces from here.

   THE SHAPE is Whitcomb's upper winglet (R. T. Whitcomb, NASA TN D-8260,
   1976, fig. 3), sized on the wing's tip chord c_t. Its height is h c_t
   (h = params.wingletHeight, default 1), its root chord 0.65 c_t and its
   tip chord 0.21 c_t. The leading edge is swept 38 deg, the panel is canted
   15 deg outward from the vertical, and the root trailing edge sits on the
   wing's trailing edge. The toe is 0: CHG-129's view scans the toe, the
   sizing does not.

   THE RATIOS come from the lattice for a wing that is not flat
   (engine/vlm/nonplanar.js: NASA TN D-6142's paneling, J. E. Lamar's bent
   planforms of TN D-8090, the Trefftz plane of NASA SP-405). It solves a
   wing of the design's aspect ratio and taper with and without the winglet,
   at equal lift, on the plain wing's area and span, as NASA TP-1020
   compares them. That gives four results:
     r_e     the ratio of span efficiencies;
     r_M     the ratio of root bending moments;
     dM(eta) the bending increment along the span, as a fraction of the
             plain wing's root moment;
     e_inv0  the plain wing's inviscid span efficiency.
   With no twist and no toe, none of them depends on the lift coefficient or
   on the wing's size. They are therefore solved once per (AR, taper, h), on
   a wing of unit semispan, and kept. The lattice has 24 rows on the wing, 8
   on the winglet and 3 chordwise. Against 80/24/4 on the default wing, r_e
   moves 0.2 % and r_M 0.3 % (measured 2026-12-30);
   validation/winglet-sizing.mjs bounds the error over the design range.

   INDUCED DRAG. Only the vortex part of the Oswald factor changes:
       1/e = 1/e_osw + (1/e_inv0) (1/r_e - 1)
   e_osw carries the viscous and fuselage parts, which a winglet does not
   change. It is Howe via Scholz (engine/wing.js) or the user's own e. The
   shortcut e = e_osw r_e would scale those parts too.
   The formula was checked against flight. NASA TM-81892 (Holmes, van Dam
   et al., 1980, fig. 7) measured e going from 0.621 to 0.702 on a Bonanza,
   +13.0 %. This formula, with that wing and the Table I winglet on the
   lattice, gives +13.0 %; the shortcut gives +23 %.

   PROFILE DRAG uses the engine's own wing build-up, at the Reynolds number
   of the winglet's mean chord:
     Cf    Schlichting with the Karman-Schlichting compressibility
           correction (the form of FORMULA-SIZING-199);
     FF    Raymer's form factor with x/c 0.30 and its 1.05 (SIZING-201);
     Swet  the wetted area of two panels (SIZING-194's form).
   t/c is params.wingletTc, default 0.13 (TM-81892's LS(1)-0413).
   Junction interference is not added, because no value for this class was
   found. Van Dam (NASA CR-3684 p. 142) leaves it open, and NASA CR-3811
   measured a 90-degree juncture at -3 % of the isolated boundary-layer
   drag.
   The build-up was also checked against TM-81892. The measured e and
   crossover (C_L 0.266) imply a zero-lift drag of 0.00068 for the
   winglets; this build-up gives 0.00062 and a crossover of C_L 0.256.

   MASS. Two panels at U_ext = 13.9 kg per m^2 of panel area. That is from
   TM-81892 p. 8 and Table I: a pair of fiberglass and foam winglets of
   133 N, on panels 0.91 m long with a 0.535 m mean chord. It is a gross
   figure: the standard tips they replaced are not credited. NDARC
   (Johnson, NASA TP-20220000355, sec. 29-1.2) adds a wing extension's
   weight S_ext U_ext to the wing's primary structure, and so does this.
   The wing's own increase is charged on top. The wing box
   (engine/wingbox.js) is sized twice, with and without the winglet's
   bending increment, and the difference is charged. NASA TP-1020 (Heyson,
   Riebe, Fulton, 1977) fig. 24 says "the weight increase within the wing
   itself is almost exactly proportional to the root bending moment". The
   wing box resizes its caps station by station and keeps its minimum
   gauges, so where the caps are at minimum gauge it charges less than that
   proportion.

   LEFT OUT (stated in the run's output, `winglets.leftOut`):
     junction interference drag;
     the winglet's inertia relief;
     the winglet's side force and aeroelastic loads, which NASA CR-3677
       found doubled a first strengthening estimate on a transport;
     flutter; compressibility; viscous effects on the lattice; laminar flow.
   ===================================================================== */

import { solveNonplanar, nonplanarCoefficients, alphaForCL } from "./vlm/nonplanar.js";

const D = Math.PI / 180;

export const WHITCOMB_WINGLET = Object.freeze({ height: 1, rootChord: 0.65, tipChord: 0.21, sweepDeg: 38, cantDeg: 15 });
/* kg per m^2 of one panel's area: 133 N / 2 / g over 0.91 m x 0.535 m (TM-81892 p. 8, Table I). */
export const WINGLET_UNIT_MASS = 13.9;
export const WINGLET_TC = 0.13;
export const WINGLET_SIZING_ROWS = Object.freeze({ wing: 24, tip: 8, nc: 3 });
export const BENDING_ETAS = Object.freeze([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1]);
export const WINGLET_LEFT_OUT = Object.freeze([
  "junction interference drag", "the winglet's inertia relief", "the winglet's side force and aeroelastic loads",
  "flutter", "compressibility", "viscous effects on the lattice", "laminar flow",
]);

/* The wing's right half on the lattice: straight trailing edge, no twist. */
export function wingSurface(wing, ns, nc) {
  return { le0: [0, 0, 0], le1: [wing.cr - wing.ct, wing.b2, 0], c0: wing.cr, c1: wing.ct, ns, nc };
}

/* The winglet on that wing's tip: its root trailing edge on the wing's trailing edge. */
export function wingletSurface(wing, { height = WHITCOMB_WINGLET.height, toe = 0 } = {}, ns = 12, nc = 4) {
  const w = WHITCOMB_WINGLET, h = height * wing.ct, c0 = w.rootChord * wing.ct, c1 = w.tipChord * wing.ct;
  const x0 = wing.cr - c0;
  return {
    le0: [x0, wing.b2, 0],
    le1: [x0 + h * Math.tan(w.sweepDeg * D), wing.b2 + h * Math.tan(w.cantDeg * D), h],
    c0, c1, ns, nc, eps0: toe, eps1: toe,
  };
}

/** One winglet panel on a wing of tip chord ct (m): its height h, chords,
    length along the panel, true panel area, mean chord and lateral reach. */
export function wingletPanel(ct, height = WHITCOMB_WINGLET.height) {
  const w = WHITCOMB_WINGLET, h = height * ct, c0 = w.rootChord * ct, c1 = w.tipChord * ct;
  const len = h / Math.cos(w.cantDeg * D), lam = c1 / c0;
  return {
    h, c0, c1, len, taper: lam,
    area: 0.5 * (c0 + c1) * len,
    mac: (2 / 3) * c0 * (1 + lam + lam * lam) / (1 + lam),
    lateral: h * Math.tan(w.cantDeg * D),
    sweepDeg: w.sweepDeg, cantDeg: w.cantDeg,
  };
}

/* The bending moment at each station eta (on a unit semispan), from the
   loads outboard of it: SP-405 eq. (23)'s root moment taken about the
   station instead of the root. */
function stationMoments(c, etas) {
  return etas.map((eta) => c.els.reduce((m, e, j) => (e.y > eta
    ? m + 0.5 * c.x[j] * e.s * ((e.y - eta) * Math.cos(e.th) + e.z * Math.sin(e.th))
    : m), 0));
}

const memo = new Map();
/** r_e, r_M, dM(eta) and e_inv0 for a wing of aspect ratio AR and taper, with
    a winglet of height h c_t, at equal lift on the plain wing's area and span. */
export function wingletRatios({ AR, taper, height = WHITCOMB_WINGLET.height, rows = WINGLET_SIZING_ROWS }) {
  if (!(AR > 0) || !(taper > 0) || !(height > 0)) throw new Error("wingletRatios: AR, taper and height must be positive");
  const key = `${AR}|${taper}|${height}|${rows.wing}/${rows.tip}/${rows.nc}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const b2 = 1, S = (2 * b2) ** 2 / AR, cr = S / (b2 * (1 + taper)), ct = taper * cr;
  const wing = { b2, cr, ct, S }, ref = { S, b2 };
  const at = (sol) => nonplanarCoefficients(sol, { ...ref, alpha: alphaForCL(sol, ref, 0.5) });
  const B = at(solveNonplanar([wingSurface(wing, rows.wing, rows.nc)]));
  const W = at(solveNonplanar([wingSurface(wing, rows.wing, rows.nc), wingletSurface(wing, { height, toe: 0 }, rows.tip, rows.nc)]));
  const mB = stationMoments(B, BENDING_ETAS), mW = stationMoments(W, BENDING_ETAS);
  const out = Object.freeze({
    AR, taper, height, rows,
    eInv0: B.e, eRatio: W.e / B.e, MrRatio: W.CWB / B.CWB,
    dM: Object.freeze(BENDING_ETAS.map((_, i) => (mW[i] - mB[i]) / mB[0])),
  });
  if (memo.size >= 512) memo.delete(memo.keys().next().value);
  memo.set(key, out);
  return out;
}

/** The Oswald factor with the winglet: only the vortex part changes. */
export function wingletOswald(eOsw, R) {
  return 1 / (1 / eOsw + (1 / R.eInv0) * (1 / R.eRatio - 1));
}

/** The bending increment at eta = y / semispan, as a fraction of the plain wing's root moment. */
export function bendingIncrement(R) {
  const E = BENDING_ETAS, d = R.dM;
  return (eta) => {
    const t = Math.min(1, Math.max(0, eta));
    let i = 1;
    while (i < E.length - 1 && E[i] < t) i++;
    return d[i - 1] + ((t - E[i - 1]) / (E[i] - E[i - 1])) * (d[i] - d[i - 1]);
  };
}

/** The profile drag area D/q (m^2) of a PAIR of winglet panels P = { mac,
    area, taper } (one panel's), by the engine's own forms: Cf (SIZING-199) at
    the panel's mean-chord Reynolds number, FF (SIZING-201, its 1.05) and the
    wetted area (SIZING-194). */
export function panelDragArea(P, { tc = WINGLET_TC, rho, V, mu, a }) {
  const Re = rho * V * P.mac / mu;
  const Cf = 0.455 / Math.log10(Re) ** 2.58 / (1 + 0.144 * (V / a) ** 2) ** 0.65;
  const FF = (1 + (0.6 / 0.30) * tc + 100 * tc ** 4) * 1.05;
  const SwetEach = 2 * P.area * (1 + 0.25 * tc * (1 + P.taper * 0.25));
  return { tc, Re, Cf, FF, SwetEach, dragArea: 2 * Cf * FF * SwetEach };
}

/** Both winglets' profile drag area D/q (m^2) at the flight condition. */
export function wingletDragArea({ ct, height = WHITCOMB_WINGLET.height, tc = WINGLET_TC, rho, V, mu, a }) {
  const P = wingletPanel(ct, height);
  return { ...P, ...panelDragArea(P, { tc, rho, V, mu, a }) };
}

/** Both winglets' own mass (kg). */
export function wingletOwnMass(ct, height = WHITCOMB_WINGLET.height, U = WINGLET_UNIT_MASS) {
  return 2 * U * wingletPanel(ct, height).area;
}

/** A drawn winglet body (geometry.js, kind "winglet") as points: root and tip
    leading edges, the direction up the panel, and the normal across it, so
    every renderer draws the same panel. side +1 is the right (+y) tip. */
export function wingletFrame(b) {
  const s = b.side ?? 1, c = ((b.cantDeg ?? WHITCOMB_WINGLET.cantDeg) * Math.PI) / 180;
  const sw = Math.tan(((b.sweepDeg ?? WHITCOMB_WINGLET.sweepDeg) * Math.PI) / 180);
  const root = [b.x, b.y, b.z], tip = [b.x + b.h * sw, b.y + s * b.h * Math.tan(c), b.z + b.h];
  return { side: s, root, tip, up: [0, s * Math.sin(c), Math.cos(c)], n: [0, Math.cos(c), -s * Math.sin(c)],
    rootTE: [root[0] + b.rootChord, root[1], root[2]], tipTE: [tip[0] + b.tipChord, tip[1], tip[2]] };
}

/** The wing-tip rotor pair geometry.js builds (its FORMULA-GEOM-233 line, the
    same test): RAVEN's small-count layout stands a tilting rotor just outboard
    of each tip, where no winglet can go. validation/winglet-sizing.mjs counts
    the drawn tip rotors on every layout and count, so the two cannot drift. */
export function tipRotorPair(cfg) {
  if (!cfg) return 0;
  const noBooms = (cfg.boomCount ?? 2) === 0 || cfg.hasBooms === false;
  const nTilting = cfg.nTilting ?? 0, nStopped = cfg.nStopped ?? 0;
  return (!noBooms && nTilting >= 2 && ((nStopped + nTilting - 2) <= 4 || nTilting === 2)) ? 2 : 0;
}

/** Does this design carry winglets? params.winglets (true/false) where the
    aircraft has a wing, else the layout's own choice (cap.winglets), and not by
    default where a rotor stands on the tip (cfg = resolveConfiguration(p)). */
export function wingletsOn(p, cap, cfg) {
  if (cap?.hasWing === false) return false;
  if (p?.winglets === true || p?.winglets === false) return p.winglets;
  return cap?.winglets === true && tipRotorPair(cfg) === 0;
}
