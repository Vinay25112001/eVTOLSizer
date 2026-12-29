/* =====================================================================
   DRONE FLIGHT ELECTRONICS — the panel (drone Build tab, below the motor)
   =====================================================================
   The sized drone wired to the flight controller the reader picks: the
   pack, the power module the design picked and its readings to the board,
   the bus, one speed controller per motor (or the 4-in-1 boards the ESC
   comes as), and from the board's output group one signal wire to each.
   Below it, the throttle command at the sized hover as it goes down the
   wire: a DShot frame bit by bit, or a PWM pulse in its period, drawn to
   scale. Every number, sentence and colour slot comes from
   electronics-plan.js; nothing here works a figure out.

   Analysis only: the sizing does not change.
   ===================================================================== */
import { useMemo, useState } from "react";
import { SC, PHC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { electronicsPlan, ELEC_TITLE, ELEC_DEFAULTS, DSHOT } from "./electronics-plan.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";
/* The wires by what they carry, each by width and dash as well and named on the drawing: the pack's power thick in
   ink, the signals in the theme's fourth categorical colour (blue), the readings dashed in muted ink. The frame's three
   fields take the slots the plan gives (0, 2, 4: orange, teal, violet, the triple the CHG-114 record found apart in
   both themes), so no colour stands for two things in the panel. Read at render: the theme swaps PHC in place. */
const power = () => SC.text, signal = () => PHC[3];

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map(([k, name]) => (
        <button key={k} type="button" aria-pressed={value === k} data-fe-choice={label} onClick={() => set(k)} style={chip(value === k)}>{name}</button>
      ))}
    </div>
  );
}
const Label = ({ x, y, a = "middle", c = SC.muted, size = 12, w = 400, mono = false, children }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontFamily={mono ? MONO : SANS} fontWeight={w}>{children}</text>
);
const r1 = (v) => Math.round(v * 10) / 10;

/* ── The wiring ── */
const W = 1000, ROW_X0 = 210, ROW_X1 = 990, FC = { x: 300, y: 16, w: 400, h: 160 }, ESC_Y = 250, ESC_H = 50, MOTOR_Y = 345;
/* The readings line runs just below the board; the signals turn in the band below it, above the ESCs. */
const SENSE_Y = 182, TURN_HI = 188, TURN_LO = 236;
function Wiring({ plan }) {
  const { wiring, board } = plan, N = wiring.motors, u = (ROW_X1 - ROW_X0) / N;
  const chX = (i) => ROW_X0 + (i + 0.5) * u;
  const tabs = board.hasIO ? [["MAIN", "MAIN · IO", 320, 170], ["AUX", "AUX · FMU", 510, 170]]
    : [[board.group ?? "", board.group ? "MAIN" : "outputs · not stated", 400, 200]];
  const on = tabs.find(([k]) => k === board.group) ?? tabs[0];
  const tabX = (i) => on[2] + (i + 0.5) * (on[3] / N);
  /* Where each signal turns. A wire going right turns above every wire to its
     left that also goes right; a wire going left turns above every wire to its
     right that also goes left. So no wire crosses or runs along another, on
     either group's tab and any number of motors. Each side shares the band. */
  const right = [], left = [];
  for (let i = 0; i < N; i++) if (chX(i) > tabX(i)) right.push(i); else if (chX(i) < tabX(i)) left.unshift(i);
  const level = new Array(N).fill(TURN_LO);
  for (const side of [right, left]) {
    const step = Math.min(8, (TURN_LO - TURN_HI) / Math.max(1, side.length - 1));
    side.forEach((i, rank) => { level[i] = TURN_LO - step * rank; });
  }
  const ys = (i) => level[i];
  let start = 0;
  const escs = wiring.escBoards.map((k, b) => { const e = { b, k, from: start }; start += k; return e; });
  const m = wiring.module, senseColour = m.ok === false ? SC.caution : SC.muted;
  /* The bus is drawn in the gaps: from the module to the first ESC, and from each ESC to the next. */
  const busPath = escs.map(({ from }, b) => `M${b ? r1(ROW_X0 + from * u - 6) : 186} ${ESC_Y + 25} H${r1(ROW_X0 + from * u + 6)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} 395`} width="100%" role="img" data-fe-wiring="" aria-label={wiring.aria} style={{ display: "block", fontFamily: SANS }}>
      {/* peripherals, drawn: the design chooses none */}
      {wiring.peripherals.map(([name, port], k) => [name, port, 32 + 48 * k]).map(([name, port, y]) => (
        <g key={name} data-fe-peripheral={name}>
          <rect x={16} y={y - 16} width={170} height={32} rx={6} fill={SC.panel} stroke={SC.border} />
          <Label x={101} y={y + 4} c={SC.text}>{name}</Label>
          <line x1={186} y1={y} x2={FC.x} y2={y} stroke={SC.muted} strokeWidth={1.5} />
          <Label x={FC.x - 6} y={y - 5} a="end" size={10}>{port}</Label>
        </g>
      ))}
      {/* the flight controller */}
      <rect x={FC.x} y={FC.y} width={FC.w} height={FC.h} rx={8} fill={SC.panel} stroke={SC.text} strokeWidth={1.5} data-fe-board={board.label} />
      <Label x={FC.x + FC.w / 2} y={FC.y + 22} c={SC.text} w={700} size={13}>{board.boxLabel}</Label>
      <Label x={FC.x + FC.w / 2} y={FC.y + 42} c={SC.text} mono size={11}>{`FMU · ${board.fmu}`}</Label>
      <Label x={FC.x + FC.w / 2} y={FC.y + 58} c={SC.text} mono size={11}>{board.io ? `IO · ${board.io}` : board.hasIO === false ? "no IO processor" : "IO processor · not stated"}</Label>
      <Label x={FC.x + FC.w / 2} y={FC.y + 78} size={11}>{board.sensors.join("  ·  ")}</Label>
      {m.to && <Label x={FC.x + 8} y={FC.y + FC.h - 38} a="start" size={10}>{m.to}</Label>}
      {tabs.map(([k, name, x, w]) => (
        <g key={name} data-fe-tab={k || "unstated"} data-fe-active={k === on[0] ? "yes" : "no"}>
          <rect x={x} y={FC.y + FC.h - 30} width={w} height={26} rx={4} fill={k === on[0] && board.group ? signal() : "none"} fillOpacity={0.18}
            stroke={k === on[0] && board.group ? signal() : SC.border} strokeWidth={k === on[0] ? 2 : 1} />
          <Label x={x + w / 2} y={FC.y + FC.h - 12} c={SC.text} size={11} w={k === on[0] ? 700 : 400}>{name}</Label>
        </g>
      ))}
      {/* the readings: from the module to the board */}
      {m.to ? (
        <g data-fe-sense={m.kind} data-fe-sense-ok={m.ok === false ? "no" : "yes"}>
          <path d={`M160 ${ESC_Y} V${SENSE_Y} H306 V${FC.y + FC.h}`} fill="none" stroke={senseColour} strokeWidth={1.5} strokeDasharray="5 4" />
          <Label x={FC.x - 6} y={SENSE_Y - 6} a="end" size={10} c={m.ok === false ? SC.caution : SC.muted}>{wiring.senseLabel}</Label>
        </g>
      ) : <Label x={101} y={ESC_Y - 8} size={10}>{wiring.senseLabel}</Label>}
      {/* the signals, one per motor */}
      {Array.from({ length: N }, (_, i) => (
        <path key={i} data-fe-signal={i + 1} d={`M${r1(tabX(i))} ${FC.y + FC.h - 4} V${r1(ys(i))} H${r1(chX(i))} V${ESC_Y}`}
          fill="none" stroke={signal()} strokeWidth={2} />
      ))}
      <Label x={W - 12} y={FC.y + FC.h - 12} a="end" size={10}>{wiring.signalNote}</Label>
      {/* the power: pack, module, bus */}
      <rect x={16} y={ESC_Y} width={170} height={ESC_H} rx={6} fill={SC.panel} stroke={SC.border} data-fe-module={m.label} />
      <Label x={101} y={ESC_Y + 22} c={SC.text} size={11}>power module</Label>
      <Label x={101} y={ESC_Y + 38} size={10}>{m.label.length > 26 ? `${m.label.slice(0, 25)}…` : m.label}</Label>
      <rect x={36} y={330} width={130} height={44} rx={6} fill={SC.panel} stroke={SC.border} />
      <Label x={101} y={357} c={SC.text}>pack</Label>
      <line x1={101} y1={330} x2={101} y2={ESC_Y + ESC_H} stroke={power()} strokeWidth={4} />
      <path d={busPath} fill="none" stroke={power()} strokeWidth={4} data-fe-bus="" />
      <Label x={197} y={ESC_Y + 44} a="middle" size={10}>bus</Label>
      {/* the speed controllers and their motors */}
      {escs.map(({ b, k, from }) => (
        <g key={b} data-fe-esc={b + 1} data-fe-channels={k}>
          <rect x={r1(ROW_X0 + from * u + 6)} y={ESC_Y} width={r1(k * u - 12)} height={ESC_H} rx={6} fill={SC.panel} stroke={SC.text} />
          <Label x={r1(ROW_X0 + (from + k / 2) * u)} y={ESC_Y + 30} c={SC.text} size={11}>{k > 1 ? `${k}-in-1 ESC` : "ESC"}</Label>
        </g>
      ))}
      {Array.from({ length: N }, (_, i) => {
        const x = chX(i), r = Math.min(18, u / 3);
        return (
          <g key={i} data-fe-motor={i + 1}>
            {[-6, 0, 6].map((dx) => <line key={dx} x1={r1(x + dx)} y1={ESC_Y + ESC_H} x2={r1(x + dx)} y2={r1(MOTOR_Y - r + 2)} stroke={SC.muted} strokeWidth={1.5} />)}
            <circle cx={r1(x)} cy={MOTOR_Y} r={r1(r)} fill={SC.panel} stroke={SC.text} />
            <Label x={r1(x)} y={MOTOR_Y + 4} c={SC.text} size={10}>{`M${i + 1}`}</Label>
          </g>
        );
      })}
      <Label x={W - 12} y={388} a="end" size={10}>three phase leads to each motor · power drawn thick, signals thin, readings dashed</Label>
    </svg>
  );
}

/* ── The command on the wire ── */
const FX0 = 40, FX1 = 960;
function DshotFrame({ f }) {
  const w = (FX1 - FX0) / 16, hi = 44, lo = 100;
  const x = (i) => FX0 + i * w;
  const path = f.bits.map((b, i) => `L${r1(x(i))} ${lo} L${r1(x(i))} ${hi} L${r1(x(i) + (b ? DSHOT.high1 : DSHOT.high0) * w)} ${hi} L${r1(x(i) + (b ? DSHOT.high1 : DSHOT.high0) * w)} ${lo}`).join(" ");
  const L = f.labels, pwmW = FX1 - FX0 - 130, frameW = Math.max(1, pwmW * (f.frameUs / f.pwmUs));
  return (
    <svg viewBox={`0 0 ${W} 215`} width="100%" role="img" data-fe-frame="dshot"
      aria-label={L.aria}
      style={{ display: "block", fontFamily: SANS }}>
      {f.fields.map((fd) => (
        <g key={fd.key} data-fe-field={fd.key}>
          <rect x={r1(x(fd.from) + 2)} y={22} width={r1((fd.to - fd.from) * w - 4)} height={8} rx={3} fill={PHC[fd.slot]} />
          <Label x={r1(x(fd.from) + ((fd.to - fd.from) * w) / 2)} y={16} c={SC.text} size={11}>{L.fields[fd.key]}</Label>
        </g>
      ))}
      {f.bits.map((b, i) => <line key={i} x1={r1(x(i))} y1={hi - 6} x2={r1(x(i))} y2={lo + 6} stroke={SC.border} strokeDasharray="2 3" />)}
      <path d={`M${FX0} ${lo} ${path} L${FX1} ${lo}`} fill="none" stroke={SC.text} strokeWidth={2} data-fe-wave="" />
      {f.bits.map((b, i) => (
        <g key={i} data-fe-bit={i} data-fe-bit-value={b} data-fe-high={(b ? DSHOT.high1 : DSHOT.high0) * w}>
          <Label x={r1(x(i) + w / 2)} y={120} c={SC.text} mono size={12}>{b}</Label>
        </g>
      ))}
      <Label x={FX0} y={138} a="start" mono size={10}>{L.start}</Label>
      <Label x={FX1} y={138} a="end" mono size={10}>{L.end}</Label>
      <Label x={(FX0 + FX1) / 2} y={138} size={10}>{L.timing}</Label>
      <g data-fe-scale="">
        <Label x={FX0} y={164} a="start" size={11} c={SC.text}>{L.scale}</Label>
        <rect x={FX0} y={172} width={r1(pwmW)} height={12} rx={2} fill={SC.muted} fillOpacity={0.45} data-fe-scale-pwm={r1(pwmW)} />
        <rect x={FX0} y={190} width={r1(frameW)} height={12} rx={1} fill={SC.text} data-fe-scale-dshot={r1(frameW)} />
        <Label x={FX0 + pwmW + 8} y={182} a="start" mono size={10} c={SC.text}>{L.pwm}</Label>
        <Label x={FX0 + frameW + 8} y={200} a="start" mono size={10} c={SC.text}>{L.dshot}</Label>
      </g>
    </svg>
  );
}
function PwmFrame({ f }) {
  const k = (FX1 - FX0) / f.periodUs, hi = 40, lo = 96, xp = FX0 + f.pulseUs * k, L = f.labels;
  return (
    <svg viewBox={`0 0 ${W} 150`} width="100%" role="img" data-fe-frame="pwm" aria-label={L.aria}
      style={{ display: "block", fontFamily: SANS }}>
      {/* The command's range as a strip above the wave, clear of the pulse's label. */}
      <rect x={r1(FX0 + f.minUs * k)} y={hi - 12} width={r1((f.maxUs - f.minUs) * k)} height={6} rx={2} fill={PHC[2]} fillOpacity={0.55} data-fe-range="" />
      <Label x={r1(FX0 + ((f.minUs + f.maxUs) / 2) * k)} y={hi - 18} size={10}>{L.range}</Label>
      <path d={`M${FX0} ${lo} L${FX0} ${hi} L${r1(xp)} ${hi} L${r1(xp)} ${lo} L${FX1} ${lo}`} fill="none" stroke={SC.text} strokeWidth={2} data-fe-wave="" data-fe-pulse={r1(xp - FX0)} />
      <Label x={r1(xp + 6)} y={hi + 14} a="start" mono size={11} c={SC.text}>{L.pulse}</Label>
      <Label x={FX0} y={118} a="start" mono size={10}>{L.start}</Label>
      <Label x={FX1} y={118} a="end" mono size={10}>{L.end}</Label>
      <Label x={(FX0 + FX1) / 2} y={140} size={10}>{L.note}</Label>
    </svg>
  );
}

export function FlightElectronicsView({ design, initial }) {
  const [st, setSt] = useState({ ...ELEC_DEFAULTS, ...(initial ?? {}) });
  const plan = useMemo(() => electronicsPlan(design, st), [design, st]);
  const set = (key) => (val) => setSt((s) => ({ ...s, [key]: val }));
  if (!plan.ready) {
    return (
      <Panel title={ELEC_TITLE} onSave={false}>
        <div data-fe-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const head = (t) => <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{t}</div>;
  const box = { background: SC.inset, borderRadius: 10, padding: S.md };
  const f = plan.frame;
  return (
    <Panel title={ELEC_TITLE} onSave={false}>
      <div data-fe-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-fe-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div data-fe-headline="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.headline}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-fe-settings="">
          <Choice label="Flight controller" values={plan.boards} value={plan.settings.board} set={set("board")} />
          <Choice label="Throttle protocol" values={plan.protocols} value={plan.settings.protocol} set={set("protocol")} />
        </div>
        <div style={box}>
          {head(`${plan.board.label} · ${plan.wiring.motors} motors · ${plan.wiring.esc}`)}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Wiring plan={plan} /></div></div>
        </div>
        <div style={box} data-fe-command="">
          {head(f.kind === "dshot" ? `The throttle command at the sized hover · one ${f.protocol} frame` : "The throttle command at the sized hover · one PWM period")}
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}>{f.kind === "dshot" ? <DshotFrame f={f} /> : <PwmFrame f={f} />}</div></div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: S.md }}>
          <div>
            {head("What it rests on")}
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }} data-fe-facts="">
              <tbody>
                {plan.facts.map((x) => (
                  <tr key={x.key} data-fe-fact={x.key} data-fe-basis={x.basis} style={{ borderTop: `1px solid ${SC.border}` }}>
                    <td style={{ padding: "5px 6px 5px 0", color: SC.text, verticalAlign: "top" }}>
                      <b>{x.label}</b><span style={{ color: SC.muted }}>{` · ${x.basis}: ${x.how}`}</span>
                    </td>
                    <td style={{ padding: "5px 0", color: SC.text, fontFamily: MONO, textAlign: "right", verticalAlign: "top", maxWidth: 220 }}>{x.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            {head("Notes")}
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: T.label, color: SC.text, lineHeight: 1.5 }} data-fe-notes="">
              {plan.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </Panel>
  );
}
