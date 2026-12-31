/* =====================================================================
   BRING THE FORMULA REGISTER'S LINE CELLS UP TO THE CODE (CHG-132)
   =====================================================================
   Every line AUDIT/FORMULA-REGISTER.md registers ends with
   `// @formula <ID>`, and validation/formula-register.mjs finds each
   formula by that marker. The register's line column, and the `file:line`
   site of the same ID in AUDIT/PHASE-2-LEDGER.md, say where the formula
   was when the row was last placed; when code above a formula moves, they
   fall behind. This reports them, and with --write rewrites those cells
   and NO OTHER BYTE of either document: not a formula, a function name, a
   class, a source, or a verdict.

     node tools/formula-lines.mjs            report the cells that are behind
     node tools/formula-lines.mjs --write    rewrite them
     --root <dir>                           work on another copy of the repo

   It refuses to write while any marker is missing, doubled or in another
   file: run validation/formula-register.mjs and fix the markers first.
   ===================================================================== */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ROOT = resolve(arg("--root") || join(dirname(fileURLToPath(import.meta.url)), ".."));
const WRITE = process.argv.includes("--write");
const REG = join(ROOT, "AUDIT", "FORMULA-REGISTER.md");
const LED = join(ROOT, "AUDIT", "PHASE-2-LEDGER.md");

const MARK = /@formula[ \t]+(FORMULA-[A-Z]+-\d+)/g;   // one ID per marker
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => {
  const p = `${d}/${f}`;
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : (/\.(js|jsx|mjs|ts|tsx)$/.test(f) ? [p] : []);
});
const marks = new Map();
for (const f of walk("src")) {
  readFileSync(join(ROOT, f), "utf8").split("\n").forEach((ln, i) => {
    for (const [, id] of ln.matchAll(MARK)) {
      if (!marks.has(id)) marks.set(id, []);
      marks.get(id).push({ file: f, line: i + 1 });
    }
  });
}

/* A register row starts `| ID | \`file\` | \`function\` | line |`; only the
   line number is ever replaced, in place. */
const ROW = /^(\| (FORMULA-[A-Z]+-\d+) \| `([^`]+)` \| `[^`]*` \| )(\d+)( \|)/;
const SITE = /^(\|\s*(FORMULA-[A-Z]+-\d+)\s*\|\s*`)([^`:]+):(\d+)(`)/;

const regRaw = readFileSync(REG, "utf8");
const eol = regRaw.includes("\r\n") ? "\r\n" : "\n";
const regLines = regRaw.split(eol);
const bad = [], behindReg = [], where = new Map();
regLines.forEach((ln, i) => {
  const m = ln.match(ROW);
  if (!m) return;
  const [, , id, file, line] = m;
  const at = marks.get(id) || [];
  if (at.length !== 1 || at[0].file !== file) { bad.push(`${id}: ${at.length} marker(s)${at[0] ? ` in ${at[0].file}` : ""}`); return; }
  where.set(id, at[0]);
  if (Number(line) !== at[0].line) {
    behindReg.push(`${id} ${file}: ${line} -> ${at[0].line}`);
    regLines[i] = ln.replace(ROW, (_, a, _id, _f, _l, z) => `${a}${at[0].line}${z}`);
  }
});

const ledRaw = existsSync(LED) ? readFileSync(LED, "utf8") : null;
const ledEol = ledRaw && ledRaw.includes("\r\n") ? "\r\n" : "\n";
const ledLines = ledRaw ? ledRaw.split(ledEol) : [];
const behindLed = [];
ledLines.forEach((ln, i) => {
  const m = ln.match(SITE);
  if (!m) return;
  const [, , id, file, line] = m;
  const at = where.get(id);
  if (!at || at.file !== file) return;   // the ledger gate reports a site in the wrong file
  if (Number(line) !== at.line) {
    behindLed.push(`${id} ${file}: ${line} -> ${at.line}`);
    ledLines[i] = ln.replace(SITE, (_, a, _id, f, _l, z) => `${a}${f}:${at.line}${z}`);
  }
});

console.log(`formula lines: ${where.size} rows placed by marker; ${behindReg.length} register line cells and ` +
  `${behindLed.length} ledger sites behind the code`);
for (const x of [...behindReg, ...behindLed].slice(0, 8)) console.log("  " + x);
if (bad.length) {
  console.log(`REFUSED: ${bad.length} rows without exactly one marker in their own file, first: ${bad.slice(0, 3).join("; ")}`);
  console.log("Run node validation/formula-register.mjs and fix the markers first.");
  process.exit(2);
}
if (WRITE && (behindReg.length || behindLed.length)) {
  writeFileSync(REG, regLines.join(eol));
  if (ledRaw) writeFileSync(LED, ledLines.join(ledEol));
  console.log(`written: ${behindReg.length} line cells in AUDIT/FORMULA-REGISTER.md, ${behindLed.length} sites in AUDIT/PHASE-2-LEDGER.md`);
}
process.exit(0);
