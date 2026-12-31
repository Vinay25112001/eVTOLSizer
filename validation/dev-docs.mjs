/* =====================================================================
   THE PAGES FOR WHOEVER CHANGES THE CODE STAY TRUE (CHG-133)
   =====================================================================
   docs/CODE-MAP.md, docs/ADDING-A-FEATURE.md and docs/STAGING.md tell the
   next person where code goes, how to add to it and how a change reaches
   the live site. A page like that goes stale quietly: a folder is added, a
   script renamed, a workflow edited, and the page still reads well. This
   gate holds each page to the tree:

     1. the code map's src/ table names every entry at the top of src/,
        and nothing that is not there;
     2. every repository path the pages give exists;
     3. every `npm run` command they give is a script in package.json, and
        every gate they name is run by `npm test`;
     4. the staging flow matches the workflows: verify.yml runs on pushes to
        main and staging, and the required check the page names is the job
        verify.yml runs;
     5. public/_headers keeps the staging addresses out of search results
        and can never reach the live site: every rule is an absolute https
        address on pages.dev or staging.evtolsizer.live, each sets
        X-Robots-Tag: noindex, and none names the domain in CNAME;
     6. DEPLOY.md and README.md link the three pages.
   ===================================================================== */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

let failed = 0, checks = 0;
const check = (ok, label, detail) => {
  checks++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail) console.log("          " + detail);
  if (!ok) failed++;
};

console.log("DEVELOPER PAGES GATE");
console.log("=".repeat(78));

const PAGES = ["docs/CODE-MAP.md", "docs/ADDING-A-FEATURE.md", "docs/STAGING.md"];
const present = PAGES.filter((p) => existsSync(join(ROOT, p)));
check(present.length === PAGES.length, "the three pages exist", PAGES.filter((p) => !present.includes(p)).join(", "));
const text = Object.fromEntries(present.map((p) => [p, read(p)]));

/* ---- 1: the src/ table ---- */
const map = text["docs/CODE-MAP.md"] ?? "";
const section = (map.split(/^## `src\/`$/m)[1] ?? "").split(/^## /m)[0];
const named = [...section.matchAll(/^\| `src\/([^`/]+\/?)` \|/gm)].map((m) => m[1]);
const actual = readdirSync(join(ROOT, "src"), { withFileTypes: true })
  .map((d) => d.name + (d.isDirectory() ? "/" : "")).sort();
const unnamed = actual.filter((e) => !named.includes(e));
const ghosts = named.filter((e) => !actual.includes(e));
check(named.length > 0 && unnamed.length === 0 && ghosts.length === 0,
  `the code map's src/ table names every entry at the top of src/, and nothing else (${actual.length} entries)`,
  [unnamed.length && `not named: ${unnamed.join(", ")}`, ghosts.length && `named but absent: ${ghosts.join(", ")}`].filter(Boolean).join("; "));

/* ---- 2: paths ---- */
const TOP = /^(src|validation|tools|bin|supabase|public|AUDIT|docs|paper|\.github)\//;
const ROOT_FILES = new Set(["DEPLOY.md", "README.md", "CHANGELOG.md", "VALIDATION.md", "package.json", ".env.example", "CNAME"]);
const paths = [];
for (const [page, t] of Object.entries(text))
  for (const [, tok] of t.matchAll(/`([^`\s]+)`/g))
    if ((TOP.test(tok) || ROOT_FILES.has(tok)) && !/[<>*]/.test(tok)) paths.push([page, tok]);
const lost = paths.filter(([, p]) => !existsSync(join(ROOT, p.replace(/\/$/, ""))));
check(paths.length >= 40 && lost.length === 0,
  `every repository path the pages give exists (${paths.length} paths)`,
  lost.map(([pg, p]) => `${pg}: ${p}`).slice(0, 8).join("; "));

/* ---- 3: commands and gates ---- */
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const scripts = pkg.scripts ?? {};
const cmds = [];
for (const [page, t] of Object.entries(text))
  for (const [, s] of t.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)) cmds.push([page, s]);
const noScript = cmds.filter(([, s]) => !(s in scripts));
check(cmds.length >= 5 && noScript.length === 0,
  `every npm run command the pages give is a script in package.json (${new Set(cmds.map((c) => c[1])).size} commands)`,
  noScript.map(([pg, s]) => `${pg}: npm run ${s}`).join("; "));
const chain = new Set([...(scripts.test ?? "").matchAll(/node validation\/([\w.-]+\.mjs)/g)].map((m) => m[1]));
const GATE_NOT_RUN = new Set(["report.mjs", "harness-manifest.mjs", "<name>.mjs"]);
const gates = [...new Set(paths.map(([, p]) => p).filter((p) => /^validation\/[\w.-]+\.mjs$/.test(p)).map((p) => p.slice(11)))];
const notRun = gates.filter((g) => !GATE_NOT_RUN.has(g) && !chain.has(g));
check(gates.length >= 8 && notRun.length === 0,
  `every gate the pages name is run by npm test (${gates.length} named)`, notRun.join(", "));

/* ---- 4: the staging flow and the workflows ---- */
const verify = read(".github/workflows/verify.yml");
const pushBranches = ((verify.match(/^\s{2}push:\s*\n\s+branches:\s*\[([^\]]*)\]/m) ?? [])[1] ?? "")
  .split(",").map((s) => s.trim()).filter(Boolean);
const job = (verify.match(/^\s{4}name:\s*(.+)$/m) ?? [])[1]?.trim();
const staging = text["docs/STAGING.md"] ?? "";
check(pushBranches.includes("main") && pushBranches.includes("staging") && /^\s{2}pull_request:/m.test(verify),
  "verify.yml runs every gate on pull requests and on pushes to main and staging",
  `push branches: ${pushBranches.join(", ") || "none found"}`);
check(!!job && staging.includes(`"${job}"`) && staging.includes("`npm run build:staging`")
      && /^\s{4}branches:\s*\[\s*main\s*\]/m.test(read(".github/workflows/deploy.yml")),
  "the staging page names the check verify.yml runs, the staging build, and deploy.yml still publishes from main only",
  `verify.yml job: ${job ?? "not found"}`);

/* ---- 5: public/_headers ---- */
const live = read("CNAME").trim().toLowerCase();
let rules = [], stray = [], hdrText = "";
try {
  hdrText = read("public/_headers");
  let cur = null;
  for (const line of hdrText.split("\n")) {
    if (!line.trim()) continue;
    if (/^\s/.test(line)) { if (cur) cur.headers.push(line.trim()); else stray.push(line); }
    else { cur = { url: line.trim(), headers: [] }; rules.push(cur); }
  }
} catch { /* reported below */ }
const hostOf = (u) => (u.match(/^https:\/\/([^/]+)\//) ?? [])[1] ?? null;
const wrong = rules.filter((r) => {
  const h = hostOf(r.url);
  return !h || !(h.endsWith(".pages.dev") || h === "staging." + live)
    || !r.headers.some((x) => /^X-Robots-Tag:\s*noindex$/i.test(x));
});
const reachesLive = rules.filter((r) => { const h = hostOf(r.url); return h === live || h === "www." + live || !h; });
const NEEDED = ["https://:project.pages.dev/*", "https://:version.:project.pages.dev/*", `https://staging.${live}/*`];
const missingRule = NEEDED.filter((u) => !rules.some((r) => r.url === u));
check(live.length > 3 && rules.length >= 3 && missingRule.length === 0 && wrong.length === 0 && stray.length === 0,
  "public/_headers sets X-Robots-Tag: noindex on the project's pages.dev addresses and on the staging address, and on nothing else",
  [missingRule.length && `missing: ${missingRule.join(", ")}`, wrong.length && `not a noindex rule for a staging host: ${wrong.map((r) => r.url).join(", ")}`,
   stray.length && `lines outside a rule: ${stray.length}`].filter(Boolean).join("; ") || `${rules.length} rules`);
check(reachesLive.length === 0 && !hdrText.split("\n").some((l) => l.trim().startsWith("#") || l.trim().startsWith("/")),
  `no rule in public/_headers can reach the live site (${live}): none names it, none is a bare path, and the file holds no comment lines`,
  reachesLive.map((r) => r.url).join(", "));
check(!/publicDir/.test(read("vite.config.js")),
  "vite copies public/ into the build as its config leaves it, so _headers reaches Cloudflare");

/* ---- 6: links ---- */
const deploy = read("DEPLOY.md"), readme = read("README.md");
const unlinked = [...PAGES.filter((p) => !deploy.includes(p)).map((p) => "DEPLOY.md: " + p),
                  ...PAGES.filter((p) => !readme.includes(`](${p})`)).map((p) => "README.md: " + p)];
check(unlinked.length === 0, "DEPLOY.md and README.md link all three pages", unlinked.join("; "));

console.log("");
console.log(failed ? `DEVELOPER PAGES GATE FAILED: ${failed} of ${checks} checks`
                   : `DEVELOPER PAGES GATE PASSED (${checks} checks)`);
process.exit(failed ? 1 : 0);
