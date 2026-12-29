#!/usr/bin/env node
/* =====================================================================
   THE WIND TUNNEL'S SECTION IN FLIGHT — GATE (CHG-119)
   =====================================================================
   The block under the Wind tunnel tab's controls (src/panels/
   WindTunnelForces.jsx, worded by src/lib/wind-tunnel-forces.js): the
   tunnel's section at the tunnel's angle at the sized wing's cruise
   Reynolds and Mach numbers, from the app's viscous panel method
   (engine/section-flow, the port of mfoil), with the pressure along the
   chord that polar.js now returns when asked (`pressureAt`). What it
   proves:

   1. THE SOLVER'S PRESSURE. Asked for the pressure at an angle, the
      polar is otherwise the same to the last bit, and without the option
      it has no pressure at all. The pressure is the solver's own: summed
      round the surface by the panel rule the solver's calcForce uses,
      written out again here, it gives the row's lift and moment
      coefficients to 1e-9; it is 1 at the stagnation point less than a
      hundredth off (Mach 0.2 adds M^2/4 = 0.01); there is one value per
      node; an angle never solved, or not converged, gives none.
   2. THE JOBS. The flight condition is the sizing's own (Re_, Mach,
      drv.qCr, drv.rhoCr, MAC; qCr = rhoCr vCruise^2 / 2), the free-stream turbulence
      the guided polar's default, the XFOIL primer's "average wind tunnel";
      a design without a wing gets no job and says why. The angle is
      reached in 2 degree steps from 0; the sweep is the turntable's range
      in 2 degree steps; a NACA section goes by its digits, a file section
      by its points.
   3. THE READINGS. The surface splits at its foremost node into an upper
      side (the higher) and a lower one, each from the leading edge back,
      in chords; the numbers shown are the row's own; the lift per metre
      of span is cl q c; the peak suction is the lowest Cp and where it
      is; the stall is where the converged lift is highest with a fall
      after it, and an angle with no solution is named and left out.
   4. ON THE PAGE. Rendered as App renders the tab: the block once, under
      the controls and over the notes, its source line and the flight
      condition, the three charts, and before the browser has solved
      anything a line that it is computing, with no number; a design
      without a wing gets the sentence why and no chart.
   5. IN THE SOURCE. One worker per job (the Wing & Aero polar's),
      started after a pause and ended when the angle or the section
      changes; nothing an ended job sends is used; a result is shown only
      for the inputs it was computed for; the readouts are the row at the
      tunnel's angle; a NACA section reaches the solver by its digits.
   6. PURE. The wording file imports only the tunnel's and the guided
      polar's constants, and touches no page, worker or React.
   MUTANTS. Seventeen defects, each put back in a copy of the source, must
   each fail the gate.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const uncomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const POLAR = "src/engine/section-flow/polar.js", LIB = "src/lib/wind-tunnel-forces.js", PANEL = "src/panels/WindTunnelForces.jsx",
  TUNNEL = "src/panels/WindTunnelPanel.jsx", WORKER = "src/panels/section-flow-worker.js";

const { build } = await import("esbuild");
const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const dir = mkdtempSync(join(ROOT, "node_modules", ".wt-forces-"));
const at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { computePolar } from ${at(POLAR)};\nexport * as F from ${at(LIB)};\n`
  + `export { AIR_CHOICES, DEFAULT_AIR } from ${at("src/lib/section-polar.js")};\nexport { ANGLES } from ${at("src/lib/wind-tunnel.js")};\n`
  + `export { WindTunnelTab } from ${at("src/tabs/WindTunnelTab.jsx")};\n`);
let nBuild = 0;
async function built(mutant) {
  const out = join(dir, `o${nBuild++}.mjs`);
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: out, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "error", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    nodePaths: [join(ROOT, "node_modules")],
    plugins: mutant ? [{ name: "mutant", setup(b) {
      const file = join(ROOT, mutant.file).replace(/\\/g, "/");
      const leaf = mutant.file.split("/").pop().replace(/\./g, "\\.");
      b.onLoad({ filter: new RegExp(`${leaf}$`) }, (args) => {
        if (args.path.replace(/\\/g, "/") !== file) return undefined;
        return { contents: mutated(mutant), loader: mutant.file.endsWith(".jsx") ? "jsx" : "js", resolveDir: dirname(file) };
      });
    } }] : [],
  });
  return import(pathToFileURL(out).href);
}
function mutated(mutant) {
  const src = read(mutant.file), m = mutant.edit(src);
  if (m === src) throw new Error(`mutant did not apply: ${mutant.label}`);
  return m;
}
const sourceOf = (mutant) => (f) => (mutant && mutant.file === f ? mutated(mutant) : read(f));

/* The flight condition the solver checks run at (NACA 2412 at Reynolds number 6.2 million, Mach 0.2: measured, a fresh
   start at 6 degrees finds no solution there and the path from 0 does) and the sized designs the page checks use. */
const RUN = { naca: "2412", Re: 6.2e6, Ma: 0.2, ncrit: 9 };
const SR = runSizing(engineInputs({ ...DEFAULT_PARAMS }, null));
const WINGLESS = runSizing(engineInputs({ ...DEFAULT_PARAMS, configType: "multicopter" }, null));
const close = (a, b, tol) => Math.abs(a - b) <= tol;

/* The panel rule of the solver's calcForce (solver.js), written out again: cl and cm about (0.25, 0) from the nodes' cp. */
function integrate(p) {
  const a = p.alpha * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), N = p.x.length, X = p.x, Z = p.z, c = p.chord;
  let cl = 0, cm = 0;
  for (let i0 = 1; i0 <= N; i0++) {
    const i = i0 === N ? 0 : i0, ip = i0 - 1;
    const dxx = X[i] - X[ip], dzz = Z[i] - Z[ip], dx = -dxx * ca - dzz * sa;
    const d1 = dxx * (X[ip] - 0.25) + dzz * Z[ip], d2 = dxx * (X[i] - 0.25) + dzz * Z[i], c1 = p.cp[ip], c2 = p.cp[i];
    cl += dx * 0.5 * (c1 + c2);
    cm += c1 * d1 / 3 + c1 * d2 / 6 + c2 * d1 / 6 + c2 * d2 / 3;
  }
  return { cl: cl / c, cm: cm / (c * c) };
}

/* ── 1. the solver's pressure ─────────────────────────────────────────── */
function solverChecks(mod) {
  const bad = [], F = mod.F, path = [0, 2, 4, 6];
  const withP = mod.computePolar({ ...RUN, alphas: path, pressureAt: 6 }), without = mod.computePolar({ ...RUN, alphas: path });
  const p = withP.pressure, row = withP.rows.find((r) => r.alpha === 6);
  if (JSON.stringify(withP.rows) !== JSON.stringify(without.rows)) bad.push("solver: the rows change when the pressure is asked for");
  if ("pressure" in without) bad.push("solver: a polar not asked for the pressure has one");
  if (!p || !row?.converged) { bad.push("solver: no pressure, or no converged row, at 6 degrees"); return { bad, p: null, row: null }; }
  if (p.alpha !== 6 || p.chord !== 1) bad.push(`solver: the pressure is for ${p.alpha} degrees, chord ${p.chord}`);
  if (!(p.x.length === 200 && p.z.length === 200 && p.cp.length === 200)) bad.push(`solver: ${p.x.length}, ${p.z.length}, ${p.cp.length} values, not one per node (200)`);
  const I = integrate(p);
  if (!(close(I.cl, row.cl, 1e-9) && close(I.cm, row.cm, 1e-9))) bad.push(`solver: summed round the surface, cl ${I.cl.toFixed(6)} and cm ${I.cm.toFixed(6)}, the row ${row.cl.toFixed(6)} and ${row.cm.toFixed(6)}`);
  const top = Math.max(...p.cp);
  if (!(top > 0.99 && top < 1.03)) bad.push(`solver: the stagnation Cp is ${top.toFixed(4)}`);
  const never = mod.computePolar({ ...RUN, alphas: [0], pressureAt: 3 }), fresh = mod.computePolar({ ...RUN, alphas: [6], pressureAt: 6 });
  if (never.pressure !== null) bad.push("solver: an angle never solved has a pressure");
  if (fresh.rows[0].converged || fresh.pressure !== null) bad.push("solver: an angle with no solution has a pressure (or the fresh start at 6 degrees converged: the check needs another case)");
  return { bad, p, row, detail: `NACA 2412, Re 6.2 million, Mach 0.2, 6°: cl ${row.cl.toFixed(4)} (summed ${I.cl.toFixed(4)}), cm ${row.cm.toFixed(4)} (summed ${I.cm.toFixed(4)}), stagnation Cp ${top.toFixed(4)}` };
}

/* ── 2. the jobs ──────────────────────────────────────────────────────── */
function jobChecks(mod) {
  const bad = [], F = mod.F, need = (ok, label) => { if (!ok) bad.push(`jobs: ${label}`); };
  const avg = mod.AIR_CHOICES.find((a) => a.id === "average-tunnel");
  need(mod.DEFAULT_AIR === "average-tunnel" && avg.ncrit === 9 && F.FORCE_NCRIT === 9, `the turbulence N is ${F.FORCE_NCRIT}, not the primer's average wind tunnel's 9`);
  const flow = F.forceFlow(SR);
  need(flow.ok && flow.Re === SR.Re_ && flow.Ma === SR.Mach && flow.ncrit === 9 && flow.q === SR.drv.qCr && flow.rho === SR.drv.rhoCr && flow.chord === SR.MAC, "the flight condition is not the sizing's");
  need(SR.Re_ > 1e5 && close(SR.drv.qCr, 0.5 * SR.drv.rhoCr * SR.drv.inp.vCruise ** 2, 1e-9 * SR.drv.qCr) && SR.MAC > 0, "the sizing's cruise dynamic pressure is not rhoCr vCruise^2 / 2");
  const none = F.forceFlow(WINGLESS);
  need(!(WINGLESS.Re_ > 0) && none.ok === false && none.why === "This design has no wing, so there is no flight Reynolds number to compute the section at.", "a design without a wing is not told why");
  const paths = [[6, [0, 2, 4, 6]], [6.5, [0, 2, 4, 6, 6.5]], [-3, [0, -2, -3]], [0, [0]], [2, [0, 2]], [-10, [0, -2, -4, -6, -8, -10]]];
  for (const [a, want] of paths) need(JSON.stringify(F.anglePath(a)) === JSON.stringify(want), `the path to ${a} is ${JSON.stringify(F.anglePath(a))}`);
  const sweep = F.sweepAngles();
  need(sweep.length === 18 && sweep[0] === mod.ANGLES.min && sweep.at(-1) === 24 && sweep.every((v, i) => i === 0 || v - sweep[i - 1] === 2) && sweep.at(-1) <= mod.ANGLES.max, `the sweep is ${sweep.join(", ")}`);
  const naca = { ok: true, label: "NACA 2412", digits: "2412", x: [1, 0, 1], z: [0, 0, 0] }, file = { ok: true, label: "my.dat", x: [1, 0.5, 0, 0.5, 1], z: [0, 0.05, 0, -0.05, 0] };
  const j = F.angleJob(naca, 6.5, flow), k = F.angleJob(file, -3, flow), s = F.sweepJob(naca, flow);
  need(j.naca === "2412" && j.name === "NACA 2412" && !("x" in j) && j.Re === flow.Re && j.Ma === flow.Ma && j.ncrit === 9 && j.pressureAt === 6.5 && JSON.stringify(j.alphas) === "[0,2,4,6,6.5]", "the angle's job for a NACA section");
  need(!("naca" in k) && JSON.stringify(k.x) === JSON.stringify(file.x) && JSON.stringify(k.z) === JSON.stringify(file.z) && k.name === "my.dat" && k.pressureAt === -3, "the angle's job for a file section");
  need(!("pressureAt" in s) && JSON.stringify(s.alphas) === JSON.stringify(sweep) && s.naca === "2412", "the sweep's job");
  return bad;
}

/* ── 3. the readings ──────────────────────────────────────────────────── */
function readingChecks(mod, p, row) {
  const bad = [], F = mod.F, need = (ok, label) => { if (!ok) bad.push(`readings: ${label}`); };
  /* a scripted diamond, chord 2: nodes from the trailing edge over the top to the nose and back under it */
  const dia = { alpha: 0, chord: 2, x: [2, 1, 0, 1, 2], z: [0, 0.2, 0, -0.2, 0], cp: [0.2, -0.9, 1, -0.3, 0.2] };
  const d = F.splitSurface(dia);
  need(JSON.stringify(d.upper) === JSON.stringify([{ x: 0, cp: 1 }, { x: 0.5, cp: -0.9 }, { x: 1, cp: 0.2 }])
    && JSON.stringify(d.lower) === JSON.stringify([{ x: 0, cp: 1 }, { x: 0.5, cp: -0.3 }, { x: 1, cp: 0.2 }]), `the diamond splits as ${JSON.stringify(d)}`);
  const flip = F.splitSurface({ ...dia, z: dia.z.map((v) => -v) });
  need(flip.upper[1].cp === -0.3 && flip.lower[1].cp === -0.9, "the higher side is not always the upper one");
  if (p) {
    const s = F.splitSurface(p), minOf = (q) => Math.min(...q.map((v) => v.cp));
    need(s.upper.length + s.lower.length === p.x.length + 1 && s.upper[0].x === 0 && s.lower[0].x === 0 && close(s.upper.at(-1).x, 1, 1e-3) && close(s.lower.at(-1).x, 1, 1e-3), "the solver's surface does not split into two sides from the nose to the trailing edge");
    need(minOf(s.upper) < minOf(s.lower) - 1, `at 6 degrees the upper side's suction (${minOf(s.upper).toFixed(2)}) is not the stronger`);
    const flow = { q: 1500, rho: 1.1, chord: 1.4 }, R = F.forceReadouts(row, p, flow);
    let k = 0;
    for (let i = 1; i < p.cp.length; i++) if (p.cp[i] < p.cp[k]) k = i;
    need(R && R.alpha === 6 && R.cl === row.cl && R.cd === row.cd && R.cm === row.cm && R.ld === row.cl / row.cd && R.xtrTop === row.xtrTop && R.xtrBot === row.xtrBot, "the numbers shown are not the row's");
    need(R && close(R.liftPerSpan, row.cl * 1500 * 1.4, 1e-9) && F.forceReadouts(row, p, { rho: 1.1, chord: 1.4 }).liftPerSpan === null, "the lift per metre of span is not cl q c");
    need(R && R.peak.cp === p.cp[k] && R.peak.x === (p.x[k] - Math.min(...p.x)) / p.chord && p.cp[k] < -1 && R.peak.x < 0.05, "the peak suction is not the lowest Cp and where it is");
    need(F.forceReadouts({ alpha: 6, converged: false }, p, flow) === null && F.forceReadouts(undefined, null, flow) === null, "an angle with no solution has numbers");
  }
  const rows = (pairs) => pairs.map(([alpha, cl]) => (cl === null ? { alpha, converged: false } : { alpha, converged: true, cl }));
  const stall = rows([[0, 0.2], [2, 0.4], [4, 0.6], [6, 0.5], [8, null]]), rising = rows([[0, 0.2], [2, 0.4], [4, 0.6], [6, null]]);
  const ps = F.liftPeak(stall), pr = F.liftPeak(rising);
  need(ps.alpha === 4 && ps.cl === 0.6 && ps.seen === true && pr.alpha === 4 && pr.seen === false && F.liftPeak(rows([[0, null]])) === null, "the stall is not where the converged lift is highest with a fall after it");
  need(F.peakSentence(ps, stall) === "The lift is greatest at 4.0° (lift coefficient 0.60) and falls after it: the section stalls there, at this Reynolds number. The solver found no solution at 8.0°; that angle is left out."
    && F.peakSentence(pr, rows([[-2, null], [0, 0.2], [2, 0.4], [4, 0.6], [6, null]])) === "The lift is still rising at 4.0°, the last angle the solver reached: no stall is seen in this sweep. The solver found no solution at −2.0°, 6.0°; those angles are left out."
    && F.peakSentence(null, []) === "No angle of the sweep converged, so there is no lift curve to show.", "the stall sentence");
  need(F.NO_ANGLE(-4.5) === "The solver found no solution at −4.5°, so no numbers are shown for this angle. Try an angle near it.", "the sentence for an angle with no solution");
  return bad;
}

/* ── 4. on the page ───────────────────────────────────────────────────── */
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
function pageChecks(mod) {
  const bad = [], F = mod.F, need = (ok, label) => { if (!ok) bad.push(`page: ${label}`); };
  const render = (sr) => renderToStaticMarkup(React.createElement(mod.WindTunnelTab, { SR: sr, params: DEFAULT_PARAMS, U: makeUnits(false), tab: 30 }));
  const html = render(SR), t = text(html), flow = F.forceFlow(SR);
  const n = html.split('data-wt="forces"').length - 1, iF = html.indexOf('data-wt="forces"'), iC = html.indexOf('data-wt="controls"'), iN = html.indexOf('data-wt="notes"');
  need(n === 1 && iC > 0 && iF > iC && iN > iF, `the block is on the page ${n} times, at ${iF} (controls ${iC}, notes ${iN})`);
  const block = iF > 0 ? text(html.slice(html.lastIndexOf("<div", iF), html.lastIndexOf("<div", iN))) : "";
  need(block.startsWith("The section in flight ") && block.includes(F.forceSource(flow)), "the heading or the source line");
  need(block.includes(`Dynamic pressure ${Math.round(flow.q).toLocaleString("en-US")} Pa · air density ${flow.rho.toFixed(3)} kg/m³ · mean chord ${flow.chord.toFixed(3)} m`), "the flight condition's line");
  need(block.includes("Computing the section at 6.0°…") && block.includes("Computing the lift curve…"), "before the browser solves anything, the lines that it is computing");
  need(["chart-cp", "chart-lift", "chart-drag"].every((c) => html.split(`data-wt="${c}"`).length === 2)
    && ["Pressure along the chord at 6.0°", "Lift against angle", "Drag against angle", "Upper surface", "Lower surface"].every((w) => block.includes(w)), "the three charts and the chart key");
  need(!/data-wt="force-/.test(html) && !/data-wt="forces-(no-angle|error)"/.test(html) && !/\b(NaN|undefined|Infinity|null)\b/.test(block), "a number, or a failure, before anything is solved");
  const wl = render(WINGLESS), wb = wl.indexOf('data-wt="forces"');
  need(wb > 0 && wl.split('data-wt="forces"').length === 2 && wl.includes('data-wt="forces-none"') && text(wl).includes(F.forceFlow(WINGLESS).why) && !wl.includes('data-wt="chart-cp"'), "a design without a wing: the sentence why and no chart");
  return bad;
}

/* ── 5. in the source ─────────────────────────────────────────────────── */
function sourceChecks(src) {
  const bad = [], f = uncomment(src(PANEL)), p = uncomment(src(TUNNEL)), w = uncomment(src(WORKER));
  const need = (ok, label) => { if (!ok) bad.push(`source: ${label}`); };
  need(/new Worker\(new URL\("\.\/section-flow-worker\.js", import\.meta\.url\), \{ type: "module" \}\)/.test(f) && /computePolar\(\{ \.\.\.job, onPoint:/.test(w), "a job goes to the Wing & Aero polar's worker, which passes it all to the solver");
  need(/const t = setTimeout\(\(\) => \{[\s\S]*?\}, FORCE_DELAY_MS\);\s*return \(\) => \{ clearTimeout\(t\); stop\(\); \};\s*\}, deps\);/.test(f), "a job starts after the pause and is ended when its inputs change");
  need(/w\.onmessage = \(e\) => \{\s*if \(over\) return;/.test(f) && /w\.onerror = \(e\) => \{ if \(over\) return;/.test(f), "nothing an ended job sends is used");
  need(/return sameDeps\(run\.deps, deps\) \? run : \{ state: "waiting", deps, done: 0, total: 0, rows: \[\] \};/.test(f)
    && (f.match(/r\.deps === deps/g) ?? []).length === 3, "a result is shown only for the inputs it was computed for");
  need(/useJob\(\(\) => \(ready \? angleJob\(section, angle, flow\) : null\), \[ready, section, angle, flow\]\)/.test(f)
    && /useJob\(\(\) => \(ready \? sweepJob\(section, flow\) : null\), \[ready, section, flow\]\)/.test(f), "the angle's job follows the angle and the section, the sweep the section");
  need(/const row = at\.state === "done" \? at\.rows\.find\(\(r\) => r\.alpha === angle\) : null;/.test(f) && /forceReadouts\(row, pressure, flow\)/.test(f), "the readouts are the row at the tunnel's angle");
  need(/<WindTunnelForces section=\{shown\} angle=\{angle\} SR=\{SR\} \/>/.test(p) && /return \{ ok: true, label: d\.label, digits: d\.digits, x: g\.x, z: g\.z \};/.test(p), "the tab gives it the section it holds, by its digits when it is a NACA one, and its angle");
  return bad;
}

/* ── 6. pure ──────────────────────────────────────────────────────────── */
function pureChecks(src) {
  const l = uncomment(src(LIB)), imports = [...l.matchAll(/^import [^;]* from "([^"]+)";/gm)].map((m) => m[1]);
  return JSON.stringify(imports) === JSON.stringify(["./wind-tunnel.js", "./section-polar.js"]) && !/\b(document|window|Worker|React|useState|self)\b/.test(l)
    ? [] : [`pure: the wording file imports ${imports.join(", ")} or touches the page`];
}

/* ── run ──────────────────────────────────────────────────────────────── */
try {
  const mod = await built(null), src = sourceOf(null);
  const S = solverChecks(mod);
  check(S.bad.length === 0, "the solver's pressure: the polar otherwise the same, summed round the surface it gives the row's cl and cm to 1e-9, stagnation Cp 1, one value per node, none where there is no solution", S.bad.join("; ") || S.detail);
  const J = jobChecks(mod);
  check(J.length === 0, "the jobs: the sizing's cruise Reynolds and Mach numbers, N 9 (the primer's average wind tunnel), the angle reached from 0 in 2° steps, the sweep -10° to 24°, a NACA section by its digits", J.join("; ")
    || `Re ${Math.round(SR.Re_).toLocaleString("en-US")}, Mach ${SR.Mach.toFixed(3)}, q ${SR.drv.qCr.toFixed(0)} Pa, MAC ${SR.MAC.toFixed(3)} m`);
  const Rb = readingChecks(mod, S.p, S.row);
  check(Rb.length === 0, "the readings: two sides from the nose in chords, the row's numbers, lift per span cl q c, the peak suction, the stall and the angles left out", Rb.join("; "));
  const P = pageChecks(mod);
  check(P.length === 0, "on the page: once, under the controls; the source line and flight condition; three charts; computing, with no number, until the browser has solved it; a wingless design told why", P.join("; "));
  const C = sourceChecks(src);
  check(C.length === 0, "in the source: the polar's worker, started after a pause and ended on a change; an ended job ignored; a result only for its own inputs; the row at the tunnel's angle", C.join("; "));
  const U = pureChecks(src);
  check(U.length === 0, "the wording file is pure", U.join("; "));

  console.log("\n-- mutants: each defect put back must fail --");
  const MUTANTS = [
    { label: "the pressure the inviscid one", file: POLAR, edit: (s) => s.replace("cp: Array.from(P.cp.slice(0, N))", "cp: Array.from(P.cpi.slice(0, N))"), want: "solver" },
    { label: "one node short", file: POLAR, edit: (s) => s.replace("x: Array.from(M.foil.x.slice(0, N))", "x: Array.from(M.foil.x.slice(0, N - 1))"), want: "solver" },
    { label: "the pressure kept at the first angle solved", file: POLAR, edit: (s) => s.replace("if (r.ok && A[i] === pressureAt) {", "if (r.ok && i === 0) {"), want: "solver" },
    { label: "a pressure on every polar", file: POLAR, edit: (s) => s.replace("if (pressureAt !== undefined) out.pressure = pressure;", "out.pressure = pressure;"), want: "solver" },
    { label: "the angle left off its own path", file: LIB, edit: (s) => s.replace("  if (angle !== 0) out.push(angle);\n", ""), want: "jobs" },
    { label: "the angle solved alone, from a fresh start", file: LIB, edit: (s) => s.replace("alphas: anglePath(angle), pressureAt: angle", "alphas: [angle], pressureAt: angle"), want: "jobs" },
    { label: "the turbulence not the primer's", file: LIB, edit: (s) => s.replace("export const FORCE_NCRIT = AIR_CHOICES.find((a) => a.id === DEFAULT_AIR).ncrit;", "export const FORCE_NCRIT = 11;"), want: "jobs" },
    { label: "the sides swapped", file: LIB, edit: (s) => s.replace("mean(a) >= mean(b) ? [a, b] : [b, a]", "mean(a) < mean(b) ? [a, b] : [b, a]"), want: "readings" },
    { label: "x not in chords", file: LIB, edit: (s) => s.replace(" / (pressure.chord > 0 ? pressure.chord : 1)", ""), want: "readings" },
    { label: "the peak the highest pressure", file: LIB, edit: (s) => s.replace("if (pressure.cp[i] < pressure.cp[k]) k = i;", "if (pressure.cp[i] > pressure.cp[k]) k = i;"), want: "readings" },
    { label: "the lift per span from the density", file: LIB, edit: (s) => s.replace("row.cl * flow.q * flow.chord", "row.cl * flow.rho * flow.chord"), want: "readings" },
    { label: "the stall counted over angles with no solution", file: LIB, edit: (s) => s.replace("const ok = (rows ?? []).filter((r) => r.converged).sort", "const ok = (rows ?? []).slice().sort"), want: "readings" },
    { label: "an old result shown for new inputs", file: PANEL, edit: (s) => s.replace('return sameDeps(run.deps, deps) ? run : { state: "waiting", deps, done: 0, total: 0, rows: [] };', "return run;"), want: "page" },
    { label: "the block not on the tab", file: TUNNEL, edit: (s) => s.replace("        <WindTunnelForces section={shown} angle={angle} SR={SR} />\n", ""), want: "page" },
    { label: "a job not ended when its inputs change", file: PANEL, edit: (s) => s.replace("return () => { clearTimeout(t); stop(); };", "return () => clearTimeout(t);"), want: "source" },
    { label: "an ended job's message used", file: PANEL, edit: (s) => s.replace("  w.onmessage = (e) => {\n    if (over) return;\n", "  w.onmessage = (e) => {\n"), want: "source" },
    { label: "the readouts the last row, not the tunnel's angle", file: PANEL, edit: (s) => s.replace("at.rows.find((r) => r.alpha === angle)", "at.rows.at(-1)"), want: "source" },
  ];
  let killed = 0;
  for (const m of MUTANTS) {
    const mm = m.want === "source" ? null : await built(m), src2 = sourceOf(m);
    const got = m.want === "solver" ? solverChecks(mm).bad : m.want === "jobs" ? jobChecks(mm) : m.want === "readings" ? readingChecks(mm, S.p, S.row)
      : m.want === "page" ? pageChecks(mm) : sourceChecks(src2);
    const ok = got.length > 0;
    if (ok) killed++;
    console.log(`  ${ok ? "killed" : "LIVED "}  ${m.label}${ok ? `: ${got[0].slice(0, 120)}` : ""}`);
  }
  check(killed === MUTANTS.length && MUTANTS.length === 17, `all ${MUTANTS.length} mutants fail the gate`, `${killed} of ${MUTANTS.length} killed`);
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  FAIL: ${f}`); process.exit(1); }
