/* =====================================================================
   THE PLACED ARRANGEMENT — one wing station for the whole aircraft
   =====================================================================
   generalArrangement() describes the aeroplane before anything has been
   balanced, so it has to put the wing somewhere, and it puts it at a
   fraction of fuselage length (0.38 L, 0.26 L on the trainer). That is a
   drawing convention, and it says so. balance.js then PLACES the wing:
   Scholz (10.24) puts the leading edge of the MAC where the operating
   empty CG lands on its target fraction of the MAC, and the root leading
   edge follows from the MAC's own station (balance.js, xWingRootLE).

   Before this module, every consumer read whichever of the two it
   happened to import. The general arrangement drew the wing at the
   convention and the MAC bar, CG envelope and main gear at the placed
   station, so on the transport the drawn wing and its own MAC were
   2.766 m apart, and on the trainer the MAC bar sat entirely aft of the
   drawn trailing edge (audit F-G01). The Balance tab, the fuselage loads
   and the loading diagram used the placed station; the drawing, the
   Build · Fly plan and the fuselage's heavy frames used the convention.

   placedArrangement() is the arrangement every drawing and every station
   reads. It is generalArrangement() with the wing moved to the placed
   station and the parts that hang off the wing moved with it. Nothing
   else changes: span, area, chords, sweep, tails and body are the same
   objects.

   Why not place the wing inside generalArrangement() itself: balanceOf()
   reads generalArrangement() (fuselage length, the wing planform, the
   cabin from the pressure shell, the pod spanwise stations), so the
   placement would call itself. None of those inputs depends on the wing's
   fore-and-aft station, which is what makes the two-stage form exact
   rather than an iteration: placing the wing does not move anything the
   placement was computed from. The gate checks that.

   THE PLANFORM. The placed root leading edge is the leading edge of the
   REFERENCE trapezoid at the centreline, the one macOf() and every
   aerodynamic and mass formula are written on. So the planform is built
   from the centreline: leading edge at |y| is xRootLE + |y|·tan Λ_LE and
   the chord there is c_r + (c_t − c_r)·|y|/(b/2). The drawing shows the
   part outboard of the body side, which is where the planform is cut, not
   where it starts. Built that way, the MAC's leading edge lies ON the
   drawn leading edge at y_MAC, to rounding. Built from the body side, it
   did not: the drawing put the centreline chord at the body side, which
   is a different trapezoid.
   ===================================================================== */
import { generalArrangement, leSweepRad, val } from "./geometry.js";
import { balanceOf, BALANCE_DEFAULTS } from "./balance.js";
import { fuselageStructure } from "./fuselage-structure.js";

/* Leading edge of the reference trapezoid at spanwise station |y|. */
export function wingLeadingEdgeAt(wing, xRootLE, y) {
  const ar = wing.span ** 2 / Math.max(wing.area, 1e-9);
  return xRootLE + Math.abs(y) * Math.tan(leSweepRad(wing.sweepDeg, ar, wing.taper));
}

/* Chord of the reference trapezoid at spanwise station |y|. */
export function wingChordAt(wing, y) {
  return wing.root + (wing.tip - wing.root) * (Math.abs(y) / Math.max(wing.span / 2, 1e-9));
}

export function placedArrangement(result, opts = {}) {
  const ga = generalArrangement(result);
  if (!ga) return ga;
  const bal = balanceOf(result, opts);
  const conventionX = val(ga.wing.rootLE);
  if (!bal || !Number.isFinite(bal.xWingRootLE)) {
    return { ...ga, wingPlacement: {
      placed: false, conventionX,
      why: "the balance model could not place the wing (no itemised mass breakdown for this result), so the "
         + "wing is drawn at the arrangement's convention and says so",
    } };
  }
  const x = bal.xWingRootLE;
  const target = opts.targetCgPctMac ?? BALANCE_DEFAULTS.targetCgPctMac;
  const cite = `placed by the balance model, Scholz (10.24): operating empty CG at ${(100 * target).toFixed(0)} % MAC`;
  const rootLE = { value: x, sized: true, cite };

  /* Base pod stations were hung off the convention's leading edge with the
     QUARTER-CHORD sweep; the drawing's leading edge is swept at Λ_LE. Each
     pod keeps its convention lead and moves to the placed leading edge at
     its own span station. Its propeller (a wing-pod disc at the pod's x)
     moves with it. */
  const baseSweepTan = Math.tan((ga.wing.sweepDeg * Math.PI) / 180);
  const moved = new Map();
  const nacelles = ga.nacelles.map((n) => {
    if (n.eta == null) return n;
    /* The pod's lead ahead of the leading edge, as a fraction of nacelle
       length: generalArrangement()'s drawing convention, read back from it
       rather than restated so the two cannot drift. */
    const lead = (conventionX + Math.abs(n.y) * baseSweepTan - n.x) / n.l;
    const nx = wingLeadingEdgeAt(ga.wing, x, n.y) - lead * n.l;
    const out = { ...n, x: nx };
    moved.set(n, out);
    return out;
  });
  const props = ga.props.map((p) => {
    for (const [from, to] of moved) {
      if (p.x === from.x && p.y === from.y && p.z === from.z) return { ...p, x: to.x };
    }
    return p;
  });

  return {
    ...ga,
    wing: { ...ga.wing, rootLE },
    nacelles, props,
    wingPlacement: { placed: true, x, conventionX, deltaM: x - conventionX, xLemac: bal.xLemac,
                     mac: bal.mac, yMac: bal.yMac, why: cite },
  };
}

/* The fuselage structure with its wing attachment frames at the placed
   wing. fuselageStructure() cannot ask for the placement itself, because
   balanceOf() asks fuselageStructure() for the cabin; this passes it in. */
export function placedFuselageStructure(result, opts = {}) {
  const bal = balanceOf(result, opts);
  return fuselageStructure(result, { ...opts, xWingRootLE: bal?.xWingRootLE });
}
