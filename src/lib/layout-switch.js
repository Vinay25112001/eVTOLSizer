/* THE LAYOUT SWITCH (CHG-140, N-232): what choosing a layout does to a
   design, in one place. It lived inline in App.jsx's configType <select>, and
   some two dozen gates replayed it by copying it, so each copy pinned its
   faults with it.

   TWO FAULTS ARE FIXED HERE. The rotor was solved BEFORE the new layout's
   defaults were applied, so it was sized with the previous layout's cruise
   speed, L/D, hover efficiency, tip speed, fuselage and empty-weight
   fraction: an aircraft that is not the one flown. And it was sized with the
   bare runSizing, without the reserve distance engineInputs adds, so for a
   shorter mission than the one the screen sizes. The design missed its own
   target disk loading by an amount that depended on where the designer came
   from: the multicopter flew 3.77 to 3.98 lb/ft^2 against its 3.00, the
   side-by-side 4.26 to 4.34 against 3.50, and from the side-by-side the
   lift+cruise, hybrid and hybrid-pusher flew 706 to 791 lb/ft^2 on rotors
   under a metre. Now the defaults are applied first and the rotor is
   solved on the design that will be sized, through the same engineInputs,
   so every path lands on the layout's own disk loading. (The tiltrotor
   from the side-by-side did not close either way: that was the solve's
   seed search, F-140 in AUDIT/FINDINGS.md, fixed in configuration.js.)

   A value the last layout's defaults set stayed on a layout that sets none
   (N-235): from the multicopter, the side-by-side and the hybrid kept the
   egg's 5.87 m fuselage, so the side-by-side came out 1,705 kg against
   1,783 from the default, and from the lift+cruise a hybrid kept NASA's
   0.585 empty-weight fraction. The same layout was a different aircraft by
   the path. Such a value now returns to the base design's.

   The App keeps what is the App's: the notice when the solve does not close.
   */
import { CONFIG_DEFAULTS, solveRotorDiameter, rotorDiameterFor, oeiThrustMarginFor } from "../engine/configuration.js";
import { engineInputs } from "./designfile.js";
import { DEFAULT_PARAMS } from "./defaults.js";

/** The design after choosing `key`, before its rotor is solved: the new
    layout's own defining parameters over the user's other inputs. */
export function layoutDefaults(q, key) {
  const dflt = CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  delete next.winglets;   // the new layout's own wing tips (CHG-137)
  if (!dflt) return next;
  next.nPropHover = dflt.nRotors;
  /* What the last layout's defaults set and this one's do not goes back to
     the base design's value (N-235). A value that is no longer the last
     layout's default is the designer's, and stays. */
  const prev = CONFIG_DEFAULTS[q.configType];
  if (prev && q.configType !== key) {
    const w = Number(q.fusDiam) || 1.65;
    const was = {
      fusLen: prev.fusFineness && isFinite(prev.fusFineness) ? +(prev.fusFineness * w).toFixed(2) : undefined,
      ewf: prev.ewf,
      wingLoadingNm2: prev.wingLoadingNm2,
    };
    for (const f of Object.keys(was))
      if (was[f] != null && Number(q[f]) === was[f] && DEFAULT_PARAMS[f] != null) next[f] = DEFAULT_PARAMS[f];
  }
  /* Cruise speed is a property of the LAYOUT, not a global.
     NASA fly their rotor-borne concepts at 98 kt and warn that
     above ~90 kt "blade stall encompasses most of the rotor";
     carrying a winged 130 kt into a multicopter asks the loop
     to close a design that cannot fly. */
  if(dflt.vCruise_ms&&isFinite(dflt.vCruise_ms)) next.vCruise=dflt.vCruise_ms;
  /* Effective L/D is published per layout (NASA Table 12
     L/De: quad 5.80, side-by-side 7.20, lift+cruise 8.50).
     Carrying a clean-wing 14 into a multicopter made the
     "AR vs LD compatible" check fail a design for producing
     a perfectly normal rotorcraft L/D. */
  if(dflt.LD_target&&isFinite(dflt.LD_target)) next.LD=dflt.LD_target;
  /* Hover figure of merit and tip speed are published PER
     VEHICLE in Table 12 (FM 0.680-0.740, tip 550-585 ft/s).
     FM is not a technology constant — a large slow rotor
     hovers at a different efficiency from eight small stiff
     ones, and NASA's own three vehicles span that range. */
  if(dflt.etaHov&&isFinite(dflt.etaHov)) next.etaHov=dflt.etaHov;
  if(dflt.tipSpeed_ms&&isFinite(dflt.tipSpeed_ms)) next.tipSpeed=dflt.tipSpeed_ms;
  /* FUSELAGE SHAPE IS A PROPERTY OF THE LAYOUT TOO. Every
     configuration used one universal 7.2 x 1.65 m body -
     fineness 4.4, a fixed-wing tube - so the multicopter
     drew as an aeroplane with spars through it. Yang et al.
     (Aerospace 2024 11:200) Table 4 measures eight real UAM
     multicopters at fineness 1.38-3.56, mean 2.26; 4.4 is
     outside that range entirely. The RATIO transfers, the
     absolute length does not, so the width keeps carrying
     the cabin and the length follows from it. */
  if(dflt.fusFineness&&isFinite(dflt.fusFineness)){
    const w=Number(next.fusDiam)||Number(q.fusDiam)||1.65;
    next.fusLen=+(dflt.fusFineness*w).toFixed(2);
  }
  /* A capsule body is taller than it is wide, and the area
     terms need sqrt(W*H) rather than the width alone. Absent
     on every other layout, which leaves them circular. */
  /* Empty-weight fraction per layout, where NASA publishes an
     all-electric anchor (Quad-E, SbS-E, L+C-E). Tiltrotor, hybrid
     and hybrid-pusher have none and keep the slider's value, unless that
     is only the last layout's default (above). */
  if(dflt.ewf&&isFinite(dflt.ewf)) next.ewf=dflt.ewf;
  if(dflt.fusHeightRatio&&isFinite(dflt.fusHeightRatio)){
    const w=Number(next.fusDiam)||Number(q.fusDiam)||1.65;
    next.fusHeight=+(dflt.fusHeightRatio*w).toFixed(2);
  } else {
    next.fusHeight=undefined;
  }
  /* Wing loading is set PER LAYOUT — estimates for Joby 1524,
     Archer 1371. The old universal 1450 was their midpoint,
     a number describing neither. */
  if(dflt.wingLoadingNm2&&isFinite(dflt.wingLoadingNm2))
    next.wingLoadingNm2=dflt.wingLoadingNm2;
  /* Installed thrust margin follows the ROTOR COUNT by
     arithmetic: hovering on N-1 of N independent rotors needs
     T/W >= N/(N-1). Cross-shafted layouts are exempt. This is
     the quantitative case for distributed propulsion — 12
     rotors need 9% margin, 4 need 33%. */
  /* N/(N-1) is a FLOOR, not the design value — a real
     aircraft carries margin for gusts, hot-and-high and
     control authority on top of bare one-rotor-out hover.
     So the installed margin is the GREATER of the design
     margin and the OEI floor. For 12 rotors the floor (1.09)
     is below the design margin and 1.30 stands; for 4 rotors
     the floor (1.33) binds and raises it. */
  /* 1.30 THRUST = a 1.482 POWER factor, which sits inside
     NASA's published 1.3-1.8 band (corpus S3270) — so this
     value IS sourced, once the currencies are converted; the
     registry's old "not yet reconciled" note was comparing a
     thrust ratio against Table 4's POWER ratios.
     Deriving the whole thing per configuration from N/(N-1)
     was tried and REFUTED: it took NASA's published weight
     statements from 13 of 21 metrics within +/-5% down to 6.
     twRatioFor() is kept as a comparator, not a default. */
  const oeiTW=oeiThrustMarginFor(key,dflt.nRotors);
  next.twRatio=Math.max(1.30,oeiTW??1.30);
  return next;
}

/** Choose layout `key` for design `q`: its defaults, then its rotor solved on
    that design. `seedMTOW` is where the solve starts (the app passes the mass
    on screen); `customAirfoil`, when given, is the section the app sizes with.
    Returns { next, solved }, solved being solveRotorDiameter's report, or
    null for a key with no defaults. */
export function switchLayout(q, key, runSizingFn, opts = {}) {
  const next = layoutDefaults(q, key), dflt = CONFIG_DEFAULTS[key];
  if (!dflt) return { next, solved: null };
  /* SOLVE the rotor diameter with MTOW rather than evaluating it
     once at whatever mass happens to be on screen. Diameter and
     MTOW are mutually dependent: sizing the rotor at a stale mass
     left the design flying a disk loading up to 35% off the target
     its own configuration defaults specify. */
  /* ON THE DESIGN THAT WILL BE SIZED (N-232), through the transform the
     screen sizes with, so the solved rotor is the rotor of the aircraft flown. */
  /* The pasted section under its own name, as every sizing call in src/ passes
     it (chart-markers): the caller's when given, else the design's own. */
  const size = (p) => {
    const customAirfoil = opts.customAirfoil === undefined ? p.customAirfoil ?? null : opts.customAirfoil;
    return runSizingFn(engineInputs(p, customAirfoil));
  };
  const seed = Number(opts.seedMTOW) || q.payload * 8;
  const solved = solveRotorDiameter(key, next, size, { seedMTOW: seed });
  /* A design that does not close keeps the rotor its layout's disk loading
     gives at the seed mass, not the last diameter the search tried: F-140
     counts the sub-metre rotor written under "does not close" as part of
     the fault, and a search both ways can as well end on a large one. A
     stalled solve keeps where it stopped, which the App's notice quotes. */
  const kept = solved && (solved.converged === true || solved.status === "stalled");
  const D = kept ? solved.propDiam : rotorDiameterFor(key, seed, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
  /* THE SOLVE REPORTS WHETHER IT CLOSED, SO SAY SO. This
     returned `converged` from the day it was written, and
     every caller read `.propDiam` and dropped the rest - so
     a diameter that never settled was written into the
     design and went on to drive disk loading, hover power,
     battery mass and MTOW with nothing on screen to say it
     was provisional.

     The solve now iterates on an unrounded diameter and
     closes on every sampled design, so this is rare rather
     than routine. The two outcomes that remain are not the
     same and are not shown the same: "stalled" means it ran
     its iterations and is still moving, which is a design
     the tool cannot pin down; "inner-diverged" means the
     SIZING loop underneath never closed, so there is no mass
     to size a rotor against and the number is meaningless
     rather than imprecise. */
  /* The diameter is re-derived HERE, from the disk loading
     and the current weight, which is what stops it drifting.
     Doing the same thing INSIDE the sizing loop diverges the
     multicopter — see the note on rotorSizing above. */
  return { next, solved };
}
