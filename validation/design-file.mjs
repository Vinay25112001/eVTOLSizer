/* =====================================================================
   DESIGN-FILE GATE — a saved design means the same thing when reopened
   =====================================================================
   What this gate exists to stop (each was true before its check):
     1. every place that reopened a design MERGED it into the on-screen state,
        so an input the record lacked came from the user's session;
     2. a record carried no engine version and nothing checked whether the
        current engine still gives the saved answer;
     3. the custom airfoil, an engine input, was never saved;
     4. a failed save was caught, logged and reported to the user as "Saved".

     5. a design whose layout had just been selected was saved, published,
        shared and reopened as another aircraft: the layout's own stopped-rotor
        count was replaced by the default hybrid's (N-98, CHG-029).

   It checks the module's behaviour AND scans the UI source, because the
   module can be perfect while a new load button goes back to merging.
   ===================================================================== */

import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { build } from "esbuild";
import { CONFIG_DEFAULTS, resolveConfiguration, solveRotorDiameter } from "../src/engine/configuration.js";
import { switchLayout } from "../src/lib/layout-switch.js";
import { fingerprint, sameValue } from "../src/lib/fingerprint.js";
import { runSizing } from "../src/engine.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import {
  makeDesignRecord, readDesignRecord, checkContinuity, describeContinuity,
  recordToRow, recordFromRow, embedRecord, engineInputs, inputHashOf,
  resolveInputs, buildStamp, DESIGN_FORMAT_VERSION,
} from "../src/lib/designfile.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log(`  PASS  ${name}${detail ? "  — " + detail : ""}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? "  — " + detail : ""}`); }
};
const roundTrip = (rec) => readDesignRecord(JSON.stringify(rec));

console.log("═".repeat(72));
console.log("DESIGN FILE — reproducible saved designs");
console.log("═".repeat(72));

/* ── 1. Round trip on every layout, both reserve bases ─────────────── */
console.log("\n1. A saved design reopens to the same result");
const CONFIGS = ["liftcruise", "hybrid", "hybridPusher", "tiltrotor", "multicopter", "sideBySide"];
/* Each layout as the app makes it (src/lib/layout-switch.js, the one switch App.jsx calls). Until CHG-144
   this was the default hybrid's inputs with only the layout key changed; once the multicopter flies the cruise
   its own rotors predict, that aircraft (twelve fixed 2.37 m rotors at 67 m/s) does not close, so its record
   held one output and this section compared nothing on it. The diverged record's own round trip is not lost:
   it is the same code path as every other, and 1b below replays the layouts exactly as the app holds them. */
/* a whole input set, saved as it stands: the default's spread under it would put back what the switch removes */
const asApp = (c) => ({ whole: switchLayout(DEFAULT_PARAMS, c, runSizing).next });
const cases = [
  ["default", {}],
  ...CONFIGS.map(c => [`config ${c}`, asApp(c)]),
  ["reserve by distance", { reserveBasis: "distance", reserveDistanceKm: 45 }],
  ["manoeuvre load factor set", { nLimitManoeuvre: 3.0 }],
];
let minCompared = Infinity;
for (const [label, over] of cases) {
  const rec = makeDesignRecord({ params: over.whole ?? { ...DEFAULT_PARAMS, ...over }, name: label });
  const back = roundTrip(rec);
  const c = checkContinuity(back);
  minCompared = Math.min(minCompared, c.compared);
  check(`${label}: identical after save → JSON → open`, c.status === "identical" && back.hashOK === true,
        `${c.compared} outputs compared, status ${c.status}`);
}
check("a record compares the whole fingerprint, not a handful of headline numbers",
      minCompared > 200, `smallest comparison ${minCompared} outputs`);

/* The record's outputs must be the run of the record's inputs — including
   the reserve transform the screen applies. */
{
  const p = { ...DEFAULT_PARAMS, reserveBasis: "distance", reserveDistanceKm: 45 };
  const rec = makeDesignRecord({ params: p });
  const R = runSizing(engineInputs(p));
  check("stored MTOW is the engine's MTOW for the stored inputs (reserve transform included)",
        Math.abs(rec.outputs.MTOW - R.MTOW) < 1e-9 * R.MTOW, `${rec.outputs.MTOW} vs ${R.MTOW}`);
  const Rraw = runSizing(p);
  check("…and the transform matters (running the raw state gives a different aircraft)",
        Math.abs(Rraw.MTOW - R.MTOW) > 1, `raw ${Rraw.MTOW} vs transformed ${R.MTOW}`);
}

/* ── 1b. The design on screen is the design that is saved ────────────
   The cases above carry the default's `nRotorsStopped`, so they could not
   see it replaced. These are the inputs the app holds after a layout is
   selected: that one removed. The reference is the engine run on the inputs
   as they are on screen, never anything that went through the record. */
console.log("\n1b. What is saved, published, shared or sized through the API is the design on screen");
const SEED_MTOW = runSizing(engineInputs(DEFAULT_PARAMS)).MTOW;
const onScreen = (key) => {       // App.jsx's layout select (src/lib/layout-switch.js)
  /* THE APP'S SWITCH ITSELF (CHG-140, N-232): App.jsx's layout <select>
     calls src/lib/layout-switch.js, and so does this replay. The copy that
     stood here solved the rotor before applying the layout's defaults and
     without the reserve, as the app did, and so pinned both faults. */
  return switchLayout(DEFAULT_PARAMS, key, runSizing, { seedMTOW: SEED_MTOW }).next;
};
const SCREEN = CONFIGS.map((key) => { const p = onScreen(key), R = runSizing(engineInputs(p)); return { key, p, R, fp: R.r2Diverged === true ? { _diverged: true } : fingerprint(R) }; });
const differs = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => !sameValue(a?.[k], b?.[k]).same);
/* the other person's screen: their own last layout's values, then each input that arrives, one by one */
const collab = (M, p) => {
  let mine = { ...DEFAULT_PARAMS, nRotorsStopped: 2, fusHeight: 2.31 };
  for (const [k, v] of Object.entries(M.receivedState(JSON.parse(JSON.stringify(p))))) mine = { ...mine, [k]: v };
  return mine;
};
function screenFindings(M) {
  const out = [];
  for (const { key, p, fp } of SCREEN) {
    const rec = M.makeDesignRecord({ params: p, name: key });
    const bad = (what, o) => { const d = differs(fp, o); if (d.length) out.push(`${key}: ${what}: ${d.length} outputs differ (${d.slice(0, 2).join(", ")})`); };
    bad("stored outputs", rec.outputs);
    const row = M.recordToRow(rec, {});
    const forms = [["file", M.readDesignRecord(JSON.stringify(rec))], ["gallery", M.readDesignRecord(JSON.stringify(M.embedRecord(rec)))],
      ["account", M.recordFromRow(JSON.stringify(row.params), JSON.stringify(row.results))], ["older save", M.readDesignRecord(JSON.stringify(p))]];
    for (const [what, r] of forms) {
      const again = M.runRecord(r);
      bad(`reopened from the ${what}`, again.r2Diverged === true ? { _diverged: true } : fingerprint(again));
      if (r.hashOK === false) out.push(`${key}: ${what}: checksum`);
      if (resolveConfiguration(r.inputs, r.inputs.nPropHover).nStopped !== resolveConfiguration(p, p.nPropHover).nStopped) out.push(`${key}: ${what}: ${r.inputs.nRotorsStopped} rotors stopped`);
    }
    if (forms[3][1].missingInputs.includes("nRotorsStopped")) out.push(`${key}: said to be set to today's default, which it is not`);
    if (M.describeContinuity(M.checkContinuity(forms[0][1])).some((l) => /stops none/.test(l))) out.push(`${key}: a notice about rotors that are not stopped`);
    const guest = M.runRecord({ inputs: collab(M, p), customAirfoil: null });
    bad("shared in a session", guest.r2Diverged === true ? { _diverged: true } : fingerprint(guest));
  }
  /* a count the user set is the design's, and stays */
  if (SCREEN.filter((c) => !c.fp._diverged).length < 5) out.push("fewer than five of the six layouts converge");
  const own = { ...onScreen("hybrid"), nRotorsStopped: 4 };
  if (M.readDesignRecord(JSON.stringify(M.makeDesignRecord({ params: own }))).inputs.nRotorsStopped !== 4) out.push("a count the user set is lost");
  if (M.resolveInputs({ payload: 300 }).nRotorsStopped !== DEFAULT_PARAMS.nRotorsStopped) out.push("a set without a layout does not take the default's layout and count together");
  /* records the old save wrote: opened as they were saved, and told */
  for (const [key, n, told] of [["tiltrotor", 2, true], ["multicopter", 2, true], ["sideBySide", 2, false], ["hybrid", 7, false], ["liftcruise", 2, false], ["hybridPusher", 2, false]]) {
    const r = M.readDesignRecord(JSON.stringify(M.makeDesignRecord({ params: { ...onScreen(key), nRotorsStopped: n } })));
    const c = M.checkContinuity(r), text = M.describeContinuity(c).join(" ");
    if (r.inputs.nRotorsStopped !== n || c.status !== "identical") out.push(`${key} with ${n} stored: ${c.status}`);
    if (/on a layout that stops none/.test(text) !== told || !!c.stoppedNote !== told) out.push(`${key} with ${n} stored: ${told ? "not told" : "told"}`);
    if (told && !text.includes(`${resolveConfiguration(r.inputs, r.inputs.nPropHover).nStopped} of its ${r.inputs.nPropHover} rotors stopped`)) out.push(`${key}: the notice's numbers`);
    if (M.continuityNotice(c).tone !== (told ? "warn" : "ok")) out.push(`${key} with ${n} stored: the notice is "${M.continuityNotice(c).tone}"`);
  }
  return out;
}
{
  /* The layout select calls src/lib/layout-switch.js (CHG-140), which holds
     the deletion; the App must still go through it and hold no copy. */
  const app = src("src/App.jsx"), sw = src("src/lib/layout-switch.js");
  check("selecting a layout removes the stopped-rotor count (the state these checks size)",
        sw.split("delete next.nRotorsStopped;").length === 2 && app.split("switchLayout(").length === 2 && !app.includes("delete next.nRotorsStopped;"));
  const alt = SCREEN.filter(({ p, fp }) => { const R = runSizing(engineInputs({ ...p, nRotorsStopped: 2 })); return !fp._diverged && !(R.r2Diverged !== true && Math.abs(R.MTOW / fp.MTOW - 1) < 0.01); });
  check("the default's count moves MTOW by over 1 % on at least three layouts (these checks can fail)", alt.length >= 3, alt.map((c) => c.key).join(", "));
  const TMP = mkdtempSync(join(ROOT, "node_modules", ".design-file-"));
  let n = 0;
  const load = async (mutate = []) => {
    const q = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/")), entry = join(TMP, `e${n}.jsx`), outfile = join(TMP, `o${n++}.mjs`), used = new Set();
    writeFileSync(entry, `export * from ${q("src/lib/designfile.js")};\nexport { continuityNotice } from ${q("src/ui/DesignNotice.jsx")};`);
    await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
      external: ["react", "react-dom", "react/jsx-runtime"], define: { "import.meta.env": "{}" },
      plugins: [{ name: "mutate", setup(b) { b.onLoad({ filter: /\.jsx?$/ }, (a) => {
        const ms = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
        if (!ms.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of ms) {
          if (s.split(m.from).length !== 2) throw new Error(`pattern found ${s.split(m.from).length - 1} times: ${m.from.slice(0, 70)}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: a.path.endsWith("x") ? "jsx" : "js" };
      }); } }] });
    if (used.size !== mutate.length) throw new Error("a pattern's file was not bundled");
    return import(pathToFileURL(outfile).href);
  };
  const found = screenFindings(await load());
  check("six layouts: stored outputs, file, gallery, account, older save and shared session are the design on screen", !found.length, found.slice(0, 4).join("; ") || "6 layouts, 6 forms");
  const DF = "src/lib/designfile.js";
  /* each names the finding it must cause: one caught by another would prove nothing */
  for (const [name, want, file, from, to] of [
    ["the default's count filled back in (the old record)", /^tiltrotor: stored outputs: \d+ outputs differ/, DF, "if (clean.configType != null && clean.nRotorsStopped == null) delete inputs.nRotorsStopped;", ""],
    ["the same, on reopening", /^multicopter: reopened from the older save: \d+ outputs differ/, DF, "if (clean.configType != null && clean.nRotorsStopped == null) delete inputs.nRotorsStopped;", ""],
    ["a count the user set thrown away", /^a count the user set is lost/, DF, "clean.configType != null && clean.nRotorsStopped == null", "clean.configType != null"],
    ["a set without a layout loses the default's count", /^a set without a layout/, DF, "clean.configType != null && clean.nRotorsStopped == null", "clean.nRotorsStopped == null"],
    ["a session that writes only what arrives (the old receiver)", /^tiltrotor: shared in a session: \d+ outputs differ/, DF, "({ ...Object.fromEntries(LAYOUT_OWN.map((k) => [k, undefined])), ...st })", "({ ...st })"],
    ["a session that keeps the other layout's body height", /^liftcruise: shared in a session: \d+ outputs differ/, DF, '["nRotorsStopped", "fusHeight"]', '["nRotorsStopped"]'],
    ["the older save's missing inputs counted over the defaults", /said to be set to today's default/, DF, "Object.keys(resolveInputs(obj)).filter(k => !(k in obj))", "Object.keys(DEFAULT_PARAMS).filter(k => !(k in obj))"],
    ["a record the old save wrote opened without a word", /^tiltrotor with 2 stored: not told/, DF, "if (c.stoppedNote) lines.push(c.stoppedNote);", ""],
    ["the notice on layouts that do stop rotors", /^hybrid with 7 stored: told/, DF, "if (!c || c.stoppedFrac > 0 || !(inputs.nRotorsStopped > 0)) return null;", "if (!c || !(inputs.nRotorsStopped > 0)) return null;"],
    ["the notice where the count has no effect (two rotors, side by side)", /^sideBySide with 2 stored: told/, DF, "  if (!(n > 0)) return null;\n", ""],
    ["the notice shown as all well", /the notice is "ok"/, "src/ui/DesignNotice.jsx", " && !check.stoppedNote", ""],
  ]) {
    try {
      const r = screenFindings(await load([{ file, from, to }])), hit = r.find((x) => want.test(x));
      check(`mutant caught: ${name}`, !!hit, hit || r[0] || "nothing failed");
    } catch (e) { check(`mutant caught: ${name}`, false, `could not run: ${e.message}`); }
  }
  rmSync(TMP, { recursive: true, force: true });
  const cf = src("src/CommunityFeatures.jsx");
  check("both places a session's state arrives read it through receivedState",
        cf.split("JSON.parse(row.state_json").length === 2 && cf.split("receivedState(JSON.parse(row.state_json").length === 2
        && cf.split("JSON.parse(sess.state_json").length === 2 && cf.split("receivedState(JSON.parse(sess.state_json").length === 2);
  check("an input that was removed counts as a local change", cf.includes("new Set([...Object.keys(prevParams.current), ...Object.keys(params)]).forEach("));
}

/* ── 2. The session never leaks into a reopened design ─────────────── */
console.log("\n2. Inputs a record lacks come from fixed defaults, never the session");
{
  const legacy = readDesignRecord({ payload: 300, range: 80 });
  const expect = { ...DEFAULT_PARAMS, payload: 300, range: 80 };
  check("a legacy bare-params design resolves over DEFAULT_PARAMS",
        JSON.stringify(legacy.inputs) === JSON.stringify(expect));
  check("…and is flagged legacy with the inputs it lacked listed",
        legacy.legacy === true && legacy.missingInputs.length === Object.keys(DEFAULT_PARAMS).length - 2,
        `${legacy.missingInputs.length} missing`);
  const r = resolveInputs({ payload: 300, _design: { junk: 1 }, bad: undefined });
  check("resolveInputs drops the embedded _design block and undefined values",
        !("_design" in r) && !("bad" in r) && r.payload === 300);
}

/* ── 3. The custom airfoil is part of the design ───────────────────── */
console.log("\n3. The custom airfoil is saved and hashed");
{
  const af = { name: "test", clMax: 1.4, cd0: 0.009 };
  const a = inputHashOf(DEFAULT_PARAMS, null), b = inputHashOf(DEFAULT_PARAMS, af);
  check("changing only the custom airfoil changes the input hash", a !== b, `${a} vs ${b}`);
  const rec = roundTrip(makeDesignRecord({ params: DEFAULT_PARAMS, customAirfoil: af }));
  check("the custom airfoil survives the round trip", JSON.stringify(rec.customAirfoil) === JSON.stringify(af));
  const p2 = { ...DEFAULT_PARAMS, payload: DEFAULT_PARAMS.payload + 1 };
  check("changing one input changes the input hash", inputHashOf(p2) !== inputHashOf(DEFAULT_PARAMS));
  const key = Object.keys(DEFAULT_PARAMS);
  const reordered = Object.fromEntries([...key].reverse().map(k => [k, DEFAULT_PARAMS[k]]));
  check("key order does not change the hash (canonical JSON)", inputHashOf(reordered) === inputHashOf(DEFAULT_PARAMS));
}

/* ── 4. The check catches a changed engine, and only a changed engine ─ */
console.log("\n4. Continuity: a changed engine is reported, platform noise is not");
{
  const rec = roundTrip(makeDesignRecord({ params: DEFAULT_PARAMS }));
  /* An engine-INTERNAL default moving — the case a record cannot pin. */
  const movedDefault = (p) => runSizing({ ...p, structTechFactor: 1.05 });
  const c1 = checkContinuity(rec, movedDefault);
  check("an internal engine default moving is reported as changed", c1.status === "changed",
        `${c1.moved.length} outputs moved`);
  check("…with take-off mass listed first", c1.moved[0]?.field === "MTOW",
        `first: ${c1.moved[0]?.field} ${c1.moved[0]?.was} → ${c1.moved[0]?.now}`);
  const text = describeContinuity(c1).join(" ");
  check("…and the message says the engine changed, not the inputs", /DIFFERENT result/.test(text) && /engine changed/.test(text));

  const noise = (p) => { const R = runSizing(p); return { ...R, MTOW: R.MTOW * (1 + 3e-8) }; };
  check("last-bit noise (3e-8 relative) is NOT reported", checkContinuity(rec, noise).status === "identical");
  const real = (p) => { const R = runSizing(p); return { ...R, MTOW: R.MTOW * (1 + 2e-5) }; };
  check("a 2e-5 relative change IS reported", checkContinuity(rec, real).status === "changed");

  const thrower = () => { throw new Error("boom"); };
  const c3 = checkContinuity(rec, thrower);
  check("an engine that throws is 'unchecked', not 'identical'", c3.status === "unchecked" && /boom/.test(c3.reason));
}

/* ── 5. Legacy rows, embedded rows, tampering, bad files ───────────── */
console.log("\n5. Stored forms and damaged files");
{
  const R = runSizing(engineInputs(DEFAULT_PARAMS));
  const legacyRow = recordFromRow(JSON.stringify(DEFAULT_PARAMS),
    JSON.stringify({ MTOW: +R.MTOW.toFixed(2), Etot: +R.Etot.toFixed(2) }));
  const cl = checkContinuity(legacyRow);
  check("a legacy row is compared on the rounded numbers it kept", cl.status === "identical" && cl.partial && cl.compared === 2,
        `status ${cl.status}, compared ${cl.compared}`);
  check("…and says it kept too few to prove more", /too few/.test(describeContinuity(cl)[0]));
  const staleRow = recordFromRow(JSON.stringify(DEFAULT_PARAMS), JSON.stringify({ MTOW: +(R.MTOW + 40).toFixed(2) }));
  check("a legacy row whose MTOW no longer matches is 'changed'", checkContinuity(staleRow).status === "changed");
  const bare = recordFromRow(JSON.stringify({ payload: 400 }), "{}");
  check("a legacy row with no numbers is 'unchecked'", checkContinuity(bare).status === "unchecked");

  const rec = makeDesignRecord({ params: DEFAULT_PARAMS, name: "row" });
  const row = recordToRow(rec, { MTOW: R.MTOW });
  const fromRow = recordFromRow(JSON.stringify(row.params), JSON.stringify(row.results));
  check("params/results row form round-trips as a full record",
        !fromRow.legacy && fromRow.hashOK && checkContinuity(fromRow).status === "identical");
  const emb = readDesignRecord(JSON.stringify(embedRecord(rec)));
  check("embedded form (gallery) round-trips as a full record",
        !emb.legacy && emb.hashOK && checkContinuity(emb).status === "identical");
  check("embedded form keeps inputs at the top level for readers that pick fields out",
        embedRecord(rec).nPropHover === DEFAULT_PARAMS.nPropHover);

  const tampered = JSON.parse(JSON.stringify(rec));
  tampered.inputs.payload = 999;
  const t = readDesignRecord(JSON.stringify(tampered));
  check("an input edited after saving fails the checksum", t.hashOK === false);
  check("…and the message says so", /checksum/.test(describeContinuity(checkContinuity(t)).join(" ")));

  const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
  check("a newer format version is refused with a reason",
        /newer build/.test(throws(() => readDesignRecord({ ...rec, formatVersion: DESIGN_FORMAT_VERSION + 1 })) || ""));
  check("non-JSON is refused", /not valid JSON/.test(throws(() => readDesignRecord("{oops")) || ""));
  check("JSON with no design inputs is refused", /recognises/.test(throws(() => readDesignRecord({ hello: 1 })) || ""));
}

/* ── 6. Build stamp ────────────────────────────────────────────────── */
console.log("\n6. Engine build stamp");
{
  const s = buildStamp();
  check("outside a build the stamp says 'unbuilt' rather than inventing a commit", s.commit === "unbuilt");
  const vite = src("vite.config.js");
  /* scope-check.mjs allowlists this name; this is the other half of that
     bargain — one reader, always guarded. */
  const readers = [];
  const walk = (d) => {
    for (const e of readdirSync(join(ROOT, d), { withFileTypes: true })) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|jsx)$/.test(e.name) && src(rel).includes("__EVTOL_BUILD__")) readers.push(rel);
    }
  };
  walk("src");
  const uses = src("src/lib/designfile.js").split("\n")
    .filter(l => l.includes("__EVTOL_BUILD__") && !/^\s*(\/\*|\/\/|\*)/.test(l));
  check("__EVTOL_BUILD__ is read only in lib/designfile.js, and only under a typeof guard",
        readers.length === 1 && readers[0] === "src/lib/designfile.js"
        && uses.length === 1 && /typeof __EVTOL_BUILD__ !== "undefined"/.test(uses[0]),
        `${readers.join(", ")}; ${uses.length} code line(s)`);
  check("vite.config.js defines __EVTOL_BUILD__ with version, commit and dirty flag",
        /__EVTOL_BUILD__\s*:/.test(vite) && /rev-parse/.test(vite) && /status --porcelain/.test(vite) && /version:/.test(vite));
}

/* ── 7. Source scans — the UI must use the module ──────────────────── */
console.log("\n7. Every save and load path goes through the design file");
{
  const files = ["src/App.jsx", "src/tabs/CommunityTab.jsx", "src/CommunityFeatures.jsx",
                 "src/panels/DesignGallery.jsx", "src/panels/DesignVersionHistory.jsx"];
  const merges = [];
  for (const f of files) {
    const lines = src(f).split("\n");
    lines.forEach((l, i) => { if (/setParams\s*\(\s*\w+\s*=>\s*\(\s*\{\s*\.\.\.\w+\s*,\s*\.\.\./.test(l)) merges.push(`${f}:${i + 1}`); });
  }
  check("no setParams call merges a loaded object into the current state", merges.length === 0, merges.join(", ") || "none");

  const tab = src("src/tabs/CommunityTab.jsx");
  const loads = [...tab.matchAll(/onLoad\w*=\{/g)].length;
  const safe = [...tab.matchAll(/onLoad\w*=\{[^]*?openDesignSafely/g)].length;
  check("every load handler in the Community tab opens through openDesignSafely", loads >= 3 && safe === loads, `${safe}/${loads}`);
  check("leaderboard entries are fetched by share_id (the table has no params)", /getPublicDesign\(row\.share_id\)/.test(tab));

  const app = src("src/App.jsx");
  check("the on-screen result is computed through engineInputs", /runSizing\(engineInputs\(deferredParams,\s*deferredCustomAF\)\)/.test(app));
  check("the shared-link loader and banner open through the design file",
        /openDesign\(recordFromRow\(d\.params,d\.results\)/.test(app) && /PublicDesignBanner[^\n]*openDesignSafely/.test(app));
  const openFn = app.slice(app.indexOf("const openDesign=("), app.indexOf("const openDesignSafely="));
  check("openDesign REPLACES the state with the record's inputs", /return record\.inputs;/.test(openFn) && /setCustomAFData\(record\.customAirfoil/.test(openFn));
  check("Save and Ctrl+S both call saveToAccount", (app.match(/saveToAccount/g) || []).length >= 3 && !/saveDesign\(user\.id,\{name:nm,params(:params)?,results:\{/.test(app));
  const saveFn = app.slice(app.indexOf("const saveToAccount="), app.indexOf("const downloadDesignFile="));
  const tryAt = saveFn.indexOf("try{"), savedAt = saveFn.indexOf("Design Saved"), catchAt = saveFn.indexOf("}catch");
  check("'Design Saved' is only said after the write succeeded", tryAt > 0 && savedAt > tryAt && savedAt < catchAt);
  check("a failed save is shown as NOT SAVED", /title:"NOT SAVED"/.test(saveFn));

  const auth = src("src/AuthSystem.jsx");
  const sd = auth.slice(auth.indexOf("async function saveDesign("), auth.indexOf("async function deleteDesign("));
  check("saveDesign no longer swallows its error", !/catch/.test(sd) && /await sbFetch/.test(sd));

  const hist = src("src/lib/history.js");
  check("local history stores a design record and reports failure", /makeDesignRecord/.test(hist) && /ok: false/.test(hist));
  const cf = src("src/CommunityFeatures.jsx");
  check("publishing a design stores a design record", /publishDesign[^]*?makeDesignRecord[^]*?recordToRow/.test(cf));
  const gal = src("src/panels/DesignGallery.jsx");
  check("gallery writes store an embedded design record", (gal.match(/embedRecord\(makeDesignRecord/g) || []).length === 2);
  const gm = src("validation/golden-master.mjs");
  check("the golden master and the design file share one comparison rule",
        /from "\.\.\/src\/lib\/fingerprint\.js"/.test(gm) && !/function sameValue/.test(gm));
}

console.log("\n" + "═".repeat(72));
console.log(`DESIGN FILE: ${pass} passed, ${fail} failed`);
console.log("═".repeat(72));
process.exit(fail ? 1 : 0);
