#!/usr/bin/env node
/* =====================================================================
   THE WIND TUNNEL'S GUIDE GATE (CHG-118)
   =====================================================================
   The Wind tunnel tab's first-visit tour (src/lib/wind-tunnel-guide.js,
   src/panels/WindTunnelGuide.jsx, the "?" button in
   src/panels/WindTunnelPanel.jsx). What it proves:

   1. THE STEPS. Seven, each lighting one part named by a data attribute,
      each with a title and a short text; no two light the same part; the
      last lights the "?" button that opens the tour again.
   2. ON THE PAGE. The tab is rendered as App renders it, at every layout:
      every part a step lights is on the page exactly once, the "?" button
      is in the toolbar and says what it opens, and the tour itself is not
      in the page's first markup (the browser opens it, after a delay, on
      the first visit only).
   3. WHERE IT GOES. For windows from a phone's to a desktop's and parts
      from a button to a panel taller than the window: the card is always
      wholly inside the window, the lit box is inside it and round the part,
      the card sits under the part when it fits there, over it when it fits
      there, and on the part's lower edge only when neither does; a part
      out of view is scrolled to where it and the card both show. The part
      is seen only inside the app's scrolling area, under its header and tab
      bars: the lit box never lights those bars, goes round the part as it
      is seen there, and a part that fits in that area is shown whole there
      (one taller than it, from its top).
   4. REMEMBERED. Seen once, the tour does not open by itself again in that
      browser; a browser that keeps nothing (or throws) shows it again and
      breaks nothing.
   5. HOW THE CARD BEHAVES, read in the source (no browser here; the
      change's Edge probe drives the real thing). It follows the W3C's
      WAI-ARIA Authoring Practices "Dialog (Modal) Pattern": role="dialog"
      with aria-modal="true" named by its visible title; focus moves to the
      Next button at each step, once the card is shown (a hidden card takes
      no focus); the part is measured against the box it is seen in, not the
      window; Tab and Shift+Tab go round the card's own
      buttons; Escape ends it; when it ends, focus goes back to the "?"
      button; the app under it is inert while it is open, and no key pressed
      in it reaches the app's own (whose bare arrow keys change tab).
   6. NOTHING FROM THE DESIGN. The guide's files read nothing from the
      sizing and write nothing to the design.
   MUTANTS. Seventeen defects, each put back in a copy of the source, must each
   fail the gate.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { hiddenTabs, TAB } from "../src/lib/tabvisibility.js";
import { makeUnits } from "../src/lib/display-units.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const LIB = "src/lib/wind-tunnel-guide.js", GUIDE = "src/panels/WindTunnelGuide.jsx", PANEL = "src/panels/WindTunnelPanel.jsx";
const uncomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");

/* ── 1. the steps ─────────────────────────────────────────────────────── */
const SELECTOR = /^\[(data-[a-z-]+)="([a-z-]+)"\]$/;
function stepChecks(G) {
  const bad = [], S = G.GUIDE_STEPS ?? [];
  const words = (t) => t.trim().split(/\s+/).length;
  if (!(S.length === 7)) bad.push(`steps: ${S.length}, not 7`);
  for (const s of S) {
    if (!SELECTOR.test(s.target ?? "")) bad.push(`steps: "${s.target}" is not one data attribute`);
    if (!(s.title?.length >= 4 && s.title.length <= 40)) bad.push(`steps: title "${s.title}"`);
    if (!(s.text && words(s.text) >= 6 && words(s.text) <= 70)) bad.push(`steps: text of "${s.title}" is ${s.text ? words(s.text) : 0} words`);
  }
  if (new Set(S.map((s) => s.target)).size !== S.length) bad.push("steps: two light the same part");
  if (new Set(S.map((s) => s.title)).size !== S.length) bad.push("steps: two share a title");
  if (S.at(-1)?.target !== '[data-wt="guide"]') bad.push("steps: the last does not light the ? button");
  if (!(G.GUIDE_DELAY_MS >= 300 && G.GUIDE_DELAY_MS <= 2000)) bad.push(`steps: delay ${G.GUIDE_DELAY_MS} ms`);
  if (!(typeof G.GUIDE_KEY === "string" && /^evtol-/.test(G.GUIDE_KEY))) bad.push(`steps: key ${G.GUIDE_KEY}`);
  return bad;
}

/* ── 2. on the page ───────────────────────────────────────────────────── */
const { build } = await import("esbuild");
const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const dir = mkdtempSync(join(ROOT, "node_modules", ".wt-guide-"));
const at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { WindTunnelTab } from ${at("src/tabs/WindTunnelTab.jsx")};\nexport * as G from ${at(LIB)};\n`);
let nBuild = 0;
/* the tab and the guide's module, built from the source or from a copy with one file changed */
async function built(mutant) {
  const out = join(dir, `o${nBuild++}.mjs`);
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: out, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "error", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    nodePaths: [join(ROOT, "node_modules")],
    plugins: mutant ? [{ name: "mutant", setup(b) {
      const file = join(ROOT, mutant.file).replace(/\\/g, "/");
      const leaf = mutant.file.split("/").pop().replace(/\./g, "\\.");
      b.onLoad({ filter: new RegExp(`${leaf}$`) }, (args) => {
        if (args.path.replace(/\\/g, "/") !== file) return undefined;
        const src = read(mutant.file), m = mutant.edit(src);
        if (m === src) throw new Error(`mutant did not apply: ${mutant.label}`);
        return { contents: m, loader: mutant.file.endsWith(".jsx") ? "jsx" : "js", resolveDir: dirname(file) };
      });
    } }] : [],
  });
  return import(pathToFileURL(out).href);
}
/* every layout, as App would size it */
const DESIGNS = Object.keys(CFG.CONFIGURATIONS).map((key) => {
  const d = CFG.CONFIG_DEFAULTS[key];
  const p0 = { ...DEFAULT_PARAMS, configType: key, powertrain: "battery", nPropHover: d.nRotors,
    ...(d.vCruise_ms ? { vCruise: d.vCruise_ms } : {}), ...(d.tipSpeed_ms ? { tipSpeed: d.tipSpeed_ms } : {}),
    ...(d.LD_target ? { LD: d.LD_target } : {}), ...(d.etaHov ? { etaHov: d.etaHov } : {}),
    ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  const params = { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam ?? p0.propDiam };
  return { key, params, SR: runSizing(engineInputs(params, null)), shown: !hiddenTabs(CFG.capabilitiesFor(key, d.nRotors)).has(TAB.WIND_TUNNEL) };
});
const count = (html, a, v) => html.split(`${a}="${v}"`).length - 1;
function pageChecks(mod, quiet) {
  const bad = [], seenFe = [];
  for (const d of DESIGNS.filter((x) => x.shown)) {
    const html = renderToStaticMarkup(React.createElement(mod.WindTunnelTab, { SR: d.SR, params: d.params, U: makeUnits(false), tab: TAB.WIND_TUNNEL }));
    for (const s of mod.G.GUIDE_STEPS) {
      const m = SELECTOR.exec(s.target);
      if (!m) continue;
      const n = count(html, m[1], m[2]);
      if (m[1] === "data-fe" && n === 0) { seenFe.push(`${d.key}: no 3D panel`); continue; }   // left out of the tour there
      if (n !== 1) bad.push(`page ${d.key}: "${s.title}" lights ${s.target}, on the page ${n} times`);
    }
    const tool = /data-wt="toolbar"[\s\S]*?<\/button><\/div><\/div>/.exec(html)?.[0] ?? "";
    if (!/<button type="button" aria-label="Show the guide" title="Guide" aria-haspopup="dialog" style="[^"]*" data-wt="guide">\?<\/button>/.test(tool))
      bad.push(`page ${d.key}: the ? button is not in the toolbar as a closed "Show the guide" button`);
    if (/data-wt-guide|role="dialog"/.test(html)) bad.push(`page ${d.key}: the tour is in the page's first markup`);
    if (!quiet && d === DESIGNS.find((x) => x.shown)) console.log(`          (${d.key}: ${html.length.toLocaleString("en-US")} characters of markup)`);
  }
  return { bad, seenFe };
}

/* ── 3. where it goes ─────────────────────────────────────────────────── */
const WINDOWS = [[1440, 1000], [1280, 720], [1024, 768], [820, 700], [390, 740], [320, 560]];
function placeChecks(G) {
  const bad = [], E = G.GUIDE_EDGE, P = G.GUIDE_PAD, GAP = G.GUIDE_GAP;
  let tried = 0, sides = { below: 0, above: 0, over: 0 };
  for (const [W, H] of WINDOWS) {
    const view = { w: W, h: H };
    for (const ch of [150, 230, 320]) {
      const card = { w: Math.min(340, W - 16), h: ch };
      if (card.h + 2 * E > H) continue;
      const parts = [
        ["a button at the top", 20, 12, 40, 30], ["a button at the foot", W - 60, H - 40, 40, 30],
        ["a strip in the middle", 10, H / 2 - 20, W - 20, 40], ["a panel taller than the window", 0, 60, W, H * 1.6],
        ["a row wider than the window", -100, 200, W + 200, 60], ["a block filling the top half", 10, 10, W - 20, H / 2],
        ["a part below the window", 30, H + 400, 300, 120], ["a part above the window", 30, -900, 300, 160],
      ];
      for (const [name, x, y, w, h] of parts) {
        tried++;
        let r = { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
        const d = G.guideScroll(r, card, view);
        const wholly = r.top >= E && r.bottom <= H - E;
        if (wholly && d !== 0) bad.push(`place ${W}×${H} ${name}: scrolled ${d} px though wholly in view`);
        if (d) r = { ...r, top: r.top - d, bottom: r.bottom - d };
        if (!wholly) {
          const fits = h + GAP + card.h + 2 * E <= H;
          if (fits && !(r.top >= E - 0.5 && r.bottom + GAP + card.h <= H - E + 0.5)) bad.push(`place ${W}×${H} ${name}: scrolled to ${r.top.toFixed(0)}, the part and the card do not both show`);
          if (!fits && Math.abs(r.top - E) > 0.5) bad.push(`place ${W}×${H} ${name}: a part too tall for the window is not brought to its top`);
        }
        const p = G.guidePlace(r, card, view), c = p.card, o = p.hole;
        sides[p.side] = (sides[p.side] ?? 0) + 1;
        if (!(c.left >= E && c.top >= E && c.left + card.w <= W - E && c.top + card.h <= H - E)) bad.push(`place ${W}×${H} ${name}: the card at ${c.left.toFixed(0)},${c.top.toFixed(0)} leaves the window`);
        if (!(o.left >= 2 && o.top >= 2 && o.left + o.width <= W - 2 + 1e-9 && o.top + o.height <= H - 2 + 1e-9)) bad.push(`place ${W}×${H} ${name}: the lit box leaves the window`);
        const vis = { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, W), b: Math.min(r.bottom, H) };
        if (vis.r > vis.l && vis.b > vis.t && !(o.left <= Math.max(2, vis.l - P) + 1e-9 && o.top <= Math.max(2, vis.t - P) + 1e-9
            && o.left + o.width >= Math.min(W - 2, vis.r + P) - 1e-9 && o.top + o.height >= Math.min(H - 2, vis.b + P) - 1e-9))
          bad.push(`place ${W}×${H} ${name}: the lit box does not go round the part`);
        const below = r.bottom + GAP + card.h <= H - E, above = r.top - GAP - card.h >= E;
        const want = below ? "below" : above ? "above" : "over";
        if (p.side !== want) bad.push(`place ${W}×${H} ${name}: the card is ${p.side}, not ${want}`);
        if (p.side === "below" && c.top < r.bottom + GAP - 0.5) bad.push(`place ${W}×${H} ${name}: the card under the part covers it`);
        if (p.side === "above" && c.top + card.h > r.top - GAP + 0.5) bad.push(`place ${W}×${H} ${name}: the card over the part covers it`);
      }
    }
  }
  /* A part seen only in a scrolling area smaller than the window: under the app's header and tab bars, beside its
     side bar (desktop and narrow windows), or under the bars alone (a phone's). */
  const AREAS = [[1440, 1000, { left: 300, top: 120, right: 1440, bottom: 940 }], [820, 700, { left: 305, top: 250, right: 820, bottom: 640 }],
    [390, 740, { left: 0, top: 210, right: 390, bottom: 740 }]];
  let inArea = 0;
  for (const [W, H, a] of AREAS) {
    const view = { w: W, h: H }, card = { w: Math.min(340, W - 16), h: 220 }, aw = a.right - a.left, ah = a.bottom - a.top;
    const parts = [["a button", a.left + 20, 40, 30], ["a strip", a.left + 10, aw - 20, 60], ["a panel", a.left + 10, aw - 20, ah * 0.7],
      ["a panel taller than the scrolling area", a.left + 10, aw - 20, ah * 1.8], ["a row wider than the scrolling area", a.left - 80, aw + 160, 50]];
    for (const [name, x, w, h] of parts) for (const y of [a.top - 1500, a.top - 40, a.top + 30, a.bottom - 20, a.bottom + 600]) {
      inArea++;
      const at = `place ${W}×${H}, area ${a.top}-${a.bottom}: ${name} at ${y}`;
      let r = { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
      const d = G.guideScroll(r, card, view, a);
      if (d) r = { ...r, top: r.top - d, bottom: r.bottom - d };
      if (h + 2 * E <= ah) { if (!(r.top >= a.top - 0.5 && r.bottom <= a.bottom + 0.5)) bad.push(`${at}: scrolled to ${r.top.toFixed(0)}, not wholly in the area though it fits there`); }
      else if (Math.abs(r.top - (a.top + E)) > 0.5) bad.push(`${at}: taller than the area, not brought to its top (at ${r.top.toFixed(0)})`);
      const p = G.guidePlace(r, card, view, a), o = p.hole, c = p.card;
      if (!(o.left >= a.left - 1e-9 && o.top >= a.top - 1e-9 && o.left + o.width <= a.right + 1e-9 && o.top + o.height <= a.bottom + 1e-9)) bad.push(`${at}: the lit box spills onto the bars outside the scrolling area`);
      const vis = { l: Math.max(r.left, a.left, 2), t: Math.max(r.top, a.top, 2), r: Math.min(r.right, a.right, W - 2), b: Math.min(r.bottom, a.bottom, H - 2) };
      if (!(vis.r > vis.l && vis.b > vis.t)) bad.push(`${at}: the part is not seen`);
      else if (!(o.left <= vis.l + 1e-9 && o.top <= vis.t + 1e-9 && o.left + o.width >= vis.r - 1e-9 && o.top + o.height >= vis.b - 1e-9)) bad.push(`${at}: the lit box does not go round the part as it is seen`);
      if (!(c.left >= E && c.top >= E && c.left + card.w <= W - E && c.top + card.h <= H - E)) bad.push(`${at}: the card leaves the window`);
      if (p.side !== "over" && !(c.top >= vis.b + GAP - 0.5 || c.top + card.h <= vis.t - GAP + 0.5)) bad.push(`${at}: the card covers the part`);
    }
  }
  /* a window shorter than the card: its top-left corner stays in, and its text scrolls */
  const tiny = G.guidePlace({ left: 10, top: 20, right: 60, bottom: 50 }, { w: 304, h: 230 }, { w: 320, h: 200 });
  if (!(tiny.card.top === E && tiny.card.left === E)) bad.push(`place 320×200: a card taller than the window is at ${tiny.card.left},${tiny.card.top}, not its top-left corner in`);
  return { bad, tried, sides, inArea };
}

/* ── 4. remembered ────────────────────────────────────────────────────── */
function storeChecks(G) {
  const bad = [], mem = {};
  const store = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  if (G.guideSeen(store) !== false) bad.push("store: a new browser has seen it");
  G.markGuideSeen(store);
  if (G.guideSeen(store) !== true) bad.push("store: seen once, it would open again");
  if (Object.keys(mem).join() !== G.GUIDE_KEY) bad.push(`store: kept under ${Object.keys(mem).join()}`);
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  try { if (G.guideSeen(broken) !== false || G.guideSeen(null) !== false) bad.push("store: a browser that keeps nothing would never see it"); G.markGuideSeen(broken); G.markGuideSeen(null); }
  catch (e) { bad.push(`store: a browser that keeps nothing breaks it (${e.message})`); }
  return bad;
}

/* ── 5. how the card behaves, in the source ───────────────────────────── */
function sourceChecks(guideSrc, panelSrc) {
  const bad = [], g = uncomment(guideSrc), p = uncomment(panelSrc);
  const need = (ok, label) => { if (!ok) bad.push(`source: ${label}`); };
  need(/return createPortal\(\s*<div ref=\{dialog\} role="dialog" aria-modal="true" aria-labelledby="wt-guide-title" aria-describedby="wt-guide-text" tabIndex=\{-1\}/.test(g)
    && /<\/div>,\s*document\.body\);/.test(g), "the card is a modal dialog drawn on the page's body");
  need(/<h3 id="wt-guide-title"[^>]*>\{step\.title\}<\/h3>/.test(g) && /<p id="wt-guide-text"[^>]*>\{step\.text\}<\/p>/.test(g), "the dialog is named by its visible title and described by its text");
  need(/root\?\.setAttribute\("inert", ""\);\s*return \(\) => root\?\.removeAttribute\("inert"\);/.test(g), "the app under the card is inert while it is open");
  need(/markGuideSeen\(\);\s*appRoot\(\)\?\.removeAttribute\("inert"\);\s*onClose\(\);/.test(g), "ending it remembers it and frees the app before focus goes back");
  need(/const key = \(e\) => \{\s*e\.stopPropagation\(\);/.test(g) && /d\.addEventListener\("keydown", key\);/.test(g) && /return \(\) => d\.removeEventListener\("keydown", key\);/.test(g),
    "every key pressed in the card stops there (a native listener on the card's layer)");
  need(/if \(e\.key === "Escape"\) \{ e\.preventDefault\(\); finish\(\); \}/.test(g), "Escape ends it");
  need(/e\.key === "ArrowRight"\) \{ e\.preventDefault\(\); setI\(\(k\) => Math\.min\(steps\.length - 1, k \+ 1\)\); \}/.test(g)
    && /e\.key === "ArrowLeft"\) \{ e\.preventDefault\(\); setI\(\(k\) => Math\.max\(0, k - 1\)\); \}/.test(g), "the arrow keys step through it and stop at its ends");
  need(/const f = \[\.\.\.d\.querySelectorAll\("button:not\(\[disabled\]\)"\)\];/.test(g)
    && /f\[e\.shiftKey \? \(k <= 0 \? f\.length - 1 : k - 1\) : \(k < 0 \|\| k === f\.length - 1 \? 0 : k \+ 1\)\]\.focus\(\);/.test(g), "Tab and Shift+Tab go round the card's own buttons");
  need(/useLayoutEffect\(\(\) => \{ place\(true\); \}, \[i\]\);/.test(g) && /const shown = at !== null;/.test(g)
    && /useLayoutEffect\(\(\) => \{ if \(shown\) next\.current\?\.focus\(\{ preventScroll: true \}\); \}, \[i, shown\]\);/.test(g),
    "each step scrolls its part into view, and focus goes to Next once the card is shown (a hidden card takes no focus)");
  need(/guideScroll\(el\.getBoundingClientRect\(\), size, view, clipOf\(el\)\)/.test(g) && /guidePlace\(el\.getBoundingClientRect\(\), size, view, clipOf\(el\)\)/.test(g)
    && /if \(\(s\.overflowX === "visible" && s\.overflowY === "visible"\)/.test(g), "the part is measured against the box it is seen in (the boxes above it that cut it), not the window");
  need(/onMouseDown=\{\(e\) => \{ if \(e\.target === e\.currentTarget\) e\.preventDefault\(\); \}\}/.test(g), "a click on the dimmed page leaves focus in the card");
  need(/const move = calm\(\) \? "none" :/.test(g) && /prefers-reduced-motion: reduce/.test(g) && /dataset\.motion === "calm"/.test(g), "the lit box does not glide for a reader who asked for less motion");
  need(/GUIDE_STEPS\.filter\(\(s\) => document\.querySelector\(s\.target\)\)/.test(g), "a part not on the page is left out of the tour");
  need(/useEffect\(\(\) => \{\s*if \(guideSeen\(\)\) return undefined;\s*const t = setTimeout\(\(\) => setGuide\(true\), GUIDE_DELAY_MS\);\s*return \(\) => clearTimeout\(t\);\s*\}, \[\]\);/.test(p)
    && /const \[guide, setGuide\] = useState\(false\);/.test(p), "the tab opens it by itself, after the delay, only in a browser that has not seen it");
  need(/onClick=\{\(\) => setGuide\(true\)\}/.test(p) && /\{guide && <WindTunnelGuide onClose=\{\(\) => \{ setGuide\(false\); guideButton\.current\?\.focus\(\); \}\} \/>\}/.test(p),
    "the ? button opens it, and focus goes back to the ? button when it ends");
  return bad;
}

/* ── 6. nothing from the design ────────────────────────────────────────── */
function pureChecks(libSrc, guideSrc) {
  const all = uncomment(guideSrc) + uncomment(libSrc);
  return /\b(runSizing|onParamChange|setParams)\b|\bparams\.|from "[^"]*engine[^"]*"/.test(all) ? ["pure: the guide reads the sizing or writes the design"] : [];
}

/* ── run ──────────────────────────────────────────────────────────────── */
const mod = await built(null);
const stepsBad = stepChecks(mod.G);
check(stepsBad.length === 0, "the steps: seven, each one part by one data attribute, a title and a short text, the last the ? button", stepsBad.join("; ") || mod.G.GUIDE_STEPS.map((s) => s.title).join(" · "));
const page = pageChecks(mod, false);
const shownKeys = DESIGNS.filter((d) => d.shown).map((d) => d.key);
check(shownKeys.length >= 4 && page.bad.length === 0, `on the page, at every layout the tab is shown at (${shownKeys.join(", ")}): each lit part once, the ? button in the toolbar, the tour not in the first markup`,
  page.bad.slice(0, 4).join("; ") || (page.seenFe.length ? `the 3D step is left out where the panel is not drawn: ${page.seenFe.join(", ")}` : "the 3D panel is drawn at every layout"));
const place = placeChecks(mod.G);
check(place.bad.length === 0 && place.tried > 100 && place.inArea >= 75 && place.sides.below > 0 && place.sides.above > 0 && place.sides.over > 0,
  `where it goes: ${place.tried} parts in ${WINDOWS.length} windows and ${place.inArea} in a scrolling area under the app's bars, the card always wholly inside, the lit box round the part as it is seen and never on the bars, under it, over it or on its edge as room allows`,
  place.bad.slice(0, 4).join("; ") || `under ${place.sides.below}, over ${place.sides.above}, on the edge ${place.sides.over}`);
const storeBad = storeChecks(mod.G);
check(storeBad.length === 0, "remembered: seen once it does not open by itself again; a browser that keeps nothing shows it again and breaks nothing", storeBad.join("; "));
const srcBad = sourceChecks(read(GUIDE), read(PANEL));
check(srcBad.length === 0, "how the card behaves (W3C APG modal dialog): named, modal, inert page, keys kept, Tab round its buttons, Escape, focus to Next and back to ?", srcBad.join("; "));
const pureBad = pureChecks(read(LIB), read(GUIDE));
check(pureBad.length === 0, "the guide reads nothing from the sizing and changes nothing in the design", pureBad.join("; "));

console.log("\n-- mutants: each defect put back must fail --");
const MUTANTS = [
  { label: "a step lights a part the tab does not have", file: LIB, edit: (s) => s.replace(`target: '[data-wt="banner"]'`, `target: '[data-wt="badges"]'`), want: /^page/ },
  { label: "the tour's layer put in the page's first markup", file: PANEL, edit: (s) => s.replace("{guide && <WindTunnelGuide", "{<div data-wt-guide=\"tour\" />}{guide && <WindTunnelGuide"), want: /^page/ },
  { label: "the tour open before the first visit's delay", file: PANEL, edit: (s) => s.replace("const [guide, setGuide] = useState(false);", "const [guide, setGuide] = useState(true);"), want: /^source/ },
  { label: "the card put under the part even when it does not fit there", file: LIB, edit: (s) => s.replace("if (below + card.h <= view.h - GUIDE_EDGE) {", "if (true) {"), want: /^place/ },
  { label: "the card not kept inside the window", file: LIB, edit: (s) => s.replace("  y = Math.max(GUIDE_EDGE, Math.min(view.h - card.h - GUIDE_EDGE, y));\n", ""), want: /^place/ },
  { label: "a part out of view not scrolled to", file: LIB, edit: (s) => s.replace("  return r.top - top;\n}", "  return 0;\n}"), want: /^place/ },
  { label: "seen once, but not remembered", file: LIB, edit: (s) => s.replace('store?.setItem(GUIDE_KEY, "seen");', 'store?.setItem(GUIDE_KEY, "yes");'), want: /^store/ },
  { label: "keys pressed in the card reach the app's own", file: GUIDE, edit: (s) => s.replace("      e.stopPropagation();\n", ""), want: /^source/ },
  { label: "the app under the card left usable", file: GUIDE, edit: (s) => s.replace('    root?.setAttribute("inert", "");\n', ""), want: /^source/ },
  { label: "the tour opens by itself in a browser that has seen it", file: PANEL, edit: (s) => s.replace("    if (guideSeen()) return undefined;\n", "    if (!guideSeen()) return undefined;\n"), want: /^source/ },
  { label: "the last step, the ? button, dropped", file: LIB, edit: (s) => s.replace(/  \{ target: '\[data-wt="guide"\]'[\s\S]*?" \},\n/, ""), want: /^steps/ },
  { label: "the ? button without its name", file: PANEL, edit: (s) => s.replace(' aria-label="Show the guide"', ""), want: /^page/ },
  { label: "the lit box not cut to the scrolling area the part is seen in", file: LIB, edit: (s) => s.replace(/(GUIDE_RIM|view\.[wh] - GUIDE_RIM), c\.(left|right|top|bottom), /g, "$1, "), want: /^place/ },
  { label: "a part scrolled to the middle of the window, not of its scrolling area", file: LIB, edit: (s) => s.replace("const lo = Math.max(0, clip.top), hi = Math.min(view.h, clip.bottom);", "const lo = 0, hi = view.h;"), want: /^place/ },
  { label: "the tour measures the part against the window only", file: GUIDE, edit: (s) => s.replace(/, clipOf\(el\)\)/g, ")"), want: /^source/ },
  { label: "focus put on Next before the card is shown", file: GUIDE, edit: (s) => s.replace("}, [i, shown]);", "}, [i]);"), want: /^source/ },
  { label: "the guide reads the sizing", file: LIB, edit: (s) => s.replace("export const GUIDE_KEY", 'import { runSizing } from "../engine.js";\nexport const GUIDE_KEY'), want: /^pure/ },
];
/* A mutant that opens the tour on the server makes React warn about its layout effect there: expected, and kept out of the log. */
const warn = console.error;
for (const m of MUTANTS) {
  console.error = () => {};
  const bad = [], src = (f) => (f === m.file ? m.edit(read(f)) : read(f));
  const run = (name, f) => { try { bad.push(...f()); } catch (e) { bad.push(`${name}: crashed (${e.message})`); } };
  let mm = null;
  try { mm = await built(m); } catch (e) { bad.push(`build: ${e.message}`); }
  if (mm) {
    run("steps", () => stepChecks(mm.G)); run("page", () => pageChecks(mm, true).bad);
    run("place", () => placeChecks(mm.G).bad); run("store", () => storeChecks(mm.G));
  }
  run("source", () => sourceChecks(src(GUIDE), src(PANEL)));
  run("pure", () => pureChecks(src(LIB), src(GUIDE)));
  console.error = warn;
  check(bad.some((b) => m.want.test(b)), `mutant fails: ${m.label}`, bad.find((b) => m.want.test(b)) || `NOT CAUGHT${bad.length ? ` (${bad[0]})` : ""}`);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("WIND TUNNEL GUIDE GATE FAILED"); process.exit(1); }
console.log("WIND TUNNEL GUIDE GATE PASSED");
