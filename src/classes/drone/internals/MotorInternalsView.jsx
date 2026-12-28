/* =====================================================================
   DRONE MOTOR INTERNALS — the panel (drone Build tab, below the power path)
   =====================================================================
   The sized motor cut open: across, its stator's teeth with their coils,
   coloured by the phase the star of slots puts each on (derived: no maker
   publishes it), and the bell of magnets turning outside them; along, the stack,
   the magnets beside it, the bell, the shaft and its bearings. Each part
   says whether it is drawn to a published size or only drawn. Below it,
   where the motor's electrical power goes at the sized hover or the
   thrust ceiling, with the winding at the temperature the reader picks.
   Every number, sentence and size comes from motor-internals-plan.js;
   nothing here works a figure out, and the panel reads no sizing field.

   Analysis only: the sizing does not change.
   ===================================================================== */
import { useEffect, useMemo, useState } from "react";
import { SC, PHC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { motorInternalsPlan, MOTOR_TITLE, MOTOR_CHOICES, MOTOR_DEFAULTS } from "./motor-internals-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const COPPER_FILL = "#c8783a", IRON = "#8d96a3", BELL = "#4a515c", NORTH = "#d9574a", SOUTH = "#4e8fd9";
/* The three phases' coils: three of the theme's categorical colours (lib/theme.js PHC, which follows the theme),
   orange, teal and violet. Of the theme's triples these keep every pair apart in both themes, to normal and to
   colour-blind eyes (the CHG-114 record); gold and teal come too close in the light theme. Read at render, because
   the theme swaps PHC in place. */
const PHASE_SLOT = Object.freeze({ A: 0, B: 2, C: 4 });
const phaseHue = (ph) => PHC[PHASE_SLOT[ph]];
/* The heat bar's segments, in a fixed order (the power path's loss colours). */
const HEAT_COLOURS = { shaft: "#54c7a8", copper: "#f2a33c", noload: "#9b8cff", closure: "#8a8f98" };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map(([k, name]) => (
        <button key={k} type="button" aria-pressed={value === k} data-mi-choice={label} onClick={() => set(k)} style={chip(value === k)}>{name}</button>
      ))}
    </div>
  );
}
const Label = ({ x, y, a = "middle", c = SC.muted, size = 12, w = 400, mono = false, children }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontFamily={mono ? MONO : SANS} fontWeight={w}>{children}</text>
);

/* Polar to the drawing's plane: degrees clockwise from the top, millimetres scaled by k. */
const at = (k, r, deg) => [k * r * Math.sin((deg * Math.PI) / 180), -k * r * Math.cos((deg * Math.PI) / 180)];
/* Drawing coordinates kept to a thousandth of a pixel; nothing here is a figure the reader sees. */
const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = ([x, y]) => `${r3(x)} ${r3(y)}`;
function ring(k, r0, r1, d0, d1) {
  const large = d1 - d0 > 180 ? 1 : 0;
  return `M${pt(at(k, r1, d0))} A${r3(k * r1)} ${r3(k * r1)} 0 ${large} 1 ${pt(at(k, r1, d1))} L${pt(at(k, r0, d1))} A${r3(k * r0)} ${r3(k * r0)} 0 ${large} 0 ${pt(at(k, r0, d0))} Z`;
}
/* A point a distance `off` millimetres sideways of the radius at `deg`, `r` out along it. */
function side(k, r, deg, off) {
  const [x, y] = at(k, r, deg), a = (deg * Math.PI) / 180;
  return [x + k * off * Math.cos(a), y + k * off * Math.sin(a)];
}

/* ── the motor cut across, and cut along ── */
function Sections({ plan, moving }) {
  const g = plan.drawing, k = 118 / g.rBell, cx = 170, cy = 150;
  const slotRoom = (2 * Math.PI * g.rRoot) / g.slots - g.stemMm, coilW = 0.38 * slotRoom;
  const tooth = (deg) => {
    const h = g.stemMm / 2;
    const stem = `M${pt(side(k, g.rRoot, deg, -h))} L${pt(side(k, g.rTip, deg, -h))} L${pt(side(k, g.rTip, deg, h))} L${pt(side(k, g.rRoot, deg, h))} Z`;
    return { stem, tip: ring(k, g.rTip, g.rs, deg - g.tipDeg / 2, deg + g.tipDeg / 2) };
  };
  const coil = (deg, s) => {
    const a = s * (g.stemMm / 2 + 0.15), b = s * (g.stemMm / 2 + 0.15 + coilW), r0 = g.rRoot + 0.5, r1 = g.rTip - 0.35;
    return `M${pt(side(k, r0, deg, a))} L${pt(side(k, r1, deg, a))} L${pt(side(k, r1, deg, b))} L${pt(side(k, r0, deg, b))} Z`;
  };
  const magSpan = 360 / g.poles;
  /* The section along: the whole motor cut through its shaft, the axis down the middle, one scale both ways. */
  const ks = Math.min(250 / (2 * g.rBell), 200 / (1.15 * g.lengthMm)), ax = 560, base = 262;
  const X = (r) => ax + ks * r, Y = (z) => base - ks * z;
  const baseT = Math.max(1.5, 0.08 * g.lengthMm), capT = Math.max(1.2, 0.06 * g.lengthMm);
  const z0 = baseT + 0.25 * (g.lengthMm - baseT - capT - g.stackMm), z1 = z0 + g.stackMm;
  const turnH = Math.max(0.5, Math.min(0.12 * g.lengthMm, (g.lengthMm - baseT - capT - g.stackMm) / 2 - 0.3));
  /* A part of the section between two radii and two heights, drawn on both sides of the axis. */
  const band = (key, r0, r1, za, zb, props) => [1, -1].map((s) => (
    <rect key={`${key}${s}`} x={s > 0 ? X(r0) : X(-r1)} y={Y(zb)} width={ks * (r1 - r0)} height={ks * (zb - za)} {...props} />
  ));
  const ct0 = g.rHub + 0.15 * (g.rs - g.rHub), ct1 = g.rHub + 0.85 * (g.rs - g.rHub);
  return (
    <svg viewBox="0 0 1000 312" width="100%" role="img" data-mi-sections="" style={{ display: "block" }}
      aria-label={`${plan.motor.label} cut open: across, ${g.slots} stator teeth with their coils${plan.winding ? ", coloured by phase," : ""} and ${g.poles} magnets in the bell outside them; along, the ${plan.dims.stack} stack in a ${plan.dims.length} motor; the tables below give the figures`}>
      <style>{"@keyframes mispin { to { transform: rotate(360deg); } }"}</style>
      {/* ACROSS */}
      <g transform={`translate(${cx} ${cy})`} data-mi-across="">
        <g data-mi-rotor="" style={{ transformBox: "fill-box", transformOrigin: "center", animation: moving ? `mispin ${plan.spin.seconds}s linear infinite` : "none" }}>
          {/* The rotor turns about the centre of its own box (fill-box), so the box must be centred on the axis: this
              circle, the bell's outside, bounds everything the rotor carries. */}
          <circle r={k * g.rBell} fill="none" stroke="none" data-mi-bound="" />
          <circle r={k * (g.rBell + g.rMag) / 2} fill="none" stroke={BELL} strokeWidth={k * (g.rBell - g.rMag)} data-mi-bell={g.rBell} />
          {g.magnets.map((mg) => (
            <path key={mg.i} d={ring(k, g.rGap, g.rMag, mg.deg - 0.45 * magSpan, mg.deg + 0.45 * magSpan)}
              fill={mg.pole === "N" ? NORTH : SOUTH} data-mi-magnet={mg.pole} />
          ))}
          <line x1={0} y1={-k * g.rGap} x2={0} y2={-k * g.rBell} stroke={ACC} strokeWidth={2} />
        </g>
        <circle r={k * (g.rHub + g.rRoot) / 2} fill="none" stroke={IRON} strokeWidth={k * (g.rRoot - g.rHub)} data-mi-stator={g.rs} />
        {g.teeth.map((t) => {
          const d = tooth(t.deg);
          return (
            <g key={t.i} data-mi-tooth={t.i} data-mi-coil={t.label ?? ""}>
              <path d={d.stem} fill={IRON} /><path d={d.tip} fill={IRON} />
              <path d={coil(t.deg, -1)} fill={t.phase ? phaseHue(t.phase) : COPPER_FILL} /><path d={coil(t.deg, 1)} fill={t.phase ? phaseHue(t.phase) : COPPER_FILL} />
            </g>
          );
        })}
        <circle r={k * g.rHub} fill={SC.inset} stroke={SC.border} />
        <circle r={k * g.rShaft} fill={SC.text} data-mi-shaft={g.rShaft} />
      </g>
      <Label x={cx} y={20} c={SC.text} size={12} w={700}>Cut across</Label>
      <Label x={cx} y={290} size={10}>{`${g.slots} teeth · ${g.poles} magnets (north red, south blue)`}</Label>
      <Label x={cx} y={304} size={10}>the bell and its magnets turn; the stator does not</Label>
      {/* ALONG */}
      <g data-mi-along="">
        {band("base", g.rShaft, g.rBell, 0, baseT, { fill: BELL, opacity: 0.8, "data-mi-base": "" })}
        {band("wall", g.rMag, g.rBell, baseT + 0.6, g.lengthMm - capT, { fill: BELL })}
        {band("cap", 0, g.rBell, g.lengthMm - capT, g.lengthMm, { fill: BELL, "data-mi-cap": "" })}
        {band("mag", g.rGap, g.rMag, z0 - 0.5, z1 + 0.5, { fill: NORTH, opacity: 0.85 })}
        {band("stack", g.rHub, g.rs, z0, z1, { fill: IRON, "data-mi-stack": g.stackMm })}
        {band("turnA", ct0, ct1, z1, z1 + turnH, { rx: 3, fill: COPPER_FILL })}
        {band("turnB", ct0, ct1, z0 - turnH, z0, { rx: 3, fill: COPPER_FILL })}
        {[z0 + 0.1 * g.stackMm, z1 - 0.1 * g.stackMm].map((z, i) => band(`brg${i}`, g.rShaft, g.rHub, z - 1.2, z + 1.2,
          { fill: "none", stroke: SC.muted, strokeDasharray: "2 2", "data-mi-bearing": "" }))}
        <rect x={X(-g.rShaft)} y={Y(1.15 * g.lengthMm)} width={ks * 2 * g.rShaft} height={ks * 1.15 * g.lengthMm} fill={SC.text} />
        <line x1={ax} x2={ax} y1={Y(g.lengthMm * 1.2)} y2={base + 8} stroke={SC.muted} strokeDasharray="6 4" />
      </g>
      <Label x={ax} y={20} c={SC.text} size={12} w={700}>Cut along the axis</Label>
      {/* What each part of the cut along rests on, in a column beside it, so no label sits on another. */}
      {[[`bell ${plan.dims.bell} across · ${g.basis.bell}`, SC.text], [`motor ${plan.dims.length} long · ${g.basis.length}`, SC.text],
        [`stator ${plan.dims.stator} across, ${plan.dims.stack} stack · source`, SC.text], [`shaft ${plan.dims.shaft} · source`, SC.text],
        ["magnets, gap and wall thickness · drawn", SC.muted], [`coils' size, bearings · drawn${plan.winding ? "; phases · derived" : ""}`, SC.muted]].map(([s, c], i) => (
        <Label key={s} x={X(g.rBell) + 18} y={70 + 22 * i} a="start" size={11} c={c}>{s}</Label>
      ))}
    </svg>
  );
}

/* The coils tooth by tooth, one repeat of the winding: its phase by colour AND by letter, its sense by a prime AND a
   hatched bar, so neither rests on colour alone. */
function Winding({ w }) {
  return (
    <div data-mi-winding="" style={{ marginTop: S.sm }}>
      <div style={{ fontSize: T.micro, color: SC.muted, marginBottom: 4, display: "flex", flexWrap: "wrap", gap: "2px 12px" }} data-mi-winding-key="">
        <span>The coils tooth by tooth · derived by the star of slots (Meier 2008); no maker publishes them</span>
        {["A", "B", "C"].map((ph) => (
          <span key={ph} style={{ color: SC.text }}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: phaseHue(ph), marginRight: 4, verticalAlign: -1 }} />{`phase ${ph}`}</span>
        ))}
        <span style={{ color: SC.text }}>′ and a hatched bar: wound the other way round</span>
      </div>
      <div role="list" aria-label={`The coils of teeth 1 to ${w.unit.length}: ${w.unit.map((c) => c.label).join(", ")}; ${w.repeats > 1 ? `the same ${w.repeats} times round` : "once round"}`}
        style={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "center" }}>
        {w.unit.map((c) => (
          <div role="listitem" key={c.tooth} data-mi-unit={c.label} title={`Tooth ${c.tooth}: phase ${c.phase}${c.sign < 0 ? ", wound the other way round" : ""}`}
            style={{ width: 32, textAlign: "center", background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 4, overflow: "hidden" }}>
            <div data-mi-bar={c.sign > 0 ? "solid" : "hatched"} style={{ height: 6, background: c.sign > 0 ? phaseHue(c.phase)
              : `repeating-linear-gradient(135deg, ${phaseHue(c.phase)} 0 3px, transparent 3px 6px)` }} />
            <div style={{ fontFamily: MONO, fontSize: T.label, color: SC.text, paddingTop: 2 }}>{c.label}</div>
            <div style={{ fontSize: T.micro, color: SC.muted, paddingBottom: 2 }}>{c.tooth}</div>
          </div>
        ))}
        <span style={{ fontFamily: MONO, fontSize: T.label, color: SC.text, marginLeft: 6 }} data-mi-repeats={w.repeats}>
          {w.repeats > 1 ? `× ${w.repeats} round the stator` : "once round the stator"}</span>
        <span style={{ fontFamily: MONO, fontSize: T.label, color: SC.text, marginLeft: 12 }} data-mi-kw1={w.kw1}>{`kw1 ${w.kw1}`}</span>
      </div>
    </div>
  );
}

export function MotorInternalsView({ design }) {
  const { system } = useUnitSystem();
  const [st, setSt] = useState(MOTOR_DEFAULTS);
  const [playing, setPlaying] = useState(true);
  const [still, setStill] = useState(false);
  const plan = useMemo(() => motorInternalsPlan(design, st, system), [design, st, system]);
  const set = (key) => (val) => setSt((s) => ({ ...s, [key]: val }));
  useEffect(() => { setStill(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches); }, []);
  const moving = playing && !still && plan.ready;

  if (!plan.ready) {
    return (
      <Panel title={MOTOR_TITLE} onSave={false}>
        <div data-mi-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const head = (t) => <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{t}</div>;
  const box = { background: SC.inset, borderRadius: 10, padding: S.md };
  return (
    <Panel title={MOTOR_TITLE} onSave={false}>
      <div data-drone-motor-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-mi-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div data-mi-headline="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.headline}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, alignItems: "center" }} data-mi-settings="">
          <Choice label="Motor operating point" values={MOTOR_CHOICES.point} value={st.point} set={set("point")} />
          <Choice label="Motor winding temperature" values={plan.tempChoices} value={st.tempC} set={set("tempC")} />
          <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing} style={chip(playing)}>{playing ? "❚❚ Stop the rotor" : "▶ Turn the rotor"}</button>
        </div>
        <div style={box}>
          {head(`${plan.motor.label} · ${plan.motor.configuration}${plan.motor.topology ? ` · ${plan.motor.topology}` : ""}`)}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Sections plan={plan} moving={moving} /></div></div>
          <div style={{ fontSize: T.micro, color: SC.muted, fontFamily: MONO, marginTop: 4 }} data-mi-spin="">{`${plan.point.rpm} · ${plan.spin.text}`}</div>
          {plan.winding && <Winding w={plan.winding} />}
        </div>
        <div style={box} data-mi-heat="">
          {head("Where the motor's electrical power goes")}
          <div style={{ display: "flex", height: 18, borderRadius: 4, overflow: "hidden", gap: 2, background: SC.panel }}>
            {plan.heat.map((x) => <div key={x.key} title={`${x.label} ${x.text}`} style={{ width: `${100 * x.share}%`, background: HEAT_COLOURS[x.key] }} />)}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 6, fontSize: T.micro, color: SC.text }}>
            {plan.heat.map((x) => (
              <span key={x.key} data-heat={x.key}><span style={{ display: "inline-block", width: 8, height: 8, background: HEAT_COLOURS[x.key], marginRight: 4 }} />{`${x.label} ${x.text} · ${x.shareText}`}</span>
            ))}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table data-mi-rows="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>One motor at this operating point, with the winding at the temperature picked above.</caption>
            <thead><tr>{["Quantity", "Value", "How"].map((h, j) => <th key={h} scope="col" style={{ textAlign: j === 1 ? "right" : "left", padding: "4px 0 4px 8px", fontFamily: COND, color: SC.text }}>{h}</th>)}</tr></thead>
            <tbody>
              {plan.rows.map((r) => (
                <tr key={r.key} data-row={r.key} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <td style={{ padding: "5px 0 5px 8px", color: SC.text }}>{r.label}</td>
                  <td style={{ padding: "5px 0 5px 8px", textAlign: "right", fontFamily: MONO, color: SC.text, whiteSpace: "nowrap" }}>{r.value}</td>
                  <td style={{ padding: "5px 0 5px 8px", color: SC.muted, fontSize: T.micro }}>{`${r.basis}: ${r.how}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: S.lg }}>
          <div data-mi-facts="">
            {head("What it rests on")}
            {plan.facts.map((x) => (
              <div key={x.key} data-fact={x.key} style={{ display: "flex", justifyContent: "space-between", gap: S.sm, fontSize: T.micro, borderTop: `1px solid ${SC.border}`, padding: "4px 0" }}>
                <span style={{ color: SC.text }}>{x.label}<span style={{ color: SC.muted }}> · {x.basis}: {x.how}</span></span>
                <span style={{ fontFamily: MONO, textAlign: "right", color: SC.text, whiteSpace: "nowrap" }}>{x.value}</span>
              </div>
            ))}
          </div>
          <div>
            {head("Notes")}
            <div data-mi-notes="" style={{ fontSize: T.micro, color: SC.text, lineHeight: 1.5 }}>
              {plan.notes.map((x) => <div key={x} style={{ marginBottom: 4 }}>· {x}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
