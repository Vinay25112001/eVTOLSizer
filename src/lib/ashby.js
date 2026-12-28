/* =====================================================================
   MATERIAL INDICES — which material makes the lightest part for a job
   =====================================================================
   A part has a job (carry a load, or deflect no more than so much), a
   shape that is fixed except for one free dimension, and a length. Size
   the free dimension to just do the job and the mass that results is
   the job's constants times rho / E^n (stiffness) or rho / s^n (strength).
   So the lightest material maximises E^n / rho or s^n / rho: its index
   (Ashby's method). The exponents, derived here for the three shapes the
   card offers (the gate sizes each part numerically and checks them):

   TIE, OR A THIN TUBE OF SET DIAMETER (free: the area, or the wall)
     tie stiffness  k = E A / L,             m = rho A L      -> m ~ rho / E
     tie strength   F = s A,                  m ~ rho / s
     tube bending   k ~ E pi r^3 t / L^3,     m = rho 2 pi r t L -> rho / E
                    M = s pi r^2 t            -> rho / s
   BEAM OF FREE SIZE (square section b x b, bending)
     k ~ E b^4 / 12 / L^3 -> b^2 ~ E^-1/2     m = rho b^2 L  -> rho / E^(1/2)
     M = s b^3 / 6        -> b^2 ~ s^-2/3                     -> rho / s^(2/3)
   PANEL OF SET WIDTH AND SPAN (free: the thickness t, bending)
     k ~ E w t^3 / 12 / L^3 -> t ~ E^-1/3     m = rho w t L  -> rho / E^(1/3)
     M = s w t^2 / 6        -> t ~ s^-1/2                     -> rho / s^(1/2)

   NOT IN THE INDEX: buckling of a thin wall or panel, joints, fatigue,
   damage, temperature, moisture, the way a laminate's strength falls
   at a hole (OHT, OHC), cost. A tube's wall cannot thin without limit.
   ===================================================================== */

export const DESIGN_CASES = Object.freeze({
  tie: Object.freeze({ label: "Tie, or a tube of set diameter", free: "the cross-section area or the wall thickness", nE: 1, nS: 1 }),
  beam: Object.freeze({ label: "Beam of free size, in bending", free: "the section's size (shape kept)", nE: 1 / 2, nS: 2 / 3 }),
  panel: Object.freeze({ label: "Panel of set width and span, in bending", free: "the thickness", nE: 1 / 3, nS: 1 / 2 }),
});
export const LIMITS = Object.freeze(["stiffness", "strength"]);

/* The index in SI (Pa^n per kg/m³). Only ratios of it are shown. */
export function materialIndex(m, caseId, limit) {
  const c = DESIGN_CASES[caseId];
  if (!c) throw new Error(`unknown design case ${caseId}`);
  if (limit === "stiffness") return (m.E_GPa * 1e9) ** c.nE / m.rho;
  if (limit === "strength") return (m.strength_MPa * 1e6) ** c.nS / m.rho;
  throw new Error(`unknown limit ${limit}`);
}

/* Best first; relMass is the part's mass for the same job over the lightest one's. */
export function rankMaterials(materials, caseId, limit) {
  const rows = materials.map((m) => ({ m, index: materialIndex(m, caseId, limit) }));
  rows.sort((a, b) => b.index - a.index);
  const best = rows[0]?.index ?? 1;
  return rows.map((r, i) => ({ ...r, rank: i + 1, relMass: best / r.index }));
}

/* The slope of the guide line on log(property) against log(density): a
   constant index y^n / rho is y = (M rho)^(1/n). */
export const guideSlope = (caseId, limit) => 1 / (limit === "stiffness" ? DESIGN_CASES[caseId].nE : DESIGN_CASES[caseId].nS);
