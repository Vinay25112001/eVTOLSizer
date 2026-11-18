/* =====================================================================
   HANDBOOK ERRATA — internal registry
   =====================================================================
   Numerical or editorial slips found in the source pages during
   discovery (docs/pilot-training/SOURCE_REGISTER.md and source-map.json)
   and re-checked against the PDF text on 2026-10-30. The lessons never
   copy a printed number that does not follow from the handbook's own
   relation; where a lesson meets an affected passage it shows the short
   `sourceNote`, worded neutrally. This list is not shown to students as a
   whole.
   ===================================================================== */

export const ERRATA = Object.freeze([
  { id: "PHAK-5-35-a", document: "PHAK", printed: "5-35", pdf: 132, unit: "PHAK-5-14",
    printedStatement: "A turn producing a load factor of 3 in an aircraft with a 45-knot unaccelerated stall speed requires keeping the airspeed above 75 knots; the text associates a load factor of 3 with a bank of more than 72°.",
    independent: "45 × √3 = 77.9 kt. A load factor of 3 occurs at 70.5° of bank; 72° gives 3.24 g and 81 kt.",
    reason: "Vs(n) = Vs √n, the relation stated on the same page; Figure 5-54's own worked example lands near 78 kt.",
    impact: "The lesson computes 78 kt and notes the difference.",
    sourceNote: "PHAK p. 5-35 prints 75 kt for this case; Vs √n gives 78 kt (45 × √3), consistent with the handbook's Figure 5-54." },
  { id: "PHAK-5-36-a", document: "PHAK", printed: "5-36", pdf: 133, unit: "PHAK-5-14",
    printedStatement: "With a 60-knot stall speed, a high-speed stall at 112 knots would produce a load factor of 4 Gs.",
    independent: "(112 / 60)² = 3.48 g; 4 g is reached at 60 × √4 = 120 kt.",
    reason: "n = (V / Vs)², the relation the same section uses.",
    impact: "Not quoted. Questions use independently computed values.",
    sourceNote: "PHAK p. 5-36 pairs 112 kt with 4 g for a 60-kt stall speed; (112/60)² is 3.5 g, and 4 g needs 120 kt." },
  { id: "PHAK-5-37-a", document: "PHAK", printed: "5-37", pdf: 134, unit: "PHAK-5-15",
    printedStatement: "The Vg example aircraft develops 1 G at 64 mph, 2 G at 92 mph, 3 G at 112 mph and 4.4 G at 137 mph; the text refers to it as Figure 5-53.",
    independent: "64 √n gives 90.5, 110.9 and 134.2 mph; the printed speeds imply a stall speed of about 65 mph. The Vg diagram is Figure 5-55.",
    reason: "n = (V / Vs)²; Figure 5-53 is the load-factor-versus-bank chart.",
    impact: "The V-n lesson draws its own boundary from n = (V/Vs)² and does not reuse the printed speeds.",
    sourceNote: "The Vg diagram in PHAK is Figure 5-55 (the text on p. 5-37 says 5-53); its printed speeds correspond to a stall speed of about 65 mph." },
  { id: "PHAK-5-37-b", document: "PHAK", printed: "5-37", pdf: 134, unit: "PHAK-5-15",
    printedStatement: "Limit load is described as a load that causes permanent bending.",
    independent: "PHAK p. 5-33 states structures are designed to carry limit loads without damage; the 1.5 safety factor takes them to ultimate.",
    reason: "Internal consistency with p. 5-33 and the category table on p. 5-34.",
    impact: "The lesson defines limit load as the largest load expected in service, carried without damage.",
    sourceNote: "The lesson uses the definition on PHAK p. 5-33: limit loads are carried without damage, and a 1.5 factor of safety is added above them." },
  { id: "PHAK-5-5-a", document: "PHAK", printed: "5-5", pdf: 102, unit: "PHAK-5-02",
    printedStatement: "Air density at 18,000 ft is one-half its sea-level value.",
    independent: "In the standard atmosphere PRESSURE halves near 18,000 ft; density there is about 0.56 of sea level and halves near 22,000 ft.",
    reason: "ISA: σ(18,000 ft) = 0.563.",
    impact: "The lift lesson uses sea-level density only and does not repeat the statement.",
    sourceNote: "At 18,000 ft it is pressure that is about half of sea level; density is about 56 %." },
  { id: "PHAK-5-39-a", document: "PHAK", printed: "5-39", pdf: 136, unit: "PHAK-5-16",
    printedStatement: "ROT = 1,091 × tan φ / V and R = V² / (11.26 × tan φ), V in knots TAS; at 120 kt and 30° of bank the radius is 2,215 ft and the rate 5.25 °/s; at 240 kt the radius is 8,861 ft and the rate 2.62 °/s (2.63 in the running text).",
    independent: "From R = V²/(g tan φ) and ω = g tan φ / V with standard gravity and 1 kt = 1.68781 ft/s the constants are 1,092.2 and 11.294: 2,208 ft and 5.25 °/s at 120 kt; 8,833 ft and 2.63 °/s at 240 kt.",
    reason: "The two printed constants are rounded; 11.26 is 0.3 % low, which puts every printed radius 0.3 % high. The conclusions (doubling speed quadruples the radius; the canyon example) are unchanged.",
    impact: "The flight sheet computes the radius and rate from g and the knot definition and does not reuse the printed constants or radii.",
    sourceNote: "PHAK p. 5-39 rounds its constants (1,091 and 11.26). Worked from g they are 1,092 and 11.29, so 120 kt at 30° gives 2,208 ft rather than the printed 2,215 ft." },
]);

export const erratumById = (id) => ERRATA.find((e) => e.id === id) ?? null;
