import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
} from "recharts";
import { KPI, Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { DragPie } from "../panels/charts.jsx";
import { zeroLiftAngleRad } from "../engine/naca.js";
import { parsePastedPolar } from "../lib/custom-polar.js";
import { isComputedSection } from "../lib/section-polar.js";
import { SectionFlowPanel } from "../panels/SectionFlowPanel.jsx";
import { WingLatticePanel } from "../panels/WingLatticePanel.jsx";
import { WingletPanel } from "../panels/WingletPanel.jsx";
import { useEffect, useState } from "react";

/* Tab 2 — WingAero.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function WingAeroTab(ctx) {
  const { SR, TTP, U, customAFData, customAFError, customAirfoilInput, params, setCustomAFData, setCustomAFError, setCustomAirfoilInput, tab } = ctx;
  /* The section's t/c, typed: a polar holds no thickness (CHG-089, N-206). A section computed in the
     app (CHG-090) has its t/c measured from its coordinates, so it does not fill the typed box. */
  const computedAF = isComputedSection(customAFData);
  const [tcText, setTcText] = useState(() => (customAFData?.tc != null && !computedAF ? String(customAFData.tc) : ""));
  useEffect(() => { if (customAFData?.tc != null && !computedAF) setTcText(String(customAFData.tc)); }, [customAFData?.tc, computedAF]);
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                  <KPI label="Wing Area" value={U.area(SR.Swing)} unit={U.areaU}/><KPI label="Wing Span" value={U.len(SR.bWing)} unit={U.lenU}/>
                  <KPI label="MAC" value={U.len(SR.MAC)} unit={U.lenU}/><KPI label="LE Sweep" value={SR.sweep} unit="°"/>
                  <KPI label="Root Chord" value={U.len(SR.Cr_)} unit={U.lenU}/><KPI label="Tip Chord" value={U.len(SR.Ct_)} unit={U.lenU}/>
                  <KPI label="Wing Loading" value={U.wl(SR.WL)} unit={U.wlU}/><KPI label="Reynolds ×10⁶" value={(SR.Re_/1e6).toFixed(2)} unit=""/>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <Panel title="CD₀ Breakdown (Raymer Buildup)" ht={265} onSave={true}>
                    <DragPie SR={SR} SC={SC} TTP={TTP}/>
                  </Panel>
                  <Panel title="Airfoil Selection Score" ht={265}>
                    <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6}}>
                      Re = {(SR.Re_/1e6).toFixed(2)}×10⁶ · CDmin interpolated at operating Re · 24 candidates
                    </div>
                    <div style={{height:185,overflowY:"auto"}}>
                      {[...SR.afScored].sort((a,b)=>b.score-a.score).map((af,i)=>(
                        <div key={i} style={{display:"flex",alignItems:"center",gap:7,padding:"4px 0",borderBottom:`1px solid ${SC.border}`}}>
                          <span style={{fontSize:9,minWidth:108,color:af.name===SR.selAF.name?SC.green:af.category==="Custom"?SC.amber:SC.text,
                            fontFamily:"'IBM Plex Mono',monospace",fontWeight:af.name===SR.selAF.name?700:400}}>
                            {af.name===SR.selAF.name?"★ ":af.category==="Custom"?"⊕ ":""}{af.name}
                          </span>
                          <div style={{flex:1,height:4,background:SC.border,borderRadius:2}}>
                            <div style={{height:"100%",width:`${af.score*100}%`,background:af.name===SR.selAF.name?SC.green:af.category==="Custom"?SC.amber:SC.muted,borderRadius:2}}/>
                          </div>
                          <span style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",minWidth:42,textAlign:"right"}}>
                            {af.CDmin.toFixed(4)}
                          </span>
                          <span style={{fontSize:9,color:af.name===SR.selAF.name?SC.green:SC.muted,fontFamily:"'IBM Plex Mono',monospace",minWidth:32,textAlign:"right"}}>
                            {(af.score*100).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                      <div style={{marginTop:8,fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
                        ★ {SR.selAF.name} | t/c={SR.selAF.tc} CLmax={SR.selAF.CLmax} CDmin@Re={SR.selAF.CDmin.toFixed(4)} | {SR.selAF.source||""}
                      </div>
                    </div>
                  </Panel>
                </div>

                {/* ── A section's polar, computed here (CHG-090) ── */}
                <SectionFlowPanel SR={SR} TTP={TTP} vCruise={params?.vCruise} customAFData={customAFData} setCustomAFData={setCustomAFData} setCustomAFError={setCustomAFError}/>

                {/* ── Custom Airfoil Input ── */}
                <Panel title="Custom Airfoil — Paste XFoil / UIUC Polar Data">
                  <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:10,lineHeight:1.7}}>
                    Paste a section polar under a header line naming its columns: alpha, CL, CD and CM (other columns,
                    and lines above the header, are ignored), and type the section's t/c. The app fits a parabolic drag polar
                    <strong style={{color:SC.text}}> CD = CDmin + k·(CL − CLd)²</strong> by least squares, takes CM at the
                    minimum-drag point, and enters the section in the airfoil selection: it is scored against the library
                    sections with a +0.10 bonus and can still lose. The score reads its CDmin, CLd, CLmax, t/c and CM; k is
                    shown, not scored (every section is scored with the same drag-rise factor). A polar with no CM column is
                    not applied: the tail is trimmed on that moment. Clear the box to take the section out of the selection.
                    The selection holds one custom section at a time: a pasted polar replaces a section computed above, and the other way round.
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:12,alignItems:"start"}}>
                    <div>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:4}}>
                        Format: a header line, then one row per alpha — <code>alpha  CL  CD  CM</code> (whitespace or comma separated)
                      </div>
                      <textarea
                        value={customAirfoilInput}
                        onChange={e=>setCustomAirfoilInput(e.target.value)}
                        placeholder={"alpha    CL      CD       CM\n(one row of numbers per angle of attack)"}
                        style={{width:"100%",boxSizing:"border-box",height:140,background:SC.bg,
                          border:`1px solid ${SC.border}`,borderRadius:6,color:SC.text,
                          fontSize:10,padding:"8px 10px",fontFamily:"'IBM Plex Mono',monospace",
                          outline:"none",resize:"vertical"}}
                      />
                      {customAFError&&(
                        <div style={{fontSize:10,color:SC.red,fontFamily:"'IBM Plex Mono',monospace",marginTop:4}}>
                          ⚠ {customAFError}
                        </div>
                      )}
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:8,minWidth:160}}>
                      <div style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:6,padding:"10px 12px"}}>
                        <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6}}>Airfoil metadata</div>
                        {[
                          ["Name",customAFData?.name||"—"],
                          ["t/c",customAFData?customAFData.tc.toFixed(3):"—"],
                          ["CLmax",customAFData?customAFData.CLmax.toFixed(3):"—"],
                          ["CLd (design)",customAFData?customAFData.CLd.toFixed(3):"—"],
                          ["CDmin",customAFData?customAFData.CDmin.toFixed(5):"—"],
                          ["k (polar)",customAFData?customAFData.kPolar.toFixed(5):"—"],
                          ["CM",customAFData?customAFData.CM.toFixed(3):"—"],
                        ].map(([k,v])=>(
                          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"2px 0",borderBottom:`1px solid ${SC.border}22`}}>
                            <span style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{k}</span>
                            <span style={{fontSize:9,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{v}</span>
                          </div>
                        ))}
                      </div>
                      <label style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",display:"flex",flexDirection:"column",gap:3}}>
                        t/c (thickness ÷ chord)
                        <input type="number" min="0" max="1" step="0.001" value={tcText} onChange={e=>setTcText(e.target.value)}
                          style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:6,color:SC.text,fontSize:11,
                            padding:"6px 8px",fontFamily:"'IBM Plex Mono',monospace"}}/>
                      </label>
                      <button type="button" onClick={()=>{
                        const txt=customAirfoilInput.trim();
                        if(!txt){setCustomAFData(null);setCustomAFError("");return;}
                        try{
                          setCustomAFData(parsePastedPolar(txt, tcText));
                          setCustomAFError("");
                        }catch(e){setCustomAFError(e.message);setCustomAFData(null);}
                      }} style={{padding:"8px 0",background:`${SC.teal}22`,border:`1px solid ${SC.teal}55`,
                        borderRadius:6,color:SC.teal,fontSize:11,cursor:"pointer",fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>
                        ⊕ Parse & Apply
                      </button>
                      {customAFData&&(
                        <button type="button" onClick={()=>{setCustomAFData(null);setCustomAirfoilInput("");setCustomAFError("");}}
                          style={{padding:"8px 0",background:`${SC.red}11`,border:`1px solid ${SC.red}33`,
                            borderRadius:6,color:SC.red,fontSize:11,cursor:"pointer",fontFamily:"'IBM Plex Mono',monospace"}}>
                          ✕ Clear Custom
                        </button>
                      )}
                    </div>
                  </div>
                  {customAFData&&computedAF&&(
                    <div data-custom="computed" style={{marginTop:10,fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
                      The custom section in the selection is {customAFData.name}, computed in the panel above, not a pasted polar.
                    </div>
                  )}
                  {customAFData&&!computedAF&&(
                    <div style={{marginTop:10,padding:"8px 12px",background:`${SC.teal}11`,border:`1px solid ${SC.teal}33`,
                      borderRadius:6,fontSize:10,color:SC.teal,fontFamily:"'IBM Plex Mono',monospace"}}>
                      ✓ Pasted section entered in the airfoil selection (+0.10 bonus). {SR?.selAF?.category==="Custom"
                        ?"Chosen: it is the wing section."
                        :`Not chosen: ${SR?.selAF?.name??"a library section"} scored higher.`} CDmin={customAFData.CDmin.toFixed(5)},
                      CLmax={customAFData.CLmax.toFixed(3)}, k={customAFData.kPolar.toFixed(5)}.
                      Polar fitted from {customAFData.points} rows; CM {customAFData.CM.toFixed(3)} at the minimum-drag point; t/c {customAFData.tc} as typed.
                    </div>
                  )}
                </Panel>

                {(()=>{
                  /* The AIRCRAFT polar the sizing flies (CHG-017, audit F-G06): CD = CD0 + CL^2/(pi AR e),
                     alpha from the engine's wing lift slope and the section's zero-lift angle (engine/polar.js).
                     Every axis is numeric, so a point sits at its value, not in a category slot, and the
                     cruise point is the sizing's own L/D, on the curve. */
                  const P=SR.polarData||[], cr=P.find(d=>d.cruise)||null;
                  if(!P.length||!cr) return (
                    <Panel title="Aircraft Polar"><div data-polar="none" style={{fontSize:11,color:SC.muted,padding:8}}>No wing in this configuration, so there is no wing polar.</div></Panel>
                  );
                  const best=P.reduce((a,d)=>d.LD>a.LD?d:a);
                  const hasAlpha=P.every(d=>Number.isFinite(d.alpha));
                  const aL0=zeroLiftAngleRad(SR.selAF?.name);
                  const tk={fontSize:11,fill:SC.muted};
                  const dot=(x,y,c,lab,side="right")=><ReferenceDot x={x} y={y} r={4} fill={c} stroke={SC.panel||"#0f172a"} strokeWidth={1} isFront={true} label={{value:lab,position:side,fill:c,fontSize:10}}/>;
                  return (<>
                  <div data-polar="aircraft" data-cd0={SR.CD0tot} data-ldact={SR.LDact} style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:12}}>
                    <Panel title="Drag Polar — aircraft" ht={235} onSave={true}>
                      <ResponsiveContainer width="100%" height={185}>
                        <LineChart data={P} margin={{top:8,right:18,left:-6,bottom:16}}>
                          <CartesianGrid {...chartGrid()}/>
                          <XAxis type="number" dataKey="CD" domain={[0,"auto"]} tickFormatter={v=>(+v).toFixed(2)} tick={tk} label={{value:"CD",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                          <YAxis type="number" domain={["auto","auto"]} tick={tk} label={{value:"CL",angle:-90,position:"insideLeft",offset:12,style:{textAnchor:"middle"},fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                          <Tooltip {...TTP} {...chartTooltip()}/>
                          <Line isAnimationActive={false} type="linear" dataKey="CL" stroke={SC.blue} strokeWidth={2} dot={false} data-series="drag-polar"/>
                          {dot(cr.CD,cr.CL,SC.amber,"cruise")}
                        </LineChart>
                      </ResponsiveContainer>
                    </Panel>
                    <Panel title="Lift Curve — wing" ht={235} onSave={true}>
                      {hasAlpha?(
                      <ResponsiveContainer width="100%" height={185}>
                        <LineChart data={P} margin={{top:8,right:18,left:-6,bottom:16}}>
                          <CartesianGrid {...chartGrid()}/>
                          <XAxis type="number" dataKey="alpha" domain={["auto","auto"]} tickFormatter={v=>(+v).toFixed(0)} tick={tk} label={{value:"α (°)",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                          <YAxis type="number" domain={["auto","auto"]} tick={tk} {...chartAxis()}/>
                          <Tooltip {...TTP} {...chartTooltip()}/>
                          <Line isAnimationActive={false} type="linear" dataKey="CL" stroke={SC.green} strokeWidth={2} dot={false}/>
                          {dot(cr.alpha,cr.CL,SC.amber,"cruise")}
                        </LineChart>
                      </ResponsiveContainer>
                      ):(
                      <div data-polar="no-alpha" style={{fontSize:11,color:SC.muted,padding:8,lineHeight:1.5}}>
                        Not drawn: the zero-lift angle of {SR.selAF?.name||"this section"} needs its mean line, which this tool does not have. The drag polar and L/D do not depend on it.
                      </div>
                      )}
                    </Panel>
                    <Panel title="L/D — aircraft" ht={235} onSave={true}>
                      <ResponsiveContainer width="100%" height={185}>
                        <AreaChart data={P} margin={{top:8,right:18,left:-6,bottom:16}}>
                          <defs><linearGradient id="ldg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={SC.amber} stopOpacity={0.3}/><stop offset="95%" stopColor={SC.amber} stopOpacity={0}/>
                          </linearGradient></defs>
                          <CartesianGrid {...chartGrid()}/>
                          <XAxis type="number" dataKey="CL" domain={["auto","auto"]} tickFormatter={v=>(+v).toFixed(1)} tick={tk} label={{value:"CL",position:"insideBottom",offset:-8,fontSize:12,fill:SC.muted}} {...chartAxis()}/>
                          <YAxis type="number" domain={["auto","auto"]} tick={tk} {...chartAxis()}/>
                          <Tooltip {...TTP} {...chartTooltip()}/>
                          <Area isAnimationActive={false} type="linear" dataKey="LD" stroke={SC.amber} strokeWidth={2} fill="url(#ldg)" dot={false}/>
                          {dot(cr.CL,cr.LD,SC.green,`cruise ${SR.LDact}`,"bottom")}
                          {dot(best.CL,best.LD,SC.amber,`max ${(+best.LD).toFixed(1)}`,"top")}
                        </AreaChart>
                      </ResponsiveContainer>
                    </Panel>
                  </div>
                  <div data-polar="caption" style={{fontSize:10,color:SC.muted,lineHeight:1.5,marginTop:-4}}>
                    The aircraft polar the sizing flies: C<sub>D</sub> = C<sub>D0</sub> + C<sub>L</sub>²/(π·AR·e), with C<sub>D0</sub> = {(+SR.CD0tot).toFixed(4)} (component build-up) and e = {(+SR.eOsw).toFixed(3)},
                    so the cruise point (C<sub>L</sub> {(+cr.CL).toFixed(3)}) carries the sizing's L/D of {SR.LDact}.
                    {hasAlpha?<> α = α<sub>L0</sub> + C<sub>L</sub>/C<sub>Lα</sub>, with C<sub>Lα</sub> = {(+SR.CLaW).toFixed(3)} /rad, the wing slope the stability model uses (Raymer eq. 12.6), and α<sub>L0</sub> = {(aL0*180/Math.PI).toFixed(2)}° for {SR.selAF?.name} (thin-aerofoil theory).</>:null}
                    {" "}Parabolic polar: stall is not modelled, so the curve ends at C<sub>L,max</sub> {SR.selAF?.CLmax}, the value the stall speed uses.
                  </div>
                  </>);
                })()}
                {/* ──── Wing Planform SVG ──── */}
                <Panel title="Wing Planform — Top View">
                  {(()=>{
                    const W=680, H=220, margin={l:60,r:60,t:28,b:28};
                    const b=SR.bWing, Cr=SR.Cr_, Ct=SR.Ct_, sw=SR.sweep*Math.PI/180;
                    const mac=SR.MAC, ymac=SR.Ymac;
                    // SVG scale: half-span fits in (W/2-margin.l-margin.r)
                    const halfW=(W/2-margin.l-4);
                    const scaleY=halfW/(b/2);        // px per metre (span direction → X in SVG)
                    const maxChord=Cr*scaleY*1.05;
                    const scaleX=Math.min((H-margin.t-margin.b)/maxChord, scaleY);
                    // Actually use uniform scale
                    const sc=Math.min(halfW/(b/2),(H-margin.t-margin.b)/Cr);
                    // Wing coords (right half, then mirror): LE swept
                    const xRoot=0, yRoot=margin.t;                          // root LE (top of SVG = LE)
                    const xTip=b/2*sc, yTip=yRoot+(b/2)*Math.tan(sw)*sc;   // tip LE
                    const xTipTe=xTip, yTipTe=yTip+Ct*sc;
                    const xRootTe=xRoot, yRootTe=yRoot+Cr*sc;
                    // MAC position
                    const xMac=ymac*sc, yMacLE=yRoot+ymac*Math.tan(sw)*sc;
                    const yMacTE=yMacLE+mac*sc;
                    // QC line
                    const yRootQC=yRoot+0.25*Cr*sc, yTipQC=yTip+0.25*Ct*sc;  // SR.sweep is the LE sweep (engine.js:1697); the c/4 line runs at its own angle (F-G09, CHG-018):
                    const qcDeg=Math.atan(Math.tan(sw)-(Cr-Ct)/(2*b))*180/Math.PI;  // tan L_c/4 = tan L_LE - (1 - lambda)/(A (1 + lambda)) = tan L_LE - (Cr - Ct)/(2 b)
                    // Center offset so both halves fit
                    const cx=W/2;
                    const pt=(x,y)=>`${(cx+x).toFixed(1)},${y.toFixed(1)}`;
                    const ptL=(x,y)=>`${(cx-x).toFixed(1)},${y.toFixed(1)}`;
                    return(
                    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{fontFamily:"'IBM Plex Mono',monospace",overflow:"visible"}}>
                      {/* grid lines */}
                      {[0.25,0.5,0.75,1.0].map(frac=>{
                        const xg=frac*b/2*sc;
                        return <line key={frac} x1={cx+xg} y1={margin.t-8} x2={cx+xg} y2={H-margin.b+5}
                          stroke={SC.inset} strokeWidth={1} strokeDasharray="3 3"/>;
                      })}
                      {/* Right half */}
                      <polygon points={`${pt(xRoot,yRoot)} ${pt(xTip,yTip)} ${pt(xTipTe,yTipTe)} ${pt(xRootTe,yRootTe)}`}
                        fill={SC.inset} stroke={SC.advisory} strokeWidth={1.5} opacity={0.85}/>
                      {/* Left half */}
                      <polygon points={`${ptL(xRoot,yRoot)} ${ptL(xTip,yTip)} ${ptL(xTipTe,yTipTe)} ${ptL(xRootTe,yRootTe)}`}
                        fill={SC.inset} stroke={SC.advisory} strokeWidth={1.5} opacity={0.85}/>
                      {/* Root chord */}
                      <line x1={cx} y1={yRoot} x2={cx} y2={yRootTe} stroke={SC.muted} strokeWidth={1} strokeDasharray="4 2"/>
                      {/* QC sweep line */}
                      <line x1={cx+xRoot} y1={yRootQC} x2={cx+xTip} y2={yTipQC} stroke={SC.caution} strokeWidth={1.5} strokeDasharray="5 3"/>
                      <line x1={cx-xRoot} y1={yRootQC} x2={cx-xTip} y2={yTipQC} stroke={SC.caution} strokeWidth={1.5} strokeDasharray="5 3"/>
                      {/* MAC bar right */}
                      <rect x={cx+xMac-2} y={yMacLE} width={4} height={mac*sc} fill={SC.nominal} opacity={0.9} rx={2}/>
                      <line x1={cx+xMac-12} y1={yMacLE} x2={cx+xMac+12} y2={yMacLE} stroke={SC.nominal} strokeWidth={1}/>
                      <line x1={cx+xMac-12} y1={yMacTE} x2={cx+xMac+12} y2={yMacTE} stroke={SC.nominal} strokeWidth={1}/>
                      {/* MAC bar left */}
                      <rect x={cx-xMac-2} y={yMacLE} width={4} height={mac*sc} fill={SC.nominal} opacity={0.9} rx={2}/>
                      {/* Span arrow */}
                      <line x1={cx-xTip} y1={H-margin.b+14} x2={cx+xTip} y2={H-margin.b+14} stroke={SC.muted} strokeWidth={1} markerEnd="url(#arr)" markerStart="url(#arrl)"/>
                      <text x={cx} y={H-margin.b+22} textAnchor="middle" fill={SC.muted} fontSize={9}>b = {U.len(b)} {U.lenU}</text>
                      {/* Root chord label */}
                      <text x={cx+6} y={(yRoot+yRootTe)/2+3} fill={SC.muted} fontSize={8}>Cr={U.len(Cr)}{U.lenU}</text>
                      {/* Tip chord label */}
                      <text x={cx+xTip+4} y={(yTip+yTipTe)/2+3} fill={SC.muted} fontSize={8}>Ct={U.len(Ct)}{U.lenU}</text>
                      {/* MAC label */}
                      <text x={cx+xMac+6} y={yMacLE+mac*sc/2+3} fill={SC.nominal} fontSize={8}>MAC={U.len(mac)}{U.lenU}</text>
                      {/* Sweep annotation */}
                      <text x={cx+12} y={yRootQC-4} fill={SC.caution} fontSize={8} data-label="sweep-qc">Λ¼={qcDeg.toFixed(2)}°</text>
                      {/* LE label */}
                      <text x={cx-xTip-4} y={yTip-4} textAnchor="end" fill={SC.advisory} fontSize={8} data-label="sweep-le">LE  Λ_LE={SR.sweep}°</text>
                      <text x={cx-xTipTe-4} y={yTipTe+4} textAnchor="end" fill={SC.advisory} fontSize={8}>TE</text>
                      {/* Span fraction ticks */}
                      {[0.25,0.5,0.75].map(frac=>(
                        <text key={frac} x={cx+frac*b/2*sc} y={margin.t-10} textAnchor="middle" fill={SC.dim} fontSize={7}>{Math.round(frac*100)}%</text>
                      ))}
                      <text x={cx+b/2*sc} y={margin.t-10} textAnchor="middle" fill={SC.dim} fontSize={7}>tip</text>
                      <text x={cx} y={margin.t-10} textAnchor="middle" fill={SC.dim} fontSize={7}>CL</text>
                      {/* AR / taper info */}
                      <text x={8} y={16} fill={SC.muted} fontSize={8}>AR={params.AR}  λ={params.taper}  t/c={params.tc}  Sw={U.area(SR.Swing)}{U.areaU}</text>
                      <defs>
                        <marker id="arr" markerWidth={6} markerHeight={6} refX={3} refY={3} orient="auto">
                          <path d="M0,0 L6,3 L0,6 Z" fill={SC.muted}/>
                        </marker>
                        <marker id="arrl" markerWidth={6} markerHeight={6} refX={3} refY={3} orient="auto-start-reverse">
                          <path d="M0,0 L6,3 L0,6 Z" fill={SC.muted}/>
                        </marker>
                      </defs>
                    </svg>);
                  })()}
                </Panel>
                {/* ──── The same wing on a vortex lattice (CHG-105): a check of CLaW, eOsw, Xac and Schrenk's loading ──── */}
                <WingLatticePanel SR={SR} U={U}/>
                {/* ──── A winglet on the same wing (CHG-129): induced drag and root bending moment, against a tip extension ──── */}
                <WingletPanel SR={SR} U={U}/>
              </div>
            
  );
}
