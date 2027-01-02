/* =====================================================================
   THE MULTICOPTER'S SKIDS, SIZED (CHG-138)
   =====================================================================
   A wingless layout stands on tubular skids, and since CHG-138 they are
   SIZED, not only drawn (src/engine/skidgear.js, weights.js, engine.js,
   geometry.js). Every number below is worked again here by hand from
   the sources, with the constants written out, so a change to one of
   them in the engine is caught:

     mass      NDARC Theory 2025 sec. 29-5 (p.273), the AFDD82 skid
               equation w_LG [lb] = 0.6980 W^0.5120 n^0.4205 f_form, plus
               crashworthiness 0.14 x w_LG ("typically 0.14"), booked in
               the gear group with the structural technology factor;
     drop      CS 27.725 energy with a cantilever leg (eta 0.50) and rotor
               lift 2/3 W (CS 27.473): s = h / (n eta - (1 - L)), h from
               the 1.98 m/s sink speed floored at 0.20 m (MOC-4
               VTOL.2235(b)), and the reserve drop at 1.5 h (CS 27.727);
     tube      7075-T73, F_ty 400 MPa (Aluminum Association, Aluminum
               Standards and Data 2009, Table 12.1), fully plastic at the
               gear limit load: F_ty (D^3 - d^3)/6 = (n W/4) x 0.73 y_skid,
               solved here by bisection (D/t 20 is a layout choice);
     stations  NASA TN D-1363 Fig. 8(a): spacing 1.52 m x (W/1043 kg)^(1/3)
               straddling the CG, the skid 0.91 spacings ahead of the front
               tube and 0.065 behind the aft one, inside the body;
     heights   each cross tube on the drawn fuselage's underside at its
               station (rebuilt here from the drawn fuselage's own
               station table), the ground the reserve deflection below
               the lower tube, nothing of the airframe below that;
     drag      cylinders across the flow (cd 1.2, NACA TN 3038) and
               turbulent skin friction along it (Raymer eq. 12.27), in
               dragAreas.gear and the total, and flown: the multicopter's
               cruise is predicted from its own drag (CHG-144,
               engine/rotorcruise.js), so the skids cost it cruise power.

   The drag method rebuilds TN D-1363's own tubular skids (1/5-scale
   model, Langley 7x10 ft tunnel at about 110 lb/ft^2 and 1.9e6 per ft,
   p.4): 3.5 ft^2 = 0.325 m^2 at full scale (p.8, fig. 26), accurate to
   +/-0.25 ft^2 (p.4). The bound is +/-20 %, set from the failure modes,
   not from the mean: the legs left out give -31 %, the radius for the
   diameter -46 %, cd doubled +80 %, and the measurement's own accuracy
   (+/-7 %) plus the dimensions measured off fig. 8(a) need the rest.

   Which aircraft get skids: only a wingless layout (a winged layout's
   gear drag is Raymer's wing-referenced coefficient, which has no skid
   entry); the multicopter by default, the side-by-side on request; the
   NASA referents keep the wheels they were matched with.

   Also here: the closure gate's ten-rotor multicopter, which the skids'
   lighter gear first pushed onto a secant step past the MTOW ceiling
   (engine.js, CHG-138). On NASA's L/De, at CHG-138's 5.0159 m rotor, where
   the step still reaches the guard, it must close between its neighbours.
   On its predicted cruise (CHG-144) a 5.0159 m rotor no longer closes at
   all: the interleaved ring's rotors fly in each other's wakes and need a
   larger one. There it is held on the rotor the sizing solves, and on 1 %
   either side: all three close, and the middle one lies on the curve
   through its neighbours. A closure that jumps to another branch moves the
   MTOW by tens of per cent; a smooth one, MTOW ~ D^k with k up to 3, bends
   by k(k - 1)/2 (1 %)^2 = 0.03 % over that step; the bound, 0.5 %, sits
   between them.

   Each check is then run against mutants of the engine; every mutant
   must be caught. Run: node validation/skid-gear.mjs [--no-mutants]
   ===================================================================== */

import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/* the engine, built with any mutant applied as text */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".skid-gear-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing, applySizingDay } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export * as SK from ${at("src/engine/skidgear.js")};`,
    `export { landingGear } from ${at("src/engine/landinggear.js")};`,
    `export { WEIGHT_CONSTANTS } from ${at("src/engine/weights.js")};`,
    `export { atmosphereSet, viscosity } from ${at("src/engine/atmosphere.js")};`,
    `export { aircraftGeometry } from ${at("src/engine/geometry.js")};`,
    `export * as CFG from ${at("src/engine/configuration.js")};`,
    `export { switchLayout } from ${at("src/lib/layout-switch.js")};`,
    `export { NASA_VEHICLES, NASA_TE_VEHICLES, paramsFor } from ${at("validation/nasa-vehicles.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(js|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/");
        const mine = mutants.filter((m) => p.endsWith("/" + m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          const n = s.split(m.from).length - 1;
          if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
          s = s.replace(m.from, () => m.to); used.add(m.name);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  for (const m of mutants) if (!used.has(m.name)) throw new Error(`mutant "${m.name}" never applied`);
  return await import(pathToFileURL(outfile).href);
}

const fmt = (v) => (Number.isFinite(v) ? (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(4) : (+v).toFixed(4)) : String(v));

/* ── the constants, from the sources (not imported, so a change in the engine shows) ── */
const LB = 0.45359237, G = 9.80665;
const AFDD = { a: 0.6980, eW: 0.5120, eN: 0.4205, fForm: 1.0, crash: 0.14 };   // NDARC 2025 sec. 29-5
const DROP = { vSink: 1.98, hMin: 0.20, reserve: 1.5, L: 2 / 3, eta: 0.50 };     // CS 27.473/.725/.727, MOC-4, cantilever leg
const TUBE = { Fty: 400e6, DoverT: 20, attach: 0.27 };                          // Al. Assoc. Table 12.1; [LAY]; TN D-1363 fig. 8(a)
const STN = { spacing: 1.52, refKg: 1043, fwd: 0.91, aft: 0.065, nose: 0.0824 }; // TN D-1363 fig. 8(a), p.11; RAVEN nose station
const CD_CYL = 1.2;                                                              // NACA TN 3038, subcritical
const cfTurb = (Re) => 0.455 / Math.pow(Math.log10(Re), 2.58);                   // Raymer eq. 12.27
const SKID_LABELS = ["Front cross tube", "Front skid leg 1", "Front skid leg 2",
  "Aft cross tube", "Aft skid leg 1", "Aft skid leg 2", "Skid 1", "Skid 2"];

/* THE APP'S CONFIGURATION SWITCH, replayed as validation/evtol-build-lab.mjs
   replays it (App.jsx's configType handler), once, on the engine as it is:
   the mutants then size the same designs. */
function appSwitch(E, key, SR0) {
  /* THE APP'S SWITCH ITSELF (CHG-140, N-232): App.jsx's layout <select>
     calls src/lib/layout-switch.js, and so does this replay. The copy that
     stood here solved the rotor before applying the layout's defaults and
     without the reserve, as the app did, and so pinned both faults. */
  return E.switchLayout(E.DEFAULT_PARAMS, key, E.runSizing, { seedMTOW: SR0.MTOW || E.DEFAULT_PARAMS.payload * 8 }).next;
}

/* the closure gate's base (validation/multicopter-closure.mjs), ten rotors */
const CLOSURE_BASE = { payload:455, range:161, vCruise:50.4, cruiseAlt:1000, hoverHeight:15.24,
  reserveMinutes:20, LD:5.8, AR:9, eOsw:0.85, taper:0.45, tc:0.15, wingLoadingNm2:1371,
  clCruiseMax:0.9, clDesign:0.55, twRatio:1.3, convTolExp:-6, etaHov:0.70, tipSpeed:167.64,
  etaSys:0.8, rateOfClimb:5.08, climbAngle:5, descentAngle:6, climbLDPenalty:0.13,
  deltaISA:0, sedCell:300, etaBat:0.9, socMin:0.19, ewf:0.5,
  weightModel:"buildup", fusLen:5.87, fusDiam:1.65, vtCh:0.45, vtCv:0.032,
  vtGamma:45, vtAR:2.5, configType: "multicopter", nPropHover: 10 };
/* The same ten rotors on the frame CHG-138 flew them on: radial arms only,
   motors above the arm. That is the case whose secant step went past the
   MTOW ceiling; on the ring with pods (CHG-139) the iteration takes another
   path and never reaches the guard, so the guard is held on this one. */
const CLOSURE_CHG138 = { ...CLOSURE_BASE, rotorFrame: "arms", motorMount: "above" };

/* the drawn fuselage's underside at x, from its own station table */
function drawnUnderside(fus, x) {
  const st = fus.stations, len = fus.len ?? (fus.x1 - fus.x0);
  const t = Math.max(0, Math.min(1, (x - (fus.x0 ?? 0)) / len));
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
      return (fus.z ?? 0) + (a.dz || 0) + ((b.dz || 0) - (a.dz || 0)) * f - (a.h + (b.h - a.h) * f) / 2;
    }
  }
  return NaN;
}

/* every check, on one build of the engine; returns { out: failures, notes } */
function findings(E, D0, withNotes = false) {
  const out = [], notes = [];
  const near = (what, got, want, rel, abs = 0) => {
    if (!(Math.abs(got - want) <= rel * Math.abs(want) + abs)) out.push(`${what}: ${fmt(got)}, want ${fmt(want)}`);
  };
  const must = (what, ok) => { if (!ok) out.push(what); };
  const size = (p) => { const inp = E.engineInputs(p); return { inp, SR: E.runSizing(inp) }; };

  /* the app-switch multicopter, on its skids */
  const { inp, SR } = size(D0.mc);
  const K = SR.skids;
  must("the multicopter stands on skids (gearKind)", SR.gearKind === "skids");
  if (!K || !K.applicable) { out.push("the multicopter has no sized skids (SR.skids)"); return { out, notes }; }
  const W = SR.MTOW, n = K.nGearLimit;

  /* 1. mass: NDARC's skid equation plus crashworthiness, booked in the gear group */
  {
    const basic = AFDD.a * Math.pow(W / LB, AFDD.eW) * Math.pow(n, AFDD.eN) * AFDD.fForm * LB;
    const mass = basic * (1 + AFDD.crash);
    near("skid mass, NDARC 29-5 x 1.14 (kg)", K.massKg, mass, 1e-4);
    near("crashworthiness share (kg)", K.crashMassKg, AFDD.crash * basic, 1e-4);
    near("gear mass shown (kg, one decimal)", SR.gearMassKg, mass, 0, 0.051 + 1e-4 * mass);
    near("gear group booked = skid mass x structural technology factor", SR.weightGroupsRaw?.gear,
      K.massKg * E.WEIGHT_CONSTANTS.structTechFactor, 1e-9);
    must(`the skids are sized to the tool's gear limit load factor (${n})`, n === 3.0);
  }

  /* 2. the drop: CS 27.725 energy with a cantilever leg */
  const hLimit = Math.max(DROP.hMin, DROP.vSink * DROP.vSink / (2 * G));
  const sLimit = hLimit / (n * DROP.eta - (1 - DROP.L)), sReserve = sLimit * DROP.reserve;
  near("skid deflection at the limit drop (m)", K.deflectionLimitM, sLimit, 1e-9);
  near("skid deflection at the reserve drop (m)", K.deflectionReserveM, sReserve, 1e-9);

  /* 3. the tube: fully plastic at the gear limit load, by bisection */
  const fD = Number(inp.fusDiam) || 1.65;
  {
    const R = n * W * G / 4;
    const resid = (D) => { const d = D * (1 - 2 / TUBE.DoverT);
      return TUBE.Fty * (D ** 3 - d ** 3) / 6 - R * (1 - TUBE.attach) * (fD / 2 + D / 2); };
    let lo = 0.005, hi = 0.5;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (resid(mid) > 0) hi = mid; else lo = mid; }
    const D = (lo + hi) / 2;
    near("cross-tube diameter, plastic moment = limit moment (m)", K.D, D, 1e-5);
    near("wall thickness, D/20 (m)", K.t, D / TUBE.DoverT, 1e-5);
    near("skid track, just outside the body (m)", K.ySkid, fD / 2 + D / 2, 1e-5);
  }

  /* 4. stations: NASA's spacing, scaled, straddling the CG, on the body */
  const fL = SR.fusLen, xCG = SR.xCGtotal;
  {
    const half = Math.max(0.05, Math.min(STN.spacing * Math.cbrt(W / STN.refKg) / 2, xCG - STN.nose * fL, fL * (1 - STN.nose) - xCG));
    const s = 2 * half;
    near("front cross tube station (m)", K.xFront, xCG - half, 0, 1e-6);
    near("aft cross tube station (m)", K.xAft, xCG + half, 0, 1e-6);
    near("skid front end (m)", K.xSkidFront, Math.max(STN.nose * fL, xCG - half - STN.fwd * s), 0, 1e-6);
    near("skid aft end (m)", K.xSkidAft, Math.min(fL, xCG + half + STN.aft * s), 0, 1e-6);
    must(`the CG (${fmt(xCG)} m) lies between the tubes`, K.xFront < xCG && xCG < K.xAft);
  }

  /* 5-7. the drawing: tubes on the drawn underside, the ground, drawn = sized */
  const geo = E.aircraftGeometry(inp, SR);
  const fus = geo.bodies.find((b) => b.kind === "fuselage");
  {
    near("front tube's top on the drawn fuselage's underside (m)", K.zTubeFront + K.D / 2, drawnUnderside(fus, K.xFront), 0, 1e-6);
    near("aft tube's top on the drawn fuselage's underside (m)", K.zTubeAft + K.D / 2, drawnUnderside(fus, K.xAft), 0, 1e-6);
    const zLowTubes = Math.min(K.zTubeFront, K.zTubeAft) - K.D / 2;
    near("the ground is the reserve deflection below the lower tube (m)", K.zGround, zLowTubes - sReserve, 0, 1e-9);
    near("the skids rest on the ground (m)", K.zSkid - K.D / 2, K.zGround, 0, 1e-9);
    /* nothing of the airframe may reach the ground at the reserve drop's full deflection */
    const fusLow = Math.min(...fus.stations.map((st) => (fus.z ?? 0) + (st.dz || 0) - st.h / 2));
    const others = geo.bodies.filter((b) => !b.skidPart && b.kind !== "rotor" && b.kind !== "fuselage" && Number.isFinite(b.z));
    const zAir = Math.min(fusLow, ...others.map((b) => Math.min(b.z, Number.isFinite(b.z0) ? b.z0 : b.z) - (b.radius ?? 0)));
    must(`the airframe (lowest ${fmt(zAir)} m) stays clear of the ground at the reserve drop (needs >= ${fmt(K.zGround + sReserve)} m)`,
      zAir >= K.zGround + sReserve - 1e-6);

    must("the geometry carries the sized skids (gear.kind)", geo.gear?.kind === "skids");
    const sk = geo.bodies.filter((b) => b.skidPart);
    must(`8 skid members drawn (got ${sk.length})`, sk.length === 8);
    const by = Object.fromEntries(sk.map((b) => [b.label, b]));
    for (const L of SKID_LABELS) must(`the skid member "${L}" is drawn`, !!by[L]);
    for (const b of geo.bodies) must(`"${b.label}" is coloured as a skid member exactly when it is one`, E.SK.SKID_MEMBER.test(b.label || "") === !!b.skidPart);
    const eq = (what, got, want) => near(what, got, want, 0, 1e-9);
    for (const b of sk) eq(`${b.label}: drawn radius = sized D/2`, b.radius, K.D / 2);
    for (const [nm, x, zT] of [["Front", K.xFront, K.zTubeFront], ["Aft", K.xAft, K.zTubeAft]]) {
      const c = by[`${nm} cross tube`];
      if (c) { eq(`${nm} cross tube x`, c.x0, x); eq(`${nm} cross tube x1`, c.x1, x); eq(`${nm} cross tube z`, c.z, zT); eq(`${nm} cross tube z0`, c.z0, zT);
        eq(`${nm} cross tube from -y_skid`, c.y0, -K.ySkid); eq(`${nm} cross tube to +y_skid`, c.y, K.ySkid); }
      for (const k of [1, 2]) {
        const l = by[`${nm} skid leg ${k}`], y = (k === 1 ? -1 : 1) * K.ySkid;
        if (l) { eq(`${nm} leg ${k} x`, l.x0, x); eq(`${nm} leg ${k} y`, l.y, y); eq(`${nm} leg ${k} y0`, l.y0, y);
          eq(`${nm} leg ${k} top`, l.z0, zT); eq(`${nm} leg ${k} foot on the skid`, l.z, K.zSkid); }
      }
    }
    for (const k of [1, 2]) {
      const s = by[`Skid ${k}`], y = (k === 1 ? -1 : 1) * K.ySkid;
      if (s) { eq(`Skid ${k} front`, s.x0, K.xSkidFront); eq(`Skid ${k} aft`, s.x1, K.xSkidAft); eq(`Skid ${k} y`, s.y, y);
        eq(`Skid ${k} z`, s.z, K.zSkid); eq(`Skid ${k} z0`, s.z0, K.zSkid); }
    }
    /* the box frames the view: it must reach the ground (a rotor's bounding sphere may go lower) */
    must(`the drawing's extents reach the ground (zMin ${fmt(geo.extents.zMin)}, ground ${fmt(K.zGround)} m)`, geo.extents.zMin <= K.zGround + 1e-9);
  }

  /* 8. drag by hand, at the cruise condition the engine sizes at */
  {
    const atm = E.atmosphereSet(E.applySizingDay(inp)).cruise, mu = E.viscosity(atm.T), V = inp.vCruise;
    const legMean = ((K.zTubeFront - K.zSkid) + (K.zTubeAft - K.zSkid)) / 2;
    const L = K.xSkidAft - K.xSkidFront;
    const across = CD_CYL * K.D * (2 * 2 * K.ySkid + 4 * legMean);
    const along = 2 * cfTurb(atm.rho * V * L / mu) * Math.PI * K.D * L;
    near("skid drag area by hand (m^2)", K.dragArea, across + along, 1e-6);
    near("skid Reynolds number on the tube", K.ReD, atm.rho * V * K.D / mu, 1e-6);
    const dq = SR.dragAreas;
    near("dragAreas.gear = the skids (m^2)", dq?.gear, across + along, 0, 6e-5);
    const parts = Object.entries(dq || {}).filter(([k]) => k !== "total").reduce((a, [, v]) => a + (Number(v) || 0), 0);
    near("dragAreas.total sums its parts (m^2)", dq?.total, parts, 0, 5e-4);
    if (withNotes) notes.push(`skids: D ${fmt(K.D * 1000)} mm, t ${fmt(K.t * 1000)} mm, mass ${fmt(K.massKg)} kg (tubes alone ${fmt(K.tubeMassKg)} kg), `
      + `D/q ${fmt(K.dragArea)} m^2 of ${fmt(dq?.total)} m^2, ReD ${Math.round(K.ReD)}${K.subcritical ? "" : " (past 2.5e5: drag crisis not modelled, cd held at 1.2, conservative)"}`);
  }

  /* 9. TN D-1363's own tubular skids, rebuilt at model scale (1/5) and scaled up */
  {
    const q = 110 * 47.880259, rho = 1.225, V = Math.sqrt(2 * q / rho), mu = rho * V / (1.9e6 / 0.3048);
    const s = 1 / 5;
    const m = E.SK.skidDragArea({ D: 0.0635 * s, crossSpan: 2 * 0.73 * s, legLength: 0.41 * s, skidLength: 2.97 * s, rho, V, mu });
    const full = m.dragArea / (s * s);
    near("TN D-1363 tubular skids rebuilt (m^2, full scale; measured 3.5 ft^2)", full, 0.325, 0.20);
    must(`TN D-1363's model tubes run subcritical (ReD ${Math.round(m.ReD)})`, m.subcritical);
    if (withNotes) notes.push(`TN D-1363 rebuild: ${fmt(full)} m^2 against 0.325 m^2 measured (${((full / 0.325 - 1) * 100).toFixed(1)} %; the TN's accuracy is +/-0.25 ft^2 = +/-7 %)`);
  }

  /* 10. flown (CHG-144): the multicopter's predicted cruise carries the skids' D/q */
  must("the skid drag is flown (skids.dragFlown true)", K.dragFlown === true);
  must("the multicopter flies its predicted cruise (SR.rotorCruise)", !!SR.rotorCruise);
  if (SR.rotorCruise) near("the skid D/q flown is the skid D/q sized", SR.rotorCruise.DqSkids_m2, K.dragArea, 1e-3);

  /* 11. who gets skids */
  {
    const tyre = SR.checks.find((c) => c.label === "Main tyre rated load adequate");
    must("the tyre check says the skids carry no tyre", /skids carry no tyre/.test(tyre?.val || ""));
    must("the drop check is the skids' own", SR.checks.some((c) => c.label === "Skids clear reserve-energy drop"));
    must("the tube mass is less than the whole gear's", K.tubeMassKg > 0 && K.tubeMassKg < K.massKg);

    const wh = size({ ...D0.mc, landingGear: "wheels" }).SR;
    must("the multicopter on wheels when asked (gearKind)", wh.gearKind === "wheels" && wh.skids === null);
    near("the multicopter's wheels are landinggear.js's (kg)", wh.weightGroupsRaw?.gear,
      E.landingGear(E.engineInputs({ ...D0.mc, landingGear: "wheels" }), { MTOW: wh.MTOW }).mass * E.WEIGHT_CONSTANTS.structTechFactor, 2e-4);
    const winged = size({ ...E.DEFAULT_PARAMS, landingGear: "skids" }).SR;
    must("a winged layout never gets skids, even when asked", winged.gearKind === "wheels" && winged.skids === null);
    const sbs = size(D0.sbs).SR, sbsSk = size({ ...D0.sbs, landingGear: "skids" }).SR;
    must("the side-by-side keeps its wheels by default", sbs.gearKind === "wheels");
    must("the side-by-side stands on skids when asked", sbsSk.gearKind === "skids" && sbsSk.skids?.applicable === true);
    if (withNotes) notes.push(`app multicopter: MTOW ${fmt(W)} kg on skids (gear ${fmt(K.massKg)} kg), ${fmt(wh.MTOW)} kg on wheels (gear ${fmt(wh.weightGroupsRaw?.gear)} kg), `
      + `${((W / wh.MTOW - 1) * 100).toFixed(1)} %`);
    if (withNotes) notes.push(`side-by-side on skids when asked: MTOW ${fmt(sbsSk.MTOW)} kg against ${fmt(sbs.MTOW)} kg on wheels`);
  }

  /* 12. the NASA referents keep the wheels they were matched with */
  for (const v of [...E.NASA_VEHICLES, ...E.NASA_TE_VEHICLES]) {
    const p = E.paramsFor(v);
    must(`NASA ${v.key} keeps its wheels`, !E.SK.skidsOn(p, E.CFG.capabilitiesFor(p.configType)));
  }

  /* 13. the closure gate's ten-rotor multicopter closes, smoothly, on the rotor the sizing solves */
  {
    for (const [frame, base] of [["on its ring with pods", CLOSURE_BASE], ["on CHG-138's arms, motors above", CLOSURE_CHG138]]) {
      const d = E.CFG.solveRotorDiameter("multicopter", base, E.runSizing)?.propDiam;
      must(`the ten-rotor multicopter ${frame}: the sizing solves its rotor (${d?.toFixed(4)} m)`, Number.isFinite(d) && d > 0);
      if (!Number.isFinite(d)) continue;
      const [a, b, c] = [0.99, 1, 1.01].map((k) => E.runSizing({ ...base, propDiam: d * k }));
      must(`${frame}: it closes on its rotor and on 1 % either side (${[a, b, c].map((r) => r.r2Converged).join(", ")})`,
        a.r2Converged === true && b.r2Converged === true && c.r2Converged === true);
      const bend = Math.abs(b.MTOW - (a.MTOW + c.MTOW) / 2) / b.MTOW;
      must(`${frame}: its MTOW lies on the curve through its neighbours' (${fmt(a.MTOW)}, ${fmt(b.MTOW)}, ${fmt(c.MTOW)} kg: ${(100 * bend).toFixed(3)} % off, bound 0.5 %)`,
        bend <= 0.005);
    }
    /* NASA's L/De (CHG-144's calibrated path), at CHG-138's rotor: there the secant step still reaches the MTOW ceiling's guard */
    for (const [frame, base] of [["on CHG-138's arms, motors above, on NASA's L/De", { ...CLOSURE_CHG138, rotorborneLoD: 5.8 }]]) {
      const at = (d) => E.runSizing({ ...base, propDiam: d });
      const a = at(5.0), b = at(5.0159), c = at(5.05);
      must(`the ten-rotor multicopter ${frame} closes at 5.0159 m (converged ${b.r2Converged}, MTOW ${fmt(b.MTOW)} kg)`, b.r2Converged === true);
      must(`${frame}: its MTOW lies between its neighbours' (${fmt(a.MTOW)} < ${fmt(b.MTOW)} < ${fmt(c.MTOW)} kg)`,
        a.r2Converged && c.r2Converged && ((a.MTOW < b.MTOW && b.MTOW < c.MTOW) || (a.MTOW > b.MTOW && b.MTOW > c.MTOW)));
    }
  }

  if (withNotes) {
    notes.push(`gear mass centroid at ${fmt(K.xMassCentroidFrac)} fL (cg.js books the gear at 0.52 fL, a layout value): not asserted`);
    const quad = E.NASA_VEHICLES.find((v) => v.configType === "multicopter");
    if (quad) {
      const pw = E.paramsFor(quad), w = E.runSizing(pw), s = E.runSizing({ ...pw, landingGear: "skids" });
      notes.push(`what-if, NASA ${quad.key} on skids: MTOW ${fmt(s.MTOW)} kg against ${fmt(w.MTOW)} kg as matched (${((s.MTOW / w.MTOW - 1) * 100).toFixed(1)} %), gear ${fmt(s.skids?.massKg)} kg`);
    }
  }
  return { out, notes };
}

const MUTANTS = [
  { name: "the weight exponent off the AFDD equation", file: "src/engine/skidgear.js",
    from: "afddExpW:     0.5120,", to: "afddExpW:     0.5500," },
  { name: "no crashworthiness", file: "src/engine/skidgear.js",
    from: "crashFrac:    0.14,", to: "crashFrac:    0," },
  { name: "the skid leg as an oleo (eta 0.85)", file: "src/engine/skidgear.js",
    from: "const eta = KG.etaSpring;", to: "const eta = KG.etaOleo;" },
  { name: "7075-T6 yield instead of T73", file: "src/engine/skidgear.js",
    from: "FtyPa:        400e6,", to: "FtyPa:        503e6," },
  { name: "half the weight per tube end", file: "src/engine/skidgear.js",
    from: "const R = n * MTOW * G0 / 4;", to: "const R = n * MTOW * G0 / 2;" },
  { name: "the moment arm to the centreline", file: "src/engine/skidgear.js",
    from: "attachFrac:   0.27,", to: "attachFrac:   0," },
  { name: "NASA's spacing off", file: "src/engine/skidgear.js",
    from: "refSpacingM:  1.52,", to: "refSpacingM:  1.80," },
  { name: "the skid's tail too long", file: "src/engine/skidgear.js",
    from: "aftOverhang:  0.065,", to: "aftOverhang:  0.300," },
  { name: "the tubes at -fD/2, not on the drawn underside", file: "src/engine.js",
    from: "        bellyAt: (x) => fuselageUndersideZ(+fusLenEff.toFixed(3),", to: "        bellyAtX: (x) => fuselageUndersideZ(+fusLenEff.toFixed(3)," },
  { name: "the ground at the limit deflection", file: "src/engine/skidgear.js",
    from: "const zGround = zLow - gear.strokeReserveM;", to: "const zGround = zLow - gear.strokeM;" },
  { name: "the tubes drawn thicker than sized", file: "src/engine/geometry.js",
    from: "    const r = S.D / 2;\n    for (const [x, name] of", to: "    const r = S.D * 0.6;\n    for (const [x, name] of" },
  { name: "the legs drawn to the ground, through the skid", file: "src/engine/geometry.js",
    from: "x0: x, x1: x, y0: y, y, z0: zT, z: S.zSkid, radius: r });", to: "x0: x, x1: x, y0: y, y, z0: zT, z: S.zGround, radius: r });" },
  { name: "the geometry draws wheels, not the sized skids", file: "src/engine/geometry.js",
    from: "if (SR?.skids?.applicable) gear = drawSkids(SR.skids); else {", to: "if (false) gear = drawSkids(SR.skids); else {" },
  { name: "no leg drag", file: "src/engine/skidgear.js",
    from: "(nCross * crossSpan + nLegs * legLength)", to: "(nCross * crossSpan)" },
  { name: "the radius for the diameter in the drag", file: "src/engine/skidgear.js",
    from: "const across = K.cdCylinder * D *", to: "const across = K.cdCylinder * (D / 2) *" },
  { name: "the skid drag left out of dragAreas", file: "src/engine.js",
    from: "if (skidsOut?.applicable && dragAreasOut && Number.isFinite(dragAreasOut.total)) {", to: "if (false) {" },
  { name: "the skid drag claimed as flown", file: "src/engine.js",
    from: "nGearLimit:gearOut.nGearLimit, dragFlown:rotorCruiseOut!=null }", to: "nGearLimit:gearOut.nGearLimit, dragFlown:false }" },
  { name: "the weights book wheels under the skids", file: "src/engine/weights.js",
    from: "? skidGear(p, { MTOW: g.MTOW })", to: "? landingGear(p, { MTOW: g.MTOW })" },
  { name: "a winged layout may stand on skids", file: "src/engine/skidgear.js",
    from: "if (cap?.hasWing !== false) return false;", to: "" },
  { name: "every wingless layout on skids by default", file: "src/engine/skidgear.js",
    from: "return cap?.skids === true;", to: "return true;" },
  { name: "the tyre check quotes the fraction model", file: "src/engine.js",
    from: ":gearOut?.kind===\"skids\"?\"n/a (skids carry no tyre)\":\"n/a (fraction model)\"}", to: ":\"n/a (fraction model)\"}" },
  { name: "the NASA referents fly the layout's skids", file: "validation/nasa-vehicles.js",
    from: "    landingGear: \"wheels\",", to: "" },
  { name: "a secant step may leave past the MTOW ceiling", file: "src/engine.js",
    from: "cand<Math.min(20000,mtowCeiling)&&inBracket", to: "cand<20000&&inBracket" },
];

let fail = false;
try {
  const E = await engineWith();
  const SR0 = E.runSizing(E.engineInputs(E.DEFAULT_PARAMS));
  const D0 = { mc: appSwitch(E, "multicopter", SR0), sbs: appSwitch(E, "sideBySide", SR0) };
  const { out, notes } = findings(E, D0, true);
  console.log("The multicopter's skids, sized (NDARC 29-5, CS 27.725/.727, TN D-1363; CHG-138): the engine as it is");
  if (out.length) { fail = true; for (const x of out) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check");
  for (const x of notes) console.log("        " + x);
  if (!process.argv.includes("--no-mutants")) {
    console.log("\nMutants: each must be caught");
    for (const m of MUTANTS) {
      const Em = await engineWith([m]);   /* a mutant that does not apply is the harness's error, never a catch */
      let f;
      try { f = findings(Em, D0).out; } catch (e) { f = [`threw: ${e.message}`]; }
      if (f.length) console.log(`  PASS  caught: ${m.name}   (${f[0].slice(0, 110)})`);
      else { fail = true; console.log(`  FAIL  NOT caught: ${m.name}`); }
    }
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
console.log(fail ? "\nThe multicopter's skids: FAILED" : "\nThe multicopter's skids: all checks pass, all mutants caught");
if (fail) process.exit(1);
