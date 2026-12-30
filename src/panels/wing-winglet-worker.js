/* A winglet on the sized wing (lib/wing-winglet.js), computed off the main thread: about a second of lattice
   solutions. One job per worker. Adds no physics.
   Message in: { job: { SR, height, toeDeg } } with the few SR keys the library reads.
   Messages out: { type: "done", result } or { type: "error", message }. */
import { wingWinglet } from "../lib/wing-winglet.js";

self.onmessage = (e) => {
  try {
    const { SR, height, toeDeg } = e.data.job;
    self.postMessage({ type: "done", result: wingWinglet(SR, { height, toeDeg }) });
  } catch (err) {
    self.postMessage({ type: "error", message: err.message });
  }
};
