/* =====================================================================
   SIDE-BY-SIDE ROTOR SUPPORT — NASA's faired wing, weighed as NASA did
   =====================================================================
   engine/rotorsupport.js replaces the side-by-side's two round tubes with
   the support NASA give this aircraft: a non-lifting faired wing, aspect
   ratio 15 and 40 % thick, weighed with NDARC's tiltrotor wing model (2 g
   jump take-off, 0.8/rev torsion) at the inputs of NASA's own deck,
   sidebysideE6.list. This gate holds it to:

     1. THE INPUTS are the deck's final values, and the span is the layout's
        one hub spacing (coaxial.js, 0.85 D).
     2. THE FORM FACTORS reproduce the NDARC input manual's defaults at its
        default section, and the one departure, the torsion fit's square-root
        floor at NASA's section where the fit has no real value, is flagged
        and touches nothing where the fit is real.
     3. AN INDEPENDENT IMPLEMENTATION, written here from the NDARC theory text
        in inches, pounds and psi, agrees with the module's SI arithmetic on
        NASA's three S3317 side-by-sides and on the deck vehicle.
     4. PUBLISHED NUMBERS: CD 0.05 on the AR-15 planform spanning 0.85 D
        reproduces S3317 Table 10's wing D/q on all three vehicles; the
        published wing group (131 / 140 / 197 lb) lies between the model's
        low and high readings. That second test is INDICATIVE: the tip
        weights of those vehicles are not published, and they predate the
        deck. The floored model's shortfall is printed, not hidden.
     5. WEIGHT ONLY: the engine books the support as the booms group, its tip
        weight is the engine's own rotor + motor + drive + nacelle groups, no
        download is added, the L/De flown is NASA's, and the support's drag is
        reported in the breakdown and flown nowhere.
     6. THE DRAWING: the side-by-side's two arms carry the support's chord and
        depth, meet over the pylon, and run to the hubs the mass model
        charged; every renderer's section is the faired one; the build lab
        names it; and no other layout changes.
   ===================================================================== */
import { readFileSync } from "node:fs";
import { runSizing } from "../src/engine.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import * as CFG from "../src/engine/configuration.js";
import { switchLayout } from "../src/lib/layout-switch.js";
import { engineInputs } from "../src/lib/designfile.js";
import { hubSpacingFor } from "../src/engine/coaxial.js";
import { G0, RHO_MSL } from "../src/engine/constants.js";
import { WEIGHT_CONSTANTS } from "../src/engine/weights.js";
import { SBS_SUPPORT as K, supportFormFactors, tiltrotorWingWeight, sbsRotorSupport, sbsSupportDragArea, sbsSupportSpan } from "../src/engine/rotorsupport.js";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { boomFaces } from "../src/engine/mesh.js";
import { buildPlan } from "../src/panels/evtol-build/build-plan.js";
import { NASA_VEHICLES, paramsFor } from "./nasa-vehicles.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const FT = 0.3048, LB = 0.45359237, IN = 0.0254, PSI = 6894.757293168361, FT2 = 10.763910416709722;

console.log("=".repeat(78));
console.log("SIDE-BY-SIDE ROTOR SUPPORT — NASA's faired wing (NDARC tiltrotor wing model)");
console.log("=".repeat(78));

/* ── 1. THE INPUTS ───────────────────────────────────────────────────
   sidebysideE6.list, Wing block "Side-by-Side Helicopter Rotor Support"
   (lines 165-191, final assignments) and the TechFactors block. The deck
   is not in this repository (it is NASA's, vendored in the research corpus
   at sources/nasa-uam-ndarc-decks/), so its values are pinned here as text. */
console.log("\n1. NASA's deck inputs");
const DECK = [
  ["aspectRatio", 15, "aspectratio=15."], ["thickRatio", 0.40, "thickTR=.4"], ["boxChordFrac", 0.90, "fWidth_box=0.9"],
  ["attachFracFus", 0.8, "fAttach=0.8"], ["pylonGyrFracR", 0.24, "fRG_pylon=.24"],
  ["freqTors", 0.8, "freq_tors=0.8"], ["freqBeam", 0.2, "freq_beam=0.2"], ["freqChord", 0.2, "freq_chord=0.2"],
  ["vTipFreq", 650 * FT, "Vtip_freq=650."], ["ctSigmaJump", 0.20, "CTs_jump=.20"], ["nJump", 2.0, "n_jump=2.0"],
  ["vTipJump", 650 * FT, "Vtip_jump=650."], ["effBox", 0.6664, "eff_box=.6664"], ["effSpar", 0.7154, "eff_spar=.7154"],
  ["Ct", 0.75, "C_t=.75"], ["Cj", 0.5, "C_j=.5"], ["Cm", 1.5, "C_m=1.5"],
  ["E", 10e6 * PSI, "E_spar=10.E6"], ["G", 3.8e6 * PSI, "G_box=3.8E6"], ["strainU", 0.0068, "StrainU_spar=.0068"],
  ["density", 0.10 * LB / (IN ** 3), "density_spar=.10 lb/in3"], ["tech", 0.8, "TECH_prim=0.8"],
  ["CD", 0.05, "CD=0.05"], ["CDV", 2.0, "CDV=2."],
];
const off = DECK.filter(([k, v]) => !(rel(K[k], v) < 1e-6)).map(([k, v, s]) => `${k} ${K[k]} vs deck ${s}`);
check("every input is the deck's final value", off.length === 0, off.join("; ") || `${DECK.length} inputs`);
check("the span is the layout's one hub spacing, 0.85 D (coaxial.js), not a second copy",
  K.spanOverD == null && hubSpacingFor("sideBySide", 2) === 0.85
  && (read("src/engine/rotorsupport.js").match(/K\.spanOverD \?\? hubSpacingFor\("sideBySide", 2\)/g) || []).length === 1
  && (read("src/engine/rotorsupport.js").match(/= sbsSupportSpan\(D, (fusW|fusDiam), K\);/g) || []).length === 2
  && rel(sbsRotorSupport({ propDiam: 9, solidity: 0.06, fusDiam: 1.65 }, { MTOW: 2000, nRotors: 2, tipKg: 300 }).span, 0.85 * 9) < 1e-12,
  `hubSpacingFor = ${hubSpacingFor("sideBySide", 2)}`);

/* ── 2. THE FORM FACTORS ─────────────────────────────────────────────── */
console.log("\n2. Form factors");
const f0 = supportFormFactors(0.23, 0.45);
check("at the input manual's default section (tau 0.23, w_tb 0.45) they are the manual's defaults",
  [[f0.FB, 0.6048], [f0.FC, 0.4874], [f0.FT, 1.6384], [f0.FVH, 0.5018]].every(([a, b]) => Math.abs(a - b) < 5e-5),
  `${f0.FB.toFixed(4)} / ${f0.FC.toFixed(4)} / ${f0.FT.toFixed(4)} / ${f0.FVH.toFixed(4)}`);
const fN = supportFormFactors(0.40, 0.90);
const wN = tiltrotorWingWeight({ WSD_kg: 2000, nRotors: 2, R: 4.5, sigma: 0.06, Wtip_kg: 300, span: 7.65, chord: 0.51, fusWidth: 1.83 });
check("at NASA's section (tau 0.40, w_tb 0.90) the torsion fit has no real value; the floor gives 2.295 and says so",
  Math.abs(fN.radicand - (-27.81)) < 0.01 && Math.abs(fN.FT - 2.295) < 0.001 && wN.formFactors.FTfloored === true,
  `radicand ${fN.radicand.toFixed(2)}, F_T ${fN.FT.toFixed(4)}, flagged ${wN.formFactors.FTfloored}`);
let floorTouched = 0, gridN = 0;
for (let tau = 0.10; tau <= 0.401; tau += 0.05) for (let w = 0.30; w <= 0.69; w += 0.03) {
  const r = 3.32 + 94.6788 * w - (w / 0.08344) ** 2;
  if (!(r > 0)) continue;
  gridN++;
  const FTraw = ((0.27 - tau) / 0.12) * 0.12739 * (-0.96 + Math.sqrt(r)) - 2.7545 * w * w + 5.1799 * w - 0.2683;
  if (Math.abs(supportFormFactors(tau, w).FT - FTraw) > 1e-12) floorTouched++;
}
check("the floor changes nothing wherever the fit is real", gridN > 40 && floorTouched === 0, `${gridN} sections, ${floorTouched} touched`);

/* ── 3. AN INDEPENDENT IMPLEMENTATION, IN INCHES, POUNDS AND PSI ────────
   Written from NDARC Theory (TP-2015-218751 section 27-1.1 = TP-20250010468
   section 29-1.1), not from the module: weights in lb, lengths in inches,
   mass in lb-s^2/in, stiffness in lb-in^2. A slip in any SI conversion in the
   module shows up here as a disagreement. */
console.log("\n3. Independent implementation (English units)");
/* g and sea-level density come from the engine's one copy of each, in
   English units; the model is what is independent here, not the constants. */
const GIN = G0 / 0.0254;                                          // in/s^2
const RHO_SL_SLUG = RHO_MSL * 0.3048 ** 4 / (0.45359237 * G0);   // slug/ft^3
function ndarcWingLb({ W, N, Rft, sigma, Wtip, wfusFt, FT: FTo }) {
  const b = 0.85 * 2 * Rft * 12, c = b / 15, t = 0.40 * c, ctb = 0.90 * c;       // in
  const wAtt = 0.8 * wfusFt * 12, lw = b - wfusFt * 12, rp = 0.24 * Rft * 12;
  const Om = 650 / Rft;                                                          // rad/s
  const ff = supportFormFactors(0.40, 0.90), FTu = FTo ?? ff.FT;
  const M = Wtip / GIN, ftip = Wtip / W;
  const E = 10e6, G = 3.8e6, eps = 0.0068, rho = 0.10;
  const GJ = (0.8 * Om) ** 2 * 0.5 * (b - wAtt) * 0.5 * M * rp * rp;
  const Atb = 4 * GJ / (G * FTu * t * t);
  const EIC = (0.2 * Om) ** 2 * b ** 3 / 24 * 0.5 * M * (1 - ftip), EIB = EIC;
  const EICtb = E * ff.FC * Atb * ctb * ctb / 4;
  const ACsp = Math.max(0, EIC - EICtb) / (E * ctb * ctb / 4);
  const EIBtb = E * ff.FB * Atb * t * t / 4, EIVH = E * ff.FVH * ACsp * t * t / 4;
  const ABsp = Math.max(0, EIB - EIBtb - EIVH) / (E * t * t / 4);
  const Wbox = Atb * rho * b / 0.6664, Wspar = 0.75 * (ACsp + ABsp) * rho * b / 0.7154;
  const Tcap = Math.max(2.0 * W / N, 0.20 * RHO_SL_SLUG * sigma * Math.PI * Rft * Rft * 650 * 650);
  const MU = Tcap * lw * (0.75 * (1 - ftip) - 0.375 * (lw / b) * (0.8 * (Wbox + Wspar) / W));
  const Mtb = 2 * EIBtb * eps / t, Msp = 2 * 1.5 * (EIVH + Math.max(0, EIB - EIBtb - EIVH)) * eps / t;
  const dA = 2 * Math.max(0, MU - Mtb - Msp) / (eps * E * t);
  const Wjump = 0.5 * dA * rho * b / 0.7154;
  return { mass: 0.8 * (Wbox + Wspar + Wjump), box: 0.8 * Wbox, spar: 0.8 * Wspar, jump: 0.8 * Wjump, Tcap, TcapG: 2.0 * W / N };
}
const moduleLb = (v, FTo) => {
  const span = 0.85 * 2 * v.Rft * FT;
  const w = tiltrotorWingWeight({ WSD_kg: v.W * LB, nRotors: v.N, R: v.Rft * FT, sigma: v.sigma, Wtip_kg: v.Wtip * LB,
                                  span, chord: span / 15, fusWidth: v.wfusFt * FT, FT: FTo });
  return { mass: w.mass / LB, box: w.massBox / LB, spar: w.massSpar / LB, jump: w.massJump / LB, Tcap: w.Tcap / (LB * 9.80665), TcapG: w.TcapG / (LB * 9.80665) };
};
/* S3317 Table 10 (hybrid, turboshaft, electric): DGW, radius, solidity, and the
   rotor + drive groups as the lightest tip weight; fuselage width 6 ft, the deck's. */
const S3317 = [
  { name: "hybrid",     W: 3950, Rft: 11.82, sigma: 0.0779, rotorDrive: 248 + 218, wing: 131 },
  { name: "turboshaft", W: 3866, Rft: 13.26, sigma: 0.0606, rotorDrive: 265 + 214, wing: 140 },
  { name: "electric",   W: 5584, Rft: 15.94, sigma: 0.0606, rotorDrive: 420 + 289, wing: 197 },
];
const sbsE = NASA_VEHICLES.find((v) => v.key === "SbS-E");
const pE = paramsFor(sbsE), RE = runSizing(pE), bE = RE.boomDetail;
const cases = [
  ...S3317.map((v) => ({ ...v, N: 2, Wtip: v.rotorDrive, wfusFt: 6 })),
  { name: "SbS-E as sized", W: RE.MTOW / LB, N: 2, Rft: pE.propDiam / 2 / FT, sigma: pE.solidity, Wtip: bE.tipKg / LB, wfusFt: pE.fusDiam / FT },
];
const worst = cases.map((v) => {
  const a = ndarcWingLb(v), m = moduleLb(v);
  return { v, a, m, e: Math.max(...["mass", "box", "spar", "jump", "Tcap"].map((k) => (a[k] === 0 && m[k] === 0) ? 0 : rel(m[k], a[k]))) };
});
check("the module and an English-unit implementation agree on all four vehicles (to 1e-4)",
  worst.every((w) => w.e < 1e-4), worst.map((w) => `${w.v.name} ${w.m.mass.toFixed(1)}/${w.a.mass.toFixed(1)} lb`).join(", "));
const bp = moduleLb(cases[0]);
check("the answer moves with the deck's inputs: torsion sizes the box, the jump adds spar cap",
  bp.box > 0 && bp.jump > 0 && rel(bp.mass, bp.box + bp.spar + bp.jump) < 1e-12,
  `hybrid: box ${bp.box.toFixed(1)}, spar ${bp.spar.toFixed(1)}, jump ${bp.jump.toFixed(1)} lb`);
const tr = worst.map((w) => w.a.Tcap / w.a.TcapG);
check("the thrust-capability branch (C_T/sigma 0.20 at 650 ft/s) sets the jump load on every NASA side-by-side",
  tr.every((x) => x > 1.5 && x < 2.0), tr.map((x) => `x${x.toFixed(2)}`).join(", ") + " the 2 g branch");

/* ── 4. PUBLISHED NUMBERS ─────────────────────────────────────────────── */
console.log("\n4. Against NASA's published side-by-sides (S3317 Table 10)");
const dq = S3317.map((v) => ({ v, got: sbsSupportDragArea(2 * v.Rft * FT, 6 * FT) * FT2, want: { hybrid: 1.35, turboshaft: 1.69, electric: 2.45 }[v.name] }));
check("CD 0.05 on the AR-15 planform spanning 0.85 D gives the published wing D/q (within 1 %)",
  dq.every((d) => rel(d.got, d.want) < 0.01), dq.map((d) => `${d.got.toFixed(3)}/${d.want} ft2`).join(", "));
const brk = S3317.map((v) => {
  const lo = moduleLb({ ...v, N: 2, Wtip: v.rotorDrive, wfusFt: 6 }).mass;
  const hi = moduleLb({ ...v, N: 2, Wtip: v.rotorDrive + 600, wfusFt: 6 }, 1.6384).mass;
  return { v, lo, hi, ok: lo <= v.wing && v.wing <= hi };
});
check("INDICATIVE: each published wing group lies between the model's low reading (floored F_T, tips = rotor + drive) and high reading (manual F_T 1.6384, tips + 600 lb)",
  brk.every((b) => b.ok), brk.map((b) => `${b.v.wing} in [${b.lo.toFixed(0)}, ${b.hi.toFixed(0)}]`).join(", "));
console.log(`        stated, not gated: at the floor and the lightest tips the model reads `
  + brk.map((b) => `${((b.lo / b.v.wing - 1) * 100).toFixed(0)} %`).join(" / ")
  + " against the published wing group; those vehicles' tip weights are not published.");

/* ── 5. WEIGHT ONLY ─────────────────────────────────────────────────── */
console.log("\n5. In the sizing: weight only");
const G = RE.weightGroupsRaw, tf = pE.structTechFactor ?? WEIGHT_CONSTANTS.structTechFactor;
check("the booms group of the side-by-side is the support, times the structure technology factor",
  /faired wing/.test(bE.kind) && rel(G.booms, bE.mass * tf) < 1e-9 && bE.tube && bE.tube.mass > 0,
  `${G.booms.toFixed(2)} kg = ${bE.mass.toFixed(2)} x ${tf} (the tube it replaces: ${bE.tube.mass.toFixed(2)} kg)`);
check("its tip weight is the engine's own rotor, motor, drive and nacelle groups",
  rel(bE.tipKg, G.rotors + G.motors + G.driveSys + G.nacelle) < 1e-9, `${bE.tipKg.toFixed(1)} kg`);
const D = pE.propDiam;
check("its section is NASA's: span 0.85 D, chord span/15, depth 0.40 chord, radius half the depth",
  rel(bE.spanM, 0.85 * D) < 1e-12 && rel(bE.chordM, bE.spanM / 15) < 1e-12 && rel(bE.thickM, 0.4 * bE.chordM) < 1e-12 && rel(bE.radiusM, bE.thickM / 2) < 1e-12,
  `${bE.spanM.toFixed(2)} m x ${bE.chordM.toFixed(3)} m x ${(bE.thickM * 1000).toFixed(0)} mm`);
const dl = RE.checks.find((c) => c.label === "Hover download");
check("no download is added: k stays 0, and the check says why (inside NASA's aircraft figure of merit)",
  RE.downloadFraction === 0 && pE.etaHov === CFG.CONFIG_DEFAULTS.sideBySide.etaHov && dl?.ok === true && /AIRCRAFT figure of merit/.test(dl.val) && /0\.680\)/.test(dl.val),
  `k ${RE.downloadFraction}, hover efficiency ${pE.etaHov}`);
check("the cruise flies NASA's L/De, which already holds the support's drag",
  RE.LDact === CFG.CONFIG_DEFAULTS.sideBySide.LD_target, `L/De ${RE.LDact}`);
const da = RE.dragAreas;
check("the support's drag area is reported in the breakdown and the total",
  rel(da.support, sbsSupportDragArea(D, pE.fusDiam)) < 1e-3 && Math.abs(da.total - (da.fuselage + da.tail + da.nacelles + da.rotorAndGear + da.support + (da.rotorcraftTail ?? 0))) < 1e-3,
  `${(da.support * FT2).toFixed(2)} of ${(da.total * FT2).toFixed(2)} ft2`);
const eng = read("src/engine.js").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).split("\n");
const uses = (id) => eng.map((l, i) => [i + 1, l]).filter(([, l]) => new RegExp(`\\b${id}\\b`).test(l.replace(/\/\/.*$/, ""))).map(([i]) => i);
const uS = uses("fDqSupport_i"), uT = uses("fDq_i");
/* CHG-144: the total is flown once more, by the multicopter's predicted cruise (engine/rotorcruise.js), and only
   there: that branch needs the layout to be the multicopter, and the support applies only to the two-rotor
   side-by-side, so on the one aircraft that carries the support its area still reaches only the total and the
   report. Held by the branch's own condition and by the side-by-side result, not by a line count alone. */
const flownMc = uT.filter((i) => /rotorborneCruise\(/.test(eng[i - 2] ?? "") && /Dq: fDq_i \+ skidDq_i/.test(eng[i - 1]));
const mcOnly = eng.some((l) => /const rotorCruisePredicted = .*cfgOut\?\.key === "multicopter"/.test(l));
check("and flown nowhere: the support's area enters only the total, and the total only the wing CD0 (null without a wing), the report and the multicopter's predicted cruise, which the side-by-side never flies",
  uS.length === 2 && uT.length === 4 && flownMc.length === 1 && mcOnly && !RE.rotorCruise
  && eng.some((l) => /const CD0_i = hasWing \? fDq_i\/Swing_i : null;/.test(l)),
  `fDqSupport_i on lines ${uS.join(", ")}; fDq_i on lines ${uT.join(", ")} (line ${flownMc.join(", ")} the multicopter's cruise; `
  + `that branch multicopter-only: ${mcOnly}; the side-by-side flies rotorCruise: ${!!RE.rotorCruise})`);
const others = NASA_VEHICLES.filter((v) => v.key !== "SbS-E" && /^(Quad-E|L\+C-E)$/.test(v.key)).map((v) => [v.key, runSizing(paramsFor(v))]);
check("no other layout changes: no support, no chord, no support drag",
  others.length === 2 && others.every(([, R]) => !R.boomDetail?.chordM && !R.boomDetail?.tube && !("support" in R.dragAreas))
  && others.every(([, R]) => /NOT modelled/.test(R.checks.find((c) => c.label === "Hover download")?.val ?? ""))
  && others.every(([, R]) => { const a = R.dragAreas; return Math.abs(a.total - ((a.wing ?? 0) + a.fuselage + a.tail + a.nacelles + a.rotorAndGear)) < 1e-3; }),
  others.map(([k, R]) => `${k} booms ${R.weightGroupsRaw.booms.toFixed(1)} kg`).join(", "));
const sens = bE.massIfFTdefault / bE.mass;
check("the F_T floor's weight is measured: the manual's F_T would make the support heavier, not lighter",
  sens > 1 && sens < 1.5, `${bE.mass.toFixed(1)} kg floored, ${bE.massIfFTdefault.toFixed(1)} kg at F_T 1.6384 (x${sens.toFixed(3)})`);

/* ── 6. THE DRAWING ─────────────────────────────────────────────────── */
console.log("\n6. The drawing");
function appSwitch(key) {
  /* THE APP'S SWITCH ITSELF (CHG-140, N-232): App.jsx's layout <select>
     calls src/lib/layout-switch.js, and so does this replay. The copy that
     stood here solved the rotor before applying the layout's defaults and
     without the reserve, as the app did, and so pinned both faults. */
  const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
  return switchLayout(DEFAULT_PARAMS, key, runSizing, { seedMTOW: SR0.MTOW || DEFAULT_PARAMS.payload * 8 }).next;
}
const views = [["SbS-E", pE, RE], ["app side-by-side", ...(() => { const n = appSwitch("sideBySide"); return [n, runSizing(engineInputs(n))]; })()]];
for (const [name, p, SR] of views) {
  const g = aircraftGeometry(p, SR), b = SR.boomDetail;
  const fus = g.bodies.find((x) => x.kind === "fuselage");
  /* The hubs stand at NASA's station, 0.307 of the cabin body (CHG-141), not
     at mid-length of a body that ends in a tail boom. */
  const xHub = SR.sbsBody?.rotorStationM ?? (fus.x0 + fus.x1) / 2;
  const arms = g.bodies.filter((x) => x.kind === "boom" && /^Arm \d+$/.test(x.label));
  const rot = g.bodies.filter((x) => x.kind === "rotor");
  const reach = Math.max(...rot.map((r) => Math.hypot(r.x - xHub, r.y)));
  check(`${name}: two arms carry the support's chord and depth and meet on the centreline, one cross-bar`,
    arms.length === 2 && arms.every((a) => a.chord === b.chordM && a.radius === b.radiusM && Math.abs(a.y0) < 1e-9 && Math.abs(a.x0 - xHub) < 1e-9),
    `${arms.length} arms, chord ${arms[0]?.chord?.toFixed(3)} m, roots at y ${arms.map((a) => a.y0.toFixed(2)).join("/")}`);
  check(`${name}: the arms reach the hubs the mass model charged for`,
    rel(reach, b.armM) < 0.01, `drawn ${reach.toFixed(3)} m, weighed ${b.armM.toFixed(3)} m`);
  const v = boomFaces(arms[0], "").flatMap((f) => f.v);
  const ext = (k) => Math.max(...v.map((q) => q[k])) - Math.min(...v.map((q) => q[k]));
  check(`${name}: the drawn section is the faired one, chord streamwise and depth upright`,
    rel(ext(0), b.chordM) < 0.01 && rel(ext(2), b.thickM) < 0.01, `${ext(0).toFixed(3)} x ${ext(2).toFixed(3)} m`);
  const bp2 = buildPlan(p, SR);
  const bom = JSON.stringify(bp2.bom ?? bp2.items ?? ""), act = (bp2.actions("arms") ?? []).join(" "), rows = bp2.facts("arms")?.rows ?? [];
  check(`${name}: the build lab names it, with its chord and depth`,
    /Faired rotor support/.test(bom) && /Each half of the support/.test(act) && /jump take-off/.test(act) && /one cross-bar|set the support across the deck/.test(act)
    && rows.some(([k]) => k === "Chord") && rows.some(([k]) => k === "Depth") && !rows.some(([k]) => k === "Diameter"),
    rows.map((r) => r.join(" ")).join(", "));
}
/* A rotor too small to clear the fuselage at 0.85 D (the golden master's
   3 m rotors on a 3.5 t side-by-side): the drawing puts the hubs one fuselage
   diameter out, so the support must span that far, and its drag with it. */
{
  const p = engineInputs({ ...DEFAULT_PARAMS, configType: "sideBySide", nPropHover: 2, propDiam: 3.0 });
  const SR = runSizing(p), b = SR.boomDetail, g = aircraftGeometry(p, SR);
  const fus = g.bodies.find((x) => x.kind === "fuselage"), xHub = SR.sbsBody?.rotorStationM ?? (fus.x0 + fus.x1) / 2;
  const reach = Math.max(...g.bodies.filter((x) => x.kind === "rotor").map((r) => Math.hypot(r.x - xHub, r.y)));
  const fD = Number(p.fusDiam) || 1.65;
  check("a rotor too small to clear the fuselage at 0.85 D: the support spans to the hubs one fuselage diameter out, as drawn",
    0.85 * p.propDiam < 2 * fD && rel(b.spanM, 2 * fD) < 1e-12 && rel(reach, b.armM) < 0.01
    && rel(SR.dragAreas.support, sbsSupportDragArea(p.propDiam, fD)) < 1e-3 && rel(sbsSupportSpan(p.propDiam, fD), 2 * fD) < 1e-12,
    `D ${p.propDiam} m: span ${b.spanM.toFixed(2)} m, drawn hub ${reach.toFixed(3)} m, weighed ${b.armM.toFixed(3)} m`);
  /* The same small rotor on a body given a height: the weights see an
     equivalent diameter, the drawing and the drag the width. The support must
     follow the width, or it is weighed to hubs that are not drawn there. */
  const ph = engineInputs({ ...DEFAULT_PARAMS, configType: "sideBySide", nPropHover: 2, propDiam: 3.0, fusHeight: 2.2 });
  const SRh = runSizing(ph), bh = SRh.boomDetail, gh = aircraftGeometry(ph, SRh);
  const fh = gh.bodies.find((x) => x.kind === "fuselage"), xh = SRh.sbsBody?.rotorStationM ?? (fh.x0 + fh.x1) / 2;
  const reachH = Math.max(...gh.bodies.filter((x) => x.kind === "rotor").map((r) => Math.hypot(r.x - xh, r.y)));
  check("with a fuselage height set, the support still spans to the hubs drawn one fuselage WIDTH out, as its drag does",
    rel(bh.spanM, 2 * fD) < 1e-12 && rel(reachH, bh.armM) < 0.01 && rel(SRh.dragAreas.support, sbsSupportDragArea(ph.propDiam, fD)) < 1e-3,
    `span ${bh.spanM.toFixed(3)} m against width ${fD} m, drawn hub ${reachH.toFixed(3)} m`);
  const p6 = engineInputs({ ...DEFAULT_PARAMS, configType: "sideBySide", nPropHover: 6 }), R6 = runSizing(p6);
  check("a side-by-side given six rotors keeps the tube sizing: NASA's model is for two",
    !R6.boomDetail?.chordM && !("support" in R6.dragAreas) && R6.boomDetail?.nBooms === 2, `booms ${R6.weightGroupsRaw.booms.toFixed(1)} kg`);
  /* NASA's aircraft figure of merit is the two-rotor aircraft's: at six
     rotors on tubes there is no faired support and no NASA figure, so the
     download is a gap again and the check must say so, as before CHG-072. */
  const dl6 = R6.checks.find((c) => c.label === "Hover download");
  check("at six rotors the download is a gap again: the check says NOT modelled, not 'inside the hover efficiency'",
    dl6?.ok === false && /NOT modelled/.test(dl6.val) && !/faired|AIRCRAFT figure/.test(dl6.val) && R6.downloadFraction === 0,
    String(dl6?.val).slice(0, 60));
}
const mc = appSwitch("multicopter"), mSR = runSizing(engineInputs(mc)), mg = aircraftGeometry(mc, mSR);
const mArms = mg.bodies.filter((x) => x.kind === "boom" && /^Arm \d+$/.test(x.label));
const mRows = buildPlan(mc, mSR).facts("arms")?.rows ?? [];
check("the multicopter keeps its round arms, rooted on the deck, and its build text",
  mArms.length >= 4 && mArms.every((a) => !a.chord && Math.hypot(a.x0 - (mg.bodies.find((x) => x.kind === "fuselage").x0 + mg.bodies.find((x) => x.kind === "fuselage").x1) / 2, a.y0) > 0.1)
  && mRows.some(([k]) => k === "Diameter"), `${mArms.length} arms`);

console.log(`\n${pass} passed, ${fail} failed`);
console.log(fail ? "SIDE-BY-SIDE ROTOR SUPPORT GATE FAILED" : "SIDE-BY-SIDE ROTOR SUPPORT GATE PASSED");
process.exit(fail ? 1 : 0);
