/* =====================================================================
   THE WIND TUNNEL'S SECTION IN FLIGHT (CHG-119)
   =====================================================================
   Under the controls of the Wind tunnel tab: the section in the tunnel,
   at the tunnel's angle, at the sized wing's cruise Reynolds and Mach
   numbers, from the app's viscous panel method (engine/section-flow, the
   port of mfoil) in a worker, the same one the Wing & Aero tab's section
   polar uses (section-flow-worker.js). Two jobs: the tunnel's angle, with
   the pressure along the surface, again whenever the angle or the
   section changes; and a sweep of angles for the lift and drag curves,
   again whenever the section changes. What a job gives back is cleared
   the moment the angle or the section it was for changes, so no number
   is ever shown for another angle or section. The picture above gives
   no force; nothing here is taken from it. The wording is in
   lib/wind-tunnel-forces.js.
   ===================================================================== */
import { useEffect, useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip } from "../ui/chart.js";
import { numberAxis, niceSpan } from "../ui/axis-ticks.js";
import { SC } from "../lib/theme.js";
import { T, MONO, SANS } from "../ui/tokens.js";
import { FORCE_DELAY_MS, forceFlow, angleJob, sweepJob, splitSurface, forceReadouts, liftPeak, forceSource, peakSentence, NO_ANGLE } from "../lib/wind-tunnel-forces.js";

const box = () => ({ background: SC.bg, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "10px 12px", minWidth: 0 });
const head = () => ({ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, marginBottom: 8 });
const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const fix = (v, d) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
const deg = (a) => `${fix(a, 1)}°`;
const UPPER = SC.blue, LOWER = SC.orange;

/* One job in its own worker. Returns the function that ends it; nothing it sends after that is used. */
function startJob(job, { point, done, fail }) {
  let w, over = false;
  try { w = new Worker(new URL("./section-flow-worker.js", import.meta.url), { type: "module" }); }
  catch (e) { fail(`The computation could not start: ${e.message}`); return () => {}; }
  const end = () => { if (!over) { over = true; w.terminate(); } };
  w.onmessage = (e) => {
    if (over) return;
    const m = e.data;
    if (m.type === "point") point(m);
    else if (m.type === "done") { end(); done(m.polar); }
    else { end(); fail(m.message); }
  };
  w.onerror = (e) => { if (over) return; end(); fail(e.message || "The computation stopped with an error."); };
  w.postMessage({ job });
  return end;
}

/* Runs `make()`'s job FORCE_DELAY_MS after the last change of `deps`. Every state carries the deps it is for, and a
   state for other deps is never returned: the render in which the angle or the section changes already shows the
   new job waiting, not the old job's numbers. */
const sameDeps = (a, b) => !!a && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
export function useJob(make, deps) {
  const [run, setRun] = useState({ state: "idle", deps: null });
  useEffect(() => {
    const job = make();
    if (!job) { setRun({ state: "idle", deps }); return undefined; }
    setRun({ state: "waiting", deps, done: 0, total: job.alphas.length, rows: [] });
    let stop = () => {};
    const t = setTimeout(() => {
      setRun({ state: "running", deps, done: 0, total: job.alphas.length, rows: [] });
      stop = startJob(job, {
        point: (m) => setRun((r) => (r.deps === deps && r.state === "running" ? { ...r, done: m.done, total: m.total, rows: [...r.rows.filter((q) => q.alpha !== m.row.alpha), m.row] } : r)),
        done: (polar) => setRun((r) => (r.deps === deps ? { state: "done", deps, polar, rows: polar.rows } : r)),
        fail: (message) => setRun((r) => (r.deps === deps ? { state: "failed", deps, message } : r)),
      });
    }, FORCE_DELAY_MS);
    return () => { clearTimeout(t); stop(); };
  }, deps);
  return sameDeps(run.deps, deps) ? run : { state: "waiting", deps, done: 0, total: 0, rows: [] };
}

export function WindTunnelForces({ section, angle, SR }) {
  const flow = useMemo(() => forceFlow(SR), [SR?.Re_, SR?.Mach, SR?.drv?.qCr, SR?.drv?.rhoCr, SR?.MAC]);
  const ready = flow.ok && section?.ok;
  const at = useJob(() => (ready ? angleJob(section, angle, flow) : null), [ready, section, angle, flow]);
  const sweep = useJob(() => (ready ? sweepJob(section, flow) : null), [ready, section, flow]);

  const row = at.state === "done" ? at.rows.find((r) => r.alpha === angle) : null;
  const pressure = at.state === "done" ? at.polar.pressure : null;
  const R = forceReadouts(row, pressure, flow);
  const sides = useMemo(() => (pressure ? splitSurface(pressure) : null), [pressure]);
  const curve = useMemo(() => (sweep.rows ?? []).filter((r) => r.converged).sort((p, q) => p.alpha - q.alpha), [sweep.rows]);
  const peak = sweep.state === "done" ? liftPeak(sweep.rows) : null;

  if (!flow.ok) {
    return (
      <div style={{ ...box(), marginTop: 10 }} data-wt="forces">
        <div style={head()}>The section in flight</div>
        <div style={note()} data-wt="forces-none">{flow.why}</div>
      </div>
    );
  }

  const tk = { fontSize: 11, fill: SC.muted };
  const span = (v) => numberAxis(...(v.some(Number.isFinite) ? niceSpan(v) : [0, 1]));
  const suck = sides ? [...sides.upper, ...sides.lower].map((p) => -p.cp) : [];
  const cpAxis = span(suck.length ? [...suck, 0] : [-1, 1]);
  const alphaAxis = span(curve.length ? curve.map((r) => r.alpha) : [-10, 24]);
  const clAxis = span(curve.length ? [0, ...curve.map((r) => r.cl)] : [0, 1]);
  const cdAxis = span(curve.length ? [0, ...curve.map((r) => r.cd)] : [0, 0.02]);
  const margin = { top: 8, right: 18, left: -6, bottom: 16 }, marginTop = { ...margin, top: 22 };   /* room for the "tunnel" label */
  const chart = (title, id, body, foot) => (
    <div style={{ ...box(), padding: "8px 10px" }} data-wt={id}>
      <div style={{ ...head(), marginBottom: 2 }}>{title}</div>
      <ResponsiveContainer width="100%" height={200}>{body}</ResponsiveContainer>
      {foot}
    </div>
  );
  const xLabel = (value) => ({ value, position: "insideBottom", offset: -8, fontSize: 12, fill: SC.muted });
  const yLabel = (value) => ({ value, angle: -90, position: "insideLeft", offset: 12, style: { textAnchor: "middle" }, fontSize: 12, fill: SC.muted });
  const tunnelLine = <ReferenceLine x={angle} stroke={SC.muted} strokeDasharray="4 4" label={{ value: "tunnel", position: "top", fontSize: 11, fill: SC.muted }} />;
  const key = (hue, text) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 14, height: 2, background: hue, display: "inline-block" }} />{text}</span>;

  const busy = (run, what) => run.state === "waiting" || run.state === "running"
    ? `${what}${run.state === "running" && run.total > 1 ? ` (angle ${Math.min(run.done + 1, run.total)} of ${run.total})` : ""}…` : null;
  const angleBusy = busy(at, `Computing the section at ${deg(angle)}`);
  const sweepBusy = busy(sweep, "Computing the lift curve");

  const big = R ? [
    ["Lift coefficient", fix(R.cl, 3), "cl"], ["Drag coefficient", fix(R.cd, 4), "cd"],
    ["Lift to drag", R.ld === null ? "—" : fix(R.ld, 0), "ld"], ["Moment coefficient about the quarter chord", fix(R.cm, 3), "cm"],
    ["Peak suction", R.peak ? `Cp ${fix(R.peak.cp, 2)} at ${fix(R.peak.x, 2)} chord` : "—", "peak"],
    ["Lift per metre of span", R.liftPerSpan === null ? "—" : R.liftPerSpan >= 1000 ? `${fix(R.liftPerSpan / 1000, 2)} kN` : `${fix(R.liftPerSpan, 0)} N`, "lift"],
    ["Goes turbulent, upper and lower", `${fix(R.xtrTop, 2)} and ${fix(R.xtrBot, 2)} chord`, "transition"],
  ] : [];

  return (
    <div style={{ ...box(), marginTop: 10 }} data-wt="forces">
      <div style={head()}>The section in flight</div>
      <div style={{ ...note(), marginBottom: 8 }} data-wt="forces-source">{forceSource(flow)}</div>
      <div style={{ ...note(), fontFamily: MONO, fontSize: T.micro, marginBottom: 8 }} data-wt="forces-flight">
        {`Dynamic pressure ${flow.q ? `${Math.round(flow.q).toLocaleString("en-US")} Pa` : "—"} · air density ${flow.rho ? `${flow.rho.toFixed(3)} kg/m³` : "—"} · mean chord ${flow.chord ? `${flow.chord.toFixed(3)} m` : "—"}`}
      </div>
      <div style={{ minHeight: 64 }} data-wt="forces-readouts" data-angle={R ? R.alpha : ""}>
        {R && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(136px, 1fr))", gap: 8 }}>
            {big.map(([k, v, id]) => (
              <div key={id} style={{ ...box(), padding: "6px 10px" }} data-wt={`force-${id}`}>
                <div style={{ fontFamily: MONO, fontSize: T.body, color: SC.text, fontWeight: 700 }}>{v}</div>
                <div style={{ ...note(), fontSize: T.micro }}>{k}</div>
              </div>
            ))}
          </div>
        )}
        {angleBusy && <div style={note()} data-wt="forces-busy">{angleBusy}</div>}
        {at.state === "done" && !R && <div style={{ ...note(), color: SC.amber }} data-wt="forces-no-angle">{NO_ANGLE(angle)}</div>}
        {at.state === "failed" && <div style={{ ...note(), color: SC.red }} data-wt="forces-error">{at.message}</div>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10, marginTop: 10 }}>
        {chart(`Pressure along the chord at ${deg(angle)}`, "chart-cp",
          <LineChart margin={margin}>
            <CartesianGrid {...chartGrid()} />
            <XAxis type="number" dataKey="x" domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} tick={tk} label={xLabel("Chords from the leading edge")} {...chartAxis()} />
            <YAxis {...cpAxis} tick={tk} label={yLabel("−Cp (suction up)")} {...chartAxis()} />
            <ReferenceLine y={0} stroke={SC.dim} />
            <Tooltip {...chartTooltip()} formatter={(v, n) => [fix(-v, 3), n === "upper" ? "Cp, upper" : "Cp, lower"]} labelFormatter={(x) => `${(+x).toFixed(3)} chord`} />
            {sides && <Line isAnimationActive={false} data={sides.upper.map((p) => ({ x: p.x, upper: -p.cp }))} dataKey="upper" type="linear" stroke={UPPER} strokeWidth={2} dot={false} data-series="upper" />}
            {sides && <Line isAnimationActive={false} data={sides.lower.map((p) => ({ x: p.x, lower: -p.cp }))} dataKey="lower" type="linear" stroke={LOWER} strokeWidth={2} dot={false} data-series="lower" />}
          </LineChart>,
          <div style={{ ...note(), display: "flex", gap: 14, flexWrap: "wrap" }}>{key(UPPER, "Upper surface")}{key(LOWER, "Lower surface")}</div>)}
        {chart("Lift against angle", "chart-lift",
          <LineChart data={curve} margin={marginTop}>
            <CartesianGrid {...chartGrid()} />
            <XAxis dataKey="alpha" {...alphaAxis} tick={tk} label={xLabel("Angle of attack (°)")} {...chartAxis()} />
            <YAxis {...clAxis} tick={tk} label={yLabel("Lift coefficient")} {...chartAxis()} />
            {tunnelLine}
            <Tooltip {...chartTooltip()} formatter={(v) => [fix(+v, 3), "Lift coefficient"]} labelFormatter={(a) => deg(+a)} />
            <Line isAnimationActive={false} type="linear" dataKey="cl" stroke={SC.green} strokeWidth={2} dot={{ r: 2, fill: SC.green, strokeWidth: 0 }} />
          </LineChart>,
          <div style={note()} data-wt="forces-peak">{sweepBusy ?? (sweep.state === "failed" ? sweep.message : sweep.state === "done" ? peakSentence(peak, sweep.rows) : "")}</div>)}
        {chart("Drag against angle", "chart-drag",
          <LineChart data={curve} margin={marginTop}>
            <CartesianGrid {...chartGrid()} />
            <XAxis dataKey="alpha" {...alphaAxis} tick={tk} label={xLabel("Angle of attack (°)")} {...chartAxis()} />
            <YAxis {...cdAxis} tick={tk} label={yLabel("Drag coefficient")} {...chartAxis()} />
            {tunnelLine}
            <Tooltip {...chartTooltip()} formatter={(v) => [fix(+v, 4), "Drag coefficient"]} labelFormatter={(a) => deg(+a)} />
            <Line isAnimationActive={false} type="linear" dataKey="cd" stroke={SC.purple} strokeWidth={2} dot={{ r: 2, fill: SC.purple, strokeWidth: 0 }} />
          </LineChart>)}
      </div>
    </div>
  );
}
