/* =====================================================================
   TRAINING AIRCRAFT CONTEXT — the only door from the sizer to a lesson
   =====================================================================
   Lessons never read the sizing result. They read this, and this exposes
   only values traced to their production source and judged safe to teach
   from. Each value carries where it comes from, its unit, what it means
   and the audit record that bears on it, so a later change to the engine
   shows up here first rather than as a quietly different lesson.

   WHAT IS IN, AND WHY (traced 2026-10-30 on fe839ee):
     weightLb        trainer result grossLb. Mass closure exact (FINDINGS
                     P-05); empty weights within 6.5 % of three published
                     aircraft (F-118). F-02 (negative-input fixed points)
                     is now refused at resolve(); the converged and fuel
                     checks below refuse anything that slips past.
     wingAreaFt2     geometry.wingAreaFt2 = gross / wing loading.
     wingLoadingPsf  set by the stall requirement, W/S = ½ρ0 Vs² CLmax
                     (trainer/performance.js:81, FORMULA-AERO-057, Q1 P).
     stallLandingKt  the LANDING-FLAP stall speed: the stallKt input (POH
                     Fig 5-3, 48 KCAS at 30° flaps) when sizing, the
                     computed stall speed when analysing.
     clMaxLanding    LANDING-FLAP CLmax (derived from the POH stall speed).
     limitLoadFactor trainer/weights.js MANOEUVRE_LIMIT through
                     designLoads().nManoeuvre: 3.8 / 4.4 / 6.0 (GASP V.1.36,
                     PHAK 5-34). Exposed only up to 4,000 lb, the weight
                     above which PHAK 5-34 says the limit is reduced and
                     the flat table no longer holds.

   WHAT IS OUT, AND WHY:
     clean (flaps-up) CLmax and stall speed: the sizer has none; holder
       decision 6 forbids deriving one from the landing-flap value.
     static margin, neutral point, CG limits: F-121 / F-122.
     VC, VD and gust load factors: Part 23 minimums from a 0.9 VNO proxy,
       not reviewed for teaching.
     take-off, landing, climb speeds: no validated light-aircraft model.
     the Part 25 flight envelope (flight-envelope.js): not the trainer's.
   ===================================================================== */
import { RHO_SL_SLUG, RHO_SL_KGM3 } from "./physics.js";

export const LIMIT_TABLE_MAX_LB = 4000;

export const EXCLUDED_VALUES = Object.freeze([
  { name: "Flaps-up (clean) CLmax and 1-g stall speed", why: "The Aircraft Sizer holds only the landing-flap CLmax. A clean value is not derived from it (holder decision 6), so speeds in the accelerated-stall and V-n sections are shown as multiples of Vs, or in knots from a stall speed you enter." },
  { name: "Static margin, neutral point, CG limits", why: "Affected by open audit findings F-121 and F-122; not taught from the sizer." },
  { name: "Design cruise and dive speeds, gust load factors", why: "Part 23 minimum speeds computed from a structural-cruise-speed proxy; not reviewed for teaching." },
  { name: "Take-off, landing and climb-speed predictions", why: "No validated light-aircraft take-off or landing model in the sizer." },
]);

const fin = (x) => typeof x === "number" && Number.isFinite(x);

/* Returns { available, reason, aircraftClass, mode, values, excluded }.
   `values` holds only education-approved entries of the form
   { value, unit, source, meaning, audit }. */
export function getTrainingAircraftContext({ type, mode, result } = {}) {
  const base = { aircraftClass: type ?? null, mode: mode ?? null, values: {}, excluded: EXCLUDED_VALUES };
  if (type !== "trainer")
    return { ...base, available: false, reason: "Pilot training covers the light piston trainer only in this phase." };
  const r = result && result.type === "trainer" ? result.raw : null;
  if (!r) return { ...base, available: false, reason: "The trainer has no sizing result to read." };
  if (result.converged !== true) return { ...base, available: false, reason: "The trainer did not converge, so its values are not used in the lessons." };
  const p = r.inputs ?? {};
  const g = r.geometry ?? {};
  const grossLb = r.grossLb, areaFt2 = g.wingAreaFt2;
  const wingLoading = grossLb / areaFt2;
  const stallLandingKt = mode === "analyse" ? r.stallKt : p.stallKt;
  const clMax = p.clMaxLanding;
  const fuelOk = !(fin(r.fuelLb)) || r.fuelLb > 0;
  if (![grossLb, areaFt2, wingLoading, stallLandingKt, clMax].every(fin) || grossLb <= 0 || areaFt2 <= 0
      || stallLandingKt <= 0 || clMax <= 0 || !fuelOk)
    return { ...base, available: false, reason: "The trainer result has a value that is not a positive finite number, so it is not used." };

  const nMan = r.loads?.nManoeuvre;
  const limitOk = fin(nMan) && nMan >= 1 && grossLb <= LIMIT_TABLE_MAX_LB;
  const values = {
    weightLb: { value: grossLb, unit: "lb", source: mode === "analyse" ? "Aircraft Sizer input: gross weight of the aircraft analysed" : "Aircraft Sizer trainer sizing: take-off gross weight",
                meaning: "The weight the wing must lift in 1-g flight", audit: "Mass closure exact; empty weight within 6.5 % of three published trainers (F-118)" },
    wingAreaFt2: { value: areaFt2, unit: "ft²", source: "Aircraft Sizer trainer geometry: reference wing area",
                   meaning: "S in the lift equation", audit: "Gross weight / wing loading" },
    wingLoadingPsf: { value: wingLoading, unit: "lb/ft²", source: "Aircraft Sizer trainer: W/S",
                      meaning: "Weight carried per square foot of wing", audit: "Set by the stall requirement, FORMULA-AERO-057 Q1 P" },
    stallLandingKt: { value: stallLandingKt, unit: "KCAS", source: mode === "analyse" ? "Aircraft Sizer: stall speed of the aircraft analysed, landing flaps" : "Aircraft Sizer requirement input: stall speed with landing flaps (default from the C172S POH, 48 KCAS at 30° flaps)",
                      meaning: "1-g stall speed with LANDING FLAPS at this weight, sea level", audit: "Input or exact inverse of the wing-loading relation (FORMULA-MISC-034 Q1 P)" },
    clMaxLanding: { value: clMax, unit: "", source: "Aircraft Sizer input: CLmax with landing flaps (derived from the POH stall speed)",
                    meaning: "Maximum lift coefficient with LANDING FLAPS", audit: "Derived input; not a clean-wing value" },
    rhoSeaLevel: { value: RHO_SL_SLUG, unit: "slug/ft³", si: RHO_SL_KGM3, source: "International Standard Atmosphere, sea level",
                   meaning: "ρ in the lift equation", audit: "ISA constant" },
  };
  if (limitOk)
    values.limitLoadFactor = { value: nMan, unit: "g", category: p.category, source: `Aircraft Sizer: positive limit manoeuvring load factor, ${p.category} category`,
                               meaning: "The most positive load factor the structure is designed to carry without damage", audit: "Category table (GASP V.1.36; PHAK 5-34); used only up to 4,000 lb" };
  return { ...base, available: true, reason: null, values,
           limitNote: limitOk ? null : `Limit load factor not shown: the category table applies up to ${LIMIT_TABLE_MAX_LB.toLocaleString("en-US")} lb and this design weighs ${Math.round(grossLb).toLocaleString("en-US")} lb.` };
}
