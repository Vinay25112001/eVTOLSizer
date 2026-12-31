/* =====================================================================
   CFD CHECKLIST: the checks, apart from how they are shown (CHG-027)
   =====================================================================
   The panel on the OpenVSP tab judged an aircraft it described itself: a
   6.5 m by 1.65 m body, a 3.0 m rotor, a 12 % section, six rotors and a
   40 degree V-tail wherever a value was missing; a V-tail's dihedral on a
   layout with a fin and a stabilator; "Set in VSP3 generator" beside a
   symmetry check that was the word `true`; and two clearance checks that
   looked for entries the geometry's collision list never holds. A layout
   without a wing passed every wing check.

   Here each check reads the exported file (vsp-geoms.js), the bodies the
   3-D view draws, or the sizing result. A check that does not apply says so:
   it is neither a pass nor a fail and is left out of the score.

   The bands (aspect ratio 5 to 20, dihedral 20 to 60 deg, t/c 6 to 20 %,
   sweep below 45 deg, boom below 20 % of the rotor diameter, tip chord above
   0.1 m) are the ones the panel had. They carry no source (audit N-82), so
   each is shown as "this tool's" own.

   The static margin is graded by the engine's band (engine/cg.js, by the
   stability augmentation) through lib/wing-borne.js, as the status bar, the
   KPI and the report grade it (CHG-040). The panel had its own floor, 2 %,
   called "aircraft flyable": a margin of 3 % passed it where the unaugmented
   band (5 to 25 %) fails, and -5 % failed it where the fly-by-wire band (-10
   to 25 %) passes. Its "CG forward of the neutral point" row was the same
   test at 0 %, on the horizontal-tail model's neutral point (SR.xNP) where the
   margin is the V-tail one's (SM_vt); it is gone with the floor. */
import { vspArea } from "../export/vsp-geoms.js";
import { fuselageGap, tailGap } from "./disc-clearance.js";
import { smStatus, smBandText, smText } from "./wing-borne.js";

const PASS = "pass", FAIL = "fail", NA = "na";
const fin = Number.isFinite;

/** file: vspSummary(xml); bodies: aircraftGeometry(p, SR).bodies; SR: the
    sizing result; U: display units. Returns [{ cat, label, state, detail }]. */
export function cfdChecks({ file, bodies, SR, U }) {
  const out = [];
  const add = (cat, label, state, detail) =>
    out.push({ cat, label, state: state === true ? PASS : state === false ? FAIL : state, detail });
  const m = (v) => `${U.len(v)} ${U.lenU}`;
  const { fuselage: fus, wing } = file;
  const NO_WING = "n/a: no wing on this layout", NO_TAIL = "n/a: no tail surface on this layout";
  const onWing = (cat, label, f) => (wing ? add(cat, label, ...f(wing)) : add(cat, label, NA, NO_WING));

  /* ── the shape in the file ── */
  add("Geometry", "Fuselage and other bodies closed at both ends", !!fus && file.open.length === 0,
    file.open.length ? `open: ${file.open.map((g) => g.name).join(", ")}`
      : !fus ? "no fuselage in the file"
      : `all ${file.bodies.length + file.stacks.length + 1} capped; fuselage ${m(fus.length)} long, ${m(fus.width)} wide, ${m(fus.height)} deep`);
  onWing("Geometry", "Wing has a finite tip chord (no sharp tip)", (w) => [w.tip > 0.1, `tip chord ${m(w.tip)} (this tool's minimum ${m(0.1)})`]);
  onWing("Geometry", "Wing aspect ratio in this tool's band (5 to 20)", (w) => {
    const AR = (2 * w.span) ** 2 / vspArea(w);
    return [AR > 5 && AR < 20, `AR ${AR.toFixed(2)}`];
  });
  const vt = file.tail.find((g) => g.name === "VTail");
  add("Geometry", "V-tail dihedral in this tool's band (20° to 60°)", vt ? vt.dihedral >= 20 && vt.dihedral <= 60 : NA,
    vt ? `Γ ${vt.dihedral.toFixed(1)}°` : file.tail.length ? "n/a: a fin and a stabilator, no V-tail" : NO_TAIL);
  onWing("Geometry", "Wing t/c in this tool's band (6 % to 20 %)", (w) => [w.tc >= 0.06 && w.tc <= 0.2, `t/c ${(w.tc * 100).toFixed(1)} %`]);

  /* ── symmetry, read from the file ── */
  onWing("Symmetry", "Wing is one half, mirrored in the XZ plane", (w) => [w.mirrored && w.y === 0, w.mirrored ? "Sym_Planar_Flag 2 in the file" : "not mirrored in the file"]);
  add("Symmetry", "Fuselage on the aircraft centreline (y = 0)", !!fus && fus.y === 0 && fus.rz === 0,
    fus ? `y ${m(fus.y)}, ${fus.rz}° about z in the file` : "no fuselage in the file");
  const off = [...file.discs, ...file.bodies, ...file.stacks, ...file.winglets].filter((g) => Math.abs(g.y) > 1e-5 && !g.mirrored);
  add("Symmetry", "Every part off the centreline has its mirror image", off.length ? file.unpaired.length === 0 : NA,
    !off.length ? "n/a: every part is on the centreline"
      : file.unpaired.length ? `alone: ${file.unpaired.map((g) => g.name).join(", ")}` : `${off.length} parts, all in pairs`);

  /* ── clearances, measured on the drawn bodies ── */
  const clear = (label, g, none) => add("Clearance", label, g ? !g.cut : NA,
    !g ? none : g.cut ? `${g.label} cuts the ${g.surface} (${g.pose})`
      : `nearest: ${g.label}, ${m(g.gap)} from the ${g.surface} (${g.pose})`);
  clear("Rotor discs clear the fuselage", fuselageGap(bodies), "n/a: no rotor disc");
  clear("Rotor discs clear the tail", tailGap(bodies), NO_TAIL);
  const surfaces = [wing, ...file.tail].filter(Boolean);
  const stray = surfaces.filter((g) => !fus || g.x < fus.x || g.x > fus.x + fus.length);
  add("Clearance", "Wing and tail roots start on the fuselage", surfaces.length ? stray.length === 0 : NA,
    !surfaces.length ? "n/a: no wing and no tail"
      : stray.length ? `off the fuselage: ${stray.map((g) => g.name).join(", ")}`
      : `${surfaces.map((g) => `${g.name} ${m(g.x)}`).join(", ")} of ${m(fus.length)}`);

  /* ── stability, from the sizing ── */
  if (wing) {
    const st = smStatus(SR?.SM_vt, SR);
    add("Stability", "Static margin inside this tool's band", st === "ok",
      st === "none" ? "static margin or its band not resolved"
        : `SM ${smText(SR.SM_vt, 1, " %")} MAC; ${SR.smCriterionLabel}: band ${smBandText(SR)}${SR.smAdvisory ? ", advisory" : ""}`);
  } else {
    /* A PLACEHOLDER IS NOT A PASS: with the rotor stations falling back to
       10 % and 80 % of the fuselage length the CG test cannot come out false,
       so until the stations are measured it is unresolved, not satisfied. */
    const measured = SR?.rotorStationsAreMeasured === true;
    add("Stability", "CG inside the rotor array (hover trim)", measured && SR?.cgWithinRotorArray === true,
      SR?.cgWithinRotorArray == null ? "hover trim not evaluated"
        : !measured ? `not established: rotor stations are ${SR?.rotorStationBasis ?? "not measured"}, so this test cannot come out false`
        : SR.cgWithinRotorArray ? "CG within the rotor polygon" : "CG outside the rotor polygon: cannot trim in hover");
  }
  add("Stability", "MTOW positive", fin(SR?.MTOW) && SR.MTOW > 0, fin(SR?.MTOW) ? `MTOW ${U.mass(SR.MTOW)} ${U.massU}` : "MTOW not resolved");

  /* ── what VSPAERO is given ── */
  onWing("VSPAERO", "Wing swept less than 45° (this tool's limit)", (w) => [Math.abs(w.sweep) < 45, `leading edge Λ ${w.sweep.toFixed(2)}°`]);
  const lift = file.discs.filter((g) => g.name !== "CruisePusher");
  add("VSPAERO", "Even number of lift rotors (torque balance)", lift.length ? lift.length % 2 === 0 : NA,
    lift.length ? `${lift.length} rotors` : "n/a: no lift rotor");
  const booms = file.bodies.filter((g) => /^(Boom|Arm) \d+$/.test(g.name));
  const D = Math.min(...lift.map((g) => g.diameter)), w = Math.max(...booms.map((g) => Math.max(g.width, g.height)));
  add("VSPAERO", "Booms thinner than 20 % of the rotor diameter (this tool's limit)", booms.length && lift.length ? w / D < 0.2 : NA,
    booms.length && lift.length ? `${m(w)} of ${m(D)}, ${((w / D) * 100).toFixed(1)} %` : "n/a: no lift boom on this layout");
  return out;
}

/** The score: the passes over the checks that apply. */
export function cfdScore(checks) {
  const n = (s) => checks.filter((c) => c.state === s).length, passed = n(PASS), applicable = passed + n(FAIL);
  return { passed, applicable, notApplicable: n(NA), pct: applicable ? Math.round((passed / applicable) * 100) : 0 };
}
