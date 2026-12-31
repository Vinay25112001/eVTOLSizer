/* =====================================================================
   SKID LANDING GEAR, SIZED (CHG-138) - the multicopter stands on two skids.

   The user's reference pictures give the multicopter skid gear, and a VTOL
   aircraft that never rolls on the ground has no use for wheels: Volocopter
   builds VoloCity on "fixed skids" for weight and maintenance (IEEE
   Spectrum, "Meet the VoloCity"). Every number below comes from a published
   source or is labelled as a layout choice.

   -- MASS: NDARC's skid equation (AFDD82) -----------------------------
   NDARC Theory 2025, sec. 29-5 (p.273 of the manual), alighting gear:
       w_LG [lb] = 0.6980 W_MTO^0.5120 n_zL^0.4205 f_form
   "Based on 7 aircraft, the average error of the parametric equation for
   skid gear is 2.4%, including a form factor f_form = 1.11 for tall gear
   (as on OH-6A or AS-350 helicopters)". Crashworthiness w_LGcw =
   f_LGcw (W_LG + W_LGret), "typically ... f_LGcw = 0.14"; a skid does not
   retract, so W_LGret = 0. n_zL is "design load factor for landing gear"
   (Table 29-8). This tool's n is the gear limit load factor that
   landinggear.js uses for the wheeled gear (its energy balance writes the
   gear force as n m g), so both gears are sized to the same number.

   -- THE DROP: the same CS 27.725 energy balance as the wheels ----------
   landinggear.js balances 1/2 m v^2 + (1-L) m g s = n m g eta s. A skid has
   no oleo and no tyre: the cross tubes bend, and a bending leg is the
   module's own "steel spring / cantilever leg", eta = 0.50 (Currey; Raymer
   ch.11). So the skid deflection the drop needs is
       s = h / (n eta - (1-L)),   reserve: s x (1.5 h)/h  (CS 27.727)
   and the belly is set high enough that the reserve deflection cannot
   bring the cross tubes onto the ground.

   -- THE TUBES: aluminium, sized to yield at the limit load -------------
   Skid cross tubes take the landing by bending PLASTICALLY at the
   attachments (US patents 5,860,621 and 4,645,143; Jackson & Fuchs,
   NASA TM-2007-214901: an aluminium tube gear took a 13 in drop at 4.7 g
   with 4.4 in permanent spread and did not collapse at 18.6 in), and
   14 CFR 27.501(a)(2) lets spring members yield at limit load. Carbon fibre
   cannot do this, so the tubes are 7075-T73 aluminium, the alloy NASA's
   quadrotor crash model uses (Putnam & Littell, VFS 75th Forum 2019, p.3):
   F_ty = 58.0 ksi minimum, extruded tube, wall 0.062-0.249 in (Aluminum
   Association, Aluminum Standards and Data 2009, Table 12.1). The limit
   moment at the attachment is carried by the fully plastic section:
       M = R a,  R = n W / 4 (two tubes straddling the CG, two ends each),
       M <= F_ty Z,  Z = (D^3 - d^3) / 6,  d = D (1 - 2/(D/t))
   D/t = 20 is a LAYOUT CHOICE: no open source gives it (the AISC
   compactness limit was the intended one, but its server refuses scripted
   downloads). D moves only as (D/t)^(1/3): 15 gives -9 %, 30 gives +14 %.

   -- WHERE THE TUBES GO: NASA's tested skid gear, TN D-1363 -------------
   Sweet & Jenkins, NASA TN D-1363 (1962), Fig. 8(a): the tubular skids of a
   1/5-scale four-place light helicopter (2,000-2,600 lb, p.11), "1/2"
   diameter tubing" at model scale. Measured off the figure at full scale:
   cross-tube spacing 1.52 m; the skid runs 0.91 spacings ahead of the front
   tube and 0.065 behind the aft one; the tube leaves the body at 0.27 of
   the skid's distance from the centreline. The spacing is scaled to this
   aircraft by geometric similarity, length ~ W^(1/3), from the 2,300 lb
   middle of NASA's band. The track is gearlayout.js's floor (skid just
   outside the body side), and no turnover angle is asserted, as there.

   -- DRAG: circular cylinders, checked against the same NASA gear -------
   Each tube across the flow is a cylinder, cd = 1.2 (NACA TN 3038, Delany &
   Sorensen: subcritical, Re 1.3e4-2.5e5); the skids along the flow carry
   turbulent skin friction. TN D-1363 measured 3.5 ft^2 (0.325 m^2) for its
   tubular skids at full scale; validation/skid-gear.mjs rebuilds that gear
   with this function. Above Re 2.5e5 the drag crisis is NOT modelled and
   cd is held at 1.2.
   ===================================================================== */

import { G0 } from "./constants.js";
import { GEAR_CONSTANTS } from "./landinggear.js";

const KG_PER_LB = 0.45359237;

/** The labels geometry.js gives the skid members. The views colour, group
    and finish them as gear struts by this one pattern. */
export const SKID_MEMBER = /^(Front|Aft) cross tube$|^(Front|Aft) skid leg [12]$|^Skid [12]$/;

export const SKID_CONSTANTS = {
  afddCoef:     0.6980,  // [SRC] NDARC 2025 sec 29-5, skid parametric equation
  afddExpW:     0.5120,  // [SRC] same
  afddExpN:     0.4205,  // [SRC] same
  fForm:        1.0,     // [SRC] NDARC: 1.11 for tall gear (OH-6A, AS-350), 1.0 otherwise
  crashFrac:    0.14,    // [SRC] NDARC f_LGcw, "typically 0.14"
  FtyPa:        400e6,   // [SRC] 58.0 ksi, 7075-T73 extruded tube (Aluminum Association Table 12.1)
  rhoKgM3:      2800,    // [LAY] 7075 handbook density 0.101 lb/in^3; enters only the tube-mass check
  DoverT:       20,      // [LAY] diameter over wall thickness - see the header
  cdCylinder:   1.2,     // [SRC] NACA TN 3038, subcritical circular cylinder
  refMassKg:    1043,    // [SRC] TN D-1363 p.11, 2,000-2,600 lb; the middle, 2,300 lb
  refSpacingM:  1.52,    // [SRC] TN D-1363 Fig. 8(a), measured, full scale
  attachFrac:   0.27,    // [SRC] TN D-1363 Fig. 8(a), tube exit / skid distance from centreline
  fwdOverhang:  0.91,    // [SRC] TN D-1363 Fig. 8(a), skid ahead of the front tube, in spacings
  aftOverhang:  0.065,   // [SRC] TN D-1363 Fig. 8(a), skid behind the aft tube, in spacings
  noseLimitFL:  0.0824,  // [SRC] RAVEN nose gear station (gearlayout.js): the skid ends no further forward
};

/** Does this aircraft stand on skids? A designer's p.landingGear ("skids" or
    "wheels") decides; otherwise the layout's own capability. Only a wingless
    layout can: a winged one's gear drag is Raymer's wing-referenced
    coefficient (drag.js), which has no skid entry to convert. */
export function skidsOn(p, cap) {
  if (cap?.hasWing !== false) return false;
  if (p?.landingGear === "skids") return true;
  if (p?.landingGear === "wheels") return false;
  return cap?.skids === true;
}

/** The skid gear's mass and the deflection its drop needs. Same shape as
    landingGear()'s result where the two mean the same thing; the tyre fields
    are null because a skid has none. */
export function skidGear(p, g, K = SKID_CONSTANTS, KG = GEAR_CONSTANTS) {
  const L = Math.min(KG.rotorLiftFrac, p.rotorLiftAtTouchdown ?? KG.rotorLiftFrac);
  const n = p.nGearLimit ?? KG.nGearLimit;
  const vSink = p.sinkSpeedMS ?? KG.sinkSpeedMS;
  const hFromV = (vSink * vSink) / (2 * G0);
  const hLimit = p.dropHeightM ?? Math.max(KG.dropHeightMinM, hFromV);
  const hReserve = hLimit * KG.reserveHeightMult;
  const eta = KG.etaSpring;
  const deflection = hLimit / Math.max(0.1, n * eta - (1 - L));
  const deflectionReserve = deflection * (hReserve / hLimit);

  const Wlb = g.MTOW / KG_PER_LB;
  const basic = K.afddCoef * Math.pow(Wlb, K.afddExpW) * Math.pow(n, K.afddExpN) * K.fForm * KG_PER_LB;
  const crash = K.crashFrac * basic;
  const mass = basic + crash;
  return {
    kind: "skids",
    mass, basicMass: basic, crashMass: crash,
    strutMass: mass, tyreMass: 0, wheelMass: 0,
    shockType: "skid", etaStrut: eta, rotorLiftFrac: L, nGearLimit: n,
    dropHeightM: hLimit, reserveHeightM: hReserve,
    sinkSpeedMS: vSink, dropHeightFloorGoverns: hFromV <= KG.dropHeightMinM,
    vLimitMs: Math.sqrt(2 * G0 * hLimit), vReserveMs: Math.sqrt(2 * G0 * hReserve),
    strokeM: deflection, strokeReserveM: deflectionReserve, strokeFittedM: deflectionReserve,
    bottomsOut: false, tyreStrokeM: 0,
    nMainWheels: 0, nNoseWheels: 0, tyreMain: null, tyreNose: null,
    massFracMTOW: mass / g.MTOW,
    basis: "NDARC 2025 sec 29-5 skid equation (AFDD82, 7 aircraft, 2.4 %) with "
         + "crashworthiness 0.14; CS 27.725 / 27.727 drop with a cantilever leg "
         + "(eta 0.50) for the deflection",
  };
}

/** Turbulent flat-plate skin friction, Raymer eq. 12.27 (no compressibility:
    a skid flies at M < 0.2). */
function cfTurbulent(Re) {
  return 0.455 / Math.pow(Math.log10(Math.max(1e4, Re)), 2.58);
}

/** Drag area of a tubular skid gear: tubes across the flow as cylinders,
    skids along it as skin friction. Lengths in m, D in m. */
export function skidDragArea({ D, crossSpan, nCross = 2, legLength, nLegs = 4, skidLength, nSkids = 2,
  rho = 1.225, V = 50, mu = 1.81e-5 }, K = SKID_CONSTANTS) {
  const across = K.cdCylinder * D * (nCross * crossSpan + nLegs * legLength);
  const ReSkid = rho * V * skidLength / mu;
  const along = nSkids * cfTurbulent(ReSkid) * Math.PI * D * skidLength;
  const ReD = rho * V * D / mu;
  return { dragArea: across + along, across, along, ReD, subcritical: ReD <= 2.5e5 };
}

/** Where the tubes go and how thick they are. Pure: the sizing and the
    drawing call it with the same numbers and get the same gear. */
export function skidLayout({ gear, MTOW, fL, fD, xCG, zLowest, bellyAt, rho, V, mu }, K = SKID_CONSTANTS) {
  if (!gear || gear.kind !== "skids" || !(fL > 0) || !(fD > 0) || !(MTOW > 0))
    return { applicable: false, note: "needs a sized skid gear and a fuselage" };
  const n = gear.nGearLimit;
  const R = n * MTOW * G0 / 4;           // per tube end
  /* The track sits just outside the body (gearlayout.js's floor), which
     depends on the tube's own diameter; three passes settle it. */
  let D = 0.08, ySkid = 0, yAttach = 0, arm = 0, M = 0;
  for (let i = 0; i < 4; i++) {
    ySkid = fD / 2 + D / 2;
    yAttach = K.attachFrac * ySkid;
    arm = ySkid - yAttach;
    M = R * arm;
    const Z = M / K.FtyPa;
    D = Math.cbrt(6 * Z / (1 - Math.pow(1 - 2 / K.DoverT, 3)));
  }
  const t = D / K.DoverT;

  /* Stations: the tubes straddle the CG, so each carries half the weight;
     the spacing is NASA's, scaled by W^(1/3); both stay on the body. */
  const scale = Math.cbrt(MTOW / K.refMassKg);
  const xLo = K.noseLimitFL * fL, xHi = fL * (1 - K.noseLimitFL);
  const half = Math.max(0.05, Math.min(K.refSpacingM * scale / 2, xCG - xLo, xHi - xCG));
  const xFront = xCG - half, xAft = xCG + half, spacing = 2 * half;
  const xSkidFront = Math.max(xLo, xFront - K.fwdOverhang * spacing);
  const xSkidAft = Math.min(fL, xAft + K.aftOverhang * spacing);
  const skidLength = xSkidAft - xSkidFront;

  /* Heights: each cross tube runs along the body's own underside at its
     station (bellyAt, the drawn loft; -fD/2 without one); the ground is far
     enough below the lower tube that the reserve-drop deflection cannot put
     the tubes, or anything lower, on it. The skid is straight, so the leg
     under the higher tube is the longer one. */
  const belly = (x) => { const z = typeof bellyAt === "function" ? Number(bellyAt(x)) : NaN;
    return Number.isFinite(z) ? z : -fD / 2; };
  const zBellyFront = belly(xFront), zBellyAft = belly(xAft);
  const zTubeFront = zBellyFront - D / 2, zTubeAft = zBellyAft - D / 2;
  const zLow = Math.min(zTubeFront - D / 2, zTubeAft - D / 2, Number.isFinite(zLowest) ? zLowest : Infinity);
  const zGround = zLow - gear.strokeReserveM;
  const zSkid = zGround + D / 2;
  const legFront = zTubeFront - zSkid, legAft = zTubeAft - zSkid;
  const legLength = (legFront + legAft) / 2;     // mean of the four legs

  const crossSpan = 2 * ySkid;
  const drag = skidDragArea({ D, crossSpan, legLength, skidLength, rho, V, mu }, K);
  const tubeLength = 2 * crossSpan + 4 * legLength + 2 * skidLength;
  const tubeMassKg = tubeLength * Math.PI * (D * D - (D - 2 * t) * (D - 2 * t)) / 4 * K.rhoKgM3;

  return {
    applicable: true, kind: "skids",
    D, t, R, M, arm, ySkid, yAttach, yMain: ySkid,
    xFront, xAft, spacing, xSkidFront, xSkidAft, skidLength,
    zBellyFront, zBellyAft, zTubeFront, zTubeAft, zSkid, zGround, zAttach: Math.min(zBellyFront, zBellyAft),
    legFront, legAft, legLength, crossSpan,
    strokeM: gear.strokeReserveM,
    staticClearanceM: zLow - zGround,
    cgBetweenTubes: xFront < xCG && xCG < xAft,
    dragArea: drag.dragArea, dragAcross: drag.across, dragAlong: drag.along,
    ReD: drag.ReD, subcritical: drag.subcritical,
    tubeLength, tubeMassKg, tubeMassShare: tubeMassKg / Math.max(1e-9, gear.mass),
    xMassCentroidFrac: +(((xFront + xAft) / 2 * (2 * crossSpan + 4 * legLength)
      + (xSkidFront + xSkidAft) / 2 * 2 * skidLength) / tubeLength / fL).toFixed(4),
    nMainWheels: 0, nNoseWheels: 0, mainAftOfCG: null,
    basis: "skid stations from NASA TN D-1363 Fig. 8(a), scaled by W^(1/3); "
         + "tube from the fully plastic moment in 7075-T73 at the gear limit load; "
         + "track at gearlayout.js's floor (no turnover angle asserted)",
  };
}
