import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import { useState, useRef, useEffect } from "react";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { SC } from "../lib/theme.js";
import { numberAxis } from "../ui/axis-ticks.js";
import { KPI } from "../ui/primitives.jsx";
import { sizedRotorOf, runTabBEM, tabRotorOf, LINEAR_LIMIT_DEG, TN626_TORQUE_BAND, TN626_COMPUTED_TORQUE_BAND, TN626_COMPUTED_THRUST_BAND } from "../lib/bem-panel.js";
import { stationJobs, stationSet, jobKey, STATION_FRACTIONS } from "../lib/station-polars.js";
import { nacaDigits, AIR_CHOICES, DEFAULT_AIR } from "../lib/section-polar.js";

export function BEMPanel({ params, SR, SC, U }) {
  /* ───────────────────────────────────────────────────────────────────────
   *  WHAT THIS TAB COMPUTES (CHG-103, closing N-218):
   *    Blade element momentum for one lifting rotor in hover, by
   *    engine/rotor-bem.js — Ning's one-equation form (A. Ning, "Using Blade
   *    Element Momentum Methods with Gradient-Based Design Optimization",
   *    Structural and Multidisciplinary Optimization, 2021): each station is
   *    solved for its inflow angle with the root bracketed first, so every
   *    station converges and its blade-element and momentum thrust agree.
   *    Prandtl tip and hub loss as Ning's eq. 3. No swirl in hover: momentum
   *    gives none without axial inflow (Ning Sec. 3.2).
   *
   *    The computation is lib/bem-panel.js, so the gate runs what the tab runs.
   *    It starts from the sized rotor and trims the collective to the thrust
   *    each rotor carries in hover. The section polar is either the tab's
   *    own empirical one or (CHG-104) polars that the section solver computes
   *    at six stations along the blade (lib/station-polars.js), each run off
   *    the main thread by panels/section-flow-worker.js, two at a time.
   *
   *  THE OLD ITERATION (N-218) updated the inflow from an induction factor
   *  that did not satisfy momentum, settled on almost no inflow, and showed a
   *  figure of merit of 4.25 on the default design. Any result that breaks
   *  momentum or gives a figure of merit above 1 is now refused, not shown.
   * ─────────────────────────────────────────────────────────────────────── */

  const sized = sizedRotorOf(SR, params);
  const sizedChordR = +sized.chordR.toFixed(4);
  const [twist,   setTwist]   = useState(-8);    // deg/R, linear twist (washout) about 0.75R
  const [chord_r, setChordR]  = useState(sizedChordR);  // c/R, constant chord; starts at the sized solidity
  const [Nbld,    setNbld]    = useState(sized.B);
  const [theta0,  setTheta0]  = useState(12);    // collective at 0.75R (deg), used when not trimmed
  const [Clalpha, setClAlpha] = useState(5.73);  // lift slope per rad (empirical approx)
  const [Cd0,     setCd0]     = useState(0.011); // profile drag at Cl=0
  const [hubR,    setHubR]    = useState(0.10);  // hub cutout r_hub/R
  const [trim,    setTrim]    = useState(true);  // trim the collective to the required thrust
  const [results, setResults] = useState(null);
  const [warning, setWarning] = useState('');
  const [polarKind, setPolarKind] = useState('empirical');   // 'empirical' | 'computed'
  const [naca,    setNaca]    = useState('0012');            // the computed polars' section
  const [airId,   setAirId]   = useState(DEFAULT_AIR);       // the computed polars' Ncrit
  const [stRun,   setStRun]   = useState({ state: 'idle' }); // idle | running | done | failed
  const cache = useRef(new Map());                            // jobKey -> computed polar
  const workers = useRef([]);
  const stopWorkers = () => { for (const w of workers.current) w.terminate(); workers.current = []; };
  useEffect(() => stopWorkers, []);

  /* The station jobs for the blade as it stands. A set computed for other jobs (another radius,
     rpm, chord, hub, section or air) is not used: `sig` names the jobs it was computed for. */
  const digits = nacaDigits(naca);
  const ncrit = (AIR_CHOICES.find((c) => c.id === airId) ?? AIR_CHOICES.find((c) => c.id === DEFAULT_AIR)).ncrit;
  const jobs = digits.ok ? stationJobs(tabRotorOf(SR, params, { chord_r, hubR }), sized.air, { naca: digits.digits }, ncrit) : [];
  const sig = jobs.map((j) => jobKey(j.job)).join(';');
  const stationsReady = stRun.state === 'done' && stRun.sig === sig && !!stRun.set?.ok;

  const computeStations = () => {
    stopWorkers();
    setWarning((w) => (w.startsWith('⚠ Compute the station polars') ? '' : w));   // that request is being answered
    if (!digits.ok) { setStRun({ state: 'failed', message: digits.error }); return; }
    const want = jobs, got = new Array(want.length).fill(null), mySig = sig, label = digits.label;
    let next = 0, finished = 0, failed = null;
    const report = () => {
      if (failed) { stopWorkers(); setStRun({ state: 'failed', message: failed }); return; }
      if (finished < want.length) { setStRun({ state: 'running', done: finished, total: want.length, sig: mySig }); return; }
      stopWorkers();
      setStRun({ state: 'done', sig: mySig, label, ncrit, set: stationSet(want.map((j, i) => ({ ...j, polar: got[i] }))) });
    };
    const startNext = () => {
      while (next < want.length && cache.current.has(jobKey(want[next].job))) { got[next] = cache.current.get(jobKey(want[next].job)); next++; finished++; }
      if (next >= want.length || failed) return;
      const i = next++, job = want[i].job;
      let w;
      try { w = new Worker(new URL("./section-flow-worker.js", import.meta.url), { type: "module" }); }
      catch (e) { failed = `The section solver could not start: ${e.message}`; return; }
      workers.current.push(w);
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'point') return;
        w.terminate(); workers.current = workers.current.filter((x) => x !== w);
        if (m.type === 'done') { got[i] = m.polar; cache.current.set(jobKey(job), m.polar); finished++; startNext(); }
        else failed = `The section solver stopped at r/R ${want[i].x.toFixed(3)}: ${m.message}`;
        report();
      };
      w.onerror = (e) => { failed = e.message || 'The section solver stopped with an error.'; report(); };
      w.postMessage({ job });
    };
    startNext(); startNext();            // two stations at a time
    report();
  };
  const stationStatus =
    stRun.state === 'running' ? `Computing: ${stRun.done} of ${stRun.total} stations done (two at a time; each takes about 10–30 s).`
    : stRun.state === 'failed' ? `Not computed: ${stRun.message}`
    : stRun.state === 'done' && stRun.sig !== sig ? 'The blade, section or air has changed since these were computed: compute them again.'
    : stRun.state === 'done' && !stRun.set?.ok ? `Computed, but not usable: ${stRun.set?.reason}.`
    : stRun.state === 'done' ? `Ready: ${STATION_FRACTIONS.length} stations of ${stRun.label}, Ncrit ${stRun.ncrit}.`
    : 'Not computed yet. Each station takes about 10–30 s; two run at a time.';

  const useSized = () => { setNbld(sized.B); setChordR(sizedChordR); setTrim(true); };

  const runBEM = () => {
    setWarning('');
    if (polarKind === 'computed' && !stationsReady) { setResults(null); setWarning('⚠ Compute the station polars for this blade first (under Section polar): they depend on the radius, rpm, chord, hub cutout, section and air.'); return; }
    const out = runTabBEM(SR, params, { twist, chord_r, Nbld, theta0, Clalpha, Cd0, hubR, trim, ...(polarKind === 'computed' ? { stations: stRun.set } : {}) });
    if (!out.ok) { setResults(null); setWarning('⚠ ' + out.fatal); return; }
    const warns = [];
    if (out.trimFail) warns.push(`The required ${out.T_req} N is more than this blade gives (at most ${out.trimFail.Tmax.toFixed(0)} N, near θ₀.₇₅ = ${out.trimFail.theta75AtTmax.toFixed(1)}°), so the result is at the collective slider's ${theta0}°. Raise c/R or the blade count.`);
    if (!out.computed && out.pastLinear > 0) warns.push(`${out.pastLinear} of ${out.stations.length} stations are past ${LINEAR_LIMIT_DEG}° angle of attack, where the polar leaves its straight line`);
    if (!out.computed && out.tipMach > 0.70) warns.push('Tip Mach above 0.70: compressibility is not modelled, so the results are approximate');
    if (warns.length) setWarning('⚠ ' + warns.join(' | '));
    setResults({ ...out, ...(out.computed ? { polarLabel: stRun.label, polarNcrit: stRun.ncrit } : {}) });
  };

  const S = { fontSize:10, fontFamily:"'IBM Plex Mono',monospace", color:SC.muted };
  const uc = U || {power:v=>+v.toFixed(1), powerU:"kW", speed:v=>+v.toFixed(1), speedU:"m/s", len:v=>+v.toFixed(2), lenU:"m"};

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {/* Header */}
      <div style={{background:`linear-gradient(135deg,${SC.bg},#0d1f0d)`,border:`1px solid ${SC.green}44`,borderRadius:10,padding:'16px 20px'}}>
        <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:'0.18em',marginBottom:4}}>
          ONE-EQUATION BEM (NING) · ROOT BRACKETED · PRANDTL TIP + HUB LOSS · HOVER · TRIMMED TO THE REQUIRED THRUST
        </div>
        <div style={{fontSize:18,fontWeight:800,color:SC.text,marginBottom:6}}>
          <span style={{color:SC.green}}>Blade Element Momentum</span> Rotor Solver
        </div>
        <div style={{fontSize:11,color:SC.muted,lineHeight:1.7,maxWidth:780}}>
          Each blade station is solved for its one unknown, the inflow angle, with the root bracketed first, so every station
          converges and its blade-element and momentum thrust agree (A. Ning, Structural and Multidisciplinary Optimization, 2021).
          Starts from the sized rotor: its radius, rpm, blade count and solidity, at the hover air density, with the collective
          trimmed to the thrust each rotor carries in hover. Constant chord, linear twist. Section polar: the empirical one (not Re- or Mach-dependent), or polars computed at six stations along the blade at their own Reynolds and Mach numbers.
          <strong style={{color:SC.amber}}> Valid: hover, M_tip {'<'} 0.7.</strong>
        </div>
      </div>

      {/* Controls */}
      <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'14px 16px'}}>
        <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:12}}>Blade Geometry Inputs</div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:16}}>
          {[
            ['Collective θ₀.₇₅', theta0, setTheta0, 2, 22, 0.5, '°', 'Pitch at 0.75R. Used when trim is off, or when the required thrust is out of reach.'],
            ['Linear Twist', twist, setTwist, -20, 0, 0.5, '°/R', 'Washout referenced to 0.75R. Typical: −6° to −14°.'],
            ['Chord/Radius c/R', chord_r, setChordR, 0.03, 0.30, 0.001, '', `Constant chord. Starts at ${sizedChordR}, the sized solidity σ = B·c/(πR).`],
            ['Blade Count B', Nbld, setNbld, 2, 8, 1, 'blades', 'More blades → smoother thrust, higher noise.'],
            ['Lift Slope Clα', Clalpha, setClAlpha, 4.0, 7.0, 0.05, '/rad', 'Empirical polar only. NACA 0012 ≈ 5.73.'],
            ['Profile Drag Cd₀', Cd0, setCd0, 0.005, 0.030, 0.001, '', 'Empirical polar only. NACA 0012 at Re≈1M ≈ 0.011.'],
            ['Hub Cutout r_hub/R', hubR, setHubR, 0.05, 0.25, 0.01, '', 'Eliminates hub singularity. Typical: 0.08–0.15.'],
          ].map(([label,val,setter,min,max,step,unit,tip]) => (
            <div key={label}>
              <div style={{...S,marginBottom:3}}>{label}{unit&&<span style={{color:SC.amber,marginLeft:4}}>{unit}</span>}</div>
              <div style={{display:'flex',alignItems:'center',gap:8}}>
                <input type="range" min={min} max={max} step={step} value={val}
                  onChange={evt=>setter(+evt.target.value)} style={{flex:1}}/>
                <span style={{...S,color:SC.amber,fontWeight:700,minWidth:40,textAlign:'right'}}>{val}</span>
              </div>
              <div style={{fontSize:8,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginTop:2,lineHeight:1.4}}>{tip}</div>
            </div>
          ))}
        </div>
        <div style={{marginTop:14,padding:'10px 12px',border:`1px solid ${SC.border}`,borderRadius:7}}>
          <div style={{...S,textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:8}}>Section polar</div>
          <div style={{display:'flex',gap:18,flexWrap:'wrap',alignItems:'center'}}>
            <label style={{...S,display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
              <input type="radio" name="bem-polar" checked={polarKind==='empirical'} onChange={()=>setPolarKind('empirical')}/>
              Empirical (instant; the Clα and Cd₀ sliders)
            </label>
            <label style={{...S,display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
              <input type="radio" name="bem-polar" checked={polarKind==='computed'} onChange={()=>setPolarKind('computed')}/>
              Computed at {STATION_FRACTIONS.length} stations along the blade
            </label>
          </div>
          {polarKind==='computed'&&(
            <div style={{marginTop:10}}>
              <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
                <label style={{...S,display:'flex',alignItems:'center',gap:6}}>NACA
                  <input value={naca} onChange={evt=>setNaca(evt.target.value)} aria-label="NACA section digits"
                    style={{width:70,background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:4,color:SC.text,padding:'3px 6px',fontFamily:"'IBM Plex Mono',monospace",fontSize:10}}/>
                </label>
                <label style={{...S,display:'flex',alignItems:'center',gap:6}}>Air
                  <select value={airId} onChange={evt=>setAirId(evt.target.value)} aria-label="Transition setting"
                    style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:4,color:SC.text,padding:'3px 6px',fontFamily:"'IBM Plex Mono',monospace",fontSize:10}}>
                    {AIR_CHOICES.map(c=><option key={c.id} value={c.id}>{c.label} (Ncrit {c.ncrit})</option>)}
                  </select>
                </label>
                <button type="button" onClick={computeStations} disabled={stRun.state==='running'||!digits.ok}
                  style={{padding:'7px 14px',background:'transparent',border:`1px solid ${SC.teal}`,borderRadius:7,color:SC.teal,fontSize:10,cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
                  Compute the {STATION_FRACTIONS.length} station polars
                </button>
                <span style={{...S,color:stationsReady?SC.green:SC.amber}}>{stationStatus}</span>
              </div>
              {!digits.ok&&<div style={{...S,color:SC.amber,marginTop:6}}>{digits.error}</div>}
              <div style={{fontSize:8,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginTop:6,lineHeight:1.5,maxWidth:820}}>
                Computed by the section solver of the Wing &amp; Aero tab (the mfoil method: K. Fidkowski, AIAA Journal 60(5), 2022), at each
                station's own Reynolds and Mach number in the sizing's hover air. Only converged angles with the flow subsonic over the whole
                section are used. Between stations cl and cd are interpolated in ln Re. Nothing is extrapolated: an annulus whose angle or
                Reynolds number lies outside the computed ones is refused and named.
              </div>
              {stationsReady&&(
                <table style={{marginTop:8,borderCollapse:'collapse',fontSize:9,fontFamily:"'IBM Plex Mono',monospace",color:SC.muted}}>
                  <thead><tr>{['r/R','Re (million)','Mach','usable angles','left out'].map(h=><th key={h} style={{textAlign:'right',padding:'2px 10px',color:SC.text,fontWeight:600}}>{h}</th>)}</tr></thead>
                  <tbody>{stRun.set.stations.map(s=>(
                    <tr key={s.x}>
                      <td style={{textAlign:'right',padding:'2px 10px'}}>{s.x.toFixed(3)}</td>
                      <td style={{textAlign:'right',padding:'2px 10px'}}>{(s.Re/1e6).toFixed(3)}</td>
                      <td style={{textAlign:'right',padding:'2px 10px'}}>{s.Ma.toFixed(3)}</td>
                      <td style={{textAlign:'right',padding:'2px 10px'}}>{s.lo}° to {s.hi}°</td>
                      <td style={{textAlign:'right',padding:'2px 10px'}}>{[s.sonic.length?`${s.sonic.length} supersonic somewhere`:'',s.lost.length?`${s.lost.length} without a solution`:''].filter(Boolean).join(', ')||'none'}</td>
                    </tr>))}</tbody>
                </table>
              )}
            </div>
          )}
        </div>
        <div style={{marginTop:14,display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
          <label style={{...S,display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
            <input type="checkbox" checked={trim} onChange={evt=>setTrim(evt.target.checked)}/>
            Trim collective to the required thrust
          </label>
          <button onClick={useSized} type="button"
            style={{padding:'7px 14px',background:'transparent',border:`1px solid ${SC.border}`,borderRadius:7,color:SC.muted,fontSize:10,cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
            Use the sized rotor
          </button>
          <button onClick={runBEM} type="button"
            style={{padding:'9px 28px',background:`linear-gradient(135deg,#052e16,${SC.green}88)`,border:`2px solid ${SC.green}`,borderRadius:7,color:SC.green,fontSize:12,fontWeight:800,cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
            Run BEM Analysis
          </button>
          {SR&&(
            <span style={{...S,color:SC.muted,fontSize:9}}>
              From sizing: R={uc.len(SR.Drotor/2)}{uc.lenU} · RPM={SR.RPM} · {SR.nPropHover} rotors · B={sized.B} · σ={sized.sigma??'—'} · T_req/rotor={sized.Treq.toFixed(0)}N (weight + {(sized.kDL*100).toFixed(2)}% download) · ρ={sized.rho.toFixed(4)} kg/m³ · V_tip={uc.speed(SR.RPM*Math.PI/30*(SR.Drotor/2))}{uc.speedU} · M_tip={(SR.TipMach).toFixed(3)}
            </span>
          )}
        </div>
        {warning&&<div style={{marginTop:10,padding:'8px 12px',background:`${SC.amber}15`,border:`1px solid ${SC.amber}44`,borderRadius:6,fontSize:10,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>{warning}</div>}
      </div>

      {results&&(<>
        {/* KPI row */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(6,1fr)',gap:8}}>
          {[
            ['T_BEM / rotor', `${results.T_total} N`, results.T_ratio>=90?SC.green:results.T_ratio>=60?SC.amber:SC.red],
            ['T_required',    `${results.T_req} N`,   SC.muted],
            [results.trimmed?'θ₀.₇₅ (trimmed)':'θ₀.₇₅ (slider)', `${results.theta75_deg}°`, results.trimmed?SC.green:SC.amber],
            ['Figure of Merit', results.FM,             results.FM>=0.75?SC.green:results.FM>=0.65?SC.amber:SC.red],
            ['σ (global)',    results.sigma_global,    SC.teal],
            ['P_BEM total',   `${uc.power(results.P_BEM_kW)} ${uc.powerU}`, SC.purple],
          ].map(([label,val,col])=>(
            <div key={label} style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'8px 10px',textAlign:'center',borderTop:`2px solid ${col}`}}>
              <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",textTransform:'uppercase',marginBottom:3}}>{label}</div>
              <div style={{fontSize:13,fontWeight:800,color:col,fontFamily:"'IBM Plex Mono',monospace"}}>{val}</div>
            </div>
          ))}
        </div>

        {/* Insight box */}
        <div style={{padding:'12px 16px',background:results.T_ratio<80?`${SC.amber}0e`:`${SC.green}0e`,border:`1px solid ${results.T_ratio<80?SC.amber:SC.green}44`,borderRadius:8,fontSize:11,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.9}}>
          {results.T_ratio<80
            ?`⚠ T_BEM (${results.T_total}N) = ${results.T_ratio}% of T_req. Increase collective θ₀.₇₅ or c/R. σ_global=${results.sigma_global}.`
            :`✓ ${results.trimmed?'Trimmed to the required thrust':`T_BEM = ${results.T_ratio}% of T_req`}: FM=${results.FM} — typical hover FM: 0.65–0.80 (${results.FM>=0.75?'well-designed':results.FM>=0.65?'acceptable':'review blade geometry'}). BEM: ${uc.power(results.P_BEM_kW)} ${uc.powerU} for the rotors${results.P_sizer_kW!=null?` vs the sizing's hover power ${uc.power(results.P_sizer_kW)} ${uc.powerU}, from its assumed figure of merit ${results.FM_sizer} (Δ${results.delta_pct>0?'+':''}${results.delta_pct}%)`:''}. Torque/rotor: ${results.Q_total}N·m.`
          }
          {` | Every station: blade-element and momentum thrust agree to ${results.worstMomentum.toExponential(0)}.`}
          {results.interference&&` | One isolated rotor: the coaxial or overlapping-pair interference the sizing adds to hover power is not in it.`}
        </div>

        {/* Validity / model notes box */}
        <div style={{padding:'10px 14px',background:`${SC.blue}08`,border:`1px solid ${SC.blue}33`,borderRadius:8,fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.8}}>
          <strong style={{color:SC.blue}}>Model assumptions & validity envelope:</strong>{' '}
          Hover only (V∞=0) · {results.computed?'Compressibility as the section solver has it (Kármán–Tsien, subsonic flow only)':<>Incompressible (M_tip {'<'} 0.7)</>} · Constant chord · Linear twist about 0.75R ·{' '}
          {results.computed
            ? <>Section polars computed at {STATION_FRACTIONS.length} stations ({results.polarLabel}, Ncrit {results.polarNcrit}), interpolated in ln Re, nothing extrapolated ·</>
            : <>Cl straight to 10°, blended to 0.90 at 18° (empirical, not Re- or Mach-dependent) · Cd=Cd0+0.012·Cl² (empirical polar, k≈0.012) ·</>}{' '}
          No swirl in hover (Ning Sec. 3.2) · Prandtl tip + hub loss (Ning eq. 3) ·
          Hub cutout r_hub/R={hubR} · Rigid blade, no wake contraction ·{' '}
          {results.computed
            ? <>Against the NACA TN-626 hover tests (Knight & Hefner, 1937), with NACA 0015 polars computed at that rotor's Reynolds numbers (0.27 million and below), this solver gives {TN626_COMPUTED_TORQUE_BAND[0]} to +{TN626_COMPUTED_TORQUE_BAND[1]} % of the measured torque at the measured thrust, and {TN626_COMPUTED_THRUST_BAND[0]}–{TN626_COMPUTED_THRUST_BAND[1]} % more thrust than measured at the measured collective. No rotor test at the sized rotor's Reynolds numbers has been run, so these numbers are not validated there.</>
            : <>Against the NACA TN-626 hover tests (Knight & Hefner, 1937) this solver gives {TN626_TORQUE_BAND[0]}–{TN626_TORQUE_BAND[1]} % less torque than measured at the measured thrust, so its figure of merit reads high.</>}
        </div>

        {/* Charts 2×2 */}
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
          <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
            <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>Thrust Grading dT/dr (N/m) vs r/R</div>
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={results.stations} margin={{top:4,right:12,left:0,bottom:16}}>
                <defs><linearGradient id="bemg1" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={SC.green} stopOpacity={0.45}/>
                  <stop offset="95%" stopColor={SC.green} stopOpacity={0.02}/>
                </linearGradient></defs>
                <CartesianGrid {...chartGrid()}/>
                <XAxis dataKey="rR" {...numberAxis(0,1,1,5)} tick={{fontSize:9,fill:SC.muted}} label={{value:'r/R',position:'insideBottom',offset:-6,fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <YAxis tick={{fontSize:9,fill:SC.muted}} label={{value:'dT/dr (N/m)',angle:-90,position:'insideLeft',style:{textAnchor:"middle"},fontSize:8,fill:SC.muted}} {...chartAxis()}/>
                <Tooltip formatter={(v)=>[`${v} N/m`,'dT/dr']} contentStyle={{background:SC.panel,border:`1px solid ${SC.border}`,fontSize:9}}/>
                <Area isAnimationActive={false} type="monotone" dataKey="dT" stroke={SC.green} strokeWidth={2} fill="url(#bemg1)" dot={false}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
            <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>Inflow Ratio λ = u/ΩR & Loss Factor F vs r/R</div>
            <ResponsiveContainer width="100%" height={190}>
              <LineChart data={results.stations} margin={{top:4,right:12,left:0,bottom:16}}>
                <CartesianGrid {...chartGrid()}/>
                <XAxis dataKey="rR" {...numberAxis(0,1,1,5)} tick={{fontSize:9,fill:SC.muted}} label={{value:'r/R',position:'insideBottom',offset:-6,fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <Tooltip contentStyle={{background:SC.panel,border:`1px solid ${SC.border}`,fontSize:9}} {...chartTooltip()}/>
                <Legend iconSize={8} wrapperStyle={{fontSize:8,fontFamily:"'IBM Plex Mono',monospace"}} {...chartLegend()}/>
                <Line isAnimationActive={false} type="monotone" dataKey="lam" stroke={SC.blue}  strokeWidth={2}   dot={false} name="λ (inflow ratio)"/>
                <Line isAnimationActive={false} type="monotone" dataKey="F"   stroke={SC.amber} strokeWidth={1.5} dot={false} name="F (tip+root)"/>
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
            <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>Section Cl, Cd & Inflow Angle φ (°) vs r/R</div>
            <ResponsiveContainer width="100%" height={190}>
              <LineChart data={results.stations} margin={{top:4,right:12,left:0,bottom:16}}>
                <CartesianGrid {...chartGrid()}/>
                <XAxis dataKey="rR" {...numberAxis(0,1,1,5)} tick={{fontSize:9,fill:SC.muted}} label={{value:'r/R',position:'insideBottom',offset:-6,fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <YAxis tick={{fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <Tooltip contentStyle={{background:SC.panel,border:`1px solid ${SC.border}`,fontSize:9}} {...chartTooltip()}/>
                <Legend iconSize={8} wrapperStyle={{fontSize:8,fontFamily:"'IBM Plex Mono',monospace"}} {...chartLegend()}/>
                <Line isAnimationActive={false} type="monotone" dataKey="Cl"      stroke={SC.teal}   strokeWidth={2}   dot={false} name="Cl"/>
                <Line isAnimationActive={false} type="monotone" dataKey="phi_deg" stroke={SC.orange} strokeWidth={2}   dot={false} name="φ (°)"/>
                <Line isAnimationActive={false} type="monotone" dataKey={d=>d.Cd*10} stroke={SC.red}    strokeWidth={1.5} dot={false} name="Cd×10"/>
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
            <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>Section AoA α (°) vs r/R — stall onset at 10°</div>
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={results.stations} margin={{top:4,right:12,left:0,bottom:16}}>
                <defs><linearGradient id="bemg2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={SC.blue} stopOpacity={0.35}/>
                  <stop offset="95%" stopColor={SC.blue} stopOpacity={0.02}/>
                </linearGradient></defs>
                <CartesianGrid {...chartGrid()}/>
                <XAxis dataKey="rR" {...numberAxis(0,1,1,5)} tick={{fontSize:9,fill:SC.muted}} label={{value:'r/R',position:'insideBottom',offset:-6,fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <YAxis tick={{fontSize:9,fill:SC.muted}} label={{value:'α (°)',angle:-90,position:'insideLeft',style:{textAnchor:"middle"},fontSize:9,fill:SC.muted}} {...chartAxis()}/>
                <Tooltip formatter={(v)=>[`${v}°`,'AoA']} contentStyle={{background:SC.panel,border:`1px solid ${SC.border}`,fontSize:9}}/>
                <ReferenceLine y={10} ifOverflow="extendDomain" stroke={SC.amber} strokeDasharray="4 3" label={{value:'Stall onset 10°',fill:SC.amber,fontSize:8,position:'insideTopRight'}}/>
                <ReferenceLine y={-10} ifOverflow="extendDomain" stroke={SC.amber} strokeDasharray="4 3"/>
                <Area isAnimationActive={false} type="monotone" dataKey="alpha_deg" stroke={SC.blue} strokeWidth={2} fill="url(#bemg2)" dot={false} name="α (°)"/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Station table — every 5th */}
        <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px',overflowX:'auto'}}>
          <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",marginBottom:8}}>
            Station Table (every 5th) — chord constant at c/R={chord_r}, hub cutout at r/R={hubR}
          </div>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:9,fontFamily:"'IBM Plex Mono',monospace"}}>
            <thead>
              <tr style={{background:SC.bg}}>
                {['r/R','λ','φ(°)','α(°)','Cl','Cd','F','dT/dr(N/m)','dQ/dr(N)'].map(h=>(
                  <th key={h} style={{padding:'4px 8px',textAlign:'right',color:SC.muted,borderBottom:`1px solid ${SC.border}`}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.stations.filter((_,i)=>i%5===0||i===results.stations.length-1).map((s,i)=>(
                <tr key={i} style={{background:i%2===0?SC.bg:'transparent'}}>
                  {[s.rR, s.lam, s.phi_deg, s.alpha_deg, s.Cl, s.Cd, s.F, s.dT, s.dQ].map((v,j)=>(
                    <td key={j} style={{padding:'4px 8px',textAlign:'right',
                      color: j===3&&Math.abs(v)>10 ? SC.red : j===3&&Math.abs(v)>8 ? SC.amber : SC.text}}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}
    </div>
  );
}
