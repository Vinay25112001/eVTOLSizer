/* =====================================================================
   DRONE MOTOR INTERNALS — the plan (pure: no React, no DOM)
   =====================================================================
   The sized drone's motor as the Build tab draws it below the power
   path: the motor cut open across and along, drawn to the sizes its maker
   publishes, and where the electrical power it takes goes inside it, at
   the sized hover and at the thrust ceiling. Every number, sentence and
   shape the panel shows is made here.

   WHERE EACH FIGURE COMES FROM, by its basis tag:
     sized     the sizer's result (sizing.js), read through the power path's
               droneSized()
     source    a published value: the motor's catalogue entry, AN885, NBS
               Handbook 100
     derived   worked out here from those two, the formula beside it
     assumed   a choice this view makes where nothing is published
     drawn     sized by nothing: the shapes this view adds

   THE DRAWING. The catalogue gives, for each motor the sizer can model,
   the stator's diameter and stack height, its slot count and its magnet
   count ("24S28P": 24 slots, 28 magnet poles), the shaft, and for two of
   the three the motor's outside diameter and length (in its notes, quoted
   word for word below). Microchip AN885 (Brushless DC (BLDC) Motor
   Fundamentals, DS00885A, 2003) describes the parts: a stator of stacked
   steel laminations with the windings in its slots, and a rotor of
   permanent magnets with alternate north and south poles. These motors
   carry the magnets inside a bell that turns outside the stator. What no
   catalogue entry here publishes is drawn and says so: the air gap, the
   magnets' thickness, the bell's wall, the teeth's shape, the copper on
   each tooth, the bearings. WHICH PHASE EACH COIL BELONGS TO is not
   published either: winding-layout.js derives it by Meier's star of slots
   (KTH thesis, 2008, appendix B), and the drawing colours each coil by its
   phase, labelled "derived", with the fundamental winding factor kw1 that
   layout gives beside Meier's Table 3.3.

   THE POWER INSIDE. The operating points are the power path's own
   (rotorPoint: the sizer's hover point, and the ceiling worked through the
   sizer's motor model), so the two views can never disagree. The split is
   motor.js's: P_elec = M·ω + I²R + I0·EMF + its closure residual. The
   copper term heats the windings; the no-load term heats the iron, the
   bearings and the air, which no vendor here separates.

   THE WINDING TEMPERATURE. The sizer uses the printed resistance as a cold
   winding (motor.js, assumesColdWinding). The reader may set the winding
   to 60 or 100 °C; the resistance then follows standard annealed copper's
   temperature coefficient, 0.003 93 per °C at 20 °C (NBS Handbook 100,
   pp. 3-4), and the SAME motor model is run with it: the current at the
   same torque is unchanged, the copper loss and the terminal voltage rise.
   No vendor states the temperature its resistance was measured at; this
   view ASSUMES 20 °C. At the thrust ceiling the duty is already 1, so a
   hot winding needs more than the pack gives: the ceiling would fall. The
   view says so and does not re-solve it.

   ANALYSIS ONLY. Nothing in the sizing reads this.
   ===================================================================== */
import { motorConstants, motorPoint, constantsSelfConsistency } from "../motor.js";
import { rotorPoint, droneSized, polesOf, COPPER, fixed, tempLabel } from "./power-path-plan.js";
import { convertDisplay, convertText, annotateText } from "../../../lib/units.js";
import { windingLayout, layoutText, tableKw1, TABLE_3_3_NOT_REPRODUCED } from "./winding-layout.js";

export const MOTOR_TITLE = "Inside the motor — the sized motor drawn from its datasheet, and where its power goes";
export const MOTOR_CAVEAT = "Analysis only. The motor is drawn to the sizes its maker publishes; what no maker publishes "
  + "(the magnets' size, the air gap, the bearings) is only drawn, and which phase each coil is on is derived; each says so. The sizer takes "
  + "the winding cold: the temperature switch shows what the printed resistance would become, and changes no sized figure.";

/* Outside sizes and parts the catalogue publishes only in an entry's notes. Each quote is the catalogue's own words
   (the gate holds every quote to its entry's notes, word for word). */
export const PUBLISHED_OUTSIDE = Object.freeze({
  "KDE4014XF-380": Object.freeze({ quote: "Motor diameter Phi46.5 mm, length 32 mm", diameterMm: 46.5, lengthMm: 32,
    bearings: "Bearings triple 685ZZ/625ZZ", wire: "15 AWG wire", thermal: "thermal class 200 degC", thermalC: 200 }),
  "KDE4213XF-360": Object.freeze({ quote: "Motor diameter Phi48.2 mm, length 34 mm", diameterMm: 48.2, lengthMm: 34 }),
});

/* The drawing's own choices, where nothing is published. Ratios are of the published stator. */
export const DRAWN = Object.freeze({
  gapMm: 0.6,              // the air gap between the teeth and the magnets
  bellIfUnpublished: 1.15, // the bell's outside diameter ÷ the stator's, when the maker publishes none
  magnetShare: 0.55,       // the magnets' share of the room between the gap and the bell's outside
  slotDepth: 0.32,         // the slots' depth ÷ the stator's radius
  toothWidth: 0.55,        // a tooth's stem ÷ the tooth pitch at the slot bottom
  tipShare: 0.84,          // a tooth's tip ÷ the tooth pitch at the gap
  tipDepth: 0.06,          // a tooth tip's depth ÷ the stator's radius
  hubShare: 0.42,          // the stator hub's radius ÷ the stator's
  lengthIfUnpublished: 2.4, // the motor's length ÷ the stack height, when the maker publishes none
  revSeconds: 12,          // one turn of the drawn rotor takes this long on the screen
});

/* One winding's resistance from the terminals' (motor.js: phase to phase is 2/3 of a winding on a delta motor, 2 on a wye one). */
export const WINDING_FROM_TERMINALS = Object.freeze({ delta: 1.5, wye: 0.5 });
export const windingOhmAt = (ohm20, tempC) => ohm20 * (1 + COPPER.alpha20 * (tempC - 20));

export const MOTOR_CHOICES = Object.freeze({
  point: Object.freeze([["hover", "Hover (sized)"], ["ceiling", "Thrust ceiling"]]),
  tempC: Object.freeze([20, 60, 100]),
});
export const MOTOR_DEFAULTS = Object.freeze({ point: "hover", tempC: 20 });
export const PAST_PACK_TOL = 1e-9;

function shown(v, dp, unit, system) {
  if (v == null || !Number.isFinite(v)) return "—";
  const c = convertDisplay(fixed(v, dp), unit, system);
  return `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
}
const pct = (x) => `${fixed(100 * x, 1)} %`;

/* The motor drawn, in millimetres and degrees. Null when the catalogue lacks what the drawing needs. */
export function motorDrawing(motor) {
  const pl = polesOf(motor), Ds = motor?.stator_diameter_mm, hs = motor?.stator_height_mm, ds = motor?.shaft_diameter_mm;
  if (!pl || !(Ds > 0) || !(hs > 0) || !(ds > 0)) return null;
  const out = PUBLISHED_OUTSIDE[motor.model] ?? null;
  const rs = Ds / 2, rGap = rs + DRAWN.gapMm;
  const rBell = out ? out.diameterMm / 2 : rs * DRAWN.bellIfUnpublished;
  const rMag = rGap + DRAWN.magnetShare * (rBell - rGap);
  const rRoot = rs * (1 - DRAWN.slotDepth), rTip = rs * (1 - DRAWN.tipDepth), rHub = rs * DRAWN.hubShare;
  const pitch = 360 / pl.slots;
  const stemMm = DRAWN.toothWidth * (2 * Math.PI * rRoot / pl.slots);
  const wl = windingLayout(pl.slots, pl.poles);
  return {
    slots: pl.slots, poles: pl.poles, pairs: pl.pairs,
    rs, rGap, rMag, rBell, rRoot, rTip, rHub, rShaft: ds / 2, stackMm: hs,
    lengthMm: out ? out.lengthMm : hs * DRAWN.lengthIfUnpublished,
    pitchDeg: pitch, tipDeg: DRAWN.tipShare * pitch, stemMm,
    winding: wl,
    /* Tooth i carries the coil the star of slots puts on it (null when no balanced winding exists). */
    teeth: Object.freeze(Array.from({ length: pl.slots }, (_, i) => Object.freeze({ i, deg: i * pitch,
      phase: wl.ok ? wl.coils[i].phase : null, sign: wl.ok ? wl.coils[i].sign : 0, label: wl.ok ? wl.coils[i].label : null }))),
    /* AN885: alternate north and south poles. */
    magnets: Object.freeze(Array.from({ length: pl.poles }, (_, i) => Object.freeze({ i, deg: (i * 360) / pl.poles, pole: i % 2 ? "S" : "N" }))),
    outsidePublished: !!out,
    basis: Object.freeze({ stator: "source", teeth: "source", magnets: "source", shaft: "source", bell: out ? "source" : "drawn",
      length: out ? "source" : "drawn", gap: "drawn", coils: "drawn", phases: wl.ok ? "derived" : "drawn", bearings: "drawn" }),
  };
}

export function motorInternalsPlan(design, settings = {}, system = "SI") {
  const st = { ...MOTOR_DEFAULTS, ...settings };
  const status = droneSized(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The motor is drawn for a converged design. Close the sizing (Review & fly shows why it has not) and the motor appears here." };
  const motor = droneSized(design, "selection", "motor");
  const g = motorDrawing(motor);
  if (!g) return { ready: false, kind: "undrawable", text: `${motor?.model ?? "This motor"}: its catalogue entry lacks the stator size, the slot and magnet counts or the shaft, so it is not drawn.` };

  const f = (v, dp, unit) => shown(v, dp, unit, system), T = (s) => convertText(s, system);
  const ceiling = st.point === "ceiling";
  const p = rotorPoint(design, st.point), m0 = p.m, V = p.V;
  const mc = motorConstants(motor), self = constantsSelfConsistency(mc);
  const out = PUBLISHED_OUTSIDE[motor.model] ?? null;

  /* The same motor model with the winding at the reader's temperature (20 °C gives the sizer's own point back). */
  const rT = windingOhmAt(mc.rmOhm, st.tempC);
  const m = motorPoint({ ...mc, rmOhm: rT }, { torqueNm: m0.torqueNm, rpm: m0.rpm });
  const duty = m.voltageV / V; /* esc.js escPoint's duty: the motor's terminal voltage ÷ the pack's under load */
  /* Past the pack: the cold ceiling sits at duty 1 to the last bit (0.999 999 999 999 999 8 on the default), so a
     rounding step must not turn it into a speed the pack cannot give. */
  const pastPack = duty > 1 + PAST_PACK_TOL;
  const topo = mc.windingTopology, perWinding = WINDING_FROM_TERMINALS[topo] ?? null;
  const fe = (p.rpm / 60) * g.pairs, revS = p.rpm / 60;

  const heat = [
    { key: "shaft", label: "To the propeller, M·ω", W: m.mechPowerW },
    { key: "copper", label: `Heats the windings, I²R`, W: m.copperLossW },
    { key: "noload", label: "Heats the iron, the bearings and the air, I0 × EMF", W: m.noLoadLossW },
    { key: "closure", label: "Model closure (Kt and Kv are published apart)", W: m.closureW },
  ].map((x) => ({ ...x, text: f(x.W, 2, "W"), share: Math.max(0, x.W) / m.elecPowerW, shareText: pct(x.W / m.elecPowerW) }));

  const facts = [];
  /* quote: a maker's words, shown after `how` as printed with the page's units in brackets (units.js annotateText, the
     user's rule of 2026-12-02), and never passed through the text conversion. */
  const fact = (key, label, value, how, basis, quote = null) => facts.push({ key, label, value, how, basis, quote });
  const signed = (x, dp) => `${x < 0 ? "−" : "+"}${fixed(Math.abs(x), dp)}`;
  /* Kt and Km in the page's torque unit: N·m/A and N·m/√W, or lbf·ft/A and lbf·ft/√W. */
  const kt = (v) => `${f(v, 4, "N·m")}/A`, km = (v) => `${f(v, 4, "N·m")}/√W`;
  /* NBS Handbook 100's copper coefficient, per the page's degree. */
  const alphaText = system === "IMP" ? `${fixed(COPPER.alpha20 / 1.8, 6)} per °F (${fixed(COPPER.alpha20, 5)} per °C)` : `${fixed(COPPER.alpha20, 5)} per °C`;
  fact("motor", "Motor", `${motor.model} · ${motor.pole_configuration} · ${topo ?? "winding not stated"}`, "the sizer's motor, as its catalogue entry prints it", "sized");
  fact("stator", "Stator", `${f(g.rs * 2, 1, "mm")} across × ${f(g.stackMm, 1, "mm")} stack · ${g.slots} slots`,
    "stacked steel laminations with the windings in its slots (AN885); its size and slot count from the catalogue", "source");
  fact("rotor", "Rotor", `${g.poles} magnets = ${g.pairs} pole pairs`, "alternate north and south poles (AN885), inside a bell that turns outside the stator; the count from the catalogue", "source");
  fact("outside", "Outside", out ? `${f(out.diameterMm, 1, "mm")} across × ${f(out.lengthMm, 1, "mm")} long` : "not published",
    out ? "the catalogue's notes:" : `drawn ${fixed(DRAWN.bellIfUnpublished, 2)} × the stator across and ${fixed(DRAWN.lengthIfUnpublished, 1)} × the stack long`, out ? "source" : "drawn", out?.quote ?? null);
  fact("shaft", "Shaft", f(g.rShaft * 2, 1, "mm"), motor.shaft_diameter_note ? "the catalogue:" : "the catalogue", "source", motor.shaft_diameter_note ?? null);
  fact("cycles", "Electrical cycles per turn", `${g.pairs} cycles · ${6 * g.pairs} steps`, `one turn is as many electrical cycles as the rotor has pole pairs, six steps each (AN885 p. 8)`, "derived");
  fact("fe", "Electrical frequency", `${fixed(fe, 0)} Hz`, `${fixed(p.rpm, 0)} rpm ÷ 60 × ${g.pairs} pole pairs`, "derived");
  fact("kv", "Kv", `${fixed(mc.kv, 0)} rpm/V · ${f(1000 / mc.kv, 3, "V")} of EMF per 1,000 rpm`, "the catalogue; the back-EMF is the speed ÷ Kv (motor.js)", "source");
  if (self.ktDeltaPct !== undefined)
    fact("kt", "Kt", kt(mc.ktNmPerA), `${mc.ktSource === "published" ? "printed in the catalogue" : "from Kv"}; from Kv alone, 60 ÷ (2π Kv) in SI units, it is ${kt(self.ktFromKv)}; the printed Kt is ${signed(self.ktDeltaPct, 2)} % from it`, mc.ktSource === "published" ? "source" : "derived");
  if (self.rDeltaPct !== undefined)
    fact("km", "Km", km(mc.kmNmPerSqrtW), `(Kt ÷ Km)² = ${fixed(self.rFromKm * 1000, 1)} mΩ; the printed ${fixed(mc.rmOhm * 1000, 1)} mΩ is ${signed(self.rDeltaPct, 2)} % from it`, "source");
  fact("rpp", "Resistance, terminal to terminal", `${fixed(mc.rmOhm * 1000, 1)} mΩ`, mc.resistanceLabelOnSource ? "the catalogue:" : "the catalogue", "source", mc.resistanceLabelOnSource ?? null);
  fact("rw", "One winding", perWinding != null ? `${fixed(mc.rmOhm * perWinding * 1000, 1)} mΩ` : "—",
    perWinding != null ? `${topo}: terminal to terminal is ${topo === "delta" ? "one winding beside the other two in series, 2/3 of a winding" : "two windings in series"} (motor.js), so one winding is ${fixed(perWinding, 1)} × it` : "the winding is not stated", perWinding != null ? "derived" : "source");
  fact("rT", `Resistance at ${tempLabel(st.tempC, system)}`, `${fixed(rT * 1000, 1)} mΩ`,
    `× (1 + α (t − ${tempLabel(20, system)})), α = ${alphaText} for standard annealed copper (NBS Handbook 100, pp. 3-4); the printed value taken at ${tempLabel(20, system)} (assumed: no vendor states it)`, st.tempC === 20 ? "source" : "derived");
  fact("i0", "No-load current", `${fixed(mc.i0A, 2)} A at ${fixed(mc.i0RefV, 0)} V`, "the catalogue; used at every voltage, as the sizer does (motor.js)", "source");
  fact("bearings", "Bearings", out?.bearings ? out.bearings.replace(/^Bearings /, "") : "not published", out?.bearings ? "the catalogue's notes:" : "drawn as two ball bearings", out?.bearings ? "source" : "drawn", out?.bearings ?? null);
  fact("wire", "Winding wire", out?.wire ? out.wire.replace(/ wire$/, "") : "not published", out?.wire ? "the catalogue's notes:" : g.winding.ok ? "drawn on each tooth, in its phase's colour across and in copper along the axis" : "drawn as copper on each tooth", out?.wire ? "source" : "drawn", out?.wire ?? null);
  fact("thermal", "Thermal class", out?.thermalC != null ? tempLabel(out.thermalC, system) : "not published", out?.thermal ? "the catalogue's notes:" : "the vendor publishes none", "source", out?.thermal ?? null);
  const wl = g.winding, lt = layoutText(wl), printed = wl.ok ? tableKw1(g.slots, g.poles) : null;
  const base = wl.ok && wl.repeats > 1 ? tableKw1(g.slots / wl.repeats, g.poles / wl.repeats) : null;
  if (wl.ok) {
    fact("layout", "Which coil is on which phase", `${lt.unit}${lt.repeats > 1 ? `, ×${lt.repeats}` : ""}`,
      `tooth by tooth from the first; ′ is a coil wound the other way. No catalogue entry gives it: it is derived by the star of slots `
      + `(Meier 2008, appendix B.2), the teeth's EMF phasors ${fixed(wl.stepDeg % 360, 0)}° electrical apart, each phase taking two opposite 60° sectors`
      + (g.slots === 24 && g.poles === 28 ? "; for 24 slots and 28 poles it is Meier's own layout (Figure B.1, eq. 3.1)" : ""), "derived");
    const q = `${wl.q.num}/${wl.q.den}`;
    fact("kw1", "Fundamental winding factor kw1", fixed(wl.kw1, 3),
      `the share of the coils' EMF that adds up in a phase: |Σ ±e^(jπp/Qs·|S|)| over phase A's ${2 * g.slots / 3} coil sides ÷ ${2 * g.slots / 3} `
      + `(Meier 2008, eqs. 3.1-3.3); q = ${q} slots per pole per phase; `
      + (printed != null ? `Meier's Table 3.3 prints ${fixed(printed, 3)} for ${g.slots} slots and ${g.poles} poles`
          + (TABLE_3_3_NOT_REPRODUCED.includes(`${g.slots}/${g.poles}`)
            ? "; this layout, Cros' method with its coils spread evenly, does not reproduce that figure" : "")
        : base != null ? `Meier's Table 3.3 has no cell for ${g.slots} slots and ${g.poles} poles; this winding is the one for `
          + `${g.slots / wl.repeats} slots and ${g.poles / wl.repeats} poles ${wl.repeats} times round, for which it prints ${fixed(base, 3)}`
        : `Meier's Table 3.3, as read here, has no cell for ${g.slots} slots and ${g.poles} poles`), "derived");
  } else {
    fact("layout", "Which coil is on which phase", "not derived", `${wl.reason}, so the coils are drawn alike`, "drawn");
  }

  const rows = [
    { key: "torque", label: "Torque at the shaft", value: f(m.torqueNm, 3, "N·m"), how: `shaft power ${f(p.shaftW, 1, "W")} ÷ ω`, basis: p.basis },
    { key: "current", label: "Current", value: `${fixed(m.currentA, 2)} A`, how: `torque ÷ Kt + I0 (motor.js), Kt ${kt(mc.ktNmPerA)}, I0 ${fixed(mc.i0A, 2)} A; the same at any winding temperature`, basis: p.basis },
    { key: "emf", label: "Back-EMF", value: `${fixed(m.backEmfV, 2)} V`, how: `${fixed(p.rpm, 0)} rpm ÷ Kv ${fixed(mc.kv, 0)}`, basis: p.basis },
    { key: "terminal", label: "Terminal voltage", value: `${fixed(m.voltageV, 2)} V`, how: `EMF + I × ${fixed(rT * 1000, 1)} mΩ`, basis: st.tempC === 20 ? p.basis : "derived" },
    { key: "duty", label: "Duty it needs of the pack", value: fixed(duty, 3),
      how: `${fixed(m.voltageV, 2)} V ÷ the pack's ${fixed(V, 2)} V under load, as the sizer found it (esc.js)${st.tempC === 20 ? "" : "; the sizer's pack is the cold winding's, and a hot winding draws more, so the pack sags a little further than this"}`, basis: st.tempC === 20 ? p.basis : "derived" },
    { key: "elec", label: "Electrical power in", value: f(m.elecPowerW, 1, "W"), how: "terminal voltage × current", basis: st.tempC === 20 ? p.basis : "derived" },
    { key: "eta", label: "Motor efficiency", value: pct(m.etaMotor), how: "shaft power ÷ electrical power", basis: st.tempC === 20 ? p.basis : "derived" },
  ];

  const where = ceiling ? "at the thrust ceiling" : "in hover";
  const headline = `${where[0].toUpperCase()}${where.slice(1)} each ${motor.model} takes ${f(m.elecPowerW, 1, "W")} and gives ${f(m.mechPowerW, 1, "W")} to its propeller: `
    + `${f(m.copperLossW, 1, "W")} heats its windings and ${f(m.noLoadLossW, 1, "W")} its iron and bearings`
    + (st.tempC === 20 ? "." : `, with the windings at ${tempLabel(st.tempC, system)}.`);
  const notesRaw = [
    ...(st.tempC === 20 ? [`The winding is at ${tempLabel(20, system)}, the sizer's cold winding: every figure above is the sizer's own${ceiling ? " ceiling point" : " hover point"}.`]
      : [`At ${tempLabel(st.tempC, system)} the winding's resistance is ${pct(rT / mc.rmOhm - 1)} higher: the copper loss rises from ${f(m0.copperLossW, 2, "W")} to ${f(m.copperLossW, 2, "W")} and the efficiency falls from ${pct(m0.etaMotor)} to ${pct(m.etaMotor)}. The sizer does not see it.`]),
    ...(pastPack ? [`A ${tempLabel(st.tempC, system)} winding needs ${fixed(m.voltageV, 2)} V here and the pack gives ${fixed(V, 2)} V: an ESC steps down, never up, so this speed could not be reached and the ceiling would fall. This view does not re-solve the ceiling.`] : []),
    "The no-load loss is the sizer's I0 term: it holds the iron's loss, the bearings' friction and the air's drag together, because no vendor here separates them.",
    `The rotor turns once every ${DRAWN.revSeconds} s on the screen; the real motor turns ${fixed(revS, 1)} times a second${ceiling ? " at the ceiling" : " in hover"}.`,
    ...(wl.ok ? [`The coils' phases are derived, not published: the double-layer tooth winding Meier's star of slots gives `
      + `for ${g.slots} slots and ${g.poles} poles. A maker may wind it otherwise, single-layer or in another order; `
      + `the sizing reads none of it, because the published Kv already holds the winding the maker chose.`] : []),
    "Nothing here changes the sizing: it reads the sized design and draws it.",
  ];
  const conv = (x) => ({ ...x, label: T(x.label), value: T(x.value),
    ...(x.how != null ? { how: T(x.how) + (x.quote ? ` "${annotateText(x.quote, system)}"` : "") } : {}) });
  return {
    ready: true, system, settings: st, title: MOTOR_TITLE, caveat: MOTOR_CAVEAT, headline: T(headline), ceiling,
    tempChoices: MOTOR_CHOICES.tempC.map((t) => [t, tempLabel(t, system)]),
    motor: { label: motor.model, configuration: motor.pole_configuration, topology: topo },
    drawing: g, winding: wl.ok ? { unit: g.teeth.slice(0, wl.unitTeeth).map((t) => ({ tooth: t.i + 1, phase: t.phase, sign: t.sign, label: t.label })),
      repeats: wl.repeats, kw1: fixed(wl.kw1, 3) } : null,
    dims: { stator: f(g.rs * 2, 1, "mm"), stack: f(g.stackMm, 1, "mm"), bell: f(g.rBell * 2, 1, "mm"), length: f(g.lengthMm, 1, "mm"), shaft: f(g.rShaft * 2, 1, "mm") },
    spin: { seconds: DRAWN.revSeconds, realRevS: revS, text: `slowed: really ${fixed(revS, 1)} turns a second` },
    point: { rpm: `${fixed(p.rpm, 0)} rpm`, basis: p.basis },
    heat, rows: rows.map(conv), facts: facts.map(conv), notes: notesRaw.map(T),
    hot: { tempC: st.tempC, rOhm: rT, duty, pastPack, m, m0 },
  };
}
