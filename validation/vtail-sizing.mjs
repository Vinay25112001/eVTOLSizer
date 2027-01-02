/* =====================================================================
   V-TAIL SIZING GATE: one angle, NACA TR-823's relations (CHG-135)
   =====================================================================
   SOURCE, READ FOR THIS CHANGE. Purser & Campbell 1945, "Experimental
   verification of a simplified vee-tail theory and analysis of available
   data on complete models with vee tails", NACA Report 823 (NTRS
   19930091901):
     eq. (13)-(16)  S_h = S_vee cos^2 G, S_v = S_vee sin^2 G, so at equal
                    lift-curve slopes a vee of the conventional tail's
                    area, at tan^2 G = S_v/S_h, matches it in both axes;
     eq. (10)       the vee's control side force against its control lift
                    is K tan G: each panel's normal force resolves into
                    cos G of lift and sin G of side force;
     eq. (17a/b)    at equal area and equal tau the vee's control power is
                    1/cos G (pitch) and 1/sin G (yaw) times the conventional
                    tail's, so the vee needs cos G and sin G of the
                    conventional surfaces' deflection, not 1/cos and 1/sin;
     eq. (18a)      tau_vee / tau_h = cos G.
   The simplified theory is stated for dihedrals up to about 40 deg; the
   engine's least-area angle on every default is 38.0 deg.

   WHAT IS CHECKED, on every winged default layout, a vee told to keep a
   30 deg input, and a small tail whose ruddervator chord binds:
   1. The tail weight the sizing loop converges on is the tail built:
      weightGroups.vtail against Wvt_total, or tailWeightConventional on
      the hybrid built with its other tail, NASA RAVEN's fin and
      all-moving stabilator (params.tailType "conventional", CHG-136), with
      and without v01_003's ventral fin (p.ventralOverFin). Before CHG-135
      the vee was costed at the 45 deg input (24 % heavy, F-135); before
      CHG-136 the fin and stabilator's loop costed a ventral fin the tail
      built does not carry, about 0.5 kg (N-227).
   2. eq. (16): at the least-area angle the vee's area is Sh_req + Sv_req.
   3. Pitch trim from a force balance written here, not the engine's
      equivalence: the tail lift the section moment needs is
      -CM q S MAC / (eta lv), and the vee's control lift per radian is
      q S_vee CLa tau cos G, so delta = -CM S MAC / (eta lv S_vee CLa tau
      cos G). A conventional tail's stabilator has S_stab in place of
      S_vee cos G.
   4. Yaw trim the same way: the side force |CY_b| b q S against the
      opposed deflection's q S_vee CLa tau sin G (the fin's S_v on a
      conventional tail).
   5. The ruddervator chord the engine calls the least that trims is the
      least by the force balance of 3, and requiredChordFraction itself
      returns the least chord at a dihedral of 38 deg.
   6. The 3-D model is drawn at the angle sized, also when the input is
      kept.
   7. The reported V-tail drag wets both panels on both sides: on the
      defaults (least-area angle) CD0vt S agrees with the sizing's own tail
      drag area to 20 %. The two take skin friction at different Reynolds
      numbers (the tail's chord, the wing's), about 13 % apart on a small
      tail; the defect this guards against is a factor of 2.
   8. A rotor clears the V-tail where its disc lies over the panel, and the
      booms run under the wing as every reference drawing has them
      (research/3d-design-spec.md). The height needed is worked here from
      the drawn panel: at 4000 lateral stations the disc's chord in plan,
      radius grown by 0.0775 D, against the panel's chord there (leading
      edge x_root + s tan(sweep), s = y / cos G, tapered root to tip); the
      hub must stand 0.0775 D above the highest station where they overlap.
      Before CHG-136 the engine took a box to the tip's height instead
      (N-228), which put two of the default's booms above the wing.
   KNOWN LIMIT, RECORDED NOT FIXED: the sizing's tail drag area is the
   conventional tail's (Sh + Sv), which a vee at tan^2 G = Sv/Sh matches
   exactly (eq. 16). A vee KEPT at another angle (autoVtGamma:false, which
   only a design file can set) is larger, max(Sh/cos^2, Sv/sin^2), and its
   drag in the sizing does not follow it; its weight does. So check 7 is
   not run on the kept-angle case.
   The angle G in 3-5 is computed here: atan(sqrt(Sv_req/Sh_req)), or the
   input when autoVtGamma is false. Every check is then run against
   mutants of the engine that put back what CHG-135 removed, and each
   mutant must be caught.

   ASSUMPTIONS SHARED WITH THE ENGINE, NOT TESTED HERE: eta 0.90, CY_b
   -0.30 per rad and 2 deg sideslip (engine.js, recorded there as
   assumptions); the side-force slope equal to the lift slope (P&C's K = 1),
   which is the same equal-slope assumption the area relations make.
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ETA = 0.90, CYB = 0.30, BETA = 2 * Math.PI / 180, RAD = Math.PI / 180;

/* the engine, built with any mutant applied as text */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".vtail-sizing-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export { CONFIG_DEFAULTS, solveRotorDiameter } from ${at("src/engine/configuration.js")};`,
    `export { aircraftGeometry } from ${at("src/engine/geometry.js")};`,
    `export { requiredChordFraction, tauEffectiveness, ELEVATOR_DEFLECTION_MAX_DEG, RUDDERVATOR_CHORD_FRAC_MIN, RUDDERVATOR_CHORD_FRAC_MAX } from ${at("src/engine/control-surfaces.js")};`,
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
  return import(pathToFileURL(outfile).href);
}

/* every check, on one build of the engine; returns the failures */
function findings(E) {
  const out = [];
  const near = (what, got, want, rel, abs = 0) => {
    if (!(Math.abs(got - want) <= rel * Math.abs(want) + abs)) out.push(`${what}: ${(+got).toFixed(4)}, want ${(+want).toFixed(4)}`);
  };
  const base = (key) => {
    const d = E.CONFIG_DEFAULTS[key], D = E.DEFAULT_PARAMS;
    const p0 = { ...D, configType: key, nPropHover: d.nRotors, vCruise: d.vCruise_ms ?? D.vCruise,
      tipSpeed: d.tipSpeed_ms ?? D.tipSpeed, LD: d.LD_target ?? D.LD, etaHov: d.etaHov ?? D.etaHov };
    return { ...p0, propDiam: E.solveRotorDiameter(key, p0, E.runSizing)?.propDiam ?? p0.propDiam };
  };
  const cases = [];
  for (const key of Object.keys(E.CONFIG_DEFAULTS)) {
    const p = base(key), SR = E.runSizing(E.engineInputs(p, null));
    if (SR.Svt_total > 0 && SR.Swing > 0) cases.push({ name: key, p, SR });
  }
  if (cases.length < 4) out.push(`only ${cases.length} winged layouts`);
  /* THE HYBRID'S OTHER TAIL. Since CHG-136 no default layout builds a fin
     and stabilator, so those checks run only on these two cases; the count
     below fails if the choice stops reaching the engine. */
  const hy = cases.find((c) => c.name === "hybrid");
  if (!hy) out.push("no hybrid case");
  else for (const [name, over] of [["hybrid, fin + stabilator", { tailType: "conventional" }],
      ["hybrid, fin + stabilator + v01_003's ventral fin", { tailType: "conventional", ventralOverFin: 0.2533 / 0.8392 }]]) {
    const p = { ...hy.p, ...over };
    cases.push({ name, p, SR: E.runSizing(E.engineInputs(p, null)) });
  }
  const nConv = cases.filter((c) => c.SR.tailType === "conventional").length;
  if (nConv !== 2) out.push(`${nConv} fin-and-stabilator cases, want the hybrid's 2`);
  const lc = cases.find((c) => c.name === "liftcruise");
  if (lc) for (const [name, over] of [["liftcruise, input 30 deg kept", { autoVtGamma: false, vtGamma: 30 }],
                                       ["liftcruise, Ch 0.045", { vtCh: 0.045 }],
                                       /* twice the tail volume: on four rotors the aft discs lay over the panel
                                          high up; on eight (CHG-142) they clear it */
                                       ["liftcruise, twice the tail volume", { vtCh: 0.9, vtCv: 0.064 }]]) {
    const p = { ...lc.p, ...over };
    cases.push({ name, p, SR: E.runSizing(E.engineInputs(p, null)) });
  }
  /* THE FOUR-ROTOR LIFT+CRUISE, its count before CHG-142: its larger aft discs lie over the vee's panel, so the rotor
     clearance of check 8 binds (with eight rotors no aft disc reaches the panel below three times the tail volume). */
  if (lc) {
    const p4 = { ...lc.p, nPropHover: 4 };
    p4.propDiam = E.solveRotorDiameter("liftcruise", p4, E.runSizing)?.propDiam ?? p4.propDiam;
    for (const [name, over] of [["liftcruise at four rotors, input 30 deg kept", { autoVtGamma: false, vtGamma: 30 }],
                                 ["liftcruise at four rotors, twice the tail volume", { vtCh: 0.9, vtCv: 0.064 }]]) {
      const p = { ...p4, ...over };
      cases.push({ name, p, SR: E.runSizing(E.engineInputs(p, null)) });
    }
  }
  let interior = 0, binds = 0;
  const dragRatio = [];
  for (const { name, p, SR } of cases) {
    const conv = SR.tailType === "conventional";
    const G = p.autoVtGamma === false ? p.vtGamma * RAD : Math.atan(Math.sqrt(SR.Sv_req / SR.Sh_req));
    /* 1 */
    const built = conv ? SR.tailWeightConventional : SR.Wvt_total;
    near(`${name}: tail weight in the sizing against the tail built`, SR.weightGroups.vtail, built, 0.01, 0.06);
    /* 2 */
    if (!conv && p.autoVtGamma !== false)
      near(`${name}: eq. (16) vee area against Sh_req + Sv_req`, SR.Svt_total, SR.Sh_req + SR.Sv_req, 0.002, 0.002);
    /* 3 */
    const CLt = SR.CLaH * SR.tauRuddervator;
    const pitchArea = conv ? SR.stabArea : SR.Svt_total * Math.cos(G);
    const dPitch = -(SR.selAF.CM * SR.Swing * SR.MAC) / (ETA * SR.lv * pitchArea * CLt) / RAD;
    near(`${name}: pitch trim, deg`, SR.delta_rv_deg, dPitch, 0.01, 0.011);
    /* 4 */
    const yawArea = conv ? SR.Sv_eff : SR.Svt_total * Math.sin(G);
    const dYaw = (CYB * BETA * SR.Swing) / (yawArea * CLt) / RAD;
    near(`${name}: yaw trim, deg`, SR.delta_yaw_rv_deg, dYaw, 0.01, 0.011);
    /* 5: the least chord by the force balance of 3. G and the vee area are rebuilt from Sv_req, Sh_req and Svt_total
       as reported (3 dp): on a small steep vee that rounding alone moves the chord by up to 7e-4 (liftcruise, Ch 0.045,
       68 deg, CHG-142), so the chord is held to the band the reported areas allow, plus 1e-4 (it is reported to 4 dp). */
    const lim = E.ELEVATOR_DEFLECTION_MAX_DEG;
    const lo = E.RUDDERVATOR_CHORD_FRAC_MIN, hi = E.RUDDERVATOR_CHORD_FRAC_MAX;
    const chordAt = (area) => {
      const at = (cf) => Math.abs(-(SR.selAF.CM * SR.Swing * SR.MAC) / (ETA * SR.lv * area * SR.CLaH * E.tauEffectiveness(cf)) / RAD);
      return at(hi) > lim ? null : at(lo) <= lim ? lo : (() => { let a = lo, b = hi; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (at(m) <= lim) b = m; else a = m; } return b; })();
    };
    const want = chordAt(pitchArea), h = 5e-4;
    const box = conv ? [pitchArea] : (p.autoVtGamma === false ? [G] : [Math.atan(Math.sqrt((SR.Sv_req - h) / (SR.Sh_req + h))), Math.atan(Math.sqrt((SR.Sv_req + h) / (SR.Sh_req - h)))])
      .flatMap((g) => [SR.Svt_total - h, SR.Svt_total + h].map((s) => s * Math.cos(g)));
    const band = [want, ...box.map(chordAt)].filter((w) => w != null);
    if (want != null && want > lo) interior++;
    if ((want == null) !== (SR.rvChordRequired == null)) out.push(`${name}: least chord ${SR.rvChordRequired}, the force balance says ${want}`);
    else if (want != null && !(SR.rvChordRequired >= Math.min(...band) - 1e-4 && SR.rvChordRequired <= Math.max(...band) + 1e-4))
      out.push(`${name}: least ruddervator chord: ${(+SR.rvChordRequired).toFixed(4)}, want ${want.toFixed(4)} (${Math.min(...band).toFixed(4)} to ${Math.max(...band).toFixed(4)} on the areas as reported)`);
    /* 6 */
    const g = E.aircraftGeometry(E.engineInputs(p, null), SR);
    const vt = (g.bodies ?? []).find((b) => b.kind === "vtail");
    if (!conv) {
      if (!vt) out.push(`${name}: no V-tail in the 3-D model`);
      else near(`${name}: V-tail drawn at, deg`, vt.dihedralDeg, G / RAD, 0, 0.051);
    }
    /* 8 */
    const wingB = (g.bodies ?? []).find((b) => b.kind === "wing");
    const booms = (g.bodies ?? []).filter((b) => b.kind === "boom" && b.stations);
    /* the designs the reference drawings show: each layout's default and the hybrid's two tails */
    const drawn = !!E.CONFIG_DEFAULTS[name] || name.startsWith("hybrid,");
    if (drawn && wingB && booms.length && !booms.every((b) => b.z < wingB.z))
      out.push(`${name}: booms at z ${booms.map((b) => b.z.toFixed(3)).join(" ")}, the wing at ${wingB.z.toFixed(3)}: not all under it`);
    if (vt) {
      const gm = vt.dihedralDeg * RAD, tw = Math.tan((vt.sweepDeg ?? 0) * RAD), yTip = vt.span * Math.cos(gm);
      for (const r of (g.bodies ?? []).filter((b) => b.kind === "rotor")) {
        const R0 = r.radius ?? r.diameter / 2, D = 2 * R0, Rc = R0 + 0.0775 * D;
        let need = -Infinity;
        for (let i = 0; i <= 4000; i++) {
          const y = yTip * i / 4000, dy = y - Math.abs(r.y);
          if (Math.abs(dy) >= Rc) continue;
          const hw = Math.sqrt(Rc * Rc - dy * dy), sp = y / Math.cos(gm), xle = vt.x + sp * tw;
          const c = vt.rootChord + (vt.tipChord - vt.rootChord) * sp / vt.span;
          if (xle < r.x + hw && xle + c > r.x - hw) need = Math.max(need, vt.z + y * Math.tan(gm) + 0.0775 * D);
        }
        if (r.z < need - 0.005) out.push(`${name}: ${r.label} hub at z ${r.z.toFixed(3)}, its disc over the V-tail needs ${need.toFixed(3)}`);
        if (Math.abs(r.z - need) <= 0.005) binds++;
      }
    }
    /* 7 */
    if (!conv && E.CONFIG_DEFAULTS[name]) {
      near(`${name}: reported V-tail drag area against the sizing's tail drag area`, SR.CD0vt * SR.Swing, SR.fDqTailSizing, 0.20);
      dragRatio.push(SR.CD0vt * SR.Swing / SR.fDqTailSizing);
    }
  }
  if (interior < 1) out.push("no case where the least chord lies inside the band: check 5 would be blind");
  if (binds < 1) out.push("no rotor whose height the V-tail sets: check 8's clearance would be blind");
  if (dragRatio.length < 3) out.push(`check 7 ran on ${dragRatio.length} vee defaults`);
  findings.note = `drag ratio ${Math.min(...dragRatio).toFixed(3)}-${Math.max(...dragRatio).toFixed(3)}, ${interior} case(s) with the least chord inside the band`;
  /* 5, the function itself at 38 deg, where cos G matters */
  const CLa = 3.2, G38 = 38 * RAD, lim = E.ELEVATOR_DEFLECTION_MAX_DEG * RAD;
  const dCL = lim * CLa * E.tauEffectiveness(0.32) / Math.cos(G38);   // trims at exactly 32 % chord
  const cf = E.requiredChordFraction({ dCLreq: dCL, CLalpha: CLa, gamma: G38 });
  const defl = (c) => dCL / (CLa * E.tauEffectiveness(c)) * Math.cos(G38);
  if (cf == null || Math.abs(cf - 0.32) > 0.001 || !(defl(cf) <= lim * 1.0001) || !(defl(cf - 0.002) > lim)) out.push(`requiredChordFraction at 38 deg: ${cf}, not the least chord that trims`);
  return out;
}

const MUTANTS = [
  { name: "the loop costs the vee at the input angle", file: "src/engine.js",
    from: "const gam_i=(p.autoVtGamma===false||!(Svr_i/Shr_i>=0))?p.vtGamma*Math.PI/180:Math.atan(Math.sqrt(Svr_i/Shr_i));",
    to: "const gam_i=p.vtGamma*Math.PI/180;" },
  { name: "the loop drops the ventral fin asked for", file: "src/engine.js",
    from: "const vFrac_i = p.ventralOverFin ?? 0;", to: "const vFrac_i = 0;" },
  { name: "the loop costs a ventral fin not asked for (N-227)", file: "src/engine.js",
    from: "const vFrac_i = p.ventralOverFin ?? 0;", to: "const vFrac_i = p.ventralOverFin ?? (0.2533 / 0.8392);" },
  { name: "the loop costs a vee on a fin and stabilator", file: "src/engine.js",
    from: "const convTail_i = resolveTailType(p, cfgOut?.capabilities) === \"conventional\";", to: "const convTail_i = false;" },
  { name: "the designer's tail choice ignored", file: "src/engine/configuration.js",
    from: "if (want != null && Array.isArray(allowed) && allowed.includes(want)) return want;", to: "if (false) return want;" },
  { name: "the tail sized at the input angle", file: "src/engine.js",
    from: "const gammaUsed = (p.autoVtGamma === false ||", to: "const gammaUsed = (true ||" },
  { name: "pitch: 1/cos G again (N-226)", file: "src/engine.js",
    from: "delta_e_equiv*Math.cos(tailConventional?0:gammaUsed)", to: "delta_e_equiv/Math.cos(tailConventional?0:gammaUsed)" },
  { name: "pitch: the input angle", file: "src/engine.js",
    from: "delta_e_equiv*Math.cos(tailConventional?0:gammaUsed)", to: "delta_e_equiv*Math.cos(tailConventional?0:vtGamma)" },
  { name: "pitch: the vee factor on an elevator", file: "src/engine.js",
    from: "delta_e_equiv*Math.cos(tailConventional?0:gammaUsed)", to: "delta_e_equiv*Math.cos(gammaUsed)" },
  { name: "yaw: 1/sin G again (N-226)", file: "src/engine.js",
    from: "CLaH*tau_rv)*sinG*180", to: "CLaH*tau_rv)/sinG*180" },
  { name: "yaw: the input angle", file: "src/engine.js",
    from: "Math.max(1e-6,Math.sin(gammaUsed))", to: "Math.max(1e-6,Math.sin(vtGamma))" },
  { name: "least chord: the input angle", file: "src/engine.js",
    from: "gamma:tailConventional?0:gammaUsed}", to: "gamma:vtGamma}" },
  { name: "least chord: 1/cos G again (N-226)", file: "src/engine/control-surfaces.js",
    from: "need / (CLalpha * tauEffectiveness(cfc)) * cosG;", to: "need / (CLalpha * tauEffectiveness(cfc)) / cosG;" },
  { name: "drawn at the optimum when the input is kept", file: "src/engine/geometry.js",
    from: "dihedralDeg: (p.autoVtGamma === false ? Number(p.vtGamma) : Number(SR.vtGamma_opt))", to: "dihedralDeg: (Number(SR.vtGamma_opt))" },
  { name: "the rotor clears a box to the tail's tip again (N-228)", file: "src/engine/geometry.js",
    from: "return xLE < st.x + hw && xLE + c > st.x - hw;", to: "return true;" },
  { name: "the overlap's edge from the scan alone, no bisection", file: "src/engine/geometry.js",
    from: "for (let k = 0; k < 40 && b2 > a; k++)", to: "for (let k = 0; k < 0 && b2 > a; k++)" },
  { name: "the rotor left in the V-tail", file: "src/engine/geometry.js",
    from: "zThis = Math.max(zThis, zTail + 0.0775 * D);", to: "zThis = zThis;" },
  { name: "the tail's sweep left out of the rotor clearance", file: "src/engine/geometry.js",
    from: "xLE = vtRef.x + sp * tanSw;", to: "xLE = vtRef.x + sp * 0;" },
  { name: "V-tail drag wets one panel", file: "src/engine.js",
    from: "const Swvt=2*Svt_total*(1+", to: "const Swvt=2*Svt_panel*(1+" },
];

let fail = false;
try {
  const E = await engineWith();
  const f0 = findings(E);
  console.log("V-tail sizing (NACA TR-823, CHG-135): the engine as it is");
  if (f0.length) { fail = true; for (const x of f0) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check, on every winged default, a kept 30 deg input and a binding chord (" + findings.note + ")");
  console.log("\nMutants: each must be caught");
  for (const m of MUTANTS) {
    const f = findings(await engineWith([m]));
    if (f.length) console.log(`  PASS  caught: ${m.name}   (${f[0].slice(0, 90)})`);
    else { fail = true; console.log(`  FAIL  NOT caught: ${m.name}`); }
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
console.log(fail ? "\nV-tail sizing: FAILED" : "\nV-tail sizing: all checks pass, all mutants caught");
if (fail) process.exit(1);
