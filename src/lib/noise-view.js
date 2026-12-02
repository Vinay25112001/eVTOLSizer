/* =====================================================================
   THE NOISE PAGES' NUMBERS (tab 11 and the report's D10)
   =====================================================================
   The tab and the report each worked parts of the noise model out again:
   the level against distance with a fixed 1.8 dB/km (the engine's rate
   follows the blade-passing frequency), the harmonics at 1 m under a label
   that said 150 m, a method list that left out the engine's ground term,
   absorption and rotor interaction, and "dBA per extra blade" of the
   opposite sign to what the engine returns for one more blade. Both also
   judged the level by 65 and 75 dBA under the names of EASA and the FAA;
   neither publishes a limit in this quantity (lib/noise-limits.js).

   Here is one statement of each, from the engine's outputs. Nothing on
   these pages is a verdict.
   ===================================================================== */

/** The distances the engine reports a level at, m. 1 m is its reference. */
export const MODEL_DISTANCES = [1, 25, 50, 100, 150, 300, 500];

/** The contour levels the engine reports a distance for, dBA. */
export const CONTOUR_LEVELS = [55, 65, 70, 75];

/** Ground term of engine/noise.js: added beyond this distance. */
export const GROUND_TERM = { beyond: 10, dB: 2.5 };

/** dB per km, engine/noise.js: 1.5 + 0.5 log10(f/100), f = 3.5 BPF, not below 1.5. */
export const absorptionPerKm = (SR) => 1.5 + 0.5 * Math.log10(Math.max((SR.BPF * 3.5) / 100, 1));

/** The engine's level at r metres from the source, from its level at 1 m. */
export const levelAt = (SR, r, ground = r > GROUND_TERM.beyond) =>
  SR.dBA_1m - 20 * Math.log10(r) - (absorptionPerKm(SR) / 1000) * r + (ground ? GROUND_TERM.dB : 0);

/** Level against distance. The ground term is a step, so 10 m is there twice. */
export function propagationCurve(SR) {
  const at = (r, g) => ({ r, dBA: +levelAt(SR, r, g).toFixed(1) });
  return [at(1), at(2), at(5), at(10, false), at(10, true), at(20), at(50), at(100), at(150), at(200), at(300), at(500)];
}

/** The levels the engine reports, at the distances it reports them. */
export const reportedLevels = (SR) => MODEL_DISTANCES.map((r) => ({ r, dBA: SR[`dBA_${r}m`] }));

export const contourDistances = (SR) => CONTOUR_LEVELS.map((dBA) => ({ dBA, r: SR[`dist_${dBA}dBA`] }));

/** The engine's harmonics are all rotors at 1 m. At 150 m they carry the whole
    level's difference: the engine has one absorption rate for every frequency. */
export const harmonicsAt150 = (SR) => (SR.bpfHarmonics ?? []).map((h) => ({
  harmonic: h.harmonic, freq: h.freq, dBA: +(h.SPL + SR.dBA_150m - SR.dBA_1m).toFixed(1),
}));

/** What the level at 1 m is the sum of. */
export function levelParts(SR) {
  const c = SR.noiseComponents;
  if (!c) return [];
  const one = (v) => `${v.toFixed(1)} dBA`;
  return [
    { name: "Tonal, 10 harmonics", shown: one(c.tonal) },
    { name: "Broadband, an offset from the tonal level", shown: one(c.broadband) },
    { name: "Vortex shedding", shown: one(c.vortex) },
    { name: "One rotor, energy sum", shown: one(c.singleRotor) },
    { name: "All rotors: +10 log₁₀ N and the interaction term", shown: `${SR.dBA_1m - c.singleRotor < 0 ? "−" : "+"}${Math.abs(SR.dBA_1m - c.singleRotor).toFixed(1)} dB` },
    { name: "Total, all rotors", shown: one(SR.dBA_1m) },
  ];
}

/* ── What is said beside the numbers ─────────────────────────────────── */

export const NOISE_STATUS = "These levels are not validated and are not for engineering decisions. The audit of this tool "
  + "(AUDIT/FINDINGS.md, F-87 and F-88) found that the vortex term is 18.6 to 22 dB below the method it is named after, "
  + "that the tonal term is not Gutin's equation, and that the data its constants were fitted to is not held.";

export const NOISE_LIMIT_TEXT = "Neither EASA's noise specifications for VTOL aircraft nor FAA AC 21.17-4 states a limit in "
  + "this quantity. The limits there are, in EPNdB, are on the Certification tab; this tool computes no EPNL.";

/* Joby Aviation, "Joby Confirms Revolutionary Low Noise Footprint Following
   NASA Testing", 10 May 2022. The abstract of NASA's own paper on that test
   (Pascioni et al., NTRS 20220006729) states no level. */
export const NOISE_MEASURED_TEXT = "The one measurement held here is an upper bound: Joby Aviation reported on 10 May 2022 that "
  + "NASA measured its aircraft below 65 dBA at 100 m from the flight path in take-off and landing. "
  + "A level below that bound is not shown to be right by it.";

/** The module's own stated range, as text: its flags are not verdicts (F-89). */
export const NOISE_RANGE_TEXT = "The model is for hover and low speed, and states its own range as tip Mach below 0.70, disc "
  + "loading below 1,500 N/m² and rotor radius 0.5 to 3.5 m. Not modelled: forward flight, blade–vortex interaction, "
  + "rotor-on-rotor effects beyond one fixed term, and the direction of the sound.";
