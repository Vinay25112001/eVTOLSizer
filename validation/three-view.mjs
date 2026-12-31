/* =====================================================================
   THREE-VIEW AND MISSION DRAWING GATE (N-89, N-90, N-92 to N-94, CHG-028)
   =====================================================================
   The four-up view and the aircraft on the mission drawing come from
   projection.js, the 3-D view from mesh.js. They are the same aircraft,
   so they must show the same bodies at the same places. Before CHG-028:

   - the four-up drew no nacelle, no wheel and no control surface, and a
     straight member as rings normal to x whatever its direction, so an
     arm across the fuselage, a pylon and a gear leg had no thickness;
   - a tilting rotor's disc was in cruise attitude at its HOVER place,
     beside its own hub, spacer and motor in hover;
   - the legend said "cruise propulsor / V-tail" on every layout, and the
     dimensions were in metres whatever the display unit;
   - on the mission drawing the names of phases that start together were
     printed over each other, the last ones and the readout ran off the
     drawing, the aircraft was cut at the right edge, the path cut the
     corners of the mission off between two samples and was drawn outside
     the axes, and everything was in SI whatever the display unit.

   1. Every body, on nine designs, in airplane and helicopter mode: the box
      of what is drawn against the box worked out here from the geometry
      (stations, radii, the hinge), and for straight members, wheels and
      discs against the 3-D view's own faces.
   2. The legend names what is drawn and nothing else; the panes' sizes are
      the drawn ones in the display unit.
   3. The mission drawing, for the whole flight and each phase, in SI and
      imperial: no text outside it or over another, every point of the
      aircraft and the path inside, every corner of the mission on the
      path, every tick number the distance it stands at, rotors in
      helicopter mode on the vertical legs and in airplane mode on the
      others.

   Twenty source mutants, each must be caught.

   Run:  node validation/three-view.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry } from "../src/engine/geometry.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".three-view-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { buildMesh, PALETTE } from ${src("src/engine/mesh.js")};`,
    `export { aircraftPolys } from ${src("src/panels/projection.js")};`,
    `export { buildMissionScene } from ${src("src/panels/mission-scene.js")};`,
    `export { Aircraft3D } from ${src("src/panels/Aircraft3D.jsx")};`,
    `export { MissionAnimation } from ${src("src/panels/MissionAnimation.jsx")};`,
    `export { makeUnits } from ${src("src/lib/display-units.js")};`,
    `export { SC } from ${src("src/lib/theme.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = mutate.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== mutate.length) throw new Error("a mutant's file was not bundled");
  return import(pathToFileURL(outfile).href);
}

/* ── designs: the configuration switch as App.jsx applies it ─────────── */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
function appSwitch(key) {
  const q = DEFAULT_PARAMS, d = CFG.CONFIG_DEFAULTS[key], n = { ...q, configType: key };
  delete n.nRotorsStopped;
  n.nPropHover = d.nRotors;
  const D = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: d.nRotors }, runSizing, { seedMTOW: SR0.MTOW })?.propDiam;
  if (D && isFinite(D)) n.propDiam = D;
  if (d.vCruise_ms) n.vCruise = d.vCruise_ms;
  if (d.LD_target) n.LD = d.LD_target;
  if (d.tipSpeed_ms) n.tipSpeed = d.tipSpeed_ms;
  const w = Number(n.fusDiam) || 1.65;
  if (d.fusFineness) n.fusLen = +(d.fusFineness * w).toFixed(2);
  if (d.ewf) n.ewf = d.ewf;
  n.fusHeight = d.fusHeightRatio ? +(d.fusHeightRatio * w).toFixed(2) : undefined;
  if (d.wingLoadingNm2) n.wingLoadingNm2 = d.wingLoadingNm2;
  return n;
}
const hp = appSwitch("hybridPusher"), tr = appSwitch("tiltrotor");
const CASES = [
  ["default (hybrid)", { ...DEFAULT_PARAMS }],
  /* the hybrid's other tail, NASA RAVEN's fin and all-moving stabilator,
     no layout's default since CHG-136 */
  ["fin and stabilator", { ...DEFAULT_PARAMS, tailType: "conventional" }],
  /* RAVEN v01_003's ventral-to-fin area ratio, on the fin and stabilator */
  ["hybrid with a ventral fin", { ...DEFAULT_PARAMS, tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, k === "hybridPusher" ? hp : k === "tiltrotor" ? tr : appSwitch(k)]),
  ["tiltrotor, two stopped", { ...tr, nRotorsStopped: 2 }],
].map(([name, p]) => { const SR = runSizing(engineInputs(p)); return { name, p, SR, geo: aircraftGeometry(p, SR) }; });

/* ── boxes ───────────────────────────────────────────────────────────── */
const boxOf = (pts) => [0, 1, 2].flatMap((k) => [Math.min(...pts.map((q) => q[k])), Math.max(...pts.map((q) => q[k]))]);
const near = (A, B, tol) => A.every((v, i) => Number.isFinite(v) && Math.abs(v - B[i]) <= (Array.isArray(tol) ? tol[i >> 1] : tol));
const fx = (B) => `[${B.map((v) => v.toFixed(3)).join(", ")}]`;
/* helicopter to airplane turns the hub forward about the hinge: what stands
   above it ends ahead of it (x is aft) */
const forward = (h) => ([x, y, z]) => [h.x - (z - h.z), y, h.z + (x - h.x)];
const back = (h) => ([x, y, z]) => [h.x + (z - h.z), y, h.z - (x - h.x)];

/* where the geometry says a body is, in helicopter (heli) or airplane mode */
function expected(b, bodies, heli) {
  const rad = (d) => (d * Math.PI) / 180;
  if (b.kind === "rotor" || b.kind === "pusher") {
    const R = b.radius, h = b.hinge || b;
    const upright = b.kind === "pusher" || (b.tilting && !heli);
    const c = b.kind === "rotor" && b.tilting && !heli ? forward(h)([b.x, b.y, b.z]) : [b.x, b.y ?? 0, b.z];
    const e = upright ? [0, R, R] : [R, R, 0];
    return { box: [0, 1, 2].flatMap((k) => [c[k] - e[k], c[k] + e[k]]), tol: 1e-9 };
  }
  if (b.stations) {
    const L = b.x1 - b.x0, y = b.y ?? 0;
    let pts = b.stations.flatMap((s) => { const x = b.x0 + s.t * L, z = b.z + (s.dz || 0);
      return [[x, y - s.w / 2, z], [x, y + s.w / 2, z], [x, y, z - s.h / 2], [x, y, z + s.h / 2]]; });
    /* a nacelle is stated in airplane mode (mesh.js, the posing convention) */
    if (b.kind === "nacelle" && b.tilting && heli) {
      const mate = bodies.find((o) => o.kind === "rotor" && o.label === b.label.replace(/ nacelle$/, ""));
      pts = pts.map(back(mate.hinge || mate));
    }
    return { box: boxOf(pts), tol: 1e-9 };
  }
  if (b.kind === "wing" || b.kind === "htail" || b.kind === "vtail" || b.kind === "vfin") {
    const t = Math.abs(b.span), sw = Math.tan(rad(b.sweepDeg ?? 0)), pts = [[b.x, b.y ?? 0, b.z], [b.x + b.rootChord, b.y ?? 0, b.z]];
    const tip = b.kind === "vtail" ? [1, -1].map((s) => [t * sw, s * t * Math.cos(rad(b.dihedralDeg)), t * Math.sin(rad(b.dihedralDeg))])
      : b.kind === "vfin" ? [[t * sw, 0, b.span]]
      : [1, -1].map((s) => [(t / 2) * sw, (s * t) / 2, (t / 2) * Math.tan(rad(b.dihedralDeg ?? 0))]);
    for (const [dx, dy, dz] of tip) pts.push([b.x + dx, (b.y ?? 0) + dy, b.z + dz], [b.x + dx + b.tipChord, (b.y ?? 0) + dy, b.z + dz]);
    return { box: boxOf(pts), tol: 1e-9 };
  }
  /* A WINGLET (CHG-137): root on the tip, the tip h higher, h tan(sweep) aft and h tan(cant) outboard, the
     chords streamwise. Worked here from the body's numbers, not from wingletFrame, which the views use. */
  if (b.kind === "winglet") {
    const tip = [b.x + b.h * Math.tan(rad(b.sweepDeg)), b.y + b.side * b.h * Math.tan(rad(b.cantDeg)), b.z + b.h];
    return { box: boxOf([[b.x, b.y, b.z], [b.x + b.rootChord, b.y, b.z], tip, [tip[0] + b.tipChord, tip[1], tip[2]]]), tol: 1e-9 };
  }
  if (b.kind === "wheel") return { box: [b.x - b.radius, b.x + b.radius, b.y - b.width / 2, b.y + b.width / 2, b.z - b.radius, b.z + b.radius], tol: [0.03 * b.radius, 1e-9, 0.03 * b.radius] };
  if (b.kind === "control") return { box: boxOf(b.quad), tol: 0.0121 };   // drawn 12 mm proud of its panel, as in the 3-D view
  /* a straight member: both its ends inside the box, and no further than its own thickness from them */
  let ends = [[b.x0, b.y0 ?? b.y, b.z0 ?? b.z], [b.x1, b.y, b.z]];
  if (b.hinge && b.tilting && (b.motorPart || b.nacelleMember) && !heli) ends = ends.map(forward(b.hinge));
  return { box: boxOf(ends), tol: Math.max(b.radius || 0.1, (Number(b.chord) || 0) / 2) + 1e-9, thick: true };
}

function drawnOf(V, c, b, heli) {
  const mate = b.kind === "nacelle" ? c.geo.bodies.filter((o) => o.kind === "rotor" && o.label === b.label.replace(/ nacelle$/, "")) : [];
  const n = mate.length ? V.aircraftPolys({ bodies: mate }, { nacelleTiltDeg: heli ? 90 : 0 }).length : 0;
  const ps = V.aircraftPolys({ bodies: [b, ...mate] }, { nacelleTiltDeg: heli ? 90 : 0 });
  return ps.slice(0, ps.length - n).flatMap((q) => q.pts);
}

function bodyFindings(V, c) {
  const out = [];
  for (const b of c.geo.bodies) for (const heli of [false, true]) {
    const at = `${b.label || b.kind}, ${heli ? "helicopter" : "airplane"} mode`;
    const pts = drawnOf(V, c, b, heli);
    if (!pts.length) { out.push(`${at}: not drawn`); continue; }
    const B = boxOf(pts), w = expected(b, c.geo.bodies, heli);
    if (!near(B, w.box, w.tol)) out.push(`${at}: drawn ${fx(B)} against ${fx(w.box)}`);
    if (w.thick) {
      /* a tube has thickness in every direction across it */
      const axis = [0, 1, 2].map((k) => w.box[2 * k + 1] - w.box[2 * k]), len = Math.hypot(...axis);
      const r = b.radius || 0.1;
      for (let k = 0; k < 3; k++) {
        const across = Math.sqrt(Math.max(0, 1 - (axis[k] / Math.max(len, 1e-9)) ** 2));
        if (B[2 * k + 1] - B[2 * k] < axis[k] + 1.8 * r * across * Math.cos(Math.PI / 8) - 1e-9) out.push(`${at}: ${"xyz"[k]} extent ${(B[2 * k + 1] - B[2 * k]).toFixed(4)}, a tube of radius ${r} needs more`);
      }
      const m = boxOf(V.buildMesh({ bodies: [b] }, V.PALETTE, { nacelleTiltDeg: heli ? 90 : 0 }).flatMap((f) => f.v));
      if (!near(B, m, 1e-9)) out.push(`${at}: drawn ${fx(B)}, 3-D view ${fx(m)}`);
    }
    if (b.kind === "rotor" || b.kind === "pusher") {
      const m = boxOf(V.buildMesh({ bodies: [b] }, V.PALETTE, { nacelleTiltDeg: heli ? 90 : 0 }).filter((f) => f.thin).flatMap((f) => f.v));
      if (!near(B, m, 1e-9)) out.push(`${at}: drawn ${fx(B)}, 3-D view ${fx(m)}`);
    }
    if (b.kind === "wheel") {
      const m = boxOf(V.buildMesh({ bodies: [b] }, V.PALETTE).flatMap((f) => f.v));
      if (!near(B, m, 1e-9)) out.push(`${at}: drawn ${fx(B)}, 3-D view ${fx(m)}`);
    }
  }
  return out;
}

/* ── the four-up's legend and sizes ──────────────────────────────────── */
const text = (h) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "¦").replace(/&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
function fourUpFindings(V, c) {
  const out = [], has = (t) => c.geo.bodies.some(t);
  const rotor = (b) => b.kind === "rotor";
  const tails = [["cruise propulsor", has((b) => b.kind === "pusher")], ["V-tail", has((b) => b.kind === "vtail")],
    ["fin", has((b) => b.kind === "vfin" && b.span > 0)], ["ventral fin", has((b) => b.kind === "vfin" && b.span < 0)],
    ["stabilator", has((b) => b.kind === "htail")]].filter(([, y]) => y).map(([n]) => n);
  const want = [["turning rotor", has((b) => rotor(b) && !b.stopped)], ["stopped in cruise", has((b) => rotor(b) && b.stopped)],
    [tails.join(" / "), tails.length > 0], ["wing", has((b) => b.kind === "wing")]].filter(([, y]) => y).map(([n]) => n);
  for (const imp of [false, true]) {
    const U = V.makeUnits(imp), k = imp ? 3.28084 : 1, unit = imp ? "ft" : "m";
    const h = renderToStaticMarkup(React.createElement(V.Aircraft3D, { params: c.p, SR: c.SR, U })), v = text(h);
    const got = [...v.matchAll(/■¦ ([^¦]+)¦/g)].map((m) => m[1].trim());
    if (got.join("|") !== want.join("|")) out.push(`legend "${got.join(", ")}", not "${want.join(", ")}"`);
    const B = boxOf(V.aircraftPolys(c.geo).flatMap((q) => q.pts));
    const d = [B[1] - B[0], B[3] - B[2], B[5] - B[4]].map((x) => x * k);
    for (const [pane, a, b] of [["Top", d[1], d[0]], ["Side", d[0], d[2]], ["Front", d[1], d[2]]]) {
      const svg = h.split("<svg").find((s) => text(s).includes(`¦${pane}¦`)), m = /¦([\d.]+) × ([\d.]+) (\w+)¦/.exec(text(svg || ""));
      if (!m || m[3] !== unit || Math.abs(+m[1] - a) > 0.0051 || Math.abs(+m[2] - b) > 0.0051)
        out.push(`${pane} pane: "${m ? m[0].replace(/¦/g, "") : "no size"}", drawn ${a.toFixed(2)} × ${b.toFixed(2)} ${unit}`);
    }
    /* the size line above the panes: the geometry's extents, rounded once in the unit shown (CHG-063) */
    const e = c.geo.extents, L = /¦L ([\d.]+) × W ([\d.]+) × H ([\d.]+) (\w+)¦/.exec(v);
    const e3 = e ? [e.xMax - e.xMin, e.yMax - e.yMin, e.zMax - e.zMin].map((x) => x * k) : [];
    if (!e || !L || L[4] !== unit || e3.some((x, i) => Math.abs(+L[i + 1] - x) > 0.0051))
      out.push(`size line: "${L ? L[0].replace(/¦/g, "") : "none"}", extents ${e3.map((x) => x.toFixed(2)).join(" × ")} ${unit}`);
  }
  return out;
}

/* ── the mission drawing ─────────────────────────────────────────────── */
const PH = ["TO", "Climb", "Cruise", "Desc", "Land", "Res"];
const W = 900, H = 340;
function missionFindings(V, c, views) {
  const out = [], tp = c.SR.tPhases, { p, SR } = c;
  const hoverH = p.hoverHeight, top = hoverH + SR.climbHeightM;
  const run = [0, SR.climbRunM, SR.cruiseRunM, SR.descRunM ?? SR.descentRunM].map(Number);
  for (const imp of [false, true]) {
    const U = V.makeUnits(imp), K = imp ? { d: 0.539957, l: 3.28084, s: 1.94384, p: 1.34102 } : { d: 1, l: 1, s: 1, p: 1 };
    for (const [j, filter] of views) {
      const t = (tp[j] + tp[j + 1]) / 2, at = `${imp ? "imperial" : "SI"}, ${filter ?? "whole flight"} at ${PH[j]}`;
      const s = V.buildMissionScene({ geo: c.geo, r: SR, p, t, w: W, h: H, phaseFilter: filter, U });
      if (!s.meta.ok) { out.push(`${at}: no drawing`); continue; }
      const T = s.prims.filter((q) => q.type === "text");
      /* 0.6 em a character and 1 em high, in the drawing's monospaced face */
      const box = (q) => { const w = q.text.length * q.size * 0.6, x = q.anchor === "middle" ? q.x - w / 2 : q.anchor === "end" ? q.x - w : q.x;
        return q.rotate ? [q.x - q.size / 2, q.y - w / 2, q.x + q.size / 2, q.y + w / 2] : [x, q.y - 0.8 * q.size, x + w, q.y + 0.2 * q.size]; };
      for (const [i, q] of T.entries()) {
        const a = box(q);
        if (a[0] < 0 || a[1] < 0 || a[2] > W || a[3] > H) out.push(`${at}: "${q.text}" runs off the drawing (${a.map((v) => v.toFixed(0))})`);
        for (const r of T.slice(i + 1)) { const b = box(r);
          if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5) out.push(`${at}: "${q.text}" over "${r.text}"`); }
      }
      /* the plot: from the ground line and the gridlines */
      const ground = s.prims.find((q) => q.type === "line" && q.y1 === q.y2 && q.op === 0.8);
      const vert = s.prims.filter((q) => q.type === "line" && q.x1 === q.x2 && !q.dash && q.op === 0.35);
      const L = ground.x1, R = ground.x2, y0 = ground.y1, yt = Math.min(...vert.map((q) => q.y1));
      const [x0, x1] = s.meta.xRangeM, sx = (m) => L + ((m - x0) / (x1 - x0)) * (R - L), sy = (m) => y0 - (m / s.meta.yTopM) * (y0 - yt);
      for (const q of s.prims.filter((o) => o.type === "polygon")) if (q.pts.some(([x]) => x < -0.5 || x > W + 0.5)) { out.push(`${at}: the aircraft is cut at the edge`); break; }
      const path = s.prims.filter((q) => q.type === "line" && !q.dash && (q.width === 2.4 || q.width === 1.2));
      if (!path.length) out.push(`${at}: no path`);
      for (const q of path) if ([q.x1, q.x2].some((x) => x < L - 1e-6 || x > R + 1e-6) || [q.y1, q.y2].some((y) => y < yt - 1e-6 || y > y0 + 1e-6)) { out.push(`${at}: the path leaves the axes at (${q.x2.toFixed(0)}, ${q.y2.toFixed(0)})`); break; }
      /* the mission's corners, from the sizing's own runs and heights */
      const gx = [0, 0, run[1], run[1] + run[2], run[1] + run[2] + run[3], run[1] + run[2] + run[3]], gz = [0, hoverH, top, top, hoverH, 0];
      const own = filter ? PH.indexOf(filter) : -1;
      gx.forEach((g, i) => {
        const out1 = g < x0 - 1e-6 || g > x1 + 1e-6 || gz[i] > s.meta.yTopM + 1e-6;
        /* a phase's window holds both its ends, the whole flight's every corner */
        if (out1 && (own < 0 || i === own || i === own + 1)) out.push(`${at}: the corner at ${(g / 1000).toFixed(2)} km, ${gz[i].toFixed(1)} m is outside the axes`);
        if (out1) return;
        const X = sx(g), Y = sy(gz[i]);
        if (!path.some((q) => Math.hypot(q.x1 - X, q.y1 - Y) < 0.01 || Math.hypot(q.x2 - X, q.y2 - Y) < 0.01)) out.push(`${at}: the path misses the corner at ${(g / 1000).toFixed(2)} km, ${gz[i].toFixed(1)} m`);
      });
      /* the ticks */
      const yTick = T.filter((q) => q.anchor === "end"), xTick = T.filter((q) => q.anchor === "middle" && !q.rotate && Math.abs(q.y - (y0 + 14)) < 0.01);
      if (xTick.length < 3 || yTick.length < 3) out.push(`${at}: ${xTick.length} and ${yTick.length} ticks`);
      const half = (n) => 0.5 * 10 ** -((String(n).split(".")[1] || "").length) + 1e-9;
      for (const q of xTick) { const val = (x0 + ((q.x - L) / (R - L)) * (x1 - x0)) / 1000 * K.d; if (Math.abs(+q.text - val) > Math.min(half(q.text), 0.02 * (x1 - x0) / 1000 * K.d)) out.push(`${at}: x tick "${q.text}" stands at ${val.toFixed(3)}`); }
      for (const q of yTick) { const val = ((y0 - (q.y - 3)) / (y0 - yt)) * s.meta.yTopM * K.l; if (Math.abs(+q.text - val) > half(q.text)) out.push(`${at}: y tick "${q.text}" stands at ${val.toFixed(2)}`); }
      for (const [lab, u] of [["ground distance", U.distU], ["height above the vertiport", U.lenU]]) if (!T.some((q) => q.text === `${lab}  ${u}`)) out.push(`${at}: no axis name "${lab}  ${u}"`);
      /* the readout */
      const n = s.meta.now, ro = `${n.label} — ${Math.round(n.altitudeAglM * K.l)} ${U.lenU}, ${(n.groundM / 1000 * K.d).toFixed(1)} ${U.distU}, ${(n.speedMS * K.s).toFixed(1)} ${U.speedU}, ${Math.round(n.powerKW * K.p)} ${U.powerU}`;
      if (!T.some((q) => q.text === ro)) out.push(`${at}: readout "${T.at(-1).text}", not "${ro}"`);
      /* the rotors' attitude: a tilting disc seen from the side is flat in helicopter mode and upright in airplane mode */
      if (c.geo.bodies.some((b) => b.kind === "rotor" && b.tilting)) {
        const discs = s.prims.filter((q) => q.type === "polygon" && q.fill === V.SC.green && q.pts.length === 28);
        const ext = (q, k) => Math.max(...q.pts.map((o) => o[k])) - Math.min(...q.pts.map((o) => o[k]));
        const heli = !["Climb", "Cruise", "Desc"].includes(PH[j]);
        const bad = discs.filter((q) => (heli ? ext(q, 1) > 0.2 * ext(q, 0) : ext(q, 0) > 0.2 * ext(q, 1)));
        if (!discs.length || bad.length) out.push(`${at}: ${discs.length} discs, ${bad.length} not in ${heli ? "helicopter" : "airplane"} mode`);
      }
    }
    const v = text(renderToStaticMarkup(React.createElement(V.MissionAnimation, { params: p, SR, U })));
    const body = v.replace(/\d+(\.\d+)?×/g, "");
    if (!new RegExp(`\\d ?${U.powerU}\\b`).test(body) || !new RegExp(`\\d ?${U.speedU.replace("/", "\\/")}`).test(body) || (imp && /\d ?(km|kW|m\/s|m)\b/.test(body)))
      out.push(`mission panel, ${imp ? "imperial" : "SI"}: ${(/\d[\d.]* ?(km|kW|m\/s|m)\b/.exec(body) || ["units missing"])[0]}`);
  }
  return out;
}

/* ── the gate ────────────────────────────────────────────────────────── */
const V0 = await load();
const ALL = [[0, null], [1, null], [2, null], [3, null], [4, null], [5, null], ...PH.map((k, j) => [j, k])];
const FEW = [[0, null], [2, null], [4, null], [0, "TO"], [1, "Climb"], [3, "Desc"]];
const kinds = new Set(CASES.flatMap((c) => c.geo.bodies.map((b) => b.kind + (b.kind === "boom" && b.hinge ? " on a hinge" : ""))));
check(["fuselage", "wing", "vtail", "vfin", "htail", "boom", "boom on a hinge", "nacelle", "rotor", "pusher", "wheel", "control"].every((k) => kinds.has(k)),
  "the designs carry every kind of body", [...kinds].join(", "));
console.log("\nEVERY BODY, AGAINST THE GEOMETRY AND THE 3-D VIEW");
for (const c of CASES) { const f = bodyFindings(V0, c); check(!f.length, `${c.name}: ${c.geo.bodies.length} bodies, two attitudes`, f.slice(0, 4).join("; ") || "drawn where the geometry and the 3-D view have them"); }
console.log("\nTHE FOUR-UP'S LEGEND AND SIZES");
for (const c of CASES) { const f = fourUpFindings(V0, c); check(!f.length, c.name, f.slice(0, 3).join("; ") || "legend and sizes, SI and imperial"); }
console.log("\nTHE MISSION DRAWING");
for (const c of CASES) { const f = missionFindings(V0, c, ALL); check(!f.length, `${c.name}: ${2 * ALL.length} drawings`, f.slice(0, 4).join("; ") || "texts, path, ticks, readout and rotors"); }

console.log("\nMUTANTS — each must be caught");
const PRJ = "src/panels/projection.js", MIS = "src/panels/mission-scene.js", FUP = "src/panels/Aircraft3D.jsx";
const MUTANTS = [
  ["no wheels (the old view)", PRJ, '} else if (b.kind === "wheel") {', "} else if (false) {"],
  ["no nacelles (the old view)", PRJ, '} else if (b.kind === "nacelle" && b.stations) {', "} else if (false) {"],
  ["no control surfaces (the old view)", PRJ, '} else if (b.kind === "control") {', "} else if (false) {"],
  ["straight members as rings normal to x (the old view)", PRJ, "for (const face of boomFaces(b, \"\")) P.push({ pts: face.v, fill: SC.muted, stroke: SC.text, op: 0.75 });",
    "{ const r = Math.max(0.03, b.radius), y0 = b.y0 ?? b.y; for (let k = 0; k < 8; k++) { const t0 = Math.PI * k / 4, t1 = Math.PI * (k + 1) / 4; P.push({ pts: [[b.x0, y0 + r * Math.cos(t0), b.z + r * Math.sin(t0)], [b.x1, b.y + r * Math.cos(t0), b.z + r * Math.sin(t0)], [b.x1, b.y + r * Math.cos(t1), b.z + r * Math.sin(t1)], [b.x0, y0 + r * Math.cos(t1), b.z + r * Math.sin(t1)]], fill: SC.muted, stroke: SC.text, op: 0.75 }); } }"],
  ["a tilting disc upright at its hover place (the old view)", PRJ, 'out.push(...turned(b, b.hinge || b, [{ ...style, pts: diskPoints(b.x, b.y, b.z, b.radius, 28, false) }]));', "out.push(...bodyPolys(b));"],
  ["the disc turned without its stack", PRJ, 'else if (b.kind === "boom" && b.hinge && (b.motorPart || b.nacelleMember))', "else if (false)"],
  ["the nacelle left in airplane mode", PRJ, "else if (mate) out.push(...turned(b, mate.hinge || mate, bodyPolys(b)));", ""],
  ["a disc turned about its own hub", PRJ, "turned(b, b.hinge || b, [", "turned(b, b, ["],
  ["the legend the same on every layout (the old view)", FUP, 'amber.length && ["amber", amber.join(" / ")]', '["amber", "cruise propulsor / V-tail"]'],
  ["the panes' sizes in metres under feet (the old view)", FUP, "(uc.lenK * (du1 - du0)).toFixed(2)} × ${(uc.lenK * (dv1 - dv0)).toFixed(2)}", "(du1 - du0).toFixed(2)} × ${(dv1 - dv0).toFixed(2)}"],
  ["phase names not held inside the drawing", MIS, "lx = Math.max(4, Math.min(w - 4 - tw, sx(s.groundM) + 4));", "lx = sx(s.groundM) + 4;"],
  ["every phase name on the first line", MIS, "if (row < 0) { row = rows.length; rows.push([]); }", "if (!rows.length) rows.push([]); row = 0;"],
  ["the readout not held inside the drawing", MIS, "x: Math.max(4 + half, Math.min(w - 4 - half, sx(now.groundM))), y: 12,", "x: sx(now.groundM), y: 12,"],
  ["the readout in SI under imperial", MIS, "${Math.round(now.powerKW * U.powerK)}", "${Math.round(now.powerKW)}"],
  ["the path between samples only (its corners cut)", MIS, "...tPhases.slice(0, 6).map((tj) => missionPathAt(r, p, tj)).filter(Boolean)]", "]"],
  ["the path not clipped to the axes", MIS, "const cut = clipTo([sx(a.groundM), sy(a.altitudeAglM)], [sx(b.groundM), sy(b.altitudeAglM)], [PAD.l, PAD.t, PAD.l + plotW, PAD.t + plotH]);",
    "const cut = [sx(a.groundM), sy(a.altitudeAglM), sx(b.groundM), sy(b.altitudeAglM)];"],
  ["the aircraft cut at the right edge (the old margin)", MIS, "const PAD = { l: 52, r: 36,", "const PAD = { l: 52, r: 16,"],
  ["the phase framed without its end (the old window)", MIS, "path.filter((s) => s.t >= tPhases[idx] - 1e-9 && s.t <= tPhases[idx + 1] + 1e-9);", "path.filter((s) => s.phaseIndex === idx);"],
  ["the distance ticks in km under nm", MIS, "const kX = U.distK / 1000, kY = U.lenK;", "const kX = 1 / 1000, kY = U.lenK;"],
  ["rotors in airplane mode on the vertical legs", MIS, "const out = aircraftOutline(geo, hover ? 90 : 0);", "const out = aircraftOutline(geo, 0);"],
];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const f = file === PRJ ? CASES.flatMap((c) => bodyFindings(V, c).slice(0, 1)) : file === FUP ? CASES.slice(0, 5).flatMap((c) => fourUpFindings(V, c))
      : [CASES[0], CASES[3]].flatMap((c) => missionFindings(V, c, FEW));
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("THREE-VIEW GATE FAILED"); process.exit(1); }
console.log("THREE-VIEW GATE PASSED");
