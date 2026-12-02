/* =====================================================================
   OPENVSP EXPORT GATE (audit F-R27 and N-36, CHG-019)
   =====================================================================
   The .vsp3 file is meant to be the aircraft the 3-D view shows and the
   sizing analysed. Before CHG-019 it was not:

   - the hybrid layout (the app's default) carries a vertical fin and an
     all-moving stabilator, and the exporter had no branch for either, so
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
   3. NOTES: every number equals the sizing result or the exported geom; a
      wingless layout says it has no wing; nothing is a fallback or a
      verdict; no "--" inside the comment (illegal in XML).
   4. WELL-FORMED: every tag closes in order.

   Nine source mutants, each must be caught.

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
const EXPORTED = new Set(["fuselage", "sponson", "nacelle", "boom", "wing", "vtail", "vfin", "htail", "rotor", "pusher"]);
const surfaceName = (b) => b.kind === "wing" ? "MainWing" : b.kind === "vtail" ? "VTail"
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
    const want = {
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
    const ell = b.stations.filter((st) => st.w > 0.02 && st.h > 0.02), wW = all("Ellipse_Width");
    if (wW.length !== ell.length || ell.some((st, k) => !near(wW[k], st.w)))
      out.push(`${name}: section widths ${wW.map((v) => v.toFixed(3)).join(",")} against ${ell.map((st) => st.w.toFixed(3)).join(",")}`);
  }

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
    if (w && b.kind !== "wing" && !line.includes(`t/c ${w.tc.toFixed(3)}`)) out.push(`notes ${name} t/c is not the exported ${w.tc.toFixed(3)}`);
  }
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
  ["payload 600 kg", { ...DEFAULT_PARAMS, payload: 600 }],
  /* RAVEN v01_003's ventral-to-fin area ratio (engine.js:2037) */
  ["with a ventral fin", { ...DEFAULT_PARAMS, ventralOverFin: 0.2533 / 0.8392 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, SR0)]),
].map(([name, p]) => ({ name, p, SR: runSizing(engineInputs(p)) }));

const ventral = CASES.find((c) => c.name === "with a ventral fin");
check(aircraftGeometry(ventral.p, ventral.SR).bodies.some((b) => b.kind === "vfin" && b.span < 0),
  "the ventral case really carries a ventral fin", `ventral area ${ventral.SR.ventralArea} m^2`);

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
