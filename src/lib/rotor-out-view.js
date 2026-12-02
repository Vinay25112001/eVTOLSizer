/* =====================================================================
   ONE ROTOR STOPPED IN HOVER, as the engine evaluates it
   =====================================================================
   The V-n tab and the report each worked this out again and passed a verdict
   under the name of a CS-VTOL acceptable means of compliance that no
   document contains. The verdict was passed on a side-by-side too, whose rotors are
   joined by a shaft and for which the engine returns "not applicable". Both
   compared the motor's power with a "peak rating" that is the engine's
   transient REQUIREMENT, 2.5 to 3.8 times the hover power, which the motor is
   not sized to; the comparison could not fail. The tab judged yaw control in
   hover by the fin's force at cruise speed (CHG-035).

   Nothing is computed here but the number of rotors, which the result holds
   as the ratio of two of its thrusts, and units.
   ===================================================================== */

const LBF_N = 0.2248089;        // lbf per newton

/** A force as a display text: kN, or lbf beside pounds. */
export const forceText = (N, imperial) => (!Number.isFinite(N) ? "—"
  : imperial ? `${Math.round(N * LBF_N).toLocaleString("en-US")} lbf` : `${(N / 1000).toFixed(2)} kN`);

/** The word for one of the engine's checks, by its kind. */
export const checkWord = (c) =>
  c.kind === "indeterminate" ? "cannot be judged"
    : c.kind === "advisory" ? (c.ok ? "met (advisory)" : "not met (advisory)")
      : c.ok ? "met" : "not met";

const CHECKS = ["Motor peak capability ≥ OEI transient requirement", "Controllable after a single rotor failure"];

export const ROTOR_OUT_SCOPE =
  "This tool's own test, not a paragraph of a regulation. It compares installed thrust with the weight in steady hover. "
  + "The motor power is the all-rotor hover power in equal shares; a rotor that carries more thrust needs more than its share "
  + "(P ∝ T^1.5), so the number is a lower bound.";

/** What the engine says of one stopped rotor: a tone ("ok", "low", "none"), a headline, a sentence, rows to show. */
export function rotorOut(SR) {
  const checks = CHECKS.map((label) => SR?.checks?.find((c) => c.label === label)).filter(Boolean);
  const none = (head, text) => ({ applies: false, tone: "none", head, text, rows: [], checks, N: null, margin: null });
  if (!SR) return none("Not evaluated", "There is no result.");
  if (SR.oeiRotorLossApplies === false) return none("Not evaluated for this layout", SR.oeiBasis);
  const each = SR.T_each_oei_N, left = SR.T_avail_oei_N, weight = SR.MTOW * 9.80665;
  if (!(each > 0) || !Number.isFinite(left) || !(weight > 0)) return none("Not evaluated", "The result holds no thrust.");
  const N = Math.round(left / each) + 1, holds = SR.OEI_margin_pct > 0;
  const rated = Number.isFinite(SR.PmotInstalledKW) && SR.PmotInstalledKW > 0 ? SR.PmotInstalledKW : null;
  const pct = `${SR.OEI_margin_pct > 0 ? "+" : SR.OEI_margin_pct < 0 ? "−" : ""}${Math.abs(SR.OEI_margin_pct).toFixed(2)} %`;
  return {
    applies: true, tone: holds ? "ok" : "low", N, margin: pct, checks,
    head: holds ? `Thrust of ${N - 1} of ${N} rotors holds the weight, ${pct}` : `Thrust of ${N - 1} of ${N} rotors does not hold the weight, ${pct}`,
    text: ROTOR_OUT_SCOPE,
    rows: [
      { key: "N", name: "Rotors", kind: "count", v: N },
      { key: "W", name: "Weight", kind: "force", v: weight },
      { key: "each", name: "Installed thrust per rotor", kind: "force", v: each },
      { key: "left", name: `Installed thrust of ${N - 1} rotors`, kind: "force", v: left },
      { key: "margin", name: "Thrust margin over the weight", kind: "text", v: pct },
      { key: "pAll", name: "Hover power per motor, all turning", kind: "power", v: SR.P_mot_nom_kW },
      { key: "pOut", name: `Hover power per motor, ${N - 1} turning, equal shares`, kind: "power", v: SR.P_mot_oei_kW },
      { key: "rated", name: "Continuous rating per motor, as sized", kind: rated == null ? "text" : "power", v: rated ?? "not sized by this weight model" },
    ],
  };
}

/** One row's value as text, in a page's own units: `power` formats kW, `imperial` picks lbf. */
export const rowText = (r, power, imperial) =>
  r.kind === "force" ? forceText(r.v, imperial) : r.kind === "power" ? power(r.v) : String(r.v);
