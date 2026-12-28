/* =====================================================================
   STRUCTURAL MATERIALS — eight airframe materials, each value as printed
   =====================================================================
   Every figure below is kept in the unit its source prints it in and was
   read off a rendered page image of that source (the text layer was used
   only to find the page). SI values are converted here with exact factors.

   SOURCES (the only three; MatWeb and ASM are not used):
   - MIL-HDBK-5J, "Metallic Materials and Elements for Aerospace Vehicle
     Structures", 31 January 2003. Cancelled; superseded by MMPDS, which
     was not consulted. Design values: A-basis (99 % of the population
     above it, 95 % confidence) or S-basis (the specification minimum).
   - NCAMP (National Center for Advanced Materials Performance), material
     property data reports, Distribution A: Hexcel 8552 IM7 unidirectional
     tape, CAM-RP-2009-015 Rev B (16 April 2019), and Hexcel 8552S AS4 3K
     plain weave. MEANS, room temperature dry (RTD), normalized to the
     cured ply thickness, of the 25/50/25 laminate (25 % 0°, 50 % ±45°,
     25 % 90°): quasi-isotropic, so in-plane it compares with a metal sheet.
   - Wood Handbook FPL-GTR-282 (USDA Forest Products Laboratory, 2021),
     chapter 5, Senalik & Farber, Table 5-3a: clear, straight-grained
     specimens at 12 % moisture content, MEANS.

   WHAT "STRENGTH" MEANS HERE: the lower of tension and compression, the
   first loss of load-carrying in a part loaded both ways: yield for the
   metals (Fty, Fcy, L direction), failure for the laminates (unnotched
   tension and compression) and for wood (compression parallel to grain;
   tension parallel is not in Table 5-3a). E is the tension modulus.

   THE BASES DIFFER, AND THAT FAVOURS THE COMPOSITES AND THE WOOD: an
   A- or S-basis value sits below the mean by design. The table says which.
   ===================================================================== */

export const KSI_MPA = 6.894757293168361;          // 1 ksi = 1000 lbf/in² (lbf 4.4482216152605 N, in 0.0254 m)
export const LB_IN3_KG_M3 = 0.45359237 / 0.0254 ** 3;  // 27,679.9 kg/m³
export const WATER_KG_M3 = 1000;                    // specific gravity reference, as the Wood Handbook uses it

export const MATERIAL_SOURCES = Object.freeze({
  hdbk5j: "MIL-HDBK-5J (31 Jan 2003; cancelled, superseded by MMPDS)",
  ncampIm7: "NCAMP CAM-RP-2009-015 Rev B, Hexcel 8552 IM7 unidirectional tape (16 Apr 2019)",
  ncampAs4: "NCAMP material property data report, Hexcel 8552S AS4 3K plain weave",
  wood: "Wood Handbook FPL-GTR-282 (2021), ch. 5, Table 5-3a",
});

/* As printed. Metals: ksi, 10³ ksi, lb/in³ (L direction). Laminates: ksi, Msi, g/cm³. Wood: kPa, MPa, specific gravity. */
export const PRINTED = Object.freeze({
  "2024-T3": { source: "hdbk5j", where: "Table 3.2.3.0(b1), p. 3-71", form: "sheet, 0.010-0.128 in", basis: "A",
               Ftu: 64, Fty: 47, Fcy: 39, E: 10.5, G: 4.0, mu: 0.33, omega: 0.100 },
  "6061-T6": { source: "hdbk5j", where: "Table 3.6.2.0(b1), p. 3-264", form: "sheet, 0.010-0.249 in", basis: "A",
               Ftu: 42, Fty: 36, Fcy: 35, E: 9.9, G: 3.8, mu: 0.33, omega: 0.098 },
  "7075-T6": { source: "hdbk5j", where: "Table 3.7.6.0(b1), p. 3-371", form: "sheet, 0.040-0.125 in", basis: "A",
               Ftu: 78, Fty: 70, Fcy: 69, E: 10.3, G: 3.9, mu: 0.33, omega: 0.101 },
  "Ti-6Al-4V": { source: "hdbk5j", where: "Table 5.4.1.0(b), p. 5-53", form: "annealed sheet, up to 0.1875 in", basis: "A",
               Ftu: 134, Fty: 126, Fcy: 133, E: 16.0, G: 6.2, mu: 0.31, omega: 0.160 },
  "AISI 4130": { source: "hdbk5j", where: "Table 2.3.1.0(c1)", form: "normalized and tempered (stress relieved) sheet, strip, plate and tubing, up to 0.188 in", basis: "S",
               Ftu: 95, Fty: 75, Fcy: 75, E: 29.0, G: 11.0, mu: 0.32, omega: 0.283 },
  "IM7/8552": { source: "ncampIm7", where: "Table 2-2 (laminate summary); density on the LT test sheet", form: "25/50/25 laminate of unidirectional tape", basis: "mean",
               UNT: 104.69, UNC: 87.05, E: 8.39, rho_gcc: 1.58 },
  "AS4 PW/8552S": { source: "ncampAs4", where: "Table 2-2 (laminate summary); density on the warp tension test sheet", form: "25/50/25 laminate of 3K plain weave", basis: "mean",
               UNT: 83.82, UNC: 90.57, E: 6.75, rho_gcc: 1.57 },
  "Sitka spruce": { source: "wood", where: "Table 5-3a, footnotes b and c", form: "clear wood, 12 % moisture content", basis: "mean",
               SG: 0.40, MOE_MPa: 10800, MOR_kPa: 70000, Cpar_kPa: 38700 },
});

/* The Wood Handbook's MOE is from a centre-loaded beam at span/depth 14 and
   includes shear deflection; its footnote c: "the modulus can be increased
   by 10%". Its specific gravity is ovendry weight over volume at 12 %
   moisture content (footnote b), so the density at 12 % is SG × 1000 ×
   1.12, moisture content being on the ovendry-weight basis. */
export const WOOD_SHEAR_CORRECTION = 1.10;
export const WOOD_MOISTURE = 0.12;

const FAMILY = { hdbk5j: "metal", ncampIm7: "composite", ncampAs4: "composite", wood: "wood" };

function toSI(id, p) {
  const fam = FAMILY[p.source];
  if (fam === "metal") return {
    E_GPa: p.E * KSI_MPA, strength_MPa: Math.min(p.Fty, p.Fcy) * KSI_MPA, rho: p.omega * LB_IN3_KG_M3,
    governs: p.Fcy < p.Fty ? "compression yield" : p.Fty < p.Fcy ? "tension yield" : "tension and compression yield",
  };
  if (fam === "composite") return {
    E_GPa: p.E * KSI_MPA, strength_MPa: Math.min(p.UNT, p.UNC) * KSI_MPA, rho: p.rho_gcc * 1000,
    governs: p.UNC < p.UNT ? "unnotched compression" : "unnotched tension",
  };
  return {
    E_GPa: p.MOE_MPa * WOOD_SHEAR_CORRECTION / 1000, strength_MPa: p.Cpar_kPa / 1000,
    rho: p.SG * WATER_KG_M3 * (1 + WOOD_MOISTURE), governs: "compression parallel to grain",
  };
}

export const STRUCTURAL_MATERIALS = Object.freeze(Object.entries(PRINTED).map(([id, p]) => Object.freeze({
  id, family: FAMILY[p.source], source: MATERIAL_SOURCES[p.source], where: p.where, form: p.form, basis: p.basis,
  ...toSI(id, p),
})));
export const materialById = (id) => STRUCTURAL_MATERIALS.find((m) => m.id === id) ?? null;
