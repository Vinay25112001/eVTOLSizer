import { grid as chartGrid, axis as chartAxis, tooltip as chartTooltip, legend as chartLegend } from "../ui/chart.js";
import { useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
         ResponsiveContainer, Legend, ReferenceLine, ReferenceDot } from "recharts";
import { SC } from "../lib/theme.js";
import { constraintDiagram } from "../engine/constraints.js";
import { CONFIG_DEFAULTS, CONFIG_REFERENCE } from "../engine/configuration.js";
import { hasWingOf } from "../lib/wing-borne.js";
import { numberAxis, niceSpan, labelRows, rowLabel, rowsMargin } from "../ui/axis-ticks.js";

/* Tab 25 - CONSTRAINT DIAGRAM.
   The standard first step of conceptual design, and the one thing the engine
   did not have: wing loading was an INPUT with no derivation behind it. Here it
   is a RESULT, and the estimated values for Joby and Archer become a CHECK on
   the derived one rather than the source of it. See engine/constraints.js for
   the method and its citations. */
export function ConstraintDiagramTab(ctx) {
  const { SR, params, TTP, U } = ctx;

  const D = useMemo(() => {
    if (!SR) return null;
    const hasWing = hasWingOf(params) && SR.WL > 0;
    /* Everything here comes from the sized result, under its own name. It
       read SR.downloadFrac, which the result does not have (it is
       downloadFraction), so the download was dropped and the hover line sat
       up to 17 % too high; and it passed no Oswald efficiency, so the curves
       ran on 0.85 while the design was sized on its own (CHG-024). */
    return constraintDiagram(params, {
      hasWing,
      CD0: SR.CD0tot, e: SR.eOsw,
      diskLoadingNm2: SR.DL_hover_Nm2 ?? 0,      // hover thrust per disc area
      downloadFrac: SR.downloadFraction ?? 0,
      hoverKappa: (SR.coaxKappa ?? 1) * (SR.twinKappa ?? 1),
    });
  }, [SR, params]);

  /* Recharts wants one row per x with a column per series.

     THIS SITS ABOVE THE EARLY RETURN DELIBERATELY. It used to sit below
     it, which meant this component called one fewer hook while the
     design was unsized than it did once `SR` and `D` arrived — React
     counts hooks per render and throws when the count changes, so
     sizing a design while this tab was open crashed it. The same defect
     stopped the drone Flight tab loading, and validation/scope-check.mjs
     now refuses both. `D` is still null on those early renders, so the
     guard moved inside. */
  const data = useMemo(() => {
    if (!D) return [];
    const xs = D.curves[0]?.points.map(p => p.WS) ?? [];
    return xs.map((WS, i) => {
      const row = { WS };
      for (const c of D.curves) {
        const wp = c.points[i]?.WP;
        // plot in kg/kW, which is the unit a designer actually quotes
        row[c.key] = wp != null && isFinite(wp) ? wp * 1000 / 9.80665 : null;
      }
      return row;
    });
  }, [D]);

  if (!SR || !D) return <div style={{ color: SC.muted }}>Size a design first.</div>;

  const COL = { cruise: SC.advisory, climb: SC.caution, turn: SC.purple, hover: SC.warning };
  const dp  = D.designPoint;
  /* The design itself, which is not the same point as the corner of the
     feasible region: the corner is the largest wing loading the wing limit
     allows, and the design has the wing loading it was given. */
  const own = D.hasWing ? { WS: SR.WL, WP: SR.MTOW / SR.Phov } : null;
  const kPL = U.massK / U.powerK, plU = `${U.massU}/${U.powerU}`;      // kg/kW, or lb/hp
  const pl = (v) => (Number.isFinite(v) ? (v * kPL).toFixed(2) : "—");
  const NAME = { cruise: `Cruise at ${U.speed(params.vCruise ?? 67)} ${U.speedU}`,
                 climb: `Climb at ${U.speed(params.rateOfClimb ?? 5.08)} ${U.speedU}` };
  const xLo = data[0]?.WS, xHi = data.at(-1)?.WS;
  /* The cruise curve climbs out of sight at low wing loading; the axis ends
     where the largest curve stands at the design and at the corner. */
  const yTop = D.hasWing ? niceSpan([0, own.WP, ...data.filter((d) => d.WS >= 0.5 * own.WS)
    .flatMap((d) => D.curves.map((c) => d[c.key]))], kPL, 6)[1] : 0;
  const marks = D.hasWing ? [
    { x: D.stallWS, text: `wing limit ${U.wl(D.stallWS)}`, col: SC.nominal },
    { x: own.WS, text: `this design ${U.wl(own.WS)}`, col: SC.caution },
  ] : [];
  const rows = labelRows(marks.map((m) => ({ ...m, fontSize: 10 })), xLo, xHi, 260);

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ color: SC.muted, fontSize: 12, lineHeight: 1.6 }}>
        Power loading against wing loading. The y-axis is <b>W/P</b> rather than
        thrust-to-weight because this aircraft has propellers, power and not thrust
        sizes its powertrain, and the powertrain to choose is the one that must
        produce the least power, which goes with the energy used: the three reasons
        given by H. L. Silva, <i>Contributions to Conceptual Design of Electric and
        Hybrid-electric Aircraft</i> (dissertation, Federal University of
        Uberlândia, 2019), sec. 3.2.3.4.
        <b> A high power loading means a SMALL powerplant</b>, so the feasible
        region is <b>below</b> every curve and <b>left</b> of the wing limit, and
        the design point is its top-right corner.
      </div>

      {D.hasWing ? (
      <div style={{ background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 8, padding: 12 }}>
        <ResponsiveContainer width="100%" height={356}>
          <LineChart data={data} margin={{ top: rowsMargin(rows.n), right: 20, bottom: 28, left: 8 }}>
            <CartesianGrid {...chartGrid()}/>
            <XAxis dataKey="WS" stroke={SC.muted} tick={{ fontSize: 11 }}
                   label={{ value: `wing loading W/S  (${U.wlU})`, position: "insideBottom",
                            offset: -16, fill: SC.muted, fontSize: 11 }} {...chartAxis()}
                   {...numberAxis(xLo, xHi, U.wlK, 7)} />
            <YAxis stroke={SC.muted} tick={{ fontSize: 11 }} allowDataOverflow
                   label={{ value: `power loading  (${plU})`, angle: -90,
                            position: "insideLeft", fill: SC.muted, fontSize: 11 }} {...chartAxis()}
                   {...numberAxis(0, yTop, kPL, 6)} />
            <Tooltip {...(TTP || {})} {...chartTooltip()}
                     labelFormatter={(v) => `W/S ${U.wl(v)} ${U.wlU}`}
                     formatter={(v, n) => [`${pl(v)} ${plU}`, n]} />
            <Legend wrapperStyle={{ fontSize: 11 }} {...chartLegend()} />
            {D.curves.map(c => (
              <Line key={c.key} type="linear" dataKey={c.key} name={NAME[c.key] ?? c.label}
                    stroke={COL[c.key] ?? SC.primary}
                    strokeWidth={c.key === D.binding ? 3 : 1.6}
                    strokeDasharray={c.kind === "power-flat" ? "6 3" : undefined}
                    dot={false} isAnimationActive={false} />
            ))}
            {marks.map((m, i) => (
              <ReferenceLine key={m.text} x={m.x} stroke={m.col} strokeWidth={i ? 1 : 2}
                strokeDasharray={i ? "4 3" : undefined}
                label={rowLabel(m.text, m.col, 10, rows.rows[i])} />
            ))}
            {dp?.WP_kgPerKW != null && (
              <ReferenceDot x={dp.WS} y={dp.WP_kgPerKW} r={6} fill={SC.bg} stroke={SC.nominal} strokeWidth={2} />
            )}
            <ReferenceDot x={own.WS} y={own.WP} r={5} fill={SC.caution} stroke={SC.bg} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
        <div style={{ color: SC.muted, fontSize: 11, lineHeight: 1.5 }}>
          Filled dot: this design, {pl(own.WP)} {plU} of hover power at {U.wl(own.WS)} {U.wlU}.
          Open ring: the corner of the feasible region.
        </div>
      </div>
      ) : (
        <div data-constraint-none="" style={{ background: SC.panel, border: `1px solid ${SC.border}`,
                      borderRadius: 8, padding: 16, color: SC.muted, fontSize: 12, lineHeight: 1.6 }}>
          This layout has no wing, so there is no wing loading to draw against. Its power
          loading is the hover line alone: <b>{pl(dp?.WP_kgPerKW)} {plU}</b> at its own disk
          loading of {U.wl(SR.DL_hover_Nm2)} {U.wlU}.
        </div>
      )}

      {/* ── THE DERIVED ANSWER, AND THE CHECK ON IT ────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
                    gap: 10 }}>
        {[
          { k: "Wing loading (an input)",
            v: own ? `${U.wl(own.WS)} ${U.wlU}` : "—",
            s: own ? "still an input — the wing limit below is a two-aircraft fit, not a derivation"
                   : "no wing" },
          { k: "Implied transition speed",
            v: D.impliedTransition
              ? `${U.speed(D.impliedTransition.slowMS)}–${U.speed(D.impliedTransition.fastMS)} ${U.speedU}`
              : "n/a — rotor-borne",
            s: D.impliedTransition
              ? "the earliest the lift rotors may stop, over CLmax "
                + D.impliedTransition.clMaxHigh + "–" + D.impliedTransition.clMaxLow
              : "" },
          { k: "Binding constraint", v: D.binding ?? "-",
            s: D.binding === "hover"
              ? "hover, as it is for every eVTOL - the line a fixed-wing diagram does not have"
              : "not hover, which is unusual for a VTOL - check the disk loading" },
          { k: "Design power loading",
            v: `${pl(dp?.WP_kgPerKW)} ${plU}`,
            s: SR.Phov ? `the loop sizes hover at ${pl(SR.MTOW / SR.Phov)} ${plU}` : "" },
        ].map(c => (
          <div key={c.k} style={{ background: SC.panel, border: `1px solid ${SC.border}`,
                                  borderRadius: 8, padding: "10px 12px" }}>
            <div style={{ color: SC.muted, fontSize: 10, textTransform: "uppercase",
                          letterSpacing: 0.6 }}>{c.k}</div>
            <div style={{ color: SC.primary, fontSize: 20, fontWeight: 600, margin: "3px 0" }}>
              {c.v}</div>
            <div style={{ color: SC.muted, fontSize: 10.5, lineHeight: 1.45 }}>{c.s}</div>
          </div>
        ))}
      </div>

      {/* ── WHAT THE WING LIMIT IS, STATED PLAINLY ─────────────────────── */}
      {D.stallWS != null && (
        <div style={{ background: SC.panel, border: `1px solid ${SC.border}`,
                      borderRadius: 8, padding: 12, fontSize: 12, color: SC.muted,
                      lineHeight: 1.6 }}>
          <b style={{ color: SC.caution }}>The wing limit on this chart is a fit, not a
          derivation.</b>{" "}
          The wing constraint is <b>transition, not runway stall</b> — a VTOL never has to
          fly slowly, which is why eVTOL wing loadings are high. But CL<sub>max</sub> 1.5 and
          the ~41 m/s transition speed were <b>recovered by inverting</b> this tool's wing
          loadings for Archer ({U.wl(CONFIG_DEFAULTS.hybrid.wingLoadingNm2)} {U.wlU}) and Joby ({U.wl(CONFIG_DEFAULTS.tiltrotor.wingLoadingNm2)} {U.wlU}), so feeding them back returns
          a value between those two <i>by construction</i>. Neither is a published figure: each
          is a reported gross mass ({U.mass(CONFIG_REFERENCE.hybrid.MTOW_kg)} and {U.mass(CONFIG_REFERENCE.tiltrotor.MTOW_kg)} {U.massU}) over the wing
          area a reported span gives at an assumed aspect ratio of 9, and the FAA's criteria give
          lower masses: 6,500 lb for Archer's M001 (89 FR 45944, 2024) and 4,800 lb for Joby's
          JAS4-1 (89 FR 17230, 2024). No published eVTOL transition
          speed or CL<sub>max</sub> was found to break that circularity, so wing loading
          <b> remains an input</b>.
          <div style={{ marginTop: 8 }}>
            What <i>is</i> non-circular is the inverse: at your wing loading of{" "}
            <b>{U.wl(own.WS)} {U.wlU}</b> the wing alone can carry the
            aircraft at{" "}
            <b style={{ color: SC.primary }}>
              {D.impliedTransition?.slowMS.toFixed(0)}–{D.impliedTransition?.fastMS.toFixed(0)} m/s
            </b>{" "}
            ({((D.impliedTransition?.slowMS ?? 0) * 1.94384).toFixed(0)}–
            {((D.impliedTransition?.fastMS ?? 0) * 1.94384).toFixed(0)} kt) — that is the
            earliest the lift rotors may stop. Choosing a wing loading is choosing that speed.
          </div>
          <div style={{ marginTop: 8, color: SC.muted }}>
            The <b>power-loading</b> curves are unaffected by any of this: cruise, climb and
            turn come from the converged drag polar, hover from momentum theory.
          </div>
        </div>
      )}

      <div style={{ color: SC.muted, fontSize: 11.5, lineHeight: 1.6 }}>{D.note}</div>
    </div>
  );
}
