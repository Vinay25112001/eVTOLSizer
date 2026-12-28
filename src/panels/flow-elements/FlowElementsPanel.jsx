/* =====================================================================
   FLOW ELEMENTS — the panel (Wind tunnel tab, under the smoke tunnel)
   =====================================================================
   The sized aircraft as the flow elements the app's checks use, in 3D:
   the wing's vortex lattice, Munk's slender body and the rotors' actuator
   discs with their slipstreams, in cruise or in hover. Every number,
   shape and sentence here comes from src/lib/flow-elements.js; nothing
   here works a number out, and the panel changes nothing in the design.
   three.js and the scene are fetched only when the panel scrolls into
   view, onto a fresh canvas each time.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC, DARK } from "../../lib/theme.js";
import { T, S, MONO, SANS } from "../../ui/tokens.js";
import { Panel } from "../../ui/primitives.jsx";
import { flowPlan, FLOW_TITLE, PICTURE_ROWS, WAKE_LENGTH_R } from "../../lib/flow-elements.js";

const ACC = "#F2B23A", ACC_INK = "#1A1405";
const CONDITIONS = [["cruise", "Cruise"], ["hover", "Hover"]];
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

/* ── the 3D picture: three.js, fetched when the panel is on screen ── */
function Stage({ plan, dark }) {
  const wrapRef = useRef(null), hostRef = useRef(null), labelRef = useRef(null), apiRef = useRef(null);
  const [wanted, setWanted] = useState(false);
  const [state, setState] = useState("loading");
  const [labelsOn, setLabelsOn] = useState(true);
  const latest = useRef(null);
  latest.current = { plan, dark };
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
    import("./flow-scene.js").then((mod) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        apiRef.current = mod.mountFlow({ canvas, labelLayer: labelRef.current, plan: L.plan, dark: L.dark });
        setState("ready");
      } catch (e) { setState(`unavailable: ${e.message}`); }
    }).catch((e) => setState(`unavailable: ${e.message}`));
    const ro = window.ResizeObserver ? new window.ResizeObserver(() => apiRef.current?.resize()) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    return () => { cancelled = true; ro?.disconnect(); apiRef.current?.dispose(); apiRef.current = null; canvas?.remove(); };
  }, [wanted]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiRef.current?.setPlan(plan); }, [plan]);
  useEffect(() => { apiRef.current?.setDark(dark); }, [dark]);
  const api = () => apiRef.current;
  return (
    <div ref={wrapRef} data-fe="stage">
      <div style={{ position: "relative", height: 440, borderRadius: 10, overflow: "hidden", background: SC.inset }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} role="img"
          aria-label="Flow elements in 3D: the wing's vortex lattice, the body as a slender body, the rotors as actuator discs" />
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 0 }} />
        {state !== "ready" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SC.muted, fontSize: T.label, padding: S.md, textAlign: "center" }}>
            {state === "loading" ? "Loading the 3D flow elements…" : `3D view ${state}`}
          </div>
        )}
        {state === "ready" && (
          <div style={{ position: "absolute", right: 10, top: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <ToolBtn label="Zoom in" onClick={() => api()?.zoom(1)}>+</ToolBtn>
            <ToolBtn label="Zoom out" onClick={() => api()?.zoom(-1)}>−</ToolBtn>
            <ToolBtn label="Frame the aircraft" onClick={() => api()?.resetView()}>⤢</ToolBtn>
            <ToolBtn label="Labels" on={labelsOn} onClick={() => { const l = !labelsOn; setLabelsOn(l); api()?.setLabels(l); }}>A</ToolBtn>
          </div>
        )}
        <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: T.micro, color: SC.muted, fontFamily: MONO, pointerEvents: "none",
                      background: SC.panel, opacity: 0.92, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "3px 8px" }}>
          drag to turn · scroll to zoom
        </div>
      </div>
    </div>
  );
}

const sig = (x, n = 3) => (Number.isFinite(x) ? Number(x.toPrecision(n)).toString() : "—");

/* The rows beside the picture, every figure from the plan, in the reader's units (exported for the gate). */
export function flowRows(P, U) {
  /* The Wind tunnel tab prints no lift, drag or moment figure (CHG-091), so the rows say what is drawn, with its
     speeds and ratios, and name the tab that prints each load: no coefficient, circulation, loading or couple here. */
  const sp = (v) => `${sig(v * U.speedK)} ${U.speedU}`;
  const rows = [];
  if (P.condition === "cruise") {
    const w = P.wing;
    if (w) rows.push(["wing", "Wing: vortex lattice", `${w.rows} rows a side, ${w.nc} chordwise, loaded to the sizer's cruise lift at ${sp(w.U)}; `
      + "the Wing & Aero tab prints the lattice's own check"]);
    const b = P.body;
    if (b && b.status === "ok") rows.push(["body", "Body: Munk's cross-flow load", `k2 − k1 ${sig(b.k)}, Munk's factor for this body's fineness ratio; the Stability tab prints its moment`]);
    const on = P.discs.filter((d) => d.working);
    if (on.length) {
      const d = on[0];
      rows.push(["discs", "Cruise rotors: actuator discs", `${on.length} of ${P.discs.length} working; `
        + `induced ${sp(d.v)} at the disc, V/v ${sig(d.Vv)}, far wake ${sig(d.ratio, 4)} R (CR-3082 eq. 2.17)`]);
    }
  } else {
    const on = P.discs.filter((d) => d.working);
    if (on.length) {
      const d = on[0];
      rows.push(["discs", "Lifting rotors: actuator discs", `${on.length} discs at the sizer's hover disc loading; `
        + `induced ${sp(d.v)} at the disc, ${sp(2 * d.v)} far below, far wake ${sig(d.ratio, 4)} R (CR-3082 eq. 2.17, hover)`]);
    }
    if (P.body) rows.push(["body", "Body", "drawn only: Munk's load is for a body in a stream, and in hover the sizer books the body in the downwash as download"]);
  }
  return rows;
}

export function FlowElementsPanel({ SR, params, U }) {
  const [condition, setCondition] = useState("cruise");
  const plan = useMemo(() => flowPlan(SR, params, condition), [SR, params, condition]);
  const dark = SC.bg === DARK.bg;
  if (plan.status !== "ok") {
    return (
      <Panel title={FLOW_TITLE} onSave={false}>
        <div data-fe="none" style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>
          This design has no aircraft geometry to draw, so there are no flow elements to show.
        </div>
      </Panel>
    );
  }
  const rows = flowRows(plan, U);
  const notes = plan.notes;
  return (
    <Panel title={FLOW_TITLE} onSave={false}>
      <div data-fe="panel" data-fe-condition={plan.condition} style={{ display: "grid", gap: S.md }}>
        <div data-fe="banner" style={{ fontSize: T.body, color: SC.text, lineHeight: 1.55 }}>
          A picture of the flow elements the app's own checks use: the wing as the vortex lattice of the Wing &amp; Aero tab,
          the fuselage as Munk's slender body of the Stability tab, and each rotor as an actuator disc of momentum theory.
          It changes nothing in the design, and no force is read from it.
        </div>
        <div role="group" aria-label="Flight condition" style={{ display: "flex", gap: S.sm, flexWrap: "wrap" }}>
          {CONDITIONS.map(([k, l]) => (
            <button key={k} type="button" data-fe-pick={k} aria-pressed={condition === k} onClick={() => setCondition(k)} style={chip(condition === k)}>{l}</button>
          ))}
        </div>
        <Stage plan={plan} dark={dark} />
        <div data-fe="rows" style={{ display: "grid", gap: 4 }}>
          {rows.map(([k, label, text]) => (
            <div key={k} data-fe-row={k} style={{ display: "grid", gridTemplateColumns: "minmax(150px, 220px) 1fr", gap: S.sm, fontSize: T.label,
                                                  borderTop: `1px solid ${SC.border}`, padding: "5px 0" }}>
              <span style={{ color: SC.muted, fontWeight: 600 }}>{label}</span><span style={{ fontFamily: MONO, color: SC.text }}>{text}</span>
            </div>
          ))}
        </div>
        {notes.includes("edgewise") && (
          <div data-fe="edgewise" style={{ fontSize: T.label, color: SC.muted }}>
            No rotor here turns its disc into the stream in cruise: the rotors fly edgewise, where the axial momentum theory
            drawn here does not apply, so no cruise slipstream is drawn.
          </div>
        )}
        {notes.includes("no-wing") && (
          <div data-fe="no-wing" style={{ fontSize: T.label, color: SC.muted }}>This design has no wing, so there is no lattice to draw.</div>
        )}
        {notes.some((n) => n.startsWith("body-")) && (
          <div data-fe="body-out" style={{ fontSize: T.label, color: SC.muted }}>
            The body is drawn without Munk's load: the Stability tab's slender-body check refuses this body ({notes.find((n) => n.startsWith("body-")).slice(5)}).
          </div>
        )}
        <div data-fe="limits" style={{ fontSize: T.label, color: SC.muted, lineHeight: 1.55 }}>
          What is drawn and not claimed: the slipstream's shape between the disc and {WAKE_LENGTH_R} radii downstream of it follows continuity
          with the axial speed of an uncontracted vortex cylinder (CR-3082 section 4.1), as if uniform across the tube; it meets the
          disc's radius and momentum theory's far wake, and nothing in between is claimed. Measured tip vortices contract less than
          0.707 R in hover (NASA TM-81232 fig. 9; CR-3082 fig. 4.38), and no tip-vortex helix is drawn. The lattice is drawn with
          {" "}{PICTURE_ROWS} rows a side, coarser than the Wing &amp; Aero tab's check. The discs are out of ground effect.
        </div>
        <div data-fe="sources" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>
          Sources: W. Z. Stepniewski, Rotary-Wing Aerodynamics, Vol. I, NASA CR-3082 (1979), eq. 2.17 and section 4.1;
          M. M. Munk, NACA Report 184 (1924), eq. 23 and Table I; R. J. Margason and J. E. Lamar, NASA TN D-6142 (1971);
          F. X. Caradonna and C. Tung, NASA TM-81232 (1981), fig. 9.
        </div>
      </div>
    </Panel>
  );
}
