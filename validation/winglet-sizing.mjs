/* =====================================================================
   WINGLETS IN THE SIZING GATE (CHG-137)
   =====================================================================
   The lift+cruise and hybrid layouts are built with Whitcomb's upper
   winglet (NASA TN D-8260 fig. 3) on each wing tip, and since CHG-137 the
   winglets are SIZED, not only drawn (src/engine/winglet.js, engine.js,
   weights.js, wingbox.js):

     induced   1/e = 1/e_osw + (1/e_inv0)(1/r_e - 1): only the vortex part
               of the Oswald factor changes, r_e and e_inv0 from the bent
               lattice (CHG-128) on a wing of the design's aspect ratio and
               taper (24/8/3 rows);
     profile   the engine's own skin-friction, form-factor and wetted-area
               forms at the winglet's mean-chord Reynolds number, in the
               loop's drag area and the post-loop CD0;
     mass      2 x 13.9 kg/m^2 x panel area (NASA TM-81892: glass skins on
               full-depth foam), plus the wing box sized with and without
               the winglet's station-wise bending increment (NASA TP-1020
               fig. 24: the wing's weight rise follows its bending moment),
               both in the wing group (NDARC: W_prim);
     loads     the post-loop wing box carries the bending increment.

   1. NASA TM-81892 (Holmes, van Dam et al. 1980), the Beech Bonanza A36
      flown with and without winglets: Table I's wing (S 16.8 m^2, b 10.2 m,
      taper 0.5) and winglet (0.91 m along the panel, chords 0.71/0.36 m,
      quarter-chord sweep 30 deg, cant 15 deg, t/c 0.13); fig. 7's Oswald
      factor 0.621 -> 0.702 and the crossover lift coefficient 0.266 the
      text states (p. 7), at 1524 m and W = 16 014 N. The method must give
      the e ratio within 3 %, the zero-lift drag rise those two flight
      numbers imply (CL_x^2 (1/e_off - 1/e_on)/(pi A)) within 20 % and the
      crossover within 15 %. The shortcut e x r_e lands outside the 3 % and
      is shown to. Fig. 6's faired polars are not used: valid only above
      CL 0.2, they do not reproduce fig. 7's parabola.
   2. The lattice: 24/8/3 against 80/24/4 across aspect ratio and taper.
   3. TP-1020's ordering: the gain and the moment rise with height.
   4. Which designs carry them: the two layouts by default, the designer's
      switch both ways, never on a wingless layout.
   5. The sizing carries them: every identity above, on the default and the
      lift+cruise design, and with the designer's own e.
   6. The referents fly as built: NASA's NDARC lift+cruise deck has no wing
      extension ("Eind = 0.85 !Taper and tip shaping good"), so TECH_BASELINE
      and every NASA vehicle set winglets false.
   7. Drawn as sized: the bodies, their place on the tip, their mass in the
      inertia, the .vsp3 file, and the rotor-to-winglet clearance (which
      must catch the tilt-rotor's tip rotors when it is given winglets).
   Then mutants, each of which must be caught.

   LEFT OUT (stated in SR.winglets.leftOut): junction interference,
   inertia relief, the winglet's side force and aeroelastic loads, flutter,
   compressibility, viscous effects on the lattice, laminar flow.
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const D = Math.PI / 180;

/* the engine, built with any mutant applied as text */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".winglet-sizing-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export * as WL from ${at("src/engine/winglet.js")};`,
    `export { wingBox } from ${at("src/engine/wingbox.js")};`,
    `export { WEIGHT_CONSTANTS } from ${at("src/engine/weights.js")};`,
    `export { solveNonplanar, nonplanarCoefficients, alphaForCL } from ${at("src/engine/vlm/nonplanar.js")};`,
    `export { makeISA, viscosity } from ${at("src/engine/atmosphere.js")};`,
    `export { aircraftGeometry } from ${at("src/engine/geometry.js")};`,
    `export { resolveConfiguration } from ${at("src/engine/configuration.js")};`,
    `export { buildSheet } from ${at("src/engine/blueprint-sheet.js")};`,
    `export { inertiaTensor } from ${at("src/engine/inertia.js")};`,
    `export { generateVSP3File } from ${at("src/export/vsp3.js")};`,
    `export { TECH_BASELINE } from ${at("validation/reference-aircraft.js")};`,
    `export { NASA_VEHICLES, paramsFor } from ${at("validation/nasa-vehicles.js")};`,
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
  /* App.jsx is not in the bundle: its text, with any mutant of it applied, for the two wiring checks */
  let APP = readFileSync(join(ROOT, "src/App.jsx"), "utf8").replace(/\r\n/g, "\n");
  for (const m of mutants.filter((x) => x.file === "src/App.jsx")) {
    const n = APP.split(m.from).length - 1;
    if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
    APP = APP.replace(m.from, () => m.to); used.add(m.name);
  }
  for (const m of mutants) if (!used.has(m.name)) throw new Error(`mutant "${m.name}" never applied`);
  return { ...(await import(pathToFileURL(outfile).href)), APP };
}

const fmt = (v) => (Number.isFinite(v) ? (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(4) : (+v).toFixed(4)) : String(v));

/* every check, on one build of the engine; returns { out: failures, notes } */
function findings(E) {
  const out = [], notes = [];
  const near = (what, got, want, rel, abs = 0) => {
    if (!(Math.abs(got - want) <= rel * Math.abs(want) + abs)) out.push(`${what}: ${fmt(got)}, want ${fmt(want)}`);
  };
  const must = (what, ok) => { if (!ok) out.push(what); };
  const W = E.WL;

  /* 1. NASA TM-81892, the Bonanza in flight */
  {
    const S = 16.8, b = 10.2, lam = 0.5, AR = (b * b) / S, b2 = b / 2, cr = (2 * S) / (b * (1 + lam)), ct = lam * cr;
    const len = 0.91, c0 = 0.71, c1 = 0.36, cant = 15 * D, tLE = Math.tan(30 * D) + (c0 - c1) / (4 * len);
    const h = len * Math.cos(cant), lat = len * Math.sin(cant), rows = W.WINGLET_SIZING_ROWS;
    const wing = { le0: [0, 0, 0], le1: [cr - ct, b2, 0], c0: cr, c1: ct, ns: rows.wing, nc: rows.nc };
    const wl = { le0: [cr - c0, b2, 0], le1: [cr - c0 + len * tLE, b2 + lat, h], c0, c1, ns: rows.tip, nc: rows.nc, eps0: 0, eps1: 0 };
    const ref = { S, b2 }, at = (sol) => E.nonplanarCoefficients(sol, { ...ref, alpha: E.alphaForCL(sol, ref, 0.5) });
    const B = at(E.solveNonplanar([wing])), Wn = at(E.solveNonplanar([wing, wl]));
    const R = { eInv0: B.e, eRatio: Wn.e / B.e };
    const eOff = 0.621, eOnFlight = 0.702, CLxFlight = 0.266, eOn = W.wingletOswald(eOff, R);
    near("TM-81892: e with winglets over e without (fig. 7, 0.702/0.621)", eOn / eOff, eOnFlight / eOff, 0.03);
    const isa = E.makeISA(0)(1524), mu = E.viscosity(isa.T), V = Math.sqrt((2 * 16014) / (isa.rho * S * CLxFlight));
    const lw = c1 / c0, mac = (2 / 3) * c0 * (1 + lw + lw * lw) / (1 + lw);
    const F = W.panelDragArea({ mac, area: 0.5 * (c0 + c1) * len, taper: lw }, { tc: 0.13, rho: isa.rho, V, mu, a: isa.a });
    const dCD0 = F.dragArea / S, dK = (1 / eOff - 1 / eOn) / (Math.PI * AR);
    const dCD0flight = CLxFlight ** 2 * (1 / eOff - 1 / eOnFlight) / (Math.PI * AR);
    near("TM-81892: the zero-lift drag rise the flight's e and crossover imply", dCD0, dCD0flight, 0.20);
    near("TM-81892: the crossover lift coefficient (p. 7)", dK > 0 ? Math.sqrt(dCD0 / dK) : NaN, CLxFlight, 0.15);
    must("TM-81892: the 3 % bound cannot tell the shortcut e x r_e from the method", Math.abs(R.eRatio / (eOnFlight / eOff) - 1) > 0.03);
    notes.push(`TM-81892: e ratio ${fmt(eOn / eOff)} (flight ${fmt(eOnFlight / eOff)}; shortcut e r_e ${fmt(R.eRatio)}), `
      + `dCD0 ${fmt(dCD0)} (implied ${fmt(dCD0flight)}), crossover ${fmt(Math.sqrt(dCD0 / dK))} (0.266) at ${V.toFixed(1)} m/s`);
  }

  /* 2. the lattice the sizing uses, against a fine one */
  {
    let worst = 0;
    for (const [AR, taper] of [[6, 0.4], [9, 0.45], [12, 0.6], [8, 1]]) {
      const a = W.wingletRatios({ AR, taper }), f = W.wingletRatios({ AR, taper, rows: { wing: 80, tip: 24, nc: 4 } });
      near(`lattice ${a.rows.wing}/${a.rows.tip}/${a.rows.nc} against 80/24/4, AR ${AR} taper ${taper}: r_e`, a.eRatio, f.eRatio, 0.006);
      near(`lattice against 80/24/4, AR ${AR} taper ${taper}: r_M`, a.MrRatio, f.MrRatio, 0.006);
      worst = Math.max(worst, Math.abs(a.eRatio / f.eRatio - 1), Math.abs(a.MrRatio / f.MrRatio - 1));
    }
    notes.push(`lattice: worst 24/8/3 against 80/24/4 ${(worst * 100).toFixed(2)} %`);
  }

  /* 3. TP-1020: the gain and the moment rise with height */
  {
    const r = [0.5, 1, 1.5].map((height) => W.wingletRatios({ AR: 9, taper: 0.45, height }));
    must("the gain does not rise with height", r[0].eRatio > 1 && r[1].eRatio > r[0].eRatio && r[2].eRatio > r[1].eRatio);
    must("the root bending moment does not rise with height", r[0].MrRatio > 1 && r[1].MrRatio > r[0].MrRatio && r[2].MrRatio > r[1].MrRatio);
  }

  /* 4. which designs carry them */
  const run = (extra) => { const p = E.engineInputs({ ...E.DEFAULT_PARAMS, ...extra }, null); return { p, SR: E.runSizing(p) }; };
  const C = {
    def: run({}), lc: run({ configType: "liftcruise" }), plain: run({ winglets: false }),
    trW: run({ configType: "tiltrotor", winglets: true }), tr: run({ configType: "tiltrotor" }),
    hp: run({ configType: "hybridPusher" }), mc: run({ configType: "multicopter", winglets: true }),
    ownE: run({ eOsw: 0.8 }),
  };
  must("the default (hybrid) design is not built with winglets", C.def.SR.winglets?.on === true);
  must("the lift+cruise design is not built with winglets", C.lc.SR.winglets?.on === true);
  must("the designer's plain tips are not kept", C.plain.SR.winglets?.on === false);
  must("the tilt-rotor or hybrid pusher carries winglets nobody asked for", C.tr.SR.winglets?.on === false && C.hp.SR.winglets?.on === false);
  must("the designer's winglets on the tilt-rotor are not sized", C.trW.SR.winglets?.on === true);
  must("a wingless layout carries winglets", C.mc.SR.winglets?.on !== true && W.wingletsOn({ winglets: true }, { hasWing: false }) === false);
  /* The app reads the sized result: the Wing tips toggle shows what the sizing carries (a tip-rotor hybrid has
     none by default), and the mission builder flies the e the sizing flew, winglets included: SR.eOsw on every
     design, a computed e as much as a typed one (N-230; params.eOsw is empty whenever e is computed). */
  must("the Wing tips toggle does not show what the sizing carries", E.APP.includes("const on=(SR?.winglets ? SR.winglets.on===true :"));
  must("the mission builder flies the designer's plain-wing e, not the sizing's",
    E.APP.includes("polar: {rho: rhoCr, AR: params.AR, eOsw: SR.eOsw ?? params.eOsw, etaSys: params.etaSys}"));
  /* No default winglet where a rotor stands on the tip: tipRotorPair() against the tip rotors geometry.js draws,
     on every layout and count geometry-export.mjs sweeps, so the copy of its rule cannot drift. */
  {
    let pairs = 0, bad = "";
    for (const [cfg, ns] of [["hybrid", [6, 8, 12]], ["tiltrotor", [4, 6]], ["liftcruise", [4, 6, 8]], ["hybridPusher", [6, 8]]]) for (const n of ns) {
      const q = E.engineInputs({ ...E.DEFAULT_PARAMS, configType: cfg, nPropHover: n }, null), S0 = E.runSizing(q), g0 = E.aircraftGeometry(q, S0);
      const drawn = g0.bodies.filter((b) => b.kind === "rotor" && /^Tip rotor/.test(b.label || "")).length;
      const rule = W.tipRotorPair(E.resolveConfiguration(q, q.nPropHover));
      pairs += drawn > 0 ? 1 : 0;
      if (drawn !== rule) bad ||= `${cfg} n=${n}: ${drawn} tip rotors drawn, rule says ${rule}`;
      if (drawn > 0 && S0.winglets?.on) bad ||= `${cfg} n=${n}: default winglets beside ${drawn} tip rotors`;
      if (g0.collisions.some((c) => c.kind === "rotor-winglet")) bad ||= `${cfg} n=${n}: a rotor in a winglet`;
    }
    must(`a default winglet beside a tip rotor, or the rule drifted from geometry.js (${bad || pairs + " tip-rotor cases"})`, !bad && pairs >= 1);
  }

  /* 5. the sizing carries them */
  for (const [key, { p, SR }] of [["default", C.def], ["lift+cruise", C.lc]]) {
    const w = SR.winglets;
    if (!w?.on) continue;
    const R = W.wingletRatios({ AR: p.AR, taper: p.taper, height: w.height });
    near(`${key}: e = 1/(1/e_osw + (1/e_inv0)(1/r_e - 1)) on this wing's AR and taper`, w.eOsw, W.wingletOswald(w.eOswPlain, R), 1e-12);
    near(`${key}: the sizing flies that e`, SR.eOsw, w.eOsw, 0, 1e-6);
    must(`${key}: the winglets do not raise e`, w.eOsw > w.eOswPlain && R.eRatio > 1);
    must(`${key}: the design flies its own L/D, but the result says the drag saving is not flown`, w.ldFlown === true);
    {
      const geoS = E.aircraftGeometry(p, SR), wl = geoS.bodies.find((b) => b.kind === "winglet");
      const spec = E.buildSheet(geoS, null, { layoutKey: p.configType ?? "hybrid" }).title.spec;
      must(`${key}: the blueprint sheet does not name the sized winglets (${spec.join(" | ")})`,
        !!wl && spec.some((s) => s.startsWith("2 WINGLETS") && s.includes(`${wl.h.toFixed(2)}`)));
    }
    const ct = Number(SR.Ct_);
    near(`${key}: panel area = 0.5 (0.65 + 0.21) c_t . h c_t / cos 15`, w.areaEach, 0.5 * 0.86 * ct * (w.height * ct) / Math.cos(15 * D), 2e-3);
    const FF = (1 + 2 * w.tc + 100 * w.tc ** 4) * 1.05, Cf = 0.455 / Math.log10(w.Re) ** 2.58 / (1 + 0.144 * SR.Mach ** 2) ** 0.65;
    near(`${key}: the winglets' Cf is the engine's form at their Reynolds number`, w.Cf, Cf, 2e-3);
    near(`${key}: the winglets' form factor`, w.FF, FF, 1e-12);
    near(`${key}: drag area = 2 Cf FF Swet, both winglets`, w.dragArea,
      2 * w.Cf * w.FF * 2 * w.areaEach * (1 + 0.25 * w.tc * (1 + 0.25 * w.tipChord / w.rootChord)), 1e-9);
    near(`${key}: post-loop CD0 of the winglets = D/q over S (SR.Swing is rounded)`, w.CD0, w.dragArea / SR.Swing, 1e-3);
    near(`${key}: the loop's drag area carries the winglets`, SR.dragAreas?.winglets ?? 0, w.dragArea, 0.01, 1e-4);
    const parts = Object.entries(SR.dragAreas || {}).filter(([k, v]) => k !== "total" && Number.isFinite(v)).reduce((s, [, v]) => s + v, 0);
    near(`${key}: the loop's drag areas add up`, parts, SR.dragAreas?.total, 0, 6e-4);
    near(`${key}: the drag pie adds up to CD0tot`, SR.dragComp.reduce((s, d) => s + d.val, 0), SR.CD0tot, 0, 6e-5);
    near(`${key}: own mass 2 x 13.9 kg/m^2 x panel area`, w.ownKg, 2 * 13.9 * w.areaEach, 0.01);
    const g0 = { MTOW: SR.MTOW, Swing: SR.Swing, bWing: SR.bWing, nz: SR.nUltimate };
    const box0 = E.wingBox(p, g0), box1 = E.wingBox(p, { ...g0, bendingAdd: W.bendingIncrement(R) });
    must(`${key}: no extra wing-box material for the winglets' bending`, w.wingBoxKg > 0);
    near(`${key}: wing-box increment = box with the bending increment - box without`, w.wingBoxKg, box1.mass - box0.mass, 0.05);
    const tf = p.structTechFactor ?? E.WEIGHT_CONSTANTS.structTechFactor;
    near(`${key}: the wing group is charged both, at the structure's technology factor`, w.massKg, (w.ownKg + w.wingBoxKg) * tf, 1e-9);
    /* 2e-3: the result's MTOW, area and span are rounded; the increment is 3.5 % */
    near(`${key}: the post-loop wing box carries the bending increment at the root`, SR.rootBendingKNm, box0.rootBendingNm * (1 + R.dM[0]) / 1000, 2e-3);
    notes.push(`${key}: e ${fmt(w.eOswPlain)} -> ${fmt(w.eOsw)}, D/q ${fmt(w.dragArea)} m^2, ${w.ownKg.toFixed(2)} + ${w.wingBoxKg.toFixed(2)} kg, root moment x ${(1 + R.dM[0]).toFixed(4)}`);
  }
  {
    const w = C.ownE.SR.winglets;
    must("the designer's own e is not carried through the winglet", w?.on === true && w.eOswPlain === 0.8);
    if (w?.on) near("the designer's own e, with the winglets", w.eOsw, W.wingletOswald(0.8, W.wingletRatios({ AR: C.ownE.p.AR, taper: C.ownE.p.taper, height: w.height })), 1e-12);
    near("plain tips fly the plain e", C.plain.SR.eOsw, C.def.SR.winglets?.eOswPlain, 0, 2e-6);
  }

  /* 6. the referents fly as built */
  must("TECH_BASELINE fits the layout's winglets to the reference aircraft", E.TECH_BASELINE.winglets === false);
  for (const v of E.NASA_VEHICLES) {
    const pv = E.paramsFor(v);
    must(`NASA ${v.key} does not set winglets false`, pv.winglets === false);
    if (/lift|cruise|hybrid/i.test(String(pv.configType))) {
      must(`NASA ${v.key} is sized with winglets`, E.runSizing(pv).winglets?.on !== true);
      /* NASA's decks fly a target L/D: with winglets fitted, the result must say the drag saving is not flown */
      if (pv.useTargetLD === true) must(`NASA ${v.key} with winglets at a target L/D: the result claims the drag saving is flown`, E.runSizing({ ...pv, winglets: true }).winglets?.ldFlown === false);
    }
  }

  /* 7. drawn as sized */
  for (const [key, { p, SR }] of [["default", C.def], ["lift+cruise", C.lc], ["plain tips", C.plain], ["tilt-rotor with winglets", C.trW]]) {
    const geo = E.aircraftGeometry(p, SR), wing = geo.bodies.find((b) => b.kind === "wing");
    const wl = geo.bodies.filter((b) => b.kind === "winglet"), w = SR.winglets;
    must(`${key}: ${wl.length} winglet bodies drawn for winglets ${w?.on ? "on" : "off"}`, wl.length === (w?.on ? 2 : 0));
    if (!w?.on || !wing) continue;
    const xTipTE = wing.x + (wing.span / 2) * Math.tan((wing.sweepDeg || 0) * D) + wing.tipChord;
    const zTip = wing.z + (wing.span / 2) * Math.tan((wing.dihedralDeg || 0) * D);
    for (const b of wl) {
      must(`${key}: ${b.label} not drawn at the sized size`, b.h === w.h && b.rootChord === w.rootChord && b.tipChord === w.tipChord && b.span === w.length && b.cantDeg === w.cantDeg);
      near(`${key}: ${b.label} root trailing edge on the wing's tip trailing edge`, b.x + b.rootChord, xTipTE, 0, 1e-9);
      near(`${key}: ${b.label} on the tip`, Math.abs(b.y), wing.span / 2, 0, 1e-9);
      near(`${key}: ${b.label} at the tip's height`, b.z, zTip, 0, 1e-9);
    }
    near(`${key}: the drawn winglets carry their own mass`, wl.reduce((s, b) => s + b.massKg, 0), w.ownKg, 1e-9);
    const groups = SR.weightGroupsRaw || {}, cg = { x: Number(SR.xCGtotal) || 4, y: 0, z: 0 };
    const I1 = E.inertiaTensor(groups, geo.bodies, cg), I0 = E.inertiaTensor(groups, geo.bodies.filter((b) => b.kind !== "winglet"), cg);
    near(`${key}: the inertia keeps the total mass`, I1.massAccounted, I0.massAccounted, 0, 0.11);
    must(`${key}: the winglets' mass is not at the tips (Ixx ${I1.Ixx} vs ${I0.Ixx})`, I1.Ixx > I0.Ixx + 0.5 * w.ownKg * (wing.span / 2) ** 2 * 0.5);
    must(`${key}: the extents miss the winglet tips`, geo.extents.zMax >= wing.z + w.h - 1e-9);
    const clear = (geo.wingletClearance || []).reduce((m, c) => Math.min(m, c.clearanceM), Infinity);
    const hit = geo.collisions.filter((c) => c.kind === "rotor-winglet").length;
    if (key === "tilt-rotor with winglets") must(`${key}: the tip rotors are not found in the winglets (clearance ${clear})`, hit > 0 && clear < 0);
    else must(`${key}: a rotor in a winglet (clearance ${clear})`, hit === 0 && clear > 0 && Number.isFinite(clear));
    if (key === "default") {
      const s = E.generateVSP3File(p, SR);
      for (const [nm, side] of [["WingletR", 1], ["WingletL", -1]]) {
        const i = s.indexOf(`<Name>${nm}</Name>`), blk = i < 0 ? "" : s.slice(i, s.indexOf("</XForm>", i));
        const val = (k) => Number((blk.match(new RegExp(`<${k} Value="([^"]+)"`)) || [])[1]);
        must(`.vsp3: no ${nm} geom`, i >= 0);
        if (i < 0) continue;
        near(`.vsp3 ${nm}: its area is the sized panel's`, val("TotalArea"), w.areaEach, 1e-9);
        near(`.vsp3 ${nm}: on the tip`, val("Y_Location"), side * wing.span / 2, 0, 1e-9);
        near(`.vsp3 ${nm}: stood at the cant`, val("X_Rotation"), side > 0 ? 90 - w.cantDeg : 90 + w.cantDeg, 0, 1e-9);
      }
    }
  }
  return { out, notes };
}

const MUTANTS = [
  { name: "e times r_e (the shortcut)", file: "src/engine/winglet.js",
    from: "return 1 / (1 / eOsw + (1 / R.eInv0) * (1 / R.eRatio - 1));", to: "return eOsw * R.eRatio;" },
  { name: "the induced gain left out of the sizing", file: "src/engine.js",
    from: "const eOswUsed=wlR_ ? wingletOswald(eOswPlain, wlR_) : eOswPlain;", to: "const eOswUsed=eOswPlain;" },
  { name: "the ratios of a rectangular wing", file: "src/engine.js",
    from: "wingletRatios({ AR:p.AR, taper:p.taper, height:wlH_ })", to: "wingletRatios({ AR:p.AR, taper:1, height:wlH_ })" },
  { name: "a lattice too coarse", file: "src/engine/winglet.js",
    from: "WINGLET_SIZING_ROWS = Object.freeze({ wing: 24, tip: 8, nc: 3 });", to: "WINGLET_SIZING_ROWS = Object.freeze({ wing: 6, tip: 2, nc: 1 });" },
  { name: "no profile drag in the loop", file: "src/engine.js",
    from: "const fDqWinglet_i=wlDrag_i ? wlDrag_i.dragArea : 0;", to: "const fDqWinglet_i=0;" },
  { name: "no profile drag after the loop", file: "src/engine.js",
    from: "const CD0wl=wlDragPost ? wlDragPost.dragArea/Swing : 0;", to: "const CD0wl=0;" },
  { name: "CD0tot leaves the winglets out", file: "src/engine.js",
    from: "CD0blade+CD0m+CD0wl):null;", to: "CD0blade+CD0m):null;" },
  { name: "profile drag of one winglet", file: "src/engine/winglet.js",
    from: "dragArea: 2 * Cf * FF * SwetEach", to: "dragArea: Cf * FF * SwetEach" },
  { name: "no own weight", file: "src/engine/winglet.js",
    from: "return 2 * U * wingletPanel(ct, height).area;", to: "return 0;" },
  { name: "no bending increment in the wing box", file: "src/engine/wingbox.js",
    from: "if (typeof g.bendingAdd === \"function\")", to: "if (false)" },
  { name: "the post-loop wing box without the increment", file: "src/engine.js",
    from: "...(wlBend_ ? { bendingAdd: wlBend_ } : {})", to: "" },
  { name: "the weights drop the winglets (drawn, not sized)", file: "src/engine/weights.js",
    from: "const winglets = (g.hasWing === false) ? 0 : Math.max(0, g.wingletKg ?? 0);", to: "const winglets = 0;" },
  { name: "the designer's plain tips ignored", file: "src/engine/winglet.js",
    from: "if (p?.winglets === true || p?.winglets === false) return p.winglets;", to: "if (p?.winglets === true) return true;" },
  { name: "a reference aircraft flies the layout's winglets", file: "validation/reference-aircraft.js",
    from: "  winglets:       false,", to: "  winglets:       true," },
  { name: "a NASA vehicle flies the layout's winglets", file: "validation/nasa-vehicles.js",
    from: "    winglets: false,", to: "" },
  { name: "the winglet drawn off the trailing edge", file: "src/engine/geometry.js",
    from: "x: xTE - WLs.rootChord,", to: "x: xTE," },
  { name: "the rotor clearance without the disc's radius", file: "src/engine/geometry.js",
    from: "if (t >= 0 && t <= 1) clear = chordDist(r, t) - r.radius;", to: "if (t >= 0 && t <= 1) clear = chordDist(r, t);" },
  { name: "the inertia counts the winglets twice", file: "src/engine/inertia.js",
    from: "groups = { ...groups, wing: groups.wing - wlKg };", to: "groups = { ...groups };" },
  { name: "the target-L/D case claims the drag saving", file: "src/engine.js",
    from: "ldFlown:p.useTargetLD!==true,", to: "ldFlown:true," },
  { name: "the Wing tips toggle from the params alone", file: "src/App.jsx",
    from: "const on=(SR?.winglets ? SR.winglets.on===true :", to: "const on=(false ? SR.winglets.on===true :" },
  { name: "the mission builder on the plain-wing e", file: "src/App.jsx",
    from: "eOsw: SR.eOsw ?? params.eOsw, etaSys: params.etaSys}", to: "eOsw: params.eOsw, etaSys: params.etaSys}" },
  { name: "default winglets beside a tip rotor", file: "src/engine/winglet.js",
    from: "return cap?.winglets === true && tipRotorPair(cfg) === 0;", to: "return cap?.winglets === true;" },
  { name: "the tip-rotor rule drifted from geometry.js", file: "src/engine/winglet.js",
    from: "return (!noBooms && nTilting >= 2 && ((nStopped + nTilting - 2) <= 4 || nTilting === 2)) ? 2 : 0;", to: "return (!noBooms && nTilting >= 2 && ((nStopped + nTilting - 2) <= 2 || nTilting === 2)) ? 2 : 0;" },
  { name: "the blueprint sheet without the winglets", file: "src/engine/blueprint-sheet.js",
    from: "const wlt = bodies.find((b) => b.kind === \"winglet\");", to: "const wlt = null;" },
  { name: "the .vsp3 file without the winglets", file: "src/export/vsp3.js",
    from: "else if (b.kind === \"winglet\") {", to: "else if (false) {" },
];

let fail = false;
try {
  const E = await engineWith();
  const { out, notes } = findings(E);
  console.log("Winglets in the sizing (NASA TM-81892, TN D-8260, TP-1020; CHG-137): the engine as it is");
  if (out.length) { fail = true; for (const x of out) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check");
  for (const n of notes) console.log("        " + n);
  if (!process.argv.includes("--no-mutants")) {
    console.log("\nMutants: each must be caught");
    for (const m of MUTANTS) {
      const Em = await engineWith([m]);   /* a mutant that does not apply is the harness's error, never a catch */
      let f;
      try { f = findings(Em).out; } catch (e) { f = [`threw: ${e.message}`]; }
      if (f.length) console.log(`  PASS  caught: ${m.name}   (${f[0].slice(0, 110)})`);
      else { fail = true; console.log(`  FAIL  NOT caught: ${m.name}`); }
    }
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
console.log(fail ? "\nWinglets in the sizing: FAILED" : "\nWinglets in the sizing: all checks pass, all mutants caught");
if (fail) process.exit(1);
