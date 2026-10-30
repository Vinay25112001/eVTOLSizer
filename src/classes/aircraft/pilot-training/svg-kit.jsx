/* =====================================================================
   PILOT TRAINING SVG KIT — drawing pieces every module's figures share
   =====================================================================
   An arrow and a small chart frame. Figures stay plain inline SVG with a
   viewBox, so they scale to the column and render on the server; colours
   are read from SC at render time, never captured at import, because the
   theme re-points SC.
   ===================================================================== */
import { SC } from "../../../lib/theme.js";
import { MONO, SANS, T } from "../../../ui/tokens.js";

export const svgStyle = { width: "100%", height: "auto", display: "block", fontFamily: SANS };
export const rad = (d) => d * Math.PI / 180;
export const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "—");

export function Arrow({ x1, y1, x2, y2, color, width = 2, head = 8, dash }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const hx = (s) => x2 - head * Math.cos(a + s * 0.45), hy = (s) => y2 - head * Math.sin(a + s * 0.45);
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={width} strokeDasharray={dash} />
      <path d={`M${x2},${y2} L${hx(1)},${hy(1)} L${hx(-1)},${hy(-1)} Z`} fill={color} />
    </g>
  );
}

/* Generic small chart frame: x/y ranges, a curve, markers (label to the
   upper right, or { anchor: "end", dy } to place it), one point.
   `xMin`/`yMin` default to 0; `extra` adds further curves, each
   { curve, color, dash, label, labelAt }, labelled just below the curve
   at fraction `labelAt` of its drawn length (default: the right end). */
export function MiniChart({ title, xLabel, yLabel, xMax, yMax, xMin = 0, yMin = 0, curve, extra = [], marks = [], point, ticksX, ticksY,
                            color = SC.advisory, height = 190, tickLabel = (t) => t }) {
  const W = 400, H = height, L = 44, R = 14, Tp = 22, B = 34;
  const X = (x) => L + (W - L - R) * (x - xMin) / (xMax - xMin), Y = (y) => H - B - (H - Tp - B) * (y - yMin) / (yMax - yMin);
  const path = (pts) => pts.filter(([, y]) => y !== null && y <= yMax + (yMax - yMin) * 0.02).map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={title}>
      <text x={L} y={14} fill={SC.muted} fontSize={T.label}>{title}</text>
      {ticksY.map((t) => (<g key={`y${t}`}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={SC.dim} strokeWidth={0.6} />
        <text x={L - 6} y={Y(t) + 3} textAnchor="end" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{t}</text></g>))}
      {ticksX.map((t) => (<text key={`x${t}`} x={X(t)} y={H - B + 14} textAnchor="middle" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{tickLabel(t)}</text>))}
      <line x1={L} x2={W - R} y1={Y(yMin)} y2={Y(yMin)} stroke={SC.border} />
      <line x1={L} x2={L} y1={Tp} y2={Y(yMin)} stroke={SC.border} />
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fill={SC.muted} fontSize={T.micro}>{xLabel}</text>
      <text x={10} y={(Tp + H - B) / 2} fill={SC.muted} fontSize={T.micro} transform={`rotate(-90 10 ${(Tp + H - B) / 2})`} textAnchor="middle">{yLabel}</text>
      {extra.map((e) => {
        const shown = e.curve.filter(([, y]) => y !== null && y <= yMax);
        const at = shown[Math.round((shown.length - 1) * (e.labelAt ?? 1))];
        return (<g key={e.label}><path d={path(e.curve)} fill="none" stroke={e.color} strokeWidth={1.5} strokeDasharray={e.dash} />
          {at && <text x={X(at[0]) + (e.labelAt === undefined ? -4 : 4)} y={Y(at[1]) + 14} textAnchor={e.labelAt === undefined ? "end" : "start"} fill={e.color} fontSize={T.micro}>{e.label}</text>}</g>);
      })}
      <path d={path(curve)} fill="none" stroke={color} strokeWidth={2} />
      {marks.map((m) => m.y !== null && (
        <g key={m.label}><circle cx={X(m.x)} cy={Y(m.y)} r={3} fill={SC.subtle} />
          <text x={X(m.x) + (m.anchor === "end" ? -6 : 5)} y={Y(m.y) + (m.dy ?? -5)} textAnchor={m.anchor ?? "start"} fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{m.label}</text></g>))}
      {point && point.y !== null && point.y <= yMax && (
        <g><line x1={X(point.x)} x2={X(point.x)} y1={Y(yMin)} y2={Y(point.y)} stroke={SC.caution} strokeDasharray="3 3" />
          <circle cx={X(point.x)} cy={Y(point.y)} r={6} fill={SC.caution} stroke={SC.bg} strokeWidth={2} /></g>)}
    </svg>
  );
}
