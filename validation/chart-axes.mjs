/* =====================================================================
   CHART AXES GATE (audit F-G07 and N-44, CHG-022)
   =====================================================================
   A Recharts XAxis without type="number" is a CATEGORY axis: each data
   row gets an equally spaced slot, and a ReferenceLine at an x that is not
   exactly one of the rows' values is dropped without a word. Before
   CHG-022:

   - the V-n envelope (PerformanceTab) drew none of its Vs, Va, Vc and Vd
     lines: vnData samples 60 speeds and none is exactly one of them;
   - the Monte Carlo charts (MonteCarloTab) drew none of their mean, P95,
     nominal-MTOW or 5 % / 25 % static-margin lines (the means were passed
     as toFixed STRINGS, which no category ever equals);
   - the Monte Carlo CDF, whose x values are the sorted samples, put them
     in equal slots, so it drew a straight diagonal whatever the
     distribution (N-44);
   - the MTOW histogram drew the same counts twice, as bars on one axis
     and as a "% of runs" line on a second;
   - the MTOW, hover power and battery mass axes printed kg and kW tick
     values under a label in the display unit;
   - the static margin bars were graded against the literals 5 % and 25 %,
     the band the Stability tab retired for the engine's criterion;
   - the "Key insight" box called P95 / mean "P50 to P95" and printed the
     P95 MTOW as "P90";
   - on a design with no wing the engine's static margin is null, and
     null * 100 = 0 was collected as a sample: a multicopter run reported a
     static margin of 0 %, P5 to P95; its V-n chart marked a stall and a
     manoeuvre speed of 0;
   - the summary table printed kg and kW under the display unit's name, and
     the Overview tab's uncertainty bands printed kg and kW in either system;
   - a run whose every sample failed drew nothing and said nothing.

   This gate renders the tabs (react-dom/server, the real Recharts) and
   reads the SVG back. The x mapping of each chart is taken from what the
   chart itself draws (the curve's or the bars' own points against their
   data), and then:

   1. every reference line the tab declares is drawn, at its value (0.5 px);
   2. the CDF's points are linear in their x values (a number axis);
   3. the MTOW histogram has one value axis;
   4. the ticks are round numbers of the display unit: equally spaced by
      a 1-2-5 step, each on a multiple of it, and each label equal to its
      position read back through the chart's own mapping, converted
      (rendered with the app's own formatters, src/lib/display-units.js,
      in SI and in imperial units);
   5. no marker label is clipped by the top or the sides of the chart,
      and no two print over one another (a label's width is taken at
      0.5 font sizes a character, less than any digit, so an overlap
      reported is a real one);
   6. the static margin band is the engine's (SR.smMin, SR.smMax): its
      limits are drawn when they fall on the axis, each bar is green
      inside it and red outside, and the count under the chart is the
      count of samples inside it;
   7. the growth risk in the "Key insight" box is P95 / P50;
   8. the summary table's cells and the Overview bands are the samples'
      order statistics and moments, worked here, in the display unit;
   9. with no wing: no Vs or Va line and "—" for both; no static margin
      chart, count, table row or Overview band, and a line that says why;
  10. with no sample sized: a line that says so, and no chart.

   Monte Carlo results are built by the app's own collector, binning and
   summary (src/lib/mc-stats.js, which App.jsx runMonteCarlo calls), from
   seeded samples, plus a set whose every sample is heavier than the
   nominal design so the nominal line falls outside the bins, a set whose
   static margins (synthetic) cross the band's upper limit, a multicopter
   set, and an empty one.

   Source mutants, each must be caught. A mutant that does not run (its
   pattern gone, or a syntax error) is a failure, not a catch.

   Run:  node validation/chart-axes.mjs
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { CONFIG_DEFAULTS } from "../src/engine/configuration.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

/* ── Bundling, with optional source mutations ──────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".chart-axes-"));
let nBundle = 0;
async function bundle(entrySrc, mutate = []) {
  const entry = join(TMP, `entry-${nBundle}.jsx`), outfile = join(TMP, `out-${nBundle++}.mjs`);
  writeFileSync(entry, entrySrc);
  const shim = join(TMP, "recharts-shim.jsx");
  /* ResponsiveContainer measures the DOM, so it draws nothing in static
     markup; the shim hands its chart a fixed size. */
  writeFileSync(shim, `export * from "recharts";
import React from "react";
export const ResponsiveContainer = ({ children, height }) => React.cloneElement(children, { width: 420, height: height || 185 });
`);
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    jsx: "automatic", nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three"],
    plugins: [{
      name: "shim-and-mutate",
      setup(b) {
        b.onResolve({ filter: /^recharts$/ }, (a) => (a.importer === shim ? { path: "recharts", external: true } : { path: shim }));
        b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
          const hits = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
          if (!hits.length) return undefined;
          let src = readFileSync(a.path, "utf8");
          for (const m of hits) {
            const n = src.split(m.from).length - 1;
            if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
            src = src.split(m.from).join(m.to);
          }
          return { contents: src, loader: a.path.endsWith("x") ? "jsx" : "js" };
        });
      },
    }],
  });
  return import(pathToFileURL(outfile).href);
}
const src = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
const ENTRY = `export { runSizing } from ${src("src/engine.js")};
export { PerformanceTab } from ${src("src/tabs/PerformanceTab.jsx")};
export { MonteCarloTab } from ${src("src/tabs/MonteCarloTab.jsx")};
export { OverviewTab } from ${src("src/tabs/OverviewTab.jsx")};
export { newSamples, addSample, mcSummary } from ${src("src/lib/mc-stats.js")};
export { makeUnits } from ${src("src/lib/display-units.js")};
export { SC } from ${src("src/lib/theme.js")};
`;

/* The units are the app's own (makeUnits in the bundle under test). The
   factors here are the gate's: display units per SI unit. */
const KG_LB = 2.20462, KW_HP = 1.34102, MS_KT = 1.94384;

/* A multicopter: the configuration's own rotor count, speed and efficiency
   over the default inputs. Only its having no wing matters here. */
const MULTI = { ...DEFAULT_PARAMS, configType: "multicopter", nPropHover: CONFIG_DEFAULTS.multicopter.nRotors,
  propDiam: 4, range: 40, vCruise: CONFIG_DEFAULTS.multicopter.vCruise_ms, LD: CONFIG_DEFAULTS.multicopter.LD_target };

/* ── Monte Carlo results, by the app's own collector ────────────────── */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
/* The designs: sized once (no mutant touches the engine), kept as the
   engine's own results, with the arrays a correct collector must give (A)
   worked here from them: no static margin without a wing. */
function mcSamples(runSizing, base, ranges, N, seed) {
  const r = rng(seed), U = (lo, hi) => lo + (hi - lo) * r();
  const Rs = [];
  for (let i = 0; i < N; i++) {
    const p = { ...base };
    for (const [k, [lo, hi]] of Object.entries(ranges)) p[k] = +U(lo, hi).toFixed(k === "payload" ? 0 : 3);
    const S = runSizing(engineInputs(p));
    Rs.push({ MTOW: S.MTOW, Etot: S.Etot, Phov: S.Phov, LDact: S.LDact, SM_vt: S.SM_vt, Wbat: S.Wbat, feasible: S.feasible });
  }
  return { N, Rs, A: arraysOf(Rs) };
}
function arraysOf(Rs) {
  const ok = Rs.filter((s) => isFinite(s.MTOW) && s.MTOW >= 500 && s.MTOW <= 6000);
  return { MTOW: ok.map((s) => s.MTOW), Etot: ok.map((s) => s.Etot), Phov: ok.map((s) => s.Phov), LDact: ok.map((s) => s.LDact),
           SM: ok.filter((s) => typeof s.SM_vt === "number" && isFinite(s.SM_vt)).map((s) => s.SM_vt * 100), Wbat: ok.map((s) => s.Wbat) };
}
/* The results the tabs are given: the BUNDLE's mc-stats.js, the module
   App.jsx runMonteCarlo uses, so a mutant there reaches the charts. */
function mcResultsFor(M, { N, Rs, A }) {
  const S = M.newSamples();
  let failCount = 0;
  for (const s of Rs) if (!M.addSample(S, s)) failCount++;
  return { ...M.mcSummary(S, N, failCount), _A: A, _failed: Rs.length - A.MTOW.length };
}
/* What the summary table and the Overview bands must say, worked here. */
function statOf(arr) {
  const s = [...arr].sort((a, b) => a - b), q = (f) => s[Math.floor(f * s.length)], n = arr.length;
  const mean = arr.reduce((t, v) => t + v, 0) / n, std = Math.sqrt(arr.reduce((t, v) => t + (v - mean) ** 2, 0) / n);
  return { min: s[0], p5: q(0.05), p25: q(0.25), p50: q(0.5), p75: q(0.75), p95: q(0.95), max: s[n - 1], mean, std };
}
/* Forty equal bins of the raw samples, worked here: every bin the tab is
   given must be one of them, edges and centre unrounded. */
function binFindings(mc) {
  const out = [];
  if (mc.failCount !== mc._failed) out.push(`${mc.failCount} samples counted as failed, ${mc._failed} are outside 500-6000 kg`);
  for (const k of ["MTOW", "Etot", "Phov", "SM", "Wbat"]) {
    const arr = mc._A[k], h = mc[k].hist;
    if (!arr.length) {
      if (h.length || mc[k].stats) out.push(`${k}: no such quantity, yet ${h.length} bins and ${mc[k].stats ? "statistics" : "no statistics"}`);
      continue;
    }
    const mn = Math.min(...arr), mx = Math.max(...arr), w = (mx - mn) / 40;
    if (h.length !== 40) { out.push(`${k}: ${h.length} bins, expected 40`); continue; }
    const tol = (v) => 1e-9 * Math.max(1, Math.abs(v));
    const bad = h.findIndex((b, i) => Math.abs(b.x0 - (mn + i * w)) > tol(b.x0) || Math.abs(b.x1 - (mn + (i + 1) * w)) > tol(b.x1)
      || Math.abs(b.x - (mn + (i + 0.5) * w)) > tol(b.x));
    if (bad >= 0) out.push(`${k} bin ${bad}: centre ${h[bad].x} against ${(mn + (bad + 0.5) * w).toPrecision(12)} (span ${(mx - mn).toPrecision(3)})`);
    const n = h.reduce((s, b) => s + b.count, 0);
    if (n !== arr.length) out.push(`${k}: ${n} samples binned of ${arr.length}`);
  }
  return out;
}

/* ── Reading a chart back out of the markup ─────────────────────────── */
const num = (s, k) => { const m = s.match(new RegExp(`\\s${k}="(-?[0-9.eE+-]+)"`)); return m ? +m[1] : NaN; };
const unesc = (t) => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
/* The chart SVG that follows a panel title. */
function chartAfter(html, title) {
  const a = html.indexOf(title);
  if (a < 0) return null;
  const s = html.indexOf('<svg class="recharts-surface"', a);
  if (s < 0) return null;
  return html.slice(s, html.indexOf("</svg>", s));
}
function refLines(svg) {
  return [...svg.matchAll(/<g class="recharts-layer recharts-reference-line">([\s\S]*?)<\/g>/g)].map((m) => {
    const ln = (m[1].match(/<line[^>]*>/) || [""])[0];
    const tx = (m[1].match(/<text[^>]*>/) || [""])[0];
    const label = unesc([...m[1].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((t) => t[1]).join(" "));
    const fs = +((tx.match(/\sfont-size="([0-9.]+)/) || [])[1] || 9);
    const anchor = (tx.match(/\stext-anchor="([a-z]+)"/) || [])[1] || "middle";
    return { x1: num(ln, "x1"), x2: num(ln, "x2"), y1: num(ln, "y1"), y2: num(ln, "y2"), label,
             tx: num(tx, "x"), ty: num(tx, "y"), fs, anchor };
  });
}
const svgWidth = (svg) => num(svg.slice(0, svg.indexOf(">") + 1), "width");
const pairs = (d) => (d.match(/-?[0-9.]+(?:e-?[0-9]+)?/g) || []).map(Number);
/* Data points of a Recharts curve: "M x,y" then "C x1,y1,x2,y2,x,y" (monotone)
   or "L x,y" (linear); the end point of each segment is a data point. */
function curvePoints(d) {
  const out = [];
  for (const seg of d.match(/[MLC][^MLCZ]*/g) || []) {
    const v = pairs(seg.slice(1));
    if (seg[0] === "C") for (let i = 0; i + 5 < v.length; i += 6) out.push([v[i + 4], v[i + 5]]);
    else for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]);
  }
  return out;
}
function bars(svg) {
  return [...svg.matchAll(/<path[^>]*class="recharts-rectangle[^"]*"[^>]*>/g)].map((m) => {
    const d = (m[0].match(/\sd="([^"]*)"/) || [])[1] || "";
    const xs = [...d.matchAll(/[ML]\s*(-?[0-9.]+)[ ,]/g)].map((t) => +t[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), fill: (m[0].match(/\sfill="([^"]*)"/) || [])[1] };
  }).filter((b) => isFinite(b.x0));
}
function xTicks(svg) {
  const ax = svg.indexOf("recharts-xAxis");
  if (ax < 0) return [];
  const part = svg.slice(ax, svg.indexOf("recharts-yAxis", ax) > 0 ? svg.indexOf("recharts-yAxis", ax) : undefined);
  return [...part.matchAll(/<text[^>]*recharts-cartesian-axis-tick-value[^>]*>\s*<tspan x="(-?[0-9.]+)"[^>]*>([^<]*)<\/tspan>/g)]
    .map((m) => ({ px: +m[1], text: unesc(m[2]) }));
}

/* Linear px = a + b x through two drawn points of known value. */
const fit = (p0, x0, p1, x1) => { const b = (p1 - p0) / (x1 - x0); return { a: p0 - b * x0, b }; };

/* ── Findings ───────────────────────────────────────────────────────── */
function vnFindings(SR, params, html, U) {
  const out = [];
  const svg = chartAfter(html, "V-n Structural Envelope");
  if (!svg) return ["V-n chart not drawn"];
  const curve = svg.match(/<path[^>]*class="recharts-curve recharts-line-curve"[^>]*>/);
  const pts = curve ? curvePoints((curve[0].match(/\sd="([^"]*)"/) || [])[1] || "") : [];
  const D = SR.vnData.filter((d) => Number.isFinite(d.nPos));   // a point that is not a number is not drawn
  if (pts.length !== D.length) return [`V-n curve has ${pts.length} points, vnData ${D.length}`];
  const M = fit(pts[0][0], D[0].v, pts[pts.length - 1][0], D[D.length - 1].v);
  const lines = refLines(svg).filter((l) => l.x1 === l.x2);
  for (const [tag, V, kpi] of [["Vs", SR.Vstall, "Stall Speed Vs"], ["Va", SR.VA, "Corner Speed Va"], ["Vc", params.vCruise, "Cruise Speed"], ["Vd", SR.VD, "Dive Speed Vd"]]) {
    const want = M.a + M.b * V;
    const hit = lines.find((l) => l.label.startsWith(tag));
    const text = html.replace(/<[^>]*>/g, "\u0001");
    const at = text.indexOf(kpi), shown = at < 0 ? null : (text.slice(at + kpi.length).match(/[^\u0001\s][^\u0001]*/) || [null])[0];
    const says = V > 0 ? String(U.speed(V)) : "—";
    if (shown !== says) out.push(`"${kpi}" reads ${shown}, expected ${says}`);
    if (!(V > 0)) {
      if (hit) out.push(`${tag} = ${V}: a line is drawn for a speed the design does not have`);
    } else if (!hit) out.push(`${tag} = ${V} m/s: no line drawn`);
    else if (Math.abs(hit.x1 - want) > 0.5) out.push(`${tag} = ${V} m/s drawn at ${hit.x1.toFixed(2)} px, its value is at ${want.toFixed(2)} px`);
  }
  unitTicks(out, svg, M, (v) => v * (U.speedU === "kts" ? MS_KT : 1), "V-n");
  labelFindings(out, svg, "V-n");
  return out;
}

function histMap(svg, hist) {
  const B = bars(svg), D = hist.filter((h) => h.count > 0);
  if (B.length !== D.length || B.length < 2) return { err: `${B.length} bars drawn, ${D.length} non-empty bins` };
  if (!(D[D.length - 1].x > D[0].x)) return { err: "the non-empty bins share one x" };
  const c = B.map((b) => (b.x0 + b.x1) / 2);
  const M = fit(c[0], D[0].x, c[c.length - 1], D[D.length - 1].x);
  const off = c.findIndex((cc, i) => Math.abs(cc - (M.a + M.b * D[i].x)) > 0.5);
  if (off >= 0) return { err: `bar ${off} centred ${(c[off] - (M.a + M.b * D[off].x)).toFixed(2)} px off its bin` };
  return { M };
}
function linesAt(out, svg, M, want, name) {
  const lines = refLines(svg).filter((l) => l.x1 === l.x2);
  for (const [tag, V] of want) {
    const px = M.a + M.b * V;
    const hit = lines.find((l) => l.label.startsWith(tag) && Math.abs(l.x1 - px) <= 0.5);
    if (!hit) {
      const near = lines.find((l) => l.label.startsWith(tag));
      out.push(`${name}: "${tag}" at ${V.toFixed(2)} ${near ? `drawn at ${near.x1.toFixed(2)} px, its value is at ${px.toFixed(2)} px` : "is not drawn"}`);
    }
  }
}
function unitTicks(out, svg, M, toDisplay, name) {
  const T = xTicks(svg).filter((t) => isFinite(+t.text));
  if (T.length < 2) { out.push(`${name}: fewer than two numeric x ticks`); return; }
  /* the step to the decimals printed (14.57 - 14.56 is 0.0099999... in floating point) */
  const dec = Math.max(...T.map((t) => (t.text.split(".")[1] || "").length));
  const v = T.map((t) => +t.text), step = +(v[1] - v[0]).toFixed(dec);
  const mag = 10 ** Math.floor(Math.log10(step) + 1e-9), m = step / mag;
  if (!(step > 0) || ![1, 2, 5].some((k) => Math.abs(m - k) < 1e-6)) {
    out.push(`${name}: ticks ${v.slice(0, 3).join(", ")} ... are not spaced by a 1-2-5 step`); return;
  }
  for (let i = 0; i < T.length; i++) {
    const shown = v[i], at = toDisplay((T[i].px - M.a) / M.b);
    if (i && Math.abs(v[i] - v[i - 1] - step) > step * 1e-6) { out.push(`${name}: ticks unevenly spaced at "${T[i].text}"`); return; }
    if (Math.abs(shown / step - Math.round(shown / step)) > 1e-6) { out.push(`${name}: tick "${T[i].text}" is not a multiple of its step ${step}`); return; }
    if (Math.abs(shown - at) > 0.01 * step) {
      out.push(`${name}: tick "${T[i].text}" stands where the axis is ${at.toPrecision(6)} in display units`);
      return;
    }
  }
}
/* No label above the chart clipped, none off the sides, no two overprinted.
   Widths: 0.5 font sizes a character for overprinting (less than any digit,
   so a reported overlap is real); 0.6 for the sides, about the width of the
   digits and capitals these labels are made of. */
function labelFindings(out, svg, name) {
  const W = svgWidth(svg);
  const L = refLines(svg).filter((l) => l.label && isFinite(l.ty));
  const wid = (l) => l.label.length * 0.5 * l.fs;
  for (const l of L) {
    if (l.ty - 0.75 * l.fs < 0) out.push(`${name}: label "${l.label}" clipped by the top of the chart (baseline at ${l.ty.toFixed(1)} px)`);
    const w = l.label.length * 0.6 * l.fs;
    const [a, b] = l.anchor === "start" ? [l.tx, l.tx + w] : l.anchor === "end" ? [l.tx - w, l.tx] : [l.tx - w / 2, l.tx + w / 2];
    if (a < 0 || b > W) out.push(`${name}: label "${l.label}" runs ${(a < 0 ? -a : b - W).toFixed(1)} px off the side of the chart`);
  }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (Math.abs(a.ty - b.ty) < Math.max(a.fs, b.fs) && Math.abs(a.tx - b.tx) < (wid(a) + wid(b)) / 2)
      out.push(`${name}: labels "${a.label}" and "${b.label}" print over one another`);
  }
}

function mcFindings(SR, mc, html, Uset, SC) {
  const out = [];
  const imp = Uset.massU === "lb";
  const toMass = (kg) => (imp ? kg * KG_LB : kg), toPow = (kw) => (imp ? kw * KW_HP : kw), same = (v) => v;
  /* MTOW histogram */
  let svg = chartAfter(html, "MTOW Probability Distribution");
  if (!svg) out.push("MTOW histogram not drawn");
  else {
    const h = histMap(svg, mc.MTOW.hist);
    if (h.err) out.push(`MTOW histogram: ${h.err}`);
    else {
      linesAt(out, svg, h.M, [["μ", mc.MTOW.stats.mean], ["P95", mc.MTOW.stats.p95], ["Nominal", SR.MTOW]], "MTOW histogram");
      unitTicks(out, svg, h.M, toMass, "MTOW histogram");
    }
    labelFindings(out, svg, "MTOW histogram");
    const ny = (svg.match(/recharts-cartesian-axis recharts-yAxis/g) || []).length;
    if (ny !== 1) out.push(`MTOW histogram has ${ny} value axes`);
  }
  /* CDF */
  svg = chartAfter(html, "Cumulative Distribution Function");
  if (!svg) out.push("CDF not drawn");
  else {
    const curve = svg.match(/<path[^>]*class="recharts-curve recharts-area-curve"[^>]*>/);
    const pts = curve ? curvePoints((curve[0].match(/\sd="([^"]*)"/) || [])[1] || "") : [];
    const D = mc.MTOW.cdf;
    if (pts.length !== D.length) out.push(`CDF curve has ${pts.length} points, the data ${D.length}`);
    else {
      const M = fit(pts[0][0], D[0].x, pts[pts.length - 1][0], D[D.length - 1].x);
      const worst = Math.max(...pts.map((p, i) => Math.abs(p[0] - (M.a + M.b * D[i].x))));
      if (worst > 0.5) out.push(`CDF: a sample is drawn ${worst.toFixed(1)} px from its value (samples in equal slots)`);
      else {
        linesAt(out, svg, M, [["Nominal", SR.MTOW]], "CDF");
        unitTicks(out, svg, M, toMass, "CDF");
        labelFindings(out, svg, "CDF");
      }
    }
  }
  /* The four small histograms. The static margin band is the engine's: a
     limit on the axis is drawn, one off it is not. */
  const noSM = !mc._A.SM.length;
  const lo = SR.smMin * 100, hi = SR.smMax * 100, H = mc.SM.hist, onAxis = (v) => v >= H[0].x0 && v <= H[H.length - 1].x1;
  const bandTag = (v) => `${+v.toFixed(1)}%`;
  for (const [title, key, want, conv] of [
    ["Total Energy Distribution", "Etot", [["μ", mc.Etot.stats.mean]], same],
    ...(noSM ? [] : [["Static Margin Distribution", "SM", [...[lo, hi].filter(onAxis).map((v) => [bandTag(v), v]), ["μ", mc.SM.stats.mean]], same]]),
    ["Hover Power Distribution", "Phov", [["μ", mc.Phov.stats.mean]], toPow],
    ["Battery Mass Distribution", "Wbat", [["μ", mc.Wbat.stats.mean]], toMass],
  ]) {
    svg = chartAfter(html, title);
    if (!svg) { out.push(`${title} not drawn`); continue; }
    const h = histMap(svg, mc[key].hist);
    if (h.err) { out.push(`${title}: ${h.err}`); continue; }
    linesAt(out, svg, h.M, want, title);
    unitTicks(out, svg, h.M, conv, title);
    labelFindings(out, svg, title);
    if (key === "SM") {
      for (const v of [lo, hi].filter((x) => !onAxis(x)))
        if (refLines(svg).some((l) => l.label === bandTag(v))) out.push(`${title}: band limit ${bandTag(v)} drawn although it is off the axis`);
      const D = H.filter((b) => b.count > 0), B = bars(svg);
      const bad = D.findIndex((b, i) => B[i].fill !== (b.x >= lo && b.x <= hi ? SC.green : SC.red));
      if (bad >= 0) out.push(`${title}: bar at ${D[bad].x.toFixed(2)} % is ${B[bad].fill}, the band is ${lo} to ${hi} %`);
    }
  }
  /* The count under the static margin chart */
  const cap = html.match(/data-sm-band[^>]*>([\s\S]*?)<\/div>/);
  const capText = cap ? unesc(cap[1].replace(/<!-- -->/g, "")) : "";
  const nIn = mc.SM.raw.filter((v) => v >= lo && v <= hi).length;
  const wantCap = `${nIn} of ${mc.SM.raw.length} samples inside the ${SR.smCriterionLabel} band, ${+lo.toFixed(1)} to ${+hi.toFixed(1)}% MAC`;
  if (noSM) {
    if (cap) out.push(`no wing, yet a static margin count: "${capText.trim()}"`);
    if (!html.includes("data-sm-none")) out.push("no wing, and nothing says the static margin does not exist");
    const a = html.indexOf("Static Margin Distribution"), b = html.indexOf("Hover Power Distribution");
    if (html.slice(a, b).includes("recharts-surface")) out.push("no wing, yet a static margin chart");
  } else if (!capText.includes(wantCap)) out.push(`static margin count reads "${capText.trim()}", expected "${wantCap}"`);
  /* The growth risk is P95 over P50 */
  const risk = html.match(/There is a <strong>(-?[0-9.]+)(?:<!-- -->)?% mass growth risk/);
  const wantRisk = (mc.MTOW.stats.p95 / mc.MTOW.stats.p50 * 100 - 100).toFixed(1);
  if (!risk || risk[1] !== wantRisk) out.push(`growth risk reads ${risk ? risk[1] : "nothing"} %, P95/P50 is ${wantRisk} %`);
  /* The summary table, cell by cell */
  const tableAt = html.indexOf("Full Statistical Summary");
  const rows = new Map([...html.slice(tableAt).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => {
    const c = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((t) => unesc(t[1].replace(/<[^>]*>/g, "")));
    return [c[0], c];
  }));
  for (const [label, key, k, unit] of [["MTOW", "MTOW", toMass(1), Uset.massU], ["Total Energy", "Etot", 1, "kWh"], ["Hover Power", "Phov", toPow(1), Uset.powerU],
    ["Battery Mass", "Wbat", toMass(1), Uset.massU], ["Actual L/D", "LDact", 1, ""], ["Static Margin", "SM", 1, "%"]]) {
    const c = rows.get(label);
    if (!mc._A[key].length) { if (c) out.push(`summary table has a "${label}" row, and the design has none`); continue; }
    if (!c) { out.push(`summary table has no "${label}" row`); continue; }
    const st = statOf(mc._A[key]);
    const want = [label, unit, ...["min", "p5", "p25", "p50", "p75", "p95", "max"].map((q) => (st[q] * k).toFixed(1)), (st.mean * k).toFixed(2), (st.std * k).toFixed(2)];
    const bad = want.findIndex((w, i) => c[i] !== w);
    if (bad >= 0) out.push(`summary table "${label}": cell ${bad} reads ${c[bad]}, expected ${want[bad]} ${unit}`);
  }
  if (!html.includes(`P95 MTOW = ${Uset.mass(mc.MTOW.stats.p95)}`) && !html.includes(`P95 MTOW = <!-- -->${Uset.mass(mc.MTOW.stats.p95)}`))
    out.push("the Key insight box does not name the P95 MTOW as P95");
  return out;
}

/* The Overview tab's uncertainty bands: the same statistics, display units. */
function overviewFindings(SR, mc, html, Uset) {
  const out = [], imp = Uset.massU === "lb", a = html.indexOf("MC UNCERTAINTY BANDS");
  if (a < 0) return ["no uncertainty bands on the Overview tab"];
  const cells = unesc(html.slice(a, html.indexOf("Run Monte Carlo", a)).replace(/<[^>]*>/g, "|")).split("|").map((t) => t.trim()).filter(Boolean);
  for (const [label, key, nominal, k, unit] of [["MTOW", "MTOW", Uset.mass(SR.MTOW), imp ? KG_LB : 1, Uset.massU], ["Total Energy", "Etot", SR.Etot, 1, "kWh"],
    ["Hover Power", "Phov", Uset.power(SR.Phov), imp ? KW_HP : 1, Uset.powerU], ["Static Margin", "SM", (SR.SM_vt * 100).toFixed(1), 1, "%"]]) {
    const i = cells.indexOf(label);
    if (!mc._A[key].length) { if (i >= 0) out.push(`Overview: a "${label}" band, and the design has none`); continue; }
    if (i < 0) { out.push(`Overview: no "${label}" band`); continue; }
    const st = statOf(mc._A[key]), f = (v) => (v * k).toFixed(1);
    const want = [String(nominal), unit, `μ=${f(st.mean)} ± ${f(st.std)} ${unit}`, `P5=${f(st.p5)} — P95=${f(st.p95)} ${unit}`];
    const got = cells.slice(i + 1, i + 5), bad = want.findIndex((w, j) => got[j] !== w);
    if (bad >= 0) out.push(`Overview "${label}": reads "${got[bad]}", expected "${want[bad]}"`);
  }
  return out;
}

/* The tab's range editor reads mcRanges; App.jsx's initial ranges. */
const MC_RANGES = {
  sedCell: { min: 250, max: 350, dist: "normal" }, ewf: { min: 0.43, max: 0.57, dist: "normal" },
  LD: { min: 11, max: 17, dist: "normal" }, etaHov: { min: 0.62, max: 0.78, dist: "normal" },
  etaSys: { min: 0.73, max: 0.87, dist: "normal" }, etaBat: { min: 0.85, max: 0.95, dist: "normal" },
  AR: { min: 7, max: 11, dist: "normal" }, payload: { min: 410, max: 500, dist: "uniform" },
  propDiam: { min: 2.0, max: 4.0, dist: "uniform" }, vCruise: { min: 55, max: 80, dist: "uniform" },
  range: { min: 150, max: 230, dist: "uniform" }, nPropHover: { min: 4, max: 8, dist: "uniform" },
};

async function runAll(M, SAMPLES) {
  const res = [];
  const MC = SAMPLES.map(([name, s]) => [name, mcResultsFor(M, s)]);
  const noop = () => {};
  const SRd = M.runSizing(engineInputs(DEFAULT_PARAMS)), SRm = M.runSizing(engineInputs(MULTI));
  const SI = M.makeUnits(false), IMP = M.makeUnits(true);
  for (const [name, p] of [["default", DEFAULT_PARAMS], ["payload 600 kg", { ...DEFAULT_PARAMS, payload: 600 }], ["multicopter, no wing", MULTI]]) {
    const SR = M.runSizing(engineInputs(p));
    for (const [uName, Uset] of [["SI", SI], ["imperial", IMP]]) {
      let html;
      try { html = renderToStaticMarkup(React.createElement(M.PerformanceTab, { SR, params: p, U: Uset, TTP: {}, tab: 5 })); }
      catch (e) { res.push([`V-n, ${name}, ${uName}`, [`render threw: ${e.message}`]]); continue; }
      res.push([`V-n, ${name}, ${uName}`, vnFindings(SR, p, html, Uset)]);
    }
  }
  for (const [name, mc] of MC) {
    const SR0 = name.includes("multicopter") ? SRm : SRd;
    if (name.includes("multicopter") && (mc._A.SM.length || !mc._A.MTOW.length)) res.push([`${name}, set`, [`${mc._A.MTOW.length} designs, ${mc._A.SM.length} static margins: not a wingless set`]]);
    res.push([`${name}, bins`, binFindings(mc)]);
    for (const [uName, Uset] of [["SI", SI], ["imperial", IMP]]) {
      const ctx = { SR: SR0, TTP: {}, U: Uset, mcN: mc.N, mcRanges: MC_RANGES, mcResults: mc, mcRunning: false,
        runMonteCarlo: noop, setMcN: noop, setMcRanges: noop, tab: 13 };
      let html;
      try { html = renderToStaticMarkup(React.createElement(M.MonteCarloTab, ctx)); }
      catch (e) { res.push([`${name}, ${uName}`, [`render threw: ${e.message}`]]); continue; }
      if (!mc._A.MTOW.length) {
        res.push([`${name}, ${uName}`, [...(html.includes("data-mc-empty") ? [] : ["nothing says why no distribution is shown"]),
          ...(html.includes("recharts-surface") ? ["a chart is drawn from no samples"] : [])]]);
      } else res.push([`${name}, ${uName}`, mcFindings(SR0, mc, html, Uset, M.SC)]);
      let ov;
      try { ov = renderToStaticMarkup(React.createElement(M.OverviewTab, { SR: SR0, TTP: {}, U: Uset, mcResults: mc, params: name.includes("multicopter") ? MULTI : DEFAULT_PARAMS, tab: 0 })); }
      catch (e) { res.push([`${name}, Overview, ${uName}`, [`render threw: ${e.message}`]]); continue; }
      res.push([`${name}, Overview, ${uName}`, overviewFindings(SR0, mc, ov, Uset)]);
    }
  }
  return res;
}

/* ── Run ────────────────────────────────────────────────────────────── */
console.log("CHART AXES GATE — the V-n envelope and the Monte Carlo charts, read back from the render");
console.log("=".repeat(84));
const M0 = await bundle(ENTRY);
/* The samples are sized once; no mutant touches the engine. */
const SAMPLES = [
  ["Monte Carlo, spread", mcSamples(M0.runSizing, DEFAULT_PARAMS, { payload: [410, 500], LD: [11, 17], sedCell: [250, 350], AR: [7, 11] }, 60, 101)],
  /* every sample heavier than the nominal 455 kg design: the nominal line is outside the bins */
  ["Monte Carlo, all heavier than nominal", mcSamples(M0.runSizing, DEFAULT_PARAMS, { payload: [520, 560], LD: [12, 16] }, 40, 202)],
];
/* The engine's samples all fall inside the default band (-10 to 25 % MAC),
   so one set replaces the static margins with SYNTHETIC values, 18 to 32 %,
   across the upper limit: that limit must then be drawn and the bars past
   it red. Only the static margin chart reads them. */
SAMPLES.push(["Monte Carlo, static margin across the band (synthetic SM 18-32 %)",
  (({ N, Rs }) => { const R2 = Rs.map((s, i) => ({ ...s, SM_vt: (18 + (14 * i) / (Rs.length - 1)) / 100 })); return { N, Rs: R2, A: arraysOf(R2) }; })(SAMPLES[0][1])]);
SAMPLES.push(["Monte Carlo, multicopter (no wing)", mcSamples(M0.runSizing, MULTI, { payload: [350, 455], sedCell: [270, 330] }, 30, 303)]);
SAMPLES.push(["Monte Carlo, every sample outside 500-6000 kg", (({ N, Rs }) => { const R2 = Rs.map((s) => ({ ...s, MTOW: 6001 })); return { N, Rs: R2, A: arraysOf(R2) }; })(SAMPLES[1][1])]);
const span = (a) => !a.length ? "none" : `${Math.min(...a).toFixed(2)}-${Math.max(...a).toFixed(2)}`;
for (const [name, s] of SAMPLES) console.log(`  ${name}: ${s.A.MTOW.length} samples, MTOW ${span(s.A.MTOW)} kg, static margin ${span(s.A.SM)} %`);
const CLEAN = await runAll(M0, SAMPLES);
const KNOWN = new Set(CLEAN.flatMap(([name, f]) => f.map((x) => `${name}: ${x}`)));
for (const [name, f] of CLEAN) check(!f.length, name, f.join("; ") || "every marker at its value, labels clear; ticks round in the display unit");

console.log("\nMUTANTS — each must be caught");
const MUTANTS = [
  { name: "V-n airspeed on a category axis (the old chart)",
    m: [{ file: "src/tabs/PerformanceTab.jsx", from: '<XAxis type="number" dataKey="v" domain={[0,vnHi]}', to: '<XAxis dataKey="v"' }] },
  { name: "MTOW histogram on a category axis (the old chart)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: '<XAxis type="number" dataKey="x" domain={AX.MTOW.domain}', to: '<XAxis dataKey="x"' }] },
  { name: "CDF on a category axis (the old chart: a straight diagonal)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: '<XAxis type="number" dataKey="x" domain={AX.CDF.domain}', to: '<XAxis dataKey="x"' }] },
  { name: "nominal MTOW not kept on the axis (discarded when outside the bins)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "fill: SC.green, fs: 10, w: 2, keep: true }", to: "fill: SC.green, fs: 10, w: 2 }" }] },
  { name: "bin centres rounded to 0.1 (the old binning: a narrow distribution's bars collide)",
    m: [{ file: "src/lib/mc-stats.js", from: "x: mn + i * w + w / 2, x0:", to: "x: +(mn + i * w + w / 2).toFixed(1), x0:" }] },
  { name: "battery mass ticks in kg under a display-unit label",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "SC.green)], mk),", to: "SC.green)], 1)," }] },
  { name: "MTOW ticks left to Recharts (they start at the domain's end: 2127.3, 2377.3, ...)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "domain={AX.MTOW.domain} ticks={AX.MTOW.ticks}", to: "domain={AX.MTOW.domain}" }] },
  { name: "every marker label on one row (Va and Vc print over one another)",
    m: [{ file: "src/ui/axis-ticks.js", from: "    rows[i] = r;", to: "    rows[i] = 0;" }] },
  { name: "no top margin for the labels (the old 5 px: labels clipped)",
    m: [{ file: "src/ui/axis-ticks.js", from: "export const rowsMargin = (n) => 6 + n * ROW_PX;", to: "export const rowsMargin = (n) => 5;" }] },
  { name: "static margin band the literals 5 % and 25 %",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "{ lo: SR.smMin * 100, hi: SR.smMax * 100 }", to: "{ lo: 5, hi: 25 }" }] },
  { name: "static margin bars all one colour, whatever the band",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "fill={!AX.band?SC.teal:smIn(d.x)?SC.green:SC.red}", to: "fill={SC.green}" }] },
  { name: "static margin band limits never drawn",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "...(band ? [{ x: band.lo,", to: "...(false ? [{ x: band.lo," }] },
  { name: "CDF P90 and P95 labels on their lines (they print over one another)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: 'position:"right",dy:-4}}', to: 'position:"right"}}' },
        { file: "src/tabs/MonteCarloTab.jsx", from: 'position:"right",dy:4}}', to: 'position:"right"}}' }] },
  { name: "CDF right margin 20 px (the old chart: P95 cut by the edge)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "right:Math.max(30,AX.CDF.padR)", to: "right:Math.max(20,AX.CDF.padR)" }] },
  { name: "growth risk P95 / mean, called P50 to P95 (the old box)",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "stats.p95/mcResults.MTOW.stats.p50*100-100", to: "stats.p95/mcResults.MTOW.stats.mean*100-100" }] },
  { name: "a missing static margin collected as 0 % (null * 100)",
    m: [{ file: "src/lib/mc-stats.js", from: "if (Number.isFinite(Rs.SM_vt)) A.SM.push", to: "A.SM.push" }] },
  { name: "samples over 6000 kg counted",
    m: [{ file: "src/lib/mc-stats.js", from: "Rs.MTOW > 6000 || ", to: "" }] },
  { name: "V-n: a stall and a manoeuvre speed of 0 marked and printed on a design with no wing",
    m: [{ file: "src/tabs/PerformanceTab.jsx", from: "const pos = (v) => (v > 0 ? v : null);", to: "const pos = (v) => v;" }] },
  { name: "nothing said when every sample failed",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "{mcResults&&!AX&&(", to: "{false&&(" }] },
  { name: "nothing said when the design has no static margin",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "{!AX.SM&&(", to: "{false&&(" }] },
  { name: "summary table in kg and kW under the display unit",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: "(statVal*k).toFixed(j>=7?2:1)", to: "statVal.toFixed(j>=7?2:1)" }] },
  { name: "battery mass row of the table in kg",
    m: [{ file: "src/tabs/MonteCarloTab.jsx", from: '["Battery Mass",U.massU,mcResults.Wbat.stats,SC.amber,U.massK??1]', to: '["Battery Mass",U.massU,mcResults.Wbat.stats,SC.amber,1]' }] },
  { name: "Overview bands: hover power in kW under the display unit",
    m: [{ file: "src/tabs/OverviewTab.jsx", from: "U.powerU,SC.blue,U.powerK??1]", to: "U.powerU,SC.blue,1]" }] },
];
for (const mu of MUTANTS) {
  let caught = false, why = "";
  try {
    const MM = await bundle(ENTRY, mu.m);
    /* Only a finding the unmutated run does not have counts: otherwise one
       failing case would make every mutant look caught. */
    const bad = (await runAll(MM, SAMPLES)).flatMap(([name, f]) => f.map((x) => `${name}: ${x}`)).filter((x) => !KNOWN.has(x));
    caught = bad.length > 0;
    why = bad[0] || "nothing the unmutated run does not also report";
  } catch (e) { caught = false; why = `the mutant did not run: ${e.message}`; }
  check(caught, `mutant caught: ${mu.name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("CHART AXES GATE FAILED"); process.exit(1); }
console.log("CHART AXES GATE PASSED");
