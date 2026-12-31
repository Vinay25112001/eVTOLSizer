/* =====================================================================
   WINGLET ON THE SIZED WING GATE (CHG-129)
   =====================================================================
   src/lib/wing-winglet.js puts Whitcomb's winglet (NASA TN D-8260 fig. 3)
   on the sized wing's tip, on the bent lattice of src/engine/vlm/nonplanar.js
   (CHG-128) with the Trefftz plane of src/engine/vlm/trefftz.js (CHG-127),
   and compares, as NASA TP-1020 does, the span efficiency at the cruise
   lift coefficient and the root bending moment at the structural design
   one, with a tip extension of the same root bending moment beside it.
   src/panels/WingletPanel.jsx shows it on the Wing & Aero tab, computed in
   src/panels/wing-winglet-worker.js.

   1. The panels: the winglet is fig. 3's, scaled to the tip chord, on the
      wing's tip with its trailing edge on the wing's; the tip extension is
      the wing carried on in a straight line.
   2. The wing on the bent lattice is the sized wing: with no winglet its
      row circulations are lattice.js's on sizedWingOf's own edges.
   3. The ratios: a toe from the one solution at a unit toe equals a solve
      at that toe; nothing beats the optimum loading of the same outline;
      with no toe the ratios do not depend on the lift coefficient, with a
      toe they do; the tip extension's root bending moment is the
      winglet's.
   4. TP-1020's findings on the sized wing: the winglet beats the extension
      of the same root bending moment at every height offered; the gain and
      the moment rise with height; toe-in raises the moment; washout lowers
      the gain (which the panel says).
   5. The default design, pinned; the two lattices agree on every winged
      layout; the refusals.
   6. The worker.
   7. The view: idle on the tab, a finished run in both unit systems, a run
      for another wing, the refusals.
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { solveLattice } from "../src/engine/vlm/lattice.js";
import { solveNonplanar, nonplanarCoefficients, alphaForCL } from "../src/engine/vlm/nonplanar.js";
import { elementsAlong, optimumLoading } from "../src/engine/vlm/trefftz.js";
import { sizedWingOf } from "../src/lib/wing-lattice.js";
import {
  WHITCOMB_WINGLET, WINGLET_ROWS, WINGLET_TOES, WINGLET_HEIGHTS, EXTENSION_FRACTIONS,
  wingSurface, wingletSurface, extensionSurface, wingletRequest, wingWinglet,
} from "../src/lib/wing-winglet.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { CONFIG_DEFAULTS } from "../src/engine/configuration.js";
import { makeUnits } from "../src/lib/display-units.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const D = Math.PI / 180;
let pass = 0, fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}
const f = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : String(v));
const g = (v) => (Number.isFinite(v) ? v.toExponential(1) : String(v));
const maxAbs = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

const SR = runSizing(engineInputs({ ...DEFAULT_PARAMS }, null)), WING = sizedWingOf(SR);
const REF = { S: WING.S, b2: WING.b2 };
const W0 = wingWinglet(SR);

console.log("\n1. The panels");
{
  const ct = WING.ct, s = wingletSurface(WING, { height: 1, toe: 2 * D }), w = WHITCOMB_WINGLET;
  const h = s.le1[2] - s.le0[2], cant = Math.atan2(s.le1[1] - s.le0[1], h) / D, sweep = Math.atan2(s.le1[0] - s.le0[0], h) / D;
  check("Whitcomb's figure 3: height c_t, root chord 0.65 c_t, tip chord 0.21 c_t, leading edge 38 deg in side view, cant 15 deg from the vertical",
    Math.abs(h - ct) < 1e-12 && Math.abs(s.c0 - 0.65 * ct) < 1e-12 && Math.abs(s.c1 - 0.21 * ct) < 1e-12 && Math.abs(sweep - 38) < 1e-9 && Math.abs(cant - 15) < 1e-9
    && w.height === 1 && w.rootChord === 0.65 && w.tipChord === 0.21 && w.sweepDeg === 38 && w.cantDeg === 15,
    `c_t ${f(ct)} m: h ${f(h)}, chords ${f(s.c0)}/${f(s.c1)}, sweep ${f(sweep, 2)}, cant ${f(cant, 2)}`);
  check("its root on the wing's tip, its root trailing edge on the wing's trailing edge, one toe all along",
    s.le0[1] === WING.b2 && s.le0[2] === 0 && Math.abs(s.le0[0] + s.c0 - WING.cr) < 1e-12 && s.eps0 === 2 * D && s.eps1 === 2 * D,
    `root LE x ${f(s.le0[0])}, TE ${f(s.le0[0] + s.c0)} = c_r ${f(WING.cr)}`);
  // the area of one winglet in its own plane, from its four corners (the shoelace in the plane's own axes)
  const u = [s.le1[1] - s.le0[1], s.le1[2] - s.le0[2]], len = Math.hypot(...u);
  const P = [[s.le0[0], 0], [s.le0[0] + s.c0, 0], [s.le1[0] + s.c1, len], [s.le1[0], len]];
  const A = 0.5 * Math.abs(P.reduce((a, p, i) => a + p[0] * P[(i + 1) % 4][1] - P[(i + 1) % 4][0] * p[1], 0));
  check("the area the page prints is the winglet's in its own plane", Math.abs(W0.winglet.area - A) < 1e-12, `${f(A, 5)} m² each side`);
  const e = extensionSurface(WING, 0.1 * WING.b2), dx = e.le1[0] - e.le0[0], dy = e.le1[1] - e.le0[1];
  const lePrev = (WING.cr - WING.ct) / WING.b2, teOf = (x, c) => x + c;
  check("the tip extension carries the wing's leading edge and chord on in a straight line; one that would end in no chord is refused",
    Math.abs(dx / dy - lePrev) < 1e-12 && Math.abs(e.c1 - (WING.ct + (WING.ct - WING.cr) * 0.1)) < 1e-12 && Math.abs(teOf(e.le1[0], e.c1) - WING.cr) < 1e-12
    && extensionSurface(WING, WING.ct * WING.b2 / (WING.cr - WING.ct) * 1.001) === null && extensionSurface(WING, WING.ct * WING.b2 / (WING.cr - WING.ct) * 0.999) !== null,
    `leading-edge slope ${f(dx / dy, 5)}, trailing edge at x = c_r; chord ends at ${f(WING.ct * WING.b2 / (WING.cr - WING.ct), 2)} m`);
}

console.log("\n2. The wing on the bent lattice is the sized wing");
{
  const n = 40, nc = 4, np = solveNonplanar([wingSurface(WING, n, nc)]);
  const rows = Array.from({ length: n }, (_, k) => ({ ya: (WING.b2 * k) / n, yb: (WING.b2 * (k + 1)) / n, nc }));
  const L = solveLattice({ rows, edgeX: (y, fr) => WING.xLE(y) + fr * WING.chord(y), mach: 0 });
  const dG = maxAbs(L.strips.map((s, k) => s.G - np.rows[k].Ga));
  check("with no winglet its row circulations are lattice.js's on sizedWingOf's leading edge and chord", dG < 1e-12, `largest difference ${g(dG)}, root row ${f(np.rows[0].Ga, 6)}`);
}

console.log("\n3. The ratios");
{
  const rows = WINGLET_ROWS[0], CLc = SR.CLcruise, CLs = SR.nLimit * SR.CLcruise;
  const base = solveNonplanar([wingSurface(WING, rows.wing, rows.nc)]);
  const at = (sol, CL) => nonplanarCoefficients(sol, { ...REF, alpha: alphaForCL(sol, REF, CL) });
  const direct = (t) => {
    const s = solveNonplanar([wingSurface(WING, rows.wing, rows.nc), wingletSurface(WING, { height: 1, toe: t * D }, rows.tip, rows.nc)]);
    return { eRatio: at(s, CLc).e / at(base, CLc).e, MrRatio: at(s, CLs).CWB / at(base, CLs).CWB, s };
  };
  const lib = wingWinglet(SR, { toeDeg: 3 }), lib2 = wingWinglet(SR, { toeDeg: -2 });
  const d3 = direct(3), dm2 = direct(-2);
  const err = Math.max(Math.abs(lib.coarse.chosen.eRatio - d3.eRatio), Math.abs(lib.coarse.chosen.MrRatio - d3.MrRatio), Math.abs(lib2.coarse.chosen.eRatio - dm2.eRatio), Math.abs(lib2.coarse.chosen.MrRatio - dm2.MrRatio));
  check("a toe from the one solution at a unit toe equals a lattice solved at that toe (+3 and −2 deg)", err < 1e-10, `largest difference ${g(err)}; +3: e ${f(d3.eRatio)}, Mr ${f(d3.MrRatio)}`);
  // the most a system of this outline can give: the optimum loading over the same lifting elements
  const outline = solveNonplanar([wingSurface(WING, WINGLET_ROWS[1].wing, 4), wingletSurface(WING, { height: 1 }, WINGLET_ROWS[1].tip, 4)]);
  const els = outline.rows.flatMap((r) => elementsAlong([[r.ya / WING.b2, r.za / WING.b2], [r.yb / WING.b2, r.zb / WING.b2]]));
  const eOpt = optimumLoading(els, WING.AR, CLc).e;
  const eMax = Math.max(...W0.scan.map((p) => p.eRatio * W0.base.e));
  check("no toe gives more span efficiency than the optimum loading of the same outline (Munk's theorem, Blackwell eq. 28)", eMax < eOpt && eMax > 1.05 * W0.base.e,
    `best of the scan ${f(eMax)}, optimum ${f(eOpt)}, wing alone ${f(W0.base.e)}`);
  const same = wingWinglet({ ...SR, nLimit: 1 }), toed = wingWinglet(SR, { toeDeg: 3 }), toed1 = wingWinglet({ ...SR, nLimit: 1 }, { toeDeg: 3 });
  const CLdep = Math.abs(same.chosen.MrRatio - W0.chosen.MrRatio), CLdepToe = Math.abs(toed1.chosen.MrRatio - toed.chosen.MrRatio);
  check("with no toe and no twist the root bending moment ratio does not depend on the lift coefficient; with a toe it does",
    CLdep < 1e-12 && CLdepToe > 1e-3, `toe 0: ${g(CLdep)} between CL ${f(SR.CLcruise, 3)} and ${f(W0.CLdesign, 3)}; toe +3: ${f(CLdepToe, 4)}`);
  check("the tip extension set against the winglet has its root bending moment, and its length is inside the line's",
    W0.extension && Math.abs(W0.extension.MrRatio - W0.chosen.MrRatio) < 1e-9 && W0.extension.d > 0 && W0.extension.d <= EXTENSION_FRACTIONS.at(-1) * WING.b2
    && W0.coarse.extension && Math.abs(W0.coarse.extension.MrRatio - W0.coarse.chosen.MrRatio) < 1e-9,
    `d ${f(W0.extension?.d)} m (${f(100 * W0.extension?.d / WING.b2, 2)} % of the semispan), Mr ${f(W0.extension?.MrRatio, 6)} = ${f(W0.chosen.MrRatio, 6)}`);
  // the span loading the page draws: the wing's rows from 0 to 1, then the winglet's up its length; Blackwell's eq. 22
  // on those loads and the rows' widths and slopes gives back the cruise lift coefficient
  const fineRows = WINGLET_ROWS[1], wlt = W0.spanLoad.with.filter((p) => p.surface === 1), wng = W0.spanLoad.with.filter((p) => p.surface === 0);
  const lenW = W0.winglet.height / Math.cos(WHITCOMB_WINGLET.cantDeg * D), sin15 = Math.sin(WHITCOMB_WINGLET.cantDeg * D);
  const CLof = (pts, wl) => pts.reduce((a, p) => a + 2 * p.x * (p.surface === 0 ? 0.5 / fineRows.wing : (wl ? 0.5 * lenW / (fineRows.tip * WING.b2) : 0)) * (p.surface === 0 ? 1 : sin15), 0);
  const sOK = wng.length === fineRows.wing && wlt.length === fineRows.tip && wng.every((p, k) => Math.abs(p.s - (k + 0.5) / fineRows.wing) < 1e-12)
    && wlt.every((p, k) => Math.abs(p.s - (1 + (k + 0.5) * lenW / (fineRows.tip * WING.b2))) < 1e-12) && W0.spanLoad.without.length === fineRows.wing;
  const CLw = CLof(W0.spanLoad.with, true), CLo = CLof(W0.spanLoad.without, false);
  check("the span loading the page draws: the wing's rows out to 1, the winglet's up its length; its loads give the cruise lift coefficient (Blackwell eq. 22)",
    sOK && Math.abs(CLw - SR.CLcruise) < 1e-9 && Math.abs(CLo - SR.CLcruise) < 1e-9, `${wng.length} + ${wlt.length} rows, last at ${f(wlt.at(-1)?.s)}; CL ${f(CLw, 6)} and ${f(CLo, 6)} for ${f(SR.CLcruise, 6)}`);
  check("the line of tip extensions starts at the wing alone and rises in both ratios", W0.curve[0].d === 0 && W0.curve[0].eRatio === 1 && W0.curve[0].MrRatio === 1
    && W0.curve.length === 1 + EXTENSION_FRACTIONS.length && W0.curve.every((p, i) => i === 0 || (p.eRatio > W0.curve[i - 1].eRatio && p.MrRatio > W0.curve[i - 1].MrRatio)),
    W0.curve.map((p) => `${f(p.MrRatio, 3)}/${f(p.eRatio, 3)}`).join(" "));
}

console.log("\n4. TP-1020's findings, on the sized wing");
{
  const H = WINGLET_HEIGHTS.map((height) => wingWinglet(SR, { height }));
  check("the winglet beats a tip extension of the same root bending moment at every height offered (TP-1020 conclusion 1)",
    H.every((r) => r.merit > 1 && r.extension), H.map((r) => `${r.height}: ${f(r.merit, 2)}`).join(", "));
  check("both the gain and the root bending moment rise with the winglet's height (conclusion 6)",
    H.every((r, i) => i === 0 || (r.chosen.eRatio > H[i - 1].chosen.eRatio && r.chosen.MrRatio > H[i - 1].chosen.MrRatio)),
    H.map((r) => `${f(r.chosen.eRatio, 3)}/${f(r.chosen.MrRatio, 3)}`).join(" "));
  check("toe-in raises the root bending moment (conclusion 2), and the best toe is inside the scan", W0.scan.every((p, i) => i === 0 || p.MrRatio > W0.scan[i - 1].MrRatio)
    && W0.best.toeDeg > WINGLET_TOES[0] && W0.best.toeDeg < WINGLET_TOES.at(-1), `best ${W0.best.toeDeg} deg, Mr ${W0.scan.map((p) => f(p.MrRatio, 3)).join("/")}`);
  // the panel says a twisted wing would gain less: 3 deg of washout on the same wing, with and without the winglet
  const rows = WINGLET_ROWS[0], CLc = SR.CLcruise, wash = (s) => ({ ...s, eps0: 0, eps1: -3 * D });
  const e = (surfs) => { const sol = solveNonplanar(surfs); return nonplanarCoefficients(sol, { ...REF, alpha: alphaForCL(sol, REF, CLc) }).e; };
  const flat = e([wingSurface(WING, rows.wing, rows.nc), wingletSurface(WING, {}, rows.tip, rows.nc)]) / e([wingSurface(WING, rows.wing, rows.nc)]);
  const twisted = e([wash(wingSurface(WING, rows.wing, rows.nc)), wingletSurface(WING, {}, rows.tip, rows.nc)]) / e([wash(wingSurface(WING, rows.wing, rows.nc))]);
  check("washout lowers the winglet's gain, as the panel says (conclusion 4)", twisted < flat - 0.01, `e ratio ${f(flat)} untwisted, ${f(twisted)} with 3 deg of washout`);
}

console.log("\n5. The default design, every winged layout, the refusals");
{
  /* re-pinned CHG-137: the default now flies sized winglets, so its sized wing moved (S 17.39 -> 17.38 m^2) */
  const PIN = { eRatio: 1.1812555673487857, MrRatio: 1.0381901239470368, d: 0.2645293700244995, merit: 2.1231464259897606 };
  check("the default design: span efficiency, root bending moment, the equal-moment extension and the merit, pinned",
    Math.abs(W0.chosen.eRatio - PIN.eRatio) < 1e-9 && Math.abs(W0.chosen.MrRatio - PIN.MrRatio) < 1e-9 && Math.abs(W0.extension.d - PIN.d) < 1e-9 && Math.abs(W0.merit - PIN.merit) < 1e-9,
    `e ${f(W0.chosen.eRatio, 6)}, Mr ${f(W0.chosen.MrRatio, 6)}, d ${f(W0.extension?.d, 6)} m, merit ${f(W0.merit, 4)}`);
  const winged = Object.keys(CONFIG_DEFAULTS).map((k) => [k, runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: k }, null))]).filter(([, s]) => sizedWingOf(s));
  const res = winged.map(([k, s]) => [k, wingWinglet(s)]);
  check("on every winged layout the two lattices agree within 0.002 in the span efficiency ratio and 0.005 in the moment ratio",
    res.length >= 3 && res.every(([, r]) => r.status === "ok" && Math.abs(r.change.eRatio) < 0.002 && Math.abs(r.change.MrRatio) < 0.005 && r.chosen.eRatio > 1 && r.chosen.MrRatio > 1),
    res.map(([k, r]) => `${k} ${f(r.chosen?.eRatio, 3)} (${g(r.change?.eRatio)}) ${f(r.chosen?.MrRatio, 3)} (${g(r.change?.MrRatio)})`).join("; "));
  const mc = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null));
  check("refused: no wing, a cruise Mach number of 0.7 or more, no cruise lift coefficient, no limit load factor",
    wingletRequest(mc).status === "no-wing" && wingWinglet(null).status === "no-wing" && wingletRequest({ ...SR, Mach: 0.7 }).status === "mach"
    && wingletRequest({ ...SR, Mach: 0.6999 }).status === "ok" && wingletRequest({ ...SR, CLcruise: null }).status === "no-loads"
    && wingletRequest({ ...SR, nLimit: undefined }).status === "no-loads" && wingletRequest({ ...SR, CLcruise: 0 }).status === "no-loads");
  check("the request's key changes with the wing and the loads, and is the same for the same design",
    wingletRequest(SR).key === wingletRequest({ ...SR }).key && wingletRequest({ ...SR, bWing: SR.bWing * 1.01 }).key !== wingletRequest(SR).key
    && wingletRequest({ ...SR, nLimit: SR.nLimit + 0.1 }).key !== wingletRequest(SR).key && wingletRequest({ ...SR, CLcruise: SR.CLcruise * 1.01 }).key !== wingletRequest(SR).key);
}

console.log("\n6. The worker");
{
  const sent = [];
  globalThis.self = { postMessage: (m) => sent.push(m) };
  await import(pathToFileURL(join(ROOT, "src/panels/wing-winglet-worker.js")).href);
  const job = { SR: Object.fromEntries(["Swing", "bWing", "Cr_", "Ct_", "Mach", "CLcruise", "nLimit"].map((k) => [k, SR[k]])), height: 1.25, toeDeg: 2 };
  const want = wingWinglet(SR, { height: 1.25, toeDeg: 2 });
  globalThis.self.onmessage({ data: { job } });
  globalThis.self.onmessage({ data: {} });
  check("it sends back the library's result for the job, and an error for a message with no job",
    sent.length === 2 && sent[0].type === "done" && JSON.stringify(sent[0].result) === JSON.stringify(want) && want.height === 1.25 && want.toeDeg === 2
    && JSON.stringify(want) !== JSON.stringify(W0) && sent[1].type === "error" && typeof sent[1].message === "string",
    `${sent.map((m) => m.type).join(", ")}; height 1.25 c_t, toe +2 deg`);
  check("what it sends can cross to the page (no functions, nothing that will not clone)", JSON.stringify(structuredClone(sent[0].result)) === JSON.stringify(want),
    `${JSON.stringify(want).length} characters`);
}

console.log("\n7. The view");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".wing-winglet-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs"), at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, `export { WingAeroTab } from ${at("src/tabs/WingAeroTab.jsx")};\nexport { WingletPanel } from ${at("src/panels/WingletPanel.jsx")};`);
  // the panel's run starts from globalThis.__wlt when it is given: a finished run, as the worker would send it
  const seed = { name: "seed", setup(b) { b.onLoad({ filter: /WingletPanel\.jsx$/ }, (a) => {
    const s = readFileSync(a.path, "utf8"), from = 'const [run, setRun] = useState({ state: "idle" });';
    if (s.split(from).length !== 2) throw new Error("the panel's run state is not where the gate seeds it");
    return { contents: s.replace(from, 'const [run, setRun] = useState(globalThis.__wlt ?? { state: "idle" });'), loader: "jsx" };
  }); } };
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", plugins: [seed],
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const M = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const noop = () => {}, SI = makeUnits(false), IMP = makeUnits(true);
  const tab = (U) => renderToStaticMarkup(React.createElement(M.WingAeroTab, { SR, params: { ...DEFAULT_PARAMS }, U, TTP: {}, tab: 2, customAFData: null, customAFError: null,
    customAirfoilInput: "", setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
  const panel = (sr, U = SI, run = null) => { globalThis.__wlt = run; try { return renderToStaticMarkup(React.createElement(M.WingletPanel, { SR: sr, U })); } finally { globalThis.__wlt = null; } };
  const html = tab(SI), t = text(html);
  check("the panel is on the Wing & Aero tab, once, after the wing on a vortex lattice", (html.match(/data-wlt="panel"/g) || []).length === 1
    && html.indexOf('data-wlt="panel"') > html.indexOf('data-wl="panel"') && html.indexOf('data-wl="panel"') > 0);
  const idle = text(panel(SR));
  check("before a run: the winglet scaled to the tip chord, both lift coefficients, five heights, nine toes, the button, and no result",
    idle.includes(`c t = ${SI.len(WING.ct)} m`) && idle.includes(SR.CLcruise.toFixed(3)) && idle.includes((SR.nLimit * SR.CLcruise).toFixed(3))
    && (panel(SR).match(/<option /g) || []).length === WINGLET_HEIGHTS.length + WINGLET_TOES.length && idle.includes("Put the winglet on")
    && !panel(SR).includes('data-wlt="result"') && !/NaN|undefined/.test(t), idle.slice(0, 90));
  const done = { state: "done", result: W0 }, hS = panel(SR, SI, done), hI = panel(SR, IMP, done), tS = text(hS), tI = text(hI);
  const row = (h, k) => text((new RegExp(`<tr data-wlt-row="${k}">([\\s\\S]*?)</tr>`).exec(h) ?? [])[1] ?? "");
  const pc = (r, d = 1) => `${r >= 1 ? "+" : "−"}${Math.abs(100 * (r - 1)).toFixed(d)} %`;
  check("a finished run: its rows print the library's numbers",
    row(hS, "e").includes(`1 ${W0.chosen.eRatio.toFixed(4)} ${pc(W0.chosen.eRatio)}`) && !hS.includes(W0.base.e.toFixed(4))
    && row(hS, "cdi").includes(`1 ${(1 / W0.chosen.eRatio).toFixed(4)} ${pc(1 / W0.chosen.eRatio)}`)
    && row(hS, "mr").includes(`1 ${W0.chosen.MrRatio.toFixed(4)} ${pc(W0.chosen.MrRatio, 2)}`), `${row(hS, "e")} | ${row(hS, "mr")}`);
  check("and says what the extension of the same root bending moment is and gains, in the page's units",
    tS.includes(`is ${SI.len(W0.extension.d)} m each side`) && tI.includes(`is ${IMP.len(W0.extension.d)} ft each side`)
    && tS.includes(`the winglet's gain is ${W0.merit.toFixed(2)} times the extension's`) && tI.includes(`height ${IMP.len(W0.winglet.height)} ft`)
    && tS.includes(`${SI.area(W0.winglet.area)} m² each side`) && hS.includes('data-wlt="chart-merit"') && hS.includes('data-wlt="chart-load"') && !/NaN|undefined/.test(tS + tI));
  const other = panel({ ...SR, bWing: SR.bWing * 1.02 }, SI, done);
  check("a run for another wing is not shown as this one's", text(other).includes("The wing has changed since this was computed") && !other.includes('data-wlt="result"'));
  const mc = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null));
  check("the refusals, each in words", text(panel(mc)).includes("no wing") && text(panel({ ...SR, Mach: 0.75 })).includes("Mach number is 0.75")
    && text(panel({ ...SR, nLimit: null })).includes("no limit load factor") && !panel(mc).includes("<select"));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log(`\nWINGLET GATE: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
