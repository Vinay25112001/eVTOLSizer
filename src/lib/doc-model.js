/* The direct operating cost model: ONE function, used by the Cost tab and by the report's appendix D11 (CHG-037).

   Before this file the tab and the report each carried a copy. The report's was written in literals and ignored the
   tab's four sliders; the tab's divided cost per km, and charged fares, over the mission PLUS the reserve distance,
   and counted revenue for one seat while its break-even counted every seat. Here every constant comes from
   engine/economics/doc-constants.js, with its status; the four slider inputs come from the caller; per-distance
   figures are over the MISSION range; revenue and break-even count the same seats.

   What this model is: an ordered set of assumptions, almost none with a source (doc-constants.js says which).
   Nothing in it is checked against an operator's costs. */
import { DOC_CONSTANTS as K, seatCount } from "../engine/economics/doc-constants.js";

/** The four inputs the Cost tab's sliders set, at the values the app starts with. None has a checked source. */
export const COST_INPUT_DEFAULTS = Object.freeze({ elecRate: 0.16, cellKwh: 149, motorPerKw: 100, flightsPerDay: 10 });

/** Guards inside the model that are not in the constants table: none has a source; each keeps a formula finite. */
export const COST_MODEL_LIMITS = Object.freeze({
  sedFloor: { value: 100, unit: "Wh/kg", text: "cell SED floored at 100 Wh/kg in the price scaling" },
  dodCap: { value: 0.85, unit: "-", text: "depth of discharge per flight capped at 85 %" },
  cRateFactorFloor: { value: 0.5, unit: "-", text: "C-rate life factor not below 0.5" },
  cyclesCap: { value: 2000, unit: "cycle", text: "effective cycle life capped at 2,000" },
  aircraftPerPilot: { value: 4, unit: "aircraft", text: "one pilot's salary shared by 4 aircraft" },
  cRateFallback: { value: 3.0, unit: "C", text: "hover C-rate taken as 3.0 C when the result has none" },
});

/** Battery state of health after n full cycles: an assumed curve with no known source (report figure 6, the tab's chart). */
export const sohAt = (n, rated = K.batteryCyclesRated.value) => Math.max(0.60, 1 - 0.20 * Math.pow(n / rated, 0.8));

/** The fares the tab draws profit against, $ per seat-km. */
export const FARE_SCENARIOS = Object.freeze([
  { key: "joby", label: "Joby 2026 target $1.86/km", fare: 3.00 / 1.609344,
    source: "Joby's projection of $3.00 per seat mile by 2026 (Reinvent Technology Partners, Amendment No. 3 to Form S-4, Reg. No. 333-254988, 6 July 2021)" },
  { key: "bah", label: "Booz Allen 2018 $3.88/km", fare: 6.25 / 1.609344,
    source: "Booz Allen Hamilton, UAM Market Study for NASA (21 Nov 2018), p. 92: about $6.25 per passenger mile near term for a 5-seat eVTOL, +/-50 %" },
  { key: "tool", label: "Assumed $4.50/km", fare: K.farePerKm.value, source: K.farePerKm.source },
]);

/**
 * @param SR      the engine's result
 * @param params  the design inputs (payload, sedCell, nPropHover, range)
 * @param inputs  the slider values { elecRate, cellKwh, motorPerKw, flightsPerDay }; missing ones take the defaults
 */
export function docModel(SR, params, inputs = {}) {
  const I = { ...COST_INPUT_DEFAULTS };
  for (const k of Object.keys(I)) if (Number.isFinite(inputs?.[k])) I[k] = inputs[k];
  const L = COST_MODEL_LIMITS;

  // operations
  const daysPerYear = K.daysPerYear.value;
  const flightsPerYear = I.flightsPerDay * daysPerYear;
  const flightHours = SR.Tend / 3600;
  const distanceKm = SR.missionRange ?? params.range;
  const nSeats = seatCount(params.payload);

  // energy: grid energy = the result's total energy / charger efficiency
  const cRate = SR.CrateHov || L.cRateFallback.value;
  const etaCharger = Math.max(K.chargerEtaFloor.value, K.chargerEtaBase.value - K.chargerEtaCrateSlope.value * cRate);
  const gridKwh = SR.Etot / etaCharger;
  const energy = gridKwh * I.elecRate;

  // battery replacement
  const cellCostPerKwh = I.cellKwh * Math.pow(K.cellCostRefSED.value / Math.max(L.sedFloor.value, params.sedCell), K.cellCostSEDExponent.value);
  const packCostPerKwh = (cellCostPerKwh + K.packOverheadPerKwh.value) * K.certFactor.value;
  const packCost = SR.PackkWh * packCostPerKwh;
  const dod = Math.min(L.dodCap.value, SR.Etot / SR.PackkWh);
  const dodExponent = dod < 0.50 ? K.dodExponentShallow.value : K.dodExponentDeep.value;
  const dodFactor = Math.pow(0.50 / dod, dodExponent);
  const cRateFactor = Math.max(L.cRateFactorFloor.value, Math.pow(K.cRateRefForCycleLife.value / Math.max(1.0, cRate), K.cRatePenaltyExponent.value));
  const cycles = Math.floor(Math.min(L.cyclesCap.value, K.batteryCyclesRated.value * dodFactor * cRateFactor));
  const battery = packCost / Math.max(1, cycles);

  // maintenance: scheduled + man-hours + unscheduled
  const scheduled = K.scheduledMxAnnual.value / flightsPerYear;
  const hoverFraction = (SR.tto + SR.tld) / Math.max(1, SR.Tend);
  const mmh = K.mmhBase.value + K.mmhPerExtraMotor.value * Math.max(0, params.nPropHover - 4) + K.mmhHoverPenalty.value * hoverFraction;
  const maintRatePerFH = mmh * K.labourRatePerHour.value + K.partsCostPerFH.value;
  const variable = maintRatePerFH * flightHours;
  const failuresPerFH = params.nPropHover * (1 / K.mtbfMotorHours.value + 1 / K.mtbfEscHours.value);
  const unscheduled = failuresPerFH * K.unscheduledRepairCost.value * flightHours;
  const maintenance = scheduled + variable + unscheduled;

  // motors
  const motorEach = SR.PmotKW * I.motorPerKw;
  const flightsPerMotor = Math.floor(K.motorTboHours.value / Math.max(0.1, flightHours));
  const motors = (motorEach * params.nPropHover) / Math.max(1, flightsPerMotor);

  // insurance, vertiport, operator, certification
  const hullValue = SR.MTOW * K.aircraftValuePerKgMTOW.value;
  const insurance = (hullValue * K.insuranceRateAnnual.value) / flightsPerYear;
  const vertiport = K.vertiportFeePerFlight.value;
  const pilotPerHour = K.rpicSalaryAnnual.value / (L.aircraftPerPilot.value * daysPerYear * K.dutyHoursPerDay.value);
  const operator = pilotPerHour * (flightHours + K.turnaroundHours.value);
  const cert = K.certCostTotal.value / (K.certFleetSize.value * flightsPerYear * K.aircraftLifeYears.value);

  const parts = [
    { key: "energy", name: "Energy", perFlight: energy },
    { key: "battery", name: "Battery", perFlight: battery },
    { key: "motors", name: "Motors", perFlight: motors },
    { key: "maintenance", name: "Maintenance", perFlight: maintenance },
    { key: "insurance", name: "Insurance", perFlight: insurance },
    { key: "vertiport", name: "Vertiport", perFlight: vertiport },
    { key: "operator", name: "Operator", perFlight: operator },
    { key: "cert", name: "Cert/Airw.", perFlight: cert },
  ];
  const total = parts.reduce((s, x) => s + x.perFlight, 0);
  const perKm = total / distanceKm;
  const perSeatKm = perKm / Math.max(1, nSeats);

  // revenue: fare per seat-km x seats x load factor x distance, the same seats break-even counts
  const fare = K.farePerKm.value, loadFactor = K.loadFactor.value;
  const revenue = fare * distanceKm * nSeats * loadFactor;
  const annualRevenue = revenue * flightsPerYear, annualCost = total * flightsPerYear, annualProfit = annualRevenue - annualCost;
  const margin = annualRevenue > 0 ? (annualProfit / annualRevenue) * 100 : -100;
  const aircraftCost = hullValue;
  const payback = annualProfit > 0 ? aircraftCost / annualProfit : Infinity;
  const breakEvenLF = (f) => Math.min(1, total / (Math.max(1, nSeats) * f * distanceKm));
  const breakEvenFare = total / (Math.max(1, nSeats) * loadFactor * distanceKm);
  const heliPerKm = K.helicopterCostPerKm.value;
  const vsHeliPct = ((heliPerKm - perKm) / heliPerKm) * 100;

  return {
    inputs: I, daysPerYear, flightsPerYear, flightHours, flightHoursPerYear: flightsPerYear * flightHours, distanceKm, nSeats,
    cRate, etaCharger, gridKwh, energy, cellCostPerKwh, packCostPerKwh, packCost, dod, dodExponent, dodFactor, cRateFactor,
    cycles, battery, scheduled, hoverFraction, mmh, maintRatePerFH, variable, failuresPerFH, unscheduled, maintenance,
    motorEach, flightsPerMotor, motors, hullValue, insurance, vertiport, pilotPerHour, operator, cert,
    parts, total, perKm, perSeatKm, fare, loadFactor, revenue, annualRevenue, annualCost, annualProfit, margin,
    aircraftCost, payback, breakEvenLF: breakEvenLF(fare), breakEvenLFAt: breakEvenLF, breakEvenFare, heliPerKm, vsHeliPct,
  };
}
