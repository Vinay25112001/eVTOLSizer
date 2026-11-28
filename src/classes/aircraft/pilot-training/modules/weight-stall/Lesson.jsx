/* =====================================================================
   MODULE 2 LESSON — weight and the stall speed
   =====================================================================
   The same shape as module 1: one section at a time, read, interact,
   move on. The lab is done once the student has changed the weight on
   the stall-speed curve and on the V-n diagram. Aircraft values come
   only from the training context; every stall speed in knots is the
   LANDING-FLAP stall speed the Aircraft Sizer holds, scaled by weight.
   Flaps-up speeds appear only as multiples, or from a VS1 the student
   types in from their own POH.
   ===================================================================== */
import { useState } from "react";
import { SC } from "../../../../../lib/theme.js";
import { T, S } from "../../../../../ui/tokens.js";
import { SECTIONS, SCENARIO, PUBLISHED_ASSUMPTIONS } from "./module.js";
import { StallWeightChart, StallAreaChart, FuelBurnBar, VnTwoWeights } from "./figures.jsx";
import { f, grid, para, Slider, Readout, Row, btn, parseVs1, Vs1Input, LessonFrame } from "../../lesson-kit.jsx";
import { stallSpeedFromWing, stallSpeedAtWeight, manoeuvringSpeedRatio, loadFactorFromBank, AVGAS_LB_PER_GAL } from "../../physics.js";

const pctChange = (r) => `${r >= 1 ? "+" : "−"}${f(Math.abs(100 * (r - 1)), 1)} %`;
const lbs = (x) => Math.round(x).toLocaleString("en-US");
const Unavailable = ({ tc }) => <p style={{ ...para(), color: SC.muted }}>{tc.reason} The relations above still hold; the live example needs a converged trainer result.</p>;

function WeightLiftSection({ tc }) {
  if (!tc.available) return <Unavailable tc={tc} />;
  const v = tc.values;
  const vsCalc = stallSpeedFromWing({ weightLb: v.weightLb.value, rhoSlug: v.rhoSeaLevel.value, areaFt2: v.wingAreaFt2.value, clMax: v.clMaxLanding.value });
  return (
    <div>
      <p style={{ fontSize: T.label, color: SC.muted }}>The trainer you are sizing, sea level, <b>landing flaps</b>, put through Vs = √(2W / (ρ S CLmax)):</p>
      <Row>
        <Readout label="Weight W" value={lbs(v.weightLb.value)} unit="lb" convert />
        <Readout label="Wing area S" value={f(v.wingAreaFt2.value, 1)} unit="ft²" convert />
        <Readout label="CLmax, landing flaps" value={f(v.clMaxLanding.value)} unit="" />
        <Readout label="Vs computed here" value={f(vsCalc, 1)} unit="KCAS" sub={`Aircraft Sizer: ${f(v.stallLandingKt.value, 1)} knots`} />
      </Row>
      <p style={{ fontSize: T.micro, color: SC.subtle, maxWidth: 760 }}>The two agree because the Aircraft Sizer sizes the wing from this same relation. Sources: {v.weightLb.source}; {v.stallLandingKt.source}.</p>
    </div>
  );
}

function SqrtRuleSection({ tc, pct, setPct }) {
  if (!tc.available) return <Unavailable tc={tc} />;
  const v = tc.values, vsG = v.stallLandingKt.value;
  const w = v.weightLb.value * pct / 100, vs = stallSpeedAtWeight(vsG, 100, pct);
  return (
    <div style={grid}>
      <div><StallWeightChart pct={pct} vsGrossKt={vsG} />
        <Slider id="pt-w-pct" label="Weight, % of the design gross weight" value={pct} min={60} max={110} unit=" %" onChange={setPct} /></div>
      <div>
        <Row>
          <Readout label="Weight" value={lbs(w)} unit="lb" convert sub={`${pct} % of gross`} />
          <Readout label="Stall speed, landing flaps" value={f(vs, 1)} unit="KCAS" sub={`${pctChange(vs / vsG)} for ${pctChange(pct / 100)} weight`} tone={pct > 100 ? SC.warning : SC.primary} />
        </Row>
        {pct > 100 && <p style={{ fontSize: T.label, color: SC.warning, lineHeight: 1.5 }}>Above the design gross weight. An airplane loaded past its maximum weight is outside its operating limitations; this point is shown only to illustrate the trend.</p>}
        <p style={{ fontSize: T.micro, color: SC.subtle }}>The lower weights are illustrative: they are not checked against this design's empty weight or a legal loading.</p>
      </div>
    </div>
  );
}

function WingLoadingSection({ tc }) {
  const [areaPct, setAreaPct] = useState(100);
  if (!tc.available) return <Unavailable tc={tc} />;
  const v = tc.values, vs0 = v.stallLandingKt.value;
  const area = v.wingAreaFt2.value * areaPct / 100, ws = v.weightLb.value / area;
  return (
    <div style={grid}>
      <div><StallAreaChart areaPct={areaPct} vsDesignKt={vs0} />
        <Slider id="pt-area" label="Wing area, % of the sized wing (what-if)" value={areaPct} min={70} max={140} unit=" %" onChange={setAreaPct} /></div>
      <div>
        <Row>
          <Readout label="Wing area" value={f(area, 1)} unit="ft²" convert />
          <Readout label="Wing loading W/S" value={f(ws, 1)} unit="lbm/ft²" convert />
          <Readout label="Stall speed, landing flaps" value={f(stallSpeedAtWeight(vs0, areaPct, 100), 1)} unit="KCAS" sub={pctChange(Math.sqrt(100 / areaPct))} />
        </Row>
        <p style={{ fontSize: T.micro, color: SC.subtle }}>A what-if on one relation, not a new design: the Aircraft Sizer is not re-run, so the weight stays at the design value although a larger wing would itself weigh more.</p>
      </div>
    </div>
  );
}

function PublishedSection({ tc }) {
  const [gal, setGal] = useState(20);
  return (
    <div>
      <ul style={{ ...para(), paddingLeft: 22 }}>{PUBLISHED_ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}</ul>
      {!tc.available ? <Unavailable tc={tc} /> : (() => {
        const v = tc.values, vsG = v.stallLandingKt.value, burned = gal * AVGAS_LB_PER_GAL, w = v.weightLb.value - burned;
        const vs = stallSpeedAtWeight(vsG, v.weightLb.value, w);
        return (
          <div style={grid}>
            <div><FuelBurnBar grossLb={v.weightLb.value} burnedLb={burned} />
              <Slider id="pt-fuel" label="Fuel burned since takeoff, US gallons" value={gal} min={0} max={40} unit=" gal" onChange={setGal} /></div>
            <div>
              <Row>
                <Readout label="Fuel burned" value={lbs(burned)} unit="lb" convert sub={`${gal} gal at ${AVGAS_LB_PER_GAL} pounds per gallon`} />
                <Readout label="Weight now" value={lbs(w)} unit="lb" convert />
                <Readout label="Stall speed, landing flaps" value={f(vs, 1)} unit="KCAS" sub={`${f(vsG, 1)} knots at takeoff`} />
              </Row>
              <p style={{ fontSize: T.micro, color: SC.subtle }}>Takeoff at the Aircraft Sizer's design gross weight. The fuel burned is yours to choose; it is not the Aircraft Sizer's mission fuel, and a real flight lands with its reserve still aboard.</p>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function WeightVaSection({ tc, vs1, k, setK }) {
  const nLimit = tc.available ? tc.values.limitLoadFactor?.value ?? null : null;
  if (!nLimit) return <p style={{ ...para(), color: SC.muted }}>{tc.available ? tc.limitNote : tc.reason} VA still scales with √W.</p>;
  const vaG = manoeuvringSpeedRatio(nLimit), vaK = vaG * Math.sqrt(k / 100);
  const kts = (r) => (vs1 ? `${f(r * vs1, 0)}` : f(r));
  return (
    <div style={grid}>
      <div style={{ gridColumn: "1 / -1" }}><VnTwoWeights nLimit={nLimit} k={k / 100} vs1Kt={vs1} /></div>
      <div><Slider id="pt-va-w" label="Weight, % of the design gross weight" value={k} min={60} max={100} unit=" %" onChange={setK} /></div>
      <div>
        <Row>
          <Readout label="VA at gross weight" value={kts(vaG)} unit={vs1 ? "KCAS" : "× Vs1"} sub={`√${f(nLimit, 1)} × Vs`} />
          <Readout label={`VA at ${k} % weight`} value={kts(vaK)} unit={vs1 ? "KCAS" : "× Vs1"} sub={pctChange(vaK / vaG)} tone={k < 100 ? SC.nominal : SC.primary} />
        </Row>
        <p style={{ fontSize: T.micro, color: SC.subtle }}>The Aircraft Sizer supplies only the limit load factor ({tc.values.limitLoadFactor.category} category). These are stall-boundary values for teaching; in the airplane use the VA your POH gives for your weight.</p>
      </div>
    </div>
  );
}

function ScenarioSection({ vs1, onReveal }) {
  const [pick, setPick] = useState({}), [shown, setShown] = useState(false);
  const r = Math.sqrt(SCENARIO.weightFraction), turn = r * Math.sqrt(loadFactorFromBank(SCENARIO.bankDeg));
  return (
    <div>
      {SCENARIO.predictions.map((p) => (
        <fieldset key={p.id} style={{ border: `1px solid ${SC.border}`, borderRadius: 3, margin: `${S.sm}px 0`, padding: S.sm }}>
          <legend style={{ fontSize: T.label, color: SC.text }}>{p.prompt}</legend>
          {p.options.map((o, i) => (
            <label key={o} style={{ display: "block", fontSize: T.label, color: shown ? (i === p.answer ? SC.nominal : pick[p.id] === i ? SC.warning : SC.muted) : SC.muted, padding: "2px 0" }}>
              <input type="radio" name={`pt-sc2-${p.id}`} checked={pick[p.id] === i} disabled={shown} onChange={() => setPick({ ...pick, [p.id]: i })} /> {o}
            </label>
          ))}
        </fieldset>
      ))}
      {!shown ? (
        <button type="button" disabled={SCENARIO.predictions.some((p) => pick[p.id] === undefined)} onClick={() => { setShown(true); onReveal(); }}
          style={btn(true)}>Reveal</button>
      ) : (
        <Row>
          <Readout label={`Stall speed at ${f(100 * SCENARIO.weightFraction, 0)} % weight`} value={f(r, 3)} unit="× Vs1"
            sub={vs1 ? `${f(vs1 * r, 0)} knots with your ${vs1}` : pctChange(r)} tone={SC.nominal} />
          <Readout label="VA, share of its gross-weight value" value={f(100 * r, 1)} unit="%" sub={pctChange(r)} tone={SC.nominal} />
          <Readout label={`Stall in a ${SCENARIO.bankDeg}° turn`} value={f(turn, 3)} unit="× Vs1" sub={`${pctChange(turn)} on the gross-weight level stall`} tone={SC.warning} />
        </Row>
      )}
    </div>
  );
}

export default function Lesson({ tc, index, setIndex, onSectionDone, onLab, done }) {
  const [pct, setPctRaw] = useState(100);
  const [k, setKRaw] = useState(100);
  const [vs1Text, setVs1Text] = useState("");
  const [lab, setLab] = useState({ curve: false, vn: false });
  const vs1 = parseVs1(vs1Text);
  const progressLab = (next) => { setLab(next); if (next.curve && next.vn) onLab(); };
  const setPct = (x) => { setPctRaw(x); if (x !== 100 && !lab.curve) progressLab({ ...lab, curve: true }); };
  const setK = (x) => { setKRaw(x); if (x !== 100 && !lab.vn) progressLab({ ...lab, vn: true }); };
  const s = SECTIONS[index];
  const body = {
    "weight-lift": <WeightLiftSection tc={tc} />,
    "sqrt-rule": <SqrtRuleSection tc={tc} pct={pct} setPct={setPct} />,
    "wing-loading": <WingLoadingSection tc={tc} />,
    published: <PublishedSection tc={tc} />,
    "weight-and-va": <><Vs1Input text={vs1Text} setText={setVs1Text} label="Optional: your aircraft's published VS1 (flaps up, maximum weight) from ITS POH, kt"
      blank="Blank: speeds are shown as multiples of the stall speed at gross weight. The Aircraft Sizer has no flaps-up stall speed for this design." />
      <WeightVaSection tc={tc} vs1={vs1} k={k} setK={setK} /></>,
    scenario: <ScenarioSection vs1={vs1} onReveal={() => onSectionDone("scenario")} />,
  }[s.id];
  return (
    <LessonFrame section={s} index={index} count={SECTIONS.length} done={done} setIndex={setIndex} onSectionDone={onSectionDone}
      labLine={s.id === "sqrt-rule" || s.id === "weight-and-va" ? (
        <p style={{ fontSize: T.micro, color: lab.curve && lab.vn ? SC.nominal : SC.subtle }}>
          Lab: {lab.curve ? "✓" : "○"} change the weight on the stall-speed curve · {lab.vn ? "✓" : "○"} change the weight on the V-n diagram</p>) : null}>
      {body}
    </LessonFrame>
  );
}
