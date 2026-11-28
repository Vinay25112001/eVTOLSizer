/* =====================================================================
   PILOT TRAINING PROGRESS — this browser only
   =====================================================================
   Kept in localStorage under a VERSIONED key. Nothing is sent anywhere:
   no account, no Supabase, no backend (holder decision 4). A stored record
   from another schema version, or one that does not parse, is set aside
   and a fresh record started, so a future schema change cannot crash the
   lesson. Every storage call is guarded: private windows and blocked site
   data throw on access, and the lesson must still work, just without
   remembering.
   ===================================================================== */

export const PROGRESS_KEY = "evtol_pilotTraining_v1";
export const PROGRESS_VERSION = 1;

const emptyModule = () => ({ opened: false, sections: {}, labDone: false, attempts: 0, bestScore: null, complete: false });
export const emptyProgress = () => ({ version: PROGRESS_VERSION, modules: {} });

function storage(store) {
  if (store) return store;
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

export function loadProgress(store) {
  const s = storage(store);
  if (!s) return emptyProgress();
  try {
    const raw = s.getItem(PROGRESS_KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw);
    if (!p || p.version !== PROGRESS_VERSION || typeof p.modules !== "object" || p.modules === null) return emptyProgress();
    return p;
  } catch { return emptyProgress(); }
}

export function saveProgress(progress, store) {
  const s = storage(store);
  if (!s) return false;
  try { s.setItem(PROGRESS_KEY, JSON.stringify(progress)); return true; } catch { return false; }
}

export function resetProgress(store) {
  const s = storage(store);
  try { s?.removeItem(PROGRESS_KEY); } catch { /* nothing stored, nothing to clear */ }
  return emptyProgress();
}

export const moduleProgress = (progress, moduleId) => ({ ...emptyModule(), ...(progress?.modules?.[moduleId] ?? {}) });

/* Pure updates: each returns a new progress object. */
function withModule(progress, moduleId, change) {
  const m = moduleProgress(progress, moduleId);
  return { ...progress, version: PROGRESS_VERSION, modules: { ...progress.modules, [moduleId]: { ...m, ...change(m) } } };
}
export const markOpened = (p, id) => withModule(p, id, () => ({ opened: true }));
export const markSection = (p, id, sectionId) => withModule(p, id, (m) => ({ sections: { ...m.sections, [sectionId]: true } }));
export const markLab = (p, id) => withModule(p, id, () => ({ labDone: true }));
export function recordAttempt(p, id, score, total, passFraction = 0.75) {
  return withModule(p, id, (m) => {
    const pct = total > 0 ? Math.round(100 * score / total) : 0;
    const best = m.bestScore === null ? pct : Math.max(m.bestScore, pct);
    return { attempts: m.attempts + 1, bestScore: best, passed: best >= 100 * passFraction };
  });
}

/* Complete = every lesson section read, the lab done, the check passed. */
export function isModuleComplete(m, sectionIds) {
  return sectionIds.every((s) => m.sections[s]) && m.labDone && m.passed === true;
}
