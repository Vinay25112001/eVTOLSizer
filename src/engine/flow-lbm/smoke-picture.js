/* The smoke as a picture (CHG-091): the lines of smoke.js put on a grid of pixels by hand. No physics, no DOM.

   Why by hand. Stroked with the canvas's own pen (a wide faint pass under a thin bright one), the smoke behind a
   stalled section took 40 to 75 ms a frame in Edge on a laptop: 20 to 26 frames a second, and 13 to 17 on a screen
   with two device pixels to a CSS pixel. The time went to the wide soft pass and grew with the screen. Put down
   here, the same smoke takes about 5 ms a frame whatever the screen: 52 to 60 frames a second in the same test.

   What is drawn is the amount of smoke, not a line of one brightness. Two neighbours on a line are let out
   `spacing` cells apart, and the piece between them holds the same smoke however far the air has since pulled them
   apart or pushed them together. Its strength per unit length is therefore spacing / (how far apart they are
   now): smoke thins where a line is pulled out and thickens where it bunches, up to SMOKE_DENSEST. Strengths add
   where lines lie over one another, and the sum becomes opacity by 1 - exp(-SMOKE_GAIN * strength), which never
   passes 1.

   How a piece is put down. Along its longer direction it is a run one pixel wide; in each column (or row) of the
   run its strength is shared between the two pixels it passes between, in proportion to how near it is to each,
   and SMOKE_SPREAD of what each of the two gets is put on the pixels on either side of it as well: the soft edge.
   A run written along x covers the columns whose centres lie in [ax, bx), so two pieces that meet share no column
   and leave none out. A sloping piece is longer than its run, and its columns are weighted by that. */

export const SMOKE_JOIN = 7;               // cells: neighbours further apart are not joined, the smoke between them is too thin to show
export const SMOKE_DENSEST = 1.5;          // the most a bunched piece counts for, in times the strength it was let out with
export const SMOKE_FADE = [0.95, 0.35];    // the strength left at the west and at the east end of the tunnel
export const SMOKE_SPREAD = 0.23;          // of what a pixel gets, the share also put on the pixel on either side of it
export const SMOKE_GAIN = 2.7;             // opacity = 1 - exp(-SMOKE_GAIN * strength)
export const SMOKE_INK = [238, 243, 247];
export const SMOKE_WIDEST = 900;           // pixels across, at most, so that a frame costs no more in a wide window

/* The pixels for a test section `cssWide` CSS pixels across: one to a CSS pixel, whatever the screen's own pixels,
   so that a line of smoke has the same weight on every screen; and no more than SMOKE_WIDEST across. The canvas
   stretches the picture over the test section. */
export function smokePictureSize(nx, ny, cssWide) {
  const w = Math.min(SMOKE_WIDEST, Math.max(1, Math.round(cssWide) || 1));
  return { w, h: Math.max(1, Math.round(w * ny / nx)) };
}

export function createSmokePicture(nx, ny, w, h) {
  return { nx, ny, w, h, strength: new Float32Array(w * h) };
}

/* One piece from (ax, ay) to (bx, by), in pixels, `amount` to a pixel of its length. */
function piece(I, w, h, ax, ay, bx, by, amount) {
  const g = SMOKE_SPREAD;
  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    if (bx < ax) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
    const m = (by - ay) / (bx - ax), a = amount * Math.sqrt(1 + m * m);
    for (let X = Math.max(0, Math.ceil(ax - 0.5)), X1 = Math.min(w, Math.ceil(bx - 0.5)); X < X1; X++) {
      const Y = ay + m * (X + 0.5 - ax) - 0.5, Y0 = Math.floor(Y), f = Y - Y0, k = Y0 * w + X;
      if (Y0 >= 1 && Y0 <= h) I[k - w] += a * g * (1 - f);
      if (Y0 >= 0 && Y0 < h) I[k] += a * (1 - f + g * f);
      if (Y0 >= -1 && Y0 < h - 1) I[k + w] += a * (f + g * (1 - f));
      if (Y0 >= -2 && Y0 < h - 2) I[k + 2 * w] += a * g * f;
    }
  } else {
    if (by < ay) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
    const m = (bx - ax) / (by - ay), a = amount * Math.sqrt(1 + m * m);
    for (let Y = Math.max(0, Math.ceil(ay - 0.5)), Y1 = Math.min(h, Math.ceil(by - 0.5)); Y < Y1; Y++) {
      const X = ax + m * (Y + 0.5 - ay) - 0.5, X0 = Math.floor(X), f = X - X0, k = Y * w + X0;
      if (X0 >= 1 && X0 <= w) I[k - 1] += a * g * (1 - f);
      if (X0 >= 0 && X0 < w) I[k] += a * (1 - f + g * f);
      if (X0 >= -1 && X0 < w - 1) I[k + 1] += a * (f + g * (1 - f));
      if (X0 >= -2 && X0 < w - 2) I[k + 2] += a * g * f;
    }
  }
}

/* The strength of smoke at every pixel of P, from the lines as they stand. Lattice y counts upward, the picture's
   rows downward. Returns the number of pieces put down. */
export function depositSmoke(P, smoke) {
  const { nx, ny, w, h, strength: I } = P, sx = w / nx, sy = h / ny, spacing = smoke.spacing;
  I.fill(0);
  let pieces = 0;
  for (const L of smoke.lines) {
    let had = false, lx = 0, ly = 0;
    for (let k = 0; k < L.n; k++) {
      if (L.dead[k]) { had = false; continue; }
      const x = L.x[k], y = L.y[k];
      if (had) {
        const apart = Math.hypot(x - lx, y - ly);
        if (apart > 0 && apart < SMOKE_JOIN) {
          const along = Math.min(1, Math.max(0, (x + lx) / (2 * nx)));
          piece(I, w, h, lx * sx, (ny - ly) * sy, x * sx, (ny - y) * sy,
            Math.min(SMOKE_DENSEST, spacing / apart) * (SMOKE_FADE[0] + (SMOKE_FADE[1] - SMOKE_FADE[0]) * along));
          pieces++;
        }
      }
      had = true; lx = x; ly = y;
    }
  }
  return pieces;
}

/* Strength to opacity, by a table: strengths 0 to TOP in steps of 1 / STEPS, each step at its middle. */
const STEPS = 256, TOP = 4;
const OPACITY = new Uint8Array(TOP * STEPS);
for (let k = 0; k < OPACITY.length; k++) OPACITY[k] = Math.round(255 * (1 - Math.exp(-SMOKE_GAIN * (k + 0.5) / STEPS)));

/* The colour of smoke in every pixel of an RGBA image; its opacity is smokeOpacity's. Once for an image. */
export function smokeInk(data) {
  for (let a = 0; a < data.length; a += 4) { data[a] = SMOKE_INK[0]; data[a + 1] = SMOKE_INK[1]; data[a + 2] = SMOKE_INK[2]; }
}

/* The opacity of every pixel of an RGBA image from the strength in P: none where there is no smoke. */
export function smokeOpacity(P, data) {
  const I = P.strength, top = OPACITY.length - 1;
  for (let k = 0, n = I.length, a = 3; k < n; k++, a += 4) { const v = I[k]; data[a] = v > 0 ? OPACITY[Math.min(top, (v * STEPS) | 0)] : 0; }
}
