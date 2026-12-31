/* =====================================================================
   A WINGLET ON THE SIZED WING (CHG-129)
   =====================================================================
   On the Wing & Aero tab, after the wing on a vortex lattice: what a
   winglet would do for the sized wing's induced drag and root bending
   moment, and how that compares with a tip extension of the same root
   bending moment (NASA TP-1020's comparison). lib/wing-winglet.js does the
   work, in a worker (about a second); this panel asks for it, shows it, and
   changes nothing in the design.
   ===================================================================== */
import { useEffect, useRef, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceDot, ReferenceLine, ResponsiveContainer } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import { numberAxis, niceSpan } from "../ui/axis-ticks.js";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { T, MONO, SANS } from "../ui/tokens.js";
import { wingletRequest, WINGLET_HEIGHTS, WINGLET_TOES, WHITCOMB_WINGLET, EXTENSION_FRACTIONS } from "../lib/wing-winglet.js";

const TITLE = "A Winglet on the Sized Wing — Induced Drag and Root Bending Moment";
const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const cell = (right) => ({ padding: "5px 8px", borderBottom: `1px solid ${SC.border}`, textAlign: right ? "right" : "left", verticalAlign: "top" });
const pct = (r, d = 1) => `${r >= 1 ? "+" : "−"}${Math.abs(100 * (r - 1)).toFixed(d)} %`;
const signed = (v, d) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const label = () => ({ fontSize: 9.5, color: SC.muted, fontFamily: MONO, display: "flex", flexDirection: "column", gap: 3 });
const select = () => ({ fontSize: T.label, fontFamily: MONO, padding: "3px 6px", background: SC.bg, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 4 });

/** The keys of SR the library reads: the worker is sent only these. */
const SR_KEYS = ["Swing", "bWing", "Cr_", "Ct_", "Mach", "CLcruise", "nLimit"];

export function WingletPanel({ SR, U }) {
  const req = wingletRequest(SR);
  const [height, setHeight] = useState(WHITCOMB_WINGLET.height);
  const [toeDeg, setToe] = useState(0);
  const [run, setRun] = useState({ state: "idle" });
  const worker = useRef(null);
  const stopWorker = () => { worker.current?.terminate(); worker.current = null; };
  useEffect(() => stopWorker, []);

  if (req.status === "no-wing") {
    return <Panel title={TITLE}><div style={note()} data-wlt="none">This configuration has no wing, so there is no wing tip to put a winglet on.</div></Panel>;
  }
  if (req.status === "mach") {
    return <Panel title={TITLE}><div style={note()} data-wlt="mach">The cruise Mach number is {req.wing.mach.toFixed(2)}. The winglet is put on the lattice only below Mach 0.7, as the wing is above.</div></Panel>;
  }
  if (req.status === "no-loads") {
    return <Panel title={TITLE}><div style={note()} data-wlt="no-loads">The result has no cruise lift coefficient or no limit load factor, so there is no load to compare the winglet at.</div></Panel>;
  }

  const ct = req.wing.ct, running = run.state === "running";
  const compute = () => {
    if (running) return;
    stopWorker();
    let w;
    try { w = new Worker(new URL("./wing-winglet-worker.js", import.meta.url), { type: "module" }); }
    catch (e) { setRun({ state: "failed", message: `The computation could not start: ${e.message}` }); return; }
    worker.current = w;
    setRun({ state: "running" });
    w.onmessage = (e) => {
      if (worker.current !== w) return;                                          /* from a run replaced */
      stopWorker();
      const m = e.data;
      setRun(m.type === "done" ? { state: "done", result: m.result } : { state: "failed", message: m.message });
    };
    w.onerror = (e) => { if (worker.current !== w) return; stopWorker(); setRun({ state: "failed", message: e.message || "The computation stopped with an error." }); };
    w.postMessage({ job: { SR: Object.fromEntries(SR_KEYS.map((k) => [k, SR[k]])), height, toeDeg } });
  };
  const choose = (set) => (e) => { stopWorker(); set(Number(e.target.value)); setRun({ state: "idle" }); };
  const R = run.state === "done" ? run.result : null;
  const fresh = R && R.status === "ok" && R.key === req.key && R.height === height && R.toeDeg === toeDeg;

  return (
    <Panel title={TITLE}>
      <div data-wlt="panel">
        {SR.winglets?.on ? (
          <div style={{ ...note(), marginBottom: 8 }} data-wlt="design" data-wlt-on="1">
            This design carries winglets (Wing tips: Winglets), sized into the result at h/c<sub>t</sub> = {SR.winglets.height.toFixed(2)}:
            each {U.len(SR.winglets.h)} {U.lenU} tall, the span efficiency {SR.winglets.eOswPlain.toFixed(4)} → {SR.winglets.eOsw.toFixed(4)},
            {" "}{U.mass(SR.winglets.massKg)} {U.massU} on the wing group ({U.mass(SR.winglets.ownKg)} {U.massU} of winglet and {U.mass(SR.winglets.wingBoxKg)} {U.massU} of
            extra wing-box material for the larger root bending moment), and their own profile drag. The study below compares any height on a finer lattice.
            {SR.winglets.ldFlown === false ? <span data-wlt="target-ld"> This design flies a target L/D, so the winglets' drag saving does not reach the mission energy: only their mass is charged.</span> : null}
          </div>
        ) : (
          <div style={{ ...note(), marginBottom: 8 }} data-wlt="design" data-wlt-on="0">
            This design flies with plain tips (Wing tips: Plain tips), so the winglets below are a study and not in the result. Choose Winglets to size them in.
          </div>
        )}
        <div style={{ ...note(), marginBottom: 8 }}>
          Whitcomb's winglet (NASA TN D-8260, fig. 3) on the sized wing's tip, scaled to its tip chord c<sub>t</sub> = {U.len(ct)} {U.lenU}: root chord 0.65 c<sub>t</sub>,
          tip chord 0.21 c<sub>t</sub>, leading edge swept {WHITCOMB_WINGLET.sweepDeg}°, canted {WHITCOMB_WINGLET.cantDeg}° outward from the vertical, its trailing edge on the
          wing's. The wing and winglet are put on a vortex lattice for a bent wing (NASA TN D-6142's panels, Lamar's TN D-8090 for the bend) and the induced drag
          and root bending moment are found in the Trefftz plane (Blackwell, NASA SP-405). As in NASA TP-1020, everything is compared at equal lift on the wing's own
          area and span: the span efficiency at the cruise lift coefficient, {req.CLcruise.toFixed(3)}, and the root bending moment at the structural design one, the limit
          load factor {req.nLimit.toFixed(2)} times that, {req.CLdesign.toFixed(3)}. The lattice has no stall: with no toe the ratios are the same at any lift coefficient;
          with a toe they change with it, which is why each is taken at its own. Nothing in the design changes.
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
          <label style={label()}>
            Winglet height
            <select value={height} onChange={choose(setHeight)} style={select()} data-wlt="height">
              {WINGLET_HEIGHTS.map((f) => <option key={f} value={f}>{f} × c_t = {U.len(f * ct)} {U.lenU}</option>)}
            </select>
          </label>
          <label style={label()}>
            Toe-in (°), aerodynamic
            <select value={toeDeg} onChange={choose(setToe)} style={select()} data-wlt="toe">
              {WINGLET_TOES.map((t) => <option key={t} value={t}>{t > 0 ? `+${t}` : t}</option>)}
            </select>
          </label>
          <button onClick={compute} disabled={running} data-wlt="run"
            style={{ fontSize: T.label, fontFamily: SANS, padding: "5px 12px", borderRadius: 4, border: `1px solid ${SC.border}`, background: running ? SC.bg : SC.blue, color: running ? SC.muted : "#fff", cursor: running ? "default" : "pointer" }}>
            {running ? "Computing…" : "Put the winglet on"}
          </button>
        </div>
        <div style={{ ...note(), marginTop: 6 }} data-wlt="state">
          {running ? "Solving the lattices: about a second."
            : run.state === "failed" ? `It did not finish: ${run.message}`
            : R && !fresh ? "The wing has changed since this was computed: put the winglet on again."
            : !R ? "The toe is an aerodynamic angle (from the section's zero-lift line), positive with the leading edge turned in. Whitcomb's −4° is geometric, on a winglet section of much more camber than the wing's, so 0° is the starting choice here."
            : null}
        </div>
        {fresh && <WingletResult R={R} U={U} />}
      </div>
    </Panel>
  );
}

function WingletResult({ R, U }) {
  const c = R.chosen, x = R.extension, b2 = R.wing.b2, wl = R.winglet;
  const cut = 1 - 1 / c.eRatio;
  const rows = [
    { key: "e", what: `Span efficiency, at the cruise lift coefficient ${R.CLcruise.toFixed(3)}`, without: "1", with: c.eRatio.toFixed(4), change: pct(c.eRatio), check: signed(R.change.eRatio, 4) },
    { key: "cdi", what: "Induced drag at the same lift", without: "1", with: (1 / c.eRatio).toFixed(4), change: pct(1 / c.eRatio), check: "" },
    { key: "mr", what: `Root bending moment of the air load, at the design lift coefficient ${R.CLdesign.toFixed(3)}`, without: "1", with: c.MrRatio.toFixed(4), change: pct(c.MrRatio, 2), check: signed(R.change.MrRatio, 4) },
  ];
  const all = [...R.scan, ...R.curve];
  const xs = niceSpan(all.map((p) => p.MrRatio)), ys = niceSpan(all.map((p) => p.eRatio));
  const loadMax = Math.max(...R.spanLoad.with.map((p) => p.x), ...R.spanLoad.without.map((p) => p.x));
  const sMax = Math.max(...R.spanLoad.with.map((p) => p.s));
  const sSpan = niceSpan([0, sMax]), lSpan = niceSpan([0, loadMax]);
  return (
    <div data-wlt="result">
      <div style={{ ...note(), margin: "8px 0" }} data-wlt="geometry">
        This winglet: height {U.len(wl.height)} {U.lenU} ({wl.heightFraction} c<sub>t</sub>), root chord {U.len(wl.rootChord)} {U.lenU}, tip chord {U.len(wl.tipChord)} {U.lenU},
        toe-in {wl.toeDeg > 0 ? "+" : ""}{wl.toeDeg}°, {U.area(wl.area)} {U.areaU} each side in its own plane.
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: T.label, fontFamily: SANS, color: SC.text }} data-wlt="table">
          <thead>
            <tr style={{ color: SC.muted }}>
              <th style={cell(false)}>Quantity, as a ratio to the wing alone</th><th style={cell(true)}>Without winglet</th><th style={cell(true)}>With winglet</th><th style={cell(true)}>Change</th><th style={cell(true)}>Lattice check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} data-wlt-row={r.key}>
                <td style={cell(false)}>{r.what}</td>
                <td style={{ ...cell(true), fontFamily: MONO }}>{r.without}</td>
                <td style={{ ...cell(true), fontFamily: MONO }}>{r.with}</td>
                <td style={{ ...cell(true), fontFamily: MONO }}>{r.change}</td>
                <td style={{ ...cell(true), fontFamily: MONO, color: SC.muted }}>{r.check}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ ...note(), marginTop: 6 }} data-wlt="reading">
        The winglet cuts the induced drag by {(100 * cut).toFixed(1)} % and adds {(100 * (c.MrRatio - 1)).toFixed(1)} % to the root bending moment.{" "}
        {x
          ? <>A tip extension that adds the same root bending moment is {U.len(x.d)} {U.lenU} each side ({(100 * x.d / b2).toFixed(1)} % of the semispan) and raises the span efficiency by {(100 * (x.eRatio - 1)).toFixed(1)} %: the winglet's gain is {R.merit.toFixed(2)} times the extension's.</>
          : <>No tip extension of up to {(100 * EXTENSION_FRACTIONS[EXTENSION_FRACTIONS.length - 1]).toFixed(0)} % of the semispan adds as much root bending moment, or the winglet adds none, so there is no extension to set it against.</>}
        {" "}Of the toe angles from −4° to +4°, {R.best.toeDeg > 0 ? "+" : ""}{R.best.toeDeg}° gives the most span efficiency ({pct(R.best.eRatio)}, root bending moment {pct(R.best.MrRatio, 2)}).
      </div>

      <div style={{ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, margin: "12px 0 4px" }}>Span efficiency against root bending moment, both as ratios to the wing alone</div>
      <div style={{ height: 240 }} data-wlt="chart-merit">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 4, right: 16, left: 0, bottom: 16 }}>
            <CartesianGrid {...chartGrid()} />
            <XAxis dataKey="MrRatio" {...numberAxis(xs[0], xs[1])} allowDuplicatedCategory={false} tick={{ fontSize: 9, fill: SC.muted }} label={{ value: "root bending moment, with / without", position: "insideBottom", offset: -6, fontSize: 9, fill: SC.muted }} {...chartAxis()} />
            <YAxis {...numberAxis(ys[0], ys[1])} tick={{ fontSize: 9, fill: SC.muted }} {...chartAxis()} />
            <Tooltip {...chartTooltip()} formatter={(v, n, it) => { const q = it?.payload ?? {}; return q.toeDeg != null ? `${(+v).toFixed(4)}, toe-in ${q.toeDeg < 0 ? "−" : q.toeDeg > 0 ? "+" : ""}${Math.abs(q.toeDeg)}°` : `${(+v).toFixed(4)}, ${U.len(q.d ?? 0)} ${U.lenU} each side`; }} labelFormatter={(v) => `root bending moment ratio ${(+v).toFixed(4)}`} />
            <Legend verticalAlign="top" height={20} {...chartLegend()} />
            <Line isAnimationActive={false} data={R.scan} type="linear" dataKey="eRatio" stroke={SC.blue} strokeWidth={2} dot={{ r: 3 }} name="Winglet, toe-in −4° to +4°" />
            <Line isAnimationActive={false} data={R.curve} type="linear" dataKey="eRatio" stroke={SC.amber} strokeWidth={1.5} strokeDasharray="5 3" dot={{ r: 3 }} name="Tip extension, 0 to 20 % of the semispan" />
            <ReferenceDot x={c.MrRatio} y={c.eRatio} r={5} fill={SC.blue} stroke={SC.bg} strokeWidth={2} />
            {x && <ReferenceDot x={x.MrRatio} y={x.eRatio} r={5} fill={SC.amber} stroke={SC.bg} strokeWidth={2} />}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div style={{ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, margin: "12px 0 4px" }}>Span loading at the cruise lift coefficient, c<sub>n</sub>·c / c<sub>av</sub>, out along the wing and up the winglet</div>
      <div style={{ height: 230 }} data-wlt="chart-load">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 4, right: 16, left: 0, bottom: 16 }}>
            <CartesianGrid {...chartGrid()} />
            <XAxis dataKey="s" {...numberAxis(sSpan[0], sSpan[1])} allowDuplicatedCategory={false} tick={{ fontSize: 9, fill: SC.muted }} label={{ value: "distance along the wing and winglet / (b/2)", position: "insideBottom", offset: -6, fontSize: 9, fill: SC.muted }} {...chartAxis()} />
            <YAxis {...numberAxis(lSpan[0], lSpan[1])} tick={{ fontSize: 9, fill: SC.muted }} {...chartAxis()} />
            <Tooltip {...chartTooltip()} formatter={(v) => (+v).toFixed(3)} labelFormatter={(v) => `s / (b/2) = ${(+v).toFixed(3)}`} />
            <Legend verticalAlign="top" height={20} {...chartLegend()} />
            <Line isAnimationActive={false} data={R.spanLoad.without} type="linear" dataKey="x" stroke={SC.muted} strokeWidth={1.5} strokeDasharray="5 3" dot={false} name="Wing alone" />
            <Line isAnimationActive={false} data={R.spanLoad.with} type="linear" dataKey="x" stroke={SC.blue} strokeWidth={2} dot={false} name="With the winglet" />
            <ReferenceLine x={1} stroke={SC.muted} strokeDasharray="2 3" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div style={{ ...note(), marginTop: 8 }} data-wlt="lattice">
        The lattice: rows of equal width, {R.rows[1].wing} on the wing and {R.rows[1].tip} on the winglet or extension, {R.rows[1].nc} panels in each; solved again with {R.rows[0].wing} and {R.rows[0].tip}.
        The last column is how much each ratio moves between the two: the numbers shown are those of the finer lattice. Only ratios are shown: on rows of equal width the
        span efficiency itself is off by up to about half a per cent, the same way with and without the winglet (the wing alone's is the lattice's in the panel above).
        The winglet's loading is linear in its toe, so one solution gives every toe.
      </div>
      <div style={{ ...note(), marginTop: 6 }} data-wlt="left-out">
        Left out: the winglet's own profile drag and weight, compressibility (the lattice is incompressible), viscous effects, the roll-up of the wake, the fuselage
        and the rotors and their wakes. The sized wing has no twist; NASA TP-1020 finds that washout lowers a winglet's gain, so a twisted wing would gain less.
      </div>
    </div>
  );
}
