/* One stored design per message, sized and drawn off the main thread
   (gallery-plan.js). Adds no physics. */
import { planOfRecord } from "./gallery-plan.js";

self.onmessage = (e) => {
  const { key, raw } = e.data;
  let out;
  try { out = planOfRecord(raw); } catch (err) { out = { ok: false, why: err.message }; }
  self.postMessage({ key, out });
};
