/* =====================================================================
   THE WING ON A VORTEX LATTICE (CHG-105, WT-4 part 1)
   =====================================================================
   A check, on the Wing & Aero tab, of the four wing numbers the sizer
   takes from formulas: lift-curve slope, span efficiency, aerodynamic
   centre and spanwise centre of lift. lib/wing-lattice.js puts the sized
   wing on engine/vlm/lattice.js (NASA TN D-6142's method) and returns
   both sets; this panel prints them side by side and draws the span
   loading against Schrenk's. It changes nothing in the design.
   ===================================================================== */
import { useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import { numberAxis } from "../ui/axis-ticks.js";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { T, MONO, SANS } from "../ui/tokens.js";
import { wingLattice, LATTICE_ROWS, LATTICE_CHORDWISE, LATTICE_MACH_LIMIT } from "../lib/wing-lattice.js";

const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const cell = (right) => ({ padding: "5px 8px", borderBottom: `1px solid ${SC.border}`, textAlign: right ? "right" : "left", verticalAlign: "top" });
const signed = (v, d) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;

/** The figure of a comparison row in the page's units: lengths through U, the rest as they are. */
const shown = (row, v, U) => (row.key === "xac" ? `${U.len(v)} ${U.lenU}` : v.toFixed(3));

export function WingLatticePanel({ SR, U }) {
  const W = useMemo(() => wingLattice(SR), [SR?.Swing, SR?.bWing, SR?.Cr_, SR?.Ct_, SR?.Mach, SR?.CLaW, SR?.eOsw, SR?.eOswPlain, SR?.Xac, SR?.MAC, SR?.Ymac]);
  if (W.status === "no-wing") {
    return (
      <Panel title="Wing on a Vortex Lattice — Check of the Sizer's Wing Numbers">
        <div style={note()} data-wl="none">This configuration has no wing, so there is no wing to put on a lattice.</div>
      </Panel>
    );
  }
  if (W.status === "mach") {
    return (
      <Panel title="Wing on a Vortex Lattice — Check of the Sizer's Wing Numbers">
        <div style={note()} data-wl="mach">The cruise Mach number is {W.wing.mach.toFixed(2)}. The lattice is not run at Mach {LATTICE_MACH_LIMIT} or above: it allows for compressibility by the Prandtl-Glauert rule, which does not hold as the flow nears the speed of sound.</div>
      </Panel>
    );
  }
  const [n0, n1] = LATTICE_ROWS, pct = (k) => (100 * W.change[k]) / W.fine[k];
  return (
    <Panel title="Wing on a Vortex Lattice — Check of the Sizer's Wing Numbers">
      <div data-wl="panel">
        <div style={{ ...note(), marginBottom: 8 }}>
          The sized wing (span, root and tip chord, straight trailing edge) on a vortex lattice at the cruise Mach number, {W.wing.mach.toFixed(3)}: the flow is inviscid and the wing flat and thin, so this is the air load of linear lifting-surface theory. It changes nothing in the design.
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: T.label, fontFamily: SANS, color: SC.text }} data-wl="table">
            <thead>
              <tr style={{ color: SC.muted }}>
                <th style={cell(false)}>Quantity</th><th style={cell(true)}>Vortex lattice</th><th style={cell(true)}>Sizer</th><th style={cell(true)}>Sizer against lattice</th><th style={cell(false)}>Where the sizer's value comes from</th>
              </tr>
            </thead>
            <tbody>
              {W.compare.map((r) => (
                <tr key={r.key} data-wl-row={r.key}>
                  <td style={cell(false)}>{r.what}</td>
                  <td style={{ ...cell(true), fontFamily: MONO }}>{shown(r, r.lattice, U)}</td>
                  <td style={{ ...cell(true), fontFamily: MONO }}>{shown(r, r.sizer, U)}</td>
                  <td style={{ ...cell(true), fontFamily: MONO }}>{signed(100 * r.diff, 1)} {r.unit}</td>
                  <td style={{ ...cell(false), color: SC.muted }}>{r.sizerFrom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ ...note(), marginTop: 6 }} data-wl="reading">
          {W.compare.find((r) => r.key === "e").diff < 0
            ? "Howe's Oswald factor is below the lattice's span efficiency, as it should be: the lattice's is the induced drag of the air load alone."
            : "Howe's Oswald factor is not below the lattice's span efficiency, which it should be: the lattice's is the induced drag of the air load alone, and the Oswald factor adds the profile drag that grows with lift."}
          {" "}The root bending moment of the air load goes with the spanwise centre of lift: Schrenk's puts it {signed(100 * W.compare.find((r) => r.key === "ycp").diff, 1)} % from the lattice's.
        </div>

        <div style={{ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, margin: "12px 0 4px" }}>Span loading, c·c<sub>l</sub> / (c<sub>av</sub>·C<sub>L</sub>)</div>
        <div style={{ height: 230 }} data-wl="chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={W.chart} margin={{ top: 4, right: 12, left: 0, bottom: 16 }}>
              <CartesianGrid {...chartGrid()} />
              <XAxis dataKey="eta" {...numberAxis(0, 1, 1, 5)} tick={{ fontSize: 9, fill: SC.muted }} label={{ value: "y / (b/2)", position: "insideBottom", offset: -6, fontSize: 9, fill: SC.muted }} {...chartAxis()} />
              <YAxis tick={{ fontSize: 9, fill: SC.muted }} {...chartAxis()} />
              <Tooltip {...chartTooltip()} formatter={(v) => (+v).toFixed(3)} labelFormatter={(v) => `y / (b/2) = ${(+v).toFixed(3)}`} />
              <Legend verticalAlign="top" height={20} {...chartLegend()} />
              <Line isAnimationActive={false} type="monotone" dataKey="lattice" stroke={SC.blue} strokeWidth={2} dot={false} name="Vortex lattice" />
              <Line isAnimationActive={false} type="monotone" dataKey="schrenk" stroke={SC.amber} strokeWidth={1.5} strokeDasharray="5 3" dot={false} name="Schrenk (wing box)" />
              <Line isAnimationActive={false} type="monotone" dataKey="ellipse" stroke={SC.muted} strokeWidth={1} strokeDasharray="2 3" dot={false} name="Elliptic" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div style={{ ...note(), marginTop: 8 }} data-wl="lattice">
          The lattice: {n1} rows on each half, closer together at the tip, with {LATTICE_CHORDWISE} panels in each, one horseshoe vortex to a panel ({W.fine.panels} on each half); solved again with {n0} rows. Each number moves about half as much each time the rows are doubled, so the value given is 2 × ({n1} rows) − ({n0} rows). From {n0} to {n1} rows the lift-curve slope moved {signed(pct("CLa"), 2)} %, the span efficiency {signed(pct("e"), 2)} %, the centre of lift {signed(pct("ycp"), 2)} % and the aerodynamic centre {signed(pct("xac"), 2)} %.
        </div>
        <div style={{ ...note(), marginTop: 6 }} data-wl="method">
          The method is that of NASA TN D-6142 (Margason and Lamar, 1971): a bound vortex on each panel's quarter-chord line with trailing legs along the stream, the flow made tangent to the wing at the midspan of each three-quarter-chord line, compressibility by the Prandtl-Glauert rule, and the span efficiency from the far wake. The app's code reproduces the report's sample case 5, a cropped double delta at Mach 0.54: its lift-curve slope, centres of lift and span loading to every printed digit (validation/wing-lattice.mjs). Left out: thickness, camber, twist, viscosity, stall, and the fuselage, nacelles and rotors.
        </div>
      </div>
    </Panel>
  );
}
