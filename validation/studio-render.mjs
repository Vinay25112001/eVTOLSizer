/* =====================================================================
   AIRCRAFT STUDIO RENDER GATE
   =====================================================================
   The tab-render gate's method applied to aircraft mode: the whole studio
   and every tab body are bundled with esbuild and rendered to static
   markup with react-dom/server, for every aircraft type, both jobs and
   both themes, and the markup is read for
     - a render that throws,
     - NaN, undefined, Infinity or [object Object] reaching the screen,
     - the eVTOL sizer leaking in (its title must not appear).
   Recharts draws nothing server-side (ResponsiveContainer has no size),
   so the figures are checked by aircraft-engine.mjs on their data.
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

console.log("AIRCRAFT STUDIO RENDER GATE");
console.log("=".repeat(72));

const dir = mkdtempSync(join(process.cwd(), "node_modules", ".studiorender-"));
const src = (p) => JSON.stringify(join(process.cwd(), p).replace(/\\/g, "/"));
const entry = join(dir, "entry.jsx");
writeFileSync(entry, [
  `export { default as AircraftStudio, STUDIO_GROUPS } from ${src("src/classes/aircraft/AircraftStudio.jsx")};`,
  `export * as E from ${src("src/classes/aircraft/engine.js")};`,
  `export { REFERENCE_AIRCRAFT } from ${src("src/classes/aircraft/reference-aircraft.js")};`,
  `export { applyTheme } from ${src("src/lib/theme.js")};`,
  `export { UnitSystemProvider } from ${src("src/lib/unit-system.jsx")};`,
  `export { flightEnvelope } from ${src("src/classes/aircraft/flight-envelope.js")};`,
].join("\n"));
const outfile = join(dir, "bundle.mjs");
let MOD;
try {
  await build({
    entryPoints: [entry], outfile, bundle: true, format: "esm", platform: "node", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts"],
  });
  /* The studio reads window for its address and theme. */
  globalThis.window = { location: { search: "", pathname: "/" }, history: { replaceState() {} },
                        matchMedia: () => ({ matches: true }) };
  MOD = await import(pathToFileURL(outfile).href);
} finally {
  /* the bundle is loaded; the files can go */
}

const BAD = /\bNaN\b|\bundefined\b|Infinity|\[object Object\]/;
const bad = (html) => { const m = html.match(new RegExp(`.{0,60}(${BAD.source}).{0,40}`)); return m ? m[0] : null; };

console.log("\n1. The whole studio");
for (const dark of [true, false]) {
  for (const type of MOD.E.TYPE_IDS) {
    globalThis.window.location.search = `?mode=aircraft&type=${type}${dark ? "" : "&theme=light"}`;
    let html = "", err = null;
    try { html = renderToStaticMarkup(React.createElement(MOD.AircraftStudio, { initialType: type })); } catch (e) { err = e.message; }
    check(`${type}, ${dark ? "dark" : "light"}: renders with a result and no bad values`,
          /* the status wording is sentence case; assert the meaning, not the casing */
          !err && /(converged|analysed)/i.test(html) && !bad(html) && !/eVTOL<\/span><span[^>]*> SIZER/.test(html),
          err ?? bad(html) ?? `${html.length} characters`);
  }
}

console.log("\n2. Every tab, every type, both jobs");
const tabs = MOD.STUDIO_GROUPS.flatMap((g) => g.tabs);
let rendered = 0;
const problems = [];
for (const type of MOD.E.TYPE_IDS) {
  const t = MOD.E.typeOf(type);
  const analysis = Object.fromEntries(Object.entries(t.analysisInputs).map(([k, v]) => [k, v.value]));
  for (const mode of ["size", "analyse"]) {
    const params = mode === "analyse" ? { ...t.defaults, ...analysis } : { ...t.defaults };
    const result = MOD.E.designAircraft({ type, mode, params });
    for (const [id, , Comp] of tabs) {
      const ctx = { type, mode, params, analysis, result, reference: MOD.REFERENCE_AIRCRAFT,
                    setType() {}, setParamsFor() {}, onOpen() {} };
      let html = "";
      try { html = renderToStaticMarkup(React.createElement(Comp, ctx)); rendered++; }
      catch (e) { problems.push(`${type}/${mode}/${id}: threw ${e.message}`); continue; }
      const b = bad(html);
      if (b) problems.push(`${type}/${mode}/${id}: ${b}`);
      if (html.length < 40) problems.push(`${type}/${mode}/${id}: empty`);
    }
  }
}
check(`${tabs.length} tabs × ${MOD.E.TYPE_IDS.length} types × 2 jobs render without errors or bad values`,
      problems.length === 0, problems.length ? problems.slice(0, 6).join(" | ") : `${rendered} renders`);

/* N-163 (CHG-054). The Structure tab's tiles convert their headline figure, but their sub-lines were free text: on the
   SI page V_A read in m/s over "V_S1 159 · V_B 216" in unitless knots, "V_C / V_D" stayed "261 / 327 kt" because one
   string cannot be converted, and the wing loading's "crosses over near 50" was in lbf/ft² without saying so. Each
   speed is checked against the envelope's own knots, rounded as the screen rounds them, then converted by the knot's
   definition (1852 m per hour). Since CHG-055 a converted figure is rounded as NIST SP 811 Sec. B.7.2 rounds it: its
   last digit is the largest power of ten within the original's last digit times the factor. A whole knot is 0.514 m/s,
   so the SI speeds are in tenths ("V_S1 64.3 m/s", not "64 m/s"), and 1 lbf/ft² is 47.9 N/m², so the crossover is in
   tens, with a separator because "50" is under 1,000 and its conversion passes it (2,390 N/m², not 2394). The rule is
   restated here, not taken from the converter it checks. */
console.log("\n3. The Structure tab's speeds and wing loading in the page's units");
const structure = tabs.find(([id]) => id === "structure")?.[2];
const unitProblems = [];
let tiles = 0;
for (const type of MOD.E.TYPE_IDS) {
  const params = { ...MOD.E.typeOf(type).defaults };
  const result = MOD.E.designAircraft({ type, mode: "size", params });
  const env = MOD.flightEnvelope(result);
  for (const sys of ["SI", "IMP"]) {
    globalThis.window.location.search = `?units=${sys}`;
    const html = renderToStaticMarkup(React.createElement(MOD.UnitSystemProvider, null,
      React.createElement(structure, { type, mode: "size", params, result, analysis: {}, reference: MOD.REFERENCE_AIRCRAFT })));
    const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    if (!/V_S1 /.test(text)) continue;                       // no envelope on this type
    tiles++;
    const kt = (v) => Math.round(v), si = (v) => ((Math.round(v) * 1852) / 3600).toFixed(1);
    const spd = (v) => (sys === "SI" ? `${si(v)} m/s` : `${kt(v)} kt`);
    const S = env?.speeds;
    const want = S ? [`V_S1 ${spd(S.vs1Kt)} · V_B ${spd(S.vbKt)}`, `V_D ${spd(S.vdKt)} ·`] : ["(the envelope did not compute)"];
    want.push(`crosses over near ${sys === "SI" ? `${(Math.round(50 * 4.4482216152605 / 0.09290304 / 10) * 10).toLocaleString("en-US")} N/m²` : "50 lbf/ft²"}`);
    /* N-170: the load factors are in g on both pages; the US page read "0.09 oz", the "g" taken for grams */
    if (S) want.push(`Manoeuvre limit ${env.manoeuvreN.toFixed(2)} g`, `Gust at V_C ${env.nGustMax.toFixed(2)} g`);
    for (const w of want) if (!text.includes(w)) unitProblems.push(`${type} ${sys}: lacks "${w}"`);
    if (sys === "SI" && / \d+ \/ \d+ kt\b/.test(text)) unitProblems.push(`${type} SI: a "V_C / V_D" pair still in knots`);
    if (/ oz\b/.test(text)) unitProblems.push(`${type} ${sys}: ounces on the Structure tab`);
  }
}
check("the Structure tab's speeds, wing loading and load factors are in the page's units, SI and imperial (N-163, N-170)",
      tiles > 0 && unitProblems.length === 0,
      unitProblems.length ? unitProblems.slice(0, 6).join(" | ")
        : `${tiles} renders with an envelope: each speed and the crossover converted, the load factors in g`);

rmSync(dir, { recursive: true, force: true });
console.log("");
console.log(fail ? `STUDIO RENDER GATE FAILED: ${fail} check(s)` : `STUDIO RENDER GATE PASSED (${pass} checks)`);
process.exit(fail ? 1 : 0);
