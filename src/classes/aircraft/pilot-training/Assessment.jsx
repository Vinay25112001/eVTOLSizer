/* =====================================================================
   KNOWLEDGE CHECK — shared by every module
   =====================================================================
   Multiple-choice and numeric questions from a module's module.js. A
   numeric answer is marked against the independently computed value
   within its stated tolerance; text that is not a finite number is
   marked "not a number", never coerced. Each submission is one attempt; the best score is kept.
   ===================================================================== */
import { useState } from "react";
import { SC } from "../../../lib/theme.js";
import { T, S, MONO } from "../../../ui/tokens.js";
import { Card } from "../../ui-kit.jsx";
import { CitationList } from "./SourcesPanel.jsx";
import { btn } from "./lesson-kit.jsx";

export function markAnswer(q, given) {
  if (q.kind === "choice") return { ok: given === q.answer, invalid: given === undefined };
  const t = String(given ?? "").trim().replace(",", ".");
  const v = Number(t);
  if (t === "" || !Number.isFinite(v)) return { ok: false, invalid: true };
  return { ok: Math.abs(v - q.answer) <= q.tolerance, invalid: false };
}

export function scoreAnswers(answers, questions) {
  return questions.reduce((s, q) => s + (markAnswer(q, answers[q.id]).ok ? 1 : 0), 0);
}

export default function Assessment({ questions: QUESTIONS, passFraction: PASS_FRACTION, onSubmit, mp }) {
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const set = (id, v) => setAnswers({ ...answers, [id]: v });
  const submit = () => { const score = scoreAnswers(answers, QUESTIONS); setResult(score); onSubmit(score, QUESTIONS.length); };
  return (
    <Card title="Knowledge check">
      <p style={{ fontSize: T.label, color: SC.muted, margin: `0 0 ${S.sm}px` }}>
        {QUESTIONS.length} questions · pass mark {Math.round(PASS_FRACTION * 100)} % · attempts so far {mp.attempts}{mp.bestScore !== null ? ` · best ${mp.bestScore} %` : ""}</p>
      {QUESTIONS.map((q, qi) => {
        const m = result !== null ? markAnswer(q, answers[q.id]) : null;
        return (
          <fieldset key={q.id} style={{ border: `1px solid ${m ? (m.ok ? SC.nominal : SC.warning) : SC.border}`, borderRadius: 3, margin: `${S.sm}px 0`, padding: S.sm }}>
            <legend style={{ fontSize: T.body, color: SC.text, padding: "0 4px" }}>{qi + 1}. {q.prompt}</legend>
            {q.kind === "choice" ? q.options.map((o, i) => (
              <label key={o} style={{ display: "block", fontSize: T.label, color: SC.muted, padding: "2px 0" }}>
                <input type="radio" name={`pt-q-${q.id}`} checked={answers[q.id] === i} disabled={result !== null} onChange={() => set(q.id, i)} /> {o}
              </label>
            )) : (
              <label style={{ fontSize: T.label, color: SC.muted }}>
                <input type="text" inputMode="decimal" value={answers[q.id] ?? ""} disabled={result !== null} onChange={(e) => set(q.id, e.target.value)}
                  aria-label={q.prompt} style={{ width: 90, fontFamily: MONO, background: SC.inset, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 3, padding: "2px 6px" }} /> {q.unit}
              </label>
            )}
            {m && (
              <div style={{ fontSize: T.label, marginTop: S.xs, color: m.ok ? SC.nominal : SC.warning }}>
                {m.ok ? "Correct. " : m.invalid && q.kind === "numeric" ? "Not a number. " : "Not quite. "}
                <span style={{ color: SC.muted }}>{q.explain}</span>
                <details><summary style={{ cursor: "pointer", color: SC.subtle, fontSize: T.micro }}>Sources</summary><CitationList refs={q.refs} compact /></details>
              </div>
            )}
          </fieldset>
        );
      })}
      {result === null ? <button type="button" style={btn(true)} onClick={submit}>Submit answers</button> : (
        <div style={{ display: "flex", gap: S.md, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ fontSize: T.value, color: result / QUESTIONS.length >= PASS_FRACTION ? SC.nominal : SC.warning }}>
            {result} / {QUESTIONS.length} ({Math.round(100 * result / QUESTIONS.length)} %){result / QUESTIONS.length >= PASS_FRACTION ? " · passed" : " · not yet"}</b>
          <button type="button" style={btn(false)} onClick={() => { setAnswers({}); setResult(null); }}>Try again</button>
        </div>
      )}
    </Card>
  );
}
