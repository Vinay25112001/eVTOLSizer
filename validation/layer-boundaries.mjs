/* =====================================================================
   THE LAYERS OF src/: WHAT MAY IMPORT WHAT (CHG-133)
   =====================================================================
   docs/CODE-MAP.md describes three layers. The ENGINE (src/engine.js and
   src/engine/**) computes; it runs in the browser, in Node (src/api.js)
   and in the gates, so it may not reach React, the vehicle classes,
   three.js or Node's own modules. COMPUTATION is every other .js/.mjs
   file outside src/panels, src/tabs and src/ui. The VIEW is .jsx and those
   three folders, plus the React packages.

   The rules, each a check below:
     B  the engine imports no view, no src/classes/**, no three, no Node
        built-in;
     C  only src/api.js imports Node built-ins;
     D  nothing in src/ imports a file outside src/ (validation/, tools/,
        supabase/ and the rest are not part of the site);
     E  computation imports the view only on the 13 edges listed in
        ALLOWED below, which were there when this gate was written. A new
        edge fails. A listed edge that is gone fails too, so it is deleted
        from the list: the list can only shrink;
     F  src/ has no import cycle (AUDIT/ARCHITECTURE.md, "Dependency
        flow", recorded none on 2026-09-29; this holds it there);
     G  each Supabase function imports only files in its own folder, since
        it is deployed alone.

   The imports come from esbuild's metafile (esbuild is installed with
   vite), which parses every file: an import named in a comment or a string
   is not an import, and a multi-line or dynamic one is. Check A proves the
   scan on a small fixture, and the last check breaks each rule (B to G)
   once, in memory, and requires that rule to catch it.
   ===================================================================== */
import { createRequire, builtinModules } from "node:module";
import { readdirSync, statSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(ROOT, "package.json"))("esbuild");

let failed = 0, checks = 0;
const check = (ok, label, detail) => {
  checks++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail && (!ok || process.env.LAYERS_VERBOSE)) console.log("          " + detail);
  if (!ok) failed++;
};

console.log("LAYER BOUNDARIES GATE");
console.log("=".repeat(78));

/* The 13 edges from computation into the view that this gate found on
   2026-12-30. Delete a row when its edge is removed; never add one without
   a record saying why. */
const ALLOWED = [
  "src/classes/aircraft/pilot-training/modules/index.js -> src/classes/aircraft/pilot-training/modules/aoa-stall/Lesson.jsx",
  "src/classes/aircraft/pilot-training/modules/index.js -> src/classes/aircraft/pilot-training/modules/weight-stall/Lesson.jsx",
  "src/classes/aircraft/powerplant/piston-scene.js -> src/panels/cutaway/kit.js",
  "src/classes/aircraft/powerplant/turbofan-plan.js -> src/panels/cutaway/heat-ramp.js",
  "src/classes/aircraft/powerplant/turbofan-scene.js -> src/panels/cutaway/kit.js",
  "src/classes/aircraft/powerplant/turboprop-scene.js -> src/panels/cutaway/kit.js",
  "src/classes/drone/design-state.js -> react",
  "src/classes/drone/detail/flight-plan.js -> src/ui/axis-ticks.js",
  "src/export/report.js -> recharts",
  "src/export/report.js -> src/ui/axis-ticks.js",
  "src/export/report.js -> src/ui/primitives.jsx",
  "src/lib/disc-clearance.js -> src/panels/geometry-preview.js",
  "src/lib/display.js -> react",
];

const VIEW_PACKAGES = new Set(["react", "react-dom", "recharts"]);
const NODE_BUILTINS = new Set(builtinModules.flatMap((m) => [m, "node:" + m]));
const posix = (p) => p.split("\\").join("/");
/* a bare import names its package; a relative import with a query (./w.js?worker) keeps its whole text */
const pkgOf = (spec) => spec.startsWith(".") ? spec : spec.replace(/^(@[^/]+\/[^/]+|[^/?]+).*$/, "$1");
const isView = (f) => /\.jsx$/.test(f) || /^src\/(panels|tabs|ui)\//.test(f);
const isEngine = (f) => f === "src/engine.js" || f.startsWith("src/engine/");
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

/* Every import of every entry file, as { from, to, pkg }: `to` is the
   resolved file relative to `root` (posix), `pkg` the package for a bare
   or query import. `overrides` replaces a file's text, keyed by its path
   relative to `root`. */
async function scan(root, entries, overrides = {}) {
  const abs = Object.fromEntries(Object.entries(overrides).map(([k, v]) => [posix(join(root, k)), v]));
  const plugin = { name: "layers", setup(b) {
    b.onResolve({ filter: /^[^./]|\?/ }, (a) =>
      a.kind === "entry-point" || /^[A-Za-z]:[\\/]/.test(a.path) ? undefined : { path: a.path, external: true });
    b.onLoad({ filter: /\.(m?js|jsx|ts)$/ }, (a) => {
      const text = abs[posix(a.path)];
      return text === undefined ? undefined : { contents: text, loader: /\.ts$/.test(a.path) ? "ts" : "jsx" };
    });
  } };
  const r = await esbuild.build({
    entryPoints: entries.map((e) => join(root, e)), bundle: true, write: false, metafile: true,
    outdir: join(root, ".layers-out"), absWorkingDir: root, format: "esm", platform: "neutral",
    splitting: true, logLevel: "silent", loader: { ".js": "jsx", ".json": "json" }, plugins: [plugin],
  });
  const edges = [], inputs = [];
  for (const [f0, v] of Object.entries(r.metafile.inputs)) {
    const from = posix(relative(root, join(root, f0)));
    inputs.push(from);
    for (const i of v.imports)
      edges.push(i.external ? { from, to: null, pkg: pkgOf(i.path), kind: i.kind }
                            : { from, to: posix(relative(root, join(root, i.path))), pkg: null, kind: i.kind });
  }
  return { edges, inputs };
}

/* The rules B-F on src/, as a list of [rule, edge text] violations. */
function judge({ edges }) {
  const bad = [];
  const graph = new Map();
  const crossings = new Set();
  for (const e of edges) {
    const target = e.to ?? e.pkg;
    const text = `${e.from} -> ${target}`;
    if (!graph.has(e.from)) graph.set(e.from, []);
    if (e.to) graph.get(e.from).push(e.to);
    const toView = e.to ? isView(e.to) : VIEW_PACKAGES.has(e.pkg);
    const builtin = e.pkg !== null && NODE_BUILTINS.has(e.pkg);
    if (isEngine(e.from) && (toView || e.pkg === "three" || builtin || (e.to && e.to.startsWith("src/classes/"))))
      bad.push(["B", text]);
    if (builtin && e.from !== "src/api.js") bad.push(["C", text]);
    if (e.to && !e.to.startsWith("src/")) bad.push(["D", text]);
    if (!isView(e.from) && toView) crossings.add(text);
  }
  for (const c of crossings) if (!ALLOWED.includes(c)) bad.push(["E", "new: " + c]);
  for (const a of ALLOWED) if (!crossings.has(a)) bad.push(["E", "gone, delete it from ALLOWED: " + a]);
  /* Tarjan's strongly connected components, iterative-safe for this size */
  let n = 0; const stack = [], on = new Set(), index = new Map(), low = new Map();
  const visit = (v) => {
    index.set(v, n); low.set(v, n); n++; stack.push(v); on.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const c = []; let w;
      do { w = stack.pop(); on.delete(w); c.push(w); } while (w !== v);
      if (c.length > 1 || (graph.get(v) ?? []).includes(v)) bad.push(["F", c.sort().join(" <-> ")]);
    }
  };
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return { bad, crossings: crossings.size };
}

const show = (list) => list.slice(0, 8).map((b) => `${b[0]}: ${b[1]}`).join("; ") + (list.length > 8 ? ` ... (${list.length})` : "");

/* ---- A: the scan reads imports, not text ---- */
const FIX = join(ROOT, "node_modules", `.layers-${process.pid}`);
let fixtureOk = false, fixtureDetail = "";
try {
  rmSync(FIX, { recursive: true, force: true });
  mkdirSync(join(FIX, "src", "ui"), { recursive: true });
  writeFileSync(join(FIX, "src", "a.js"), [
    "// import { gone } from './ui/c.js';",
    "const s = \"import x from './ui/d.js'\";",
    "import {",
    "  one,",
    "} from './b.js';",
    "export * from './ui/e.js';",
    "const later = () => import('./ui/f.jsx');",
    "import W from './w.js?worker';",
    "import { useState } from 'react';",
    "export const z = [one, s, later, W, useState];",
  ].join("\n"));
  for (const f of ["b.js", "ui/c.js", "ui/d.js", "ui/e.js", "w.js"]) writeFileSync(join(FIX, "src", f), "export const one = 1;\n");
  writeFileSync(join(FIX, "src", "ui", "f.jsx"), "export default 1;\n");
  writeFileSync(join(FIX, "package.json"), "{}\n");
  const { edges } = await scan(FIX, ["src/a.js"]);
  const got = edges.filter((e) => e.from === "src/a.js").map((e) => (e.to ?? "pkg:" + e.pkg) + "/" + e.kind).sort();
  const want = ["pkg:./w.js?worker/import-statement", "pkg:react/import-statement", "src/b.js/import-statement",
                "src/ui/e.js/import-statement", "src/ui/f.jsx/dynamic-import"].sort();
  fixtureOk = JSON.stringify(got) === JSON.stringify(want);
  fixtureDetail = got.join(", ");
} catch (err) {
  fixtureDetail = "scan threw: " + String(err.message ?? err).slice(0, 200);
} finally {
  rmSync(FIX, { recursive: true, force: true });
}
check(fixtureOk,
  "the scan finds a multi-line import, an export-from, a dynamic import, a query import and a package, and not an import named in a comment or a string",
  fixtureDetail);

/* ---- the real tree ---- */
const SRC_FILES = walk(join(ROOT, "src")).map((p) => posix(relative(ROOT, p))).filter((f) => /\.(js|jsx|mjs)$/.test(f)).sort();
const real = await scan(ROOT, SRC_FILES);
const internal = real.edges.filter((e) => e.to).length;
const missing = SRC_FILES.filter((f) => !real.inputs.includes(f));
check(missing.length === 0 && SRC_FILES.length >= 400 && internal >= 1200,
  `every source file under src/ was read: ${SRC_FILES.length} files, ${internal} imports between them`,
  missing.length ? `not read: ${missing.slice(0, 5).join(", ")}` : `${real.edges.length - internal} package imports`);

const verdict = judge(real);
const of = (rule) => verdict.bad.filter((b) => b[0] === rule);
check(of("B").length === 0, "the engine (src/engine.js, src/engine/**) imports no view, no vehicle class, no three.js and no Node built-in", show(of("B")));
check(of("C").length === 0, "only src/api.js imports Node built-ins: the site runs in a browser", show(of("C")));
check(of("D").length === 0, "nothing in src/ imports a file outside src/", show(of("D")));
check(of("E").length === 0,
  `computation imports the view only on the ${ALLOWED.length} edges allowed when this gate was written, and every one of them still exists`,
  of("E").length ? show(of("E")) : `${verdict.crossings} edges`);
check(of("F").length === 0, "src/ has no import cycle", show(of("F")));

/* ---- G: each Supabase function stands alone ---- */
const FN = join(ROOT, "supabase", "functions");
const fnDirs = (() => { try { return readdirSync(FN).filter((d) => statSync(join(FN, d)).isDirectory()); } catch { return []; } })();
async function leaksOf(overrides = {}) {
  const out = []; let n = 0;
  for (const d of fnDirs) {
    const files = walk(join(FN, d)).map((p) => posix(relative(ROOT, p))).filter((f) => /\.(m?js|ts)$/.test(f));
    n += files.length;
    const { edges } = await scan(ROOT, files, overrides);
    for (const e of edges) if (e.to && !e.to.startsWith(`supabase/functions/${d}/`)) out.push(`${e.from} -> ${e.to}`);
  }
  return { leaks: out, n };
}
const { leaks, n: fnFiles } = await leaksOf();
check(fnDirs.length >= 1 && leaks.length === 0,
  `each Supabase function imports only files in its own folder (${fnDirs.length} function, ${fnFiles} files)`,
  leaks.slice(0, 5).join("; "));

/* ---- every rule catches its own breach ---- */
const read = (f) => import("node:fs").then((fs) => fs.readFileSync(join(ROOT, f), "utf8"));
const breaches = [
  ["B", "a view import in the engine", "src/engine/atmosphere.js", async (t) => "import \"../ui/tokens.js\";\n" + t],
  ["B", "a vehicle class in the engine", "src/engine/atmosphere.js", async (t) => "import \"../classes/drone/sizing.js\";\n" + t],
  ["C", "a Node built-in outside src/api.js", "src/lib/display.js", async (t) => "import \"node:fs\";\n" + t],
  ["D", "a gate imported by the site", "src/lib/display.js", async (t) => "import \"../../validation/harness-manifest.mjs\";\n" + t],
  ["E", "a new edge into the view", "src/lib/theme.js", async (t) => "import \"../ui/tokens.js\";\n" + t],
  ["E", "an allowed edge removed", "src/lib/display.js", async (t) => t.replace(/^import[^;]*from\s*["']react["'];?\s*$/m, "const React = globalThis.React;")],
  ["F", "a cycle", "src/engine/constants.js", async (t) => "import \"../engine.js\";\n" + t],
];
const caught = [];
for (const [rule, what, file, mutate] of breaches) {
  const text = await read(file);
  const mutated = await mutate(text);
  if (mutated === text) { caught.push(`${what}: the mutation did not apply`); continue; }
  const v = judge(await scan(ROOT, SRC_FILES, { [file]: mutated }));
  if (!v.bad.some((b) => b[0] === rule)) caught.push(`${what}: rule ${rule} did not catch it`);
}
{ /* G: the function's entry point reaching into the site */
  const fnEntry = fnDirs.length ? `supabase/functions/${fnDirs[0]}/index.ts` : null;
  const fnText = fnEntry && existsSync(join(ROOT, fnEntry)) ? await read(fnEntry) : null;
  if (!fnText) caught.push("a function importing the site: no function entry point to break");
  else if ((await leaksOf({ [fnEntry]: "import \"../../../src/lib/theme.js\";\n" + fnText })).leaks.length === 0)
    caught.push("a function importing the site: rule G did not catch it");
}
check(caught.length === 0, `each rule catches its own breach, put into a file in memory (${breaches.length + 1} breaches)`, caught.join("; "));

console.log("");
console.log(failed ? `LAYER BOUNDARIES GATE FAILED: ${failed} of ${checks} checks`
                   : `LAYER BOUNDARIES GATE PASSED (${checks} checks)`);
process.exit(failed ? 1 : 0);
