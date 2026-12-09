/* =====================================================================
   EVTOL PACK VIEW — the panel (Build eVTOL tab)
   =====================================================================
   The sized battery pack, module by module, in 3D, with every figure it
   rests on in a table beside it: what the sizer computed, what the cell's
   datasheet says, what is derived from the two, and what is only drawn.
   Every number, sentence and label comes from pack-plan.js; nothing here
   works a number out, and the panel reads no sizing field itself.

   The F-13 caveat stands above the picture whenever the pack is shown:
   the pack's size rests on a hover power whose battery boundary is under
   an open audit finding (the holder's choice, 2026-12-08).

   three.js and the pack scene are fetched only when the panel scrolls
   into view, onto a fresh canvas each time.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC, DARK } from "../../lib/theme.js";
import { T, S, MONO, SANS } from "../../ui/tokens.js";
import { Panel } from "../../ui/primitives.jsx";
import { packPlan, PACK_TITLE } from "./pack-plan.js";

export { PACK_TITLE };
const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const VIEWS = [["assembled", "Assembled"], ["cutaway", "Cutaway"], ["exploded", "Exploded"]];
const BASIS = { sized: "sized", datasheet: "datasheet", derived: "derived", drawn: "drawn" };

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

/* ── The 3D pack: three.js, fetched when the panel is on screen. ── */
function Stage({ plan, dark, narrow, view, phase, picked, setPicked, highlightKey }) {
  const wrapRef = useRef(null), hostRef = useRef(null), labelRef = useRef(null), stageRef = useRef(null), apiRef = useRef(null);
  const [wanted, setWanted] = useState(false);
  const [state, setState] = useState("loading");
  const [tip, setTip] = useState(null);
  const [labelsOn, setLabelsOn] = useState(true);
  const latest = useRef(null);
  latest.current = { plan, dark, view, phase };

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
    import("./pack-scene.js").then((mod) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        apiRef.current = mod.mountPack({
          canvas, labelLayer: labelRef.current, plan: L.plan, dark: L.dark,
          onHover: (k, x, y) => { const r = stageRef.current?.getBoundingClientRect(); setTip(k && r ? { k, x: x - r.left, y: y - r.top } : null); },
          onPick: (k) => setPicked(k),
        });
        apiRef.current.setView(L.view); apiRef.current.setPhase(L.phase);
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
  useEffect(() => { apiRef.current?.setPhase(phase); }, [phase]);
  useEffect(() => { apiRef.current?.highlight(highlightKey ?? picked ?? null); }, [highlightKey, picked]);
  useEffect(() => { setLabelsOn(!narrow); apiRef.current?.setLabels(!narrow); }, [narrow, state]);

  const api = () => apiRef.current;
  const part = picked ? plan.parts[picked] : null;
  return (
    <div ref={wrapRef}>
      <div ref={stageRef} style={{ position: "relative", height: narrow ? 380 : 460, borderRadius: 10, overflow: "hidden", background: SC.inset }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} aria-label="Battery pack in 3D: the sized cells, module by module" role="img" />
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }} />
        {state !== "ready" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SC.muted, fontSize: T.label, padding: S.md, textAlign: "center" }}>
            {state === "loading" ? "Loading the 3D pack…" : `3D view ${state}`}
          </div>
        )}
        {state === "ready" && (
          <div style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <ToolBtn label="Zoom in" onClick={() => api()?.zoom(1)}>+</ToolBtn>
            <ToolBtn label="Zoom out" onClick={() => api()?.zoom(-1)}>−</ToolBtn>
            <ToolBtn label="Frame the pack" onClick={() => api()?.resetView()}>⤢</ToolBtn>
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

export function PackView({ params, SR, U }) {
  const system = U?.massU === "lb" ? "IMP" : "SI";
  const plan = useMemo(() => packPlan(params, SR, system), [params, SR, system]);
  const [view, setView] = useState("cutaway");
  const [phase, setPhase] = useState("hover");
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
      <Panel title={PACK_TITLE} onSave={false}>
        <div data-pack-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const groups = [...new Set(plan.rows.map((r) => r.group))];
  return (
    <Panel title={PACK_TITLE} onSave={false}>
      <div ref={rootRef} data-evtol-pack-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-f13-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: S.sm }}>
          <div>
            <div style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.1 }}>{plan.headline}</div>
            <div style={{ fontSize: T.label, color: SC.muted, marginTop: 2 }}>{plan.layout} · cells drawn one by one, at their datasheet size</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <div role="group" aria-label="View" style={{ display: "flex", gap: 4 }}>
              {VIEWS.map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} style={chip(view === k)}>{l}</button>)}
            </div>
            {plan.flow && (
              <div role="group" aria-label="Current" style={{ display: "flex", gap: 4 }}>
                <button type="button" aria-pressed={phase === "hover"} onClick={() => setPhase("hover")} style={chip(phase === "hover")}>Hover · {plan.flow.hoverText}</button>
                <button type="button" aria-pressed={phase === "cruise"} onClick={() => setPhase("cruise")} style={chip(phase === "cruise")}>Cruise · {plan.flow.cruiseText}</button>
              </div>
            )}
          </div>
        </div>
        <Stage plan={plan} dark={dark} narrow={narrow} view={view} phase={phase} picked={picked} setPicked={setPicked} highlightKey={hl} />
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.6fr) minmax(0,1fr)", gap: S.lg }}>
          <table data-pack-figures="" style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }}>
            <caption style={{ textAlign: "left", fontSize: T.label, color: SC.muted, paddingBottom: 6 }}>
              Every figure, and where it comes from. F-13 marks a figure that rests on the hover power.
            </caption>
            {groups.map((g) => (
              <tbody key={g}>
                <tr><th colSpan={narrow ? 2 : 3} scope="colgroup" style={{ textAlign: "left", fontFamily: COND, fontSize: T.body, color: SC.text, padding: "10px 0 4px", textTransform: "uppercase", letterSpacing: "0.06em" }}>{g}</th></tr>
                {plan.rows.filter((r) => r.group === g).map((r) => (
                  <tr key={r.key} data-row={r.key} style={{ borderTop: `1px solid ${SC.border}` }}>
                    <td style={{ padding: "5px 8px 5px 0", color: SC.text }}>
                      {r.label}
                      {narrow && <div style={{ color: SC.muted, fontSize: T.micro, marginTop: 2 }}><span style={{ fontWeight: 700 }}>{BASIS[r.basis]}</span> · {r.how}</div>}
                    </td>
                    <td style={{ padding: "5px 0 5px 8px", fontFamily: MONO, textAlign: "right", whiteSpace: narrow ? "normal" : "nowrap", verticalAlign: "top", color: SC.text }}>
                      {r.text}{r.f13 && <span data-f13="" title="Rests on the hover power: see the F-13 note above" style={{ marginLeft: 6, fontSize: T.micro, color: SC.caution, fontFamily: SANS, fontWeight: 700 }}>F-13</span>}
                    </td>
                    {!narrow && <td style={{ padding: "5px 0 5px 8px", color: SC.muted, fontSize: T.micro }}><span style={{ fontWeight: 700 }}>{BASIS[r.basis]}</span> · {r.how}</td>}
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
            <div data-pack-notes="" style={{ fontSize: T.micro, color: SC.caution, lineHeight: 1.5, fontFamily: MONO, marginTop: S.sm }}>
              {plan.notes.map((n) => <div key={n}>{n}</div>)}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}
