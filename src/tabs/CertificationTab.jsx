import { SC } from "../lib/theme.js";
import { GATE } from "../lib/regdb.js";
import { certificationView, STATUS } from "../lib/certification-view.js";

/* Tab 10 — Certification. The rows are built in lib/certification-view.js and
   come from the applicability gates, the engine's outputs and the engine's
   checks; this file only draws them. No score is computed: the rows are of
   four different kinds and a percentage of them means nothing. */

const MONO = "'IBM Plex Mono',monospace";

const tone = (s) =>
  s === STATUS.MET || s === STATUS.MET_POINT || s === "met" || s === "met (advisory)" ? SC.green
  : s === STATUS.NOT_MET || s === STATUS.NOT_MET_POINT || s === "not met" ? SC.red
  : s === STATUS.NOT_CONVERGED || s === "not met (advisory)" || s === "not modelled" || s === "cannot be judged" ? SC.amber
  : SC.muted;

const gateTone = (s) => (s === GATE.OUT ? SC.red : s === GATE.UNKNOWN ? SC.amber : SC.green);
const gateWord = (s) => (s === GATE.OUT ? "out of scope" : s === GATE.UNKNOWN ? "not decidable" : "in scope");

const Badge = ({ text, color }) => (
  <span style={{ fontSize: 9, fontWeight: 700, fontFamily: MONO, color, border: `1px solid ${color}55`, background: `${color}14`, borderRadius: 4, padding: "2px 7px", whiteSpace: "nowrap" }}>{text}</span>
);

const Row = ({ para, title, says, value, note, status, color }) => (
  <div className="cert-row" style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", justifyContent: "space-between", padding: "9px 0", borderTop: `1px solid ${SC.border}` }}>
    <div style={{ flex: "1 1 380px", minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: SC.text, fontFamily: MONO }}>
        {para && <span style={{ color: SC.muted, marginRight: 8 }}>{para}</span>}{title}
      </div>
      {says && <div style={{ fontSize: 10, color: SC.text, fontFamily: MONO, lineHeight: 1.6, marginTop: 3 }}>{says}</div>}
      {note && <div style={{ fontSize: 10, color: SC.muted, fontFamily: MONO, lineHeight: 1.6, marginTop: 3 }}>{note}</div>}
    </div>
    <div style={{ flex: "0 1 300px", minWidth: 0, textAlign: "right" }}>
      <Badge text={status} color={color} />
      <div style={{ fontSize: 10, color: SC.text, fontFamily: MONO, marginTop: 5, lineHeight: 1.5, overflowWrap: "anywhere" }}>{value}</div>
    </div>
  </div>
);

const Card = ({ title, sub, children, accent }) => (
  <div style={{ background: SC.panel, border: `1px solid ${SC.border}`, borderTop: `2px solid ${accent ?? SC.border}`, borderRadius: 8, padding: "14px 16px" }}>
    <div style={{ fontSize: 13, fontWeight: 800, color: SC.text, fontFamily: MONO }}>{title}</div>
    {sub && <div style={{ fontSize: 10, color: SC.muted, fontFamily: MONO, margin: "3px 0 8px", lineHeight: 1.6 }}>{sub}</div>}
    {children}
  </div>
);

const Scope = ({ gates, applies, name }) => {
  const open = gates.filter((g) => g.state === GATE.UNKNOWN).length;
  const verdict = !applies ? `${name} does not govern this design: its paragraphs have no verdict to give.`
    : open ? `Nothing puts this design outside ${name}; ${open === 1 ? "one gate is" : `${open} gates are`} not decided.`
    : `This design is inside ${name} on the gates shown.`;
  return (
    <div style={{ background: SC.bg, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "8px 12px", margin: "2px 0 8px" }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: !applies ? SC.red : open ? SC.amber : SC.green, fontFamily: MONO, marginBottom: 4 }}>{verdict}</div>
      {gates.map((g) => (
        <div key={g.para + g.name} style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", justifyContent: "space-between", fontSize: 10, fontFamily: MONO, lineHeight: 1.7 }}>
          <span style={{ color: SC.muted }}>{g.para} <span style={{ color: SC.text }}>{g.name}</span></span>
          <span style={{ color: SC.text }}>{g.shown} <span style={{ color: gateTone(g.state), fontWeight: 700 }}>{gateWord(g.state)}</span></span>
        </div>
      ))}
    </div>
  );
};

export function CertificationTab(ctx) {
  const { SR, U, params } = ctx;
  const v = certificationView(params, SR, U);
  const rows = (list) => list.map((r, i) => <Row key={`${r.para}-${i}`} {...r} color={tone(r.status)} />);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Card title="Certification" accent={SC.blue}
        sub="What the two authorities' documents say, and what this tool can say about each. It is a conceptual-phase reading, not a finding of compliance, and it gives no score." />

      {!v.closed && (
        <div style={{ background: `${SC.red}0c`, border: `1px solid ${SC.red}44`, borderRadius: 8, padding: "10px 14px", fontSize: 11, color: SC.red, fontFamily: MONO }}>
          The sizing did not converge on these inputs. The numbers below are of the last iteration and no paragraph has a verdict.
        </div>
      )}

      <Card title="EASA SC-VTOL-02 Issue 2" sub="Special Condition for small-category VTOL-capable aircraft, 10 June 2024, with its means of compliance (MOC). What each gate rests on is on the Regulatory tracker." accent={SC.amber}>
        <Scope gates={v.easa.gates} applies={v.easa.applies} name="SC-VTOL-02" />
        {rows(v.easa.rows)}
      </Card>

      <Card title="FAA AC 21.17-4, appendix A" sub="Airworthiness criteria for powered-lift certificated as a special class under 14 CFR 21.17(b), 18 July 2025. Outside its gates the FAA sets the criteria for the project." accent={SC.blue}>
        <Scope gates={v.faa.gates} applies={v.faa.applies} name="appendix A" />
        {rows(v.faa.rows)}
      </Card>

      <Card title="Energy reserve: FAA operating rules" sub={v.operating.note}>
        {rows(v.operating.rows)}
      </Card>

      <Card title="This tool's own checks" sub="Design rules of this tool with the engine's verdicts. No paragraph of either document sets these numbers.">
        {v.own.map((c) => <Row key={c.label} title={c.label} value={c.value} note={c.note} status={c.verdict} color={tone(c.verdict)} />)}
      </Card>

      <div style={{ padding: "10px 14px", background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 6, fontSize: 10, color: SC.muted, fontFamily: MONO, lineHeight: 1.7 }}>
        <strong style={{ color: SC.text }}>Not computed here at all:</strong> {v.notCovered.join("; ")}. The list is not complete:
        both documents contain more requirements than this page shows.
      </div>
    </div>
  );
}
