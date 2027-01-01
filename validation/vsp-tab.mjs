/* =====================================================================
   OPENVSP TAB GATE (audit N-69 and N-76, CHG-027)
   =====================================================================
   The OpenVSP tab described the download from formulas of its own, and the
   checklist under it judged an aircraft it made up where a value was missing:

   - a V-tail, its dihedral and its station on layouts that have a fin and a
     stabilator; rotor stations the geometry does not use; CG and neutral
     point markers, a mass model, "PROP_GEOM" rotors and a parent-child tree
     that are not in the file; metres under a heading in feet;
   - "Set in VSP3 generator" beside a symmetry check that was the word `true`;
   - two clearance checks that searched geometry.js's collision list for
     entries it never holds, so neither could fail, while the cruise
     pusher's disc cuts the drawn V-tail on two layouts;
   - passes on the wing of an aircraft that has none.

   The tab now reads the file it downloads. This gate reads the same file
   with its own XML reader, and measures the same bodies its own way:

   1. CLEARANCE: the distance from a point to a disc has known answers; every
      disc position is the one the 3-D view draws, at every tilt; the gap to
      the fuselage is the smallest over the view's own faces, and the gap to
      the tail the smallest over the panels in the file.
   2. CHECKLIST: which rows apply and which fail, per layout; every row turns
      red on a file, a body list or a result doctored in that one respect.
   3. TAB: every placement, card, note, step, file name and checklist row it
      prints, in SI and in feet, against the file and the sizing.

   Twenty-four source mutants, each must be caught.

   Run:  node validation/vsp-tab.mjs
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
import { switchLayout } from "../src/lib/layout-switch.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { buildMesh, PALETTE } from "../src/engine/mesh.js";
import { makeUnits } from "../src/lib/display-units.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".vsp-tab-"));
let nB = 0;
/* what each section needs: the tab brings the whole app with it, so only its own mutants build it */
const PARTS = { clearance: ["lib/disc-clearance.js"], checklist: ["export/vsp-geoms.js", "lib/cfd-checks.js"],
  tab: ["tabs/OpenVSPTab.jsx", "export/vsp3.js", "export/vsp-geoms.js", "lib/disc-clearance.js", "lib/cfd-checks.js"] };
async function load(mutate = [], section = "tab") {
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  const src = (p) => JSON.stringify(join(ROOT, "src", p).replace(/\\/g, "/"));
  writeFileSync(entry, PARTS[section].map((p) => `export * from ${src(p)};`).join(""));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, jsx: "automatic", logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")], external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three"],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /src[\\/].*\.jsx?$/ }, (a) => {
        const f = a.path.replace(/\\/g, "/"), ms = mutate.filter((m) => f.endsWith(m.file));
        if (!ms.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of ms) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern not found once in ${m.file}: ${m.from}`);
          s = s.replace(m.from, () => m.to); used.add(m);
        }
        return { contents: s, loader: f.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== mutate.length) throw new Error("a mutated file is not in the bundle");
  return import(pathToFileURL(outfile).href);
}

/* ── the gate's own reading of a .vsp3: a small XML tree ──────────────── */
function tree(xml) {
  const root = { tag: "", kids: [], text: "" }, st = [root];
  for (const m of xml.replace(/<!--[\s\S]*?-->|<\?[^>]*\?>/g, "").matchAll(/<(\/?)([\w.:-]+)([^>]*?)(\/?)>([^<]*)/g)) {
    if (m[1]) { st.pop(); st.at(-1).text += m[5]; continue; }
    const n = { tag: m[2], value: /Value="([^"]*)"/.exec(m[3])?.[1], kids: [], text: m[4] ? "" : m[5] };
    st.at(-1).kids.push(n);
    if (!m[4]) st.push(n); else st.at(-1).text += m[5];
  }
  return root;
}
const kid = (n, ...path) => path.reduce((a, t) => a?.kids.find((k) => k.tag === t), n);
const deep = (n, t, out = []) => { for (const k of n.kids) { if (k.tag === t) out.push(k); deep(k, t, out); } return out; };
function readFile(xml) {
  return kid(tree(xml), "Vsp_Geometry", "Vehicle").kids.filter((n) => n.tag === "Geom").map((n) => {
    const pc = kid(n, "ParmContainer"), xf = kid(pc, "XForm"), v = (k) => Number(kid(xf, k).value);
    const all = (k) => deep(n, k).map((d) => Number(d.value));
    return {
      name: kid(pc, "Name").text.trim(), type: kid(n, "GeomBase", "TypeName").text.trim(), parent: kid(n, "GeomBase", "ParentID").text.trim(),
      x: v("X_Location"), y: v("Y_Location"), z: v("Z_Location"), rx: v("X_Rotation"), ry: v("Y_Rotation"), rz: v("Z_Rotation"),
      sym: Number(kid(pc, "Sym", "Sym_Planar_Flag").value), all,
    };
  });
}
const STACK = / (hub|spacer|motor)$/;

/* ── cases ────────────────────────────────────────────────────────────── */
function appSwitch(key, SR0) {
  /* THE APP'S SWITCH ITSELF (CHG-140, N-232): App.jsx's layout <select>
     calls src/lib/layout-switch.js, and so does this replay. The copy that
     stood here solved the rotor before applying the layout's defaults and
     without the reserve, as the app did, and so pinned both faults. */
  return switchLayout(DEFAULT_PARAMS, key, runSizing, { seedMTOW: SR0.MTOW || DEFAULT_PARAMS.payload * 8 }).next;
}
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
const CASES = [
  ["default", { ...DEFAULT_PARAMS }],
  /* the hybrid's other tail, NASA RAVEN's fin and all-moving stabilator,
     no layout's default since CHG-136 */
  ["fin and stabilator", { ...DEFAULT_PARAMS, tailType: "conventional" }],
  ["with a ventral fin", { ...DEFAULT_PARAMS, tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }],
  ...Object.keys(CFG.CONFIGURATIONS).map((k) => [k, appSwitch(k, SR0)]),
  ["tiltrotor, two stopped", { ...appSwitch("tiltrotor", SR0), nRotorsStopped: 2 }],
].map(([name, p]) => { const SR = runSizing(engineInputs(p)); return { name, p, SR, bodies: aircraftGeometry(p, SR).bodies }; });
const C = (name) => CASES.find((c) => c.name === name);
/* the default design on each stability augmentation, with the band the engine reports for it (CHG-040) */
const AUG = ["none", "sas", "fbw"].map((k) => {
  const p = { ...DEFAULT_PARAMS, stabAugmentation: k }, SR = runSizing(engineInputs(p)), pc = (v) => `${+(v * 100).toFixed(1)}`.replace(/^-/, "−");
  return { name: `default, ${k}`, p, SR, bodies: aircraftGeometry(p, SR).bodies, band: `${pc(SR.smMin)} to ${pc(SR.smMax)} %` };
});
const SI = makeUnits(false), FT = makeUnits(true);

/* ── 1. clearance ─────────────────────────────────────────────────────── */
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.sqrt(dot(a, a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/* nearest point of the disc: the foot in its plane, pulled in to its rim */
function nearestOnDisc([x, y, z], { c, n, R }) {
  const px = x - c[0], py = y - c[1], pz = z - c[2], a = px * n[0] + py * n[1] + pz * n[2];
  const vx = px - a * n[0], vy = py - a * n[1], vz = pz - a * n[2], r = Math.sqrt(vx * vx + vy * vy + vz * vz), k = r > R ? R / r : 1;
  const ex = px - k * vx, ey = py - k * vy, ez = pz - k * vz;
  return Math.sqrt(ex * ex + ey * ey + ez * ez);
}
const through = (p, q, { c, n, R }) => {
  const a = (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2], b = (q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1] + (q[2] - c[2]) * n[2];
  if (a * b >= 0) return false;
  const u = a / (a - b);
  return (p[0] + u * (q[0] - p[0]) - c[0]) ** 2 + (p[1] + u * (q[1] - p[1]) - c[1]) ** 2 + (p[2] + u * (q[2] - p[2]) - c[2]) ** 2 < R * R;
};
/* a face sampled on an n by n grid: rows of points, for distances and edges */
const patch = ([A, B, Cc, D], n) => Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => {
  const u = i / n, w = j / n;
  return [0, 1, 2].map((k) => (1 - u) * ((1 - w) * A[k] + w * B[k]) + u * ((1 - w) * D[k] + w * Cc[k]));
}));
function against(patches, discs) {
  let gap = Infinity, d0 = null;
  const by = new Set();
  for (const d of discs) for (const g of patches) for (let i = 0; i < g.length; i++) for (let j = 0; j < g[i].length; j++) {
    const v = nearestOnDisc(g[i][j], d);
    if (v < gap) { gap = v; d0 = d; }
    if (!by.has(d.label) && ((g[i + 1] && through(g[i][j], g[i + 1][j], d)) || (g[i][j + 1] && through(g[i][j], g[i][j + 1], d)))) by.add(d.label);
  }
  return { gap: by.size ? 0 : gap, cut: by.size > 0, by, d: d0 };
}
/* the disc the 3-D view draws for a rotor at a tilt: its outer ring */
function drawnDisc(b, deg) {
  const ring = buildMesh({ bodies: [b] }, PALETTE, { nacelleTiltDeg: 90 - deg }).filter((f) => f.thin).map((f) => f.v[3]);
  const c = [0, 1, 2].map((k) => ring.reduce((a, p) => a + p[k], 0) / ring.length);
  const n = cross(sub(ring[0], c), sub(ring[10], c)), L = len(n);
  return { c, n: n.map((v) => v / L), R: len(sub(ring[0], c)), label: b.label };
}
const TILTS = [0, 15, 30, 45, 60, 75, 90];
function drawnDiscs(bodies) {
  const out = [];
  for (const b of bodies) {
    if (b.kind === "pusher") out.push({ c: [b.x, b.y, b.z], n: [1, 0, 0], R: b.radius, label: b.label, deg: 0 });
    if (b.kind === "rotor") for (const deg of b.tilting && b.hinge ? TILTS : [0]) out.push({ ...drawnDisc(b, deg), deg });
  }
  return out;
}
const reference = new Map();
function measured(c) {
  if (reference.has(c)) return reference.get(c);
  const discs = drawnDiscs(c.bodies), fus = c.bodies.find((b) => b.kind === "fuselage");
  const body = buildMesh({ bodies: [fus] }, PALETTE, { seg: 64 }).filter((f) => f.v.length === 4).map((f) => patch(f.v, 8));
  /* the tail as the exported file has it: flat panels through the chord lines */
  /* the winglets (CHG-137) are the wing's, not a tail surface */
  const tails = readFile(c.xml).filter((g) => g.type === "Wing" && g.name !== "MainWing" && !/^Winglet[RL]$/.test(g.name)).map((g) => {
    const last = (k) => g.all(k).at(-1), span = last("Span"), cr = last("Root_Chord"), ct = last("Tip_Chord");
    const sweep = Math.tan((last("Sweep") * Math.PI) / 180), dih = ((last("Dihedral") + g.rx) * Math.PI) / 180;
    const sides = g.sym === 2 ? [1, -1] : [1];
    return { name: g.name, t: last("ThickChord") * cr, panels: sides.map((s) => {
      const tip = [g.x + span * sweep, g.y + s * span * Math.cos(dih), g.z + span * Math.sin(dih)], root = [g.x, g.y, g.z];
      return patch([root, [root[0] + cr, root[1], root[2]], [tip[0] + ct, tip[1], tip[2]], tip], 40);
    }) };
  });
  const r = { discs, body: against(body, discs), tails: tails.map((t) => ({ ...against(t.panels, discs), name: t.name, t: t.t })) };
  reference.set(c, r);
  return r;
}
const SURFACE = { VTail: "V-tail", VerticalFin: "Vertical fin", VentralFin: "Ventral fin" };
function clearanceFindings(M, cases = CASES) {
  const out = [], z = { c: [0, 0, 0], n: [0, 0, 1], R: 1 }, xd = { c: [1, 2, 3], n: [1, 0, 0], R: 2 };
  for (const [p, d, want] of [[[0, 0, 2], z, 2], [[0.5, 0, -0.3], z, 0.3], [[2, 0, 0], z, 1], [[4, 0, 4], z, 5], [[0, 1, 0], z, 0],
    [[1.25, 2, 3], xd, 0.25], [[1, 5, 3], xd, 1], [[4, 2, 9], xd, 5]])
    if (Math.abs(M.pointToDisc(p, d) - want) > 1e-12) out.push(`(${p}) is ${M.pointToDisc(p, d).toFixed(3)} from the disc, not ${want}`);
  for (const c of cases) {
    const ref = measured(c), poses = M.discPoses(c.bodies);
    if (poses.length !== ref.discs.length) { out.push(`${c.name}: ${poses.length} disc positions, ${ref.discs.length} drawn`); continue; }
    ref.discs.forEach((d, i) => {
      const q = poses[i], off = Math.max(len(sub(q.c, d.c)), Math.abs(q.R - d.R), 1 - Math.abs(dot(q.n, d.n)));
      if (off > 1e-6 || q.label !== d.label) out.push(`${c.name}: ${q.label} (${q.pose}) is ${off.toFixed(3)} from the drawn ${d.label} at ${d.deg} deg`);
    });
    const f = M.fuselageGap(c.bodies);
    if (f.cut !== ref.body.cut || Math.abs(f.gap - ref.body.gap) > 0.02) out.push(`${c.name}: fuselage gap ${f.gap.toFixed(3)} (cut ${f.cut}) against ${ref.body.gap.toFixed(3)} (cut ${ref.body.cut}) on the drawn faces`);
    const t = M.tailGap(c.bodies);
    if (!t !== !ref.tails.length) { out.push(`${c.name}: tail gap ${t ? "given" : "missing"} with ${ref.tails.length} tail surfaces`); continue; }
    if (!t) continue;
    const near = ref.tails.reduce((a, b) => (b.gap < a.gap ? b : a));
    /* the surface reaches at most half its thickness off its chord plane */
    if (near.cut && !t.cut) out.push(`${c.name}: ${near.d.label} cuts the ${near.name}'s chord plane and no cut is found`);
    if (!near.cut && t.cut && near.gap > near.t / 2) out.push(`${c.name}: a cut is found ${near.gap.toFixed(3)} m from the nearest tail plane`);
    if (!near.cut && !t.cut && (t.gap > near.gap + 0.01 || t.gap < near.gap - near.t / 2 - 0.01)) out.push(`${c.name}: tail gap ${t.gap.toFixed(3)} against ${near.gap.toFixed(3)} to the ${near.name}'s chord plane`);
    if (near.cut && !near.by.has(t.label)) out.push(`${c.name}: ${t.label} named, ${[...near.by]} cuts the ${near.name}`);
    if (near.cut && SURFACE[near.name] !== t.surface) out.push(`${c.name}: "${t.surface}" named, the ${near.name} is cut`);
  }
  return out;
}

/* ── 2. checklist ─────────────────────────────────────────────────────── */
/* a parm of one geom, every occurrence */
function setParm(xml, name, parm, value) {
  const i = xml.indexOf(`<Name>${name}</Name>`), j = xml.indexOf("</ParentID>", i);
  const end = xml.indexOf("</XSecSurf>", i) > 0 && xml.indexOf("<TypeName>", i) < xml.indexOf("</XSecSurf>", i) ? xml.indexOf("</XSecSurf>", i) : j;
  const seg = xml.slice(i, end), next = seg.replace(new RegExp(`(<${parm} Value=")[^"]*`, "g"), (_, a) => a + (typeof value === "function" ? value(seg) : value));
  if (next === seg) throw new Error(`doctor: ${name} has no ${parm} to change`);
  return xml.slice(0, i) + next + xml.slice(end);
}
function dropGeom(xml, name) {
  const at = xml.indexOf(`<Name>${name}</Name>`), i = xml.lastIndexOf("<Geom>", at), j = xml.indexOf("</Geom>\n\n", at);
  if (at < 0 || j < 0) throw new Error(`doctor: ${name} not found`);
  return xml.slice(0, i) + xml.slice(j + "</Geom>".length);
}
const rowsOf = (M, { xml, SR, bodies }, U = SI) => M.cfdChecks({ file: M.vspSummary(xml), bodies, SR, U });
const moveRotor = (bodies, label, to) => bodies.map((b) => (b.kind === "rotor" && b.label === label ? { ...b, ...to, tilting: false, hinge: null } : b));
const fusMid = (c) => { const f = c.bodies.find((b) => b.kind === "fuselage"); return { x: (f.x0 + f.x1) / 2, y: 0, z: f.z || 0 }; };
const DOCTOR = [
  ["Fuselage and other bodies closed", "default", (c) => ({ xml: setParm(c.xml, "Boom 3", "CapUMaxOption", 0) })],
  ["Wing has a finite tip chord", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "Tip_Chord", 0.05) }), ["Wing aspect ratio"]],
  ["Wing aspect ratio", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "Span", 2) })],
  ["V-tail dihedral", "liftcruise", (c) => ({ xml: setParm(c.xml, "VTail", "Dihedral", 65) })],
  ["Wing t/c", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "ThickChord", 0.25) })],
  ["Wing is one half", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "Sym_Planar_Flag", 0) }), ["Wing aspect ratio"]],
  ["Fuselage on the aircraft centreline", "default", (c) => ({ xml: setParm(c.xml, "Fuselage", "Y_Location", 0.2) }), ["Every part off the centreline"]],
  ["Every part off the centreline", "default", (c) => ({ xml: setParm(c.xml, "Boom 3", "Z_Location", 9) })],
  ["Every part off the centreline", "liftcruise", (c) => ({ xml: setParm(c.xml, "Main gear 1 strut", "Z_Rotation", 12) })],
  ["Every part off the centreline", "default", (c) => ({ xml: setParm(c.xml, "Boom 3", "(?:Ellipse|Super)_Width", 0.1) })],
  /* the winglets (CHG-137): the left one turned like the right one, or its tip chord changed, is no image */
  ["Every part off the centreline", "default", (c) => ({ xml: setParm(c.xml, "WingletL", "X_Rotation", 75) })],
  ["Every part off the centreline", "default", (c) => ({ xml: setParm(c.xml, "WingletL", "Tip_Chord", 0.2) })],
  ["Rotor discs clear the fuselage", "default", (c) => ({ bodies: moveRotor(c.bodies, "Lift AL4", fusMid(c)) })],
  ["Rotor discs clear the tail", "fin and stabilator", (c) => { const f = c.bodies.find((b) => b.kind === "vfin"); return { bodies: moveRotor(c.bodies, "Lift AL4", { x: f.x + f.rootChord, y: 0, z: f.z + f.span / 2 }) }; }],
  ["Wing and tail roots", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "X_Location", -1) })],
  ["Static margin inside", "default", (c) => ({ SR: { ...c.SR, SM_vt: 0.30 } })],
  ["Static margin inside", "default", (c) => ({ SR: { ...c.SR, SM_vt: -0.2 } })],
  ["Static margin inside", "default", (c) => ({ SR: { ...c.SR, SM_vt: NaN, SM: NaN } })],
  ["Static margin inside", "default", (c) => ({ SR: { ...c.SR, smMin: c.SR.SM_vt + 0.01 } })],
  ["Static margin inside", "default", (c) => ({ SR: { ...c.SR, smMax: NaN } })],
  ["MTOW positive", "default", (c) => ({ SR: { ...c.SR, MTOW: NaN } })],
  ["Wing swept less", "default", (c) => ({ xml: setParm(c.xml, "MainWing", "Sweep", 50) })],
  ["Even number of lift rotors", "default", (c) => ({ xml: dropGeom(c.xml, "Lift AL4") }), ["Every part off the centreline"]],
  ["Booms thinner", "default", (c) => ({ xml: setParm(setParm(c.xml, "Boom 3", "(?:Ellipse|Super)_Width", 0.9), "Boom 4", "(?:Ellipse|Super)_Width", 0.9) })],
];
/* which rows apply and which fail, from the layout's own bodies and result */
function expectedState(c, label) {
  const has = (k) => c.bodies.some((b) => b.kind === k), wing = has("wing"), tail = has("vtail") || has("vfin") || has("htail");
  if (/^V-tail/.test(label)) return has("vtail") ? "pass" : "na";
  if (/^Wing and tail/.test(label)) return wing || tail ? "pass" : "na";
  if (/^Wing|^Static margin/.test(label)) return wing ? "pass" : label.startsWith("Static") ? "absent" : "na";
  if (/^CG inside/.test(label)) return wing ? "absent" : c.SR.rotorStationsAreMeasured === true && c.SR.cgWithinRotorArray ? "pass" : "fail";
  if (/the tail$/.test(label)) return !tail ? "na" : measured(c).tails.some((t) => t.cut) ? "fail" : "pass";
  if (/the fuselage$/.test(label)) return measured(c).body.cut ? "fail" : "pass";
  if (/^Booms/.test(label)) return readFile(c.xml).some((g) => /^(Boom|Arm) \d+$/.test(g.name)) ? "pass" : "na";
  return "pass";
}
function checklistFindings(M, cases = CASES) {
  const out = [];
  for (const c of cases) {
    const rows = rowsOf(M, c), labels = rows.map((r) => r.label);
    if (rows.length !== 16 || new Set(labels).size !== 16) out.push(`${c.name}: ${rows.length} rows`);
    for (const r of rows) {
      const want = expectedState(c, r.label);
      if (r.state !== want) out.push(`${c.name}: "${r.label}" is ${r.state}, not ${want} (${r.detail})`);
      if ((r.state === "na") !== r.detail.startsWith("n/a")) out.push(`${c.name}: "${r.label}" ${r.state} reads "${r.detail}"`);
    }
    const s = M.cfdScore(rows), n = (k) => rows.filter((r) => r.state === k).length;
    if (s.passed !== n("pass") || s.applicable !== n("pass") + n("fail") || s.notApplicable !== n("na") || s.pct !== Math.round((100 * n("pass")) / (n("pass") + n("fail"))))
      out.push(`${c.name}: score ${JSON.stringify(s)} for ${n("pass")} / ${n("fail")} / ${n("na")}`);
  }
  for (const [label, name, f, also = []] of DOCTOR) {
    const c = C(name), before = rowsOf(M, c), after = rowsOf(M, { ...c, ...f(c) });
    const i = before.findIndex((r) => r.label.startsWith(label));
    if (i < 0) { out.push(`no row "${label}"`); continue; }
    if (before[i].state !== "pass" || after[i].state !== "fail") out.push(`"${label}" doctored on ${name}: ${before[i].state} to ${after[i].state} (${after[i].detail})`);
    after.forEach((r, k) => { if (k !== i && r.state !== before[k].state && !also.some((a) => r.label.startsWith(a))) out.push(`"${label}" doctored on ${name} also moves "${r.label}" to ${r.state}`); });
  }
  /* the CG row of a rotor-borne layout: established only from measured stations */
  const mc = C("multicopter"), cg = (SR) => rowsOf(M, { ...mc, SR: { ...mc.SR, ...SR } }).find((r) => r.label.startsWith("CG inside"));
  for (const [SR, want] of [[{ rotorStationsAreMeasured: true, cgWithinRotorArray: true }, "pass"], [{ rotorStationsAreMeasured: true, cgWithinRotorArray: false }, "fail"],
    [{ rotorStationsAreMeasured: false, cgWithinRotorArray: true }, "fail"], [{ cgWithinRotorArray: null }, "fail"]])
    if (cg(SR).state !== want) out.push(`CG inside the rotor array with ${JSON.stringify(SR)} is ${cg(SR).state}`);
  /* the margin row is the engine's own check (CHG-040): the same quantity, SM_vt, and the same band, both ways
     round from the panel's old 2 % floor; and the engine's check on each augmentation's band */
  for (const c of cases) {
    const e = (c.SR.checks || []).find((k) => /^SM /.test(k.label)), r = rowsOf(M, c).find((x) => x.label.startsWith("Static margin"));
    if (!!e !== !!r || (e && (r.state === "pass") !== e.ok)) out.push(`${c.name}: the margin row is ${r?.state} where the engine's check is ${e?.ok}`);
  }
  const dc = C("default"), smRow = (SR) => rowsOf(M, { ...dc, SR: { ...dc.SR, ...SR } }).find((x) => x.label.startsWith("Static margin"));
  for (const [SR, want] of [[{ SM_vt: -0.05 }, "pass"], [{ SM_vt: -0.1 }, "pass"], [{ SM_vt: 0.25 }, "pass"], [{ SM_vt: 0.2501 }, "fail"],
    [{ SM_vt: 0.03, smMin: 0.05, smMax: 0.25 }, "fail"], [{ SM_vt: 0.03, smMin: 0, smMax: 0.25 }, "pass"], [{ SM_vt: 0.15, SM: NaN }, "pass"]])
    if (smRow(SR).state !== want) out.push(`the margin row with ${JSON.stringify(SR)} is ${smRow(SR).state}, not ${want} (${smRow(SR).detail})`);
  for (const a of AUG) {
    const e = a.SR.checks.find((k) => /^SM /.test(k.label)), r = rowsOf(M, a).find((x) => x.label.startsWith("Static margin"));
    if ((r.state === "pass") !== e.ok || !r.detail.endsWith(`; ${a.SR.smCriterionLabel}: band ${a.band}${a.SR.smAdvisory ? ", advisory" : ""}`))
      out.push(`${a.name}: the margin row "${r.detail}" (${r.state}) against the engine's "${e.label}" (${e.ok})`);
  }
  /* a layout that loses a body loses the row's subject, not the row */
  const none = rowsOf(M, { ...C("default"), bodies: [] });
  for (const l of ["Rotor discs clear the fuselage", "Rotor discs clear the tail"]) if (none.find((r) => r.label === l).state !== "na") out.push(`"${l}" is judged without a body`);
  return out;
}

/* ── 3. the tab ───────────────────────────────────────────────────────── */
const unescape = (s) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function tokens(html) {
  const t = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<!-- -->/g, "")
    .replace(/<\/(?:div|tr|button|td|th|span|h\d|p)>/g, "\n").replace(/<[^>]+>/g, "\n").split("\n").map((s) => unescape(s).trim()).filter(Boolean);
  return t.slice(t.indexOf("GEOMETRY EXPORT"));
}
const MARK = { pass: "✓", fail: "✗", na: "–" };
const FALSE_CLAIMS = /MassProperties|PROP_GEOM|marker|Blank geom|parent-child|child of|STEP file|AngelScript|\.vspscript|Ruscheweyh|CFD-Ready|VSPAERO Validation|flyable/i;
function tabFindings(M, cases = CASES) {
  const out = [];
  for (const c of cases) for (const [un, U, k] of [["SI", SI, 1], ["ft", FT, 1 / 0.3048]]) {
    const at = `${c.name} (${un})`;
    const html = renderToStaticMarkup(React.createElement(M.OpenVSPTab, { SR: c.SR, U, params: c.p, tab: 15, user: null, handleAuth() {} }));
    const T = tokens(html), has = (s) => T.includes(s), file = readFile(c.xml), by = new Map(file.map((g) => [g.name, g]));
    const note = c.xml.slice(c.xml.lastIndexOf("<!--") + 4, c.xml.lastIndexOf("-->")).split("\n").map((l) => l.trim()).filter(Boolean);
    const near = (text, v, tol = 0.00501) => Math.abs(parseFloat(text) - v) <= tol;
    const tolA = k === 1 ? 0.00501 : 0.0501; /* square feet are shown to one decimal */

    /* placement table */
    const i = T.findIndex((s) => s.startsWith("Placement in the file")), j = T.findIndex((s) => s.startsWith("Not listed:") || s === "What the file holds");
    const head = T.slice(i + 1, i + 6).join(" | "), cells = T.slice(i + 6, j);
    if (head !== `Geom | x (${U.lenU}) | y (${U.lenU}) | z (${U.lenU}) | Turned about`) out.push(`${at}: table heading "${head}"`);
    const listed = file.filter((g) => !STACK.test(g.name)), stacks = file.length - listed.length;
    if (cells.length !== 5 * listed.length) out.push(`${at}: ${cells.length / 5} rows for ${listed.length} geoms`);
    for (let r = 0; r + 4 < cells.length; r += 5) {
      const [name, x, y, z, turned] = cells.slice(r, r + 5), g = by.get(name);
      if (!g) { out.push(`${at}: the table lists ${name}, which is not in the file`); continue; }
      for (const [axis, text] of [["x", x], ["y", y], ["z", z]]) if (!near(text, g[axis] * k)) out.push(`${at}: ${name} ${axis} reads ${text}, the file has ${(g[axis] * k).toFixed(3)} ${U.lenU}`);
      const want = [["x", g.rx], ["y", g.ry], ["z", g.rz], ["dihedral", g.type === "Wing" ? g.all("Dihedral").at(-1) : 0]].filter(([, v]) => v).map(([a, v]) => `${a} ${v.toFixed(1)}°`).join(", ") || "0°";
      if (turned !== want) out.push(`${at}: ${name} turned "${turned}", the file has "${want}"`);
    }
    if (stacks && !has(`Not listed: ${stacks} hubs, spacers and motors, each under its rotor.`)) out.push(`${at}: the ${stacks} stack parts are not accounted for`);

    /* cards: the sized surfaces */
    const B = (kind) => c.bodies.find((b) => b.kind === kind), w = B("wing"), vt = B("vtail"), area = (b, f) => (f * b.span * (b.rootChord + b.tipChord)) / 2;
    /* the names vsp3.js gives the surfaces: the side-by-side's endplate fins and its fixed H-tail (CHG-141) */
    const tails = vt ? [["VTail", area(vt, 2)]] : [...c.bodies.filter((b) => b.kind === "vfin").map((b) => [b.endplate ? (b.y < 0 ? "EndplateFinL" : "EndplateFinR")
        : /Vertical fin/.test(b.label) ? "VerticalFin" : "VentralFin", Math.abs(area(b, 1))]),
      ...c.bodies.filter((b) => b.kind === "htail").map((b) => [b.allMoving ? "Stabilator" : "HorizontalTail", area(b, 1)])];
    const after = (title, n) => T.slice(T.indexOf(title) + 1, T.indexOf(title) + 1 + n), nums = (s) => [...s.replace(/[A-Za-z]+[²³]/g, "").matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => +m[0]);
    const [wt, wd] = after("Main wing", 2);
    if (w ? !(wt.startsWith("MainWing") && near(nums(wd)[0], area(w, 1) * k * k, tolA) && near(nums(wd)[1], w.span * k)) : wt !== "none on this layout") out.push(`${at}: wing card "${wt}: ${wd}"`);
    const [tt, td] = after("Tail", 2);
    const order = file.filter((g) => tails.some(([n]) => n === g.name)).map((g) => tails.find(([n]) => n === g.name));
    if (tails.length ? tt !== order.map(([n]) => n).join(" + ") || nums(td).length !== order.length || order.some(([, a], q) => !near(nums(td)[q], a * k * k, tolA)) : tt !== "none on this layout") out.push(`${at}: tail card "${tt}: ${td}"`);
    const [dt, dd] = after("Rotor discs", 2), discs = c.bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher");
    const sizes = [...new Set(discs.map((b) => +(2 * b.radius).toFixed(6)))];
    if (dt !== `${discs.length} Disk geoms` || nums(dd).length !== 2 * sizes.length || sizes.some((d) => !nums(dd).some((v, q) => q % 2 && near(v, d * k) && nums(dd)[q - 1] === discs.filter((b) => Math.abs(2 * b.radius - d) < 1e-6).length)))
      out.push(`${at}: disc card "${dt}: ${dd}"`);
    const f = B("fuselage"), [ft, fd] = after("Fuselage", 2);
    if (ft !== `${f.stations.length} sections` || ![f.x1 - f.x0, Math.max(...f.stations.map((s) => s.w)), Math.max(...f.stations.map((s) => s.h))].every((v, q) => near(nums(fd)[q], v * k))) out.push(`${at}: fuselage card "${ft}: ${fd}"`);
    const ctl = file.reduce((a, g) => a + g.all("MainSurfIndx").length, 0);
    if (!after("Control surfaces", 1)[0]?.startsWith(`${ctl} sub-surfaces`)) out.push(`${at}: control card "${after("Control surfaces", 1)[0]}" for ${ctl}`);

    /* what the file holds, its notes, how to open it */
    if (!has(`${file.length} geoms, none attached to another: each is placed in aircraft axes.`)) out.push(`${at}: the number of geoms is not ${file.length}`);
    if (file.some((g) => g.parent !== "NONE")) out.push(`${at}: a geom has a parent`);
    if (!has(`${f.stations.length} sections, closed at the ends`)) out.push(`${at}: the fuselage's ends`);
    const nAt = T.findIndex((s) => s.startsWith("Notes written at the end")), shown = T.slice(nAt + 1, T.findIndex((s) => s.startsWith("How to Open")));
    if (shown.join("\n") !== note.join("\n")) out.push(`${at}: the notes shown are not the file's: ${shown.find((s, q) => s !== note[q])}`);
    const fname = `eVTOL_${c.p.configType}.vsp3`;
    if (!has(`Click the blue button to download ${fname}.`) || !T.some((s) => /Download eVTOL/.test(s) && s.endsWith(fname))) out.push(`${at}: the file name is not ${fname}`);
    if (!T.some((s) => s.startsWith(`The Geom Browser lists ${file.length} geoms:`))) out.push(`${at}: step 3 does not count ${file.length} geoms`);
    const bad = T.find((s) => FALSE_CLAIMS.test(s));
    if (bad) out.push(`${at}: "${bad.slice(0, 80)}"`);

    /* the checklist shows every row as it was judged */
    const rows = rowsOf(M, c, U), s = M.cfdScore(rows), qAt = T.indexOf("Checklist score");
    if (T[qAt - 1] !== `${s.pct}%` || !T[qAt + 1].startsWith(`${s.passed}/${s.applicable} checks passed`)) out.push(`${at}: score "${T[qAt - 1]} ${T[qAt + 1]}"`);
    for (const r of rows) {
      const p = T.findIndex((v, q) => q > qAt && v === r.label);
      if (p < 0 || T[p - 1] !== MARK[r.state] || T[p + 1] !== r.detail) out.push(`${at}: row "${r.label}" shows ${T[p - 1]} "${T[p + 1]}" for ${r.state} "${r.detail}"`);
    }
  }
  return out;
}

/* ── run ──────────────────────────────────────────────────────────────── */
const M0 = await load();
for (const c of [...CASES, ...AUG]) c.xml = M0.generateVSP3File(c.p, c.SR);
const SECTIONS = [["clearance", clearanceFindings], ["checklist", checklistFindings], ["tab", tabFindings]];
const FEW = { clearance: ["default", "liftcruise"], checklist: ["default", "liftcruise", "multicopter"], tab: ["default", "liftcruise", "fin and stabilator"] };
console.log("\nTHE TAB AND ITS CHECKLIST AGAINST THE FILE AND THE DRAWN BODIES");
for (const [n, f] of SECTIONS) { const bad = f(M0); check(!bad.length, `${n}, ${CASES.length} designs`, bad.slice(0, 6).join("\n          ") || "agrees"); }
const cutting = CASES.filter((c) => measured(c).tails.some((t) => t.cut)).map((c) => c.name);
check(cutting.includes("liftcruise") && cutting.includes("hybridPusher") && !cutting.includes("default"), "the cases hold tails that a disc cuts and tails that none cuts", cutting.join(", "));

console.log("\nMUTANTS — each must be caught");
const DC = "lib/disc-clearance.js", CK = "lib/cfd-checks.js", VG = "export/vsp-geoms.js", TB = "tabs/OpenVSPTab.jsx", PN = "panels/CFDChecklist.jsx";
const m = (file, from, to) => [{ file, from, to }];
const MUTANTS = [
  ["the rim ignored: a disc without an edge", "clearance", m(DC, "return r <= R ? Math.abs(a) : Math.hypot(a, r - R);", "return Math.abs(a);")],
  ["nothing ever cut (the old clearance checks)", "clearance", m(DC, "if (a * b > 0 || a === b) return false;", "return false;")],
  ["tilting rotors measured in hover only", "clearance", m(DC, "[0, 15, 30, 45, 60, 75, 90];", "[0];")],
  ["a tilting rotor turned about its hub", "clearance", m(DC, "c: deg ? tiltPt(b.x - h.x, b.y - h.y, b.z - h.z, h.x, h.y, h.z, a) : [b.x, b.y, b.z],", "c: [b.x, b.y, b.z],")],
  ["the cruise pusher left out", "clearance", m(DC, 'if (b.kind === "pusher") out.push', "if (false) out.push")],
  ["a V-tail of half its span", "clearance", m(DC, 'b.kind === "vtail" ? b.span :', 'b.kind === "vtail" ? b.span / 2 :')],
  ["the tail panels unswept", "clearance", m(DC, "row.push([b.x + s * tan + x * c,", "row.push([b.x + x * c,")],
  ["rows skipped by the hub's distance", "clearance", m(DC, "gapOf(balls[i].c, d.c) - balls[i].r - d.R;", "gapOf(balls[i].c, d.c) - balls[i].r;")],
  ["the fuselage without its upsweep", "clearance", m(DC, "(f.z || 0) + z]);", "(f.z || 0) + z - s.pts.reduce((a, p) => a + p[1], 0) / s.pts.length]);")],
  ["a row that does not apply counted as passed", "checklist", m(CK, "passed = n(PASS),", "passed = n(PASS) + n(NA),")],
  ["wing rows passed without a wing (the old checklist)", "checklist", m(CK, "add(cat, label, NA, NO_WING)", "add(cat, label, true, NO_WING)")],
  ["the tail clearance always passed", "checklist", m(CK, "g ? !g.cut : NA,", "g ? true : NA,")],
  ["the wing's symmetry always passed (the old `true`)", "checklist", m(CK, "[w.mirrored && w.y === 0,", "[true,")],
  ["an assumed rotor station taken as measured", "checklist", m(CK, "SR?.rotorStationsAreMeasured === true;", "true;")],
  ["a V-tail's dihedral judged on a fin and a stabilator", "checklist", m(CK, 'vt ? vt.dihedral >= 20 && vt.dihedral <= 60 : NA,', "true,")],
  ["a margin that is not there passed", "checklist", m(CK, 'st === "ok",', 'st !== "low" && st !== "high",')],
  ["the panel's own 2 % floor back (N-82)", "checklist", m(CK, 'st === "ok",', "SR.SM_vt > 0.02,")],
  ["the margin of the horizontal-tail model, not SM_vt", "checklist", m(CK, "const st = smStatus(SR?.SM_vt, SR);", "const st = smStatus(SR?.SM, SR);")],
  ["the ends of a body not read", "checklist", m(VG, 'capped: VALUE(s, "CapUMinOption") === 1 && VALUE(s, "CapUMaxOption") === 1,', "capped: true,")],
  ["pairs matched by place alone", "checklist", m(VG, `&& (a.type === "Wing" ? turn(a.rx, 180 - b.rx) && eq(a.twist ?? 0, -(b.twist ?? 0)) && eq(a.sweep, b.sweep) && eq(a.dihedral, b.dihedral) && eq(a.tc, b.tc)
    : turn(a.rx, -b.rx)) && turn(a.ry, b.ry) && turn(a.rz, -b.rz)`, "")],
  /* CHG-137: a wing panel's image turned -rx, as a body's is, leaves the winglets alone */
  ["a winglet's image turned as a body's", "checklist", m(VG, `a.type === "Wing" ? turn(a.rx, 180 - b.rx)`, `a.type === "Wing" ? turn(a.rx, -b.rx)`)],
  ["metres under a heading in feet (N-84)", "tab", m(TB, "{[g.name,U.len(g.x),U.len(g.y),U.len(g.z),", "{[g.name,SR&&+g.x.toFixed(2),+g.y.toFixed(2),+g.z.toFixed(2),")],
  ["a file name without the layout", "tab", m(TB, "const fileName = vspFileName(params.configType);", 'const fileName = "eVTOL.vsp3";')],
  ["a tail area of one panel", "tab", m(VG, "((w.mirrored ? 2 : 1) * w.span", "(w.span")],
  ["the widths of the super-ellipse sections not read", "tab", m(VG, 'width: MAX(s, "(?:Ellipse|Super)_Width")', 'width: MAX(s, "Ellipse_Width")')],
  ["the root stub's dihedral in the table", "tab", m(VG, 'dihedral: LAST(s, "Dihedral")', 'dihedral: VALUE(s, "Dihedral") + 1')],
  ["a row that does not apply shown as a cross", "tab", m(PN, "c.state==='na' ? ", "false ? ")],
  ["the panel called CFD-ready and a VSPAERO validation again", "tab", m(TB, 'title="Export Checklist — Before a VSPAERO Run"', 'title="CFD-Ready Export Checklist — VSPAERO Validation"')],
];
for (const [name, section, ms] of MUTANTS) {
  let caught, why;
  try { const bad = SECTIONS.find(([n]) => n === section)[1](await load(ms, section), FEW[section].map(C)); caught = bad.length > 0; why = bad[0] ?? "nothing failed"; }
  catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("OPENVSP TAB GATE FAILED"); process.exit(1); }
console.log("OPENVSP TAB GATE PASSED");
