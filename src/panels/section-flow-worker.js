/* A section polar computed off the main thread (engine/section-flow/polar.js).
   One job per worker: the panel ends the worker to stop a run. Adds no physics.
   Messages out: { type: "point", row, done, total, again } after each angle
   (`again` true when an angle left without a solution is tried a second
   time), then { type: "done", polar } or { type: "error", message }. */
import { computePolar } from "../engine/section-flow/polar.js";

self.onmessage = (e) => {
  const { job } = e.data;
  try {
    const polar = computePolar({ ...job, onPoint: (row, done, total, again) => self.postMessage({ type: "point", row, done, total, again }) });
    self.postMessage({ type: "done", polar });
  } catch (err) {
    self.postMessage({ type: "error", message: err.message });
  }
};
