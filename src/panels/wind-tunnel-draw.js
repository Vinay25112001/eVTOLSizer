/* Drawing the wind tunnel's test section on a 2D canvas (CHG-091): the circuit round it, the section on its
   turntable, the smoke, the arrows. Adds no physics and keeps no state: every function is handed what to draw.

   Two sets of coordinates meet here. The solver counts cells: cell i, j has its centre at (i, j) for the
   outline-to-cells step (engine/flow-lbm/raster.js). The smoke and the picture measure in cell widths from the
   lattice's bottom-left corner, so the same centre is at (i + 0.5, j + 0.5). sectionPath() returns the second. */
import { velocityAt } from "../engine/flow-lbm/smoke.js";
import { smokePictureSize, createSmokePicture, depositSmoke, smokeInk, smokeOpacity } from "../engine/flow-lbm/smoke-picture.js";

const D2R = Math.PI / 180;
export const TEST_SECTION_SHARE = 0.8;     // of the canvas width; the contraction and the diffuser share the rest
export const TEST_SECTION_HEIGHT = 0.78;   // of the canvas height; the tunnel's walls above and below share the rest
/* Where the test section's corners stand on the canvas, as shares of its width and of its height (stageGeometry's
   x0 / W and y0 / H, to the half pixel the height is rounded by). The plates laid over the picture are placed from
   these, inside the test section, so that they cover none of the words written above it. */
export const STAGE_INSET = { side: (1 - TEST_SECTION_SHARE) / 2, top: (1 - TEST_SECTION_HEIGHT) / 2 };
export const WALL = "#1c2227";             // the tunnel's walls, and the strip under the picture that carries its line
const STAGE = "#0b0e11";

/* The canvas for a lattice nx by ny in a box `width` CSS pixels wide: s is one cell in CSS pixels, (x0, y0) the
   test section's top-left corner. */
export function stageGeometry(width, nx, ny, pixelRatio = 1) {
  const W = Math.max(240, width), s = W * TEST_SECTION_SHARE / nx, H = Math.round(ny * s / TEST_SECTION_HEIGHT);
  return { d: Math.min(2, pixelRatio || 1), W, H, s, x0: W * (1 - TEST_SECTION_SHARE) / 2, y0: (H - ny * s) / 2, nx, ny };
}
/* Cell widths from the lattice's corner -> CSS pixels, and back. Lattice y counts upward. */
export const toCanvas = (G, x, y) => [G.x0 + x * G.s, G.y0 + (G.ny - y) * G.s];
export const toLattice = (G, cssX, cssY) => [(cssX - G.x0) / G.s, G.ny - (cssY - G.y0) / G.s];

/* The outline as drawn: [x, y] in cell widths, turned nose up by the angle about the quarter-chord point, which
   stands where the solver's body has it. */
export function sectionPath(plan, outline, angleDeg) {
  const a = angleDeg * D2R, ca = Math.cos(a), sa = Math.sin(a), out = [];
  for (let i = 0; i < outline.x.length; i++) {
    const dx = (outline.x[i] - 0.25) * plan.chord, dz = outline.z[i] * plan.chord;
    out.push([plan.pivotX + 0.5 + ca * dx + sa * dz, plan.pivotY + 0.5 - sa * dx + ca * dz]);
  }
  return out;
}

/* The circuit: settling chamber and contraction on the left, diffuser and fan on the right, the test section's
   floor and ceiling between them. `turn` is the fan's angle in radians. */
export function drawTunnel(cx, G, turn) {
  const { W, H, s, x0, y0 } = G, h = G.ny * s, x1 = x0 + G.nx * s, yc = y0 + h / 2;
  cx.fillStyle = STAGE; cx.fillRect(0, 0, W, H);
  cx.fillStyle = WALL; cx.strokeStyle = "#5c6770"; cx.lineWidth = 1.5;
  const half = (t) => h / 2 * (1 + 0.9 * (1 - t) ** 3 * (1 + 3 * t));          // a smooth contraction
  for (const sign of [1, -1]) {
    cx.beginPath();
    for (let k = 0; k <= 30; k++) { const t = k / 30, X = x0 * t, Y = yc + sign * half(t); if (k) cx.lineTo(X, Y); else cx.moveTo(X, Y); }
    cx.lineTo(x1, yc + sign * h / 2);
    for (let k = 0; k <= 10; k++) { const t = k / 10; cx.lineTo(x1 + (W - x1) * t, yc + sign * (h / 2 + (W - x1) * t * 0.12)); }
    cx.lineTo(W, sign > 0 ? H : 0); cx.lineTo(0, sign > 0 ? H : 0); cx.closePath(); cx.fill(); cx.stroke();
  }
  /* honeycomb and screens in the settling chamber */
  cx.strokeStyle = "rgba(160,175,188,.35)"; cx.lineWidth = 1;
  for (let k = 0; k < 4; k++) { const X = x0 * (0.08 + k * 0.05); cx.beginPath(); cx.moveTo(X, y0 - h * 0.85); cx.lineTo(X, y0 + h * 1.85); cx.stroke(); }
  /* the fan, seen edge on */
  const fx = W - (W - x1) * 0.35, fr = h * 0.42;
  cx.strokeStyle = "rgba(200,210,218,.55)"; cx.lineWidth = 2;
  for (let k = 0; k < 3; k++) { const a = turn + k * 2.094; cx.beginPath(); cx.moveTo(fx, yc - Math.sin(a) * fr); cx.lineTo(fx, yc + Math.sin(a) * fr * 0.2); cx.stroke(); }
  cx.fillStyle = "#5c6770"; cx.beginPath(); cx.arc(fx, yc, 4, 0, 7); cx.fill();
  cx.fillStyle = "rgba(200,210,218,.7)"; cx.font = "12px 'IBM Plex Sans', system-ui, sans-serif"; cx.textAlign = "center";
  cx.fillText("test section", (x0 + x1) / 2, y0 - 6);
  if (x0 >= 72) { cx.fillText("contraction", x0 * 0.55, y0 - 6); cx.fillText("diffuser · fan", (x1 + W) / 2, y0 - 6); }      // room for the words
  cx.strokeStyle = "#7f8b95"; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y0); cx.moveTo(x0, y0 + h); cx.lineTo(x1, y0 + h); cx.stroke();
}

/* The turntable in the side wall, centred on the quarter-chord point and marked every 5 degrees, and the rake. */
export function drawTurntable(cx, G, plan) {
  const [px, py] = toCanvas(G, plan.pivotX + 0.5, plan.pivotY + 0.5), tr = plan.chord * 0.75 * G.s;
  cx.strokeStyle = "rgba(150,165,178,.35)"; cx.lineWidth = 1; cx.beginPath(); cx.arc(px, py, tr, 0, 7); cx.stroke();
  for (let a = -30; a <= 30; a += 5) {
    const r = a * D2R, len = a % 10 ? 4 : 8;
    cx.beginPath(); cx.moveTo(px - Math.cos(r) * tr, py + Math.sin(r) * tr); cx.lineTo(px - Math.cos(r) * (tr - len), py + Math.sin(r) * (tr - len)); cx.stroke();
  }
  cx.fillStyle = "#8d98a2"; cx.fillRect(G.x0, G.y0, 3, G.ny * G.s);
}

/* The smoke's picture (engine/flow-lbm/smoke-picture.js) on a canvas of its own, kept in keep.layer. The picture
   is made again only when the lines have moved (smoke.moved) or are another smoke's, and the canvas only when the
   stage has another size; every other frame is handed the same canvas untouched. */
const newCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
export function smokeLayer(keep, G, smoke, canvasOf = newCanvas) {
  const want = smokePictureSize(G.nx, G.ny, G.nx * G.s);
  let Y = keep.layer;
  if (!Y || Y.P.nx !== G.nx || Y.P.ny !== G.ny || Y.P.w !== want.w || Y.P.h !== want.h) {
    const canvas = canvasOf(want.w, want.h), cx = canvas.getContext("2d"), image = cx.createImageData(want.w, want.h);
    smokeInk(image.data);
    Y = keep.layer = { canvas, cx, image, P: createSmokePicture(G.nx, G.ny, want.w, want.h), of: null, at: -1, made: 0 };
  }
  if (Y.of !== smoke || Y.at !== smoke.moved) {
    depositSmoke(Y.P, smoke); smokeOpacity(Y.P, Y.image.data); Y.cx.putImageData(Y.image, 0, 0);
    Y.of = smoke; Y.at = smoke.moved; Y.made++;
  }
  return Y.canvas;
}
/* The smoke: its picture laid over the test section and nothing else. The picture has its own count of pixels;
   the canvas stretches it. */
export function drawSmoke(cx, G, layer) {
  cx.imageSmoothingEnabled = true;
  cx.drawImage(layer, G.x0, G.y0, G.nx * G.s, G.ny * G.s);
}

function arrow(cx, x1, y1, x2, y2, head) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  if (Math.hypot(x2 - x1, y2 - y1) < 1.5) return;
  cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke();
  cx.beginPath(); cx.moveTo(x2, y2); cx.lineTo(x2 - head * Math.cos(a - 0.45), y2 - head * Math.sin(a - 0.45)); cx.lineTo(x2 - head * Math.cos(a + 0.45), y2 - head * Math.sin(a + 0.45)); cx.closePath(); cx.fill();
}

/* Arrows on a coarse grid: the velocity there, an arrow 0.85 of the grid's step long at 1.6 times the stream. */
export function drawVectors(cx, G, F) {
  const step = Math.max(10, Math.round(G.ny / 12)), v = [0, 0];
  cx.strokeStyle = "rgba(255,214,90,.8)"; cx.fillStyle = cx.strokeStyle; cx.lineWidth = 1.2;
  for (let j = step / 2; j < G.ny; j += step) for (let i = step / 2; i < G.nx; i += step) {
    if (!velocityAt(F, i, j, v)) continue;
    const k = step * 0.85 / (1.6 * F.speed), [X, Y] = toCanvas(G, i, j);
    arrow(cx, X, Y, X + v[0] * k * G.s, Y - v[1] * k * G.s, 4);
  }
}

/* The section itself, drawn from its outline over the cells the solver sees. */
export function drawSection(cx, G, path) {
  cx.beginPath();
  path.forEach(([x, y], i) => { const [X, Y] = toCanvas(G, x, y); if (i) cx.lineTo(X, Y); else cx.moveTo(X, Y); });
  cx.closePath(); cx.fillStyle = "#2b333a"; cx.fill();
  cx.strokeStyle = "#9aa6b0"; cx.lineWidth = 1; cx.stroke();
}
