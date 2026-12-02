/* =====================================================================
   WHERE THE FIN STANDS ON THE BODY
   =====================================================================
   The crown of the side outline falls toward the tail, so the fin's root
   is not at half the body's depth. Three modules each wrote H/2 for it and
   the T-tail measured its height from the body's centre line, so the same
   tailplane was "92 % up the fin" in the text and 58 % up it on the sheet
   (audit F-G08). The crown is read here out of the outline's own points,
   for the reason fuselageOutlinePoints() gives: a second description of
   the curve drifts from the first.
   Imports nothing, so geometry.js can call it.
   ===================================================================== */

/* The crown: nose to tail tip, the first pass of the outline. */
export function crownPoints(outline) {
  const L = Math.max(...outline.map((p) => p.x));
  const tip = outline.findIndex((p) => p.x >= L - 1e-9);
  return outline.slice(0, tip + 1);
}

/* Crown height at a station; beyond the tail tip, the tip's own. */
export function crownZAt(outline, x) {
  const c = crownPoints(outline);
  if (x <= c[0].x) return c[0].z;
  for (let i = 1; i < c.length; i++) {
    if (c[i].x < x) continue;
    const a = c[i - 1], b = c[i];
    return a.z + (b.z - a.z) * ((x - a.x) / Math.max(b.x - a.x, 1e-12));
  }
  return c[c.length - 1].z;
}

/* Where the fin's straight trailing edge, continued down, meets the body.
   A fin whose trailing edge passes behind the tail tip stops at the tip's
   height. `fin` carries rootLE, root, tip, height, rootZ and sweepLE. */
export function finTrailingFoot(outline, fin) {
  const k = (fin.height * Math.tan(fin.sweepLE) + fin.tip - fin.root) / Math.max(fin.height, 1e-9);
  const xTE = (z) => fin.rootLE + fin.root + (z - fin.rootZ) * k;
  const c = crownPoints(outline);
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1], b = c[i];
    const fa = a.x - xTE(a.z), fb = b.x - xTE(b.z);
    if (fb < 0 || a.x < fin.rootLE) continue;
    const t = fa >= 0 ? 0 : fa / (fa - fb);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }
  const z = c[c.length - 1].z;
  return { x: xTE(z), z };
}

/* The fin's lower edge on the body, from the trailing edge forward to the
   root leading edge, so the drawn fin closes on the drawn crown. */
export function finLowerEdge(outline, fin) {
  const foot = finTrailingFoot(outline, fin);
  const on = crownPoints(outline).filter((p) => p.x > fin.rootLE + 1e-9 && p.x < foot.x - 1e-9)
    .map((p) => [p.x, p.z]);
  return [[fin.rootLE, fin.rootZ], ...on, [foot.x, foot.z]].reverse();
}
