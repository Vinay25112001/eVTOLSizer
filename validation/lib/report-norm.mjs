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
