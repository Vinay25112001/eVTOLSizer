/* =====================================================================
   DRONE COAXIAL PAIR — the panel (drone Build tab, below the electronics)
   =====================================================================
   One arm of a coaxial frame from the side, to scale: the two discs at
   the airframe's spacing, the upper rotor's wake contracted to half the
   disc area by the lower one (the momentum model's assumption), and the
   flow at the sized hover as arrows whose lengths are the velocities.
   Below it, the power the pair needs against the thrust split, beside the
   one measured pair. Every number, sentence and colour slot comes from
   coaxial-pair.js; nothing here works a figure out but the layout.

   Analysis only: the sizing does not change.
   ===================================================================== */
import { useMemo, useState } from "react";
import { SC, PHC } from "../../../lib/theme.js";
import { T, S, MONO, SANS } from "../../../ui/tokens.js";
import { Panel } from "../../../ui/primitives.jsx";
import { useUnitSystem } from "../../../lib/unit-system.jsx";
import { coaxialPairPlan, COAX_TITLE, COAX_DEFAULTS } from "./coaxial-pair.js";

const COND = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
const ACC = "#F2B23A", ACC_INK = "#1A1405";

function chip(on) {
  return { padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
    background: on ? ACC : "transparent", color: on ? ACC_INK : SC.text, border: `1px solid ${on ? ACC : SC.border}` };
}
function Choice({ label, values, value, set }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span style={{ fontSize: T.micro, color: SC.muted, marginRight: 2 }}>{label}</span>
      {values.map(([k, name]) => (
        <button key={k} type="button" aria-pressed={value === k} data-cx-choice={label} onClick={() => set(k)} style={chip(value === k)}>{name}</button>
      ))}
    </div>
  );
}
const Label = ({ x, y, a = "start", c = SC.muted, size = 12, w = 400, mono = false, children }) => (
  <text x={x} y={y} fontSize={size} fill={c} textAnchor={a} fontFamily={mono ? MONO : SANS} fontWeight={w}>{children}</text>
);
const r1 = (v) => Math.round(v * 10) / 10;

/* Labels in a column, nudged apart so no two are closer than `gap` px, in their order. */
function spread(items, gap, lo, hi) {
  const s = [...items].sort((p, q) => p.y - q.y);
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i].y = s[i - 1].y + gap;
  const over = s.length ? s[s.length - 1].y - hi : 0;
  if (over > 0) for (const x of s) x.y -= over;
  for (let i = 0; i < s.length; i++) if (s[i].y < lo + i * gap) s[i].y = lo + i * gap;
  return s;
}

function Arrow({ x, y0, len, colour, k }) {
  const y1 = y0 + len, h = Math.min(8, len * 0.45);
  return (
    <g data-cx-arrow={k} data-cx-len={r1(len)}>
      <path d={`M${r1(x)} ${r1(y0)}V${r1(y1 - h)}`} stroke={colour} strokeWidth={2.5} fill="none" />
      <path d={`M${r1(x - 5)} ${r1(y1 - h)}L${r1(x)} ${r1(y1)}L${r1(x + 5)} ${r1(y1 - h)}Z`} fill={colour} />
    </g>
  );
}

/* ── One arm, side view ── */
const WW = 1000, X0 = 360, RPX = 170, Y_UP = 100, ARROW_MAX = 88;
function Wake({ plan }) {
  const { pair, flow, labels, colour } = plan;
  /* To scale: the spacing in the discs' own px per metre. */
  const pxPerM = RPX / pair.R, zPx = pair.spacingM * pxPerM, yLo = Y_UP + zPx;
  const rCore = RPX / Math.SQRT2, rFar = RPX * Math.sqrt(flow.farAreaFraction), yFar = yLo + 1.15 * RPX;
  const H = yFar + 34;
  const vMax = Math.max(flow.core, flow.wLo, flow.uUp), L = (v) => Math.max(6, (ARROW_MAX * v) / vMax);
  const core = PHC[colour.wake], outer = SC.muted, ink = SC.text, line = SC.muted;
  /* A streamtube edge from (r0, y0) to (r1, y1), contracting fast near its start as a rotor wake does. */
  const tube = (r0, y0, r1v, y1, side) => {
    const s = side, xa = X0 + s * r0, xb = X0 + s * r1v, ym = y0 + (y1 - y0) * 0.35;
    return `M${r1(xa)} ${r1(y0)}Q${r1(xb)} ${r1(ym)} ${r1(xb)} ${r1(y1)}`;
  };
  const right = X0 + RPX + 34;
  /* The arrows, in the right half of the tube; each label sits in the column to the right, a leader from its arrow. */
  const AR = {
    /* The upper rotor's inflow arrives at its disc from above; the rest leave the lower disc. */
    uUp: { x: X0 + RPX * 0.5, y0: Y_UP - 6 - L(flow.uUp), len: L(flow.uUp), c: core },
    core: { x: X0 + RPX * 0.38, y0: yLo + 6, len: L(flow.core), c: core },
    outer: { x: X0 + RPX * 0.86, y0: yLo + 6, len: L(flow.uLo), c: outer },
    far: { x: X0 + RPX * 0.3, y0: yFar - 4 - L(flow.wLo), len: L(flow.wLo), c: line },
  };
  const mid = (k) => AR[k].y0 + AR[k].len / 2;
  const tags = spread([
    { k: "up", y: Y_UP + 4, t: labels.up, c: ink, w: 600 },
    { k: "uUp", y: mid("uUp") + 4, t: labels.uUp, c: line, lead: "uUp" },
    { k: "lo", y: yLo + 4, t: labels.lo, c: ink, w: 600 },
    { k: "outer", y: mid("outer") + 22, t: labels.outer, c: line, lead: "outer" },
    { k: "core", y: mid("core") + 4, t: labels.core, c: line, lead: "core" },
    { k: "far", y: mid("far") + 4, t: labels.far, c: line, lead: "far" },
  ], 16, 14, H - 6);
  return (
    <svg viewBox={`0 0 ${WW} ${r1(H)}`} width="100%" role="img" data-cx-wake=""
      aria-label={`One arm from the side: ${labels.up}, ${labels.lo}, ${labels.spacing}; ${labels.core}; ${labels.far}`}>
      {/* The disc's diameter, above it. */}
      <path d={`M${X0 - RPX} ${Y_UP - 58}H${X0 + RPX}`} stroke={line} strokeWidth={1} data-cx-dim="disc" />
      <path d={`M${X0 - RPX} ${Y_UP - 64}V${Y_UP - 52}M${X0 + RPX} ${Y_UP - 64}V${Y_UP - 52}`} stroke={line} strokeWidth={1} />
      <Label x={X0} y={Y_UP - 64} a="middle">{labels.disc}</Label>
      {/* The spacing, to the left. */}
      <path d={`M${X0 - RPX - 26} ${Y_UP}V${r1(yLo)}`} stroke={line} strokeWidth={1} data-cx-dim="spacing" data-cx-zpx={r1(zPx)} />
      <path d={`M${X0 - RPX - 32} ${Y_UP}H${X0 - RPX - 20}M${X0 - RPX - 32} ${r1(yLo)}H${X0 - RPX - 20}`} stroke={line} strokeWidth={1} />
      <Label x={X0 - RPX - 38} y={r1((Y_UP + yLo) / 2 + 4)} a="end">{labels.spacing}</Label>
      {/* The upper wake, contracting to R/√2 by the lower disc, and the combined wake below it. */}
      {[-1, 1].map((s) => <path key={`u${s}`} d={tube(RPX, Y_UP, rCore, yLo, s)} stroke={core} strokeWidth={1.5} fill="none" data-cx-tube="upper" data-cx-r1={r1(rCore)} />)}
      {[-1, 1].map((s) => <path key={`f${s}`} d={tube(RPX, yLo, rFar, yFar, s)} stroke={line} strokeWidth={1.5} strokeDasharray="5 4" fill="none" data-cx-tube="far" data-cx-r1={r1(rFar)} />)}
      {/* The lower disc: its inner half in the upper wake, its outer ring in still air. */}
      <rect x={r1(X0 - RPX)} y={r1(yLo - 3)} width={r1(RPX - rCore)} height={6} fill={outer} data-cx-zone="outer" />
      <rect x={r1(X0 + rCore)} y={r1(yLo - 3)} width={r1(RPX - rCore)} height={6} fill={outer} />
      <rect x={r1(X0 - rCore)} y={r1(yLo - 3)} width={r1(2 * rCore)} height={6} fill={core} data-cx-zone="core" data-cx-w={r1(2 * rCore)} />
      <rect x={X0 - RPX} y={Y_UP - 3} width={2 * RPX} height={6} fill={ink} data-cx-disc="up" data-cx-w={2 * RPX} />
      {/* Hubs and the shaft. */}
      <path d={`M${X0} ${Y_UP - 10}V${r1(yLo + 10)}`} stroke={ink} strokeWidth={3} />
      <rect x={X0 - 9} y={Y_UP - 14} width={18} height={10} rx={2} fill={ink} />
      <rect x={X0 - 9} y={r1(yLo + 4)} width={18} height={10} rx={2} fill={ink} />
      {/* The flow, arrows to scale with the velocities. */}
      {Object.entries(AR).map(([k, a]) => <Arrow key={k} k={k} x={a.x} y0={a.y0} len={a.len} colour={a.c} />)}
      {tags.filter((g) => g.lead).map((g) => (
        <path key={`l${g.k}`} d={`M${r1(AR[g.lead].x + 8)} ${r1(mid(g.lead))}L${r1(right - 6)} ${r1(g.y - 4)}`} stroke={line} strokeWidth={0.75} strokeOpacity={0.7} fill="none" data-cx-leader={g.k} />
      ))}
      {tags.map((g) => <Label key={g.k} x={right} y={r1(g.y)} c={g.c} w={g.w ?? 400}>{g.t}</Label>)}
    </svg>
  );
}

/* ── The power ratio against the split ── */
const CW = 1000, PX0 = 70, PX1 = 700, PY0 = 24, PY1 = 254, CH = 300;
/* The curves' key, outside the drawing's scroll box so it wraps with the panel on a narrow page. */
function CurveLegend({ plan }) {
  return (
    <div style={{ display: "flex", gap: S.md, flexWrap: "wrap", fontSize: T.label, color: SC.text, marginBottom: 4 }} data-cx-legend="">
      {plan.series.map((s) => (
        <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 18, height: 2, background: PHC[plan.colour[s.key]], display: "inline-block" }} />{s.name}
        </span>
      ))}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <span style={{ width: 18, borderTop: `2px dashed ${SC.muted}`, display: "inline-block" }} />{plan.legendMeasured}
      </span>
    </div>
  );
}

function Curve({ plan }) {
  const [hover, setHover] = useState(null);
  const { curve, markers, references, colour, axis } = plan;
  const aMax = curve[curve.length - 1].a;
  const sx = (a) => PX0 + ((PX1 - PX0) * a) / aMax, sy = (v) => PY1 - ((PY1 - PY0) * (v - axis.yMin)) / (axis.yMax - axis.yMin);
  const path = (key) => curve.map((p, i) => `${i ? "L" : "M"}${r1(sx(p.a))} ${r1(sy(p[key]))}`).join("");
  const series = plan.series.map((s) => ({ ...s, c: PHC[colour[s.key]] }));
  const last = curve[curve.length - 1];
  const ends = spread([
    ...series.map((s) => ({ k: s.key, y: sy(last[s.key]) + 4, t: s.short, c: SC.text })),
    ...references.map((r) => ({ k: r.key, y: sy(r.value) + 4, t: r.label, c: SC.muted })),
  ], 15, PY0 + 4, PY1);
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * CW;
    const i = Math.round(((x - PX0) / (PX1 - PX0)) * (curve.length - 1));
    setHover(i >= 0 && i < curve.length ? i : null);
  };
  const hp = hover != null ? curve[hover] : null;
  return (
    <div>
      <svg viewBox={`0 0 ${CW} ${CH}`} width="100%" role="img" data-cx-chart="" onMouseMove={move} onMouseLeave={() => setHover(null)}
        aria-label={plan.chartLabel}>
        {axis.yTicks.map((t) => (
          <g key={t.label}>
            <path d={`M${PX0} ${r1(sy(t.v))}H${PX1}`} stroke={SC.border} strokeWidth={1} />
            <Label x={PX0 - 8} y={r1(sy(t.v) + 4)} a="end">{t.label}</Label>
          </g>
        ))}
        {axis.xTicks.map((t) => <Label key={t.label} x={r1(sx(t.v))} y={PY1 + 18} a="middle">{t.label}</Label>)}
        <Label x={(PX0 + PX1) / 2} y={PY1 + 38} a="middle" c={SC.text}>{axis.xLabel}</Label>
        {references.map((r) => <path key={r.key} d={`M${PX0} ${r1(sy(r.value))}H${PX1}`} stroke={SC.muted} strokeWidth={1.5} strokeDasharray="6 4" data-cx-ref={r.key} data-cx-y={r1(sy(r.value))} />)}
        {series.map((s) => <path key={s.key} d={path(s.key)} stroke={s.c} strokeWidth={2} fill="none" data-cx-series={s.key} />)}
        {markers.map((m) => series.map((s) => (
          <circle key={`${m.key}${s.key}`} cx={r1(sx(m.a))} cy={r1(sy(m[s.key]))} r={5} fill={m.on ? s.c : SC.inset} stroke={m.on ? SC.inset : s.c} strokeWidth={2}
            data-cx-marker={m.key} data-cx-on={m.on ? "1" : "0"} data-cx-of={s.key} />
        )))}
        {/* The two splits named at the foot of the plot, each on a drop line from its markers; the lower split's name
            runs left of its line, the higher one's right, so the two never meet. */}
        {[...markers].sort((p, q) => p.a - q.a).map((m, i) => (
          <g key={m.key} data-cx-split={m.key}>
            <path d={`M${r1(sx(m.a))} ${r1(Math.max(sy(m.kappa), sy(m.pair)) + 7)}V${PY1 - 4}`} stroke={SC.muted} strokeWidth={1} strokeDasharray="2 3" />
            <Label x={r1(sx(m.a) + (i === 0 ? -5 : 5))} y={PY1 - 8} a={i === 0 ? "end" : "start"} c={m.on ? SC.text : SC.muted} w={m.on ? 600 : 400}>{m.label}</Label>
          </g>
        ))}
        {ends.map((g) => <Label key={g.k} x={PX1 + 10} y={r1(g.y)} c={g.c}>{g.t}</Label>)}
        {hp && (
          <g data-cx-hover="" pointerEvents="none">
            <path d={`M${r1(sx(hp.a))} ${PY0}V${PY1}`} stroke={SC.muted} strokeWidth={1} />
            {series.map((s) => <circle key={s.key} cx={r1(sx(hp.a))} cy={r1(sy(hp[s.key]))} r={4} fill={s.c} stroke={SC.inset} strokeWidth={2} />)}
            <g transform={`translate(${r1(Math.min(sx(hp.a) + 10, PX1 - 200))} ${PY0 + 4})`}>
              <rect width={190} height={52} rx={6} fill={SC.panelSolid} stroke={SC.border} />
              {hp.tip.map((t, i) => <Label key={i} x={10} y={18 + 15 * i} c={SC.text} w={i ? 400 : 600}>{t}</Label>)}
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}

export function CoaxialPairView({ design, airframe, initial }) {
  const { system } = useUnitSystem();
  const [st, setSt] = useState({ ...COAX_DEFAULTS, ...(initial ?? {}) });
  const plan = useMemo(() => coaxialPairPlan(design, airframe, st, system), [design, airframe, st, system]);
  const set = (key) => (val) => setSt((s) => ({ ...s, [key]: val }));
  if (!plan.ready) {
    return (
      <Panel title={COAX_TITLE} onSave={false}>
        <div data-cx-notice={plan.kind} style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>{plan.text}</div>
      </Panel>
    );
  }
  const head = (t) => <div style={{ fontFamily: COND, fontSize: T.body, textTransform: "uppercase", letterSpacing: "0.06em", color: SC.text, paddingBottom: 4 }}>{t}</div>;
  const box = { background: SC.inset, borderRadius: 10, padding: S.md };
  return (
    <Panel title={COAX_TITLE} onSave={false}>
      <div data-cx-view="" style={{ display: "flex", flexDirection: "column", gap: S.md }}>
        <div data-cx-caveat="" role="note"
          style={{ fontSize: T.body, lineHeight: 1.55, color: SC.text, background: SC.inset, borderLeft: `3px solid ${SC.caution}`, borderRadius: 6, padding: "8px 12px" }}>
          <b style={{ color: SC.caution }}>⚠ </b>{plan.caveat}
        </div>
        <div data-cx-headline="" style={{ fontFamily: COND, fontSize: T.lead, fontWeight: 700, color: SC.text, lineHeight: 1.15 }}>{plan.headline}</div>
        <div data-cx-settings=""><Choice label="Thrust split" values={plan.splits} value={plan.settings.split} set={set("split")} /></div>
        <div style={box}>
          {head(`One arm from the side, to scale · ${plan.pair.turn} · the flow at the sized hover`)}
          <div style={{ display: "flex", gap: S.md, flexWrap: "wrap", fontSize: T.label, color: SC.text, marginBottom: 4 }} data-cx-wake-legend="">
            {plan.wakeLegend.map((k) => (
              <span key={k.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={k.key === "far" ? { width: 18, borderTop: `2px dashed ${SC.muted}`, display: "inline-block" }
                  : { width: 18, height: 6, background: k.key === "wake" ? PHC[plan.colour.wake] : SC.muted, display: "inline-block" }} />{k.text}
              </span>
            ))}
          </div>
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Wake plan={plan} /></div></div>
        </div>
        <div style={box} data-cx-curve="">
          {head("The pair's power against the thrust split · momentum theory, and the one measured pair")}
          <CurveLegend plan={plan} />
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 760 }}><Curve plan={plan} /></div></div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: S.md }}>
          <div>
            {head("What it rests on")}
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: T.label }} data-cx-facts="">
              <tbody>
                {plan.facts.map((x) => (
                  <tr key={x.key} data-cx-fact={x.key} data-cx-basis={x.basis} style={{ borderTop: `1px solid ${SC.border}` }}>
                    <td style={{ padding: "5px 6px 5px 0", color: SC.text, verticalAlign: "top" }}>
                      <b>{x.label}</b><span style={{ color: SC.muted }}>{` · ${x.basis}: ${x.how}`}</span>
                    </td>
                    <td style={{ padding: "5px 0", color: SC.text, fontFamily: MONO, textAlign: "right", verticalAlign: "top", minWidth: 170, maxWidth: 240 }}>{x.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            {head("Notes")}
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: T.label, color: SC.text, lineHeight: 1.5 }} data-cx-notes="">
              {plan.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </Panel>
  );
}
