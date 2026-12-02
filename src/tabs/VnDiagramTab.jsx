import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import {
  Line,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { SC } from "../lib/theme.js";
import { ULTIMATE_FACTOR_OF_SAFETY } from "../engine/loadcases.js";
import { wingSpeed, NO_VALUE } from "../lib/wing-borne.js";
import { checkWord, rotorOut, rowText } from "../lib/rotor-out-view.js";
import { numberAxis, labelRows, rowLabel, rowsMargin } from "../ui/axis-ticks.js";

/* Tab 18 — VnDiagram.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function VnDiagramTab(ctx) {
  const { SR, TTP, U, params, tab } = ctx;

              const WL=SR.WL;
              const Vstall=wingSpeed(SR.Vstall),VA=wingSpeed(SR.VA),VD=SR.VD,VC=params.vCruise;   // no wing: no VS, no VA
              /* VS, VA, VC and VD above the plot, apart from one another */
              const speeds=[["VS",Vstall,SC.amber],["VA",VA,SC.purple],["VC",VC,SC.teal],["VD",VD,SC.red]].filter(s=>s[1]!=null).map(([text,x,col])=>({text,x,col,fontSize:9}));
              const vAxis=numberAxis(0,VD*1.15,U.speedK,6), spRows=labelRows(speeds,0,vAxis.domain[1]);
              const speedText=(v)=>U.speedU==="m/s"?`${v.toFixed(1)} m/s (${(v*1.94384).toFixed(0)} kt)`:`${U.speed(v)} ${U.speedU}`;
              const spd=(v)=>v==null?`${NO_VALUE} (no wing)`:speedText(v);
              /* ── EVERY LOAD FACTOR ON THIS TAB COMES FROM THE ENGINE ──────
                 This block used to be a private structural model:
                   nPosLimit = 3.5, nNegLimit = -1.5     (literals, any design)
                   Kg = 0.88*AR/(5.3+AR)                 (ASPECT RATIO where the
                                                          mass ratio belongs; mu
                                                          was computed on the
                                                          next line and unused)
                   Ug = 15.2 / 7.6 m/s                   (CS-23 aeroplane gusts)
                   "n+ limit >= 2.5 g, CS-VTOL minimum"  (in neither framework)
                 while engine/loadcases.js sized the wing to SC-VTOL's gusts
                 with the proper mass ratio. The tab and the structure disagreed
                 about the same aircraft. Now:
                   manoeuvre caps  SR.vnBasis.capPos / capNeg (MOC VTOL.2200(f)
                                   floors on the design's proposal)
                   gust lines      SR.vnBasis.gustLines (MOC VTOL.2215(f))
                   governing       SR.nLimit / SR.nUltimate, SR.loadGoverningCase */
              const VB=SR.vnBasis||{};
              const nPosLimit=VB.capPos,nNegLimit=VB.capNeg;
              const nUltPos=SR.nUltimate,nUltNeg=ULTIMATE_FACTOR_OF_SAFETY*nNegLimit;
              const gustLines=VB.gustLines||[];
              const worstGust=gustLines.reduce((a,b)=>(!a||b.nPos>a.nPos)?b:a,null);
              const Kg=SR.gustAlleviationKg, mu=SR.massRatioMu;
              // Build V-n envelope
              const rhoCr_vn=SR.rhoCr; // the engine's cruise density
              const CLmax_vn=SR.selAF?.CLmax||1.6;      // positive stall CL
              const CLneg_vn=0.8*CLmax_vn;              // assumed, as engine.js vnData
              const pts=[];
              for(let i=0;i<=80;i++){
                const v=VD*1.15*i/80;
                const row={v:+v.toFixed(1),nPos:+Math.min(WL>0?0.5*rhoCr_vn*v*v*CLmax_vn/WL:Infinity,nPosLimit).toFixed(3),nNeg:+Math.max(WL>0?-0.5*rhoCr_vn*v*v*CLneg_vn/WL:-Infinity,nNegLimit).toFixed(3)};
                /* each SC-VTOL gust line runs from (0,1) to (V, 1 +/- dn) */
                gustLines.forEach((gl,j)=>{
                  if(v<=gl.V+1e-9){
                    row[`g${j}p`]=+(1+(gl.nPos-1)*v/gl.V).toFixed(3);
                    row[`g${j}n`]=+(1+(gl.nNeg-1)*v/gl.V).toFixed(3);
                  }
                });
                pts.push(row);
              }
              const yMax=Math.max(5,Math.ceil((worstGust?.nPos??0)+0.5),Math.ceil(nPosLimit+0.5));
              const yMin=Math.min(-2.5,Math.floor((gustLines.reduce((m,gl)=>Math.min(m,gl.nNeg),0))-0.5));
              /* One rotor stopped: read from the result (lib/rotor-out-view.js). It was worked
                 out again here, with a verdict on layouts the engine does not evaluate. */
              const out=rotorOut(SR), tone={ok:SC.green,low:SC.red,none:SC.muted}[out.tone];
              const kW=(v)=>`${U.power(v)} ${U.powerU}`, lb=U.massU==="lb";
              const manoeuvreGoverns=!SR.gustGoverns;
              const vaCapped=VA!=null&&SR.Vstall*Math.sqrt(nPosLimit)>SR.VA+0.05;   // the engine holds VA at VC
              return(
              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <div style={{background:`linear-gradient(135deg,${SC.bg},#0f1a2e)`,border:`1px solid #3b82f644`,borderRadius:10,padding:"16px 20px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.18em",marginBottom:4}}>MOC SC-VTOL VTOL.2200(f) · VTOL.2215(f)</div>
                  <div style={{fontSize:18,fontWeight:800,color:SC.text,marginBottom:6}}>
                    <span style={{color:"#60a5fa"}}>V-n Diagram</span> & One Rotor Stopped
                  </div>
                  <div style={{fontSize:11,color:SC.muted,lineHeight:1.7,maxWidth:760}}>
                    Manoeuvring envelope capped at this design's limit manoeuvring load factors, floored per MOC VTOL.2200(f). Gust lines are the SC-VTOL MOC VTOL.2215(f) set — the same load cases that size the wing and fuselage — as sharp-edged gusts with the alleviation factor.
                  </div>
                </div>
                {/* V-n Chart */}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                    <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>V-n Maneuvering Envelope</div>
                    <ResponsiveContainer width="100%" height={280}>
                      <ComposedChart data={pts} margin={{top:rowsMargin(spRows.n)+4,right:20,left:0,bottom:20}}>
                        <CartesianGrid {...chartGrid()}/>
                        <XAxis dataKey="v" {...vAxis} tick={{fontSize:9,fill:SC.muted}} label={{value:`True airspeed at cruise height (${U.speedU})`,position:"insideBottom",offset:-8,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                        <YAxis {...numberAxis(yMin,yMax,1,8)} tick={{fontSize:9,fill:SC.muted}} label={{value:"Load Factor n",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                        <Tooltip {...TTP} labelFormatter={speedText} formatter={(v,n)=>[+v.toFixed(3),n]}/>
                        <ReferenceLine y={0} stroke={SC.border} strokeWidth={1}/>
                        <ReferenceLine y={nPosLimit} stroke={SC.green} strokeDasharray="5 3" label={{value:`n+lim ${nPosLimit}`,fill:SC.green,fontSize:9,position:"insideBottomLeft"}}/>
                        <ReferenceLine y={nNegLimit} stroke={SC.red} strokeDasharray="5 3" label={{value:`n-lim ${nNegLimit}`,fill:SC.red,fontSize:9,position:"insideTopLeft"}}/>
                        {speeds.map((s,i)=><ReferenceLine key={s.text} x={s.x} stroke={s.col} strokeDasharray="4 2" label={rowLabel(s.text,s.col,9,spRows.rows[i])}/>)}
                        <Line isAnimationActive={false} type="monotone" dataKey="nPos" stroke={SC.advisory} strokeWidth={2.5} dot={false} name="n+ (manoeuvre)"/>
                        <Line isAnimationActive={false} type="monotone" dataKey="nNeg" stroke={SC.warning} strokeWidth={2} dot={false} name="n- (manoeuvre)"/>
                        {/* SC-VTOL gust lines, MOC VTOL.2215(f) */}
                        {gustLines.flatMap((gl,j)=>[
                          <Line key={`g${j}p`} isAnimationActive={false} type="linear" dataKey={`g${j}p`} stroke={[SC.amber,SC.teal,SC.purple][j%3]} strokeDasharray="3 3" strokeWidth={1.5} dot={false} connectNulls={false} name={`gust ${gl.label}`}/>,
                          <Line key={`g${j}n`} isAnimationActive={false} type="linear" dataKey={`g${j}n`} stroke={[SC.amber,SC.teal,SC.purple][j%3]} strokeDasharray="3 3" strokeWidth={1.5} dot={false} connectNulls={false} legendType="none" name={`gust ${gl.label} (−)`}/>,
                        ])}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  {/* Key values */}
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:10}}>Envelope Speeds</div>
                      {[["Stall Speed VS",spd(Vstall),SC.amber],
                        ["Manoeuvre Speed VA",spd(VA),SC.green],
                        ["Cruise Speed VC",speedText(VC),SC.teal],
                        ["Dive Speed VD",speedText(SR.VD),SC.red],
                        ["Manoeuvre limit n+",`${nPosLimit} g`,SC.green],
                        ["Manoeuvre limit n−",`${nNegLimit} g (ult. ${nUltNeg})`,SC.red],
                        ...gustLines.map(gl=>[`Gust ${gl.label}`,`${gl.nPos.toFixed(3)} g at ${U.speed(gl.V)} ${U.speedU}`,SC.amber]),
                        ["Governing limit n",`${SR.nLimit} g (ult. ${nUltPos}) — ${SR.loadGoverningCase}`,manoeuvreGoverns?SC.green:SC.amber],
                        ["Gust alleviation Kg",Kg==null?"—":`${Kg.toFixed(3)} (mass ratio μ ${mu})`,SC.muted],
                      ].map(([k,v,col])=>(
                        <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"4px 0",borderBottom:`1px solid ${SC.border}22`}}>
                          <span style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{k}</span>
                          <span style={{fontSize:10,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{v}</span>
                        </div>
                      ))}
                    </div>
                    <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:"12px 14px"}}>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:10}}>How the Envelope Is Defined</div>
                      {[
                        [`Floors of MOC VTOL.2200(f): n+ ${VB.limitPosMin} g, n− ${VB.limitNegMin} g`,`this design ${nPosLimit} and ${nNegLimit} g`],
                        ["VD",`1.25 VC`],
                        ["VA",VA==null?`${NO_VALUE} (no wing)`:vaCapped?"VC, because VS √n+ is above it":"VS √n+"],
                        ["Negative stall line","0.8 CLmax, assumed"],
                      ].map(([label,how])=>(
                        <div key={label} style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",padding:"5px 0",borderBottom:`1px solid ${SC.border}22`}}>
                          <span style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{label}</span>
                          <span style={{fontSize:10,fontWeight:700,fontFamily:"'IBM Plex Mono',monospace",color:SC.text,textAlign:"right"}}>{how}</span>
                        </div>
                      ))}
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.6,marginTop:6}}>How the engine builds the envelope, not checks of it: none of them can fail.</div>
                    </div>
                  </div>
                </div>
                {/* One rotor stopped */}
                <div style={{background:SC.panel,border:`1px solid ${tone}`,borderRadius:8,padding:"14px 16px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:6}}>One Rotor Stopped in Hover</div>
                  <div style={{fontSize:12,fontWeight:700,color:tone,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>{out.head}</div>
                  <div style={{fontSize:10,color:SC.muted,lineHeight:1.7,maxWidth:900,marginBottom:10}}>{out.text}</div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(320px,1fr))",columnGap:24}}>
                    {out.rows.map(r=>(
                      <div key={r.key} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"4px 0",borderBottom:`1px solid ${SC.border}22`,fontSize:10,fontFamily:"'IBM Plex Mono',monospace"}}>
                        <span style={{color:SC.muted}}>{r.name}</span><span style={{color:SC.text,fontWeight:700,whiteSpace:"nowrap"}}>{rowText(r,kW,lb)}</span>
                      </div>
                    ))}
                  </div>
                  {out.checks.map(c=>(
                    <div key={c.label} style={{marginTop:10,fontSize:10,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.6}}>
                      <span style={{color:SC.text,fontWeight:700}}>{c.label}: {checkWord(c)}. </span><span style={{color:SC.muted}}>{c.val}</span>
                    </div>
                  ))}
                </div>
              </div>
              );

}
