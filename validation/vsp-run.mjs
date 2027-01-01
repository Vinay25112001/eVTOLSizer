/* =====================================================================
   RUN THE EXPORTED SCRIPT THROUGH OPENVSP
   =====================================================================
   WHY THIS EXISTS. src/export/vspscript.js emits an AngelScript that is
   supposed to BUILD this aircraft in OpenVSP, and tools/vsp3-to-vspscript.py
   was described in its own header as "a CHECK, not a convenience". Neither
   had ever been executed. When one finally was, the very first line OpenVSP
   reached was a compile error:

       No matching signatures to 'WriteVSPFile(const string)'

   so every script this tool had ever produced stopped before building
   anything. Behind that sat three more defects that only running could find:

     1. InsertXSec inserts AFTER an index and the index must be <= n-2. The
        exporter cut the fuselage to 2 sections and then inserted at 1, which
        is out of range: six calls in a row left the count at 2 and every
        station above XSec_1 was written to a section that did not exist.
     2. "XSecCurve_0" and "XSec_0" are how parms appear in the .vsp3 XML but
        are not groups the API can look up on a Geom. Reading the file and
        assuming the API addresses parms the same way is the mistake.
     3. No airfoil was written at all, and vsp3.js wrote Camber 0 — a
        SYMMETRIC section — while the sizing loop computed its polar from a
        cambered one.

   A GENERATOR THAT IS NEVER RUN IS NOT VALIDATED BY ANY AMOUNT OF READING.

   OpenVSP is not a dependency of this project, so the gate SKIPS when the
   binary is absent and says so. When it is present, an error from OpenVSP
   fails the build. Point OPENVSP_EXE at vspscript.exe to override the
   search.
   ===================================================================== */
import { runSizing } from "../src/engine.js";
import * as CFG from "../src/engine/configuration.js";
import { generateVSPScript } from "../src/export/vspscript.js";
import { findOpenVSP } from "./lib/openvsp.mjs";
import { aircraftGeometry } from "../src/engine/geometry.js";
import { writeFileSync, mkdirSync, existsSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";

const B = { payload:455, range:161, vCruise:67, cruiseAlt:1000, hoverHeight:15.24,
  reserveMinutes:20, LD:8.5, AR:9, eOsw:0.85, taper:0.45, tc:0.15, wingLoadingNm2:1371,
  clCruiseMax:0.9, clDesign:0.55, propDiam:2.37, twRatio:1.3, convTolExp:-6, etaHov:0.74,
  tipSpeed:167.64, etaSys:0.8, rateOfClimb:5.08, climbAngle:5, descentAngle:6,
  climbLDPenalty:0.13, deltaISA:0, sedCell:300, etaBat:0.9, socMin:0.19,
  ewf:0.5, weightModel:"buildup", autoPositionWing:true, targetSM:0.15, fusLen:7.2,
  fusDiam:1.65, vtGamma:45, vtCh:0.45, vtCv:0.032, vtAR:2.5 };

console.log("OPENVSP SCRIPT-RUN GATE");
console.log("=".repeat(72));

const dir = join(tmpdir(), "evtol-vsp-run");
/* Printed without the machine's own part: the report is public (CHG-149). */
const shown = (p) => p.replace(tmpdir(), "<tmp>").replace(homedir(), "~");
mkdirSync(dir, { recursive: true });

const keys = Object.keys(CFG.CONFIGURATIONS), WINGLETS = {};
for (const k of keys) {
  const d = CFG.CONFIG_DEFAULTS[k];
  const p0 = { ...B, configType: k, nPropHover: d.nRotors,
    vCruise: d.vCruise_ms ?? B.vCruise, tipSpeed: d.tipSpeed_ms ?? B.tipSpeed,
    LD: d.LD_target ?? B.LD, etaHov: d.etaHov ?? B.etaHov,
    ...(d.wingLoadingNm2 ? { wingLoadingNm2: d.wingLoadingNm2 } : {}) };
  const p = { ...p0, propDiam: CFG.solveRotorDiameter(k, p0, runSizing)?.propDiam };
  const SR = runSizing(p);
  WINGLETS[k] = aircraftGeometry(p, SR).bodies.filter((b) => b.kind === "winglet").length;
  writeFileSync(join(dir, `${k}.vspscript`),
    generateVSPScript(p, SR, { outFile: `${k}.vsp3` }));
}
console.log(`  ${keys.length} scripts written to ${shown(dir)}`);

const exe = findOpenVSP();
if (!exe) {
  console.log("");
  console.log("  SKIPPED — no vspscript.exe found. OpenVSP is not a dependency of");
  console.log("  this project; set OPENVSP_EXE to run the scripts for real.");
  console.log("  The scripts were still generated, so a syntax-free build is NOT");
  console.log("  what this run proved.");
  process.exit(0);
}
console.log(`  OpenVSP: ${shown(exe)}`);
console.log("");

let bad = 0;
for (const k of keys) {
  let out = "";
  rmSync(join(dir, `${k}.vsp3`), { force: true });   // a file from an earlier run is not this build's
  try {
    out = execFileSync(exe, ["-script", `${k}.vspscript`],
      { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 });
  } catch (e) {
    out = String(e.stdout || "") + String(e.stderr || "") + String(e.message || "");
  }
  const errs = [...new Set(out.split("\n").filter(l => /Error/i.test(l)).map(l => l.trim()))];
  const wrote = existsSync(join(dir, `${k}.vsp3`));
  /* the winglets (CHG-137): one Wing geom per tip in what OpenVSP built, as many as the geometry draws */
  const wl = wrote ? (readFileSync(join(dir, `${k}.vsp3`), "utf8").match(/<Name>Winglet[RL]<\/Name>/g) || []).length : 0;
  if (errs.length || !wrote || wl !== WINGLETS[k]) {
    bad++;
    console.log(`  FAIL  ${k}`);
    if (!wrote) console.log("          no .vsp3 was written");
    else if (wl !== WINGLETS[k]) console.log(`          ${wl} winglet geoms built, ${WINGLETS[k]} drawn`);
    for (const e of errs.slice(0, 4)) console.log(`          ${e}`);
  } else {
    console.log(`  PASS  ${k}  — OpenVSP built it and wrote ${k}.vsp3${WINGLETS[k] ? `, with its ${WINGLETS[k]} winglets` : ""}`);
  }
}

console.log("");
if (bad) {
  console.log(`OPENVSP SCRIPT-RUN GATE FAILED: ${bad} of ${keys.length}`);
  process.exit(1);
}
console.log("OPENVSP SCRIPT-RUN GATE PASSED — every configuration builds in OpenVSP");
