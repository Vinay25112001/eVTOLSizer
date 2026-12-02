/* =====================================================================
   NOISE MAP GATE (audit F-G05b and N-43, CHG-021)
   =====================================================================
   The Noise tab's "dB Noise Contour Map" is a plan view of the ground
   below the hovering aircraft. Before CHG-021 it:

   - drew every rotor on a fabricated ring of radius bWing/4 (radius 0,
     all rotors on one point, for the wingless layouts), under a caption
     saying "Distances to scale";
   - drew each contour at the model's distance FROM THE SOURCE as if it
     were a radius ON THE GROUND, so a level the ground never hears (the
     source hovers ~18 m up) was drawn as a ring around the aircraft;
   - drew an 85 dBA ring the tab computed itself (without the model's
     ground term beyond 10 m), a contour the model does not publish;
   - used a fixed 0.38 px/m, so a ring wider than the canvas was dropped
     with nothing said.

   This gate renders the real tab (react-dom/server, the real Recharts)
   for the default design, every configuration as the app builds it and
   one loud design, and reads the SVG back. Distances are measured on the
   screen and converted with the map's OWN scale bar (its px length over
   the metres it is labelled with), so a map that is self-consistent but
   wrong in metres fails:

   1. every rotor of the geometry is drawn once, at its station relative
      to the drawn source (the rotors' centroid), at its disc radius,
      nose up, starboard right;
   2. every contour the model publishes is either drawn at its ground
      radius sqrt(r^2 - H^2), with H = transition height + hub height
      above the wheels, and labelled with it, or, when r <= H, not drawn
      and named in the "Not reached on the ground" note;
   3. nothing else is drawn as a contour (no 85 dBA ring);
   4. every ring and rotor lies inside the canvas.

   Five source mutants, each must be caught.

   Run:  node validation/noise-map.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

/* ── Bundling, with optional source mutations ──────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".noise-map-"));
let nBundle = 0;
async function bundle(entrySrc, mutate = []) {
  const entry = join(TMP, `entry-${nBundle}.jsx`), outfile = join(TMP, `out-${nBundle++}.mjs`);
  writeFileSync(entry, entrySrc);
  const shim = join(TMP, "recharts-shim.jsx");
  /* ResponsiveContainer measures the DOM, so it draws nothing in static
     markup; the shim hands its chart a fixed size. The map is plain SVG. */
  writeFileSync(shim, `export * from "recharts";
import React from "react";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: 400, height: height || 185 });
`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three"],
    plugins: [{
      name: "shim-and-mutate",
      setup(b) {
        b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === shim ? { path: "recharts", external: true } : { path: shim }));
        b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
          const hits = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
          if (!hits.length) return undefined;
          let src = readFileSync(a.path, "utf8");
          for (const m of hits) {
            const n = src.split(m.from).length - 1;
            if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
            src = src.split(m.from).join(m.to);
          }
          return { contents: src, loader: a.path.endsWith("x") ? "jsx" : "js" };
        });
      },
    }],
  });
  return import(pathToFileURL(outfile).href);
}
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
const ENTRY = `export { runSizing } from ${src("src/engine.js")};
export { aircraftGeometry } from ${src("src/engine/geometry.js")};
export { NoiseTab } from ${src("src/tabs/NoiseTab.jsx")};
`;

/* ── The app's configuration switch, as the other gates replay it ───── */
function appSwitch(key, runSizing, SR0) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
  if (dflt.vCruise_ms && isFinite(dflt.vCruise_ms)) next.vCruise = dflt.vCruise_ms;
  if (dflt.LD_target && isFinite(dflt.LD_target)) next.LD = dflt.LD_target;
  if (dflt.etaHov && isFinite(dflt.etaHov)) next.etaHov = dflt.etaHov;
  if (dflt.tipSpeed_ms && isFinite(dflt.tipSpeed_ms)) next.tipSpeed = dflt.tipSpeed_ms;
  const w = Number(next.fusDiam) || Number(q.fusDiam) || 1.65;
  if (dflt.fusFineness && isFinite(dflt.fusFineness)) next.fusLen = +(dflt.fusFineness * w).toFixed(2);
  if (dflt.ewf && isFinite(dflt.ewf)) next.ewf = dflt.ewf;
  next.fusHeight = dflt.fusHeightRatio && isFinite(dflt.fusHeightRatio) ? +(dflt.fusHeightRatio * w).toFixed(2) : undefined;
  if (dflt.wingLoadingNm2 && isFinite(dflt.wingLoadingNm2)) next.wingLoadingNm2 = dflt.wingLoadingNm2;
  next.twRatio = Math.max(1.30, CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}

/* The app's SI unit helpers (App.jsx). */
const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
const U = { len: nd_((m) => +m.toFixed(3)), lenU: "m", speed: nd_((v) => +v.toFixed(1)), speedU: "m/s",
  mass: nd_((kg) => +kg.toFixed(1)), massU: "kg" };
const ctx = (params, SR) => ({ SR, params, U, TTP: {}, darkMode: true, tab: 11 });

/* ── Read the map back out of the markup ───────────────────────────── */
const num = (s, k) => { const m = s.match(new RegExp(`\\b${k}="(-?[0-9.eE+-]+)"`)); return m ? +m[1] : NaN; };
function readMap(html) {
  const a = html.indexOf("dB Noise Contour Map");
  if (a < 0) return null;
  const rest = html.slice(a);
  const svgA = rest.indexOf("<svg"), svgZ = rest.indexOf("</svg>");
  const svg = rest.slice(svgA, svgZ);
  const after = rest.slice(svgZ, svgZ + 2000);
  const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1]?.split(/\s+/).map(Number) || [];
  const rotors = [...svg.matchAll(/<circle[^>]*data-rotor="[0-9]+"[^>]*>/g)].map((m) =>
    ({ cx: num(m[0], "cx"), cy: num(m[0], "cy"), r: num(m[0], "r") }));
  const rings = [...svg.matchAll(/<circle[^>]*data-ring="([0-9]+)"[^>]*>/g)].map((m) =>
    ({ dBA: +m[1], cx: num(m[0], "cx"), cy: num(m[0], "cy"), r: num(m[0], "r") }));
  const bar = svg.match(/<line[^>]*data-scalebar="([0-9.eE+-]+)"[^>]*>/);
  const scale = bar ? (num(bar[0], "x2") - num(bar[0], "x1")) / +bar[1] : NaN;
  /* The source cross: the vertical stroke's x and the horizontal stroke's y. */
  const lines = [...svg.matchAll(/<line[^>]*>/g)].map((m) => m[0]);
  const vert = lines.find((l) => num(l, "x1") === num(l, "x2") && Math.abs(num(l, "y2") - num(l, "y1") - 10) < 1e-9);
  const hor = lines.find((l) => num(l, "y1") === num(l, "y2") && Math.abs(num(l, "x2") - num(l, "x1") - 10) < 1e-9);
  /* "70 dBA · 14 m", one line at the top of its ring. */
  const labels = [...svg.matchAll(/<text([^>]*)>([0-9]+) dBA · ([0-9.]+) m<\/text>/g)].map((m) =>
    ({ dBA: +m[2], val: +m[3], x: num(m[1], "x"), y: num(m[1], "y") }));
  const note = (after.match(/Not reached on the ground: ([^<]*)/) || [])[1] || "";
  return { W: vb[2], H: vb[3], rotors, rings, scale, src: vert && hor ? { x: num(vert, "x1"), y: num(hor, "y1") } : null,
    labels, note, caption: rest.slice(0, svgA), anyCircles: (svg.match(/<circle/g) || []).length };
}

/* ── What the map must say, from the geometry and the model ─────────── */
function findings(c, map) {
  const out = [];
  if (!map) return ["the map was not drawn"];
  const rot = c.geo.bodies.filter((b) => b.kind === "rotor");
  const n = rot.length;
  const xc = rot.reduce((a, b) => a + b.x, 0) / n, yc = rot.reduce((a, b) => a + b.y, 0) / n;
  const zc = rot.reduce((a, b) => a + b.z, 0) / n;
  const zG = c.geo.gear?.applicable && Number.isFinite(c.geo.gear.zGround) ? c.geo.gear.zGround : c.geo.extents.zMin;
  const Hh = (Number(c.p.hoverHeight) || 0) + (zc - zG);
  const k = map.scale;   // px per metre, from the scale bar
  if (!(k > 0)) return ["no scale bar"];
  if (!map.src) out.push("no source marker");
  const S = map.src || { x: map.W / 2, y: map.H / 2 };
  const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);

  /* 1. rotors: one drawn per geometry rotor, at its station and radius. */
  if (map.rotors.length !== n) out.push(`${map.rotors.length} rotors drawn, the geometry has ${n}`);
  const unused = map.rotors.slice();
  for (const b of rot) {
    const want = { x: b.y - yc, y: b.x - xc };   // starboard right, aft down
    let best = -1, err = Infinity;
    unused.forEach((d, i) => {
      const e = Math.hypot((d.cx - S.x) / k - want.x, (d.cy - S.y) / k - want.y);
      if (e < err) { err = e; best = i; }
    });
    if (best < 0 || err > 1e-6 * Math.max(1, Math.hypot(want.x, want.y))) {
      out.push(`rotor at (x ${b.x.toFixed(3)}, y ${b.y.toFixed(3)}) m: nearest drawn rotor ${err.toFixed(3)} m away`);
      continue;
    }
    const d = unused.splice(best, 1)[0];
    if (rel(d.r / k, b.radius) > 1e-6) out.push(`rotor disc radius drawn ${(d.r / k).toFixed(3)} m against ${b.radius.toFixed(3)} m`);
  }

  /* 2-3. rings: the published contours, on the ground, or named as not reached. */
  const pub = [[75, c.SR.dist_75dBA], [70, c.SR.dist_70dBA], [65, c.SR.dist_65dBA], [55, c.SR.dist_55dBA]];
  for (const q of map.rings) if (!pub.some(([L]) => L === q.dBA)) out.push(`a ${q.dBA} dBA ring is drawn; the model publishes no such contour`);
  for (const [L, r] of pub) {
    const g = r > Hh ? Math.sqrt(r * r - Hh * Hh) : null;
    const drawn = map.rings.filter((q) => q.dBA === L);
    if (g == null) {
      if (drawn.length) out.push(`${L} dBA drawn at ${(drawn[0].r / k).toFixed(2)} m, but the model reaches it ${r} m from a source ${Hh.toFixed(2)} m up: not on the ground`);
      if (!new RegExp(`\\b${L} dBA`).test(map.note)) out.push(`${L} dBA is neither drawn nor named as not reached`);
      continue;
    }
    if (drawn.length !== 1) { out.push(`${L} dBA: ${drawn.length} rings drawn, expected 1 at ${g.toFixed(2)} m`); continue; }
    const d = drawn[0];
    if (Math.hypot(d.cx - S.x, d.cy - S.y) > 1e-9) out.push(`${L} dBA ring not centred on the source`);
    if (rel(d.r / k, g) > 1e-6) out.push(`${L} dBA ring at ${(d.r / k).toFixed(3)} m on the ground, expected sqrt(${r}^2 - ${Hh.toFixed(3)}^2) = ${g.toFixed(3)} m`);
    const lab = map.labels.find((q) => q.dBA === L);
    if (!lab || lab.val !== Math.round(g)) out.push(`${L} dBA labelled ${lab ? lab.val : "nothing"} m, expected ${Math.round(g)} m`);
    else if (Math.abs(lab.x - S.x) > 1e-9 || Math.abs(lab.y - (S.y - d.r - 3)) > 1e-9) out.push(`${L} dBA label is not at the top of its ring`);
    if (d.r > Math.min(map.W, map.H) / 2 + 1e-9) out.push(`${L} dBA ring (${d.r.toFixed(0)} px) runs off the ${map.W}x${map.H} canvas`);
  }
  /* Labels on one vertical line must not overprint: 9 px type needs ~10 px. */
  const ys = map.labels.map((q) => q.y).sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++)
    if (ys[i] - ys[i - 1] < 10) out.push(`two ring labels ${(ys[i] - ys[i - 1]).toFixed(1)} px apart overprint`);
  for (const d of map.rotors)
    if (d.cx - d.r < 0 || d.cx + d.r > map.W || d.cy - d.r < 0 || d.cy + d.r > map.H) out.push("a rotor is drawn off the canvas");
  if (/Distances to scale/.test(map.caption) && out.length) out.push('captioned "Distances to scale"');
  return out;
}

async function runAll(M, { quiet } = {}) {
  const SR0 = M.runSizing(engineInputs(DEFAULT_PARAMS));
  const cases = [
    ["default", { ...DEFAULT_PARAMS }],
    ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, M.runSizing, SR0)]),
    /* Loud: the side-by-side layout on the default rotor, not re-solved
       (dBA at 1 m ~127): its 55 dBA contour is ~2.9 km. */
    ["loud (side-by-side, 2.37 m rotors)", { ...DEFAULT_PARAMS, configType: "sideBySide", nPropHover: 2 }],
  ].map(([name, p]) => {
    const SR = M.runSizing(engineInputs(p));
    return { name, p, SR, geo: M.aircraftGeometry(p, SR) };
  });
  const res = [];
  for (const c of cases) {
    let html;
    try { html = renderToStaticMarkup(React.createElement(M.NoiseTab, ctx(c.p, c.SR))); }
    catch (e) { res.push([c.name, [`render threw: ${e.message}`], null]); continue; }
    const map = readMap(html);
    res.push([c.name, findings(c, map), map, c]);
  }
  return res;
}

/* ── Run ────────────────────────────────────────────────────────────── */
console.log("NOISE MAP GATE — the Noise tab's contour map against the geometry and the noise model");
console.log("=".repeat(84));
const M0 = await bundle(ENTRY);
const res0 = await runAll(M0);
for (const [name, f, map, c] of res0) {
  const drawn = map ? map.rings.map((q) => `${q.dBA}:${(q.r / map.scale).toFixed(1)}m`).join(" ") : "";
  check(!f.length, name, f.join("; ") || `${map.rotors.length} rotors at their stations; rings ${drawn || "none"}${map.note ? `; not reached: ${map.note.replace(/\s+/g, " ").slice(0, 60)}` : ""}`);
}

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "rotors on a ring of radius bWing/4 (the old map)",
    m: [{ file: "src/tabs/NoiseTab.jsx", from: "cx={r.sx} cy={r.sy} r={r.sr}",
          to: "cx={M.cx+SR.bWing/4*M.scale*Math.cos(i*2*Math.PI/M.rotors.length-Math.PI/2)} cy={M.cy+SR.bWing/4*M.scale*Math.sin(i*2*Math.PI/M.rotors.length-Math.PI/2)} r={r.sr}" }] },
  { name: "contour drawn at its distance from the source (the old rings)",
    m: [{ file: "src/panels/noise-map.js", from: "const g = Number.isFinite(r) && r > hHover ? Math.sqrt(r * r - hHover * hHover) : null;",
          to: "const g = Number.isFinite(r) ? r : null;" }] },
  { name: "hover height without the hubs' height above the wheels",
    m: [{ file: "src/panels/noise-map.js", from: "const hHover = (Number(params?.hoverHeight) || 0) + (zc - zGround);",
          to: "const hHover = (Number(params?.hoverHeight) || 0);" }] },
  { name: "fixed 0.38 px/m (the old scale)",
    m: [{ file: "src/panels/noise-map.js", from: "const scale = (Math.min(MAP_W, MAP_H) / 2 - MARGIN) / reach;",
          to: "const scale = 0.38;" }] },
  { name: "nose to the left (x and y exchanged)",
    m: [{ file: "src/panels/noise-map.js", from: "const toScreen = (x, y) => [cx + (y - yc) * scale, cy + (x - xc) * scale];",
          to: "const toScreen = (x, y) => [cx + (x - xc) * scale, cy + (y - yc) * scale];" }] },
];
for (const mu of MUTANTS) {
  let caught = false, why = "";
  try {
    const MM = await bundle(ENTRY, mu.m);
    const r = await runAll(MM, { quiet: true });
    const bad = r.filter(([, f]) => f.length);
    caught = bad.length > 0;
    why = bad.length ? `${bad[0][0]}: ${bad[0][1][0]}` : "every case passed";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("NOISE MAP GATE FAILED"); process.exit(1); }
console.log("NOISE MAP GATE PASSED");
