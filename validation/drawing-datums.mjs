/* =====================================================================
   DRAWING DATUMS GATE (F-G08, F-G13, F-G14, F-G15, N-102, N-104, CHG-031)
   =====================================================================
   Each of these drew a quantity from a datum that was not the quantity's
   own:

   - a T-tail's tailplane stood 92 % of the fin's height above the body's
     CENTRE LINE, and the fin itself on half the body's depth. The text
     said 92 % up the fin; the sheet showed 58 % and 66 %, and the
     vertical CG, the turnover track and the tip-back angle read it;
   - the wing-box section's dashed envelope was 1.2 box widths wide
     whatever the chord it stood for;
   - the drone view called itself orthographic and was not: its vertical
     was 1.4 % short, 30 degrees off the pitch it named, and its depth
     pointed the other way, so the lower rotor of a coaxial pair was drawn
     over the upper one and far cells over near ones;
   - the general arrangement's statement of what is sized was one line of
     text in the drawing, longer than the sheet is wide, and a tail that
     ends behind the body ran into the front view.

   1. The arrangement: the fin's root on the crown, worked out here from the
      outline's Bezier in closed form; the tailplane's height from that root.
   2. The sheet: the fin, its lower edge and the tailplane in the side and
      front views, the height dimension, and no text or part outside the
      sheet or inside another view.
   3. Who reads it: the vertical stations, the plan, the 3-D scene's faces.
   4. The box section against the chord, box and spars the analysis used.
   5. The drone projection on many views: lengths, right, down and depth of
      one right-handed frame; nothing outside the canvas; near over far.
   6. The tail-strike angle says what its keel rests on, per class.

   Twenty-three source mutants, each must be caught.

   Run:  node validation/drawing-datums.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FRAMES } from "../src/data/drone-frames.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} }, matchMedia: () => ({ matches: true }) };

const TMP = mkdtempSync(join(ROOT, "node_modules", ".drawing-datums-"));
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export * as E from ${src("src/classes/aircraft/engine.js")};`,
    `export * as G from ${src("src/classes/aircraft/geometry.js")};`,
    `export { placedArrangement } from ${src("src/classes/aircraft/placed-arrangement.js")};`,
    `export { GeneralArrangement } from ${src("src/classes/aircraft/GeneralArrangement.jsx")};`,
    `export { verticalStations } from ${src("src/classes/aircraft/vertical-cg.js")};`,
    `export { buildPlanOf } from ${src("src/classes/aircraft/build-fly/plan.js")};`,
    `export { buildAircraft } from ${src("src/classes/aircraft/build-fly/scene.js")};`,
    `export { wingBox, SPARS_BY_CLASS } from ${src("src/classes/aircraft/wing-structure.js")};`,
    `export { BoxSection } from ${src("src/classes/aircraft/StructureViews.jsx")};`,
    `export { LandingGearTab } from ${src("src/classes/aircraft/tabs.jsx")};`,
    `export { project } from ${src("src/classes/drone/geometry3d.js")};`,
    `export { buildDroneScene } from ${src("src/classes/drone/scene3d.js")};`,
    `export { makeView } from ${src("src/classes/drone/FlightPanel.jsx")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three", "three/*"],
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

/* ── the references, worked out here ─────────────────────────────────── */
const val = (v) => (v && typeof v === "object" && "value" in v ? v.value : v);
/* The crown as geometry.js's outline states it: level to the cylinder's end,
   then a quadratic Bezier with its control on the crown line. Solved for the
   parameter at x, not sampled. */
function crownRef(V, g, x) {
  const L = val(g.fuselage.length), H = val(g.fuselage.height), t = val(g.fuselage.tailLength), n = val(g.fuselage.noseLength);
  if (x < n) return NaN;
  if (x <= L - t) return H / 2;
  if (x >= L) return H * g.fuselage.closure.crownTipZ;
  const a = L - t, c = L - t * V.G.FUSELAGE_CONVENTION.crownControlX;
  const A = a - 2 * c + L, B = 2 * (c - a), C = a - x;
  const u = Math.abs(A) < 1e-12 ? -C / B : (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
  return (1 - u * u) * H / 2 + u * u * H * g.fuselage.closure.crownTipZ;
}
/* Leading-edge sweep from the quarter-chord sweep, the aspect ratio of the
   FULL span and the taper: tan LE = tan c/4 + (1 - taper)/(AR (1 + taper)).
   For a fin the tool's own convention is height squared over area. */
const tanLE = (deg, ar, taper) => Math.tan(deg * Math.PI / 180) + (1 - taper) / (ar * (1 + taper));
const finRef = (V, g) => {
  const rootZ = crownRef(V, g, g.vt.rootLE), h = g.vt.height;
  const k = tanLE(val(g.vt.sweepDeg), h * h / g.vt.area, g.vt.tip / g.vt.root);
  const te = (z) => g.vt.rootLE + g.vt.root + ((z - rootZ) / h) * (h * k + g.vt.tip - g.vt.root);
  return { rootZ, h, tipZ: rootZ + h, tipLE: g.vt.rootLE + h * k, te, k };
};
const num = Number;
const pairs = (s) => s.trim().split(/\s+/).map((p) => p.split(",").map(num));
const near = (a, b, tol = 2e-3) => Math.abs(a - b) <= tol;

/* ── 1 and 3: the arrangement, and who reads it ──────────────────────── */
function arrangementFindings(V, r) {
  const out = [], g0 = V.G.generalArrangement(r), g = V.placedArrangement(r);
  const f = finRef(V, g0), H = val(g0.fuselage.height);
  for (const [w, a] of [["generalArrangement", g0], ["placedArrangement", g]]) {
    if (!near(a.vt.rootZ, f.rootZ, 1e-4 * H)) out.push(`${w}: fin root at ${a.vt.rootZ}, the crown there is ${f.rootZ}`);
    const want = a.tTail ? f.rootZ + 0.92 * a.vt.height : 0.16 * H;
    if (!near(a.ht.z, want, 1e-4 * H)) out.push(`${w}: tailplane at ${a.ht.z}, not ${want}`);
  }
  const st = V.verticalStations({ ga: g, fuselageHeightM: H });
  const zOf = (n) => val(st.table?.get ? st.table.get(n) : st.get(n));
  const taper = g.vt.tip / g.vt.root;
  if (!near(zOf("Vertical tail"), f.rootZ + g.vt.height * (1 + 2 * taper) / (3 * (1 + taper)), 1e-3)) out.push(`the fin's mass is at z ${zOf("Vertical tail")}`);
  if (!near(zOf("Horizontal tail"), g.ht.z, 1e-9)) out.push(`the tailplane's mass is at z ${zOf("Horizontal tail")}, drawn at ${g.ht.z}`);
  const plan = V.buildPlanOf(r);
  if (!near(plan.vt.z, f.rootZ, 1e-3)) out.push(`the Build tab's fin stands at ${plan.vt.z}`);
  if (!near(plan.ht.z, g.ht.z, 1e-9)) out.push(`the Build tab's tailplane at ${plan.ht.z}`);
  const { groups } = partsOf(V, plan);
  const fin = groups.tail[groups.tail.length - 1];            // [tailplane, tailplane, fin]
  const top = Math.max(...fin.map((p) => p[2]));
  if (!near(top, f.tipZ, 1e-3)) out.push(`3-D: the fin's tip at ${top}, not ${f.tipZ}`);
  /* the section at the fin's root height is the sized one, and the faces go
     down until the trailing edge is in the body */
  const low = Math.min(...fin.map((p) => p[2])), rowLow = fin.filter((p) => near(p[2], low, 1e-6));
  const teLow = Math.max(...rowLow.map((p) => p[0])), leLow = Math.min(...rowLow.map((p) => p[0]));
  if (!near(teLow, f.te(low), 2e-3)) out.push(`3-D: the fin's trailing edge is at ${teLow} where its own line is at ${f.te(low)}`);
  if (!near(leLow, g.vt.rootLE + (low - f.rootZ) * f.k, 2e-3)) out.push(`3-D: the fin's leading edge is at ${leLow}`);
  if (low > crownRef(V, g, Math.max(teLow, leLow)) + 2e-3) out.push(`3-D: the fin's trailing edge stands ${(low - crownRef(V, g, teLow)).toFixed(4)} m off the body`);
  return out;
}
function partsOf(V, plan) {
  const pal = { hull: "#889", trim: "#556", glass: "#234", accent: "#f80", tyre: "#111", disc: "#fff", dark: "#111", line: "#888" };
  const b = V.buildAircraft(plan, pal), root = b.root || b;
  const groups = {};
  root.children.forEach((c) => {
    groups[c.name] = c.children.filter((m) => m.geometry?.getAttribute("position")).map((m) => {
      const a = m.geometry.getAttribute("position"), p = [];
      for (let i = 0; i < a.count; i++) p.push([-a.getX(i), a.getZ(i), a.getY(i)]);   // scene axes back to body axes
      return p;
    });
  });
  return { groups };
}

/* ── 2: the sheet ────────────────────────────────────────────────────── */
function textBoxes(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const at = (k) => (m[1].match(new RegExp(`\\s${k}="([^"]*)"`)) || [])[1];
    const s = m[2].replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "x"), ls = num(at("letter-spacing") || 0);
    const fs = num(at("font-size")), w = s.length * (0.60 * fs + ls), x = num(at("x")), y = num(at("y")), an = at("text-anchor") || "start";
    const a = an === "middle" ? -w / 2 : an === "end" ? -w : 0;
    out.push(/rotate\(-90/.test(at("transform") || "")
      ? { s, x0: x - fs * 0.8, x1: x + fs * 0.2, y0: y - a - w, y1: y - a }
      : { s, x0: x + a, x1: x + a + w, y0: y - fs * 0.8, y1: y + fs * 0.2 });
  }
  return out;
}
function sheetFindings(V, r) {
  const out = [], g = V.placedArrangement(r), f = finRef(V, g);
  const html = renderToStaticMarkup(React.createElement(V.GeneralArrangement, { result: r }));
  const svg = html.slice(html.indexOf("<svg"), html.indexOf("</svg>")), rest = html.slice(html.indexOf("</svg>"));
  const [, , sheetW, sheetH] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(num);
  const part = (n, a) => (svg.match(new RegExp(`data-part="${n}" (?:[^>]*? )?${a}="([^"]+)"`)) || [])[1];
  const finP = pairs(part("side-fin", "points"));
  const ht = part("side-tailplane", "d").match(/^M ([\d.eE+-]+) ([\d.eE+-]+)/).slice(1).map(num);
  /* the sheet is in metres: the tailplane's own leading edge gives both offsets */
  const X = (x) => x - ht[0] + g.ht.rootLE, Z = (y) => ht[1] - y + g.ht.z;
  const P = finP.map(([x, y]) => [X(x), Z(y)]);
  const has = (x, z, what) => { if (!P.some((p) => near(p[0], x) && near(p[1], z))) out.push(`no fin corner at the ${what} (${x.toFixed(3)}, ${z.toFixed(3)})`); };
  has(g.vt.rootLE, f.rootZ, "root leading edge on the crown");
  has(f.tipLE, f.tipZ, "tip leading edge"); has(f.tipLE + g.vt.tip, f.tipZ, "tip trailing edge");
  /* every other corner is on the body's crown, and the rearmost on the trailing edge's own line */
  const low = P.filter((p) => p[1] < f.rootZ - 1e-3);
  if (!low.length) out.push("the fin has no lower edge: it ends where the crown has fallen away");
  for (const p of low) if (!near(p[1], crownRef(V, g, p[0]), 4e-3)) { out.push(`the fin's lower edge is ${(p[1] - crownRef(V, g, p[0])).toFixed(4)} m off the crown at x ${p[0].toFixed(2)}`); break; }
  const aft = low.reduce((a, p) => (p[0] > a[0] ? p : a), [-Infinity, 0]);
  if (low.length && !near(aft[0], f.te(aft[1]), 4e-3)) out.push(`the fin's lower edge ends at x ${aft[0].toFixed(3)}, its trailing edge there is at ${f.te(aft[1]).toFixed(3)}`);
  const ff = pairs(part("front-fin", "points")).map((p) => Z(p[1])), fh = pairs(part("front-tailplane", "points")).map((p) => Z(p[1]));
  if (!near(Math.max(...ff), f.tipZ) || !near(Math.min(...ff), f.rootZ)) out.push(`front view: the fin runs ${Math.min(...ff).toFixed(3)} to ${Math.max(...ff).toFixed(3)}`);
  if (!near(Math.max(...fh), g.ht.z)) out.push(`front view: the tailplane is at ${Math.max(...fh).toFixed(3)}, not ${g.ht.z.toFixed(3)}`);
  const hm = svg.match(/height {2}([\d.]+) m/);
  if (g.stance.zProvenance.sourced) {
    const want = f.tipZ - g.groundZ;
    if (!hm || !near(num(hm[1]), want, 0.0051)) out.push(`the height dimension says ${hm?.[1]}, the fin's tip is ${want.toFixed(2)} m above the ground`);
  }
  /* the views are apart, and everything is on the sheet */
  const all = (n) => [...svg.matchAll(new RegExp(`data-part="${n}" [^>]*points="([^"]+)"`, "g"))].flatMap((m) => pairs(m[1]));
  const front = [...all("front-wing"), ...all("front-tailplane"), ...all("front-fin")];
  if (all("front-wing").length !== 8) out.push(`${all("front-wing").length} corners of the wing in the front view`);
  const frontL = Math.min(...front.map((p) => p[0]));
  const sideR = Math.max(...finP.map((p) => p[0]), ht[0] + g.ht.root);
  if (!(sideR < frontL - 0.01 * sheetW)) out.push(`the side view ends at ${sideR.toFixed(2)}, the front view starts at ${frontL.toFixed(2)}`);
  const span = textBoxes(svg).find((t) => /^span {2}/.test(t.s));
  const htPlanAft = X(0) * 0 + Math.max(...[...svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].map((m) => pairs(m[1])).slice(2, 4).flat().map((p) => p[0]));
  if (span && span.x0 < htPlanAft - 1e-6) out.push(`the span dimension's text starts at ${span.x0.toFixed(2)}, the tailplane ends at ${htPlanAft.toFixed(2)}`);
  /* the plan's two labels beside the wing are clear of its outline */
  const wing = [...svg.matchAll(/<polygon[^>]*points="([^"]+)"/g)].map((m) => pairs(m[1])).slice(0, 2);
  for (const t of textBoxes(svg).filter((b) => /^(length {2}|MAC)/.test(b.s.trim())))
    if (wing.some((w) => w.some((p, i) => { const q = w[(i + 1) % w.length];
      for (let k = 0; k <= 400; k++) { const x = p[0] + (q[0] - p[0]) * k / 400, y = p[1] + (q[1] - p[1]) * k / 400; if (x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1) return true; }
      return false; }))) out.push(`"${t.s.trim()}" is drawn over the wing's outline`);
  for (const t of textBoxes(svg)) {
    if (t.s.length > 90) out.push(`a ${t.s.length}-character line of text in the drawing: ${t.s.slice(0, 40)}…`);
    if (t.x0 < -1e-6 || t.x1 > sheetW + 1e-6 || t.y0 < -1e-6 || t.y1 > sheetH + 1e-6) out.push(`outside the sheet: "${t.s.slice(0, 50)}" [${t.x0.toFixed(2)}, ${t.x1.toFixed(2)}] × [${t.y0.toFixed(2)}, ${t.y1.toFixed(2)}] of ${sheetW.toFixed(1)} × ${sheetH.toFixed(1)}`);
  }
  const stmt = rest.replace(/<[^>]+>/g, " ");
  for (const s of ["Dimensioned features are sized", "conventions, not results", /Landing gear: (none is drawn|nose and main stations)/])
    if (!(s instanceof RegExp ? s.test(stmt) : stmt.includes(s))) out.push(`the statement under the sheet does not say: ${s}`);
  if (/NaN|undefined|Infinity/.test(html)) out.push("a bad number on the sheet");
  return out;
}

/* ── 4: the box section ──────────────────────────────────────────────── */
function boxFindings(V, r, type) {
  const box = V.wingBox(r);
  if (!box || box.unavailable) return [];
  const out = [], sp = V.SPARS_BY_CLASS[type];
  for (const i of [0, Math.floor(box.stations.length / 2), box.stations.length - 1]) {
    const s = box.stations[i];
    const html = renderToStaticMarkup(React.createElement(V.BoxSection, { box, stationIndex: i }));
    const rects = [...html.matchAll(/<rect\b([^>]*)>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((k) => [k[1], k[2]])));
    const env = rects.find((q) => q["data-part"] === "section-envelope"), cover = rects.find((q) => !q["data-part"] && near(num(q.width), s.boxWidthM, 1e-9));
    if (!env || !cover) { out.push(`station ${i}: the envelope or the cover is not drawn`); continue; }
    if (!near(num(env.width), s.chordM, 1e-9)) out.push(`station ${i}: the envelope is ${num(env.width).toFixed(3)} m wide, the chord ${s.chordM.toFixed(3)} m`);
    const mid = (num(cover.x) + s.boxWidthM / 2 - num(env.x)) / s.chordM;
    if (!near(mid, (sp.front + sp.rear) / 2, 1e-9)) out.push(`station ${i}: the box stands at ${(100 * mid).toFixed(1)} % of the chord, between the spars is ${(50 * (sp.front + sp.rear)).toFixed(1)} %`);
    if (!html.includes(`chord ${s.chordM.toFixed(2)} m`) || !html.includes(`box width ${s.boxWidthM.toFixed(2)} m`)) out.push(`station ${i}: the widths are not stated`);
    const [, , W, Hh] = html.match(/viewBox="([^"]+)"/)[1].split(" ").map(num);
    for (const q of rects) if (num(q.x) < 0 || num(q.x) + num(q.width) > W) out.push(`station ${i}: a part is outside the picture`);
    for (const t of textBoxes(html)) if (t.x0 < -1e-9 || t.x1 > W + 1e-9 || t.y0 < -1e-9 || t.y1 > Hh + 1e-9) out.push(`station ${i}: outside the picture: ${t.s} [${t.x0.toFixed(2)}, ${t.x1.toFixed(2)}] of ${W.toFixed(2)}`);
  }
  return out;
}

/* ── 5: the drone views ──────────────────────────────────────────────── */
const VIEWS = [[0, 0], [35, 22], [38, 64], [-110, 88], [200, -40], [71, 45], [0, 90]];
function frameFindings(name, at) {
  /* at(p) -> { sx, sy, depth } at unit scale about (0, 0); rows of the 3x3 map: right, down, into the screen */
  const out = [], ex = at([1, 0, 0]), ey = at([0, 1, 0]), ez = at([0, 0, 1]);
  const R = [ex.sx, ey.sx, ez.sx], D = [ex.sy, ey.sy, ez.sy], I = [-ex.depth, -ey.depth, -ez.depth];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [w, a, b, want] of [["right", R, R, 1], ["down", D, D, 1], ["depth", I, I, 1], ["right and down", R, D, 0], ["right and depth", R, I, 0], ["down and depth", D, I, 0]])
    if (!near(dot(a, b), want, 1e-9)) out.push(`${name}: ${w} gives ${dot(a, b).toFixed(4)}, not ${want}`);
  /* right x down points away from the viewer (screen y is down), and depth rises toward the viewer */
  const c = [R[1] * D[2] - R[2] * D[1], R[2] * D[0] - R[0] * D[2], R[0] * D[1] - R[1] * D[0]];
  if (!near(dot(c, I), 1, 1e-9)) out.push(`${name}: the depth points the wrong way (${dot(c, I).toFixed(3)})`);
  return out;
}
function droneFindings(V) {
  const out = [];
  for (const [yaw, pitch] of VIEWS) {
    out.push(...frameFindings(`drone view ${yaw}/${pitch}`, ([x, y, z]) => V.project({ x, y, z }, { scale: 1, cx: 0, cy: 0, viewYawDeg: yaw, viewPitchDeg: pitch })));
    out.push(...frameFindings(`flight view ${yaw}/${pitch}`, V.makeView({ yaw, pitch, scale: 1, cx: 0, cy: 0, follow: [0, 0, 0] })));
  }
  const frame = (c, t) => FRAMES.find((q) => q.frameClass === c && q.frameType === t);
  for (const [cls, typ] of [["QUAD", "X"], ["QUAD", "PLUS"], ["HEXA", "X"], ["OCTAQUAD", "X"]]) {
    const fr = frame(cls, typ); if (!fr) { out.push(`no frame ${cls} ${typ}`); continue; }
    for (const [yaw, pitch] of [[38, 64], [0, 89], [0, 20], [30, 89]]) {
      const sc = V.buildDroneScene({ frame: fr, propellerDiameterM: 0.356, viewYawDeg: yaw, viewPitchDeg: pitch });
      const P = sc.primitives.filter((q) => ["disc", "nose", "hub", "arm"].includes(q.role)).flatMap((q) => q.pts || (q.c ? [q.c] : []));
      const b = [Math.min(...P.map((p) => p[0])), Math.max(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[1]))];
      if (b[0] < 0 || b[1] > sc.W || b[2] < 0 || b[3] > sc.H) out.push(`${cls} ${typ} at ${yaw}/${pitch}: outside the canvas, ${b.map((q) => q.toFixed(0)).join(" ")} of ${sc.W} × ${sc.H}`);
    }
  }
  const oq = V.buildDroneScene({ frame: frame("OCTAQUAD", "X"), propellerDiameterM: 0.356 });   // the panel's own default view, from above
  const order = oq.primitives.filter((q) => q.role === "disc").map((q) => oq.air.rotors.find((r) => r.motor === q.motor));
  for (const up of order.filter((r) => order.some((s) => near(s.x, r.x, 1e-9) && near(s.y, r.y, 1e-9) && s.z > r.z + 1e-6))) {
    const dn = order.find((s) => near(s.x, up.x, 1e-9) && near(s.y, up.y, 1e-9) && s.z > up.z + 1e-6);
    if (order.indexOf(dn) > order.indexOf(up)) { out.push(`coaxial arm: the lower rotor ${dn.motor} is drawn over the upper ${up.motor}`); break; }
  }
  if (order.length !== 8) out.push(`${order.length} rotors on an octaquad`);
  const top = V.buildDroneScene({ frame: frame("QUAD", "X"), propellerDiameterM: 0.356, viewYawDeg: 0, viewPitchDeg: 90 });
  const d = top.primitives.find((q) => q.role === "disc").pts, wd = Math.max(...d.map((p) => p[0])) - Math.min(...d.map((p) => p[0])), hd = Math.max(...d.map((p) => p[1])) - Math.min(...d.map((p) => p[1]));
  if (!near(hd / wd, 1, 1e-3)) out.push(`from straight above a disc is ${wd.toFixed(1)} × ${hd.toFixed(1)}`);
  return out;
}

/* ── 6: what the tail-strike angle rests on ──────────────────────────── */
function strikeFindings(V, r, type) {
  const html = renderToStaticMarkup(React.createElement(V.LandingGearTab, { type, result: r })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  if (!/Tail strike/.test(html)) return [];
  const out = [], measured = V.G.FUSELAGE_UPSWEEP_MEASURED.some((m) => m.class === type);
  if (!/how early the keel rises between them is a drawing convention with no source/.test(html)) out.push("the keel's shape is not declared");
  if (measured !== /height of the tail tip is measured on published aircraft of this class/.test(html)) out.push("the tail tip's height is stated the wrong way");
  if (measured === /height of the tail tip is a drawing convention/.test(html)) out.push("the tail tip's convention is stated the wrong way");
  return out;
}

const V0 = await load();
const CASES = [];
for (const type of V0.E.TYPE_IDS) {
  const t = V0.E.typeOf(type);
  const analysis = Object.fromEntries(Object.entries(t.analysisInputs).map(([k, v]) => [k, v.value]));
  for (const mode of ["size", "analyse"]) {
    const params = mode === "analyse" ? { ...t.defaults, ...analysis } : { ...t.defaults };
    CASES.push({ type, mode, r: V0.E.designAircraft({ type, mode, params }) });
  }
}
console.log("DRAWING DATUMS GATE\n" + "=".repeat(84));
const tTails = CASES.filter((c) => V0.placedArrangement(c.r)?.tTail).length;
check(tTails >= 2 && CASES.length === 2 * V0.E.TYPE_IDS.length, `${CASES.length} designs, ${tTails} of them with a T-tail`);
for (const c of CASES) {
  const n = `${c.type} (${c.mode})`;
  let f = arrangementFindings(V0, c.r);
  check(!f.length, `${n}: the fin stands on the crown and the tailplane on the fin, in every reader`, f.slice(0, 3).join(" | "));
  f = sheetFindings(V0, c.r);
  check(!f.length, `${n}: the sheet draws them there, and nothing runs off it or into another view`, f.slice(0, 3).join(" | "));
  f = [...boxFindings(V0, c.r, c.type), ...strikeFindings(V0, c.r, c.type)];
  check(!f.length, `${n}: the box section against its chord, and what the tail-strike angle rests on`, f.slice(0, 3).join(" | "));
}
check(CASES.filter((c) => { const b = V0.wingBox(c.r); return b && !b.unavailable; }).length >= 3, "a wing box on at least three designs");
{
  const f = droneFindings(V0);
  check(!f.length, `the drone views are one right-handed orthographic frame on ${VIEWS.length} views, on the canvas, near over far`, f.slice(0, 3).join(" | "));
}

console.log("-".repeat(84));
const GEO = "/aircraft/geometry.js", GA = "/aircraft/GeneralArrangement.jsx", G3 = "/drone/geometry3d.js", BOX = "/aircraft/StructureViews.jsx";
const MUTANTS = [
  ["the T-tail measured from the body's centre line (the old datum)", GEO, "vtRootZ + vtHeight * 0.92", "vtHeight * 0.92"],
  ["the T-tail at the fin's tip", GEO, "vtRootZ + vtHeight * 0.92", "vtRootZ + vtHeight"],
  ["the fin's root at half the body's depth (the old datum)", GEO, "rootZ: vtRootZ,", "rootZ: val(fusH) / 2,"],
  ["the crown read at the fin's trailing edge", GEO, "}, 400), vtRootLE);", "}, 400), vtRootLE + vtC.root);"],
  ["the fin's mass from half the body's depth (the old copy)", "/aircraft/vertical-cg.js", "const vtRootZ = val(ga.vt.rootZ);", "const vtRootZ = H / 2;"],
  ["the Build tab's fin at half the body's depth (the old copy)", "/build-fly/plan.js", "z: g.vt.rootZ, tc: 0.10,", "z: H / 2, tc: 0.10,"],
  ["the 3-D fin not carried down to the body", "/build-fly/scene.js", "const sink = vt.sink || 0;", "const sink = 0;"],
  ["the sheet's fin at half the body's depth (the old copy)", GA, "const vtRootZ = g.vt.rootZ, vtTop", "const vtRootZ = H / 2, vtTop"],
  ["the fin's lower edge a straight line", "/aircraft/fuselage-crown.js", "[fin.rootLE, fin.rootZ], ...on, [foot.x, foot.z]", "[fin.rootLE, fin.rootZ], [foot.x, fin.rootZ]"],
  ["the fin's foot ahead of its trailing edge", "/aircraft/fuselage-crown.js", "const xTE = (z) => fin.rootLE + fin.root +", "const xTE = (z) => fin.rootLE + 0.8 * fin.root +"],
  ["the sheet ended at the body, not at the tail (the old sheet)", GA, "const frontLeft = mL + xEnd + dimR + gap;", "const frontLeft = mL + L + gap;"],
  ["the length's label over the wing tip (as it was)", GA, "y1={pY(0) + planH / 2 + u * 22} x2={pX(L)} y2={pY(0) + planH / 2 + u * 22}", "y1={pY(0) + planH / 2 + u * 16} x2={pX(L)} y2={pY(0) + planH / 2 + u * 16}"],
  ["the mean chord's label over the wing (as it was)", GA, "<text x={pX(cg.lemac + cg.mac) + u * 12}", "<text x={pX(cg.lemac + cg.mac) - u * 30}"],
  ["the height dimension off the sheet (the old margin)", GA, "mL = sheetW * 0.058,", "mL = sheetW * 0.020,"],
  ["the aileron's label run off the top", GA, "y2={pY(e0 * semi)} vertical fromTop", "y2={pY(e0 * semi)} vertical"],
  ["the span dimension across the tail (the old place)", GA, "<Dim x1={pX(xEnd) + u * 26}", "<Dim x1={pX(L) - u * 10}"],
  ["the section's envelope 1.2 box widths (the old one)", BOX, 'x={xLE} y={y0} width={c} height={h}', 'x={x0 - w * 0.10} y={y0} width={w * 1.20} height={h}'],
  ["the box in the middle of the chord", BOX, "c * (box.geometry.sparFront + box.geometry.sparRear) / 2 - w / 2", "c * 0.5 - w / 2"],
  ["the drone's oblique screen map (the old one)", G3, "sy: cy + scale * r.z,", "sy: cy + scale * (r.z * 0.85 - r.x * 0.5),"],
  ["the drone's depth reversed (the old one)", G3, "depth: -r.x,", "depth: r.x,"],
  ["the flight view's depth reversed (the old one)", "/drone/FlightPanel.jsx", "depth: -(X * cp + z * sp),", "depth: (X * cp + z * sp),"],
  ["the drone drawn past the canvas (the old scale)", "/drone/scene3d.js", "Math.min(W * 0.40, H * 0.44)", "(W * 0.40)"],
  ["a label longer than its dimension run off the left edge", GA, "vertical ? (x1 + x2) / 2 - u * 4 : Math.max((x1 + x2) / 2, (label.length * 3.4 + 4) * u)", "vertical ? (x1 + x2) / 2 - u * 4 : (x1 + x2) / 2"],
  ["the keel's shape not declared", "/aircraft/tabs.jsx", "and how early the keel rises between them is a drawing convention with no source.", ""],
  ["every class's tail tip said to be measured", "/aircraft/tabs.jsx", "fuselageClosure(type).measured", "true"],
];
for (const [name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try {
    const V = await load([{ file, from, to }]);
    const f = file.startsWith("/drone") ? droneFindings(V)
      : CASES.flatMap((c) => [...arrangementFindings(V, c.r), ...sheetFindings(V, c.r), ...boxFindings(V, c.r, c.type), ...strikeFindings(V, c.r, c.type)].slice(0, 2));
    caught = f.length > 0; why = f[0] || "nothing failed";
  } catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("DRAWING DATUMS GATE FAILED"); process.exit(1); }
console.log("DRAWING DATUMS GATE PASSED");
