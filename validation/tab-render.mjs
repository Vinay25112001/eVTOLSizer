/* =====================================================================
   TAB RENDER GATE — every tab, every configuration, actually rendered
   =====================================================================
   WHY THIS EXISTS, WHEN TWO TAB GATES ALREADY DID.

   tab-registry.mjs checks tabs are registered. tab-visibility.mjs checks
   that a quantity which is NaN belongs to a HIDDEN tab. Neither renders
   anything, and neither says a word about what a VISIBLE tab puts on the
   screen. A user reported "lots of bugs when changing the configuration",
   and both gates were green while they were happening.

   This gate does the thing the others infer: it bundles the real tab
   components with esbuild, renders them to static markup with
   react-dom/server at every configuration's own converged design point,
   and reads the output. It is the "render it and LOOK at the PNG" rule
   from the geometry work, applied to the UI.

   WHAT IT LOOKS FOR

   1. NaN / undefined / Infinity reaching the screen. Note that the U.*
      formatters are ALREADY safe — App.jsx wraps them in
        nd_ = (fn) => (v) => (v == null || !isFinite(v) ? "—" : fn(v))
      so U.len(NaN) renders "—". The damage is at the RAW sites that skip
      the formatter, e.g. `(SR.SM*100).toFixed(1)`, which renders the
      three characters NaN.

   2. FALSE VERDICTS, which are worse than NaN and which no NaN-scan
      finds. StabilityTab reads

        SR.SM>=0.05&&SR.SM<=0.25 ? "OK" : SR.SM<0.05 ? "Too small" : "Too large"

      With SM = NaN both comparisons are false, so a multicopter — an
      aircraft with no wing and therefore no neutral point and no static
      margin — is told its static margin is "Too large". That is not a
      missing number, it is a confident statement that is false.

   3. Tail wording against the configuration's actual tail. The tab LABEL
      already switches on cap.tailType, but the tab CONTENT did not: the
      hybrid carries RAVEN's fin and all-moving stabilator and was being
      shown dihedral sweeps and ruddervator areas, which it does not have.

   4. Text that was saved twice. A UTF-8 character read back as Latin-1 and
      saved again comes out as two characters, the first of them a capital A
      with a circumflex or a tilde (or an a-circumflex before a euro sign):
      the Weight & Balance plan's header showed one before each of its dots
      on every layout from CHG-016 to CHG-117 (N-223). The scan is for those
      pairs, written as escapes below so this file holds none of them.

   EVERY TAB (CHG-117). Until CHG-117 this gate rendered 16 of the app's 31
   tabs; the other 15 were neither rendered nor listed, although the note
   over the list said they were. The Wind tunnel tab (CHG-091) went in
   unscanned, and the Weight & Balance tab, never scanned, drew a MAC
   quarter-chord at y = NaN with "RIGHT WING", "LEFT WING" and "b = 0 m" on
   the multicopter and the side-by-side, which have no wing (N-222). All 31
   are rendered now, and two checks keep it so: every index in TAB is named
   by exactly one entry of the list, and each entry is the component App.jsx
   renders at that index.
   ===================================================================== */
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runSizing } from "../src/engine.js";
import * as CFG from "../src/engine/configuration.js";
import { hiddenTabs, TAB, tailTabLabel } from "../src/lib/tabvisibility.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { makeUnits } from "../src/lib/display-units.js";
import { SC } from "../src/lib/theme.js";
import { readFileSync } from "node:fs";
import { MC_RANGE_DEFAULTS } from "../src/lib/mc-ranges.js";

let fails = 0;
const check = (ok, what, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}   ${detail}`);
  if (!ok) fails++;
};

console.log("TAB RENDER GATE — every tab rendered at every configuration");
console.log("=".repeat(76));

/* ── The tabs this gate renders, with the tab index they occupy so the
      visibility rule can be honoured. All of them (CHG-117), checked below
      against TAB and against App.jsx. A tab that needs App state the
      context below does not carry gets it from where App takes it (the
      Monte Carlo ranges from src/lib/mc-ranges.js) or in props as App
      passes them, as the component library always has. The tabs that run
      something (a sweep, a Monte Carlo run, a weather fetch, a sign-in)
      are rendered as they open, before it has run. */
const TABS = [
  { file: "OverviewTab",          export: "OverviewTab",          idx: TAB.OVERVIEW },
  { file: "WingAeroTab",          export: "WingAeroTab",          idx: TAB.WING_AERO },
  { file: "PropulsionTab",        export: "PropulsionTab",        idx: TAB.PROPULSION },
  { file: "BatteryTab",           export: "BatteryTab",           idx: TAB.BATTERY },
  { file: "PerformanceTab",       export: "PerformanceTab",       idx: TAB.PERFORMANCE },
  { file: "StabilityTab",         export: "StabilityTab",         idx: TAB.STABILITY },
  { file: "VTailTab",             export: "VTailTab",             idx: TAB.TAIL },
  { file: "ConvergenceTab",       export: "ConvergenceTab",       idx: TAB.CONVERGENCE },
  { file: "CertificationTab",     export: "CertificationTab",     idx: TAB.CERTIFICATION },
  { file: "NoiseTab",             export: "NoiseTab",             idx: TAB.NOISE },
  { file: "CostTab",              export: "CostTab",              idx: TAB.COST },
  { file: "ConstraintDiagramTab", export: "ConstraintDiagramTab", idx: TAB.CONSTRAINT },
  { file: "VnDiagramTab",         export: "VnDiagramTab",         idx: TAB.VN_DIAGRAM },
  { file: "OpenVSPTab",           export: "OpenVSPTab",           idx: TAB.OPENVSP },
  { file: "UncertaintyTab",       export: "UncertaintyTab",       idx: TAB.UNCERTAINTY },
  { file: "MissionTab",           export: "MissionTab",           idx: TAB.MISSION },
  { file: "MonteCarloTab",        export: "MonteCarloTab",        idx: TAB.MONTE_CARLO, props: { mcRanges: MC_RANGE_DEFAULTS } },
  { file: "MissionBuilderTab",    export: "MissionBuilderTab",    idx: TAB.MISSION_BUILDER },
  { file: "WeatherTab",           export: "WeatherTab",           idx: TAB.WEATHER },
  { file: "CommunityTab",         export: "CommunityTab",         idx: TAB.REFERENCE },
  { file: "CompareLayoutsTab",    export: "CompareLayoutsTab",    idx: TAB.COMPARE },
  { file: "VspModelsTab",         export: "VspModelsTab",         idx: TAB.VSP_MODELS },
  { file: "BuildEvtolTab",        export: "BuildEvtolTab",        idx: TAB.BUILD_EVTOL },
  { file: "WindTunnelTab",        export: "WindTunnelTab",        idx: TAB.WIND_TUNNEL },
  /* The component library (CHG-053, N-146). It lives in src/Components.jsx, not src/tabs, and takes the theme and a
     curried setter as props, as App.jsx passes them. It opens on the motors. */
  { file: "Components", dir: "", export: "ComponentDBPanel", idx: TAB.COMPONENTS,
    props: { SC, onParamChange: () => () => {} } },
  /* The tabs App.jsx draws from a panel directly, with the props it passes them (CHG-117). */
  { file: "Components", dir: "", export: "WBEnvelopePanel", idx: TAB.WB_ENVELOPE, props: { SC } },
  { file: "BEMPanel", dir: "panels", export: "BEMPanel", idx: TAB.BEM_ROTOR, props: { SC } },
  { file: "RegTrackerPanel", dir: "panels", export: "RegTrackerPanel", idx: TAB.REG_TRACKER, props: { SC } },
  { file: "DesignSpacePanel", dir: "panels", export: "DesignSpacePanel", idx: TAB.DESIGN_SPACE,
    props: { SC, TTP: {}, runSizingFn: runSizing, onApply: () => {} } },
  { file: "AIAssistantPanel", dir: "panels", export: "AIAssistantPanel", idx: TAB.DESIGN_NAV,
    props: { SC, onParamChange: () => () => {} } },
  { file: "CommunityFeatures", dir: "", export: "CollabPanel", idx: TAB.ARCHIVE,
    props: { C: SC, onParamChange: () => () => {}, onAuth: () => {} } },
];

/* ── Bundle the real components. No stand-ins: the gate must render what
      the user gets, or it is testing a copy that can drift. */
/* INSIDE the project: the bundle keeps react/recharts external, and node
   resolves those from node_modules relative to the importing file. A temp
   dir outside the repo cannot see them. */
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".tabrender-"));
const entry = join(dir, "entry.jsx");
writeFileSync(entry,
  TABS.map(t => `export { ${t.export} } from ${JSON.stringify(
    join(process.cwd(), "src", t.dir ?? "tabs", t.file + ".jsx").replace(/\\/g, "/"))};`).join("\n"));
const outfile = join(dir, "bundle.mjs");
await build({
  entryPoints: [entry], outfile, bundle: true, format: "esm", platform: "node",
  jsx: "automatic", logLevel: "silent",
  /* Vite injects import.meta.env at build time; node has no such thing, and a
     tab that transitively imports the Supabase client would throw on load. */
  define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
  external: ["react", "react-dom", "react/jsx-runtime", "recharts"],
});
const MOD = await import(pathToFileURL(outfile).href);
/* The browser's storage, empty, as on a first visit: the design gallery under the Community tab reads an owner token
   from it while it renders. validation/gallery.mjs and chart-markers.mjs stand it in the same way. */
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };

/* ── The unit formatters the app itself uses, including the nd_ guard.
      They were restated here until CHG-024; the copy had drifted (no wlK)
      and drew a NaN the app does not. */
const U = makeUnits(false);

const B = { payload:455, range:161, vCruise:50.4, cruiseAlt:1000, hoverHeight:15.24,
  reserveMinutes:20, LD:5.8, AR:9, eOsw:0.85, taper:0.45, tc:0.15, wingLoadingNm2:1371,
  clCruiseMax:0.9, clDesign:0.55, twRatio:1.3, convTolExp:-6, etaHov:0.70, tipSpeed:167.64,
  etaSys:0.8, rateOfClimb:5.08, climbAngle:5, descentAngle:6, climbLDPenalty:0.13,
  deltaISA:0, sedCell:300, etaBat:0.9, socMin:0.19, ewf:0.5,
  weightModel:"buildup", fusLen:5.87, fusDiam:1.65, vtCh:0.45, vtCv:0.032,
  vtGamma:45, vtAR:2.5, autoPositionWing:true, targetSM:0.15 };

const noop = () => {};
const ctxFor = (params, SR) => ({
  SR, params, U, set: noop, setParams: noop, darkMode: true,
  /* WX_PRESETS is App's list of city buttons, written inside App.jsx; empty here, an array as App's is. */
  PHASE_TYPES: {}, TTP: {}, WX_PRESETS: [], computeCustomMission: () => null,
  convertCheckVal: (v) => v, costCellKwh: 100, costElecRate: 0.12,
  costFlightsPerDay: 10, costMotorPerKw: 50, customAFData: null, customAFError: null,
  customAirfoilInput: "", customPhases: [], dragIdx: null, dragOverIdx: null,
  fetchWeather: noop, handleAuth: noop, mbResults: null, mcN: 100, mcRanges: {},
  mcResults: null, mcRunning: false, runMonteCarlo: noop, searchCity: noop,
  setCostCellKwh: noop, setCostElecRate: noop, setCostFlightsPerDay: noop,
  setCostMotorPerKw: noop, setCustomAFData: noop, setCustomAFError: noop,
  setCustomAirfoilInput: noop, setCustomPhases: noop, setDragIdx: noop,
  setDragOverIdx: noop, setMbResults: noop, setMcN: noop, setMcRanges: noop,
  setWxSearch: noop, tab: 0, uid2: () => "x", user: null, wxData: null,
  wxError: null, wxLoading: false, wxResults: null, wxSearch: "",
});

/* ── Render everything ────────────────────────────────────────────────── */
/* "null" belongs here too: OpenVSPTab built a sweep row as `SR.sweep + "°"`,
   which rendered the four characters null° on every rotor-borne layout. The
   scan looked for NaN and undefined and walked straight past it. */
const BAD = /\bNaN\b|\bundefined\b|\bInfinity\b|\bnull\b/;
/* Text saved twice (item 4 above): the first byte of a two- or three-byte UTF-8 character shown as its own letter. */
const TWICE = /\u00c2[\u0080-\u00bf]|\u00c3[\u0080-\u00bf]|\u00e2\u20ac/;
const nanHits = [], crashes = [], verdicts = [], tailWording = [], falseCross = [], phantom = [], unread = [], twice = [];
const library = []; let libraryRead = false;
/* V-tail quantities PRESENTED AS THIS AIRCRAFT'S. Matching any mention of
   the word was the first attempt and it was wrong: the conventional panel
   explains, correctly and usefully, that this layout has no ruddervators,
   and a blunt keyword scan flagged the sentence saying so. What must not
   appear is a LABEL offering a V-tail quantity as a property of a
   fin-and-stabilator aircraft. */
const VTAIL_ONLY = /Ruddervator Area|Ruddervator \/ panel|Optimal Dihedral|Total V-Tail Area|V-tail total mass|Ruddervator trim/;

let rendered = 0, convTailTabs = 0;
/* Both powertrains since 2026-09-16: a turboelectric design reaches every
   tab too, and the battery tabs must not print nonsense for it. Every tail
   a layout offers since CHG-136 (capabilities tailTypes): the hybrid's
   fin and stabilator is no layout's default any more, so it is rendered as
   a case of its own, "+conventional". */
for (const [key, powertrain, tailType] of Object.keys(CFG.CONFIGURATIONS).flatMap(k => {
  const c = CFG.capabilitiesFor(k, CFG.CONFIG_DEFAULTS[k].nRotors);
  const tails = [null, ...(c.tailTypes ?? []).filter(t => t !== c.tailType)];
  return tails.flatMap(t => [[k, "battery", t], [k, "turboelectric", t]]);
})) {
  const tag = (powertrain === "turboelectric" ? `${key}+TE` : key) + (tailType ? `+${tailType}` : "");
  const d = CFG.CONFIG_DEFAULTS[key];
  const p0 = { ...B, configType: key, powertrain, nPropHover: d.nRotors, ...(tailType ? { tailType } : {}),
    vCruise: d.vCruise_ms ?? B.vCruise, tipSpeed: d.tipSpeed_ms ?? B.tipSpeed,
    LD: d.LD_target ?? B.LD, etaHov: d.etaHov ?? B.etaHov,
    ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  const params = { ...p0, propDiam: CFG.solveRotorDiameter(key, p0, runSizing)?.propDiam };
  const SR = runSizing(params);
  const cap = CFG.capabilitiesFor(key, d.nRotors);
  const hidden = hiddenTabs(cap);
  const ctx = ctxFor(params, SR);

  for (const t of TABS) {
    if (hidden.has(t.idx)) continue;              // legitimately not on screen
    const Comp = MOD[t.export];
    if (!Comp) { crashes.push(`${tag}/${t.file}: not exported`); continue; }
    let html;
    try { html = renderToStaticMarkup(React.createElement(Comp, t.props ? { ...ctx, ...t.props } : ctx)); rendered++; }
    catch (e) { crashes.push(`${tag}/${t.file}: ${String(e.message).slice(0, 90)}`); continue; }

    const tw = html.match(TWICE);
    if (tw) twice.push(`${tag}/${t.export}: "${tw[0]}" near ...${html.slice(Math.max(0, tw.index - 40), tw.index + 12).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()}`);
    const m = html.match(BAD);
    if (m) {
      const at = html.indexOf(m[0]);
      nanHits.push(`${tag}/${t.file}: "${m[0]}" near ...`
        + html.slice(Math.max(0, at - 60), at + 20).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
    }
    /* N-146 (CHG-053). The library's Joby card said "Estimated from S-1 SEC filing" over motor figures no filing gives,
       and its button set η_sys to 0.94. It now shows what Joby published, as Flying reported it, a dash for what Joby
       did not, and a disabled button that says why. Read once: the library does not depend on the layout. */
    if (t.idx === TAB.COMPONENTS && !libraryRead) {
      libraryRead = true;
      const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
      const i = text.indexOf("Joby S4 propeller motor"), j = text.indexOf("No published efficiency to apply", i);
      const card = i >= 0 && j > i ? text.slice(i, j) : "";
      if (!card) library.push("no Joby card ending in its no-apply reason");
      for (const want of ["Not for sale", "Peak Power 236 kW", "Continuous —", "Mass + inverter 28 kg",
                          "kW/kg + inverter 8.4 kW/kg", "Efficiency —", "Max RPM —"])
        if (card && !card.includes(want)) library.push(`the card lacks "${want}"`);
      if (!/<button[^>]*disabled=""[^>]*>No published efficiency to apply<\/button>/.test(html))
        library.push("its button is not disabled, or does not say why");
      if (/Joby S-4|S-1 SEC/.test(html)) library.push("the old card's name or attribution is still on screen");
      if (!text.includes("except the Joby card, which carries") || !text.includes("figures as the trade press reported them"))
        library.push("the sources line still credits the Joby card to a manufacturer datasheet");
      const src = readFileSync(join(process.cwd(), "src", "Components.jsx"), "utf8");
      if (/notes:"Estimated from S-1 SEC filing|etaSys:0\.94, label:"Joby/.test(src))
        library.push("the old attribution or η_sys 0.94 is still in the library");
      const notes = (src.match(/id:"joby-s4"[\s\S]*?notes:"([^"]*)"/) || [])[1] || "";
      for (const want of ["Flying", "28 June 2023", "not published", "two independent electric motors"])
        if (!notes.includes(want)) library.push(`the card's notes lack "${want}"`);
    }
    /* A verdict about static margin on an aircraft that has none. */
    if (!cap.hasWing && /Too large|Too small/.test(html))
      verdicts.push(`${tag}/${t.file}: renders a static-margin verdict on a wingless layout`);
    /* The CFD checklist. It used to place the rotors with its own fD/2 + 0.2
       formula and fail "Rotor disc clears V-tail laterally" on every tab, and
       later it read a collision list that cannot hold the entries it asked
       for, so its clearance checks could not fail. This gate's own check had
       become unable to fail too: it looked for an emoji that marks.jsx no
       longer uses. The rows are now counted, so a change of markup is a
       failure; validation/vsp-tab.mjs checks what each row says. */
    if (t.idx === TAB.OPENVSP) {
      const rows = [...html.matchAll(/<span[^>]*>([✓✗–])<\/span><\/span><span[^>]*>([^<]*)<\/span><span[^>]*>([^<]*)</g)].map((r) => r.slice(1));
      if (rows.length !== 16) unread.push(`${tag}: ${rows.length} rows`);
      /* A check named after a part the layout does not have must say so. The
         panel used to substitute one aircraft's dimensions -- a 12.67 m wing,
         9.57 deg of sweep, a 3.77 m V-tail -- whenever the real value was 0 or
         NaN, and then PASS wing checks against them on a quadrotor. A green
         tick for a part that does not exist is the same lie as a red cross for
         one that does; it is just quieter. */
      /* The side-by-side has no tail-volume tail (cap.nTail 0: the Tail tab, the CG and the weights read that),
         but it carries NDARC's rotorcraft tail, sized on the rotor and drawn (SR.sbsTail, CHG-141): its tail rows
         measure that tail, and only its wing rows must read n/a. */
      const noWing = !cap.hasWing, noTail = Number(cap.nTail ?? 0) <= 0 && !SR.sbsTail;
      for (const [m, label, detail] of rows) {
        const absent = /^Wing and tail/.test(label) ? noWing && noTail : /^Wing/.test(label) ? noWing : /^V-tail|the tail$/.test(label) && noTail;
        if (absent && (m !== "–" || !/n\/a/.test(detail)))
          phantom.push(`${tag}: "${label}" reads ${m} "${detail.slice(0, 44)}"`);
      }
      const clear = rows.filter(([, label]) => /^Rotor discs clear/.test(label));
      if (clear.length !== 2) unread.push(`${tag}: ${clear.length} clearance rows`);
      for (const [m, label, detail] of clear)
        if ((m === "✗") !== / cuts the /.test(detail)) falseCross.push(`${tag}: ${m} ${label}: "${detail}"`);
      for (const c of aircraftGeometry(params, SR).collisions || [])
        if (c.kind === "pusher-vtail" && !clear.some(([m, label]) => m === "✗" && /tail$/.test(label)))
          falseCross.push(`${tag}: the geometry reports the pusher in the V-tail and no row does`);
    }
    /* V-tail vocabulary on a conventional tail. */
    const convTail = t.idx === TAB.TAIL && CFG.resolveTailType(params, cap) === "conventional";
    if (convTail) convTailTabs++;
    if (convTail && VTAIL_ONLY.test(html))
      tailWording.push(`${tag}/${t.file}: "${html.match(VTAIL_ONLY)[0]}" on a `
        + `${tailTabLabel(cap)} aircraft`);
  }
}
/* ── THE WING-POSITION DIAGNOSIS REACHES THE SCREEN ───────────────────
   autoPositionWing solves for the station that produces targetSM. When it
   cannot, it rebuilds at the station the user asked for and returns
   wingPosConverged:false with wingPosReason - a written explanation of why,
   distinguishing a target above the attainable peak from an SM curve that
   jumps across the target discontinuously. Every one of those fields was
   registered in provenance.js and rendered by NOTHING: grep found them only
   in wingPosition.js and the registry. The Static Margin card meanwhile read
   "target 15%" under a margin that had never been positioned to 15%.

   SM is not monotonic in wing station - aft carries the CG aft but shortens
   the tail arm, so it peaks and falls - so "unreachable" is a real outcome,
   not a solver failure, and the best attainable margin is the useful thing
   to show beside it.

   This is checked BOTH WAYS. A gate that only asserts the banner appears
   would pass just as happily on a tab that always shows it. */
{
  const key = "liftcruise", d = CFG.CONFIG_DEFAULTS[key];
  const base = { ...B, configType: key, powertrain: "battery", nPropHover: d.nRotors,
    vCruise: d.vCruise_ms ?? B.vCruise, tipSpeed: d.tipSpeed_ms ?? B.tipSpeed,
    LD: d.LD_target ?? B.LD, etaHov: d.etaHov ?? B.etaHov, autoPositionWing: true,
    ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  const withDiam = (p) => ({ ...p, propDiam: CFG.solveRotorDiameter(key, p, runSizing)?.propDiam });
  const render = (targetSM) => {
    const params = withDiam({ ...base, targetSM });
    const SR = runSizing(params);
    const html = renderToStaticMarkup(React.createElement(MOD.VTailTab, ctxFor(params, SR)));
    return { SR, html };
  };

  /* 2.0 is far above any attainable margin and is used because it RELIABLY
     puts the solver in the unreachable branch; nothing realistic does, which
     is exactly why this path went unrendered for so long. */
  const bad = render(2.0);
  const good = render(0.15);

  check(bad.SR.wingPosConverged === false && !!bad.SR.wingPosReason,
    "an unreachable static-margin target is reported as unreachable by the engine",
    bad.SR.wingPosConverged === false
      ? `best attainable ${(bad.SR.wingPosBestSM * 100).toFixed(1)}% of MAC`
      : "the engine converged on a 200% target, so this check has no subject");
  check(/data-wing-pos="unreachable"/.test(bad.html),
    "the tail tab RENDERS the wing-position diagnosis when it fires",
    /data-wing-pos="unreachable"/.test(bad.html)
      ? "the reason panel is in the markup"
      : "wingPosReason was computed and nothing put it on screen");
  check(/NOT reached/.test(bad.html),
    "the static-margin card stops claiming a target the wing never reached",
    /NOT reached/.test(bad.html) ? "the subtitle says so" : "the card still reads a bare target");
  check(good.SR.wingPosConverged !== false
        && !/data-wing-pos="unreachable"/.test(good.html)
        && !/NOT reached/.test(good.html),
    "and says none of it when the target IS reached (positive control)",
    good.SR.wingPosConverged !== false
      ? "a 15% target converges and the tab is quiet"
      : "the control case did not converge, so the negative above proves nothing");
}

rmSync(dir, { recursive: true, force: true });

console.log(`  rendered ${rendered} tab x configuration combinations`);
console.log("");
/* EVERY TAB, ONCE (CHG-117). The list is read against TAB, so a tab added to the app and not here fails; and each entry
   against App.jsx, so an entry that renders a different component from the one the app shows at its index fails. */
{
  const named = TABS.map((t) => t.idx), all = Object.entries(TAB);
  const missing = all.filter(([, i]) => !named.includes(i)).map(([k, i]) => `${k} (${i})`);
  const doubled = all.filter(([, i]) => named.filter((x) => x === i).length > 1).map(([k, i]) => `${k} (${i})`);
  const unknown = TABS.filter((t) => !all.some(([, i]) => i === t.idx)).map((t) => t.export);
  check(!missing.length && !doubled.length && !unknown.length, "every tab the app has is rendered here, each by exactly one entry",
    missing.length || doubled.length || unknown.length
      ? `not rendered: ${missing.join(", ") || "none"}; rendered twice: ${doubled.join(", ") || "none"}; no such tab: ${unknown.join(", ") || "none"}`
      : `${all.length} tabs, ${TABS.length} entries`);
  const app = readFileSync(join(process.cwd(), "src", "App.jsx"), "utf8");
  const wrong = TABS.flatMap((t) => {
    const at = app.search(new RegExp(`\\{tab===${t.idx}(?!\\d)&&|display:tab===${t.idx}(?!\\d)\\?`));
    const shown = at < 0 ? null : (/<([A-Z][A-Za-z0-9]*)\b/.exec(app.slice(at)) ?? [])[1];
    return shown === t.export ? [] : [`tab ${t.idx}: App.jsx shows ${shown ?? "nothing found"}, the list renders ${t.export}`];
  });
  check(!wrong.length, "each entry is the component App.jsx renders at that tab's index",
    wrong.length ? wrong.join("; ") : "read at each {tab===N&& and display:tab===N? in App.jsx");
}
check(crashes.length === 0, "every visible tab renders without throwing",
  crashes.length ? crashes.slice(0, 6).join("; ") : `all ${rendered} combinations returned markup`);
check(nanHits.length === 0, "no NaN, undefined or Infinity reaches the screen",
  nanHits.length ? nanHits.slice(0, 8).join("  |  ")
    : "the U.* formatters carry App.jsx's nd_ guard and the raw sites are guarded too");
check(twice.length === 0, "no text saved twice (UTF-8 read as Latin-1) reaches the screen (N-223)",
  twice.length ? twice.slice(0, 6).join("  |  ") : "no capital A circumflex or tilde before a continuation character, and no a-circumflex before a euro sign");
check(verdicts.length === 0, "no verdict is issued about a quantity the layout does not have",
  verdicts.length ? verdicts.join("; ")
    : "a wingless layout is never told its static margin is 'Too large' — with SM NaN both "
    + "comparisons are false and the else-branch fires, which is a false statement, not a gap");
check(unread.length === 0, "the CFD checklist's rows are read on every layout, 16 of them (CHG-040)",
  unread.length ? unread.slice(0, 6).join("; ") : "two of them clearance rows");
check(phantom.length === 0,
  "no check reports a wing or tail dimension on a layout that has neither",
  phantom.length ? phantom.slice(0, 6).join("; ")
    : "every wing row on the multicopter and side-by-side, and every tail row on the multicopter, reads n/a (the "
    + "side-by-side's tail rows measure its sized tail, CHG-141) — the panel "
    + "used to fall back to a 12.67 m span, 9.57 deg sweep and 3.77 m V-tail and pass its wing "
    + "checks against them");
check(falseCross.length === 0,
  "a clearance row is red exactly when it names a disc and the surface it cuts",
  falseCross.length ? falseCross.join("; ")
    : "measured on the drawn bodies, and red wherever the geometry's own list has the pusher in the V-tail");
check(libraryRead && library.length === 0,
  "the component library's Joby card shows what Joby published, and applies nothing (N-146)",
  !libraryRead ? "the component library was not rendered"
    : library.length ? library.join("; ")
    : "236 kW peak and 28 kg with the inverter, as Flying reported them; continuous power, efficiency and speed shown "
    + "as not published; the button disabled and saying why");
check(convTailTabs >= 2 && tailWording.length === 0, "tail content matches the tail the layout actually carries",
  convTailTabs < 2 ? `${convTailTabs} fin-and-stabilator tail tabs rendered, want the hybrid's 2 (battery, turboelectric)`
    : tailWording.length ? tailWording.join("; ")
    : `no dihedral or ruddervator wording on the ${convTailTabs} fin-and-stabilator tail tabs — the tab LABEL `
    + "and the CONTENT both follow resolveTailType");

console.log("");
if (fails) { console.log(`TAB RENDER GATE FAILED: ${fails}`); process.exit(1); }
console.log("TAB RENDER GATE PASSED");
