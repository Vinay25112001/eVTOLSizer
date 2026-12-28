/* =====================================================================
   THE U.S. STANDARD ATMOSPHERE, 1976 AT THIS DESIGN'S HEIGHTS (CHG-108, WT-5 part 1)
   =====================================================================
   On the Weather tab, under the measured-weather panels and shown with or
   without a city: the standard day of engine/ussa76.js at the vertiport,
   the hover point and the cruise altitude, beside the sizer's own air
   there, and the document's seven layers. lib/standard-atmosphere.js is
   the plan. It changes nothing in the design.

   The properties are printed in SI, as the document prints them; the
   heights follow the page's length unit.
   ===================================================================== */
import { useMemo } from "react";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { T, MONO, SANS } from "../ui/tokens.js";
import { standardAtmospherePlan } from "../lib/standard-atmosphere.js";
import { HIGHEST_M, LOWEST_M } from "../engine/ussa76.js";

const TITLE = "U.S. Standard Atmosphere, 1976 — the Air at This Design's Heights";
const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const cell = (right) => ({ padding: "5px 8px", borderBottom: `1px solid ${SC.border}`, textAlign: right ? "right" : "left", verticalAlign: "top" });
const num = { fontFamily: MONO };

/* Figures as the panel prints them. */
const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
export function sci(v, digits) {
  const e = Math.floor(Math.log10(Math.abs(v)));
  const m = v / 10 ** e;
  return `${m.toFixed(digits - 1)} × 10${String(e).split("").map((c) => SUP[c]).join("")}`;
}
export const pctSigned = (f, d) => `${f >= 0 ? "+" : "−"}${Math.abs(100 * f).toFixed(d)} %`;
const height = (m, U) => { const v = Math.round(m * U.lenK); return `${v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("en-US")} ${U.lenU}`; };

/* The table's rows as text, one array per height: what the panel prints and the gate reads. */
export function atmosphereRows(P, U) {
  return P.rows.map((r) => [
    r.what,
    height(r.h, U),
    r.T.toFixed(2),
    Math.round(r.P).toLocaleString("en-US"),
    r.rho.toFixed(4),
    r.a.toFixed(1),
    sci(r.mu, 4),
    sci(r.nu, 4),
    pctSigned(r.diff.rho, 3),
    pctSigned(r.diff.mu, 3),
  ]);
}

/* The line under the table on a design sized on a day other than the standard one. */
export function sizingDayLine(P) {
  const d = P.day;
  if (!d) return null;
  const sign = d.dT > 0 ? "+" : "−";
  return `This design is sized on an ISA${sign}${Math.abs(d.dT)} K day${d.label ? ` (${d.label})` : ""}: the sizer raises every `
    + `temperature by ${Math.abs(d.dT)} K and keeps the pressure, so the table above is the standard day it starts from. On the sizing day `
    + `the cruise air is at ${d.Tcruise.toFixed(2)} K, where the sizer's viscosity is ${pctSigned(d.muDiff, 3)} from Sutherland's.`;
}

export function StandardAtmospherePanel({ params, U }) {
  const P = useMemo(() => standardAtmospherePlan(params), [params]);
  if (P.status === "out") {
    return (
      <Panel title={TITLE}>
        <div style={note()} data-sa="out">
          One of this design's heights, {height(P.h, U)}, is outside {height(LOWEST_M, U)} to {height(HIGHEST_M, U)}, the heights the standard
          atmosphere is given for here, so the panel shows nothing for it.
        </div>
      </Panel>
    );
  }
  const rows = atmosphereRows(P, U), dayLine = sizingDayLine(P);
  return (
    <Panel title={TITLE}>
      <div data-sa="panel">
        <div style={{ ...note(), marginBottom: 8 }}>
          The standard day of the U.S. Standard Atmosphere, 1976 (NASA TM-X-74335): seven layers to 80 km, the pressure worked up from sea
          level layer by layer, the viscosity by Sutherland's law. It is checked against the document's own tables, to within one unit of
          their last printed figure. The sizer is not changed by it: the last two columns say how far the sizer's own air at the same height
          is from it.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: T.label, fontFamily: SANS, color: SC.text }} data-sa="table">
            <thead>
              <tr>
                <th style={cell(false)}></th><th style={cell(true)}>Height</th><th style={cell(true)}>T, K</th><th style={cell(true)}>p, Pa</th>
                <th style={cell(true)}>ρ, kg/m³</th><th style={cell(true)}>a, m/s</th><th style={cell(true)}>μ, Pa·s</th><th style={cell(true)}>ν, m²/s</th>
                <th style={cell(true)}>Sizer's ρ</th><th style={cell(true)}>Sizer's μ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={P.rows[i].key} data-sa-row={P.rows[i].key}>
                  <td style={cell(false)}>{r[0]}</td>
                  {r.slice(1).map((v, j) => <td key={j} style={{ ...cell(true), ...num }}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ ...note(), marginTop: 8 }} data-sa="viscosity">
          The sizer's viscosity is a power law, μ₀ (T/T₀)<sup>0.75</sup>; the standard atmosphere's is Sutherland's, β T<sup>3/2</sup>/(T + S) with
          S = 110.4 K. A Reynolds number moves by the same fraction as μ, and a skin-friction coefficient by about a fifth of it. The sizer reads
          a height as a geopotential one and the table as a geometric one; at these heights they differ by centimetres.
        </div>
        {dayLine && <div style={{ ...note(), marginTop: 6 }} data-sa="day">{dayLine}</div>}
        <div style={{ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, margin: "12px 0 4px" }}>The seven layers (the document's Table 4)</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: T.label, fontFamily: SANS, color: SC.text }} data-sa="layers">
            <thead>
              <tr>
                <th style={cell(false)}>Layer</th><th style={cell(true)}>From, km′</th><th style={cell(true)}>To, km′</th>
                <th style={cell(true)}>Gradient, K/km′</th><th style={cell(true)}>T at base, K</th><th style={cell(true)}>p at base, Pa</th>
              </tr>
            </thead>
            <tbody>
              {P.layers.map((l) => (
                <tr key={l.layer}>
                  <td style={cell(false)}>{l.layer}</td>
                  <td style={{ ...cell(true), ...num }}>{(l.baseM / 1000).toFixed(3)}</td>
                  <td style={{ ...cell(true), ...num }}>{(l.topM / 1000).toFixed(3)}</td>
                  <td style={{ ...cell(true), ...num }}>{l.gradientKperKm === 0 ? "0.0" : `${l.gradientKperKm > 0 ? "+" : "−"}${Math.abs(l.gradientKperKm).toFixed(1)}`}</td>
                  <td style={{ ...cell(true), ...num }}>{l.baseT.toFixed(2)}</td>
                  <td style={{ ...cell(true), ...num }}>{l.baseP >= 100 ? Math.round(l.baseP).toLocaleString("en-US") : l.baseP.toPrecision(5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ ...note(), marginTop: 8 }}>
          km′ is the document's geopotential kilometre. Above 80 km the air's molecular weight starts to fall and the temperature is no longer the
          molecular-scale one, so the module stops there; it starts at −5 km, where the document's tables do.
        </div>
      </div>
    </Panel>
  );
}
