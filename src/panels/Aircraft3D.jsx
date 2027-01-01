import React, { useState, useMemo, useRef } from "react";
import { useDarkMode } from "../lib/display.js";
import { SC } from "../lib/theme.js";
import { aircraftGeometry } from "../engine/geometry.js";
/* Moved to their own module so the mission animation draws the aircraft
   with the SAME projection rather than a second copy of it. */
import { project, aircraftPolys, VIEWS } from "./projection.js";
import { makeUnits } from "../lib/display-units.js";

/* =====================================================================
   LIVE 3D LAYOUT VIEWER — OpenVSP-style four-up, in the browser
   =====================================================================
   The OpenVSP tab could only export a .vsp3 and ask the user to go and open
   it in OpenVSP. This shows the sized aircraft immediately, in the four views
   OpenVSP itself presents (Top / Front / Side / Iso), so the layout can be
   checked without leaving the app.

   ── WHY IT IS HAND-ROLLED SVG AND NOT three.js ───────────────────────
   This app ships react, react-dom and recharts and nothing else. Adding a
   WebGL engine for a wireframe of ~10 primitives would be a large dependency
   for a small job, and this project runs offline on a machine where npm
   installs are awkward. Everything below is orthographic projection and
   painter's-algorithm ordering — a few dozen lines of arithmetic — rendered
   as SVG, which also means it prints and exports cleanly.

   ── THE GEOMETRY IS NOT DEFINED HERE ─────────────────────────────────
   It comes from engine/geometry.js, the SAME module the .vsp3 exporter uses.
   That is deliberate: a viewer that draws its own idea of the aircraft would
   drift from the file the user downloads, and this codebase has been bitten
   repeatedly by one quantity being derived in two places.
   ===================================================================== */


const SI_UNITS = makeUnits(false);

/* What the colours mean on THIS aircraft: a body that is not drawn has no
   entry. The legend said "cruise propulsor / V-tail" on every layout. */
export function legendOf(bodies) {
  const has = (t) => bodies.some(t), rotor = (b) => b.kind === "rotor";
  const amber = [["cruise propulsor", (b) => b.kind === "pusher"], ["V-tail", (b) => b.kind === "vtail"],
    ["fin", (b) => b.kind === "vfin" && !(b.span < 0)], ["ventral fin", (b) => b.kind === "vfin" && b.span < 0],
    ["stabilator", (b) => b.kind === "htail" && b.allMoving], ["stabiliser", (b) => b.kind === "htail" && !b.allMoving]].filter(([, t]) => has(t)).map(([n]) => n);
  return [
    has((b) => rotor(b) && !b.stopped) && ["green", "turning rotor"],
    has((b) => rotor(b) && b.stopped) && ["red", "stopped in cruise"],
    amber.length && ["amber", amber.join(" / ")],
    has((b) => b.kind === "wing") && ["blue", "wing"],
  ].filter(Boolean);
}

function ViewPane({ geo, yaw, pitch, label, w, h, showDims, uc }) {
  /* the faces carry their colours, so they are worked out again for Day
     or Night (they kept the day colours after a switch, Edge 2026-11-18) */
  const dark = useDarkMode();
  const polys = useMemo(() => {
    const out = aircraftPolys(geo).map((q) => {
      const proj = q.pts.map((pt) => project(pt, yaw, pitch));
      return { ...q, proj, depth: proj.reduce((a, p) => a + p.depth, 0) / proj.length };
    });
    /* Painter's algorithm: far first. Enough for a convex-ish wireframe. */
    return out.sort((a, b) => a.depth - b.depth);
  }, [geo, yaw, pitch, dark]);

  if (!polys.length) return null;
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const q of polys) for (const p of q.proj) {
    if (p.u < uMin) uMin = p.u; if (p.u > uMax) uMax = p.u;
    if (p.v < vMin) vMin = p.v; if (p.v > vMax) vMax = p.v;
  }
  /* The size printed is the aircraft's along the pane's two axes, rounded once in the display unit (CHG-063).
     The top view is drawn 1e-4 rad off vertical so its faces sort; measured in that view, the height leaked
     into the length, and the top and side panes printed one length differently in the last place. And
     U.len rounds a metre to three places, so a second rounding printed 10.1746 m as 10.18. */
  const pitchDims = Math.abs(pitch - Math.PI / 2) < 1e-3 ? Math.PI / 2 : pitch;
  let du0 = Infinity, du1 = -Infinity, dv0 = Infinity, dv1 = -Infinity;
  for (const q of polys) for (const pt of q.pts) {
    const p = project(pt, yaw, pitchDims);
    if (p.u < du0) du0 = p.u; if (p.u > du1) du1 = p.u;
    if (p.v < dv0) dv0 = p.v; if (p.v > dv1) dv1 = p.v;
  }
  const pad = 0.10 * Math.max(uMax - uMin, vMax - vMin, 1e-6);
  const sx = (w - 16) / Math.max(1e-6, (uMax - uMin) + 2 * pad);
  const sy = (h - 26) / Math.max(1e-6, (vMax - vMin) + 2 * pad);
  const s  = Math.min(sx, sy);
  const ox = 8 + (w - 16 - s * (uMax - uMin)) / 2 - s * uMin;
  const oy = 20 + (h - 26 - s * (vMax - vMin)) / 2 - s * vMin;
  const X = (p) => ox + s * p.u, Y = (p) => oy + s * p.v;

  return (
    /* Darker ground than the surrounding panel so each pane reads as a
       viewport. Safe now that every body carries a bright stroke — it was NOT
       safe before, when the fuselage was SC.panel on SC.bg. */
    <svg width={w} height={h} style={{ background: SC.bg, borderRadius: 6, border: `1px solid ${SC.border}` }}>
      <text x={8} y={13} fill={SC.muted} fontSize={9} fontFamily="'IBM Plex Mono',monospace">{label}</text>
      {polys.map((q, i) => (
        <polygon key={i}
          points={q.proj.map((p) => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`).join(" ")}
          fill={q.fill} fillOpacity={q.op} stroke={q.stroke} strokeOpacity={0.9} strokeWidth={0.9}/>
      ))}
      {showDims && (
        <text x={w - 8} y={h - 6} fill={SC.muted} fontSize={8.5} textAnchor="end"
          fontFamily="'IBM Plex Mono',monospace">
          {`${(uc.lenK * (du1 - du0)).toFixed(2)} × ${(uc.lenK * (dv1 - dv0)).toFixed(2)} ${uc.lenU}`}
        </text>
      )}
    </svg>
  );
}

export function Aircraft3D({ params, SR, U }) {
  const uc = U || SI_UNITS;
  const [yaw, setYaw]     = useState(VIEWS.iso.yaw);
  const [pitch, setPitch] = useState(VIEWS.iso.pitch);
  const [fourUp, setFourUp] = useState(true);
  const drag = useRef(null);

  const geo = useMemo(() => aircraftGeometry(params, SR), [params, SR]);
  if (!geo.bodies.length) {
    return <div style={{ color: SC.muted, fontSize: 11, padding: 16 }}>No sizing result to draw.</div>;
  }

  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, yaw, pitch }; };
  const onMove = (e) => {
    if (!drag.current) return;
    const d = drag.current;
    setYaw(d.yaw + (e.clientX - d.x) * 0.01);
    setPitch(Math.max(-1.5, Math.min(1.5, d.pitch + (e.clientY - d.y) * 0.01)));
  };
  const onUp = () => { drag.current = null; };

  const ext = geo.extents;
  const btn = (on) => ({ padding: "4px 9px", borderRadius: 4, cursor: "pointer", fontSize: 10,
    fontFamily: "'IBM Plex Sans',system-ui,sans-serif", background: on ? `${SC.amber}22` : "transparent",
    border: `1px solid ${on ? SC.amber : SC.border}`, color: on ? SC.amber : SC.muted });

  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <button type="button" style={btn(fourUp)} onClick={() => setFourUp(true)}>Four-up</button>
        <button type="button" style={btn(!fourUp)} onClick={() => setFourUp(false)}>Single (drag to rotate)</button>
        {!fourUp && Object.entries(VIEWS).map(([k, v]) => (
          <button key={k} type="button" style={btn(false)}
            onClick={() => { setYaw(v.yaw); setPitch(v.pitch); }}>{v.label}</button>
        ))}
        <span style={{ marginLeft: "auto", fontSize: 10, color: SC.muted, fontFamily: "'IBM Plex Mono',monospace" }}>
          {ext && `L ${(uc.lenK * (ext.xMax - ext.xMin)).toFixed(2)} × W ${(uc.lenK * (ext.yMax - ext.yMin)).toFixed(2)} × H ${(uc.lenK * (ext.zMax - ext.zMin)).toFixed(2)} ${uc.lenU}`}
        </span>
      </div>

      {fourUp ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <ViewPane geo={geo} {...VIEWS.iso}   w={330} h={210} showDims uc={uc}/>
          <ViewPane geo={geo} {...VIEWS.top}   w={330} h={210} showDims uc={uc}/>
          <ViewPane geo={geo} {...VIEWS.side}  w={330} h={210} showDims uc={uc}/>
          <ViewPane geo={geo} {...VIEWS.front} w={330} h={210} showDims uc={uc}/>
        </div>
      ) : (
        <div onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}
          style={{ cursor: drag.current ? "grabbing" : "grab", display: "inline-block" }}>
          <ViewPane geo={geo} yaw={yaw} pitch={pitch} label="Drag to rotate" w={676} h={430} showDims uc={uc}/>
        </div>
      )}

      <div style={{ marginTop: 8, fontSize: 10, color: SC.muted, fontFamily: "'IBM Plex Sans',system-ui,sans-serif", lineHeight: 1.5 }}>
        <b>{geo.note}</b>
        <br/>
        {legendOf(geo.bodies).map(([role, text]) => (
          <span key={role} style={{ marginRight: 12 }}><span style={{ color: SC[role] }}>■</span> {text}</span>
        ))}
        <br/>
        Drawn from <code>engine/geometry.js</code>, the layout the .vsp3 export
        writes, in airplane mode{geo.bodies.some((b) => b.kind === "rotor" && b.tilting) ? ", with the tilting rotors turned forward" : ""}.
      </div>
    </div>
  );
}
