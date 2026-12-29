#!/usr/bin/env node
/* =====================================================================
   THE CALM RULE — GATE (CHG-120)
   =====================================================================
   The lattice's calm rule (src/engine/flow-lbm/d2q9.js, option calm):
   outside the box that holds the body's cells, widened on every side,
   the energy moment, its square and the two energy fluxes relax at a
   rate r of their own while the two shear moments keep 1/tau. The Wind
   tunnel tab sets it half a chord round the section (src/lib/
   wind-tunnel.js, CALM_SHARE) so that the pressure waves a start sends
   along the tunnel die out. What it proves:

   1. THE RULE, cell by cell. At a node of a disturbed flow, through one
      step: mass and momentum are kept; of f - f_eq the two shear
      moments come out multiplied by 1 - 1/tau and the energy, its
      square and the two energy fluxes by 1 - r; the plain rule
      multiplies all six by 1 - 1/tau. On both of the solver's pulls.
   2. WHERE IT APPLIES. On exactly the flow cells outside the body's box
      widened by the margin; on every flow cell when there is no body; on
      none when it is off; found again when the body moves.
   3. THE TWO VISCOSITIES, measured. A standing sound wave between the
      smooth walls dies (nu + nu_B)/(2 nu) times as fast as under the
      plain rule, nu_B = (2/r - 1)/6 (Lin, Scalo and Hesselink, arXiv
      1707.05876, A12), at r = 1 and at r = 1.5; a shear wave dies at the
      same rate under both, nu k^2, within 0.5 % (measured 0.15 %: the
      rule's other rates reach the shear wave only at higher order in k).
   4. THE TUNNEL as the page starts it (288 x 120, NACA 2412 at 6
      degrees, Reynolds number 1,000, through the worker's session), with
      the page's margin and with none: the pressure ahead of the section
      is less than half as unsettled over the first five chords, under
      0.03 from eight to twelve (the plain rule's is over 0.05 there);
      the lift and drag over chords 16 to 20 within 1 % of the plain
      rule's, and the lift steadier; the upright streaks by the inlet
      in the vorticity weaker; and after a turn to 20 degrees the
      pressure ahead again less unsettled.
   5. THE CYLINDER BENCHMARK, by flow-lbm section 4's own code (read from
      that file, so the two cannot drift): with the rule half a diameter
      round the cylinder, as the tunnel sets it half a chord round the
      section, none of the five figures the page quotes moves by half a
      point.
   6. ON THE PAGE. The plan's margin on every lattice; the page sends it
      to the worker and the session hands it to the lattice; the method
      text and the pressure note say what sections 4 and 5 measure.
   MUTANTS. Fourteen defects, each put back in a copy of the source, must
   each fail the gate.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const uncomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const SOLVER = "src/engine/flow-lbm/d2q9.js", SESSION = "src/engine/flow-lbm/session.js", PLAN = "src/lib/wind-tunnel.js", PANEL = "src/panels/WindTunnelPanel.jsx";
const e2 = (v) => v.toExponential(2), f3 = (v) => v.toFixed(3), f4 = (v) => v.toFixed(4);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

const { build } = await import("esbuild");
const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const dir = mkdtempSync(join(ROOT, "node_modules", ".flow-calm-"));
const at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export * as D from ${at(SOLVER)};\nexport * as P from ${at("src/engine/flow-lbm/picture.js")};\n`
  + `export { createSession } from ${at(SESSION)};\nexport * as W from ${at(PLAN)};\nexport { nacaPoints } from ${at("src/engine/section-flow/geometry.js")};\n`
  + `export { WindTunnelMethod, PRESSURE_NOTE } from ${at(PANEL)};\n`);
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

/* ── 1. The rule, cell by cell ─────────────────────────────────────────
   The nine moments, rows of Lin, Scalo and Hesselink's matrix M as functions of the velocity c: 1, cx, cy; the energy
   3c^2 - 4; its square 4.5 c^4 - 10.5 c^2 + 4; the energy fluxes (3c^2 - 5) cx and (3c^2 - 5) cy; the shear moments
   cx^2 - cy^2 and cx cy. */
const momentRows = (D) => {
  const r = { rho: [], jx: [], jy: [], e: [], eps: [], qx: [], qy: [], pxx: [], pxy: [] };
  for (let i = 0; i < 9; i++) {
    const cx = D.CX[i], cy = D.CY[i], c2 = cx * cx + cy * cy;
    r.rho.push(1); r.jx.push(cx); r.jy.push(cy); r.e.push(3 * c2 - 4); r.eps.push(4.5 * c2 * c2 - 10.5 * c2 + 4);
    r.qx.push((3 * c2 - 5) * cx); r.qy.push((3 * c2 - 5) * cy); r.pxx.push(cx * cx - cy * cy); r.pxy.push(cx * cy);
  }
  return r;
};
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
/* A lattice with nothing at rest in it: density and velocity waves placed on every cell, then three steps, so that
   every moment of f - f_eq is under way. tau 0.8 (1 - 1/tau = -0.25). */
const disturbed = (D, opts) => {
  const nx = 24, ny = 12, L = D.createD2Q9({ nx, ny, tau: 0.8, sides: "slip", outlet: "pressure", farSpeed: 0, ...opts });
  L.reset();
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const a = 2 * Math.PI * x / nx, b = Math.PI * (y + 0.5) / ny;
    L.place(y * nx + x, 1 + 0.01 * Math.sin(a) * Math.cos(b), 0.02 * Math.cos(a) * Math.cos(b) + 0.005 * Math.sin(2 * a), 0.015 * Math.sin(a) * Math.sin(b));
  }
  for (let k = 0; k < 3; k++) L.step();
  return L;
};
/* Through one step at an inner node: the populations it pulls are its neighbours' (p_i at n is f_i at n - c_i). */
const throughStep = (D, R, L, n) => {
  const f = [];
  for (let i = 0; i < 9; i++) f.push(L.populations(n - D.CX[i] - D.CY[i] * L.nx)[i]);
  L.step();
  const out = L.populations(n), r = dot(f, R.rho), eq = D.equilibrium(r, dot(f, R.jx), dot(f, R.jy), new Float64Array(9));
  return { f, out, neq: f.map((v, i) => v - eq[i]), after: out.map((v, i) => v - eq[i]) };
};
const ruleChecks = (M) => {
  const D = M.D, R = momentRows(D), bad = [], rows = [];
  const cases = [
    { label: "plain", opts: {}, shear: -0.25, other: -0.25 },
    { label: "calm r 1", opts: { calm: 0 }, shear: -0.25, other: 0 },
    { label: "calm r 1.5", opts: { calm: 0, calmRate: 1.5 }, shear: -0.25, other: -0.5 },
    { label: "calm r 1, general pull", opts: { calm: 0, plain: true }, shear: -0.25, other: 0 },
  ];
  for (const c of cases) {
    const L = disturbed(D, c.opts), s = throughStep(D, R, L, 6 * L.nx + 12);
    let worst = 0, least = Infinity;
    for (const k of ["rho", "jx", "jy"]) worst = Math.max(worst, Math.abs(dot(s.out, R[k]) - dot(s.f, R[k])));
    for (const k of ["pxx", "pxy", "e", "eps", "qx", "qy"]) {
      const was = dot(s.neq, R[k]), now = dot(s.after, R[k]), want = (k === "pxx" || k === "pxy" ? c.shear : c.other) * was;
      worst = Math.max(worst, Math.abs(now - want)); least = Math.min(least, Math.abs(was));
    }
    rows.push(`${c.label}: worst ${e2(worst)}, smallest moment before ${e2(least)}`);
    if (!(worst < 1e-15 && least > 1e-8)) bad.push(`${c.label}: worst ${e2(worst)}, smallest moment ${e2(least)}`);
  }
  return { bad, rows };
};

/* ── 2. Where it applies ──────────────────────────────────────────────── */
const zoneChecks = (M) => {
  const D = M.D, bad = [], nx = 60, ny = 30, m = 4;
  const block = (x0, x1, y0, y1) => { const s = new Uint8Array(nx * ny); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s[y * nx + x] = 1; return s; };
  const L = D.createD2Q9({ nx, ny, tau: 0.8, sides: "walls", outlet: "pressure", farSpeed: 0.05, calm: m });
  const first = block(20, 27, 10, 14);
  for (let n = 0; n < L.N; n++) if (first[n]) L.solid[n] = D.BODY;
  L.reset();
  const wrong = (x0, x1, y0, y1) => {
    let w = 0, on = 0;
    for (let n = 0; n < L.N; n++) {
      const x = n % nx, y = (n - x) / nx, want = !L.solid[n] && (x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m) ? 1 : 0;
      if (L.calmAt[n] !== want) w++; on += L.calmAt[n];
    }
    return { w, on };
  };
  const a = wrong(20, 27, 10, 14), edge = L.calmAt[12 * nx + 15] === 1 && L.calmAt[12 * nx + 16] === 0 && L.calmAt[12 * nx + 32] === 1 && L.calmAt[12 * nx + 31] === 0;
  if (a.w !== 0 || a.on < 1000 || !edge || L.calm !== m) bad.push(`with a body: ${a.w} cells wrong, ${a.on} calm, the margin's edge ${edge ? "right" : "wrong"}`);
  L.remask(block(35, 40, 8, 12));
  const b = wrong(35, 40, 8, 12);
  if (b.w !== 0) bad.push(`after the body moved: ${b.w} cells wrong`);
  const E = D.createD2Q9({ nx, ny, tau: 0.8, sides: "walls", calm: 0 }); E.reset();
  let eOff = 0; for (let n = 0; n < E.N; n++) if (E.calmAt[n] !== (E.solid[n] ? 0 : 1)) eOff++;
  if (eOff !== 0) bad.push(`with no body: ${eOff} cells wrong`);
  const O = D.createD2Q9({ nx, ny, tau: 0.8, sides: "walls" }); O.reset();
  let oOn = 0; for (let n = 0; n < O.N; n++) oOn += O.calmAt[n];
  if (oOn !== 0 || O.calm !== -1) bad.push(`off: ${oOn} cells calm`);
  return { bad, rows: [`a 8 x 5 block, margin 4: ${a.on} cells calm, ${a.w} wrong; moved: ${b.w} wrong; no body: ${eOff} wrong; off: ${oOn} calm`] };
};

/* ── 3. The two viscosities ──────────────────────────────────────────────
   A wave across a lattice 16 rows high between the smooth walls, the same along 500 columns: a standing sound wave
   (the density's cos k(y + 1/2), k = pi/16) or a shear wave (the x velocity's). Its energy, (rho - 1)^2/3 + u^2 summed
   over the 100 middle columns (what the two ends start is still over 200 columns off at the last step), is fitted
   to exp(-2 g t) over steps 50 to 250. tau 0.8: nu 0.1. */
const decay = (D, kind, calm, rate = 1) => {
  const nx = 500, ny = 16, tau = 0.8, k = Math.PI / ny;
  const L = D.createD2Q9({ nx, ny, tau, sides: "slip", outlet: "pressure", farSpeed: 0, calm: calm ? 0 : -1, calmRate: rate });
  L.reset();
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const c = 1e-3 * Math.cos(k * (y + 0.5));
    if (kind === "sound") L.place(y * nx + x, 1 + c, 0, 0); else L.place(y * nx + x, 1, c, 0);
  }
  let sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = 0;
  for (let t = 1; t <= 250; t++) {
    L.step();
    if (t < 50) continue;
    let e = 0;
    for (let y = 0; y < ny; y++) for (let x = 200; x < 300; x++) { const n = y * nx + x; e += (L.rho[n] - 1) ** 2 / 3 + L.ux[n] ** 2 + L.uy[n] ** 2; }
    const v = Math.log(e); sx += t; sy += v; sxx += t * t; sxy += t * v; cnt++;
  }
  return { g: -(cnt * sxy - sx * sy) / (cnt * sxx - sx * sx) / 2, nuk2: (tau - 0.5) / 3 * k * k };
};
const viscosityChecks = (M) => {
  const D = M.D, bad = [], nu = 0.1, nuB = (r) => (2 / r - 1) / 6;
  const plain = decay(D, "sound", false), c1 = decay(D, "sound", true, 1), c15 = decay(D, "sound", true, 1.5);
  const s0 = decay(D, "shear", false), s1 = decay(D, "shear", true, 1);
  const want1 = (nu + nuB(1)) / (2 * nu), want15 = (nu + nuB(1.5)) / (2 * nu);
  const q1 = c1.g / plain.g, q15 = c15.g / plain.g, qs = s1.g / s0.g;
  const rows = [`sound, plain rule: ${e2(plain.g)} a step (nu k^2 ${e2(plain.nuk2)}); calm r 1: ${f4(q1)} times it (want ${f4(want1)}); r 1.5: ${f4(q15)} (want ${f4(want15)})`,
    `shear: plain ${e2(s0.g)}, calm ${e2(s1.g)} a step (ratio ${qs.toFixed(5)}), nu k^2 ${e2(s0.nuk2)}`];
  if (!(Math.abs(q1 / want1 - 1) < 0.01 && Math.abs(q15 / want15 - 1) < 0.01)) bad.push(`sound: ${f4(q1)} for ${f4(want1)}, ${f4(q15)} for ${f4(want15)}`);
  if (!(Math.abs(plain.g / plain.nuk2 - 1) < 0.02)) bad.push(`sound under the plain rule ${e2(plain.g)} against nu k^2 ${e2(plain.nuk2)}`);
  if (!(Math.abs(qs - 1) < 0.005 && Math.abs(s0.g / s0.nuk2 - 1) < 0.02)) bad.push(`shear: ratio ${qs.toFixed(5)}, plain ${e2(s0.g)} against ${e2(s0.nuk2)}`);
  return { bad, rows };
};

/* ── 4. The tunnel as the page starts it ─────────────────────────────── */
const tunnelRun = (M, withCalm) => {
  const { W, P, createSession, nacaPoints } = M;
  const plan = W.tunnelPlan({ grid: "fast", reynolds: W.DEFAULTS.reynolds }), body = W.bodyMask(plan, nacaPoints("2412"), W.DEFAULTS.angle);
  const S = createSession({ post: () => {}, now: () => 0 });
  const init = { type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, solid: body.solid };
  S.handle(withCalm ? { ...init, calm: plan.calm } : init);
  const L = S.lattice, perChord = Math.round(plan.chord / plan.speed), ahead = Math.round(plan.pivotX - 0.9 * plan.chord), edge = Math.round(plan.chord / 2);
  const F = { nx: plan.nx, ny: plan.ny, ux: L.ux, uy: L.uy, chord: plan.chord, speed: plan.speed }, q = 0.5 * plan.speed ** 2 * plan.chord * perChord;
  const spread = () => {
    const far = P.streamDensity({ nx: plan.nx, ny: plan.ny, rho: L.rho, solid: L.solid });
    let sum = 0, sq = 0, cells = 0;
    for (let y = 0; y < plan.ny; y++) for (let x = 0; x <= ahead; x++) { const v = P.pressureCoefficient(L.rho[y * plan.nx + x], plan.speed, far); sum += v; sq += v * v; cells++; }
    return Math.sqrt(sq / cells - (sum / cells) ** 2);
  };
  const out = { calm: L.calm, spread: [], streaks: [], cl: [], cd: [], after: [] };
  for (let c = 1; c <= 20; c++) {
    let fx = 0, fy = 0, most = 0;
    for (let j = 0; j < perChord; j++) {
      L.step(); fx += L.forceX; fy += L.forceY;
      if (c <= 3 && j % 20 === 0) for (let y = 1; y < plan.ny - 1; y++) for (let x = 1; x <= edge; x++) most = Math.max(most, Math.abs(P.vorticityAt(F, y * plan.nx + x)));
    }
    if (c <= 3) out.streaks.push(most);
    if (c <= 12) out.spread.push(spread());
    out.cl.push(fy / q); out.cd.push(fx / q);
  }
  S.handle({ type: "solid", solid: W.bodyMask(plan, nacaPoints("2412"), 20).solid });
  for (let c = 1; c <= 7; c++) { for (let j = 0; j < perChord; j++) L.step(); out.after.push(spread()); }
  out.healthy = L.healthy(); out.plan = plan;
  return out;
};

/* ── 5. The cylinder benchmark, by flow-lbm section 4's own code ──────── */
const benchFrom = (M) => {
  const lines = read("validation/flow-lbm.mjs").split("\n"), find = (p, from = 0) => lines.findIndex((l, i) => i >= from && l.startsWith(p));
  const a = find("const dfg = "), b = find("const settle = "), s0 = find("const shedding = "), s1 = find("};", s0), r1 = find("const REF1 = "), r2 = find("const REF2 = ");
  if ([a, b, s0, s1, r1, r2].some((i) => i < 0)) return null;
  const was = "const dfg = (N, um, Re, extra = {}) => {", code = [lines[r1], lines[r2], ...lines.slice(a, b + 1), ...lines.slice(s0, s1 + 1)].join("\n");
  if (!code.includes(was)) return null;
  const pct = (v) => `${(100 * v).toFixed(2)} %`;
  return new Function("createD2Q9", "tauFor", "BODY", "pct", "e2", "EXTRA", `${code.replace(was, "const dfg = (N, um, Re, extra = EXTRA) => {")}\nreturn { REF1, REF2, dfg, settle, shedding };`);
};

/* ── 6. On the page ───────────────────────────────────────────────────── */
const pageChecks = (M, source) => {
  const { W, createSession, nacaPoints } = M, bad = [];
  for (const g of W.GRIDS) {
    const plan = W.tunnelPlan({ grid: g.key });
    if (!(W.CALM_SHARE === 0.5 && plan.calm === Math.round(0.5 * plan.chord) && plan.calm > 0)) bad.push(`${g.key}: margin ${plan.calm} for chord ${plan.chord}`);
  }
  const plan = W.tunnelPlan({ grid: "fast" }), body = W.bodyMask(plan, nacaPoints("2412"), 6);
  const init = { type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, solid: body.solid };
  const S = createSession({ post: () => {}, now: () => 0 }); S.handle({ ...init, calm: plan.calm });
  const L = S.lattice, mid = Math.round(plan.pivotY) * plan.nx + plan.pivotX;
  let on = 0; for (let n = 0; n < L.N; n++) on += L.calmAt[n];
  const T = createSession({ post: () => {}, now: () => 0 }); T.handle(init);
  let tOn = 0; for (let n = 0; n < T.lattice.N; n++) tOn += T.lattice.calmAt[n];
  if (!(L.calm === plan.calm && on > 0.6 * L.N && L.calmAt[mid] === 0 && L.calmAt[plan.ny * plan.nx - 1] === 1 && T.lattice.calm === -1 && tOn === 0))
    bad.push(`the session: margin ${L.calm}, ${on} of ${L.N} cells calm, at the section ${L.calmAt[mid]}; without it ${tOn}`);
  const code = uncomment(source(PANEL));
  if (!/w\.postMessage\(\{ type: "init", [^}]*calm: plan\.calm, solid: body\.solid \}\)/.test(code)) bad.push("the page's init message has no margin");
  if (!/sponge: m\.sponge, spongeTau: 1, calm: m\.calm \}\)/.test(uncomment(source(SESSION)))) bad.push("the session does not pass the margin on");
  const how = renderToStaticMarkup(React.createElement(M.WindTunnelMethod, { plan, cells: 137, flightRe: null })).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
  for (const s of ["Away from the section, beyond half a chord from the box that holds it, the cells relax the part of their motion that carries sound at once",
    "(as Dellar proposed in 2001), so the pressure waves a start sends along the tunnel die out.",
    "Next to the section the plain rule is kept, and in a settled flow the section's lift and drag move by under 1 % with it.",
    "The rule that damps the pressure waves, set round the cylinder as the tunnel sets it round the section, moves none of these by more than half a point."])
    if (!how.includes(s)) bad.push(`the method text lacks: ${s.slice(0, 60)}`);
  if (!(M.PRESSURE_NOTE.includes("away from the section the air is made to damp them") && M.PRESSURE_NOTE.includes("for about seven chords of travel afterwards")))
    bad.push("the pressure note does not say what is measured");
  return bad;
};

try {
  const M = await built(null);

  console.log("\n1. THE RULE — one step at a node of a disturbed flow, both pulls");
  const r1 = ruleChecks(M);
  check(r1.bad.length === 0, "mass and momentum kept; the shear moments of f - f_eq times 1 - 1/tau, the energy, its square and the two fluxes times 1 - r; the plain rule all six times 1 - 1/tau", r1.rows.join("; "));

  console.log("\n2. WHERE IT APPLIES");
  const z = zoneChecks(M);
  check(z.bad.length === 0, "on exactly the flow cells outside the body's box widened by the margin, found again when the body moves; every flow cell with no body; none when off", z.rows.join("; ") + (z.bad.length ? `; ${z.bad.join("; ")}` : ""));

  console.log("\n3. THE TWO VISCOSITIES — waves between the smooth walls");
  const v = viscosityChecks(M);
  check(v.bad.length === 0, "a sound wave dies (nu + nu_B)/(2 nu) times as fast as under the plain rule, nu_B = (2/r - 1)/6, at r = 1 and 1.5 (within 1 %); a shear wave at nu k^2 under both (within 0.5 % of each other)", v.rows.join("; ") + (v.bad.length ? `; ${v.bad.join("; ")}` : ""));

  console.log("\n4. THE TUNNEL AS THE PAGE STARTS IT — 288 x 120, NACA 2412 at 6 degrees, Reynolds number 1,000, the rule and none");
  const C = tunnelRun(M, true), B = tunnelRun(M, false), j3 = (a) => a.map(f3).join(" ");
  console.log(`          spread ahead of the section, chords 1 to 12: calm ${j3(C.spread)}; plain ${j3(B.spread)}`);
  console.log(`          lift, chords 9 to 20: calm ${j3(C.cl.slice(8))}; plain ${j3(B.cl.slice(8))}`);
  check(C.healthy && B.healthy && C.calm === C.plan.calm && C.calm === 21 && B.calm === -1, "both runs whole; the page's margin is 21 cells (half the chord of 41), the other run has none", `margins ${C.calm} and ${B.calm}`);
  const early = [mean(C.spread.slice(0, 5)), mean(B.spread.slice(0, 5))], late = [Math.max(...C.spread.slice(7)), Math.max(...B.spread.slice(7))];
  check(early[0] < 0.5 * early[1] && late[0] < 0.03 && late[1] > 0.05, "the pressure ahead of the section: less than half as unsettled over the first five chords, and under 0.03 from eight to twelve where the plain rule's is over 0.05",
    `mean over chords 1 to 5 ${f3(early[0])} against ${f3(early[1])}; largest over 8 to 12 ${f3(late[0])} against ${f3(late[1])}`);
  const cl = [mean(C.cl.slice(15)), mean(B.cl.slice(15))], cd = [mean(C.cd.slice(15)), mean(B.cd.slice(15))];
  const swing = (a) => Math.max(...a.slice(8)) - Math.min(...a.slice(8)), sw = [swing(C.cl), swing(B.cl)];
  check(Math.abs(cl[0] / cl[1] - 1) < 0.01 && Math.abs(cd[0] / cd[1] - 1) < 0.01 && cl[1] > 0.2 && cd[1] > 0 && sw[0] < 0.5 * sw[1], "the section's lift and drag over chords 16 to 20 within 1 % of the plain rule's, and the lift over chords 9 to 20 moves less than half as much",
    `lift ${f4(cl[0])} against ${f4(cl[1])} (${((cl[0] / cl[1] - 1) * 100).toFixed(2)} %), drag ${f4(cd[0])} against ${f4(cd[1])} (${((cd[0] / cd[1] - 1) * 100).toFixed(2)} %); the lift's swing ${f3(sw[0])} against ${f3(sw[1])}`);
  check(C.streaks[1] < 0.6 * B.streaks[1] && C.streaks[2] < 0.6 * B.streaks[2], "the upright streaks by the inlet in the vorticity: the largest in the first half chord of columns under 0.6 of the plain rule's at the second and third chord",
    `largest vorticity (stream speeds per chord) at chords 1 to 3: calm ${j3(C.streaks)}; plain ${j3(B.streaks)}`);
  const turn = [mean(C.after), mean(B.after)];
  check(turn[0] < 0.7 * turn[1], "after a turn from 6 to 20 degrees in the running flow, the pressure ahead over the next seven chords under 0.7 of the plain rule's spread",
    `mean ${f3(turn[0])} against ${f3(turn[1])}; calm ${j3(C.after)}; plain ${j3(B.after)}`);

  console.log("\n5. THE CYLINDER BENCHMARK — flow-lbm section 4's code, the rule half a diameter round the cylinder");
  const make = benchFrom(M);
  check(make !== null, "flow-lbm section 4's benchmark code is found and read from that file");
  if (make) {
    const N = 10, X = { calm: Math.round(M.W.CALM_SHARE * N) }, Bn = make(M.D.createD2Q9, M.D.tauFor, M.D.BODY, (v) => `${(100 * v).toFixed(2)} %`, e2, X);
    const s = Bn.dfg(N, 0.1, 20); Bn.settle(s, 1e-13, 200000);
    const sh = Bn.shedding(N, 0.05, 20), K = M.W.CYLINDER_CHECK;
    const got = { steadyDrag: 100 * (s.k * s.L.forceX / Bn.REF1.cD - 1), steadyPressure: 100 * (s.pdiff(0.2) / Bn.REF1.pdiff - 1), strouhal: 100 * sh.tone, dragPeak: 100 * sh.peak, liftSwing: 100 * sh.swing };
    const moved = Object.keys(got).map((k) => [k, got[k] - K[k]]), most = Math.max(...moved.map(([, d]) => Math.abs(d)));
    check(s.L.calm === 5 && sh.repeats && most < 0.5, "with the rule round the cylinder at 5 cells (half its 10) none of the five figures the page quotes moves by half a point",
      moved.map(([k, d]) => `${k} ${got[k].toFixed(2)} % (quoted ${K[k]}, ${d >= 0 ? "+" : ""}${d.toFixed(2)})`).join(", "));
  }

  console.log("\n6. ON THE PAGE");
  const pb = pageChecks(M, read);
  check(pb.length === 0, "the margin half a chord on every lattice; the page sends it to the worker and the session to the lattice; the method text and the pressure note say what sections 4 and 5 measure", pb.join("; "));

  console.log("\n-- mutants: each defect put back must fail --");
  const MUTANTS = [
    { label: "the shear moments' rate turned round", file: SOLVER, edit: (s) => s.replace("const g = 0.25 * (cr - om)", "const g = 0.25 * (om - cr)"), want: "rule" },
    { label: "one population's shear share of the wrong sign", file: SOLVER, edit: (s) => s.replace("G[9 * n + 1] = e1 + ch * (p1 - e1) + A;", "G[9 * n + 1] = e1 + ch * (p1 - e1) - A;"), want: "rule" },
    { label: "the rule never used", file: SOLVER, edit: (s) => s.replace("if (calmOn && calmAt[n] === 1) {", "if (false) {"), want: "rule" },
    { label: "the rate always 1", file: SOLVER, edit: (s) => s.replace("cr = S.calmRate, ch = 1 - cr;", "cr = S.calmRate, ch = 0;"), want: "rule" },
    { label: "the box not widened to the west", file: SOLVER, edit: (s) => s.replace("x < x0 - m ||", "x < x0 ||"), want: "zone" },
    { label: "no body, no rule", file: SOLVER, edit: (s) => s.replace("(x1 < 0 || x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m)", "(x1 >= 0 && (x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m))"), want: "zone" },
    { label: "solid cells marked", file: SOLVER, edit: (s) => s.replace("if (!solid[n] && (x1 < 0 ||", "if ((x1 < 0 ||"), want: "zone" },
    { label: "the box not found again when the body moves", file: SOLVER, edit: (s) => s.replace("      rho[n] = 1; ux[n] = 0; uy[n] = 0;\n    }\n    prepare();\n  };", "      rho[n] = 1; ux[n] = 0; uy[n] = 0;\n    }\n    const keep = calmAt.slice(); prepare(); calmAt.set(keep);\n  };"), want: "zone" },
    { label: "the session drops the margin", file: SESSION, edit: (s) => s.replace("spongeTau: 1, calm: m.calm });", "spongeTau: 1 });"), want: "page" },
    { label: "the page sends no margin", file: PANEL, edit: (s) => s.replace("sponge: plan.sponge, calm: plan.calm, solid: body.solid", "sponge: plan.sponge, solid: body.solid"), want: "page" },
    { label: "the plan has no margin", file: PLAN, edit: (s) => s.replace("calm: Math.round(CALM_SHARE * chord),", "calm: -1,"), want: "page" },
    { label: "a quarter chord, not the half the page says", file: PLAN, edit: (s) => s.replace("export const CALM_SHARE = 0.5;", "export const CALM_SHARE = 0.25;"), want: "page" },
    { label: "the note keeps the old eight chords", file: PANEL, edit: (s) => s.replace("for about seven chords of travel afterwards", "for about eight chords of travel afterwards"), want: "page" },
    { label: "the method text drops the forces' sentence", file: PANEL, edit: (s) => s.replace(" Next to the section the plain rule is kept, and in a settled flow the section's lift and drag move by under 1 % with it.", ""), want: "page" },
  ];
  let killed = 0;
  for (const m of MUTANTS) {
    const mm = await built(m);
    const got = m.want === "rule" ? [...ruleChecks(mm).bad, ...viscosityChecks(mm).bad] : m.want === "zone" ? zoneChecks(mm).bad : pageChecks(mm, sourceOf(m));
    const ok = got.length > 0;
    if (ok) killed++;
    console.log(`  ${ok ? "killed" : "LIVED "}  ${m.label}${ok ? `: ${got[0].slice(0, 120)}` : ""}`);
  }
  check(killed === MUTANTS.length && MUTANTS.length === 14, `all ${MUTANTS.length} mutants fail the gate`, `${killed} of ${MUTANTS.length} killed`);
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  FAIL: ${f}`); process.exit(1); }
