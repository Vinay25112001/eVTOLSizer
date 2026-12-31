/* =====================================================================
   TAIL VIEWS GATE (audit N-38 and N-41, CHG-020)
   =====================================================================
   One tail, three drawings. The engine sizes a V-tail panel by its span
   ALONG the surface (bvt_panel) and gives it a sweep in the panel's own
   plane (sweep_vt); the .vsp3 file, the CFD checklist, the tail-rotor
   mount and the (disabled) ruddervator all place the tip leading edge at
   x + span tan(sweep). Before CHG-020 the two views did not:

   - the 3-D view (mesh.js) ran the sweep over the PROJECTED span, so the
     lift+cruise tip LE was drawn 1.855 m aft of the root against 2.354 m;
   - the three-view and the mission animation (projection.js) exchanged
     sin and cos of the dihedral (a 38 deg tail drawn at 52 deg), put the
     tip LE at a fixed 0.6 x root chord whatever the sweep, drew no fin
     and no stabilator at all (the default hybrid had no tail), and drew
     the fuselage as a generic body of revolution on the centreline, so
     every tail stood clear of it;
   - geometry.js gave every tail body t/c 0.10 where the sizing's tail
     drag uses vtTC (0.12 on the default).

   This gate measures what each view DRAWS, from its own vertices, against
   the geometry body and the sizing, for the default design, a design with
   a ventral fin and every configuration as the app builds it:

   1. the tip leading edge of every V-tail panel, fin and stabilator, in
      the 3-D mesh and in the three-view: x, y and z;
   2. the drawn root thickness over root chord in the 3-D mesh, against
      SR.vtTC, and the geometry body's own thickRatio;
   3. the three-view's fuselage and lofted booms: the top and bottom of
      every station ring at z + dz +/- h/2, i.e. the stations the 3-D view
      lofts, with RAVEN's upsweep.

   The .vsp3 file is held to the same bodies by vsp-export.mjs, so the
   three agree through the geometry.

   Seven source mutants, each must be caught.

   Run:  node validation/tail-views.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

/* geometry.js, mesh.js and projection.js are bundled together so a mutant
   in any of them reaches the views the way the app reaches them. */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".tail-views-"));
let nB = 0;
async function loadViews(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.mjs`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export { aircraftGeometry } from ${src("src/engine/geometry.js")};`,
    `export { buildMesh, PALETTE } from ${src("src/engine/mesh.js")};`,
    `export { bodyPolys } from ${src("src/panels/projection.js")};`,
  ].join("\n"));
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /(engine[\\/]geometry|engine[\\/]mesh|panels[\\/]projection)\.js$/ }, (a) => {
        const mine = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern not found once in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  return import(pathToFileURL(outfile).href);
}

/* The configuration switch exactly as App.jsx applies it (as in the other gates). */
function appSwitch(key, SR0) {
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

/* ── what a tail body says its tip is ─────────────────────────────────── */
const rad = (d) => (d * Math.PI) / 180;
function expectedTips(b) {
  const tw = Math.tan(rad(b.sweepDeg ?? 0));
  if (b.kind === "vtail") {
    const g = rad(b.dihedralDeg ?? 45);
    return [1, -1].map((s) => [b.x + b.span * tw, s * b.span * Math.cos(g), b.z + b.span * Math.sin(g)]);
  }
  if (b.kind === "vfin") return [[b.x + Math.abs(b.span) * tw, b.y ?? 0, b.z + b.span]];
  const h = b.span / 2, dh = Math.tan(rad(b.dihedralDeg ?? 0));
  return [1, -1].map((s) => [b.x + h * tw, s * h, b.z + h * dh]);
}

/* The drawn tips, read from the view's own vertices: the tip section is the
   set of vertices far from the root (half the reach or more) on each side;
   its leading edge is the most forward of them, and its height their mean
   (the section is a thin box centred on the chord line). */
function drawnTips(b, pts) {
  const far = (q) => b.kind === "vfin" ? Math.abs(q[2] - b.z) : Math.abs(q[1]);
  const reach = Math.max(...pts.map(far));
  const sides = b.kind === "vfin" ? [0] : [1, -1];
  return sides.map((s) => {
    const tip = pts.filter((q) => far(q) > 0.5 * reach && (s === 0 || Math.sign(q[1]) === s));
    if (!tip.length) return null;
    const le = Math.min(...tip.map((q) => q[0]));
    return [le, tip.reduce((a, q) => a + q[1], 0) / tip.length, tip.reduce((a, q) => a + q[2], 0) / tip.length];
  });
}

const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const fmt = (v) => v ? `(${v.map((x) => x.toFixed(3)).join(", ")})` : "none";

function findings(V, p, SR) {
  const out = [];
  const G = V.aircraftGeometry(p, SR);
  const tails = G.bodies.filter((b) => b.kind === "vtail" || b.kind === "vfin" || b.kind === "htail");
  const name = (b) => b.label || b.kind;

  for (const b of tails) {
    const want = expectedTips(b);
    /* 1a. the 3-D view */
    const meshPts = V.buildMesh({ bodies: [b] }, V.PALETTE).flatMap((f) => f.v);
    const gotM = drawnTips(b, meshPts);
    want.forEach((w, k) => {
      const g = gotM[k];
      if (!g || !w.every((v, i) => near(g[i], v))) out.push(`3-D view, ${name(b)}: tip LE ${fmt(g)} against ${fmt(w)}`);
    });
    /* 1b. the three-view */
    const projPts = V.bodyPolys(b).flatMap((q) => q.pts);
    if (!projPts.length) out.push(`three-view: ${name(b)} is not drawn`);
    else {
      const gotP = drawnTips(b, projPts);
      want.forEach((w, k) => {
        const g = gotP[k];
        if (!g || !w.every((v, i) => near(g[i], v))) out.push(`three-view, ${name(b)}: tip LE ${fmt(g)} against ${fmt(w)}`);
      });
    }
    /* 2. section thickness */
    if (!near(b.thickRatio, SR.vtTC)) out.push(`geometry, ${name(b)}: thickRatio ${b.thickRatio} against the sized vtTC ${SR.vtTC}`);
    const root = meshPts.filter((q) => b.kind === "vfin"
      ? Math.abs(q[2] - b.z) < 0.25 * Math.abs(b.span) : Math.abs(q[1] - (b.y ?? 0)) < 1e-12);
    const tc = (Math.max(...root.map((q) => q[2])) - Math.min(...root.map((q) => q[2]))) / b.rootChord;
    if (!near(tc, SR.vtTC)) out.push(`3-D view, ${name(b)}: root t/c ${tc.toFixed(4)} against the sized ${SR.vtTC}`);
  }

  /* 3. the three-view's lofted bodies, station by station */
  for (const b of G.bodies.filter((o) => o.stations && (o.kind === "fuselage" || o.kind === "sponson" || o.kind === "boom"))) {
    const pts = V.bodyPolys(b).flatMap((q) => q.pts);
    const L = b.x1 - b.x0, byX = new Map();
    for (const st of b.stations) {
      const x = b.x0 + st.t * L, key = x.toFixed(9);
      const e = byX.get(key) || { x, top: -Infinity, bot: Infinity };
      e.top = Math.max(e.top, b.z + (st.dz || 0) + st.h / 2);
      e.bot = Math.min(e.bot, b.z + (st.dz || 0) - st.h / 2);
      byX.set(key, e);
    }
    for (const e of byX.values()) {
      const ring = pts.filter((q) => Math.abs(q[0] - e.x) < 1e-9);
      const top = ring.length ? Math.max(...ring.map((q) => q[2])) : NaN;
      const bot = ring.length ? Math.min(...ring.map((q) => q[2])) : NaN;
      if (!near(top, e.top) || !near(bot, e.bot)) {
        out.push(`three-view, ${name(b)} at x ${e.x.toFixed(3)}: drawn z ${bot.toFixed(3)} to ${top.toFixed(3)} against the station's ${e.bot.toFixed(3)} to ${e.top.toFixed(3)}`);
        break;
      }
    }
  }
  return out;
}

/* ── cases ────────────────────────────────────────────────────────────── */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
const CASES = [
  ["default (hybrid)", { ...DEFAULT_PARAMS }],
  /* the hybrid's other tail, NASA RAVEN's fin and all-moving stabilator,
     no layout's default since CHG-136 */
  ["fin and stabilator", { ...DEFAULT_PARAMS, tailType: "conventional" }],
  /* RAVEN v01_003's ventral-to-fin area ratio, on the fin and stabilator */
  ["with a ventral fin", { ...DEFAULT_PARAMS, tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, SR0)]),
].map(([name, p]) => ({ name, p, SR: runSizing(engineInputs(p)) }));

const V0 = await loadViews();
const kinds = new Set(CASES.flatMap((c) => V0.aircraftGeometry(c.p, c.SR).bodies.map((b) => b.kind)));
check(["vtail", "vfin", "htail"].every((k) => kinds.has(k)),
  "the cases carry a V-tail, a fin and a stabilator",
  `tail kinds present: ${["vtail", "vfin", "htail"].filter((k) => kinds.has(k)).join(", ")}`);
check(CASES.some((c) => V0.aircraftGeometry(c.p, c.SR).bodies.some((b) => b.kind === "vfin" && b.span < 0)),
  "the ventral case really carries a ventral fin");

const runAll = (V) => CASES.map((c) => [c.name, findings(V, c.p, c.SR)]);

console.log("\nWHAT THE VIEWS DRAW AGAINST THE GEOMETRY AND THE SIZING");
for (const [n, f] of runAll(V0)) check(!f.length, n, f.slice(0, 4).join("; ") || "tips, thickness and lofted bodies agree");

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "the three-view's V-tail with sin and cos exchanged (the old drawing)", m: [
    { file: "src/panels/projection.js", from: "const yT = s * b.span * Math.cos(g), zT = b.z + b.span * Math.sin(g);",
      to: "const yT = s * b.span * Math.sin(g), zT = b.z + b.span * Math.cos(g);" }] },
  { name: "the three-view's V-tail tip at 0.6 x root chord (the old literal)", m: [
    { file: "src/panels/projection.js", from: "const xT = b.x + b.span * Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);",
      to: "const xT = b.x + b.rootChord * 0.6;" }] },
  { name: "the three-view without the fin", m: [
    { file: "src/panels/projection.js", from: '} else if (b.kind === "vfin") {', to: "} else if (false) {" }] },
  { name: "the three-view without the stabilator", m: [
    { file: "src/panels/projection.js", from: 'b.kind === "wing" || b.kind === "htail"', to: 'b.kind === "wing"' }] },
  { name: "the three-view's loft without the stations' offsets", m: [
    { file: "src/panels/projection.js", from: "b.z + (s.dz || 0)", to: "b.z" }] },
  { name: "the 3-D view's V-tail swept over the projected span (the old drawing)", m: [
    { file: "src/engine/mesh.js", from: "sweepDeg: Math.atan(Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180) / Math.cos(((b.dihedralDeg ?? 45) * Math.PI) / 180)) * 180 / Math.PI,",
      to: "sweepDeg: b.sweepDeg ?? 0," }] },
  { name: "the V-tail body at the literal t/c 0.10 (the old geometry)", m: [
    { file: "src/engine/geometry.js", from: "\n        thickRatio: Number(SR.vtTC) || 0.10 };", to: "\n        thickRatio: 0.10 };" }] },
];
for (const mu of MUTANTS) {
  let caught, why;
  try {
    const res = runAll(await loadViews(mu.m)).filter(([, f]) => f.length);
    caught = res.length > 0; why = caught ? `${res[0][0]}: ${res[0][1][0]}` : "nothing failed";
  } catch (e) { caught = false; why = `could not apply: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("TAIL VIEWS GATE FAILED"); process.exit(1); }
console.log("TAIL VIEWS GATE PASSED");
