/* =====================================================================
   QUANTITIES THAT EXIST ONLY WITH A WING: how they are shown and graded
   =====================================================================
   On a rotor-borne layout the engine publishes null for the static margin
   (engine.js sanitiseWingless) and 0 for the stall and manoeuvre speeds.
   Each display formatted them itself, and null * 100 is 0: the KPIs, the
   CSV, the report, the design space, the gallery and the version history
   all printed a static margin of "0.0 %" for an aircraft that has none,
   and a stall speed of 0 m/s (CHG-022 N-50, CHG-023).

   The displays also graded the margin against the literals 5 % and 25 %.
   The band is the engine's (SR.smMin, SR.smMax, from
   engine/cg.js staticMarginCriterion), and it depends on the stability
   augmentation: -10 to 25 % for full-authority fly-by-wire, 5 to 25 % only
   for an unaugmented aircraft.

   Every one of them now goes through this file.
   ===================================================================== */

import { capabilitiesFor } from "../engine/configuration.js";

export const NO_VALUE = "—";

/* Does the aircraft these inputs describe have a wing? Inputs with no
   layout (records from before the six layouts) are lift + cruise. */
export const hasWingOf = (inputs) => capabilitiesFor(inputs?.configType, inputs?.nPropHover)?.hasWing !== false;

/* A static margin (a fraction of MAC) as a percentage, or the dash. */
export const smPct = (sm, dp = 1) => (Number.isFinite(sm) ? (sm * 100).toFixed(dp) : NO_VALUE);

/* The same with its unit, which a missing value does not carry. */
export const smText = (sm, dp = 1, unit = "%") => (Number.isFinite(sm) ? `${(sm * 100).toFixed(dp)}${unit}` : NO_VALUE);

const pc = (v) => {
  const t = (+(v * 100).toFixed(1)).toString();
  return t.startsWith("-") ? `−${t.slice(1)}` : t;
};

/* "−10 to 25 %", or "" when the result carries no band. */
export const smBandText = (SR) =>
  (Number.isFinite(SR?.smMin) && Number.isFinite(SR?.smMax) ? `${pc(SR.smMin)} to ${pc(SR.smMax)} %` : "");

/* "none" (no such quantity), "ok", "low" or "high", by the engine's band. */
export function smStatus(sm, SR) {
  if (!Number.isFinite(sm) || !Number.isFinite(SR?.smMin) || !Number.isFinite(SR?.smMax)) return "none";
  return sm < SR.smMin ? "low" : sm > SR.smMax ? "high" : "ok";
}

/* Its colour on the app's theme: no verdict, inside, outside. */
export const smColour = (sm, SR, theme) =>
  ({ none: theme.muted, ok: theme.green, low: theme.red, high: theme.red })[smStatus(sm, SR)];

/* The stall and manoeuvre speeds: 0 means the aircraft has none. The
   result is null then, which the unit formatters print as the dash. */
export const wingSpeed = (v) => (v > 0 ? v : null);
