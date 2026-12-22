// Reading an airfoil coordinate file (.dat) and measuring the section it holds.
//
// Two layouts are in common use. "Selig": a name line, then x z pairs running from the trailing edge
// along one surface to the leading edge and back along the other. "Lednicer": a name line, a line with
// the two point counts, then the upper surface from leading to trailing edge and the lower surface the
// same way. The loop returned here always runs trailing edge -> upper surface -> leading edge -> lower
// surface -> trailing edge, with the chord scaled to 1 and the leading edge at x = 0.

const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eEdD][-+]?\d+)?$/;
const toNum = (s) => Number(s.replace(/[dD]/, "e"));

function numberPair(line) {
  const parts = line.trim().split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== 2 || !NUM.test(parts[0]) || !NUM.test(parts[1])) return null;
  return [toNum(parts[0]), toNum(parts[1])];
}

// Returns { ok: true, name, layout, x, z, n } or { ok: false, error }.
export function parseAirfoilFile(text) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "The file is empty." };
  const lines = text.split(/\r\n|\r|\n/);
  let name = "", pairs = [], started = false;
  const groups = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (started && pairs.length) { groups.push(pairs); pairs = []; } continue; }
    if (line.startsWith("#") || line.startsWith("!")) continue;
    const p = numberPair(line);
    if (!p) {
      if (started) return { ok: false, error: `A line after the coordinates began is not two numbers: "${line.slice(0, 40)}".` };
      if (!name) name = line.slice(0, 80);
      continue;
    }
    started = true;
    pairs.push(p);
  }
  if (pairs.length) groups.push(pairs);
  let all = groups.flat();
  if (all.length < 10) return { ok: false, error: `Only ${all.length} coordinate rows were found; a section needs at least 10.` };
  if (!all.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b))) return { ok: false, error: "A coordinate is not a finite number." };
  let layout = "Selig", loop;
  // Lednicer: the first numeric row is the two point counts (both above 1, summing to the rows left)
  const [c1, c2] = all[0];
  const counts = c1 > 1.5 && c2 > 1.5 && Number.isInteger(c1) && Number.isInteger(c2) && c1 + c2 === all.length - 1;
  if (counts) {
    layout = "Lednicer";
    const up = all.slice(1, 1 + c1), lo = all.slice(1 + c1);
    if (up[0][0] > up[up.length - 1][0] || lo[0][0] > lo[lo.length - 1][0]) return { ok: false, error: "The file has point counts but its surfaces do not run from the leading edge to the trailing edge." };
    const sameLE = Math.abs(up[0][0] - lo[0][0]) < 1e-9 && Math.abs(up[0][1] - lo[0][1]) < 1e-9;
    loop = [...up.slice().reverse(), ...(sameLE ? lo.slice(1) : lo)];
  } else if (c1 > 1.5 && c2 > 1.5) {
    return { ok: false, error: "The first row looks like point counts, but they do not add up to the rows that follow." };
  } else {
    loop = all;
    // a Selig loop starts at the trailing edge; a loop that starts at the leading edge is not one
    const xmin = Math.min(...loop.map((p) => p[0])), xmax = Math.max(...loop.map((p) => p[0]));
    if (Math.abs(loop[0][0] - xmax) > 0.05 * (xmax - xmin) || Math.abs(loop[loop.length - 1][0] - xmax) > 0.05 * (xmax - xmin))
      return { ok: false, error: "The coordinates do not start and end at the trailing edge, and the file has no point-count line." };
  }
  // drop repeated points, find the chord, and put the upper surface first
  loop = loop.filter((p, i) => i === 0 || Math.abs(p[0] - loop[i - 1][0]) > 1e-12 || Math.abs(p[1] - loop[i - 1][1]) > 1e-12);
  let iLE = 0;
  for (let i = 1; i < loop.length; i++) if (loop[i][0] < loop[iLE][0]) iLE = i;
  if (iLE < 2 || iLE > loop.length - 3) return { ok: false, error: "The leading edge is at an end of the point list; the file is not a closed loop round the section." };
  const xLE = loop[iLE][0], xTE = 0.5 * (loop[0][0] + loop[loop.length - 1][0]), chord = xTE - xLE;
  if (!(chord > 0)) return { ok: false, error: "The chord length is not positive." };
  for (let i = 1; i <= iLE; i++) if (loop[i][0] > loop[i - 1][0] + 1e-9 * chord && i < iLE - 1 && loop[i][0] - loop[i - 1][0] > 0.02 * chord) return { ok: false, error: "x does not run steadily from the trailing edge to the leading edge on the first surface." };
  for (let i = iLE + 1; i < loop.length; i++) if (loop[i - 1][0] - loop[i][0] > 0.02 * chord) return { ok: false, error: "x does not run steadily from the leading edge to the trailing edge on the second surface." };
  const mean = (a) => a.reduce((s, p) => s + p[1], 0) / a.length;
  if (mean(loop.slice(0, iLE)) < mean(loop.slice(iLE + 1))) loop.reverse();
  const x = loop.map((p) => (p[0] - xLE) / chord), z = loop.map((p) => p[1] / chord);
  return { ok: true, name: name || "Uploaded section", layout, x, z, n: x.length, scaled: Math.abs(chord - 1) > 1e-6 || Math.abs(xLE) > 1e-6 };
}

// The parabola through three neighbouring points of a surface, at xq. null where it is not to be used: where
// x does not rise, or where one step is more than four times the other. Inside that limit a rounding error in
// a coordinate moves the height by at most twice its size; outside it, two points almost on top of each other
// set a slope from their last decimals and the parabola carries it across the whole next step.
function parabolaAt(xs, zs, a, xq) {
  const x0 = xs[a], x1 = xs[a + 1], x2 = xs[a + 2], d1 = x1 - x0, d2 = x2 - x1;
  if (!(d1 > 0 && d2 > 0 && d1 <= 4 * d2 && d2 <= 4 * d1)) return null;
  return zs[a] * (xq - x1) * (xq - x2) / (d1 * (d1 + d2)) - zs[a + 1] * (xq - x0) * (xq - x2) / (d1 * d2) + zs[a + 2] * (xq - x0) * (xq - x1) / ((d1 + d2) * d2);
}

// One surface (x ascending) at xq: on the parabola through the two points either side and the one before them
// (the one after, where that cannot be used), and on the straight line between the two where neither can. A
// line alone lies inside a curved surface by its curvature times the step squared over 8, which is more than
// a flat maximum of thickness or camber changes over a percent of chord, so it puts their stations wrong.
function surfaceAt(xs, zs, xq) {
  if (xq <= xs[0]) return zs[0];
  for (let i = 1; i < xs.length; i++) if (xq <= xs[i]) {
    const t = xs[i] === xs[i - 1] ? 0 : (xq - xs[i - 1]) / (xs[i] - xs[i - 1]), line = zs[i - 1] + t * (zs[i] - zs[i - 1]);
    return (i >= 2 ? parabolaAt(xs, zs, i - 2, xq) : null) ?? (i + 1 < xs.length ? parabolaAt(xs, zs, i - 1, xq) : null) ?? line;
  }
  return zs[zs.length - 1];
}

// Thickness and camber measured from the loop (trailing edge round to trailing edge, either way): the
// greatest distance between the surfaces at the same x, as a fraction of chord, and the greatest height
// of their mid-line. Thickness measured this way (normal to the chord line) differs slightly from the
// NACA construction, which lays thickness off normal to the mean line.
export function measureSection(x, z, stations = 400) {
  let iLE = 0;
  for (let i = 1; i < x.length; i++) if (x[i] < x[iLE]) iLE = i;
  const xu = [], zu = [], xl = [], zl = [];
  for (let i = iLE; i >= 0; i--) { xu.push(x[i]); zu.push(z[i]); }
  for (let i = iLE; i < x.length; i++) { xl.push(x[i]); zl.push(z[i]); }
  const x0 = x[iLE], x1 = Math.min(xu[xu.length - 1], xl[xl.length - 1]);
  let tc = 0, xtc = 0, camber = 0, xcamber = 0;
  for (let k = 0; k <= stations; k++) {
    const xq = x0 + (x1 - x0) * 0.5 * (1 - Math.cos(Math.PI * k / stations)), u = surfaceAt(xu, zu, xq), l = surfaceAt(xl, zl, xq);
    if (Math.abs(u - l) > tc) { tc = Math.abs(u - l); xtc = xq; }
    if (Math.abs(0.5 * (u + l)) > Math.abs(camber)) { camber = 0.5 * (u + l); xcamber = xq; }
  }
  const chord = x1 - x0;
  return { tc: tc / chord, xtc: (xtc - x0) / chord, camber: camber / chord, xcamber: (xcamber - x0) / chord, teGap: Math.abs(z[0] - z[z.length - 1]) / chord };
}
