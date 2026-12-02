import { grid as chartGrid, axis as chartAxis } from "../ui/chart.js";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { KPI, Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { logAxis, niceSpan, numberAxis } from "../ui/axis-ticks.js";
import { aircraftGeometry } from "../engine/geometry.js";
import { noiseMapModel } from "../panels/noise-map.js";
import { SCHLEGEL_K2_SI } from "../engine/noise.js";
import { absorptionPerKm, contourDistances, harmonicsAt150, levelParts, propagationCurve, reportedLevels,
  CONTOUR_LEVELS, NOISE_LIMIT_TEXT, NOISE_MEASURED_TEXT, NOISE_RANGE_TEXT, NOISE_STATUS } from "../lib/noise-view.js";

const MONO = "'IBM Plex Mono',monospace";
const text = (size, color, more) => ({ fontSize: size, color, fontFamily: MONO, lineHeight: 1.7, ...more });

/* Tab 11 — Noise.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. The numbers and the
   sentences come from lib/noise-view.js, which the report reads too. */
export function NoiseTab(ctx) {
  const { SR, TTP, U, darkMode, params } = ctx;
  const harmonics = harmonicsAt150(SR);
  const rate = absorptionPerKm(SR);
  const curve = propagationCurve(SR);
  const levelAxis = numberAxis(...niceSpan([...curve.map(q => q.dBA), ...CONTOUR_LEVELS], 1, 6), 1, 6);
  const K = SR.noiseComponents?.K_cal;
  const dist = (r) => `${U.len(r)} ${U.lenU}`;
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>

                {/* Header */}
                <div style={{background:SC.panel,
                  border:`1px solid #8b5cf644`,borderRadius:10,padding:"16px 20px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:MONO,letterSpacing:"0.18em",marginBottom:6}}>ROTOR ACOUSTICS IN HOVER</div>
                  <div style={{fontSize:18,fontWeight:800,color:SC.text,marginBottom:6}}>
                    <span style={{color:SC.purple}}>Noise</span> Estimate & Contour Map
                  </div>
                  <div style={{fontSize:11,color:SC.text,lineHeight:1.7,maxWidth:900}}>
                    A-weighted level of all rotors in hover: tonal, broadband and vortex terms, summed as uncorrelated sources.
                  </div>
                  <div style={{fontSize:11,color:SC.amber,lineHeight:1.7,maxWidth:900,marginTop:6}}>{NOISE_STATUS}</div>
                  <div style={{fontSize:11,color:SC.muted,lineHeight:1.7,maxWidth:900,marginTop:6}}>{NOISE_LIMIT_TEXT} {NOISE_MEASURED_TEXT}</div>
                </div>

                {/* KPI row */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                  <KPI label="BPF (Blade Pass Freq)" value={SR.BPF.toFixed(1)} unit="Hz"
                    color={SC.text}
                    sub={`${SR.Nbld} blades × ${SR.RPM.toFixed(0)} RPM / 60`}/>
                  <KPI label={`Level at ${dist(1)}`} value={SR.dBA_1m.toFixed(1)} unit="dBA"
                    color={SC.muted} sub="all rotors; a reference, not a place to stand"/>
                  <KPI label={`Level at ${dist(150)}`} value={SR.dBA_150m} unit="dBA"
                    color={SC.text} sub="in hover, from the source"/>
                  <KPI label="65 dBA contour" value={U.len(SR.dist_65dBA)} unit={U.lenU}
                    color={SC.text} sub="from the source (on the ground: map below)"/>
                </div>

                {/* SPL vs Distance table + chart */}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <Panel title="A-weighted Level vs Distance from Aircraft" onSave={true}>
                    <ResponsiveContainer width="100%" height={300}>
                      <LineChart data={curve} margin={{top:5,right:20,left:5,bottom:20}}>
                        <CartesianGrid {...chartGrid()}/>
                        {/* Distance on a log axis: the level falls 20 dB per decade, and the
                            ten distances had equal slots from 1 to 500 m (CHG-024). The
                            plotted r is metres, so the ticks are placed in the display unit. */}
                        <XAxis dataKey="r" {...logAxis(1,500,U.lenK)} interval="preserveStartEnd" tick={{fontSize:9,fill:SC.muted}}
                          label={{value:`Distance (${U.lenU})`,position:"insideBottom",offset:-6,fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                        <YAxis {...levelAxis} tick={{fontSize:9,fill:SC.muted}}
                          label={{value:"dBA",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                        <Tooltip {...TTP} labelFormatter={v=>dist(v)} formatter={(v)=>[`${v} dBA`,"Level"]}/>
                        {CONTOUR_LEVELS.map(dBA=>(
                          <ReferenceLine key={dBA} y={dBA} stroke={SC.muted} strokeDasharray="5 3"
                            label={{value:`${dBA} dBA contour`,fill:SC.muted,fontSize:9,position:"insideBottomRight"}}/>
                        ))}
                        {/* Straight between the points: the level is a straight line on this axis
                            but for the absorption, and a smoothed line would round off the step. */}
                        <Line isAnimationActive={false} type="linear" dataKey="dBA" stroke={SC.purple} strokeWidth={2.5}
                          dot={{r:3,fill:SC.purple}} name="Level (dBA)"/>
                      </LineChart>
                    </ResponsiveContainer>
                    <div style={text(10,SC.muted,{marginTop:4})}>The step at {dist(10)} is the model's ground term, which it adds beyond that distance.</div>
                  </Panel>

                  {/* dB distance table */}
                  <Panel title="Levels and Contours">
                    <div style={{marginBottom:12}}>
                      {reportedLevels(SR).map(({r,dBA})=>(
                          <div key={r} style={{display:"flex",alignItems:"center",gap:8,
                            padding:"5px 0",borderBottom:`1px solid ${SC.border}`}}>
                            <span style={{fontSize:10,color:SC.muted,fontFamily:MONO,minWidth:80}}>{dist(r)}</span>
                            <div style={{flex:1,height:6,background:SC.border,borderRadius:3}}>
                              <div style={{width:`${Math.min(100,Math.max(0,dBA))}%`,height:"100%",background:SC.purple,borderRadius:3,transition:"width 0.4s"}}/>
                            </div>
                            <span style={{fontSize:11,color:SC.text,fontFamily:MONO,fontWeight:700,minWidth:64,textAlign:"right"}}>{dBA.toFixed(1)} dBA</span>
                          </div>
                      ))}
                      <div style={text(9,SC.muted,{marginTop:4})}>Bars from 0 to 100 dBA.</div>
                    </div>
                    {/* Contour table */}
                    <div style={{fontSize:9,color:SC.muted,fontFamily:MONO,marginBottom:6,textTransform:"uppercase",letterSpacing:"0.1em"}}>Distance from the source at which the level falls to</div>
                    {contourDistances(SR).map(({dBA,r})=>(
                      <div key={dBA} style={{display:"flex",justifyContent:"space-between",
                        padding:"4px 0",borderBottom:`1px solid ${SC.border}22`}}>
                        <span style={{fontSize:10,color:SC.text,fontFamily:MONO}}>{dBA} dBA</span>
                        <span style={{fontSize:11,color:SC.text,fontFamily:MONO,fontWeight:700}}>{dist(r)}</span>
                      </div>
                    ))}
                  </Panel>
                </div>

                {/* BPF Harmonics spectrum */}
                <Panel title={`Tonal Harmonics at ${dist(150)} (A-weighted)`} ht={270} onSave={true}>
                  <div style={text(10,SC.muted,{marginBottom:8})}>
                    The model's {harmonics.length} harmonics of the blade-passing frequency, {SR.BPF.toFixed(1)} Hz, all rotors.
                  </div>
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={harmonics} margin={{top:5,right:20,left:5,bottom:20}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="freq" tick={{fontSize:10,fill:SC.muted}}
                        label={{value:"Frequency (Hz)",position:"insideBottom",offset:-6,fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis {...numberAxis(...niceSpan([0,...harmonics.map(q=>q.dBA)],1,5),1,5)} tick={{fontSize:9,fill:SC.muted}}
                        label={{value:"dBA",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v)=>[`${v} dBA`,"Level"]}
                        labelFormatter={fval=>`${harmonics.find(q=>q.freq===fval)?.harmonic ?? ""} × BPF = ${fval} Hz`}/>
                      <Bar isAnimationActive={false} dataKey="dBA" radius={[4,4,0,0]} name="Level (dBA)" fill={SC.purple}/>
                    </BarChart>
                  </ResponsiveContainer>
                </Panel>

                {/* SVG dB Contour Map. What is drawn where is stated once, in
                    src/panels/noise-map.js, and held by validation/noise-map.mjs:
                    rotors at their stations, rings on the ground, one scale.
                    It drew every rotor on a ring of radius bWing/4 and each
                    contour at its distance from the source (CHG-021). */}
                <Panel title="dB Noise Contour Map — Top View (hover condition, all rotors)">
                  {(()=>{
                    let M=null;
                    try { M=noiseMapModel(SR,params,aircraftGeometry(params,SR)); } catch { M=null; }
                    if(!M) return <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>No rotor geometry for this design, so no map is drawn.</div>;
                    const col={75:SC.warning,70:SC.caution,65:SC.nominal,55:"#14b8a6"};
                    const off=M.rings.filter(q=>q.g==null);
                    return(<>
                      <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8,lineHeight:1.6}}>
                        The ground below the hovering aircraft, nose up, everything to one scale; rotors at their stations.
                        The model treats the rotors as one source, placed here at their centroid, {(+U.len(M.hHover)).toFixed(1)} {U.lenU} above
                        the pad (the transition height plus the height of the hubs above the wheels). A ring is where the level falls to its value
                        on the ground: radius √(r² − H²), where r is the distance from the source in the model.
                      </div>
                      <svg viewBox={`0 0 ${M.W} ${M.H}`} width="100%" style={{maxHeight:380,background:darkMode?"#06090e":"#f0f4f8",borderRadius:8}}>
                        {/* Grid, one step apart from the source */}
                        {M.grid.map(d=>(
                          <g key={d}>
                            <line x1={M.cx+d} y1={0} x2={M.cx+d} y2={M.H} stroke={SC.dim} strokeWidth={0.5}/>
                            <line x1={0} y1={M.cy+d} x2={M.W} y2={M.cy+d} stroke={SC.dim} strokeWidth={0.5}/>
                          </g>
                        ))}
                        {/* Contours on the ground, from SR.dist_*dBA */}
                        {M.rings.filter(q=>q.px!=null).map(q=>(
                          <g key={q.dBA}>
                            <circle data-ring={q.dBA} cx={M.cx} cy={M.cy} r={q.px} fill={col[q.dBA]+"18"} stroke={col[q.dBA]} strokeWidth={1.5} strokeDasharray="6 3"/>
                            {/* One line at the top of its ring: rings 5 dB apart are at least
                                ~19 px apart there, where labels beside them overlapped. */}
                            <text x={M.cx} y={M.cy-q.px-3} textAnchor="middle" fontSize={9} fill={col[q.dBA]} fontFamily="IBM Plex Mono,monospace" fontWeight={700}>{`${q.dBA} dBA · ${Math.round(U.len(q.g))} ${U.lenU}`}</text>
                          </g>
                        ))}
                        {/* Rotors at their stations, at their disc radius */}
                        {M.rotors.map((r,i)=>(
                          <circle key={i} data-rotor={i} cx={r.sx} cy={r.sy} r={r.sr}
                            fill={SC.advisory} fillOpacity={0.067} stroke={SC.advisory} strokeWidth={1}/>
                        ))}
                        {/* The source: the rotors' centroid */}
                        <line x1={M.cx-5} y1={M.cy} x2={M.cx+5} y2={M.cy} stroke={SC.amber} strokeWidth={1.5}/>
                        <line x1={M.cx} y1={M.cy-5} x2={M.cx} y2={M.cy+5} stroke={SC.amber} strokeWidth={1.5}/>
                        {/* Scale bar: one grid step */}
                        <line data-scalebar={M.step} x1={M.W-90} y1={M.H-20} x2={M.W-90+M.step*M.scale} y2={M.H-20} stroke={SC.muted} strokeWidth={2}/>
                        <text x={M.W-90} y={M.H-8} fontSize={9} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">0</text>
                        <text x={M.W-90+M.step*M.scale} y={M.H-8} fontSize={9} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">{U.len(M.step)}{U.lenU}</text>
                        {/* Legend */}
                        <text x={10} y={20} fontSize={10} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">Hover noise contours on the ground</text>
                        <text x={10} y={34} fontSize={9} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">BPF={SR.BPF.toFixed(0)}Hz · Vtip={U.speed(SR.TipSpd)}{U.speedU} · {M.rotors.length} rotors</text>
                      </svg>
                      {off.length>0&&<div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginTop:6,lineHeight:1.6}}>
                        {`Not reached on the ground: ${off.map(q=>`${q.dBA} dBA (${Math.round(U.len(q.r))} ${U.lenU} from the source)`).join(", ")}${off.length>1?", all":","} inside the ${Math.round(U.len(M.hHover))} ${U.lenU} height.`}
                      </div>}
                    </>);
                  })()}
                </Panel>

                <Panel title={`What the Level at ${dist(1)} Is Made Of`}>
                  {levelParts(SR).map(({name,shown})=>(
                    <div key={name} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"4px 0",borderBottom:`1px solid ${SC.border}22`}}>
                      <span style={text(10,SC.text)}>{name}</span>
                      <span style={text(11,SC.text,{fontWeight:700,whiteSpace:"nowrap"})}>{shown}</span>
                    </div>
                  ))}
                  <div style={text(10,SC.muted,{marginTop:8})}>
                    A-weighted. The terms are summed as energies, so they do not add up as decibels. At {dist(1)} the point is inside
                    the rotor's own disc: the number is a reference for the distance law, not a level anybody hears.
                  </div>
                </Panel>

                {/* ── Acoustic Model Methodology ── */}
                <Panel title="The Model as Coded">
                  <div style={{display:'flex',flexDirection:'column',gap:10}}>
                            <div style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:8,padding:'14px 16px'}}>
                              {[
                                ['Thrust and disc loading',
                                 'T = MTOW·g / N     DL = T / πR²',
                                 'Hover equilibrium, not the design thrust-to-weight ratio.'],
                                ['Tonal level of the first harmonic, one rotor, 1 m',
                                 'p = J₁(x)·B·Ω·T / (4π·r₀·ρ·c₀²·√2),  x = B·Ω·0.8R / c₀     SPL₁ = 20·log₁₀(p / 20 µPa) + K_cal − 5·log₁₀(1 − M²)',
                                 'Not Gutin’s equation, and not a pressure in its units (audit F-88).'],
                                ['Calibration term',
                                 `K_cal = K_base + 5·log₁₀(DL/500) + 8·(M/0.58 − 1) − 1.5·(B − 6)${K==null?'':` = ${K} dB`}`,
                                 'This tool’s own constants. The data they were fitted to is not held.'],
                                ['Harmonics',
                                 'SPL_n = SPL₁ − α·(n − 1),  n = 1…10,  α = 4 − 5·(M − 0.58) − 1.5·log₁₀(DL/500), kept between 2 and 7 dB',
                                 'Each is A-weighted at its own frequency (IEC 61672) and the ten are summed as energies.'],
                                ['Broadband level',
                                 'dBA = tonal − 8 + 50·log₁₀(M/0.58) − 2·log₁₀(Re_tip / 1.5×10⁶)',
                                 'Defined off the tonal level, so it inherits every tonal term (audit F-88).'],
                                ['Vortex-shedding level',
                                 `SPL = 20·log₁₀[k₂·(0.7·V_tip / 152.4)·√(DL·T/σ)] + 20·log₁₀ 152.4,  k₂ = ${SCHLEGEL_K2_SI.toFixed(6)}`,
                                 'A-weighted at 0.28·0.7·V_tip / t, t the blade’s projected thickness. The SI value of the published constant is 0.42589 (audit F-87).'],
                                ['All rotors',
                                 'L(1 m) = 10·log₁₀ Σ 10^(L/10) over the three terms + 10·log₁₀ N − 1 − 0.15·max(0, N − 6)',
                                 'The last two terms are a fixed interaction debit of this tool’s own.'],
                                ['Distance',
                                 `L(r) = L(1 m) − 20·log₁₀ r − a·r + 2.5 beyond 10 m,  a = 1.5 + 0.5·log₁₀(3.5·BPF/100) = ${rate.toFixed(2)} dB/km`,
                                 'Spherical spreading, one absorption rate for every frequency and one ground term. Not the formula of ISO 9613-1.'],
                              ].map(([title,formula,note],i,a)=>(
                                <div key={i} style={{marginBottom:10,paddingBottom:10,borderBottom:i<a.length-1?`1px solid ${SC.border}22`:'none'}}>
                                  <div style={{fontSize:9,color:SC.muted,fontFamily:MONO,fontWeight:700,marginBottom:3}}>{title}</div>
                                  <div style={{fontSize:10,color:SC.text,fontFamily:MONO,marginBottom:2,overflowWrap:'anywhere'}}>{formula}</div>
                                  <div style={{fontSize:9,color:SC.muted,fontFamily:MONO}}>{note}</div>
                                </div>
                              ))}
                            </div>
                            <div style={text(10,SC.muted)}>Formulas in metres, kilograms, seconds and hertz. {NOISE_RANGE_TEXT}</div>
                  </div>
                </Panel>

              </div>
  );
}
