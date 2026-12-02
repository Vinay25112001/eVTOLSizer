/* =====================================================================
   GEOMETRY PREVIEW GATE — the preview draws the sized aircraft, to scale
   (audit F-G04, F-G12)
   =====================================================================
   The OpenVSP tab's Geometry Preview drew a fuselage from a five-station
   table of its own (1.650 m wide by 1.452 m deep at 38 % L, where the
   engine's body is 1.124 by 1.867: wider than deep where the model is
   deeper than wide) and printed those numbers as dimensions. Its aerofoil
   was 1.556 times taller than the chord scale and titled "NACA 15"; its
   planform was drawn at fixed pixels, so a new span changed only a label;
   and with no sizing result it drew a plausible aircraft from literals.

   DATA. bodySectionAt() reproduces each lofted station exactly, with the
   3-D mesh's own ring(), and its polygon's extents are the width and
   height it reports. The aerofoil equations reproduce tabulated values
   (Abbott & von Doenhoff 1959).

   THE DRAWING. The preview is rendered for every configuration the tool
   offers and measured: the drawn section, aerofoil and planform, divided
   by the drawing's own scale, must be the model's dimensions on BOTH axes.

   MUTANTS. The old ellipse, the 1.556 vertical exaggeration and the fixed-
   pixel planform are put back one at a time; each must fail.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { ring } from "../src/engine/mesh.js";
import { bodySectionAt, airfoilOutline, geometryPreviewModel, SECTION_POINTS } from "../src/panels/geometry-preview.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

/* THE APP'S CONFIGURATION SWITCH, as validation/evtol-build-lab.mjs replays it. */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
function appSwitch(key) {
  const q = DEFAULT_PARAMS, dflt = CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
  if (D && isFinite(D)) next.propDiam = D;
  if (dflt.vCruise_ms && isFinite(dflt.vCruise_ms)) next.vCruise = dflt.vCruise_ms;
  if (dflt.LD_target && isFinite(dflt.LD_target)) next.LD = dflt.LD_target;
  if (dflt.etaHov && isFinite(dflt.etaHov)) next.etaHov = dflt.etaHov;
  if (dflt.tipSpeed_ms && isFinite(dflt.tipSpeed_ms)) next.tipSpeed = dflt.tipSpeed_ms;
  const w = Number(next.fusDiam) || Number(q.fusDiam) || 1.65;
  if (dflt.fusFineness && isFinite(dflt.fusFineness)) next.fusLen = +(dflt.fusFineness * w).toFixed(2);
  if (dflt.ewf && isFinite(dflt.ewf)) next.ewf = dflt.ewf;
  next.fusHeight = dflt.fusHeightRatio && isFinite(dflt.fusHeightRatio) ? +(dflt.fusHeightRatio * w).toFixed(2) : undefined;
  if (dflt.wingLoadingNm2 && isFinite(dflt.wingLoadingNm2)) next.wingLoadingNm2 = dflt.wingLoadingNm2;
  next.twRatio = Math.max(1.30, CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}
const KEYS = Object.keys(CFG.CONFIGURATIONS);
const CASES = Object.fromEntries(KEYS.map((k) => {
  const p = k === "liftcruise" ? { ...DEFAULT_PARAMS } : appSwitch(k);
  const r = runSizing(engineInputs(p));
  return [k, { p, r, M: geometryPreviewModel(p, r) }];
}));

console.log("GEOMETRY PREVIEW GATE — the preview draws the sized aircraft, to scale\n");

/* ── 1. DATA ─────────────────────────────────────────────────────────── */
console.log("-- the section is the lofted body's --");
for (const k of KEYS) {
  const { M } = CASES[k];
  if (!M.ok) { check(false, `${k}: the preview model has a fuselage`, M.why); continue; }
  const S = M.body.stations;
  let worst = 0, worstExt = 0;
  for (const st of S) {
    const sec = bodySectionAt(M.body, st.t);
    const R = ring(0, 0, st.dz || 0, st.w / 2, st.h / 2, SECTION_POINTS, st.r || 0);
    for (let i = 0; i < R.length; i++) worst = Math.max(worst, Math.abs(sec.pts[i][0] - R[i][1]), Math.abs(sec.pts[i][1] - R[i][2]));
    worst = Math.max(worst, Math.abs(sec.w - st.w), Math.abs(sec.h - st.h));
  }
  for (let i = 0; i <= 40; i++) {
    const sec = bodySectionAt(M.body, i / 40);
    const ys = sec.pts.map((p) => p[0]), zs = sec.pts.map((p) => p[1]);
    worstExt = Math.max(worstExt, Math.abs(Math.max(...ys) - Math.min(...ys) - sec.w), Math.abs(Math.max(...zs) - Math.min(...zs) - sec.h));
  }
  check(worst < 1e-12 && worstExt < 1e-12,
    `${k}: at every lofted station the section IS the 3-D mesh's ring, and its extents are the width and height printed`,
    `${S.length} stations, worst vertex error ${worst.toExponential(1)} m; worst extent-vs-label error over 41 cuts ${worstExt.toExponential(1)} m`);
}
{
  const { M } = CASES.liftcruise;
  const sec = bodySectionAt(M.body, M.openAt);
  check(sec.h > sec.w,
    "lift+cruise: the cabin section opens deeper than wide, as the reference cabin is (cabin.js: 1.5 W x 1.9 H)",
    `t = ${M.openAt.toFixed(4)}: ${sec.w.toFixed(4)} m wide x ${sec.h.toFixed(4)} m deep (the old table drew 1.650 x 1.452)`);
}

console.log("\n-- the aerofoil equations reproduce tabulated values --");
const extremes = (o) => {
  const n = (o.pts.length - 1) / 2, up = o.pts.slice(0, n + 1).reverse(), lo = o.pts.slice(n);
  let t = 0, c = 0, xc = 0;
  for (let i = 0; i <= n; i++) {
    t = Math.max(t, up[i][1] - lo[i][1]);
    const m = (up[i][1] + lo[i][1]) / 2;
    if (Math.abs(m) > Math.abs(c)) { c = m; xc = (up[i][0] + lo[i][0]) / 2; }
  }
  return { t, c, xc };
};
{
  const a = extremes(airfoilOutline("NACA 0012", null, 400));
  check(near(a.t, 0.12, 2e-4) && a.c === 0, "NACA 0012: 12 % thick, no camber", `t ${a.t.toFixed(5)}`);
  const b = extremes(airfoilOutline("NACA 4415", null, 400));
  check(near(b.c, 0.04, 2e-4) && near(b.xc, 0.40, 0.01), "NACA 4415: 4 % camber at 40 % chord", `camber ${b.c.toFixed(5)} at ${b.xc.toFixed(3)}`);
  const c = extremes(airfoilOutline("NACA 23012", null, 400));
  check(c.c > 0.0182 && c.c < 0.0186 && near(c.xc, 0.15, 0.01), "NACA 23012: the 230 mean line peaks at 15 % chord, about 1.84 % high",
    `camber ${c.c.toFixed(5)} at ${c.xc.toFixed(3)}`);
  const d = extremes(airfoilOutline("NACA 65-415", null, 400));
  check(near(d.c / 0.4, 0.05515, 5e-5) && near(d.xc, 0.5, 0.01),
    "NACA 65-415: the a = 1.0 mean line peaks at mid-chord at 5.515 % per unit design CL (Abbott & von Doenhoff, App. II)",
    `camber ${d.c.toFixed(5)} = ${(d.c / 0.4).toFixed(5)} x 0.4 at ${d.xc.toFixed(3)}`);
  check(airfoilOutline("NACA 65-415", 0.15).exact === false && /not the 6-series ordinates/.test(airfoilOutline("NACA 65-415", 0.15).note)
        && airfoilOutline("NACA 4415", 0.15).exact === true,
    "a section whose ordinates the tool does not hold is labelled approximate; an analytic one is labelled exact", "");
}

/* ── 2. THE DRAWING, RENDERED ────────────────────────────────────────── */
const { build } = await import("esbuild");
const dir = mkdtempSync(join(ROOT, "node_modules", ".geometry-preview-"));
const CSP = join(ROOT, "src/panels/CrossSectionPreview.jsx").replace(/\\/g, "/");
const THEME = join(ROOT, "src/lib/theme.js").replace(/\\/g, "/");
writeFileSync(join(dir, "entry.jsx"), `import { renderToStaticMarkup } from "react-dom/server";
import { CrossSectionPreview } from "${CSP}";
import { SC } from "${THEME}";
export const render = (params, SR) => renderToStaticMarkup(<CrossSectionPreview params={params} SR={SR} SC={SC} />);`);
let nBuild = 0;
async function renderer(mutate) {
  const out = join(dir, `csp${nBuild++}.mjs`);
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: out, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "error", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    nodePaths: [join(ROOT, "node_modules")],
    plugins: mutate ? [{ name: "mutant", setup(b) {
      b.onLoad({ filter: /CrossSectionPreview\.jsx$/ }, () => {
        const src = readFileSync(CSP, "utf8").replace(/\r\n/g, "\n");
        const m = mutate(src);
        if (m === src) throw new Error("mutant did not apply");
        return { contents: m, loader: "jsx", resolveDir: dirname(CSP) };
      });
    } }] : [],
  });
  return (await import(pathToFileURL(out).href)).render;
}

const svgOf = (html, kind) => {
  const i = html.indexOf(`data-preview="${kind}"`);
  if (i < 0) return null;
  const s = html.lastIndexOf("<svg", i), e = html.indexOf("</svg>", i);
  return html.slice(s, e);
};
const attr = (svg, name) => Number((svg.match(new RegExp(`${name}="([^"]+)"`)) || [])[1]);
const partPts = (svg, part) => {
  const m = svg.match(new RegExp(`<path d="([^"]+)"[^>]*data-part="${part}"`));
  if (!m) return [];
  return [...m[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((q) => [Number(q[1]), Number(q[2])]);
};
const ext = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { dx: Math.max(...xs) - Math.min(...xs), dy: Math.max(...ys) - Math.min(...ys), x0: Math.min(...xs), y0: Math.min(...ys) };
};

/* One rendered preview, measured. Returns the worst misfits so a mutant
   run can be scored without printing. */
function measure(render, k) {
  const { p, r, M } = CASES[k];
  const html = render(p, r);
  const out = { k, html };
  const sec = svgOf(html, "section");
  const kF = attr(sec, "data-k"), w = attr(sec, "data-w"), h = attr(sec, "data-h");
  const e = ext(partPts(sec, "section"));
  out.secW = e.dx / kF; out.secH = e.dy / kF; out.modelW = w; out.modelH = h;
  /* the dimension above the section is its width, the one beside it its height */
  const label = (anchor, want) => {
    const t = [...sec.matchAll(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)" text-anchor="${anchor}"[^>]*>([\\s\\S]*?)</text>`, "g"))]
      .find(([, x, y]) => (anchor === "middle" ? +y < e.y0 : +x > e.x0 + e.dx));
    return t?.[3].replace(/<!-- -->/g, "") === `${+want.toFixed(2)}m` ? null : `${t?.[3].replace(/<!-- -->/g, "")} for ${want.toFixed(3)} m`;
  };
  out.labels = [label("middle", w), label("start", h)].filter(Boolean);
  const af = svgOf(html, "airfoil");
  if (af) {
    const ch = attr(af, "data-ch"), pts = partPts(af, "airfoil"), n = (pts.length - 1) / 2;
    const up = pts.slice(0, n + 1).reverse(), lo = pts.slice(n);
    let tpx = 0;
    for (let i = 0; i <= n; i++) tpx = Math.max(tpx, lo[i][1] - up[i][1]);
    out.afChord = ext(pts).dx / ch; out.afTc = tpx / ch; out.modelTc = M.airfoil.tc;
  }
  const pf = svgOf(html, "planform");
  if (pf) {
    const kp = attr(pf, "data-k"), e2 = ext(partPts(pf, "planform"));
    const pts = partPts(pf, "planform");
    const rootPx = Math.max(...pts.filter((q) => Math.abs(q[0] - 100) < 0.02).map((q) => q[1])) - Math.min(...pts.filter((q) => Math.abs(q[0] - 100) < 0.02).map((q) => q[1]));
    out.pfSpan = e2.dx / kp; out.pfRoot = rootPx / kp; out.modelSpan = M.wing.span; out.modelRoot = M.wing.rootChord;
  }
  return out;
}

function drawingChecks(render, tag, quiet) {
  const bad = [];
  for (const k of KEYS) {
    const m = measure(render, k), M = CASES[k].M;
    const okSec = near(m.secW, m.modelW, 5e-4) && near(m.secH, m.modelH, 5e-4);
    if (m.labels.length) bad.push(`${k} dimension ${m.labels.join(", ")}`);
    if (!quiet) check(!m.labels.length, `${tag}${k}: the width is printed above the section and the height beside it`, m.labels.join(", ") || "both");
    if (!okSec) bad.push(`${k} section ${m.secW.toFixed(4)} x ${m.secH.toFixed(4)} vs ${m.modelW.toFixed(4)} x ${m.modelH.toFixed(4)}`);
    if (!quiet) check(okSec && m.html.includes(`width ${+m.modelW.toFixed(2)}m`) && m.html.includes(`height ${+m.modelH.toFixed(2)}m`),
      `${tag}${k}: the drawn section, divided by the drawing's scale, IS the model's width and height, and those are the numbers printed`,
      `drawn ${m.secW.toFixed(4)} x ${m.secH.toFixed(4)} m; model ${m.modelW.toFixed(4)} x ${m.modelH.toFixed(4)} m`);
    if (M.wing) {
      const okAf = near(m.afChord, 1, 2e-3) && near(m.afTc / m.modelTc, 1, 0.01);
      if (!okAf) bad.push(`${k} aerofoil t/c drawn ${m.afTc?.toFixed(4)} vs ${m.modelTc}`);
      const okPf = near(m.pfSpan, m.modelSpan, 2e-3) && near(m.pfRoot, m.modelRoot, 2e-3);
      if (!okPf) bad.push(`${k} planform ${m.pfSpan?.toFixed(3)} / ${m.pfRoot?.toFixed(3)} vs ${m.modelSpan.toFixed(3)} / ${m.modelRoot.toFixed(3)}`);
      if (!quiet) {
        check(okAf && m.html.includes(`WING AEROFOIL — ${M.airfoilName}`),
          `${tag}${k}: the aerofoil is titled by the selected section and drawn at its t/c on one scale`,
          `${M.airfoilName}: drawn t/c ${m.afTc.toFixed(4)} vs ${m.modelTc.toFixed(4)} (old drawing: x 1.556)`);
        check(okPf, `${tag}${k}: the planform's drawn span and root chord, divided by its scale, are the wing's`,
          `span ${m.pfSpan.toFixed(3)} vs ${m.modelSpan.toFixed(3)} m, root ${m.pfRoot.toFixed(3)} vs ${m.modelRoot.toFixed(3)} m`);
      }
    } else if (!quiet) {
      check(!svgOf(m.html, "planform") && !svgOf(m.html, "airfoil") && m.html.includes("This configuration has no wing."),
        `${tag}${k}: a wingless layout draws no wing and says so`, "");
    }
  }
  return bad;
}

console.log("\n-- the rendered preview, every configuration --");
const render = await renderer(null);
drawingChecks(render, "", false);
{
  const html = render(DEFAULT_PARAMS, null);
  check(html.includes('data-preview="empty"') && !/1\.94|12\.67|9\.57|0\.87/.test(html),
    "with no sizing result the preview draws nothing and says why, with no fallback aircraft", html.replace(/<[^>]+>/g, "").slice(0, 120));
  const src = readFileSync(CSP, "utf8") + readFileSync(join(ROOT, "src/panels/geometry-preview.js"), "utf8");
  check(!/\|\|\s*\d+(\.\d+)?\b/.test(src.replace(/\|\|\s*0\b/g, "")),
    "neither file falls back to a literal dimension (`|| 1.94` and the like)", "");
}

/* ── 3. MUTANTS ──────────────────────────────────────────────────────── */
console.log("\n-- mutants: each defect put back must fail --");
const MUTANTS = [
  ["the old table's ellipse (fusDiam x 0.88 fusDiam) drawn under the model's labels",
    (s) => s.replace("const cs = bodySectionAt(M.body, t);",
      "const cs0 = bodySectionAt(M.body, t), fD0 = Number(params.fusDiam); const cs = { ...cs0, pts: cs0.pts.map((_, i, a) => [fD0 / 2 * Math.cos(2 * Math.PI * i / a.length), cs0.dz + 0.44 * fD0 * Math.sin(2 * Math.PI * i / a.length)]) };"),
    /section/],
  ["the section's width printed beside it and its height above (N-88)",
    (s) => s.replace("{uc.len(cs.w)}{uc.lenU}\n          </text>", "{uc.len(cs.h)}{uc.lenU}\n          </text>")
      .replace("{uc.len(cs.h)}{uc.lenU}\n          </text>\n          <line", "{uc.len(cs.w)}{uc.lenU}\n          </text>\n          <line"), /dimension/],
  ["the aerofoil drawn 1.556 times taller than its chord scale",
    (s) => s.replace("[PADX + x * CH, y0 - y * CH]", "[PADX + x * CH, y0 - y * CH * 1.556]"), /aerofoil/],
  ["the planform drawn at fixed pixels (180 px span, 34 px root)",
    (s) => s.replace("const X = (y) => 100 + y * k, Y = (x) => 8 + x * k;", "const X = (y) => 100 + y * (90 / half), Y = (x) => 8 + x * (34 / w.rootChord);"), /planform/],
];
for (const [label, mutate, want] of MUTANTS) {
  const bad = drawingChecks(await renderer(mutate), "", true);
  check(bad.some((b) => want.test(b)), `mutant fails: ${label}`, bad.find((b) => want.test(b)) || "NOT CAUGHT");
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("GEOMETRY PREVIEW GATE FAILED"); process.exit(1); }
console.log("GEOMETRY PREVIEW GATE PASSED");
