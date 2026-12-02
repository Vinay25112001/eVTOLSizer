import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import {
  Area,
  LineChart,
  Line,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { useEffect, useRef, useState } from "react";
import { KPI, Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { numberAxis } from "../ui/axis-ticks.js";
import { runSizing } from "../engine.js";
import { engineInputs } from "../lib/designfile.js";
import { sweepJobs, sweepRow, sweepKey, TOL_EXPS, TW_POINTS } from "../lib/convergence-sweeps.js";
import { smText, smColour, wingSpeed, NO_VALUE } from "../lib/wing-borne.js";

/* Tab 8 — Convergence.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function ConvergenceTab(ctx) {
  const { SR, TTP, U, params, set, tab, customAFData } = ctx;
  /* The tolerance and T/W sweeps are FULL sizing runs of this engine, one per
     point (src/lib/convergence-sweeps.js), so they run on demand, one point
     per tick so the page stays responsive. */
  const [sw, setSw] = useState(null);
  const [busy, setBusy] = useState(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const key = sweepKey(params);
  const fresh = sw && sw.key === key ? sw : null;
  const nJobs = TOL_EXPS.length + TW_POINTS.length;
  const runSweep = () => {
    const jobs = sweepJobs(params);
    const rows = [];
    setBusy(1);
    const step = (i) => {
      if (!alive.current) return;
      if (i >= jobs.length) {
        setSw({ key, tol: rows.filter((r) => r.kind === "tol"), tw: rows.filter((r) => r.kind === "tw") });
        setBusy(0);
        return;
      }
      let R = null;
      try { R = runSizing(engineInputs(jobs[i].params, customAFData ?? null)); } catch { R = null; }
      rows.push(sweepRow(jobs[i], R));
      setBusy(i + 2);
      setTimeout(() => step(i + 1), 0);
    };
    setTimeout(() => step(0), 0);
  };
  /* What the solver did, in the words of what it did. A run that left at the
     mass ceiling after 4 passes used to be told it had hit the 600-pass cap,
     and its last mass was drawn in green as "Converged". */
  const closed = SR.r2Converged !== false && !SR.r2Diverged;
  const stopped = closed ? "" : SR.mtowCeilingHit
    ? `stopped at the ${U.mass(SR.mtowCeilingKg)} ${U.massU} mass ceiling` : "hit the 600-iteration cap";
  const endStroke = closed ? SC.green : SC.red;
  const tolText = `${(SR.tol * U.massK).toExponential(1)} ${U.massU}`;
  const residuals = SR.convData.filter((d) => d.logResidual != null)
    .map((d) => ({ ...d, logResidual: +(d.logResidual + Math.log10(U.massK)).toFixed(4) }));
  const tolRef = fresh ? fresh.tol.find((r) => r.exp === -10 && !r.failed) : null;
  const sweepButton = (
    <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",margin:"4px 0 10px"}}>
      <button type="button" onClick={runSweep} disabled={busy>0}
        style={{background:busy?SC.dim:SC.advisory,color:SC.bg,border:"none",borderRadius:6,padding:"8px 16px",
          fontWeight:600,cursor:busy?"wait":"pointer",fontSize:12}}>
        {busy?`Sizing ${Math.min(busy,nJobs)} of ${nJobs}…`:fresh?"Run the sweeps again":"Run the sweeps"}
      </button>
      <span style={{color:SC.muted,fontSize:11}}>
        {nJobs} full sizing runs of this engine, one per point{sw&&!fresh?" · the inputs changed since the last run":""}
      </span>
    </div>
  );
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                  <KPI label="Round 1 MTOW" value={U.mass(SR.MTOW1)} unit={U.massU} color={SC.muted}/>
                  <KPI label={closed?"Converged MTOW":"Last MTOW, not converged"} value={U.mass(SR.MTOW)} unit={U.massU} color={endStroke}/>
                  <KPI label={`R2 Iters @ ε=10^${params.convTolExp}`} value={SR.itersR2} unit="" color={endStroke} sub={closed?"✓ converged":`✗ ${stopped}`}/>
                  <KPI label="Installed T/W" value={params.twRatio.toFixed(2)} unit="" color={params.twRatio>=1.0&&params.twRatio<=1.4?SC.green:SC.amber} sub={`Phov = ${U.power(SR.Phov)} ${U.powerU}`}/>
                </div>

                {!closed&&(
                  <div style={{background:`${SC.red}18`,border:`1px solid ${SC.red}55`,borderRadius:6,padding:"10px 14px",fontSize:11,color:SC.red}}>
                    ⚠ The R2 loop {stopped} after {SR.itersR2} iterations without reaching 0.01·W·ε = {tolText}. {SR.mtowCeilingHit?"The mass kept growing, so this design has no solution below the ceiling that the loop could find.":"A design whose residual is still falling is close to a solution the loop ran out of room to reach; one whose residual is rising has no solution to reach."}
                  </div>
                )}

                {/* T/W insight banner */}
                <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 16px",display:"flex",gap:16,flexWrap:"wrap",alignItems:"center"}}>
                  <div>
                    <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.12em",marginBottom:3}}>THRUST-TO-WEIGHT ANALYSIS</div>
                    <div style={{fontSize:11,color:SC.text,lineHeight:1.6}}>
                      At T/W = <span style={{color:SC.amber,fontWeight:700}}>{params.twRatio.toFixed(2)}</span>, installed hover thrust = <span style={{color:SC.blue,fontWeight:700}}>{(params.twRatio*SR.MTOW*9.80665/1000).toFixed(1)} kN</span> → hover power = <span style={{color:SC.blue,fontWeight:700}}>{U.power(SR.Phov)} {U.powerU}</span>.
                      Round 1 gives <span style={{color:SC.muted,fontWeight:700}}>{U.mass(SR.MTOW1)} {U.massU}</span>. {closed?<>Round 2 converges to <span style={{color:SC.green,fontWeight:700}}>{U.mass(SR.MTOW)} {U.massU}</span>, <span style={{color:SC.amber,fontWeight:700}}>{((SR.MTOW/SR.MTOW1-1)*100).toFixed(1)}%</span> from it.</>:<>Round 2 did not converge: it {stopped}.</>}
                    </div>
                  </div>
                </div>

                {/* Tolerance control */}
                <div style={{background:SC.panel,border:`1px solid ${"#22d3ee"}44`,borderRadius:8,padding:"14px 18px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.12em",marginBottom:8}}>CONVERGENCE TOLERANCE CONTROL</div>
                  <div style={{display:"flex",alignItems:"center",gap:20,flexWrap:"wrap"}}>
                    <div style={{flex:1,minWidth:220}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                        <span style={{fontSize:11,color:SC.text}}>ε = 10<sup>{params.convTolExp}</sup> → threshold 0.01·W·ε = <span style={{color:"#22d3ee",fontWeight:700,fontFamily:"'IBM Plex Mono',monospace"}}>{tolText}</span></span>
                        <span style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>Range: 10⁻¹ → 10⁻¹⁰</span>
                      </div>
                      <input type="range" min={-10} max={-1} step={1} value={params.convTolExp}
                        onChange={evt=>set("convTolExp")(+evt.target.value)}
                        style={{width:"100%",accentColor:"#22d3ee",cursor:"pointer"}}/>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:9,color:SC.muted,marginTop:2}}>
                        <span>10⁻¹⁰ (tightest)</span><span>10⁻¹ (loosest)</span>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:12}}>
                      {[["R1 Iters",SR.itersR1,"#22d3ee"],["R2 Iters",SR.itersR2,closed?SC.amber:SC.red],["Total",SR.itersR1+SR.itersR2,endStroke]].map(([l,v,c])=>(
                        <div key={l} style={{textAlign:"center",minWidth:60}}>
                          <div style={{fontSize:22,fontWeight:800,color:c,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1}}>{v}</div>
                          <div style={{fontSize:9,color:SC.muted,marginTop:2}}>{l}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <Panel title={`MTOW Convergence History — Actual Run at ε = 10^${params.convTolExp} (${SR.itersR2} R2 iters${closed?"":`, ${stopped}`})`} ht={280} onSave={true}>
                  <ResponsiveContainer width="100%" height={230}>
                    <LineChart data={SR.convData} margin={{top:8,right:20,left:0,bottom:16}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="iter" tick={{fontSize:11,fill:SC.muted}} label={{value:"Iteration",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis tick={{fontSize:11,fill:SC.muted}} tickFormatter={v=>U.mass(v)} label={{value:`MTOW (${U.massU})`,angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v,n)=>[`${U.mass(v)} ${U.massU}`,n]}/>
                      <ReferenceLine y={SR.MTOW1} stroke={SC.muted} strokeDasharray="4 3" label={{value:`R1: ${U.mass(SR.MTOW1)} ${U.massU}`,fill:SC.muted,fontSize:10,position:"insideTopLeft"}}/>
                      <Line isAnimationActive={false} type="monotone" dataKey="MTOW" stroke={SC.amber} strokeWidth={2} dot={{r:3,fill:SC.amber}} name={`MTOW (${U.massU})`}/>
                      <ReferenceLine y={SR.MTOW} stroke={endStroke} strokeDasharray="4 3" label={{value:`${closed?"Converged":"Not converged, last mass"}: ${U.mass(SR.MTOW)} ${U.massU}`,fill:endStroke,fontSize:11,position:closed?"insideTopRight":"insideTopLeft",offset:8}}/>
                    </LineChart>
                  </ResponsiveContainer>
                </Panel>

                <Panel title="Energy Convergence History" ht={255} onSave={true}>
                  <ResponsiveContainer width="100%" height={205}>
                    <LineChart data={SR.convData.filter(d=>d.Energy!=null)} margin={{top:8,right:20,left:0,bottom:16}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="iter" tick={{fontSize:11,fill:SC.muted}} label={{value:"Iteration",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis tick={{fontSize:11,fill:SC.muted}} label={{value:"Total Energy (kWh)",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <Tooltip {...TTP} {...chartTooltip()}/>
                      <Line isAnimationActive={false} type="monotone" dataKey="Energy" stroke={SC.teal} strokeWidth={2} dot={{r:3,fill:SC.teal}} name="Energy (kWh)"/>
                      <ReferenceLine y={SR.Etot} stroke={endStroke} strokeDasharray="4 3" label={{value:closed?"Converged":"Not converged, last pass",fill:endStroke,fontSize:11,position:closed?"insideTopRight":"insideTopLeft",offset:8}}/>
                    </LineChart>
                  </ResponsiveContainer>
                </Panel>

                {/* Residual log plot */}
                <Panel title={`Residual Convergence — log₁₀(|ΔW₀|) per Iteration  [threshold 0.01·W·ε = ${tolText}]`} ht={270} onSave={true}>
                  <div style={{fontSize:10,color:SC.muted,marginBottom:4,paddingLeft:4}}>
                    Each bar is log₁₀ of the difference between the mass an iteration gives and the mass it was given. Round 2 has converged when a bar is below the <span style={{color:"#22d3ee"}}>ε threshold line</span>; that bar is the last one.
                  </div>
                  <ResponsiveContainer width="100%" height={205}>
                    <ComposedChart data={residuals} margin={{top:8,right:20,left:5,bottom:16}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="iter" tick={{fontSize:11,fill:SC.muted}} label={{value:"Iteration",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis tick={{fontSize:11,fill:SC.muted}} label={{value:`log₁₀(|ΔW₀| ${U.massU})`,angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v,n)=>[`10^${v.toFixed(2)} ${U.massU}`,n]}/>
                      {/* the line sits at the threshold as APPLIED. It used to sit at the raw
                          exponent, which was the same number only while tol was absolute. */}
                      <ReferenceLine y={+Math.log10(SR.tol*U.massK).toFixed(4)} stroke={SC.advisory} strokeDasharray="4 3"
                        label={{value:`0.01·W·ε`,fill:SC.advisory,fontSize:10,position:"insideBottomLeft"}}/>
                      <Bar isAnimationActive={false} dataKey="logResidual" fill={SC.amber} opacity={0.8} name="log₁₀(|ΔW|)" radius={[2,2,0,0]}/>
                    </ComposedChart>
                  </ResponsiveContainer>
                </Panel>

                {/* Tolerance sweep table */}
                <Panel title="Tolerance Sensitivity Sweep — All 10 Levels">
                  <div style={{fontSize:10,color:SC.muted,marginBottom:4,paddingLeft:4,lineHeight:1.6}}>
                    Each row is a full sizing run at that tolerance, everything else as on screen, so the row at the current ε is this design.
                  </div>
                  {sweepButton}
                  {fresh&&(
                  <table style={{width:"100%",borderCollapse:"collapse",fontSize:11,fontFamily:"'IBM Plex Mono',monospace"}}>
                    <thead>
                      <tr style={{borderBottom:`1px solid ${SC.border}`}}>
                        {["Tolerance",`R1 Iters`,"R2 Iters","Total",`MTOW (${U.massU})`,`ΔM vs 1e-10`].map(hdr=>(
                          <th key={hdr} style={{padding:"5px 8px",color:SC.muted,fontWeight:600,textAlign:"right",fontSize:10}}>{hdr}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fresh.tol.map((d,i)=>{
                        const isActive=d.exp===params.convTolExp;
                        if(d.failed) return(
                          <tr key={i} style={{borderBottom:`1px solid ${SC.border}22`}}>
                            <td style={{padding:"5px 8px",color:SC.text,textAlign:"right"}}>1e{d.value}</td>
                            <td colSpan={5} style={{padding:"5px 8px",color:SC.red,textAlign:"right"}}>no converged design</td>
                          </tr>);
                        const delta=tolRef?Math.abs((d.MTOW-tolRef.MTOW)*1000):NaN;
                        return(
                          <tr key={i} style={{borderBottom:`1px solid ${SC.border}22`,background:isActive?`${"#22d3ee"}18`:"transparent"}}>
                            <td style={{padding:"5px 8px",color:isActive?"#22d3ee":SC.text,fontWeight:isActive?700:400,textAlign:"right"}}>{d.tol}{isActive?" ◄":""}</td>
                            <td style={{padding:"5px 8px",color:"#22d3ee",textAlign:"right"}}>{d.R1iters}</td>
                            <td style={{padding:"5px 8px",color:SC.amber,textAlign:"right"}}>{d.R2iters}</td>
                            <td style={{padding:"5px 8px",color:isActive?SC.green:SC.text,fontWeight:isActive?700:400,textAlign:"right"}}>{d.totalIters}</td>
                            <td style={{padding:"5px 8px",color:isActive?"#22d3ee":SC.green,fontWeight:isActive?700:400,textAlign:"right"}}>{U.mass(d.MTOW)}{d.converged?"":" (cap hit)"}</td>
                            <td style={{padding:"5px 8px",color:!Number.isFinite(delta)?SC.muted:delta<1?SC.green:delta<100?SC.amber:SC.red,textAlign:"right"}}>{!Number.isFinite(delta)?"—":delta<0.01?"< 0.01":delta.toFixed(2)} g</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  )}
                </Panel>

                {/* T/W vs MTOW Trade Chart */}
                <Panel title={`T/W Ratio vs MTOW — Round 1 vs Round 2 at T/W = ${params.twRatio.toFixed(2)}`} ht={fresh?360:150} onSave={true}>
                  <div style={{fontSize:10,color:SC.muted,marginBottom:6,paddingLeft:4,lineHeight:1.6}}>
                    Each point is a full sizing run at that installed T/W. T/W reaches the mass through the lift motors' rating: hovering at T/W times the weight needs (T/W)<sup>1.5</sup> of hover power (momentum theory), and that is a rating the motors must carry.
                    Where another sizing condition already demands more, the rating, and so the MTOW, does not move with T/W; the table names the condition that sets it.
                    Round 1 sizes on energy only and does not see T/W. Current T/W = <span style={{color:SC.amber,fontWeight:700}}>{params.twRatio.toFixed(2)}</span>.
                  </div>
                  {sweepButton}
                  {fresh&&(
                  <ResponsiveContainer width="100%" height={255}>
                    <ComposedChart data={fresh.tw.filter(d=>!d.failed)} margin={{top:5,right:20,left:0,bottom:20}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="tw" {...numberAxis(Math.min(params.twRatio,...fresh.tw.map(d=>d.tw)),Math.max(params.twRatio,...fresh.tw.map(d=>d.tw)),1,6)} tick={{fontSize:11,fill:SC.muted}}
                        label={{value:"Installed T/W Ratio",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis tick={{fontSize:11,fill:SC.muted}} tickFormatter={v=>U.mass(v)}
                        label={{value:`MTOW (${U.massU})`,angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:12,fill:SC.muted}}
                        domain={['auto','auto']} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v,n)=>[`${U.mass(v)} ${U.massU}`,n]}/>
                      <Legend iconSize={9} wrapperStyle={{fontSize:12,color:SC.muted,paddingTop:4}} {...chartLegend()}/>
                      <ReferenceLine x={params.twRatio} stroke={SC.amber} strokeWidth={2}
                        label={{value:`Current T/W=${params.twRatio.toFixed(2)}`,fill:SC.amber,fontSize:10,position:"insideTopRight"}}/>
                      <Line isAnimationActive={false} type="monotone" dataKey="R1" stroke={SC.muted} strokeWidth={2} strokeDasharray="6 3"
                        dot={{r:3,fill:SC.muted}} name="Round 1 – Energy Only"/>
                      <Line isAnimationActive={false} type="monotone" dataKey="R2" stroke={SC.green} strokeWidth={2.5}
                        dot={(props)=>{
                          const {cx,cy,payload}=props;
                          const isActive=Math.abs(payload.tw-params.twRatio)<0.01;
                          return <circle key={cx} cx={cx} cy={cy} r={isActive?7:3} fill={isActive?SC.amber:SC.green} stroke={isActive?SC.amber:"none"}/>;
                        }}
                        name="Round 2 – Dual-Constraint"/>
                    </ComposedChart>
                  </ResponsiveContainer>
                  )}
                </Panel>

                {/* T/W detailed table */}
                <Panel title="T/W Sensitivity Table — Round 1 vs Round 2 MTOW">
                  {!fresh&&<div style={{fontSize:10,color:SC.muted,paddingLeft:4}}>Run the sweeps above to fill this table.</div>}
                  {fresh&&(
                  <table style={{width:"100%",borderCollapse:"collapse",fontSize:11,fontFamily:"'IBM Plex Mono',monospace"}}>
                    <thead>
                      <tr style={{borderBottom:`1px solid ${SC.border}`}}>
                        {["T/W",`R1 MTOW (${U.massU})`,`R2 MTOW (${U.massU})`,`ΔM (${U.massU})`,"Δ% vs R1",`Hover power, 1 g (${U.powerU})`,"Motor rating set by"].map(hdr=>(
                          <th key={hdr} style={{padding:"5px 8px",color:SC.muted,fontWeight:600,textAlign:"right",fontSize:10}}>{hdr}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fresh.tw.map((d,i)=>{
                        const isActive=Math.abs(d.value-params.twRatio)<0.01;
                        if(d.failed) return(
                          <tr key={i} style={{borderBottom:`1px solid ${SC.border}22`}}>
                            <td style={{padding:"5px 8px",color:SC.text,textAlign:"right"}}>{d.value.toFixed(2)}</td>
                            <td colSpan={6} style={{padding:"5px 8px",color:SC.red,textAlign:"right"}}>no converged design</td>
                          </tr>);
                        const delta=d.R2-d.R1;
                        const pct=((d.R2/d.R1-1)*100);
                        return(
                          <tr key={i} style={{borderBottom:`1px solid ${SC.border}22`,background:isActive?`${SC.amber}18`:"transparent"}}>
                            <td style={{padding:"5px 8px",color:isActive?SC.amber:SC.text,fontWeight:isActive?700:400,textAlign:"right"}}>{d.tw.toFixed(2)}{isActive?" ◄ current":""}</td>
                            <td style={{padding:"5px 8px",color:SC.muted,textAlign:"right"}}>{U.mass(d.R1)}</td>
                            <td style={{padding:"5px 8px",color:isActive?SC.amber:SC.green,fontWeight:isActive?700:400,textAlign:"right"}}>{U.mass(d.R2)}</td>
                            <td style={{padding:"5px 8px",color:SC.amber,textAlign:"right"}}>{delta>=0?"+":""}{U.mass(delta)}</td>
                            <td style={{padding:"5px 8px",color:pct>20?SC.red:pct>10?SC.amber:SC.green,textAlign:"right"}}>{pct>=0?"+":""}{Number.isFinite(pct)?pct.toFixed(1):"—"}%</td>
                            <td style={{padding:"5px 8px",color:SC.blue,textAlign:"right"}}>{U.power(d.Phov)}</td>
                            <td style={{padding:"5px 8px",color:SC.muted,textAlign:"right",fontSize:10}}>{d.motorSizedBy??"—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  )}
                </Panel>

                <Panel title={closed?"Final Converged Design Summary — All Sections":"Design Summary — Not Converged, Not a Result"}>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6}}>
                    {[["MTOW",`${U.mass(SR.MTOW)} ${U.massU}`,SC.amber],["Empty Wt",`${U.mass(SR.Wempty)} ${U.massU}`,SC.amber],
                      ["Battery",`${U.mass(SR.Wbat)} ${U.massU}`,SC.amber],["Payload",`${U.mass(params.payload)} ${U.massU}`,SC.amber],
                      ["Hover Pwr",`${U.power(SR.Phov)} ${U.powerU}`,SC.blue],["Climb Pwr",`${U.power(SR.Pcl)} ${U.powerU}`,SC.blue],
                      ["Cruise Pwr",`${U.power(SR.Pcr)} ${U.powerU}`,SC.blue],["Total E",`${SR.Etot} kWh`,SC.teal],
                      ["Pack E",`${SR.PackkWh} kWh`,SC.teal],["Wing Area",`${U.area(SR.Swing)} ${U.areaU}`,SC.green],
                      ["Wing Span",`${U.len(SR.bWing)} ${U.lenU}`,SC.green],["MAC",`${U.len(SR.MAC)} ${U.lenU}`,SC.green],
                      ["Actual L/D",SR.LDact,SC.green],["Airfoil",SR.selAF.name,SC.green],
                      ...[["Vstall",SR.Vstall],["Va",SR.VA]].map(([k,v])=>[k,wingSpeed(v)==null?NO_VALUE:`${U.speed(v)} ${U.speedU}`,"#8b5cf6"]),
                      ["Rotor Diam",`${U.len(SR.Drotor)} ${U.lenU}`,"#f97316"],["Tip Mach",SR.TipMach,"#f97316"],
                      ["T/W hover",SR.TW_hover.toFixed(3),SC.amber],["T/W cruise",SR.TW_cruise.toFixed(3),SC.teal],
                      ["SM",smText(SR.SM),smColour(SR.SM,SR,SC)],
                      ["Mach",SR.Mach,SR.Mach<0.45?SC.green:SC.amber],
                    ].map(([k,v,col],i)=>(
                      <div key={i} style={{background:SC.bg,borderRadius:4,padding:"6px 8px",borderLeft:`2px solid ${col}44`}}>
                        <div style={{fontSize:7,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:1}}>{k}</div>
                        <div style={{fontSize:10,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{v}</div>
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>
            
  );
}
