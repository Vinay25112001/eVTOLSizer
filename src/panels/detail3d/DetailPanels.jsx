/* =====================================================================
   THE DETAILED AIRCRAFT — a model to turn, and its blueprint sheet
   =====================================================================
   Both panels draw the same thing: the aircraft the sizer has just
   sized, every body at its sized length (engine/geometry.js), with the
   windscreen, doors, windows, blades and spinners engine/detail-design.js
   sizes from the rules it cites. Change an input and both redraw at the
   new size. three.js loads only when a panel comes on screen.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC, DARK } from "../../lib/theme.js";
import { aircraftGeometry } from "../../engine/geometry.js";
import { detailDesign, EYE_ABOVE_FLOOR_M } from "../../engine/detail-design.js";
import { LAYOUT_TITLES } from "../../engine/blueprint-sheet.js";

const MONO = "'IBM Plex Mono',monospace";
const btn = (on) => ({
  padding: "5px 10px", borderRadius: 5, fontSize: 11, cursor: "pointer", fontFamily: MONO,
  border: `1px solid ${on ? SC.accent : SC.border}`, background: on ? SC.accent : "transparent",
  color: on ? SC.accentInk : SC.text,
});

/* Load when on screen. */
function useOnScreen(ref) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || on) return undefined;
    if (typeof window.IntersectionObserver !== "function") { setOn(true); return undefined; }
    const io = new window.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setOn(true); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [on, ref]);
  return on;
}
/* The value, once it has stopped changing for `ms`. */
function useSettled(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function useDesign(params, SR, wanted) {
  const p = useSettled(params, 160), sr = useSettled(SR, 160);
  return useMemo(() => {
    if (!wanted || !sr || !p) return null;
    try {
      const geo = aircraftGeometry(p, sr);
      if (!geo?.bodies?.length) return { error: geo?.note || "no geometry for this design" };
      return { p, SR: sr, geo, design: detailDesign(p, sr, geo) };
    } catch (e) { return { error: e.message }; }
  }, [p, sr, wanted]);
}

const hasTilt = (geo) => (geo?.bodies ?? []).some((b) => b.kind === "rotor" && b.tilting);

export function DetailViewer({ params, SR, height = 480 }) {
  const wrapRef = useRef(null), hostRef = useRef(null), apiRef = useRef(null), stageRef = useRef(null), loadingRef = useRef(false), aliveRef = useRef(true);
  const wanted = useOnScreen(wrapRef);
  const D = useDesign(params, SR, wanted);
  const [mode, setMode] = useState("shaded");
  const [tilt, setTilt] = useState(0);
  const [state, setState] = useState("idle");
  const [tip, setTip] = useState(null);
  const dark = SC.bg === DARK.bg;
  const latest = useRef(null);
  latest.current = { D, mode, tilt, dark };

  useEffect(() => {
    if (!wanted || !D?.geo) return undefined;
    if (apiRef.current) { apiRef.current.setDesign(D.geo, D.design); return undefined; }
    if (loadingRef.current) return undefined;           // the first load is under way; it mounts the latest design
    loadingRef.current = true;
    setState("loading");
    import("./detail-scene.js").then((mod) => {
      loadingRef.current = false;
      if (!aliveRef.current || !hostRef.current || apiRef.current) return;
      const canvas = document.createElement("canvas");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" });
      canvas.setAttribute("aria-label", "The sized aircraft in detail; drag to turn, scroll to zoom");
      hostRef.current.appendChild(canvas);
      try {
        const L = latest.current;
        apiRef.current = mod.mountDetailViewer({
          canvas, geo: L.D.geo, design: L.D.design, tiltDeg: L.tilt, mode: L.mode, dark: L.dark,
          onHover: (g, x, y) => { const r = stageRef.current?.getBoundingClientRect(); setTip(g && r ? { g, x: x - r.left, y: y - r.top } : null); },
        });
        setState("ready");
      } catch (e) { setState(`unavailable: ${e.message}`); canvas.remove(); }
    }).catch((e) => { loadingRef.current = false; setState(`unavailable: ${e.message}`); });
    return undefined;
  }, [wanted, D]);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; apiRef.current?.dispose(); apiRef.current = null; }; }, []);
  useEffect(() => { apiRef.current?.setMode(mode); }, [mode]);
  useEffect(() => { apiRef.current?.setTilt(tilt); }, [tilt]);
  useEffect(() => { apiRef.current?.setDark(dark); }, [dark]);
  useEffect(() => {
    if (!wanted || typeof window.ResizeObserver !== "function" || !hostRef.current) return undefined;
    const ro = new window.ResizeObserver(() => apiRef.current?.resize());
    ro.observe(hostRef.current);
    return () => ro.disconnect();
  }, [wanted]);

  const tilting = hasTilt(D?.geo);
  const cab = D?.design?.cabin;
  return (
    <div ref={wrapRef} data-dd="viewer" data-state={state}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <button type="button" style={btn(mode === "shaded")} onClick={() => setMode("shaded")}>Shaded</button>
        <button type="button" style={btn(mode === "blueprint")} onClick={() => setMode("blueprint")}>Blueprint lines</button>
        {tilting && <>
          <span style={{ fontSize: 11, color: SC.muted, marginLeft: 8, fontFamily: MONO }}>Tilting rotors</span>
          <button type="button" style={btn(tilt === 0)} onClick={() => setTilt(0)}>Hover</button>
          <input type="range" min={0} max={90} step={5} value={tilt} onChange={(e) => setTilt(Number(e.target.value))} aria-label="Tilt angle, degrees" style={{ width: 120 }}/>
          <button type="button" style={btn(tilt === 90)} onClick={() => setTilt(90)}>Cruise</button>
          <span style={{ fontSize: 11, color: SC.text, fontFamily: MONO }}>{tilt}°</span>
        </>}
        <button type="button" style={{ ...btn(false), marginLeft: "auto" }} onClick={() => apiRef.current?.resetView()}>Reset view</button>
      </div>
      <div ref={stageRef} style={{ position: "relative", height, borderRadius: 6, overflow: "hidden", border: `1px solid ${SC.border}`, background: dark ? "#141a22" : "#f2f5f9" }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }}/>
        {state !== "ready" && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SC.muted, fontSize: 12, fontFamily: MONO }}>
          {D?.error ? `No model: ${D.error}` : state.startsWith("unavailable") ? `3D view ${state}` : "Loading the detailed model…"}
        </div>}
        {tip && <div style={{ position: "absolute", left: Math.min(tip.x + 12, 9999), top: tip.y + 12, pointerEvents: "none", background: SC.panelSolid ?? SC.panel, color: SC.text, border: `1px solid ${SC.border}`, borderRadius: 4, padding: "3px 7px", fontSize: 11, fontFamily: MONO, whiteSpace: "nowrap" }}>
          {tip.g.name}{tip.g.radius ? ` · Ø ${(2 * tip.g.radius).toFixed(2)} m, ${tip.g.blades} blades` : ""}
        </div>}
      </div>
      {cab?.ok && <div style={{ fontSize: 11, color: SC.muted, marginTop: 8, lineHeight: 1.55 }}>
        Windscreen: the sight lines AC 29.773 asks a pilot to have, cast from the eye point and kept where they leave the nose
        {cab.postClear === false ? <> — its centre post sits {cab.postDeg.toFixed(1)}° from straight ahead, inside the ±20° the circular keeps clear, so the drawing flags it</> : null}.
        {" "}Doors: Type I, 24 × 48 in (14 CFR 29.807). Exit windows: Type IV, one each side per four passenger seats (EASA MOC VTOL.2315).
        {" "}Blades: chord from the sized solidity, 0.75 taper and 10% root cutout (NASA NDARC decks), ideal twist from the sized C<sub>T</sub>/σ. Spinners: 0.1 R (NASA tiltwing deck).
        {" "}The pilot's eye height ({EYE_ABOVE_FLOOR_M.value.toFixed(2)} m above the floor) is interim until anthropometric data is read.
      </div>}
    </div>
  );
}

export function BlueprintSheet({ params, SR }) {
  const wrapRef = useRef(null);
  const wanted = useOnScreen(wrapRef);
  const D = useDesign(params, SR, wanted);
  const [pose, setPose] = useState(90);
  const [out, setOut] = useState(null);
  const [state, setState] = useState("idle");
  const urlRef = useRef(null);
  useEffect(() => {
    if (!wanted || !D?.geo) return undefined;
    let cancelled = false;
    setState("drawing");
    const t = setTimeout(() => {
      import("./blueprint-render.js").then((mod) => {
        if (cancelled) return;
        try {
          const key = D.p.configType || "hybrid";
          const r = mod.renderBlueprint(D.p, D.SR, D.geo, { layoutKey: key, tiltDeg: pose });
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = URL.createObjectURL(new Blob([r.svg], { type: "image/svg+xml" }));
          setOut({ url: urlRef.current, svg: r.svg, size: r.size, sheet: r.sheet, key, sheetPng: mod.sheetPng });
          setState("ready");
        } catch (e) { setState(`unavailable: ${e.message}`); }
      }).catch((e) => setState(`unavailable: ${e.message}`));
    }, 60);
    return () => { cancelled = true; clearTimeout(t); };
  }, [wanted, D, pose]);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const save = async (kind) => {
    if (!out) return;
    const name = (LAYOUT_TITLES[out.key]?.dwg ?? "eVTOL-3V") + (kind === "svg" ? ".svg" : ".png");
    const href = kind === "svg" ? out.url : await out.sheetPng(out.svg, out.size);
    const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  };
  const tilting = hasTilt(D?.geo);
  return (
    <div ref={wrapRef} data-dd="sheet" data-state={state} data-scale={out ? out.sheet.N : ""}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        {tilting && <>
          <span style={{ fontSize: 11, color: SC.muted, fontFamily: MONO }}>Tilting rotors drawn in</span>
          <button type="button" style={btn(pose === 90)} onClick={() => setPose(90)}>Cruise</button>
          <button type="button" style={btn(pose === 0)} onClick={() => setPose(0)}>Hover</button>
        </>}
        <span style={{ fontSize: 11, color: SC.muted, fontFamily: MONO, marginLeft: tilting ? 8 : 0 }}>
          {state === "drawing" ? "Drawing the sheet…" : out ? `Scale 1:${out.sheet.N} on a 420 mm sheet` : ""}
        </span>
        <button type="button" style={{ ...btn(false), marginLeft: "auto" }} disabled={!out} onClick={() => save("svg")}>Download SVG</button>
        <button type="button" style={btn(false)} disabled={!out} onClick={() => save("png")}>Download PNG</button>
      </div>
      <div style={{ position: "relative", width: "100%", aspectRatio: "420 / 236.25", background: "#fbfcfe", borderRadius: 6, overflow: "hidden", border: `1px solid ${SC.border}` }}>
        {out && <img data-dd="sheet-img" src={out.url} alt={`Blueprint sheet ${LAYOUT_TITLES[out.key]?.dwg ?? ""}: top, front, side and isometric views with the sized dimensions`} style={{ width: "100%", height: "100%", display: "block", opacity: state === "drawing" ? 0.55 : 1 }}/>}
        {!out && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#3b5683", fontSize: 12, fontFamily: MONO }}>
          {D?.error ? `No drawing: ${D.error}` : state.startsWith("unavailable") ? `Blueprint ${state}` : "Drawing the blueprint sheet…"}
        </div>}
      </div>
      {out && <div style={{ fontSize: 11, color: SC.muted, marginTop: 8, lineHeight: 1.55 }}>
        Every dimension line prints a number the sizer produced: the wingspan and rotor diameter it sized, and the overall
        length, width and height of the drawing itself, measured on the model in the pose drawn. The three views share
        one standard scale; the isometric is fitted on its own and marked not to scale.
      </div>}
    </div>
  );
}
