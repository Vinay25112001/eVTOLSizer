/* =====================================================================
   PUBLISHED NOISE LIMITS FOR VTOL AIRCRAFT, AND WHAT THEY ARE LIMITS OF
   =====================================================================
   The app said "EASA UAM limit: 65 dBA", "75 dBA FAA operational limit" and
   "FAA advisory target". Neither authority publishes such a number.

   EASA, Environmental Protection Technical Specifications applicable to
   VTOL-capable aircraft powered by non-tilting rotors, Issue 1, 12 December
   2023, Subpart D. The limits are effective perceived noise levels, EPNdB,
   at the maximum certificated take-off mass M:

     take-off    106 at 80 000 kg and over, falling to 86
     overflight  104                                  84
     approach    109                                  89

   along 87.0314 (85.0314, 90.0314) + 9.9673 log10 M, M in tonnes, from
   0.788 t to 80.0 t. For the hover procedure there is no maximum level: an
   A-weighted level at nine ground points under a hover at 25 m is measured
   and reported. The specifications are not mandatory. EASA published separate
   ones for tilting rotors on 16 July 2024; they are not read here. NPA 2025-03
   (22 August 2025) proposes these limits for both, and again none for hover.

   FAA AC 21.17-4, "Noise Regulations": for each application the FAA
   determines whether part 36 is appropriate, and where it is not, prescribes
   the requirements for that aircraft. The AC states no level.

   THIS ENGINE COMPUTES NONE OF THESE. It estimates an A-weighted hover level
   at a distance. An effective perceived noise level needs the time history of
   a take-off, an overflight and an approach. The limits are shown beside the
   estimate and never compared with it.
   ===================================================================== */

/** dB per decade of mass, and the two ends of the slope in tonnes. */
export const EPTS_SLOPE = 9.9673;
export const EPTS_MASS_T = { low: 0.788, high: 80.0 };
export const EPTS_LIMITS = [
  { key: "takeoff",    name: "Take-off",   floor: 86, at1t: 87.0314, top: 106 },
  { key: "overflight", name: "Overflight", floor: 84, at1t: 85.0314, top: 104 },
  { key: "approach",   name: "Approach",   floor: 89, at1t: 90.0314, top: 109 },
];
export const EPTS_SOURCE = "EASA EPTS for VTOL-capable aircraft powered by non-tilting rotors, Issue 1 (12 December 2023), Subpart D";
/** Height of the hover procedure, m. */
export const EPTS_HOVER_HEIGHT_M = 25;

/** The three limits at a take-off mass, EPNdB; null without a mass. */
export function eptsLimits(mtowKg) {
  const M = Number(mtowKg) / 1000;
  if (!(M > 0)) return null;
  return EPTS_LIMITS.map((l) => ({
    key: l.key, name: l.name,
    epndB: M <= EPTS_MASS_T.low ? l.floor
         : M >= EPTS_MASS_T.high ? l.top
         : l.at1t + EPTS_SLOPE * Math.log10(M),
  }));
}

/** "Take-off 92.7, overflight 90.7, approach 95.7 EPNdB", or a dash. */
export function eptsText(mtowKg) {
  const L = eptsLimits(mtowKg);
  return L ? L.map((l, i) => `${i ? l.name.toLowerCase() : l.name} ${l.epndB.toFixed(1)}`).join(", ") + " EPNdB" : "—";
}

/** What the specifications above cover, for a layout. */
export function eptsScope(rotorsTilt) {
  return rotorsTilt
    ? "Issue 1 covers non-tilting rotors and this layout tilts some. The specifications for tilting rotors (16 July 2024) are not read here; NPA 2025-03 (22 August 2025) proposes these same limits for both."
    : EPTS_SOURCE + ". Not mandatory.";
}

/** What every display of the hover estimate says beside it. */
export const HOVER_LIMIT_TEXT = "Neither EASA nor the FAA publishes an A-weighted limit for hover.";
