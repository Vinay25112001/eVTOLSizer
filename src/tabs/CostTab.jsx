import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
  PieChart,
  Pie,
} from "recharts";
import { KPI, Panel } from "../ui/primitives.jsx";
import { DOC_CONSTANTS as K, unsourcedConstants } from "../engine/economics/doc-constants.js";
import { docModel, sohAt, FARE_SCENARIOS, COST_MODEL_LIMITS } from "../lib/doc-model.js";
import { SC } from "../lib/theme.js";
import { numberAxis } from "../ui/axis-ticks.js";

/* Tab 12 — Cost.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function CostTab(ctx) {
  const { SR, TTP, costCellKwh, costElecRate, costFlightsPerDay, costMotorPerKw, darkMode, params, setCostCellKwh, setCostElecRate, setCostFlightsPerDay, setCostMotorPerKw, tab } = ctx;

              /* DIRECT OPERATING COST: one model, src/lib/doc-model.js, which the report's appendix D11 calls too
                 (CHG-037). Every constant and its status is in engine/economics/doc-constants.js, and the panel at the
                 bottom of this tab prints them from that table. Per-distance figures are over the MISSION range; the
                 tab used the mission plus the reserve distance. Revenue counts the seats break-even counts. */
              const M = docModel(SR, params, { elecRate: costElecRate, cellKwh: costCellKwh, motorPerKw: costMotorPerKw, flightsPerDay: costFlightsPerDay });
              const { flightsPerYear, daysPerYear, flightHours: flightDuration_hr, distanceKm: tripDist_km, nSeats, cRate: CrateHov,
                gridKwh: energyPerFlight_kWh, energy: energyCost_per_flight, cycles: effectiveCycles, dod: chargeDepth,
                battery: battCost_per_flight, maintenance: maintenanceCost_per_flight, motors: motorCost_per_flight,
                insurance: insuranceCost_per_flight, vertiport: vertiportFee_per_flight, operator: operatorCost_per_flight,
                cert: certCost_per_flight, total: totalCost_per_flight, perKm: cost_per_km, perSeatKm: cost_per_seat_km,
                fare: farePerKm, loadFactor, revenue: revenuePerFlight, annualRevenue, annualCost, annualProfit,
                margin: profitMargin, aircraftCost, payback: paybackYears, breakEvenLF, breakEvenFare: breakEvenFare_km,
                heliPerKm: helicopter_cost_per_km, vsHeliPct: savings_vs_heli_pct } = M;
              const flightsPerDay = M.inputs.flightsPerDay, electricityRate_kWh = M.inputs.elecRate;
              const batteryCycles = K.batteryCyclesRated.value;
              const vsHeliText = `${Math.abs(savings_vs_heli_pct).toFixed(0)}% ${savings_vs_heli_pct >= 0 ? "cheaper" : "costlier"}`;

              // profit against load factor for three fares, per flight
              const fareScenarios = FARE_SCENARIOS.map((s, i) => ({ ...s, col: [SC.nominal, SC.caution, "#8b5cf6"][i], beLF: M.breakEvenLFAt(s.fare) }));
              const profitVsLF = Array.from({length:11},(_,i)=>{
                const lf = i / 10;
                const obj = {lf: +(lf*100).toFixed(0)};
                fareScenarios.forEach(s=>{ obj[s.label] = +(s.fare * tripDist_km * nSeats * lf - totalCost_per_flight).toFixed(0); });
                return obj;
              });

              // battery state of health against cycles: an assumed curve with no known source (the report's figure 6)
              const degradationData = Array.from({length:11},(_,i)=>{
                const cycles = i * batteryCycles / 10;
                const SoH = sohAt(cycles, batteryCycles);
                return {cycles:+cycles.toFixed(0), SoH:+(SoH*100).toFixed(1),
                  capacity:+(SoH*SR.PackkWh).toFixed(2)};
              });

              // Cost breakdown for pie
              const costParts=[
                {name:"Battery",    val:+battCost_per_flight.toFixed(2),        col:SC.caution},
                {name:"Maintenance",val:+maintenanceCost_per_flight.toFixed(2), col:"#8b5cf6"},
                {name:"Insurance",  val:+insuranceCost_per_flight.toFixed(2),   col:SC.warning},
                {name:"Energy",     val:+energyCost_per_flight.toFixed(2),      col:SC.nominal},
                {name:"Motors",     val:+motorCost_per_flight.toFixed(2),       col:SC.advisory},
                {name:"Vertiport",  val:+vertiportFee_per_flight.toFixed(2),    col:"#14b8a6"},
                {name:"Operator",   val:+operatorCost_per_flight.toFixed(2),    col:"#6c757d"},
                {name:"Cert/Airw.", val:+certCost_per_flight.toFixed(2),        col:"#ec4899"},
              ];

              return(
              <div style={{display:"flex",flexDirection:"column",gap:12}}>

                {/* A cost model for a battery aircraft, stated as such when the
                    design burns fuel: no fuel price, no turboshaft overhaul
                    cost is modelled, so the figures below do not describe it. */}
                {SR.powertrain==="turboelectric"&&(
                  <div role="alert" data-cost-powertrain-note="1"
                    style={{border:`1px solid ${SC.red}`,borderLeft:`4px solid ${SC.red}`,borderRadius:6,padding:"8px 12px",
                      background:SC.panel,color:SC.text,fontSize:11,fontFamily:"'IBM Plex Sans',system-ui,sans-serif",lineHeight:1.5}}>
                    <b style={{color:SC.red}}>Not a cost for this aircraft.</b> This tab prices electricity and battery
                    cycling. The design is turboelectric: it burns {SR.fuelBurnKg} kg of fuel per mission, and neither a fuel
                    price nor turboshaft maintenance is modelled here. Energy and battery lines below describe a battery
                    aircraft of the same size, not this one.
                  </div>
                )}

                {/* Cost Assumption Sliders */}
                <div style={{background:SC.panel,border:`1px solid ${SC.green}33`,borderRadius:8,padding:"12px 16px"}}>
                  <div style={{fontSize:11,color:SC.muted,textTransform:"uppercase",letterSpacing:"0.08em",
                    fontFamily:"'IBM Plex Sans',system-ui,sans-serif",marginBottom:10,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
                    Adjustable Cost Assumptions — drag to update DOC live
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
                    {[
                      ["Electricity Rate","$/kWh",costElecRate,0.08,0.40,0.01,setCostElecRate,"starts at $0.16; no source checked"],
                      ["Cell Cost","$/kWh",costCellKwh,60,250,1,setCostCellKwh,`at ${K.cellCostRefSED.value} Wh/kg; starts at $149, no source checked`],
                      ["Motor Cost","$/kW",costMotorPerKw,40,300,5,setCostMotorPerKw,"replacement cost per kW; starts at $100, no source"],
                      ["Flights/Day","",costFlightsPerDay,4,20,1,setCostFlightsPerDay,`= ${M.flightHoursPerYear.toFixed(0)} flight h/yr; Booz Allen (2018) assumed 1,000-2,000`],
                    ].map(([lbl,unit,val,min,max,step,setter,note])=>(
                      <div key={lbl}>
                        <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                          <span style={{fontSize:11,color:SC.muted,fontFamily:"'IBM Plex Sans',system-ui,sans-serif"}}>{lbl}</span>
                          <span style={{fontSize:11,fontWeight:700,color:SC.green,fontFamily:"'IBM Plex Mono',monospace"}}>{typeof val==='number'&&step<1?val.toFixed(2):val}{unit?` ${unit}`:""}</span>
                        </div>
                        <input type="range" min={min} max={max} step={step} value={val}
                          onChange={e=>setter(parseFloat(e.target.value))}
                          style={{width:"100%",accentColor:SC.green}}/>
                        <div style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginTop:2}}>{note}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Header */}
                <div style={{background:darkMode?"linear-gradient(135deg,#0d1a0d,#0a1f14)":SC.panel,
                  border:`1px solid #22c55e44`,borderRadius:10,padding:"16px 20px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.18em",marginBottom:6}}>$/FLIGHT ECONOMICS — LIFECYCLE COST MODEL</div>
                  <div style={{fontSize:18,fontWeight:800,color:SC.text,marginBottom:6}}>
                    <span style={{color:SC.green}}>Cost</span> Estimator & ROI Analysis
                  </div>
                  <div style={{fontSize:11,color:SC.muted,lineHeight:1.7}}>
                    A direct operating cost built from the {Object.keys(K).length} constants and {Object.keys(COST_MODEL_LIMITS).length} limits listed at the bottom of this tab;
                    {unsourcedConstants().length+Object.keys(COST_MODEL_LIMITS).length} of them have no source, and nothing here is checked against an operator's costs. The report's appendix D11 runs the same model.
                    Assumes <strong style={{color:SC.green}}>{flightsPerDay} flights/day · {daysPerYear} days/yr · {tripDist_km.toFixed(1)} km mission · {(loadFactor*100).toFixed(0)}% load factor</strong>.
                    US dollars, not brought to one year. Maintenance scaled to flight duration ({(flightDuration_hr*60).toFixed(0)} min/flight).
                  </div>
                </div>

                {/* Top KPIs */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                  <KPI label="Total DOC / Flight" value={`$${totalCost_per_flight.toFixed(0)}`} unit=""
                    color={SC.amber} sub={`$${cost_per_km.toFixed(2)}/km · $${cost_per_seat_km.toFixed(2)}/seat-km`}/>
                  <KPI label="vs Helicopter" value={vsHeliText} unit=""
                    color={savings_vs_heli_pct>0?SC.green:SC.red}
                    sub={`benchmark $${helicopter_cost_per_km}/km — unsourced`}/>
                  <KPI label="Annual Profit" value={annualProfit>0?`$${(annualProfit/1000).toFixed(0)}k`:"Not viable"} unit=""
                    color={annualProfit>0?SC.green:SC.red}
                    sub={`Margin: ${profitMargin.toFixed(1)}%`}/>
                  <KPI label="Payback Period" value={paybackYears===Infinity||paybackYears>99?"N/A":`${paybackYears.toFixed(1)} yrs`} unit=""
                    color={paybackYears<5?SC.green:paybackYears<10?SC.amber:SC.red}
                    sub={annualProfit>0?`Aircraft: $${(aircraftCost/1000).toFixed(0)}k`:"Profit negative → no payback"}/>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
                  <KPI label="Energy Cost/Flight" value={`$${energyCost_per_flight.toFixed(2)}`} unit=""
                    color={SC.teal} sub={`${energyPerFlight_kWh.toFixed(1)} kWh × $${electricityRate_kWh.toFixed(2)}/kWh`}/>
                  <KPI label="Battery Cost/Flight" value={`$${battCost_per_flight.toFixed(2)}`} unit=""
                    color={SC.amber} sub={`${effectiveCycles} cycles · ${(chargeDepth*100).toFixed(0)}% DoD · ${CrateHov.toFixed(1)}C`}/>
                  <KPI label="Break-Even Load Factor" value={`${(breakEvenLF*100).toFixed(1)}%`} unit=""
                    color={breakEvenLF<0.7?SC.green:breakEvenLF<0.9?SC.amber:SC.red}
                    sub={`Need $${breakEvenFare_km.toFixed(2)}/km at ${(loadFactor*100).toFixed(0)}% LF`}/>
                  <KPI label="Revenue/Flight" value={`$${revenuePerFlight.toFixed(0)}`} unit=""
                    color={SC.green} sub={`${nSeats} seats · ${(loadFactor*100).toFixed(0)}% LF · $${farePerKm}/km`}/>
                </div>

                {/* Cost breakdown + battery degradation */}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <Panel title="Cost Breakdown per Flight ($)" ht={280} onSave={true}>
                    <ResponsiveContainer width="100%" height={235}>
                      <PieChart>
                        <Pie isAnimationActive={false} data={costParts} dataKey="val" nameKey="name"
                          cx="50%" cy="50%" innerRadius={50} outerRadius={90} paddingAngle={2}>
                          {costParts.map((cp,i)=><Cell key={i} fill={cp.col}/>)}
                        </Pie>
                        <Tooltip {...TTP} formatter={(v)=>[`$${v}`,""]}/>
                        <Legend iconSize={8} wrapperStyle={{fontSize:10,color:SC.muted}} {...chartLegend()}/>
                      </PieChart>
                    </ResponsiveContainer>
                  </Panel>
                  <Panel title="Battery State of Health vs Cycles: an assumed curve, no source" ht={280} onSave={true}>
                    <ResponsiveContainer width="100%" height={235}>
                      <AreaChart data={degradationData} margin={{top:8,right:16,left:0,bottom:16}}>
                        <defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={SC.amber} stopOpacity={0.4}/>
                          <stop offset="95%" stopColor={SC.amber} stopOpacity={0.02}/>
                        </linearGradient></defs>
                        <CartesianGrid {...chartGrid()}/>
                        <XAxis dataKey="cycles" {...numberAxis(0,batteryCycles,1,6)} tick={{fontSize:9,fill:SC.muted}}
                          label={{value:"Cycles",position:"insideBottom",offset:-8,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                        <YAxis {...numberAxis(50,105,1,6)} tick={{fontSize:9,fill:SC.muted}}
                          label={{value:"SoH (%)",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                        <Tooltip {...TTP} formatter={(v,n)=>[`${v}%`,n]}/>
                        <ReferenceLine y={80} ifOverflow="extendDomain" stroke={SC.red} strokeDasharray="4 3"
                          label={{value:"80% SoH (replace)",fill:SC.red,fontSize:9,position:"insideTopLeft"}}/>
                        <Area isAnimationActive={false} type="monotone" dataKey="SoH" stroke={SC.amber} strokeWidth={2.5}
                          fill="url(#dg)" dot={false} name="State of Health (%)"/>
                      </AreaChart>
                    </ResponsiveContainer>
                  </Panel>
                </div>

                {/* Annual P&L */}
                <Panel title="Annual Economics — P&L Summary">
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
                    <div>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:8}}>Annual Costs</div>
                      {[
                        ["Energy",          energyCost_per_flight*flightsPerYear],
                        ["Battery",         battCost_per_flight*flightsPerYear],
                        ["Motors",          motorCost_per_flight*flightsPerYear],
                        ["Maintenance",     maintenanceCost_per_flight*flightsPerYear],
                        ["Insurance",       insuranceCost_per_flight*flightsPerYear],
                        ["Vertiport fees",  vertiportFee_per_flight*flightsPerYear],
                        ["Operator",        operatorCost_per_flight*flightsPerYear],
                        ["Cert/Airworthiness", certCost_per_flight*flightsPerYear],
                      ].map(([k,v])=>{
                        const pct=v/annualCost*100;
                        return(
                          <div key={k} style={{display:"flex",alignItems:"center",gap:8,padding:"4px 0",borderBottom:`1px solid ${SC.border}22`}}>
                            <span style={{fontSize:10,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",minWidth:110}}>{k}</span>
                            <div style={{flex:1,height:5,background:SC.border,borderRadius:2}}>
                              <div style={{width:`${pct}%`,height:"100%",background:SC.amber,borderRadius:2}}/>
                            </div>
                            <span style={{fontSize:10,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace",minWidth:60,textAlign:"right"}}>${(v/1000).toFixed(0)}k</span>
                          </div>
                        );
                      })}
                      <div style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderTop:`2px solid ${SC.border}`,marginTop:4}}>
                        <span style={{fontSize:11,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace"}}>Total Annual Cost</span>
                        <span style={{fontSize:11,fontWeight:700,color:SC.red,fontFamily:"'IBM Plex Mono',monospace"}}>${(annualCost/1000).toFixed(0)}k</span>
                      </div>
                    </div>
                    <div>
                      <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:8}}>Revenue & Profit</div>
                      {[
                        ["Flights/year",`${flightsPerYear.toLocaleString()}`,SC.muted],
                        ["Revenue/flight",`$${revenuePerFlight.toFixed(0)}`,SC.teal],
                        ["Annual Revenue",`$${(annualRevenue/1000).toFixed(0)}k`,SC.green],
                        ["Annual Cost",   `$${(annualCost/1000).toFixed(0)}k`,SC.red],
                        ["Annual Profit", `$${(annualProfit/1000).toFixed(0)}k`,annualProfit>0?SC.green:SC.red],
                        ["Profit Margin", `${profitMargin.toFixed(1)}%`,profitMargin>20?SC.green:profitMargin>5?SC.amber:SC.red],
                        ["Payback Period",paybackYears===Infinity?"Not viable":`${Math.min(99,paybackYears).toFixed(1)} yrs`,paybackYears<5?SC.green:paybackYears<20?SC.amber:SC.red],
                        ["Cost vs Heli",  vsHeliText,savings_vs_heli_pct>0?SC.green:SC.red],
                      ].map(([k,v,col])=>(
                        <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",borderBottom:`1px solid ${SC.border}22`}}>
                          <span style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{k}</span>
                          <span style={{fontSize:11,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </Panel>

                {/* Sensitivity bar chart */}
                <Panel title="Cost Driver Analysis — % of Total Flight Cost" onSave={true}>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart
                      layout="vertical"
                      data={costParts.map(cpart=>({...cpart,pct:+(cpart.val/totalCost_per_flight*100).toFixed(1)})).sort((a,b)=>b.pct-a.pct)}
                      margin={{top:5,right:60,left:60,bottom:5}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis type="number" tick={{fontSize:9,fill:SC.muted}}
                        label={{value:"% of total cost",position:"insideBottom",fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis type="category" dataKey="name" tick={{fontSize:10,fill:SC.muted}} width={80} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v)=>[`${v}%`,"Share"]}/>
                      <Bar isAnimationActive={false} dataKey="pct" radius={[0,4,4,0]} name="% of cost">
                        {costParts.sort((a,b)=>b.val-a.val).map((cp,i)=><Cell key={i} fill={cp.col}/>)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <div style={{marginTop:8,padding:"8px 12px",background:`${SC.green}11`,
                    border:`1px solid ${SC.green}33`,borderRadius:6,fontSize:10,
                    color:SC.green,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>
                     <strong>DOC v4 — every line below is printed from the constants the code uses</strong><br/>
                    {/* Rendered from engine/economics/doc-constants.js. The previous
                        panel was hand-written prose and had drifted from the code on
                        every maintenance coefficient and on the energy chain. */}
                    {Object.entries(K).filter(([,c]) => c.text).map(([key,c]) => (
                      <span key={key}>• {c.text}
                        {c.status === "unsourced" ? <strong> [NO SOURCE]</strong> : ""}<br/></span>
                    ))}
                    {Object.entries(COST_MODEL_LIMITS).map(([key,c]) => (
                      <span key={key}>• {c.text}<strong> [NO SOURCE]</strong><br/></span>
                    ))}
                    <strong>{unsourcedConstants().length} of {Object.keys(K).length} constants have no source.</strong>{" "}
                    Nothing in this tab is validated against a real operator — there is no
                    published figure to check a cost per flight against the way a rotor
                    group weight is checked. Treat it as an ordered assumption set.<br/>
                     <strong>Break-even load factor = {(breakEvenLF*100).toFixed(1)}%</strong> at ${farePerKm}/km. Booz Allen (2018) assumed passenger load factors of 50-80 %.
                  </div>
                </Panel>

                {/* Profit vs Load Factor curve */}
                <Panel title="Profit vs Load Factor — Fare Scenario Sensitivity" ht={300} onSave={true}>
                  <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6,paddingLeft:4}}>
                    Per-flight profit at each load factor for three fares per passenger-km: Joby's projection for 2026,
                    Booz Allen's 2018 near-term estimate for a 5-seat eVTOL, and the fare this tool assumes.
                    Zero-crossing = break-even LF. Above zero = profitable.
                  </div>
                  <ResponsiveContainer width="100%" height={235}>
                    <LineChart data={profitVsLF} margin={{top:5,right:20,left:5,bottom:20}}>
                      <CartesianGrid {...chartGrid()}/>
                      <XAxis dataKey="lf" {...numberAxis(0,100,1,10)} tick={{fontSize:9,fill:SC.muted}}
                        label={{value:"Load factor (%)",position:"insideBottom",offset:-6,fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                      <YAxis tick={{fontSize:9,fill:SC.muted}}
                        tickFormatter={v=>`$${v}`}
                        label={{value:"Profit/flight ($)",angle:-90,position:"insideLeft",style:{textAnchor:"middle"},fontSize:10,fill:SC.muted}} {...chartAxis()}/>
                      <Tooltip {...TTP} formatter={(v,n)=>[`$${v}`,n]}/>
                      <Legend iconSize={9} wrapperStyle={{fontSize:10,color:SC.muted}} {...chartLegend()}/>
                      <ReferenceLine y={0} ifOverflow="extendDomain" stroke={SC.muted} strokeWidth={1.5} strokeDasharray="4 2"
                        label={{value:"Break-even",fill:SC.muted,fontSize:9,position:"insideBottomLeft"}}/>
                      {fareScenarios.map(s=>(
                        <Line isAnimationActive={false} key={s.label} type="monotone" dataKey={s.label}
                          stroke={s.col} strokeWidth={2} dot={false} name={s.label}/>
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </Panel>
              </div>
              );
            
}
