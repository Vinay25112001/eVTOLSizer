/* =====================================================================
   SETTINGS IN ONE PLACE, AND THE STAGE THE BUILD IS FOR
   =====================================================================
   src/config/env.js is the only module that reads the build environment
   (import.meta.env). Before CHG-130 eight files read it, each in its own
   way, so "what does this site need to run?" had no single answer, and a
   staging build pointed at a staging database could not be made without
   touching all of them.

   Held here:
   1. No file in src/ other than src/config/env.js mentions import.meta.env.
   2. The VITE_* names env.js reads are exactly the names .env.example
      documents, both ways: a setting nobody documented, or a documented one
      nobody reads, fails.
   3. The build mode maps to a stage: development, staging, production and
      test map to themselves, and anything else (a typo, no mode) maps to
      development, so a mistyped mode never passes for production.
   4. The badge: none in production or in the gates' test mode; STAGING or
      DEVELOPMENT otherwise, with the commit's first 7 characters and a note
      when the build was made from uncommitted changes.
   5. env.js imported by plain Node (no import.meta.env) loads without
      throwing and reports development.
   6. Bundled the way the gates bundle panels (esbuild, import.meta.env
      defined), env.js returns the defined values: the reads are the literal
      form that build tools replace.
   7. The badge renders as a fixed, click-through element, and the entry
      point mounts it beside <Root />, not inside the app.
   8. `npm run build:staging` builds in staging mode.
   9. git ignores every .env.* file except .env.example, so a staging or
      production settings file cannot be committed by accident; and the old
      env.example (with names the code never read) is gone.
   ===================================================================== */
import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r/g, "");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
console.log("SETTINGS AND STAGES GATE");
console.log("=".repeat(78));

/* 1 ── one reader ─────────────────────────────────────────────────────── */
const ENVF = "src/config/env.js";
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((e) => {
  const f = d + "/" + e;
  return statSync(join(ROOT, f)).isDirectory() ? walk(f) : (/\.(jsx?|mjs|tsx?)$/.test(f) ? [f] : []);
});
const readers = walk("src").filter((f) => f !== ENVF && /import\.meta\.env/.test(read(f)));
check(readers.length === 0, "no file in src/ but src/config/env.js reads import.meta.env",
  readers.length ? "read in: " + readers.join(", ") : `${walk("src").length} files scanned`);

/* 2 ── what is read is what is documented ─────────────────────────────── */
/* Names are taken from CODE: the module's comments quote example names
   (import.meta.env.VITE_X) that are not settings. */
const envSrc = read(ENVF).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const readNames = new Set([...envSrc.matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)].map((m) => m[1]));
const docNames = new Set([...read(".env.example").matchAll(/^(VITE_[A-Z0-9_]+)=/gm)].map((m) => m[1]));
const undocumented = [...readNames].filter((n) => !docNames.has(n));
const unread = [...docNames].filter((n) => !readNames.has(n));
check(readNames.size >= 2 && undocumented.length === 0 && unread.length === 0,
  "every setting env.js reads is documented in .env.example, and nothing else is",
  `${readNames.size} read, ${docNames.size} documented` +
  (undocumented.length ? `; undocumented: ${undocumented.join(", ")}` : "") +
  (unread.length ? `; documented but never read: ${unread.join(", ")}` : ""));

/* 5 ── plain Node ─────────────────────────────────────────────────────── */
let E = null, loadErr = "";
try { E = await import(pathToFileURL(join(ROOT, ENVF)).href); } catch (e) { loadErr = String(e); }
check(!!E && E.STAGE === "development" && E.SUPABASE_URL === undefined && E.SUPABASE_KEY === undefined,
  "env.js loads under plain Node with no build environment, as development with nothing configured",
  E ? `STAGE ${E.STAGE}, SUPABASE_URL ${E.SUPABASE_URL}` : loadErr);

/* CHG-134: sign-in settings left the bundle (mail keys, auth mode, SSO code). */
const gone = E ? ["AUTH_MODE", "EMAILJS_SERVICE", "EMAILJS_TEMPLATE", "EMAILJS_KEY", "SSO_CODE"].filter((k) => k in E) : ["(not loaded)"];
const goneSrc = ["VITE_AUTH_MODE", "VITE_EMAILJS", "VITE_SSO_CODE"].filter((k) => envSrc.includes(k));
check(gone.length === 0 && goneSrc.length === 0,
  "env.js reads no sign-in setting: mail keys, an auth mode and an SSO code are not in the bundle",
  gone.length || goneSrc.length ? `still there: ${[...gone, ...goneSrc].join(", ")}` : "none of the five is exported or read");

/* 3 ── mode to stage ──────────────────────────────────────────────────── */
if (E) {
  const want = [["development", "development"], ["staging", "staging"], ["production", "production"],
    ["test", "test"], [undefined, "development"], ["", "development"], ["prod", "development"],
    ["Staging", "development"], ["PRODUCTION", "development"]];
  const bad = want.filter(([m, s]) => E.stageOf(m) !== s);
  check(bad.length === 0, "the build mode maps to its stage, and an unknown mode to development",
    bad.length ? bad.map(([m, s]) => `${JSON.stringify(m)} gave ${E.stageOf(m)}, want ${s}`).join("; ")
      : `${want.length} modes`);

  /* 4 ── badge text ─────────────────────────────────────────────────── */
  const b = { commit: "1a2b3c4d5e6f", dirty: false }, d = { commit: "1a2b3c4d5e6f", dirty: true };
  const cases = [
    [E.stageBadgeText("production", b), null], [E.stageBadgeText("test", b), null],
    [E.stageBadgeText("staging", b), "STAGING · 1a2b3c4"],
    [E.stageBadgeText("development", d), "DEVELOPMENT · 1a2b3c4 (uncommitted)"],
    [E.stageBadgeText("development", { commit: "unknown" }), "DEVELOPMENT"],
    [E.stageBadgeText("staging", null), "STAGING"],
  ];
  const wrong = cases.filter(([got, w]) => got !== w);
  check(wrong.length === 0, "the badge says nothing in production or test, and names the stage and commit otherwise",
    wrong.length ? wrong.map(([g, w]) => `got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`).join("; ")
      : `${cases.length} cases`);
} else {
  check(false, "the build mode maps to its stage", "env.js did not load");
  check(false, "the badge text", "env.js did not load");
}

/* 6 + 7 ── bundled the way the gates bundle panels ────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".envcfg-"));
try {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
  writeFileSync(entry, [`export * from ${src(ENVF)};`, `export { StageBadge } from ${src("src/ui/StageBadge.jsx")};`].join("\n"));
  const defined = { MODE: "staging", BASE_URL: "/base/", VITE_SUPABASE_URL: "https://stage.test", VITE_SUPABASE_KEY: "pk",
    VITE_EMAILJS_SERVICE: "svc" };
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify(defined) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server"] });
  const B = await import(pathToFileURL(outfile).href);
  check(B.STAGE === "staging" && B.BASE_URL === "/base/" && B.SUPABASE_URL === "https://stage.test" && B.SUPABASE_KEY === "pk"
    && !("EMAILJS_SERVICE" in B),
    "bundled with the environment defined, env.js returns the defined values, and a mail key in the environment reaches nothing",
    `STAGE ${B.STAGE}, SUPABASE_URL ${B.SUPABASE_URL}, EMAILJS_SERVICE ${"EMAILJS_SERVICE" in B ? "exported" : "not exported"}`);

  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const html = (stage) => renderToStaticMarkup(React.createElement(B.StageBadge, { stage, build: { commit: "abcdef123456", dirty: false } }));
  const st = html("staging"), pr = html("production"), te = html("test");
  check(/STAGING · abcdef1/.test(st) && /position:fixed/.test(st) && /pointer-events:none/.test(st)
    && /data-stage="staging"/.test(st) && pr === "" && te === "",
    "the badge renders fixed and click-through on staging, and renders nothing in production or test",
    `staging: ${st.slice(0, 140)}${st.length > 140 ? "…" : ""} | production: ${JSON.stringify(pr)}`);
} catch (e) {
  check(false, "env.js and the badge bundle and render", String(e).slice(0, 300));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
const main = read("src/main.jsx");
const body = main.slice(main.indexOf("<React.StrictMode>"), main.indexOf("</React.StrictMode>"));
check(/import \{ StageBadge \} from '\.\/ui\/StageBadge\.jsx'/.test(main) && /<Root \/>\s*<StageBadge \/>/.test(body),
  "the entry point mounts the badge beside <Root />, outside the app",
  body.replace(/\s+/g, " ").trim());

/* 8 ── the staging build ──────────────────────────────────────────────── */
const pkg = JSON.parse(read("package.json"));
check(pkg.scripts?.["build:staging"] === "vite build --mode staging" && pkg.scripts?.build === "vite build",
  "npm run build:staging builds in staging mode, and npm run build stays the production build",
  `build:staging = ${JSON.stringify(pkg.scripts?.["build:staging"])}`);

/* 9 ── settings files cannot be committed by accident ─────────────────── */
const gi = read(".gitignore").split("\n").map((l) => l.trim());
check(gi.includes(".env") && gi.includes(".env.*") && gi.includes("!.env.example") && gi.indexOf(".env.*") < gi.indexOf("!.env.example"),
  "git ignores .env and every .env.* file except .env.example",
  gi.filter((l) => l.startsWith(".env") || l.startsWith("!.env")).join("  "));
check(!existsSync(join(ROOT, "env.example")), "the old env.example, whose names the code never read, is gone");

console.log("");
console.log(fails.length ? `SETTINGS AND STAGES GATE FAILED: ${fails.length} of ${passes + fails.length}`
                         : `SETTINGS AND STAGES GATE PASSED: ${passes} of ${passes}`);
process.exit(fails.length ? 1 : 0);
