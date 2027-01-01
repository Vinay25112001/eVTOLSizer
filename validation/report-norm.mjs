/* report-norm.mjs — GATE: what `npm run report:check` may ignore, and what it
   must not (CHG-149).

   report:check compares the committed VALIDATION.md with the report the CI
   runner produces, after lib/report-norm.mjs's NORM has taken out what differs
   between two honest runs: durations, the commit hash, the branch fence, the
   Python name, and since CHG-149 numbers at rounding level (1e-10 and below)
   and flow-speed's measured speed ratios.
   Each rule is a hole in the comparison, so this gate holds each to its size:
   the lines the runner really printed differently must come out equal, and a
   change in a result, a count, a verdict or a number from 1e-9 up must not.
   The pairs marked "run 53090957836" are the committed and the runner's lines
   of that CI run on db36323, the run that showed the round-off. The pairs
   marked "two runs" are flow-speed's lines from two runs on this machine
   (the committed report and the reversed-listing probe, CHG-149).
   Since CHG-150 it also holds the Node pin: verify.yml must name one version
   exactly, the reader must find it and nothing looser, and report.mjs's
   refusal must turn away the runner of run 53125347630 (Node 24.24.0 against
   a report written on 24.18.0) and accept the Node the pin names.
   Since CHG-160 it also holds sameLine, what the check allows between two
   lines beyond NORM: the last digits of a double and a long iteration count,
   as another C library's pow leaves them. The pairs marked "run 53155054619"
   are the committed and the runner's lines of that run on e4c6c90, whose
   runner had the very Node the report was written on. Every pair, old and
   new, is now compared as report:check compares it: NORM, then sameLine.
   compareReports is held on a three-line report, and report.mjs is read to
   see that the check goes through it.
   Run: node validation/report-norm.mjs */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pinnedNode, nodeRefusal } from "./lib/report-norm.mjs";

let n = 0, failed = 0;
const check = (name, ok, detail = "") => {
  n++; if (!ok) failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const SAME = [
  ["run 53090957836: section-flow's closure errors", "          NACA 2412 a 2: 7.77e-16; NACA 0012 a 5: 4.44e-16; NACA 23012 a 8: 4.44e-16",
    "          NACA 2412 a 2: 1.67e-16; NACA 0012 a 5: 1.43e-17; NACA 23012 a 8: 4.44e-16"],
  ["run 53090957836: section-flow's Newton residual", "          13 iterations, residual 3.99e-12", "          13 iterations, residual 1.47e-12"],
  ["run 53090957836: section-flow's edge-velocity residuals", "          5.12e-15 and 3.59e-12", "          5.08e-15 and 2.24e-12"],
  ["run 53090957836: the residual beside an unchanged lift and drag", "          16 iterations, residual 3.92e-13; cl 1.338263, cd 0.008902",
    "          16 iterations, residual 1.19e-12; cl 1.338263, cd 0.008902"],
  ["a round-off value whose sign flips", "  the end has no curvature error -2.22e-15", "  the end has no curvature error 3.1e-16"],
  ["a measured duration", "<details><summary><code>x.mjs</code> — exit 0, 19184 ms</summary>", "<details><summary><code>x.mjs</code> — exit 0, 20001 ms</summary>"],
  ["the commit the report was made from", '{"commit":"db36323","dirty":false}', '{"commit":"7bfa5ef","dirty":true}'],
  ["two runs: flow-speed's measured speed-up", "          median 1.277; rounds 1.28 1.40 1.72 1.12 1.11 1.44 1.19 1.26 1.92",
    "          median 1.602; rounds 1.60 1.55 1.58 1.51 1.60 1.37 1.70 1.87 1.68"],
  ["flow-speed's old solver killed at another ratio (the second value constructed)", "  killed  the solver put back as CHG-120 left it: median ratio 0.988",
    "  killed  the solver put back as CHG-120 left it: median ratio 0.941"],
];
const DIFFER = [
  ["the lift in its seventh digit", "  cl 1.338263, cd 0.008902", "  cl 1.338264, cd 0.008902"],
  ["an iteration count", "  13 iterations, residual 3.99e-12", "  14 iterations, residual 3.99e-12"],
  ["a number at 1e-9, the first compared", "  residual 3.99e-9", "  residual 1.47e-9"],
  ["a viscosity in its seventh digit", "  MU0 = 1.789000e-5 Pa*s", "  MU0 = 1.789001e-5 Pa*s"],
  ["a round-off value that grows into a result", "  worst 2.5e-10", "  worst 2.5e-3"],
  ["a verdict", "  PASS  converged", "  FAIL  converged"],
  ["a thrust", "  T 628.4 N, efficiency 0.2959", "  T 628.5 N, efficiency 0.2959"],
  ["two runs: flow-speed's old solver killed, then not", "  killed  the solver put back as CHG-120 left it: median ratio 0.988",
    "  LIVED   the solver put back as CHG-120 left it"],
  ["a median that is a result (rotor-data)", "          mi_4x2.7_static_0564rd             worst 6.53 %  (median 1.53 %, n=19)",
    "          mi_4x2.7_static_0564rd             worst 6.53 %  (median 1.54 %, n=19)"],
  ["a flight time (aircraft-free-flight)", "  — -155.41 m vs -155.41 m over 24.0 s", "  — -155.41 m vs -155.41 m over 24.1 s"],
];
/* The last bits (CHG-160). */
const LAST_SAME = [
  ["run 53155054619: section-flow's coefficients at a double's last digits",
    "          (a) 0:<round-off>/0.005393691091287003/<round-off> 4:0.4277472734907487/0.007277602707834739/0.006036392347152548; (b) 0:0.695302174865475",
    "          (a) 0:<round-off>/0.005393691091287028/<round-off> 4:0.42774727349075164/0.007277602707834783/0.0060363923471518505; (b) 0:0.6953021748654749"],
  ["run 53155054619: cgrid's S1223, 615 iterations and 614",
    "  PASS  S1223: gridded, the flow at 5 degrees converges   615 iterations, CL 1.8117, CD 0.01943",
    "  PASS  S1223: gridded, the flow at 5 degrees converges   614 iterations, CL 1.8117, CD 0.01943"],
  ["run 53155054619: cgrid's NACA 4412, 597 iterations and 595",
    "  PASS  NACA 4412: gridded (edge closed by 0.26 %), the flow at 5 degrees converges   597 iterations, CL 0.9689, CD 0.01121",
    "  PASS  NACA 4412: gridded (edge closed by 0.26 %), the flow at 5 degrees converges   595 iterations, CL 0.9689, CD 0.01121"],
  ["a double exact on one machine, a bit off on the other (constructed)", "  x 0.5", "  x 0.5000000000000001"],
  ["the same, the other way round (constructed)", "  x 0.5000000000000001", "  x 0.5"],
  ["a double printed in 15 digits on both, nine bits apart (constructed)", "  (b) 0:0.695302174865475", "  (b) 0:0.695302174865476"],
];
const LAST_DIFFER = [
  ["a full-precision coefficient moved by 3e-9 of itself", "  4:0.4277472734907487", "  4:0.42774727477399055"],
  ["a full-precision coefficient whose sign flipped", "  0:0.005393691091287003", "  0:-0.005393691091287003"],
  ["the words beside full-precision numbers", "          (a) 0:0.005393691091287003", "          (c) 0:0.005393691091287003"],
  ["a number printed to 14 digits, moved in its last", "  ratio 1.2345678901234", "  ratio 1.2345678901235"],
  ["cgrid's count moved by more than 1 % (615 to 622)", "  converges   615 iterations, CL 1.8117", "  converges   622 iterations, CL 1.8117"],
  ["the lift beside an allowed count", "  converges   615 iterations, CL 1.8117", "  converges   614 iterations, CL 1.8118"],
  ["a count of something else", "  615 cells, CL 1.8117", "  614 cells, CL 1.8117"],
  ["a mean iteration count, which is a result", "  mean 615.2 iterations", "  mean 614.9 iterations"],
  ["a number added", "  closed in 9", "  closed in 9-12"],
];
const pairs = (mod) => {
  const same = (a, b) => mod.sameLine(mod.NORM(a), mod.NORM(b));
  return {
    same: [...SAME, ...LAST_SAME].filter(([, a, b]) => !same(a, b)).map(([w]) => w),
    differ: [...DIFFER, ...LAST_DIFFER].filter(([, a, b]) => same(a, b)).map(([w]) => w),
  };
};
/* compareReports on three lines and a fourth the build added: the first line
   differs only in a duration NORM takes out, the second only by an allowed
   count, the third not at all, the fourth is new. */
const REPORT_A = "x.mjs — exit 0, 19184 ms\n  converges   615 iterations, CL 1.8117\nend";
const REPORT_B = "x.mjs — exit 0, 20001 ms\n  converges   614 iterations, CL 1.8117\nend\nnew line";
const cmpFaults = (mod) => {
  const r = mod.compareReports(REPORT_A, REPORT_B);
  return JSON.stringify([r.differ, r.within]) === "[[3],[1]]" ? [] : [`compareReports gave differ ${JSON.stringify(r.differ)}, within ${JSON.stringify(r.within)}`];
};
/* The pin (CHG-150): workflow lines and what the reader must make of them. */
const PINS = [
  ["the workflow as it was, the newest 24", "          node-version: 24\n", null],
  ["a range", "          node-version: 24.x\n", null],
  ["a pin commented out", "          # node-version: 24.18.0\n", null],
  ["an exact version", "          node-version: 24.18.0\n", "24.18.0"],
  ["quoted, with a v", "          node-version: 'v24.18.0'\n", "24.18.0"],
  ["with a comment after it", "          node-version: 24.18.0  # the report's\n", "24.18.0"],
];
const PINNED = "          node-version: 24.18.0\n";
const REFUSE = [
  ["run 53125347630's runner against the pin", "v24.24.0", PINNED],
  ["another major", "v22.18.0", PINNED],
  ["the pinned Node against the old floating line", "v24.18.0", "          node-version: 24\n"],
];
const ACCEPT = [["the Node the pin names", "v24.18.0", PINNED]];
const pinFaults = (read, refuse) => [
  ...PINS.filter(([, y, want]) => read(y) !== want).map(([w]) => `read: ${w}`),
  ...REFUSE.filter(([, v, y]) => refuse(v, y) === null).map(([w]) => `let in: ${w}`),
  ...ACCEPT.filter(([, v, y]) => refuse(v, y) !== null).map(([w]) => `turned away: ${w}`),
];

console.log("REPORT NORM GATE");
console.log("=".repeat(78));
const LIB = await import("./lib/report-norm.mjs");
const P = pairs(LIB);
check(`the ${SAME.length + LAST_SAME.length} pairs that differ between honest runs compare equal`, P.same.length === 0,
  P.same.join("; ") || "run 53090957836's four, a sign, a duration, a commit, two speeds; run 53155054619's three, and three doubles at their last digits");
check(`the ${DIFFER.length + LAST_DIFFER.length} pairs that differ in a result still differ`, P.differ.length === 0,
  P.differ.join("; ") || "a lift, a count, 1e-9, a viscosity, growth, a verdict, a thrust, a mutant's fate, a median, a flight time; a coefficient at 3e-9, a sign, words, 14 digits, 1.1 % of a count, a lift, cells, a mean, a number added");
{
  const F = cmpFaults(LIB);
  check("compareReports: a duration is no difference, an allowed count is named, a new line fails", F.length === 0, F.join("; ") || "differ [3], within [1]");
}
{
  const src = readFileSync(fileURLToPath(new URL("./report.mjs", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  const i = src.indexOf("const cmp = compareReports(committed, body);"), j = src.indexOf("if (cmp.differ.length) {"), k = src.indexOf('console.log("\\nPASS: VALIDATION.md matches');
  const ok = i > 0 && j > i && k > j && !src.includes("NORM(committed) !== NORM(body)") && src.includes("for (const i of cmp.differ.slice(0, 200))");
  check("report.mjs's check goes through compareReports, and fails on its `differ`", ok, ok ? "compared, failed on, printed from" : `at ${i}, ${j}, ${k}`);
}
const PF = pinFaults(pinnedNode, nodeRefusal);
check(`the Node pin: ${PINS.length} workflow lines read as they must, ${REFUSE.length} Nodes turned away, the pinned one let in`, PF.length === 0,
  PF.join("; ") || "a bare major, a range and a commented-out line are no pin; 24.24.0, 22.18.0 and a floating pin are refused");
{
  const yml = readFileSync(fileURLToPath(new URL("../.github/workflows/verify.yml", import.meta.url)), "utf8");
  const lines = yml.split(/\r?\n/).filter((l) => /^\s*node-version:/.test(l)).map((l) => l.trim());
  check("verify.yml names one Node version, exactly", lines.length === 1 && pinnedNode(yml) !== null, `${lines.length} line(s): ${lines.join(" | ")}`);
}

/* Mutants of lib/report-norm.mjs, each imported from a data: URL. Each one's
   quoted text must be in the module once, or the mutant would be the module
   itself, and each must fail one of the two checks above. */
/* Read as LF (CHG-150): a CRLF checkout, as Windows' autocrlf gives, would hide
   every mutant whose text ends in a newline, and its check would fail. */
const SRC = readFileSync(fileURLToPath(new URL("./lib/report-norm.mjs", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
const RULE = '  .replace(/-?\\b\\d\\.\\d+e-(?:1\\d|[2-9]\\d|\\d{3})\\b/g, "<round-off>")\n';
const MUTANTS = [
  ["the round-off rule dropped", RULE, ""],
  ["the round-off rule widened to every negative exponent", "e-(?:1\\d|[2-9]\\d|\\d{3})", "e-\\d+"],
  ["the round-off rule blind to the sign", '/-?\\b\\d\\.\\d+e-', '/\\b\\d\\.\\d+e-'],
  ["the durations no longer normalised", '  .replace(/\\d+(\\.\\d+)?\\s?ms\\b/g, "<t> ms")\n', ""],
  ["the speed rule dropped", '  .replace(/\\bmedian \\d+\\.\\d{3}; rounds(?: \\d+\\.\\d{2})+/g, "median <timing>; rounds <timing>")\n', ""],
  ["the speed rule widened to every median", "/\\bmedian ratio \\d+\\.\\d{3}\\b/g", "/\\bmedian (?:ratio )?\\d+\\.\\d+\\b/g"],
  ["the old solver's ratio not masked", '  .replace(/\\bmedian ratio \\d+\\.\\d{3}\\b/g, "median ratio <timing>")\n', ""],
  ["the pin read as a bare major", "(\\d+\\.\\d+\\.\\d+)", "(\\d+(?:\\.\\d+)*)"],
  ["a commented-out pin read", "/^[ \\t]*node-version:", "/node-version:"],
  ["the refusal comparing majors only", "if (version !== `v${pin}`)", "if (version.split(\".\")[0] !== `v${pin}`.split(\".\")[0])"],
  ["a double's last digits compared verbatim", "return Math.abs(X - Y) <= FULL_REL * Math.max(Math.abs(X), Math.abs(Y));", "return false;"],
  ["FULL_REL loosened to 1e-8", "FULL_REL = 1e-9", "FULL_REL = 1e-8"],
  ["FULL_REL tightened to 1e-14", "FULL_REL = 1e-9", "FULL_REL = 1e-14"],
  ["FULL_DIGITS lowered to 14", "FULL_DIGITS = 15", "FULL_DIGITS = 14"],
  ["FULL_DIGITS raised to 16", "FULL_DIGITS = 15", "FULL_DIGITS = 16"],
  ["only the committed side's digits counted", "digits(x) >= FULL_DIGITS || digits(y) >= FULL_DIGITS", "digits(x) >= FULL_DIGITS"],
  ["iteration counts compared verbatim", "return Math.abs(X - Y) <= ITER_REL * Math.max(X, Y);", "return false;"],
  ["ITER_REL loosened to 8 %", "ITER_REL = 0.01", "ITER_REL = 0.08"],
  ["ITER_REL tightened to 0.3 %", "ITER_REL = 0.01", "ITER_REL = 0.003"],
  ["any whole number taken for a count", " && /^\\s+iterations?\\b/.test(ta[i + 1])", ""],
  ["a decimal taken for a count", "/^\\d+$/.test(x) && /^\\d+$/.test(y) && ", ""],
  ["the words between numbers not compared", "na.length !== nb.length || ta.some((t, i) => t !== tb[i])", "na.length !== nb.length"],
  ["the count of numbers not compared", "na.length !== nb.length || ta.some((t, i) => t !== tb[i])", "ta.some((t, i) => t !== tb[i])"],
  ["compareReports letting every changed line through", "(sameLine(a[i], b[i]) ? within : differ).push(i);", "within.push(i);"],
  ["compareReports without NORM", "const a = NORM(committed).split(\"\\n\"), b = NORM(produced).split(\"\\n\");", "const a = committed.split(\"\\n\"), b = produced.split(\"\\n\");"],
];
for (const [name, from, to] of MUTANTS) {
  const k = SRC.split(from).length - 1;
  if (k !== 1) { check(`mutant caught: ${name}`, false, `its text is in the module ${k} times`); continue; }
  const mod = await import("data:text/javascript," + encodeURIComponent(SRC.replace(from, to)));
  const M = pairs(mod), F = [...pinFaults(mod.pinnedNode, mod.nodeRefusal), ...cmpFaults(mod)];
  const caught = M.same.length + M.differ.length + F.length > 0;
  check(`mutant caught: ${name}`, caught, caught ? [...M.same, ...M.differ, ...F].join("; ") : "every check passes with it");
}

console.log("");
if (failed) { console.log(`REPORT NORM GATE FAILED: ${failed} of ${n}`); process.exit(1); }
console.log(`REPORT NORM GATE PASSED (${n} checks)`);
