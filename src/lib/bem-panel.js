/* =====================================================================
   THE BEM ROTOR TAB'S COMPUTATION (CHG-103)
   =====================================================================
   Kept out of the component so the gate can run exactly what the tab
   runs. The solver is engine/rotor-bem.js (Ning's one-equation blade
   element momentum, Prandtl tip and hub loss); this file only builds the
   rotor the tab analyses, trims it and shapes the numbers the tab shows.

   WHAT THE TAB ANALYSES BY DEFAULT IS THE ROTOR THE SIZING PRODUCED:
   its radius, rpm and blade count, a constant chord that gives the sized
   solidity (sigma = B c / (pi R)), the hover air density, and the thrust
   each lifting rotor carries in hover as the sizing books it — weight
   plus download, over the lifting rotors. The collective is trimmed to
   that thrust, so the power and figure of merit are read at the sizing's
   own operating point and set beside the sizing's hover power, which
   comes from an assumed figure of merit (p.etaHov).

   TWO SECTION POLARS (CHG-104). The EMPIRICAL one is the tab's own, as
   it always was: a straight line to 10 deg, blended to 0.90 at 18 deg and
   held there, with Cd = Cd0 + 0.012 Cl^2, independent of Reynolds and
   Mach number. The COMPUTED one is built from section polars that the
   section solver computes at six stations along the blade
   (lib/station-polars.js), each at its own Reynolds and Mach number in
   the sizing's hover air. With it, an annulus the computed polars cannot
   speak for (an angle past the usable ones, a Reynolds number outside
   the stations') is refused and named, and no numbers are shown. */
import { rotorBEM, trimCollective } from "../engine/rotor-bem.js";
import { atmosphereSet, applySizingDay, viscosity } from "../engine/atmosphere.js";
import { applyMissionBasis } from "../engine/mission.js";
import { pastUsable } from "./station-polars.js";

const DEG = Math.PI / 180;
export const G0 = 9.80665;
/** A station's blade-element and momentum thrust must agree to this, or the tab shows no numbers. */
export const MOMENTUM_TOL = 1e-6;
/** The polar's straight-line range ends here; stations past it are counted on the page. */
export const LINEAR_LIMIT_DEG = 10;
/** How much less torque than NACA TN-626 measured this solver gives at the measured thrust, in
    percent, over the four rotors at 4-12 deg (validation/rotor-bem.mjs computes it and fails if
    it moves). The tab prints it, so the reader knows which way the figure of merit errs. */
export const TN626_TORQUE_BAND = [3, 14];
/** The same comparison with the computed polars (NACA 0015 at the report's Reynolds numbers, six
    stations, Ncrit 9): percent torque against measured at the measured thrust, lowest and highest
    (validation/rotor-polars.mjs computes it and fails if it moves). Negative is less than measured. */
export const TN626_COMPUTED_TORQUE_BAND = [-17, 6];
/** And the thrust at the measured collective, percent above measured, lowest and highest. */
export const TN626_COMPUTED_THRUST_BAND = [15, 28];

/** The hover air the sizing used, formed as the sizing forms it (engine.js: mission basis, then the
    sizing day, then the hover point of atmosphereSet), with the tree's viscosity law (atmosphere.js). */
export function hoverAirOf(params = {}) {
  const h = atmosphereSet(applySizingDay(applyMissionBasis(params))).hover;
  return { T: h.T, rho: h.rho, a: h.a, mu: viscosity(h.T) };
}

/** The tab's section polar, as the tab always had it. */
export function tabPolar(Clalpha, Cd0) {
  return (alpha) => {
    const absA = Math.abs(alpha) / DEG;
    let cl;
    if (absA <= 10) cl = Clalpha * alpha;
    else if (absA <= 18) {
      const t = (absA - 10) / 8;
      cl = Math.sign(alpha) * (Clalpha * 10 * DEG * (1 - t) + 0.90 * t);
    } else cl = Math.sign(alpha) * 0.90;
    return { cl, cd: Cd0 + 0.012 * cl * cl };
  };
}

/** Whether the rebuilt hover air is the sizing's: its exact density (SR.drv, the derivation trace)
    when there is one, else the printed one, which the sizing rounds to 5 decimals. */
export function airMatchesOf(air, SR) {
  const exact = +SR?.drv?.rhoHov;
  if (exact > 0) return Math.abs(air.rho - exact) <= 1e-12 * exact;
  return +SR?.rhoHov > 0 && Math.abs(air.rho - SR.rhoHov) <= 5e-6;
}

/** The rotor the sizing produced, as the tab starts from it. */
export function sizedRotorOf(SR, params = {}) {
  const R = SR ? SR.Drotor / 2 : +params.propDiam / 2;
  const RPM = +SR?.RPM || 500;
  const nRot = +(SR?.nPropHover || params.nPropHover) || 6;
  const B = Math.round(+SR?.Nbld) || 3;
  const sigma = +SR?.solidityUsed;
  const chordR = sigma > 0 ? sigma * Math.PI / B : 0.08;
  const rho = +SR?.rhoHov || 1.225;
  const MTOW = +SR?.MTOW || 2177;
  const kDL = Number.isFinite(+SR?.downloadFraction) ? +SR.downloadFraction : 0;
  const Treq = MTOW * G0 / (1 - kDL) / nRot;
  const PsizerKW = +SR?.Phov > 0 ? SR.Phov / nRot : null;
  const interference = (+SR?.coaxKappa || 1) !== 1 || (+SR?.twinKappa || 1) !== 1;
  const air = hoverAirOf(params);
  return { R, RPM, nRot, B, sigma: sigma > 0 ? sigma : null, chordR, rho, MTOW, kDL, Treq, PsizerKW,
           FMsizer: +params.etaHov > 0 ? +params.etaHov : null, interference,
           air: { ...air, rho }, airMatches: airMatchesOf(air, SR) };
}

/** Why a solved rotor must not be shown, or null. A result that breaks momentum at any
    station, or gives a figure of merit above 1, is refused rather than shown (N-218). */
export function refusalOf(res) {
  if (!res || !res.ok) return `The solution failed: ${res?.reason ?? "no result"}.`;
  const m = Number(res.worstMomentum), fm = Number(res.FM);
  if (!(m <= MOMENTUM_TOL) || !(fm <= 1)) {
    return `The solution failed its own check (momentum mismatch ${m.toExponential(1)}, figure of merit ${fm.toFixed(3)}); no numbers are shown.`;
  }
  return null;
}

/** The tab's rotor as the station jobs need it (lib/station-polars.js stationJobs). */
export function tabRotorOf(SR, params, { chord_r, hubR }) {
  const z = sizedRotorOf(SR, params);
  return { R: z.R, hubR, chordAt: () => chord_r * z.R, Omega: z.RPM * Math.PI / 30, air: z.air };
}

/** The page's words for annuli the computed polars cannot speak for (pastUsable's list). */
export function pastSentence(list) {
  const at = (l) => l.map((p) => p.x.toFixed(2)).join(", ");
  const ang = list.filter((p) => p.why === "angle"), re = list.filter((p) => p.why !== "angle"), out = [];
  if (ang.length) {
    const a = ang.map((p) => p.alphaDeg), lo = Math.min(...ang.map((p) => p.hi)), hi = Math.max(...ang.map((p) => p.hi));
    out.push(`At r/R ${at(ang)} the blade meets the air at ${Math.min(...a).toFixed(1)}–${Math.max(...a).toFixed(1)}°, past the last computed angle there at which the flow over the section is converged and subsonic (${lo === hi ? lo : `${lo}–${hi}`}°).`);
  }
  if (re.length) out.push(`At r/R ${at(re)} the Reynolds number lies outside the computed stations'.`);
  return `${out.join(" ")} The computed polars cannot say what the section does there, so no numbers are shown. Lower the rpm or the thrust, or use the empirical polar.`;
}

/**
 * Everything the tab shows for one press of Run. inputs: { twist (deg/R), chord_r, Nbld,
 * theta0 (deg at 0.75 R, used when trim is off or out of reach), Clalpha, Cd0, hubR, trim,
 * stations (optional: a lib/station-polars.js stationSet; when given, the computed polar is used) }.
 */
export function runTabBEM(SR, params, inputs) {
  const z = sizedRotorOf(SR, params);
  const { twist, chord_r, Nbld, theta0, Clalpha, Cd0, hubR, trim, stations: set } = inputs;
  const Omega = z.RPM * Math.PI / 30, Vtip = Omega * z.R;
  if (Vtip > 340) return { ok: false, fatal: "Tip speed at or above the speed of sound: the model does not hold. Reduce the rpm." };
  if (set && !set.ok) return { ok: false, fatal: `The computed polars cannot be used: ${set.reason}.` };
  if (set && !z.airMatches) return { ok: false, fatal: "The hover air rebuilt from the inputs is not the air the sizing used, so the computed polars' Reynolds and Mach numbers would be wrong; size the design again." };
  const polar = set ? set.polar : tabPolar(Clalpha, Cd0);
  const base = { R: z.R, rHub: hubR, B: Nbld, Omega, rho: z.rho, polar, chordAt: () => chord_r * z.R, nStations: 40,
                 ...(set ? { mu: z.air.mu } : {}) };   // Re for the station set; it places an annulus by Re alone
  const twistAt = (x) => twist * DEG * (x - 0.75);
  let res, theta75 = theta0 * DEG, trimmed = false, trimFail = null;
  if (trim) {
    const t = trimCollective(base, z.Treq, { twistAt });
    if (t.ok) { res = t.result; theta75 = t.theta75; trimmed = true; }
    else trimFail = { Tmax: t.Tmax, theta75AtTmax: t.theta75AtTmax / DEG };
  }
  if (!res) res = rotorBEM({ ...base, thetaAt: (x) => theta75 + twistAt(x) });
  const refused = refusalOf(res);
  if (refused) return { ok: false, fatal: refused };
  const past = set ? pastUsable(res, set) : [];
  if (past.length) return { ok: false, fatal: pastSentence(past), past };
  const nRot = z.nRot, PkW = res.P / 1000;
  const P_BEM_kW = PkW * nRot, P_sizer_kW = z.PsizerKW != null ? z.PsizerKW * nRot : null;
  const stations = res.stations.map((s) => ({
    rR: +s.x.toFixed(3),
    lam: +(s.u / Vtip).toFixed(5),
    phi_deg: +(s.phi / DEG).toFixed(2),
    alpha_deg: +(s.alpha / DEG).toFixed(2),
    Cl: +s.cl.toFixed(4),
    Cd: +s.cd.toFixed(5),
    F: +s.F.toFixed(4),
    F_tip: +s.Ftip.toFixed(4),
    F_root: +s.Fhub.toFixed(4),
    dT: +s.dTdr.toFixed(2),
    dQ: +s.dQdr.toFixed(4),
  }));
  const pastLinear = res.stations.filter((s) => Math.abs(s.alpha) / DEG > LINEAR_LIMIT_DEG).length;
  return {
    ok: true,
    T_total: +res.T.toFixed(1), T_req: +z.Treq.toFixed(1), T_ratio: +(res.T / z.Treq * 100).toFixed(1),
    Q_total: +res.Q.toFixed(2), P_rotor: +PkW.toFixed(3),
    P_BEM_kW: +P_BEM_kW.toFixed(1),
    P_sizer_kW: P_sizer_kW != null ? +P_sizer_kW.toFixed(1) : null,
    delta_pct: P_sizer_kW > 0 ? +((P_BEM_kW - P_sizer_kW) / P_sizer_kW * 100).toFixed(1) : null,
    FM: +res.FM.toFixed(4), FM_sizer: z.FMsizer,
    theta75_deg: +(theta75 / DEG).toFixed(2), trimmed, trimFail,
    sigma_global: +(Nbld * chord_r / Math.PI).toFixed(4),
    worstMomentum: res.worstMomentum, pastLinear, kDL: z.kDL, interference: z.interference,
    Vtip, tipMach: Vtip / 340, stations, computed: !!set,
  };
}
