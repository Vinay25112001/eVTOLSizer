/* =====================================================================
   THE eVTOL TABS' DISPLAY FORMATTERS (U): physics in SI, display converts
   =====================================================================
   Moved out of App.jsx's component body (CHG-022) so the chart gates
   format numbers exactly as the app does, instead of each gate restating
   them. src/lib/units.js is the other unit layer (the studios' table,
   converted in Kpi); this file keeps App.jsx's formatters and factors
   as they stood, with two changes:
     - each linear unit carries its factor (massK, distK, speedK, powerK,
       areaK, lenK: display units per SI unit), so a chart can place its
       ticks on round numbers of the display unit (src/ui/axis-ticks.js);
     - the imperial energy formatter, a bare `(kwh) => kwh` with neither
       the missing-quantity guard nor the 3 s.f. rounding of every other
       scaling quantity, is now the SI one (kWh in both systems).
   ===================================================================== */

/* ── SIGNIFICANT FIGURES: DO NOT CLAIM PRECISION THE MODEL HAS NOT GOT ──
   Masses, powers and energies were displayed to one decimal place, so MTOW
   read "3752.0 kg" — five significant figures, implying the answer is good
   to fifty grams. It is not. The measured mean absolute error against NASA's
   documentation-grade reference vehicles is ~14% (validation/nasa-configs),
   and ~62% against brochure-grade industrial aircraft
   (validation/validate). At 14% the honest precision on 3752 kg is roughly
   +/- 500 kg, i.e. THREE significant figures is already generous and two
   would be strictly defensible.

   Six-figure output on a two-figure answer is what makes a conceptual sizing
   tool look invented rather than computed — the reader cannot tell the model
   from the arithmetic. Rounding to 3 s.f. does not lose anything real; it
   stops the display asserting something the validation does not support.

   Applied to the SCALING quantities only. Ratios, coefficients and
   dimensionless values keep their own formatting, and the underlying engine
   values are untouched — this is a display layer. */
export const sig3 = (v, min = 0.01) => {
  if (!isFinite(v)) return v;
  if (v === 0) return 0;
  const a = Math.abs(v);
  const dp = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  const r = +v.toFixed(dp);
  return Math.abs(r) < min ? +v.toPrecision(3) : r;
};

/* ── FORMATTERS MUST SURVIVE A QUANTITY THAT DOES NOT EXIST ──────────
   Every U.* formatter called `.toFixed()` on its argument directly. That is
   fine for a winged aircraft, where every geometric quantity is defined —
   and fatal for a ROTOR-BORNE one, where the engine CORRECTLY returns null
   for wing area, neutral point, static margin, V-tail dimensions and the
   rest, because those things do not exist on an aircraft with no wing.

   `U.len(SR.xNP)` on a multicopter therefore threw "Cannot read properties
   of null", during render, which took the whole OpenVSP tab down and showed
   the user a blank panel with no error at all.

   Guarding here rather than at each of the ~200 call sites: a formatter is
   exactly the right place to decide how a missing quantity is displayed, and
   "—" is the honest rendering of "this aircraft has no such dimension". */
const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));

/* Display unit per SI unit: the factors App.jsx used. */
const KG_LB = 2.20462, KM_NM = 0.539957, MS_KT = 1.94384, KW_HP = 1.34102,
      M2_FT2 = 10.7639, M_FT = 3.28084, WHKG_WHLB = 0.453592, NM2_LBFFT2 = 0.020885;

export function makeUnits(useImperial) {
  return useImperial ? {
    mass:    nd_((kg)  => sig3(kg  * KG_LB)),          massU:  "lb",  massK:  KG_LB,
    dist:    nd_((km)  => +(km * KM_NM).toFixed(1)),   distU:  "nm",  distK:  KM_NM,
    speed:   nd_((ms)  => +(ms * MS_KT).toFixed(1)),   speedU: "kts", speedK: MS_KT,
    power:   nd_((kw)  => sig3(kw * KW_HP)),           powerU: "hp",  powerK: KW_HP,
    area:    nd_((m2)  => +(m2 * M2_FT2).toFixed(1)),  areaU:  "ft²", areaK:  M2_FT2,
    len:     nd_((m)   => +(m  * M_FT).toFixed(2)),    lenU:   "ft",  lenK:   M_FT,
    /* a rate of climb is a vertical speed: ft/min, never an airspeed in knots (N-162, CHG-054) */
    roc:     nd_((ms)  => Math.round(ms * M_FT * 60)), rocU:   "ft/min",
    sed:     nd_((whkg)=> +(whkg*WHKG_WHLB).toFixed(1)),  sedU: "Wh/lb",
    wl:      nd_((npm2)=> +(npm2*NM2_LBFFT2).toFixed(2)), wlU:  "lbf/ft²", wlK: NM2_LBFFT2,
    energy:  nd_((kwh) => sig3(kwh)),                  energyU:"kWh",
    // dimensionless — no conversion
    nd:      (v)   => v,                               ndU:    "",
  } : {
    mass:    nd_((kg)  => sig3(kg)),         massU:  "kg",  massK:  1,
    dist:    nd_((km)  => +km.toFixed(1)),   distU:  "km",  distK:  1,
    speed:   nd_((ms)  => +ms.toFixed(1)),   speedU: "m/s", speedK: 1,
    power:   nd_((kw)  => sig3(kw)),         powerU: "kW",  powerK: 1,
    area:    nd_((m2)  => +m2.toFixed(2)),   areaU:  "m²",  areaK:  1,
    len:     nd_((m)   => +m.toFixed(3)),    lenU:   "m",   lenK:   1,
    roc:     nd_((ms)  => +ms.toFixed(1)),   rocU:   "m/s",
    sed:     nd_((whkg)=> +whkg.toFixed(1)), sedU:   "Wh/kg",
    wl:      nd_((npm2)=> +npm2.toFixed(1)), wlU:    "N/m²", wlK: 1,
    energy:  nd_((kwh) => sig3(kwh)),        energyU:"kWh",
    nd:      (v)   => v,                     ndU:    "",
  };
}
