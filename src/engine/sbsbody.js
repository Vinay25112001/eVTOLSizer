/* =====================================================================
   THE SIDE-BY-SIDE'S BODY, TAIL BOOM AND H-TAIL WITH TWIN ENDPLATE FINS
   (CHG-141)
   =====================================================================
   engine.js recorded why this layout had no tail: its body was a
   fineness-ratio cabin with the rotors at mid-length and nowhere to put
   one, and growing it was backed out because the fuselage weight charged
   a FULL-DIAMETER body for the whole length, "and a tail boom is not
   that - it is a slender tapering tube". This file removes that blocker
   the way NASA's own deck does it.

   ONE HELICOPTER FUSELAGE, CABIN AND BOOM TOGETHER. NASA's side-by-side
   NDARC deck (sidebysideE6.list, "Side-by-Side Helicopter Fuselage")
   weighs a single fuselage, Length_fus = 30 ft, wetted area 354 ft^2 -
   the boom is inside that length and inside that area. AFDD84, the
   fuselage equation used here, is fitted to helicopters whose body group
   includes the tail boom, so the boom belongs in it, with the length from
   nose to boom tip and the wetted area of the body as it is shaped. The
   old +13.4 % came from the area, not the length: the fineness-ratio
   formula charges a cylinder the cabin's diameter over the whole length.
   Here the wetted area is the loft's own, section by section, so the boom
   costs what a boom costs.

   THE SHAPE IS NASA'S. The sections are NASA's OpenVSP model of this
   aircraft (sbs.vsp3, "Fuselage_***.main", 29.28 ft), read from the file:
   an elliptical nose cap 3.05 x 2.82 ft, two general-fuse cabin sections
   5.8 ft wide, 6.2 and 6.1 ft tall, at 16.7 % and 41.0 % of length, a
   rounded-rectangle boom root 3.9 x 3.06 ft at 56.6 % and an elliptical
   boom tip 0.52 ft across at 99.1 %, rising 8.2 % of the length above the
   nose; hubs 9.0 ft behind the nose; tail 17.78 ft behind the hubs, root
   chord 1.767 ft, body ending 0.73 ft behind its trailing edge. Widths and
   heights are scaled so the largest section has the area of the layout's
   fuselage diameter - the area rule fuselageStations uses for the SWFT
   body - so the cabin keeps the size the payload asked for. The general-
   fuse corners (strength 0.83) are drawn as rounded rectangles, corner
   radius 0.30 of the smaller side [LAY: the mesh's one section form].

   WHAT SETS THE LENGTH. Two things, and they scale differently. The cabin
   and its fairing - nose to boom root - are the payload's: they are the
   payload-driven body this layout always had (fusLen x (payload/453)^(1/3),
   8.52 m on NASA's harness against NASA's 29.28-30 ft), kept as NASA's
   proportions of it. The boom is the TAIL'S: it carries the tail to NASA's
   arm, loc_tail XoL = 1.20 behind the rotors in the deck's x/R geometry,
   which NASA's OpenVSP model has as 17.78 ft = 1.19 R at the sized
   R = 14.9 ft. So

       L = x_hub + l + 0.75 c_h + 0.025 L_cab,   x_hub = 0.307 L_cab,
       l = max(1.20 R, 0.359 L_cab)

   where 0.359 L_cab keeps 0.10 L_cab of boom between the fairing and the
   tail on a small rotor [LAY], and 0.025 L_cab is NASA's body overhang
   behind the stabiliser. The 2.87 R once used here was measured on a
   figure that draws the rotors at R = 10.8 ft (see rotorcrafttail.js).

   THE TAIL IS NASA'S REQUIREMENT. NDARC sizes a rotorcraft tail from a
   volume referenced to one rotor, V = S l / (R A) (NASA/TP-20220000355
   sec. 14-1); NASA's deck gives this aircraft's: horizontal 0.025, aspect
   ratio 3.4, t/c 0.12, CD 0.015; vertical 0.020, aspect ratio 2.4, t/c
   0.20, sweep 10 deg, CD 0.020 (rotorcrafttail.js holds the volumes).

   TWIN ENDPLATE FINS (the user's picture) are carried the way NDARC
   carries twin fins: ONE vertical tail whose span is the sum of the fin
   heights (NDARC Validation, Johnson NTRS 20110002948, Table 1: XV-15
   50.50 ft^2, span 15.36 ft = two 7.68 ft fins, AR 4.67). So the deck's
   AR 2.4 fixes the summed height, each fin is half of it, and each stands
   on a stabiliser tip, 70 % of it above the stabiliser as the picture
   draws it [LAY]. NASA's OpenVSP tail is a single surface with 30 deg of
   anhedral instead; the H-tail is the user's arrangement, NASA's sizing.

   MASS: AFDD82, NDARC's helicopter tail model (NASA/TP-20250010468
   sec. 29-3, p. 270): W_ht = 0.7176 S^1.1881 A^0.3173 (13 aircraft,
   22.4 %), W_vt = 1.0460 f_tr S^0.9441 A^0.5332 with f_tr = 1 without a
   tail rotor (12 aircraft, 23.3 %); S in ft^2, W in lb. Technology factor
   1. The two NDARC-calibrated aircraft with twin endplate fins land on
   either side of 1 - XV-15 1.42 HT / 0.60 VT, XH-59A 1.03 / 1.65
   (Validation Table 2) - and inside the equations' own error band when
   the two surfaces are taken together (1.04 and 1.21), so neither is
   applied: two aircraft are not a calibration. NASA's deck ran this
   aircraft as config = 'tiltrotor', so its tail was weighed with NDARC's
   tiltrotor form W = S (0.00395 S^0.2 Vdive - 0.4885); that is returned
   beside the AFDD82 answer as the comparator, not used.
   ===================================================================== */
import { rotorcraftTailArea, SBS_TAIL_ARM_OVER_R } from "./rotorcrafttail.js";

const FT2 = 10.7639, LB = 2.20462;

/** NASA OpenVSP SbS fuselage sections (sbs.vsp3): w, h in ft; t and dz as
    fractions of its 29.28 ft length; r = corner radius / smaller side. */
export const SBS_VSP_SECTIONS = [
  { t: 0.000, w: 3.05, h: 2.82, dz: -0.037, r: 0.50, kind: "ellipse" },
  { t: 0.167, w: 5.80, h: 6.20, dz:  0.004, r: 0.30, kind: "general fuse" },
  { t: 0.410, w: 5.80, h: 6.10, dz:  0.007, r: 0.30, kind: "general fuse" },
  { t: 0.566, w: 3.90, h: 3.06, dz:  0.053, r: 0.25, kind: "rounded rectangle" },
  { t: 0.991, w: 0.52, h: 0.52, dz:  0.082, r: 0.50, kind: "ellipse" },
];

export const SBS_BODY = Object.freeze({
  hubT: 9.0 / 29.28,       // hubs behind the nose, NASA OpenVSP
  cabinEndT: 0.410,        // end of the full section
  boomRootT: 0.566,
  tipBeforeEndT: 0.009,    // boom-tip section ahead of the body end
  overhangT: 0.73 / 29.28, // body behind the stabiliser trailing edge
  minBoomT: 0.10,          // [LAY] boom between fairing and tail, smallest rotor
  armOverR: SBS_TAIL_ARM_OVER_R,
});

/* NASA's SbS NDARC deck, Tail 1 and Tail 2 (sidebysideE6.list). */
export const SBS_TAIL_DECK = Object.freeze({
  ARh: 3.4, tch: 0.12, CDh: 0.015, VdiveH_kt: 250,
  ARv: 2.4, tcv: 0.20, CDv: 0.020, sweepV_deg: 10, VdiveV_kt: 210,
  finAboveFrac: 0.70,      // [LAY] the user's picture: fins stand mostly above the stabiliser
  src: "NASA SbS NDARC deck sidebysideE6.list, Tail 1 / Tail 2",
});

/** Does this design carry the helicopter body and tail? Side-by-side with
    two rotors, unless switched off (p.sbsTail = false restores the
    fineness-ratio body with no tail, for comparison). */
export function sbsBodyApplies(key, nRotors, p) {
  return key === "sideBySide" && Number(nRotors) === 2 && p?.sbsTail !== false;
}

const unitArea = (s) => {
  const rr = s.r * Math.min(s.w, s.h);
  return s.w * s.h - (4 - Math.PI) * rr * rr;
};
/* Perimeter of a rounded rectangle w x h, corner radius rr (exact). */
const perimeter = (w, h, rr) => 2 * (w + h) - (8 - 2 * Math.PI) * rr;

/** The sized tail. R rotor radius, arm l, both m. */
export function sbsTail(R, arm, K = SBS_TAIL_DECK) {
  const a = rotorcraftTailArea("sideBySide", R, arm);
  if (!a) return null;
  const { Sh, Sv } = a;
  const bh = Math.sqrt(K.ARh * Sh), ch = Sh / bh;
  const hSum = Math.sqrt(K.ARv * Sv), hFin = hSum / 2, cv = Sv / hSum;
  const ht = 0.7176 * Math.pow(Sh * FT2, 1.1881) * Math.pow(K.ARh, 0.3173) / LB;
  const vt = 1.0460 * 1.0 * Math.pow(Sv * FT2, 0.9441) * Math.pow(K.ARv, 0.5332) / LB;
  const tilt = (S, V) => Math.max(0, S * FT2 * (0.00395 * Math.pow(S * FT2, 0.2) * V - 0.4885)) / LB;
  return {
    arm, Sh, Sv, Vh: a.Vh, Vv: a.Vv,
    stab: { span: bh, chord: ch, tc: K.tch, AR: K.ARh },
    fin: { n: 2, height: hFin, chord: cv, tc: K.tcv, sweepDeg: K.sweepV_deg,
           above: K.finAboveFrac * hFin, below: (1 - K.finAboveFrac) * hFin },
    massKg: ht + vt, htKg: ht, vtKg: vt,
    tiltrotorEqKg: tilt(Sh, K.VdiveH_kt) + tilt(Sv, K.VdiveV_kt),
    dragAreaM2: K.CDh * Sh + K.CDv * Sv,
    src: a.src + "; " + K.src,
  };
}

/**
 * The whole body. R rotor radius, Lcab the payload-driven body length,
 * fD the fuselage's area-equivalent diameter (all m). Returns its length,
 * the stations of the hub and tail, the lofted sections (x from the nose),
 * the wetted area, and the sized tail.
 */
export function sbsBody(R, Lcab, fD) {
  const B = SBS_BODY;
  const xHub = B.hubT * Lcab;
  const arm = Math.max(B.armOverR * R, (B.boomRootT + B.minBoomT - B.hubT) * Lcab);
  const tail = sbsTail(R, arm);
  const xTail = xHub + arm;                       // stabiliser quarter chord
  const L = xTail + 0.75 * tail.stab.chord + B.overhangT * Lcab;
  const aMax = Math.max(...SBS_VSP_SECTIONS.map(unitArea));
  const k = Math.sqrt((Math.PI / 4) * fD * fD / aMax);
  const xs = [0, 0.167 * Lcab, 0.410 * Lcab, B.boomRootT * Lcab, L - B.tipBeforeEndT * Lcab];
  const stations = SBS_VSP_SECTIONS.map((s, i) => ({
    x: xs[i], w: s.w * k, h: s.h * k, dz: s.dz * Lcab, rr: s.r * Math.min(s.w, s.h) * k,
  }));
  /* THE NOSE IS CLOSED. NASA's fuselage starts on a 3.05 x 2.82 ft ellipse
     and its windscreen and chin-window geoms close the front; a loft that
     began on that ellipse would end in a flat disc and leave its area out
     of the wetted sum. The first section is moved back by half its smaller
     side and an ellipsoidal cap fills the gap (r/r0 = sqrt(1 - (1 - x/d)^2)
     at x/d = 0.15 and 0.5, a near-point at the tip) [LAY]. */
  const s0 = stations[0], dNose = 0.5 * Math.min(s0.w, s0.h);
  s0.x = dNose;
  stations.unshift(...[0, 0.15, 0.5].map(f => {
    const q = f > 0 ? Math.sqrt(1 - (1 - f) * (1 - f)) : 0.06;
    return { x: f * dNose, w: s0.w * q, h: s0.h * q, dz: s0.dz, rr: s0.rr * q };
  }));
  const tip = stations[stations.length - 1];
  stations.push({ x: L, w: tip.w * 0.25, h: tip.h * 0.25, dz: tip.dz, rr: tip.rr * 0.25 });
  let wetted = 0, wx = 0;
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1], b = stations[i];
    const Pa = perimeter(a.w, a.h, a.rr), Pb = perimeter(b.w, b.h, b.rr);
    const dr = (Pb - Pa) / (2 * Math.PI);
    const dA = 0.5 * (Pa + Pb) * Math.hypot(b.x - a.x, dr, b.dz - a.dz);
    wetted += dA; wx += dA * 0.5 * (a.x + b.x);
  }
  return {
    L, Lcab, xHub, xTail, arm, cabinLen: B.cabinEndT * Lcab, boomRootX: B.boomRootT * Lcab,
    stations, wetted, tail,
    /* where the structure's mass sits: its skin, so the wetted-area centroid */
    xWetCentroid: wetted > 0 ? wx / wetted : 0.45 * L,
  };
}

/* ── THE BOOM'S FIRST BENDING MODE ──────────────────────────────────────
   A tail boom must not ring at the rotor's forcing. ADS-27A-SP (US Army
   2006) sec. 5.4.3.4, p. 15: fuselage, wing and pylon frequencies at least
   10 % away from the continuous rotor operating frequencies. NASA TM-101646
   (Kvaternik & Murthy 1989) p. 8 names the ones that matter, N/rev and
   perhaps 2N/rev; 1/rev is kept as the third. AMCP 706-201 (1974) para.
   4-10.1.1, p. 4-91, asks the boom "with all of its supported masses" to
   be stiff enough, and p. 5-9 lets it be taken as a cantilever.

   So: a cantilever from the fairing's end (boomRootX) to the tail station,
   a thin CFRP shell on the loft's own sections at the minimum gauge
   engine/booms.js uses (E 135 GPa, 1600 kg/m^3, 1 mm), the tail's mass at
   its tip. Rayleigh's quotient with phi = 1 - cos(pi x / 2 l), integrated
   along the taper; a thin elliptical shell bends with
   I = (pi/4) t a^2 (a + 3 b), a the half-depth in the bending plane
   (Roark). Vertical and lateral are both formed and the lower reported.
   Minimum gauge is the least stiffness the structure can have, so this is
   the boom at its softest; the weighed one (AFDD84 on the wetted area) is
   heavier and stiffer. Rayleigh bounds a mode from above, within about
   1 % here, where the tip mass dominates. */
export const SBS_BOOM_SHELL = Object.freeze({
  E: 1.35e11, rho: 1600, t: 0.001, clear: 0.10,
  src: "min-gauge CFRP shell (engine/booms.js constants); ADS-27A-SP sec. 5.4.3.4 p. 15 (10 % clear); NASA TM-101646 p. 8 (N/rev, 2N/rev)",
});

/** body from sbsBody(), tail mass kg, rotor rpm, blades per rotor. */
export function sbsBoomMode(body, tailKg, rpm, nBlades, S = SBS_BOOM_SHELL) {
  const x0 = body.boomRootX, l = body.xTail - x0, st = body.stations;
  if (!(l > 0) || !(rpm > 0) || !(st?.length > 1)) return null;
  const at = (x) => {
    let i = 0;
    while (i < st.length - 2 && st[i + 1].x < x) i++;
    const a = st[i], b = st[i + 1];
    const f = b.x > a.x ? Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x))) : 0;
    return { w: a.w + (b.w - a.w) * f, h: a.h + (b.h - a.h) * f };
  };
  const n = 200, ds = l / n, k2 = (Math.PI / (2 * l)) ** 2;
  let kV = 0, kL = 0, mShell = 0, mPhi = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n, { w, h } = at(x0 + s * l), a = h / 2, b = w / 2;
    const Iv = (Math.PI / 4) * S.t * a * a * (a + 3 * b);
    const Il = (Math.PI / 4) * S.t * b * b * (b + 3 * a);
    const per = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));   // Ramanujan
    const c = k2 * Math.cos((Math.PI * s) / 2), phi = 1 - Math.cos((Math.PI * s) / 2);
    const mu = S.rho * S.t * per;
    kV += S.E * Iv * c * c * ds; kL += S.E * Il * c * c * ds;
    mShell += mu * ds; mPhi += mu * phi * phi * ds;
  }
  const M = mPhi + (Number(tailKg) || 0);          // the tail rides the tip, phi(l) = 1
  const fV = Math.sqrt(kV / M) / (2 * Math.PI), fLat = Math.sqrt(kL / M) / (2 * Math.PI);
  const f = Math.min(fV, fLat), f1 = rpm / 60, N = Math.max(1, Math.round(nBlades) || 1);
  const harmonics = [["1/rev", f1], [`${N}/rev`, N * f1], [`${2 * N}/rev`, 2 * N * f1]]
    .map(([name, hz]) => ({ name, hz, margin: Math.abs(f - hz) / hz }));
  const worst = harmonics.reduce((p, q) => (q.margin < p.margin ? q : p));
  return { fHz: f, fVertHz: fV, fLatHz: fLat, lengthM: l, shellKg: mShell, tipKg: Number(tailKg) || 0,
           harmonics, worst, ok: worst.margin >= S.clear, clear: S.clear, src: S.src };
}
