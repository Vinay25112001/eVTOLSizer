/* report-norm.mjs — what `npm run report:check` ignores when it compares the
   committed VALIDATION.md with the report this build produces (report.mjs
   explains each of the older rules beside its import). It lives here, not
   inside report.mjs, so that validation/report-norm.mjs can test it: report.mjs
   runs every harness the moment it is imported.

   ROUND-OFF IS NOT A RESULT (CHG-149). The CI runner (Linux, Node 24) and the
   machine that wrote the report (Windows, Node 24) print the same residuals with different digits
   once they are down at rounding level. In run 53090957836, on db36323, the
   panel and boundary-layer solver's closure errors read 7.77e-16 in the
   committed report and 1.67e-16 on the runner, its Newton residual 3.99e-12
   and 1.47e-12.
   The iteration counts, the lift and the drag (cl 1.338263, cd 0.008902) agreed
   to every printed digit. A number written in exponent form at 1e-10 or
   below is therefore compared as "<round-off>". On db36323's report every such
   number, in 25 harnesses, is a residual, an error or the difference between
   two ways of computing one quantity, never a result of the design. Each one's
   bound is still checked by the harness that prints it. That harness's PASS or
   FAIL line, and every number from 1e-9 up, are still compared verbatim.

   NOR IS A SPEED (CHG-149). flow-speed.mjs times the lattice solver against
   CHG-120's and prints the ratios it measured: "median 1.277; rounds 1.28
   1.40 ..." and, for the old solver put back, "median ratio 0.988". They
   differ on every run, as a run time does. Only those two forms are masked.
   Its PASS or FAIL against the 1.1 bound, and the mutant's killed or LIVED,
   are still compared. Run times in seconds are not masked at all: seconds in
   this report are flight times and time constants, so the four harnesses
   that timed themselves in seconds now print ms. */
/* THE NODE THAT WROTE IT (CHG-150). Run 53125347630, on f97de39, still failed
   the check after the rules below, on three lines none of them should hide:
   section-flow's coefficients at full precision (0.005393691091287003 in the
   committed report, ...028 on the runner) and cgrid's iteration counts for two
   UIUC sections (615 against 614, 597 against 595, lift and drag the same to
   every printed digit). The runner had Node 24.24.0, because verify.yml asked
   for `24` and got the newest; the report was written on Node 24.18.0. So
   verify.yml now names one version exactly, and report.mjs refuses to write or
   check the report on any other: the two sides run one V8 build. pinnedNode
   reads that line; a bare major, a range or a commented-out line is no pin.
   THE PIN WAS NOT THE CAUSE (CHG-160). 24.24.0 and 24.18.0 carry the same V8,
   13.6.233.17, and run 53155054619, with the runner on 24.18.0 itself, failed
   on the same three lines with the same numbers. The pin stays, for the V8
   build. sameLine below is what those lines needed. */
export const pinnedNode = (yml) =>
  (/^[ \t]*node-version:[ \t]*["']?v?(\d+\.\d+\.\d+)["']?[ \t]*(?:#.*)?$/m.exec(yml) || [])[1] ?? null;
export const nodeRefusal = (version, yml) => {
  const pin = pinnedNode(yml);
  if (pin === null)
    return "verify.yml names no exact Node version (node-version: x.y.z), so the runner could check this report on another V8 build";
  if (version !== `v${pin}`)
    return `this is Node ${version}, and verify.yml checks the report on Node ${pin}: run the report on ${pin}, or change the pin and the report together`;
  return null;
};

export const NORM = (t) => t
  .replace(/^(\s*PASS\s+a Python with lxml is available to validate against the schema\s+—\s+)\S+\s*$/gm,
           "$1<python>")
  .replace(/^\s*SKIP\s+change fence —.*$/gm, "  SKIP  change fence <branch-dependent>")
  .replace(/^\s*(?:PASS|FAIL)\s+on "[^"]*": eVTOL engine, defaults and golden snapshot unchanged since master.*$/gm,
           "  SKIP  change fence <branch-dependent>")
  .replace(/^\*\*Generated .*$/m, "**Generated <stamp>**")
  .replace(/\d+(\.\d+)?\s?ms\b/g, "<t> ms")
  .replace(/"commit":"[0-9a-f]{7,40}"/g, '"commit":"<sha>"')
  .replace(/"dirty":(?:true|false)/g, '"dirty":<dirty>')
  .replace(/commit [0-9a-f]{7,40}(, uncommitted changes)?/g, "commit <sha>")
  .replace(/-?\b\d\.\d+e-(?:1\d|[2-9]\d|\d{3})\b/g, "<round-off>")
  .replace(/\bmedian \d+\.\d{3}; rounds(?: \d+\.\d{2})+/g, "median <timing>; rounds <timing>")
  .replace(/\bmedian ratio \d+\.\d{3}\b/g, "median ratio <timing>")
  .replace(/\r/g, "");

/* THE LAST BITS OF ANOTHER C LIBRARY (CHG-160). Node computes Math.pow and
   `**` with the operating system's C library: V8's --use-std-math-pow is on
   by default in Node 24 (`node --v8-options`), and V8's math::pow
   (deps/v8/src/numbers/ieee754.cc) then returns std::pow. So the Windows
   machine that writes the report and the Linux runner that checks it use
   two libraries, Microsoft's UCRT and glibc. Both are accurate (glibc's pow
   is within 0.54 of a unit in the last place, its e_pow.c says) and they still
   disagree in the last bit now and then. section-flow's and cgrid's solvers
   run long enough to carry such a bit into what they print: the 16th digit of
   a coefficient printed at full precision, and where a residual crosses its
   tolerance, so an iteration count (S1223 615 here, 614 on the runner; NACA
   4412 597 and 595, lift and drag the same to every printed digit). The
   measured difference is 1.2e-13 of the coefficient at most, and 2
   iterations of 597.
   V8's own pow (--no-use-std-math-pow, fdlibm's) gives the same bits on every
   system, and was tried first. It is one bit off in about one power in ten
   (16,000 of 160,000 with an exact answer, UCRT 56), and golden-master.mjs
   then showed 14 differences from its snapshot: eight
   designs where the governing constraint flipped, one check lost (29 to 28),
   five margins moved at their rounding point. Those are exact ties and knife
   edges, which two accurate libraries decide alike and fdlibm does not. It
   would also have made the report compute as no browser does, so each
   machine keeps its own pow.
   sameLine is what the check allows between two such lines after NORM, and
   nothing else. The text between the numbers must be the same, and so must
   their count. A number either side prints to FULL_DIGITS or more
   significant digits, the last digits of a double, may differ by FULL_REL of
   itself. A whole number followed by "iteration" or "iterations" may differ
   by ITER_REL of itself, so a count under 100 still not at all. Every other
   number is compared verbatim: a rounded figure, a count of anything else, a
   mean, a verdict. */
export const FULL_DIGITS = 15, FULL_REL = 1e-9, ITER_REL = 0.01;
const NUM = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;
const digits = (s) => s.replace(/^-/, "").replace(/e.*$/i, "").replace(".", "").replace(/^0+/, "").length;
export const sameLine = (a, b) => {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const na = a.match(NUM) || [], nb = b.match(NUM) || [];
  const ta = a.split(NUM), tb = b.split(NUM);
  if (na.length !== nb.length || ta.some((t, i) => t !== tb[i])) return false;
  return na.every((x, i) => {
    const y = nb[i];
    if (x === y) return true;
    const X = Number(x), Y = Number(y);
    if (digits(x) >= FULL_DIGITS || digits(y) >= FULL_DIGITS)
      return Math.abs(X - Y) <= FULL_REL * Math.max(Math.abs(X), Math.abs(Y));
    if (/^\d+$/.test(x) && /^\d+$/.test(y) && /^\s+iterations?\b/.test(ta[i + 1]))
      return Math.abs(X - Y) <= ITER_REL * Math.max(X, Y);
    return false;
  });
};
/* The two reports, line by line: `differ` fails the check; `within` is what
   agreed only by sameLine's allowance, and report.mjs names each one. */
export const compareReports = (committed, produced) => {
  const a = NORM(committed).split("\n"), b = NORM(produced).split("\n");
  const differ = [], within = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    (sameLine(a[i], b[i]) ? within : differ).push(i);
  }
  return { a, b, differ, within };
};
