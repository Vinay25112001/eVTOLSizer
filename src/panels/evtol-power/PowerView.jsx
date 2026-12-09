/* =====================================================================
   EVTOL POWERTRAIN — the panel (Build eVTOL tab, after the cooling)
   =====================================================================
   The sized powertrain wired up: the single-line diagram from the pack
   through its contactors and fuse to the bus and one feeder to each
   motor's inverter, the same feeders routed through the airframe seen
   from above, and the liquid loop that carries the pack's, inverters' and
   motors' heat to the air. The reader picks the bus voltage, the allowed
   drop and the parallel limit, and every feeder is re-sized by NASA's
   rule. Every number, sentence, path and colour comes from power-plan.js;
   nothing here works a number out, and the panel reads no sizing field.

   Analysis only: the sizing does not change. The F-13 caveat stands above
   the panel, as on the pack and the cooling.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC } from "../../lib/theme.js";
import { T, S, MONO, SANS } from "../../ui/tokens.js";
import { Panel } from "../../ui/primitives.jsx";
import { powerPlan, POWER_TITLE, POWER_SETTINGS, POWER_CHOICES } from "./power-plan.js";

export { POWER_TITLE };
const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405", COOL = "#7FC7D9";

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set, unit = "" }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map((v) => {
        const [k, name] = Array.isArray(v) ? v : [v, `${v}${unit}`];
        return <button key={k} type="button" aria-pressed={value === k} onClick={() => set(k)} style={chip(value === k)}>{name}</button>;
      })}
    </div>
  );
}
const flow = (moving, dur) => (moving ? { strokeDasharray: "9 11", animation: `pwrflow ${dur} linear infinite` } : { strokeDasharray: "9 11" });
const Contactor = ({ x, y }) => (
  <g><line x1={x - 12} x2={x - 4} y1={y} y2={y} stroke={SC.text} strokeWidth={2} /><line x1={x - 4} x2={x + 8} y1={y} y2={y - 9} stroke={SC.text} strokeWidth={2} />
    <line x1={x + 8} x2={x + 12} y1={y} y2={y} stroke={SC.text} strokeWidth={2} /><circle cx={x - 4} cy={y} r={2.5} fill={SC.text} /><circle cx={x + 8} cy={y} r={2.5} fill={SC.text} /></g>
);
const Label = ({ x, y, a = "middle", c = SC.muted, size = 12, children, w = 400, mono = false }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontFamily={mono ? MONO : SANS} fontWeight={w}>{children}</text>
);

/* ── the single-line diagram ── */
function SingleLine({ sld, sel, setSel, moving }) {
  const P = sld.pack, y = sld.trunkY;
  return (
    <svg viewBox={`0 0 ${sld.W} ${sld.H}`} width="100%" role="img" data-power-sld="" style={{ display: "block" }}
      aria-label={`Single-line diagram: the pack, its contactors and fuse, the bus and ${sld.rows.length} feeder groups to the motors; the table below gives the figures`}>
      <style>{"@keyframes pwrflow { to { stroke-dashoffset: -40; } }"}</style>
      <rect x={P.x} y={P.y} width={P.w} height={P.h} rx={8} fill={SC.inset} stroke={ACC} strokeWidth={2} />
      <Label x={P.x + P.w / 2} y={P.y + 30} c={SC.text} size={15} w={700}>Battery pack</Label>
      <Label x={P.x + P.w / 2} y={P.y + 52} c={SC.text} mono>{P.title}</Label>
      <Label x={P.x + P.w / 2} y={P.y + 72} mono c={SC.text}>{P.sub}</Label>
      <Label x={P.x + P.w / 2} y={P.y + 89} size={11}>{P.mode}</Label>
      <line x1={P.x + P.w} x2={sld.busX} y1={y} y2={y} stroke={ACC} strokeWidth={4} style={flow(moving, sld.trunkDur)} />
      <path d={`M${P.x + P.w + 8} ${y} V${y - 30} H${sld.parts[1].x + 30} V${y}`} fill="none" stroke={SC.text} strokeWidth={1.5} />
      <rect x={sld.parts[1].x + 6} y={y - 36} width={16} height={12} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} />
      <line x1={P.x + P.w} x2={sld.busX - 40} y1={y + 46} y2={y + 46} stroke={SC.muted} strokeWidth={2} />
      {sld.parts.map((p) => {
        const py = p.key === "pre" ? y - 30 : p.below ? y + 46 : y;
        return (
          <g key={p.key} data-power-part={p.key}>
            {p.key === "fuse"
              ? <g><rect x={p.x - 14} y={py - 7} width={28} height={14} rx={3} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} /><line x1={p.x - 14} x2={p.x + 14} y1={py} y2={py} stroke={SC.text} strokeWidth={1.5} /></g>
              : <Contactor x={p.key === "pre" ? p.x - 8 : p.x} y={py} />}
            <Label x={p.x} y={p.key === "pre" ? py - 12 : py + 22} c={SC.text} size={11}>{p.label}</Label>
            <Label x={p.x} y={p.key === "pre" ? py - 24 : py + 34} size={10}>{p.note}</Label>
          </g>
        );
      })}
      <Label x={sld.busX - 46} y={y + 62} a="end" size={10}>− return</Label>
      <line x1={sld.busX} x2={sld.busX} y1={sld.busY0} y2={sld.busY1} stroke={ACC} strokeWidth={7} strokeLinecap="round" />
      <Label x={sld.busX - 10} y={sld.busY0 + 6} a="end" c={SC.text} size={11} w={700}>HV bus</Label>
      {sld.rows.map((r) => {
        const on = r.key === sel;
        return (
          <g key={r.key} data-power-row={r.key} onClick={() => setSel(r.key)} style={{ cursor: "pointer" }} opacity={on ? 1 : 0.72}>
            <rect x={sld.busX + 4} y={r.y - 22} width={sld.W - sld.busX - 8} height={42} fill={on ? SC.inset : "transparent"} rx={6} />
            <line x1={sld.busX} x2={640} y1={r.y} y2={r.y} stroke={r.ok ? (on ? ACC : SC.text) : SC.warning} strokeWidth={r.width} style={flow(moving, r.dur)} />
            <Label x={sld.busX + 14} y={r.y - 7} a="start" c={r.ok ? SC.text : SC.warning} size={12} w={700}>{r.cable}</Label>
            <Label x={sld.busX + 14} y={r.y + 15} a="start" size={10}>{`${r.names} · ${r.cableNote}`}</Label>
            <rect x={650} y={r.y - 13} width={64} height={26} rx={4} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} />
            <Label x={682} y={r.y + 4} c={SC.text} size={10}>DC→AC</Label>
            <line x1={714} x2={752} y1={r.y} y2={r.y} stroke={SC.text} strokeWidth={1.5} />
            <circle cx={768} cy={r.y} r={16} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} />
            <Label x={768} y={r.y + 5} c={SC.text} size={13} w={700}>M</Label>
            <Label x={796} y={r.y - 4} a="start" mono size={11} c={SC.text}>{r.motor}</Label>
            <Label x={796} y={r.y + 12} a="start" size={10}>{r.drive}</Label>
            <line x1={870} x2={950} y1={r.y} y2={r.y} stroke={SC.muted} strokeWidth={3} strokeLinecap="round" />
            <circle cx={910} cy={r.y} r={4} fill={SC.text} />
            <Label x={sld.W - 10} y={r.y + 16} a="end" size={10}>{r.count > 1 ? `× ${r.count}` : ""}</Label>
          </g>
        );
      })}
    </svg>
  );
}

/* ── the feeders through the airframe, from above ── */
function Harness({ map, sel, setSel }) {
  return (
    <svg viewBox={`0 0 ${map.W} ${map.H}`} width="100%" role="img" data-power-map="" style={{ display: "block", maxHeight: 420 }}
      aria-label="The feeders routed from the pack to every rotor, seen from above, nose to the left">
      <path d={map.body} fill={SC.inset} stroke={SC.border} strokeWidth={1.5} />
      {map.discs.map((d) => (
        <g key={d.key} onClick={() => setSel(d.group)} style={{ cursor: "pointer" }}>
          <circle cx={d.cx} cy={d.cy} r={d.r} fill={d.group === sel ? SC.inset : "none"} stroke={d.group === sel ? ACC : SC.border} strokeWidth={1.5} strokeDasharray="5 5" />
          <title>{d.label}</title>
        </g>
      ))}
      {map.runs.map((r) => <path key={r.key} d={r.d} fill="none" stroke={r.group === sel ? ACC : SC.muted} strokeWidth={r.width} strokeLinejoin="round" opacity={r.group === sel ? 1 : 0.55} />)}
      <rect x={map.pack.x} y={map.pack.y} width={map.pack.w} height={map.pack.h} rx={4} fill={ACC} opacity={0.85} />
      {map.discs.map((d) => <circle key={`h${d.key}`} cx={d.cx} cy={d.cy} r={5} fill={d.group === sel ? ACC : SC.text} />)}
    </svg>
  );
}

/* ── the coolant loop ── */
function Loop({ loop, moving }) {
  const L = loop, mid = L.pack.y + L.pack.h / 2, top = L.lines[0].y, bot = L.lines[L.lines.length - 1].y;
  const hxMid = L.hx.y + L.hx.h / 2, hxOut = L.hx.x + L.hx.w / 2;
  const s = { fill: "none", stroke: COOL, strokeWidth: 3 };
  return (
    <svg viewBox={`0 0 ${L.W} ${L.H}`} width="100%" role="img" data-power-loop="" style={{ display: "block" }}
      aria-label={`Coolant loop: the pump, the pack first, then ${L.lines.length} parallel lines through each inverter and motor, the air-coolant exchanger and the reservoir`}>
      <path d={`M${L.pump.x} ${L.pump.y - 14} V${mid} H${L.pack.x}`} {...s} style={flow(moving, "1.2s")} />
      <path d={`M${L.pack.x + L.pack.w} ${mid} H${L.split.x}`} {...s} style={flow(moving, "1.2s")} />
      <line x1={L.split.x} x2={L.split.x} y1={top} y2={bot} stroke={COOL} strokeWidth={4} />
      <line x1={L.join.x} x2={L.join.x} y1={top} y2={bot} stroke={COOL} strokeWidth={4} />
      {L.lines.map((l) => (
        <g key={l.key}>
          <line x1={L.split.x} x2={L.join.x} y1={l.y} y2={l.y} stroke={COOL} strokeWidth={1.5} style={flow(moving, "1.6s")} />
          <rect x={L.split.x + 104} y={l.y - 8} width={112} height={16} rx={3} fill={SC.panel} stroke={l.kind === "cruise" ? SC.muted : SC.text} strokeWidth={1} />
          <Label x={L.split.x + 8} y={l.y - 3} a="start" size={11}>{l.label}</Label>
          <Label x={L.split.x + 160} y={l.y + 4} size={10} c={SC.text}>inverter + motor</Label>
          <Label x={L.join.x - 8} y={l.y - 3} a="end" mono size={11} c={SC.text}>{l.heat}</Label>
        </g>
      ))}
      <path d={`M${L.join.x} ${hxMid} H${L.hx.x}`} {...s} style={flow(moving, "1.2s")} />
      <path d={`M${hxOut} ${L.hx.y + L.hx.h} V${L.reservoir.y} H${L.pump.x + 14}`} {...s} style={flow(moving, "1.2s")} />
      <rect x={L.pack.x} y={L.pack.y} width={L.pack.w} height={L.pack.h} rx={8} fill={SC.inset} stroke={ACC} strokeWidth={2} />
      <Label x={L.pack.x + L.pack.w / 2} y={L.pack.y + 26} c={SC.text} w={700} size={13}>Pack cold plates</Label>
      <Label x={L.pack.x + L.pack.w / 2} y={L.pack.y + 46} mono c={SC.text}>{L.pack.heat}</Label>
      <Label x={L.pack.x + L.pack.w / 2} y={L.pack.y + 64} size={10}>{`first: limit ${L.pack.limit}`}</Label>
      <rect x={L.hx.x} y={L.hx.y} width={L.hx.w} height={L.hx.h} rx={8} fill={SC.inset} stroke={COOL} strokeWidth={2} />
      <Label x={L.hx.x + L.hx.w / 2} y={L.hx.y + 26} c={SC.text} w={700} size={13}>Air ⇄ coolant</Label>
      <Label x={L.hx.x + L.hx.w / 2} y={L.hx.y + 46} mono c={SC.text}>{L.hx.heat}</Label>
      <Label x={L.hx.x + L.hx.w / 2} y={L.hx.y + 64} size={10}>fan pulls air through</Label>
      <circle cx={L.pump.x} cy={L.pump.y} r={14} fill={SC.panel} stroke={COOL} strokeWidth={2} />
      <Label x={L.pump.x} y={L.pump.y + 4} c={SC.text} size={11} w={700}>P</Label>
      <Label x={L.pump.x + 20} y={L.pump.y - 6} a="start" size={10}>pump</Label>
      <rect x={L.reservoir.x - 16} y={L.reservoir.y - 12} width={32} height={24} rx={4} fill={SC.panel} stroke={COOL} strokeWidth={2} />
      <Label x={L.reservoir.x - 22} y={L.reservoir.y - 6} a="end" size={10}>reservoir</Label>
    </svg>
  );
}

export function PowerView({ params, SR, U }) {
  const system = U?.massU === "lb" ? "IMP" : "SI";
  const [st, setSt] = useState(POWER_SETTINGS);
  const plan = useMemo(() => powerPlan(params, SR, st, system), [params, SR, st, system]);
  const [sel, setSel] = useState("g0");
  const [playing, setPlaying] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [still, setStill] = useState(false);
  const rootRef = useRef(null);
  const set = (key) => (v) => setSt((s) => ({ ...s, [key]: v }));

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(() => setNarrow(el.clientWidth < 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, [plan.ready]);
  useEffect(() => { setStill(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches); }, []);

  if (!plan.ready) {
    return (
      <Panel title={POWER_TITLE} onSave={false}>
        <div data-power-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const moving = playing && !still;
  const head = (t) => <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{t}</div>;
  return (
    <Panel title={POWER_TITLE} onSave={false}>
      <div ref={rootRef} data-evtol-power-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-f13-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.f13}
        </div>
        <div>
          <div data-power-headline="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: plan.ok ? SC.text : SC.warning, lineHeight: 1.15 }}>{plan.headline}</div>
          <div style={{ fontSize: T.label, color: SC.muted, marginTop: 2 }}>{plan.layout} · analysis only: the sizing is not changed</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, alignItems: "center" }} data-power-settings="">
          <Choice label="Bus voltage" values={POWER_CHOICES.voltage} value={st.voltage} set={set("voltage")} />
          <Choice label="Drop allowed" values={POWER_CHOICES.dropPct} value={st.dropPct} set={set("dropPct")} unit=" %" />
          <Choice label="Cables in parallel, at most" values={POWER_CHOICES.nMax} value={st.nMax} set={set("nMax")} />
          <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing} style={chip(playing)}>{playing ? "❚❚ Still" : "▶ Show the flow"}</button>
        </div>
        <div style={{ background: SC.inset, borderRadius: 10, padding: S.md }}>
          {head("From the pack to every motor")}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: narrow ? 860 : 0 }}><SingleLine sld={plan.sld} sel={sel} setSel={setSel} moving={moving} /></div></div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1fr) minmax(0,1fr)", gap: S.md }}>
          <div style={{ background: SC.inset, borderRadius: 10, padding: S.md }}>
            {head("The same feeders through the airframe, from above")}
            <Harness map={plan.map} sel={sel} setSel={setSel} />
          </div>
          <div style={{ background: SC.inset, borderRadius: 10, padding: S.md }}>
            {head("The loop that carries their heat away")}
            <Loop loop={plan.loop} moving={moving} />
            <div style={{ fontSize: T.micro, color: SC.muted, marginTop: 4 }} data-power-limits="">Limits: {plan.loop.limits} ({plan.loopSource})</div>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table data-power-table="" style={{ width: "100%", minWidth: narrow ? 820 : 0, borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>Every feeder, sized by NASA's rule at this voltage and these limits; mirror twins share a row.</caption>
            <thead><tr>{plan.table.head.map((h, j) => <th key={h} scope="col" style={{ textAlign: j ? "right" : "left", padding: "4px 0 4px 8px", fontFamily: COND, color: SC.text }}>{h}</th>)}</tr></thead>
            <tbody>
              {plan.table.rows.map((r) => (
                <tr key={r.key} data-row={r.key} onClick={() => setSel(r.key)} style={{ borderTop: `1px solid ${SC.border}`, cursor: "pointer", background: r.key === sel ? SC.inset : "transparent" }}>
                  {r.cells.map((x, j) => <td key={j} style={{ textAlign: j ? "right" : "left", fontFamily: j ? MONO : SANS, padding: "5px 0 5px 8px", whiteSpace: j ? "nowrap" : "normal", color: SC.text }}>{x}</td>)}
                </tr>
              ))}
              <tr data-row="total" style={{ borderTop: `2px solid ${SC.border}` }}>
                {plan.table.total.map((x, j) => <td key={j} style={{ textAlign: j ? "right" : "left", fontFamily: j ? MONO : SANS, fontWeight: 700, padding: "5px 0 5px 8px", color: SC.text }}>{x}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.3fr) minmax(0,1fr)", gap: S.lg }}>
          <div data-power-facts="">
            {head("What it rests on")}
            {plan.facts.map((x) => (
              <div key={x.key} data-fact={x.key} style={{ display: "flex", justifyContent: "space-between", gap: S.sm, fontSize: T.micro, borderTop: `1px solid ${SC.border}`, padding: "4px 0" }}>
                <span style={{ color: SC.text }}>{x.label}<span style={{ color: SC.muted }}> · {x.basis}: {x.how}</span></span><span style={{ fontFamily: MONO, textAlign: "right", color: SC.text, whiteSpace: "nowrap" }}>{x.value}</span>
              </div>
            ))}
          </div>
          <div>
            {head("Notes")}
            <div data-power-notes="" style={{ fontSize: T.micro, color: SC.text, lineHeight: 1.5 }}>
              {plan.notes.map((x) => <div key={x} style={{ marginBottom: 4 }}>· {x}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
