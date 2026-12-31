import { SUPABASE_URL } from "../config/env.js";
import { restHeaders } from "../lib/auth-api.js";
import { makeDesignRecord, embedRecord } from "../lib/designfile.js";
import { useState, useEffect } from "react";
import { SC } from "../lib/theme.js";
import { hasWingOf, NO_VALUE } from "../lib/wing-borne.js";
import { makeUnits } from "../lib/display-units.js";
import { factsOfInputs, tagsOf, authorOf, shownAuthor, resultColumns, NOT_CONVERGED, galleryWrite, galleryRead, planKey, movedFrom } from "../lib/gallery.js";
import { GalleryThumb, useGalleryPlans } from "./GalleryThumb.jsx";
import { AuthModal } from "../AuthSystem";

const SI_UNITS = makeUnits(false);

export function DesignGallery({ SC, onLoadDesign, SR, params, customAirfoil, user, onAuth, U }) {
  const uc = U || SI_UNITS;
  // ── Supabase config (same project as auth/chat) ──────────────────────
  /* Reads go to everyone; publishing, renaming and deleting carry the
     signed-in user's token, and the row rules allow them on that user's own
     entries only (supabase/rls-policies.sql). */
  const SB_URL = SUPABASE_URL;
  const TABLE  = "community_gallery";

  const [filter,         setFilter]         = useState({mtow:'all', range:'all', sort:'mtow'});
  const [expanded,       setExpanded]        = useState(null);
  const [dbDesigns,      setDbDesigns]       = useState([]);   // rows from Supabase
  const [loading,        setLoading]         = useState(true);
  const [showShareModal, setShowShareModal]  = useState(false);
  const [shareName,      setShareName]       = useState('');
  const [shareMsg,       setShareMsg]        = useState('');
  const [editingId,      setEditingId]       = useState(null);
  const [editName,       setEditName]        = useState('');
  const [saving,         setSaving]          = useState(false);
  const [showAuthModalDG, setShowAuthModalDG] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null); // in-app delete confirm
  const [loadErr,        setLoadErr]         = useState('');
  const [actMsg,         setActMsg]          = useState('');    // why a delete, rename or update did not happen
  const plans = useGalleryPlans();

  /* ── Owner: the account id. This used to be the publisher's EMAIL (a
     browser token for guests), written into a column every visitor could
     read, and "owner" was whoever held that string. The database now checks
     the signed-in account against owner_id itself. ── */
  const ownerId = user?.id || null;

  // ── Fetch all community designs from Supabase ─────────────────────────
  const fetchDesigns = () => {
    setLoading(true);
    restHeaders().then((h) => galleryRead((u, i) => fetch(u, i), `${SB_URL}/rest/v1/${TABLE}?order=created_at.desc&limit=100`, { headers: h }))
      .then(({ rows, error }) => { if (!error) setDbDesigns(rows); setLoadErr(error); setLoading(false); });
  };

  useEffect(() => { fetchDesigns(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fixed seed: always shown, cannot be deleted ───────────────────────
  /* ITS NUMBERS ARE THE PROJECT'S OWN MATLAB MODEL'S, not this engine's, and
     today's engine does not converge on its inputs: the card says both. The
     inputs had no layout, so the design opened as today's default, a hybrid;
     it is the lift+cruise it was published as. */
  const SEED = [{
    id: 'seed_0', name: 'My MATLAB-MBSE Project',
    author: 'Wright State University',
    mtow: 2969, range_km: 185.8, bwing: 13.5, n_prop: 6, drotor: 3.0,
    payload: 455, sm: 14.0, etot: 192,
    tags: ['Thesis', 'WSU'], color: '#f59e0b', owner_id: '__seed__',
    params: JSON.stringify({
      configType:'liftcruise', payload:455, range:185.8, vCruise:67, cruiseAlt:1000, rateOfClimb:5.08, climbAngle:5,
      reserveMinutes:21, hoverHeight:15.24, LD:15, climbLDPenalty:0.13, nPropHover:6,
      propDiam:3.0, etaHov:0.63, etaSys:0.765, etaBat:0.90, sedCell:275, spBattery:1.0,
      socMin:0.20, cRateDerate:0.0, ewf:0.52, fusLen:7.2,
    }),
  }];

  // Helper to normalise both seed (camelCase) and DB rows (snake_case) to same shape
  const paramsOf = (d) => { try { return typeof d.params==='object'&&d.params!==null ? d.params : JSON.parse(d.params||'{}'); } catch { return {}; } };
  const norm = (d) => { const own = factsOfInputs(d.params); return {
    id:      d.id,
    name:    d.name,
    author:  shownAuthor(d.author),
    config:  own.layout + (own.readable && own.assumedLayout ? ' (assumed: none saved)' : ''),
    hasWing: own.hasWing,
    planKey: planKey(d.id, d.params),
    raw:     d.params,
    MTOW:    d.mtow   || d.MTOW   || 0,
    range:   d.range_km || d.range || 0,
    bWing:   d.bwing  || d.bWing  || 0,
    nProp:   own.nProp,
    Drotor:  own.Drotor,
    payload: d.payload || 0,
    /* A rotor-borne design has no static margin. The row stores 0 for it (a
       number column), so the design's own inputs decide, not the 0. */
    SM:      hasWingOf(paramsOf(d)) ? (d.sm || d.SM || 0) : null,
    Etot:    d.etot   || d.Etot   || 0,
    tags:    tagsOf((() => { try { return Array.isArray(d.tags) ? d.tags : JSON.parse(d.tags||'[]'); } catch { return []; } })(), own.nProp),
    color:   d.color  || '#22c55e',
    owner:   d.owner_id || '__seed__',
    params:  paramsOf(d),
  }; };

  // Production-clean filter: accept only structurally valid design records.
  // A valid record has a non-null id, a non-empty name, and a positive MTOW.
  // No personal identifier exclusions — data quality is enforced on schema, not here.
  const filteredDbDesigns = dbDesigns.filter(d =>
    d != null &&
    d.id != null &&
    typeof d.name === 'string' && d.name.trim().length > 0 &&
    (d.mtow || d.MTOW || 0) > 0
  );
  const ALL      = [...SEED, ...filteredDbDesigns].map(norm);
  const isOwner  = (d) => !!ownerId && d.owner !== '__seed__' && d.owner === ownerId;

  const filtered = ALL.filter(d => {
    if (filter.mtow==='light'  && d.MTOW > 1000) return false;
    if (filter.mtow==='medium' && (d.MTOW<=1000||d.MTOW>3500)) return false;
    if (filter.mtow==='heavy'  && d.MTOW <= 3500) return false;
    if (filter.range==='short' && d.range > 80)  return false;
    if (filter.range==='medium'&& (d.range<=80||d.range>180)) return false;
    if (filter.range==='long'  && d.range <= 180) return false;
    return true;
  }).sort((a,b) => filter.sort==='mtow' ? a.MTOW-b.MTOW : filter.sort==='range' ? b.range-a.range : b.payload-a.payload);

  const sel = filtered.find(d => d.id === expanded);
  const selMoved = sel ? movedFrom(sel, plans.planOf(sel.planKey), uc) : [];
  const thumb = (d, w, h) => (
    <GalleryThumb plan={plans.planOf(d.planKey)} color={d.color} name={d.name} w={w} h={h}
      onVisible={()=>plans.ask(d.planKey, d.raw)}/>
  );

  // ── Publish new design ────────────────────────────────────────────────
  const handleShare = async () => {
    if (!shareName.trim()) { setShareMsg('⚠ Please enter a name for your design.'); return; }
    if (!SR)               { setShareMsg('⚠ Run the sizing first — no results yet.'); return; }
    setSaving(true);
    const result = resultColumns(embedRecord(makeDesignRecord({params, customAirfoil, name: shareName.trim()})));
    if (!result) { setShareMsg(`⚠ ${NOT_CONVERGED}`); setSaving(false); return; }
    const row = { name: shareName.trim(), author: authorOf(user), color: '#22c55e', owner_id: ownerId, ...result };
    const done = await galleryWrite((u, i) => fetch(u, i), `${SB_URL}/rest/v1/${TABLE}`,
      { method: 'POST', headers: await restHeaders(), body: JSON.stringify(row) }, 'Publishing', { wantRow: false });
    if (done.ok) {
      setShareName(''); setShowShareModal(false); setShareMsg('');
      fetchDesigns();   // refresh grid
    } else setShareMsg(`⚠ ${done.message}`);
    setSaving(false);
  };

  /* A change or a deletion, and what came of it. The list is fetched again
     either way; the panel stays open when nothing changed. */
  const change = async (id, what, init) => {
    const done = await galleryWrite((u, i) => fetch(u, i), `${SB_URL}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(id)}`, { ...init, headers: await restHeaders() }, what);
    setActMsg(done.ok ? '' : done.message);
    fetchDesigns();
    return done.ok;
  };

  // ── Delete ────────────────────────────────────────────────────────────
  const handleDelete = async (id) => { if (await change(id, 'Deleting', { method: 'DELETE' })) setExpanded(null); };

  // ── Rename ────────────────────────────────────────────────────────────
  const handleSaveEdit = async (id) => {
    if (!editName.trim()) return;
    if (await change(id, 'Renaming', { method: 'PATCH', body: JSON.stringify({ name: editName.trim() }) })) setEditingId(null);
  };

  // ── Update design with current results ───────────────────────────────
  const handleUpdateDesign = async (id) => {
    if (!SR) return;
    const result = resultColumns(embedRecord(makeDesignRecord({params, customAirfoil})));
    if (!result) { setActMsg(NOT_CONVERGED); return; }
    if (await change(id, 'Updating', { method: 'PATCH', body: JSON.stringify(result) })) setExpanded(null);
  };

  return (
    <div style={{display:'flex',flexDirection:'column',gap:10}}>

      {/* ── Share button ──────────────────────────────────────────────── */}
      <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
        <button type="button" onClick={()=>{
            if(!user){setShowAuthModalDG(true);return;}
            setShowShareModal(v=>!v);setShareMsg('');
          }}
          style={{padding:'7px 18px',background:'linear-gradient(135deg,#22c55e,#16a34a)',
            border:'none',borderRadius:6,color:'#fff',fontSize:11,fontWeight:700,
            cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace",
            display:'flex',alignItems:'center',gap:5}}>
          {!user&&<span style={{fontSize:10}}>⚿</span>}Share My Current Design
        </button>
        <button type="button" onClick={fetchDesigns}
          style={{padding:'7px 12px',background:'transparent',border:`1px solid ${SC.border}`,
            borderRadius:6,color:SC.muted,fontSize:10,cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
          ↻ Refresh
        </button>
        <span style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>
          Designs are visible to everyone who opens this app.
        </span>
      </div>

      {/* ── Share / publish modal ─────────────────────────────────────── */}
      {showShareModal && (
        <div style={{background:SC.panel,border:`1px solid #22c55e66`,borderRadius:8,
          padding:'14px 16px',display:'flex',flexDirection:'column',gap:10}}>
          <div style={{fontSize:12,fontWeight:700,color:'#22c55e',fontFamily:"'IBM Plex Mono',monospace"}}>
            Publish to Community Gallery
          </div>
          <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>
            Your design (name, inputs and results) will be stored in the cloud and visible to everyone who
            opens this app, under the author name “{authorOf(user)}”. Your account's e-mail address is stored
            with it as the owner key; the gallery does not show it.{' '}
            {SR && <span style={{color:SC.text}}>
              Current sizing: {SR.r2Diverged||SR.r2Converged===false ? "does not converge"
                : `MTOW = ${uc.mass(SR.MTOW)} ${uc.massU} · E = ${+(SR.Etot||0).toFixed(1)} kWh`}
            </span>}
          </div>
          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            <input value={shareName} onChange={e=>setShareName(e.target.value)}
              placeholder="Give your design a name…"
              style={{flex:1,background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:5,
                color:SC.text,fontSize:11,padding:'7px 10px',
                fontFamily:"'IBM Plex Mono',monospace",outline:'none'}}
              onKeyDown={e=>e.key==='Enter'&&handleShare()}/>
            <button type="button" onClick={handleShare} disabled={saving}
              style={{padding:'7px 16px',background:saving?'#166534':'#22c55e',border:'none',
                borderRadius:5,color:'#fff',fontSize:11,fontWeight:700,
                cursor:saving?'default':'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
              {saving ? '…Saving' : '✓ Publish'}
            </button>
            <button type="button" onClick={()=>setShowShareModal(false)}
              style={{padding:'7px 12px',background:SC.bg,border:`1px solid ${SC.border}`,
                borderRadius:5,color:SC.muted,fontSize:11,cursor:'pointer',
                fontFamily:"'IBM Plex Mono',monospace"}}>✕</button>
          </div>
          {shareMsg && <div style={{fontSize:9,color:'#f59e0b',fontFamily:"'IBM Plex Mono',monospace"}}>{shareMsg}</div>}
        </div>
      )}

      {/* ── Filter bar ────────────────────────────────────────────────── */}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',
        background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'10px 14px'}}>
        <span style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",whiteSpace:'nowrap'}}>FILTER:</span>
        {[
          ['mtow', [['all','All MTOW'],['light',`Light (≤${uc.mass(1000)} ${uc.massU})`],['medium',`Medium (${uc.mass(1000)}–${uc.mass(3500)} ${uc.massU})`],['heavy',`Heavy (>${uc.mass(3500)} ${uc.massU})`]]],
          ['range',[['all','All Range'],['short',`Short (≤${uc.dist(80)} ${uc.distU})`],['medium',`Mid (${uc.dist(80)}–${uc.dist(180)} ${uc.distU})`],['long',`Long (>${uc.dist(180)} ${uc.distU})`]]],
          ['sort', [['mtow','Sort: MTOW'],['range','Sort: Range'],['payload','Sort: Payload']]],
        ].map(([key,opts])=>(
          <select key={key} value={filter[key]} onChange={e=>setFilter(f=>({...f,[key]:e.target.value}))}
            style={{background:SC.bg,border:`1px solid ${SC.border}`,borderRadius:5,color:SC.text,
              fontSize:9,padding:'4px 8px',fontFamily:"'IBM Plex Mono',monospace",cursor:'pointer'}}>
            {opts.map(([val,label])=><option key={val} value={val}>{label}</option>)}
          </select>
        ))}
        <span style={{fontSize:8,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginLeft:'auto'}}>
          {loading ? '⟳ loading…' : `${filtered.length} design${filtered.length!==1?'s':''} shown`}
        </span>
      </div>

      {loadErr && <div role="alert" style={{fontSize:10,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace"}}>⚠ {loadErr}</div>}
      {actMsg && <div role="alert" style={{fontSize:10,color:SC.amber,fontFamily:"'IBM Plex Mono',monospace"}}>⚠ {actMsg}</div>}

      {/* ── Cards grid ────────────────────────────────────────────────── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:10}}>
        {filtered.map(d=>(
          <div key={d.id} onClick={()=>setExpanded(expanded===d.id?null:d.id)}
            style={{background:SC.panel,border:`1px solid ${expanded===d.id?d.color:SC.border}`,
              borderRadius:8,overflow:'hidden',cursor:'pointer',transition:'border-color 0.2s',
              boxShadow:expanded===d.id?`0 0 16px ${d.color}44`:'none',position:'relative'}}>
            {isOwner(d) && (
              <div style={{position:'absolute',top:6,right:6,fontSize:7,padding:'2px 6px',
                background:'#22c55e33',color:'#22c55e',borderRadius:3,
                fontFamily:"'IBM Plex Mono',monospace",fontWeight:700,zIndex:2}}>YOURS</div>
            )}
            <div style={{background:SC.bg,display:'flex',justifyContent:'center',alignItems:'center',padding:'8px 0'}}>
              {thumb(d, 160, 120)}
            </div>
            <div style={{padding:'10px 12px'}}>
              <div style={{fontSize:11,fontWeight:700,color:d.color,
                fontFamily:"'IBM Plex Mono',monospace",marginBottom:2}}>{d.name}</div>
              <div style={{fontSize:8,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:6}}>
                {d.author} · {d.config}
              </div>
              <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:8}}>
                {d.tags.map(t=>(
                  <span key={t} style={{fontSize:7,padding:'2px 6px',borderRadius:3,
                    background:`${d.color}22`,color:d.color,fontFamily:"'IBM Plex Mono',monospace"}}>{t}</span>
                ))}
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:4}}>
                {[['MTOW',uc.mass(d.MTOW)+uc.massU],['Range',uc.dist(d.range)+uc.distU],
                  ['Payload',uc.mass(d.payload)+uc.massU],['SM',d.SM==null?NO_VALUE:d.SM+'%']].map(([l,v])=>(
                  <div key={l} style={{fontSize:8,fontFamily:"'IBM Plex Mono',monospace"}}>
                    <span style={{color:SC.muted}}>{l}: </span>
                    <span style={{color:SC.text,fontWeight:600}}>{v}</span>
                  </div>
                ))}
              </div>
              {movedFrom(d, plans.planOf(d.planKey), uc).length>0&&(
                <div style={{fontSize:8,color:SC.amber,marginTop:6,fontFamily:"'IBM Plex Mono',monospace"}}>
                  {plans.planOf(d.planKey).ok ? "as published; today's engine gives other numbers" : "as published; today's engine does not converge on it"}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ── Expanded detail panel ─────────────────────────────────────── */}
      {sel && (
        <div style={{background:SC.panel,border:`2px solid ${sel.color}`,borderRadius:10,
          padding:16,display:'grid',gridTemplateColumns:'auto 1fr',gap:16,alignItems:'start'}}>
          {thumb(sel, 180, 140)}
          <div>
            {/* Name — editable for owner */}
            {editingId===sel.id ? (
              <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:8}}>
                <input value={editName} onChange={e=>setEditName(e.target.value)}
                  style={{flex:1,background:SC.bg,border:`1px solid ${sel.color}`,borderRadius:5,
                    color:SC.text,fontSize:14,fontWeight:700,padding:'4px 8px',
                    fontFamily:"'IBM Plex Mono',monospace",outline:'none'}}
                  onKeyDown={e=>e.key==='Enter'&&handleSaveEdit(sel.id)}/>
                <button type="button" onClick={()=>handleSaveEdit(sel.id)}
                  style={{padding:'4px 12px',background:'#22c55e',border:'none',borderRadius:4,
                    color:'#fff',fontSize:10,fontWeight:700,cursor:'pointer'}}>Save</button>
                <button type="button" onClick={()=>setEditingId(null)}
                  style={{padding:'4px 10px',background:SC.bg,border:`1px solid ${SC.border}`,
                    borderRadius:4,color:SC.muted,fontSize:10,cursor:'pointer'}}>Cancel</button>
              </div>
            ) : (
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}>
                <div style={{fontSize:16,fontWeight:800,color:sel.color,
                  fontFamily:"'IBM Plex Mono',monospace"}}>{sel.name}</div>
                {isOwner(sel) && (
                  <button type="button"
                    onClick={e=>{e.stopPropagation();setEditingId(sel.id);setEditName(sel.name);}}
                    style={{fontSize:10,padding:'2px 8px',background:'#22c55e22',
                      border:`1px solid #22c55e66`,borderRadius:4,color:'#22c55e',
                      cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>Rename</button>
                )}
              </div>
            )}
            <div style={{fontSize:9,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginBottom:10}}>
              {sel.author} · {sel.config} · {sel.nProp??NO_VALUE} hover rotors · D={uc.len(sel.Drotor)}{uc.lenU}
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8,marginBottom:12}}>
              {[['MTOW',uc.mass(sel.MTOW),uc.massU],['Range',uc.dist(sel.range),uc.distU],
                ['Payload',uc.mass(sel.payload),uc.massU],['Wingspan',sel.hasWing?uc.len(sel.bWing):NO_VALUE,sel.hasWing?uc.lenU:''],
                ['SM',sel.SM??NO_VALUE,sel.SM==null?'':'%'],['Energy',sel.Etot,'kWh'],
                ['Rotors',sel.nProp??NO_VALUE,''],['Rotor Ø',uc.len(sel.Drotor),uc.lenU]
              ].map(([l,v,u])=>(
                <div key={l} style={{background:SC.bg,border:`1px solid ${SC.border}`,
                  borderRadius:5,padding:'7px 9px'}}>
                  <div style={{fontSize:7,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace"}}>{l}</div>
                  <div style={{fontSize:14,fontWeight:700,color:sel.color,fontFamily:"'IBM Plex Mono',monospace"}}>
                    {v}<span style={{fontSize:8,color:SC.muted}}> {u}</span>
                  </div>
                </div>
              ))}
            </div>
            {selMoved.length>0&&(
              <div style={{fontSize:9,color:SC.amber,marginBottom:12,lineHeight:1.7,fontFamily:"'IBM Plex Mono',monospace"}}>
                {selMoved.map(([l,was,is])=>(
                  <div key={l}>{was==='published' ? `The numbers above are as published. Loaded today, the design ${is.replace("today's engine","this engine")}.` : `${l}: published ${was}, today's engine ${is}`}</div>
                ))}
              </div>
            )}
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <button type="button" onClick={()=>{onLoadDesign&&onLoadDesign(sel.params,sel.name);setExpanded(null);}}
                style={{padding:'9px 24px',
                  background:`linear-gradient(135deg,${sel.color},${sel.color}aa)`,
                  border:'none',borderRadius:6,color:'#fff',fontSize:12,fontWeight:800,
                  cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
                ↩ Load This Design Into Sizing Tool
              </button>
              {isOwner(sel) && (
                <button type="button"
                  onClick={e=>{e.stopPropagation(); setConfirmDeleteId(sel.id);}}
                  style={{padding:'9px 16px',background:'#ef444422',border:`1px solid #ef4444`,
                    borderRadius:6,color:'#ef4444',fontSize:11,fontWeight:700,
                    cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
                  Delete
                </button>
              )}
              {isOwner(sel) && SR && (
                <button type="button"
                  onClick={e=>{e.stopPropagation();handleUpdateDesign(sel.id);}}
                  style={{padding:'9px 16px',background:'#3b82f622',border:`1px solid #3b82f6`,
                    borderRadius:6,color:'#3b82f6',fontSize:11,fontWeight:700,
                    cursor:'pointer',fontFamily:"'IBM Plex Mono',monospace"}}>
                  Update with Current Results
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {showAuthModalDG&&<AuthModal onClose={()=>setShowAuthModalDG(false)} onAuth={(session)=>{setShowAuthModalDG(false);if(onAuth)onAuth(session);}}/>}

      {/* ── In-app delete confirmation ── */}
      {confirmDeleteId&&(
        <div style={{position:"fixed",inset:0,zIndex:4000,background:"rgba(0,0,0,0.65)",
          backdropFilter:"blur(3px)",display:"flex",alignItems:"center",justifyContent:"center"}}
          onClick={()=>setConfirmDeleteId(null)}>
          <div onClick={e=>e.stopPropagation()}
            style={{background:SC.panel,border:`1px solid #ef444466`,borderRadius:12,
              padding:"28px 32px",width:380,maxWidth:"90vw",boxShadow:"0 20px 60px rgba(0,0,0,0.6)"}}>
            
            <div style={{fontSize:15,fontWeight:700,color:SC.text,textAlign:"center",marginBottom:8}}>
              Delete from community gallery?
            </div>
            <div style={{fontSize:11,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",
              textAlign:"center",marginBottom:24,lineHeight:1.6}}>
              This will permanently remove the design from the public gallery. This cannot be undone.
            </div>
            <div style={{display:"flex",gap:10}}>
              <button type="button" onClick={()=>setConfirmDeleteId(null)}
                style={{flex:1,padding:"10px 0",background:"transparent",
                  border:`1px solid ${SC.border}`,borderRadius:6,color:SC.muted,
                  fontSize:12,cursor:"pointer",fontFamily:"'IBM Plex Sans',system-ui,sans-serif",fontWeight:600}}>
                Cancel
              </button>
              <button type="button" onClick={()=>{handleDelete(confirmDeleteId);setConfirmDeleteId(null);}}
                style={{flex:1,padding:"10px 0",background:"#ef444422",
                  border:"1px solid #ef4444",borderRadius:6,color:SC.warning,
                  fontSize:12,cursor:"pointer",fontFamily:"'IBM Plex Sans',system-ui,sans-serif",fontWeight:700}}>
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
