/* =====================================================================
   SOURCES PANEL, SOURCE NOTE, DISCLAIMER — shared lesson furniture
   ===================================================================== */
import { SC } from "../../../lib/theme.js";
import { T, S, MONO } from "../../../ui/tokens.js";
import { describeCitation } from "./sources.js";
import { erratumById } from "./errata.js";
import { Printed } from "../../ui-kit.jsx";

const pages = (c) => (Array.isArray(c.pdf) ? `PDF pp. ${c.pdf[0]}–${c.pdf[1]}` : `PDF p. ${c.pdf}`);

/* One line per citation: "PHAK · FAA-H-8083-25C · p. 5-25 (PDF p. 122)". */
export function CitationList({ refs, compact = false }) {
  const cites = refs.map(describeCitation).filter(Boolean);
  return (
    <ul style={{ margin: 0, paddingLeft: compact ? 16 : 18, fontSize: T.label, color: SC.muted, lineHeight: 1.6 }}>
      {cites.map((c, i) => (
        <li key={`${c.unitId}-${i}`}>
          <b style={{ color: SC.text }}>{c.document}</b> · {c.docId} · ch. {c.chapter.split(":")[0]} · p. {c.printed}
          <span style={{ color: SC.subtle, fontFamily: MONO, fontSize: T.micro }}> ({pages(c)} · {c.unitId})</span>
          {!compact && <div style={{ color: SC.subtle, fontSize: T.micro }}>{c.section}</div>}
        </li>
      ))}
    </ul>
  );
}

/* A discreet note where a lesson meets a handbook passage whose printed
   number does not follow from its own relation (see errata.js). */
export function SourceNote({ id }) {
  const e = erratumById(id);
  if (!e) return null;
  return (
    <details style={{ fontSize: T.label, color: SC.muted, margin: `${S.sm}px 0`, borderLeft: `2px solid ${SC.dim}`, paddingLeft: S.sm }}>
      <summary style={{ cursor: "pointer", color: SC.subtle }}>Source note</summary>
      {/* A handbook's relation, quoted with its own constants in knots and feet: as printed, the page's units in brackets. */}
      <p style={{ margin: `${S.xs}px 0 0`, lineHeight: 1.5 }}><Printed>{e.sourceNote}</Printed></p>
    </details>
  );
}

export function Disclaimer({ text }) {
  return (
    <div role="note" aria-label="Educational disclaimer"
      style={{ fontSize: T.label, color: SC.muted, background: SC.inset, border: `1px solid ${SC.border}`, borderLeft: `3px solid ${SC.caution}`,
               borderRadius: 3, padding: `${S.xs + 2}px ${S.md}px`, lineHeight: 1.5, marginBottom: S.md }}>
      {text}
    </div>
  );
}
