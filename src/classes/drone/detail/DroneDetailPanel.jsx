/* =====================================================================
   DRONE IN DETAIL — the panel (drone Build tab, below the guided steps)
   =====================================================================
   One sized drone in views that go further than the build bench (the
   user's decision, 2026-12-24: a panel of its own below the guided steps,
   the views in the order See inside, Estimate flight, Build it, Load a
   part). Four views:

     SEE INSIDE       the drone in 3D: its shells see-through, its parts
                      pulled apart, each part named with its mass and
                      where that mass comes from, and the all-up mass
                      split part by part (CHG-097).
     ESTIMATE FLIGHT  the drone as built carrying more: hover time against
                      extra weight with its likely range, the battery
                      drain, the heat in the motors and speed controllers,
                      plain warnings, and the air through each rotor drawn
                      in the 3D view (CHG-098).
     BUILD IT         the drone put together one step at a time: what to do,
                      the tools, what to watch and where each step comes
                      from, with the 3D view bringing that step's parts in
                      (CHG-099).
     LOAD A PART      one arm as a carbon tube held at the plate edge, in a
                      hover, a full-throttle climb or a hard landing: its
                      stress on both faces against the tube maker's figures,
                      the factor of safety, the bend, and the weak point,
                      with the 3D view bending and colouring the arm
                      (CHG-100).

   Every number and sentence comes from inside-plan.js, flight-plan.js,
   build-plan.js and load-plan.js; the 3D scene (inside-scene.js) is fetched by one dynamic import when the panel first
   has a converged design to show. Analysis only: the sizing does not
   read this panel.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot } from "recharts";
import { SC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { insidePlan, DETAIL_TITLE, DETAIL_MODES, INSIDE_DEFAULTS } from "./inside-plan.js";
import { flightPlan } from "./flight-plan.js";
import { buildPlan, BUILD_TIMING } from "./build-plan.js";
import { loadPlan, LOAD_DEFAULTS } from "./load-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const BASIS_WORD = { published: "published", declared: "declared", drawn: "drawn only" };
/* A flag's kind is said in words as well as by its colour (the colour is the app's alerting vocabulary). */
const FLAG = { w: ["Warning", SC.warning], c: ["Caution", SC.caution], i: ["Note", SC.advisory], g: ["Meets it", SC.nominal] };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
const kicker = () => ({ fontSize: T.micro, letterSpacing: "0.16em", textTransform: "uppercase", color: SC.muted, fontFamily: COND, fontWeight: 600 });
/* A declared mass is hatched, a published one solid: the texture carries the basis, so it is never colour alone. */
const fill = (colour, declared) => (declared
  ? { background: `repeating-linear-gradient(135deg, ${colour} 0 4px, transparent 4px 7px)`, boxShadow: `inset 0 0 0 1px ${colour}` }
  : { background: colour });

function Slider({ id, label, value, set }) {
  const pct = Math.round(100 * value);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "96px 1fr 44px", alignItems: "center", gap: S.sm }}>
      <label htmlFor={id} style={{ fontSize: T.label, color: SC.text }}>{label}</label>
      <input id={id} type="range" min={0} max={100} step={1} value={pct} onChange={(e) => set(Number(e.target.value) / 100)} style={{ width: "100%", accentColor: ACC }} />
      <output htmlFor={id} style={{ fontSize: T.label, fontFamily: MONO, color: SC.muted, textAlign: "right" }}>{pct} %</output>
    </div>
  );
}

function PartCard({ card }) {
  if (!card) return (
    <div data-dd-card="" style={{ border: `1px dashed ${SC.border}`, borderRadius: 8, padding: S.sm, fontSize: T.label, color: SC.muted, lineHeight: 1.5 }}>
      <b style={{ color: SC.text }}>Nothing picked yet.</b> Tap a part in the view, or a row of the mass list, to see what it is, its mass and where that number comes from.
    </div>
  );
  return (
    <div data-dd-card={card.key} style={{ border: `1px solid ${ACC}`, borderRadius: 8, padding: S.sm, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: S.sm, alignItems: "baseline" }}>
        <b style={{ fontSize: T.body, color: SC.text }}>{card.title}</b>
        <span data-dd-basis={card.basis} style={{ fontSize: T.micro, fontFamily: MONO, color: SC.muted, whiteSpace: "nowrap" }}>{BASIS_WORD[card.basis]}</span>
      </div>
      <div style={{ fontSize: T.label, color: SC.text, lineHeight: 1.5 }}>{card.mass}</div>
      <div style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{card.scale}</div>
      {card.rows.length > 0 && (
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "2px 10px", margin: 0, fontSize: T.micro }}>
          {card.rows.map(([k, v]) => [
            <dt key={`k-${k}`} style={{ color: SC.muted }}>{k}</dt>,
            <dd key={`v-${k}`} style={{ margin: 0, color: SC.text, fontFamily: MONO }}>{v}</dd>,
          ])}
        </dl>
      )}
    </div>
  );
}

function MassList({ plan, picked, pick }) {
  const most = Math.max(...plan.rows.map((r) => r.share));
  return (
    <div role="group" aria-label={plan.massHeading} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {plan.rows.map((r) => (
        <button key={r.key} type="button" data-dd-row={r.key} data-dd-row-basis={r.basis} aria-pressed={picked === r.key}
          onClick={() => pick(picked === r.key ? null : r.key)}
          style={{ display: "grid", gridTemplateColumns: "118px 1fr 74px 46px", alignItems: "center", gap: 8, padding: "3px 6px", cursor: "pointer",
                   background: picked === r.key ? SC.inset : "transparent", border: `1px solid ${picked === r.key ? ACC : "transparent"}`, borderRadius: 6,
                   fontFamily: SANS, fontSize: T.label, color: SC.text, textAlign: "left" }}>
          <span>{r.label}</span>
          <span style={{ height: 10, borderRadius: 4, width: `${(100 * r.share) / most}%`, minWidth: 3, ...fill(r.colour, r.basis === "declared") }} />
          <span style={{ fontFamily: MONO, textAlign: "right" }}>{r.value}</span>
          <span style={{ fontFamily: MONO, textAlign: "right", color: SC.muted }}>{r.shareText}</span>
        </button>
      ))}
    </div>
  );
}

/* ── The 3D view: fetched once there is a design to show. ── */
function DetailView({ plan, flight, build, buildStep, load, airframe, kit, dark, see, apart, names, picked, pick }) {
  const hostRef = useRef(null), labelRef = useRef(null), apiRef = useRef(null);
  const [state, setState] = useState("loading");
  const latest = useRef(null);
  latest.current = { plan, flight, build, buildStep, load, airframe, kit, dark, see, apart, names, picked, pick };
  const record = () => { const api = apiRef.current; if (api && hostRef.current) hostRef.current.dataset.ddScene = JSON.stringify(api.state()); };

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let cancelled = false, canvas = null;
    import("./inside-scene.js").then((mod) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      canvas.setAttribute("aria-label", "The sized drone in 3D: drag to turn, scroll or pinch to zoom, tap a part");
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        const api = mod.mountInside({ canvas, labelLayer: labelRef.current, airframe: L.airframe, kit: L.kit, labels: L.plan.labels, dark: L.dark,
          onPick: (k) => latest.current.pick(k) });
        api.setSeeThrough(L.see); api.setPullApart(L.apart); api.setNames(L.names); api.select(L.picked);
        api.setFlight(L.flight?.flow ?? null, L.flight?.tags ?? []);
        api.setBuild(L.build ?? null); api.setBuildStep(L.buildStep); api.setLoad(L.load ?? null);
        apiRef.current = api; setState("ready"); record();
      } catch (e) { setState(`unavailable: ${e.message}`); }
    }).catch((e) => setState(`unavailable: ${e.message}`));
    const ro = window.ResizeObserver ? new window.ResizeObserver(() => apiRef.current?.resize()) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    return () => { cancelled = true; ro?.disconnect(); apiRef.current?.dispose(); apiRef.current = null; canvas?.remove(); };
  }, []);
  const labelsKey = JSON.stringify(plan.labels);
  useEffect(() => { if (apiRef.current) { apiRef.current.setDesign(airframe, kit, plan.labels); apiRef.current.setSeeThrough(see);
    apiRef.current.setPullApart(apart); apiRef.current.setNames(names); apiRef.current.select(picked); record(); } }, [airframe, kit, labelsKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiRef.current?.setSeeThrough(see); record(); }, [see]);
  useEffect(() => { apiRef.current?.setPullApart(apart); record(); }, [apart]);
  useEffect(() => { apiRef.current?.setNames(names); record(); }, [names]);
  useEffect(() => { apiRef.current?.select(picked); record(); }, [picked]);
  useEffect(() => { apiRef.current?.setDark(dark); record(); }, [dark]);
  const flightKey = JSON.stringify(flight);
  useEffect(() => { apiRef.current?.setFlight(flight?.flow ?? null, flight?.tags ?? []); record(); }, [flightKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* Build it: the plan's steps, then the step; the scene's record is taken again once the step's parts are in. */
  const buildKey = JSON.stringify(build);
  useEffect(() => {
    apiRef.current?.setBuild(build ?? null); apiRef.current?.setBuildStep(buildStep); record();
    const t = setTimeout(record, 1000 * BUILD_TIMING.bringInS + 200);
    return () => clearTimeout(t);
  }, [buildKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    apiRef.current?.setBuildStep(buildStep); record();
    const t = setTimeout(record, 1000 * BUILD_TIMING.bringInS + 200);
    return () => clearTimeout(t);
  }, [buildStep]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* Load a part: the plan's beam for the scene to bend and colour. */
  const loadKey = JSON.stringify(load);
  useEffect(() => { apiRef.current?.setLoad(load ?? null); record(); }, [loadKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={hostRef} data-dd-stage={state} style={{ position: "relative", height: 420, minWidth: 0, borderRadius: 10, overflow: "hidden",
      border: `1px solid ${SC.border}`, background: SC.inset }}>
      <div ref={labelRef} />
      {state !== "ready" && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: T.label, color: SC.muted, padding: S.md, textAlign: "center" }}>
          {state === "loading" ? "Loading the 3D view…" : `The 3D view is ${state}.`}
        </div>
      )}
      <div style={{ position: "absolute", left: 8, bottom: 8, fontSize: T.micro, color: SC.muted, background: SC.panel, border: `1px solid ${SC.border}`,
        borderRadius: 4, padding: "2px 6px", pointerEvents: "none" }}>{flight ? `Drag to turn · scroll or pinch to zoom · ${flight.flow.slowLabel}`
          : build || load ? "Drag to turn · scroll or pinch to zoom" : "Drag to turn · scroll or pinch to zoom · tap a part"}</div>
    </div>
  );
}

/* ── Estimate flight: the side panel ── */
function TipBox({ active, payload }) {
  if (!active || !payload?.length) return null;
  return <div style={{ background: SC.panelSolid, border: `1px solid ${SC.border}`, borderRadius: 4, padding: "3px 8px", fontSize: T.micro, color: SC.text }}>{payload[0].payload.tip}</div>;
}
function FlightChart({ fp, setExtra }) {
  const tick = { fontSize: T.micro, fill: SC.muted };
  return (
    <div data-dd-chart="" role="img" aria-label={fp.ariaChart} style={{ height: 230 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={fp.chart} margin={{ top: 10, right: 12, bottom: 22, left: 0 }}
          onClick={(e) => { const kg = e?.activePayload?.[0]?.payload?.kg; if (kg != null) setExtra(kg); }}>
          <CartesianGrid stroke={SC.border} strokeDasharray="2 3" vertical={false} />
          <XAxis dataKey="x" type="number" domain={[0, "dataMax"]} ticks={fp.xTicks} tickFormatter={fp.xFmt} tick={tick} stroke={SC.border}
            label={{ value: fp.chartX, position: "insideBottom", offset: -14, fill: SC.muted, fontSize: T.micro }} />
          <YAxis type="number" domain={[0, fp.yMax]} ticks={fp.yTicks} tickFormatter={fp.yFmt} tick={tick} stroke={SC.border} width={36}
            label={{ value: fp.chartY, angle: -90, position: "insideLeft", style: { textAnchor: "middle" }, fill: SC.muted, fontSize: T.micro }} />
          <Tooltip content={<TipBox />} cursor={{ stroke: SC.subtle, strokeWidth: 1 }} isAnimationActive={false} />
          <Area type="monotone" dataKey="band" stroke="none" fill={SC.accent} fillOpacity={0.16} isAnimationActive={false} />
          <ReferenceLine y={fp.missionMin} stroke={SC.subtle} strokeDasharray="5 4"
            label={{ value: fp.missionLabel, position: "insideBottomLeft", fill: SC.subtle, fontSize: T.micro }} />
          {fp.chartTwLost != null && (
            <ReferenceLine x={fp.chartTwLost} stroke={SC.caution} strokeDasharray="3 3"
              label={{ value: fp.twLostLabel, position: fp.twLostPosition, fill: SC.subtle, fontSize: T.micro }} />
          )}
          <Line type="monotone" dataKey="best" stroke={SC.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
          <ReferenceLine x={fp.chartAt} stroke={SC.accent} strokeOpacity={0.5} />
          <ReferenceDot x={fp.chartAt} y={fp.chartAtMin} r={5} fill={SC.accent} stroke={SC.panelSolid} strokeWidth={2} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
function FlightSide({ fp, setExtra }) {
  const note = { fontSize: T.micro, color: SC.muted, lineHeight: 1.5 };
  if (!fp.ready) return <div data-dd-notice={fp.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{fp.text}</div>;
  return (
    <div data-dd-flight="" style={{ display: "flex", flexDirection: "column", gap: S.sm }}>
      <div data-dd-conditions="" style={note}>{fp.conditions}</div>
      <div data-dd-hero="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.1 }}>{fp.hero}</div>
      <div data-dd-band="" style={{ fontSize: T.label, color: SC.muted }}>{fp.band} · {fp.allUp}</div>
      <div style={{ display: "grid", gridTemplateColumns: "96px 1fr 100px", alignItems: "center", gap: S.sm }}>
        <label htmlFor="dd-extra" style={{ fontSize: T.label, color: SC.text }}>Extra weight</label>
        <input id="dd-extra" data-dd-extra="" type="range" min={0} max={fp.maxExtraKg} step={fp.stepKg} value={fp.extraKg} aria-valuetext={fp.extraLabel}
          onChange={(e) => setExtra(Number(e.target.value))} style={{ width: "100%", accentColor: ACC }} />
        <output htmlFor="dd-extra" style={{ fontSize: T.label, fontFamily: MONO, color: SC.muted, textAlign: "right", whiteSpace: "nowrap" }}>{fp.extraLabel}</output>
      </div>
      <FlightChart fp={fp} setExtra={setExtra} />
      <div data-dd-band-note="" style={note}>{fp.band_note}</div>
      <div role="list" aria-label="What to watch" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {fp.warnings.map(([k, text], i) => (
          <div key={i} role="listitem" data-dd-flag={k} style={{ borderLeft: `3px solid ${FLAG[k][1]}`, background: SC.inset, borderRadius: 4, padding: "4px 8px",
            fontSize: T.label, color: SC.text, lineHeight: 1.45 }}><b>{FLAG[k][0]}.</b> {text}</div>
        ))}
      </div>
      <dl data-dd-reads="" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "3px 10px", margin: 0, fontSize: T.label }}>
        {fp.reads.map((r) => [
          <dt key={`v-${r.key}`} data-dd-read={r.key} style={{ fontFamily: MONO, fontWeight: 700, color: SC.text, textAlign: "right" }}>{r.value}</dt>,
          <dd key={`l-${r.key}`} style={{ margin: 0, color: SC.muted }}>{r.label}</dd>,
        ])}
      </dl>
      <div data-dd-flow-note="" style={note}>{fp.flowNote}</div>
      <div data-dd-resize="" style={note}>{fp.resize}</div>
    </div>
  );
}

/* ── Build it: the side panel ── */
function BuildSide({ bp, at, go, playing, setPlaying }) {
  const note = { fontSize: T.micro, color: SC.muted, lineHeight: 1.5 };
  if (!bp.ready) return <div data-dd-notice={bp.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{bp.text}</div>;
  const st = bp.steps[at], last = bp.count - 1;
  const btn = (on) => ({ ...chip(on), minWidth: 64 });
  const onKey = (e) => {
    if (e.target?.type === "range") return;
    if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); go(at + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); go(at - 1); }
  };
  return (
    <div data-dd-build={st.key} onKeyDown={onKey} style={{ display: "flex", flexDirection: "column", gap: S.sm }}>
      <div data-dd-step-of="" style={kicker()}>{bp.headings[at]}</div>
      <div data-dd-step-title="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{st.title}</div>
      <div data-dd-step-text="" style={{ fontSize: T.body, color: SC.text, lineHeight: 1.55 }}>{st.text}</div>
      {st.flags.length > 0 && (
        <div role="list" aria-label="What to watch" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {st.flags.map(([k, text], i) => (
            <div key={i} role="listitem" data-dd-flag={k} style={{ borderLeft: `3px solid ${FLAG[k][1]}`, background: SC.inset, borderRadius: 4, padding: "4px 8px",
              fontSize: T.label, color: SC.text, lineHeight: 1.45 }}><b>{FLAG[k][0]}.</b> {text}</div>
          ))}
        </div>
      )}
      <div data-dd-tools="" style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ ...kicker(), marginRight: 4 }}>Tools</span>
        {st.toolNames.length ? st.toolNames.map((t) => <span key={t} data-dd-tool="" style={{ fontSize: T.micro, padding: "2px 8px", borderRadius: 10,
          border: `1px solid ${SC.border}`, color: SC.text }}>{t}</span>) : <span data-dd-tool="none" style={{ fontSize: T.micro, color: SC.muted }}>No tools</span>}
      </div>
      <div data-dd-from="" style={note}>{st.fromText}</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" data-dd-back="" disabled={at === 0} onClick={() => { setPlaying(false); go(at - 1); }} style={btn(false)}>Back</button>
        <button type="button" data-dd-play={playing ? "on" : "off"} aria-pressed={playing} onClick={() => { if (!playing && at === last) go(0); setPlaying(!playing); }}
          style={btn(playing)}>{playing ? "Pause" : "Play"}</button>
        <button type="button" data-dd-next="" disabled={at === last} onClick={() => { setPlaying(false); go(at + 1); }} style={btn(false)}>Next</button>
        <input id="dd-step" data-dd-scrub="" type="range" min={1} max={bp.count} step={1} value={at + 1} aria-label="Build step" aria-valuetext={`${bp.headings[at]}: ${st.title}`}
          onChange={(e) => { setPlaying(false); go(Number(e.target.value) - 1); }} style={{ flex: "1 1 120px", accentColor: ACC }} />
      </div>
      <ol aria-label="The build, step by step" style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
        {bp.steps.map((x, i) => (
          <li key={x.key}>
            <button type="button" data-dd-step={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}
              onClick={() => { setPlaying(false); go(i); }}
              style={{ width: "100%", display: "grid", gridTemplateColumns: "26px 1fr", gap: 6, textAlign: "left", padding: "2px 6px", cursor: "pointer",
                background: i === at ? SC.inset : "transparent", border: `1px solid ${i === at ? ACC : "transparent"}`, borderRadius: 6,
                fontFamily: SANS, fontSize: T.label, color: i < at ? SC.muted : SC.text }}>
              <span style={{ fontFamily: MONO }}>{i < at ? "✓" : x.n}</span><span>{x.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <details data-dd-all-tools="">
        <summary style={{ fontSize: T.label, color: SC.text, cursor: "pointer" }}>{bp.toolsHeading}</summary>
        <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: T.label, color: SC.text, lineHeight: 1.6 }}>
          {bp.tools.map((t) => <li key={t.key}>{t.name}</li>)}
        </ul>
      </details>
    </div>
  );
}

/* ── Load a part: the side panel ── */
function LoadSide({ lp, set }) {
  const note = { fontSize: T.micro, color: SC.muted, lineHeight: 1.5 };
  if (!lp.ready) return <div data-dd-notice={lp.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{lp.text}</div>;
  const big = { fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.1, display: "block" };
  return (
    <div data-dd-load={lp.caseKey} style={{ display: "flex", flexDirection: "column", gap: S.sm }}>
      <div data-dd-load-title="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{lp.title}</div>
      <div data-dd-load-sub="" style={note}>{lp.sub}</div>
      <div role="group" aria-label="Load case" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {lp.cases.map(([k, name]) => <button key={k} type="button" data-dd-case={k} aria-pressed={lp.caseKey === k} onClick={() => set.caseKey(k)} style={chip(lp.caseKey === k)}>{name}</button>)}
      </div>
      <div data-dd-case-note="" style={{ fontSize: T.label, color: SC.text, lineHeight: 1.5 }}>{lp.caseNote}</div>
      {lp.gear && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "grid", gridTemplateColumns: "118px 1fr 70px", alignItems: "center", gap: S.sm }}>
            <label htmlFor="dd-give" style={{ fontSize: T.label, color: SC.text }}>Landing gear give</label>
            <input id="dd-give" data-dd-give="" type="range" min={lp.gear.min} max={lp.gear.max} step={lp.gear.step} value={lp.gear.value} aria-valuetext={lp.gear.label}
              onChange={(e) => set.gearGiveMm(Number(e.target.value))} style={{ width: "100%", accentColor: ACC }} />
            <output htmlFor="dd-give" style={{ fontSize: T.label, fontFamily: MONO, color: SC.muted, textAlign: "right", whiteSpace: "nowrap" }}>{lp.gear.label}</output>
          </div>
          <div data-dd-give-note="" style={note}>{lp.gear.note}</div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: S.sm }}>
        <div data-dd-big="share" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.4 }}><strong style={big}>{lp.bigShare}</strong>{lp.bigShareLabel}</div>
        <div data-dd-big="factor" data-dd-meets={lp.meets ? "yes" : "no"} style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.4 }}><strong style={big}>{lp.bigFactor}</strong>{lp.bigFactorLabel}</div>
      </div>
      <div role="list" aria-label="What the check says" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {lp.flags.map(([k, text], i) => (
          <div key={i} role="listitem" data-dd-flag={k} style={{ borderLeft: `3px solid ${FLAG[k][1]}`, background: SC.inset, borderRadius: 4, padding: "4px 8px",
            fontSize: T.label, color: SC.text, lineHeight: 1.45 }}><b>{FLAG[k][0]}.</b> {text}</div>
        ))}
      </div>
      <dl data-dd-reads="" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "3px 10px", margin: 0, fontSize: T.label }}>
        {lp.reads.map((r) => [
          <dt key={`v-${r.key}`} data-dd-read={r.key} style={{ fontFamily: MONO, fontWeight: 700, color: SC.text, textAlign: "right" }}>{r.value}</dt>,
          <dd key={`l-${r.key}`} style={{ margin: 0, color: SC.muted }}>{r.label}</dd>,
        ])}
      </dl>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" data-dd-weak={lp.weakOn ? "on" : "off"} aria-pressed={lp.weakOn} onClick={() => set.weak(!lp.weakOn)} style={chip(lp.weakOn)}>Find the weak point</button>
        <span style={{ ...kicker(), marginLeft: 4 }}>Bend shown</span>
        <div role="group" aria-label="Bend shown" style={{ display: "flex", gap: 4 }}>
          {lp.bendChoices.map(([k, name]) => <button key={k} type="button" data-dd-bend={k} aria-pressed={lp.bend === k} onClick={() => set.bend(k)} style={chip(lp.bend === k)}>{name}</button>)}
        </div>
      </div>
      {lp.weakOn && <div data-dd-weak-text="" style={{ fontSize: T.label, color: SC.text }}>{lp.weakText}</div>}
      <div style={kicker()}>Stress colours</div>
      <div role="group" aria-label="Stress colours" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {lp.colourChoices.map(([k, name]) => <button key={k} type="button" data-dd-colour={k} aria-pressed={lp.colour === k} onClick={() => set.colour(k)} style={chip(lp.colour === k)}>{name}</button>)}
      </div>
      <div data-dd-ramp="" aria-hidden="true" style={{ height: 10, borderRadius: 4, background: lp.rampCss, border: `1px solid ${SC.border}` }} />
      <div style={{ ...note, display: "flex", justifyContent: "space-between", gap: S.sm }}><span>{lp.rampLow}</span><span data-dd-ramp-high="">{lp.rampHigh}</span></div>
      <div data-dd-faces="" style={note}>{lp.faces}</div>
      <div data-dd-tube-note="" style={note}>{lp.tubeNote}</div>
      <div data-dd-rules-note="" style={note}>{lp.rulesNote}</div>
      <div data-dd-not-counted="" style={note}>{lp.notCounted}</div>
    </div>
  );
}

export function DroneDetailPanel({ design, airframe, kit, dark, initialMode = DETAIL_MODES[0][0] }) {
  const { system } = useUnitSystem();
  const plan = useMemo(() => insidePlan(design, airframe, system), [design, airframe, system]);
  const [see, setSee] = useState(INSIDE_DEFAULTS.seeThrough);
  const [apart, setApart] = useState(INSIDE_DEFAULTS.pullApart);
  const [names, setNames] = useState(INSIDE_DEFAULTS.names);
  const [picked, setPicked] = useState(null);
  const [mode, setMode] = useState(initialMode);
  const [extra, setExtra] = useState(0);
  const fp = useMemo(() => (mode === "flight" ? flightPlan(design, airframe, system, extra) : null), [mode, design, airframe, system, extra]);
  const flight = fp?.ready ? { flow: fp.flow, tags: fp.tags } : null;
  const bp = useMemo(() => (mode === "build" ? buildPlan(design, airframe, system) : null), [mode, design, airframe, system]);
  const [step, setStep] = useState(0), [playing, setPlaying] = useState(false);
  const at = bp?.ready ? Math.max(0, Math.min(step, bp.count - 1)) : 0;
  const build = bp?.ready ? { steps: bp.steps.map(({ key, adds, focus, one, spin, solder, tags }) => ({ key, adds, focus, one, spin, solder, tags })), motorTags: bp.motorTags } : null;
  /* Play: each step's parts come in, the step holds, then the next; it stops at the last step and when the view changes. */
  useEffect(() => {
    if (!playing || !bp?.ready) return undefined;
    if (at >= bp.count - 1) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setStep(at + 1), 1000 * (BUILD_TIMING.bringInS + BUILD_TIMING.holdS));
    return () => clearTimeout(t);
  }, [playing, at, bp?.ready, bp?.count]);
  useEffect(() => { if (mode !== "build") setPlaying(false); }, [mode]);
  const [lcase, setLcase] = useState(LOAD_DEFAULTS.caseKey), [give, setGive] = useState(LOAD_DEFAULTS.gearGiveMm);
  const [bend, setBend] = useState(LOAD_DEFAULTS.bend), [colour, setColour] = useState(LOAD_DEFAULTS.colour), [weak, setWeak] = useState(LOAD_DEFAULTS.weak);
  const lp = useMemo(() => (mode === "load" ? loadPlan(design, airframe, system, { caseKey: lcase, gearGiveMm: give, bend, colour, weak }) : null),
    [mode, design, airframe, system, lcase, give, bend, colour, weak]);
  const load = lp?.ready ? lp.scene : null;

  if (!plan.ready) return (
    <Panel title={DETAIL_TITLE} onSave={false}>
      <div data-dd-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
    </Panel>
  );
  const card = picked ? plan.cards[picked] ?? null : null;
  return (
    <Panel title={DETAIL_TITLE} onSave={false}>
      <div data-drone-detail={mode} style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div style={{ display: "flex", alignItems: "center", gap: S.sm, flexWrap: "wrap" }}>
          {DETAIL_MODES.length > 1
            ? <div role="tablist" aria-label="Drone in detail: views" style={{ display: "flex", gap: 4 }}>
                {DETAIL_MODES.map(([k, name]) => <button key={k} type="button" role="tab" data-dd-mode={k} aria-selected={mode === k} onClick={() => setMode(k)} style={chip(mode === k)}>{name}</button>)}
              </div>
            : <span style={kicker()}>{DETAIL_MODES[0][1]}</span>}
        </div>
        {mode === "inside" && <div data-dd-title="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.title}</div>}
        <div style={{ display: "flex", gap: S.md, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            <DetailView plan={plan} flight={flight} build={build} buildStep={at} load={load} airframe={airframe} kit={kit} dark={dark} see={see} apart={apart} names={names} picked={picked} pick={setPicked} />
          </div>
          {mode === "flight" ? (
          <div style={{ flex: "1 1 320px", minWidth: 0 }}><FlightSide fp={fp} setExtra={setExtra} /></div>
          ) : mode === "build" ? (
          <div style={{ flex: "1 1 320px", minWidth: 0 }}><BuildSide bp={bp} at={at} go={(i) => setStep(Math.max(0, Math.min(bp.count - 1, i)))} playing={playing} setPlaying={setPlaying} /></div>
          ) : mode === "load" ? (
          <div style={{ flex: "1 1 320px", minWidth: 0 }}><LoadSide lp={lp} set={{ caseKey: setLcase, gearGiveMm: setGive, bend: setBend, colour: setColour, weak: setWeak }} /></div>
          ) : (
          <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: S.sm }}>
            <Slider id="dd-see" label="See through" value={see} set={setSee} />
            <Slider id="dd-apart" label="Pull apart" value={apart} set={setApart} />
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: T.label, color: SC.text }}>
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} style={{ accentColor: ACC }} /> Show part names in the view
            </label>
            <PartCard card={card} />
            <div style={{ ...kicker(), marginTop: 4 }}>{plan.massHeading}</div>
            <MassList plan={plan} picked={picked} pick={setPicked} />
            <div data-dd-legend="" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{plan.legend}</div>
          </div>
          )}
        </div>
        <div data-dd-caveat="" role="note" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{mode === "flight" && fp?.ready ? fp.caveat : mode === "build" && bp?.ready ? bp.caveat : mode === "load" && lp?.ready ? lp.caveat : plan.caveat}</div>
      </div>
    </Panel>
  );
}
