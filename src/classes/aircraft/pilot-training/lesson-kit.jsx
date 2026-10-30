/* =====================================================================
   PILOT TRAINING LESSON KIT — the controls and frame every module shares
   =====================================================================
   Slider, readout, the optional student stall-speed box and the section
   frame (text, key idea, sources, back / mark-read navigation). Moved
   here from module 1's lesson when module 2 arrived; behaviour unchanged.
   Styles are functions or are built at render time, never constants
   holding SC colours, because the theme re-points SC.
   ===================================================================== */
import { SC } from "../../../lib/theme.js";
import { T, S, MONO } from "../../../ui/tokens.js";
import { Card } from "../../ui-kit.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { convertDisplay } from "../../../lib/units.js";
import { CitationList } from "./SourcesPanel.jsx";

const VS1_LABEL = "Optional: your aircraft's 1-g stall speed from ITS POH (flaps as you choose), kt";
const VS1_BLANK = "Blank: speeds are shown as multiples of Vs1. The Aircraft Sizer has no flaps-up stall speed for this design.";

export const f = (x, d = 2) => (typeof x === "number" && Number.isFinite(x) ? x.toFixed(d) : "—");
export const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: S.md, alignItems: "start" };
/* A function, not a constant: SC is re-pointed when the theme changes, so a
   colour captured at import would keep the theme the page loaded in. */
export const para = () => ({ fontSize: T.body + 1, lineHeight: 1.65, color: SC.text, margin: `0 0 ${S.sm}px`, maxWidth: 760 });

export function Slider({ label, value, min, max, step = 1, unit, onChange, id }) {
  return (
    <label htmlFor={id} style={{ display: "block", fontSize: T.label, color: SC.muted, margin: `${S.sm}px 0` }}>
      <span style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{label}</span><b style={{ color: SC.text, fontFamily: MONO }}>{value}{unit}</b>
      </span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} style={{ width: "100%", accentColor: SC.caution }} />
    </label>
  );
}

/* `convert` sends a mass or area through the studio's unit toggle, as Kpi
   does. Airspeeds stay in knots (KCAS) in both systems, and a load factor
   in g is never converted: "g" in the unit table means grams. */
export function Readout({ label, value, unit, sub, tone, convert = false, text = false }) {
  const { system } = useUnitSystem();
  if (convert) ({ value, unit } = convertDisplay(value, unit, system));
  return (
    <div style={{ background: SC.inset, border: `1px solid ${SC.border}`, borderRadius: 3, padding: `${S.sm}px ${S.md}px`, minWidth: 120 }}>
      <div style={{ fontSize: T.micro, color: SC.muted }}>{label}</div>
      <div style={{ fontSize: text ? T.value : T.lead, fontFamily: text ? undefined : MONO, fontWeight: text ? 600 : 400, color: tone ?? SC.primary, lineHeight: 1.25 }}>{value}<span style={{ fontSize: T.label, color: SC.subtle }}> {unit}</span></div>
      {sub && <div style={{ fontSize: T.micro, color: SC.subtle }}>{sub}</div>}
    </div>
  );
}
export const Row = ({ children }) => <div style={{ display: "flex", gap: S.sm, flexWrap: "wrap", margin: `${S.sm}px 0` }}>{children}</div>;

/* The student's own 1-g stall speed, in knots, from their POH. Never
   filled in from the sizer; blank means speeds are shown as × Vs1. */
export function parseVs1(text) {
  const v = Number(String(text).trim());
  return String(text).trim() !== "" && Number.isFinite(v) && v >= 20 && v <= 200 ? v : null;
}
export function Vs1Input({ text, setText, label = VS1_LABEL, blank = VS1_BLANK }) {
  const v = parseVs1(text);
  return (
    <div style={{ fontSize: T.label, color: SC.muted, margin: `${S.sm}px 0`, padding: S.sm, border: `1px dashed ${SC.border}`, borderRadius: 3 }}>
      <label>{label}{" "}
        <input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-label="Your POH stall speed in knots"
          style={{ width: 70, fontFamily: MONO, background: SC.inset, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 3, padding: "2px 6px" }} />
      </label>
      <div style={{ fontSize: T.micro, color: text.trim() && v === null ? SC.warning : SC.subtle, marginTop: 2 }}>
        {text.trim() && v === null ? "Enter a speed between 20 and 200 kt, or leave blank." : v ? `Your value (${v} kt). It is not computed by the Aircraft Sizer.` : blank}
      </div>
    </div>
  );
}

export const btn = (primary) => ({ padding: "6px 14px", fontSize: T.label, borderRadius: 3, cursor: "pointer",
  background: primary ? SC.caution : "transparent", color: primary ? SC.bg : SC.text, border: `1px solid ${primary ? SC.caution : SC.border}`, fontWeight: 600 });

/* One lesson section: its text, key idea, any interactive body, the lab
   line, its sources, and back / mark-read navigation. */
export function LessonFrame({ section, index, count, done, setIndex, onSectionDone, labLine, children }) {
  return (
    <Card title={section.title}>
      {section.body.map((t, i) => <p key={i} style={para()}>{t}</p>)}
      <p style={{ ...para(), fontWeight: 600, color: SC.primary, borderLeft: `3px solid ${SC.caution}`, paddingLeft: S.sm }}>{section.keyIdea}</p>
      {children}
      {labLine}
      <details style={{ marginTop: S.md }}><summary style={{ cursor: "pointer", fontSize: T.label, color: SC.muted }}>Sources for this section</summary>
        <CitationList refs={section.refs} /></details>
      <div style={{ display: "flex", gap: S.sm, marginTop: S.md, flexWrap: "wrap" }}>
        <button type="button" style={btn(false)} disabled={index === 0} onClick={() => setIndex(index - 1)}>← Back</button>
        <button type="button" style={btn(true)} onClick={() => { onSectionDone(section.id); setIndex(index + 1); }}>
          {index === count - 1 ? "Mark read · go to the knowledge check →" : "Mark read · next →"}</button>
        {done && <span style={{ fontSize: T.label, color: SC.nominal, alignSelf: "center" }}>✓ read</span>}
      </div>
    </Card>
  );
}
