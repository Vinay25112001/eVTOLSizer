/* =====================================================================
   EVTOL PACK COOLING — the panel (Build eVTOL tab, after the pack)
   =====================================================================
   Pick one of six ways to cool the sized pack and watch it fly the
   mission: a row of cells on one coolant path changes colour with their
   temperature, the coolant warms along it, the wax melts in the PCM
   types, and the chart below follows the same moment. The table sets all
   six side by side. Every number, sentence, path and colour comes from
   cooling-plan.js; nothing here works a number out, and the panel reads
   no sizing field itself.

   Analysis only: the sizing does not change (the holder's choice,
   2026-12-08). The F-13 caveat stands above the panel, as on the pack.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC } from "../../lib/theme.js";
import { T, S, MONO, SANS } from "../../ui/tokens.js";
import { Panel } from "../../ui/primitives.jsx";
import { coolingPlan, coolingFrame, frameAtPointer, COOLING_TITLE, COOLING_TYPES, COOLING_SETTINGS, COOLING_CHOICES, HEAT_RAMP } from "./cooling-plan.js";

export { COOLING_TITLE };
const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const LEVEL = { ok: ["✓", "nominal"], warm: ["!", "caution"], over: ["✕", "warning"] };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set, unit = "" }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map((v) => <button key={v} type="button" aria-pressed={value === v} onClick={() => set(v)} style={chip(value === v)}>{v}{unit}</button>)}
    </div>
  );
}
function Toggle({ label, on, set }) {
  return <button type="button" aria-pressed={on} onClick={() => set(!on)} style={chip(on)}>{on ? "✓ " : ""}{label}</button>;
}

/* ── one coolant path, cell by cell, at the frame's moment ── */
function Section({ plan, k, fr, moving }) {
  const sec = fr.sec, last = fr.cells[fr.cells.length - 1], b = sec.box;
  const flow = k === "air" || k === "hybrid" || k === "coldplate" || k === "immersion";
  const rings = k === "pcm" || k === "hybrid";
  const dash = moving ? { strokeDasharray: "10 14", animation: "coolflow 0.9s linear infinite" } : { strokeDasharray: "10 14" };
  return (
    <svg viewBox={`0 0 ${sec.W} ${sec.H}`} width="100%" role="img" data-cooling-section={k}
      aria-label={`${plan.info[k].short}: ${sec.n} cells on one coolant path at ${fr.clock}, hottest ${fr.hot}`} style={{ display: "block" }}>
      <style>{"@keyframes coolflow { to { stroke-dashoffset: -24; } }"}</style>
      <defs>
        <linearGradient id="cool-fluid" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={fr.fluidInFill} /><stop offset="1" stopColor={fr.fluidOutFill ?? fr.fluidInFill} />
        </linearGradient>
      </defs>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={k === "immersion" ? "url(#cool-fluid)" : "none"} opacity={k === "immersion" ? 0.55 : 1}
        stroke={SC.border} strokeWidth={k === "none" || k === "pcm" ? 3 : 1.5} />
      {k === "coldplate" && <rect x={sec.ribbon.x} y={sec.ribbon.y} width={sec.ribbon.w} height={sec.ribbon.h} rx={4} fill="url(#cool-fluid)" stroke={SC.muted} strokeWidth={1} />}
      {(k === "air" || k === "hybrid") && <rect x={sec.band.x} y={sec.band.y} width={sec.band.w} height={sec.band.h} rx={8} fill="url(#cool-fluid)" opacity={0.35} />}
      {flow && [62, 136].filter((y) => k !== "coldplate" || y === 136).map((y) => (
        <line key={y} x1={sec.laneX[0]} x2={sec.laneX[1]} y1={k === "coldplate" ? 136 : y} y2={k === "coldplate" ? 136 : y} stroke={SC.text} strokeOpacity={0.45} strokeWidth={2} style={dash} />
      ))}
      {fr.cells.map((c) => (
        <g key={c.idx}>
          {rings && <circle cx={c.x} cy={c.y} r={sec.ringR} fill="none" stroke={SC.dim} strokeWidth={6} />}
          {rings && <circle cx={c.x} cy={c.y} r={sec.ringR} fill="none" stroke="#7FC7D9" strokeWidth={6} strokeDasharray={c.meltDash}
            transform={`rotate(-90 ${c.x} ${c.y})`} />}
          <circle cx={c.x} cy={c.y} r={c.r} fill={c.fill} stroke={SC.text} strokeOpacity={0.6} strokeWidth={1.2}>
            <title>{`cell ${c.label} of ${sec.n}: ${c.text} °C`}</title>
          </circle>
        </g>
      ))}
      <circle cx={last.x} cy={last.y} r={6} fill={fr.coreFill} stroke={SC.text} strokeWidth={1}><title>{`its centre: ${fr.core}`}</title></circle>
      <text x={sec.laneX[0]} y={20} fontSize={sec.font} fill={SC.muted} fontFamily={SANS}>{flow ? `${plan.info[k].inlet} in →` : k === "none" ? "closed tray: nothing flows" : "heat leaves only through the pack's skin"}</text>
      {flow && <text x={sec.laneX[1]} y={20} fontSize={sec.font} fill={SC.muted} fontFamily={SANS} textAnchor="end">→ {plan.info[k].inlet} out · {fr.fluid}</text>}
      <text x={fr.cells[0].x} y={182} fontSize={sec.font} fill={SC.text} fontFamily={MONO} textAnchor="middle">{fr.cells[0].text}</text>
      {sec.drawnNote && <text x={sec.W / 2} y={182} fontSize={sec.font} fill={SC.muted} fontFamily={SANS} textAnchor="middle">{sec.drawnNote}</text>}
      <text x={last.x} y={182} fontSize={sec.font} fill={SC.text} fontFamily={MONO} textAnchor="middle">{last.text}</text>
    </svg>
  );
}

/* ── the mission chart: the chosen type in colour, the other five in grey ── */
function Chart({ plan, k, fr, setI, narrow }) {
  const c = fr.ch, p = c.paths[k];
  const coolant = plan.coolant[k];
  const onMove = (e) => { const r = e.currentTarget.getBoundingClientRect(); setI(frameAtPointer(plan, k, e.clientX - r.left, r.width, narrow)); };
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, fontSize: T.micro, color: SC.muted, marginBottom: 4 }} data-cooling-legend="">
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke={ACC} strokeWidth="2.5" /></svg> {coolant ? "last cell on the path (hottest)" : "every cell"}</span>
        {coolant && <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke={ACC} strokeOpacity="0.5" strokeWidth="2" /></svg> first cell</span>}
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke={ACC} strokeWidth="2" strokeDasharray="4 3" /></svg> centre of the hottest cell</span>
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke={SC.dim} strokeWidth="1.5" /></svg> the other five</span>
      </div>
      <svg viewBox={`0 0 ${c.W} ${c.H}`} width="100%" role="img" data-cooling-chart={k} onPointerMove={onMove} onPointerDown={onMove}
        aria-label={`Cell temperature through the flying, ${plan.info[k].short}; the table below gives the figures`} style={{ display: "block", touchAction: "pan-y", cursor: "crosshair" }}>
        {c.bands.map((b) => (
          <g key={`${b.key}${b.t0}`}>
            <rect x={b.x0} y={c.Y0} width={b.w} height={c.Y1 - c.Y0} fill={b.shade === "ground" ? SC.border : SC.inset} opacity={b.shade === "a" ? 0.6 : b.shade === "ground" ? 0.35 : 0.25} />
            {b.labelled && <text x={b.xm} y={c.Y0 + c.font + 2} fontSize={c.font} fill={SC.muted} textAnchor="middle" fontFamily={SANS}>{b.label}</text>}
          </g>
        ))}
        {c.yTicks.map((y) => (
          <g key={y.text}><line x1={c.X0} x2={c.X1} y1={y.y} y2={y.y} stroke={SC.border} strokeWidth={0.6} />
            <text x={c.X0 - 6} y={y.y + 4} fontSize={c.font} fill={SC.muted} textAnchor="end" fontFamily={MONO}>{y.text}</text></g>
        ))}
        {c.xTicks.map((x) => <text key={x.text} x={x.x} y={c.Y1 + 16} fontSize={c.font} fill={SC.muted} textAnchor="middle" fontFamily={MONO}>{x.text}</text>)}
        <text x={c.X1} y={c.H - 2} fontSize={c.font} fill={SC.muted} textAnchor="end" fontFamily={SANS}>{c.xLabel}</text>
        <text x={c.yLabelAt.x} y={c.yLabelAt.y} fontSize={c.font} fill={SC.muted} fontFamily={SANS} textAnchor={c.yLabelAt.anchor}>{c.yLabel}</text>
        {c.limits.map((l) => (
          <g key={l.key}><line x1={c.X0} x2={c.X1} y1={l.y} y2={l.y} stroke={l.key === "lim" ? SC.warning : SC.caution} strokeWidth={1.2} strokeDasharray="6 4" />
            <text x={c.X1 - 4} y={l.y - 4} fontSize={c.font} fill={l.key === "lim" ? SC.warning : SC.caution} textAnchor="end" fontFamily={SANS}>{l.text}</text></g>
        ))}
        {COOLING_TYPES.filter((t) => t.key !== k).map((t) => <path key={t.key} d={c.paths[t.key].hot} fill="none" stroke={SC.dim} strokeWidth={1.3} opacity={0.8} />)}
        {coolant && <path d={p.first} fill="none" stroke={ACC} strokeOpacity={0.5} strokeWidth={2} />}
        <path d={p.core} fill="none" stroke={ACC} strokeWidth={2} strokeDasharray="5 4" />
        <path d={coolant ? p.last : p.hot} fill="none" stroke={ACC} strokeWidth={2.5} />
        <line x1={fr.x} x2={fr.x} y1={c.Y0} y2={c.Y1} stroke={SC.text} strokeWidth={1} />
      </svg>
    </div>
  );
}

export function CoolingView({ params, SR, U }) {
  const system = U?.massU === "lb" ? "IMP" : "SI";
  const [st, setSt] = useState(COOLING_SETTINGS);
  const plan = useMemo(() => coolingPlan(params, SR, st, system), [params, SR, st, system]);
  const [k, setK] = useState("coldplate");
  const [i, setI] = useState(0);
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
  const last = plan.ready ? plan.sims[k].series.length - 1 : 0;
  useEffect(() => { setI((x) => (x > last ? last : x)); }, [last]);
  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => setI((x) => (x >= last ? 0 : x + 1)), 50);
    return () => window.clearInterval(id);
  }, [playing, last]);

  if (!plan.ready) {
    return (
      <Panel title={COOLING_TITLE} onSave={false}>
        <div data-cooling-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const fr = coolingFrame(plan, k, i, narrow);
  const info = plan.info[k], v = plan.table.verdicts[COOLING_TYPES.findIndex((t) => t.key === k)];
  return (
    <Panel title={COOLING_TITLE} onSave={false}>
      <div ref={rootRef} data-evtol-cooling-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-f13-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div>
          <div style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.1 }}>{plan.headline}</div>
          <div style={{ fontSize: T.label, color: SC.muted, marginTop: 2 }}>{plan.layout} · analysis only: the sizing is not changed</div>
        </div>
        <div role="group" aria-label="Cooling" style={{ display: "grid", gridTemplateColumns: narrow ? "repeat(2,minmax(0,1fr))" : "repeat(6,minmax(0,1fr))", gap: 6 }}>
          {COOLING_TYPES.map((t, j) => {
            const vv = plan.table.verdicts[j], on = t.key === k;
            return (
              <button key={t.key} type="button" aria-pressed={on} data-cooling-type={t.key} onClick={() => setK(t.key)}
                style={{ textAlign: "left", padding: "8px 10px", borderRadius: 8, cursor: "pointer", fontFamily: SANS,
                         background: on ? SC.inset : "transparent", color: SC.text, border: `1.5px solid ${on ? ACC : SC.border}` }}>
                <div style={{ fontWeight: 700, fontSize: T.label }}>{plan.info[t.key].short}</div>
                <div style={{ fontFamily: MONO, fontSize: T.value, marginTop: 2 }}>{plan.table.rows[0].cells[j]}</div>
                <div style={{ fontSize: T.micro, color: SC[LEVEL[vv.level][1]], marginTop: 2 }}>{LEVEL[vv.level][0]} {vv.level === "ok" ? "in band" : vv.level === "warm" ? "warm" : "over limit"}</div>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, alignItems: "center" }} data-cooling-settings="">
          <Choice label="Ambient" values={COOLING_CHOICES.ambientC} value={st.ambientC} set={set("ambientC")} unit=" °C" />
          <Choice label="Flights" values={COOLING_CHOICES.missions} value={st.missions} set={set("missions")} />
          {st.missions > 1 && <Choice label="Turnaround" values={COOLING_CHOICES.turnaroundMin} value={st.turnaroundMin} set={set("turnaroundMin")} unit=" min" />}
          {(k === "air" || k === "hybrid") && <Choice label="Air in the gaps" values={COOLING_CHOICES.airVelocity} value={st.airVelocity} set={set("airVelocity")} unit=" m/s" />}
          {k === "coldplate" && <Choice label="Coolant" values={COOLING_CHOICES.coolantVelocity} value={st.coolantVelocity} set={set("coolantVelocity")} unit=" m/s" />}
          <Toggle label="Fly the reserve" on={st.reserveFlown} set={set("reserveFlown")} />
          <Toggle label="End-of-life cells" on={st.endOfLife} set={set("endOfLife")} />
          <Toggle label="Low cell conductivity" on={st.krLow} set={set("krLow")} />
        </div>
        <div style={{ background: SC.inset, borderRadius: 10, padding: S.md }}>
          <div style={{ fontSize: T.body, color: SC.text, lineHeight: 1.5, marginBottom: S.sm }} data-cooling-what={k}>{info.what}</div>
          <Section plan={plan} k={k} fr={fr} moving={playing && !still} />
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: S.md, marginTop: S.sm }}>
            <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing} style={chip(playing)}>{playing ? "❚❚ Pause" : "▶ Fly it"}</button>
            <input type="range" min={0} max={last} value={i} onChange={(e) => setI(+e.target.value)} aria-label="Moment in the flying" style={{ flex: "1 1 220px" }} />
            <div data-cooling-readout="" style={{ display: "flex", flexWrap: "wrap", gap: S.md, fontFamily: MONO, fontSize: T.label, color: SC.text }}>
              <span>{fr.clock}</span><span>{fr.seg}</span><span>{fr.current}</span><span>{fr.heat}</span>
              <span>hottest {fr.hot}</span><span>centre {fr.core}</span>{fr.fluid && <span>coolant {fr.fluid}</span>}{fr.melted && <span>{fr.melted}</span>}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: T.micro, color: SC.muted }} aria-label="Colour scale">
            {HEAT_RAMP.map(([tC, hex]) => <span key={tC} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><span style={{ width: 12, height: 12, borderRadius: 6, background: hex, display: "inline-block" }} />{tC} °C</span>)}
            {(k === "pcm" || k === "hybrid") && <span style={{ marginLeft: 8 }}>ring: blue arc = share of the wax melted</span>}
          </div>
        </div>
        <Chart plan={plan} k={k} fr={fr} setI={setI} narrow={narrow} />
        <div style={{ fontSize: T.body, color: SC[LEVEL[v.level][1]] }} data-cooling-verdict={v.level}><b>{LEVEL[v.level][0]} {info.short}:</b> {v.text}</div>
        <div style={{ overflowX: "auto" }}>
          <table data-cooling-table="" style={{ width: "100%", minWidth: narrow ? 720 : 0, borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>The six side by side, on this design and these settings.</caption>
            <thead>
              <tr><th scope="col" style={{ textAlign: "left", padding: "4px 8px 4px 0" }} />
                {plan.table.cols.map((c) => <th key={c.key} scope="col" style={{ textAlign: "right", padding: "4px 0 4px 8px", fontFamily: COND, color: c.key === k ? ACC : SC.text }}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {plan.table.rows.map((r) => (
                <tr key={r.key} data-row={r.key} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <th scope="row" style={{ textAlign: "left", fontWeight: 500, padding: "5px 8px 5px 0", color: SC.text, minWidth: 150,
                    position: narrow ? "sticky" : "static", left: 0, background: SC.panel }}>{r.label}
                    <div style={{ color: SC.muted, fontSize: T.micro, fontWeight: 400 }}>{r.how}</div></th>
                  {r.cells.map((x, j) => <td key={j} style={{ textAlign: "right", fontFamily: MONO, padding: "5px 0 5px 8px", whiteSpace: "nowrap", color: SC.text,
                    background: plan.table.cols[j].key === k ? SC.inset : "transparent" }}>{x}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.3fr) minmax(0,1fr)", gap: S.lg }}>
          <div data-cooling-facts={k}>
            <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{info.short}: what it is made of</div>
            {plan.facts[k].map(([a, b, how]) => (
              <div key={a} style={{ display: "flex", justifyContent: "space-between", gap: S.sm, fontSize: T.micro, borderTop: `1px solid ${SC.border}`, padding: "4px 0" }}>
                <span style={{ color: SC.text }}>{a}<span style={{ color: SC.muted }}> · {how}</span></span><span style={{ fontFamily: MONO, textAlign: "right", color: SC.text }}>{b}</span>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>What it rests on</div>
            {info.rests.map((x) => <div key={x} style={{ fontSize: T.micro, color: SC.text, lineHeight: 1.5 }}>· {x}</div>)}
            <div data-cooling-notes="" style={{ fontSize: T.micro, color: SC.caution, lineHeight: 1.5, fontFamily: MONO, marginTop: S.sm }}>
              {plan.notes.map((x) => <div key={x}>{x}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
