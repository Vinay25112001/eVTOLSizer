/* =====================================================================
   SVG TEXT: where the text of a drawn chart falls, without a browser
   =====================================================================
   Every character is taken as 0.6 em wide, which is IBM Plex Mono exactly
   and wider than IBM Plex Sans on average, so the boxes err on the large
   side. A box runs 0.8 em above its baseline and 0.25 em below.
   ===================================================================== */
const EM = 0.6, UP = 0.8, DOWN = 0.25;
const unesc = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const attr = (tag, n) => tag.match(new RegExp(`[ ]${n}="([^"]*)"`))?.[1];
const len = (v, fs) => (v == null ? 0 : v.endsWith("em") ? parseFloat(v) * fs : parseFloat(v));

/** [{ t, pts }] for every text of the markup: its string and the four corners
    of its box in the svg's units. Only rotations are understood; an svg that
    moves its texts any other way throws. */
export function textBoxes(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const at = m[1], style = attr(at, "style") ?? "", css = (n) => style.match(new RegExp(`(?:^|;)[ ]*${n}:([^;]+)`))?.[1];
    const fs = parseFloat(css("font-size") ?? attr(at, "font-size") ?? "12");
    const anchor = css("text-anchor") ?? attr(at, "text-anchor") ?? "start";
    const spans = [...m[2].matchAll(/<tspan\b([^>]*)>([\s\S]*?)<\/tspan>/g)].map((q) => ({ at: q[1], t: q[2] }));
    const lines = spans.length ? spans : [{ at: "", t: m[2] }];
    const tr = attr(at, "transform");
    const r = tr?.match(/^rotate\(\s*(-?[\d.]+)(?:[ ,]+(-?[\d.e-]+)[ ,]+(-?[\d.e-]+))?\s*\)$/);
    if (tr && !r) throw new Error(`text moved by ${tr}`);
    const a = r ? (parseFloat(r[1]) * Math.PI) / 180 : 0, cx = r?.[2] ? parseFloat(r[2]) : 0, cy = r?.[3] ? parseFloat(r[3]) : 0;
    /* A browser wraps a tick at the width of its axis; the server does not. */
    const axis = /axis-tick-value/.test(at) ? attr(at, "orientation") ?? "tick" : null, room = axis ? parseFloat(attr(at, "width")) : NaN;
    if (lines.length === 1 && room > 0) {
      const words = unesc(lines[0].t.replace(/<[^>]*>/g, "")).trim().split(/ +/), rows = [];
      for (const q of words) { const last = rows.at(-1); if (last !== undefined && [...`${last} ${q}`].length * EM * fs <= room) rows[rows.length - 1] = `${last} ${q}`; else rows.push(q); }
      if (rows.length > 1) {
        const dy = len(attr(lines[0].at, "dy"), fs), first = lines[0].at.replace(/ dy="[^"]*"/, ` dy="${dy - ((rows.length - 1) / 2) * fs}"`);
        lines.splice(0, 1, ...rows.map((t, i) => ({ t, at: i ? first.replace(/ dy="[^"]*"/, ` dy="${fs}"`) : first })));
      }
    }
    let y = parseFloat(attr(at, "y") ?? "0") + len(attr(at, "dy"), fs);
    for (const l of lines) {
      const t = unesc(l.t.replace(/<[^>]*>/g, "")).trim();
      y = (attr(l.at, "y") != null ? parseFloat(attr(l.at, "y")) : y) + len(attr(l.at, "dy"), fs);
      if (!t) continue;
      const x = parseFloat(attr(l.at, "x") ?? attr(at, "x") ?? "0"), w = [...t].length * EM * fs;
      const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
      const pts = [[x0, y - UP * fs], [x0 + w, y - UP * fs], [x0 + w, y + DOWN * fs], [x0, y + DOWN * fs]]
        .map(([px, py]) => [cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a), cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a)]);
      out.push({ t, pts, axis, of: m.index });
    }
  }
  return out;
}

/** how far two boxes run into each other (separating axes); 0 or less = apart */
export function overlap(a, b) {
  let least = Infinity;
  for (const p of [a, b]) for (let i = 0; i < 2; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[i + 1], L = Math.hypot(x1 - x0, y1 - y0) || 1, n = [(x1 - x0) / L, (y1 - y0) / L];
    const range = (q) => { const s = q.map(([x, y]) => x * n[0] + y * n[1]); return [Math.min(...s), Math.max(...s)]; };
    const [a0, a1] = range(a), [b0, b1] = range(b);
    least = Math.min(least, Math.min(a1, b1) - Math.max(a0, b0));
  }
  return least;
}

/** The text of one svg that leaves its frame or runs into other text. `all`
    names the axes whose ticks are compared with one another too; on the
    others Recharts leaves out, in a browser, the ticks that would meet. */
export function textFindings(svg, { tol = 1, all = ["left", "right"] } = {}) {
  const W = parseFloat(attr(svg.match(/<svg\b[^>]*>/)[0], "width")), H = parseFloat(attr(svg.match(/<svg\b[^>]*>/)[0], "height"));
  const T = textBoxes(svg), out = [];
  for (const { t, pts } of T) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const o = Math.max(-Math.min(...xs), Math.max(...xs) - W, -Math.min(...ys), Math.max(...ys) - H);
    if (o > tol) out.push({ kind: "clip", px: o, t });
  }
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    if (T[i].of === T[j].of || (T[i].axis && T[i].axis === T[j].axis && !all.includes(T[i].axis))) continue;
    const o = overlap(T[i].pts, T[j].pts);
    if (o > tol) out.push({ kind: "over", px: o, t: `${T[i].t}" and "${T[j].t}` });
  }
  return out;
}
