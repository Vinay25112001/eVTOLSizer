/* =====================================================================
   REPORT DERIVATIONS — the worked equations of the exported report
   =====================================================================
   WHY THIS FILE EXISTS (CHG-013; findings F-06, F-07, F-R15)
   The report used to re-derive its intermediate values with its own
   constants and its own simplified formulas: a standard-day atmosphere
   when the engine sized on a hot-and-high day, a fixed-CL wing when the
   engine sizes by wing loading, the mission range where the engine flies
   mission + reserve, a hover power with no download and sea-level
   density, a flat 13 % climb L/D penalty the engine no longer applies, a
   CG built from fixed fractions the engine replaced, and more. Each of
   those printed an equation whose own numbers did not produce the answer
   printed beside it, because the answer was the engine's.
   validation/report-closure.mjs found 11 such equations on the default
   design and more on the others (Mach +3.5 % at ISA+20, Round-1 MTOW
   -22..-30 %, cruise power +40..+46 %, cruise time -75 %, ...).

   THE RULE NOW
   Every number inside a worked equation is one of
     - an input the engine actually used: SR.drv.inp is the engine's own
       resolved input object, AFTER the mission basis and the sizing day
       (the raw parameters the report is called with are not it);
     - a value the engine computed: SR, or the SR.drv trace, which holds
       references to the engine's intermediates and does no arithmetic;
     - arithmetic printed in the equation itself.
   The answer is always the engine's. validation/report-closure.mjs
   recomputes every printed equation from its printed numbers and fails if
   any does not reproduce its printed answer within printing precision, so
   a formula here that drifts from the engine's shows up as an equation
   that does not add up.

   CONVENTIONS
   Equations are in SI whatever the display units. A value is printed with
   no more decimals than the engine stores it with (SR rounds most outputs
   at its return), otherwise the closure bound would be tighter than the
   number printed. Verdicts (✓/✗) go in the note, never inside the LaTeX,
   and each comes from the same comparison the engine makes.
   ===================================================================== */
import { G0, T0, LAPSE, R_GAS, GAMMA, MU0, P0, FUSELAGE_RAYMER_MIN_FINENESS } from "../engine/constants.js";
import { SIZING_DAYS } from "../engine/atmosphere.js";
import { WING_LOADING_DEFAULT_NM2, CL_CRUISE_MAX_DEFAULT } from "../engine/wing.js";
import { smBandText, smStatus } from "../lib/wing-borne.js";
import { reserveSpeedFactor } from "../lib/designfile.js";
import { PACK_CELL } from "../engine/battery-thermal.js";

const L = String.raw;
const num = (v) => typeof v === "number" && Number.isFinite(v);
/* Fixed decimals; "—" for a value that does not exist (never "undefined"). */
const x = (v, d) => (num(v) ? v.toFixed(d) : "—");
/* Scientific notation for very small or very large values: m × 10^e. */
function sci(v, s = 5) {
  if (!num(v) || v === 0) return x(v, s);
  let e = Math.floor(Math.log10(Math.abs(v)));
  if (Math.abs(+(v / 10 ** e).toFixed(s - 1)) >= 10) e += 1;
  return `${(v / 10 ** e).toFixed(s - 1)}\\times10^{${e}}`;
}
/* "+ 20" or "- 5": a signed term that the arithmetic reader can follow. */
const plus = (v, d) => (v < 0 ? `- ${x(-v, d)}` : `+ ${x(v, d)}`);
/* ISA pressure exponent g0/(L·R), printed to enough digits that its
   rounding is far below any printed answer's last digit. */
const P_EXP = G0 / (LAPSE * R_GAS);
const P_EXP_S = P_EXP.toFixed(6);

/* Engine-resolved quantities used by several sections. */
export function derivationBasis(SR) {
  const d = SR?.drv || {};
  const pe = d.inp || {};
  const hasWing = d.hasWing !== false && num(SR?.Swing) && SR.Swing > 0;
  const N = pe.nPropHover;
  const Sref = Math.max(d.S_ws || 0, d.S_cl || 0);        // exact wing area the engine sized
  const etaCr = hasWing ? pe.etaSys : d.etaRotorborne;   // engine.js: etaCr_i
  const W = SR.MTOW * G0;
  return { d, pe, hasWing, N, Sref, etaCr, W };
}

export function reportDerivations(SR, h) {
  const { eq, sec, row, table, R } = h;
  /* Without the engine's trace every worked equation would fall back to
     guesses, which is the defect this module removes. runSizing always
     returns the trace, so this only fires on a result from somewhere else. */
  if (!SR?.drv?.inp) throw new Error("Report export needs a result straight from runSizing (it carries the derivation trace SR.drv). Re-run the sizing, then export.");
  const B = derivationBasis(SR);
  const { d, pe, hasWing, N, Sref, etaCr } = B;
  const out = {};
  const V = pe.vCruise;
  const Vt = pe.tipSpeed ?? SR.TipSpd;                     // engine.js: TipSpd = p.tipSpeed ?? 167.64
  const Wn = x(B.W, 1);                                    // W = MTOW·g0, N

  /* ── 2. ATMOSPHERE — the day the engine sized on ─────────────────── */
  {
    const hCr = Math.max(0, pe.cruiseAlt || 0), dT = pe.deltaISA || 0, hF = pe.fieldElev || 0;
    const hHov = Math.max(0, hF + (pe.hoverHeight || 15.24));
    const day = SIZING_DAYS[pe.sizingDay];
    const Pcr = P0 * Math.pow((T0 - LAPSE * hCr) / T0, P_EXP);
    const Phv = P0 * Math.pow((T0 - LAPSE * hHov) / T0, P_EXP), Thv = T0 - LAPSE * hHov + dT;
    const Tcr = x(d.Tcr, 2);
    out.atmo = `
  <p>Sizing day: <b>${day ? day.label : `ISA${dT >= 0 ? "+" : ""}${dT} °C`}</b>${day ? ` (${day.src})` : ""}.
  Cruise at h<sub>cr</sub> = ${x(hCr, 0)} m; vertiport at ${x(hF, 0)} m; hover ${x(hHov - hF, 2)} m above it.
  Temperature is offset by ΔT<sub>ISA</sub> = ${x(dT, 0)} K at constant pressure, as the engine does
  (engine/atmosphere.js, makeISA).</p>
  ${eq(L`T_{cr} = T_0 - L\,h_{cr} + \Delta T = 288.15 - 0.0065\times ${x(hCr, 1)} ${plus(dT, 1)} = ${Tcr}\text{ K}`, "Temperature at cruise altitude")}
  ${eq(L`p_{cr} = p_0\left(\frac{T_0 - L\,h_{cr}}{T_0}\right)^{g_0/(L R)} = 101325\left(\frac{288.15 - 0.0065\times ${x(hCr, 1)}}{288.15}\right)^{${P_EXP_S}} = ${x(Pcr, 1)}\text{ Pa}`, "Pressure at cruise altitude (ISA troposphere; ΔT does not change pressure)")}
  ${eq(L`\rho_{cr} = \frac{p_{cr}}{R\,T_{cr}} = \frac{${x(Pcr, 1)}}{287.05287\times ${Tcr}} = ${x(SR.rhoCr, 5)}\text{ kg/m}^3`, "Density at cruise — ideal gas")}
  ${eq(L`a_{cr} = \sqrt{\gamma R T_{cr}} = \sqrt{1.4\times 287.05287\times ${Tcr}} = ${x(SR.aCr, 2)}\text{ m/s}`, "Speed of sound at cruise")}
  ${eq(L`\mu_{cr} = \mu_0\left(\frac{T_{cr}}{T_0}\right)^{0.75} = 1.789\times10^{-5}\left(\frac{${Tcr}}{288.15}\right)^{0.75} = ${sci(d.muCr, 5)}\text{ Pa s}`, "Dynamic viscosity — power law (engine/atmosphere.js)")}
  ${eq(L`M_{cr} = \frac{V_{cr}}{a_{cr}} = \frac{${x(V, 2)}}{${x(SR.aCr, 2)}} = ${x(SR.Mach, 4)}`, "Cruise Mach number")}
  ${eq(L`T_{hov} = 288.15 - 0.0065\times ${x(hHov, 2)} ${plus(dT, 1)} = ${x(Thv, 2)}\text{ K},\quad p_{hov} = 101325\left(\frac{288.15 - 0.0065\times ${x(hHov, 2)}}{288.15}\right)^{${P_EXP_S}} = ${x(Phv, 1)}\text{ Pa}`, "Hover condition: vertiport elevation + hover height")}
  ${eq(L`\rho_{hov} = \frac{p_{hov}}{R\,T_{hov}} = \frac{${x(Phv, 1)}}{287.05287\times ${x(Thv, 2)}} = ${x(SR.rhoHov, 5)}\text{ kg/m}^3`, "Hover density — sizes hover power")}`;
  }

  /* ── WING AREA (section 5 and D5) — engine/wing.js wingArea() ───────── */
  {
    const Lreq = x(d.Lreq, 1), q = x(d.qCr, 2);
    if (!hasWing) out.wingArea = `<p>No wing: this layout is rotor-borne in cruise, so no wing is sized.</p>`;
    else if (pe.wingSizedBy === "cl")
      out.wingArea = eq(L`S_w = \frac{W}{q_{cr}\,C_{L,des}} = \frac{${Lreq}}{${q}\times ${x(pe.clDesign, 3)}} = ${x(SR.Swing, 2)}\text{ m}^2`, "Wing area — legacy fixed cruise C<sub>L</sub> (design file set wingSizedBy = \"cl\")");
    else {
      const WS = pe.wingLoadingNm2 ?? WING_LOADING_DEFAULT_NM2, CLm = pe.clCruiseMax ?? CL_CRUISE_MAX_DEFAULT;
      out.wingArea = eq(L`S_w = \max\left(\frac{W}{(W/S)_{des}},\,\frac{W}{q_{cr}\,C_{L,max,cr}}\right) = \max\left(\frac{${Lreq}}{${x(WS, 1)}},\,\frac{${Lreq}}{${q}\times ${x(CLm, 3)}}\right) = ${x(SR.Swing, 2)}\text{ m}^2`,
        `Wing area — the larger of the design wing loading and the cruise-C<sub>L</sub> ceiling; governed by: ${SR.wingAreaDriver ?? (d.S_cl > d.S_ws ? "cruise-CL ceiling" : "design wing loading")}`);
    }
  }

  /* ── D1. ROUND 1 ──────────────────────────────────────────────────── */
  {
    const Rtot = pe.range;                                  // km: mission + reserve distance
    const bf = (G0 * Rtot * 1000) / (pe.LD * pe.etaSys * pe.sedCell * 3600);
    const closes = SR.r1Converged === true;
    out.sd1 = sec("iter1", "D1. Round 1 — Initial MTOW Estimate (Simplified Range-Energy Method)", `
  <p>Round 1 is a first guess for Round 2 and is not the answer. It uses the total distance the engine sizes for,
  R<sub>total</sub> = mission ${x(SR.missionRange, 1)} km + reserve ${x(SR.reserveDistKm, 1)} km = ${x(Rtot, 3)} km,
  the target L/D input, and the empty-weight fraction f<sub>EW</sub> = ${x(d.ewf, 3)}. Starting from 2177 kg, it repeats
  MTOW ← m<sub>pay</sub> + (f<sub>EW</sub> + f<sub>bat</sub>)·MTOW until successive values agree to the solver tolerance
  (${SR.itersR1 ?? "—"} iterations${closes ? "" : "; <b>it stopped at a bound</b>, so the closed form below does not apply"}).</p>
  ${eq(L`f_{bat} = \frac{g_0\,R_{total}}{(L/D)\,\eta_{sys}\,\mathrm{SED}_{cell}\times 3600} = \frac{9.80665\times ${x(Rtot, 3)}\times 1000}{${x(pe.LD, 2)}\times ${x(pe.etaSys, 3)}\times ${x(pe.sedCell, 1)}\times 3600} = ${x(bf, 6)}`, "Range-energy battery mass fraction")}
  ${closes ? eq(L`\text{MTOW}_1 = \frac{m_{pay}}{1 - f_{EW} - f_{bat}} = \frac{${x(pe.payload, 1)}}{1 - ${x(d.ewf, 3)} - ${x(bf, 6)}} = ${x(SR.MTOW1, 2)}\text{ kg}`, "Fixed point of the Round-1 iteration") : ""}
  ${table(["Quantity", "Formula / Value", "Result", "Unit"], [
    row("Battery fraction", "g₀·R<sub>total</sub> / [(L/D)·η<sub>sys</sub>·SED·3600]", x(bf, 6), ""),
    row("Empty weight (R1)", "f<sub>EW</sub> × MTOW₁", R.mass(d.ewf * SR.MTOW1), R.massU),
    row("Battery mass (R1)", "f<sub>bat</sub> × MTOW₁", R.mass(bf * SR.MTOW1), R.massU),
    row("Payload", "input", R.mass(pe.payload), R.massU),
    row("MTOW Round 1", "m<sub>pay</sub> + W<sub>e</sub> + W<sub>bat</sub>", R.mass(SR.MTOW1), R.massU),
  ])}`);
  }

  /* ── D2. ROUND 2 — phase geometry, final-iteration powers, battery ─── */
  {
    const flat = pe.flatClimbPenalty === true;
    const descInput = pe.descentAngle != null && pe.descentAngle > 0;
    const kRes = reserveSpeedFactor(pe);
    const hops = d.hops;
    const regen = pe.regenDescent === true;
    const etaName = hasWing ? L`\eta_{sys}` : L`\eta_{rb}`;
    const sp = pe.spBattery ?? (SR.sedEffUsable * (pe.maxCRate ?? 4.0) / 1000);
    const isTE = SR.powertrain === "turboelectric";
    const peuk = SR.cRateSizing != null ? `Peukert δ<sub>C</sub> = 1 − x<sup>−(k−1)</sup> at x = ${x(SR.cRateSizing, 2)} C, k = ${SR.peukertK ?? 1.05} [NDARC TP-2015-218751 ch.26]` : "no derate on this basis";
    out.battEqs = isTE ? `<p>Turboelectric powertrain: the battery is sized by the engine-out hover requirement (${x(SR.Wbat, 1)} kg), not by the dual constraint.</p>` : `
  ${eq(L`\mathrm{SED}_{eff} = \mathrm{SED}_{cell}\,(1-\delta_C) = ${x(pe.sedCell, 1)}\times(1-${x(SR.cRateDerate, 6)}) = ${x(SR.sedEffUsable, 1)}\text{ Wh/kg}`, `Specific energy after the C-rate derate — ${SR.sedBasis === "packUsable" ? "pack-usable basis: no derate" : peuk}`)}
  ${eq(L`W_E = \frac{E_{total}\times 1000}{(1-\mathrm{SoC}_{min})\,\mathrm{SED}_{eff}\,\eta_B} = \frac{${x(SR.Etot, 3)}\times 1000}{(1-${x(SR.sedBasis === "packUsable" ? 0 : pe.socMin, 3)})\times ${x(SR.sedEffUsable, 1)}\times ${x(SR.etaBatEffective, 4)}} = ${x(SR.WE_kg, 1)}\text{ kg}`, "Energy-limited battery mass (η<sub>B</sub> is the discharge efficiency as applied)")}
  ${eq(L`W_P = \frac{P_{hov}}{SP_{bat}} = \frac{${x(SR.Phov, 2)}}{${x(sp, 4)}} = ${x(SR.WP_kg, 1)}\text{ kg}`, pe.spBattery != null ? "Power-limited battery mass (specific power input, kW/kg)" : `Power-limited battery mass; SP = SED<sub>eff</sub>·C<sub>max</sub>/1000 = ${x(sp, 4)} kW/kg with C<sub>max</sub> = ${x(pe.maxCRate ?? 4.0, 1)}`)}
  ${eq(L`W_{bat} = \max(W_E,\,W_P) = \max(${x(SR.WE_kg, 1)},\,${x(SR.WP_kg, 1)}) = ${x(SR.Wbat, 2)}\text{ kg}`, `Dual constraint — ${SR.battPowerLimited ? "power" : "energy"} governs`)}`;
    out.sd2 = sec("iter2", "D2. Round 2 — Coupled MTOW + Energy Convergence", `
  <p>Round 2 couples weight closure to the full mission. For each MTOW trial it recomputes the geometry, the drag polar,
  every phase power and time, the energy and the battery, and updates MTOW until it converges
  (${SR.itersR2 ?? "—"} iterations from MTOW<sub>1</sub> = ${x(SR.MTOW1, 2)} kg). The values below are the engine's, from its
  final iteration.</p>
  <p><strong>Phase geometry.</strong></p>
  ${eq(L`V_{cl} = \frac{\dot h}{\sin\gamma_{cl}} = \frac{${x(d.RoC, 3)}}{\sin(${x(d.clAng, 2)}^\circ)} = ${x(d.Vcl, 3)}\text{ m/s}`, "Climb speed from rate of climb and climb angle")}
  ${flat
    ? eq(L`(L/D)_{cl} = (1-0.13)\,(L/D)_{cr} = 0.87\times ${x(d.LDcr, 4)} = ${x(d.LDcl, 4)}`, "Climb L/D — legacy flat 13 % penalty (flatClimbPenalty set)")
    : eq(L`(L/D)_{cl} = \frac{C_L}{C_{D_0}+C_L^2/(\pi\,AR\,e)},\quad C_L = \frac{W\cos\gamma_{cl}}{q\,S_w} \;\Rightarrow\; (L/D)_{cl} = ${x(d.LDcl, 4)}`, hasWing ? "Climb L/D from the aircraft's own drag polar at V<sub>cl</sub>, γ<sub>cl</sub>, at the mid-climb density" : "Rotor-borne: no wing polar, so the rotor-borne L/D is used")}
  ${descInput
    ? eq(L`\gamma_{dc} = ${x(d.desAng, 4)}^\circ`, "Descent angle — input")
    : eq(L`\gamma_{dc} = \arctan\left(\frac{1}{(L/D)_{cr}}\right) = \arctan\left(\frac{1}{${x(d.LDcr, 5)}}\right) = ${x(d.desAng, 4)}^\circ`, "Descent angle — glide angle at the cruise L/D")}
  ${eq(L`V_{dc} = V_{cr} = ${x(d.Vdc, 2)}\text{ m/s},\quad \dot h_{dc} = V_{dc}\sin\gamma_{dc} = ${x(d.Vdc, 2)}\sin(${x(d.desAng, 4)}^\circ) = ${x(d.RoD, 5)}\text{ m/s}`, "Descent at cruise speed (AIAA 2023-0548); the sink rate follows from the angle")}
  ${eq(L`(L/D)_{dc} = ${x(d.LDdc, 5)}`, flat ? "Descent L/D = climb L/D (legacy flat penalty)" : "Descent L/D from the drag polar at V<sub>dc</sub>, −γ<sub>dc</sub>")}
  ${eq(L`V_{res} = ${x(kRes, 2)}\,V_{cr} = ${x(kRes, 2)}\times ${x(V, 2)} = ${x(d.Vres, 3)}\text{ m/s}`, kRes === 1 ? "Reserve flown at cruise speed (input)" : "Reserve loiter speed, 0.76 × cruise (best endurance)")}
  ${eq(L`h_{climb} = \max(0,\,h_{cr} - h_{field} - h_{hov}) = \max(0,\,${x(pe.cruiseAlt, 1)} - ${x(pe.fieldElev || 0, 1)} - ${x(pe.hoverHeight, 2)}) = ${x(d.climbH, 2)}\text{ m}`, "Height climbed above the hover point")}
  ${eq(L`d_{cl} = \frac{h_{climb}}{\tan\gamma_{cl}} = \frac{${x(d.climbH, 2)}}{\tan(${x(d.clAng, 2)}^\circ)} = ${x(d.ClimbR, 1)}\text{ m},\quad d_{dc} = \frac{h_{climb}}{\tan\gamma_{dc}} = \frac{${x(d.climbH, 2)}}{\tan(${x(d.desAng, 4)}^\circ)} = ${x(d.DescR, 1)}\text{ m}`, "Climb and descent ground distances")}
  ${eq(L`d_{res} = V_{res}\,t_{res} = ${x(d.Vres, 3)}\times ${x(d.tres_s, 0)} = ${x(d.reserveDistM, 1)}\text{ m}`, "Reserve distance")}
  ${eq(L`d_{cr} = 1000\,R_{total} - n_{hops}(d_{cl}+d_{dc}) - d_{res} = 1000\times ${x(pe.range, 3)} - ${hops}\times(${x(d.ClimbR, 1)} + ${x(d.DescR, 1)}) - ${x(d.reserveDistM, 1)} = ${x(d.CruiseRange, 1)}\text{ m}`, `Cruise distance (${hops} hop${hops === 1 ? "" : "s"})`)}
  <p><strong>Final iteration (MTOW = ${x(SR.MTOW, 2)} kg, W = ${Wn} N).</strong></p>
  ${eq(L`T_{hov} = \frac{W}{1-k_{DL}} = \frac{${Wn}}{1-${x(SR.downloadFraction, 4)}} = ${x(d.T_hov, 1)}\text{ N}`, "Hover thrust including rotor download on the airframe")}
  ${eq(L`DL = \frac{T_{hov}}{N_{rot}\,\pi(D/2)^2} = \frac{${x(d.T_hov, 1)}}{${N}\times\pi(${x(d.Deff, 4)}/2)^2} = ${x(d.DL_hov, 2)}\text{ N/m}^2`, "Hover disk loading")}
  ${eq(L`P_{hov} = \kappa_{coax}\,\kappa_{twin}\,\frac{T_{hov}}{\eta_{hov}}\sqrt{\frac{DL}{2\rho_{hov}}}\div 1000 = ${x(d.kCoax, 4)}\times ${x(d.kTwin, 6)}\times\frac{${x(d.T_hov, 1)}}{${x(pe.etaHov, 3)}}\sqrt{\frac{${x(d.DL_hov, 2)}}{2\times ${x(SR.rhoHov, 5)}}}\div 1000 = ${x(SR.Phov, 2)}\text{ kW}`, "Hover power — momentum theory ÷ η<sub>hov</sub>, coaxial and twin-overlap factors, hover density")}
  ${eq(L`P_{cl} = \frac{W}{\eta_{sys}}\left(\dot h+\frac{V_{cl}}{(L/D)_{cl}}\right)\div 1000 = \frac{${Wn}}{${x(pe.etaSys, 3)}}\left(${x(d.RoC, 3)}+\frac{${x(d.Vcl, 3)}}{${x(d.LDcl, 4)}}\right)\div 1000 = ${x(SR.Pcl, 2)}\text{ kW}`, "Climb power")}
  ${eq(L`P_{cr} = \frac{W}{${etaName}}\,\frac{V_{cr}}{(L/D)_{cr}}\div 1000 = \frac{${Wn}}{${x(etaCr, 4)}}\times\frac{${x(V, 2)}}{${x(d.LDcr, 5)}}\div 1000 = ${x(SR.Pcr, 2)}\text{ kW}`, hasWing ? "Cruise power — the L/D is the aircraft's computed L/D, not the target input" : "Cruise power — rotor-borne, with the rotor-borne efficiency η<sub>rb</sub>")}
  ${eq(L`P_{dc,raw} = \frac{W}{\eta_{sys}}\left(-\dot h_{dc}+\frac{V_{dc}}{(L/D)_{dc}}\right)\div 1000 = \frac{${Wn}}{${x(pe.etaSys, 3)}}\left(-${x(d.RoD, 5)}+\frac{${x(d.Vdc, 2)}}{${x(d.LDdc, 5)}}\right)\div 1000 = ${x(d.PdcRaw, 4)}\text{ kW}`, "Descent power before the regeneration rule")}
  ${eq(regen ? L`P_{dc} = P_{dc,raw} = ${x(SR.Pdc, 2)}\text{ kW}` : L`P_{dc} = \max(0,\,P_{dc,raw}) = \max(0,\,${x(d.PdcRaw, 4)}) = ${x(SR.Pdc, 2)}\text{ kW}`, regen ? "Regeneration on: a negative descent power is credited" : "No regeneration: descent power is not allowed below zero")}
  ${eq(L`P_{res} = \frac{W}{${etaName}}\,\frac{V_{res}}{(L/D)_{cr}}\div 1000 = \frac{${Wn}}{${x(etaCr, 4)}}\times\frac{${x(d.Vres, 3)}}{${x(d.LDcr, 5)}}\div 1000 = ${x(SR.Pres, 2)}\text{ kW}`, "Reserve power")}
  ${out.battEqs}
  ${eq(L`\text{MTOW} = m_{pay} + W_e + W_{bat}${isTE ? L` + W_{fuel}` : ""} = ${x(pe.payload, 1)} + ${x(SR.Wempty, 2)} + ${x(SR.Wbat, 2)}${isTE ? ` + ${x(d.Wfuel, 2)}` : ""} = ${x(SR.MTOW, 2)}\text{ kg}`, "Weight closure at convergence")}`);
  }

  /* ── D3. MISSION TIMING — engine.js ground-speed timing ────────────── */
  {
    const hops = d.hops, vw = SR.headwindMS ?? 0;
    const tTO = pe.hoverTimeTakeoffS ?? SR.tto / hops, tLD = pe.hoverTimeLandingS ?? SR.tld / hops;
    const resMin = d.tres_s / 60;
    out.sd3 = sec("timing", "D3. Mission Phase Timing & Distance Analysis", `
  <p style="font-size:8.5pt;color:#64748b;font-style:italic;margin-bottom:8px">Equations in SI. Times use ground speed: the
  airspeed component along the ground minus the headwind (${x(vw, 1)} m/s), never below 1 m/s.</p>
  ${eq(L`t_{TO} = n_{hops}\,t_{hov,TO} = ${hops}\times ${x(tTO, 1)} = ${x(SR.tto, 1)}\text{ s}`, "Take-off hover time")}
  ${eq(L`t_{cl} = \frac{n_{hops}\,d_{cl}}{\max(1,\,V_{cl}\cos\gamma_{cl} - V_w)} = \frac{${hops}\times ${x(d.ClimbR, 1)}}{\max(1,\,${x(d.Vcl, 3)}\cos(${x(d.clAng, 2)}^\circ) - ${x(vw, 2)})} = ${x(SR.tcl, 1)}\text{ s}`, "Climb time")}
  ${eq(L`t_{cr} = \frac{d_{cr}}{\max(1,\,V_{cr} - V_w)} = \frac{${x(d.CruiseRange, 1)}}{\max(1,\,${x(V, 2)} - ${x(vw, 2)})} = ${x(SR.tcr, 1)}\text{ s}`, "Cruise time (the reserve distance is already outside d<sub>cr</sub>)")}
  ${eq(L`t_{dc} = \frac{n_{hops}\,d_{dc}}{\max(1,\,V_{dc}\cos\gamma_{dc} - V_w)} = \frac{${hops}\times ${x(d.DescR, 1)}}{\max(1,\,${x(d.Vdc, 2)}\cos(${x(d.desAng, 4)}^\circ) - ${x(vw, 2)})} = ${x(SR.tdc, 1)}\text{ s}`, "Descent time")}
  ${eq(L`t_{ld} = n_{hops}\,t_{hov,LD} = ${hops}\times ${x(tLD, 1)} = ${x(SR.tld, 1)}\text{ s}`, "Landing hover time")}
  ${eq(L`t_{res} = 60\,t_{res,min} = 60\times ${x(resMin, 1)} = ${x(SR.tres, 1)}\text{ s}`, "Reserve time — time-based")}
  ${eq(L`T_{mission} = ${x(SR.tto, 1)} + ${x(SR.tcl, 1)} + ${x(SR.tcr, 1)} + ${x(SR.tdc, 1)} + ${x(SR.tld, 1)} + ${x(SR.tres, 1)} = ${x(SR.Tend, 1)}\text{ s}`, `Total mission time = ${x(SR.Tend / 60, 1)} min`)}
  ${table(["Phase", `Distance (${R.distU})`, `Airspeed (${R.speedU})`, "Duration (s)", "Duration (min)"], [
    row("Take-off (hover)", "—", "—", x(SR.tto, 0), x(SR.tto / 60, 1)),
    row("Climb", R.dist(hops * d.ClimbR / 1000), R.speed(d.Vcl), x(SR.tcl, 0), x(SR.tcl / 60, 1)),
    row("Cruise", R.dist(d.CruiseRange / 1000), R.speed(V), x(SR.tcr, 0), x(SR.tcr / 60, 1)),
    row("Descent", R.dist(hops * d.DescR / 1000), R.speed(d.Vdc), x(SR.tdc, 0), x(SR.tdc / 60, 1)),
    row("Landing (hover)", "—", "—", x(SR.tld, 0), x(SR.tld / 60, 1)),
    row("Reserve", R.dist(d.reserveDistM / 1000) + ` (${x(resMin, 0)} min)`, R.speed(d.Vres), x(SR.tres, 0), x(SR.tres / 60, 1)),
    row("<b>Total</b>", "<b>" + R.dist(pe.range) + "</b>", "—", "<b>" + x(SR.Tend, 0) + "</b>", "<b>" + x(SR.Tend / 60, 1) + "</b>"),
  ])}`);
  }

  /* ── D4. PHASE ENERGY ─────────────────────────────────────────────── */
  {
    const Emis = SR.Eto + SR.Ecl + SR.Ecr + SR.Edc + SR.Eld;
    const fRes = pe.reservePctMission ?? 0.10;
    const E = (name, P, t, Ev, note) => eq(L`E_{${name}} = P\,\frac{t}{3600} = ${x(P, 2)}\times\frac{${x(t, 1)}}{3600} = ${x(Ev, 3)}\text{ kWh}`, note);
    const cum = [SR.Eto, SR.Ecl, SR.Ecr, SR.Edc, SR.Eld, SR.Eres].reduce((a, v) => (a.push((a.at(-1) ?? 0) + v), a), []);
    const ph = [["Take-off", SR.Phov, SR.tto, SR.Eto], ["Climb", SR.Pcl, SR.tcl, SR.Ecl], ["Cruise", SR.Pcr, SR.tcr, SR.Ecr],
      ["Descent", SR.Pdc, SR.tdc, SR.Edc], ["Landing", SR.Phov, SR.tld, SR.Eld], ["Reserve", SR.Pres, SR.tres, SR.Eres]];
    out.sd4 = sec("phasecalc", "D4. Phase Power & Energy — Detailed Calculations", `
  <p>Energy per phase is power × time. The reserve is the larger of the timed reserve and ${x(fRes * 100, 0)} % of the mission energy.</p>
  ${E("TO", SR.Phov, SR.tto, SR.Eto, "Take-off energy")}
  ${E("cl", SR.Pcl, SR.tcl, SR.Ecl, "Climb energy")}
  ${E("cr", SR.Pcr, SR.tcr, SR.Ecr, "Cruise energy")}
  ${E("dc", SR.Pdc, SR.tdc, SR.Edc, "Descent energy")}
  ${E("ld", SR.Phov, SR.tld, SR.Eld, "Landing energy")}
  ${eq(L`E_{res} = \max\left(P_{res}\frac{t_{res}}{3600},\,f_{res}\,E_{mission}\right) = \max\left(${x(SR.Pres, 2)}\times\frac{${x(SR.tres, 1)}}{3600},\,${x(fRes, 3)}\times ${x(Emis, 3)}\right) = ${x(SR.Eres, 3)}\text{ kWh}`, "Reserve energy")}
  ${eq(L`E_{total} = ${x(SR.Eto, 3)}+${x(SR.Ecl, 3)}+${x(SR.Ecr, 3)}+${x(SR.Edc, 3)}+${x(SR.Eld, 3)}+${x(SR.Eres, 3)} = ${x(SR.Etot, 3)}\text{ kWh}`, "Total mission energy")}
  ${table(["Phase", `Power (${R.powerU})`, "Time (s)", "Energy (kWh)", "Cumulative (kWh)", "% Total"], [
    ...ph.map(([n, P, t, Ev], i) => `<tr><td>${n}</td><td>${R.power(P)}</td><td>${x(t, 0)}</td><td>${x(Ev, 3)}</td><td>${x(cum[i], 3)}</td><td>${x(Ev / SR.Etot * 100, 1)}%</td></tr>`),
    `<tr style="font-weight:700"><td>Total</td><td>—</td><td>${x(SR.Tend, 0)}</td><td>${x(SR.Etot, 3)}</td><td>${x(SR.Etot, 3)}</td><td>100%</td></tr>`,
  ])}`);
  }

  /* ── D5. WING ─────────────────────────────────────────────────────── */
  if (!hasWing) out.sd5 = sec("wingdetail", "D5. Wing Sizing — Detailed Calculations", out.wingArea);
  else {
    const lam = pe.taper, S2 = x(SR.Swing, 2), b2 = x(SR.bWing, 2), Cr = x(SR.Cr_, 3), MAC = x(SR.MAC, 3);
    out.sd5 = sec("wingdetail", "D5. Wing Sizing — Detailed Calculations", `
  ${eq(L`q_{cr} = \tfrac{1}{2}\rho_{cr}V_{cr}^2 = 0.5\times ${x(SR.rhoCr, 5)}\times ${x(V, 2)}^2 = ${x(d.qCr, 2)}\text{ Pa}`, "Cruise dynamic pressure")}
  ${out.wingArea}
  ${eq(L`W/S = \frac{W}{S_w} = \frac{${Wn}}{${S2}} = ${x(SR.WL, 1)}\text{ N/m}^2`, "Wing loading")}
  ${eq(L`C_{L,cr} = \frac{W}{q_{cr}\,S_w} = \frac{${Wn}}{${x(d.qCr, 2)}\times ${S2}} = ${x(SR.CLcruise, 4)}`, "Cruise lift coefficient")}
  ${eq(L`b_w = \sqrt{AR\,S_w} = \sqrt{${x(pe.AR, 2)}\times ${S2}} = ${b2}\text{ m}`, "Wing span")}
  ${eq(L`C_r = \frac{2S_w}{b_w(1+\lambda)} = \frac{2\times ${S2}}{${b2}\times(1+${x(lam, 3)})} = ${Cr}\text{ m},\quad C_t = \lambda\,C_r = ${x(lam, 3)}\times ${Cr} = ${x(SR.Ct_, 3)}\text{ m}`, "Root and tip chord")}
  ${eq(L`\bar c = \frac{2}{3}\,C_r\,\frac{1+\lambda+\lambda^2}{1+\lambda} = \frac{2}{3}\times ${Cr}\times\frac{1+${x(lam, 3)}+${x(lam, 3)}^2}{1+${x(lam, 3)}} = ${MAC}\text{ m}`, "Mean aerodynamic chord")}
  ${eq(L`\bar y = \frac{b_w}{6}\,\frac{1+2\lambda}{1+\lambda} = \frac{${b2}}{6}\times\frac{1+2\times ${x(lam, 3)}}{1+${x(lam, 3)}} = ${x(SR.Ymac, 3)}\text{ m}`, "Spanwise MAC position")}
  ${eq(L`\Lambda_{LE} = \arctan\left(\frac{C_r-C_t}{b_w/2}\right) = \arctan\left(\frac{${Cr}-${x(SR.Ct_, 3)}}{${b2}/2}\right) = ${x(SR.sweep, 2)}^\circ`, "Leading-edge sweep")}
  ${eq(L`Re_w = \frac{\rho_{cr}V_{cr}\bar c}{\mu_{cr}} = \frac{${x(SR.rhoCr, 5)}\times ${x(V, 2)}\times ${MAC}}{${sci(d.muCr, 5)}} = ${x(SR.Re_, 0)}`, "Wing chord Reynolds number at the sizing-day cruise condition")}
  ${eq(L`V_{stall} = \sqrt{\frac{2\,(W/S)}{\rho_{cr}\,C_{L,max}}} = \sqrt{\frac{2\times ${x(SR.WL, 1)}}{${x(SR.rhoCr, 5)}\times ${x(SR.selAF?.CLmax, 3)}}} = ${x(SR.Vstall, 2)}\text{ m/s}`, `Stall speed at cruise density, C<sub>L,max</sub> of the selected airfoil${SR.selAF?.name ? " (" + SR.selAF.name + ")" : ""}`)}`);
  }

  /* ── D6. DRAG BUILD-UP — engine.js drag block ─────────────────────── */
  if (!hasWing) out.sd6 = sec("dragbuildup", "D6. Fuselage Sizing & Drag Component Buildup (Raymer)", `
  <p>Rotor-borne layout: the component build-up is referenced to a wing area and does not apply. Cruise uses the
  rotor-borne L/D = ${x(SR.LDact, 2)} (configuration data, engine/configuration.js).</p>`);
  else {
    const lf = d.fL / d.fD, M4 = x(SR.Mach, 4), Sw = x(Sref, 4);
    const raymer = lf > FUSELAGE_RAYMER_MIN_FINENESS;
    const WLr = SR.winglets?.on ? SR.winglets : null;   // CHG-137
    const C = (name, Cf, FF, Swet, CD0) => eq(L`C_{D_0,\text{${name}}} = \frac{C_f\,FF\,S_{wet}}{S_w} = \frac{${sci(Cf, 5)}\times ${x(FF, 4)}\times ${x(Swet, 4)}}{${Sw}} = ${sci(CD0, 5)}`, "");
    const comp = [["Wing", d.Cfw, d.FFw, d.Sww, d.CD0w], ["Fuselage", d.Cff, d.FFf, d.Swf, d.CD0f],
      ["Horizontal tail", d.Cfw, d.FFtail, d.Swhs, d.CD0h], ["Vertical tail", d.Cfw, d.FFtail, d.Swvs, d.CD0v],
      [`Nacelles (×${N})`, d.Cfw, 1.30, d.Swn, d.CD0n],
      /* CHG-137: the winglets' own Cf (their mean-chord Re) and FF, both panels */
      ...(WLr ? [["Winglets (×2)", WLr.Cf, WLr.FF, 2 * WLr.SwetEach, WLr.CD0]] : [])];
    out.sd6 = sec("dragbuildup", "D6. Fuselage Sizing & Drag Component Buildup (Raymer)", `
  <p>Fuselage length and diameter are the engine's effective values (L<sub>f</sub> = ${x(d.fL, 3)} m, D<sub>f</sub> = ${x(d.fD, 3)} m).</p>
  ${eq(L`\lambda_f = \frac{L_f}{D_f} = \frac{${x(d.fL, 4)}}{${x(d.fD, 4)}} = ${x(lf, 4)}`, "Fuselage fineness ratio")}
  ${raymer ? eq(L`S_{wet,f} = \pi D_f L_f\left(1-\frac{2}{\lambda_f}\right)^{2/3}\left(1+\frac{1}{\lambda_f^2}\right) = \pi\times ${x(d.fD, 4)}\times ${x(d.fL, 4)}\left(1-\frac{2}{${x(lf, 4)}}\right)^{2/3}\left(1+\frac{1}{${x(lf, 4)}^2}\right) = ${x(d.Swf, 4)}\text{ m}^2`, "Fuselage wetted area (Raymer Eq. 12.31)")
    : eq(L`S_{wet,f} = ${x(d.Swf, 4)}\text{ m}^2`, "Fuselage wetted area — prolate-spheroid surface (fineness below the Raymer range)")}
  ${eq(L`S_{wet,w} = 2S_w\left(1+0.25\,\tfrac{t}{c}\,(1+0.25\lambda)\right) = 2\times ${Sw}\times\left(1+0.25\times ${x(pe.tc, 3)}\times(1+0.25\times ${x(pe.taper, 3)})\right) = ${x(d.Sww, 4)}\text{ m}^2`, "Wing wetted area")}
  ${eq(L`S_{wet,nac} = N_{rot}\times 0.10\,\pi\left(\frac{D}{2}\right)^2 = ${N}\times 0.10\times\pi\left(\frac{${x(d.Deff, 4)}}{2}\right)^2 = ${x(d.Swn, 4)}\text{ m}^2`, "Nacelle/boom wetted area")}
  ${eq(L`Re_f = \frac{\rho_{cr}V_{cr}L_f}{\mu_{cr}} = \frac{${x(SR.rhoCr, 5)}\times ${x(V, 2)}\times ${x(d.fL, 4)}}{${sci(d.muCr, 5)}} = ${x(d.Refus, 0)}`, "Fuselage Reynolds number")}
  ${eq(L`C_{f,w} = \frac{0.455}{(\log_{10}Re_w)^{2.58}(1+0.144M^2)^{0.65}} = \frac{0.455}{(\log_{10}(${x(SR.Re_, 0)}))^{2.58}\,(1+0.144\times ${M4}^2)^{0.65}} = ${sci(d.Cfw, 5)}`, "Wing skin friction — turbulent flat plate with compressibility (Raymer Eq. 12.27)")}
  ${eq(L`C_{f,f} = \frac{0.455}{(\log_{10}(${x(d.Refus, 0)}))^{2.58}\,(1+0.144\times ${M4}^2)^{0.65}} = ${sci(d.Cff, 5)}`, "Fuselage skin friction")}
  ${eq(L`FF_w = \left(1+\frac{0.6}{0.30}\,\tfrac{t}{c}+100\left(\tfrac{t}{c}\right)^4\right)\times 1.05 = \left(1+\frac{0.6}{0.30}\times ${x(pe.tc, 3)}+100\times ${x(pe.tc, 3)}^4\right)\times 1.05 = ${x(d.FFw, 4)}`, "Wing form factor (Raymer Eq. 12.30, max thickness at 30 % chord)")}
  ${eq(L`FF_f = 1+\frac{60}{\lambda_f^3}+\frac{\lambda_f}{400} = 1+\frac{60}{${x(lf, 4)}^3}+\frac{${x(lf, 4)}}{400} = ${x(d.FFf, 4)}`, "Fuselage form factor (Raymer Eq. 12.31)")}
  ${comp.map(([n, Cf, FF, Swet, CD0]) => C(n.split(" ")[0].replace(/\W/g, ""), Cf, FF, Swet, CD0)).join("")}
  ${table(["Component", "C<sub>f</sub>", "FF", "S<sub>wet</sub> (m²)", "S<sub>wet</sub>/S<sub>w</sub>", "C<sub>D0</sub>"], [
    ...comp.map(([n, Cf, FF, Swet, CD0]) => `<tr><td>${n}</td><td>${x(Cf, 6)}</td><td>${x(FF, 4)}</td><td>${x(Swet, 3)}</td><td>${x(Swet / Sref, 4)}</td><td>${x(CD0, 5)}</td></tr>`),
    `<tr><td>Landing gear</td><td colspan="4">Raymer Table 12.6, by gear type</td><td>${x(d.CD0g, 5)}</td></tr>`,
    `<tr><td>Rotor hubs</td><td colspan="4">NDARC hub drag, referenced to disk area</td><td>${x(d.CD0hub, 5)}</td></tr>`,
    `<tr><td>Stopped blades</td><td colspan="4">NDARC stopped-rotor blade drag</td><td>${x(d.CD0blade, 5)}</td></tr>`,
    `<tr><td>Miscellaneous</td><td colspan="4">Gaps, protuberances</td><td>${x(d.CD0m, 5)}</td></tr>`,
    `<tr style="font-weight:700"><td>Total C<sub>D0</sub></td><td colspan="4"></td><td>${x(SR.CD0tot, 5)}</td></tr>`,
  ])}
  ${eq(L`C_{D_0} = ${[d.CD0w, d.CD0f, d.CD0h, d.CD0v, d.CD0n, d.CD0g, d.CD0hub, d.CD0blade, d.CD0m, ...(WLr ? [WLr.CD0] : [])].map((v) => x(v, 7)).join(" + ")} = ${x(SR.CD0tot, 7)}`, "Parasite drag — sum of the components")}
  ${WLr ? eq(L`e = \frac{1}{\frac{1}{e_{osw}}+\frac{1}{e_{inv,0}}\left(\frac{1}{r_e}-1\right)} = \frac{1}{\frac{1}{${x(WLr.eOswPlain, 6)}}+\frac{1}{${x(WLr.eInv0, 6)}}\left(\frac{1}{${x(WLr.eRatio, 6)}}-1\right)} = ${x(SR.eOsw, 6)}`, "Span efficiency with the winglets — only the vortex part of e changes (r<sub>e</sub>, e<sub>inv,0</sub> from the nonplanar lattice; NASA TM-81892)") : ""}
  ${eq(L`C_{D_i} = \frac{C_L^2}{\pi\,AR\,e} = \frac{${x(SR.CLcruise, 6)}^2}{\pi\times ${x(pe.AR, 2)}\times ${x(SR.eOsw, 6)}} = ${x(SR.CDi, 7)}`, "Induced drag at the cruise C<sub>L</sub>")}
  ${eq(L`(L/D)_{cr} = \frac{C_L}{C_{D_0}+C_{D_i}} = \frac{${x(SR.CLcruise, 6)}}{${x(SR.CD0tot, 7)}+${x(SR.CDi, 7)}} = ${x(SR.LDact, 2)}`, `Cruise L/D (the converged loop used ${x(d.LDcr, 4)}; target input ${x(pe.LD, 2)})`)}`);
  }

  /* ── D7. ROTOR & MOTOR ────────────────────────────────────────────── */
  {
    const Rr = d.Deff / 2, A = Math.PI * Rr * Rr, T0eff = T0 + (pe.deltaISA || 0);   // exact diameter (SR.Drotor is rounded)
    const tipOK = SR.TipMach < 0.70;
    out.sd7 = sec("rotcalc", "D7. Rotor & Motor Sizing", `
  <p>The rotor diameter (${x(SR.Drotor, 3)} m) and tip speed (${x(Vt, 2)} m/s) are inputs to the engine (a solved
  diameter where the layout asks for one); disk area, loadings, RPM and motor ratings follow from them.</p>
  ${eq(L`T_{inst} = \text{MTOW}\,g_0\,(T/W) = ${x(SR.MTOW, 2)}\times 9.80665\times ${x(SR.TW_hover, 3)} = ${x(d.Ttot, 1)}\text{ N},\quad T_{rotor} = \frac{T_{inst}}{N_{rot}} = \frac{${x(d.Ttot, 1)}}{${N}} = ${x(SR.Trotor, 1)}\text{ N}`, "Installed thrust (with the thrust-to-weight margin) and per rotor")}
  ${eq(L`A_{disk} = \pi\left(\frac{D}{2}\right)^2 = \pi\left(\frac{${x(d.Deff, 4)}}{2}\right)^2 = ${x(A, 4)}\text{ m}^2`, "Disk area per rotor")}
  ${eq(L`DL_{inst} = \frac{T_{rotor}}{A_{disk}} = \frac{${x(SR.Trotor, 1)}}{${x(A, 4)}} = ${x(SR.DLrotor, 1)}\text{ N/m}^2,\quad DL_{hov} = \frac{T_{hov}}{N_{rot}A_{disk}} = \frac{${x(d.T_hov, 1)}}{${N}\times ${x(A, 4)}} = ${x(SR.DL_hover_Nm2, 1)}\text{ N/m}^2`, "Disk loading at installed thrust and in hover (the hover value sizes power and noise)")}
  ${eq(L`P_{rotor} = \frac{1000\,P_{hov}}{N_{rot}} = \frac{1000\times ${x(SR.Phov, 2)}}{${N}} = ${x(d.Protor_W, 1)}\text{ W},\quad PL = \frac{T_{hov}/N_{rot}}{P_{rotor}/1000} = \frac{${x(d.T_hov, 1)}/${N}}{${x(d.Protor_W, 1)}/1000} = ${x(SR.PLrotor, 1)}\text{ N/kW}`, "Hover shaft power per rotor and power loading")}
  ${eq(L`M_{tip,cr} = \frac{V_{tip}}{a_{cr}} = \frac{${x(Vt, 2)}}{${x(SR.aCr, 2)}} = ${x(SR.TipMach, 4)}`, `Tip Mach at cruise altitude — limit 0.70: ${tipOK ? "✓ met" : "✗ exceeded"}`)}
  ${eq(L`M_{tip,SL} = \frac{V_{tip}}{\sqrt{\gamma R\,(T_0+\Delta T)}} = \frac{${x(Vt, 2)}}{\sqrt{1.4\times 287.05287\times ${x(T0eff, 2)}}} = ${x(d.Mtip_design, 4)}`, "Hover tip Mach at the field temperature (used by the noise model)")}
  ${eq(L`n = \frac{60\,V_{tip}}{2\pi R} = \frac{60\times ${x(Vt, 2)}}{2\pi\times ${x(Rr, 4)}} = ${x(SR.RPM, 0)}\text{ rpm}`, "Rotational speed")}
  ${eq(L`c_{blade} = \frac{\sigma\,\pi R}{N_{bl}} = \frac{${x(SR.solidityUsed, 4)}\times\pi\times ${x(Rr, 4)}}{${SR.Nbld}} = ${x(SR.ChordBl, 4)}\text{ m}`, `Blade chord from the design solidity σ = ${x(SR.solidityUsed, 4)}, N<sub>bl</sub> = ${SR.Nbld}`)}
  ${eq(L`P_{mot,cont} = 1.15\,\frac{P_{rotor}}{1000} = 1.15\times\frac{${x(d.Protor_W, 1)}}{1000} = ${x(SR.PmotKW, 2)}\text{ kW},\quad P_{peak} = k_{tr}\,\frac{P_{rotor}}{1000} = ${x(SR.motorTransientFactor, 4)}\times\frac{${x(d.Protor_W, 1)}}{1000} = ${x(SR.PpeakKW, 2)}\text{ kW}`, "Continuous rating with 15 % margin; peak rating from the transient requirement (OEI / gust)")}
  ${eq(L`Q = \frac{1000\,P_{mot,cont}}{\pi n/30} = \frac{1000\times ${x(SR.PmotKW, 2)}}{\pi\times ${x(SR.RPM, 0)}/30} = ${x(SR.Torque, 1)}\text{ N m}`, "Motor shaft torque at the continuous rating")}`);
  }

  /* ── D8. BATTERY PACK ─────────────────────────────────────────────── */
  {
    const isTE = SR.powertrain === "turboelectric";
    const Earch = d.EpackArch, VQ = SR.PackV * SR.PackAh / 1000;
    const socF = SR.sedBasis === "packUsable" ? 0 : pe.socMin;
    const usableOK = SR.PackUsablekWh >= (isTE ? -Infinity : SR.Etot - 1e-6);
    out.sd8 = sec("battcalc", "D8. Battery Pack Architecture & Sizing", `
  <p>Pack mass comes from the dual constraint in D2. Two different energies follow from it and are kept apart here:
  the <b>installed</b> energy (mass × specific energy) and the <b>cell layout</b> (series × parallel), which the engine sizes
  to ${isTE ? `the engine-out energy ${x(Earch, 3)} kWh` : `the installed (nameplate) energy ${x(d.EcellArch, 3)} kWh`} at an 800 V bus,
  with the cell of the ${PACK_CELL.source}: ${PACK_CELL.vNom} V, ${x(PACK_CELL.ahNom, 1)} Ah, ${x(PACK_CELL.rDcOhm * 1000, 1)} mΩ DC.</p>
  ${eq(L`\mathrm{SED}_{pack} = \frac{1000\,E_{arch}}{W_{bat}} = \frac{1000\times ${x(Earch, 3)}}{${x(SR.Wbat, 2)}} = ${x(SR.SEDpack, 1)}\text{ Wh/kg}`, "Mission energy per kilogram of pack")}
  ${eq(L`N_s = \operatorname{round}\left(\frac{V_{bus}}{V_{cell}}\right) = \operatorname{round}\left(\frac{800}{${PACK_CELL.vNom}}\right) = ${SR.Nseries}`, "Series cells")}
  ${eq(L`Q_{req} = \frac{1000\,E_{cells}}{N_s V_{cell}} = \frac{1000\times ${x(d.EcellArch, 3)}}{${SR.Nseries}\times ${PACK_CELL.vNom}} = ${x(d.PackAhReq, 2)}\text{ Ah},\quad N_p = \left\lceil\frac{Q_{req}}{Q_{cell}}\right\rceil = \left\lceil\frac{${x(d.PackAhReq, 2)}}{${x(PACK_CELL.ahNom, 1)}}\right\rceil = ${SR.Npar}`, "Required capacity and parallel strings")}
  ${eq(L`V_{pack} = N_s V_{cell} = ${SR.Nseries}\times ${PACK_CELL.vNom} = ${x(SR.PackV, 0)}\text{ V},\quad Q_{pack} = N_p Q_{cell} = ${SR.Npar}\times ${x(PACK_CELL.ahNom, 1)} = ${x(SR.PackAh, 1)}\text{ Ah},\quad E_{layout} = \frac{V_{pack}Q_{pack}}{1000} = \frac{${x(SR.PackV, 0)}\times ${x(SR.PackAh, 1)}}{1000} = ${x(VQ, 3)}\text{ kWh}`, "Cell layout and its nameplate energy")}
  ${eq(L`E_{inst} = \frac{W_{bat}\,\mathrm{SED}_{eff}}{1000} = \frac{${x(SR.Wbat, 2)}\times ${x(d.sedEffPack, 3)}}{1000} = ${x(SR.PackInstalledkWh, 3)}\text{ kWh},\quad E_{total} = \eta_B\,E_{inst} = ${x(d.etaBPack, 5)}\times ${x(SR.PackInstalledkWh, 3)} = ${x(SR.PackkWh, 3)}\text{ kWh}`, "Installed (nameplate) and deliverable pack energy, from the pack mass")}
  ${eq(L`E_{usable} = (1-\mathrm{SoC}_{min})\,E_{total} = (1-${x(socF, 3)})\times ${x(SR.PackkWh, 3)} = ${x(SR.PackUsablekWh, 3)}\text{ kWh}`, isTE ? "Usable energy (turboelectric: checked against the engine-out reserve)" : `Usable energy against the mission's ${x(SR.Etot, 3)} kWh: ${usableOK ? "✓ sufficient" : "✗ short"}`)}
  ${!isTE ? `<p>The cell layout holds ${x(VQ, 1)} kWh: the installed energy, ${x(SR.PackInstalledkWh, 1)} kWh, rounded up to whole parallel strings.</p>`
  : Math.abs(VQ / SR.PackkWh - 1) > 0.02 ? `<p class="note"><b>Note.</b> The cell layout (${x(VQ, 1)} kWh) and the installed energy (${x(SR.PackkWh, 1)} kWh) differ by ${x((SR.PackkWh / VQ - 1) * 100, 1)} %:
  the layout is sized to the engine-out energy, the mass to the dual constraint. Treat the series/parallel count as indicative; the energy and C-rates that size the aircraft come from the mass.</p>` : ""}
  ${isTE
    ? `<p>Turboelectric: the generator carries hover and cruise, so the net battery current in those phases is zero and the engine reports C<sub>hov</sub> = C<sub>cr</sub> = 0, as NASA does (TM-20210017971 Table 12, "Hover C-rate 0.0").</p>`
    : eq(L`C_{hov} = \frac{1000\,P_{hov}/V_{pack}}{Q_{pack}} = \frac{1000\times ${x(SR.Phov, 2)}/${x(SR.PackV, 0)}}{${x(SR.PackAh, 1)}} = ${x(SR.CrateHov, 2)}\text{ C},\quad C_{cr} = \frac{1000\times ${x(SR.Pcr, 2)}/${x(SR.PackV, 0)}}{${x(SR.PackAh, 1)}} = ${x(SR.CrateCr, 2)}\text{ C}`, "Hover and cruise discharge rates on the cell layout")}
  ${eq(L`R_{int} = R_{cell}\,\frac{N_s}{N_p} = ${PACK_CELL.rDcOhm}\times\frac{${SR.Nseries}}{${SR.Npar}} = ${x(PACK_CELL.rDcOhm * SR.Nseries / SR.Npar, 5)}\text{ ohm},\quad P_{heat} = \left(\frac{1000\,P_{hov}}{V_{pack}}\right)^2 R_{int} = \left(\frac{1000\times ${x(SR.Phov, 2)}}{${x(SR.PackV, 0)}}\right)^2\times ${x(PACK_CELL.rDcOhm * SR.Nseries / SR.Npar, 5)} = ${x(SR.Pheat, 1)}\text{ W}`, isTE ? "Pack resistance and ohmic heat as the engine evaluates it: at full hover power through the pack, which on a turboelectric design is an upper bound (the engine-out case), not the normal-flight heat" : `Pack resistance (${x(PACK_CELL.rDcOhm * 1000, 1)} mΩ per cell, the datasheet's DC figure) and ohmic heat in hover`)}`);
  }

  /* ── D9. CG / NP / SM — engine/cg.js componentCG + engine.js NP ───── */
  {
    const items = Array.isArray(SR.cgItemised) ? SR.cgItemised : null;
    const Wb = SR.Wbat + (SR.powertrain === "turboelectric" ? d.Wfuel || 0 : 0);
    const cgTable = items ? table(["Group", "Mass (kg)", "x (m)", "Moment (kg·m)"], [
      ...items.map((it) => `<tr><td>${it.group}</td><td>${x(it.mass, 1)}</td><td>${x(it.station, 3)}</td><td>${x(it.moment, 1)}</td></tr>`),
      `<tr style="font-weight:700"><td>Empty (component build-up)</td><td>${x(items.reduce((a, it) => a + it.mass, 0), 1)}</td><td>${x(SR.xCGempty, 3)}</td><td>${x(items.reduce((a, it) => a + it.moment, 0), 1)}</td></tr>`,
    ]) : `<p>Empty-weight CG from the documented fraction split (engine/cg.js, fraction model): x<sub>CG,e</sub> = ${x(SR.xCGempty, 3)} m.</p>`;
    const sumM = items ? items.reduce((a, it) => a + it.mass, 0) : null, sumMx = items ? items.reduce((a, it) => a + it.moment, 0) : null;
    const npTerms = hasWing ? `
  ${eq(L`x_{AC,w} = L_f\,f_{LE} + X_{ac} = ${x(d.fL, 4)}\times ${x(SR.wingLEfrac, 4)} + ${x(SR.Xac, 3)} = ${x(SR.xACwing, 3)}\text{ m}`, "Wing aerodynamic centre: wing leading edge at the solved fraction of the effective fuselage length, plus the AC behind it")}
  ${eq(L`C_{L_\alpha,w} = \frac{2\pi AR}{2+\sqrt{AR^2+4}} = \frac{2\pi\times ${x(pe.AR, 2)}}{2+\sqrt{${x(pe.AR, 2)}^2+4}} = ${x(SR.CLaW, 4)}\text{ /rad},\quad \frac{d\varepsilon}{d\alpha} = \frac{2C_{L_\alpha,w}}{\pi AR} = \frac{2\times ${x(SR.CLaW, 4)}}{\pi\times ${x(pe.AR, 2)}} = ${x(SR.downwashGrad, 4)}`, "Wing lift-curve slope (Raymer Eq. 12.6) and downwash gradient")}
  ${eq(L`C_{L_\alpha,h} = \frac{2\pi AR_t}{2+\sqrt{AR_t^2+4}} = \frac{2\pi\times ${x(pe.vtAR, 2)}}{2+\sqrt{${x(pe.vtAR, 2)}^2+4}} = ${x(SR.CLaH, 4)}\text{ /rad},\quad \frac{a_h}{a_w} = \frac{${x(SR.CLaH, 4)}}{${x(SR.CLaW, 4)}} = ${x(SR.tailSlopeRatio, 4)}`, "Tail lift-curve slope and slope ratio")}
  ${eq(L`l_h = 0.88\,L_f - x_{AC,w} = 0.88\times ${x(d.fL, 4)} - ${x(SR.xACwing, 3)} = ${x(d.lh, 3)}\text{ m},\quad S_h = 0.18\,S_w = 0.18\times ${x(Sref, 4)} = ${x(d.Sh, 4)}\text{ m}^2`, "Tail arm (tail AC at 88 % of the fuselage) and the tail area the NP model assumes")}
  ${eq(L`\Delta x_{NP,f} = -\frac{C_{m_\alpha,f}\,\bar c}{C_{L_\alpha,w}} = -\frac{${x(d.CmaFus, 5)}\times ${x(SR.MAC, 3)}}{${x(SR.CLaW, 4)}} = ${x(d.dxNPfus, 4)}\text{ m}`, `Fuselage destabilising shift; C<sub>mα,f</sub> = 2V<sub>f</sub>/(S<sub>w</sub> c̄) = ${x(d.CmaFus, 5)} /rad`)}
  ${eq(L`x_{NP} = x_{AC,w} + \frac{S_h}{S_w}\,\frac{a_h}{a_w}\,\eta_h\left(1-\frac{d\varepsilon}{d\alpha}\right)l_h + \Delta x_{NP,f} = ${x(SR.xACwing, 3)} + \frac{${x(d.Sh, 4)}}{${x(Sref, 4)}}\times ${x(SR.tailSlopeRatio, 4)}\times ${x(d.etaH, 2)}\times(1-${x(SR.downwashGrad, 4)})\times ${x(d.lh, 3)} ${plus(d.dxNPfus, 4)} = ${x(SR.xNP, 3)}\text{ m}`, "Stick-fixed neutral point")}
  ${eq(L`SM = 100\,\frac{x_{NP}-x_{CG}}{\bar c} = 100\times\frac{${x(SR.xNP, 3)}-${x(SR.xCGtotal, 3)}}{${x(SR.MAC, 3)}} = ${x(SR.SM * 100, 2)}\,\%`, `Static margin, % MAC (${SR.smCriterionLabel} band ${smBandText(SR)}${SR.smAdvisory ? ", advisory" : ""}): ${smStatus(SR.SM, SR) === "ok" ? "✓ within" : "✗ outside"}`)}`
      : `<p>Rotor-borne layout: no wing neutral point. Hover trim needs the loaded CG inside the rotor array; that check is in section 10.</p>`;
    out.sd9 = sec("stabcalc", "D9. Centre of Gravity, Neutral Point & Static Margin — Detailed", `
  <p>All stations from the nose, on the effective fuselage length L<sub>f</sub> = ${x(d.fL, 3)} m. Empty CG basis: ${SR.cgBasis ?? "—"}.</p>
  ${cgTable}
  ${items ? eq(L`x_{CG,e} = \frac{\sum m_i x_i}{\sum m_i} = \frac{${x(sumMx, 1)}}{${x(sumM, 1)}} = ${x(sumMx / sumM, 3)}\text{ m}`, `Empty-weight CG from the itemised groups as tabulated (engine, unrounded masses: ${x(SR.xCGempty, 3)} m)`) : ""}
  ${eq(L`x_{CG} = \frac{W_e\,x_{CG,e}+W_{bat}\,x_{bat}+m_{pay}\,x_{pay}}{\text{MTOW}} = \frac{${x(SR.Wempty, 2)}\times ${x(SR.xCGempty, 3)}+${x(Wb, 2)}\times ${x(d.xCGbat, 4)}+${x(pe.payload, 1)}\times ${x(d.xCGpay, 4)}}{${x(SR.MTOW, 2)}} = ${x(SR.xCGtotal, 3)}\text{ m}`, "Loaded CG at MTOW")}
  ${npTerms}`);
  }

  /* ── D10 inputs — engine/noise.js uses these exact definitions ──────── */
  {
    const Rr = d.Deff / 2, T0eff = T0 + (pe.deltaISA || 0);
    const c0 = Math.sqrt(GAMMA * R_GAS * T0eff);
    out.noise = { T0eff, c0, Vt, Mtip: Math.min(Vt / c0, 0.699),
      DL: (SR.MTOW * G0 / N) / (Math.PI * Rr * Rr) };
  }

  /* ── D12. MOMENTUM THEORY CHECK ON ONE ROTOR ──────────────────────── */
  {
    const Rr = d.Deff / 2, A = Math.PI * Rr * Rr, Th = d.T_hov / N, rho = d.rhoHov;
    const vi = Math.sqrt(Th / (2 * rho * A)), Pid = Th * vi / 1000, Pact = SR.Phov / N;
    const FM = Pid / Pact;
    const CT = Th / (rho * A * Vt * Vt), CP = (Pact * 1000) / (rho * A * Vt ** 3);
    const sig = SR.solidityUsed;
    out.sd12 = sec("bemcalc", "D12. Rotor Momentum-Theory Check — One Rotor in Hover", `
  <p>One rotor at hover equilibrium (thrust including download, hover density ρ<sub>hov</sub> = ${x(rho, 5)} kg/m³).
  The engine sizes hover power by momentum theory divided by η<sub>hov</sub>; this section runs that relation backwards
  to show what η<sub>hov</sub> means for the rotor.</p>
  ${table(["Parameter", "Symbol", "Value", "Unit"], [
    row("Rotor radius", "R", x(Rr, 3), "m"), row("Disk area", "A", x(A, 3), "m²"),
    row("Blades", "B", String(SR.Nbld), "—"), row("Solidity", "σ", x(sig, 4), "—"),
    row("Rotor speed", "n", x(SR.RPM, 0), "rpm"), row("Tip speed", "V<sub>tip</sub>", R.speed(Vt), R.speedU),
    row("Hover thrust per rotor", "T", x(Th, 1), "N"), row("Hover disk loading", "DL", R.wl(SR.DL_hover_Nm2), R.wlU),
    row("Power loading", "PL", x(SR.PLrotor, 1), "N/kW"),
  ])}
  ${eq(L`T = \frac{T_{hov}}{N_{rot}} = \frac{${x(d.T_hov, 1)}}{${N}} = ${x(Th, 1)}\text{ N}`, "Hover thrust per rotor")}
  ${eq(L`v_i = \sqrt{\frac{T}{2\rho_{hov}A}} = \sqrt{\frac{${x(Th, 1)}}{2\times ${x(rho, 5)}\times ${x(A, 4)}}} = ${x(vi, 3)}\text{ m/s}`, "Induced velocity (actuator disk)")}
  ${eq(L`P_{ideal} = \frac{T\,v_i}{1000} = \frac{${x(Th, 1)}\times ${x(vi, 3)}}{1000} = ${x(Pid, 3)}\text{ kW}`, "Ideal (induced) power")}
  ${eq(L`P_{rotor} = \frac{P_{hov}}{N_{rot}} = \frac{${x(SR.Phov, 2)}}{${N}} = ${x(Pact, 3)}\text{ kW}`, "Hover power per rotor (engine)")}
  ${eq(L`FM = \frac{P_{ideal}}{P_{rotor}} = \frac{${x(Pid, 3)}}{${x(Pact, 3)}} = ${x(FM, 4)}`, "Figure of merit implied by the sized power")}
  ${eq(L`\frac{\eta_{hov}}{\kappa_{coax}\,\kappa_{twin}} = \frac{${x(pe.etaHov, 3)}}{${x(d.kCoax, 4)}\times ${x(d.kTwin, 6)}} = ${x(FM, 4)}`, "Same number: in this engine η<sub>hov</sub> acts as the rotor figure of merit (less any coaxial/overlap loss)")}
  ${eq(L`C_T = \frac{T}{\rho_{hov}A V_{tip}^2} = \frac{${x(Th, 1)}}{${x(rho, 5)}\times ${x(A, 4)}\times ${x(Vt, 1)}^2} = ${sci(CT, 5)},\quad \frac{C_T}{\sigma} = \frac{${sci(CT, 5)}}{${x(sig, 4)}} = ${x(CT / sig, 4)}`, "Thrust coefficient and blade loading")}
  ${eq(L`C_P = \frac{1000\,P_{rotor}}{\rho_{hov}A V_{tip}^3} = \frac{1000\times ${x(Pact, 3)}}{${x(rho, 5)}\times ${x(A, 4)}\times ${x(Vt, 1)}^3} = ${sci(CP, 5)},\quad FM = \frac{C_T^{3/2}}{\sqrt{2}\,C_P} = \frac{(${sci(CT, 5)})^{1.5}}{\sqrt{2}\times ${sci(CP, 5)}} = ${x(FM, 4)}`, "Power coefficient and the figure of merit in coefficient form")}
  ${table(["Parameter", "Value", "Unit"], [
    row("Continuous power per rotor", R.power(SR.PmotKW), R.powerU),
    row(`Peak power per rotor (k<sub>tr</sub> = ${x(SR.motorTransientFactor, 3)})`, R.power(SR.PpeakKW), R.powerU),
    row("Shaft torque", x(SR.Torque, 1), "N·m"),
    row("Motor mass per rotor", R.mass(SR.MotMass), R.massU),
    row("Total motor mass", R.mass(SR.MotMass * N), R.massU),
    row("Specific power (continuous)", x(SR.PmotKW * 1000 / Math.max(1, SR.MotMass), 0), "W/kg"),
  ])}`);
  }

  /* ── 9. tail — engine.js, after the wing ──────────────────────────────
     The section always described a V-tail, at the entered dihedral, also when
     the aircraft carries a fin and a stabilator and when the sizing used the
     angle of least area instead (N-69). */
  {
    const conv = SR.tailType === "conventional", auto = pe.autoVtGamma !== false && num(SR.vtGamma_opt);
    const G = auto ? SR.vtGamma_opt : pe.vtGamma, ventral = conv && SR.ventralArea > 0;
    out.tailInputs = !hasWing ? [] : [
      ["Horiz. Tail Vol. Coeff.", "C<sub>h</sub>", pe.vtCh, ""],
      ["Vert. Tail Vol. Coeff.", "C<sub>v</sub>", pe.vtCv, ""],
      ...(conv ? [["Fin AR", "AR<sub>f</sub>", x(SR.finAR, 3), ""], ["Stabilator AR", "AR<sub>s</sub>", x(SR.stabAR, 3), ""]]
        : [["V-Tail Dihedral" + (auto ? " (entered; not used, see section 9)" : ""), "Γ", pe.vtGamma, "°"], ["V-Tail AR", "AR<sub>vt</sub>", pe.vtAR, ""]]),
      ["Tail Taper Ratio", "λ<sub>t</sub>", SR.vtTaper, ""],
    ];
    /* A surface of area S: span, chords and sweep as engine.js computes them. */
    const planform = (name, k, S, AR, ARs, b, cr, ct, sweep) => `
  ${eq(L`b_{${k}} = \sqrt{AR_{${k}}\,S_{${k}}} = \sqrt{${ARs}\times ${x(S, 3)}} = ${x(b, 3)}\text{ m}`, `${name} span`)}
  ${eq(L`C_{r,${k}} = \frac{2S_{${k}}}{b_{${k}}(1+\lambda_t)} = \frac{2\times ${x(S, 3)}}{${x(b, 3)}\,(1+${x(SR.vtTaper, 4)})} = ${x(cr, 3)}\text{ m},\quad C_{t,${k}} = \lambda_t C_{r,${k}} = ${x(SR.vtTaper, 4)}\times ${x(cr, 3)} = ${x(ct, 3)}\text{ m}`, `${name} root and tip chord`)}
  ${eq(L`\Lambda_{LE,${k}} = \arctan\left(\frac{C_{r,${k}}-C_{t,${k}}}{b_{${k}}/2}\right) = \arctan\left(\frac{${x(cr, 3)}-${x(ct, 3)}}{${x(b, 3)}/2}\right) = ${x(sweep, 2)}^\circ`, `${name} leading edge sweep`)}`;
    const len = (label, sym, v) => row(label, sym, R.len(v), R.lenU), area = (label, sym, v) => row(label, sym, R.area(v), R.areaU);
    const areas = `
  ${eq(L`S_{h,req} = \frac{C_h\,S_w\,\bar{c}}{l_v} = \frac{${pe.vtCh}\times ${x(Sref, 4)}\times ${x(SR.MAC, 3)}}{${x(SR.lv, 3)}} = ${x(SR.Sh_req, 3)}\text{ m}^2`, "Required horizontal tail area")}
  ${eq(L`S_{v,req} = \frac{C_v\,S_w\,b_w}{l_v} = \frac{${pe.vtCv}\times ${x(Sref, 4)}\times ${x(SR.bWing, 2)}}{${x(SR.lv, 3)}} = ${x(SR.Sv_req, 3)}\text{ m}^2`, "Required vertical tail area")}`;
    const common = [len("Tail moment arm", "l<sub>v</sub>", SR.lv),
      area("Required horizontal tail area", "S<sub>h,req</sub>", SR.Sh_req), area("Required vertical tail area", "S<sub>v,req</sub>", SR.Sv_req)];
    const authority = [row("Pitch authority", "—", x(SR.pitch_ratio * 100, 1), "%"), row("Yaw authority", "—", x(SR.yaw_ratio * 100, 1), "%")];
    const head = ["Parameter", "Symbol", "Value", "Unit"];
    out.tail = !hasWing ? `<p>Rotor-borne layout: no tail surface is sized or drawn.</p>` : conv ? `
  <p>A vertical fin carries the required vertical tail area and an all-moving stabilator the required horizontal tail area. Each surface acts on one axis only, so there is no V-tail and no dihedral.</p>
  ${areas}
  ${ventral ? eq(L`S_{fin} = S_{v,req} - S_{ventral} = ${x(SR.Sv_req, 3)} - ${x(SR.ventralArea, 3)} = ${x(SR.finArea, 3)}\text{ m}^2`, "Fin area: the ventral fin carries its share of the required vertical area") : ""}
  ${planform("Fin", "fin", SR.finArea, SR.finAR, x(SR.finAR, 3), SR.finSpan, SR.finRootChord, SR.finTipChord, SR.finSweep)}
  ${planform("Stabilator", "stab", SR.stabArea, SR.stabAR, x(SR.stabAR, 3), SR.stabSpan, SR.stabRootChord, SR.stabTipChord, SR.stabSweep)}
  ${table(head, [...common,
    area("Fin area", "S<sub>fin</sub>", SR.finArea), len("Fin height", "b<sub>fin</sub>", SR.finSpan),
    len("Fin root chord", "C<sub>r,fin</sub>", SR.finRootChord), len("Fin tip chord", "C<sub>t,fin</sub>", SR.finTipChord), row("Fin LE sweep", "Λ<sub>LE,fin</sub>", x(SR.finSweep, 2), "°"),
    ...(ventral ? [area("Ventral fin area", "S<sub>ventral</sub>", SR.ventralArea), len("Ventral fin span", "b<sub>ventral</sub>", SR.ventralSpan)] : []),
    area("Stabilator area", "S<sub>stab</sub>", SR.stabArea), len("Stabilator span", "b<sub>stab</sub>", SR.stabSpan),
    len("Stabilator root chord", "C<sub>r,stab</sub>", SR.stabRootChord), len("Stabilator tip chord", "C<sub>t,stab</sub>", SR.stabTipChord), row("Stabilator LE sweep", "Λ<sub>LE,stab</sub>", x(SR.stabSweep, 2), "°"),
    ...authority])}` : `
  <p>The V-tail replaces both the horizontal and the vertical surface. Each panel stands at Γ = ${auto ? x(G, 1) : G}° from the horizontal: ${auto ? `the angle of least panel area${pe.vtGamma === SR.vtGamma_opt ? "" : `, not the ${pe.vtGamma}° entered`}` : "the angle entered"}.</p>
  ${areas}
  ${eq(L`\Gamma_{opt} = \arctan\left(\sqrt{\frac{S_{v,req}}{S_{h,req}}}\right) = \arctan\left(\sqrt{\frac{${x(SR.Sv_req, 3)}}{${x(SR.Sh_req, 3)}}}\right) = ${x(SR.vtGamma_opt, 1)}^\circ`, "Dihedral of least panel area: the pitch and the yaw requirement ask for the same panel")}
  ${eq(L`S_{vt} = \max\left(\frac{S_{h,req}}{2\cos^2\Gamma},\,\frac{S_{v,req}}{2\sin^2\Gamma}\right) = \max\left(\frac{${x(SR.Sh_req, 3)}}{2\cos(${auto ? x(G, 1) : G}^\circ)^2},\,\frac{${x(SR.Sv_req, 3)}}{2\sin(${auto ? x(G, 1) : G}^\circ)^2}\right) = ${x(SR.Svt_panel, 3)}\text{ m}^2`, "Area of one V-tail panel; the two panels share each load")}
  ${planform("V-tail panel", "vt", SR.Svt_panel, pe.vtAR, pe.vtAR, SR.bvt_panel, SR.Cr_vt, SR.Ct_vt, SR.sweep_vt)}
  ${table(head, [...common,
    area("Panel area", "S<sub>vt</sub>", SR.Svt_panel), area("Total V-tail area", "S<sub>vt,total</sub>", SR.Svt_total),
    row("Least-area Γ", "Γ<sub>opt</sub>", x(SR.vtGamma_opt, 1), "°"), row("Γ used", "Γ", auto ? x(G, 1) : G, "°"),
    len("Panel span", "b<sub>vt</sub>", SR.bvt_panel), len("Root chord", "C<sub>r,vt</sub>", SR.Cr_vt), len("Tip chord", "C<sub>t,vt</sub>", SR.Ct_vt),
    row("LE sweep", "Λ<sub>LE,vt</sub>", x(SR.sweep_vt, 2), "°"), ...authority])}`;
  }

  /* ── V-n figure: the engine's own envelope inputs (engine.js vnData) ── */
  out.vn = { rho: SR.rhoCr, CLmaxPos: pe.clMaxWing ?? 1.5 };
  out.B = B;
  return out;
}
