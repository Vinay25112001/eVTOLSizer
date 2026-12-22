/* =====================================================================
   A PASTED SECTION POLAR (eVTOL Wing & Aero tab), CHG-089
   =====================================================================
   The paste box turns a section polar into the custom airfoil the sizing
   reads (engine/airfoils.js selectAirfoil): CLmax, the minimum-drag point
   (CDmin and the design CL, CLd), the drag-polar factor k of
   CD = CDmin + k (CL - CLd)^2, the pitching moment CM and the thickness
   ratio t/c.

   THE DEFECTS THIS CLOSES (N-205..N-207). Before CHG-089 the tab read the
   first three columns as alpha, CL and CD and then
     - invented CM as the mean of -0.01 CL (N-205): a polar of alpha, CL and
       CD holds no moment, yet that CM set the tail trim and the ruddervator
       deflection (engine.js, CM_ac) and weighed in the airfoil selection;
     - set t/c to 0.12 for every polar (N-206), read by the selection score
       and the OpenVSP export's section;
     - fitted k as sum(x y) / sum(x) with x = (CL - CLd)^2 (N-207): least
       squares through the origin for y = k x is sum(x y) / sum(x^2), and
       when no fit was possible it fell back to an unsourced 0.012.

   NOW. The columns are found by name, on a header line naming alpha, CL,
   CD and CM (any case; other columns are ignored), so the moment is the
   polar's own. XFOIL's saved polar has seven columns, read in
   this order by FAST-OAD's XFOIL reader (xfoil_polar.py, after 12 lines of
   preamble): alpha, CL, CD, CDp, CM, Top_Xtr, Bot_Xtr. That header was not
   checked against a file XFOIL wrote, which is why the names, not their
   positions, are what is read; lines above the header and the dashed line
   under it are skipped. A polar whose header names no CM column is refused: the
   sizing trims the tail on that moment. The stored CM is the polar's at its
   minimum-drag point, the point that sets CDmin and CLd. t/c is typed by
   the user, 0 < t/c < 1. k is the least-squares fit through the origin,
   and a polar whose CL does not vary is refused rather than given a k.

   Where the moment is taken about is the polar's: XFOIL defines CM about
   the point (0.25, 0), "which is not necessarily the airfoil's 1/4 chord
   point" (XFOIL 6.9 User Primer). The library's values are moments about
   the aerodynamic centre; the two agree where that centre is at the
   quarter chord.

   A polar parsed here carries cmFromPolar: true. A design saved before
   CHG-089 carries a pasted polar without it, whose CM was guessed; the app
   does not apply that polar on opening (App.jsx, openDesign) and asks for
   the polar again, since the file keeps no polar points to refit.
   ===================================================================== */

const WANT = ["alpha", "cl", "cd", "cm"];
const PASTED_NAME = "Custom (User)";
const cellsOf = (line) => line.split(/[\s,;]+/).filter(Boolean);
const isNumber = (s) => /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s);

/** True when a stored custom airfoil came from this parser (its CM is the polar's). */
export const isCurrentPastedPolar = (af) => !!af && af.cmFromPolar === true;

/** True for a polar the paste box made before CHG-089: its name, without the marker.
    A custom airfoil given another way (api.js size, with the caller's own CM) is not one. */
export const isOldPastedPolar = (af) => !!af && af.name === PASTED_NAME && !isCurrentPastedPolar(af);

/**
 * Parse a pasted polar and the typed t/c into the custom airfoil the sizing reads.
 * Throws an Error whose message says what is missing.
 */
export function parsePastedPolar(text, tcInput) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let headerAt = -1, col = null;
  lines.forEach((line, i) => {
    const names = cellsOf(line).map((c) => c.toLowerCase());
    if (!(names.includes("alpha") && names.includes("cl") && names.includes("cd"))) return;
    const found = {};
    for (const w of WANT) {
      const at = names.flatMap((n, j) => (n === w ? [j] : []));
      if (at.length > 1) throw new Error(`The header names ${w.toUpperCase()} more than once; give one column per quantity.`);
      found[w] = at.length ? at[0] : -1;
    }
    headerAt = i; col = found;
  });
  if (headerAt < 0) throw new Error("Give a header line naming the columns: alpha, CL, CD and CM (other columns are ignored).");
  if (col.cm < 0) throw new Error("The polar's header names no CM column. The sizing trims the tail on the section's pitching moment, so a polar without one is not applied.");
  const pts = [];
  for (const line of lines.slice(headerAt + 1)) {
    const c = cellsOf(line);
    if (!WANT.every((w) => isNumber(c[col[w]] ?? ""))) continue;
    pts.push({ alpha: +c[col.alpha], CL: +c[col.cl], CD: +c[col.cd], CM: +c[col.cm] });
  }
  if (pts.length < 5) throw new Error(`Need at least 5 rows of numbers under the header; found ${pts.length}.`);
  const tc = Number(String(tcInput ?? "").trim() === "" ? NaN : tcInput);
  if (!(tc > 0 && tc < 1)) throw new Error("Type the section's t/c (thickness over chord), a number between 0 and 1.");
  return { name: PASTED_NAME, tc, ...sectionFromPoints(pts), cmFromPolar: true, points: pts.length };
}

/**
 * The numbers the sizing reads from a section polar's points ({ CL, CD, CM } each): CLmax, the
 * minimum-drag point (CDmin at CLd, and the CM there) and k of CD = CDmin + k (CL - CLd)^2, least
 * squares through the origin. Shared by the paste box above and by a polar computed in the app
 * (lib/section-polar.js, CHG-090), so the two cannot fit differently.
 */
export function sectionFromPoints(pts) {
  const CLmax = Math.max(...pts.map((p) => p.CL));
  const best = pts.reduce((a, b) => (b.CD < a.CD ? b : a));
  let sxy = 0, sxx = 0;
  for (const p of pts) { const x = (p.CL - best.CL) ** 2, y = p.CD - best.CD; sxy += x * y; sxx += x * x; }
  if (!(sxx > 0)) throw new Error("The polar's CL does not vary, so no drag polar can be fitted.");
  return { CLmax, CLd: best.CL, CDmin: best.CD, kPolar: sxy / sxx, CM: best.CM };
}
