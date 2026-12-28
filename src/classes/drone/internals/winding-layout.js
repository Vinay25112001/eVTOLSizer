/* =====================================================================
   WINDING LAYOUT — which phase each tooth's coil is on (pure: no React)
   =====================================================================
   The drone motors here are three-phase outrunners with one coil round
   each tooth (a concentrated, "tooth-coil", double-layer winding: every
   slot holds one side of each of its two neighbouring coils). No catalogue
   entry publishes which phase each coil is on. This module DERIVES it, by
   the method of

     F. Meier, "Permanent-Magnet Synchronous Machines with Non-Overlapping
     Concentrated Windings for Low-Speed Direct-Drive Applications",
     doctoral thesis, KTH Royal Institute of Technology, Stockholm, 2008:
     section 3.2.3 (eqs. 3.1-3.3), appendix B (B.1 Cros' method, B.2 the
     star of slots after Bianchi), Table 3.3 (printed p. 25).

   THE STAR OF SLOTS (appendix B.2). Neighbouring slots' EMF phasors are
   πp/Qs electrical radians apart, p the number of POLES and Qs of slots.
   Two opposite sectors of π/m (60° for m = 3 phases) take one phase: the
   phasors inside one are that phase's coil sides, those in the opposite
   one its coil sides of negative polarity. Here the sectors are laid as
   Cros' method lays them (B.1: the conductors of a q = 1 distributed
   winding, A C' B A' C B', each 60° wide, from the first slot's phasor),
   so the first tooth's coil is A. For 24 slots and 28 poles this gives
   Meier's own layout, A A' C' C B B' A' A C C' B' B twice round (Figure
   B.1, step d), and his vector S of eq. 3.1.

   THE WINDING FACTOR (eqs. 3.2-3.3). S lists the slots holding phase A's
   coil sides, both layers, minus for A'. E_i = sign(S_i)·exp(jπp/Qs·|S_i|)
   and kw1 = |Σ E_i| / (n_l·Qs/3) with n_l = 2 layers.

   ANALYSIS ONLY. The sizing reads none of this: the published Kv already
   holds whatever winding the maker chose.
   ===================================================================== */

/* The q = 1 distributed winding's conductors, 60° electrical each (Meier Figure B.1, step c). */
export const BELTS = Object.freeze(["A", "C'", "B", "A'", "C", "B'"]);
export const PHASES = Object.freeze(["A", "B", "C"]);
/* The prime the page prints for a coil wound the other way round. */
export const PRIME = "′";
const LAYERS = 2;

export function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }

/* The coil round tooth k (1-based) has one side in slot k and the other in slot k + 1 (slot Qs + 1 is slot 1). */
export function windingLayout(slots, poles) {
  if (!Number.isInteger(slots) || !Number.isInteger(poles) || slots < 3 || poles < 2 || poles % 2)
    return { ok: false, reason: "the slot and pole counts must be whole numbers, the poles even" };
  if (slots % 3) return { ok: false, reason: `${slots} slots do not share among three phases` };
  const stepDeg = (180 * poles) / slots;                    // πp/Qs, in degrees
  const coils = [];
  for (let k = 0; k < slots; k++) {
    /* Rounded to a nanodegree so that a phasor on a sector's edge falls the same way however the product rounds. */
    let deg = Math.round(((k * stepDeg) % 360) * 1e9) / 1e9;
    if (deg >= 360) deg -= 360;
    const belt = BELTS[Math.floor(deg / 60)], phase = belt[0], sign = belt.endsWith("'") ? -1 : 1;
    coils.push(Object.freeze({ tooth: k + 1, phase, sign, label: sign > 0 ? phase : `${phase}${PRIME}`, deg }));
  }
  const count = Object.fromEntries(PHASES.map((ph) => [ph, coils.filter((c) => c.phase === ph).length]));
  if (!PHASES.every((ph) => count[ph] === slots / 3))
    return { ok: false, reason: `${slots} slots and ${poles} poles give no balanced three-phase tooth winding (A ${count.A}, B ${count.B}, C ${count.C} coils)` };

  /* Eq. 3.1: phase A's coil sides, slot by slot, both layers. */
  const sOf = (ph) => coils.filter((c) => c.phase === ph).flatMap((c) => [c.sign * c.tooth, -c.sign * (c.tooth === slots ? 1 : c.tooth + 1)]);
  const phasorSum = (S) => S.reduce(([re, im], s) => {
    const a = (Math.PI * poles / slots) * Math.abs(s);
    return [re + Math.sign(s) * Math.cos(a), im + Math.sign(s) * Math.sin(a)];
  }, [0, 0]);
  const S = sOf("A"), sum = phasorSum(S);
  const kw1 = Math.hypot(sum[0], sum[1]) / (LAYERS * slots / 3);
  const kp = Math.abs(Math.sin((Math.PI * poles) / (2 * slots)));
  const g = gcd(slots, 3 * poles), t = gcd(slots, poles / 2);
  return {
    ok: true, slots, poles, stepDeg,
    q: Object.freeze({ num: slots / g, den: (3 * poles) / g }),
    coils: Object.freeze(coils), S: Object.freeze(S),
    sums: Object.freeze(Object.fromEntries(PHASES.map((ph) => [ph, Object.freeze(phasorSum(sOf(ph)))]))),
    kw1, kp, kd: kw1 / kp,
    /* The winding repeats every Qs / t teeth, t = GCD(Qs, p/2) (B.2: the star has Qs/t spokes). */
    repeats: t, unitTeeth: slots / t,
  };
}

/* The coils' labels of one repeat, joined, and how many times it goes round: "A A′ C′ C B B′ A′ A C C′ B′ B", 2. */
export function layoutText(w) {
  return w?.ok ? { unit: w.coils.slice(0, w.unitTeeth).map((c) => c.label).join(" "), repeats: w.repeats } : null;
}

/* Meier's Table 3.3 (printed p. 25): the fundamental winding factor of double-layer tooth windings, row Qs, column p
   (poles), as printed (some to two decimals or one). Read off a rendered image of the page, rows 6 to 36: a blank
   cell there is a combination the table marks as not appropriate, or one with q ≥ 1. */
export const MEIER_TABLE_3_3 = Object.freeze({
  6: { 4: 0.866, 8: 0.866, 10: 0.5, 14: 0.5, 16: 0.866, 20: 0.866, 22: 0.5, 26: 0.5, 28: 0.866, 32: 0.866, 34: 0.5, 38: 0.5, 40: 0.866 },
  9: { 4: 0.617, 6: 0.866, 8: 0.945, 10: 0.945, 12: 0.866, 14: 0.617, 16: 0.328, 20: 0.328, 22: 0.617, 24: 0.866, 26: 0.945, 28: 0.945, 30: 0.866 },
  12: { 8: 0.866, 10: 0.933, 14: 0.933, 16: 0.866, 32: 0.866, 34: 0.933, 38: 0.933, 40: 0.866 },
  15: { 8: 0.621, 10: 0.866, 14: 0.951, 16: 0.951, 20: 0.866, 22: 0.621, 38: 0.621, 40: 0.866 },
  18: { 10: 0.647, 12: 0.866, 14: 0.902, 16: 0.945, 20: 0.945, 22: 0.902, 24: 0.866, 26: 0.647 },
  21: { 14: 0.866, 16: 0.89, 20: 0.953, 22: 0.953, 26: 0.89, 28: 0.866 },
  24: { 14: 0.76, 16: 0.866, 20: 0.933, 22: 0.95, 26: 0.95, 28: 0.933, 32: 0.866, 34: 0.76 },
  27: { 18: 0.866, 20: 0.877, 22: 0.915, 24: 0.945, 26: 0.954, 28: 0.954, 30: 0.945, 32: 0.915, 34: 0.877, 36: 0.866 },
  30: { 20: 0.866, 22: 0.874, 26: 0.936, 28: 0.951, 32: 0.951, 34: 0.936, 38: 0.874, 40: 0.866 },
  33: { 22: 0.866, 26: 0.903, 28: 0.928, 32: 0.954, 34: 0.954, 38: 0.928, 40: 0.903 },
  36: { 24: 0.866, 26: 0.867, 28: 0.902, 30: 0.933, 32: 0.945, 34: 0.953, 38: 0.953, 40: 0.945 },
});
/* Five cells the method here does not give, all below 0.866 with q = 5/8 or 3/5. Cros' method itself (B.1), with its
   ones spread as evenly as they go, gives this module's values; over every balanced spreading of them, 18 slots and
   10 poles can give 0.647 but 15 slots and 8 poles never give 0.621. The table's figures stand as printed here; this
   module's are its own. No drone motor here has these counts. */
export const TABLE_3_3_NOT_REPRODUCED = Object.freeze(["15/8", "15/22", "15/38", "18/10", "18/26"]);
export const tableKw1 = (slots, poles) => MEIER_TABLE_3_3[slots]?.[poles] ?? null;
