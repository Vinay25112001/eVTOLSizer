/* =====================================================================
   THE .vsp3 FILE, OPENED IN OPENVSP (CHG-027)
   =====================================================================
   validation/vsp-export.mjs reads the file's numbers back and compares them
   with the geometry. That is not the same as opening it. The first time the
   files were opened in OpenVSP they had been in use for months, and:

   - an arm of a multicopter stood straight up, and its mirror image hung
     straight down (the plan angle had been given to the rotation about y);
   - hubs, spacers and motors were 0.5 m pipes lying along the fuselage;
   - a tilting rotor was in hover at one end and in cruise at the other;
   - every body was an open tube, with no cap at either end;
   - every fuselage section had an angle of 0 set, so the body OpenVSP drew
     was level at each section and up to 160 mm from the drawn body;
   - a nacelle that ends in a flat blade was closed to a point;
   - the V-tail opened at 2.13 m of span and 0.96 m of root where the file
     said 2.67 and 1.53: its totals were one panel's, and OpenVSP rescaled
     the panels to them.

   All of those are consistent with a file whose numbers are the geometry's.
   So this gate opens each file in OpenVSP and asks OpenVSP where things are:

   1. it opens without an error, with one geom per exported body;
   2. every section of every lofted body is the section the 3-D view draws
      (ComputeXSecPnt, 24 points), and the skin between two sections is
      within 30 mm of the drawn one (CompPnt01; the two join the same two
      sections point to point, by different rules);
   3. every straight member runs between the part's own two ends;
   4. every wing, tail and disc fills the box the geometry says it fills, and
      a surface has its own span, chords, sweep, dihedral, twist and t/c;
   5. both ends of every body are closed.

   OpenVSP is not a dependency of this project, so the gate SKIPS when it is
   not here and says so. Ten source mutants, each must be caught.

   Run:  node validation/vsp-open.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { ring, tiltAngleRad, tiltPt } from "../src/engine/mesh.js";
import { bodySectionAt } from "../src/panels/geometry-preview.js";
import { findOpenVSP } from "./lib/openvsp.mjs";

console.log("OPENVSP OPEN GATE");
console.log("=".repeat(84));
const exe = findOpenVSP();
if (!exe) {
  console.log("  SKIPPED — no vspscript.exe found. OpenVSP is not a dependency of this project;");
  console.log("  set OPENVSP_EXE to open the files for real. Nothing was checked by this run.");
  process.exit(0);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".vsp-open-"));
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

let nB = 0;
async function loadExporter(mutate = []) {
  const entry = join(TMP, `e${nB}.mjs`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, `export { generateVSP3File } from ${JSON.stringify(join(ROOT, "src/export/vsp3.js").replace(/\\/g, "/"))};`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /export[\\/]vsp3\.js$/ }, (a) => {
        if (!mutate.length) return undefined;
        let s = readFileSync(a.path, "utf8");
        for (const m of mutate) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern not found once: ${m.from}`);
          s = s.split(m.from).join(m.to);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  return (await import(pathToFileURL(outfile).href)).generateVSP3File;
}

const NF = 24, NU = 32, NW = 16;
const script = (file) => `void main(){
  ClearVSPModel(); ReadVSPFile("${file.replace(/\\/g, "/")}"); Update();
  array<string> @g = FindGeoms();
  for( int i = 0 ; i < int( g.length() ) ; i++ ){
    string t = GetGeomTypeName( g[i] );
    int nm = GetNumMainSurfs( g[i] ); int nt = GetTotalNumSurfs( g[i] );
    vec3d a = GetGeomBBoxMin( g[i], 0, true ); vec3d b = GetGeomBBoxMax( g[i], 0, true );
    double lo = GetParmVal( g[i], "CapUMinOption", "EndCap" ); double hi = GetParmVal( g[i], "CapUMaxOption", "EndCap" );
    Print( "G|" + GetGeomName(g[i]) + "|" + t + "|" + a.x() + "|" + a.y() + "|" + a.z() + "|" + b.x() + "|" + b.y() + "|" + b.z() + "|" + lo + "|" + hi + "|" + nm + "|" + nt );
    for( int k = 0 ; k < 2 ; k++ ) { vec3d e = CompPnt01( g[i], 0, k, 0 ); vec3d f = CompPnt01( g[i], 0, k, 0.5 );
      Print( "B|" + ( e.x() + f.x() ) / 2 + "|" + ( e.y() + f.y() ) / 2 + "|" + ( e.z() + f.z() ) / 2 ); }
    if ( t == "Wing" ) {
      string x = GetXSec( GetXSecSurf( g[i], 0 ), 1 ); array<string> @p = GetXSecParmIDs( x );
      for( int j = 0 ; j < int( p.length() ) ; j++ ) { double v = GetParmVal( p[j] ); Print( "V|" + GetParmName( p[j] ) + "|" + v ); }
    }
    if ( t == "Fuselage" ) {
      string s = GetXSecSurf( g[i], 0 );
      for( int k = 0 ; k < GetNumXSec( s ) ; k++ ) for( int j = 0 ; j < ${NF} ; j++ ){
        vec3d q = ComputeXSecPnt( GetXSec( s, k ), j / ${NF}.0 ); Print( "X|" + k + "|" + q.x() + "|" + q.y() + "|" + q.z() );
      }
      for( int k = 0 ; k <= ${NU} ; k++ ) for( int j = 0 ; j < ${NW} ; j++ ){
        vec3d q = CompPnt01( g[i], 0, k / ${NU}.0, j / ${NW}.0 ); Print( "P|" + q.x() + "|" + q.y() + "|" + q.z() );
      }
    }
  }
  while ( GetNumTotalErrors() > 0 ) { ErrorObj e = PopLastError(); Print( "E|" + e.GetErrorString() ); }
}`;

const EXPORTED = new Set(["fuselage", "sponson", "nacelle", "boom", "wing", "vtail", "vfin", "htail", "rotor", "pusher", "winglet"]);
const nameOf = (b) => b.kind === "fuselage" ? "Fuselage" : b.kind === "wing" ? "MainWing" : b.kind === "vtail" ? "VTail"
  : b.kind === "vfin" ? (b.endplate ? (b.y < 0 ? "EndplateFinL" : "EndplateFinR")   // as vsp3.js names them (CHG-141)
    : /Vertical fin/.test(b.label || "") ? "VerticalFin" : "VentralFin")
  : b.kind === "htail" ? (b.allMoving ? "Stabilator" : "HorizontalTail") : b.kind === "pusher" ? "CruisePusher"
  : b.kind === "winglet" ? (b.side > 0 ? "WingletR" : "WingletL") : b.label;
const posed = (b, [x, y, z]) => (b.tilting && b.hinge
  ? tiltPt(x - b.hinge.x, y - b.hinge.y, z - b.hinge.z, b.hinge.x, b.hinge.y, b.hinge.z, tiltAngleRad(b, 90)) : [x, y, z]);
const gap = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/* distance of (y, z) from a closed polygon, negative inside it */
function dist(pts, y, z) {
  let d = Infinity, inside = false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length], vy = c[0] - a[0], vz = c[1] - a[1];
    const k = Math.max(0, Math.min(1, ((y - a[0]) * vy + (z - a[1]) * vz) / (vy * vy + vz * vz || 1)));
    d = Math.min(d, Math.hypot(y - a[0] - k * vy, z - a[1] - k * vz));
    if ((a[1] > z) !== (c[1] > z) && y < ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -d : d;
}
const sectionOf = (st) => ring(0, 0, st.dz || 0, st.w / 2, st.h / 2, 384, st.r || 0).map((q) => [q[1], q[2]]);

let worst = { section: 0, skin: 0 };
function findings(gen, p, SR, tag) {
  const file = join(TMP, `${tag}.vsp3`), sc = join(TMP, `${tag}.vspscript`);
  writeFileSync(file, gen(p, SR)); writeFileSync(sc, script(file));
  let o;
  try { o = execFileSync(exe, ["-script", sc], { encoding: "utf8", timeout: 200000, maxBuffer: 2e8, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { return [`OpenVSP stopped: ${String(e.message).slice(0, 120)}`]; }
  const out = [], geoms = new Map();
  let cur = null;
  for (const l of o.split(/\r?\n/)) {
    const c = l.trim().split("|");
    if (c[0] === "G") { cur = { name: c[1], type: c[2], lo: c.slice(3, 6).map(Number), hi: c.slice(6, 9).map(Number), caps: c.slice(9, 11).map(Number), surfs: c.slice(11).map(Number), X: [], P: [], V: {}, ends: [] }; geoms.set(cur.name, cur); }
    else if (c[0] === "X") (cur.X[+c[1]] ??= []).push(c.slice(2).map(Number));
    else if (c[0] === "B") cur.ends.push(c.slice(1, 4).map(Number));
    else if (c[0] === "V") cur.V[c[1]] = Number(c[2]);
    else if (c[0] === "P") cur.P.push(c.slice(1).map(Number));
    else if (c[0] === "E") out.push(`OpenVSP: ${c[1]}`);
  }
  const bodies = aircraftGeometry(p, SR).bodies.filter((b) => EXPORTED.has(b.kind));
  if (geoms.size !== bodies.length) out.push(`OpenVSP has ${geoms.size} geoms for ${bodies.length} exported bodies`);
  for (const b of bodies) {
    const n = nameOf(b), g = geoms.get(n);
    if (!g) { out.push(`${n}: not in OpenVSP`); continue; }
    if (/Fuselage|Wing/.test(g.type) && g.caps.some((v) => v !== 1)) out.push(`${n}: an open end (caps ${g.caps})`);
    if (b.stations && b.kind !== "wing") {
      const L = b.x1 - b.x0, sec = b.stations.map(sectionOf), big = b.stations.map((st) => Math.max(st.w, st.h) > 0.02);
      if (g.X.length !== sec.length) { out.push(`${n}: ${g.X.length} sections in OpenVSP, ${sec.length} stations`); continue; }
      g.X.forEach((pts, k) => {
        /* ComputeXSecPnt is in the geom's own axes */
        for (const [x, y, z] of pts) {
          const d = Math.max(Math.abs(x - b.stations[k].t * L), big[k] ? Math.abs(dist(sec[k], y, z)) : 0);
          if (big[k]) worst.section = Math.max(worst.section, d);
          if (d > 0.002) { out.push(`${n} section ${k}: ${(d * 1000).toFixed(1)} mm from the drawn one`); break; }
        }
      });
      let w = 0;
      for (const [x, y, z] of g.P) {
        const t = (x - b.x0) / L, near = b.stations.map((st, k) => k).filter((k) => Math.abs(b.stations[k].t - t) * L < 0.004);
        if (t < -1e-4 || t > 1 + 1e-4) { w = Infinity; continue; }
        const Y = y - (b.y || 0), Z = z - (b.z || 0), q = near.map((k) => dist(sec[k], Y, Z));
        /* a point of a flat end, or of the face between two stations at one x */
        if ((t * L < 0.004 || (1 - t) * L < 0.004) && q.some((v) => v < 0.001)) continue;
        if (q.length > 1 && q.some((v) => v < 0.001) && q.some((v) => v > -0.001)) continue;
        w = Math.max(w, Math.abs(dist(bodySectionAt(b, t, 192).pts, Y, Z)));
      }
      worst.skin = Math.max(worst.skin, w);
      if (w > 0.03) out.push(`${n}: the skin is ${(w * 1000).toFixed(0)} mm from the drawn one`);
    } else if (b.kind === "boom") {
      /* A skid cross tube spans the centreline (CHG-138): OpenVSP holds its
         half from y = 0 and mirrors it, so it has twice the surfaces. */
      const half = (b.skidPart || b.ringMember) && Math.abs((b.y0 ?? b.y) + b.y) < 1e-9 && Math.abs(b.y) > 1e-6;
      /* A ring tube (CHG-139) is written from its forward end, the smaller x
         (on a tie the end nearer the centreline), so its image in y = 0 is a
         tube of the file; the ones across the centreline as mirrored halves. */
      const back = b.ringMember && !half && (b.x1 < b.x0 - 1e-9 || (Math.abs(b.x1 - b.x0) <= 1e-9 && Math.abs(b.y) < Math.abs(b.y0 ?? b.y)));
      let A = half ? [b.x0, 0, b.z0 ?? b.z] : posed(b, [b.x0, b.y0 ?? b.y, b.z0 ?? b.z]),
        E = half ? [b.x1, Math.abs(b.y), b.z] : posed(b, [b.x1, b.y, b.z]);
      if (back) [A, E] = [E, A];
      if (half && g.surfs[1] !== 2 * g.surfs[0]) out.push(`${n}: ${g.surfs[1]} surfaces in OpenVSP for a mirrored half tube`);
      /* u = 0 and u = 1 are the middle lines of the two end caps, so the centre
         is halfway between w = 0 and w = 0.5 */
      for (const [k, want] of [[0, A], [1, E]]) if (gap(g.ends[k], want) > 0.001) out.push(`${n}: end ${k + 1} is ${(gap(g.ends[k], want) * 1000).toFixed(0)} mm from the part's`);
    } else if (b.kind === "winglet") {
      /* CHG-137: one panel on its tip, no mirror. Its tip h tan(sweep) aft and h tan(cant) outboard, h up;
         the panel's thickness, normal to it and nearly along y, is the slack across. */
      const D = Math.PI / 180, xT = b.x + b.h * Math.tan(b.sweepDeg * D), yT = b.y + b.side * b.h * Math.tan(b.cantDeg * D), zT = b.z + b.h;
      const slack = 0.02 * b.rootChord, half = (b.thickRatio * b.rootChord) / 2 + slack;
      const want = [["front", g.lo[0], b.x, slack], ["back", g.hi[0], Math.max(b.x + b.rootChord, xT + b.tipChord), slack],
        ["inboard", b.side > 0 ? g.lo[1] : g.hi[1], b.y, half], ["outboard", b.side > 0 ? g.hi[1] : g.lo[1], yT, half],
        ["foot", g.lo[2], b.z, half], ["top", g.hi[2], zT, half]];
      if (g.surfs[1] !== g.surfs[0]) out.push(`${n}: ${g.surfs[1]} surfaces in OpenVSP for 1 side`);
      for (const [k, v] of [["Span", b.span], ["Root_Chord", b.rootChord], ["Tip_Chord", b.tipChord],
        ["Sweep", Math.atan(Math.cos(b.cantDeg * D) * Math.tan(b.sweepDeg * D)) / D], ["Sweep_Location", 0], ["Dihedral", 0], ["Twist", 0], ["ThickChord", b.thickRatio]])
        if (!(Math.abs(g.V[k] - v) <= 1e-4 * Math.max(1, Math.abs(v)))) out.push(`${n}: ${k} ${g.V[k]} in OpenVSP against ${v}`);
      for (const [k, got, w, tol] of want) if (Math.abs(got - w) > tol) out.push(`${n}: ${k} at ${got.toFixed(3)} m against ${w.toFixed(3)} m`);
    } else if (b.kind === "rotor" || b.kind === "pusher") {
      const c = posed(b, [b.x, b.y, b.z]), up = b.kind === "pusher" || b.tilting, R = b.radius;
      const half = up ? [0, R, R] : [R, R, 0];
      const e = Math.max(...[0, 1, 2].map((i) => Math.max(Math.abs(g.lo[i] - c[i] + half[i]), Math.abs(g.hi[i] - c[i] - half[i]))));
      if (e > 0.01 * R + 0.002) out.push(`${n}: the disc's box is ${(e * 1000).toFixed(0)} mm from the rotor's`);
    } else {
      /* a lifting surface: root and tip leading edges, and the tip's height */
      const tan = Math.tan(((b.sweepDeg || 0) * Math.PI) / 180), G = ((b.dihedralDeg ?? (b.kind === "vtail" ? 45 : 0)) * Math.PI) / 180;
      const len = b.kind === "vtail" ? b.span : b.kind === "vfin" ? Math.abs(b.span) : b.span / 2;
      const dir = b.kind === "vfin" ? [0, Math.sign(b.span)] : [Math.cos(G), Math.sin(G)];
      const xs = [b.x, b.x + b.rootChord, b.x + len * tan, b.x + len * tan + b.tipChord];
      const slack = 0.02 * b.rootChord, half = ((b.thickRatio || 0.15) * b.rootChord) / 2 + slack;
      const want = [["front", g.lo[0], Math.min(...xs), slack], ["back", g.hi[0], Math.max(...xs), slack],
        b.kind === "vfin" ? (dir[1] > 0 ? ["top", g.hi[2], b.z + len, half] : ["bottom", g.lo[2], b.z - len, half])
          : ["half span", g.hi[1], len * dir[0], half], ...(b.kind === "vtail" ? [["tip height", g.hi[2], b.z + len * dir[1], half]] : [])];
      const sides = b.kind === "vfin" ? 1 : 2;
      if (g.surfs[1] !== sides * g.surfs[0]) out.push(`${n}: ${g.surfs[1]} surfaces in OpenVSP for ${sides} sides`);
      for (const [k, v] of [["Span", len], ["Root_Chord", b.rootChord], ["Tip_Chord", b.tipChord], ["Sweep", b.sweepDeg || 0], ["Sweep_Location", 0],
        ["Dihedral", b.kind === "vfin" ? 0 : b.dihedralDeg ?? (b.kind === "vtail" ? 45 : 0)], ["Twist", 0],
        /* the side-by-side's tail is sized on its own (CHG-141): its t/c is the sizing's, from NASA's deck */
        ["ThickChord", b.kind === "wing" ? SR.selAF?.tc ?? p.tc : b.sized === "sbsTail" ? SR.sbsTail?.[b.kind === "htail" ? "stab" : "fin"]?.tc : SR.vtTC]])
        if (!(Math.abs(g.V[k] - v) <= 1e-4 * Math.max(1, Math.abs(v)))) out.push(`${n}: ${k} ${g.V[k]} in OpenVSP against ${v}`);
      for (const [k, got, w, tol] of want) if (Math.abs(got - w) > tol) out.push(`${n}: ${k} at ${got.toFixed(3)} m against ${w.toFixed(3)} m`);
    }
  }
  return out;
}

function appCase(key) {
  const d = CFG.CONFIG_DEFAULTS[key];
  const p0 = { ...DEFAULT_PARAMS, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? DEFAULT_PARAMS.vCruise, tipSpeed: d.tipSpeed_ms ?? DEFAULT_PARAMS.tipSpeed, LD: d.LD_target ?? DEFAULT_PARAMS.LD,
    ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  return { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam ?? p0.propDiam };
}
const CASES = [["default (hybrid)", { ...DEFAULT_PARAMS }], ["with a ventral fin", { ...DEFAULT_PARAMS, ventralOverFin: 0.2533 / 0.8392 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appCase(k)])].map(([name, p]) => ({ name, p, SR: runSizing(engineInputs(p)) }));

const gen0 = await loadExporter();
CASES.forEach((c, i) => { const f = findings(gen0, c.p, c.SR, `c${i}`); check(!f.length, c.name, f.slice(0, 4).join("; ") || "opens; sections, skin, ends, boxes and caps agree"); });
console.log(`  worst section ${(worst.section * 1000).toFixed(2)} mm, worst skin between sections ${(worst.skin * 1000).toFixed(1)} mm`);

console.log("\nMUTANTS, each must be caught");
const multi = CASES.find((c) => c.name === "multicopter"), dflt = CASES[0];
const MUTANTS = [
  ["the plan angle given to Y_Rotation (the old arms)", multi, [{ from: "const zr = Math.asin(Math.max(-1, Math.min(1, d[1] / len))), yr = Math.atan2(-d[2], d[0]);", to: "const zr = 0, yr = Math.atan2(d[1], d[0]);" }]],
  ["no end caps (the old open tubes)", multi, [{ from: "${V('CapUMaxOption',1)}${V('CapUMinOption',1)}", to: "" }]],
  ["an angle of 0 set at every section (the old skin)", multi, [
    { from: "${V(`${s}L${k}`,0)}${V(`${s}L${k}Set`,0)}${V(`${s}R${k}`,0)}${V(`${s}R${k}Set`,0)}", to: "${V(`${s}L${k}`,k === 'Strength' ? 1 : 0)}${V(`${s}L${k}Set`,k === 'Curve' ? 0 : 1)}${V(`${s}R${k}`,k === 'Strength' ? 1 : 0)}${V(`${s}R${k}Set`,k === 'Curve' ? 0 : 1)}" }]],
  ["one panel's area as the V-tail's total (the old totals)", CASES.find((c) => c.name === "liftcruise"), [{ from: "totArea = totSpan * totChord;", to: "totArea = halfSpan * totChord;" }]],
  ["the span not foreshortened (the old total)", CASES.find((c) => c.name === "liftcruise"), [{ from: "totSpan * Math.cos(dihed * Math.PI / 180)", to: "totSpan" }]],
  ["every section an ellipse (the old sections)", multi, [{ from: "n: sectionExponent(st.r),", to: "n: 2," }]],
  /* CHG-137 */
  ["the left winglet turned as the right one", dflt, [{ from: "b.side < 0 ? 90 + cant : 90 - cant", to: "90 - cant" }]],
  /* CHG-138 */
  ["a skid cross tube written from one end, unpaired", multi, [{ from: "else if (b.kind === \"boom\" && b.skidPart && Math.abs((b.y0 ?? b.y) + b.y) < 1e-9 && Math.abs(b.y) > 1e-6) {", to: "else if (false) {" }]],
  ["the half cross tube without its mirror", multi, [{ from: "...m.a, m.yRot, m.len, 2,", to: "...m.a, m.yRot, m.len, 0," }]],
  ["the winglet's side-view sweep written as its panel's", dflt, [{ from: "b.rootChord, b.tipChord, b.span, swPlane, 0, 0,", to: "b.rootChord, b.tipChord, b.span, b.sweepDeg ?? 38, 0, 0," }]],
];
for (const [name, c, m] of MUTANTS) {
  let f, why;
  try { f = findings(await loadExporter(m), c.p, c.SR, `m${nB}`); why = f[0] || "nothing failed"; } catch (e) { f = []; why = `the mutant did not run: ${e.message}`; }
  check(f.length > 0, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("OPENVSP OPEN GATE FAILED"); process.exit(1); }
console.log("OPENVSP OPEN GATE PASSED");
