import { useMemo } from "react";
import { mark } from "../ui/marks.jsx";
import { SC } from "../lib/theme.js";
import { aircraftGeometry } from "../engine/geometry.js";
import { cfdChecks, cfdScore } from "../lib/cfd-checks.js";

/* The checks are in src/lib/cfd-checks.js, which reads the exported file, the
   drawn bodies and the sizing result (CHG-027). This file shows them. */
export function CFDChecklist({ params, SR, file, U }) {
  const checks = useMemo(() => {
    let bodies = [];
    try { bodies = aircraftGeometry(params, SR).bodies; } catch { /* no geometry: the checks that need it say so */ }
    return cfdChecks({ file, bodies, SR, U });
  }, [params, SR, file, U]);
  const { passed, applicable: total, notApplicable, pct } = cfdScore(checks);
  const cats = [...new Set(checks.map(c=>c.cat))];
  const overallCol = pct===100 ? SC.green : pct>=80 ? SC.amber : SC.red;
  const tint = { pass: SC.green, fail: SC.red, na: SC.muted };

  return (
    <div style={{display:'flex', flexDirection:'column', gap:10}}>
      {/* Score banner */}
      <div style={{background:SC.panel, border:`2px solid ${overallCol}`, borderRadius:8,
        padding:'14px 20px', display:'flex', alignItems:'center', gap:16}}>
        <div style={{fontSize:36, fontWeight:800, color:overallCol, fontFamily:"'IBM Plex Mono',monospace",
          lineHeight:1}}>{pct}%</div>
        <div>
          <div style={{fontSize:13, fontWeight:700, color:SC.text, fontFamily:"'IBM Plex Mono',monospace"}}>
            CFD-Ready Score
          </div>
          <div style={{fontSize:9, color:SC.muted, fontFamily:"'IBM Plex Mono',monospace", marginTop:2}}>
            {passed}/{total} checks passed{notApplicable ? ` · ${notApplicable} not applicable to this layout` : ''} · {pct===100?'no check failed':'review the items marked ✗ before a VSPAERO run'}
          </div>
        </div>
        {/* Progress bar */}
        <div style={{flex:1, height:8, background:SC.border, borderRadius:4, overflow:'hidden'}}>
          <div style={{width:`${pct}%`, height:'100%', background:overallCol, borderRadius:4,
            transition:'width 0.4s ease'}}/>
        </div>
      </div>

      {/* Checks by category */}
      {cats.map(cat=>(
        <div key={cat} style={{background:SC.panel, border:`1px solid ${SC.border}`, borderRadius:8, padding:12}}>
          <div style={{fontSize:9, color:SC.muted, fontFamily:"'IBM Plex Mono',monospace",
            letterSpacing:'0.12em', marginBottom:8}}>{cat.toUpperCase()}</div>
          <div style={{display:'flex', flexDirection:'column', gap:5}}>
            {checks.filter(c=>c.cat===cat).map((c,i)=>(
              <div key={i} style={{display:'flex', alignItems:'center', gap:10, padding:'5px 8px',
                borderRadius:5, background:`${tint[c.state]}0a`,
                border:`1px solid ${tint[c.state]}33`}}>
                <span style={{fontSize:12, flexShrink:0}}>{c.state==='na' ? <span style={{color:SC.muted, fontWeight:700}}>–</span> : mark(c.state==='pass')}</span>
                <span style={{fontSize:10, color:SC.text, flex:1, fontFamily:"'IBM Plex Mono',monospace"}}>{c.label}</span>
                <span style={{fontSize:8, color:SC.muted, fontFamily:"'IBM Plex Mono',monospace",
                  textAlign:'right'}}>{c.detail}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
