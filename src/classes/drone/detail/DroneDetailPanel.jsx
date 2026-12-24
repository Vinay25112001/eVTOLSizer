/* =====================================================================
   DRONE IN DETAIL — the panel (drone Build tab, below the guided steps)
   =====================================================================
   One sized drone in views that go further than the build bench (the
   user's decision, 2026-12-24: a panel of its own below the guided steps,
   the views in the order See inside, Estimate flight, Build it, Load a
   part). This change brings the first view:

     SEE INSIDE   the drone in 3D: its shells see-through, its parts
                  pulled apart, each part named with its mass and where
                  that mass comes from, and the all-up mass split part by
                  part.

   Every number and sentence comes from inside-plan.js; the 3D scene
   (inside-scene.js) is fetched by one dynamic import when the panel first
   has a converged design to show. Analysis only: the sizing does not
   read this panel.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { insidePlan, DETAIL_TITLE, DETAIL_MODES, INSIDE_DEFAULTS } from "./inside-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
const BASIS_WORD = { published: "published", declared: "declared", drawn: "drawn only" };

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
const kicker = () => ({ fontSize: T.micro, letterSpacing: "0.16em", textTransform: "uppercase", color: SC.muted, fontFamily: COND, fontWeight: 600 });
/* A declared mass is hatched, a published one solid: the texture carries the basis, so it is never colour alone. */
const fill = (colour, declared) => (declared
  ? { background: `repeating-linear-gradient(135deg, ${colour} 0 4px, transparent 4px 7px)`, boxShadow: `inset 0 0 0 1px ${colour}` }
  : { background: colour });

function Slider({ id, label, value, set }) {
  const pct = Math.round(100 * value);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "96px 1fr 44px", alignItems: "center", gap: S.sm }}>
      <label htmlFor={id} style={{ fontSize: T.label, color: SC.text }}>{label}</label>
      <input id={id} type="range" min={0} max={100} step={1} value={pct} onChange={(e) => set(Number(e.target.value) / 100)} style={{ width: "100%", accentColor: ACC }} />
      <output htmlFor={id} style={{ fontSize: T.label, fontFamily: MONO, color: SC.muted, textAlign: "right" }}>{pct} %</output>
    </div>
  );
}

function PartCard({ card }) {
  if (!card) return (
    <div data-dd-card="" style={{ border: `1px dashed ${SC.border}`, borderRadius: 8, padding: S.sm, fontSize: T.label, color: SC.muted, lineHeight: 1.5 }}>
      <b style={{ color: SC.text }}>Nothing picked yet.</b> Tap a part in the view, or a row of the mass list, to see what it is, its mass and where that number comes from.
    </div>
  );
  return (
    <div data-dd-card={card.key} style={{ border: `1px solid ${ACC}`, borderRadius: 8, padding: S.sm, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: S.sm, alignItems: "baseline" }}>
        <b style={{ fontSize: T.body, color: SC.text }}>{card.title}</b>
        <span data-dd-basis={card.basis} style={{ fontSize: T.micro, fontFamily: MONO, color: SC.muted, whiteSpace: "nowrap" }}>{BASIS_WORD[card.basis]}</span>
      </div>
      <div style={{ fontSize: T.label, color: SC.text, lineHeight: 1.5 }}>{card.mass}</div>
      <div style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{card.scale}</div>
      {card.rows.length > 0 && (
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "2px 10px", margin: 0, fontSize: T.micro }}>
          {card.rows.map(([k, v]) => [
            <dt key={`k-${k}`} style={{ color: SC.muted }}>{k}</dt>,
            <dd key={`v-${k}`} style={{ margin: 0, color: SC.text, fontFamily: MONO }}>{v}</dd>,
          ])}
        </dl>
      )}
    </div>
  );
}

function MassList({ plan, picked, pick }) {
  const most = Math.max(...plan.rows.map((r) => r.share));
  return (
    <div role="group" aria-label={plan.massHeading} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {plan.rows.map((r) => (
        <button key={r.key} type="button" data-dd-row={r.key} data-dd-row-basis={r.basis} aria-pressed={picked === r.key}
          onClick={() => pick(picked === r.key ? null : r.key)}
          style={{ display: "grid", gridTemplateColumns: "118px 1fr 74px 46px", alignItems: "center", gap: 8, padding: "3px 6px", cursor: "pointer",
                   background: picked === r.key ? SC.inset : "transparent", border: `1px solid ${picked === r.key ? ACC : "transparent"}`, borderRadius: 6,
                   fontFamily: SANS, fontSize: T.label, color: SC.text, textAlign: "left" }}>
          <span>{r.label}</span>
          <span style={{ height: 10, borderRadius: 4, width: `${(100 * r.share) / most}%`, minWidth: 3, ...fill(r.colour, r.basis === "declared") }} />
          <span style={{ fontFamily: MONO, textAlign: "right" }}>{r.value}</span>
          <span style={{ fontFamily: MONO, textAlign: "right", color: SC.muted }}>{r.shareText}</span>
        </button>
      ))}
    </div>
  );
}

/* ── The 3D view: fetched once there is a design to show. ── */
function InsideView({ plan, airframe, kit, dark, see, apart, names, picked, pick }) {
  const hostRef = useRef(null), labelRef = useRef(null), apiRef = useRef(null);
  const [state, setState] = useState("loading");
  const latest = useRef(null);
  latest.current = { plan, airframe, kit, dark, see, apart, names, picked, pick };
  const record = () => { const api = apiRef.current; if (api && hostRef.current) hostRef.current.dataset.ddScene = JSON.stringify(api.state()); };

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let cancelled = false, canvas = null;
    import("./inside-scene.js").then((mod) => {
      if (cancelled || !hostRef.current) return;
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      canvas.setAttribute("aria-label", "The sized drone in 3D: drag to turn, scroll or pinch to zoom, tap a part");
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        const api = mod.mountInside({ canvas, labelLayer: labelRef.current, airframe: L.airframe, kit: L.kit, labels: L.plan.labels, dark: L.dark,
          onPick: (k) => latest.current.pick(k) });
        api.setSeeThrough(L.see); api.setPullApart(L.apart); api.setNames(L.names); api.select(L.picked);
        apiRef.current = api; setState("ready"); record();
      } catch (e) { setState(`unavailable: ${e.message}`); }
    }).catch((e) => setState(`unavailable: ${e.message}`));
    const ro = window.ResizeObserver ? new window.ResizeObserver(() => apiRef.current?.resize()) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    return () => { cancelled = true; ro?.disconnect(); apiRef.current?.dispose(); apiRef.current = null; canvas?.remove(); };
  }, []);
  const labelsKey = JSON.stringify(plan.labels);
  useEffect(() => { if (apiRef.current) { apiRef.current.setDesign(airframe, kit, plan.labels); apiRef.current.setSeeThrough(see);
    apiRef.current.setPullApart(apart); apiRef.current.setNames(names); apiRef.current.select(picked); record(); } }, [airframe, kit, labelsKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiRef.current?.setSeeThrough(see); record(); }, [see]);
  useEffect(() => { apiRef.current?.setPullApart(apart); record(); }, [apart]);
  useEffect(() => { apiRef.current?.setNames(names); record(); }, [names]);
  useEffect(() => { apiRef.current?.select(picked); record(); }, [picked]);
  useEffect(() => { apiRef.current?.setDark(dark); record(); }, [dark]);

  return (
    <div ref={hostRef} data-dd-stage={state} style={{ position: "relative", height: 420, minWidth: 0, borderRadius: 10, overflow: "hidden",
      border: `1px solid ${SC.border}`, background: SC.inset }}>
      <div ref={labelRef} />
      {state !== "ready" && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: T.label, color: SC.muted, padding: S.md, textAlign: "center" }}>
          {state === "loading" ? "Loading the 3D view…" : `The 3D view is ${state}.`}
        </div>
      )}
      <div style={{ position: "absolute", left: 8, bottom: 8, fontSize: T.micro, color: SC.muted, background: SC.panel, border: `1px solid ${SC.border}`,
        borderRadius: 4, padding: "2px 6px", pointerEvents: "none" }}>Drag to turn · scroll or pinch to zoom · tap a part</div>
    </div>
  );
}

export function DroneDetailPanel({ design, airframe, kit, dark }) {
  const { system } = useUnitSystem();
  const plan = useMemo(() => insidePlan(design, airframe, system), [design, airframe, system]);
  const [see, setSee] = useState(INSIDE_DEFAULTS.seeThrough);
  const [apart, setApart] = useState(INSIDE_DEFAULTS.pullApart);
  const [names, setNames] = useState(INSIDE_DEFAULTS.names);
  const [picked, setPicked] = useState(null);
  const mode = DETAIL_MODES[0][0];

  if (!plan.ready) return (
    <Panel title={DETAIL_TITLE} onSave={false}>
      <div data-dd-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
    </Panel>
  );
  const card = picked ? plan.cards[picked] ?? null : null;
  return (
    <Panel title={DETAIL_TITLE} onSave={false}>
      <div data-drone-detail={mode} style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div style={{ display: "flex", alignItems: "center", gap: S.sm, flexWrap: "wrap" }}>
          {DETAIL_MODES.length > 1
            ? <div role="tablist" aria-label="Drone in detail: views" style={{ display: "flex", gap: 4 }}>
                {DETAIL_MODES.map(([k, name]) => <button key={k} type="button" role="tab" aria-selected={mode === k} style={chip(mode === k)}>{name}</button>)}
              </div>
            : <span style={kicker()}>{DETAIL_MODES[0][1]}</span>}
        </div>
        <div data-dd-title="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.title}</div>
        <div style={{ display: "flex", gap: S.md, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            <InsideView plan={plan} airframe={airframe} kit={kit} dark={dark} see={see} apart={apart} names={names} picked={picked} pick={setPicked} />
          </div>
          <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: S.sm }}>
            <Slider id="dd-see" label="See through" value={see} set={setSee} />
            <Slider id="dd-apart" label="Pull apart" value={apart} set={setApart} />
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: T.label, color: SC.text }}>
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} style={{ accentColor: ACC }} /> Show part names in the view
            </label>
            <PartCard card={card} />
            <div style={{ ...kicker(), marginTop: 4 }}>{plan.massHeading}</div>
            <MassList plan={plan} picked={picked} pick={setPicked} />
            <div data-dd-legend="" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{plan.legend}</div>
          </div>
        </div>
        <div data-dd-caveat="" role="note" style={{ fontSize: T.micro, color: SC.muted, lineHeight: 1.5 }}>{plan.caveat}</div>
      </div>
    </Panel>
  );
}
