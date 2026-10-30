/* =====================================================================
   MODULE 1 FIGURES — original SVG, drawn from the physics, no library
   =====================================================================
   Every figure takes the numbers it shows as props and draws nothing it
   was not given; the arithmetic is in ../../physics.js. All are inline
   SVG with a viewBox, so they scale to the column and render on the
   server (the studio render gate draws them to static markup).
   ===================================================================== */
import { SC } from "../../../../../lib/theme.js";
import { MONO, SANS, T } from "../../../../../ui/tokens.js";
import { illustrativeCl, ILLUSTRATIVE_CRITICAL_AOA_DEG, loadFactorFromBank, stallBoundaryLoadFactor } from "../../physics.js";

const svgStyle = { width: "100%", height: "auto", display: "block", fontFamily: SANS };
const rad = (d) => d * Math.PI / 180;
const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "—");

function Arrow({ x1, y1, x2, y2, color, width = 2, head = 8, dash }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const hx = (s) => x2 - head * Math.cos(a + s * 0.45), hy = (s) => y2 - head * Math.sin(a + s * 0.45);
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={width} strokeDasharray={dash} />
      <path d={`M${x2},${y2} L${hx(1)},${hy(1)} L${hx(-1)},${hy(-1)} Z`} fill={color} />
    </g>
  );
}

/* A cambered section, chord along +x from (0,0) to (1,0), scaled. */
const AIRFOIL = (() => {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const x = 1 - i / 24; pts.push([x, 0.12 * Math.sqrt(x) * (1 - x) * 2.2 + 0.02 * Math.sin(Math.PI * x)]); }
  for (let i = 1; i <= 24; i++) { const x = i / 24; pts.push([x, -0.05 * Math.sqrt(x) * (1 - x) * 2.2 + 0.02 * Math.sin(Math.PI * x)]); }
  return pts;
})();

/* Figure 1: the section at an angle of attack to a horizontal relative
   wind, with its chord line, the AOA arc and a lift vector sized by the
   illustrative CL. */
export function AoaFigure({ aoaDeg }) {
  const cl = illustrativeCl(aoaDeg);
  const stalled = aoaDeg > ILLUSTRATIVE_CRITICAL_AOA_DEG;
  const W = 420, H = 230, cx = 150, cy = 140, chord = 200;
  const a = rad(aoaDeg);
  /* rotate nose-up: leading edge at (cx,cy), trailing edge down and aft */
  const P = ([x, y]) => [cx + chord * (x * Math.cos(a) + y * Math.sin(a)), cy + chord * (x * Math.sin(a) - y * Math.cos(a))];
  const path = AIRFOIL.map((p, i) => `${i ? "L" : "M"}${P(p).map((v) => v.toFixed(1)).join(",")}`).join(" ") + " Z";
  const te = P([1, 0]);
  const liftLen = 25 + 70 * (cl ?? 0);
  const acx = cx + chord * 0.25 * Math.cos(a), acy = cy + chord * 0.25 * Math.sin(a);
  const arcR = 70;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={`Wing section at ${f(aoaDeg, 0)} degrees angle of attack`}>
      {[60, 110, 170, 205].map((y, i) => (
        <Arrow key={i} x1={8} y1={y} x2={stalled && y < 140 ? 70 : 92} y2={y} color={SC.advisory} width={1.5} head={6} />
      ))}
      <text x={8} y={44} fill={SC.advisory} fontSize={T.label}>Relative wind</text>
      <line x1={cx - 40} y1={cy} x2={cx + chord + 30} y2={cy} stroke={SC.subtle} strokeWidth={1} strokeDasharray="2 4" />
      <path d={path} fill={SC.inset} stroke={SC.text} strokeWidth={1.5} />
      <line x1={cx - 30 * Math.cos(a)} y1={cy - 30 * Math.sin(a)} x2={te[0] + 25 * Math.cos(a)} y2={te[1] + 25 * Math.sin(a)}
        stroke={SC.caution} strokeWidth={1.5} strokeDasharray="7 4" />
      <text x={cx - 34} y={cy - 30 * Math.sin(a) - 8} textAnchor="end" fill={SC.caution} fontSize={T.label}>Chord line</text>
      {aoaDeg > 0.5 && (
        <path d={`M${cx + arcR},${cy} A${arcR},${arcR} 0 0 1 ${cx + arcR * Math.cos(a)},${cy + arcR * Math.sin(a)}`} fill="none" stroke={SC.purple} strokeWidth={2} />
      )}
      <text x={cx + arcR + 6} y={cy + 6 + 12 * Math.sin(a / 2)} fill={SC.purple} fontSize={T.value} fontFamily={MONO}>α {f(aoaDeg, 0)}°</text>
      <Arrow x1={acx} y1={acy} x2={acx} y2={acy - liftLen} color={stalled ? SC.warning : SC.nominal} width={3} head={10} />
      <text x={acx + 8} y={acy - liftLen + 4} fill={stalled ? SC.warning : SC.nominal} fontSize={T.label}>Lift (CL {f(cl)})</text>
      {stalled && [0, 1, 2, 3].map((i) => {
        const [x, y] = P([0.35 + 0.17 * i, 0.09]);
        return <path key={i} d={`M${x},${y} q 6,-10 12,0 q 6,10 12,0`} fill="none" stroke={SC.warning} strokeWidth={1.5} />;
      })}
      {stalled && <text x={W - 12} y={24} textAnchor="end" fill={SC.warning} fontSize={T.value} fontWeight={700}>STALLED: flow separated</text>}
    </svg>
  );
}

/* Generic small chart frame: x/y ranges, a curve, markers, one point. */
function MiniChart({ title, xLabel, yLabel, xMax, yMax, curve, marks = [], point, ticksX, ticksY, color = SC.advisory, height = 190 }) {
  const W = 400, H = height, L = 44, R = 14, Tp = 22, B = 34;
  const X = (x) => L + (W - L - R) * x / xMax, Y = (y) => H - B - (H - Tp - B) * y / yMax;
  const d = curve.filter(([, y]) => y !== null && y <= yMax * 1.02).map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={title}>
      <text x={L} y={14} fill={SC.muted} fontSize={T.label}>{title}</text>
      {ticksY.map((t) => (<g key={`y${t}`}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={SC.dim} strokeWidth={0.6} />
        <text x={L - 6} y={Y(t) + 3} textAnchor="end" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{t}</text></g>))}
      {ticksX.map((t) => (<text key={`x${t}`} x={X(t)} y={H - B + 14} textAnchor="middle" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{t}</text>))}
      <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke={SC.border} />
      <line x1={L} x2={L} y1={Tp} y2={Y(0)} stroke={SC.border} />
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fill={SC.muted} fontSize={T.micro}>{xLabel}</text>
      <text x={10} y={(Tp + H - B) / 2} fill={SC.muted} fontSize={T.micro} transform={`rotate(-90 10 ${(Tp + H - B) / 2})`} textAnchor="middle">{yLabel}</text>
      <path d={d} fill="none" stroke={color} strokeWidth={2} />
      {marks.map((m) => m.y !== null && (
        <g key={m.label}><circle cx={X(m.x)} cy={Y(m.y)} r={3} fill={SC.subtle} />
          <text x={X(m.x) + 5} y={Y(m.y) - 5} fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{m.label}</text></g>))}
      {point && point.y !== null && point.y <= yMax && (
        <g><line x1={X(point.x)} x2={X(point.x)} y1={Y(0)} y2={Y(point.y)} stroke={SC.caution} strokeDasharray="3 3" />
          <circle cx={X(point.x)} cy={Y(point.y)} r={6} fill={SC.caution} stroke={SC.bg} strokeWidth={2} /></g>)}
    </svg>
  );
}

export function ClCurve({ aoaDeg }) {
  const curve = []; for (let a = -4; a <= 24; a += 0.5) curve.push([a + 4, illustrativeCl(a)]);
  return <MiniChart title="Lift coefficient vs angle of attack (illustrative section)" xLabel="angle of attack, deg" yLabel="CL"
    xMax={28} yMax={1.8} curve={curve} ticksX={[]} ticksY={[0, 0.5, 1, 1.5]}
    marks={[{ x: ILLUSTRATIVE_CRITICAL_AOA_DEG + 4, y: illustrativeCl(ILLUSTRATIVE_CRITICAL_AOA_DEG), label: `critical ≈ ${ILLUSTRATIVE_CRITICAL_AOA_DEG}°` }]}
    point={{ x: aoaDeg + 4, y: illustrativeCl(aoaDeg) }} height={170} />;
}

/* Figure 3: rear view of the airplane in a bank. Total lift is
   perpendicular to the wings; its vertical part must equal the weight,
   so the lift arrow grows as n = 1/cos φ. */
/* The geometry alone, so the gate can check it: in a right turn the right
   wing is down and the lift, square to the wings, leans right. */
export function bankGeometry(bankDeg, { cx = 200, cy = 140, unit = 55, span = 110 } = {}) {
  const n = loadFactorFromBank(bankDeg);
  const a = rad(bankDeg);
  const wx = span * Math.cos(a), wy = span * Math.sin(a);
  const L = (n ?? 0) * unit;
  return { n, a, leftTip: [cx - wx, cy - wy], rightTip: [cx + wx, cy + wy], liftTip: [cx + L * Math.sin(a), cy - L * Math.cos(a)],
           finTip: [cx + 30 * Math.sin(a), cy - 30 * Math.cos(a)] };
}

export function BankFigure({ bankDeg }) {
  const W = 400, H = 270, cx = 200, cy = 140, unit = 55;
  const { n, leftTip, rightTip, liftTip: [lx, ly], finTip } = bankGeometry(bankDeg, { cx, cy, unit });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={`Airplane banked ${f(bankDeg, 0)} degrees, load factor ${f(n)} g`}>
      <line x1={20} x2={W - 20} y1={cy} y2={cy} stroke={SC.dim} strokeDasharray="2 4" />
      {/* a right turn: right wing down, so the lift, square to the wings, leans right */}
      <line x1={leftTip[0]} y1={leftTip[1]} x2={rightTip[0]} y2={rightTip[1]} stroke={SC.text} strokeWidth={5} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={16} fill={SC.inset} stroke={SC.text} strokeWidth={2} />
      <line x1={cx} y1={cy} x2={finTip[0]} y2={finTip[1]} stroke={SC.text} strokeWidth={3} />
      <Arrow x1={cx} y1={cy} x2={lx} y2={ly} color={SC.nominal} width={3} head={10} />
      <text x={lx + 6} y={ly} fill={SC.nominal} fontSize={T.label}>Total lift = {f(n)} × W</text>
      {bankDeg > 1 && (<>
        <Arrow x1={cx} y1={cy} x2={cx} y2={cy - unit} color={SC.advisory} width={2} head={8} dash="5 3" />
        <text x={cx - 8} y={cy - unit - 6} textAnchor="end" fill={SC.advisory} fontSize={T.micro}>vertical part = W</text>
        <Arrow x1={cx} y1={cy - unit} x2={lx} y2={ly} color={SC.purple} width={1.5} head={7} dash="4 3" />
      </>)}
      <Arrow x1={cx} y1={cy} x2={cx} y2={cy + unit} color={SC.caution} width={3} head={10} />
      <text x={cx + 8} y={cy + unit} fill={SC.caution} fontSize={T.label}>Weight W</text>
      <text x={20} y={22} fill={SC.muted} fontSize={T.label}>Bank {f(bankDeg, 0)}°</text>
      <text x={W - 20} y={22} textAnchor="end" fill={SC.text} fontSize={T.lead} fontFamily={MONO}>n = {f(n)} g</text>
    </svg>
  );
}

export function LoadFactorChart({ bankDeg }) {
  const curve = []; for (let b = 0; b <= 75; b += 1) curve.push([b, loadFactorFromBank(b)]);
  return <MiniChart title="Load factor vs bank angle, level turn" xLabel="bank angle, deg" yLabel="n, g" xMax={75} yMax={4}
    curve={curve} ticksX={[0, 15, 30, 45, 60, 75]} ticksY={[1, 2, 3, 4]}
    marks={[0, 30, 45, 60].map((b) => ({ x: b, y: loadFactorFromBank(b), label: `${b}°: ${f(loadFactorFromBank(b))}` }))}
    point={{ x: bankDeg, y: loadFactorFromBank(bankDeg) }} />;
}

export function StallRatioChart({ bankDeg }) {
  const r = (b) => { const n = loadFactorFromBank(b); return n === null ? null : 100 * (Math.sqrt(n) - 1); };
  const curve = []; for (let b = 0; b <= 75; b += 1) curve.push([b, r(b)]);
  return <MiniChart title="Stall-speed increase vs bank angle, level turn" xLabel="bank angle, deg" yLabel="increase, %" xMax={75} yMax={100}
    curve={curve} ticksX={[0, 15, 30, 45, 60, 75]} ticksY={[0, 25, 50, 75, 100]} color={SC.warning}
    marks={[30, 45, 60].map((b) => ({ x: b, y: r(b), label: `+${r(b).toFixed(0)} %` }))}
    point={{ x: bankDeg, y: r(bankDeg) }} />;
}

/* Figure 5: the positive half of a V-n diagram. Speeds are multiples of
   the 1-g stall speed unless a stall speed in knots is supplied. */
export function VnDiagram({ nLimit, point, vs1Kt }) {
  const W = 520, H = 300, L = 50, R = 18, Tp = 20, B = 40;
  const xMax = 3.2, yMax = Math.max(5, (nLimit ?? 0) + 1.4);
  const X = (x) => L + (W - L - R) * x / xMax, Y = (y) => H - B - (H - Tp - B) * y / yMax;
  const va = nLimit ? Math.sqrt(nLimit) : null;
  const stall = []; for (let v = 0; v <= (va ?? xMax); v += 0.02) stall.push([v, stallBoundaryLoadFactor(v)]);
  const sd = stall.filter(([, n]) => n <= yMax).map(([v, n], i) => `${i ? "L" : "M"}${X(v).toFixed(1)},${Y(n).toFixed(1)}`).join(" ");
  const env = va ? `${sd} L${X(xMax)},${Y(nLimit)} L${X(xMax)},${Y(0)} L${X(0)},${Y(0)} Z` : null;
  const lab = (x) => (vs1Kt ? `${Math.round(x * vs1Kt)}` : `${x}`);
  const xTicks = [0, 1, 1.5, 2, 2.5, 3];
  const region = point?.region;
  const pc = region === "normal" ? SC.nominal : region === "stall" ? SC.advisory : SC.warning;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label="V-n diagram, positive load factors">
      {env && <path d={env} fill={SC.nominal} opacity={0.10} />}
      {va && <rect x={X(va)} y={Y(yMax)} width={X(xMax) - X(va)} height={Y(nLimit) - Y(yMax)} fill={SC.warning} opacity={0.10} />}
      {[1, 2, 3, 4, 5, 6].filter((t) => t <= yMax).map((t) => (<g key={t}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={SC.dim} strokeWidth={0.6} />
        <text x={L - 6} y={Y(t) + 3} textAnchor="end" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{t}</text></g>))}
      {xTicks.map((t) => <text key={t} x={X(t)} y={H - B + 14} textAnchor="middle" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{lab(t)}</text>)}
      <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke={SC.border} />
      <line x1={L} x2={L} y1={Tp} y2={Y(0)} stroke={SC.border} />
      <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fill={SC.muted} fontSize={T.label}>
        {vs1Kt ? `airspeed, kt (your Vs1 = ${vs1Kt} kt)` : "airspeed as a multiple of the 1-g stall speed, V / Vs1"}</text>
      <text x={12} y={(Tp + H - B) / 2} fill={SC.muted} fontSize={T.label} transform={`rotate(-90 12 ${(Tp + H - B) / 2})`} textAnchor="middle">load factor n, g</text>
      <path d={sd} fill="none" stroke={SC.advisory} strokeWidth={2.5} />
      <text x={X(0.95)} y={Y(Math.min(yMax - 0.3, 2.6))} fill={SC.advisory} fontSize={T.label} textAnchor="end">stall boundary n = (V/Vs)²</text>
      {va && (<>
        <line x1={X(va)} x2={X(xMax)} y1={Y(nLimit)} y2={Y(nLimit)} stroke={SC.warning} strokeWidth={2.5} />
        <text x={X(xMax) - 4} y={Y(nLimit) - 6} textAnchor="end" fill={SC.warning} fontSize={T.label}>limit load {f(nLimit, 1)} g (Aircraft Sizer)</text>
        <line x1={X(va)} x2={X(va)} y1={Y(nLimit)} y2={Y(0)} stroke={SC.caution} strokeDasharray="4 3" />
        <text x={X(va) + 4} y={Y(0) - 6} fill={SC.caution} fontSize={T.label}>VA = {vs1Kt ? `${Math.round(va * vs1Kt)} kt` : `${f(va)} Vs`}</text>
        <text x={X(xMax) - 4} y={Y(yMax) + 12} textAnchor="end" fill={SC.warning} fontSize={T.micro}>above the limit: structural damage possible</text>
        <text x={X((va + xMax) / 2)} y={Y(nLimit / 2)} textAnchor="middle" fill={SC.nominal} fontSize={T.micro}>normal envelope</text>
      </>)}
      <line x1={X(1)} x2={X(1)} y1={Y(1)} y2={Y(0)} stroke={SC.subtle} strokeDasharray="2 3" />
      <text x={X(1) + 5} y={Y(0.45)} fill={SC.subtle} fontSize={T.micro}>Vs1 (1 g)</text>
      {point && Number.isFinite(point.v) && Number.isFinite(point.n) && point.n <= yMax && (
        <circle cx={X(point.v)} cy={Y(point.n)} r={7} fill={pc} stroke={SC.bg} strokeWidth={2} />)}
    </svg>
  );
}
