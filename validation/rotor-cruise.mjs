/* rotor-cruise.mjs — the multicopter's cruise is predicted from its own
   rotors and drag (CHG-144, engine/rotorcruise.js).

   [SRC] NDARC Theory 2025 sec. 12-5 (energy method) with every coefficient
   from NASA's 6-passenger electric quadrotor input deck (quadrotorE6.list).
   Checked, on the engine as it is:
     1  F_P, computed from its definition by quadrature, equals what it must:
        the small-mu series 1 + 4.5 mu^2, the large-mu limit 4 mu^3, and the
        closed form at mu = 0 with axial flow;
     2  the induced-power factor, the drag terms (basic, separation, stall,
        compressibility), the trim and the inflow each equal their NDARC
        expression with the deck's numbers, by hand; the rotor-on-rotor
        factor (N-251) is Prandtl's: the far wake's downwash against its
        closed form, the mutual-induction factor against Prandtl's biplane
        formula and against the project's own Trefftz-plane solver
        (engine/vlm/trefftz.js), symmetric, 1 for coincident wakes (NDARC's
        x_F = 2), its pair total free of stagger (Munk), split between the
        pair by NDARC's wake development (shared abeam, all on the rear far
        behind, continuous between), no credit for an upwash, and NASA's own
        pair at NASA's .65 with its gap and stagger recomputed from NASA's
        inputs;
     3  NASA's two published electric quadrotors, flown on NASA's own inputs:
        the 6-passenger (Silva et al. 2018, Table 3) and the 1-passenger
        (Johnson et al. 2018, Table 9), each within 4 % of NASA's L/De;
     4  the app's multicopter flies it: its L/De is the model's, recomputed
        here from the sizing's own outputs; its cruise power is the model's
        rotor power over the powertrain; the rotors it flies are the rotors
        engine/geometry.js draws, heights included, and their factors sit
        at their fixed point; its skids are flown at the drawn gear; it
        responds to its rotor (tip speed);
     5  where the model does not apply nothing moves: the coaxial
        multicopter, the side-by-side, a fixed p.rotorborneLoD, and NASA's
        benchmark, which fixes it on purpose.
   Then mutants, each of which must be caught.

   THE 4 % BOUND, FROM THE FAILURE MODE. The model misses NASA by -2.5 % on
   the 6-passenger and +2.1 % on the 1-passenger: opposite signs, so no bias
   is being hidden, and the bound sits above both by the larger of them over
   again by half. The mutants below show which defects the NASA cases catch
   on their own, and the by-hand checks catch the small ones they cannot. */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
/* the gas constant from the one place the app keeps it (validation/constants.mjs holds every file to that) */
import { R_GAS } from "../src/engine/constants.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".rotor-cruise-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export { switchLayout } from ${at("src/lib/layout-switch.js")};`,
    `export { CONFIG_DEFAULTS } from ${at("src/engine/configuration.js")};`,
    `export { atmosphereSet } from ${at("src/engine/atmosphere.js")};`,
    `export * as CO from ${at("src/engine/coaxial.js")};`,
    `export * as RC from ${at("src/engine/rotorcruise.js")};`,
    `export * as NV from ${at("validation/nasa-vehicles.js")};`,
    `export * as TZ from ${at("src/engine/vlm/trefftz.js")};`,
    `export { aircraftGeometry } from ${at("src/engine/geometry.js")};`,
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

const FT = 0.3048, LB = 4.4482216152605, KT = 1852 / 3600, G = 9.80665;
/* ISA troposphere with a temperature offset (pressure from the standard day) */
function isa(hM, dT = 0) {
  const Ts = 288.15 - 0.0065 * hM, p = 101325 * Math.pow(Ts / 288.15, 5.2558797), T = Ts + dT;
  return { rho: p / (R_GAS * T), a: Math.sqrt(1.4 * R_GAS * T) };
}
/* NASA's quadrotor X: hubs at x, y = +-1.35 R (Ventura Diaz & Yoon, AIAA 2020-0302, Table 2), the rear pair 0.35 R
   above the front (Silva 2018; the deck's xf_multi is for that pair), x aft, z up */
const quadX = (R, rise = 0.35) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => ({ x: 1.35 * R * i, y: 1.35 * R * j, z: 0.5 * rise * R * i }));
/* Prandtl's mutual-induction factor of an equal biplane (NACA TN 182 / Report 116, span ratio 1), h the gap over the span */
const prandtlBiplane = (h) => (1 - 0.66 * h) / (1.055 + 3.7 * h);
/* the same factor from the project's Trefftz-plane solver (CHG-127), which mirrors what it is given about y = 0: the
   induced drag of the two lines together, each elliptically loaded, over twice one line's, less 1. A gap: two
   half-lines, one above the other; side by side (dz 0, dy >= 2): one line whose mirror is the other. M panels a line */
function trefftzSigma(TZ, dy, dz, M = 200) {
  const line = (y0, y1, z) => TZ.elementsAlong(Array.from({ length: M + 1 }, (_, k) => [y0 + ((y1 - y0) * k) / M, z]));
  const ell = (els, yc) => els.map((e) => Math.sqrt(Math.max(0, 1 - (e.y - yc) ** 2)));
  const half = line(0, 1, 0), one = TZ.trefftzCoefficients(half, ell(half, 0), 8).CDi;
  if (dy === 0) { const up = line(0, 1, dz); return TZ.trefftzCoefficients([...half, ...up], [...ell(half, 0), ...ell(up, 0)], 8).CDi / (2 * one) - 1; }
  if (dz !== 0 || dy < 2) throw new Error("trefftzSigma: a gap or a side-by-side pair clear of its mirror only");
  const side = line(dy / 2 - 1, dy / 2 + 1, 0);
  return TZ.trefftzCoefficients(side, ell(side, dy / 2), 8).CDi / (2 * one) - 1;
}
/* [SRC] Silva, Johnson, Solis, Patterson, Antcliff 2018 (AIAA Aviation), Table 3, Quad E */
const SIX = { tag: "NASA 6-passenger quadrotor (Silva 2018 Table 3)", W_lb: 6480, R_ft: 13.1, sigma: 0.055, Vtip_fts: 550,
  Dq_ft2: 12.9, h_ft: 6000, dT: 0, V_kt: 98, LDe: 5.8 };
/* [SRC] Johnson, Silva, Solis 2018 (AHS), Table 9, the 1-passenger electric quadrotor; tip speed 450 ft/s and
   5k ISA+20 C from the same paper's text; V/Vtip 0.26 and CT/s front .105, rear .095 from Table 9 */
const ONE = { tag: "NASA 1-passenger quadrotor (Johnson 2018 Table 9)", W_lb: 1252, R_ft: 6.31, sigma: 0.0646, Vtip_fts: 450,
  Dq_ft2: 3.43, h_ft: 5000, dT: 20, V_kt: 70, LDe: 5.24, muPub: 0.26, CTsPub: 0.100 };
const TOL_NASA = 0.04;
function nasaArgs(c) {
  const at = isa(c.h_ft * FT, c.dT), R = c.R_ft * FT;
  return { W: c.W_lb * LB, V: c.V_kt * KT, rho: at.rho, a: at.a, R, sigma: c.sigma, Vtip: c.Vtip_fts * FT, Dq: c.Dq_ft2 * FT * FT };
}
const nasaCase = (RC, c) => RC.rotorborneCruise({ ...nasaArgs(c), hubs: quadX(c.R_ft * FT) });
/* 4 int_0^1 (r^2 + c^2)^(3/2) dr, closed form (F_P at mu = 0) */
function fpAxial(c) {
  const s = Math.sqrt(1 + c * c);
  return 4 * ((2 + 5 * c * c) * s / 8 + (3 * c ** 4 / 8) * (Math.log(1 + s) - Math.log(c)));
}

function moduleFindings(E) {
  const out = [], notes = [], RC = E.RC, K = RC.ROTOR_CRUISE_K;
  const must = (what, ok) => { if (!ok) out.push(what); };
  const near = (what, got, want, rel) => {
    if (!(Math.abs(got - want) <= rel * Math.max(1e-12, Math.abs(want)))) out.push(`${what}: ${got} against ${want}`);
  };
  /* 1  F_P */
  /* the next term is ~3.4 mu^4, 0.03 % of the mu^2 term at mu .02: the bound is 0.1 %, the classical 4.65 is 3 % off */
  for (const mu of [0.005, 0.01, 0.02]) near(`F_P's small-mu series at mu ${mu}`, (RC.profileFactorFP(mu) - 1) / (mu * mu), 4.5, 1e-3);
  const r20 = RC.profileFactorFP(20) / (4 * 20 ** 3), r5 = RC.profileFactorFP(5) / (4 * 5 ** 3);
  must(`F_P approaches 4 mu^3 from above as mu grows (mu 5: ${r5.toFixed(4)}, mu 20: ${r20.toFixed(4)})`, r20 > 1 && r20 < 1.005 && r5 > r20);
  for (const c of [0.1, 0.3]) near(`F_P at mu 0, muz ${c}, against its closed form`, RC.profileFactorFP(0, c), fpAxial(c), 1e-8);
  /* 2  the pieces, by hand */
  for (const [cts, mu] of [[0.08, 0], [0.12, 0.15], [0.03, 0]]) {
    const dh = cts - 0.05, kax = 1.045 + 1.55 * dh - 5 * dh * dh;
    const want = Math.min(10, Math.max(1.05, kax + (1.75 - kax) * Math.pow(mu / 0.3, 3.2)));
    near(`kappa at CT/s ${cts}, mu ${mu} (deck: 1.045, kh1 1.55, kh2 -5, edge 1.75 at .3, Xe 3.2, min 1.05)`, RC.inducedFactor(cts, mu).kappa, want, 1e-12);
  }
  near("kappa = kappa_edge at mu_edge", RC.inducedFactor(0.09, 0.3).kappa, 1.75, 1e-12);
  {
    const cts = 0.12, mu = 0.3, muz = 0.02, V = Math.hypot(mu, muz), cs = 0.11 + (0.105 - 0.11) * (V - 0.30) / 0.05, ds = cts - cs;
    const cd = RC.meanDragCoefficient(cts, mu, muz, 0.70);
    near("cd_basic with separation at CT/s .12 (d0 .0085, d2 .04 about .08, dsep 2 above .10, df2 .015 mu^3)",
      cd.basic, 0.0085 + 0.04 * 0.04 ** 2 + 2 * 0.02 ** 3 + 0.015 * mu ** 3, 1e-12);
    near("cd_stall at CT/s .12, V .3007 (table .11 -> .105, ds1 .4, ds2 20, X 2, 3)", cd.stall, 0.4 * ds ** 2 + 20 * ds ** 3, 1e-10);
    must("no compressibility drag below Mdd0 .79", cd.comp === 0);
    const cd2 = RC.meanDragCoefficient(0.08, 0.3, 0, 0.85), dM = 0.85 - 0.79;
    near("cd_comp at M_at .85 (dm1 .01, dm2 1, Xm 2.7)", cd2.comp, 0.01 * dM + dM ** 2.7, 1e-12);
    must("no stall drag at CT/s .08", cd2.stall === 0);
    near("no separation or blade-loading drag at CT/s .08", cd2.basic, 0.0085 + 0.015 * Math.pow(0.3, 3), 1e-12);
  }
  {
    const T = 8000, rho = 1.1, A = 20, V = 40, al = 0.05, v = RC.idealInflow(T, rho, A, V, al);
    near("the ideal inflow satisfies momentum: v = T / (2 rho A sqrt((V cos a)^2 + (V sin a + v)^2))",
      v, T / (2 * rho * A * Math.hypot(V * Math.cos(al), V * Math.sin(al) + v)), 1e-10);
    near("the ideal inflow in hover: sqrt(T / (2 rho A))", RC.idealInflow(T, rho, A, 0, 0), Math.sqrt(T / (2 * rho * A)), 1e-10);
  }
  /* the rotor-on-rotor factor (N-251): the far wake of an elliptically loaded line, then Prandtl's sigma */
  for (const z of [0.1, 0.5, 2]) near(`the far wake's downwash above its centre, z ${z}: 1 - z / sqrt(1 + z^2)`, RC.wakeDownwash(0, z), 1 - z / Math.hypot(1, z), 1e-12);
  near("the far wake's downwash on its sheet", RC.wakeDownwash(0.4, 0), 1, 1e-15);
  must(`an upwash beside the sheet (${RC.wakeDownwash(1.5, 0).toFixed(4)} at 1.5 semispans)`, RC.wakeDownwash(1.5, 0) < 0);
  near("sigma 1 for coincident wakes (a rear rotor in a whole wake: 2 sigma = NDARC's x_F = 2)", RC.mutualInduction(0, 0), 1, 1e-9);
  /* Prandtl's formula is his fit to the exact values, within 0.7 % of them over h/b .05-.5; 1.5 % bounds that */
  for (const h of [0.05, 0.1, 0.25, 0.5]) near(`sigma against Prandtl's biplane formula, gap ${h} span`, RC.mutualInduction(0, 2 * h), prandtlBiplane(h), 0.015);
  /* an independent discretisation. Its own error is in the pair's drag over one line's, about 0.2 % at 200 panels, so
     it shows in sigma as an offset of about 0.002 (1 + sigma) whatever the layout: bounded at 0.005 absolute */
  for (const [dy, dz] of [[0, 0.2], [0, 0.6], [0, 1.0], [2.7, 0], [4, 0]]) {
    const mine = RC.mutualInduction(dy, dz), theirs = trefftzSigma(E.TZ, dy, dz);
    must(`sigma against the Trefftz-plane solver at (${dy}, ${dz}) semispans: ${mine.toFixed(4)} against ${theirs.toFixed(4)}`, Math.abs(mine - theirs) <= 0.005);
  }
  near("sigma symmetric in the lateral offset", RC.mutualInduction(-0.8, 0.3), RC.mutualInduction(0.8, 0.3), 1e-9);
  near("sigma symmetric in the gap", RC.mutualInduction(0.8, -0.3), RC.mutualInduction(0.8, 0.3), 1e-9);
  must(`sigma below 0 for rotors side by side (${RC.mutualInduction(2.7, 0).toFixed(4)} at NASA's 2.7 R)`, RC.mutualInduction(2.7, 0) < 0);
  {
    /* NDARC's wake development (Theory 12-8, fW = 2, t = 1), by hand */
    near("the wake's development at the disk: 1", RC.wakeDevelopment(0), 1, 1e-15);
    near("... one radius downstream: 1 + 1/sqrt 2", RC.wakeDevelopment(1), 1 + Math.SQRT1_2, 1e-12);
    near("... far downstream: 2, the far wake", RC.wakeDevelopment(1e6), 2, 1e-9);
    must(`... far upstream: 0 (${RC.wakeDevelopment(-1e6).toExponential(2)})`, Math.abs(RC.wakeDevelopment(-1e6)) < 1e-9);
    near("... upstream and downstream sum to 2 (Munk: the pair's total does not depend on the stagger)", RC.wakeDevelopment(-0.7) + RC.wakeDevelopment(0.7), 2, 1e-12);
    /* by hand, in still air (V large, no drop) and level (alpha 0): pure geometry */
    const R = 2, lvl = K.xfDeck / (RC.wakeDevelopment(K.deckStaggerR, K.wakeT) * RC.mutualInduction(0, K.deckGapR)), big = Infinity, v = [1, 1];
    const f = (dx, dy, dz) => RC.interferenceFactors([{ x: 0, y: 0, z: 0 }, { x: dx, y: dy, z: dz }], R, 0, big, v).x;
    const s03 = RC.mutualInduction(0, 0.3), fw3 = RC.wakeDevelopment(3);
    const [a1, b1] = f(3 * R, 0, 0.3 * R), [a2, b2] = f(12 * R, 0, 0.3 * R);
    near("a pair 3 R apart: the rear rotor takes f_w(3) sigma at NASA's level", b1, lvl * fw3 * s03, 1e-9);
    near("... and the front rotor (2 - f_w(3)) sigma", a1, lvl * (2 - fw3) * s03, 1e-9);
    near("Munk: the same gap in the wake, four times the stagger, the same total", a2 + b2, a1 + b1, 1e-12);
    must(`... more of it on the rear rotor (${b2.toFixed(5)} > ${b1.toFixed(5)}), toward 2 sigma`, b2 > b1 && b2 < lvl * 2 * s03 && a2 < a1);
    const [c1, c2] = f(0, 0.5 * R, 0.3 * R), [d1, d2] = f(1e-6 * R, 0.5 * R, 0.3 * R);
    near("an abeam pair shares it, sigma each", c1, lvl * RC.mutualInduction(0.5, 0.3), 1e-9);
    near("... and equally", c2, c1, 1e-12);
    must(`and a pair a micro-radius out of abeam barely moves (${d1.toFixed(7)}, ${d2.toFixed(7)} against ${c1.toFixed(7)}): no threshold`, Math.abs(d1 - c1) < 1e-5 * c1 && Math.abs(d2 - c2) < 1e-5 * c2);
    const [u1, u2] = f(3 * R, 2.7 * R, 0);
    must(`no credit for the upwash beside a wake (a rotor 2.7 R aside: ${u2}, its front ${u1}, sigma ${RC.mutualInduction(2.7, 0).toFixed(4)})`, u1 === 0 && u2 === 0);
    const [, e2] = f(3 * R, 1.1 * R, 0), [, e3] = f(3 * R, 0, 0);
    must(`a rotor half in the wake takes less than one wholly in it (${e2.toFixed(4)} < ${e3.toFixed(4)}) and more than none`, e2 > 0 && e2 < e3);
    /* the gap in the wake: pitch and the front wake's drop, by hand */
    const al = 0.06, Vf = 40, vi = 2, dx = 2.7 * R, dzb = 0.35 * R, X = dx * Math.cos(al) - dzb * Math.sin(al);
    const dzw = dzb * Math.cos(al) + dx * Math.sin(al) + X * vi * Math.cos(al) / (Vf + vi * Math.sin(al));
    const p = RC.interferenceFactors([{ x: 0, y: 0, z: 0 }, { x: dx, y: 0, z: dzb }], R, al, Vf, [vi, 99]).pairs.find((q) => q.front === 0);
    near("the gap in the wake: the rise, the nose-down pitch over the stagger, and the front wake's drop along the total velocity", p.dzWake, dzw, 1e-12);
    near("the stagger along the stream, not the body", p.XR, X / R, 1e-12);
  }
  {
    /* NASA's own pair, at NASA's own cruise: the deck's .65 on the rear rotors, nothing on the front; the gap derived */
    const r = nasaCase(RC, SIX), R = SIX.R_ft * FT, inl = r.pairs.find((q) => q.front === 0 && q.rear === 2);
    near(`the deck's gap in the wake, recomputed from NASA's inputs (${(inl.dzWake / R).toFixed(5)} R)`, inl.dzWake / R, K.deckGapR, 2e-4);
    near(`the deck's stagger along the stream, recomputed from NASA's inputs (${inl.XR.toFixed(5)} R)`, inl.XR, K.deckStaggerR, 2e-4);
    for (const j of [2, 3]) near(`NASA's quadrotor, rear rotor ${j}: the deck's xf_multi .65`, r.xf[j], K.xfDeck, 2e-3);
    const lvlD = K.xfDeck / (RC.wakeDevelopment(K.deckStaggerR, K.wakeT) * RC.mutualInduction(0, K.deckGapR));
    for (const j of [0, 1]) near(`NASA's quadrotor, front rotor ${j}: only its in-line pair's upstream share, (2 - f_w) sigma, which the deck rounds to 0`,
      r.xf[j], lvlD * (2 - RC.wakeDevelopment(inl.XR)) * inl.sigma, 1e-9);
    must(`... and it is small (${r.xf[0].toFixed(4)})`, r.xf[0] > 0 && r.xf[0] < 0.05);
    /* three in line, each 0.35 R above the one ahead: the middle rotor is loaded AND ahead of the last, so the last
       one's gap depends on the middle one's inflow, which depends on its factor: the factors are a fixed point */
    const line3 = [0, 1, 2].map((k) => ({ x: 2.7 * R * k, y: 0, z: 0.35 * R * k })), r3 = RC.rotorborneCruise({ ...nasaArgs(SIX), hubs: line3 });
    const A3 = Math.PI * R * R, at3 = isa(SIX.h_ft * FT, SIX.dT), V3 = SIX.V_kt * KT;
    const v3 = r3.xf.map((x) => RC.idealInflow(r3.T * Math.max(0, 1 + x), at3.rho, A3, V3, r3.alpha));
    const again3 = RC.interferenceFactors(line3, R, r3.alpha, V3, v3).x;
    must(`three in line: the factors at their fixed point, flown again on the inflows they give (${r3.xf.map((x) => x.toFixed(4)).join(", ")}; worst ${Math.max(...again3.map((x, j) => Math.abs(x - r3.xf[j]))).toExponential(2)})`,
      again3.every((x, j) => Math.abs(x - r3.xf[j]) <= 1e-9) && r3.xf[1] > 0 && r3.xf[2] > r3.xf[1]);
    const flat = RC.rotorborneCruise({ ...nasaArgs(SIX), hubs: quadX(R, 0) });
    must(`the deck's 0.35 R rise is worth something: level rotors fly L/De ${flat.LDe.toFixed(3)} below ${r.LDe.toFixed(3)}`, flat.LDe < r.LDe && flat.xf[2] > r.xf[2]);
    notes.push(`NASA's quadrotor, the rotor-on-rotor factors: front ${r.xf.slice(0, 2).map((x) => x.toFixed(3))}, rear ${r.xf.slice(2).map((x) => x.toFixed(3))}; `
      + `the in-line pair's gap in the wake ${(inl.dzWake / R).toFixed(3)} R at ${inl.XR.toFixed(3)} R along the stream, the theory's f_w sigma ${(RC.wakeDevelopment(inl.XR) * inl.sigma).toFixed(3)} before NASA's level; `
      + `with the rear rotors level with the front: rear ${flat.xf[2].toFixed(3)}, L/De ${flat.LDe.toFixed(3)} against ${r.LDe.toFixed(3)}`);
  }
  {
    const r = nasaCase(RC, SIX), W = SIX.W_lb * LB, V = SIX.V_kt * KT, at = isa(SIX.h_ft * FT), R = SIX.R_ft * FT, A = Math.PI * R * R;
    const D = 0.5 * at.rho * V * V * SIX.Dq_ft2 * FT * FT, al = Math.atan2(D, W), T = Math.hypot(W, D) / 4, Vt = SIX.Vtip_fts * FT;
    near("the trim: total thrust = sqrt(W^2 + D^2), shared by four", r.T, T, 1e-12);
    near("the trim: disk tilt atan(D / W)", r.alpha, al, 1e-12);
    near("mu = V cos(alpha) / Vtip", r.mu, V * Math.cos(al) / Vt, 1e-12);
    near("muz = V sin(alpha) / Vtip", r.muz, V * Math.sin(al) / Vt, 1e-12);
    near("advancing tip Mach (Vtip / a) sqrt((1 + mu)^2 + muz^2)", r.Mat, (Vt / at.a) * Math.hypot(1 + r.mu, r.muz), 1e-12);
    near("CT/s = T / (rho A Vtip^2 sigma)", r.CTs, T / (at.rho * A * Vt * Vt) / SIX.sigma, 1e-12);
    near("parasite power D V", r.Pp, D * V, 1e-12);
    const vSum = r.xf.reduce((acc, x) => acc + RC.idealInflow(T * (1 + x), at.rho, A, V, al), 0);
    near("induced power: kappa T v, each rotor at C_T(1 + its factor)", r.Pi, r.kappa * T * vSum, 1e-12);
    near("profile power: n rho A Vtip^3 (sigma / 8) cd_mean F_P", r.Po, 4 * at.rho * A * Vt ** 3 * (SIX.sigma / 8) * r.cd.mean * RC.profileFactorFP(r.mu, r.muz), 1e-12);
    near("L/De = W V / (Pi + Po + Pp)", r.LDe, W * V / (r.Pi + r.Po + r.Pp), 1e-12);
  }
  /* 3  NASA */
  for (const c of [SIX, ONE]) {
    const r = nasaCase(RC, c), err = r.LDe / c.LDe - 1;
    notes.push(`${c.tag}: L/De ${r.LDe.toFixed(3)} against ${c.LDe} (${(100 * err).toFixed(1)} %); induced ${(r.Pi / 745.7).toFixed(1)}, profile ${(r.Po / 745.7).toFixed(1)}, parasite ${(r.Pp / 745.7).toFixed(1)} hp; mu ${r.mu.toFixed(3)}, CT/s ${r.CTs.toFixed(3)}, kappa ${r.kappa.toFixed(3)}`);
    must(`${c.tag}: L/De ${r.LDe.toFixed(3)} within ${100 * TOL_NASA} % of NASA's ${c.LDe}`, Math.abs(err) <= TOL_NASA);
    if (c.muPub) must(`${c.tag}: mu ${r.mu.toFixed(3)} at NASA's V/Vtip ${c.muPub} (+-0.01)`, Math.abs(r.mu - c.muPub) <= 0.01);
    if (c.CTsPub) must(`${c.tag}: CT/s ${r.CTs.toFixed(4)} at NASA's mean of front and rear ${c.CTsPub} (+-0.005)`, Math.abs(r.CTs - c.CTsPub) <= 0.005);
  }
  return { out, notes };
}

function engineFindings(E) {
  const out = [], notes = [];
  const must = (what, ok) => { if (!ok) out.push(what); };
  const size = (p) => { const inp = E.engineInputs(p); return { inp, SR: E.runSizing(inp) }; };
  const mc = E.switchLayout(E.DEFAULT_PARAMS, "multicopter", E.runSizing).next;
  const { inp, SR } = size(mc), rc = SR.rotorCruise;
  must("the default multicopter flies the predicted cruise (SR.rotorCruise)", !!rc);
  if (!rc) return { out, notes };
  must(`its L/D is the model's (${SR.LDact}, reported to 2 decimals, against ${rc.LDe})`, Math.abs(SR.LDact - rc.LDe) <= 0.005 + 1e-9);
  /* recomputed from the sizing's own outputs */
  const n = inp.nPropHover, R = SR.propDiam / 2, atm = E.atmosphereSet(inp).cruise, CO = E.CO;
  /* the rotors flown are the rotors drawn: every hub's offset from the first, in all three axes */
  const drawn = E.aircraftGeometry(inp, SR).bodies.filter((b) => b.kind === "rotor"), hubs = rc.hubs ?? [];
  const off = (h, h0) => [h.x - h0.x, h.y - h0.y, h.z - h0.z];
  const gap = drawn.length === n && hubs.length === n
    ? Math.max(...drawn.map((b, j) => Math.max(...off(b, drawn[0]).map((d, c) => Math.abs(d - off(hubs[j], hubs[0])[c])))))
    : Infinity;
  must(`the rotors it flies are the rotors drawn, heights included (${hubs.length} flown, ${drawn.length} drawn, worst ${gap.toExponential(2)} m)`, gap <= 1e-6 * SR.propDiam);
  must(`and they are not all level (${[...new Set(hubs.map((h) => h.z.toFixed(3)))].join(", ")} m)`, new Set(hubs.map((h) => h.z.toFixed(6))).size > 1);
  const re = E.RC.rotorborneCruise({ W: SR.MTOW * G, V: inp.vCruise, rho: atm.rho, a: atm.a, R, sigma: SR.solidityUsed,
    Vtip: inp.tipSpeed ?? 167.64, Dq: rc.Dq_m2, hubs: drawn.map((b) => ({ x: b.x, y: b.y, z: b.z })) });
  must(`its L/De recomputed from the sizing's MTOW, rotor, solidity, tip speed, cruise air, D/q and the drawn rotors: ${re.LDe.toFixed(4)} against ${rc.LDe}`,
    Math.abs(re.LDe / rc.LDe - 1) <= 2e-3);
  must(`its factors are the drawn rotors' (${rc.xf.join(", ")})`, rc.xf.length === n && rc.xf.every((x, j) => Math.abs(x - re.xf[j]) <= 1e-4));
  const vAt = re.xf.map((x) => E.RC.idealInflow(re.T * Math.max(0, 1 + x), atm.rho, Math.PI * R * R, inp.vCruise, re.alpha));
  const again = E.RC.interferenceFactors(re.hubs, R, re.alpha, inp.vCruise, vAt).x;
  must(`its factors are at their fixed point: flown again on the inflows they give, they return (worst ${Math.max(...again.map((x, j) => Math.abs(x - re.xf[j]))).toExponential(2)})`,
    again.every((x, j) => Math.abs(x - re.xf[j]) <= 1e-8));
  const aft = re.hubs.map((h, j) => ({ h, x: re.xf[j] })), xMid = (Math.max(...re.hubs.map((h) => h.x)) + Math.min(...re.hubs.map((h) => h.x))) / 2;
  const loadA = aft.filter((q) => q.h.x > xMid + 1e-9).map((q) => q.x), loadF = aft.filter((q) => q.h.x < xMid - 1e-9).map((q) => q.x);
  must(`the wake falls aft: every rotor aft of the ring's centre carries more than any ahead of it (${re.xf.map((x) => x.toFixed(2)).join(" ")})`,
    loadA.length && loadF.length && Math.min(...loadA) > Math.max(...loadF));
  const mir = aft.every((q) => { const m = aft.find((o) => Math.abs(o.h.x - q.h.x) < 1e-6 && Math.abs(o.h.y + q.h.y - 2 * (re.hubs.reduce((s2, h) => s2 + h.y, 0) / n)) < 1e-6); return m && Math.abs(m.x - q.x) <= 1e-9; });
  must("the factors mirror left to right", mir);
  const etaRB = inp.powertrainEta ?? 0.845;
  must(`its cruise power is the model's rotor power over the powertrain (${SR.Pcr} kW against ${(rc.P_kW / etaRB).toFixed(2)})`,
    Math.abs(SR.Pcr / (rc.P_kW / etaRB) - 1) <= 2e-3);
  must("its skids are flown (skids.dragFlown)", SR.skids?.dragFlown === true);
  must(`the skids flown are the skids drawn (${rc.DqSkids_m2} against ${SR.skids?.dragArea?.toFixed(4)} m^2)`,
    Math.abs(rc.DqSkids_m2 / SR.skids.dragArea - 1) <= 1e-3);
  must(`the D/q flown is the D/q reported (${rc.Dq_m2} against ${SR.dragAreas?.total} m^2)`, Math.abs(rc.Dq_m2 / SR.dragAreas.total - 1) <= 1e-3);
  const { SR: S2 } = size({ ...mc, tipSpeed: 150 });
  must(`it responds to its rotor: tip speed 150 m/s gives L/De ${S2.LDact} against ${SR.LDact}`, !!S2.rotorCruise && Math.abs(S2.LDact / SR.LDact - 1) > 0.01);
  notes.push(`app multicopter: ${n} rotors D ${SR.propDiam} m, MTOW ${SR.MTOW.toFixed(1)} kg, L/De ${rc.LDe} (rotor ${rc.rotorLDe}); `
    + `cruise ${rc.P_kW} kW = induced ${rc.Pi_kW} + profile ${rc.Po_kW} + parasite ${rc.Pp_kW}; D/q ${rc.Dq_m2} m^2 of which skids ${rc.DqSkids_m2}; `
    + `mu ${rc.mu}, CT/s ${rc.CTsigma}, advancing tip Mach ${rc.advTipMach}, tilt ${rc.tiltDeg} deg; tip speed 150: L/De ${S2.LDact}`);
  /* 5  where it does not apply */
  const LDt = (k) => E.CONFIG_DEFAULTS[k].LD_target;
  const { SR: Sc } = size({ ...mc, rotorArrangement: "coaxial" });
  must(`the coaxial multicopter keeps NASA's L/De (${Sc.LDact}, rotorCruise ${!!Sc.rotorCruise})`, Sc.rotorArrangement === "coaxial" && !Sc.rotorCruise && Sc.LDact === LDt("multicopter"));
  const { SR: Sb } = size(E.switchLayout(E.DEFAULT_PARAMS, "sideBySide", E.runSizing).next);
  must(`the side-by-side keeps NASA's L/De (${Sb.LDact})`, !Sb.rotorCruise && Sb.LDact === LDt("sideBySide"));
  const { SR: Sf } = size({ ...mc, rotorborneLoD: 6.5 });
  must(`a fixed p.rotorborneLoD wins (${Sf.LDact})`, !Sf.rotorCruise && Sf.LDact === 6.5);
  const quad = E.NV.NASA_VEHICLES.find((v) => v.configType === "multicopter"), pq = E.NV.paramsFor(quad);
  const Sq = E.runSizing(pq);
  must(`NASA's benchmark quadrotor keeps its published L/De (${Sq.LDact})`, !Sq.rotorCruise && Sq.LDact === quad.LoDe);
  const pq2 = { ...pq }; delete pq2.rotorborneLoD;
  const Sq2 = E.runSizing(pq2);
  if (Sq2.rotorCruise) notes.push(`reported, not checked: NASA's Quad-E sized here with the prediction: L/De ${Sq2.rotorCruise.LDe} against NASA's ${quad.LoDe}, `
    + `on the app's D/q ${Sq2.rotorCruise.Dq_m2} m^2 against NASA's ${(12.9 * FT * FT).toFixed(4)} (hub CD .0040 against the deck's .0045 with arms, no pylons)`);
  return { out, notes };
}

function findings(E) {
  const m = moduleFindings(E);
  if (m.out.length) return m;
  const e = engineFindings(E);
  return { out: e.out, notes: [...m.notes, ...e.notes] };
}

const RCm = "src/engine/rotorcruise.js", EN = "src/engine.js";
const MUTANTS = [
  { name: "F_P as the classical 1 + 4.65 mu^2", file: RCm, from: "  return 4 * s / npsi;", to: "  return 1 + 4.65 * mu * mu + 0 * s;" },
  { name: "F_P dropped", file: RCm, from: "  return 4 * s / npsi;", to: "  return 1 + 0 * s;" },
  { name: "no rotor on rotor", file: RCm, from: "const on = s > 0 ? level * s : 0;", to: "const on = 0 * s;" },
  { name: "the front rotor's upstream share dropped", file: RCm, from: "x[f] += on * (2 - fw);", to: "x[f] += 0 * fw;" },
  { name: "the rear rotor takes it all at any stagger", file: RCm, from: "fw = wakeDevelopment(X / R, K.wakeT);", to: "fw = 2 + 0 * X;" },
  { name: "no wake development: every pair shared as abeam", file: RCm, from: "fw = wakeDevelopment(X / R, K.wakeT);", to: "fw = 1 + 0 * X;" },
  { name: "the wake developing upstream", file: RCm, from: "fw = wakeDevelopment(X / R, K.wakeT);", to: "fw = wakeDevelopment(-X / R, K.wakeT);" },
  { name: "the stagger along the body, not the stream", file: RCm, from: "const X = dx * ca - dzb * sa;", to: "const X = dx + 0 * sa;" },
  { name: "the drawn heights ignored", file: RCm, from: "dzb = (hubs[r].z ?? 0) - (hubs[f].z ?? 0);", to: "dzb = 0;" },
  { name: "the gap without the trim pitch", file: RCm, from: "const dz = dzb * ca + dx * sa + drop;", to: "const dz = dzb * ca + drop;" },
  { name: "the gap without the wake's drop", file: RCm, from: "const dz = dzb * ca + dx * sa + drop;", to: "const dz = dzb * ca + dx * sa;" },
  { name: "the wake blind laterally", file: RCm, from: "const s = mutualInduction(dy / R, dz / R),", to: "const s = mutualInduction(0, dz / R)," },
  { name: "the upwash credited", file: RCm, from: "const on = s > 0 ? level * s : 0;", to: "const on = level * s;" },
  { name: "Prandtl's level, not NASA's", file: RCm, from: "const level = K.xfDeck / (wakeDevelopment(K.deckStaggerR, K.wakeT) * mutualInduction(0, K.deckGapR));", to: "const level = 1;" },
  { name: "a uniform loading for the elliptic one", file: RCm, from: "Math.sin(((k + 1) * Math.PI) / (SIGMA_N + 1)) ** 2);", to: "1 + 0 * k);" },
  { name: "the wake's downwash with the wrong sign beside it", file: RCm, from: "return 1 - (y * rr + z * ri) / d;", to: "return 1 + (y * rr + z * ri) / d;" },
  { name: "the factors short of their fixed point", file: RCm, from: "for (let it = 0; it < 50; it++) {", to: "for (let it = 0; it < 1; it++) {" },
  { name: "the cruise hubs level", file: EN, from: "return { x, y: a * Math.sin(th), z };", to: "return { x, y: a * Math.sin(th), z: 0 * z };" },
  { name: "no edgewise growth of kappa", file: RCm, from: "(K.kappaEdge - kAxial) * Math.pow(mu / K.muEdge, K.Xe)", to: "0" },
  { name: "kappa without its thrust variation", file: RCm, from: "K.kh1 * dh + K.kh2 * Math.pow(Math.abs(dh), K.Xh2)", to: "0" },
  { name: "kappa unclamped", file: RCm, from: "Math.max(K.kappaMin, k)", to: "k" },
  { name: "no stall drag", file: RCm, from: "const stall = ds > 0 ?", to: "const stall = false ?" },
  { name: "no compressibility drag", file: RCm, from: "const comp = dM > 0 ?", to: "const comp = false ?" },
  { name: "no separation drag", file: RCm, from: "(dsep > 0 ? K.dSep", to: "(false ? K.dSep" },
  { name: "no edgewise profile drag", file: RCm, from: "+ K.df2 * Math.pow(mu, K.Xf)", to: "+ 0" },
  { name: "the parasite drag halved", file: RCm, from: "const D = 0.5 * rho * V * V * Dq;", to: "const D = 0.25 * rho * V * V * Dq;" },
  { name: "the disk untilted", file: RCm, from: "const alpha = Math.atan2(D, W);", to: "const alpha = 0 * Math.atan2(D, W);" },
  { name: "the thrust without the drag", file: RCm, from: "const T = Math.hypot(W, D) / n;", to: "const T = W / n;" },
  { name: "muz dropped", file: RCm, from: "muz = V * Math.sin(alpha) / Vtip;", to: "muz = 0;" },
  { name: "the advancing tip without muz", file: RCm, from: "(Vtip / a) * Math.hypot(1 + mu, muz)", to: "(Vtip / a) * (1 + mu)" },
  { name: "the inflow against the tilt", file: RCm, from: "const s = Math.hypot(vx, vz + v)", to: "const s = Math.hypot(vx, v - vz)" },
  { name: "the loop sizes on NASA's L/De", file: EN, from: "(rotorCruiseOut ? rotorCruiseOut.LDe : rotorborneLoD);  // @formula FORMULA-SIZING-212", to: "rotorborneLoD;  // @formula FORMULA-SIZING-212" },
  { name: "the result reports NASA's L/De", file: EN, from: "(rotorCruiseOut ? rotorCruiseOut.LDe : rotorborneLoD);  // @formula FORMULA-SIZING-302", to: "rotorborneLoD;  // @formula FORMULA-SIZING-302" },
  { name: "the skids not flown", file: EN, from: "Dq: fDq_i + skidDq_i,", to: "Dq: fDq_i," },
  { name: "the skids flown at the ring centre", file: EN, from: "xCG: +(xCGcruise ?? fL_i * 0.5).toFixed(3),", to: "xCG: +(fL_i * 0.5).toFixed(3)," },
  { name: "the coaxial multicopter predicted", file: EN, from: "cfgOut?.key === \"multicopter\" && !isCoaxial;", to: "cfgOut?.key === \"multicopter\";" },
  { name: "a fixed L/De overridden", file: EN, from: "const rotorCruisePredicted = p?.rotorborneLoD == null && ", to: "const rotorCruisePredicted = " },
  { name: "the skids said not flown", file: EN, from: "dragFlown:rotorCruiseOut!=null }", to: "dragFlown:false }" },
  { name: "the cruise hubs unturned", file: EN, from: "const n = nRotorStations, t = ringTurnFor(n), D = 2 * R;", to: "const n = nRotorStations, t = 0 * ringTurnFor(n), D = 2 * R;" },
];

let fail = false;
try {
  const E = await engineWith();
  const { out, notes } = findings(E);
  console.log("The multicopter's cruise, predicted from its own rotors and drag (NDARC energy method, NASA's quadrotor deck; CHG-144): the engine as it is");
  if (out.length) { fail = true; for (const x of out) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check");
  for (const x of notes) console.log("        " + x);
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
console.log(fail ? "\nRotor cruise: FAILED" : "\nRotor cruise: all checks pass, all mutants caught");
if (fail) process.exit(1);
