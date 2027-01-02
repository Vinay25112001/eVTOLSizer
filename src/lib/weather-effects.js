/* =====================================================================
   WEATHER EFFECTS — what today's measured weather does to THIS design
   =====================================================================
   The Weather tab used to carry its own copy of the hover-power formula,
   under a comment saying it "matches runSizing exactly". It did not: it
   dropped the coaxial and twin-rotor factors and used weight where the
   engine uses hover thrust (weight plus download), so on the default
   design it read 10.8 % low before the weather did anything (audit F-11).
   It also compared against sea-level ISA while the engine sizes at its own
   hover and cruise densities, scaled cruise power and Mach on two
   different cruise speeds (F-28), invented a range factor of 0.3 (F-26),
   and took a headwind with no direction of flight (F-27).

   This module carries NO second copy of any sizing formula. Every effect
   is the engine's own result, scaled by the one quantity the weather
   changes, for the SAME aircraft (same mass, rotors, wing, speed):

   HOVER POWER   engine.js: Phov = kCoax*kTwin*(T_hov/etaHov)*sqrt(DL/(2*rho))
                 Everything but rho is fixed by the design, so
                   Phov_today = SR.Phov * sqrt(SR.rhoHov / rho_hover_today)   [derived]
                 At the sizing density this returns SR.Phov exactly, which is
                 the identity the old copy failed.
   CRUISE POWER  Winged: engine.js: Pcr = (W/eta)*(V/LD), LD = CL/(CD0+CL^2/(pi*AR*e)),
                 CL = W/(q*S). At the same true airspeed CL scales as 1/rho and
                 the induced-drag coefficient as 1/rho^2, so with r = rhoCr/rho_today
                   LD_today = CL*r / (CD0 + CDi*r^2),  Pcr_today = SR.Pcr*LD/LD_today
                 [derived]. CD0 is held at its sizing value: its Reynolds-number
                 dependence is second order here, the same simplification the
                 engine itself makes for its climb and descent polar.
                 Coplanar multicopter (CHG-144): the engine predicts its
                 cruise from its rotors and drag (engine/rotorcruise.js), so
                 the same aircraft is flown by that model in today's air and
                 Pcr_today = SR.Pcr*P_model(today)/P_model(sizing day).
                 Other wingless layouts: the engine takes cruise from NASA's
                 published effective L/De, which has no density term, so the
                 engine's model predicts NO weather change and this says so.
   STALL SPEED   engine.js: Vstall = sqrt(2*W/S/(rhoCr*CLmax)), true airspeed
                 at cruise height:  Vstall_today = SR.Vstall*sqrt(SR.rhoCr/rho_cr_today)
   CRUISE MACH   the SAME true airspeed, over today's speed of sound at cruise
                 height. One cruise speed in every row.

   TODAY'S AIR
   - Surface density from the measured pressure, temperature and humidity,
     moist air as two ideal gases:  rho = (p - e)/(Rd*T) + e/(Rv*T),
     e = RH * es(T). es over water: Alduchov & Eskridge (1996), "Improved
     Magnus form approximation of saturation vapor pressure", J. Appl.
     Meteor. 35, 601-609, eq. 21: es = 610.94*exp(17.625*t/(t+243.04)) Pa,
     t in deg C. [SRC]  Rd = 287.05287 J/(kg K) (ICAO Doc 7488, the engine's
     R_GAS). Rv = R/M_w = 8.314462618/0.01801528 = 461.52 J/(kg K) [derived:
     CODATA 2018 molar gas constant, molar mass of water].
   - Hover and cruise heights are the sizing mission's heights ABOVE THE
     VERTIPORT, placed above this city. Between the surface and those
     heights the air is taken as the standard atmosphere shifted by today's
     measured temperature deviation (the engine's own makeISA model), and
     anchored on the MEASURED surface density:
       rho(h) = rho_surface * isaToday(elev + h).rho / isaToday(elev).rho
     The weather station measures only the surface; this is the stated
     assumption for the air above it.
   - Speed of sound uses dry air, as the engine does.

   WIND  Open-Meteo gives the 10 m wind and the bearing it blows FROM
   (meteorological convention). The component along the flight depends on
   the course flown, which the user sets. Ground speed is the wind triangle
   with the aircraft crabbing to hold its course:
       delta = windFrom - course,  head = w*cos(delta),  cross = w*sin(delta)
       wind correction angle = asin(cross / V),  GS = V*cos(WCA) - head
   [derived: vector addition; the wind triangle of FAA-H-8083-25, ch. 16].
   If the crosswind exceeds the airspeed the course cannot be held and the
   ground speed is reported as null, never as a number. */

import { makeISA, applySizingDay } from "../engine/atmosphere.js";
import { R_GAS, GAMMA, G0 } from "../engine/constants.js";
import { rotorborneCruise } from "../engine/rotorcruise.js";

export const RV_WATER = 8.314462618 / 0.01801528;   // J/(kg K), derived above

/* Alduchov & Eskridge (1996) eq. 21, over water, Pa. t in deg C. */
export function saturationVapourPressurePa(tC) {
  return 610.94 * Math.exp(17.625 * tC / (tC + 243.04));
}

/* Moist-air density, kg/m^3. P in Pa, T in K, RH in percent (0-100). */
export function moistAirDensity(P_Pa, T_K, rhPct) {
  const rh = Number.isFinite(rhPct) ? Math.min(100, Math.max(0, rhPct)) : 0;
  const e = (rh / 100) * saturationVapourPressurePa(T_K - 273.15);
  return (P_Pa - e) / (R_GAS * T_K) + e / (RV_WATER * T_K);
}

/* Wind triangle. Returns head (+ = headwind) and cross components, the
   wind correction angle and the ground speed; groundSpeed is null when the
   crosswind is at least the airspeed. Angles in degrees, speeds in m/s. */
export function windTriangle(V, windMs, windFromDeg, courseDeg) {
  const d = ((windFromDeg - courseDeg) * Math.PI) / 180;
  const head = windMs * Math.cos(d);
  const cross = windMs * Math.sin(d);
  if (!(V > 0) || Math.abs(cross) >= V) {
    return { head, cross, wcaDeg: null, groundSpeed: null };
  }
  const wca = Math.asin(cross / V);
  return { head, cross, wcaDeg: (wca * 180) / Math.PI, groundSpeed: V * Math.cos(wca) - head };
}

/* Today's air at the measurement point. meas = { T_C, P_hPa, humidity, elevation }. */
export function measuredAtmosphere(meas) {
  const T_K = meas.T_C + 273.15;
  const P_Pa = meas.P_hPa * 100;
  const elev = Number.isFinite(meas.elevation) ? meas.elevation : 0;
  const T_isa = makeISA(0)(elev).T;
  const deltaT = T_K - T_isa;
  const rho = moistAirDensity(P_Pa, T_K, meas.humidity);
  const rhoDry = P_Pa / (R_GAS * T_K);
  return { T_K, P_Pa, elev, deltaT, rho, rhoDry, sigma: rho / 1.225,
           a: Math.sqrt(GAMMA * R_GAS * T_K) };
}

/* The effects on this design. Returns null when there is no design or no
   measurement. Every *Today value is for the SAME aircraft as SR. */
export function weatherEffects(SR, params, meas, courseDeg = 0) {
  if (!SR || !params || !meas) return null;
  const atm = measuredAtmosphere(meas);
  const pe = applySizingDay(params);
  const isaToday = makeISA(atm.deltaT);
  const base = isaToday(atm.elev).rho;
  const hHov = pe.hoverHeight || 15.24;               // the engine's own default
  const hCr = (pe.cruiseAlt || 0) - (pe.fieldElev || 0);
  const rhoAt = (h) => atm.rho * isaToday(atm.elev + h).rho / base;
  const rhoHovToday = rhoAt(hHov);
  const rhoCrToday = rhoAt(hCr);
  const TcrToday = isaToday(atm.elev + hCr).T;

  const PhovToday = SR.Phov * Math.sqrt(SR.rhoHov / rhoHovToday);

  const winged = SR.Swing > 0 && SR.CLcruise > 0 && SR.CD0tot > 0 && SR.CDi >= 0;
  let PcrToday = SR.Pcr, cruiseBasis = "rotorborne";
  if (winged) {
    const r = SR.rhoCr / rhoCrToday;
    const LD0 = SR.CLcruise / (SR.CD0tot + SR.CDi);
    const LDt = (SR.CLcruise * r) / (SR.CD0tot + SR.CDi * r * r);
    PcrToday = SR.Pcr * LD0 / LDt;
    cruiseBasis = "polar";
  }
  /* The coplanar multicopter's cruise is predicted from its own rotors and
     drag (CHG-144): the same aircraft at the same true airspeed, flown by the
     same model in today's air, scales the sized cruise power. The other
     wingless layouts fly NASA's effective L/De, which has no density term. */
  const rc = SR.rotorCruise;
  if (!winged && rc && Array.isArray(rc.hubs) && SR.Mach > 0) {
    const fly = (rho, a) => rotorborneCruise({ W: SR.MTOW * G0, V: pe.vCruise, rho, a, R: SR.propDiam / 2,
      sigma: SR.solidityUsed, Vtip: pe.tipSpeed ?? 167.64, Dq: rc.Dq_m2, hubs: rc.hubs }).P;
    PcrToday = SR.Pcr * fly(rhoCrToday, Math.sqrt(GAMMA * R_GAS * TcrToday)) / fly(SR.rhoCr, pe.vCruise / SR.Mach);
    cruiseBasis = "rotor";
  }
  const VstallToday = winged && SR.Vstall > 0
    ? SR.Vstall * Math.sqrt(SR.rhoCr / rhoCrToday) : null;
  const V = pe.vCruise;
  const MachToday = V / Math.sqrt(GAMMA * R_GAS * TcrToday);
  const wind = windTriangle(V, meas.wind_ms || 0, meas.wind_dir || 0, courseDeg);
  const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (a / b - 1) * 100 : null);

  return {
    atm, hHov, hCr, rhoHovToday, rhoCrToday, TcrToday, cruiseBasis, winged,
    PhovToday, PhovPct: pct(PhovToday, SR.Phov),
    PcrToday, PcrPct: pct(PcrToday, SR.Pcr),
    VstallToday, VstallPct: VstallToday == null ? null : pct(VstallToday, SR.Vstall),
    MachToday, MachPct: pct(MachToday, SR.Mach),
    rhoHovPct: pct(rhoHovToday, SR.rhoHov),
    V, courseDeg, wind,
    /* Cruise ground covered per unit time, relative to still air: GS / V.
       It is what the wind does to the cruise leg, nothing more. */
    groundPct: wind.groundSpeed == null ? null : pct(wind.groundSpeed, V),
  };
}
