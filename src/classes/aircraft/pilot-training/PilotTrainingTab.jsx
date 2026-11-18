/* =====================================================================
   PILOT TRAINING TAB — Aircraft Sizer · Learn
   =====================================================================
   The shell: disclaimer, the module list, section navigation, progress
   and the sources view. It hands the lesson the TRAINING CONTEXT, never the sizing result
   (training-context.js decides what a lesson may read). Shown in the tab
   bar only for the light trainer; for any other type it explains why and
   offers to switch, so a deep link or the render gate never meets a blank.
   The flight sheet (flight-sheet/) is a practice view beside the modules:
   it keeps no progress, and its 3D scene loads only when it is opened.
   ===================================================================== */
import { useEffect, useState } from "react";
import { SC } from "../../../lib/theme.js";
import { T, S, MONO } from "../../../ui/tokens.js";
import { Card } from "../../ui-kit.jsx";
import { getTrainingAircraftContext } from "./training-context.js";
import { loadProgress, saveProgress, resetProgress, moduleProgress, markOpened, markSection, markLab, recordAttempt, isModuleComplete } from "./progress.js";
import { MODULES } from "./modules/index.js";
import { DISCLAIMER } from "./course.js";
import { btn } from "./lesson-kit.jsx";
import Assessment from "./Assessment.jsx";
import { CitationList, Disclaimer } from "./SourcesPanel.jsx";
import FlightSheet from "./flight-sheet/FlightSheet.jsx";

export const PILOT_TRAINING_TYPES = Object.freeze(["trainer"]);

export function SourcesView({ tc, module = MODULES[0] }) {
  const all = [...module.sections.flatMap((s) => s.refs), ...module.questions.flatMap((q) => q.refs)];
  const unique = [...new Map(all.map((r) => [`${r.unit}|${r.printed}`, r])).values()]
    .sort((a, b) => a.unit.localeCompare(b.unit) || String(a.printed).localeCompare(String(b.printed)));
  return (
    <Card title={`Sources and what module ${MODULES.indexOf(module) + 1} uses`}>
      <p style={{ fontSize: T.label, color: SC.muted, maxWidth: 780, lineHeight: 1.5 }}>The lessons explain material from two FAA handbooks in our own words and compute every number from the relations those handbooks state. Pages are the printed folios, with the page number in the FAA PDF in brackets.</p>
      <CitationList refs={unique} />
      <h4 style={{ fontSize: T.body, color: SC.text, margin: `${S.lg}px 0 ${S.xs}px` }}>Aircraft Sizer values used</h4>
      {tc.available ? (
        <table style={{ borderCollapse: "collapse", fontSize: T.label, width: "100%", maxWidth: 900 }}>
          <tbody>{Object.entries(tc.values).map(([k, v]) => (
            <tr key={k} style={{ borderTop: `1px solid ${SC.border}` }}>
              <td style={{ padding: "4px 6px", color: SC.text, verticalAlign: "top" }}>{v.meaning}</td>
              <td style={{ padding: "4px 6px", fontFamily: MONO, color: SC.primary, whiteSpace: "nowrap", verticalAlign: "top" }}>{v.value < 0.01 ? v.value.toExponential(4) : v.value.toFixed(v.value > 100 ? 0 : 2)} {v.unit}</td>
              <td style={{ padding: "4px 6px", color: SC.muted, verticalAlign: "top" }}>{v.source}<div style={{ color: SC.subtle, fontSize: T.micro }}>{v.audit}</div></td>
            </tr>))}</tbody>
        </table>
      ) : <p style={{ fontSize: T.label, color: SC.muted }}>{tc.reason}</p>}
      {tc.limitNote && <p style={{ fontSize: T.label, color: SC.caution }}>{tc.limitNote}</p>}
      <h4 style={{ fontSize: T.body, color: SC.text, margin: `${S.lg}px 0 ${S.xs}px` }}>Deliberately not used</h4>
      <ul style={{ fontSize: T.label, color: SC.muted, lineHeight: 1.6, paddingLeft: 18 }}>
        {tc.excluded.map((e) => <li key={e.name}><b style={{ color: SC.text }}>{e.name}.</b> {e.why}</li>)}
      </ul>
    </Card>
  );
}

export default function PilotTrainingTab({ type, mode, result, setType }) {
  const [progress, setProgress] = useState(loadProgress);
  const [view, setView] = useState("lesson");
  const [index, setIndex] = useState(0);
  const [moduleIdx, setModuleIdx] = useState(0);
  const tc = getTrainingAircraftContext({ type, mode, result });
  const mod = MODULES[moduleIdx];
  const { id: moduleId, sections, sectionIds, passFraction, Lesson } = mod;
  const mp = moduleProgress(progress, moduleId);
  const update = (fn) => setProgress((p) => {
    let next = fn(p);
    const m = moduleProgress(next, moduleId);
    if (isModuleComplete(m, sectionIds) && !m.complete) next = { ...next, modules: { ...next.modules, [moduleId]: { ...m, complete: true } } };
    saveProgress(next);
    return next;
  });
  useEffect(() => { if (PILOT_TRAINING_TYPES.includes(type)) update((p) => markOpened(p, moduleId)); }, [type, moduleId]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!PILOT_TRAINING_TYPES.includes(type)) {
    return (
      <Card title="Pilot training">
        <p style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>Pilot training is available for the light piston trainer only in this phase. Its lessons draw on the trainer's weight, wing and load limits.</p>
        {setType && <button type="button" style={btn(true)} onClick={() => setType("trainer")}>Switch to the trainer</button>}
      </Card>
    );
  }

  const sectionsDone = sectionIds.filter((s) => mp.sections[s]).length;
  const goSection = (i) => { setView("lesson"); setIndex(i); };
  const goModule = (i) => { setModuleIdx(i); setView("lesson"); setIndex(0); };
  const sheet = view === "sheet";
  const tabBtn = (on) => ({ ...btn(false), border: `1px solid ${on ? SC.caution : SC.border}`, background: on ? SC.inset : "transparent", fontWeight: on ? 600 : 400 });
  return (
    <div style={{ maxWidth: 1180 }}>
      <Disclaimer text={DISCLAIMER} />
      <nav aria-label="Modules" style={{ display: "flex", gap: S.sm, flexWrap: "wrap", marginBottom: S.md }}>
        {MODULES.map((m, i) => {
          const p = moduleProgress(progress, m.id), on = !sheet && i === moduleIdx;
          return (
            <button key={m.id} type="button" aria-current={on ? "page" : undefined} onClick={() => goModule(i)}
              style={{ ...btn(false), textAlign: "left", fontWeight: on ? 600 : 400, border: `1px solid ${on ? SC.caution : SC.border}`, background: on ? SC.inset : "transparent", maxWidth: 360 }}>
              <span style={{ display: "block", fontSize: T.micro, color: SC.subtle }}>Module {i + 1}{p.complete ? " · complete ✓" : p.opened ? ` · ${m.sectionIds.filter((s) => p.sections[s]).length}/${m.sectionIds.length}` : ""}</span>
              {m.title}
            </button>
          );
        })}
        <button type="button" aria-current={sheet ? "page" : undefined} onClick={() => setView("sheet")}
          style={{ ...btn(false), textAlign: "left", fontWeight: sheet ? 600 : 400, border: `1px solid ${sheet ? SC.caution : SC.border}`, background: sheet ? SC.inset : "transparent", maxWidth: 360 }}>
          <span style={{ display: "block", fontSize: T.micro, color: SC.subtle }}>Practice · 3D</span>
          Flight sheet: turns, load factor and the stall
        </button>
      </nav>
      {sheet && <FlightSheet tc={tc} />}
      {!sheet && <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: S.md, flexWrap: "wrap", marginBottom: S.sm }}>
        <div>
          <div style={{ fontSize: T.micro, color: SC.subtle, textTransform: "uppercase", letterSpacing: "0.06em" }}>Pilot training · Module {moduleIdx + 1} · light trainer</div>
          <h2 style={{ fontSize: T.lead, margin: "2px 0", color: SC.primary }}>{mod.title}</h2>
          <p style={{ fontSize: T.label, color: SC.muted, margin: 0, maxWidth: 760 }}>{mod.blurb}</p>
        </div>
        <div aria-label="Progress" style={{ fontSize: T.label, color: SC.muted, textAlign: "right" }}>
          <div style={{ fontFamily: MONO }}>{sectionsDone}/{sectionIds.length} sections · lab {mp.labDone ? "✓" : "○"} · check {mp.bestScore === null ? "—" : `${mp.bestScore} %`}{mp.passed ? " ✓" : ""}</div>
          <div style={{ color: mp.complete ? SC.nominal : SC.subtle }}>{mp.complete ? "Module complete" : `Complete: all sections, the lab, and ${Math.round(passFraction * 100)} % on the check`}</div>
          <button type="button" style={{ ...btn(false), padding: "2px 8px", marginTop: 4, fontWeight: 400 }}
            onClick={() => { setProgress(resetProgress()); setIndex(0); setView("lesson"); }}>Reset all progress (this browser)</button>
        </div>
      </div>
      <nav aria-label="Module sections" style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: S.md }}>
        {sections.map((s, i) => (
          <button key={s.id} type="button" aria-current={view === "lesson" && i === index ? "step" : undefined} style={tabBtn(view === "lesson" && i === index)} onClick={() => goSection(i)}>
            {mp.sections[s.id] ? "✓ " : ""}{s.title.split(" · ")[0]}. {s.title.split(" · ")[1]}</button>
        ))}
        <button type="button" style={tabBtn(view === "check")} onClick={() => setView("check")}>{mp.passed ? "✓ " : ""}Knowledge check</button>
        <button type="button" style={tabBtn(view === "sources")} onClick={() => setView("sources")}>Sources</button>
      </nav>
      {view === "lesson" && (
        <Lesson key={moduleId} tc={tc} index={index} done={!!mp.sections[sections[index].id]}
          setIndex={(i) => (i >= sections.length ? setView("check") : setIndex(i))}
          onSectionDone={(id) => update((p) => markSection(p, moduleId, id))}
          onLab={() => update((p) => markLab(p, moduleId))} />
      )}
      {view === "check" && <Assessment key={moduleId} questions={mod.questions} passFraction={passFraction} mp={mp}
        onSubmit={(score, total) => update((p) => recordAttempt(p, moduleId, score, total, passFraction))} />}
      {view === "sources" && <SourcesView tc={tc} module={mod} />}
      </>}
    </div>
  );
}
