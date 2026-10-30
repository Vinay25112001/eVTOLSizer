/* =====================================================================
   MODULE 2 FIGURES — original SVG, drawn from the physics, no library
   =====================================================================
   Each figure is given the numbers it shows; the arithmetic is in
   ../../physics.js. Weights are drawn as a percentage of the design
   gross weight, so the axes read the same in SI and imperial.
   ===================================================================== */
import { SC } from "../../../../../lib/theme.js";
import { MONO, T } from "../../../../../ui/tokens.js";
import { svgStyle, f, MiniChart } from "../../svg-kit.jsx";
import { stallSpeedAtWeight, stallBoundaryLoadFactor } from "../../physics.js";

const step5 = (lo, hi) => { const out = []; for (let t = Math.ceil(lo / 5) * 5; t <= hi; t += 5) out.push(t); return out; };

/* Figure 1: stall speed against weight, landing flaps, with the straight
   line a "proportional" guess would give, for contrast. */
export function StallWeightChart({ pct, vsGrossKt, minPct = 60, maxPct = 110 }) {
  const vs = (p) => stallSpeedAtWeight(vsGrossKt, 100, p);
  const curve = [], linear = [];
  for (let p = minPct; p <= maxPct; p += 1) { curve.push([p, vs(p)]); linear.push([p, vsGrossKt * p / 100]); }
  const yMin = Math.floor(vsGrossKt * 0.6 / 5) * 5, yMax = Math.ceil(vsGrossKt * 1.15 / 5) * 5;
  return <MiniChart title="Stall speed vs weight, landing flaps (KCAS)" xLabel="weight, % of the design gross weight" yLabel="stall speed, kt"
    xMin={minPct} xMax={maxPct} yMin={yMin} yMax={yMax} curve={curve} color={SC.warning}
    extra={[{ curve: linear, color: SC.subtle, dash: "4 3", label: "if it were proportional (it is not)", labelAt: 0.3 }]}
    ticksX={[60, 70, 80, 90, 100, 110].filter((t) => t >= minPct && t <= maxPct)} ticksY={step5(yMin, yMax)}
    marks={[{ x: 100, y: vsGrossKt, label: `gross: ${f(vsGrossKt, 0)} kt`, anchor: "end", dy: -9 }]}
    point={{ x: pct, y: vs(pct) }} height={200} />;
}

/* Figure 2: stall speed against wing area at the design weight. */
export function StallAreaChart({ areaPct, vsDesignKt }) {
  /* W/S falls as 1/S, so Vs ∝ 1/√S; written through the weight relation
     with the area ratio inverted. */
  const vs = (a) => stallSpeedAtWeight(vsDesignKt, a, 100);
  const curve = []; for (let a = 70; a <= 140; a += 1) curve.push([a, vs(a)]);
  const yMin = Math.floor(vsDesignKt * 0.75 / 5) * 5, yMax = Math.ceil(vsDesignKt * 1.25 / 5) * 5;
  return <MiniChart title="Stall speed vs wing area, same weight (KCAS)" xLabel="wing area, % of the sized wing" yLabel="stall speed, kt"
    xMin={70} xMax={140} yMin={yMin} yMax={yMax} curve={curve} color={SC.advisory}
    ticksX={[70, 80, 90, 100, 110, 120, 130, 140]} ticksY={step5(yMin, yMax)}
    marks={[{ x: 100, y: vsDesignKt, label: `sized wing: ${f(vsDesignKt, 0)} kt` }]}
    point={{ x: areaPct, y: vs(areaPct) }} height={200} />;
}

/* Figure 3: the weight as a bar, the fuel burned taken off its end. */
export function FuelBurnBar({ grossLb, burnedLb }) {
  const W = 420, H = 104, L = 12, R = 12, y = 30, h = 22;
  const span = W - L - R, frac = Math.max(0, Math.min(1, burnedLb / grossLb));
  const xCut = L + span * (1 - frac);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={`Weight bar: ${f(100 * frac, 1)} percent of the gross weight burned as fuel`}>
      <text x={L} y={18} fill={SC.muted} fontSize={T.label}>Weight, as a share of the design gross weight</text>
      <rect x={L} y={y} width={xCut - L} height={h} fill={SC.advisory} opacity={0.55} />
      {frac > 0 && <rect x={xCut} y={y} width={L + span - xCut} height={h} fill="none" stroke={SC.caution} strokeDasharray="4 3" />}
      <rect x={L} y={y} width={span} height={h} fill="none" stroke={SC.border} />
      <text x={L} y={y + h + 18} fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>0 %</text>
      <text x={L + span} y={y + h + 18} textAnchor="end" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>100 %</text>
      {frac > 0 && <text x={L + span / 2} y={y + h + 36} textAnchor="middle" fill={SC.caution} fontSize={T.micro} fontFamily={MONO}>fuel burned (dashed): {f(100 * frac, 1)} % of the gross weight</text>}
    </svg>
  );
}

/* Figure 4: the stall boundary at the design gross weight and at a
   lighter weight, with the same limit load factor. Speeds are multiples
   of the 1-g stall speed AT GROSS WEIGHT, or knots from the student's own
   VS1 when given. At weight fraction k the boundary is n = (V/Vs)² / k. */
export function VnTwoWeights({ nLimit, k, vs1Kt }) {
  const W = 520, H = 300, L = 50, R = 18, Tp = 20, B = 40;
  const xMax = 3, yMax = Math.max(5, nLimit + 1.4);
  const X = (x) => L + (W - L - R) * x / xMax, Y = (y) => H - B - (H - Tp - B) * y / yMax;
  const vaG = Math.sqrt(nLimit), vaK = Math.sqrt(nLimit * k);
  const boundary = (kk, va) => { const pts = []; for (let v = 0; v <= va + 1e-9; v += 0.02) pts.push([v, stallBoundaryLoadFactor(v) / kk]); pts.push([va, nLimit]); return pts; };
  const d = (pts) => pts.filter(([, n]) => n <= yMax).map(([v, n], i) => `${i ? "L" : "M"}${X(v).toFixed(1)},${Y(n).toFixed(1)}`).join(" ");
  const lab = (x) => (vs1Kt ? `${Math.round(x * vs1Kt)}` : `${x}`);
  const showLight = k < 0.999;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={svgStyle} role="img" aria-label={`Stall boundaries at gross weight and at ${f(100 * k, 0)} percent of it`}>
      {[1, 2, 3, 4, 5, 6].filter((t) => t <= yMax).map((t) => (<g key={t}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={SC.dim} strokeWidth={0.6} />
        <text x={L - 6} y={Y(t) + 3} textAnchor="end" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{t}</text></g>))}
      {[0, 0.5, 1, 1.5, 2, 2.5, 3].map((t) => <text key={t} x={X(t)} y={H - B + 14} textAnchor="middle" fill={SC.subtle} fontSize={T.micro} fontFamily={MONO}>{lab(t)}</text>)}
      <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke={SC.border} />
      <line x1={L} x2={L} y1={Tp} y2={Y(0)} stroke={SC.border} />
      <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fill={SC.muted} fontSize={T.label}>
        {vs1Kt ? `airspeed, kt (your VS1 at maximum weight = ${vs1Kt} kt)` : "airspeed as a multiple of the stall speed at gross weight"}</text>
      <text x={12} y={(Tp + H - B) / 2} fill={SC.muted} fontSize={T.label} transform={`rotate(-90 12 ${(Tp + H - B) / 2})`} textAnchor="middle">load factor n, g</text>
      <line x1={X(Math.min(vaG, vaK))} x2={X(xMax)} y1={Y(nLimit)} y2={Y(nLimit)} stroke={SC.warning} strokeWidth={2.5} />
      <text x={X(xMax) - 4} y={Y(nLimit) - 6} textAnchor="end" fill={SC.warning} fontSize={T.label}>limit load {f(nLimit, 1)} g (Aircraft Sizer)</text>
      <path d={d(boundary(1, vaG))} fill="none" stroke={SC.advisory} strokeWidth={2.5} />
      <line x1={X(vaG)} x2={X(vaG)} y1={Y(nLimit)} y2={Y(0)} stroke={SC.advisory} strokeDasharray="4 3" />
      <text x={X(vaG) + 4} y={Y(0) - 6} fill={SC.advisory} fontSize={T.label}>VA gross {vs1Kt ? `${Math.round(vaG * vs1Kt)} kt` : `${f(vaG)}`}</text>
      {showLight && (<>
        <path d={d(boundary(k, vaK))} fill="none" stroke={SC.nominal} strokeWidth={2.5} strokeDasharray="7 4" />
        <line x1={X(vaK)} x2={X(vaK)} y1={Y(nLimit)} y2={Y(0)} stroke={SC.nominal} strokeDasharray="4 3" />
        <text x={X(vaK) - 4} y={Y(0) - 22} textAnchor="end" fill={SC.nominal} fontSize={T.label}>VA at {f(100 * k, 0)} % {vs1Kt ? `${Math.round(vaK * vs1Kt)} kt` : `${f(vaK)}`}</text>
      </>)}
      <text x={X(0.35)} y={Y(Math.min(yMax - 0.4, 3.6))} fill={SC.advisory} fontSize={T.micro}>stall boundary, gross weight</text>
      {showLight && <text x={X(0.35)} y={Y(Math.min(yMax - 0.4, 3.6)) + 14} fill={SC.nominal} fontSize={T.micro}>stall boundary, {f(100 * k, 0)} % of gross (dashed)</text>}
    </svg>
  );
}
