/* =====================================================================
   PILOT TRAINING MODULES — the course, in order
   =====================================================================
   Each entry joins a module's content (module.js) to its lesson page.
   The tab lists them in this order; progress is kept per module id.
   ===================================================================== */
import * as aoaStall from "./aoa-stall/module.js";
import AoaStallLesson from "./aoa-stall/Lesson.jsx";
import * as weightStall from "./weight-stall/module.js";
import WeightStallLesson from "./weight-stall/Lesson.jsx";

const entry = (m, Lesson) => Object.freeze({
  id: m.MODULE_ID, title: m.MODULE_TITLE, blurb: m.MODULE_BLURB, sections: m.SECTIONS, sectionIds: m.SECTION_IDS,
  questions: m.QUESTIONS, passFraction: m.PASS_FRACTION, Lesson,
});

export const MODULES = Object.freeze([entry(aoaStall, AoaStallLesson), entry(weightStall, WeightStallLesson)]);
export const moduleById = (id) => MODULES.find((m) => m.id === id) ?? null;
