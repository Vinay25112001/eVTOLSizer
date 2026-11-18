/* =====================================================================
   PILOT TRAINING SOURCES — the FAA source units the lessons cite
   =====================================================================
   A curated copy of the entries the lessons use from the discovery map,
   docs/pilot-training/source-map.json (343 units over both handbooks).
   The full map is 975 kB and is not shipped to the browser; this subset
   is, and validation/pilot-training.mjs checks every field here against
   the map so the two cannot drift.

   A lesson cites a unit by `unit` and, where it matters, the exact pages
   with `pdf` (page number in the PDF file) and `printed` (the folio). The
   check also confirms each cited PDF page falls inside its unit.
   ===================================================================== */

export const DOCUMENTS = Object.freeze({
  AFH: { id: "FAA-H-8083-3C", title: "Airplane Flying Handbook", year: 2021 },
  PHAK: { id: "FAA-H-8083-25C", title: "Pilot's Handbook of Aeronautical Knowledge", year: 2023 },
});

export const SOURCE_UNITS = Object.freeze({
  "PHAK-4-04": { document: "PHAK", chapter: "4: Principles of Flight", section: "Newton's Third Law; Bernoulli's Principle; Airfoil Design", pdfPages: [93, 95], printedPages: "4-6 to 4-8" },
  "PHAK-5-01": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Forces Acting on the Aircraft", pdfPages: [98, 99], printedPages: "5-1 to 5-2" },
  "PHAK-5-02": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Forces Acting on the Aircraft", pdfPages: [100, 102], printedPages: "5-3 to 5-5" },
  "PHAK-5-10": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Aerodynamic Forces in Flight Maneuvers; Stalls; Angle of Attack Indicators", pdfPages: [122, 124], printedPages: "5-25 to 5-27" },
  "PHAK-5-13": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Load Factors", pdfPages: [130, 131], printedPages: "5-33 to 5-34" },
  "PHAK-5-14": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Load Factors", pdfPages: [132, 133], printedPages: "5-35 to 5-36" },
  "PHAK-5-15": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Load Factors", pdfPages: [134, 135], printedPages: "5-37 to 5-38" },
  "PHAK-5-16": { document: "PHAK", chapter: "5: Aerodynamics of Flight", section: "Rate of Turn; Radius of Turn", pdfPages: [136, 138], printedPages: "5-39 to 5-41" },
  "PHAK-8-04": { document: "PHAK", chapter: "8: Flight Instruments", section: "Airspeed Indicator (cont.)", pdfPages: [211, 211], printedPages: "8-9" },
  "PHAK-10-01": { document: "PHAK", chapter: "10: Weight and Balance", section: "Introduction; Weight Control; Effects of Weight; Weight Changes", pdfPages: [245, 246], printedPages: "10-1 to 10-2" },
  "PHAK-11-03": { document: "PHAK", chapter: "11: Aircraft Performance", section: "Straight-and-Level Flight; Climb Performance", pdfPages: [262, 264], printedPages: "11-6 to 11-8" },
  "AFH-5-03": { document: "AFH", chapter: "5: Maintaining Aircraft Control: Upset Prevention and Recovery Training", section: "Angle of Attack; Slow Flight", pdfPages: [114, 115], printedPages: "5-9 to 5-10" },
  "AFH-5-05": { document: "AFH", chapter: "5: Maintaining Aircraft Control: Upset Prevention and Recovery Training", section: "Stalls", pdfPages: [117, 120], printedPages: "5-12 to 5-15" },
  "AFH-5-07": { document: "AFH", chapter: "5: Maintaining Aircraft Control: Upset Prevention and Recovery Training", section: "Stalls", pdfPages: [123, 126], printedPages: "5-18 to 5-21" },
  "AFH-10-01": { document: "AFH", chapter: "10: Performance Maneuvers", section: "Introduction; Steep Turns", pdfPages: [210, 211], printedPages: "10-1 to 10-2" },
});

/* A citation as a reader sees it: "PHAK (FAA-H-8083-25C) ch. 5, p. 5-25". */
export function describeCitation(ref) {
  const u = SOURCE_UNITS[ref?.unit];
  if (!u) return null;
  const d = DOCUMENTS[u.document];
  return { ...u, unitId: ref.unit, docId: d.id, docTitle: d.title, docYear: d.year,
           printed: ref.printed ?? u.printedPages, pdf: ref.pdf ?? u.pdfPages, note: ref.note ?? null };
}
