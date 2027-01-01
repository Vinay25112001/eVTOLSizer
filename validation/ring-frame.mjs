/* =====================================================================
   THE MULTICOPTER'S RING FRAME, MOTOR PODS AND EGG CABIN (CHG-139)
   =====================================================================
   The user's multicopter picture (MC-VTOL-3V-05, "see this and follow
   this", 2026-12-31) has eight rotors on radial arms joined by a ring of
   tubes, a motor pod hanging under every hub, and an egg-shaped cabin with
   windows. CHG-139 SIZES those parts and draws what it sized. This gate
   checks each one against hand work, with the constants written out here so
   a change in the engine shows:

     solver    the plane-grid stiffness method (Logan, A First Course in the
               Finite Element Method, ch. 5) against closed forms: a free
               cantilever (w = P a^3 / 3EI, M = P a), a clamped-guided arm
               under an infinitely stiff ring (M = P a / 2, w = P a^3 / 12EI),
               isolated arms, equilibrium, symmetry, Maxwell-Betti
               reciprocity, and the one-rotor-out trim (lift and both moments
               restored; a quad loses its opposite rotor too);
     ring      on the default multicopter: one tube per pair of neighbouring
               hubs, chord 2 a sin(pi/N), its wall the worst of bending with
               torsion, shell buckling and the 1 mm gauge, its mass rho 2 pi r
               t L N, booked in the boom group; its worst moment rebuilt by
               hand from hover at the ultimate factor and every rotor out in
               turn at 1.5 x the 1-g thrust (AC 21.17-4 PL.2230(b)), at both
               torsion bounds; the ring never asks an arm for more than its
               cantilever moment (armRatio <= 1);
     drawn     the ring drawn hub to hub at the sized tube radius, in the arm
               plane; no ring on the NASA quad (it is matched with arms only)
               or when the designer picks rotorFrame "arms";
     pods      the can is an EMRAX motor of the sized motor's mass, across
               and along: D = a m^b and L = c m^d refitted here from the four
               EMRAX motors on the manufacturer's pages (188/228/268/348 mm,
               77/86/94/112 mm, 7.6/13.2/21.9/43.5 kg), two stacked past the
               largest (the EMRAX Twin); hung from the arm, its cone's tip
               above the skids' ground; the cone one can-diameter long to a fifth
               of its radius (the picture); its frustum area is NDARC's S_nac
               and AFDD82's cowling 0.2315 S^1.3476 lb weighs it; the drawn
               cans and cones are those; motorMount "above" has none;
     cabin     the egg's widest section is the declared width and height, the
               sizing's underside is the drawn one, the windows are glass on
               both sides and the windscreen's centre post is not.

   The wetted areas of the drawn egg, the old ellipsoid and Raymer's
   streamlined-body fit (which the drag model uses, at fineness 3.2) are
   printed, not asserted: the drag model does not see the shape.

   Each check is then run against mutants of the engine; every mutant must be
   caught. Run: node validation/ring-frame.mjs [--no-mutants]
   ===================================================================== */

import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/* the engine, built with any mutant applied as text */
const TEXT_FILES = ["validation/volocity.mjs"];
const TMP = mkdtempSync(join(ROOT, "node_modules", ".ring-frame-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export * as RF from ${at("src/engine/ringframe.js")};`,
    `export { BOOM_CONSTANTS } from ${at("src/engine/booms.js")};`,
    `export * as NAC from ${at("src/engine/nacelle.js")};`,
    `export { WEIGHT_CONSTANTS } from ${at("src/engine/weights.js")};`,
    `export { aircraftGeometry, RAVEN_ROTOR_STACK, POD_SHAPE, POD_GLAZING, fuselageUndersideZ } from ${at("src/engine/geometry.js")};`,
    `export { buildMesh, PALETTE } from ${at("src/engine/mesh.js")};`,
    `export { fuselageWettedArea } from ${at("src/engine/constants.js")};`,
    `export * as CFG from ${at("src/engine/configuration.js")};`,
    `export { NASA_VEHICLES, paramsFor } from ${at("validation/nasa-vehicles.js")};`,
    `export { REFERENCE_AIRCRAFT } from ${at("validation/reference-aircraft.js")};`,
    `export { generateVSP3File } from ${at("src/export/vsp3.js")};`,
    `export { vspGeoms, vspUnpaired } from ${at("src/export/vsp-geoms.js")};`,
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
  /* harnesses that run on import are read as TEXT, with their mutants applied the same way */
  const TEXT = {};
  for (const rel of TEXT_FILES) {
    let s = readFileSync(join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
    for (const m of mutants.filter((x) => x.file === rel)) {
      const n = s.split(m.from).length - 1;
      if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
      s = s.replace(m.from, () => m.to); used.add(m.name);
    }
    TEXT[rel] = s;
  }
  for (const m of mutants) if (!used.has(m.name)) throw new Error(`mutant "${m.name}" never applied`);
  return { ...(await import(pathToFileURL(outfile).href)), TEXT };
}

const fmt = (v) => (Number.isFinite(v) ? (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(4) : (+v).toFixed(4)) : String(v));

/* ── the constants, from the sources (not imported, so a change in the engine shows) ── */
const G0 = 9.80665, LB = 0.45359237, FT2 = 10.763910416709722;
const TUBE = { rho: 1600, sigma: 350e6, tau: 90e6, E: 135e9, nu: 0.30, knock: 0.5, tMin: 0.0010, rMin: 0.04 }; // booms.js [SRC]/[LAY]; wingbox.js UD shear
const OEI_ULT = 1.5;                                                  // AC 21.17-4 PL.2230(b), ultimate = 1.5 x limit
const EMRAX = [[7.6, 0.188, 0.077], [13.2, 0.228, 0.086], [21.9, 0.268, 0.094], [43.5, 0.348, 0.112]];
  // emrax.com/e-motors/emrax-188..348, read 2026-12-31: dry mass kg (combined cooled), casing diameter m, axial length m
const EMRAX_MAX_KG = 43.5, EMRAX_TWIN = 2;                            // the largest; two stacked is the EMRAX Twin
const POD = { cone: 1.0, tip: 0.2, raven: 0.121, ravenLen: 0.145 };                    // the picture; RAVEN_v01_003 Motor geom
const COWL = { a: 0.2315, b: 1.3476 };                                // NDARC 29-5, AFDD82 cowling, lb and ft^2

/* THE APP'S CONFIGURATION SWITCH, replayed as validation/skid-gear.mjs
   replays it (App.jsx's configType handler, as it is: N-232). */
function appSwitch(E, key, SR0) {
  const q = E.DEFAULT_PARAMS, dflt = E.CFG.CONFIG_DEFAULTS[key];
  const next = { ...q, configType: key };
  delete next.nRotorsStopped;
  next.nPropHover = dflt.nRotors;
  const solved = E.CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: dflt.nRotors }, E.runSizing, { seedMTOW: SR0.MTOW || q.payload * 8 });
  const D = solved?.propDiam ?? E.CFG.rotorDiameterFor(key, SR0.MTOW || q.payload * 8, dflt.nRotors);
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
  next.twRatio = Math.max(1.30, E.CFG.oeiThrustMarginFor(key, dflt.nRotors) ?? 1.30);
  return next;
}

/* hub positions and the one-rotor-out trim, by hand: the smallest thrust
   change (least squares) restoring sum T = W and both moments, T_k = 0 */
const stationsByHand = (n, a) => Array.from({ length: n }, (_, k) => {
  const th = (2 * Math.PI * k) / n - Math.PI / 2;
  return { x: a * Math.cos(th), y: a * Math.sin(th) };
});
function trimByHand(st, k, W) {
  const n = st.length, Tb = W / n, A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let h = 0; h < n; h++) if (h !== k) {
    const v = [1, st[h].x, st[h].y];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j];
  }
  const b = [Tb, Tb * st[k].x, Tb * st[k].y];
  /* Cramer's rule on the 3 x 3 normal equations */
  const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
    + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = det(A), lam = [0, 1, 2].map((c) => det(A.map((row, i) => row.map((v, j) => (j === c ? b[i] : v)))) / D);
  return st.map((p, h) => (h === k ? 0 : Tb + lam[0] + lam[1] * p.x + lam[2] * p.y));
}
/* the wall a ring tube needs, by hand (booms.js's rules, ringframe.js's interaction) */
function wallByHand(M, Q, r) {
  const tS = Math.hypot(M / (Math.PI * r * r * TUBE.sigma), Q / (2 * Math.PI * r * r * TUBE.tau));
  const tB = Math.sqrt(Math.max(0, M / (Math.PI * r * TUBE.knock * TUBE.E / Math.sqrt(3 * (1 - TUBE.nu * TUBE.nu)))));
  return Math.max(tS, tB, TUBE.tMin);
}
/* least-squares power law */
function powerFit(pairs) {
  const n = pairs.length, lx = pairs.map((p) => Math.log(p[0])), ly = pairs.map((p) => Math.log(p[1]));
  const mx = lx.reduce((s, v) => s + v, 0) / n, my = ly.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (lx[i] - mx) * (ly[i] - my); sxx += (lx[i] - mx) ** 2; }
  const b = sxy / sxx;
  return { a: Math.exp(my - b * mx), b };
}
/* the drawn fuselage's section at t, from its own station table */
function sectionAt(fus, t) {
  const st = fus.stations;
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0, L = (u, v) => u + (v - u) * f;
      return { w: L(a.w, b.w), h: L(a.h, b.h), dz: L(a.dz || 0, b.dz || 0) };
    }
  }
  return null;
}
/* wetted area of a station table lofted straight between stations (Ramanujan's ellipse perimeter) */
function loftArea(stations, len) {
  const per = (w, h) => { const a = w / 2, b = h / 2, hh = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + 3 * hh / (10 + Math.sqrt(4 - 3 * hh))); };
  let S = 0;
  for (let i = 0; i < stations.length - 1; i++) {
    const A = stations[i], B = stations[i + 1], dx = (B.t - A.t) * len;
    const pa = per(A.w, A.h), pb = per(B.w, B.h), dr = (pb - pa) / (2 * Math.PI);
    S += 0.5 * (pa + pb) * Math.hypot(dx, dr);
  }
  return S;
}

/* every check, on one build of the engine; returns { out: failures, notes } */
function findings(E, D0, withNotes = false) {
  const out = [], notes = [];
  const near = (what, got, want, rel, abs = 0) => {
    if (!(Math.abs(got - want) <= rel * Math.abs(want) + abs)) out.push(`${what}: ${fmt(got)}, want ${fmt(want)}`);
  };
  const must = (what, ok) => { if (!ok) out.push(what); };
  const size = (p) => { const inp = E.engineInputs(p); return { inp, SR: E.runSizing(inp) }; };

  /* 1. THE SOLVER AGAINST CLOSED FORMS */
  {
    const n = 8, a = 8.0, P = 1000, r = 0.2, t = 0.002;
    const EI = TUBE.E * Math.PI * r ** 3 * t, GJ = TUBE.E / (2 * (1 + TUBE.nu)) * 2 * Math.PI * r ** 3 * t;
    const st = E.RF.ringStations(n, a), arm = { EI, GJ };
    const hand = stationsByHand(n, a);
    must("the stations are the drawing's azimuths", st.every((p, k) => Math.hypot(p.x - hand[k].x, p.y - hand[k].y) < 1e-12));
    let S = E.RF.solveFrame(st, st.map(() => P), arm, null);
    near("no ring: tip deflection / (P a^3 / 3EI)", S.wHub[0] / (P * a ** 3 / (3 * EI)), 1, 1e-6);
    near("no ring: root moment / (P a)", S.members[0].M / (P * a), 1, 1e-6);
    S = E.RF.solveFrame(st, st.map((_, h) => (h === 2 ? P : 0)), arm, null);
    must("no ring: one loaded arm moves no other hub",
      Math.max(...S.wHub.filter((_, h) => h !== 2).map(Math.abs)) <= 1e-9 * Math.abs(S.wHub[2]));
    S = E.RF.solveFrame(st, st.map(() => P), arm, { EI: EI * 1e6, GJ: GJ * 1e6 });
    near("stiff ring: root moment / (P a), clamped-guided arm", S.members[0].M / (P * a), 0.5, 1e-3);
    near("stiff ring: tip deflection / (P a^3 / 12EI)", S.wHub[0] / (P * a ** 3 / (12 * EI)), 1, 1e-3);
    /* symmetric hover twists every ring member by the same amount at both ends,
       so a ring stiff ONLY in torsion carries nothing: each arm a cantilever */
    S = E.RF.solveFrame(st, st.map(() => P), arm, { EI: EI * 1e-9, GJ: GJ * 1e6 });
    near("ring stiff only in torsion, symmetric hover: root moment / (P a)", S.members[0].M / (P * a), 1, 1e-6);
    const pat = st.map((_, h) => P * (1 + 0.3 * h));
    S = E.RF.solveFrame(st, pat, arm, { EI, GJ });
    near("equilibrium: the root shears carry the load",
      Math.abs(S.members.filter((m) => m.kind === "arm").reduce((s, m) => s + m.V, 0)), pat.reduce((s, v) => s + v, 0), 1e-9);
    S = E.RF.solveFrame(st, st.map(() => P), arm, { EI, GJ });
    const Ms = S.members.filter((m) => m.kind === "arm").map((m) => m.M);
    must("symmetric hover: every arm alike", (Math.max(...Ms) - Math.min(...Ms)) <= 1e-9 * Ms[0]);
    const ringS = { EI: EI * 0.3, GJ: GJ * 0.7 };
    const S1 = E.RF.solveFrame(st, st.map((_, h) => (h === 1 ? P : 0)), arm, ringS);
    const S2 = E.RF.solveFrame(st, st.map((_, h) => (h === 4 ? P : 0)), arm, ringS);
    near("Maxwell-Betti reciprocity", S1.wHub[4], S2.wHub[1], 1e-9);
    const W = 8000;
    for (const k of [0, 3]) {
      const T = E.RF.oeiTrim(st, k, W), Th = trimByHand(hand, k, W);
      must(`rotor ${k + 1} out: the trim matches the hand least squares`, T && T.every((v, h) => Math.abs(v - Th[h]) <= 1e-9 * W));
      near(`rotor ${k + 1} out: lift restored`, T.reduce((s, v) => s + v, 0), W, 1e-12);
      must(`rotor ${k + 1} out: both moments restored`, Math.abs(T.reduce((s, v, h) => s + v * st[h].x, 0)) <= 1e-9 * W * a
        && Math.abs(T.reduce((s, v, h) => s + v * st[h].y, 0)) <= 1e-9 * W * a && T[k] === 0);
    }
    const q4 = E.RF.oeiTrim(E.RF.ringStations(4, 1), 0, 4);
    must(`a quad with one rotor out loses its opposite too (0 2 0 2; got ${q4?.map((v) => v.toFixed(3)).join(" ")})`,
      q4 && [0, 2, 0, 2].every((v, h) => Math.abs(q4[h] - v) < 1e-12));
  }

  /* 2. THE DEFAULT MULTICOPTER'S RING, SIZED */
  const Ghi = TUBE.E / (2 * (1 + TUBE.nu));   // the isotropic bound on the shear modulus
  const { inp, SR } = size(D0.mc);
  const B = SR.boomDetail, R = B?.ring, n = Number(inp.nPropHover);
  must(`the default multicopter has eight rotors (${n})`, n === 8);
  if (!R) { out.push("the default multicopter has no sized ring (boomDetail.ring)"); return { out, notes }; }
  must("the ring is a ring of one tube per pair of neighbours", R.frame === "ring" && R.nStations === n && B.nBooms === n);
  near("ring chord = 2 a sin(pi/N) (m)", R.chordM, 2 * B.armM * Math.sin(Math.PI / n), 1e-12);
  near("ring radius a = the sized arm (m)", R.armM, B.armM, 1e-12);
  must(`ring tube radius between the boom minimum and the arm's (${fmt(R.radiusM)} m)`,
    R.radiusM >= TUBE.rMin - 1e-12 && R.radiusM <= B.radiusM + 1e-12);
  near("ring mass = rho 2 pi r t L N (kg)", R.mass, TUBE.rho * 2 * Math.PI * R.radiusM * R.wallM * R.chordM * n, 1e-9);
  near("boom group = arms + attachments + ring (kg)", B.mass, B.tubeMass + B.attachMass + R.mass, 1e-12);
  near("ringMass reported = the ring's (kg)", B.ringMass, R.mass, 1e-12);
  near("booked boom group = that x the structural technology factor", SR.weightGroupsRaw?.booms,
    B.mass * E.WEIGHT_CONSTANTS.structTechFactor, 1e-9);
  near("the arm's cantilever moment = Tsym a", R.loads.Marm, R.loads.Tsym * B.armM, 1e-12);
  must(`the ring never asks an arm for more than its cantilever moment (armRatio ${fmt(R.armRatio)})`,
    R.armRatio > 0 && R.armRatio <= 1 + 1e-9);
  {
    /* the ring's worst moment and torque, rebuilt: hover at Tsym, every rotor out in turn at 1.5 x 1-g */
    const st = stationsByHand(n, B.armM), L = R.loads;
    const cases = [st.map(() => L.Tsym)];
    for (let k = 0; k < n; k++) cases.push(trimByHand(st, k, L.W1g).map((v) => OEI_ULT * v));
    let Mx = 0, Qx = 0, tNeed = 0, Ax = 0;
    for (const G of [Ghi * 1e-6, Ghi]) {
      const arm = { EI: TUBE.E * Math.PI * L.rArm ** 3 * L.tArm, GJ: G * 2 * Math.PI * L.rArm ** 3 * L.tArm };
      const ring = { EI: TUBE.E * Math.PI * R.radiusM ** 3 * R.wallM, GJ: G * 2 * Math.PI * R.radiusM ** 3 * R.wallM };
      for (const S of E.RF.solveFrameMany(st, cases, arm, ring)) for (const m of S.members) if (m.kind === "arm") Ax = Math.max(Ax, m.M); else {
        Mx = Math.max(Mx, m.M); Qx = Math.max(Qx, m.Q); tNeed = Math.max(tNeed, wallByHand(m.M, m.Q, R.radiusM));
      }
    }
    near("the ring's worst moment, rebuilt (N m)", R.ringMomentMax, Mx, 1e-6);
    near("the ring's worst torque, rebuilt (N m)", R.ringTorqueMax, Qx, 1e-6);
    near("the arms' worst moment with the ring, rebuilt (N m)", R.armMomentMax, Ax, 1e-6);
    near("the ring wall = the worst need of bending-torsion, buckling, gauge (m)", R.wallM, tNeed, 1e-6);
    /* the wall rule itself, at a point each of its three branches governs
       (the default's ring is at the gauge, and the lightest-tube search keeps
       every ring tried here strength- or gauge-bound) */
    for (const [M, Q, r, drv] of [[100, 20, 0.04, "minimum gauge"], [2000, 500, 0.04, "bending with torsion"], [50e3, 0, 0.2, "shell buckling"]]) {
      const w = E.RF.ringTubeWall(M, Q, r, E.BOOM_CONSTANTS, TUBE.tau);
      near(`ring wall at M ${M} N m, Q ${Q} N m, r ${r} m (m)`, w.t, wallByHand(M, Q, r), 1e-9);
      must(`ring wall at M ${M} N m, r ${r} m is set by ${drv} (${w.driver})`, w.driver === drv);
    }
    /* a heavier ring by the same rules, rebuilt: the wall it reports is the worst need at its radius */
    {
      const a = 5, Tsym = 57000, W1g = 84000, rArm = 0.12, tArm = 0.004;
      const H = E.RF.ringFrame({ n, a, Tsym, W1g, rArm, tArm, Marm: Tsym * a, K: E.BOOM_CONSTANTS, tauA: TUBE.tau });
      const sth = stationsByHand(n, a), cs = [sth.map(() => Tsym)];
      for (let k = 0; k < n; k++) cs.push(trimByHand(sth, k, W1g).map((v) => OEI_ULT * v));
      let need = 0;
      for (const G of [Ghi * 1e-6, Ghi]) {
        const arm = { EI: TUBE.E * Math.PI * rArm ** 3 * tArm, GJ: G * 2 * Math.PI * rArm ** 3 * tArm };
        const ring = { EI: TUBE.E * Math.PI * H.radiusM ** 3 * H.wallM, GJ: G * 2 * Math.PI * H.radiusM ** 3 * H.wallM };
        for (const S of E.RF.solveFrameMany(sth, cs, arm, ring)) for (const m of S.members)
          if (m.kind === "ring") need = Math.max(need, wallByHand(m.M, m.Q, H.radiusM));
      }
      must(`the heavier ring is above the gauge (${H?.driver}), so the strength rule is tested`, H?.driver === "bending with torsion");
      near("the heavier ring's wall = the worst need, rebuilt (m)", H.wallM, need, 1e-6);
      if (withNotes) notes.push(`heavier ring (57 kN per rotor ultimate, a 5 m, arm r 0.12 m): ${fmt(2000 * H.radiusM)} mm tube, wall ${fmt(1000 * H.wallM)} mm (${H.driver}), ${fmt(H.mass)} kg`);
    }
    if (withNotes) notes.push(`ring: ${n} x ${fmt(R.chordM)} m, ${fmt(2000 * R.radiusM)} mm tube, wall ${fmt(1000 * R.wallM)} mm (${R.driver}), `
      + `${fmt(R.mass)} kg; worst ${fmt(Mx)} N m / ${fmt(Qx)} N m torque (${R.governingCase}); arm ratio ${fmt(R.armRatio)}`);
  }

  /* 3. THE RING AS DRAWN */
  const geo = E.aircraftGeometry(inp, SR);
  {
    const ring = geo.bodies.filter((b) => b.ringMember);
    const rotors = geo.bodies.filter((b) => b.kind === "rotor");
    must(`${n} ring tubes drawn (${ring.length})`, ring.length === n);
    for (const b of ring) {
      near(`${b.label}: drawn length = the sized chord (m)`, Math.hypot(b.x1 - b.x0, b.y - b.y0), R.chordM, 1e-9);
      near(`${b.label}: drawn radius = the sized tube (m)`, b.radius, R.radiusM, 1e-12);
      const onHub = (x, y) => rotors.some((r) => Math.hypot(r.x - x, r.y - y) < 1e-9);
      must(`${b.label}: both ends on a rotor hub`, onHub(b.x0, b.y0) && onHub(b.x1, b.y));
      const arm = geo.bodies.find((a) => /^Arm \d+$/.test(a.label));
      must(`${b.label}: in the arm plane`, arm && Math.abs((b.z ?? 0) - arm.z) < 1e-12);
    }
    const hubsOnRing = new Set(ring.flatMap((b) => [`${b.x0.toFixed(9)},${b.y0.toFixed(9)}`, `${b.x1.toFixed(9)},${b.y.toFixed(9)}`]));
    must(`the ring joins every hub (${hubsOnRing.size} of ${n})`, hubsOnRing.size === n);
  }
  {
    const a = size({ ...D0.mc, rotorFrame: "arms" });
    must("rotorFrame \"arms\": no ring sized", !a.SR.boomDetail?.ring && a.SR.boomDetail?.ringMass === 0);
    must("rotorFrame \"arms\": no ring drawn", !E.aircraftGeometry(a.inp, a.SR).bodies.some((b) => b.ringMember));
    const quad = E.NASA_VEHICLES.find((v) => v.configType === "multicopter");
    const qs = E.runSizing(E.paramsFor(quad));
    must(`the NASA ${quad.key} keeps arms only (no ring)`, !qs.boomDetail?.ring);
    must(`the NASA ${quad.key} keeps its matched motor stack (no pod, no cowling)`,
      !qs.nacelleDetail?.pod && (qs.nacelleDetail?.cowlingKg ?? 0) === 0);
    /* The VoloCity benchmarks were matched on eighteen arms and bare motors:
       its rim IS the rotor carrier, so the default's ring would count it twice. */
    const volo = E.REFERENCE_AIRCRAFT.find((a) => a.id === "volocopter-volocity");
    const vs = size({ ...D0.mc, ...(volo?.techOverrides || {}), nPropHover: 18 }).SR;
    must("the reference VoloCity (validate.mjs) keeps arms only and bare motors",
      volo?.techOverrides?.configType === "multicopter" && !vs.boomDetail?.ring && !vs.nacelleDetail?.pod);
    must("validation/volocity.mjs sizes it the same way (read as text: it runs on import)",
      /\n\s*rotorFrame: "arms", motorMount: "above",\n\};/.test(E.TEXT["validation/volocity.mjs"]));
  }

  /* 4. THE MOTOR PODS */
  {
    must("MOTOR_POD's fallbacks = RAVEN's motor (0.121 D across, 0.145 D long)",
      E.NAC.MOTOR_POD.motorDiaOverD === E.RAVEN_ROTOR_STACK.motorDiaOverD && E.RAVEN_ROTOR_STACK.motorDiaOverD === POD.raven
      && E.NAC.MOTOR_POD.motorLenOverD === E.RAVEN_ROTOR_STACK.fixed.motor && E.RAVEN_ROTOR_STACK.fixed.motor === POD.ravenLen);
    must("MOTOR_POD's EMRAX table = the manufacturer's pages", JSON.stringify(E.NAC.MOTOR_POD.emrax) === JSON.stringify(EMRAX));
    const fitD = powerFit(EMRAX.map((e) => [e[0], e[1]])), fitL = powerFit(EMRAX.map((e) => [e[0], e[2]]));
    near("EMRAX diameter fit, a", E.NAC.MOTOR_POD.emraxDiaFit.a, fitD.a, 2e-4);
    near("EMRAX diameter fit, b", E.NAC.MOTOR_POD.emraxDiaFit.b, fitD.b, 2e-4);
    near("EMRAX length fit, a", E.NAC.MOTOR_POD.emraxLenFit.a, fitL.a, 2e-4);
    near("EMRAX length fit, b", E.NAC.MOTOR_POD.emraxLenFit.b, fitL.b, 2e-4);
    near("the largest EMRAX (kg)", E.NAC.MOTOR_POD.emraxMaxKg, EMRAX_MAX_KG, 0);
    must("two stacked is the most EMRAX publishes", E.NAC.MOTOR_POD.emraxStackMax === EMRAX_TWIN);
    const stack = (kg) => Math.max(1, Math.ceil(kg / EMRAX_MAX_KG));
    const diaBy = (kg) => fitD.a * (kg / stack(kg)) ** fitD.b, lenBy = (kg) => stack(kg) * fitL.a * (kg / stack(kg)) ** fitL.b;
    for (const kg of [5, 13.2, 25, 40, 43.5, 60, 87]) {
      must(`${kg} kg: ${stack(kg)} motor(s) (${E.NAC.motorPodStack(kg)})`, E.NAC.motorPodStack(kg) === stack(kg));
      near(`can diameter for a ${kg} kg motor (m)`, E.NAC.motorPodDiaM(kg, 6), diaBy(kg), 2e-4);
      near(`can length for a ${kg} kg motor (m)`, E.NAC.motorPodLenM(kg, 6), lenBy(kg), 2e-4);
    }
    const worst = (k, f) => Math.max(...EMRAX.map((e) => Math.abs(f.a * e[0] ** f.b / e[k] - 1)));
    must(`the fits stay within 2.5 % of every EMRAX (diameter ${fmt(100 * worst(1, fitD))} %, length ${fmt(100 * worst(2, fitL))} %)`,
      worst(1, fitD) < 0.025 && worst(2, fitL) < 0.025);

    const pod = SR.nacelleDetail?.pod;
    if (!pod) { out.push("the default multicopter weighs no motor pod (nacelleDetail.pod)"); return { out, notes }; }
    near("pod: motor mass each = the motor group / N (kg)", pod.motorKgEach * n, SR.weightGroupsRaw?.motors, 1e-9);
    near("pod: can diameter = an EMRAX of that mass (m)", pod.diaM, diaBy(pod.motorKgEach), 2e-4);
    near("pod: can length = an EMRAX of that mass (m)", pod.lenM, lenBy(pod.motorKgEach), 2e-4);
    must(`pod: ${stack(pod.motorKgEach)} motor(s) stacked, within what EMRAX publishes`,
      pod.nStack === stack(pod.motorKgEach) && pod.beyondPublished === (pod.nStack > EMRAX_TWIN));
    const r1 = pod.diaM / 2, r0 = POD.tip * r1, len = POD.cone * pod.diaM;
    const area = n * Math.PI * (r1 + r0) * Math.hypot(r1 - r0, len);
    near("pod: cone area = N frustums (m^2)", pod.coneAreaM2, area, 1e-12);
    const tf = Number(inp.nacelleTechFactor ?? 1);
    near("pod: cowling = AFDD82 0.2315 S^1.3476 lb (kg)", SR.nacelleDetail.cowlingKg, tf * COWL.a * (area * FT2) ** COWL.b * LB, 2e-6);   // nacelle.js rounds lb to 2.20462
    must("pod: the cowling is modelled", SR.nacelleDetail.cowlingModelled === true);

    const cones = geo.bodies.filter((b) => b.podFairing), cans = geo.bodies.filter((b) => /motor$/.test(b.label) && b.motorPart);
    must(`${n} cones and ${n} cans drawn (${cones.length}, ${cans.length})`, cones.length === n && cans.length === n);
    let drawn = 0;
    for (const b of cones) {
      const L = Math.abs(b.z - b.z0), R1 = b.radius, R0 = b.radiusStart;
      drawn += Math.PI * (R1 + R0) * Math.hypot(R1 - R0, L);
      near(`${b.label}: drawn radius = the sized can (m)`, R1, r1, 1e-12);
      near(`${b.label}: drawn tip = a fifth of it (m)`, R0, r0, 1e-12);
      near(`${b.label}: drawn length = one can diameter (m)`, L, len, 1e-9);
    }
    near("pods: drawn cone area = the weighed one (m^2)", drawn, pod.coneAreaM2, 1e-9);
    for (const b of cans) near(`${b.label}: drawn can = the sized diameter (m)`, 2 * b.radius, pod.diaM, 1e-12);
    for (const b of cans) {
      const arm = geo.bodies.find((a) => /^Arm \d+$/.test(a.label || "") && Math.abs(a.x1 - b.x0) < 1e-9 && Math.abs(a.y - b.y) < 1e-9);
      must(`${b.label}: hangs from an arm`, !!arm && Math.abs(arm.z - b.z) < 1e-12);
      if (arm) near(`${b.label}: drawn below the arm = the sized length (m)`, (b.z - b.z0) - arm.radius, pod.lenM, 0, 1e-9);
    }
    const ground = Math.min(...geo.bodies.filter((b) => /skid/i.test(b.label || "")).map((b) => Math.min(b.z0 ?? b.z, b.z) - (b.radius || 0)));
    const lowTip = Math.min(...cones.map((b) => b.z0));
    must(`the pods clear the skids' ground (lowest tip ${fmt(lowTip)} m, ground ${fmt(ground)} m)`, Number.isFinite(ground) && lowTip > ground);
    for (const b of cones) {
      const can = cans.find((c) => Math.abs(c.x0 - b.x0) < 1e-12 && Math.abs(c.y0 - b.y0) < 1e-12);
      must(`${b.label}: hangs straight under its can`, can && Math.abs(can.z0 - b.z) < 1e-12 && b.z0 < b.z);
    }
    /* THE .vsp3 (CHG-139), read back from the file: each cone written tapered
       to its tip, and every ring tube with its image in y = 0, the ones that
       cross the centreline as halves from y = 0, mirrored (the app's
       symmetry row reads the same file). */
    const xml = String(E.generateVSP3File(inp, SR)), geoms = E.vspGeoms(xml);
    const chunks = xml.split(/<Geom>\s*(?=<ParmContainer>|<CustomGeom>)/).slice(1);
    const widths = (name) => [...(chunks.find((c) => c.includes(`<Name>${name}</Name>`)) ?? "").matchAll(/<(?:Ellipse|Super)_Width Value="([^"]*)"/g)].map((x) => Number(x[1]));
    for (const b of cones) {
      const w = widths(b.label);
      must(`${b.label}: the file's cone runs ${fmt(2 * r0)} m at the tip to ${fmt(2 * r1)} m (${w.map(fmt).join(", ")})`,
        w.length >= 2 && Math.abs(w[0] - 2 * r0) < 1e-9 && Math.abs(w[w.length - 1] - 2 * r1) < 1e-9);
    }
    const lone = E.vspUnpaired(geoms).map((g) => g.name);
    must(`the file: every part off the centreline has its image (alone: ${lone.join(", ") || "none"})`, lone.length === 0);
    const ringT = geo.bodies.filter((b) => b.ringMember);
    const across = ringT.filter((b) => Math.abs((b.y0 ?? b.y) + b.y) < 1e-9 && Math.abs(b.x0 - b.x1) < 1e-9);
    must(`the file: the ${across.length} ring tubes across the centreline are halves from y = 0, mirrored`,
      ringT.length === n && across.length > 0 && across.every((b) => { const g = geoms.find((h) => h.name === b.label); return g && g.mirrored && Math.abs(g.y) < 1e-9; }));
    must(`the file: all ${n} ring tubes written`, ringT.every((b) => geoms.some((h) => h.name === b.label)));
    const above = size({ ...D0.mc, motorMount: "above" });
    must("motorMount \"above\": no pod weighed, no cowling", !above.SR.nacelleDetail?.pod && (above.SR.nacelleDetail?.cowlingKg ?? 0) === 0);
    must("motorMount \"above\": no cone drawn", !E.aircraftGeometry(above.inp, above.SR).bodies.some((b) => b.podFairing));
    if (withNotes) {
      notes.push(`pods: ${n} x ${fmt(1000 * pod.diaM)} x ${fmt(1000 * pod.lenM)} mm can (${pod.nStack} motor) for a ${fmt(pod.motorKgEach)} kg motor; `
        + `cones ${fmt(pod.coneAreaM2)} m^2, cowling ${fmt(SR.nacelleDetail.cowlingKg)} kg `
        + `(RAVEN's 0.121 D x 0.145 D would draw ${fmt(1000 * POD.raven * inp.propDiam)} x ${fmt(1000 * POD.ravenLen * inp.propDiam)} mm); `
        + `lowest cone tip ${fmt(lowTip - ground)} m above the ground`);
      notes.push(`EMRAX fits: diameter worst ${fmt(100 * worst(1, fitD))} %, length worst ${fmt(100 * worst(2, fitL))} %; the can is the motor's own case, no mass or drag of its own`);
    }
  }

  /* 5. THE EGG CABIN */
  {
    const fus = geo.bodies.find((b) => b.kind === "fuselage");
    const fL = Number(SR.fusLen), fW = Number(inp.fusDiam), fH = Number(inp.fusHeight);   // the sized length (the cabin may stretch it)
    must("the cabin is a declared pod (height != width)", fH > 0 && Math.abs(fH - fW) > 1e-9);
    const st = fus.stations;
    near("egg: nose at t = 0", st[0].t, 0, 0, 1e-12);
    near("egg: tail at t = 1", st[st.length - 1].t, 1, 0, 1e-12);
    near("egg: widest = the declared width (m)", Math.max(...st.map((s) => s.w)), fW, 1e-12);
    near("egg: tallest = the declared height (m)", Math.max(...st.map((s) => s.h)), fH, 1e-12);
    const wide = st.find((s) => Math.abs(s.w - fW) < 1e-12);
    near("egg: widest section where the picture has it (t)", wide?.t, E.POD_SHAPE.tMax, 1e-12);
    must("egg: the widest section is also the tallest", wide && Math.abs(wide.h - fH) < 1e-12);
    near("egg: drawn length = the sized fuselage (m)", fus.len, fL, 1e-12);
    for (let i = 0; i <= 10; i++) {
      const x = (fus.x0 ?? 0) + fL * i / 10, s = sectionAt(fus, i / 10);
      near(`egg: the sizing's underside = the drawn one at ${i / 10} fL (m)`,
        E.fuselageUndersideZ(fL, fW, fH, x - (fus.x0 ?? 0), inp.cabinShape) + (fus.z ?? 0), (fus.z ?? 0) + s.dz - s.h / 2, 1e-9, 1e-12);
    }
    const ell = size({ ...D0.mc, cabinShape: "ellipsoid" });
    const fusE = E.aircraftGeometry(ell.inp, ell.SR).bodies.find((b) => b.kind === "fuselage");
    must("cabinShape \"ellipsoid\" keeps the old body (symmetric fore and aft)",
      fusE && Math.abs(sectionAt(fusE, 0.25).w - sectionAt(fusE, 0.75).w) < 1e-9 && Math.abs(sectionAt(fusE, 0.5).w - fW) < 1e-9);
    must("the windows go with the pod", Array.isArray(fus.glazing) && fus.glazing === E.POD_GLAZING);

    /* the windows on the mesh: glass on both sides, the windscreen post not glass */
    const faces = E.buildMesh(geo, E.PALETTE), glassC = JSON.stringify(E.PALETTE.glass);
    const zc = (t) => (fus.z ?? 0) + (sectionAt(fus, t)?.dz ?? 0);
    const glass = [], body = [];
    for (const f of faces) {
      const c = f.v.reduce((s, v) => [s[0] + v[0] / f.v.length, s[1] + v[1] / f.v.length, s[2] + v[2] / f.v.length], [0, 0, 0]);
      const t = (c[0] - (fus.x0 ?? 0)) / fL;
      if (t < 0 || t > 1 || Math.abs(c[1]) > fW) continue;
      const s = sectionAt(fus, t); if (!s) continue;
      const a = (Math.atan2(c[2] - zc(t), c[1]) * 180) / Math.PI;
      const onSkin = Math.abs((c[1] / (s.w / 2)) ** 2 + ((c[2] - zc(t)) / (s.h / 2)) ** 2 - 1) < 0.08;
      if (!onSkin) continue;
      (JSON.stringify(f.colour) === glassC ? glass : body).push({ t, a, y: c[1] });
    }
    const port = glass.filter((g) => g.y > 1e-9).length, stbd = glass.filter((g) => g.y < -1e-9).length;
    must(`windows on the mesh (${glass.length} glass faces)`, glass.length > 40);
    must(`windows on both sides alike (${port} / ${stbd})`, port === stbd && port > 0);
    must("the windscreen's centre post is not glass", !glass.some((g) => g.t < 0.27 && Math.abs(g.a - 90) < 4)
      && body.some((g) => g.t > 0.05 && g.t < 0.25 && Math.abs(g.a - 90) < 4));
    must("windscreen panes either side of the post are glass", glass.some((g) => g.t > 0.05 && g.t < 0.25 && g.a > 60 && g.a < 86));

    if (withNotes) {
      const D_eq = Math.sqrt(fW * fH);
      notes.push(`cabin ${fmt(fL)} x ${fmt(fW)} x ${fmt(fH)} m: wetted area drawn egg ${fmt(loftArea(st, fL))} m^2, old ellipsoid `
        + `${fmt(loftArea(fusE.stations, fL))} m^2, Raymer's fit at fineness ${fmt(fL / D_eq)} ${fmt(E.fuselageWettedArea(fL, D_eq))} m^2 (the drag model's; not asserted)`);
    }
  }
  return { out, notes };
}

const MUTANTS = [
  { name: "the arm's bending stiffness off (6 for 12)", file: "src/engine/ringframe.js",
    from: "const kb = [12, 6 * L, -12, 6 * L, 6 * L,", to: "const kb = [6, 6 * L, -12, 6 * L, 6 * L," },
  { name: "the twist coupling's sign", file: "src/engine/ringframe.js",
    from: "k[14] = t; k[35] = t; k[17] = -t; k[32] = -t;", to: "k[14] = t; k[35] = t; k[17] = t; k[32] = t;" },
  { name: "the slope across a member taken along it", file: "src/engine/ringframe.js",
    from: "T[6 * (o + 2) + o + 1] = -s; T[6 * (o + 2) + o + 2] = c;", to: "T[6 * (o + 2) + o + 1] = c; T[6 * (o + 2) + o + 2] = s;" },
  { name: "the dead rotor left in the trim", file: "src/engine/ringframe.js",
    from: "    if (h === k) continue;\n    const v = [1, st[h].x, st[h].y];", to: "    const v = [1, st[h].x, st[h].y];" },
  { name: "the rotor-out case at limit, not ultimate", file: "src/engine/ringframe.js",
    from: "T: T.map((v) => 1.5 * v) });", to: "T: T.map((v) => 1.0 * v) });" },
  { name: "the torsion bound left out", file: "src/engine/ringframe.js",
    from: "const bounds = [Ghi * 1e-6, Ghi].map((G) => {", to: "const bounds = [Ghi * 1e-6].map((G) => {" },
  /* the sizing's fast path (CHG-139, bit-identical to the general solver): each must be caught by the ring's
     worst moment, torque or wall rebuilt through the exported solveFrameMany */
  { name: "the sizing's arm moment read as its shear", file: "src/engine/ringframe.js",
    from: "armMax = Math.max(armMax, Math.max(Math.abs(F[1]), Math.abs(F[4]))); }", to: "armMax = Math.max(armMax, Math.abs(F[0])); }" },
  { name: "the sizing's ring moment read as its shear", file: "src/engine/ringframe.js",
    from: "mM = Math.max(Math.abs(F[1]), Math.abs(F[4])), mQ = Math.abs(F[5]);", to: "mM = Math.abs(F[0]), mQ = Math.abs(F[5]);" },
  { name: "the sizing's ring torque left out", file: "src/engine/ringframe.js",
    from: "mQ = Math.abs(F[5]);\n            ringM", to: "mQ = 0;\n            ringM" },
  { name: "the sizing's arms kept from the no-torsion bound", file: "src/engine/ringframe.js",
    from: "const rings = ringMembers(st, ring), Kf = Karm.slice();", to: "const rings = ringMembers(st, ring), Kf = bounds[0].Karm.slice();" },
  { name: "the ring chord as the half chord", file: "src/engine/ringframe.js",
    from: "const chord = 2 * a * Math.sin(Math.PI / n);", to: "const chord = a * Math.sin(Math.PI / n);" },
  { name: "no shell buckling on the ring", file: "src/engine/ringframe.js",
    from: "const t = Math.max(tS, tB, K.minWallM);", to: "const t = Math.max(tS, K.minWallM);" },
  { name: "the ring weighed without its mass", file: "src/engine/booms.js",
    from: "mass: tubeMass + attachMass + ringMass,", to: "mass: tubeMass + attachMass," },
  { name: "the ring capability ignored", file: "src/engine/booms.js",
    from: "cfg.capabilities?.ringFrame === true);", to: "cfg.capabilities?.ringFrame === false);" },
  { name: "the NASA referents fly the layout's ring", file: "validation/nasa-vehicles.js",
    from: "    rotorFrame: \"arms\",\n", to: "" },
  { name: "the NASA referents hang pods under their arms", file: "validation/nasa-vehicles.js",
    from: "    motorMount: \"above\",\n", to: "" },
  { name: "the reference VoloCity takes the default's ring and pods", file: "validation/reference-aircraft.js",
    from: "rotorInterleave: true,\n      rotorFrame: \"arms\", motorMount: \"above\" },", to: "rotorInterleave: true }," },
  { name: "volocity.mjs takes the default's ring and pods", file: "validation/volocity.mjs",
    from: "  rotorFrame: \"arms\", motorMount: \"above\",\n};", to: "};" },
  { name: "the ring drawn at the arm's radius", file: "src/engine/geometry.js",
    from: "x0: xa, x1: xb, y0: ya, y: yb, z: zArm, radius: ringSz.radiusM });", to: "x0: xa, x1: xb, y0: ya, y: yb, z: zArm, radius: ringSz.radiusM * 2 });" },
  { name: "the ring drawn skipping a hub", file: "src/engine/geometry.js",
    from: "[xb, yb] = hubXY[(k + 1) % hubXY.length];", to: "[xb, yb] = hubXY[(k + 2) % hubXY.length];" },
  { name: "the ring drawn though not weighed", file: "src/engine/geometry.js",
    from: "const ringSz = SR.boomDetail?.ring;", to: "const ringSz = SR.boomDetail?.ring ?? (hubXY.length >= 3 ? { nStations: hubXY.length, radiusM: 0.04 } : null);" },
  { name: "the can at RAVEN's 0.121 D again", file: "src/engine/weights.js",
    from: "const podDiaM = podsOn ? motorPodDiaM(motorKgEach, Number(p.propDiam)) : 0;", to: "const podDiaM = podsOn ? motorPodDiaM(0, Number(p.propDiam)) : 0;" },
  { name: "no stacking past the largest EMRAX", file: "src/engine/nacelle.js",
    from: "return motorKgEach > 0 ? Math.max(1, Math.ceil(motorKgEach / MOTOR_POD.emraxMaxKg)) : 1;", to: "return 1;" },
  { name: "the EMRAX diameter exponent off", file: "src/engine/nacelle.js",
    from: "emraxDiaFit: { a: 0.09199, b: 0.3508 },", to: "emraxDiaFit: { a: 0.09199, b: 0.4000 }," },
  { name: "the EMRAX length exponent off", file: "src/engine/nacelle.js",
    from: "emraxLenFit: { a: 0.04969, b: 0.2125 },", to: "emraxLenFit: { a: 0.04969, b: 0.3000 }," },
  { name: "the old catalogue mass for the EMRAX 348", file: "src/engine/nacelle.js",
    from: "[43.5, 0.348, 0.112]]", to: "[29.0, 0.348, 0.112]]" },
  { name: "the can's length at RAVEN's 0.145 D again", file: "src/engine/weights.js",
    from: "lenM: motorPodLenM(motorKgEach, Number(p.propDiam))", to: "lenM: motorPodLenM(0, Number(p.propDiam))" },
  { name: "the can drawn at RAVEN's length", file: "src/engine/geometry.js",
    from: "(podLen > 0 ? podLen : off.motor * D)", to: "(off.motor * D)" },
  { name: "the cone weighed as a cylinder", file: "src/engine/nacelle.js",
    from: "const r1 = Math.max(0, diaM) / 2, r0 = MOTOR_POD.tipRadiusFrac * r1;", to: "const r1 = Math.max(0, diaM) / 2, r0 = r1;" },
  { name: "the cowling left out with pods on", file: "src/engine/weights.js",
    from: "const pNac = podsOn && p.nacelleWettedAreaM2 == null && podDiaM > 0", to: "const pNac = false" },
  { name: "pods under motors mounted above", file: "src/engine/weights.js",
    from: "&& p.motorMount !== \"above\" && String(p?.rotorArrangement", to: "&& String(p?.rotorArrangement" },
  { name: "the cone drawn half as long", file: "src/engine/geometry.js",
    from: "const zTip = zMotBot - MOTOR_POD.coneLenOverMotorDia * 2 * rM;", to: "const zTip = zMotBot - MOTOR_POD.coneLenOverMotorDia * rM;" },
  { name: "the can drawn at RAVEN's ratio", file: "src/engine/geometry.js",
    from: "const rM = podDia > 0 ? podDia / 2 : Math.max(0.012, (S.motorDiaOverD * D) / 2);", to: "const rM = Math.max(0.012, (S.motorDiaOverD * D) / 2);" },
  { name: "the egg's sections pinched (0.9 of the declared)", file: "src/engine/geometry.js",
    from: "const f = Math.max(0.05, Math.sqrt(Math.max(0, 1 - u * u)));", to: "const f = 0.9 * Math.max(0.05, Math.sqrt(Math.max(0, 1 - u * u)));" },
  { name: "the sizing's underside on the ellipsoid", file: "src/engine/geometry.js",
    from: "  const st = fuselageStations(fL, fD, fH, shape);\n  const t = Math.max(0, Math.min(1, x / fL));", to: "  const st = fuselageStations(fL, fD, fH, \"ellipsoid\");\n  const t = Math.max(0, Math.min(1, x / fL));" },
  { name: "the windows on one side only", file: "src/engine/mesh.js",
    from: "(g.mirror && inBand(180 - g.a1, 180 - g.a0))", to: "(false)" },
  { name: "the windscreen post glazed over", file: "src/engine/mesh.js",
    from: "? loftFaces(b, 34, P.body, P.glass || [70, 104, 134])", to: "? loftFaces(b, 32, P.body, P.glass || [70, 104, 134])" },
  { name: "the cone written untapered in the .vsp3", file: "src/export/vsp3.js",
    from: "const k0 = Number(b.radiusStart) > 0 ? Number(b.radiusStart) / (b.radius || 0.1) : 1;", to: "const k0 = 1;" },
  { name: "the ring written from hub k, whatever its image", file: "src/export/vsp3.js",
    from: "const [P, Q] = fwdFirst ? [A, B] : [B, A];", to: "const [P, Q] = [A, B];" },
  { name: "a centreline ring tube written as an unmirrored half", file: "src/export/vsp3.js",
    from: "m.len, across ? 2 : 0,", to: "m.len, 0," },
];

let fail = false;
try {
  const E = await engineWith();
  const SR0 = E.runSizing(E.engineInputs(E.DEFAULT_PARAMS));
  const D0 = { mc: appSwitch(E, "multicopter", SR0) };
  const { out, notes } = findings(E, D0, true);
  console.log("The multicopter's ring frame, motor pods and egg cabin (Logan ch. 5; EMRAX; AFDD82; CHG-139): the engine as it is");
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
console.log(fail ? "\nThe multicopter's ring frame: FAILED" : "\nThe multicopter's ring frame: all checks pass, all mutants caught");
if (fail) process.exit(1);
