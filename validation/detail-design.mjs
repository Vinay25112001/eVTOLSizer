/* =====================================================================
   DETAIL DESIGN — the detailed model and its blueprint sheet
   =====================================================================
   The OpenVSP tab's two aircraft views (src/panels/detail3d/) draw the
   sized aircraft in detail and print it on a general-arrangement sheet.
   This gate holds them, on the default design and on every layout the
   app's own layout switch makes from it, to:

     1. THE RULES (engine/detail-design.js, pure):
        - each door at least Type I, 24 x 48 in (14 CFR 29.807(a)(1)), one
          each side; each exit window at least Type IV, 19 x 26 in
          (29.807(a)(4)); as many exits each side as EASA MOC VTOL.2315(a)
          asks (one per unit of four passenger seats), or a flag;
        - the windscreen reaches every sight line AC 29.773 asks for that
          leaves the nose ahead of the door: two panes either side of a
          2.5 in centre post, and the post flagged exactly when it sits
          inside the +/-20 degrees the circular keeps clear;
        - each blade's mean chord the sized solidity gives (sigma pi R / B),
          0.75 taper, 10% root cutout (NASA NDARC decks) and, at 0.75 R,
          blade.js's collective; each spinner 0.1 R with the wetted area
          1.5 pi r^2 (NASA tiltwing deck).
     2. THE MODEL (detail-model.js, built here in Node): a part for every
        sized body, every blade of every rotor, every vertex finite, the
        wheels on the ground, the tilting discs flat in hover and turned in
        cruise.
     3. THE SHEET (engine/blueprint-sheet.js, pure): each dimension line
        prints the number the sizer produced (wingspan, rotor diameter) or
        the drawn model's own extremes (overall length, width, height); one
        standard scale for the three views, each view inside its frame;
        the DWG number of the layout; no null/undefined/NaN; no mass.
     4. RESIZING: a longer wing, a bigger rotor and a longer fuselage each
        move the numbers printed, by what the sizer moved.
     5. THE PANELS AND THE SOURCE: the panels render without a screen and
        load three.js only when shown; the OpenVSP tab mounts each once in
        place of the old views; the pure modules import no three.js.

   Each check was planted to fail (see the CHG-122 record).
   ===================================================================== */
import { writeFileSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { runSizing } from "../src/engine.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { engineInputs } from "../src/lib/designfile.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { beta34Deg } from "../src/engine/blade.js";
import { detailDesign, RULES, spinnerLateralArea } from "../src/engine/detail-design.js";
import { buildSheet, STANDARD_SCALES, VIEW_RECTS, LAYOUT_TITLES, SHEET, posedDiscs } from "../src/engine/blueprint-sheet.js";
import { buildDetailModel, TONES } from "../src/panels/detail3d/detail-model.js";
import { modelPoints } from "../src/panels/detail3d/blueprint-render.js";
import { HIDDEN_FIELDS } from "../src/panels/evtol-build/build-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const IN = 0.0254;                        // the inch, m (exact)
const m2 = (v) => `${(Math.round(v * 100) / 100).toFixed(2)} m`;

/* The app's layout switch (as validation/evtol-cabin-view.mjs makes it). */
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
const make = (p) => {
  const SR = runSizing(engineInputs(p)), geo = aircraftGeometry(p, SR), design = detailDesign(p, SR, geo);
  const key = p.configType || "hybrid", tilt = 90;
  const model = buildDetailModel(geo, design, { tiltDeg: tilt });
  const points = modelPoints(model);
  const sheet = buildSheet(geo, design, { points, layoutKey: key, tiltDeg: tilt });
  return { p, SR, geo, design, model, points, sheet, key };
};
const CASES = Object.fromEntries([["default", DEFAULT_PARAMS], ...KEYS.map((k) => [k, appSwitch(k)])].map(([k, p]) => [k, make(p)]));
const over = (fn) => Object.entries(CASES).map(([k, c]) => [k, fn(c, k)]);
check(`every case draws (the default and the app's ${KEYS.length} layouts)`, failing(over((c) => (c.design.cabin.ok && c.geo.bodies.length > 0) || c.design.cabin.why || "no geometry")).length === 0,
  failing(over((c) => (c.design.cabin.ok && c.geo.bodies.length > 0) || c.design.cabin.why || "no geometry")).join("; "));

/* ── 1. The rules ── */
console.log("1. The rules");
check("each door is at least Type I, 24 x 48 in (14 CFR 29.807(a)(1)), one each side",
  failing(over(({ design: { cabin } }) => {
    const d = cabin.doors;
    return (d.length === 2 && d.some((q) => q.side > 0) && d.some((q) => q.side < 0)
      && d.every((q) => q.x1 - q.x0 >= 24 * IN - 1e-9 && q.z1 - q.z0 >= 48 * IN - 1e-9 && q.rows.length > 3)) || d.map((q) => `${((q.x1 - q.x0) / IN).toFixed(2)}x${((q.z1 - q.z0) / IN).toFixed(2)} in`).join(",");
  })).length === 0);
check("each cabin and exit window is at least Type IV, 19 x 26 in (29.807(a)(4)), in pairs",
  failing(over(({ design: { cabin } }) => {
    const w = cabin.windows.filter((q) => q.kind !== "door window");
    return (w.length % 2 === 0 && w.every((q) => q.x1 - q.x0 >= 19 * IN - 1e-9 && q.z1 - q.z0 >= 26 * IN - 1e-9)) || `${w.length} windows`;
  })).length === 0);
check("exits each side: the door and one Type IV exit per further unit of four passenger seats (EASA MOC VTOL.2315(a)), counted from the seats",
  failing(over(({ design: { cabin } }) => {
    const units = Math.max(1, Math.ceil(cabin.nPassengers / RULES.exitsEachSide.seatsPerUnit));
    const exitsL = 1 + cabin.windows.filter((q) => q.kind === "exit window" && q.side < 0).length, exitsR = 1 + cabin.windows.filter((q) => q.kind === "exit window" && q.side > 0).length;
    return (cabin.exitsRequiredEachSide === units && exitsL === exitsR && exitsL === cabin.exitsEachSide && cabin.exitsEachSide <= units) || `${exitsL}/${exitsR} vs ${units}`;
  })).length === 0);
check("the windscreen: two panes, from the first sight line that leaves the nose to the door's frame, the centre post flagged exactly when inside +/-20 deg",
  failing(over(({ design: { cabin } }) => {
    const ws = cabin.windscreen;
    if (!ws || ws.panes.length !== 2) return "panes";
    const xs = ws.panes.flat(2).map((q) => q[0]);
    const xMin = Math.min(...xs), xMax = Math.max(...xs);
    const flagOk = cabin.postClear === (cabin.postDeg >= RULES.obstruction.clearDeg);
    return (Math.abs(xMin - ws.xFirst) < 0.03 && Math.abs(xMax - ws.xA) < 0.03 && ws.xA < cabin.doors[0].x0 && flagOk) || `x ${xMin.toFixed(3)}..${xMax.toFixed(3)} vs ${ws.xFirst.toFixed(3)}..${ws.xA.toFixed(3)}, flag ${flagOk}`;
  })).length === 0);
check("each blade: mean chord sigma pi R / B, taper 0.75, root cutout 0.10 R, and blade.js's collective at 0.75 R",
  failing(over(({ design, SR }) => {
    let bad = 0, n = 0;
    for (const [, b] of design.blades) {
      n++;
      const cm = (b.sigma * Math.PI * b.R) / b.B, b34 = beta34Deg({ ctSigma: Number(SR.ctSigma), solidity: Number(SR.solidityUsed) || b.sigma });
      const s75 = b.stations.reduce((a, q) => (Math.abs(q.r / b.R - 0.75) < Math.abs(a.r / b.R - 0.75) ? q : a));
      const near = Math.abs(s75.r / b.R - 0.75) < 1e-9;
      if (!(Math.abs(b.cMean - cm) < 1e-12 && Math.abs((b.cRoot + b.cTip) / 2 - cm) < 1e-12 && Math.abs(b.cTip / b.cRoot - 0.75) < 1e-12
        && Math.abs(b.r0 - 0.1 * b.R) < 1e-12 && (b34 == null || !near || Math.abs(s75.thetaDeg - b34) < 1e-9))) bad++;
    }
    return (n > 0 && bad === 0) || `${bad} of ${n}`;
  })).length === 0);
check("each spinner: radius 0.1 R, wetted area 1.5 pi r^2 to 0.5%",
  failing(over(({ design, geo }) => {
    const rs = geo.bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher");
    const bad = rs.filter((b) => { const s = design.spinners.get(b.label); return !s || Math.abs(s.radius - 0.1 * b.radius) > 1e-12 || Math.abs(spinnerLateralArea(s.radius, s.length, 2000) / (1.5 * Math.PI * s.radius ** 2) - 1) > 0.005; });
    return (rs.length > 0 && bad.length === 0) || `${bad.length} of ${rs.length}`;
  })).length === 0);

/* ── 2. The model ── */
console.log("\n2. The model");
check("a part for every sized body (fuselage, surfaces, booms, nacelles, rotors, wheels) and every blade of every rotor",
  failing(over(({ geo, model, design }) => {
    const need = geo.bodies.filter((b) => ["fuselage", "wing", "htail", "vtail", "vfin", "nacelle", "rotor", "pusher", "wheel"].includes(b.kind));
    const names = new Set(model.parts.map((q) => q.name));
    const missing = need.filter((b) => !names.has(b.label ?? b.kind));
    const bladesBad = geo.bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher").filter((b) => { const P = model.parts.find((q) => q.name === b.label); return !P || P.meshes.length !== design.blades.get(b.label).B; });
    return (missing.length === 0 && bladesBad.length === 0) || `missing ${missing.map((b) => b.label).join(",")}; blades ${bladesBad.map((b) => b.label).join(",")}`;
  })).length === 0);
check("every mesh has finite vertices, a tone the renderer knows and its part's id; part ids are unique",
  failing(over(({ model }) => {
    const ids = new Set(model.parts.map((q) => q.id));
    const bad = model.group.children.filter((m) => !TONES.includes(m.userData.tone) || !ids.has(m.userData.partId) || !Array.from(m.geometry.attributes.position.array).every(Number.isFinite));
    return (ids.size === model.parts.length && bad.length === 0) || `${bad.length} meshes`;
  })).length === 0);
/* the lowest point of a mesh, metres above the ground (three.js y is height above geo.gear.zGround) */
const lowY = (m) => { const a = m.geometry.attributes.position.array; let y = Infinity; for (let i = 1; i < a.length; i += 3) y = Math.min(y, a[i]); return y; };
check("the aircraft stands on its wheels (on a skid gear, its two skids): every tyre or skid touches the ground plane to 0.5 mm and nothing goes below it",
  failing(over(({ model, geo }) => {
    if (geo.gear?.kind === "skids") {   // CHG-138: no tyre; the skids are the feet
      const feet = model.group.children.filter((m) => /^Skid [12]$/.test(m.userData.part ?? ""));
      const off = feet.filter((m) => Math.abs(lowY(m)) > 5e-4), under = model.group.children.filter((m) => lowY(m) < -5e-4);
      return (feet.length === 2 && off.length === 0 && under.length === 0) || `${feet.length} skids, ${off.length} off the ground, ${under.length} below it`;
    }
    const tyres = model.group.children.filter((m) => m.userData.kind === "wheel" && m.userData.tone === "dark");
    const off = tyres.filter((m) => Math.abs(lowY(m)) > 5e-4), under = model.group.children.filter((m) => lowY(m) < -5e-4);
    return (tyres.length > 0 && off.length === 0 && under.length === 0) || `${tyres.length} tyres, ${off.length} off the ground, ${under.length} below it`;
  })).length === 0);
check("the tilting discs lie flat in hover and are turned to the flight path in cruise; the rest do not move; the sheet's discs sit where the model drew each rotor",
  failing(over(({ geo, model }) => {
    const h = posedDiscs(geo, 0), c = posedDiscs(geo, 90);
    const off = c.filter((d, i) => { const m = model.discs[i]; return !m || m.label !== d.label || [0, 1, 2].some((j) => Math.abs(m.centre[j] - d.centre[j]) > 1e-9 || Math.abs(m.normal[j] - d.normal[j]) > 1e-9); });
    if (off.length) return `sheet vs model: ${off.map((d) => d.label).join(",")}`;
    const bad = h.filter((d, i) => {
      const e = c[i];
      if (d.kind === "pusher") return Math.abs(d.normal[0] - 1) > 1e-9;
      if (Math.abs(d.normal[2] - 1) > 1e-9) return true;
      return d.tilting ? Math.abs(e.normal[2]) > 1e-6 : Math.abs(e.normal[2] - 1) > 1e-9;
    });
    return bad.length === 0 || bad.map((d) => d.label).join(",");
  })).length === 0);

/* ── 3. The sheet ── */
console.log("\n3. The sheet");
const dimOf = (s, id) => s.dims.find((d) => d.id === id);
/* The sheet's words in reading order: each text element's content, the wrapped lines joined by a space. */
const svgText = (svg) => svg.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
check("WINGSPAN prints the sized span (geometry.js, = SR.bWing), in the front and top views",
  failing(over(({ geo, sheet, SR }) => {
    const w = geo.bodies.find((b) => b.kind === "wing");
    if (!w) return (!dimOf(sheet, "wingspan") && !!dimOf(sheet, "overall-width")) || "a wingless layout printed a span";
    return (Math.abs(w.span - SR.bWing) < 1e-9 && ["wingspan", "wingspan-top"].every((id) => dimOf(sheet, id)?.text === `WINGSPAN: ${m2(w.span)}` && sheet.svg.includes(`WINGSPAN: ${m2(w.span)}`))) || `${dimOf(sheet, "wingspan")?.text} vs ${w.span}`;
  })).length === 0);
check("ROTOR DIAMETER prints twice the sized rotor radius (= the sized diameter)",
  failing(over(({ sheet, geo, p }) => {
    const r = geo.bodies.find((b) => b.kind === "rotor"), d = dimOf(sheet, "rotor-diameter");
    return (d && Math.abs(2 * r.radius - Number(p.propDiam)) < 1e-6 && d.text === `ROTOR DIAMETER: ${m2(2 * r.radius)}` && sheet.svg.includes(d.text)) || `${d?.text} vs ${2 * r.radius}`;
  })).length === 0);
check("OVERALL LENGTH and HEIGHT print the drawn model's own extremes, ground to top",
  failing(over(({ sheet, points, geo }) => {
    const xs = points.map((q) => q[0]), zs = points.map((q) => q[2]);
    const L = Math.max(...xs) - Math.min(...xs), H = Math.max(...zs) - geo.gear.zGround;
    return (dimOf(sheet, "overall-length").text === `OVERALL LENGTH: ${m2(L)}` && dimOf(sheet, "height").text === `HEIGHT: ${m2(H)}`) || `${dimOf(sheet, "overall-length").text} vs ${L}`;
  })).length === 0);
check("ROTOR SPACING, where printed, is the lateral distance between two neighbouring rotor columns on one side, taken in the front row (centres within a rotor radius fore and aft) when that row has two columns",
  failing(over(({ sheet, geo }) => {
    const d = dimOf(sheet, "rotor-spacing");
    if (!geo.bodies.some((b) => b.kind === "wing")) return true;
    const lift = posedDiscs(geo, 90).filter((q) => q.kind === "rotor");
    const x0 = Math.min(...lift.map((q) => q.centre[0])), tol = Math.max(...lift.map((q) => q.radius));
    const ys = (ds) => [...new Set(ds.filter((q) => q.centre[1] < -0.05).map((q) => +q.centre[1].toFixed(3)))].sort((a, b) => b - a);
    const row = ys(lift.filter((q) => q.centre[0] <= x0 + tol)), use = row.length >= 2 ? row : ys(lift);
    if (use.length < 2) return !d || `printed ${d.text} with one column`;
    return (d && d.text === `ROTOR SPACING: ${m2(use[0] - use[1])}`) || `${d?.text} vs ${m2(use[0] - use[1])}`;
  })).length === 0);
check("the tilting rotors are labelled in the pose drawn: the hover sheet says HOVER POSE, the cruise sheet CRUISE POSE",
  [CASES.default, CASES.tiltrotor].filter(Boolean).every((c) => {
    const hov = buildSheet(c.geo, c.design, { points: c.points, layoutKey: c.key, tiltDeg: 0 });
    const cr = svgText(c.sheet.svg), hv = svgText(hov.svg);
    return /TILTING ROTORS \(CRUISE POSE\)/.test(cr) && /TILTING ROTORS \(HOVER POSE\)/.test(hv) && !/CRUISE POSE/.test(hv);
  }));
check("one standard scale for the three views; each view's drawing inside its frame on the sheet",
  failing(over(({ sheet }) => {
    if (!STANDARD_SCALES.includes(sheet.N) || ["top", "front", "side"].some((v) => sheet.views[v].k !== 1000 / sheet.N)) return `scale 1:${sheet.N}`;
    const out = ["top", "front", "side", "iso"].filter((v) => {
      const V = sheet.views[v], b = sheet.bounds[v], R = VIEW_RECTS[v];
      const x0 = V.cxm + (b.s0 - V.sc) * V.k, x1 = V.cxm + (b.s1 - V.sc) * V.k, y0 = V.cym - (b.t1 - V.tc) * V.k, y1 = V.cym - (b.t0 - V.tc) * V.k;
      return x0 < R.x - 1e-6 || x1 > R.x + R.w + 1e-6 || y0 < R.y - 1e-6 || y1 > R.y + R.h + 1e-6;
    });
    /* and the next larger standard scale would not have fitted */
    const i = STANDARD_SCALES.indexOf(sheet.N), larger = i > 0 ? 1000 / STANDARD_SCALES[i - 1] : Infinity;
    const fitsLarger = ["top", "front", "side"].every((v) => { const R = VIEW_RECTS[v], b = sheet.bounds[v]; return (b.s1 - b.s0) * larger <= R.w - R.pad[0] - R.pad[2] && (b.t1 - b.t0) * larger <= R.h - R.pad[1] - R.pad[3]; });
    return (out.length === 0 && !fitsLarger) || `outside: ${out.join(",")}${fitsLarger ? "; a larger scale fits" : ""}`;
  })).length === 0);
check("the title block names the layout and its drawing number; every label stands on the sheet",
  failing(over(({ sheet, key }) => {
    const T = LAYOUT_TITLES[key];
    const off = sheet.callouts.filter((c) => c.lx == null || c.lx < SHEET.frame || c.lx > SHEET.w - SHEET.frame || c.ly < SHEET.frame || c.ly > SHEET.h - SHEET.frame);
    const words = svgText(sheet.svg);
    return (words.includes(T.dwg) && words.includes(`AIRCRAFT CONFIGURATION: ${T.name}`) && words.includes(`SCALE: 1:${sheet.N}`) && off.length === 0) || `${off.length} labels off`;
  })).length === 0);
const BAD = /\b(null|undefined|NaN|Infinity)\b/;
check("no null, undefined, NaN or Infinity anywhere in the sheet; no mass, no hidden field",
  failing(over(({ sheet }) => {
    const t = sheet.svg.replace(/<[^>]+>/g, " ");
    const hidden = HIDDEN_FIELDS.filter((f) => new RegExp(`\\b${f}\\b`).test(t));
    return (!BAD.test(sheet.svg) && !/\bkg\b|MTOW|MASS/i.test(t) && hidden.length === 0) || `${BAD.exec(sheet.svg)?.[0] ?? ""} ${hidden.join(",")}`;
  })).length === 0);

/* ── 4. Resizing ── */
/* The fuselage skin's stations along the body, back in geo x (x = cx - X, detail-model.js's frame). */
const skinX = (model) => Array.from(model.parts.find((q) => q.name === "Fuselage").meshes[0].geometry.attributes.position.array).filter((v, i) => i % 3 === 0).map((X) => model.cx - X);
console.log("\n4. Resizing");
{
  const base = CASES.default, w0 = base.geo.bodies.find((b) => b.kind === "wing");
  const wide = make({ ...DEFAULT_PARAMS, AR: DEFAULT_PARAMS.AR * 1.2 }), w1 = wide.geo.bodies.find((b) => b.kind === "wing");
  check("a 20% higher aspect ratio: the printed wingspan is the new sized span, and it grew",
    w1.span > w0.span * 1.05 && dimOf(wide.sheet, "wingspan").text === `WINGSPAN: ${m2(w1.span)}` && Math.abs(w1.span - wide.SR.bWing) < 1e-9, `${dimOf(base.sheet, "wingspan").text} -> ${dimOf(wide.sheet, "wingspan").text}`);
  const big = make({ ...DEFAULT_PARAMS, propDiam: +(DEFAULT_PARAMS.propDiam * 1.1).toFixed(3) });
  check("a 10% bigger rotor: the printed diameter, the drawn discs and the spinners follow it",
    dimOf(big.sheet, "rotor-diameter").text === `ROTOR DIAMETER: ${m2(big.p.propDiam)}` && big.sheet.discs.every((d) => d.kind !== "rotor" || Math.abs(2 * d.radius - big.p.propDiam) < 1e-6)
    && [...big.design.spinners.values()].some((s) => Math.abs(s.radius - 0.05 * big.p.propDiam) < 1e-9), dimOf(big.sheet, "rotor-diameter").text);
  const longer = make({ ...DEFAULT_PARAMS, fusLen: DEFAULT_PARAMS.fusLen + 0.5 });
  const f0 = base.geo.bodies.find((b) => b.kind === "fuselage"), f1 = longer.geo.bodies.find((b) => b.kind === "fuselage");
  check("a fuselage 0.5 m longer: the title block's fuselage length is the new one, 0.5 m more, and the model's skin follows",
    Math.abs((f1.x1 - f1.x0) - (f0.x1 - f0.x0) - 0.5) < 1e-9 && longer.sheet.svg.includes(`FUSELAGE ${m2(f1.x1 - f1.x0)}`)
    && [[longer, f1], [base, f0]].every(([c, f]) => { const xs = skinX(c.model); return Math.abs(Math.min(...xs) - f.x0) < 1e-3 && Math.abs(Math.max(...xs) - f.x1) < 1e-3; }),
    `${m2(f0.x1 - f0.x0)} -> ${m2(f1.x1 - f1.x0)}`);
}

/* ── 5. The panels and the source ── */
console.log("\n5. The panels and the source");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".detail-design-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { DetailViewer, BlueprintSheet } from ${abs("src/panels/detail3d/DetailPanels.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
{
  const c = CASES.default;
  let a = "", b = "", err = "";
  try { a = renderToStaticMarkup(React.createElement(MOD.DetailViewer, { params: c.p, SR: c.SR })); b = renderToStaticMarkup(React.createElement(MOD.BlueprintSheet, { params: c.p, SR: c.SR })); } catch (e) { err = e.message; }
  check("both panels render without a screen, waiting for it, with no null/undefined/NaN", !err && /Loading the detailed model/.test(a) && /Drawing the blueprint sheet/.test(b) && !BAD.test(a + b), err);
}
const THREE_STATIC = /(\bfrom\s*|\bimport\s*)["']three(\/|["'])/;     // import ... from "three", import "three"; not import("...")
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const panel = strip(read("src/panels/detail3d/DetailPanels.jsx")), vsp = strip(read("src/tabs/OpenVSPTab.jsx"));
check("the panels load three.js only when shown: no static import of it, the scene and the renderer imported on demand",
  !THREE_STATIC.test(panel) && /import\("\.\/detail-scene\.js"\)/.test(panel) && /import\("\.\/blueprint-render\.js"\)/.test(panel) && !/from\s+"\.\/(detail-scene|blueprint-render|detail-model|line-render)\.js"/.test(panel));
check("the OpenVSP tab mounts the detailed view and the blueprint sheet once each, in place of the old layout view and four-up",
  (vsp.match(/<DetailViewer /g) || []).length === 1 && (vsp.match(/<BlueprintSheet /g) || []).length === 1 && !/<Aircraft3DView\b|<Aircraft3D\b/.test(vsp)
  && vsp.indexOf("<DetailViewer ") < vsp.indexOf("<MissionAnimation ") && vsp.indexOf("<MissionAnimation ") < vsp.indexOf("<BlueprintSheet "));
check("the sizing rules and the sheet are pure: engine/detail-design.js and engine/blueprint-sheet.js import no three.js and no panel",
  ["src/engine/detail-design.js", "src/engine/blueprint-sheet.js"].every((f) => { const s = strip(read(f)); return !THREE_STATIC.test(s) && !/panels\//.test(s); }));
check("nothing in the sizing imports the detail modules",
  ["src/engine.js", "src/engine/geometry.js", "src/engine/mesh.js"].every((f) => !/detail-design|blueprint-sheet|detail3d/.test(strip(read(f)))));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
