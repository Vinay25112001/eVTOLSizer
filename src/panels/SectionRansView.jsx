/* =====================================================================
   THE FLOW ROUND THE SECTION, BY RANS (eVTOL Wing & Aero tab), CHG-126
   =====================================================================
   The fourth step of the section panel: the section chosen in step 1, at
   the Reynolds number of step 2, at one angle of attack. The steady
   Reynolds-averaged Navier-Stokes equations with the Spalart-Allmaras
   model are solved on a C-grid round it (lib/section-rans.js: the grid of
   CHG-125, the solver of CHG-124), in a worker so the page stays live.
   Shown: lift and drag with their pressure and friction parts, the
   pressure coefficient and skin friction along both surfaces, and the
   flow near the section as speed or pressure, in the sized wing's units
   (m/s and Pa at its cruise speed and air). This file adds no physics: it
   asks, runs, draws and reports what the solver returned. A run that did
   not settle gives no coefficients.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip } from "../ui/chart.js";
import { numberAxis, niceSpan } from "../ui/axis-ticks.js";
import { SC } from "../lib/theme.js";
import { SECTION_RANS, checkRequest, inUnits } from "../lib/section-rans.js";
import { CGRID } from "../engine/rans/cgrid.js";
import { SPEED_RAMP, SIGNED_RAMP, SOLID_COLOUR, SPEED_TOP, SUCTION_TOP, rampInto, pressureLevel, rampCss } from "../engine/flow-lbm/picture.js";

const MONO = "'IBM Plex Mono',monospace";
const box = () => ({ background: SC.bg, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "10px 12px", minWidth: 0 });
const head = () => ({ fontSize: 10, color: SC.text, fontFamily: MONO, fontWeight: 700, marginBottom: 8 });
const note = () => ({ fontSize: 9.5, color: SC.muted, fontFamily: MONO, lineHeight: 1.6 });
const field = () => ({ background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 6, color: SC.text, fontSize: 11, padding: "6px 8px", fontFamily: MONO, minWidth: 0, boxSizing: "border-box" });
const key = (c, on = true) => ({ padding: "8px 14px", background: `${c}22`, border: `1px solid ${c}55`, borderRadius: 6, color: c, fontSize: 11, cursor: on ? "pointer" : "not-allowed", opacity: on ? 1 : 0.5, fontFamily: MONO, fontWeight: 700 });
const reShort = (Re) => `${(Re / 1e6).toFixed(2)}×10⁶`;
const deg = (a) => `${+(+a).toFixed(2)}°`;
const sig = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : "—");
const grouped = (v) => Math.round(v).toLocaleString("en-US");
const TOL = 1e-10;                                       /* solveSteady's mean-flow tolerance */
const CELLS = (2 * CGRID.nWake + CGRID.nSurf - 1) * (CGRID.NJ - 1);

/* the picture: the window lib/section-rans.js sends, drawn to scale */
const W = SECTION_RANS.window, PIC_W = 640, PIC_H = Math.round((PIC_W * (W.y1 - W.y0)) / (W.x1 - W.x0));
const toPx = (x, y) => [((x - W.x0) / (W.x1 - W.x0)) * PIC_W, ((W.y1 - y) / (W.y1 - W.y0)) * PIC_H];

/* the residual's fall, start to tolerance, on a log scale: 0 at the start, 1 at the tolerance */
export function settledShare(first, now) {
  if (!(first > TOL) || !(now > 0)) return 0;
  const t = (Math.log10(first) - Math.log10(now)) / (Math.log10(first) - Math.log10(TOL));
  return t > 0 ? (t < 1 ? t : 1) : 0;
}

/* the panel method's row at the same angle and Reynolds number, when the polar above has one */
export function polarRowAt(polar, alpha, Re) {
  if (!polar || polar.Re !== Re) return null;
  const row = (polar.rows ?? []).find((r) => r.converged === true && Math.abs(r.alpha - alpha) < 1e-9);
  return row ? { ...row, Ma: polar.Ma } : null;
}

/* A run's next state on a message from its worker; a run no longer running takes none. */
export function nextRun(r, m) {
  if (r.state !== "running") return r;
  if (m.type === "step") return { ...r, step: m.step, first: r.first ?? m.norms[0], now: m.norms[0] };
  if (m.type === "done") return { state: m.result.converged ? "done" : "unsettled", asked: r.asked, result: m.result };
  return { state: m.type === "refused" ? "refused" : "failed", asked: r.asked, message: m.message };
}

export function FlowPicture({ result, show, alpha }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !cv.getContext) return;
    const cx = cv.getContext("2d"), f = result.field, rgb = [0, 0, 0];
    cx.fillStyle = `rgb(${SPEED_RAMP[0].join(",")})`; cx.fillRect(0, 0, PIC_W, PIC_H);
    for (let c = 0; c < f.cp.length; c++) {
      if (show === "speed") rampInto(SPEED_RAMP, f.speed[c] / SPEED_TOP, rgb, 0);
      else rampInto(SIGNED_RAMP, pressureLevel(f.cp[c]), rgb, 0);
      cx.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`; cx.strokeStyle = cx.fillStyle; cx.lineWidth = 0.6;
      cx.beginPath();
      for (let k = 0; k < 4; k++) { const n = f.quads[4 * c + k], [X, Y] = toPx(f.xs[n], f.ys[n]); if (k === 0) cx.moveTo(X, Y); else cx.lineTo(X, Y); }
      cx.closePath(); cx.fill(); cx.stroke();
    }
    /* the section, from its wall faces: lower surface trailing edge to nose, upper nose to trailing edge */
    const body = [...result.lower.slice().reverse(), ...result.upper];
    cx.beginPath(); body.forEach((p, k) => { const [X, Y] = toPx(p.x, p.y); if (k === 0) cx.moveTo(X, Y); else cx.lineTo(X, Y); });
    cx.closePath(); cx.fillStyle = `rgb(${SOLID_COLOUR.join(",")})`; cx.fill(); cx.strokeStyle = "#9aa6b0"; cx.lineWidth = 1; cx.stroke();
    /* the free stream's direction */
    const a = (alpha * Math.PI) / 180, [X0, Y0] = toPx(W.x0 + 0.12, 0.45), L = 46, X1 = X0 + L * Math.cos(a), Y1 = Y0 - L * Math.sin(a);
    cx.strokeStyle = "rgba(255,214,90,.85)"; cx.fillStyle = cx.strokeStyle; cx.lineWidth = 1.6;
    cx.beginPath(); cx.moveTo(X0, Y0); cx.lineTo(X1, Y1); cx.stroke();
    cx.beginPath(); cx.moveTo(X1, Y1); cx.lineTo(X1 - 8 * Math.cos(a - 0.45), Y1 + 8 * Math.sin(a - 0.45)); cx.lineTo(X1 - 8 * Math.cos(a + 0.45), Y1 + 8 * Math.sin(a + 0.45)); cx.closePath(); cx.fill();
  }, [result, show, alpha]);
  return <canvas ref={ref} width={PIC_W} height={PIC_H} data-rans="picture" data-show={show} style={{ width: "100%", maxWidth: PIC_W, borderRadius: 4, display: "block" }} aria-label={`The flow round the section: ${show === "speed" ? "speed" : "pressure"}, as computed`} role="img" />;
}

/* What came back: shown only for a run that settled. */
export function RansResult({ result, asked, units, polar, TTP }) {
  const [show, setShow] = useState("speed");
  const c = result.coefficients, tk = { fontSize: 11, fill: SC.muted };
  const surf = (pts, k) => pts.map((p) => ({ x: p.x, v: k === "cf" ? 1000 * p.cf : p.cp }));
  const up = surf(result.upper, "cp"), lo = surf(result.lower, "cp"), upf = surf(result.upper, "cf"), lof = surf(result.lower, "cf");
  const span = (v) => numberAxis(...niceSpan(v));
  const xAxis = numberAxis(0, 1), cpAxis = span([...up, ...lo].map((p) => p.v)), cfAxis = span([0, ...upf, ...lof].map((p) => p.v));
  /* the wing's units only when the run was at the wing's own Reynolds number: else V, rho and the chord belong to another flow */
  const wing = units && Math.abs(asked.Re / units.Re - 1) < 0.005 ? units : null;
  const pa = (coef) => (wing ? ` (${grouped(wing.pressure(coef))} Pa)` : "");
  const chart = (title, id, body) => (
    <div style={{ ...box(), padding: "8px 10px" }} data-rans={id}>
      <div style={{ ...head(), marginBottom: 2 }}>{title}</div>
      <ResponsiveContainer width="100%" height={200}>{body}</ResponsiveContainer>
      <div style={{ ...note(), display: "flex", gap: 14 }}>
        <span><span aria-hidden="true" style={{ display: "inline-block", width: 16, borderTop: `2px solid ${SC.blue}`, verticalAlign: "middle", marginRight: 5 }} />upper surface</span>
        <span><span aria-hidden="true" style={{ display: "inline-block", width: 16, borderTop: `2px solid ${SC.orange}`, verticalAlign: "middle", marginRight: 5 }} />lower surface</span>
      </div>
    </div>
  );
  const lines = (a, b) => [
    <Line key="u" isAnimationActive={false} data={a} type="linear" dataKey="v" name="upper" stroke={SC.blue} strokeWidth={2} dot={false} />,
    <Line key="l" isAnimationActive={false} data={b} type="linear" dataKey="v" name="lower" stroke={SC.orange} strokeWidth={2} dot={false} />,
  ];
  const legend = show === "speed"
    ? ["at rest", wing ? `${sig(SPEED_TOP * wing.V, 0)} m/s (${SPEED_TOP} × the stream)` : `${SPEED_TOP} × the stream`]
    : [`suction, Cp −${SUCTION_TOP}${pa(-SUCTION_TOP)}`, `pressure, Cp +1${pa(1)}`];
  return (
    <div style={{ marginTop: 10 }} data-rans="result">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: 10 }}>
        {[["CL", c.CL, "lift"], ["CD", c.CD, "drag"], ["CD pressure", c.CDp, "the pressure's share"], ["CD friction", c.CDv, "the skin friction's share"]].map(([n, v, t]) => (
          <div key={n} style={{ ...box(), padding: "8px 10px" }} data-rans={`coef-${n.replace(" ", "-")}`}>
            <div style={note()}>{n} · {t}</div>
            <div style={{ fontSize: 16, color: SC.text, fontFamily: MONO, fontWeight: 700 }}>{sig(v, n === "CL" ? 4 : 5)}</div>
          </div>
        ))}
      </div>
      <div style={{ ...note(), marginBottom: 10 }} data-rans="said">
        {asked.label} at {deg(asked.alpha)}, Re {reShort(asked.Re)}: settled in {grouped(result.iterations)} steps on a {result.grid.NI} × {result.grid.NJ} grid ({grouped(result.grid.nCells)} cells
        {result.grid.gap > 0 ? `; the trailing edge, ${(100 * result.grid.gap).toFixed(2)} % of the chord thick, closed half way from each side` : ""}).
        {wing && <span data-rans="units"> This is the sized wing's cruise: {sig(wing.V, 1)} m/s in air of {sig(wing.rho, 3)} kg/m³ on its {sig(wing.chord, 3)} m mean chord, where the dynamic pressure q is {grouped(wing.q)} Pa. A pressure coefficient Cp is p − p∞ = Cp × q, a skin-friction coefficient cf a wall shear of cf × q; per metre of span the lift is {grouped(c.CL * wing.q * wing.chord)} N and the drag {sig(c.CD * wing.q * wing.chord, 1)} N.</span>}
        {units && !wing && <span data-rans="no-units"> Re {reShort(asked.Re)} is not the sized wing's cruise Re {reShort(units.Re)}, so the results stay as coefficients.</span>}
        {polar && <span data-rans="against-polar"> The panel method above at the same angle and Re, with transition{polar.Ma > 0 ? ` and Mach ${(+polar.Ma).toFixed(3)}` : ""}: CL {sig(polar.cl)}, CD {sig(polar.cd, 5)}.</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {chart("Pressure coefficient Cp along the chord (suction up)", "chart-cp",
          <LineChart margin={{ top: 8, right: 18, left: -6, bottom: 16 }}>
            <CartesianGrid {...chartGrid()} />
            <XAxis type="number" dataKey="x" {...xAxis} tick={tk} allowDuplicatedCategory={false} label={{ value: "x / chord", position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
            <YAxis type="number" reversed {...cpAxis} tick={tk} label={{ value: "Cp", angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
            <Tooltip {...TTP} {...chartTooltip()} formatter={(v, n) => [`${(+v).toFixed(3)}${pa(+v)}`, `Cp ${n}`]} labelFormatter={(x) => `x/c ${(+x).toFixed(3)}`} />
            {lines(up, lo)}
          </LineChart>)}
        {chart("Skin friction cf × 1000 along the chord (below 0: the wall flow runs forward)", "chart-cf",
          <LineChart margin={{ top: 8, right: 18, left: -6, bottom: 16 }}>
            <CartesianGrid {...chartGrid()} />
            <XAxis type="number" dataKey="x" {...xAxis} tick={tk} allowDuplicatedCategory={false} label={{ value: "x / chord", position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
            <YAxis type="number" {...cfAxis} tick={tk} label={{ value: "cf × 1000", angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted }} {...chartAxis()} />
            <Tooltip {...TTP} {...chartTooltip()} formatter={(v, n) => [`${(+v).toFixed(3)}${wing ? ` (${sig(wing.shear(v / 1000), 2)} Pa)` : ""}`, `cf × 1000 ${n}`]} labelFormatter={(x) => `x/c ${(+x).toFixed(3)}`} />
            {lines(upf, lof)}
          </LineChart>)}
      </div>
      <div style={{ ...box(), marginTop: 12 }} data-rans="field">
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 6 }}>
          <div style={{ ...head(), marginBottom: 0 }}>The flow near the section</div>
          {[["speed", "Speed"], ["pressure", "Pressure"]].map(([id, t]) => (
            <label key={id} style={{ fontSize: 10, color: SC.text, fontFamily: MONO, display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input type="radio" name="rans-show" checked={show === id} onChange={() => setShow(id)} data-rans={`show-${id}`} />{t}
            </label>
          ))}
        </div>
        <FlowPicture result={result} show={show} alpha={asked.alpha} />
        <div style={{ height: 8, maxWidth: PIC_W, marginTop: 6, borderRadius: 2, background: rampCss(show === "speed" ? SPEED_RAMP : SIGNED_RAMP) }} aria-hidden="true" />
        <div style={{ ...note(), display: "flex", justifyContent: "space-between", maxWidth: PIC_W }} data-rans="legend"><span>{legend[0]}</span>{show === "pressure" && <span>the stream's own, Cp 0</span>}<span>{legend[1]}</span></div>
        <div style={note()}>{(W.x1 - W.x0).toFixed(1)} by {(W.y1 - W.y0).toFixed(1)} chords round the section, the stream arriving at {deg(asked.alpha)} (the arrow); one colour per grid cell.</div>
      </div>
    </div>
  );
}

/* Where a run stands, for every state but a settled one (RansResult shows that). */
export function RansStatus({ run }) {
  return (
    <>
        {run.state === "running" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }} data-rans="progress" role="status">
            <div style={{ flex: 1, height: 4, background: SC.border, borderRadius: 2, maxWidth: 260 }}>
              <div style={{ height: "100%", width: `${100 * settledShare(run.first, run.now)}%`, background: SC.teal, borderRadius: 2 }} />
            </div>
            <span style={{ ...note(), color: SC.text }}>{run.step ? `step ${grouped(run.step)}; the continuity residual ${run.now.toExponential(1)}, settled below ${TOL.toExponential(0)}` : "building the grid"}</span>
          </div>
        )}
        {run.state === "stopped" && <div style={{ ...note(), marginTop: 6 }} data-rans="stopped">Stopped after {grouped(run.step)} steps. A stopped run gives no answer.</div>}
        {run.state === "refused" && <div style={{ ...note(), color: SC.red, marginTop: 6 }} data-rans="refused">{run.message}</div>}
        {run.state === "failed" && <div style={{ ...note(), color: SC.red, marginTop: 6 }} data-rans="failed">{run.message}</div>}
        {run.state === "unsettled" && (
          <div style={{ ...note(), color: SC.red, marginTop: 6 }} data-rans="unsettled">
            {run.result.diverged ? "The computation diverged" : `The flow did not settle in ${grouped(run.result.iterations)} steps`} at {deg(run.asked.alpha)}: no steady answer, so no lift or drag is given.
            Past the stall a section's flow is unsteady, and a steady solver has no single answer to give there.
          </div>
        )}
    </>
  );
}

export function SectionRansView({ section, Re, units, polar: polarRun, TTP }) {
  const [aText, setAText] = useState("4");
  const [run, setRun] = useState({ state: "idle" });
  const worker = useRef(null);
  const stopWorker = () => { worker.current?.terminate(); worker.current = null; };
  useEffect(() => stopWorker, []);
  const alpha = aText.trim() === "" ? NaN : Number(aText);
  const asked = useMemo(() => checkRequest({ x: section.x, z: section.z, alphaDeg: alpha, Re }), [section, alpha, Re]);
  const running = run.state === "running";
  const compute = () => {
    if (!asked.ok || running) return;
    stopWorker();
    const what = { label: section.label, alpha, Re };
    let w;
    try { w = new Worker(new URL("./section-rans-worker.js", import.meta.url), { type: "module" }); }
    catch (e) { setRun({ state: "failed", message: `The computation could not start: ${e.message}` }); return; }
    worker.current = w;
    setRun({ state: "running", asked: what, step: 0, first: null, now: null });
    w.onmessage = (e) => {
      if (worker.current !== w) return;                                          /* from a run stopped */
      const m = e.data;
      if (m.type !== "step") stopWorker();
      setRun((r) => nextRun(r, m));
    };
    w.onerror = (e) => { if (worker.current !== w) return; stopWorker(); setRun({ state: "failed", message: e.message || "The computation stopped with an error." }); };
    w.postMessage({ job: { x: Array.from(section.x), z: Array.from(section.z), alphaDeg: alpha, Re, every: 10 } });
  };
  const stop = () => { stopWorker(); setRun((r) => (r.state === "running" ? { state: "stopped", asked: r.asked, step: r.step } : r)); };
  const lowRe = Re > 0 && Re < SECTION_RANS.ReLaminarWarn;
  const polar = run.state === "done" ? polarRowAt(polarRun, run.asked.alpha, run.asked.Re) : null;
  return (
    <div style={{ ...box(), marginTop: 12 }} data-rans="view">
      <div style={head()}>4 · The flow round it, by RANS, at one angle</div>
      <div style={{ ...note(), marginBottom: 8 }}>
        The Reynolds-averaged Navier–Stokes equations with the Spalart–Allmaras turbulence model, solved on a C-grid of {grouped(CELLS)} cells round the section
        chosen in step 1, at the Reynolds number of step 2. The grid and the solver were checked on NASA's NACA 0012 case (Turbulence Modeling Resource).
        The flow is taken as turbulent from the leading edge and incompressible: the Mach number is not used. It takes 15 s to a minute in this browser.
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <label style={{ fontSize: 9.5, color: SC.muted, fontFamily: MONO, display: "flex", flexDirection: "column", gap: 3 }}>
          Angle of attack (°), from the chord line
          <input type="number" step="0.5" min={-SECTION_RANS.alphaMax} max={SECTION_RANS.alphaMax} value={aText} onChange={(e) => setAText(e.target.value)} data-rans="alpha" style={{ ...field(), width: 110 }} />
        </label>
        <span style={{ ...note(), color: SC.text }} data-rans="re">Re {Number.isFinite(Re) && Re > 0 ? reShort(Re) : "—"} (step 2)</span>
        <button type="button" onClick={compute} disabled={!asked.ok || running} data-rans="compute" style={key(SC.teal, asked.ok && !running)}>Compute the flow</button>
        {running && <button type="button" onClick={stop} data-rans="stop" style={key(SC.red)}>Stop</button>}
      </div>
      {lowRe && <div style={{ ...note(), color: SC.amber, marginTop: 6 }} data-rans="low-re">At Re {reShort(Re)} much of a real section's boundary layer is laminar. This computation makes it all turbulent, so its drag is too high; the polar above follows the transition.</div>}
      {!asked.ok && !running && <div style={{ ...note(), color: SC.red, marginTop: 6 }} data-rans="problem">{asked.error}</div>}
      <RansStatus run={run} />
      {run.state === "done" && <RansResult result={run.result} asked={run.asked} units={units} polar={polar} TTP={TTP} />}
    </div>
  );
}

/* The wing's units for the view: cruise speed, air, mean chord and Reynolds number from the sizing, or null. */
export function wingUnits(SR, vCruise) {
  const u = inUnits({ V: vCruise, rho: SR?.rhoCr });
  return u && SR.MAC > 0 && SR.Re_ > 0 ? { ...u, V: vCruise, rho: SR.rhoCr, chord: SR.MAC, Re: SR.Re_ } : null;
}
