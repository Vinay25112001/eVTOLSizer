/* Turning an outline into lattice cells for the flow picture (d2q9.js).

   A cell is solid when its centre lies inside the outline (even-odd rule, row by row). The surface the fluid then
   feels is the stair between solid and flow cells, half a cell from each centre, so the body on the lattice is the
   outline to within about half a cell: parts thinner than a cell, such as the last few per cent of a sharp trailing
   edge, are not there at all. The count returned says how many cells were marked and what chord they span. */
import { BODY } from "./d2q9.js";

/* outline: { x, z } closed loop in chord lengths (first point = last point or not), leading edge at x = 0, z up.
   The section is turned nose-up by angleDeg about (pivotChord, 0) and that point is put at lattice (pivotX, pivotY);
   lattice y counts upward. Marks solid[] (length nx * ny) and returns { cells, firstX, lastX, firstY, lastY }. */
export function rasterOutline({ x, z, chordCells, angleDeg = 0, pivotChord = 0.25, pivotX, pivotY, nx, ny, solid, mark = BODY }) {
  const a = angleDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), n = x.length;
  const px = new Float64Array(n), py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const dx = (x[i] - pivotChord) * chordCells, dz = z[i] * chordCells;
    px[i] = pivotX + ca * dx + sa * dz;
    py[i] = pivotY - sa * dx + ca * dz;
  }
  let cells = 0, firstX = nx, lastX = -1, firstY = ny, lastY = -1;
  const cuts = [];
  for (let j = 0; j < ny; j++) {
    cuts.length = 0;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n, y1 = py[i], y2 = py[k];
      if ((y1 <= j && y2 > j) || (y2 <= j && y1 > j)) cuts.push(px[i] + (j - y1) * (px[k] - px[i]) / (y2 - y1));
    }
    cuts.sort((p, q) => p - q);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      const from = Math.max(0, Math.ceil(cuts[c])), to = Math.min(nx - 1, Math.floor(cuts[c + 1]));
      for (let i = from; i <= to; i++) {
        if (solid[j * nx + i] !== mark) { solid[j * nx + i] = mark; cells++; }
        if (i < firstX) firstX = i; if (i > lastX) lastX = i; if (j < firstY) firstY = j; if (j > lastY) lastY = j;
      }
    }
  }
  return { cells, firstX, lastX, firstY, lastY };
}

/* Area inside an outline, in the outline's own units squared (shoelace). */
export function outlineArea(x, z) {
  let s = 0;
  for (let i = 0, n = x.length; i < n; i++) { const k = (i + 1) % n; s += x[i] * z[k] - x[k] * z[i]; }
  return Math.abs(s) / 2;
}
