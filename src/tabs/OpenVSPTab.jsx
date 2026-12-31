import { useMemo } from "react";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { CrossSectionPreview } from "../panels/CrossSectionPreview.jsx";
import { CFDChecklist } from "../panels/CFDChecklist.jsx";
import { AuthGate, addNotif } from "../AuthSystem";
import { generateVSP3File } from "../export/vsp3.js";
import { vspArea, vspFileName, vspNotes, vspSummary } from "../export/vsp-geoms.js";
import { DetailViewer, BlueprintSheet } from "../panels/detail3d/DetailPanels.jsx";
import { MissionAnimation } from "../panels/MissionAnimation.jsx";

/* Tab 15 — OpenVSP.
   Extracted from App.jsx. Receives the App context as a single `ctx`
   prop; everything it reads is destructured explicitly below, so the tab's
   dependency on App state is visible in one place. */
export function OpenVSPTab(ctx) {
  const { SR, U, handleAuth, params, tab, user } = ctx;
  /* THE TAB DESCRIBES THE FILE BY READING IT (CHG-027). Every card, row and
     note below used to come from formulas of its own, and described parts the
     file did not have: a V-tail on a layout with a fin and a stabilator, CG
     and neutral point markers, a parent-child tree, "PROP_GEOM" rotors. The
     file is made once per design, read back, and downloaded as it was read. */
  const xml = useMemo(() => generateVSP3File(params, SR), [params, SR]);
  const file = useMemo(() => vspSummary(xml), [xml]);
  const notes = useMemo(() => vspNotes(xml), [xml]);
  const fileName = vspFileName(params.configType);
  const L = (v) => U.len(v) + " " + U.lenU;
  const deg = (v, d = 1) => Number(v).toFixed(d) + "\u00b0";
  const tailNames = file.tail.map((g) => g.name).join(" + ");
  const tailArea = file.tail.map((g) => `${U.area(vspArea(g))} ${U.areaU}`).join(" + ");
  /* discs of one size, largest group first */
  const discSizes = [...new Set(file.discs.map((g) => g.diameter))].map((d) => ({ d, n: file.discs.filter((g) => g.diameter === d).length }));
  const discText = discSizes.map(({ d, n }) => `${n} of ${L(d)}`).join(", ");
  const download = () => {
    const url = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
    const a = document.createElement("a");
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
    if (user) addNotif(user.id, { title: "VSP3 File Downloaded", body: `${fileName}: ${file.count} geoms, MTOW ${U.mass(SR.MTOW)} ${U.massU}`, type: "success" });
  };
  return (

              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                {/* ══ LIVE LAYOUT VIEW ══════════════════════════════════
                    Added 2026-08-30. This tab could previously only hand the
                    user a .vsp3 and tell them to open OpenVSP. The layout the
                    engine has actually sized is now visible here, in the same
                    four views OpenVSP presents, and it switches with the
                    selected configuration because it is drawn from
                    engine/geometry.js — the same module the export uses. */}
                {/* INTERACTIVE, not four fixed projections. The model turns
                    under the mouse the way NASA's own RAVEN viewer does, and it
                    redraws on every parameter change because the geometry comes
                    from engine/geometry.js — the same module the export uses,
                    laid out on NASA's measured RAVEN/SWFT station fractions. */}
                {/* THE DETAILED AIRCRAFT (CHG-122). The low-polygon layout view
                    that stood here drew flat blades, box motors and no
                    windows; this one shapes every body at its sized length and
                    adds the windscreen, doors, windows, blades and spinners
                    engine/detail-design.js sizes from the rules it cites. */}
                <Panel title="Aircraft in detail — interactive 3D" onSave={false}>
                  <DetailViewer params={params} SR={SR}/>
                </Panel>
                {/* The build lab and its 3D test flight moved to their own
                    tab, Build eVTOL (tabs/BuildEvtolTab.jsx), 2026-11-18. */}
                {/* The layout above is the aircraft standing still. This is
                    the same aircraft flying the mission it was sized for,
                    positioned by engine/mission-path.js rather than by any
                    motion invented here. */}
                <MissionAnimation params={params} SR={SR} U={U}/>
                {/* The general-arrangement drawing: top, front, side and
                    isometric views of the same detailed model at one standard
                    scale, its dimension lines printing the sizer's numbers
                    (engine/blueprint-sheet.js). It replaces the four-up. */}
                <Panel title="Blueprint — 3-view general arrangement and isometric" onSave={false}>
                  <BlueprintSheet params={params} SR={SR}/>
                </Panel>
                {/* Header banner */}
                <div style={{background:SC.panel,
                  border:`1px solid ${SC.border}`,borderRadius:8,padding:"16px 20px",
                  display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}>
                  <div>
                    <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",letterSpacing:"0.15em",marginBottom:4}}>GEOMETRY EXPORT</div>
                    <div style={{fontSize:22,fontWeight:800,color:SC.amber,letterSpacing:"-0.03em"}}>OpenVSP Export</div>
                    <div style={{fontSize:10,color:SC.muted,marginTop:2,fontFamily:"'IBM Plex Mono',monospace"}}>
                      Download the .vsp3 file and open it in OpenVSP (checked with OpenVSP 3.51.3)
                    </div>
                  </div>
                  <div style={{marginLeft:"auto",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                    {/* ── .vsp3 download button ── */}
                    <AuthGate user={user} onAuth={handleAuth}>
                    <button
                      onClick={download}
                      style={{padding:"10px 20px",background:`linear-gradient(135deg,#3b82f6,#6366f1)`,
                        border:"none",borderRadius:6,color:"#ffffff",fontSize:12,fontWeight:800,
                        cursor:"pointer",letterSpacing:"0.04em",fontFamily:"'IBM Plex Mono',monospace",
                        boxShadow:"0 0 18px #3b82f644",display:"flex",alignItems:"center",gap:6}}>
                      {!user&&<span>⚿</span>}↓ .vsp3
                    </button>
                    </AuthGate>
                  </div>
                </div>

                {/* Geometry summary cards */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:8}}>
                  {[
                    ["Fuselage",file.fuselage?`${file.fuselage.sections} sections`:"not in the file",file.fuselage?`${L(file.fuselage.length)} long, ${L(file.fuselage.width)} wide, ${L(file.fuselage.height)} deep`:"","#64748b"],
                    ["Main wing",file.wing?`MainWing, one half mirrored${file.winglets.length?`, and ${file.winglets.map(g=>g.name).join(" + ")}`:""}`:"none on this layout",file.wing?`S ${U.area(vspArea(file.wing))} ${U.areaU}, b ${L(2*file.wing.span)}`:"rotor-borne","#3b82f6"],
                    ["Tail",tailNames||"none on this layout",tailArea?`S ${tailArea}`:"rotor-borne","#8b5cf6"],
                    ["Rotor discs",`${file.discs.length} Disk geoms`,`D: ${discText}`,"#22c55e"],
                    ["Control surfaces",`${file.controls.length} sub-surfaces`,file.controls.length?[...new Set(file.controls.map(c=>c.on))].join(" + "):"none on this layout","#f59e0b"],
                  ].map(([title,type,detail,col])=>(
                    <div key={title} style={{background:SC.panel,border:`1px solid ${col}33`,
                      borderLeft:`3px solid ${col}`,borderRadius:6,padding:"10px 12px"}}>
                      <div style={{fontSize:11,fontWeight:700,color:col,fontFamily:"'IBM Plex Mono',monospace",marginBottom:3}}>{title}</div>
                      <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:4}}>{type}</div>
                      <div style={{fontSize:9,color:SC.text,fontFamily:"'IBM Plex Mono',monospace"}}>{detail}</div>
                    </div>
                  ))}
                </div>

                {/* Two-column: geometry table + coordinate diagram */}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <Panel title="Placement in the file (X aft of the nose, Y to starboard, Z up)">
                    <table style={{width:"100%",borderCollapse:"collapse",fontSize:10,fontFamily:"'IBM Plex Mono',monospace"}}>
                      <thead>
                        <tr style={{borderBottom:`1px solid ${SC.border}`}}>
                          {["Geom",`x (${U.lenU})`,`y (${U.lenU})`,`z (${U.lenU})`,"Turned about"].map(hdr=>(
                            <th key={hdr} style={{textAlign:"left",padding:"3px 6px",fontSize:8,color:SC.muted,
                              textTransform:"uppercase",letterSpacing:"0.08em"}}>{hdr}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[file.fuselage,file.wing,...file.winglets,...file.tail,...file.bodies,...file.discs].filter(Boolean).map((g,i)=>(
                          <tr key={g.name+i} style={{background:i%2===0?SC.bg:"transparent",
                            borderBottom:`1px solid ${SC.border}22`}}>
                            {[g.name,U.len(g.x),U.len(g.y),U.len(g.z),
                              [["x",g.rx],["y",g.ry],["z",g.rz]].filter(([,v])=>v).map(([k,v])=>`${k} ${deg(v)}`).join(", ")
                                +(g.dihedral?`${g.rx||g.ry||g.rz?", ":""}dihedral ${deg(g.dihedral)}`:"")||"0\u00b0",
                            ].map((cell,j)=>(
                              <td key={j} style={{padding:"4px 6px",
                                color:j===0?SC.amber:SC.text,
                                fontSize:j===0?10:9}}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {file.stacks.length>0&&(
                      <div style={{fontSize:9,color:SC.muted,marginTop:6,fontFamily:"'IBM Plex Mono',monospace"}}>
                        Not listed: {file.stacks.length} hubs, spacers and motors, each under its rotor.
                      </div>
                    )}
                  </Panel>

                  <Panel title="What the file holds">
                    <div style={{fontSize:9,color:SC.muted,marginBottom:6,fontFamily:"'IBM Plex Mono',monospace"}}>
                      {file.count} geoms, none attached to another: each is placed in aircraft axes.
                    </div>
                    <div style={{fontFamily:"'IBM Plex Mono',monospace",fontSize:10,lineHeight:1.8}}>
                      {[
                        ...(file.fuselage?[{label:"Fuselage",col:"#94a3b8",
                          detail:`${file.fuselage.sections} sections, ${file.fuselage.capped?"closed":"open"} at the ends`}]:[]),
                        ...[file.wing,...file.winglets,...file.tail].filter(Boolean).map(g=>({label:g.name,col:g===file.wing||file.winglets.includes(g)?SC.blue:"#8b5cf6",
                          detail:`${g.mirrored?"half span":"span"} ${L(g.span)}, root ${L(g.root)}, tip ${L(g.tip)}, LE sweep ${deg(g.sweep,2)}, twist ${deg(g.twist)}, t/c ${(g.tc*100).toFixed(1)} %`
                            +(g.controls.length?`; ${g.controls.map(c=>c.replace(/_/g," ")).join(", ")}`:"")})),
                        ...[["Booms and arms",/^(Boom|Arm) \d+$/],["Nacelles",/nacelle$/],["Pylons and shafts",/pylon$|shaft$/i],["Sponsons",/sponson/i],["Landing gear struts",/ strut$/]]
                          .map(([label,re])=>[label,file.bodies.filter(g=>re.test(g.name))]).filter(([,g])=>g.length)
                          .map(([label,g])=>({label:`${label}: ${g.length}`,col:SC.teal,
                            detail:`longest ${L(Math.max(...g.map(b=>b.length)))}, thickest ${L(Math.max(...g.map(b=>Math.max(b.width,b.height))))}`})),
                        ...(file.stacks.length?[{label:`Hubs, spacers and motors: ${file.stacks.length}`,col:SC.green,detail:"one stack under each rotor"}]:[]),
                        ...discSizes.map(({d,n})=>({label:`Rotor discs: ${n} of ${L(d)}`,col:SC.amber,
                          detail:file.discs.filter(g=>g.diameter===d).map(g=>g.name).join(", ")})),
                      ].map((node_item,i)=>(
                        <div key={i} style={{paddingTop:1,paddingBottom:1}}>
                          <span style={{color:node_item.col,fontWeight:600}}>{node_item.label}</span>
                          <div style={{fontSize:8,color:SC.muted,marginTop:1}}>{node_item.detail}</div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                </div>

                {/* The file's own notes, and how to open it */}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                  <Panel title="Notes written at the end of the file (SI)">
                    <div style={{display:"flex",flexDirection:"column",gap:4}}>
                      {notes.map((line,i)=>(
                        <div key={i} style={{padding:"3px 6px",background:SC.bg,borderRadius:3,
                          fontSize:9,color:SC.text,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.5}}>{line}</div>
                      ))}
                    </div>
                  </Panel>

                  <Panel title="How to Open the .vsp3 in OpenVSP">
                    {[
                      ["1","Download",`Click the blue button to download ${fileName}.`],
                      ["2","Open File","In OpenVSP: File, Open, select the file. The model loads at once; nothing has to be run."],
                      ["3","Verify",`The Geom Browser lists ${file.count} geoms: `+[file.fuselage&&"the fuselage",file.wing&&(file.winglets.length?`the wing and its ${file.winglets.length} winglets`:"the wing"),tailNames&&`the tail (${tailNames})`,
                        `${file.bodies.length+file.stacks.length} other bodies`,`${file.discs.length} rotor discs`].filter(Boolean).join(", ")+"."],
                      ["4","References",file.wing?"The file carries no mass model. The notes beside this list give Sref, bref, cref and Xcg: enter them in VSPAERO's reference panel."
                        :"The file carries no mass model, and a layout without a wing has no Sref, bref or cref. The notes beside this list give Xcg."],
                      ["5","Rotors","Each rotor is a Disk geom: its diameter and its place, no blades. A rotor that tilts, its nacelle and its stack are in airplane mode; every other lift rotor is horizontal."],
                      ["6","Controls",file.controls.length?`Control surfaces are sub-surfaces on ${[...new Set(file.controls.map(c=>c.on))].join(" and ")}: group them in VSPAERO to deflect them.`
                        :"This layout has no control surface."],
                      ["7","Iterate","Change any input and download again: the file is written from the current sizing."],
                    ].map(([n,title,text])=>(
                      <div key={n} style={{display:"flex",gap:8,marginBottom:8}}>
                        <div style={{width:18,height:18,borderRadius:"50%",background:"#3b82f6",flexShrink:0,
                          display:"flex",alignItems:"center",justifyContent:"center",
                          fontSize:8,fontWeight:800,color:"#ffffff",fontFamily:"'IBM Plex Mono',monospace"}}>{n}</div>
                        <div>
                          <div style={{fontSize:10,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Mono',monospace"}}>{title}</div>
                          <div style={{fontSize:9,color:SC.muted,marginTop:1,lineHeight:1.5}}>{text}</div>
                        </div>
                      </div>
                    ))}
                  </Panel>
                </div>

                {/* ── Feature 9: Cross-Section Preview ── */}
                <Panel title="Geometry Preview — Cross-Section &amp; Airfoil">
                  <CrossSectionPreview params={params} SR={SR} SC={SC} U={U}/>
                </Panel>

                {/* ── Feature 10: the export checklist (CHG-040: not a CFD readiness or a VSPAERO validation) ── */}
                <Panel title="Export Checklist — Before a VSPAERO Run">
                  <CFDChecklist params={params} SR={SR} file={file} U={U}/>
                </Panel>

                {/* Bottom download buttons — two side by side */}
                <div style={{display:"flex",justifyContent:"center",gap:12,paddingTop:4,paddingBottom:8,flexWrap:"wrap"}}>
                  {/* .vsp3 download */}
                  <AuthGate user={user} onAuth={handleAuth}>
                  <button
                    onClick={download}
                    style={{padding:"12px 36px",background:`linear-gradient(135deg,#3b82f6,#6366f1)`,
                      border:"none",borderRadius:6,color:"#ffffff",fontSize:13,fontWeight:800,
                      cursor:"pointer",letterSpacing:"0.06em",fontFamily:"'IBM Plex Mono',monospace",
                      boxShadow:"0 0 28px #3b82f644",display:"flex",alignItems:"center",gap:8}}>
                    {!user&&<span>⚿</span>}↓  Download {fileName}
                  </button>
                  </AuthGate>
                </div>
              </div>
            
  );
}
