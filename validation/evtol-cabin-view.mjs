/* =====================================================================
   EVTOL CABIN — seats, doors, glass and the floor in the sized fuselage
   =====================================================================
   The cabin view (src/panels/evtol-cabin/) sits in the Build eVTOL tab
   after the powertrain view. This gate holds it to, on the default
   design, on every layout the app's own layout switch makes from it, on
   the coaxial multicopter, and on four and on one occupant:

     1. THE HULL (pure): build-plan.js hullSectionAt is the skin the Build
        lab draws: every point of every ring evtol-parts.js loftRings lofts
        lies on its section (|y/a|^e + |dz/b|^e = 1).
     2. THE CABIN (cabin-plan.js, pure), recomputed here with finer
        sampling than the plan's own:
        - the pilot front right and the baggage alongside, rows of two
          behind (Silva et al., VFS Forum 2024), and the build places the
          odd front seat on the right;
        - an exit each side for every seat (14 CFR 27.807(a)(1)); each
          opening's sill and head against the skin; the 19-by 26-inch
          ellipse (27.807(b)(1)) against each opening, sampled 25 times as
          finely;
        - what an upward door's swing meets: each part's closest approach
          is a real point of the swing, at least as close as a brute-force
          sweep 2.5 times finer in angle and twice along and down the door
          finds, and the door slides exactly when a part comes within the
          clearance;
        - the crush depth under each seat, down to the skin under the
          seat's whole footprint or to the pack's top;
        - the pack box and each seat against the skin;
        - the pack's zone and the load factors of MOC VTOL.2325(a)(4) as
          read in EASA's text, each load = n × W_bat × g0.
     3. THE PANEL, RENDERED (the real CabinView.jsx): every figure in its
        row, no null/undefined/NaN, the F-13 caveat above the figures and
        the F-13 mark on exactly the rows that rest on the battery mass;
        SI pages with no imperial figure and imperial pages with no metric
        one (a load factor's "g" is not grams); notices for a sizing that
        has not converged and a layout the build does not know; analysis
        only: nothing changes the sizing result.
     4. SOURCE: allowlisted imports; the plan reads the sizing only through
        csr() and hands it to the build plan; the panel reads no sizing
        field and works out no number; the scene follows reduced motion;
        nothing in the sizing imports the plan; mounted once in the Build
        eVTOL tab after the powertrain and before the flight.

   Each check was planted to fail (see the CHG-071 record).
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { runSizing } from "../src/engine.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { engineInputs } from "../src/lib/designfile.js";
import { makeUnits } from "../src/lib/display-units.js";
import { convertDisplay } from "../src/lib/units.js";
import { PACK_LOAD_FACTORS } from "../src/engine/battery-thermal.js";
import { cabinAdequacy } from "../src/engine/cabin.js";
import { buildPlan, sectionAt, hullSectionAt } from "../src/panels/evtol-build/build-plan.js";
import { loftRings } from "../src/panels/evtol-build/evtol-parts.js";
import * as C from "../src/panels/evtol-cabin/cabin-plan.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ");
const BAD = /\b(null|undefined|NaN|Infinity)\b/;
const failing = (rows) => rows.filter(([, v]) => v !== true).map(([k, v]) => `${k}: ${v}`);
const fx = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const shown = (v, dp, unit, sys) => { const c = convertDisplay(fx(v, dp), unit, sys); return `${c.value}${c.unit ? ` ${c.unit}` : ""}`; };
const G0 = 9.80665;                       // standard gravity, m/s² (exact by definition)
const IN = 0.0254;                        // the inch, m (exact)

/* The app's layout switch (as validation/evtol-pack-view.mjs makes it). */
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
const CASES = Object.fromEntries([
  ["default", DEFAULT_PARAMS], ...KEYS.map((k) => [k, appSwitch(k)]),
  ["coaxial", { ...DEFAULT_PARAMS, configType: "multicopter", nPropHover: 8, rotorArrangement: "coaxial" }],
  ["four", { ...DEFAULT_PARAMS, nOccupants: 4 }],
  ["one", { ...DEFAULT_PARAMS, nOccupants: 1 }],
].map(([k, p]) => { const SR = runSizing(engineInputs(p)), frozen = JSON.stringify(SR);   /* frozen before any plan sees it */
  return [k, { p, SR, frozen, bp: buildPlan(p, SR), si: C.cabinPlan(p, SR, "SI"), imp: C.cabinPlan(p, SR, "IMP") }]; }));
const LIVE = Object.fromEntries(Object.entries(CASES).filter(([, c]) => c.si.ready));
const over = (cases, fn) => Object.entries(cases).map(([k, c]) => [k, fn(c, k)]);
check("every case draws a cabin (the default, the app's layouts, the coaxial multicopter, four occupants and one)",
  Object.keys(LIVE).length === Object.keys(CASES).length, Object.entries(CASES).filter(([, c]) => !c.si.ready).map(([k, c]) => `${k}: ${c.si.kind}`).join(", "));

/* The skin, written here from its definition: the superellipse through the section's width, height, centre and exponent. */
const sec = (fus, x) => hullSectionAt(fus, x);
const bottomOf = (s, y) => { const a = s.w / 2, u = Math.min(1, Math.abs(y) / a); return s.zc - (s.h / 2) * (1 - u ** s.e) ** (1 / s.e); };
const halfAt = (s, z) => { const b = s.h / 2, u = Math.min(1, Math.abs(z - s.zc) / b); return (s.w / 2) * (1 - u ** s.e) ** (1 / s.e); };
const outBy = (fus, x, y, z) => {
  const s = sec(fus, x), a = s.w / 2, b = s.h / 2, ay = Math.abs(y), dz = Math.abs(z - s.zc);
  if ((ay / a) ** s.e + (dz / b) ** s.e <= 1) return 0;
  return Math.max(0, Math.min(ay < a ? dz - (s.zc - bottomOf(s, ay)) : Infinity, dz < b ? ay - halfAt(s, z) : Infinity));
};

/* ── 1. The hull ── */
console.log("1. The hull");
check("every point of every ring the Build lab lofts lies on hullSectionAt's section at that ring (|y/a|^e + |dz/b|^e = 1 to 1e-6)",
  failing(over(LIVE, (c) => {
    const fus = c.bp.fuselage, y0 = fus.y ?? 0;
    let worst = 0, rings = 0;
    for (const r of loftRings(fus, { around: 64 })) {
      const fits = [r.x - 1e-9, r.x, r.x + 1e-9].map((x) => sec(fus, x)).some((s) => s.w > 1e-6 && s.h > 1e-6
        && r.pts.every(([, y, z]) => Math.abs(Math.abs((y - y0) / (s.w / 2)) ** s.e + Math.abs((z - s.zc) / (s.h / 2)) ** s.e - 1) < 1e-6));
      const s = sec(fus, r.x);
      if (s.w > 1e-6 && s.h > 1e-6) { rings++; if (!fits) worst++; }
    }
    return (rings > 20 && worst === 0) || `${worst} of ${rings} rings off`;
  })).length === 0);

/* ── 2. The cabin ── */
console.log("\n2. The cabin");
const D = C.DRAWN;
check("the build places the odd front seat on the right, and the plan seats the pilot there with the baggage alongside (Silva et al.); one seat sits on the centreline",
  failing(over(LIVE, (c) => {
    const s = c.bp.seats, n = s.length, x0 = Math.min(...s.map((q) => q.x)), front = s.filter((q) => q.x === x0);
    const pl = c.si, pilot = pl.seats.filter((q) => q.role === "pilot");
    const want = n === 1 ? 0 : 0.27;
    const frontOk = n % 2 === 1 ? front.length === 1 && front[0].y === want : front.length === 2 && front.some((q) => q.y === 0.27);
    const bagOk = n > 1 && n % 2 === 1 ? pl.baggage && pl.baggage.x === x0 && pl.baggage.y === -0.27 : pl.baggage === null;
    return (frontOk && bagOk && pilot.length === 1 && pilot[0].x === x0 && pilot[0].y === want && s.filter((q) => q.x !== x0).every((q) => Math.abs(Math.abs(q.y) - 0.27) < 1e-12)) || `${n} seats, front ${front.map((q) => q.y).join("/")}`;
  })).length === 0, `seats: ${over(LIVE, (c) => c.bp.seats.length).map(([k, n]) => `${k} ${n}`).join(", ")}`);
check("an exit each side for every seat: each seat's row lies within a door's span on the right and on the left (14 CFR 27.807(a)(1))",
  failing(over(LIVE, (c) => {
    const pl = c.si, ok = pl.seats.every((s) => [1, -1].every((side) => pl.doors.some((d) => d.side === side && s.x >= d.x0 - D.postW / 2 - 1e-9 && s.x <= d.x1 + D.postW / 2 + 1e-9)));
    return (ok && pl.everyone === true && pl.rows.find((r) => r.key === "eachSide").text === "yes") || "no";
  })).length === 0);
check("each opening runs from the highest floor to the lowest roof rail over its span (sampled every 2 cm here), and its width is the span less the beams",
  failing(over(LIVE, (c) => (c.si.doors.every((d) => {
    const n = Math.max(2, Math.ceil((d.x1 - d.x0) / 0.02)), at = Array.from({ length: n + 1 }, (_, i) => sec(c.bp.fuselage, d.x0 + ((d.x1 - d.x0) * i) / n));
    const sill = Math.max(...at.map((s) => s.bottom + 0.3)), head = Math.min(...at.map((s) => s.top - D.roofRail));
    return Math.abs(sill - d.sill) < 0.005 && Math.abs(head - d.head) < 0.005 && Math.abs(d.height - (d.head - d.sill)) < 1e-12 && Math.abs(d.width - (d.x1 - d.x0)) < 1e-12;
  })) || "off")).length === 0);
/* The ellipse in a rounded opening, sampled 3600 times round (the plan: 144). */
const fitsHere = (w, h, rc, a, b) => {
  for (let i = 0; i < 3600; i++) {
    const t = (i / 3600) * 2 * Math.PI, x = Math.abs(a * Math.cos(t)), y = Math.abs(b * Math.sin(t));
    if (x > w / 2 + 1e-12 || y > h / 2 + 1e-12) return false;
    const dx = x - (w / 2 - rc), dy = y - (h / 2 - rc);
    if (dx > 0 && dy > 0 && Math.hypot(dx, dy) > rc + 1e-12) return false;
  }
  return true;
};
const gaugeHere = (w, h, rc) => (fitsHere(w, h, rc, 19 * IN / 2, 26 * IN / 2) ? "upright" : fitsHere(w, h, rc, 26 * IN / 2, 19 * IN / 2) ? "on its side" : null);
check("the exit ellipse is 19 by 26 inches, and the plan's test agrees with a 25-times-finer one on known openings",
  Math.abs(C.EXIT_ELLIPSE_M[0] - 19 * IN) < 1e-15 && Math.abs(C.EXIT_ELLIPSE_M[1] - 26 * IN) < 1e-15
  && [[19 * IN + 1e-4, 26 * IN + 1e-4, 0], [0.70, 19 * IN - 0.001, 0], [0.70, 0.50, 0], [0.50, 0.70, 0.10], [0.49, 0.67, 0.2], [0.6, 0.6, 0.3], [0.45, 0.9, 0]]
    .every(([w, h, rc]) => C.ellipseFits(w, h, rc) === gaugeHere(w, h, rc)),
  [[19 * IN + 1e-4, 26 * IN + 1e-4, 0], [0.70, 19 * IN - 0.001, 0], [0.70, 0.50, 0]].map(([w, h, rc]) => C.ellipseFits(w, h, rc)).join(" / "));
check("every opening's gauge as a 25-times-finer test finds it, and the row says whether every opening admits it",
  failing(over(LIVE, (c) => (c.si.doors.every((d) => d.gauge === gaugeHere(d.width, d.height, Math.min(D.cornerR, d.width / 2, d.height / 2)))
    && c.si.gaugeOk === c.si.doors.every((d) => d.gauge) && c.si.rows.find((r) => r.key === "gauge").text.startsWith(c.si.gaugeOk ? "yes" : "no")) || "off")).length === 0);
/* The upward swing by brute force, 1° at a time and 25 × 21 points over the door (the plan: 2.5° and 13 × 11, then refined):
   each part's closest approach over the door above its sill plus the clearance, the door written here from its hinge. */
const sweep = (d, obs, m = D.margin) => {
  const best = new Map(obs.map((o) => [o.name, Infinity]));
  for (let deg = 5; deg <= D.openDeg + 1e-9; deg += 1) {
    const a = (deg * Math.PI) / 180;
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 20; j++) {
      const x = d.x0 + ((d.x1 - d.x0) * i) / 24, s = (d.hingeZ - d.sill) * (j / 20);
      const y = d.side * (d.hingeY + s * Math.sin(a)), z = d.hingeZ - s * Math.cos(a);
      if (z < d.sill + m) continue;
      for (const o of obs) { const v = o.dist(x, y, z); if (v < best.get(o.name)) best.set(o.name, v); }
    }
  }
  return best;
};
{
  let beat = 0, near = 0;
  const R = over(LIVE, (c) => { const obs = C.obstacles(c.bp.geo.bodies || []), bad = [];
    for (const d of c.si.doors) {
      const brute = sweep(d, obs), dist = Object.fromEntries(obs.map((o) => [o.name, o.dist]));
      if (d.swing.length !== obs.length) bad.push(`${d.name}: ${d.swing.length} of ${obs.length} parts`);
      for (const s of d.swing) {
        const p = s.at && [d.x0 + (d.x1 - d.x0) * s.at[1], d.side * (d.hingeY + (d.hingeZ - d.sill) * s.at[2] * Math.sin((s.at[0] * Math.PI) / 180)), d.hingeZ - (d.hingeZ - d.sill) * s.at[2] * Math.cos((s.at[0] * Math.PI) / 180)];
        const real = p && s.at[0] >= 5 && s.at[0] <= D.openDeg && p[2] >= d.sill + D.margin && Math.abs(dist[s.name](...p) - s.d) < 1e-12;
        const b = brute.get(s.name);
        if (!real) bad.push(`${d.name}/${s.name}: not a point of the swing`);
        if (b <= D.margin + 0.25) { near++; if (!(s.d <= b + 0.002)) bad.push(`${d.name}/${s.name}: ${s.d.toFixed(3)} vs brute ${b.toFixed(3)}`); else if (s.d < b - 0.002) beat++; }
      }
      const want = d.swing.filter((s) => s.d <= D.margin).map((s) => s.name);
      if (JSON.stringify(d.blockers) !== JSON.stringify(want) || d.kind !== (want.length ? "sliding" : "upward")) bad.push(`${d.name}: blockers or kind`);
    }
    return bad.length === 0 || bad.slice(0, 2).join("; "); });
  check("each part's closest approach to an upward door's swing is a real point of it, at least as close as a 1°, 25 × 21 brute force finds (to 2 mm), and a door slides aft exactly when a part comes within the clearance",
    failing(R).length === 0, failing(R).slice(0, 2).join(" | ") || `${near} close approaches, ${beat} closer than the brute force; ${over(LIVE, (c) => c.si.doors.filter((d) => d.kind === "sliding").length).map(([k, n]) => `${k} ${n}`).join(", ")} sliding`);
  const d = LIVE.default, bodies = d.bp.geo.bodies, wing = bodies.find((b) => b.kind === "wing"), rotor = bodies.find((b) => b.kind === "rotor");
  const obs = C.obstacles(bodies), hitBy = (nm, p) => obs.find((o) => o.name === nm).dist(...p) <= 0;
  check("the obstacles: the wing at its root mid-chord, a rotor at its hub and a point 1 m above it",
    hitBy("the wing", [wing.x + wing.rootChord / 2, wing.y ?? 0, wing.z]) && hitBy(`the disc of ${rotor.label}`, [rotor.x, rotor.y, rotor.z]) && !hitBy(`the disc of ${rotor.label}`, [rotor.x, rotor.y, rotor.z + 1]));
}
/* The skin under a seat's footprint: every centimetre fore and aft, nine points across (the plan: 5 cm, the two edges). */
const skinUnderHere = (fus, s) => { let z = -Infinity;
  for (let i = 0; i <= 50; i++) { const x = s.x - D.seatD / 2 + (D.seatD * i) / 50, q = sec(fus, x);
    for (let j = 0; j <= 8; j++) z = Math.max(z, bottomOf(q, s.y - D.seatW / 2 + (D.seatW * j) / 8)); }
  return z; };
check("the crush depth under each seat: floor underside down to the skin under the whole footprint, or to the pack's top where the seat is over the pack (within 3 mm of a finer survey)",
  failing(over(LIVE, (c) => { const pk = c.bp.pack, top = pk.z + pk.h / 2;
    return c.si.seats.every((s) => { const ov = Math.abs(s.x - pk.x) < (D.seatD + pk.l) / 2 && Math.abs(s.y - pk.y) < (D.seatW + pk.w) / 2;
      const z = skinUnderHere(c.bp.fuselage, s), dep = Math.max(0, s.floorZ - D.floorT - (ov ? Math.max(z, top) : z));
      return s.overPack === ov && Math.abs(s.depth - dep) < 0.003; }) || c.si.seats.map((s) => s.depth.toFixed(3)).join("/"); })).length === 0,
  `default ${LIVE.default.si.seats.map((s) => s.depth.toFixed(2)).join(" / ")} m; multicopter ${(LIVE.multicopter?.si.seats || []).map((s) => s.depth.toFixed(2)).join(" / ")} m`);
const boxOutHere = (fus, b) => { let m = 0;
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 8; j++) for (let k = 0; k <= 4; k++)
    m = Math.max(m, outBy(fus, b.x - b.l / 2 + (b.l * i) / 40, b.y - b.w / 2 + (b.w * j) / 8, b.zLow + ((b.zHigh - b.zLow) * k) / 4));
  return m; };
{
  const R = over(LIVE, (c) => { const pk = c.bp.pack, fus = c.bp.fuselage, rowOf = (k) => c.si.rows.find((r) => r.key === k).text;
    const po = boxOutHere(fus, { x: pk.x, y: pk.y, l: pk.l, w: pk.w, zLow: pk.z - pk.h / 2, zHigh: pk.z + pk.h / 2 });
    const so = c.si.seats.map((s) => boxOutHere(fus, { x: s.x, y: s.y, l: D.seatD, w: D.seatW, zLow: s.floorZ - D.floorT, zHigh: s.floorZ - D.floorT }));
    const pOk = po < 0.004 ? rowOf("packSkin") === "inside" : po > 0.006 && (m => m && Math.abs(+m[1] - po) < 0.01)(/by up to ([\d.]+) m/.exec(rowOf("packSkin")));
    const out = so.map((v, i) => [i + 1, v]).filter(([, v]) => v >= 0.005);
    const sOk = out.length === 0 ? rowOf("seatSkin") === "inside" : new RegExp(`^seats? ${out.map(([i]) => i).join(".*")}`).test(rowOf("seatSkin"));
    return (pOk && sOk) || `pack ${po.toFixed(3)} "${rowOf("packSkin")}", seats ${so.map((v) => v.toFixed(3)).join("/")} "${rowOf("seatSkin")}"`; });
  const G = over(LIVE, (c) => { const fus = c.bp.fuselage; let n = 0, bad = 0, below = 0;
    for (let i = 1; i <= 7; i++) { const x = fus.x0 + ((fus.x1 - fus.x0) * i) / 8, s = sec(fus, x), a = s.w / 2, b = s.h / 2;
      for (let j = 0; j <= 12; j++) for (let k = 0; k <= 12; k++) {
        const y = -(a + 0.3) + ((2 * a + 0.6) * j) / 12, z = s.zc - b - 0.3 + ((2 * b + 0.6) * k) / 12, p = C.outsideBy(fus, x, y, z), q = outBy(fus, x, y, z);
        n++; if (z < s.zc - b) below++; if (!(p === q || Math.abs(p - q) < 1e-9)) bad++;
      } }
    return (bad === 0 && below > 0) || `${bad} of ${n} points off`; });
  check("outsideBy is the distance it defines, at every point of a 13 × 13 grid reaching 0.3 m beyond the skin on every side (below the keel, beside the sides, past the corners) at 7 stations of every case",
    failing(G).length === 0, failing(G).slice(0, 2).join(" | "));
  check("the pack box and each seat against the skin, surveyed 4 times as finely: inside, or through by the depth shown (within 1 cm)",
    failing(R).length === 0, failing(R).slice(0, 2).join(" | ") || over(LIVE, (c) => c.si.rows.find((r) => r.key === "packSkin").text).filter(([, t]) => t !== "inside").map(([k, t]) => `${k}: ${t}`).join(", "));
}
/* MOC SC-VTOL Issue 2, MOC VTOL.2325(a)(4), as read in EASA's text: the rear factor in other areas was not on the page read. */
const MOC = { cabin: { up: 4, fwd: 16, side: 8, down: 20, aft: 1.5 }, adjacent: { up: 1.5, fwd: 12, side: 6, down: 12, aft: 1.5 }, other: { up: 1.5, fwd: 4, side: 2, down: 4 } };
check("the energy-storage load factors are MOC VTOL.2325(a)(4)'s: in the cabin, above or adjacent to it, and in other areas",
  Object.entries(MOC).every(([z, f]) => Object.entries(f).every(([k, n]) => PACK_LOAD_FACTORS[z][k] === n)));
check("the pack's zone as drawn: under the cabin's span and below the floor is adjacent, above the floor's line is in the cabin, clear of the span is other; each load is n × W_bat × g0",
  failing(over(LIVE, (c) => {
    const pk = c.bp.pack, cab = c.si.layout3d.cab, under = pk.x + pk.l / 2 > cab.x0 && pk.x - pk.l / 2 < cab.x1;
    const zone = under ? (pk.z + pk.h / 2 <= sectionAt(c.bp.fuselage, pk.x).bottom + 0.3 + 1e-9 ? "adjacent" : "cabin") : "other";
    const W = c.SR.Wbat, rowOf = (k) => c.si.rows.find((r) => r.key === k);
    const loadsOk = ["down", "fwd", "side", "up", "aft"].every((k) => rowOf(`load-${k}`)?.text === shown(PACK_LOAD_FACTORS[zone][k] * W * G0 / 1000, 1, "kN", "SI"));
    const sz = PACK_LOAD_FACTORS[c.SR.packLocation] ? c.SR.packLocation : "other";
    const sizerOk = sz === zone ? !rowOf("loadSizer") : rowOf("loadSizer")?.text === shown(PACK_LOAD_FACTORS[sz].down * W * G0 / 1000, 1, "kN", "SI");
    return (c.si.drawnZone === zone && c.si.sizerZone === sz && loadsOk && sizerOk && rowOf("Wbat").text === shown(W, 1, "kg", "SI")) || `${c.si.drawnZone} vs ${zone}`;
  })).length === 0, `default: drawn ${LIVE.default.si.drawnZone}, sizer ${LIVE.default.si.sizerZone}; ${LIVE.default.si.rows.find((r) => r.key === "load-down").text} down`);
check("the cabin floor the engine checks is the engine's own figure, and the mounts are the sizer's",
  failing(over(LIVE, (c) => { const a = cabinAdequacy({ fusLen: c.SR.fusLen, fusDiam: c.p.fusDiam, payload: c.p.payload, nOccupants: c.p.nOccupants ?? c.p.nSeats });
    return (c.si.rows.find((r) => r.key === "floorArea").text === `${shown(a.providedM2, 2, "m²", "SI")} / ${shown(a.requiredM2, 2, "m²", "SI")}`
      && c.si.rows.find((r) => r.key === "mounts").text === shown(c.SR.packMountMassKg, 1, "kg", "SI")) || "off"; })).length === 0);
{
  let threw = "";
  try { C.csr(LIVE.default.SR, "MTOW"); } catch (e) { threw = e.message; }
  check("csr() refuses a sizing field outside CABIN_FIELDS", /not in CABIN_FIELDS/.test(threw));
}

/* ── 3. The panel, rendered ── */
console.log("\n3. The panel, rendered");
const dir = mkdtempSync(join(process.cwd(), "node_modules", ".evtol-cabin-"));
const abs = (rel) => JSON.stringify(join(process.cwd(), rel).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), `export { CabinView, CABIN_TITLE } from ${abs("src/panels/evtol-cabin/CabinView.jsx")};\n`);
let MOD;
try {
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "silent", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "recharts", "three", "three/*"],
  });
  MOD = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
const render = (props) => {
  let html = "", err = null;
  try { html = renderToStaticMarkup(React.createElement(MOD.CabinView, props)); } catch (e) { err = e.message; }
  return { html, txt: text(html), err };
};
const rowHtml = (html, key) => { const i = html.indexOf(`<tr data-row="${key}"`); return i < 0 ? "" : html.slice(i, html.indexOf("</tr>", i)); };
const METRIC = /\d\s?(kg|mm|kN|kW|g|m|W)(?![\p{L}\/²³])/u, IMPERIAL = /\d\s?(lb|lbf|in|ft|hp|oz)(?![\p{L}\/²³])/u;
/* a load factor's "g" (MOC's "12 g", the seat test's "30 g") is not grams */
const LOADG = /\(\d+(\.\d+)? g\)|\d+(\.\d+)? g (downward|within|peak|·)|not \d+(\.\d+)? g\./g;
for (const sys of ["SI", "IMP"]) {
  const R = over(LIVE, (c) => ({ plan: sys === "SI" ? c.si : c.imp, ...render({ params: c.p, SR: c.SR, U: makeUnits(sys === "IMP") }) }));
  check(`${sys}: every page renders, every figure in its row, every note, no null/undefined/NaN`,
    failing(R.map(([k, r]) => [k, (!r.err && /data-evtol-cabin-view/.test(r.html) && !BAD.test(r.txt) && r.html.includes("data-cabin-figures")
      && r.plan.rows.every((row) => text(rowHtml(r.html, row.key)).includes(row.text) && text(rowHtml(r.html, row.key)).includes(row.label.replace(/&/g, "&")))
      && r.plan.notes.every((n) => r.txt.includes(n)) && r.txt.includes(r.plan.headline)) || r.err || "missing"])).length === 0,
    `default ${R[0][1].html.length} chars`);
  check(`${sys}: the F-13 caveat stands above the figures, and the F-13 mark is on exactly the rows that rest on the battery mass`,
    failing(R.map(([k, r]) => { const i = r.html.indexOf("data-f13-caveat");
      const marks = r.plan.rows.filter((row) => /data-f13=""/.test(rowHtml(r.html, row.key))).map((row) => row.key);
      const want = r.plan.rows.filter((row) => /^(Wbat|load-|loadSizer|mounts)/.test(row.key)).map((row) => row.key);
      return [k, (i > 0 && i < r.html.indexOf("data-cabin-figures") && r.txt.includes(C.F13_CAVEAT) && JSON.stringify(marks) === JSON.stringify(want)) || `at ${i}; ${marks.join(",")}`]; })).length === 0);
  const page = (r) => r.txt.replace(LOADG, " ");
  const unitOff = (r) => { const t = page(r), re = sys === "SI" ? IMPERIAL : METRIC, at = t.search(re); return at < 0 || t.slice(Math.max(0, at - 60), at + 20); };
  check(sys === "IMP" ? "IMP: no kg, mm, kN, kW, m or W figure on the page, and no gram" : "SI: no lb, lbf, in, ft, hp or oz figure on the page",
    failing(R.map(([k, r]) => [k, unitOff(r)])).length === 0, failing(R.map(([k, r]) => [k, unitOff(r)])).slice(0, 2).join(" | "));
}
{
  const d = LIVE.default;
  const nc = render({ params: d.p, SR: { ...d.SR, r2Converged: false }, U: makeUnits(false) });
  const ny = render({ params: { ...d.p, configType: "gyroplane" }, SR: d.SR, U: makeUnits(false) });
  check("a sizing that has not converged and a layout the build does not know each get their notice and no cabin",
    /data-cabin-notice="not-converged"/.test(nc.html) && /data-cabin-notice="not-yet"/.test(ny.html) && !/data-evtol-cabin-view/.test(nc.html + ny.html)
    && /has not converged/.test(nc.txt) && !/has not converged/.test(ny.txt) && /no build for this layout/.test(ny.txt) && !/no build for this layout/.test(nc.txt)
    && ![nc, ny].some((r) => r.err || BAD.test(r.txt)));
}
check("analysis only: planning and rendering leave every sizing result exactly as the engine returned it",
  failing(Object.entries(CASES).map(([k, c]) => [k, JSON.stringify(c.SR) === c.frozen || "changed"])).length === 0);

/* ── 4. Source ── */
console.log("\n4. Source");
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const imports = (s) => [...strip(s).matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]).sort();
  const files = {
    "cabin-plan.js": ["src/panels/evtol-cabin/cabin-plan.js", ["../../engine/battery-thermal.js", "../../engine/cabin.js", "../../engine/constants.js", "../../lib/units.js", "../evtol-build/build-plan.js", "../evtol-pack/pack-plan.js"]],
    "cabin-scene.js": ["src/panels/evtol-cabin/cabin-scene.js", ["../cutaway/kit.js", "./cabin-plan.js", "three"]],
    "CabinView.jsx": ["src/panels/evtol-cabin/CabinView.jsx", ["../../lib/theme.js", "../../ui/primitives.jsx", "../../ui/tokens.js", "./cabin-plan.js", "react"]],
  };
  const off = Object.entries(files).filter(([, [f, want]]) => JSON.stringify(imports(read(f))) !== JSON.stringify(want)).map(([n, [f]]) => `${n}: ${imports(read(f)).join(", ")}`);
  check("each module imports only its allowlist: the plan the build and pack plans, the load factors, the cabin check, g0 and the units; the scene three.js, the kit and the plan; the panel the plan",
    off.length === 0, off.join(" | "));
  const plan = strip(read("src/panels/evtol-cabin/cabin-plan.js"));
  const used = [...plan.matchAll(/csr\(SR, "(\w+)"\)/g)].map((m) => m[1]);
  const rest = plan.replace(/export function csr\(SR, k\)/, "").replace(/return SR\?\.\[k\];/, "").replace(/csr\(SR, "\w+"\)/g, "")
    .replace(/export function cabinPlan\(params, SR,/, "").replace(/buildPlan\(params, SR\)/, "");
  check("the plan reads the sizing only through csr(), every field it names is in CABIN_FIELDS and every listed field is read, and it hands SR only to the build plan",
    !/\bSR\b/.test(rest) && used.every((k) => C.CABIN_FIELDS.includes(k)) && C.CABIN_FIELDS.every((k) => used.includes(k)),
    `${new Set(used).size} fields${(rest.match(/.{0,40}\bSR\b.{0,20}/) || [""])[0]}`);
  const panel = strip(read("src/panels/evtol-cabin/CabinView.jsx"));
  check("the panel reads no sizing field and works out no number: it hands SR to the plan, and all it calls are the plan's",
    !/\bSR\s*(\?\.|\.|\[)/.test(panel) && (panel.match(/\bSR\b/g) || []).length === 3 && !/Math\.|toFixed|toLocaleString|convertDisplay|Number\.|parseFloat/.test(panel));
  const scene = strip(read("src/panels/evtol-cabin/cabin-scene.js"));
  check("the scene follows the reader's motion setting: with prefers-reduced-motion a view change is instant",
    /tMove = st\.reduced \? 1 : 0;/.test(scene) && /prefers-reduced-motion: reduce/.test(read("src/panels/cutaway/kit.js")));
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const src = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const who = (re) => walk(src).filter((f) => /\.(js|jsx|mjs)$/.test(f) && re.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length).replace(/\\/g, "/")).sort();
  const planUsers = who(/["'][^"'\n]*\/cabin-plan\.js["']/), viewUsers = who(/evtol-cabin\/CabinView\.jsx["']/);
  check("analysis only: only the panel and its scene import the plan, and only the Build eVTOL tab imports the panel",
    JSON.stringify(planUsers) === JSON.stringify(["panels/evtol-cabin/CabinView.jsx", "panels/evtol-cabin/cabin-scene.js"]) && JSON.stringify(viewUsers) === JSON.stringify(["tabs/BuildEvtolTab.jsx"]),
    `${planUsers.join(", ")} | ${viewUsers.join(", ")}`);
  const bt = read("src/tabs/BuildEvtolTab.jsx");
  const iPow = bt.indexOf("<PowerView params={params} SR={SR} U={U}/>"), iCab = bt.indexOf("<CabinView params={params} SR={SR} U={U}/>"), iFly = bt.indexOf("<MissionFlight3D params={params} SR={SR}/>");
  check("the Build eVTOL tab mounts the cabin once, after the powertrain and before the flight, with the units",
    iPow >= 0 && iCab > iPow && iFly > iCab && (bt.match(/<CabinView /g) || []).length === 1, `power ${iPow}, cabin ${iCab}, flight ${iFly}`);
  const bpSrc = read("src/panels/evtol-build/build-plan.js");
  check("the build seats the odd front seat on the right when anyone sits behind, and exports the skin it lofts",
    /if \(left % 2 === 1\) \{ rows\.push\(\[left > 1 \? 0\.27 : 0\]\); left--; \}/.test(bpSrc) && /export function hullSectionAt\(fus, x\)/.test(bpSrc));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
