/* =====================================================================
   SIDE-BY-SIDE BODY AND TAIL GATE (CHG-141, closes N-225)
   =====================================================================
   The side-by-side is a helicopter: a cabin, a tail boom and an H-tail,
   each SIZED (src/engine/sbsbody.js, rotorcrafttail.js, cg.js) and drawn
   as sized (src/engine/geometry.js, src/export/vsp3.js).

   SOURCES
   - NASA's side-by-side NDARC deck, sidebysideE6.list: fuselage
     Length_fus 30 ft, Width_fus 6, Height_fus 5.1, "Swet=354" (line 64);
     loc_tail XoL 1.20 on the rotor radius; tail volumes 0.025 / 0.020.
   - NASA's OpenVSP model of the same aircraft, sbs.vsp3: fuselage
     29.28 ft, hubs 9.0 ft behind its nose, stabiliser 17.78 ft behind
     the hubs (26.78 ft from the nose). The deck and the model are two
     representations of one aircraft by one office, so each checks what
     the other set: the arm comes from the deck, the station from the model.
   - The sized aircraft: 4,900 lb at 3.5 lb/ft^2 on two rotors (the
     harness's SbS-E, validation/nasa-vehicles.js), R = 14.93 ft.
   - AFDD82 helicopter tail weights, NDARC theory NASA/TP-20250010468
     sec. 29-3, p. 270, computed here by hand.
   - XV-15 tail as NDARC carries it, Johnson, NDARC Validation (NTRS
     20110002948) Table 1: S_v 50.50 ft^2, span 15.36 ft, AR 4.67.
   - ADS-27A-SP (US Army 2006) sec. 5.4.3.4 p. 15, at least 10 % between
     an airframe mode and a rotor frequency; NASA TM-101646 p. 8, N/rev and
     2N/rev. Blevins, Formulas for Natural Frequency and Mode Shape (1979),
     the cantilever with a tip mass, for the arithmetic.

   CHECKS
    1. The body law at NASA's rotor and body puts the stabiliser where
       NASA's model has it, and the body ends where the model's ends.
    2. The loft at the deck's own dimensions has the deck's wetted area.
    3. The tail masses are AFDD82's, by hand.
    4. Twin fins are carried as NDARC carries them: one surface, its span
       the summed height (XV-15).
    5. Drawn as sized: hubs, stabiliser, fins, sections and skin.
    6. Trimmed: the CG on the hubs, the battery inside cabin and fairing,
       and the moment sum closes by hand.
    7. The boom's first bending mode: the Rayleigh arithmetic against the
       closed form, and its placement against 1/rev, N/rev and 2N/rev.

   MUTANTS. Each puts back a fault this change removed, or one a check
   exists to see, and must be caught by the check named for it.

   Run: node validation/sbs-body.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NASA_VEHICLES, paramsFor } from "./nasa-vehicles.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FT = 0.3048, FT2 = FT * FT, LB = 0.45359237;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const TMP = mkdtempSync(join(ROOT, "node_modules", ".sbs-body-"));
let nB = 0;

/* The modules, bundled so a mutant can change any of them. */
async function load(mutate = []) {
  const entry = join(TMP, `e${nB}.mjs`), outfile = join(TMP, `o${nB++}.mjs`);
  const at = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { aircraftGeometry } from ${at("src/engine/geometry.js")};`,
    `export { buildMesh, PALETTE } from ${at("src/engine/mesh.js")};`,
    `export * as SB from ${at("src/engine/sbsbody.js")};`,
    `export { bladeCountFor } from ${at("src/engine/rotorgroup.js")};`,
    `export { switchLayout } from ${at("src/lib/layout-switch.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
  ].join("\n"));
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, (a) => {
        const mine = mutate.filter((m) => a.path.replace(/\\/g, "/").endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`mutant pattern not found once in ${m.file}: ${m.from}`);
          s = s.split(m.from).join(m.to);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  return import(pathToFileURL(outfile).href);
}

/* Every check, as { id: { ok, notes[] } }, so a mutant can be held to the
   check that exists to see it. */
function run(M) {
  const R = {};
  const put = (id, ok, note) => { const r = (R[id] ??= { ok: true, notes: [] }); r.ok = r.ok && !!ok; r.notes.push(`${ok ? "" : "NOT: "}${note}`); };
  const SB = M.SB;

  /* The sized aircraft's rotor, from the harness's published DGW and DL. */
  const vE = NASA_VEHICLES.find((v) => v.key === "SbS-E");
  const Rn = Math.sqrt(vE.published.DGW_lb / (vE.DL_lbft2 * vE.nRotors * Math.PI)) * FT;
  /* The OpenVSP model's own section size: its largest section's area as a diameter. */
  const unit = (s) => { const rr = s.r * Math.min(s.w, s.h); return s.w * s.h - (4 - Math.PI) * rr * rr; };
  const aVsp = Math.max(...SB.SBS_VSP_SECTIONS.map(unit));
  const fDvsp = Math.sqrt((4 * aVsp) / Math.PI) * FT;

  /* 1. The body law against NASA's model. */
  {
    const b = SB.sbsBody(Rn, 29.28 * FT, fDvsp);
    put(1, rel(b.xTail, 26.78 * FT) < 0.02, `R ${(Rn / FT).toFixed(2)} ft: stabiliser 1/4 chord ${(b.xTail / FT).toFixed(2)} ft from the nose, NASA's model 26.78 ft (deck arm 1.20 R on the model's 9.0 ft hub)`);
    put(1, rel(b.L, 29.28 * FT) < 0.02, `body ${(b.L / FT).toFixed(2)} ft, NASA's model 29.28 ft`);
    put(1, rel(b.xHub, 9.0 * FT) < 1e-9, `hubs ${(b.xHub / FT).toFixed(3)} ft behind the nose, the model's 9.0 ft`);
  }

  /* 2. The skin: the loft at the deck's dimensions (30 ft; a 6 x 5.1 ft
     section, carried at the area of that section with the model's own
     corner radius, 0.30 of the smaller side) against the deck's 354 ft^2.
     A loft without its boom comes out 18 % low. */
  {
    const aDeck = 6 * 5.1 - (4 - Math.PI) * (0.30 * 5.1) ** 2;
    const fDdeck = Math.sqrt((4 * aDeck) / Math.PI) * FT;
    const b = SB.sbsBody(Rn, 30 * FT, fDdeck);
    put(2, rel(b.wetted / FT2, 354) < 0.08, `loft ${(b.wetted / FT2).toFixed(1)} ft^2 against the deck's 354 ft^2 (${(100 * (b.wetted / FT2 / 354 - 1)).toFixed(1)} %)`);
  }

  /* 3. AFDD82 by hand (ft^2 and lb), on the SbS-E's tail. */
  {
    const arm = 1.20 * Rn, T = SB.sbsTail(Rn, arm);
    const Sh = T.Sh / FT2, Sv = T.Sv / FT2;
    const wHt = 0.7176 * Sh ** 1.1881 * T.stab.AR ** 0.3173, wVt = 1.0460 * Sv ** 0.9441 * 2.4 ** 0.5332;
    put(3, rel(T.htKg / LB, wHt) < 1e-4 && rel(T.vtKg / LB, wVt) < 1e-4,
      `S_h ${Sh.toFixed(2)} ft^2, AR ${T.stab.AR}: ${(T.htKg / LB).toFixed(2)} lb against ${wHt.toFixed(2)}; S_v ${Sv.toFixed(2)} ft^2, AR 2.4: ${(T.vtKg / LB).toFixed(2)} lb against ${wVt.toFixed(2)}`);
    put(3, rel(T.massKg, T.htKg + T.vtKg) < 1e-12, `tail ${T.massKg.toFixed(2)} kg = stabiliser + fins`);
  }

  /* 4. Twin fins as NDARC carries them, on the XV-15's own numbers: at
     S_v 50.50 ft^2 and AR 4.67 the summed height is the 15.36 ft span. */
  {
    const K = { ...SB.SBS_TAIL_DECK, ARv: 4.67 }, R = 12.5 * FT;
    const Vv = 0.020, arm = (Vv * R * Math.PI * R * R) / (50.50 * FT2);
    const T = SB.sbsTail(R, arm, K);
    put(4, rel(T.Sv / FT2, 50.50) < 1e-6 && rel((T.fin.n * T.fin.height) / FT, 15.36) < 0.005,
      `${T.fin.n} fins of ${(T.fin.height / FT).toFixed(2)} ft = ${((T.fin.n * T.fin.height) / FT).toFixed(2)} ft against the XV-15's 15.36 ft`);
  }

  /* The two aircraft drawn and trimmed: the harness's SbS-E and the app's. */
  const SR0 = M.runSizing(M.engineInputs(M.DEFAULT_PARAMS));
  const pApp = M.engineInputs(M.switchLayout(M.DEFAULT_PARAMS, "sideBySide", M.runSizing, { seedMTOW: SR0.MTOW }).next);
  const cases = [["SbS-E", paramsFor(vE)], ["app side-by-side", pApp]];
  for (const [name, p] of cases) {
    const SR = M.runSizing(p), B = SR.sbsBody, T = SR.sbsTail;
    if (!B || !T) { put(5, false, `${name}: no sized body or tail`); continue; }
    const g = M.aircraftGeometry(p, SR);

    /* 5. Drawn as sized. */
    const rot = g.bodies.filter((b) => b.kind === "rotor");
    put(5, rot.length === 2 && rot.every((r) => Math.abs(r.x - B.rotorStationM) < 1e-9)
      && rel(B.rotorStationM / B.cabinBodyM, 9.0 / 29.28) < 2e-3,
      `${name}: hubs drawn at ${rot.map((r) => r.x.toFixed(3)).join(", ")} m, sized ${B.rotorStationM} m = ${(B.rotorStationM / B.cabinBodyM).toFixed(4)} of the cabin body (NASA 0.3074)`);
    const st = g.bodies.filter((b) => b.kind === "htail"), fins = g.bodies.filter((b) => b.kind === "vfin");
    const s = st[0];
    put(5, st.length === 1 && s && rel(s.span, T.stab.span) < 1e-12 && rel(s.rootChord, T.stab.chord) < 1e-12 && rel(s.tipChord, T.stab.chord) < 1e-12
      && Math.abs(s.x + 0.25 * s.rootChord - B.tailStationM) < 1e-9 && !s.allMoving,
      `${name}: stabiliser ${s?.span.toFixed(3)} x ${s?.rootChord.toFixed(3)} m, 1/4 chord at ${(s ? s.x + 0.25 * s.rootChord : NaN).toFixed(3)} m, sized ${T.stab.span.toFixed(3)} x ${T.stab.chord.toFixed(3)} m at ${B.tailStationM} m`);
    put(5, fins.length === 2 && s && fins.every((f) => f.endplate && rel(Math.abs(f.y), s.span / 2) < 1e-12 && rel(f.span, T.fin.height) < 1e-12
      && rel(f.rootChord, T.fin.chord) < 1e-12 && rel(f.z + f.span - s.z, 0.70 * f.span) < 1e-9) && fins[0].y * fins[1].y < 0,
      `${name}: fins at y ${fins.map((f) => f.y.toFixed(3)).join(" / ")} m, ${fins[0]?.span.toFixed(3)} m tall, ${(fins[0] ? (fins[0].z + fins[0].span - s.z) / fins[0].span * 100 : NaN).toFixed(0)} % above the stabiliser`);
    const fus = g.bodies.find((b) => b.kind === "fuselage"), L = fus.x1 - fus.x0;
    put(5, fus.stations.length === B.stations.length && fus.stations.every((q, i) => Math.abs(q.t * L - B.stations[i].x) < 2e-3 && Math.abs(q.h - B.stations[i].h) < 1e-9),
      `${name}: ${fus.stations.length} drawn sections at the ${B.stations.length} sized stations`);
    const faces = M.buildMesh({ bodies: [fus] }, M.PALETTE);
    let area = 0;
    for (const f of faces) for (let k = 1; k < f.v.length - 1; k++) {
      const [a, b, c] = [f.v[0], f.v[k], f.v[k + 1]], u = b.map((x, j) => x - a[j]), w = c.map((x, j) => x - a[j]);
      area += 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
    }
    put(5, rel(area, B.wettedM2) < 0.04, `${name}: drawn skin ${area.toFixed(2)} m^2, weighed ${B.wettedM2} m^2`);

    /* 6. Trimmed, and the moment sum closes by hand. */
    const its = SR.cgItemised ?? [], S = SR.cgStations ?? {};
    const mE = its.reduce((a, i) => a + i.mass, 0), mx = its.reduce((a, i) => a + i.mass * i.station, 0);
    const pay = Number(p.payload) || 0;
    const xHand = ((SR.Wempty / mE) * mx + SR.Wbat * S.packSystems + pay * S.furnishings) / SR.MTOW;
    const trim = SR.checks.find((c) => /^Hover trim/.test(c.label));
    put(6, trim?.ok === true && Math.abs(SR.xCGtotal - B.rotorStationM) < 2e-3 && Math.abs(xHand - B.rotorStationM) < 0.01,
      `${name}: CG ${SR.xCGtotal} m, by hand ${xHand.toFixed(3)} m, hubs ${B.rotorStationM} m`);
    put(6, S.packSystems >= 0.167 * B.cabinBodyM - 1e-9 && S.packSystems <= B.boomRootM + 1e-9,
      `${name}: battery at ${S.packSystems.toFixed(3)} m, inside [${(0.167 * B.cabinBodyM).toFixed(3)}, ${B.boomRootM}] m`);

    /* 7b. The boom against the rotor's forcing. */
    const bm = SR.sbsBoomMode, N = M.bladeCountFor(p), f1 = SR.RPM / 60;
    const ck = SR.checks.find((c) => /^Tail boom first bending mode/.test(c.label));
    put(7, bm && bm.harmonics.length === 3 && rel(bm.harmonics[0].hz, f1) < 2e-3 && rel(bm.harmonics[1].hz, N * f1) < 2e-3 && rel(bm.harmonics[2].hz, 2 * N * f1) < 2e-3
      && bm.harmonics.every((h) => Math.abs(bm.fHz - h.hz) / h.hz >= 0.10) && ck?.ok === true && rel(bm.tipKg, T.massKg) < 1e-12,
      `${name}: first mode ${bm?.fHz.toFixed(1)} Hz; ${bm?.harmonics.map((h) => `${h.name} ${h.hz.toFixed(1)} Hz ${(100 * Math.abs(bm.fHz - h.hz) / h.hz).toFixed(0)} %`).join(", ")}`);
  }

  /* 7a. The arithmetic: a uniform 1 mm CFRP tube, 0.30 m across and 3 m
     long, 50 kg on its tip, against Blevins' cantilever with a tip mass,
     f = (1/2 pi) sqrt(3 EI / (l^3 (M + 0.2357 m l))). */
  {
    const r = 0.15, l = 3, t = 0.001, E = 1.35e11, rho = 1600, Mt = 50;
    const body = { boomRootX: 0, xTail: l, stations: [{ x: 0, w: 2 * r, h: 2 * r }, { x: l, w: 2 * r, h: 2 * r }] };
    const bm = SB.sbsBoomMode(body, Mt, 600, 4);
    const I = Math.PI * r ** 3 * t, mu = rho * t * 2 * Math.PI * r;
    const f = Math.sqrt((3 * E * I) / (l ** 3 * (Mt + 0.2357 * mu * l))) / (2 * Math.PI);
    put(7, bm && rel(bm.fHz, f) < 0.02 && rel(bm.shellKg, mu * l) < 1e-6 && rel(bm.fVertHz, bm.fLatHz) < 1e-12,
      `uniform tube: ${bm?.fHz.toFixed(3)} Hz against ${f.toFixed(3)} Hz (${(100 * (bm.fHz / f - 1)).toFixed(2)} %), shell ${bm?.shellKg.toFixed(3)} kg against ${(mu * l).toFixed(3)}`);
  }
  return R;
}

const TITLES = {
  1: "the body law puts the stabiliser and the body's end where NASA's model has them",
  2: "the loft at the deck's dimensions has the deck's wetted area",
  3: "the tail masses are AFDD82's, by hand",
  4: "twin fins are carried as NDARC carries them (XV-15)",
  5: "the aircraft is drawn as it was sized",
  6: "trimmed: the CG on the hubs, the battery inside, the moments close by hand",
  7: "the boom's first bending mode: arithmetic, and clear of 1/rev, N/rev and 2N/rev",
};

console.log("SIDE-BY-SIDE BODY AND TAIL GATE");
console.log("=".repeat(72));
let passes = 0;
const fails = [];
const base = run(await load());
for (const [id, r] of Object.entries(base)) {
  console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${id}. ${TITLES[id]}`);
  for (const n of r.notes) console.log(`          ${n}`);
  if (r.ok) passes++; else fails.push(`${id}. ${TITLES[id]}`);
}

const MUTANTS = [
  { name: "the arm read off the drawing's rotor (1.864 R, the old basis)", id: 1,
    m: [{ file: "src/engine/rotorcrafttail.js", from: "export const SBS_TAIL_ARM_OVER_R = 1.20;", to: "export const SBS_TAIL_ARM_OVER_R = 1.864;" }] },
  { name: "the boom left out of the skin", id: 2,
    m: [{ file: "src/engine/sbsbody.js", from: "  for (let i = 1; i < stations.length; i++) {", to: "  for (let i = 1; i < stations.length - 2; i++) {" }] },
  { name: "AFDD82's area exponent misread (1.881)", id: 3,
    m: [{ file: "src/engine/sbsbody.js", from: "Math.pow(Sh * FT2, 1.1881)", to: "Math.pow(Sh * FT2, 1.881)" }] },
  { name: "each fin given the whole NDARC span", id: 4,
    m: [{ file: "src/engine/sbsbody.js", from: "hFin = hSum / 2,", to: "hFin = hSum," }] },
  { name: "the hubs drawn at mid-length (the old drawing)", id: 5,
    m: [{ file: "src/engine/geometry.js", from: "const xHub  = sbsSt ? Number(sbsSt.rotorStationM) : fL * 0.5,", to: "const xHub  = fL * 0.5," }] },
  { name: "the fins drawn on the centreline", id: 5,
    m: [{ file: "src/engine/geometry.js", from: "y: s * sT.stab.span / 2,", to: "y: 0," }] },
  { name: "the body drawn from the fixed-wing profile", id: 5,
    m: [{ file: "src/engine/geometry.js", from: "const fusStations = () => sbsSt ? sbsStations(sbsSt) :", to: "const fusStations = () =>" }] },
  /* Not "the occupants moved": the battery re-trims round any payload
     station, so that is no fault. The trim that forgets them is. */
  { name: "the trim solved without the occupants' moment", id: 6,
    m: [{ file: "src/engine/cg.js", from: "const xBatTrim = (B.xHub * MTOW - a * m0x - pay * xPay) /", to: "const xBatTrim = (B.xHub * MTOW - a * m0x) /" }] },
  { name: "the boom's tip mass left off", id: 7,
    m: [{ file: "src/engine/sbsbody.js", from: "const M = mPhi + (Number(tailKg) || 0);", to: "const M = mPhi;" }] },
  { name: "the N/rev forcing taken at 1/rev", id: 7,
    m: [{ file: "src/engine/sbsbody.js", from: "[`${N}/rev`, N * f1]", to: "[`${N}/rev`, f1]" }] },
];
console.log("\nMUTANTS — each must be caught by its own check");
for (const mu of MUTANTS) {
  let ok = false, why = "";
  try {
    const r = run(await load(mu.m));
    ok = r[mu.id]?.ok === false;
    why = ok ? (r[mu.id].notes.find((n) => n.startsWith("NOT: ")) ?? "") : `check ${mu.id} still passes`;
  } catch (e) {
    why = `the mutant did not run: ${String(e.message).split("\n")[0]}`;
  }
  console.log(`  ${ok ? "PASS" : "FAIL"}  mutant caught: ${mu.name}\n          ${why}`);
  if (ok) passes++; else fails.push(`mutant: ${mu.name}`);
}
rmSync(TMP, { recursive: true, force: true });

console.log("\n" + "=".repeat(72));
console.log(`${passes} passed, ${fails.length} failed`);
console.log(fails.length ? "SIDE-BY-SIDE BODY AND TAIL GATE FAILED" : "SIDE-BY-SIDE BODY AND TAIL GATE PASSED");
process.exit(fails.length ? 1 : 0);
