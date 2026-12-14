/* =====================================================================
   DRONE POWER PATH — the panel (drone Build tab, below the build)
   =====================================================================
   The sized drone wired up, cells to propeller: the pack cell by cell,
   the power module the reader picks, the bus, the speed controller's six
   switches stepping through AN885's six-step sequence at the sized duty,
   the motor leads, the motor and the propeller. The reader switches
   between the sized hover and the thrust ceiling, the conductor
   temperature and the power module. Every number, sentence and path
   comes from power-path-plan.js; nothing here works a number out, and the
   panel reads no sizing field.

   Analysis only: the sizing does not change.
   ===================================================================== */
import { useEffect, useMemo, useState } from "react";
import { SC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { powerPathPlan, POWER_PATH_TITLE, POWER_PATH_CHOICES, POWER_PATH_DEFAULTS } from "./power-path-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
/* The loss bar's segments, in a fixed order (the build tab's own mass colours). */
const LOSS_COLOURS = { residual: "#e0574a", copper: "#f2a33c", noload: "#9b8cff", shaft: "#54c7a8" };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map(([k, name]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => set(k)} style={chip(value === k)}>{name}</button>
      ))}
    </div>
  );
}
const Label = ({ x, y, a = "middle", c = SC.muted, size = 12, w = 400, mono = false, children }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontFamily={mono ? MONO : SANS} fontWeight={w}>{children}</text>
);
const flow = (moving, dur) => (moving ? { strokeDasharray: "8 10", animation: `ppflow ${dur} linear infinite` } : { strokeDasharray: "8 10" });

/* ── the path, cells to propeller ── */
function Path({ plan, moving }) {
  const pk = plan.pack, cw = 150 / Math.max(pk.S, 1), ch = Math.min(18, 120 / Math.max(pk.P, 1)), r = Math.min(cw, ch) * 0.42;
  const y = 150, others = Math.max(0, plan.rotors - 1);
  return (
    <svg viewBox="0 0 1000 300" width="100%" role="img" data-pp-path="" style={{ display: "block" }}
      aria-label={`Power path: a ${pk.label} pack, the power module, the bus, ${plan.rotors} speed controllers, the motor leads, the motor and the propeller; the tables below give the figures`}>
      <style>{"@keyframes ppflow { to { stroke-dashoffset: -36; } } @keyframes ppspin { to { transform: rotate(360deg); } }"}</style>
      {/* the pack, cell by cell: series across, parallel down */}
      <rect x={14} y={60} width={176} height={180} rx={10} fill={SC.inset} stroke={ACC} strokeWidth={2} />
      {pk.grid.map((c) => (
        <circle key={`${c.s}-${c.p}`} cx={27 + cw * (c.s + 0.5)} cy={84 + ch * (c.p + 0.5)} r={r} fill={SC.panel} stroke={SC.text} strokeWidth={1} />
      ))}
      <Label x={102} y={214} c={SC.text} size={13} w={700}>{`${pk.label} · ${pk.volts}`}</Label>
      <Label x={102} y={230} size={10}>{pk.cellsDrawn < pk.cellsTotal ? `${pk.cellsDrawn} of ${pk.cellsTotal} cells drawn` : `${pk.cellsTotal} cells`}</Label>
      {/* pack to the power module */}
      <line x1={190} x2={262} y1={y} y2={y} stroke={ACC} strokeWidth={5} style={flow(moving, pk.dur)} />
      <Label x={226} y={y - 10} c={SC.text} size={11} mono>{pk.amps}</Label>
      <rect x={262} y={y - 26} width={92} height={52} rx={6} fill={SC.panel} stroke={plan.module.ok ? SC.text : SC.warning} strokeWidth={1.5} />
      <Label x={308} y={y - 4} c={SC.text} size={11} w={700}>Power module</Label>
      <Label x={308} y={y + 12} size={9}>{plan.module.short}</Label>
      <path d={`M308 ${y + 26} V${y + 70} H360`} fill="none" stroke={SC.muted} strokeWidth={1.5} />
      <rect x={360} y={y + 56} width={92} height={28} rx={5} fill={SC.panel} stroke={SC.border} />
      <Label x={406} y={y + 74} size={10} c={SC.text}>flight controller</Label>
      {/* the bus, one branch drawn in full and the others as stubs */}
      <line x1={354} x2={392} y1={y} y2={y} stroke={ACC} strokeWidth={5} style={flow(moving, pk.dur)} />
      <line x1={392} x2={392} y1={y - 80} y2={y + 30} stroke={ACC} strokeWidth={7} strokeLinecap="round" />
      {Array.from({ length: Math.min(others, 11) }, (_, i) => (
        <line key={i} x1={392} x2={420} y1={y - 76 + i * 7} y2={y - 76 + i * 7} stroke={SC.muted} strokeWidth={2} opacity={0.6} />
      ))}
      {others > 0 && <Label x={424} y={y - 50} a="start" size={10}>{`+ ${others} more, the same`}</Label>}
      <line x1={392} x2={450} y1={y} y2={y} stroke={ACC} strokeWidth={3} style={flow(moving, plan.esc.dur)} />
      <Label x={421} y={y + 18} c={SC.text} size={11} mono>{plan.esc.busA}</Label>
      {/* the speed controller */}
      <rect x={450} y={y - 34} width={120} height={68} rx={6} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} />
      <Label x={510} y={y - 14} c={SC.text} size={12} w={700}>ESC · six switches</Label>
      <Label x={510} y={y + 4} size={10}>{plan.esc.label}</Label>
      <Label x={510} y={y + 22} c={SC.text} size={11} mono>{`duty ${plan.esc.dutyText}`}</Label>
      {/* three motor leads */}
      {[-14, 0, 14].map((d, i) => (
        <line key={d} x1={570} x2={676} y1={y + d} y2={y + d} stroke={["#e0574a", "#f2a33c", "#4ea1ff"][i]} strokeWidth={2.5} style={flow(moving, plan.motor.dur)} />
      ))}
      <Label x={623} y={y - 22} size={10}>A · B · C</Label>
      <Label x={623} y={y + 34} c={SC.text} size={11} mono>{plan.motor.amps}</Label>
      {/* the motor */}
      <circle cx={716} cy={y} r={40} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} />
      <circle cx={716} cy={y} r={24} fill="none" stroke={SC.muted} strokeDasharray="3 4" />
      <Label x={716} y={y + 5} c={SC.text} size={14} w={700}>M</Label>
      <Label x={716} y={y + 58} c={SC.text} size={11}>{plan.motor.label}</Label>
      <Label x={716} y={y + 74} size={10} mono>{`${plan.motor.volts} · ${plan.motor.rpm}`}</Label>
      {/* shaft and propeller */}
      <line x1={756} x2={850} y1={y} y2={y} stroke={SC.text} strokeWidth={4} />
      <g style={{ transformOrigin: `870px ${y}px`, transformBox: "view-box", animation: moving ? "ppspin 0.6s linear infinite" : "none" }}>
        <ellipse cx={870} cy={y - 46} rx={9} ry={44} fill={SC.muted} opacity={0.75} />
        <ellipse cx={870} cy={y + 46} rx={9} ry={44} fill={SC.muted} opacity={0.75} />
      </g>
      <circle cx={870} cy={y} r={7} fill={SC.text} />
      <Label x={940} y={y - 6} a="middle" c={SC.text} size={12} w={700} mono>{plan.prop.thrust}</Label>
      <Label x={940} y={y + 10} a="middle" size={10} mono>{plan.prop.shaft}</Label>
      <Label x={870} y={y + 116} size={10}>{plan.prop.label}</Label>
    </svg>
  );
}

/* ── the six switches, stepping ── */
function Bridge({ plan, step, moving }) {
  const [hi, lo] = plan.steps[step], col = { A: 300, B: 420, C: 540 };
  /* Each leg is tapped between its two switches, at its own height, and its lead runs to its own corner of the
     delta: A top, B left, C bottom. A lead crossing another leg has no dot: it is not connected there. */
  const TAP = { A: 115, B: 140, C: 165 };
  const LEAD = { A: "M300 115 H640 V100 H760", B: "M420 140 H680", C: "M540 165 H640 V180 H760" };
  const sw = (ph, upper) => {
    const on = upper ? ph === hi : ph === lo, x = col[ph] - 22, y = upper ? 62 : 172;
    return (
      <g key={`${ph}${upper ? "H" : "L"}`} data-switch={`${ph}${upper ? "H" : "L"}`} data-on={on ? "1" : "0"}>
        <rect x={x} y={y} width={44} height={40} rx={5} fill={on ? ACC : SC.panel} stroke={on ? ACC : SC.border} strokeWidth={1.5}
          style={on && !upper && moving ? { animation: `ppchop 0.5s steps(1, end) infinite` } : undefined} />
        <Label x={col[ph]} y={y + 25} c={on ? ACC_INK : SC.muted} size={11} w={700}>{`${ph}${upper ? "+" : "−"}`}</Label>
      </g>
    );
  };
  return (
    <svg viewBox="0 0 1000 280" width="100%" role="img" data-pp-bridge="" data-step={step + 1} style={{ display: "block" }}
      aria-label={`The ESC's three half-bridges at step ${step + 1} of 6: terminal ${hi} driven positive, ${lo} negative, the third off; the lower switch chops at duty ${plan.esc.dutyText}`}>
      <style>{`@keyframes ppchop { 0% { opacity: 1; } ${plan.esc.dutyCss}% { opacity: 0.25; } 100% { opacity: 0.25; } }`}</style>
      <line x1={220} x2={600} y1={40} y2={40} stroke={ACC} strokeWidth={4} />
      <line x1={220} x2={600} y1={240} y2={240} stroke={SC.muted} strokeWidth={4} />
      <Label x={212} y={44} a="end" c={SC.text} size={11} w={700}>{`+ ${plan.pack.volts}`}</Label>
      <Label x={212} y={244} a="end" size={11} w={700}>−</Label>
      {["A", "B", "C"].map((ph) => (
        <g key={ph}>
          <line x1={col[ph]} x2={col[ph]} y1={40} y2={240} stroke={ph === hi || ph === lo ? ACC : SC.muted} strokeWidth={ph === hi || ph === lo ? 3 : 1.5} opacity={ph === hi || ph === lo ? 1 : 0.55} />
          <path d={LEAD[ph]} fill="none" stroke={ph === hi || ph === lo ? ACC : SC.muted} strokeWidth={ph === hi || ph === lo ? 3 : 1.5} opacity={ph === hi || ph === lo ? 1 : 0.55} />
          <circle cx={col[ph]} cy={TAP[ph]} r={4} fill={ph === hi || ph === lo ? ACC : SC.muted} />
          {sw(ph, true)}{sw(ph, false)}
        </g>
      ))}
      {/* the motor's three windings, delta */}
      <path d="M760 100 L680 140 L760 180 Z" fill="none" stroke={SC.text} strokeWidth={2} />
      <Label x={768} y={98} a="start" size={11} c={SC.text}>A</Label>
      <Label x={672} y={132} a="end" size={11} c={SC.text}>B</Label>
      <Label x={768} y={192} a="start" size={11} c={SC.text}>C</Label>
      <g style={{ transformOrigin: "733px 140px", transformBox: "view-box", transform: `rotate(${step * 60}deg)`, transition: "transform 0.35s" }}>
        <line x1={733} x2={733} y1={140} y2={121} stroke={ACC} strokeWidth={3} />
        <circle cx={733} cy={121} r={3.5} fill={ACC} />
      </g>
      {/* the sequence, one column per step */}
      {plan.steps.map(([h, l], i) => (
        <g key={i} data-seq={i + 1}>
          <rect x={820 + (i % 3) * 58} y={30 + Math.floor(i / 3) * 112} width={52} height={100} rx={5}
            fill={i === step ? SC.inset : "transparent"} stroke={i === step ? ACC : SC.border} />
          <Label x={846 + (i % 3) * 58} y={50 + Math.floor(i / 3) * 112} c={SC.text} size={11} w={700}>{i + 1}</Label>
          <Label x={846 + (i % 3) * 58} y={72 + Math.floor(i / 3) * 112} c={SC.text} size={11} mono>{`${h}+`}</Label>
          <Label x={846 + (i % 3) * 58} y={90 + Math.floor(i / 3) * 112} c={SC.text} size={11} mono>{`${l}−`}</Label>
          <Label x={846 + (i % 3) * 58} y={108 + Math.floor(i / 3) * 112} size={10} mono>{`${"ABC".replace(h, "").replace(l, "")} off`}</Label>
        </g>
      ))}
      <Label x={20} y={130} a="start" size={11} c={SC.text}>Each step: one terminal</Label>
      <Label x={20} y={146} a="start" size={11} c={SC.text}>high, one low, one off.</Label>
      <Label x={20} y={168} a="start" size={10}>The upper switch stays on;</Label>
      <Label x={20} y={182} a="start" size={10}>the lower one chops at the duty.</Label>
    </svg>
  );
}

export function PowerPathView({ design }) {
  const { system } = useUnitSystem();
  const [st, setSt] = useState(POWER_PATH_DEFAULTS);
  const [playing, setPlaying] = useState(true);
  const [still, setStill] = useState(false);
  const [step, setStep] = useState(0);
  const plan = useMemo(() => powerPathPlan(design, st, system), [design, st, system]);
  const set = (k) => (val) => setSt((s) => ({ ...s, [k]: val }));
  useEffect(() => { setStill(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches); }, []);
  const moving = playing && !still && plan.ready;
  useEffect(() => {
    if (!moving) return undefined;
    const id = window.setInterval(() => setStep((i) => (i + 1) % 6), plan.stepMs);
    return () => window.clearInterval(id);
  }, [moving, plan.stepMs]);

  if (!plan.ready) {
    return (
      <Panel title={POWER_PATH_TITLE} onSave={false}>
        <div data-pp-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const head = (t) => <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{t}</div>;
  const box = { background: SC.inset, borderRadius: 10, padding: S.md };
  return (
    <Panel title={POWER_PATH_TITLE} onSave={false}>
      <div data-drone-power-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-pp-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div data-pp-headline="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.headline}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, alignItems: "center" }} data-pp-settings="">
          <Choice label="Operating point" values={POWER_PATH_CHOICES.point} value={st.point} set={set("point")} />
          <Choice label="Conductor temperature" values={plan.tempChoices} value={st.tempC} set={set("tempC")} />
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: T.micro, color: SC.muted }}>Power module
            <select value={st.module} onChange={(ev) => set("module")(ev.target.value)}
              style={{ fontFamily: SANS, fontSize: T.label, background: SC.panel, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "4px 6px" }}>
              {POWER_PATH_CHOICES.module.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing} style={chip(playing)}>{playing ? "❚❚ Still" : "▶ Show the flow"}</button>
        </div>
        <div style={box}>
          {head("From the cells to the propeller")}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Path plan={plan} moving={moving} /></div></div>
        </div>
        <div style={box}>
          {head("Inside the speed controller: six steps an electrical cycle")}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Bridge plan={plan} step={step} moving={moving} /></div></div>
          <div style={{ display: "flex", gap: S.sm, alignItems: "center", marginTop: 4 }}>
            <button type="button" aria-label="Previous commutation step" onClick={() => { setPlaying(false); setStep((i) => (i + 5) % 6); }} style={chip(false)}>◀</button>
            <span style={{ fontSize: T.micro, color: SC.muted, fontFamily: MONO }}>{`step ${step + 1} of 6 · slowed down: the real steps are in the table`}</span>
            <button type="button" aria-label="Next commutation step" onClick={() => { setPlaying(false); setStep((i) => (i + 1) % 6); }} style={chip(false)}>▶</button>
          </div>
        </div>
        <div style={box} data-pp-losses="">
          {head("Where one rotor's bus power goes")}
          <div style={{ display: "flex", height: 18, borderRadius: 4, overflow: "hidden", gap: 2, background: SC.panel }}>
            {plan.losses.map((x) => <div key={x.key} title={`${x.label} ${x.text}`} style={{ width: `${100 * x.share}%`, background: LOSS_COLOURS[x.key] }} />)}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 6, fontSize: T.micro, color: SC.text }}>
            {plan.losses.map((x) => (
              <span key={x.key} data-loss={x.key}><span style={{ display: "inline-block", width: 8, height: 8, background: LOSS_COLOURS[x.key], marginRight: 4 }} />{`${x.label} ${x.text} · ${x.shareText}`}</span>
            ))}
            {plan.leadLoss && <span data-loss="leads" style={{ color: SC.muted }}>{`+ the published leads, all rotors: ${plan.leadLoss.text} (not in the sizing)`}</span>}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table data-pp-checks="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>Every rating on the path against the current through it, at this operating point.</caption>
            <thead><tr>{["Part and rating", "Current through it, of the rating", "Verdict"].map((h, j) => <th key={h} scope="col" style={{ textAlign: j ? "right" : "left", padding: "4px 0 4px 8px", fontFamily: COND, color: SC.text }}>{h}</th>)}</tr></thead>
            <tbody>
              {plan.checks.map((c) => (
                <tr key={c.key} data-check={c.key} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <td style={{ padding: "5px 0 5px 8px", color: SC.text }}>{c.label}</td>
                  <td style={{ padding: "5px 0 5px 8px", textAlign: "right", fontFamily: MONO, color: SC.text, whiteSpace: "nowrap" }}>{c.value}</td>
                  <td style={{ padding: "5px 0 5px 8px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap", color: c.ok === false ? SC.warning : c.ok ? SC.nominal : SC.muted }}>
                    {c.ok === false ? "⚠ " : c.ok ? "✓ " : "— "}{c.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: S.lg }}>
          <div data-pp-facts="">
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
            <div data-pp-notes="" style={{ fontSize: T.micro, color: SC.text, lineHeight: 1.5 }}>
              {plan.notes.map((x) => <div key={x} style={{ marginBottom: 4 }}>· {x}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
