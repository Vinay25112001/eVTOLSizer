/* The flow round a section by RANS, computed off the main thread (lib/section-rans.js). One job per worker: the
   view ends the worker to stop a run. Adds no physics.
   Messages out: { type: "step", step, norms } every `every` steps (and the last), then { type: "done", result } or
   { type: "refused", message } (an outline the grid cannot be built round) or { type: "error", message }. */
import { runSectionRans } from "../lib/section-rans.js";

self.onmessage = (e) => {
  const { job } = e.data, every = job.every > 0 ? job.every : 10;
  try {
    let last = 0;
    const result = runSectionRans({ ...job, onIter: (step, norms) => { if (step - last >= every) { last = step; self.postMessage({ type: "step", step, norms }); } } });
    if (!result.ok) self.postMessage({ type: result.refused ? "refused" : "error", message: result.error });
    else {
      if (result.iterations !== last) self.postMessage({ type: "step", step: result.iterations, norms: result.norms });
      const f = result.field;
      self.postMessage({ type: "done", result }, [f.xs.buffer, f.ys.buffer, f.quads.buffer, f.cp.buffer, f.speed.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", message: err.message });
  }
};
