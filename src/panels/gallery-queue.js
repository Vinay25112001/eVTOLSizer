/* =====================================================================
   THE GALLERY'S DRAWINGS, ONE AT A TIME
   =====================================================================
   One worker, one design in it at a time; a design asked for twice is sized
   once; a worker that fails answers for the design it was given and is
   replaced for the next. The answers outlive the panel, the worker does not.
   ===================================================================== */

const answers = new Map();
export const planOf = (key) => answers.get(key);

const FAILED = { ok: false, why: "The drawing could not be computed." };

export function makePlanQueue(createWorker, onAnswer) {
  let worker = null, busy = null, closed = false;
  const waiting = [];
  const drop = () => { worker?.terminate(); worker = null; };
  const answer = (key, out) => { answers.set(key, out); busy = null; onAnswer(); next(); };
  function next() {
    if (closed || busy || !waiting.length) return;
    const job = waiting.shift();
    busy = job.key;
    try {
      if (!worker) {
        worker = createWorker();
        worker.onmessage = (e) => { if (e.data.key === busy) answer(e.data.key, e.data.out); };
        worker.onerror = () => { if (busy) { drop(); answer(busy, FAILED); } };
      }
      worker.postMessage(job);
    } catch { drop(); answer(job.key, FAILED); }
  }
  return {
    ask(key, raw) {
      if (closed || answers.has(key) || busy === key || waiting.some((j) => j.key === key)) return;
      waiting.push({ key, raw });
      next();
    },
    close() { closed = true; waiting.length = 0; busy = null; drop(); },
  };
}
