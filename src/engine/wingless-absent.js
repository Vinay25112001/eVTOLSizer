/* THE OUTPUTS A WINGLESS AIRCRAFT DOES NOT HAVE (F-R14, CHG-052).

   runSizing cleans a multicopter's or a side-by-side's result with sanitiseWingless (engine.js). It used to turn EVERY
   non-finite number into null, "this aircraft has no such quantity". That is right for the quantities below: each is
   measured against a wing or an empennage (a MAC, a wing area, a tail), and with none of those it comes out NaN or
   Infinity. It was wrong for everything else. With a cell specific energy of 0 the battery mass is Infinity and the pack
   energy NaN; a winged aircraft's result says so, while a wingless one came back with battery mass, pack energy and
   mass-balance gap null, as if it carried no battery. The CG on the fraction weight model was NaN on every wingless design
   for the same reason, unseen (N-164, CHG-051).

   The list is measured, not guessed:
   - on 2,053 converged wingless runs the sanitiser nulled exactly these 59 paths and nothing else. The runs are the
     multicopter and the side-by-side, plain and as the app sets them, under 18 single-input variations, 400 random
     designs across the Monte Carlo ranges on both weight models, and eleven option switches;
   - every one of them is a finite number on every winged layout (hybrid, lift and cruise, tiltrotor, hybrid pusher),
     with the wing positioned and not;
   - on 16 failing runs (cell specific energy 0 or negative, system efficiency 0, range NaN) the sanitiser also nulled
     131 others. Those are failures, and they now stay as they are, NaN or Infinity, exactly as on a winged aircraft.

   A path is the key, or parent.key inside the objects the sanitiser walks into (selAF, drv, cgStations). */
export const WINGLESS_ABSENT = new Set([
  // wing planform, aerofoil and position
  "MAC", "Xac", "sweep", "Re_", "selAF.CDmin", "selAF.Cd_op", "xACwing", "cgStations.wing", "drv.xCGwing",
  // longitudinal stability: the neutral point and the static margin are in fractions of MAC
  "xNP", "SM", "drv.dxNPfus",
  // zero-lift drag coefficients referred to the wing area
  "drv.Cfw", "drv.CD0w", "drv.CD0f", "drv.CD0h", "drv.CD0v", "drv.CD0n",
  // empennage: tail arms, required and effective areas and their ratios
  "drv.lh", "lv", "tailWingRatio", "Sh_req", "Sv_req", "Sh_eff", "Sv_eff", "pitch_ratio", "yaw_ratio",
  "tailWeightConventional",
  // fin, stabiliser and ventral fin
  "finArea", "finSpan", "finRootChord", "finTipChord", "finMAC", "finSweep",
  "stabArea", "stabSpan", "stabRootChord", "stabTipChord", "stabMAC", "stabSweep",
  "ventralArea", "ventralSpan", "ventralRootChord", "ventralTipChord",
  // V-tail and ruddervators
  "vtGamma_opt", "Svt_total", "Svt_panel", "bvt_panel", "Cr_vt", "Ct_vt", "MAC_vt", "sweep_vt", "Srv", "Wvt_total",
  "CD0vt", "SM_vt", "delta_rv_deg", "delta_yaw_rv_deg", "ruddervator_combined_auth",
]);
