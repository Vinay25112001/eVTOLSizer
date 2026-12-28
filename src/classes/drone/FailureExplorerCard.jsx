/* =====================================================================
   THE FAILURE EXPLORER CARD — the Flight sim, once per stopped motor
   =====================================================================
   Runs failure-explorer.js in failure-worker.js on the reader's request
   and shows one row per case. "Fly it" puts that case's motors into the
   Flight sim above, which then flies them in the reader's own scenario.
   Lengths are written in metres; the Card converts them on the US page.
   ===================================================================== */
import { useEffect, useRef, useState } from "react";
import { SC } from "../../lib/theme.js";
import { T, MONO, SANS } from "../../ui/tokens.js";
import { Card, th, td } from "../ui-kit.jsx";
import { EXPLORER_FLIGHT, PAIRS_FOR_ROTORS, explorerSummary, failureCases } from "./failure-explorer.js";
import { ATTITUDE_RECOVERY } from "./dynamics.js";

const OUTCOME_COLOR = { held: "#54c7a8", "attitude lost": "#e0a43a", ground: "#e0574a" };
const caseName = (m) => (m.length === 0 ? "none" : m.join(" + "));

export default function FailureExplorerCard({ model, declared, failedKey, onFly }) {
  const [state, setState] = useState({ rows: null, progress: null, error: null });
  const worker = useRef(null);
  const stop = () => { worker.current?.terminate(); worker.current = null; };

  /* A new airframe or new inputs: the old table no longer describes it. */
  useEffect(() => { stop(); setState({ rows: null, progress: null, error: null }); }, [model, declared]);
  useEffect(() => stop, []);

  if (!model) return null;
  const rotors = model.rotors.length;
  const count = failureCases(model).length;
  const pairs = PAIRS_FOR_ROTORS.includes(rotors);

  const run = () => {
    stop();
    const w = new Worker(new URL("./failure-worker.js", import.meta.url), { type: "module" });
    worker.current = w;
    setState({ rows: null, progress: { done: 0, count }, error: null });
    w.onmessage = (e) => {
      if (worker.current !== w) return;
      const m = e.data;
      if (m.error) { stop(); setState({ rows: null, progress: null, error: m.error }); }
      else if (m.rows) { stop(); setState({ rows: m.rows, progress: null, error: null }); }
      else setState((s) => ({ ...s, progress: { done: m.done, count: m.count } }));
    };
    w.postMessage({ id: 1, model, declared });
  };

  const { rows, progress, error } = state;
  const sum = rows ? explorerSummary(rows) : null;
  const start = EXPLORER_FLIGHT.startAltitudeM;
  const hoverS = EXPLORER_FLIGHT.segments[0].durationS;

  return (
    <Card title="Failure explorer — every motor stopped, one flight each">
      <div style={{ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.5, marginBottom: 8 }}>
        {`The Flight sim above, run once with each motor stopped${pairs ? " and once with each pair" : ""}: `}
        {`a hover at ${start} m for ${hoverS} s, the motors stopped from the start, the mixer not told. `}
        {`${count} flights for this ${rotors}-rotor frame. `}
        {pairs ? "" : `Pairs are run on ${PAIRS_FOR_ROTORS.join(" and ")} rotors only. `}
        {"Same physics, same thrust boost; no scenery, impacts or pack."}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <button type="button" data-explorer="run" onClick={run} disabled={!!progress}
          style={{ background: SC.inset, color: progress ? SC.dim : SC.text, border: `1px solid ${SC.border}`,
                   borderRadius: 3, padding: "4px 10px", fontSize: T.label, fontFamily: SANS,
                   cursor: progress ? "default" : "pointer" }}>
          {rows ? "Run again" : "Run every failure"}
        </button>
        <span data-explorer="status" style={{ fontSize: T.label, color: error ? "#e0574a" : SC.muted, fontFamily: SANS }}>
          {error ? `failed: ${error}`
            : progress ? `flying ${progress.done} of ${progress.count}…`
            : sum ? `held ${sum.singlesHeld} of ${sum.singles} single failures`
                    + (sum.pairs ? `, ${sum.pairsHeld} of ${sum.pairs} pairs` : "")
            : "not run"}
        </span>
      </div>
      {rows ? (
        <div style={{ overflowX: "auto" }}>
          <table data-explorer="table" style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>
              <th style={th()}>stopped</th><th style={th()}>outcome</th><th style={th(true)}>ground at</th>
              <th style={th(true)}>height lost</th><th style={th(true)}>worst tilt</th>
              <th style={th(true)}>off at the end</th><th style={th(true)}>boost</th>
              <th style={th()}>axes dropped</th><th style={th()} />
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const key = [...r.motors].sort((a, b) => a - b).join(",");
                const flying = key === failedKey;
                return (
                  <tr key={key || "none"} data-case={key || "none"}
                      style={{ background: flying ? SC.inset : "transparent" }}>
                    <td style={{ ...td(true), textAlign: "left" }}>{caseName(r.motors)}</td>
                    <td style={{ ...td(), color: OUTCOME_COLOR[r.outcome], fontWeight: 600 }}>{r.outcome}</td>
                    <td style={td(true)}>{r.hitGroundAtS == null ? "—" : `${r.hitGroundAtS.toFixed(2)} s`}</td>
                    <td style={td(true)}>{`${r.heightLostM.toFixed(1)} m`}</td>
                    <td style={td(true)}>{`${r.worstTiltDeg.toFixed(0)}°`}</td>
                    <td style={td(true)}>{`${r.endTiltErrorDeg.toFixed(1)}°`}</td>
                    <td style={td(true)}>{!r.canBoost ? "not on this frame" : r.boostedS > 0 ? `${r.boostedS.toFixed(2)} s` : "never"}</td>
                    <td style={{ ...td(), color: r.axesDropped.length ? "#e0574a" : SC.muted }}>
                      {r.axesDropped.length ? r.axesDropped.join(", ") : "none"}</td>
                    <td style={td()}>
                      <button type="button" data-fly={key || "none"} onClick={() => onFly(r.motors)} disabled={flying}
                        title={flying ? "this case is in the Flight sim above" : "stop these motors in the Flight sim above"}
                        style={{ background: "transparent", color: flying ? SC.dim : SC.text, border: `1px solid ${SC.border}`,
                                 borderRadius: 3, padding: "2px 8px", fontSize: T.label, fontFamily: MONO,
                                 cursor: flying ? "default" : "pointer" }}>
                        {flying ? "flying" : "fly it"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.5, marginTop: 8 }}>
            {`"Held" means the flight ended in the air with the thrust axis within ${ATTITUDE_RECOVERY.maxErrorDeg}° of the command over its last ${ATTITUDE_RECOVERY.windowS} s (the Flight sim's own test); `}
            {`"attitude lost" means it stayed up but did not settle; "ground" means it reached the ground. `}
            {`Height lost is from the ${start} m start to the lowest point; worst tilt is the thrust axis from vertical. `}
            {"\"Fly it\" stops the same motors in the Flight sim above, in your own scenario."}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
