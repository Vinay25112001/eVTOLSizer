import { hubSpacingFor, ringRadiusFor } from "./coaxial.js";
import { G0, RHO_MSL } from "./constants.js";

/* =====================================================================
   THE SIDE-BY-SIDE'S ROTOR SUPPORT IS A FAIRED WING, WEIGHED AS NASA DID
   =====================================================================
   NASA's side-by-side concept vehicle does not carry its rotors on tubes.
   Johnson, Silva & Solis, "Concept Vehicles for VTOL Air Taxi Operations",
   AHS Technical Conference 2018 (NTRS 20180003381):

     p.6  "The rotor support (wing) weight of the side-by-side aircraft is
           obtained using the tiltrotor weight model, for a 2.0g jump takeoff
           and a wing torsion frequency of 0.8/rev."
     p.7  "The side-by-side rotor support (wing) is a faired structure that
           does not generate lift."
     p.8  "The rotor support (wing) is a non-lifting, faired structure, with
           aspect ratio of 15 and thickness-to-chord ratio of 40%."

   and Johnson & Silva, The Aeronautical Journal 2022 (NTRS 20210026170):
   "the side-by-side aircraft was modeled with a tiltrotor wing for the rotor
   support beam, using the jump takeoff sizing and preventing the
   whirl-flutter constraint from becoming active."

   This tool sized the support as two round CFRP tubes (engine/booms.js,
   r = 0.075 R), a model written for lift+cruise booms. This module replaces
   it with the model NASA name, on the side-by-side with NASA's two rotors
   only (sbsSupportApplies): a side-by-side given another rotor count keeps
   the tubes, and its download is a gap again (configuration.js
   downloadInAircraftFM).

   ── THE INPUTS ARE NASA'S OWN DECK, NOT CHOSEN HERE ─────────────────
   NASA publish the NDARC input of this vehicle (nasa.gov/reference/uam-refs,
   vendored at eVTOL_Sizing_Research/sources/nasa-uam-ndarc-decks/,
   ndarc-uam-6pax-sidebyside.zip, Concept-Sidebyside6/sidebysideE6.list).
   Its Wing block (lines 165-191) is titled "Side-by-Side Helicopter Rotor
   Support". Every value below is that block's FINAL assignment (Fortran
   namelists are read in order, and the block reassigns thickTR, fWidth_box
   and the frequencies once), and the four technology factors are the later
   TechFactors block's 0.8, which S3317 Table 6 prints for this wing.

   ── THE MODEL: NDARC'S TILTROTOR WING (CHAPPELL & PEYRAN) ───────────
   NDARC Theory, NASA/TP-2015-218751 section 27-1.1 = NASA/TP-20250010468
   section 29-1.1 ("Tiltrotor or Tiltwing Wing"), the two texts identical.
   "The wing is sized primarily to meet torsional stiffness requirements ...
   First the torque box is sized to meet the torsional stiffness (frequency)
   requirement. Next spar cap area is added as required to meet the chord and
   beam bending frequency requirements. Finally spar cap area is added if
   necessary for a jump takeoff condition."

     torsion        GJ   = (w_T Omega)^2 . 1/2 (b - w_attach) . 1/2 M_tip r_pylon^2
                    A_tb = 4 GJ / (G_tb F_T t_w^2)
     bending        EI_C = (w_C Omega)^2 b^3/24 . 1/2 M_tip f_mode   (and EI_B with w_B)
                    spar cap added only where the box falls short
     weights        W_box  = A_tb rho_tb b / e_tb
                    W_spar = C_t A_sp rho_sp b / e_sp
     jump take-off  M_U   = T_cap l_w (0.75 (1 - f_tip) - 0.375 (l_w/b)(W_wing/W_SD))
                    T_cap = max(n_jump W_SD / N, (C_T/sigma) rho A_b V_tip^2)
                    M_tb = 2 EI_Btb eps_U / t_w,  M_sp = 2 C_m EI_sp eps_U / t_w
                    dA_sp = 2 (M_U - M_tb - M_sp) / (eps_U E_sp t_w)   (if positive)
                    dW_spar = C_j dA_sp rho_sp b / e_sp

   with f_tip = W_tip/W_SD and f_mode = 1 - f_tip. W_tip is "the weight on the
   wing tips ... rotor group, engine section or nacelle group, ... engine
   system, drive system (except drive shaft)" (both tips together, hence the
   1/2 M_tip per tip). Fairing, flap, fitting and fold weights are zero
   because the deck sets Ufair, Uflap, fWfitTR and fWfoldTR to zero: the
   faired support IS the torque box.

   ── WHAT IS NOT KNOWN, SAID PLAINLY ─────────────────────────────────
   1. F_T, the torsion form factor, has NO REAL VALUE at NASA's own inputs.
      Its fit contains sqrt(3.32 + 94.6788 w_tb - (w_tb/0.08344)^2), and at
      the deck's w_tb = 0.90 the argument is -27.8 (it is real only for
      w_tb <= 0.6926). NDARC computed a weight with these inputs, so it does
      something there, but neither the theory nor the input manual says what,
      and the code is not public. Here the argument is floored at zero, which
      keeps every other term of the fit; that is a choice, tagged [LAY], and
      the gate measures how much it matters.
   2. Which branch of T_cap NASA's prose means. "2.0g jump takeoff" is the
      n_jump branch, but with the deck's C_T/sigma = 0.20 at 650 ft/s the
      thrust-capability branch is larger on every NASA side-by-side: 1.74
      times on S3317's three and 1.92 times on the deck vehicle SbS-E (the
      ratio does not depend on the tip weight), so it is the one that
      governs. Both are computed and the governing one is reported.
   3. The published check is indirect. S3317 Table 10 gives the wing group of
      three side-by-sides (131 / 140 / 197 lb) but not their tip weights, and
      those vehicles predate the deck. The gate compares against them with
      the tip weight bracketed and reports the spread; it is not a fit.

   ── WHAT THE SUPPORT DOES TO DRAG AND DOWNLOAD: NOTHING NEW ──────────
   The deck gives the support a drag coefficient of 0.05 on its planform and a
   vertical drag coefficient of 2.0 (hover download). Both are real, and both
   are ALREADY inside the two numbers this tool flies the side-by-side on:
   L/De = 7.20 is NASA's W V/P, and the hover efficiency 0.680 is NASA's
   AIRCRAFT figure of merit, which NDARC defines as M = W sqrt(W/2 rho A)/P
   with W the gross weight and P the whole aircraft's power (NDARC Theory
   8-12). Adding either here would count it twice. The drag area is reported
   in the drag breakdown so the total shows every part the aircraft has.
   ===================================================================== */

const PSI = 0.45359237 * G0 / 0.0254 ** 2;   // Pa per lb/in^2, exact: lbf = lb x g0, inch = 0.0254 m
const LB_IN3 = 0.45359237 / 1.6387064e-5;   // kg/m^3 per lb/in^3
const FT = 0.3048;
const RHO_SL = RHO_MSL;                // kg/m^3, sea level standard (T_cap is "sea level standard")

/** NASA's side-by-side rotor-support inputs, sidebysideE6.list Wing block
    (final assignments) and TechFactors block. SI where a unit applies. */
export const SBS_SUPPORT = Object.freeze({
  /* geometry */
  spanOverD:    null,          // from hubSpacingFor("sideBySide") = 0.85: "fSpan=.85" / S3317 p.8 "span = 85% rotor diameter"
  aspectRatio:  15,            // [SRC] deck "aspectratio=15." / S3317 p.8
  thickRatio:   0.40,          // [SRC] deck "thickTR=.4" (final) / S3317 p.8 "thickness-to-chord ratio of 40%"
  boxChordFrac: 0.90,          // [SRC] deck "fWidth_box=0.9" (final)
  attachFracFus: 0.8,          // [SRC] deck "SET_Attach=1,fAttach=0.8": w_attach = 0.8 x fuselage width
  pylonGyrFracR: 0.24,         // [SRC] deck "fRG_pylon=.24": r_pylon = 0.24 R
  /* frequencies, per rev, at Omega = Vtip_freq / R */
  freqTors:     0.8,           // [SRC] deck "freq_tors=0.8" (final) / S3317 p.6 "0.8/rev"
  freqBeam:     0.2,           // [SRC] deck "freq_beam=0.2" (final): "support not wing"
  freqChord:    0.2,           // [SRC] deck "freq_chord=0.2" (final)
  vTipFreq:     650 * FT,      // [SRC] deck "Vtip_freq=650." ft/s
  /* jump take-off */
  ctSigmaJump:  0.20,          // [SRC] deck "CTs_jump=.20"
  nJump:        2.0,           // [SRC] deck "n_jump=2.0" / S3317 p.6 "2.0g jump takeoff"
  vTipJump:     650 * FT,      // [SRC] deck "Vtip_jump=650." ft/s
  /* structure */
  effBox:       0.6664,        // [SRC] deck "eff_box=.6664"
  effSpar:      0.7154,        // [SRC] deck "eff_spar=.7154"
  Ct: 0.75, Cj: 0.50, Cm: 1.5, // [SRC] deck "C_t=.75,C_j=.5,C_m=1.5" (tapered spar corrections)
  E:            10.0e6 * PSI,  // [SRC] deck "E_spar=10.E6,E_box=10.E6" lb/in^2
  G:            3.8e6 * PSI,   // [SRC] deck "G_box=3.8E6" lb/in^2
  strainU:      0.0068,        // [SRC] deck "StrainU_spar=.0068,StrainU_box=.0068"
  density:      0.10 * LB_IN3, // [SRC] deck "density_spar=.10,density_box=.10" lb/in^3
  tech:         0.8,           // [SRC] deck TechFactors "TECH_prim=0.8" / S3317 Table 6 "0.80"
  /* aerodynamics: reported, not flown (see the header) */
  CD:           0.05,          // [SRC] deck "CD=0.05" / S3317 Table 8 "side-by-side, wing area, 0.05"
  CDV:          2.0,           // [SRC] deck "CDV=2." vertical drag, wing area
});

/** NDARC's section form factors (Theory 27-1.1 / 29-1.1) for thickness ratio
    tau and torque-box chord fraction wtb. At tau 0.23, wtb 0.45 they return the
    input manual's defaults 0.6048 / 0.4874 / 1.6384 / 0.5018. `radicand` is the
    torsion fit's square-root argument; below zero the fit has no real value and
    it is floored (see the header, item 1). */
export function supportFormFactors(tau, wtb) {
  const FB = 0.073 * Math.sin(2 * Math.PI * (tau - 0.151) / 0.1365) + 0.14598 * tau
           + 0.610 * Math.sin(2 * Math.PI * (wtb + 0.080) / 2.1560)
           - (0.4126 - 1.6309 * tau) * (wtb - 0.131) + 0.0081;
  const FC = 0.640424 * wtb * wtb - 0.89717 * wtb + 0.4615 * tau + 0.655317;
  const radicand = 3.32 + 94.6788 * wtb - (wtb / 0.08344) ** 2;
  const FT = ((0.27 - tau) / 0.12) * 0.12739 * (-0.96 + Math.sqrt(Math.max(0, radicand)))
           - 2.7545 * wtb * wtb + 5.1799 * wtb - 0.2683;
  const FVH = 0.25 * Math.sin(5.236 * wtb) + 0.325;
  return { FB, FC, FT, FVH, radicand };
}

/**
 * NDARC tiltrotor wing weight, SI (kg, m, N, Pa, rad/s).
 * @param o.WSD_kg   structural design gross weight (NASA: = design gross weight)
 * @param o.nRotors  rotors on the wing (2)
 * @param o.R        rotor radius, m
 * @param o.sigma    rotor solidity (for the thrust capability's blade area)
 * @param o.Wtip_kg  weight on BOTH tips
 * @param o.span, o.chord, o.fusWidth  m
 * @param o.FT       optional torsion form factor override (sensitivity only)
 */
export function tiltrotorWingWeight(o, K = SBS_SUPPORT) {
  const b = o.span, c = o.chord, tau = K.thickRatio, wtb = K.boxChordFrac;
  const t = tau * c, ctb = wtb * c;
  const wAttach = K.attachFracFus * o.fusWidth;
  const lw = Math.max(0, b - o.fusWidth);                    // "span less fuselage width"
  const rPylon = K.pylonGyrFracR * o.R;
  const Omega = K.vTipFreq / o.R;
  const ff = supportFormFactors(tau, wtb);
  const FT = o.FT ?? ff.FT;
  const Mtip = o.Wtip_kg, ftip = o.Wtip_kg / o.WSD_kg, fmode = 1 - ftip;

  /* torsion sizes the box */
  const GJ = (K.freqTors * Omega) ** 2 * 0.5 * (b - wAttach) * 0.5 * Mtip * rPylon * rPylon;
  const Atb = 4 * GJ / (K.G * FT * t * t);
  /* bending frequencies add spar cap only where the box falls short */
  const EIC = (K.freqChord * Omega) ** 2 * b ** 3 / 24 * 0.5 * Mtip * fmode;
  const EIB = (K.freqBeam * Omega) ** 2 * b ** 3 / 24 * 0.5 * Mtip * fmode;
  const EICtb = K.E * ff.FC * Atb * ctb * ctb / 4;
  const ACsp = Math.max(0, EIC - EICtb) / (K.E * ctb * ctb / 4);
  const EIBtb = K.E * ff.FB * Atb * t * t / 4;
  const EIVH = K.E * ff.FVH * ACsp * t * t / 4;
  const EIBsp = Math.max(0, EIB - EIBtb - EIVH);
  const ABsp = EIBsp / (K.E * t * t / 4);
  const EIsp = EIVH + EIBsp, Asp = ACsp + ABsp;
  const massBox = Atb * K.density * b / K.effBox;
  const massSpar = K.Ct * Asp * K.density * b / K.effSpar;
  const wing0 = K.tech * (massBox + massSpar);

  /* jump take-off: one pass, as the theory describes ("added to Wspar, and the
     primary structure ... weights are recalculated") */
  const A = Math.PI * o.R * o.R;
  const Tg = K.nJump * o.WSD_kg * G0 / Math.max(1, o.nRotors);
  const Tct = K.ctSigmaJump * RHO_SL * o.sigma * A * K.vTipJump ** 2;
  const Tcap = Math.max(Tg, Tct);
  const MU = Tcap * lw * (0.75 * (1 - ftip) - 0.375 * (lw / b) * (wing0 / o.WSD_kg));
  const Mtb = 2 * EIBtb * K.strainU / t;
  const Msp = 2 * K.Cm * EIsp * K.strainU / t;
  const dM = Math.max(0, MU - Mtb - Msp);
  const dA = 2 * dM / (K.strainU * K.E * t);
  const massJump = K.Cj * dA * K.density * b / K.effSpar;
  const mass = K.tech * (massBox + massSpar + massJump);

  return {
    mass, massBox: K.tech * massBox, massSpar: K.tech * massSpar, massJump: K.tech * massJump,
    span: b, chord: c, depth: t, area: b * c, wAttach, lw, rPylon, Omega,
    Tcap, TcapBranch: Tct >= Tg ? "thrust capability C_T/sigma" : "n_jump x weight",
    TcapG: Tg, TcapCT: Tct, ftip, MU, Mtb, Msp,
    boxArea: Atb, sparArea: Asp, jumpSparArea: dA, GJ,
    formFactors: { ...ff, FTused: FT, FTfloored: ff.radicand < 0 && o.FT == null },
    governing: massJump > massBox + massSpar ? "jump take-off bending" : "torsion stiffness (0.8/rev)",
  };
}

/** The support's span, hub to hub, where the drawing puts the hubs
    (geometry.js: ring = max(ringRadiusFor(2, R, 0.85 D spacing), fuselage
    diameter)). On every NASA side-by-side that is 0.85 D. A rotor too small
    to clear the fuselage at 0.85 D is drawn one fuselage diameter out, and
    the support has to reach it: the arm the tool draws is the arm it weighs. */
export function sbsSupportSpan(D, fusDiam, K = SBS_SUPPORT) {
  const R = Math.max(0.2, Number(D) || 3) / 2;
  const margin = K.spanOverD ?? hubSpacingFor("sideBySide", 2);
  return 2 * Math.max(ringRadiusFor(2, R, { margin }), Number(fusDiam) || 1.65);
}

/**
 * The side-by-side's rotor support from this tool's sizing.
 * @param p  engine inputs (propDiam, solidity, fusDiam, configType). The
 *           engine hands the weights an equivalent fusDiam for a body with a
 *           height set, and the drawn width as fusWidthM; the hubs are drawn
 *           and the support attaches on the width, so that is what it uses.
 * @param g  { MTOW, nRotors, tipKg } - tipKg: rotors + motors + drive + nacelles, both sides
 */
export function sbsRotorSupport(p, g, K = SBS_SUPPORT) {
  const D = Math.max(0.2, Number(p.propDiam) || 3);
  const R = D / 2;
  const fusW = Number(p.fusWidthM ?? p.fusDiam) || 1.65;
  const span = sbsSupportSpan(D, fusW, K);
  const chord = span / K.aspectRatio;
  const fusWidth = Math.max(0.3, Math.min(fusW, span));
  const w = tiltrotorWingWeight({
    WSD_kg: Math.max(1, g.MTOW ?? 0), nRotors: Math.max(1, g.nRotors ?? 2), R,
    sigma: p.solidity ?? 0.10, Wtip_kg: Math.max(0, g.tipKg ?? 0),
    span, chord, fusWidth }, K);
  const sens = tiltrotorWingWeight({
    WSD_kg: Math.max(1, g.MTOW ?? 0), nRotors: Math.max(1, g.nRotors ?? 2), R,
    sigma: p.solidity ?? 0.10, Wtip_kg: Math.max(0, g.tipKg ?? 0),
    span, chord, fusWidth, FT: 1.6384 }, K);
  return {
    ...w,
    kind: "faired wing (NDARC tiltrotor wing model, NASA deck inputs)",
    nBooms: 2, armM: span / 2,
    /* What the drawing and the older consumers read: a member as deep as the
       section, with its chord alongside. */
    radiusM: w.depth / 2, chordM: chord, thickM: w.depth, spanM: span,
    tipKg: g.tipKg ?? 0,
    dragAreaM2: K.CD * w.area, verticalDragAreaM2: K.CDV * w.area,
    massIfFTdefault: sens.mass,
    note: `faired support ${span.toFixed(2)} m span, ${chord.toFixed(3)} m chord, `
        + `${(w.depth * 1000).toFixed(0)} mm deep; ${w.governing} governs`,
  };
}

/** The support's cruise drag area, m^2: NASA's CD 0.05 on its planform
    (S3317 Table 8; deck "CD=0.05"). Reported in the drag breakdown only. */
export function sbsSupportDragArea(D, fusDiam, K = SBS_SUPPORT) {
  const span = sbsSupportSpan(D, fusDiam, K);
  return K.CD * span * span / K.aspectRatio;
}

/** Where the support applies: NASA's side-by-side, two rotors at the tips of
    one cross-bar. The model is defined for nothing else (its span is the
    two-rotor hub spacing and its tip mass is two rotors' worth), so a
    side-by-side given another rotor count keeps the tube sizing of booms.js. */
export function sbsSupportApplies(key, nRotors) {
  return key === "sideBySide" && Number(nRotors) === 2;
}
