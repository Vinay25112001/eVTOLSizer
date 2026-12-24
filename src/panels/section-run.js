/* =====================================================================
   A NEW SECTION CLEARS THE LAST RUN (eVTOL Wing & Aero tab), CHG-096
   =====================================================================
   The section panel's result belongs to the section it was computed
   for. Until this change it stayed on the page under that section's
   name when another section was chosen. Now choosing another section
   (another kind, other digits, another coordinate file, another file of
   the UIUC set) clears it: the charts, the report and the offer to the
   sizing go, a computation still going is stopped, and one line says
   what was cleared. A failure message, which belongs to the last run
   too, goes with it.

   Nothing else is cleared. The Reynolds and Mach numbers, Ncrit and the
   angles stay as typed, and the result stays when only they change: it
   names the flow it was computed at. The section the sizing holds (the
   "in the airfoil selection" banner) stays until it is removed.
   ===================================================================== */

/** The run after the section changes. An idle or cleared run is returned as it is (the same object); a run that
    is going, done or stopped becomes { state: "cleared", label, stopped }, where `stopped` says that it was still
    going; a failure becomes idle. */
export function clearedRun(run) {
  if (!run) return { state: "idle" };
  if (run.state === "idle" || run.state === "cleared") return run;
  if (run.state === "failed") return { state: "idle" };
  return { state: "cleared", label: run.asked?.label ?? "", stopped: run.state === "running" };
}

/** The line the panel shows in its place. */
export function clearedSentence(c) {
  return `Another section was chosen, so the result for ${c.label} was cleared${c.stopped ? " and its computation stopped" : ""}. `
    + "Compute the polar again for this one.";
}
