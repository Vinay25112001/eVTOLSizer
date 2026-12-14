/* =====================================================================
   ENGINE VIEW — the panel (aircraft Build tab: jet airliner, business jet,
   regional turboprop, trainer)
   =====================================================================
   The sized turbofan or turboprop in 3D, with its cycle beside it: every station's
   temperature, pressure, flow and area, every component's pressure ratio,
   efficiency and power, the temperature–entropy path the air takes, and
   where each figure comes from; for the trainer, its piston engine
   cylinder by cylinder, the four strokes, and its power with altitude.
   Every number, sentence and label comes from turbofan-plan.js,
   turboprop-plan.js or piston-plan.js (the jet plan first; a propeller
   aircraft's refusal hands over to the turboprop plan, and that plan's to
   the piston plan); nothing here works a number out, and the panel reads
   no sizing field itself.

   For the gas turbines the reader can move the turbine inlet temperature
   and the overall pressure ratio and see what the cycle does; the sizing
   does not change. The piston engine has no what-if.

   three.js and the engine scene are fetched only when the panel scrolls
   into view, onto a fresh canvas each time.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC } from "../../../lib/theme.js";
import { useDarkMode } from "../../../lib/display.js";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { ProvChip, chip, panel, kicker } from "../build-fly/ui.jsx";
import { turbofanPlan, TURBOFAN_CHOICES, TURBOFAN_SETTINGS } from "./turbofan-plan.js";
import { turbopropPlan } from "./turboprop-plan.js";
import { pistonPlan } from "./piston-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const PROV = { sized: "sized", source: "sourced", derived: "derived", drawn: "drawn" };
/* the engine plan for a sizing: the jet's; where that plan finds no jet, the turboprop's; where that finds no turboprop, the piston engine's */
const planFor = (r, s, u) => {
  const jet = turbofanPlan(r, s, u);
  if (jet.kind !== "not-jet") return jet;
  const tp = turbopropPlan(r, s, u);
  return tp.kind === "not-turboprop" ? pistonPlan(r, s, u) : tp;
};
/* the scenes, each fetched only when the panel scrolls into view */
const SCENES = {
  turbofan: () => import("./turbofan-scene.js").then((m) => m.mountTurbofan),
  turboprop: () => import("./turboprop-scene.js").then((m) => m.mountTurboprop),
  piston: () => import("./piston-scene.js").then((m) => m.mountPiston),
};
/* the T–s chart's two series, checked with the dataviz validator in each theme (CVD and contrast pass) */
const SERIES = { light: { core: "#B07A00", byp: "#1A4FCC" }, dark: { core: "#D08A10", byp: "#4090D8" } };

function ToolBtn({ label, onClick, on = false, children }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={on} onClick={onClick}
      style={{ width: 34, height: 34, display: "grid", placeItems: "center", borderRadius: 8, cursor: "pointer", fontFamily: MONO, fontSize: T.label, fontWeight: 600,
               background: on ? ACC : SC.panel, color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}`, boxShadow: "0 1px 3px rgba(0,0,0,0.18)" }}>
      {children}
    </button>
  );
}

/* ── The 3D engine: three.js, fetched when the panel is on screen. ── */
function Stage({ plan, dark, narrow, view, picked, setPicked, highlightKey }) {
  const wrapRef = useRef(null), hostRef = useRef(null), labelRef = useRef(null), stageRef = useRef(null), apiRef = useRef(null);
  const [wanted, setWanted] = useState(false);
  const [state, setState] = useState("loading");
  const [tip, setTip] = useState(null);
  const [labelsOn, setLabelsOn] = useState(true);
  const latest = useRef(null);
  latest.current = { plan, dark, view };
  const parts = useMemo(() => Object.fromEntries(plan.parts.map((p) => [p.id, p])), [plan]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || wanted) return undefined;
    if (typeof window.IntersectionObserver !== "function") { setWanted(true); return undefined; }
    const io = new window.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setWanted(true); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [wanted]);
  useEffect(() => {
    if (!wanted) return undefined;
    let cancelled = false, canvas = null;
    SCENES[plan.scene]().then((mount) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        apiRef.current = mount({
          canvas, labelLayer: labelRef.current, plan: L.plan, dark: L.dark,
          onHover: (k, x, y) => { const r = stageRef.current?.getBoundingClientRect(); setTip(k && r ? { k, x: x - r.left, y: y - r.top } : null); },
          onPick: (k) => setPicked(k),
        });
        apiRef.current.setView(L.view);
        setState("ready");
      } catch (e) { setState(`unavailable: ${e.message}`); }
    }).catch((e) => setState(`unavailable: ${e.message}`));
    const ro = window.ResizeObserver ? new window.ResizeObserver(() => apiRef.current?.resize()) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    return () => { cancelled = true; ro?.disconnect(); apiRef.current?.dispose(); apiRef.current = null; canvas?.remove(); };
  }, [wanted, plan.scene]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiRef.current?.setPlan(plan); }, [plan]);
  useEffect(() => { apiRef.current?.setDark(dark); }, [dark]);
  useEffect(() => { apiRef.current?.setView(view); }, [view]);
  useEffect(() => { apiRef.current?.highlight(highlightKey ?? picked ?? null); }, [highlightKey, picked]);
  useEffect(() => { setLabelsOn(!narrow); apiRef.current?.setLabels(!narrow); }, [narrow, state]);

  const api = () => apiRef.current;
  const part = picked ? parts[picked] : null;
  return (
    <div ref={wrapRef}>
      <div ref={stageRef} style={{ position: "relative", height: narrow ? 380 : 480, borderRadius: 10, overflow: "hidden", background: SC.inset }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} role="img" aria-label={plan.ui.sceneLabel} />
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }} />
        {state !== "ready" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SC.muted, fontSize: T.label, padding: S.md, textAlign: "center" }}>
            {state === "loading" ? "Loading the 3D engine…" : `3D view ${state}`}
          </div>
        )}
        {state === "ready" && (
          <div style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <ToolBtn label="Zoom in" onClick={() => api()?.zoom(1)}>+</ToolBtn>
            <ToolBtn label="Zoom out" onClick={() => api()?.zoom(-1)}>−</ToolBtn>
            <ToolBtn label="Frame the engine" onClick={() => api()?.resetView()}>⤢</ToolBtn>
            <ToolBtn label="Part labels" on={labelsOn} onClick={() => { const l = !labelsOn; setLabelsOn(l); api()?.setLabels(l); }}>A</ToolBtn>
          </div>
        )}
        {tip && !part && parts[tip.k] && (
          <div style={{ position: "absolute", left: tip.x + 14, top: tip.y + 14, pointerEvents: "none", background: SC.panel, color: SC.text,
                        border: `1px solid ${ACC}`, borderRadius: 6, padding: "4px 8px", fontSize: T.micro, boxShadow: "0 2px 6px rgba(0,0,0,0.25)", maxWidth: 260 }}>
            <b>{parts[tip.k].name}</b><div style={{ color: SC.muted }}>click for details</div>
          </div>
        )}
        {part && (
          <div role="dialog" aria-label={`Part: ${part.name}`}
            style={{ position: "absolute", left: narrow ? 8 : "auto", right: narrow ? 8 : 54, bottom: 10, width: narrow ? "auto" : 330, background: SC.panel, color: SC.text,
                     border: `1px solid ${SC.border}`, borderRadius: 10, padding: S.md, boxShadow: "0 4px 14px rgba(0,0,0,0.3)", maxHeight: "72%", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: S.sm, alignItems: "flex-start" }}>
              <div style={{ fontFamily: COND, fontSize: 17, fontWeight: 700, lineHeight: 1.15 }}>{part.name}</div>
              <button type="button" aria-label="Close" onClick={() => setPicked(null)} style={{ ...chip(false), padding: "0 8px", lineHeight: "22px" }}>×</button>
            </div>
            <p style={{ fontSize: T.label, color: SC.text, lineHeight: 1.5, margin: "6px 0" }}>{part.what}</p>
            {part.lines.map((x) => (
              <div key={x} style={{ fontSize: T.micro, borderTop: `1px solid ${SC.border}`, padding: "4px 0", fontFamily: MONO }}>{x}</div>
            ))}
          </div>
        )}
        {!part && (
          <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: T.micro, color: SC.muted, fontFamily: MONO, pointerEvents: "none", maxWidth: "calc(100% - 70px)",
                        background: SC.panel, opacity: 0.92, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "3px 8px" }}>
            {narrow ? "drag to turn · pinch to zoom · tap a part" : "drag to turn · scroll to zoom · click a part"}
          </div>
        )}
      </div>
    </div>
  );
}

/* The gas temperature key: the ramp the markers and the gas path are painted with. */
function RampKey({ ramp }) {
  return (
    <div aria-label="Gas total temperature colour key" style={{ display: "flex", alignItems: "center", gap: S.sm, fontSize: T.micro, color: SC.muted, fontFamily: SANS }}>
      <span>Gas total temperature</span>
      <div style={{ flex: "0 1 260px", minWidth: 140 }}>
        <div style={{ height: 8, borderRadius: 4, background: `linear-gradient(90deg, ${ramp.gradient})` }} />
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: MONO, marginTop: 2 }}>
          {ramp.ticks.map((t) => <span key={t}>{t}</span>)}
        </div>
      </div>
      <span>{ramp.unit}</span>
    </div>
  );
}

/* A colour key of named swatches (the piston engine's four strokes), each in the theme's own step. */
function SwatchKey({ sw, dark }) {
  return (
    <div aria-label={`${sw.title} colour key`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: S.md, fontSize: T.micro, color: SC.muted, fontFamily: SANS }}>
      <span>{sw.title}</span>
      {sw.items.map((x) => (
        <span key={x.name} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: SC.text }}>
          <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: dark ? x.dark : x.light }} />{x.name}
        </span>
      ))}
    </div>
  );
}

/* The temperature–entropy chart: the path the core and the bypass air take, with two lines of constant pressure.
   Every position, tick and label is the plan's (ui.chart). */
function TsChart({ c, dark }) {
  const [hover, setHover] = useState(null);
  const col = SERIES[dark ? "dark" : "light"];
  const h = hover && c.series.find((x) => x.k === hover.k)?.dots[hover.i];
  return (
    <figure style={{ margin: 0, maxWidth: 760 }} data-engine-ts="">
      <figcaption style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, marginBottom: 4 }}>
        {c.caption ?? "Temperature and entropy through the engine"}
      </figcaption>
      <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, fontSize: T.micro, color: SC.muted, fontFamily: SANS, marginBottom: 4 }} aria-label="Legend">
        {c.series.map((x) => (
          <span key={x.k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <svg width="22" height="10" aria-hidden="true"><line x1="0" x2="22" y1="5" y2="5" stroke={col[x.k]} strokeWidth="2" /><circle cx="11" cy="5" r="4" fill={col[x.k]} stroke={SC.panel} strokeWidth="2" /></svg>{x.name}
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <svg width="22" height="10" aria-hidden="true"><line x1="0" x2="22" y1="5" y2="5" stroke={SC.muted} strokeWidth="1" strokeDasharray="4 3" /></svg>{c.refLegend ?? "constant pressure"}
        </span>
      </div>
      <svg viewBox={`0 0 ${c.W} ${c.H}`} width="100%" role="img" aria-label={c.aria}
        onMouseLeave={() => setHover(null)} style={{ display: "block", fontFamily: SANS }}>
        {c.yTicks.map((t) => (
          <g key={`y${t.label}`}>
            <line x1={c.l} x2={c.W - c.r} y1={t.y} y2={t.y} stroke={SC.border} strokeWidth="1" />
            <text x={c.l - 6} y={t.y + 4} textAnchor="end" fontSize="11" fill={SC.muted}>{t.label}</text>
          </g>
        ))}
        {c.xTicks.map((t) => <text key={`x${t.label}`} x={t.x} y={c.H - c.b + 16} textAnchor="middle" fontSize="11" fill={SC.muted}>{t.label}</text>)}
        <line x1={c.l} x2={c.W - c.r} y1={c.H - c.b} y2={c.H - c.b} stroke={SC.muted} strokeWidth="1" />
        <text x={(c.l + c.W - c.r) / 2} y={c.H - 6} textAnchor="middle" fontSize="11" fill={SC.muted}>{c.xTitle}</text>
        <text transform={`translate(14 ${(c.t + c.H - c.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fill={SC.muted}>{c.yTitle}</text>
        {c.isobars.map((b) => (
          <g key={b.label}>
            <polyline points={b.points} fill="none" stroke={SC.muted} strokeWidth="1" strokeDasharray="4 3" />
            <text x={b.lx} y={b.ly} fontSize="10" fill={SC.muted}>{b.label}</text>
          </g>
        ))}
        {c.series.map((x) => (
          <g key={x.k}>
            <polyline points={x.points} fill="none" stroke={col[x.k]} strokeWidth="2" strokeLinejoin="round" />
            {x.dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r="4" fill={col[x.k]} stroke={SC.panel} strokeWidth="2" />)}
            <text x={x.label.x} y={x.label.y} fontSize="11" fill={SC.text}>{x.name}</text>
            {x.dots.map((d, i) => (
              <circle key={`h${i}`} cx={d.x} cy={d.y} r="11" fill="transparent" tabIndex={0}
                onMouseEnter={() => setHover({ k: x.k, i })} onFocus={() => setHover({ k: x.k, i })}>
                <title>{d.tip}</title>
              </circle>
            ))}
          </g>
        ))}
        {h && (
          <g pointerEvents="none">
            <line x1={h.x} x2={h.x} y1={c.t} y2={c.H - c.b} stroke={SC.muted} strokeWidth="1" />
            <rect x={h.box.x} y={h.box.y} width="204" height="38" rx="5" fill={SC.panelSolid ?? SC.panel} stroke={SC.border} />
            <text x={h.box.x + 8} y={h.box.y + 15} fontSize="11" fontWeight="600" fill={SC.text}>{h.title}</text>
            <text x={h.box.x + 8} y={h.box.y + 30} fontSize="11" fill={SC.muted}>{h.sub}</text>
          </g>
        )}
      </svg>
    </figure>
  );
}

const th = { padding: "5px 8px", fontWeight: 500, color: SC.muted, fontSize: T.micro, textAlign: "right", whiteSpace: "nowrap" };
const td = { padding: "5px 8px", fontFamily: MONO, textAlign: "right", color: SC.text, whiteSpace: "nowrap" };

export function EngineView({ result }) {
  const dark = useDarkMode();
  const { system } = useUnitSystem();
  const [settings, setSettings] = useState({ t4: TURBOFAN_SETTINGS.t4, opr: TURBOFAN_SETTINGS.opr });
  const [view, setView] = useState(TURBOFAN_SETTINGS.view);
  const plan = useMemo(() => planFor(result, settings, system), [result, settings, system]);
  const [picked, setPicked] = useState(null);
  const [hl, setHl] = useState(null);
  const [narrow, setNarrow] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(() => setNarrow(el.clientWidth < 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, [plan.ready]);
  useEffect(() => { setPicked(null); }, [plan.r]);

  if (plan.kind === "not-piston") return null;   // neither a jet, a turboprop nor a piston engine: no engine section
  if (!plan.ready) {
    return (
      <section style={panel()} aria-label="The sized engine">
        <div style={kicker()}>Engine</div>
        <p data-engine-notice={plan.kind} style={{ color: SC.muted, fontSize: T.body, fontFamily: SANS, lineHeight: 1.6 }}>{plan.text}</p>
        {(settings.t4 !== TURBOFAN_SETTINGS.t4 || settings.opr !== TURBOFAN_SETTINGS.opr) && (
          <button type="button" onClick={() => setSettings({ t4: TURBOFAN_SETTINGS.t4, opr: TURBOFAN_SETTINGS.opr })} style={chip(false)}>Back to the design point</button>
        )}
      </section>
    );
  }
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }));
  const ui = plan.ui;
  return (
    <section style={panel()} aria-label="The sized engine" data-engine-view={plan.kind}>
      <div ref={rootRef} style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: S.sm }}>
          <div>
            <div style={kicker()}>{ui.kicker}</div>
            <h2 style={{ margin: `${S.xs}px 0 0`, fontSize: T.lead, fontFamily: SANS, color: SC.text, fontWeight: 600 }}>{plan.title}</h2>
            <div style={{ fontSize: T.label, color: SC.muted, marginTop: 2, fontFamily: SANS }}>
              {ui.headline}
            </div>
          </div>
          <div role="group" aria-label="View" style={{ display: "flex", gap: 4 }}>
            {(ui.views ?? TURBOFAN_CHOICES.view).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} style={chip(view === k)}>{l}</button>)}
          </div>
        </div>
        {ui.t4 && ui.opr && <div style={{ display: "flex", flexWrap: "wrap", gap: S.md, alignItems: "center" }}>
          <div role="group" aria-label="Turbine inlet temperature, what if" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <span style={{ fontSize: T.micro, color: SC.muted, fontFamily: SANS, marginRight: 4 }}>Turbine inlet</span>
            {ui.t4.map(([v, l]) => <button key={v} type="button" aria-pressed={settings.t4 === v} onClick={() => set("t4", v)} style={chip(settings.t4 === v)}>{l}</button>)}
          </div>
          <div role="group" aria-label="Overall pressure ratio, what if" style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <span style={{ fontSize: T.micro, color: SC.muted, fontFamily: SANS, marginRight: 4 }}>Pressure ratio</span>
            {ui.opr.map(([v, l]) => <button key={v} type="button" aria-pressed={settings.opr === v} onClick={() => set("opr", v)} style={chip(settings.opr === v)}>{l}</button>)}
          </div>
          {plan.whatIf && <span role="status" style={{ fontSize: T.micro, color: SC.caution, fontFamily: SANS }}>What-if: the cycle moves, the sizing does not.</span>}
        </div>}

        <Stage plan={plan} dark={dark} narrow={narrow} view={view} picked={picked} setPicked={setPicked} highlightKey={hl} />
        {ui.ramp ? <RampKey ramp={ui.ramp} /> : ui.swatches && <SwatchKey sw={ui.swatches} dark={dark} />}

        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.6fr) minmax(0,1fr)", gap: S.lg }}>
          <table data-engine-facts="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label, fontFamily: SANS }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>{ui.factsCaption ?? "The engine at the design point, and where each figure comes from."}</caption>
            <thead><tr><th style={{ ...th, textAlign: "left" }}>Figure</th><th style={th}>Value</th><th style={{ ...th, textAlign: "left" }}>Basis</th></tr></thead>
            <tbody>
              {plan.facts.map((f) => (
                <tr key={f.k} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <td style={{ padding: "5px 8px 5px 0", color: SC.text }}>{f.k}</td>
                  <td style={td}>{f.v}</td>
                  <td style={{ padding: "5px 8px", fontSize: T.micro, color: SC.muted }}><ProvChip prov={PROV[f.basis] ?? f.basis} /> <span style={{ marginLeft: 6 }}>{f.src}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: "flex", flexDirection: "column", gap: S.sm }}>
            <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingTop: 10 }}>The parts</div>
            {plan.parts.map((p) => (
              <button key={p.id} type="button" aria-pressed={picked === p.id} onClick={() => setPicked(picked === p.id ? null : p.id)}
                onMouseEnter={() => setHl(p.id)} onMouseLeave={() => setHl(null)} onFocus={() => setHl(p.id)} onBlur={() => setHl(null)}
                style={{ textAlign: "left", padding: "7px 10px", borderRadius: 8, cursor: "pointer", fontFamily: SANS, fontSize: T.label,
                         background: picked === p.id ? SC.inset : "transparent", color: SC.text, border: `1px solid ${picked === p.id ? ACC : SC.border}` }}>
                <b>{p.name}</b> <span style={{ color: SC.muted, fontSize: T.micro }}>· {p.what}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table data-engine-stations="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label, fontFamily: SANS }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>{ui.stations.caption ?? "Station by station: the cycle's totals, and each station's flow area at the template's Mach number."}</caption>
            <thead><tr>{ui.stations.heads.map((x, i) => <th key={x} style={i && !(i > ui.stations.rows[0]?.cells.length && ui.stations.rows[0]?.note) ? th : { ...th, textAlign: "left" }}>{x}</th>)}</tr></thead>
            <tbody>
              {ui.stations.rows.map((s) => (
                <tr key={s.id} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <td style={{ padding: "5px 8px 5px 0", color: SC.text, whiteSpace: "nowrap" }}>
                    <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: dark ? (s.hexDark ?? s.hex) : s.hex, marginRight: 8, verticalAlign: "middle" }} />{s.name}
                  </td>
                  {s.cells.map((x, i) => <td key={i} style={td}>{x}</td>)}
                  {s.note && <td style={{ padding: "5px 8px", color: SC.muted, fontSize: T.micro, textAlign: "left", whiteSpace: "normal", minWidth: 220 }}>{s.note}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table data-engine-components="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label, fontFamily: SANS }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>
              {ui.components.caption}
            </caption>
            <thead><tr>{ui.components.heads.map((x, i) => <th key={x} style={i === 0 || i === ui.components.heads.length - 1 ? { ...th, textAlign: "left" } : th}>{x}</th>)}</tr></thead>
            <tbody>
              {ui.components.rows.map((c) => (
                <tr key={c.id} style={{ borderTop: `1px solid ${SC.border}` }}>
                  <td style={{ padding: "5px 8px 5px 0", color: SC.text, whiteSpace: "nowrap" }}>{c.name}</td>
                  {c.cells.map((x, i) => <td key={i} style={td}>{x}</td>)}
                  <td style={{ ...td, textAlign: "left", whiteSpace: "normal" }}>{c.stagesText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TsChart c={ui.chart} dark={dark} />

        <div data-engine-notes="" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.55, fontFamily: SANS }}>
          {plan.notes.map((n) => <p key={n} style={{ margin: "0 0 4px" }}>{n}</p>)}
        </div>
      </div>
    </section>
  );
}
