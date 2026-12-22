/* The flow picture's lattice, run off the main thread (engine/flow-lbm/session.js holds the loop and its messages).
   The worker only gives the loop a clock: one slice, then back to the event queue so that messages are heard.
   It gets back there by sending itself a message. A timer would do the same, but a timer that sets itself again is
   held to 4 ms by the browser: measured in Edge, 4.4 ms of nothing after every 12 ms slice, against 0.1 ms this way.
   The page is still heard between two slices (measured there too: half its messages answered within 8 ms). */
import { createSession } from "../engine/flow-lbm/session.js";

let queued = false;
const session = createSession({ post: (m, transfer) => self.postMessage(m, transfer) });
const again = new self.MessageChannel();
const next = () => { if (!queued) { queued = true; again.port2.postMessage(0); } };
again.port1.onmessage = () => { queued = false; if (session.slice()) next(); };
self.onmessage = (e) => {
  session.handle(e.data);
  if (e.data.type === "run") next();
};
