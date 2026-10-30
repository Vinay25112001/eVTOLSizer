/* =====================================================================
   MODULE 1 LESSON — joins the content, the figures and the physics
   =====================================================================
   One section at a time, in order: read, interact, move on. Moving on
   from a section marks it read. The lab counts as done once the student
   has taken the bank to 60° or more and moved a point on the V-n diagram.
   Aircraft values come only from the training context (training-context.js);
   speeds after the lift section are multiples of Vs1, or knots from a
   stall speed the STUDENT enters from their own POH, labelled as theirs.
   ===================================================================== */
import { useState } from "react";
import { SC } from "../../../../../lib/theme.js";
import { T, S, MONO } from "../../../../../ui/tokens.js";
import { Card } from "../../../../ui-kit.jsx";
import { useUnitSystem } from "../../../../../lib/unit-system.jsx";
import { convertDisplay } from "../../../../../lib/units.js";
import { SECTIONS, SCENARIO } from "./module.js";
import { AoaFigure, ClCurve, BankFigure, LoadFactorChart, StallRatioChart, VnDiagram } from "./figures.jsx";
import { CitationList, SourceNote } from "../../SourcesPanel.jsx";
import { loadFactorFromBank, stallSpeedRatio, acceleratedStallSpeed, requiredCl, liftLbf, manoeuvringSpeedRatio,
         vnRegion, illustrativeCl, ILLUSTRATIVE_CRITICAL_AOA_DEG, MAX_BANK_DEG } from "../../physics.js";

const f = (x, d = 2) => (typeof x === "number" && Number.isFinite(x) ? x.toFixed(d) : "—");
const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: S.md, alignItems: "start" };
/* A function, not a constant: SC is re-pointed when the theme changes, so a
   colour captured at import would keep the theme the page loaded in. */
const para = () => ({ fontSize: T.body + 1, lineHeight: 1.65, color: SC.text, margin: `0 0 ${S.sm}px`, maxWidth: 760 });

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
function Readout({ label, value, unit, sub, tone, convert = false, text = false }) {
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
const Row = ({ children }) => <div style={{ display: "flex", gap: S.sm, flexWrap: "wrap", margin: `${S.sm}px 0` }}>{children}</div>;

/* The student's own 1-g stall speed, in knots, from their POH. Never
   filled in from the sizer; blank means speeds are shown as × Vs1. */
export function parseVs1(text) {
  const v = Number(String(text).trim());
  return String(text).trim() !== "" && Number.isFinite(v) && v >= 20 && v <= 200 ? v : null;
}
function Vs1Input({ text, setText }) {
  const v = parseVs1(text);
  return (
    <div style={{ fontSize: T.label, color: SC.muted, margin: `${S.sm}px 0`, padding: S.sm, border: `1px dashed ${SC.border}`, borderRadius: 3 }}>
      <label>Optional: your aircraft's 1-g stall speed from ITS POH (flaps as you choose), kt{" "}
        <input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-label="Your POH stall speed in knots"
          style={{ width: 70, fontFamily: MONO, background: SC.inset, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 3, padding: "2px 6px" }} />
      </label>
      <div style={{ fontSize: T.micro, color: text.trim() && v === null ? SC.warning : SC.subtle, marginTop: 2 }}>
        {text.trim() && v === null ? "Enter a speed between 20 and 200 kt, or leave blank." : v ? `Your value (${v} kt). It is not computed by the Aircraft Sizer.` : "Blank: speeds are shown as multiples of Vs1. The Aircraft Sizer has no flaps-up stall speed for this design."}
      </div>
    </div>
  );
}

function AoaSection() {
  const [aoa, setAoa] = useState(6);
  return (
    <div style={grid}>
      <div><AoaFigure aoaDeg={aoa} />
        <Slider id="pt-aoa" label="Angle of attack" value={aoa} min={-4} max={24} unit="°" onChange={setAoa} /></div>
      <div><ClCurve aoaDeg={aoa} />
        <Row><Readout label="Lift coefficient" value={f(illustrativeCl(aoa))} unit="" tone={aoa > ILLUSTRATIVE_CRITICAL_AOA_DEG ? SC.warning : SC.primary}
          sub={aoa > ILLUSTRATIVE_CRITICAL_AOA_DEG ? "past the critical angle: CL falls" : "below the critical angle"} /></Row>
        <p style={{ fontSize: T.micro, color: SC.subtle }}>The curve is an illustrative wing section shaped like the handbook's lift-curve figure, not this aircraft's measured polar.</p></div>
    </div>
  );
}

function LiftSection({ tc }) {
  const v = tc.available ? tc.values : null;
  const vs = v?.stallLandingKt.value;
  const [k, setK] = useState(1.3);
  if (!v) return <p style={{ ...para(), color: SC.muted }}>{tc.reason} The relation above still holds; the live example needs a converged trainer result.</p>;
  const speed = vs * k;
  const cl = requiredCl({ weightLb: v.weightLb.value, rhoSlug: v.rhoSeaLevel.value, speedKt: speed, areaFt2: v.wingAreaFt2.value });
  const lift2x = liftLbf({ rhoSlug: v.rhoSeaLevel.value, speedKt: 2 * speed, areaFt2: v.wingAreaFt2.value, cl });
  return (
    <div>
      <p style={{ fontSize: T.label, color: SC.muted }}>This example uses the trainer you are sizing, at sea level, with <b>landing flaps</b>:</p>
      <Row>
        <Readout label="Weight W" value={Math.round(v.weightLb.value).toLocaleString("en-US")} unit="lb" convert />
        <Readout label="Wing area S" value={f(v.wingAreaFt2.value, 1)} unit="ft²" convert />
        <Readout label="CLmax, landing flaps" value={f(v.clMaxLanding.value)} unit="" />
        <Readout label="Stall speed, landing flaps" value={f(vs, 0)} unit="KCAS" />
      </Row>
      <Slider id="pt-speed" label="Airspeed (multiple of the landing-flap stall speed)" value={k} min={1} max={2.5} step={0.05} unit={` × Vs = ${f(speed, 0)} kt`} onChange={setK} />
      <Row>
        <Readout label="CL needed for L = W" value={f(cl)} unit="" sub={`${f(100 * cl / v.clMaxLanding.value, 0)} % of CLmax`} tone={k <= 1.0001 ? SC.warning : SC.primary} />
        <Readout label="Lift at twice this speed, same CL" value={f(lift2x / v.weightLb.value, 2)} unit="× W" sub="speed squared: 4×" />
      </Row>
      <p style={{ fontSize: T.micro, color: SC.subtle, maxWidth: 760 }}>The Aircraft Sizer sizes this wing so that L = W exactly at the landing-flap stall speed with that CLmax, so the CL needed reaches 100 % of CLmax at 1.00 × Vs by construction. The point is the trend: slower flight needs a higher CL, and so a higher angle of attack. Sources: {v.weightLb.source}; {v.stallLandingKt.source}.</p>
    </div>
  );
}

function BankSection({ bank, setBank }) {
  const n = loadFactorFromBank(bank);
  return (
    <div style={grid}>
      <div><BankFigure bankDeg={bank} />
        <Slider id="pt-bank" label="Bank angle, coordinated level turn" value={bank} min={0} max={75} unit="°" onChange={setBank} /></div>
      <div><LoadFactorChart bankDeg={bank} />
        <Row><Readout label="Load factor n = 1/cos φ" value={f(n)} unit="g" sub={`the wing carries ${f(n)} × the weight`} /></Row></div>
    </div>
  );
}

function AccelSection({ bank, setBank, vs1 }) {
  const n = loadFactorFromBank(bank);
  const r = stallSpeedRatio(n);
  return (
    <div style={grid}>
      <div><StallRatioChart bankDeg={bank} />
        <Slider id="pt-bank2" label="Bank angle, coordinated level turn" value={bank} min={0} max={75} unit="°" onChange={setBank} /></div>
      <div>
        <Row>
          <Readout label="Load factor" value={f(n)} unit="g" />
          <Readout label="Stall speed" value={f(r)} unit="× Vs1" sub={`+${f(100 * (r - 1), 0)} %`} tone={SC.warning} />
          {vs1 && <Readout label="With your Vs1" value={f(acceleratedStallSpeed(vs1, n), 0)} unit="KCAS" sub={`${vs1} knots × √${f(n)}`} tone={SC.warning} />}
        </Row>
        <p style={{ fontSize: T.label, color: SC.muted, lineHeight: 1.5 }}>Worked example: an airplane with a 45-kt level-flight stall speed, at 3 g, stalls at 45 × √3 = {f(acceleratedStallSpeed(45, 3), 0)} kt.</p>
        <SourceNote id="PHAK-5-35-a" />
      </div>
    </div>
  );
}

function VnSection({ tc, vs1, onPoint }) {
  const nLimit = tc.available ? tc.values.limitLoadFactor?.value ?? null : null;
  const [v, setV] = useState(1.6), [n, setN] = useState(2.0);
  const region = nLimit ? vnRegion(v, n, nLimit) : null;
  const va = manoeuvringSpeedRatio(nLimit);
  const words = { normal: ["Inside the envelope", SC.nominal], stall: ["Above the stall boundary: the wing stalls first", SC.advisory],
                  structural: ["Above the limit load: structural damage possible", SC.warning] };
  const move = (set) => (x) => { set(x); onPoint(); };
  return (
    <div style={grid}>
      <div style={{ gridColumn: "1 / -1" }}>
        {nLimit ? <VnDiagram nLimit={nLimit} vs1Kt={vs1} point={{ v, n, region }} />
          : <p style={{ ...para(), color: SC.muted }}>{tc.available ? tc.limitNote : tc.reason} The stall boundary is still n = (V/Vs)².</p>}
      </div>
      {nLimit && (<div>
        <Slider id="pt-vn-v" label="Airspeed" value={v} min={0.5} max={3} step={0.05} unit={vs1 ? ` × Vs1 = ${f(v * vs1, 0)} kt` : " × Vs1"} onChange={move(setV)} />
        <Slider id="pt-vn-n" label="Load factor" value={n} min={0} max={Math.ceil(nLimit + 1)} step={0.1} unit=" g" onChange={move(setN)} />
      </div>)}
      {nLimit && (<div>
        <Row><Readout label="This point" value={words[region][0]} unit="" tone={words[region][1]} text /></Row>
        <Row><Readout label="Limit load factor" value={f(nLimit, 1)} unit="g" sub={`${tc.values.limitLoadFactor.category} category (Aircraft Sizer)`} />
          <Readout label="VA = Vs1 √n_limit" value={vs1 ? f(va * vs1, 0) : f(va)} unit={vs1 ? "KCAS" : "× Vs1"} /></Row>
        <p style={{ fontSize: T.micro, color: SC.subtle }}>The Aircraft Sizer supplies only the limit load factor. VA here is the design manoeuvring speed at the weight your Vs1 belongs to; use your POH's published value in the airplane.</p>
        <SourceNote id="PHAK-5-37-b" /><SourceNote id="PHAK-5-37-a" />
      </div>)}
    </div>
  );
}

function ScenarioSection({ vs1, onReveal }) {
  const [pick, setPick] = useState({}), [shown, setShown] = useState(false);
  const n = loadFactorFromBank(SCENARIO.bankDeg), r = stallSpeedRatio(n);
  return (
    <div>
      {SCENARIO.predictions.map((p) => (
        <fieldset key={p.id} style={{ border: `1px solid ${SC.border}`, borderRadius: 3, margin: `${S.sm}px 0`, padding: S.sm }}>
          <legend style={{ fontSize: T.label, color: SC.text }}>{p.prompt}</legend>
          {(p.options ?? p.optionBanks.map((b) => `${f(loadFactorFromBank(b))} g`)).map((o, i) => (
            <label key={o} style={{ display: "block", fontSize: T.label, color: shown ? (i === p.answer ? SC.nominal : pick[p.id] === i ? SC.warning : SC.muted) : SC.muted, padding: "2px 0" }}>
              <input type="radio" name={`pt-sc-${p.id}`} checked={pick[p.id] === i} disabled={shown} onChange={() => setPick({ ...pick, [p.id]: i })} /> {o}
            </label>
          ))}
        </fieldset>
      ))}
      {!shown ? (
        <button type="button" disabled={SCENARIO.predictions.some((p) => pick[p.id] === undefined)} onClick={() => { setShown(true); onReveal(); }}
          style={btn(true)}>Reveal</button>
      ) : (
        <Row>
          <Readout label={`Load factor at ${SCENARIO.bankDeg}°`} value={f(n)} unit="g" />
          <Readout label="Stall speed" value={f(r)} unit="× Vs1" sub={vs1 ? `${f(vs1 * r, 0)} knots with your ${vs1}` : `+${f(100 * (r - 1), 0)} %`} tone={SC.warning} />
          <Readout label="Main risk" value="Accelerated stall" unit="" text sub="pulling harder raises the AOA toward the critical angle" tone={SC.warning} />
        </Row>
      )}
    </div>
  );
}

export const btn = (primary) => ({ padding: "6px 14px", fontSize: T.label, borderRadius: 3, cursor: "pointer",
  background: primary ? SC.caution : "transparent", color: primary ? SC.bg : SC.text, border: `1px solid ${primary ? SC.caution : SC.border}`, fontWeight: 600 });

export default function Lesson({ tc, index, setIndex, onSectionDone, onLab, done }) {
  const [bank, setBankRaw] = useState(30);
  const [vs1Text, setVs1Text] = useState("");
  const [lab, setLab] = useState({ bank60: false, vnMoved: false });
  const vs1 = parseVs1(vs1Text);
  const progressLab = (next) => { setLab(next); if (next.bank60 && next.vnMoved) onLab(); };
  const setBank = (b) => { setBankRaw(Math.min(b, MAX_BANK_DEG)); if (b >= 60 && !lab.bank60) progressLab({ ...lab, bank60: true }); };
  const onPoint = () => { if (!lab.vnMoved) progressLab({ ...lab, vnMoved: true }); };
  const s = SECTIONS[index];
  const body = {
    aoa: <AoaSection />, lift: <LiftSection tc={tc} />, "load-factor": <BankSection bank={bank} setBank={setBank} />,
    "accelerated-stall": <><Vs1Input text={vs1Text} setText={setVs1Text} /><AccelSection bank={bank} setBank={setBank} vs1={vs1} /></>,
    vn: <><Vs1Input text={vs1Text} setText={setVs1Text} /><VnSection tc={tc} vs1={vs1} onPoint={onPoint} /></>,
    scenario: <ScenarioSection vs1={vs1} onReveal={() => onSectionDone("scenario")} />,
  }[s.id];
  return (
    <Card title={s.title}>
      {s.body.map((t, i) => <p key={i} style={para()}>{t}</p>)}
      <p style={{ ...para(), fontWeight: 600, color: SC.primary, borderLeft: `3px solid ${SC.caution}`, paddingLeft: S.sm }}>{s.keyIdea}</p>
      {body}
      {s.id === "accelerated-stall" || s.id === "vn" ? (
        <p style={{ fontSize: T.micro, color: lab.bank60 && lab.vnMoved ? SC.nominal : SC.subtle }}>
          Lab: {lab.bank60 ? "✓" : "○"} take the bank to 60° or more · {lab.vnMoved ? "✓" : "○"} move a point on the V-n diagram</p>) : null}
      <details style={{ marginTop: S.md }}><summary style={{ cursor: "pointer", fontSize: T.label, color: SC.muted }}>Sources for this section</summary>
        <CitationList refs={s.refs} /></details>
      <div style={{ display: "flex", gap: S.sm, marginTop: S.md, flexWrap: "wrap" }}>
        <button type="button" style={btn(false)} disabled={index === 0} onClick={() => setIndex(index - 1)}>← Back</button>
        <button type="button" style={btn(true)} onClick={() => { onSectionDone(s.id); setIndex(index + 1); }}>
          {index === SECTIONS.length - 1 ? "Mark read · go to the knowledge check →" : "Mark read · next →"}</button>
        {done && <span style={{ fontSize: T.label, color: SC.nominal, alignSelf: "center" }}>✓ read</span>}
      </div>
    </Card>
  );
}
