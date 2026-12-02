/* =====================================================================
   WHAT ONE OF THE ENGINE'S CHECKS SAYS, IN WORDS
   =====================================================================
   The engine scores only the checks that carry no kind: `feasible` is the
   AND over them, `checksPassed` of `checksTotal` counts them. The others are
   statements about the model, listed beside the scored ones:
     advisory       reported, not scored
     omission       a disclosure about physics the tool leaves out or takes
                    from a default: ok when that physics is in the run (hover
                    download, 7.3 % of thrust on the default design), not ok
                    when it is left out (turboshaft part-power fuel flow)
     indeterminate  nobody has published a criterion for this layout
   and a check whose value begins "not applicable" does not describe the
   layout at all.

   The report's feasibility section printed every one of them as a pass or a
   FAIL, and its cover and abstract turned a design that fails a scored check
   into "CHECK DESIGN" and "MARGINAL" (CHG-036). One function, so the report
   and the pages say the same word for the same check.
   ===================================================================== */

/** The word for one of the engine's checks, by its kind. */
export const checkWord = (c) =>
  /^not applicable/.test(String(c?.val ?? "")) ? "not applicable"
    : c.kind === "indeterminate" ? "cannot be judged"
      : c.kind === "omission" ? (c.ok ? "modelled (disclosure)" : "not modelled")
        : c.kind === "advisory" ? (c.ok ? "met (advisory)" : "not met (advisory)")
          : c.ok ? "met" : "not met";

/** True for a check the engine scores: no kind. */
export const isScored = (c) => !c?.kind;

/** The scored checks this design fails, in the engine's order: why `feasible` is false. */
export const failedScored = (SR) => (SR?.checks ?? []).filter((c) => isScored(c) && !c.ok);
