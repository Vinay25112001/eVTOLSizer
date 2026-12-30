/* =====================================================================
   THE GUIDED SECTION POLAR (eVTOL Wing & Aero tab), CHG-090
   =====================================================================
   Pick a section, answer three questions, and the app computes the
   section's polar and offers it to the sizing. It replaces the round trip
   through an outside program: the paste box below still takes a polar made
   elsewhere.

   The physics is engine/section-flow (a port of mfoil), run in a worker so
   the page stays live; lib/section-polar.js turns the polar into the custom
   airfoil the sizing reads. This file adds no physics: it asks, runs, draws
   and reports. What it reports is what the solver returned, angle by angle:
   an angle with no converged solution is named and left out, never filled.
   ===================================================================== */
import { BASE_URL } from "../config/env.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip } from "../ui/chart.js";
import { numberAxis, niceSpan } from "../ui/axis-ticks.js";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { nacaPoints } from "../engine/section-flow/geometry.js";
import { parseAirfoilFile, measureSection } from "../lib/airfoil-file.js";
import { AIR_CHOICES, DEFAULT_AIR, DEFAULT_ANGLES, CLMAX_AGAINST_TR586, CDMIN_AGAINST_TR586, nacaDigits, anglesOf, flowOf, readPolar, untriedSentence, notMaximumSentence, sectionFromPolar, isComputedSection, edgeOf, edgeSentence, edgeSolvedSentence, baseSentence, baseSolvedSentence } from "../lib/section-polar.js";
import { UIUC_SET, searchSet, readSetFile, usedSentence } from "../lib/uiuc-set.js";
import { clearedRun, clearedSentence } from "./section-run.js";
import { SectionRansView, wingUnits } from "./SectionRansView.jsx";

const MONO = "'IBM Plex Mono',monospace";
const QUICK = ["0012", "2412", "4412", "4415", "23012", "23015"];
const pct = (v, d = 1) => `${(100 * v).toFixed(d)} %`;
const deg = (a) => `${+(+a).toFixed(2)}°`;
const reShort = (Re) => `${(Re / 1e6).toFixed(2)}×10⁶`;
const listAngles = (as) => as.map(deg).join(", ");
/* "12 % higher", "3 % lower" or "the same": a computed value beside a reference one */
const against = (v, ref) => (Math.abs(v / ref - 1) < 0.005 ? "the same" : `${(100 * Math.abs(v / ref - 1)).toFixed(0)} % ${v > ref ? "higher" : "lower"}`);

/* The section's outline, drawn to scale from its coordinates. */
function Outline({ x, z }) {
  const W = 230, H = 62, pad = 6;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < x.length; i++) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
  const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / Math.max(z1 - z0, 1e-9));
  const px = (v) => pad + (v - x0) * k, pz = (v) => H / 2 - (v - 0.5 * (z0 + z1)) * k;
  let d = "";
  for (let i = 0; i < x.length; i++) d += `${i ? "L" : "M"}${px(x[i]).toFixed(1)} ${pz(z[i]).toFixed(1)}`;
  return (
    <svg data-sf="outline" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Outline of the section" style={{ display: "block" }}>
      <line x1={px(x0)} y1={pz(0)} x2={px(x1)} y2={pz(0)} stroke={SC.border} strokeWidth={1} strokeDasharray="3 3" />
      <path d={`${d}Z`} fill={`${SC.blue}22`} stroke={SC.blue} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

const box = () => ({ background: SC.bg, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "10px 12px", minWidth: 0 });
const head = () => ({ fontSize: 10, color: SC.text, fontFamily: MONO, fontWeight: 700, marginBottom: 8 });
const note = () => ({ fontSize: 9.5, color: SC.muted, fontFamily: MONO, lineHeight: 1.6 });
const field = () => ({ background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 6, color: SC.text, fontSize: 11, padding: "6px 8px", fontFamily: MONO, minWidth: 0, boxSizing: "border-box" });
const lab = () => ({ fontSize: 9.5, color: SC.muted, fontFamily: MONO, display: "flex", flexDirection: "column", gap: 3, minWidth: 0 });
const key = (c, on = true) => ({ padding: "8px 14px", background: `${c}22`, border: `1px solid ${c}55`, borderRadius: 6, color: c, fontSize: 11, cursor: on ? "pointer" : "not-allowed", opacity: on ? 1 : 0.5, fontFamily: MONO, fontWeight: 700 });

/* What the polar gave, in words: how many angles have a solution, which were left out and why, the highest
   lift, the fit, and how far to trust the numbers. It keeps no state of its own, so the gate renders it with
   a polar it computed itself. */
export function SectionFlowReport({ got, made, twin, run }) {
  return (
    <div style={{ ...note(), fontSize: 10, marginTop: 8 }} data-sf="report">
      <div>
        {got.usable.length} of {run.state === "done" ? got.rows.length : run.total} angles have a converged solution{run.state === "done" ? "." : " so far."}
        {got.lost.length > 0 && <span data-sf="lost"> No converged solution at {listAngles(got.lost)}: {got.lost.length === 1 ? "it is" : "they are"} left out, and nothing is filled in across {got.lost.length === 1 ? "it" : "them"}.
          {got.untried.length > 0 && run.state === "done" && ` ${untriedSentence(got)}`}</span>}
        {got.sonic.length > 0 && <span data-sf="sonic"> Left out because the flow goes supersonic somewhere on the section, which the method does not cover: {listAngles(got.sonic)}.</span>}
      </div>
      {run.polar?.edge?.base && <div data-sf="base-solved">{baseSolvedSentence(run.polar.edge.base.points.length)}</div>}
      {run.polar?.edge?.opened && <div data-sf="edge-solved">{edgeSolvedSentence(run.polar.edge.gap)}</div>}
      {run.polar?.respaced && <div data-sf="respaced">The panel points were placed a second way on this outline: the solver's usual placement put them out of order along the curve.</div>}
      {run.state === "done" && got.top && (
        <div data-sf="clmax">
          Highest CL {got.top.cl.toFixed(3)} at {deg(got.top.alpha)}{run.asked.Ma > 0 && Number.isFinite(got.top.machMax) ? `, where the fastest flow on the section reaches Mach ${got.top.machMax.toFixed(2)}` : ""}.{" "}
          {got.peaked
            ? "CL is lower again at a higher angle, so this is the polar's maximum."
            : <strong style={{ color: SC.amber }}>{notMaximumSentence(got)}</strong>}
        </div>
      )}
      {made?.ok && (
        <div data-sf="fit">
          Least drag: CD {made.record.CDmin.toFixed(5)} at CL {made.record.CLd.toFixed(3)}, where CM is {made.record.CM.toFixed(3)} about the quarter-chord point.
          Fitted over the {made.record.points} angles up to the highest lift: k = {made.record.kPolar.toFixed(5)} in CD = CDmin + k·(CL − CLd)².
        </div>
      )}
      {made && !made.ok && <div style={{ color: SC.red }} data-sf="not-offered">Not offered to the sizing: {made.error}</div>}
      {run.state === "done" && got.top && (
        <div data-sf="tr586" style={{ marginTop: 4 }}>
          How far to trust these: for NACA 0012, 2412, 4415 and 23012 near Re 6×10⁶ at Ncrit 9, this method's highest CL is{" "}
          {Math.round(100 * (CLMAX_AGAINST_TR586.low - 1))} to {Math.round(100 * (CLMAX_AGAINST_TR586.high - 1))} % above, and its least drag{" "}
          {Math.round(100 * (1 - CDMIN_AGAINST_TR586.high))} to {Math.round(100 * (1 - CDMIN_AGAINST_TR586.low))} % below, the variable-density-tunnel values of NACA Report 586.
          {twin && <span data-sf="twin"> The library's own {twin.name} carries CLmax {(+twin.CLmax).toFixed(2)}{Number.isFinite(twin.CDmin) && made?.ok ? ` and, at the wing's Reynolds number, CDmin ${(+twin.CDmin).toFixed(4)}` : ""} ({twin.source}):
            the computed CLmax {got.top.cl.toFixed(3)} is {against(got.top.cl, twin.CLmax)}{Number.isFinite(twin.CDmin) && made?.ok ? `, the computed CDmin ${made.record.CDmin.toFixed(4)} ${against(made.record.CDmin, twin.CDmin)}` : ""}.</span>}
          {" "}No correction is applied to either. The highest lift belongs to the Reynolds and Mach numbers this polar was computed at; at the stall speed both are lower. The stall speed, the manoeuvre speed and the wing's load cases use the CLmax handed over, so type a value you trust more if you have one.
          The least drag enters only the choice between sections; the aircraft's drag is built up separately.
        </div>
      )}
    </div>
  );
}

/* Step 1 for a section of the UIUC set: the search, what it found, the credit the source asked for, and the
   file picked. It keeps no state of its own (the panel holds it), so the gate renders it with a list it made. */
export function UiucChooser({ list, query, onQuery, found, pick, onPick }) {
  return (
    <>
      <label style={lab()}>
        Search the set by name or description
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="e.g. naca 6412, e387, clark y" data-sf="uiuc-search" style={{ ...field(), width: "100%" }} />
      </label>
      <div style={{ ...note(), marginTop: 4 }} data-sf="uiuc-count">
        {list?.error ? <span style={{ color: SC.red }}>{list.error}</span>
          : !list ? "Loading the list of the set…"
          : !query.trim() ? `${list.rows.length.toLocaleString("en-US")} sections. Type part of a name or a description.`
          : found.total === 0 ? "No section in the set matches."
          : `${found.total.toLocaleString("en-US")} match${found.total === 1 ? "" : "es"}${found.total > found.matches.length ? `: the first ${found.matches.length} are shown, type more to narrow them` : ""}.`}
      </div>
      {found.matches.length > 0 && (
        <div data-sf="uiuc-list" style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 150, overflowY: "auto", marginTop: 4, border: `1px solid ${SC.border}`, borderRadius: 6, padding: 3 }}>
          {found.matches.map(([f, t]) => (
            <button type="button" key={f} data-sf="uiuc-item" data-file={f} onClick={() => onPick(f)} title={t}
              style={{ textAlign: "left", padding: "3px 6px", background: pick?.file === f ? `${SC.blue}22` : "transparent", border: "none", borderRadius: 4, color: SC.text, fontSize: 9.5, cursor: "pointer", fontFamily: MONO, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <b>{f.replace(/\.dat$/, "")}</b> <span style={{ color: SC.muted }}>{t}</span>
            </button>
          ))}
        </div>
      )}
      <div style={{ ...note(), marginTop: 6 }} data-sf="uiuc-credit">
        Coordinates: <a href={UIUC_SET.page} target="_blank" rel="noopener noreferrer" style={{ color: SC.blue }}>{UIUC_SET.name}</a>{" "}
        (<a href={UIUC_SET.campus} target="_blank" rel="noopener noreferrer" style={{ color: SC.blue }}>{UIUC_SET.site}</a>) — {UIUC_SET.permission}
      </div>
      {pick?.ok && (
        <div style={{ ...note(), marginTop: 6 }} data-sf="uiuc-picked">
          {pick.file}, {pick.name}: {pick.n} points, {pick.layout} layout{pick.scaled ? ", rescaled to a chord of 1 with the leading edge at 0" : ""}.
        </div>
      )}
    </>
  );
}

export function SectionFlowPanel({ SR, TTP, vCruise, customAFData, setCustomAFData, setCustomAFError }) {
  const wingRe = SR?.Re_ > 0 ? SR.Re_ : null, wingMa = SR?.Mach >= 0 ? SR.Mach : null;
  /* the same wing at the sizing's stall speed: same air, so Re and Mach scale with the speed */
  const slow = wingRe && vCruise > 0 && SR?.Vstall > 0 && SR.Vstall < vCruise ? SR.Vstall / vCruise : null;
  const stallRe = slow ? wingRe * slow : null, stallMa = slow ? wingMa * slow : null;
  const [kind, setKind] = useState("naca");
  const [digits, setDigits] = useState(() => { const m = /^NACA\s+(\d{4,5})$/i.exec(SR?.selAF?.name ?? ""); return m && nacaDigits(m[1]).ok ? m[1] : "2412"; });
  const [file, setFile] = useState(null);
  /* the UIUC set: its list is loaded when the set is first chosen, a file when it is picked */
  const [setList, setSetList] = useState(null);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState(null);
  const pickSeq = useRef(0);
  useEffect(() => {
    if (kind !== "uiuc" || setList) return;
    import("../data/uiuc-index.js").then((m) => setSetList({ rows: m.UIUC_INDEX }), (e) => setSetList({ error: `The list of the set could not be loaded: ${e.message}` }));
  }, [kind, setList]);
  const found = useMemo(() => (setList?.rows ? searchSet(setList.rows, query) : { matches: [], total: 0 }), [setList, query]);
  const pickFile = (name) => {
    if (name !== pick?.file) newSection();
    const seq = ++pickSeq.current;
    setPick({ ok: false, loading: true, file: name, error: `Fetching ${name}…` });
    readSetFile(name, BASE_URL).then((p) => { if (seq === pickSeq.current) setPick(p); });
  };
  const [ReText, setReText] = useState(() => (wingRe ? String(Math.round(wingRe)) : ""));
  const [MaText, setMaText] = useState(() => (wingMa != null ? String(+wingMa.toFixed(3)) : "0"));
  const [air, setAir] = useState(DEFAULT_AIR);
  const [ncritText, setNcritText] = useState("9");
  const [a0, setA0] = useState(String(DEFAULT_ANGLES.from)), [a1, setA1] = useState(String(DEFAULT_ANGLES.to)), [da, setDa] = useState(String(DEFAULT_ANGLES.step));
  const [run, setRun] = useState({ state: "idle" });
  const [clmaxText, setClmaxText] = useState("");
  const worker = useRef(null);
  const stopWorker = () => { worker.current?.terminate(); worker.current = null; };
  useEffect(() => stopWorker, []);
  /* CHG-096: choosing another section clears the last run's result and stops a run still going (section-run.js) */
  const newSection = () => { stopWorker(); setRun(clearedRun); setClmaxText(""); };

  /* 1. the section */
  const section = useMemo(() => {
    if (kind === "naca") {
      const d = nacaDigits(digits);
      if (!d.ok) return { ok: false, error: d.error };
      const g = nacaPoints(d.digits);
      return { ok: true, kind, label: d.label, job: { naca: d.digits }, x: g.x, z: g.z, measured: measureSection(g.x, g.z), edge: edgeOf(g.x, g.z) };
    }
    /* a file uploaded, or one picked from the UIUC set: read the same way, solved the same way */
    const f = kind === "uiuc" ? pick : file;
    if (!f) return { ok: false, error: kind === "uiuc" ? "Choose a section from the UIUC set." : "Choose a coordinate file." };
    if (!f.ok) return { ok: false, error: f.error, waiting: !!f.loading };
    const edge = edgeOf(f.x, f.z);
    if (edge.error) return { ok: false, error: edge.error };
    return { ok: true, kind, label: f.name, job: { x: f.x, z: f.z, name: f.name }, x: f.x, z: f.z, measured: measureSection(f.x, f.z), edge, file: f, ...(kind === "uiuc" ? { setFile: f.file } : {}) };
  }, [kind, digits, file, pick]);
  const readFile = (f) => {
    if (!f) return;
    newSection();
    const r = new FileReader();
    r.onload = () => setFile(parseAirfoilFile(String(r.result ?? "")));
    r.onerror = () => setFile({ ok: false, error: "The file could not be read." });
    r.readAsText(f);
  };

  /* 2, 3. the questions */
  const ncrit = air === "typed" ? ncritText : AIR_CHOICES.find((c) => c.id === air).ncrit;
  const flow = flowOf(ReText, MaText, ncrit), angles = anglesOf(a0, a1, da);
  const problem = !section.ok ? section.error : !flow.ok ? flow.error : !angles.ok ? angles.error : "";
  const running = run.state === "running";
  /* the RANS view's identity: the section itself, not the object that carries it */
  const ransKey = section.ok ? `${section.kind}|${section.label}|${section.x.length}|${section.x[1]}|${section.z[1]}` : "none";

  const compute = () => {
    if (problem || running) return;
    stopWorker();
    const asked = { label: section.label, kind: section.kind, measured: section.measured, Re: flow.Re, Ma: flow.Ma, ncrit: flow.ncrit, ...(section.setFile ? { file: section.setFile } : {}) };
    let w;
    try { w = new Worker(new URL("./section-flow-worker.js", import.meta.url), { type: "module" }); }
    catch (e) { setRun({ state: "failed", message: `The computation could not start: ${e.message}` }); return; }
    worker.current = w;
    setClmaxText("");
    setRun({ state: "running", asked, rows: [], done: 0, total: angles.alphas.length });
    w.onmessage = (e) => {
      if (worker.current !== w) return;                                          /* from a run stopped or cleared */
      const m = e.data;
      if (m.type === "point") setRun((r) => (r.state === "running" ? { ...r, rows: [...r.rows.filter((q) => q.alpha !== m.row.alpha), m.row], done: m.done, total: m.total, again: !!m.again } : r));
      else if (m.type === "done") { stopWorker(); setRun({ state: "done", asked, polar: m.polar, rows: m.polar.rows }); }
      else { stopWorker(); setRun({ state: "failed", message: m.message }); }
    };
    w.onerror = (e) => { if (worker.current !== w) return; stopWorker(); setRun({ state: "failed", message: e.message || "The computation stopped with an error." }); };
    w.postMessage({ job: { ...section.job, Re: flow.Re, Ma: flow.Ma, ncrit: flow.ncrit, alphas: angles.alphas } });
  };
  const stop = () => { stopWorker(); setRun((r) => (r.state === "running" ? { state: "stopped", asked: r.asked, rows: r.rows, done: r.done, total: r.total } : r)); };

  /* what came back */
  const got = run.rows?.length ? readPolar({ rows: run.rows }) : null;
  const fromRun = (CLmaxUse) => sectionFromPolar({ polar: run.polar, measured: run.asked.measured, label: run.asked.label, kind: run.asked.kind, file: run.asked.file, CLmaxUse });
  const made = run.state === "done" ? fromRun("") : null;                               /* the polar as computed */
  const offer = made?.ok ? (clmaxText.trim() ? fromRun(clmaxText) : made) : null;      /* with the CLmax typed in its place, if any */
  /* the library's own entry for the same section, when it has one: its CLmax is a measured value */
  const twinOf = (label) => (SR?.afScored ?? []).find((a) => a.category !== "Custom" && a.name === label) ?? null;
  const twin = run.asked ? twinOf(run.asked.label) : null;
  const inUse = isComputedSection(customAFData) ? customAFData : null;
  const chosen = inUse && SR?.selAF?.category === "Custom";
  const fitLine = useMemo(() => {
    if (!made?.ok || !got?.fitted.length) return [];
    const { CLd, CDmin, kPolar } = made.record, lo = Math.min(...got.fitted.map((r) => r.cl)), hi = Math.max(...got.fitted.map((r) => r.cl));
    return Array.from({ length: 41 }, (_, i) => { const cl = lo + (hi - lo) * i / 40; return { cl, cd: CDmin + kPolar * (cl - CLd) ** 2 }; });
  }, [made, got]);
  const tk = { fontSize: 11, fill: SC.muted };
  const pts = got?.usable ?? [];
  /* Number axes on round ticks (ui/axis-ticks.js). A sweep that lost angles has uneven steps in alpha, and an
     axis of categories would give every row the same width whatever its angle. */
  const span = (v) => numberAxis(...(v.some(Number.isFinite) ? niceSpan(v) : [0, 1]));
  const alphaAxis = span(pts.map((r) => r.alpha)), clAxis = span(pts.map((r) => r.cl)), cmAxis = span(pts.map((r) => r.cm));
  const cdAxis = span([0, ...pts.map((r) => r.cd), ...fitLine.map((r) => r.cd)]);
  const chart = (title, id, body, foot) => (
    <div style={{ ...box(), padding: "8px 10px" }} data-sf={id}>
      <div style={{ ...head(), marginBottom: 2 }}>{title}</div>
      <ResponsiveContainer width="100%" height={185}>{body}</ResponsiveContainer>
      {foot}
    </div>
  );

  return (
    <Panel title="Airfoil Section — Compute its Polar Here">
      <div data-section-flow="panel">
        <div style={{ ...note(), fontSize: 10, marginBottom: 10 }}>
          Pick a section and answer the questions. The app computes the section's lift, drag and pitching moment over the angles you ask for
          (a panel method coupled to an integral boundary layer), draws them, and offers the section to the airfoil selection. Nothing is sent anywhere:
          the computation runs in this browser.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr 0.8fr", gap: 12, alignItems: "stretch" }}>
          {/* ── 1. the section ── */}
          <div style={box()} data-sf="step-section">
            <div style={head()}>1 · Which section?</div>
            <div style={{ display: "flex", flexWrap: "wrap", columnGap: 14, rowGap: 4, marginBottom: 8 }}>
              {[["naca", "NACA digits"], ["file", "Coordinate file"], ["uiuc", "From the UIUC set"]].map(([id, t]) => (
                <label key={id} style={{ fontSize: 10, color: SC.text, fontFamily: MONO, display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="radio" name="sf-kind" checked={kind === id} onChange={() => { newSection(); setKind(id); }} />{t}
                </label>
              ))}
            </div>
            {kind === "naca" ? (
              <>
                <label style={lab()}>
                  NACA 4-digit, or 5-digit 210 to 250
                  <input type="text" inputMode="numeric" value={digits} onChange={(e) => { newSection(); setDigits(e.target.value); }} data-sf="digits" style={{ ...field(), width: 110 }} />
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
                  {QUICK.map((q) => (
                    <button type="button" key={q} onClick={() => { if (q !== digits) { newSection(); setDigits(q); } }}
                      style={{ padding: "3px 7px", background: digits === q ? `${SC.blue}22` : "transparent", border: `1px solid ${digits === q ? SC.blue : SC.border}`, borderRadius: 5, color: SC.text, fontSize: 9.5, cursor: "pointer", fontFamily: MONO }}>{q}</button>
                  ))}
                </div>
              </>
            ) : kind === "uiuc" ? (
              <>
                <UiucChooser list={setList} query={query} onQuery={setQuery} found={found} pick={pick} onPick={pickFile} />
              </>
            ) : (
              <>
                <label style={lab()}>
                  A .dat file of x and y pairs (Selig or Lednicer layout)
                  <input type="file" accept=".dat,.txt,text/plain" onChange={(e) => readFile(e.target.files?.[0])} data-sf="file" style={{ fontSize: 10, color: SC.text, fontFamily: MONO }} />
                </label>
                {file?.ok && (
                  <div style={{ ...note(), marginTop: 6 }}>
                    {file.name}: {file.n} points, {file.layout} layout{file.scaled ? ", rescaled to a chord of 1 with the leading edge at 0" : ""}.
                  </div>
                )}
              </>
            )}
            {section.ok ? (
              <div style={{ marginTop: 8 }}>
                <Outline x={section.x} z={section.z} />
                <div style={note()} data-sf="measured">
                  Measured from the coordinates: t/c {section.measured.tc.toFixed(3)} at {pct(section.measured.xtc, 0)} chord,
                  camber {pct(section.measured.camber)} at {pct(section.measured.xcamber, 0)} chord.
                </div>
                {section.edge.base && <div style={{ ...note(), marginTop: 4 }} data-sf="base">{baseSentence(section.edge)}</div>}
                {section.edge.opened && <div style={{ ...note(), marginTop: 4 }} data-sf="edge">{edgeSentence(section.edge)}</div>}
              </div>
            ) : (
              <div style={{ ...note(), color: section.waiting ? SC.muted : SC.red, marginTop: 8 }} data-sf="section-error">{section.error}</div>
            )}
          </div>

          {/* ── 2. the flow ── */}
          <div style={box()} data-sf="step-flow">
            <div style={head()}>2 · What flow does it meet?</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={lab()}>Reynolds number
                <input type="number" min="1" step="any" value={ReText} onChange={(e) => setReText(e.target.value)} data-sf="re" style={field()} />
              </label>
              <label style={lab()}>Mach number
                <input type="number" min="0" max="0.99" step="0.01" value={MaText} onChange={(e) => setMaText(e.target.value)} data-sf="mach" style={field()} />
              </label>
            </div>
            <div style={{ ...note(), marginTop: 4 }}>
              {wingRe ? <>Filled in from the sized wing at cruise: Re {reShort(wingRe)} on its mean chord, Mach {(+wingMa).toFixed(3)}.{" "}
                {(String(Math.round(wingRe)) !== ReText || String(+wingMa.toFixed(3)) !== MaText) && (
                  <><button type="button" onClick={() => { setReText(String(Math.round(wingRe))); setMaText(String(+wingMa.toFixed(3))); }}
                    style={{ background: "none", border: "none", padding: 0, color: SC.blue, fontSize: 9.5, fontFamily: MONO, cursor: "pointer", textDecoration: "underline" }}>Use the wing's values</button>.</>
                )}
                {stallRe && <span data-sf="stall-condition"> At the sizing's stall speed the same wing is at Re {reShort(stallRe)}, Mach {stallMa.toFixed(3)}:{" "}
                  <button type="button" data-sf="fill-stall" onClick={() => { setReText(String(Math.round(stallRe))); setMaText(String(+stallMa.toFixed(3))); }}
                    style={{ background: "none", border: "none", padding: 0, color: SC.blue, fontSize: 9.5, fontFamily: MONO, cursor: "pointer", textDecoration: "underline" }}>use the stall values</button> to see the highest lift there.</span>}
                </> : "No wing in this configuration: type the Reynolds and Mach numbers."}
            </div>
            <label style={{ ...lab(), marginTop: 8 }}>How clean is the air it meets?
              <select value={air} onChange={(e) => setAir(e.target.value)} data-sf="air" style={field()}>
                {AIR_CHOICES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label} (Ncrit {c.range[0] === c.range[1] ? c.range[0] : `${c.range[0]} to ${c.range[1]}`})</option>
                ))}
                <option value="typed">Type a value of Ncrit</option>
              </select>
            </label>
            {air === "typed" && (
              <label style={{ ...lab(), marginTop: 6 }}>Ncrit
                <input type="number" min="0.1" step="0.5" value={ncritText} onChange={(e) => setNcritText(e.target.value)} data-sf="ncrit" style={{ ...field(), width: 90 }} />
              </label>
            )}
            <div style={{ ...note(), marginTop: 4 }}>
              Ncrit {flow.ok ? +flow.ncrit : "—"} is used. It sets where the boundary layer turns turbulent: cleaner air, higher Ncrit, later transition.
              The choices are the typical values of the XFOIL user primer (the middle of each range); 9 is its standard. Surface roughness is not modelled.
            </div>
          </div>

          {/* ── 3. the angles ── */}
          <div style={box()} data-sf="step-angles">
            <div style={head()}>3 · Over which angles?</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
              <label style={lab()}>From (°)<input type="number" step="1" value={a0} onChange={(e) => setA0(e.target.value)} data-sf="a0" style={field()} /></label>
              <label style={lab()}>To (°)<input type="number" step="1" value={a1} onChange={(e) => setA1(e.target.value)} data-sf="a1" style={field()} /></label>
              <label style={lab()}>Step (°)<input type="number" min="0.1" step="0.5" value={da} onChange={(e) => setDa(e.target.value)} data-sf="da" style={field()} /></label>
            </div>
            <div style={{ ...note(), marginTop: 4 }}>
              {angles.ok ? `${angles.alphas.length} angles. ` : ""}The range should pass the stall so that the highest lift is found, and reach below the angle of least drag.
            </div>
          </div>
        </div>

        {/* ── run ── */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
          <button type="button" onClick={compute} disabled={!!problem || running} data-sf="compute" style={key(SC.teal, !problem && !running)}>Compute the polar</button>
          {running && <button type="button" onClick={stop} data-sf="stop" style={key(SC.red)}>Stop</button>}
          {running && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 180 }} data-sf="progress" role="status">
              <div style={{ flex: 1, height: 4, background: SC.border, borderRadius: 2, maxWidth: 260 }}>
                <div style={{ height: "100%", width: `${100 * run.done / Math.max(run.total, 1)}%`, background: SC.teal, borderRadius: 2 }} />
              </div>
              <span style={{ ...note(), color: SC.text }}>{run.done} of {run.total} angles{run.done >= run.total && run.rows.some((q) => !q.converged) ? "; trying once more the angles left without a solution" : ""}</span>
            </div>
          )}
          {problem && !running && <span style={{ ...note(), color: SC.red }} data-sf="problem">{problem}</span>}
          {run.state === "cleared" && <span style={note()} data-sf="cleared">{clearedSentence(run)}</span>}
          {run.state === "stopped" && <span style={note()} data-sf="stopped">Stopped after {run.done} of {run.total} angles. A stopped run is not offered to the sizing.</span>}
          {run.state === "failed" && <span style={{ ...note(), color: SC.red }} data-sf="failed">{run.message}</span>}
        </div>

        {/* ── what came back ── */}
        {got && (
          <div style={{ marginTop: 12 }} data-sf="results" data-sf-state={run.state}>
            <div style={{ ...note(), fontSize: 10, color: SC.text, marginBottom: 8 }}>
              {run.asked.label} at Re {reShort(run.asked.Re)}, Mach {(+run.asked.Ma).toFixed(3)}, Ncrit {+run.asked.ncrit}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
              {chart("Lift curve — section", "chart-cl",
                <LineChart data={pts} margin={{ top: 8, right: 18, left: -6, bottom: 16 }}>
                  <CartesianGrid {...chartGrid()} />
                  <XAxis dataKey="alpha" {...alphaAxis} tick={tk} label={{ value: "α (°)", position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <YAxis {...clAxis} tick={tk} label={{ value: "CL", angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <Tooltip {...TTP} {...chartTooltip()} formatter={(v) => [(+v).toFixed(4), "CL"]} labelFormatter={(a) => `α ${deg(a)}`} />
                  <Line isAnimationActive={false} type="linear" dataKey="cl" stroke={SC.green} strokeWidth={2} dot={{ r: 2, fill: SC.green, strokeWidth: 0 }} />
                </LineChart>)}
              {chart("Drag polar — section", "chart-cd",
                <LineChart margin={{ top: 8, right: 18, left: -6, bottom: 16 }}>
                  <CartesianGrid {...chartGrid()} />
                  <XAxis dataKey="cd" {...cdAxis} tick={tk} allowDuplicatedCategory={false} label={{ value: "CD", position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <YAxis dataKey="cl" {...clAxis} tick={tk} label={{ value: "CL", angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <Tooltip {...TTP} {...chartTooltip()} formatter={(v) => [(+v).toFixed(4), "CL"]} labelFormatter={(c) => `CD ${(+c).toFixed(5)}`} />
                  {fitLine.length > 0 && <Line isAnimationActive={false} data={fitLine} type="linear" dataKey="cl" stroke={SC.muted} strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} tooltipType="none" data-series="fit" />}
                  <Line isAnimationActive={false} data={pts} type="linear" dataKey="cl" stroke={SC.blue} strokeWidth={2} dot={{ r: 2, fill: SC.blue, strokeWidth: 0 }} data-series="computed" />
                </LineChart>,
                <div style={{ ...note(), display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <span><span aria-hidden="true" style={{ display: "inline-block", width: 16, borderTop: `2px solid ${SC.blue}`, verticalAlign: "middle", marginRight: 5 }} />computed</span>
                  {fitLine.length > 0 && <span><span aria-hidden="true" style={{ display: "inline-block", width: 16, borderTop: `2px dashed ${SC.muted}`, verticalAlign: "middle", marginRight: 5 }} />fitted parabola, up to the highest lift</span>}
                </div>)}
              {chart("Pitching moment — section", "chart-cm",
                <LineChart data={pts} margin={{ top: 8, right: 18, left: -6, bottom: 16 }}>
                  <CartesianGrid {...chartGrid()} />
                  <XAxis dataKey="alpha" {...alphaAxis} tick={tk} label={{ value: "α (°)", position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <YAxis {...cmAxis} tick={tk} label={{ value: "CM", angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
                  <Tooltip {...TTP} {...chartTooltip()} formatter={(v) => [(+v).toFixed(4), "CM"]} labelFormatter={(a) => `α ${deg(a)}`} />
                  <Line isAnimationActive={false} type="linear" dataKey="cm" stroke={SC.blue} strokeWidth={2} dot={{ r: 2, fill: SC.blue, strokeWidth: 0 }} />
                </LineChart>)}
            </div>

            <SectionFlowReport got={got} made={made} twin={twin} run={run} />

            {made?.ok && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10, flexWrap: "wrap" }}>
                <button type="button" data-sf="use" disabled={!offer.ok} onClick={() => { if (offer.ok) { setCustomAFData(offer.record); setCustomAFError(""); } }} style={key(SC.teal, offer.ok)}>Use this section in the sizing</button>
                <label style={{ ...lab(), flexDirection: "row", alignItems: "center", gap: 6 }}>CLmax to hand over
                  <input type="number" min="0.1" max="4.9" step="0.01" value={clmaxText} placeholder={made.record.computed.CLmaxComputed.toFixed(3)} onChange={(e) => setClmaxText(e.target.value)} data-sf="clmax-use" style={{ ...field(), width: 84 }} />
                </label>
                {!offer.ok && <span style={{ ...note(), color: SC.red }} data-sf="clmax-error">{offer.error}</span>}
                {offer.ok && <span style={note()} data-sf="offer">
                  It enters the airfoil selection with t/c {offer.record.tc.toFixed(3)} (measured), CLmax {offer.record.CLmax.toFixed(3)} ({offer.record.computed.CLmaxTyped ? "as typed" : offer.record.computed.peaked ? "as computed" : "the highest lift reached, not a maximum"}), CDmin {made.record.CDmin.toFixed(5)}, CLd {made.record.CLd.toFixed(3)} and CM {made.record.CM.toFixed(3)},
                  and is scored against the library sections with a +0.10 bonus. It can still lose.
                </span>}
              </div>
            )}
          </div>
        )}

        {/* ── 4. the flow round it by RANS (CHG-126): a new section mounts a new view, so its last run is cleared ── */}
        {section.ok && (
          <SectionRansView key={ransKey} section={section} Re={Number.isFinite(flow.Re) ? flow.Re : NaN} units={wingUnits(SR, vCruise)}
            polar={run.state === "done" && run.asked?.label === section.label ? { Re: run.asked.Re, Ma: run.asked.Ma, rows: run.rows } : null} TTP={TTP} />
        )}

        {/* ── the computed section the sizing holds now ── */}
        {inUse && (
          <div data-sf="in-use" style={{ marginTop: 10, padding: "8px 12px", background: `${SC.teal}11`, border: `1px solid ${SC.teal}33`, borderRadius: 6, fontSize: 10, color: SC.teal, fontFamily: MONO, lineHeight: 1.6 }}>
            ✓ {inUse.name} is in the airfoil selection (+0.10 bonus). {chosen ? "Chosen: it is the wing section." : `Not chosen: ${SR?.selAF?.name ?? "a library section"} scored higher.`}{" "}
            Computed at Re {reShort(inUse.computed.Re)}, Mach {(+inUse.computed.Ma).toFixed(3)}, Ncrit {+inUse.computed.ncrit}; t/c {inUse.tc.toFixed(3)} measured from its coordinates;
            CLmax {inUse.CLmax.toFixed(3)}{inUse.computed.CLmaxTyped ? ` as typed (computed ${(+inUse.computed.CLmaxComputed).toFixed(3)})` : inUse.computed.peaked ? " as computed" : " (the highest lift reached, not a maximum)"}.
            {inUse.computed.kind === "uiuc" && inUse.computed.file ? <span data-sf="uiuc-in-use"> {usedSentence(inUse.computed.file)}</span> : null}
            {inUse.computed.baseLeftOut ? <span data-sf="base-in-use"> {baseSolvedSentence(inUse.computed.baseLeftOut)}</span> : null}
            {inUse.computed.teOpenedTo ? <span data-sf="edge-in-use"> {edgeSolvedSentence(inUse.computed.teOpenedTo)}</span> : null}
            {(() => { const t = twinOf(inUse.computed.section); return t ? <span data-sf="twin-in-use"> The library's own {t.name} carries CLmax {(+t.CLmax).toFixed(2)}.</span> : null; })()}
            {wingRe && (
              <span data-sf="re-now"> The wing now flies at Re {reShort(wingRe)}, {Math.abs(wingRe / inUse.computed.Re - 1) < 0.005 ? "the same"
                : `${(100 * Math.abs(wingRe / inUse.computed.Re - 1)).toFixed(1)} % ${wingRe > inUse.computed.Re ? "higher" : "lower"}`}, and Mach {(+wingMa).toFixed(3)}. The polar is not recomputed when the wing changes: compute it again to match.</span>
            )}
            <div style={{ marginTop: 6 }}>
              <button type="button" data-sf="remove" onClick={() => { setCustomAFData(null); setCustomAFError(""); }}
                style={{ padding: "5px 10px", background: `${SC.red}11`, border: `1px solid ${SC.red}33`, borderRadius: 6, color: SC.red, fontSize: 10, cursor: "pointer", fontFamily: MONO }}>Remove it from the selection</button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
