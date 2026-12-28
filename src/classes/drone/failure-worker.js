/* =====================================================================
   THE FAILURE EXPLORER, OFF THE MAIN THREAD
   =====================================================================
   One case is an 8 s flight at dt = 2 ms; a hexacopter has 22 cases and
   an octocopter 37, a second or two of integration that would freeze the
   page if it ran in the panel. The panel starts this worker when the
   reader asks, and ends it when the answer is in or when the airframe
   changes under it (a stale table is never shown).

   THIS FILE ADDS NO PHYSICS. It calls failure-explorer.js's
   `exploreCase` for each case of `failureCases`, the functions the gate
   calls on the main thread. The model crosses as data, as it does for
   flight-worker.js. It reports after each case, then sends every row.
   ===================================================================== */
import { exploreCase, failureCases } from "./failure-explorer.js";

self.onmessage = (e) => {
  const { id, model, declared } = e.data;
  try {
    const cases = failureCases(model);
    const rows = [];
    for (let i = 0; i < cases.length; i++) {
      rows.push(exploreCase(model, declared, cases[i]));
      self.postMessage({ id, done: i + 1, count: cases.length });
    }
    self.postMessage({ id, rows });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
