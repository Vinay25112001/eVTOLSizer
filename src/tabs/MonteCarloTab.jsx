import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip } from "../ui/chart.js";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from "recharts";
import { KPI, Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { niceTicks, labelRows, rowLabel, rowsMargin } from "../ui/axis-ticks.js";

/* THE DISTRIBUTION CHARTS ARE ON NUMBER AXES (CHG-022, audit F-G07, N-44).
   They were category axes: each bin centre, or each CDF sample, an equally
   spaced slot. A ReferenceLine at a value that was not exactly one of those
   slots (every mean, P95, the nominal MTOW, the 5 % and 25 % static-margin
   limits) was dropped without a word, and the CDF, whose x values are the
   sorted samples, came out a straight diagonal whatever the distribution.
   An axis runs over its data (a histogram: the first bin's left edge to
   the last bin's right edge, from src/lib/mc-stats.js buildHist), widened
   only for a marker that must show (keep: the nominal MTOW); any other
   marker is drawn when it falls inside. Ticks are round numbers of the
   display unit and the marker labels are stacked in rows
   (src/ui/axis-ticks.js). */
function spanAxis(lo0, hi0, marks, k = 1) {
  const keep = marks.filter((m) => m.keep && Number.isFinite(m.x)).map((m) => m.x);
  const lo = Math.min(lo0, ...keep), hi = Math.max(hi0, ...keep);
  const t = niceTicks(lo, hi, k);
  const shown = marks.filter((m) => Number.isFinite(m.x) && m.x >= lo && m.x <= hi);
  const { rows, n, padR } = labelRows(shown.map((m) => ({ ...m, fontSize: m.fs || 9 })), lo, hi);
  return { domain: [lo, hi], ticks: t.ticks, fmt: t.fmt, top: rowsMargin(n), padR,
           marks: shown.map((m, i) => ({ ...m, row: rows[i] })) };
}
const histAxis = (h, marks, k) => spanAxis(h[0].x0, h[h.length - 1].x1, marks, k);
const refLines = (A, yAxisId) => A.marks.map((m) => (
  <ReferenceLine key={m.text} {...(yAxisId ? { yAxisId } : {})} x={m.x} stroke={m.fill} strokeWidth={m.w || 1}
    strokeDasharray={m.dash || "4 2"} label={rowLabel(m.text, m.fill, m.fs || 9, m.row)}/>
));
/* THE STATIC MARGIN BAND IS THE ENGINE'S (SR.smMin, SR.smMax), as on the
   Stability tab. The bars were graded against the literals 5 % and 25 %,
   the band that tab retired; staticMarginCriterion() depends only on
   stabAugmentation, which no sample varies, so every sample has the
   nominal design's band. */
function mcAxes(mc, SR, U) {
  const mk = U.massK ?? 1, pk = U.powerK ?? 1, S = mc.SM.stats;   // S null: no wing, no static margin
  const band = Number.isFinite(SR?.smMin) && Number.isFinite(SR?.smMax) ? { lo: SR.smMin * 100, hi: SR.smMax * 100 } : null;
  const mean = (key, text, fill) => ({ x: mc[key].stats.mean, text, fill });
  return {
    band,
    MTOW: histAxis(mc.MTOW.hist, [
      { x: mc.MTOW.stats.mean, text: `μ=${U.mass(mc.MTOW.stats.mean)}`, fill: SC.amber, fs: 10, w: 2, dash: "6 3" },
      { x: mc.MTOW.stats.p95, text: `P95=${U.mass(mc.MTOW.stats.p95)}`, fill: SC.red, fs: 10, w: 2 },
      { x: SR.MTOW, text: `Nominal=${U.mass(SR.MTOW)}`, fill: SC.green, fs: 10, w: 2, keep: true },
    ], mk),
    CDF: spanAxis(mc.MTOW.cdf[0].x, mc.MTOW.cdf[mc.MTOW.cdf.length - 1].x, [
      { x: SR.MTOW, text: `Nominal ${U.mass(SR.MTOW)} ${U.massU}`, fill: SC.green, keep: true },
    ], mk),
    Etot: histAxis(mc.Etot.hist, [mean("Etot", `μ=${mc.Etot.stats.mean.toFixed(1)}`, SC.amber)], 1),
    SM: S && histAxis(mc.SM.hist, [
      ...(band ? [{ x: band.lo, text: `${+band.lo.toFixed(1)}%`, fill: SC.green, dash: "3 2" },
                  { x: band.hi, text: `${+band.hi.toFixed(1)}%`, fill: SC.green, dash: "3 2" }] : []),
      { x: S.mean, text: `μ=${S.mean.toFixed(1)}%`, fill: SC.amber },
    ], 1),
    Phov: histAxis(mc.Phov.hist, [mean("Phov", `μ=${U.power(mc.Phov.stats.mean)}${U.powerU}`, SC.amber)], pk),
    Wbat: histAxis(mc.Wbat.hist, [mean("Wbat", `μ=${U.mass(mc.Wbat.stats.mean)} ${U.massU}`, SC.green)], mk),
  };
}

/* Tab 9 — MonteCarlo.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function MonteCarloTab(ctx) {
  const { SR, TTP, U, mcN, mcRanges, mcResults, mcRunning, runMonteCarlo, setMcN, setMcRanges, tab } = ctx;
  const AX = mcResults?.MTOW?.hist?.length ? mcAxes(mcResults, SR, U) : null;
  const smIn = (v) => AX?.band && v >= AX.band.lo && v <= AX.band.hi;
  const smRaw = mcResults?.SM?.raw;
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>

                {/* Header */}
                <div style={{background:SC.panel,
                  border:`1px solid #7c3aed44`,borderRadius:10,padding:"16px 20px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.18em",marginBottom:6}}>UNCERTAINTY QUANTIFICATION — MONTE CARLO METHOD</div>
                  <div style={{fontSize:18,fontWeight:800,color:SC.text,letterSpacing:"-0.02em",marginBottom:6}}>
                    <span style={{color:SC.purple}}>Monte Carlo</span> Uncertainty Analysis
                  </div>
                  <div style={{fontSize:11,color:SC.muted,lineHeight:1.7,maxWidth:700}}>
                    Runs <span style={{color:SC.purple,fontWeight:700}}>{mcN.toLocaleString()} simulations</span>, each with parameters randomly sampled from their uncertainty distributions.
                    Produces probability distributions of MTOW, Energy, Hover Power, and Static Margin —
                    giving confidence intervals instead of single-point estimates.
                    Based on literature uncertainty bounds from <em>Raymer, Ng &amp; Willcox (MIT), and Sripad &amp; Viswanathan</em>.
                  </div>
                </div>

                {/* Parameter ranges config */}
                <Panel title="Uncertain Parameter Ranges — Click to Edit">
                  <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:12,lineHeight:1.6}}>
                    Each parameter is sampled from a <span style={{color:SC.purple}}>Normal distribution</span> (μ = midpoint, σ = range/6 so ±3σ covers full range) or
                    <span style={{color:SC.teal}}> Uniform distribution</span>.
                    Ranges are based on peer-reviewed eVTOL uncertainty literature.
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                    {[
                      {key:"sedCell",label:"Battery SED",unit:"Wh/kg",note:"±17% — Joby/Archer 2025 range"},
                      {key:"ewf",    label:"Empty Wt Frac",unit:"",note:"±14% — validated Joby/Lilium/Alia"},
                      {key:"LD",     label:"Lift/Drag L/D",unit:"",note:"±18% — conceptual design uncertainty"},
                      {key:"etaHov", label:"Hover FOM η",unit:"",note:"±11% — rotor efficiency spread"},
                      {key:"etaSys", label:"System η",unit:"",note:"±8% — motor+inverter chain"},
                      {key:"etaBat", label:"Battery η",unit:"",note:"±5% — NMC pack efficiency"},
                      {key:"AR",     label:"Aspect Ratio",unit:"",note:"±20% — wing design freedom"},
                      {key:"payload",label:"Payload",unit:"kg",note:"±10% — mission variation"},
                      {key:"propDiam",label:"Rotor Diameter",unit:"m",note:"±33% — configuration sweep"},
                      {key:"vCruise",label:"Cruise Speed",unit:"m/s",note:"±18% — mission profile variation"},
                      {key:"range",  label:"Mission Range",unit:"km",note:"±20% — route uncertainty"},
                      {key:"nPropHover",label:"No. Rotors",unit:"",note:"4–8 even values — config sweep"},
                    ].map(({key,label,unit,note})=>{
                      const r=mcRanges[key];
                      return(
                        <div key={key} style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:8,padding:"10px 12px"}}>
                          <div style={{fontSize:10,fontWeight:700,color:SC.purple,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6}}>{label}</div>
                          <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:4}}>
                            <div style={{flex:1}}>
                              <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:2}}>MIN</div>
                              <input type="number" value={r.min} step={key==="payload"?5:key==="sedCell"?5:key==="AR"?0.5:0.01}
                                onChange={evt=>setMcRanges(prev=>({...prev,[key]:{...prev[key],min:parseFloat(evt.target.value)||prev[key].min}}))}
                                style={{width:"100%",boxSizing:"border-box",background:SC.panel,border:`1px solid ${SC.border}`,
                                  borderRadius:4,color:SC.text,fontSize:11,padding:"4px 6px",fontFamily:"'IBM Plex Mono',monospace",outline:"none"}}/>
                            </div>
                            <div style={{flex:1}}>
                              <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:2}}>MAX</div>
                              <input type="number" value={r.max} step={key==="payload"?5:key==="sedCell"?5:key==="AR"?0.5:0.01}
                                onChange={evt=>setMcRanges(prev=>({...prev,[key]:{...prev[key],max:parseFloat(evt.target.value)||prev[key].max}}))}
                                style={{width:"100%",boxSizing:"border-box",background:SC.panel,border:`1px solid ${SC.border}`,
                                  borderRadius:4,color:SC.text,fontSize:11,padding:"4px 6px",fontFamily:"'IBM Plex Mono',monospace",outline:"none"}}/>
                            </div>
                          </div>
                          <div style={{display:"flex",gap:4,marginBottom:4}}>
                            {["normal","uniform"].map(d=>(
                              <button key={d} onClick={()=>setMcRanges(prev=>({...prev,[key]:{...prev[key],dist:d}}))} type="button"
                                style={{flex:1,padding:"3px 0",fontSize:8,fontFamily:"'IBM Plex Mono',monospace",cursor:"pointer",
                                  background:r.dist===d?SC.inset:"transparent",
                                  border:`1px solid ${r.dist===d?(d==="normal"?SC.purple:SC.teal):SC.border}`,
                                  color:r.dist===d?(d==="normal"?SC.purple:SC.teal):SC.muted,fontWeight:r.dist===d?600:400,borderRadius:3}}>
                                {d==="normal"?"𝒩 Normal":"⊡ Uniform"}
                              </button>
                            ))}
                          </div>
                          <div style={{fontSize:8,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace"}}>{note}</div>
                          {unit&&<div style={{fontSize:8,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace"}}>{unit}</div>}
                          {/* mini range bar */}
                          <div style={{marginTop:6,height:4,background:SC.border,borderRadius:2,position:"relative"}}>
                            <div style={{position:"absolute",left:"10%",right:"10%",top:0,height:"100%",
                              background:r.dist==="normal"?SC.purple:SC.teal,borderRadius:2,opacity:0.6}}/>
                            <div style={{position:"absolute",left:"50%",top:-3,width:2,height:10,
                              background:SC.amber,transform:"translateX(-50%)"}}/>
                          </div>
                          <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginTop:2}}>
                            <span>{r.min}</span><span>μ={(+((r.min+r.max)/2).toFixed(2))}</span><span>{r.max}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* N slider + run button */}
                  <div style={{display:"flex",alignItems:"center",gap:16,marginTop:16,padding:"12px 16px",
                    background:SC.bg,borderRadius:8,border:`1px solid ${SC.border}`}}>
                    <div style={{flex:1}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                        <span style={{fontSize:11,color:SC.text,fontFamily:"'IBM Plex Mono',monospace"}}>
                          Simulations: <span style={{color:SC.purple,fontWeight:700}}>{mcN.toLocaleString()}</span>
                        </span>
                        <span style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
                          ~{(mcN*0.06).toFixed(0)}ms runtime
                        </span>
                      </div>
                      <input type="range" min={100} max={5000} step={100} value={mcN}
                        onChange={evt=>setMcN(+evt.target.value)}
                        style={{width:"100%",accentColor:"#7c3aed",cursor:"pointer"}}/>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:9,color:SC.muted,marginTop:2}}>
                        <span>100 (fast)</span><span>5000 (precise)</span>
                      </div>
                    </div>
                    <button onClick={runMonteCarlo} disabled={mcRunning} type="button"
                      style={{padding:"12px 28px",
                        background:mcRunning?"transparent":`linear-gradient(135deg,#4c1d95,#6d28d9)`,
                        border:`2px solid #7c3aed`,borderRadius:8,color:mcRunning?SC.muted:"#e9d5ff",
                        fontSize:13,fontWeight:800,cursor:mcRunning?"not-allowed":"pointer",
                        fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.05em",
                        boxShadow:mcRunning?"none":"0 0 20px #7c3aed44",
                        transition:"all 0.2s"}}>
                      {mcRunning?"⟳ Running...":"Run Monte Carlo"}
                    </button>
                  </div>
                </Panel>

                {/* Results */}
                {!mcResults&&!mcRunning&&(
                  <div style={{textAlign:"center",padding:"48px 0",color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
                    
                    <div style={{fontSize:14,fontWeight:600,color:SC.text,marginBottom:8}}>No simulation run yet</div>
                    <div style={{fontSize:12,color:SC.muted}}>Configure ranges above and click <span style={{color:SC.purple}}>Run Monte Carlo</span></div>
                  </div>
                )}
                {mcRunning&&(
                  <div style={{textAlign:"center",padding:"48px 0",color:SC.purple,fontFamily:"'IBM Plex Mono',monospace"}}>
                    <div style={{fontSize:36,marginBottom:12,animation:"spin 1s linear infinite",display:"inline-block"}}>⟳</div>
                    <div style={{fontSize:14,fontWeight:700}}>Running {mcN.toLocaleString()} simulations...</div>
                    <div style={{fontSize:11,color:SC.muted,marginTop:6}}>Each calling the full eVTOL physics engine</div>
                  </div>
                )}

                {mcResults&&!AX&&(
                  <div data-mc-empty style={{fontSize:11,color:SC.amber,padding:"10px 12px",fontFamily:"'IBM Plex Mono',monospace"}}>
                    None of the {mcResults.N} samples gave a design between 500 and 6000 kg, so there is no distribution to show.
                    Narrow the input ranges above.
                  </div>
                )}
                {mcResults&&AX&&(
                  <>
                    {/* Summary KPIs */}
                    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                      <KPI label="Simulations Run" value={mcResults.N.toLocaleString()} unit="" color={SC.purple} sub={`${mcResults.failCount} failed/invalid`}/>
                      <KPI label="Feasible Designs" value={mcResults.feasRate+"%"} unit="" color={+mcResults.feasRate>70?SC.green:+mcResults.feasRate>40?SC.amber:SC.red} sub="pass all checks"/>
                      <KPI label="Mean MTOW" value={U.mass(mcResults.MTOW.stats.mean)} unit={U.massU} color={SC.amber} sub={`σ = ${U.mass(mcResults.MTOW.stats.std)} ${U.massU}`}/>
                      <KPI label="P95 MTOW" value={U.mass(mcResults.MTOW.stats.p95)} unit={U.massU} color={SC.red} sub="95% of sampled designs below"/>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                      <KPI label="P5 MTOW (best)" value={U.mass(mcResults.MTOW.stats.p5)} unit={U.massU} color={SC.green} sub="5th percentile"/>
                      <KPI label="MTOW Range" value={`${U.mass(mcResults.MTOW.stats.min)}–${U.mass(mcResults.MTOW.stats.max)}`} unit={U.massU} color={SC.muted}/>
                      <KPI label="Mean Energy" value={mcResults.Etot.stats.mean.toFixed(2)} unit="kWh" color={SC.teal} sub={`σ = ${mcResults.Etot.stats.std.toFixed(2)}`}/>
                      <KPI label="Mean Hover Pwr" value={U.power(mcResults.Phov.stats.mean)} unit={U.powerU} color={SC.blue} sub={`σ = ${U.power(mcResults.Phov.stats.std)}`}/>
                    </div>

                    {/* MTOW Probability Distribution */}
                    <Panel title={`MTOW Probability Distribution — ${mcResults.N.toLocaleString()} Monte Carlo Samples`} ht={320} onSave={true}>
                      <div style={{fontSize:10,color:SC.muted,marginBottom:6,paddingLeft:4,fontFamily:"'IBM Plex Mono',monospace"}}>
                        Each bar = number of sampled designs in that MTOW bin (40 equal bins, smallest to largest sample).
                        <span style={{color:SC.green}}> Nominal MTOW = {U.mass(SR.MTOW)} {U.massU}</span> (deterministic).
                        <span style={{color:SC.amber}}> Mean = {U.mass(mcResults.MTOW.stats.mean)} {U.massU}</span>.
                        <span style={{color:SC.red}}> P95 = {U.mass(mcResults.MTOW.stats.p95)} {U.massU}</span>.
                      </div>
                      <ResponsiveContainer width="100%" height={255}>
                        <ComposedChart data={mcResults.MTOW.hist} margin={{top:AX.MTOW.top,right:Math.max(20,AX.MTOW.padR),left:5,bottom:20}}>
                          <CartesianGrid {...chartGrid()}/>
                          <XAxis type="number" dataKey="x" domain={AX.MTOW.domain} ticks={AX.MTOW.ticks} tickFormatter={AX.MTOW.fmt} tick={{fontSize:9,fill:SC.muted}}
                            label={{value:`MTOW (${U.massU})`,position:"insideBottom",offset:-6,fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                          {/* One value axis. A second, "% of runs", drew the same counts
                              again on its own scale, so the line did not meet the bars it
                              restated; the tooltip gives the share instead (CHG-022). */}
                          <YAxis yAxisId="left" tick={{fontSize:9,fill:SC.muted}}
                            label={{value:"Count",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                          <Tooltip {...TTP} labelFormatter={v=>`${U.mass(v)} ${U.massU}`} formatter={(v,n,pr)=>[`${v} (${pr?.payload?.pct}% of runs)`,"Count"]}/>
                          <Bar isAnimationActive={false} yAxisId="left" dataKey="count" fill={SC.purple} opacity={0.8} name="Count" radius={[2,2,0,0]}/>
                          {refLines(AX.MTOW,"left")}
                        </ComposedChart>
                      </ResponsiveContainer>
                    </Panel>

                    {/* CDF */}
                    <Panel title="Cumulative Distribution Function (CDF) — MTOW" ht={290} onSave={true}>
                      <div style={{fontSize:10,color:SC.muted,marginBottom:6,paddingLeft:4,fontFamily:"'IBM Plex Mono',monospace"}}>
                        Read as: <span style={{color:SC.green}}>P(MTOW ≤ x)</span> among the sampled designs. Where the curve crosses the <span style={{color:SC.amber}}>P90 line</span>,
                        90% of the samples drawn from the input ranges above have a lower MTOW.
                      </div>
                      <ResponsiveContainer width="100%" height={230}>
                        <AreaChart data={mcResults.MTOW.cdf} margin={{top:AX.CDF.top,right:Math.max(30,AX.CDF.padR),left:5,bottom:20}}>
                          <defs><linearGradient id="cdfg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={SC.purple} stopOpacity={0.4}/>
                            <stop offset="95%" stopColor={SC.purple} stopOpacity={0.02}/>
                          </linearGradient></defs>
                          <CartesianGrid {...chartGrid()}/>
                          <XAxis type="number" dataKey="x" domain={AX.CDF.domain} ticks={AX.CDF.ticks} tickFormatter={AX.CDF.fmt} tick={{fontSize:9,fill:SC.muted}}
                            label={{value:`MTOW (${U.massU})`,position:"insideBottom",offset:-6,fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                          <YAxis domain={[0,100]} tick={{fontSize:9,fill:SC.muted}}
                            label={{value:"Probability (%)",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:11,fill:SC.muted}} {...chartAxis()}/>
                          <Tooltip {...TTP} labelFormatter={v=>`${U.mass(v)} ${U.massU}`} formatter={(v,n)=>[`${v}%`,"P(MTOW ≤ x)"]}/>
                          <Area isAnimationActive={false} type="monotone" dataKey="cdf" stroke={SC.purple} strokeWidth={2.5} fill="url(#cdfg)" dot={false} name="CDF"/>
                          <ReferenceLine y={50}  stroke={SC.muted}   strokeDasharray="4 2" label={{value:"P50",fill:SC.muted,fontSize:9,position:"right"}}/>
                          {/* P90 and P95 are 5 % apart, about 8 px on this chart: the labels
                              go 4 px below and above their lines so they do not overprint.
                              The right margin (30) holds a label 5 px past the plot. */}
                          <ReferenceLine y={90}  stroke={SC.amber}   strokeDasharray="4 2" label={{value:"P90",fill:SC.amber,fontSize:9,position:"right",dy:4}}/>
                          <ReferenceLine y={95}  stroke={SC.red}     strokeDasharray="4 2" label={{value:"P95",fill:SC.red,fontSize:9,position:"right",dy:-4}}/>
                          {refLines(AX.CDF)}
                        </AreaChart>
                      </ResponsiveContainer>
                    </Panel>

                    {/* Other distributions row */}
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                      <Panel title="Total Energy Distribution (kWh)" ht={240} onSave={true}>
                        <ResponsiveContainer width="100%" height={195}>
                          <BarChart data={mcResults.Etot.hist} margin={{top:AX.Etot.top,right:Math.max(10,AX.Etot.padR),left:-10,bottom:16}}>
                            <CartesianGrid {...chartGrid()}/>
                            <XAxis type="number" dataKey="x" domain={AX.Etot.domain} ticks={AX.Etot.ticks} tickFormatter={AX.Etot.fmt} tick={{fontSize:9,fill:SC.muted}}
                              label={{value:"Energy (kWh)",position:"insideBottom",offset:-6,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                            <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                            <Tooltip {...TTP} {...chartTooltip()} labelFormatter={v=>`${(+v).toFixed(1)} kWh`}/>
                            <Bar isAnimationActive={false} dataKey="count" fill={SC.teal} opacity={0.8} radius={[2,2,0,0]}/>
                            {refLines(AX.Etot)}
                          </BarChart>
                        </ResponsiveContainer>
                      </Panel>
                      <Panel title="Static Margin Distribution (% MAC)" ht={240} onSave={true}>
                        {!AX.SM&&(
                          <div data-sm-none style={{fontSize:11,color:SC.muted,padding:"14px 4px",fontFamily:"'IBM Plex Mono',monospace"}}>
                            No static margin: this configuration has no wing, so the engine computes no neutral point.
                          </div>
                        )}
                        {AX.SM&&AX.band&&Array.isArray(smRaw)&&(
                          <div data-sm-band style={{fontSize:10,color:SC.muted,paddingLeft:4,fontFamily:"'IBM Plex Mono',monospace"}}>
                            {smRaw.filter(smIn).length} of {smRaw.length} samples inside the {SR.smCriterionLabel} band, {+AX.band.lo.toFixed(1)} to {+AX.band.hi.toFixed(1)}% MAC{SR.smAdvisory?" (advisory)":""}.
                          </div>
                        )}
                        {AX.SM&&<ResponsiveContainer width="100%" height={180}>
                          <BarChart data={mcResults.SM.hist} margin={{top:AX.SM.top,right:Math.max(10,AX.SM.padR),left:-10,bottom:16}}>
                            <CartesianGrid {...chartGrid()}/>
                            <XAxis type="number" dataKey="x" domain={AX.SM.domain} ticks={AX.SM.ticks} tickFormatter={AX.SM.fmt} tick={{fontSize:9,fill:SC.muted}}
                              label={{value:"SM (% MAC)",position:"insideBottom",offset:-6,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                            <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                            <Tooltip {...TTP} {...chartTooltip()} labelFormatter={v=>`${(+v).toFixed(2)} % MAC`}/>
                            <Bar isAnimationActive={false} dataKey="count" radius={[2,2,0,0]}>
                              {mcResults.SM.hist.map((d,i)=>(
                                <Cell key={i} fill={!AX.band?SC.teal:smIn(d.x)?SC.green:SC.red} opacity={0.8}/>
                              ))}
                            </Bar>
                            {refLines(AX.SM)}
                          </BarChart>
                        </ResponsiveContainer>}
                      </Panel>
                      <Panel title={`Hover Power Distribution (${U.powerU})`} ht={240} onSave={true}>
                        <ResponsiveContainer width="100%" height={195}>
                          <BarChart data={mcResults.Phov.hist} margin={{top:AX.Phov.top,right:Math.max(10,AX.Phov.padR),left:-10,bottom:16}}>
                            <CartesianGrid {...chartGrid()}/>
                            <XAxis type="number" dataKey="x" domain={AX.Phov.domain} ticks={AX.Phov.ticks} tickFormatter={AX.Phov.fmt} tick={{fontSize:9,fill:SC.muted}}
                              label={{value:`Hover Power (${U.powerU})`,position:"insideBottom",offset:-6,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                            <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                            <Tooltip {...TTP} {...chartTooltip()} labelFormatter={v=>`${U.power(v)} ${U.powerU}`}/>
                            <Bar isAnimationActive={false} dataKey="count" fill={SC.blue} opacity={0.8} radius={[2,2,0,0]}/>
                            {refLines(AX.Phov)}
                          </BarChart>
                        </ResponsiveContainer>
                      </Panel>
                      <Panel title={`Battery Mass Distribution (${U.massU})`} ht={240} onSave={true}>
                        <ResponsiveContainer width="100%" height={195}>
                          <BarChart data={mcResults.Wbat.hist} margin={{top:AX.Wbat.top,right:Math.max(10,AX.Wbat.padR),left:-10,bottom:16}}>
                            <CartesianGrid {...chartGrid()}/>
                            <XAxis type="number" dataKey="x" domain={AX.Wbat.domain} ticks={AX.Wbat.ticks} tickFormatter={AX.Wbat.fmt} tick={{fontSize:9,fill:SC.muted}}
                              label={{value:`Battery Mass (${U.massU})`,position:"insideBottom",offset:-6,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                            <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                            <Tooltip {...TTP} {...chartTooltip()} labelFormatter={v=>`${U.mass(v)} ${U.massU}`}/>
                            <Bar isAnimationActive={false} dataKey="count" fill={SC.amber} opacity={0.8} radius={[2,2,0,0]}/>
                            {refLines(AX.Wbat)}
                          </BarChart>
                        </ResponsiveContainer>
                      </Panel>
                    </div>

                    {/* Statistics Table */}
                    <Panel title="Full Statistical Summary — All Output Quantities">
                      <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:10}}>
                        P5/P50/P95 = 5th, 50th, 95th percentile. σ = standard deviation. CV = coefficient of variation (σ/μ) — lower is more robust.
                      </div>
                      <div style={{overflowX:"auto"}}>
                        <table style={{width:"100%",borderCollapse:"collapse",fontSize:10,fontFamily:"'IBM Plex Mono',monospace"}}>
                          <thead>
                            <tr style={{background:SC.panel}}>
                              {["Quantity","Unit","Min","P5","P25","Median","P75","P95","Max","Mean","σ","CV %"].map(hdr=>(
                                <th key={hdr} style={{padding:"5px 8px",color:SC.muted,fontWeight:600,textAlign:"right",
                                  fontSize:9,letterSpacing:"0.04em"}}>{hdr}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              ["MTOW",U.massU,mcResults.MTOW.stats,SC.amber,U.massK??1],
                              ["Total Energy","kWh",mcResults.Etot.stats,SC.teal,1],
                              ["Hover Power",U.powerU,mcResults.Phov.stats,SC.blue,U.powerK??1],
                              ["Battery Mass",U.massU,mcResults.Wbat.stats,SC.amber,U.massK??1],
                              ["Actual L/D","",mcResults.LDact.stats,SC.green,1],
                              ["Static Margin","%",mcResults.SM.stats,SC.green,1],
                            ].filter(([,,s])=>s).map(([name,unit,s,col,k],i)=>{
                              const cv=(s.std/Math.abs(s.mean)*100);
                              return(
                                <tr key={i} style={{borderTop:`1px solid ${SC.border}`,background:i%2?SC.inset:SC.bg}}>
                                  <td style={{padding:"5px 8px",color:col,fontWeight:700}}>{name}</td>
                                  <td style={{padding:"5px 8px",color:SC.muted,textAlign:"right"}}>{unit}</td>
                                  {[s.min,s.p5,s.p25,s.p50,s.p75,s.p95,s.max,s.mean,s.std].map((statVal,j)=>(
                                    <td key={j} style={{padding:"5px 8px",color:j===7?col:SC.text,
                                      fontWeight:j===7?700:400,textAlign:"right"}}>{Number.isFinite(statVal)?(statVal*k).toFixed(j>=7?2:1):"—"}</td>
                                  ))}
                                  <td style={{padding:"5px 8px",textAlign:"right",
                                    color:cv<5?SC.green:cv<15?SC.amber:SC.red,fontWeight:700}}>
                                    {cv.toFixed(1)}%
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div style={{marginTop:10,padding:"8px 12px",background:`${"#a78bfa"}11`,
                        border:`1px solid ${"#a78bfa"}44`,borderRadius:6,fontSize:10,
                        color:SC.purple,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>
                         <strong>Key insight:</strong> There is a <strong>{(mcResults.MTOW.stats.p95/mcResults.MTOW.stats.p50*100-100).toFixed(1)}% mass growth risk</strong> from
                        P50→P95. Sizing the structure and battery for the <strong>P95 MTOW = {U.mass(mcResults.MTOW.stats.p95)} {U.massU}</strong> covers
                        95% of the sampled technology combinations, under the uncertainty ranges set above.
                        Feasibility rate: <strong style={{color:+mcResults.feasRate>70?SC.green:SC.red}}>{mcResults.feasRate}%</strong> of designs pass all constraints.
                      </div>
                    </Panel>
                  </>
                )}
              </div>
            
  );
}
