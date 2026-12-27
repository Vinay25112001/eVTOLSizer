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

   THE SECTION POLAR IS THE TAB'S OWN, UNCHANGED: a straight line to 10
   deg, blended to 0.90 at 18 deg and held there, with
   Cd = Cd0 + 0.012 Cl^2. It does not depend on Reynolds or Mach number.
   Replacing it with polars computed per station is a change of its own. */
import { rotorBEM, trimCollective } from "../engine/rotor-bem.js";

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
  return { R, RPM, nRot, B, sigma: sigma > 0 ? sigma : null, chordR, rho, MTOW, kDL, Treq, PsizerKW,
           FMsizer: +params.etaHov > 0 ? +params.etaHov : null, interference };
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

/**
 * Everything the tab shows for one press of Run. inputs: { twist (deg/R), chord_r, Nbld,
 * theta0 (deg at 0.75 R, used when trim is off or out of reach), Clalpha, Cd0, hubR, trim }.
 */
export function runTabBEM(SR, params, inputs) {
  const z = sizedRotorOf(SR, params);
  const { twist, chord_r, Nbld, theta0, Clalpha, Cd0, hubR, trim } = inputs;
  const Omega = z.RPM * Math.PI / 30, Vtip = Omega * z.R;
  if (Vtip > 340) return { ok: false, fatal: "Tip speed at or above the speed of sound: the model does not hold. Reduce the rpm." };
  const base = { R: z.R, rHub: hubR, B: Nbld, Omega, rho: z.rho, polar: tabPolar(Clalpha, Cd0), chordAt: () => chord_r * z.R, nStations: 40 };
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
    Vtip, tipMach: Vtip / 340, stations,
  };
}
