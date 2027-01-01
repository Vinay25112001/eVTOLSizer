/* =====================================================================
   OPENVSP EXPORT GATE (audit F-R27 and N-36, CHG-019)
   =====================================================================
   The .vsp3 file is meant to be the aircraft the 3-D view shows and the
   sizing analysed. Before CHG-019 it was not:

   - the hybrid layout (the app's default) carried a vertical fin and an
     all-moving stabilator (its default until CHG-136, its other tail
     since), and the exporter had no branch for either, so
     its file had NO TAIL. A ventral fin, when the design has one, was
     dropped the same way;
   - the V-tail was written with Sweep 0 against the sizing's 34.44 deg,
     and at the WING's t/c (0.15) where the sizing's tail drag uses 0.12;
   - the notes comment at the end of the file was built from a legacy
     block of 18 literal fallbacks (F-R27): a multicopter's file read
     "Wing: b=12.67 m S=17.83 m2 ... SM 22.0% MAC", described a boom layout
     the file does not contain and printed a V-tail clearance verdict;
   - every fuselage, sponson and nacelle section was written at ZLocPercent
     0, so RAVEN's tail upsweep (0.636 m on the default) was lost and the
     wing and tail sat 0.40-0.93 m above the exported body; and the lofted
     tail booms were written as straight 0.124 m tubes.

   This gate reads the file back for the default design, payload 600 kg, a
   design with a ventral fin and every configuration as the app builds it:

   1. INVENTORY: one geom per exported body of the shared geometry
      (fuselage, sponson, nacelle, boom, wing, V-tail, fins, stabilator,
      rotor, pusher), with the expected name for every lifting surface.
   2. SURFACES: each lifting surface's location, rotation, symmetry, span,
      chords, sweep, dihedral and section thickness equal its geometry
      body (and the sized tail t/c, SR.vtTC); the rudder sits on the upper
      fin or the V-tail, nowhere else. Every lofted body (fuselage, sponson,
      nacelle, boom with stations) has one section per station, at the
      station's x, vertical offset (dz / length) and width.
      Every straight member (arm, hub, spacer, motor, pylon, gear leg) runs
      between the part's own two ends at its own section, every disc is at its
      rotor, a tilting rotor and its stack are in airplane mode, no surface
      is twisted, every section is the drawn one, every body is closed at its
      ends and runs straight between its stations, and a surface's totals are
      its panels' (CHG-027: the file had none of these). validation/
      vsp-open.mjs opens the same files in OpenVSP where it is installed.
   3. NOTES: every number equals the sizing result or the exported geom; a
      wingless layout says it has no wing; nothing is a fallback or a
      verdict; no "--" inside the comment (illegal in XML).
   4. WELL-FORMED: every tag closes in order.

   Twenty-eight source mutants, each must be caught.

   Run:  node validation/vsp-export.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry, RAVEN_CONTROLS } from "../src/engine/geometry.js";
import { ring } from "../src/engine/mesh.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".vsp-export-"));
let nB = 0;
async function loadExporter(mutate = []) {
  const entry = join(TMP, `e${nB}.mjs`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, `export { generateVSP3File } from ${JSON.stringify(join(ROOT, "src/export/vsp3.js").replace(/\\/g, "/"))};`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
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

/* ── reading the file ─────────────────────────────────────────────────── */
const EXPORTED = new Set(["fuselage", "sponson", "nacelle", "boom", "wing", "winglet", "vtail", "vfin", "htail", "rotor", "pusher"]);
const surfaceName = (b) => b.kind === "wing" ? "MainWing" : b.kind === "vtail" ? "VTail"
  : b.kind === "winglet" ? (b.side > 0 ? "WingletR" : "WingletL")
  : b.kind === "vfin" ? (/Vertical fin/.test(b.label || "") ? "VerticalFin" : "VentralFin")
  : b.kind === "htail" ? (b.allMoving ? "Stabilator" : "HorizontalTail") : null;

/** A wing geom's parameters: XForm/Sym values are the first occurrence,
    section values the LAST (the outboard section; the first is the root stub). */
function wingParms(xml, name) {
  const i = xml.indexOf(`<Name>${name}</Name>`);
  if (i < 0) return null;
  const seg = xml.slice(i, xml.indexOf("</XSecSurf>", i));
  const all = (k) => [...seg.matchAll(new RegExp(`<${k} Value="([^"]*)"`, "g"))].map((m) => +m[1]);
  const first = (k) => all(k)[0], last = (k) => all(k).at(-1);
  return {
    X: first("X_Location"), Y: first("Y_Location"), Z: first("Z_Location"), Xrot: first("X_Rotation"),
    sym: first("Sym_Planar_Flag"), span: last("Span"), cr: last("Root_Chord"), ct: last("Tip_Chord"),
    sweep: last("Sweep"), sweepLoc: last("Sweep_Location"), dihedral: last("Dihedral"),
    tc: last("ThickChord"), nCtrl: (seg.match(/<SubSurfaceInfo><Type>3<\/Type><\/SubSurfaceInfo>/g) || []).length,
  };
}

function wellFormed(xml) {
  const x = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?xml[^>]*\?>/, "");
  const stack = [];
  for (const m of x.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) return `</${m[2]}> closes the wrong element`;
  }
  return stack.length ? `${stack.length} unclosed, first <${stack[0]}>` : null;
}

function findings(xml, p, SR) {
  const out = [];
  if (typeof xml !== "string") return ["no file produced"];
  const G = aircraftGeometry(p, SR);
  const bodies = G.bodies.filter((b) => EXPORTED.has(b.kind));

  /* 1. inventory */
  const nGeoms = (xml.match(/<TypeName>/g) || []).length;
  if (nGeoms !== bodies.length) out.push(`${nGeoms} geoms in the file for ${bodies.length} exported bodies`);
  const surfaces = bodies.filter((b) => surfaceName(b));
  for (const name of new Set(surfaces.map(surfaceName))) {
    const want = surfaces.filter((b) => surfaceName(b) === name).length;
    const got = xml.split(`<Name>${name}</Name>`).length - 1;
    if (got !== want) out.push(`${name}: ${got} in the file, ${want} in the geometry`);
  }

  /* 2. surfaces against their bodies */
  const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const tailTC = SR.vtTC;
  for (const b of surfaces) {
    const name = surfaceName(b), w = wingParms(xml, name);
    if (!w) continue;
    const vertical = b.kind === "vfin";
    /* A WINGLET (CHG-137) is its own Wing geom on its tip, no planar symmetry, turned 90 - cant about x on the
       right and 90 + cant on the left, its sweep written in the panel's plane, atan(cos(cant) tan(side-view sweep)). */
    const D2R = Math.PI / 180;
    const want = b.kind === "winglet" ? {
      X: b.x, Y: b.y, Z: b.z, Xrot: 90 - b.side * b.cantDeg, sym: 0, span: b.span, cr: b.rootChord, ct: b.tipChord,
      sweep: Math.atan(Math.cos(b.cantDeg * D2R) * Math.tan(b.sweepDeg * D2R)) / D2R, sweepLoc: 0, dihedral: 0,
      tc: b.thickRatio, nCtrl: 0,
    } : {
      X: b.x, Y: 0, Z: b.z,
      Xrot: vertical ? (b.span >= 0 ? 90 : -90) : 0,
      sym: vertical ? 0 : 2,
      span: b.kind === "vtail" ? b.span : vertical ? Math.abs(b.span) : b.span / 2,
      cr: b.rootChord, ct: b.tipChord, sweep: b.sweepDeg ?? 0, sweepLoc: 0,
      dihedral: b.kind === "vtail" ? (b.dihedralDeg ?? 45) : (b.dihedralDeg ?? 0),
      ...(b.kind === "wing" ? {} : { tc: tailTC }),
      nCtrl: b.kind === "wing" ? w.nCtrl
        : (b.kind === "vtail" || name === "VerticalFin") ? RAVEN_CONTROLS.vtail.length : 0,
    };
    for (const [k, v] of Object.entries(want))
      if (!near(w[k], v)) out.push(`${name} ${k}: file ${w[k]} against ${v}`);
  }

  /* 2b. lofted bodies: every station, with its vertical offset. The 3-D view
     lofts the fuselage, sponsons, nacelles and any boom carrying stations
     through their stations, each raised by its dz (RAVEN's upswept tail). */
  const LOFT_NAME = { sponson: "Sponson", nacelle: "Nacelle", boom: "Boom" };
  for (const b of bodies.filter((o) => o.stations && o.kind !== "wing")) {
    const name = b.kind === "fuselage" ? "Fuselage" : (b.label || LOFT_NAME[b.kind]);
    const at = xml.split(`<Name>${name}</Name>`).length - 1;
    if (at !== 1) { out.push(`${name}: ${at} geoms of that name in the file`); continue; }
    const i = xml.indexOf(`<Name>${name}</Name>`);
    const seg = xml.slice(i, xml.indexOf("</XSecSurf>", i));
    const all = (k) => [...seg.matchAll(new RegExp(`<${k} Value="([^"]*)"`, "g"))].map((m) => +m[1]);
    const L = b.x1 - b.x0, xl = all("XLocPercent"), zl = all("ZLocPercent");
    if (xl.length !== b.stations.length) { out.push(`${name}: ${xl.length} sections in the file, ${b.stations.length} stations`); continue; }
    for (const [k, v] of [["X_Location", b.x0], ["Y_Location", b.y], ["Z_Location", b.z], ["Length", L]])
      if (!near(all(k)[0], v)) out.push(`${name} ${k}: file ${all(k)[0]} against ${v}`);
    b.stations.forEach((st, k) => {
      if (!near(xl[k], st.t)) out.push(`${name} section ${k} XLocPercent: file ${xl[k]} against ${st.t}`);
      if (!near(zl[k], (st.dz || 0) / L)) out.push(`${name} section ${k} ZLocPercent: file ${zl[k]} against dz/L ${(st.dz || 0) / L}`);
    });
    /* the section's own curve: every vertex of the drawn ring lies on it */
    const curves = seg.split("<GroupName>XSec</GroupName>").slice(1).map((q) => {
      const v = (k) => { const m = q.match(new RegExp(`<${k} Value="([^"]*)"`)); return m ? +m[1] : null; };
      return { type: +q.match(/<XSecCurve><Type>(\d+)<\/Type>/)?.[1], W: v("Ellipse_Width") ?? v("Super_Width"), H: v("Ellipse_Height") ?? v("Super_Height"),
        M: v("Super_M"), N: v("Super_N"), Mb: v("Super_M_bot"), Nb: v("Super_N_bot") };
    });
    b.stations.forEach((st, k) => {
      const c = curves[k];
      if (Math.max(st.w, st.h) <= 0.02) { if (c.type !== 0) out.push(`${name} section ${k}: type ${c.type} for a point`); return; }
      const M = c.type === 2 ? 2 : c.M, N = c.type === 2 ? 2 : c.N;
      const off = ring(0, 0, 0, st.w / 2, st.h / 2, 48, st.r || 0).map(([, y, z]) => Math.abs(Math.abs(y / (c.W / 2)) ** M + Math.abs(z / (c.H / 2)) ** N - 1));
      if (![2, 3].includes(c.type) || !(Math.max(...off) < 1e-6) || (c.type === 3 && (c.Mb !== M || c.Nb !== N)))
        out.push(`${name} section ${k}: type ${c.type}, ${c.W} x ${c.H}, exponents ${M}, ${N} is not the drawn section (${st.w.toFixed(3)} x ${st.h.toFixed(3)}, r ${st.r})`);
    });
  }

  /* 2c. straight members and discs: both ends, the section and the attitude.
     A tilting part is turned about its own hinge into airplane mode, as the
     3-D view turns it at tilt 0; here by the plane rotation written out. */
  const turned = (b, [x, y, z]) => (b.tilting && b.hinge ? [b.hinge.x - (z - b.hinge.z), y, b.hinge.z + (x - b.hinge.x)] : [x, y, z]);
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const of = (name) => {
    const i = xml.indexOf(`<Name>${name}</Name>`), j = xml.indexOf("</Geom>\n    <Geom>", i);
    const seg = xml.slice(i, j < 0 ? undefined : j);
    const v = (k) => { const m = seg.match(new RegExp(`<${k} Value="([^"]*)"`)); return m ? +m[1] : NaN; };
    /* the geom's own text, to the next geom (vsp-geoms.js splits the file the same way) */
    const k2 = i < 0 ? -1 : xml.slice(i).search(/<Geom>\s*(?=<ParmContainer>|<CustomGeom>)/), own = i < 0 ? "" : xml.slice(i, k2 < 0 ? undefined : i + k2);
    const all = (k) => [...own.matchAll(new RegExp(`<${k} Value="([^"]*)"`, "g"))].map((x) => +x[1]);
    return i < 0 ? null : { at: [v("X_Location"), v("Y_Location"), v("Z_Location")], ry: v("Y_Rotation"), rz: v("Z_Rotation"), rx: v("X_Rotation"),
      L: v("Length"), W: v("Ellipse_Width"), H: v("Ellipse_Height"), D: v("Diameter"), sym: v("Sym_Planar_Flag"),
      Wend: all("Ellipse_Width").at(-1), Hend: all("Ellipse_Height").at(-1) };
  };
  for (const b of bodies.filter((o) => o.kind === "boom" && !o.stations)) {
    /* A skid cross tube spans the centreline (CHG-138): the file holds its
       half from y = 0, mirrored in XZ, as it holds the wing. */
    const half = (b.skidPart || b.ringMember) && Math.abs((b.y0 ?? b.y) + b.y) < 1e-9 && Math.abs(b.y) > 1e-6;
    /* A ring tube (CHG-139) is written from its forward end, the smaller x
       (on a tie the end nearer the centreline), so that its image in y = 0
       is a tube of the file; the drawn tube runs hub k to hub k + 1. */
    const back = b.ringMember && !half && (b.x1 < b.x0 - 1e-9 || (Math.abs(b.x1 - b.x0) <= 1e-9 && Math.abs(b.y) < Math.abs(b.y0 ?? b.y)));
    let a = half ? [b.x0, 0, b.z0 ?? b.z] : turned(b, [b.x0, b.y0 ?? b.y, b.z0 ?? b.z]),
      e = half ? [b.x1, Math.abs(b.y), b.z] : turned(b, [b.x1, b.y, b.z]);
    if (back) [a, e] = [e, a];
    const m = of(b.label);
    if (!m) { out.push(`${b.label}: not in the file`); continue; }
    if (half && m.sym !== 2) out.push(`${b.label}: a half tube the file does not mirror (Sym_Planar_Flag ${m.sym})`);
    const y = (m.ry * Math.PI) / 180, z = (m.rz * Math.PI) / 180;
    const tip = m.at.map((c, k) => c + m.L * [Math.cos(z) * Math.cos(y), Math.sin(z), -Math.cos(z) * Math.sin(y)][k]);
    if (gap(m.at, a) > 1e-9) out.push(`${b.label}: starts ${gap(m.at, a).toFixed(3)} m from the part's first end`);
    if (gap(tip, e) > 1e-9) out.push(`${b.label}: ends ${gap(tip, e).toFixed(3)} m from the part's second end`);
    /* A member square to the flight direction with a chord is drawn with the
       chord streamwise. Which of the file's two section axes is streamwise
       follows from its own turns (z, then y): width along (-sin z cos y,
       cos z, sin z sin y), height along (sin y, 0, cos y). A gear leg, turned
       about y, has its height streamwise; the side-by-side's cross-bar
       (CHG-072), turned about z only, its width. */
    const dx = Math.abs(e[0] - a[0]) / gap(a, e), wx = Math.abs(Math.sin(z) * Math.cos(y)), hx = Math.abs(Math.sin(y));
    const want = b.chord && dx < 1e-9 ? [wx > 0.5 ? b.chord : 2 * b.radius, hx > 0.5 ? b.chord : 2 * b.radius] : [2 * b.radius, 2 * b.radius];
    /* A tapered member (CHG-139, a pod's cone) starts at its radiusStart. */
    const k0 = Number(b.radiusStart) > 0 ? Number(b.radiusStart) / b.radius : 1;
    if (!near(m.W, k0 * want[0]) || !near(m.H, k0 * want[1])) out.push(`${b.label}: section ${m.W.toFixed(3)} x ${m.H.toFixed(3)} m against ${want.map((v) => (k0 * v).toFixed(3)).join(" x ")}`);
    if (!near(m.Wend, want[0]) || !near(m.Hend, want[1])) out.push(`${b.label}: end section ${m.Wend.toFixed(3)} x ${m.Hend.toFixed(3)} m against ${want.map((v) => v.toFixed(3)).join(" x ")}`);
  }
  for (const b of bodies.filter((o) => o.kind === "rotor" || o.kind === "pusher")) {
    const m = of(b.kind === "pusher" ? "CruisePusher" : b.label), at = turned(b, [b.x, b.y, b.z]);
    if (!m) { out.push(`${b.label}: not in the file`); continue; }
    if (gap(m.at, at) > 1e-9) out.push(`${b.label}: the disc is ${gap(m.at, at).toFixed(3)} m from the rotor`);
    if (m.ry !== (b.kind === "pusher" || b.tilting ? 0 : 90) || m.rx !== 0 || m.rz !== 0) out.push(`${b.label}: the disc is turned ${m.rx}, ${m.ry}, ${m.rz}`);
    if (!near(m.D, 2 * b.radius)) out.push(`${b.label}: diameter ${m.D} against ${2 * b.radius}`);
  }
  /* 2e. every lofted body is closed at both ends and its skin runs straight
     from station to station, as the 3-D view draws it: no angle, strength,
     slew or curvature is set at a section. */
  for (const q of xml.split(/<Geom>\s*(?=<ParmContainer>|<CustomGeom>)/).slice(1).filter((s) => /<TypeName>Fuselage</.test(s))) {
    const name = q.match(/<Name>([^<]*)</)[1], v = (k) => +(q.match(new RegExp(`<${k} Value="([^"]*)"`))?.[1] ?? NaN);
    if (v("CapUMinOption") !== 1 || v("CapUMaxOption") !== 1) { out.push(`${name}: open at an end`); break; }
    const set = q.match(/<(?:Top|Bottom|Left|Right)[LR](?:Angle|Slew|Strength|Curve)Set Value="([^"]*)"/g) || [];
    if (set.length < 32 * 2 || set.some((s) => +s.match(/"([^"]*)"/)[1] !== 0)) { out.push(`${name}: the skin is given an angle at a section`); break; }
  }
  /* 2f. a surface's totals are its own panels', or OpenVSP rescales it to them */
  for (const b of surfaces) {
    const name = surfaceName(b), i = xml.indexOf(`<Name>${name}</Name>`), w = wingParms(xml, name);
    if (i < 0 || !w) continue;
    const v = (k) => +(xml.slice(i).match(new RegExp(`<${k} Value="([^"]*)"`))?.[1] ?? NaN), n = w.sym === 2 ? 2 : 1;
    for (const [k, want] of [["TotalSpan", n * w.span], ["TotalProjectedSpan", n * w.span * Math.cos((w.dihedral * Math.PI) / 180)],
      ["TotalArea", (n * w.span * (w.cr + w.ct)) / 2], ["TotalChord", (w.cr + w.ct) / 2]])
      if (!near(v(k), want)) out.push(`${name}: ${k} ${v(k)} against the panels' ${want}`);
  }
  /* 2d. nothing in the geometry or the sizing is twisted */
  for (const m of xml.matchAll(/<Twist Value="([^"]*)"/g)) if (+m[1] !== 0) { out.push(`a surface is written with ${+m[1]} deg of twist`); break; }

  /* 3. the notes comment */
  const notes = (xml.match(/<!--([\s\S]*?)-->/g) || []).at(-1) || "";
  const body = notes.slice(4, -3);
  if (!notes) out.push("no notes comment");
  if (body.includes("--")) out.push('the notes contain "--", which XML forbids inside a comment');
  for (const bad of ["Trail1", "Wright State", "CHECK REQUIRED", "Boom:", "clearance", "NaN", "undefined", "null"])
    if (body.includes(bad)) out.push(`the notes contain "${bad}"`);
  const hasWing = bodies.some((b) => b.kind === "wing");
  if (hasWing) {
    for (const [lab, v] of [["Sref", SR.Swing], ["bref", SR.bWing], ["cref (MAC)", SR.MAC]])
      if (!body.includes(`${lab} ${v.toFixed(3)} `)) out.push(`notes ${lab} is not the sizing's ${v.toFixed(3)}`);
    const mw = wingParms(xml, "MainWing");
    if (mw && Math.abs(2 * mw.span - SR.bWing) > 1e-9) out.push(`notes bref ${SR.bWing} is not the exported span ${2 * mw.span}`);
  } else {
    if (!/No wing/.test(body)) out.push("a wingless layout's notes do not say it has no wing");
    for (const w of ["Sref", "bref", "cref", "MainWing", "VTail", "Stabilator"])
      if (body.includes(w)) out.push(`a wingless layout's notes mention ${w}`);
  }
  if (!body.includes(`Xcg ${SR.xCGtotal.toFixed(3)} m`)) out.push(`notes Xcg is not the sizing's ${SR.xCGtotal.toFixed(3)}`);
  if (!body.includes(`MTOW ${SR.MTOW.toFixed(1)} kg`)) out.push(`notes MTOW is not the sizing's ${SR.MTOW.toFixed(1)}`);
  for (const b of surfaces) {
    const name = surfaceName(b), w = wingParms(xml, name);
    const line = body.split("\n").find((l) => l.trim().startsWith(`${name}:`));
    if (!line) { out.push(`notes have no line for ${name}`); continue; }
    if (w && !line.includes(`LE sweep ${w.sweep.toFixed(2)} deg`)) out.push(`notes ${name} sweep is not the exported ${w.sweep.toFixed(2)}`);
    if (b.kind === "wing") {
      /* the sizing's section; a substitute for it must say that it is one */
      const own = /^NACA (6[3-7]A?(\(\d\))?-\d{3}|\d{4,5})$/.test(SR.selAF.name);
      if (!line.includes(`section ${SR.selAF.name}.`)) out.push(`notes MainWing do not name the sizing's section ${SR.selAF.name}`);
      if (own === /EQUIVALENT SECTION/.test(line)) out.push(`notes MainWing: ${SR.selAF.name} is ${own ? "in the file itself, and the note calls it an equivalent" : "not a section OpenVSP can build, and the note does not say that the file holds an equivalent"}`);
    }
    if (w && b.kind !== "wing" && !line.includes(`t/c ${w.tc.toFixed(3)}`)) out.push(`notes ${name} t/c is not the exported ${w.tc.toFixed(3)}`);
  }
  const wheels = G.bodies.filter((b) => b.kind === "wheel").length;
  if (wheels && !body.includes(`Not exported: the ${wheels} landing gear wheels`)) out.push(`the notes do not say that the ${wheels} wheels are not in the file`);
  const nDisk = (xml.match(/<TypeName>Disk<\/TypeName>/g) || []).length;
  const mr = body.match(/Rotors: (\d+) Disk geoms/);
  if (nDisk && (!mr || +mr[1] !== nDisk)) out.push(`notes rotor count ${mr?.[1]} against ${nDisk} Disk geoms`);

  /* 4. well-formed */
  const wf = wellFormed(xml);
  if (wf) out.push(`XML: ${wf}`);
  return out;
}

/* ── cases ────────────────────────────────────────────────────────────── */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
const CASES = [
  ["default (hybrid)", { ...DEFAULT_PARAMS }],
  /* the hybrid's other tail, NASA RAVEN's fin and all-moving stabilator,
     no layout's default since CHG-136 */
  ["fin and stabilator", { ...DEFAULT_PARAMS, tailType: "conventional" }],
  ["payload 600 kg", { ...DEFAULT_PARAMS, payload: 600 }],
  /* RAVEN v01_003's ventral-to-fin area ratio, on the fin and stabilator */
  ["with a ventral fin", { ...DEFAULT_PARAMS, tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }],
  /* a section OpenVSP has no parametric form for */
  ["a wing with an own section", { ...DEFAULT_PARAMS, customAirfoil: { name: "Own section 15", tc: 0.15, CLmax: 1.7, CLd: 0.55, CDmin: 0.0036, CM: -0.05 } }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, SR0)]),
  /* every rotor of these layouts tilts, or the rotor stack has a linkage */
  ["tiltrotor, none stopped", { ...appSwitch("tiltrotor", SR0), nRotorsStopped: 0 }],
].map(([name, p]) => ({ name, p, SR: runSizing(engineInputs(p)) }));

const ventral = CASES.find((c) => c.name === "with a ventral fin");
check(aircraftGeometry(ventral.p, ventral.SR).bodies.some((b) => b.kind === "vfin" && b.span < 0),
  "the ventral case really carries a ventral fin", `ventral area ${ventral.SR.ventralArea} m^2`);

check(CASES.find((c) => c.name === "a wing with an own section").SR.selAF.name === "Own section 15", "the case with an own section is sized on it");

const runAll = (gen) => CASES.map((c) => [c.name, findings(gen(c.p, c.SR), c.p, c.SR)]);

console.log("\nTHE FILE AGAINST THE GEOMETRY AND THE SIZING");
const gen0 = await loadExporter();
for (const [n, f] of runAll(gen0)) check(!f.length, n, f.slice(0, 4).join("; ") || "inventory, surfaces, notes and structure agree");

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "the conventional tail dropped (the old exporter)", m: [
    { from: 'else if (b.kind === "vfin") {', to: "else if (false) {" },
    { from: 'else if (b.kind === "htail")', to: "else if (false)" }] },
  { name: "the V-tail written unswept (the old Sweep 0)", m: [
    { from: "b.rootChord, b.tipChord, b.span, b.sweepDeg ?? 0, b.dihedralDeg ?? 45, 0,", to: "b.rootChord, b.tipChord, b.span, 0, b.dihedralDeg ?? 45, 0," }] },
  { name: "the tails written at the wing's t/c (the old section)", m: [
    { from: "const tailSec = (b) => SYM_SEC(tailTC > 0 ? tailTC : b.thickRatio);", to: "const tailSec = (b) => SYM_SEC(Number(p.tc));" }] },
  { name: "the ventral fin stood up instead of hung", m: [
    { from: "b.x, b.z, up ? 90 : -90,", to: "b.x, b.z, 90," }] },
  { name: "a wing reference printed for a wingless layout (F-R27)", m: [
    { from: "if (wing && num(SR.Swing) && num(SR.bWing) && num(SR.MAC))", to: "if (true)" }] },
  { name: "Xcg from the empty-weight CG", m: [
    { from: "Xcg ${f(SR.xCGtotal, 3)}", to: "Xcg ${f(SR.xCGempty, 3)}" }] },
  { name: "the rudder put on the ventral fin as well", m: [
    { from: "upper ? RAVEN_CONTROLS.vtail", to: "true ? RAVEN_CONTROLS.vtail" }] },
  { name: "the section offsets dropped (the old straight fuselage)", m: [
    { from: "${V('ZLocPercent',st.zp || 0)}", to: "${V('ZLocPercent',0)}" }] },
  { name: "a lofted boom written as a straight tube (the old arm)", m: [
    { from: 'else if (b.kind === "boom" && b.stations)', to: "else if (false)" }] },
  { name: "a member's plan angle given to Y_Rotation (the old arms)", m: [
    { from: "const zr = Math.asin(Math.max(-1, Math.min(1, d[1] / len))), yr = Math.atan2(-d[2], d[0]);", to: "const zr = 0, yr = Math.atan2(d[1], d[0]);" }] },
  { name: "a vertical part written as a 0.5 m pipe (the old hubs)", m: [
    { from: "const d = e.map((v, i) => v - a[i]), len = Math.hypot(...d);", to: "const d = e.map((v, i) => (i === 2 ? 0 : v - a[i])), len = Math.hypot(...d) || 0.5;" }] },
  { name: "the old section of 1.4 radii", m: [
    { from: "W: 2 * semi(Math.sin(zr) * Math.cos(yr)), H: 2 * semi(Math.sin(yr)) };", to: "W: 1.4 * R2, H: 1.4 * R2 };" }] },
  { name: "a leg's chord across the flight direction", m: [
    { from: "W: 2 * semi(Math.sin(zr) * Math.cos(yr)), H: 2 * semi(Math.sin(yr)) };", to: "W: 2 * semi(Math.sin(yr)), H: 2 * semi(Math.sin(zr) * Math.cos(yr)) };" }] },
  { name: "a member that starts at its second end's height", m: [
    { from: "const a = inCruise(b, [b.x0, b.y0 ?? b.y, b.z0 ?? b.z])", to: "const a = inCruise(b, [b.x0, b.y0 ?? b.y, b.z])" }] },
  { name: "a tilting disc at its hover hub (the old disc)", m: [
    { from: "b.tilting?216:70, ...inCruise(b, [b.x, b.y, b.z]), b.tilting?0:90,", to: "b.tilting?216:70, b.x, b.y, b.z, b.tilting?0:90," }] },
  { name: "a tilting stack left in hover attitude", m: [
    { from: "const a = inCruise(b, [b.x0, b.y0 ?? b.y, b.z0 ?? b.z]), e = inCruise(b, [b.x1, b.y, b.z]);", to: "const a = [b.x0, b.y0 ?? b.y, b.z0 ?? b.z], e = [b.x1, b.y, b.z];" }] },
  { name: "tilted the wrong way", m: [
    { from: "const CRUISE = 90; ", to: "const CRUISE = -90; " }] },
  { name: "every section an ellipse (the old sections)", m: [{ from: "n: sectionExponent(st.r),", to: "n: 2," }] },
  { name: "a thin section closed to a point (the old nacelle end)", m: [{ from: "ell: Math.max(st.w, st.h) > 0.02", to: "ell: st.w > 0.02 && st.h > 0.02" }] },
  { name: "open ends (the old bodies)", m: [{ from: "${V('CapUMaxOption',1)}${V('CapUMinOption',1)}", to: "" }] },
  { name: "an angle set at every section (the old skin)", m: [{ from: "${V(`${s}L${k}Set`,0)}", to: "${V(`${s}L${k}Set`,1)}" }] },
  { name: "one panel's area as the total (the old V-tail)", m: [{ from: "totArea = totSpan * totChord;", to: "totArea = halfSpan * totChord;" }] },
  { name: "the projected span not foreshortened (the old V-tail)", m: [{ from: "totSpan * Math.cos(dihed * Math.PI / 180)", to: "totSpan" }] },
  { name: "the sized section named over an equivalent one (N-83)", m: [{ from: "wingSec?.exact === false", to: "false" }] },
  { name: "the wheels left out without a word", m: [{ from: "if (wheels) lines.push(", to: "if (false) lines.push(" }] },
  /* CHG-138 */
  { name: "a skid cross tube written from one end, unpaired", m: [{ from: "else if (b.kind === \"boom\" && b.skidPart && Math.abs((b.y0 ?? b.y) + b.y) < 1e-9 && Math.abs(b.y) > 1e-6) {", to: "else if (false) {" }] },
  { name: "the half cross tube without its mirror", m: [{ from: "...m.a, m.yRot, m.len, 2,", to: "...m.a, m.yRot, m.len, 0," }] },
  { name: "the wing written with the old 1.5 deg of washout", m: [
    { from: "b.rootChord, b.tipChord, b.span/2, b.sweepDeg||0, 0, 0,", to: "b.rootChord, b.tipChord, b.span/2, b.sweepDeg||0, 0, -1.5," }] },
];
for (const mu of MUTANTS) {
  let caught, why;
  try {
    const res = runAll(await loadExporter(mu.m)).filter(([, f]) => f.length);
    caught = res.length > 0; why = caught ? `${res[0][0]}: ${res[0][1][0]}` : "nothing failed";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("OPENVSP EXPORT GATE FAILED"); process.exit(1); }
console.log("OPENVSP EXPORT GATE PASSED");
