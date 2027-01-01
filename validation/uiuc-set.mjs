/* =====================================================================
   THE UIUC AIRFOIL SET, BUNDLED WITH PERMISSION — GATE (CHG-094)
   =====================================================================
   The Wing & Aero tab offers, beside NACA digits and an uploaded file, the
   1,679 Selig-format coordinate files of the UIUC Airfoil Coordinates
   Database, kept unchanged in public/airfoils/uiuc/ and searched by name or
   description. The data are used with permission; they are not covered by
   this project's Apache-2.0 licence.

   1. THE FILES, AS GIVEN. Exactly the zip's 1,679 files and a README, one
      SHA-256 over their names and bytes equal to the one measured on the
      zip itself, CRLF and ASCII as given, and git told not to convert them.
   2. THE INDEX. What tools/uiuc-index.mjs makes from the files, one row per
      file with its first line; loaded only when the set is chosen.
   3. THE SEARCH. A file whose name is the query first, for every file;
      then names that begin with it, then names that hold it, then the rest;
      every word needed; at most twenty shown, with the count of all.
   4. FETCHING ONE. From airfoils/uiuc/ under the site's base path, read
      exactly as an upload is; a failed fetch names the file.
   5. WHAT THE SOLVER GETS. Which files are read, which refused and why,
      and which have points on a blunt trailing edge's base (CHG-093).
   6. THE CREDIT. As the source asked, on the page beside the list, in the
      record of a section computed from the set, in NOTICE and in the
      folder's README; no address or telephone number anywhere in them.

   Run:  node validation/uiuc-set.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildIndex } from "../tools/uiuc-index.mjs";
import { UIUC_COUNT, UIUC_INDEX } from "../src/data/uiuc-index.js";
import { UIUC_SET, UIUC_CREDIT, SHOW, searchSet, setFileUrl, readSetFile, usedSentence } from "../src/lib/uiuc-set.js";
import { parseAirfoilFile } from "../src/lib/airfoil-file.js";
import { edgeOf, sectionFromPolar } from "../src/lib/section-polar.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "public", "airfoils", "uiuc");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Measured on the 1,679 files inside coord_seligFmt.zip (SHA-256 738b1e92...cb70a37, taken 2026-12-22), before
   they were copied here: SHA-256 over, for each file in name order, its name, a zero byte, its length in
   bytes, a zero byte, and its bytes. */
const SET_SHA256 = "52c7a6d729f9bf0462805871175ac28149fbf954e1a46f1f33f511727aa9c83c";
const SET_FILES = 1679, SET_BYTES = 2554149;

/* ── 1. The files, as given ─────────────────────────────────────────── */
console.log("1. THE FILES — the zip's, unchanged");
const listed = readdirSync(DIR).sort();
const dat = listed.filter((f) => f.endsWith(".dat"));
check(`the folder holds the ${SET_FILES.toLocaleString("en-US")} coordinate files and its README, and nothing else`,
  dat.length === SET_FILES && listed.length === SET_FILES + 1 && listed.includes("README.txt"), `${dat.length} .dat files, ${listed.length} entries`);
const bytes = new Map(dat.map((f) => [f, readFileSync(join(DIR, f))]));
const h = createHash("sha256");
let total = 0;
for (const f of dat) { const b = bytes.get(f); total += b.length; h.update(f, "ascii"); h.update(Buffer.from([0])); h.update(String(b.length)); h.update(Buffer.from([0])); h.update(b); }
const digest = h.digest("hex");
check("they are byte for byte the files of coord_seligFmt.zip: one SHA-256 over their names and bytes is the one measured on the zip",
  digest === SET_SHA256 && total === SET_BYTES, `${digest.slice(0, 16)}… over ${total.toLocaleString("en-US")} bytes (zip: ${SET_SHA256.slice(0, 16)}… over ${SET_BYTES.toLocaleString("en-US")})`);
const notAsGiven = dat.filter((f) => { const b = bytes.get(f); for (let i = 0; i < b.length; i++) { if (b[i] > 127) return true; if (b[i] === 10 && b[i - 1] !== 13) return true; if (b[i] === 13 && b[i + 1] !== 10) return true; } return false; });
check("every file is plain ASCII with CRLF line ends, as the zip gives them", notAsGiven.length === 0, notAsGiven.slice(0, 5).join(", "));
const attrs = readFileSync(join(ROOT, ".gitattributes"), "utf8").split(/\r?\n/).map((l) => l.trim());
check("git is told not to convert their line ends (.gitattributes: public/airfoils/uiuc/** -text), so a checkout on any machine gives the same bytes",
  attrs.includes("public/airfoils/uiuc/** -text"));

/* ── 2. The index ───────────────────────────────────────────────────── */
console.log("\n2. THE INDEX — names and first lines, made from the files");
const indexText = readFileSync(join(ROOT, "src", "data", "uiuc-index.js"), "utf8").replace(/\r\n/g, "\n");
check("src/data/uiuc-index.js is what tools/uiuc-index.mjs makes from the files, line for line", indexText === buildIndex(DIR));
const firstLines = dat.map((f) => [f, bytes.get(f).toString("latin1").split("\r\n")[0].trim()]);
check(`it has one row per file, ${SET_FILES.toLocaleString("en-US")} in all as it says, each the file's name and its first line as the file gives it`,
  UIUC_COUNT === SET_FILES && UIUC_INDEX.length === SET_FILES && same(UIUC_INDEX, firstLines) && UIUC_INDEX.every(([, t]) => t.length > 0),
  `${UIUC_INDEX.length} rows; e.g. ${JSON.stringify(UIUC_INDEX.find(([f]) => f === "naca6412.dat"))}`);
const srcFiles = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|jsx|mjs)$/.test(e.name)) srcFiles.push(p); } };
walk(join(ROOT, "src"));
const loadsIndex = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'][^"']*uiuc-index(\.js)?["']/;
const naming = srcFiles.filter((p) => !p.endsWith(join("data", "uiuc-index.js")) && loadsIndex.test(readFileSync(p, "utf8")));
const panelSrc = readFileSync(join(ROOT, "src", "panels", "SectionFlowPanel.jsx"), "utf8");
check("only the panel loads the index, and only when the set is chosen (a dynamic import): the app's first download does not carry it",
  naming.length === 1 && naming[0].endsWith(join("panels", "SectionFlowPanel.jsx")) && panelSrc.includes('import("../data/uiuc-index.js")')
  && !/^\s*import\s[^;]*uiuc-index/m.test(panelSrc),
  naming.map((p) => relative(ROOT, p).split(sep).join("/")).join(", "));   // the same on every OS (CHG-150)

/* ── 3. The search ──────────────────────────────────────────────────── */
console.log("\n3. THE SEARCH");
const firstOf = (q) => searchSet(UIUC_INDEX, q).matches[0]?.[0];
const ways = ["naca6412", "NACA 6412", "naca-6412", "  Naca 6412 "];
check("a file whose name is the query comes first, however the query is written: case, spaces and dashes aside",
  ways.every((q) => firstOf(q) === "naca6412.dat") && firstOf("e387") === "e387.dat" && firstOf("clark y") === "clarky.dat" && firstOf("FX 63-137") === "fx63137.dat",
  ways.map((q) => `${JSON.stringify(q)} -> ${firstOf(q)}`).join("; "));
const notFirst = UIUC_INDEX.filter(([f]) => firstOf(f.replace(/\.dat$/, "")) !== f).map(([f]) => f);
check(`each of the ${SET_FILES.toLocaleString("en-US")} files comes first when its own name is the query`, notFirst.length === 0, notFirst.slice(0, 5).join(", "));
const toy = [["zz12.dat", "a"], ["a12.dat", "b"], ["12b.dat", "c"], ["12.dat", "d"], ["q.dat", "has 12 in it"], ["12a.dat", "e"], ["r.dat", "nothing"]];
const order = searchSet(toy, "12").matches.map(([f]) => f);
check("then the names that begin with it, then the names that hold it, then the rest whose description holds it; alphabetical within each",
  same(order, ["12.dat", "12a.dat", "12b.dat", "a12.dat", "zz12.dat", "q.dat"]), order.join(" "));
const allWords = searchSet(UIUC_INDEX, "naca xyzzy"), blank = [searchSet(UIUC_INDEX, ""), searchSet(UIUC_INDEX, "   "), searchSet(UIUC_INDEX, " - ")];
const twoWords = searchSet(UIUC_INDEX, "clark airfoil", 5000).matches.map(([f]) => f);
const twoWant = UIUC_INDEX.filter(([f, t]) => { const s = `${f.replace(/\.dat$/, "")} ${t}`.toLowerCase(); return s.includes("clark") && s.includes("airfoil"); }).map(([f]) => f).sort();
check("every word of the query must be found: one word no row holds finds nothing, a blank query finds nothing, and two words find the rows that hold both",
  allWords.total === 0 && blank.every((r) => r.total === 0 && r.matches.length === 0) && twoWant.length > 0 && same(twoWords.slice().sort(), twoWant),
  `"naca xyzzy" ${allWords.total}; "clark airfoil" ${twoWords.length} (rows holding both words: ${twoWant.length})`);
const naca = searchSet(UIUC_INDEX, "naca"), nacaWant = UIUC_INDEX.filter(([f, t]) => /naca/i.test(`${f} ${t}`)).length;
check(`at most ${SHOW} rows come back, with the count of all that match`, SHOW === 20 && naca.matches.length === SHOW && naca.total === nacaWant && nacaWant > SHOW,
  `"naca": ${naca.matches.length} shown of ${naca.total} (rows holding "naca": ${nacaWant})`);

/* ── 4. Fetching one ────────────────────────────────────────────────── */
console.log("\n4. FETCHING ONE — read exactly as an upload is");
check("a file is fetched from airfoils/uiuc/ under the site's base path; vite serves public/ at the root, as its config leaves it",
  setFileUrl("/", "naca6412.dat") === "/airfoils/uiuc/naca6412.dat" && setFileUrl("/evtol/", "e387.dat") === "/evtol/airfoils/uiuc/e387.dat"
  && setFileUrl("/evtol", "e387.dat") === "/evtol/airfoils/uiuc/e387.dat" && setFileUrl("/", "a b.dat") === "/airfoils/uiuc/a%20b.dat"
  && !/publicDir/.test(readFileSync(join(ROOT, "vite.config.js"), "utf8")) && UIUC_SET.dir === "airfoils/uiuc/");
const served = (base) => async (url) => {
  const name = decodeURIComponent(url.slice(`${base}${UIUC_SET.dir}`.length)), p = join(DIR, name);
  return existsSync(p) ? { ok: true, status: 200, text: async () => readFileSync(p, "latin1") } : { ok: false, status: 404, text: async () => "" };
};
const tries = ["naca6412.dat", "e387.dat", "ah81k144wfKlappe.dat", "goe387.dat"];
const got = await Promise.all(tries.map((f) => readSetFile(f, "/evtol/", served("/evtol/"))));
check("what comes back is what the reader makes of the same file uploaded, with the file's name added",
  got.every((g, i) => g.ok === true && same(g, { ...parseAirfoilFile(readFileSync(join(DIR, tries[i]), "latin1")), file: tries[i] })),
  got.map((g) => `${g.file}: ${g.n} points, ${g.layout}`).join("; "));
const e404 = await readSetFile("gone.dat", "/", served("/")), eNet = await readSetFile("naca6412.dat", "/", async () => { throw new Error("offline"); });
const eBad = await readSetFile("naca1.dat", "/", served("/"));
check("a fetch that fails says so and names the file, and so does a file the reader refuses",
  e404.ok === false && e404.error === "gone.dat could not be fetched (HTTP 404)." && eNet.ok === false && eNet.error === "naca6412.dat could not be fetched: offline"
  && eBad.ok === false && eBad.error === `naca1.dat: ${parseAirfoilFile(readFileSync(join(DIR, "naca1.dat"), "latin1")).error}`,
  [e404.error, eNet.error, String(eBad.error ?? "(no error)").slice(0, 60)].join(" | "));

/* ── 5. What the solver gets ────────────────────────────────────────── */
console.log("\n5. WHAT THE SOLVER GETS");
const REFUSED_READ = ["30p-30n-slat.dat", "30p-30n.dat", "naca1.dat", "ua79sfm.dat"];
const REFUSED_EDGE = ["e340.dat", "e378.dat", "fx62k131.dat", "fx63147.dat"];
const BASE = ["ah81k144wfKlappe.dat", "ah93w480b.dat", "bacj.dat", "bw050209.dat", "fx69274.dat", "naca6412.dat"];
const read = [], refRead = [], refEdge = [], base = [];
for (const f of dat) {
  const p = parseAirfoilFile(bytes.get(f).toString("latin1"));
  if (!p.ok) { refRead.push(f); continue; }
  const e = edgeOf(p.x, p.z);
  if (e.error) { refEdge.push(f); continue; }
  read.push(f); if (e.base) base.push(f);
}
check(`${(SET_FILES - 8).toLocaleString("en-US")} files are read and can be solved; the reader refuses four and the solver's edge check four more, each named`,
  read.length === SET_FILES - 8 && same(refRead, REFUSED_READ) && same(refEdge, REFUSED_EDGE), `read ${read.length}; reader: ${refRead.join(" ")}; edge: ${refEdge.join(" ")}`);
check("six of them have points on the base of a blunt trailing edge, which CHG-093's rule leaves out and names", same(base, BASE), base.join(" "));

/* ── 6. The credit ──────────────────────────────────────────────────── */
console.log("\n6. THE CREDIT — as the source asked");
check("it reads: UIUC Airfoil Coordinates Database (m-selig.ae.illinois.edu) — Data used with permission",
  UIUC_CREDIT === "UIUC Airfoil Coordinates Database (m-selig.ae.illinois.edu) — Data used with permission"
  && UIUC_SET.campus === "https://m-selig.ae.illinois.edu" && UIUC_SET.page === "https://m-selig.ae.illinois.edu/ads/coord_database.html");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".uiuc-set-"));
try {
  const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
  writeFileSync(entry, `export { UiucChooser } from ${JSON.stringify(join(ROOT, "src/panels/SectionFlowPanel.jsx").replace(/\\/g, "/"))};
export { WingAeroTab } from ${JSON.stringify(join(ROOT, "src/tabs/WingAeroTab.jsx").replace(/\\/g, "/"))};`);
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test", BASE_URL: "/" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"] });
  const mod = await import(pathToFileURL(outfile).href);
  const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const noop = () => {};
  const chooser = (props) => renderToStaticMarkup(React.createElement(mod.UiucChooser, { list: { rows: UIUC_INDEX }, query: "", onQuery: noop, found: { matches: [], total: 0 }, pick: null, onPick: noop, ...props }));
  const q = "naca 6412", f = searchSet(UIUC_INDEX, q), picked = { ...parseAirfoilFile(readFileSync(join(DIR, "naca6412.dat"), "latin1")), file: "naca6412.dat" };
  const open = chooser({}), hit = chooser({ query: q, found: f, pick: picked }), many = chooser({ query: "naca", found: naca }), none = chooser({ query: "xyzzy", found: searchSet(UIUC_INDEX, "xyzzy") });
  const loading = chooser({ list: null }), broken = chooser({ list: { error: "The list of the set could not be loaded: x" } });
  const credit = (html) => (/<div[^>]*data-sf="uiuc-credit"[^>]*>([\s\S]*?)<\/div>/.exec(html) ?? [])[1] ?? "";
  const bare = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();   /* tags out, nothing put in their place */
  const items = (html) => [...html.matchAll(/data-file="([^"]+)"/g)].map((m) => m[1]);
  check("the page shows the credit beside the list, whatever the search, with the database's page and the campus page as its links",
    [open, hit, many, none, loading].every((html) => bare(credit(html)) === `Coordinates: ${UIUC_CREDIT}`)
    && credit(open).includes(`href="${UIUC_SET.page}"`) && credit(open).includes(`href="${UIUC_SET.campus}"`) && (credit(open).match(/rel="noopener noreferrer"/g) ?? []).length === 2,
    bare(credit(open)));
  check("it lists what the search found, says how many, and names the file picked with what the reader found in it",
    same(items(hit), f.matches.map(([x]) => x)) && text(hit).includes(`${f.total} matches.`) && items(many).length === SHOW
    && text(many).includes(`${naca.total.toLocaleString("en-US")} matches: the first ${SHOW} are shown, type more to narrow them.`)
    && text(open).includes("1,679 sections. Type part of a name or a description.") && items(open).length === 0 && text(none).includes("No section in the set matches.")
    && text(loading).includes("Loading the list of the set…") && text(broken).includes("The list of the set could not be loaded: x")
    && text(hit).includes(`naca6412.dat, ${picked.name}: ${picked.n} points, Selig layout`),
    `${text(hit).slice(0, 150)}…`);
  const rows = [0, 1, 2, 3, 4, 5, 6].map((a) => ({ alpha: a, cl: 0.4 + 0.1 * a, cd: 0.007 + 0.006 * (0.4 + 0.1 * a) ** 2, cm: -0.12, converged: true, machMax: 0.2 }));
  const polar = { rows, Re: 1e6, Ma: 0, ncrit: 9 }, measured = { tc: 0.12, xtc: 0.3, camber: 0.06, xcamber: 0.4 };
  const fromSet = sectionFromPolar({ polar, measured, label: picked.name, kind: "uiuc", file: "naca6412.dat" });
  const upload = sectionFromPolar({ polar, measured, label: picked.name, kind: "file", file: "naca6412.dat" });
  const digits = sectionFromPolar({ polar, measured, label: "NACA 6412", kind: "naca" });
  check("a section computed from the set keeps the file's name in the record the sizing keeps; one uploaded or made from digits does not",
    fromSet.ok && fromSet.record.computed.kind === "uiuc" && fromSet.record.computed.file === "naca6412.dat" && upload.ok && !("file" in upload.record.computed) && digits.ok && !("file" in digits.record.computed)
    && same({ ...fromSet.record, computed: { ...fromSet.record.computed, kind: "file", file: undefined } }, upload.record));
  const P = (await import(pathToFileURL(join(ROOT, "src/lib/defaults.js")).href)).DEFAULT_PARAMS;
  const { engineInputs } = await import(pathToFileURL(join(ROOT, "src/lib/designfile.js")).href);
  const { runSizing } = await import(pathToFileURL(join(ROOT, "src/engine.js")).href);
  const nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v));
  const U = { len: nd_((m) => +m.toFixed(2)), lenU: "m", area: nd_((m2) => +m2.toFixed(1)), areaU: "m²", wl: nd_((n) => +n.toFixed(2)), wlU: "N/m²", mass: nd_((v) => v), massU: "kg", speed: nd_((v) => v), speedU: "m/s", power: nd_((v) => v), powerU: "kW" };
  const tab = (af) => renderToStaticMarkup(React.createElement(mod.WingAeroTab, { SR: runSizing(engineInputs(P, af)), params: P, U, TTP: {}, tab: 2, customAFData: af, customAFError: null, customAirfoilInput: "",
    setCustomAFData: noop, setCustomAFError: noop, setCustomAirfoilInput: noop }));
  const inSet = tab(fromSet.record), inUp = tab(upload.record), plain = tab(null);
  const used = (html) => text((/<span[^>]*data-sf="uiuc-in-use"[^>]*>([\s\S]*?)<\/span>/.exec(html) ?? [])[1] ?? "");
  check("the line for the section in use says where its coordinates came from, with the credit; an uploaded section's does not, and the panel offers the set as a third choice",
    used(inSet) === usedSentence("naca6412.dat") && usedSentence("naca6412.dat") === "Coordinates naca6412.dat from the UIUC Airfoil Coordinates Database (m-selig.ae.illinois.edu): data used with permission."
    && !inUp.includes('data-sf="uiuc-in-use"') && inUp.includes('data-sf="in-use"') && ["NACA digits", "Coordinate file", "From the UIUC set"].every((s) => text(plain).includes(s)),
    used(inSet));
} finally { rmSync(TMP, { recursive: true, force: true }); }
const notice = readFileSync(join(ROOT, "NOTICE"), "utf8").replace(/\r\n/g, "\n"), readme = readFileSync(join(DIR, "README.txt"), "utf8").replace(/\r\n/g, "\n");
const part = (notice.split(/\n-{20,}\n/).find((s) => /UIUC AIRFOIL COORDINATES/.test(s)) ?? "");
const flat = (s) => s.replace(/\s+/g, " ");
const says = (s) => ["https://m-selig.ae.illinois.edu/ads/coord_database.html", "https://m-selig.ae.illinois.edu", "Data used with permission.", "unchanged",
  "NOT covered by the Apache License 2.0", "nor by any other open-source licence"].every((w) => flat(s).includes(w));
check("NOTICE and the folder's README name the source and its campus page, say 'Data used with permission', that the files are unchanged, and that they are not covered by the Apache-2.0 licence",
  says(part) && says(readme) && flat(part).includes("738b1e9257b1b620fd4cbaad77d9f36134f1098236900f33dc3545040cb70a37"));
const PHONE = /(\(\d{3}\)\s*|\b\d{3}[-.\s])\d{3}[-.\s]\d{4}\b/;
const credited = { "NOTICE (its UIUC part)": part, "README.txt": readme, "src/lib/uiuc-set.js": readFileSync(join(ROOT, "src/lib/uiuc-set.js"), "utf8"), "src/data/uiuc-index.js": indexText,
  "the panel's credit": panelSrc.slice(panelSrc.indexOf("export function UiucChooser"), panelSrc.indexOf("export function SectionFlowPanel")) };
const leaks = Object.entries(credited).filter(([, s]) => s.includes("@") || PHONE.test(s)).map(([k]) => k);
check("no e-mail address or telephone number in any of them, nor in the index or the code that shows the credit", part.length > 0 && leaks.length === 0, leaks.join(", "));

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("UIUC SET GATE FAILED"); process.exit(1); }
console.log("UIUC SET GATE PASSED");
