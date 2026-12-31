/* =====================================================================
   SIZING — the closure, by SELECTING real parts rather than correlating
   =====================================================================
   This is where the four measured blocks become an aircraft. Given a
   mission and a set of real components, it solves the fixed point every
   aircraft sizing problem has:

       MTOM = payload + structure + propulsion(MTOM) + battery(MTOM)

   and the loop closes because every term on the right is either a
   published mass or a computed consequence of one.

   ── WHY THIS IS A DIFFERENT PROBLEM FROM THE AIRCRAFT SIDE ───────────
   At airliner scale, component masses are ESTIMATED from correlations
   fitted to historical fleets, and the error floor is the correlation's.
   At drone scale nothing is estimated: a real motor, a real propeller, a
   real ESC and a real pack are SELECTED, each with a published mass and a
   measured performance curve. Drone sizing is a selection problem, not a
   regression problem — which is the only reason a tight accuracy target
   is reachable here at all.

   It also means the loop can FAIL HONESTLY in ways a correlation cannot.
   A correlation always returns a number. A selection returns "no
   propeller in the measured database can make that thrust", which is a
   true and useful answer.

   ── THE CHAIN, AND WHERE EACH LINK'S EVIDENCE COMES FROM ─────────────
     thrust required   MTOM * g / N                        definition
     -> rpm            rotor.js, measured UIUC curve       4,145 rows
     -> shaft power    rotor.js, measured C_P              same
     -> motor demand   motor.js, published Kv/Kt/I0/Rm     419 KDE rows
     -> bus power      esc.js, measured joint residual     one ESC
     -> energy         battery.js, published Wh            vendor pages
     -> pack count     ceil(energy / pack energy)          arithmetic
     -> MTOM           sum of published masses             vendor pages

   Every link refuses rather than extrapolating, so a converged result
   means every link was inside the data that supports it. `warnings`
   carries anything that was not.

   ── THE ONE MASS NOBODY PUBLISHES ────────────────────────────────────
   Structure. Not one manufacturer in the vehicle survey publishes a
   frame mass, and only one publishes an empty weight at all (Freefly's
   Alta X, 10.4 kg — which still bundles motors, ESCs, propellers and
   avionics together and so cannot be decomposed). One data point is not
   a correlation.

   So `structureMassKg` is a REQUIRED declared input with no default, the
   same treatment `usableFraction` gets in the battery layer and figure of
   merit gets in the rotor layer. A structure fraction invented here would
   silently set the answer: structure is the second largest mass in the
   vehicle, so a wrong guess moves MTOM more than any component choice the
   tool is supposedly making.

   That is a real limitation of the published art, and the tool states it
   rather than papering over it with a fitted fraction.

   ── CONVERGENCE ──────────────────────────────────────────────────────
   Fixed-point iteration on MTOM. It is damped, and it reports which of
   the three outcomes occurred rather than returning the last iterate of a
   runaway — a lesson this repository already learned on the eVTOL side,
   where a non-converged multicopter returned a plausible-looking number
   with `r2Converged` quietly false.

     "converged"     successive iterates within tolerance
     "diverged"      mass growing without bound — battery mass is rising
                     faster than the thrust it buys, so no fixed point
                     exists for this combination
     "infeasible"    a link in the chain refused: the propeller cannot
                     make the thrust, the pack cannot drive the motor,
                     or a published limit is exceeded
   ===================================================================== */
import { staticThrustN, staticShaftPowerW, rpmForThrust, figureOfMerit, discLoading, RHO_SEA_LEVEL }
  from "./rotor.js";
import { motorConstants, motorPointFromShaftPower, limitStatus } from "./motor.js";
import { escPoint, escLimitStatus } from "./esc.js";
import { packEnergyWh, usableEnergyWh, enduranceMin, dischargeLimitStatus, normalisePack, batteryResistanceOhm, loadedPackVoltage } from "./battery.js";
import { powerModuleMass, powerModuleStatus } from "./power-module.js";

export const G = 9.80665;

/* ISA density at altitude. Used only when a caller gives an altitude
   instead of a density; the troposphere form, stated rather than buried. */
export function isaDensity(altitudeM = 0) {
  if (altitudeM < 0) throw new Error(`sizing: altitude must be >= 0, got ${altitudeM}`);
  const T0 = 288.15, L = 0.0065, R = 287.05287, g = 9.80665, p0 = 101325;
  const T = T0 - L * altitudeM;  // @formula FORMULA-MISC-019
  const p = p0 * Math.pow(T / T0, g / (L * R));  // @formula FORMULA-MISC-020
  return p / (R * T);  // @formula FORMULA-MISC-021
}

/* Inputs a caller MUST declare, with what is known about each. Exposed so
   a UI can render them as declared inputs with their provenance rather
   than as anonymous form fields. */
export const DECLARED_INPUTS = Object.freeze([
  Object.freeze({
    key: "structureMassKg", required: true, units: "kg",
    what: "Frame, arms, landing gear, wiring and fasteners — everything that is not payload, propulsion or battery.",
    whyDeclared: "No manufacturer in the vehicle survey publishes a frame mass. "
      + "Freefly publishes an empty weight of 10.4 kg for the Alta X, but it bundles "
      + "motors, ESCs, propellers and avionics with the structure and cannot be "
      + "decomposed. One data point is not a correlation.",
    reference: "Alta X empty 10.4 kg at 34.9 kg MTOM (Freefly brochure) — the only "
      + "published empty weight in the survey, and not a frame mass.",
  }),
  Object.freeze({
    key: "usableFraction", required: true, units: "-",
    what: "Fraction of pack energy actually available before the discharge cut-off.",
    whyDeclared: "No manufacturer page in the survey states a cut-off criterion.",
    reference: "Dai et al. T-Mech 2019 Eq. (38) uses 0.85; Bauersfeld & Scaramuzza "
      + "define end of discharge as 3.5 V/cell, which is a different kind of criterion.",
  }),
  Object.freeze({
    key: "avionicsMassKg", required: true, units: "kg",
    what: "Flight controller, receiver, GNSS, telemetry, cabling.",
    whyDeclared: "Selectable from the catalogue, but the set of items carried is a "
      + "design choice, not a published quantity.",
    reference: "Pixhawk 6X module 23 g + standard baseboard 51 g = 74 g, before "
      + "GNSS, radio and wiring (Holybro technical specification).",
  }),
  Object.freeze({
    key: "avionicsPowerW", required: true, units: "W",
    what: "Continuous electrical draw of everything that is not propulsion.",
    whyDeclared: "Depends on payload and radio duty, neither of which is a property "
      + "of the airframe.",
    reference: "Dai et al. T-Mech 2019 assume I_other ~ 0.5 A 'if there is only a "
      + "flight controller on the multicopter'.",
  }),
  Object.freeze({
    key: "thrustToWeightRequired", required: true, units: "-",
    what: "Total available static thrust divided by weight, at full throttle.",
    whyDeclared: "A handling-qualities and mission choice, not a physical constant.",
    reference: "Dai et al. define the inverse, the thrust ratio zeta = T_hover/T_max, "
      + "and state 'zeta = 0.5 is selected for common multicopters' — i.e. T/W = 2. "
      + "The Alta X payload table spans T/W 1.9 to 3.5.",
  }),
]);

function requireDeclared(d) {
  const missing = DECLARED_INPUTS.filter((x) => x.required && !(d?.[x.key] > 0 || d?.[x.key] === 0))
    .map((x) => x.key);
  if (missing.length)
    throw new Error(`sizing: these inputs must be declared explicitly, with no default — `
      + `${missing.join(", ")}. See DECLARED_INPUTS for why each one cannot be assumed.`);
  if (!(d.usableFraction > 0 && d.usableFraction <= 1))
    throw new Error("sizing: usableFraction must be in (0, 1]");
  if (!(d.thrustToWeightRequired >= 1))
    throw new Error("sizing: thrustToWeightRequired must be at least 1 — below that it cannot hover");
}

/* Mass of one propulsion unit: motor + propeller + ESC, all published.
   A propeller with no published mass makes the whole build unmassable,
   which is reported rather than filled in with a typical value. */
function unitMass(sel) {
  const warn = [];
  const motorG = sel.motor?.mass_g_with_cables ?? sel.motor?.mass_g ?? null;
  if (sel.motor?.mass_g_with_cables == null && sel.motor?.mass_g != null)
    warn.push(`${sel.motor.model}: mass is the bare motor; the vendor also publishes a `
      + `with-cables figure for some motors and it is 20-30 % higher`);
  const propG = sel.propellerMassG ?? null;
  if (propG == null) warn.push("propeller mass is not published in the measured database "
    + "(UIUC records geometry and performance, not mass) — declare propellerMassG");
  let escG = sel.esc?.mass_g ?? null;
  if (escG && typeof escG === "object") {
    const vals = Object.values(escG).filter((v) => typeof v === "number");
    escG = vals.length ? Math.min(...vals) : null;
    warn.push(`${sel.esc.model}: the vendor publishes more than one mass for this part; `
      + `the lightest (${escG} g) is used and the spread is ${Math.max(...Object.values(sel.esc.mass_g))} g`);
  }
  return {
    motorKg: motorG == null ? null : motorG / 1000,
    propellerKg: propG == null ? null : propG / 1000,
    escKg: escG == null ? null : escG / 1000,
    totalKg: [motorG, propG, escG].some((x) => x == null) ? null
      : (motorG + propG + escG) / 1000,
    warnings: warn,
  };
}

/* One evaluation of the chain at a given all-up mass. No iteration here —
   this is the function the fixed point is taken of, and it is exported so
   a caller can plot it. */
export function evaluateAtMass(massKg, sel, declared, opts = {}) {
  const rho = opts.rho ?? (opts.altitudeM != null ? isaDensity(opts.altitudeM) : RHO_SEA_LEVEL);
  const N = sel.rotors;
  const warnings = [];
  const thrustPerRotorN = massKg * G / N;  // @formula FORMULA-WEIGHT-101

  const r = rpmForThrust(sel.propeller, thrustPerRotorN, rho);
  if (r.rpm == null) {
    return {
      feasible: false, reason: "propeller cannot make the required thrust",
      detail: `${sel.propeller.id} needs ${thrustPerRotorN.toFixed(2)} N per rotor; its `
        + `measured range delivers ${r.measuredThrustRangeN[0].toFixed(2)}-`
        + `${r.measuredThrustRangeN[1].toFixed(2)} N between ${r.measuredRpmRange[0]} and `
        + `${r.measuredRpmRange[1]} rpm. Extrapolating a measured curve is refused.`,
      thrustPerRotorN, rho,
    };
  }

  const shaft = staticShaftPowerW(sel.propeller, r.rpm, rho);
  if (shaft.mode?.startsWith("clamped"))
    warnings.push(`propeller power is CLAMPED at the edge of its measured range`);

  const mc = motorConstants(sel.motor);
  const mp = motorPointFromShaftPower(mc, { shaftPowerW: shaft.powerW, rpm: r.rpm });
  const ml = limitStatus(mc, mp);
  if (ml.current.within === false)
    warnings.push(`${sel.motor.model}: ${mp.currentA.toFixed(1)} A exceeds the published `
      + `${ml.current.max} A continuous rating`);

  const sag = packLoad(sel, mp, N, declared.avionicsPowerW, batteryResistanceOhm(sel.battery, opts.packs ?? 1));
  const packV = sag.feasible ? sag.voltageV : sel.packVoltageV, e = escPoint(mp, { packVoltageV: packV, escEntry: sel.esc });
  warnings.push(...e.warnings);
  if (!sag.feasible || !e.feasible) {
    return {
      feasible: false, reason: sag.feasible ? "pack cannot drive the motor at this operating point" : "the cells cannot deliver the hover power",
      detail: sag.feasible ? e.warnings[0] : sag.detail, thrustPerRotorN, rpm: r.rpm, rho,
    };
  }

  const busPowerW = N * e.busPowerW + declared.avionicsPowerW;  // @formula FORMULA-WEIGHT-102
  const busPowerW_p90 = N * e.busPowerW_p90 + declared.avionicsPowerW;  // @formula FORMULA-WEIGHT-103
  const busPowerW_p10 = N * e.busPowerW_p10 + declared.avionicsPowerW;  // @formula FORMULA-WEIGHT-104

  return {
    feasible: true, rho, thrustPerRotorN,
    rpm: r.rpm, rotorMode: r.mode,
    shaftPowerW: shaft.powerW,
    figureOfMerit: figureOfMerit(sel.propeller, r.rpm).fm,
    discLoadingNM2: discLoading(sel.propeller, r.rpm, rho).discLoadingNM2,
    motor: mp, motorLimits: ml,
    esc: e, escLimits: escLimitStatus(sel.esc, e, { cells: sel.packCells }),
    busPowerW, busPowerW_p10, busPowerW_p90, ...cellPower(sag, packV, busPowerW, busPowerW_p10, busPowerW_p90),
    specificPowerWPerKg: busPowerW / massKg,
    warnings,
  };
}

/* Available static thrust — the ceiling the thrust-to-weight check is made
   against — at the LOWER of two speeds: the propeller's last measured rpm, and
   the rpm at which the motor needs the whole of the pack's LOADED voltage, every
   rotor at full and the avionics on (duty 1, `packVoltageRpm`; N-195, N-197). */
export function maxThrustPerRotorN(sel, rho, load = {}) {
  const pts = sel.propeller.static, edgeRpm = pts[pts.length - 1][0], L = ceilingLoad(sel, load);
  const v = packVoltageRpm(sel, rho, edgeRpm, L), maxRpm = v.rpm ?? edgeRpm;
  const t = staticThrustN(sel.propeller, maxRpm, rho);
  const shaft = staticShaftPowerW(sel.propeller, maxRpm, rho);
  const mc = motorConstants(sel.motor);
  const mp = motorPointFromShaftPower(mc, { shaftPowerW: shaft.powerW, rpm: maxRpm });
  const ml = limitStatus(mc, mp), pk = L.at(mp);
  return {
    thrustN: t.thrustN, atRpm: maxRpm, edgeRpm, voltageLimited: v.rpm != null, dutyAtEdge: v.dutyAtEdge,
    limitedBy: v.rpm != null ? v.reason : ml.current.within === false ? "motor continuous current rating"
      : "the propeller's maximum MEASURED rpm — not a physical ceiling, the edge of the data",
    motorCurrentA: mp.currentA, motorLimits: ml, pack: pk, packCurrentA: pk.feasible ? pk.currentA : null,
  };
}

/* THE CLOSURE. */
export function sizeDrone({ mission, selection, declared, options = {} }) {
  requireDeclared(declared);
  const { payloadKg, hoverEnduranceMin } = mission;
  if (!(payloadKg >= 0)) throw new Error(`sizing: payload must be >= 0, got ${payloadKg}`);
  if (!(hoverEnduranceMin > 0)) throw new Error(`sizing: endurance must be positive`);

  const rho = options.rho ?? (options.altitudeM != null ? isaDensity(options.altitudeM) : RHO_SEA_LEVEL);
  const N = selection.rotors;
  if (!(N >= 3)) throw new Error(`sizing: a multirotor needs at least 3 rotors, got ${N}`);

  const um = unitMass(selection);
  if (um.totalKg == null)
    return { status: "infeasible", reason: "a component mass is not published",
             detail: um.warnings.join("; "), massBreakdown: null };

  const pack = normalisePack(selection.battery);
  const pe = packEnergyWh(pack);
  if (pe.wh == null)
    return { status: "infeasible", reason: "pack energy is not established",
             detail: pe.warnings[0], massBreakdown: null };
  const packMassKg = (pack.massG ?? null) == null ? null : pack.massG / 1000;  // @formula FORMULA-WEIGHT-105
  if (packMassKg == null) return { status: "infeasible", reason: "pack mass is not published",
             detail: `${pack.model} publishes no mass`, massBreakdown: null };
  const pm = powerModuleMass(selection.powerModule); if (pm.kg == null) return { status: "infeasible", reason: pm.reason, detail: pm.detail, massBreakdown: null };

  const fixed = payloadKg + declared.structureMassKg + declared.avionicsMassKg + N * um.totalKg + pm.kg;  // @formula FORMULA-WEIGHT-106

  const tol = options.toleranceKg ?? 1e-4;  // @formula FORMULA-WEIGHT-107
  const maxIter = options.maxIterations ?? 200;
  const damping = options.damping ?? 0.5;
  const history = [];

  /* START FROM THE AIRFRAME WITH NO BATTERY.

     This used to start at `fixed + one pack`, which for any design that
     needs exactly one pack is ALREADY THE ANSWER — the first evaluation
     returned the same mass it was given, the loop stopped, and the
     convergence history had a single entry. That is not a converged
     fixed point, it is a fixed point that was assumed. It demonstrates
     nothing about whether the map contracts, and it made the studio's
     convergence plot a single dot.

     `fixed` is the unambiguous lower bound: the aircraft carrying no
     energy at all. It presumes nothing about the pack count, so the
     iteration has to actually find it, and the trajectory it traces is
     evidence rather than decoration. */
  let m = fixed;
  let last = null, status = "diverged", packs = 1;

  for (let i = 0; i < maxIter; i++) {
    const ev = evaluateAtMass(m, selection, declared, { rho, packs });
    if (!ev.feasible) {
      return { status: "infeasible", reason: ev.reason, detail: ev.detail,
               iterations: i, history, evaluation: ev, massBreakdown: null };
    }
    /* Energy the mission needs, then how many whole packs that is. The
       ceiling is what makes this a step function rather than a smooth
       map, so the iteration can cycle between two pack counts — handled
       below by detecting the cycle instead of pretending it converged. */
    const needWh = ev.cellPowerW * (hoverEnduranceMin / 60) / declared.usableFraction;  // @formula FORMULA-WEIGHT-108
    packs = Math.max(1, Math.ceil(needWh / pe.wh));  // @formula FORMULA-WEIGHT-109
    const mNew = fixed + packs * packMassKg;  // @formula FORMULA-WEIGHT-110
    history.push({ iteration: i, massKg: m, busPowerW: ev.busPowerW, cellPowerW: ev.cellPowerW, needWh, packs, massNextKg: mNew });

    if (Math.abs(mNew - m) < tol) {
      /* Re-evaluate AT the converged mass. `ev` was computed at the
         previous iterate, which differs from mNew by less than the
         tolerance but is not the same number — and reporting a hover
         state that belongs to a slightly different aircraft than the
         mass beside it is exactly the kind of quiet inconsistency the
         identity checks exist to catch. */
      m = mNew; last = evaluateAtMass(m, selection, declared, { rho, packs });
      if (!last.feasible)
        return { status: "infeasible", reason: last.reason, detail: last.detail,
                 iterations: history.length, history, evaluation: last, massBreakdown: null };
      status = "converged"; break;
    }
    if (!Number.isFinite(mNew) || mNew > 1e5) { status = "diverged"; break; }
    /* A two-cycle between pack counts is a real outcome, not a failure to
       converge: the design sits exactly on a pack boundary. Report the
       heavier of the two, because that is the one that meets the mission. */
    if (history.length >= 4) {
      const h = history.slice(-4).map((x) => x.packs);
      if (h[0] === h[2] && h[1] === h[3] && h[0] !== h[1]) {
        packs = Math.max(h[0], h[1]);
        m = fixed + packs * packMassKg;  // @formula FORMULA-WEIGHT-111
        last = evaluateAtMass(m, selection, declared, { rho, packs });
        status = "converged-on-pack-boundary";
        break;
      }
    }
    m = m + damping * (mNew - m);  // @formula FORMULA-WEIGHT-112
  }

  if (!last) {
    const ev = evaluateAtMass(m, selection, declared, { rho, packs });
    if (!ev.feasible)
      return { status: "infeasible", reason: ev.reason, detail: ev.detail, history, massBreakdown: null };
    last = ev;
  }

  /* ── The mission is met only if all six of these hold ────────────── */
  const energy = usableEnergyWh(pack, { usableFraction: declared.usableFraction, packs });
  const end = enduranceMin({ usableWh: energy.usableWh, powerW: last.cellPowerW });
  const endP10 = enduranceMin({ usableWh: energy.usableWh, powerW: last.cellPowerW_p90 });
  const endP90 = enduranceMin({ usableWh: energy.usableWh, powerW: last.cellPowerW_p10 });

  const maxT = maxThrustPerRotorN(selection, rho, { avionicsPowerW: declared.avionicsPowerW, packs });
  const twAvailable = (maxT.thrustN * N) / (m * G);  // @formula FORMULA-MISC-022
  const packDischarge = dischargeLimitStatus(pack, last.esc.busCurrentA * N / packs);  // @formula FORMULA-MISC-023
  const powerModule = powerModuleStatus(selection.powerModule, { cells: selection.packCells,
    hoverCurrentA: last.pack.currentA, ceilingCurrentA: maxT.packCurrentA });

  const checks = {
    enduranceMet: end.minutes >= hoverEnduranceMin,
    thrustToWeightMet: twAvailable >= declared.thrustToWeightRequired,
    motorWithinLimits: last.motorLimits.current.within !== false,
    escWithinLimits: last.escLimits.withinPublishedLimits !== false,
    packWithinLimits: packDischarge.within !== false,
    powerModuleWithinLimits: powerModule.within !== false,
  };
  const meetsMission = Object.values(checks).every((v) => v === true);

  return {
    status, meetsMission, checks,
    massKg: m,
    massBreakdown: Object.freeze({
      payloadKg, structureKg: declared.structureMassKg, avionicsKg: declared.avionicsMassKg,
      propulsionKg: N * um.totalKg, batteryKg: packs * packMassKg, powerModuleKg: pm.kg,
      perUnit: um, packs, packMassKg,
      payloadFraction: payloadKg / m, batteryFraction: (packs * packMassKg) / m,
      structureFraction: declared.structureMassKg / m,
    }),
    rho, rotors: N,
    hover: last,
    endurance: Object.freeze({
      minutes: end.minutes, minutesP10: endP10.minutes, minutesP90: endP90.minutes,
      requiredMin: hoverEnduranceMin, usableWh: energy.usableWh, totalWh: energy.totalWh,
      usableFraction: declared.usableFraction, assumes: end.assumes,
      band: "P10/P90 come from the ESC layer's measured joint-residual band, which is "
          + "the only uncertainty in this chain derived from measurement rather than declared",
    }),
    thrustToWeight: Object.freeze({
      available: twAvailable, required: declared.thrustToWeightRequired,
      maxThrustPerRotorN: maxT.thrustN, atRpm: maxT.atRpm, limitedBy: maxT.limitedBy,
      edgeRpm: maxT.edgeRpm, voltageLimited: maxT.voltageLimited, dutyAtEdge: maxT.dutyAtEdge,
      hoverThrottleFraction: last.thrustPerRotorN / maxT.thrustN,
      packVoltageV: maxT.pack.voltageV, packSagV: maxT.pack.feasible ? maxT.pack.printedV - maxT.pack.voltageV : null,
      packCurrentA: maxT.packCurrentA,
    }),
    packDischarge, powerModule,
    iterations: history.length, history,
    warnings: Object.freeze([...new Set([...um.warnings, ...(pe.warnings ?? []), ...last.warnings,
      ...(last.pack.modelled ? [] : [SAG_NOT_MODELLED])])]),
  };
}

/* THE PACK-VOLTAGE CEILING (N-195). The thrust ceiling above used to be the
   edge of the propeller data alone, so the thrust-to-weight check could pass
   at a speed the pack cannot drive: on 4S the default motor reported 3.56
   against a drivable 1.46. The ESC point already refuses a duty above 1
   (esc.js, "An ESC steps down, never up"); this applies the same rule, at
   the same printed pack voltage the hover point is sized at, to the ceiling.

   Duty is taken from `escPoint` itself, so the rule is the engine's, not a
   copy. The first crossing is found by walking the measured rpm points
   upward and bisecting the first bracket in which the duty passes 1, so a
   duty that is not monotonic in rpm cannot hide a lower crossing. If even
   the lowest measured speed needs more than the pack, no measured speed is
   drivable: the ceiling is that lowest point and the reason says so — a
   converged design never gets here, because its hover point is measured
   and drivable.

   Since CHG-080 (N-197) the voltage is the pack's LOADED voltage at that
   speed: every rotor at it and the avionics on, through the cells' published
   DC resistance (`packLoad`). A speed the cells cannot power at all counts
   as undrivable. With no published resistance it is the printed voltage, as
   before, and the reason says which it was. */
function packVoltageRpm(sel, rho, edgeRpm, L) {
  const mc = motorConstants(sel.motor), V = sel.packVoltageV, at = (rpm) => motorPointFromShaftPower(mc, {
    shaftPowerW: staticShaftPowerW(sel.propeller, rpm, rho).powerW, rpm });
  const duty = (rpm) => { const mp = at(rpm), pk = L.at(mp);
    return pk.feasible ? escPoint(mp, { packVoltageV: pk.voltageV }).duty : Infinity; };
  const dutyAtEdge = duty(edgeRpm);
  if (dutyAtEdge <= 1) return { rpm: null, dutyAtEdge, reason: null };
  const rpms = sel.propeller.static.map((p) => p[0]);
  if (duty(rpms[0]) > 1)
    return { rpm: rpms[0], dutyAtEdge, reason: `the pack's ${V.toFixed(1)} V cannot drive even the `
      + `lowest measured speed (${rpms[0]} rpm); the ceiling is that speed and is not reachable` };
  let lo = rpms[0], hi = edgeRpm;
  for (let i = 1; i < rpms.length; i++) if (duty(rpms[i]) > 1) { lo = rpms[i - 1]; hi = rpms[i]; break; }
  for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (duty(m) > 1) hi = m; else lo = m; }
  const pk = L.at(at(lo));
  if (!pk.modelled) return { rpm: lo, dutyAtEdge, reason: `the pack's printed ${V.toFixed(1)} V — the motor needs the `
    + `whole of it (duty 1) at ${lo.toFixed(0)} rpm, below the ${edgeRpm} rpm edge of the propeller data` };
  return { rpm: lo, dutyAtEdge, reason: `the pack's ${pk.voltageV.toFixed(1)} V under load (printed ${V.toFixed(1)} V, less `
    + `${pk.sagV.toFixed(2)} V across its cells' published DC resistance) — the motor needs the whole of it (duty 1) `
    + `at ${lo.toFixed(0)} rpm, below the ${edgeRpm} rpm edge of the propeller data` };
}

/* THE PACK UNDER LOAD (N-197, CHG-080): the battery layer's loaded voltage
   (battery.js `loadedPackVoltage`, Dai et al. 2019 Eq. 36) for N rotors at
   one motor point plus the declared avionics. The power is summed rotor by
   rotor, avionics first, in the order flight-energy.js `packPoint` sums it,
   so the hover the Fly tab draws is this one to the bit. */
function packLoad(sel, mp, N, avionicsPowerW, resistanceOhm) {
  return loadedPackVoltage({ printedV: sel.packVoltageV, resistanceOhm, powerAtV: (V) => {
    const b = escPoint(mp, { packVoltageV: V, escEntry: sel.esc }).busPowerW;
    let p = avionicsPowerW;
    for (let i = 0; i < N; i++) p += b;
    return p;
  } });
}
function ceilingLoad(sel, load) {
  const R = batteryResistanceOhm(sel.battery, load.packs ?? 1), av = load.avionicsPowerW ?? 0;
  return { resistanceOhm: R, at: (mp) => packLoad(sel, mp, sel.rotors, av, R) };
}

/* The power the cells give, bus power x printed / loaded voltage: the bus
   power plus the I^2 R heat in the cells (Dai Eq. 42's first factor). It is
   the power the endurance and the pack count are drawn at. The P10/P90 band
   is the ESC layer's, taken at the median's loaded voltage. */
function cellPower(sag, V, bus, p10, p90) {
  const k = sag.printedV / V;
  return { cellPowerW: bus * k, cellPowerW_p10: p10 * k, cellPowerW_p90: p90 * k,
    pack: Object.freeze({ printedV: sag.printedV, voltageV: V, sagV: sag.printedV - V, resistanceOhm: sag.resistanceOhm,
      modelled: sag.modelled, currentA: bus / V, cellLossW: bus * k - bus, efficiency: V / sag.printedV }) };
}

export const SAG_NOT_MODELLED = "the cells publish no DC resistance, so the pack is taken at its printed voltage "
  + "under load: its sag, and the heat it loses in the cells, are not modelled (N-197)";
