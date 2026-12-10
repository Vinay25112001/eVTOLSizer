/* =====================================================================
   EVTOL CABIN VIEW — the panel (Build eVTOL tab)
   =====================================================================
   The cabin inside the sized fuselage in 3D: seats, doors and their glass,
   the support beams, the floor and the crush depth under each seat, the
   pack beneath and the loads that must hold it. Beside it, every figure
   and where it comes from: the sizer, a rule, a paper, worked from those,
   or only drawn. Every number, sentence and label comes from
   cabin-plan.js; nothing here works a number out, and the panel reads no
   sizing field itself.

   The F-13 caveat stands above the picture: the pack's retention loads
   rest on the battery mass, which rests on the hover power F-13 holds
   open (as the pack view, the holder's choice of 2026-12-08).

   three.js and the cabin scene are fetched only when the panel scrolls
   into view, onto a fresh canvas each time.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC, DARK } from "../../lib/theme.js";
import { T, S, MONO, SANS } from "../../ui/tokens.js";
import { Panel } from "../../ui/primitives.jsx";
import { cabinPlan, CABIN_TITLE } from "./cabin-plan.js";

export { CABIN_TITLE };
const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const VIEWS = [["closed", "Closed"], ["open", "Doors open"], ["cutaway", "Cutaway"], ["crash", "Crash"]];
const BASIS = { sized: "sized", derived: "derived", rule: "rule", source: "source", drawn: "drawn" };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function ToolBtn({ label, onClick, on = false, children }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={on} onClick={onClick}
      style={{ width: 34, height: 34, display: "grid", placeItems: "center", borderRadius: 8, cursor: "pointer", fontFamily: MONO, fontSize: T.label, fontWeight: 600,
               background: on ? ACC : SC.panel, color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}`, boxShadow: "0 1px 3px rgba(0,0,0,0.18)" }}>
      {children}
    </button>
  );
}

/* ── The 3D cabin: three.js, fetched when the panel is on screen. ── */
function Stage({ plan, dark, narrow, view, picked, setPicked, highlightKey }) {
  const wrapRef = useRef(null), hostRef = useRef(null), labelRef = useRef(null), stageRef = useRef(null), apiRef = useRef(null);
  const [wanted, setWanted] = useState(false);
  const [state, setState] = useState("loading");
  const [tip, setTip] = useState(null);
  const [labelsOn, setLabelsOn] = useState(true);
  const latest = useRef(null);
  latest.current = { plan, dark, view };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || wanted) return undefined;
    if (typeof window.IntersectionObserver !== "function") { setWanted(true); return undefined; }
    const io = new window.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setWanted(true); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [wanted]);
  useEffect(() => {
    if (!wanted) return undefined;
    let cancelled = false, canvas = null;
    import("./cabin-scene.js").then((mod) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        apiRef.current = mod.mountCabin({
          canvas, labelLayer: labelRef.current, plan: L.plan, dark: L.dark,
          onHover: (k, x, y) => { const r = stageRef.current?.getBoundingClientRect(); setTip(k && r ? { k, x: x - r.left, y: y - r.top } : null); },
          onPick: (k) => setPicked(k),
        });
        apiRef.current.setView(L.view);
        setState("ready");
      } catch (e) { setState(`unavailable: ${e.message}`); }
    }).catch((e) => setState(`unavailable: ${e.message}`));
    const ro = window.ResizeObserver ? new window.ResizeObserver(() => apiRef.current?.resize()) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    return () => { cancelled = true; ro?.disconnect(); apiRef.current?.dispose(); apiRef.current = null; canvas?.remove(); };
  }, [wanted]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiRef.current?.setPlan(plan); }, [plan]);
  useEffect(() => { apiRef.current?.setDark(dark); }, [dark]);
  useEffect(() => { apiRef.current?.setView(view); }, [view]);
  useEffect(() => { apiRef.current?.highlight(highlightKey ?? picked ?? null); }, [highlightKey, picked]);
  useEffect(() => { setLabelsOn(!narrow); apiRef.current?.setLabels(!narrow); }, [narrow, state]);

  const api = () => apiRef.current;
  const part = picked ? plan.parts[picked] : null;
  return (
    <div ref={wrapRef}>
      <div ref={stageRef} style={{ position: "relative", height: narrow ? 380 : 460, borderRadius: 10, overflow: "hidden", background: SC.inset }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} aria-label="Cabin in 3D: seats, doors, glass and floor in the sized fuselage" role="img" />
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }} />
        {state !== "ready" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SC.muted, fontSize: T.label, padding: S.md, textAlign: "center" }}>
            {state === "loading" ? "Loading the 3D cabin…" : `3D view ${state}`}
          </div>
        )}
        {state === "ready" && (
          <div style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <ToolBtn label="Zoom in" onClick={() => api()?.zoom(1)}>+</ToolBtn>
            <ToolBtn label="Zoom out" onClick={() => api()?.zoom(-1)}>−</ToolBtn>
            <ToolBtn label="Frame the cabin" onClick={() => api()?.resetView()}>⤢</ToolBtn>
            <ToolBtn label="Part labels" on={labelsOn} onClick={() => { const l = !labelsOn; setLabelsOn(l); api()?.setLabels(l); }}>A</ToolBtn>
          </div>
        )}
        {tip && !part && plan.parts[tip.k] && (
          <div style={{ position: "absolute", left: tip.x + 14, top: tip.y + 14, pointerEvents: "none", background: SC.panel, color: SC.text,
                        border: `1px solid ${ACC}`, borderRadius: 6, padding: "4px 8px", fontSize: T.micro, boxShadow: "0 2px 6px rgba(0,0,0,0.25)", maxWidth: 260 }}>
            <b>{plan.parts[tip.k].title}</b><div style={{ color: SC.muted }}>click for details</div>
          </div>
        )}
        {part && (
          <div role="dialog" aria-label={`Part: ${part.title}`}
            style={{ position: "absolute", left: narrow ? 8 : "auto", right: narrow ? 8 : 54, bottom: 10, width: narrow ? "auto" : 320, background: SC.panel, color: SC.text,
                     border: `1px solid ${SC.border}`, borderRadius: 10, padding: S.md, boxShadow: "0 4px 14px rgba(0,0,0,0.3)", maxHeight: "72%", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: S.sm, alignItems: "flex-start" }}>
              <div style={{ fontFamily: COND, fontSize: 17, fontWeight: 700, lineHeight: 1.15 }}>{part.title}</div>
              <button type="button" aria-label="Close" onClick={() => setPicked(null)} style={{ ...chip(false), padding: "0 8px", lineHeight: "22px" }}>×</button>
            </div>
            <div style={{ fontSize: T.micro, color: SC.muted, margin: "4px 0 6px" }}>{BASIS[part.basis]}</div>
            {part.rows.map(([k, x]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: S.sm, fontSize: T.micro, borderTop: `1px solid ${SC.border}`, padding: "4px 0" }}>
                <span style={{ color: SC.muted }}>{k}</span><span style={{ fontFamily: MONO, textAlign: "right" }}>{x}</span>
              </div>
            ))}
          </div>
        )}
        {!part && (
          <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: T.micro, color: SC.muted, fontFamily: MONO, pointerEvents: "none", maxWidth: "calc(100% - 70px)",
                        background: SC.panel, opacity: 0.92, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "3px 8px" }}>
            {narrow ? "drag to turn · pinch to zoom · tap a part" : "drag to turn · scroll to zoom · click a part"}
          </div>
        )}
      </div>
    </div>
  );
}

export function CabinView({ params, SR, U }) {
  const system = U?.massU === "lb" ? "IMP" : "SI";
  const plan = useMemo(() => cabinPlan(params, SR, system), [params, SR, system]);
  const [view, setView] = useState("cutaway");
  const [picked, setPicked] = useState(null);
  const [hl, setHl] = useState(null);
  const [narrow, setNarrow] = useState(false);
  const rootRef = useRef(null);
  const dark = SC.bg === DARK.bg;

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(() => setNarrow(el.clientWidth < 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, [plan.ready]);
  useEffect(() => { setPicked(null); }, [plan]);

  if (!plan.ready) {
    return (
      <Panel title={CABIN_TITLE} onSave={false}>
        <div data-cabin-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const groups = [...new Set(plan.rows.map((r) => r.group))];
  return (
    <Panel title={CABIN_TITLE} onSave={false}>
      <div ref={rootRef} data-evtol-cabin-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-f13-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: S.sm }}>
          <div>
            <div style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.1 }}>{plan.headline}</div>
            <div style={{ fontSize: T.label, color: SC.muted, marginTop: 2 }}>{plan.layout} · the doors cut from the sized fuselage&apos;s own skin</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <div role="group" aria-label="View" style={{ display: "flex", gap: 4 }}>
              {VIEWS.map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} style={chip(view === k)}>{l}</button>)}
            </div>
          </div>
        </div>
        <Stage plan={plan} dark={dark} narrow={narrow} view={view} picked={picked} setPicked={setPicked} highlightKey={hl} />
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.6fr) minmax(0,1fr)", gap: S.lg }}>
          <table data-cabin-figures="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>
              Every figure, and where it comes from. F-13 marks a figure that rests on the battery mass, and so on the hover power.
            </caption>
            {groups.map((g) => (
              <tbody key={g}>
                <tr><th colSpan={narrow ? 2 : 3} scope="colgroup" style={{ textAlign: "left", fontFamily: COND, fontSize: T.body, color: SC.text, padding: "10px 0 4px", textTransform: "uppercase", letterSpacing: "0.06em" }}>{g}</th></tr>
                {plan.rows.filter((r) => r.group === g).map((r) => (
                  <tr key={r.key} data-row={r.key} style={{ borderTop: `1px solid ${SC.border}` }}>
                    <td style={{ padding: "5px 8px 5px 0", color: SC.text, verticalAlign: "top" }}>
                      {r.label}
                      {narrow && <div style={{ color: SC.muted, fontSize: T.micro, marginTop: 2 }}><span style={{ fontWeight: 700 }}>{BASIS[r.basis]}</span> · {r.how}</div>}
                    </td>
                    <td style={{ padding: "5px 0 5px 8px", fontFamily: MONO, textAlign: "right", minWidth: narrow ? 0 : "11em", verticalAlign: "top", color: SC.text }}>
                      {r.text}{r.f13 && <span data-f13="" title="Rests on the hover power: see the F-13 note above" style={{ marginLeft: 6, fontSize: T.micro, color: SC.caution, fontFamily: SANS, fontWeight: 700 }}>F-13</span>}
                    </td>
                    {!narrow && <td style={{ padding: "5px 0 5px 8px", color: SC.muted, fontSize: T.micro, minWidth: "14em", verticalAlign: "top" }}><span style={{ fontWeight: 700 }}>{BASIS[r.basis]}</span> · {r.how}</td>}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          <div style={{ display: "flex", flexDirection: "column", gap: S.sm }}>
            <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingTop: 10 }}>The parts</div>
            {Object.entries(plan.parts).map(([k, p]) => (
              <button key={k} type="button" aria-pressed={picked === k} onClick={() => setPicked(picked === k ? null : k)}
                onMouseEnter={() => setHl(k)} onMouseLeave={() => setHl(null)} onFocus={() => setHl(k)} onBlur={() => setHl(null)}
                style={{ textAlign: "left", padding: "7px 10px", borderRadius: 8, cursor: "pointer", fontFamily: SANS, fontSize: T.label,
                         background: picked === k ? SC.inset : "transparent", color: SC.text, border: `1px solid ${picked === k ? ACC : SC.border}` }}>
                <b>{p.title}</b> <span style={{ color: SC.muted, fontSize: T.micro }}>· {BASIS[p.basis]}</span>
              </button>
            ))}
            <div data-cabin-notes="" style={{ fontSize: T.micro, color: SC.caution, lineHeight: 1.5, fontFamily: MONO, marginTop: S.sm }}>
              {plan.notes.map((n) => <div key={n}>{n}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
