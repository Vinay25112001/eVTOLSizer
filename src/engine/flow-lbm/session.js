/* The flow picture's run loop, kept apart from the worker that hosts it so that it can be driven without one.
   It owns a lattice (d2q9.js), steps it in slices, and hands the page a copy of the fields each time the page has
   taken the last one, so a slow page never slows the flow and never has old fields queued for it. Adds no physics.

   Messages in:
     init  { nx, ny, solid, chord, speed, reynolds, eddy, sponge, calm }   a new lattice with smooth walls top and
                                                       bottom, the stream from the west; solid marks the body; calm is
                                                       the calm rule's margin round it in cells (d2q9.js);
                                                       left out, there is no calm rule
     solid { solid }                                                 a new body in the running flow
     run, pause
     ack                                                             the page has taken the last field
   Messages out:
     ready { tau }
     field { ux, uy, rho, steps, total, restarted }   steps taken since the last field, and since the start;
                                                      restarted is true when the flow went bad and was begun again.
   No force leaves here: the picture is at its own Reynolds number, and nothing the app reports is taken from it. */
import { createD2Q9, tauFor, BODY } from "./d2q9.js";

export const SLICE_MS = 12;

export function createSession({ post, now = () => performance.now() }) {
  let L = null, running = false, waiting = false, pending = 0, restarted = false;
  const S = { get lattice() { return L; }, get running() { return running; } };

  S.handle = (m) => {
    if (m.type === "init") {
      L = createD2Q9({ nx: m.nx, ny: m.ny, tau: tauFor(m.speed, m.chord, m.reynolds), sides: "slip", outlet: "pressure", farSpeed: m.speed, smagorinsky: m.eddy, sponge: m.sponge, spongeTau: 1, calm: m.calm });
      for (let n = 0; n < L.N; n++) if (m.solid[n]) L.solid[n] = BODY;
      L.reset();
      pending = 0; waiting = false; restarted = false;
      post({ type: "ready", tau: L.tau });
    } else if (!L) return;
    else if (m.type === "solid") L.remask(m.solid);
    else if (m.type === "ack") waiting = false;
    else if (m.type === "run") running = true;
    else if (m.type === "pause") running = false;
  };

  /* One slice: steps until SLICE_MS has gone by, then a field if the page is ready for one. True while there is more
     to do. */
  S.slice = () => {
    if (!L || !running) return false;
    const t0 = now();
    do { L.step(); pending++; } while (now() - t0 < SLICE_MS);
    if (!L.healthy()) { L.reset(); restarted = true; }
    if (!waiting) {
      const ux = new Float32Array(L.ux), uy = new Float32Array(L.uy), rho = new Float32Array(L.rho);
      post({ type: "field", ux, uy, rho, steps: pending, total: L.steps, restarted }, [ux.buffer, uy.buffer, rho.buffer]);
      pending = 0; waiting = true; restarted = false;
    }
    return true;
  };
  return S;
}
