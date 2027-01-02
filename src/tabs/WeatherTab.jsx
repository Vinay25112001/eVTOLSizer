import { useMemo, useState } from "react";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { measuredAtmosphere, weatherEffects } from "../lib/weather-effects.js";
import { StandardAtmospherePanel } from "../panels/StandardAtmospherePanel.jsx";

/* Tab 14 — Weather.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function WeatherTab(ctx) {
  const { SR, U, WX_PRESETS, fetchWeather, params, searchCity, setWxSearch, tab, wxData, wxError, wxLoading, wxSearch } = ctx;
  /* The course flown sets which part of the wind is a headwind. It is the
     user's to set: the wind alone says nothing about the direction of flight. */
  const [course, setCourse] = useState(0);
  const atm = useMemo(() => (wxData ? measuredAtmosphere(wxData) : null), [wxData]);
  const fx = useMemo(() => weatherEffects(SR, params, wxData, course), [SR, params, wxData, course]);
  const f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : "—");
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>

                {/* Header */}
                <div style={{background:SC.panel,
                  border:`1px solid #3b82f644`,borderRadius:10,padding:"16px 20px"}}>
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.18em",marginBottom:6}}>REAL-TIME ATMOSPHERIC CONDITIONS — OPEN-METEO API</div>
                  <div style={{fontSize:18,fontWeight:800,color:SC.text,marginBottom:6}}>
                    <span style={{color:SC.blue}}>Weather</span> & Atmosphere Integration
                  </div>
                  <div style={{fontSize:11,color:SC.muted,lineHeight:1.7}}>
                    Pulls real weather data for any city using <span style={{color:SC.blue,fontWeight:700}}>Open-Meteo API</span> (no API key, completely free).
                    Shows what today's temperature, pressure, humidity and wind do to <em>this</em> design (same mass, rotors and wing) against the air it was sized in: hover power, cruise power, stall speed, cruise Mach and ground speed on your course.
                  </div>
                </div>

                {/* Search */}
                <Panel title="Search Any City or Airport">
                  <div style={{display:"flex",gap:8,marginBottom:12}}>
                    <input value={wxSearch} onChange={evt=>setWxSearch(evt.target.value)}
                      onKeyDown={evt => evt.key==="Enter"&&searchCity()}
                      placeholder="Type any city, e.g. Denver, Dubai, Singapore..."
                      style={{flex:1,background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:6,
                        color:SC.text,fontSize:12,padding:"9px 14px",fontFamily:"'IBM Plex Mono',monospace",outline:"none"}}
                      onFocus={evt => evt.target.style.borderColor=SC.blue}
                      onBlur={evt => evt.target.style.borderColor=SC.border}/>
                    <button onClick={searchCity} disabled={wxLoading} type="button"
                      style={{padding:"9px 20px",background:`linear-gradient(135deg,#1e3a5f,#1e40af)`,
                        border:`1px solid ${SC.blue}`,borderRadius:6,color:"#93c5fd",fontSize:12,
                        fontWeight:700,cursor:wxLoading?"not-allowed":"pointer",fontFamily:"'IBM Plex Mono',monospace"}}>
                      {wxLoading?"⟳ Fetching...":"Get Weather"}
                    </button>
                  </div>
                  {wxError&&(
                    <div style={{padding:"8px 12px",background:`${SC.red}15`,border:`1px solid ${SC.red}44`,
                      borderRadius:6,color:SC.red,fontSize:11,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>
                      ✗ {wxError}
                    </div>
                  )}
                  {/* Quick presets */}
                  <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6,letterSpacing:"0.1em"}}>QUICK ACCESS — REFERENCE CITIES</div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    {WX_PRESETS.map(city=>(
                      <button key={city.name} onClick={()=>fetchWeather(city.lat,city.lon,city.name,city.alt)} type="button"
                        style={{padding:"5px 10px",background:SC.bg,border:`1px solid ${SC.border}`,
                          borderRadius:5,cursor:"pointer",fontSize:10,fontFamily:"'IBM Plex Mono',monospace",
                          color:SC.text,display:"flex",alignItems:"center",gap:4}}
                        onMouseEnter={evt => evt.currentTarget.style.borderColor=SC.blue}
                        onMouseLeave={evt => evt.currentTarget.style.borderColor=SC.border}>
                        <span>{city.flag}</span>{city.name}
                      </button>
                    ))}
                  </div>
                </Panel>

                {/* Weather data display */}
                {wxData&&(
                  <>
                    {/* Location & conditions */}
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                      <Panel title={`${wxData.cityName} — Current Conditions`}>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                          {[
                            ["Temperature",`${wxData.T_C.toFixed(1)}°C`,wxData.T_C>35||wxData.T_C<-10?SC.red:SC.text],
                            ["Condition",wxData.wx_desc,SC.teal],
                            ["Pressure",`${wxData.P_hPa.toFixed(0)} hPa`,SC.muted],
                            ["Humidity",`${wxData.humidity}%`,SC.muted],
                            ["Wind Speed",`${(wxData.wind_ms*3.6).toFixed(1)} km/h (${wxData.wind_ms.toFixed(1)} m/s)`,SC.blue],
                            ["Wind From",`${wxData.wind_dir}°`,SC.muted],
                            ["Elevation",`${wxData.elevation.toFixed(0)} m AMSL`,SC.amber],
                            ["ΔT from ISA",`${atm.deltaT>0?"+":""}${atm.deltaT.toFixed(1)}°C`,atm.deltaT>10||atm.deltaT<-10?SC.red:SC.amber],
                          ].map(([lbl,val,col])=>(
                            <div key={lbl} style={{background:SC.bg,borderRadius:6,padding:"8px 10px",border:`1px solid ${SC.border}`}}>
                              <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:2}}>{lbl}</div>
                              <div style={{fontSize:11,color:col,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{val}</div>
                            </div>
                          ))}
                        </div>
                      </Panel>
                      <Panel title="Atmosphere vs ISA Standard">
                        {[
                          ["Air Density ρ",`${atm.rho.toFixed(4)} kg/m³`,`moist air at ${wxData.humidity}% RH (dry ${atm.rhoDry.toFixed(4)}) · ISA SL 1.225`,atm.rho>1.15?SC.green:atm.rho>1.0?SC.amber:SC.red],
                          ["Density Ratio σ",`${atm.sigma.toFixed(4)}`,atm.sigma>0.95?"Near sea-level":atm.sigma>0.85?"Moderate alt":"High alt",atm.sigma>0.95?SC.green:atm.sigma>0.85?SC.amber:SC.red],
                          ["Speed of Sound",`${atm.a.toFixed(1)} m/s`,`ISA SL: 340.3 m/s`,SC.teal],
                        ].map(([lbl,val,sub,col])=>(
                          <div key={lbl} style={{display:"flex",alignItems:"center",justifyContent:"space-between",
                            padding:"10px 0",borderBottom:`1px solid ${SC.border}`}}>
                            <div>
                              <div style={{fontSize:11,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",fontWeight:600}}>{lbl}</div>
                              <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{sub}</div>
                            </div>
                            <div style={{fontSize:14,fontWeight:800,color:col,fontFamily:"'IBM Plex Mono',monospace"}}>{val}</div>
                          </div>
                        ))}
                        {/* Density ratio bar */}
                        <div style={{marginTop:10}}>
                          <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:4}}>Density ratio σ = {atm.sigma.toFixed(3)}</div>
                          <div style={{height:8,background:SC.border,borderRadius:4,overflow:"hidden"}}>
                            <div style={{width:`${Math.min(100,atm.sigma*100)}%`,height:"100%",
                              background:`linear-gradient(90deg,${SC.red},${SC.amber},${SC.green})`,
                              borderRadius:4,transition:"width 0.5s"}}/>
                          </div>
                          <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:SC.subtle,marginTop:2,fontFamily:"'IBM Plex Mono',monospace"}}>
                            <span>0 (vacuum)</span><span>0.5</span><span>1.0 (ISA SL)</span>
                          </div>
                        </div>
                      </Panel>
                    </div>

                    {/* Performance impacts */}
                    {fx&&(
                      <Panel title={` Same aircraft, today's air — at ${wxData.cityName}`}>
                        <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:12,lineHeight:1.6}}>
                          <span style={{color:SC.text}}>Sized for:</span> hover ρ {f3(SR.rhoHov)} kg/m³ at {f1(fx.hHov)} m and cruise ρ {f3(SR.rhoCr)} kg/m³ at {f1(fx.hCr)} m above the vertiport.{" "}
                          <span style={{color:SC.blue}}>Today</span>, at the same heights above {wxData.cityName}: hover ρ {f3(fx.rhoHovToday)}, cruise ρ {f3(fx.rhoCrToday)} kg/m³.
                          {" "}Above the ground the air is taken as the standard atmosphere shifted by today's measured temperature deviation; the station measures only the surface.
                        </div>
                        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,flexWrap:"wrap"}}>
                          <label htmlFor="wx-course" style={{fontSize:10,color:SC.text,fontFamily:"'IBM Plex Mono',monospace"}}>Course flown, ° true</label>
                          <input id="wx-course" type="number" min={0} max={359} step={1} value={course}
                            onChange={evt=>{const v=Number(evt.target.value); if(Number.isFinite(v)) setCourse(((v%360)+360)%360);}}
                            style={{width:80,background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:6,color:SC.text,
                              fontSize:12,padding:"5px 8px",fontFamily:"'IBM Plex Mono',monospace"}}/>
                          <span style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace"}}>
                            Wind {f1(wxData.wind_ms)} m/s from {wxData.wind_dir}° (10 m above ground). Set the course of your route; the wind alone does not say which way you fly.
                          </span>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10,marginBottom:12}}>
                          {[
                            {label:"Hover Power",sized:`${U.power(SR.Phov)} ${U.powerU}`,today:`${U.power(fx.PhovToday)} ${U.powerU}`,delta:fx.PhovPct,worse:1,
                              note:"Engine hover power, scaled by √(sizing ρ / today's ρ): every other term is fixed by the design."},
                            {label:"Cruise Power",sized:`${U.power(SR.Pcr)} ${U.powerU}`,today:`${U.power(fx.PcrToday)} ${U.powerU}`,delta:fx.PcrPct,worse:1,
                              note:fx.winged?"Same true airspeed on the engine's drag polar: lift coefficient and induced drag change with density.":fx.cruiseBasis==="rotor"?"Same true airspeed on the rotor cruise model (NDARC energy method): induced, profile and parasite power each change with density.":"No change in this model: this layout cruises on NASA's effective L/De, which has no density term."},
                            {label:"Stall Speed (true, cruise height)",sized:fx.VstallToday==null?"—":`${U.speed(SR.Vstall)} ${U.speedU}`,today:fx.VstallToday==null?"—":`${U.speed(fx.VstallToday)} ${U.speedU}`,delta:fx.VstallPct,worse:1,
                              note:fx.VstallToday==null?"No wing, so no stall speed.":"Same weight, wing and CLmax; true stall speed scales with √(sizing ρ / today's ρ)."},
                            {label:"Cruise Mach",sized:`M ${SR.Mach}`,today:`M ${Number.isFinite(fx.MachToday)?fx.MachToday.toFixed(4):"—"}`,delta:fx.MachPct,worse:0,
                              note:`Same true airspeed, ${U.speed(fx.V)} ${U.speedU}, over today's speed of sound at cruise height.`},
                            {label:`Ground Speed on ${course}°`,sized:`${U.speed(fx.V)} ${U.speedU} (still air)`,today:fx.wind.groundSpeed==null?"course cannot be held":`${U.speed(fx.wind.groundSpeed)} ${U.speedU}`,delta:fx.groundPct,worse:-1,
                              note:fx.wind.groundSpeed==null?"The crosswind is at least the airspeed.":`${fx.wind.head>=0?"Headwind":"Tailwind"} ${U.speed(Math.abs(fx.wind.head))} ${U.speedU}, crosswind ${U.speed(Math.abs(fx.wind.cross))} ${U.speedU}, crab ${Math.abs(fx.wind.wcaDeg).toFixed(1)}°.`},
                            {label:"Air Density (hover height)",sized:`${f3(SR.rhoHov)} kg/m³`,today:`${f3(fx.rhoHovToday)} kg/m³`,delta:fx.rhoHovPct,worse:-1,
                              note:`Moist air from the measured pressure, temperature and humidity; σ = ${atm.sigma.toFixed(3)} against ISA sea level.`},
                          ].map(({label,sized,today,delta,worse,note})=>{
                            const ok=Number.isFinite(delta);
                            const bad=ok?delta*worse:0;
                            const col=!ok||worse===0?SC.muted:bad>5?SC.red:bad>2?SC.amber:bad<-2?SC.green:SC.muted;
                            return (
                            <div key={label} style={{background:SC.bg,border:`1px solid ${SC.border}`,
                              borderRadius:8,padding:"12px 14px",borderLeft:`3px solid ${col}`}}>
                              <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6}}>{label}</div>
                              <div style={{display:"flex",justifyContent:"space-between",gap:6,marginBottom:4,flexWrap:"wrap"}}>
                                <span style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>Sized: {sized}</span>
                                <span style={{fontSize:10,color:SC.blue,fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>→ {today}</span>
                              </div>
                              <div style={{fontSize:13,fontWeight:800,fontFamily:"'IBM Plex Mono',monospace",color:col,marginBottom:4}}>
                                {ok?`${delta>0?"+":""}${delta.toFixed(1)}%`:"—"}
                              </div>
                              <div style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.4}}>{note}</div>
                            </div>
                          );})}
                        </div>

                        {/* Summary */}
                        <div style={{padding:"10px 14px",background:`${SC.blue}11`,border:`1px solid ${SC.blue}33`,
                          borderRadius:6,fontSize:11,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>
                          <strong style={{color:SC.blue}}> Summary for {wxData.cityName}:</strong>{" "}
                          At hover height the air is <strong>{Number.isFinite(fx.rhoHovPct)?`${Math.abs(fx.rhoHovPct).toFixed(1)}% ${fx.rhoHovPct<0?"thinner":"denser"}`:"—"}</strong> than the air this design was sized in,
                          so hover power is <strong style={{color:fx.PhovPct>5?SC.red:fx.PhovPct>2?SC.amber:SC.green}}>
                            {Number.isFinite(fx.PhovPct)?`${fx.PhovPct>0?"+":""}${fx.PhovPct.toFixed(1)}%`:"—"}</strong>.
                          {fx.groundPct!=null&&Math.abs(fx.wind.head)>0.5&&(
                            <span> On a {course}° course the wind gives a <strong style={{color:fx.wind.head>0?SC.red:SC.green}}>
                              {fx.wind.head>0?"headwind":"tailwind"} of {U.speed(Math.abs(fx.wind.head))} {U.speedU}</strong>: the cruise leg covers{" "}
                            <strong>{Math.abs(fx.groundPct).toFixed(1)}% {fx.groundPct<0?"less":"more"}</strong> ground per minute.</span>
                          )}
                          {fx.groundPct==null&&(<span> On a {course}° course the crosswind is at least the airspeed: the course cannot be held.</span>)}
                        </div>
                      </Panel>
                    )}
                  </>
                )}

                {!wxData&&!wxLoading&&(
                  <div style={{textAlign:"center",padding:"48px 0",color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
                    
                    <div style={{fontSize:14,fontWeight:600,color:SC.text,marginBottom:8}}>No location selected</div>
                    <div style={{fontSize:12,color:SC.muted}}>Search a city or click a preset above</div>
                  </div>
                )}

                {/* The standard day at this design's heights, with or without a city (CHG-108) */}
                <StandardAtmospherePanel params={params} U={U}/>
              </div>
            
  );
}
