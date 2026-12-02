/* =====================================================================
   CHART AXES: ticks on round display numbers, marker labels that fit
   =====================================================================
   Written for CHG-022 (the V-n envelope and the Monte Carlo charts).

   niceTicks: Recharts, given a fixed number domain, starts its ticks at
   the domain's lower end (2127.3, 2377.3, ... kg), and the app's mass and
   power formatters round to 3 s.f., so a tick at 2765 kg would read
   "2770". The ticks here are multiples of a 1-2-5 step IN THE DISPLAY
   UNIT, converted back to SI for the axis, and the formatter prints
   exactly as many decimals as the step has, so every tick label is the
   value at its position.

   labelRows: a vertical marker's label sits above the plot ("top"); two
   markers closer than their labels are wide (Va = Vc on the default
   V-n diagram) printed one label over the other. Each label goes on the
   lowest row where it clears the labels already there, judged at a plot
   width no larger than the real one, so labels that clear here clear on
   screen.
   ===================================================================== */

export const ROW_PX = 12;        // one label row: 9-10 px text plus a gap
const CHAR_W = 0.62;             // width of a character, in font sizes (assumed, generous for digits)
const MIN_PLOT_PX = 300;         // the narrowest plot area these charts get

/* Ticks for the SI interval [lo, hi], on a display unit that is k per SI
   unit. Returns the ticks (SI), the formatter for them, and the step. */
export function niceTicks(lo, hi, k = 1, target = 5) {
  const a = Math.min(lo, hi) * k, b = Math.max(lo, hi) * k;
  if (!(b > a) || !Number.isFinite(a) || !Number.isFinite(b)) {
    const v = Number.isFinite(lo) ? lo : 0;
    return { ticks: [v], step: 0, fmt: (x) => String(+(x * k).toPrecision(4)) };
  }
  const raw = (b - a) / target, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999);
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = [];
  for (let i = Math.ceil(a / step - 1e-9); i * step <= b + step * 1e-9; i++) ticks.push((i * step) / k);
  return { ticks, step, fmt: (x) => (x * k).toFixed(dec) };
}

/* items: [{ x, text, fontSize }] in data units on the interval [lo, hi].
   Returns the row of each item (same order), the number of rows, and padR:
   the right margin a label centred near the right end needs to stay on
   the chart (judged at the narrowest plot, so it is never too small). */
export function labelRows(items, lo, hi, plotPx = MIN_PLOT_PX) {
  const span = hi - lo;
  const order = items.map((it, i) => i).sort((i, j) => items[i].x - items[j].x);
  const rows = new Array(items.length).fill(0), ends = [];
  let padR = 0;
  for (const i of order) {
    const it = items[i];
    const c = span > 0 ? ((it.x - lo) / span) * plotPx : 0;
    const half = (String(it.text).length * CHAR_W * (it.fontSize || 9)) / 2;
    let r = 0;
    while (r < ends.length && ends[r] > c - half - 4) r++;
    ends[r] = c + half;
    rows[i] = r;
    padR = Math.max(padR, c + half - plotPx + 2);
  }
  return { rows, n: Math.max(1, ends.length), padR: Math.ceil(padR) };
}

/* The Recharts label for a marker on row r, and the top margin n rows need. */
export const rowLabel = (value, fill, fontSize, r) => ({ value, fill, fontSize, position: "top", offset: 4 + r * ROW_PX });
export const rowsMargin = (n) => 6 + n * ROW_PX;
