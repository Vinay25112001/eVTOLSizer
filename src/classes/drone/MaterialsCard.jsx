/* =====================================================================
   THE MATERIALS CARD — which material makes the lightest part
   =====================================================================
   One chart (a property against density, both on log scales, the way
   Ashby draws it) and one table, for the job the reader picks. The line
   through the best material joins every material that would make a part
   of the same mass: those above it make a lighter part. The table ranks
   by the index and gives each one's mass relative to the lightest.
   Values in SI on the SI page; on the US page in the units the metal
   handbook prints (Msi, ksi, lb/in³), converted here because Card's
   pass does not know GPa or a density.
   ===================================================================== */
import { useState } from "react";
import { SC } from "../../lib/theme.js";
import { T, S, MONO } from "../../ui/tokens.js";
import { Card, th, td } from "../ui-kit.jsx";
import { useUnitSystem } from "../../lib/unit-system.jsx";
import { STRUCTURAL_MATERIALS, KSI_MPA, LB_IN3_KG_M3 } from "../../data/structural-materials.js";
import { DESIGN_CASES, LIMITS, rankMaterials, guideSlope } from "../../lib/ashby.js";

/* One colour per family (three, so colour is a family, never a rank); each point also carries its name. */
const FAMILY_HUE = () => ({ metal: SC.blue, composite: SC.teal, wood: SC.amber });
const FAMILY_NAME = { metal: "metal", composite: "carbon/epoxy laminate", wood: "wood" };

export function display(m, system) {
  const us = system === "IMP";
  return {
    E: us ? m.E_GPa / KSI_MPA : m.E_GPa, Eu: us ? "Msi" : "GPa",
    s: us ? m.strength_MPa / KSI_MPA : m.strength_MPa, su: us ? "ksi" : "MPa",
    rho: us ? m.rho / LB_IN3_KG_M3 : m.rho, rhou: us ? "lb/in³" : "kg/m³",
  };
}
const fmt = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const rhoText = (v, system) => (system === "IMP" ? fmt(v, 3) : fmt(v, 0));

/* Plot geometry: decades from 100 to 10,000 kg/m³ and the property's own decades. The right margin holds half of the
   last density label ("10,000"), which is centred on the plot's edge. */
const W = 560, H = 340, L = 64, R = 28, TOP = 14, B = 44;
export const PLOT = Object.freeze({ W, H, L, R, TOP, B });
const log = Math.log10;

/* Grid lines at 1 and 3 times each power of ten IN THE UNIT SHOWN, so the US page reads round numbers too.
   Each tick is [the value in the plot's SI, its label]. */
export function logTicks(loSI, hiSI, perShown) {
  const out = [];
  for (let k = Math.floor(log(loSI / perShown)) - 1; k <= Math.ceil(log(hiSI / perShown)); k++) {
    for (const f of [1, 3]) {
      const shown = f * 10 ** k, si = shown * perShown;
      if (si >= loSI * 0.999 && si <= hiSI * 1.001) out.push([si, shown.toLocaleString("en-US", { maximumFractionDigits: 3 })]);
    }
  }
  return out;
}

/* LABELS. Several materials sit within a few pixels of each other (the three aluminium alloys; the two laminates),
   so a label beside every dot would pile up. Each label, lightest material first, takes the first place that touches
   no dot, no label already placed and nothing outside the plot: beside the dot on either side, above or below it, or
   further out with a thin leader line back to it. The width is an estimate for the 11 px face (CHAR_W per character),
   kept generous; the Edge probe measures the drawn boxes. */
export const CHAR_W = 7;
const DOT_R = 6;
/* The box an 11 px label fills in the browser: about 15 px from ascender to descender. */
export const labelBox = (id, left, base) => ({ x0: left - 1, y0: base - 11, x1: left + id.length * CHAR_W + 1, y1: base + 4 });
const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export function placeLabels(points, plot) {
  const dots = points.map((p) => ({ id: p.id, x0: p.x - DOT_R, y0: p.y - DOT_R, x1: p.x + DOT_R, y1: p.y + DOT_R }));
  const placed = [];
  return points.map((p) => {
    const w = p.id.length * CHAR_W;
    const near = [[p.x + 9, p.y + 4], [p.x - 9 - w, p.y + 4], [p.x + 6, p.y - 11], [p.x + 6, p.y + 18],
                  [p.x - 6 - w, p.y - 11], [p.x - 6 - w, p.y + 18], [p.x - w / 2, p.y - 11], [p.x - w / 2, p.y + 19]];
    const far = [];
    for (let k = 1; k <= 8; k++) for (const s of [1, -1]) far.push([p.x + 22, p.y + 4 + s * 17 * k], [p.x - 22 - w, p.y + 4 + s * 17 * k]);
    const free = ([left, base]) => { const b = labelBox(p.id, left, base);
      return b.x0 >= plot.left && b.x1 <= plot.right && b.y0 >= plot.top && b.y1 <= plot.bottom
        && !dots.some((d) => hits(b, d)) && !placed.some((q) => hits(b, q)); };
    let at = near.find(free), leader = false;
    if (!at) { at = far.find(free); leader = !!at; }
    if (!at) at = near[0];
    const box = labelBox(p.id, at[0], at[1]);
    placed.push(box);
    return { id: p.id, x: at[0], y: at[1], leader, box,
             to: leader ? [at[0] > p.x ? box.x0 : box.x1, (box.y0 + box.y1) / 2] : null };
  });
}

/* The index as text, its exponent a superscript in the card (the aria label spells it). */
const SUP = { 1: "", 0.5: "½", [1 / 3]: "⅓", [2 / 3]: "⅔" };
export const indexParts = (limit, n) => [limit === "stiffness" ? "E" : "σ", SUP[n] ?? "?"];

export function chartDomain(limit) {
  return limit === "stiffness" ? { lo: 1, hi: 1000, unit: "E_GPa" } : { lo: 10, hi: 10000, unit: "strength_MPa" };
}

export default function MaterialsCard({ initialJob = "beam", initialLimit = "stiffness" }) {
  const { system } = useUnitSystem();
  const [job, setJob] = useState(initialJob);
  const [limit, setLimit] = useState(initialLimit);
  const rows = rankMaterials(STRUCTURAL_MATERIALS, job, limit);
  const hue = FAMILY_HUE();
  const dom = chartDomain(limit);
  const x = (rho) => L + ((log(rho) - 2) / 2) * (W - L - R);
  const y = (v) => TOP + (1 - (log(v) - log(dom.lo)) / (log(dom.hi) - log(dom.lo))) * (H - TOP - B);
  const best = rows[0].m;
  const slope = guideSlope(job, limit);
  /* Equal-index line through the best: v = v_best · (rho / rho_best)^slope, clipped to the plot. */
  const val = (m) => m[dom.unit];
  const line = [100, 10000].map((rho) => [rho, val(best) * (rho / best.rho) ** slope]);
  const u = display(best, system);
  const propLabel = limit === "stiffness" ? `Young's modulus E (${u.Eu})` : `strength (${u.su})`;
  const us = system === "IMP";
  const ticksY = logTicks(dom.lo, dom.hi, us ? KSI_MPA : 1);
  const ticksX = logTicks(100, 10000, us ? LB_IN3_KG_M3 : 1);
  const c = DESIGN_CASES[job];
  const n = limit === "stiffness" ? c.nE : c.nS;
  const [sym, sup] = indexParts(limit, n);
  const indexText = `${sym}${sup ? ` to the power ${sup}` : ""} over ρ`;
  const labels = new Map(placeLabels(rows.map(({ m }) => ({ id: m.id, x: x(m.rho), y: y(val(m)) })),
    { left: L, top: TOP, right: W - R, bottom: H - B }).map((l) => [l.id, l]));

  const btn = (on) => ({ padding: `${S.xs}px ${S.sm}px`, borderRadius: 6, cursor: "pointer", fontSize: T.label,
    border: `1px solid ${on ? SC.accent : SC.border}`, background: on ? SC.accent : "transparent", color: on ? SC.accentInk : SC.text });

  return (
    <Card title="Materials — which one makes the lightest part for the job">
      <div data-materials="controls" style={{ display: "flex", flexWrap: "wrap", gap: S.sm, alignItems: "center", marginBottom: S.sm }}>
        {Object.entries(DESIGN_CASES).map(([k, d]) => (
          <button key={k} type="button" data-job={k} aria-pressed={job === k} onClick={() => setJob(k)} style={btn(job === k)}>{d.label}</button>
        ))}
        <span style={{ width: S.md }} />
        {LIMITS.map((l) => (
          <button key={l} type="button" data-limit={l} aria-pressed={limit === l} onClick={() => setLimit(l)} style={btn(limit === l)}>
            {l === "stiffness" ? "stiff enough" : "strong enough"}</button>
        ))}
      </div>
      <p data-materials="index" style={{ fontSize: T.label, color: SC.muted, margin: `0 0 ${S.sm}px` }}>
        Free to change: {c.free}. The lightest part maximises <span data-materials="index-text" style={{ fontFamily: MONO, color: SC.text }}>{sym}{sup && <sup>{sup}</sup>} / ρ</span>;
        lightest here: <b style={{ color: SC.text }}>{best.id}</b>.
      </p>
      <svg data-materials="chart" viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, display: "block" }} role="img"
           aria-label={`${propLabel} against density, log scales, with the line of equal ${indexText} through ${best.id}`}>
        {ticksY.map(([v, label]) => (
          <g key={label} data-tick-y={label}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={SC.border} strokeWidth={1} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill={SC.muted}>{label}</text>
          </g>
        ))}
        {ticksX.map(([rho, label]) => (
          <g key={label} data-tick-x={label}>
            <line x1={x(rho)} x2={x(rho)} y1={TOP} y2={H - B} stroke={SC.border} strokeWidth={1} />
            <text x={x(rho)} y={H - B + 16} textAnchor="middle" fontSize={11} fill={SC.muted}>{label}</text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={12} fill={SC.muted}>density ({u.rhou})</text>
        <text transform={`translate(14 ${(TOP + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill={SC.muted}>{propLabel}</text>
        <clipPath id="materials-plot"><rect x={L} y={TOP} width={W - L - R} height={H - TOP - B} /></clipPath>
        <line data-materials="guide" clipPath="url(#materials-plot)" x1={x(line[0][0])} y1={y(line[0][1])} x2={x(line[1][0])} y2={y(line[1][1])}
              stroke={SC.muted} strokeWidth={2} strokeDasharray="6 4" />
        {rows.map(({ m, relMass }) => {
          const d = display(m, system);
          return (
            <g key={m.id} data-point={m.id}>
              <title>{`${m.id} (${FAMILY_NAME[m.family]}): E ${fmt(d.E, 1)} ${d.Eu}, strength ${fmt(d.s, 0)} ${d.su}, density ${rhoText(d.rho, system)} ${d.rhou}; part mass ${fmt(relMass, 2)} × the lightest`}</title>
              {labels.get(m.id).leader && (
                <line data-leader x1={x(m.rho)} y1={y(val(m))} x2={labels.get(m.id).to[0]} y2={labels.get(m.id).to[1]} stroke={SC.muted} strokeWidth={1} />
              )}
              <circle cx={x(m.rho)} cy={y(val(m))} r={11} fill="transparent" />
              <circle cx={x(m.rho)} cy={y(val(m))} r={5} fill={hue[m.family]} stroke={SC.panelSolid ?? SC.bg} strokeWidth={2} />
              <text x={labels.get(m.id).x} y={labels.get(m.id).y} fontSize={11} fill={SC.text}>{m.id}</text>
            </g>
          );
        })}
      </svg>
      <div data-materials="legend" style={{ display: "flex", gap: S.md, fontSize: T.label, color: SC.muted, margin: `${S.xs}px 0 ${S.sm}px` }}>
        {Object.keys(FAMILY_NAME).map((f) => (
          <span key={f}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 5, background: hue[f], marginRight: 6 }} />{FAMILY_NAME[f]}</span>
        ))}
        <span>- - - equal mass as {best.id}</span>
      </div>
      <table data-materials="table" style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr>
          <th style={th(true)}>Rank</th><th style={th()}>Material</th><th style={th(true)}>Part mass (× lightest)</th>
          <th style={th(true)}>E ({u.Eu})</th><th style={th(true)}>Strength ({u.su})</th><th style={th(true)}>Density ({u.rhou})</th>
          <th style={th()}>Strength is</th><th style={th()}>Basis</th><th style={th()}>Source</th>
        </tr></thead>
        <tbody>
          {rows.map(({ m, rank, relMass }) => {
            const d = display(m, system);
            return (
              <tr key={m.id} data-row={m.id}>
                <td style={td(true)}>{rank}</td>
                <td style={td()}>{m.id}<div data-units="as-stated" style={{ fontSize: T.micro, color: SC.muted }}>{m.form}</div></td>
                <td style={td(true)}>{fmt(relMass, 2)}</td>
                <td style={td(true)}>{fmt(d.E, 1)}</td>
                <td style={td(true)}>{fmt(d.s, 0)}</td>
                <td style={td(true)}>{rhoText(d.rho, system)}</td>
                <td style={td()}>{m.governs}</td>
                <td style={td()}>{m.basis === "mean" ? "mean" : `${m.basis}-basis`}</td>
                <td data-units="as-stated" style={{ ...td(), fontSize: T.micro, color: SC.muted }}>{m.source}; {m.where}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p data-materials="notes" style={{ fontSize: T.label, color: SC.muted, lineHeight: 1.6, margin: `${S.md}px 0 0`,
                  borderLeft: `2px solid ${SC.border}`, paddingLeft: S.sm }}>
        The metals are design allowables (A-basis, 4130 S-basis), set below the mean on purpose; the laminates and the
        spruce are means, so the table favours them. Laminates are quasi-isotropic 25/50/25 lay-ups, room temperature, dry;
        their strength falls at a hole. Spruce is clear wood at 12 % moisture, its handbook modulus raised 10 % for shear
        deflection as the handbook allows. The index leaves out buckling of a thin wall, joints, fatigue, damage and cost.
      </p>
    </Card>
  );
}
