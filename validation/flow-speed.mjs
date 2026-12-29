#!/usr/bin/env node
/* =====================================================================
   THE SOLVER'S SPEED — GATE (CHG-121)
   =====================================================================
   The Wind tunnel tab's lattice solver (src/engine/flow-lbm/d2q9.js)
   keeps a cell's nine populations side by side in one array, multiplies
   the equilibrium by 1/9 and 1/36 where it divided by 9 and 36, and
   works the departures f - f_eq out once for the eddy viscosity and the
   collision. A copy of the solver as CHG-120 left it is kept beside this
   gate (validation/lib/d2q9-chg120.js). What it proves:

   1. THE COPY is CHG-120's solver: its text after the copy's own note
      has the SHA-256 pinned here, that of src/engine/flow-lbm/d2q9.js
      at CHG-120 (commit b816d9a), line ends set to LF.
   2. THE SAME FLOW. The two solvers, started alike and stepped alike,
      give every population, the density, both momenta and the force on
      the body within 1e-12 of each other (measured: 2.5e-14 at most,
      the reciprocals' rounding), in six cases: the page's start on each
      of the three lattices (1,000 steps: the section, the calm rule, the
      eddy viscosity, the sponge, smooth walls, the pressure outlet); the
      section turned to 20 degrees and back in the running flow on the
      coarsest (400, 300 and 300 steps); a cylinder between walls, with the carried
      outlet and neither the eddy viscosity nor the calm rule (800 steps);
      and every cell by the general pull (the option plain, 300 steps).
      A cell set by place() and stepped agrees too.
   3. FASTER. On the coarsest and on the finest lattice as the page
      starts them, the two solvers run in turn, the order alternating
      from round to round, and the median of the rounds' ratios of steps
      a second is at least 1.1 (measured 1.33 and 1.46 while another
      project's tests were running on the machine). Each timing loads
      both solvers afresh; CHG-120's against itself is the first mutant
      (eight runs of that: medians 0.98 to 1.04).
   MUTANTS. Nine defects, each put back in a copy of the solver (or of
   the kept copy), must each fail the gate.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
const SOLVER = "src/engine/flow-lbm/d2q9.js", COPY = "validation/lib/d2q9-chg120.js";
const CHG120_SHA256 = "c5a203e83f324f83ccf2177d0fba11fd42df3ab2162946550e405a0ecfb2ff2b";
const SAME = 1e-12, FASTER = 1.1;
const e2 = (v) => v.toExponential(2);

const W = await import(pathToFileURL(join(ROOT, "src/lib/wind-tunnel.js")).href);
const { nacaPoints } = await import(pathToFileURL(join(ROOT, "src/engine/section-flow/geometry.js")).href);
const NACA = nacaPoints("2412");

/* Each solver text is loaded from a file of its own, so that a mutant is a module like the others. */
const dir = mkdtempSync(join(ROOT, "node_modules", ".flow-speed-"));
let nLoad = 0;
const load = async (text) => { const f = join(dir, `s${nLoad++}.mjs`); writeFileSync(f, text); return import(pathToFileURL(f).href); };
const copyBody = (text) => text.split("\n").slice(3).join("\n");

/* The cases: each makes a lattice from a solver module and steps it; both solvers take the same calls. */
const page = (grid) => {
  const plan = W.tunnelPlan({ grid, reynolds: W.DEFAULTS.reynolds });
  return { plan, make: (K) => {
    const L = K.createD2Q9({ nx: plan.nx, ny: plan.ny, tau: K.tauFor(plan.speed, plan.chord, plan.reynolds), sides: "slip", outlet: "pressure",
      farSpeed: plan.speed, smagorinsky: plan.eddy, sponge: plan.sponge, spongeTau: 1, calm: plan.calm });
    const body = W.bodyMask(plan, NACA, W.DEFAULTS.angle);
    for (let n = 0; n < L.N; n++) if (body.solid[n]) L.solid[n] = K.BODY;
    L.reset(); return L;
  } };
};
const steps = (L, k) => { for (let i = 0; i < k; i++) L.step(); };
const CASES = [
  ...["fast", "std", "fine"].map((grid) => ({ name: `the page's start on the ${grid} lattice, 1,000 steps`, quick: grid === "fast",
    run: (K) => { const L = page(grid).make(K); steps(L, 1000); return L; } })),
  { name: "the section turned to 20 degrees and back in the running flow, 400 + 300 + 300 steps", quick: true,
    run: (K) => {
      const { plan, make } = page("fast"), L = make(K);
      steps(L, 400); L.remask(W.bodyMask(plan, NACA, 20).solid); steps(L, 300); L.remask(W.bodyMask(plan, NACA, W.DEFAULTS.angle).solid); steps(L, 300);
      return L;
    } },
  { name: "a cylinder between walls, the carried outlet, no eddy viscosity, no calm rule, 800 steps", quick: true,
    run: (K) => {
      const L = K.createD2Q9({ nx: 160, ny: 64, tau: 0.6, sides: "walls", outlet: "carry", farSpeed: 0.05 });
      for (let y = 0; y < 64; y++) for (let x = 0; x < 160; x++) if ((x - 40) ** 2 + (y - 31.5) ** 2 < 64) L.solid[y * 160 + x] = K.BODY;
      L.reset(); steps(L, 800); return L;
    } },
  { name: "every cell by the general pull (plain), 300 steps", quick: true,
    run: (K) => {
      const plan = W.tunnelPlan({ grid: "fast" });
      const L = K.createD2Q9({ nx: plan.nx, ny: plan.ny, tau: K.tauFor(plan.speed, plan.chord, plan.reynolds), sides: "slip", outlet: "pressure",
        farSpeed: plan.speed, smagorinsky: plan.eddy, sponge: plan.sponge, spongeTau: 1, calm: plan.calm, plain: true });
      const body = W.bodyMask(plan, NACA, W.DEFAULTS.angle);
      for (let n = 0; n < L.N; n++) if (body.solid[n]) L.solid[n] = K.BODY;
      L.reset(); steps(L, 300); return L;
    } },
  { name: "a cell set by place() in a running flow, 200 + 200 steps", quick: true,
    run: (K) => { const { make } = page("fast"), L = make(K); steps(L, 200); L.place(60 * 288 + 20, 1.02, 0.08, -0.03); steps(L, 200); return L; } },
];
/* The largest difference between two lattices: every population, the density, both momenta, the force. */
function difference(A, B) {
  let d = Math.max(Math.abs(A.forceX - B.forceX), Math.abs(A.forceY - B.forceY));
  for (let n = 0; n < A.N; n++) {
    d = Math.max(d, Math.abs(A.rho[n] - B.rho[n]), Math.abs(A.ux[n] - B.ux[n]), Math.abs(A.uy[n] - B.uy[n]));
    const p = A.populations(n), q = B.populations(n);
    for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(p[i] - q[i]));
  }
  return Number.isNaN(d) ? Infinity : d;
}
/* The cases a solver gets wrong, against the copy; with quick, only the quick ones. */
function sameFlow(K, R, quick) {
  const bad = [], seen = [];
  for (const c of CASES) {
    if (quick && !c.quick) continue;
    const d = difference(c.run(K), c.run(R));
    seen.push(d);
    if (!(d < SAME)) bad.push(`${c.name}: ${e2(d)}`);
  }
  return { bad, seen };
}
/* Rounds of two solver texts in turn, each loaded afresh (a solver that has already run other cases has been compiled
   for them too, and a fresh one beside it was measured 8 % faster with the same text); the median of the ratios. */
async function ratio(textA, textB, grid, rounds, k) {
  const { make } = page(grid), A = make(await load(textA)), B = make(await load(textB));
  steps(A, 200); steps(B, 200);
  const rate = (L) => { const t0 = performance.now(); steps(L, k); return k / ((performance.now() - t0) / 1000); };
  const r = [];
  for (let i = 0; i < rounds; i++) {
    let a, b;
    if (i % 2) { b = rate(B); a = rate(A); } else { a = rate(A); b = rate(B); }
    r.push(a / b);
  }
  const s = [...r].sort((x, y) => x - y);
  return { median: s[s.length >> 1], all: r };
}
const copyChecks = (copyText) => {
  const sha = createHash("sha256").update(copyBody(copyText), "utf8").digest("hex");
  return sha === CHG120_SHA256 ? [] : [`the copy's SHA-256 is ${sha.slice(0, 16)}...`];
};

try {
  const solverText = read(SOLVER), copyText = read(COPY);
  const K = await load(solverText), R = await load(copyBody(copyText));

  console.log("1. THE COPY");
  const cb = copyChecks(copyText);
  check(cb.length === 0, `validation/lib/d2q9-chg120.js is CHG-120's solver: its text after the note has the pinned SHA-256`, cb.join("; ") || CHG120_SHA256);

  console.log("\n2. THE SAME FLOW");
  const sf = sameFlow(K, R, false);
  CASES.forEach((c, i) => check(sf.seen[i] < SAME, `${c.name}: every population, the density, both momenta and the force within ${e2(SAME)} of CHG-120's solver`, `largest difference ${e2(sf.seen[i])}`));

  console.log("\n3. FASTER");
  for (const [grid, rounds, k] of [["fast", 9, 600], ["fine", 5, 300]]) {
    const q = await ratio(solverText, copyBody(copyText), grid, rounds, k);
    check(q.median >= FASTER, `on the ${grid} lattice the solver takes at least ${FASTER} times CHG-120's steps a second (the median of ${rounds} rounds in turn)`,
      `median ${q.median.toFixed(3)}; rounds ${q.all.map((x) => x.toFixed(2)).join(" ")}`);
  }

  console.log("\n-- mutants: each defect put back must fail --");
  const M = (label, edit, want, file = SOLVER) => ({ label, edit, want, file });
  const MUTANTS = [
    M("the solver put back as CHG-120 left it", () => copyBody(copyText), "speed"),
    M("a pull from the wrong neighbour", (s) => s.replace("p1 = F[9 * (n - 1) + 1];", "p1 = F[9 * (n + 1) + 1];"), "same"),
    M("1/9 cut to ten places", (s) => s.replace("(base + 3 * u + 4.5 * u * u) * (1 / 9)", "(base + 3 * u + 4.5 * u * u) * 0.1111111111"), "same"),
    M("a departure from the wrong population", (s) => s.replace("n3 = p3 - e3,", "n3 = p3 - e1,"), "same"),
    M("the collision's sign turned", (s) => s.replace("G[o + 6] = p6 - om * n6;", "G[o + 6] = p6 + om * n6;"), "same"),
    M("a cell the body has left not set to rest", (s) => s.replace("if (now === FLUID) for (let i = 0; i < 9; i++) cur[9 * n + i] = WEIGHT[i];", "if (now === FLUID) for (let i = 1; i < 9; i++) cur[9 * n + i] = WEIGHT[i];"), "same"),
    M("place() writes the wrong cell", (s) => s.replace("for (let i = 0; i < 9; i++) cur[9 * n + i] = feq[i]; rho[n]", "for (let i = 0; i < 9; i++) cur[9 * n + 9 + i] = feq[i]; rho[n]"), "same"),
    M("a link's force on the body dropped", (s) => s.replace("if (t === BODY) fx += 2 * v; } else v = F[9 * (n + 1) + 3]", "if (t === BODY) fx += 0 * v; } else v = F[9 * (n + 1) + 3]"), "same"),
    M("the kept copy changed", (s) => s.replace("const e0 = (4 / 9) * base;", "const e0 = 0.4444444444444444 * base;"), "copy", COPY),
  ];
  let killed = 0;
  for (const m of MUTANTS) {
    const src = m.file === COPY ? copyText : solverText, edited = m.edit(src);
    if (edited === src) throw new Error(`mutant did not apply: ${m.label}`);
    let got;
    if (m.want === "copy") got = copyChecks(edited);
    else if (m.want === "speed") { const q = await ratio(edited, copyBody(copyText), "fast", 9, 600); got = q.median >= FASTER ? [] : [`median ratio ${q.median.toFixed(3)}`]; }
    else got = sameFlow(await load(edited), R, true).bad;
    const ok = got.length > 0;
    if (ok) killed++;
    console.log(`  ${ok ? "killed" : "LIVED "}  ${m.label}${ok ? `: ${got[0].slice(0, 110)}` : ""}`);
  }
  check(killed === MUTANTS.length && MUTANTS.length === 9, `all ${MUTANTS.length} mutants fail the gate`, `${killed} of ${MUTANTS.length} killed`);
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  FAIL: ${f}`); process.exit(1); }
