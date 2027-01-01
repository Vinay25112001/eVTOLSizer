/* =====================================================================
   TAIL SIZING FOR A ROTOR-BORNE AIRCRAFT
   =====================================================================
   THE PROBLEM. This tool sized every tail from the fixed-wing volume
   coefficients

       S_ht = C_h S_w MAC / l        S_vt = C_v S_w b_w / l

   which need a wing area, a mean chord and a span. A helicopter has none
   of them, so the side-by-side was given nTail = 0 and drew no tail at
   all — while NASA's side-by-side concept vehicle plainly has a tail boom
   and a tail in every one of its published views. The tool was not making
   a modelling choice; it had no method.

   THE METHOD IS PUBLISHED, AND IT IS NDARC'S. NASA/TP-20220000355,
   "NDARC NASA Design and Analysis of Rotorcraft Theory", Ch. 14
   *Empennage*, section 14-1 *Geometry*:

     "The tail volume can be referenced to rotor radius and disk area,
      V = S l/RA; to wing area and chord for horizontal tails,
      V = S l/S_w c_w; or to wing area and span for vertical tails,
      V = S l/S_w b_w. Here the tail length is l = |x_ht - x_cg| or
      l = |x_vt - x_cg| for horizontal tail or vertical tail."

   So the rotorcraft form is the FIRST one, and it is a definition rather
   than a correlation:

       S = V R A / l          A = pi R^2,  l = |x_tail - x_cg|

   ── V IS NASA'S OWN INPUT FOR THIS AIRCRAFT (CHG-141, N-225) ──────────
   NASA's NDARC deck for the side-by-side (sidebysideE6.list, "Side-by-
   Side Helicopter Horizontal Tail" / "Vertical Tail") sizes both surfaces
   this way, KIND_TailVol = 2, with

       horizontal  TailVol 0.025   AR 3.4   t/c 0.12   CD 0.015
       vertical    TailVol 0.020   AR 2.4   t/c 0.20   CD 0.020, sweep 10

   and places them at loc_tail XoL = 1.20 behind the rotors (XoL 0.00,
   the CG, in the same deck), in the deck's scaled geometry x/R. Those are
   the numbers NASA sized and weighed the aircraft with.

   WHY NOT THE DRAWING ANY MORE. This file used to carry V_h = 0.0586 and
   V_v = 0.0109, measured in pixels on AIAA 2018-3847 Fig. 4 with the arm
   1.864 R and the body 2.87 R. The figure is a render of NASA's OpenVSP
   model of the aircraft (sbs.vsp3: hub separation 0.85 D, the figure's
   636/750 px), and that model draws its rotors 21.6 ft across, R = 10.8 ft,
   where the sized SbS-E has R = 14.9 ft (4,900 lb at 3.5 lb/ft^2 on two
   rotors). Its tail and fuselage are the sized aircraft's: tail 17.78 ft
   behind the hubs = 1.19 R at 14.9 ft (the deck's 1.20), horizontal
   projection 13.5 ft^2 against the deck's 14.5 ft^2 at that radius. So
   every ratio taken against the drawn rotor was off by the drawing: V
   scales as R^-3, (14.9/10.8)^3 = 2.6, and the same pixels referenced to
   the sized rotor give V_h ~ 0.022, which is the deck's 0.025 within the
   pixel reading. The figure was never wrong; the radius it was scaled by
   was. Kept here as the corroboration, not the source.

   x_cg IS NOT ASSUMED. A helicopter in hover must carry its centre of
   gravity essentially under the rotor thrust vector or it cannot trim; on
   a side-by-side both rotors share one x station, so the CG lies at that
   station - and NASA's deck puts the rotors and the CG at the same XoL.

   ── SCOPE, DELIBERATELY NARROW ────────────────────────────────────────
   This applies to the side-by-side and to nothing else. NASA's quadrotor
   concept has NO tail — confirmed in both its three-view (AIAA 2018-3847
   Fig. 1) and the concept-vehicle renderings — so a multicopter correctly
   gets none, and giving one to every rotor-borne layout would be inventing
   aircraft rather than modelling them.
   ===================================================================== */

/** NDARC 14-1 rotor-referenced tail volumes: NASA's SbS deck inputs. */
export const ROTORCRAFT_TAIL_VOLUME = {
  sideBySide: {
    Vh: 0.025,       // NASA SbS NDARC deck, Tail 1 TailVol
    Vv: 0.020,       // NASA SbS NDARC deck, Tail 2 TailVol
    src: "NDARC Theory NASA/TP-20220000355 sec. 14-1 (V = S l/RA); "
       + "V from NASA's side-by-side NDARC deck sidebysideE6.list (KIND_TailVol = 2)",
    note: "corroborated by NASA's OpenVSP model at the sized R = 14.9 ft: "
        + "arm 17.78 ft = 1.19 R, horizontal projection 13.5 ft^2",
  },
};

/**
 * Tail areas for a rotor-borne layout, by NDARC's rotor-referenced volume.
 * @param configType  layout key
 * @param R           rotor radius, m
 * @param armM        tail arm |x_tail - x_cg|, m
 * @returns {Sh, Sv, Vh, Vv, src} in m^2, or null where the layout has no tail
 */
export function rotorcraftTailArea(configType, R, armM) {
  const V = ROTORCRAFT_TAIL_VOLUME[configType];
  const Rm = Number(R), l = Number(armM);
  if (!V || !isFinite(Rm) || !isFinite(l) || Rm <= 0 || l <= 0) return null;
  const A = Math.PI * Rm * Rm;  // @formula FORMULA-PROP-155
  return {
    Sh: (V.Vh * Rm * A) / l,
    Sv: (V.Vv * Rm * A) / l,
    Vh: V.Vh, Vv: V.Vv, R: Rm, arm: l, diskArea: A, src: V.src,
  };
}

/**
 * The tail arm, from the rotor station (the CG, by the hover trim
 * requirement above) to the tail: NASA's deck loc_tail XoL = 1.20, in rotor
 * radii, so it scales with the rotor - the boom exists to carry the tail
 * out behind the rotors - and NASA's OpenVSP model has 1.19 R at the sized
 * radius.
 */
export const SBS_TAIL_ARM_OVER_R = 1.20;
