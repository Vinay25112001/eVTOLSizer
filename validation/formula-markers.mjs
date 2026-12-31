/* =====================================================================
   A FORMULA THAT MOVES PASSES; ITS LINE CELL IS BROUGHT UP BY A TOOL
   =====================================================================
   Since CHG-132 every registered line ends with `// @formula <ID>` and
   validation/formula-register.mjs finds the formula by its marker, so an
   edit above a formula no longer fails on a formula that has not changed.
   tools/formula-lines.mjs reports the register's line cells (and
   PHASE-2-LEDGER's sites) that are behind, and with --write rewrites them
   and nothing else. This gate does what a later change will do, on a
   copy: it moves lines, then checks the gates and the tool.

   Held here:
   1. On the tree as it is, the tool finds every row by its marker and no
      cell behind.
   2. After lines are inserted above formulas (3 at the top of
      src/engine.js, 1 inside src/engine/geometry.js), the register gate and
      the ledger gate still pass, and the register gate reports exactly the
      moved rows as behind.
   3. The tool's report names exactly those rows and their ledger sites,
      and a report writes nothing.
   4. --write changes only those line cells and sites, each by the lines
      inserted above it; every other byte of both documents is unchanged.
   5. After it, both gates pass with no cell behind, and the tool finds
      none.
   6. With a marker removed the tool refuses (exit 2) and writes nothing,
      and the register gate fails; it also fails on a doubled marker, a
      marker in another file, and a marker for an ID it lacks.
   7. With a formula changed on its marked line the register gate fails:
      the switch to markers did not make it blind to a changed formula.
   8. No `@formula` in src/ lacks an ID.
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const run = (root, script, ...args) => {
  const r = spawnSync(process.execPath, [join(root, script), ...args], { cwd: root, encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
};
const behindOf = (out) => Number((out.match(/INFO\s+(\d+) of \d+ line cells are behind/) || [])[1] ?? NaN);
console.log("FORMULA MARKERS GATE");
console.log("=".repeat(78));

const reg0 = readFileSync(join(ROOT, "AUDIT/FORMULA-REGISTER.md"), "utf8");
const ROW = /^\| (FORMULA-[A-Z]+-\d+) \| `([^`]+)` \| `[^`]*` \| (\d+) \|/gm;
const rows = [...reg0.replace(/\r/g, "").matchAll(ROW)].map((m) => ({ id: m[1], file: m[2], line: +m[3] }));

/* 1 */
const r1 = run(ROOT, "tools/formula-lines.mjs");
check(r1.code === 0 && new RegExp(`${rows.length} rows placed by marker; 0 register line cells and 0 ledger sites behind`).test(r1.out),
  "on the tree as it is, the tool places every row by its marker, with no cell behind", r1.out.split("\n")[0]);

const TMP = mkdtempSync(join(ROOT, "node_modules", ".fmark-"));
try {
  for (const d of ["src", "AUDIT"]) cpSync(join(ROOT, d), join(TMP, d), { recursive: true });
  for (const f of ["validation/formula-register.mjs", "validation/phase2-ledger.mjs", "tools/formula-lines.mjs"])
    cpSync(join(ROOT, f), join(TMP, f));
  const read = (f) => readFileSync(join(TMP, f), "utf8");
  const insert = (f, before, n) => {
    const raw = read(f), eol = raw.includes("\r\n") ? "\r\n" : "\n", L = raw.split(eol);
    L.splice(before - 1, 0, ...Array.from({ length: n }, (_, i) => `// inserted line ${i + 1} (formula-markers gate)`));
    writeFileSync(join(TMP, f), L.join(eol));
  };
  const geo = rows.filter((r) => r.file === "src/engine/geometry.js").map((r) => r.line).sort((a, b) => a - b);
  const cut = geo[Math.floor(geo.length / 2)];
  insert("src/engine.js", 1, 3);
  insert("src/engine/geometry.js", cut, 1);
  const shift = new Map();
  for (const r of rows) {
    if (r.file === "src/engine.js") shift.set(r.id, 3);
    else if (r.file === "src/engine/geometry.js" && r.line >= cut) shift.set(r.id, 1);
  }
  const led0 = read("AUDIT/PHASE-2-LEDGER.md");
  const ledIds = new Set([...led0.matchAll(/^\|\s*(FORMULA-[A-Z]+-\d+)\s*\|\s*`/gm)].map((m) => m[1]));
  const ledShift = [...shift.keys()].filter((id) => ledIds.has(id)).length;

  /* 2 */
  const g2 = run(TMP, "validation/formula-register.mjs"), l2 = run(TMP, "validation/phase2-ledger.mjs");
  check(g2.code === 0 && behindOf(g2.out) === shift.size && l2.code === 0,
    `with ${shift.size} formulas moved (3 lines at the top of src/engine.js, 1 inside src/engine/geometry.js), both gates pass and the register gate reports exactly those as behind`,
    `register gate exit ${g2.code}, behind ${behindOf(g2.out)}; ledger gate exit ${l2.code}`);

  /* 3 */
  const r3 = run(TMP, "tools/formula-lines.mjs");
  const unchanged3 = read("AUDIT/FORMULA-REGISTER.md") === reg0 && read("AUDIT/PHASE-2-LEDGER.md") === led0;
  check(r3.code === 0 && new RegExp(`; ${shift.size} register line cells and ${ledShift} ledger sites behind`).test(r3.out) && unchanged3,
    `the tool's report names ${shift.size} line cells and ${ledShift} ledger sites, and writes nothing`, r3.out.split("\n")[0]);

  /* 4 */
  const r4 = run(TMP, "tools/formula-lines.mjs", "--write");
  const reg1 = read("AUDIT/FORMULA-REGISTER.md"), led1 = read("AUDIT/PHASE-2-LEDGER.md");
  const cells = (t) => new Map([...t.replace(/\r/g, "").matchAll(ROW)].map((m) => [m[1], +m[3]]));
  const sites = (t) => new Map([...t.replace(/\r/g, "").matchAll(/^\|\s*(FORMULA-[A-Z]+-\d+)\s*\|\s*`[^`:]+:(\d+)`/gm)].map((m) => [m[1], +m[2]]));
  const c0 = cells(reg0), c1 = cells(reg1), s0 = sites(led0), s1 = sites(led1);
  const regOk = [...c0].every(([id, l]) => c1.get(id) === l + (shift.get(id) || 0)) && c1.size === c0.size;
  const ledOk = [...s0].every(([id, l]) => s1.get(id) === l + (shift.get(id) || 0)) && s1.size === s0.size;
  const blankReg = (t) => t.replace(/^(\| FORMULA-[A-Z]+-\d+ \| `[^`]+` \| `[^`]*` \| )\d+/gm, "$1#");
  const blankLed = (t) => t.replace(/^(\|\s*FORMULA-[A-Z]+-\d+\s*\|\s*`[^`:]+:)\d+/gm, "$1#");
  check(r4.code === 0 && regOk && ledOk && blankReg(reg1) === blankReg(reg0) && blankLed(led1) === blankLed(led0) && reg1 !== reg0,
    "--write moves each of those cells and sites by the lines inserted above it, and changes no other byte of either document",
    `register cells ${regOk ? "right" : "WRONG"}, ledger sites ${ledOk ? "right" : "WRONG"}; other bytes ${blankReg(reg1) === blankReg(reg0) && blankLed(led1) === blankLed(led0) ? "unchanged" : "CHANGED"}`);

  /* 5 */
  const g5 = run(TMP, "validation/formula-register.mjs"), l5 = run(TMP, "validation/phase2-ledger.mjs"), r5 = run(TMP, "tools/formula-lines.mjs");
  check(g5.code === 0 && behindOf(g5.out) === 0 && l5.code === 0 && / 0 register line cells and 0 ledger sites behind/.test(r5.out),
    "after --write both gates pass with no cell behind, and the tool finds none",
    `register gate exit ${g5.code}, behind ${behindOf(g5.out)}; ledger gate exit ${l5.code}`);

  /* 6 */
  const victim = rows.find((r) => r.file === "src/engine/geometry.js");
  const gsrc = read("src/engine/geometry.js");
  writeFileSync(join(TMP, "src/engine/geometry.js"), gsrc.replace(`  // @formula ${victim.id}`, ""));
  const before6 = read("AUDIT/FORMULA-REGISTER.md");
  insert("src/engine.js", 1, 1);
  const r6 = run(TMP, "tools/formula-lines.mjs", "--write"), g6 = run(TMP, "validation/formula-register.mjs");
  check(r6.code === 2 && /REFUSED/.test(r6.out) && read("AUDIT/FORMULA-REGISTER.md") === before6 && g6.code === 1,
    `with ${victim.id}'s marker removed the tool refuses (exit 2) and writes nothing, and the register gate fails`,
    `tool exit ${r6.code}; register gate exit ${g6.code}`);
  writeFileSync(join(TMP, "src/engine/geometry.js"), gsrc);

  /* 6b: the register gate's own marker rules, each broken once */
  const atm = read("src/engine/atmosphere.js");
  const firstLine = (s, tag) => { const e = s.includes("\r\n") ? "\r\n" : "\n", L = s.split(e); L[0] += tag; return L.join(e); };
  const trial = (files) => { for (const [f, s] of files) writeFileSync(join(TMP, f), s); const g = run(TMP, "validation/formula-register.mjs");
    writeFileSync(join(TMP, "src/engine/geometry.js"), gsrc); writeFileSync(join(TMP, "src/engine/atmosphere.js"), atm); return g; };
  const dbl = trial([["src/engine/geometry.js", firstLine(gsrc, `  // @formula ${victim.id}`)]]);
  const away = trial([["src/engine/geometry.js", gsrc.replace(`  // @formula ${victim.id}`, "")],
                      ["src/engine/atmosphere.js", firstLine(atm, `  // @formula ${victim.id}`)]]);
  const orph = trial([["src/engine/geometry.js", firstLine(gsrc, "  // @formula FORMULA-GEOM-99999")]]);
  check(dbl.code === 1 && /1 marked more than once/.test(dbl.out) && away.code === 1 && /1 marked in another file/.test(away.out)
      && orph.code === 1 && /FAIL\s+no @formula marker names an ID[^\n]*1: FORMULA-GEOM-99999/.test(orph.out),
    "the register gate fails on a doubled marker, a marker in another file, and a marker for an ID it lacks",
    `exits ${dbl.code}, ${away.code}, ${orph.code}`);

  /* 7 */
  const target = rows.find((r) => r.file === "src/engine/atmosphere.js") || rows[0];
  const tsrc = read(target.file), eol = tsrc.includes("\r\n") ? "\r\n" : "\n", TL = tsrc.split(eol);
  const k = TL.findIndex((ln) => ln.includes(`@formula ${target.id}`));
  const code = TL[k].slice(0, TL[k].indexOf("//"));
  const swapped = code.replace(/([^*/+\-])\s*([*+\-])\s*([^*/=+\-])/, (m, a, op, b) => `${a} ${op === "*" ? "/" : "*"} ${b}`);
  TL[k] = swapped + TL[k].slice(code.length);
  writeFileSync(join(TMP, target.file), TL.join(eol));
  const g7 = run(TMP, "validation/formula-register.mjs");
  check(swapped !== code && g7.code === 1 && /1 differing of/.test(g7.out),
    `with an operator changed in ${target.id}'s formula, on its marked line, the register gate fails`,
    `${code.trim().slice(0, 60)} -> ${swapped.trim().slice(0, 60)}; exit ${g7.code}`);
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

/* 8 */
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => {
  const p = `${d}/${f}`;
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : (/\.(js|jsx|mjs|ts|tsx)$/.test(f) ? [p] : []);
});
const bare = walk("src").filter((f) => /@formula(?![ \t]+FORMULA-[A-Z]+-\d+)/.test(readFileSync(join(ROOT, f), "utf8")));
check(bare.length === 0, "no @formula in src/ lacks an ID", bare.length ? bare.join(", ") : "none");

console.log("=".repeat(78));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) console.log("FAILED:\n  " + fails.join("\n  "));
process.exit(fails.length ? 1 : 0);
