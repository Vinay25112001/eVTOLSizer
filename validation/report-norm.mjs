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
   Run: node validation/report-norm.mjs */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NORM, pinnedNode, nodeRefusal } from "./lib/report-norm.mjs";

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
const pairs = (norm) => ({
  same: SAME.filter(([, a, b]) => norm(a) !== norm(b)).map(([w]) => w),
  differ: DIFFER.filter(([, a, b]) => norm(a) === norm(b)).map(([w]) => w),
});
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
const P = pairs(NORM);
check(`the ${SAME.length} pairs that differ between honest runs compare equal`, P.same.length === 0, P.same.join("; ") || "run 53090957836's four, a sign, a duration, a commit, two speeds");
check(`the ${DIFFER.length} pairs that differ in a result still differ`, P.differ.length === 0, P.differ.join("; ") || "a lift, a count, 1e-9, a viscosity, growth, a verdict, a thrust, a mutant's fate, a median, a flight time");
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
];
for (const [name, from, to] of MUTANTS) {
  const k = SRC.split(from).length - 1;
  if (k !== 1) { check(`mutant caught: ${name}`, false, `its text is in the module ${k} times`); continue; }
  const mod = await import("data:text/javascript," + encodeURIComponent(SRC.replace(from, to)));
  const M = pairs(mod.NORM), F = pinFaults(mod.pinnedNode, mod.nodeRefusal);
  const caught = M.same.length + M.differ.length + F.length > 0;
  check(`mutant caught: ${name}`, caught, caught ? [...M.same, ...M.differ, ...F].join("; ") : "every check passes with it");
}

console.log("");
if (failed) { console.log(`REPORT NORM GATE FAILED: ${failed} of ${n}`); process.exit(1); }
console.log(`REPORT NORM GATE PASSED (${n} checks)`);
