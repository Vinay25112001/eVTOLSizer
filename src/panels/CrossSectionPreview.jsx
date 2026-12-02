import { useMemo, useState } from "react";
import { bodySectionAt, geometryPreviewModel } from "./geometry-preview.js";

/* GEOMETRY PREVIEW — THE SIZED AIRCRAFT, TO SCALE (audit F-G04, F-G12).
   Every shape and every number here comes from geometryPreviewModel(), which
   reads aircraftGeometry(p, SR): the description the 3-D view lofts and the
   OpenVSP export writes. Each panel is drawn at ONE scale on both axes.
   There are no fallback dimensions: without a sizing result the panel says
   so instead of drawing a plausible aircraft that was never sized. */

const MONO = "'IBM Plex Mono',monospace";

/* A scale bar of a round length that fits in `maxPx` at `k` px per metre. */
function scaleBar(k, maxPx) {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20];
  let L = steps[0];
  for (const s of steps) if (s * k <= maxPx) L = s;
  return L;
}

const pathOf = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ") + " Z";

export function CrossSectionPreview({ params, SR, SC, U }) {
  const uc = U || { len: (v) => +v.toFixed(2), lenU: "m" };
  const M = useMemo(() => geometryPreviewModel(params, SR), [params, SR]);
  const [station, setStation] = useState(null);
  const panel = { background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 8, padding: 12 };
  const head = { fontSize: 9, color: SC.muted, fontFamily: MONO, marginBottom: 6, letterSpacing: "0.1em" };
  const sub = { fontSize: 8, color: SC.subtle, fontFamily: MONO, marginBottom: 8 };

  if (!M.ok) {
    return (
      <div style={{ ...panel, fontSize: 10, color: SC.muted, fontFamily: MONO }} data-preview="empty">
        Nothing to draw: {M.why}. The preview shows only the aircraft that was sized.
      </div>
    );
  }

  /* ── FUSELAGE SECTION ─────────────────────────────────────────────── */
  const t = station ?? M.openAt;
  const cs = bodySectionAt(M.body, t);
  const env = M.envelope;
  const kF = 160 / Math.max(env.wMax, env.zMax - env.zMin, 1e-6);   // px per metre, both axes
  const zMid = (env.zMax + env.zMin) / 2;
  const FX = (y) => 100 + y * kF, FY = (z) => 100 - (z - zMid) * kF;
  const secPath = pathOf(cs.pts.map(([y, z]) => [FX(y), FY(z)]));
  const top = FY(cs.dz + cs.h / 2), right = FX(cs.w / 2);
  const barF = scaleBar(kF, 60);

  /* ── AEROFOIL ─────────────────────────────────────────────────────── */
  const af = M.airfoil;
  const CH = 180, PADX = 10;                                         // px per chord, both axes
  let afView = null;
  if (af) {
    const ys = af.pts.map((p) => p[1]);
    const yMax = Math.max(...ys), yMin = Math.min(...ys);
    const H = Math.ceil((yMax - yMin) * CH + 28);
    const y0 = 14 + yMax * CH;
    afView = { H, path: pathOf(af.pts.map(([x, y]) => [PADX + x * CH, y0 - y * CH])), y0 };
  }

  /* ── PLANFORM ─────────────────────────────────────────────────────── */
  const w = M.wing;
  let pfView = null;
  if (w) {
    const half = w.span / 2, tanLE = Math.tan((w.sweepDeg * Math.PI) / 180);
    const xEnd = Math.max(w.rootChord, half * tanLE + w.tipChord);
    const k = Math.min(180 / w.span, 70 / Math.max(xEnd, 1e-6));     // px per metre, both axes
    const X = (y) => 100 + y * k, Y = (x) => 8 + x * k;
    const side = (s) => [[X(0), Y(0)], [X(s * half), Y(half * tanLE)], [X(s * half), Y(half * tanLE + w.tipChord)], [X(0), Y(w.rootChord)]];
    const H = Math.ceil(8 + xEnd * k + 26);
    pfView = { H, k, path: pathOf(side(1)) + " " + pathOf(side(-1)), yArrow: H - 14, X };
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
      {/* Fuselage cross-section */}
      <div style={panel}>
        <div style={head}>FUSELAGE SECTION @ {(cs.t * 100).toFixed(1)} % L</div>
        <input type="range" min="0" max="1" step="0.005" value={cs.t}
          onChange={(e) => setStation(Number(e.target.value))}
          style={{ width: "100%", marginBottom: 4, accentColor: SC.amber }} aria-label="Station along the fuselage" />
        <div style={sub}>
          x = {uc.len(cs.x)}{uc.lenU} of {uc.len(cs.length)}{uc.lenU} · width {uc.len(cs.w)}{uc.lenU} · height {uc.len(cs.h)}{uc.lenU}
        </div>
        <svg width="100%" viewBox="0 0 200 200" style={{ display: "block" }} data-preview="section"
          data-k={kF} data-w={cs.w} data-h={cs.h}>
          {/* body datum (z = 0) and centreline */}
          <line x1="0" y1={FY(0)} x2="200" y2={FY(0)} stroke={SC.border} strokeWidth="0.5" strokeDasharray="4,3" />
          <line x1={FX(0)} y1="0" x2={FX(0)} y2="200" stroke={SC.amber} strokeWidth="0.8" strokeDasharray="4,3" />
          <path d={secPath} fill={`${SC.blue}18`} stroke={SC.blue} strokeWidth="2" data-part="section" />
          <text x={FX(0)} y={top - 5} textAnchor="middle" fontSize="8" fill={SC.muted} fontFamily={MONO}>
            {uc.len(cs.w)}{uc.lenU}
          </text>
          <text x={right + 5} y={FY(cs.dz) + 3} textAnchor="start" fontSize="8" fill={SC.muted} fontFamily={MONO}>
            {uc.len(cs.h)}{uc.lenU}
          </text>
          <line x1="8" y1="192" x2={8 + barF * kF} y2="192" stroke={SC.muted} strokeWidth="1.2" data-part="scalebar" />
          <text x="8" y="187" fontSize="7" fill={SC.muted} fontFamily={MONO}>{uc.len(barF)}{uc.lenU}</text>
          <text x="192" y="196" textAnchor="end" fontSize="7" fill={SC.subtle} fontFamily={MONO}>to scale</text>
        </svg>
      </div>

      {/* Wing aerofoil */}
      <div style={panel}>
        <div style={head}>WING AEROFOIL{M.airfoilName ? ` — ${M.airfoilName}` : ""}</div>
        {af ? (
          <>
            <div style={sub}>
              t/c {af.tc.toFixed(3)}
              {M.wingTc != null && Math.abs(M.wingTc - af.tc) > 1e-9 ? ` · the wing and drag model use t/c ${M.wingTc.toFixed(3)}` : ""}
              {` · root chord ${uc.len(w.rootChord)}${uc.lenU} · tip ${uc.len(w.tipChord)}${uc.lenU}`}
            </div>
            <svg width="100%" viewBox={`0 0 ${CH + 2 * PADX} ${afView.H}`} style={{ display: "block" }} data-preview="airfoil" data-ch={CH}>
              <line x1={PADX} y1={afView.y0} x2={PADX + CH} y2={afView.y0} stroke={SC.border} strokeWidth="0.5" strokeDasharray="4,3" />
              <path d={afView.path} fill={`${SC.teal}22`} stroke={SC.teal} strokeWidth="1.5" data-part="airfoil" />
              <line x1={PADX + CH * 0.25} y1="4" x2={PADX + CH * 0.25} y2={afView.H - 4} stroke={SC.amber} strokeWidth="1" strokeDasharray="3,2" />
              <text x={PADX + CH * 0.25 + 3} y="10" fontSize="7" fill={SC.amber} fontFamily={MONO}>c/4</text>
            </svg>
            <div style={{ ...sub, marginTop: 6, marginBottom: 0 }} data-part="airfoil-note">{af.note}. Drawn to scale.</div>
          </>
        ) : (
          <div style={sub}>{w ? "No aerofoil selected by the sizing." : "This configuration has no wing."}</div>
        )}
      </div>

      {/* Wing planform */}
      <div style={panel}>
        <div style={head}>WING PLANFORM (TOP VIEW)</div>
        {w ? (
          <>
            <div style={sub}>
              b = {uc.len(w.span)}{uc.lenU} · Λ_LE = {w.sweepDeg.toFixed(2)}° · λ = {(w.tipChord / w.rootChord).toFixed(3)}
            </div>
            <svg width="100%" viewBox={`0 0 200 ${pfView.H}`} style={{ display: "block" }} data-preview="planform"
              data-k={pfView.k} data-span={w.span} data-root={w.rootChord}>
              <path d={pfView.path} fill={`${SC.blue}18`} stroke={SC.blue} strokeWidth="1.5" data-part="planform" />
              <line x1="100" y1="0" x2="100" y2={pfView.H - 20} stroke={SC.amber} strokeWidth="0.8" strokeDasharray="4,3" />
              <line x1={pfView.X(-w.span / 2)} y1={pfView.yArrow} x2={pfView.X(w.span / 2)} y2={pfView.yArrow} stroke={SC.muted} strokeWidth="0.8" />
              <text x="100" y={pfView.yArrow + 9} textAnchor="middle" fontSize="7" fill={SC.muted} fontFamily={MONO}>b = {uc.len(w.span)}{uc.lenU} · to scale</text>
            </svg>
          </>
        ) : (
          <div style={sub}>This configuration has no wing.</div>
        )}
      </div>
    </div>
  );
}
