/* =====================================================================
   FUSELAGE ON SLENDER-BODY THEORY (CHG-106, WT-4 part 2)
   =====================================================================
   The Stability tab's check of the sizer's fuselage pitching moment: the
   sizer takes Munk's moment for a very long body; Munk's NACA Report 184
   corrects it for the body's length with k2 - k1, read from his Table I for
   the ellipsoid of the same length and volume. Numbers from
   src/lib/slender-body.js; nothing here goes back to the sizing.
   ===================================================================== */
import { useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceDot } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip } from "../ui/chart.js";
import { numberAxis } from "../ui/axis-ticks.js";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { T, SANS } from "../ui/tokens.js";
import { fuselageMoment, MUNK_TABLE_TOP } from "../lib/slender-body.js";

const TITLE = "Fuselage on Slender-Body Theory — Check of the Sizer's Fuselage Moment";
const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const cell = (right) => ({ padding: "5px 8px", borderBottom: `1px solid ${SC.border}`, textAlign: right ? "right" : "left", verticalAlign: "top" });
const signed = (v, d) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const pct = (v) => `${(100 * v).toFixed(1)} % MAC`;

export function FuselageMomentPanel({ SR, params, U }) {
  const F = useMemo(() => fuselageMoment(SR, params),
    [SR?.fusLen, SR?.Swing, SR?.MAC, SR?.CLaW, SR?.SM, params?.fusDiam, params?.fusHeight, params?.fusPrismatic, params?.fusVolumeM3]);
  if (F.status === "no-body") {
    return <Panel title={TITLE}><div style={note()} data-sb="none">The design has no fuselage length or diameter, so there is no body to check.</div></Panel>;
  }
  const vol = (v) => `${(v * U.lenK ** 3).toPrecision(4)} ${U.lenU}³`, len = (v) => `${U.len(v)} ${U.lenU}`;
  const body = (
    <>
      The sizer's fuselage is {len(F.L)} long and {len(F.d)} across, with a volume of {vol(F.vol)} ({F.volTyped ? "as typed in" : `${F.prism.toFixed(2)} of the cylinder of that length and diameter`}).
      The ellipsoid of revolution with the same length and volume is {len(F.dE)} across, {F.f.toFixed(2)} diameters long.
    </>
  );
  if (F.status === "no-wing") {
    return (
      <Panel title={TITLE}>
        <div style={note()} data-sb="no-wing">{body} This layout has no wing, so no mean aerodynamic chord and no neutral point for the fuselage's moment to move.</div>
      </Panel>
    );
  }
  if (F.status === "outside") {
    return (
      <Panel title={TITLE}>
        <div style={note()} data-sb="outside">{body} That is outside Munk's Table I, which runs from 1 to {MUNK_TABLE_TOP} diameters, so the correction is not given here.</div>
      </Panel>
    );
  }
  const rows = [
    ["cma", "Fuselage Cm_α, per radian (destabilising)", F.CmaMunk.toFixed(3), F.CmaSizer.toFixed(3), `${signed(100 * (F.CmaSizer / F.CmaMunk - 1), 1)} %`],
    ["dx", "Neutral point moved forward by the fuselage", `${len(-F.dxMunk)} (${pct(-F.dxMunk / F.MAC)})`, `${len(-F.dxSizer)} (${pct(-F.dxSizer / F.MAC)})`, `${signed((100 * (F.dxMunk - F.dxSizer)) / F.MAC, 1)} % MAC`],
    ["sm", "Static margin at the sized wing station", pct(F.SMmunk), pct(F.SM), `${signed(100 * (F.SM - F.SMmunk), 1)} % MAC`],
  ];
  return (
    <Panel title={TITLE}>
      <div data-sb="panel">
        <div style={{ ...note(), marginBottom: 8 }} data-sb="body">
          {body} From Munk's Table I its k₂ − k₁, the transverse less the longitudinal apparent-mass coefficient, is {F.k.toFixed(3)}.
          The sizer takes the long-body value, 1. It changes nothing in the design.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: T.label, fontFamily: SANS, color: SC.text }} data-sb="table">
            <thead>
              <tr><th style={cell(false)}>Quantity</th><th style={cell(true)}>Munk, this length</th><th style={cell(true)}>Sizer, long body</th><th style={cell(true)}>Sizer against Munk</th></tr>
            </thead>
            <tbody>
              {rows.map(([key, what, munk, sizer, diff]) => (
                <tr key={key} data-sb-row={key}>
                  <td style={cell(false)}>{what}</td><td style={cell(true)}>{munk}</td><td style={cell(true)}>{sizer}</td><td style={cell(true)}>{diff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ ...note(), marginTop: 8 }} data-sb="reading">
          {/* k2 - k1 is below 1 for every body in Table I, so the long-body moment is always the larger */}
          The sizer's fuselage moment is the larger, so the margin it reports is on the safe side: by Munk's figure for a body of this length the margin is {pct(F.SMmunk - F.SM)} more.
        </div>

        <div style={{ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, margin: "12px 0 4px" }}>Munk's Table I: k₂ − k₁ against length in diameters</div>
        <div style={{ height: 200 }} data-sb="chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={F.chart} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
              <CartesianGrid {...chartGrid()} />
              <XAxis dataKey="f" {...numberAxis(0, 10, 1, 5)} tick={{ fontSize: 9, fill: SC.muted }} label={{ value: "length / diameter", position: "insideBottom", offset: -6, fontSize: 9, fill: SC.muted }} {...chartAxis()} />
              <YAxis {...numberAxis(0, 1, 1, 5)} tick={{ fontSize: 9, fill: SC.muted }} {...chartAxis()} />
              <Tooltip {...chartTooltip()} formatter={(v) => (+v).toFixed(3)} labelFormatter={(v) => `${(+v).toFixed(2)} diameters`} />
              <ReferenceLine y={1} stroke={SC.muted} strokeDasharray="4 3" />
              <Line isAnimationActive={false} type="linear" dataKey="k" stroke={SC.blue} strokeWidth={2} dot={{ r: 4, fill: SC.blue, stroke: SC.panel, strokeWidth: 2 }} name="k₂ − k₁" />
              <ReferenceDot x={F.f} y={F.k} r={6} fill={SC.amber} stroke={SC.panel} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div style={note()} data-sb="key">Blue: Table I, joined by straight lines as the panel reads it. Amber: this fuselage. Dashed: the long-body value the sizer uses.</div>

        <div style={{ ...note(), marginTop: 8 }} data-sb="method">
          The method is that of NACA Report 184 (M. M. Munk, 1924): a slender body pitched in a perfect fluid carries, on each slice, a transverse force
          q sin 2α dS/dx (its eq. 23), up on the forebody and down on the afterbody, which is no lift and a couple of q·Vol·sin 2α: the sizer's 2 Vol / (S c) per radian.
          For a body of finite length Munk multiplies it by k₂ − k₁, taken from the ellipsoid of the same length and volume; the values
          of his Table I are H. Lamb's for ellipsoids of revolution (validation/slender-body.mjs checks them).
        </div>
        <div style={{ ...note(), marginTop: 6 }} data-sb="limits">
          Left out: the shape of the real fuselage (this is the sizer's equivalent body), the wing, tail and rotors, and viscosity. Munk's tests on bare hulls
          gave about 70 % of the perfect-fluid moment, from vortices shed near the stern; hulls with fins came nearer the perfect fluid.
        </div>
      </div>
    </Panel>
  );
}
