import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceDot,
  ReferenceLine,
} from "recharts";
import { KPI, Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { capabilitiesFor, resolveTailType } from "../engine/configuration.js";
import { smPct, smText, smColour } from "../lib/wing-borne.js";
import { numberAxis, niceSpan, labelRows, rowLabel, rowsMargin } from "../ui/axis-ticks.js";
import { vtailModel, spaced, DEFLECTION_LIMIT_DEG, CHORD_BAND, GAMMA_INPUT, BETA_TRIM_DEG, CY_BETA } from "../lib/vtail-plots.js";

/* Tab 7 — VTail.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
/* ── THE WING-POSITION DIAGNOSIS, WHEREVER THE TAIL TAB LANDS ─────────
   autoPositionWing solves for the wing station that produces targetSM. When
   it cannot it does the right thing - rebuilds at the station the user asked
   for and returns wingPosConverged:false with wingPosReason, a written
   account of why: a target above the attainable peak, or an SM curve that
   jumps across the target discontinuously because the sizing loop lands on a
   different branch either side of the crossing.

   Nothing rendered any of it. The fields were registered in provenance.js and
   read by no component, so the tool computed a full explanation and threw it
   away, while the Static Margin card went on advertising a target the wing
   had never been positioned to.

   SM is NOT monotonic in wing station - moving the wing aft carries the CG
   aft but shortens the tail arm, so it peaks and falls - which is why
   "unreachable" is a real answer rather than a solver failure, and why the
   best attainable margin belongs beside it.

   This lives in one component because the tab has TWO bodies, a conventional
   fin-and-stabilator and a V-tail, and putting it in one of them is how it
   would come to be shown on some aircraft and not others. */
function WingPositionNotice({ SR }) {
  if (SR?.wingPosConverged !== false || !SR?.wingPosReason) return null;
  return (
    <div role="status" data-wing-pos="unreachable"
      style={{padding:"10px 14px",borderRadius:6,background:SC.panel,
        border:`1px solid ${SC.amber}`,borderLeft:`4px solid ${SC.amber}`,
        fontSize:11,color:SC.text,lineHeight:1.6}}>
      <div style={{fontWeight:700,color:SC.amber,marginBottom:4}}>
        The wing was not auto-positioned
      </div>
      <div>{SR.wingPosReason}</div>
      <div style={{marginTop:4,color:SC.muted}}>
        The geometry here is built at the wing station you set, not at a solved one,
        so the static margin shown is what that station gives.
      </div>
    </div>
  );
}

/* The subtitle of a static-margin card must not advertise a target the wing
   was never positioned to reach. */
function smTargetSub(SR, params) {
  const t = ((params.targetSM ?? 0.15) * 100).toFixed(0);
  if (SR?.wingPosConverged !== false) return `target ${t}%`;
  return `target ${t}% NOT reached`
    + (SR.wingPosBestSM != null ? ` — best attainable ${(SR.wingPosBestSM * 100).toFixed(1)}%` : "");
}

/* ── CONVENTIONAL TAIL: FIN + ALL-MOVING STABILATOR ───────────────────
   RAVEN's layout, which the hybrid carries. It was being shown the V-tail
   panel below -- dihedral sweeps, ruddervator area, ruddervator trim and an
   SVG of a V-tail -- none of which this aircraft has. The tab LABEL already
   switched on the tail type (App.jsx renders "Fin & Stabilator"); the CONTENT
   did not, so the heading said one aircraft and the body described another.

   The numbers here were already being computed and simply never displayed:
   finArea/finSpan/finAR/finSweep and stabArea/stabSpan/stabAR/stabSweep are
   in the sizing result for every layout, and Sv_eff/Sh_eff are the same two
   areas. Tail volume coefficients are formed here from displayed quantities
   in their textbook definitions rather than read from a field, so the
   formula is visible next to the number. */
function ConventionalTail({ SR, U, params }) {
  const Vh = (SR.stabArea * SR.lv) / (SR.Swing * SR.MAC);
  const Vv = (SR.finArea * SR.lv) / (SR.Swing * SR.bWing);
  const row = (a, b) => [a, b];
  const geo = [
    ["Area", `${U.area(SR.stabArea)} ${U.areaU}`, `${U.area(SR.finArea)} ${U.areaU}`],
    ["Span", `${U.len(SR.stabSpan)} ${U.lenU}`, `${U.len(SR.finSpan)} ${U.lenU}`],
    ["Aspect ratio", SR.stabAR?.toFixed(2), SR.finAR?.toFixed(2)],
    ["Root chord", `${U.len(SR.stabRootChord)} ${U.lenU}`, `${U.len(SR.finRootChord)} ${U.lenU}`],
    ["Tip chord", `${U.len(SR.stabTipChord)} ${U.lenU}`, `${U.len(SR.finTipChord)} ${U.lenU}`],
    ["MAC", `${U.len(SR.stabMAC)} ${U.lenU}`, `${U.len(SR.finMAC)} ${U.lenU}`],
    ["Sweep", `${SR.stabSweep?.toFixed(1)}°`, `${SR.finSweep?.toFixed(1)}°`],
  ];
  const th = { textAlign: "left", padding: "6px 10px", color: SC.muted,
               fontSize: 11, borderBottom: `1px solid ${SC.border}` };
  const td = { padding: "6px 10px", fontSize: 12,
               fontFamily: "IBM Plex Mono,monospace", borderBottom: `1px solid ${SC.border}` };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 10 }}>
        <KPI label="Stabilator Area" value={U.area(SR.stabArea)} unit={U.areaU} color={SC.amber}
             sub="all-moving horizontal surface"/>
        <KPI label="Fin Area" value={U.area(SR.finArea)} unit={U.areaU} color={SC.blue}
             sub="single vertical surface"/>
        <KPI label="Tail Moment Arm lv" value={U.len(SR.lv)} unit={U.lenU} color={SC.teal}
             sub="wing AC to tail AC"/>
        {/* THE SUBTITLE MUST NOT CLAIM A TARGET THE WING NEVER REACHED.
            autoPositionWing solves for the station that produces targetSM, and
            when it cannot it does the right thing: it rebuilds at the station
            the user asked for and returns wingPosConverged:false alongside
            wingPosReason, a written diagnosis of WHY - target above the
            attainable peak, or an SM curve that jumps across the target
            discontinuously. Nothing rendered any of it. So this card read
            "target 15%" under a margin that was never positioned to 15%, and
            the one explanation the tool had computed was dead text.
            SM is not monotonic in wing station - moving the wing aft carries
            the CG aft but shortens the tail arm, so it peaks and falls - which
            is why "unreachable" is a real outcome rather than a solver
            failure, and why the best attainable margin is worth showing. */}
        <KPI label="Static Margin" value={smPct(SR.SM)} unit="% MAC"
             color={smColour(SR.SM, SR, SC)}
             sub={smTargetSub(SR, params)}/>
        <KPI label="Tail Group Mass" value={U.mass(SR.tailWeightConventional)} unit={U.massU}
             color={SC.purple} sub="fin + stabilator"/>
      </div>

      <WingPositionNotice SR={SR}/>

      <Panel title="Fin and stabilator geometry">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}></th><th style={th}>Stabilator</th><th style={th}>Fin</th></tr></thead>
          <tbody>
            {geo.map(([k, a, b]) => (
              <tr key={k}>
                <td style={{ ...td, color: SC.muted, fontFamily: "inherit" }}>{k}</td>
                <td style={td}>{a}</td><td style={td}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="Tail volume coefficients">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 10 }}>
          <KPI label="Horizontal Vh" value={Vh.toFixed(4)} unit="" color={SC.amber}
               sub="S_stab · l_v / (S_w · MAC)"/>
          <KPI label="Vertical Vv" value={Vv.toFixed(4)} unit="" color={SC.blue}
               sub="S_fin · l_v / (S_w · b)"/>
        </div>
        <div style={{ marginTop: 10, fontSize: 11, color: SC.muted, lineHeight: 1.55 }}>
          This layout carries a <strong>single fin and an all-moving stabilator</strong>, which is
          RAVEN's arrangement. It therefore has no dihedral angle to optimise and no
          ruddervators: pitch comes from the all-moving stabilator and yaw from the rudder,
          as two separate surfaces rather than one pair working differentially. The V-tail
          panel — dihedral sweep, ruddervator area and ruddervator trim — is shown only for
          the layouts that actually have one.
        </div>
      </Panel>
    </div>
  );
}

/* One V-tail plot. Every axis is a number axis and every mark is inside it;
   a vertical mark's label stands above the plot, on a row of its own where
   two would touch; the dot is the sized design. */
const PLOT_PX = 160;   // the plot area these charts get on a narrow window
function TailChart({ TTP, data, height = 180, x, xLabel, y, yLabel, lines, marks = [], limit, dot, legend }) {
  const fit = labelRows(marks, x.domain[0], x.domain[1], PLOT_PX);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{top:marks.length?rowsMargin(fit.n):8,right:10+fit.padR,left:0,bottom:18}}>
        <CartesianGrid {...chartGrid()}/>
        <XAxis dataKey="x" {...x} tick={{fontSize:10,fill:SC.muted}}
          label={{value:xLabel,position:"insideBottom",offset:-8,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
        <YAxis {...y} tick={{fontSize:10,fill:SC.muted}}
          label={{value:yLabel,angle:-90,position:"insideLeft",style:{textAnchor:"middle"},offset:12,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
        <Tooltip {...TTP} labelFormatter={(v)=>`${xLabel} ${+Number(v).toFixed(2)}`}
          formatter={(v,n)=>[(lines.find(l=>l.name===n)??lines[0]).text(v),n]}/>
        {limit!=null&&<ReferenceLine y={limit} stroke={SC.red} strokeDasharray="3 2"
          label={{value:`${limit}° limit`,fill:SC.muted,fontSize:9,position:"insideTopRight"}}/>}
        {marks.map((m,i)=><ReferenceLine key={m.text} x={m.x} stroke={m.col} strokeDasharray="3 2"
          label={rowLabel(m.text,SC.muted,m.fontSize,fit.rows[i])}/>)}
        {lines.map(l=><Line key={l.key} isAnimationActive={false} type="monotone" dataKey={l.key} stroke={l.col}
          strokeWidth={2} dot={false} name={l.name}/>)}
        {dot&&<ReferenceDot x={dot.x} y={dot.y} r={4} fill={SC.amber} stroke={SC.panel} strokeWidth={2}/>}
        {legend&&<Legend iconSize={8} wrapperStyle={{fontSize:10,color:SC.muted}} {...chartLegend()}/>}
      </LineChart>
    </ResponsiveContainer>
  );
}

/* The five V-tail plots' data, axes and marks, from lib/vtail-plots.js. */
function tailPlots(SR, params, U) {
  const M = vtailModel(SR, params), lim = DEFLECTION_LIMIT_DEG, pLim = SR.delta_rv_deg < 0 ? -lim : lim;
  const gIn = M.gammaIn, gB = M.built;
  const [gLo, gHi] = [Math.min(GAMMA_INPUT[0], gIn, Math.floor(gB)), Math.max(GAMMA_INPUT[1], gIn, Math.ceil(gB))];
  const mark = (x, text, col) => ({ x, text, col, fontSize: 9 });
  const same = Math.abs(gIn - gB) < 0.05;
  const angles = same ? [mark(gB, `built ${gB.toFixed(1)}°`, SC.green)]
    : [mark(gB, `built ${gB.toFixed(1)}°`, SC.green), mark(gIn, `input ${gIn}°`, SC.amber)];
  const curve = (xs, f) => xs.map((x) => ({ x, v: f(x) }));
  const yOf = (d, ...more) => numberAxis(...niceSpan([0, ...d.map((r) => r.v), ...more], 1, 4), 1, 4);
  const deg = (v) => `${v.toFixed(2)}°`;

  const split = spaced(10, 90, 80).map((x) => ({ x, pitch: 100 * Math.cos(x * Math.PI / 180) ** 2, yaw: 100 * Math.sin(x * Math.PI / 180) ** 2 }));
  const area = curve(spaced(gLo, gHi, 100, gB, gIn), M.areaAt);
  const pitch = curve(spaced(gLo, gHi, 100, gB, gIn), (g) => M.pitchDeg(g));
  const yaw = curve(spaced(0, 10, 50, BETA_TRIM_DEG), (b) => M.yawDeg(b));
  const cf = SR.rvChordFrac * 100, req = SR.rvChordRequired == null ? null : SR.rvChordRequired * 100;
  const chord = curve(spaced(CHORD_BAND[0] * 100, CHORD_BAND[1] * 100, 60, cf), (c) => M.pitchDeg(gB, c / 100));
  return { M,
    split: { data: split, x: numberAxis(10, 90, 1, 4), xLabel: "Γ (°)", y: numberAxis(0, 100, 1, 5), yLabel: "%", marks: angles, legend: true, height: 190,
      lines: [{ key: "pitch", col: SC.blue, name: "Pitch cos²Γ", text: (v) => `${v.toFixed(1)}%` }, { key: "yaw", col: SC.red, name: "Yaw sin²Γ", text: (v) => `${v.toFixed(1)}%` }] },
    area: { data: area, x: numberAxis(gLo, gHi, 1, 5), xLabel: "Γ (°)", height: 190, marks: angles,
      y: numberAxis(...niceSpan([0, ...area.map((r) => r.v), SR.Svt_total], U.areaK, 4), U.areaK, 4), yLabel: U.areaU, dot: { x: gB, y: SR.Svt_total },
      lines: [{ key: "v", col: SC.amber, name: "Both panels", text: (v) => `${U.area(v)} ${U.areaU}` }] },
    pitch: { data: pitch, x: numberAxis(gLo, gHi, 1, 5), xLabel: "Γ built (°)", y: yOf(pitch, pLim, SR.delta_rv_deg), yLabel: "δ (°)", limit: pLim,
      marks: angles, dot: { x: gB, y: SR.delta_rv_deg }, lines: [{ key: "v", col: SC.blue, name: "δ pitch", text: deg }] },
    yaw: { data: yaw, x: numberAxis(0, 10, 1, 5), xLabel: "β (°)", y: yOf(yaw, lim, SR.delta_yaw_rv_deg), yLabel: "δ (°)", limit: lim,
      marks: [mark(BETA_TRIM_DEG, `β = ${BETA_TRIM_DEG}°`, SC.amber)], dot: { x: BETA_TRIM_DEG, y: SR.delta_yaw_rv_deg }, lines: [{ key: "v", col: SC.teal, name: "δ yaw", text: deg }] },
    chord: { data: chord, x: numberAxis(CHORD_BAND[0] * 100 - 5, CHORD_BAND[1] * 100, 1, 5), xLabel: "Ruddervator chord (% of tail chord)", y: yOf(chord, pLim, SR.delta_rv_deg), yLabel: "δ (°)", limit: pLim,
      marks: [...(req != null && Math.abs(req - cf) > 0.05 ? [mark(req, `least ${req.toFixed(0)} %`, SC.green)] : []), mark(cf, `set ${cf.toFixed(0)} %`, SC.amber)],
      dot: { x: cf, y: SR.delta_rv_deg }, lines: [{ key: "v", col: SC.green, name: "δ pitch", text: deg }] } };
}

export function VTailTab(ctx) {
  const { SR, TTP, U, params, tab } = ctx;
  /* WHICH TAIL THIS AIRCRAFT ACTUALLY HAS. resolveTailType, the same
     answer App.jsx uses for the tab's label and the engine sizes, so the
     heading, the body and the numbers cannot disagree again. */
  const cap = capabilitiesFor(params.configType, params.nPropHover);
  if (resolveTailType(params, cap) === "conventional")
    return <ConventionalTail SR={SR} U={U} params={params}/>;
  const T = tailPlots(SR, params, U), lim = DEFLECTION_LIMIT_DEG;
  const built = T.M.built.toFixed(1), both = Math.abs(SR.delta_rv_deg) + Math.abs(SR.delta_yaw_rv_deg);
  const cap_ = {fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:4};
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <WingPositionNotice SR={SR}/>
                {/* KPI row */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:10}}>
                  <KPI label="Total V-Tail Area" value={U.area(SR.Svt_total)} unit={U.areaU} color={SC.amber}
                    sub={`Each panel: ${U.area(SR.Svt_panel)} ${U.areaU}`}/>
                  <KPI label="Tail / Wing Area" value={(SR.tailWingRatio*100).toFixed(1)} unit="%"
                    color={SR.tailWingRatio>=0.20&&SR.tailWingRatio<=0.55?SC.green:SC.red}
                    sub="Check: 20–55%"/>
                  <KPI label="Optimal Dihedral Γ" value={SR.vtGamma_opt} unit="°" color={SC.teal}
                    sub={`Built at ${built}° · input ${params.vtGamma}°`}/>
                  <KPI label="Static Margin (w/ Vtail)" value={smPct(SR.SM_vt)} unit="% MAC"
                    color={smColour(SR.SM_vt, SR, SC)}
                    sub={`Baseline: ${smText(SR.SM)} · ${smTargetSub(SR, params)}`}/>
                  <KPI label="Ruddervator Area" value={U.area(SR.Srv)} unit={`${U.areaU}/panel`} color={SC.blue}
                    sub={`${(SR.rvChordFrac*100).toFixed(0)}% chord`}/>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  {/* Panel Geometry */}
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.12em",
                        fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                        Panel Geometry
                      </div>
                      {[["Panel span",`${U.len(SR.bvt_panel)} ${U.lenU}`],["Root chord",`${U.len(SR.Cr_vt)} ${U.lenU}`],
                        ["Tip chord",`${U.len(SR.Ct_vt)} ${U.lenU}`],["MAC",`${U.len(SR.MAC_vt)} ${U.lenU}`],
                        ["LE sweep",`${SR.sweep_vt}°`],["Taper ratio",SR.vtTaper.toFixed(2)],
                        ["Airfoil","symmetric, NACA 4-digit"],["t/c",`${(SR.vtTC*100).toFixed(1)}%`],
                        ["Tail moment arm lv",`${U.len(SR.lv)} ${U.lenU}`],["Ruddervator / panel",`${U.area(SR.Srv)} ${U.areaU}`],
                        ["Fuselage length / span",`${SR.fusSpanRatio}`],
                      ].map(([k,v],i)=>(
                        <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"4px 0",borderBottom:`1px solid #0f131a`}}>
                          <span style={{fontSize:10,color:SC.muted}}>{k}</span>
                          <span style={{fontSize:10,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace",fontWeight:600}}>{v}</span>
                        </div>
                      ))}
                    </div>
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.12em",
                        fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                        Weight & Drag
                      </div>
                      {[["V-tail total mass",`${U.mass(SR.Wvt_total)} ${U.massU}`],
                        ["V-tail CD₀ contrib.",`${SR.CD0vt.toFixed(5)}`],
                        ["Ruddervator trim δ",`${SR.delta_rv_deg}°`],
                      ].map(([k,v],i)=>(
                        <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"4px 0",borderBottom:`1px solid #0f131a`}}>
                          <span style={{fontSize:10,color:SC.muted}}>{k}</span>
                          <span style={{fontSize:10,color:SC.teal,fontFamily:"'IBM Plex Mono',monospace",fontWeight:600}}>{v}</span>
                        </div>
                      ))}
                    </div>
                    {/* SVG schematic — below Weight & Drag, beside Control Authority */}
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.12em",
                        fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                        Rear View Schematic
                      </div>
                      <svg viewBox="-110 -95 220 130" width="100%" height={160} style={{overflow:"visible"}}>
                        <circle cx={0} cy={0} r={12} fill={SC.inset} stroke={SC.dim} strokeWidth={1.5}/>
                        <text x={0} y={4} textAnchor="middle" fill={SC.muted} fontSize={7} fontFamily="IBM Plex Mono,monospace">fus</text>
                        {(()=>{
                          const gr=T.M.built*Math.PI/180;
                          const panelLen=65;
                          const x2l=-(panelLen*Math.cos(gr)), y2l=-(panelLen*Math.sin(gr));
                          const x2r= (panelLen*Math.cos(gr)), y2r=-(panelLen*Math.sin(gr));
                          const chordScale=SR.Cr_vt*12;
                          return(<>
                            <line x1={0} y1={0} x2={x2l} y2={y2l} stroke={SC.amber} strokeWidth={2.5} strokeLinecap="round"/>
                            <polygon points={`${x2l},${y2l} ${x2l-chordScale*0.2},${y2l-4} ${x2l+chordScale*0.6},${y2l-4} ${x2l+chordScale*0.4},${y2l}`}
                              fill={SC.amber} opacity={0.25} stroke={SC.amber} strokeWidth={0.5}/>
                            <line x1={0} y1={0} x2={x2r} y2={y2r} stroke={SC.amber} strokeWidth={2.5} strokeLinecap="round"/>
                            <polygon points={`${x2r},${y2r} ${x2r-chordScale*0.6},${y2r-4} ${x2r+chordScale*0.2},${y2r-4} ${x2r-chordScale*0.4},${y2r}`}
                              fill={SC.amber} opacity={0.25} stroke={SC.amber} strokeWidth={0.5}/>
                            <path d={`M ${28*Math.cos(Math.PI-gr)},${-28*Math.sin(Math.PI-gr)} A 28 28 0 0 1 ${28*Math.cos(gr)},${-28*Math.sin(gr)}`}
                              fill="none" stroke={SC.teal} strokeWidth={1} strokeDasharray="3 2"/>
                            <text x={0} y={-31} textAnchor="middle" fill={SC.teal} fontSize={10} fontFamily="IBM Plex Mono,monospace">Γ={built}°</text>
                            <text x={0} y={-43} textAnchor="middle" fill={SC.green} fontSize={9} fontFamily="IBM Plex Mono,monospace">built</text>
                            <text x={x2l-3} y={y2l-7} textAnchor="middle" fill={SC.amber} fontSize={8} fontFamily="IBM Plex Mono,monospace">{U.len(SR.bvt_panel)} {U.lenU}</text>
                            <text x={x2r+3} y={y2r-7} textAnchor="middle" fill={SC.amber} fontSize={8} fontFamily="IBM Plex Mono,monospace">{U.len(SR.bvt_panel)} {U.lenU}</text>
                            <line x1={-85} y1={0} x2={85} y2={0} stroke={SC.inset} strokeWidth={1} strokeDasharray="4 3"/>
                            <line x1={0} y1={-85} x2={0} y2={18} stroke={SC.inset} strokeWidth={1} strokeDasharray="4 3"/>
                            <text x={87} y={4} fill={SC.dim} fontSize={7} fontFamily="IBM Plex Mono,monospace">H</text>
                            <text x={2} y={-87} fill={SC.dim} fontSize={7} fontFamily="IBM Plex Mono,monospace">V</text>
                          </>);
                        })()}
                      </svg>
                    </div>
                  </div>
                  {/* Dihedral trade chart + effectiveness */}
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.12em",
                        fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                        Dihedral Angle Trade — Intrinsic Effectiveness &amp; Required Area
                      </div>
                      {/* Two-panel layout: left = effectiveness curves, right = area cost */}
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                        <div>
                          <div style={cap_}>Authority split (fixed panel)</div>
                          <TailChart TTP={TTP} {...T.split}/>
                        </div>
                        <div>
                          <div style={cap_}>Area of both panels: {U.area(SR.Svt_total)} {U.areaU} built</div>
                          <TailChart TTP={TTP} {...T.area}/>
                        </div>
                      </div>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginTop:4,padding:"3px 6px",background:SC.inset,borderRadius:3}}>
                        Left: intrinsic authority split for fixed panel area (cos²Γ + sin²Γ = 1, always bounded).
                        Right: area of both panels that meets Sh_req and Sv_req at dihedral Γ, least where they meet.
                        {T.M.atOptimum?" The tail is built there.":" The tail is built at the dihedral input."}
                      </div>
                    </div>
                    {/* Control Authority checks */}
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.12em",
                        fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                        Control Authority vs Requirement
                      </div>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6,padding:"4px 6px",background:SC.inset,borderRadius:4}}>
                        Sh_eff = S·cos²Γ &nbsp;|&nbsp; Sv_eff = S·sin²Γ &nbsp;|&nbsp; S both panels, Γ {built}° as built
                      </div>
                      {[
                        ["Sh_req (pitch needed)",`${U.area(SR.Sh_req)} ${U.areaU}`,"—",SC.muted],
                        ["Sv_req (yaw needed)",`${U.area(SR.Sv_req)} ${U.areaU}`,"—",SC.muted],
                        ["Panel area (per side)",`${U.area(SR.Svt_panel)} ${U.areaU}`,SR.governs_pitch?"↑ pitch governs":"↑ yaw governs",SC.amber],
                        ["Sh_eff = S·cos²Γ",`${U.area(SR.Sh_eff)} ${U.areaU}`,`${(SR.pitch_ratio*100).toFixed(0)}% of req.`,SR.pitch_ratio>=1?SC.green:SC.red],
                        ["Sv_eff = S·sin²Γ",`${U.area(SR.Sv_eff)} ${U.areaU}`,`${(SR.yaw_ratio*100).toFixed(0)}% of req.`,SR.yaw_ratio>=1?SC.green:SC.red],
                        ["Pitch authority",SR.pitch_ratio>=1?"Sufficient":"Insufficient","",SR.pitch_ratio>=1?SC.green:SC.red],
                        ["Yaw authority",SR.yaw_ratio>=1?"Sufficient":"Insufficient","",SR.yaw_ratio>=1?SC.green:SC.red],
                        ["Combined authority",`${(SR.ruddervator_combined_auth*100).toFixed(0)}%`,"√(p²+y²)",SC.teal],
                        ["Updated SM (V-tail NP)",smText(SR.SM_vt, 1, "% MAC"),"",smColour(SR.SM_vt, SR, SC)],
                        ["Trim δ ruddervator (pitch)",`${SR.delta_rv_deg}°`,"symmetric",SC.muted],
                        ["Trim δ ruddervator (yaw)",`${SR.delta_yaw_rv_deg}°`,"differential",SC.muted],
                      ].map(([k,v,s,col],i)=>(
                        <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 0",borderBottom:`1px solid #0f131a`}}>
                          <span style={{fontSize:10,color:SC.muted}}>{k}</span>
                          <div style={{textAlign:"right"}}>
                            <span style={{fontSize:10,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:600}}>{v}</span>
                            {s&&<div style={{fontSize:9,color:"#4b5563",fontFamily:"'IBM Plex Mono',monospace"}}>{s}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                {/* ──── Ruddervator Deflection Angle Plots ──── */}
                <Panel title="Ruddervator Deflection Analysis">
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10}}>
                    <div>
                      <div style={cap_}>Pitch trim δ of a tail built at Γ (both surfaces together)</div>
                      <TailChart TTP={TTP} {...T.pitch}/>
                    </div>
                    <div>
                      <div style={cap_}>Yaw trim δ against sideslip β (surfaces opposed)</div>
                      <TailChart TTP={TTP} {...T.yaw}/>
                    </div>
                    <div>
                      <div style={cap_}>Pitch trim δ against ruddervator chord</div>
                      <TailChart TTP={TTP} {...T.chord}/>
                    </div>
                  </div>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginTop:6,lineHeight:1.5}}>
                    The sizing's own relations, NACA TR-823 eq. (17): tail built and trimmed at Γ {built}°; the vee needs cos Γ of the equivalent elevator's travel in pitch and sin Γ of the rudder's in yaw.
                    Pitch trim carries the section's pitching moment alone; the CG's arm and the tail's incidence are not in it.
                    Yaw uses an assumed side-force slope of {CY_BETA.toFixed(2)} per radian.
                  </div>
                  <div style={{display:"flex",gap:18,marginTop:8,padding:"5px 8px",background:SC.inset,borderRadius:4,flexWrap:"wrap"}}>
                    {[
                      ["Pitch trim δ",`${SR.delta_rv_deg}°`,SC.blue,"both together, cruise"],
                      ["Yaw trim δ",`${SR.delta_yaw_rv_deg}°`,SC.teal,`opposed, β = ${BETA_TRIM_DEG}°`],
                      /* one panel carries both: NACA Report 823 (1945), p. 242 */
                      ["Both on one panel",`${both.toFixed(2)}°`,SC.text,"pitch + yaw"],
                      ["Travel limit",`±${lim}°`,SC.muted,"downward elevator, Scholz ch. 9"],
                      ["Pitch",Math.abs(SR.delta_rv_deg)<=lim?"Within limit":"Exceeds",Math.abs(SR.delta_rv_deg)<=lim?SC.green:SC.red,""],
                      ["Pitch + yaw",both<=lim?"Within limit":"Exceeds",both<=lim?SC.green:SC.red,""],
                    ].map(([l,v,col,sub])=>(
                      <div key={l} style={{display:"flex",flexDirection:"column",gap:1}}>
                        <span style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{l}</span>
                        <span style={{fontSize:11,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{v}</span>
                        {sub&&<span style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{sub}</span>}
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>
            
  );
}
