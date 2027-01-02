/* shoulder-roots.mjs — the multicopter's arms root on the cabin's four
   shoulders (CHG-143).

   [LAY] The user's sheet MC-VTOL-3V-05 (8 rotors, wingless): in plan the arms
   run in V pairs to four nodes over the cabin's corners, the forward pairs
   0.73 m ahead of the rotor ring's centre and the aft pairs 0.66 m behind it
   on a 3.5 m cabin, 0.55-0.70 m out from the centreline; the front and side
   views put the arm plane at the roof and drop each node onto the shoulder
   with a short strut. No deck, no pylon, no hub over the roof.
   Checked, on the engine as it is:
     1  the default multicopter has four root nodes, each carrying a V of two
        arms, at 0.20 of the drawn cabin length fore and aft of the ring centre
        and 0.75 of the drawn section's half-width out;
     2  every arm drawn starts at its node, which is the nearest of the four to
        its hub, and its plan length is the length the sizing weighed;
     3  every node carries one vertical strut from the arm plane down into the
        drawn section, at the length the sizing weighed; the sizing's arm plane
        is the drawing's;
     4  the arm tube: its root moment is the ultimate thrust on the LONGEST arm,
        and its mass the sized tube over the arms' and struts' own lengths;
     5  the ring frame is solved on the drawn hubs with each arm clamped at its
        node (a lone hub load gives that arm the moment P L, node to hub);
     6  no pylon and no deck when the arms are on the shoulders; an arms-only
        frame (NASA's quadrotor referents) keeps its centre deck, unchanged;
     7  at 4, 6 and 12 rotors the same rules hold.
   Then mutants, each of which must be caught. */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".shoulder-roots-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export { switchLayout } from ${at("src/lib/layout-switch.js")};`,
    `export { aircraftGeometry, MC_ROOT } from ${at("src/engine/geometry.js")};`,
    `export * as RF from ${at("src/engine/ringframe.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(js|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/");
        const mine = mutants.filter((m) => p.endsWith("/" + m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          const n = s.split(m.from).length - 1;
          if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
          s = s.replace(m.from, () => m.to); used.add(m.name);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  for (const m of mutants) if (!used.has(m.name)) throw new Error(`mutant "${m.name}" never applied`);
  return await import(pathToFileURL(outfile).href);
}

const SHEET = { xOverFusLen: 0.20, yOverHalfWidth: 0.75 };   // [LAY] MC-VTOL-3V-05 plan view, measured
const TOL = 1e-9;
/* The drawing's cabin is SR.fusLen, rounded to the millimetre; the sizing's is not,
   so a node placed at 0.20 of the length can sit 0.2 x 0.5 mm off the drawn cabin's
   rule. Lengths are relative and exact; only this absolute place gets the rounding. */
const NODE_TOL = 1.5e-4;
const f3 = (v) => Number(v).toFixed(3);
/* the drawn section at fraction t of the cabin, interpolated by hand */
function sectionByHand(st, t) {
  for (let i = 0; i < st.length - 1; i++) if (t >= st[i].t && t <= st[i + 1].t) {
    const f = st[i + 1].t > st[i].t ? (t - st[i].t) / (st[i + 1].t - st[i].t) : 0, L = (k) => st[i][k] + (st[i + 1][k] - st[i][k]) * f;
    return { w: L("w"), h: L("h"), dz: L("dz") };
  }
  return null;
}
function drawnMC(E, extra = {}) {
  const base = E.switchLayout(E.DEFAULT_PARAMS, "multicopter", E.runSizing).next;
  const inp = E.engineInputs({ ...base, ...extra }), SR = E.runSizing(inp), G = E.aircraftGeometry(inp, SR);
  const arms = G.bodies.filter((b) => b.kind === "boom" && /^Arm \d+$/.test(b.label ?? ""));
  const struts = G.bodies.filter((b) => b.kind === "boom" && /^Arm root strut \d+$/.test(b.label ?? ""));
  const fus = G.bodies.find((b) => b.kind === "fuselage");
  return { inp, SR, G, arms, struts, fus, B: SR.boomDetail };
}
function checkFrame(E, d, out, tag, nPerNode) {
  const { arms, struts, fus, B } = d;
  const bad = (m) => out.push(`${tag}: ${m}`);
  const R = B?.roots;
  if (!R) { bad("no shoulder roots sized (boomDetail.roots)"); return; }
  if (R.nodes.length !== 4) bad(`${R.nodes.length} root nodes, not 4`);
  if (arms.length !== R.arms.length) { bad(`${arms.length} arms drawn, ${R.arms.length} sized`); return; }
  const xc = arms.reduce((s, a) => s + a.x1, 0) / arms.length;
  const fL = fus.len ?? (fus.x1 - fus.x0), st = fus.stations;
  /* 1 the nodes, by hand from the drawn cabin */
  const hand = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = xc + sx * SHEET.xOverFusLen * fL, s = sectionByHand(st, (x - fus.x0) / fL);
    hand.push({ x, y: sy * SHEET.yOverHalfWidth * s.w / 2, s });
  }
  R.nodes.forEach((q, i) => {
    if (Math.abs(xc + q.dx - hand[i].x) > NODE_TOL || Math.abs(q.y - hand[i].y) > NODE_TOL)
      bad(`node ${i + 1} at (${f3(xc + q.dx)}, ${f3(q.y)}), the sheet's rule on the drawn cabin puts it at (${f3(hand[i].x)}, ${f3(hand[i].y)})`);
  });
  if (nPerNode != null) R.nodes.forEach((q, i) => {
    const k = R.arms.filter((r) => r.node === i).length;
    if (k !== nPerNode) bad(`node ${i + 1} carries ${k} arms, the sheet's V carries ${nPerNode}`);
  });
  /* 2 every arm from its node, the nearest, at the weighed length */
  let lenSum = 0, longest = 0;
  arms.forEach((a, k) => {
    const near = hand.map((q, i) => [Math.hypot(a.x1 - q.x, a.y - q.y), i]).sort((u, v) => u[0] - v[0])[0][1];
    const q = R.nodes[near], qx = xc + q.dx;
    if (R.arms[k].node !== near) bad(`arm ${k + 1} is weighed from node ${R.arms[k].node + 1}, its nearest is node ${near + 1}`);
    if (Math.abs(a.x0 - qx) > TOL || Math.abs(a.y0 - q.y) > TOL) bad(`arm ${k + 1} starts at (${f3(a.x0)}, ${f3(a.y0)}), not at its nearest node (${f3(qx)}, ${f3(q.y)})`);
    const L = Math.hypot(a.x1 - a.x0, a.y - a.y0);
    if (Math.abs(L - R.arms[k].lengthM) > TOL) bad(`arm ${k + 1} drawn ${f3(L)} m, weighed ${f3(R.arms[k].lengthM)} m`);
    lenSum += L; longest = Math.max(longest, L);
  });
  /* 3 one strut per node, vertical, arm plane to inside the drawn section */
  const zPlane = arms[0].z;
  if (arms.some((a) => Math.abs(a.z - zPlane) > 1e-12)) bad("the arms are not in one plane");
  if (Math.abs(R.zArm - zPlane) > 1e-12) bad(`the sizing's arm plane ${f3(R.zArm)} m, the drawing's ${f3(zPlane)} m`);
  const usedNodes = R.nodes.filter((q) => q.used);
  if (struts.length !== usedNodes.length) bad(`${struts.length} root struts drawn for ${usedNodes.length} nodes`);
  hand.forEach((q, i) => {
    if (!R.nodes[i].used) return;
    const s = struts.find((b) => Math.abs(b.x0 - (xc + R.nodes[i].dx)) < 1e-9 && Math.abs(b.y0 - R.nodes[i].y) < 1e-9);
    if (!s) { bad(`no strut at node ${i + 1}`); return; }
    if (Math.abs(s.x1 - s.x0) > 1e-12 || Math.abs(s.y - s.y0) > 1e-12) bad(`strut ${i + 1} is not vertical`);
    if (Math.abs(s.z - zPlane) > 1e-12) bad(`strut ${i + 1} tops out at ${f3(s.z)} m, the arm plane is ${f3(zPlane)} m`);
    const Ls = s.z - s.z0;
    if (Math.abs(Ls - R.nodes[i].strutM) > TOL) bad(`strut ${i + 1} drawn ${f3(Ls)} m, weighed ${f3(R.nodes[i].strutM)} m`);
    const e = (q.y / (q.s.w / 2)) ** 2 + ((s.z0 - q.s.dz) / (q.s.h / 2)) ** 2;
    if (!(e < 1)) bad(`strut ${i + 1}'s foot is outside the drawn section (ellipse measure ${e.toFixed(3)})`);
    lenSum += Ls;
  });
  /* 4 the tube: moment on the longest arm, mass over the drawn lengths */
  if (Math.abs(B.armCantM - longest) > TOL) bad(`the arm tube is sized on ${f3(B.armCantM)} m, the longest arm drawn is ${f3(longest)} m`);
  if (Math.abs(B.tubeMass - B.perBoom * lenSum / B.armCantM) > 1e-9 * Math.max(1, B.tubeMass))
    bad(`arm tubes ${B.tubeMass.toFixed(3)} kg, the sized tube over the drawn arms and struts is ${(B.perBoom * lenSum / B.armCantM).toFixed(3)} kg`);
  /* 5 the ring frame on the drawn hubs, each arm clamped at its node */
  const Rg = B.ring;
  if (!Rg) { bad("no ring sized"); return; }
  if (Math.abs(Rg.loads.Marm - Rg.loads.Tsym * longest) > 1e-9 * Rg.loads.Marm) bad(`the arm's cantilever moment ${Rg.loads.Marm.toFixed(1)} N m, Tsym x the longest arm is ${(Rg.loads.Tsym * longest).toFixed(1)}`);
  arms.forEach((a, k) => {
    const p = Rg.stations[k];
    if (Math.abs(p.x - (a.x1 - xc)) > TOL || Math.abs(p.y - a.y) > TOL) bad(`ring station ${k + 1} at (${f3(p.x)}, ${f3(p.y)}), the drawn hub at (${f3(a.x1 - xc)}, ${f3(a.y)})`);
    if (Math.abs((p.rx ?? 0) - (a.x0 - xc)) > TOL || Math.abs((p.ry ?? 0) - a.y0) > TOL) bad(`ring station ${k + 1}'s arm clamped at (${f3(p.rx ?? 0)}, ${f3(p.ry ?? 0)}), drawn from (${f3(a.x0 - xc)}, ${f3(a.y0)})`);
  });
  const P = 1000, one = Rg.stations.map((_, h) => (h === 0 ? P : 0));
  const S = E.RF.solveFrame(Rg.stations, one, { EI: 1e6, GJ: 1e5 }, null);
  const m0 = S?.members?.find((m) => m.kind === "arm" && m.j === 0);
  const L0 = Math.hypot(arms[0].x1 - arms[0].x0, arms[0].y - arms[0].y0);
  if (!m0 || Math.abs(m0.M - P * L0) > 1e-6 * P * L0) bad(`a lone ${P} N on hub 1 gives its arm ${m0 ? m0.M.toFixed(2) : "?"} N m at the root, P L node to hub is ${(P * L0).toFixed(2)}`);
  /* 6 no deck, no pylon */
  if (d.G.bodies.some((b) => /Rotor pylon/.test(b.label ?? ""))) bad("a rotor pylon is drawn over the roof");
  return { xc, lenSum, longest };
}
function findings(E) {
  const out = [], notes = [];
  if (E.MC_ROOT.xOverFusLen !== SHEET.xOverFusLen || E.MC_ROOT.yOverHalfWidth !== SHEET.yOverHalfWidth)
    out.push(`root rule ${E.MC_ROOT.xOverFusLen} / ${E.MC_ROOT.yOverHalfWidth}, the sheet's is ${SHEET.xOverFusLen} / ${SHEET.yOverHalfWidth}`);
  const d = drawnMC(E);
  if (Number(d.inp.nPropHover) !== 8) out.push(`the default multicopter has ${d.inp.nPropHover} rotors, the sheet 8`);
  const r = checkFrame(E, d, out, "default multicopter", 2);
  if (r) notes.push(`default: ${d.inp.nPropHover} rotors D ${f3(d.SR.propDiam ?? d.inp.propDiam)} m, MTOW ${d.SR.MTOW.toFixed(1)} kg, ring ${f3(d.B.armM)} m, `
    + `longest arm ${f3(r.longest)} m (was the ring radius), tubes ${d.B.tubeMass.toFixed(1)} kg over ${f3(r.lenSum)} m, struts ${d.B.roots.nodes.map((q) => f3(q.strutM)).join("/")} m`);
  /* 6 the arms-only frame keeps its deck */
  const a = drawnMC(E, { rotorFrame: "arms" });
  if (a.B.roots) out.push("rotorFrame \"arms\": shoulder roots sized on a frame with no ring");
  if (a.B.armCantM !== a.B.armM) out.push(`rotorFrame "arms": arm sized on ${a.B.armCantM} m, not the hub radius ${a.B.armM}`);
  if (a.struts.length) out.push("rotorFrame \"arms\": root struts drawn");
  if (!a.G.bodies.some((b) => /Rotor pylon/.test(b.label ?? ""))) out.push("rotorFrame \"arms\": the centre deck's pylon is gone");
  /* 7 other counts */
  for (const n of [4, 6, 12]) {
    const dn = drawnMC(E, { nPropHover: n });
    const rn = checkFrame(E, dn, out, `${n}-rotor multicopter`, n === 4 ? 1 : n === 12 ? 3 : null);
    if (rn) notes.push(`${n} rotors: ring ${f3(dn.B.armM)} m, longest arm ${f3(rn.longest)} m, MTOW ${dn.SR.MTOW.toFixed(1)} kg`);
  }
  return { out, notes };
}

const G0 = "src/engine/geometry.js", BM = "src/engine/booms.js", RFm = "src/engine/ringframe.js";
const MUTANTS = [
  { name: "the nodes not at the sheet's station", file: G0, from: "  xOverFusLen: 0.20,", to: "  xOverFusLen: 0.25," },
  { name: "the nodes not at the sheet's lateral place", file: G0, from: "  yOverHalfWidth: 0.75,", to: "  yOverHalfWidth: 0.6," },
  { name: "every arm to the first node", file: G0, from: "if (d < best - 1e-9) { best = d; node = i; }", to: "if (i === 0) { best = d; node = i; }" },
  { name: "the struts not weighed", file: G0, from: "+ nodes.reduce((s, q) => s + (q.used ? q.strutM : 0), 0) };", to: "+ 0 };" },
  { name: "the sizing's arm plane not the drawing's", file: G0, from: "const zArm = Math.max(fD * 0.34, Math.max(fH > 0 ? fH : fD, fD) / 2);", to: "const zArm = Math.max(fD * 0.34, Math.max(fH > 0 ? fH : fD, fD) / 2.4);" },
  { name: "the strut's foot above the skin", file: G0, from: "  footInsideOverHalfH: 0.05,", to: "  footInsideOverHalfH: -0.4," },
  { name: "the root moment on the hub radius", file: BM, from: "nz * Tboom * armCant;", to: "nz * Tboom * armM;" },
  { name: "the tubes weighed as N arms of the longest", file: BM, from: "roots ? perBoom * roots.lengthSumM / armCant : perBoom * nBooms", to: "perBoom * nBooms" },
  { name: "the sizing's hubs not turned as drawn", file: BM, from: "n: nBooms, a: armM, turn: ringTurnFor(nBooms) })", to: "n: nBooms, a: armM, turn: 0 })" },
  { name: "the ring solved unturned", file: BM, from: "...(roots ? { turn: ringTurnFor(nBooms), roots:", to: "...(roots ? { turn: 0, roots:" },
  { name: "the ring frame ignores the roots", file: RFm, from: "const rx = p.rx ?? 0, ry = p.ry ?? 0;", to: "const rx = 0, ry = 0;" },
  { name: "the arms drawn from the deck", file: G0, from: "x0: root ? xHub + root.dx : x0Arm, x1: x,", to: "x0: x0Arm, x1: x," },
  { name: "the struts not drawn", file: G0, from: "if (q.used && zArm - q.zFoot > 1e-6)", to: "if (false)" },
  { name: "the pylon kept with the shoulder roots", file: G0, from: "if (!mcRoots && zArm > bodyHalfHeightAt() * 0.999) {", to: "if (zArm > bodyHalfHeightAt() * 0.999) {" },
  { name: "shoulder roots on the arms-only frame", file: BM, from: "const roots = ringWanted && nBooms >= 3", to: "const roots = nBooms >= 3" },
];

let fail = false;
try {
  const E = await engineWith();
  const { out, notes } = findings(E);
  console.log("The multicopter's arms root on the cabin's four shoulders (sheet MC-VTOL-3V-05; CHG-143): the engine as it is");
  if (out.length) { fail = true; for (const x of out) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check");
  for (const n of notes) console.log("        " + n);
  if (!process.argv.includes("--no-mutants")) {
    console.log("\nMutants: each must be caught");
    for (const m of MUTANTS) {
      const Em = await engineWith([m]);   /* a mutant that does not apply is the harness's error, never a catch */
      let f;
      try { f = findings(Em).out; } catch (e) { f = [`threw: ${e.message}`]; }
      if (f.length) console.log(`  PASS  caught: ${m.name}   (${f[0].slice(0, 110)})`);
      else { fail = true; console.log(`  FAIL  NOT caught: ${m.name}`); }
    }
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
console.log(fail ? "\nShoulder roots: FAILED" : "\nShoulder roots: all checks pass, all mutants caught");
if (fail) process.exit(1);
