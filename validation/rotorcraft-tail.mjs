/* =====================================================================
   ROTORCRAFT TAIL SIZING — NDARC's rotor-referenced tail volume
   =====================================================================
   Checks the method reproduces the aircraft it was measured from, that it
   is dimensionally what NDARC defines, and that it stays silent for the
   layouts with no published tail.
   ===================================================================== */
import { rotorcraftTailArea, ROTORCRAFT_TAIL_VOLUME, SBS_TAIL_ARM_OVER_R } from "../src/engine/rotorcrafttail.js";
import { sbsTail, sbsBody } from "../src/engine/sbsbody.js";

let fails = 0;
const check = (ok, what, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}   ${detail}`);
  if (!ok) fails++;
};

console.log("ROTORCRAFT TAIL GATE");
console.log("=".repeat(72));
console.log("  NDARC Theory NASA/TP-20220000355 sec. 14-1:  V = S l / (R A)");
console.log("");

/* 1. The formula is the definition it claims (round-trip, see INDEPENDENCE-AUDIT). */
const R = 4.541;                                   // NASA SbS-E, 14.9 ft
const arm = SBS_TAIL_ARM_OVER_R * R;
const t = rotorcraftTailArea("sideBySide", R, arm);
const A = Math.PI * R * R;
const Vback = (t.Sh * arm) / (R * A);
check(Math.abs(Vback - ROTORCRAFT_TAIL_VOLUME.sideBySide.Vh) < 1e-9,
  "inverting the formula returns the V it was built from",
  `V ${Vback.toFixed(4)} — S = V R A / l and V = S l / R A are the same statement`);
/* 2. THE AREA AT NASA'S SIZED ROTOR IS NASA'S DRAWN TAIL. NASA's OpenVSP
      model of the aircraft (sbs.vsp3, "Tail_1_156.tails12", read from the
      file): an inboard section 1 ft span of area 1.384 ft^2 a side and a
      3.5 ft panel, chord 1.767 ft, at 30 deg anhedral. Its horizontal
      projection is 2 (1.384 + 3.5 cos 30 x 1.767) = 13.48 ft^2. The failure
      this catches is the one N-225 was: referencing V to the drawn rotor
      (R 10.8 ft) gives 7.6 ft^2 (-44 %), and Fig. 4's old V = 0.0586 gives
      34 ft^2 (+150 %); a 25 % band holds both out with room. */
const vspSh = 2 * (1.384 + 3.5 * Math.cos(30 * Math.PI / 180) * 1.767) / 10.7639;
check(Math.abs(t.Sh - vspSh) / vspSh < 0.25,
  "the area at NASA's sized rotor matches NASA's OpenVSP tail",
  `${(t.Sh * 10.7639).toFixed(1)} ft2 against ${(vspSh * 10.7639).toFixed(2)} ft2 projected — `
  + `${(100 * (t.Sh - vspSh) / vspSh).toFixed(1)} %, NASA's deck V 0.025 at R 14.9 ft`);

/* 2b. And the arm is NASA's: the OpenVSP tail stands 17.78 ft behind the
       hubs, 1.193 R at the sized radius. The old 1.864 R gives 27.8 ft. */
const vspArmM = 17.78 * 0.3048;
check(Math.abs(arm - vspArmM) / vspArmM < 0.10,
  "the tail arm is where NASA's model puts the tail",
  `${(arm / 0.3048).toFixed(2)} ft against 17.78 ft (${(arm / R).toFixed(3)} R vs ${(vspArmM / R).toFixed(3)} R)`);

/* 2c. N-225: AIAA 2018-3847 Fig. 4 renders that same model with its rotors
       drawn R = 10.8 ft (hub separation 636 px / 750 px = 0.85 D, the
       model's 18.36 / 21.6 ft). Its pixels gave V = 0.0586 against the
       DRAWN rotor; V goes as R^-3, so against the sized one they give
       0.0586 (10.8/14.9)^3. That lands on NASA's deck input. Not
       re-referenced it is +134 %, so a 20 % band separates the two. */
const vFig = (13860 * 699) / (375 * Math.PI * 375 ** 2);
const vFigSized = vFig * Math.pow(10.8 / 14.9, 3);
check(Math.abs(vFigSized - ROTORCRAFT_TAIL_VOLUME.sideBySide.Vh) / ROTORCRAFT_TAIL_VOLUME.sideBySide.Vh < 0.20,
  "Fig. 4's pixels, referenced to the sized rotor, give NASA's deck volume",
  `V ${vFig.toFixed(4)} on the drawn rotor -> ${vFigSized.toFixed(4)} on the sized one, deck 0.025`);

/* 3. Aspect ratio of that surface is a real stabiliser's, not a sliver. */
const st = sbsTail(R, arm);
check(st.stab.AR > 2 && st.stab.AR < 6,
  "the stabiliser has a stabiliser's aspect ratio",
  `AR ${st.stab.AR.toFixed(2)} (NASA's deck 3.4): span ${st.stab.span.toFixed(2)} m, chord ${st.stab.chord.toFixed(3)} m`);

/* 4. A SHORTER arm demands MORE area, exactly as S = V R A / l requires.
      This is the property that makes the short-body case unshippable rather
      than merely inaccurate, and it should be visible in the model. */
const half = rotorcraftTailArea("sideBySide", R, arm / 2);
check(Math.abs(half.Sh / t.Sh - 2) < 1e-9,
  "halving the tail arm doubles the required area",
  `${t.Sh.toFixed(2)} -> ${half.Sh.toFixed(2)} m2 — inverse in l, so a stub boom `
  + `asks for an absurd surface instead of quietly under-sizing one`);

/* 5. Scale invariance: V is dimensionless, so the method must not care what
      units or what size aircraft it is handed. */
const big = rotorcraftTailArea("sideBySide", 2 * R, 2 * arm);
check(Math.abs(big.Sh / t.Sh - 4) < 1e-9,
  "area scales as R^2 when the aircraft is scaled",
  `doubling R and the arm gives x${(big.Sh / t.Sh).toFixed(2)} area — S ~ R A / l ~ R^2`);

/* 6. Layouts with no published tail get none. */
check(rotorcraftTailArea("multicopter", R, arm) === null,
  "a multicopter is given no tail",
  "NASA's quadrotor three-view (AIAA 2018-3847 Fig. 1) shows none, so the "
  + "model offers none rather than inventing one");

/* 7. The body carries the tail: on NASA's harness body (cabin body 7.654 m,
      fuselage 1.65 m) the stabiliser sits behind the boom root and inside
      the body's end. */
const bd = sbsBody(R, 7.654, 1.65);
check(bd.xTail > bd.boomRootX && bd.xTail + 0.75 * bd.tail.stab.chord < bd.L,
  "the tail arm fits on the body it hangs off",
  `boom root ${bd.boomRootX.toFixed(2)} m < tail ${bd.xTail.toFixed(2)} m < end ${bd.L.toFixed(2)} m`);

console.log("");
if (fails) { console.log(`ROTORCRAFT TAIL GATE FAILED: ${fails}`); process.exit(1); }
console.log("ROTORCRAFT TAIL GATE PASSED");
